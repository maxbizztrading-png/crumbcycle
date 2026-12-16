/**
 * Regression tests for the defects found in the December 2026 audit.
 * Each test name starts with the defect ID used in docs/AUDIT.md. All records here are invented.
 */
import { describe, expect, it } from "vitest";
import { PATHWAYS, fits, pathway, moneyPerKg } from "../src/core/pathways.js";
import { assess } from "../src/core/gate.js";
import { addHazards, cautious } from "../src/core/ai.js";
import { bookedMinutes, capacity, dayKey, makePlan } from "../src/core/plan.js";
import { activeRecords, actualMoney, savedKg, totals } from "../src/core/ledger.js";
import { readNote } from "../src/core/reader.js";
import { EXPECTED_COLUMNS, parseHistory } from "../src/core/history.js";
import { MODELS, holdout, rolling, skillRange, toPoints, type Point } from "../src/core/forecast.js";
import { DEFAULTS, clean } from "../src/core/sample.js";
import type { Lot, Run } from "../src/core/types.js";

const lot = (o: Partial<Lot> = {}): Lot => ({
  id: "L1", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z", product: "Plain rusk", type: "rusk_crumbs", kg: 10,
  condition: "dry", ageDays: 0, checks: clean(), allergens: ["wheat"], flavour: "plain", cause: "slicing", disposalPerKg: 5,
  location: "", note: "", filledBy: "person", ...o
});
const run = (o: Partial<Run>): Run => ({ id: "J1", lotId: "L1", pathwayId: "feed", createdAt: "", updatedAt: "", plannedKg: 2, actualKg: 2, status: "done", passed: true, ...o });

describe("audit regressions", () => {
  it("A1 safety: crumbs with an allergen the rusk recipe does not declare never go back into rusk dough", () => {
    const nutty = lot({ product: "Cake rusk", allergens: ["wheat", "egg", "nuts"] });
    const v = fits(nutty, pathway("same-rusk")!, DEFAULTS);
    expect(v.ok).toBe(false); expect(v.reason).toMatch(/nuts/);
    expect(fits(lot(), pathway("same-rusk")!, DEFAULTS).ok).toBe(true);
    const plan = makePlan([nutty], [], DEFAULTS, "food");
    expect(plan.allocations.some(a => a.pathwayId === "same-rusk")).toBe(false);
  });

  it("A2 ledger: a failed sale job costs the work and earns no disposal saving", () => {
    const cost = moneyPerKg(pathway("dessert")!, DEFAULTS, 5).costPerKg;
    expect(actualMoney(run({ pathwayId: "dessert", passed: false, moneyIn: 0 }), lot(), DEFAULTS)).toBeCloseTo(-2 * cost);
    expect(actualMoney(run({ pathwayId: "dessert", passed: false, moneyIn: 50 }), lot(), DEFAULTS)).toBeCloseTo(50 - 2 * cost);
  });

  it("A3 ledger: a finished job keeps the money worked out when it was finished", () => {
    const r = run({ pathwayId: "same-rusk", money: 309.33 });
    expect(actualMoney(r, lot(), DEFAULTS)).toBe(309.33);
    expect(actualMoney(r, lot(), { ...DEFAULTS, flourPrice: 400 })).toBe(309.33);
  });

  it("A4 planner: a blank or broken setting shrinks a limit to zero instead of removing it", () => {
    const broken = { ...DEFAULTS, ruskPct: NaN, biscuitFlourKg: -5, minutesPerDay: NaN, demand: { dessert: NaN } };
    const plan = makePlan([lot()], [], broken, "food");
    for (const id of ["same-rusk", "biscuit", "dessert"]) expect(plan.allocations.find(a => a.pathwayId === id)).toBeUndefined();
    expect(plan.allocations).toHaveLength(0); // no time given, so nothing can be planned
    for (const a of makePlan([lot()], [], { ...broken, minutesPerDay: 60 }, "food").allocations) expect(Number.isFinite(a.kg)).toBe(true);
  });

  it("A5 reader: a thousands comma is read as thousands, a decimal comma as a decimal", () => {
    expect(readNote("1,000 g rusk crumbs").kg).toBe(1);
    expect(readNote("1,5 kg rusk crumbs").kg).toBe(1.5);
    expect(readNote("2,500 grams bread").kg).toBe(2.5);
  });

  it("A6 import: a date that does not exist is refused, not moved to another day", () => {
    const row = (d: string) => EXPECTED_COLUMNS.map(c => c === "Date" ? d : c === "Day_of_Week" ? "Monday" : /Company|Season|Notes/.test(c) ? "x" : "1").join(",");
    for (const d of ["2026-02-30", "2026-04-31", "2026-02-29"]) {
      const p = parseHistory([EXPECTED_COLUMNS.join(","), row(d)].join("\n"));
      expect(p.days).toHaveLength(0);
      expect(p.issues.some(i => /Date does not exist/.test(i.text))).toBe(true);
    }
    expect(parseHistory([EXPECTED_COLUMNS.join(","), row("2028-02-29")].join("\n")).days).toHaveLength(1);
  });
});

