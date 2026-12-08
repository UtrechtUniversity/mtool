import { detectMediaType, mediaEntry, mediaFolder, mediaType, messageResponse } from "@mtool/schemas";
import { and, eq, ne, type SQL, sql } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { accountOf, requireAccount } from "../auth.ts";
import { media, mediaFolders, practiceTasks, studies } from "../db/schema.ts";
import type { Db } from "../db/client.ts";
import type { Deps } from "../deps.ts";

export const mediaLink = (accountId: string, filename: string) => `/api/files/${accountId}/${encodeURIComponent(filename)}`;

/** The current names of a researcher's uploaded images, by link. */
export async function imageNamesOf(db: Db, accountId: string): Promise<Map<string, string>> {
  const images = await db
    .select({ name: media.name, filename: media.filename })
    .from(media)
    .where(and(eq(media.accountId, accountId), eq(media.type, "image")));
  return new Map(images.map((m) => [mediaLink(accountId, m.filename), m.name]));
}

const toEntry = (row: typeof media.$inferSelect) => ({
  id: row.id,
  type: row.type,
  name: row.name,
  folderId: row.folderId,
  note: row.note,
  filename: row.filename,
  link: mediaLink(row.accountId, row.filename),
  addedAt: row.addedAt.toISOString(),
});

const toFolder = (row: typeof mediaFolders.$inferSelect) => ({ id: row.id, name: row.name, parentId: row.parentId });

const noFolder = "User doesn't own a folder with given ID!";
const sameFolderName = "A folder with this name already exists here. Please choose another name.";

const isUniqueViolation = (err: unknown): boolean =>
  !!err && typeof err === "object" && ((err as { code?: string }).code === "23505" || isUniqueViolation((err as { cause?: unknown }).cause));

/** Runs a folder write, or returns undefined when it would give two folders with the same name in one place. */
async function uniqueFolder<T>(write: () => Promise<T[]>): Promise<T | undefined> {
  try {
    return (await write())[0];
  } catch (err) {
    if (isUniqueViolation(err)) return undefined;
    throw err;
  }
}

