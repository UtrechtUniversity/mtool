import { arrowSettings, canvasSettings, factorSettings, type FixedPosition, type XY } from "@mtool/mapping";
import { fixedIconPosition, type StudySettings } from "@mtool/schemas";
import { expect, test, type Page } from "@playwright/test";
import { copyFileSync } from "node:fs";
import { click, connect, createStudy, exportRows, layout, pixelBox, place, solidPng, spyOnMedia, studySettings, submit, uploadMedia, waitForCanvas, type Rect } from "./canvas";
import { apiAccount, PARTICIPANT } from "./helpers";

const SIZES = [
  { width: 1920, height: 1080 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
];

const around = (p: XY, half: number): Rect => ({ left: p.x - half, top: p.y - half, right: p.x + half, bottom: p.y + half });
const centre = (b: { left: number; top: number; width: number; height: number }) => ({ x: b.left + b.width / 2, y: b.top + b.height / 2 });
const mappingRows = (rows: string[]) => rows.filter((r) => r.includes(",mapping1,")).map((r) => r.split(",").slice(6, 9).join(","));

/** Uploads red test images (square unless given) and returns a study whose icons, and fixed icon, use them. */
async function redStudy(page: Page, nIcons: number, options: { sizes?: [number, number][]; fixed?: FixedPosition; negativeArrows?: boolean } = {}) {
  await apiAccount(page.request);
  const sizes = options.sizes ?? [[200, 200]];
  const uploaded = new Map<string, string>();
  for (const [w, h] of sizes) {
    const name = `red ${w}x${h}`;
    if (!uploaded.has(name)) uploaded.set(name, (await uploadMedia(page.request, name, "image", solidPng(w, h))).link);
  }
  const links = sizes.map(([w, h]) => uploaded.get(`red ${w}x${h}`)!);
  const s: StudySettings = studySettings({ consentText: "", negativeArrows: options.negativeArrows ?? true }, nIcons);
  s.practice = { ...s.practice, activated: false };
  s.mapping1!.icons = s.mapping1!.icons.map((icon, i) => ({ ...icon, image: { link: links[i % links.length]! } }));
  // An image of its own: Study creation refuses the fixed icon's image as an icon (#272).
  const red = solidPng(...sizes[0]!);
  const copy = red.replace(/\.png$/, "-fixed.png");
  copyFileSync(red, copy);
  const fixed = (await uploadMedia(page.request, "red fixed", "image", copy)).link;
  s.mapping1!.fixedIcon = { image: { link: fixed }, position: options.fixed ?? "right-center", movable: false };
  return s;
}

async function open(page: Page, s: StudySettings, step: "practiceMapping" | "mapping1" = "mapping1") {
  await spyOnMedia(page);
  if (step === "practiceMapping") s.practice = { ...s.practice, activated: true };
  const id = await createStudy(page.request, s);
  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, step);
  return id;
}

async function redBox(page: Page, p: XY, half: number) {
  let box: Awaited<ReturnType<typeof pixelBox>> = null;
  await expect(async () => {
    box = await pixelBox(page, "mapping1", around(p, half), "red");
    expect(box).not.toBeNull();
  }).toPass();
  return box!;
}

async function expectNoScrolling(page: Page) {
  const overflow = await page.evaluate(() => {
    const e = document.documentElement;
    return { x: e.scrollWidth - e.clientWidth, y: e.scrollHeight - e.clientHeight };
  });
  expect(overflow).toEqual({ x: 0, y: 0 });
}

// The sizing reference is a 1920 by 1080 browser window, so a 1918 by 944 viewport; its icons are about 106 px.
test("at the size of the sizing reference the icons in the left panel and on the canvas are within 10% of it", async ({ page }) => {
  await page.setViewportSize({ width: 1918, height: 944 });
  const s = await redStudy(page, 16, { negativeArrows: false });
  await open(page, s);
  const l = layout(page, "mapping1", 16, { usePositiveArrows: true, useNegativeArrows: false, useDoubleHeadedArrows: false, useWeightedArrows: true });

  const onCanvas = { x: 900, y: 300 };
  await place(page, l.icon(1), onCanvas);
  for (const p of [l.icon(0), l.icon(15), l.fixed, onCanvas]) {
    const box = await redBox(page, p, 0.6 * l.iconSize);
    for (const side of [box.width, box.height]) {
      expect(side).toBeGreaterThan(106 * 0.9);
      expect(side).toBeLessThan(106 * 1.1);
    }
  }
});

