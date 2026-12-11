import { ALL_ARROWS, messageResponse, practiceTaskBody, practiceTaskEntry, practiceTaskError, type PracticeTask, type StudySettings } from "@mtool/schemas";
import { and, count, eq, inArray, ne, sql } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { accountOf, requireAccount } from "../auth.ts";
import { lockAccount, type Db, type Tx } from "../db/client.ts";
import { participantSessions, practiceTasks, studies } from "../db/schema.ts";
import type { Deps } from "../deps.ts";
import { copyName } from "../services/studies.ts";

const idParams = z.object({ id: z.uuid() });
const notOwned = { message: "Researcher does not own a practice task with given ID!" };
const nameTaken = { message: "You already have a practice task with this name. Please choose another name." };

const taskIdOf = sql<string>`${studies.settings}->'practice'->>'taskId'`;

/** The researcher's Practice task with this ID, or undefined. */
export async function ownPracticeTask(db: Db | Tx, accountId: string, id: string): Promise<PracticeTask | undefined> {
  const [row] = await db.select({ task: practiceTasks.task }).from(practiceTasks).where(and(eq(practiceTasks.id, id), eq(practiceTasks.accountId, accountId)));
  return row?.task;
}

/** Why a study can't use this Practice task, or null; only checked while the study runs its Practice task. */
export function studyPracticeTaskError(s: StudySettings, task: PracticeTask): string | null {
  return (s.mapping1 || s.mapping2) && s.practice.activated ? practiceTaskError(s, task) : null;
}

