import { arrowSettings, barChartPanelLayout, canvasSettings, freeSpot, leftPanelDivider, relativeToMappingArea, rightPanelLayout, type XY } from "@mtool/mapping";
import { DEFAULT_MEDIA, DEFAULT_PATH_ERROR_MESSAGE, DEFAULT_PRACTICE_FAIL_TEXT, newBarChart } from "@mtool/schemas";
import { expect, test, type Page } from "@playwright/test";
import {
  barChartLayout,
  cancelSubmit,
  click,
  connect,
  createStudy,
  drag,
  expectPlayed,
  exportRows,
  layout,
  onScreen,
  pixelBox,
  place,
  played,
  publicFile,
  solidPng,
  spyOnMedia,
  studySettings,
  submit,
  uploadMedia,
  waitForCanvas,
} from "./canvas";
import { API, apiAccount, PARTICIPANT } from "./helpers";

const SOUND_BLOCKED = "Your browser turned the sound off. Click the sound button to turn it on.";

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 120_000 });
// A fake clock lets `click` skip the 300 ms an icon stays disabled instead of sleeping through it.
test.beforeEach(({ page }) => page.clock.install());

const mappingRows = (rows: string[]) => rows.filter((r) => /,mapping[12],/.test(r)).map((r) => r.split(",").slice(3, 9).filter((_, i) => i === 0 || i >= 3).join(","));

test("plays the welcome, video, practice, fail and replay audio", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const welcome = await uploadMedia(page.request, "welcome sound", "audio", publicFile(DEFAULT_MEDIA.thankYouAudio));
  const s = studySettings();
  const id = await createStudy(page.request, { ...s, instructionAudio: true, introduction: { ...s.introduction, audio: { link: welcome.link } } });

  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await expectPlayed(page, welcome.link);
  await page.getByRole("button", { name: "Start" }).click();
  await expectPlayed(page, DEFAULT_MEDIA.introductionVideo);
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "practiceMapping");
  await expectPlayed(page, DEFAULT_MEDIA.practiceAudio);

  const l = layout(page, "practiceMapping", 5);
  await click(page, l.next);
  await expectPlayed(page, DEFAULT_MEDIA.practiceFailAudio);
  await onScreen(page, "practiceMapping");
  await click(page, l.replay);
  await expectPlayed(page, DEFAULT_MEDIA.practiceAudio);
});

test("the researcher's own video plays before the Practice task", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const video = await uploadMedia(page.request, "practice video", "video", publicFile(DEFAULT_MEDIA.mappingVideo));
  const s = studySettings();
  const id = await createStudy(page.request, { ...s, introduction: { ...s.introduction, video: { link: video.link } } });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await onScreen(page, "video");
  await expectPlayed(page, video.link);
  expect(await played(page)).not.toContain(DEFAULT_MEDIA.introductionVideo);
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "practiceMapping");
});

test("the practice fail audio is downloaded before a wrong answer", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  // The spy cannot measure real playback: the Playwright Chromium build has no AAC decoder for the m4a file.
  // It does check that the file plays from the downloaded copy.
  await page.addInitScript(() => {
    const w = window as unknown as { __fromBlob: boolean[] };
    w.__fromBlob = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      w.__fromBlob.push(this.src.startsWith("blob:"));
      return play.call(this);
    };
  });
  const id = await createStudy(page.request, studySettings({ instructionAudio: false }));
  const download = page.waitForResponse((r) => decodeURIComponent(r.url()).endsWith(DEFAULT_MEDIA.practiceFailAudio));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  expect((await download).ok()).toBe(true);
  expect(await (await download).finished()).toBeNull();
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "practiceMapping");

  const l = layout(page, "practiceMapping", 5);
  await page.mouse.click(l.next.x, l.next.y);
  await expect.poll(async () => (await played(page)).at(-1), { timeout: 1000 }).toBe(DEFAULT_MEDIA.practiceFailAudio);
  expect(await page.evaluate(() => (window as unknown as { __fromBlob: boolean[] }).__fromBlob.at(-1))).toBe(true);
});

test("a wrong practice answer plays the researcher's own fail audio", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const fail = await uploadMedia(page.request, "try again", "audio", publicFile(DEFAULT_MEDIA.thankYouAudio));
  const s = studySettings();
  const id = await createStudy(page.request, { ...s, instructionAudio: true, practice: { ...s.practice, failAudio: { link: fail.link } } });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "practiceMapping");
  await expectPlayed(page, DEFAULT_MEDIA.practiceAudio);

  const l = layout(page, "practiceMapping", 5);
  await click(page, l.next);
  await expectPlayed(page, fail.link);
  expect(await played(page)).not.toContain(DEFAULT_MEDIA.practiceFailAudio);
  await onScreen(page, "practiceMapping");
});

test("a wrong practice answer shows the researcher's warning text instead of the fail audio", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const s = studySettings();
  const id = await createStudy(page.request, { ...s, instructionAudio: true, practice: { ...s.practice, failFeedback: "text", failText: "Not quite.\nLook at the example again." } });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "practiceMapping");
  await expectPlayed(page, DEFAULT_MEDIA.practiceAudio);

  const l = layout(page, "practiceMapping", 5);
  await click(page, l.next);
  const warning = page.getByTestId("practice-warning");
  await expect(warning).toBeVisible();
  await expect(warning).toContainText("Not quite.");
  await expect(warning).toContainText("Look at the example again.");
  expect(await played(page)).not.toContain(DEFAULT_MEDIA.practiceFailAudio);
  await page.getByRole("button", { name: "OK" }).click();
  await expect(warning).toBeHidden();
  await onScreen(page, "practiceMapping");
});

test("the target icon of the Practice task can be moved", async ({ page }) => {
  test.setTimeout(180_000);
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings());
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "practiceMapping");

  const l = layout(page, "practiceMapping", 5);
  // It can't be dropped in the left or right panel, partly behind the right panel or over the bottom edge.
  // Had one of these moved it, dragging it from l.fixed below would fail and the solution would not pass.
  for (const outside of [
    { x: 140, y: 620 },
    { x: 1200, y: 460 },
    { x: 1100, y: 400 },
    { x: 850, y: 705 },
  ]) {
    await drag(page, l.fixed, outside);
  }
  const target = { x: 1000, y: 300 };
  await drag(page, l.fixed, target);
  // Icons: work, food, money, sleep, friends; the solution only passes with arrows to the moved target.
  const work = { x: 420, y: 420 };
  const food = { x: 800, y: 300 };
  const money = { x: 640, y: 420 };
  const sleep = { x: 700, y: 620 };
  await place(page, l.icon(0), work);
  await place(page, l.icon(1), food);
  await place(page, l.icon(2), money);
  await place(page, l.icon(3), sleep);
  await connect(page, l.arrow(3), food, target);
  await connect(page, l.arrow(2), work, money);
  await connect(page, l.arrow(2), money, target);
  await connect(page, l.arrow(1), sleep, target);
  await click(page, l.next);
  await onScreen(page, "video");
});

test("uses the researcher's own media and plays icon audio with the question mark", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const image = await uploadMedia(page.request, "fish stock", "image", publicFile("/participant/images/food.png"));
  const iconAudio = await uploadMedia(page.request, "fish audio", "audio", publicFile("/participant/audio/food.m4a"));
  const instructions = await uploadMedia(page.request, "instructions", "audio", publicFile("/participant/audio/practice.mp3"));
  const s = studySettings({ instructionAudio: true, practice: { ...studySettings().practice, activated: false } }, 2);
  s.mapping1!.icons.unshift({ name: "fish stock", image: { link: image.link }, audio: { link: iconAudio.link }, use: true });
  s.mapping1!.audio = { link: instructions.link };
  const id = await createStudy(page.request, s);

  const imageLoaded = page.waitForResponse((r) => r.url().endsWith(image.link) && r.ok());
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await expectPlayed(page, DEFAULT_MEDIA.mappingVideo);
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  await imageLoaded;
  await expectPlayed(page, instructions.link);

  const l = layout(page, "mapping1", 3);
  await click(page, l.question);
  await click(page, l.icon(0));
  await expectPlayed(page, iconAudio.link);
  await click(page, l.replay);
  await expectPlayed(page, instructions.link);

  const fish = { x: 600, y: 350 };
  await place(page, l.icon(0), fish);
  await connect(page, l.arrow(2), fish, l.fixed);
  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  await expectPlayed(page, DEFAULT_MEDIA.thankYouAudio);

  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(1));
  expect(mappingRows(rows)).toEqual(["mapping1,fish stock,Y,2"]);
});

test("the task reminder is an icon next to replay, as large as it, above question and sound, the bin, a border and the arrows (#205, #230, #243)", async ({ page }) => {
  await apiAccount(page.request);
  const s = studySettings({ practice: { ...studySettings().practice, activated: false } }, 2);
  s.mapping1!.reminder = "<p>Connect the icons.</p>";
  const id = await createStudy(page.request, s);
  const tooltip = page.locator('[role="tooltip"]:not([data-state="closed"])');
  const popup = page.getByRole("dialog", { name: "Written task instruction" });
  for (const size of [{ width: 1024, height: 768 }, { width: 1920, height: 1080 }, { width: 1920, height: 600 }, { width: 1280, height: 600 }, { width: 1280, height: 720 }]) {
    await page.setViewportSize(size);
    await page.goto(`${PARTICIPANT}/studies/${id}`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await waitForCanvas(page, "mapping1");
    await popup.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const cs = canvasSettings(size.width, size.height);
    const panel = rightPanelLayout(cs, true);
    const box = (await page.getByRole("button", { name: "View written instructions" }).boundingBox())!;
    // In the right column of the first row, level with replay and as large as it.
    expect(Math.abs(box.x + box.width / 2 - panel.reminder!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.y + box.height / 2 - panel.replay.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.width - panel.iconSize)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.height - panel.iconSize)).toBeLessThanOrEqual(1);
    expect(box.x + box.width).toBeLessThanOrEqual(cs.w);
    // Question moves to the second row, below replay, where the canvas draws it.
    const half = panel.iconSize / 2;
    await expect(async () => {
      expect(await pixelBox(page, "mapping1", { left: panel.question.x - half, top: panel.question.y - half, right: panel.question.x + half, bottom: panel.question.y + half }, "ink")).not.toBeNull();
    }).toPass();
    expect(panel.question.x).toBe(panel.replay.x);
    for (const [name, p] of [["Play audio for an icon", panel.question], ["View written instructions", panel.reminder!]] as const) {
      await page.mouse.move(p.x, p.y);
      await expect(tooltip).toHaveText(name);
      await page.mouse.move(size.width / 2, size.height / 2);
      await expect(tooltip).toHaveCount(0);
    }
    // A click on the icon opens the reminder again.
    await page.getByRole("button", { name: "View written instructions" }).click();
    await expect(popup).toContainText("Connect the icons.");
    await popup.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }

  // The button moves with the canvas when the window is resized, without an animation that makes it lag behind.
  const transition = await page.getByRole("button", { name: "View written instructions" }).evaluate((el) => getComputedStyle(el).transitionProperty);
  for (const property of ["all", "left", "top", "width", "height"]) expect(transition.split(/,\s*/)).not.toContain(property);

  // The replay and question buttons, the bin and the arrow buttons work at their new places.
  const l = layout(page, "mapping1", 3);
  const cs = canvasSettings(1280, 720);
  const panel = rightPanelLayout(cs, true);
  const as = arrowSettings(cs, "mapping1", { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: false, useWeightedArrows: true }, false, true);
  const arrow = (weight: number) => as.positions[as.used.indexOf(weight)]!;
  const a = { x: 500, y: 300 };
  const b = { x: 500, y: 550 };
  await place(page, l.icon(0), a);
  await place(page, l.icon(1), b);
  await connect(page, arrow(-1), b, l.fixed);
  await click(page, panel.bin);
  await click(page, b);
  await connect(page, arrow(2), a, l.fixed);
  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(1));
  expect(mappingRows(rows)).toEqual(["mapping1,A,Y,2"]);
});

