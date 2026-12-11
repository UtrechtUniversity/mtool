import { expect, test } from "@playwright/test";
import { cancelSubmit, click, connect, createStudy, exportRows, layout, onScreen, place, studySettings, submit, waitForCanvas } from "./canvas";
import { API, apiAccount, PARTICIPANT } from "./helpers";

// The browser's back and forward buttons, a reload, and the Submit button of the last screen (#27).

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 120_000 });
// A fake clock lets `click` skip the 300 ms an icon stays disabled instead of sleeping through it.
test.beforeEach(({ page }) => page.clock.install());

const arrows = (rows: string[]) => rows.filter((r) => r.includes(",mapping1,")).map((r) => r.split(",").slice(6, 9).join(","));

test("back, forward and reload keep the model until it is submitted, after which it can't be changed", async ({ page }) => {
  await apiAccount(page.request);
  const base = studySettings({ practice: { ...studySettings().practice, activated: false } }, 3);
  const id = await createStudy(page.request, { ...base, mapping2: base.mapping1 });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 3);
  const a = { x: 500, y: 300 };
  const b = { x: 500, y: 550 };
  const c = { x: 750, y: 550 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(2), a, l.fixed);

  // Back to the video and forward again: A is still where it was, so an arrow from B reaches it.
  await page.goBack();
  await onScreen(page, "video");
  await page.goForward();
  await onScreen(page, "mapping1");
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(1), b, a);

  // A reload opens the same screen with the model.
  await page.reload();
  await waitForCanvas(page, "mapping1");
  await place(page, l.icon(2), c);
  await connect(page, l.arrow(3), c, a);
  await click(page, l.next);
  await exportRows(page.request, id, (r) => expect(arrows(r)).toEqual(["A,Y,2", "B,A,1", "C,A,3"]));

  // The next button of the last screen asks for confirmation; Cancel stays on the screen.
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping2");
  await click(page, l.next);
  await cancelSubmit(page);
  await onScreen(page, "mapping2");

  // Before submitting, back still leads to Mapping screen 1 with its model.
  await page.goBack();
  await page.goBack();
  await onScreen(page, "mapping1");
  await page.goForward();
  await page.goForward();
  await onScreen(page, "mapping2");

  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  const userId = await page.evaluate((s) => sessionStorage.getItem(`mtool_study_${s}_submitted`), id);
  expect(userId).toMatch(/^[0-9a-f-]{36}$/);
  const rows = await exportRows(page.request, id, (r) => expect(r.filter((x) => x.startsWith(`${userId},`)).every((x) => / UTC \d{4}$/.test(x))).toBe(true));
  expect(arrows(rows)).toEqual(["A,Y,2", "B,A,1", "C,A,3"]);

  // After submitting, back, forward and reload all show the thank-you page.
  await page.goBack();
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  await expect(page.locator('[data-screen="mapping2"]')).toBeHidden();
  await page.goBack();
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  await page.goForward();
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  await expect(page.locator('[data-screen="mapping1"]')).toBeHidden();

  // The server refuses further changes.
  const late = await page.request.post(`${API}/api/session-data`, {
    data: { studyId: id, session: { id: userId, mapping1Result: { start: "s", duration: 1, version: Date.now() * 2, connections: [["A", "Y", -3]] } } },
  });
  expect(late.status()).toBe(409);
  expect(arrows(await exportRows(page.request, id, () => undefined))).toEqual(["A,Y,2", "B,A,1", "C,A,3"]);

  // Opening the study link anew starts a new participant with an empty model.
  const next = await page.context().newPage();
  await next.goto(`${PARTICIPANT}/studies/${id}`);
  await expect(next.getByRole("button", { name: "Start" })).toBeVisible();
  const newId = () => next.evaluate((s) => sessionStorage.getItem(`mtool_study_${s}_session`), id);
  await expect.poll(newId).not.toBeNull();
  expect(await newId()).not.toContain(userId);
  expect(await next.evaluate((s) => sessionStorage.getItem(`mtool_study_${s}_models`), id)).toBeNull();
});

