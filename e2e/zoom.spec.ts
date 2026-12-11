import { canvasSettings, clampView, factorSettings, fromView, LARGE_CANVAS, NO_ZOOM, toView, ZOOM_MAX, ZOOM_STEP, zoomAt, zoomButtonPlaces, zoomMin, type View, type XY } from "@mtool/mapping";
import { expect, test, type Page } from "@playwright/test";
import { click, connect, createStudy, drag, exportRows, layout, place, studySettings, submit, waitForCanvas } from "./canvas";

const HIGHLIGHT = "135,206,250,255";
const PANEL = "234,234,234,255";
import { apiAccount, PARTICIPANT } from "./helpers";

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 120_000 });
// A fake clock lets `click` skip the 300 ms an icon stays disabled instead of sleeping through it.
test.beforeEach(({ page }) => page.clock.install());

const cs = canvasSettings(1280, 720);
const mappingRows = (rows: string[]) => rows.filter((r) => r.includes(",mapping1,")).map((r) => r.split(",").slice(6, 9).join(","));

async function openMapping(page: Page, wheelZoom?: boolean) {
  await apiAccount(page.request);
  const s = studySettings({ consentText: "", practice: { ...studySettings().practice, activated: false }, wheelZoom }, 2);
  s.mapping1!.fixedIcon = { ...s.mapping1!.fixedIcon, movable: true };
  const id = await createStudy(page.request, s);
  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  return { id, l: layout(page, "mapping1", 2) };
}

/** The zoom buttons on a Mapping screen of the 2 icons of `openMapping`. */
const buttonPlaces = (w: number, h: number) => zoomButtonPlaces(canvasSettings(w, h), factorSettings(canvasSettings(w, h), "mapping1", 2).iconSize);

const zoomButton = (page: Page, name: "Zoom in" | "Zoom out" | "Reset zoom") => page.getByRole("button", { name, exact: true });

/** Zoomed or moved, Reset zoom is enabled; at 100% in the middle, where the screen opens, it is not. The participant can zoom out from there (#304). */
async function expectZoomedIn(page: Page, zoomed: boolean) {
  await expect(zoomButton(page, "Zoom in")).toBeEnabled();
  await expect(zoomButton(page, "Zoom out")).toBeEnabled();
  if (zoomed) await expect(zoomButton(page, "Reset zoom")).toBeEnabled();
  else await expect(zoomButton(page, "Reset zoom")).toBeDisabled();
}

