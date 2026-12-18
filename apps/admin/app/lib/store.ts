import type { Account } from "@mtool/schemas";
import { useSyncExternalStore } from "react";

/** A tiny observable value, shared across routes. */
function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      value = next;
      for (const l of listeners) l();
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

// Shown as a notification by the root layout. Kept in a store because a loader can set one
// before the layout has mounted. The id makes a repeated message a new notification.
let noticeId = 0;
export const notice = createStore<{ id: number; error: string | null; message: string | null }>({ id: 0, error: null, message: null });
export const setError = (error: string | null) => notice.set({ id: ++noticeId, error, message: null });
export const setMessage = (message: string | null) => notice.set({ id: ++noticeId, error: null, message });
export const useNotice = () => useSyncExternalStore(notice.subscribe, notice.get);

export const currentAccount = createStore<Account | null>(null);
export const useAccount = () => useSyncExternalStore(currentAccount.subscribe, currentAccount.get);

// Set when a request finds the login gone while the app still had an account, so the page asks to log in
// again instead of showing empty lists (#398).
export const sessionExpired = createStore(false);
export const useSessionExpired = () => useSyncExternalStore(sessionExpired.subscribe, sessionExpired.get);

// How often the login was found gone, so a page can tell whether its data was loaded before or after the last time.
export const expiries = createStore(0);
export const useExpiries = () => useSyncExternalStore(expiries.subscribe, expiries.get);
