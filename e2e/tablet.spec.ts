import { expect, test } from "@playwright/test";
import { barChartLayout, click, connect, createStudy, exportRows, layout, place, publicFile, studySettings, submit, uploadMedia, waitForCanvas } from "./canvas";
import { ADMIN, apiAccount, buttonsInView, PARTICIPANT } from "./helpers";

// A fake clock lets `click` skip the 300 ms an icon stays disabled instead of sleeping through it.
test.beforeEach(({ page }) => page.clock.install());

// Runs in the "tablet" project: an iPad in landscape, operated by touch.
test("a participant completes the study on a tablet by touch", async ({ page }) => {
  test.setTimeout(180_000);
  await apiAccount(page.request);
  const s = studySettings();
  s.mapping1!.icons[0]!.label = "Fish stock";
  const id = await createStudy(page.request, {
    ...s,
    barChart: {
      image: { link: "/participant/images/barchart_icon.png" },
      audio: { link: "/participant/audio/Audio for bar chart page.m4a" },
      video: { link: "/participant/video/Bar chart tutorial video.mp4" },
      title: "Catch",
      xTitle: "Year",
      xStart: 1,
      xEnd: 2,
      xStepSize: 1,
      yTitle: "Fish",
      yStart: 0,
      yEnd: 3,
      yStepSize: 1,
    },
  });
  const { width, height } = page.viewportSize()!;

  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await page.getByRole("button", { name: "Start" }).tap();
  await page.getByRole("button", { name: "Next" }).tap();
  await waitForCanvas(page, "practiceMapping");

  const p = layout(page, "practiceMapping", 5);
  const at = (fx: number, fy: number) => ({ x: width * fx, y: height * fy });
  const work = at(0.33, 0.62);
  const money = at(0.5, 0.62);
  const food = at(0.6, 0.45);
  const sleep = at(0.55, 0.85);
  await place(page, p.icon(0), work, true);
  await place(page, p.icon(1), food, true);
  await place(page, p.icon(2), money, true);
  await place(page, p.icon(3), sleep, true);
  await connect(page, p.arrow(3), food, p.fixed, true);
  await connect(page, p.arrow(2), work, money, true);
  await connect(page, p.arrow(2), money, p.fixed, true);
  await connect(page, p.arrow(1), sleep, p.fixed, true);
  await click(page, p.next, true);

  await page.getByRole("button", { name: "Next" }).tap();
  await waitForCanvas(page, "mapping1");
  const m = layout(page, "mapping1", 3);
  const a = at(0.4, 0.3);
  await place(page, m.icon(0), a, true);
  // A tooltip would cover the icons while dragging.
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await connect(page, m.arrow(-2), a, m.fixed, true);
  await click(page, m.next, true);

  await page.getByRole("button", { name: "Next" }).tap();
  await waitForCanvas(page, "barChartDrawing");
  const { ax, next } = barChartLayout(page, 2, 3);
  const sound = page.getByRole("button", { name: "Sound" });
  const soundBox = (await sound.boundingBox())!;
  // The icons are at the top of the right panel (#368).
  expect(soundBox.x).toBeGreaterThan((width * 7) / 8);
  expect(soundBox.y + soundBox.height).toBeLessThan(height / 4);
  const pressed = await sound.getAttribute("aria-pressed");
  await sound.tap();
  await expect(sound).toHaveAttribute("aria-pressed", pressed === "true" ? "false" : "true");
  await click(page, { x: ax.iconXCenters[1]!, y: ax.iconYCenters[0]! }, true);
  await click(page, next, true);
  await submit(page, true);

  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  const rows = await exportRows(page.request, id, (r) => expect(r.filter((x) => x.includes(",barChart,"))).toHaveLength(2));
  expect(rows.filter((r) => r.includes(",mapping1,")).map((r) => r.split(",").slice(6, 9).join(","))).toEqual(["A,Y,-2"]);
  expect(rows.filter((r) => r.includes(",barChart,")).map((r) => r.split(",").slice(9, 11).join(","))).toEqual(["1,0", "2,1"]);
});

