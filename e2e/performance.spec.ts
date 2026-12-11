import { DEFAULT_MEDIA, newStudy, type MappingIcon } from "@mtool/schemas";
import { expect, test, type APIRequestContext, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { barChartLayout, createStudy, solidPng, studySettings, submit, uploadMedia } from "./canvas";
import { ADMIN, API, apiAccount, PARTICIPANT } from "./helpers";

// The limits of #69, measured in Chrome with "Fast 4G" throttling at the bounds the ticket sets.
// An exceeded limit is a warning (e2e/performance-report.mjs), not a failure: the times depend on
// the machine the tests run on.
const OPEN_LIMIT_MS = 1000;
const UPLOAD_LIMIT_MS = 3000;

// Chrome DevTools' "Fast 4G" preset.
const FAST_4G = { offline: false, latency: 165, downloadThroughput: (9_000_000 / 8) * 0.9, uploadThroughput: (1_500_000 / 8) * 0.9 };

const ICONS_PER_SCREEN = 30;
const ARROWS = 100;
const STUDIES = 50;
const MEDIA_FILES = 500;

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 300_000 });
test.skip(({ browserName }) => browserName !== "chromium", "the limits are measured in Chrome only (#69)");

interface Measurement {
  name: string;
  ms: number;
  limit: number;
}

