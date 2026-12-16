/** Repeatable evaluation. Run: npm run eval. Writes eval/RESULTS.md. */
import { writeFileSync } from "node:fs";
import notes from "./notes.json";
import { readNote } from "../src/core/reader.js";
import { makePlan, capacity } from "../src/core/plan.js";
import { fits, moneyPerKg, PATHWAYS, pathway } from "../src/core/pathways.js";
import { DEFAULTS, clean } from "../src/core/sample.js";
import type { Lot, Run, Settings } from "../src/core/types.js";

// 1. Note reader
const keys = ["kg", "type", "condition", "ageDays"] as const;
const score: Record<string, [number, number]> = {};
let invented = 0, missed = 0, falseAlarm = 0, hazardNotes = 0; const wrong: string[] = [];
for (const c of notes as any[]) {
  const d = readNote(c.n) as any;
  for (const k of keys) {
    if (c[k] === undefined) { if (d[k] !== undefined) { invented++; wrong.push(`${c.n} -> invented ${k}=${d[k]}`); } continue; }
    score[k] ??= [0, 0]; score[k][1]++;
    if (d[k] === c[k]) score[k][0]++; else wrong.push(`${c.n} -> ${k}=${d[k]}, expected ${c[k]}`);
  }
  hazardNotes += c.hazards.length;
  for (const h of c.hazards) if (!d.hazards.includes(h)) { missed++; wrong.push(`${c.n} -> missed ${h}`); }
  for (const h of d.hazards) if (!c.hazards.includes(h)) { falseAlarm++; wrong.push(`${c.n} -> false alarm ${h}`); }
}

// 2. Planner against what a careful person might do by hand: take lots in order, best-paying open route first.
let seed = 42; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const proven = PATHWAYS.map(p => ({ id: p.id, lotId: "old", pathwayId: p.id, status: "done", plannedKg: 1, actualKg: 1, passed: true, doneAt: "2026-01-01" }) as Run);
function byHand(lots: Lot[], s: Settings, foodFirst: boolean) {
  const rank = { same: 2, food: 2, feed: 1, compost: 0 };
  let time = s.minutesPerDay, money = 0, food = 0; const cap = new Map(PATHWAYS.map(p => [p.id, capacity(p, s, proven).kg]));
  for (const l of lots) {
    let left = l.kg;
    for (const p of PATHWAYS.filter(p => fits(l, p, s).ok).sort((a, b) => (foodFirst ? rank[b.destination] - rank[a.destination] : 0) || moneyPerKg(b, s, l.disposalPerKg).likely - moneyPerKg(a, s, l.disposalPerKg).likely)) {
      const m = moneyPerKg(p, s, l.disposalPerKg).likely; if (m <= 0 && !foodFirst) continue;
      const kg = Math.floor(Math.min(left, cap.get(p.id)!, time / p.minutesPerKg) * 10) / 10;
      left -= kg; time -= kg * p.minutesPerKg; cap.set(p.id, cap.get(p.id)! - kg); money += kg * m; if (p.destination !== "feed" && p.destination !== "compost") food += kg;
    }
  }
  return { money, food };
}
const DAYS = 1000; let hand = { money: 0, food: 0 }, best = { money: 0, food: 0 }, worse = 0;
for (let d = 0; d < DAYS; d++) {
  const lots = Array.from({ length: 1 + Math.floor(rnd() * 4) }, (_, i): Lot => {
    const type = pick(["rusk_crumbs", "broken_rusk", "bread_crumbs", "unsold_bread", "offcuts", "unsold_cake"] as Lot["type"][]);
    return { id: `L${i}`, createdAt: "", updatedAt: "", product: "", type, kg: Math.round((2 + rnd() * 18) * 10) / 10, condition: "dry", ageDays: Math.floor(rnd() * 10),
      checks: clean(rnd() < 0.15 ? { floor: "yes" } : {}), allergens: ["wheat"], flavour: type.includes("bread") ? "plain" : "sweet", cause: "unknown", disposalPerKg: 5, location: "", note: "", filledBy: "person" };
  });
  const s = { ...DEFAULTS, minutesPerDay: 30 + Math.floor(rnd() * 120) };
  const h = byHand(lots, s, false), hf = byHand(lots, s, true), m = makePlan(lots, proven, s, "money"), f = makePlan(lots, proven, s, "food");
  hand.money += h.money; hand.food += hf.food; best.money += m.money.likely;
  best.food += f.allocations.filter(a => ["same", "food"].includes(pathway(a.pathwayId)!.destination)).reduce((a, x) => a + x.kg, 0);
  if (m.money.likely < h.money * 0.97 - 5) worse++;
}
const md = `# Evaluation results

Reproduce with \`npm run eval\`.

## 1. Offline note reader (keyword rules, not AI)

${notes.length} short notes in English and Roman Urdu, written by the project's authors. They are not real bakery notes. The same authors wrote the notes and the rules, so a perfect score is expected. Treat this as a regression check and not as proof of field accuracy.

| Field | Correct |
|---|---|
${Object.entries(score).map(([k, [a, b]]) => `| ${k} | ${a} of ${b} |`).join("\n")}
| hazards caught | ${hazardNotes - missed} of ${hazardNotes} |

False alarms: ${falseAlarm}. Values filled in that the note did not state: ${invented}.

## 2. Planner against planning by hand

${DAYS} invented bakery days with 1 to 4 lots each and limited work time. "By hand" takes lots in order and gives each one the best safe route for the same goal.

| | By hand | Planner | Difference |
|---|---|---|---|
| Estimated gain, "most money" goal | Rs ${Math.round(hand.money / DAYS)} a day | Rs ${Math.round(best.money / DAYS)} a day | +${((best.money / hand.money - 1) * 100).toFixed(1)}% |
| Crumbs kept as food, "food first" goal | ${(hand.food / DAYS).toFixed(2)} kg a day | ${(best.food / DAYS).toFixed(2)} kg a day | +${((best.food / hand.food - 1) * 100).toFixed(1)}% |

Days where the planner earned clearly less than by hand (over 3%, after rounding to 0.1 kg): ${worse}.

The days, prices and demand are invented. This shows the planner is solving the stated problem well. It does not show what a real bakery would earn.
`;
writeFileSync("eval/RESULTS.md", md); console.log(md); console.log(wrong.join("\n"));
