import { expect, test, type Dialog, type Page } from "@playwright/test";
import { click, connect, createStudy, exportRows, layout, onScreen, place, studySettings, submit, waitForCanvas } from "./canvas";
import { apiAccount, PARTICIPANT } from "./helpers";

// Every opening of the participant link starts a new participant, and the browser warns before an
// unfinished session is left (#164).

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 120_000 });
// A fake clock lets `click` skip the 300 ms an icon stays disabled instead of sleeping through it.
test.beforeEach(({ page }) => page.clock.install());

const noPractice = () => studySettings({ practice: { ...studySettings().practice, activated: false } }, 2);
const a = { x: 500, y: 300 };
const b = { x: 500, y: 550 };

const userId = async (page: Page, studyId: string) =>
  (JSON.parse((await page.evaluate((s) => sessionStorage.getItem(`mtool_study_${s}_session`), studyId)) ?? "{}") as { userId?: string }).userId;

/** The participant ID the page has stored once it is there and differs from `previous`. */
async function nextUserId(page: Page, studyId: string, previous: string | undefined) {
  await expect.poll(async () => [undefined, previous].includes(await userId(page, studyId))).toBe(false);
  return userId(page, studyId);
}

/** The arrows (From, To, Weight) and the Completed column of each participant's Mapping screen 1 rows. */
function arrowsPerUser(rows: string[]) {
  const result: Record<string, string[]> = {};
  for (const r of rows.filter((x) => x.includes(",mapping1,"))) {
    const cols = r.split(",");
    (result[cols[0]!] ??= []).push([...cols.slice(6, 9), cols[9]].join(","));
  }
  return result;
}

/** Starts the study and draws icon A with an arrow of `weight` to the fixed icon. */
async function drawFirstArrow(page: Page, weight: number) {
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 2);
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(weight), a, l.fixed);
  return l;
}

// Not awaited: in Chromium and Firefox a reload or goto cancelled in the dialog never settles.
async function cancelLeaving(page: Page, leave: () => Promise<unknown>) {
  const dialog = page.waitForEvent("dialog");
  void leave().catch(() => undefined);
  const d = await dialog;
  expect(d.type()).toBe("beforeunload");
  await d.dismiss();
}

async function leaveWithoutWarning(page: Page, leave: () => Promise<unknown>) {
  const dialogs: string[] = [];
  const record = (d: Dialog) => {
    dialogs.push(d.type());
    void d.accept();
  };
  page.on("dialog", record);
  await leave();
  page.off("dialog", record);
  expect(dialogs).toEqual([]);
}

test("participant 1 stops halfway and participant 2 starts empty on the same device; both are in the export", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, noPractice());
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await drawFirstArrow(page, 2);
  const first = await userId(page, id);
  await exportRows(page.request, id, (r) => expect(arrowsPerUser(r)[first!]).toEqual(["A,Y,2,no"]));

  // The next participant opens the link in the same tab, then another one in a new tab.
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  const second = await nextUserId(page, id, first);
  await drawFirstArrow(page, -1);
  // Closing the tab right after the change would leave its upload to the browser's page-hide flush.
  await exportRows(page.request, id, (r) => expect(arrowsPerUser(r)[second!]).toEqual(["A,Y,-1,no"]));
  await page.close();
  const tab = await page.context().newPage();
  await tab.goto(`${PARTICIPANT}/studies/${id}`);
  const third = await nextUserId(tab, id, second);
  await drawFirstArrow(tab, 1);

  const rows = await exportRows(tab.request, id, (r) => expect(Object.keys(arrowsPerUser(r))).toHaveLength(3));
  expect(arrowsPerUser(rows)).toEqual({ [first!]: ["A,Y,2,no"], [second!]: ["A,Y,-1,no"], [third!]: ["A,Y,1,no"] });
});

test("the browser warns before an unfinished session is left, and cancelling keeps the model", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, noPractice());
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  // The browser only warns after the participant has clicked on the page.
  await page.locator('[data-screen="menu"] .message').click();
  await leaveWithoutWarning(page, () => page.reload());
  const l = await drawFirstArrow(page, 2);

  await cancelLeaving(page, () => page.reload());
  await onScreen(page, "mapping1");
  await cancelLeaving(page, () => page.goto("about:blank"));
  await onScreen(page, "mapping1");
  await cancelLeaving(page, () => page.close({ runBeforeUnload: true }));
  await onScreen(page, "mapping1");

  // A is still on the canvas, so an arrow from B reaches it.
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(1), b, a);
  await exportRows(page.request, id, (r) => expect(Object.values(arrowsPerUser(r))).toEqual([["A,Y,2,no", "B,A,1,no"]]));

  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  await leaveWithoutWarning(page, () => page.reload());
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
});

