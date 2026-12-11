import { rightPanelLayout, ZOOM_STEP, type XY } from "@mtool/mapping";
import type { PlaceIcons } from "@mtool/schemas";
import { devices, expect, test, type Page } from "@playwright/test";
import { at, click, connect, createStudy, drag, exportRows, layout, pixelBox, place, practiceSpots, solvePractice as solve, studySettings, waitForCanvas } from "./canvas";
import { apiAccount, PARTICIPANT } from "./helpers";

test.use({ viewport: { width: 1280, height: 720 } });
// A fake clock lets `click` skip the 300 ms an icon stays disabled instead of sleeping through it.
test.beforeEach(({ page }) => page.clock.install());

const arrows = (rows: string[]) => rows.filter((r) => r.includes(",mapping1,")).map((r) => r.split(",").slice(6, 9).join(","));

const around = (p: XY, half: number) => ({ left: p.x - half, top: p.y - half, right: p.x + half, bottom: p.y + half });

/** Puts an icon from the left panel on the canvas the way the study chose (#28). */
const put = (way: PlaceIcons) => (way === "drag" ? drag : place);
const otherWay = (way: PlaceIcons): PlaceIcons => (way === "drag" ? "click" : "drag");

async function openMapping(page: Page, practice: boolean, touch: boolean, placeIcons: PlaceIcons = "drag") {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ placeIcons, practice: { ...studySettings().practice, activated: practice } }, 3));
  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  const press = (name: string) => (touch ? page.getByRole("button", { name }).tap() : page.getByRole("button", { name }).click());
  await press("Start");
  await press("Next");
  await waitForCanvas(page, practice ? "practiceMapping" : "mapping1");
  return id;
}

/** Whether anything is drawn in the drawing area within an icon's size of `p`. */
const drawnAt = async (page: Page, step: string, p: XY, iconSize: number) => (await pixelBox(page, step, around(p, iconSize / 2), "notWhite")) !== null;

/**
 * Solves the Practice task, placing its icons the way the study chose and dragging the practice target to another
 * place. First tries the other way with one icon, which leaves it in the left panel.
 */
async function solvePractice(page: Page, touch: boolean, way: PlaceIcons) {
  const p = layout(page, "practiceMapping", 5);
  const { work } = practiceSpots(page);
  await put(otherWay(way))(page, p.icon(0), work, touch);
  expect(await drawnAt(page, "practiceMapping", work, p.iconSize)).toBe(false);
  // An empty spot of the left panel drops the selection that a click on the icon may have made.
  await click(page, { x: p.cs.leftSideWidth / 2, y: p.cs.h - 5 }, touch);
  await solve(page, touch, put(way));
}

/**
 * Tries the other way of placing an icon, which leaves it in the left panel, then places the icons the chosen way,
 * moves one by dragging and draws three arrows by clicking. Returns the exported arrows.
 */
async function drawModel(page: Page, way: PlaceIcons, touch = false) {
  const id = await openMapping(page, false, touch, way);
  const l = layout(page, "mapping1", 3);
  const a = at(page, 0.4, 0.35);
  const b = at(page, 0.4, 0.75);
  const c = at(page, 0.6, 0.3);
  const moved = at(page, 0.5, 0.55);

  await put(otherWay(way))(page, l.icon(0), a, touch);
  expect(await drawnAt(page, "mapping1", a, l.iconSize)).toBe(false);
  // Still in its slot, so an arrow can't start from there.
  await connect(page, l.arrow(2), l.icon(0), l.fixed, touch);
  await click(page, l.arrow(2), touch);
  await click(page, { x: l.cs.leftSideWidth / 2, y: l.cs.h - 5 }, touch);

  await put(way)(page, l.icon(0), a, touch);
  await put(way)(page, l.icon(1), b, touch);
  await put(way)(page, l.icon(2), c, touch);
  expect(await drawnAt(page, "mapping1", a, l.iconSize)).toBe(true);
  // Icons on the canvas move by dragging in both ways.
  await drag(page, a, moved, touch);
  expect(await drawnAt(page, "mapping1", a, l.iconSize)).toBe(false);

  await connect(page, l.arrow(2), moved, l.fixed, touch);
  await connect(page, l.arrow(-1), b, moved, touch);
  await connect(page, l.arrow(1), c, l.fixed, touch);
  return exportRows(page.request, id, (r) => expect(arrows(r)).toHaveLength(3));
}

