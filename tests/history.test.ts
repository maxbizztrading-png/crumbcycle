import { describe, expect, it } from "vitest";
import { EXPECTED_COLUMNS, bySeason, mergeDays, parseCsv, parseHistory, preventionEstimate, reconcile, totals } from "../src/core/history.js";
import { MODELS, holdout, leastSquares, rolling, toPoints } from "../src/core/forecast.js";

/** Invented rows for tests only. They are not any bakery's real records. */
function row(date: string, o: Partial<Record<string, number | string>> = {}) {
  const v: Record<string, number | string> = { Date: date, Company: "Test bakery", Season_Condition: "Dry", Ambient_Humidity_Pct: 40, Production_Kg: 50, Total_Crumbs_Kg: 2.2, Usable_Crumbs_Kg: 1.8, Floor_Waste_Unusable_Kg: 0.4, Buyer_Rate_Per_Kg: 80, Sold_Kg: 0, Accumulated_Stock_Kg: 0, Notes: "invented, test only", ...o };
  v.Day_of_Week ??= ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(`${date}T00:00:00Z`).getUTCDay()];
  v.Crumb_Rate_Pct ??= Math.round(10000 * (v.Total_Crumbs_Kg as number) / (v.Production_Kg as number)) / 100;
  v.Daily_Potential_Value ??= Math.round(100 * (v.Usable_Crumbs_Kg as number) * (v.Buyer_Rate_Per_Kg as number)) / 100;
  v.Sales_Revenue ??= Math.round(100 * (v.Sold_Kg as number) * (v.Buyer_Rate_Per_Kg as number)) / 100;
  return EXPECTED_COLUMNS.map(c => { const s = String(v[c]); return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",");
}
const csv = (...rows: string[]) => [EXPECTED_COLUMNS.join(","), ...rows].join("\r\n") + "\r\n";
const good = csv(
  row("2026-12-13", { Accumulated_Stock_Kg: 1.8 }),
  row("2026-12-14", { Sold_Kg: 3.6, Accumulated_Stock_Kg: 0 }),
  row("2026-12-15", { Accumulated_Stock_Kg: 1.8, Notes: 'Says "dry", kept' })
);

describe("history import", () => {
  it("reads quoted fields, CRLF and a byte order mark", () => {
    expect(parseCsv('﻿a,b\r\n"x, ""y""",2\r\n')).toEqual([["a", "b"], ['x, "y"', "2"]]);
  });
  it("accepts consistent records with no issues", () => {
    const p = parseHistory(good);
    expect(p.days).toHaveLength(3); expect(p.issues).toEqual([]); expect(p.days[2].notes).toBe('Says "dry", kept');
  });
  it("refuses a file without the expected columns", () => {
    const p = parseHistory("Date,Kg\n2026-12-15,3\n");
    expect(p.days).toHaveLength(0); expect(p.issues[0].level).toBe("error");
  });
  it("keeps only the first record when a date repeats", () => {
    const p = parseHistory(csv(row("2026-12-14", { Sold_Kg: 1.8 }), row("2026-12-15"), row("2026-12-15", { Production_Kg: 99 })));
    expect(p.days.map(d => d.date)).toEqual(["2026-12-14", "2026-12-15"]);
    expect(p.duplicates).toEqual(["2026-12-15"]); expect(p.days[1].productionKg).toBe(50);
  });
  it("flags arithmetic, weekday, stock and gap problems without changing the figures", () => {
    const p = parseHistory(csv(row("2026-12-10", { Usable_Crumbs_Kg: 1.5, Day_of_Week: "Monday", Sold_Kg: 9, Sales_Revenue: 5 }), row("2026-12-13")));
    const text = p.issues.map(i => i.text).join(" | ");
    for (const s of ["does not equal total", "is a Thursday", "Revenue should be", "Sold 9 kg", "Stock should be", "2 missing days"]) expect(text).toContain(s);
    expect(p.days[0].usableKg).toBe(1.5);
  });
  it("leaves out rows with unreadable numbers or dates", () => {
    const p = parseHistory(csv(row("2026-12-14", { Production_Kg: "fifty" }), row("2026-13-01"), row("2026-12-15", { Accumulated_Stock_Kg: 1.8 })));
    expect(p.days.map(d => d.date)).toEqual(["2026-12-15"]); expect(p.issues.filter(i => i.level === "error")).toHaveLength(2);
  });
  it("never doubles a day when the same file is imported twice", () => {
    const first = mergeDays([], parseHistory(good).days);
    const again = mergeDays(first.days, parseHistory(good).days);
    expect(again.days).toHaveLength(3); expect(again).toMatchObject({ added: 0, replaced: 0, unchanged: 3 });
    const fixed = mergeDays(again.days, parseHistory(csv(row("2026-12-15", { Production_Kg: 55, Crumb_Rate_Pct: 4, Accumulated_Stock_Kg: 1.8 }))).days);
    expect(fixed.days).toHaveLength(3); expect(fixed.replaced).toBe(1);
  });
});