test("icons have the same size in the left panel and on the canvas whatever the dimensions of their image", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  // Neighbouring icons in the left panel touch, so the tall images keep the wide one apart from the square one.
  const s = await redStudy(page, 4, { sizes: [[100, 400], [400, 100], [100, 400], [200, 200]] });
  await open(page, s);
  const l = layout(page, "mapping1", 4);
  const spots = [
    { x: 500, y: 200 },
    { x: 750, y: 200 },
    { x: 500, y: 500 },
    { x: 750, y: 500 },
  ];
  for (let i = 0; i < 4; i++) {
    const box = await redBox(page, l.icon(i), 0.6 * l.iconSize);
    expect(Math.max(box.width, box.height)).toBeCloseTo(l.iconSize, -0.5);
    await place(page, l.icon(i), spots[i]!);
    const placed = await redBox(page, spots[i]!, 0.6 * l.iconSize);
    expect(Math.max(placed.width, placed.height)).toBeCloseTo(l.iconSize, -0.5);
  }
});

test("at 1024 by 768 an arrow between two neighbouring icons is at least 40 px long", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const s = await redStudy(page, 3);
  const id = await open(page, s);
  const l = layout(page, "mapping1", 3);
  // Neighbouring: one icon width between them.
  const a = { x: 450, y: 300 };
  const b = { x: a.x + 2 * l.iconSize, y: a.y };
  await place(page, l.icon(0), a);
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(3), a, b);

  await expect(async () => {
    // Only the shaft row, not the "+++" above it.
    const arrow = await pixelBox(page, "mapping1", { left: a.x - l.iconSize, top: a.y - 2, right: b.x + l.iconSize, bottom: a.y + 2 }, "dark");
    expect(arrow!.width).toBeGreaterThanOrEqual(40);
  }).toPass();
  await click(page, l.next);
  await submit(page);
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(1));
  expect(mappingRows(rows)).toEqual(["A,B,3"]);
});

test("an arrow starts and ends at the edge of the icons it connects", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const s = await redStudy(page, 3);
  await open(page, s);
  const l = layout(page, "mapping1", 3);
  const margin = arrowSettings(canvasSettings(1280, 720), "mapping1", { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: false, useWeightedArrows: true }).margin;
  const a = { x: 450, y: 300 };
  const b = { x: 850, y: 300 };
  await place(page, l.icon(0), a);
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(3), a, b);

  await expect(async () => {
    const arrow = await pixelBox(page, "mapping1", { left: a.x, top: a.y - 2, right: b.x, bottom: a.y + 2 }, "dark");
    expect(Math.abs(arrow!.left - (a.x + l.iconSize / 2))).toBeLessThanOrEqual(margin + 2);
    expect(Math.abs(b.x - l.iconSize / 2 - arrow!.right)).toBeLessThanOrEqual(margin + 2);
  }).toPass();
});

for (const [name, offset] of [
  ["a diagonal arrow", (iconSize: number) => ({ x: 2 * iconSize, y: 2 * iconSize })],
  ["an arrow between close icons", (iconSize: number, as: { margin: number; minLength: number }) => ({ x: iconSize + as.minLength + as.margin, y: 0 })],
] as const) {
  test(`${name} stops at the edge of the icon it points to`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const s = await redStudy(page, 3);
    await open(page, s);
    const l = layout(page, "mapping1", 3);
    const as = arrowSettings(canvasSettings(1280, 720), "mapping1", { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: false, useWeightedArrows: true });
    const a = { x: 450, y: 250 };
    const d = offset(l.iconSize, as);
    const b = { x: a.x + d.x, y: a.y + d.y };
    await place(page, l.icon(0), a);
    await place(page, l.icon(1), b);
    await connect(page, l.arrow(3), a, b);

    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    await expect(async () => expect(await pixelBox(page, "mapping1", around(middle, 3), "dark")).not.toBeNull()).toPass();
    // One pixel in from the edge, so anti-aliasing of the arrow tip does not count.
    expect(await pixelBox(page, "mapping1", around(b, l.iconSize / 2 - 1), "dark")).toBeNull();
  });
}

