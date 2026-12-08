import { z } from "zod";

const env = z.object({
  DATABASE_URL: z.url(),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().default(3000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  // Admin frontend, used in the links of account emails.
  APP_BASE_URL: z.url().default("http://localhost:5173"),
  // Participant app, used in the participant link of a study.
  PARTICIPANT_BASE_URL: z.url().default("http://localhost:5174"),
  MEDIA_DIR: z.string().default("media"),
  MAX_FILE_SIZE_MB: z.coerce.number().positive().default(100),
  // smtp(s)://user:pass@host:port; without it emails are only logged.
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default("M-Tool <no-reply@m-tool.org>"),
  COOKIE_SECURE: z.stringbool().default(false),
  // Exposes sent emails on GET /api/dev/mails, for the e2e tests. Never set in production.
  DEV_MAILBOX: z.stringbool().default(false),
});

export type Config = z.infer<typeof env>;

export const loadConfig = (): Config => env.parse(process.env);
