import { describe, expect, it } from "vitest";
import { mergeSession } from "./merge";

const result = (version: number, connections: [string, string, number][] = []) => ({ start: "s", duration: 1, version, connections });

describe("mergeSession", () => {
  it("adds new fields and keeps the ones the upload leaves out", () => {
    const merged = mergeSession({ id: "p", startedAt: "2026-11-17T10:00:00.000Z" }, { id: "p", mapping1Result: result(1) });
    expect(merged).toEqual({ id: "p", startedAt: "2026-11-17T10:00:00.000Z", mapping1Result: result(1) });
  });

  it("keeps the newest version of a screen", () => {
    const newer = result(5, [["a", "b", 1]]);
    expect(mergeSession({ id: "p", mapping1Result: newer }, { id: "p", mapping1Result: result(3) }).mapping1Result).toEqual(newer);
    expect(mergeSession({ id: "p", mapping1Result: result(3) }, { id: "p", mapping1Result: newer }).mapping1Result).toEqual(newer);
  });

  it("overwrites the total duration", () => {
    expect(mergeSession({ id: "p", duration: 10 }, { id: "p", duration: 12 }).duration).toBe(12);
  });
});
