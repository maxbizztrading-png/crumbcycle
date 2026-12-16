import { useMemo, useState } from "react";
import { bookedMinutes, freeKg, makePlan, type Goal } from "../core/plan.js";
import { useActive } from "./Demo.js";
import { assess } from "../core/gate.js";
import { fits, moneyPerKg, pathway } from "../core/pathways.js";
import { Choice, kg, money, ScaleBar, TYPE, type Segment } from "./bits.js";
import { newId, now, type Store } from "./store.js";

const tone = (id: string): Segment["tone"] => { const d = pathway(id)!.destination; return d === "feed" ? "feed" : d === "compost" ? "compost" : "food"; };

export function PlanPage({ store }: { store: Store }) {
  const s = useActive(store);
  const [goal, setGoal] = useState<Goal>("food"), [minutes, setMinutes] = useState(s.settings.minutesPerDay);
  const plan = useMemo(() => makePlan(s.lots, s.runs, s.settings, goal, minutes), [s.lots, s.runs, s.settings, goal, minutes]);
  const c = s.settings.currency, open = s.lots.filter(l => l.binnedKg === undefined && freeKg(l, s.runs) > 0.05);
  const held = open.filter(l => assess(l).status === "hold"), jobs = s.runs.filter(r => r.status === "planned");
  const total = open.reduce((a, l) => a + freeKg(l, s.runs), 0);
  const accept = () => s.saveRuns(plan.allocations.map(a => ({
    id: newId("J"), lotId: a.lotId, pathwayId: a.pathwayId, createdAt: now(), updatedAt: now(), plannedKg: a.kg, status: "planned", sample: s.lots.find(l => l.id === a.lotId)?.sample
  })));
  const merged = [...plan.allocations.reduce((m, a) => m.set(a.pathwayId, (m.get(a.pathwayId) ?? 0) + a.kg), new Map<string, number>())];
  return <>
    <h1>Plan</h1>
    {jobs.length > 0 && <section><h2>Jobs to finish</h2><ul className="rows">{jobs.map(r => <li key={r.id}><a href={`#/job/${r.id}`}><b>{kg(r.plannedKg)}</b><span>{pathway(r.pathwayId)!.name}</span><span className="status st-hold">Weigh it</span></a></li>)}</ul></section>}
    {!open.length ? <section className="empty small"><p>{jobs.length ? "Every open lot has a plan." : "No crumbs are waiting."}</p><a className="btn" href="#/record">Record crumbs</a></section> : <>
      <section className="controls">
        <div className="field"><span>What matters most today?</span><Choice<Goal> label="Goal" value={goal} onChange={setGoal} options={[["food", "Keep it as food"], ["money", "Most money"]]} /></div>
        <label className="field"><span>Time you can spend today: <b>{minutes} minutes</b>{bookedMinutes(s.runs) >= 1 && <small> ({Math.round(bookedMinutes(s.runs))} already taken by open jobs and jobs finished today)</small>}</span><input type="range" min="0" max="240" step="5" value={minutes} onChange={e => setMinutes(Number(e.target.value))} /></label>
      </section>
      {held.length > 0 && <div className="msg bad">{held.length === 1 ? "One lot is" : `${held.length} lots are`} held until a person finishes the checks: {held.map((l, i) => <span key={l.id}>{i > 0 && ", "}<a href={`#/lot/${l.id}`}>{kg(l.kg)} {TYPE[l.type].toLowerCase()}</a></span>)}.</div>}
      <section className="plan" id="plan">
        <h2>{kg(total)} waiting, split for you</h2>
        <ScaleBar big total={total} parts={[...merged.map(([id, v]) => ({ label: pathway(id)!.short, kg: v, tone: tone(id), planned: true })), { label: "No route today", kg: plan.unusedKg, tone: "open" as const }]} />
        {plan.allocations.length > 0 ? <>
          <ul className="alloc">{plan.allocations.map(a => { const l = s.lots.find(x => x.id === a.lotId)!, p = pathway(a.pathwayId)!; return <li key={a.lotId + a.pathwayId}>
            <b>{kg(a.kg)}</b><span><strong>{p.name}</strong>{a.trial && <span className="tag">Trial</span>}<small>from {l.product.toLowerCase()}, {TYPE[l.type].toLowerCase()}. About {Math.round(a.kg * p.minutesPerKg)} min.</small></span></li>; })}</ul>
          <p>Estimated gain <b>{money(plan.money.low, c)} to {money(plan.money.high, c)}</b>, in {Math.round(plan.minutes)} minutes.</p>
          <p className="fine">{plan.moreTime.kg > 0.2 || plan.moreTime.money > 5 ? `Time is the limit today. 30 more minutes would add about ${plan.moreTime.money > 5 ? money(plan.moreTime.money, c) : kg(plan.moreTime.kg)}.` : "More time would not change this plan. Demand, recipes and trial sizes are the limit."}{plan.allocations.some(a => a.trial) && " New routes start small, two at most at a time, and open up after one good result."}</p>
          <VsFeed store={s} allocations={plan.allocations} likely={plan.money.likely} />
          <button className="btn" onClick={accept}>Accept this plan</button>
        </> : <p>{held.length === open.length ? "Nothing can be planned until the checks are done." : "No safe route fits in this time. Add minutes, or check your demand limits."}</p>}
      </section></>}
  </>;
}

/** What the same kilos would earn as animal feed at the price the bakery already gets. */
function VsFeed({ store: s, allocations, likely }: { store: Store; allocations: { lotId: string; kg: number }[]; likely: number }) {
  const feed = pathway("feed")!, c = s.settings.currency, price = (s.settings.prices.feed ?? feed.price!).likely;
  let kgFeed = 0, alt = 0;
  for (const a of allocations) {
    const l = s.lots.find(x => x.id === a.lotId); if (!l || !fits(l, feed, s.settings).ok) continue;
    kgFeed += a.kg; alt += a.kg * moneyPerKg(feed, s.settings, l.disposalPerKg).likely;
  }
  const extra = likely - alt;
  return <div className="vsfeed" id="vs-feed"><h3>Compared with selling it all as feed</h3>
    <p>Selling these {kg(kgFeed)} as animal feed instead, at {c} {price} a kg, would gain about <b>{money(alt, c)}</b>. This plan's likely gain is <b>{money(likely, c)}</b>, so it {extra >= 0 ? <>adds about <b>{money(extra, c)}</b></> : <>earns about <b>{money(-extra, c)}</b> less, in exchange for keeping food as food</>}.</p>
    <p className="fine">Both use the same labour and disposal costs. Feed price from My bakery; prices for new products are estimates until a buyer pays.</p></div>;
}
