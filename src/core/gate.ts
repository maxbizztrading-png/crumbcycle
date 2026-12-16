/**
 * The safety gate.
 *
 * A lot starts with every destination open. Rules can only CLOSE destinations.
 * No rule, and no AI output, can open one again. tests/gate.test.ts checks this
 * for every combination of answers.
 */
import type { CheckId, Destination, Lot } from "./types.js";

export interface Rule { id: string; closes: Destination[]; why: string; source?: string }
export interface Finding extends Rule { certain: boolean; ask?: string }
export interface GateResult {
  open: Destination[];
  findings: Finding[];
  status: "food" | "feed" | "compost" | "bin" | "hold";
  /** Questions a person must answer before closed destinations can be reconsidered. */
  toCheck: string[];
}

export const ALL: Destination[] = ["same", "food", "feed", "compost"];

export const CHECKS: Record<CheckId, Rule & { question: string }> = {
  mould: {
    id: "mould", question: "Any mould, or a musty smell?", closes: ["same", "food", "feed"], source: "usda-mould",
    why: "Mould spreads below the surface of baked goods, and drying or baking again does not remove its toxins. Not for people or animals."
  },
  foreign: {
    id: "foreign", question: "Any plastic, metal, glass, hair or string?", closes: ALL,
    why: "Broken pieces cannot be picked out of crumbs reliably."
  },
  chemical: {
    id: "chemical", question: "Near cleaning liquid, oil spill or pest spray?", closes: ALL,
    why: "Chemicals make the whole lot unsafe for any reuse."
  },
  pests: {
    id: "pests", question: "Any insects, droppings or gnaw marks?", closes: ["same", "food", "feed"],
    why: "Pests carry disease. Not for people or animals."
  },
  floor: {
    id: "floor", question: "Did it touch the floor?", closes: ["same", "food", "feed"],
    why: "Pilot policy: anything that touched the floor goes to compost only. Not for people, not back into dough, not for animals."
  },
  returned: {
    id: "returned", question: "Did it come back from a shop or customer?", closes: ["same", "food"],
    why: "Nobody can vouch for how it was stored outside the bakery."
  },
  burnt: {
    id: "burnt", question: "Is it burnt or very dark?", closes: ["same", "food"],
    why: "Burnt pieces spoil the taste and colour of the next product."
  },
  filling: {
    id: "filling", question: "Any cream, meat, egg or fruit filling?", closes: ["same", "food", "feed"],
    why: "Moist fillings spoil quickly and cannot be dried safely with the crumb."
  },
  reworked: {
    id: "reworked", question: "Was this batch already made with crumbs?", closes: ["same"], source: "rework",
    why: "Crumbs go round once. Looping them again makes a batch impossible to trace."
  }
};
export const CHECK_IDS = Object.keys(CHECKS) as CheckId[];

/** House limits, in days. Cautious starting points, not law: each bakery should set its own. */
export const AGE_LIMIT = { dry: { food: 7, feed: 30 }, soft: { food: 1, feed: 2 }, damp: { food: 0, feed: 0 } };

export function assess(lot: Pick<Lot, "checks" | "condition" | "ageDays">): GateResult {
  const findings: Finding[] = [];
  for (const id of CHECK_IDS) {
    const answer = lot.checks[id];
    if (answer === "no") continue;
    const rule = CHECKS[id];
    findings.push(answer === "yes"
      ? { ...rule, certain: true }
      : { ...rule, certain: false, ask: rule.question, why: `Not checked yet. ${rule.why}` });
  }
  if (lot.condition === "damp") {
    findings.push({
      id: "damp", certain: true, closes: ["same", "food", "feed"], source: "water",
      why: "Damp crumbs can grow mould before you can see it."
    });
  } else {
    const limit = AGE_LIMIT[lot.condition];
    const age = Number.isFinite(lot.ageDays) && lot.ageDays >= 0 ? lot.ageDays : Infinity;
    if (age > limit.food) findings.push({
      id: "age-food", certain: true, closes: ["same", "food"],
      why: `Older than the house limit of ${limit.food} ${limit.food === 1 ? "day" : "days"} for ${lot.condition} crumbs used as food.`
    });
    if (age > limit.feed) findings.push({
      id: "age-feed", certain: true, closes: ["feed"],
      why: `Older than the house limit of ${limit.feed} days for ${lot.condition} crumbs used as animal feed.`
    });
  }
  const closed = new Set(findings.flatMap(f => f.closes));
  const open = ALL.filter(d => !closed.has(d));
  const closedForSure = new Set(findings.filter(f => f.certain).flatMap(f => f.closes));
  // Only ask questions whose answer could still change something.
  const toCheck = findings
    .filter(f => !f.certain && f.closes.some(d => !closedForSure.has(d)))
    .map(f => f.ask!);
  const status = toCheck.length ? "hold"
    : open.includes("food") || open.includes("same") ? "food"
    : open.includes("feed") ? "feed"
    : open.includes("compost") ? "compost" : "bin";
  return { open, findings, status, toCheck };
}
