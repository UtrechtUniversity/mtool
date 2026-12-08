import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.ts";

export const createDb = (url: string) => {
  const client = postgres(url);
  return { db: drizzle(client, { schema, casing: "snake_case" }), close: () => client.end() };
};

export type Db = ReturnType<typeof createDb>["db"];