/**
 * Places an icon, then checks that a click on an empty spot cancels its selection, also as the start of an arrow, and
 * moves nothing, that a second click soon after the first drops its highlight, and that the same press arriving twice
 * within 300 ms selects once (#264).
 */
async function cancelSelection(page: Page, practice: boolean, touch: boolean, way: PlaceIcons) {
  await openMapping(page, practice, touch, way);
  const step = practice ? "practiceMapping" : "mapping1";
  const l = layout(page, step, practice ? 5 : 3);
  const a = at(page, 0.33, 0.62);
  const empty = at(page, 0.5, 0.85);
  await put(way)(page, l.icon(0), a, touch);
  const color = (p: XY) =>
    page.locator(`[data-screen="${step}"] canvas.lower-canvas`).evaluate((el: HTMLCanvasElement, q: XY) => {
      const r = el.width / el.clientWidth;
      return Array.from(el.getContext("2d")!.getImageData(Math.round(q.x * r), Math.round(q.y * r), 1, 1).data).join(",");
    }, p);
  const highlighted = async () => (await color({ x: a.x, y: a.y - l.iconSize / 2 - l.fs.highlightMargin / 4 })) === "135,206,250,255";
  const stayed = async () => {
    expect(await drawnAt(page, step, a, l.iconSize)).toBe(true);
    expect(await drawnAt(page, step, empty, l.iconSize)).toBe(false);
  };

  await click(page, a, touch);
  expect(await highlighted()).toBe(true);
  await click(page, empty, touch);
  expect(await highlighted()).toBe(false);
  await stayed();

  await click(page, l.arrow(2), touch);
  await click(page, a, touch);
  expect(await highlighted()).toBe(true);
  await click(page, empty, touch);
  expect(await highlighted()).toBe(false);
  await stayed();
  await click(page, l.arrow(2), touch);

  const press = () => (touch ? page.touchscreen.tap(a.x, a.y) : page.mouse.click(a.x, a.y));
  await press();
  await page.clock.runFor(400);
  expect(await highlighted()).toBe(true);
  await press();
  await page.clock.fastForward(1100);
  expect(await highlighted()).toBe(false);
  // The same press arriving twice within 300 ms, such as a tap and the mouse click a browser may send after it, selects once.
  await press();
  await page.clock.runFor(100);
  await press();
  if (touch) await page.mouse.click(a.x, a.y);
  await page.clock.fastForward(1100);
  expect(await highlighted()).toBe(true);
  await click(page, empty, touch);
  expect(await highlighted()).toBe(false);
  // Dragging still moves it.
  await drag(page, a, empty, touch);
  expect(await drawnAt(page, step, a, l.iconSize)).toBe(false);
  expect(await drawnAt(page, step, empty, l.iconSize)).toBe(true);
}

test("icons are dragged from the left panel onto the canvas, and placed icons are dragged elsewhere (#15)", async ({ page }) => {
  const id = await openMapping(page, false, false);
  const l = layout(page, "mapping1", 3);
  const a = { x: 500, y: 250 };
  const b = { x: 500, y: 550 };
  const c = { x: 750, y: 200 };
  const moved = { x: 650, y: 400 };

  await drag(page, l.icon(0), a);
  await drag(page, l.icon(1), b);
  // Released over the left panel, the icon goes back there: an arrow can't start from it.
  await drag(page, l.icon(2), { x: 20, y: 600 });
  await connect(page, l.arrow(2), l.icon(2), l.fixed);
  // The arrow was started at the fixed icon; clicking its button again cancels it.
  await click(page, l.arrow(2));
  await drag(page, l.icon(2), c);
  await drag(page, a, moved);

  await connect(page, l.arrow(2), moved, l.fixed);
  await connect(page, l.arrow(-1), b, moved);
  await connect(page, l.arrow(1), c, l.fixed);

  const rows = await exportRows(page.request, id, (r) => expect(arrows(r)).toHaveLength(3));
  expect(arrows(rows)).toEqual(["A,Y,2", "B,A,-1", "C,Y,1"]);
});

