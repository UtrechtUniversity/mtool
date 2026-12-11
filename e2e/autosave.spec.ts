import { DEFAULT_MEDIA, type StudySettings } from "@mtool/schemas";
import { expect, test } from "@playwright/test";
import { barChartLayout, click, connect, createStudy, drag, exportRows, layout, place, studySettings, submit, waitForCanvas } from "./canvas";
import { ADMIN, API, apiAccount, PARTICIPANT, uiLogin } from "./helpers";

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 120_000 });

const mappingRows = (rows: string[]) => rows.filter((r) => r.includes(",mapping1,"));
const barRows = (rows: string[]) => rows.filter((r) => r.includes(",barChart,")).map((r) => r.split(",").slice(9, 11).join(","));
const noPractice = () => ({ ...studySettings().practice, activated: false });
const barChart: StudySettings["barChart"] = {
  image: { link: DEFAULT_MEDIA.barChartImage },
  audio: { link: DEFAULT_MEDIA.barChartAudio },
  video: { link: DEFAULT_MEDIA.barChartVideo },
  title: "Catch",
  xTitle: "Year",
  xStart: 1,
  xEnd: 2,
  xStepSize: 1,
  yTitle: "Fish",
  yStart: 0,
  yEnd: 3,
  yStepSize: 1,
};

test("the model is saved while the participant works, retried when it fails, and kept when they close the tab halfway", async ({ page, context }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: { ...studySettings().practice, activated: false } }, 2));

  let failing = false;
  await page.route("**/api/session-data", (route) => (failing && route.request().method() === "POST" ? route.abort() : route.fallback()));

  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 2);
  const a = { x: 500, y: 300 };
  const b = { x: 500, y: 550 };
  await place(page, l.icon(0), a);
  await place(page, l.icon(1), b);

  failing = true;
  await connect(page, l.arrow(2), a, l.fixed);
  await expect(page.getByText("Not saved, retrying")).toBeVisible();
  failing = false;
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
  let rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(1));
  expect(mappingRows(rows)[0]).toMatch(/,A,Y,2,no,$/);

  // Without pressing Next, a second arrow is saved too, and closing the tab keeps the model.
  await connect(page, l.arrow(-1), b, a);
  await page.waitForTimeout(2500);
  await page.close();
  rows = await exportRows(context.request, id, (r) => expect(mappingRows(r)).toHaveLength(2));
  expect(mappingRows(rows).map((r) => r.split(",").slice(6, 10).join(","))).toEqual(["A,Y,2,no", "B,A,-1,no"]);
});

test("a participant who reloads the page continues with their saved model (#183)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: noPractice(), barChart }, 3));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 3);
  const a = { x: 500, y: 300 };
  const b = { x: 500, y: 550 };
  const c = { x: 750, y: 550 };
  await place(page, l.icon(0), a);
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(2), a, l.fixed);
  await connect(page, l.arrow(-1), b, a);
  await click(page, l.next);
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "barChartDrawing");
  const { ax } = barChartLayout(page, 2, 3);
  await click(page, { x: ax.iconXCenters[0]!, y: ax.iconYCenters[0]! });
  await exportRows(page.request, id, (r) => expect(barRows(r)).toEqual(["1,1", "2,0"]));
  await page.goBack();
  await page.goBack();
  await page.reload();
  await waitForCanvas(page, "mapping1");
  // The two arrows are back, so a third one is added to them instead of replacing them.
  await place(page, l.icon(2), c);
  await connect(page, l.arrow(1), c, l.fixed);
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(3));
  expect(mappingRows(rows).map((r) => r.split(",").slice(6, 9).join(","))).toEqual(["A,Y,2", "B,A,-1", "C,Y,1"]);

  await click(page, l.next);
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "barChartDrawing");
  await click(page, { x: ax.iconXCenters[0]!, y: ax.iconYCenters[1]! });
  await exportRows(page.request, id, (r) => expect(barRows(r)).toEqual(["1,2", "2,0"]));
});

