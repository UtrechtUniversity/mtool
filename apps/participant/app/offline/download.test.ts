import type { ParticipantStudy } from "@mtool/schemas";
import { describe, expect, it } from "vitest";
import { formatDownloadedAt, studyMedia } from "./download.ts";

describe("studyMedia", () => {
  // A study as stored on a device before #366, without consent audio.
  const stored = {
    introductionVideo: "/intro.mp4",
    welcomeAudio: "/welcome.mp3",
    thankYouAudio: "/thanks.mp3",
    practice: { activated: false },
    mapping1: null,
    mapping2: null,
    barChart: null,
  } as ParticipantStudy;

  it("has the consent audio when the study has one (#366)", () => {
    expect(studyMedia(stored)).toEqual(["/intro.mp4", "/welcome.mp3", "/thanks.mp3"]);
    expect(studyMedia({ ...stored, consentAudio: "/consent.mp3" })).toEqual(["/intro.mp4", "/welcome.mp3", "/consent.mp3", "/thanks.mp3"]);
  });
});

describe("formatDownloadedAt", () => {
  it("writes the date and time of a download as in the offline text (#245)", () => {
    expect(formatDownloadedAt(new Date(2026, 11, 4, 14, 52).toISOString())).toBe("4 Dec 2026, 14:52");
    expect(formatDownloadedAt(new Date(2026, 8, 14, 9, 5).toISOString())).toBe("14 Sep 2026, 09:05");
  });
});