/** Writes the measurements for e2e/performance-report.mjs and adds them to the test's annotations. */
function report(testInfo: TestInfo, measurements: Measurement[]) {
  const dir = path.resolve("test-results/performance");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${testInfo.testId}.json`), JSON.stringify({ test: testInfo.title, measurements }, null, 2));
  for (const m of measurements) {
    const line = `${m.name}: ${Math.round(m.ms)} ms (limit ${m.limit} ms)`;
    testInfo.annotations.push({ type: m.ms > m.limit ? "warning" : "measurement", description: line });
    if (m.ms > m.limit) console.warn(`Performance limit exceeded: ${line}`);
  }
}

// Going offline and back online with `context.setOffline` resets the conditions, so call it again after.
async function throttle(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", FAST_4G);
}

/** A check that runs in the page, so it can only use its argument. */
interface Ready {
  fn: (arg: string) => boolean;
  arg: string;
}

/** A canvas screen is open when it is shown with its icons and saved model in place. */
const canvasReady = (step: string): Ready => ({
  fn: (s) => {
    const el = document.querySelector<HTMLElement>(`[data-screen="${s}"]`);
    return !!el && el.dataset.ready === "true" && el.checkVisibility();
  },
  arg: step,
});

const buttonReady = (name: string): Ready => ({ fn: (n) => [...document.querySelectorAll("button")].some((b) => b.textContent === n && b.checkVisibility()), arg: name });

const textReady = (text: string): Ready => ({ fn: (t) => document.body.innerText.includes(t), arg: text });

const inputReady = (placeholder: string): Ready => ({ fn: (p) => !!document.querySelector(`input[placeholder="${p}"]`)?.checkVisibility(), arg: placeholder });

/** An instruction step with a video is open when its screen and video show; loading the video is not bound to the limit. */
const videoReady: Ready = { fn: (s) => !!document.querySelector(`[data-screen="${s}"] video`)?.checkVisibility(), arg: "video" };

// The thank-you page shows before the session is in IndexedDB; its final upload is removed once `saveOffline` has stored it.
const savedReady = (studyId: string): Ready => ({
  fn: (id) => document.body.innerText.includes("Thank you for taking part") && localStorage.getItem(`mtool_study_${id}_final`) === null,
  arg: studyId,
});

/** Milliseconds from now until `ready` holds in the page, checked every frame. */
async function timeUntil(page: Page, ready: Ready, action: () => Promise<unknown>): Promise<number> {
  const start = await page.evaluate(() => performance.now());
  await action();
  await page.waitForFunction(ready.fn, ready.arg, { polling: "raf", timeout: 60_000 });
  return (await page.evaluate(() => performance.now())) - start;
}

/** Milliseconds from the start of the page's navigation until `ready` holds. */
async function sinceNavigation(page: Page, ready: Ready): Promise<number> {
  await page.waitForFunction(ready.fn, ready.arg, { polling: "raf", timeout: 60_000 });
  return page.evaluate(() => performance.now());
}

let pngDir: string | undefined;

/** A 512 by 512 PNG of about `bytes`, with noise so it doesn't compress (the bound of #69 is 200 KB). */
function noisyPng(n: number, bytes = 200_000): string {
  const width = 512;
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(width, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const rowBytes = 1 + width * 4;
  const noisyRows = Math.floor(bytes / rowBytes);
  const rows = Array.from({ length: width }, (_, y) => {
    const row = Buffer.alloc(rowBytes, 255);
    row[0] = 0;
    if (y < noisyRows) for (let i = 1; i < rowBytes; i++) row[i] = Math.floor(Math.random() * 256);
    return row;
  });
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  pngDir ??= mkdtempSync(path.join(tmpdir(), "mtool-e2e-perf-"));
  const file = path.join(pngDir, `icon-${n}.png`);
  writeFileSync(file, png);
  return file;
}

/** A study at the bounds of #69: the Practice task, two Mapping screens of 30 icons of 200 KB each, and the bar chart. */
async function boundsStudy(request: APIRequestContext) {
  const icons = async (screen: number): Promise<MappingIcon[]> =>
    Promise.all(
      Array.from({ length: ICONS_PER_SCREEN }, async (_, i) => {
        const name = `S${screen} icon ${i + 1}`;
        const entry = await uploadMedia(request, name, "image", noisyPng(screen * 100 + i));
        return { name, image: { link: entry.link }, use: true };
      }),
    );
  const base = studySettings();
  const text = (instructionText: string) => ({ instruction: "text" as const, instructionText });
  return createStudy(
    request,
    studySettings({
      topic: "Performance study",
      consentText: "<p>Consent</p>",
      introduction: { ...base.introduction, ...text("<p>Introduction</p>") },
      mapping1: { ...base.mapping1!, ...text("<p>Screen 1</p>"), icons: await icons(1) },
      mapping2: { ...base.mapping1!, ...text("<p>Screen 2</p>"), icons: await icons(2) },
      barChart: { ...newStudy().barChart!, title: "Catch", xTitle: "Year", xStart: 1, xEnd: 3, xStepSize: 1, yTitle: "Fish", yStart: 0, yEnd: 3, yStepSize: 1 },
    }),
  );
}

type Open = (name: string, ready: Ready, action: () => Promise<unknown>) => Promise<unknown>;

const toScreen = (page: Page, step: string) => () => page.evaluate((s) => void (location.hash = s), step);

/** Opens each screen from the welcome page on: the consent and introduction by their buttons, the others as the browser's back and forward buttons do (#27). */
async function openScreens(page: Page, open: Open, prefix = "") {
  await open(`${prefix}Consent`, buttonReady("Accept"), () => page.getByRole("button", { name: "Start" }).click());
  await open(`${prefix}Introduction`, textReady("Introduction"), () => page.getByRole("button", { name: "Accept" }).click());
  // The first download of the media is not bound to the limit; the media of later screens load in the background.
  await page.waitForLoadState("networkidle");
  await open(`${prefix}Practice task`, canvasReady("practiceMapping"), toScreen(page, "practiceMapping"));
  await open(`${prefix}Instructions of Mapping screen 1`, textReady("Screen 1"), toScreen(page, "mapping1Instructions"));
  await open(`${prefix}Mapping screen 1 (${ICONS_PER_SCREEN} icons)`, canvasReady("mapping1"), toScreen(page, "mapping1"));
  await open(`${prefix}Instructions of Mapping screen 2`, textReady("Screen 2"), toScreen(page, "mapping2Instructions"));
  await open(`${prefix}Mapping screen 2 (${ICONS_PER_SCREEN} icons)`, canvasReady("mapping2"), toScreen(page, "mapping2"));
  await open(`${prefix}Instructions of the bar chart`, videoReady, toScreen(page, "barChartInstructions"));
  await open(`${prefix}Bar chart`, canvasReady("barChartDrawing"), toScreen(page, "barChartDrawing"));
}

/** Opens the Submit pop-up on the bar chart. */
async function toSubmit(page: Page) {
  await toScreen(page, "barChartDrawing")();
  await page.waitForFunction(canvasReady("barChartDrawing").fn, "barChartDrawing");
  const { next } = barChartLayout(page, 3, 3);
  await page.mouse.click(next.x, next.y);
}

function recorder(page: Page) {
  const measurements: Measurement[] = [];
  const open: Open = async (name, ready, action) => measurements.push({ name, ms: await timeUntil(page, ready, action), limit: OPEN_LIMIT_MS });
  return { measurements, open };
}

test("participant screens open within 1 s and a session uploads within 3 s", async ({ page }, testInfo) => {
  await apiAccount(page.request);
  const id = await boundsStudy(page.request);
  await throttle(page);
  const { measurements, open } = recorder(page);

  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`, { waitUntil: "commit" });
  measurements.push({ name: "Welcome (first visit, nothing cached)", ms: await sinceNavigation(page, buttonReady("Start")), limit: OPEN_LIMIT_MS });
  await openScreens(page, open);

  // Mapping screen 1 with 100 arrows between its icons, restored after a reload (#183).
  await page.evaluate(
    ({ id, arrows, icons }) => {
      const session = JSON.parse(sessionStorage.getItem(`mtool_study_${id}_session`)!) as { userId: string };
      const at = (i: number) => ({ x: 380 + (i % 6) * 100, y: 80 + Math.floor(i / 6) * 120 });
      const connections: [number, number, number][] = [];
      for (let from = 0; from <= icons && connections.length < arrows; from++)
        for (let to = from + 1; to <= icons && connections.length < arrows; to++) connections.push([from, to, 1]);
      const model = { width: innerWidth, height: innerHeight, icons: [...Array.from({ length: icons }, (_, i) => at(i)), { x: 1000, y: 360 }], connections };
      sessionStorage.setItem(`mtool_study_${id}_models`, JSON.stringify({ userId: session.userId, models: { mapping1: model } }));
    },
    { id, arrows: ARROWS, icons: ICONS_PER_SCREEN },
  );
  await toScreen(page, "mapping1")();
  await page.reload({ waitUntil: "commit" });
  measurements.push({ name: `Mapping screen 1 (${ICONS_PER_SCREEN} icons, ${ARROWS} arrows) after a reload`, ms: await sinceNavigation(page, canvasReady("mapping1")), limit: OPEN_LIMIT_MS });

  // Submit uploads the whole session and opens the thank-you page.
  await toSubmit(page);
  const uploaded = page.waitForResponse((r) => r.url().endsWith("/api/session-data") && r.request().method() === "POST" && (r.request().postData() ?? "").includes("finishedAt"));
  const start = Date.now();
  await open("Thank-you page", textReady("Thank you for taking part"), () => submit(page));
  expect((await uploaded).ok()).toBe(true);
  measurements.push({ name: "Session upload", ms: Date.now() - start, limit: UPLOAD_LIMIT_MS });

  report(testInfo, measurements);
});