test("after the app's previous and next buttons, the browser's back button goes back and forward goes forward (#266)", async ({ page }) => {
  await apiAccount(page.request);
  const base = studySettings({ practice: { ...studySettings().practice, activated: false } }, 3);
  const id = await createStudy(page.request, { ...base, mapping2: base.mapping1 });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 3);
  const a = { x: 500, y: 300 };
  const b = { x: 500, y: 550 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(2), a, l.fixed);

  // Previous and next of the app, then the browser's back and forward buttons.
  await click(page, l.previous);
  await onScreen(page, "video");
  await page.getByRole("button", { name: "Next" }).click();
  await onScreen(page, "mapping1");
  await page.goBack();
  await onScreen(page, "video");
  await page.goBack();
  await onScreen(page, "menu");
  await page.goForward();
  await onScreen(page, "video");
  await page.goForward();
  await onScreen(page, "mapping1");

  // The same with the previous button of the video after Mapping screen 1.
  await click(page, l.next);
  await onScreen(page, "video");
  await page.getByRole("button", { name: "Previous" }).click();
  await onScreen(page, "mapping1");
  await click(page, l.next);
  await onScreen(page, "video");
  await page.goBack();
  await onScreen(page, "mapping1");
  await page.goBack();
  await onScreen(page, "video");
  await page.goForward();
  await onScreen(page, "mapping1");

  // The model is still there.
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(1), b, a);
  await click(page, l.next);
  await exportRows(page.request, id, (r) => expect(arrows(r)).toEqual(["A,Y,2", "B,A,1"]));
});

test("after a reload, the app's previous button stays on the page and keeps working (#266)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: { ...studySettings().practice, activated: false } }, 3));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 3);
  await place(page, l.icon(0), { x: 500, y: 300 });

  // Browsers keep the entries below a reload on the same page, so the previous button still goes back in the history.
  await page.reload();
  await waitForCanvas(page, "mapping1");
  await page.evaluate(() => ((window as unknown as { samePage: boolean }).samePage = true));
  const dialogs: string[] = [];
  page.on("dialog", (d) => {
    dialogs.push(d.type());
    void d.dismiss();
  });
  await click(page, l.previous);
  await onScreen(page, "video");
  expect(await page.evaluate(() => (window as unknown as { samePage?: boolean }).samePage)).toBe(true);
  expect(dialogs).toEqual([]);

  await page.goBack();
  await onScreen(page, "menu");
  await page.goForward();
  await onScreen(page, "video");
  await page.goForward();
  await onScreen(page, "mapping1");
});

test("the app's previous button works again when the browser didn't go back (#266)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: { ...studySettings().practice, activated: false } }, 3));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 3);
  await place(page, l.icon(0), { x: 500, y: 300 });

  // As when the participant stays on the page after the browser asked whether to leave the site.
  await page.evaluate(() => {
    const go = history.go.bind(history);
    history.go = () => (history.go = go);
  });
  await click(page, l.previous);
  await onScreen(page, "mapping1");
  await click(page, l.previous);
  await onScreen(page, "video");
  await page.getByRole("button", { name: "Next" }).click();
  await onScreen(page, "mapping1");
});

test("the next button right after the previous button doesn't change where the browser goes back to (#266)", async ({ page }) => {
  await apiAccount(page.request);
  const base = studySettings({ practice: { ...studySettings().practice, activated: false } }, 3);
  const id = await createStudy(page.request, { ...base, mapping2: base.mapping1 });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 3);
  await place(page, l.icon(0), { x: 500, y: 300 });
  await connect(page, l.arrow(2), { x: 500, y: 300 }, l.fixed);
  await click(page, l.next);
  await onScreen(page, "video");

  // Both clicks before the browser has gone back: the next one is ignored.
  await page.evaluate(() => {
    const video = document.querySelector('[data-screen="video"]')!;
    video.querySelector<HTMLButtonElement>('[aria-label="Previous"]')!.click();
    video.querySelector<HTMLButtonElement>('[aria-label="Next"]')!.click();
  });
  await onScreen(page, "mapping1");
  await page.goBack();
  await onScreen(page, "video");
  await page.goBack();
  await onScreen(page, "menu");
  await page.goForward();
  await onScreen(page, "video");
  await page.goForward();
  await onScreen(page, "mapping1");
  await page.goForward();
  await onScreen(page, "video");
});

