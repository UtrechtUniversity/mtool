import type { SessionData } from "@mtool/schemas";

const RESULTS = ["mapping1Result", "mapping2Result", "barChartResult"] as const;

/** Merges an upload into a stored session the way the server does: a screen keeps its newest version. */
export function mergeSession(old: SessionData | undefined, next: SessionData): SessionData {
  const merged: SessionData = { ...old, ...Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)), id: next.id };
  for (const key of RESULTS) {
    const a = old?.[key];
    const b = next[key];
    if (a && b && (a.version ?? 0) > (b.version ?? 0)) merged[key] = a as never;
  }
  return merged;
}
