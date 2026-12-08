import { arrowSettings, canvasSettings, factorSettings, rightPanelLayout, type ArrowFlags, type XY } from "@mtool/mapping";
import { DEFAULT_MEDIA, type PracticeTask, type PracticeTaskEntry, type StudySettings } from "@mtool/schemas";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { click, connect, createStudy, expectPlayed, onScreen, place, publicFile, solidPng, spyOnMedia, studySettings, uploadMedia, waitForCanvas } from "./canvas";
import { ADMIN, API, apiAccount, PARTICIPANT } from "./helpers";

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 120_000 });
// A fake clock lets `click` skip the 1 s an icon stays disabled instead of sleeping through it.
test.beforeEach(({ page }) => page.clock.install());

const FLAGS: ArrowFlags = { usePositiveArrows: true, useNegativeArrows: false, useDoubleHeadedArrows: false, useWeightedArrows: true };
// The editor of a saved Practice task offers every arrow.
const EDITOR_FLAGS: ArrowFlags = { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: true, useWeightedArrows: true };

/** Positions on an own Practice task of `nIcons` icons, on a canvas of `width` by `height` at `origin`, with `textButtons` text buttons in the right panel. */
function ownLayout(width: number, height: number, nIcons: number, origin: XY = { x: 0, y: 0 }, flags = FLAGS, textButtons = 0) {
  const cs = canvasSettings(width, height);
  const fs = factorSettings(cs, "practiceMapping", nIcons);
  const as = arrowSettings(cs, "practiceMapping", flags, true, textButtons);
  const at = (p: XY) => ({ x: origin.x + p.x, y: origin.y + p.y });
  return {
    icon: (i: number) => at(fs.initialFactorPositions[i]!),
    fixed: at(fs.fixedFactorPositions["right-center"]),
    arrow: (weight: number) => at(as.positions[as.used.indexOf(weight)]!),
    arrowWeights: as.used,
    next: at({ x: cs.centerRightSide, y: cs.h - cs.buttonSize / 2 }),
    bin: at(rightPanelLayout(cs, textButtons).bin),
    /** A point given as a fraction of the drawing area. */
    area: (p: XY) => at({ x: cs.leftSideWidth + p.x * cs.availableWidth, y: p.y * cs.h }),
  };
}

function ownTask(images: { A: string; B: string; Y: string }): PracticeTask {
  return {
    icons: [
      { name: "A", image: { link: images.A } },
      { name: "B", image: { link: images.B } },
    ],
    fixedIcon: { name: "Y", image: { link: images.Y } },
    positions: { A: { x: 0.2, y: 0.6 }, Y: { x: 0.8, y: 0.75 } },
    solution: [["A", "Y", 2]],
  };
}

async function savePracticeTask(request: APIRequestContext, task: PracticeTask, name = "Own task"): Promise<PracticeTaskEntry> {
  const res = await request.post(`${API}/api/practice-tasks`, { data: { name, task } });
  expect(res.ok()).toBe(true);
  return (await res.json()) as PracticeTaskEntry;
}

async function withTask(request: APIRequestContext, task: PracticeTask, helpText = ""): Promise<StudySettings> {
  const s = studySettings({ consentText: "", negativeArrows: false });
  return { ...s, practice: { ...s.practice, taskId: (await savePracticeTask(request, task)).id, helpText } };
}

async function toPractice(page: Page, id: string) {
  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "practiceMapping");
}

