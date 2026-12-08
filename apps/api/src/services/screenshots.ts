import { screenshotImageLinks, screenshotName, screenshotSvg, svgToPng } from "@mtool/export";
import type { MappingResult, StudySettings } from "@mtool/schemas";
import { Zip, ZipPassThrough } from "fflate";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { toParticipantStudy, type ImageNames } from "./participant-study.ts";

// The default media of the participant app; the API image has a copy of its images and buttons.
const PARTICIPANT_PUBLIC = fileURLToPath(new URL("../../../participant/public", import.meta.url));

function mimeType(data: Buffer) {
  if (data[0] === 0x89 && data[1] === 0x50) return "image/png";
  if (data[0] === 0xff && data[1] === 0xd8) return "image/jpeg";
  if (data.subarray(0, 3).toString() === "GIF") return "image/gif";
  if (data.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return "image/svg+xml";
}

/** The file of a media link in the study settings, or null for a link outside the media folders. */
export function mediaFile(link: string, mediaDir: string): string | null {
  const [root, rest] = link.startsWith("/participant/")
    ? [PARTICIPANT_PUBLIC, link]
    : link.startsWith("/api/files/")
      ? [path.resolve(mediaDir), link.slice("/api/files".length)]
      : [null, ""];
  if (!root) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(rest);
  } catch {
    return null;
  }
  const file = path.resolve(root, `.${decoded}`);
  return file.startsWith(root + path.sep) ? file : null;
}

async function dataUrls(links: string[], mediaDir: string) {
  const urls = new Map<string, string>();
  await Promise.all(
    [...new Set(links)].map(async (link) => {
      const file = mediaFile(link, mediaDir);
      const data = file && (await readFile(file).catch(() => null));
      if (data) urls.set(link, `data:${mimeType(data)};base64,${data.toString("base64")}`);
    }),
  );
  return urls;
}

export interface ScreenshotSession {
  id: string;
  mapping1Result: MappingResult | null;
  mapping2Result: MappingResult | null;
}

/**
 * A zip with a PNG per session and Mapping screen. Each image is rendered when the client asks for
 * more data, so a large study starts downloading at once and is never held in memory as a whole.
 */
export async function* screenshotsZip(studyId: string, settings: StudySettings, sessions: ScreenshotSession[], mediaDir: string, imageNames: ImageNames) {
  const study = toParticipantStudy(studyId, settings, imageNames);
  const screens = (["mapping1", "mapping2"] as const).flatMap((screen) => (study[screen] ? [{ screen, mapping: study[screen] }] : []));
  const images = await dataUrls(
    screens.flatMap((s) => screenshotImageLinks(s.mapping)),
    mediaDir,
  );
  const arrows = { usePositiveArrows: study.usePositiveArrows, useNegativeArrows: study.useNegativeArrows, useDoubleHeadedArrows: study.useDoubleHeadedArrows, useWeightedArrows: study.useWeightedArrows };

  const chunks: Uint8Array[] = [];
  const zip = new Zip((err, chunk) => {
    if (err) throw err;
    chunks.push(chunk);
  });
  for (const session of sessions) {
    for (const { screen, mapping } of screens) {
      const result = session[`${screen}Result`];
      if (!result) continue;
      const svg = screenshotSvg({ screen, mapping, result, arrows, image: (link) => images.get(link) });
      const file = new ZipPassThrough(screenshotName(session.id, screen));
      zip.add(file);
      file.push(svgToPng(svg), true);
      yield Buffer.concat(chunks.splice(0));
    }
  }
  zip.end();
  yield Buffer.concat(chunks.splice(0));
}
