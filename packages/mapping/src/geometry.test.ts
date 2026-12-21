import { describe, expect, it } from "vitest";
import {
  arrowButtonsAbove,
  arrowButtonShape,
  arrowLabel,
  arrowLabelKey,
  arrowName,
  arrowOutline,
  arrowSettings,
  axisOutline,
  axisSettings,
  backInLeftPanel,
  barChartPanelLayout,
  boxToView,
  canvasSettings,
  clearOfLeftPanel,
  clampView,
  connectionGeometry,
  factorPositions,
  factorSettings,
  fixedIconPlace,
  freeSpot,
  fromView,
  mappingButtonPlaces,
  LARGE_CANVAS,
  leftPanelDivider,
  NO_ZOOM,
  offeredArrowLabels,
  outsideMappingArea,
  practiceHelpSize,
  relativeToMappingArea,
  rightPanelLayout,
  rotateAround,
  toView,
  underZoomButtons,
  usedArrows,
  ZOOM_MAX,
  zoomAt,
  zoomMin,
  zoomButtonPlaces,
} from "./geometry.ts";
import { BUTTON_LABEL_KEYS, BUTTON_LABELS } from "@mtool/schemas";
import { fixedIconName, PRACTICE_SOLUTION, practiceSolutionCorrect } from "./practice.ts";

const none = { usePositiveArrows: false, useNegativeArrows: false, useDoubleHeadedArrows: false, useWeightedArrows: true };

describe("arrows", () => {
  it("offers the arrows of the study's settings", () => {
    expect(usedArrows("mapping1", none)).toEqual([3, 2, 1]);
    expect(usedArrows("mapping1", { ...none, usePositiveArrows: true, useNegativeArrows: true })).toEqual([3, 2, 1, -1, -2, -3]);
    expect(usedArrows("mapping1", { ...none, usePositiveArrows: true, useDoubleHeadedArrows: true })).toEqual([3, 2, 1, 0]);
    expect(usedArrows("practiceMapping", { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: true, useWeightedArrows: true })).toEqual([3, 2, 1]);
  });

  it("offers only strength 1 without weighted arrows, except in the Practice task", () => {
    const unweighted = { ...none, useWeightedArrows: false };
    expect(usedArrows("mapping1", unweighted)).toEqual([1]);
    expect(usedArrows("mapping1", { ...unweighted, usePositiveArrows: true, useNegativeArrows: true })).toEqual([1, -1]);
    expect(usedArrows("mapping2", { ...unweighted, usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: true })).toEqual([1, 0, -1]);
    expect(usedArrows("practiceMapping", unweighted)).toEqual([3, 2, 1]);
  });

  it("labels arrows only when positive and negative arrows are offered", () => {
    expect(arrowLabel(3, [3, 2, 1])).toBe("");
    expect(arrowLabel(3, [3, 2, 1, 0])).toBe("");
    expect(arrowLabel(2, [3, 2, 1, -1, -2, -3])).toBe("++");
    expect(arrowLabel(-3, [3, 2, 1, 0, -1, -2, -3])).toBe("---");
    expect(arrowLabel(0, [3, 2, 1, 0, -1, -2, -3])).toBe("");
    expect(arrowLabel(1, [1, -1])).toBe("+");
    expect(arrowLabel(-1, [1, 0, -1])).toBe("-");
  });

  it("names an arrow button with its strength only when the participant can choose one (#244)", () => {
    expect(arrowName(2, [3, 2, 1, -1, -2, -3])).toBe("Positive arrow, strength 2");
    expect(arrowName(-3, [3, 2, 1, 0, -1, -2, -3])).toBe("Negative arrow, strength 3");
    expect(arrowName(1, [1, -1])).toBe("Positive arrow");
    expect(arrowName(-1, [1, 0, -1])).toBe("Negative arrow");
    expect(arrowName(0, [1, 0, -1])).toBe("Double-headed arrow");
  });

  it("names an arrow button without \"positive\" with neutral arrows (#299)", () => {
    expect(arrowName(3, [3, 2, 1])).toBe("Strong influence");
    expect(arrowName(2, [3, 2, 1, 0])).toBe("Medium influence");
    expect(arrowName(1, [3, 2, 1])).toBe("Weak influence");
    expect(arrowName(1, [1])).toBe("Arrow");
    expect(arrowName(1, [1, 0])).toBe("Arrow");
    expect(arrowName(0, [1, 0])).toBe("Double-headed arrow");
  });

  it("names an arrow button with the researcher's text, and the default where there is none (#300)", () => {
    const labels = { ...BUTTON_LABELS, positiveArrow2: "Positiver Pfeil, Stärke 2", weakInfluence: "Schwacher Einfluss", doubleHeadedArrow: "Doppelpfeil" };
    expect(arrowName(2, [3, 2, 1, -1, -2, -3], labels)).toBe("Positiver Pfeil, Stärke 2");
    expect(arrowName(1, [3, 2, 1], labels)).toBe("Schwacher Einfluss");
    expect(arrowName(0, [1, 0], labels)).toBe("Doppelpfeil");
    expect(arrowName(-2, [3, 2, 1, -1, -2, -3], labels)).toBe("Negative arrow, strength 2");
  });

  it("gives every arrow button a label the researcher can set (#300)", () => {
    const offers = [[1], [1, 0], [3, 2, 1], [3, 2, 1, 0], [1, -1], [1, 0, -1], [3, 2, 1, -1, -2, -3], [3, 2, 1, 0, -1, -2, -3]];
    const keys = new Set(offers.flatMap((used) => used.map((w) => arrowLabelKey(w, used))));
    expect([...keys].sort()).toEqual(BUTTON_LABEL_KEYS.filter((k) => !["replay", "reminder", "question", "faq", "sound", "bin"].includes(k)).sort());
  });

  it("lists the labels of the arrow buttons participants of a study can get (#350)", () => {
    const labels = (...args: Parameters<typeof offeredArrowLabels>) => [...offeredArrowLabels(...args)];
    const neutral = { ...none, usePositiveArrows: true };
    const unweighted = { ...neutral, useWeightedArrows: false };
    const signed = { ...neutral, useNegativeArrows: true };
    const strengths = ["strongInfluence", "mediumInfluence", "weakInfluence"];
    expect(labels(neutral, null)).toEqual(strengths);
    expect(labels(unweighted, null)).toEqual(["arrow"]);
    expect(labels({ ...unweighted, useDoubleHeadedArrows: true }, null)).toEqual(["arrow", "doubleHeadedArrow"]);
    expect(labels({ ...signed, useWeightedArrows: false }, null)).toEqual(["positiveArrow", "negativeArrow"]);
    expect(labels(signed, null)).toEqual(["positiveArrow3", "positiveArrow2", "positiveArrow1", "negativeArrow1", "negativeArrow2", "negativeArrow3"]);
    // The default Practice task has the neutral strengths whatever the study's arrows, an own one has its own arrows.
    expect(labels(neutral, "default")).toEqual(strengths);
    expect(labels(unweighted, "default")).toEqual(["arrow", ...strengths]);
    expect(labels({ ...signed, useWeightedArrows: false }, "default")).toEqual(["positiveArrow", "negativeArrow", ...strengths]);
    expect(labels(unweighted, { ...signed, useDoubleHeadedArrows: true, useWeightedArrows: false })).toEqual(["arrow", "positiveArrow", "doubleHeadedArrow", "negativeArrow"]);
  });

  it("starts an arrow at the edge of the icon and points at the other", () => {
    const half = { x: 10, y: 10 };
    const g = connectionGeometry({ x: 0, y: 0 }, { x: 100, y: 0 }, half, half, 5, 10);
    expect(g.start).toEqual({ x: 15, y: 0 });
    expect(g.length).toBe(70);
    expect(g.angle).toBe(0);
    expect(connectionGeometry({ x: 0, y: 0 }, { x: 0, y: 100 }, half, half, 5, 10).angle).toBe(90);
  });

  it("ends a diagonal arrow at the edge of a square image, not inside it", () => {
    const half = { x: 10, y: 10 };
    const g = connectionGeometry({ x: 0, y: 0 }, { x: 100, y: 100 }, half, half, 5, 10);
    const end = { x: g.start.x + g.length * Math.SQRT1_2, y: g.start.y + g.length * Math.SQRT1_2 };
    expect(g.start.x).toBeCloseTo(10 + 5 * Math.SQRT1_2);
    expect(end.x).toBeCloseTo(90 - 5 * Math.SQRT1_2);
    expect(end.y).toBeCloseTo(90 - 5 * Math.SQRT1_2);
  });

  it("follows the edge of an image that is not square", () => {
    const g = connectionGeometry({ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 10, y: 4 }, { x: 10, y: 4 }, 5, 10);
    expect(g.start).toEqual({ x: 0, y: 9 });
    expect(g.length).toBe(82);
  });

  it("centres a short arrow between icons that are too close for the margins", () => {
    const half = { x: 10, y: 10 };
    const g = connectionGeometry({ x: 0, y: 0 }, { x: 34, y: 0 }, half, half, 5, 10);
    expect(g.start).toEqual({ x: 12, y: 0 });
    expect(g.length).toBe(10);
    expect(g.start.x + g.length).toBeLessThanOrEqual(24);
  });

  it("rotates around a point", () => {
    const p = rotateAround({ x: 10, y: 0 }, { x: 0, y: 0 }, 90);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(10);
  });
});