test("participants pass an own Practice task only with exactly its solution, helped by its help image and text", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(
    page.request,
    await withTask(page.request, ownTask({ A: "/participant/images/A.png", B: "/participant/images/B.png", Y: "/participant/images/Y.png" }), "Draw a strong arrow from A to Y."),
  );
  await toPractice(page, id);
  // The Help button is the one text button in the right panel.
  const l = ownLayout(1280, 720, 2, undefined, FLAGS, 1);
  expect(l.arrowWeights).toEqual([3, 2, 1]);

  // The help image shows the solution: A and Y with one arrow, without B, at least 300 px wide.
  const help = page.getByTestId("practice-help-image");
  await expect(help).toBeVisible();
  expect((await help.boundingBox())!.width).toBeGreaterThanOrEqual(300);
  await expect(help.locator("image")).toHaveCount(2);
  await expect(help.locator('image[href="/participant/images/B.png"]')).toHaveCount(0);
  await expect(help.locator("polygon")).toHaveCount(1);
  // Clicks on the image reach the canvas, so an icon can be placed under it.
  const box = (await help.boundingBox())!;
  const under = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.tagName, [box.x + box.width / 2, box.y + box.height / 2]);
  expect(under).toBe("CANVAS");
  await page.getByRole("button", { name: "Enlarge the help image" }).click();
  const large = page.getByTestId("practice-help-large");
  await expect(large).toBeVisible();
  expect((await large.boundingBox())!.width).toBeGreaterThan((await help.boundingBox())!.width);
  await page.getByRole("button", { name: "Close" }).click();
  await page.clock.fastForward(1000);
  await expect(large).toBeHidden();

  await page.getByRole("button", { name: "Help", exact: true }).click();
  await expect(page.getByTestId("practice-help-text")).toContainText("Draw a strong arrow from A to Y.");
  await page.getByRole("button", { name: "Close" }).click();
  // The closing animation runs on the fake clock; until it ends the dialog covers the canvas.
  await page.clock.fastForward(1000);
  await expect(page.getByTestId("practice-help-text")).toBeHidden();

  // Where the icons are doesn't count, only the arrows; B may stay in the left panel.
  const a = { x: 450, y: 450 };
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(1), a, l.fixed);
  await click(page, l.next);
  await onScreen(page, "practiceMapping");
  // A second arrow between the same icons replaces the first.
  await connect(page, l.arrow(2), a, l.fixed);
  await click(page, l.next);
  await expect(page.locator('[data-screen="video"]')).toBeVisible();
});

// Surya's version wrote the Practice task into its HTML unescaped (#75).
test("markup in the name, icons and help text of a Practice task is shown as text and never run", async ({ page }) => {
  const evil = '<img src=x onerror="window.xss=1">';
  const a = `A${evil}`;
  await apiAccount(page.request);
  const task: PracticeTask = {
    icons: [
      { name: a, image: { link: `/participant/images/A.png" onload="window.xss=1` } },
      { name: "B", image: { link: "/participant/images/B.png" } },
    ],
    fixedIcon: { name: "Y", image: { link: "/participant/images/Y.png" } },
    positions: { [a]: { x: 0.2, y: 0.6 }, Y: { x: 0.8, y: 0.75 } },
    solution: [[a, "Y", 2]],
  };
  const entry = await savePracticeTask(page.request, task, `Fishing ${evil}`);
  const s = studySettings({ consentText: "", negativeArrows: false });
  const id = await createStudy(page.request, { ...s, practice: { ...s.practice, taskId: entry.id, helpText: `Draw ${evil}` } });
  const ran = () => page.evaluate(() => (window as { xss?: number }).xss);

  await page.goto(`${ADMIN}/practice/overview`);
  await expect(page.getByText(`Fishing ${evil}`)).toBeVisible();
  await page.goto(`${ADMIN}/practice/edit/${entry.id}`);
  await expect(page.getByLabel("Name")).toHaveValue(`Fishing ${evil}`);
  await expect(page.getByTestId("practice-help-preview").locator("img")).toHaveCount(0);
  expect(await ran()).toBeUndefined();

  await toPractice(page, id);
  const help = page.getByTestId("practice-help-image");
  await expect(help.locator("image")).toHaveCount(2);
  await expect(help.locator("img, script")).toHaveCount(0);
  await page.getByRole("button", { name: "Help", exact: true }).click();
  await expect(page.getByTestId("practice-help-text")).toContainText(`Draw ${evil}`);
  expect(await ran()).toBeUndefined();
});

test("a study without an own Practice task shows no help button or generated help image", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ consentText: "" }));
  await toPractice(page, id);
  await expect(page.getByTestId("practice-help-image")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Help", exact: true })).toHaveCount(0);
});

test("an own Practice task without a help text shows no Help button, and with fail audio a wrong answer shows no warning text (#26)", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const s = await withTask(page.request, ownTask({ A: "/participant/images/A.png", B: "/participant/images/B.png", Y: "/participant/images/Y.png" }), "");
  const id = await createStudy(page.request, { ...s, instructionAudio: true, practice: { ...s.practice, failFeedback: "audio", failText: "" } });
  await toPractice(page, id);
  await expect(page.getByTestId("practice-help-image")).toBeVisible();
  await expect(page.getByRole("button", { name: "Help", exact: true })).toHaveCount(0);
  await expect(page.getByTestId("practice-help-text")).toHaveCount(0);

  const l = ownLayout(1280, 720, 2);
  await click(page, l.next);
  await expectPlayed(page, DEFAULT_MEDIA.practiceFailAudio);
  await expect(page.getByTestId("practice-warning")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await onScreen(page, "practiceMapping");
});