test("icons keep their position relative to the canvas edges between 1024 by 768 and 1920 by 1080", async ({ page }) => {
  const small = { width: 1024, height: 768 };
  const big = { width: 1920, height: 1080 };
  await page.setViewportSize(small);
  const s = await redStudy(page, 3);
  const id = await open(page, s);
  const l = layout(page, "mapping1", 3);
  const at = { x: 500, y: 250 };
  await place(page, l.icon(0), at);

  const relative = (size: typeof small, p: XY) => {
    const cs = canvasSettings(size.width, size.height);
    return { x: (p.x - cs.leftSideWidth) / cs.availableWidth, y: p.y / cs.h };
  };
  const before = relative(small, centre(await redBox(page, at, 0.6 * l.iconSize)));

  await page.setViewportSize(big);
  const cs = canvasSettings(big.width, big.height);
  const expected = { x: cs.leftSideWidth + before.x * cs.availableWidth, y: before.y * big.height };
  const n = layout(page, "mapping1", 3);
  const box = await redBox(page, expected, 0.6 * n.iconSize);
  const after = relative(big, centre(box));
  expect(after.x).toBeCloseTo(before.x, 2);
  expect(after.y).toBeCloseTo(before.y, 2);
  expect(Math.max(box.width, box.height)).toBeCloseTo(n.iconSize, -0.5);

  await connect(page, n.arrow(2), centre(box), n.fixed);
  await click(page, n.next);
  await submit(page);
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(1));
  expect(mappingRows(rows)).toEqual(["A,red fixed,2"]);
});

