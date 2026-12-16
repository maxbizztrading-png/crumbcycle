/** Shapes for AI output, and the one-way rule for using it. */
import { z } from "zod";
import type { Checks, Condition, Lot } from "./types.js";
import { assess, CHECK_IDS } from "./gate.js";

const TYPES = ["rusk_crumbs", "broken_rusk", "bread_crumbs", "unsold_bread", "unsold_cake", "offcuts"] as const;
const HAZARDS = ["mould", "foreign", "chemical", "pests", "floor", "returned", "burnt", "filling", "reworked"] as const;
export const ALLERGENS = ["wheat", "milk", "egg", "nuts", "sesame", "soy"] as const;

export const AiReading = z.object({
  isBakeryWaste: z.boolean(),
  product: z.string().max(60).nullish(),
  type: z.enum(TYPES).nullish(),
  kg: z.number().positive().max(5000).nullish(),
  condition: z.enum(["dry", "soft", "damp"]).nullish(),
  ageDays: z.number().min(0).max(365).nullish(),
  flavour: z.enum(["plain", "sweet"]).nullish(),
  hazards: z.array(z.enum(HAZARDS)).max(9).default([]),
  cannotTell: z.array(z.string().max(160)).max(6).default([]),
  summary: z.string().max(400)
});
export type AiReading = z.infer<typeof AiReading>;

export const AiIdea = z.object({
  name: z.string().min(3).max(80),
  destination: z.enum(["food", "feed", "compost"]),
  why: z.string().max(400),
  steps: z.array(z.string().max(240)).min(2).max(7),
  equipment: z.array(z.string().max(80)).max(8),
  addedAllergens: z.array(z.enum(ALLERGENS)).max(6).default([]),
  customer: z.string().max(160),
  costPerKg: z.number().min(0).max(100000),
  pricePerKg: z.number().min(0).max(100000),
  biggestDoubt: z.string().max(300)
});
export const AiIdeas = z.object({ ideas: z.array(AiIdea).min(1).max(5) });
export type AiIdea = z.infer<typeof AiIdea>;

/**
 * AI can raise an alarm. It can never clear one.
 * "yes" stays "yes"; AI hazards become "yes"; nothing becomes "no".
 */
export function addHazards(checks: Checks, hazards: readonly string[]): Checks {
  const out = { ...checks };
  for (const id of CHECK_IDS) if (hazards.includes(id)) out[id] = "yes";
  return out;
}

const WORSE = { dry: 0, soft: 1, damp: 2 } as const;
/**
 * A machine reading (AI or the note reader) may make the condition or age worse, never better.
 * What a person already entered stays unless the reading is more cautious.
 */
export function cautious(current: { condition?: Condition | ""; ageDays?: number }, read: { condition?: Condition | null; ageDays?: number | null }) {
  const condition = !read.condition ? current.condition || undefined : !current.condition ? read.condition
    : WORSE[read.condition] > WORSE[current.condition] ? read.condition : current.condition;
  const ageDays = read.ageDays == null ? current.ageDays : current.ageDays == null || !Number.isFinite(current.ageDays) ? read.ageDays : Math.max(current.ageDays, read.ageDays);
  return { condition, ageDays };
}

/** Every AI idea passes the same gate as the built-in routes. */
export function screenIdeas(ideas: AiIdea[], lot: Pick<Lot, "checks" | "condition" | "ageDays">) {
  const open = assess(lot).open;
  return { kept: ideas.filter(i => open.includes(i.destination)), blocked: ideas.filter(i => !open.includes(i.destination)).length };
}

/** Pull the JSON object out of a model reply and validate it. */
export function parseReply<S extends z.ZodType>(schema: S, text: string): z.output<S> {
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("The AI reply had no data in it.");
  return schema.parse(JSON.parse(text.slice(a, b + 1)));
}
