import { arrowSettings, axisSettings, canvasSettings, factorSettings, rightPanelLayout, type MappingType, type XY } from "@mtool/mapping";
import { newBarChart, newStudy, type StudySettings } from "@mtool/schemas";
import { expect, test, type Page } from "@playwright/test";
import { cancelSubmit, createStudy, exportRows, studySettings, submit } from "./canvas";
import { API, apiAccount, PARTICIPANT } from "./helpers";

const W = 1280;
const H = 720;
test.use({ viewport: { width: W, height: H } });
// A fake clock lets `click` skip the 300 ms an icon stays disabled instead of sleeping through it.
test.beforeEach(({ page }) => page.clock.install());

function settings(): StudySettings {
  const s = newStudy();
  s.mapping1!.icons = s.mapping1!.icons.slice(0, 3);
  return {
    ...s,
    topic: "Fish stock",
    consentText: "Do you agree?",
    survey: "https://survey.example/?id={USER_ID}",
    negativeArrows: true,
    positiveArrows: true,
    placeIcons: "click",
    introduction: { ...s.introduction, message: "Welcome to the study" },
    // Without the default instruction of a new study, whose icon would move the arrows of the Practice task (#455).
    practice: { ...s.practice, helpText: "" },
    thankYou: { ...s.thankYou, message: "Thank you for taking part" },
    mapping2: null,
    barChart: { ...newBarChart(), title: "Catch", xTitle: "Year", xStart: 1, xEnd: 3, xStepSize: 1, yTitle: "Fish", yStart: 0, yEnd: 3, yStepSize: 1 },
  };
}

/** Clicks on the canvas, skipping the 300 ms an icon stays disabled after a click. */
async function click(page: Page, p: XY) {
  await page.mouse.click(p.x, p.y);
  await page.clock.fastForward(1100);
}

function layout(mappingType: MappingType, nIcons: number, flags = { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: false, useWeightedArrows: true }) {
  const cs = canvasSettings(W, H);
  const fs = factorSettings(cs, mappingType, nIcons);
  const as = arrowSettings(cs, mappingType, flags);
  return {
    icon: (i: number) => fs.initialFactorPositions[i]!,
    fixed: { x: fs.xFixedFactor.right, y: fs.yFixedFactor },
    arrow: (weight: number) => as.positions[as.used.indexOf(weight)]!,
    next: { x: cs.centerRightSide, y: cs.h - cs.buttonSize / 2 },
    bin: rightPanelLayout(cs).bin,
  };
}

async function place(page: Page, from: XY, to: XY) {
  await click(page, from);
  await click(page, to);
}

async function connect(page: Page, button: XY, from: XY, to: XY) {
  await click(page, button);
  await click(page, from);
  await click(page, to);
}

async function waitForCanvas(page: Page, step: string) {
  await expect(page.locator(`[data-screen="${step}"]`)).toBeVisible();
  await expect(page.locator(`[data-screen="${step}"][data-ready="true"]`)).toBeAttached();
}

