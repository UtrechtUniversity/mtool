import type { Account } from "@mtool/schemas";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "./api.ts";
import { currentAccount } from "./store.ts";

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
  });

  it("rejects on a network error", async () => {
    const done = api.upload(new FormData());
    FakeXhr.last.onerror?.();
    await expect(done).rejects.toBeInstanceOf(TypeError);
  });
});