// The history as the browser keeps it: the app's next button adds an entry above the current one, its previous
// button goes back to the entry below when that is the previous screen.
test("any mix of the app's buttons and the browser's back and forward buttons shows the screen of the history entry (#266)", async ({ page }) => {
  await apiAccount(page.request);
  const base = studySettings({ practice: { ...studySettings().practice, activated: false }, consentText: "<p>Do you take part?</p>" }, 3);
  const id = await createStudy(page.request, { ...base, mapping2: base.mapping1 });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();

  const flow = ["menu", "consent", "mapping1Instructions", "mapping1", "mapping2Instructions", "mapping2"] as const;
  type Place = (typeof flow)[number];
  const screenOf = (p: Place) => (p.endsWith("Instructions") ? "video" : p);
  const video = page.locator('[data-screen="video"]');
  const appNext: Partial<Record<Place, () => Promise<unknown>>> = {
    menu: () => page.getByRole("button", { name: "Start" }).click(),
    consent: () => page.getByRole("button", { name: "Accept" }).click(),
    mapping1Instructions: () => video.getByRole("button", { name: "Next" }).click(),
    mapping1: () => click(page, layout(page, "mapping1", 3).next),
    mapping2Instructions: () => video.getByRole("button", { name: "Next" }).click(),
  };
  const appPrevious: Partial<Record<Place, () => Promise<unknown>>> = {
    mapping1Instructions: () => video.getByRole("button", { name: "Previous" }).click(),
    mapping1: () => click(page, layout(page, "mapping1", 3).previous),
    mapping2Instructions: () => video.getByRole("button", { name: "Previous" }).click(),
    mapping2: () => click(page, layout(page, "mapping2", 3).previous),
  };

  let entries: Place[] = ["menu"];
  let at = 0;
  // Some browsers count the empty page the tab started with.
  const before = (await page.evaluate(() => history.length)) - 1;
  let seed = 266;
  const random = (n: number) => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % n;
  const done: string[] = [];
  for (let i = 0; i < 60; i++) {
    const here = entries[at]!;
    const actions: [string, () => Promise<unknown>][] = [];
    if (appNext[here]) {
      actions.push([
        "next",
        async () => {
          await appNext[here]!();
          entries = [...entries.slice(0, at + 1), flow[flow.indexOf(here) + 1]!];
          at++;
        },
      ]);
    }
    if (appPrevious[here]) {
      actions.push([
        "previous",
        async () => {
          await appPrevious[here]!();
          const previous = flow[flow.indexOf(here) - 1]!;
          if (entries[at - 1] === previous) at--;
          else {
            entries = [...entries.slice(0, at + 1), previous];
            at++;
          }
        },
      ]);
    }
    if (at > 0) actions.push(["back", () => page.goBack().then(() => at--)]);
    if (at < entries.length - 1) actions.push(["forward", () => page.goForward().then(() => at++)]);
    const [name, act] = actions[random(actions.length)]!;
    done.push(name);
    await act();
    const now = entries[at]!;
    const steps = `after ${done.join(", ")}`;
    await expect(page.locator(`[data-screen="${screenOf(now)}"]`), steps).toBeVisible();
    await expect.poll(() => new URL(page.url()).hash.slice(1) || "menu", { message: steps }).toBe(now);
    for (const other of new Set(flow.map(screenOf))) if (other !== screenOf(now)) await expect(page.locator(`[data-screen="${other}"]`), steps).toBeHidden();
    if (now === "mapping1" || now === "mapping2") await waitForCanvas(page, now);
    expect(await page.evaluate(() => history.length), steps).toBe(before + entries.length);
  }
});

test("the previous button needs one click when the history holds the screen twice, and works on a screen opened by its address (#266)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: { ...studySettings().practice, activated: false } }, 3));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await onScreen(page, "video");
  const video = page.locator('[data-screen="video"]');
  const entries = await page.evaluate(() => history.length);

  // An address the participant can't go to yet is corrected to the current screen, which is then in the history twice.
  await page.evaluate(() => (location.hash = "#thankYouScreen"));
  await expect.poll(() => new URL(page.url()).hash).toBe("#mapping1Instructions");
  await onScreen(page, "video");
  expect(await page.evaluate(() => history.length)).toBe(entries + 1);
  await video.getByRole("button", { name: "Previous" }).click();
  await onScreen(page, "menu");
  await page.goForward();
  await onScreen(page, "video");
  await video.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");

  // Opened by its address in the same tab, the screen has no entry of the study below it: the previous button adds one.
  await page.goto("about:blank");
  await page.goto(`${PARTICIPANT}/studies/${id}#mapping1`);
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 3);
  await click(page, l.previous);
  await onScreen(page, "video");
  await video.getByRole("button", { name: "Next" }).click();
  await onScreen(page, "mapping1");
  await page.goBack();
  await onScreen(page, "video");
});

test("a final upload that fails is kept and sent after a reload, with every screen", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: { ...studySettings().practice, activated: false } }, 1));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 1);
  const a = { x: 500, y: 300 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(2), a, l.fixed);

  await page.route("**/api/session-data", (route) => (route.request().postData()?.includes("finishedAt") ? route.abort() : route.fallback()));
  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  const final = () => page.evaluate((s) => localStorage.getItem(`mtool_study_${s}_final`), id);
  expect(await final()).toContain("finishedAt");
  expect(await page.evaluate((s) => sessionStorage.getItem(`mtool_study_${s}_models`), id)).toBeNull();

  await page.unroute("**/api/session-data");
  await page.reload();
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  await expect.poll(final).toBeNull();
  const userId = await page.evaluate((s) => sessionStorage.getItem(`mtool_study_${s}_submitted`), id);
  const rows = await exportRows(page.request, id, (r) => expect(r.filter((x) => x.startsWith(`${userId},`)).every((x) => / UTC \d{4}$/.test(x))).toBe(true));
  expect(arrows(rows)).toEqual(["A,Y,2"]);
});
