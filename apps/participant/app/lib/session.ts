import { participantStudy, type ParticipantStudy, type SessionData } from "@mtool/schemas";

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export interface ParticipantSession {
  userId: string;
  sessionStart: string;
  isNew: boolean;
}

function tabStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

// Each tab has its own participant (#164), so a shared device never continues or overwrites the
// session of the previous participant. A reload or back and forward in the same tab keep it.
const sessionKey = (studyId: string) => `mtool_study_${studyId}_session`;
const offlineKey = (studyId: string) => `mtool_offline_${studyId}_session`;

function storedSession(key: string): { userId: string; sessionStart: string } | null {
  try {
    const stored = JSON.parse(tabStorage()?.getItem(key) ?? "null") as { userId?: unknown; sessionStart?: unknown } | null;
    if (typeof stored?.userId === "string" && typeof stored.sessionStart === "string") return { userId: stored.userId, sessionStart: stored.sessionStart };
  } catch {
    // An unreadable entry is replaced by a new participant.
  }
  return null;
}

// A duplicated tab copies sessionStorage, so a tab only continues a stored participant when it gets
// the participant's lock. The tab keeps the lock until it closes, and a lock has one holder at a
// time, so the tab it was copied from or a tab claiming it at the same moment can't have it too. A
// reload gets the lock as soon as the page it replaces has released it.
function claim(userId: string, wait = 500): Promise<boolean> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (!locks) return Promise.resolve(true);
  return new Promise((resolve) => {
    locks
      .request(`mtool_participant_${userId}`, { signal: AbortSignal.timeout(wait) }, () => {
        resolve(true);
        return new Promise<void>(() => undefined);
      })
      .catch(() => resolve(false));
  });
}

// Typing or clicking the link loads the page with "navigate"; a reload or back and forward don't.
// Browsers report opening the URL the tab already shows as a reload, but the participant link has
// no hash, while every screen after the welcome screen has one.
function openedAnew(): boolean {
  const [nav] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  return nav?.type === "navigate" || !window.location?.hash;
}

async function tabSession(studyId: string, key: string): Promise<ParticipantSession> {
  const stored = openedAnew() ? null : storedSession(key);
  if (stored && (await claim(stored.userId))) return { ...stored, isNew: false };
  const session = { userId: crypto.randomUUID(), sessionStart: new Date().toUTCString() };
  tabStorage()?.setItem(key, JSON.stringify(session));
  tabStorage()?.removeItem(submittedKey(studyId));
  void claim(session.userId);
  return { ...session, isNew: true };
}

/** The participant of this tab; opening the study link always starts a new one. */
export function openSession(studyId: string): Promise<ParticipantSession> {
  return tabSession(studyId, sessionKey(studyId));
}

/** The participant of the offline version. Starting the study from the overview gives a new participant. */
export function openOfflineSession(studyId: string): Promise<ParticipantSession> {
  return tabSession(studyId, offlineKey(studyId));
}

export function closeOfflineSession(studyId: string) {
  tabStorage()?.removeItem(offlineKey(studyId));
  tabStorage()?.removeItem(submittedKey(studyId));
}

// The participant who submitted in this tab, so back, forward and reload show the thank-you page
// again instead of an editable screen (#27). A new tab starts a new session.
const submittedKey = (studyId: string) => `mtool_study_${studyId}_submitted`;

export function markSubmitted(studyId: string, userId: string) {
  tabStorage()?.setItem(submittedKey(studyId), userId);
}

export function submittedUser(studyId: string): string | null {
  return tabStorage()?.getItem(submittedKey(studyId)) ?? null;
}

/** The participant who submitted in this tab, unless the link was opened anew or another tab has it (a duplicated tab). */
export async function ownSubmittedUser(studyId: string): Promise<string | null> {
  const userId = openedAnew() ? null : submittedUser(studyId);
  return userId !== null && (await claim(userId)) ? userId : null;
}

// The final upload of a submitted session, kept until the server has it: the local models are
// removed on submitting, so this is the only copy if that upload fails and the page is reloaded.
const finalKey = (studyId: string) => `mtool_study_${studyId}_final`;

