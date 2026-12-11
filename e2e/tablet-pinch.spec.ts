import { canvasSettings, type XY } from "@mtool/mapping";
import { expect, test } from "@playwright/test";
import { click, connect, createStudy, drag, exportRows, layout, place, publicFile, studySettings, submit, uploadMedia, waitForCanvas } from "./canvas";
import { ADMIN, apiAccount, PARTICIPANT } from "./helpers";

// A fake clock lets `click` skip the 300 ms an icon stays disabled instead of sleeping through it.
test.beforeEach(({ page }) => page.clock.install());

// Runs in the "android-tablet" project: Playwright only has multi-touch through the Chrome DevTools Protocol,
// which the iPad (WebKit) of the "tablet" project lacks.
test("a two-finger pinch on a tablet zooms the Mapping screen without moving the selected icon or drawing an arrow", async ({ page }) => {
  await apiAccount(page.request);
  const s = studySettings({ consentText: "", practice: { ...studySettings().practice, activated: false } }, 2);
  const id = await createStudy(page.request, s);
  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await page.getByRole("button", { name: "Start" }).tap();
  await page.getByRole("button", { name: "Next" }).tap();
  await waitForCanvas(page, "mapping1");

  const { width, height } = page.viewportSize()!;
  const cs = canvasSettings(width, height);
  const l = layout(page, "mapping1", 2);
  const a = { x: cs.leftSideWidth + cs.availableWidth * 0.3, y: height * 0.3 };
  await place(page, l.icon(0), a, true);
  // With an icon selected, an empty tap moves it there; the first finger of a pinch must not.
  await click(page, a, true);
  await expect(page.getByRole("button", { name: "Reset zoom", exact: true })).toBeDisabled();

  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", points: XY[]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: i + 1 })) });
  const y = height * 0.75;
  const fingers = (spread: number) => [
    { x: cs.mappingCenterX - spread, y },
    { x: cs.mappingCenterX + spread, y },
  ];
  await touch("touchStart", fingers(50).slice(0, 1));
  await touch("touchStart", fingers(50));
  for (const spread of [60, 75, 90, 100]) await touch("touchMove", fingers(spread));
  await touch("touchEnd", fingers(100).slice(0, 1));
  await touch("touchEnd", []);
  await page.clock.fastForward(1100);

  await expect(page.getByRole("button", { name: "Reset zoom", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Reset zoom", exact: true }).tap();
  await expect(page.getByRole("button", { name: "Reset zoom", exact: true })).toBeDisabled();
  // At 100% the icon is where it was placed, and the pinch drew no arrow.
  await connect(page, l.arrow(1), a, l.fixed, true);
  await click(page, l.next, true);
  await submit(page, true);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();

  const rows = await exportRows(page.request, id, (r) => expect(r.filter((x) => x.includes(",mapping1,"))).toHaveLength(1));
  expect(rows.filter((r) => r.includes(",mapping1,")).map((r) => r.split(",").slice(6, 9).join(","))).toEqual(["A,Y,1"]);
});

// Here a finger really drags, which Playwright can't do on the iPad of the "tablet" project.
test("on a tablet, a column in Media and Study overview gets wider by dragging the border of its header with a finger (#241)", async ({ page }) => {
  await apiAccount(page.request);
  await uploadMedia(page.request, "food icon", "image", publicFile("/participant/images/food.png"));
  await createStudy(page.request, studySettings({ topic: "Fish stock drivers" }));

  for (const [url, label, column] of [
    [`${ADMIN}/media/overview`, "Media Overview", "Name"],
    [`${ADMIN}/study/overview`, "Study Overview", "Description"],
  ] as const) {
    await page.goto(url);
    const table = page.getByRole("table", { name: label });
    const header = table.getByRole("columnheader", { name: column, exact: true });
    await expect(header).toBeVisible();
    const before = (await header.boundingBox())!.width;
    const box = (await header.locator("[data-resize]").boundingBox())!;
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await drag(page, from, { x: from.x + 150, y: from.y }, true);
    expect((await header.boundingBox())!.width).toBeCloseTo(before + 150, 0);
    await expect(header).not.toHaveAttribute("aria-sort");
  }
});