test("a Mapping screen without a task reminder starts the right panel with replay and question at the top (#230)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: { ...studySettings().practice, activated: false } }, 2));
  const tooltip = page.locator('[role="tooltip"]:not([data-state="closed"])');
  for (const size of [{ width: 1024, height: 768 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(size);
    await page.goto(`${PARTICIPANT}/studies/${id}`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await waitForCanvas(page, "mapping1");
    await expect(page.getByRole("button", { name: "View written instructions" })).toHaveCount(0);

    const cs = canvasSettings(size.width, size.height);
    const panel = rightPanelLayout(cs);
    const half = panel.iconSize / 2;
    const around = (p: XY) => ({ left: p.x - half, top: p.y - half, right: p.x + half, bottom: p.y + half });
    // Nothing is drawn in the right panel above replay and question, and both are drawn at the top.
    await expect(async () => {
      const top = await pixelBox(page, "mapping1", { left: cs.w - cs.rightSideWidth + 2, top: 0, right: cs.w, bottom: panel.divider.top - 2 }, "ink");
      expect(top).not.toBeNull();
      expect(top!.top).toBeGreaterThanOrEqual(panel.replay.y - half - 1);
      expect(top!.top).toBeLessThan(panel.replay.y);
      for (const p of [panel.replay, panel.question]) expect(await pixelBox(page, "mapping1", around(p), "ink")).not.toBeNull();
    }).toPass();
    for (const [name, p] of [["Replay audio instructions", panel.replay], ["Play audio for an icon", panel.question]] as const) {
      await page.mouse.move(p.x, p.y);
      await expect(tooltip).toHaveText(name);
      await page.mouse.move(size.width / 2, size.height / 2);
      await expect(tooltip).toHaveCount(0);
    }
  }
});

test("the soft borders of the panels, also next to the hands, are drawn across the panel where the layout puts them (#205, #230, #399)", async ({ page }) => {
  await apiAccount(page.request);
  const s = studySettings({ practice: { ...studySettings().practice, activated: false } }, 2);
  const plain = await createStudy(page.request, s);
  const withReminder = await createStudy(page.request, { ...s, topic: "With reminder", mapping1: { ...s.mapping1!, reminder: "<p>Connect the icons.</p>" } });
  for (const [id, reminder] of [[plain, false], [withReminder, true]] as const) {
    await page.goto(`${PARTICIPANT}/studies/${id}`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await waitForCanvas(page, "mapping1");
    const cs = canvasSettings(1280, 720);
    const { divider: functions, handDivider } = rightPanelLayout(cs, reminder);
    // Per row around the border: how much of the panel's width has the border's grey rather than the panel's.
    for (const divider of [functions, handDivider, leftPanelDivider(cs)])
      await expect(async () => {
        const rows = await page.locator('[data-screen="mapping1"] canvas.lower-canvas').evaluate((el: HTMLCanvasElement, d) => {
          const scale = el.width / el.clientWidth;
          const ctx = el.getContext("2d")!;
          return Array.from({ length: 11 }, (_, i) => {
            const y = Math.round((d.top - 5 + i) * scale);
            const { data } = ctx.getImageData(Math.round(d.left * scale), y, Math.round(d.width * scale), 1);
            let border = 0;
            for (let x = 0; x < data.length; x += 4) if (data[x]! < 225 && data[x]! > 180 && data[x] === data[x + 1] && data[x] === data[x + 2]) border++;
            return { y: y / scale, share: border / (data.length / 4) };
          });
        }, divider);
        const drawn = rows.filter((r) => r.share > 0.9);
        expect(drawn.length, JSON.stringify(rows)).toBeGreaterThanOrEqual(1);
        expect(drawn.length).toBeLessThanOrEqual(2);
        for (const r of drawn) expect(Math.abs(r.y - divider.top)).toBeLessThanOrEqual(1);
        for (const r of rows.filter((r) => Math.abs(r.y - divider.top) >= 3)) expect(r.share).toBeLessThan(0.1);
      }).toPass();
  }
});

test("a new session starts with only the fixed icon on the canvas, also when a regular icon has its image and name (#209)", async ({ page }) => {
  await apiAccount(page.request);
  const fixed = await uploadMedia(page.request, "agricultural profitability", "image", publicFile("/participant/images/money.png"));
  const other = await uploadMedia(page.request, "land tenure formalization", "image", publicFile("/participant/images/work.png"));
  const s = studySettings({ practice: { ...studySettings().practice, activated: false } }, 16);
  s.mapping1!.fixedIcon = { image: { link: fixed.link }, position: "bottom-left", movable: false };
  s.mapping1!.icons[1] = { name: other.name, image: { link: other.link }, use: true };
  const id = await createStudy(page.request, s);
  // Study creation refuses the fixed icon's image as an icon since #272, so the study is served as one saved before it.
  await page.route((url) => url.pathname === "/api/session-data" && url.searchParams.get("study-id") === id, async (route) => {
    const plain = await route.fetch({ headers: { ...route.request().headers(), "accept-encoding": "identity" } });
    const study = (await plain.json()) as { mapping1: { icons: unknown[] } };
    const icons = [{ name: fixed.name, image: fixed.link, audio: "", label: "" }, ...study.mapping1.icons.slice(1)];
    await route.fulfill({ json: { ...study, mapping1: { ...study.mapping1, icons } } });
  });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");

  const l = layout(page, "mapping1", 16, undefined, "bottom-left");
  const cs = canvasSettings(1280, 720);
  const half = l.iconSize / 2 + 2;
  const around = (p: XY) => ({ left: p.x - half, top: p.y - half, right: p.x + half, bottom: p.y + half });
  await expect(async () => {
    // Both regular icons are in the left panel, and the drawing area holds the fixed icon only.
    for (const i of [0, 1]) expect(await pixelBox(page, "mapping1", around(l.icon(i)), "ink")).not.toBeNull();
    const drawn = await pixelBox(page, "mapping1", { left: cs.leftSideWidth + 2, top: 0, right: cs.w - cs.rightSideWidth - 2, bottom: cs.h }, "notWhite");
    const box = around(l.fixed);
    expect(drawn).not.toBeNull();
    expect(drawn!.left).toBeGreaterThanOrEqual(box.left);
    expect(drawn!.right).toBeLessThanOrEqual(box.right);
    expect(drawn!.top).toBeGreaterThanOrEqual(box.top);
    expect(drawn!.bottom).toBeLessThanOrEqual(box.bottom);
  }).toPass();
});

test("the fixed icon stays in place, can't be deleted and can sit in the centre", async ({ page }) => {
  await apiAccount(page.request);
  const s = studySettings({ practice: { ...studySettings().practice, activated: false } }, 2);
  s.mapping1!.fixedIcon.position = "center";
  const id = await createStudy(page.request, s);
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");

  const l = layout(page, "mapping1", 2, undefined, "center");
  // Selecting the fixed icon and clicking elsewhere does not move it; the bin does not remove it.
  await click(page, l.fixed);
  await click(page, { x: 450, y: 600 });
  await click(page, l.bin);
  await click(page, l.fixed);

  const a = { x: 450, y: 200 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(1), a, l.fixed);
  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(1));
  expect(mappingRows(rows)).toEqual(["mapping1,A,Y,1"]);
  // The place of the fixed icon is not exported (#202).
  expect(rows[0]).not.toContain("Icon_X");
});

test("a movable fixed icon moves like the other icons, keeps its arrows, and can't be deleted", async ({ page }) => {
  await apiAccount(page.request);
  const s = studySettings({ practice: { ...studySettings().practice, activated: false } }, 2);
  s.mapping1!.fixedIcon = { ...s.mapping1!.fixedIcon, position: "top-left", movable: true };
  const id = await createStudy(page.request, s);
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");

  const l = layout(page, "mapping1", 2, undefined, "top-left");
  const a = { x: 700, y: 200 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(1), a, l.fixed);
  const moved = { x: 800, y: 550 };
  await drag(page, l.fixed, moved);
  await click(page, l.bin);
  await click(page, moved);

  // After a resize the icon keeps its place relative to the drawing area, like the other icons.
  const relative = relativeToMappingArea(canvasSettings(1280, 720), moved);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect.poll(() => page.locator('[data-screen="mapping1"] canvas.lower-canvas').evaluate((c) => c.clientWidth)).toBe(1024);
  const cs = canvasSettings(1024, 768);
  const at = (p: XY) => ({ x: cs.leftSideWidth + p.x * cs.availableWidth, y: p.y * cs.h });
  const n = layout(page, "mapping1", 2, undefined, "top-left");
  const b = { x: 450, y: 600 };
  await place(page, n.icon(1), b);
  await connect(page, n.arrow(-2), b, at(relative));
  await click(page, n.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();

  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(2));
  expect(mappingRows(rows)).toEqual(["mapping1,A,Y,1", "mapping1,B,Y,-2"]);
  expect(rows[0]).not.toContain("Icon_X");
});

test("a Mapping screen without fixed icon only has the study's icons", async ({ page }) => {
  await apiAccount(page.request);
  const s = studySettings({ practice: { ...studySettings().practice, activated: false } }, 2);
  s.mapping1!.fixedIcon.image = { link: "" };
  const id = await createStudy(page.request, s);
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");

  const l = layout(page, "mapping1", 2);
  const a = { x: 450, y: 250 };
  const b = { x: 750, y: 450 };
  await place(page, l.icon(0), a);
  await place(page, l.icon(1), b);
  // Where the fixed icon would be there is nothing to connect to.
  await connect(page, l.arrow(3), a, l.fixed);
  await connect(page, l.arrow(-3), a, b);
  await click(page, l.next);
  await submit(page);
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(1));
  expect(mappingRows(rows)).toEqual(["mapping1,A,B,-3"]);
});

test("icon names with hyphens, commas and quotes reach the export intact", async ({ page }) => {
  await apiAccount(page.request);
  const s = studySettings({ practice: { ...studySettings().practice, activated: false } }, 2);
  s.mapping1!.icons[0]!.name = "self-efficacy";
  s.mapping1!.icons[1]!.name = 'fish "stock", sea';
  const id = await createStudy(page.request, s);
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");

  const l = layout(page, "mapping1", 2);
  const a = { x: 450, y: 250 };
  const b = { x: 750, y: 450 };
  await place(page, l.icon(0), a);
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(-2), a, b);
  await connect(page, l.arrow(1), b, a);
  await click(page, l.next);
  await submit(page);

  // Completed follows once the total duration is uploaded, which can come after the model.
  const rows = await exportRows(page.request, id, (r) => expect(r.filter((x) => x.includes(",mapping1,") && /,yes,[^,]+$/.test(x))).toHaveLength(2));
  expect(rows.filter((r) => r.includes(",mapping1,")).map((r) => r.split(",mapping1,")[1]!.replace(/^[^,]*,[^,]*,/, "").replace(/,(yes|no),[^,]*$/, ",$1"))).toEqual([
    'self-efficacy,"fish ""stock"", sea",-2,yes',
    '"fish ""stock"", sea",self-efficacy,1,yes',
  ]);
});

