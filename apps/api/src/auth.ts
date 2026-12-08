import type { Account } from "@mtool/schemas";
import { and, eq, gt } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import fp from "fastify-plugin";
import type { Db } from "./db/client.ts";
import { accounts, loginSessions } from "./db/schema.ts";
import { hashToken, newToken } from "./services/tokens.ts";

export const SESSION_COOKIE = "mtool_session";
// The reference version's login token was valid for 2 hours; here each request extends it.
export const SESSION_HOURS = 2;

declare module "fastify" {
  interface FastifyRequest {
    account: Account | null;
  }
}

const expiry = () => new Date(Date.now() + SESSION_HOURS * 3600_000);

export async function startSession(db: Db, reply: FastifyReply, accountId: string, secure: boolean) {
  const token = newToken();
  await db.insert(loginSessions).values({ tokenHash: hashToken(token), accountId, expiresAt: expiry() });
  reply.setCookie(SESSION_COOKIE, token, { path: "/api", httpOnly: true, sameSite: "strict", secure, maxAge: SESSION_HOURS * 3600 });
}

export async function endSession(db: Db, request: FastifyRequest, reply: FastifyReply) {
  const token = request.cookies[SESSION_COOKIE];
  if (token) await db.delete(loginSessions).where(eq(loginSessions.tokenHash, hashToken(token)));
  reply.clearCookie(SESSION_COOKIE, { path: "/api" });
}

export const authPlugin = fp<{ db: Db }>(async (app: FastifyInstance, { db }) => {
  app.decorateRequest("account", null);
  app.addHook("onRequest", async (request) => {
    const token = request.cookies[SESSION_COOKIE];
    if (!token) return;
    const tokenHash = hashToken(token);
    const [row] = await db
      .select({ id: accounts.id, email: accounts.email })
      .from(loginSessions)
      .innerJoin(accounts, eq(accounts.id, loginSessions.accountId))
      .where(and(eq(loginSessions.tokenHash, tokenHash), gt(loginSessions.expiresAt, new Date())));
    if (!row) return;
    request.account = row;
    await db.update(loginSessions).set({ expiresAt: expiry() }).where(eq(loginSessions.tokenHash, tokenHash));
  });
});

/** preHandler for routes that need a logged-in researcher. */
export async function requireAccount(request: FastifyRequest, reply: FastifyReply) {
  if (!request.account) return reply.code(401).send({ message: "Sorry, you're not authorized! Please log in!" });
}

export function accountOf(request: FastifyRequest): Account {
  if (!request.account) throw new Error("requireAccount missing on this route");
  return request.account;
}
