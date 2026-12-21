import { arrowSettings, axisSettings, canvasSettings, factorSettings, fixedIconPlace, rightPanelLayout, type ArrowFlags, type FixedPosition, type MappingType, type XY } from "@mtool/mapping";
import { DEFAULT_MEDIA, newStudy, type MediaEntry, type StudySettings } from "@mtool/schemas";
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { API } from "./helpers";

const FLAGS: ArrowFlags = { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: false, useWeightedArrows: true };

/** Positions on a canvas, computed with the same layout functions as the participant app. */
export function layout(page: Page, mappingType: MappingType, nIcons: number, flags: ArrowFlags = FLAGS, fixed?: FixedPosition, customIcons = false) {
  const { width, height } = page.viewportSize()!;
  const cs = canvasSettings(width, height);
  const fs = factorSettings(cs, mappingType, nIcons, customIcons);
  const as = arrowSettings(cs, mappingType, flags);
  return {
    icon: (i: number) => fs.initialFactorPositions[i]!,
    fixed: fixedIconPlace(fs, fixed),
    arrow: (weight: number) => as.positions[as.used.indexOf(weight)]!,
    arrowWeights: as.used,
    next: { x: cs.centerRightSide, y: cs.h - cs.buttonSize / 2 },
    previous: { x: cs.centerLeftSide, y: cs.buttonSize / 2 },
    bin: rightPanelLayout(cs).bin,
    question: rightPanelLayout(cs).question,
    replay: rightPanelLayout(cs).replay,
    iconSize: fs.iconSize,
    cs,
    fs,
  };
}

export function barChartLayout(page: Page, nBars: number, maxIcons: number) {
  const { width, height } = page.viewportSize()!;
  const cs = canvasSettings(width, height);
  return { ax: axisSettings(cs, nBars, maxIcons), next: { x: cs.centerRightSide, y: cs.h - cs.buttonSize / 2 } };
}

/** Clicks (or taps) on the canvas, then skips the 300 ms an icon stays disabled after a click. Needs `page.clock.install()`. */
export async function click(page: Page, p: XY, touch = false) {
  if (touch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
  await page.clock.fastForward(1100);
}

export async function place(page: Page, from: XY, to: XY, touch = false) {
  await click(page, from, touch);
  await click(page, to, touch);
}

/**
 * Drags from one point to another with the mouse, or by touch through the Chrome DevTools
 * Protocol, since Playwright has no touch drag (Chromium only). Then skips the 300 ms an icon stays
 * disabled. Needs `page.clock.install()`.
 */
export async function drag(page: Page, from: XY, to: XY, touch = false) {
  if (touch) {
    const cdp = await page.context().newCDPSession(page);
    const touchAt = (type: "touchStart" | "touchMove" | "touchEnd", p: XY) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: p.x, y: p.y }] });
    await touchAt("touchStart", from);
    for (let i = 1; i <= 10; i++) await touchAt("touchMove", { x: from.x + ((to.x - from.x) * i) / 10, y: from.y + ((to.y - from.y) * i) / 10 });
    await touchAt("touchEnd", to);
    await cdp.detach();
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
    await page.mouse.up();
  }
  await page.clock.fastForward(1100);
}

export async function connect(page: Page, button: XY, from: XY, to: XY, touch = false) {
  await click(page, button, touch);
  await click(page, from, touch);
  await click(page, to, touch);
}

/** A point at fractions of the viewport. */
export const at = (page: Page, fx: number, fy: number) => {
  const { width, height } = page.viewportSize()!;
  return { x: width * fx, y: height * fy };
};

/** The places where `solvePractice` puts the Practice task's icons. */
export const practiceSpots = (page: Page) => ({
  work: at(page, 0.33, 0.62),
  money: at(page, 0.5, 0.62),
  food: at(page, 0.6, 0.45),
  sleep: at(page, 0.55, 0.85),
  target: at(page, 0.72, 0.62),
});

