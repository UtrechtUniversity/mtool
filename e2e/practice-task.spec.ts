import { arrowSettings, boxToView, canvasSettings, factorSettings, fixedIconPlace, practiceHelpSize, rightPanelLayout, ZOOM_STEP, type ArrowFlags, type FixedPosition, type View, type XY } from "@mtool/mapping";
import { DEFAULT_MEDIA, type PracticeTask, type PracticeTaskEntry, type StudySettings } from "@mtool/schemas";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { click, connect, createStudy, drag, expectPlayed, onScreen, pixelBox, place, publicFile, solidPng, spyOnMedia, studySettings, uploadMedia, waitForCanvas } from "./canvas";
import { ADMIN, API, apiAccount, PARTICIPANT, saveStudy } from "./helpers";

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 120_000 });
// A fake clock lets `click` skip the 300 ms an icon stays disabled instead of sleeping through it.
test.beforeEach(({ page }) => page.clock.install());

const FLAGS: ArrowFlags = { usePositiveArrows: true, useNegativeArrows: false, useDoubleHeadedArrows: false, useWeightedArrows: true };
const SIGNED_FLAGS: ArrowFlags = { ...FLAGS, useNegativeArrows: true };

/** Positions on an own Practice task of `nIcons` icons, on a canvas of `width` by `height` at `origin`, with the `help` icon next to replay when the task has a help text. */
function ownLayout(width: number, height: number, nIcons: number, origin: XY = { x: 0, y: 0 }, flags = FLAGS, help = false) {
  const cs = canvasSettings(width, height);
  const fs = factorSettings(cs, "practiceMapping", nIcons, false, true);
  const as = arrowSettings(cs, "practiceMapping", flags, true, help);
  const at = (p: XY) => ({ x: origin.x + p.x, y: origin.y + p.y });
  return {
    icon: (i: number) => at(fs.initialFactorPositions[i]!),
    /** The fixed icon of a task without a chosen position. */
    fixed: at(fixedIconPlace(fs)),
    fixedOn: (position: FixedPosition) => at(fs.fixedFactorPositions[position]),
    iconSize: fs.iconSize,
    arrow: (weight: number) => at(as.positions[as.used.indexOf(weight)]!),
    arrowWeights: as.used,
    next: at({ x: cs.centerRightSide, y: cs.h - cs.buttonSize / 2 }),
    bin: at(rightPanelLayout(cs, help).bin),
    /** A point given as a fraction of the drawing area. */
    area: (p: XY) => at({ x: cs.leftSideWidth + p.x * cs.availableWidth, y: p.y * cs.h }),
  };
}

function ownTask(images: { A: string; B: string; Y: string }): PracticeTask {
  return {
    icons: [
      { name: "A", image: { link: images.A } },
      { name: "B", image: { link: images.B } },
    ],
    fixedIcon: { name: "Y", image: { link: images.Y } },
    positions: { A: { x: 0.2, y: 0.6 }, Y: { x: 0.8, y: 0.75 } },
    solution: [["A", "Y", 2]],
  };
}

async function savePracticeTask(request: APIRequestContext, task: PracticeTask, name = "Own task"): Promise<PracticeTaskEntry> {
  const res = await request.post(`${API}/api/practice-tasks`, { data: { name, task } });
  expect(res.ok()).toBe(true);
  return (await res.json()) as PracticeTaskEntry;
}

async function withTask(request: APIRequestContext, task: PracticeTask, helpText = ""): Promise<StudySettings> {
  const s = studySettings({ consentText: "", negativeArrows: false });
  return { ...s, practice: { ...s.practice, taskId: (await savePracticeTask(request, task)).id, helpText } };
}

async function toPractice(page: Page, id: string) {
  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "practiceMapping");
}

test("participants pass an own Practice task only with exactly its solution, helped by its help image and text", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(
    page.request,
    await withTask(page.request, ownTask({ A: "/participant/images/A.png", B: "/participant/images/B.png", Y: "/participant/images/Y.png" }), "Draw a strong arrow from A to Y."),
  );
  await toPractice(page, id);
  // The Help button is an icon next to replay.
  const l = ownLayout(1280, 720, 2, undefined, FLAGS, true);
  expect(l.arrowWeights).toEqual([3, 2, 1]);

  // The help image shows the solution: A and Y with one arrow, without B, at least 300 px wide.
  const help = page.getByTestId("practice-help-image");
  await expect(help).toBeVisible();
  expect((await help.boundingBox())!.width).toBeGreaterThanOrEqual(300);
  // The frame with its border is 20% lower than the drawing area of a 1280 by 720 window, its ratio before #283.
  const frame = (await help.locator("..").boundingBox())!;
  expect(frame.height).toBeCloseTo((0.8 * frame.width * 720) / canvasSettings(1280, 720).availableWidth, 0);
  await expect(help.locator("image")).toHaveCount(2);
  await expect(help.locator('image[href="/participant/images/B.png"]')).toHaveCount(0);
  await expect(help.locator("polygon")).toHaveCount(1);
  // Clicks on the image reach the canvas, so an icon can be placed under it.
  const box = (await help.boundingBox())!;
  const under = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.tagName, [box.x + box.width / 2, box.y + box.height / 2]);
  expect(under).toBe("CANVAS");
  await page.getByRole("button", { name: "Enlarge the help image" }).click();
  const large = page.getByTestId("practice-help-large");
  await expect(large).toBeVisible();
  expect((await large.boundingBox())!.width).toBeGreaterThan((await help.boundingBox())!.width);
  await page.getByRole("button", { name: "Close" }).click();
  await page.clock.fastForward(1000);
  await expect(large).toBeHidden();

  await page.getByRole("button", { name: "View written instructions", exact: true }).click();
  await expect(page.getByTestId("practice-help-text")).toContainText("Draw a strong arrow from A to Y.");
  await page.getByRole("button", { name: "Close" }).click();
  // The closing animation runs on the fake clock; until it ends the dialog covers the canvas.
  await page.clock.fastForward(1000);
  await expect(page.getByTestId("practice-help-text")).toBeHidden();

  // Where the icons are doesn't count, only the arrows; B may stay in the left panel.
  const a = { x: 450, y: 450 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(1), a, l.fixed);
  await click(page, l.next);
  await onScreen(page, "practiceMapping");
  // A second arrow between the same icons replaces the first.
  await connect(page, l.arrow(2), a, l.fixed);
  await click(page, l.next);
  await expect(page.locator('[data-screen="video"]')).toBeVisible();
});

// Surya's version wrote the Practice task into its HTML unescaped (#75).
test("the help image of an own Practice task scales with the canvas, clear of the fixed icon and the zoom buttons (#305)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, await withTask(page.request, ownTask({ A: "/participant/images/A.png", B: "/participant/images/B.png", Y: "/participant/images/Y.png" })));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await toPractice(page, id);
  // The frame around the image, with its border.
  const help = page.getByTestId("practice-help-image").locator("..");
  const overlaps = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  for (const size of [
    { width: 1920, height: 1080 },
    { width: 1024, height: 768 },
  ]) {
    await page.setViewportSize(size);
    const cs = canvasSettings(size.width, size.height);
    const fs = factorSettings(cs, "practiceMapping", 2, false, true);
    await expect.poll(async () => (await help.boundingBox())!.width).toBeCloseTo(cs.availableWidth * 0.4, 0);
    const box = (await help.boundingBox())!;
    const fixed = ownLayout(size.width, size.height, 2).fixed;
    expect(overlaps(box, { x: fixed.x - fs.iconSize / 2, y: fixed.y - fs.iconSize / 2, width: fs.iconSize, height: fs.iconSize })).toBe(false);
    for (const name of ["Zoom out", "Reset zoom", "Zoom in"]) {
      expect(overlaps(box, (await page.getByRole("button", { name, exact: true }).boundingBox())!)).toBe(false);
    }
    await page.getByRole("button", { name: "Enlarge the help image" }).click();
    await expect(page.getByTestId("practice-help-large")).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();
    await page.clock.fastForward(1000);
    await expect(page.getByTestId("practice-help-large")).toBeHidden();
  }
});

