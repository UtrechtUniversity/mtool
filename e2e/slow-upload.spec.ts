import { expect, test } from "@playwright/test";
import { cancelSubmit, connect, createStudy, exportRows, layout, place, spyOnMedia, studySettings, submit, waitForCanvas } from "./canvas";
import { apiAccount, PARTICIPANT } from "./helpers";

test.use({ viewport: { width: 1280, height: 720 } });

test("a slow upload, a cancelled Submit and redrawn arrows give each arrow once in the export", async ({ page }) => {
  test.setTimeout(120_000);
  await spyOnMedia(page);
  await apiAccount(page.request);
  const s = studySettings({ doubleHeadedArrows: true });
  const id = await createStudy(page.request, { ...s, practice: { ...s.practice, activated: false } });

  // The first upload of Mapping screen 1 hangs until the test releases it.
  const uploads: string[] = [];
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/session-data", async (route) => {
    const body = route.request().postData() ?? "";
    if (route.request().method() === "POST" && body.includes("mapping1Result")) {
      uploads.push(body);
      if (uploads.length === 1) await released;
    }
    await route.continue();
  });

  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 3, { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: true, useWeightedArrows: true });
  const a = { x: 500, y: 300 };
  const b = { x: 500, y: 550 };
  await place(page, l.icon(0), a);
  await place(page, l.icon(1), b);
  // The same arrow twice, then with another weight; a double-headed arrow in both directions.
  await connect(page, l.arrow(2), a, l.fixed);
  await connect(page, l.arrow(2), a, l.fixed);
  await connect(page, l.arrow(-1), a, l.fixed);
  await connect(page, l.arrow(0), a, b);
  await connect(page, l.arrow(0), b, a);

  await page.mouse.click(l.next.x, l.next.y);
  await expect(page.getByTestId("submit-confirmation")).toBeVisible();
  await expect.poll(() => uploads.length).toBe(1);

  // Back on the screen while the upload is still in progress, a new arrow is drawn.
  await cancelSubmit(page);
  await connect(page, l.arrow(1), b, l.fixed);
  await page.mouse.click(l.next.x, l.next.y);
  // Submit doesn't wait: its upload has every arrow, and the earlier one is refused when it arrives.
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  await expect.poll(() => uploads.length).toBe(2);
  expect(uploads[1]).toContain('"B","Y",1');
  expect(uploads[1]).toContain("finishedAt");
  release();

  const arrows = (r: string[]) => r.filter((row) => row.includes(",mapping1,")).map((row) => row.split(",").slice(6, 9).join(","));
  await exportRows(page.request, id, (r) => expect(arrows(r).sort()).toEqual(["A,Y,-1", "B,A,0", "B,Y,1"]));
});