function finalUploadMap(studyId: string): Record<string, SessionData> {
  try {
    return (JSON.parse(storage()?.getItem(finalKey(studyId)) ?? "null") as Record<string, SessionData> | null) ?? {};
  } catch {
    return {};
  }
}

export function finalUploads(studyId: string): SessionData[] {
  return Object.values(finalUploadMap(studyId));
}

export function saveFinalUpload(studyId: string, data: SessionData) {
  try {
    storage()?.setItem(finalKey(studyId), JSON.stringify({ ...finalUploadMap(studyId), [data.id]: data }));
  } catch {
    // Without storage the upload is only retried while the page stays open.
  }
}

export function clearFinalUpload(studyId: string, userId: string) {
  const rest = finalUploadMap(studyId);
  delete rest[userId];
  if (Object.keys(rest).length) storage()?.setItem(finalKey(studyId), JSON.stringify(rest));
  else storage()?.removeItem(finalKey(studyId));
}

export function closeSession(studyId: string) {
  tabStorage()?.removeItem(sessionKey(studyId));
  tabStorage()?.removeItem(modelsKey(studyId));
}

// The drawn models of the participant, so a reload shows them again instead of an empty screen
// whose first change would replace the saved model (#183).
const modelsKey = (studyId: string) => `mtool_study_${studyId}_models`;

export type SavedModels = Partial<Record<string, unknown>>;

export function loadModels(studyId: string, userId: string): SavedModels {
  try {
    const stored = JSON.parse(tabStorage()?.getItem(modelsKey(studyId)) ?? "null") as { userId?: unknown; models?: SavedModels } | null;
    return stored?.userId === userId && stored.models ? stored.models : {};
  } catch {
    return {};
  }
}

export function saveModel(studyId: string, userId: string, step: string, model: unknown) {
  const models = { ...loadModels(studyId, userId), [step]: model };
  try {
    tabStorage()?.setItem(modelsKey(studyId), JSON.stringify({ userId, models }));
  } catch {
    // A full or blocked storage only loses the restore after a reload; the server copy is unaffected.
  }
}

// The participant's sound on/off choice (#30): it overrides the study preset for the rest of the session in this tab.
const audioKey = (studyId: string) => `mtool_study_${studyId}_audio`;

export function loadAudioChoice(studyId: string): boolean | null {
  const stored = tabStorage()?.getItem(audioKey(studyId));
  return stored === "on" ? true : stored === "off" ? false : null;
}

export function clearAudioChoice(studyId: string) {
  tabStorage()?.removeItem(audioKey(studyId));
}

export function saveAudioChoice(studyId: string, on: boolean) {
  tabStorage()?.setItem(audioKey(studyId), on ? "on" : "off");
}

export async function fetchStudy(studyId: string): Promise<ParticipantStudy | null> {
  const res = await fetch(`/api/session-data?study-id=${encodeURIComponent(studyId)}`, { headers: { Accept: "application/json" } });
  if (!res.ok) return null;
  return participantStudy.parse(await res.json());
}

/**
 * Uploads part of a session; the server merges it with what it has (`uploadData`). A 409 means the
 * session was already submitted, so retrying can't help.
 */
export function upload(studyId: string, session: SessionData): Promise<boolean> {
  return fetch("/api/session-data", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ studyId, session }),
    keepalive: true,
  }).then(
    (res) => res.ok || res.status === 409,
    () => false,
  );
}

/** The survey link with the participant ID at {USER_ID}, otherwise added as `id` (as in Surya's code). */
export function surveyUrl(survey: string, userId: string): string {
  if (survey === "" || userId === "") return survey;
  const id = encodeURIComponent(userId);
  if (survey.includes("{USER_ID}")) return survey.replaceAll("{USER_ID}", id);
  try {
    const url = new URL(survey);
    url.searchParams.set("id", userId);
    return url.href;
  } catch {
    const hash = survey.indexOf("#");
    const base = hash === -1 ? survey : survey.slice(0, hash);
    const fragment = hash === -1 ? "" : survey.slice(hash);
    return `${base}${base.includes("?") ? "&" : "?"}id=${id}${fragment}`;
  }
}

/** Seconds with one decimal, as the reference version computed durations. */
export const secondsSince = (start: Date) => Math.round((Date.now() - start.getTime()) / 100) / 10;
