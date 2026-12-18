import { z } from "zod";
import { buttonLabelKey, fixedIconPosition, instructionKind, placeIcons } from "./study.ts";

// What the participant app gets of a study (`adjust-settings` in mtool_web/participant.clj
// plus the texts that participant.html rendered on the server).

// `label`: "" when the icon has none; optional because studies stored offline before it have none.
export const participantIcon = z.object({ name: z.string(), image: z.string(), audio: z.string(), label: z.string().optional() });
export type ParticipantIcon = z.infer<typeof participantIcon>;

// Optional because studies stored offline before #31 have none, which means the video.
const participantInstruction = { instruction: instructionKind.optional(), instructionText: z.string().optional() };

export const participantMapping = z.object({
  audio: z.string(),
  video: z.string(),
  ...participantInstruction,
  icons: z.array(participantIcon),
  // "" when the screen has no fixed icon.
  fixedIcon: z.string(),
  // The name of the fixed icon in the results: the media name given at upload (`:media/name` in
  // participant.clj); "" for a default image, which is named after its file.
  fixedIconName: z.string(),
  fixedIconPosition: fixedIconPosition,
  // "" when the screen has no task reminder.
  reminder: z.string(),
  // Optional because studies stored offline before #29 have none.
  faq: z.array(z.object({ question: z.string(), answer: z.string() })).optional(),
  fixedIconMovable: z.boolean(),
  // The start icon (#36): "" for none. Optional because studies stored offline before it have none.
  startIcon: z.string().optional(),
  startIconName: z.string().optional(),
  startIconPosition: fixedIconPosition.optional(),
  startIconMovable: z.boolean().optional(),
  // The center icon (#365): "" for none. Optional because studies stored offline before it have none.
  centerIcon: z.string().optional(),
  centerIconName: z.string().optional(),
  centerIconPosition: fixedIconPosition.optional(),
  centerIconMovable: z.boolean().optional(),
  directionCheck: z.boolean().optional(),
  // Optional because studies stored offline before it have none.
  randomizedIcons: z.boolean().optional(),
});
export type ParticipantMapping = z.infer<typeof participantMapping>;

export const participantBarChart = z.object({
  title: z.string(),
  xTitle: z.string(),
  xStart: z.number(),
  xEnd: z.number(),
  xStepSize: z.number(),
  yTitle: z.string(),
  yStart: z.number(),
  yEnd: z.number(),
  yStepSize: z.number(),
  image: z.string(),
  audio: z.string(),
  video: z.string(),
});
export type ParticipantBarChart = z.infer<typeof participantBarChart>;

export const CUSTOM_ICON_MAX_LENGTH = 50;

/** Why a participant's new concept can't be added, or null. Names are compared without case, since "School" and "school" would read as one concept in the export. */
export function customIconNameError(name: string, existing: string[]): string | null {
  const n = name.trim();
  if (!n) return "Please enter a name.";
  if (n.length > CUSTOM_ICON_MAX_LENGTH) return `Please use at most ${CUSTOM_ICON_MAX_LENGTH} characters.`;
  if (existing.some((e) => e.trim().toLowerCase() === n.toLowerCase())) return "This name is already used. Please choose another name.";
  return null;
}

export const participantPracticeTask = z.object({
  icons: z.array(participantIcon),
  // "" when the task has no fixed icon.
  fixedIcon: z.string(),
  fixedIconName: z.string(),
  // Absent: at the right, at three quarters of the height (#347), for tasks saved before #270 and studies stored offline before it.
  fixedIconPosition: fixedIconPosition.optional(),
  positions: z.record(z.string(), z.object({ x: z.number(), y: z.number() })),
  solution: z.array(z.tuple([z.string(), z.string(), z.number().int()])),
  // The arrow buttons of the task (#267); absent: the study's. Optional also because studies stored offline before it have none.
  arrows: z
    .object({ usePositiveArrows: z.boolean(), useNegativeArrows: z.boolean(), useDoubleHeadedArrows: z.boolean(), useWeightedArrows: z.boolean() })
    .optional(),
});
export type ParticipantPracticeTask = z.infer<typeof participantPracticeTask>;