for (const step of ["practiceMapping", "mapping1"] as const) {
  test(`adding an icon does not change the size or zoom of the canvas in ${step}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const s = await redStudy(page, 3);
    await open(page, s, step);
    const n = step === "practiceMapping" ? 5 : 3;
    const l = layout(page, step, n);
    const canvas = page.locator(`[data-screen="${step}"] canvas.lower-canvas`);
    const measure = async () => ({
      box: await canvas.boundingBox(),
      pixels: await canvas.evaluate((el: HTMLCanvasElement) => [el.width, el.height]),
      fixed: await pixelBox(page, step, around(l.fixed, 0.6 * l.iconSize), "ink"),
      arrow: await pixelBox(page, step, around(l.arrow(3), 0.5 * l.iconSize), "dark"),
    });
    let before: Awaited<ReturnType<typeof measure>> | null = null;
    await expect(async () => {
      before = await measure();
      expect(before.fixed).not.toBeNull();
      expect(before.arrow).not.toBeNull();
    }).toPass();

    await place(page, l.icon(0), { x: 500, y: 250 });
    await place(page, l.icon(1), { x: 700, y: 450 });
    await expect(async () => expect(await measure()).toEqual(before)).toPass();
  });
}

for (const size of SIZES) {
  for (const position of fixedIconPosition.options) {
    test(`at ${size.width} by ${size.height} the fixed icon on the ${position} is not behind a panel`, async ({ page }) => {
      await page.setViewportSize(size);
      const s = await redStudy(page, 3, { fixed: position });
      await open(page, s);
      const cs = canvasSettings(size.width, size.height);
      const l = layout(page, "mapping1", 3, undefined, position);
      const box = await redBox(page, l.fixed, 0.75 * l.iconSize);
      expect(Math.max(box.width, box.height)).toBeCloseTo(l.iconSize, -0.5);
      expect(box.left).toBeGreaterThanOrEqual(cs.leftSideWidth);
      expect(box.right).toBeLessThanOrEqual(cs.w - cs.rightSideWidth);
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(cs.h);
    });
  }

  test(`at ${size.width} by ${size.height} the target icon of the Practice task is in view and not behind a panel`, async ({ page }) => {
    await page.setViewportSize(size);
    await apiAccount(page.request);
    await open(page, studySettings({ consentText: "" }), "practiceMapping");
    const cs = canvasSettings(size.width, size.height);
    const fs = factorSettings(cs, "practiceMapping", 5);
    const at = { x: fs.xFixedFactor.right, y: fs.yFixedFactor };
    let box: Awaited<ReturnType<typeof pixelBox>> = null;
    await expect(async () => {
      box = await pixelBox(page, "practiceMapping", { left: cs.leftSideWidth + 2, top: at.y - fs.iconSize, right: cs.w - cs.rightSideWidth - 2, bottom: at.y + fs.iconSize }, "ink");
      expect(box).not.toBeNull();
    }).toPass();
    const b = box!;
    expect(Math.max(b.width, b.height)).toBeGreaterThan(0.8 * fs.iconSize);
    expect(b.right).toBeLessThanOrEqual(cs.w - cs.rightSideWidth);
    expect(b.left).toBeGreaterThan(cs.leftSideWidth + cs.availableWidth / 2);
  });
}

test("at 1024 by 768 thirty icons fit in the left panel without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const s = await redStudy(page, 16);
  s.mapping1!.icons = Array.from({ length: 30 }, (_, i) => ({ ...s.mapping1!.icons[i % 16]!, name: `icon ${i}` }));
  await open(page, s);
  const cs = canvasSettings(1024, 768);
  const l = layout(page, "mapping1", 30);
  for (const i of [0, 2, 27, 29]) {
    const box = await redBox(page, l.icon(i), 0.6 * l.iconSize);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(cs.leftSideWidth);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(cs.h);
  }
  await expectNoScrolling(page);
});

for (const size of SIZES) {
  test(`at ${size.width} by ${size.height} a drawn arrow scales with the canvas and runs from edge to edge of its icons`, async ({ page }) => {
    await page.setViewportSize(size);
    // Three arrow buttons, so the arrow has no "+++" label above it.
    const s = await redStudy(page, 3, { negativeArrows: false });
    await open(page, s);
    const flags = { usePositiveArrows: true, useNegativeArrows: false, useDoubleHeadedArrows: false, useWeightedArrows: true };
    const l = layout(page, "mapping1", 3, flags);
    const cs = canvasSettings(size.width, size.height);
    const as = arrowSettings(cs, "mapping1", flags);
    const a = { x: cs.leftSideWidth + 0.3 * cs.availableWidth, y: 0.4 * cs.h };
    const b = { x: cs.leftSideWidth + 0.7 * cs.availableWidth, y: a.y };
    await place(page, l.icon(0), a);
    await place(page, l.icon(1), b);
    await connect(page, l.arrow(3), a, b);

    await expect(async () => {
      const arrow = await pixelBox(page, "mapping1", { left: a.x, top: a.y - as.headSize, right: b.x, bottom: a.y + as.headSize }, "dark");
      // The corners of the head are anti-aliased, so its height counts every pixel that isn't white.
      const head = await pixelBox(page, "mapping1", { left: arrow!.left, top: a.y - as.headSize, right: arrow!.right, bottom: a.y + as.headSize }, "notWhite");
      const mid = (a.x + b.x) / 2;
      const shaft = await pixelBox(page, "mapping1", { left: mid - 2, top: a.y - as.headSize, right: mid + 2, bottom: a.y + as.headSize }, "dark");
      expect(Math.abs(arrow!.left - (a.x + l.iconSize / 2 + as.margin))).toBeLessThanOrEqual(2);
      expect(Math.abs(b.x - l.iconSize / 2 - as.margin - arrow!.right)).toBeLessThanOrEqual(2);
      expect(Math.abs(head!.height - as.headSize)).toBeLessThanOrEqual(2);
      expect(Math.abs(shaft!.height - as.lineWidth[3]!)).toBeLessThanOrEqual(2);
    }).toPass();
    expect(as.headSize).toBeCloseTo(cs.h / 20);
    expect(as.lineWidth[3]).toBeCloseTo(cs.h / 40);
  });
}
