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