describe("history figures", () => {
  const days = parseHistory(csv(
    row("2026-12-01", { Season_Condition: "Humid", Production_Kg: 100, Total_Crumbs_Kg: 5, Usable_Crumbs_Kg: 3, Floor_Waste_Unusable_Kg: 2, Accumulated_Stock_Kg: 3 }),
    ...Array.from({ length: 7 }, (_, i) => row(`2026-12-0${i + 2}`, { Season_Condition: "Dry", Production_Kg: 100, Total_Crumbs_Kg: 4, Usable_Crumbs_Kg: 3, Floor_Waste_Unusable_Kg: 1, Sold_Kg: i === 6 ? 24 : 0, Accumulated_Stock_Kg: i === 6 ? 0 : 3 * (i + 2) }))
  )).days;
  it("totals and normalises floor loss by production", () => {
    const t = totals(days);
    expect(t.productionKg).toBe(800); expect(t.floorKg).toBe(9); expect(t.floorPer100).toBeCloseTo(1.125); expect(t.soldSharePct).toBe(100);
    expect(bySeason(days).map(s => [s.season, s.floorPer100])).toEqual([["Humid", 2], ["Dry", 1]]);
  });
  it("reconciles stock", () => expect(reconcile(days)).toMatchObject({ computedClosingKg: 0, recordedClosingKg: 0, differenceKg: 0 }));
  it("estimates avoidable floor loss only from seasons with a week of records", () => {
    const e = preventionEstimate(days)!;
    expect(e.bestSeason).toBe("Dry"); expect(e.avoidableKg).toBeCloseTo(1); expect(e.valueAtFeedPrice).toBeCloseTo(80);
  });
});

describe("forecast experiment", () => {
  it("recovers known coefficients", () => {
    const X = [[1, 2], [2, 1], [3, 5], [4, 3]], y = X.map(([a, b]) => 2 * a - 0.5 * b);
    leastSquares(X, y)!.forEach((w, i) => expect(w).toBeCloseTo([2, -0.5][i]));
  });
  // Invented series: crumbs = production × (3% + 4% × humidity).
  const days = Array.from({ length: 60 }, (_, i) => {
    const p = 45 + (i * 7) % 21, h = 30 + (i * 13) % 50, c = p * (0.03 + 0.04 * h / 100);
    return { date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), productionKg: p, humidityPct: h, totalCrumbsKg: c, floorKg: c / 4 } as never;
  });
  const pts = toPoints(days, "totalCrumbsKg");
  it("splits by time with no overlap", () => {
    const h = holdout(pts)!;
    expect(h.train.to < h.test.from).toBe(true); expect(h.train.days + h.test.days).toBe(60);
  });
  it("beats the historical average when the pattern is real, and the baseline scores zero skill", () => {
    const h = holdout(pts)!;
    const s = Object.fromEntries(h.scores.map(x => [x.id, x]));
    expect(s.average.skill).toBe(0); expect(s.humidity.mae).toBeLessThan(1e-6); expect(s.humidity.skill).toBeGreaterThan(0.9);
  });
  it("rolling origin uses only earlier days", () => {
    const r = rolling(pts)!;
    expect(r.days).toBe(32); expect(r.firstTestDate).toBe(pts[28].date); expect(r.scores).toHaveLength(MODELS.length);
  });
});
