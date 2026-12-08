import { healthResponse, readyResponse } from "@mtool/schemas";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "./db/client.ts";
import { testApp } from "./test-util.ts";

// Port 1 is never a Postgres server, so the connection fails fast.
const unreachable = createDb("postgres://mtool:mtool@127.0.0.1:1/mtool");

describe("health and readiness without a database", () => {
  const { app } = testApp(unreachable.db);
  afterAll(async () => {
    await app.close();
    await unreachable.close();
  });

  it("reports the database as unavailable without failing", async () => {
    const res = await app.inject({ method: "GET", url: "/api/health" });
    expect(res.statusCode).toBe(200);
    expect(healthResponse.parse(res.json())).toEqual({ status: "ok", database: "unavailable" });
  });

  it("is not ready, with 503", async () => {
    const res = await app.inject({ method: "GET", url: "/api/ready" });
    expect(res.statusCode).toBe(503);
    expect(readyResponse.parse(res.json())).toEqual({ database: "unavailable" });
  });
});

// Surya's version checked the Origin against a regex of the base URL that never matched (#75). Here the
// admin and participant apps reach the API on their own host, so the API allows no other origin at all.
describe("origins", () => {
  const base = "https://admin.m-tool.example:8443";
  const { app } = testApp(unreachable.db, { APP_BASE_URL: base, PARTICIPANT_BASE_URL: "https://p.m-tool.example:8443" });
  afterAll(() => app.close());

  it("answers the configured base URL, with dots and a port, on its own host", async () => {
    const res = await app.inject({ method: "GET", url: "/api/health", headers: { origin: base, host: "admin.m-tool.example:8443" } });
    expect(res.statusCode).toBe(200);
  });

  it("gives no other origin access, also not one that only matches as a regex", async () => {
    for (const origin of [base, "https://evil.example", "https://adminXm-tool.example:8443"]) {
      const get = await app.inject({ method: "GET", url: "/api/health", headers: { origin } });
      expect(get.headers["access-control-allow-origin"]).toBeUndefined();
      expect(get.headers["access-control-allow-credentials"]).toBeUndefined();
      const preflight = await app.inject({
        method: "OPTIONS",
        url: "/api/studies",
        headers: { origin, "access-control-request-method": "POST", "access-control-request-headers": "content-type" },
      });
      expect(preflight.headers["access-control-allow-origin"]).toBeUndefined();
      expect(preflight.headers["access-control-allow-methods"]).toBeUndefined();
    }
  });
});

describe.runIf(process.env.DATABASE_URL)("GET /api/health with a database", () => {
  const conn = createDb(process.env.DATABASE_URL ?? "");
  const { app } = testApp(conn.db);
  afterAll(async () => {
    await app.close();
    await conn.close();
  });

  it("reports the database as ok", async () => {
    const res = await app.inject({ method: "GET", url: "/api/health" });
    expect(res.json()).toEqual({ status: "ok", database: "ok" });
  });

  it("is ready", async () => {
    const res = await app.inject({ method: "GET", url: "/api/ready" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ database: "ok" });
  });
});
