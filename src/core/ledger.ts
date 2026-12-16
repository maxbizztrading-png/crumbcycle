import type { Cause, Lot, Run, Settings } from "./types.js";
import { moneyPerKg, pathway } from "./pathways.js";
import { CO2E_PER_KG } from "./sources.js";

/**
 * Simulated and real records are never added together. While the demo runs, only simulated records count;
 * otherwise a bakery's own records are used as soon as it has any.
 */
export function activeRecords(lots: Lot[], runs: Run[], demo = false, started = true) {
  // Same rule as showsSimulated in workspace.ts.
  const simulated = demo || (!lots.some(l => !l.sample) && (lots.some(l => l.sample) || !started));
  return { simulated, lots: lots.filter(l => !!l.sample === simulated), runs: runs.filter(r => !!r.sample === simulated) };
}

/** Money that really happened: cash received, or flour not bought, less cost, plus disposal not paid. */
export function actualMoney(r: Run, lot: Lot, s: Settings): number {
  const p = pathway(r.pathwayId);
  if (r.status !== "done" || !r.actualKg || !p) return 0;
  if (r.money !== undefined) return r.money;
  const m = moneyPerKg(p, s, lot.disposalPerKg);
  // A failed job, or one with no quality result, saved nothing: it costs the work and avoids no disposal.
  if (r.passed !== true) return (r.moneyIn ?? 0) - r.actualKg * m.costPerKg;
  if (p.earns === "sale") return (r.moneyIn ?? 0) + r.actualKg * (lot.disposalPerKg - m.costPerKg);
  return r.actualKg * m.likely;
}

/** Failed product is not counted as waste avoided. */
export const savedKg = (r: Run) => (r.status === "done" && r.passed === true ? r.actualKg ?? 0 : 0);

export function totals(lots: Lot[], runs: Run[], s: Settings) {
  const byId = new Map(lots.map(l => [l.id, l]));
  const mine = runs.filter(r => byId.has(r.lotId));
  const recorded = lots.reduce((a, l) => a + l.kg, 0);
  const kgTo = (d: string[]) => mine.filter(r => d.includes(pathway(r.pathwayId)?.destination ?? "")).reduce((a, r) => a + savedKg(r), 0);
  const food = kgTo(["same", "food"]), feed = kgTo(["feed"]), compost = kgTo(["compost"]);
  const diverted = food + feed + compost;
  const failed = mine.filter(r => r.status === "done" && r.passed !== true).reduce((a, r) => a + (r.actualKg ?? 0), 0);
  const binned = lots.reduce((a, l) => a + (l.binnedKg ?? 0), 0) + failed;
  const planned = mine.filter(r => r.status === "planned").reduce((a, r) => a + r.plannedKg, 0);
  const money = mine.reduce((a, r) => a + actualMoney(r, byId.get(r.lotId)!, s), 0);
  const projected = mine.filter(r => r.status === "planned").reduce((a, r) =>
    a + r.plannedKg * moneyPerKg(pathway(r.pathwayId)!, s, byId.get(r.lotId)!.disposalPerKg).likely, 0);
  const routes = new Map<string, { kg: number; money: number; jobs: number }>();
  for (const r of mine.filter(r => r.status === "done")) {
    const e = routes.get(r.pathwayId) ?? { kg: 0, money: 0, jobs: 0 };
    e.kg += savedKg(r); e.money += actualMoney(r, byId.get(r.lotId)!, s); e.jobs++;
    routes.set(r.pathwayId, e);
  }
  const causes = new Map<Cause, number>();
  for (const l of lots) causes.set(l.cause, (causes.get(l.cause) ?? 0) + l.kg);
  return {
    recorded, food, feed, compost, recovered: food + feed, diverted, binned, planned, money, projected,
    open: Math.max(0, recorded - diverted - binned - planned),
    rate: recorded ? diverted / recorded : 0,
    co2e: diverted * CO2E_PER_KG,
    routes: [...routes].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.kg - a.kg),
    causes: [...causes].map(([cause, kg]) => ({ cause, kg })).sort((a, b) => b.kg - a.kg)
  };
}

const cell = (v: unknown) => {
  let t = String(v ?? "");
  if (typeof v !== "number" && /^[=+\-@\t\r]/.test(t)) t = "'" + t; // spreadsheet formula injection
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export function toCsv(lots: Lot[], runs: Run[], s: Settings): string {
  const head = ["lot", "recorded_at", "product", "waste_type", "lot_kg", "cause", "binned_kg", "route", "status", "planned_kg", "weighed_kg", "result", `money_${s.currency}`, "is_sample"];
  const rows = lots.flatMap(l => {
    const base = [l.id, l.createdAt, l.product, l.type, l.kg, l.cause, l.binnedKg ?? ""];
    const mine = runs.filter(r => r.lotId === l.id);
    const tail = l.sample ? "yes" : "no";
    if (!mine.length) return [[...base, "", "", "", "", "", "", tail]];
    return mine.map(r => [...base, pathway(r.pathwayId)?.name ?? r.pathwayId, r.status, r.plannedKg, r.actualKg ?? "",
      r.passed === undefined ? "" : r.passed ? "good" : "failed", r.status === "done" ? Math.round(actualMoney(r, l, s)) : "", tail]);
  });
  return [head, ...rows].map(r => r.map(cell).join(",")).join("\n");
}
