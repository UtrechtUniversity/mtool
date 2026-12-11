import { useSyncExternalStore } from "react";

// Installing the offline app on the device, as the "Install App" button of Surya's studies
// overview. Only Chromium browsers fire `beforeinstallprompt`; on an iPad the researcher installs
// it with Share, then Add to Home Screen.

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => {
  for (const l of listeners) l();
};

// Listened for as soon as the overview's module loads, since the browser fires the event once.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    notify();
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The browser's install prompt, or null when the browser does not offer one (now). */
export const useInstallPrompt = () => useSyncExternalStore(subscribe, () => deferred, () => null);

export async function install() {
  const e = deferred;
  if (!e) return;
  await e.prompt();
  if ((await e.userChoice).outcome === "accepted") installed = true;
  deferred = null;
  notify();
}

/** The offline app runs installed: in its own window, or from the home screen of an iPad. */
export function isInstalledApp(): boolean {
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/**
 * The app is installed: it runs installed, or was installed from this page. A browser tab does not
 * learn of an install from elsewhere, e.g. from Safari's Add to Home Screen, so it then stays false.
 */
export const useInstalled = () => useSyncExternalStore(subscribe, () => installed || isInstalledApp(), () => false);

/** Safari on an iPhone or iPad, not opened from the home screen. */
export function needsManualInstall(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === false && navigator.maxTouchPoints > 0;
}