// Moves are checked against the whole folder tree, so concurrent changes to one researcher's tree must not interleave.
const lockFolders = (tx: { execute: (query: SQL) => Promise<unknown> }, accountId: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtext(${accountId}))`);

export const mediaRoutes: FastifyPluginAsyncZod<Deps> = async (app, { db, config }) => {
  app.addHook("preHandler", requireAccount);

  const ownFolder = async (accountId: string, id: string) =>
    (await db.select({ id: mediaFolders.id }).from(mediaFolders).where(and(eq(mediaFolders.id, id), eq(mediaFolders.accountId, accountId)))).length > 0;

  app.get("/media", { schema: { response: { 200: z.array(mediaEntry) } } }, async (request) => {
    const rows = await db.select().from(media).where(eq(media.accountId, accountOf(request).id)).orderBy(media.addedAt);
    return rows.map(toEntry);
  });

  app.post(
    "/media",
    { schema: { response: { 200: mediaEntry, 400: messageResponse, 403: messageResponse } } },
    async (request, reply) => {
      const accountId = accountOf(request).id;
      const dir = path.join(config.MEDIA_DIR, accountId);
      await mkdir(dir, { recursive: true });
      const tmp = path.join(dir, `.upload-${randomUUID()}`);
      const fields: Record<string, string> = {};
      let filename: string | null = null;
      try {
        for await (const part of request.parts({ limits: { fileSize: config.MAX_FILE_SIZE_MB * 1024 * 1024, files: 1 } })) {
          if (part.type === "file") {
            filename = path.basename(part.filename);
            await pipeline(part.file, createWriteStream(tmp));
          } else if (typeof part.value === "string") {
            fields[part.fieldname] = part.value;
          }
        }
      } catch (err) {
        await rm(tmp, { force: true });
        if ((err as { code?: string }).code === "FST_REQ_FILE_TOO_LARGE") {
          return reply.code(403).send({ message: `Media file is too large. Allowed are ${config.MAX_FILE_SIZE_MB} Mb.` });
        }
        throw err;
      }

      // The type the researcher chose wins, for files that may hold audio or video (e.g. .mp4).
      const type = mediaType.safeParse(fields.type || (filename && detectMediaType(filename)?.type));
      const name = fields.name?.trim() ?? "";
      if (!filename || filename.startsWith(".") || !type.success || !name) {
        await rm(tmp, { force: true });
        return reply.code(400).send({ message: "File, name and type are required." });
      }
      const folderId = fields.folderId || null;
      if (folderId && !(await ownFolder(accountId, folderId))) {
        await rm(tmp, { force: true });
        return reply.code(400).send({ message: noFolder });
      }
      const [sameName] = await db
        .select({ id: media.id })
        .from(media)
        .where(and(eq(media.accountId, accountId), eq(media.name, name), eq(media.type, type.data)));
      if (sameName) {
        await rm(tmp, { force: true });
        return reply.code(400).send({ message: "User media with given name and type has already been uploaded!" });
      }
      const [sameFile] = await db.select({ id: media.id }).from(media).where(and(eq(media.accountId, accountId), eq(media.filename, filename)));
      if (sameFile) {
        await rm(tmp, { force: true });
        return reply.code(400).send({ message: "User media with given name has already been uploaded!" });
      }

      const target = path.join(dir, filename);
      await rename(tmp, target);
      const { size } = await stat(target);
      const [row] = await db
        .insert(media)
        .values({ accountId, type: type.data, name, note: fields.note ?? "", filename, size, folderId })
        .returning();
      return toEntry(row!);
    },
  );

  // Studies refer to the link, which comes from the file name, so they keep working after a rename.
  app.patch(
    "/media/:id",
    {
      schema: {
        params: z.object({ id: z.uuid() }),
        body: z.object({
          name: z.string().trim().min(1).optional(),
          folderId: z.uuid().nullable().optional(),
        }),
        response: { 200: mediaEntry, 400: messageResponse },
      },
    },
    async (request, reply) => {
      const accountId = accountOf(request).id;
      const { name, folderId } = request.body;
      const [row] = await db.select().from(media).where(and(eq(media.id, request.params.id), eq(media.accountId, accountId)));
      if (!row) return reply.code(400).send({ message: "User doesn't own a file with given ID!" });
      if (name !== undefined) {
        const [sameName] = await db
          .select({ id: media.id })
          .from(media)
          .where(and(eq(media.accountId, accountId), eq(media.name, name), eq(media.type, row.type), ne(media.id, row.id)));
        if (sameName) return reply.code(400).send({ message: "User media with given name and type has already been uploaded!" });
      }
      if (folderId && !(await ownFolder(accountId, folderId))) return reply.code(400).send({ message: noFolder });
      const [updated] = await db.update(media).set({ name, folderId }).where(eq(media.id, row.id)).returning();
      return toEntry(updated!);
    },
  );

  app.get("/media-folders", { schema: { response: { 200: z.array(mediaFolder) } } }, async (request) => {
    const rows = await db.select().from(mediaFolders).where(eq(mediaFolders.accountId, accountOf(request).id)).orderBy(mediaFolders.name);
    return rows.map(toFolder);
  });

  const folderName = z.string().trim().min(1).max(100);

  app.post(
    "/media-folders",
    {
      schema: {
        body: z.object({ name: folderName, parentId: z.uuid().nullable().default(null) }),
        response: { 200: mediaFolder, 400: messageResponse },
      },
    },
    async (request, reply) => {
      const accountId = accountOf(request).id;
      const { name, parentId } = request.body;
      if (parentId && !(await ownFolder(accountId, parentId))) return reply.code(400).send({ message: noFolder });
      const row = await uniqueFolder(() => db.insert(mediaFolders).values({ accountId, name, parentId }).returning());
      return row ? toFolder(row) : reply.code(400).send({ message: sameFolderName });
    },
  );

  app.patch(
    "/media-folders/:id",
    {
      schema: {
        params: z.object({ id: z.uuid() }),
        body: z.object({ name: folderName.optional(), parentId: z.uuid().nullable().optional() }),
        response: { 200: mediaFolder, 400: messageResponse },
      },
    },
    async (request, reply) => {
      const accountId = accountOf(request).id;
      const { id } = request.params;
      const { name, parentId } = request.body;
      if (!(await ownFolder(accountId, id))) return reply.code(400).send({ message: noFolder });
      const outcome = await uniqueFolder(() =>
        db.transaction(async (tx): Promise<({ error: string } | { row: typeof mediaFolders.$inferSelect })[]> => {
          await lockFolders(tx, accountId);
          if (parentId) {
            const folders = await tx.select().from(mediaFolders).where(eq(mediaFolders.accountId, accountId));
            if (!folders.some((f) => f.id === parentId)) return [{ error: noFolder }];
            for (let p: string | null = parentId; p; p = folders.find((f) => f.id === p)?.parentId ?? null) {
              if (p === id) return [{ error: "A folder can't be moved into itself." }];
            }
          }
          const rows = await tx.update(mediaFolders).set({ name, parentId }).where(eq(mediaFolders.id, id)).returning();
          return rows.map((row) => ({ row }));
        }),
      );
      if (!outcome) return reply.code(400).send({ message: sameFolderName });
      return "error" in outcome ? reply.code(400).send({ message: outcome.error }) : toFolder(outcome.row);
    },
  );

  // The files and folders in a deleted folder move up a level, so no file is lost and studies keep working.
  app.delete(
    "/media-folders/:id",
    { schema: { params: z.object({ id: z.uuid() }), response: { 200: messageResponse, 400: messageResponse } } },
    async (request, reply) => {
      const accountId = accountOf(request).id;
      const [row] = await db
        .select()
        .from(mediaFolders)
        .where(and(eq(mediaFolders.id, request.params.id), eq(mediaFolders.accountId, accountId)));
      if (!row) return reply.code(400).send({ message: noFolder });
      const done = await uniqueFolder(() =>
        db.transaction(async (tx) => {
          await lockFolders(tx, accountId);
          // Frees the folder's name first, so a folder inside it with the same name can take its place.
          await tx.update(mediaFolders).set({ name: row.id }).where(eq(mediaFolders.id, row.id));
          await tx.update(media).set({ folderId: row.parentId }).where(eq(media.folderId, row.id));
          await tx.update(mediaFolders).set({ parentId: row.parentId }).where(eq(mediaFolders.parentId, row.id));
          return tx.delete(mediaFolders).where(eq(mediaFolders.id, row.id)).returning();
        }),
      );
      if (!done) return reply.code(400).send({ message: "Could not delete folder! The folder above already has a folder with the same name as one inside it." });
      return { message: "Folder has been deleted!" };
    },
  );

  app.delete(
    "/media/:id",
    { schema: { params: z.object({ id: z.uuid() }), response: { 200: messageResponse, 400: messageResponse } } },
    async (request, reply) => {
      const accountId = accountOf(request).id;
      const [row] = await db.select().from(media).where(and(eq(media.id, request.params.id), eq(media.accountId, accountId)));
      if (!row) return reply.code(400).send({ message: "User doesn't own a file with given ID!" });
      const link = JSON.stringify(mediaLink(accountId, row.filename));
      const [used] = await db
        .select({ id: studies.id })
        .from(studies)
        .where(and(eq(studies.accountId, accountId), sql`position(${link} in ${studies.settings}::text) > 0`))
        .limit(1);
      if (used) return reply.code(400).send({ message: "Could not delete file! Currently in use in study." });
      const [inTask] = await db
        .select({ id: practiceTasks.id })
        .from(practiceTasks)
        .where(and(eq(practiceTasks.accountId, accountId), sql`position(${link} in ${practiceTasks.task}::text) > 0`))
        .limit(1);
      if (inTask) return reply.code(400).send({ message: "Could not delete file! Currently in use in practice task." });
      await db.delete(media).where(eq(media.id, row.id));
      await rm(path.join(config.MEDIA_DIR, accountId, row.filename), { force: true });
      return { message: "File has been deleted!" };
    },
  );
};