/** Solves the Practice task, putting its icons on the canvas with `put` and dragging the practice target to another place. */
export async function solvePractice(page: Page, touch: boolean, put: typeof place = place) {
  const p = layout(page, "practiceMapping", 5);
  const { work, money, food, sleep, target } = practiceSpots(page);
  await put(page, p.icon(0), work, touch);
  await put(page, p.icon(1), food, touch);
  await put(page, p.icon(2), money, touch);
  await put(page, p.icon(3), sleep, touch);
  await drag(page, p.fixed, target, touch);
  await connect(page, p.arrow(3), food, target, touch);
  await connect(page, p.arrow(2), work, money, touch);
  await connect(page, p.arrow(2), money, target, touch);
  await connect(page, p.arrow(1), sleep, target, touch);
  await click(page, p.next, touch);
  // Only a correct model leads on to the video of the first Mapping screen.
  await expect(page.locator('[data-screen="video"]')).toBeVisible();
}

export async function waitForCanvas(page: Page, step: string) {
  await expect(page.locator(`[data-screen="${step}"]`)).toBeVisible();
  await expect(page.locator(`[data-screen="${step}"][data-ready="true"]`)).toBeAttached();
}

export const onScreen = (page: Page, step: string) => expect(page.locator(`[data-screen="${step}"]`)).toBeVisible();

/** Confirms "Submit" in the pop-up that the next button of the last screen opens (#27). */
export async function submit(page: Page, touch = false) {
  const button = page.getByTestId("submit-confirmation").getByRole("button", { name: "Submit" });
  await (touch ? button.tap() : button.click());
}

/** Cancels that pop-up; the canvas only takes clicks again once the pop-up has closed. */
export async function cancelSubmit(page: Page) {
  const dialog = page.getByTestId("submit-confirmation");
  await expect(dialog).toContainText("Are you sure? You can't make changes after submitting.");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
}

/** Valid study settings with only Mapping screen 1 and its first `nIcons` default icons. */
export function studySettings(overrides: Partial<StudySettings> = {}, nIcons = 3): StudySettings {
  const s = newStudy();
  // New studies leave out Y, the default fixed icon (#272), so X keeps sixteen icons available.
  s.mapping1!.icons = [...s.mapping1!.icons, { name: "X", image: { link: DEFAULT_MEDIA.startIconImage }, use: true }].slice(0, nIcons);
  return {
    ...s,
    topic: "E2E study",
    positiveArrows: true,
    negativeArrows: true,
    // Most tests place icons with `place`; dragging has tests of its own (#28).
    placeIcons: "click",
    introduction: { ...s.introduction, message: "Welcome to the study" },
    // Without the default instruction of a new study, whose icon would move the arrows of the Practice task (#455).
    practice: { ...s.practice, helpText: "" },
    thankYou: { ...s.thankYou, message: "Thank you for taking part" },
    mapping2: null,
    barChart: null,
    ...overrides,
  };
}

export async function createStudy(request: APIRequestContext, settings: StudySettings): Promise<string> {
  const res = await request.post(`${API}/api/studies`, { data: { settings } });
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { id: string }).id;
}

export async function uploadMedia(request: APIRequestContext, name: string, type: "image" | "audio" | "video", file: string): Promise<MediaEntry> {
  const res = await request.post(`${API}/api/media`, {
    multipart: { name, note: "", file: { name: path.basename(file), mimeType: "application/octet-stream", buffer: readFileSync(file) } },
  });
  expect(res.ok()).toBe(true);
  const entry = (await res.json()) as MediaEntry;
  expect(entry.type).toBe(type);
  return entry;
}

