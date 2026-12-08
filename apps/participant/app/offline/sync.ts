import type { SessionData } from "@mtool/schemas";
import { useEffect, useSyncExternalStore } from "react";
import { upload } from "../lib/session";
import { listSessions, markUploaded, saveSession } from "./db";

// Uploads the responses stored on the device. The server merges uploads per session ID and keeps
// the newest version of a screen, so sending a session again never creates a duplicate.

export interface SyncState {
  online: boolean;
  /** Sessions on this device that are not uploaded yet, per study. */
  pending: Record<string, number>;
  syncing: boolean;
}

let state: SyncState = { online: typeof navigator === "undefined" || navigator.onLine, pending: {}, syncing: false };
const listeners = new Set<() => void>();

function set(next: Partial<SyncState>) {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useSyncState = () => useSyncExternalStore(subscribe, () => state, () => state);

/** The connection check: the API answers, not only the network interface is up. */
async function reachable(): Promise<boolean> {
  if (!navigator.onLine) return false;
  try {
    const res = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(4000) });
    return res.ok;
  } catch {
    return false;
  }
}

async function countPending() {
  const pending: Record<string, number> = {};
  for (const s of await listSessions()) pending[s.studyId] = (pending[s.studyId] ?? 0) + 1;
  set({ pending });
  return pending;
}

let running: Promise<void> | undefined;
let again = false;

/** Uploads every stored session; runs once at a time, and once more when asked during a run. */
export function sync(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      const online = await reachable();
      set({ online });
      if (!online) break;
      const sessions = await listSessions();
      if (!sessions.length) break;
      set({ syncing: true });
      for (const s of sessions) {
        if (await upload(s.studyId, s.data)) await markUploaded(s.studyId, s.id, s.rev);
      }
      await countPending();
    } while (again);
  })()
    .catch(() => undefined)
    .finally(() => {
      running = undefined;
      set({ syncing: false });
      void countPending().catch(() => undefined);
    });
  return running;
}

/** Stores part of a session on the device, then tries to upload it. */
export async function saveOffline(studyId: string, data: SessionData): Promise<boolean> {
  try {
    await saveSession(studyId, data);
  } catch {
    return false;
  }
  void countPending().catch(() => undefined);
  void sync();
  return true;
}

/**
 * Keeps the connection status and the uploads going while the offline app is open: at start, on
 * the `online` event and every few seconds, so the status follows within 5 seconds of the
 * connection coming back even when the browser does not fire the event.
 */
export function useOfflineSync(enabled = true, interval = 4000) {
  useEffect(() => {
    if (!enabled) return;
    const run = () => void sync();
    const offline = () => set({ online: false });
    run();
    const timer = setInterval(run, interval);
    window.addEventListener("online", run);
    window.addEventListener("offline", offline);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", run);
      window.removeEventListener("offline", offline);
    };
  }, [enabled, interval]);
  return useSyncState();
}