test("the help image of the default Practice task has the size and border of that of an own one, also after zooming (#442)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ consentText: "" }));
  await toPractice(page, id);
  for (const size of [
    { width: 1280, height: 720 },
    { width: 1536, height: 756 },
    { width: 1024, height: 768 },
  ]) {
    await page.setViewportSize(size);
    const cs = canvasSettings(size.width, size.height);
    const { width, height } = practiceHelpSize(cs);
    const right = cs.w - cs.rightSideWidth - cs.practiceImageMargin;
    const top = cs.practiceImageMargin;
    // All that is drawn above the smiley: the border is the outermost part, so the solution is inside it.
    const above = { left: cs.leftSideWidth + 2, top: 0, right: cs.w - cs.rightSideWidth - 2, bottom: top + height + 5 };
    await expect(async () => {
      const box = (await pixelBox(page, "practiceMapping", above, "notWhite"))!;
      for (const [drawn, expected] of [[box.left, right - width], [box.top, top], [box.right, right], [box.bottom, top + height]] as const) {
        expect(Math.abs(drawn - expected)).toBeLessThanOrEqual(1.5);
      }
    }).toPass({ timeout: 10_000 });
  }

  // Zoomed out it gets smaller with the canvas.
  const before = canvasSettings(1024, 768);
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await expect(async () => {
    const box = (await pixelBox(page, "practiceMapping", { left: before.leftSideWidth + 2, top: 0, right: before.w - before.rightSideWidth - 2, bottom: before.h / 2 }, "notWhite"))!;
    expect(box.width).toBeLessThan(0.95 * practiceHelpSize(before).width);
  }).toPass({ timeout: 10_000 });
});

test("the help image of the default Practice task has the enlarge button of that of an own one, also after zooming (#454)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ consentText: "" }));
  const own = await createStudy(page.request, { ...(await withTask(page.request, ownTask({ A: "/participant/images/A.png", B: "/participant/images/B.png", Y: "/participant/images/Y.png" }))), topic: "Own task" });
  const enlarge = page.getByRole("button", { name: "Enlarge the help image" });
  await toPractice(page, own);
  const ownButton = (await enlarge.boundingBox())!;
  await toPractice(page, id);
  expect(await enlarge.boundingBox()).toEqual(ownButton);

  // Clicks beside the button reach the canvas, so an icon can be placed under the image.
  const cs = canvasSettings(1280, 720);
  const { width, height } = practiceHelpSize(cs);
  const center = [cs.w - cs.rightSideWidth - cs.practiceImageMargin - width / 2, cs.practiceImageMargin + height / 2];
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.tagName, center)).toBe("CANVAS");

  const large = page.getByTestId("practice-help-large");
  const enlargeAndClose = async () => {
    await enlarge.click();
    await expect(large).toBeVisible();
    const image = large.locator('img[src="/participant/images/solution.png"]');
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    expect((await image.boundingBox())!.width).toBeGreaterThan(width);
    await page.getByRole("button", { name: "Close" }).click();
    await page.clock.fastForward(1000);
    await expect(large).toBeHidden();
  };
  await enlargeAndClose();

  // Zoomed in, the button stays in the corner of the part in view.
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect.poll(async () => (await enlarge.boundingBox())!.y).toBeLessThan(ownButton.y);
  const button = (await enlarge.boundingBox())!;
  expect(button.y).toBeGreaterThanOrEqual(0);
  expect(button.x + button.width).toBeLessThanOrEqual(cs.w - cs.rightSideWidth);
  await enlargeAndClose();
});

test("the help image of an own Practice task is fixed on the canvas: it zooms and moves with it, and the zoom reset brings it back (#303)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, await withTask(page.request, ownTask({ A: "/participant/images/A.png", B: "/participant/images/B.png", Y: "/participant/images/Y.png" })));
  await toPractice(page, id);
  const cs = canvasSettings(1280, 720);
  const help = page.getByTestId("practice-help-image").locator("..");
  const unzoomed = (await help.boundingBox())!;
  const shownAt = (view: View) => boxToView(cs, view, unzoomed);
  const expectAt = async (b: { x: number; y: number; width: number; height: number }) => {
    await expect.poll(async () => (await help.boundingBox())!.x).toBeCloseTo(b.x, 0);
    const box = (await help.boundingBox())!;
    expect(box.y).toBeCloseTo(b.y, 0);
    expect(box.width).toBeCloseTo(b.width, 0);
    expect(box.height).toBeCloseTo(b.height, 0);
  };

  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expectAt(shownAt({ zoom: ZOOM_STEP, x: 0, y: 0 }));
  // Clicks on it still reach the canvas, and it is still enlarged with one click.
  const box = (await help.boundingBox())!;
  const under = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.tagName, [box.x + box.width / 2, box.y + box.height / 2]);
  expect(under).toBe("CANVAS");
  await page.getByRole("button", { name: "Enlarge the help image" }).click();
  await expect(page.getByTestId("practice-help-large")).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await page.clock.fastForward(1000);
  await expect(page.getByTestId("practice-help-large")).toBeHidden();

  // Dragging the empty canvas moves it along.
  const from = { x: cs.leftSideWidth + cs.availableWidth * 0.3, y: cs.h * 0.8 };
  await drag(page, from, { x: from.x - 40, y: from.y + 30 });
  await expectAt(shownAt({ zoom: ZOOM_STEP, x: -40, y: 30 }));

  // Zoomed in further it moves partly out of view, behind the right panel.
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect.poll(async () => (await help.boundingBox())!.width).toBeGreaterThan(unzoomed.width * 1.5);
  const zoomed = (await help.boundingBox())!;
  expect(zoomed.x + zoomed.width).toBeGreaterThan(cs.w - cs.rightSideWidth);
  // What is pushed over the panel is hidden, like the zoomed canvas.
  const area = page.locator(".practice-help-area");
  await expect(area).toHaveCSS("overflow", "clip");
  const areaBox = (await area.boundingBox())!;
  expect(areaBox.x + areaBox.width).toBeLessThanOrEqual(cs.w - cs.rightSideWidth);
  // Its enlarge button stays in the corner of the part in view.
  const enlarge = page.getByRole("button", { name: "Enlarge the help image" });
  const button = (await enlarge.boundingBox())!;
  expect(button.x + button.width).toBeLessThanOrEqual(cs.w - cs.rightSideWidth);
  expect(button.y + button.height).toBeLessThanOrEqual(zoomed.y + zoomed.height);
  await enlarge.click();
  await expect(page.getByTestId("practice-help-large")).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await page.clock.fastForward(1000);
  await expect(page.getByTestId("practice-help-large")).toBeHidden();
  await expect.poll(async () => (await help.boundingBox())!.x).toBeCloseTo(zoomed.x, 0);

  await page.getByRole("button", { name: "Reset zoom", exact: true }).click();
  await expectAt(unzoomed);
});

test("the image of the default Practice task is fixed on the canvas: it zooms with it, and the zoom reset brings it back (#303)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ consentText: "" }));
  await toPractice(page, id);
  const cs = canvasSettings(1280, 720);
  const center = { x: cs.mappingCenterX, y: cs.h / 2 };
  // The top of the drawing area, above the fixed icon, where the image is.
  const drawn = async () => (await pixelBox(page, "practiceMapping", { left: cs.leftSideWidth + 4, top: 0, right: cs.w - cs.rightSideWidth - 4, bottom: cs.h * 0.6 }, "notWhite"))!;
  // The canvas is painted on the next animation frame, so it can still be empty when the screen is ready.
  await expect.poll(drawn).not.toBeNull();
  const unzoomed = await drawn();

  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  // Zoomed around the centre of the drawing area, its left and bottom edges move away from the centre.
  await expect.poll(async () => (await drawn()).left).toBeCloseTo(center.x + (unzoomed.left - center.x) * ZOOM_STEP, -1);
  expect((await drawn()).bottom).toBeCloseTo(center.y + (unzoomed.bottom - center.y) * ZOOM_STEP, -1);

  await page.getByRole("button", { name: "Reset zoom", exact: true }).click();
  await expect.poll(async () => (await drawn()).left).toBeCloseTo(unzoomed.left, 0);
  expect((await drawn()).bottom).toBeCloseTo(unzoomed.bottom, 0);
});

