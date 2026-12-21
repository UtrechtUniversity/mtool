import { z } from "zod";
import { richTextIsEmpty } from "./rich-text.ts";

// Study settings with the structure of the reference version (`:s/study-settings` in
// mtool_web/validation.cljc). Media are referenced by link: an uploaded file, or a
// default file of the participant app under /participant/.

export const mediaRef = z.object({ link: z.string() });
export type MediaRef = z.infer<typeof mediaRef>;

// The seven positions of #36 (`:s/position` in Surya's validation.cljc), and top and bottom in the middle for the center icon (#365).
export const fixedIconPosition = z.enum(["top-left", "top-right", "bottom-left", "bottom-right", "left-center", "right-center", "center", "top-center", "bottom-center"]);
export type FixedIconPosition = z.infer<typeof fixedIconPosition>;

// The fixed icons of a Mapping screen (#365): the start icon at the left, the center icon in the middle and the end icon at the right,
// each at the top, center or bottom.
export type FixedIconSlot = "start" | "center" | "end";
export type FixedIconHeight = "top" | "center" | "bottom";
export const FIXED_ICON_HEIGHTS: readonly FixedIconHeight[] = ["top", "center", "bottom"];

export const fixedIconSlotPosition = (slot: FixedIconSlot, height: FixedIconHeight): FixedIconPosition => {
  const side = { start: "left", center: "center", end: "right" }[slot];
  if (height === "center") return side === "center" ? "center" : (`${side}-center` as FixedIconPosition);
  return `${height}-${side}` as FixedIconPosition;
};

export const fixedIconHeight = (position: FixedIconPosition): FixedIconHeight => (position.startsWith("top") ? "top" : position.startsWith("bottom") ? "bottom" : "center");

// How participants put icons from the left panel onto the Mapping screens (#28, Surya's "Participant Interaction Mode").
export const placeIcons = z.enum(["drag", "click"]);
export type PlaceIcons = z.infer<typeof placeIcons>;

export const mappingIcon = z.object({
  name: z.string(),
  image: mediaRef,
  audio: mediaRef.optional(),
  use: z.boolean(),
  // Shown to participants on hover and keyboard focus; optional because studies saved before it have none.
  label: z.string().trim().max(100).optional(),
});
export type MappingIcon = z.infer<typeof mappingIcon>;

// What an instruction step shows (#31). Optional because studies saved before it have none, which means the video.
export const instructionKind = z.enum(["video", "text", "none"]);
export type InstructionKind = z.infer<typeof instructionKind>;
const instructionFields = {
  instruction: instructionKind.optional(),
  // Rich text HTML, shown when `instruction` is "text".
  instructionText: z.string().optional(),
};

export const faqItem = z.object({ question: z.string().trim(), answer: z.string() });
export type FaqItem = z.infer<typeof faqItem>;

// `name`: the name of an uploaded image when it was chosen, so renaming the media later doesn't change the
// export (#24). Absent for the default images and for studies saved before it.
const fixedIcon = z.object({ image: mediaRef, name: z.string().optional(), position: fixedIconPosition, movable: z.boolean() });

export const mapping = z.object({
  video: mediaRef,
  ...instructionFields,
  audio: mediaRef,
  // The end icon at the right (#365); an empty link means none. With a start icon it is the end point (#36).
  fixedIcon,
  // The start point of the model at the left (#36, Surya's "Start icon"); optional because studies saved before it have none.
  startIcon: fixedIcon.optional(),
  // A fixed icon in the middle that is neither start nor end (#365); optional because studies saved before it have none.
  centerIcon: fixedIcon.optional(),
  // Refuses arrows into the start icon or out of the end icon, and Next until a path leads from start to end (Surya's "Directional validation").
  directionCheck: z.boolean().optional(),
  // Shows the icons in an order of their own to each session (`randomizedIcons?` in Konrad's code); optional because studies saved before it have none.
  randomizedIcons: z.boolean().optional(),
  icons: z.array(mappingIcon),
  // Rich text HTML; optional because studies saved before it have none.
  reminder: z.string().optional(),
  // The text of the task reminder button of #205. No longer used since the button is an icon (#243); accepted so studies that have it still load and save.
  reminderLabel: z.string().trim().max(40).optional(),
  // Questions and answers participants can open on the screen (#29); the answer is rich text HTML. Optional because studies saved before it have none.
  faq: z.array(faqItem).optional(),
});
export type Mapping = z.infer<typeof mapping>;

