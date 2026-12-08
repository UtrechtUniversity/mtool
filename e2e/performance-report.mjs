// Prints the measurements of e2e/performance.spec.ts (#69). In GitHub Actions each exceeded limit
// becomes a warning on the run, and the table goes to the job summary.
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const dir = path.resolve("test-results/performance");
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
if (!files.length) {
  console.log("No performance measurements.");
  process.exit(0);
}

const rows = files.flatMap((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")).measurements);
const lines = ["| Screen or action | Time | Limit | |", "| --- | ---: | ---: | --- |"];
for (const m of rows) {
  const ms = Math.round(m.ms);
  const over = ms > m.limit;
  lines.push(`| ${m.name} | ${ms} ms | ${m.limit} ms | ${over ? "over the limit" : "ok"} |`);
  if (over && process.env.GITHUB_ACTIONS) console.log(`::warning title=Performance (#69)::${m.name}: ${ms} ms, limit ${m.limit} ms`);
}
const table = lines.join("\n");
console.log(table);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Performance (#69)\n\nChrome with Fast 4G throttling.\n\n${table}\n`);