for (const way of ["drag", "click"] as const) {
  test(`with ${way === "drag" ? "dragging" : "clicking"} chosen only that way places icons, placed icons move by dragging, and the export is the same (#28)`, async ({ page }) => {
    const rows = await drawModel(page, way);
    expect(rows[0]).toBe("User_ID,Total_Start,Total_Duration,Type,Start mapping screen,Duration mapping screen,From,To,Weight,Completed,Finished_At");
    expect(arrows(rows)).toEqual(["A,Y,2", "B,A,-1", "C,Y,1"]);
  });

  test(`the Practice task with ${way === "drag" ? "dragging" : "clicking"} chosen is solved only that way (#28)`, async ({ page }) => {
    await openMapping(page, true, false, way);
    await solvePractice(page, false, way);
  });
}

for (const way of ["drag", "click"] as const) {
  test(`an icon ${way === "drag" ? "dropped" : "placed"} on the border of the left panel goes completely onto the canvas (#265)`, async ({ page }) => {
    await openMapping(page, false, false, way);
    const l = layout(page, "mapping1", 3);
    const y = l.cs.h / 2;
    const clear = l.cs.leftSideWidth + l.cs.borderWidth + l.iconSize / 2;
    const middle = { x: 500, y };
    const drawnBetweenPanels = () => pixelBox(page, "mapping1", { left: l.cs.leftSideWidth + 4, top: y - l.iconSize, right: l.fixed.x - l.iconSize, bottom: y + l.iconSize }, "notWhite");

    await put(way)(page, l.icon(0), { x: l.cs.leftSideWidth + 5, y });
    const onBorder = await drawnBetweenPanels();
    await drag(page, { x: clear, y }, middle);
    const inMiddle = await drawnBetweenPanels();
    expect(onBorder).not.toBeNull();
    expect(inMiddle).not.toBeNull();
    // Its right edge is where it is for the same icon in the middle, relative to the centre: the icon was moved clear of the border.
    expect(Math.abs(onBorder!.right - clear - (inMiddle!.right - middle.x))).toBeLessThan(2);
  });
}

for (const way of ["drag", "click"] as const) {
  test(`zoomed in, an icon ${way === "drag" ? "dropped" : "placed"} on the border of the left panel goes completely onto the canvas (#265)`, async ({ page }) => {
    await openMapping(page, false, false, way);
    const l = layout(page, "mapping1", 3);
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    const size = l.iconSize * ZOOM_STEP;
    const y = l.cs.h / 2;
    const clear = l.cs.leftSideWidth + l.cs.borderWidth + size / 2;
    const middle = { x: 500, y };
    const drawnNear = (x: number) => pixelBox(page, "mapping1", { left: Math.max(l.cs.leftSideWidth + 4, x - size), top: y - size, right: x + size, bottom: y + size }, "notWhite");

    await put(way)(page, l.icon(0), { x: l.cs.leftSideWidth + 5, y });
    const onBorder = await drawnNear(clear);
    await drag(page, { x: clear, y }, middle);
    const inMiddle = await drawnNear(middle.x);
    expect(onBorder).not.toBeNull();
    expect(inMiddle).not.toBeNull();
    expect(Math.abs(onBorder!.right - clear - (inMiddle!.right - middle.x))).toBeLessThan(2);
  });
}

