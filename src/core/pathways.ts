import type { Allergen, Destination, Lot, Range, Settings, WasteType } from "./types.js";
import { assess } from "./gate.js";

export interface Pathway {
  id: string;
  name: string;
  short: string;
  destination: Destination;
  /** flour: crumbs replace bought flour. sale: someone pays. none: only disposal is avoided. */
  earns: "flour" | "sale" | "none";
  evidence: "studied" | "practice" | "idea";
  evidenceNote: string;
  sources: string[];
  types: WasteType[];
  needsTrial: boolean;
  trialKg: number;
  minutesPerKg: number;
  addedCostPerKg: number;
  /** kg of finished product sold for each kg of crumb. */
  outputPerKg: number;
  price?: Range;
  demandKg?: number;
  equipment: string[];
  ingredients: string[];
  buyers: string;
  safety: string[];
  steps: string[];
  stepsUr: string[];
}

const DRY: WasteType[] = ["rusk_crumbs", "broken_rusk", "bread_crumbs", "offcuts", "unsold_bread"];

export const PATHWAYS: Pathway[] = [
  {
    id: "same-rusk", name: "Back into the next rusk dough", short: "Rusk dough", destination: "same", earns: "flour",
    evidence: "studied", sources: ["toast", "nofima", "rework"],
    evidenceNote: "Studied in bread, not in rusk. One study advises 2% at most, another accepts 10%. Trial your own recipe first.",
    types: ["rusk_crumbs", "broken_rusk"], needsTrial: true, trialKg: 1.2, minutesPerKg: 4, addedCostPerKg: 4, outputPerKg: 1,
    equipment: ["Grinder or rolling mill", "Fine sieve", "Scale"], ingredients: ["Your normal rusk recipe"],
    buyers: "Your own customers. The product stays the same.",
    safety: ["Same recipe only, so the allergens match.", "Write the crumb lot number on the new batch."],
    steps: ["Grind the crumbs and pass them through a fine sieve.", "Weigh the amount shown on this card.", "Take the same weight of flour out of the recipe.", "Add a little water if the dough feels stiff.", "Bake as normal, then compare colour, snap and taste with a normal rusk."],
    stepsUr: ["چورا پیس کر باریک چھلنی سے چھان لیں۔", "اس کارڈ پر لکھی مقدار تول لیں۔", "اتنے ہی وزن کا میدہ ترکیب سے کم کر دیں۔", "آٹا سخت لگے تو تھوڑا پانی ملائیں۔", "معمول کے مطابق بیک کریں، پھر رنگ، خستگی اور ذائقہ عام رسک سے ملا کر دیکھیں۔"]
  },
  {
    id: "biscuit", name: "Biscuits made with crumb flour", short: "Biscuits", destination: "food", earns: "flour",
    evidence: "studied", sources: ["cookies", "rework"],
    evidenceNote: "Studied with bread at half the flour. Rusk already holds sugar and fat, so reduce both and trial.",
    types: DRY, needsTrial: true, trialKg: 1.5, minutesPerKg: 5, addedCostPerKg: 5, outputPerKg: 1,
    equipment: ["Grinder", "Fine sieve", "Biscuit cutter", "Oven"], ingredients: ["Flour", "Fat", "Sugar", "Your biscuit recipe"],
    buyers: "Walk-in customers, tea stalls and offices",
    safety: ["The biscuit label must list every allergen in the crumbs.", "Use fully dry crumbs only."],
    steps: ["Grind and sieve the crumbs to a fine flour.", "Weigh the amount shown on this card.", "Take the same weight of flour out of the biscuit recipe.", "Cut back the sugar and fat a little. Rusk already has both.", "Bake one tray first. Continue only if the tray is good."],
    stepsUr: ["چورے کو باریک پیس کر چھان لیں۔", "اس کارڈ پر لکھی مقدار تول لیں۔", "اتنے ہی وزن کا میدہ بسکٹ کی ترکیب سے کم کر دیں۔", "چینی اور گھی تھوڑا کم کریں، رسک میں پہلے سے موجود ہے۔", "پہلے ایک ٹرے بیک کریں۔ ٹھیک نکلے تو آگے بڑھیں۔"]
  },
  {
    id: "dessert", name: "Packed crumb for dessert bases", short: "Dessert crumb", destination: "food", earns: "sale",
    evidence: "practice", sources: ["water"],
    evidenceNote: "Crumb bases are a common dessert method. Local demand for this pack is not proven.",
    types: ["rusk_crumbs", "broken_rusk", "offcuts"], needsTrial: true, trialKg: 2, minutesPerKg: 6, addedCostPerKg: 30, outputPerKg: 0.95,
    price: { low: 120, likely: 200, high: 300 }, demandKg: 6,
    equipment: ["Coarse sieve", "Pouch sealer", "Scale", "Labels"], ingredients: ["Food-grade pouches"],
    buyers: "Home bakers, dessert shops and caterers making cheesecake, trifle or pudding",
    safety: ["Label: ingredients, allergens, lot number and best-before date.", "Keep sealed and dry."],
    steps: ["Pass through a coarse sieve. Keep even pieces.", "Dry in a low oven until crisp, then cool fully.", "Fill and seal the pouches.", "Label with ingredients, allergens, lot number and date.", "Keep one pouch back as a reference sample."],
    stepsUr: ["موٹی چھلنی سے چھان کر برابر ٹکڑے رکھ لیں۔", "ہلکی آنچ کے اوون میں خستہ ہونے تک سکھائیں، پھر پوری طرح ٹھنڈا کریں۔", "تھیلیوں میں بھر کر سیل کر دیں۔", "لیبل پر اجزاء، الرجی والی چیزیں، لاٹ نمبر اور تاریخ لکھیں۔", "ایک تھیلی نمونے کے طور پر الگ رکھ لیں۔"]
  },
  {
    id: "coating", name: "Coating crumb for frying", short: "Coating crumb", destination: "food", earns: "sale",
    evidence: "practice", sources: ["water"],
    evidenceNote: "Dry bread crumb is a standard coating. Sweet or elaichi crumb browns fast and clashes with savoury food, so it is left out.",
    types: ["bread_crumbs", "unsold_bread", "offcuts"], needsTrial: true, trialKg: 2, minutesPerKg: 6, addedCostPerKg: 25, outputPerKg: 0.9,
    price: { low: 130, likely: 180, high: 260 }, demandKg: 10,
    equipment: ["Oven for drying", "Grinder", "Medium sieve", "Pouch sealer"], ingredients: ["Food-grade pouches"],
    buyers: "Fried-chicken shops, cutlet and frozen-snack makers",
    safety: ["Plain bread only.", "Label the allergens."],
    steps: ["Slice and dry in a low oven until crisp.", "Cool, then grind and sieve to an even size.", "Test-fry one piece.", "Pack, seal and label."],
    stepsUr: ["کاٹ کر ہلکی آنچ کے اوون میں خستہ ہونے تک سکھائیں۔", "ٹھنڈا کر کے پیسیں اور برابر سائز میں چھان لیں۔", "ایک ٹکڑا تل کر آزمائیں۔", "پیک، سیل اور لیبل کریں۔"]
  },
  {
    id: "ladoo", name: "Crumb ladoo", short: "Crumb ladoo", destination: "food", earns: "sale",
    evidence: "idea", sources: ["rework"],
    evidenceNote: "An idea to test. No study or verified sales behind it.",
    types: ["rusk_crumbs", "broken_rusk", "unsold_cake"], needsTrial: true, trialKg: 1, minutesPerKg: 18, addedCostPerKg: 420, outputPerKg: 1.6,
    price: { low: 380, likely: 520, high: 700 }, demandKg: 3,
    equipment: ["Mixing bowl", "Pan", "Scale"], ingredients: ["Ghee", "Sugar", "Milk powder", "Elaichi"],
    buyers: "Walk-in customers, as a small daily batch",
    safety: ["Contains milk. Label it.", "Short shelf life. Sell within the day until you have tested it."],
    steps: ["Grind the crumbs fine.", "Warm the ghee, add milk powder, sugar and elaichi.", "Mix in the crumbs and shape while warm.", "Taste-test with five people before selling."],
    stepsUr: ["چورا باریک پیس لیں۔", "گھی گرم کر کے خشک دودھ، چینی اور الائچی ملائیں۔", "چورا ملا کر گرم گرم لڈو بنا لیں۔", "بیچنے سے پہلے پانچ لوگوں کو چکھائیں۔"]
  },
  {
    id: "feed", name: "Dry crumb for a poultry feed maker", short: "Poultry feed", destination: "feed", earns: "sale",
    evidence: "studied", sources: ["feed", "usda-mould"],
    evidenceNote: "Studied in broiler feed. The feed maker must approve it and balance the ration.",
    types: [...DRY, "unsold_cake"], needsTrial: false, trialKg: 0, minutesPerKg: 1.5, addedCostPerKg: 3, outputPerKg: 1,
    price: { low: 30, likely: 55, high: 80 }, demandKg: 100,
    equipment: ["Clean lidded bins or sacks", "Scale"], ingredients: [],
    buyers: "Feed mills and larger poultry farms",
    safety: ["No plastic, no mould, no meat.", "Tell the buyer what is in it."],
    steps: ["Check again for plastic and mould.", "Fill clean, dry sacks and tie them.", "Write the lot number and weight on each sack.", "Keep off the floor until collection."],
    stepsUr: ["پلاسٹک اور پھپھوندی دوبارہ دیکھ لیں۔", "صاف اور خشک بوری میں بھر کر باندھ دیں۔", "ہر بوری پر لاٹ نمبر اور وزن لکھیں۔", "اٹھانے تک فرش سے اوپر رکھیں۔"]
  },
  {
    id: "compost", name: "Compost", short: "Compost", destination: "compost", earns: "none",
    evidence: "practice", sources: [],
    evidenceNote: "The last resort before the bin. It saves disposal cost and earns nothing.",
    types: [...DRY, "unsold_cake"], needsTrial: false, trialKg: 0, minutesPerKg: 1, addedCostPerKg: 0, outputPerKg: 0, demandKg: 40,
    equipment: ["Covered compost bin"], ingredients: ["Dry leaves or cardboard"],
    buyers: "Plant nurseries and community gardens",
    safety: ["Keep covered to avoid pests."],
    steps: ["Mix with about twice the volume of dry leaves or cardboard.", "Cover the bin.", "Turn it once a week."],
    stepsUr: ["تقریباً دگنی مقدار میں خشک پتے یا گتا ملائیں۔", "ڈبہ ڈھانپ دیں۔", "ہفتے میں ایک بار الٹ پلٹ کریں۔"]
  }
];
export const pathway = (id: string) => PATHWAYS.find(p => p.id === id);