test("a participant who finishes the study is marked as completed", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: { ...studySettings().practice, activated: false }, barChart: null }, 2));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 2);
  const a = { x: 500, y: 300 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(1), a, l.fixed);
  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)[0]).toMatch(/,yes,[^,]+ UTC \d{4}$/));
  expect(mappingRows(rows)).toHaveLength(1);
});

test("deleting an arrow and changing the bar chart are saved without pressing Next", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: noPractice(), barChart }, 2));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 2);
  const a = { x: 500, y: 300 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(2), a, l.fixed);
  await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(1));

  await click(page, l.bin);
  await click(page, { x: (a.x + l.fixed.x) / 2, y: (a.y + l.fixed.y) / 2 });
  await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(0));

  await click(page, l.next);
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "barChartDrawing");
  const { ax } = barChartLayout(page, 2, 3);
  await click(page, { x: ax.iconXCenters[0]!, y: ax.iconYCenters[0]! });
  await click(page, { x: ax.iconXCenters[0]!, y: ax.iconYCenters[1]! });
  await exportRows(page.request, id, (r) => expect(barRows(r)).toEqual(["1,2", "2,0"]));
  await click(page, { x: ax.iconXCenters[0]!, y: ax.iconYCenters[1]! });
  await exportRows(page.request, id, (r) => expect(barRows(r)).toEqual(["1,1", "2,0"]));
});

test("the study overview shows how many sessions are incomplete", async ({ page }) => {
  await uiLogin(page);
  const id = await createStudy(page.request, studySettings({ topic: "Autosave counts" }));
  const post = (session: object) => page.request.post(`${API}/api/session-data`, { data: { studyId: id, session } });
  const dialog = page.getByRole("dialog", { name: "Study download" });
  const open = () => page.getByRole("row", { name: /Autosave counts/ }).getByRole("button", { name: "Download study data" }).click();
  const close = () => dialog.getByRole("button", { name: "Close", exact: true }).click();

  await page.goto(`${ADMIN}/study/overview`);
  await open();
  await expect(dialog.locator("#study-sessions")).toHaveText("Completed sessions: 0Incomplete sessions: 0Last session: none");
  await close();

  await post({ id: "finished", startedAt: new Date().toISOString(), duration: 60, finishedAt: new Date().toISOString() });
  await post({ id: "stopped", startedAt: new Date().toISOString() });
  await open();
  await expect(dialog.locator("#study-sessions")).toHaveText(/^Completed sessions: 1Incomplete sessions: 1Last session: \d{2}-\d{2}-\d{4} \d{2}:\d{2}$/);

  // A session that arrives while the overview is open is counted without reloading the page.
  await close();
  await post({ id: "later", startedAt: new Date().toISOString(), duration: 30 });
  await open();
  await expect(dialog).toContainText("Completed sessions: 2");
  await expect(dialog).toContainText("Incomplete sessions: 1");
});

// Event Timing (the measure behind Interaction to Next Paint) only exists in Chromium.
test("drawing responds within 100 ms while uploads are in flight", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Event Timing API is Chromium only");
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: noPractice() }, 3));
  let uploads = 0;
  await page.route("**/api/session-data", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    uploads++;
    await new Promise((r) => setTimeout(r, 3000));
    return route.fallback();
  });

  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  await page.evaluate(() => {
    const w = window as unknown as { slowest: number };
    w.slowest = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.slowest = Math.max(w.slowest, e.duration);
    }).observe({ type: "event", durationThreshold: 16 } as PerformanceObserverInit);
  });

  const l = layout(page, "mapping1", 3);
  const spots = [
    { x: 450, y: 200 },
    { x: 450, y: 450 },
    { x: 700, y: 600 },
  ];
  for (const [i, spot] of spots.entries()) await place(page, l.icon(i), spot);
  for (const spot of spots) {
    await connect(page, l.arrow(1), spot, l.fixed);
    await page.waitForTimeout(1000);
  }
  // Move an icon while its arrows are being uploaded.
  await drag(page, spots[0]!, { x: 600, y: 250 });

  expect(uploads).toBeGreaterThan(1);
  const slowest = await page.evaluate(() => (window as unknown as { slowest: number }).slowest);
  expect(slowest).toBeLessThan(100);
});