test("an icon's label shows on hover and keyboard focus, in the left panel and on the canvas, and stays in view", async ({ page }) => {
  await apiAccount(page.request);
  const s = studySettings({ practice: { ...studySettings().practice, activated: false } }, 3);
  const long = "The amount of fish that can be caught each year without the stock getting smaller over time".padEnd(100, ".");
  s.mapping1!.icons[0]!.label = "Fish stock";
  s.mapping1!.icons[2]!.label = long;
  const id = await createStudy(page.request, s);
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");

  const l = layout(page, "mapping1", 3);
  // A closed tooltip stays in the page until its fade-out ends.
  const tooltip = page.locator('[role="tooltip"]:not([data-state="closed"])');

  await expect(page.getByRole("img", { name: "Fish stock" })).toBeAttached();
  await page.keyboard.press("Tab");
  await expect(tooltip).toHaveText("Fish stock");
  await page.keyboard.press("Tab");
  await expect(tooltip).toHaveText(long);
  const box = (await tooltip.boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(box.y + box.height).toBeLessThanOrEqual(height);
  // Wrapped over more than one line.
  expect(box.height).toBeGreaterThan(40);
  await page.keyboard.press("Escape");
  await expect(tooltip).toHaveCount(0);

  await page.mouse.move(l.icon(0).x, l.icon(0).y);
  await expect(tooltip).toHaveText("Fish stock");
  // Without a label there is no tooltip, not even the icon's name.
  await page.mouse.move(l.icon(1).x, l.icon(1).y);
  await expect(tooltip).toHaveCount(0);

  const a = { x: 450, y: 250 };
  await place(page, l.icon(0), a);
  await page.mouse.move(700, 500);
  await expect(tooltip).toHaveCount(0);
  await page.mouse.move(a.x, a.y);
  await expect(tooltip).toHaveText("Fish stock");
  await expect(tooltip).toBeInViewport();
});

test("the new concept form appears only once the icons are in place", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: { ...studySettings().practice, activated: false }, customIcons: true }, 2));
  let release = () => {};
  const imagesHeld = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/participant/images/**", async (route) => {
    await imagesHeld;
    await route.fallback();
  });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.locator('[data-screen="mapping1"]')).toBeVisible();
  // Give a form that shows too early the time to appear.
  await page.waitForTimeout(500);
  await expect(page.getByLabel("Create New Concept")).toHaveCount(0);
  release();
  await waitForCanvas(page, "mapping1");
  await expect(page.getByLabel("Create New Concept")).toBeVisible();
});

test("on a phone held horizontally the new concept form stays in its row, above the icons (#406)", async ({ page }) => {
  await page.setViewportSize({ width: 734, height: 343 });
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: { ...studySettings().practice, activated: false }, customIcons: true }, 16));
  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");

  const form = (await page.locator(".new-concept").boundingBox())!;
  for (const field of [page.getByLabel("Create New Concept"), page.getByRole("button", { name: "Add concept" })]) {
    const box = (await field.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(form.y);
    expect(box.y + box.height).toBeLessThanOrEqual(form.y + form.height);
  }
});

test("participants add, connect, move and delete their own concepts, which are marked in the export", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: { ...studySettings().practice, activated: false }, customIcons: true }, 2));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");

  const l = layout(page, "mapping1", 2, undefined, undefined, true);
  const box = page.locator(".new-concept");
  await expect(box.getByText("Create New Concept")).toBeVisible();
  const input = page.getByLabel("Create New Concept");
  const add = page.getByRole("button", { name: "Add concept" });
  await expect(add).toBeDisabled();

  const own = 'my "own", idea-1';
  await input.fill(own);
  await input.press("Enter");
  await expect(input).toHaveValue("");
  const first = freeSpot(l.cs, l.fs.iconSize, l.fs.minIconDistance, [l.fixed]);
  // An icon's name can't be used again, whatever its case.
  await input.fill(own.toUpperCase());
  await add.click();
  await expect(page.getByRole("alert")).toHaveText("This name is already used. Please choose another name.");
  await input.fill("School");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await add.click();
  const second = freeSpot(l.cs, l.fs.iconSize, l.fs.minIconDistance, [l.fixed, first]);

  const a = { x: 450, y: 150 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(2), a, first);
  await connect(page, l.arrow(-1), first, l.fixed);
  await connect(page, l.arrow(1), second, l.fixed);
  // The concept moves like an icon, keeping its arrows; the bin deletes the other with its arrow.
  const moved = { x: first.x, y: 600 };
  await drag(page, first, moved);
  await click(page, l.bin);
  await click(page, second);
  await connect(page, l.arrow(3), second, a);
  await connect(page, l.arrow(1), moved, a);
  await click(page, l.next);
  await submit(page);

  const rows = await exportRows(page.request, id, (r) => expect(r.filter((x) => x.includes(",mapping1,") && /,yes,(yes|no),(yes|no),[^,]+$/.test(x))).toHaveLength(3));
  const columns = rows
    .filter((r) => r.includes(",mapping1,"))
    .map((r) => r.split(",mapping1,")[1]!.replace(/^[^,]*,[^,]*,/, "").replace(/,[^,]*$/, ""));
  // From, To, Weight, Completed, From_Custom, To_Custom.
  expect(columns).toEqual(['A,"my ""own"", idea-1",2,yes,no,yes', '"my ""own"", idea-1",Y,-1,yes,yes,no', '"my ""own"", idea-1",A,1,yes,yes,no']);
});

test("a placed icon leaves its slot empty, and several concepts in a row each get a box the size of an icon (#25)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: { ...studySettings().practice, activated: false }, customIcons: true }, 2));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");

  const l = layout(page, "mapping1", 2, undefined, undefined, true);
  const around = (p: XY, half = l.iconSize / 2 + 2) => ({ left: p.x - half, top: p.y - half, right: p.x + half, bottom: p.y + half });
  await expect.poll(() => pixelBox(page, "mapping1", around(l.icon(0)), "ink")).not.toBeNull();
  const a = { x: 450, y: 600 };
  await place(page, l.icon(0), a);
  await expect.poll(() => pixelBox(page, "mapping1", around(l.icon(0)), "ink")).toBeNull();
  expect(await pixelBox(page, "mapping1", around(l.icon(1)), "ink")).not.toBeNull();

  const input = page.getByLabel("Create New Concept");
  const spots: XY[] = [];
  for (const name of ["School", "Family", "Weather"]) {
    await input.fill(name);
    await input.press("Enter");
    await expect(input).toHaveValue("");
    await expect(page.getByRole("alert")).toHaveCount(0);
    spots.push(freeSpot(l.cs, l.fs.iconSize, l.fs.minIconDistance, [l.fixed, a, ...spots]));
    // Measured while the first is alone, since the next ones may touch it: the box with its dark border.
    if (spots.length === 1) {
      await expect(async () => {
        const box = await pixelBox(page, "mapping1", around(spots[0]!, l.iconSize), "dark");
        expect(box).not.toBeNull();
        expect(Math.abs(box!.width - l.iconSize)).toBeLessThanOrEqual(0.1 * l.iconSize);
        expect(Math.abs(box!.height - l.iconSize)).toBeLessThanOrEqual(0.1 * l.iconSize);
      }).toPass();
    }
  }
  for (const [i, spot] of spots.entries()) await connect(page, l.arrow(i + 1), spot, l.fixed);
  await click(page, l.next);
  await submit(page);
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(3));
  expect(mappingRows(rows)).toEqual(["mapping1,School,Y,1", "mapping1,Family,Y,2", "mapping1,Weather,Y,3"]);
});

test("icons can be moved, not dropped too close or outside, and the bin returns them without their arrows", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: { ...studySettings().practice, activated: false } }, 4));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");

  const l = layout(page, "mapping1", 4);
  const first = { x: 450, y: 150 };
  const moved = { x: 450, y: 450 };
  const b = { x: 750, y: 150 };
  const c = { x: 750, y: 600 };
  await place(page, l.icon(0), first);
  await drag(page, first, moved);
  await place(page, l.icon(1), b);
  await place(page, l.icon(2), c);
  // D can't go right next to B, nor below the bottom edge of the canvas.
  const nextToB = { x: b.x, y: b.y + 0.75 * l.iconSize };
  const belowEdge = { x: 600, y: 715 };
  await place(page, l.icon(3), nextToB);
  await place(page, l.icon(3), belowEdge);

  await connect(page, l.arrow(1), moved, l.fixed);
  // Nothing is at A's old position any more.
  await connect(page, l.arrow(3), first, b);
  await connect(page, l.arrow(2), c, l.fixed);
  await connect(page, l.arrow(3), c, b);
  // The bin puts C back in the left panel and removes both its arrows.
  await click(page, l.bin);
  await click(page, c);
  // D never landed on those spots, so no arrow can start there.
  await connect(page, l.arrow(-1), nextToB, l.fixed);
  await connect(page, l.arrow(-2), belowEdge, l.fixed);
  await click(page, l.next);
  await submit(page);

  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r).length).toBeGreaterThan(0));
  expect(mappingRows(rows)).toEqual(["mapping1,A,Y,1"]);
});

test("Mapping screen 2 and double-headed arrows end up in the export", async ({ page }) => {
  await apiAccount(page.request);
  const base = studySettings({ practice: { ...studySettings().practice, activated: false }, doubleHeadedArrows: true, negativeArrows: false, positiveArrows: true }, 2);
  const id = await createStudy(page.request, { ...base, mapping2: { ...base.mapping1!, icons: base.mapping1!.icons.slice(0, 2) } });
  const flags = { usePositiveArrows: true, useNegativeArrows: false, useDoubleHeadedArrows: true, useWeightedArrows: true };
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 2, flags);
  expect(l.arrowWeights).toEqual([3, 2, 1, 0]);
  const a = { x: 500, y: 300 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(0), a, l.fixed);
  await click(page, l.next);

  await onScreen(page, "video");
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping2");
  const b = { x: 500, y: 500 };
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(3), b, l.fixed);
  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();

  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(2));
  expect(mappingRows(rows)).toEqual(["mapping1,A,Y,0", "mapping2,B,Y,3"]);
});

test("without weighted arrows only strength 1 is offered, and the fixed icon is exported by its upload name", async ({ page }) => {
  await apiAccount(page.request);
  const tree = await uploadMedia(page.request, "tree cover", "image", publicFile("/participant/images/food.png"));
  const base = studySettings(
    { practice: { ...studySettings().practice, activated: false }, positiveArrows: true, negativeArrows: true, doubleHeadedArrows: true, weightedArrows: false, barChart: null },
    3,
  );
  const id = await createStudy(page.request, { ...base, mapping1: { ...base.mapping1!, fixedIcon: { ...base.mapping1!.fixedIcon, image: { link: tree.link } } } });
  const flags = { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: true, useWeightedArrows: false };
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 3, flags);
  expect(l.arrowWeights).toEqual([1, 0, -1]);
  const spots = [
    { x: 500, y: 200 },
    { x: 500, y: 350 },
    { x: 500, y: 500 },
  ];
  for (const [i, spot] of spots.entries()) await place(page, l.icon(i), spot);
  for (const [i, weight] of [1, 0, -1].entries()) await connect(page, l.arrow(weight), spots[i]!, l.fixed);
  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();

  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(3));
  expect(mappingRows(rows)).toEqual(["mapping1,A,tree cover,1", "mapping1,B,tree cover,0", "mapping1,C,tree cover,-1"]);
});

test("skips the practice when set, the previous buttons lead back and Submit can be cancelled", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const base = studySettings({ practice: { ...studySettings().practice, activated: false } }, 2);
  const id = await createStudy(page.request, { ...base, mapping2: { ...base.mapping1!, video: { link: DEFAULT_MEDIA.barChartVideo } } });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  // No introduction video and Practice task: straight to the video of Mapping screen 1.
  await expectPlayed(page, DEFAULT_MEDIA.mappingVideo);
  expect(await played(page)).not.toContain(DEFAULT_MEDIA.introductionVideo);
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 2);

  await click(page, l.previous);
  await onScreen(page, "video");
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();

  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await onScreen(page, "mapping1");
  await click(page, l.next);
  await expectPlayed(page, DEFAULT_MEDIA.barChartVideo);
  await page.getByRole("button", { name: "Previous" }).click();
  await onScreen(page, "mapping1");
  await click(page, l.next);
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping2");
  await click(page, l.next);
  await cancelSubmit(page);
  await onScreen(page, "mapping2");
  await click(page, l.next);
  await submit(page);

  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  await expect(page.getByRole("button", { name: "Go Back" })).toHaveCount(0);
});

test("the consent screen links to the external consent page and Decline opens it", async ({ page }) => {
  await apiAccount(page.request);
  await page.route("https://consent.example.org/**", (route) => route.fulfill({ contentType: "text/html", body: "<h1>External consent form</h1>" }));
  const id = await createStudy(page.request, studySettings({ consentLink: "https://consent.example.org/form" }));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("link", { name: "Link to external consent page" })).toHaveAttribute("href", "https://consent.example.org/form");
  await page.getByRole("button", { name: "Decline" }).click();
  await expect(page.getByRole("heading", { name: "External consent form" })).toBeVisible();
});

test("links saved without https:// before #198, as in a study downloaded to a device, still open the external page", async ({ page }) => {
  await apiAccount(page.request);
  await page.route("https://consent.example.org/**", (route) => route.fulfill({ contentType: "text/html", body: "<h1>External consent form</h1>" }));
  const id = await createStudy(page.request, studySettings());
  // The API makes the links absolute now, so the study is served as it was stored before.
  await page.route((url) => url.pathname === "/api/session-data" && url.searchParams.get("study-id") === id, async (route) => {
    // Uncompressed: Firefox hands Playwright the compressed body of the API (#69).
    const plain = await route.fetch({ headers: { ...route.request().headers(), "accept-encoding": "identity" } });
    const study = (await plain.json()) as Record<string, unknown>;
    await route.fulfill({ json: { ...study, consentLink: "consent.example.org/form", useConsent: true } });
  });
  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("link", { name: "Link to external consent page" })).toHaveAttribute("href", "https://consent.example.org/form");
  await page.getByRole("button", { name: "Decline" }).click();
  await expect(page.getByRole("heading", { name: "External consent form" })).toBeVisible();
});

test("a link without https:// in a task reminder shows as https:// and opens the page in a new tab (#198)", async ({ page, context }) => {
  await apiAccount(page.request);
  await context.route("https://www.example.org/**", (route) => route.fulfill({ contentType: "text/html", body: "<h1>Example page</h1>" }));
  const s = studySettings({ practice: { ...studySettings().practice, activated: false } }, 2);
  s.mapping1!.reminder = '<p>Read <a href="www.example.org">the background</a> first.</p>';
  const id = await createStudy(page.request, s);

  const reminderLink = async () => {
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await waitForCanvas(page, "mapping1");
    const link = page.getByRole("dialog", { name: "Written task instruction" }).getByRole("link", { name: "the background" });
    await expect(link).toHaveAttribute("href", "https://www.example.org");
    await expect(link).toHaveAttribute("target", "_blank");
    return link;
  };

  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  const popup = page.waitForEvent("popup");
  await (await reminderLink()).click();
  await expect((await popup).getByRole("heading", { name: "Example page" })).toBeVisible();
  await onScreen(page, "mapping1");

  // A reminder saved before the API made its links absolute.
  await page.route((url) => url.pathname === "/api/session-data" && url.searchParams.get("study-id") === id, async (route) => {
    const plain = await route.fetch({ headers: { ...route.request().headers(), "accept-encoding": "identity" } });
    const study = (await plain.json()) as { mapping1: Record<string, unknown> };
    await route.fulfill({ json: { ...study, mapping1: { ...study.mapping1, reminder: '<p>Read <a href="www.example.org">the background</a> first.</p>' } } });
  });
  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await reminderLink();
});

test("instruction audio is off in a study that doesn't play it automatically; the participant's sound button turns it on for the rest of the session", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ instructionAudio: false }));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  const sound = page.getByRole("button", { name: "Sound" });
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(sound).toHaveCount(0);
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "practiceMapping");
  await expect(sound).toBeVisible();
  expect(await played(page)).not.toContain(DEFAULT_MEDIA.introductionAudio);
  expect(await played(page)).not.toContain(DEFAULT_MEDIA.practiceAudio);

  await sound.click();
  await expectPlayed(page, DEFAULT_MEDIA.practiceAudio);
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  // A reload stays on the screen (#27) and keeps the choice.
  await page.reload();
  await waitForCanvas(page, "practiceMapping");
  await expectPlayed(page, DEFAULT_MEDIA.practiceAudio);
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await waitForCanvas(page, "practiceMapping");
  expect(await played(page)).toEqual([]);
});

test("the consent audio plays on the consent page, following the instruction audio setting and the sound button (#366)", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const consent = await uploadMedia(page.request, "consent sound", "audio", publicFile(DEFAULT_MEDIA.thankYouAudio));
  const s = studySettings({ consentText: "<p>Do you agree to take part?</p>", consentAudio: { link: consent.link } });
  const automatic = await createStudy(page.request, { ...s, topic: "Automatic", instructionAudio: true });
  const byHand = await createStudy(page.request, { ...s, topic: "By hand", instructionAudio: false });
  const sound = page.getByRole("button", { name: "Sound" });

  await page.goto(`${PARTICIPANT}/studies/${automatic}`);
  await expectPlayed(page, DEFAULT_MEDIA.introductionAudio);
  expect(await played(page)).not.toContain(consent.link);
  await page.getByRole("button", { name: "Start" }).click();
  await expectPlayed(page, consent.link);
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Accept" }).click();
  await onScreen(page, "video");
  await expectPlayed(page, DEFAULT_MEDIA.introductionVideo);
  await page.getByRole("button", { name: "Previous" }).click();
  await onScreen(page, "consent");
  await expectPlayed(page, consent.link);

  // Not automatic: the participant turns it on, and turning it on again plays it from the start.
  await page.goto(`${PARTICIPANT}/studies/${byHand}`);
  await page.getByRole("button", { name: "Start" }).click();
  await onScreen(page, "consent");
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  expect(await played(page)).toEqual([]);
  await sound.click();
  await expectPlayed(page, consent.link);
  await sound.click();
  await sound.click();
  expect(await played(page)).toEqual([consent.link, consent.link]);
});

test("when the browser blocks the consent audio after a reload, the sound button shows off and a tap plays it (#366)", async ({ page }) => {
  await spyOnMedia(page, { blockFirst: true });
  await apiAccount(page.request);
  const consent = await uploadMedia(page.request, "consent sound", "audio", publicFile(DEFAULT_MEDIA.thankYouAudio));
  const id = await createStudy(page.request, studySettings({ instructionAudio: true, consentText: "<p>Do you agree to take part?</p>", consentAudio: { link: consent.link } }));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await onScreen(page, "consent");
  await page.reload();
  await onScreen(page, "consent");
  const sound = page.getByRole("button", { name: "Sound" });
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("status").filter({ hasText: SOUND_BLOCKED })).toBeVisible();
  expect(await played(page)).toEqual([]);
  await sound.click();
  await expectPlayed(page, consent.link);
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(SOUND_BLOCKED)).toHaveCount(0);
});

test("without consent audio the consent page has no sound button and plays nothing (#366)", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ instructionAudio: true, consentText: "<p>Do you agree to take part?</p>" }));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await expectPlayed(page, DEFAULT_MEDIA.introductionAudio);
  await page.getByRole("button", { name: "Start" }).click();
  await onScreen(page, "consent");
  await expect(page.getByRole("button", { name: "Sound" })).toHaveCount(0);
  expect(await played(page)).toEqual([DEFAULT_MEDIA.introductionAudio]);
});

test("on the welcome page the sound button has room below it instead of sitting at the bottom edge", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings());
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  const box = (await page.getByRole("button", { name: "Sound" }).boundingBox())!;
  expect(page.viewportSize()!.height - (box.y + box.height)).toBeGreaterThan(box.height / 2);
});

test("the sound button sits next to the bin below replay and question, all four the same size in two columns", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ practice: { ...studySettings().practice, activated: false } }));
  for (const size of [{ width: 1024, height: 768 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(size);
    await page.goto(`${PARTICIPANT}/studies/${id}`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await waitForCanvas(page, "mapping1");
    const box = (await page.getByRole("button", { name: "Sound" }).boundingBox())!;
    const cs = canvasSettings(size.width, size.height);
    const l = layout(page, "mapping1", 3);
    expect(box.x).toBeGreaterThan(cs.w - cs.rightSideWidth);
    expect(box.x + box.width).toBeLessThanOrEqual(cs.w);
    const { iconSize } = rightPanelLayout(cs);
    // Below replay, level with the bin, and as large as the icons drawn next to it.
    expect(Math.abs(box.x + box.width / 2 - l.replay.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.y + box.height / 2 - l.bin.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.width - iconSize)).toBeLessThanOrEqual(1);
    expect(box.y).toBeGreaterThan(l.replay.y + iconSize / 2);
    expect(l.bin.x).toBe(l.question.x);
    // The bin is drawn in its slot, at the same size; just around the slot, as the border lies right below it.
    const half = iconSize * 0.6;
    await expect(async () => {
      const bin = await pixelBox(page, "mapping1", { left: l.bin.x - half, top: l.bin.y - half, right: l.bin.x + half, bottom: l.bin.y + half }, "ink");
      expect(bin).not.toBeNull();
      expect(bin!.width).toBeLessThanOrEqual(iconSize + 1);
      expect(bin!.height).toBeLessThanOrEqual(iconSize + 1);
    }).toPass();
  }
});

test("the FAQ button is an icon next to question, below replay and the Task reminder and above sound and the bin, a border and the arrows (#230, #243)", async ({ page }) => {
  await apiAccount(page.request);
  const settings = studySettings({ practice: { ...studySettings().practice, activated: false } });
  settings.mapping1 = { ...settings.mapping1!, reminder: "<p>Draw what you think.</p>", faq: [{ question: "Can I remove an icon?", answer: "<p>Use the bin.</p>" }] };
  const id = await createStudy(page.request, settings);
  for (const size of [{ width: 1024, height: 768 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(size);
    await page.goto(`${PARTICIPANT}/studies/${id}`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await waitForCanvas(page, "mapping1");
    // The task reminder opens with the screen.
    await page.getByRole("dialog", { name: "Written task instruction" }).getByRole("button", { name: "Close" }).click();
    await page.clock.fastForward(1000);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const cs = canvasSettings(size.width, size.height);
    const panel = rightPanelLayout(cs, true, true);
    const reminder = (await page.getByRole("button", { name: "View written instructions" }).boundingBox())!;
    const faq = (await page.getByRole("button", { name: "FAQ", exact: true }).boundingBox())!;
    const sound = (await page.getByRole("button", { name: "Sound" }).boundingBox())!;
    for (const box of [reminder, faq, sound]) {
      expect(box.x).toBeGreaterThan(cs.w - cs.rightSideWidth);
      expect(box.x + box.width).toBeLessThanOrEqual(cs.w);
      expect(box.y + box.height).toBeLessThan(panel.divider.top);
    }
    // Replay and the reminder in the first row; question and the FAQ in the second; sound and the bin in the third.
    expect(Math.abs(faq.y + faq.height / 2 - panel.question.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(faq.x + faq.width / 2 - panel.reminder!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(faq.width - reminder.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(reminder.y + reminder.height / 2 - panel.replay.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(reminder.x + reminder.width / 2 - panel.reminder!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(sound.y + sound.height / 2 - panel.bin.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(sound.x + sound.width / 2 - panel.replay.x)).toBeLessThanOrEqual(1);
    expect(panel.bin.x).toBe(panel.reminder!.x);
    expect(panel.bin.y).toBeGreaterThan(panel.question.y + panel.iconSize / 2);
    expect(panel.bin.y + panel.iconSize / 2).toBeLessThan(panel.divider.top);
    const as = arrowSettings(cs, "mapping1", { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: false, useWeightedArrows: true }, false, true, true);
    expect(as.positions[0]!.y).toBeGreaterThan(panel.bin.y + panel.iconSize / 2);
    expect(as.positions.at(-1)!.y).toBeLessThan(cs.h - cs.buttonSize);
  }

  // The arrow buttons below the three rows of icons draw arrows.
  const l = layout(page, "mapping1", 3);
  const cs = canvasSettings(1920, 1080);
  const as = arrowSettings(cs, "mapping1", { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: false, useWeightedArrows: true }, false, true, true);
  const icon = { x: 900, y: 500 };
  await place(page, l.icon(0), icon);
  await connect(page, as.positions[as.used.indexOf(2)]!, icon, l.fixed);
  await click(page, l.next);
  await submit(page);
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(1));
  expect(mappingRows(rows)[0]).toMatch(/,Y,2$/);
});

test("after closing the FAQ the participant places an icon and draws an arrow (#29)", async ({ page }) => {
  await apiAccount(page.request);
  const settings = studySettings({ practice: { ...studySettings().practice, activated: false } }, 2);
  settings.mapping1 = { ...settings.mapping1!, faq: [{ question: "Can I remove an icon?", answer: "<p>Use the bin.</p>" }] };
  const id = await createStudy(page.request, settings);
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");

  const faq = page.getByRole("dialog", { name: "Frequently asked questions" });
  await page.getByRole("button", { name: "FAQ", exact: true }).click();
  await expect(faq).toBeVisible();
  // The opening animation runs on the fake clock.
  await page.clock.fastForward(1000);
  // At the top with some room above it, so opening an answer leaves the question where it is.
  const top = (await faq.boundingBox())!.y;
  expect(top).toBeGreaterThan(20);
  expect(top).toBeLessThan(720 / 4);
  const question = faq.getByText("Can I remove an icon?");
  const before = (await question.boundingBox())!;
  await question.click();
  await expect(faq.getByText("Use the bin.")).toBeVisible();
  expect((await question.boundingBox())!.y).toBeCloseTo(before.y, 0);
  // The question is bold, so it stands apart from its answer (#276).
  const weight = (text: string) => faq.getByText(text).evaluate((e) => Number(getComputedStyle(e).fontWeight));
  expect(await weight("Can I remove an icon?")).toBeGreaterThanOrEqual(600);
  expect(await weight("Use the bin.")).toBeLessThan(600);
  // A second click in the same place closes the answer again.
  await page.mouse.click(before.x + before.width / 2, before.y + before.height / 2);
  await expect(faq.getByText("Use the bin.")).toBeHidden();
  await faq.getByRole("button", { name: "Close" }).click();
  // The closing animation runs on the fake clock; until it ends the dialog covers the canvas.
  await page.clock.fastForward(1000);
  await expect(faq).toBeHidden();

  const cs = canvasSettings(1280, 720);
  const as = arrowSettings(cs, "mapping1", { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: false, useWeightedArrows: true }, false, false, true);
  const l = layout(page, "mapping1", 2);
  const a = { x: 600, y: 300 };
  await place(page, l.icon(0), a);
  await connect(page, as.positions[as.used.indexOf(2)]!, a, l.fixed);
  await click(page, l.next);
  await submit(page);
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(1));
  expect(mappingRows(rows)).toEqual(["mapping1,A,Y,2"]);
});

test("each button in the right panel shows its label on hover and is named by it, and the label stays in the right panel", async ({ page }) => {
  await apiAccount(page.request);
  const settings = studySettings({ practice: { ...studySettings().practice, activated: false } });
  settings.mapping1 = { ...settings.mapping1!, reminder: "<p>Draw what you think.</p>", faq: [{ question: "Can I remove an icon?", answer: "<p>Use the bin.</p>" }] };
  const id = await createStudy(page.request, settings);
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  await page.getByRole("dialog", { name: "Written task instruction" }).getByRole("button", { name: "Close" }).click();
  await page.clock.fastForward(1000);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const { width, height } = page.viewportSize()!;
  const cs = canvasSettings(width, height);
  const panel = rightPanelLayout(cs, true, true);
  const as = arrowSettings(cs, "mapping1", { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: false, useWeightedArrows: true }, false, true, true);
  const centre = async (name: string) => {
    const box = (await page.getByRole("button", { name, exact: true }).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const buttons: [string, XY][] = [
    ["Replay audio instructions", panel.replay],
    ["Sound on/off", await centre("Sound on/off")],
    ["Play audio for an icon", panel.question],
    ["View written instructions", await centre("View written instructions")],
    ["FAQ", await centre("FAQ")],
    ["Delete", panel.bin],
    ...as.used.map((w, i): [string, XY] => [w > 0 ? `Positive arrow, strength ${w}` : `Negative arrow, strength ${-w}`, as.positions[i]!]),
    ["Next", { x: cs.centerRightSide, y: cs.h - cs.buttonSize / 2 }],
  ];
  const tooltip = page.locator('[role="tooltip"]:not([data-state="closed"])');
  for (const [name, at] of buttons) {
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(1);
    await page.mouse.move(at.x, at.y);
    await expect(tooltip).toHaveText(name);
    const box = (await tooltip.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(cs.w - cs.rightSideWidth);
    expect(box.x + box.width).toBeLessThanOrEqual(cs.w);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(cs.h);
    await page.mouse.move(600, 400);
    await expect(tooltip, name).toHaveCount(0);
  }

  // The zoom buttons are in the drawing area, so their label stays in view rather than in the panel.
  const zoomIn = await centre("Zoom in");
  await page.mouse.move(zoomIn.x, zoomIn.y);
  await expect(tooltip).toHaveText("Zoom in");
  await expect(tooltip).toBeInViewport({ ratio: 1 });
  await page.mouse.move(600, 400);
  await expect(tooltip).toHaveCount(0);

  // Escape closes the label of a hovered canvas button until the pointer leaves it.
  await page.mouse.move(panel.replay.x, panel.replay.y);
  await expect(tooltip).toHaveText("Replay audio instructions");
  await page.keyboard.press("Escape");
  await expect(tooltip).toHaveCount(0);
  await page.mouse.move(600, 400);
  await page.mouse.move(panel.replay.x, panel.replay.y);
  await expect(tooltip).toHaveText("Replay audio instructions");
  await page.mouse.move(600, 400);

  // From the keyboard, a button drawn on the canvas does what a click does.
  const icon = { x: 900, y: 500 };
  const l = layout(page, "mapping1", 3);
  await place(page, l.icon(0), icon);
  await page.getByRole("button", { name: "Positive arrow, strength 2", exact: true }).focus();
  await expect(tooltip).toHaveText("Positive arrow, strength 2");
  await page.keyboard.press("Enter");
  await click(page, icon);
  await click(page, l.fixed);
  await click(page, l.next);
  await submit(page);
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(1));
  expect(mappingRows(rows)[0]).toMatch(/,Y,2$/);
});

test("with the instruction audio preset on, the participant turns it off and the choice carries to the next screens (#30)", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const base = studySettings({ instructionAudio: true, practice: { ...studySettings().practice, activated: false } }, 2);
  const id = await createStudy(page.request, { ...base, mapping2: { ...base.mapping1! } });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  const sound = page.getByRole("button", { name: "Sound" });
  await expectPlayed(page, DEFAULT_MEDIA.introductionAudio);
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");

  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  // Give audio that would start with the screen the time to start.
  await page.clock.fastForward(2000);
  expect(await played(page)).not.toContain(DEFAULT_MEDIA.mappingAudio);

  // Turned on again, it plays here and on the next screen.
  await sound.click();
  await expectPlayed(page, DEFAULT_MEDIA.mappingAudio);
  const l = layout(page, "mapping1", 2);
  await click(page, l.next);
  await onScreen(page, "video");
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping2");
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await played(page)).filter((p) => p === DEFAULT_MEDIA.mappingAudio)).toHaveLength(2);
});

for (const step of ["practiceMapping", "mapping1"] as const) {
  test(`on ${step} with the sound turned off, replay and the question mark with an icon play nothing until the sound is on again (#295)`, async ({ page }) => {
    await spyOnMedia(page);
    await apiAccount(page.request);
    const s = studySettings({ instructionAudio: true, practice: { ...studySettings().practice, activated: step === "practiceMapping" } }, 2);
    let iconAudio = "/participant/audio/work.m4a";
    if (step === "mapping1") {
      const image = await uploadMedia(page.request, "fish stock", "image", publicFile("/participant/images/food.png"));
      iconAudio = (await uploadMedia(page.request, "fish audio", "audio", publicFile("/participant/audio/food.m4a"))).link;
      s.mapping1!.icons.unshift({ name: "fish stock", image: { link: image.link }, audio: { link: iconAudio }, use: true });
    }
    const instructions = step === "practiceMapping" ? DEFAULT_MEDIA.practiceAudio : DEFAULT_MEDIA.mappingAudio;
    const id = await createStudy(page.request, s);
    await page.goto(`${PARTICIPANT}/studies/${id}`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await waitForCanvas(page, step);
    await expectPlayed(page, instructions);
    const sound = page.getByRole("button", { name: "Sound" });
    await sound.click();
    await expect(sound).toHaveAttribute("aria-pressed", "false");

    const before = (await played(page)).length;
    const l = layout(page, step, step === "practiceMapping" ? 5 : 3);
    await click(page, l.question);
    await click(page, l.icon(0));
    await click(page, l.replay);
    await page.clock.fastForward(2000);
    expect((await played(page)).slice(before)).toEqual([]);

    await sound.click();
    await expect(sound).toHaveAttribute("aria-pressed", "true");
    await expectPlayed(page, instructions);
    await click(page, l.question);
    await click(page, l.icon(0));
    await expectPlayed(page, iconAudio);
    await click(page, l.replay);
    await expectPlayed(page, instructions);
  });
}

test("after the browser blocked autoplay, replay plays the instructions and turns the sound on (#295)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ instructionAudio: true, practice: { ...studySettings().practice, activated: false } }, 2));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  // Blocked again after the reload, where no click on a button turns it back on (#432).
  await spyOnMedia(page, { blockFirst: true });
  await page.reload();
  await waitForCanvas(page, "mapping1");
  const sound = page.getByRole("button", { name: "Sound" });
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  expect(await played(page)).not.toContain(DEFAULT_MEDIA.mappingAudio);
  await click(page, layout(page, "mapping1", 3).replay);
  await expectPlayed(page, DEFAULT_MEDIA.mappingAudio);
  await expect(sound).toHaveAttribute("aria-pressed", "true");
});

test("on a Mapping screen without instruction audio but with icon audio, the sound button shows, so the participant who turned the sound off can hear the icon names again (#295)", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const base = studySettings({ instructionAudio: true, practice: { ...studySettings().practice, activated: false } }, 2);
  const id = await createStudy(page.request, { ...base, mapping1: { ...base.mapping1!, audio: { link: "" } } });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  const sound = page.getByRole("button", { name: "Sound" });
  await expectPlayed(page, DEFAULT_MEDIA.introductionAudio);
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  await expect(sound).toHaveAttribute("aria-pressed", "false");

  const before = (await played(page)).length;
  const l = layout(page, "mapping1", 2);
  await click(page, l.question);
  await click(page, l.icon(0));
  await page.clock.fastForward(2000);
  expect((await played(page)).slice(before)).toEqual([]);

  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await click(page, l.question);
  await click(page, l.icon(0));
  await expectPlayed(page, DEFAULT_MEDIA.iconAudio);
});

test("in a study without instruction audio, the question mark with an icon and replay play their audio and turn the sound on, as the participant didn't turn it off (#295)", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ instructionAudio: false, practice: { ...studySettings().practice, activated: false } }, 2));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const sound = page.getByRole("button", { name: "Sound" });
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  expect(await played(page)).not.toContain(DEFAULT_MEDIA.mappingAudio);

  const l = layout(page, "mapping1", 2);
  await click(page, l.question);
  await click(page, l.icon(0));
  await expectPlayed(page, DEFAULT_MEDIA.iconAudio);
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await click(page, l.replay);
  await expectPlayed(page, DEFAULT_MEDIA.mappingAudio);
});

test("with the sound turned off by the participant, also after a reload, a wrong practice answer with fail audio shows the warning text instead, and plays the audio again once the sound is on (#295)", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ instructionAudio: true }));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "practiceMapping");
  await expectPlayed(page, DEFAULT_MEDIA.practiceAudio);
  const sound = page.getByRole("button", { name: "Sound" });
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");

  const l = layout(page, "practiceMapping", 5);
  await click(page, l.next);
  const warning = page.getByTestId("practice-warning");
  await expect(warning).toContainText(DEFAULT_PRACTICE_FAIL_TEXT);
  await page.clock.fastForward(2000);
  expect(await played(page)).not.toContain(DEFAULT_MEDIA.practiceFailAudio);
  await warning.getByRole("button", { name: "OK" }).click();
  await expect(warning).toBeHidden();

  await page.reload();
  await waitForCanvas(page, "practiceMapping");
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await click(page, l.next);
  await expect(warning).toContainText(DEFAULT_PRACTICE_FAIL_TEXT);
  expect(await played(page)).not.toContain(DEFAULT_MEDIA.practiceFailAudio);
  await warning.getByRole("button", { name: "OK" }).click();
  await expect(warning).toBeHidden();

  await sound.click();
  await expectPlayed(page, DEFAULT_MEDIA.practiceAudio);
  await click(page, l.next);
  await expectPlayed(page, DEFAULT_MEDIA.practiceFailAudio);
  await expect(warning).toHaveCount(0);
  await onScreen(page, "practiceMapping");
});

test("after the browser blocked autoplay, a wrong practice answer plays the fail audio (#295)", async ({ page }) => {
  await spyOnMedia(page, { blockFirst: true });
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ instructionAudio: true }));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  const sound = page.getByRole("button", { name: "Sound" });
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "practiceMapping");
  await click(page, layout(page, "practiceMapping", 5).next);
  await expectPlayed(page, DEFAULT_MEDIA.practiceFailAudio);
  await expect(page.getByTestId("practice-warning")).toHaveCount(0);
});

test("the sound button is in view without scrolling on the welcome page and the Practice task at 1024 by 768 and larger (#30)", async ({ page }) => {
  await apiAccount(page.request);
  const long = Array.from({ length: 40 }, (_, i) => `<p>Line ${i + 1} of a long welcome message.</p>`).join("");
  const id = await createStudy(page.request, studySettings({ introduction: { ...studySettings().introduction, message: long } }));
  const sound = page.getByRole("button", { name: "Sound" });
  for (const size of [{ width: 1024, height: 768 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(size);
    await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
    await expect(page.getByText("Line 1 of a long welcome message.")).toBeVisible();
    await expect(sound).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await waitForCanvas(page, "practiceMapping");
    await expect(sound).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }
});

test("the neutral and double-headed arrow buttons and the zoom buttons show their label on hover, in the style of the icon labels (#244)", async ({ page }) => {
  await apiAccount(page.request);
  const s = studySettings({ practice: { ...studySettings().practice, activated: false }, positiveArrows: true, negativeArrows: false, doubleHeadedArrows: true, weightedArrows: false }, 2);
  s.mapping1!.icons[0]!.label = "Fish stock";
  const id = await createStudy(page.request, s);
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");

  const flags = { usePositiveArrows: true, useNegativeArrows: false, useDoubleHeadedArrows: true, useWeightedArrows: false };
  const l = layout(page, "mapping1", 2, flags);
  const cs = l.cs;
  expect(l.arrowWeights).toEqual([1, 0]);
  const tooltip = page.locator('[role="tooltip"]:not([data-state="closed"])');
  const content = page.locator('[data-slot="tooltip-content"]:not([data-state="closed"])');
  const style = () =>
    content.evaluate((el) => {
      const c = getComputedStyle(el);
      return [c.backgroundColor, c.color, c.fontFamily, c.fontSize, c.lineHeight, c.fontWeight, c.borderTopLeftRadius, c.paddingTop, c.paddingLeft].join(" ");
    });
  const hover = async (at: XY, name: string) => {
    await page.mouse.move(at.x, at.y);
    await expect(tooltip).toHaveText(name);
    const look = await style();
    const box = (await tooltip.boundingBox())!;
    await page.mouse.move(600, 400);
    await expect(tooltip, name).toHaveCount(0);
    return { look, box };
  };
  const centre = async (name: string) => {
    const box = (await page.getByRole("button", { name, exact: true }).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  const icon = await hover(l.icon(0), "Fish stock");
  expect((await hover(l.replay, "Replay audio instructions")).look).toBe(icon.look);
  for (const [name, weight] of [["Arrow", 1], ["Double-headed arrow", 0]] as const) {
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(1);
    const { look, box } = await hover(l.arrow(weight), name);
    expect(look, name).toBe(icon.look);
    expect(box.x).toBeGreaterThanOrEqual(cs.w - cs.rightSideWidth);
    expect(box.x + box.width).toBeLessThanOrEqual(cs.w);
  }

  // Zoomed in, so Zoom out and Reset zoom can be used and show their label.
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  for (const name of ["Zoom out", "Reset zoom"]) {
    await expect(page.getByRole("button", { name, exact: true })).toBeEnabled();
    const { look } = await hover(await centre(name), name);
    expect(look, name).toBe(icon.look);
  }
  // After a click the label shows again on the next hover. The moves go in steps, as a real mouse does:
  // Firefox and WebKit give no pointer events over the button for a single jump onto it.
  const zi = await centre("Zoom in");
  await page.mouse.move(600, 400, { steps: 10 });
  await page.mouse.move(zi.x, zi.y, { steps: 10 });
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.move(600, 400, { steps: 10 });
  await page.mouse.move(zi.x, zi.y, { steps: 10 });
  await expect(tooltip).toHaveText("Zoom in");
});

test("the participant sees the researcher's hover labels on the Practice task and on every Mapping screen, and the default for an empty one (#300)", async ({ page }) => {
  await apiAccount(page.request);
  const buttonLabels = {
    replay: "Wiederholen",
    reminder: "Erinnerung",
    question: "Frage",
    faq: "Häufige Fragen",
    sound: "Ton an/aus",
    bin: "",
    strongInfluence: "Starker Einfluss",
    weakInfluence: "Schwacher Einfluss",
    positiveArrow2: "Positiver Pfeil, Stärke 2",
    negativeArrow3: "Negativer Pfeil, Stärke 3",
  };
  const tooltip = page.locator('[role="tooltip"]:not([data-state="closed"])');
  const showsLabels = async (names: string[]) => {
    for (const name of names) {
      const box = (await page.getByRole("button", { name, exact: true }).boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await expect(tooltip).toHaveText(name);
      await page.mouse.move(600, 400);
      await expect(tooltip, name).toHaveCount(0);
    }
  };

  // The default Practice task offers the three neutral strengths.
  const practice = await createStudy(page.request, studySettings({ buttonLabels }));
  await page.goto(`${PARTICIPANT}/studies/${practice}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "practiceMapping");
  await showsLabels(["Wiederholen", "Frage", "Ton an/aus", "Delete", "Starker Einfluss", "Medium influence", "Schwacher Einfluss"]);
  await expect(page.getByRole("button", { name: "Replay audio instructions", exact: true })).toHaveCount(0);

  const s = studySettings({ topic: "Mapping screens", practice: { ...studySettings().practice, activated: false }, buttonLabels }, 2);
  s.mapping1 = { ...s.mapping1!, reminder: "<p>Draw what you think.</p>", faq: [{ question: "Can I remove an icon?", answer: "<p>Use the bin.</p>" }] };
  s.mapping2 = { ...s.mapping1, reminder: "" };
  const id = await createStudy(page.request, s);
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  await page.getByRole("dialog", { name: "Written task instruction" }).getByRole("button", { name: "Close" }).click();
  await page.clock.fastForward(1000);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await showsLabels(["Wiederholen", "Erinnerung", "Frage", "Häufige Fragen", "Ton an/aus", "Delete", "Positiver Pfeil, Stärke 2", "Negativer Pfeil, Stärke 3", "Positive arrow, strength 1"]);
  // Labels of arrows the study doesn't offer are kept in its settings, but no button has them (#350).
  for (const name of ["Starker Einfluss", "Schwacher Einfluss"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);

  await click(page, layout(page, "mapping1", 2).next);
  await expect(page.locator('[data-screen="video"]')).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping2");
  await showsLabels(["Wiederholen", "Häufige Fragen", "Positiver Pfeil, Stärke 2", "Negativer Pfeil, Stärke 3"]);
});

test("with the preset on and autoplay blocked, the sound button shows off and a tap starts the audio", async ({ page }) => {
  await spyOnMedia(page, { blockFirst: true });
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ instructionAudio: true }));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  const sound = page.getByRole("button", { name: "Sound" });
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("status").filter({ hasText: SOUND_BLOCKED })).toBeVisible();
  expect(await played(page)).toEqual([]);
  await sound.click();
  await expectPlayed(page, DEFAULT_MEDIA.introductionAudio);
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(SOUND_BLOCKED)).toHaveCount(0);
});

test("after the browser blocked the welcome audio, Start turns the sound on and the next screens play their audio (#432)", async ({ page }) => {
  await spyOnMedia(page, { blockFirst: true });
  await apiAccount(page.request);
  const consent = await uploadMedia(page.request, "consent sound", "audio", publicFile(DEFAULT_MEDIA.thankYouAudio));
  const id = await createStudy(page.request, studySettings({ instructionAudio: true, consentText: "<p>Do you agree to take part?</p>", consentAudio: { link: consent.link } }));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  const sound = page.getByRole("button", { name: "Sound" });
  const message = page.getByRole("status").filter({ hasText: SOUND_BLOCKED });
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await expect(message).toBeVisible();
  // Next to the sound button, at its height.
  const button = (await sound.boundingBox())!;
  const box = (await message.boundingBox())!;
  expect(box.x).toBeGreaterThan(button.x + button.width);
  expect(Math.abs(box.y + box.height / 2 - (button.y + button.height / 2))).toBeLessThan(2);

  await page.getByRole("button", { name: "Start" }).click();
  await onScreen(page, "consent");
  await expectPlayed(page, consent.link);
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await expect(message).toHaveCount(0);
  await page.getByRole("button", { name: "Accept" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "practiceMapping");
  await expectPlayed(page, DEFAULT_MEDIA.practiceAudio);
});

test("after the browser blocked a screen's audio, a click on a button that stays on the screen plays it (#432)", async ({ page }) => {
  await apiAccount(page.request);
  const base = studySettings({ instructionAudio: true, practice: { ...studySettings().practice, activated: false } }, 2);
  const id = await createStudy(page.request, { ...base, mapping1: { ...base.mapping1!, reminder: "<p>Draw what you think.</p>" } });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  await spyOnMedia(page, { blockFirst: true });
  await page.reload();
  await waitForCanvas(page, "mapping1");
  // Hidden from screen readers while the Written task instruction is open, as the rest of the page.
  const message = page.getByText(SOUND_BLOCKED);
  await expect(message).toBeVisible();
  // Left of the right panel, at the height of the sound button.
  const sound = (await page.locator(".audio-toggle").boundingBox())!;
  const box = (await message.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(layout(page, "mapping1", 2).cs.w - layout(page, "mapping1", 2).cs.rightSideWidth);
  expect(Math.abs(box.y + box.height / 2 - (sound.y + sound.height / 2))).toBeLessThan(2);
  expect(await played(page)).toEqual([]);

  // The Written task instruction opens with the screen; its Close button is a button of the study too.
  await page.getByRole("dialog", { name: "Written task instruction" }).getByRole("button", { name: "Close" }).click();
  await expectPlayed(page, DEFAULT_MEDIA.mappingAudio);
  await expect(page.getByRole("button", { name: "Sound" })).toHaveAttribute("aria-pressed", "true");
  await expect(message).toHaveCount(0);
});

test("a participant who turned the sound off sees no message and the sound stays off after Start (#432)", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ instructionAudio: true }));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await expectPlayed(page, DEFAULT_MEDIA.introductionAudio);
  const sound = page.getByRole("button", { name: "Sound" });
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText(SOUND_BLOCKED)).toHaveCount(0);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "practiceMapping");
  expect(await played(page)).not.toContain(DEFAULT_MEDIA.practiceAudio);
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText(SOUND_BLOCKED)).toHaveCount(0);
});

test("an instruction step shows the researcher's text instead of the video, or is skipped", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const base = studySettings({ practice: { ...studySettings().practice, activated: false } }, 2);
  const id = await createStudy(page.request, {
    ...base,
    mapping1: { ...base.mapping1!, instruction: "text", instructionText: '<p>Connect <strong>what matters</strong></p><ul><li>Green arrows</li></ul><img src="x" onerror="window.__xss = 1">' },
    mapping2: { ...base.mapping1!, instruction: "none" },
  });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await onScreen(page, "video");
  await expect(page.getByText("what matters")).toBeVisible();
  // The formatting of the rich text editor is kept.
  const bold = page.locator("[data-screen=video] strong");
  await expect(bold).toHaveText("what matters");
  expect(Number(await bold.evaluate((el) => getComputedStyle(el).fontWeight))).toBeGreaterThanOrEqual(600);
  // A list lines up with the paragraphs instead of sitting at the edge of the screen.
  const paragraph = await page.locator("[data-screen=video] p").first().boundingBox();
  const list = await page.locator("[data-screen=video] ul").boundingBox();
  expect(Math.abs(list!.x - paragraph!.x)).toBeLessThan(1);
  await expect(page.locator("[data-screen=video] video")).toBeHidden();
  expect(await played(page)).not.toContain(DEFAULT_MEDIA.mappingVideo);
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 2);
  await click(page, l.previous);
  await expect(page.getByText("what matters")).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await onScreen(page, "mapping1");

  // Mapping screen 2 has no instruction: Next goes straight to it, and back to Mapping screen 1.
  await click(page, l.next);
  await waitForCanvas(page, "mapping2");
  await click(page, l.previous);
  await onScreen(page, "mapping1");
  await click(page, l.next);
  await onScreen(page, "mapping2");
  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
});

test("with no instruction before any step, the participant goes from consent to the Practice task and on to each Mapping screen without a video (#261)", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const base = studySettings({ consentText: "<p>Do you agree to take part?</p>" }, 3);
  const id = await createStudy(page.request, {
    ...base,
    introduction: { ...base.introduction, instruction: "none" },
    mapping1: { ...base.mapping1!, instruction: "none" },
    mapping2: { ...base.mapping1!, instruction: "none" },
  });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Accept" }).click();
  await waitForCanvas(page, "practiceMapping");
  const p = layout(page, "practiceMapping", 5);
  const { width, height } = page.viewportSize()!;
  const at = (fx: number, fy: number) => ({ x: width * fx, y: height * fy });
  const [work, money, food, sleep] = [at(0.33, 0.62), at(0.5, 0.62), at(0.6, 0.45), at(0.55, 0.85)];
  await place(page, p.icon(0), work);
  await place(page, p.icon(1), food);
  await place(page, p.icon(2), money);
  await place(page, p.icon(3), sleep);
  await connect(page, p.arrow(3), food, p.fixed);
  await connect(page, p.arrow(2), work, money);
  await connect(page, p.arrow(2), money, p.fixed);
  await connect(page, p.arrow(1), sleep, p.fixed);
  await click(page, p.next);

  await waitForCanvas(page, "mapping1");
  await expect(page.locator('[data-screen="video"]')).toBeHidden();
  expect(await played(page)).not.toContain(DEFAULT_MEDIA.mappingVideo);
  // The previous button of Mapping screen 1 leads back to the Practice task, and a reload stays on Mapping screen 1.
  await click(page, layout(page, "mapping1", 3).previous);
  await onScreen(page, "practiceMapping");
  await click(page, p.next);
  await waitForCanvas(page, "mapping1");
  await page.reload();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 3);
  await click(page, l.next);
  await waitForCanvas(page, "mapping2");
  await click(page, l.previous);
  await onScreen(page, "mapping1");
  await click(page, l.next);
  await onScreen(page, "mapping2");
  await expect(page.locator('[data-screen="video"]')).toBeHidden();
  expect(await played(page)).not.toContain(DEFAULT_MEDIA.mappingVideo);
  expect(await played(page)).not.toContain(DEFAULT_MEDIA.introductionVideo);
});

test("the bar chart plays its own video and audio, and an X label removes a single icon", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const video = await uploadMedia(page.request, "catch video", "video", publicFile(DEFAULT_MEDIA.barChartVideo));
  const audio = await uploadMedia(page.request, "catch audio", "audio", publicFile("/participant/audio/practice.mp3"));
  const id = await createStudy(
    page.request,
    studySettings({
      instructionAudio: true,
      mapping1: null,
      barChart: {
        image: { link: DEFAULT_MEDIA.barChartImage },
        audio: { link: audio.link },
        video: { link: video.link },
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
    }),
  );
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await expectPlayed(page, video.link);
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "barChartDrawing");
  await expectPlayed(page, audio.link);

  const { ax, next } = barChartLayout(page, 2, 3);
  const label = (bar: number) => ({ x: ax.iconXCenters[bar]!, y: ax.zeroPos.y + ax.tickLength + 2 + 9 });
  await click(page, { x: ax.iconXCenters[0]!, y: ax.iconYCenters[0]! });
  await click(page, { x: ax.iconXCenters[1]!, y: ax.iconYCenters[0]! });
  await click(page, { x: ax.iconXCenters[1]!, y: ax.iconYCenters[1]! });
  // The label of a bar with one icon removes it; with more icons it does nothing.
  await click(page, label(0));
  await click(page, label(1));
  await click(page, next);
  await submit(page);

  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  const rows = await exportRows(page.request, id, (r) => expect(r.filter((x) => x.includes(",barChart,"))).toHaveLength(2));
  expect(rows.filter((r) => r.includes(",barChart,")).map((r) => r.split(",").slice(9, 11).join(","))).toEqual(["1,0", "2,2"]);
});

test("the bar chart has replay and sound at the top of the right panel as a Mapping screen has, with their hover labels (#368)", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const id = await createStudy(
    page.request,
    studySettings({
      practice: { ...studySettings().practice, activated: false },
      buttonLabels: { replay: "Wiederholen", sound: "Ton an/aus" },
      barChart: {
        ...newBarChart(),
        title: "How do you think the fish stock in the North Sea developed over the years?",
        xTitle: "Year",
        xStart: 1,
        xEnd: 3,
        xStepSize: 1,
        yTitle: "Fish",
        yStart: 0,
        yEnd: 3,
        yStepSize: 1,
      },
    }),
  );
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const replay = page.getByRole("button", { name: "Wiederholen", exact: true });
  const sound = page.getByRole("button", { name: "Ton an/aus", exact: true });
  const onMapping = (await replay.boundingBox())!;
  await click(page, layout(page, "mapping1", 3).next);
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "barChartDrawing");
  const onBarChart = (await replay.boundingBox())!;
  for (const side of ["x", "y", "width", "height"] as const) expect(onBarChart[side]).toBeCloseTo(onMapping[side], 1);

  const tooltip = page.locator('[role="tooltip"]:not([data-state="closed"])');
  for (const [width, height] of [[1280, 720], [1024, 768], [700, 600], [1920, 945]] as const) {
    await page.setViewportSize({ width, height });
    const cs = canvasSettings(width, height);
    const panel = barChartPanelLayout(cs);
    for (const [button, name, at] of [[replay, "Wiederholen", panel.replay], [sound, "Ton an/aus", panel.sound]] as const) {
      await expect(async () => {
        const box = (await button.boundingBox())!;
        expect(Math.abs(box.x + box.width / 2 - at.x)).toBeLessThan(1);
        expect(Math.abs(box.y + box.height / 2 - at.y)).toBeLessThan(1);
        expect(Math.abs(box.width - panel.iconSize)).toBeLessThan(1);
      }).toPass();
      await page.mouse.move(at.x, at.y);
      await expect(tooltip).toHaveText(name);
      const label = (await tooltip.boundingBox())!;
      expect(label.x).toBeGreaterThanOrEqual(cs.w - cs.rightSideWidth);
      expect(label.x + label.width).toBeLessThanOrEqual(cs.w);
      await page.mouse.move(width / 2, height / 2);
      await expect(tooltip).toHaveCount(0);
    }
    // The long title stays in the drawing area, and nothing is left in the bottom left corner.
    const left = cs.w - cs.rightSideWidth;
    expect(await pixelBox(page, "barChartDrawing", { left: left + 2, top: 0, right: panel.replay.x - panel.iconSize / 2 - 1, bottom: cs.buttonSize }, "ink")).toBeNull();
    expect(await pixelBox(page, "barChartDrawing", { left: 0, top: cs.h / 2, right: cs.leftSideWidth - 2, bottom: cs.h }, "ink")).toBeNull();
  }

  const { replay: at } = barChartPanelLayout(canvasSettings(1920, 945));
  const before = (await played(page)).length;
  await click(page, at);
  await expect.poll(async () => (await played(page)).slice(before)).toEqual([DEFAULT_MEDIA.barChartAudio]);
  // From the keyboard the replay button does what a click does.
  await replay.focus();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await played(page)).length).toBe(before + 2);
  // Replay turned the sound on, so the sound button turns it off.
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");
});

test("with a start icon and the direction check, wrong arrows are refused and Next needs a path from start to end", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const base = studySettings({ instructionAudio: false, practice: { ...studySettings().practice, activated: false }, directionErrorMessage: "Arrows go from Start to End." }, 2);
  const id = await createStudy(page.request, {
    ...base,
    mapping1: { ...base.mapping1!, startIcon: { image: { link: DEFAULT_MEDIA.startIconImage }, position: "left-center", movable: false }, directionCheck: true },
  });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  await expect(page.locator('[data-badge="Start"]')).toBeVisible();
  await expect(page.locator('[data-badge="End"]')).toBeVisible();

  const l = layout(page, "mapping1", 2);
  const start = l.fs.fixedFactorPositions["left-center"];
  const a = { x: 640, y: 200 };
  const message = page.getByTestId("direction-message");
  await place(page, l.icon(0), a);

  await connect(page, l.arrow(1), a, start);
  await expect(message).toContainText("Arrows go from Start to End.");
  await expectPlayed(page, DEFAULT_MEDIA.connectionFailAudio);
  await message.getByRole("button", { name: "OK" }).click();
  await expect(message).toBeHidden();
  await connect(page, l.arrow(1), l.fixed, a);
  await expect(message).toBeVisible();
  await message.getByRole("button", { name: "OK" }).click();
  await expect(message).toBeHidden();

  await connect(page, l.arrow(1), start, a);
  await click(page, l.next);
  await expect(message).toContainText(DEFAULT_PATH_ERROR_MESSAGE);
  await expectPlayed(page, DEFAULT_MEDIA.pathFailAudio);
  await message.getByRole("button", { name: "OK" }).click();
  await expect(message).toBeHidden();
  await onScreen(page, "mapping1");

  await connect(page, l.arrow(2), a, l.fixed);
  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(2));
  expect(mappingRows(rows)).toEqual(["mapping1,X,A,1", "mapping1,A,Y,2"]);
});

test("the center icon sits between the start and end icon, has no badge, and the direction check lets arrows pass through it (#365)", async ({ page }) => {
  await apiAccount(page.request);
  const base = studySettings({ instructionAudio: false, practice: { ...studySettings().practice, activated: false } }, 2);
  const id = await createStudy(page.request, {
    ...base,
    mapping1: {
      ...base.mapping1!,
      startIcon: { image: { link: DEFAULT_MEDIA.startIconImage }, position: "left-center", movable: false },
      centerIcon: { image: { link: "/participant/images/M.png" }, position: "top-center", movable: false },
      fixedIcon: { ...base.mapping1!.fixedIcon, position: "bottom-right" },
      directionCheck: true,
    },
  });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  await expect(page.locator(".icon-badge")).toHaveCount(2);
  await expect(page.locator('[data-badge="Start"]')).toHaveCount(1);
  await expect(page.locator('[data-badge="End"]')).toHaveCount(1);

  const l = layout(page, "mapping1", 2, undefined, "bottom-right");
  const start = l.fs.fixedFactorPositions["left-center"];
  const center = l.fs.fixedFactorPositions["top-center"];
  const a = { x: 640, y: 420 };
  const message = page.getByTestId("direction-message");
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(1), start, center);
  await connect(page, l.arrow(1), center, a);
  await expect(message).toBeHidden();
  await connect(page, l.arrow(1), l.fixed, center);
  await expect(message).toBeVisible();
  await message.getByRole("button", { name: "OK" }).click();
  await connect(page, l.arrow(1), a, l.fixed);
  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(3));
  expect(mappingRows(rows)).toEqual(["mapping1,X,M,1", "mapping1,M,A,1", "mapping1,A,Y,1"]);
});

test("with the sound turned off by the participant, the direction check shows its messages without their audio (#295)", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const base = studySettings({ instructionAudio: true, practice: { ...studySettings().practice, activated: false } }, 2);
  const id = await createStudy(page.request, {
    ...base,
    mapping1: { ...base.mapping1!, startIcon: { image: { link: DEFAULT_MEDIA.startIconImage }, position: "left-center", movable: false }, directionCheck: true },
  });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  await expectPlayed(page, DEFAULT_MEDIA.mappingAudio);
  const sound = page.getByRole("button", { name: "Sound" });
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");

  const l = layout(page, "mapping1", 2);
  const start = l.fs.fixedFactorPositions["left-center"];
  const a = { x: 640, y: 200 };
  const message = page.getByTestId("direction-message");
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(1), a, start);
  await expect(message).toBeVisible();
  await message.getByRole("button", { name: "OK" }).click();
  await click(page, l.next);
  await expect(message).toContainText(DEFAULT_PATH_ERROR_MESSAGE);
  await page.clock.fastForward(2000);
  const sounds = await played(page);
  expect(sounds).not.toContain(DEFAULT_MEDIA.connectionFailAudio);
  expect(sounds).not.toContain(DEFAULT_MEDIA.pathFailAudio);
});

test("without the direction check a start icon only marks the start, and a study without one is unchanged", async ({ page }) => {
  await apiAccount(page.request);
  const base = studySettings({ practice: { ...studySettings().practice, activated: false } }, 2);
  const id = await createStudy(page.request, { ...base, mapping1: { ...base.mapping1!, startIcon: { image: { link: DEFAULT_MEDIA.startIconImage }, position: "top-left", movable: false } } });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 2);
  const start = l.fs.fixedFactorPositions["top-left"];
  const a = { x: 640, y: 400 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(1), a, start);
  await connect(page, l.arrow(1), l.fixed, a);
  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(2));
  expect(mappingRows(rows)).toEqual(["mapping1,A,X,1", "mapping1,Y,A,1"]);

  const plain = await createStudy(page.request, { ...base, topic: "Without start icon" });
  await page.goto(`${PARTICIPANT}/studies/${plain}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  await expect(page.locator(".icon-badge")).toHaveCount(0);
});

test("with custom concepts the start and end icon keep one badge each after going back and forward", async ({ page }) => {
  await apiAccount(page.request);
  const base = studySettings({ practice: { ...studySettings().practice, activated: false }, customIcons: true }, 2);
  const id = await createStudy(page.request, { ...base, mapping1: { ...base.mapping1!, startIcon: { image: { link: DEFAULT_MEDIA.startIconImage }, position: "left-center", movable: false } } });
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  await expect(page.getByLabel("Create New Concept")).toBeVisible();
  await page.goBack();
  await page.goForward();
  await waitForCanvas(page, "mapping1");
  await expect(page.getByLabel("Create New Concept")).toBeVisible();
  // The icon labels and the new concept box once shared a key, so React kept an old set of badges next to the new one.
  await expect(page.locator('[data-badge="Start"]')).toHaveCount(1);
  await expect(page.locator('[data-badge="End"]')).toHaveCount(1);
});

test("the start and end icons show their image on the Mapping screen, or a box with their name when the image is missing (#36)", async ({ page }) => {
  await apiAccount(page.request);
  const harbour = await uploadMedia(page.request, "harbour", "image", solidPng(40, 40));
  const base = studySettings({ practice: { ...studySettings().practice, activated: false } }, 2);
  const withStart = (start: string, end: string) => ({
    ...base,
    mapping1: { ...base.mapping1!, startIcon: { image: { link: start }, position: "top-left" as const, movable: false }, fixedIcon: { ...base.mapping1!.fixedIcon, image: { link: end } } },
  });
  const open = async (id: string) => {
    await page.goto(`${PARTICIPANT}/studies/${id}`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await waitForCanvas(page, "mapping1");
    await expect(page.locator('[data-badge="Start"]')).toBeVisible();
    await expect(page.locator('[data-badge="End"]')).toBeVisible();
  };
  const l = layout(page, "mapping1", 2);
  const start = l.fs.fixedFactorPositions["top-left"];
  const around = (p: XY, half = l.iconSize / 2 + 2) => ({ left: p.x - half, top: p.y - half, right: p.x + half, bottom: p.y + half });

  await open(await createStudy(page.request, withStart(harbour.link, DEFAULT_MEDIA.fixedIconImage)));
  await expect(async () => {
    expect(await pixelBox(page, "mapping1", around(start), "red")).not.toBeNull();
    expect(await pixelBox(page, "mapping1", around(l.fixed), "dark")).not.toBeNull();
  }).toPass();

  const id = await createStudy(page.request, { ...withStart("/participant/images/lost-start.png", "/participant/images/lost-end.png"), topic: "Lost images" });
  await open(id);
  // Instead of a broken image, each is a box with a dark border the size of an icon.
  for (const p of [start, l.fixed]) {
    await expect(async () => {
      const box = await pixelBox(page, "mapping1", around(p, l.iconSize * 0.75), "dark");
      expect(box).not.toBeNull();
      expect(Math.abs(box!.width - l.iconSize)).toBeLessThanOrEqual(0.1 * l.iconSize);
    }).toPass();
  }
  const a = { x: 640, y: 350 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(1), start, a);
  await connect(page, l.arrow(2), a, l.fixed);
  await click(page, l.next);
  await submit(page);
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(2));
  expect(mappingRows(rows)).toEqual(["mapping1,lost-start,A,1", "mapping1,A,lost-end,2"]);
});

test("an icon whose image is missing shows its name and can be used", async ({ page }) => {
  await apiAccount(page.request);
  const base = studySettings({ practice: { ...studySettings().practice, activated: false } }, 2);
  base.mapping1!.icons[0] = { ...base.mapping1!.icons[0]!, name: "Lost", image: { link: "/participant/images/missing.png" } };
  const id = await createStudy(page.request, base);
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 2);
  const half = l.iconSize / 2;
  const slot = { left: l.icon(0).x - half, top: l.icon(0).y - half, right: l.icon(0).x + half, bottom: l.icon(0).y + half };
  expect(await pixelBox(page, "mapping1", slot, "dark")).not.toBeNull();
  const a = { x: 640, y: 300 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(1), a, l.fixed);
  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(1));
  expect(mappingRows(rows)).toEqual(["mapping1,Lost,Y,1"]);
});

/** The labels of the `n` labelled icons in the left panel, row by row. */
async function panelOrder(p: Page, n: number) {
  const { width, height } = p.viewportSize()!;
  const panelWidth = canvasSettings(width, height).leftSideWidth;
  const labels = p.locator('span[role="img"][tabindex="0"]');
  const read = () =>
    labels.evaluateAll(
      (els, w) =>
        els
          .map((e) => ({ name: e.getAttribute("aria-label") ?? "", r: e.getBoundingClientRect() }))
          .filter(({ r }) => r.x + r.width / 2 < w)
          .sort((x, y) => Math.round(x.r.y) - Math.round(y.r.y) || x.r.x - y.r.x)
          .map(({ name }) => name),
      panelWidth,
    );
  await expect.poll(async () => (await read()).length).toBe(n);
  return read();
}

