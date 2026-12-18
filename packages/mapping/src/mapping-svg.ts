import type { MappingLayout } from "@mtool/schemas";
import {
  ARROW_LABEL_FONT_SIZE,
  arrowButtonShape,
  arrowLabel,
  arrowLabelCenter,
  arrowOutline,
  arrowSettings,
  canvasSettings,
  connectionGeometry,
  factorSettings,
  fixedIconPlace,
  LARGE_CANVAS,
  leftPanelDivider,
  mappingButtonPlaces,
  outsideMappingArea,
  panelRects,
  rightPanelLayout,
  type ArrowFlags,
  type ButtonName,
  type FixedPosition,
  type MappingType,
  type XY,
} from "./geometry.ts";
import { ARROW_COLOR } from "./practice.ts";

// A Mapping screen as an SVG string, drawn with the layout of `MappingCanvas` but without fabric,
// so the server can render it for the screenshots of the study overview.

export type LayoutIcon = MappingLayout["icons"][number];

export interface MappingSvgOptions {
  layout: MappingLayout;
  mappingType: MappingType;
  arrows: ArrowFlags;
  connections: [string, string, number][];
  showPrevious: boolean;
  /** Image of an icon, e.g. a data URL; an icon without one is left out. */
  iconImage: (icon: LayoutIcon) => string | undefined;
  buttonImages: Partial<Record<ButtonName, string>>;
}

// fabric's text box is 1.13 times the font size high, with the baseline at 0.222 of it from the bottom (`_fontSizeMult`, `_fontSizeFraction`).
const BASELINE_BELOW_CENTER = 1.13 * (0.5 - 0.222);

const num = (v: number) => String(Math.round(v * 100) / 100);
const attr = (s: string) => s.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

function image(href: string, center: XY, w: number, h: number) {
  return `<image href="${attr(href)}" x="${num(center.x - w / 2)}" y="${num(center.y - h / 2)}" width="${num(w)}" height="${num(h)}" preserveAspectRatio="xMidYMid meet"/>`;
}

function arrow(start: XY, length: number, headSize: number, lineWidth: number, weight: number, label: string, tip?: number, scale = 1) {
  const points = arrowOutline(start, length, headSize, lineWidth, weight, tip).map((p) => `${num(p.x)},${num(p.y)}`);
  let svg = `<polygon points="${points.join(" ")}" fill="${ARROW_COLOR}"/>`;
  if (label) {
    const at = arrowLabelCenter(start, length, lineWidth, scale);
    const fontSize = ARROW_LABEL_FONT_SIZE * scale;
    const y = at.y + fontSize * BASELINE_BELOW_CENTER;
    svg += `<text x="${num(at.x)}" y="${num(y)}" text-anchor="middle" font-family="Times New Roman, Liberation Serif, serif" font-size="${num(fontSize)}">${label}</text>`;
  }
  return svg;
}

/** `text` in lines of at most about `width` wide; a word longer than a line is split. */
export function wrapText(text: string, width: number, fontSize: number): string[] {
  const max = Math.max(1, Math.floor(width / (0.55 * fontSize)));
  const lines: string[] = [];
  for (const word of text.trim().split(/\s+/)) {
    for (let i = 0; i < word.length; i += max) {
      const part = word.slice(i, i + max);
      const last = lines.at(-1);
      if (i === 0 && last !== undefined && last.length + 1 + part.length <= max) lines[lines.length - 1] = `${last} ${part}`;
      else lines.push(part);
    }
  }
  return lines;
}

/** A concept the participant added (#25): its name in a box, as on the canvas. */
function concept(icon: LayoutIcon) {
  const inner = icon.w * 0.84;
  let size = icon.w * 0.22;
  let lines = wrapText(icon.name, inner, size);
  // Fabric's line height is 1.16 times the font size.
  while (size > icon.w * 0.08 && lines.length * size * 1.16 > inner) {
    size *= 0.9;
    lines = wrapText(icon.name, inner, size);
  }
  const lineHeight = size * 1.16;
  const firstBaseline = icon.y - (lines.length * lineHeight) / 2 + lineHeight / 2 + size * BASELINE_BELOW_CENTER;
  const text = lines.map((line, i) => `<tspan x="${num(icon.x)}" y="${num(firstBaseline + i * lineHeight)}">${attr(line)}</tspan>`).join("");
  return (
    `<rect x="${num(icon.x - icon.w / 2)}" y="${num(icon.y - icon.h / 2)}" width="${num(icon.w)}" height="${num(icon.h)}" rx="${num(icon.w * 0.08)}" fill="#ffffff" stroke="#333333" stroke-width="${num(icon.w * 0.02)}"/>` +
    `<text text-anchor="middle" font-family="Times New Roman, Liberation Serif, serif" font-size="${num(size)}">${text}</text>`
  );
}

