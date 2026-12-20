import { describe, expect, it } from "vitest";
import { arrowSettings, canvasSettings, connectionGeometry, factorSettings, PRACTICE_HELP_WINDOW } from "./geometry.ts";
import { mappingSvg, practiceHelpSvg, wrapText, type MappingSvgOptions } from "./mapping-svg.ts";

const flags = { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: false, useWeightedArrows: true };
const options = (overrides: Partial<MappingSvgOptions> = {}): MappingSvgOptions => ({
  layout: {
    width: 1000,
    height: 600,
    icons: [
      { name: "A", fixed: false, x: 400, y: 300, w: 40, h: 50 },
      { name: "B", fixed: false, x: 600, y: 300, w: 40, h: 50 },
      { name: "Y", fixed: true, x: 750, y: 300, w: 50, h: 50 },
    ],
  },
  mappingType: "mapping1",
  arrows: flags,
  connections: [],
  showPrevious: true,
  iconImage: (icon) => `${icon.name}.png`,
  buttonImages: { next: "next.png", bin: "bin.png" },
  ...overrides,
});

const count = (svg: string, s: string) => svg.split(s).length - 1;

describe("mappingSvg", () => {
  it("draws the panels, arrow buttons, icons and buttons of the canvas", () => {
    const svg = mappingSvg(options());
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="1000" height="600"/);
    const cs = canvasSettings(1000, 600);
    expect(svg).toContain(`<rect x="${cs.w - cs.rightSideWidth}" y="0" width="${cs.rightSideWidth}" height="600" fill="#EAEAEA"/>`);
    expect(count(svg, "<polygon")).toBe(6);
    expect(svg).toContain(">+++</text>");
    expect(svg).toContain(">---</text>");
    expect(svg).toContain('<image href="A.png" x="380" y="275" width="40" height="50"');
    expect(svg).toContain('href="Y.png"');
    expect(count(svg, "<image")).toBe(5);
  });

  it("draws the soft borders of the panels, the one below the Previous hand only with that hand (#399)", () => {
    const border = 'height="1" fill="#C8C8C8"';
    expect(count(mappingSvg(options()), border)).toBe(3);
    expect(count(mappingSvg(options({ showPrevious: false })), border)).toBe(2);
  });

  it("draws a connection from the edge of one icon to the edge of the other", () => {
    const svg = mappingSvg(options({ connections: [["A", "B", -2]] }));
    const as = arrowSettings(canvasSettings(1000, 600), "mapping1", flags);
    const g = connectionGeometry({ x: 400, y: 300 }, { x: 600, y: 300 }, { x: 20, y: 25 }, { x: 20, y: 25 }, as.margin, as.minLength);
    expect(svg).toContain(`<g transform="rotate(0 ${g.start.x} ${g.start.y})"><polygon points="${g.start.x + g.length},300 `);
    expect(svg).toMatch(/<g transform="rotate[^"]*"><polygon[^>]*\/><text[^>]*>--<\/text><\/g>/);
  });

  it("rotates a connection around its start", () => {
    const svg = mappingSvg(options({ layout: { ...options().layout, icons: [options().layout.icons[0]!, { name: "B", fixed: false, x: 400, y: 500, w: 40, h: 50 }] }, connections: [["A", "B", 1]] }));
    expect(svg).toMatch(/<g transform="rotate\(90 400 3\d+(\.\d+)?\)">/);
  });

  it("draws all of the larger canvas at the lowest zoom when an icon is outside the drawing area, and the left panel as it is (#304)", () => {
    const cs = canvasSettings(1000, 600);
    const at = (svg: string, name: string) => svg.match(new RegExp(`<image href="${name}.png"[^>]*>`))![0];
    const unchanged = mappingSvg(options({ connections: [["A", "B", 1]] }));
    expect(unchanged).not.toContain("scale(");

    const panelA = { name: "A", fixed: false, placed: false, x: 50, y: 300, w: 40, h: 50 };
    const farB = { name: "B", fixed: false, placed: true, x: 50, y: -100, w: 40, h: 50 };
    const icons = [panelA, farB, options().layout.icons[2]!];
    const svg = mappingSvg(options({ layout: { ...options().layout, icons }, connections: [["B", "Y", 1]] }));
    const group = svg.match(/<g transform="translate\(([\d.]+) ([\d.]+)\) scale\(0.5\)">(.*)<\/g><\/svg>$/)!;
    expect(Number(group[1])).toBeCloseTo(cs.mappingCenterX / 2, 1);
    expect(Number(group[2])).toBeCloseTo(cs.h / 4, 1);
    // B and the fixed icon are in the zoomed group with their arrow, A in the left panel is not.
    expect(group[3]).toContain(at(svg, "B"));
    expect(group[3]).toContain(at(svg, "Y"));
    expect(group[3]).toContain("<polygon");
    expect(group[3]).not.toContain(at(svg, "A"));
    expect(at(svg, "A")).toContain('x="30" y="275"');
  });

  it("does not zoom out for an icon at the right edge of a result from before the wider right panel (#441)", () => {
    const atEdge = (x: number) => mappingSvg(options({ layout: { ...options().layout, icons: [{ name: "A", fixed: false, placed: true, x, y: 300, w: 40, h: 50 }] } }));
    // The panel began at 875 of the 1000 px, now at 862.5.
    expect(atEdge(854)).not.toContain("scale(");
    expect(atEdge(856)).toContain("scale(");
  });

  it("draws an arrow to the fixed icon, not to a left panel icon with the same name", () => {
    const panelY = { name: "Y", fixed: false, x: 50, y: 300, w: 40, h: 50 };
    const icons = [options().layout.icons[0]!, panelY, options().layout.icons[2]!];
    const svg = mappingSvg(options({ layout: { ...options().layout, icons }, connections: [["A", "Y", 1]] }));
    expect(svg).toMatch(/<g transform="rotate\(0 4\d\d(\.\d+)? 300\)">/);
  });

  it("draws a concept the participant added as its name in a box, with its arrows", () => {
    const own = { name: 'my "own" <idea> & more', fixed: false, custom: true, x: 600, y: 450, w: 50, h: 50 };
    const svg = mappingSvg(options({ layout: { ...options().layout, icons: [...options().layout.icons, own] }, connections: [["A", own.name, 1]] }));
    expect(svg).toContain('<rect x="575" y="425" width="50" height="50" rx="4" fill="#ffffff" stroke="#333333"');
    expect(svg).toContain("&quot;own&quot;");
    expect(svg).toContain("&lt;idea>");
    expect(svg).toContain("&amp;");
    expect(svg).not.toContain('href="my');
    expect(count(svg, "<g transform")).toBe(1);
  });

  it("wraps text into lines and splits words longer than a line", () => {
    expect(wrapText("a bb ccc", 1.8, 1)).toEqual(["a", "bb", "ccc"]);
    expect(wrapText("a bb ccc", 3, 1)).toEqual(["a bb", "ccc"]);
    expect(wrapText("abcdefgh", 2.4, 1)).toEqual(["abcd", "efgh"]);
  });

  it("leaves out arrows to unknown icons and icons without an image", () => {
    const svg = mappingSvg(options({ connections: [["A", "Z", 1], ["A", "A", 1]], iconImage: (icon) => (icon.fixed ? undefined : "x.png") }));
    expect(svg).not.toContain("<g transform");
    expect(count(svg, 'href="x.png"')).toBe(2);
  });
});

