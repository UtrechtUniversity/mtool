import { participantStudy, sessionData, type ParticipantStudy, type SessionData } from "@mtool/schemas";
import { mergeSession } from "./merge";

// Studies and sessions of the offline app, in IndexedDB so they survive closing the browser.

export interface StoredStudy {
  study: ParticipantStudy;
  /** The researcher who downloaded it; only their studies are removed when deleted on the server. */
  accountId: string;
  downloadedAt: string;
  lastUsed: string;
}

export interface StoredSession {
  studyId: string;
  id: string;
  data: SessionData;
  /** Increases with every local change, so an upload only clears what it sent. */
  rev: number;
  updatedAt: string;
}

const DB_NAME = "mtool-offline";
const STUDIES = "studies";
const SESSIONS = "sessions";

let opening: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore(STUDIES, { keyPath: "study.id" });
      db.createObjectStore(SESSIONS, { keyPath: ["studyId", "id"] }).createIndex("studyId", "studyId");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB could not be opened"));
  }).catch((err: unknown) => {
    opening = undefined;
    throw err;
  });
  return opening;
}

const done = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });

async function tx<T>(stores: string[], mode: IDBTransactionMode, work: (t: IDBTransaction) => Promise<T>): Promise<T> {
  const t = (await open()).transaction(stores, mode);
  const finished = new Promise<void>((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error ?? new Error("IndexedDB transaction failed"));
    t.onabort = () => reject(t.error ?? new Error("IndexedDB transaction aborted"));
  });
  const result = await work(t);
  await finished;
  return result;
}

// Stored records are validated with the API schemas, so a record from an older version that no
// longer fits is skipped instead of breaking the app.
function validStudy(v: unknown): StoredStudy | null {
  const r = v as StoredStudy | undefined;
  const parsed = participantStudy.safeParse(r?.study);
  return r && parsed.success ? { ...r, study: parsed.data } : null;
}

function validSession(v: unknown): StoredSession | null {
  const r = v as StoredSession | undefined;
  const parsed = sessionData.safeParse(r?.data);
  return r && parsed.success ? { ...r, data: parsed.data } : null;
}

export const listStudies = () =>
  tx([STUDIES], "readonly", async (t) => (await done(t.objectStore(STUDIES).getAll())).map(validStudy).filter((s) => s !== null));

export const getStudy = (id: string) => tx([STUDIES], "readonly", async (t) => validStudy(await done(t.objectStore(STUDIES).get(id))));

export const putStudy = (s: StoredStudy) => tx([STUDIES], "readwrite", async (t) => void (await done(t.objectStore(STUDIES).put(s))));

export async function touchStudy(id: string) {
  await tx([STUDIES], "readwrite", async (t) => {
    const store = t.objectStore(STUDIES);
    const s = await done(store.get(id));
    if (s) await done(store.put({ ...s, lastUsed: new Date().toISOString() }));
  });
}

/** Removes a study, its sessions and its media. */
export async function deleteStudy(id: string) {
  await tx([STUDIES, SESSIONS], "readwrite", async (t) => {
    await done(t.objectStore(STUDIES).delete(id));
    const keys = await done(t.objectStore(SESSIONS).index("studyId").getAllKeys(id));
    for (const key of keys) await done(t.objectStore(SESSIONS).delete(key));
  });
  if ("caches" in window) await caches.delete(mediaCacheName(id));
}

export const mediaCacheName = (studyId: string) => `mtool-study-${studyId}`;

export const listSessions = (studyId?: string) =>
  tx([SESSIONS], "readonly", async (t) => {
    const store = t.objectStore(SESSIONS);
    const all = await done(studyId ? store.index("studyId").getAll(studyId) : store.getAll());
    return all.map(validSession).filter((s) => s !== null);
  });

/** Adds part of a session, merged as the server merges an upload. */
export function saveSession(studyId: string, data: SessionData) {
  return tx([SESSIONS], "readwrite", async (t) => {
    const store = t.objectStore(SESSIONS);
    const old = validSession(await done(store.get([studyId, data.id])));
    const record: StoredSession = {
      studyId,
      id: data.id,
      data: mergeSession(old?.data, data),
      rev: (old?.rev ?? 0) + 1,
      updatedAt: new Date().toISOString(),
    };
    await done(store.put(record));
  });
}

/** Removes an uploaded session, unless it changed after the upload started. */
export function markUploaded(studyId: string, id: string, rev: number) {
  return tx([SESSIONS], "readwrite", async (t) => {
    const store = t.objectStore(SESSIONS);
    const current = (await done(store.get([studyId, id]))) as StoredSession | undefined;
    if (current?.rev === rev) await done(store.delete([studyId, id]));
  });
}
