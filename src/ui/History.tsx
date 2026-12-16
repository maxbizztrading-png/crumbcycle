import { useEffect, useMemo, useRef, useState } from "react";
import {
  bySeason, mergeDays, parseHistory, preventionEstimate, reconcile, sha256, totals as dayTotals,
  type DayRecord, type HistoryStore, type Issue
} from "../core/history.js";
import { MODELS, experiment, type Kind, type Target } from "../core/forecast.js";
import { SIMULATED_SOURCE, simulatedHistory } from "../core/simulate.js";
import { demoActive } from "./mode.js";
import { totals as ledgerTotals } from "../core/ledger.js";
import { PATHWAYS, moneyPerKg, pathway } from "../core/pathways.js";
import { fullKg } from "../core/plan.js";
import { Bars, Choice, kg, money } from "./bits.js";
import type { Store } from "./store.js";
import { PilotEvidence } from "./Pilot.js";

/** Kept apart from the app's own records: never copied to the cloud, never counted as CrumbCycle's work. */
const KEY = "crumbcycle.history.v1";
const empty: HistoryStore = { files: [], days: [] };
function load(): HistoryStore {
  try { const d = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (d && Array.isArray(d.days) && Array.isArray(d.files)) return d; } catch { /* start empty */ }
  return empty;
}
const dateText = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const pct = (v: number, digits = 1) => `${v.toFixed(digits)}%`;
const EVIDENCE = { studied: 0, practice: 1, idea: 2 } as const;
const COLOR = { usable: "#1f8a5e", floor: "#c2410c", model: "#6b5fb5", actual: "#1c2a23" };
const KIND: Record<Kind, string> = { baseline: "Baseline", "given-baking": "Forecast given the day's baking", conditional: "Conditional estimate" };

interface Report { file: string; rowsRead: number; kept: number; added: number; replaced: number; unchanged: number; duplicates: string[]; issues: Issue[] }