describe("forecast has no future-data leakage", () => {
  // Invented series: crumbs = baking × (3% + 4% × humidity), humidity follows a slow wave.
  const days = Array.from({ length: 80 }, (_, i) => {
    const p = 45 + (i * 7) % 21, h = 50 + 25 * Math.sin(i / 6), c = p * (0.03 + 0.04 * h / 100);
    return { date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), productionKg: p, humidityPct: h, totalCrumbsKg: c, floorKg: c / 4 } as never;
  });
  const pts = toPoints(days, "totalCrumbsKg");
  const change = (at: number, f: (p: Point) => Point) => pts.map((p, i) => (i === at ? f(p) : p));

  it("F1 holdout: changing test-day outcomes never changes a prediction", () => {
    const a = holdout(pts)!, b = holdout(pts.map((p, i) => (i >= 56 ? { ...p, y: p.y * 9 } : p)))!;
    expect(b.series.map(r => MODELS.map(m => r[m.id]))).toEqual(a.series.map(r => MODELS.map(m => r[m.id])));
  });

  it("F2 rolling: changing one day's outcome never changes the prediction for that day or any earlier day", () => {
    const a = rolling(pts)!, at = 50, b = rolling(change(at, p => ({ ...p, y: p.y * 9 })))!;
    const upTo = at - 28; // series index of that day
    for (let i = 0; i <= upTo; i++) for (const m of MODELS) expect(b.series[i][m.id]).toBe(a.series[i][m.id]);
    expect(b.series[upTo + 1].average).not.toBe(a.series[upTo + 1].average);
  });

  it("F3 advance forecast: the same day's humidity is never used, only the humidity known before it", () => {
    const lagged = MODELS.find(m => m.id === "lagged")!, f = lagged.fit(pts.slice(0, 50));
    const day = pts[60];
    expect(day.lastHumidityPct).toBe(pts[59].humidityPct);
    expect(f({ ...day, humidityPct: 999 })).toBe(f(day));
    expect(f({ ...day, lastHumidityPct: day.lastHumidityPct + 20 })).not.toBe(f(day));
    expect(Number.isNaN(pts[0].lastHumidityPct)).toBe(true);
  });

  it("F4 every method is labelled, and both baselines are present", () => {
    expect(MODELS.filter(m => m.kind === "baseline").map(m => m.id)).toEqual(["average", "rate"]);
    expect(MODELS.find(m => m.id === "humidity")!.kind).toBe("conditional");
    const s = holdout(pts)!.scores;
    expect(s.find(x => x.id === "average")!.skill).toBe(0); expect(s.find(x => x.id === "rate")!.skillVsRate).toBe(0);
  });

  it("F5 uncertainty: the bootstrap range contains the point estimate and is repeatable", () => {
    const a = Array.from({ length: 30 }, (_, i) => Math.sin(i) * 0.1), b = Array.from({ length: 30 }, (_, i) => Math.cos(i) * 0.3 + 0.2);
    const r = skillRange(a, b), point = 1 - a.reduce((s, v) => s + Math.abs(v), 0) / b.reduce((s, v) => s + Math.abs(v), 0);
    expect(r[0]).toBeLessThanOrEqual(point); expect(r[1]).toBeGreaterThanOrEqual(point);
    expect(skillRange(a, b)).toEqual(r);
  });
});

