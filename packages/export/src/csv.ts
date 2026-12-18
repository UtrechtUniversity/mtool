import type { BarChartResult, MappingResult } from "@mtool/schemas";

export interface ExportSession {
  id: string;
  startedAt: Date | null;
  duration: number | null;
  finishedAt: Date | null;
  mapping1Result: MappingResult | null;
  mapping2Result: MappingResult | null;
  barChartResult: BarChartResult | null;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/** A date as Java's `Date.toString()` prints it in UTC, which is how the reference version wrote Total_Start. */
export function javaDateString(d: Date): string {
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} UTC ${d.getUTCFullYear()}`;
}

/** A time followed by its time zone, then maybe the name of the zone as in "GMT+0200 (Central European Summer Time)". */
const WITH_ZONE = /\d{2}:\d{2}(:\d{2}(\.\d+)?)? ?(Z|(GMT|UTC)([+-]\d{2}:?\d{2})?|[+-]\d{2}:?\d{2})(?= \(|$)/;

/**
 * The start of a screen in UTC, like the other times (#371). The participant app stores it as text in the
 * time zone of the participant's device. Text that doesn't say its time zone is left as it is.
 */
function screenStart(start: string): string {
  const zone = WITH_ZONE.exec(start);
  // Without the name of the zone, which is in the language of the device.
  const date = new Date(zone ? start.slice(0, zone.index + zone[0].length) : NaN);
  return Number.isNaN(date.getTime()) ? start : javaDateString(date);
}

/** A float as Java prints it: whole numbers keep ".0". */
const javaFloat = (n: number) => (Number.isInteger(n) ? `${n}.0` : String(n));

const NUMBER = /^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/;

/**
 * Values starting with = + - @ (or a tab or carriage return) run as a formula in a spreadsheet (#112).
 * They get a leading single quote, except numbers such as weight -3, which stay numeric.
 * The reference version wrote them unchanged.
 */
const neutralised = (value: string) => (/^[=+\-@\t\r]/.test(value) && !NUMBER.test(value) ? `'${value}` : value);

export function csvField(raw: string): string {
  const value = neutralised(raw);
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

const csvLine = (fields: string[]) => fields.map(csvField).join(",");

/**
 * Header of the reference version (`create-study-csv`), where X and Y are the bar chart axis titles,
 * then the added columns. Start and Duration are named after the screen they mostly describe (#202).
 * From_Custom and To_Custom say whether that end of the arrow is a concept the participant added (#25).
 * Finished_At is when the participant submitted the study (#27).
 */
export function csvHeader(barChart: { xTitle: string; yTitle: string } | null): string[] {
  return [
    "User_ID",
    "Total_Start",
    "Total_Duration",
    "Type",
    "Start mapping screen",
    "Duration mapping screen",
    "From",
    "To",
    "Weight",
    barChart?.xTitle ?? "X",
    barChart?.yTitle ?? "Y",
    "Completed",
    "From_Custom",
    "To_Custom",
    "Finished_At",
  ];
}

const X_Y = [9, 10];

/** Rows of one session, as in `result-data->csv`: one row per arrow, or per bar of the bar chart. */
export function sessionRows(s: ExportSession): string[][] {
  const start = s.startedAt ? javaDateString(s.startedAt) : "";
  const total = s.duration === null ? "" : javaFloat(s.duration);
  // Each row with the From_Custom and To_Custom columns, which follow Completed.
  const rows: [string[], string[]][] = [];
  const mapping = (type: string, r: MappingResult) => {
    const custom = new Set(r.customIcons);
    const yesNo = (name: string) => (custom.has(name) ? "yes" : "no");
    for (const [from, to, weight] of r.connections) {
      rows.push([[s.id, start, total, type, screenStart(r.start), String(r.duration), from, to, String(weight), "", ""], [yesNo(from), yesNo(to)]]);
    }
  };
  if (s.mapping1Result) mapping("mapping1", s.mapping1Result);
  if (s.mapping2Result) mapping("mapping2", s.mapping2Result);
  if (s.barChartResult) {
    const r = s.barChartResult;
    for (const [x, y] of r.bars) {
      rows.push([[s.id, start, total, "barChart", screenStart(r.start), String(r.duration), "", "", "", String(x), String(y)], ["", ""]]);
    }
  }
  // Also when every saved screen is still empty, so the session is not left out of the export.
  if (!rows.length) {
    rows.push([[s.id, start, "", "", "", "", "", "", "", "", ""], ["", ""]]);
  }
  // The total duration is only set on the thank-you page, so without it the participant stopped halfway.
  const completed = s.duration === null ? "no" : "yes";
  // When the participant submitted; sessions from before the Submit button (#27) have none.
  const finished = s.finishedAt ? javaDateString(s.finishedAt) : "";
  return rows.map(([r, custom]) => [...r, completed, ...custom, finished]);
}

const CUSTOM = [12, 13];

const hasCustomConcepts = (s: ExportSession) => !!s.mapping1Result?.customIcons?.length || !!s.mapping2Result?.customIcons?.length;

/**
 * The CSV of a study, with X and Y only when there are bar chart values (#202),
 * and From_Custom and To_Custom only when participants can add concepts or a session has one (#296).
 */
export function studyCsv(sessions: ExportSession[], barChart: { xTitle: string; yTitle: string } | null, customIcons: boolean): string {
  const withXY = !!barChart || sessions.some((s) => !!s.barChartResult?.bars.length);
  const withCustom = customIcons || sessions.some(hasCustomConcepts);
  const left = [...(withXY ? [] : X_Y), ...(withCustom ? [] : CUSTOM)];
  const lines = [csvHeader(barChart), ...sessions.flatMap(sessionRows)].map((r) => csvLine(r.filter((_, i) => !left.includes(i))));
  return lines.join("\n") + "\n";
}