test("the Help button of an own Practice task shows its label on hover inside the right panel, like the other buttons (#244)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, await withTask(page.request, ownTask({ A: "/participant/images/A.png", B: "/participant/images/B.png", Y: "/participant/images/Y.png" }), "Draw one arrow."));
  await toPractice(page, id);
  const cs = canvasSettings(1280, 720);
  const panel = rightPanelLayout(cs, 1);
  const tooltip = page.locator('[role="tooltip"]:not([data-state="closed"])');
  const look = () =>
    page.locator('[data-slot="tooltip-content"]:not([data-state="closed"])').evaluate((el) => {
      const c = getComputedStyle(el);
      return [c.backgroundColor, c.color, c.fontFamily, c.fontSize, c.borderTopLeftRadius, c.paddingTop, c.paddingLeft].join(" ");
    });

  await page.mouse.move(panel.replay.x, panel.replay.y);
  await expect(tooltip).toHaveText("Replay");
  const replay = await look();
  await page.mouse.move(600, 400);
  await expect(tooltip).toHaveCount(0);

  const help = page.getByRole("button", { name: "Help", exact: true });
  const box = (await help.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(tooltip).toHaveText("Help");
  expect(await look()).toBe(replay);
  const label = (await tooltip.boundingBox())!;
  expect(label.x).toBeGreaterThanOrEqual(cs.w - cs.rightSideWidth);
  expect(label.x + label.width).toBeLessThanOrEqual(cs.w);
  await page.mouse.move(600, 400);
  await expect(tooltip).toHaveCount(0);
});

test("the researcher draws the solution of a saved Practice task on its own page", async ({ page }) => {
  await apiAccount(page.request);
  const A = await uploadMedia(page.request, "A", "image", publicFile("/participant/images/A.png"));
  const B = await uploadMedia(page.request, "B", "image", publicFile("/participant/images/B.png"));
  const Y = await uploadMedia(page.request, "Y", "image", solidPng(40, 40));
  const C = await uploadMedia(page.request, "C", "image", publicFile("/participant/images/C.png"));
  const { id } = await savePracticeTask(page.request, ownTask({ A: A.link, B: B.link, Y: Y.link }));
  const stored = async () => ((await (await page.request.get(`${API}/api/practice-tasks/${id}`)).json()) as PracticeTaskEntry).task;

  await page.goto(`${ADMIN}/practice/edit/${id}`);
  await expect(page.getByRole("article", { name: "Practice Task" })).toBeVisible();
  await expect(page.getByTestId("practice-help-preview").locator("image")).toHaveCount(2);

  const canvas = page.getByTestId("practice-solution-canvas");
  await canvas.scrollIntoViewIfNeeded();
  await expect(canvas.locator("canvas.lower-canvas")).toBeVisible();
  // Before the images are loaded, the stored solution would replace what the test draws.
  await expect(canvas).toHaveAttribute("data-ready", "true");
  const box = (await canvas.locator("canvas.lower-canvas").boundingBox())!;
  const l = ownLayout(box.width, box.height, 2, { x: box.x, y: box.y }, EDITOR_FLAGS);
  // A and Y are where the stored task has them. Put B on the canvas and replace the solution with a weak arrow from B to Y.
  const a = l.area({ x: 0.2, y: 0.6 });
  const y = l.area({ x: 0.8, y: 0.75 });
  const b = l.area({ x: 0.55, y: 0.9 });
  await place(page, l.icon(1), b);
  await connect(page, l.arrow(1), b, y);
  // Clicking the A to Y arrow and the bin removes it.
  await click(page, { x: (a.x + y.x) / 2, y: (a.y + y.y) / 2 });
  await click(page, l.bin);
  await expect(page.getByTestId("practice-help-preview").locator("polygon")).toHaveCount(1);
  await expect(page.getByTestId("practice-help-preview").locator(`image[href="${B.link}"]`)).toHaveCount(1);

  await page.getByRole("button", { name: "Update practice task" }).click();
  await expect(page.getByText("Practice task updated successfully.")).toBeVisible();
  expect((await stored()).solution).toEqual([["B", "Y", 1]]);
  expect((await stored()).positions.B!.x).toBeCloseTo(0.55, 1);

  // Another image for B keeps its place and its arrow.
  await page.goto(`${ADMIN}/practice/edit/${id}`);
  await page.getByRole("button", { name: "Image of practice icon 2" }).click();
  await page.getByRole("menu", { name: "Image of practice icon 2" }).getByRole("menuitem", { name: "C" }).click();
  await expect(page.getByTestId("practice-help-preview").locator(`image[href="${C.link}"]`)).toHaveCount(1);
  await expect(page.getByTestId("practice-help-preview").locator("polygon")).toHaveCount(1);
  await page.getByRole("button", { name: "Update practice task" }).click();
  await expect(page.getByText("Practice task updated successfully.").last()).toBeVisible();
  expect((await stored()).solution).toEqual([["C", "Y", 1]]);
  expect((await stored()).positions.C!.x).toBeCloseTo(0.55, 1);
});

