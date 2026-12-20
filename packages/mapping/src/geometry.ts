// Layout and geometry of the participant canvases, ported from the reference version
// (resources/public/participant/canvasSettings.js and canvasCommon.js).

import { BUTTON_LABELS, type ButtonLabelKey, type ButtonLabelTexts, type FixedIconPosition } from "@mtool/schemas";

export interface XY {
  x: number;
  y: number;
}

export type MappingType = "practiceMapping" | "mapping1" | "mapping2";
export type FixedPosition = FixedIconPosition;

export interface ArrowFlags {
  usePositiveArrows: boolean;
  useNegativeArrows: boolean;
  useDoubleHeadedArrows: boolean;
  useWeightedArrows: boolean;
}

/** Weights of the arrow buttons from top to bottom; 0 is the double-headed arrow. */
export const ARROW_WEIGHTS = [3, 2, 1, 0, -1, -2, -3] as const;

/** The width of the right panel in windows of `w` wide before #441; saved results do not tell which width they were made with. */
export const oldRightSideWidth = (w: number) => w / 8;

export function canvasSettings(w: number, h: number) {
  // 10% wider for the larger function icons (#441); the hands, the arrow buttons and the space between the buttons keep their size.
  const rightSideWidth = 1.1 * oldRightSideWidth(w);
  const leftSideWidth = w / 4.5;
  const buttonSize = oldRightSideWidth(w) / 3;
  const availableWidth = w - leftSideWidth - rightSideWidth;
  const mappingCenterX = leftSideWidth + availableWidth / 2;
  return {
    w,
    h,
    availableWidth,
    availableHeight: h - 2 * buttonSize,
    rightSideWidth,
    leftSideWidth,
    borderWidth: 1,
    mappingCenterX,
    buttonSize,
    centerRightSide: w - rightSideWidth / 2,
    centerLeftSide: leftSideWidth / 2,
    // The reference version has fixed offsets of 40 and 100 px, which push the replay button off a narrow window; these equal them at 1280 px wide.
    questionButtonX: leftSideWidth / 2 + 0.75 * buttonSize,
    replayButtonX: leftSideWidth / 2 - 1.875 * buttonSize,
    // The help image of the default Practice task is at the top right of the drawing area.
    practiceImageMargin: h * 0.02,
    color: { sidePanels: "#EAEAEA", leftDivider: "#BBBBBB", rightDivider: "#AAAAAA" },
  };
}
export type CanvasSettings = ReturnType<typeof canvasSettings>;

/** The side panels and their dividers, which span the full height at the left and right edge. */
export function panelRects(cs: CanvasSettings): { left: number; width: number; fill: string }[] {
  return [
    { left: cs.w - cs.rightSideWidth, width: cs.rightSideWidth, fill: cs.color.sidePanels },
    { left: cs.w - cs.rightSideWidth - cs.borderWidth, width: cs.borderWidth, fill: cs.color.rightDivider },
    { left: 0, width: cs.leftSideWidth, fill: cs.color.sidePanels },
    { left: cs.leftSideWidth, width: cs.borderWidth, fill: cs.color.leftDivider },
  ];
}

/** Initial positions of the icons in the left panel, three per row, from row `firstRow`. */
export function factorPositions(lineHeight: number, leftSideWidth: number, n: number, perRow: number, firstRow = 1): XY[] {
  const space = leftSideWidth / perRow;
  return Array.from({ length: n }, (_, i) => ({ x: space * ((i % perRow) + 0.5), y: lineHeight * (firstRow + Math.floor(i / perRow) + 0.5) }));
}

// The rows of the 15 default icons of a Mapping screen; the icons of the default Practice task are at least as small as those (#401).
const MAPPING_ICON_LINES = 5;

/**
 * The window the help image of a Practice task is drawn as: 20% lower than 1280 by 720, so it has less white space (#283).
 * The solution canvas of the Practice task editor has its ratio.
 */
export const PRACTICE_HELP_WINDOW = { width: 1280, height: 576 };