export function History({ store: s }: { store: Store }) {
  const [h, setH] = useState<HistoryStore>(load);
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [season, setSeason] = useState("all");
  const [view, setView] = useState<"imported" | "simulated">(() => !load().days.length && demoActive() ? "simulated" : "imported");
  const sim = useMemo(simulatedHistory, []);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(h)); } catch { setErr("This browser could not keep the records. They will be gone when you close the page."); } }, [h]);

  async function importFile(file?: File) {
    if (!file) return;
    setErr(""); setBusy(true);
    try {
      if (file.size > 2e6) throw new Error("That file is over 2 MB. Daily records should be much smaller.");
      const bytes = await file.arrayBuffer();
      const raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const parsed = parseHistory(raw);
      if (!parsed.days.length) { setReport({ file: file.name, rowsRead: parsed.rowsRead, kept: 0, added: 0, replaced: 0, unchanged: 0, duplicates: parsed.duplicates, issues: parsed.issues }); return; }
      const hash = await sha256(bytes);
      const merged = mergeDays(h.days, parsed.days);
      const already = h.files.some(f => f.provenance.sha256 === hash);
      setH({
        days: merged.days,
        files: already ? h.files : [...h.files, { raw, provenance: { fileName: file.name.slice(0, 120), sha256: hash, bytes: bytes.byteLength, importedAt: new Date().toISOString(), source: "owner-supplied records, not weighed through CrumbCycle" } }]
      });
      setReport({ file: file.name, rowsRead: parsed.rowsRead, kept: parsed.days.length, added: merged.added, replaced: merged.replaced, unchanged: merged.unchanged, duplicates: parsed.duplicates, issues: parsed.issues });
    } catch (e) {
      setErr(e instanceof TypeError ? "This file is not plain UTF-8 text. Save it as CSV (UTF-8) and try again." : (e as Error).message);
    } finally { setBusy(false); if (input.current) input.current.value = ""; }
  }
  const remove = () => { if (confirm("Remove the imported records from this device? The original file on your computer is not touched.")) { setH(empty); setReport(null); setSeason("all"); } };
  const download = (f: HistoryStore["files"][number]) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([f.raw], { type: "text/csv;charset=utf-8" })); a.download = f.provenance.fileName; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const simulated = view === "simulated", days = simulated ? sim.days : h.days;
  const seasons = useMemo(() => bySeason(days), [days]);
  const shown = useMemo(() => season === "all" ? days : days.filter(d => d.season === season), [days, season]);
  const pick = (v: typeof view) => { setView(v); setSeason("all"); };

  return <>
    <section>
      <p className="crumbline">{simulated ? "Simulated history" : "Before CrumbCycle"}</p>
      <h1>{simulated ? "A simulated bakery's 100 days" : "The bakery's own records"}</h1>
      <p>Import the daily records the bakery kept before it used CrumbCycle. They set the baseline. <b>CrumbCycle did not weigh, sell or save any of these kilos</b>, so none of them count on the Today screen.</p>
      <div className="chips noprint" role="group" aria-label="Which records to show"><button aria-pressed={!simulated} onClick={() => pick("imported")}>Imported records ({h.days.length} days)</button><button aria-pressed={simulated} onClick={() => pick("simulated")}>Simulated demo (100 days)</button></div>
    </section>
    {simulated && <div className="simbanner" role="note"><b>Simulated data.</b> Invented by a formula for the demo. Not any bakery's records, and not a CrumbCycle result.</div>}

    {!simulated && <section className="panel noprint">
      <h2>{h.days.length ? "Import more days" : "Import daily records"}</h2>
      <p>A CSV with one row a day: production, total crumbs, usable crumbs, floor waste, sales and stock. A date already here is replaced, never added twice.</p>
      <p className="fine">The file stays in this browser. It is not uploaded, and it is not part of the cloud copy. Get the owner's approval before you share anything shown here.</p>
      <div className="line"><label className="btn small">{busy ? "Reading…" : "Choose CSV file"}<input ref={input} hidden type="file" accept=".csv,text/csv" onChange={e => importFile(e.target.files?.[0])} /></label>
        {h.days.length > 0 && <button className="btn small quiet" onClick={remove}>Remove from this device</button>}</div>
      {err && <p className="msg bad" role="alert">{err}</p>}
      {report && <ImportReport r={report} />}
      {!h.days.length && <p>No records? <button className="link" onClick={() => pick("simulated")}>Explore 100 simulated days</button> to see what this page does.</p>}
    </section>}

    {days.length > 0 && <>
      {simulated ? <section className="panel"><h2>Where these figures come from</h2><p>{SIMULATED_SOURCE}</p><p className="fine">The simulated file went through the same import checks as a real one: {sim.rowsRead} rows read, {sim.days.length} kept, {sim.issues.length} issues.</p></section>
        : <><Provenance h={h} onDownload={download} /><Compare store={s} days={h.days} /></>}
      <div className="chips noprint" role="group" aria-label="Season">
        {[["all", "All days"], ...seasons.map(x => [x.season, x.season])].map(([v, t]) => <button key={v} aria-pressed={season === v} onClick={() => setSeason(v)}>{t}</button>)}
      </div>
      <Figures days={shown} store={s} />
      <section><h2>Day by day</h2><p className="fine">Usable crumbs were sold as animal feed. Floor waste was thrown away. Point at a day for its figures.</p><DailyChart days={shown} />
        <details><summary>Show the days as a table</summary><DayTable days={shown} /></details></section>
      <section className="two">
        <div><h2>Floor waste by season</h2><p className="fine">Kilos lost to the floor for every 100 kg baked. Dividing by production makes busy and quiet seasons comparable.</p>
          <Bars rows={seasons.map(x => ({ label: `${x.season} (${x.days} days, ${x.humidityPct.toFixed(0)}% humidity)`, value: x.floorPer100, text: `${x.floorPer100.toFixed(2)} kg` }))} />
          <SeasonTable rows={seasons} currency={s.settings.currency} /></div>
        <Stock days={days} />
      </section>
      <NextRupee days={days} store={s} simulated={simulated} />
      <Forecast days={days} />
    </>}
    <PilotEvidence store={s} simulated={simulated} ownerDays={h.days} />
  </>;
}

