import { canvasSettings, factorSettings, type ArrowFlags } from "@mtool/mapping/geometry";
import { BUTTON_IMAGES, fixedIconName } from "@mtool/mapping/practice";
import { mappingSvg, type LayoutIcon } from "@mtool/mapping/svg";
import type { MappingLayout, MappingResult, ParticipantMapping } from "@mtool/schemas";
import { Resvg, type ResvgRenderOptions } from "@resvg/resvg-js";
import { existsSync } from "node:fs";

export type MappingScreen = "mapping1" | "mapping2";

/** `<session-id>_<screen>.png`, with the characters that file systems do not allow replaced by "_". */
export const screenshotName = (sessionId: string, screen: MappingScreen) => `${sessionId.replace(/[\\/:*?"<>|\p{Cc}]/gu, "_")}_${screen}.png`;

/**
 * Where the icons were for a result without a layout (from the reference version): icons
 * without arrows stay in the left panel, the others are spread on a circle in the drawing area,
 * leaving room towards a fixed icon that is not in the centre.
 */
export function fallbackLayout(mapping: ParticipantMapping, screen: MappingScreen, connections: MappingResult["connections"], width = 1280, height = 720): MappingLayout {
  const cs = canvasSettings(width, height);
  const fs = factorSettings(cs, screen, mapping.icons.length);
  const size = { w: fs.iconSize, h: fs.iconSize };
  const used = new Set(connections.flatMap(([from, to]) => [from, to]));
  const placed = mapping.icons.filter((icon) => used.has(icon.name));
  const fixedAt = fs.fixedFactorPositions[mapping.fixedIconPosition];
  const sideFixed = mapping.fixedIcon !== "" && mapping.fixedIconPosition !== "center";
  const gap = sideFixed ? Math.PI / 2 : 0;
  const towardsFixed = Math.atan2(fixedAt.y - cs.h / 2, fixedAt.x - cs.mappingCenterX);
  const radius = 0.35 * Math.min(cs.availableWidth, cs.h);
  const icons: LayoutIcon[] = mapping.icons.map((icon, i) => {
    const k = placed.indexOf(icon);
    if (k < 0) return { name: icon.name, fixed: false, ...fs.initialFactorPositions[i]!, ...size };
    const angle = towardsFixed + gap / 2 + ((k + 0.5) * (2 * Math.PI - gap)) / placed.length;
    return { name: icon.name, fixed: false, x: cs.mappingCenterX + radius * Math.cos(angle), y: cs.h / 2 + radius * Math.sin(angle), ...size };
  });
  if (mapping.fixedIcon) {
    icons.push({ name: mapping.fixedIconName || fixedIconName(mapping.fixedIcon), fixed: true, ...fixedAt, ...size });
  }
  if (mapping.startIcon) {
    icons.push({ name: mapping.startIconName || fixedIconName(mapping.startIcon), fixed: true, start: true, ...fs.fixedFactorPositions[mapping.startIconPosition ?? "left-center"], ...size });
  }
  if (mapping.centerIcon) {
    icons.push({ name: mapping.centerIconName || fixedIconName(mapping.centerIcon), fixed: true, center: true, ...fs.fixedFactorPositions[mapping.centerIconPosition ?? "center"], ...size });
  }
  return { width, height, icons };
}

export interface ScreenshotInput {
  screen: MappingScreen;
  mapping: ParticipantMapping;
  result: MappingResult;
  arrows: ArrowFlags;
  /** Image by link (as in the study settings), e.g. as a data URL. */
  image: (link: string) => string | undefined;
}

/** Links of the images a screenshot of `mapping` can show. */
export const screenshotImageLinks = (mapping: ParticipantMapping) => [...mapping.icons.map((i) => i.image), mapping.fixedIcon, mapping.startIcon ?? "", mapping.centerIcon ?? "", ...Object.values(BUTTON_IMAGES)].filter(Boolean);

export function screenshotSvg({ screen, mapping, result, arrows, image }: ScreenshotInput): string {
  const iconLinks = new Map(mapping.icons.map((i) => [i.name, i.image]));
  // A fixed icon that was the end icon in the center before #365 is the center icon since, and its saved layout doesn't say so.
  const fixedLinks = new Map<string, string>();
  for (const [name, link] of [
    [mapping.fixedIconName, mapping.fixedIcon],
    [mapping.startIconName, mapping.startIcon ?? ""],
    [mapping.centerIconName, mapping.centerIcon ?? ""],
  ]) {
    if (link) fixedLinks.set(name || fixedIconName(link), link);
  }
  return mappingSvg({
    layout: result.layout ?? fallbackLayout(mapping, screen, result.connections),
    mappingType: screen,
    arrows,
    connections: result.connections,
    showPrevious: true,
    iconImage: (icon) => {
      const link = icon.fixed ? (fixedLinks.get(icon.name) ?? (icon.start ? mapping.startIcon : icon.center ? mapping.centerIcon : mapping.fixedIcon)) : iconLinks.get(icon.name);
      return link ? image(link) : undefined;
    },
    buttonImages: Object.fromEntries(Object.entries(BUTTON_IMAGES).map(([name, link]) => [name, image(link)])),
  });
}

// Loading the system fonts takes about 0.2 s per image, so one serif font is loaded when there is one.
const FONT_FILES = [
  "/System/Library/Fonts/Supplemental/Times New Roman.ttf",
  "/usr/share/fonts/liberation/LiberationSerif-Regular.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf",
  "C:\\Windows\\Fonts\\times.ttf",
];
let fontOptions: ResvgRenderOptions["font"] | undefined;

export function svgToPng(svg: string): Buffer {
  if (!fontOptions) {
    const file = FONT_FILES.find((f) => existsSync(f));
    fontOptions = file ? { loadSystemFonts: false, fontFiles: [file] } : { loadSystemFonts: true };
  }
  return new Resvg(svg, { font: fontOptions }).render().asPng();
}
