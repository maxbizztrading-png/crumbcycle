/**
 * Offline note reader. Keyword rules for English and Roman Urdu. This is NOT AI
 * and the screen says so. It fills in what a note states and leaves the rest alone.
 */
import type { Cause, CheckId, Condition, Lot, WasteType } from "./types.js";

export type Draft = Partial<Pick<Lot, "product" | "type" | "kg" | "condition" | "ageDays" | "cause" | "flavour">> & {
  hazards: CheckId[];
  /** Set when the note gives more than one weight. No weight is filled in then; a person must choose. */
  quantities?: number[];
};

const has = (t: string, ...words: string[]) => words.some(w => new RegExp(`(^|[^a-z])(${w})(?=$|[^a-z])`).test(t));
/** A hazard word counts unless the same short phrase denies it ("no mould", "phaphundi nahi"). */
function hazard(t: string, words: string): boolean {
  return t.split(/[,.;\n]| aur | and | but | lekin | magar /).some(part =>
    has(part, words) && !new RegExp(`(^|[^a-z])(no|not|without|free of|never)\\s+(\\w+\\s+){0,2}(${words})|(${words})(\\s+\\w+){0,2}\\s+(nahi|nahin|nai|bilkul nahi)`).test(part));
}

export function readNote(note: string): Draft {
  const t = ` ${note.toLowerCase().replace(/[’']/g, "").replace(/\s+/g, " ")} `;
  const d: Draft = { hazards: [] };
  const weights = [...new Set([...t.matchAll(/(\d+(?:[.,]\d+)?)\s*(kg|kgs|kilo|kilos|kilogram|kilograms|g|gm|gms|gram|grams|maund|mann)(?![a-z])/g)].map(q => {
    // "1,000 g" is a thousand grams; "1,5 kg" is one and a half.
    const n = Number(/^\d{1,3},\d{3}$/.test(q[1]) ? q[1].replace(",", "") : q[1].replace(",", "."));
    return /^g/.test(q[2]) ? n / 1000 : /^(maund|mann)/.test(q[2]) ? n * 40 : n;
  }))];
  if (weights.length === 1) d.kg = weights[0];
  // "60 kg baked, 3 kg crumbs": never guess which weight is the lot. A person chooses.
  else if (weights.length > 1) d.quantities = weights;
  else if (has(t, "adha kilo", "aadha kilo", "half kilo", "half a kilo")) d.kg = 0.5;
  else if (has(t, "dedh kilo", "derh kilo")) d.kg = 1.5;
  else if (has(t, "dhai kilo")) d.kg = 2.5;

  const crumb = has(t, "crumbs?", "choora", "chura", "churah", "choorah", "powder", "bhoora", "dust");
  let type: WasteType | undefined;
  if (has(t, "rusks?", "papay", "papa", "papey", "rusk")) type = crumb ? "rusk_crumbs" : "broken_rusk";
  else if (has(t, "cakes?", "pastry", "pastries", "muffins?", "sweet buns?")) type = "unsold_cake";
  else if (has(t, "offcuts?", "trimmings?", "ends", "kinare", "kinaray")) type = "offcuts";
  else if (has(t, "bread", "double roti", "dabal roti", "buns?", "loaf", "loaves", "naan")) type = crumb ? "bread_crumbs" : "unsold_bread";
  if (type) d.type = type;
  if (has(t, "elaichi", "ilaichi", "cardamom")) d.product = "Elaichi rusk";
  if (has(t, "elaichi", "ilaichi", "cardamom", "sweet", "meetha", "meethay", "cake", "cakes")) d.flavour = "sweet";

  const condition: Condition | undefined =
    hazard(t, "damp|wet|geela|geeli|geele|gila|moist|nami|soggy|bheega|bheegi|bheege") ? "damp"
    : has(t, "dry", "sukha", "sukhi", "sookha", "sookhi", "sookhay", "khushk", "crisp", "khasta") ? "dry"
    : has(t, "soft", "naram", "fresh bread") ? "soft" : undefined;
  if (condition) d.condition = condition;

  const days = t.match(/(\d+)\s*(days?|din)(?![a-z])/);
  if (days) d.ageDays = Number(days[1]);
  else if (has(t, "today", "todays", "aaj", "fresh", "taza", "freshly", "this morning", "abhi")) d.ageDays = 0;
  else if (has(t, "yesterday", "yesterdays", "kal")) d.ageDays = 1;
  else if (has(t, "parson", "parso")) d.ageDays = 2;
  else if (has(t, "last week", "pichle hafte", "pichlay haftay")) d.ageDays = 7;

  const list: [CheckId, string][] = [
    ["mould", "mould|mold|mouldy|moldy|phaphundi|phaphoondi|fungus|musty|badbu|green spots"],
    ["foreign", "plastic|metal|glass|string|hair|baal|sheesha|shisha|loha|staple|thread|dhaga"],
    ["chemical", "bleach|chemical|cleaner|detergent|spray|tezaab|acid|phenyl|diesel"],
    ["pests", "insects?|ants?|rat|rats|mouse|mice|cockroach|cockroaches|keeray|keera|keere|chuha|chuhay|chuhe|droppings|weevils?|chunti|chuntiyan"],
    ["floor", "floor|farsh|zameen|sweepings?|swept|jhaaru|jharu"],
    ["returned", "returned|return|wapas|wapsi|customer return"],
    ["burnt", "burnt|burned|jala|jali|jale|jal gaya|jal gaye|charred"],
    ["filling", "cream|filling|filled|keema|chicken|meat|custard"]
  ];
  for (const [id, words] of list) if (hazard(t, words)) d.hazards.push(id);

  const cause: Cause | undefined =
    has(t, "slicer", "slicing", "cutting", "katai", "cutter") ? "slicing"
    : has(t, "packing", "packaging", "pack karte") ? "packing"
    : has(t, "overbaked", "overbake", "zyada bake", "burnt", "jal gaya", "jal gaye", "jala") ? "overbake"
    : has(t, "unsold", "not sold", "bik nahi", "nahi bika", "nahi biki", "bacha", "bachi", "leftover") ? "unsold"
    : has(t, "dropped", "gir gaya", "gir gaye", "gir gayi", "transport", "tray gir gayi") ? "handling" : undefined;
  if (cause) d.cause = cause;
  return d;
}
