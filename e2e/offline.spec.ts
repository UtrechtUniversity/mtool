import { DEFAULT_MEDIA, type Study } from "@mtool/schemas";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { click, connect, createStudy, exportRows, layout, onScreen, place, publicFile, studySettings, submit, uploadMedia, waitForCanvas } from "./canvas";
import { API, apiAccount, PARTICIPANT } from "./helpers";

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 180_000 });

const mappingRows = (rows: string[]) => rows.filter((r) => r.includes(",mapping1,"));

async function sessionCount(request: APIRequestContext, id: string) {
  const studies = (await (await request.get(`${API}/api/studies`)).json()) as Study[];
  return studies.find((s) => s.id === id)?.sessions?.total;
}

/** Step 1, 2 or 3 of getting the device ready (#245). */
const step = (page: Page, n: number) => page.locator(`section[aria-labelledby="offline-step-${n}"]`);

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
  await expect(page.getByRole("heading", { name: "Using M-Tool without internet" })).toBeVisible();
  await expect(step(page, 2)).toHaveAttribute("data-done", "false");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  const row = page.locator(`tr[data-study="${id}"]`);
  await expect(row).toBeVisible();
  // Each step shows a tick once the page sees it is done (#245).
  await expect(step(page, 2).getByTestId("step-done")).toBeVisible();
  await expect(step(page, 2)).toContainText(`Logged in as ${email}`);
  await expect(step(page, 3)).toHaveAttribute("data-done", "false");
  await expect(page.locator(`tr[data-study="${removed}"]`)).toBeVisible();
  await expect(page.getByText("The app is being saved on this device")).toBeHidden({ timeout: 30_000 });
  await row.getByRole("button", { name: "Download", exact: true }).click();
  await expect(row.getByText(/^Downloaded \d{1,2} [A-Z][a-z]{2} \d{4}, \d{2}:\d{2}$/)).toBeVisible({ timeout: 60_000 });
  await expect(step(page, 3).getByTestId("step-done")).toBeVisible();
  await page.locator(`tr[data-study="${removed}"]`).getByRole("button", { name: "Download", exact: true }).click();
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
  expect(mappingRows(rows)[0]).toMatch(/,A,Y,2,yes,[^,]+ UTC \d{4}$/);
  expect(await sessionCount(request, id)).toBe(1);
  // The study the researcher deleted is gone from the device once the overview is back online.
  await expect(page.locator(`tr[data-study="${removed}"]`)).toBeHidden();

  // Uploading again, as after a lost connection, does not duplicate the session.
  await page.reload();
  await expect(page.getByTestId("sync-status")).toContainText("all responses uploaded");
  await exportRows(request, id, (r) => expect(mappingRows(r)).toHaveLength(1));
});

