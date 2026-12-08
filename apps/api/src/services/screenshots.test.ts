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
});
