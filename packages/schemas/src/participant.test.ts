import { describe, expect, it } from "vitest";
import { customIconNameError } from "./participant.ts";

describe("customIconNameError", () => {
  const existing = ["A", "B", "self-efficacy"];

  it("accepts a new name, also with hyphens, commas and quotes", () => {
    expect(customIconNameError("School", existing)).toBeNull();
    expect(customIconNameError('my "own", idea - 2', existing)).toBeNull();
  });

  it("requires a name of at most 50 characters", () => {
    expect(customIconNameError("   ", existing)).toBe("Please enter a name.");
    expect(customIconNameError("x".repeat(50), existing)).toBeNull();
    expect(customIconNameError("x".repeat(51), existing)).toBe("Please use at most 50 characters.");
  });

  it("refuses a name that is already used, whatever its case or surrounding spaces", () => {
    expect(customIconNameError(" a ", existing)).toBe("This name is already used. Please choose another name.");
    expect(customIconNameError("Self-Efficacy", existing)).not.toBeNull();
  });
});