/** Size of the help image of a Practice task, with its border: 40% of the drawing area wide (#305), the same for the default task and an own one (#442). */
export function practiceHelpSize(cs: CanvasSettings): { width: number; height: number } {
  const drawn = canvasSettings(PRACTICE_HELP_WINDOW.width, PRACTICE_HELP_WINDOW.height);
  const width = cs.availableWidth * 0.4;
  return { width, height: (width * drawn.h) / drawn.availableWidth };
}

/**
 * `newConceptRow`: the left panel has a row above the icons for the participant's "Create New Concept" box (#25).
 * `ownPractice`: a Practice task the researcher composed, which keeps its own icon size and fixed icon place.
 */
export function factorSettings(cs: CanvasSettings, mappingType: MappingType, nFactors: number, newConceptRow = false, ownPractice = false) {
  const perRow = 3;
  const lines = Math.ceil(nFactors / perRow) + (newConceptRow ? 1 : 0);
  const lineHeight = cs.h / (2 + lines);
  const defaultPractice = mappingType === "practiceMapping" && !ownPractice;
  const sizeLines = defaultPractice ? Math.max(lines, MAPPING_ICON_LINES) : lines;
  const iconSize = Math.min((0.9 * cs.h) / (2 + sizeLines), cs.leftSideWidth / 3);
  const xFixedFactor = {
    right: cs.w - cs.rightSideWidth - 1.5 * iconSize,
    left: cs.leftSideWidth + 1.5 * iconSize,
    center: cs.leftSideWidth + 0.5 * cs.availableWidth,
  };
  // In the default Practice task halfway between the help image and the bottom of the canvas (#401).
  const yFixedFactor = defaultPractice ? (cs.practiceImageMargin + practiceHelpSize(cs).height + cs.h) / 2 : mappingType === "practiceMapping" ? (cs.h * 3) / 4 : cs.h / 2;
  const top = 1.5 * iconSize;
  const bottom = cs.h - 1.5 * iconSize;
  return {
    lineHeight,
    xFixedFactor,
    yFixedFactor,
    fixedFactorPositions: {
      "top-left": { x: xFixedFactor.left, y: top },
      "top-right": { x: xFixedFactor.right, y: top },
      "bottom-left": { x: xFixedFactor.left, y: bottom },
      "bottom-right": { x: xFixedFactor.right, y: bottom },
      "left-center": { x: xFixedFactor.left, y: cs.h / 2 },
      "right-center": { x: xFixedFactor.right, y: cs.h / 2 },
      center: { x: xFixedFactor.center, y: cs.h / 2 },
      "top-center": { x: xFixedFactor.center, y: top },
      "bottom-center": { x: xFixedFactor.center, y: bottom },
    } satisfies Record<FixedPosition, XY>,
    highlightMargin: lineHeight * 0.2,
    iconSize,
    minIconDistance: iconSize,
    initialFactorPositions: factorPositions(lineHeight, cs.leftSideWidth, nFactors, perRow, newConceptRow ? 2 : 1),
    newConceptBox: newConceptRow ? { x: 0, y: lineHeight, w: cs.leftSideWidth, h: lineHeight } : null,
  };
}
export type FactorSettings = ReturnType<typeof factorSettings>;

/**
 * Where the fixed icon is. Without a chosen position, as in the default Practice task and own ones saved before #270, it is
 * at the right, in the default Practice task halfway below its help image (#401) and in an own one at three quarters of the height;
 * a chosen center position is at half the height (#347).
 */
export function fixedIconPlace(fs: FactorSettings, position?: FixedPosition): XY {
  return position ? fs.fixedFactorPositions[position] : { x: fs.xFixedFactor.right, y: fs.yFixedFactor };
}

/**
 * Arrow buttons offered on a screen (`getUsedArrows`). The default Practice task only has positive arrows, with
 * strengths 1 to 3 whatever the study's setting, because its solution uses them. A researcher's own Practice
 * task (`ownPractice`) has the arrows of the study, so participants practise with the arrows they will use.
 */
