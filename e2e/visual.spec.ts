import { expect, test } from "@playwright/test";
import { barChartLayout, createStudy, publicFile, spyOnMedia, studySettings, uploadMedia, waitForCanvas } from "./canvas";
import { ADMIN, API, apiAccount, PARTICIPANT } from "./helpers";

// Runs in the "visual" project only. Compares the main screens with the baselines in
// visual.spec.ts-snapshots, which match the screenshots of the reference document.
// After an intended change of the look: pnpm e2e --project=visual --update-snapshots
// Soft, so one run shows every screen that differs, and CI writes every missing baseline of a platform.
test.use({ viewport: { width: 1280, height: 720 } });

const options = { maxDiffPixelRatio: 0.01, animations: "disabled" as const };

const barChart = {
  image: { link: "/participant/images/barchart_icon.png" },
  audio: { link: "/participant/audio/Audio for bar chart page.m4a" },
  video: { link: "/participant/video/Bar chart tutorial video.mp4" },
  title: "Catch",
  xTitle: "Year",
  xStart: 2020,
  xEnd: 2030,
  xStepSize: 2,
  yTitle: "Fish",
  yStart: 0,
  yEnd: 5,
  yStepSize: 1,
};

test("admin screens", async ({ page }) => {
  await page.goto(ADMIN);
  await expect(page.getByRole("heading", { name: "M-Tool: the Mental Model Mapping Tool" })).toBeVisible();
  await expect.soft(page).toHaveScreenshot("home.png", options);

  await page.goto(`${ADMIN}/login`);
  await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
  await expect.soft(page).toHaveScreenshot("login.png", options);

  await apiAccount(page.request);
  await uploadMedia(page.request, "food", "image", publicFile("/participant/images/food.png"));
  const money = await uploadMedia(page.request, "money", "image", publicFile("/participant/images/money.png"));
  for (const topic of ["Fish stock", "Wind energy demo", "Demonstration"]) {
    await createStudy(page.request, studySettings({ topic, description: topic === "Fish stock" ? "Drivers of fish stock" : "" }));
  }

  await page.goto(`${ADMIN}/study/overview`);
  await expect(page.getByRole("row", { name: /Demonstration/ })).toBeVisible();
  // Creation and update dates change every run.
  await expect.soft(page).toHaveScreenshot("study-overview.png", { ...options, mask: [page.locator("td:nth-child(3), td:nth-child(4)")] });

  await page.goto(`${ADMIN}/media/overview`);
  await page.getByRole("button", { name: "Preview food" }).click();
  await expect(page.getByRole("img", { name: "food" })).toBeVisible();
  await expect.soft(page).toHaveScreenshot("media-overview.png", { ...options, mask: [page.locator("td:nth-child(5)")] });

  // An open folder shows its own buttons next to the folder name.
  const folder = (await (await page.request.post(`${API}/api/media-folders`, { data: { name: "Icons" } })).json()) as { id: string };
  await page.request.patch(`${API}/api/media/${money.id}`, { data: { folderId: folder.id } });
  await page.goto(`${ADMIN}/media/overview`);
  await page.getByRole("navigation", { name: "Media folders" }).getByRole("button", { name: "Icons" }).click();
  await expect(page.getByRole("button", { name: "Move folder" })).toBeVisible();
  await expect.soft(page).toHaveScreenshot("media-folder.png", { ...options, mask: [page.locator("td:nth-child(5)")] });

  await page.goto(`${ADMIN}/media/upload`);
  await expect(page.getByRole("heading", { name: "New Media" })).toBeVisible();
  await expect.soft(page).toHaveScreenshot("media-upload.png", options);

  await page.goto(`${ADMIN}/study/creation`);
  await expect(page.getByRole("heading", { name: "Study creation" })).toBeVisible();
  await expect.soft(page).toHaveScreenshot("study-creation.png", { ...options, fullPage: true });
});

test("participant screens", async ({ page }) => {
  test.setTimeout(60_000);
  await spyOnMedia(page);
  await apiAccount(page.request);
  const s = studySettings({ instructionAudio: false, consentText: "Do you agree to take part?" }, 16);
  const id = await createStudy(page.request, s);

  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  await expect.soft(page).toHaveScreenshot("p-welcome.png", options);
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("heading", { name: "Consent Form" })).toBeVisible();
  await expect.soft(page).toHaveScreenshot("p-consent.png", options);
  await page.getByRole("button", { name: "Accept" }).click();

  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "practiceMapping");
  await expect.soft(page).toHaveScreenshot("p-practice.png", options);

  // The Practice task only lets a correct solution through, so Mapping screen 1 comes from a study without it.
  const noPractice = await createStudy(page.request, { ...s, topic: "Without practice", practice: { ...s.practice, activated: false } });
  await page.goto(`${PARTICIPANT}/studies/${noPractice}?persist=false`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Accept" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  await expect.soft(page).toHaveScreenshot("p-mapping.png", options);

  const barOnly = await createStudy(page.request, { ...s, topic: "Bar chart only", mapping1: null, consentText: "", barChart });
  await page.goto(`${PARTICIPANT}/studies/${barOnly}?persist=false`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "barChartDrawing");
  const { ax } = barChartLayout(page, 6, 5);
  await page.mouse.click(ax.iconXCenters[0]!, ax.iconYCenters[0]!);
  await page.mouse.click(ax.iconXCenters[2]!, ax.iconYCenters[0]!);
  await page.waitForTimeout(500);
  await expect.soft(page).toHaveScreenshot("p-bar-chart.png", options);
});

test("offline screen", async ({ page }) => {
  // The page scrolls inside its own container, so the viewport is made tall enough for all of it.
  await page.setViewportSize({ width: 1280, height: 1400 });
  await page.goto(`${PARTICIPANT}/offline`);
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await expect(page.getByText("The app is being saved on this device")).toBeHidden({ timeout: 30_000 });
  await expect.soft(page).toHaveScreenshot("offline.png", { ...options, fullPage: true });
  // The steps and the table also fit on a phone (#245).
  await page.setViewportSize({ width: 390, height: 2000 });
  await expect.soft(page).toHaveScreenshot("offline-phone.png", { ...options, fullPage: true });
});