const arrowSettings = z.object({ positiveArrows: z.boolean(), negativeArrows: z.boolean(), doubleHeadedArrows: z.boolean(), weightedArrows: z.boolean() });
type ArrowSettings = z.infer<typeof arrowSettings>;

// A Practice task the researcher composed (#26). Icons are named after their image, as on the Mapping screens.
export const practiceTask = z.object({
  icons: z.array(z.object({ name: z.string(), image: mediaRef, audio: mediaRef.optional() })),
  // An empty link means no fixed icon. `position`: as on the Mapping screens (#270); absent in tasks saved before it, which keep it at the right, at three quarters of the height (#347).
  fixedIcon: z.object({ name: z.string(), image: mediaRef, position: fixedIconPosition.optional() }),
  // Where the researcher put the icons, as a fraction of the drawing area; only for the help image.
  positions: z.record(z.string(), z.object({ x: z.number(), y: z.number() })),
  // The arrows that pass, as [from, to, weight] by icon name.
  solution: z.array(z.tuple([z.string(), z.string(), z.number().int()])),
  // The arrow buttons of the task (#267), as in the study settings. Absent in tasks saved before it, which offer the study's arrows.
  arrows: arrowSettings.optional(),
});
export type PracticeTask = z.infer<typeof practiceTask>;

/** The position of the fixed icon in a new Practice task, and the one the editor shows for a task saved before #270. */
export const PRACTICE_FIXED_ICON_POSITION: FixedIconPosition = "right-center";

export const newPracticeTask = (): PracticeTask => ({
  icons: [],
  fixedIcon: { name: "", image: { link: "" }, position: PRACTICE_FIXED_ICON_POSITION },
  positions: {},
  solution: [],
  arrows: { positiveArrows: true, negativeArrows: false, doubleHeadedArrows: false, weightedArrows: true },
});

export const practiceTaskName = z.string().trim().min(1);
export const practiceTaskBody = z.object({ name: practiceTaskName, task: practiceTask });

// A saved Practice task (#66), which studies refer to by ID. `studies` are the researcher's studies that use it.
export const practiceTaskEntry = z.object({
  id: z.uuid(),
  name: z.string(),
  createdAt: z.iso.datetime(),
  task: practiceTask,
  studies: z.array(z.object({ id: z.uuid(), topic: z.string(), sessions: z.number().int() })),
});
export type PracticeTaskEntry = z.infer<typeof practiceTaskEntry>;

// A saved Practice task without arrow settings of its own is checked against every arrow, and a study that uses it against the study's.
export const ALL_ARROWS: ArrowSettings = { positiveArrows: true, negativeArrows: true, doubleHeadedArrows: true, weightedArrows: true };

/** Whether the study's Mapping screens offer an arrow of `weight` (as `usedArrows` in @mtool/mapping, which this package can't import). */
export function arrowOffered(s: ArrowSettings, weight: number): boolean {
  if (Math.abs(weight) > 3 || (Math.abs(weight) > 1 && !s.weightedArrows)) return false;
  if (weight > 0) return s.positiveArrows || !s.negativeArrows;
  if (weight < 0) return s.negativeArrows;
  return s.doubleHeadedArrows;
}

/** The arrows of the Practice task the participant gets: its own, or else those of the study. */
export const practiceArrows = (s: ArrowSettings, t: PracticeTask): ArrowSettings => t.arrows ?? s;

/** The arrows a task saved before #267 is shown with in the editor: the kinds its solution uses. */
export function arrowsOfSolution(t: PracticeTask): ArrowSettings {
  const weights = t.solution.map(([, , w]) => w);
  return {
    positiveArrows: true,
    negativeArrows: weights.some((w) => w < 0),
    doubleHeadedArrows: weights.includes(0),
    weightedArrows: weights.length === 0 || weights.some((w) => Math.abs(w) > 1),
  };
}

