import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeOfflineSession, closeSession, markSubmitted, openOfflineSession, openSession, ownSubmittedUser, submittedUser, surveyUrl, upload } from "./session.ts";

class MemoryStorage {
  private items = new Map<string, string>();
  getItem = (k: string) => this.items.get(k) ?? null;
  setItem = (k: string, v: string) => void this.items.set(k, v);
  removeItem = (k: string) => void this.items.delete(k);
}

function navigation(type: string) {
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type } as PerformanceNavigationTiming]);
}

/** Web Locks as the browser grants them: one holder per name; a request waits until its signal aborts. */
class MemoryLocks {
  private held = new Set<string>();
  request(name: string, options: { signal: AbortSignal }, callback: () => Promise<void>) {
    if (!this.held.has(name)) {
      this.held.add(name);
      return callback();
    }
    return new Promise((_, reject) => options.signal.addEventListener("abort", () => reject(options.signal.reason)));
  }
}

/** A new page in the browser; `keepLocks` when other tabs still hold theirs, otherwise the previous page released them. */
function load(type: string, keepLocks?: MemoryLocks) {
  navigation(type);
  const locks = keepLocks ?? new MemoryLocks();
  vi.stubGlobal("navigator", { locks });
  return locks;
}

describe("participant sessions", () => {
  const studyId = "11111111-1111-4111-8111-111111111111";
  const location = { hash: "#mapping1" };
  beforeEach(() => {
    location.hash = "#mapping1";
    vi.stubGlobal("window", { localStorage: new MemoryStorage(), sessionStorage: new MemoryStorage(), location });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("keeps the participant of this tab on a reload, and starts a new one when the link is opened anew", async () => {
    load("navigate");
    const first = await openSession(studyId);
    expect(first.isNew).toBe(true);
    load("reload");
    expect(await openSession(studyId)).toEqual({ ...first, isNew: false });
    load("back_forward");
    expect(await openSession(studyId)).toEqual({ ...first, isNew: false });
    load("navigate");
    const next = await openSession(studyId);
    expect(next.isNew).toBe(true);
    expect(next.userId).not.toBe(first.userId);
  });

  it("starts a new participant when the link without a hash is opened in the tab that already shows it", async () => {
    load("navigate");
    const first = await openSession(studyId);
    load("reload");
    expect((await openSession(studyId)).isNew).toBe(false);
    location.hash = "";
    load("reload");
    const next = await openSession(studyId);
    expect(next.isNew).toBe(true);
    expect(next.userId).not.toBe(first.userId);
  });

  it("starts a new participant in a duplicated tab while the original tab still has its participant", async () => {
    const locks = load("navigate");
    const original = await openSession(studyId);
    load("back_forward", locks);
    const duplicate = await openSession(studyId);
    expect(duplicate.isNew).toBe(true);
    expect(duplicate.userId).not.toBe(original.userId);
  });

  it("gives a participant claimed by two tabs at the same moment to one of them only", async () => {
    load("navigate");
    const first = await openSession(studyId);
    load("reload");
    const both = await Promise.all([openSession(studyId), openSession(studyId)]);
    expect(both.filter((s) => !s.isNew)).toEqual([{ ...first, isNew: false }]);
    expect(both.filter((s) => s.isNew)).toHaveLength(1);
  });

  it("starts a new participant in the offline version when the study is opened anew, and keeps it on a reload", async () => {
    load("navigate");
    const first = await openOfflineSession(studyId);
    load("reload");
    expect(await openOfflineSession(studyId)).toEqual({ ...first, isNew: false });
    load("navigate");
    expect((await openOfflineSession(studyId)).userId).not.toBe(first.userId);
  });

  it("shows the thank-you page again on a reload only in the tab that submitted", async () => {
    const locks = load("navigate");
    const first = await openSession(studyId);
    closeSession(studyId);
    markSubmitted(studyId, first.userId);
    load("back_forward", locks);
    expect(await ownSubmittedUser(studyId)).toBeNull();
    load("reload");
    expect(await ownSubmittedUser(studyId)).toBe(first.userId);
    location.hash = "";
    expect(await ownSubmittedUser(studyId)).toBeNull();
  });

  it("remembers in this tab who submitted, while the next visit gets a new participant", async () => {
    load("navigate");
    const first = await openSession(studyId);
    closeSession(studyId);
    markSubmitted(studyId, first.userId);
    expect(submittedUser(studyId)).toBe(first.userId);
    load("reload");
    const next = await openSession(studyId);
    expect(next.isNew).toBe(true);
    expect(next.userId).not.toBe(first.userId);
    expect(submittedUser(studyId)).toBeNull();
  });

  it("forgets the submitted participant when the offline overview starts the study again", async () => {
    load("navigate");
    const first = await openOfflineSession(studyId);
    closeOfflineSession(studyId);
    markSubmitted(studyId, first.userId);
    closeOfflineSession(studyId);
    expect(submittedUser(studyId)).toBeNull();
  });

  it("does not retry an upload the server refuses because the session was submitted", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 409 })));
    expect(await upload(studyId, { id: "p1", duration: 1 })).toBe(true);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 500 })));
    expect(await upload(studyId, { id: "p1", duration: 1 })).toBe(false);
  });
});

describe("surveyUrl", () => {
  it("replaces {USER_ID}", () => {
    expect(surveyUrl("https://survey.example/?id={USER_ID}", "u1")).toBe("https://survey.example/?id=u1");
  });

  it("adds the ID to an absolute link before its fragment", () => {
    expect(surveyUrl("https://survey.example/start?lang=en#section", "u1")).toBe("https://survey.example/start?lang=en&id=u1#section");
  });

  it("adds the ID to a protocol-relative link before its fragment", () => {
    expect(surveyUrl("//survey.example/start#section", "u1")).toBe("//survey.example/start?id=u1#section");
  });

  it("adds the ID to a relative link with a query before its fragment", () => {
    expect(surveyUrl("start?lang=en#section", "u1")).toBe("start?lang=en&id=u1#section");
  });

  it("adds the ID to a relative link without a fragment", () => {
    expect(surveyUrl("start", "u 1")).toBe("start?id=u%201");
  });
});