export function usedArrows(mappingType: MappingType, flags: ArrowFlags, ownPractice = false): number[] {
  const practice = mappingType === "practiceMapping" && !ownPractice;
  return ARROW_WEIGHTS.filter(
    (w) =>
      (Math.abs(w) <= 1 || flags.useWeightedArrows || practice) &&
      ((w > 0 && (flags.usePositiveArrows || practice || (!flags.usePositiveArrows && !flags.useNegativeArrows))) ||
        (w < 0 && flags.useNegativeArrows && !practice) ||
        (w === 0 && flags.useDoubleHeadedArrows && !practice)),
  );
}

const DIVIDER_COLOR = "#C8C8C8";

/**
 * The right panel from the top (#230): the icons, all the same size, two to a row, in the order replay, Task reminder (#243, only with `reminder`), question, FAQ (#29, only with `faq`),
 * sound (#30) and bin, then a soft border, the arrow buttons, and another soft border above the Next hand (#399).
 */
export function rightPanelLayout(cs: CanvasSettings, reminder = false, faq = false) {
  const b = cs.buttonSize;
  const gap = b / 4;
  const left = cs.w - cs.rightSideWidth;
  // The size the reviewer chose, about 70 px in a window of 1280 by 720 (#441); in a short, wide window the rows would leave the arrows
  // too little room.
  const iconSize = Math.min(b * 1.3125, cs.h / 9);
  // The same space between the two columns as at the panel's edges (#361).
  const space = (cs.rightSideWidth - 2 * iconSize) / 3;
  const slot = (i: number): XY => ({ x: left + space + iconSize / 2 + (i % 2) * (iconSize + space), y: gap + iconSize / 2 + Math.floor(i / 2) * (iconSize + gap / 2) });
  const r = reminder ? 1 : 0;
  const f = faq ? 1 : 0;
  const bin = slot(3 + r + f);
  const dividerY = bin.y + iconSize / 2 + gap / 2;
  const handDividerY = cs.h - b - gap / 2;
  return {
    iconSize,
    replay: slot(0),
    reminder: reminder ? slot(1) : null,
    question: slot(1 + r),
    faq: faq ? slot(2 + r) : null,
    sound: slot(2 + r + f),
    divider: { left: left + gap, top: dividerY, width: cs.rightSideWidth - 2 * gap, color: DIVIDER_COLOR },
    bin,
    arrowsTop: dividerY + gap / 2,
    handDivider: { left: left + gap, top: handDividerY, width: cs.rightSideWidth - 2 * gap, color: DIVIDER_COLOR },
    arrowsBottom: handDividerY - gap / 2,
  };
}

/** The soft border below the Previous hand at the top of the left panel (#399), as the right panel has between its icons and arrows. */
export function leftPanelDivider(cs: CanvasSettings) {
  const b = cs.buttonSize;
  const gap = b / 4;
  return { left: gap, top: b + gap / 2, width: cs.leftSideWidth - 2 * gap, color: DIVIDER_COLOR };
}

/** The bar chart has only replay and sound of those icons (#368), which close up as the icons of a Mapping screen do: sound comes right after replay. */
export function barChartPanelLayout(cs: CanvasSettings) {
  const { iconSize, replay, question: second } = rightPanelLayout(cs);
  return { iconSize, replay, sound: second };
}

/**
 * Arrow buttons stacked between `top` (below the bin) and `bottom` (above the Next hand), centred between them (#400); the distance
 * between them is capped at twice the arrow head. `above` is how far a button reaches above its centre: in a short
 * window the first one is moved down, so its label stays below the bin (#230).
 */
function arrowLayout(cs: CanvasSettings, n: number, top: number, bottom: number, above: number) {
  let space = Math.min((bottom - top) / n, cs.h / 10);
  if (above > space / 2) space = Math.min(space, (bottom - top - above) / (n - 0.5));
  const first = top + Math.max((bottom - top - n * space) / 2 + space / 2, above);
  return { space, positions: Array.from({ length: n }, (_, i) => ({ x: cs.w - cs.rightSideWidth / 2, y: first + space * i })) };
}

/** Arrow buttons stacked below the bin, down to the border above the next button. */
export function arrowPositions(cs: CanvasSettings, n: number, top: number, above = 0): XY[] {
  return arrowLayout(cs, n, top, rightPanelLayout(cs).arrowsBottom, above).positions;
}