/** The first problem of an own Practice task that would keep participants from passing it, or null. `s`: the study's arrows. */
export function practiceTaskError(s: ArrowSettings, t: PracticeTask): string | null {
  if (t.icons.length === 0) return "Please add at least one icon to the practice task.";
  const names = [...t.icons.map((i) => i.name), ...(t.fixedIcon.image.link ? [t.fixedIcon.name] : [])];
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice !== undefined) return `The practice task has more than one icon named "${twice}". Please choose a different image for each icon.`;
  if (t.solution.length === 0) return "Please draw the solution of the practice task.";
  if (t.solution.some(([from, to]) => !names.includes(from) || !names.includes(to)))
    return "The practice task solution uses an icon that is no longer in the task. Please draw the solution again.";
  // The canvas keeps one arrow per direction between two icons, and one double-headed arrow between them, so a solution with more can't be drawn.
  const directed = t.solution.map(([from, to]) => `${from}\u0000${to}`);
  const doubles = t.solution.filter(([, , w]) => w === 0).map(([from, to]) => [from, to].sort().join("\u0000"));
  if (t.solution.some(([from, to]) => from === to) || new Set(directed).size < directed.length || new Set(doubles).size < doubles.length)
    return "The practice task solution can't be drawn by participants. Please draw the solution again.";
  if (t.solution.some(([, , w]) => !arrowOffered(practiceArrows(s, t), w)))
    return t.arrows
      ? "The practice task solution uses an arrow that the practice task's arrow settings don't offer. Please change the arrows or draw the solution again."
      : "The practice task solution uses an arrow that the study's arrow settings don't offer. Please draw the solution again.";
  return null;
}

export const barChart = z.object({
  image: mediaRef,
  audio: mediaRef,
  video: mediaRef,
  title: z.string().min(1),
  xTitle: z.string().min(1),
  xStart: z.int(),
  xEnd: z.int(),
  xStepSize: z.int().min(0),
  yTitle: z.string().min(1),
  yStart: z.int(),
  yEnd: z.int(),
  yStepSize: z.int().min(0),
});
export type BarChart = z.infer<typeof barChart>;

/**
 * The checks of the reference version (`check-study` in study_validation.cljs), in its order, or null. The messages for an
 * increment that doesn't divide the range are new (#187); the others are the reference version's.
 */
export function barChartError(b: Pick<BarChart, "xStart" | "xEnd" | "xStepSize" | "yStart" | "yEnd" | "yStepSize">): string | null {
  return (
    barChartZeroIncrementError("X", b.xStepSize) ??
    barChartZeroIncrementError("Y", b.yStepSize) ??
    barChartRangeError("X", b.xStart, b.xEnd) ??
    barChartRangeError("Y", b.yStart, b.yEnd) ??
    barChartIncrementError("X", b.xStart, b.xEnd, b.xStepSize) ??
    barChartIncrementError("Y", b.yStart, b.yEnd, b.yStepSize)
  );
}

/**
 * The checks a stored study has always passed, or null. `barChartError` is checked when saving rather than in `studySettings`,
 * so studies saved before its newer checks (#187) keep loading and keep working for participants.
 */
export function storedBarChartError(b: Pick<BarChart, "xStart" | "xEnd" | "xStepSize" | "yStart" | "yEnd" | "yStepSize">): string | null {
  return (
    barChartZeroIncrementError("X", b.xStepSize) ??
    barChartZeroIncrementError("Y", b.yStepSize) ??
    (b.xEnd < b.xStart ? barChartRangeError("X", b.xStart, b.xEnd) : null) ??
    (b.yEnd < b.yStart ? barChartRangeError("Y", b.yStart, b.yEnd) : null)
  );
}

/** The message for an axis increment of zero, or null. */
export function barChartZeroIncrementError(axis: "X" | "Y", stepSize: number): string | null {
  return stepSize === 0 ? `Bar chart ${axis}-axis increment has to be larger than zero.` : null;
}

/** The message for an axis start after its end, or null. */
export function barChartRangeError(axis: "X" | "Y", start: number, end: number): string | null {
  return end <= start ? `Bar chart ${axis}-axis start has to be smaller than ${axis}-axis end.` : null;
}

/** The message for an axis increment that doesn't divide the range of the axis, or null. */
export function barChartIncrementError(axis: "X" | "Y", start: number, end: number, stepSize: number): string | null {
  if (stepSize <= 0 || end < start || (end - start) % stepSize === 0) return null;
  return `The ${axis}-axis increment must divide the range from ${axis}-axis start to ${axis}-axis end (${start} to ${end}) evenly.`;
}

