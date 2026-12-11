// Drizzle table definitions. Run `pnpm db:generate` after changing this file.
import type { BarChartResult, MappingResult, PracticeTask, StudySettings } from "@mtool/schemas";
import { bigint, boolean, index, jsonb, pgTable, primaryKey, real, text, timestamp, unique, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";

export const accounts = pgTable("accounts", {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  passwordHash: text().notNull(),
  verified: boolean().notNull().default(false),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

// One-time tokens for email verification and password reset; only the hash is stored.
export const accountTokens = pgTable(
  "account_tokens",
  {
    tokenHash: text().primaryKey(),
    accountId: uuid().notNull().references(() => accounts.id, { onDelete: "cascade" }),
    purpose: text({ enum: ["verify", "reset"] }).notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [index().on(t.accountId)],
);

export const loginSessions = pgTable(
  "login_sessions",
  {
    tokenHash: text().primaryKey(),
    accountId: uuid().notNull().references(() => accounts.id, { onDelete: "cascade" }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [index().on(t.accountId)],
);

export const mediaFolders = pgTable(
  "media_folders",
  {
    id: uuid().primaryKey().defaultRandom(),
    accountId: uuid().notNull().references(() => accounts.id, { onDelete: "cascade" }),
    name: text().notNull(),
    // Deleting a folder moves its contents up first (routes/media.ts); `set null` is only a safety net.
    parentId: uuid().references((): AnyPgColumn => mediaFolders.id, { onDelete: "set null" }),
  },
  (t) => [index().on(t.accountId), unique().on(t.accountId, t.parentId, t.name).nullsNotDistinct()],
);

export const media = pgTable(
  "media",
  {
    id: uuid().primaryKey().defaultRandom(),
    accountId: uuid().notNull().references(() => accounts.id, { onDelete: "cascade" }),
    type: text({ enum: ["video", "audio", "image"] }).notNull(),
    name: text().notNull(),
    folderId: uuid().references(() => mediaFolders.id, { onDelete: "set null" }),
    note: text().notNull().default(""),
    filename: text().notNull(),
    size: bigint({ mode: "number" }).notNull(),
    addedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.accountId, t.name, t.type), unique().on(t.accountId, t.filename)],
);

export const studies = pgTable(
  "studies",
  {
    id: uuid().primaryKey().defaultRandom(),
    accountId: uuid().notNull().references(() => accounts.id, { onDelete: "cascade" }),
    settings: jsonb().$type<StudySettings>().notNull(),
    active: boolean().notNull().default(true),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.accountId)],
);

// Saved Practice tasks (#66); studies refer to one by ID in `settings.practice.taskId`.
export const practiceTasks = pgTable(
  "practice_tasks",
  {
    id: uuid().primaryKey().defaultRandom(),
    accountId: uuid().notNull().references(() => accounts.id, { onDelete: "cascade" }),
    name: text().notNull(),
    task: jsonb().$type<PracticeTask>().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.accountId, t.name)],
);

export const participantSessions = pgTable(
  "participant_sessions",
  {
    studyId: uuid().notNull().references(() => studies.id, { onDelete: "cascade" }),
    id: text().notNull(),
    startedAt: timestamp({ withTimezone: true }),
    duration: real(),
    finishedAt: timestamp({ withTimezone: true }),
    mapping1Result: jsonb().$type<MappingResult>(),
    mapping2Result: jsonb().$type<MappingResult>(),
    barChartResult: jsonb().$type<BarChartResult>(),
  },
  (t) => [primaryKey({ columns: [t.studyId, t.id] })],
);
