import { describe, expect, it } from "vitest";
import { detectMediaType, folderPath, UPLOAD_ACCEPT } from "./media.ts";

describe("detectMediaType", () => {
  it("detects every format the file chooser offers", () => {
    for (const extension of UPLOAD_ACCEPT.split(",")) expect(detectMediaType(`file${extension}`)).not.toBeNull();
  });

  it("reads the extension, in any case", () => {
    expect(detectMediaType("Fish.PNG")).toBe("image");
    expect(detectMediaType("a.b.jpeg")).toBe("image");
    expect(detectMediaType("welcome.mp3")).toBe("audio");
    expect(detectMediaType("welcome.flac")).toBe("audio");
    expect(detectMediaType("food.m4a")).toBe("audio");
  });

  it("takes an .mp4 as video", () => {
    expect(detectMediaType("intro.mp4")).toBe("video");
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