/** How far the arrow buttons reach above their centre: the "+"/"-" label when they have one, otherwise the arrow head. */
export function arrowButtonsAbove(used: number[], lineWidth: Record<number, number>, headSize: number): number {
  const label = (w: number) => -arrowLabelCenter({ x: 0, y: 0 }, 0, lineWidth[w]!).y + ARROW_LABEL_FONT_SIZE / 2;
  return Math.max(headSize / 2, ...used.filter((w) => arrowLabel(w, used)).map(label));
}

/** Line width grows with the absolute weight; the double-headed arrow is as thin as weight 1. */
export function arrowLineWidths(cs: CanvasSettings, used: number[]): Record<number, number> {
  const maxAbs = Math.max(0, ...used.map(Math.abs));
  const max = cs.h / 40;
  const min = 2;
  const step = (max - min) / (maxAbs - 1);
  const widths: Record<number, number> = {};
  for (const w of ARROW_WEIGHTS) {
    const factor = w === 0 ? 1 : Math.abs(w);
    widths[w] = min + (factor - 1) * (Number.isFinite(step) ? step : 0);
  }
  return widths;
}

export function arrowSettings(cs: CanvasSettings, mappingType: MappingType, flags: ArrowFlags, ownPractice = false, reminder = false, faq = false) {
  const headSize = cs.h / 20;
  const used = usedArrows(mappingType, flags, ownPractice);
  const lineWidth = arrowLineWidths(cs, used);
  const above = arrowButtonsAbove(used, lineWidth, headSize);
  const panel = rightPanelLayout(cs, reminder, faq);
  const { space, positions } = arrowLayout(cs, used.length, panel.arrowsTop, panel.arrowsBottom, above);
  return {
    positions,
    // In a very short window the buttons are drawn smaller, so a label stays clear of the arrow above it (#232).
    buttonScale: Math.min(1, (space - 2) / (above + headSize / 2)),
    length: 0.7 * oldRightSideWidth(cs.w),
    headSize,
    buttonMargin: headSize * 0.5,
    // In a short window the buttons are closer than their margins; the clickable areas must not overlap (#205).
    buttonHeight: Math.min(2 * headSize, space),
    margin: headSize * 0.25,
    minLength: headSize,
    used,
    lineWidth,
  };
}
export type ArrowSettings = ReturnType<typeof arrowSettings>;

/**
 * The arrow drawn on the button of `weight` at `pos`, centred on it (#205): a single-headed arrow is
 * drawn over 0.7 of the button length, as in the reference version, the double-headed one over all of it.
 */
export function arrowButtonShape(as: Pick<ArrowSettings, "length">, weight: number, pos: XY): { start: XY; length: number } {
  const length = weight === 0 ? as.length : 0.7 * as.length;
  return { start: { x: pos.x - length / 2, y: pos.y }, length };
}

/** "+++" or "--" on an arrow, only when positive and negative arrows are both offered. */
export function arrowLabel(weight: number, used: number[]): string {
  if (!used.some((w) => w < 0)) return "";
  if (weight > 0) return "+".repeat(weight);
  if (weight < 0) return "-".repeat(-weight);
  return "";
}

/**
 * Which name an arrow button gets (#244), with its strength only when the participant can choose one. Neutral arrows
 * (#299) are not called positive: strengths 3, 2 and 1 are a strong, medium and weak influence.
 */
export function arrowLabelKey(weight: number, used: readonly number[]): ButtonLabelKey {
  if (weight === 0) return "doubleHeadedArrow";
  if (!used.some((w) => w < 0)) return used.some((w) => w > 1) ? (["weakInfluence", "mediumInfluence", "strongInfluence"] as const)[weight - 1]! : "arrow";
  const name = weight > 0 ? "positiveArrow" : "negativeArrow";
  return used.some((w) => Math.abs(w) > 1) ? (`${name}${Math.abs(weight)}` as ButtonLabelKey) : name;
}

