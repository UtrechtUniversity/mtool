import { DEFAULT_MEDIA } from "@mtool/schemas";
import { expect, test, type Page } from "@playwright/test";
import { createStudy, studySettings } from "./canvas";
import { ADMIN, apiAccount, PARTICIPANT } from "./helpers";

// Feedback on a slow connection (#208): the participant sees that the study or video is loading.

/** Answers requests matching `url` only after `ms`, as on a slow connection. */
async function slow(page: Page, url: string | RegExp, ms = 1500) {
  await page.route(url, async (route) => {
    await new Promise((r) => setTimeout(r, ms));
    await route.continue().catch(() => undefined);
  });
}

const loading = (page: Page) => page.getByRole("status").filter({ hasText: "Loading..." });

test("the study link shows Loading... until the study is loaded (#208)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings());
  await slow(page, "**/api/session-data?*");

  await page.goto(`${PARTICIPANT}/studies/${id}`, { waitUntil: "commit" });
  await expect(loading(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  await expect(loading(page)).toHaveCount(0);
});

test("the practice video shows Loading... until it can play (#208)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ consentText: "" }));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await slow(page, new RegExp(encodeURI(DEFAULT_MEDIA.introductionVideo).replace(/[.?]/g, "\\$&")), 2000);

  // The error case also removes the message, so the events show that the video became playable.
  await page.locator('[data-screen="video"] video').evaluate((v: HTMLVideoElement) => {
    const events: string[] = ((window as unknown as { __videoEvents: string[] }).__videoEvents = []);
    for (const type of ["canplay", "error"]) v.addEventListener(type, () => events.push(type));
  });
  await page.getByRole("button", { name: "Start" }).click();
  const screen = page.locator('[data-screen="video"]');
  await expect(screen).toBeVisible();
  await expect(screen.getByRole("status")).toHaveText("Loading...");
  await expect(screen.getByRole("status")).toHaveCount(0, { timeout: 15_000 });
  const events = await page.evaluate(() => (window as unknown as { __videoEvents: string[] }).__videoEvents);
  expect(events).toContain("canplay");
  expect(events).not.toContain("error");
  expect(await screen.locator("video").evaluate((v: HTMLVideoElement) => v.error)).toBeNull();
});

test("every admin page change shows a loading indicator within 200 ms while its data is on the way (#208)", async ({ page }) => {
  await apiAccount(page.request);
  await page.goto(`${ADMIN}/study/overview`);
  await expect(page.getByRole("heading", { name: "Study Overview" })).toBeVisible();
  for (const url of ["**/api/media", "**/api/media-folders", "**/api/studies", "**/api/practice-tasks"]) await slow(page, url);
  // Timed in the page from the click, so the time Playwright takes to look does not count.
  await page.evaluate(() => {
    const w = window as unknown as { __shownAfter: number | null; __clickedAt: number };
    const shown = () => [...document.querySelectorAll("[role=status], p")].some((el) => /^Loading/.test(el.textContent?.trim() ?? ""));
    document.addEventListener("click", () => ((w.__clickedAt = performance.now()), (w.__shownAfter = null)), true);
    new MutationObserver(() => {
      if (w.__shownAfter === null && shown()) w.__shownAfter = performance.now() - w.__clickedAt;
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  const shownAfter = () => page.evaluate(() => (window as unknown as { __shownAfter: number | null }).__shownAfter);

  for (const [link, heading] of [
    ["Media", "Media Overview"],
    ["Studies", "Study Overview"],
    ["Practice tasks", "Practice Task Overview"],
    ["Media", "Media Overview"],
  ]) {
    await page.getByRole("navigation").getByRole("link", { name: link, exact: true }).click();
    await expect.poll(shownAfter, { message: link }).not.toBeNull();
    expect(await shownAfter(), link).toBeLessThanOrEqual(200);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.getByText(/^Loading/)).toHaveCount(0);
  }
});
