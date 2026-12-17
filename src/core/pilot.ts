/**
 * Pilot evidence: did a prevention change lower floor loss, and what did weighed recovery earn over feed?
 * Rules: nothing is filled in. A period without measurements is "pending", not zero.
 * A before/after difference is an association, never proof of cause.
 */
import type { Lot, Run, Settings } from "./types.js";
import { actualMoney } from "./ledger.js";
import { fits, moneyPerKg, pathway } from "./pathways.js";

export interface Measurement { id: string; date: string; producedKg: number; floorKg: number; note?: string }
export interface Intervention { date: string; description: string }
export interface PilotStore { intervention: Intervention | null; measurements: Measurement[] }
export const EMPTY_PILOT: PilotStore = { intervention: null, measurements: [] };

/** Today on this device, as YYYY-MM-DD in local time (a bakery measures by its own clock). */
export const localToday = () => new Date().toLocaleDateString("en-CA");
const realDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

/** Problems with a day's measurement, in plain words. Empty when it can be saved. */
export function checkMeasurement(m: Pick<Measurement, "date" | "producedKg" | "floorKg">, today = localToday()): string[] {
  const out: string[] = [];
  if (!realDate(m.date)) out.push("Enter a real date.");
  else if (m.date > today) out.push("The date is in the future. Record a day after it has been measured.");
  if (!Number.isFinite(m.producedKg) || m.producedKg <= 0) out.push("Enter the kilos baked that day, more than 0.");
  else if (m.producedKg > 100000) out.push("Over 100,000 kg baked in a day. Check the number.");
  if (!Number.isFinite(m.floorKg) || m.floorKg < 0) out.push("Enter the floor loss in kilos, 0 or more.");
  else if (Number.isFinite(m.producedKg) && m.floorKg > m.producedKg) out.push("Floor loss cannot be more than the kilos baked.");
  return out;
}
export function checkIntervention(i: Intervention, today = localToday()): string[] {
  const out: string[] = [];
  if (!realDate(i.date)) out.push("Enter the date the change started.");
  else if (i.date > today) out.push("The change has not started yet. Enter its date once it has.");
  if (i.description.trim().length < 3) out.push("Say what was changed, for example \"catch tray under the slicer\".");
  return out;
}

export interface Period { days: number; producedKg: number; floorKg: number; per100: number | null; from: string; to: string; dailyPer100: number[] }
function period(ms: Measurement[]): Period {
  const sorted = [...ms].sort((a, b) => a.date.localeCompare(b.date));
  const producedKg = sorted.reduce((a, m) => a + m.producedKg, 0), floorKg = sorted.reduce((a, m) => a + m.floorKg, 0);
  return {
    days: sorted.length, producedKg, floorKg, per100: producedKg > 0 ? (100 * floorKg) / producedKg : null,
    from: sorted[0]?.date ?? "", to: sorted.at(-1)?.date ?? "", dailyPer100: sorted.map(m => (100 * m.floorKg) / m.producedKg)
  };
}

