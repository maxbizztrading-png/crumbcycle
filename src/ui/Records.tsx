import { useState } from "react";
import { toCsv, totals } from "../core/ledger.js";
import { freeKg } from "../core/plan.js";
import { assess } from "../core/gate.js";
import { pathway } from "../core/pathways.js";
import { day, kg, money, TYPE } from "./bits.js";
import { Status } from "./Today.js";
import type { Store } from "./store.js";
import { useActive } from "./Demo.js";

export function Records({ store }: { store: Store }) {
  // One workspace at a time: the list, the totals and the CSV never mix simulated and real records.
  const s = useActive(store);
  const [said, setSaid] = useState(""), t = totals(s.lots, s.runs, s.settings), c = s.settings.currency;
  const lots = [...s.lots].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), csv = () => toCsv(s.lots, s.runs, s.settings), sample = s.lots.some(l => l.sample);
  const download = () => { const u = URL.createObjectURL(new Blob(["﻿" + csv()], { type: "text/csv;charset=utf-8" })); const a = document.createElement("a"); a.href = u; a.download = `crumbcycle-${sample ? "simulated-" : ""}${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); };
  const copy = () => navigator.clipboard.writeText(csv()).then(() => setSaid("Copied. Paste it into a spreadsheet."), () => setSaid("Copying is blocked in this browser."));
  if (!lots.length) return <section className="empty"><h1>No records yet</h1><a className="btn" href="#/record">Record crumbs</a></section>;
  return <>
    <div className="line between"><h1>Records</h1><div className="line noprint">{!__SINGLE__ && <button className="btn small" onClick={download}>Download CSV</button>}<button className="btn small quiet" onClick={copy}>Copy as CSV</button>{!__SINGLE__ && <button className="btn small quiet" onClick={() => window.print()}>Print report</button>}</div></div>
    {said && <div className="msg ok" role="status">{said}</div>}
    <section className="report"><h2>{s.settings.bakery}{sample && " (simulated records only)"}</h2>
      <dl className="facts"><dt>Recorded</dt><dd>{kg(t.recorded)}</dd><dt>Reused as food or feed</dt><dd>{kg(t.recovered)}</dd><dt>Kept out of the bin</dt><dd>{kg(t.diverted)}, {Math.round(t.rate * 100)}%</dd><dt>Binned</dt><dd>{kg(t.binned)}, including failed trials</dd><dt>Waiting or planned</dt><dd>{kg(t.open + t.planned)}</dd><dt>Gained</dt><dd>{money(t.money, c)}</dd></dl></section>
    <div className="table"><table><thead><tr><th>Lot</th><th>Date</th><th>What</th><th className="n">Weight</th><th>Safety</th><th>What happened</th></tr></thead><tbody>{lots.map(l => {
      const runs = s.runs.filter(r => r.lotId === l.id && r.status !== "skipped"), free = freeKg(l, s.runs);
      return <tr key={l.id}><td><a href={`#/lot/${l.id}`}>{l.id}</a></td><td>{day(l.createdAt)}</td><td>{l.product}<small>{TYPE[l.type]}</small></td><td className="n">{kg(l.kg)}</td><td><Status s={assess(l).status} /></td>
        <td>{runs.map(r => <small key={r.id}><a href={`#/job/${r.id}`}>{pathway(r.pathwayId)!.short}</a> {kg(r.actualKg ?? r.plannedKg)}{r.status === "planned" ? ", planned" : r.passed === false ? ", failed" : ""}</small>)}{l.binnedKg ? <small>Binned {kg(l.binnedKg)}</small> : null}{l.binnedKg === undefined && free > 0.05 && <small>Waiting {kg(free)}</small>}</td></tr>; })}</tbody></table></div>
  </>;
}
