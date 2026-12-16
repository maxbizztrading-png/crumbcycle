import { useState } from "react";
import { AGE_LIMIT, CHECKS, CHECK_IDS } from "../core/gate.js";
import { PATHWAYS } from "../core/pathways.js";
import { SOURCES } from "../core/sources.js";
import type { Settings } from "../core/types.js";
import { ALLERGEN_NAMES, DEST, Field } from "./bits.js";
import { workspaceCode, openWorkspace, type Store } from "./store.js";

type Num = "flourPrice" | "labourPerHour" | "minutesPerDay" | "ruskFlourKg" | "ruskPct" | "biscuitFlourKg" | "biscuitPct";
const LIMIT: Partial<Record<Num, number>> = { ruskPct: 10, biscuitPct: 50 };

export function Method({ store: s }: { store: Store }) {
  const [d, setD] = useState<Settings>(s.settings), [said, setSaid] = useState(""), [code, setCode] = useState("");
  const num = (k: Num, label: string, hint?: string) => <Field label={label} hint={hint}><input type="number" inputMode="decimal" step="any" min="0" max={LIMIT[k]} required value={Number.isNaN(d[k]) ? "" : d[k]} onChange={e => setD({ ...d, [k]: e.target.value === "" ? NaN : Number(e.target.value) })} /></Field>;
  const price = (id: string, k: "low" | "likely" | "high", v: string) => { const p = PATHWAYS.find(x => x.id === id)!; setD({ ...d, prices: { ...d.prices, [id]: { ...(d.prices[id] ?? p.price!), [k]: v === "" ? NaN : Number(v) } } }); };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const bad = Object.entries(d.prices).find(([, r]) => !(r.low <= r.likely && r.likely <= r.high && r.low >= 0));
    if (bad) return setSaid(`${PATHWAYS.find(p => p.id === bad[0])!.name}: the low price must be under the likely price, and the likely under the high.`);
    s.saveSettings({ ...d, bakery: d.bakery.trim() || "My bakery" }); setSaid("Saved. Plans and estimates now use your numbers.");
  };
  return <>
    <h1>My bakery and method</h1>
    {s.simulated && <div className="simbanner" role="note"><b>Simulated bakery's settings.</b> Changes here stay with the simulated records. Your own bakery's settings are kept apart and are not changed.</div>}
    <form onSubmit={save}>
      <section><h2>Your numbers</h2><p>The starting numbers are guesses unless a source is named. Replace them with yours.</p>
        <div className="grid"><Field label="Bakery name"><input maxLength={60} value={d.bakery} onChange={e => setD({ ...d, bakery: e.target.value })} /></Field><Field label="Currency"><input maxLength={5} required value={d.currency} onChange={e => setD({ ...d, currency: e.target.value })} /></Field>
          {num("flourPrice", "Flour price per kg", "Starts at Rs 167, a Karachi mill price from October 2026.")}{num("labourPerHour", "Labour cost per hour")}{num("minutesPerDay", "Minutes a day for crumbs")}
          {num("ruskFlourKg", "Flour in a day's rusk dough, kg")}{num("ruskPct", "Crumbs in rusk dough, % of flour", "Start at 2%. Raise it only after good trials. The app stops at 10%.")}
          {num("biscuitFlourKg", "Flour in a day's biscuits, kg")}{num("biscuitPct", "Crumbs in biscuits, % of flour", "Studied up to 50% with bread. Starts at 25%.")}
          <div className="field"><span>Allergens on your rusk label</span><div className="chips">{ALLERGEN_NAMES.map(a => <button type="button" key={a} aria-pressed={d.ruskAllergens.includes(a)} onClick={() => setD({ ...d, ruskAllergens: d.ruskAllergens.includes(a) ? d.ruskAllergens.filter(x => x !== a) : [...d.ruskAllergens, a] })}>{a}</button>)}</div></div>
          <div className="field"><span>Allergens on your biscuit label</span><div className="chips">{ALLERGEN_NAMES.map(a => <button type="button" key={a} aria-pressed={d.biscuitAllergens.includes(a)} onClick={() => setD({ ...d, biscuitAllergens: d.biscuitAllergens.includes(a) ? d.biscuitAllergens.filter(x => x !== a) : [...d.biscuitAllergens, a] })}>{a}</button>)}</div></div></div>
        <h3>Selling prices and demand</h3>
        <div className="table"><table><thead><tr><th>Product</th><th>Low</th><th>Likely</th><th>High</th><th>Most you can sell, kg of crumb</th></tr></thead><tbody>{PATHWAYS.filter(p => p.price).map(p => { const r = d.prices[p.id] ?? p.price!; return <tr key={p.id}><td>{p.name}</td>{(["low", "likely", "high"] as const).map(k => <td key={k}><input aria-label={`${p.name}, ${k} price`} type="number" inputMode="decimal" step="any" min="0" required value={Number.isNaN(r[k]) ? "" : r[k]} onChange={e => price(p.id, k, e.target.value)} /></td>)}
          <td><input aria-label={`${p.name}, demand`} type="number" inputMode="decimal" step="any" min="0" required value={Number.isNaN(d.demand[p.id]) ? "" : d.demand[p.id] ?? p.demandKg} onChange={e => setD({ ...d, demand: { ...d.demand, [p.id]: e.target.value === "" ? NaN : Number(e.target.value) } })} /></td></tr>; })}</tbody></table></div>
        <div className="line"><button className="btn">Save numbers</button>{said && <span role="status">{said}</span>}</div></section>
    </form>
    <section><h2>How it decides</h2>
      <ol className="prose"><li><b>Safety comes first.</b> Every use starts open, and each warning can only close uses. An unanswered check counts as a warning.</li><li><b>AI can raise an alarm but never clear one.</b> A photo cannot show smell, toxins or storage, so a person answers the checks.</li><li><b>The planner splits the weight.</b> It finds the best split within your time, demand and recipe limits. "Keep it as food" puts people first, then animals, then compost.</li><li><b>New routes start as small trials.</b> The plan never asks for more than two at once. One good result opens the full amount. A failed one shrinks it again.</li><li><b>Only the scale counts.</b> Plans are striped and weighed results are solid. Failed trials count as binned.</li></ol>
      <h3>Safety rules</h3><div className="table"><table><thead><tr><th>If the answer is yes</th><th>Never use for</th></tr></thead><tbody>{CHECK_IDS.map(i => <tr key={i}><td>{CHECKS[i].question}</td><td>{CHECKS[i].closes.length === 4 ? "Anything" : CHECKS[i].closes.map(x => DEST[x].toLowerCase()).join(", ")}</td></tr>)}
        <tr><td>Damp crumbs</td><td>same product, other food, animal feed</td></tr><tr><td>Dry crumbs over {AGE_LIMIT.dry.food} days, soft over {AGE_LIMIT.soft.food} day</td><td>same product, other food (house limit)</td></tr></tbody></table></div>
      <h3>What this does not do</h3><p>It does not test food, replace a food-safety officer or confirm local rules. Check with your food authority before you sell a new product. No bakery has yet measured results with this app, and the sample records are invented.</p></section>
    <section><h2>Sources</h2><ul className="sources">{Object.entries(SOURCES).map(([k, x]) => <li key={k}><a href={x.url} target="_blank" rel="noreferrer">{x.title}</a><span>{x.says}</span></li>)}</ul></section>
    <section><h2>Your data</h2><p>{s.server.cloud ? "Records are kept on this device and copied to the cloud. To use another phone, enter this code there. Anyone with the code can see your records." : "Records stay on this device only. Cloud copy is not switched on here."}</p>
      {s.server.cloud && <><p className="code">{workspaceCode()}</p><div className="line"><input aria-label="Workspace code" placeholder="Code from another phone" value={code} onChange={e => setCode(e.target.value.trim())} /><button className="btn small quiet" disabled={!/^[0-9a-f-]{36}$/i.test(code)} onClick={() => openWorkspace(code.toLowerCase())}>Open those records</button></div></>}
      <div className="line">{s.lots.some(l => l.sample) ? <button className="btn small quiet" onClick={s.startFresh}>Remove sample records</button> : <button className="btn small quiet" onClick={s.loadSample}>Load sample records</button>}</div></section>
  </>;
}