describe("release blockers and second audit", () => {
  it("B1 reader: a note with several weights fills in none, and asks a person", () => {
    const d = readNote("60 kg production, 3 kg total rusk crumbs, 2.6 kg clean dry and 0.4 kg fell on floor.");
    expect(d.kg).toBeUndefined(); expect(d.quantities).toEqual([60, 3, 2.6, 0.4]); expect(d.hazards).toContain("floor");
    expect(readNote("10 kilo rusk crumbs, sukha").kg).toBe(10);
    expect(readNote("5 kg rusk crumbs, 5 kg again").kg).toBe(5);
  });

  it("B2 safety: anything that touched the floor goes to compost only, never food, rework or feed", () => {
    const floor = lot({ kg: 0.4, checks: clean({ floor: "yes" }) });
    const g = assess(floor);
    expect(g.status).toBe("compost"); expect(g.open).toEqual(["compost"]);
    for (const id of ["same-rusk", "biscuit", "dessert", "feed"]) expect(fits(floor, pathway(id)!, DEFAULTS).ok).toBe(false);
    expect(makePlan([floor], [], DEFAULTS, "food").allocations.map(a => a.pathwayId)).toEqual(["compost"]);
  });

  it("C1 hold: a lot with an unanswered check gets no route, so it can be neither planned nor sent to a job", () => {
    const held = lot({ checks: clean({ reworked: "unsure" }) });
    expect(assess(held).status).toBe("hold");
    for (const p of PATHWAYS) expect(fits(held, p, DEFAULTS).ok).toBe(false);
    expect(makePlan([held], [], DEFAULTS, "food").allocations).toHaveLength(0);
  });

  it("C2 limits: jobs finished today use up the daily capacity and time, so planning again cannot exceed them", () => {
    const now = new Date().toISOString(), day = dayKey(now);
    const proven = run({ id: "P", lotId: "old", pathwayId: "same-rusk", doneAt: "2026-01-01T09:00:00Z", actualKg: 1, passed: true });
    const done = run({ id: "D", pathwayId: "same-rusk", actualKg: 1.2, plannedKg: 1.2, doneAt: now });
    expect(capacity(pathway("same-rusk")!, DEFAULTS, [proven], day).kg).toBeCloseTo(1.2);
    expect(capacity(pathway("same-rusk")!, DEFAULTS, [proven, done], day).kg).toBe(0);
    expect(capacity(pathway("same-rusk")!, DEFAULTS, [proven, { ...done, doneAt: "2026-01-02T09:00:00Z" }], day).kg).toBeCloseTo(1.2);
    // Plan, finish, plan again, three times: the day's total never goes over the limits.
    const lots = [lot({ id: "A", kg: 30 })]; let runs: Run[] = [proven];
    for (let round = 0; round < 3; round++) {
      const p = makePlan(lots, runs, DEFAULTS, "food", 60, day);
      runs = [...runs, ...p.allocations.map((a, i) => run({ id: "R" + round + "-" + i, lotId: a.lotId, pathwayId: a.pathwayId, plannedKg: a.kg, actualKg: a.kg, status: "done", passed: true, doneAt: now }))];
    }
    const used = (id: string) => runs.filter(r => r.pathwayId === id && r.doneAt === now).reduce((a, r) => a + (r.actualKg ?? 0), 0);
    expect(used("same-rusk")).toBeLessThanOrEqual(1.2 + 1e-9);
    expect(bookedMinutes(runs.filter(r => r.doneAt === now), day)).toBeLessThanOrEqual(60 + 0.5);
  });

  it("C3 AI and the note reader can make condition and age more cautious, never less", () => {
    expect(cautious({ condition: "damp", ageDays: 5 }, { condition: "dry", ageDays: 0 })).toEqual({ condition: "damp", ageDays: 5 });
    expect(cautious({ condition: "dry", ageDays: 0 }, { condition: "soft", ageDays: 3 })).toEqual({ condition: "soft", ageDays: 3 });
    expect(cautious({ condition: "", ageDays: undefined }, { condition: "dry", ageDays: 1 })).toEqual({ condition: "dry", ageDays: 1 });
    expect(addHazards(clean({ mould: "yes" }), [])).toMatchObject({ mould: "yes" });
  });

  it("C4 a finished job with no quality result is not counted as recovered", () => {
    const r = run({ pathwayId: "dessert", passed: undefined, moneyIn: 0 });
    expect(savedKg(r)).toBe(0);
    const t = totals([lot({ kg: 2, binnedKg: 0 })], [r], DEFAULTS);
    expect(t.diverted).toBe(0); expect(t.binned).toBe(2); expect(t.money).toBeLessThan(0);
  });

  it("C5 simulated and real records are never added together", () => {
    const sim = lot({ id: "S", sample: true }), real = lot({ id: "R" });
    const runs = [run({ id: "a", lotId: "S", sample: true }), run({ id: "b", lotId: "R" })];
    expect(activeRecords([sim, real], runs).lots.map(l => l.id)).toEqual(["R"]);
    expect(activeRecords([sim, real], runs).runs.map(r => r.id)).toEqual(["b"]);
    expect(activeRecords([sim, real], runs, true).lots.map(l => l.id)).toEqual(["S"]);
    expect(activeRecords([sim], [runs[0]]).simulated).toBe(true);
  });

  it("C6 no estimate is called an advance forecast while it uses the recorded baking of the day", () => {
    for (const m of MODELS) expect(m.kind as string).not.toBe("advance");
    const g = MODELS.find(m => m.id === "lagged")!;
    expect(g.kind).toBe("given-baking"); expect(g.uses).toMatch(/recorded baking/);
  });
});
