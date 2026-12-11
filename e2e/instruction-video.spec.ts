import { DEFAULT_MEDIA } from "@mtool/schemas";
import { expect, test, type Page } from "@playwright/test";
import { createStudy, onScreen, publicFile, studySettings, uploadMedia } from "./canvas";
import { apiAccount, PARTICIPANT } from "./helpers";

test.use({ viewport: { width: 1280, height: 720 } });

/** Answers the videos as a server or proxy without byte ranges does: the whole file, without Accept-Ranges. */
async function withoutByteRanges(page: Page) {
  await page.route("**/*.mp4", async (route) => {
    const headers = { ...route.request().headers() };
    delete headers.range;
    const response = await route.fetch({ headers });
    await route.fulfill({ status: 200, contentType: "video/mp4", body: await response.body() });
  });
}

/** Moves the instruction video to `seconds` as the position bar does, and waits until it stays there. */
async function seek(page: Page, seconds: number) {
  const video = page.locator('[data-screen="video"] video');
  await expect
    .poll(
      () =>
        video.evaluate(async (v: HTMLVideoElement, to: number) => {
          v.pause();
          v.currentTime = to;
          await new Promise((resolve) => setTimeout(resolve, 300));
          return Math.round(v.currentTime);
        }, seconds),
      { timeout: 20_000 },
    )
    .toBe(seconds);
}

async function openVideo(page: Page, video?: string) {
  await apiAccount(page.request);
  const s = studySettings();
  const link = video ? (await uploadMedia(page.request, "own video", "video", publicFile(video))).link : DEFAULT_MEDIA.introductionVideo;
  const id = await createStudy(page.request, { ...s, introduction: { ...s.introduction, video: { link } } });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await onScreen(page, "video");
}

test("the participant moves the default instruction video forward and back (#262)", async ({ page }) => {
  await openVideo(page);
  await seek(page, 40);
  await seek(page, 10);
  // With byte ranges the video keeps playing from the server, without a second download into a blob.
  expect(await page.locator('[data-screen="video"] video').evaluate((v: HTMLVideoElement) => v.currentSrc)).not.toMatch(/^blob:/);
});

test("the default instruction video can be moved forward and back when it arrives without byte ranges (#262)", async ({ page }) => {
  await withoutByteRanges(page);
  await openVideo(page);
  await seek(page, 40);
  await seek(page, 10);
});

test("an uploaded instruction video can be moved forward and back when it arrives without byte ranges (#262)", async ({ page }) => {
  await withoutByteRanges(page);
  await openVideo(page, DEFAULT_MEDIA.mappingVideo);
  await seek(page, 40);
  await seek(page, 10);
});