async function finish(page: Page, id: string, next: XY) {
  await click(page, next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  return exportRows(page.request, id, (r) => expect(r.filter((x) => x.includes(",mapping1,")).length).toBeGreaterThan(0));
}

test("with the zoom buttons icons are placed, connected and deleted at the zoom, and their places are exported unzoomed", async ({ page }) => {
  const { id, l } = await openMapping(page);
  await expectZoomedIn(page, false);
  const a = { x: 600, y: 250 };
  const b = { x: 650, y: 500 };
  await place(page, l.icon(0), a);
  await place(page, l.icon(1), b);

  await zoomButton(page, "Zoom in").click();
  await expectZoomedIn(page, true);
  const v: View = { zoom: ZOOM_STEP, x: 0, y: 0 };
  const shown = (p: XY) => toView(cs, v, p);
  await connect(page, l.arrow(2), shown(a), shown(l.fixed));
  await connect(page, l.arrow(1), shown(b), shown(a));
  // The arrow from B to A is deleted with the bin and a click at its middle.
  await click(page, l.bin);
  await click(page, { x: (shown(a).x + shown(b).x) / 2, y: (shown(a).y + shown(b).y) / 2 });
  const target = { x: 850, y: 550 };
  await drag(page, shown(l.fixed), target);

  await zoomButton(page, "Zoom in").click();
  await zoomButton(page, "Reset zoom").click();
  await expectZoomedIn(page, false);
  // At 100% the icons are where they were placed, also the fixed icon moved while zoomed in. The export
  // has no places since #202, so the arrow from the fixed icon shows where it is.
  await connect(page, l.arrow(-1), b, a);
  await connect(page, l.arrow(1), fromView(cs, v, target), b);

  const rows = await finish(page, id, l.next);
  expect(mappingRows(rows)).toEqual(["A,Y,2", "B,A,-1", "Y,B,1"]);
});

test("zoomed in up to the maximum, Zoom in is disabled and an icon deleted with the bin goes back without its arrow (#37)", async ({ page }) => {
  const { id, l } = await openMapping(page);
  const a = { x: 500, y: 200 };
  const b = { x: cs.mappingCenterX + 30, y: cs.h / 2 + 40 };
  await place(page, l.icon(0), a);
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(2), a, l.fixed);
  await connect(page, l.arrow(1), b, l.fixed);

  // Each click zooms by ZOOM_STEP until ZOOM_MAX.
  const steps = Math.ceil(Math.log(ZOOM_MAX) / Math.log(ZOOM_STEP));
  for (let i = 1; i <= steps; i++) {
    await zoomButton(page, "Zoom in").click();
    if (i < steps) await expect(zoomButton(page, "Zoom in")).toBeEnabled();
  }
  await expect(zoomButton(page, "Zoom in")).toBeDisabled();
  await expect(zoomButton(page, "Zoom out")).toBeEnabled();
  // B shows where the maximum zoom puts it: deleted with the bin and a click there.
  const max: View = { zoom: ZOOM_MAX, x: 0, y: 0 };
  await click(page, l.bin);
  await click(page, toView(cs, max, b));

  await zoomButton(page, "Reset zoom").click();
  await expectZoomedIn(page, false);
  // B is back in the left panel, so it can be placed again.
  const c = { x: 700, y: 550 };
  await place(page, l.icon(1), c);
  await connect(page, l.arrow(-1), c, a);
  const rows = await finish(page, id, l.next);
  expect(mappingRows(rows)).toEqual(["A,Y,2", "B,A,-1"]);
});

test("the canvas is twice as large: it opens at 100% as before, zooms out until all of it is in view, and icons placed outside the drawing area are exported (#304)", async ({ page }) => {
  const { id, l } = await openMapping(page);
  await expectZoomedIn(page, false);
  // Each click zooms out by ZOOM_STEP until all of the canvas is in view.
  const steps = Math.ceil(Math.log(1 / zoomMin(LARGE_CANVAS)) / Math.log(ZOOM_STEP));
  for (let i = 1; i <= steps; i++) await zoomButton(page, "Zoom out").click();
  await expect(zoomButton(page, "Zoom out")).toBeDisabled();
  await expect(zoomButton(page, "Reset zoom")).toBeEnabled();

  const out: View = { zoom: zoomMin(LARGE_CANVAS), x: 0, y: 0 };
  const shown = (p: XY) => toView(cs, out, p);
  // Below right of the drawing area of 100%, and above left of it, beyond the edge of the left panel.
  const a = { x: cs.leftSideWidth + 1.3 * cs.availableWidth, y: 1.2 * cs.h };
  const b = { x: cs.leftSideWidth - 0.3 * cs.availableWidth, y: -0.2 * cs.h };
  await place(page, l.icon(0), shown(a));
  await place(page, l.icon(1), shown(b));
  await connect(page, l.arrow(1), shown(a), shown(l.fixed));
  await connect(page, l.arrow(-2), shown(b), shown(a));

  await zoomButton(page, "Reset zoom").click();
  await expectZoomedIn(page, false);
  // At 100% the screen is as before the larger canvas; dragging the empty drawing area, clear of the arrow from B to A, brings A into view.
  await page.mouse.move(800, 650);
  await page.mouse.down();
  await page.mouse.move(400, 350, { steps: 5 });
  await page.mouse.up();
  await expectZoomedIn(page, true);
  const moved: View = { zoom: 1, x: -400, y: -300 };
  expect(clampView(cs, moved, LARGE_CANVAS)).toEqual(moved);
  await connect(page, l.arrow(2), toView(cs, moved, l.fixed), toView(cs, moved, a));

  const rows = await finish(page, id, l.next);
  expect(mappingRows(rows).sort()).toEqual(["A,Y,1", "B,A,-2", "Y,A,2"]);
});

