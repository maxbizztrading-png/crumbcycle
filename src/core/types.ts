export type Answer = "no" | "yes" | "unsure";
export type Destination = "same" | "food" | "feed" | "compost";
export type Condition = "dry" | "soft" | "damp";
export type Allergen = "wheat" | "milk" | "egg" | "nuts" | "sesame" | "soy";
export type WasteType =
  | "rusk_crumbs" | "broken_rusk" | "bread_crumbs" | "unsold_bread" | "unsold_cake" | "offcuts";
export type Cause = "slicing" | "packing" | "overbake" | "unsold" | "handling" | "startup" | "unknown";
export type CheckId =
  | "mould" | "foreign" | "chemical" | "pests" | "floor" | "returned" | "burnt" | "filling" | "reworked";
export type Checks = Record<CheckId, Answer>;

export interface Lot {
  id: string;
  createdAt: string;
  updatedAt: string;
  product: string;
  type: WasteType;
  kg: number;
  condition: Condition;
  ageDays: number;
  checks: Checks;
  allergens: Allergen[];
  flavour: "plain" | "sweet";
  cause: Cause;
  disposalPerKg: number;
  location: string;
  note: string;
  photo?: string;
  filledBy: "person" | "note reader" | "AI, checked by a person";
  /** Weight thrown away when the lot was closed. Undefined while the lot is open. */
  binnedKg?: number;
  sample?: boolean;
}

export interface Run {
  id: string;
  lotId: string;
  pathwayId: string;
  createdAt: string;
  updatedAt: string;
  plannedKg: number;
  status: "planned" | "done" | "skipped";
  /** Everything below is entered by a person after the work is finished. */
  actualKg?: number;
  moneyIn?: number;
  passed?: boolean;
  worker?: string;
  doneAt?: string;
  /** Money worked out when the job was finished, so later price changes never rewrite the ledger. */
  money?: number;
  sample?: boolean;
}

export interface Range { low: number; likely: number; high: number }

export interface Settings {
  bakery: string;
  currency: string;
  flourPrice: number;
  labourPerHour: number;
  minutesPerDay: number;
  ruskFlourKg: number;
  ruskPct: number;
  biscuitFlourKg: number;
  biscuitPct: number;
  biscuitAllergens: Allergen[];
  /** Allergens your rusk recipe already declares. Crumbs with any other allergen never go back into it. */
  ruskAllergens: Allergen[];
  /** Selling price overrides by pathway id. */
  prices: Record<string, Range>;
  /** Most crumb each outside outlet can take in one plan, kg. */
  demand: Record<string, number>;
  updatedAt: string;
}
