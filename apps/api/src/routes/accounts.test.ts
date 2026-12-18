import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "../db/client.ts";
import { accountTokens } from "../db/schema.ts";
import { hashToken } from "../services/tokens.ts";
import { loggedIn, testApp, uniqueEmail } from "../test-util.ts";

describe.runIf(process.env.DATABASE_URL)("accounts", () => {
  const conn = createDb(process.env.DATABASE_URL ?? "");
  const t = testApp(conn.db);
  afterAll(async () => {
    await t.app.close();
    await conn.close();
  });
  const inject = t.app.inject.bind(t.app);
  const lastLink = () => t.mailer.sent.at(-1)!.text.match(/https?:\/\/\S+/)![0];
  const idAndToken = (link: string) => link.split("/").slice(-2) as [string, string];

  it("registers, refuses login until verified, then logs in", async () => {
    const email = uniqueEmail();
    expect((await inject({ method: "POST", url: "/api/accounts", payload: { email, password: "12345678" } })).statusCode).toBe(200);
    expect(t.mailer.sent.at(-1)).toMatchObject({ to: email, subject: "M-Tool Account Verification" });
    expect(lastLink()).toContain("http://localhost:5173/verify-account/");

    const early = await inject({ method: "POST", url: "/api/login", payload: { email, password: "12345678" } });
    expect(early.statusCode).toBe(400);
    expect(early.json().message).toContain("has not been verified");

    const [id, token] = idAndToken(lastLink());
    expect((await inject({ method: "PUT", url: "/api/accounts/verify", payload: { id, token } })).statusCode).toBe(200);
    // A reload of the verify page posts the token again.
    expect((await inject({ method: "PUT", url: "/api/accounts/verify", payload: { id, token } })).statusCode).toBe(200);
    expect((await inject({ method: "PUT", url: "/api/accounts/verify", payload: { id, token: "wrong" } })).statusCode).toBe(400);
    await conn.db.update(accountTokens).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(accountTokens.tokenHash, hashToken(token)));
    expect((await inject({ method: "PUT", url: "/api/accounts/verify", payload: { id, token } })).statusCode).toBe(400);

    const login = await inject({ method: "POST", url: "/api/login", payload: { email: email.toUpperCase(), password: "12345678" } });
    expect(login.statusCode).toBe(200);
    const cookie = login.cookies.find((c) => c.name === "mtool_session")!;
    const me = await inject({ method: "GET", url: "/api/me", headers: { cookie: `mtool_session=${cookie.value}` } });
    expect(me.json()).toEqual({ id, email });
  });

  it("refuses a duplicate email, a short password and a wrong password", async () => {
    const { email } = await loggedIn(t);
    const dup = await inject({ method: "POST", url: "/api/accounts", payload: { email, password: "12345678" } });
    expect(dup.json().message).toBe("Error with account: user already exists.");
    expect((await inject({ method: "POST", url: "/api/accounts", payload: { email: uniqueEmail(), password: "short" } })).statusCode).toBe(400);
    const wrong = await inject({ method: "POST", url: "/api/login", payload: { email, password: "nope-nope" } });
    expect(wrong.statusCode).toBe(401);
  });

  it("resends the verification link", async () => {
    const email = uniqueEmail();
    await inject({ method: "POST", url: "/api/accounts", payload: { email, password: "12345678" } });
    const count = t.mailer.sent.length;
    const res = await inject({ method: "POST", url: "/api/resent-verification", payload: { email, password: "12345678" } });
    expect(res.statusCode).toBe(200);
    expect(t.mailer.sent).toHaveLength(count + 1);
  });

  it("keeps a verification link for 24 hours and a reset link for 2", async () => {
    const email = uniqueEmail();
    await inject({ method: "POST", url: "/api/accounts", payload: { email, password: "12345678" } });
    const hoursLeft = async () => {
      const [, token] = idAndToken(lastLink());
      const [row] = await conn.db.select().from(accountTokens).where(eq(accountTokens.tokenHash, hashToken(token)));
      return Math.round((row!.expiresAt.getTime() - Date.now()) / 3600_000);
    };
    expect(await hoursLeft()).toBe(24);
    await inject({ method: "POST", url: "/api/reset-request", payload: { email } });
    expect(await hoursLeft()).toBe(2);
  });

  it("resets the password with the emailed link and ends existing logins", async () => {
    const { email, cookie } = await loggedIn(t);
    expect((await inject({ method: "POST", url: "/api/reset-request", payload: { email } })).statusCode).toBe(200);
    expect(t.mailer.sent.at(-1)!.subject).toBe("M-Tool Password Reset");
    const [id, token] = idAndToken(lastLink());
    const reset = await inject({ method: "PUT", url: "/api/accounts/reset-password", payload: { id, token, password: "new-password" } });
    expect(reset.statusCode).toBe(200);
    expect((await inject({ method: "GET", url: "/api/me", headers: { cookie } })).statusCode).toBe(401);
    expect((await inject({ method: "POST", url: "/api/login", payload: { email, password: "new-password" } })).statusCode).toBe(200);
    expect((await inject({ method: "POST", url: "/api/reset-request", payload: { email: uniqueEmail() } })).statusCode).toBe(400);
  });

  it("tells the address the account emails come from", async () => {
    for (const [from, address] of [
      ["M-Tool <noreply@example.org>", "noreply@example.org"],
      ["noreply@example.org", "noreply@example.org"],
    ]) {
      const other = testApp(conn.db, { MAIL_FROM: from });
      expect((await other.app.inject({ method: "GET", url: "/api/mail-sender" })).json()).toEqual({ address });
      await other.app.close();
    }
  });

  it("logs out and cancels the account", async () => {
    const a = await loggedIn(t);
    await inject({ method: "POST", url: "/api/logout", headers: { cookie: a.cookie } });
    expect((await inject({ method: "GET", url: "/api/me", headers: { cookie: a.cookie } })).statusCode).toBe(401);

    const b = await loggedIn(t);
    expect((await inject({ method: "DELETE", url: "/api/accounts/me", headers: { cookie: b.cookie } })).statusCode).toBe(200);
    expect((await inject({ method: "POST", url: "/api/login", payload: { email: b.email, password: b.password } })).statusCode).toBe(401);
  });
});
