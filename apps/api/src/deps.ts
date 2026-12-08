import type { Config } from "./config.ts";
import type { Db } from "./db/client.ts";
import type { Mailer } from "./services/mailer.ts";

export interface Deps {
  db: Db;
  config: Config;
  mailer: Mailer;
}
