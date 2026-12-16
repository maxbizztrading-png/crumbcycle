import { useState } from "react";
import { declaredAllergens, fits, pathway } from "../core/pathways.js";
import { freeKg, isProven } from "../core/plan.js";
import { actualMoney } from "../core/ledger.js";
import { Choice, day, Field, kg, money, TYPE } from "./bits.js";
import { now, type Store } from "./store.js";

export function JobPage({ store: s, id }: { store: Store; id: string }) {
  const r = s.runs.find(x => x.id === id), lot = s.lots.find(l => l.id === r?.lotId), p = r && pathway(r.pathwayId);
  const [urdu, setUrdu] = useState(false);
  const [w, setW] = useState(""), [m, setM] = useState(""), [ok, setOk] = useState<"yes" | "no" | "">(""), [who, setWho] = useState(""), [tried, setTried] = useState(false);
  if (!r || !lot || !p) return <section className="empty"><h1>Job not found</h1><a className="btn" href="#/plan">See the plan</a></section>;
  const c = s.settings.currency, safe = fits(lot, p, s.settings), max = r.plannedKg + freeKg(lot, s.runs), n = Number(w), cash = Number(m), sale = p.earns === "sale";
  const e = {
    w: !(n > 0) ? "Enter the weight from the scale." : n > max + 0.051 ? `This lot only has ${kg(max)} left.` : "",
    m: sale && (m === "" || !(cash >= 0)) ? "Enter the money received, or 0." : "", ok: ok ? "" : "Choose a result."
  };
  const finish = (ev: React.FormEvent) => {
    ev.preventDefault(); setTried(true);
    if (e.w || e.m || e.ok) return;
    const done = { ...r, status: "done" as const, actualKg: Math.min(n, max), moneyIn: sale ? cash : undefined, passed: ok === "yes", worker: who.trim().slice(0, 40) || undefined, doneAt: now(), money: undefined };
    s.saveRuns([{ ...done, money: Math.round(actualMoney(done, lot, s.settings) * 100) / 100 }]);
  };
  const firstTime = p.needsTrial && !isProven(p.id, s.runs.filter(x => x.id !== r.id));
  return <>
    <p className="crumbline"><a href="#/plan">Plan</a> / <a href={`#/lot/${lot.id}`}>{lot.id}</a> / {r.id}</p>
    <section className="card-sheet" id="card">
      <div className="line between"><h1>{kg(r.status === "done" ? r.actualKg! : r.plannedKg)}: {p.name}</h1><div className="line noprint">
        <Choice label="Language" value={urdu ? "ur" : "en"} onChange={v => setUrdu(v === "ur")} options={[["en", "English"], ["ur", "اردو"]]} />{!__SINGLE__ && <button className="btn small quiet" onClick={() => window.print()}>Print</button>}</div></div>
      <dl className="facts"><dt>Crumb lot</dt><dd>{lot.id}, {lot.product}, {TYPE[lot.type].toLowerCase()}, recorded {day(lot.createdAt)}</dd><dt>Allergens</dt><dd><b>{declaredAllergens(lot, p).join(", ") || "None recorded"}</b></dd><dt>Equipment</dt><dd>{p.equipment.join(", ")}</dd></dl>
      <ol className={urdu ? "steps ur" : "steps"} dir={urdu ? "rtl" : "ltr"} lang={urdu ? "ur" : "en"}>{(urdu ? p.stepsUr : p.steps).map(x => <li key={x}>{x}</li>)}</ol>
      <p><b>Safety:</b> {p.safety.join(" ")}</p>
      {p.id === "same-rusk" && r.status === "planned" && <p>At {s.settings.ruskPct}% of the flour, this goes into a batch that uses {kg(r.plannedKg / (s.settings.ruskPct / 100))} of flour.</p>}
    </section>
    {r.status === "done" ? <section className={`verdict ${r.passed === false ? "v-bin" : "v-food"}`}><h2>{r.passed === false ? "Recorded as failed" : "Done and weighed"}</h2>
      <p>{kg(r.actualKg!)} on {day(r.doneAt!)}{r.worker ? `, by ${r.worker}` : ""}. {r.passed === false ? `Not counted as waste saved. Cost ${money(-actualMoney(r, lot, s.settings), c)}.` : `Gained ${money(actualMoney(r, lot, s.settings), c)} against binning it.`}</p><a className="btn small quiet" href="#/today">See the total</a></section>
    : r.status === "skipped" ? <section className="verdict v-hold"><h2>Skipped</h2><p>The crumbs went back to waiting.</p></section>
    : !safe.ok ? <section className="verdict v-bin"><h2>Stop this job</h2><p>{safe.reason}</p><button className="btn small" onClick={() => s.saveRuns([{ ...r, status: "skipped" }])}>Cancel the job</button></section>
    : <form className="panel noprint" id="weigh" onSubmit={finish} noValidate><h2>Weigh it to finish</h2><p>Nothing is counted until you fill this in.</p>
      <div className="grid"><Field label="Crumbs really used, kg" error={tried ? e.w : ""}><input type="number" inputMode="decimal" step="any" min="0" value={w} onChange={x => setW(x.target.value)} /></Field>
        {sale && <Field label={`Money received, ${c}`} error={tried ? e.m : ""} hint="Only what was paid. Enter 0 if you gave it away."><input type="number" inputMode="decimal" min="0" value={m} onChange={x => setM(x.target.value)} /></Field>}
        <div className="field"><span>{firstTime ? "Was the trial good enough to repeat?" : "Was the result good?"}</span><Choice<"yes" | "no" | ""> label="Result" value={ok} onChange={setOk} options={[["yes", "Good"], ["no", "Failed, binned"]]} />{tried && e.ok && <em className="error">{e.ok}</em>}</div>
        <Field label="Done by (optional)"><input maxLength={40} value={who} onChange={x => setWho(x.target.value)} /></Field></div>
      <div className="line"><button className="btn">Finish job</button><button type="button" className="btn quiet" onClick={() => s.saveRuns([{ ...r, status: "skipped" }])}>Skip it</button></div></form>}
  </>;
}
