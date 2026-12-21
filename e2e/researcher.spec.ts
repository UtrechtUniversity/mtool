import { DEFAULT_DIRECTION_ERROR_MESSAGE, DEFAULT_MEDIA, DEFAULT_PATH_ERROR_MESSAGE, DEFAULT_PRACTICE_HELP_TEXT, newBarChart, UNSUPPORTED_MEDIA_MESSAGE, type StudySettings } from "@mtool/schemas";
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { click, connect, createStudy, expectPlayed, exportRows, layout, place, played, publicFile, spyOnMedia, studySettings, submit, uploadMedia, waitForCanvas } from "./canvas";
import { ADMIN, API, apiAccount, buttonsInView, mailedLink, PARTICIPANT, saveStudy, uiLogin, uniqueEmail } from "./helpers";

const image = path.resolve("apps/participant/public/participant/images/food.png");
const video = path.resolve("apps/participant/public/participant/video/Bar chart tutorial video.mp4");
const audio = path.resolve("apps/participant/public/participant/audio/food.m4a");

test("a second tap on Sign up while registering shows no error (#427)", async ({ page }) => {
  const email = uniqueEmail("reg-twice");
  await page.goto(`${ADMIN}/registration`);
  await page.getByPlaceholder("Your Email").fill(email);
  await page.getByPlaceholder("Password", { exact: true }).fill("secret-password");
  await page.getByPlaceholder("Please re-type password").fill("secret-password");
  await page.getByRole("checkbox").check();
  // Two submits a frame apart, like "Go" on the iPad keyboard followed by a tap on Sign up.
  await page.locator("form").evaluate(async (form: HTMLFormElement) => {
    form.requestSubmit();
    await new Promise(requestAnimationFrame);
    form.requestSubmit();
  });
  await expect(page.getByRole("heading", { name: "Thank you for your registration!" })).toBeVisible();
  await expect(page.getByText("user already exists")).toHaveCount(0);
});

test("register, verify and log in", async ({ page }) => {
  const email = uniqueEmail("reg");
  await page.goto(`${ADMIN}/registration`);
  await page.getByPlaceholder("Your Email").fill(email);
  await page.getByPlaceholder("Password", { exact: true }).fill("secret-password");
  await page.getByPlaceholder("Please re-type password").fill("secret-password");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByText("Error: Please accept the terms and conditions.")).toBeVisible();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByRole("heading", { name: "Thank you for your registration!" })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByText("It can take a few minutes before the email arrives.")).toBeVisible();
  await expect(page.getByText("m-tool@uu.nl")).toBeVisible();

  // Through the app's links: a page.goto can collide with a navigation the page is still making.
  await page.getByRole("navigation").getByRole("link", { name: "Log in" }).click();
  await page.getByPlaceholder("Your Email").fill(email);
  await page.getByPlaceholder("Your Password").fill("secret-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Your account has not been verified!")).toBeVisible();
  await page.getByRole("button", { name: "Resent verification" }).click();
  await expect(page.getByRole("heading", { name: "Resend activation" })).toBeVisible();
  await expect(page.getByText("m-tool@uu.nl")).toBeVisible();

  const link = await mailedLink(page.request, email);
  await page.goto(link);
  await expect(page.getByText("Your account is now verified.")).toBeVisible();
  // Opening the link again still confirms (#115). In a new tab, as a page.goto can collide with the first one's redirect.
  const again = await page.context().newPage();
  await again.goto(link);
  await expect(again.getByText("Your account is now verified.")).toBeVisible();
  await again.close();
  await page.getByRole("navigation").getByRole("link", { name: "Log in" }).click();
  await page.getByPlaceholder("Your Email").fill(email);
  await page.getByPlaceholder("Your Password").fill("secret-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "Study Overview" })).toBeVisible();

  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(page.getByRole("navigation").getByRole("link", { name: "Log in" })).toBeVisible();
  await expect(page).toHaveURL(`${ADMIN}/`);
  await page.getByRole("navigation").getByRole("link", { name: "Studies", exact: true }).click();
  await expect(page.getByText("Sorry, you're not authorized! Please log in!")).toBeVisible();
});

