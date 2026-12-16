import { describe, expect, it } from "vitest";
import fixtures from "./lp-fixtures.json";
import { maximise } from "../src/core/simplex.js";
import { capacity, freeKg, isProven, makePlan, MAX_TRIALS } from "../src/core/plan.js";
import { feasibility, fits, moneyPerKg, pathway, PATHWAYS } from "../src/core/pathways.js";
import { actualMoney, toCsv, totals } from "../src/core/ledger.js";
import { clean, DEFAULTS, sampleData } from "../src/core/sample.js";
import { parseReply, AiReading } from "../src/core/ai.js";
import type { Run } from "../src/core/types.js";

const { lots, runs, settings } = sampleData(new Date("2026-12-15T12:00:00Z"));
const today = lots.find(l => l.id === "S-107")!;

describe("solver", () => it("matches SciPy on 300 random problems", () => {
  for (const f of fixtures) {
    const { x, value } = maximise(f.c, f.A, f.b);
    expect(Math.abs(value - f.value)).toBeLessThan(1e-4);
    f.A.forEach((row, i) => expect(row.reduce((s, a, j) => s + a * x[j], 0)).toBeLessThanOrEqual(f.b[i] + 1e-6));
  }
}));

describe("plan", () => {
  for (const goal of ["food", "money"] as const) it(`respects weight, capacity and time (${goal})`, () => {
    for (const minutes of [0, 10, 45, 300]) {
      const p = makePlan(lots, runs, settings, goal, minutes);
      expect(p.minutes).toBeLessThanOrEqual(minutes + 1e-6);
      expect(p.allocations.reduce((a, x) => a + x.kg, 0)).toBeLessThanOrEqual(10 + 1e-6);
      for (const w of PATHWAYS) expect(p.allocations.filter(a => a.pathwayId === w.id).reduce((a, x) => a + x.kg, 0))
        .toBeLessThanOrEqual(capacity(w, settings, runs).kg + 1e-6);
    }
  });
  it("starts an untried route at trial size and opens it after a good result", () => {
    const p = pathway("dessert")!;
    expect(capacity(p, DEFAULTS, [])).toEqual({ kg: 2, trial: true });
    const good = { id: "x", lotId: "l", pathwayId: "dessert", status: "done", plannedKg: 2, actualKg: 2, passed: true, doneAt: "2026-01-01" } as Run;
    expect(capacity(p, DEFAULTS, [good])).toEqual({ kg: 6, trial: false });
    expect(isProven("dessert", [good, { ...good, id: "y", passed: false, doneAt: "2026-01-02" }])).toBe(false);
  });
  it("never asks for more than two trials at once, counting trials already under way", () => {
    for (const goal of ["food", "money"] as const) {
      const p = makePlan([today], [], settings, goal, 600), first = p.allocations.filter(a => a.trial);
      expect(first).toHaveLength(MAX_TRIALS);
      const busy: Run = { id: "t", lotId: "S-107", pathwayId: first[0].pathwayId, status: "planned", plannedKg: 1, createdAt: "", updatedAt: "" };
      expect(makePlan([today], [busy], settings, goal, 600).allocations.filter(a => a.trial && a.pathwayId !== busy.pathwayId).length).toBeLessThan(MAX_TRIALS);
    }
  });
  it("sends nothing but compost from a mouldy lot", () => {
    const p = makePlan([{ ...today, checks: clean({ mould: "yes" }) }], [], settings, "food", 600);
    expect(p.allocations.map(a => a.pathwayId)).toEqual(["compost"]);
  });
  it("keeps nuts out of a biscuit recipe that does not declare them", () =>
    expect(fits({ ...today, allergens: ["wheat", "nuts"] }, pathway("biscuit")!, settings).ok).toBe(false));
  it("never books the same crumbs twice", () => {
    const r: Run = { id: "n", lotId: "S-107", pathwayId: "feed", status: "planned", plannedKg: 8, createdAt: "", updatedAt: "" };
    expect(freeKg(today, [r])).toBeCloseTo(2);
  });
});

describe("score", () => it("stays within 0 to 100 and never ranks compost above a studied food use", () => {
  for (const p of PATHWAYS) for (const proven of [true, false]) {
    const { score } = feasibility(p, settings, 5, proven);
    expect(score).toBeGreaterThanOrEqual(0); expect(score).toBeLessThanOrEqual(100);
  }
  expect(feasibility(pathway("compost")!, settings, 5, true).score).toBeLessThan(feasibility(pathway("same-rusk")!, settings, 5, false).score);
}));

describe("ledger", () => {
  it("balances: recorded = diverted + binned + planned + open", () => {
    const t = totals(lots, runs, settings);
    expect(t.diverted + t.binned + t.planned + t.open).toBeCloseTo(t.recorded, 6);
    for (const l of lots) expect(runs.filter(r => r.lotId === l.id).reduce((a, r) => a + (r.actualKg ?? 0), 0) + (l.binnedKg ?? 0)).toBeLessThanOrEqual(l.kg + 1e-9);
  });
  it("does not count plans or failed bakes as waste saved", () => {
    const base: Run = { id: "a", lotId: "S-107", pathwayId: "same-rusk", status: "planned", plannedKg: 1, createdAt: "", updatedAt: "" };
    expect(totals([today], [base], settings).diverted).toBe(0);
    const failed: Run = { ...base, status: "done", actualKg: 1, passed: false };
    const t = totals([today], [failed], settings);
    expect(t.diverted).toBe(0); expect(t.binned).toBe(1); expect(t.money).toBeLessThan(0);
  });
  it("works out flour money by hand: 2 kg at 167 + 5 disposal - 4 cost - 4 min at 200/h", () => {
    const r: Run = { id: "a", lotId: "S-107", pathwayId: "same-rusk", status: "done", plannedKg: 2, actualKg: 2, passed: true, createdAt: "", updatedAt: "" };
    expect(actualMoney(r, today, settings)).toBeCloseTo(2 * (167 + 5 - 4 - 4 * 200 / 60), 6);
  });
  it("has a break-even price that really breaks even", () => {
    const p = pathway("dessert")!, m = moneyPerKg(p, settings, 5);
    const at = moneyPerKg(p, { ...settings, prices: { dessert: { low: m.breakEven!, likely: m.breakEven!, high: m.breakEven! } } }, 5);
    expect(at.likely).toBeCloseTo(0, 6);
  });
  it("defuses spreadsheet formulas in the export", () => expect(toCsv([{ ...today, product: "=HYPERLINK(1)" }], [], settings)).toContain("'=HYPERLINK(1)"));
});

describe("AI replies", () => {
  it("reads JSON wrapped in prose and rejects made-up categories", () => {
    expect(parseReply(AiReading, 'Sure: {"isBakeryWaste":true,"hazards":["mould"],"summary":"x"} done').hazards).toEqual(["mould"]);
    expect(() => parseReply(AiReading, '{"isBakeryWaste":true,"hazards":["safe"],"summary":"x"}')).toThrow();
    expect(() => parseReply(AiReading, "no data")).toThrow();
  });
});
