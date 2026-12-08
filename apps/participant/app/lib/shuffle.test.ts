import { describe, expect, it } from "vitest";
import { seededShuffle } from "./shuffle.ts";

const icons = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O"];

describe("seededShuffle", () => {
  it("gives the same order for the same session, also when the screen is opened again", () => {
    const seed = "6f1c2d3e-0000-4000-8000-000000000001/mapping1";
    expect(seededShuffle(icons, seed)).toEqual(seededShuffle(icons, seed));
  });

  it("keeps every icon once and leaves the researcher's order as it was", () => {
    const copy = [...icons];
    expect([...seededShuffle(icons, "a session")].sort()).toEqual(icons);
    expect(icons).toEqual(copy);
  });

  it("gives different participants different orders", () => {
    const orders = new Set(Array.from({ length: 20 }, () => seededShuffle(icons, `${crypto.randomUUID()}/mapping1`).join("")));
    expect(orders.size).toBeGreaterThan(15);
    expect(orders.has(icons.join(""))).toBe(false);
  });
});
