/**
 * Runs the whole test suite and writes public/report.json for the transparency page.
 * Part of `npm run build`, so a deploy stops if any test fails, and the page shows the run that built it.
 * Only relative file names and test names are written: no machine paths.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { relative } from "node:path";
import { tmpdir } from "node:os";
import { join } from "node:path";

const out = join(tmpdir(), `crumbcycle-vitest-${process.pid}.json`);
let failed = false;
try {
  execFileSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "--reporter=json", `--outputFile=${out}`], { stdio: ["ignore", "ignore", "inherit"] });
} catch { failed = true; }
const raw = JSON.parse(readFileSync(out, "utf8"));
rmSync(out, { force: true });
const report = {
  generatedAt: new Date().toISOString(),
  commit: (process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 7) || null,
  passed: raw.numPassedTests, failed: raw.numFailedTests, total: raw.numTotalTests,
  files: raw.testResults.map(f => ({
    file: relative(process.cwd(), f.name).replace(/\\/g, "/"),
    tests: f.assertionResults.map(t => ({ name: [...t.ancestorTitles, t.title].join(" › "), status: t.status, ms: Math.round(t.duration ?? 0) }))
  }))
};
mkdirSync("public", { recursive: true });
writeFileSync("public/report.json", JSON.stringify(report, null, 1));
console.log(`Tests: ${report.passed} passed, ${report.failed} failed of ${report.total}. Written to public/report.json.`);
if (failed || report.failed) process.exit(1);
