import { useEffect, useMemo, useState } from "react";
import { EMPTY_PILOT, MIN_DAYS, localToday, checkIntervention, checkMeasurement, recovery, simulatedPilot, summarise, type PilotStore } from "../core/pilot.js";
import { totals, type DayRecord } from "../core/history.js";
import { Field, kg, money } from "./bits.js";
import { newId, type Store } from "./store.js";

/** Kept on this device only. Never part of the cloud copy, the CSV export or the repository. */
const KEY = "crumbcycle.pilot.v1";
function load(): PilotStore {
  try { const p = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (p && Array.isArray(p.measurements)) return { intervention: p.intervention ?? null, measurements: p.measurements }; } catch { /* start empty */ }
  return EMPTY_PILOT;
}

type KindId = "owner" | "simulated" | "measured" | "estimate" | "pending";
const KIND: Record<KindId, string> = { owner: "Owner-supplied record", simulated: "Simulated", measured: "Measured", estimate: "Estimate", pending: "Pending" };
const Tag = ({ k }: { k: KindId }) => <span className={`tag k-${k}`}>{KIND[k]}</span>;
const dateText = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const per = (v: number | null) => (v === null ? "—" : `${v.toFixed(2)} kg`);
const signed = (v: number) => `${v > 0.005 ? "+" : v < -0.005 ? "−" : ""}${Math.abs(v).toFixed(2)} kg`;