describe("layout", () => {
  it("places icons three per row in the left panel", () => {
    expect(factorPositions(100, 300, 4, 3)).toEqual([
      { x: 50, y: 150 },
      { x: 150, y: 150 },
      { x: 250, y: 150 },
      { x: 50, y: 250 },
    ]);
  });

  it("keeps a row free for the new concept box above the icons", () => {
    const cs = canvasSettings(1280, 720);
    const without = factorSettings(cs, "mapping1", 16);
    const fs = factorSettings(cs, "mapping1", 16, true);
    expect(without.newConceptBox).toBeNull();
    expect(fs.lineHeight).toBe(720 / 9);
    expect(fs.newConceptBox).toEqual({ x: 0, y: fs.lineHeight, w: cs.leftSideWidth, h: fs.lineHeight });
    expect(fs.initialFactorPositions[0]!.y).toBe(fs.lineHeight * 2.5);
    expect(fs.initialFactorPositions[0]!.y - fs.iconSize / 2).toBeGreaterThanOrEqual(fs.newConceptBox!.y + fs.newConceptBox!.h);
  });

  it("puts a new concept at a free place in the drawing area, starting at its centre", () => {
    const cs = canvasSettings(1280, 720);
    const center = { x: cs.mappingCenterX, y: cs.h / 2 };
    expect(freeSpot(cs, 80, 80, [])).toEqual(center);
    const taken = [center, { x: 300, y: 50 }];
    const p = freeSpot(cs, 80, 80, taken);
    for (const t of taken) expect(Math.hypot(p.x - t.x, p.y - t.y)).toBeGreaterThanOrEqual(80);
    expect(Math.hypot(p.x - center.x, p.y - center.y)).toBeLessThanOrEqual(120);
    expect(outsideMappingArea(cs, 80, p)).toBe(false);
    expect(p.x - 40).toBeGreaterThan(cs.leftSideWidth);
  });

  it("keeps icons between the panels", () => {
    const cs = canvasSettings(1800, 900);
    expect(outsideMappingArea(cs, 50, { x: 100, y: 400 })).toBe(true);
    expect(outsideMappingArea(cs, 50, { x: 900, y: 400 })).toBe(false);
    expect(outsideMappingArea(cs, 50, { x: 900, y: 890 })).toBe(true);
  });

  it("keeps icons on the larger canvas, twice the drawing area around it (#304)", () => {
    const cs = canvasSettings(1800, 900);
    const left = cs.mappingCenterX - cs.availableWidth;
    expect(outsideMappingArea(cs, 50, { x: 100, y: 400 }, LARGE_CANVAS)).toBe(false);
    expect(outsideMappingArea(cs, 50, { x: 900, y: 890 }, LARGE_CANVAS)).toBe(false);
    expect(outsideMappingArea(cs, 50, { x: 900, y: -cs.h / 2 + 25 }, LARGE_CANVAS)).toBe(false);
    expect(outsideMappingArea(cs, 50, { x: 900, y: -cs.h / 2 + 24 }, LARGE_CANVAS)).toBe(true);
    expect(outsideMappingArea(cs, 50, { x: left + 25, y: 400 }, LARGE_CANVAS)).toBe(false);
    expect(outsideMappingArea(cs, 50, { x: left + 24, y: 400 }, LARGE_CANVAS)).toBe(true);
    expect(outsideMappingArea(cs, 50, { x: cs.mappingCenterX + cs.availableWidth - 24, y: 400 }, LARGE_CANVAS)).toBe(true);
    expect(outsideMappingArea(cs, 50, { x: 900, y: (3 * cs.h) / 2 - 24 }, LARGE_CANVAS)).toBe(true);
  });

  it("moves an icon on the border of the left panel onto the canvas (#265)", () => {
    const cs = canvasSettings(1800, 900);
    const minX = cs.leftSideWidth + cs.borderWidth + 25;
    expect(clearOfLeftPanel(cs, 50, { x: cs.leftSideWidth + 5, y: 400 })).toEqual({ x: minX, y: 400 });
    expect(clearOfLeftPanel(cs, 50, { x: cs.leftSideWidth, y: 400 })).toEqual({ x: minX, y: 400 });
    expect(clearOfLeftPanel(cs, 50, { x: cs.leftSideWidth - 1, y: 400 })).toEqual({ x: cs.leftSideWidth - 1, y: 400 });
    expect(clearOfLeftPanel(cs, 50, { x: 900, y: 400 })).toEqual({ x: 900, y: 400 });
  });

  it("puts an icon back in the left panel only when its centre is more than a quarter of an icon past the edge (#356)", () => {
    for (const [w, h] of [[1280, 720], [1920, 945], [1024, 768]]) {
      const cs = canvasSettings(w!, h!);
      for (const n of [3, 16, 40]) {
        const { iconSize, initialFactorPositions } = factorSettings(cs, "mapping1", n);
        const back = (x: number, y = cs.h / 2) => backInLeftPanel(cs, iconSize, { x, y });
        expect(back(cs.leftSideWidth + 1)).toBe(false);
        expect(back(cs.leftSideWidth - iconSize / 4 + 1)).toBe(false);
        expect(back(cs.leftSideWidth - iconSize / 4 - 1)).toBe(true);
        // Also in the column next to the edge, an icon dropped on its own place goes back.
        for (const p of initialFactorPositions) expect(back(p.x, p.y)).toBe(true);
        // Released outside the window.
        expect(back(-1)).toBe(false);
        expect(back(50, -1)).toBe(false);
        expect(back(50, cs.h + 1)).toBe(false);
      }
    }
  });

  it("places the fixed icons at nine distinct positions in the drawing area (#365)", () => {
    const cs = canvasSettings(1280, 720);
    const fs = factorSettings(cs, "mapping1", 16);
    const points = Object.values(fs.fixedFactorPositions);
    expect(points).toHaveLength(9);
    expect(new Set(points.map((p) => `${p.x},${p.y}`)).size).toBe(9);
    for (const p of points) expect(outsideMappingArea(cs, fs.iconSize, p)).toBe(false);
    expect(fs.fixedFactorPositions["top-left"].y).toBeLessThan(fs.fixedFactorPositions["left-center"].y);
    expect(fs.fixedFactorPositions["bottom-right"].y).toBeGreaterThan(fs.fixedFactorPositions["right-center"].y);
    expect(fs.fixedFactorPositions["right-center"]).toEqual({ x: fs.xFixedFactor.right, y: cs.h / 2 });
    expect(fs.fixedFactorPositions["top-center"]).toEqual({ x: fs.xFixedFactor.center, y: fs.fixedFactorPositions["top-left"].y });
    expect(fs.fixedFactorPositions["bottom-center"]).toEqual({ x: fs.xFixedFactor.center, y: fs.fixedFactorPositions["bottom-right"].y });
  });

  it("places a chosen center position of a Practice task at half the height, and the fixed icon without a position at three quarters (#347)", () => {
    const cs = canvasSettings(1280, 720);
    const fs = factorSettings(cs, "practiceMapping", 2, false, true);
    for (const [position, x] of [["left-center", fs.xFixedFactor.left], ["center", fs.xFixedFactor.center], ["right-center", fs.xFixedFactor.right]] as const) {
      expect(fixedIconPlace(fs, position)).toEqual({ x, y: 360 });
    }
    expect(fixedIconPlace(fs)).toEqual({ x: fs.xFixedFactor.right, y: 540 });
  });

  it("places the fixed icon of the default Practice task halfway between its help image and the bottom of the canvas (#401)", () => {
    const cs = canvasSettings(1280, 720);
    const fs = factorSettings(cs, "practiceMapping", 5);
    const imageBottom = cs.practiceImageMargin + practiceHelpSize(cs).height;
    const { y } = fixedIconPlace(fs);
    expect(y - imageBottom).toBeCloseTo(cs.h - y, 6);
  });

  it("gives the default Practice task the icon size of a Mapping screen with the default icons (#401)", () => {
    for (const [w, h] of [[1280, 720], [1536, 756], [1920, 945], [1024, 768], [1024, 1366]]) {
      const cs = canvasSettings(w!, h!);
      const practice = factorSettings(cs, "practiceMapping", 5);
      expect(practice.iconSize).toBe(factorSettings(cs, "mapping1", 15).iconSize);
      expect(factorSettings(cs, "practiceMapping", 18).iconSize).toBe(factorSettings(cs, "mapping1", 18).iconSize);
      expect(factorSettings(cs, "practiceMapping", 5, false, true).iconSize).toBe(factorSettings(cs, "mapping1", 5).iconSize);
    }
  });

  it("makes the help image of a Practice task 40% of the drawing area wide, in the ratio it is drawn in (#442)", () => {
    const { width, height } = practiceHelpSize(canvasSettings(1536, 756));
    expect(width).toBeCloseTo(393.4, 0);
    expect(height).toBeCloseTo(276, 0);
  });

  it("gives a position relative to the drawing area, whatever the window size", () => {
    for (const [w, h] of [[1280, 720], [1920, 1080]]) {
      const cs = canvasSettings(w!, h!);
      expect(relativeToMappingArea(cs, { x: cs.mappingCenterX, y: cs.h / 4 })).toEqual({ x: 0.5, y: 0.25 });
      expect(relativeToMappingArea(cs, { x: cs.leftSideWidth, y: 0 })).toEqual({ x: 0, y: 0 });
    }
  });

  it("puts replay and question, sound and the bin, a border and the arrow buttons from the top of the right panel (#205, #230)", () => {
    const all = { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: true, useWeightedArrows: true };
    for (const [w, h] of [[1024, 768], [1280, 720], [1920, 1080], [700, 600]]) {
      const cs = canvasSettings(w!, h!);
      const left = cs.w - cs.rightSideWidth;
      {
        const panel = rightPanelLayout(cs);
        const buttons = mappingButtonPlaces(cs, true);
        expect(panel.reminder).toBeNull();
        // Replay and question side by side, symmetric around the middle of the panel.
        expect(buttons.replay!.at.y).toBe(buttons.question!.at.y);
        expect(buttons.replay!.at.x - left).toBeCloseTo(cs.w - buttons.question!.at.x);
        // As much space between them as at the panel's edges (#361).
        expect(buttons.question!.at.x - buttons.replay!.at.x - panel.iconSize).toBeCloseTo(buttons.replay!.at.x - panel.iconSize / 2 - left);
        // From the top (#230): replay and question, the bin, the border, the arrows.
        const rowTop = buttons.replay!.at.y - buttons.replay!.size / 2;
        expect(rowTop).toBeGreaterThan(0);
        expect(rowTop).toBeLessThan(cs.buttonSize / 2);
        for (const b of [buttons.replay!, buttons.question!]) expect(b.at.x - b.size / 2).toBeGreaterThan(left);
        // Two rows of two, all the same size in the same columns: sound (#30) below replay, the bin below question.
        for (const b of [buttons.replay!, buttons.question!, buttons.bin!]) expect(b.size).toBe(panel.iconSize);
        expect(panel.sound.x).toBe(buttons.replay!.at.x);
        expect(buttons.bin!.at.x).toBe(buttons.question!.at.x);
        expect(panel.sound.y).toBe(buttons.bin!.at.y);
        expect(panel.sound.y - panel.iconSize / 2).toBeGreaterThan(buttons.replay!.at.y + buttons.replay!.size / 2);
        expect(buttons.bin!.at.y + buttons.bin!.size / 2).toBeLessThan(panel.divider.top);
        expect(panel.divider.top).toBeLessThan(panel.arrowsTop);
        expect(panel.divider.left - left).toBeCloseTo(cs.w - (panel.divider.left + panel.divider.width));
        const as = arrowSettings(cs, "mapping1", all, false);
        as.used.forEach((weight, i) => {
          // The drawn arrow, not only its slot, is centred in the panel.
          const { start, length } = arrowButtonShape(as, weight, as.positions[i]!);
          const xs = arrowOutline(start, length, as.headSize, as.lineWidth[weight]!, weight, 1).map((p) => p.x);
          expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(cs.centerRightSide);
        });
        expect(as.positions[0]!.y - as.headSize / 2).toBeGreaterThan(panel.arrowsTop);
        expect(as.positions.at(-1)!.y).toBeLessThan(buttons.next!.at.y - cs.buttonSize / 2);
      }
    }
  });

  it("puts a soft border between the arrows and the Next hand, and between the Previous hand and the icons (#399)", () => {
    const all = { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: true, useWeightedArrows: true };
    for (const [w, h] of [[1024, 768], [1280, 720], [1920, 1080], [700, 600], [1280, 600], [1920, 600]]) {
      const cs = canvasSettings(w!, h!);
      for (const extraRow of [false, true]) {
        const panel = rightPanelLayout(cs, extraRow, extraRow);
        const buttons = mappingButtonPlaces(cs, true, extraRow, extraRow);
        // Looks the same as the border between the icons and the arrows.
        expect({ ...panel.handDivider, top: 0 }).toEqual({ ...panel.divider, top: 0 });
        expect(panel.handDivider.top).toBeLessThan(buttons.next!.at.y - buttons.next!.size / 2);
        expect(panel.arrowsBottom).toBeLessThan(panel.handDivider.top);
        const as = arrowSettings(cs, "mapping1", all, false, extraRow, extraRow);
        expect(as.positions.at(-1)!.y + (as.headSize * as.buttonScale) / 2).toBeLessThanOrEqual(panel.arrowsBottom);

        const left = leftPanelDivider(cs);
        expect(left.color).toBe(panel.divider.color);
        expect(left.left).toBeCloseTo(cs.leftSideWidth - (left.left + left.width));
        expect(left.left).toBeCloseTo(panel.divider.left - (cs.w - cs.rightSideWidth));
        expect(left.top).toBeGreaterThan(buttons.previous!.at.y + buttons.previous!.size / 2);
        for (const n of [3, 15]) {
          for (const newConcept of [false, true]) {
            const fs = factorSettings(cs, "mapping1", n, newConcept);
            const firstIconTop = fs.newConceptBox?.y ?? fs.initialFactorPositions[0]!.y - fs.iconSize / 2;
            // In a short, wide window with many icons the hand itself comes up to the first row.
            if (buttons.previous!.size + cs.buttonSize / 4 < firstIconTop) expect(left.top).toBeLessThan(firstIconTop);
          }
        }
      }
    }
  });

  it("centres the arrow buttons between the function icons and the Next hand, for every choice of arrows (#400)", () => {
    const flags = [
      { usePositiveArrows: true, useNegativeArrows: false, useDoubleHeadedArrows: false, useWeightedArrows: false },
      { usePositiveArrows: true, useNegativeArrows: false, useDoubleHeadedArrows: false, useWeightedArrows: true },
      { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: false, useWeightedArrows: true },
      { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: true, useWeightedArrows: true },
      { usePositiveArrows: false, useNegativeArrows: false, useDoubleHeadedArrows: true, useWeightedArrows: false },
    ];
    for (const [w, h] of [[1024, 768], [1280, 720], [1920, 1080], [700, 600], [1280, 600], [1920, 600]]) {
      const cs = canvasSettings(w!, h!);
      for (const extraRow of [false, true]) {
        const panel = rightPanelLayout(cs, extraRow, extraRow);
        for (const mappingType of ["mapping1", "practiceMapping"] as const) {
          for (const f of flags) {
            const as = arrowSettings(cs, mappingType, f, true, extraRow, extraRow);
            const above = arrowButtonsAbove(as.used, as.lineWidth, as.headSize);
            const first = as.positions[0]!.y;
            const last = as.positions.at(-1)!.y;
            // Moved down only when the label of the first one would otherwise reach above the border (#230).
            if (first - above > panel.arrowsTop + 0.01) expect((first + last) / 2).toBeCloseTo((panel.arrowsTop + panel.arrowsBottom) / 2);
            expect(first - above).toBeGreaterThanOrEqual(panel.arrowsTop - 0.01);
            expect(last + (as.headSize * as.buttonScale) / 2).toBeLessThanOrEqual(panel.arrowsBottom);
          }
        }
      }
    }
  });

  it("makes the function icons about 70 px at 1280 by 720, in a right panel 10% wider than before (#441)", () => {
    const cs = canvasSettings(1280, 720);
    expect(cs.rightSideWidth).toBeCloseTo(176);
    expect(rightPanelLayout(cs).iconSize).toBeCloseTo(70);
    expect(barChartPanelLayout(cs).iconSize).toBeCloseTo(70);
    // As in the reviewer's image of 1912 by 940.
    expect(rightPanelLayout(canvasSettings(1912, 940)).iconSize).toBeCloseTo(104.4, 1);
    for (const [w, h] of [[1024, 768], [1280, 720], [1920, 1080], [700, 600]]) {
      const cs = canvasSettings(w!, h!);
      const { iconSize } = rightPanelLayout(cs, true, true);
      // Not larger than the icons in the left panel, also when it is full.
      expect(iconSize).toBeLessThanOrEqual(factorSettings(cs, "mapping1", 16).iconSize);
    }
    // In a short, wide window they stay small enough to leave the arrows room.
    const short = canvasSettings(1920, 600);
    expect(rightPanelLayout(short).iconSize).toBe(short.h / 9);
  });

  it("puts replay and sound of the bar chart in the first two places of the right panel of a Mapping screen (#368)", () => {
    for (const [w, h] of [[1024, 768], [1280, 720], [1920, 945], [700, 600], [1920, 600]]) {
      const cs = canvasSettings(w!, h!);
      const mapping = mappingButtonPlaces(cs, true);
      const { iconSize, replay, sound } = barChartPanelLayout(cs);
      expect({ size: iconSize, at: replay }).toEqual(mapping.replay);
      expect({ size: iconSize, at: sound }).toEqual(mapping.question);
      expect(sound.y + iconSize / 2).toBeLessThan(cs.h - cs.buttonSize);
    }
  });

  it("with a FAQ puts it after question, in the same rows of two, and the arrows still fit (#29)", () => {
    const all = { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: true, useWeightedArrows: true };
    for (const [w, h] of [[1024, 768], [1280, 720], [1920, 1080], [700, 600], [1280, 600], [1920, 600]]) {
      const cs = canvasSettings(w!, h!);
      expect(rightPanelLayout(cs).faq).toBeNull();
      // Without a reminder the FAQ takes the place sound has otherwise, as the reminder does with question.
      const faqOnly = rightPanelLayout(cs, false, true);
      const none = rightPanelLayout(cs);
      expect(faqOnly.question).toEqual(none.question);
      expect(faqOnly.faq).toEqual(none.sound);
      expect(faqOnly.sound).toEqual(none.bin);
      expect(faqOnly.bin).toEqual(rightPanelLayout(cs, true).bin);
      // With both: replay and the reminder, question and the FAQ, sound and the bin.
      const panel = rightPanelLayout(cs, true, true);
      const buttons = mappingButtonPlaces(cs, true, true, true);
      expect(panel.faq).toEqual({ x: panel.reminder!.x, y: panel.question.y });
      expect(panel.sound.x).toBe(panel.replay.x);
      expect(buttons.bin!.at).toEqual({ x: panel.reminder!.x, y: panel.sound.y });
      expect(panel.sound.y - panel.iconSize / 2).toBeGreaterThan(panel.question.y + panel.iconSize / 2);
      expect(panel.bin.y + panel.iconSize / 2).toBeLessThan(panel.divider.top);
      const as = arrowSettings(cs, "mapping1", all, false, true, true);
      const above = arrowButtonsAbove(as.used, as.lineWidth, as.headSize);
      expect(as.positions[0]!.y - above).toBeGreaterThanOrEqual(panel.divider.top + 1);
      expect(as.positions.at(-1)!.y + as.headSize / 2).toBeLessThanOrEqual(cs.h - cs.buttonSize);
    }
  });

  it("with a Task reminder puts replay and the reminder, question and sound, and the bin in rows of two, all the same size (#243)", () => {
    const all = { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: true, useWeightedArrows: true };
    for (const [w, h] of [[1024, 768], [1280, 720], [1920, 1080], [700, 600], [1280, 600], [1920, 600]]) {
      const cs = canvasSettings(w!, h!);
      const left = cs.w - cs.rightSideWidth;
      {
        const panel = rightPanelLayout(cs, true);
        const without = rightPanelLayout(cs);
        const buttons = mappingButtonPlaces(cs, true, true);
        const reminder = panel.reminder!;
        const rowGap = panel.iconSize + cs.buttonSize / 8;
        // Row 1: replay and the reminder, where question is without a reminder, so the reminder is the same size as replay.
        expect(reminder).toEqual(without.question);
        expect(buttons.replay!.at).toEqual(without.replay);
        expect(reminder.x - left).toBeCloseTo(cs.w - buttons.replay!.at.x);
        for (const b of [buttons.replay!, buttons.question!, buttons.bin!]) expect(b.size).toBe(panel.iconSize);
        // Row 2: question and sound; row 3: the bin in the left column.
        expect(buttons.question!.at.x).toBe(buttons.replay!.at.x);
        expect(buttons.question!.at.y).toBeCloseTo(buttons.replay!.at.y + rowGap);
        expect(panel.sound).toEqual({ x: reminder.x, y: buttons.question!.at.y });
        expect(buttons.bin!.at.x).toBe(buttons.replay!.at.x);
        expect(buttons.bin!.at.y).toBeCloseTo(buttons.question!.at.y + rowGap);
        // Nothing overlaps: rows are apart, and the bin is above the border.
        expect(buttons.question!.at.y - panel.iconSize / 2).toBeGreaterThan(buttons.replay!.at.y + panel.iconSize / 2);
        expect(buttons.bin!.at.y - panel.iconSize / 2).toBeGreaterThan(buttons.question!.at.y + panel.iconSize / 2);
        expect(buttons.bin!.at.y + panel.iconSize / 2).toBeLessThan(panel.divider.top);
        expect(panel.divider.top).toBeLessThan(panel.arrowsTop);
        // The arrows start below the border and end above Next, also in a short window.
        const as = arrowSettings(cs, "mapping1", all, false, true);
        const above = arrowButtonsAbove(as.used, as.lineWidth, as.headSize);
        expect(as.positions[0]!.y - above).toBeGreaterThanOrEqual(panel.divider.top + 1);
        expect(as.positions.at(-1)!.y + as.headSize / 2).toBeLessThanOrEqual(cs.h - cs.buttonSize);
        const k = as.buttonScale;
        for (let i = 1; i < as.positions.length; i++) expect(as.positions[i]!.y - above * k).toBeGreaterThan(as.positions[i - 1]!.y + (as.headSize * k) / 2);
        expect(as.buttonHeight).toBeGreaterThanOrEqual(as.headSize);
      }
    }
  });

  it("keeps the first arrow button and its label below the border, also in a short, wide window (#230)", () => {
    const all = { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: true, useWeightedArrows: true };
    const positive = { ...all, useNegativeArrows: false };
    for (const [w, h] of [[1920, 600], [1280, 600], [1024, 600], [1280, 720], [1920, 1080]]) {
      const cs = canvasSettings(w!, h!);
      for (const extraRow of [false, true]) {
        for (const flags of [all, positive]) {
          const panel = rightPanelLayout(cs, extraRow, extraRow);
          const as = arrowSettings(cs, "mapping1", flags, false, extraRow, extraRow);
          const above = arrowButtonsAbove(as.used, as.lineWidth, as.headSize);
          // With positive and negative arrows the "+++" label reaches above the arrow head.
          if (flags === all) expect(above).toBeGreaterThan(as.headSize / 2);
          expect(as.positions[0]!.y - above).toBeGreaterThanOrEqual(panel.divider.top + 1);
          expect(as.positions.at(-1)!.y + as.headSize / 2).toBeLessThanOrEqual(cs.h - cs.buttonSize);
        }
      }
    }
  });

  it("draws the arrow buttons smaller in a very short window, so no label reaches into the arrow above it (#232)", () => {
    const all = { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: true, useWeightedArrows: true };
    for (const [w, h] of [[1920, 600], [1280, 600], [1024, 600], [1280, 720], [1920, 1080], [1024, 768]]) {
      const cs = canvasSettings(w!, h!);
      for (const extraRow of [false, true]) {
        const as = arrowSettings(cs, "mapping1", all, false, extraRow, extraRow);
        const k = as.buttonScale;
        const above = arrowButtonsAbove(as.used, as.lineWidth, as.headSize) * k;
        for (let i = 1; i < as.positions.length; i++) {
          const headBelow = as.positions[i - 1]!.y + (as.headSize * k) / 2;
          expect(as.positions[i]!.y - above).toBeGreaterThan(headBelow);
        }
        // Windows of a usual height keep the full size.
        if (h! >= 720) expect(k).toBe(1);
      }
    }
    expect(arrowSettings(canvasSettings(1920, 600), "mapping1", all, false, true, true).buttonScale).toBeLessThan(1);
  });

  it("keeps the clickable areas of the arrow buttons apart in a short, wide window (#205)", () => {
    const all = { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: true, useWeightedArrows: true };
    for (const [w, h] of [[1920, 600], [1280, 600], [1280, 720], [1920, 1080]]) {
      const cs = canvasSettings(w!, h!);
      const as = arrowSettings(cs, "mapping1", all, false, true, true);
      expect(as.positions).toHaveLength(7);
      for (let i = 1; i < as.positions.length; i++) expect(as.positions[i]!.y - as.positions[i - 1]!.y).toBeGreaterThanOrEqual(as.buttonHeight - 1e-9);
      expect(as.buttonHeight).toBeGreaterThanOrEqual(as.headSize);
    }
  });
});