// The hover labels of the icons at the top of the right panel (#244) and of its arrow buttons, with their default texts. The
// researcher can replace them, for a study in another language (#300). Which arrow label a button gets: `arrowLabelKey` in @mtool/mapping.
export const BUTTON_LABELS = {
  replay: "Replay audio instructions",
  reminder: "View written instructions",
  question: "Play audio for an icon",
  faq: "FAQ",
  sound: "Sound on/off",
  bin: "Delete",
  arrow: "Arrow",
  strongInfluence: "Strong influence",
  mediumInfluence: "Medium influence",
  weakInfluence: "Weak influence",
  positiveArrow: "Positive arrow",
  positiveArrow3: "Positive arrow, strength 3",
  positiveArrow2: "Positive arrow, strength 2",
  positiveArrow1: "Positive arrow, strength 1",
  negativeArrow: "Negative arrow",
  negativeArrow3: "Negative arrow, strength 3",
  negativeArrow2: "Negative arrow, strength 2",
  negativeArrow1: "Negative arrow, strength 1",
  doubleHeadedArrow: "Double-headed arrow",
} as const;
export type ButtonLabelKey = keyof typeof BUTTON_LABELS;
export type ButtonLabelTexts = Record<ButtonLabelKey, string>;
export const BUTTON_LABEL_KEYS = Object.keys(BUTTON_LABELS) as ButtonLabelKey[];
export const buttonLabelKey = z.enum(BUTTON_LABEL_KEYS as [ButtonLabelKey, ...ButtonLabelKey[]]);

/** The researcher's hover labels, with the default text for each one left empty. */
export const buttonLabelsWithDefaults = (labels: Partial<Record<ButtonLabelKey, string>> | undefined): ButtonLabelTexts =>
  Object.fromEntries(BUTTON_LABEL_KEYS.map((k) => [k, labels?.[k]?.trim() || BUTTON_LABELS[k]])) as ButtonLabelTexts;

export const studySettings = z
  .object({
    topic: z.string().trim().min(1),
    description: z.string(),
    consentText: z.string(),
    consentLink: z.string(),
    // The audio of the consent page (#366); optional because it has no default and studies saved before it have none.
    consentAudio: mediaRef.optional(),
    survey: z.string(),
    mapping1: mapping.nullable(),
    mapping2: mapping.nullable(),
    barChart: barChart.nullable(),
    positiveArrows: z.boolean(),
    negativeArrows: z.boolean(),
    doubleHeadedArrows: z.boolean(),
    // Off: participants draw arrows without a strength, saved as weight 1 (or -1, or 0 when double-headed).
    weightedArrows: z.boolean(),
    // Participants can add and name their own concepts on the Mapping screens; optional because studies saved before it have none.
    customIcons: z.boolean().optional(),
    // Optional because studies saved before it have none, which means "drag".
    placeIcons: placeIcons.optional(),
    // Off: the mouse wheel does not zoom the Mapping screens (#242); optional because studies saved before it have none, which means on.
    wheelZoom: z.boolean().optional(),
    // Off: the welcome, screen and thank-you audio wait until the participant turns the sound on (#30); optional because studies saved before it have none, which means off.
    instructionAudio: z.boolean().optional(),
    // The messages of the direction check (#36); optional because studies saved before it have none, which means the defaults.
    directionErrorMessage: z.string().trim().optional(),
    pathErrorMessage: z.string().trim().optional(),
    // Hover labels of the right panel (#300); a label left out or empty has its default text. Optional because studies saved before it have none.
    buttonLabels: z.partialRecord(buttonLabelKey, z.string().trim().max(100)).optional(),
    introduction: z.object({ video: mediaRef, ...instructionFields, audio: mediaRef, message: z.string().trim() }),
    // On a wrong practice answer: play the fail audio, or pop up the warning text.
    practice: z.object({
      audio: mediaRef,
      failAudio: mediaRef,
      failFeedback: z.enum(["audio", "text"]),
      failText: z.string().trim(),
      activated: z.boolean(),
      // Optional because studies saved before #26 have none.
      helpText: z.string().trim().optional(),
      // A saved Practice task of the researcher (#66); absent: the default Practice task.
      taskId: z.uuid().optional(),
    }),
    thankYou: z.object({ audio: mediaRef, message: z.string().trim() }),
  })
  .superRefine((s, ctx) => {
    if (!s.mapping1 && !s.mapping2 && !s.barChart) {
      ctx.addIssue({ code: "custom", path: ["mapping1"], message: "At least one screen is required." });
    }
    // Only checked when the Practice task runs, so a hidden empty field never blocks saving.
    if ((s.mapping1 || s.mapping2) && s.practice.activated && s.practice.failFeedback === "text" && !s.practice.failText) {
      ctx.addIssue({ code: "custom", path: ["practice", "failText"], message: "Practice warning text is required." });
    }
    // The introduction comes before the Practice task, so it is only shown when that runs.
    const instructions = [
      [(s.mapping1 || s.mapping2) && s.practice.activated ? s.introduction : null, ["introduction", "instructionText"]],
      [s.mapping1, ["mapping1", "instructionText"]],
      [s.mapping2, ["mapping2", "instructionText"]],
    ] as const;
    for (const [step, path] of instructions) {
      if (step?.instruction === "text" && !step.instructionText?.trim()) ctx.addIssue({ code: "custom", path: [...path], message: "Instruction text is required." });
    }
    for (const key of ["mapping1", "mapping2"] as const) {
      const m = s[key];
      if (m?.faq?.some((f) => !f.question || richTextIsEmpty(f.answer))) {
        ctx.addIssue({ code: "custom", path: [key, "faq"], message: `Every FAQ of Mapping Screen ${key === "mapping1" ? 1 : 2} needs a question and an answer.` });
      }
      // The image gives the icon its name, so two fixed icons would share one name in the saved arrows.
      const same = m && sameFixedImage(m);
      if (same) ctx.addIssue({ code: "custom", path: [key, same, "image"], message: SAME_FIXED_IMAGE_MESSAGE });
      // Study creation offers each fixed icon its own column, but a study saved through the API could still stack two.
      const stacked = m && samePositionFixedIcon(m);
      if (stacked) ctx.addIssue({ code: "custom", path: [key, stacked, "position"], message: SAME_FIXED_POSITION_MESSAGE });
    }
    const error = s.barChart && storedBarChartError(s.barChart);
    if (error) ctx.addIssue({ code: "custom", path: ["barChart"], message: error });
  });
