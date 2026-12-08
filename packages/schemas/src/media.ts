import { z } from "zod";

export const mediaType = z.enum(["video", "audio", "image"]);
export type MediaType = z.infer<typeof mediaType>;

export const mediaEntry = z.object({
  id: z.uuid(),
  type: mediaType,
  name: z.string(),
  folderId: z.uuid().nullable(),
  note: z.string(),
  filename: z.string(),
  link: z.string(),
  addedAt: z.iso.datetime(),
});
export type MediaEntry = z.infer<typeof mediaEntry>;

export const mediaFolder = z.object({
  id: z.uuid(),
  name: z.string(),
  parentId: z.uuid().nullable(),
});
export type MediaFolder = z.infer<typeof mediaFolder>;

export const MAX_FILE_SIZE_MB = 100;

// The file chooser of the reference version (`file-field` in media/upload.cljs), plus FLAC as in Surya's code.
export const UPLOAD_ACCEPT = ".mp3,.mp4,.png,.jpg,.jpeg,.flac";

// The formats Surya's code detects (`mime-type-map` in media_types.clj).
export const MEDIA_CONTENT_TYPES: Record<string, MediaType> = {
  "image/png": "image",
  "image/jpeg": "image",
  "image/gif": "image",
  "image/webp": "image",
  "video/mp4": "video",
  "video/webm": "video",
  "video/ogg": "video",
  "video/quicktime": "video",
  "audio/mpeg": "audio",
  "audio/mp4": "audio",
  "audio/wav": "audio",
  "audio/ogg": "audio",
  "audio/flac": "audio",
};

// Browsers don't report a content type for every file (FLAC often has none), so the extension decides.
const EXTENSION_CONTENT_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  mp4: "video/mp4",
  webm: "video/webm",
  ogv: "video/ogg",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
  flac: "audio/flac",
};

// Containers that also hold only audio (or video), so the researcher confirms the type.
const AMBIGUOUS_CONTENT_TYPES = new Set(["video/mp4", "video/webm", "audio/ogg"]);

/** The media type of a file from its extension, or null when unknown. */
export function detectMediaType(filename: string): { type: MediaType; ambiguous: boolean } | null {
  const extension = filename.includes(".") ? filename.toLowerCase().split(".").at(-1)! : "";
  const contentType = EXTENSION_CONTENT_TYPES[extension];
  const type = contentType && MEDIA_CONTENT_TYPES[contentType];
  return contentType && type ? { type, ambiguous: AMBIGUOUS_CONTENT_TYPES.has(contentType) } : null;
}


/** Folder names from the top down to the folder, e.g. "Fish stock / Icons". */
export function folderPath(folders: MediaFolder[], id: string | null): string {
  const names: string[] = [];
  const seen = new Set<string>();
  for (let f = folders.find((x) => x.id === id); f && !seen.has(f.id); f = folders.find((x) => x.id === f!.parentId)) {
    seen.add(f.id);
    names.unshift(f.name);
  }
  return names.join(" / ");
}