test("markup in the name, icons and help text of a Practice task is shown as text and never run", async ({ page }) => {
  const evil = '<img src=x onerror="window.xss=1">';
  const a = `A${evil}`;
  await apiAccount(page.request);
  const task: PracticeTask = {
    icons: [
      { name: a, image: { link: `/participant/images/A.png" onload="window.xss=1` } },
      { name: "B", image: { link: "/participant/images/B.png" } },
    ],
    fixedIcon: { name: "Y", image: { link: "/participant/images/Y.png" } },
    positions: { [a]: { x: 0.2, y: 0.6 }, Y: { x: 0.8, y: 0.75 } },
    solution: [[a, "Y", 2]],
  };
  const entry = await savePracticeTask(page.request, task, `Fishing ${evil}`);
  const s = studySettings({ consentText: "", negativeArrows: false });
  const id = await createStudy(page.request, { ...s, practice: { ...s.practice, taskId: entry.id, helpText: `Draw ${evil}` } });
  const ran = () => page.evaluate(() => (window as { xss?: number }).xss);

  await page.goto(`${ADMIN}/practice/overview`);
  await expect(page.getByText(`Fishing ${evil}`)).toBeVisible();
  await page.goto(`${ADMIN}/practice/edit/${entry.id}`);
  await expect(page.getByLabel("Name")).toHaveValue(`Fishing ${evil}`);
  await expect(page.getByTestId("practice-help-preview").locator("img")).toHaveCount(0);
  expect(await ran()).toBeUndefined();

  await toPractice(page, id);
  const help = page.getByTestId("practice-help-image");
  await expect(help.locator("image")).toHaveCount(2);
  await expect(help.locator("img, script")).toHaveCount(0);
  await page.getByRole("button", { name: "View written instructions", exact: true }).click();
  await expect(page.getByTestId("practice-help-text")).toContainText(`Draw ${evil}`);
  expect(await ran()).toBeUndefined();
});

test("a study without an own Practice task shows no help button or generated help image", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ consentText: "" }));
  await toPractice(page, id);
  await expect(page.getByTestId("practice-help-image")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "View written instructions", exact: true })).toHaveCount(0);
});

test("an own Practice task without a help text shows no Help button, and with fail audio a wrong answer shows no warning text (#26)", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const s = await withTask(page.request, ownTask({ A: "/participant/images/A.png", B: "/participant/images/B.png", Y: "/participant/images/Y.png" }), "");
  const id = await createStudy(page.request, { ...s, instructionAudio: true, practice: { ...s.practice, failFeedback: "audio", failText: "" } });
  await toPractice(page, id);
  await expect(page.getByTestId("practice-help-image")).toBeVisible();
  await expect(page.getByRole("button", { name: "View written instructions", exact: true })).toHaveCount(0);
  await expect(page.getByTestId("practice-help-text")).toHaveCount(0);

  const l = ownLayout(1280, 720, 2);
  await click(page, l.next);
  await expectPlayed(page, DEFAULT_MEDIA.practiceFailAudio);
  await expect(page.getByTestId("practice-warning")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await onScreen(page, "practiceMapping");
});

test("an icon on the canvas that no arrow of the solution uses makes the Practice task wrong, also with the right arrows (#294)", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const s = await withTask(page.request, ownTask({ A: "/participant/images/A.png", B: "/participant/images/B.png", Y: "/participant/images/Y.png" }), "");
  const id = await createStudy(page.request, { ...s, instructionAudio: true, practice: { ...s.practice, failFeedback: "audio", failText: "" } });
  await toPractice(page, id);
  const l = ownLayout(1280, 720, 2);
  const a = { x: 450, y: 450 };
  const b = { x: 600, y: 250 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(2), a, l.fixed);
  await place(page, l.icon(1), b);
  await click(page, l.next);
  await expectPlayed(page, DEFAULT_MEDIA.practiceFailAudio);
  await onScreen(page, "practiceMapping");

  // Back in the left panel, B no longer counts.
  await click(page, l.bin);
  await click(page, b);
  await click(page, l.next);
  await expect(page.locator('[data-screen="video"]')).toBeVisible();
});

test("the Help button of an own Practice task shows the Task reminder icon's label on hover inside the right panel, like the other buttons (#244)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, await withTask(page.request, ownTask({ A: "/participant/images/A.png", B: "/participant/images/B.png", Y: "/participant/images/Y.png" }), "Draw one arrow."));
  await toPractice(page, id);
  const cs = canvasSettings(1280, 720);
  const panel = rightPanelLayout(cs, true);
  const tooltip = page.locator('[role="tooltip"]:not([data-state="closed"])');
  const look = () =>
    page.locator('[data-slot="tooltip-content"]:not([data-state="closed"])').evaluate((el) => {
      const c = getComputedStyle(el);
      return [c.backgroundColor, c.color, c.fontFamily, c.fontSize, c.borderTopLeftRadius, c.paddingTop, c.paddingLeft].join(" ");
    });

  await page.mouse.move(panel.replay.x, panel.replay.y);
  await expect(tooltip).toHaveText("Replay audio instructions");
  const replay = await look();
  await page.mouse.move(600, 400);
  await expect(tooltip).toHaveCount(0);

  const help = page.getByRole("button", { name: "View written instructions", exact: true });
  const box = (await help.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(tooltip).toHaveText("View written instructions");
  expect(await look()).toBe(replay);
  // An icon in the place of the Task reminder, as large as replay.
  expect(Math.abs(box.x + box.width / 2 - panel.reminder!.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.y + box.height / 2 - panel.replay.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.width - panel.iconSize)).toBeLessThanOrEqual(1);
  const label = (await tooltip.boundingBox())!;
  expect(label.x).toBeGreaterThanOrEqual(cs.w - cs.rightSideWidth);
  expect(label.x + label.width).toBeLessThanOrEqual(cs.w);
  await page.mouse.move(600, 400);
  await expect(tooltip).toHaveCount(0);
});