test("after submitting, opening the link again in the same tab starts a new participant and leaves the finished session as it is", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, noPractice());
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  const l = await drawFirstArrow(page, 2);
  const first = await userId(page, id);
  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  await exportRows(page.request, id, (r) => expect(arrowsPerUser(r)[first!]).toEqual(["A,Y,2,yes"]));

  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  const second = await nextUserId(page, id, first);
  await drawFirstArrow(page, -1);
  // A reload keeps the new participant instead of showing the thank-you page of the previous one.
  await page.reload();
  await waitForCanvas(page, "mapping1");
  expect(await userId(page, id)).toBe(second);

  const rows = await exportRows(page.request, id, (r) => expect(Object.keys(arrowsPerUser(r))).toHaveLength(2));
  expect(arrowsPerUser(rows)).toEqual({ [first!]: ["A,Y,2,yes"], [second!]: ["A,Y,-1,no"] });
});

test("two tabs and a duplicated tab are separate participants", async ({ page, context }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, noPractice());
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await drawFirstArrow(page, 2);
  const first = await userId(page, id);

  const second = await context.newPage();
  await second.goto(`${PARTICIPANT}/studies/${id}`);
  await drawFirstArrow(second, -1);
  const secondId = await userId(second, id);
  expect(secondId).not.toBe(first);

  // A duplicated tab loads the original tab's URL, with its hash, as a reload or from history, with
  // a copy of its sessionStorage.
  const copy = await page.evaluate(() => JSON.stringify(Object.entries(sessionStorage)));
  const duplicate = await context.newPage();
  await duplicate.addInitScript((entries) => {
    for (const [k, v] of JSON.parse(entries) as [string, string][]) sessionStorage.setItem(k, v);
  }, copy);
  await duplicate.goto(`${PARTICIPANT}/studies/${id}`);
  await expect(duplicate.getByRole("button", { name: "Start" })).toBeVisible();
  await duplicate.evaluate(() => history.replaceState(null, "", "#mapping1"));
  await duplicate.reload();
  await expect(duplicate.getByRole("button", { name: "Start" })).toBeVisible();
  const duplicateId = await nextUserId(duplicate, id, first);
  expect(duplicateId).not.toBe(secondId);
  await drawFirstArrow(duplicate, 1);

  const rows = await exportRows(page.request, id, (r) => expect(Object.keys(arrowsPerUser(r))).toHaveLength(3));
  expect(arrowsPerUser(rows)).toEqual({ [first!]: ["A,Y,2,no"], [secondId!]: ["A,Y,-1,no"], [duplicateId!]: ["A,Y,1,no"] });
});

// Service workers only work reliably in Chromium under Playwright, as in offline.spec.ts.
test("the offline version starts a new participant each time and warns before an unfinished session is left", async ({ page, request, browserName }) => {
  test.skip(browserName !== "chromium", "service worker");
  test.setTimeout(180_000);
  const { email, password } = await apiAccount(request);
  const id = await createStudy(request, studySettings({ topic: "Shared tablet", practice: { ...studySettings().practice, activated: false } }, 2));
  await page.goto(`${PARTICIPANT}/offline`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  const row = page.locator(`tr[data-study="${id}"]`);
  await expect(page.getByText("The app is being saved on this device")).toBeHidden({ timeout: 30_000 });
  await row.getByRole("button", { name: "Download", exact: true }).click();
  await expect(row.getByText(/^Downloaded /)).toBeVisible({ timeout: 60_000 });

  await row.getByRole("link", { name: "Start" }).click();
  const l = await drawFirstArrow(page, 2);
  const offlineUser = () => page.evaluate((s) => (JSON.parse(sessionStorage.getItem(`mtool_offline_${s}_session`) ?? "{}") as { userId?: string }).userId, id);
  const first = await offlineUser();
  await cancelLeaving(page, () => page.goto(`${PARTICIPANT}/offline`));
  await onScreen(page, "mapping1");
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(1), b, a);
  await page.waitForTimeout(2500);

  // The participant leaves halfway; the next one starts from the overview with an empty model.
  await page.goto(`${PARTICIPANT}/offline`);
  await row.getByRole("link", { name: "Start" }).click();
  await drawFirstArrow(page, -1);
  const second = await offlineUser();
  expect(second).not.toBe(first);

  const rows = await exportRows(request, id, (r) => expect(Object.keys(arrowsPerUser(r))).toHaveLength(2));
  expect(arrowsPerUser(rows)).toEqual({ [first!]: ["A,Y,2,no", "B,A,1,no"], [second!]: ["A,Y,-1,no"] });
});