export const participantStudy = z.object({
  id: z.uuid(),
  title: z.string(),
  welcome: z.string(),
  thanks: z.string(),
  survey: z.string(),
  consentText: z.string(),
  consentLink: z.string(),
  useConsent: z.boolean(),
  usePositiveArrows: z.boolean(),
  useNegativeArrows: z.boolean(),
  useDoubleHeadedArrows: z.boolean(),
  useWeightedArrows: z.boolean(),
  // Optional because studies stored offline before it have none.
  customIcons: z.boolean().optional(),
  // Optional because studies stored offline before #242 have none, which means on.
  wheelZoom: z.boolean().optional(),
  // Optional because studies stored offline before #28 have none, which means "drag".
  placeIcons: placeIcons.optional(),
  // The messages of the direction check (#36); optional because studies stored offline before it have none.
  directionErrorMessage: z.string().optional(),
  pathErrorMessage: z.string().optional(),
  // The hover labels of the right panel (#300); optional because studies stored offline before it have none, which means the defaults.
  buttonLabels: z.partialRecord(buttonLabelKey, z.string()).optional(),
  mapping1: participantMapping.nullable(),
  mapping2: participantMapping.nullable(),
  barChart: participantBarChart.nullable(),
  practice: z.object({
    audio: z.string(),
    failAudio: z.string(),
    failFeedback: z.enum(["audio", "text"]),
    failText: z.string(),
    activated: z.boolean(),
    // "" without a help text. Optional, as is `task`, because studies stored offline before #26 have neither.
    helpText: z.string().optional(),
    // null: the default Practice task.
    task: participantPracticeTask.nullable().optional(),
  }),
  introductionVideo: z.string(),
  introduction: z.object(participantInstruction).optional(),
  // Optional because studies stored offline before #30 have none, which means off.
  instructionAudio: z.boolean().optional(),
  welcomeAudio: z.string(),
  // Absent without consent audio, and in studies stored offline before #366.
  consentAudio: z.string().optional(),
  thankYouAudio: z.string(),
});
export type ParticipantStudy = z.infer<typeof participantStudy>;

// Results per screen. The reference version uploaded them as CSV strings; here they are
// structured, so icon names with hyphens, commas or quotes survive.
export const connection = z.tuple([z.string(), z.string(), z.number().int()]);
// Centre and size of each icon in CSS pixels on a canvas of `width` by `height`, so the screen
// can be drawn again for the screenshots. Results of the reference version have none. `placed`: on
// the canvas rather than in the left panel; absent before the larger canvas (#304), when an icon
// right of the left panel was on the canvas.
export const mappingLayout = z.object({
  width: z.number().positive(),
  height: z.number().positive(),
  icons: z.array(z.object({ name: z.string(), fixed: z.boolean(), start: z.boolean().optional(), center: z.boolean().optional(), custom: z.boolean().optional(), placed: z.boolean().optional(), x: z.number(), y: z.number(), w: z.number().positive(), h: z.number().positive() })).max(1000),
});
export type MappingLayout = z.infer<typeof mappingLayout>;
export const mappingResult = z.object({
  start: z.string(),
  duration: z.number(),
  /** Set by the autosave, so the server keeps the newest upload when two arrive out of order. */
  version: z.number().optional(),
  connections: z.array(connection),
  layout: mappingLayout.optional(),
  // Where the fixed icon ended up, as a fraction of the drawing area between the panels; absent without a fixed icon.
  fixedIcon: z.object({ x: z.number(), y: z.number() }).optional(),
  // Names of the concepts the participant added (#25).
  customIcons: z.array(z.string()).max(1000).optional(),
});
export type MappingResult = z.infer<typeof mappingResult>;

export const barChartResult = z.object({
  start: z.string(),
  duration: z.number(),
  version: z.number().optional(),
  bars: z.array(z.tuple([z.number(), z.number()])),
});
export type BarChartResult = z.infer<typeof barChartResult>;

export const sessionData = z.object({
  id: z.string().min(1).max(100),
  startedAt: z.iso.datetime().optional(),
  duration: z.number().optional(),
  // When the participant confirmed "Submit" on the last screen; the session can't be changed after it.
  finishedAt: z.iso.datetime().optional(),
  mapping1Result: mappingResult.optional(),
  mapping2Result: mappingResult.optional(),
  barChartResult: barChartResult.optional(),
});
export type SessionData = z.infer<typeof sessionData>;

export const sessionUpload = z.object({ studyId: z.uuid(), session: sessionData });
export type SessionUpload = z.infer<typeof sessionUpload>;
