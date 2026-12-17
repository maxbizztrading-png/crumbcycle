/**
 * Regression tests for the final release audit (D1, D2, E1) and the pilot evidence rules (P1–P4) and the post-freeze fixes (G1, G2).
 * Each test name starts with the ID used in docs/AUDIT.md. All records here are invented.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { activeSettings, firstVisit, fromStored, ownBakery, saveSettingsTo, showsSimulated, withSample, type Data } from "../src/core/workspace.js";
import { activeRecords, actualMoney, toCsv } from "../src/core/ledger.js";
import { checkIntervention, checkMeasurement, recovery, simulatedPilot, summarise, type Measurement } from "../src/core/pilot.js";
import { makePlan } from "../src/core/plan.js";
import { assess, CHECK_IDS } from "../src/core/gate.js";
import { fits, moneyPerKg, pathway } from "../src/core/pathways.js";
import type { Allergen, Answer, Condition } from "../src/core/types.js";
import { DEFAULTS, clean } from "../src/core/sample.js";
import type { Lot, Run, Settings } from "../src/core/types.js";

const lot = (o: Partial<Lot> = {}): Lot => ({
  id: "L1", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z", product: "Plain rusk", type: "rusk_crumbs", kg: 10,
  condition: "dry", ageDays: 0, checks: clean(), allergens: ["wheat"], flavour: "plain", cause: "slicing", disposalPerKg: 5,
  location: "", note: "", filledBy: "person", ...o
});
const run = (o: Partial<Run>): Run => ({ id: "J1", lotId: "L1", pathwayId: "dessert", createdAt: "", updatedAt: "", plannedKg: 2, actualKg: 2, status: "done", passed: true, ...o });
const own: Settings = { ...DEFAULTS, bakery: "Real bakery", flourPrice: 190, ruskAllergens: ["wheat"], minutesPerDay: 45, demand: { ...DEFAULTS.demand, dessert: 3 }, prices: { feed: { low: 50, likely: 55, high: 60 } }, updatedAt: "2026-12-01T00:00:00Z" };
const started = (): Data => ({ ...firstVisit(), lots: [lot({ id: "R1" })], runs: [], settings: own, started: true });

describe("release audit", () => {
  it("D1 leaving the demo with Start with my own bakery removes simulated records and leaves the simulated workspace", () => {
    const inDemo = withSample(started());
    expect(showsSimulated(inDemo, true)).toBe(true);
    const after = ownBakery(inDemo);
    expect(after.lots.every(l => !l.sample) && after.runs.every(r => !r.sample)).toBe(true);
    // With the demo ended (the store ends it in the same step), the bakery's own workspace is shown, even with no lots yet.
    expect(showsSimulated(after, false)).toBe(false);
    expect(showsSimulated({ ...after, lots: [] }, false)).toBe(false);
    expect(after.started).toBe(true);
  });

  it("D2 settings edited in the demo never reach the bakery's own settings, in either direction", () => {
    let d = withSample(started());
    const demoEdit: Settings = { ...activeSettings(d, true), flourPrice: 999, minutesPerDay: 240, biscuitAllergens: ["wheat", "milk", "egg", "nuts"], ruskAllergens: ["wheat", "egg", "nuts"], demand: { ...DEFAULTS.demand, dessert: 500 }, prices: { feed: { low: 1, likely: 2, high: 3 } } };
    d = saveSettingsTo(d, true, demoEdit);
    expect(d.demoSettings.flourPrice).toBe(999);
    expect(d.settings).toEqual(own);
    d = ownBakery(d);
    expect(activeSettings(d, false)).toEqual(own);
    // Editing the bakery's own settings leaves the demo's alone, and a new demo starts from fresh simulated settings.
    d = saveSettingsTo(d, false, { ...own, flourPrice: 200 });
    expect(d.settings.flourPrice).toBe(200);
    const again = withSample(d);
    expect(again.settings.flourPrice).toBe(200);
    expect(activeSettings(again, true).flourPrice).not.toBe(999);
    // The plan in each workspace uses that workspace's limits.
    const realPlan = makePlan([lot({ id: "R2", kg: 30 })], [], activeSettings(again, false), "money");
    expect(realPlan.allocations.filter(a => a.pathwayId === "dessert").reduce((a, x) => a + x.kg, 0)).toBeLessThanOrEqual(3 + 1e-9);
  });

  it("D2 an older save with one settings object is split without losing the bakery's own settings", () => {
    const realOld = fromStored({ lots: [lot()], runs: [], settings: own, started: true } as never);
    expect(realOld.settings).toEqual(own);
    expect(realOld.demoSettings.bakery).toMatch(/Simulated/);
    const demoOld = fromStored({ lots: [], runs: [], settings: { ...own, bakery: "Simulated bakery, Karachi" }, started: false } as never);
    expect(demoOld.demoSettings.bakery).toMatch(/Simulated/);
    expect(demoOld.settings.bakery).toBe("My bakery");
  });

  it("E1 the records list and CSV hold one workspace only", () => {
    const lots = [lot({ id: "S", sample: true }), lot({ id: "R" })], runs = [run({ id: "a", lotId: "S", sample: true }), run({ id: "b", lotId: "R" })];
    const real = activeRecords(lots, runs, false), sim = activeRecords(lots, runs, true);
    const realCsv = toCsv(real.lots, real.runs, DEFAULTS), simCsv = toCsv(sim.lots, sim.runs, DEFAULTS);
    expect(realCsv).toContain("\nR,"); expect(realCsv).not.toContain("\nS,"); expect(realCsv).not.toMatch(/,yes$/m);
    expect(simCsv).toContain("\nS,"); expect(simCsv).not.toContain("\nR,");
  });

  it("P1 pilot: missing periods stay pending and nothing is filled in", () => {
    const ms: Measurement[] = [{ id: "a", date: "2026-11-01", producedKg: 100, floorKg: 0.8 }];
    expect(summarise({ intervention: null, measurements: ms }).status).toBe("no-change-recorded");
    const s = summarise({ intervention: { date: "2026-11-10", description: "Catch tray" }, measurements: ms });
    expect(s.status).toBe("pending-after"); expect(s.after.days).toBe(0); expect(s.after.per100).toBeNull(); expect(s.change).toBeNull(); expect(s.range).toBeNull();
    expect(summarise({ intervention: { date: "2026-10-01", description: "Catch tray" }, measurements: ms }).status).toBe("pending-before");
  });

  it("P2 pilot: floor loss is normalised per 100 kg baked, with a range only once each side has enough days", () => {
    const day = (i: number, produced: number, floor: number): Measurement => ({ id: String(i), date: `2026-11-${String(i).padStart(2, "0")}`, producedKg: produced, floorKg: floor });
    const ms = [...Array.from({ length: 7 }, (_, i) => day(i + 1, 100, 1)), ...Array.from({ length: 7 }, (_, i) => day(i + 11, 200, 1))];
    const s = summarise({ intervention: { date: "2026-11-10", description: "Catch tray" }, measurements: ms });
    expect(s.before.per100).toBeCloseTo(1); expect(s.after.per100).toBeCloseTo(0.5); expect(s.change).toBeCloseTo(-0.5);
    expect(s.status).toBe("measured"); expect(s.range![0]).toBeLessThanOrEqual(s.change!); expect(s.range![1]).toBeGreaterThanOrEqual(s.change!);
    expect(summarise({ intervention: { date: "2026-11-10", description: "x" }, measurements: ms.slice(3) }).status).toBe("too-early");
    expect(checkMeasurement({ date: "2026-02-30", producedKg: 100, floorKg: 1 })).not.toHaveLength(0);
    expect(checkMeasurement({ date: "2026-11-01", producedKg: 10, floorKg: 11 })).not.toHaveLength(0);
    expect(checkMeasurement({ date: "2099-01-01", producedKg: 10, floorKg: 1 }, "2026-12-17")).not.toHaveLength(0);
    expect(checkIntervention({ date: "2026-11-01", description: "" })).not.toHaveLength(0);
  });

  it("P3 pilot: only weighed, approved jobs count, and only feed-eligible lots are compared with feed", () => {
    const lots = [lot({ id: "A" }), lot({ id: "F", checks: clean({ floor: "yes" }) })];
    const runs = [run({ id: "1", lotId: "A", actualKg: 2 }), run({ id: "2", lotId: "A", passed: undefined }), run({ id: "3", lotId: "A", passed: false }),
      run({ id: "4", lotId: "A", status: "planned", actualKg: undefined }), run({ id: "5", lotId: "F", pathwayId: "compost", actualKg: 1 })];
    const r = recovery(lots, runs, own);
    expect(r.jobs).toBe(2); expect(r.kg).toBe(3); expect(r.failedJobs).toBe(2); expect(r.pendingJobs).toBe(1);
    expect(r.comparedKg).toBe(2); expect(r.notComparableKg).toBe(1);
    expect(r.netOverFeed).toBeCloseTo(r.comparedMoney + r.failedMoney - r.feedMoney);
    expect(recovery(lots, [], own).jobs).toBe(0);
  });

  it("G1 pilot: a failed trial counts against the plan, with its costs and the feed income its crumbs gave up", () => {
    const feedLikely = moneyPerKg(pathway("feed")!, own, 5).likely;
    const good = run({ id: "1", lotId: "A", actualKg: 2 }), failed = run({ id: "2", lotId: "A", actualKg: 1, passed: false, pathwayId: "biscuit" });
    const lots = [lot({ id: "A" }), lot({ id: "F", checks: clean({ floor: "yes" }) })];
    const failedFloor = run({ id: "3", lotId: "F", pathwayId: "compost", actualKg: 1, passed: false });
    const r = recovery(lots, [good, failed, failedFloor], own);
    const goodMoney = actualMoney(good, lots[0], own), failedMoney = actualMoney(failed, lots[0], own);
    expect(failedMoney).toBeLessThan(0);
    // Only the feed-eligible failure is compared: feed was never an option for floor-contact crumbs.
    expect(r.failedJobs).toBe(2); expect(r.failedComparedKg).toBe(1); expect(r.failedMoney).toBeCloseTo(failedMoney);
    expect(r.feedMoney).toBeCloseTo(3 * feedLikely);
    expect(r.netOverFeed).toBeCloseTo(goodMoney + failedMoney - 3 * feedLikely);
    // Recovery itself still counts only the good job.
    expect(r.jobs).toBe(1); expect(r.kg).toBe(2);
  });

  it("G2 layout: the judge demo card's label is not pulled under its heading", () => {
    const css = readFileSync(join(__dirname, "../src/ui/style.css"), "utf8");
    const margin = (sel: string) => { const m = css.match(new RegExp(`(^|\\n|\\})\\s*${sel.replace(/\./g, "\\.")}\\s*\\{([^}]*)\\}`)); const v = m?.[2].match(/margin-bottom:\s*(-?[\d.]+)px/); return v ? Number(v[1]) : null; };
    // Elsewhere the label sits above a grid gap, which its negative margin tightens.
    expect(margin(".crumbline")).toBeLessThan(0);
    // In the demo card it sits in a plain block, so the margin there must not be negative.
    expect(margin(".democard .crumbline")).not.toBeNull();
    expect(margin(".democard .crumbline")!).toBeGreaterThanOrEqual(0);
  });

  it("P4 pilot: the simulated pilot is labelled simulated and repeatable", () => {
    const a = simulatedPilot(), b = simulatedPilot();
    expect(a).toEqual(b);
    expect(a.intervention!.description).toMatch(/simulated/i);
    expect(a.measurements.every(m => m.id.startsWith("SIM-") && m.note === "Simulated")).toBe(true);
  });

  it("S1 safety overrides every recommendation: across 2,000 random lots the planner only uses routes the gate leaves open", () => {
    let seed = 99; const r = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
    const answers: Answer[] = ["no", "no", "no", "yes", "unsure"], conds: Condition[] = ["dry", "soft", "damp"], alls: Allergen[] = ["wheat", "milk", "egg", "nuts", "sesame", "soy"];
    let checked = 0;
    for (let i = 0; i < 2000; i++) {
      const checks = Object.fromEntries(CHECK_IDS.map(id => [id, pick(answers)])) as ReturnType<typeof clean>;
      const l = lot({ id: "X" + i, kg: 1 + Math.round(r() * 20), condition: pick(conds), ageDays: Math.floor(r() * 12), checks, allergens: alls.filter(() => r() < 0.3) });
      const g = assess(l);
      for (const goal of ["food", "money"] as const) for (const a of makePlan([l], [], DEFAULTS, goal).allocations) {
        const p = pathway(a.pathwayId)!;
        expect(g.status).not.toBe("hold");
        expect(g.open).toContain(p.destination);
        expect(fits(l, p, DEFAULTS).ok).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(500);
  });
});