export interface Fit { ok: boolean; reason?: string }

/** Safety gate first, then allergens, then whether the material suits the product. */
export function fits(lot: Lot, p: Pathway, s: Settings): Fit {
  const gate = assess(lot);
  if (gate.status === "hold") return { ok: false, reason: `Held until a person finishes the checks: ${gate.toCheck.join(" ")}` };
  if (!gate.open.includes(p.destination)) {
    const f = gate.findings.find(x => x.closes.includes(p.destination))!;
    return { ok: false, reason: f.why };
  }
  const declared = p.id === "biscuit" ? s.biscuitAllergens : p.id === "same-rusk" ? s.ruskAllergens ?? [] : null;
  if (declared) {
    const extra = lot.allergens.filter(a => !declared.includes(a));
    if (extra.length) return { ok: false, reason: `The crumbs contain ${extra.join(" and ")}, which your ${p.id === "biscuit" ? "biscuit" : "rusk"} recipe does not declare.` };
  }
  if (!p.types.includes(lot.type)) return { ok: false, reason: p.id === "same-rusk" ? "Only rusk goes back into rusk dough." : "This material does not suit this product." };
  if (p.id === "coating" && lot.flavour === "sweet") return { ok: false, reason: "Sweet crumb burns and tastes wrong on savoury food." };
  return { ok: true };
}

