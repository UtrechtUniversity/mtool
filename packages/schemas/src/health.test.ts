import { describe, expect, it } from "vitest";
import { healthResponse } from "./health.ts";

describe("healthResponse", () => {
  it("accepts a valid response", () => {
    expect(healthResponse.parse({ status: "ok", database: "ok" })).toEqual({ status: "ok", database: "ok" });
  });

  it("rejects an unknown database state", () => {
    expect(healthResponse.safeParse({ status: "ok", database: "down" }).success).toBe(false);
  });
});
