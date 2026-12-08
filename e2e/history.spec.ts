import { expect, test } from "@playwright/test";
import { cancelSubmit, click, connect, createStudy, exportRows, layout, onScreen, place, studySettings, submit, waitForCanvas } from "./canvas";
import { API, apiAccount, PARTICIPANT } from "./helpers";

// The browser's back and forward buttons, a reload, and the Submit button of the last screen (#27).

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 120_000 });
// A fake clock lets `click` skip the 1 s an icon stays disabled instead of sleeping through it.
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