export type StudySettings = z.infer<typeof studySettings>;

export const SAME_FIXED_IMAGE_MESSAGE = "Two fixed icons can't have the same image.";

/** The start or center icon that has the image of the end icon, or the center icon that has the image of the start icon, or undefined. */
export function sameFixedImage(m: Pick<Mapping, "fixedIcon" | "startIcon" | "centerIcon">): "startIcon" | "centerIcon" | undefined {
  const end = m.fixedIcon.image.link;
  const start = m.startIcon?.image.link;
  const center = m.centerIcon?.image.link;
  if (start && start === end) return "startIcon";
  if (center && (center === end || center === start)) return "centerIcon";
  return undefined;
}

export const SAME_FIXED_POSITION_MESSAGE = "Two fixed icons can't have the same position.";

/** The start or center icon with an image at the position of another fixed icon with an image, or undefined. */
export function samePositionFixedIcon(m: Pick<Mapping, "fixedIcon" | "startIcon" | "centerIcon">): "startIcon" | "centerIcon" | undefined {
  const set = (i: Mapping["startIcon"]) => (i?.image.link ? i.position : undefined);
  const end = set(m.fixedIcon);
  const start = set(m.startIcon);
  const center = set(m.centerIcon);
  if (start && start === end) return "startIcon";
  if (center && (center === end || center === start)) return "centerIcon";
  return undefined;
}

/** The name of a fixed icon that is set: the name of its uploaded image, or the letter of a default image (#111). */
export const endIconName = (end: Mapping["fixedIcon"] | undefined) =>
  end?.image.link ? (end.name ?? /^\/participant\/images\/(\w+)\.png$/.exec(end.image.link)?.[1]) : undefined;

/** The start or center icon with the name of another fixed icon but not its image, which `sameFixedImage` refuses, or undefined. */
export function sameFixedName(m: Pick<Mapping, "fixedIcon" | "startIcon" | "centerIcon">): "startIcon" | "centerIcon" | undefined {
  if (sameFixedImage(m)) return undefined;
  const end = endIconName(m.fixedIcon);
  const start = endIconName(m.startIcon);
  const center = endIconName(m.centerIcon);
  if (start && start === end) return "startIcon";
  if (center && (center === end || center === start)) return "centerIcon";
  return undefined;
}