export function PilotEvidence({ store: s, simulated, ownerDays }: { store: Store; simulated: boolean; ownerDays: DayRecord[] }) {
  const [own, setOwn] = useState<PilotStore>(load), [err, setErr] = useState<string[]>([]), [said, setSaid] = useState("");
  const [m, setM] = useState({ date: "", producedKg: "", floorKg: "", note: "" }), [iv, setIv] = useState({ date: "", description: "" });
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(own)); } catch { setErr(["This browser could not keep the measurements."]); } }, [own]);

  const pilot = useMemo(() => (simulated ? simulatedPilot() : own), [simulated, own]);
  const sum = useMemo(() => summarise(pilot), [pilot]);
  // Simulated and real outcomes never meet: each view reads only its own records and settings.
  const settings = simulated ? s.demoSettings : s.bakerySettings, c = settings.currency;
  const rec = useMemo(() => recovery(s.lots.filter(l => !!l.sample === simulated), s.runs.filter(r => !!r.sample === simulated), settings), [s.lots, s.runs, settings, simulated]);
  const owner = !simulated && ownerDays.length ? totals(ownerDays) : null;
  const mk: KindId = simulated ? "simulated" : "measured";

  const addMeasurement = (e: React.FormEvent) => {
    e.preventDefault(); setSaid("");
    const x = { date: m.date, producedKg: Number(m.producedKg === "" ? NaN : m.producedKg), floorKg: Number(m.floorKg === "" ? NaN : m.floorKg) };
    const bad = checkMeasurement(x); setErr(bad); if (bad.length) return;
    const replaced = own.measurements.some(y => y.date === x.date);
    setOwn({ ...own, measurements: [...own.measurements.filter(y => y.date !== x.date), { id: newId("M"), ...x, note: m.note.trim().slice(0, 120) || undefined }] });
    setM({ date: "", producedKg: "", floorKg: "", note: "" }); setSaid(replaced ? "Saved. It replaced the measurement for that date." : "Saved.");
  };
  const saveChange = (e: React.FormEvent) => {
    e.preventDefault(); setSaid("");
    const x = { date: iv.date, description: iv.description.trim().slice(0, 120) };
    const bad = checkIntervention(x); setErr(bad); if (bad.length) return;
    setOwn({ ...own, intervention: x }); setSaid("Saved the change.");
  };
  const print = () => { document.body.classList.add("print-evidence"); addEventListener("afterprint", () => document.body.classList.remove("print-evidence"), { once: true }); window.print(); };

  const verdict = {
    "no-change-recorded": "No prevention change recorded yet. Record what was changed and when, then measure days before and after it.",
    "pending-before": "Pending: no measured days before the change. Without them there is nothing to compare with.",
    "pending-after": "Pending: no measured days since the change. Nothing is assumed until they are measured.",
    "too-early": `Too early to judge: at least ${MIN_DAYS} measured days are needed on each side.`,
    measured: ""
  }[sum.status];

  return <section id="evidence" className="evidence">
    <h2>Pilot evidence</h2>
    <p className="printonly">{settings.bakery} · printed {dateText(localToday())} · CrumbCycle pilot evidence summary</p>
    {simulated && <div className="simbanner" role="note"><b>Simulated pilot.</b> Every number in this section is invented by a formula for the demo. Nothing here was measured.</div>}
    <p>Did a change to how crumbs are caught lower floor loss, and what did weighed recovery earn over selling to the feed buyer? Each figure is labelled: <Tag k="owner" /> <Tag k="simulated" /> <Tag k="measured" /> <Tag k="estimate" /> <Tag k="pending" /></p>

    <h3>Prevention change</h3>
    {pilot.intervention ? <p><b>{pilot.intervention.description}</b>, from {dateText(pilot.intervention.date)}. <Tag k={simulated ? "simulated" : "measured"} /></p> : <p>None recorded yet. <Tag k="pending" /></p>}
    {!simulated && <form className="noprint grid" onSubmit={saveChange}>
      <Field label="Date the change started"><input type="date" value={iv.date} onChange={e => setIv({ ...iv, date: e.target.value })} /></Field>
      <Field label="What was changed"><input maxLength={120} placeholder="Catch tray under the slicer" value={iv.description} onChange={e => setIv({ ...iv, description: e.target.value })} /></Field>
      <div className="line"><button className="btn small">{pilot.intervention ? "Replace the change" : "Save the change"}</button></div>
    </form>}

    <h3>Floor loss for every 100 kg baked</h3>
    <div className="table"><table><thead><tr><th>Period</th><th className="n">Days</th><th className="n">Baked</th><th className="n">Floor loss</th><th className="n">Per 100 kg</th><th>Kind</th></tr></thead><tbody>
      {owner && <tr><td>Owner's records before CrumbCycle<small>{dateText(owner.from)} to {dateText(owner.to)}</small></td><td className="n">{owner.days}</td><td className="n">{kg(owner.productionKg)}</td><td className="n">{kg(owner.floorKg)}</td><td className="n">{per(owner.productionKg > 0 ? (100 * owner.floorKg) / owner.productionKg : null)}</td><td><Tag k="owner" /></td></tr>}
      {[["Before the change", sum.before], ["After the change", sum.after]].map(([name, p]) => { const q = p as typeof sum.before; return <tr key={name as string}>
        <td>{name as string}{q.days > 0 && <small>{dateText(q.from)} to {dateText(q.to)}</small>}</td><td className="n">{q.days}</td><td className="n">{q.days ? kg(q.producedKg) : "—"}</td><td className="n">{q.days ? kg(q.floorKg) : "—"}</td><td className="n">{per(q.per100)}</td><td><Tag k={q.days ? mk : "pending"} /></td></tr>; })}
      <tr><td><b>Change</b></td><td /><td /><td /><td className="n"><b>{sum.change === null ? "—" : signed(sum.change)}</b></td><td><Tag k={sum.change === null ? "pending" : mk} /></td></tr>
    </tbody></table></div>
    {verdict ? <p className="msg">{verdict}</p> : <p>Floor loss went from <b>{per(sum.before.per100)}</b> to <b>{per(sum.after.per100)}</b> for every 100 kg baked{sum.range && <>, a change of {signed(sum.change!)} (95% range {signed(sum.range[0])} to {signed(sum.range[1])}, from resampling the measured days)</>}. {sum.range && sum.range[0] < 0 && sum.range[1] > 0 ? "The range includes no change, so this could be chance." : ""}</p>}
    {owner && <p className="fine">The owner's earlier records are context only. They were not measured in this pilot and are not part of the before-and-after comparison.</p>}

    {!simulated && <details className="noprint"><summary>Record a day's measurement ({own.measurements.length} recorded)</summary>
      <form className="grid" onSubmit={addMeasurement}>
        <Field label="Date"><input type="date" value={m.date} onChange={e => setM({ ...m, date: e.target.value })} /></Field>
        <Field label="Baked that day, kg"><input type="number" inputMode="decimal" step="any" min="0" value={m.producedKg} onChange={e => setM({ ...m, producedKg: e.target.value })} /></Field>
        <Field label="Floor loss, kg" hint="Weighed, not estimated."><input type="number" inputMode="decimal" step="any" min="0" value={m.floorKg} onChange={e => setM({ ...m, floorKg: e.target.value })} /></Field>
        <Field label="Note (optional)"><input maxLength={120} value={m.note} onChange={e => setM({ ...m, note: e.target.value })} /></Field>
        <div className="line"><button className="btn small">Save measurement</button></div>
      </form>
      {own.measurements.length > 0 && <div className="table"><table><thead><tr><th>Date</th><th className="n">Baked</th><th className="n">Floor loss</th><th>Note</th><th /></tr></thead><tbody>
        {[...own.measurements].sort((a, b) => b.date.localeCompare(a.date)).map(x => <tr key={x.id}><td>{dateText(x.date)}</td><td className="n">{kg(x.producedKg)}</td><td className="n">{kg(x.floorKg)}</td><td>{x.note}</td>
          <td><button type="button" className="link" onClick={() => { if (confirm(`Delete the measurement for ${dateText(x.date)}?`)) setOwn({ ...own, measurements: own.measurements.filter(y => y.id !== x.id) }); }}>Delete</button></td></tr>)}
      </tbody></table></div>}
    </details>}
    {err.length > 0 && <div className="msg bad" role="alert">{err.join(" ")}</div>}
    {said && <p role="status">{said}</p>}

    <h3>Weighed recovery through CrumbCycle</h3>
    {rec.jobs === 0 ? <p>No weighed and approved jobs yet. <Tag k="pending" />{rec.pendingJobs > 0 && <> {rec.pendingJobs} {rec.pendingJobs === 1 ? "job is" : "jobs are"} planned and not yet weighed.</>}{rec.failedJobs > 0 && <> {rec.failedJobs} failed {rec.failedJobs === 1 ? "trial" : "trials"} so far ({money(rec.failedMoney, c)}), counted against any later benefit.</>}</p> : <>
      <dl className="facts">
        <dt>Kept out of the bin, weighed and good</dt><dd>{kg(rec.kg)} in {rec.jobs} {rec.jobs === 1 ? "job" : "jobs"} <Tag k={mk} /></dd>
        <dt>Money from those jobs</dt><dd>{money(rec.money, c)} <Tag k={mk} /></dd>
        {rec.failedJobs > 0 && <><dt>Failed trials, counted against the plan</dt><dd>{rec.failedJobs} failed or without a quality result, {kg(rec.failedKg)}: {money(rec.failedMoney, c)} from those jobs <Tag k={mk} />{rec.failedComparedKg > 0 && <>, and the feed income their {kg(rec.failedComparedKg)} would have earned</>}</dd></>}
        <dt>Same kilos sold as feed</dt><dd>{rec.comparedKg + rec.failedComparedKg > 0 ? <>{money(rec.feedMoney, c)} for {kg(rec.comparedKg + rec.failedComparedKg)}{rec.failedComparedKg > 0 && <>, failed trials included</>} <Tag k="estimate" /></> : <>No lot that could also go to feed <Tag k="pending" /></>}</dd>
        <dt>Net benefit over feed</dt><dd>{rec.comparedKg + rec.failedComparedKg > 0 ? <><b>{money(rec.netOverFeed, c)}</b> <Tag k="estimate" /></> : <>— <Tag k="pending" /></>}</dd>
        {rec.notComparableKg > 0 && <><dt>Not compared with feed</dt><dd>{kg(rec.notComparableKg)} could never have gone to feed (for example floor contact), so they are left out of the comparison.</dd></>}
        {rec.pendingJobs > 0 && <><dt>Not counted yet</dt><dd>{rec.pendingJobs} planned and not yet weighed.</dd></>}
      </dl>
      <p className="fine">The feed figure uses the feed price in My bakery ({c} {(settings.prices.feed?.likely ?? 0).toLocaleString("en")} a kg when set) and the same labour and disposal costs. Net benefit is money from good jobs, plus the result of failed trials, minus what all those kilos would have earned as feed. It is an estimate of what the bakery would have earned, not a record.</p>
    </>}

    <h3>What this does not show</h3>
    <ul className="prose fine">
      <li>A before-and-after difference is an association, not proof that the change caused it. Season, staff and production also change.</li>
      <li>Missing days are not filled in. A period with no measurements stays pending.</li>
      <li>Owner-supplied history was not weighed through CrumbCycle and is never counted as recovery.</li>
      {!simulated && <li>These measurements stay in this browser. They are not uploaded, synced or exported. Share the printout only with the owner's approval.</li>}
    </ul>
    <div className="line noprint"><button type="button" className="btn small quiet" onClick={print}>Print evidence summary</button></div>
  </section>;
}