describe("bar chart axes (#186)", () => {
  const charts = [
    { xStart: 2020, xEnd: 2030, xStepSize: 2, yStart: 0, yEnd: 5, yStepSize: 1 },
    { xStart: 1, xEnd: 3, xStepSize: 1, yStart: 0, yEnd: 3, yStepSize: 1 },
    { xStart: 1, xEnd: 2, xStepSize: 1, yStart: 0, yEnd: 1, yStepSize: 1 },
    { xStart: 0, xEnd: 100, xStepSize: 10, yStart: 10, yEnd: 50, yStepSize: 10 },
    { xStart: -5, xEnd: 15, xStepSize: 1, yStart: -20, yEnd: 40, yStepSize: 2 },
  ];

  for (const [w, h] of [
    [1465, 778],
    [1280, 720],
  ] as const) {
    for (const b of charts) {
      it(`reach past the highest labels at ${w} by ${h} for ${JSON.stringify(b)}`, () => {
        const nBars = 1 + (b.xEnd - b.xStart) / b.xStepSize;
        const maxIcons = (b.yEnd - b.yStart) / b.yStepSize;
        const ax = axisSettings(canvasSettings(w, h), nBars, maxIcons);
        const xTip = Math.max(...axisOutline(ax, ax.w, 0).map((p) => p.x));
        const yTip = Math.min(...axisOutline(ax, ax.h, -90).map((p) => p.y));
        const topTick = ax.zeroPos.y - maxIcons * ax.iconSize;
        expect(xTip).toBeGreaterThan(ax.iconXCenters[nBars - 1]! + ax.iconSize / 2);
        expect(yTip).toBeLessThan(topTick - ax.iconSize / 2);
        expect(yTip).toBeGreaterThanOrEqual(ax.titleSpaceY);
        expect(b.yStart + ax.iconYCenters.length * b.yStepSize).toBe(b.yEnd);
        expect(ax.iconYCenters.at(-1)! - ax.iconSize / 2).toBeCloseTo(topTick);
      });
    }
  }
});

