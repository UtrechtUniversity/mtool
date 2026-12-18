import type { Account } from "@mtool/schemas";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, afterLogin, api, errorMessage, loginLink } from "./api.ts";
import { currentAccount, expiries, sessionExpired } from "./store.ts";

type ProgressEvent = { lengthComputable: boolean; loaded: number; total: number };

class FakeXhr {
  static last: FakeXhr;
  upload: { onprogress?: (e: ProgressEvent) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  status = 0;
  responseText = "";
  sent?: unknown;
  constructor() {
    FakeXhr.last = this;
  }
  open() {}
  send(body: unknown) {
    this.sent = body;
  }
  getResponseHeader() {
    return "application/json; charset=utf-8";
  }
  respond(status: number, body: unknown) {
    this.status = status;
    this.responseText = JSON.stringify(body);
    this.onload?.();
  }
}

const entry = {
  id: "8f9b6d1e-2c3a-4b5d-9e7f-1a2b3c4d5e6f",
  type: "video",
  name: "intro",
  note: "",
  filename: "intro.mp4",
  link: "/media/intro.mp4",
  addedAt: "2026-11-28T10:00:00.000Z",
  folderId: null,
};

describe("api.upload", () => {
  beforeEach(() => vi.stubGlobal("XMLHttpRequest", FakeXhr));
  afterEach(() => vi.unstubAllGlobals());

  it("reports the upload progress and returns the media entry", async () => {
    const progress: number[] = [];
    const form = new FormData();
    const done = api.upload(form, (fraction) => progress.push(fraction));
    FakeXhr.last.upload.onprogress?.({ lengthComputable: true, loaded: 25, total: 100 });
    FakeXhr.last.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 });
    FakeXhr.last.respond(200, entry);
    expect(await done).toEqual(entry);
    expect(progress).toEqual([0.25, 1]);
    expect(FakeXhr.last.sent).toBe(form);
  });

  it("throws the server message", async () => {
    const done = api.upload(new FormData());
    FakeXhr.last.respond(403, { message: "Media file is too large. Allowed are 100 Mb." });
    await expect(done).rejects.toEqual(new ApiError(403, "Media file is too large. Allowed are 100 Mb."));
  });

  it("clears the account when the login has expired", async () => {
    currentAccount.set({ id: entry.id, email: "a@example.org" } as Account);
    const done = api.upload(new FormData());
    FakeXhr.last.respond(401, { message: "Not logged in." });
    await expect(done).rejects.toBeInstanceOf(ApiError);
    expect(currentAccount.get()).toBeNull();
    expect(sessionExpired.get()).toBe(true);
  });

  it("rejects on a network error", async () => {
    const done = api.upload(new FormData());
    FakeXhr.last.onerror?.();
    await expect(done).rejects.toBeInstanceOf(TypeError);
  });
});

describe("an expired login", () => {
  const unauthorized = () =>
    new Response(JSON.stringify({ message: "Sorry, you're not authorized! Please log in!" }), { status: 401, headers: { "content-type": "application/json" } });
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => unauthorized()));
    sessionExpired.set(false);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is reported when the app still had an account", async () => {
    currentAccount.set({ id: entry.id, email: "a@example.org" } as Account);
    const before = expiries.get();
    const err = await api.studies().catch((e: unknown) => e);
    expect(err).toEqual(new ApiError(401, "Sorry, you're not authorized! Please log in!", true));
    expect(errorMessage(err, "fallback")).toBeNull();
    expect(expiries.get()).toBe(before + 1);
    expect(currentAccount.get()).toBeNull();
    expect(sessionExpired.get()).toBe(true);
  });

  it("is not reported when nobody was logged in", async () => {
    currentAccount.set(null);
    expect(await api.me()).toBeNull();
    expect(sessionExpired.get()).toBe(false);
  });

  it("keeps its message when nobody was logged in, as for a wrong password", async () => {
    currentAccount.set(null);
    const err = await api.studies().catch((e: unknown) => e);
    expect(errorMessage(err, "fallback")).toBe("Sorry, you're not authorized! Please log in!");
  });
});

describe("returning after login", () => {
  it("links to the login page with the page to return to", () => {
    expect(loginLink("/study/edit/1?x=y")).toBe("/login?redirect=%2Fstudy%2Fedit%2F1%3Fx%3Dy");
  });

  it("returns to a page of the app", () => {
    expect(afterLogin("/media/overview")).toBe("/media/overview");
  });

  it("goes to the studies without a page or for another site", () => {
    for (const redirect of [null, "", "https://example.org", "//example.org", "/\\example.org"]) expect(afterLogin(redirect)).toBe("/study/overview");
  });
});