test("the researcher draws the solution of a saved Practice task on its own page", async ({ page }) => {
  await apiAccount(page.request);
  const A = await uploadMedia(page.request, "A", "image", publicFile("/participant/images/A.png"));
  const B = await uploadMedia(page.request, "B", "image", publicFile("/participant/images/B.png"));
  const Y = await uploadMedia(page.request, "Y", "image", solidPng(40, 40));
  const C = await uploadMedia(page.request, "C", "image", publicFile("/participant/images/C.png"));
  const { id } = await savePracticeTask(page.request, ownTask({ A: A.link, B: B.link, Y: Y.link }));
  const stored = async () => ((await (await page.request.get(`${API}/api/practice-tasks/${id}`)).json()) as PracticeTaskEntry).task;

  await page.goto(`${ADMIN}/practice/edit/${id}`);
  await expect(page.getByRole("article", { name: "Practice Task" })).toBeVisible();
  await expect(page.getByTestId("practice-help-preview").locator("image")).toHaveCount(2);

  const canvas = page.getByTestId("practice-solution-canvas");
  await canvas.scrollIntoViewIfNeeded();
  await expect(canvas.locator("canvas.lower-canvas")).toBeVisible();
  // Before the images are loaded, the stored solution would replace what the test draws.
  await expect(canvas).toHaveAttribute("data-ready", "true");
  const box = (await canvas.locator("canvas.lower-canvas").boundingBox())!;
  // The drawing area has the ratio of the help image (#283).
  const cs = canvasSettings(box.width, box.height);
  const preview = (await page.getByTestId("practice-help-preview").locator("svg").boundingBox())!;
  expect(cs.availableWidth / cs.h).toBeCloseTo(preview.width / preview.height, 1);
  expect(preview.height).toBeCloseTo((0.8 * preview.width * 720) / canvasSettings(1280, 720).availableWidth, 0);
  // A task saved before #267 has no arrows of its own; the editor offers the kinds its solution uses.
  await expect(page.getByRole("checkbox", { name: "neutral" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "weighted arrows" })).toBeChecked();
  const l = ownLayout(box.width, box.height, 2, { x: box.x, y: box.y }, FLAGS);
  // A and Y are where the stored task has them. Put B on the canvas and replace the solution with a weak arrow from B to Y.
  const a = l.area({ x: 0.2, y: 0.6 });
  const y = l.area({ x: 0.8, y: 0.75 });
  const b = l.area({ x: 0.55, y: 0.9 });
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(1), b, y);
  // Clicking the bin and the A to Y arrow removes it.
  await click(page, l.bin);
  await click(page, { x: (a.x + y.x) / 2, y: (a.y + y.y) / 2 });
  await expect(page.getByTestId("practice-help-preview").locator("polygon")).toHaveCount(1);
  await expect(page.getByTestId("practice-help-preview").locator(`image[href="${B.link}"]`)).toHaveCount(1);

  await page.getByRole("button", { name: "Update practice task" }).click();
  await expect(page.getByText("Practice task updated successfully.")).toBeVisible();
  expect((await stored()).solution).toEqual([["B", "Y", 1]]);
  expect((await stored()).positions.B!.x).toBeCloseTo(0.55, 1);
  // Without a change to the arrows the task keeps offering the arrows of the studies that use it.
  expect((await stored()).arrows).toBeUndefined();

  // Another image for B keeps its place and its arrow.
  await page.goto(`${ADMIN}/practice/edit/${id}`);
  await page.getByRole("button", { name: "Image of practice icon 2" }).click();
  await page.getByRole("menu", { name: "Image of practice icon 2" }).getByRole("menuitem", { name: "C" }).click();
  await expect(page.getByTestId("practice-help-preview").locator(`image[href="${C.link}"]`)).toHaveCount(1);
  await expect(page.getByTestId("practice-help-preview").locator("polygon")).toHaveCount(1);
  await page.getByRole("button", { name: "Update practice task" }).click();
  await expect(page.getByText("Practice task updated successfully.").last()).toBeVisible();
  expect((await stored()).solution).toEqual([["C", "Y", 1]]);
  expect((await stored()).positions.C!.x).toBeCloseTo(0.55, 1);
  expect((await stored()).arrows).toBeUndefined();

  // Choosing an arrow gives the task arrows of its own; its solution has no strong arrow any more, so it is shown without weighted arrows.
  await page.goto(`${ADMIN}/practice/edit/${id}`);
  await page.getByRole("checkbox", { name: "double-headed" }).check();
  await page.getByRole("button", { name: "Update practice task" }).click();
  await expect(page.getByText("Practice task updated successfully.").last()).toBeVisible();
  expect((await stored()).arrows).toEqual({ positiveArrows: true, negativeArrows: false, doubleHeadedArrows: true, weightedArrows: false });
});

// The fixed icon could be given the image of an icon; the canvas then put it on that icon, where it couldn't be seen (#263).
test("the fixed icon of a Practice task stays on the canvas when it is changed to another image and back, and is saved (#263)", async ({ page }) => {
  await apiAccount(page.request);
  const A = await uploadMedia(page.request, "A", "image", publicFile("/participant/images/A.png"));
  const B = await uploadMedia(page.request, "B", "image", publicFile("/participant/images/B.png"));
  const Y = await uploadMedia(page.request, "Y", "image", solidPng(40, 40));
  const graph = await uploadMedia(page.request, "graph", "image", publicFile("/participant/images/C.png"));
  const { id } = await savePracticeTask(page.request, ownTask({ A: A.link, B: B.link, Y: Y.link }));
  const stored = async () => ((await (await page.request.get(`${API}/api/practice-tasks/${id}`)).json()) as PracticeTaskEntry).task;

  await page.goto(`${ADMIN}/practice/edit/${id}`);
  const canvas = page.getByTestId("practice-solution-canvas");
  const preview = page.getByTestId("practice-help-preview");
  const fixedMenu = page.getByRole("menu", { name: "Fixed icon of the practice task" });
  const chooseFixed = async (name: string) => {
    await page.getByRole("button", { name: "Fixed icon of the practice task" }).click();
    await fixedMenu.getByRole("menuitem", { name, exact: true }).click();
    await expect(page.getByRole("button", { name: "Fixed icon of the practice task" })).toHaveText(name);
    await expect(canvas).toHaveAttribute("data-ready", "true");
  };
  await expect(canvas).toHaveAttribute("data-ready", "true");

  // The images of the icons are not offered for the fixed icon, nor the fixed icon's image for an icon.
  await page.getByRole("button", { name: "Fixed icon of the practice task" }).click();
  await expect(fixedMenu.getByRole("menuitem")).toHaveText(["None", "Y", "graph"]);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Image of practice icon 1" }).click();
  await expect(page.getByRole("menu", { name: "Image of practice icon 1" }).getByRole("menuitem")).toHaveText(["A", "graph"]);
  await page.keyboard.press("Escape");

  // The new image keeps the place and the arrow of the fixed icon, also after changing it back and again.
  for (const [name, link] of [["graph", graph.link], ["Y", Y.link], ["graph", graph.link]] as const) {
    await chooseFixed(name);
    await expect(preview.locator(`image[href="${link}"]`)).toHaveCount(1);
    await expect(preview.locator("image")).toHaveCount(2);
    await expect(preview.locator("polygon")).toHaveCount(1);
  }
  await page.getByRole("button", { name: "Update practice task" }).click();
  await expect(page.getByText("Practice task updated successfully.")).toBeVisible();
  const task = await stored();
  expect(task.fixedIcon).toEqual({ name: "graph", image: { link: graph.link } });
  expect(task.solution).toEqual([["A", "graph", 2]]);
  expect(task.positions.graph!.x).toBeCloseTo(0.8, 1);
  expect(task.positions.graph!.y).toBeCloseTo(0.75, 1);
  expect(task.positions.A!.x).toBeCloseTo(0.2, 1);
});

