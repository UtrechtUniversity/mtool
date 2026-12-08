import { migrate } from "drizzle-orm/postgres-js/migrator";
import { loadConfig } from "../config.ts";
import { createDb } from "./client.ts";

const { db, close } = createDb(loadConfig().DATABASE_URL);
try {
  await migrate(db, { migrationsFolder: new URL("./migrations", import.meta.url).pathname });
} finally {
  await close();
}
