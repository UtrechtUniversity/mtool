import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pino from "pino";
import { buildApp } from "./app.ts";
import { loadConfig, type Config } from "./config.ts";
import type { Db } from "./db/client.ts";
import { createMailer } from "./services/mailer.ts";

export function testConfig(overrides: Partial<Config> = {}): Config {
  process.env.DATABASE_URL ??= "postgres://mtool:mtool@127.0.0.1:1/mtool";
  return {
    ...loadConfig(),
    MEDIA_DIR: mkdtempSync(path.join(tmpdir(), "mtool-media-")),
    LOG_LEVEL: "silent",
    ...overrides,
  };
}

export function testApp(db: Db, overrides: Partial<Config> = {}) {
  const config = testConfig(overrides);
  const mailer = createMailer({ from: config.MAIL_FROM, log: pino({ level: "silent" }), keep: true });
  return { app: buildApp({ db, config, mailer }), mailer, config };
}

let counter = 0;
export const uniqueEmail = () => `researcher-${process.pid}-${Date.now()}-${counter++}@example.org`;

/** Registers, verifies and logs in a researcher; returns the session cookie. */
export async function loggedIn(t: ReturnType<typeof testApp>, email = uniqueEmail(), password = "secret-password") {
  await t.app.inject({ method: "POST", url: "/api/accounts", payload: { email, password } });
  const link = t.mailer.sent.at(-1)!.text.match(/https?:\/\/\S+/)![0];
  const [id, token] = link.split("/").slice(-2);
  await t.app.inject({ method: "PUT", url: "/api/accounts/verify", payload: { id, token } });
  const res = await t.app.inject({ method: "POST", url: "/api/login", payload: { email, password } });
  const cookie = res.cookies.find((c) => c.name === "mtool_session")!;
  return { cookie: `${cookie.name}=${cookie.value}`, email, password, id: id! };
}
