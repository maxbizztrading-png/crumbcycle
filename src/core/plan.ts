import type { Lot, Run, Settings } from "./types.js";
import { PATHWAYS, fits, moneyPerKg, type Pathway } from "./pathways.js";
import { maximise } from "./simplex.js";

export type Goal = "food" | "money";
export interface Allocation { lotId: string; pathwayId: string; kg: number; trial: boolean }
export interface Plan {
  allocations: Allocation[];
  unusedKg: number;
  minutes: number;
  money: { low: number; likely: number; high: number };
  /** Extra gain from 30 more minutes of work. Shows whether time is what limits the plan. */
  moreTime: { kg: number; money: number };
}

/** A route is proven here once a person has recorded a good result. */
export const isProven = (id: string, runs: Run[]) => {
  const done = runs.filter(r => r.pathwayId === id && r.status === "done" && r.passed !== undefined)
    .sort((a, b) => (a.doneAt ?? "").localeCompare(b.doneAt ?? ""));
  return done.length > 0 && done[done.length - 1].passed === true;
};

/** Most crumb a route can take in one day once it is proven: recipe limits for own products, demand for sales. */
export const fullKg = (p: Pathway, s: Settings) => safe(p.id === "same-rusk" ? s.ruskFlourKg * s.ruskPct / 100
  : p.id === "biscuit" ? s.biscuitFlourKg * s.biscuitPct / 100
  : s.demand[p.id] ?? p.demandKg ?? 0);

/** A blank or broken setting must shrink a limit to zero, never remove it. */
const safe = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);

/** The local calendar day of a time, as YYYY-MM-DD. */
export const dayKey = (t: string | Date) => new Date(t).toLocaleDateString("en-CA");

/** Jobs that use today's limits: every open job, and every job finished today. Re-planning cannot reuse them. */
const usingToday = (runs: Run[], day: string) => runs.filter(r => r.status === "planned" || (r.status === "done" && !!r.doneAt && dayKey(r.doneAt) === day));
const kgOf = (r: Run) => (r.status === "done" ? r.actualKg ?? 0 : r.plannedKg);

/** Minutes already taken today by open jobs and jobs finished today. */
export const bookedMinutes = (runs: Run[], day = dayKey(new Date())) =>
  usingToday(runs, day).reduce((a, r) => a + kgOf(r) * (PATHWAYS.find(p => p.id === r.pathwayId)?.minutesPerKg ?? 0), 0);

export function capacity(p: Pathway, s: Settings, runs: Run[], day = dayKey(new Date())): { kg: number; trial: boolean } {
  const full = fullKg(p, s);
  const reserved = usingToday(runs, day).filter(r => r.pathwayId === p.id).reduce((a, r) => a + kgOf(r), 0);
  const trial = p.needsTrial && !isProven(p.id, runs);
  return { kg: Math.max(0, (trial ? Math.min(full, p.trialKg) : full) - reserved), trial };
}

/** Weight neither used, reserved in an open job, nor thrown away. */
export function freeKg(lot: Lot, runs: Run[]): number {
  const used = runs.filter(r => r.lotId === lot.id).reduce((a, r) =>
    a + (r.status === "done" ? r.actualKg ?? 0 : r.status === "planned" ? r.plannedKg : 0), 0);
  return Math.max(0, lot.kg - used - (lot.binnedKg ?? 0));
}

const round = (v: number) => Math.floor(v * 10 + 1e-6) / 10;

/** A small team cannot test everything at once. */
export const MAX_TRIALS = 2;

/** Every choice of at most `size` items. */
function choices(ids: string[], size: number): string[][] {
  return ids.reduce<string[][]>((all, id) => [...all, ...all.filter(c => c.length < size).map(c => [...c, id])], [[]]);
}

/** Tries every allowed pair of new routes and keeps the best split. */
function solve(lots: Lot[], runs: Run[], s: Settings, goal: Goal, minutes: number, day: string) {
  const untried = PATHWAYS.filter(p => p.needsTrial && !isProven(p.id, runs)).map(p => p.id);
  const running = new Set(runs.filter(r => r.status === "planned" && untried.includes(r.pathwayId)).map(r => r.pathwayId));
  return choices(untried, Math.max(0, MAX_TRIALS - running.size))
    .map(pick => split(lots, runs, s, goal, minutes, new Set(untried.filter(id => !pick.includes(id))), day))
    .reduce((best, o) => (o.score > best.score + 1e-6 ? o : best));
}

function split(lots: Lot[], runs: Run[], s: Settings, goal: Goal, minutes: number, notToday: Set<string>, day: string) {
  const open = lots.filter(l => l.binnedKg === undefined && freeKg(l, runs) > 0.05);
  const vars = open.flatMap(lot => PATHWAYS.filter(p => !notToday.has(p.id) && fits(lot, p, s).ok)
    .map(p => ({ lot, p, m: moneyPerKg(p, s, lot.disposalPerKg) }))
    .filter(v => goal === "food" || v.m.likely > 0));
  if (!vars.length) return { vars, x: [] as number[], open, score: 0 };
  // "food" follows the waste ladder: people, then animals, then soil. Money only breaks ties.
  const ladder = { same: 1e4, food: 1e4, feed: 1e2, compost: 1 };
  const c = vars.map(v => goal === "money" ? v.m.likely : ladder[v.p.destination] + v.m.likely / 1000);
  const A: number[][] = [], b: number[] = [];
  for (const l of open) { A.push(vars.map(v => +(v.lot === l))); b.push(freeKg(l, runs)); }
  for (const p of PATHWAYS) { A.push(vars.map(v => +(v.p === p))); b.push(capacity(p, s, runs, day).kg); }
  A.push(vars.map(v => v.p.minutesPerKg)); b.push(Math.max(0, minutes));
  const x = maximise(c, A, b).x.map(round);
  return { vars, x, open, score: x.reduce((a, kg, i) => a + kg * c[i], 0) };
}

export function makePlan(lots: Lot[], runs: Run[], s: Settings, goal: Goal, minutes = s.minutesPerDay, day = dayKey(new Date())): Plan {
  const run = (mins: number) => {
    const { vars, x, open } = solve(lots, runs, s, goal, mins, day);
    const sum = (f: (i: number) => number) => x.reduce((a, kg, i) => a + kg * f(i), 0);
    return {
      vars, x, open, kg: sum(() => 1), minutes: sum(i => vars[i].p.minutesPerKg),
      money: { low: sum(i => vars[i].m.low), likely: sum(i => vars[i].m.likely), high: sum(i => vars[i].m.high) }
    };
  };
  const mins = safe(safe(minutes) - bookedMinutes(runs, day)), now = run(mins), more = run(mins + 30);
  return {
    allocations: now.vars.map((v, i) => ({ lotId: v.lot.id, pathwayId: v.p.id, kg: now.x[i], trial: capacity(v.p, s, runs, day).trial }))
      .filter(a => a.kg >= 0.1),
    unusedKg: Math.max(0, now.open.reduce((a, l) => a + freeKg(l, runs), 0) - now.kg),
    minutes: now.minutes, money: now.money,
    moreTime: { kg: Math.max(0, more.kg - now.kg), money: Math.max(0, more.money.likely - now.money.likely) }
  };
}
