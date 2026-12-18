import { canvasSettings, factorSettings, outsideMappingArea } from "@mtool/mapping/geometry";
import type { ParticipantMapping } from "@mtool/schemas";
import { describe, expect, it } from "vitest";
import { fallbackLayout, screenshotName, screenshotSvg, svgToPng } from "./screenshots.ts";

const mapping: ParticipantMapping = {
  audio: "",
  video: "",
  icons: ["A", "B", "C", "D"].map((name) => ({ name, image: `/participant/images/${name}.png`, audio: "" })),
  fixedIcon: "/participant/images/Y.png",
  fixedIconName: "",
  fixedIconPosition: "right-center",
  fixedIconMovable: false,
  reminder: "",
};
const arrows = { usePositiveArrows: true, useNegativeArrows: false, useDoubleHeadedArrows: false, useWeightedArrows: true };

describe("screenshotName", () => {
  it("joins session ID and screen", () => {
    expect(screenshotName("b5c7e953", "mapping2")).toBe("b5c7e953_mapping2.png");
  });

  it("replaces characters that are not allowed in file names", () => {
    expect(screenshotName('a/b\\c:d*e?"f<g>h|i\nj', "mapping1")).toBe("a_b_c_d_e__f_g_h_i_j_mapping1.png");
  });
});

describe("fallbackLayout", () => {
  const layout = fallbackLayout(mapping, "mapping1", [["A", "Y", 1], ["C", "A", 2]]);
  const cs = canvasSettings(1280, 720);
  const fs = factorSettings(cs, "mapping1", 4);
  const icon = (name: string) => layout.icons.find((i) => i.name === name)!;

  it("leaves icons without arrows in the left panel", () => {
    expect(icon("B")).toMatchObject({ ...fs.initialFactorPositions[1], fixed: false });
    expect(icon("D")).toMatchObject(fs.initialFactorPositions[3]!);
  });

  it("puts the start icon at its position (#36)", () => {
    const withStart = fallbackLayout({ ...mapping, startIcon: "/participant/images/X.png", startIconPosition: "top-left" }, "mapping1", []);
    expect(withStart.icons.at(-1)).toMatchObject({ name: "X", fixed: true, start: true, ...fs.fixedFactorPositions["top-left"] });
  });

  it("puts the center icon at its position (#365)", () => {
    const withCenter = fallbackLayout({ ...mapping, centerIcon: "/api/files/a/tree.png", centerIconName: "Tree", centerIconPosition: "bottom-center" }, "mapping1", []);
    expect(withCenter.icons.at(-1)).toMatchObject({ name: "Tree", fixed: true, center: true, ...fs.fixedFactorPositions["bottom-center"] });
  });

  it("puts icons with arrows in the drawing area, apart from each other and from the fixed icon", () => {
    expect(icon("Y")).toMatchObject({ fixed: true, x: fs.xFixedFactor.right, y: fs.yFixedFactor });
    for (const name of ["A", "C"]) expect(outsideMappingArea(cs, fs.iconSize, icon(name))).toBe(false);
    const placed = [icon("A"), icon("C"), icon("Y")];
    for (const a of placed) for (const b of placed) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(2 * fs.iconSize);
  });
});

describe("screenshotSvg", () => {
  const result = { start: "s", duration: 1, connections: [["A", "Y", 1]] as [string, string, number][] };

  it("draws the layout the participant saw", () => {
    const layout = { width: 800, height: 500, icons: [{ name: "A", fixed: false, x: 300, y: 200, w: 30, h: 40 }] };
    const svg = screenshotSvg({ screen: "mapping1", mapping, result: { ...result, layout }, arrows, image: (link) => `data:${link}` });
    expect(svg).toContain('width="800" height="500"');
    expect(svg).toContain('<image href="data:/participant/images/A.png" x="285" y="180" width="30" height="40"');
    expect(svg).toContain('href="data:/participant/buttons/next.png"');
  });

  it("takes the image of the fixed icon for a fixed icon with the name of another icon", () => {
    const layout = { width: 800, height: 500, icons: [{ name: "A", fixed: true, x: 300, y: 200, w: 30, h: 40 }] };
    const svg = screenshotSvg({ screen: "mapping1", mapping, result: { ...result, layout }, arrows, image: (link) => link });
    expect(svg).toContain('href="/participant/images/Y.png"');
    expect(svg).not.toContain('href="/participant/images/A.png"');
  });

  it("takes the image of the start icon for the icon marked as start (#36)", () => {
    const layout = { width: 800, height: 500, icons: [{ name: "X", fixed: true, start: true, x: 300, y: 200, w: 30, h: 40 }] };
    const svg = screenshotSvg({ screen: "mapping1", mapping: { ...mapping, startIcon: "/participant/images/X.png" }, result: { ...result, layout }, arrows, image: (link) => link });
    expect(svg).toContain('href="/participant/images/X.png"');
  });

  it("takes the image of the center icon for the icon marked as center, and for a center fixed icon saved before #365 by its name", () => {
    const centered = { ...mapping, fixedIcon: "", centerIcon: "/participant/images/Y.png" };
    for (const icon of [{ name: "Y", fixed: true, center: true }, { name: "Y", fixed: true }]) {
      const layout = { width: 800, height: 500, icons: [{ ...icon, x: 300, y: 200, w: 30, h: 40 }] };
      expect(screenshotSvg({ screen: "mapping1", mapping: centered, result: { ...result, layout }, arrows, image: (link) => link })).toContain('href="/participant/images/Y.png"');
    }
  });

  it("draws the name of an icon whose image is missing (#36)", () => {
    const layout = { width: 800, height: 500, icons: [{ name: "Fish stock", fixed: false, x: 300, y: 200, w: 60, h: 60 }] };
    const svg = screenshotSvg({ screen: "mapping1", mapping, result: { ...result, layout }, arrows, image: () => undefined });
    expect(svg).toContain(">Fish</tspan>");
    expect(svg).not.toContain("<image href=\"undefined");
  });

  it("draws a result without layout on the fallback layout", () => {
    const svg = screenshotSvg({ screen: "mapping1", mapping, result, arrows, image: () => undefined });
    expect(svg).toContain('width="1280" height="720"');
    expect(svg).toContain("<g transform=");
  });
});

describe("svgToPng", () => {
  it("renders a PNG of the size of the SVG", () => {
    const png = svgToPng('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><text x="10" y="50" font-size="25">+-</text></svg>');
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([320, 200]);
  });
});
