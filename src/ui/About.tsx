import { useEffect, useState } from "react";
import results from "../../eval/RESULTS.md?raw";

interface Report { generatedAt: string; commit: string | null; passed: number; failed: number; total: number; files: { file: string; tests: { name: string; status: string; ms: number }[] }[] }

/** Defects found in the December 2026 audit, each tied to the test that now guards it. */
export const AUDIT = [
  { id: "A1", area: "Safety", defect: "Crumbs with nuts or egg could go back into a rusk recipe that does not declare them.", fix: "The rusk route now checks the crumbs' allergens against the rusk label, like biscuits.", test: "A1 safety" },
  { id: "A2", area: "Ledger", defect: "A failed sale job was credited with disposal it did not avoid.", fix: "A failed job counts its cost and any money received, nothing else.", test: "A2 ledger" },
  { id: "A3", area: "Ledger", defect: "Editing a price later rewrote the money of finished jobs.", fix: "The money is fixed when the job is weighed and finished.", test: "A3 ledger" },
  { id: "A4", area: "Planner", defect: "A blank setting removed a limit: 9 kg planned for a 1.2 kg trial.", fix: "A blank or broken limit now counts as zero.", test: "A4 planner" },
  { id: "A5", area: "Parser", defect: "The note reader read “1,000 g” as 0.001 kg.", fix: "A comma before three digits is read as thousands.", test: "A5 reader" },
  { id: "A6", area: "Parser", defect: "The history import turned 30 February into 2 March, so a day could be counted twice.", fix: "Dates must read back exactly as written.", test: "A6 import" },
  { id: "D1", area: "Mode", defect: "Start with my own bakery removed the simulated records but left the demo running, so new lots were marked simulated.", fix: "Leaving the simulated bakery ends the demo in the same step.", test: "D1 leaving the demo" },
  { id: "D2", area: "Mode", defect: "Prices, allergens, minutes and demand edited in the demo were kept as the bakery's own settings.", fix: "The demo and the bakery each have their own settings; nothing is copied across.", test: "D2 settings edited" },
  { id: "E1", area: "Exports", defect: "The Records list and CSV mixed simulated and real records.", fix: "One workspace per list and export; simulated exports are named and marked.", test: "E1 the records list" },
  { id: "B1", area: "Parser", defect: "A note giving several weights (60 kg baked, 3 kg crumbs…) filled in 60 kg as the lot.", fix: "With more than one weight, none is filled in; the screen lists them and a person enters the lot's weight.", test: "B1 reader" },
  { id: "B2", area: "Safety", defect: "Floor-contact crumbs were still allowed as animal feed.", fix: "Pilot policy: floor contact closes food, rework and feed. Compost only.", test: "B2 safety" },
  { id: "C1", area: "Safety", defect: "A lot on hold could still be planned or sent to a job for routes its open questions did not touch.", fix: "A held lot gets no route until every check is answered.", test: "C1 hold" },
  { id: "C2", area: "Planner", defect: "Jobs finished today freed their capacity and time again, so planning again could pass the daily limits.", fix: "Open jobs and jobs finished today both use up the day's capacity and minutes.", test: "C2 limits" },
  { id: "C3", area: "Safety", defect: "An AI or note reading could overwrite a person's condition or age with a less cautious one.", fix: "Readings may only make condition and age more cautious.", test: "C3 AI" },
  { id: "C4", area: "Ledger", defect: "A finished job with no quality result counted as recovered.", fix: "Only a job marked good counts; anything else counts as binned.", test: "C4 a finished job" },
  { id: "C5", area: "Data", defect: "Simulated and real records were added together on Today and Plan when both existed.", fix: "Screens use one set only: simulated in the demo, otherwise the bakery's own.", test: "C5 simulated" },
  { id: "C6", area: "Estimates", defect: "A method using the day's recorded baking was called an advance forecast.", fix: "Now labelled “forecast given the day's baking”; the records hold actual, not planned, baking.", test: "C6 no estimate" },
  { id: "G1", area: "Pilot", defect: "Net benefit over feed left out failed trials, so their costs and the feed income their crumbs gave up were never subtracted.", fix: "Failed trials on crumbs that could have gone to feed now count against the plan; they are still never recovery.", test: "G1 pilot" },
  { id: "G2", area: "Layout", defect: "On Today, the judge demo card's label was drawn under its heading.", fix: "The label keeps its own space inside the card; other pages are unchanged.", test: "G2 layout" },
  { id: "F2–F3", area: "Estimates", defect: "Same-day humidity was presented as a forecast.", fix: "Methods are labelled by what they need on the day; one uses only the day before's humidity. Leakage is tested.", test: "F2 rolling|F3 advance" }
];

const CLAIMS = [
  ["The safety gate can only close routes", "All 19,683 answer sets in 3 conditions: a worse answer never opens a route.", "never opens a destination"],
  ["Safety overrides every plan", "2,000 random lots, two goals: the planner only uses routes the safety gate leaves open.", "S1 safety overrides"],
  ["AI can raise an alarm, never clear one", "Every hazard and answer set.", "can raise an alarm but never clear one"],
  ["The planner's solver is correct", "Matches SciPy on 300 random linear programs.", "matches SciPy"],
  ["Plans respect every limit", "Weight, capacity and time, for both goals.", "respects weight, capacity and time"],
  ["The ledger balances", "Recorded = used + binned + planned + waiting.", "balances"],
  ["Plans and failures are not counted as saved", "Only weighed, good jobs count.", "does not count plans or failed bakes"],
  ["Money by hand", "2 kg at Rs 167 + Rs 5 disposal − Rs 4 cost − 4 minutes at Rs 200/hour.", "works out flour money by hand"],
  ["Least squares is right", "Recovers known coefficients exactly.", "recovers known coefficients"],
  ["No future data in estimates", "Changing later outcomes never changes an earlier prediction.", "F2 rolling"]
] as const;