/** The name of an arrow button: the researcher's text (#300) or the default. */
export const arrowName = (weight: number, used: readonly number[], labels: ButtonLabelTexts = BUTTON_LABELS): string => labels[arrowLabelKey(weight, used)];

/**
 * The labels of the arrow buttons participants of a study can get (#350): on its Mapping screens, and on its Practice task
 * unless `practice` is null. `practice`: the arrows of an own Practice task, or "default".
 */
export function offeredArrowLabels(study: ArrowFlags, practice: ArrowFlags | "default" | null): Set<ButtonLabelKey> {
  const screens = [usedArrows("mapping1", study)];
  if (practice) screens.push(practice === "default" ? usedArrows("practiceMapping", study) : usedArrows("practiceMapping", practice, true));
  return new Set(screens.flatMap((used) => used.map((w) => arrowLabelKey(w, used))));
}

export const ARROW_LABEL_FONT_SIZE = 25;

/** Centre of the "+"/"-" label above an arrow pointing right from `start`; `scale` is the size of a scaled arrow button. */
export const arrowLabelCenter = (start: XY, length: number, lineWidth: number, scale = 1): XY => ({ x: start.x + length / 2, y: start.y - lineWidth / 2 - 14 * scale });

/** Outline of an arrow of `weight` pointing right from `start`; 0 is double-headed. */
export function arrowOutline(start: XY, length: number, headSize: number, lineWidth: number, weight: number, tip = 0.7): XY[] {
  return weight === 0 ? leftRightArrow(start, length, headSize, lineWidth) : rightArrow(start, length, headSize, lineWidth, tip);
}

export type ButtonName = "next" | "previous" | "bin" | "question" | "replay";
export type ButtonPlaces = Partial<Record<ButtonName, { size: number; at: XY }>>;

/** Size and centre of the buttons of a Mapping screen. */
export function mappingButtonPlaces(cs: CanvasSettings, showPrevious: boolean, reminder = false, faq = false): ButtonPlaces {
  const b = cs.buttonSize;
  const panel = rightPanelLayout(cs, reminder, faq);
  return {
    question: { size: panel.iconSize, at: panel.question },
    ...(showPrevious ? { previous: { size: b, at: { x: cs.centerLeftSide, y: b / 2 } } } : {}),
    replay: { size: panel.iconSize, at: panel.replay },
    next: { size: b, at: { x: cs.centerRightSide, y: cs.h - b / 2 } },
    bin: { size: panel.iconSize, at: panel.bin },
  };
}

/** Size and centre of the sound on/off button (#30) on the welcome, consent and thank-you pages, at the bottom left. On the other screens it is in the right panel (`rightPanelLayout`, `barChartPanelLayout`). */
export function audioButtonPlace(cs: CanvasSettings): { size: number; at: XY } {
  const b = cs.buttonSize;
  const size = b * 0.7;
  const replayRight = cs.replayButtonX + size / 2;
  const questionLeft = cs.questionButtonX - b / 2;
  return { size, at: { x: (replayRight + questionLeft) / 2, y: cs.h - size / 1.5 - size / 2 } };
}

/**
 * Size and centre of the zoom out, reset and zoom in buttons (#37): in a row in the bottom right corner of the
 * drawing area (#242), next to the right panel. They are not zoomed. A fixed icon in that corner is 1.5 icon
 * sizes from the edges (`factorSettings`), so the row goes below it when there is room, and left of it when
 * many icons make the icons small.
 */
export function zoomButtonPlaces(cs: CanvasSettings, iconSize: number): Record<"zoomOut" | "reset" | "zoomIn", { size: number; at: XY }> {
  const size = cs.buttonSize * 0.7;
  const gap = size / 4;
  const y = cs.h - gap - size / 2;
  const roomBelow = cs.h - iconSize <= y - size / 2 - gap;
  const right = roomBelow ? cs.w - cs.rightSideWidth - cs.borderWidth - gap : cs.w - cs.rightSideWidth - 2 * iconSize - gap;
  const at = (i: number) => ({ size, at: { x: right - size / 2 - (2 - i) * (size + gap), y } });
  return { zoomOut: at(0), reset: at(1), zoomIn: at(2) };
}