describe("zoom", () => {
  const cs = canvasSettings(1280, 720);
  const center = { x: cs.mappingCenterX, y: cs.h / 2 };

  it("shows the drawing area unchanged at 100%", () => {
    expect(toView(cs, NO_ZOOM, { x: 400, y: 300 })).toEqual({ x: 400, y: 300 });
    expect(fromView(cs, NO_ZOOM, { x: 400, y: 300 })).toEqual({ x: 400, y: 300 });
  });

  it("zooms around the centre of the drawing area and finds the zoomed point back", () => {
    const v = { zoom: 2, x: 30, y: -20 };
    const p = { x: center.x + 50, y: center.y - 40 };
    expect(toView(cs, v, p)).toEqual({ x: center.x + 130, y: center.y - 100 });
    const back = fromView(cs, v, toView(cs, v, p));
    expect(back.x).toBeCloseTo(p.x, 9);
    expect(back.y).toBeCloseTo(p.y, 9);
  });

  it("zooms and moves a box of the drawing area along with it, such as the help image of the Practice task (#303)", () => {
    const box = { x: center.x + 100, y: 20, width: 200, height: 120 };
    expect(boxToView(cs, NO_ZOOM, box)).toEqual(box);
    const v = { zoom: 2, x: -30, y: 10 };
    const shown = boxToView(cs, v, box);
    expect(shown).toEqual({ ...toView(cs, v, box), width: 400, height: 240 });
    const corner = toView(cs, v, { x: box.x + box.width, y: box.y + box.height });
    expect(shown.x + shown.width).toBeCloseTo(corner.x, 9);
    expect(shown.y + shown.height).toBeCloseTo(corner.y, 9);
  });

  it("keeps the zoom between 100% and the maximum", () => {
    expect(clampView(cs, { zoom: 0.5, x: 0, y: 0 }).zoom).toBe(1);
    expect(clampView(cs, { zoom: 10, x: 0, y: 0 }).zoom).toBe(ZOOM_MAX);
  });

  it("moves the zoomed area no further than it still fills the space between the panels", () => {
    const unzoomed = clampView(cs, { zoom: 1, x: 100, y: -100 });
    expect([unzoomed.zoom, unzoomed.x, unzoomed.y]).toEqual([1, 0, -0]);
    const v = clampView(cs, { zoom: 2, x: 10_000, y: -10_000 });
    expect(v).toEqual({ zoom: 2, x: cs.availableWidth / 2, y: -cs.h / 2 });
    const corner = toView(cs, v, { x: cs.leftSideWidth, y: cs.h });
    expect(corner.x).toBeCloseTo(cs.leftSideWidth, 9);
    expect(corner.y).toBeCloseTo(cs.h, 9);
  });

  it("on the larger canvas, opens at 100% as before and zooms out until all of it fills the drawing area (#304)", () => {
    expect(zoomMin(LARGE_CANVAS)).toBe(0.5);
    expect(clampView(cs, { zoom: 0.1, x: 50, y: 50 }, LARGE_CANVAS)).toEqual({ zoom: 0.5, x: 0, y: 0 });
    // At the lowest zoom the corners of the canvas are the corners of the drawing area.
    const corner = toView(cs, { zoom: 0.5, x: 0, y: 0 }, { x: cs.mappingCenterX - cs.availableWidth, y: -cs.h / 2 });
    expect(corner.x).toBeCloseTo(cs.leftSideWidth, 9);
    expect(corner.y).toBeCloseTo(0, 9);
    // At 100% the rest of the canvas can be moved into view, half the drawing area each way.
    expect(clampView(cs, { zoom: 1, x: 10_000, y: -10_000 }, LARGE_CANVAS)).toEqual({ zoom: 1, x: cs.availableWidth / 2, y: -cs.h / 2 });
    const out = zoomAt(cs, NO_ZOOM, 0.8, { x: cs.mappingCenterX, y: cs.h / 2 }, LARGE_CANVAS);
    expect(out.zoom).toBe(0.8);
    expect(zoomAt(cs, out, 1, { x: cs.mappingCenterX, y: cs.h / 2 }, LARGE_CANVAS)).toEqual(NO_ZOOM);
  });

  it("keeps the point under a pinch or the mouse in place", () => {
    const at = { x: center.x + 100, y: center.y + 50 };
    const v = zoomAt(cs, NO_ZOOM, 1.5, at);
    expect(v.zoom).toBe(1.5);
    expect(toView(cs, v, at).x).toBeCloseTo(at.x, 9);
    expect(toView(cs, v, at).y).toBeCloseTo(at.y, 9);
    expect(zoomAt(cs, v, 1, at)).toEqual(NO_ZOOM);
  });

  it("puts the zoom buttons in the bottom right corner of the drawing area, clear of the panel and a fixed icon there (#242)", () => {
    for (const [w, h] of [
      [1280, 720],
      [800, 500],
      [768, 1024],
    ] as const) {
      const c = canvasSettings(w, h);
      for (const nIcons of [3, 15, 30, 45, 60, 90]) {
        const fs = factorSettings(c, "mapping1", nIcons);
        const places = Object.values(zoomButtonPlaces(c, fs.iconSize));
        const fixed = fs.fixedFactorPositions["bottom-right"];
        for (const { size, at } of places) {
          expect(at.x - size / 2).toBeGreaterThan(c.leftSideWidth);
          expect(at.x + size / 2).toBeLessThan(c.w - c.rightSideWidth);
          expect(at.y + size / 2).toBeLessThan(c.h);
          const apart = at.x + size / 2 < fixed.x - fs.iconSize / 2 || at.y - size / 2 > fixed.y + fs.iconSize / 2;
          expect(apart, `${w}x${h}, ${nIcons} icons`).toBe(true);
        }
        for (let i = 1; i < places.length; i++) expect(places[i]!.at.x - places[i - 1]!.at.x).toBeGreaterThan(places[i]!.size);
      }
    }
  });

  it("refuses an icon that would show under the zoom buttons, at the zoom and place of the drawing area (#242)", () => {
    const c = canvasSettings(1280, 720);
    const iconSize = factorSettings(c, "mapping1", 3).iconSize;
    const { reset } = zoomButtonPlaces(c, iconSize);
    const under = { x: reset.at.x, y: reset.at.y - reset.size / 2 - iconSize / 4 };
    expect(underZoomButtons(c, iconSize, NO_ZOOM, under)).toBe(true);
    expect(underZoomButtons(c, iconSize, NO_ZOOM, { x: under.x, y: under.y - iconSize })).toBe(false);
    expect(underZoomButtons(c, iconSize, NO_ZOOM, { x: c.mappingCenterX, y: c.h / 2 })).toBe(false);
    // Zoomed in and moved up, a point higher up in the drawing area shows under the buttons.
    const v = clampView(c, { zoom: 2, x: 0, y: -c.h / 2 });
    expect(underZoomButtons(c, iconSize, v, fromView(c, v, under))).toBe(true);
  });
});

