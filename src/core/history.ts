/**
 * Daily records a bakery kept before using CrumbCycle.
 *
 * These are the owner's own figures. CrumbCycle did not weigh them, and nothing
 * here may be counted as waste CrumbCycle saved. The original file is kept
 * byte for byte so its provenance can always be checked.
 */

export interface DayRecord {
  date: string;
  weekday: string;
  company: string;
  season: string;
  humidityPct: number;
  productionKg: number;
  totalCrumbsKg: number;
  usableKg: number;
  floorKg: number;
  crumbRatePct: number;
  buyerRatePerKg: number;
  potentialValue: number;
  soldKg: number;
  stockKg: number;
  revenue: number;
  notes: string;
}

export interface Issue { row: number; date?: string; level: "error" | "warning"; text: string }
export interface Parsed { days: DayRecord[]; issues: Issue[]; duplicates: string[]; rowsRead: number }

export interface Provenance {
  fileName: string;
  sha256: string;
  bytes: number;
  importedAt: string;
  /** Who supplied the figures and how they were measured. Never upgraded to "measured by CrumbCycle". */
  source: "owner-supplied records, not weighed through CrumbCycle";
}
/** Every imported file is kept exactly as it was read, with where it came from. */
export interface HistoryStore { files: { provenance: Provenance; raw: string }[]; days: DayRecord[] }

const COLUMNS: [keyof DayRecord, string, "text" | "number"][] = [
  ["date", "Date", "text"], ["weekday", "Day_of_Week", "text"], ["company", "Company", "text"], ["season", "Season_Condition", "text"],
  ["humidityPct", "Ambient_Humidity_Pct", "number"], ["productionKg", "Production_Kg", "number"], ["totalCrumbsKg", "Total_Crumbs_Kg", "number"],
  ["usableKg", "Usable_Crumbs_Kg", "number"], ["floorKg", "Floor_Waste_Unusable_Kg", "number"], ["crumbRatePct", "Crumb_Rate_Pct", "number"],
  ["buyerRatePerKg", "Buyer_Rate_Per_Kg", "number"], ["potentialValue", "Daily_Potential_Value", "number"], ["soldKg", "Sold_Kg", "number"],
  ["stockKg", "Accumulated_Stock_Kg", "number"], ["revenue", "Sales_Revenue", "number"], ["notes", "Notes", "text"]
];
export const EXPECTED_COLUMNS = COLUMNS.map(c => c[1]);

/** Figures in the file are rounded to 2 decimals, so allow for rounding on each side. */
const TOL = 0.015;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** RFC 4180 style: quoted fields, doubled quotes, CRLF or LF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cur = "", q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cur); cur = "";
      if (row.some(c => c.trim() !== "")) rows.push(row);
      row = [];
    } else cur += ch;
  }
  row.push(cur);
  if (row.some(c => c.trim() !== "")) rows.push(row);
  return rows;
}

const near = (a: number, b: number) => Math.abs(a - b) <= TOL;
const r2 = (v: number) => Math.round(v * 100) / 100;

export function parseHistory(text: string): Parsed {
  const issues: Issue[] = [];
  const table = parseCsv(text);
  if (!table.length) return { days: [], issues: [{ row: 0, level: "error", text: "The file is empty." }], duplicates: [], rowsRead: 0 };
  const head = table[0].map(h => h.trim());
  const missing = EXPECTED_COLUMNS.filter(c => !head.includes(c));
  if (missing.length) return { days: [], issues: [{ row: 1, level: "error", text: `Missing columns: ${missing.join(", ")}.` }], duplicates: [], rowsRead: table.length - 1 };
  const at = Object.fromEntries(head.map((h, i) => [h, i]));

  const seen = new Set<string>(), duplicates: string[] = [], days: DayRecord[] = [];
  table.slice(1).forEach((cells, i) => {
    const row = i + 2, d = {} as Record<string, string | number>;
    let bad = "";
    for (const [key, col, kind] of COLUMNS) {
      const raw = (cells[at[col]] ?? "").trim();
      if (kind === "text") { d[key] = raw; continue; }
      const n = Number(raw);
      if (raw === "" || !Number.isFinite(n)) { bad = `${col} is not a number`; break; }
      if (n < 0) { bad = `${col} is negative`; break; }
      d[key] = n;
    }
    const date = String(d.date ?? "");
    if (!bad && !/^\d{4}-\d{2}-\d{2}$/.test(date)) bad = "Date is not in YYYY-MM-DD form";
    // Date.parse quietly turns 30 February into 2 March, so check the date reads back the same.
    if (!bad && (Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date)) bad = "Date does not exist";
    if (bad) { issues.push({ row, date: date || undefined, level: "error", text: `${bad}. Row left out.` }); return; }
    if (seen.has(date)) { duplicates.push(date); issues.push({ row, date, level: "warning", text: "Second record for this date. The first one is kept." }); return; }
    seen.add(date);
    const r = d as unknown as DayRecord;
    const warn = (text: string) => issues.push({ row, date, level: "warning", text });
    const wd = WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
    if (r.weekday && r.weekday !== wd) warn(`Day_of_Week says ${r.weekday}, but ${date} is a ${wd}.`);
    if (!near(r.usableKg + r.floorKg, r.totalCrumbsKg)) warn(`Usable ${r.usableKg} + floor ${r.floorKg} does not equal total ${r.totalCrumbsKg}.`);
    if (r.productionKg > 0 && !near(100 * r.totalCrumbsKg / r.productionKg, r.crumbRatePct)) warn(`Crumb rate should be ${r2(100 * r.totalCrumbsKg / r.productionKg)}%, file says ${r.crumbRatePct}%.`);
    if (!near(r.usableKg * r.buyerRatePerKg, r.potentialValue)) warn(`Potential value should be ${r2(r.usableKg * r.buyerRatePerKg)}.`);
    if (!near(r.soldKg * r.buyerRatePerKg, r.revenue)) warn(`Revenue should be ${r2(r.soldKg * r.buyerRatePerKg)}.`);
    days.push(r);
  });

  days.sort((a, b) => a.date.localeCompare(b.date));
  // Stock carried from one day to the next. The day before the first record is unknown, so it is taken as 0.
  let prev = 0;
  days.forEach((r, i) => {
    const row = 0;
    if (i > 0) {
      const gap = (Date.parse(r.date) - Date.parse(days[i - 1].date)) / 864e5;
      if (gap > 1) issues.push({ row, date: r.date, level: "warning", text: `${gap - 1} missing ${gap === 2 ? "day" : "days"} before this date.` });
    }
    if (r.soldKg > prev + r.usableKg + TOL) issues.push({ row, date: r.date, level: "warning", text: `Sold ${r.soldKg} kg but only ${r2(prev + r.usableKg)} kg was in stock.` });
    if (!near(prev + r.usableKg - r.soldKg, r.stockKg)) issues.push({ row, date: r.date, level: "warning", text: `Stock should be ${r2(prev + r.usableKg - r.soldKg)} kg, file says ${r.stockKg} kg.` });
    prev = r.stockKg;
  });
  return { days, issues, duplicates, rowsRead: table.length - 1 };
}

