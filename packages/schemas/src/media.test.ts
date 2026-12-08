import { describe, expect, it } from "vitest";
import { detectMediaType, folderPath, UPLOAD_ACCEPT } from "./media.ts";

describe("detectMediaType", () => {
  it("detects every format the file chooser offers", () => {
    for (const extension of UPLOAD_ACCEPT.split(",")) expect(detectMediaType(`file${extension}`)).not.toBeNull();
  });

  it("reads the extension, in any case", () => {
    expect(detectMediaType("Fish.PNG")).toEqual({ type: "image", ambiguous: false });
    expect(detectMediaType("a.b.jpeg")).toEqual({ type: "image", ambiguous: false });
    expect(detectMediaType("welcome.mp3")).toEqual({ type: "audio", ambiguous: false });
    expect(detectMediaType("welcome.flac")).toEqual({ type: "audio", ambiguous: false });
    expect(detectMediaType("food.m4a")).toEqual({ type: "audio", ambiguous: false });
  });

  it("marks containers for audio or video as ambiguous", () => {
    expect(detectMediaType("intro.mp4")).toEqual({ type: "video", ambiguous: true });
  });

  it("returns null for unknown files", () => {
    expect(detectMediaType("notes.txt")).toBeNull();
    expect(detectMediaType("png")).toBeNull();
  });
});

describe("folderPath", () => {
  const folders = [
    { id: "a", name: "Study A", parentId: null },
    { id: "b", name: "Icons", parentId: "a" },
  ];

  it("names the folders from the top down", () => {
    expect(folderPath(folders, "b")).toBe("Study A / Icons");
    expect(folderPath(folders, null)).toBe("");
  });
});