export function About() {
  const [r, setR] = useState<Report | null | "none">(null);
  useEffect(() => { fetch("/report.json").then(x => x.ok ? x.json() : "none").then(setR).catch(() => setR("none")); }, []);
  const all = r && r !== "none" ? r.files.flatMap(f => f.tests) : [];
  const status = (q: string) => { const hits = all.filter(t => q.split("|").some(p => t.name.includes(p))); return !hits.length ? "not found" : hits.every(t => t.status === "passed") ? `passed (${hits.length})` : "FAILED"; };
  return <>
    <h1>How CrumbCycle is built and tested</h1>
    <p>Everything a judge needs to check our claims, on one page. Source: <a href="https://github.com/maxbizztrading-png/crumbcycle">github.com/maxbizztrading-png/crumbcycle</a>.</p>

    <section><h2>Architecture</h2>
      <ol className="flow">
        <li><b>Intake</b><span>Weight from the scale, a note in English or Roman Urdu (offline keyword reader), an optional photo. Optional AI reading can only add warnings.</span></li>
        <li><b>Safety gate</b><span>9 checks, condition and age. Every route starts open; each rule can only close routes. Unanswered means held.</span></li>
        <li><b>Planner</b><span>A linear program (our own simplex solver) splits the crumbs across safe routes within time, demand, recipe and trial limits.</span></li>
        <li><b>Worker card</b><span>Weight, allergens and numbered steps in English or Urdu, printable.</span></li>
        <li><b>Weighed completion</b><span>Nothing counts until the result is weighed. Money is fixed at that moment.</span></li>
        <li><b>Ledger</b><span>Food, feed, compost, binned, planned and waiting always add up to what was recorded.</span></li>
      </ol>
      <p className="fine">React and TypeScript in the browser; records stay on the device. Small serverless functions add optional AI (Claude or Gemini) and an optional cloud copy of lots, jobs and settings. Imported history is never sent to the cloud.</p></section>

    <section><h2>Test results from this build</h2>
      {r === null ? <p>Loading…</p> : r === "none" ? <p>No report in this copy. Run <code>npm test</code> to see the results.</p> : <>
        <p className={`msg ${r.failed ? "bad" : ""}`}><b>{r.passed} of {r.total} tests passed</b>{r.failed ? `, ${r.failed} failed` : ""}. Run while building this deploy{r.commit ? ` (commit ${r.commit})` : ""}, {new Date(r.generatedAt).toLocaleString("en-GB")}. The deploy stops if any test fails.</p>
        <details><summary>Show every test</summary>{r.files.map(f => <div key={f.file}><h3>{f.file}</h3><ul className="tests">{f.tests.map(t => <li key={t.name} className={t.status}>{t.status === "passed" ? "✓" : "✗"} {t.name}</li>)}</ul></div>)}</details></>}
    </section>

    <section><h2>Mathematical checks</h2>
      <div className="table"><table><thead><tr><th>Claim</th><th>How it is checked</th><th>Result</th></tr></thead>
        <tbody>{CLAIMS.map(([c, h, q]) => <tr key={c}><td>{c}</td><td>{h}</td><td>{r && r !== "none" ? status(q) : "see npm test"}</td></tr>)}</tbody></table></div></section>

    <section><h2>Audit: defects found and fixed</h2>
      <p>Each defect was first reproduced, then fixed. Its test fails on the old code and passes on this one.</p>
      <div className="table"><table><thead><tr><th>ID</th><th>Area</th><th>Defect</th><th>Fix</th><th>Regression test</th></tr></thead>
        <tbody>{AUDIT.map(a => <tr key={a.id}><td>{a.id}</td><td>{a.area}</td><td>{a.defect}</td><td>{a.fix}</td><td>{r && r !== "none" ? status(a.test) : a.test}</td></tr>)}</tbody></table></div></section>

    <section><h2>Benchmarks and how they were run</h2>
      <p>Reproduce with <code>npm run eval</code>. The planner is compared with careful planning by hand on 1,000 invented bakery days; the note reader on 30 notes the authors wrote. Both are regression checks on invented inputs, not field results.</p>
      <details><summary>Show the full results file</summary><pre className="raw">{results}</pre></details></section>

    <section><h2>Where each number comes from</h2>
      <div className="table"><table><thead><tr><th>Kind</th><th>Where you see it</th><th>What it is</th></tr></thead><tbody>
        <tr><td><b>Simulated</b></td><td>The judge demo, the sample bakery, the 100 simulated days</td><td>Invented by us. Labelled on every screen. Never presented as measured.</td></tr>
        <tr><td><b>Imported history</b></td><td>History, after a bakery imports its own file</td><td>The owner's records, unverified by CrumbCycle. Kept unchanged on that device with its SHA-256. Not uploaded, not counted as CrumbCycle's work.</td></tr>
        <tr><td><b>CrumbCycle outcomes</b></td><td>Today and Records, from weighed jobs</td><td>Only what a person weighed after finishing a job. No bakery has yet recorded real results with CrumbCycle.</td></tr>
        <tr><td><b>Sources</b></td><td>My bakery › Sources</td><td>Published studies and prices behind the starting numbers, each linked.</td></tr>
      </tbody></table></div></section>
  </>;
}
