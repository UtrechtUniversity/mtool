import { describe, expect, it } from "vitest";
import { readMeasurementId } from "./analytics.ts";

const doc = (content?: string) => ({ querySelector: () => (content === undefined ? null : { content }) }) as unknown as Document;

describe("readMeasurementId", () => {
  it("returns the measurement ID nginx wrote into the page", () => {
    expect(readMeasurementId(doc("G-ABC123XYZ"))).toBe("G-ABC123XYZ");
  });

  it("returns nothing without a meta tag, as in development and the e2e tests", () => {
    expect(readMeasurementId(doc())).toBeNull();
  });

  it("returns nothing when the variable is empty or was not filled in", () => {
    expect(readMeasurementId(doc(""))).toBeNull();
    expect(readMeasurementId(doc("${GA_MEASUREMENT_ID}"))).toBeNull();
    expect(readMeasurementId(doc("168827566"))).toBeNull();
  });
});