/** Whether an icon placed at `p` would show partly under the zoom buttons at the current zoom (#242). */
export function underZoomButtons(cs: CanvasSettings, iconSize: number, v: View, p: XY): boolean {
  const { zoomOut, zoomIn } = zoomButtonPlaces(cs, iconSize);
  const shown = toView(cs, v, p);
  const half = (iconSize * v.zoom) / 2;
  return shown.x + half > zoomOut.at.x - zoomOut.size / 2 && shown.x - half < zoomIn.at.x + zoomIn.size / 2 && shown.y + half > zoomIn.at.y - zoomIn.size / 2;
}

/**
 * Zoom of the drawing area (#37). Positions are kept unzoomed, so the export does not depend on the zoom. On a
 * canvas `scale` times the drawing area, centred on it, 100% still shows the drawing area as before and the
 * participant can zoom out until all of the canvas is in view (#304).
 */
export const ZOOM_MAX = 4;
export const ZOOM_STEP = 1.25;

/**
 * The canvas of the participant's Mapping screens and Practice task is twice the drawing area each way, centred
 * on it (#304). It opens at 100%, which is what the canvas was before, so 50% is all of it.
 */
export const LARGE_CANVAS = 2;

/** The lowest zoom, at which all of a canvas `scale` times the drawing area is in view. */
export const zoomMin = (scale = 1) => 1 / scale;

/** A zoom of the drawing area around its centre, and how far that is moved on the screen. */
export interface View {
  zoom: number;
  x: number;
  y: number;
}

export const NO_ZOOM: View = { zoom: 1, x: 0, y: 0 };

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Where a point of the drawing area shows on the screen. */
export function toView(cs: CanvasSettings, v: View, p: XY): XY {
  return { x: cs.mappingCenterX + (p.x - cs.mappingCenterX) * v.zoom + v.x, y: cs.h / 2 + (p.y - cs.h / 2) * v.zoom + v.y };
}

/** The point of the drawing area that shows at `p` on the screen. */
export function fromView(cs: CanvasSettings, v: View, p: XY): XY {
  return { x: cs.mappingCenterX + (p.x - cs.mappingCenterX - v.x) / v.zoom, y: cs.h / 2 + (p.y - cs.h / 2 - v.y) / v.zoom };
}

/** Where a box of the drawing area, given by its top left corner and size, shows on the screen. */
export function boxToView(cs: CanvasSettings, v: View, b: XY & { width: number; height: number }): XY & { width: number; height: number } {
  return { ...toView(cs, v, b), width: b.width * v.zoom, height: b.height * v.zoom };
}

/** `v` within the zoom bounds, moved no further than a canvas `scale` times the drawing area still fills the space between the panels. */
export function clampView(cs: CanvasSettings, v: View, scale = 1): View {
  const zoom = clamp(v.zoom, zoomMin(scale), ZOOM_MAX);
  const maxX = ((scale * zoom - 1) * cs.availableWidth) / 2;
  const maxY = ((scale * zoom - 1) * cs.h) / 2;
  return { zoom, x: clamp(v.x, -maxX, maxX), y: clamp(v.y, -maxY, maxY) };
}

/** Zooms to `zoom` with the point at `at` on the screen staying there, such as the middle of a pinch. */
export function zoomAt(cs: CanvasSettings, v: View, zoom: number, at: XY, scale = 1): View {
  const p = fromView(cs, v, at);
  const next = { zoom: clamp(zoom, zoomMin(scale), ZOOM_MAX), x: 0, y: 0 };
  const shown = toView(cs, next, p);
  return clampView(cs, { zoom: next.zoom, x: at.x - shown.x, y: at.y - shown.y }, scale);
}

