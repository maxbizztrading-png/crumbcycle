/** Invented records for the demo. Every row carries sample: true and the screen says so. */
import type { Checks, Lot, Run, Settings } from "./types.js";
import { CHECK_IDS } from "./gate.js";

export const clean = (over: Partial<Checks> = {}): Checks =>
  ({ ...(Object.fromEntries(CHECK_IDS.map(id => [id, "no"])) as Checks), ...over });
export const unanswered = (): Checks => Object.fromEntries(CHECK_IDS.map(id => [id, "unsure"])) as Checks;

export const DEFAULTS: Settings = {
  bakery: "My bakery", currency: "Rs", flourPrice: 167, labourPerHour: 200, minutesPerDay: 60,
  ruskFlourKg: 60, ruskPct: 2, biscuitFlourKg: 12, biscuitPct: 25, biscuitAllergens: ["wheat", "milk", "egg"], ruskAllergens: ["wheat", "milk", "egg"],
  prices: {}, demand: {}, updatedAt: "1970-01-01T00:00:00.000Z"
};

export function sampleData(now = new Date()): { lots: Lot[]; runs: Run[]; settings: Settings } {
  const ago = (d: number, h = 9) => { const t = new Date(now); t.setDate(t.getDate() - d); if (d > 0) t.setHours(h, 10, 0, 0); return t.toISOString(); };
  const lot = (id: string, d: number, o: Partial<Lot>): Lot => ({
    id, createdAt: ago(d), updatedAt: ago(d), product: "Elaichi rusk", type: "rusk_crumbs", kg: 10, condition: "dry", ageDays: 0,
    checks: clean(), allergens: ["wheat", "milk", "egg"], flavour: "sweet", cause: "slicing", disposalPerKg: 5, location: "Karachi",
    note: "", filledBy: "person", sample: true, ...o
  });
  const done = (id: string, lotId: string, pathwayId: string, d: number, plannedKg: number, actualKg: number, o: Partial<Run> = {}): Run => ({
    id, lotId, pathwayId, plannedKg, actualKg, status: "done", passed: true, createdAt: ago(d), updatedAt: ago(d, 16), doneAt: ago(d, 16), worker: "Sample worker", sample: true, ...o
  });
  const lots = [
    lot("S-101", 12, { kg: 9.2, binnedKg: 1.1 }),
    lot("S-102", 10, { kg: 6.5, type: "broken_rusk", cause: "packing", binnedKg: 0 }),
    lot("S-103", 8, { kg: 11.4, binnedKg: 1.4 }),
    lot("S-104", 6, { kg: 7, product: "Milk bread", type: "unsold_bread", condition: "soft", ageDays: 1, cause: "unsold", flavour: "plain", allergens: ["wheat", "milk"], binnedKg: 0.8 }),
    lot("S-105", 4, { kg: 3.2, condition: "damp", cause: "handling", checks: clean({ mould: "yes" }), binnedKg: 0 }),
    lot("S-106", 2, { kg: 8.6, cause: "slicing", binnedKg: 0.6 }),
    lot("S-107", 0, { kg: 10, note: "10 kilo elaichi rusk ka choora, sukha, aaj ka, saaf" })
  ];
  const runs = [
    done("J-1", "S-101", "same-rusk", 12, 1.2, 1.2, { passed: false }),
    done("J-2", "S-101", "feed", 11, 7, 6.9, { moneyIn: 345 }),
    done("J-3", "S-102", "dessert", 9, 2, 2, { moneyIn: 380 }),
    done("J-4", "S-102", "feed", 9, 4.5, 4.5, { moneyIn: 225 }),
    done("J-5", "S-103", "same-rusk", 8, 1.2, 1.2),
    done("J-6", "S-103", "dessert", 7, 5, 4.8, { moneyIn: 860 }),
    done("J-7", "S-103", "feed", 7, 4, 4, { moneyIn: 200 }),
    done("J-8", "S-104", "coating", 5, 2, 1.9, { moneyIn: 290 }),
    done("J-9", "S-104", "feed", 5, 4.3, 4.3, { moneyIn: 215 }),
    done("J-10", "S-105", "compost", 4, 3.2, 3.2),
    done("J-11", "S-106", "same-rusk", 2, 1.2, 1.2),
    done("J-12", "S-106", "dessert", 1, 6, 5.8, { moneyIn: 1050 }),
    done("J-13", "S-106", "biscuit", 1, 1, 1, { passed: false })
  ];
  return { lots, runs, settings: { ...DEFAULTS, bakery: "Simulated bakery, Karachi", prices: { feed: { low: 60, likely: 75, high: 80 } }, updatedAt: now.toISOString() } };
}
