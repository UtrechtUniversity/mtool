import { studyCsv } from "@mtool/export";
import { messageResponse, study, studySettings, type StudySettings } from "@mtool/schemas";
import { and, asc, count, eq, inArray, max, ne, sql } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { Readable } from "node:stream";
import { z } from "zod";
import { accountOf, requireAccount } from "../auth.ts";
import { participantSessions, studies } from "../db/schema.ts";
import type { Deps } from "../deps.ts";
import { screenshotsZip } from "../services/screenshots.ts";
import { copyName, sanitizeStudySettings, withIconNames } from "../services/studies.ts";
import { imageNamesOf } from "./media.ts";
import { ownPracticeTask, studyPracticeTaskError } from "./practice-tasks.ts";

const idParams = z.object({ id: z.uuid() });
const notOwned = { message: "Researcher does not own a study with given ID!" };
// Names are unique per researcher only, so this never tells about other researchers' studies.
const nameTaken = { message: "You already have a study with this name. Please choose another name." };
// Sanitising can empty a required message, so the result is validated again.
const settingsBody = z.object({ settings: studySettings.transform(sanitizeStudySettings).pipe(studySettings) });

export const studyRoutes: FastifyPluginAsyncZod<Deps> = async (app, { db, config }) => {
  app.addHook("preHandler", requireAccount);

  const toStudy = (row: typeof studies.$inferSelect) => ({
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    link: `${config.PARTICIPANT_BASE_URL}/studies/${row.id}`,
    settings: row.settings,
  });

  const imageNames = (accountId: string) => imageNamesOf(db, accountId);
  const owned = (id: string, accountId: string) => and(eq(studies.id, id), eq(studies.accountId, accountId));

  const topics = async (accountId: string, exceptId?: string) => {
    const rows = await db
      .select({ topic: sql<string>`${studies.settings}->>'topic'` })
      .from(studies)
      .where(and(eq(studies.accountId, accountId), exceptId ? ne(studies.id, exceptId) : undefined));
    return new Set(rows.map((r) => r.topic));
  };

  // The study refers to the Practice task by ID, so it is checked here, against the study's arrow settings.
  const practiceError = async (accountId: string, s: StudySettings) => {
    if (!s.practice.taskId) return null;
    const task = await ownPracticeTask(db, accountId, s.practice.taskId);
    if (!task) return "Researcher does not own a practice task with given ID!";
    return studyPracticeTaskError(s, task);
  };

  app.get("/studies", { schema: { response: { 200: z.array(study) } } }, async (request) => {
    const rows = await db.select().from(studies).where(eq(studies.accountId, accountOf(request).id)).orderBy(asc(studies.createdAt));
    const counts = rows.length
      ? await db
          .select({
            studyId: participantSessions.studyId,
            total: count(),
            incomplete: sql<number>`count(*) filter (where ${participantSessions.duration} is null)`.mapWith(Number),
            lastFinishedAt: max(participantSessions.finishedAt),
          })
          .from(participantSessions)
          .where(inArray(participantSessions.studyId, rows.map((r) => r.id)))
          .groupBy(participantSessions.studyId)
      : [];
    const byStudy = new Map(counts.map((c) => [c.studyId, { total: c.total, incomplete: c.incomplete, lastFinishedAt: c.lastFinishedAt?.toISOString() ?? null }]));
    return rows.map((row) => ({ ...toStudy(row), sessions: byStudy.get(row.id) ?? { total: 0, incomplete: 0, lastFinishedAt: null } }));
  });

  app.post("/studies", { schema: { body: settingsBody, response: { 200: study, 400: messageResponse } } }, async (request, reply) => {
    const accountId = accountOf(request).id;
    if ((await topics(accountId)).has(request.body.settings.topic)) return reply.code(400).send(nameTaken);
    const taskError = await practiceError(accountId, request.body.settings);
    if (taskError) return reply.code(400).send({ message: taskError });
    const settings = withIconNames(request.body.settings, await imageNames(accountId));
    const [row] = await db.insert(studies).values({ accountId, settings }).returning();
    return toStudy(row!);
  });

  app.post("/studies/:id/duplicate", { schema: { params: idParams, response: { 200: study, 404: messageResponse } } }, async (request, reply) => {
    const accountId = accountOf(request).id;
    const [original] = await db.select().from(studies).where(owned(request.params.id, accountId));
    if (!original) return reply.code(404).send(notOwned);
    const settings = { ...original.settings, topic: copyName(original.settings.topic, await topics(accountId)) };
    const [row] = await db.insert(studies).values({ accountId, settings }).returning();
    return toStudy(row!);
  });

  app.get("/studies/:id", { schema: { params: idParams, response: { 200: study, 404: messageResponse } } }, async (request, reply) => {
    const [row] = await db.select().from(studies).where(owned(request.params.id, accountOf(request).id));
    return row ? toStudy(row) : reply.code(404).send(notOwned);
  });

  // Unlike the reference version, which deleted and re-created the study, an update only
  // replaces the settings, so a failed update never loses the study or its data.
  app.put(
    "/studies/:id",
    { schema: { params: idParams, body: settingsBody, response: { 200: study, 400: messageResponse, 404: messageResponse } } },
    async (request, reply) => {
      const accountId = accountOf(request).id;
      if ((await topics(accountId, request.params.id)).has(request.body.settings.topic)) return reply.code(400).send(nameTaken);
      const taskError = await practiceError(accountId, request.body.settings);
      if (taskError) return reply.code(400).send({ message: taskError });
      const [row] = await db
        .update(studies)
        .set({ settings: withIconNames(request.body.settings, await imageNames(accountId)) })
        .where(owned(request.params.id, accountId))
        .returning();
      return row ? toStudy(row) : reply.code(404).send(notOwned);
    },
  );

  app.delete("/studies/:id", { schema: { params: idParams, response: { 200: messageResponse, 404: messageResponse } } }, async (request, reply) => {
    const deleted = await db.delete(studies).where(owned(request.params.id, accountOf(request).id)).returning({ id: studies.id });
    return deleted.length ? { message: "Study has been successfully deleted!" } : reply.code(404).send(notOwned);
  });

  app.get("/studies/:id/session-data.csv", { schema: { params: idParams } }, async (request, reply) => {
    const [row] = await db.select().from(studies).where(owned(request.params.id, accountOf(request).id));
    if (!row) return reply.code(404).send(notOwned);
    const sessions = await db
      .select()
      .from(participantSessions)
      .where(eq(participantSessions.studyId, row.id))
      .orderBy(asc(participantSessions.startedAt), asc(participantSessions.id));
    const csv = studyCsv(sessions, row.settings.barChart);
    return reply
      .header("Content-Type", "text/csv; charset=utf-8")
      .header("Content-Disposition", `attachment; filename="mtool_${row.id}.csv"`)
      .send(csv);
  });

  app.get("/studies/:id/screenshots.zip", { schema: { params: idParams } }, async (request, reply) => {
    const [row] = await db.select().from(studies).where(owned(request.params.id, accountOf(request).id));
    if (!row) return reply.code(404).send(notOwned);
    const sessions = await db
      .select({ id: participantSessions.id, mapping1Result: participantSessions.mapping1Result, mapping2Result: participantSessions.mapping2Result })
      .from(participantSessions)
      .where(eq(participantSessions.studyId, row.id))
      .orderBy(asc(participantSessions.startedAt), asc(participantSessions.id));
    const zip = Readable.from(screenshotsZip(row.id, row.settings, sessions, config.MEDIA_DIR, await imageNames(row.accountId)));
    zip.on("error", (err) => request.log.error(err, "screenshots zip failed"));
    return reply
      .header("Content-Type", "application/zip")
      .header("Content-Disposition", `attachment; filename="mtool_${row.id}_screenshots.zip"`)
      .send(zip);
  });
};
