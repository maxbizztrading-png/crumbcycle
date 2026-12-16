/**
 * 100 SIMULATED days for the judge demo. Invented by a formula with seeded noise. They are not any
 * bakery's records and were not derived from any. Every screen that shows them says "Simulated".
 *
 * Formula (all invented, and deliberately unlike any real bakery's figures): crumb rate = 2.6% + 2.0% × humidity,
 * floor share of crumbs = 8% + 16% × humidity, each with small random noise. A feed buyer collects when the stock
 * reaches 8 kg and pays Rs 75 a kg.
 */
import { EXPECTED_COLUMNS, parseHistory } from "./history.js";

export const SIMULATED_SOURCE = "Simulated by CrumbCycle for the demo (src/core/simulate.ts, seed 2025). Not any bakery's records.";
export const SIMULATED_COMPANY = "Simulated bakery (demo)";

function rng(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
}
const r2 = (v: number) => Math.round(v * 100) / 100;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SEASONS: [number, string, number][] = [[0, "Monsoon (simulated)", 79], [26, "Post-monsoon (simulated)", 60], [54, "Autumn (simulated)", 46], [82, "Early winter (simulated)", 36]];

/** The simulated file as CSV text, in the same layout the import expects. */
export function simulatedCsv(seed = 2025): string {
  const rand = rng(seed), noise = (s: number) => (rand() + rand() + rand() - 1.5) * s;
  const rate = 75, rows: string[] = [EXPECTED_COLUMNS.join(",")];
  let stock = 0;
  for (let i = 0; i < 100; i++) {
    const t = new Date(Date.UTC(2025, 7, 4 + i)), date = t.toISOString().slice(0, 10), wd = WEEKDAYS[t.getUTCDay()];
    const [, season, hum] = [...SEASONS].reverse().find(([from]) => i >= from)!;
    const humidity = Math.round(Math.min(95, Math.max(20, hum + noise(8))));
    const production = [85, 95, 95, 100, 100, 110, 80][t.getUTCDay()];
    const total = r2(production * (0.026 + 0.020 * humidity / 100 + noise(0.003)));
    const floor = r2(total * Math.min(0.6, Math.max(0.05, 0.08 + 0.16 * humidity / 100 + noise(0.03))));
    const usable = r2(total - floor);
    const sold = stock + usable >= 8 ? r2(stock + usable) : 0;
    stock = r2(stock + usable - sold);
    const v: Record<string, string | number> = {
      Date: date, Day_of_Week: wd, Company: SIMULATED_COMPANY, Season_Condition: season, Ambient_Humidity_Pct: humidity,
      Production_Kg: production, Total_Crumbs_Kg: total, Crumb_Rate_Pct: r2(100 * total / production), Usable_Crumbs_Kg: usable,
      Floor_Waste_Unusable_Kg: floor, Buyer_Rate_Per_Kg: rate, Daily_Potential_Value: r2(usable * rate), Sold_Kg: sold,
      Accumulated_Stock_Kg: stock, Sales_Revenue: r2(sold * rate), Notes: "Simulated day, not a real record"
    };
    rows.push(EXPECTED_COLUMNS.map(c => String(v[c])).join(","));
  }
  return rows.join("\n") + "\n";
}

/** The simulated days, read through the same import checks as a real file. */
export const simulatedHistory = () => parseHistory(simulatedCsv());