function ImportReport({ r }: { r: Report }) {
  const errors = r.issues.filter(i => i.level === "error"), warnings = r.issues.filter(i => i.level === "warning");
  return <div className={`msg ${r.kept ? "" : "bad"}`} role="status">
    <p><b>{r.file}:</b> {r.rowsRead} rows read, {r.kept} kept. {r.added} new {r.added === 1 ? "day" : "days"}, {r.replaced} replaced, {r.unchanged} already here.
      {r.duplicates.length > 0 && ` Repeated dates left out: ${r.duplicates.join(", ")}.`}
      {" "}{errors.length ? `${errors.length} rows could not be read.` : "Every row could be read."} {warnings.length ? `${warnings.length} checks did not add up.` : "Every check added up: crumbs split, crumb rate, value, revenue, stock carried day to day and weekdays."}</p>
    {r.issues.length > 0 && <details><summary>Show the {r.issues.length} issues</summary><ul>{r.issues.map((i, k) => <li key={k}>{i.date ?? `Row ${i.row}`}: {i.text}</li>)}</ul></details>}
  </div>;
}

function Provenance({ h, onDownload }: { h: HistoryStore; onDownload: (f: HistoryStore["files"][number]) => void }) {
  return <section className="panel">
    <h2>Where these figures come from</h2>
    <p>Owner-supplied daily records. They were not weighed through CrumbCycle and were not checked against scale photos. The original file is kept here unchanged.</p>
    <ul className="rows plain">{h.files.map(f => <li key={f.provenance.sha256}><div><b>{f.provenance.fileName}</b><small>{(f.provenance.bytes / 1024).toFixed(1)} KB, imported {new Date(f.provenance.importedAt).toLocaleString("en-GB")}</small><small className="code">SHA-256 {f.provenance.sha256}</small></div>
      <button className="btn small quiet noprint" onClick={() => onDownload(f)}>Download original</button></li>)}</ul>
  </section>;
}