/** The icon ticked "Use" that has the image (#272) or the name (#111) of the fixed icon `end`, or undefined. */
export const iconWithImage = (m: Mapping, end: Mapping["fixedIcon"] | undefined) =>
  end?.image.link ? m.icons.find((i) => i.use && (i.image.link === end.image.link || i.name === endIconName(end))) : undefined;

export const sameIconMessage = (n: 1 | 2, name: string) => `Mapping Screen ${n} has more than one icon named "${name}". Please choose a different image for each icon.`;

export const noImageMessage = (n: 1 | 2, icon: number) => `Icon ${icon} of Mapping Screen ${n} has no image. Please choose an image or delete the icon.`;

/**
 * The first Mapping screen with an icon without an image or two icons of the same name (#111), fixed icons included, or whose fixed
 * icon is also one of its icons (#272), as a message, or null. Results and canvas positions are matched to icons by name. Icons not ticked "Use" count for the name too, so ticking
 * one later can't make a duplicate. Checked when saving rather than in `studySettings`, so studies saved with such icons keep loading and
 * keep working for participants.
 */
export function mappingIconError(s: Pick<StudySettings, "mapping1" | "mapping2">): string | null {
  for (const [m, n] of [[s.mapping1, 1], [s.mapping2, 2]] as const) {
    const empty = m?.icons.findIndex((i) => !i.image.link) ?? -1;
    if (empty >= 0) return noImageMessage(n, empty + 1);
    const names = m?.icons.map((i) => i.name) ?? [];
    const twice = names.find((name, i) => names.indexOf(name) !== i);
    if (twice !== undefined) return sameIconMessage(n, twice);
    const icon = m && (iconWithImage(m, m.fixedIcon) ?? iconWithImage(m, m.startIcon) ?? iconWithImage(m, m.centerIcon));
    if (icon) return sameIconMessage(n, icon.name);
    const fixed = m && sameFixedName(m);
    if (fixed) return sameIconMessage(n, endIconName(m[fixed])!);
  }
  return null;
}

export const study = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  // The last save of the study itself; participant sessions don't change it.
  updatedAt: z.iso.datetime(),
  link: z.string(),
  settings: studySettings,
  // In the study list only: participant sessions, those that never reached the thank-you page, and
  // when the last one was submitted (null when none was).
  sessions: z.object({ total: z.number().int(), incomplete: z.number().int(), lastFinishedAt: z.iso.datetime().nullable() }).optional(),
});
export type Study = z.infer<typeof study>;

// Default media of the reference version (`study_model.cljs`), served by the participant app.
export const DEFAULT_MEDIA = {
  mappingAudio: "/participant/audio/mapping.m4a",
  mappingVideo: "/participant/video/Instructions.mp4",
  fixedIconImage: "/participant/images/Y.png",
  startIconImage: "/participant/images/X.png",
  connectionFailAudio: "/participant/audio/connection_fail.mp3",
  pathFailAudio: "/participant/audio/mapping_validation.mp3",
  iconImage: "/participant/images/A.png",
  iconAudio: "/participant/audio/A.m4a",
  barChartAudio: "/participant/audio/Audio for bar chart page.m4a",
  barChartVideo: "/participant/video/Bar chart tutorial video.mp4",
  barChartImage: "/participant/images/barchart_icon.png",
  introductionVideo: "/participant/video/MM Practice task video.mp4",
  introductionAudio: "/participant/audio/Welcome audio.m4a",
  practiceAudio: "/participant/audio/practice.m4a",
  practiceFailAudio: "/participant/audio/practice_fail.m4a",
  thankYouAudio: "/participant/audio/thank_you.m4a",
} as const;

// Default texts of the direction check (#36).
export const DEFAULT_DIRECTION_ERROR_MESSAGE = "Arrows can't point to the start icon or away from the end icon.";
export const DEFAULT_PATH_ERROR_MESSAGE = "Please connect the start icon to the end icon in your model before you continue.";
// Shown on a wrong practice answer with fail audio after the participant turned the sound off, when the researcher left the warning text empty (#295).
export const DEFAULT_PRACTICE_FAIL_TEXT = "That is not the right answer yet. Please try again.";

