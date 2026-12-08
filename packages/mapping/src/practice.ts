import type { ParticipantIcon } from "@mtool/schemas";

// The fixed Practice task of the reference version (`adjust-settings` in participant.clj).

export const PRACTICE_ICONS: ParticipantIcon[] = ["work", "food", "money", "sleep", "friends"].map((name) => ({
  name,
  image: `/participant/images/${name}.png`,
  audio: `/participant/audio/${name}.m4a`,
}));

export const PRACTICE_FIXED_ICON = "/participant/images/smile.png";
export const PRACTICE_SOLUTION_IMAGE = "/participant/images/solution.png";

export const PRACTICE_SOLUTION: [string, string, number][] = [
  ["food", "smile", 3],
  ["work", "money", 2],
  ["money", "smile", 2],
  ["sleep", "smile", 1],
];

// A double-headed arrow points both ways, so it is the same arrow whichever icon it was drawn from.
const key = ([from, to, weight]: [string, string, number]) => (weight === 0 && to < from ? `${to}\u0000${from}\u00000` : `${from}\u0000${to}\u0000${weight}`);

/** Only exactly the solution passes: same arrows, directions and weights, nothing extra or missing. Where the icons are doesn't count. */
export function practiceSolutionCorrect(drawn: [string, string, number][], solution: [string, string, number][] = PRACTICE_SOLUTION): boolean {
  const a = drawn.map(key).sort();
  const b = solution.map(key).sort();
  return a.length === b.length && a.every((k, i) => k === b[i]);
}

export const BUTTON_IMAGES = {
  bin: "/participant/buttons/bin.png",
  next: "/participant/buttons/next.png",
  previous: "/participant/buttons/previous.png",
  question: "/participant/buttons/question.png",
  replay: "/participant/buttons/replay.png",
} as const;

export const HIGHLIGHT_COLOR = "lightskyblue";
export const ARROW_COLOR = "black";

/** Name of a fixed icon in the results: the file name of its image without extension. */
export function fixedIconName(url: string): string {
  const base = url.slice(url.lastIndexOf("/") + 1);
  const dot = base.lastIndexOf(".");
  const name = dot > 0 ? base.slice(0, dot) : base;
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}
