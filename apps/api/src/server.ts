import pino from "pino";
import { buildApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createDb } from "./db/client.ts";
import { createMailer } from "./services/mailer.ts";

const config = loadConfig();
const { db, close } = createDb(config.DATABASE_URL);
const log = pino({ level: config.LOG_LEVEL });
const mailer = createMailer({ smtpUrl: config.SMTP_URL, from: config.MAIL_FROM, log, keep: config.DEV_MAILBOX });
const app = buildApp({ db, config, mailer }, { loggerInstance: log, bodyLimit: 1024 * 1024 });

app.addHook("onClose", close);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void app.close());
}

await app.listen({ host: config.HOST, port: config.PORT });