test("the mouse wheel zooms around the pointer and dragging the empty drawing area moves it without moving the selected icon", async ({ page }) => {
  const { id, l } = await openMapping(page);
  const a = { x: 600, y: 250 };
  await place(page, l.icon(0), a);

  await page.mouse.move(a.x, a.y);
  await page.mouse.wheel(0, -100);
  await expectZoomedIn(page, true);
  const wheeled = zoomAt(cs, NO_ZOOM, ZOOM_STEP, a, LARGE_CANVAS);
  // A selected icon would go where an empty click lands; a drag is not a click.
  await click(page, toView(cs, wheeled, a));

  const empty = { x: 800, y: 650 };
  await page.mouse.move(empty.x, empty.y);
  await page.mouse.down();
  await page.mouse.move(empty.x - 100, empty.y, { steps: 5 });
  await page.mouse.up();
  const v = clampView(cs, { ...wheeled, x: wheeled.x - 100 }, LARGE_CANVAS);
  await connect(page, l.arrow(3), toView(cs, v, a), toView(cs, v, l.fixed));

  const rows = await finish(page, id, l.next);
  expect(mappingRows(rows)).toEqual(["A,Y,3"]);
});

test("with zooming by the mouse wheel off, the wheel does not zoom, while a touchpad pinch and the buttons do (#242)", async ({ page }) => {
  const { id, l } = await openMapping(page, false);
  const a = { x: 600, y: 250 };
  await place(page, l.icon(0), a);

  await page.mouse.move(a.x, a.y);
  await page.mouse.wheel(0, -100);
  await expectZoomedIn(page, false);
  // At 100% the icon is still where it was placed.
  await connect(page, l.arrow(1), a, l.fixed);

  // Browsers report a touchpad pinch as the wheel with Ctrl held.
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await expectZoomedIn(page, true);
  await zoomButton(page, "Reset zoom").click();
  await zoomButton(page, "Zoom in").click();
  await expectZoomedIn(page, true);
  const v: View = { zoom: ZOOM_STEP, x: 0, y: 0 };
  await connect(page, l.arrow(2), toView(cs, v, l.fixed), toView(cs, v, a));

  const rows = await finish(page, id, l.next);
  expect(mappingRows(rows).sort()).toEqual(["A,Y,1", "Y,A,2"]);
});

test("the zoom buttons are in the bottom right corner of the drawing area, and keep their place and size when zoomed and resized (#242)", async ({ page }) => {
  await openMapping(page);
  const expectPlaced = async (w: number, h: number) => {
    const places = buttonPlaces(w, h);
    for (const [name, place] of [
      ["Zoom out", places.zoomOut],
      ["Reset zoom", places.reset],
      ["Zoom in", places.zoomIn],
    ] as const) {
      const box = (await zoomButton(page, name).boundingBox())!;
      expect(box.x + box.width / 2).toBeCloseTo(place.at.x, 0);
      expect(box.y + box.height / 2).toBeCloseTo(place.at.y, 0);
      expect(box.width).toBeCloseTo(place.size, 0);
    }
  };
  await expectPlaced(1280, 720);
  await zoomButton(page, "Zoom in").click();
  await zoomButton(page, "Zoom in").click();
  await expectPlaced(1280, 720);
  await page.setViewportSize({ width: 1000, height: 600 });
  await expect.poll(() => zoomButton(page, "Zoom in").boundingBox().then((b) => b?.width)).toBeCloseTo(buttonPlaces(1000, 600).zoomIn.size, 0);
  await expectPlaced(1000, 600);
});

test("an icon is not placed where it would show under the zoom buttons (#242)", async ({ page }) => {
  const { id, l } = await openMapping(page);
  const { reset } = buttonPlaces(1280, 720);
  // Above the buttons, but close enough that the icon would reach under them.
  await place(page, l.icon(0), { x: reset.at.x, y: reset.at.y - reset.size / 2 - l.iconSize / 4 });
  // A is still in the left panel, so it can be placed in the drawing area from there.
  const a = { x: 600, y: 250 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(1), a, l.fixed);

  const rows = await finish(page, id, l.next);
  expect(mappingRows(rows)).toEqual(["A,Y,1"]);
});