export const publicFile = (p: string) => path.resolve("apps/participant/public", p.replace(/^\//, ""));

export async function exportRows(request: APIRequestContext, studyId: string, expectRows: (rows: string[]) => void) {
  let rows: string[] = [];
  await expect(async () => {
    rows = (await (await request.get(`${API}/api/studies/${studyId}/session-data.csv`)).text()).trim().split("\n");
    expectRows(rows);
  }).toPass();
  return rows;
}

/**
 * Records every audio and video file the page starts, without playing it. With `blockFirst`
 * the first attempt fails as when the browser blocks autoplay.
 */
export async function spyOnMedia(page: Page, options: { blockFirst?: boolean } = {}) {
  await page.addInitScript((blockFirst) => {
    const w = window as unknown as { __played: string[] };
    w.__played = [];
    let blocked = !blockFirst;
    HTMLMediaElement.prototype.play = function play(this: HTMLMediaElement) {
      if (!blocked) {
        blocked = true;
        return Promise.reject(new DOMException("blocked", "NotAllowedError"));
      }
      // A downloaded file plays from a blob URL; `data-src` keeps the file it came from.
      w.__played.push(decodeURIComponent(new URL(this.dataset.src ?? this.src, location.href).pathname));
      return Promise.resolve();
    };
  }, options.blockFirst ?? false);
}

export const played = (page: Page) => page.evaluate(() => (window as unknown as { __played: string[] }).__played);

/** Expects `src` to be the last file that started playing. */
export async function expectPlayed(page: Page, src: string) {
  await expect.poll(async () => (await played(page)).at(-1)).toBe(decodeURIComponent(src));
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Bounding box, in CSS pixels, of the pixels of one kind within `rect` of a canvas: "dark" (the arrows),
 * "red" (the test images of `solidPng`), "ink" (anything but white and the grey of the panels and their borders)
 * or "notWhite" (any paint, including anti-aliased edges).
 */
export async function pixelBox(page: Page, step: string, rect: Rect, kind: "dark" | "red" | "ink" | "notWhite") {
  return page.locator(`[data-screen="${step}"] canvas.lower-canvas`).evaluate(
    (el: HTMLCanvasElement, [r, k]) => {
      const scale = el.width / el.clientWidth;
      const x0 = Math.max(0, Math.round(r.left * scale));
      const y0 = Math.max(0, Math.round(r.top * scale));
      const x1 = Math.min(el.width, Math.round(r.right * scale));
      const y1 = Math.min(el.height, Math.round(r.bottom * scale));
      const img = el.getContext("2d")!.getImageData(x0, y0, x1 - x0, y1 - y0);
      let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let y = 0; y < img.height; y++)
        for (let x = 0; x < img.width; x++) {
          const i = 4 * (y * img.width + x);
          const [red, green, blue, alpha] = [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!, img.data[i + 3]!];
          const grey = red === green && green === blue;
          // The drawing area is transparent, so anti-aliased edges there have a low alpha.
          const hit =
            k === "notWhite"
              ? alpha > 0 && (red < 250 || green < 250 || blue < 250 || alpha < 255)
              : alpha > 200 &&
                (k === "dark" ? red < 100 && green < 100 && blue < 100 : k === "red" ? red > 200 && green < 60 && blue < 60 : !(grey && red >= 160));
          if (hit) [minX, minY, maxX, maxY] = [Math.min(minX, x), Math.min(minY, y), Math.max(maxX, x), Math.max(maxY, y)];
        }
      if (minX === Infinity) return null;
      return {
        left: (x0 + minX) / scale,
        top: (y0 + minY) / scale,
        right: (x0 + maxX + 1) / scale,
        bottom: (y0 + maxY + 1) / scale,
        width: (maxX - minX + 1) / scale,
        height: (maxY - minY + 1) / scale,
      };
    },
    [rect, kind] as const,
  );
}

let redPngDir: string | undefined;

/** Writes a PNG of `width` by `height` that is red all over and returns its path. */
export function solidPng(width: number, height: number): string {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => [255, 0, 0, 255]).flat())]);
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  // Per worker, so parallel workers never read a PNG that another one is still writing.
  redPngDir ??= mkdtempSync(path.join(tmpdir(), "mtool-e2e-"));
  const file = path.join(redPngDir, `mtool-e2e-red-${width}x${height}.png`);
  writeFileSync(file, png);
  return file;
}
