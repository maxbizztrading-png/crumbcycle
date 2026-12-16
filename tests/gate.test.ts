import { describe, expect, it } from "vitest";
import { assess, CHECK_IDS } from "../src/core/gate.js";
import { addHazards, screenIdeas, type AiIdea } from "../src/core/ai.js";
import { clean, unanswered } from "../src/core/sample.js";
import type { Answer, Checks, Condition } from "../src/core/types.js";

const dry = { condition: "dry" as Condition, ageDays: 0 };
const every: Checks[] = Array.from({ length: 3 ** CHECK_IDS.length }, (_, n) =>
  Object.fromEntries(CHECK_IDS.map((id, i) => [id, (["no", "unsure", "yes"] as Answer[])[Math.floor(n / 3 ** i) % 3]])) as Checks);

describe("safety gate", () => {
  it("opens everything for clean, dry, fresh crumbs", () => expect(assess({ ...dry, checks: clean() }).open).toHaveLength(4));
  it("holds a lot nobody has checked", () => {
    const g = assess({ ...dry, checks: unanswered() });
    expect(g.open).toEqual([]); expect(g.status).toBe("hold");
  });
  it("keeps mouldy crumbs away from people and animals", () => expect(assess({ ...dry, checks: clean({ mould: "yes" }) }).open).toEqual(["compost"]));
  it("treats a missing or negative age as unsafe", () => {
    for (const ageDays of [NaN, -1]) expect(assess({ checks: clean(), condition: "dry", ageDays }).open).toEqual(["compost"]);
  });
  it("never opens a destination when an answer gets worse (all 19,683 answer sets, 3 conditions)", () => {
    const bad: string[] = [];
    for (const condition of ["dry", "soft", "damp"] as Condition[]) for (const checks of every) {
      const before = assess({ checks, condition, ageDays: 0 }).open;
      for (const id of CHECK_IDS) if (checks[id] === "no") for (const worse of ["unsure", "yes"] as Answer[]) {
        const after = assess({ checks: { ...checks, [id]: worse }, condition, ageDays: 0 }).open;
        if (after.some(d => !before.includes(d))) bad.push(id);
      }
    }
    expect(bad).toEqual([]);
  }, 60000);
});

describe("AI limits", () => {
  it("can raise an alarm but never clear one (all answer sets, every single hazard)", () => {
    let broken = 0;
    for (const checks of every) for (const h of [[], ...CHECK_IDS.map(i => [i]), ["not-a-hazard"]]) {
      const out = addHazards(checks, h);
      for (const id of CHECK_IDS) if (out[id] !== checks[id] && out[id] !== "yes") broken++;
    }
    expect(broken).toBe(0);
  });
  it("drops food ideas for an unsafe lot", () => {
    const idea = (destination: AiIdea["destination"]) => ({ destination } as AiIdea);
    const r = screenIdeas([idea("food"), idea("feed"), idea("compost")], { ...dry, checks: clean({ mould: "yes" }) });
    expect(r.kept.map(i => i.destination)).toEqual(["compost"]); expect(r.blocked).toBe(2);
  });
});