test("a pinch zooms and moves the drawing area", async ({ page }) => {
  const { id, l } = await openMapping(page);
  const a = { x: 600, y: 250 };
  await place(page, l.icon(0), a);

  const canvas = page.locator('[data-screen="mapping1"] canvas.upper-canvas');
  const touch = (type: string, pointerId: number, p: XY) =>
    canvas.dispatchEvent(type, { pointerId, pointerType: "touch", isPrimary: pointerId === 1, clientX: p.x, clientY: p.y, bubbles: true });
  await touch("pointerdown", 1, { x: 750, y: 400 });
  await touch("pointerdown", 2, { x: 850, y: 400 });
  await touch("pointermove", 2, { x: 880, y: 400 });
  await touch("pointerup", 2, { x: 880, y: 400 });
  await touch("pointerup", 1, { x: 750, y: 400 });
  await expectZoomedIn(page, true);
  // From 100 to 130 px apart, with the middle 15 px further to the right.
  const pinched = zoomAt(cs, NO_ZOOM, 1.3, { x: 800, y: 400 }, LARGE_CANVAS);
  const v = clampView(cs, { ...pinched, x: pinched.x + 15 }, LARGE_CANVAS);
  await connect(page, l.arrow(1), toView(cs, v, a), toView(cs, v, l.fixed));

  const rows = await finish(page, id, l.next);
  expect(mappingRows(rows)).toEqual(["A,Y,1"]);
});

test("an icon placed outside the drawing area of 100% does not show over the left panel at 100% (#304)", async ({ page }) => {
  const { l } = await openMapping(page);
  const steps = Math.ceil(Math.log(1 / zoomMin(LARGE_CANVAS)) / Math.log(ZOOM_STEP));
  for (let i = 1; i <= steps; i++) await zoomButton(page, "Zoom out").click();
  const out: View = { zoom: zoomMin(LARGE_CANVAS), x: 0, y: 0 };
  // In the left panel at 100%, clear of the icon still waiting there.
  const a = { x: cs.leftSideWidth - l.iconSize, y: cs.h - l.iconSize };
  expect(Math.abs(a.y - l.icon(1).y)).toBeGreaterThan(l.iconSize);
  await place(page, l.icon(0), toView(cs, out, a));
  await zoomButton(page, "Reset zoom").click();
  await expectZoomedIn(page, false);
  await expect(async () => {
    await page.clock.runFor(100);
    const color = await page.locator('[data-screen="mapping1"] canvas.lower-canvas').evaluate((el: HTMLCanvasElement, q: XY) => {
      const r = el.width / el.clientWidth;
      return Array.from(el.getContext("2d")!.getImageData(Math.round(q.x * r), Math.round(q.y * r), 1, 1).data).join(",");
    }, a);
    expect(color).toBe(PANEL);
  }).toPass();
});

test("the highlight of a zoomed icon that reaches over the left panel stays in the drawing area", async ({ page }) => {
  const { l } = await openMapping(page);
  const a = { x: cs.leftSideWidth + 60, y: 360 };
  await place(page, l.icon(0), a);
  await click(page, a);
  await zoomButton(page, "Zoom in").click();
  await expectZoomedIn(page, true);
  const shown = toView(cs, { zoom: ZOOM_STEP, x: 0, y: 0 }, a);
  // The icon's centre is now behind the left panel, its right edge still in the drawing area.
  expect(shown.x).toBeLessThan(cs.leftSideWidth);
  const above = shown.y - (l.iconSize * ZOOM_STEP) / 2 - 5;
  const points = [
    { x: cs.leftSideWidth - 3, y: above },
    { x: cs.leftSideWidth + 5, y: above },
  ];
  await expect(async () => {
    await page.clock.runFor(100);
    const colors = await page.locator('[data-screen="mapping1"] canvas.lower-canvas').evaluate((el: HTMLCanvasElement, ps: XY[]) => {
      const r = el.width / el.clientWidth;
      return ps.map((q) => Array.from(el.getContext("2d")!.getImageData(Math.round(q.x * r), Math.round(q.y * r), 1, 1).data).join(","));
    }, points);
    expect(colors).toEqual([PANEL, HIGHLIGHT]);
  }).toPass();
});