describe("practice", () => {
  it("only accepts exactly the solution", () => {
    const solution: [string, string, number][] = [
      ["sleep", "smile", 1],
      ["money", "smile", 2],
      ["work", "money", 2],
      ["food", "smile", 3],
    ];
    expect(practiceSolutionCorrect(solution)).toBe(true);
    expect(practiceSolutionCorrect(solution.slice(1))).toBe(false);
    expect(practiceSolutionCorrect([...solution, ["friends", "smile", 1]])).toBe(false);
    expect(practiceSolutionCorrect([["smile", "food", 3], ...solution.slice(1)])).toBe(false);
    expect(practiceSolutionCorrect([...solution.slice(0, 3), ["food", "smile", 2]])).toBe(false);
  });

  it("checks an own solution the same way", () => {
    const own: [string, string, number][] = [
      ["fish", "boat", -2],
      ["boat", "net", 0],
    ];
    expect(practiceSolutionCorrect([...own].reverse(), own)).toBe(true);
    expect(practiceSolutionCorrect(own)).toBe(false);
    expect(practiceSolutionCorrect([own[0]!], own)).toBe(false);
    expect(practiceSolutionCorrect([own[0]!, ["net", "boat", 0]], own)).toBe(true);
    expect(practiceSolutionCorrect([["boat", "fish", -2], own[1]!], own)).toBe(false);
    expect(practiceSolutionCorrect([["fish", "boat", -1], own[1]!], own)).toBe(false);
  });

  it("refuses the solution with an icon on the canvas that no arrow uses (#294)", () => {
    expect(practiceSolutionCorrect(PRACTICE_SOLUTION, undefined, ["work", "food", "money", "sleep"])).toBe(true);
    expect(practiceSolutionCorrect(PRACTICE_SOLUTION, undefined, ["work", "food", "money", "sleep", "friends"])).toBe(false);
    const own: [string, string, number][] = [["A", "Y", 2]];
    expect(practiceSolutionCorrect(own, own, ["A"])).toBe(true);
    expect(practiceSolutionCorrect(own, own, ["A", "B"])).toBe(false);
  });

  it("gives an own Practice task the arrows of the study", () => {
    const flags = { usePositiveArrows: true, useNegativeArrows: true, useDoubleHeadedArrows: true, useWeightedArrows: false };
    expect(usedArrows("practiceMapping", flags)).toEqual([3, 2, 1]);
    expect(usedArrows("practiceMapping", flags, true)).toEqual([1, 0, -1]);
  });

  it("names a fixed icon after its file", () => {
    expect(fixedIconName("/participant/images/Y.png")).toBe("Y");
    expect(fixedIconName("/api/files/abc/fish%20stock.png")).toBe("fish stock");
  });
});
