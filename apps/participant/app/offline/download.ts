import { PRACTICE_FIXED_ICON, PRACTICE_ICONS, PRACTICE_SOLUTION_IMAGE } from "@mtool/mapping";
import { DEFAULT_MEDIA, type ParticipantStudy } from "@mtool/schemas";
import { fetchStudy } from "../lib/session";
import { deleteStudy, getStudy, listSessions, listStudies, mediaCacheName, putStudy, type StoredStudy } from "./db";
import { isInstalledApp } from "./install";

/** All media a participant can be shown in the study, in the order of the screens. */
export function studyMedia(s: ParticipantStudy): string[] {
  const links = [s.introductionVideo, s.welcomeAudio, s.consentAudio ?? "", s.thankYouAudio];
  if (s.practice.activated) {
    links.push(s.practice.audio, s.practice.failAudio);
    const task = s.practice.task;
    if (task) {
      links.push(task.fixedIcon);
      for (const icon of task.icons) links.push(icon.image, icon.audio);
    } else {
      links.push(PRACTICE_FIXED_ICON, PRACTICE_SOLUTION_IMAGE);
      for (const icon of PRACTICE_ICONS) links.push(icon.image, icon.audio);
    }
  }
  for (const m of [s.mapping1, s.mapping2]) {
    if (!m) continue;
    links.push(m.audio, m.video, m.fixedIcon, m.startIcon ?? "", m.centerIcon ?? "");
    if (m.directionCheck) links.push(DEFAULT_MEDIA.connectionFailAudio, DEFAULT_MEDIA.pathFailAudio);
    for (const icon of m.icons) links.push(icon.image, icon.audio);
  }
  if (s.barChart) links.push(s.barChart.image, s.barChart.audio, s.barChart.video);
  return [...new Set(links.filter((l) => l.trim() !== ""))];
}

/** The images of the study, in the order of the screens; by their field, as a link need not end in an image extension. */
export function studyImages(s: ParticipantStudy): string[] {
  const links: string[] = [];
  if (s.practice.activated) {
    const task = s.practice.task;
    if (task) links.push(task.fixedIcon, ...task.icons.map((icon) => icon.image));
    else links.push(PRACTICE_FIXED_ICON, PRACTICE_SOLUTION_IMAGE, ...PRACTICE_ICONS.map((icon) => icon.image));
  }
  for (const m of [s.mapping1, s.mapping2]) if (m) links.push(m.fixedIcon, m.startIcon ?? "", m.centerIcon ?? "", ...m.icons.map((icon) => icon.image));
  if (s.barChart) links.push(s.barChart.image);
  return [...new Set(links.filter((l) => l.trim() !== ""))];
}

// The default media keep their name when they are replaced; uploaded media get a new link.
const canBeReplaced = (link: string) => link.startsWith("/participant/");

const fileVersion = (res: Response) => (res.headers.get("ETag") ?? res.headers.get("Last-Modified"))?.replace(/^W\//, "");

/** Whether the server has another version of a default file than the saved one; false when it can't be asked. */
async function isReplaced(link: string, saved: Response): Promise<boolean> {
  if (!canBeReplaced(link)) return false;
  try {
    // The service worker leaves HEAD requests alone, so this is the server's answer.
    const res = await fetch(link, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(5000) });
    const current = fileVersion(res);
    return res.ok && current !== undefined && current !== fileVersion(saved);
  } catch {
    return false;
  }
}

async function cacheLink(cache: Cache, link: string): Promise<boolean> {
  const saved = await cache.match(link);
  if (saved && !(await isReplaced(link, saved))) return true;
  try {
    // The query gets past the service worker, which would answer with an old copy saved for this or another study.
    const res = await fetch(canBeReplaced(link) ? `${link}?t=${Date.now()}` : link, { cache: "no-store" });
    if (res.ok) {
      // The service worker plays the first copy it finds, so the other studies get the new file too.
      if (canBeReplaced(link)) {
        for (const name of await caches.keys()) {
          if (!name.startsWith(mediaCacheName(""))) continue;
          const other = await caches.open(name);
          if (await other.match(link)) await other.put(link, res.clone());
        }
      }
      await cache.put(link, res);
      return true;
    }
  } catch {
    // Media on another site that refuses the request is not stored; it then only plays online.
  }
  return saved !== undefined;
}

export interface DownloadProgress {
  done: number;
  total: number;
}

/**
 * Stores the study on the device with all its media; returns the links that could not be stored.
 * `fresh` is the study when it was just fetched, e.g. by `findUpdates`.
 */
