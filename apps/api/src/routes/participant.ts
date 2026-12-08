import { messageResponse, participantStudy, sessionUpload } from "@mtool/schemas";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { participantSessions, practiceTasks, studies } from "../db/schema.ts";
import type { Deps } from "../deps.ts";
import { toParticipantStudy } from "../services/participant-study.ts";
import { imageNamesOf } from "./media.ts";

// Public routes of the participant app, on the paths of the reference version.
export const participantRoutes: FastifyPluginAsyncZod<Deps> = async (app, { db }) => {
  const activeStudy = async (id: string) => {
    const [row] = await db.select().from(studies).where(and(eq(studies.id, id), eq(studies.active, true)));
    return row;
  };

  app.get(
    "/session-data",
    { schema: { querystring: z.object({ "study-id": z.uuid() }), response: { 200: participantStudy, 404: messageResponse } } },
    async (request, reply) => {
      const row = await activeStudy(request.query["study-id"]);
      if (!row) return reply.code(404).send({ message: "No study with given ID!" });
      const taskId = row.settings.practice.taskId;
      const [task] = taskId
        ? await db.select({ task: practiceTasks.task }).from(practiceTasks).where(and(eq(practiceTasks.id, taskId), eq(practiceTasks.accountId, row.accountId)))
        : [];
      return toParticipantStudy(row.id, row.settings, await imageNamesOf(db, row.accountId), task?.task ?? null);
    },
  );

  // Fields of a session are merged, so each screen can be uploaded on its own; uploading a
  // screen again overwrites its earlier result, as in the reference version. A submitted session
  // (`finishedAt`) can't be changed any more.
  app.post("/session-data", { schema: { body: sessionUpload, response: { 200: messageResponse, 404: messageResponse, 409: messageResponse } } }, async (request, reply) => {
    const { studyId, session } = request.body;
    if (!(await activeStudy(studyId))) return reply.code(404).send({ message: "Study doesn't exist!" });
    const values = {
      ...(session.startedAt !== undefined && { startedAt: new Date(session.startedAt) }),
      ...(session.duration !== undefined && { duration: session.duration }),
      ...(session.finishedAt !== undefined && { finishedAt: new Date(session.finishedAt) }),
      ...(session.mapping1Result !== undefined && { mapping1Result: session.mapping1Result }),
      ...(session.mapping2Result !== undefined && { mapping2Result: session.mapping2Result }),
      ...(session.barChartResult !== undefined && { barChartResult: session.barChartResult }),
    };
    const insert = db.insert(participantSessions).values({ studyId, id: session.id, ...values });
    // An upload that arrives after a newer one of the same screen keeps the newer result.
    const newest = (name: "mapping1_result" | "mapping2_result" | "bar_chart_result") =>
      sql`CASE WHEN coalesce((excluded.${sql.identifier(name)}->>'version')::bigint, 0) >= coalesce((${sql.identifier("participant_sessions")}.${sql.identifier(name)}->>'version')::bigint, 0) THEN excluded.${sql.identifier(name)} ELSE ${sql.identifier("participant_sessions")}.${sql.identifier(name)} END`;
    const set = {
      ...values,
      ...(values.mapping1Result && { mapping1Result: newest("mapping1_result") }),
      ...(values.mapping2Result && { mapping2Result: newest("mapping2_result") }),
      ...(values.barChartResult && { barChartResult: newest("bar_chart_result") }),
    };
    if (!Object.keys(values).length) {
      await insert.onConflictDoNothing();
    } else {
      const changed = await insert
        .onConflictDoUpdate({ target: [participantSessions.studyId, participantSessions.id], set, setWhere: isNull(participantSessions.finishedAt) })
        .returning({ id: participantSessions.id });
      if (!changed.length) return reply.code(409).send({ message: "This session has been submitted and can't be changed." });
    }
    return { message: "Session data has been uploaded successfully!" };
  });
};