// The `online` event starts the sync before the throttling is back, so its requests wait for it.
async function goOnline(context: BrowserContext, page: Page) {
  let release = () => {};
  const throttled = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/**", async (route) => {
    await throttled;
    await route.continue();
  });
  await context.setOffline(false);
  await throttle(page);
  release();
}

test("offline version: screens open within 1 s, and a session is saved and synced within 3 s", async ({ page, context, request }, testInfo) => {
  const { email, password } = await apiAccount(request);
  const id = await boundsStudy(request);
  const { measurements, open } = recorder(page);

  // The download is not bound to the limits.
  await page.goto(`${PARTICIPANT}/offline`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  const row = page.locator(`tr[data-study="${id}"]`);
  await expect(page.getByText("The app is being saved on this device")).toBeHidden({ timeout: 30_000 });
  await row.getByRole("button", { name: "Download", exact: true }).click();
  await expect(row.getByText(/^Downloaded /)).toBeVisible({ timeout: 60_000 });

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("sync-status")).toContainText("Offline");
  await open("Offline: Welcome", buttonReady("Start"), () => row.getByRole("link", { name: "Start" }).click());
  await openScreens(page, open, "Offline: ");
  await toSubmit(page);
  await open("Offline: Saving a session on the device", savedReady(id), () => submit(page));
  const last = measurements.at(-1)!;
  last.limit = UPLOAD_LIMIT_MS;

  await page.getByRole("link", { name: "Back to the studies on this device" }).click();
  await expect(row.getByTestId("pending")).toHaveText("1");
  await open("Offline: Syncing a session once online", textReady("all responses uploaded"), () => goOnline(context, page));
  measurements.at(-1)!.limit = UPLOAD_LIMIT_MS;
  await expect(row.getByTestId("pending")).toHaveText("0");

  report(testInfo, measurements);
});

test("admin screens open within 1 s with 50 studies and 500 media files", async ({ page, request }, testInfo) => {
  const { email, password } = await apiAccount(request);
  for (let i = 1; i <= STUDIES; i++) await createStudy(request, studySettings({ topic: `Performance study ${i}` }));
  const png = solidPng(64, 64);
  const dir = mkdtempSync(path.join(tmpdir(), "mtool-e2e-media-"));
  for (let i = 0; i < MEDIA_FILES; i += 25) {
    await Promise.all(
      Array.from({ length: Math.min(25, MEDIA_FILES - i) }, (_, j) => {
        const file = path.join(dir, `media-${i + j + 1}.png`);
        copyFileSync(png, file);
        return uploadMedia(request, `Media ${i + j + 1}`, "image", file);
      }),
    );
  }
  await throttle(page);
  const { measurements, open } = recorder(page);

  // Researchers come in through the login page.
  await page.goto(`${ADMIN}/login`, { waitUntil: "commit" });
  measurements.push({ name: "Login (first visit, nothing cached)", ms: await sinceNavigation(page, buttonReady("Log in")), limit: OPEN_LIMIT_MS });
  await page.getByPlaceholder("Your Email").fill(email);
  await page.getByPlaceholder("Your Password").fill(password);
  const overview = textReady(`Performance study ${STUDIES}`);
  await open(`Study overview (${STUDIES} studies) after logging in`, overview, () => page.getByRole("button", { name: "Log in" }).click());
  await open("Study creation", inputReady("https://link-to-my-survey.org"), () => page.getByRole("link", { name: "Add new study" }).click());
  await open(`Media overview (${MEDIA_FILES} files)`, textReady(`media-${MEDIA_FILES}.png`), () => page.locator('a[href="/media/overview"]').click());
  await open(`Study overview (${STUDIES} studies)`, overview, () => page.locator('a[href="/study/overview"]').click());

  report(testInfo, measurements);
});

// Regression 1 of the report: studies failed to load with "503 Service Unavailable".
test("a study at the bounds loads without errors under 100 simultaneous requests", async ({ page }) => {
  await apiAccount(page.request);
  const id = await boundsStudy(page.request);
  const statuses = await Promise.all(Array.from({ length: 100 }, () => page.request.get(`${API}/api/session-data?study-id=${id}`).then((r) => r.status())));
  expect(statuses.filter((s) => s !== 200)).toEqual([]);
});

test("the images and fail audio of later screens are requested on the welcome page, before the participant reaches them", async ({ page }) => {
  await apiAccount(page.request);
  const upload = (name: string, n: number) => uploadMedia(page.request, name, "image", noisyPng(900 + n, 20_000));
  const [one, two, end] = await Promise.all([upload("screen one icon", 1), upload("screen two icon", 2), upload("own end icon", 3)]);
  const base = studySettings({}, 1);
  const id = await createStudy(page.request, {
    ...base,
    mapping1: { ...base.mapping1!, icons: [{ name: "one", image: { link: one.link }, use: true }] },
    mapping2: { ...base.mapping1!, icons: [{ name: "two", image: { link: two.link }, use: true }], fixedIcon: { ...base.mapping1!.fixedIcon, image: { link: end.link } } },
    barChart: { ...newStudy().barChart!, title: "Catch", xTitle: "Year", xStart: 1, xEnd: 3, xStepSize: 1, yTitle: "Fish", yStart: 0, yEnd: 3, yStepSize: 1 },
  });
  const requested: string[] = [];
  page.on("request", (r) => requested.push(decodeURIComponent(new URL(r.url()).pathname)));

  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  const later = [one.link, two.link, end.link, DEFAULT_MEDIA.fixedIconImage, DEFAULT_MEDIA.barChartImage, DEFAULT_MEDIA.practiceFailAudio];
  await expect.poll(() => later.filter((link) => !requested.includes(decodeURIComponent(link)))).toEqual([]);
  await expect(page.locator('[data-screen="menu"]')).toBeVisible();
});

test("Media overview shows the list without downloading the files, and any thumbnail loads lazily", async ({ page }) => {
  await apiAccount(page.request);
  const files = await Promise.all([1, 2, 3].map((n) => uploadMedia(page.request, `listed ${n}`, "image", noisyPng(950 + n, 20_000))));
  const requested: string[] = [];
  page.on("request", (r) => requested.push(new URL(r.url()).pathname));
  await page.goto(`${ADMIN}/media/overview`);
  const table = page.getByRole("table", { name: "Media Overview" });
  for (const f of files) await expect(table.getByRole("row", { name: new RegExp(f.name) })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(requested.filter((p) => files.some((f) => p === new URL(f.link, ADMIN).pathname))).toEqual([]);
  for (const img of await table.locator("img").all()) await expect(img).toHaveAttribute("loading", "lazy");
});
