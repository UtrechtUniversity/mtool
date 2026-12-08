import { healthResponse, readyResponse } from "@mtool/schemas";
import { sql } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import type { Db } from "../db/client.ts";

export const healthRoutes: FastifyPluginAsyncZod<{ db: Db }> = async (app, { db }) => {
  app.get("/health", { schema: { response: { 200: healthResponse } } }, async (request) => {
    try {
      await db.execute(sql`select 1`);
      return { status: "ok", database: "ok" } as const;
    } catch (err) {
      request.log.error(err, "database health check failed");
      return { status: "ok", database: "unavailable" } as const;
    }
  });

  // Readiness: unlike /health (liveness, which must not restart the API during a database outage), this fails
  // with 503 without the database, so Kubernetes stops sending requests that can't succeed.
  app.get("/ready", { schema: { response: { 200: readyResponse, 503: readyResponse } } }, async (request, reply) => {
    try {
      await db.execute(sql`select 1`);
      return { database: "ok" } as const;
    } catch (err) {
      request.log.error(err, "database readiness check failed");
      return reply.code(503).send({ database: "unavailable" });
    }
  });
};