/** Outline of a single-headed arrow pointing right from `start`, with its tip at `tip` times `length` (0.7 in the reference version). */
export function rightArrow(start: XY, length: number, headSize: number, lineWidth: number, tip = 0.7): XY[] {
  const halfHead = headSize / 2;
  const halfLine = lineWidth / 2;
  const tipX = start.x + length * tip;
  return [
    { x: tipX, y: start.y },
    { x: tipX - halfHead, y: start.y + halfHead },
    { x: tipX - halfHead, y: start.y + halfLine },
    { x: start.x, y: start.y + halfLine },
    { x: start.x, y: start.y - halfLine },
    { x: tipX - halfHead, y: start.y - halfLine },
    { x: tipX - halfHead, y: start.y - halfHead },
  ];
}

/** Outline of a double-headed arrow from `start` to the right. */
export function leftRightArrow(start: XY, length: number, headSize: number, lineWidth: number): XY[] {
  const halfHead = headSize / 2;
  const halfLine = lineWidth / 2;
  const rightX = start.x + length;
  const leftX = start.x;
  return [
    { x: rightX, y: start.y },
    { x: rightX - halfHead, y: start.y + halfHead },
    { x: rightX - halfHead, y: start.y + halfLine },
    { x: leftX + halfHead, y: start.y + halfLine },
    { x: leftX + halfHead, y: start.y + halfHead },
    { x: leftX, y: start.y },
    { x: leftX + halfHead, y: start.y - halfHead },
    { x: leftX + halfHead, y: start.y - halfLine },
    { x: rightX - halfHead, y: start.y - halfLine },
    { x: rightX - halfHead, y: start.y - halfHead },
  ];
}

export const distance = (a: XY, b: XY) => Math.hypot(b.x - a.x, b.y - a.y);

/** Distance from the centre of a `half.x` by `half.y` box to its edge in direction `dir`. */
const toEdge = (half: XY, dir: XY) => Math.min(dir.x ? half.x / Math.abs(dir.x) : Infinity, dir.y ? half.y / Math.abs(dir.y) : Infinity);

/**
 * Start, length and angle (degrees) of an arrow between two icon centres (`drawConnection`), with `fromHalf` and `toHalf` half the
 * size of their images. The arrow runs between the edges of the images; when they are too close for that, it is `minLength` long and
 * centred in the space between them.
 */
export function connectionGeometry(from: XY, to: XY, fromHalf: XY, toHalf: XY, margin: number, minLength: number) {
  const d = distance(from, to);
  const dir = { x: (to.x - from.x) / d, y: (to.y - from.y) / d };
  const fromEdge = toEdge(fromHalf, dir);
  const gap = d - fromEdge - toEdge(toHalf, dir);
  const fits = gap >= minLength + 2 * margin;
  const offset = fits ? fromEdge + margin : fromEdge + (gap - minLength) / 2;
  return {
    start: { x: from.x + offset * dir.x, y: from.y + offset * dir.y },
    length: fits ? gap - 2 * margin : minLength,
    angle: (180 * Math.atan2(dir.y, dir.x)) / Math.PI,
  };
}

export function rotateAround(p: XY, center: XY, degrees: number): XY {
  const r = (degrees * Math.PI) / 180;
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  return { x: center.x + dx * Math.cos(r) - dy * Math.sin(r), y: center.y + dx * Math.sin(r) + dy * Math.cos(r) };
}

/**
 * A point on the canvas as a fraction of the drawing area between the panels, rounded to 0.001, so it does not depend on the window size.
 * On the larger canvas (#304) a point outside the drawing area is below 0 or above 1.
 */
export function relativeToMappingArea(cs: CanvasSettings, p: XY): XY {
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return { x: round((p.x - cs.leftSideWidth) / cs.availableWidth), y: round(p.y / cs.h) };
}

/**
 * Whether a point is outside the drawing area between the panels (`withinMappingArea` in the reference version), or
 * outside a canvas `scale` times that area, centred on it (#304), where an icon also stays clear of the left edge.
 */
export function outsideMappingArea(cs: CanvasSettings, iconSize: number, p: XY, scale = 1): boolean {
  const offset = iconSize / 2;
  if (scale === 1) return p.x < cs.leftSideWidth || p.x > cs.w - cs.rightSideWidth - offset || p.y < offset || p.y > cs.h - offset;
  const halfW = (scale * cs.availableWidth) / 2;
  const halfH = (scale * cs.h) / 2;
  return Math.abs(p.x - cs.mappingCenterX) > halfW - offset || Math.abs(p.y - cs.h / 2) > halfH - offset;
}