export const practiceTaskRoutes: FastifyPluginAsyncZod<Deps> = async (app, { db }) => {
  app.addHook("preHandler", requireAccount);

  const owned = (id: string, accountId: string) => and(eq(practiceTasks.id, id), eq(practiceTasks.accountId, accountId));

  const names = async (accountId: string, exceptId?: string, q: Db | Tx = db) => {
    const rows = await q
      .select({ name: practiceTasks.name })
      .from(practiceTasks)
      .where(and(eq(practiceTasks.accountId, accountId), exceptId ? ne(practiceTasks.id, exceptId) : undefined));
    return new Set(rows.map((r) => r.name));
  };

  /** The researcher's studies that use one of these Practice tasks, with their number of sessions. */
  const usingStudies = async (accountId: string, taskIds: string[], q: Db | Tx = db) => {
    if (!taskIds.length) return [];
    const rows = await q
      .select({ id: studies.id, taskId: taskIdOf, settings: studies.settings })
      .from(studies)
      .where(and(eq(studies.accountId, accountId), inArray(taskIdOf, taskIds)))
      .orderBy(studies.createdAt);
    const counts = rows.length
      ? await q
          .select({ studyId: participantSessions.studyId, total: count() })
          .from(participantSessions)
          .where(inArray(participantSessions.studyId, rows.map((r) => r.id)))
          .groupBy(participantSessions.studyId)
      : [];
    const sessions = new Map(counts.map((c) => [c.studyId, c.total]));
    return rows.map((r) => ({ id: r.id, taskId: r.taskId, settings: r.settings, topic: r.settings.topic, sessions: sessions.get(r.id) ?? 0 }));
  };

  const toEntries = async (accountId: string, rows: (typeof practiceTasks.$inferSelect)[]) => {
    const used = await usingStudies(accountId, rows.map((r) => r.id));
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      createdAt: row.createdAt.toISOString(),
      task: row.task,
      studies: used.filter((s) => s.taskId === row.id).map(({ id, topic, sessions }) => ({ id, topic, sessions })),
    }));
  };

  app.get("/practice-tasks", { schema: { response: { 200: z.array(practiceTaskEntry) } } }, async (request) => {
    const accountId = accountOf(request).id;
    const rows = await db.select().from(practiceTasks).where(eq(practiceTasks.accountId, accountId)).orderBy(practiceTasks.createdAt);
    return toEntries(accountId, rows);
  });

  app.get("/practice-tasks/:id", { schema: { params: idParams, response: { 200: practiceTaskEntry, 404: messageResponse } } }, async (request, reply) => {
    const accountId = accountOf(request).id;
    const [row] = await db.select().from(practiceTasks).where(owned(request.params.id, accountId));
    return row ? (await toEntries(accountId, [row]))[0]! : reply.code(404).send(notOwned);
  });

  app.post("/practice-tasks", { schema: { body: practiceTaskBody, response: { 200: practiceTaskEntry, 400: messageResponse } } }, async (request, reply) => {
    const accountId = accountOf(request).id;
    const { name, task } = request.body;
    const error = practiceTaskError(ALL_ARROWS, task);
    if (error) return reply.code(400).send({ message: error });
    if ((await names(accountId)).has(name)) return reply.code(400).send(nameTaken);
    const [row] = await db.insert(practiceTasks).values({ accountId, name, task }).returning();
    return (await toEntries(accountId, [row!]))[0]!;
  });

  // A change applies to every study that uses the task, so it is refused when one of them can't use it any more.
  app.put(
    "/practice-tasks/:id",
    { schema: { params: idParams, body: practiceTaskBody, response: { 200: practiceTaskEntry, 400: messageResponse, 404: messageResponse } } },
    async (request, reply) => {
      const accountId = accountOf(request).id;
      const { id } = request.params;
      const { name, task } = request.body;
      const [current] = await db.select({ id: practiceTasks.id }).from(practiceTasks).where(owned(id, accountId));
      if (!current) return reply.code(404).send(notOwned);
      const error = practiceTaskError(ALL_ARROWS, task);
      if (error) return reply.code(400).send({ message: error });
      // Studies saved at the same time are checked against this task, so they wait for the change, and it waits for them.
      const outcome = await db.transaction(async (tx) => {
        await lockAccount(tx, accountId);
        if ((await names(accountId, id, tx)).has(name)) return { error: nameTaken };
        for (const s of await usingStudies(accountId, [id], tx)) {
          const studyError = studyPracticeTaskError(s.settings, task);
          if (studyError) return { error: { message: `Study "${s.topic}" uses this practice task: ${studyError}` } };
        }
        const [row] = await tx.update(practiceTasks).set({ name, task }).where(owned(id, accountId)).returning();
        return { row };
      });
      if (outcome.error) return reply.code(400).send(outcome.error);
      return outcome.row ? (await toEntries(accountId, [outcome.row]))[0]! : reply.code(404).send(notOwned);
    },
  );

  app.post("/practice-tasks/:id/duplicate", { schema: { params: idParams, response: { 200: practiceTaskEntry, 404: messageResponse } } }, async (request, reply) => {
    const accountId = accountOf(request).id;
    const [original] = await db.select().from(practiceTasks).where(owned(request.params.id, accountId));
    if (!original) return reply.code(404).send(notOwned);
    const [row] = await db
      .insert(practiceTasks)
      .values({ accountId, name: copyName(original.name, await names(accountId)), task: original.task })
      .returning();
    return (await toEntries(accountId, [row!]))[0]!;
  });

  app.delete("/practice-tasks/:id", { schema: { params: idParams, response: { 200: messageResponse, 400: messageResponse, 404: messageResponse } } }, async (request, reply) => {
    const accountId = accountOf(request).id;
    const { id } = request.params;
    const [row] = await db.select({ id: practiceTasks.id }).from(practiceTasks).where(owned(id, accountId));
    if (!row) return reply.code(404).send(notOwned);
    const refusal = await db.transaction(async (tx) => {
      await lockAccount(tx, accountId);
      const used = await usingStudies(accountId, [id], tx);
      if (used.length) {
        const list = used.map((s) => `"${s.topic}"`).join(", ");
        return `Could not delete practice task! It is used in ${used.length === 1 ? "study" : "studies"} ${list}.`;
      }
      await tx.delete(practiceTasks).where(owned(id, accountId));
      return null;
    });
    if (refusal) return reply.code(400).send({ message: refusal });
    return { message: "Practice task has been deleted!" };
  });
};
