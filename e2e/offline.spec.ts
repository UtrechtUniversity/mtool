import type { Study } from "@mtool/schemas";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { click, connect, createStudy, exportRows, layout, place, studySettings, submit, waitForCanvas } from "./canvas";
import { API, apiAccount, PARTICIPANT } from "./helpers";

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 180_000 });

const mappingRows = (rows: string[]) => rows.filter((r) => r.includes(",mapping1,"));

async function sessionCount(request: APIRequestContext, id: string) {
  const studies = (await (await request.get(`${API}/api/studies`)).json()) as Study[];
  return studies.find((s) => s.id === id)?.sessions?.total;
}

async function logIn(page: Page, email: string, password: string) {
  await page.goto(`${PARTICIPANT}/offline`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

// Service workers and offline emulation together only work reliably in Chromium under Playwright.
test("a study downloaded to the device runs offline and its responses upload once online", async ({ page, context, request, browserName }) => {
  test.skip(browserName !== "chromium", "service worker offline emulation");
  const { email, password } = await apiAccount(request);
  const practice = { ...studySettings().practice, activated: false };
  const id = await createStudy(request, studySettings({ topic: "Offline study", practice }, 2));
  const removed = await createStudy(request, studySettings({ topic: "Study to delete", practice }, 2));

  await page.goto(`${PARTICIPANT}/offline`);
  await expect(page.getByText("Welcome to the offline version of M-Tool.")).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  const row = page.locator(`tr[data-study="${id}"]`);
  await expect(row).toBeVisible();
  await expect(page.locator(`tr[data-study="${removed}"]`)).toBeVisible();
  await expect(page.getByText("The app is being saved on this device")).toBeHidden({ timeout: 30_000 });
  await row.getByRole("button", { name: "Download study" }).click();
  await expect(row.getByText(/^Downloaded /)).toBeVisible({ timeout: 60_000 });
  await page.locator(`tr[data-study="${removed}"]`).getByRole("button", { name: "Download study" }).click();
  await expect(page.locator(`tr[data-study="${removed}"]`).getByText(/^Downloaded /)).toBeVisible({ timeout: 60_000 });

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("sync-status")).toContainText("Offline");
  await row.getByRole("link", { name: "Start" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  // The introduction video plays from the device: the service worker answers its range requests.
  await expect.poll(() => page.locator("video").evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  await expect(page.getByText("Offline", { exact: true })).toBeVisible();
  const l = layout(page, "mapping1", 2);
  const a = { x: 500, y: 300 };
  const b = { x: 500, y: 550 };
  await place(page, l.icon(0), a);
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(1), a, l.fixed);
  await page.waitForTimeout(2500);

  // A reload continues with the same participant on the same screen, with the model kept (#27).
  await page.reload();
  await waitForCanvas(page, "mapping1");
  await connect(page, l.arrow(2), a, l.fixed);
  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  await page.getByRole("link", { name: "Back to the studies on this device" }).click();
  await expect(page.getByTestId("sync-status")).toBeVisible();

  // Stored in IndexedDB, so it survives reloading the app while still offline.
  await page.reload();
  await expect(row.getByTestId("pending")).toHaveText("1");
  await expect(page.getByTestId("sync-status")).toContainText("1 response waiting for upload");
  await expect(row.getByRole("button", { name: "Upload" })).toBeDisabled();

  await request.delete(`${API}/api/studies/${removed}`);
  await context.setOffline(false);
  await expect(page.getByTestId("sync-status")).toContainText("all responses uploaded", { timeout: 10_000 });
  await expect(row.getByTestId("pending")).toHaveText("0");
  const rows = await exportRows(request, id, (r) => expect(mappingRows(r)).toHaveLength(1));
  expect(mappingRows(rows)[0]).toMatch(/,A,Y,2,yes,no,no,[^,]+ UTC \d{4}$/);
  expect(await sessionCount(request, id)).toBe(1);
  // The study the researcher deleted is gone from the device once the overview is back online.
  await expect(page.locator(`tr[data-study="${removed}"]`)).toBeHidden();

  // Uploading again, as after a lost connection, does not duplicate the session.
  await page.reload();
  await expect(page.getByTestId("sync-status")).toContainText("all responses uploaded");
  await exportRows(request, id, (r) => expect(mappingRows(r)).toHaveLength(1));
});

test("a study that is not on the device shows a message instead of an error", async ({ page }) => {
  await page.goto(`${PARTICIPANT}/offline/studies/${crypto.randomUUID()}`);
  await expect(page.getByText("This study is not on this device.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Studies on this device" })).toBeVisible();
});

test("a study changed after its download is updated automatically, or by hand when chosen", async ({ page, request, browserName }) => {
  test.skip(browserName !== "chromium", "service worker offline emulation");
  const { email, password } = await apiAccount(request);
  const practice = { ...studySettings().practice, activated: false };
  const settings = (message: string) => studySettings({ topic: "Changing study", practice, introduction: { ...studySettings().introduction, message } }, 2);
  const id = await createStudy(request, settings("First version"));
  const row = page.locator(`tr[data-study="${id}"]`);
  const welcome = async (text: string) => {
    await row.getByRole("link", { name: "Start" }).click();
    await expect(page.getByText(text)).toBeVisible();
    await page.goto(`${PARTICIPANT}/offline`);
  };

  await logIn(page, email, password);
  await row.getByRole("button", { name: "Download study" }).click();
  await expect(row.getByText(/^Downloaded /)).toBeVisible({ timeout: 60_000 });
  await welcome("First version");

  // Automatic, the default: opening the overview online downloads the change.
  expect((await request.put(`${API}/api/studies/${id}`, { data: { settings: settings("Second version") } })).ok()).toBe(true);
  await page.reload();
  await expect(row.getByText("Update available")).toBeHidden({ timeout: 30_000 });
  await welcome("Second version");

  // By hand: the overview only offers the update.
  await page.getByLabel(/Download changes to a study automatically/).uncheck();
  expect((await request.put(`${API}/api/studies/${id}`, { data: { settings: settings("Third version") } })).ok()).toBe(true);
  await page.reload();
  await expect(row.getByText("Update available")).toBeVisible();
  await welcome("Second version");
  await expect(page.getByLabel(/Download changes to a study automatically/)).not.toBeChecked();
  await row.getByRole("button", { name: "Download update" }).click();
  await expect(row.getByText("Update available")).toBeHidden({ timeout: 30_000 });
  await welcome("Third version");
});

test("a task reminder link saved without https:// shows as https:// in a downloaded study and opens in a new tab (#198)", async ({ page, context, request, browserName }) => {
  test.skip(browserName !== "chromium", "service worker offline emulation");
  const { email, password } = await apiAccount(request);
  const s = studySettings({ topic: "Study with a link", practice: { ...studySettings().practice, activated: false } }, 2);
  const id = await createStudy(request, s);
  // The study as it was stored before the API made its links absolute, when it was downloaded to the device.
  await context.route((url) => url.pathname === "/api/session-data" && url.searchParams.get("study-id") === id, async (route) => {
    const study = (await (await route.fetch()).json()) as { mapping1: Record<string, unknown> };
    await route.fulfill({ json: { ...study, mapping1: { ...study.mapping1, reminder: '<p>Read <a href="www.example.org">the background</a> first.</p>' } } });
  });
  await context.route("https://www.example.org/**", (route) => route.fulfill({ contentType: "text/html", body: "<h1>Example page</h1>" }));

  await logIn(page, email, password);
  const row = page.locator(`tr[data-study="${id}"]`);
  await row.getByRole("button", { name: "Download study" }).click();
  await expect(row.getByText(/^Downloaded /)).toBeVisible({ timeout: 60_000 });
  await row.getByRole("link", { name: "Start" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const link = page.getByRole("dialog", { name: "Task reminder" }).getByRole("link", { name: "the background" });
  await expect(link).toHaveAttribute("href", "https://www.example.org");
  await expect(link).toHaveAttribute("target", "_blank");
  const popup = page.waitForEvent("popup");
  await link.click();
  await expect((await popup).getByRole("heading", { name: "Example page" })).toBeVisible();
});

test("the offline app can be installed on the device", async ({ page }) => {
  await page.goto(`${PARTICIPANT}/offline`);
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = (await (await page.request.get(`${PARTICIPANT}${href}`)).json()) as { start_url: string; display: string; icons: { sizes: string }[] };
  expect(manifest).toMatchObject({ start_url: "/offline", display: "standalone" });
  expect(manifest.icons.map((i) => i.sizes)).toEqual(["192x192", "512x512"]);
  for (const icon of ["/icons/icon-192.png", "/icons/icon-512.png"]) expect((await page.request.get(`${PARTICIPANT}${icon}`)).ok()).toBe(true);

  // Chromium offers its install prompt with this event; the button shows it.
  await expect(page.getByRole("button", { name: "Install app" })).toBeHidden();
  await page.evaluate(() => {
    const e = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: async () => void ((window as unknown as { __prompted: boolean }).__prompted = true),
      userChoice: Promise.resolve({ outcome: "accepted" }),
    });
    window.dispatchEvent(e);
  });
  await page.getByRole("button", { name: "Install app" }).click();
  await expect(page.getByRole("button", { name: "Install app" })).toBeHidden();
  expect(await page.evaluate(() => (window as unknown as { __prompted?: boolean }).__prompted)).toBe(true);
  await expect(page.getByTestId("ios-install")).toBeHidden();
});

/**
 * Lets the browser refuse permanent storage, or grant it when asked once `grant` is set; counts the
 * requests. Kept in sessionStorage and on the prototype, since the overview loads again when the service worker
 * starts, and WebKit then gives `navigator.storage` without the stub.
 */
async function stubPersistentStorage(page: Page, options: { standalone?: boolean; askedBefore?: boolean; grant?: boolean } = {}) {
  await page.addInitScript((o) => {
    const get = (k: string) => sessionStorage.getItem(`__stub_${k}`);
    const set = (k: string, v: string) => sessionStorage.setItem(`__stub_${k}`, v);
    if (get("asked") === null) {
      set("asked", "0");
      if (o.grant) set("grant", "1");
      if (o.askedBefore) localStorage.setItem("mtool_offline_persist_asked", "1");
    }
    Object.defineProperty(StorageManager.prototype, "persisted", { value: async () => get("granted") === "1" });
    Object.defineProperty(StorageManager.prototype, "persist", {
      value: async () => {
        set("asked", String(Number(get("asked")) + 1));
        if (get("grant")) set("granted", "1");
        return get("granted") === "1";
      },
    });
    if (o.standalone) {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (q: string) => (q === "(display-mode: standalone)" ? ({ matches: true } as MediaQueryList) : original(q));
    }
  }, options);
}

const asked = (page: Page) => page.evaluate(() => Number(sessionStorage.getItem("__stub_asked")));
const STORAGE_WARNING =
  "The browser does not allow permanent storage. Study and response data on your device may be lost when it runs out of space. You can avoid this by installing the app.";

test("without permanent storage the overview says so, and asks again once the app is installed (#206)", async ({ page }) => {
  await stubPersistentStorage(page);
  await page.goto(`${PARTICIPANT}/offline`);
  await expect(page.getByTestId("storage-warning")).toHaveText(STORAGE_WARNING);
  expect(await asked(page)).toBe(1);

  // Asked once in the browser: opening the overview again does not ask again.
  await page.reload();
  await expect(page.getByTestId("storage-warning")).toBeVisible();
  expect(await asked(page)).toBe(1);

  // Installing usually lets the browser store permanently; it is asked again and the message disappears.
  await page.evaluate(() => {
    sessionStorage.setItem("__stub_grant", "1");
    window.dispatchEvent(new Event("appinstalled"));
  });
  await expect(page.getByTestId("storage-warning")).toBeHidden();
  expect(await asked(page)).toBe(2);
});

test("the installed app asks for permanent storage again after the browser was refused (#206)", async ({ page }) => {
  await stubPersistentStorage(page, { standalone: true, askedBefore: true, grant: true });
  await page.goto(`${PARTICIPANT}/offline`);
  await expect(page.getByText("Welcome to the offline version of M-Tool.")).toBeVisible();
  await expect.poll(() => asked(page)).toBe(1);
  await expect(page.getByTestId("storage-warning")).toBeHidden();
});

test("the offline texts name the buttons on the screen and the retention warning stands out (#206)", async ({ page }) => {
  await page.goto(`${PARTICIPANT}/offline`);
  const text = page.getByRole("region", { name: "How to use the offline version" });
  await expect(text).toContainText("tap Download study next to the study in the list");
  await expect(text).toContainText("tap Install app");
  await expect(text.locator("strong")).toHaveText(["Important:", "up to 7 days"]);
  await expect(page.getByText("Otherwise, tap Download update")).toHaveCount(0);
  await expect(page.getByText('a changed study shows "Update available" in the list below, with a Download update button')).toBeVisible();
});

test("on an iPad the overview explains how to add the app to the home screen", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { get: () => false });
    Object.defineProperty(navigator, "maxTouchPoints", { get: () => 5 });
  });
  await page.goto(`${PARTICIPANT}/offline`);
  await expect(page.getByTestId("ios-install")).toContainText("tap Share, then Add to Home Screen");
});
