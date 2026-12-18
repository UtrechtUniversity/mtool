import { account, credentials, mailSender, messageResponse, passwordReset, registration, resetRequest, tokenAction } from "@mtool/schemas";
import { and, eq, gt } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { rm } from "node:fs/promises";
import path from "node:path";
import { accountOf, endSession, requireAccount, startSession } from "../auth.ts";
import { accounts, accountTokens, loginSessions } from "../db/schema.ts";
import type { Deps } from "../deps.ts";
import { hashPassword, verifyPassword } from "../services/passwords.ts";
import { hashToken, newToken } from "../services/tokens.ts";

// The reference version's verification and reset links were valid for 2 hours. A verification email can be held back
// for a while (#348), so its link lasts a day; a reset link can take over the account, so it keeps the 2 hours.
const TOKEN_HOURS = 24;
const RESET_TOKEN_HOURS = 2;

const verificationText = (link: string, appUrl: string) => `Hello,

You have created a researcher account for M-Tool, the mental model mapping tool.

To activate your account, confirm your email address using this link: ${link}

The link works for ${TOKEN_HOURS} hours. If it has expired, sign in at ${appUrl} and request a new one.

If you did not create an M-Tool account, you can ignore this email. The account will not be activated.

M-Tool
https://www.m-tool.org
`;

// Messages of the reference version (lf.administration.routes).
const NOT_VERIFIED = "Your account has not been verified! Please check your emails or click on resent verification.";
const WRONG_LOGIN = "That email and password combination is incorrect.";