test("with randomized icons each participant gets an own icon order that stays for the session; without, the researcher's order", async ({ page, browser }) => {
  await apiAccount(page.request);
  const s = studySettings({ practice: { ...studySettings().practice, activated: false } }, 15);
  const names = s.mapping1!.icons.map((i) => i.name);
  for (const icon of s.mapping1!.icons) icon.label = icon.name;
  const randomized = await createStudy(page.request, { ...s, mapping1: { ...s.mapping1!, randomizedIcons: true } });
  const fixed = await createStudy(page.request, { ...s, topic: "E2E study in order" });

  const openMapping = async (p: Page, id: string) => {
    await p.goto(`${PARTICIPANT}/studies/${id}`);
    await p.getByRole("button", { name: "Start" }).click();
    await p.getByRole("button", { name: "Next" }).click();
    await waitForCanvas(p, "mapping1");
    return panelOrder(p, names.length);
  };

  const first = await openMapping(page, randomized);
  expect([...first].sort()).toEqual(names);
  expect(first).not.toEqual(names);

  await page.goBack();
  await onScreen(page, "video");
  await page.goForward();
  await waitForCanvas(page, "mapping1");
  expect(await panelOrder(page, names.length)).toEqual(first);
  await page.reload();
  await waitForCanvas(page, "mapping1");
  expect(await panelOrder(page, names.length)).toEqual(first);

  const other = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const second = await openMapping(await other.newPage(), randomized);
  expect([...second].sort()).toEqual(names);
  expect(second).not.toEqual(first);
  await other.close();

  expect(await openMapping(page, fixed)).toEqual(names);
});

