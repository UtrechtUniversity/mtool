import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const ADMIN = "http://localhost:5173";
export const PARTICIPANT = "http://localhost:5174";
export const API = "http://localhost:3000";

let counter = 0;
export const uniqueEmail = (prefix: string) => `${prefix}-${Date.now()}-${process.pid}-${counter++}@example.org`;

/** The last link mailed to an address, from the API's dev mailbox. */
export async function mailedLink(request: APIRequestContext, to: string): Promise<string> {
  let link = "";
  await expect(async () => {
    const mails = (await (await request.get(`${API}/api/dev/mails`)).json()) as { to: string; text: string }[];
    const mail = mails.filter((m) => m.to === to).at(-1);
    expect(mail).toBeTruthy();
    link = mail!.text.match(/https?:\/\/\S+/)![0];
  }).toPass();
  return link;
}

/** Registers and verifies an account through the API, then logs in the request context. */
export async function apiAccount(request: APIRequestContext, email = uniqueEmail("api")) {
  const password = "secret-password";
  await request.post(`${API}/api/accounts`, { data: { email, password } });
  const [id, token] = (await mailedLink(request, email)).split("/").slice(-2);
  await request.put(`${API}/api/accounts/verify`, { data: { id, token } });
  const login = await request.post(`${API}/api/login`, { data: { email, password } });
  expect(login.ok()).toBe(true);
  return { email, password };
}

/** Registers, verifies and logs in through the admin UI. */
export async function uiLogin(page: Page, email = uniqueEmail("ui")) {
  const password = "secret-password";
  await page.request.post(`${API}/api/accounts`, { data: { email, password } });
  await page.goto(await mailedLink(page.request, email));
  await expect(page.getByText("Your account is now verified.")).toBeVisible();
  await page.getByRole("link", { name: "here." }).click();
  await page.getByPlaceholder("Your Email").fill(email);
  await page.getByPlaceholder("Your Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "Study Overview" })).toBeVisible();
  return { email, password };
}