test("a participant goes through the whole study and their model is exported", async ({ page }) => {
  test.setTimeout(180_000);
  await apiAccount(page.request);
  const study = (await (await page.request.post(`${API}/api/studies`, { data: { settings: settings() } })).json()) as { id: string };

  await page.goto(`${PARTICIPANT}/studies/${study.id}?persist=false`);
  await expect(page.getByText("Welcome to the study")).toBeVisible();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("heading", { name: "Consent Form" })).toBeVisible();
  await expect(page.getByText("Do you agree?")).toBeVisible();
  await page.getByRole("button", { name: "Accept" }).click();

  // Introduction video, then the Practice task.
  await expect(page.locator('[data-screen="video"]')).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "practiceMapping");
  const practice = layout("practiceMapping", 5);
  // An incorrect solution keeps the participant on the Practice task.
  await click(page, practice.next);
  await expect(page.locator('[data-screen="practiceMapping"]')).toBeVisible();

  // Icons: work, food, money, sleep, friends; target: smile.
  const work = { x: 420, y: 420 };
  const food = { x: 800, y: 300 };
  const money = { x: 640, y: 420 };
  const sleep = { x: 700, y: 620 };
  await place(page, practice.icon(0), work);
  await place(page, practice.icon(1), food);
  await place(page, practice.icon(2), money);
  await place(page, practice.icon(3), sleep);
  await connect(page, practice.arrow(3), food, practice.fixed);
  await connect(page, practice.arrow(2), work, money);
  await connect(page, practice.arrow(2), money, practice.fixed);
  await connect(page, practice.arrow(1), sleep, practice.fixed);
  await click(page, practice.next);

  // Mapping screen 1: icons A, B, C and the fixed icon Y.
  await expect(page.locator('[data-screen="video"]')).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const m = layout("mapping1", 3);
  const a = { x: 500, y: 300 };
  const b = { x: 500, y: 550 };
  await place(page, m.icon(0), a);
  await place(page, m.icon(1), b);
  await connect(page, m.arrow(-2), a, m.fixed);
  await connect(page, m.arrow(3), b, m.fixed);
  // Delete the B to Y arrow with the bin.
  await click(page, m.bin);
  await click(page, { x: (b.x + m.fixed.x) / 2, y: (b.y + m.fixed.y) / 2 });
  await click(page, m.next);

  // Bar chart: bars for 1, 2 and 3; two icons on the first bar, one on the second, then one removed.
  await expect(page.locator('[data-screen="video"]')).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "barChartDrawing");
  const ax = axisSettings(canvasSettings(W, H), 3, 3);
  await click(page, { x: ax.iconXCenters[0]!, y: ax.iconYCenters[0]! });
  await click(page, { x: ax.iconXCenters[0]!, y: ax.iconYCenters[1]! });
  await click(page, { x: ax.iconXCenters[1]!, y: ax.iconYCenters[0]! });
  // A new icon only becomes clickable once its image has loaded, which the fake clock doesn't cover.
  await page.waitForTimeout(300);
  await click(page, { x: ax.iconXCenters[0]!, y: ax.iconYCenters[1]! });
  await click(page, layout("mapping1", 3).next);
  await submit(page);

  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  await expect(page.getByRole("button", { name: "Go Back" })).toHaveCount(0);
  await expect(page.getByText("You can now close this tab.")).toBeVisible();
  const survey = await page.getByRole("link", { name: "Survey Link" }).getAttribute("href");
  const userId = survey!.split("id=")[1]!;
  expect(userId).toMatch(/^[0-9a-f-]{36}$/);

  let rows: string[] = [];
  await expect(async () => {
    const csv = await (await page.request.get(`${API}/api/studies/${study.id}/session-data.csv`)).text();
    rows = csv.trim().split("\n");
    expect(rows.filter((r) => r.includes(",barChart,"))).toHaveLength(3);
    // The total duration is a separate upload that can arrive after the bar chart.
    expect(rows[1]!.split(",")[2]).not.toBe("");
  }).toPass();
  expect(rows[0]).toBe("User_ID,Total_Start,Total_Duration,Type,Start mapping screen,Duration mapping screen,From,To,Weight,Year,Fish,Completed,Finished_At");
  const mapping = rows.filter((r) => r.includes(",mapping1,"));
  expect(mapping).toHaveLength(1);
  expect(mapping[0]).toMatch(new RegExp(`^${userId},.*,mapping1,.*,A,Y,-2,,,yes,[^,]+ UTC \\d{4}$`));
  expect(rows.filter((r) => r.includes(",barChart,")).map((r) => r.split(",").slice(9, 11).join(","))).toEqual(["1,1", "2,1", "3,0"]);
  expect(rows[1]!.split(",")[2]).not.toBe("");

  // A reload after submitting shows the thank-you page again; opening the link anew gives the next participant a new ID.
  await page.reload();
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  const next = await page.context().newPage();
  await next.goto(`${PARTICIPANT}/studies/${study.id}?persist=false`);
  await expect(next.getByText("Welcome to the study")).toBeVisible();
  const newId = () => next.evaluate((id) => sessionStorage.getItem(`mtool_study_${id}_session`), study.id);
  // The ID is stored in an effect after the welcome screen renders.
  await expect.poll(newId).not.toBeNull();
  expect(await newId()).not.toContain(userId);
});