for (const way of ["drag", "click"] as const) {
  test(`an icon ${way === "drag" ? "dropped" : "placed"} on the border of the left panel stays where it was released when the place clear of the border is taken (#265)`, async ({ page }) => {
    await openMapping(page, false, false, way);
    const l = layout(page, "mapping1", 3);
    // Above the row of icons in the left panel, which count as taken places too.
    const y = l.cs.h / 2 - 1.5 * l.iconSize;
    const released = { x: l.cs.leftSideWidth + 5, y };
    // Far enough from the released point, too close to the place clear of the border.
    await put(way)(page, l.icon(1), { x: released.x + 0.8 * l.iconSize, y: y + 0.7 * l.iconSize });

    await put(way)(page, l.icon(0), released);
    const drawn = await pixelBox(page, "mapping1", { left: l.cs.leftSideWidth + 4, top: y - l.iconSize / 2, right: released.x + l.iconSize / 2, bottom: y }, "notWhite");
    expect(drawn).not.toBeNull();
  });
}

test("arrows are drawn by clicking: the start is highlighted, the end draws the arrow, and an empty spot or the start again cancels (#28)", async ({ page }) => {
  const id = await openMapping(page, false, false);
  const l = layout(page, "mapping1", 3);
  const a = { x: 500, y: 250 };
  const b = { x: 500, y: 550 };
  const empty = { x: 800, y: 600 };
  await drag(page, l.icon(0), a);
  await drag(page, l.icon(1), b);
  const half = l.iconSize / 2 + l.fs.highlightMargin;
  const width = async () => (await pixelBox(page, "mapping1", around(a, half), "notWhite"))!.width;
  const plain = await width();
  const highlighted = async () => (await width()) > plain + l.fs.highlightMargin / 2;

  await click(page, l.arrow(2));
  expect(await highlighted()).toBe(false);
  await click(page, a);
  expect(await highlighted()).toBe(true);
  await click(page, empty);
  expect(await highlighted()).toBe(false);
  await click(page, a);
  expect(await highlighted()).toBe(true);
  await click(page, a);
  expect(await highlighted()).toBe(false);
  // Dragging from one icon to another moves nothing and draws no arrow.
  await drag(page, a, b);
  expect(await highlighted()).toBe(true);
  await click(page, b);

  const rows = await exportRows(page.request, id, (r) => expect(arrows(r)).toHaveLength(1));
  expect(arrows(rows)).toEqual(["A,B,2"]);
});

for (const way of ["drag", "click"] as const) {
  for (const practice of [false, true]) {
    test(`with ${way === "drag" ? "dragging" : "clicking"} chosen a click on an empty spot of ${practice ? "the Practice task" : "a Mapping screen"} cancels the selected icon at once and moves nothing (#264)`, async ({ page }) => {
      await cancelSelection(page, practice, false, way);
    });
  }
}

test("a highlight stays in its own place: a selected arrow button doesn't cover the bin, nor a selected icon in the left panel the icons next to it", async ({ page }) => {
  await openMapping(page, false, false, "click");
  // With 3 icons the line height of the left panel is large, and so was the margin of a highlight.
  const l = layout(page, "mapping1", 3);
  const { cs } = l;
  const HIGHLIGHT = "135,206,250,255";
  const color = (p: XY) =>
    page.locator('[data-screen="mapping1"] canvas.lower-canvas').evaluate((el: HTMLCanvasElement, q: XY) => {
      const r = el.width / el.clientWidth;
      return Array.from(el.getContext("2d")!.getImageData(Math.round(q.x * r), Math.round(q.y * r), 1, 1).data).join(",");
    }, p);

  await click(page, l.arrow(2));
  // Left of the drawn arrow, still in the button's clickable area.
  const x = cs.w - cs.rightSideWidth / 2 - 0.315 * cs.rightSideWidth;
  await expect.poll(() => color({ x, y: l.arrow(2).y })).toBe(HIGHLIGHT);
  expect(await color({ x, y: rightPanelLayout(cs).arrowsTop - 2 })).not.toBe(HIGHLIGHT);
  await click(page, l.arrow(2));

  // The selected bin is highlighted up to its own corner, not the sound button next to it, question above it or the border below it.
  const panel = rightPanelLayout(cs);
  await click(page, l.bin);
  await expect.poll(() => color({ x: panel.bin.x - panel.iconSize / 2 + 2, y: panel.bin.y - panel.iconSize / 2 + 2 })).toBe(HIGHLIGHT);
  expect(await color({ x: panel.sound.x + panel.iconSize / 2 - 2, y: panel.sound.y })).not.toBe(HIGHLIGHT);
  expect(await color({ x: panel.bin.x, y: panel.question.y + panel.iconSize / 2 - 1 })).not.toBe(HIGHLIGHT);
  expect(await color({ x: panel.bin.x, y: panel.divider.top })).not.toBe(HIGHLIGHT);
  await click(page, l.bin);

  await click(page, l.icon(0));
  const column = cs.leftSideWidth / 3;
  const above = l.icon(0).y - l.iconSize / 2 - l.fs.highlightMargin / 4;
  await expect.poll(() => color({ x: l.icon(0).x, y: above })).toBe(HIGHLIGHT);
  expect(await color({ x: column + 3, y: above })).not.toBe(HIGHLIGHT);
});

