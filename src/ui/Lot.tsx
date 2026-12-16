import { useState } from "react";
import { assess, CHECKS, CHECK_IDS } from "../core/gate.js";
import { declaredAllergens, feasibility, fits, moneyPerKg, PATHWAYS, pathway } from "../core/pathways.js";
import { capacity, freeKg, isProven } from "../core/plan.js";
import type { AiIdea } from "../core/ai.js";
import type { Answer, Lot as LotT } from "../core/types.js";
import { Choice, Cite, day, DEST, kg, money, ScaleBar, TYPE } from "./bits.js";
import { newId, now, post, type Store } from "./store.js";

const EVID = { studied: "Studied", practice: "Common practice", idea: "Idea to test" };

export function LotPage({ store: s, id }: { store: Store; id: string }) {
  const lot = s.lots.find(l => l.id === id);
  const [ideas, setIdeas] = useState<{ kept: AiIdea[]; blocked: number }>(), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [closing, setClosing] = useState(false), [rechecking, setRechecking] = useState(false);
  if (!lot) return <section className="empty"><h1>Lot not found</h1><a className="btn" href="#/records">See all records</a></section>;
  const gate = assess(lot), free = freeKg(lot, s.runs), c = s.settings.currency;
  const runs = s.runs.filter(r => r.lotId === id);
  const sumTo = (d: string[], st: string) => runs.filter(r => r.status === st && d.includes(pathway(r.pathwayId)!.destination)).reduce((a, r) => a + (st === "done" ? r.actualKg ?? 0 : r.plannedKg), 0);
  const routes = PATHWAYS.map(p => ({ p, fit: fits(lot, p, s.settings), f: feasibility(p, s.settings, lot.disposalPerKg, isProven(p.id, s.runs)) }))
    .sort((a, b) => +b.fit.ok - +a.fit.ok || b.f.score - a.f.score);
  const good = routes.filter(r => r.fit.ok), shut = routes.filter(r => !r.fit.ok);
  const getIdeas = async () => {
    setBusy(true); setErr("");
    try {
      setIdeas(await post("/api/ideas", {
        product: lot.product, type: lot.type, kg: lot.kg, condition: lot.condition, ageDays: lot.ageDays, flavour: lot.flavour, allergens: lot.allergens,
        location: lot.location, currency: c, flourPrice: s.settings.flourPrice, checks: lot.checks, known: PATHWAYS.map(p => p.name)
      }));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const start = (pid: string) => {
    const cap = capacity(pathway(pid)!, s.settings, s.runs), amount = Math.floor(Math.min(free, cap.kg) * 10 + 1e-6) / 10;
    if (amount < 0.1) return;
    const r = { id: newId("J"), lotId: lot.id, pathwayId: pid, createdAt: now(), updatedAt: now(), plannedKg: amount, status: "planned" as const, sample: lot.sample };
    s.saveRuns([r]); location.hash = `#/job/${r.id}`;
  };
  return <>
    <p className="crumbline"><a href="#/records">Records</a> / {lot.id}{lot.sample && <span className="tag">Simulated</span>}</p>
    <h1>{kg(lot.kg)} of {TYPE[lot.type].toLowerCase()}</h1>
    <p>{lot.product}. {lot.condition[0].toUpperCase() + lot.condition.slice(1)}, {lot.ageDays === 0 ? "made the same day" : `${lot.ageDays} ${lot.ageDays === 1 ? "day" : "days"} old`} when recorded on {day(lot.createdAt)}. {lot.location}. Filled in by {lot.filledBy}.</p>
    {lot.photo && <img className="thumb" src={lot.photo} alt={`Photo of lot ${lot.id}`} />}
    <ScaleBar total={lot.kg} parts={[
      { label: "Food", kg: sumTo(["same", "food"], "done"), tone: "food" }, { label: "Animal feed", kg: sumTo(["feed"], "done"), tone: "feed" }, { label: "Compost", kg: sumTo(["compost"], "done"), tone: "compost" },
      { label: "Binned", kg: lot.binnedKg ?? 0, tone: "bin" }, { label: "Planned", kg: runs.filter(r => r.status === "planned").reduce((a, r) => a + r.plannedKg, 0), tone: "food", planned: true }, { label: "Waiting", kg: free, tone: "open" }]} />

    <section className={`verdict v-${gate.status}`}>
      <h2>{{ food: "Safe to consider for food", feed: "For animal feed, not for people", compost: "For compost only", bin: "Put this in the bin", hold: "Stop: a person must check this first" }[gate.status]}</h2>
      {gate.toCheck.length > 0 && <p>Answer these before anything is planned: {gate.toCheck.join(" ")}</p>}
      {gate.findings.filter(f => f.certain).map(f => <p key={f.id}>{f.why} {f.source && <Cite ids={[f.source]} />}</p>)}
      {gate.findings.length === 0 && <p>No warning was reported and the crumbs are within the age limit. This is a screening step. It is not a lab test or a food-safety certificate.</p>}
      {lot.binnedKg === undefined && <button className="link" onClick={() => setRechecking(v => !v)}>{rechecking ? "Done checking" : "Change the checks"}</button>}
      {rechecking && <Recheck lot={lot} store={s} />}
    </section>

    {runs.length > 0 && <section><h2>Jobs from this lot</h2><ul className="rows">{runs.map(r => <li key={r.id}><a href={`#/job/${r.id}`}><b>{kg(r.actualKg ?? r.plannedKg)}</b><span>{pathway(r.pathwayId)!.name}</span>
      <span className={`status ${r.status === "done" ? r.passed === false ? "st-bin" : "st-food" : "st-hold"}`}>{r.status === "done" ? r.passed === false ? "Failed" : "Weighed" : r.status === "skipped" ? "Skipped" : "Planned"}</span></a></li>)}</ul></section>}

    <section>
      <h2>Where it can go</h2>
      <p>Ranked by a simple score you can open and check. Prices marked as estimates are starting guesses. <a href="#/method">Change them to yours.</a></p>
      <div className="routes">{good.map(({ p, f }) => {
        const m = moneyPerKg(p, s.settings, lot.disposalPerKg), cap = capacity(p, s.settings, s.runs), price = s.settings.prices[p.id] ?? p.price;
        return <article key={p.id} className="route">
          <header><h3>{p.name}</h3><span className="score" title="Feasibility score">{f.score}<small>/100</small></span></header>
          <p className="meta"><span className={`tag e-${p.evidence}`}>{isProven(p.id, s.runs) ? "Worked here" : EVID[p.evidence]}</span><span className="tag">{DEST[p.destination]}</span>{cap.trial && <span className="tag">Trial first: {kg(p.trialKg)}</span>}</p>
          <p className="gain"><b>{p.earns === "sale" ? `${money(m.low, c)} to ${money(m.high, c)}` : money(m.likely, c)}</b> per kg, estimated gain over binning it</p>
          <p>{p.evidenceNote} <Cite ids={p.sources} /></p>
          <details><summary>Steps, equipment and money</summary>
            <ol>{p.steps.map(x => <li key={x}>{x}</li>)}</ol>
            <dl className="facts">
              <dt>Equipment</dt><dd>{p.equipment.join(", ")}</dd>
              {p.ingredients.length > 0 && <><dt>Ingredients</dt><dd>{p.ingredients.join(", ")}</dd></>}
              <dt>Buyers</dt><dd>{p.buyers}</dd>
              <dt>Cost</dt><dd>{money(m.costPerKg, c)} per kg of crumb, including {p.minutesPerKg} minutes of work. Estimate.</dd>
              <dt>Income</dt><dd>{p.earns === "flour" ? `Counts only the flour you do not buy, at ${money(s.settings.flourPrice, c)} per kg. Product sales are not credited to the crumbs.` : price ? `Sells at ${money(price.low, c)} to ${money(price.high, c)} per kg. ${s.settings.prices[p.id] ? "Your price." : "Our starting guess, not a market price."}` : "None. It only saves the disposal cost."}</dd>
              {m.breakEven !== undefined && <><dt>Break-even</dt><dd>Worth doing above {money(m.breakEven, c)} per kg sold.</dd></>}
              <dt>Allergens</dt><dd>{declaredAllergens(lot, p).join(", ") || "None recorded"}</dd>
              <dt>Safety</dt><dd>{p.safety.join(" ")}</dd>
              <dt>Score</dt><dd>Best use {f.parts.use} of 30, evidence {f.parts.evidence} of 30, money {f.parts.money} of 20, low effort {f.parts.effort} of 20.</dd>
            </dl></details>
          {free > 0.09 && cap.kg > 0.09 && <button className="btn small quiet" onClick={() => start(p.id)}>Start a {kg(Math.floor(Math.min(free, cap.kg) * 10 + 1e-6) / 10)} {cap.trial ? "trial" : "job"}</button>}
        </article>;
      })}</div>
      {shut.length > 0 && <details className="shut"><summary>{shut.length} {shut.length === 1 ? "route" : "routes"} ruled out</summary><ul>{shut.map(({ p, fit }) => <li key={p.id}><b>{p.name}.</b> {fit.reason}</li>)}</ul></details>}
      {free > 0.09 && good.length > 1 && <a className="btn" href="#/plan">Split this lot for me</a>}
    </section>

    <section><h2>Ideas from AI</h2>
      {s.server.ai ? <>
        <p>Untested ideas beyond the list above. They pass the same safety check, and they are never added to a plan or counted as results.</p>
        <button className="btn small quiet" disabled={busy || !gate.open.some(d => d !== "same")} onClick={getIdeas}>{busy ? "Thinking…" : ideas ? "Ask again" : "Ask for three ideas"}</button>
        {err && <div className="msg bad" role="alert">{err}</div>}
        {ideas && <div className="routes">{ideas.kept.map(i => <article className="route ai" key={i.name}><h3>{i.name}</h3><p className="meta"><span className="tag e-idea">AI idea, not verified</span><span className="tag">{DEST[i.destination]}</span></p><p>{i.why}</p><p><b>Biggest doubt:</b> {i.biggestDoubt}</p>
          <details><summary>Steps and guesses</summary><ol>{i.steps.map(x => <li key={x}>{x}</li>)}</ol><dl className="facts"><dt>Equipment</dt><dd>{i.equipment.join(", ")}</dd><dt>Buyers</dt><dd>{i.customer}</dd><dt>AI's price guess</dt><dd>Costs {money(i.costPerKg, c)}, sells at {money(i.pricePerKg, c)} per kg</dd><dt>Allergens</dt><dd>{[...new Set([...lot.allergens, ...i.addedAllergens])].join(", ")}</dd></dl></details></article>)}</div>}
        {ideas && ideas.blocked > 0 && <p className="fine">{ideas.blocked} {ideas.blocked === 1 ? "idea was" : "ideas were"} blocked by the safety check.</p>}
      </> : <p>AI is not switched on in this copy, so no AI ideas are shown. Everything above comes from rules and published studies.</p>}
    </section>

    {lot.binnedKg === undefined && <section>{closing ? <CloseLot lot={lot} free={free} store={s} done={() => setClosing(false)} /> : <button className="btn small quiet" onClick={() => setClosing(true)}>Close this lot</button>}</section>}
  </>;
}

function Recheck({ lot, store }: { lot: LotT; store: Store }) {
  return <ul className="checks">{CHECK_IDS.map(id => <li key={id} className={`a-${lot.checks[id]}`}><span>{CHECKS[id].question}</span>
    <Choice<Answer> label={CHECKS[id].question} value={lot.checks[id]} onChange={v => store.saveLot({ ...lot, checks: { ...lot.checks, [id]: v } })} options={[["no", "No"], ["yes", "Yes"], ["unsure", "Not sure"]]} /></li>)}</ul>;
}
function CloseLot({ lot, free, store, done }: { lot: LotT; free: number; store: Store; done: () => void }) {
  if (store.runs.some(r => r.lotId === lot.id && r.status === "planned"))
    return <div className="panel"><p>Finish or skip the planned jobs first, then close the lot.</p><button className="btn small quiet" onClick={done}>OK</button></div>;
  return <div className="panel"><p>{free > 0.004 ? <>The remaining <b>{kg(free)}</b> will be recorded as binned.</> : "All of this lot has been used."} You cannot add jobs after closing.</p>
    <div className="line"><button className="btn small" onClick={() => { store.saveLot({ ...lot, binnedKg: free }); done(); }}>Close lot</button><button className="btn small quiet" onClick={done}>Cancel</button></div></div>;
}