test("the consent audio of a downloaded study plays offline (#366)", async ({ page, context, request, browserName }) => {
  test.skip(browserName !== "chromium", "service worker offline emulation");
  const { email, password } = await apiAccount(request);
  const practice = { ...studySettings().practice, activated: false };
  // An mp3, which the Chromium build of Playwright can play.
  const consent = await uploadMedia(request, "consent sound", "audio", publicFile(DEFAULT_MEDIA.pathFailAudio));
  const id = await createStudy(request, studySettings({ topic: "Study with consent audio", practice, consentText: "<p>I agree.</p>", consentAudio: { link: consent.link } }, 2));
  await page.addInitScript(() => {
    const w = window as unknown as { __playing: string[] };
    w.__playing = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      const src = new URL(this.src).pathname;
      this.addEventListener("playing", () => w.__playing.push(src), { once: true });
      return play.call(this);
    };
  });

  await logIn(page, email, password);
  const row = page.locator(`tr[data-study="${id}"]`);
  await expect(page.getByText("The app is being saved on this device")).toBeHidden({ timeout: 30_000 });
  await row.getByRole("button", { name: "Download", exact: true }).click();
  await expect(row.getByText(/^Downloaded /)).toBeVisible({ timeout: 60_000 });
  await context.setOffline(true);
  await page.reload();
  await row.getByRole("link", { name: "Start" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await onScreen(page, "consent");
  await page.getByRole("button", { name: "Sound" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __playing: string[] }).__playing)).toContain(consent.link);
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
  // "Update available" is already hidden while the download runs, so wait for the saved study itself.
  const saved = (text: string) =>
    expect
      .poll(
        () =>
          page.evaluate(
            (studyId) =>
              new Promise<string>((resolve, reject) => {
                const open = indexedDB.open("mtool-offline");
                open.onerror = () => reject(open.error!);
                open.onsuccess = () => {
                  const get = open.result.transaction("studies").objectStore("studies").get(studyId);
                  get.onerror = () => reject(get.error!);
                  get.onsuccess = () => {
                    open.result.close();
                    resolve(JSON.stringify(get.result));
                  };
                };
              }),
            id,
          ),
        { timeout: 30_000 },
      )
      .toContain(text);

  await logIn(page, email, password);
  await row.getByRole("button", { name: "Download", exact: true }).click();
  await expect(row.getByText(/^Downloaded /)).toBeVisible({ timeout: 60_000 });
  await welcome("First version");

  // Automatic, the default: opening the overview online downloads the change.
  expect((await request.put(`${API}/api/studies/${id}`, { data: { settings: settings("Second version") } })).ok()).toBe(true);
  await page.reload();
  await saved("Second version");
  await expect(row.getByText("Update available")).toBeHidden();
  await welcome("Second version");

  // By hand: the overview only offers the update.
  await page.getByLabel("Keep studies up to date automatically").uncheck();
  expect((await request.put(`${API}/api/studies/${id}`, { data: { settings: settings("Third version") } })).ok()).toBe(true);
  await page.reload();
  await expect(row.getByText("Update available")).toBeVisible();
  await welcome("Second version");
  await expect(page.getByLabel("Keep studies up to date automatically")).not.toBeChecked();
  await row.getByRole("button", { name: "Download update" }).click();
  await saved("Third version");
  await expect(row.getByText("Update available")).toBeHidden();
  await welcome("Third version");
});

test("while /api/me fails and /api/health answers, the overview asks /api/me again only every few seconds (#340)", async ({ page, request, browserName }) => {
  test.skip(browserName !== "chromium", "service worker offline emulation");
  const { email, password } = await apiAccount(request);
  const practice = { ...studySettings().practice, activated: false };
  const id = await createStudy(request, studySettings({ topic: "Study while the server fails", practice }, 2));
  const row = page.locator(`tr[data-study="${id}"]`);
  await logIn(page, email, password);
  await expect(page.getByText("The app is being saved on this device")).toBeHidden({ timeout: 30_000 });
  await row.getByRole("button", { name: "Download", exact: true }).click();
  await expect(row.getByText(/^Downloaded /)).toBeVisible({ timeout: 60_000 });

  let asked = 0;
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/me") asked++;
  });
  for (const answer of [{ status: 500, body: "Internal Server Error" }, { status: 200, contentType: "text/html", body: "<!DOCTYPE html><html></html>" }]) {
    await page.route("**/api/me", (route) => route.fulfill(answer));
    await page.reload();
    await expect(step(page, 2)).toContainText("The server cannot be reached for now.");
    await expect(page.getByTestId("sync-status")).toContainText("Online");
    asked = 0;
    await page.waitForTimeout(6000);
    expect(asked).toBeLessThanOrEqual(3);
    await page.unroute("**/api/me");
  }

  // A request that fails outright while the device counts as online is not repeated at once either.
  await page.route("**/api/me", (route) => route.abort());
  await page.reload();
  await expect(page.getByTestId("sync-status")).toContainText("Online");
  asked = 0;
  await page.waitForTimeout(6000);
  expect(asked).toBeLessThanOrEqual(3);
  await page.unroute("**/api/me");

  // The study on the device still opens while the server fails.
  await page.route("**/api/me", (route) => route.fulfill({ status: 500 }));
  await row.getByRole("link", { name: "Start" }).click();
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  await page.goBack();
  await expect(step(page, 2)).toContainText("The server cannot be reached for now.");

  // Once /api/me works again, the overview shows the login and the studies without a reload.
  await page.unroute("**/api/me");
  await expect(step(page, 2)).toContainText(`Logged in as ${email}`, { timeout: 10_000 });
  await expect(row.getByRole("button", { name: "Download again" })).toBeVisible();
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
  await row.getByRole("button", { name: "Download", exact: true }).click();
  await expect(row.getByText(/^Downloaded /)).toBeVisible({ timeout: 60_000 });
  await row.getByRole("link", { name: "Start" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const link = page.getByRole("dialog", { name: "Written task instruction" }).getByRole("link", { name: "the background" });
  await expect(link).toHaveAttribute("href", "https://www.example.org");
  await expect(link).toHaveAttribute("target", "_blank");
  const popup = page.waitForEvent("popup");
  await link.click();
  await expect((await popup).getByRole("heading", { name: "Example page" })).toBeVisible();
});