describe("practiceHelpSvg", () => {
  const task = {
    icons: [
      { name: "fish", image: "/api/files/a/fish.png" },
      { name: "boat", image: "/api/files/a/boat.png" },
      { name: "net", image: "/api/files/a/net.png" },
    ],
    fixedIcon: "/api/files/a/sea.png",
    fixedIconName: "sea",
    positions: { fish: { x: 0.2, y: 0.3 }, boat: { x: 0.6, y: 0.3 }, net: { x: 0.4, y: 0.8 }, sea: { x: 0.9, y: 0.75 } },
    solution: [
      ["fish", "sea", 2],
      ["boat", "fish", -1],
    ] as [string, string, number][],
    arrows: flags,
  };

  it("shows the drawing area with the icons and arrows of the solution where the researcher put them", () => {
    const svg = practiceHelpSvg(task);
    const cs = canvasSettings(1280, 576);
    expect(svg).toContain(`viewBox="${Math.round(cs.leftSideWidth * 100) / 100} 0 ${Math.round(cs.availableWidth * 100) / 100} 576"`);
    expect(svg).toContain('href="/api/files/a/fish.png"');
    expect(svg).toContain('href="/api/files/a/sea.png"');
    // The net is not in the solution.
    expect(svg).not.toContain("net.png");
    expect(count(svg, "<g transform")).toBe(2);
    expect(svg).toContain(">++</text>");
    expect(svg).toContain(">-</text>");
    const size = factorSettings(cs, "practiceMapping", 3, false, true).iconSize;
    const fishX = cs.leftSideWidth + 0.2 * cs.availableWidth - size / 2;
    expect(svg).toContain(`<image href="/api/files/a/fish.png" x="${Math.round(fishX * 100) / 100}"`);
  });

  // The drawing area of a 1280 by 720 window, 20% lower; the editor's solution canvas has this ratio.
  it("is as wide as the drawing area of a 1280 by 720 window and 20% lower (#283)", () => {
    expect(PRACTICE_HELP_WINDOW).toEqual({ width: 1280, height: 720 * 0.8 });
    const [, , width, height] = /viewBox="([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)"/.exec(practiceHelpSvg(task))!.slice(1).map(Number);
    expect(width).toBeCloseTo(canvasSettings(1280, 720).availableWidth, 1);
    expect(height).toBe(576);
  });

  it("keeps an icon of a solution drawn on the higher canvas before #283 inside the image", () => {
    const cs = canvasSettings(1280, 576);
    const size = factorSettings(cs, "practiceMapping", 3, false, true).iconSize;
    const svg = practiceHelpSvg({ ...task, positions: { ...task.positions, fish: { x: 0.2, y: 0.99 } } });
    const y = Number(/<image href="\/api\/files\/a\/fish.png" x="[\d.]+" y="([\d.]+)"/.exec(svg)![1]);
    expect(y + size).toBeLessThanOrEqual(576 + 0.01);
  });

  it("shows the fixed icon at its chosen position, also when the task was saved with it at three quarters of the height (#347)", () => {
    const cs = canvasSettings(1280, 576);
    const size = factorSettings(cs, "practiceMapping", 3, false, true).iconSize;
    const centerY = (svg: string, name: string) => Number(new RegExp(`<image href="/api/files/a/${name}.png" x="[\\d.]+" y="([\\d.]+)"`).exec(svg)![1]) + size / 2;
    const chosen = practiceHelpSvg({ ...task, fixedIconPosition: "right-center" });
    expect(centerY(chosen, "sea")).toBeCloseTo(576 / 2, 1);
    expect(centerY(chosen, "fish")).toBeCloseTo(0.3 * 576, 1);
    expect(count(chosen, "<g transform")).toBe(2);
    expect(centerY(practiceHelpSvg(task), "sea")).toBeCloseTo(0.75 * 576, 1);
  });

  it("draws the arrows as thick next to the icons as on the canvas of the participant's window, for every strength (#367)", () => {
    const weighted = { ...flags, useWeightedArrows: true };
    const solution: [string, string, number][] = [
      ["fish", "sea", 3],
      ["boat", "fish", 2],
      ["net", "boat", 1],
    ];
    // An arrow pointing right is drawn unrotated; the fourth and fifth points of its outline are the ends of its line at the start.
    const lineWidth = (svg: string, n: number) => {
      const points = /<polygon points="([^"]+)"/g;
      let m: RegExpExecArray | null = null;
      for (let i = 0; i <= n; i++) m = points.exec(svg);
      const ys = m![1]!.split(" ").map((p) => Number(p.split(",")[1]));
      return ys[3]! - ys[4]!;
    };
    const positions = { fish: { x: 0.2, y: 0.3 }, boat: { x: 0.5, y: 0.3 }, net: { x: 0.8, y: 0.3 } };
    const straight: [string, string, number][] = [
      ["fish", "boat", 3],
      ["boat", "net", 2],
    ];
    for (const window of [PRACTICE_HELP_WINDOW, { width: 1920, height: 945 }, { width: 1280, height: 720 }, { width: 1024, height: 768 }]) {
      const svg = practiceHelpSvg({ ...task, solution: straight, positions, arrows: weighted, window });
      const help = factorSettings(canvasSettings(1280, 576), "practiceMapping", 3, false, true).iconSize;
      const cs = canvasSettings(window.width, window.height);
      const icon = factorSettings(cs, "practiceMapping", 3, false, true).iconSize;
      const as = arrowSettings(cs, "practiceMapping", weighted, true);
      expect(lineWidth(svg, 0) / help).toBeCloseTo(as.lineWidth[3]! / icon, 2);
      expect(lineWidth(svg, 1) / help).toBeCloseTo(as.lineWidth[2]! / icon, 2);
    }
    expect(practiceHelpSvg({ ...task, solution, arrows: weighted })).toBe(practiceHelpSvg({ ...task, solution, arrows: weighted, window: PRACTICE_HELP_WINDOW }));
  });

  it("leaves out arrows of icons without a position and is empty without a solution", () => {
    expect(count(practiceHelpSvg({ ...task, positions: { fish: { x: 0.2, y: 0.3 } } }), "<g transform")).toBe(0);
    const empty = practiceHelpSvg({ ...task, solution: [] });
    expect(empty).not.toContain("<image");
    expect(empty).not.toContain("<g transform");
  });

  // The help image is put into the page as HTML; Surya's version wrote the Practice task into HTML unescaped (#75).
  it("writes no markup of the Practice task into the image", () => {
    const evil = '"><script>alert(1)</script><img src=x onerror="alert(2)">';
    const svg = practiceHelpSvg({
      ...task,
      icons: [{ name: `fish${evil}`, image: `/api/files/a/fish.png${evil}` }],
      fixedIconName: `sea${evil}`,
      fixedIcon: `/api/files/a/sea.png${evil}`,
      positions: { [`fish${evil}`]: { x: 0.2, y: 0.3 }, [`sea${evil}`]: { x: 0.9, y: 0.75 } },
      solution: [[`fish${evil}`, `sea${evil}`, 2]],
    });
    expect(count(svg, "<image")).toBe(2);
    expect(svg).not.toContain("<script");
    expect(svg).not.toContain("<img");
    expect(svg).toContain('href="/api/files/a/fish.png&quot;>&lt;script>alert(1)&lt;/script>&lt;img src=x onerror=&quot;alert(2)&quot;>"');
  });
});