test("the researcher chooses the position of the fixed icon of a Practice task, which moves it on the canvas and in the help image and keeps the arrows (#270)", async ({ page }) => {
  await apiAccount(page.request);
  const A = await uploadMedia(page.request, "A", "image", publicFile("/participant/images/A.png"));
  const B = await uploadMedia(page.request, "B", "image", publicFile("/participant/images/B.png"));
  const Y = await uploadMedia(page.request, "Y", "image", solidPng(40, 40));
  const { id } = await savePracticeTask(page.request, ownTask({ A: A.link, B: B.link, Y: Y.link }));
  const stored = async () => ((await (await page.request.get(`${API}/api/practice-tasks/${id}`)).json()) as PracticeTaskEntry).task;
  const positionButton = page.getByRole("button", { name: "Fixed icon position of the practice task" });
  const canvas = page.getByTestId("practice-solution-canvas");
  const preview = page.getByTestId("practice-help-preview");
  // The help image draws the drawing area of a 1280 by 576 window (#283).
  const help = canvasSettings(1280, 576);
  const fixedInPreview = async () => {
    const image = preview.locator(`image[href="${Y.link}"]`);
    return { x: Number(await image.getAttribute("x")), y: Number(await image.getAttribute("y")) };
  };

  await page.goto(`${ADMIN}/practice/edit/${id}`);
  await expect(canvas).toHaveAttribute("data-ready", "true");
  // A task saved before #270 has the fixed icon at the right, where participants have always had it.
  await expect(positionButton).toHaveText("right-center");
  await expect.poll(async () => (await fixedInPreview()).x).toBeGreaterThan(help.mappingCenterX);

  await positionButton.click();
  await expect(page.getByRole("menu", { name: "Fixed icon position of the practice task" }).getByRole("menuitem")).toHaveText([
    "top-left",
    "top-right",
    "bottom-left",
    "bottom-right",
    "left-center",
    "right-center",
    "center",
  ]);
  await page.getByRole("menuitem", { name: "top-left" }).click();
  await expect(positionButton).toHaveText("top-left");
  await expect(canvas).toHaveAttribute("data-ready", "true");
  await expect.poll(async () => (await fixedInPreview()).x).toBeLessThan(help.mappingCenterX);
  expect((await fixedInPreview()).y).toBeLessThan(help.h / 4);
  await expect(preview.locator("polygon")).toHaveCount(1);

  // The fixed icon is at the top left of the canvas: an arrow from B reaches it there. It stays there when dragged.
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.locator("canvas.lower-canvas").boundingBox())!;
  const l = ownLayout(box.width, box.height, 2, { x: box.x, y: box.y }, FLAGS);
  const fixed = l.fixedOn("top-left");
  const b = l.area({ x: 0.5, y: 0.4 });
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(1), b, fixed);
  await place(page, fixed, l.area({ x: 0.5, y: 0.8 }));
  await expect(preview.locator("polygon")).toHaveCount(2);

  await page.getByRole("button", { name: "Update practice task" }).click();
  await expect(page.getByText("Practice task updated successfully.")).toBeVisible();
  const task = await stored();
  expect(task.fixedIcon).toEqual({ name: "Y", image: { link: Y.link }, position: "top-left" });
  expect(task.solution).toEqual([
    ["A", "Y", 2],
    ["B", "Y", 1],
  ]);
  expect(task.positions.Y!.x).toBeCloseTo((fixed.x - box.x - canvasSettings(box.width, box.height).leftSideWidth) / canvasSettings(box.width, box.height).availableWidth, 2);
  expect(task.positions.Y!.y).toBeCloseTo((fixed.y - box.y) / box.height, 2);

  await page.goto(`${ADMIN}/practice/edit/${id}`);
  await expect(canvas).toHaveAttribute("data-ready", "true");
  await expect(positionButton).toHaveText("top-left");
  await expect(preview.locator("polygon")).toHaveCount(2);
  expect((await fixedInPreview()).x).toBeLessThan(help.mappingCenterX);
});

/** The red pixels of the practice canvas around `p`: those of the fixed icon of `redTask`. */
const redAround = (page: Page, p: XY, half: number) =>
  pixelBox(page, "practiceMapping", { left: p.x - half, top: p.y - half, right: p.x + half, bottom: p.y + half }, "red");

async function redTask(page: Page, position?: FixedPosition): Promise<PracticeTask> {
  const task = ownTask({ A: "/participant/images/A.png", B: "/participant/images/B.png", Y: (await uploadMedia(page.request, "Y", "image", solidPng(40, 40))).link });
  return position ? { ...task, fixedIcon: { ...task.fixedIcon, position } } : task;
}

test("participants get the fixed icon of a Practice task at the position the researcher chose (#270)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, await withTask(page.request, await redTask(page, "top-left")));
  await toPractice(page, id);
  const l = ownLayout(1280, 720, 2);
  await expect.poll(() => redAround(page, l.fixedOn("top-left"), l.iconSize)).not.toBeNull();
  expect(await redAround(page, l.fixed, l.iconSize)).toBeNull();

  const a = { x: 600, y: 500 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(2), a, l.fixedOn("top-left"));
  await click(page, l.next);
  await expect(page.locator('[data-screen="video"]')).toBeVisible();
});

test("a Practice task saved before the fixed icon position keeps its fixed icon at the right (#270)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, await withTask(page.request, await redTask(page)));
  await toPractice(page, id);
  const l = ownLayout(1280, 720, 2);
  await expect.poll(() => redAround(page, l.fixed, l.iconSize)).not.toBeNull();
  // Not "bottom-right": without a position the fixed icon is at three quarters of the height, close to the bottom.
  for (const position of ["top-left", "top-right", "bottom-left", "left-center", "right-center", "center"] as const) {
    expect(await redAround(page, l.fixedOn(position), l.iconSize / 2)).toBeNull();
  }
});

for (const position of ["left-center", "center", "right-center"] as const) {
  test(`participants get a fixed icon at ${position} at half the height, also in the help image of a task saved with it lower (#347)`, async ({ page }) => {
    await apiAccount(page.request);
    const task = await redTask(page, position);
    const id = await createStudy(page.request, await withTask(page.request, task));
    await toPractice(page, id);
    const l = ownLayout(1280, 720, 2);
    const at = l.fixedOn(position);
    expect(at.y).toBe(360);
    await expect.poll(() => redAround(page, at, l.iconSize)).not.toBeNull();
    const red = (await redAround(page, at, l.iconSize))!;
    expect((red.top + red.bottom) / 2).toBeCloseTo(360, -1);
    expect(await redAround(page, { x: at.x, y: 540 }, l.iconSize / 2)).toBeNull();

    const help = (await page.getByTestId("practice-help-image").boundingBox())!;
    const inHelp = (await page.getByTestId("practice-help-image").locator(`image[href="${task.fixedIcon.image.link}"]`).boundingBox())!;
    expect(Math.abs(inHelp.y + inHelp.height / 2 - (help.y + help.height / 2))).toBeLessThan(3);
    // The help image at the top right doesn't cover the fixed icon.
    expect(help.y + help.height).toBeLessThan(at.y - l.iconSize / 2);
  });
}

test("a Practice task without a fixed icon position keeps it at three quarters of the height when it is saved again, and choosing a center position moves only the fixed icon (#347)", async ({ page }) => {
  await apiAccount(page.request);
  const A = await uploadMedia(page.request, "A", "image", publicFile("/participant/images/A.png"));
  const B = await uploadMedia(page.request, "B", "image", publicFile("/participant/images/B.png"));
  const Y = await uploadMedia(page.request, "Y", "image", solidPng(40, 40));
  const { id } = await savePracticeTask(page.request, ownTask({ A: A.link, B: B.link, Y: Y.link }));
  const stored = async () => ((await (await page.request.get(`${API}/api/practice-tasks/${id}`)).json()) as PracticeTaskEntry).task;
  const canvas = page.getByTestId("practice-solution-canvas");
  const update = async () => {
    await page.getByRole("button", { name: "Update practice task" }).click();
    await expect(page.getByText("Practice task updated successfully.").last()).toBeVisible();
  };

  await page.goto(`${ADMIN}/practice/edit/${id}`);
  await expect(canvas).toHaveAttribute("data-ready", "true");
  await update();
  const kept = await stored();
  expect(kept.fixedIcon.position).toBeUndefined();
  expect(kept.positions.Y!.y).toBeCloseTo(0.75, 2);

  await page.goto(`${ADMIN}/practice/edit/${id}`);
  await expect(canvas).toHaveAttribute("data-ready", "true");
  for (const position of ["left-center", "center", "right-center"]) {
    await page.getByRole("button", { name: "Fixed icon position of the practice task" }).click();
    await page.getByRole("menuitem", { name: position, exact: true }).click();
    await expect(canvas).toHaveAttribute("data-ready", "true");
    const image = page.getByTestId("practice-help-preview").locator(`image[href="${Y.link}"]`);
    await expect.poll(async () => Number(await image.getAttribute("y")) + Number(await image.getAttribute("height")) / 2).toBeCloseTo(576 / 2, 0);
  }
  await update();
  const moved = await stored();
  expect(moved.fixedIcon.position).toBe("right-center");
  expect(moved.positions.Y!.y).toBeCloseTo(0.5, 2);
  expect(moved.positions.A!.x).toBeCloseTo(kept.positions.A!.x, 2);
  expect(moved.positions.A!.y).toBeCloseTo(kept.positions.A!.y, 2);
  expect(moved.solution).toEqual(kept.solution);
});

