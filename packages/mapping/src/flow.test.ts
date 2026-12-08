import { describe, expect, it } from "vitest";
import { firstStep, nextStep, previousMappingScreen, previousStep, steps, type FlowStudy } from "./flow.ts";

const all: FlowStudy = { useConsent: true, practiceActivated: true, useMapping1: true, useMapping2: true, useBarChart: true };

describe("flow", () => {
  it("runs practice, both Mapping screens and the bar chart in order", () => {
    expect(steps(all)).toEqual([
      "introduction",
      "practiceMapping",
      "mapping1Instructions",
      "mapping1",
      "mapping2Instructions",
      "mapping2",
      "barChartInstructions",
      "barChartDrawing",
      "thankYouScreen",
    ]);
    expect(nextStep(all, "practiceMapping")).toBe("mapping1Instructions");
    expect(nextStep(all, "barChartDrawing")).toBe("thankYouScreen");
  });

  it("skips the practice when it is off, and without a Mapping screen", () => {
    expect(firstStep({ ...all, practiceActivated: false })).toBe("mapping1Instructions");
    expect(firstStep({ ...all, useMapping1: false, useMapping2: false })).toBe("barChartInstructions");
  });

  it("goes back from a video to the screen before it or the start", () => {
    expect(previousStep(all, "introduction")).toBe("consent");
    expect(previousStep({ ...all, useConsent: false }, "introduction")).toBe("menu");
    expect(previousStep(all, "mapping1Instructions")).toBe("practiceMapping");
    expect(previousStep({ ...all, practiceActivated: false }, "mapping1Instructions")).toBe("consent");
    expect(previousStep(all, "barChartInstructions")).toBe("mapping2");
  });

  it("skips the instruction steps set to none, also going back", () => {
    const f: FlowStudy = { ...all, skippedInstructions: ["introduction", "mapping2Instructions"] };
    expect(firstStep(f)).toBe("practiceMapping");
    expect(nextStep(f, "mapping1")).toBe("mapping2");
    expect(previousStep(f, "mapping2")).toBe("mapping1");
    expect(previousStep(f, "practiceMapping")).toBe("consent");
    expect(previousStep({ ...f, useConsent: false }, "practiceMapping")).toBe("menu");
  });

  it("finds the Mapping screen before a step, not counting the practice", () => {
    expect(previousMappingScreen(all, "thankYouScreen")).toBe("barChartDrawing");
    expect(previousMappingScreen(all, "barChartDrawing")).toBe("mapping2");
    expect(previousMappingScreen(all, "mapping1")).toBeNull();
    expect(previousMappingScreen({ ...all, useMapping1: false, useMapping2: false }, "barChartDrawing")).toBeNull();
  });
});