test.describe("in a time zone other than UTC", () => {
  // Without this the test would also pass on a computer in UTC, such as CI, when the export has local times.
  test.use({ timezoneId: "Asia/Dhaka" });

  test("the export has the start and finish time of a session in UTC, and the finish is the final submit (#371)", async ({ page }) => {
    await apiAccount(page.request);
    const id = await createStudy(page.request, studySettings({ practice: { ...studySettings().practice, activated: false } }));
    await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await waitForCanvas(page, "mapping1");
    const l = layout("mapping1", 3);
    const a = { x: 500, y: 300 };
    await place(page, l.icon(0), a);
    await connect(page, l.arrow(3), a, l.fixed);
    await click(page, l.next);
    await cancelSubmit(page);
    await page.clock.fastForward(60_000);
    await click(page, l.next);
    const before = await page.evaluate(() => Date.now());
    await submit(page);
    await expect(page.getByText("Thank you for taking part")).toBeVisible();
    const after = await page.evaluate(() => Date.now());

    const rows = await exportRows(page.request, id, (r) => expect(r[1]).toMatch(/ UTC \d{4}$/));
    const row = rows[1]!.split(",");
    const times = [row[1]!, row[4]!, row.at(-1)!];
    for (const time of times) expect(time).toMatch(/^\w{3} \w{3} \d{2} \d{2}:\d{2}:\d{2} UTC \d{4}$/);
    const [total, screen, finished] = times.map((time) => Date.parse(time)) as [number, number, number];
    expect(screen).toBeGreaterThanOrEqual(total);
    expect(finished - screen).toBeGreaterThanOrEqual(60_000);
    // The export has whole seconds.
    expect(finished).toBeGreaterThanOrEqual(before - 1000);
    expect(finished).toBeLessThanOrEqual(after);
  });
});

test("a reload keeps the participant ID, opening the link again gives a new one (#164)", async ({ page }) => {
  await apiAccount(page.request);
  const s = settings();
  const study = (await (await page.request.post(`${API}/api/studies`, { data: { settings: { ...s, consentText: "", consentLink: "" } } })).json()) as { id: string };
  await page.goto(`${PARTICIPANT}/studies/${study.id}`);
  await expect(page.getByText("Welcome to the study")).toBeVisible();
  const key = `mtool_study_${study.id}_session`;
  const stored = () => page.evaluate((k) => sessionStorage.getItem(k), key);
  // The ID is stored in an effect after the welcome screen renders.
  await expect.poll(stored).not.toBeNull();
  const first = await stored();
  // Without consent the Start button leads straight to the introduction video.
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.locator('[data-screen="video"]')).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-screen="video"]')).toBeVisible();
  expect(await stored()).toBe(first);
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  await page.goto(`${PARTICIPANT}/studies/${study.id}`);
  await expect(page.getByText("Welcome to the study")).toBeVisible();
  await expect.poll(stored).not.toBe(first);
});