function Compare({ store: s, days }: { store: Store; days: DayRecord[] }) {
  const mine = s.lots.filter(l => !l.sample), t = ledgerTotals(mine, s.runs.filter(r => !r.sample), s.settings), d = dayTotals(days);
  return <section className="two compare">
    <div className="panel"><h3>Before CrumbCycle (the bakery's records)</h3><p><b>{kg(d.soldKg)}</b> of crumbs sold as animal feed over {d.days} days, {pct(d.soldSharePct)} of the usable crumbs. <b>{kg(d.floorKg)}</b> lost to the floor.</p></div>
    <div className="panel"><h3>Weighed through CrumbCycle</h3><p>{mine.length ? <><b>{kg(t.diverted)}</b> weighed into a use, from {mine.length} recorded {mine.length === 1 ? "lot" : "lots"}.</> : <>Nothing yet. Only jobs finished and weighed in CrumbCycle count here{s.lots.some(l => l.sample) ? ", and the sample records never do" : ""}.</>}</p></div>
  </section>;
}

function Figures({ days, store: s }: { days: DayRecord[]; store: Store }) {
  const t = dayTotals(days), c = s.settings.currency;
  return <section className="figures">
    <h2>{dateText(t.from)} to {dateText(t.to)}, {t.days} days</h2>
    <dl className="grid">
      <div><dt>Baked</dt><dd>{kg(t.productionKg)}</dd></div>
      <div><dt>Crumbs made</dt><dd>{kg(t.crumbsKg)} <small>{pct(t.crumbRatePct, 2)} of baking</small></dd></div>
      <div><dt>Usable crumbs</dt><dd>{kg(t.usableKg)}</dd></div>
      <div><dt>Floor waste</dt><dd>{kg(t.floorKg)} <small>{t.floorPer100.toFixed(2)} kg per 100 kg baked, {pct(t.floorSharePct)} of crumbs</small></dd></div>
      <div><dt>Sold as animal feed</dt><dd>{kg(t.soldKg)} <small>{pct(t.soldSharePct, 2)} of usable</small></dd></div>
      <div><dt>Feed revenue</dt><dd>{money(t.revenue, c)} <small>{c} {t.avgPrice.toFixed(0)} a kg</small></dd></div>
    </dl>
  </section>;
}

/** Stacked bars, recoverable below and floor waste above, with a 2px gap between the two. */
function DailyChart({ days }: { days: DayRecord[] }) {
  const [hi, setHi] = useState<number | null>(null);
  const W = 760, H = 240, L = 36, T = 24, B = 24, n = days.length;
  const max = Math.ceil(Math.max(...days.map(d => d.totalCrumbsKg), 1));
  const y = (v: number) => T + (H - T - B) * (1 - v / max), bw = (W - L) / Math.max(n, 1);
  const months = days.map((d, i) => [d, i] as const).filter(([d], i) => i === 0 || d.date.slice(5, 7) !== days[i - 1].date.slice(5, 7));
  const d = hi === null ? null : days[hi];
  return <div className="chart">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Daily crumbs for ${n} days. Usable crumbs and floor waste stacked. Table below.`} onPointerLeave={() => setHi(null)}>
      {[0, max / 2, max].map(v => <g key={v}><line x1={L} x2={W} y1={y(v)} y2={y(v)} className="grid-line" /><text x={L - 6} y={y(v) + 4} className="tick" textAnchor="end">{v.toFixed(v % 1 ? 1 : 0)}</text></g>)}
      <text x={4} y={11} className="tick">kg</text>
      {days.map((r, i) => {
        const x = L + i * bw + 1, w = Math.max(1, bw - 2), uTop = y(r.usableKg), fTop = y(r.totalCrumbsKg), gap = Math.min(2, uTop - fTop);
        return <g key={r.date} opacity={hi === null || hi === i ? 1 : 0.45}>
          <rect x={x} y={uTop} width={w} height={y(0) - uTop} rx={1} fill={COLOR.usable} />
          {uTop - fTop - gap > 0.5 && <rect x={x} y={fTop} width={w} height={uTop - fTop - gap} rx={1} fill={COLOR.floor} />}
          <rect x={L + i * bw} y={T} width={bw} height={H - T - B} fill="transparent" onPointerEnter={() => setHi(i)} onPointerDown={() => setHi(i)} />
        </g>;
      })}
      {months.map(([m, i]) => <text key={m.date} x={L + i * bw} y={H - 6} className="tick">{dateText(m.date)}</text>)}
    </svg>
    <ul className="key"><li><i style={{ background: COLOR.usable }} />Usable crumbs</li><li><i style={{ background: COLOR.floor }} />Floor waste</li></ul>
    {d && <div className="tip" style={{ left: `${Math.min(78, Math.max(2, (100 * (L + (hi! + 0.5) * bw)) / W - 11))}%` }}>
      <b>{d.weekday}, {dateText(d.date)}</b><span>{d.season}, {d.humidityPct}% humidity</span>
      <span>Baked {kg(d.productionKg)}</span><span>Usable {kg(d.usableKg)}, floor {kg(d.floorKg)}</span><span>Sold {kg(d.soldKg)}, stock {kg(d.stockKg)}</span></div>}
  </div>;
}

function DayTable({ days }: { days: DayRecord[] }) {
  return <div className="table"><table><thead><tr><th>Date</th><th>Season</th><th className="n">Humidity</th><th className="n">Baked kg</th><th className="n">Crumbs kg</th><th className="n">Usable kg</th><th className="n">Floor kg</th><th className="n">Sold kg</th><th className="n">Stock kg</th><th className="n">Revenue</th></tr></thead>
    <tbody>{days.map(d => <tr key={d.date}><td>{d.date}</td><td>{d.season}</td><td className="n">{d.humidityPct}%</td><td className="n">{d.productionKg}</td><td className="n">{d.totalCrumbsKg}</td><td className="n">{d.usableKg}</td><td className="n">{d.floorKg}</td><td className="n">{d.soldKg}</td><td className="n">{d.stockKg}</td><td className="n">{d.revenue}</td></tr>)}</tbody></table></div>;
}

function SeasonTable({ rows, currency }: { rows: ReturnType<typeof bySeason>; currency: string }) {
  return <details><summary>Show seasons as a table</summary><div className="table"><table><thead><tr><th>Season</th><th className="n">Days</th><th className="n">Humidity</th><th className="n">Crumb rate</th><th className="n">Floor per 100 kg</th><th className="n">Floor share</th><th className="n">Revenue</th></tr></thead>
    <tbody>{rows.map(r => <tr key={r.season}><td>{r.season}</td><td className="n">{r.days}</td><td className="n">{r.humidityPct.toFixed(0)}%</td><td className="n">{pct(r.crumbRatePct, 2)}</td><td className="n">{r.floorPer100.toFixed(2)} kg</td><td className="n">{pct(r.floorSharePct)}</td><td className="n">{money(r.revenue, currency)}</td></tr>)}</tbody></table></div></details>;
}

function Stock({ days }: { days: DayRecord[] }) {
  const r = reconcile(days), ok = Math.abs(r.differenceKg) < 0.02;
  return <div className="figures"><h2>Stock check</h2>
    <dl>
      <div><dt>Stock before the first day</dt><dd>{kg(r.openingKg)} <small>assumed, not in the file</small></dd></div>
      <div><dt>Plus usable crumbs</dt><dd>{kg(r.recoveredKg)}</dd></div>
      <div><dt>Less crumbs sold</dt><dd>{kg(r.soldKg)}</dd></div>
      <div><dt>Should be left</dt><dd>{kg(r.computedClosingKg)}</dd></div>
      <div><dt>File says left</dt><dd>{kg(r.recordedClosingKg)}</dd></div>
    </dl>
    <p className={`msg ${ok ? "" : "bad"}`}>{ok ? "The stock adds up." : `The stock is out by ${kg(Math.abs(r.differenceKg))}.`} Day-by-day stock is also checked on import.</p></div>;
}

/** Prevention first, then whether any route beats the feed price the bakery already gets. */
function NextRupee({ days, store: s, simulated }: { days: DayRecord[]; store: Store; simulated: boolean }) {
  const t = dayTotals(days), e = preventionEstimate(days), c = s.settings.currency, price = Math.round(t.avgPrice);
  const feedSettings = { ...s.settings, prices: { ...s.settings.prices, feed: { low: price, likely: price, high: price } } };
  const feedNet = moneyPerKg(pathway("feed")!, feedSettings, 0).likely, perDay = t.usableKg / Math.max(1, t.days);
  const rows = PATHWAYS.filter(p => p.destination === "same" || p.destination === "food").map(p => {
    const net = moneyPerKg(p, s.settings, 0).likely, daily = Math.min(fullKg(p, s.settings), perDay);
    return { p, net, extra: net - feedNet, daily, total: Math.max(0, net - feedNet) * daily * t.days };
  }).sort((a, b) => EVIDENCE[a.p.evidence] - EVIDENCE[b.p.evidence] || b.extra - a.extra);
  const using = s.settings.prices.feed?.likely === price;
  return <section>
    <h2>Where the next rupee is</h2>
    <p>The bakery already sells {pct(t.soldSharePct)} of its usable crumbs at {c} {price} a kg, so there is little left to keep out of the bin. The gains are in making fewer floor crumbs and in getting more than {c} {price} for the clean ones.</p>
    {e && <div className="fix"><h3>1. Lose less to the floor</h3>
      <p>The {e.bestSeason.toLowerCase()} season lost {e.bestPer100.toFixed(2)} kg to the floor for every 100 kg baked. If the other seasons had matched it, about <b>{kg(e.avoidableKg)}</b> fewer crumbs would have hit the floor over these {t.days} days, worth about <b>{money(e.valueAtFeedPrice, c)}</b> at the feed price.</p>
      <p className="fine">An estimate to test, not a result. Humid days lost the most, so start with how crumbs are caught and stored when the air is damp.</p></div>}
    <h3>2. Do better than {c} {price} a kg</h3>
    <p className="fine">Net gain per kg after cost and labour, from this app's own price assumptions, compared with feed at {c} {price}. Ceiling assumes that one route takes its full daily limit every day; ceilings are alternatives, so do not add them up. Studied routes come first. Prices for sold products are guesses until a buyer confirms them, and untested ideas get no ceiling.</p>
    <div className="table"><table><thead><tr><th>Route</th><th className="n">Net per kg</th><th className="n">Versus feed</th><th className="n">Daily limit</th><th className="n">Ceiling, {t.days} days</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.p.id}><td>{r.p.name}<small>Evidence: {r.p.evidence}</small></td><td className="n">{money(r.net, c)}</td><td className="n">{r.extra >= 0 ? "+" : ""}{money(r.extra, c)}</td><td className="n">{kg(r.daily)}</td><td className="n">{r.p.evidence === "idea" ? "untested" : r.extra > 0 ? money(r.total, c) : "none"}</td></tr>)}
        <tr><td>Animal feed, what the bakery does now</td><td className="n">{money(feedNet, c)}</td><td className="n">0</td><td className="n">all</td><td className="n">baseline</td></tr></tbody></table></div>
    {!simulated && <div className="line noprint"><button className="btn small quiet" disabled={using} onClick={() => s.saveSettings(feedSettings)}>{using ? `Plans already use ${c} ${price} a kg for feed` : `Use ${c} ${price} a kg for feed in my plans`}</button></div>}
  </section>;
}

function Forecast({ days }: { days: DayRecord[] }) {
  const [target, setTarget] = useState<Target>("totalCrumbsKg");
  const results = useMemo(() => experiment(days), [days]);
  const r = results.find(x => x.target === target)!;
  if (!r.holdout || !r.rolling) return <section><h2>Can crumbs be estimated ahead?</h2><p>Needs at least 36 days of records.</p></section>;
  const sc = (id: string, set = r.holdout!.scores) => set.find(x => x.id === id)!;
  const adv = sc("lagged"), cond = sc("humidity");
  const range = (v: [number, number]) => `${pct(100 * v[0], 0)} to ${pct(100 * v[1], 0)}`;
  return <section id="estimates">
    <h2>Can crumbs be estimated ahead?</h2>
    <p>Each method is fitted on earlier days only and scored on later days it never saw. It has to beat two baselines: the plain <b>historical average</b>, and a <b>production-adjusted baseline</b> (the average crumb rate × that day's baking).</p>
    <Choice label="What to estimate" value={target} onChange={setTarget} options={[["totalCrumbsKg", "Total crumbs"], ["floorKg", "Floor waste"]]} />
    <p>Fitted on {dateText(r.holdout.train.from)} to {dateText(r.holdout.train.to)} ({r.holdout.train.days} days), tested on {dateText(r.holdout.test.from)} to {dateText(r.holdout.test.to)} ({r.holdout.test.days} days).
      {" "}The <b>forecast given the day's baking</b>, which adds only the humidity recorded the day before, missed by {adv.mae.toFixed(3)} kg a day: {pct(100 * adv.skill, 0)} closer than the historical average (95% range {range(adv.skillRange)}) and {pct(100 * adv.skillVsRate, 0)} closer than the production-adjusted baseline ({range(adv.skillVsRateRange)}).
      {" "}The <b>conditional estimate</b>, which uses humidity measured on the day itself, missed by {cond.mae.toFixed(3)} kg. It is a look back, not a forecast.</p>
    <ForecastChart series={r.holdout.series} />
    <div className="table"><table><thead><tr><th>Method</th><th>Kind</th><th className="n">Average miss, test days</th><th className="n">Closer than the historical average</th><th className="n">Closer than the production-adjusted baseline</th><th className="n">Average miss, day by day</th></tr></thead>
      <tbody>{MODELS.map(m => { const a = sc(m.id), b = sc(m.id, r.rolling!.scores); return <tr key={m.id}><td>{m.name}<small>Uses: {m.uses.toLowerCase()}</small></td><td>{KIND[m.kind]}</td><td className="n">{a.mae.toFixed(3)} kg</td>
        <td className="n">{m.id === "average" ? "baseline" : <>{pct(100 * a.skill, 0)}<small>{range(a.skillRange)}</small></>}</td>
        <td className="n">{m.id === "rate" ? "baseline" : m.id === "average" ? pct(100 * a.skillVsRate, 0) : <>{pct(100 * a.skillVsRate, 0)}<small>{range(a.skillVsRateRange)}</small></>}</td>
        <td className="n">{b.mae.toFixed(3)} kg</td></tr>; })}</tbody></table></div>
    <details><summary>Method, limits and uncertainty</summary><ul className="prose">
      <li><b>Time split:</b> the first 70% of days fit each method; the last 30% test it. <b>Day by day:</b> from {dateText(r.rolling.firstTestDate)}, each of {r.rolling.days} days is predicted from all days before it.</li>
      <li><b>95% ranges</b> come from a block bootstrap of the test days (blocks of 5 days, 2,000 draws), because neighbouring days are alike. A range that crosses 0% means no clear difference.</li>
      <li><b>No method here is a true advance forecast.</b> The records hold the baking actually done, not a plan made the evening before, so every method that uses baking is conditional on it. It becomes an advance forecast only if the bakery fixes its baking plan the evening before and bakes to plan. <b>Conditional estimates</b> use the same day's measured humidity, so they show how well the records can be explained after the fact, not what could be known in advance.</li>
      <li><b>Association, not cause.</b> Humid days lining up with more crumbs does not prove humidity makes crumbs; season, staff and products change together.</li>
      <li><b>Limits:</b> one bakery, about 100 days, and the test days fall in a single season. A very close fit can also mean the records were filled in from a formula rather than weighed. An estimate saves nothing by itself.</li>
    </ul></details>
  </section>;
}

type Row = { date: string; actual: number } & Record<string, number | string>;
function ForecastChart({ series }: { series: Row[] }) {
  const [hi, setHi] = useState<number | null>(null);
  const W = 760, H = 230, L = 40, T = 24, B = 24, n = series.length;
  const lines = [{ id: "actual", name: "Recorded", color: COLOR.actual, dash: "" }, { id: "lagged", name: "Forecast given the day's baking", color: COLOR.model, dash: "" }, { id: "rate", name: "Production-adjusted baseline", color: COLOR.usable, dash: "2 4" }, { id: "average", name: "Historical average", color: COLOR.floor, dash: "6 5" }];
  const max = Math.max(...series.flatMap(r => lines.map(l => Number(r[l.id])))) * 1.1;
  const x = (i: number) => L + ((W - L - 8) * i) / Math.max(1, n - 1), y = (v: number) => T + (H - T - B) * (1 - v / max);
  const d = hi === null ? null : series[hi];
  const pick = (e: React.PointerEvent<SVGSVGElement>) => { const b = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - b.left) / b.width) * W; setHi(Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - 8)) * (n - 1))))); };
  return <div className="chart">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Recorded kilos and each method's estimate for every test day. Scores in the table below." onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setHi(null)}>
      {[0, max / 2, max].map(v => <g key={v}><line x1={L} x2={W} y1={y(v)} y2={y(v)} className="grid-line" /><text x={L - 6} y={y(v) + 4} className="tick" textAnchor="end">{v.toFixed(1)}</text></g>)}
      <text x={4} y={11} className="tick">kg</text>
      {lines.map(l => <polyline key={l.id} fill="none" stroke={l.color} strokeWidth={2} strokeDasharray={l.dash} strokeLinejoin="round" points={series.map((r, i) => `${x(i)},${y(Number(r[l.id]))}`).join(" ")} />)}
      {hi !== null && <><line x1={x(hi)} x2={x(hi)} y1={T} y2={H - B} className="cross" />{lines.map(l => <circle key={l.id} cx={x(hi)} cy={y(Number(series[hi][l.id]))} r={4.5} fill={l.color} stroke="#fffcf4" strokeWidth={2} />)}</>}
      {[0, Math.floor((n - 1) / 2), n - 1].map(i => <text key={i} x={x(i)} y={H - 6} className="tick" textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>{dateText(series[i].date)}</text>)}
    </svg>
    <ul className="key">{lines.map(l => <li key={l.id}><i style={{ background: l.dash ? `repeating-linear-gradient(90deg, ${l.color} 0 5px, transparent 5px 8px)` : l.color, height: 3 }} />{l.name}</li>)}</ul>
    {d && <div className="tip" style={{ left: `${Math.min(76, Math.max(2, (100 * x(hi!)) / W - 12))}%` }}><b>{dateText(d.date)}</b>{lines.map(l => <span key={l.id}>{l.name}: {Number(d[l.id]).toFixed(2)} kg</span>)}</div>}
  </div>;
}
