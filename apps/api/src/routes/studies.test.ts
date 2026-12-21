import { DEFAULT_PRACTICE_HELP_TEXT, participantStudy } from "@mtool/schemas";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "../db/client.ts";
import { media, participantSessions, studies } from "../db/schema.ts";
import { validSettings } from "../fixtures.ts";
import { loggedIn, testApp } from "../test-util.ts";
import { mediaLink } from "./media.ts";

describe.runIf(process.env.DATABASE_URL)("studies and participant sessions", () => {
  const conn = createDb(process.env.DATABASE_URL ?? "");
  const t = testApp(conn.db);
  afterAll(async () => {
    await t.app.close();
    await conn.close();
  });
  const inject = t.app.inject.bind(t.app);

  async function createStudy(cookie: string, settings = validSettings()) {
    const res = await inject({ method: "POST", url: "/api/studies", payload: { settings }, headers: { cookie } });
    expect(res.statusCode).toBe(200);
    return res.json() as { id: string; link: string; createdAt: string; updatedAt: string };
  }

  it("compresses the list of studies for clients that accept it (#69)", async () => {
    const { cookie } = await loggedIn(t);
    await createStudy(cookie);
    const res = await inject({ method: "GET", url: "/api/studies", headers: { cookie, "accept-encoding": "gzip" } });
    expect(res.headers["content-encoding"]).toBe("gzip");
    expect(res.rawPayload.length).toBeLessThan(JSON.stringify(validSettings()).length);
  });

  it("creates, lists, edits and deletes a study", async () => {
    const { cookie } = await loggedIn(t);
    const study = await createStudy(cookie);
    expect(study.link).toBe(`http://localhost:5174/studies/${study.id}`);
    expect((await inject({ method: "GET", url: "/api/studies", headers: { cookie } })).json()).toHaveLength(1);

    const settings = validSettings({ topic: "Renamed", mapping2: null });
    const updated = await inject({ method: "PUT", url: `/api/studies/${study.id}`, payload: { settings }, headers: { cookie } });
    expect(updated.json().settings).toMatchObject({ topic: "Renamed", mapping2: null });

    const other = await loggedIn(t);
    expect((await inject({ method: "GET", url: `/api/studies/${study.id}`, headers: { cookie: other.cookie } })).statusCode).toBe(404);
    expect((await inject({ method: "DELETE", url: `/api/studies/${study.id}`, headers: { cookie: other.cookie } })).statusCode).toBe(404);

    expect((await inject({ method: "DELETE", url: `/api/studies/${study.id}`, headers: { cookie } })).statusCode).toBe(200);
    expect((await inject({ method: "GET", url: `/api/session-data?study-id=${study.id}` })).statusCode).toBe(404);
  });

  it("keeps study names unique per researcher and duplicates with a unique name", async () => {
    const { cookie } = await loggedIn(t);
    const fish = await createStudy(cookie, validSettings({ topic: "Fish" }));
    const wind = await createStudy(cookie, validSettings({ topic: "Wind" }));
    const message = "You already have a study with this name. Please choose another name.";

    const again = await inject({ method: "POST", url: "/api/studies", payload: { settings: validSettings({ topic: "Fish" }) }, headers: { cookie } });
    expect(again.statusCode).toBe(400);
    expect(again.json().message).toBe(message);
    const rename = await inject({ method: "PUT", url: `/api/studies/${wind.id}`, payload: { settings: validSettings({ topic: "Fish" }) }, headers: { cookie } });
    expect(rename.statusCode).toBe(400);
    expect(rename.json().message).toBe(message);
    const keep = await inject({ method: "PUT", url: `/api/studies/${fish.id}`, payload: { settings: validSettings({ topic: "Fish" }) }, headers: { cookie } });
    expect(keep.statusCode).toBe(200);

    const duplicate = async (id: string) => (await inject({ method: "POST", url: `/api/studies/${id}/duplicate`, headers: { cookie } })).json();
    const copy = await duplicate(fish.id);
    const saved = (await inject({ method: "GET", url: `/api/studies/${fish.id}`, headers: { cookie } })).json().settings;
    expect(copy.settings).toEqual({ ...saved, topic: "Fish (Copy)" });
    expect(copy.id).not.toBe(fish.id);
    expect((await duplicate(fish.id)).settings.topic).toBe("Fish (Copy 2)");
    expect((await duplicate(copy.id)).settings.topic).toBe("Fish (Copy 3)");

    const other = await loggedIn(t);
    expect((await createStudy(other.cookie, validSettings({ topic: "Fish" }))).id).toBeDefined();
    const otherDuplicate = await inject({ method: "POST", url: `/api/studies/${fish.id}/duplicate`, headers: { cookie: other.cookie } });
    expect(otherDuplicate.statusCode).toBe(404);
  });

  // Surya's version sent only the rename of the study's media folder, not the study itself (#75).
  it("saves a renamed study under its new name everywhere", async () => {
    const { cookie } = await loggedIn(t);
    const task = {
      icons: [{ name: "fish", image: { link: "/api/files/a/fish.png" } }],
      fixedIcon: { name: "sea", image: { link: "/api/files/a/sea.png" } },
      positions: {},
      solution: [["fish", "sea", 1]],
    };
    const saved = await inject({ method: "POST", url: "/api/practice-tasks", payload: { name: "Fishing", task }, headers: { cookie } });
    const settings = validSettings({ topic: "Fish" });
    settings.practice = { ...settings.practice, taskId: saved.json().id };
    const study = await createStudy(cookie, settings);

    const renamed = await inject({ method: "PUT", url: `/api/studies/${study.id}`, payload: { settings: { ...settings, topic: "Fish stock" } }, headers: { cookie } });
    expect(renamed.statusCode).toBe(200);
    expect((await inject({ method: "GET", url: `/api/studies/${study.id}`, headers: { cookie } })).json().settings.topic).toBe("Fish stock");
    expect((await inject({ method: "GET", url: "/api/studies", headers: { cookie } })).json().map((s: { settings: { topic: string } }) => s.settings.topic)).toEqual(["Fish stock"]);
    expect(participantStudy.parse((await inject({ method: "GET", url: `/api/session-data?study-id=${study.id}` })).json()).title).toBe("Fish stock");
    expect((await inject({ method: "GET", url: `/api/practice-tasks/${saved.json().id}`, headers: { cookie } })).json().studies).toEqual([{ id: study.id, topic: "Fish stock", sessions: 0 }]);
    // The old name is free again.
    expect((await createStudy(cookie, validSettings({ topic: "Fish" }))).id).toBeDefined();
  });

  it("refuses invalid settings", async () => {
    const { cookie } = await loggedIn(t);
    const post = (settings: unknown) => inject({ method: "POST", url: "/api/studies", payload: { settings }, headers: { cookie } });
    expect((await post(validSettings({ topic: " " }))).statusCode).toBe(400);
    expect((await post(validSettings({ mapping1: null, mapping2: null, barChart: null }))).statusCode).toBe(400);
    const bar = validSettings();
    bar.barChart!.xStepSize = 3;
    expect((await post(bar)).statusCode).toBe(400);
  });

  it("refuses a bar chart axis without a range or with an increment that doesn't divide it, and keeps serving a study saved with one (#187)", async () => {
    const { cookie, id } = await loggedIn(t);
    const study = await createStudy(cookie);
    const oneBar = validSettings({ topic: "One bar" });
    oneBar.barChart = { ...oneBar.barChart!, xEnd: oneBar.barChart!.xStart };
    const uneven = validSettings({ topic: "Uneven" });
    uneven.barChart = { ...uneven.barChart!, yStart: 0, yEnd: 10, yStepSize: 3 };
    for (const [settings, message] of [
      [oneBar, "Bar chart X-axis start has to be smaller than X-axis end."],
      [uneven, "The Y-axis increment must divide the range from Y-axis start to Y-axis end (0 to 10) evenly."],
    ] as const) {
      for (const [method, url] of [["POST", "/api/studies"], ["PUT", `/api/studies/${study.id}`]] as const) {
        const refused = await inject({ method, url, payload: { settings }, headers: { cookie } });
        expect(refused.statusCode).toBe(400);
        expect(refused.json().message).toBe(message);
      }
      // Saved before the check: the list and the study load, and it runs for participants.
      const [stored] = await conn.db.insert(studies).values({ accountId: id, settings }).returning();
      expect((await inject({ method: "GET", url: `/api/studies/${stored!.id}`, headers: { cookie } })).statusCode).toBe(200);
      expect((await inject({ method: "GET", url: `/api/session-data?study-id=${stored!.id}` })).statusCode).toBe(200);
    }
    const list = await inject({ method: "GET", url: "/api/studies", headers: { cookie } });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(3);
  });

  it("refuses a fixed or start icon that is also an icon, and keeps serving a study saved with one (#272)", async () => {
    const { cookie } = await loggedIn(t);
    const study = await createStudy(cookie);
    const twice = validSettings();
    twice.mapping2!.icons[0]!.use = false;
    twice.mapping2!.fixedIcon.image = twice.mapping2!.icons[0]!.image;
    expect((await inject({ method: "PUT", url: `/api/studies/${study.id}`, payload: { settings: twice }, headers: { cookie } })).statusCode).toBe(200);
    twice.mapping2!.icons[0]!.use = true;
    for (const [method, url] of [["POST", "/api/studies"], ["PUT", `/api/studies/${study.id}`]] as const) {
      const refused = await inject({ method, url, payload: { settings: { ...twice, topic: "Twice" } }, headers: { cookie } });
      expect(refused.statusCode).toBe(400);
      expect(refused.json().message).toBe('Mapping Screen 2 has more than one icon named "A". Please choose a different image for each icon.');
    }
    const start = validSettings({ topic: "Start" });
    start.mapping1!.startIcon!.image = start.mapping1!.icons[1]!.image;
    expect((await inject({ method: "POST", url: "/api/studies", payload: { settings: start }, headers: { cookie } })).json().message).toMatch(/Mapping Screen 1 .* named "B"/);

    await conn.db.update(studies).set({ settings: twice }).where(eq(studies.id, study.id));
    expect((await inject({ method: "GET", url: "/api/studies", headers: { cookie } })).statusCode).toBe(200);
    expect((await inject({ method: "GET", url: `/api/studies/${study.id}`, headers: { cookie } })).statusCode).toBe(200);
    const served = participantStudy.parse((await inject({ method: "GET", url: `/api/session-data?study-id=${study.id}` })).json());
    expect(served.mapping2?.fixedIcon).toBe(twice.mapping2!.icons[0]!.image.link);
  });

  it("refuses two icons with the same name on a screen, and keeps a study saved with them working (#111)", async () => {
    const { cookie, id } = await loggedIn(t);
    const twice = validSettings({ barChart: null });
    twice.mapping1!.icons[1] = { ...twice.mapping1!.icons[0]!, use: false };
    const message = 'Mapping Screen 1 has more than one icon named "A". Please choose a different image for each icon.';
    const study = await createStudy(cookie, validSettings({ barChart: null }));
    for (const [method, url] of [["POST", "/api/studies"], ["PUT", `/api/studies/${study.id}`]] as const) {
      const refused = await inject({ method, url, payload: { settings: { ...twice, topic: "Twice" } }, headers: { cookie } });
      expect(refused.statusCode).toBe(400);
      expect(refused.json()).toEqual({ message });
    }

    // Saved before the check: it loads, duplicates, runs for participants and exports.
    twice.mapping1!.icons[1]!.use = true;
    const [stored] = await conn.db.insert(studies).values({ accountId: id, settings: { ...twice, topic: "Stored" } }).returning();
    expect((await inject({ method: "GET", url: `/api/studies/${stored!.id}`, headers: { cookie } })).statusCode).toBe(200);
    expect((await inject({ method: "POST", url: `/api/studies/${stored!.id}/duplicate`, headers: { cookie } })).statusCode).toBe(200);
    const p = participantStudy.parse((await inject({ method: "GET", url: `/api/session-data?study-id=${stored!.id}` })).json());
    expect(p.mapping1!.icons.filter((i) => i.name === "A")).toHaveLength(1);
    const upload = { studyId: stored!.id, session: { id: "p1", mapping1Result: { start: "s1", duration: 5, connections: [["A", "C", 1]] } } };
    expect((await inject({ method: "POST", url: "/api/session-data", payload: upload })).statusCode).toBe(200);
    const csv = await inject({ method: "GET", url: `/api/studies/${stored!.id}/session-data.csv`, headers: { cookie } });
    expect(csv.body.split("\n")[1]).toBe("p1,,,mapping1,s1,5,A,C,1,no,");
  });

  it("refuses an icon without an image, and an icon with the name of an uploaded fixed or start icon (#111)", async () => {
    const { cookie } = await loggedIn(t);
    const post = async (settings: ReturnType<typeof validSettings>) =>
      (await inject({ method: "POST", url: "/api/studies", payload: { settings }, headers: { cookie } })).json();
    const empty = validSettings({ topic: "Empty" });
    empty.mapping1!.icons.push({ name: "", image: { link: "" }, use: false });
    expect(await post(empty)).toEqual({ message: "Icon 16 of Mapping Screen 1 has no image. Please choose an image or delete the icon." });
    const fixed = validSettings({ topic: "Fixed" });
    fixed.mapping2!.fixedIcon = { ...fixed.mapping2!.fixedIcon, image: { link: "/api/files/a/c.png" }, name: "C" };
    expect(await post(fixed)).toEqual({ message: 'Mapping Screen 2 has more than one icon named "C". Please choose a different image for each icon.' });
    const start = validSettings({ topic: "Start" });
    start.mapping1!.startIcon = { ...start.mapping1!.startIcon!, image: { link: "/api/files/a/d.png" }, name: "D" };
    expect(await post(start)).toEqual({ message: 'Mapping Screen 1 has more than one icon named "D". Please choose a different image for each icon.' });
  });

  it("sanitises the consent text, welcome, end of study message and task reminder on save", async () => {
    const { cookie } = await loggedIn(t);
    const xss = '<p>Hi<script>alert(1)</script><img src=x onerror="alert(1)"><a href="javascript:alert(1)">link</a></p>';
    const settings = validSettings({ consentText: xss });
    settings.introduction.message = xss;
    settings.thankYou.message = xss;
    settings.mapping1!.reminder = xss;
    const study = await createStudy(cookie, settings);
    const saved = (await inject({ method: "GET", url: `/api/studies/${study.id}`, headers: { cookie } })).json().settings;
    for (const text of [saved.consentText, saved.introduction.message, saved.thankYou.message, saved.mapping1.reminder]) expect(text).toBe("<p>Hi<a>link</a></p>");

    const empty = validSettings();
    empty.mapping1 = { ...empty.mapping1!, instruction: "text", instructionText: "<script>alert(1)</script>" };
    const res = await inject({ method: "PUT", url: `/api/studies/${study.id}`, payload: { settings: empty }, headers: { cookie } });
    expect(res.statusCode).toBe(400);
  });

  it("keeps the instruction audio of a duplicated study, also when it was saved before the setting (#354)", async () => {
    const { cookie } = await loggedIn(t);
    const before = validSettings({ topic: "Before" });
    delete before.instructionAudio;
    for (const settings of [before, validSettings({ topic: "Off", instructionAudio: false }), validSettings({ topic: "On", instructionAudio: true })]) {
      const study = await createStudy(cookie, settings);
      const copy = (await inject({ method: "POST", url: `/api/studies/${study.id}/duplicate`, headers: { cookie } })).json();
      expect(copy.settings.instructionAudio).toBe(settings.instructionAudio);
    }
  });

  it("saves a study without a welcome and end of study message, and gives participants none (#349)", async () => {
    const { cookie } = await loggedIn(t);
    const settings = validSettings();
    settings.introduction.message = "";
    settings.thankYou.message = "<p></p>";
    const study = await createStudy(cookie, settings);
    const opened = await inject({ method: "GET", url: `/api/studies/${study.id}`, headers: { cookie } });
    const saved = await inject({ method: "PUT", url: `/api/studies/${study.id}`, payload: { settings: opened.json().settings }, headers: { cookie } });
    expect(saved.statusCode).toBe(200);
    const participant = await inject({ method: "GET", url: `/api/session-data?study-id=${study.id}` });
    expect(participant.statusCode).toBe(200);
    expect(participant.json()).toMatchObject({ welcome: "", thanks: "<p></p>" });
  });

  it("opens and saves a study with the Task reminder button text of #205, and no longer gives it to participants (#243)", async () => {
    const { cookie } = await loggedIn(t);
    const settings = validSettings();
    settings.mapping1!.reminder = "<p>Connect the icons</p>";
    settings.mapping1!.reminderLabel = "Aufgabe";
    const study = await createStudy(cookie, settings);
    const opened = await inject({ method: "GET", url: `/api/studies/${study.id}`, headers: { cookie } });
    expect(opened.statusCode).toBe(200);
    const saved = await inject({ method: "PUT", url: `/api/studies/${study.id}`, payload: { settings: opened.json().settings }, headers: { cookie } });
    expect(saved.statusCode).toBe(200);
    const participant = (await inject({ method: "GET", url: `/api/session-data?study-id=${study.id}` })).json();
    expect(participant.mapping1.reminder).toBe("<p>Connect the icons</p>");
    expect(participant.mapping1).not.toHaveProperty("reminderLabel");
  });

  it("gives participants the study and exports their sessions", async () => {
    const { cookie } = await loggedIn(t);
    const settings = validSettings({ consentText: "Do you agree?", survey: "https://survey.example/?id={USER_ID}" });
    settings.mapping1!.icons[1]!.use = false;
    settings.mapping1!.fixedIcon.position = "center";
    const study = await createStudy(cookie, settings);

    const res = await inject({ method: "GET", url: `/api/session-data?study-id=${study.id}` });
    const p = participantStudy.parse(res.json());
    expect(p).toMatchObject({ title: "Fish stock", welcome: "Welcome!", useConsent: true, survey: "https://survey.example/?id={USER_ID}" });
    expect(p.mapping1!.icons.map((i) => i.name)).not.toContain("B");
    expect(p.mapping1!.fixedIconPosition).toBe("center");
    expect(p.mapping1!.fixedIconMovable).toBe(false);

    const post = (session: object) => inject({ method: "POST", url: "/api/session-data", payload: { studyId: study.id, session } });
    expect((await post({ id: "p1", startedAt: "2022-09-21T08:15:03.000Z" })).statusCode).toBe(200);
    await post({ id: "p1", mapping1Result: { start: "s1", duration: 66.6, connections: [["O", "Y", 3]] } });
    // Uploading a screen again overwrites it.
    await post({ id: "p1", mapping1Result: { start: "s1", duration: 70, version: 2, connections: [["self-efficacy", "Y", -2], ["C", "Y", 0]], fixedIcon: { x: 0.5, y: 0.25 } } });
    // An older autosave that arrives late does not overwrite the newer one.
    await post({ id: "p1", mapping1Result: { start: "s1", duration: 68, version: 1, connections: [["O", "Y", 3]] } });
    await post({ id: "p1", barChartResult: { start: "s2", duration: 5, bars: [[2020, 3]] } });
    await post({ id: "p1", duration: 123.4 });
    await post({ id: "p2", startedAt: "2022-09-22T08:00:00.000Z" });

    const csv = await inject({ method: "GET", url: `/api/studies/${study.id}/session-data.csv`, headers: { cookie } });
    expect(csv.headers["content-disposition"]).toBe(`attachment; filename="mtool_${study.id}.csv"`);
    expect(csv.body.split("\n")).toEqual([
      "User_ID,Total_Start,Total_Duration,Type,Start mapping screen,Duration mapping screen,From,To,Weight,Year,Fish,Completed,Finished_At",
      "p1,Wed Sep 21 08:15:03 UTC 2022,123.4,mapping1,s1,70,self-efficacy,Y,-2,,,yes,",
      "p1,Wed Sep 21 08:15:03 UTC 2022,123.4,mapping1,s1,70,C,Y,0,,,yes,",
      "p1,Wed Sep 21 08:15:03 UTC 2022,123.4,barChart,s2,5,,,,2020,3,yes,",
      "p2,Thu Sep 22 08:00:00 UTC 2022,,,,,,,,,,no,",
      "",
    ]);
    const list = (await inject({ method: "GET", url: "/api/studies", headers: { cookie } })).json() as { sessions: object }[];
    expect(list[0]!.sessions).toEqual({ total: 2, incomplete: 1, lastFinishedAt: null });

    const other = await loggedIn(t);
    expect((await inject({ method: "GET", url: `/api/studies/${study.id}/session-data.csv`, headers: { cookie: other.cookie } })).statusCode).toBe(404);
    expect((await inject({ method: "POST", url: "/api/session-data", payload: { studyId: crypto.randomUUID(), session: { id: "x" } } })).statusCode).toBe(404);
  });

  it("exports no place for a movable fixed icon and no X and Y without a bar chart (#202)", async () => {
    const { cookie } = await loggedIn(t);
    const settings = validSettings({ barChart: null });
    settings.mapping1!.fixedIcon.movable = true;
    const study = await createStudy(cookie, settings);
    const mapping1Result = { start: "s1", duration: 5, connections: [["A", "Y", 2]], fixedIcon: { x: 0.5, y: 0.25 } };
    expect((await inject({ method: "POST", url: "/api/session-data", payload: { studyId: study.id, session: { id: "p1", mapping1Result } } })).statusCode).toBe(200);

    const csv = await inject({ method: "GET", url: `/api/studies/${study.id}/session-data.csv`, headers: { cookie } });
    expect(csv.body.split("\n")).toEqual([
      "User_ID,Total_Start,Total_Duration,Type,Start mapping screen,Duration mapping screen,From,To,Weight,Completed,Finished_At",
      "p1,,,mapping1,s1,5,A,Y,2,no,",
      "",
    ]);
  });

  it("keeps one result per screen when the same upload arrives twice or concurrently", async () => {
    const { cookie } = await loggedIn(t);
    const study = await createStudy(cookie, validSettings({ barChart: null }));
    const mapping1Result = { start: "s1", duration: 5, connections: [["A", "Y", 2], ["A", "B", 0]] };
    const post = (session: object) => inject({ method: "POST", url: "/api/session-data", payload: { studyId: study.id, session } });
    const uploads = [{ id: "p1", startedAt: "2022-09-21T08:15:03.000Z" }, { id: "p1", mapping1Result }, { id: "p1", mapping1Result }, { id: "p1", duration: 9 }];
    const results = await Promise.all([...uploads, ...uploads, ...uploads].map(post));
    expect(results.map((r) => r.statusCode)).toEqual(Array(12).fill(200));
    expect((await post({ id: "p1", mapping1Result })).statusCode).toBe(200);

    const csv = await inject({ method: "GET", url: `/api/studies/${study.id}/session-data.csv`, headers: { cookie } });
    expect(csv.body.split("\n")).toEqual([
      "User_ID,Total_Start,Total_Duration,Type,Start mapping screen,Duration mapping screen,From,To,Weight,Completed,Finished_At",
      "p1,Wed Sep 21 08:15:03 UTC 2022,9.0,mapping1,s1,5,A,Y,2,yes,",
      "p1,Wed Sep 21 08:15:03 UTC 2022,9.0,mapping1,s1,5,A,B,0,yes,",
      "",
    ]);
  });

  it("records when a session is submitted and refuses changes after it", async () => {
    const { cookie } = await loggedIn(t);
    const study = await createStudy(cookie, validSettings({ barChart: null }));
    const post = (session: object) => inject({ method: "POST", url: "/api/session-data", payload: { studyId: study.id, session } });
    const mapping1Result = { start: "s1", duration: 5, connections: [["A", "Y", 2]] };
    expect((await post({ id: "p1", startedAt: "2022-09-21T08:15:03.000Z" })).statusCode).toBe(200);
    expect((await post({ id: "p1", mapping1Result, duration: 9, finishedAt: "2022-09-21T08:17:06.000Z" })).statusCode).toBe(200);

    const refused = await post({ id: "p1", mapping1Result: { ...mapping1Result, version: 2, connections: [["B", "Y", 1]] } });
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toEqual({ message: "This session has been submitted and can't be changed." });
    expect((await post({ id: "p1", finishedAt: "2022-09-21T09:00:00.000Z" })).statusCode).toBe(409);
    // Uploading only the ID changes nothing, so it is not refused.
    expect((await post({ id: "p1" })).statusCode).toBe(200);

    const csv = await inject({ method: "GET", url: `/api/studies/${study.id}/session-data.csv`, headers: { cookie } });
    expect(csv.body.split("\n")[1]).toBe("p1,Wed Sep 21 08:15:03 UTC 2022,9.0,mapping1,s1,5,A,Y,2,yes,Wed Sep 21 08:17:06 UTC 2022");
    const list = (await inject({ method: "GET", url: "/api/studies", headers: { cookie } })).json() as { sessions: object }[];
    expect(list[0]!.sessions).toEqual({ total: 1, incomplete: 0, lastFinishedAt: "2022-09-21T08:17:06.000Z" });
  });

  it("records when the study itself was last saved, not when a participant session arrived (#279)", async () => {
    const { cookie } = await loggedIn(t);
    const created = await createStudy(cookie);
    expect(created.updatedAt).toBe(created.createdAt);
    const listed = async () => ((await inject({ method: "GET", url: "/api/studies", headers: { cookie } })).json() as { updatedAt: string }[])[0]!.updatedAt;

    const session = { id: "p1", startedAt: "2022-09-21T08:15:03.000Z", duration: 9, finishedAt: "2022-09-21T08:17:06.000Z" };
    expect((await inject({ method: "POST", url: "/api/session-data", payload: { studyId: created.id, session } })).statusCode).toBe(200);
    expect(await listed()).toBe(created.updatedAt);

    const saved = await inject({ method: "PUT", url: `/api/studies/${created.id}`, payload: { settings: validSettings({ topic: "Renamed" }) }, headers: { cookie } });
    const { createdAt, updatedAt } = saved.json() as { createdAt: string; updatedAt: string };
    expect(createdAt).toBe(created.createdAt);
    expect(Date.parse(updatedAt)).toBeGreaterThan(Date.parse(created.updatedAt));
    expect(await listed()).toBe(updatedAt);
  });

  it("keeps icon names with hyphens, commas and quotes from upload to export", async () => {
    const { cookie } = await loggedIn(t);
    const study = await createStudy(cookie, validSettings({ barChart: null }));
    const connections = [["self-efficacy", 'fish "stock", sea', -2], ["a,b", "self-efficacy", 1]];
    const upload = { studyId: study.id, session: { id: "p1", mapping1Result: { start: "s1", duration: 5, connections } } };
    expect((await inject({ method: "POST", url: "/api/session-data", payload: upload })).statusCode).toBe(200);

    const csv = await inject({ method: "GET", url: `/api/studies/${study.id}/session-data.csv`, headers: { cookie } });
    expect(csv.body.split("\n")).toEqual([
      "User_ID,Total_Start,Total_Duration,Type,Start mapping screen,Duration mapping screen,From,To,Weight,Completed,Finished_At",
      'p1,,,mapping1,s1,5,self-efficacy,"fish ""stock"", sea",-2,no,',
      'p1,,,mapping1,s1,5,"a,b",self-efficacy,1,no,',
      "",
    ]);
  });

  it("passes the weighted arrows setting to participants", async () => {
    const { cookie } = await loggedIn(t);
    const weighted = await createStudy(cookie);
    const unweighted = await createStudy(cookie, validSettings({ topic: "Unweighted", weightedArrows: false }));
    const get = async (id: string) => participantStudy.parse((await inject({ method: "GET", url: `/api/session-data?study-id=${id}` })).json());
    expect((await get(weighted.id)).useWeightedArrows).toBe(true);
    expect((await get(unweighted.id)).useWeightedArrows).toBe(false);
  });

  it("passes the custom concepts setting to participants and marks their concepts in the export", async () => {
    const { cookie } = await loggedIn(t);
    const off = await createStudy(cookie, validSettings({ barChart: null }));
    const before = validSettings({ topic: "Saved before #25", barChart: null });
    delete before.customIcons;
    const old = await createStudy(cookie, before);
    const on = await createStudy(cookie, validSettings({ topic: "Own concepts", barChart: null, customIcons: true }));
    const get = async (id: string) => participantStudy.parse((await inject({ method: "GET", url: `/api/session-data?study-id=${id}` })).json());
    expect((await get(off.id)).customIcons).toBe(false);
    expect((await get(old.id)).customIcons).toBe(false);
    expect((await get(on.id)).customIcons).toBe(true);
    expect((await inject({ method: "GET", url: `/api/studies/${on.id}`, headers: { cookie } })).json()).toMatchObject({ settings: { customIcons: true } });

    const mapping1Result = { start: "s1", duration: 5, connections: [["self-efficacy", 'fish "stock", sea', 2], ["A", "self-efficacy", -1]], customIcons: ["self-efficacy", 'fish "stock", sea'] };
    expect((await inject({ method: "POST", url: "/api/session-data", payload: { studyId: on.id, session: { id: "p1", mapping1Result } } })).statusCode).toBe(200);
    const csv = await inject({ method: "GET", url: `/api/studies/${on.id}/session-data.csv`, headers: { cookie } });
    expect(csv.body.split("\n").slice(1, 3)).toEqual(['p1,,,mapping1,s1,5,self-efficacy,"fish ""stock"", sea",2,no,yes,yes,', "p1,,,mapping1,s1,5,A,self-efficacy,-1,no,no,yes,"]);
  });

  it("exports From_Custom and To_Custom only when participants can add concepts or a session has one (#296)", async () => {
    const { cookie } = await loggedIn(t);
    const header = (custom: boolean) =>
      `User_ID,Total_Start,Total_Duration,Type,Start mapping screen,Duration mapping screen,From,To,Weight,Completed,${custom ? "From_Custom,To_Custom," : ""}Finished_At`;
    const exported = async (id: string) => (await inject({ method: "GET", url: `/api/studies/${id}/session-data.csv`, headers: { cookie } })).body.split("\n").slice(0, 2);
    const upload = (studyId: string, mapping1Result: object) => inject({ method: "POST", url: "/api/session-data", payload: { studyId, session: { id: "p1", mapping1Result } } });
    const arrow = { start: "s1", duration: 5, connections: [["A", "Y", 1]] };

    const off = await createStudy(cookie, validSettings({ topic: "Off", barChart: null }));
    expect((await upload(off.id, arrow)).statusCode).toBe(200);
    expect(await exported(off.id)).toEqual([header(false), "p1,,,mapping1,s1,5,A,Y,1,no,"]);

    const on = await createStudy(cookie, validSettings({ topic: "On", barChart: null, customIcons: true }));
    expect((await upload(on.id, arrow)).statusCode).toBe(200);
    expect(await exported(on.id)).toEqual([header(true), "p1,,,mapping1,s1,5,A,Y,1,no,no,no,"]);

    // Turned off after a participant had already added a concept.
    const settings = validSettings({ topic: "Switched off", barChart: null, customIcons: true });
    const switched = await createStudy(cookie, settings);
    expect((await upload(switched.id, { ...arrow, connections: [["mine", "Y", 1]], customIcons: ["mine"] })).statusCode).toBe(200);
    const put = await inject({ method: "PUT", url: `/api/studies/${switched.id}`, payload: { settings: { ...settings, customIcons: false } }, headers: { cookie } });
    expect(put.statusCode).toBe(200);
    expect(await exported(switched.id)).toEqual([header(true), "p1,,,mapping1,s1,5,mine,Y,1,no,yes,no,"]);
  });

  it("passes the icon labels to participants", async () => {
    const { cookie } = await loggedIn(t);
    const settings = validSettings();
    settings.mapping1!.icons[0]!.label = "  Fish stock  ";
    const study = await createStudy(cookie, settings);
    const p = participantStudy.parse((await inject({ method: "GET", url: `/api/session-data?study-id=${study.id}` })).json());
    expect(p.mapping1!.icons.map((i) => i.label)).toEqual(["Fish stock", ...Array(p.mapping1!.icons.length - 1).fill("")]);
  });

  it("passes the saved Practice task of a study to participants", async () => {
    const { cookie } = await loggedIn(t);
    const task = {
      icons: [
        { name: "fish", image: { link: "/api/files/a/fish.png" } },
        { name: "boat", image: { link: "/api/files/a/boat.png" }, audio: { link: "/api/files/a/boat.mp3" } },
      ],
      fixedIcon: { name: "sea", image: { link: "/api/files/a/sea.png" } },
      positions: { fish: { x: 0.2, y: 0.3 }, sea: { x: 0.9, y: 0.75 } },
      solution: [["fish", "sea", 2]] as [string, string, number][],
    };
    const saved = await inject({ method: "POST", url: "/api/practice-tasks", payload: { name: "Fishing", task }, headers: { cookie } });
    expect(saved.statusCode).toBe(200);
    const settings = validSettings();
    settings.practice = { ...settings.practice, taskId: saved.json().id, helpText: "  Draw the arrows.  " };
    const study = await createStudy(cookie, settings);
    expect((await inject({ method: "GET", url: `/api/studies/${study.id}`, headers: { cookie } })).json().settings.practice).toMatchObject({
      taskId: saved.json().id,
      helpText: "Draw the arrows.",
    });

    const p = participantStudy.parse((await inject({ method: "GET", url: `/api/session-data?study-id=${study.id}` })).json());
    expect(p.practice.helpText).toBe("Draw the arrows.");
    expect(p.practice.task).toEqual({
      icons: [
        { name: "fish", image: "/api/files/a/fish.png", audio: "", label: "" },
        { name: "boat", image: "/api/files/a/boat.png", audio: "/api/files/a/boat.mp3", label: "" },
      ],
      fixedIcon: "/api/files/a/sea.png",
      fixedIconName: "sea",
      positions: task.positions,
      solution: task.solution,
    });

    // Without one, participants get the default task; a study saved without a written instruction stays without (#455).
    const { helpText, ...practice } = validSettings().practice;
    expect(helpText).toBe(DEFAULT_PRACTICE_HELP_TEXT);
    const plain = participantStudy.parse((await inject({ method: "GET", url: `/api/session-data?study-id=${(await createStudy(cookie, validSettings({ topic: "Plain", practice }))).id}` })).json());
    expect(plain.practice).toMatchObject({ task: null, helpText: "" });
  });

  it("refuses a Practice task the study's arrows can't draw, or of another researcher", async () => {
    const { cookie } = await loggedIn(t);
    const task = {
      icons: [{ name: "fish", image: { link: "/api/files/a/fish.png" } }],
      fixedIcon: { name: "sea", image: { link: "/api/files/a/sea.png" } },
      positions: {},
      solution: [["fish", "sea", -1]] as [string, string, number][],
    };
    const taskId = (await inject({ method: "POST", url: "/api/practice-tasks", payload: { name: "Negative", task }, headers: { cookie } })).json().id as string;
    const post = (c: string, s: unknown) => inject({ method: "POST", url: "/api/studies", payload: { settings: s }, headers: { cookie: c } });
    const unsigned = validSettings({ topic: "Unsigned" });
    unsigned.practice = { ...unsigned.practice, taskId };
    const refused = await post(cookie, unsigned);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().message).toMatch(/arrow settings don't offer/);
    // Skipped, the Practice task doesn't matter.
    expect((await post(cookie, { ...unsigned, practice: { ...unsigned.practice, activated: false } })).statusCode).toBe(200);
    expect((await post(cookie, { ...unsigned, topic: "Signed", positiveArrows: true, negativeArrows: true })).statusCode).toBe(200);

    const other = await loggedIn(t);
    const stolen = await post(other.cookie, { ...unsigned, positiveArrows: true, negativeArrows: true });
    expect(stolen.statusCode).toBe(400);
    expect(stolen.json().message).toMatch(/does not own a practice task/);
  });

  it("names an uploaded fixed icon as the researcher named it at upload", async () => {
    const { cookie, id } = await loggedIn(t);
    await conn.db.insert(media).values({ accountId: id, type: "image", name: "tree cover", filename: "IMG_1.png", size: 1 });
    const settings = validSettings();
    settings.mapping1!.fixedIcon.image.link = mediaLink(id, "IMG_1.png");
    const study = await createStudy(cookie, settings);
    const p = participantStudy.parse((await inject({ method: "GET", url: `/api/session-data?study-id=${study.id}` })).json());
    expect(p.mapping1!.fixedIconName).toBe("tree cover");
    // A default image has no upload name; the participant app names it after its file ("Y").
    expect(p.mapping2!.fixedIconName).toBe("");
  });

  it("exports a large study completely", async () => {
    const { cookie } = await loggedIn(t);
    const study = await createStudy(cookie, validSettings({ barChart: null }));
    const connections: [string, string, number][] = Array.from({ length: 40 }, (_, i) => [`icon ${i}`, "Y", (i % 7) - 3]);
    const sessions = Array.from({ length: 2500 }, (_, i) => ({
      studyId: study.id,
      id: `p${i}`,
      startedAt: new Date("2022-09-21T08:15:03Z"),
      duration: 100,
      mapping1Result: { start: "s1", duration: 60, connections },
      mapping2Result: { start: "s2", duration: 40, connections },
    }));
    for (let i = 0; i < sessions.length; i += 500) await conn.db.insert(participantSessions).values(sessions.slice(i, i + 500));

    const csv = await inject({ method: "GET", url: `/api/studies/${study.id}/session-data.csv`, headers: { cookie } });
    expect(csv.statusCode).toBe(200);
    const lines = csv.body.split("\n");
    expect(lines).toHaveLength(1 + 2500 * 80 + 1);
    expect(lines.at(-2)).toMatch(/^p\d+,.*,mapping2,s2,40,icon 39,Y,1,yes,$/);
  });
});
