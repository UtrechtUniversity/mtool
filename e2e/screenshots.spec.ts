import { expect, test, type Page } from "@playwright/test";
import { unzipSync } from "fflate";
import { readFileSync } from "node:fs";
import { canvasSettings, LARGE_CANVAS, toView, zoomMin, type XY } from "@mtool/mapping";
import { click, connect, createStudy, exportRows, layout, place, spyOnMedia, studySettings, submit, waitForCanvas } from "./canvas";
import { ADMIN, PARTICIPANT, uiLogin } from "./helpers";

test.use({ viewport: { width: 1280, height: 720 } });
test.beforeEach(({ page }) => page.clock.install());

/** Share of the pixels that clearly differ between two images, both drawn on white at 1280 by 720. */
function differingPixels(page: Page, a: string, b: string) {
  return page.evaluate(
    async ([a, b]) => {
      const pixels = async (src: string) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        const canvas = document.createElement("canvas");
        [canvas.width, canvas.height] = [1280, 720];
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, 1280, 720);
        ctx.drawImage(image, 0, 0, 1280, 720);
        return ctx.getImageData(0, 0, 1280, 720).data;
      };
      const [p, q] = [await pixels(a), await pixels(b)];
      let differing = 0;
      for (let i = 0; i < p.length; i += 4) {
        if (Math.max(Math.abs(p[i]! - q[i]!), Math.abs(p[i + 1]! - q[i + 1]!), Math.abs(p[i + 2]! - q[i + 2]!)) > 96) differing++;
      }
      return differing / (p.length / 4);
    },
    [a, b] as const,
  );
}

test("Study overview downloads a zip with the Mapping screen of each session as the participant saw it", async ({ page, context }) => {
  await uiLogin(page);
  const s = studySettings({ consentText: "", doubleHeadedArrows: true });
  s.practice = { ...s.practice, activated: false };
  const id = await createStudy(page.request, s);

  const participant = await context.newPage();
  await spyOnMedia(participant);
  await participant.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await participant.getByRole("button", { name: "Start" }).click();
  await participant.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(participant, "mapping1");
  const flags = { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: true, useWeightedArrows: true };
  const l = layout(participant, "mapping1", 3, flags);
  const a = { x: 520, y: 220 };
  const b = { x: 760, y: 520 };
  await place(participant, l.icon(0), a);
  await place(participant, l.icon(2), b);
  await connect(participant, l.arrow(3), a, b);
  await connect(participant, l.arrow(-2), b, l.fixed);
  await connect(participant, l.arrow(0), a, l.fixed);
  const seen = await participant.locator('[data-screen="mapping1"] canvas.lower-canvas').evaluate((el: HTMLCanvasElement) => el.toDataURL());
  await click(participant, l.next);
  await submit(participant);
  const rows = await exportRows(page.request, id, (r) => expect(r.filter((row) => row.includes(",mapping1,"))).toHaveLength(3));
  const userId = rows[1]!.split(",")[0]!;

  await page.goto(`${ADMIN}/study/overview`);
  await page.getByRole("row", { name: /E2E study/ }).getByRole("button", { name: "Download study data" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Click on this link to download the screenshots" }).click();
  expect((await download).suggestedFilename()).toBe(`mtool_${id}_screenshots.zip`);
  const files = unzipSync(readFileSync(await (await download).path()));
  expect(Object.keys(files)).toEqual([`${userId}_mapping1.png`]);

  const png = `data:image/png;base64,${Buffer.from(files[`${userId}_mapping1.png`]!).toString("base64")}`;
  expect(await differingPixels(participant, seen, png)).toBeLessThan(0.002);
});

test("a screenshot shows all of the larger canvas, as at the lowest zoom, when an icon is outside the drawing area of 100% (#304)", async ({ page, context }) => {
  await uiLogin(page);
  const s = studySettings({ consentText: "" });
  s.practice = { ...s.practice, activated: false };
  const id = await createStudy(page.request, s);

  const participant = await context.newPage();
  await spyOnMedia(participant);
  await participant.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await participant.getByRole("button", { name: "Start" }).click();
  await participant.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(participant, "mapping1");
  const l = layout(participant, "mapping1", 3);
  const cs = canvasSettings(1280, 720);
  const zoomOut = participant.getByRole("button", { name: "Zoom out", exact: true });
  while (await zoomOut.isEnabled()) await zoomOut.click();
  const shown = (p: XY) => toView(cs, { zoom: zoomMin(LARGE_CANVAS), x: 0, y: 0 }, p);
  const a = shown({ x: cs.leftSideWidth - 0.3 * cs.availableWidth, y: -0.2 * cs.h });
  const b = shown({ x: cs.mappingCenterX, y: 1.3 * cs.h });
  await place(participant, l.icon(0), a);
  await place(participant, l.icon(2), b);
  await connect(participant, l.arrow(3), a, b);
  await connect(participant, l.arrow(-2), b, shown(l.fixed));
  const seen = await participant.locator('[data-screen="mapping1"] canvas.lower-canvas').evaluate((el: HTMLCanvasElement) => el.toDataURL());
  await click(participant, l.next);
  await submit(participant);
  const rows = await exportRows(page.request, id, (r) => expect(r.filter((row) => row.includes(",mapping1,"))).toHaveLength(2));
  const userId = rows[1]!.split(",")[0]!;

  await page.goto(`${ADMIN}/study/overview`);
  await page.getByRole("row", { name: /E2E study/ }).getByRole("button", { name: "Download study data" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Click on this link to download the screenshots" }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  const png = `data:image/png;base64,${Buffer.from(files[`${userId}_mapping1.png`]!).toString("base64")}`;
  expect(await differingPixels(participant, seen, png)).toBeLessThan(0.002);
});