// Filled in for a new study, so the researcher can change or empty it; studies saved without it stay without (#455).
export const DEFAULT_PRACTICE_HELP_TEXT = "Please recreate the model you see at the top of your screen";

export const DEFAULT_ICON_NAMES = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "Y"] as const;

export const defaultMappingIcons = (): MappingIcon[] =>
  DEFAULT_ICON_NAMES.map((name) => ({
    name,
    image: { link: `/participant/images/${name}.png` },
    audio: { link: `/participant/audio/${name}.m4a` },
    use: true,
  }));

/**
 * The icon "Add icon" adds to a Mapping screen (#111): the first default icon whose name is not yet on the screen nor the name of the
 * fixed icons, with its own image and audio. When every default is taken, an icon without an image, which can't be saved until
 * the researcher picks one, so it never shows participants a second icon that looks like another.
 */
export const newIcon = (m: Pick<Mapping, "icons" | "fixedIcon" | "startIcon" | "centerIcon">): MappingIcon => {
  const names = new Set([...m.icons.map((i) => i.name), endIconName(m.fixedIcon), endIconName(m.startIcon), endIconName(m.centerIcon)]);
  return defaultMappingIcons().find((d) => !names.has(d.name)) ?? { name: "", image: { link: "" }, use: true };
};

export const newMapping = (): Mapping => ({
  audio: { link: DEFAULT_MEDIA.mappingAudio },
  video: { link: DEFAULT_MEDIA.mappingVideo },
  fixedIcon: { image: { link: DEFAULT_MEDIA.fixedIconImage }, position: "right-center", movable: false },
  startIcon: { image: { link: "" }, position: "left-center", movable: false },
  centerIcon: { image: { link: "" }, position: "center", movable: false },
  directionCheck: false,
  randomizedIcons: false,
  // Y is the default fixed icon, so it is left out of the icons (#272).
  icons: defaultMappingIcons().filter((i) => i.image.link !== DEFAULT_MEDIA.fixedIconImage),
});

export type BarChartDraft = Omit<BarChart, "xStart" | "xEnd" | "xStepSize" | "yStart" | "yEnd" | "yStepSize"> & {
  xStart: number | null;
  xEnd: number | null;
  xStepSize: number | null;
  yStart: number | null;
  yEnd: number | null;
  yStepSize: number | null;
};

export const newBarChart = (): BarChartDraft => ({
  audio: { link: DEFAULT_MEDIA.barChartAudio },
  video: { link: DEFAULT_MEDIA.barChartVideo },
  image: { link: DEFAULT_MEDIA.barChartImage },
  title: "",
  xTitle: "",
  xStart: null,
  xEnd: null,
  xStepSize: null,
  yTitle: "",
  yStart: null,
  yEnd: null,
  yStepSize: null,
});

/** Settings as edited in Study creation, before validation. */
export type StudyDraft = Omit<StudySettings, "barChart"> & { barChart: BarChartDraft | null };

// Most studies use only Mapping screen 1, so a new study starts with Mapping screen 2 and the bar chart off (#402).
export const newStudy = (): StudyDraft => ({
  topic: "",
  description: "",
  consentText: "",
  consentLink: "",
  survey: "",
  mapping1: newMapping(),
  mapping2: null,
  barChart: null,
  positiveArrows: false,
  negativeArrows: false,
  doubleHeadedArrows: false,
  weightedArrows: true,
  customIcons: false,
  placeIcons: "drag",
  wheelZoom: true,
  instructionAudio: true,
  // Empty, so Study creation shows the default texts in grey and participants get them (#404).
  directionErrorMessage: "",
  pathErrorMessage: "",
  introduction: { video: { link: DEFAULT_MEDIA.introductionVideo }, audio: { link: DEFAULT_MEDIA.introductionAudio }, message: "" },
  practice: { audio: { link: DEFAULT_MEDIA.practiceAudio }, failAudio: { link: DEFAULT_MEDIA.practiceFailAudio }, failFeedback: "audio", failText: "", activated: true, helpText: DEFAULT_PRACTICE_HELP_TEXT },
  thankYou: { audio: { link: DEFAULT_MEDIA.thankYouAudio }, message: "" },
});
