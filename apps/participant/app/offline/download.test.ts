import { describe, expect, it } from "vitest";
import { formatDownloadedAt } from "./download.ts";

describe("formatDownloadedAt", () => {
  it("writes the date and time of a download as in the offline text (#245)", () => {
    expect(formatDownloadedAt(new Date(2026, 11, 4, 14, 52).toISOString())).toBe("4 Dec 2026, 14:52");
    expect(formatDownloadedAt(new Date(2026, 8, 14, 9, 5).toISOString())).toBe("14 Sep 2026, 09:05");
  });
});
