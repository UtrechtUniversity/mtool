import { describe, expect, it } from "vitest";
import { sessionLines, sessionTime } from "./sessions.ts";

describe("sessionTime", () => {
  it("shows the date and time with leading zeros and without seconds", () => {
    expect(sessionTime(new Date(2026, 11, 7, 15, 46, 12).toISOString())).toBe("07-12-2026 15:46");
    expect(sessionTime(new Date(2026, 0, 3, 8, 5, 59).toISOString())).toBe("03-01-2026 08:05");
  });
});

describe("sessionLines", () => {
  it("counts completed and incomplete sessions and shows the last finished one", () => {
    const lastFinishedAt = new Date(2026, 11, 7, 15, 46, 12).toISOString();
    expect(sessionLines({ total: 3, incomplete: 2, lastFinishedAt })).toEqual([
      "Completed sessions: 1",
      "Incomplete sessions: 2",
      "Last session: 07-12-2026 15:46",
    ]);
  });

  it("says none when no session has finished yet", () => {
    expect(sessionLines({ total: 2, incomplete: 2, lastFinishedAt: null })).toEqual(["Completed sessions: 0", "Incomplete sessions: 2", "Last session: none"]);
    expect(sessionLines({ total: 0, incomplete: 0, lastFinishedAt: null })).toEqual(["Completed sessions: 0", "Incomplete sessions: 0", "Last session: none"]);
  });
});
