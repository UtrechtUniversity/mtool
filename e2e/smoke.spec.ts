import { expect, test } from "@playwright/test";
import { ADMIN, API, PARTICIPANT } from "./helpers";

test("admin shows the home page", async ({ page }) => {
  await page.goto(ADMIN);
  await expect(page.getByRole("heading", { name: "Welcome" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
});

test("participant app asks for a study link", async ({ page }) => {
  await page.goto(PARTICIPANT);
  await expect(page.getByText("Please open the study link you received from the researcher.")).toBeVisible();
});

// Surya's version refused its own base URL through a broken origin check (#75). Here each app reaches the
// API on its own host, and the browser refuses the API to pages of any other origin.
test("each app reaches the API on its own host, and no other origin reaches it", async ({ context }) => {
  for (const app of [ADMIN, PARTICIPANT]) {
    // A page per app, so a late navigation of one app does not interrupt the next goto (seen in WebKit).
    const page = await context.newPage();
    await page.goto(app);
    expect(await page.evaluate(async () => (await fetch("/api/health")).status)).toBe(200);
    // The API itself is on another port, so another origin than the page.
    expect(await page.evaluate(async (api) => fetch(`${api}/api/health`).then(() => "allowed", () => "refused"), API)).toBe("refused");
  }
});