test("in the overview the researcher creates a Practice task, adds an icon after drawing without a crash, and duplicates the task (#26, #66)", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", (e) => errors.push(e));
  await apiAccount(page.request);
  for (const name of ["A", "B", "C"]) await uploadMedia(page.request, name, "image", publicFile(`/participant/images/${name}.png`));
  await uploadMedia(page.request, "Y", "image", solidPng(40, 40));

  await page.goto(`${ADMIN}/practice/overview`);
  // Without practice tasks the list says so instead of staying empty.
  await expect(page.getByRole("table", { name: "Practice Task Overview" })).toContainText('No practice tasks yet. Click "Add new practice task" to create one.');
  await page.getByRole("link", { name: "Add new practice task" }).click();
  await expect(page.getByRole("heading", { name: "Create Practice Task" })).toBeVisible();
  await page.getByLabel("Name").fill("Fishing task");
  await page.getByRole("button", { name: "Fixed icon of the practice task" }).click();
  await page.getByRole("menuitem", { name: "Y" }).click();
  await page.getByRole("button", { name: "Add icon" }).click();
  await page.getByRole("button", { name: "Add icon" }).click();
  await expect(page.getByRole("group", { name: /^Icon \d of the practice task$/ })).toHaveCount(2);

  const canvas = page.getByTestId("practice-solution-canvas");
  const editorLayout = async (nIcons: number) => {
    await canvas.scrollIntoViewIfNeeded();
    await expect(canvas).toHaveAttribute("data-ready", "true");
    const box = (await canvas.locator("canvas.lower-canvas").boundingBox())!;
    return ownLayout(box.width, box.height, nIcons, { x: box.x, y: box.y }, EDITOR_FLAGS);
  };
  let l = await editorLayout(2);
  const a = l.area({ x: 0.3, y: 0.6 });
  await place(page, l.icon(0), a);
  await connect(page, l.arrow(2), a, l.fixed);
  await expect(page.getByTestId("practice-help-preview").locator("polygon")).toHaveCount(1);

  // Adding an icon makes the canvas again with what was drawn; it used to crash here.
  await page.getByRole("button", { name: "Add icon" }).click();
  await expect(page.getByRole("group", { name: /^Icon \d of the practice task$/ })).toHaveCount(3);
  l = await editorLayout(3);
  await expect(page.getByTestId("practice-help-preview").locator("polygon")).toHaveCount(1);
  const c = l.area({ x: 0.5, y: 0.25 });
  await place(page, l.icon(2), c);
  await connect(page, l.arrow(-1), c, l.area({ x: 0.3, y: 0.6 }));
  await expect(page.getByTestId("practice-help-preview").locator("polygon")).toHaveCount(2);
  await page.getByRole("button", { name: "Create practice task" }).click();
  await expect(page.getByText("Practice task created successfully.")).toBeVisible();

  const tasks = async () => (await (await page.request.get(`${API}/api/practice-tasks`)).json()) as PracticeTaskEntry[];
  const created = (await tasks()).find((t) => t.name === "Fishing task")!;
  expect(created.task.icons.map((i) => i.name)).toEqual(["A", "B", "C"]);
  expect(created.task.fixedIcon.name).toBe("Y");
  expect(created.task.solution).toEqual([
    ["A", "Y", 2],
    ["C", "A", -1],
  ]);

  const table = page.getByRole("table", { name: "Practice Task Overview" });
  await table.getByRole("row").filter({ hasText: "Fishing task" }).getByRole("button", { name: "Duplicate practice task" }).click();
  await expect(page.getByText("Practice task successfully duplicated.")).toBeVisible();
  const copy = table.getByRole("row").filter({ hasText: "Fishing task (Copy)" });
  await expect(copy).toBeVisible();
  await copy.getByRole("link", { name: "Edit practice task" }).click();
  await expect(page.getByLabel("Name")).toHaveValue("Fishing task (Copy)");
  await editorLayout(3);
  await expect(page.getByTestId("practice-help-preview").locator("polygon")).toHaveCount(2);
  expect((await tasks()).find((t) => t.name === "Fishing task (Copy)")!.task).toEqual(created.task);
  expect(errors).toEqual([]);
});