/** `p` moved right just far enough that an icon centred there is clear of the left panel and its border (#265); unchanged when its centre is in the panel. */
export function clearOfLeftPanel(cs: CanvasSettings, iconSize: number, p: XY): XY {
  const minX = cs.leftSideWidth + cs.borderWidth + iconSize / 2;
  return p.x >= cs.leftSideWidth && p.x < minX ? { x: minX, y: p.y } : p;
}

/**
 * Whether an icon dropped or put at `p` goes back in the left panel (#356): its centre is more than a quarter of an
 * icon past the edge, so an icon meant to go close to the panel isn't removed with its arrows by a small overshoot.
 */
export function backInLeftPanel(cs: CanvasSettings, iconSize: number, p: XY): boolean {
  return p.x >= 0 && p.x < cs.leftSideWidth - iconSize / 4 && p.y >= 0 && p.y <= cs.h;
}

/**
 * Where a new concept goes (#25): the place in the drawing area nearest its centre that is at least
 * `minDistance` from every icon in `taken`, or the centre when the area is full.
 */
export function freeSpot(cs: CanvasSettings, iconSize: number, minDistance: number, taken: XY[]): XY {
  const center = { x: cs.mappingCenterX, y: cs.h / 2 };
  const step = minDistance / 2;
  for (let r = 0; r <= Math.max(cs.availableWidth, cs.h); r += step) {
    const n = r === 0 ? 1 : Math.ceil((2 * Math.PI * r) / step);
    for (let k = 0; k < n; k++) {
      const p = { x: center.x + r * Math.cos((2 * Math.PI * k) / n), y: center.y + r * Math.sin((2 * Math.PI * k) / n) };
      const inside = p.x - iconSize / 2 > cs.leftSideWidth && !outsideMappingArea(cs, iconSize, p);
      if (inside && taken.every((t) => distance(p, t) >= minDistance)) return p;
    }
  }
  return center;
}

/** `maxIcons` is the number of icons a bar holds, (yEnd - yStart) / yStepSize. */
export function axisSettings(cs: CanvasSettings, nBars: number, maxIcons: number) {
  const titleSpaceY = cs.buttonSize;
  const maxIconHeight = (cs.h - titleSpaceY) / (maxIcons + 3);
  const maxIconWidth = cs.availableWidth / (nBars + 3);
  const iconSize = Math.min(maxIconHeight, maxIconWidth);
  const h = (maxIcons + 1) * iconSize;
  const w = Math.max((nBars + 1) * iconSize, cs.availableWidth * 0.75);
  const interBarFactor = (w - (nBars + 1) * iconSize) / (nBars * iconSize);
  const center = { x: cs.mappingCenterX, y: titleSpaceY + (cs.h - titleSpaceY) / 2 };
  const zeroPos = { x: center.x - w / 2, y: center.y + h / 2 };
  return {
    w,
    h,
    center,
    zeroPos,
    iconSize,
    iconXCenters: Array.from({ length: nBars }, (_, i) => zeroPos.x + (i + 0.5) * (interBarFactor + 1) * iconSize),
    iconYCenters: Array.from({ length: maxIcons }, (_, i) => zeroPos.y - (i + 0.5) * iconSize),
    titleSpaceY,
    axisWidth: 2,
    axisHeadSize: 12,
    tickWidth: 1,
    tickLength: 6,
  };
}
export type AxisSettings = ReturnType<typeof axisSettings>;

/**
 * Outline of a bar chart axis from the origin, rotated by `degrees`. The tip is at the full `length`: the reference
 * version's tip at 0.7 of it ended the axes before their highest labels (#186).
 */
export function axisOutline(ax: AxisSettings, length: number, degrees: number): XY[] {
  return rightArrow(ax.zeroPos, length, ax.axisHeadSize, ax.axisWidth, 1).map((p) => rotateAround(p, ax.zeroPos, degrees));
}
