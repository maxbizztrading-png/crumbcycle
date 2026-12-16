import { freeKg } from "../core/plan.js";
import { assess } from "../core/gate.js";
import { totals } from "../core/ledger.js";
import { pathway } from "../core/pathways.js";
import { Bars, CAUSE, ScaleBar, TYPE, kg, money } from "./bits.js";
import type { Store } from "./store.js";
import { DemoCard, useActive } from "./Demo.js";

export function Today({ store }: { store: Store }) {
  const s = useActive(store);
  const t = totals(s.lots, s.runs, s.settings), c = s.settings.currency;
  const open = s.lots.filter(l => l.binnedKg === undefined && freeKg(l, s.runs) > 0.05);
  const jobs = s.runs.filter(r => r.status === "planned");
  if (!s.lots.length) return (
    <><section className="empty"><h1>Weigh your first crumbs</h1>
      <p>Put today's crumbs on the scale and record them. CrumbCycle checks whether they are safe to reuse, then shows where each kilo should go.</p>
      <a className="btn" href="#/record">Record crumbs</a> <button className="btn quiet" onClick={s.loadSample}>Show the simulated bakery</button></section><DemoCard store={store} /></>
  );
  const top = t.causes[0];
  return <>
    <section className="hero">
      <p className="lead">{s.settings.bakery}</p>
      <h1><b>{kg(t.diverted)}</b> of {kg(t.recorded)} kept out of the bin</h1>
      <p>{Math.round(t.rate * 100)}% saved. Counted from the scale after each job, never from a plan.</p>
      <ScaleBar big total={t.recorded} parts={[
        { label: "Food", kg: t.food, tone: "food" }, { label: "Animal feed", kg: t.feed, tone: "feed" }, { label: "Compost", kg: t.compost, tone: "compost" },
        { label: "Binned", kg: t.binned, tone: "bin" }, { label: "Planned", kg: t.planned, tone: "food", planned: true }, { label: "Waiting", kg: t.open, tone: "open" }]} />
    </section>

    <DemoCard store={store} />

    <section className="next">
      {jobs.length > 0 && <a className="action" href="#/plan"><b>{jobs.length} {jobs.length === 1 ? "job" : "jobs"} to finish</b><span>Weigh the result to count it</span></a>}
      {open.length > 0 && <a className="action" href="#/plan"><b>{kg(open.reduce((a, l) => a + freeKg(l, s.runs), 0))} waiting for a plan</b><span>{open.length} {open.length === 1 ? "lot" : "lots"}</span></a>}
      <a className="action strong" href="#/record"><b>Record crumbs</b><span>Takes about a minute</span></a>
    </section>

    <section className="two">
      <div className="figures">
        <h2>What it was worth</h2>
        <dl>
          <div><dt>Gained from finished jobs</dt><dd>{money(t.money, c)}</dd></div>
          <div className="est"><dt>Estimate for planned jobs</dt><dd>{money(t.projected, c)}</dd></div>
          <div className="est"><dt>Climate effect, rough guide</dt><dd>{t.co2e.toFixed(0)} kg CO₂e</dd></div>
        </dl>
        <p className="fine">Cash received or flour not bought, less labour and packing, plus disposal you did not pay. <a href="#/method">How this is worked out</a></p>
      </div>
      <div>
        <h2>Best routes so far</h2>
        {t.routes.length ? <Bars rows={t.routes.slice(0, 5).map(r => ({ label: pathway(r.id)!.short, value: r.kg, text: `${kg(r.kg)}, ${money(r.money, c)}` }))} /> : <p>No finished jobs yet.</p>}
      </div>
    </section>

    <section className="two">
      <div><h2>Where crumbs come from</h2><Bars rows={t.causes.slice(0, 5).map(x => ({ label: CAUSE[x.cause].name, value: x.kg, text: kg(x.kg) }))} /></div>
      {top && <div className="fix"><h2>Fix this first</h2><p><b>{CAUSE[top.cause].name}</b> makes {Math.round(100 * top.kg / t.recorded)}% of your crumbs. {CAUSE[top.cause].tip}</p><p className="fine">Crumbs you never make are worth more than any reuse.</p></div>}
    </section>

    {open.length > 0 && <section><h2>Waiting lots</h2><ul className="rows">{open.map(l => <li key={l.id}><a href={`#/lot/${l.id}`}><b>{kg(freeKg(l, s.runs))}</b><span>{l.product}, {TYPE[l.type].toLowerCase()}</span><Status s={assess(l).status} /></a></li>)}</ul></section>}
  </>;
}
export function Status({ s }: { s: ReturnType<typeof assess>["status"] }) {
  return <span className={`status st-${s}`}>{{ food: "Can be food", feed: "Feed only", compost: "Compost only", bin: "Must be binned", hold: "Needs a check" }[s]}</span>;
}