/** New records replace stored ones with the same date, so importing twice never doubles a day. */
export function mergeDays(stored: DayRecord[], incoming: DayRecord[]) {
  const m = new Map(stored.map(d => [d.date, d]));
  let added = 0, replaced = 0, unchanged = 0;
  for (const d of incoming) {
    const old = m.get(d.date);
    if (!old) added++; else if (JSON.stringify(old) === JSON.stringify(d)) unchanged++; else replaced++;
    m.set(d.date, d);
  }
  return { days: [...m.values()].sort((a, b) => a.date.localeCompare(b.date)), added, replaced, unchanged };
}

/** Hash of the exact bytes of the file, so anyone can check the stored copy is the original. */
export async function sha256(data: ArrayBuffer | string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", typeof data === "string" ? new TextEncoder().encode(data) : data);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

export interface Totals {
  days: number; from: string; to: string;
  productionKg: number; crumbsKg: number; usableKg: number; floorKg: number; soldKg: number; revenue: number;
  crumbRatePct: number; floorPer100: number; floorSharePct: number; soldSharePct: number; humidityPct: number; avgPrice: number;
}
export function totals(days: DayRecord[]): Totals {
  const sum = (k: keyof DayRecord) => days.reduce((a, d) => a + (d[k] as number), 0);
  const productionKg = sum("productionKg"), crumbsKg = sum("totalCrumbsKg"), usableKg = sum("usableKg"), floorKg = sum("floorKg"), soldKg = sum("soldKg"), revenue = sum("revenue");
  const pct = (a: number, b: number) => (b ? (100 * a) / b : 0);
  return {
    days: days.length, from: days[0]?.date ?? "", to: days.at(-1)?.date ?? "",
    productionKg, crumbsKg, usableKg, floorKg, soldKg, revenue,
    crumbRatePct: pct(crumbsKg, productionKg), floorPer100: pct(floorKg, productionKg), floorSharePct: pct(floorKg, crumbsKg),
    soldSharePct: pct(soldKg, usableKg), humidityPct: days.length ? sum("humidityPct") / days.length : 0, avgPrice: soldKg ? revenue / soldKg : 0
  };
}

/** Seasons in the order they first appear. */
export function bySeason(days: DayRecord[]) {
  const order: string[] = [], groups = new Map<string, DayRecord[]>();
  for (const d of days) { if (!groups.has(d.season)) { order.push(d.season); groups.set(d.season, []); } groups.get(d.season)!.push(d); }
  return order.map(season => ({ season, ...totals(groups.get(season)!) }));
}

/** Stock check: what was recovered minus what was sold should equal the stock left at the end. */
export function reconcile(days: DayRecord[]) {
  const t = totals(days);
  const computed = t.usableKg - t.soldKg, recorded = days.at(-1)?.stockKg ?? 0;
  return { openingKg: 0, recoveredKg: t.usableKg, soldKg: t.soldKg, computedClosingKg: computed, recordedClosingKg: recorded, differenceKg: recorded - computed };
}

/**
 * Prevention estimate: if every season lost as little to the floor per kg baked as the best season did.
 * A target to test, not a result. Only seasons with at least a week of records can set the target.
 */
export function preventionEstimate(days: DayRecord[]) {
  const seasons = bySeason(days);
  const eligible = seasons.filter(s => s.days >= 7);
  if (!eligible.length) return null;
  const best = eligible.reduce((a, b) => (b.floorPer100 < a.floorPer100 ? b : a));
  const rows = seasons.map(s => ({ season: s.season, floorKg: s.floorKg, targetKg: (s.productionKg * best.floorPer100) / 100 }))
    .map(r => ({ ...r, avoidableKg: Math.max(0, r.floorKg - r.targetKg) }));
  const avoidableKg = rows.reduce((a, r) => a + r.avoidableKg, 0);
  return { bestSeason: best.season, bestPer100: best.floorPer100, rows, avoidableKg, valueAtFeedPrice: avoidableKg * totals(days).avgPrice };
}