test("a saved model keeps its icons when the researcher turns on randomized icons during the session", async ({ page }) => {
  await apiAccount(page.request);
  const s = studySettings({ practice: { ...studySettings().practice, activated: false } }, 15);
  for (const icon of s.mapping1!.icons) icon.label = icon.name;
  const id = await createStudy(page.request, s);
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const l = layout(page, "mapping1", 15);
  const a = { x: 640, y: 300 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(2), a, l.fixed);

  expect((await page.request.put(`${API}/api/studies/${id}`, { data: { settings: { ...s, mapping1: { ...s.mapping1!, randomizedIcons: true } } } })).ok()).toBe(true);
  await page.reload();
  await waitForCanvas(page, "mapping1");
  const order = await panelOrder(page, 14);
  expect(order).not.toContain("A");
  const box = (await page.getByRole("img", { name: "A", exact: true }).boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - a.x)).toBeLessThan(2);
  expect(Math.abs(box.y + box.height / 2 - a.y)).toBeLessThan(2);

  await click(page, l.next);
  await submit(page);
  await expect(page.getByText("Thank you for taking part")).toBeVisible();
  const rows = await exportRows(page.request, id, (r) => expect(mappingRows(r)).toHaveLength(1));
  expect(mappingRows(rows)).toEqual(["mapping1,A,Y,2"]);
});

test("in a rich text a numbered and a bulleted list start at the same place", async ({ page }) => {
  await apiAccount(page.request);
  const consentText = "<h1>Taking part in this study</h1><p>Please read:</p><ol><li><p>Do you agree to take part?</p></li><li><p>Your answers are anonymous.</p></li></ol><ul><li><p>Yes</p></li></ul>";
  const id = await createStudy(page.request, studySettings({ consentText }));
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("button", { name: "Accept" })).toBeVisible();
  const ol = (await page.locator("ol:visible").boundingBox())!;
  const ul = (await page.locator("ul:visible").boundingBox())!;
  expect(Math.abs(ol.x - ul.x)).toBeLessThan(1);
});
