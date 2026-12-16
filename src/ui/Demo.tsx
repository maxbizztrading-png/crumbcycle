import { useEffect, useState } from "react";
import type { Store } from "./store.js";
import { activeRecords } from "../core/ledger.js";

/**
 * The 90-second judge demo: a guide bar that walks through the real screens with simulated records.
 * It never touches imported history, and it needs no account, key or private file.
 */
const KEY = "crumbcycle.demo";
interface State { step: number; job?: string }
const EVENT = "crumbcycle-demo";

function read(): State | null { try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; } }
function write(s: State | null) {
  try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* demo still works for this page */ }
  dispatchEvent(new Event(EVENT));
}
export function useDemo(): State | null {
  const [s, setS] = useState(read);
  useEffect(() => { const f = () => setS(read()); addEventListener(EVENT, f); addEventListener("storage", f); return () => { removeEventListener(EVENT, f); removeEventListener("storage", f); }; }, []);
  return s;
}
export const demoActive = () => read() !== null;

/** The records a screen should count: simulated or real, never both. */
export function useActive(store: Store) {
  const demo = useDemo() !== null;
  return { ...store, ...activeRecords(store.lots, store.runs, demo) };
}

interface Step { title: string; text: string; go: (s: Store, d: State) => string; focus?: string }
const jobOf = (s: Store, d: State) => d.job && s.runs.some(r => r.id === d.job) ? d.job : s.runs.find(r => r.status === "planned")?.id;
export const STEPS: Step[] = [
  { title: "Waste intake", go: () => "#/record", focus: "note",
    text: "Press “Use the example”, then “Fill in from note”. A plain note becomes weight, type, age and condition. Notes in Roman Urdu work too. Offline keyword rules, no AI, no account. No need to save." },
  { title: "Safety gate", go: () => "#/lot/S-105",
    text: "This lot was marked mouldy and damp, so only compost stays open. Open “routes ruled out” to see each reason. Rules can only close routes, and AI can add a warning but never clear one." },
  { title: "Optimised allocation", go: () => "#/plan", focus: "plan",
    text: "A linear program splits the waiting crumbs across safe routes, within time, demand and recipe limits. New routes start as small trials. Try the time slider and the goal." },
  { title: "Compared with feed", go: () => "#/plan", focus: "vs-feed",
    text: "Bakeries often already sell crumbs as animal feed. This box shows what the plan adds over that feed price, not over the bin. Then press “Accept this plan” to make the jobs." },
  { title: "Worker job card", go: (s, d) => { const j = jobOf(s, d); return j ? `#/job/${j}` : "#/plan"; }, focus: "card",
    text: "The worker sees the exact weight, the allergens and numbered steps in English. For workers who read Urdu, choose Urdu under Language. It prints on one page." },
  { title: "Weighed completion", go: (s, d) => { const j = jobOf(s, d); return j ? `#/job/${j}` : "#/plan"; }, focus: "weigh",
    text: "Enter the weight from the scale and any money received, choose “Good”, then press “Finish job”. Nothing counts until it is weighed." },
  { title: "Impact ledger", go: () => "#/today",
    text: "Only weighed jobs count. Plans are striped, failed trials and jobs with no quality result count as binned, and money is fixed when a job is finished. These records are simulated." },
  { title: "History and estimates", go: () => "#/history",
    text: "100 simulated days: floor loss by season, a stock check, and estimates tested on later days against two baselines. A real bakery's file stays on its own device." }
];

export function startDemo(s: Store) {
  s.loadSample();
  write({ step: 0 });
  location.hash = STEPS[0].go(s, { step: 0 });
}

export function DemoBar({ store: s }: { store: Store }) {
  const d = useDemo();
  useEffect(() => {
    if (!d) return;
    const f = STEPS[d.step]?.focus;
    const t = setTimeout(() => f && document.getElementById(f)?.scrollIntoView({ behavior: "smooth", block: "center" }), 120);
    return () => clearTimeout(t);
  }, [d?.step]);
  if (!d) return null;
  const step = STEPS[d.step], last = d.step === STEPS.length - 1;
  const goTo = (n: number) => {
    const next: State = { ...d, step: n, job: n >= 4 && !d.job ? s.runs.find(r => r.status === "planned")?.id : d.job };
    write(next); location.hash = STEPS[n].go(s, next);
  };
  const needsPlan = d.step >= 4 && d.step <= 5 && !jobOf(s, d);
  return <aside className="demobar noprint" aria-label="Judge demo guide">
    <div className="demohead"><b>Judge demo · {d.step + 1} of {STEPS.length}: {step.title}</b>
      <ol className="dots" aria-hidden="true">{STEPS.map((x, i) => <li key={x.title} className={i < d.step ? "done" : i === d.step ? "now" : ""} />)}</ol>
      <button className="close" aria-label="Leave the demo" onClick={() => write(null)}>×</button></div>
    <p aria-live="polite">{needsPlan ? "First accept a plan on the Plan screen, then come back to this step." : step.text}</p>
    <div className="line">
      {d.step > 0 && <button className="btn small quiet" onClick={() => goTo(d.step - 1)}>Back</button>}
      {last ? <button className="btn small" onClick={() => write(null)}>Finish the demo</button> : <button className="btn small" onClick={() => goTo(d.step + 1)}>Next: {STEPS[d.step + 1].title}</button>}
    </div>
  </aside>;
}

export function DemoCard({ store: s }: { store: Store }) {
  if (useDemo()) return null;
  return <section className="democard noprint" aria-labelledby="democard-h">
    <div><p className="crumbline">For judges · about 90 seconds</p><h2 id="democard-h">See CrumbCycle work, start to finish</h2>
      <p>Simulated records load with one click. No account, no key and no private data. A guide walks you through intake, the safety gate, the plan, the worker job card, weighing, the ledger and the history.</p></div>
    <div className="line"><button className="btn" onClick={() => startDemo(s)}>Start the judge demo</button><a className="link" href="#/about">How it is built and tested</a></div>
  </section>;
}
