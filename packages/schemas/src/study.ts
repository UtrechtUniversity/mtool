import { z } from "zod";
import { richTextIsEmpty } from "./rich-text.ts";

// Study settings with the structure of the reference version (`:s/study-settings` in
// mtool_web/validation.cljc). Media are referenced by link: an uploaded file, or a
// default file of the participant app under /participant/.

export const mediaRef = z.object({ link: z.string() });
export type MediaRef = z.infer<typeof mediaRef>;

// The seven positions of #36 (`:s/position` in Surya's validation.cljc).
export const fixedIconPosition = z.enum(["top-left", "top-right", "bottom-left", "bottom-right", "left-center", "right-center", "center"]);
export type FixedIconPosition = z.infer<typeof fixedIconPosition>;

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
  // An empty link means no fixed icon. With a start icon it is the end point (#36).
  fixedIcon,
  // The start point of the model (#36, Surya's "Start icon"); optional because studies saved before it have none.
  startIcon: fixedIcon.optional(),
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

// A Practice task the researcher composed (#26). Icons are named after their image, as on the Mapping screens.
export const practiceTask = z.object({
  icons: z.array(z.object({ name: z.string(), image: mediaRef, audio: mediaRef.optional() })),
  // An empty link means no fixed icon.
  fixedIcon: z.object({ name: z.string(), image: mediaRef }),
  // Where the researcher put the icons, as a fraction of the drawing area; only for the help image.
  positions: z.record(z.string(), z.object({ x: z.number(), y: z.number() })),
  // The arrows that pass, as [from, to, weight] by icon name.
  solution: z.array(z.tuple([z.string(), z.string(), z.number().int()])),
});
export type PracticeTask = z.infer<typeof practiceTask>;

export const newPracticeTask = (): PracticeTask => ({ icons: [], fixedIcon: { name: "", image: { link: "" } }, positions: {}, solution: [] });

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

type ArrowSettings = { positiveArrows: boolean; negativeArrows: boolean; doubleHeadedArrows: boolean; weightedArrows: boolean };

// A saved Practice task is drawn with every arrow; a study that uses it is checked against its own arrow settings.
export const ALL_ARROWS: ArrowSettings = { positiveArrows: true, negativeArrows: true, doubleHeadedArrows: true, weightedArrows: true };

/** Whether the study's Mapping screens offer an arrow of `weight` (as `usedArrows` in @mtool/mapping, which this package can't import). */
export function arrowOffered(s: ArrowSettings, weight: number): boolean {
  if (Math.abs(weight) > 3 || (Math.abs(weight) > 1 && !s.weightedArrows)) return false;
  if (weight > 0) return s.positiveArrows || !s.negativeArrows;
  if (weight < 0) return s.negativeArrows;
  return s.doubleHeadedArrows;
}

/** The first problem of an own Practice task that would keep participants from passing it, or null. */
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
  if (t.solution.some(([, , w]) => !arrowOffered(s, w)))
    return "The practice task solution uses an arrow that the study's arrow settings don't offer. Please draw the solution again.";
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

/** The error of the reference version (`check-study` in study_validation.cljs), or null. */
export function barChartError(b: Pick<BarChart, "xStart" | "xEnd" | "xStepSize" | "yStart" | "yEnd" | "yStepSize">): string | null {
  if (b.xStepSize === 0) return "Bar chart X-axis increment has to be larger than zero.";
  if (b.yStepSize === 0) return "Bar chart Y-axis increment has to be larger than zero.";
  if (b.xEnd < b.xStart) return "Bar chart X-axis start has to be smaller than X-axis end.";
  if (b.yEnd < b.yStart) return "Bar chart Y-axis start has to be smaller than Y-axis end.";
  if ((b.xEnd - b.xStart) % b.xStepSize > 0)
    return "Bar chart X-axis increment has to be a dividend of the interval length X-axis start and X-axis end.";
  if ((b.yEnd - b.yStart) % b.yStepSize > 0)
    return "Bar chart Y-axis increment has to be a dividend of the interval length Y-axis start and Y-axis end.";
  return null;
}

