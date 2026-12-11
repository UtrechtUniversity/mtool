import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.ts";

export const createDb = (url: string) => {
  const client = postgres(url);
  return { db: drizzle(client, { schema, casing: "snake_case" }), close: () => client.end() };
};

export type Db = ReturnType<typeof createDb>["db"];
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Waits for, then holds until the transaction ends, the one lock per researcher, for writes that are checked against the researcher's other rows. */
export const lockAccount = (tx: Tx, accountId: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtext(${accountId}))`);