export const accountRoutes: FastifyPluginAsyncZod<Deps> = async (app, { db, config, mailer }) => {
  const normalise = (email: string) => email.trim().toLowerCase();

  async function sendLink(accountId: string, email: string, purpose: "verify" | "reset") {
    const token = newToken();
    await db.insert(accountTokens).values({
      tokenHash: hashToken(token),
      accountId,
      purpose,
      expiresAt: new Date(Date.now() + (purpose === "reset" ? RESET_TOKEN_HOURS : TOKEN_HOURS) * 3600_000),
    });
    const page = purpose === "verify" ? "verify-account" : "reset-password";
    const link = `${config.APP_BASE_URL}/${page}/${accountId}/${token}`;
    await mailer.send(
      purpose === "verify"
        ? { to: email, subject: "M-Tool Account Verification", text: verificationText(link, config.APP_BASE_URL) }
        : { to: email, subject: "M-Tool Password Reset", text: `Your password reset link: ${link}` },
    );
  }

  const validToken = (id: string, token: string, purpose: "verify" | "reset") =>
    and(
      eq(accountTokens.tokenHash, hashToken(token)),
      eq(accountTokens.accountId, id),
      eq(accountTokens.purpose, purpose),
      gt(accountTokens.expiresAt, new Date()),
    );

  /** Uses a one-time token: true if it was valid for this account and purpose. */
  async function useToken(id: string, token: string, purpose: "verify" | "reset") {
    const deleted = await db.delete(accountTokens).where(validToken(id, token, purpose)).returning({ accountId: accountTokens.accountId });
    return deleted.length === 1;
  }

  async function checkCredentials(email: string, password: string) {
    const [row] = await db.select().from(accounts).where(eq(accounts.email, normalise(email)));
    return row && (await verifyPassword(password, row.passwordHash)) ? row : null;
  }

  // Shown on the pages that say an email was sent, so a researcher can look for it in the spam folder (#348).
  app.get("/mail-sender", { schema: { response: { 200: mailSender } } }, async () => ({
    address: config.MAIL_FROM.match(/<([^>]+)>/)?.[1] ?? config.MAIL_FROM.trim(),
  }));

  app.post(
    "/accounts",
    { schema: { body: registration, response: { 200: messageResponse, 400: messageResponse } } },
    async ({ body }, reply) => {
      const email = normalise(body.email);
      const [created] = await db
        .insert(accounts)
        .values({ email, passwordHash: await hashPassword(body.password) })
        .onConflictDoNothing()
        .returning({ id: accounts.id });
      if (!created) return reply.code(400).send({ message: "Error with account: user already exists." });
      try {
        await sendLink(created.id, email, "verify");
      } catch (err) {
        app.log.error(err, "sending verification mail failed");
        return reply.code(400).send({ message: "Sending mail failed!" });
      }
      return { message: "Registration succeeded!" };
    },
  );

  app.post(
    "/login",
    { schema: { body: credentials, response: { 200: account, 400: messageResponse, 401: messageResponse } } },
    async ({ body }, reply) => {
      const row = await checkCredentials(body.email, body.password);
      if (!row) return reply.code(401).send({ message: WRONG_LOGIN });
      if (!row.verified) return reply.code(400).send({ message: NOT_VERIFIED });
      await startSession(db, reply, row.id, config.COOKIE_SECURE);
      return { id: row.id, email: row.email };
    },
  );

  app.post("/logout", { schema: { response: { 200: messageResponse } } }, async (request, reply) => {
    await endSession(db, request, reply);
    return { message: "Logged out." };
  });

  app.get("/me", { preHandler: requireAccount, schema: { response: { 200: account } } }, async (request) => accountOf(request));

  app.post(
    "/resent-verification",
    { schema: { body: credentials, response: { 200: messageResponse, 400: messageResponse, 401: messageResponse } } },
    async ({ body }, reply) => {
      const row = await checkCredentials(body.email, body.password);
      if (!row) return reply.code(401).send({ message: WRONG_LOGIN });
      try {
        await sendLink(row.id, row.email, "verify");
      } catch (err) {
        app.log.error(err, "sending verification mail failed");
        return reply.code(400).send({ message: "Sending mail failed!" });
      }
      return { message: "Verification resent succeeded! Please check your email." };
    },
  );

  app.post(
    "/reset-request",
    { schema: { body: resetRequest, response: { 200: messageResponse, 400: messageResponse } } },
    async ({ body }, reply) => {
      const [row] = await db.select().from(accounts).where(eq(accounts.email, normalise(body.email)));
      if (!row) return reply.code(400).send({ message: "Password reset failed!" });
      try {
        await sendLink(row.id, row.email, "reset");
      } catch (err) {
        app.log.error(err, "sending reset mail failed");
        return reply.code(400).send({ message: "Password reset failed!" });
      }
      return { message: "Password reset email was successfully sent!" };
    },
  );

  app.put(
    "/accounts/verify",
    { schema: { body: tokenAction, response: { 200: messageResponse, 400: messageResponse } } },
    async ({ body }, reply) => {
      // Kept until it expires: the verify page posts the token on every load, so a reload or a
      // second click on the mailed link must not report a failure for a verified account.
      const [valid] = await db.select().from(accountTokens).where(validToken(body.id, body.token, "verify"));
      if (!valid) {
        return reply.code(400).send({ message: "Account could not be verified!" });
      }
      await db.update(accounts).set({ verified: true }).where(eq(accounts.id, body.id));
      return { message: "The account has been verified!" };
    },
  );

  app.put(
    "/accounts/reset-password",
    { schema: { body: passwordReset, response: { 200: messageResponse, 400: messageResponse } } },
    async ({ body }, reply) => {
      if (!(await useToken(body.id, body.token, "reset"))) {
        return reply.code(400).send({ message: "Password reset failed!" });
      }
      await db.transaction(async (tx) => {
        await tx.update(accounts).set({ passwordHash: await hashPassword(body.password) }).where(eq(accounts.id, body.id));
        // Other reset links and existing logins stop working after a reset.
        await tx.delete(accountTokens).where(and(eq(accountTokens.accountId, body.id), eq(accountTokens.purpose, "reset")));
        await tx.delete(loginSessions).where(eq(loginSessions.accountId, body.id));
      });
      return { message: "Password reset has been successful!" };
    },
  );

  app.delete("/accounts/me", { preHandler: requireAccount, schema: { response: { 200: messageResponse } } }, async (request, reply) => {
    const { id } = accountOf(request);
    await db.delete(accounts).where(eq(accounts.id, id));
    await rm(path.join(config.MEDIA_DIR, id), { recursive: true, force: true });
    reply.clearCookie("mtool_session", { path: "/api" });
    return { message: "The account has been deleted!" };
  });
};