export const studySettings = z
  .object({
    topic: z.string().trim().min(1),
    description: z.string(),
    consentText: z.string(),
    consentLink: z.string(),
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
    // Off: the welcome, screen and thank-you audio wait until the participant turns the sound on (#30); optional because studies saved before it have none.
    instructionAudio: z.boolean().optional(),
    // The messages of the direction check (#36); optional because studies saved before it have none, which means the defaults.
    directionErrorMessage: z.string().trim().optional(),
    pathErrorMessage: z.string().trim().optional(),
    introduction: z.object({ video: mediaRef, ...instructionFields, audio: mediaRef, message: z.string().trim().min(1) }),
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
    thankYou: z.object({ audio: mediaRef, message: z.string().trim().min(1) }),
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
      if (m?.startIcon?.image.link && m.fixedIcon.image.link && m.startIcon.position === m.fixedIcon.position) {
        ctx.addIssue({ code: "custom", path: [key, "startIcon", "position"], message: "The start icon and the fixed icon can't have the same position." });
      }
      if (m?.faq?.some((f) => !f.question || richTextIsEmpty(f.answer))) {
        ctx.addIssue({ code: "custom", path: [key, "faq"], message: `Every FAQ of Mapping Screen ${key === "mapping1" ? 1 : 2} needs a question and an answer.` });
      }
      // The image gives the icon its name, so both ends would share one name in the saved arrows.
      if (m?.startIcon?.image.link && m.startIcon.image.link === m.fixedIcon.image.link) {
        ctx.addIssue({ code: "custom", path: [key, "startIcon", "image"], message: "The start icon and the fixed icon can't have the same image." });
      }
    }
    const error = s.barChart && barChartError(s.barChart);
    if (error) ctx.addIssue({ code: "custom", path: ["barChart"], message: error });
  });
export type StudySettings = z.infer<typeof studySettings>;

export const study = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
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
export const DEFAULT_PATH_ERROR_MESSAGE = "Please connect the start icon to the end icon through your model before you continue.";

export const DEFAULT_ICON_NAMES = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "Y"] as const;

export const defaultMappingIcons = (): MappingIcon[] =>
  DEFAULT_ICON_NAMES.map((name) => ({
    name,
    image: { link: `/participant/images/${name}.png` },
    audio: { link: `/participant/audio/${name}.m4a` },
    use: true,
  }));

export const newIcon = (): MappingIcon => ({
  name: "A",
  image: { link: DEFAULT_MEDIA.iconImage },
  audio: { link: DEFAULT_MEDIA.iconAudio },
  use: true,
});

export const newMapping = (): Mapping => ({
  audio: { link: DEFAULT_MEDIA.mappingAudio },
  video: { link: DEFAULT_MEDIA.mappingVideo },
  fixedIcon: { image: { link: DEFAULT_MEDIA.fixedIconImage }, position: "right-center", movable: false },
  startIcon: { image: { link: "" }, position: "left-center", movable: false },
  directionCheck: false,
  randomizedIcons: false,
  icons: defaultMappingIcons(),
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

// As in the reference version, a new study starts with both Mapping screens and the bar chart on.
export const newStudy = (): StudyDraft => ({
  topic: "",
  description: "",
  consentText: "",
  consentLink: "",
  survey: "",
  mapping1: newMapping(),
  mapping2: newMapping(),
  barChart: newBarChart(),
  positiveArrows: false,
  negativeArrows: false,
  doubleHeadedArrows: false,
  weightedArrows: true,
  customIcons: false,
  placeIcons: "drag",
  wheelZoom: true,
  instructionAudio: false,
  directionErrorMessage: DEFAULT_DIRECTION_ERROR_MESSAGE,
  pathErrorMessage: DEFAULT_PATH_ERROR_MESSAGE,
  introduction: { video: { link: DEFAULT_MEDIA.introductionVideo }, audio: { link: DEFAULT_MEDIA.introductionAudio }, message: "" },
  practice: { audio: { link: DEFAULT_MEDIA.practiceAudio }, failAudio: { link: DEFAULT_MEDIA.practiceFailAudio }, failFeedback: "audio", failText: "", activated: true },
  thankYou: { audio: { link: DEFAULT_MEDIA.thankYouAudio }, message: "" },
});
