import { healthResponse } from "@mtool/schemas";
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
};