export async function downloadStudy(
  studyId: string,
  accountId: string,
  onProgress: (p: DownloadProgress) => void,
  fresh?: ParticipantStudy,
): Promise<string[]> {
  const study = fresh ?? (await fetchStudy(studyId));
  if (!study) throw new Error("The study could not be downloaded. Is it activated?");
  const links = studyMedia(study);
  const cache = await caches.open(mediaCacheName(studyId));
  let done = 0;
  onProgress({ done, total: links.length });
  const failed: string[] = [];
  // A few at a time, so a tablet on a weak connection does not time out on all of them at once.
  const queue = [...links];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let link = queue.shift(); link !== undefined; link = queue.shift()) {
        if (!(await cacheLink(cache, link))) failed.push(link);
        onProgress({ done: ++done, total: links.length });
      }
    }),
  );
  // Media the study no longer uses after an update.
  const keep = new Set(links.map((l) => new URL(l, location.href).href));
  for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
  const now = new Date().toISOString();
  const old = await getStudy(studyId);
  await putStudy({ study, accountId, downloadedAt: now, lastUsed: old?.lastUsed ?? now });
  return failed;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** As "4 Dec 2026, 14:52", in the device's time zone; by hand, since en-GB writes September as "Sept". */
export function formatDownloadedAt(iso: string): string {
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export interface StudyUpdate {
  stored: StoredStudy;
  study: ParticipantStudy;
  /** The study itself is the same, but default media were replaced on the server. */
  mediaOnly: boolean;
}

/** The downloaded studies that changed on the server since their download, or whose default media did, with their new version. */
export async function findUpdates(stored: StoredStudy[]): Promise<StudyUpdate[]> {
  const found = await Promise.all(
    stored.map(async (s) => {
      const study = await fetchStudy(s.study.id).catch(() => null);
      if (!study) return null;
      // Both come from the same schema, so their keys are in the same order.
      if (JSON.stringify(study) !== JSON.stringify(s.study)) return { stored: s, study, mediaOnly: false };
      return (await hasReplacedMedia(study)) ? { stored: s, study, mediaOnly: true } : null;
    }),
  );
  return found.filter((u) => u !== null);
}

async function hasReplacedMedia(study: ParticipantStudy): Promise<boolean> {
  const cache = await caches.open(mediaCacheName(study.id));
  const replaced = await Promise.all(
    studyMedia(study).map(async (link) => {
      const saved = await cache.match(link);
      return saved !== undefined && (await isReplaced(link, saved));
    }),
  );
  return replaced.includes(true);
}

const AUTO_UPDATE_KEY = "mtool_offline_auto_update";

/** Whether this device downloads changed studies by itself; on unless the researcher turned it off. */
export function autoUpdate(): boolean {
  try {
    return localStorage.getItem(AUTO_UPDATE_KEY) !== "false";
  } catch {
    return true;
  }
}

export function setAutoUpdate(on: boolean) {
  try {
    localStorage.setItem(AUTO_UPDATE_KEY, String(on));
  } catch {
    // Without localStorage the setting lasts until the page is closed.
  }
}

/**
 * Asks the browser not to clear the offline data when storage runs low. Firefox asks the user, so it
 * is asked once in the browser and once more in the installed app, which browsers usually allow (#206).
 */
export async function requestPersistentStorage(installed = isInstalledApp()): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null;
  if (await navigator.storage.persisted()) return true;
  const key = installed ? "mtool_offline_persist_asked_app" : "mtool_offline_persist_asked";
  try {
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, "1");
  } catch {
    // Without localStorage the browser is simply asked again next time.
  }
  return navigator.storage.persist();
}

/**
 * When the device is nearly full, removes the media of the studies used longest ago that have
 * no responses waiting. Uploaded responses are already removed right after their upload.
 */
export async function freeStorage(threshold = 0.8): Promise<string[]> {
  if (!navigator.storage?.estimate) return [];
  const removed: string[] = [];
  const full = async () => {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    return quota > 0 && usage / quota > threshold;
  };
  if (!(await full())) return removed;
  const waiting = new Set((await listSessions()).map((s) => s.studyId));
  const candidates = (await listStudies()).filter((s) => !waiting.has(s.study.id)).sort((a, b) => a.lastUsed.localeCompare(b.lastUsed));
  for (const s of candidates) {
    await deleteStudy(s.study.id);
    removed.push(s.study.title);
    if (!(await full())) break;
  }
  return removed;
}