/** Seeded generator, so the range is the same every time the page is opened. */
function rng(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** 95% bootstrap range of the change in floor loss per 100 kg: days resampled within each period. */
export function changeRange(before: Measurement[], after: Measurement[], draws = 2000, seed = 11): [number, number] | null {
  if (before.length < MIN_DAYS || after.length < MIN_DAYS) return null;
  const r = rng(seed), ratio = (ms: Measurement[]) => { let p = 0, f = 0; for (let i = 0; i < ms.length; i++) { const m = ms[Math.floor(r() * ms.length)]; p += m.producedKg; f += m.floorKg; } return (100 * f) / p; };
  const d = Array.from({ length: draws }, () => ratio(after) - ratio(before)).sort((a, b) => a - b);
  return [d[Math.floor(0.025 * draws)], d[Math.ceil(0.975 * draws) - 1]];
}
/** Fewer measured days than this in either period: the result is shown as too early to judge. */
export const MIN_DAYS = 7;

export type PilotStatus = "no-change-recorded" | "pending-before" | "pending-after" | "too-early" | "measured";
export interface PilotSummary { status: PilotStatus; before: Period; after: Period; change: number | null; range: [number, number] | null }

export function summarise(p: PilotStore): PilotSummary {
  const at = p.intervention?.date;
  const before = at ? p.measurements.filter(m => m.date < at) : p.measurements, after = at ? p.measurements.filter(m => m.date >= at) : [];
  const b = period(before), a = period(after);
  const change = b.per100 !== null && a.per100 !== null ? a.per100 - b.per100 : null;
  const status: PilotStatus = !at ? "no-change-recorded" : !b.days ? "pending-before" : !a.days ? "pending-after"
    : b.days < MIN_DAYS || a.days < MIN_DAYS ? "too-early" : "measured";
  return { status, before: b, after: a, change, range: status === "measured" ? changeRange(before, after) : null };
}

export interface Recovery {
  jobs: number; kg: number; money: number;
  /** Jobs whose lot could also have been sold as feed: only these are compared with feed. */
  comparedKg: number; comparedMoney: number; feedMoney: number; netOverFeed: number;
  /** Weighed and good, but the lot could never have gone to feed (for example floor contact). */
  notComparableKg: number;
  /** Done but failed, or with no quality result. They are never recovery, but they count against the plan. */
  failedJobs: number; failedKg: number;
  /** Failed jobs whose crumbs could have been sold as feed: their money (usually a cost) and kilos enter the comparison. */
  failedComparedKg: number; failedMoney: number;
  pendingJobs: number;
}

/**
 * Weighed CrumbCycle outcomes only. A job counts as recovered only when it was weighed and marked good.
 * The feed baseline is an estimate: the same kilos at the feed price in the settings, with the same costs.
 * A failed trial on crumbs that could have gone to feed counts against the plan twice over: its own costs,
 * and the feed income those crumbs would have earned. A failed job with no weight is charged its planned kilos.
 */
export function recovery(lots: Lot[], runs: Run[], s: Settings): Recovery {
  const feed = pathway("feed")!;
  const out: Recovery = { jobs: 0, kg: 0, money: 0, comparedKg: 0, comparedMoney: 0, feedMoney: 0, netOverFeed: 0, notComparableKg: 0, failedJobs: 0, failedKg: 0, failedComparedKg: 0, failedMoney: 0, pendingJobs: 0 };
  for (const r of runs) {
    if (r.status === "planned") { out.pendingJobs++; continue; }
    if (r.status !== "done") continue;
    const lot = lots.find(l => l.id === r.lotId);
    if (r.passed !== true) {
      out.failedJobs++;
      const used = r.actualKg ?? r.plannedKg; out.failedKg += used;
      if (lot && fits(lot, feed, s).ok) {
        out.failedComparedKg += used; out.failedMoney += actualMoney(r, lot, s);
        out.feedMoney += used * moneyPerKg(feed, s, lot.disposalPerKg).likely;
      }
      continue;
    }
    if (!lot) continue;
    const kg = r.actualKg ?? 0, got = actualMoney(r, lot, s);
    out.jobs++; out.kg += kg; out.money += got;
    if (fits(lot, feed, s).ok) { out.comparedKg += kg; out.comparedMoney += got; out.feedMoney += kg * moneyPerKg(feed, s, lot.disposalPerKg).likely; }
    else out.notComparableKg += kg;
  }
  out.netOverFeed = out.comparedMoney + out.failedMoney - out.feedMoney;
  return out;
}

/** Simulated pilot for the demo: 21 days before and 21 after a catch tray, from a formula. Never shown as measured. */
export function simulatedPilot(seed = 2026): PilotStore {
  const r = rng(seed), start = Date.UTC(2025, 8, 1), measurements: Measurement[] = [];
  for (let i = 0; i < 42; i++) {
    const date = new Date(start + i * 864e5).toISOString().slice(0, 10), producedKg = Math.round(80 + 30 * r());
    const share = (i < 21 ? 0.0075 : 0.0052) + 0.002 * (r() - 0.5);
    measurements.push({ id: `SIM-${i + 1}`, date, producedKg, floorKg: Math.round(producedKg * share * 100) / 100, note: "Simulated" });
  }
  return { intervention: { date: "2025-09-22", description: "Catch tray fitted under the slicer (simulated)" }, measurements };
}