// Playwright can't drag a finger in WebKit; putting an icon back by dragging it is tested on the Android tablet in drag.spec.ts.
test("a tap on an icon and then on the left panel puts it back without its arrows, on a Mapping screen and in the Practice task (#356)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings());
  const { width, height } = page.viewportSize()!;
  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await page.getByRole("button", { name: "Start" }).tap();
  await page.getByRole("button", { name: "Next" }).tap();
  await waitForCanvas(page, "practiceMapping");

  // The Practice task is only solved when the fifth icon is back in the left panel (#294).
  const p = layout(page, "practiceMapping", 5);
  const at = (fx: number, fy: number) => ({ x: width * fx, y: height * fy });
  const panel = { x: p.cs.leftSideWidth / 2, y: height - 20 };
  const [work, money, food, sleep, friends] = [at(0.33, 0.62), at(0.5, 0.62), at(0.6, 0.45), at(0.55, 0.85), at(0.35, 0.35)] as const;
  for (const [i, spot] of [work, food, money, sleep, friends].entries()) await place(page, p.icon(i), spot, true);
  await connect(page, p.arrow(3), food, p.fixed, true);
  await connect(page, p.arrow(2), work, money, true);
  await connect(page, p.arrow(2), money, p.fixed, true);
  await connect(page, p.arrow(1), sleep, p.fixed, true);
  await connect(page, p.arrow(1), friends, money, true);
  await place(page, friends, panel, true);
  await click(page, p.next, true);

  await page.getByRole("button", { name: "Next" }).tap();
  await waitForCanvas(page, "mapping1");
  const m = layout(page, "mapping1", 3);
  const a = at(0.4, 0.3);
  const b = at(0.4, 0.7);
  await place(page, m.icon(0), a, true);
  await place(page, m.icon(1), b, true);
  await connect(page, m.arrow(2), a, m.fixed, true);
  await connect(page, m.arrow(1), b, m.fixed, true);
  await place(page, a, panel, true);
  await place(page, m.icon(0), a, true);
  await connect(page, m.arrow(-1), a, b, true);
  const rows = await exportRows(page.request, id, (r) => expect(r.filter((x) => x.includes(",mapping1,"))).toHaveLength(2));
  expect(rows.filter((r) => r.includes(",mapping1,")).map((r) => r.split(",").slice(6, 9).join(","))).toEqual(["B,Y,1", "A,B,-1"]);
});

test("the instruction video and its controls fit the tablet screen in landscape and portrait (#199)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ consentText: "" }));
  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await page.getByRole("button", { name: "Start" }).tap();
  const video = page.locator('[data-screen="video"] video');
  await expect(video).toBeVisible();

  const { width, height } = page.viewportSize()!;
  for (const size of [{ width, height }, { width: height, height: width }]) {
    await page.setViewportSize(size);
    // The controls sit at the bottom of the video element, so the whole element must be on the screen.
    await expect(video).toBeInViewport({ ratio: 1 });
    const box = (await video.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
  }

  // On a real tablet 100vh includes the area behind the address bar, which hid the controls; the
  // emulated tablet has no address bar, so the stylesheet is checked for the dynamic viewport height.
  const heights = await page.evaluate(() =>
    [...document.styleSheets]
      .flatMap((sheet) => [...sheet.cssRules])
      .filter((r): r is CSSStyleRule => r instanceof CSSStyleRule && (r.selectorText === ".video-screen" || r.selectorText === ".video-screen video"))
      .map((r) => r.style.height),
  );
  expect(heights).toEqual(["100dvh", "100dvh"]);
});