test("going back in the browser from one study to a screen of another opens that study (#266)", async ({ page, request, browserName }) => {
  test.skip(browserName !== "chromium", "service worker offline emulation");
  const { email, password } = await apiAccount(request);
  const practice = { ...studySettings().practice, activated: false };
  const withConsent = await createStudy(request, studySettings({ topic: "Study with consent", practice, consentText: "<p>I agree.</p>" }, 1));
  const without = await createStudy(request, studySettings({ topic: "Study without consent", practice }, 1));

  await logIn(page, email, password);
  for (const id of [withConsent, without]) {
    const row = page.locator(`tr[data-study="${id}"]`);
    await row.getByRole("button", { name: "Download", exact: true }).click();
    await expect(row.getByText(/^Downloaded /)).toBeVisible({ timeout: 60_000 });
  }
  await page.locator(`tr[data-study="${withConsent}"]`).getByRole("link", { name: "Start" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await onScreen(page, "consent");
  const consentEntry = await page.evaluate(() => history.length);
  await page.getByRole("button", { name: "Accept" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 1);
  await place(page, l.icon(0), { x: 500, y: 300 });
  await connect(page, l.arrow(2), { x: 500, y: 300 }, l.fixed);
  await click(page, l.next);
  await submit(page);
  await page.getByRole("link", { name: "Back to the studies on this device" }).click();

  await page.locator(`tr[data-study="${without}"]`).getByRole("link", { name: "Start" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await onScreen(page, "video");
  // As from the list that a long press on the back button shows: straight to the consent form of the other study,
  // a screen the study without consent doesn't have.
  const back = consentEntry - (await page.evaluate(() => history.length));
  await page.evaluate((n) => history.go(n), back);
  // The participant left that study, so it opens anew for the next one.
  await expect(page).toHaveURL(`${PARTICIPANT}/offline/studies/${withConsent}`);
  await onScreen(page, "menu");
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
  await expect(step(page, 1)).toHaveAttribute("data-done", "false");
  await expect(page.getByTestId("installed")).toBeHidden();
  await page.getByRole("button", { name: "Install app" }).click();
  await expect(page.getByRole("button", { name: "Install app" })).toBeHidden();
  expect(await page.evaluate(() => (window as unknown as { __prompted?: boolean }).__prompted)).toBe(true);
  await expect(page.getByTestId("ios-install")).toBeHidden();
  // Accepting the prompt installs the app, so step 1 is done (#245).
  await expect(page.getByTestId("installed")).toHaveText("App installed");
  await expect(step(page, 1).getByTestId("step-done")).toBeVisible();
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

test("the browser is asked for permanent storage once, and again once the app is installed, which ticks step 1 (#206, #245)", async ({ page }) => {
  await stubPersistentStorage(page);
  await page.goto(`${PARTICIPANT}/offline`);
  await expect.poll(() => asked(page)).toBe(1);
  // The step text explains the storage instead of a separate message (#245).
  await expect(page.getByText("The browser does not allow permanent storage")).toHaveCount(0);
  await expect(step(page, 1)).toHaveAttribute("data-done", "false");

  // Asked once in the browser: opening the overview again does not ask again.
  await page.reload();
  await expect(step(page, 1)).toBeVisible();
  expect(await asked(page)).toBe(1);

  // Installing usually lets the browser store permanently; it is asked again.
  await page.evaluate(() => {
    sessionStorage.setItem("__stub_grant", "1");
    window.dispatchEvent(new Event("appinstalled"));
  });
  await expect.poll(() => asked(page)).toBe(2);
  await expect(page.getByTestId("installed")).toHaveText("App installed");
  await expect(step(page, 1).getByTestId("step-done")).toBeVisible();
});

test("the installed app asks for permanent storage again after the browser was refused, and shows step 1 as done (#206, #245)", async ({ page }) => {
  await stubPersistentStorage(page, { standalone: true, askedBefore: true, grant: true });
  await page.goto(`${PARTICIPANT}/offline`);
  await expect(page.getByTestId("installed")).toHaveText("App installed");
  await expect(step(page, 1).getByTestId("step-done")).toBeVisible();
  await expect.poll(() => asked(page)).toBe(1);
});

test("the offline page has the three steps, the upload section and the tip in Karlijn's text (#245)", async ({ page, request }) => {
  await page.goto(`${PARTICIPANT}/offline`);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "Using M-Tool without internet",
    "Step 1: Install the app",
    "Step 2: Log in",
    "Step 3: Download your study",
    "After collecting data: Uploading responses",
    "Tip",
  ]);
  await expect(page.getByText("Welcome to the offline version of M-Tool.")).toHaveCount(0);
  await expect(page.getByText("Complete these three steps before you go into the field")).toBeVisible();
  await expect(step(page, 1)).toContainText("Without installing it, the browser may delete stored data when the device runs low on space.");
  await expect(step(page, 2)).toContainText("Log in with your M-Tool researcher account (the same account you use to create studies).");
  await expect(step(page, 3)).toContainText("Tap Download next to the study you want to use.");
  const auto = page.getByLabel("Keep studies up to date automatically");
  await expect(auto).toBeChecked();
  await expect(auto).toHaveAccessibleDescription(/the next time this page is opened while the device is online\..*The study then shows Update available, and you need to tap Download update yourself\./);
  await expect(page.getByTestId("retention-warning")).toHaveText(
    "Upload within 7 days. Stored responses are kept for up to 7 days. On iPhone and iPad, iOS may delete them after that. Upload as soon as you have internet access.",
  );
  await expect(page.getByTestId("retention-warning").locator("strong")).toHaveText("Upload within 7 days.");
  await expect(page.getByText("switch the device to flight mode, tap Start and complete one test response")).toBeVisible();
  for (const n of [1, 2, 3]) await expect(step(page, n).getByTestId("step-done")).toBeHidden();
  await expect(page.getByRole("cell", { name: "No studies on this device." })).toBeVisible();

  // Logged in without studies, the table says where to make one.
  const { email, password } = await apiAccount(request);
  await logIn(page, email, password);
  await expect(page.getByRole("cell", { name: "No studies yet. Create a study in the researcher environment first, then return here." })).toBeVisible();
});

test("on an iPad the overview explains how to add the app to the home screen", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { get: () => false });
    Object.defineProperty(navigator, "maxTouchPoints", { get: () => 5 });
  });
  await page.goto(`${PARTICIPANT}/offline`);
  await expect(page.getByTestId("ios-install")).toContainText("tap Share, then Add to Home Screen");
});