test("with the fixed icon of a Practice task at the top right, the help image is at the top left so it doesn't cover it (#270)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, await withTask(page.request, await redTask(page, "top-right")));
  await toPractice(page, id);
  const l = ownLayout(1280, 720, 2);
  const fixed = l.fixedOn("top-right");
  await expect.poll(() => redAround(page, fixed, l.iconSize)).not.toBeNull();
  const help = (await page.getByTestId("practice-help-image").boundingBox())!;
  const cs = canvasSettings(1280, 720);
  expect(help.x).toBeGreaterThanOrEqual(cs.leftSideWidth);
  expect(help.x + help.width).toBeLessThan(fixed.x - l.iconSize / 2);
});

test("in the overview the researcher creates a Practice task, adds an icon after drawing without a crash, and duplicates the task (#26, #66)", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", (e) => errors.push(e));
  await apiAccount(page.request);
  for (const name of ["A", "B", "C"]) await uploadMedia(page.request, name, "image", publicFile(`/participant/images/${name}.png`));
  await uploadMedia(page.request, "Y", "image", solidPng(40, 40));

  await page.goto(`${ADMIN}/practice/overview`);
  // Without practice tasks the list says so instead of staying empty.
  await expect(page.getByRole("table", { name: "Practice Task Overview" })).toContainText('No practice tasks yet. Click "Add new practice task" to create one.');
  await page.getByRole("link", { name: "Add new practice task" }).click();
  await expect(page.getByRole("heading", { name: "Create Practice Task" })).toBeVisible();
  await page.getByLabel("Name").fill("Fishing task");
  // A new task starts with neutral arrows; the negative arrow below needs positive and negative arrows.
  await expect(page.getByRole("checkbox", { name: "neutral" })).toBeChecked();
  await page.getByRole("checkbox", { name: "positive and negative" }).check();
  await page.getByRole("button", { name: "Fixed icon of the practice task" }).click();
  await page.getByRole("menuitem", { name: "Y" }).click();
  await page.getByRole("button", { name: "Add icon" }).click();
  await page.getByRole("button", { name: "Add icon" }).click();
  await expect(page.getByRole("group", { name: /^Icon \d of the practice task$/ })).toHaveCount(2);

  const canvas = page.getByTestId("practice-solution-canvas");
  const editorLayout = async (nIcons: number) => {
    await canvas.scrollIntoViewIfNeeded();
    await expect(canvas).toHaveAttribute("data-ready", "true");
    const box = (await canvas.locator("canvas.lower-canvas").boundingBox())!;
    return ownLayout(box.width, box.height, nIcons, { x: box.x, y: box.y }, SIGNED_FLAGS);
  };
  let l = await editorLayout(2);
  const a = l.area({ x: 0.3, y: 0.6 });
  await place(page, l.icon(0), a);
  // A new task starts with the fixed icon at right-center (#347).
  await connect(page, l.arrow(2), a, l.fixedOn("right-center"));
  await expect(page.getByTestId("practice-help-preview").locator("polygon")).toHaveCount(1);

  // Adding an icon makes the canvas again with what was drawn; it used to crash here.
  await page.getByRole("button", { name: "Add icon" }).click();
  await expect(page.getByRole("group", { name: /^Icon \d of the practice task$/ })).toHaveCount(3);
  l = await editorLayout(3);
  await expect(page.getByTestId("practice-help-preview").locator("polygon")).toHaveCount(1);
  const c = l.area({ x: 0.5, y: 0.25 });
  await place(page, l.icon(2), c);
  await connect(page, l.arrow(-1), c, l.area({ x: 0.3, y: 0.6 }));
  await expect(page.getByTestId("practice-help-preview").locator("polygon")).toHaveCount(2);
  await page.getByRole("button", { name: "Create practice task" }).click();
  await expect(page.getByText("Practice task created successfully.")).toBeVisible();

  const tasks = async () => (await (await page.request.get(`${API}/api/practice-tasks`)).json()) as PracticeTaskEntry[];
  const created = (await tasks()).find((t) => t.name === "Fishing task")!;
  expect(created.task.icons.map((i) => i.name)).toEqual(["A", "B", "C"]);
  expect(created.task.fixedIcon.name).toBe("Y");
  expect(created.task.solution).toEqual([
    ["A", "Y", 2],
    ["C", "A", -1],
  ]);
  expect(created.task.arrows).toEqual({ positiveArrows: true, negativeArrows: true, doubleHeadedArrows: false, weightedArrows: true });

  const table = page.getByRole("table", { name: "Practice Task Overview" });
  await table.getByRole("row").filter({ hasText: "Fishing task" }).getByRole("button", { name: "Duplicate practice task" }).click();
  await expect(page.getByText("Practice task successfully duplicated.")).toBeVisible();
  const copy = table.getByRole("row").filter({ hasText: "Fishing task (Copy)" });
  await expect(copy).toBeVisible();
  await copy.getByRole("link", { name: "Edit practice task" }).click();
  await expect(page.getByLabel("Name")).toHaveValue("Fishing task (Copy)");
  await editorLayout(3);
  await expect(page.getByTestId("practice-help-preview").locator("polygon")).toHaveCount(2);
  expect((await tasks()).find((t) => t.name === "Fishing task (Copy)")!.task).toEqual(created.task);
  expect(errors).toEqual([]);
});

test("the researcher chooses the arrows of a Practice task, and participants get only those, also in a study with other arrows (#267)", async ({ page }) => {
  await apiAccount(page.request);
  const A = await uploadMedia(page.request, "A", "image", publicFile("/participant/images/A.png"));
  const B = await uploadMedia(page.request, "B", "image", publicFile("/participant/images/B.png"));
  const Y = await uploadMedia(page.request, "Y", "image", solidPng(40, 40));
  const task: PracticeTask = {
    ...ownTask({ A: A.link, B: B.link, Y: Y.link }),
    solution: [["A", "Y", 0]],
    arrows: { positiveArrows: true, negativeArrows: false, doubleHeadedArrows: true, weightedArrows: false },
  };
  const { id: taskId } = await savePracticeTask(page.request, task);

  await page.goto(`${ADMIN}/practice/edit/${taskId}`);
  await expect(page.getByText("Choose the same arrows as in the studies that use this task")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "neutral" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "positive and negative" })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "double-headed" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "weighted arrows" })).not.toBeChecked();
  // Without double-headed arrows participants couldn't draw the solution; it is kept, so choosing them again brings it back.
  const canvas = page.getByTestId("practice-solution-canvas");
  await expect(canvas).toHaveAttribute("data-ready", "true");
  await page.getByRole("checkbox", { name: "double-headed" }).uncheck();
  await expect(canvas).toHaveAttribute("data-ready", "true");
  const hidden = page.getByText("The solution has arrows that the chosen arrows don't offer");
  await expect(hidden).toBeVisible();
  await page.getByRole("button", { name: "Update practice task" }).click();
  await expect(page.getByText("The practice task solution uses an arrow that the practice task's arrow settings don't offer.", { exact: false })).toBeVisible();
  await page.getByRole("checkbox", { name: "double-headed" }).check();
  await expect(canvas).toHaveAttribute("data-ready", "true");
  await expect(hidden).toBeHidden();
  await expect(page.getByTestId("practice-help-preview").locator("polygon")).not.toHaveCount(0);

  // The study offers positive and negative weighted arrows without double-headed ones; the Practice task keeps its own.
  const s = studySettings({ consentText: "", doubleHeadedArrows: false, weightedArrows: true });
  const id = await createStudy(page.request, { ...s, practice: { ...s.practice, taskId } });
  await toPractice(page, id);
  for (const name of ["Arrow", "Double-headed arrow"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^Negative arrow|strength|influence/ })).toHaveCount(0);

  const flags: ArrowFlags = { usePositiveArrows: true, useNegativeArrows: false, useDoubleHeadedArrows: true, useWeightedArrows: false };
  const l = ownLayout(1280, 720, 2, undefined, flags);
  expect(l.arrowWeights).toEqual([1, 0]);
  const a = { x: 450, y: 450 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(0), a, l.fixed);
  await click(page, l.next);
  await expect(page.locator('[data-screen="video"]')).toBeVisible();

  // Placing B on the canvas keeps an arrow the chosen arrows don't offer, so choosing them again brings it back.
  await page.goto(`${ADMIN}/practice/edit/${taskId}`);
  await expect(canvas).toHaveAttribute("data-ready", "true");
  await page.getByRole("checkbox", { name: "double-headed" }).uncheck();
  await expect(canvas).toHaveAttribute("data-ready", "true");
  await expect(hidden).toBeVisible();
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.locator("canvas.lower-canvas").boundingBox())!;
  const editor = ownLayout(box.width, box.height, 2, { x: box.x, y: box.y }, { ...flags, useDoubleHeadedArrows: false });
  await place(page, editor.icon(1), editor.area({ x: 0.55, y: 0.9 }));
  await expect(hidden).toBeVisible();
  await page.getByRole("checkbox", { name: "double-headed" }).check();
  await expect(canvas).toHaveAttribute("data-ready", "true");
  await expect(hidden).toBeHidden();
  await page.getByRole("button", { name: "Update practice task" }).click();
  await expect(page.getByText("Practice task updated successfully.")).toBeVisible();
  const stored = ((await (await page.request.get(`${API}/api/practice-tasks/${taskId}`)).json()) as PracticeTaskEntry).task;
  expect(stored.solution).toEqual([["A", "Y", 0]]);
  expect(stored.positions.B!.x).toBeCloseTo(0.55, 1);

  // Deleting an icon of such an arrow deletes the arrow.
  await page.goto(`${ADMIN}/practice/edit/${taskId}`);
  await expect(canvas).toHaveAttribute("data-ready", "true");
  await page.getByRole("checkbox", { name: "double-headed" }).uncheck();
  await expect(hidden).toBeVisible();
  await page.getByRole("button", { name: "Delete practice icon 1" }).click();
  await expect(canvas).toHaveAttribute("data-ready", "true");
  await expect(hidden).toBeHidden();
  await page.getByRole("checkbox", { name: "double-headed" }).check();
  await expect(canvas).toHaveAttribute("data-ready", "true");
  await expect(page.getByTestId("practice-help-preview").locator("polygon")).toHaveCount(0);
});