test("on a tablet, names and descriptions that don't fit their column wrap, so they can be read in full (#232)", async ({ page }) => {
  await apiAccount(page.request);
  const name = "food icon for the practice task of the fisheries study in the north sea";
  await uploadMedia(page.request, name, "image", publicFile("/participant/images/food.png"));
  const description = "A study about the drivers of fish stocks in the North Sea, with two Mapping screens and a bar chart";
  await createStudy(page.request, studySettings({ topic: "Fish stock drivers", description }));
  // A tablet can't hover, so the full text can't be shown as a tooltip.
  expect(await page.evaluate(() => matchMedia("(hover: none)").matches)).toBe(true);

  for (const [url, label, text] of [
    [`${ADMIN}/media/overview`, "Media Overview", name],
    [`${ADMIN}/study/overview`, "Study Overview", description],
  ] as const) {
    await page.goto(url);
    const cell = page.getByRole("table", { name: label }).getByTitle(text);
    await expect(cell).toHaveText(text);
    const shown = await cell.evaluate((el) => ({ fits: el.scrollWidth <= el.clientWidth, lines: Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)) }));
    expect(shown.fits).toBe(true);
    expect(shown.lines).toBeGreaterThan(1);
  }
});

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
    const separator = header.locator("[data-resize]");
    await expect(header).toBeVisible();
    const before = (await header.boundingBox())!.width;

    // A tap on the border doesn't sort the column.
    await separator.tap();
    await expect(header).not.toHaveAttribute("aria-sort");

    // Playwright can't drag a finger in WebKit, so the test sends the touch pointer events the iPad sends.
    // A real finger drag is tested on the Chromium tablet in tablet-pinch.spec.ts.
    const box = (await separator.boundingBox())!;
    const at = (dx: number) => ({ pointerId: 2, pointerType: "touch", isPrimary: true, button: 0, buttons: 1, clientX: box.x + box.width / 2 + dx, clientY: box.y + box.height / 2 });
    await separator.dispatchEvent("pointerdown", at(0));
    for (const dx of [50, 100, 150]) await separator.dispatchEvent("pointermove", at(dx));
    // A second finger elsewhere on the screen neither moves nor ends the resize.
    const other = { ...at(400), pointerId: 3, isPrimary: false };
    await page.locator("body").dispatchEvent("pointermove", other);
    await page.locator("body").dispatchEvent("pointerup", { ...other, buttons: 0 });
    expect((await header.boundingBox())!.width).toBeCloseTo(before + 150, 0);
    await separator.dispatchEvent("pointermove", at(170));
    expect((await header.boundingBox())!.width).toBeCloseTo(before + 170, 0);
    await separator.dispatchEvent("pointerup", { ...at(170), buttons: 0 });
    expect((await header.boundingBox())!.width).toBeCloseTo(before + 170, 0);
    await expect(header).not.toHaveAttribute("aria-sort");
  }
});

test("on a tablet, the action buttons in Media and Study overview stay in view when another column is made wider (#358)", async ({ page }) => {
  await apiAccount(page.request);
  await uploadMedia(page.request, "food icon", "image", publicFile("/participant/images/food.png"));
  await createStudy(page.request, studySettings({ topic: "Fish stock drivers" }));
  for (const viewport of [page.viewportSize()!, { width: 810, height: 1080 }]) {
    await page.setViewportSize(viewport);
    for (const [url, label, column, buttons] of [
      [`${ADMIN}/media/overview`, "Media Overview", "File name", 4],
      [`${ADMIN}/study/overview`, "Study Overview", "Name", 5],
    ] as const) {
      await page.goto(url);
      const table = page.getByRole("table", { name: label });
      const separator = table.getByRole("columnheader", { name: column, exact: true }).locator("[data-resize]");
      const box = (await separator.boundingBox())!;
      const at = (dx: number) => ({ pointerId: 2, pointerType: "touch", isPrimary: true, button: 0, buttons: 1, clientX: box.x + dx, clientY: box.y + box.height / 2 });
      await separator.dispatchEvent("pointerdown", at(0));
      await separator.dispatchEvent("pointermove", at(400));
      await separator.dispatchEvent("pointerup", { ...at(400), buttons: 0 });

      for (const part of [0, 1]) {
        const overflow = await table.evaluate((el, part) => {
          const container = el.parentElement!;
          const overflow = container.scrollWidth - container.clientWidth;
          container.scrollLeft = overflow * part;
          return overflow;
        }, part);
        expect(overflow).toBeGreaterThan(300);
        expect(await buttonsInView(table)).toEqual(Array(buttons).fill(true));
      }
    }
  }
});
