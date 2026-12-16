/**
 * Forecast experiment on a bakery's own daily records.
 * Run: npm run eval:forecast -- <path to the CSV>
 *
 * The CSV is a business's own data. It is read where it lies, never copied into this repository,
 * and the results go to eval/private/, which git ignores. Publish them only with the owner's approval.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { parseHistory, reconcile, totals } from "../src/core/history.js";
import { experiment } from "../src/core/forecast.js";

const path = process.argv[2];
if (!path) { console.error("Give the path to the CSV: npm run eval:forecast -- C:/path/to/records.csv"); process.exit(1); }
const raw = readFileSync(path, "utf8");
const parsed = parseHistory(raw);
if (!parsed.days.length) { console.error(parsed.issues.map(i => i.text).join("\n")); process.exit(1); }

const t = totals(parsed.days), rec = reconcile(parsed.days);
const f = (v: number, d = 2) => v.toFixed(d);
const name = { totalCrumbsKg: "Total crumbs, kg a day", floorKg: "Floor waste, kg a day" };
const out: string[] = [
  "# Crumb estimate test on owner-supplied records",
  "",
  "**Confidential.** Built from a bakery's own records. Do not publish without the owner's approval.",
  "",
  `- File: ${basename(path)}, SHA-256 \`${createHash("sha256").update(readFileSync(path)).digest("hex")}\``,
  `- Source: owner-supplied daily records. Not weighed through CrumbCycle. Nothing here is waste CrumbCycle saved.`,
  `- Rows read: ${parsed.rowsRead}. Days kept: ${parsed.days.length} (${t.from} to ${t.to}). Errors: ${parsed.issues.filter(i => i.level === "error").length}. Warnings: ${parsed.issues.filter(i => i.level === "warning").length}. Repeated dates: ${parsed.duplicates.length}.`,
  `- Stock check: recovered ${f(rec.recoveredKg)} kg − sold ${f(rec.soldKg)} kg = ${f(rec.computedClosingKg)} kg; file says ${f(rec.recordedClosingKg)} kg.`,
  "",
  "## Method",
  "",
  "- Two baselines: the **historical average** of the training days, and a **production-adjusted baseline** (average crumb rate × the day's baking).",
  "- **Forecast given the day's baking:** baking × a rate that depends on the humidity recorded the day before (least squares). Uses the day's recorded baking, because the file holds actual, not planned, baking; it is an advance forecast only if baking is planned the evening before.",
  "- **Conditional estimate:** the same, with the humidity measured on the day. A look back, not a forecast.",
  "- **Time split:** the first 70% of days train, the last 30% test. No test day is seen in training.",
  "- **Rolling origin:** from day 29 on, each day is predicted from all earlier days only.",
  "- Skill = 1 − MAE ÷ baseline MAE, against each baseline, with a 95% moving-block bootstrap range (blocks of 5 days, 2,000 draws).",
  "- Assumes the day's baking is known the evening before. Associations only: nothing here shows cause.",
  ""
];
for (const r of experiment(parsed.days)) {
  out.push(`## ${name[r.target]}`, "");
  if (r.holdout) {
    out.push(`Time split. Train ${r.holdout.train.from} to ${r.holdout.train.to} (${r.holdout.train.days} days); test ${r.holdout.test.from} to ${r.holdout.test.to} (${r.holdout.test.days} days).`, "",
      "| Method | Kind | MAE kg | RMSE kg | Bias kg | Skill vs average (95% range) | Skill vs production-adjusted (95% range) |", "|---|---|---|---|---|---|---|",
      ...r.holdout.scores.map(s => `| ${s.name} | ${s.kind} | ${f(s.mae, 3)} | ${f(s.rmse, 3)} | ${f(s.bias, 3)} | ${f(100 * s.skill, 1)}% (${f(100 * s.skillRange[0], 0)} to ${f(100 * s.skillRange[1], 0)}) | ${f(100 * s.skillVsRate, 1)}% (${f(100 * s.skillVsRateRange[0], 0)} to ${f(100 * s.skillVsRateRange[1], 0)}) |`), "");
  }
  if (r.rolling) {
    out.push(`Rolling origin from ${r.rolling.firstTestDate} (${r.rolling.days} days).`, "",
      "| Method | Kind | MAE kg | Skill vs average (95% range) | Skill vs production-adjusted |", "|---|---|---|---|---|",
      ...r.rolling.scores.map(s => `| ${s.name} | ${s.kind} | ${f(s.mae, 3)} | ${f(100 * s.skill, 1)}% (${f(100 * s.skillRange[0], 0)} to ${f(100 * s.skillRange[1], 0)}) | ${f(100 * s.skillVsRate, 1)}% |`), "");
  }
}
out.push("## Limits", "",
  "- One bakery, 100 days, one buyer price. The test days fall in one season (winter), so the result says little about the monsoon.",
  "- The records are very regular (few distinct baking weights, repeated notes). If they were filled in from a formula, a close fit is expected and says nothing about real crumbs.",
  "- The figures were not weighed through CrumbCycle and were not checked against scale photos.",
  "- A forecast is not a saving. It only helps if the bakery acts on it, for example by booking the buyer or changing how crumbs are caught.");

mkdirSync("eval/private", { recursive: true });
writeFileSync("eval/private/FORECAST_RESULTS.md", out.join("\n") + "\n");
console.log(out.join("\n"));
