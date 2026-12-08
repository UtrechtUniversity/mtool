// Order of the participant steps, ported from the reference version (participant/state.js).

export type Step =
  | "introduction"
  | "practiceMapping"
  | "mapping1Instructions"
  | "mapping1"
  | "mapping2Instructions"
  | "mapping2"
  | "barChartInstructions"
  | "barChartDrawing"
  | "thankYouScreen";

export type VideoStep = Extract<Step, `${string}Instructions` | "introduction">;
export type CanvasStep = Extract<Step, "practiceMapping" | "mapping1" | "mapping2" | "barChartDrawing">;

export interface FlowStudy {
  useConsent: boolean;
  practiceActivated: boolean;
  useMapping1: boolean;
  useMapping2: boolean;
  useBarChart: boolean;
  // Instruction steps the researcher set to none (#31).
  skippedInstructions?: VideoStep[];
}

export const isVideoStep = (s: Step): s is VideoStep => s === "introduction" || s.endsWith("Instructions");
export const isCanvasStep = (s: Step): s is CanvasStep => s === "practiceMapping" || s === "mapping1" || s === "mapping2" || s === "barChartDrawing";

/** The steps after welcome and consent. The Practice task only runs before a Mapping screen. */
export function steps(f: FlowStudy): Step[] {
  const list: Step[] = [];
  if (f.practiceActivated && (f.useMapping1 || f.useMapping2)) list.push("introduction", "practiceMapping");
  if (f.useMapping1) list.push("mapping1Instructions", "mapping1");
  if (f.useMapping2) list.push("mapping2Instructions", "mapping2");
  if (f.useBarChart) list.push("barChartInstructions", "barChartDrawing");
  list.push("thankYouScreen");
  return list.filter((s) => !(isVideoStep(s) && f.skippedInstructions?.includes(s)));
}

export const firstStep = (f: FlowStudy): Step => steps(f)[0]!;

export function nextStep(f: FlowStudy, s: Step): Step {
  const list = steps(f);
  return list[list.indexOf(s) + 1] ?? "thankYouScreen";
}

/** Where the back button of a step leads: the step before it, or the start screen. */
export function previousStep(f: FlowStudy, s: Step): Step | "consent" | "menu" {
  const list = steps(f);
  const previous = list[list.indexOf(s) - 1];
  if (previous) return previous;
  return f.useConsent ? "consent" : "menu";
}

/** The Mapping screen or bar chart before this step, the Practice task not counted (`previousMappingState`). */
export function previousMappingScreen(f: FlowStudy, s: Step): CanvasStep | null {
  const screens = steps(f).filter((x): x is CanvasStep => isCanvasStep(x) && x !== "practiceMapping");
  const index = s === "thankYouScreen" ? screens.length : screens.indexOf(s as CanvasStep);
  return index > 0 ? screens[index - 1]! : null;
}
