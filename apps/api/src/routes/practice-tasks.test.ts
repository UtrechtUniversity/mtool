import type { PracticeTask } from "@mtool/schemas";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "../db/client.ts";
import { media, participantSessions, practiceTasks } from "../db/schema.ts";
import { validSettings } from "../fixtures.ts";
import { loggedIn, testApp } from "../test-util.ts";
import { mediaLink } from "./media.ts";

const task = (solution: [string, string, number][] = [["fish", "sea", 1]], fish = "/api/files/a/fish.png"): PracticeTask => ({
  icons: [{ name: "fish", image: { link: fish } }],
  fixedIcon: { name: "sea", image: { link: "/api/files/a/sea.png" } },
  positions: {},
  solution,
});

describe.runIf(process.env.DATABASE_URL)("practice tasks", () => {
  const conn = createDb(process.env.DATABASE_URL ?? "");
  const t = testApp(conn.db);
  afterAll(async () => {
    await t.app.close();
    await conn.close();
  });
  const inject = t.app.inject.bind(t.app);
  const create = (cookie: string, name: string, body = task()) => inject({ method: "POST", url: "/api/practice-tasks", payload: { name, task: body }, headers: { cookie } });
  const studyWith = async (cookie: string, topic: string, taskId: string) => {
    const settings = validSettings({ topic });
    settings.practice = { ...settings.practice, taskId };
    const res = await inject({ method: "POST", url: "/api/studies", payload: { settings }, headers: { cookie } });
    expect(res.statusCode).toBe(200);
    return res.json().id as string;
  };

  it("creates, edits, duplicates and deletes a practice task of the researcher only", async () => {
    const { cookie } = await loggedIn(t);
    const created = await create(cookie, "  Fishing  ");
    expect(created.statusCode).toBe(200);
    const { id } = created.json();
    expect(created.json()).toMatchObject({ name: "Fishing", task: task(), studies: [] });
    expect((await create(cookie, "Fishing")).json().message).toMatch(/already have a practice task with this name/);
    expect((await create(cookie, "Empty", { ...task(), solution: [] })).json().message).toBe("Please draw the solution of the practice task.");

    const updated = await inject({ method: "PUT", url: `/api/practice-tasks/${id}`, payload: { name: "Sailing", task: task([["fish", "sea", -2]]) }, headers: { cookie } });
    expect(updated.json()).toMatchObject({ name: "Sailing", task: { solution: [["fish", "sea", -2]] } });

    const copy = await inject({ method: "POST", url: `/api/practice-tasks/${id}/duplicate`, headers: { cookie } });
    expect(copy.json()).toMatchObject({ name: "Sailing (Copy)", task: { solution: [["fish", "sea", -2]] } });
    expect((await inject({ method: "GET", url: "/api/practice-tasks", headers: { cookie } })).json().map((x: { name: string }) => x.name)).toEqual(["Sailing", "Sailing (Copy)"]);

    const other = await loggedIn(t);
    expect((await inject({ method: "GET", url: "/api/practice-tasks", headers: { cookie: other.cookie } })).json()).toEqual([]);
    expect((await inject({ method: "GET", url: `/api/practice-tasks/${id}`, headers: { cookie: other.cookie } })).statusCode).toBe(404);
    expect((await inject({ method: "PUT", url: `/api/practice-tasks/${id}`, payload: { name: "Mine", task: task() }, headers: { cookie: other.cookie } })).statusCode).toBe(404);
    expect((await inject({ method: "POST", url: `/api/practice-tasks/${id}/duplicate`, headers: { cookie: other.cookie } })).statusCode).toBe(404);
    expect((await inject({ method: "DELETE", url: `/api/practice-tasks/${id}`, headers: { cookie: other.cookie } })).statusCode).toBe(404);
    // The same name is free for another researcher.
    expect((await create(other.cookie, "Sailing")).statusCode).toBe(200);

    expect((await inject({ method: "DELETE", url: `/api/practice-tasks/${id}`, headers: { cookie } })).statusCode).toBe(200);
    expect((await inject({ method: "GET", url: `/api/practice-tasks/${id}`, headers: { cookie } })).statusCode).toBe(404);
  });

  it("lists the studies that use a task with their sessions, and refuses to delete it while they do", async () => {
    const { cookie } = await loggedIn(t);
    const id = (await create(cookie, "Fishing")).json().id as string;
    const first = await studyWith(cookie, "Lake", id);
    await studyWith(cookie, "River", id);
    await conn.db.insert(participantSessions).values([{ studyId: first, id: "p1" }, { studyId: first, id: "p2" }]);

    const entry = (await inject({ method: "GET", url: `/api/practice-tasks/${id}`, headers: { cookie } })).json();
    expect(entry.studies.map((s: { topic: string; sessions: number }) => [s.topic, s.sessions])).toEqual([
      ["Lake", 2],
      ["River", 0],
    ]);

    const refused = await inject({ method: "DELETE", url: `/api/practice-tasks/${id}`, headers: { cookie } });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().message).toBe('Could not delete practice task! It is used in studies "Lake", "River".');
  });

  it("refuses a change that a study using the task can't draw", async () => {
    const { cookie } = await loggedIn(t);
    const id = (await create(cookie, "Fishing")).json().id as string;
    await studyWith(cookie, "Unsigned", id);
    const res = await inject({ method: "PUT", url: `/api/practice-tasks/${id}`, payload: { name: "Fishing", task: task([["fish", "sea", -1]]) }, headers: { cookie } });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/^Study "Unsigned" uses this practice task: .*arrow settings don't offer/);
  });

  it("never lets a study save and a change or delete of its task, made at the same time, both succeed", async () => {
    const { cookie } = await loggedIn(t);
    for (let round = 0; round < 10; round++) {
      const id = (await create(cookie, `Fishing ${round}`)).json().id as string;
      const settings = validSettings({ topic: `Lake ${round}` });
      settings.practice = { ...settings.practice, taskId: id };
      const save = inject({ method: "POST", url: "/api/studies", payload: { settings }, headers: { cookie } });
      const change =
        round % 2
          ? inject({ method: "DELETE", url: `/api/practice-tasks/${id}`, headers: { cookie } })
          : inject({ method: "PUT", url: `/api/practice-tasks/${id}`, payload: { name: `Fishing ${round}`, task: task([["fish", "sea", -1]]) }, headers: { cookie } });
      const results = await Promise.all([save, change]);
      expect(results.map((r) => r.statusCode).sort()).toEqual([200, 400]);
    }
  });

  it("keeps an image used in a practice task", async () => {
    const { cookie, id: accountId } = await loggedIn(t);
    const [image] = await conn.db.insert(media).values({ accountId, type: "image", name: "fish", filename: "fish.png", size: 1 }).returning();
    expect((await create(cookie, "Fishing", task(undefined, mediaLink(accountId, "fish.png")))).statusCode).toBe(200);
    const res = await inject({ method: "DELETE", url: `/api/media/${image!.id}`, headers: { cookie } });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toBe("Could not delete file! Currently in use in practice task.");
  });

  it("deletes the practice tasks with the account", async () => {
    const { cookie, id: accountId } = await loggedIn(t);
    await create(cookie, "Fishing");
    expect((await inject({ method: "DELETE", url: "/api/accounts/me", headers: { cookie } })).statusCode).toBe(200);
    expect(await conn.db.select().from(practiceTasks).where(eq(practiceTasks.accountId, accountId))).toEqual([]);
  });
});
