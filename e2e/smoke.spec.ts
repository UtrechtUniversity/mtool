import { expect, test } from "@playwright/test";
import { ADMIN, API, apiAccount, PARTICIPANT } from "./helpers";

test("admin shows the home page", async ({ page }) => {
  await page.goto(ADMIN);
  await expect(page.getByRole("heading", { level: 1, name: "M-Tool: the Mental Model Mapping Tool" })).toBeVisible();
  for (const name of ["Getting started", "Learn more about M-Tool", "Analyse your data", "How to cite M-Tool"]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  await expect(page.getByRole("navigation").getByRole("link", { name: "Log in" })).toBeVisible();
  await expect(page.getByText("van den Broek, K. L., & Murken, L. (2027). M-Tool: The mental model mapping tool (Version 3.0) [Computer software]. Utrecht University. https://www.m-tool.org", { exact: true })).toBeVisible();
});

test("the buttons of the home page lead to sign-up and login (#403)", async ({ page }) => {
  await page.goto(ADMIN);
  const main = page.locator("section");
  await main.getByRole("link", { name: "Create an account" }).click();
  await expect(page).toHaveURL(`${ADMIN}/registration`);
  await expect(page.getByRole("button", { name: "Sign up" })).toBeVisible();

  await page.goBack();
  await main.getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL(`${ADMIN}/login`);
  await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
});

test("a logged-in researcher goes from the home page to the studies (#403)", async ({ page }) => {
  await apiAccount(page.request);
  await page.goto(ADMIN);
  const main = page.locator("section");
  await expect(main.getByRole("link", { name: "Create an account" })).toHaveCount(0);
  await main.getByRole("link", { name: "Go to your studies" }).click();
  await expect(page.getByRole("heading", { name: "Study Overview" })).toBeVisible();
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