test("the image and audio menus of the Practice task editor show the media folders, as in Study creation", async ({ page }) => {
  await apiAccount(page.request);
  const food = await uploadMedia(page.request, "food", "image", publicFile("/participant/images/A.png"));
  await uploadMedia(page.request, "smile", "image", solidPng(40, 40));
  const folder = (await (await page.request.post(`${API}/api/media-folders`, { data: { name: "Icons" } })).json()) as { id: string };
  expect((await page.request.patch(`${API}/api/media/${food.id}`, { data: { folderId: folder.id } })).ok()).toBe(true);

  await page.goto(`${ADMIN}/practice/creation`);
  await page.getByRole("button", { name: "Fixed icon of the practice task" }).click();
  const menu = page.getByRole("menu", { name: "Fixed icon of the practice task" });
  await expect(menu.getByRole("menuitem")).toHaveText(["None", "Icons", "smile"]);
  await menu.getByRole("menuitem", { name: "Icons" }).click();
  await page.getByRole("menuitem", { name: "food" }).click();
  await expect(page.getByRole("button", { name: "Fixed icon of the practice task" })).toHaveText(/food/);
});

test("studies pick a saved Practice task, which can't be deleted while they use it", async ({ page }) => {
  await apiAccount(page.request);
  const task = ownTask({ A: "/participant/images/A.png", B: "/participant/images/B.png", Y: "/participant/images/Y.png" });
  const used = await savePracticeTask(page.request, task, "Fishing");
  await savePracticeTask(page.request, task, "Sailing");
  const first = await createStudy(page.request, { ...studySettings({ consentText: "", topic: "Lake" }), practice: { ...studySettings().practice, taskId: used.id } });
  await page.request.post(`${API}/api/session-data`, { data: { studyId: first, session: { id: "p1", startedAt: new Date().toISOString() } } });

  // A second study picks the task in Study creation.
  const second = await createStudy(page.request, studySettings({ consentText: "", topic: "River" }));
  await page.goto(`${ADMIN}/study/edit/${second}`);
  await expect(page.getByRole("button", { name: "Practice task", exact: true })).toHaveText("Default");
  await page.getByRole("button", { name: "Practice task", exact: true }).click();
  await page.getByRole("menuitem", { name: "Fishing" }).click();
  await page.getByRole("button", { name: "Update study" }).click();
  await expect(page.getByText("Study updated successfully.")).toBeVisible();
  const saved = (await (await page.request.get(`${API}/api/studies/${second}`)).json()) as { settings: StudySettings };
  expect(saved.settings.practice.taskId).toBe(used.id);

  await page.goto(`${ADMIN}/practice/overview`);
  const row = page.getByRole("row").filter({ hasText: "Fishing" });
  await expect(row).toContainText("Lake, River");
  // The delete button of a task in use is disabled and says why, instead of asking first and refusing after.
  const remove = row.getByRole("button", { name: "Delete practice task" });
  await expect(remove).toHaveAttribute("aria-disabled", "true");
  await remove.hover();
  await expect(page.getByRole("tooltip")).toHaveText(`Can't be deleted: used in "Lake", "River". Choose another practice task in these studies first.`);
  await expect(remove).toBeDisabled();
  // A click anyway, as a researcher might, opens nothing.
  await remove.click({ force: true });
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // The editor warns that a study already has sessions.
  await row.getByRole("link", { name: "Edit practice task" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "participant sessions" })).toContainText('"Lake"');
  // "Used in" lines up with the fields, as Name does.
  const nameBox = (await page.getByLabel("Name").boundingBox())!;
  const usedIn = (await page.getByText("Lake, River", { exact: true }).boundingBox())!;
  expect(Math.abs(usedIn.x - nameBox.x)).toBeLessThan(2);

  await page.goto(`${ADMIN}/practice/overview`);
  await page.getByRole("row").filter({ hasText: "Sailing" }).getByRole("button", { name: "Delete practice task" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete practice task" }).click();
  await expect(page.getByText("Practice task successfully deleted!")).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Sailing" })).toHaveCount(0);
});