test("the image and audio menus of the Practice task editor show the media folders, as in Study creation", async ({ page }) => {
  await apiAccount(page.request);
  const food = await uploadMedia(page.request, "food", "image", publicFile("/participant/images/A.png"));
  await uploadMedia(page.request, "smile", "image", solidPng(40, 40));
  const folder = (await (await page.request.post(`${API}/api/media-folders`, { data: { name: "Icons" } })).json()) as { id: string };
  expect((await page.request.patch(`${API}/api/media/${food.id}`, { data: { folderId: folder.id } })).ok()).toBe(true);

  await page.goto(`${ADMIN}/practice/creation`);
  await page.getByRole("button", { name: "Fixed icon of the practice task" }).click();
  const menu = page.getByRole("menu", { name: "Fixed icon of the practice task" });
  await expect(menu.getByRole("menuitem")).toHaveText(["None", "Icons", "smile"]);
  await menu.getByRole("menuitem", { name: "Icons" }).click();
  await page.getByRole("menuitem", { name: "food" }).click();
  await expect(page.getByRole("button", { name: "Fixed icon of the practice task" })).toHaveText(/food/);
});

test("media uploaded in the Practice task editor can be chosen right away, and the changes in the editor are kept (#357)", async ({ page }) => {
  await apiAccount(page.request);
  const links: Record<string, string> = {};
  for (const name of ["A", "B"]) links[name] = (await uploadMedia(page.request, name, "image", publicFile(`/participant/images/${name}.png`))).link;
  links.Y = (await uploadMedia(page.request, "Y", "image", solidPng(40, 40))).link;
  const { id } = await savePracticeTask(page.request, ownTask({ A: links.A!, B: links.B!, Y: links.Y }));
  const saves: string[] = [];
  page.on("request", (r) => r.url().includes("/api/practice-tasks") && r.method() !== "GET" && saves.push(r.method()));

  await page.goto(`${ADMIN}/practice/edit/${id}`);
  await page.getByLabel("Name").fill("Renamed task");
  await page.getByRole("checkbox", { name: "double-headed" }).check();
  const canvas = page.getByTestId("practice-solution-canvas");
  const preview = page.getByTestId("practice-help-preview");
  await canvas.scrollIntoViewIfNeeded();
  await expect(canvas).toHaveAttribute("data-ready", "true");
  const box = (await canvas.locator("canvas.lower-canvas").boundingBox())!;
  const l = ownLayout(box.width, box.height, 2, { x: box.x, y: box.y }, { ...FLAGS, useDoubleHeadedArrows: true });
  const b = l.area({ x: 0.5, y: 0.25 });
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(1), b, l.area({ x: 0.8, y: 0.75 }));
  await expect(preview.locator("polygon")).toHaveCount(2);
  const drawn = await preview.innerHTML();
  // Uploading must not even make the canvas again, so the element stays the same one.
  await canvas.locator("canvas.lower-canvas").evaluate((el) => el.setAttribute("data-kept", "true"));
  const unchanged = async () => {
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(`${ADMIN}/practice/edit/${id}`);
    await expect(page.getByLabel("Name")).toHaveValue("Renamed task");
    await expect(page.getByRole("checkbox", { name: "double-headed" })).toBeChecked();
    await expect(canvas.locator('canvas.lower-canvas[data-kept="true"]')).toHaveCount(1);
    expect(await preview.innerHTML()).toBe(drawn);
    expect(saves).toEqual([]);
  };

  const dialog = page.getByRole("dialog", { name: "New Media" });
  for (const close of [() => dialog.getByRole("button", { name: "Cancel" }).click(), () => dialog.getByRole("button", { name: "close", exact: true }).click(), () => page.keyboard.press("Escape")]) {
    await page.getByRole("button", { name: "Upload media" }).click();
    await dialog.getByLabel("Name").fill("not uploaded");
    await close();
    await unchanged();
  }

  const upload = async (file: string, name: string, message: string) => {
    await page.getByRole("button", { name: "Upload media" }).click();
    await dialog.getByLabel("File").setInputFiles(file);
    await dialog.getByLabel("Name").fill(name);
    await dialog.getByRole("button", { name: "Upload media" }).click();
    await expect(page.getByText(message)).toBeVisible();
    await unchanged();
  };
  await upload(publicFile("/participant/images/C.png"), "new image", 'File successfully uploaded! "new image" can now be selected.');
  await upload(publicFile("/participant/audio/food.m4a"), "new sound", 'File successfully uploaded! "new sound" can now be selected.');
  await upload(publicFile("/participant/video/Bar chart tutorial video.mp4"), "new video", 'File successfully uploaded! "new video" can now be selected in Study creation.');

  await page.getByRole("button", { name: "Image of practice icon 2" }).click();
  await page.getByRole("menuitem", { name: "new image" }).click();
  await page.getByRole("button", { name: "Audio of practice icon 2" }).click();
  await expect(page.getByRole("menuitem", { name: "new video" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "new sound" }).click();
  await expect(canvas).toHaveAttribute("data-ready", "true");
  await expect(preview.locator("polygon")).toHaveCount(2);

  await page.getByRole("button", { name: "Update practice task" }).click();
  await expect(page.getByText("Practice task updated successfully.")).toBeVisible();
  const saved = (await (await page.request.get(`${API}/api/practice-tasks/${id}`)).json()) as PracticeTaskEntry;
  const media = (await (await page.request.get(`${API}/api/media`)).json()) as { name: string; link: string }[];
  const link = (name: string) => media.find((m) => m.name === name)!.link;
  expect(saved.name).toBe("Renamed task");
  expect(saved.task.icons).toEqual([
    { name: "A", image: { link: links.A } },
    { name: "new image", image: { link: link("new image") }, audio: { link: link("new sound") } },
  ]);
  expect(saved.task.solution).toEqual([
    ["A", "Y", 2],
    ["new image", "Y", 1],
  ]);
  expect(saved.task.positions["new image"]!.x).toBeCloseTo(0.5, 1);
});