test("a timed out login asks to log in again and returns to the page (#398)", async ({ page }) => {
  const { email, password } = await uiLogin(page);
  const nav = page.getByRole("navigation");
  const loginAgain = async () => {
    const box = page.locator("section").filter({ hasText: "Session timed out" });
    await box.getByPlaceholder("Your Email").fill(email);
    await box.getByPlaceholder("Your Password").fill(password);
    await box.getByRole("button", { name: "Log in" }).click();
  };
  await nav.getByRole("link", { name: "Media", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Media Overview" })).toBeVisible();
  await page.context().clearCookies();

  await nav.getByRole("link", { name: "Studies", exact: true }).click();
  await expect(page.getByText("Your login session has timed out. Please log in again.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Study Overview" })).toBeHidden();
  await loginAgain();
  await expect(page.getByRole("heading", { name: "Study Overview" })).toBeVisible();
  await expect(page).toHaveURL(`${ADMIN}/study/overview`);

  // Unsaved edits are kept while the researcher logs in again.
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByLabel("Name").fill("Kept after timeout");
  await page.context().clearCookies();
  await saveStudy(page, "Create study");
  await expect(page.getByText("Your login session has timed out. Please log in again.")).toBeVisible();
  // The box is the only notice, without the server's message as an error (#438).
  await expect(page.getByText("Sorry, you're not authorized! Please log in!")).toHaveCount(0);
  await loginAgain();
  await expect(page.getByLabel("Name")).toHaveValue("Kept after timeout");
  await saveStudy(page, "Create study");
  await expect(page.getByText("Study created successfully.")).toBeVisible();
});

const loginAfterTimeout = async (page: Page, { email, password }: { email: string; password: string }) => {
  const box = page.locator("section").filter({ hasText: "Session timed out" });
  await box.getByPlaceholder("Your Email").fill(email);
  await box.getByPlaceholder("Your Password").fill(password);
  await box.getByRole("button", { name: "Log in" }).click();
};

test("a study opened after the login timed out is loaded after logging in again", async ({ page }) => {
  const account = await uiLogin(page);
  await createStudy(page.request, studySettings({ topic: "Opened after timeout", consentText: "Keep this consent" }));
  await page.goto(`${ADMIN}/study/overview`);
  const edit = page.getByRole("row", { name: /Opened after timeout/ }).getByRole("link", { name: "Edit study" });
  await expect(edit).toBeVisible();
  await page.context().clearCookies();
  await edit.click();
  await loginAfterTimeout(page, account);
  await expect(page.getByLabel("Name")).toHaveValue("Opened after timeout");
  await saveStudy(page, "Update study");
  await expect(page.getByText("Study updated successfully.")).toBeVisible();
  const saved = (await (await page.request.get(`${API}/api/studies`)).json()) as { settings: StudySettings }[];
  expect(saved[0]!.settings.consentText).toContain("Keep this consent");
});

test("another account that logs in after a timeout doesn't get the page of the first", async ({ page, playwright }) => {
  const request = await playwright.request.newContext();
  const other = await apiAccount(request);
  await request.dispose();
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByLabel("Name").fill("Draft of the first");
  await page.context().clearCookies();
  await saveStudy(page, "Create study");
  await loginAfterTimeout(page, other);
  await expect(page.getByRole("heading", { name: "Study Overview" })).toBeVisible();
  await expect(page).toHaveURL(`${ADMIN}/study/overview`);
  await page.goBack();
  await expect(page.getByLabel("Name")).toHaveValue("");
});

test("a login in another tab also ends the timeout", async ({ page }) => {
  const account = await uiLogin(page);
  const nav = page.getByRole("navigation");
  await page.context().clearCookies();
  await nav.getByRole("link", { name: "Media", exact: true }).click();
  await expect(page.getByText("Your login session has timed out. Please log in again.")).toBeVisible();
  expect((await page.request.post(`${API}/api/login`, { data: account })).ok()).toBe(true);
  await nav.getByRole("link", { name: "Studies", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Study Overview" })).toBeVisible();
  await expect(page.getByText("Your login session has timed out. Please log in again.")).toBeHidden();
});

test("reset a forgotten password and cancel the account", async ({ page }) => {
  const { email } = await uiLogin(page);
  await page.goto(`${ADMIN}/reset-request`);
  await expect(page.getByText("m-tool@uu.nl")).toBeVisible();
  await page.getByPlaceholder("Your Email").fill(email);
  await page.getByRole("button", { name: "Request password reset" }).click();
  await expect(page.getByText("A mail has been sent to reset your password.")).toBeVisible();
  await page.goto(await mailedLink(page.request, email));
  await page.getByPlaceholder("Password", { exact: true }).fill("another-password");
  await page.getByPlaceholder("Please re-type password").fill("another-password");
  await page.getByRole("button", { name: "Set new password" }).click();
  await expect(page.getByText("Successful password reset!")).toBeVisible();
  await page.getByPlaceholder("Your Email").fill(email);
  await page.getByPlaceholder("Your Password").fill("another-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "Study Overview" })).toBeVisible();

  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("menuitem", { name: "Cancel account" }).click();
  await expect(page.getByText("All your data will be deleted and can not be restored!")).toBeVisible();
  await page.getByRole("button", { name: "Cancel account" }).click();
  await expect(page.getByRole("navigation").getByRole("link", { name: "Log in" })).toBeVisible();
});

test("upload, preview and delete media", async ({ page }) => {
  await uiLogin(page);
  await page.getByRole("link", { name: "Media" }).click();
  await expect(page.getByText("You can preview your media by clicking the eye button in the overview.")).toBeVisible();
  await page.getByRole("link", { name: "Upload media" }).click();
  const upload = page.getByRole("button", { name: "Upload media" });
  await expect(upload).toBeDisabled();
  await page.getByLabel("File").setInputFiles(image);
  await page.getByLabel("Name").fill("food icon");
  await page.getByLabel("Note").fill("from the practice task");
  await upload.click();
  await expect(page.getByText("File successfully uploaded!")).toBeVisible();
  await expect(page.getByRole("table", { name: "Media Overview" })).toBeVisible();

  await page.getByRole("link", { name: "Upload media" }).click();
  await page.getByLabel("File").setInputFiles(image);
  await page.getByLabel("Name").fill("food icon");
  await page.getByRole("button", { name: "Upload media" }).click();
  await expect(page.getByText("User media with given name and type has already been uploaded!")).toBeVisible();
  await expect(page.getByRole("heading", { name: "New Media" })).toBeVisible();

  await page.getByRole("button", { name: "Cancel" }).click();
  const table = page.getByRole("table", { name: "Media Overview" });
  await expect(table.getByRole("row", { name: /food\.png food icon image from the practice task/ })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search media" }).fill("Practice Task");
  await expect(table.getByRole("row")).toHaveCount(2);
  await page.getByRole("searchbox", { name: "Search media" }).fill("no such note");
  await expect(table.getByRole("row")).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Search media" }).fill("");
  await page.getByRole("button", { name: "Preview food icon" }).click();
  await expect(page.getByRole("img", { name: "food icon" })).toBeVisible();
  await page.getByRole("button", { name: "Delete food icon" }).click();
  await expect(page.getByText("Successfully deleted file!")).toBeVisible();
  await expect(table.getByRole("row")).toHaveCount(1);
});

test("the upload form does not ask for the type, and refuses a file of an unsupported type (#355)", async ({ page }) => {
  await apiAccount(page.request);
  for (const url of [`${ADMIN}/media/upload`, `${ADMIN}/study/creation`]) {
    await page.goto(url);
    if (url.endsWith("creation")) await page.getByRole("button", { name: "Upload media" }).click();
    const form = url.endsWith("creation") ? page.getByRole("dialog", { name: "New Media" }) : page.locator("body");
    const upload = form.getByRole("button", { name: "Upload media" });
    await form.getByLabel("Name").fill("welcome");
    await form.getByLabel("File").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
    await expect(form.getByRole("alert")).toHaveText(UNSUPPORTED_MEDIA_MESSAGE);
    await expect(upload).toBeDisabled();

    for (const file of [video, audio, image]) {
      await form.getByLabel("File").setInputFiles(file);
      await expect(form.getByText(path.basename(file))).toBeVisible();
      await expect(form.getByRole("alert")).toHaveCount(0);
      await expect(form.getByRole("radio")).toHaveCount(0);
      await expect(form.getByText("Type", { exact: true })).toHaveCount(0);
      await expect(upload).toBeEnabled();
    }
  }
});

test("after an upload Media overview shows the folder the file went into (#277)", async ({ page }) => {
  await apiAccount(page.request);
  const folder = (await (await page.request.post(`${API}/api/media-folders`, { data: { name: "Icons" } })).json()) as { id: string };
  await page.goto(`${ADMIN}/media/overview?folder=${folder.id}`);
  await page.getByRole("link", { name: "Upload media" }).click();
  await page.getByLabel("File").setInputFiles(image);
  await page.getByLabel("Name").fill("food icon");
  await page.getByRole("button", { name: "Upload media" }).click();
  await expect(page.getByText("File successfully uploaded!")).toBeVisible();
  await expect(page).toHaveURL(`${ADMIN}/media/overview?folder=${folder.id}`);
  const table = page.getByRole("table", { name: "Media Overview" });
  await expect(table.getByRole("row", { name: /food\.png food icon image/ })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Media folders" }).getByRole("button", { name: "Icons" })).toHaveAttribute("aria-current", "true");

  await page.goto(`${ADMIN}/media/upload`);
  await page.getByLabel("File").setInputFiles(publicFile("/participant/images/money.png"));
  await page.getByLabel("Name").fill("money icon");
  await page.getByRole("button", { name: "Upload media" }).click();
  await expect(page).toHaveURL(`${ADMIN}/media/overview`);
  await expect(table.getByRole("row", { name: /money\.png money icon image/ })).toBeVisible();

  const other = (await (await page.request.post(`${API}/api/media-folders`, { data: { name: "Sounds" } })).json()) as { id: string };
  await page.goto(`${ADMIN}/media/upload?folder=${folder.id}`);
  await page.getByLabel("File").setInputFiles(publicFile("/participant/images/A.png"));
  await page.getByLabel("Name").fill("letter icon");
  await page.getByRole("button", { name: "Folder" }).click();
  await page.getByRole("menuitem", { name: "Media / Sounds" }).click();
  await page.getByRole("button", { name: "Upload media" }).click();
  await expect(page).toHaveURL(`${ADMIN}/media/overview?folder=${other.id}`);
  await expect(table.getByRole("row", { name: /A\.png letter icon image/ })).toBeVisible();
});

test("search and rename media; a study using it keeps working", async ({ page }) => {
  await apiAccount(page.request);
  const food = await uploadMedia(page.request, "food icon", "image", image);
  await uploadMedia(page.request, "tutorial", "video", video);
  await uploadMedia(page.request, "money", "image", publicFile("/participant/images/money.png"));
  const settings = studySettings({ topic: "Renamed media" });
  settings.mapping1!.icons[0]!.image = { link: food.link };
  const studyId = await createStudy(page.request, settings);

  await page.goto(`${ADMIN}/media/overview`);
  const table = page.getByRole("table", { name: "Media Overview" });
  const search = page.getByRole("searchbox", { name: "Search media" });
  await expect(table.getByRole("row")).toHaveCount(4);
  for (const [term, rows] of [["FOOD ICON", 2], ["food.png", 2], ["image", 3], ["video", 2], ["nothing like this", 1], ["", 4]] as const) {
    await search.fill(term);
    await expect(table.getByRole("row")).toHaveCount(rows);
  }

  await page.getByRole("button", { name: "Rename tutorial" }).click();
  let dialog = page.getByRole("dialog", { name: "Rename media" });
  await dialog.getByLabel("Name").fill("food icon");
  await dialog.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(page.getByText("Media successfully renamed!").last()).toBeVisible();
  await expect(table.getByRole("row", { name: /\.mp4 food icon video/ })).toBeVisible();

  await page.getByRole("button", { name: "Rename money" }).click();
  dialog = page.getByRole("dialog", { name: "Rename media" });
  await dialog.getByLabel("Name").fill("food icon");
  await dialog.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(page.getByText("User media with given name and type has already been uploaded!")).toBeVisible();
  await dialog.getByLabel("Name").fill("meal");
  await dialog.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(page.getByText("Media successfully renamed!").last()).toBeVisible();
  await expect(table.getByRole("row", { name: /money\.png meal image/ })).toBeVisible();

  const participant = await (await page.request.get(`${API}/api/session-data?study-id=${studyId}`)).json();
  expect(participant.mapping1.icons[0].image).toBe(food.link);
  expect((await page.request.get(`${API}${food.link}`)).ok()).toBe(true);
});

test("renaming media leaves the export of a study that uses it unchanged, also for later participants (#24)", async ({ page }) => {
  await page.clock.install();
  await apiAccount(page.request);
  const fish = await uploadMedia(page.request, "fish stock", "image", image);
  const sea = await uploadMedia(page.request, "sea", "image", publicFile("/participant/images/money.png"));
  const settings = studySettings({ topic: "Renamed media in the export", practice: { ...studySettings().practice, activated: false } }, 2);
  settings.mapping1!.icons[0] = { name: "fish stock", image: { link: fish.link }, use: true };
  settings.mapping1!.fixedIcon = { ...settings.mapping1!.fixedIcon, image: { link: sea.link } };
  const id = await createStudy(page.request, settings);
  const model = (rows: string[]) => rows.filter((r) => r.includes(",mapping1,")).map((r) => r.split(",").slice(6, 9).join(","));
  const finished = (rows: string[]) => rows.filter((r) => r.includes(",mapping1,") && /,yes,[^,]+$/.test(r));

  const participate = async (n: number) => {
    await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await waitForCanvas(page, "mapping1");
    const l = layout(page, "mapping1", 2);
    const a = { x: 600, y: 300 };
    await place(page, l.icon(0), a);
    await connect(page, l.arrow(2), a, l.fixed);
    await click(page, l.next);
    await submit(page);
    await expect(page.getByText("Thank you for taking part")).toBeVisible();
    // Completed and the total duration are uploaded after the model; the export is compared once they are in.
    return exportRows(page.request, id, (r) => expect(finished(r)).toHaveLength(n));
  };
  const before = await participate(1);
  expect(model(before)).toEqual(["fish stock,sea,2"]);

  await page.goto(`${ADMIN}/media/overview`);
  for (const [from, to] of [["fish stock", "Fish"], ["sea", "Ocean"]] as const) {
    await page.getByRole("button", { name: `Rename ${from}` }).click();
    await page.getByRole("dialog", { name: "Rename media" }).getByLabel("Name").fill(to);
    await page.getByRole("dialog", { name: "Rename media" }).getByRole("button", { name: "Rename", exact: true }).click();
    await expect(page.getByText("Media successfully renamed!").last()).toBeVisible();
  }
  expect((await (await page.request.get(`${API}/api/studies/${id}/session-data.csv`)).text()).trim().split("\n")).toEqual(before);

  // Saving the study again in Study creation keeps the names it was made with.
  await page.goto(`${ADMIN}/study/overview`);
  await page.getByRole("row", { name: /^Renamed media in the export / }).getByRole("link", { name: "Edit study" }).click();
  await saveStudy(page, "Update study");
  await expect(page.getByText("Study updated successfully.")).toBeVisible();
  expect(model(await participate(2))).toEqual(["fish stock,sea,2", "fish stock,sea,2"]);
});

test("organise media in folders and pick a file from its folder in Study creation", async ({ page }) => {
  await apiAccount(page.request);
  await uploadMedia(page.request, "food icon", "image", image);
  await uploadMedia(page.request, "money", "image", publicFile("/participant/images/money.png"));
  await page.goto(`${ADMIN}/media/overview`);
  const table = page.getByRole("table", { name: "Media Overview" });
  const folders = page.getByRole("navigation", { name: "Media folders" });

  await page.getByRole("button", { name: "New folder" }).click();
  await page.getByRole("dialog", { name: "New folder" }).getByLabel("Folder name").fill("Fish stock");
  await page.getByRole("button", { name: "Create folder" }).click();
  await expect(page.getByText("Folder successfully created!")).toBeVisible();
  await folders.getByRole("button", { name: "Fish stock" }).click();
  await expect(page.getByText("Media / Fish stock")).toBeVisible();
  await expect(table.getByRole("row")).toHaveCount(1);
  await page.getByRole("button", { name: "New folder" }).click();
  await page.getByRole("dialog", { name: "New folder" }).getByLabel("Folder name").fill("Icons");
  await page.getByRole("button", { name: "Create folder" }).click();
  await expect(folders.getByRole("button", { name: "Icons" })).toBeVisible();

  // Drag a file onto a folder, and move one with the keyboard through its "Move" menu.
  await folders.getByRole("button", { name: "Media", exact: true }).click();
  await table.getByRole("row", { name: /food\.png/ }).dragTo(folders.getByRole("button", { name: "Icons" }));
  await expect(page.getByText("Media moved to Media / Fish stock / Icons.")).toBeVisible();
  await expect(table.getByRole("row", { name: /food\.png/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Move money" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Media / Fish stock", exact: true }).click();
  await expect(table.getByRole("row")).toHaveCount(1);

  // Renaming a file in a folder keeps its file name.
  await folders.getByRole("button", { name: "Icons" }).click();
  await page.getByRole("button", { name: "Rename food icon" }).click();
  const dialog = page.getByRole("dialog", { name: "Rename media" });
  await dialog.getByLabel("Name").fill("Meal");
  await dialog.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(table.getByRole("row", { name: /food\.png Meal image/ })).toBeVisible();

  // Moving a folder into its own subfolder is refused; dragging it to the top level works.
  await folders.getByRole("button", { name: "Fish stock" }).dragTo(folders.getByRole("button", { name: "Icons" }));
  await expect(page.getByText("A folder can't be moved into itself.")).toBeVisible();
  await folders.getByRole("button", { name: "Icons" }).dragTo(folders.getByRole("button", { name: "Media", exact: true }));
  await expect(page.getByText("Folder moved to Media.")).toBeVisible();

  // The same with the keyboard, through "Move folder".
  await folders.getByRole("button", { name: "Icons" }).click();
  await page.getByRole("button", { name: "Move folder" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Media / Icons" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Media / Fish stock", exact: true }).click();
  await expect(page.getByText("Folder moved to Media / Fish stock.")).toBeVisible();
  await page.getByRole("button", { name: "Move folder" }).focus();
  await page.keyboard.press("Enter");
  // The same message from the drag above may still be fading out, so wait for the move itself.
  const moved = page.waitForResponse((r) => r.url().includes("/api/media-folders/") && r.request().method() === "PATCH");
  await page.getByRole("menuitem", { name: "Media", exact: true }).click();
  expect((await moved).ok()).toBe(true);
  expect((await page.request.post(`${API}/api/media-folders`, { data: { name: "Empty" } })).ok()).toBe(true);

  await page.goto(`${ADMIN}/study/creation`);
  const screen1 = page.getByRole("article", { name: "Mapping Screen 1" });
  // The default images and audio stay selectable next to the folders.
  const pickDefault = async (letter: string) => {
    // A menu that is still closing would take the click on the button.
    await expect(page.getByRole("menu")).toHaveCount(0);
    await screen1.getByRole("button", { name: "Image of icon 1", exact: true }).click();
    await page.getByRole("menu", { name: "Image of icon 1" }).getByRole("menuitem", { name: "Default" }).click();
    await page.getByRole("menuitem", { name: letter, exact: true }).click();
  };
  // A name already on the screen is refused, since participants get one icon per name.
  await pickDefault("B");
  await expect(page.getByText('Mapping Screen 1 already has an icon named "B". Please choose a different image.')).toBeVisible();
  await expect(screen1.getByRole("button", { name: "Image of icon 1", exact: true })).toHaveText(/^A$/);
  await screen1.getByRole("button", { name: "Audio of icon 1", exact: true }).click();
  // Folders without a file of the type are left out: these hold only images.
  const audioMenu = page.getByRole("menu", { name: "Audio of icon 1" });
  await expect(audioMenu.getByRole("menuitem")).toHaveText(["None", "Default"]);
  await audioMenu.getByRole("menuitem", { name: "Default" }).click();
  await page.getByRole("menuitem", { name: "B", exact: true }).click();
  await expect(screen1.getByRole("button", { name: "Audio of icon 1", exact: true })).toHaveText(/^B$/);

  await screen1.getByRole("button", { name: "Image of icon 1", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Fish stock" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Empty" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Meal" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Icons" }).click();
  await page.getByRole("menuitem", { name: "Meal" }).click();
  await expect(screen1.getByRole("button", { name: "Image of icon 1", exact: true })).toHaveText(/Meal/);
  // Back to the default image of the icon.
  await pickDefault("A");
  await expect(screen1.getByRole("button", { name: "Image of icon 1", exact: true })).toHaveText(/^A$/);

  await page.getByRole("link", { name: "Media" }).click();
  await folders.getByRole("button", { name: "Icons" }).click();
  await page.getByRole("button", { name: "Rename folder" }).click();
  await page.getByRole("dialog", { name: "Rename folder" }).getByLabel("Folder name").fill("Images");
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(folders.getByRole("button", { name: "Images" })).toBeVisible();
  // Deleting a folder asks first; cancelling keeps it.
  await page.getByRole("button", { name: "Delete folder" }).click();
  const confirm = page.getByRole("dialog", { name: "Folder deletion" });
  await expect(confirm).toContainText("Folder Images will be deleted. Its files and folders move up to Media.");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(folders.getByRole("button", { name: "Images" })).toBeVisible();
  await page.getByRole("button", { name: "Delete folder" }).click();
  await confirm.getByRole("button", { name: "Delete folder" }).click();
  await expect(page.getByText("Folder deleted. Its files and folders moved up a level.")).toBeVisible();
  await expect(table.getByRole("row", { name: /food\.png Meal/ })).toBeVisible();
});

test("Media overview shows the folder of each file, also in search results from all folders (#278)", async ({ page }) => {
  await apiAccount(page.request);
  await uploadMedia(page.request, "food icon", "image", image);
  const money = await uploadMedia(page.request, "money", "image", publicFile("/participant/images/money.png"));
  const folder = async (name: string, parentId?: string) =>
    ((await (await page.request.post(`${API}/api/media-folders`, { data: { name, parentId } })).json()) as { id: string }).id;
  const icons = await folder("Icons", await folder("Fish stock"));
  await page.request.patch(`${API}/api/media/${money.id}`, { data: { folderId: icons } });

  await page.goto(`${ADMIN}/media/overview`);
  const table = page.getByRole("table", { name: "Media Overview" });
  const folderOf = (name: string) => table.getByRole("row", { name: new RegExp(name) }).getByRole("cell").nth(5);
  await expect(table.getByRole("columnheader", { name: "Folder" })).toBeVisible();
  await expect(folderOf("food icon")).toHaveText("Media");

  await page.getByRole("searchbox", { name: "Search media" }).fill("image");
  await expect(table.getByRole("row")).toHaveCount(3);
  await expect(folderOf("food icon")).toHaveText("Media");
  await expect(folderOf("money")).toHaveText("Media / Fish stock / Icons");
  await expect(folderOf("money").getByTitle("Media / Fish stock / Icons")).toBeVisible();

  // Sorting by folder puts the files of the top level first.
  await table.getByRole("columnheader", { name: "Folder" }).click();
  await expect(table.getByRole("row").nth(1)).toContainText("food icon");
  await table.getByRole("columnheader", { name: "Folder" }).click();
  await expect(table.getByRole("row").nth(1)).toContainText("money");

  await page.getByRole("searchbox", { name: "Search media" }).fill("");
  await page.getByRole("navigation", { name: "Media folders" }).getByRole("button", { name: "Icons" }).click();
  await expect(folderOf("money")).toHaveText("Media / Fish stock / Icons");
});

test("a name too long for its column is cut off and shown in full on hover", async ({ page }) => {
  await apiAccount(page.request);
  const name = "food icon for the practice task of the fisheries study in the north sea";
  await uploadMedia(page.request, name, "image", image);

  await page.goto(`${ADMIN}/media/overview`);
  const cell = page.getByRole("table", { name: "Media Overview" }).getByTitle(name);
  await expect(cell).toHaveText(name);
  expect(await cell.evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === "ellipsis")).toBe(true);

  // File name and Name share the width left by the fixed columns (#201), also next to the folders: these take
  // 600 px, with the four buttons in one column. Since the Folder column (#278) that is less than the widest
  // fixed columns; a column can be dragged wider (#241).
  for (const width of [1920, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    const widths = await page
      .getByRole("table", { name: "Media Overview" })
      .getByRole("columnheader")
      .evaluateAll((headers) => headers.map((h) => [h.textContent?.trim() ?? "", h.getBoundingClientRect().width] as const));
    const of = (name: string) => widths.find(([n]) => n === name)![1];
    expect(of("File name")).toBeCloseTo(of("Name"), 0);
    for (const name of ["File name", "Name"]) expect(of(name)).toBeGreaterThan(Math.max(of("Type"), of("Note")));
  }
});

test("in Media and Study overview, a column gets wider or narrower by dragging the border of its header (#241)", async ({ page }) => {
  await apiAccount(page.request);
  const name = "food icon for the practice task of the fisheries study in the north sea";
  await uploadMedia(page.request, name, "image", image);
  const description = "A study about the drivers of fish stocks in the North Sea, with two Mapping screens and a bar chart";
  await createStudy(page.request, studySettings({ topic: "Fish stock drivers", description }));
  await page.setViewportSize({ width: 1280, height: 720 });

  for (const [url, label, text, textColumn, fixed] of [
    [`${ADMIN}/media/overview`, "Media Overview", name, "Name", { Type: 80, Note: 100, "Added at": 140, Folder: 120, "": 160 }],
    [`${ADMIN}/study/overview`, "Study Overview", description, "Description", { "Created at": 175, "Updated at": 190, Actions: 310 }],
  ] as const) {
    await page.goto(url);
    const table = page.getByRole("table", { name: label });
    const cell = table.getByTitle(text);
    await expect(cell).toHaveText(text);
    const widths = async () =>
      Object.fromEntries(
        await table.getByRole("columnheader").evaluateAll((headers) => headers.map((h) => [h.textContent?.trim() ?? "", h.getBoundingClientRect().width] as const)),
      );
    const cutOff = () => cell.evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === "ellipsis");
    const header = table.getByRole("columnheader", { name: textColumn, exact: true });
    const dragBorder = async (column: Locator, dx: number) => {
      // A widened table scrolls sideways, which can take the border out of view.
      await column.locator("[data-resize]").scrollIntoViewIfNeeded();
      // Or underneath the pinned column of buttons (#358).
      await column.evaluate((th) => {
        const pinned = th.parentElement!.lastElementChild!;
        const covered = th.getBoundingClientRect().right - pinned.getBoundingClientRect().left;
        if (th !== pinned && covered > 0) th.closest("table")!.parentElement!.scrollLeft += covered;
      });
      const box = (await column.locator("[data-resize]").boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      // Inside the window, as Firefox drops the mouse outside it. Returns how far the mouse went.
      const to = Math.min(Math.max(1, x + dx), page.viewportSize()!.width - 1);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(to, y, { steps: 5 });
      await page.mouse.up();
      return to - x;
    };

    // The default widths stay those of #201.
    const before = await widths();
    for (const [column, width] of Object.entries(fixed)) expect(before[column]).toBeCloseTo(width, 0);
    expect(await cutOff()).toBe(true);

    // Wider with the mouse: the long text fits, the other columns keep their width, and nothing is sorted or selected.
    const dx = (await dragBorder(header, 400)) + (await dragBorder(header, 400));
    const wider = await widths();
    // Firefox and WebKit move the mouse to whole pixels, so with a column of a fractional width the two drags can be a pixel off.
    expect(Math.abs(wider[textColumn]! - (before[textColumn]! + dx))).toBeLessThanOrEqual(1);
    for (const column of Object.keys(before)) if (column !== textColumn) expect(wider[column]).toBeCloseTo(before[column]!, 0);
    expect(await cutOff()).toBe(false);
    await expect(header).not.toHaveAttribute("aria-sort");
    expect(await page.evaluate(() => getSelection()?.toString())).toBe("");

    // As narrow as it goes, the header still shows in full next to the border and the text is cut off with "..." again.
    // Twice, as scrolling the border into view can leave it halfway across the window.
    await dragBorder(header, -2000);
    await dragBorder(header, -2000);
    const narrow = (await header.boundingBox())!.width;
    expect(narrow).toBeGreaterThan(40);
    expect(narrow).toBeLessThan(before[textColumn]!);
    expect(await header.evaluate((h) => h.querySelector("[data-label]")!.getBoundingClientRect().right <= h.querySelector("[data-resize]")!.getBoundingClientRect().left)).toBe(true);
    expect(await cutOff()).toBe(true);
    // A click on the header still sorts.
    await header.click();
    await expect(header).toHaveAttribute("aria-sort", "ascending");

    // A column of buttons doesn't get narrower than its buttons, which stay usable.
    await dragBorder(table.getByRole("columnheader").last(), -2000);
    const actions = table.getByRole("row").nth(1).getByRole("cell").last();
    const right = (await actions.boundingBox())!;
    for (const button of await actions.locator("button, a").all()) {
      const box = (await button.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(right.x + right.width + 0.5);
      await button.click({ trial: true });
    }
  }
});

test("Study overview shows when each study was last saved, and a session of a participant doesn't change it (#279)", async ({ page }) => {
  await apiAccount(page.request);
  const fish = await createStudy(page.request, studySettings({ topic: "Fish stock" }));
  await createStudy(page.request, studySettings({ topic: "Wind energy" }));
  const session = { id: "p1", startedAt: new Date().toISOString(), duration: 9, finishedAt: new Date().toISOString() };
  expect((await page.request.post(`${API}/api/session-data`, { data: { studyId: fish, session } })).ok()).toBe(true);

  await page.goto(`${ADMIN}/study/overview`);
  const table = page.getByRole("table", { name: "Study Overview" });
  const header = table.getByRole("columnheader", { name: "Updated at" });
  const names = () => table.locator("tbody tr").evaluateAll((rows) => rows.map((r) => (r as HTMLTableRowElement).cells[0]!.textContent));
  const updated = table.getByRole("row", { name: /Fish stock/ }).getByRole("cell").nth(3);
  await expect(updated).toHaveText(/^\w{3} \w{3} \d{2} \d{4} \d{1,2}:\d{2}/);
  // The date and time fit the column, without "...".
  expect(await updated.locator("div").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await header.click();
  await expect(header).toHaveAttribute("aria-sort", "ascending");
  expect(await names()).toEqual(["Fish stock", "Wind energy"]);

  await page.goto(`${ADMIN}/study/edit/${fish}`);
  await saveStudy(page, "Update study");
  await expect(page.getByText("Study updated successfully.")).toBeVisible();
  await page.goto(`${ADMIN}/study/overview`);
  await header.click();
  await expect(header).toHaveAttribute("aria-sort", "ascending");
  expect(await names()).toEqual(["Wind energy", "Fish stock"]);
});

test("the action buttons in Media and Study overview stay in view when another column is made wider (#358)", async ({ page }) => {
  await apiAccount(page.request);
  await uploadMedia(page.request, "food icon", "image", image);
  await createStudy(page.request, studySettings({ topic: "Fish stock drivers" }));
  await page.setViewportSize({ width: 1280, height: 720 });

  for (const [url, label, column, buttons, button, title] of [
    [`${ADMIN}/media/overview`, "Media Overview", "File name", 4, "Rename food icon", "Rename media"],
    [`${ADMIN}/study/overview`, "Study Overview", "Name", 5, "Get study link", "Study link"],
  ] as const) {
    await page.goto(url);
    const table = page.getByRole("table", { name: label });
    const box = (await table.getByRole("columnheader", { name: column, exact: true }).locator("[data-resize]").boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(box.x + 500, y, { steps: 5 });
    await page.mouse.up();

    // Scrolled to the start, halfway and to the end.
    for (const part of [0, 0.5, 1]) {
      const overflow = await table.evaluate((el, part) => {
        const container = el.parentElement!;
        const overflow = container.scrollWidth - container.clientWidth;
        container.scrollLeft = overflow * part;
        return overflow;
      }, part);
      expect(overflow).toBeGreaterThan(300);
      expect(await buttonsInView(table)).toEqual(Array(buttons).fill(true));
    }
    await table.evaluate((el) => (el.parentElement!.scrollLeft = 0));
    await table.getByRole("button", { name: button }).click();
    await expect(page.getByRole("dialog", { name: title })).toBeVisible();
  }
});

test("the columns of Study overview don't overlap in a narrow window or on a phone (#406)", async ({ page }) => {
  await apiAccount(page.request);
  await createStudy(page.request, studySettings({ topic: "Fish stock drivers in the North Sea", description: "Which drivers fishermen see behind the catch" }));
  await page.goto(`${ADMIN}/study/overview`);
  const table = page.getByRole("table", { name: "Study Overview" });
  await expect(table.getByRole("row")).toHaveCount(2);

  for (const width of [1280, 1000, 800, 600, 390]) {
    await page.setViewportSize({ width, height: 720 });
    await table.evaluate((el) => (el.parentElement!.scrollLeft = 0));
    // Each header shows its name in full, and Name and Description aren't hidden under the action buttons.
    const headers = await table.getByRole("columnheader").evaluateAll((ths) =>
      ths.map((th) => {
        const label = th.querySelector("[data-label]")!.getBoundingClientRect();
        const box = th.getBoundingClientRect();
        return { name: th.textContent, fits: label.left >= box.left && label.right <= box.right, inView: th.contains(document.elementFromPoint(label.left + 1, label.top + label.height / 2)) };
      }),
    );
    for (const h of headers) expect(h.fits, `${h.name} at ${width}px`).toBe(true);
    for (const h of headers.slice(0, 2)) expect(h.inView, `${h.name} at ${width}px`).toBe(true);
  }
});

test("a column of buttons made narrow while a Media search finds nothing is wide enough for its buttons again once rows are back (#241)", async ({ page }) => {
  await apiAccount(page.request);
  await uploadMedia(page.request, "food icon", "image", image);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`${ADMIN}/media/overview`);
  const table = page.getByRole("table", { name: "Media Overview" });
  await expect(table.getByTitle("food icon")).toBeVisible();
  const search = page.getByRole("searchbox", { name: "Search media" });
  await search.fill("nothing matches this");
  await expect(table.getByTitle("food icon")).toBeHidden();

  const border = table.getByRole("columnheader").last().locator("[data-resize]");
  const box = (await border.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(1, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();

  await search.fill("");
  const actions = table.getByRole("row").nth(1).getByRole("cell").last();
  await expect(actions.locator("button, a").first()).toBeVisible();
  const right = (await actions.boundingBox())!;
  for (const button of await actions.locator("button, a").all()) {
    const b = (await button.boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(right.x + right.width + 0.5);
  }
});

test("notifications disappear by themselves", async ({ page }) => {
  await uiLogin(page);
  await page.getByRole("link", { name: "Media" }).click();
  await page.getByRole("link", { name: "Upload media" }).click();
  await page.getByLabel("File").setInputFiles(image);
  await page.getByLabel("Name").fill("food icon");
  await page.getByRole("button", { name: "Upload media" }).click();
  const message = page.getByText("File successfully uploaded!");
  await expect(message).toBeVisible();
  await expect(message).toBeHidden({ timeout: 10_000 });
});

test("duplicate a study with a unique name; names are unique per researcher", async ({ page }) => {
  await apiAccount(page.request);
  await createStudy(page.request, studySettings({ topic: "Fish stock" }));
  await createStudy(page.request, studySettings({ topic: "Wind" }));

  let release = () => {};
  const studiesLoaded = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/studies", async (route) => {
    await studiesLoaded;
    await route.continue();
  });
  await page.goto(`${ADMIN}/study/overview`);
  await expect(page.getByText("Loading studies...")).toBeVisible();
  release();
  await expect(page.getByText("Loading studies...")).toBeHidden();
  await page.unroute("**/api/studies");

  const fish = page.getByRole("row", { name: /^Fish stock(?! \()/ });
  await fish.getByRole("button", { name: "Duplicate study" }).click();
  await expect(page.getByText("Study successfully duplicated.")).toBeVisible();
  await expect(page.getByRole("row", { name: /^Fish stock \(Copy\) / })).toBeVisible();
  await fish.getByRole("button", { name: "Duplicate study" }).click();
  await expect(page.getByRole("row", { name: /^Fish stock \(Copy 2\) / })).toBeVisible();

  await page.getByRole("row", { name: /^Wind / }).getByRole("link", { name: "Edit study" }).click();
  await page.getByLabel("Name").fill("Fish stock");
  await saveStudy(page, "Update study");
  await expect(page.getByText("You already have a study with this name. Please choose another name.")).toBeVisible();

  // Another researcher may use the same name.
  await page.context().clearCookies();
  await apiAccount(page.request);
  await createStudy(page.request, studySettings({ topic: "Fish stock" }));
});

// Surya's version did not save a renamed study, and could say a save succeeded before it had (#75).
test("a renamed study is saved under its new name, and a failed save says so instead of success", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ topic: "Fish stock" }));
  await page.goto(`${ADMIN}/study/overview`);
  await page.getByRole("row", { name: /^Fish stock / }).getByRole("link", { name: "Edit study" }).click();
  await page.getByLabel("Name").fill("Fish stock 2024");

  await page.route(`**/api/studies/${id}`, (route) => (route.request().method() === "PUT" ? route.fulfill({ status: 500, json: { message: "Server error" } }) : route.fallback()));
  await saveStudy(page, "Update study");
  await expect(page.getByText("Server error")).toBeVisible();
  await expect(page.getByText("Study updated successfully.")).toHaveCount(0);
  await expect(page.getByLabel("Name")).toHaveValue("Fish stock 2024");
  await page.unroute(`**/api/studies/${id}`);

  await saveStudy(page, "Update study");
  await expect(page.getByText("Study updated successfully.")).toBeVisible();
  await expect(page.getByRole("row", { name: /^Fish stock 2024 / })).toBeVisible();
  await expect(page.getByRole("row", { name: /^Fish stock / })).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole("row", { name: /^Fish stock 2024 / })).toBeVisible();
  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await expect(page).toHaveTitle("Fish stock 2024");
});

test("the file chooser offers the supported formats and files over 100 MB are refused", async ({ page }, testInfo) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/media/upload`);
  const accept = (await page.getByLabel("File").getAttribute("accept"))!.split(",");
  expect(accept).toEqual(expect.arrayContaining([".mp4", ".mp3", ".png"]));
  await expect(page.getByText("the maximum file size allowed is 100 MB")).toBeVisible();

  const tooLarge = testInfo.outputPath("too-large.mp4");
  await writeFile(tooLarge, Buffer.alloc(100 * 1024 * 1024 + 1));
  await page.getByLabel("File").setInputFiles(tooLarge);
  await page.getByLabel("Name").fill("too large");
  await page.getByRole("button", { name: "Upload media" }).click();
  await expect(page.getByText("Media file is too large. Allowed are 100 Mb.")).toBeVisible();
});

test("upload a video and play audio and video in Media Preview", async ({ page }) => {
  await spyOnMedia(page);
  await uiLogin(page);
  await page.goto(`${ADMIN}/media/upload`);
  await page.getByLabel("File").setInputFiles(video);
  await page.getByLabel("Name").fill("bar chart video");
  await page.getByRole("button", { name: "Upload media" }).click();
  await expect(page.getByText("File successfully uploaded!")).toBeVisible();
  const sound = await uploadMedia(page.request, "food sound", "audio", audio);

  await page.goto(`${ADMIN}/media/overview`);
  await expect(page.getByRole("row", { name: /Bar chart tutorial video\.mp4 bar chart video video/ })).toBeVisible();

  await page.getByRole("button", { name: "Preview food sound" }).click();
  await expect(page.getByText("File: food.m4a")).toBeVisible();
  await page.getByRole("button", { name: "Play" }).click();
  await expectPlayed(page, sound.link);
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();

  await page.getByRole("button", { name: "Preview bar chart video" }).click();
  await expect(page.getByText("File Bar chart tutorial video.mp4")).toBeVisible();
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await expect.poll(async () => (await played(page)).at(-1)).toMatch(/Bar chart tutorial video\.mp4$/);
});

test("a tall dialog stays on a short screen and scrolls its body (#199)", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await uiLogin(page);
  await page.getByRole("link", { name: "Add new study" }).click();
  await page.getByRole("button", { name: "Upload media" }).click();
  const dialog = page.getByRole("dialog", { name: "New Media" });
  const title = dialog.getByRole("heading", { name: "New Media" });
  const upload = dialog.getByRole("button", { name: "Upload media" });
  const lastField = dialog.getByRole("button", { name: "Folder" });

  await expect(dialog).toBeInViewport({ ratio: 1 });
  // Otherwise the test would pass without anything to scroll.
  expect(
    await lastField.evaluate((el) => {
      let body = el.parentElement;
      while (body && getComputedStyle(body).overflowY !== "auto") body = body.parentElement;
      return !!body && body.scrollHeight > body.clientHeight;
    })
  ).toBe(true);
  await expect(title).toBeInViewport({ ratio: 1 });
  await expect(upload).toBeInViewport({ ratio: 1 });

  await lastField.scrollIntoViewIfNeeded();
  await expect(lastField).toBeInViewport({ ratio: 1 });
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await expect(title).toBeInViewport({ ratio: 1 });
  await expect(upload).toBeInViewport({ ratio: 1 });
});

test("every other dialog of the admin app fits a 1024 by 600 screen with its title and buttons (#199)", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await apiAccount(page.request);
  await uploadMedia(page.request, "food icon", "image", image);
  await createStudy(page.request, studySettings({ topic: "Short screen" }));
  const task = {
    icons: [{ name: "A", image: { link: "/participant/images/A.png" } }],
    fixedIcon: { name: "Y", image: { link: "/participant/images/Y.png" } },
    positions: { A: { x: 0.2, y: 0.6 }, Y: { x: 0.8, y: 0.75 } },
    solution: [["A", "Y", 2]],
  };
  expect((await page.request.post(`${API}/api/practice-tasks`, { data: { name: "Short task", task } })).ok()).toBe(true);

  const fits = async (title: string, buttons: string[], close = "Cancel") => {
    const dialog = page.getByRole("dialog", { name: title });
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole("heading", { name: title })).toBeInViewport({ ratio: 1 });
    for (const name of [...buttons, close]) await expect(dialog.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
    await dialog.getByRole("button", { name: close, exact: true }).click();
    await expect(dialog).toBeHidden();
  };

  await page.goto(`${ADMIN}/media/overview`);
  await page.getByRole("button", { name: "Rename food icon" }).click();
  await fits("Rename media", ["Rename"]);
  await page.getByRole("button", { name: "New folder" }).click();
  await fits("New folder", ["Create folder"]);
  await page.getByRole("button", { name: "New folder" }).click();
  await page.getByRole("dialog", { name: "New folder" }).getByLabel("Folder name").fill("Icons");
  await page.getByRole("button", { name: "Create folder" }).click();
  await page.getByRole("navigation", { name: "Media folders" }).getByRole("button", { name: "Icons" }).click();
  await page.getByRole("button", { name: "Rename folder" }).click();
  await fits("Rename folder", ["Rename"]);

  await page.goto(`${ADMIN}/study/overview`);
  const row = page.getByRole("row", { name: /Short screen/ });
  await row.getByRole("button", { name: "Get study link" }).click();
  await fits("Study link", ["Copy link"], "Close");
  await row.getByRole("button", { name: "Download study data" }).click();
  await fits("Study download", [], "Close");
  await row.getByRole("button", { name: "Delete study" }).click();
  await fits("Study deletion", ["Delete study"]);

  await page.goto(`${ADMIN}/practice/overview`);
  await page.getByRole("row").filter({ hasText: "Short task" }).getByRole("button", { name: "Delete practice task" }).click();
  await fits("Practice task deletion", ["Delete practice task"]);
});

test("the icons of the action buttons and folders are painted in the browser (#207)", async ({ page }) => {
  await apiAccount(page.request);
  await createStudy(page.request, studySettings({ topic: "Painted icons" }));
  /** Pixels of a screenshot of the icon that differ from its corner, which the mask leaves as background, and all its pixels. */
  const ink = async (icon: ReturnType<Page["locator"]>) => {
    const png = (await icon.screenshot({ animations: "disabled" })).toString("base64");
    return page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, img.width, img.height);
      let painted = 0;
      for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i]! - data[0]!) + Math.abs(data[i + 1]! - data[1]!) + Math.abs(data[i + 2]! - data[2]!) > 60) painted++;
      return { painted, all: data.length / 4 };
    }, png);
  };

  await page.goto(`${ADMIN}/study/overview`);
  const row = page.getByRole("row", { name: /Painted icons/ });
  for (const name of ["Edit study", "Download study data", "Get study link", "Duplicate study", "Delete study"]) {
    const icon = row.getByRole(name === "Edit study" ? "link" : "button", { name }).locator('[data-slot="icon"]');
    await expect(icon).toBeVisible();
    const { painted, all } = await ink(icon);
    // A shape, not nothing and not the whole square without its mask.
    expect(painted, name).toBeGreaterThan(all * 0.05);
    expect(painted, name).toBeLessThan(all * 0.9);
  }
  await page.goto(`${ADMIN}/media/overview`);
  const folder = page.getByRole("button", { name: "New folder" }).locator('[data-slot="icon"]');
  const { painted, all } = await ink(folder);
  expect(painted).toBeGreaterThan(all * 0.05);
  expect(painted).toBeLessThan(all * 0.9);
});

test("upload images, audio and video in Study creation and select them right away", async ({ page }) => {
  await uiLogin(page);
  await page.getByRole("link", { name: "Add new study" }).click();
  await page.getByLabel("Name").fill("Upload while creating");

  const uploadInDialog = async (file: string, name: string) => {
    await page.getByRole("button", { name: "Upload media" }).click();
    const dialog = page.getByRole("dialog", { name: "New Media" });
    await dialog.getByLabel("File").setInputFiles(file);
    await dialog.getByLabel("Name").fill(name);
    await dialog.getByRole("button", { name: "Upload media" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(`File successfully uploaded! "${name}" can now be selected.`)).toBeVisible();
  };
  await uploadInDialog(image, "own food icon");
  await uploadInDialog(audio, "own food sound");
  await uploadInDialog(video, "own intro video");

  await page.getByRole("button", { name: "Upload media" }).click();
  const dialog = page.getByRole("dialog", { name: "New Media" });
  await dialog.getByLabel("File").setInputFiles(image);
  await dialog.getByLabel("Name").fill("own food icon");
  await dialog.getByRole("button", { name: "Upload media" }).click();
  await expect(dialog.getByText("User media with given name and type has already been uploaded!")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByLabel("Name")).toHaveValue("Upload while creating");

  const screen1 = page.getByRole("article", { name: "Mapping Screen 1" });
  await screen1.getByRole("button", { name: "Image of icon 1", exact: true }).click();
  await page.getByRole("menuitem", { name: "own food icon" }).click();
  await expect(screen1.getByRole("button", { name: "Image of icon 1", exact: true })).toHaveText(/own food icon/);
  await screen1.getByRole("button", { name: "Audio of icon 1", exact: true }).click();
  await page.getByRole("menuitem", { name: "own food sound" }).click();
  await expect(screen1.getByRole("button", { name: "Audio of icon 1", exact: true })).toHaveText(/own food sound/);
  await page.getByRole("button", { name: "Introduction video mental model practice task" }).click();
  await page.getByRole("menuitem", { name: "own intro video" }).click();
  await expect(page.getByRole("button", { name: "Introduction video mental model practice task" })).toHaveText(/own intro video/);
  await page.getByRole("button", { name: "Introduction video mental model practice task" }).click();
  await expect(page.getByRole("menuitem", { name: "own food icon" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: "Media" }).click();
  await expect(page.getByRole("row", { name: /own food icon/ })).toBeVisible();
});

test("create, edit, share, download and delete a study", async ({ page }) => {
  await uiLogin(page);
  await page.getByRole("link", { name: "Add new study" }).click();
  await expect(page.getByRole("heading", { name: "Study creation" })).toBeVisible();
  await saveStudy(page, "Create study");
  await expect(page.getByText("Error: Could not create study. Make sure fields are correctly set.")).toBeVisible();

  await page.getByLabel("Name").fill("Fish stock");
  await page.getByLabel("Welcome message").fill("Welcome to the study");
  await page.getByLabel("End of study message").fill("Thank you");
  await page.getByLabel("Survey").fill("https://survey.example/?id={USER_ID}");
  await expect(page.getByRole("checkbox", { name: "Mapping screen 2", exact: true })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Bar chart screen" })).not.toBeChecked();
  await expect(page.getByRole("article", { name: "Mapping Screen 2" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bar chart tutorial video" })).toHaveCount(0);
  await page.getByRole("checkbox", { name: "positive and negative" }).check();
  await expect(page.getByRole("checkbox", { name: "neutral" })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "weighted arrows" })).toBeChecked();
  await page.getByRole("checkbox", { name: "weighted arrows" }).uncheck();
  const customConcepts = page.getByRole("checkbox", { name: "Allow participants to create custom concepts" });
  await expect(customConcepts).not.toBeChecked();
  await customConcepts.check();

  const screen1 = page.getByRole("article", { name: "Mapping Screen 1" });
  await screen1.getByRole("button", { name: "Fixed icon end position of Mapping Screen 1" }).click();
  await expect(screen1.getByRole("menuitem")).toHaveText(["top", "center", "bottom"]);
  await screen1.getByRole("menuitem", { name: "top" }).click();
  const movable = screen1.getByRole("checkbox", { name: "Fixed icon end of Mapping Screen 1 movable" });
  await expect(movable).not.toBeChecked();
  await movable.check();
  await expect(screen1.getByRole("group")).toHaveCount(15);
  await screen1.getByRole("button", { name: "Delete icon 15" }).click();
  await screen1.getByRole("button", { name: "Delete icon 14" }).click();
  await screen1.getByRole("button", { name: "Add icon" }).click();
  await screen1.getByRole("button", { name: "Add icon" }).click();
  await expect(screen1.getByRole("group")).toHaveCount(15);
  await screen1.getByRole("checkbox", { name: "Use icon 2" }).uncheck();
  await expect(screen1.getByRole("textbox", { name: "Label of icon 1", exact: true })).toHaveAttribute("maxlength", "100");
  await screen1.getByRole("textbox", { name: "Label of icon 1", exact: true }).fill("Catch per year");
  await saveStudy(page, "Create study");

  await expect(page.getByText("Study created successfully.")).toBeVisible();
  const row = page.getByRole("row", { name: /Fish stock/ });
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: "Get study link" }).click();
  const dialog = page.getByRole("dialog", { name: "Study link" });
  await expect(dialog.getByRole("link", { name: /http:\/\/localhost:5174\/studies\// })).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();

  await row.getByRole("link", { name: "Edit study" }).click();
  await expect(page.getByRole("heading", { name: "Fish stock" })).toBeVisible();
  await expect(page.getByLabel("Survey")).toHaveValue("https://survey.example/?id={USER_ID}");
  await expect(page.getByRole("checkbox", { name: "Mapping screen 2", exact: true })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "weighted arrows" })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Allow participants to create custom concepts" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Fixed icon end position of Mapping Screen 1" })).toHaveText("top");
  await expect(page.getByRole("checkbox", { name: "Fixed icon end of Mapping Screen 1 movable" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Use icon 2" })).not.toBeChecked();
  await expect(page.getByRole("textbox", { name: "Label of icon 1", exact: true })).toHaveValue("Catch per year");
  await expect(page.getByRole("textbox", { name: "Label of icon 2", exact: true })).toHaveValue("");
  await page.getByLabel("Description").fill("About fish");
  await saveStudy(page, "Update study");
  await expect(page.getByText("Study updated successfully.")).toBeVisible();
  await expect(page.getByRole("row", { name: /Fish stock About fish/ })).toBeVisible();

  await row.getByRole("button", { name: "Download study data" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Click on this link to download the study data" }).click();
  expect((await download).suggestedFilename()).toMatch(/^mtool_.*\.csv$/);
  await page.getByRole("dialog", { name: "Study download" }).getByRole("button", { name: "Close", exact: true }).click();

  await row.getByRole("button", { name: "Delete study" }).click();
  await page.getByRole("dialog", { name: "Study deletion" }).getByRole("button", { name: "Delete study" }).click();
  await expect(page.getByText("Study successfully deleted!")).toBeVisible();
  await expect(page.getByRole("row", { name: /Fish stock/ })).toHaveCount(0);
});

test("a study is saved without a welcome and end of study message, and a message can be cleared later (#349)", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByRole("button", { name: "Create study" }).last().click();
  await expect(page.getByText("Error: Could not create study. Make sure fields are correctly set.")).toBeVisible();
  // Only the name is missing.
  await expect(page.locator("[data-warning]")).toHaveCount(1);
  await page.getByLabel("Name").fill("No messages");
  await page.getByRole("button", { name: "Create study" }).last().click();
  await expect(page.getByText("Study created successfully.")).toBeVisible();

  const edit = page.getByRole("row", { name: /No messages/ }).getByRole("link", { name: "Edit study" });
  for (const [welcome, thanks] of [["Hi", "Bye"], ["", ""]] as const) {
    await edit.click();
    await page.getByLabel("Welcome message").fill(welcome);
    await page.getByLabel("End of study message").fill(thanks);
    await page.getByRole("button", { name: "Update study" }).last().click();
    await expect(page.getByText("Study updated successfully.")).toBeVisible();
    await page.reload();
  }
  await edit.click();
  await expect(page.getByLabel("Welcome message")).toHaveText("");
  await expect(page.getByLabel("End of study message")).toHaveText("");
});

test("several icons of a Mapping screen are deleted at once", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByLabel("Name").fill("Few icons");
  await page.getByLabel("Welcome message").fill("Hi");
  await page.getByLabel("End of study message").fill("Bye");
  await page.getByRole("checkbox", { name: "Mapping screen 2", exact: true }).check();

  const screen1 = page.getByRole("article", { name: "Mapping Screen 1" });
  const screen2 = page.getByRole("article", { name: "Mapping Screen 2" });
  const images = async () => (await screen1.getByRole("button", { name: /^Image of icon \d+$/ }).allTextContents()).map((t) => t.trim());
  const before = await images();
  expect(before).toHaveLength(15);
  const deleteSelected = screen1.getByRole("button", { name: /^Delete selected/ });
  await expect(deleteSelected).toBeDisabled();
  await expect(deleteSelected).toHaveText("Delete selected (0)");

  await screen1.getByRole("checkbox", { name: "Select icon 2", exact: true }).check();
  await screen1.getByRole("checkbox", { name: "Select icon 3", exact: true }).check();
  await screen1.getByRole("checkbox", { name: "Select icon 5", exact: true }).check();
  await expect(screen1.getByRole("checkbox", { name: "Use icon 2", exact: true })).toBeChecked();
  await expect(deleteSelected).toHaveText("Delete selected (3)");
  await expect(screen2.getByRole("button", { name: /^Delete selected/ })).toHaveText("Delete selected (0)");

  await deleteSelected.click();
  const dialog = page.getByRole("dialog", { name: "Icon deletion" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(screen1.getByRole("group")).toHaveCount(15);
  await deleteSelected.click();
  await dialog.getByRole("button", { name: "Delete icons" }).click();
  await expect(screen1.getByRole("group")).toHaveCount(12);
  await expect(deleteSelected).toBeDisabled();
  const after = before.filter((_, i) => ![1, 2, 4].includes(i));
  expect(await images()).toEqual(after);

  await screen2.getByRole("checkbox", { name: "Select all icons of Mapping Screen 2" }).check();
  await expect(screen2.getByRole("button", { name: /^Delete selected/ })).toHaveText("Delete selected (15)");
  await screen2.getByRole("checkbox", { name: "Select icon 1", exact: true }).uncheck();
  await screen2.getByRole("button", { name: /^Delete selected/ }).click();
  await dialog.getByRole("button", { name: "Delete icons" }).click();
  await expect(screen2.getByRole("group")).toHaveCount(1);

  await saveStudy(page, "Create study");
  await expect(page.getByText("Study created successfully.")).toBeVisible();
  await page.getByRole("row", { name: /Few icons/ }).getByRole("link", { name: "Edit study" }).click();
  await expect(page.getByRole("heading", { name: "Few icons" })).toBeVisible();
  await expect(screen1.getByRole("group")).toHaveCount(12);
  expect(await images()).toEqual(after);
  await expect(screen2.getByRole("group")).toHaveCount(1);
  await expect(screen2.getByRole("button", { name: "Image of icon 1" })).toHaveText(before[0]!);
});

test("a bar chart with an increment that does not divide the range is refused, with the message next to the field", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  // Name stays empty at first: its warning must not take the scroll away from the bar chart.
  await page.getByLabel("Welcome message").fill("Hi");
  await page.getByLabel("End of study message").fill("Bye");
  await page.getByRole("checkbox", { name: "Bar chart screen" }).check();
  const bar = page.getByRole("article", { name: "Bar Chart" });
  for (const [label, value] of [
    ["Title", "Catch"],
    ["X-Axis Title", "Year"],
    ["X-Axis Start", "2020"],
    ["X-Axis End", "2030"],
    ["X-Axis Increment", "3"],
    ["Y-Axis Title", "Fish"],
    ["Y-Axis Start", "0"],
    ["Y-Axis End", "10"],
    ["Y-Axis Increment", "1"],
  ]) {
    await bar.getByLabel(label!, { exact: true }).fill(value!);
  }
  await saveStudy(page, "Create study");
  const message = "The X-axis increment must divide the range from X-axis start to X-axis end (2020 to 2030) evenly.";
  await expect(page.getByRole("region", { name: /Notifications/ }).getByText(message)).toBeVisible();
  // Next to the increment field too, not only in the notification (#187).
  await expect(bar.getByText(message)).toBeVisible();
  await expect(bar.getByLabel("X-Axis Increment")).toHaveAttribute("aria-invalid", "true");
  await expect(bar.getByLabel("X-Axis Increment")).toBeInViewport();
  await expect(page.getByLabel("Name")).not.toBeInViewport();
  // A zero increment and a start after the end mark the fields they are about.
  await bar.getByLabel("X-Axis Increment").fill("0");
  await saveStudy(page, "Create study");
  const zero = "Bar chart X-axis increment has to be larger than zero.";
  await expect(page.getByRole("region", { name: /Notifications/ }).getByText(zero)).toBeVisible();
  await expect(bar.getByText(zero)).toBeVisible();
  await expect(bar.getByLabel("X-Axis Increment")).toHaveAttribute("aria-invalid", "true");
  await expect(bar.getByLabel("X-Axis Increment")).toBeInViewport();
  await bar.getByLabel("X-Axis Increment").fill("5");
  await bar.getByLabel("X-Axis End", { exact: true }).fill("2010");
  await saveStudy(page, "Create study");
  await expect(page.getByRole("region", { name: /Notifications/ }).getByText("Bar chart X-axis start has to be smaller than X-axis end.")).toBeVisible();
  await expect(bar.getByLabel("X-Axis Start", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await expect(bar.getByLabel("X-Axis End", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await expect(bar.getByLabel("X-Axis Increment")).not.toHaveAttribute("aria-invalid");
  await bar.getByLabel("X-Axis End", { exact: true }).fill("2030");
  await expect(bar.getByText(message)).toHaveCount(0);
  await page.getByLabel("Name").fill("Bars");
  await saveStudy(page, "Create study");
  await expect(page.getByText("Study created successfully.")).toBeVisible();
});

test("the save button at the top of Study creation does the same as the one at the bottom, with its messages in view (#370)", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  await expect(page.getByRole("button", { name: "Create study" })).toHaveCount(2);
  const create = page.getByRole("button", { name: "Create study" }).first();
  await expect(create).toBeInViewport();
  await page.getByLabel("Name").fill("Saved at the top");
  await page.getByLabel("Welcome message").fill("Hi");
  await page.getByLabel("End of study message").fill("Bye");
  await page.getByRole("checkbox", { name: "Bar chart screen" }).check();
  for (const [label, value] of [["Title", "Fish"], ["X-Axis Title", "Year"], ["X-Axis Start", "2020"], ["X-Axis End", "2022"], ["X-Axis Increment", "1"], ["Y-Axis Title", "Number"], ["Y-Axis Start", "0"], ["Y-Axis End", "10"]] as const) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  // The one field left is near the end of the page: the page scrolls to it, and the notification stays in view.
  await create.click();
  const refused = page.getByText("Error: Could not create study. Make sure fields are correctly set.");
  await expect(refused).toBeInViewport();
  await expect(page.locator("[data-warning]")).toHaveCount(1);
  await expect(page.locator("[data-warning]")).toBeInViewport();
  await expect(page.getByLabel("Y-Axis Increment")).toBeInViewport();
  await page.getByLabel("Y-Axis Increment").fill("1");
  await create.click();
  await expect(page.getByText("Study created successfully.")).toBeVisible();

  await page.getByRole("link", { name: "Edit study" }).click();
  await expect(page.getByRole("button", { name: "Update study" })).toHaveCount(2);
  const update = page.getByRole("button", { name: "Update study" }).first();
  await expect(update).toBeInViewport();
  await page.getByLabel("Description").fill("Changed at the top");
  await update.click();
  await expect(page.getByText("Study updated successfully.")).toBeVisible();
  const studies = (await (await page.request.get(`${API}/api/studies`)).json()) as { settings: { topic: string; description: string } }[];
  expect(studies.map((s) => s.settings)).toEqual([expect.objectContaining({ topic: "Saved at the top", description: "Changed at the top" })]);
});

test("a practice warning text replaces the fail audio and is required", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByLabel("Name").fill("Warning");
  await page.getByLabel("Welcome message").fill("Hi");
  await page.getByLabel("End of study message").fill("Bye");
  await expect(page.getByRole("button", { name: "Practice fail audio" })).toBeVisible();
  await page.getByRole("button", { name: "Practice wrong answer" }).click();
  await page.getByRole("menuitem", { name: "Show warning text" }).click();
  await expect(page.getByRole("button", { name: "Practice fail audio" })).toHaveCount(0);
  await saveStudy(page, "Create study");
  await expect(page.getByText("Error: Could not create study. Make sure fields are correctly set.")).toBeVisible();
  await page.getByLabel("Practice warning text").fill("Try again");
  await saveStudy(page, "Create study");
  await expect(page.getByText("Study created successfully.")).toBeVisible();

  const [study] = (await (await page.request.get(`${API}/api/studies`)).json()) as { settings: { practice: { failFeedback: string; failText: string } } }[];
  expect(study!.settings.practice).toMatchObject({ failFeedback: "text", failText: "Try again" });
});

test("a new study has a default written task instruction for the Practice task, which the researcher can empty (#455)", async ({ page }) => {
  await apiAccount(page.request);
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByLabel("Name").fill("Default instruction");
  const field = page.getByRole("article", { name: "Practice task", exact: true }).getByLabel("Written task instruction");
  await expect(field).toHaveValue(DEFAULT_PRACTICE_HELP_TEXT);
  await saveStudy(page, "Create study");
  await expect(page.getByText("Study created successfully.")).toBeVisible();
  const saved = async () => ((await (await page.request.get(`${API}/api/studies`)).json()) as { id: string; settings: { practice: { helpText?: string } } }[])[0]!;
  const { id, settings } = await saved();
  expect(settings.practice.helpText).toBe(DEFAULT_PRACTICE_HELP_TEXT);

  const toPractice = async () => {
    await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await waitForCanvas(page, "practiceMapping");
  };
  const icon = page.getByRole("button", { name: "View written instructions", exact: true });
  await toPractice();
  await icon.click();
  await expect(page.getByTestId("practice-help-text")).toContainText(DEFAULT_PRACTICE_HELP_TEXT);

  await page.goto(`${ADMIN}/study/edit/${id}`);
  await field.fill("");
  await saveStudy(page, "Update study");
  await expect(page.getByText("Study updated successfully.")).toBeVisible();
  expect((await saved()).settings.practice.helpText).toBe("");
  await page.goto(`${ADMIN}/study/edit/${id}`);
  await expect(field).toHaveValue("");
  await toPractice();
  await expect(icon).toHaveCount(0);
});

test("the consent text is formatted in the editor and shown so to participants", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByLabel("Name").fill("Formatted");
  const toolbar = page.locator("div").filter({ has: page.getByRole("textbox", { name: "Consent Text" }) }).filter({ has: page.getByRole("toolbar") }).last().getByRole("toolbar");
  await page.getByRole("textbox", { name: "Consent Text" }).click();
  await toolbar.getByRole("button", { name: "Heading 1" }).click();
  await page.keyboard.type("Consent");
  await page.keyboard.press("Enter");
  await toolbar.getByRole("button", { name: "Bold" }).click();
  await page.keyboard.type("Read this");
  await toolbar.getByRole("button", { name: "Bold" }).click();
  await page.keyboard.press("Enter");
  await toolbar.getByRole("button", { name: "Bulleted list" }).click();
  await page.keyboard.type("First point");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Website");
  for (let i = 0; i < "Website".length; i++) await page.keyboard.press("Shift+ArrowLeft");
  page.once("dialog", (d) => void d.accept("www.example.org"));
  await toolbar.getByRole("button", { name: "Link" }).click();
  await page.getByLabel("Link to external consent page").fill("www.example.org/consent");
  await page.getByLabel("Welcome message").fill("Welcome");
  await page.getByLabel("End of study message").fill("Bye");
  await saveStudy(page, "Create study");
  await expect(page.getByText("Study created successfully.")).toBeVisible();
  // The message shows before the app navigates to the overview; going elsewhere first interrupts that navigation in WebKit.
  await expect(page).toHaveURL(`${ADMIN}/study/overview`);

  const [study] = (await (await page.request.get(`${API}/api/studies`)).json()) as { link: string; settings: { consentText: string; consentLink: string } }[];
  expect(study!.settings.consentText).toBe(
    '<h1>Consent</h1><p><strong>Read this</strong></p><ul><li><p>First point</p></li></ul><p><a target="_blank" rel="noopener noreferrer nofollow" href="https://www.example.org">Website</a></p>',
  );
  expect(study!.settings.consentLink).toBe("https://www.example.org/consent");

  await page.goto(study!.link);
  await page.getByRole("button", { name: "Start" }).click();
  const screen = page.locator('[data-screen="consent"]');
  await expect(screen.getByRole("heading", { name: "Consent", exact: true })).toBeVisible();
  await expect(screen.locator("strong")).toHaveText("Read this");
  await expect(screen.getByRole("listitem")).toHaveText("First point");
  await expect(screen.getByRole("link", { name: "Website" })).toHaveAttribute("href", "https://www.example.org");
  await expect(screen.getByRole("link", { name: "Website" })).toHaveAttribute("target", "_blank");
  await expect(screen.getByRole("link", { name: "Link to external consent page" })).toHaveAttribute("href", "https://www.example.org/consent");
});

test("a task reminder opens on its Mapping screen and can be reopened", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByLabel("Name").fill("Reminder");
  await page.getByLabel("Welcome message").fill("Welcome");
  await page.getByLabel("End of study message").fill("Bye");
  await page.getByRole("checkbox", { name: "Mapping screen 2", exact: true }).check();
  await page.getByRole("checkbox", { name: "Skip it" }).check();
  const screen1 = page.getByRole("article", { name: "Mapping Screen 1" });
  const bold = screen1.getByRole("toolbar").getByRole("button", { name: "Bold" });
  // Since #243 the button is an icon, without a text of its own.
  await expect(screen1.getByText("Task reminder button", { exact: true })).toHaveCount(0);
  await screen1.getByRole("textbox", { name: "Written task instruction", exact: true }).click();
  await bold.click();
  await page.keyboard.type("Connect");
  await bold.click();
  const rest = " every icon to the Y icon. This text is longer than the 150 characters of the info pop-up, so participants can reread the whole assignment here.";
  await page.keyboard.type(rest);
  await saveStudy(page, "Create study");
  await expect(page.getByText("Study created successfully.")).toBeVisible();
  // Going to the study link before the app has navigated to the overview interrupts that navigation in Firefox and WebKit.
  await expect(page).toHaveURL(`${ADMIN}/study/overview`);

  type Reminders = { link: string; settings: { mapping1: { reminder?: string }; mapping2: { reminder?: string } } };
  const [study] = (await (await page.request.get(`${API}/api/studies`)).json()) as Reminders[];
  expect(study!.settings.mapping1.reminder).toBe(`<p><strong>Connect</strong>${rest}</p>`);
  expect(study!.settings.mapping2.reminder ?? "").toBe("");

  await page.goto(study!.link);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.locator('[data-screen="mapping1"][data-ready="true"]')).toBeVisible();
  const popup = page.getByRole("dialog", { name: "Written task instruction" });
  await expect(popup).toBeVisible();
  await expect(popup.locator("strong")).toHaveText("Connect");
  await expect(popup).toContainText(rest.trim());
  await popup.getByRole("button", { name: "Close" }).click();
  await expect(popup).toBeHidden();
  await page.getByRole("button", { name: "View written instructions" }).click();
  await expect(popup).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(popup).toBeHidden();

  const next = layout(page, "mapping1", 16).next;
  await page.mouse.click(next.x, next.y);
  await expect(page.locator('[data-screen="video"]')).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.locator('[data-screen="mapping2"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "View written instructions" })).toHaveCount(0);
  await expect(popup).toHaveCount(0);
});

test("the researcher chooses a video, text or nothing per instruction step and presets the instruction audio", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByLabel("Name").fill("Instructions");
  await page.getByLabel("Welcome message").fill("Welcome");
  await page.getByLabel("End of study message").fill("Bye");
  await page.getByRole("checkbox", { name: "Mapping screen 2", exact: true }).check();
  const audioPreset = page.getByRole("checkbox", { name: "Play instruction audio automatically" });
  // On in a new study (#354).
  await expect(audioPreset).toBeChecked();
  await audioPreset.uncheck();

  const practice = page.getByRole("button", { name: "Instruction before the practice task" });
  await expect(practice).toHaveText("Video");
  await practice.click();
  await page.getByRole("menu", { name: "Instruction before the practice task" }).getByRole("menuitem", { name: "None" }).click();
  await expect(page.getByRole("button", { name: "Introduction video mental model practice task" })).toHaveCount(0);
  await page.getByRole("button", { name: "Instruction before Mapping screen 1" }).click();
  await page.getByRole("menu", { name: "Instruction before Mapping screen 1" }).getByRole("menuitem", { name: "Text" }).click();
  await expect(page.getByRole("button", { name: "Icon explanation video", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Second icon explanation video" })).toBeVisible();
  await saveStudy(page, "Create study");
  await expect(page.getByText("Error: Could not create study. Make sure fields are correctly set.")).toBeVisible();
  // The page scrolls to the field that needs the text, instead of to the top.
  await expect(page.getByRole("textbox", { name: "Instruction before Mapping screen 1 text" })).toBeInViewport();
  await expect(page.getByLabel("Name")).not.toBeInViewport();
  await page.getByRole("textbox", { name: "Instruction before Mapping screen 1 text" }).fill("Connect the icons");
  await saveStudy(page, "Create study");
  await expect(page.getByText("Study created successfully.")).toBeVisible();
  await expect(page).toHaveURL(`${ADMIN}/study/overview`);

  type Settings = { id: string; settings: { instructionAudio?: boolean; introduction: { instruction?: string }; mapping1: { instruction?: string; instructionText?: string }; mapping2: { instruction?: string } } };
  const [study] = (await (await page.request.get(`${API}/api/studies`)).json()) as Settings[];
  expect(study!.settings.instructionAudio).toBe(false);
  expect(study!.settings.introduction.instruction).toBe("none");
  expect(study!.settings.mapping1).toMatchObject({ instruction: "text", instructionText: "<p>Connect the icons</p>" });
  expect(study!.settings.mapping2.instruction ?? "video").toBe("video");

  await page.goto(`${ADMIN}/study/edit/${study!.id}`);
  await expect(audioPreset).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Instruction before the practice task" })).toHaveText("None");
  await expect(page.getByRole("textbox", { name: "Instruction before Mapping screen 1 text" })).toHaveText("Connect the icons");
});

test("a study saved before the instruction audio setting keeps it off after it is opened and saved (#354)", async ({ page }) => {
  await apiAccount(page.request);
  const before = studySettings({ topic: "Saved before" });
  delete before.instructionAudio;
  const id = await createStudy(page.request, before);
  await page.goto(`${ADMIN}/study/edit/${id}`);
  await expect(page.getByRole("checkbox", { name: "Play instruction audio automatically" })).not.toBeChecked();
  await page.getByRole("button", { name: "Update study" }).last().click();
  await expect(page.getByText("Study updated successfully.")).toBeVisible();
  const saved = (await (await page.request.get(`${API}/api/studies/${id}`)).json()) as { settings: { instructionAudio?: boolean } };
  expect(saved.settings.instructionAudio ?? false).toBe(false);
});

test("a video and audio chosen for Mapping screen 2 stay selected after saving and are what the participant gets (#31)", async ({ page }) => {
  await spyOnMedia(page);
  await apiAccount(page.request);
  const ownVideo = await uploadMedia(page.request, "second screen video", "video", video);
  const ownAudio = await uploadMedia(page.request, "second screen audio", "audio", audio);
  const base = studySettings({ topic: "Second screen media", instructionAudio: true, practice: { ...studySettings().practice, activated: false } }, 2);
  const id = await createStudy(page.request, { ...base, mapping2: { ...base.mapping1! } });

  await page.goto(`${ADMIN}/study/edit/${id}`);
  for (const [slot, name] of [["Second icon explanation video", ownVideo.name], ["Mapping screen 2 audio", ownAudio.name]] as const) {
    await page.getByRole("button", { name: slot, exact: true }).click();
    await page.getByRole("menu", { name: slot }).getByRole("menuitem", { name }).click();
    await expect(page.getByRole("button", { name: slot, exact: true })).toHaveText(name);
  }
  await saveStudy(page, "Update study");
  await expect(page.getByText("Study updated successfully.")).toBeVisible();
  await page.goto(`${ADMIN}/study/edit/${id}`);
  await expect(page.getByRole("button", { name: "Second icon explanation video", exact: true })).toHaveText(ownVideo.name);
  await expect(page.getByRole("button", { name: "Mapping screen 2 audio", exact: true })).toHaveText(ownAudio.name);
  await expect(page.getByRole("button", { name: "Icon explanation video", exact: true })).toHaveText("Default");
  await expect(page.getByRole("button", { name: "Mapping screen 1 audio", exact: true })).toHaveText("Default");

  await page.goto(`${PARTICIPANT}/studies/${id}?persist=false`);
  await page.getByRole("button", { name: "Start" }).click();
  await expectPlayed(page, DEFAULT_MEDIA.mappingVideo);
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  await expectPlayed(page, DEFAULT_MEDIA.mappingAudio);
  const l = layout(page, "mapping1", 2);
  await page.mouse.click(l.next.x, l.next.y);
  await expect(page.locator('[data-screen="video"]')).toBeVisible();
  await expectPlayed(page, ownVideo.link);
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping2");
  await expectPlayed(page, ownAudio.link);
});

test("the researcher chooses audio for the consent page, which is None by default, and can take it away again (#366)", async ({ page }) => {
  await apiAccount(page.request);
  const own = await uploadMedia(page.request, "consent sound", "audio", audio);
  const id = await createStudy(page.request, studySettings({ topic: "Consent audio study", consentText: "<p>Do you agree?</p>" }));
  const saved = async () => ((await (await page.request.get(`${API}/api/studies/${id}`)).json()) as { settings: StudySettings }).settings;
  const picker = page.getByRole("button", { name: "Consent audio", exact: true });
  const choose = async (name: string) => {
    await page.goto(`${ADMIN}/study/edit/${id}`);
    await picker.click();
    await page.getByRole("menu", { name: "Consent audio" }).getByRole("menuitem", { name }).click();
    await expect(picker).toHaveText(name);
    await page.getByRole("button", { name: "Update study" }).last().click();
    await expect(page.getByText("Study updated successfully.")).toBeVisible();
    await page.goto(`${ADMIN}/study/edit/${id}`);
    await expect(picker).toHaveText(name);
  };

  await page.goto(`${ADMIN}/study/edit/${id}`);
  await expect(picker).toHaveText("None");
  await choose(own.name);
  expect((await saved()).consentAudio).toEqual({ link: own.link });
  await choose("None");
  expect((await saved()).consentAudio).toBeUndefined();
});

test("Study creation has a box per section in the order the participant meets them, each step's media in its own box, and an existing study keeps its values (#274)", async ({ page }) => {
  await apiAccount(page.request);
  const ownAudio = await uploadMedia(page.request, "sections audio", "audio", audio);
  const base = studySettings({ topic: "Sections study", customIcons: true, practice: { ...studySettings().practice, failFeedback: "audio" } });
  const barChart = { ...newBarChart(), title: "Fish", xTitle: "Year", xStart: 0, xEnd: 10, xStepSize: 1, yTitle: "Stock", yStart: 0, yEnd: 10, yStepSize: 1 };
  const id = await createStudy(page.request, { ...base, mapping1: { ...base.mapping1!, audio: { link: ownAudio.link } }, mapping2: { ...base.mapping1! }, barChart });
  const saved = async () => ((await (await page.request.get(`${API}/api/studies/${id}`)).json()) as { settings: StudySettings }).settings;
  const before = await saved();

  await page.goto(`${ADMIN}/study/edit/${id}`);
  const sections = ["Study details", "Start of the study", "Mapping screen settings", "Practice task", "Mapping Screen 1", "Mapping Screen 2", "Bar Chart", "End of the study"];
  await expect(page.getByRole("heading", { level: 3 })).toHaveText(["Sections study", ...sections]);
  await expect(page.getByRole("article")).toHaveCount(sections.length);
  for (const [i, name] of sections.entries()) await expect(page.getByRole("article").nth(i)).toHaveAccessibleName(name);
  await expect(page.getByText("Videos And Audio")).toHaveCount(0);

  const section = (name: string) => page.getByRole("article", { name, exact: true });
  await expect(section("Mapping screen settings").getByRole("checkbox", { name: "Allow participants to create custom concepts" })).toBeChecked();
  await expect(section("Start of the study").getByRole("button", { name: "Welcome audio", exact: true })).toBeVisible();
  for (const slot of ["Instruction before the practice task", "Introduction video mental model practice task", "Practice audio", "Practice fail audio"]) {
    await expect(section("Practice task").getByRole("button", { name: slot, exact: true })).toBeVisible();
  }
  await expect(section("Mapping Screen 1").getByRole("button", { name: "Instruction before Mapping screen 1", exact: true })).toBeVisible();
  await expect(section("Mapping Screen 1").getByRole("button", { name: "Icon explanation video", exact: true })).toBeVisible();
  await expect(section("Mapping Screen 1").getByRole("button", { name: "Mapping screen 1 audio", exact: true })).toHaveText(ownAudio.name);
  await expect(section("Mapping Screen 2").getByRole("button", { name: "Second icon explanation video", exact: true })).toBeVisible();
  await expect(section("Mapping Screen 2").getByRole("button", { name: "Mapping screen 2 audio", exact: true })).toHaveText("Default");
  await expect(section("Bar Chart").getByRole("button", { name: "Bar chart tutorial video", exact: true })).toBeVisible();
  await expect(section("Bar Chart").getByRole("button", { name: "Bar chart screen audio", exact: true })).toBeVisible();
  await expect(section("End of the study").getByRole("button", { name: "Thank you audio", exact: true })).toBeVisible();
  await expect(section("End of the study").getByLabel("Survey")).toBeVisible();

  await saveStudy(page, "Update study");
  await expect(page.getByText("Study updated successfully.")).toBeVisible();
  expect(await saved()).toEqual(before);
  await page.goto(`${ADMIN}/study/edit/${id}`);
  await expect(section("Mapping screen settings").getByRole("checkbox", { name: "Allow participants to create custom concepts" })).toBeChecked();
  await expect(section("Mapping Screen 1").getByRole("button", { name: "Mapping screen 1 audio", exact: true })).toHaveText(ownAudio.name);
});

test("skipping the practice task hides all of its settings and keeps their values for when it is turned on again", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByRole("button", { name: "Instruction before the practice task" }).click();
  await page.getByRole("menu", { name: "Instruction before the practice task" }).getByRole("menuitem", { name: "Text" }).click();
  await page.getByRole("textbox", { name: "Instruction before the practice task text" }).click();
  await page.keyboard.type("Try it out");
  const instruction = page.getByRole("article", { name: "Practice task" }).getByLabel("Written task instruction");
  await instruction.fill("Ask for help");
  const settings = [
    page.getByRole("button", { name: "Practice wrong answer" }),
    instruction,
    page.getByRole("button", { name: "Practice task", exact: true }),
    page.getByRole("button", { name: "Instruction before the practice task" }),
    page.getByRole("textbox", { name: "Instruction before the practice task text" }),
    page.getByRole("button", { name: "Practice audio" }),
    page.getByRole("button", { name: "Practice fail audio" }),
  ];
  for (const setting of settings) await expect(setting).toBeVisible();

  await page.getByRole("checkbox", { name: "Skip it" }).check();
  for (const setting of settings) await expect(setting).toHaveCount(0);

  await page.getByRole("checkbox", { name: "Skip it" }).uncheck();
  for (const setting of settings) await expect(setting).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Instruction before the practice task text" })).toHaveText("Try it out");
  await expect(instruction).toHaveValue("Ask for help");
});

test("a FAQ on a Mapping screen opens collapsed and shows an answer per question", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByLabel("Name").fill("FAQ");
  await page.getByLabel("Welcome message").fill("Welcome");
  await page.getByLabel("End of study message").fill("Bye");
  await page.getByRole("checkbox", { name: "Mapping screen 2", exact: true }).check();
  await page.getByRole("checkbox", { name: "Skip it" }).check();
  const screen1 = page.getByRole("article", { name: "Mapping Screen 1" });
  await screen1.getByRole("button", { name: "Add FAQ" }).click();
  await screen1.getByRole("button", { name: "Add FAQ" }).click();
  // An empty question is refused.
  await saveStudy(page, "Create study");
  await expect(page.getByText("Every FAQ of Mapping Screen 1 needs a question and an answer.")).toBeVisible();

  const item = (n: number) => screen1.getByRole("group", { name: `FAQ ${n} of Mapping Screen 1` });
  await item(1).getByLabel("Question 1").fill("Can I remove an icon?");
  await item(1).getByRole("textbox", { name: "Answer 1" }).click();
  await page.keyboard.type("Use the bin.");
  await item(2).getByLabel("Question 2").fill("How do I draw an arrow?");
  await item(2).getByRole("textbox", { name: "Answer 2" }).click();
  await item(2).getByRole("toolbar").getByRole("button", { name: "Bold" }).click();
  await page.keyboard.type("Click an arrow");
  await item(2).getByRole("button", { name: "Move FAQ 2 up" }).click();
  await expect(item(1).getByLabel("Question 1")).toHaveValue("How do I draw an arrow?");
  await expect(item(1).getByRole("textbox", { name: "Answer 1" })).toHaveText("Click an arrow");
  await expect(item(2).getByRole("textbox", { name: "Answer 2" })).toHaveText("Use the bin.");
  await saveStudy(page, "Create study");
  await expect(page.getByText("Study created successfully.")).toBeVisible();

  type Faqs = { id: string; link: string; settings: { mapping1: { faq?: { question: string; answer: string }[] } } };
  const [study] = (await (await page.request.get(`${API}/api/studies`)).json()) as Faqs[];
  expect(study!.settings.mapping1.faq).toEqual([
    { question: "How do I draw an arrow?", answer: "<p><strong>Click an arrow</strong></p>" },
    { question: "Can I remove an icon?", answer: "<p>Use the bin.</p>" },
  ]);

  // Deleting one in Study creation keeps the other.
  await page.goto(`${ADMIN}/study/edit/${study!.id}`);
  await item(1).getByRole("button", { name: "Delete FAQ 1" }).click();
  await expect(item(1).getByRole("textbox", { name: "Answer 1" })).toHaveText("Use the bin.");
  await screen1.getByRole("button", { name: "Add FAQ" }).click();
  await item(2).getByLabel("Question 2").fill("How do I draw an arrow?");
  await item(2).getByRole("textbox", { name: "Answer 2" }).click();
  await page.keyboard.type("Click an arrow, then two icons.");
  await saveStudy(page, "Update study");
  await expect(page.getByText("Study updated successfully.")).toBeVisible();

  await page.goto(study!.link);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.locator('[data-screen="mapping1"][data-ready="true"]')).toBeVisible();
  const faq = page.getByRole("dialog", { name: "Frequently asked questions" });
  await expect(faq).toHaveCount(0);
  await page.getByRole("button", { name: "FAQ", exact: true }).click();
  await expect(faq).toBeVisible();
  await expect(faq.getByText("Can I remove an icon?")).toBeVisible();
  await expect(faq.getByText("Use the bin.")).toBeHidden();
  await faq.getByText("Can I remove an icon?").click();
  await expect(faq.getByText("Use the bin.")).toBeVisible();
  await faq.getByText("Can I remove an icon?").click();
  await expect(faq.getByText("Use the bin.")).toBeHidden();
  await faq.getByRole("button", { name: "Close" }).click();
  await expect(faq).toBeHidden();

  // The canvas works again once the FAQ is closed; the next screen has no FAQ.
  const next = layout(page, "mapping1", 16).next;
  await page.mouse.click(next.x, next.y);
  await expect(page.locator('[data-screen="video"]')).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.locator('[data-screen="mapping2"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "FAQ", exact: true })).toHaveCount(0);
});

test("Study creation has its help texts one size larger and its labels without question marks (#404)", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  const help = page.getByText("Select to shuffle the icon order for each participant.");
  expect(await help.evaluate((el) => getComputedStyle(el).fontSize)).toBe("14px");
  await expect(page.getByText("Use", { exact: true })).toBeVisible();
  await expect(page.locator("label").filter({ hasText: /\?$/ })).toHaveCount(0);
});

test("the researcher sets a fixed icon start and center, the direction check and its messages (#365)", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByLabel("Name").fill("Directions");
  await page.getByLabel("Welcome message").fill("Welcome");
  await page.getByLabel("End of study message").fill("Bye");
  await expect(page.getByText(/^Optional\. Only used on Mapping screens where 'Arrow direction' is selected\./)).toHaveCount(2);
  // Both messages start empty, so their default texts show in grey like the hover labels (#404).
  await expect(page.getByLabel("Wrong direction message")).toHaveValue("");
  await expect(page.getByLabel("Wrong direction message")).toHaveAttribute("placeholder", DEFAULT_DIRECTION_ERROR_MESSAGE);
  await expect(page.getByLabel("Missing path message")).toHaveValue("");
  await page.getByLabel("Wrong direction message").fill("Follow the arrows to the outcome.");
  await page.getByLabel("Missing path message").fill("");

  const screen1 = page.getByRole("article", { name: "Mapping Screen 1" });
  // The fields follow the screen from left to right, and position and movable only show for a fixed icon that is set.
  await expect(screen1.getByText(/^Fixed icon (start|center|end)$/)).toHaveText(["Fixed icon start", "Fixed icon center", "Fixed icon end"]);
  await expect(screen1.getByRole("button", { name: "Fixed icon start position of Mapping Screen 1" })).toHaveCount(0);
  await expect(screen1.getByRole("button", { name: "Fixed icon center position of Mapping Screen 1" })).toHaveCount(0);
  await screen1.getByRole("button", { name: "Fixed icon start of Mapping Screen 1" }).click();
  await page.getByRole("menu", { name: "Fixed icon start of Mapping Screen 1" }).getByRole("menuitem", { name: "X" }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(screen1.getByRole("button", { name: "Fixed icon start position of Mapping Screen 1" })).toHaveText("center");
  await screen1.getByRole("button", { name: "Fixed icon start position of Mapping Screen 1" }).click();
  await page.getByRole("menu", { name: "Fixed icon start position of Mapping Screen 1" }).getByRole("menuitem", { name: "top" }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await screen1.getByRole("checkbox", { name: "Fixed icon start of Mapping Screen 1 movable" }).check();
  // The center icon with the image of the end icon would share its name in the results.
  await screen1.getByRole("button", { name: "Fixed icon center of Mapping Screen 1" }).click();
  await page.getByRole("menu", { name: "Fixed icon center of Mapping Screen 1" }).getByRole("menuitem", { name: "Y" }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await screen1.getByRole("checkbox", { name: "Check the direction of arrows on Mapping Screen 1" }).check();
  await saveStudy(page, "Create study");
  await expect(page.getByText("Two fixed icons can't have the same image.").first()).toBeVisible();

  await screen1.getByRole("button", { name: "Fixed icon end of Mapping Screen 1" }).click();
  await page.getByRole("menu", { name: "Fixed icon end of Mapping Screen 1" }).getByRole("menuitem", { name: "None" }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(screen1.getByRole("button", { name: "Fixed icon end position of Mapping Screen 1" })).toHaveCount(0);
  await screen1.getByRole("button", { name: "Fixed icon center position of Mapping Screen 1" }).click();
  await page.getByRole("menu", { name: "Fixed icon center position of Mapping Screen 1" }).getByRole("menuitem", { name: "bottom" }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await saveStudy(page, "Create study");
  await expect(page.getByText("Study created successfully.")).toBeVisible();
  await expect(page).toHaveURL(`${ADMIN}/study/overview`);

  type Settings = { id: string; settings: { directionErrorMessage?: string; pathErrorMessage?: string; mapping1: { startIcon?: unknown; centerIcon?: unknown; directionCheck?: boolean } } };
  const [study] = (await (await page.request.get(`${API}/api/studies`)).json()) as Settings[];
  expect(study!.settings.directionErrorMessage).toBe("Follow the arrows to the outcome.");
  expect(study!.settings.pathErrorMessage).toBe("");
  expect(study!.settings.mapping1).toMatchObject({
    startIcon: { image: { link: DEFAULT_MEDIA.startIconImage }, position: "top-left", movable: true },
    centerIcon: { image: { link: DEFAULT_MEDIA.fixedIconImage }, position: "bottom-center", movable: false },
    fixedIcon: { image: { link: "" } },
    directionCheck: true,
  });

  await page.goto(`${ADMIN}/study/edit/${study!.id}`);
  await expect(page.getByRole("button", { name: "Fixed icon start of Mapping Screen 1" })).toHaveText("X");
  await expect(page.getByRole("button", { name: "Fixed icon start position of Mapping Screen 1" })).toHaveText("top");
  await expect(page.getByRole("button", { name: "Fixed icon center of Mapping Screen 1" })).toHaveText("Y");
  await expect(page.getByRole("button", { name: "Fixed icon center position of Mapping Screen 1" })).toHaveText("bottom");
  await expect(page.getByRole("button", { name: "Fixed icon end of Mapping Screen 1" })).toHaveText("None");
  await expect(page.getByRole("checkbox", { name: "Check the direction of arrows on Mapping Screen 1" })).toBeChecked();
  await expect(page.getByLabel("Missing path message")).toHaveAttribute("placeholder", DEFAULT_PATH_ERROR_MESSAGE);
});

test("the researcher sets the hover labels of the right panel, and an empty field shows its default text (#300)", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByLabel("Name").fill("Hover labels");
  await page.getByLabel("Welcome message").fill("Welcome");
  await page.getByLabel("End of study message").fill("Bye");
  // The inputs only: the text editors of the task instruction are also named "Written task instruction".
  const field = (name: string) => page.getByLabel(name, { exact: true }).and(page.locator("input"));
  // Every kind of arrow, as the fields follow the arrow settings (#350): the default Practice task has the neutral strengths.
  await page.getByRole("checkbox", { name: "positive and negative" }).check();
  await page.getByRole("checkbox", { name: "double-headed" }).check();
  for (const [name, text] of [
    ["Audio task instruction", "Replay audio instructions"],
    ["Written task instruction", "View written instructions"],
    ["Audio explanation for an icon", "Play audio for an icon"],
    ["FAQ", "FAQ"],
    ["Sound on/off", "Sound on/off"],
    ["Bin icon", "Delete"],
    ["Neutral arrow, strength 3", "Strong influence"],
    ["Neutral arrow, strength 2", "Medium influence"],
    ["Neutral arrow, strength 1", "Weak influence"],
    ["Positive arrow, strength 3", "Positive arrow, strength 3"],
    ["Positive arrow, strength 2", "Positive arrow, strength 2"],
    ["Positive arrow, strength 1", "Positive arrow, strength 1"],
    ["Negative arrow, strength 3", "Negative arrow, strength 3"],
    ["Negative arrow, strength 2", "Negative arrow, strength 2"],
    ["Negative arrow, strength 1", "Negative arrow, strength 1"],
    ["Double-headed arrow", "Double-headed arrow"],
  ]) {
    await expect(field(name!)).toHaveValue("");
    await expect(field(name!)).toHaveAttribute("placeholder", text!);
  }
  await field("Audio task instruction").fill("Wiederholen");
  await field("Neutral arrow, strength 3").fill("Starker Einfluss");
  await field("Negative arrow, strength 2").fill("Negativer Pfeil, Stärke 2");
  await field("Bin icon").fill("Weg");
  await field("Bin icon").fill("");
  await saveStudy(page, "Create study");
  await expect(page.getByText("Study created successfully.")).toBeVisible();

  type Settings = { id: string; settings: { buttonLabels?: Record<string, string> } };
  const [study] = (await (await page.request.get(`${API}/api/studies`)).json()) as Settings[];
  expect(study!.settings.buttonLabels).toEqual({ replay: "Wiederholen", strongInfluence: "Starker Einfluss", negativeArrow2: "Negativer Pfeil, Stärke 2", bin: "" });

  await page.goto(`${ADMIN}/study/edit/${study!.id}`);
  await expect(field("Audio task instruction")).toHaveValue("Wiederholen");
  await expect(field("Negative arrow, strength 2")).toHaveValue("Negativer Pfeil, Stärke 2");
  await expect(field("Bin icon")).toHaveValue("");
  await expect(field("Bin icon")).toHaveAttribute("placeholder", "Delete");
});

test("the hover label fields are those of the arrows participants can get, and a typed label is kept (#350, #362); the positive and negative arrows are mirrored, with their sign (#363)", async ({ page }) => {
  await apiAccount(page.request);
  const arrows = { positiveArrows: true, negativeArrows: true, doubleHeadedArrows: false, weightedArrows: false };
  const task = {
    icons: [{ name: "A", image: { link: "/participant/images/A.png" } }],
    fixedIcon: { name: "Y", image: { link: "/participant/images/Y.png" } },
    positions: { A: { x: 0.2, y: 0.6 }, Y: { x: 0.8, y: 0.75 } },
    solution: [["A", "Y", 1]],
  };
  for (const data of [{ name: "Own arrows", task: { ...task, arrows } }, { name: "Arrows of the study", task }]) {
    expect((await page.request.post(`${API}/api/practice-tasks`, { data })).ok()).toBe(true);
  }
  const id = await createStudy(page.request, studySettings({ negativeArrows: false, doubleHeadedArrows: false, weightedArrows: true }));
  await page.goto(`${ADMIN}/study/edit/${id}`);

  const settings = page.getByRole("article", { name: "Mapping screen settings" });
  const arrowFields = settings.getByRole("textbox", { name: /arrow(, strength \d)?$/ });
  const shows = async (names: string[]) => {
    await expect(arrowFields).toHaveCount(names.length);
    for (const [i, name] of names.entries()) await expect(arrowFields.nth(i)).toHaveAccessibleName(name);
  };
  const strengths = (kind: string) => [3, 2, 1].map((n) => `${kind} arrow, strength ${n}`);
  // Row by row, the positive arrow and the negative arrow of the same strength (#363).
  const signedStrengths = strengths("Positive").flatMap((name, i) => [name, strengths("Negative")[i]!]);
  const box = (name: string) => page.getByRole("checkbox", { name, exact: true });
  const choosePractice = async (from: string, to: string) => {
    await page.getByRole("button", { name: "Practice task", exact: true }).filter({ hasText: from }).click();
    await page.getByRole("menuitem", { name: to, exact: true }).click();
  };

  await shows(strengths("Neutral"));
  await expect(settings.getByText("Positive and negative arrows")).toHaveCount(0);

  await box("double-headed").check();
  await shows([...strengths("Neutral"), "Double-headed arrow"]);
  await expect(settings.getByText("Double-headed arrow", { exact: true })).toHaveCount(1);
  await settings.getByLabel("Double-headed arrow").fill("Doppelpfeil");
  await box("double-headed").uncheck();

  // The default Practice task keeps its strengths when the study has none.
  await box("weighted arrows").uncheck();
  await shows(["Neutral arrow", ...strengths("Neutral")]);
  await choosePractice("Default", "Own arrows");
  await shows(["Neutral arrow", "Positive arrow", "Negative arrow"]);
  await choosePractice("Own arrows", "Arrows of the study");
  await shows(["Neutral arrow"]);
  await choosePractice("Arrows of the study", "Default");
  await box("Skip it").check();
  await shows(["Neutral arrow"]);
  await box("weighted arrows").check();
  await box("positive and negative").check();
  await shows(signedStrengths);

  await page.getByRole("button", { name: "Update study" }).last().click();
  await expect(page.getByText("Study updated successfully.")).toBeVisible();
  await page.goto(`${ADMIN}/study/edit/${id}`);
  await shows(signedStrengths);
  for (const [n, sign] of [[3, "+++"], [2, "++"], [1, "+"]] as const) {
    const positive = (await settings.getByLabel(`Positive arrow, strength ${n}`, { exact: true }).boundingBox())!;
    const negative = (await settings.getByLabel(`Negative arrow, strength ${n}`, { exact: true }).boundingBox())!;
    expect(negative.y).toBe(positive.y);
    expect(negative.x).toBeGreaterThan(positive.x);
    await expect(settings.getByText(`Positive arrow, strength ${n} (${sign})`)).toBeVisible();
    await expect(settings.getByText(`Negative arrow, strength ${n} (${sign.replaceAll("+", "-")})`)).toBeVisible();
  }
  await box("double-headed").check();
  await expect(settings.getByLabel("Double-headed arrow")).toHaveValue("Doppelpfeil");
});

test("the researcher can't use the fixed icon's image as an icon of the same Mapping screen (#272)", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByLabel("Name").fill("Twice");
  await page.getByLabel("Welcome message").fill("Welcome");
  await page.getByLabel("End of study message").fill("Bye");
  const screen1 = page.getByRole("article", { name: "Mapping Screen 1" });
  const message = 'Mapping Screen 1 has more than one icon named "Y". Please choose a different image for each icon.';
  await expect(screen1.getByRole("button", { name: "Fixed icon end of Mapping Screen 1" })).toHaveText("Y");
  await expect(screen1.getByRole("group", { name: /^Icon \d+ of Mapping Screen 1$/ })).toHaveCount(15);

  await screen1.getByRole("button", { name: "Image of icon 1", exact: true }).click();
  await page.getByRole("menu", { name: "Image of icon 1" }).getByRole("menuitem", { name: "Default" }).click();
  await page.getByRole("menuitem", { name: "Y", exact: true }).click();
  await expect(screen1.getByRole("button", { name: "Image of icon 1", exact: true })).toHaveText(/^Y$/);
  await saveStudy(page, "Create study");
  await expect(page.getByText(message)).toHaveCount(2);
  await expect(page).toHaveURL(`${ADMIN}/study/creation`);

  // Left unticked, the icon isn't shown to participants, so it may keep the image.
  await screen1.getByRole("checkbox", { name: "Use icon 1", exact: true }).uncheck();
  await saveStudy(page, "Create study");
  await expect(page.getByText("Study created successfully.")).toBeVisible();

  // A study saved before with the image twice still opens; saving it is refused until one of them changes.
  type Settings = { id: string; settings: { mapping1: { icons: { use: boolean }[] } } };
  const [study] = (await (await page.request.get(`${API}/api/studies`)).json()) as Settings[];
  study!.settings.mapping1.icons[0]!.use = true;
  await page.route(`**/api/studies/${study!.id}`, (route) => (route.request().method() === "GET" ? route.fulfill({ json: study }) : route.fallback()));
  await page.goto(`${ADMIN}/study/edit/${study!.id}`);
  await expect(screen1.getByRole("checkbox", { name: "Use icon 1", exact: true })).toBeChecked();
  await expect(screen1.getByText(message)).toBeVisible();
  await saveStudy(page, "Update study");
  await expect(page.getByText(message)).toHaveCount(2);
  await screen1.getByRole("button", { name: "Fixed icon end of Mapping Screen 1" }).click();
  await page.getByRole("menu", { name: "Fixed icon end of Mapping Screen 1" }).getByRole("menuitem", { name: "None" }).click();
  await expect(screen1.getByText(message)).toHaveCount(0);
  await saveStudy(page, "Update study");
  await expect(page.getByText("Study updated successfully.")).toBeVisible();
});

test("Add icon adds an icon with a name not yet on the Mapping screen, and a study with a name twice can't be saved (#111)", async ({ page }) => {
  await uiLogin(page);
  await uploadMedia(page.request, "C", "image", publicFile("/participant/images/money.png"));
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByLabel("Name").fill("Unique icons");
  await page.getByLabel("Welcome message").fill("Welcome");
  await page.getByLabel("End of study message").fill("Bye");
  const screen1 = page.getByRole("article", { name: "Mapping Screen 1" });
  const image = (i: number) => screen1.getByRole("button", { name: `Image of icon ${i}`, exact: true });
  await expect(screen1.getByRole("group", { name: /^Icon \d+ of Mapping Screen 1$/ })).toHaveCount(15);
  await expect(image(3)).toHaveText(/^C$/);

  await screen1.getByRole("button", { name: "Delete icon 3", exact: true }).click();
  await screen1.getByRole("button", { name: "Add icon" }).click();
  await expect(image(15)).toHaveText(/^C$/);
  // A to O are on the screen and Y is the fixed icon, so the next one has no image until the researcher picks one.
  await screen1.getByRole("button", { name: "Add icon" }).click();
  await expect(image(16)).toHaveText(/^None$/);
  await saveStudy(page, "Create study");
  await expect(page.getByText("Icon 16 of Mapping Screen 1 has no image. Please choose an image or delete the icon.")).toBeVisible();

  // An uploaded fixed icon named "C" clashes with icon C by name, and its name can't be picked for another icon.
  await screen1.getByRole("button", { name: "Fixed icon end of Mapping Screen 1" }).click();
  await page.getByRole("menu", { name: "Fixed icon end of Mapping Screen 1" }).getByRole("menuitem", { name: "C", exact: true }).click();
  const clash = 'Mapping Screen 1 has more than one icon named "C". Please choose a different image for each icon.';
  await expect(screen1.getByText(clash)).toBeVisible();
  await screen1.getByRole("button", { name: "Delete icon 15", exact: true }).click();
  await expect(screen1.getByText(clash)).toHaveCount(0);
  const pick = async (name: string) => {
    await image(15).click();
    await page.getByRole("menu", { name: "Image of icon 15" }).getByRole("menuitem", { name: "Default" }).click();
    await page.getByRole("menu", { name: "Default" }).getByRole("menuitem", { name, exact: true }).click();
  };
  await pick("C");
  await expect(page.getByText('Mapping Screen 1 already has an icon named "C". Please choose a different image.')).toBeVisible();
  await expect(image(15)).toHaveText(/^None$/);
  // Y is free now that the fixed icon is another one.
  await pick("Y");
  await expect(image(15)).toHaveText(/^Y$/);
  await saveStudy(page, "Create study");
  await expect(page.getByText("Study created successfully.")).toBeVisible();

  type Settings = { id: string; settings: { mapping1: { icons: { name: string }[] } } };
  const [study] = (await (await page.request.get(`${API}/api/studies`)).json()) as Settings[];
  const names = study!.settings.mapping1.icons.map((i) => i.name);
  expect(names.slice(-1)).toEqual(["Y"]);
  expect(new Set(names).size).toBe(15);

  // A study saved before with a name twice still opens; saving it is refused until one of them gets another image.
  study!.settings.mapping1.icons.push({ ...study!.settings.mapping1.icons[0]! });
  await page.route(`**/api/studies/${study!.id}`, (route) => (route.request().method() === "GET" ? route.fulfill({ json: study }) : route.fallback()));
  await page.goto(`${ADMIN}/study/edit/${study!.id}`);
  await expect(image(16)).toHaveText(/^A$/);
  await saveStudy(page, "Update study");
  await expect(page.getByText('Mapping Screen 1 has more than one icon named "A". Please choose a different image for each icon.')).toBeVisible();
  await screen1.getByRole("button", { name: "Delete icon 2", exact: true }).click();
  await image(15).click();
  await page.getByRole("menu", { name: "Image of icon 15" }).getByRole("menuitem", { name: "Default" }).click();
  await page.getByRole("menuitem", { name: "B", exact: true }).click();
  await saveStudy(page, "Update study");
  await expect(page.getByText("Study updated successfully.")).toBeVisible();
  const [updated] = (await (await page.request.get(`${API}/api/studies`)).json()) as Settings[];
  expect(updated!.settings.mapping1.icons.map((i) => i.name).slice(-2)).toEqual(["Y", "B"]);
});

test("the researcher sets randomized icons per Mapping screen", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByLabel("Name").fill("Shuffled");
  await page.getByLabel("Welcome message").fill("Welcome");
  await page.getByLabel("End of study message").fill("Bye");
  await page.getByRole("checkbox", { name: "Mapping screen 2", exact: true }).check();
  await expect(page.getByRole("checkbox", { name: "Randomize icons of Mapping Screen 1" })).not.toBeChecked();
  await page.getByRole("checkbox", { name: "Randomize icons of Mapping Screen 1" }).check();
  await saveStudy(page, "Create study");
  await expect(page.getByText("Study created successfully.")).toBeVisible();

  type Settings = { id: string; settings: { mapping1: { randomizedIcons?: boolean }; mapping2: { randomizedIcons?: boolean } } };
  const [study] = (await (await page.request.get(`${API}/api/studies`)).json()) as Settings[];
  expect(study!.settings.mapping1.randomizedIcons).toBe(true);
  expect(study!.settings.mapping2.randomizedIcons).toBe(false);

  await page.goto(`${ADMIN}/study/edit/${study!.id}`);
  await expect(page.getByRole("checkbox", { name: "Randomize icons of Mapping Screen 1" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Randomize icons of Mapping Screen 2" })).not.toBeChecked();
});

test("the fixed icon settings of each Mapping screen have an explanation text (#273, #365)", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByRole("checkbox", { name: "Mapping screen 2", exact: true }).check();
  const texts = {
    end: "Optional. An icon at the right that is already on the canvas when the mental model mapping task starts. Participants connect their model to it and cannot remove it. With a fixed icon start, it is the end point of the model.",
    center: "Optional. An icon in the middle that is already on the canvas when the mental model mapping task starts. Participants connect their model to it and cannot remove it. It is neither the start nor the end point of the model.",
    start: "Optional. An icon at the left that is already on the canvas when the mental model mapping task starts, as the start point of the model. Participants connect their model to it and cannot remove it. With a fixed icon end, participants see both marked as Start and End.",
  };
  for (const n of [1, 2]) {
    for (const [slot, text] of Object.entries(texts)) {
      const field = page.getByRole("button", { name: `Fixed icon ${slot} of Mapping Screen ${n}`, exact: true }).locator("..");
      await expect(field.getByText(text, { exact: true })).toBeVisible();
    }
  }
});

test("the researcher turns zooming with the mouse wheel off and on again, and the choice is saved (#242)", async ({ page }) => {
  await apiAccount(page.request);
  const id = await createStudy(page.request, studySettings({ topic: "Wheel zoom" }));
  const wheelZoom = page.getByRole("checkbox", { name: "Zoom with the mouse wheel" });
  const saved = async () => ((await (await page.request.get(`${API}/api/studies/${id}`)).json()) as { settings: { wheelZoom?: boolean } }).settings.wheelZoom;

  await page.goto(`${ADMIN}/study/edit/${id}`);
  for (const on of [false, true]) {
    await expect(wheelZoom).toBeChecked({ checked: !on });
    await wheelZoom.setChecked(on);
    await saveStudy(page, "Update study");
    await expect(page.getByText("Study updated successfully.")).toBeVisible();
    await expect(page).toHaveURL(`${ADMIN}/study/overview`);
    expect(await saved()).toBe(on);
    await page.goto(`${ADMIN}/study/edit/${id}`);
    await expect(wheelZoom).toBeChecked({ checked: on });
  }
});

test("the researcher chooses whether participants place icons by dragging or by clicking, dragging by default, and there is no Drag arrows setting (#28)", async ({ page }) => {
  await uiLogin(page);
  await page.goto(`${ADMIN}/study/creation`);
  await page.getByLabel("Name").fill("Placing icons");
  await page.getByLabel("Welcome message").fill("Hi");
  await page.getByLabel("End of study message").fill("Bye");
  const placing = page.getByRole("button", { name: "Placing icons" });
  await expect(placing).toHaveText("Drag and drop");
  await expect(page.getByText(/drag arrows/i)).toHaveCount(0);
  await saveStudy(page, "Create study");
  await expect(page.getByText("Study created successfully.")).toBeVisible();

  const [study] = (await (await page.request.get(`${API}/api/studies`)).json()) as { id: string; settings: { placeIcons?: string } }[];
  const saved = async () => ((await (await page.request.get(`${API}/api/studies/${study!.id}`)).json()) as { settings: { placeIcons?: string } }).settings.placeIcons;
  expect(study!.settings.placeIcons).toBe("drag");
  for (const [label, value] of [
    ["Click to select", "click"],
    ["Drag and drop", "drag"],
  ]) {
    await page.goto(`${ADMIN}/study/edit/${study!.id}`);
    await placing.click();
    await page.getByRole("menuitem", { name: label }).click();
    await expect(placing).toHaveText(label!);
    await saveStudy(page, "Update study");
    await expect(page.getByText("Study updated successfully.")).toBeVisible();
    await expect(page).toHaveURL(`${ADMIN}/study/overview`);
    expect(await saved()).toBe(value);
    await page.goto(`${ADMIN}/study/edit/${study!.id}`);
    await expect(placing).toHaveText(label!);
  }
});

test("a study with a Task reminder button text from #205 opens and saves without the field, and participants get the icon (#243)", async ({ page }) => {
  await apiAccount(page.request);
  const settings = studySettings({ topic: "Reminder label", practice: { ...studySettings().practice, activated: false } }, 2);
  settings.mapping1 = { ...settings.mapping1!, reminder: "<p>Verbinde alle Symbole.</p>", reminderLabel: "Aufgabe" };
  const id = await createStudy(page.request, settings);

  await page.goto(`${ADMIN}/study/edit/${id}`);
  const screen1 = page.getByRole("article", { name: "Mapping Screen 1" });
  await expect(screen1.getByRole("textbox", { name: "Written task instruction", exact: true })).toContainText("Verbinde alle Symbole.");
  await expect(page.getByText("Task reminder button", { exact: true })).toHaveCount(0);
  await saveStudy(page, "Update study");
  await expect(page.getByText("Study updated successfully.")).toBeVisible();
  await expect(page).toHaveURL(`${ADMIN}/study/overview`);

  await page.goto(`${PARTICIPANT}/studies/${id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await waitForCanvas(page, "mapping1");
  const popup = page.getByRole("dialog", { name: "Written task instruction" });
  await expect(popup).toContainText("Verbinde alle Symbole.");
  await popup.getByRole("button", { name: "Close" }).click();
  await expect(popup).toBeHidden();
  await expect(page.getByText("Aufgabe")).toHaveCount(0);
  await page.getByRole("button", { name: "View written instructions" }).click();
  await expect(popup).toBeVisible();
});

test("the edit icon opens Study creation for the study and shows that the page is loading on a slow connection (#203)", async ({ page }) => {
  await uiLogin(page);
  const id = await createStudy(page.request, studySettings({ topic: "Slow study" }));
  await page.reload();
  await expect(page.getByRole("cell", { name: "Slow study" })).toBeVisible();

  // A slow connection: the media list and the study each take a second and a half.
  const events: string[] = [];
  const slow = (name: string) => async (route: Route) => {
    events.push(`${name} requested`);
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
    events.push(`${name} answered`);
  };
  await page.route("**/api/media", slow("media"));
  await page.route(`**/api/studies/${id}`, slow("study"));

  await page.getByRole("row", { name: /Slow study/ }).getByRole("link", { name: "Edit study" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Loading..." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Slow study" })).toBeVisible();
  await expect(page.getByLabel("Name")).toHaveValue("Slow study");
  await expect(page.getByRole("status").filter({ hasText: "Loading..." })).toHaveCount(0);
  expect(page.url()).toContain(`/study/edit/${id}`);
  // Both are requested before either answers.
  expect(events.slice(0, 2).sort()).toEqual(["media requested", "study requested"]);
});

/** Slows the media upload down, so its progress can be seen; with `refuse`, the first upload is refused as too large. */
async function slowUpload(page: Page, refuse = false) {
  let refused = !refuse;
  await page.route("**/api/media", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await new Promise((r) => setTimeout(r, 1500));
    if (refused) return route.continue();
    refused = true;
    return route.fulfill({ status: 403, json: { message: "Media file is too large. Allowed are 100 Mb." } });
  });
}

test("a media upload shows its progress, also after a refused upload, and the error replaces it (#200)", async ({ page }) => {
  await uiLogin(page);
  await slowUpload(page, true);
  await page.getByRole("link", { name: "Media" }).click();
  await page.getByRole("link", { name: "Upload media" }).click();
  await page.getByLabel("File").setInputFiles(image);
  await page.getByLabel("Name").fill("slow icon");
  const progress = page.getByRole("progressbar", { name: "Upload progress" });

  // Refused: the progress shows during the upload, then the error replaces it.
  await page.getByRole("button", { name: "Upload media" }).click();
  await expect(progress).toBeVisible();
  await expect(page.getByText(/^\d+%$/)).toBeVisible();
  await expect(page.getByText("Media file is too large. Allowed are 100 Mb.")).toBeVisible();
  await expect(progress).toBeHidden();

  // The next upload shows its progress again.
  await page.getByRole("button", { name: "Upload media" }).click();
  await expect(progress).toBeVisible();
  await expect(page.getByText(/^\d+%$/)).toBeVisible();
  await expect(page.getByText("File successfully uploaded!")).toBeVisible();
  await expect(progress).toBeHidden();
});

test("an upload from Study creation shows its progress in the upload dialog (#200)", async ({ page }) => {
  await uiLogin(page);
  await slowUpload(page);
  await page.getByRole("link", { name: "Add new study" }).click();
  await page.getByRole("button", { name: "Upload media" }).click();
  const dialog = page.getByRole("dialog", { name: "New Media" });
  await dialog.getByLabel("File").setInputFiles(image);
  await dialog.getByLabel("Name").fill("slow icon");
  await dialog.getByRole("button", { name: "Upload media" }).click();
  await expect(dialog.getByRole("progressbar", { name: "Upload progress" })).toBeVisible();
  await expect(dialog.getByText(/^\d+%$/)).toBeVisible();
  await expect(page.getByText('File successfully uploaded! "slow icon" can now be selected.')).toBeVisible();
  await expect(dialog).toBeHidden();
});

test("the video preview in Media has a frame and the video controls, and its Play button follows them (#232)", async ({ page }) => {
  await apiAccount(page.request);
  await uploadMedia(page.request, "instructions video", "video", publicFile("/participant/video/Instructions.mp4"));
  await page.goto(`${ADMIN}/media/overview`);
  await page.getByRole("button", { name: "Preview instructions video" }).click();
  const video = page.locator("video");
  await expect(video).toBeVisible();
  const look = await video.evaluate((v: HTMLVideoElement) => ({ controls: v.controls, border: getComputedStyle(v).borderTopWidth, background: getComputedStyle(v).backgroundColor }));
  expect(look).toEqual({ controls: true, border: "1px", background: "rgb(0, 0, 0)" });

  // Playing and pausing with the video's own controls keeps the Play button in step.
  await video.evaluate((v: HTMLVideoElement) => {
    v.muted = true;
    return v.play();
  });
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await video.evaluate((v: HTMLVideoElement) => v.pause());
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
});