export interface Money { low: number; likely: number; high: number; breakEven?: number; costPerKg: number }

/** Net gain per kg of crumb against throwing it away. Flour routes count only the flour not bought. */
export function moneyPerKg(p: Pathway, s: Settings, disposalPerKg: number): Money {
  const cost = p.addedCostPerKg + (p.minutesPerKg / 60) * s.labourPerHour;
  const net = (income: number) => income - cost + disposalPerKg;
  if (p.earns === "flour") { const v = net(s.flourPrice); return { low: v, likely: v, high: v, costPerKg: cost }; }
  if (p.earns === "none") { const v = net(0); return { low: v, likely: v, high: v, costPerKg: cost }; }
  const price = s.prices[p.id] ?? p.price!;
  return {
    low: net(price.low * p.outputPerKg), likely: net(price.likely * p.outputPerKg), high: net(price.high * p.outputPerKg),
    breakEven: Math.max(0, (cost - disposalPerKg) / p.outputPerKg), costPerKg: cost
  };
}

/** 0 to 100. A plain sum of visible parts, not an AI guess. */
export function feasibility(p: Pathway, s: Settings, disposalPerKg: number, proven: boolean) {
  const m = moneyPerKg(p, s, disposalPerKg);
  const clamp = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)));
  const parts = {
    use: { same: 30, food: 30, feed: 15, compost: 0 }[p.destination],
    evidence: proven ? 30 : { studied: 22, practice: 16, idea: 5 }[p.evidence],
    money: clamp(m.likely / 8, 15) + (m.low > 0 ? 5 : 0),
    effort: clamp(20 - p.minutesPerKg * 0.8 - p.equipment.length, 20)
  };
  return { score: Object.values(parts).reduce((a, b) => a + b, 0), parts };
}

export const declaredAllergens = (lot: Lot, p: Pathway): Allergen[] =>
  [...new Set<Allergen>([...lot.allergens, ...(p.id === "ladoo" ? ["milk" as const] : [])])];
