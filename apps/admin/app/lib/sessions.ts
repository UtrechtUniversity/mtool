import type { Study } from "@mtool/schemas";

const pad = (n: number) => String(n).padStart(2, "0");

// DD-MM-YYYY HH:MM in the researcher's own time zone.
export function sessionTime(iso: string) {
  const d = new Date(iso);
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function sessionLines(sessions: NonNullable<Study["sessions"]>) {
  return [
    `Completed sessions: ${sessions.total - sessions.incomplete}`,
    `Incomplete sessions: ${sessions.incomplete}`,
    `Last session: ${sessions.lastFinishedAt ? sessionTime(sessions.lastFinishedAt) : "none"}`,
  ];
}
