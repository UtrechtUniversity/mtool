import { expect, test, type Page } from "@playwright/test";
import { at, click, connect, createStudy, drag, exportRows, layout, place, solvePractice, studySettings, waitForCanvas } from "./canvas";
import { apiAccount, PARTICIPANT } from "./helpers";

test.use({ viewport: { width: 1280, height: 720 } });
// A fake clock lets `click` skip the 300 ms an icon stays disabled instead of sleeping through it.
test.beforeEach(({ page }) => page.clock.install());

const arrows = (rows: string[]) => rows.filter((r) => r.includes(",mapping1,")).map((r) => r.split(",").slice(6, 9).join(","));

async function openMapping(page: Page, practice: boolean, nIcons: number) {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: { ...studySettings().practice, activated: practice } }, nIcons));
  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, practice ? "practiceMapping" : "mapping1");
  return id;
}

test("icons and arrows are deleted by clicking the bin and then them (#204)", async ({ page }) => {
  const id = await openMapping(page, false, 4);
  const l = layout(page, "mapping1", 4);
  const a = { x: 450, y: 150 };
  const b = { x: 450, y: 400 };
  const c = { x: 450, y: 620 };
  const d = { x: 750, y: 150 };
  await place(page, l.icon(0), a);
  await place(page, l.icon(1), b);
  await place(page, l.icon(2), c);
  await place(page, l.icon(3), d);
  await connect(page, l.arrow(1), a, l.fixed);
  await connect(page, l.arrow(2), b, l.fixed);
  await connect(page, l.arrow(1), c, l.fixed);
  await connect(page, l.arrow(2), d, l.fixed);

  // The arrow from D.
  await click(page, l.bin);
  await click(page, { x: (d.x + l.fixed.x) / 2, y: (d.y + l.fixed.y) / 2 });
  // Selecting A and then clicking the bin doesn't delete A: the bin waits for the next click, which deletes A.
  await click(page, a);
  await click(page, l.bin);
  await click(page, a);
  // B and C in a row.
  await click(page, l.bin);
  await click(page, b);
  await click(page, l.bin);
  await click(page, c);
  // C is gone, so this click on an empty spot moves nothing there.
  const empty = { x: 750, y: 400 };
  await click(page, empty);
  // Clicking the bin twice cancels it, so D is dragged instead of deleted.
  await click(page, l.bin);
  await click(page, l.bin);
  const moved = { x: 750, y: 620 };
  await drag(page, d, moved);
  // The deleted icons are back in the left panel, without their arrows.
  const f = { x: 600, y: 200 };
  await place(page, l.icon(0), f);
  await connect(page, l.arrow(-1), f, l.fixed);
  await connect(page, l.arrow(1), moved, f);
  await connect(page, l.arrow(2), empty, l.fixed);

  const rows = await exportRows(page.request, id, (r) => expect(arrows(r)).toHaveLength(2));
  expect(arrows(rows)).toEqual(["A,Y,-1", "D,A,1"]);
});

test("three icons are deleted in a row in the Practice task (#204)", async ({ page }) => {
  await openMapping(page, true, 3);
  const p = layout(page, "practiceMapping", 5);
  const spots = [at(page, 0.35, 0.5), at(page, 0.5, 0.75), at(page, 0.65, 0.5)];
  for (const [i, spot] of spots.entries()) await place(page, p.icon(i), spot);
  for (const spot of spots) {
    await click(page, p.bin);
    await click(page, spot);
  }
  // Solving it places each icon from its place in the left panel.
  await solvePractice(page, false);
});

test("the double event iOS sends for a tap on the bin doesn't turn it on again after cancelling (#204)", async ({ page }) => {
  const id = await openMapping(page, false, 2);
  const l = layout(page, "mapping1", 2);
  const a = { x: 450, y: 200 };
  const b = { x: 450, y: 500 };
  await place(page, l.icon(0), a);
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(1), a, l.fixed);
  await click(page, l.bin);
  // A cancelling tap and its duplicate.
  await page.mouse.click(l.bin.x, l.bin.y);
  await click(page, l.bin);
  await click(page, a);
  await connect(page, l.arrow(2), b, l.fixed);

  const rows = await exportRows(page.request, id, (r) => expect(arrows(r)).toContain("B,Y,2"));
  expect(arrows(rows)).toEqual(["A,Y,1", "B,Y,2"]);
});