export function mappingSvg(o: MappingSvgOptions): string {
  const { width, height, icons } = o.layout;
  const cs = canvasSettings(width, height);
  const as = arrowSettings(cs, o.mappingType, o.arrows);
  const parts: string[] = [`<rect width="${num(width)}" height="${num(height)}" fill="white"/>`];

  for (const p of panelRects(cs)) parts.push(`<rect x="${num(p.left)}" y="0" width="${num(p.width)}" height="${num(height)}" fill="${p.fill}"/>`);
  const panel = rightPanelLayout(cs);
  for (const divider of [panel.divider, panel.handDivider, ...(o.showPrevious ? [leftPanelDivider(cs)] : [])])
    parts.push(`<rect x="${num(divider.left)}" y="${num(divider.top)}" width="${num(divider.width)}" height="1" fill="${divider.color}"/>`);

  as.used.forEach((weight, i) => {
    const pos = as.positions[i]!;
    const { start, length } = arrowButtonShape(as, weight, pos);
    const k = as.buttonScale;
    parts.push(arrow(start, length, as.headSize * k, as.lineWidth[weight]! * k, weight, arrowLabel(weight, as.used), 1, k));
  });

  const placed = (icon: LayoutIcon) => icon.placed ?? (icon.fixed || icon.x > cs.leftSideWidth);
  // An icon placed outside the drawing area on the larger canvas (#304) shows with all of the canvas in view, as at the lowest zoom.
  const zoomedOut = icons.some((icon) => placed(icon) && outsideMappingArea(cs, Math.min(icon.w, icon.h), icon));
  const onCanvas = zoomedOut ? [] : parts;
  for (const icon of icons) {
    const to = placed(icon) ? onCanvas : parts;
    if (icon.custom) {
      to.push(concept(icon));
      continue;
    }
    // An icon whose image is missing shows its name, as on the participant's screen (#36).
    const href = o.iconImage(icon);
    to.push(href ? image(href, icon, icon.w, icon.h) : concept(icon));
  }

  for (const [name, place] of Object.entries(mappingButtonPlaces(cs, o.showPrevious))) {
    const href = o.buttonImages[name as ButtonName];
    if (href && place) parts.push(image(href, place.at, place.size, place.size));
  }

  // Arrows only connect icons on the canvas. An icon in the left panel can share its name with the
  // fixed icon (the default list has "Y"), so the fixed icon comes first, then the placed icons (#184).
  const rank = (icon: LayoutIcon) => {
    if (icon.fixed) return 0;
    return placed(icon) ? 1 : 2;
  };
  const byName = new Map<string, LayoutIcon>();
  for (const icon of [...icons].sort((a, b) => rank(a) - rank(b))) if (!byName.has(icon.name)) byName.set(icon.name, icon);
  for (const [fromName, toName, weight] of o.connections) {
    const from = byName.get(fromName);
    const to = byName.get(toName);
    const lineWidth = as.lineWidth[weight];
    if (!from || !to || from === to || lineWidth === undefined) continue;
    const g = connectionGeometry(from, to, { x: from.w / 2, y: from.h / 2 }, { x: to.w / 2, y: to.h / 2 }, as.margin, as.minLength);
    const drawn = arrow(g.start, g.length, as.headSize, lineWidth, weight, arrowLabel(weight, as.used), 1);
    onCanvas.push(`<g transform="rotate(${num(g.angle)} ${num(g.start.x)} ${num(g.start.y)})">${drawn}</g>`);
  }
  if (zoomedOut) {
    // `toView` at the lowest zoom, as an SVG transform.
    const z = 1 / LARGE_CANVAS;
    parts.push(`<g transform="translate(${num(cs.mappingCenterX * (1 - z))} ${num((cs.h / 2) * (1 - z))}) scale(${z})">${onCanvas.join("")}</g>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="0 0 ${num(width)} ${num(height)}">${parts.join("")}</svg>`;
}

export interface PracticeHelpOptions {
  icons: { name: string; image: string }[];
  /** Image of the fixed icon, "" for none. */
  fixedIcon: string;
  fixedIconName: string;
  /** The chosen position of the fixed icon, absent for none. */
  fixedIconPosition?: FixedPosition;
  /** Where the researcher put the icons, as a fraction of the drawing area. */
  positions: Record<string, XY>;
  solution: [string, string, number][];
  arrows: ArrowFlags;
  /** The window the participant draws in: the arrows get the size they have there next to the icons (#367). */
  window?: { width: number; height: number };
}

/**
 * The window the help image of a Practice task is drawn as: 20% lower than 1280 by 720, so it has less white space (#283).
 * The solution canvas of the Practice task editor has its ratio.
 */
export const PRACTICE_HELP_WINDOW = { width: 1280, height: 576 };

/**
 * The help image of a Practice task the researcher composed (#26): the icons of the solution where the
 * researcher put them and the arrows between them, drawn as on a `PRACTICE_HELP_WINDOW`. It shows only the
 * drawing area between the panels and scales to any size.
 */
export function practiceHelpSvg(o: PracticeHelpOptions): string {
  const cs = canvasSettings(PRACTICE_HELP_WINDOW.width, PRACTICE_HELP_WINDOW.height);
  const fs = factorSettings(cs, "practiceMapping", o.icons.length, false, true);
  const size = fs.iconSize;
  const half = { x: size / 2, y: size / 2 };
  // The icons scale with the width of the window and the arrows with its height, so the arrows of the participant's window are scaled with its icons.
  const win = o.window ?? PRACTICE_HELP_WINDOW;
  const winCs = canvasSettings(win.width, win.height);
  const k = size / factorSettings(winCs, "practiceMapping", o.icons.length, false, true).iconSize;
  const as = arrowSettings(winCs, "practiceMapping", o.arrows, true);
  const images = new Map(o.icons.map((i) => [i.name, i.image]));
  if (o.fixedIcon) images.set(o.fixedIconName, o.fixedIcon);
  const at = (name: string): XY | undefined => {
    // Not from `positions`: a task saved before #347 has a center position there at three quarters of the height.
    if (o.fixedIcon && name === o.fixedIconName && o.fixedIconPosition) return fixedIconPlace(fs, o.fixedIconPosition);
    const p = o.positions[name];
    // A solution drawn on the higher canvas before #283 can have an icon too close to the bottom for this image.
    return p && { x: cs.leftSideWidth + p.x * cs.availableWidth, y: Math.min(Math.max(p.y * cs.h, size / 2), cs.h - size / 2) };
  };

  const parts = [`<rect x="${num(cs.leftSideWidth)}" y="0" width="${num(cs.availableWidth)}" height="${num(cs.h)}" fill="white"/>`];
  // Icons the solution doesn't use are left out, so participants don't think they have to place them.
  for (const name of new Set(o.solution.flatMap(([from, to]) => [from, to]))) {
    const p = at(name);
    const href = images.get(name);
    if (p && href) parts.push(image(href, p, size, size));
  }
  for (const [fromName, toName, weight] of o.solution) {
    const from = at(fromName);
    const to = at(toName);
    const lineWidth = as.lineWidth[weight];
    if (!from || !to || lineWidth === undefined || (from.x === to.x && from.y === to.y)) continue;
    const g = connectionGeometry(from, to, half, half, as.margin * k, as.minLength * k);
    const drawn = arrow(g.start, g.length, as.headSize * k, lineWidth * k, weight, arrowLabel(weight, as.used), 1, k);
    parts.push(`<g transform="rotate(${num(g.angle)} ${num(g.start.x)} ${num(g.start.y)})">${drawn}</g>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${num(cs.leftSideWidth)} 0 ${num(cs.availableWidth)} ${num(cs.h)}">${parts.join("")}</svg>`;
}