test("the guiding texts of the Practice task editor have the font size of the other texts in the editor (#271, #282)", async ({ page }) => {
  await apiAccount(page.request);
  await page.goto(`${ADMIN}/practice/creation`);
  const editor = page.getByRole("article", { name: "Practice Task" });
  const fontSize = (text: string) => editor.getByText(text).evaluate((el) => getComputedStyle(el).fontSize);
  const size = await fontSize("Participants use the practice task to learn how M-Tool works");
  expect(size).toBe(await editor.getByText("Fixed icon", { exact: true }).evaluate((el) => getComputedStyle(el).fontSize));
  expect(await fontSize("Upload an image first")).toBe(size);
  expect(await fontSize("Participants get these arrows in the practice task")).toBe(size);
  expect(await fontSize("Select to let participants choose an arrow strength")).toBe(size);
  expect(await fontSize("Place the icons and draw the arrows of the solution")).toBe(size);
  expect(await fontSize("Generated from the solution")).toBe(size);
  expect(await fontSize("Optional. This icon is already on the canvas")).toBe(size);
  expect(await fontSize("Choose the images for this practice task")).toBe(size);
});

test("the Practice task editor explains the steps, when a participant passes and the arrows, in the client's words (#282)", async ({ page }) => {
  await apiAccount(page.request);
  await page.goto(`${ADMIN}/practice/creation`);
  const editor = page.getByRole("article", { name: "Practice Task" });
  const box = editor.getByText("Create your own practice task").locator("xpath=../..");
  await expect(box.getByRole("listitem")).toHaveText([
    "Choose the icons. Select the images participants will work with. You can add an audio explanation to each one.",
    "Draw the solution. Place the icons on the canvas and draw the arrows that make up the correct answer.",
    "Check the help image. It is created from your solution, and participants can see it during the practice task.",
    "Where they place the icons on the canvas does not matter.",
    "Icons that are not part of the solution can stay in the left panel.",
  ]);
  await expect(box).toContainText("When does a participant pass?");
  await expect(box).toContainText("Participants get the arrows you choose under Arrows and Arrow strength, whatever the study's arrow settings.");
  await expect(editor).toContainText(
    "Choose the images for this practice task from the images uploaded to your study. If you add an audio file, participants can play it to hear what the icon represents.",
  );
  await expect(editor).toContainText("Optional. This icon is already on the canvas when the practice task starts and cannot be removed.");
});

test("studies pick a saved Practice task, which can't be deleted while they use it", async ({ page }) => {
  await apiAccount(page.request);
  const task = ownTask({ A: "/participant/images/A.png", B: "/participant/images/B.png", Y: "/participant/images/Y.png" });
  const used = await savePracticeTask(page.request, task, "Fishing");
  await savePracticeTask(page.request, task, "Sailing");
  const first = await createStudy(page.request, { ...studySettings({ consentText: "", topic: "Lake" }), practice: { ...studySettings().practice, taskId: used.id } });
  await page.request.post(`${API}/api/session-data`, { data: { studyId: first, session: { id: "p1", startedAt: new Date().toISOString() } } });

  // A second study picks the task in Study creation.
  const second = await createStudy(page.request, studySettings({ consentText: "", topic: "River" }));
  await page.goto(`${ADMIN}/study/edit/${second}`);
  await expect(page.getByRole("button", { name: "Practice task", exact: true })).toHaveText("Default");
  await page.getByRole("button", { name: "Practice task", exact: true }).click();
  await page.getByRole("menuitem", { name: "Fishing" }).click();
  await saveStudy(page, "Update study");
  await expect(page.getByText("Study updated successfully.")).toBeVisible();
  const saved = (await (await page.request.get(`${API}/api/studies/${second}`)).json()) as { settings: StudySettings };
  expect(saved.settings.practice.taskId).toBe(used.id);

  await page.goto(`${ADMIN}/practice/overview`);
  const row = page.getByRole("row").filter({ hasText: "Fishing" });
  await expect(row).toContainText("Lake, River");
  // The delete button of a task in use is disabled and says why, instead of asking first and refusing after.
  const remove = row.getByRole("button", { name: "Delete practice task" });
  await expect(remove).toHaveAttribute("aria-disabled", "true");
  await remove.hover();
  await expect(page.getByRole("tooltip")).toHaveText(`Can't be deleted: used in "Lake", "River". Choose another practice task in these studies first.`);
  await expect(remove).toBeDisabled();
  // A click anyway, as a researcher might, opens nothing.
  await remove.click({ force: true });
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // The editor warns that a study already has sessions.
  await row.getByRole("link", { name: "Edit practice task" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "participant sessions" })).toContainText('"Lake"');
  // "Used in" lines up with the fields, as Name does.
  const nameBox = (await page.getByLabel("Name").boundingBox())!;
  const usedIn = (await page.getByText("Lake, River", { exact: true }).boundingBox())!;
  expect(Math.abs(usedIn.x - nameBox.x)).toBeLessThan(2);

  await page.goto(`${ADMIN}/practice/overview`);
  await page.getByRole("row").filter({ hasText: "Sailing" }).getByRole("button", { name: "Delete practice task" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete practice task" }).click();
  await expect(page.getByText("Practice task successfully deleted!")).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Sailing" })).toHaveCount(0);
});

test("the solution of a Practice task survives a window resize while the login has timed out", async ({ page }) => {
  const account = await apiAccount(page.request);
  const { id } = await savePracticeTask(page.request, ownTask({ A: "/participant/images/A.png", B: "/participant/images/B.png", Y: "/participant/images/Y.png" }));
  await page.goto(`${ADMIN}/practice/edit/${id}`);
  const host = page.getByTestId("practice-solution-canvas");
  const canvas = host.locator("canvas.lower-canvas");
  await expect(host).toHaveAttribute("data-ready", "true");
  const before = (await canvas.boundingBox())!.width;
  await page.context().clearCookies();
  await page.getByRole("button", { name: "Update practice task" }).click();
  const box = page.locator("section").filter({ hasText: "Session timed out" });
  await expect(box).toBeVisible();
  await page.setViewportSize({ width: 900, height: 700 });
  // The resize reaches the hidden page before it is shown again.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await box.getByPlaceholder("Your Email").fill(account.email);
  await box.getByPlaceholder("Your Password").fill(account.password);
  await box.getByRole("button", { name: "Log in" }).click();

  await expect(host).toBeVisible();
  const fits = async () => Math.abs((await canvas.boundingBox())!.width - (await host.evaluate((el) => el.clientWidth)));
  await expect.poll(fits).toBeLessThanOrEqual(1);
  const narrow = (await canvas.boundingBox())!.width;
  expect(narrow).toBeGreaterThan(0);
  expect(narrow).toBeLessThan(before);
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBeCloseTo(before, 0);

  // Moving icon B stores all positions again.
  await canvas.scrollIntoViewIfNeeded();
  const shown = (await canvas.boundingBox())!;
  const at = ownLayout(shown.width, shown.height, 2, { x: shown.x, y: shown.y }, SIGNED_FLAGS);
  await place(page, at.icon(1), at.area({ x: 0.5, y: 0.25 }));
  await page.getByRole("button", { name: "Update practice task" }).click();
  await expect(page.getByText("Practice task updated successfully.")).toBeVisible();
  const { task } = (await (await page.request.get(`${API}/api/practice-tasks/${id}`)).json()) as PracticeTaskEntry;
  expect(task.solution).toEqual([["A", "Y", 2]]);
  expect(task.positions.A!.x).toBeCloseTo(0.2, 1);
  expect(task.positions.A!.y).toBeCloseTo(0.6, 1);
  expect(task.positions.B!.x).toBeCloseTo(0.5, 1);
});
