import { DEFAULT_MEDIA } from "@mtool/schemas";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { mediaFile } from "./screenshots.ts";

describe("mediaFile", () => {
  const media = path.resolve("/srv/media");

  it("finds uploaded media and the default images of the participant app", () => {
    expect(mediaFile("/api/files/acc/fish%20stock.png", "/srv/media")).toBe(path.join(media, "acc", "fish stock.png"));
    expect(mediaFile("/participant/images/A.png", "/srv/media")).toMatch(/apps[/\\]participant[/\\]public[/\\]participant[/\\]images[/\\]A\.png$/);
  });

  it("refuses links outside the media folders", () => {
    expect(mediaFile("/api/files/../../etc/passwd", "/srv/media")).toBeNull();
    expect(mediaFile("/api/files/acc/..%2F..%2F..%2Fetc%2Fpasswd", "/srv/media")).toBeNull();
    expect(mediaFile("/participant/../../package.json", "/srv/media")).toBeNull();
    expect(mediaFile("/api/files/%E0%A4%A", "/srv/media")).toBeNull();
    expect(mediaFile("https://example.org/a.png", "/srv/media")).toBeNull();
    expect(mediaFile("", "/srv/media")).toBeNull();
  });

  // Icons are scaled to fit the same square, so the default start icon is as large as the fixed icon only with the same margins (#405).
  it("finds the default start icon image as large as the default fixed icon image", () => {
    const pngSize = (link: string) => {
      const data = readFileSync(mediaFile(link, "/srv/media")!);
      return [data.readUInt32BE(16), data.readUInt32BE(20)];
    };
    expect(pngSize(DEFAULT_MEDIA.startIconImage)).toEqual(pngSize(DEFAULT_MEDIA.fixedIconImage));
  });
});