/** Logs in to the offline version and downloads the study to the device. */
async function downloadOffline(page: Page, email: string, password: string, id: string) {
  await page.goto(`${PARTICIPANT}/offline`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  const row = page.locator(`tr[data-study="${id}"]`);
  await expect(page.getByText("The app is being saved on this device")).toBeHidden({ timeout: 30_000 });
  await row.getByRole("button", { name: "Download", exact: true }).click();
  await expect(row.getByText(/^Downloaded /)).toBeVisible({ timeout: 60_000 });
  return row;
}

const offlineUserId = (page: Page, studyId: string) =>
  page.evaluate((s) => (JSON.parse(sessionStorage.getItem(`mtool_offline_${s}_session`) ?? "{}") as { userId?: string }).userId, studyId);

test("in the offline version back, forward and reload keep the model, there is no warning before the start or after submitting, and a finished session stays as it is", async ({ page, request, browserName }) => {
  test.skip(browserName !== "chromium", "service worker");
  test.setTimeout(180_000);
  const { email, password } = await apiAccount(request);
  const id = await createStudy(request, studySettings({ topic: "Offline history", practice: { ...studySettings().practice, activated: false } }, 2));
  const row = await downloadOffline(page, email, password, id);

  await row.getByRole("link", { name: "Start" }).click();
  await page.locator('[data-screen="menu"] .message').click();
  await leaveWithoutWarning(page, () => page.reload());
  const l = await drawFirstArrow(page, 2);
  const first = await offlineUserId(page, id);

  await page.goBack();
  await onScreen(page, "video");
  await page.goForward();
  await waitForCanvas(page, "mapping1");
  // The leave-page warning is accepted, as a participant who reloads on purpose does.
  page.once("dialog", (d) => void d.accept());
  await page.reload();
  await waitForCanvas(page, "mapping1");
  expect(await offlineUserId(page, id)).toBe(first);
  // A is still on the canvas, so an arrow from B reaches it.
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(1), b, a);
  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  await leaveWithoutWarning(page, () => page.reload());
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  await page.goBack();
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  const finished = await exportRows(request, id, (r) => expect(arrowsPerUser(r)[first!]).toEqual(["A,Y,2,yes", "B,A,1,yes"]));

  // Reopened from the overview, the study starts a new participant and the finished session is not changed.
  await page.goto(`${PARTICIPANT}/offline`);
  await row.getByRole("link", { name: "Start" }).click();
  await drawFirstArrow(page, -1);
  const second = await offlineUserId(page, id);
  expect(second).not.toBe(first);
  const rows = await exportRows(request, id, (r) => expect(Object.keys(arrowsPerUser(r))).toHaveLength(2));
  expect(arrowsPerUser(rows)).toEqual({ [first!]: ["A,Y,2,yes", "B,A,1,yes"], [second!]: ["A,Y,-1,no"] });
  expect(rows.filter((r) => r.startsWith(`${first},`))).toEqual(finished.filter((r) => r.startsWith(`${first},`)));
});

test("in the offline version two tabs are separate participants", async ({ page, context, request, browserName }) => {
  test.skip(browserName !== "chromium", "service worker");
  test.setTimeout(180_000);
  const { email, password } = await apiAccount(request);
  const id = await createStudy(request, studySettings({ topic: "Offline tabs", practice: { ...studySettings().practice, activated: false } }, 2));
  const row = await downloadOffline(page, email, password, id);
  await row.getByRole("link", { name: "Start" }).click();
  await drawFirstArrow(page, 2);
  const first = await offlineUserId(page, id);

  const tab = await context.newPage();
  await tab.clock.install();
  await tab.goto(`${PARTICIPANT}/offline`);
  await tab.locator(`tr[data-study="${id}"]`).getByRole("link", { name: "Start" }).click();
  await drawFirstArrow(tab, -1);
  const second = await offlineUserId(tab, id);
  expect(second).not.toBe(first);

  const rows = await exportRows(request, id, (r) => expect(Object.keys(arrowsPerUser(r))).toHaveLength(2));
  expect(arrowsPerUser(rows)).toEqual({ [first!]: ["A,Y,2,no"], [second!]: ["A,Y,-1,no"] });
});
