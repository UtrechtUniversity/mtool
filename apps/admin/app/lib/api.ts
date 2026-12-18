import {
  account,
  mailSender,
  mediaEntry,
  mediaFolder,
  practiceTaskEntry,
  study,
  type Account,
  type MediaEntry,
  type MediaFolder,
  type PracticeTask,
  type PracticeTaskEntry,
  type Study,
  type StudySettings,
} from "@mtool/schemas";
import { z } from "zod";
import { currentAccount, expiries, sessionExpired } from "./store";

export class ApiError extends Error {
  readonly status: number;
  /** The request found the login timed out; the "Session timed out" box says so, so the page doesn't repeat it (#438). */
  readonly endedSession: boolean;
  constructor(status: number, message: string, endedSession = false) {
    super(message);
    this.status = status;
    this.endedSession = endedSession;
  }
}

async function request(method: string, url: string, body?: unknown): Promise<unknown> {
  const init: RequestInit = { method, credentials: "same-origin" };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { "Content-Type": "application/json" };
  }
  const res = await fetch(url, init);
  const data: unknown = res.headers.get("content-type")?.includes("application/json") ? await res.json() : null;
  return checked(res.status, data);
}

function checked(status: number, data: unknown): unknown {
  if (status < 200 || status > 299) {
    const endedSession = status === 401 && currentAccount.get() !== null;
    if (endedSession) {
      currentAccount.set(null);
      sessionExpired.set(true);
      expiries.set(expiries.get() + 1);
    }
    const message = (data as { message?: unknown } | null)?.message;
    throw new ApiError(status, typeof message === "string" ? message : `Request failed (${status})`, endedSession);
  }
  return data;
}

// fetch reports no upload progress; streaming a request body for that works in Chromium only.
function uploadRequest(url: string, form: FormData, onProgress: (fraction: number) => void): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      try {
        const json = xhr.getResponseHeader("content-type")?.includes("application/json");
        resolve(checked(xhr.status, json ? JSON.parse(xhr.responseText) : null));
      } catch (err) {
        reject(err);
      }
    };
    xhr.onerror = xhr.onabort = xhr.ontimeout = () => reject(new TypeError("Upload failed"));
    xhr.send(form);
  });
}

const message = z.object({ message: z.string() });

export const api = {
  me: async (): Promise<Account | null> => {
    try {
      return account.parse(await request("GET", "/api/me"));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return null;
      throw err;
    }
  },
  login: async (email: string, password: string) => account.parse(await request("POST", "/api/login", { email, password })),
  logout: () => request("POST", "/api/logout"),
  register: async (email: string, password: string) => message.parse(await request("POST", "/api/accounts", { email, password })),
  resendVerification: async (email: string, password: string) =>
    message.parse(await request("POST", "/api/resent-verification", { email, password })),
  resetRequest: async (email: string) => message.parse(await request("POST", "/api/reset-request", { email })),
  mailSender: async () => mailSender.parse(await request("GET", "/api/mail-sender")).address,
  verify: async (id: string, token: string) => message.parse(await request("PUT", "/api/accounts/verify", { id, token })),
  resetPassword: async (id: string, token: string, password: string) =>
    message.parse(await request("PUT", "/api/accounts/reset-password", { id, token, password })),
  cancelAccount: () => request("DELETE", "/api/accounts/me"),

  media: async (): Promise<MediaEntry[]> => z.array(mediaEntry).parse(await request("GET", "/api/media")),
  upload: async (form: FormData, onProgress: (fraction: number) => void = () => {}) =>
    mediaEntry.parse(await uploadRequest("/api/media", form, onProgress)),
  updateMedia: async (id: string, patch: { name?: string; folderId?: string | null }) =>
    mediaEntry.parse(await request("PATCH", `/api/media/${id}`, patch)),
  deleteMedia: (id: string) => request("DELETE", `/api/media/${id}`),
  folders: async (): Promise<MediaFolder[]> => z.array(mediaFolder).parse(await request("GET", "/api/media-folders")),
  createFolder: async (name: string, parentId: string | null) => mediaFolder.parse(await request("POST", "/api/media-folders", { name, parentId })),
  updateFolder: async (id: string, patch: { name?: string; parentId?: string | null }) =>
    mediaFolder.parse(await request("PATCH", `/api/media-folders/${id}`, patch)),
  deleteFolder: (id: string) => request("DELETE", `/api/media-folders/${id}`),

  studies: async (): Promise<Study[]> => z.array(study).parse(await request("GET", "/api/studies")),
  study: async (id: string): Promise<Study> => study.parse(await request("GET", `/api/studies/${id}`)),
  createStudy: async (settings: StudySettings) => study.parse(await request("POST", "/api/studies", { settings })),
  updateStudy: async (id: string, settings: StudySettings) => study.parse(await request("PUT", `/api/studies/${id}`, { settings })),
  duplicateStudy: async (id: string) => study.parse(await request("POST", `/api/studies/${id}/duplicate`)),
  deleteStudy: (id: string) => request("DELETE", `/api/studies/${id}`),
  practiceTasks: async (): Promise<PracticeTaskEntry[]> => z.array(practiceTaskEntry).parse(await request("GET", "/api/practice-tasks")),
  practiceTask: async (id: string): Promise<PracticeTaskEntry> => practiceTaskEntry.parse(await request("GET", `/api/practice-tasks/${id}`)),
  createPracticeTask: async (name: string, task: PracticeTask) => practiceTaskEntry.parse(await request("POST", "/api/practice-tasks", { name, task })),
  updatePracticeTask: async (id: string, name: string, task: PracticeTask) =>
    practiceTaskEntry.parse(await request("PUT", `/api/practice-tasks/${id}`, { name, task })),
  duplicatePracticeTask: async (id: string) => practiceTaskEntry.parse(await request("POST", `/api/practice-tasks/${id}/duplicate`)),
  deletePracticeTask: (id: string) => request("DELETE", `/api/practice-tasks/${id}`),

  csvLink: (id: string) => `/api/studies/${id}/session-data.csv`,
  screenshotsLink: (id: string) => `/api/studies/${id}/screenshots.zip`,
};

export const errorMessage = (err: unknown, fallback: string): string | null => (err instanceof ApiError ? (err.endedSession ? null : err.message) : fallback);

/** Error message for a failed page load; a missing login is reported by the authenticated layout. */
export function loadError(err: unknown, message: string): string | null {
  return err instanceof ApiError && err.status === 401 ? null : message;
}

export const loginLink = (path: string) => `/login?redirect=${encodeURIComponent(path)}`;

/** Only a path within the app, so a crafted login link can't send the researcher to another site. */
export function afterLogin(redirect: string | null): string {
  return redirect?.startsWith("/") && !redirect.startsWith("//") && !redirect.startsWith("/\\") ? redirect : "/study/overview";
}