test("declining consent ends the study", async ({ page }) => {
  await apiAccount(page.request);
  const study = (await (await page.request.post(`${API}/api/studies`, { data: { settings: settings() } })).json()) as { id: string };
  await page.goto(`${PARTICIPANT}/studies/${study.id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Decline" }).click();
  await expect(page.getByText("Because you did not provide your consent")).toBeVisible();
});

test("a plain text message written before the rich text editor keeps its line breaks", async ({ page }) => {
  await apiAccount(page.request);
  const s = settings();
  const study = (await (await page.request.post(`${API}/api/studies`, { data: { settings: { ...s, introduction: { ...s.introduction, message: "Line one\nLine two" } } } })).json()) as { id: string };
  await page.goto(`${PARTICIPANT}/studies/${study.id}`);
  await expect(page.locator('[data-screen="menu"] .message')).toHaveJSProperty("innerHTML", "Line one<br>Line two");
});

for (const message of ["", "<p></p>"]) {
  test(`without a welcome and end of study message ("${message}") both screens show the rest, without a gap (#349)`, async ({ page }) => {
    await apiAccount(page.request);
    const s = settings();
    const empty = { ...s, introduction: { ...s.introduction, message }, thankYou: { ...s.thankYou, message }, practice: { ...s.practice, activated: false }, mapping1: null };
    const study = (await (await page.request.post(`${API}/api/studies`, { data: { settings: empty } })).json()) as { id: string };
    await page.goto(`${PARTICIPANT}/studies/${study.id}`);
    const start = page.getByRole("button", { name: "Start" });
    await expect(start).toBeVisible();
    await expect(page.locator('[data-screen="menu"] .message')).toHaveCount(0);
    const button = (await start.boundingBox())!;
    expect(Math.abs(button.y + button.height / 2 - H / 2)).toBeLessThan(2);
    await start.click();
    await page.getByRole("button", { name: "Accept" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await waitForCanvas(page, "barChartDrawing");
    await click(page, layout("mapping1", 3).next);
    await submit(page);
    await expect(page.getByText("Thank you for completing the study! You can now close this tab.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Survey Link" })).toBeVisible();
    await expect(page.locator('[data-screen="thankYouScreen"] .message')).toHaveCount(0);
  });
}

test("an unknown study shows an error", async ({ page }) => {
  await page.goto(`${PARTICIPANT}/studies/00000000-0000-4000-8000-000000000000`);
  await expect(page.getByText("No study with given ID!")).toBeVisible();
});

test("a survey link without {USER_ID} gets the participant ID appended", async ({ page }) => {
  await apiAccount(page.request);
  const s = settings();
  const noScreens = { ...s, consentText: "", practice: { ...s.practice, activated: false }, mapping1: null, survey: "https://survey.example/start?lang=en" };
  const study = (await (await page.request.post(`${API}/api/studies`, { data: { settings: noScreens } })).json()) as { id: string };
  await page.goto(`${PARTICIPANT}/studies/${study.id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "barChartDrawing");
  await click(page, layout("mapping1", 3).next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  // The session is closed after submitting; this tab keeps who submitted.
  const userId = await page.evaluate((id) => sessionStorage.getItem(`mtool_study_${id}_submitted`), study.id);
  await expect(page.getByRole("link", { name: "Survey Link" })).toHaveAttribute("href", `https://survey.example/start?lang=en&id=${userId}`);
});

test("a consent text longer than the screen can be scrolled to the Accept button", async ({ page }) => {
  await apiAccount(page.request);
  const consentText = Array.from({ length: 80 }, (_, i) => `<p>Paragraph ${i + 1} of the consent text.</p>`).join("");
  const study = (await (await page.request.post(`${API}/api/studies`, { data: { settings: { ...settings(), consentText } } })).json()) as { id: string };
  await page.goto(`${PARTICIPANT}/studies/${study.id}`);
  await page.getByRole("button", { name: "Start" }).click();
  const box = page.locator('[data-screen="consent"] .centered');
  expect(await box.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await box.hover();
  await expect(async () => {
    await page.mouse.wheel(0, 2000);
    await expect(page.getByText("Paragraph 80 of the consent text.")).toBeInViewport({ timeout: 500 });
  }).toPass();
  await expect(page.getByRole("button", { name: "Accept" })).toBeInViewport();
});

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
]) {
  test(`videos and their Next button fit a ${viewport.width}x${viewport.height} screen`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await apiAccount(page.request);
    const study = (await (await page.request.post(`${API}/api/studies`, { data: { settings: { ...settings(), consentText: "" } } })).json()) as { id: string };
    await page.goto(`${PARTICIPANT}/studies/${study.id}`);
    await page.getByRole("button", { name: "Start" }).click();
    const video = page.locator('[data-screen="video"] video');
    await expect(video).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Next" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Previous" })).toBeInViewport({ ratio: 1 });
  });
}