test("while an icon is dragged only that icon moves with the pointer, and the page starts no native drag (#28)", async ({ page }) => {
  await openMapping(page, false, false);
  const l = layout(page, "mapping1", 3);
  await page.evaluate(() => document.addEventListener("dragstart", () => ((window as unknown as { __dragged: boolean }).__dragged = true)));
  const to = { x: 500, y: 300 };
  await page.mouse.move(l.icon(0).x, l.icon(0).y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.clock.runFor(100);

  const half = l.iconSize / 2 + 2;
  expect(await pixelBox(page, "mapping1", around(l.icon(0), half), "ink")).toBeNull();
  for (const i of [1, 2]) expect(await pixelBox(page, "mapping1", around(l.icon(i), half), "ink")).not.toBeNull();
  // Everything drawn in the drawing area left of the fixed icon is the dragged icon at the pointer.
  const drawn = await pixelBox(page, "mapping1", { left: l.cs.leftSideWidth + 2, top: 0, right: l.fixed.x - l.iconSize, bottom: l.cs.h }, "notWhite");
  expect(drawn).not.toBeNull();
  expect(drawn!.width).toBeLessThanOrEqual(l.iconSize + 2);
  expect(drawn!.height).toBeLessThanOrEqual(l.iconSize + 2);
  // The image of the icon has white edges, so its painted part need not be centred exactly.
  expect(Math.abs(drawn!.left + drawn!.width / 2 - to.x)).toBeLessThan(l.iconSize / 4);
  expect(Math.abs(drawn!.top + drawn!.height / 2 - to.y)).toBeLessThan(l.iconSize / 4);
  expect(await page.evaluate(() => !!(window as unknown as { __dragged?: boolean }).__dragged)).toBe(false);
  await page.mouse.up();
});

test.describe("by touch on an Android tablet", () => {
  // The device without `defaultBrowserType`, which can't be set per group. Skipped here, before a page
  // is created, because Firefox refuses `isMobile` when it creates the context.
  test.skip(({ browserName }) => browserName !== "chromium", "touch drag goes through the Chrome DevTools Protocol");
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["Galaxy Tab S4 landscape"];
  test.use({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch });

  for (const way of ["drag", "click"] as const) {
    test(`with ${way === "drag" ? "dragging" : "tapping"} chosen only that way places icons by touch, and placed icons move by dragging (#15, #28)`, async ({ page }) => {
      const rows = await drawModel(page, way, true);
      expect(arrows(rows)).toEqual(["A,Y,2", "B,A,-1", "C,Y,1"]);
    });

    test(`the Practice task with ${way === "drag" ? "dragging" : "tapping"} chosen is solved by touch (#15, #28)`, async ({ page }) => {
      await openMapping(page, true, true, way);
      await solvePractice(page, true, way);
    });

    for (const practice of [false, true]) {
      test(`with ${way === "drag" ? "dragging" : "tapping"} chosen a tap on an empty spot of ${practice ? "the Practice task" : "a Mapping screen"} cancels the selected icon at once and moves nothing (#264)`, async ({ page }) => {
        await cancelSelection(page, practice, true, way);
      });
    }
  }
});
