import { arrowButtonsAbove, arrowSettings, canvasSettings, rightPanelLayout, type XY } from "@mtool/mapping";
import { expect, test, type Page } from "@playwright/test";
import { click, connect, createStudy, exportRows, layout, pixelBox, place, spyOnMedia, studySettings, submit, waitForCanvas } from "./canvas";
import { apiAccount, PARTICIPANT } from "./helpers";

// A fake clock lets `click` skip the 300 ms an icon stays disabled instead of sleeping through it.
test.beforeEach(({ page }) => page.clock.install());

const SIZES = [
  { width: 1920, height: 1080 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
  { width: 800, height: 500 },
  { width: 768, height: 1024 },
];

async function canvasBox(page: Page, step: string) {
  const box = await page.locator(`[data-screen="${step}"] .canvas-container`).boundingBox();
  expect(box).not.toBeNull();
  return box!;
}

async function expectNoScrolling(page: Page) {
  const overflow = await page.evaluate(() => {
    const e = document.documentElement;
    return { x: e.scrollWidth - e.clientWidth, y: e.scrollHeight - e.clientHeight };
  });
  expect(overflow).toEqual({ x: 0, y: 0 });
}

/** Expects the canvas to fill the window, with the side panels at the left and right edge from top to bottom. */
async function expectFillsWindow(page: Page, step: string, size: { width: number; height: number }) {
  await expect(async () => {
    expect(await canvasBox(page, step)).toEqual({ x: 0, y: 0, ...size });
    const cs = canvasSettings(size.width, size.height);
    const points = [
      { x: 2, y: 2 },
      { x: 2, y: size.height - 2 },
      { x: cs.leftSideWidth - 2, y: size.height / 2 },
      { x: size.width - 2, y: 2 },
      { x: size.width - 2, y: size.height - 2 },
      { x: size.width - cs.rightSideWidth + 3, y: size.height - 2 },
    ];
    const colors = await page.locator(`[data-screen="${step}"] canvas.lower-canvas`).evaluate((el: HTMLCanvasElement, ps: XY[]) => {
      const r = el.width / el.clientWidth;
      const ctx = el.getContext("2d")!;
      return ps.map((p) => Array.from(ctx.getImageData(Math.round(p.x * r), Math.round(p.y * r), 1, 1).data).join(","));
    }, points);
    expect(colors).toEqual(points.map(() => "234,234,234,255"));
  }).toPass();
}

/** Expects a square of `size` around each point to lie within the canvas of `width` by `height`. */
function expectInside(points: XY[], size: number, width: number, height: number) {
  for (const p of points) {
    expect(p.x - size / 2).toBeGreaterThanOrEqual(0);
    expect(p.x + size / 2).toBeLessThanOrEqual(width);
    expect(p.y - size / 2).toBeGreaterThanOrEqual(0);
    expect(p.y + size / 2).toBeLessThanOrEqual(height);
  }
}

async function openCanvas(page: Page, practice: boolean, s = studySettings({ consentText: "" })) {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const id = await createStudy(page.request, { ...s, practice: { ...s.practice, activated: practice } });
  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  return id;
}

for (const size of SIZES) {
  for (const step of ["practiceMapping", "mapping1"] as const) {
    test(`${step} fits a ${size.width} by ${size.height} window and follows it`, async ({ page }) => {
      await page.setViewportSize(size);
      await openCanvas(page, step === "practiceMapping");
      await waitForCanvas(page, step);

      const p = layout(page, step, step === "practiceMapping" ? 5 : 3);
      const icons = Array.from({ length: step === "practiceMapping" ? 5 : 3 }, (_, i) => p.icon(i));
      expectInside([...icons, p.fixed], p.iconSize, size.width, size.height);
      expectInside([p.next, p.previous, p.bin, p.question, p.replay, ...p.arrowWeights.map(p.arrow)], 0, size.width, size.height);
      await expectFillsWindow(page, step, size);
      await expectNoScrolling(page);

      const smaller = { width: Math.round(size.width * 0.6), height: Math.round(size.height * 0.8) };
      await page.setViewportSize(smaller);
      await expectFillsWindow(page, step, smaller);
      await expectNoScrolling(page);

      await page.setViewportSize(size);
      await expectFillsWindow(page, step, size);
    });
  }
}

test("after resizing the window the Practice task and a Mapping screen work in the new layout", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const id = await openCanvas(page, true);
  await waitForCanvas(page, "practiceMapping");

  const small = { width: 700, height: 600 };
  await page.setViewportSize(small);
  await expectFillsWindow(page, "practiceMapping", small);
  const p = layout(page, "practiceMapping", 5);
  const at = (fx: number, fy: number) => ({ x: small.width * fx, y: small.height * fy });

  const work = at(0.33, 0.62);
  const money = at(0.5, 0.62);
  const food = at(0.6, 0.45);
  const sleep = at(0.55, 0.85);
  await place(page, p.icon(0), work);
  await place(page, p.icon(1), food);
  await place(page, p.icon(2), money);
  await place(page, p.icon(3), sleep);
  await connect(page, p.arrow(3), food, p.fixed);
  await connect(page, p.arrow(2), work, money);
  await connect(page, p.arrow(2), money, p.fixed);
  await connect(page, p.arrow(1), sleep, p.fixed);
  await click(page, p.next);

  await expect(page.locator('[data-screen="video"]')).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const m = layout(page, "mapping1", 3);
  const a = { x: 300, y: 200 };
  await place(page, m.icon(0), a);

  const big = { width: 1280, height: 720 };
  await page.setViewportSize(big);
  await expectFillsWindow(page, "mapping1", big);
  const before = canvasSettings(small.width, small.height);
  const after = canvasSettings(big.width, big.height);
  const moved = { x: after.leftSideWidth + ((a.x - before.leftSideWidth) * after.availableWidth) / before.availableWidth, y: (a.y * big.height) / small.height };
  const n = layout(page, "mapping1", 3);
  await connect(page, n.arrow(-2), moved, n.fixed);
  await click(page, n.next);
  await submit(page);

  const rows = await exportRows(page.request, id, (r) => expect(r.filter((x) => x.includes(",mapping1,"))).toHaveLength(1));
  expect(rows.filter((r) => r.includes(",mapping1,")).map((r) => r.split(",").slice(6, 9).join(","))).toEqual(["A,Y,-2"]);
});

for (const size of [SIZES[1]!, SIZES[4]!]) {
  test(`the selection box of an arrow button stays in the right panel at ${size.width} by ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openCanvas(page, false);
    await waitForCanvas(page, "mapping1");
    const p = layout(page, "mapping1", 3);
    const cs = canvasSettings(size.width, size.height);
    await click(page, p.arrow(3));
    const inPanel = { x: cs.w - cs.rightSideWidth + 3, y: p.arrow(3).y };
    const outside = { x: cs.w - cs.rightSideWidth - 4, y: p.arrow(3).y };
    await expect(async () => {
      const [a, b] = await page.locator('[data-screen="mapping1"] canvas.lower-canvas').evaluate((el: HTMLCanvasElement, ps: XY[]) => {
        const r = el.width / el.clientWidth;
        return ps.map((q) => Array.from(el.getContext("2d")!.getImageData(Math.round(q.x * r), Math.round(q.y * r), 1, 1).data).join(","));
      }, [inPanel, outside]);
      expect(a).toBe("135,206,250,255");
      expect(b).not.toBe("135,206,250,255");
    }).toPass();
  });
}

/** Bounding box of the dark pixels in the right panel between `top` and `bottom`. */
async function darkBox(page: Page, step: string, top: number, bottom: number) {
  const { width } = page.viewportSize()!;
  return pixelBox(page, step, { left: width - canvasSettings(width, 1).rightSideWidth + 3, top, right: width, bottom }, "dark");
}

// The client's sizing reference is a screenshot of the Heidelberg version in a 1920 by 1080 browser window, so a 1918 by 944 viewport.
// Measured there: icons about 106 px, arrow buttons 118 by 47 px, 262 px apart.
test("at the size of the sizing reference the icons and arrow buttons match it, with the arrow buttons closer together", async ({ page }) => {
  const size = { width: 1918, height: 944 };
  await page.setViewportSize(size);
  await openCanvas(page, false, studySettings({ consentText: "", negativeArrows: false }, 16));
  await waitForCanvas(page, "mapping1");
  const flags = { usePositiveArrows: true, useNegativeArrows: false, useDoubleHeadedArrows: false, useWeightedArrows: true };
  const p = layout(page, "mapping1", 16, flags);

  expect(p.iconSize).toBeGreaterThan(106 * 0.9);
  expect(p.iconSize).toBeLessThan(106 * 1.1);
  const ys = p.arrowWeights.map((w) => p.arrow(w).y);
  await expect(async () => {
    for (const y of ys) {
      const box = await darkBox(page, "mapping1", y - 40, y + 40);
      expect(box!.width).toBeGreaterThan(118 * 0.9);
      expect(box!.width).toBeLessThan(118 * 1.1);
      expect(box!.height).toBeGreaterThan(47 * 0.9);
      expect(box!.height).toBeLessThan(47 * 1.1);
    }
  }).toPass();
  for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeLessThan(262);
});

test("at 1024 by 768 all seven arrow buttons fit in the right panel with room left for another button", async ({ page }) => {
  const size = { width: 1024, height: 768 };
  await page.setViewportSize(size);
  await openCanvas(page, false, studySettings({ consentText: "", doubleHeadedArrows: true }));
  await waitForCanvas(page, "mapping1");
  const flags = { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: true, useWeightedArrows: true };
  const p = layout(page, "mapping1", 3, flags);
  const cs = canvasSettings(size.width, size.height);
  expect(p.arrowWeights).toHaveLength(7);

  // The buttons are centred in their section (#400), so the room left is split above and below them.
  const panel = rightPanelLayout(cs);
  const as = arrowSettings(cs, "mapping1", flags);
  const highest = p.arrow(p.arrowWeights[0]!).y;
  const lowest = p.arrow(p.arrowWeights.at(-1)!).y;
  const free = { top: lowest + cs.h / 40, bottom: panel.arrowsBottom };
  expect(free.bottom - free.top + (highest - arrowButtonsAbove(as.used, as.lineWidth, as.headSize) - panel.arrowsTop)).toBeGreaterThanOrEqual(cs.buttonSize);
  await expect(async () => {
    expect(await darkBox(page, "mapping1", lowest - 20, lowest + 20)).not.toBeNull();
    expect(await darkBox(page, "mapping1", free.top, free.bottom)).toBeNull();
  }).toPass();
  await expectNoScrolling(page);
});
