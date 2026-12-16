import { useState } from "react";
import { assess, CHECKS, CHECK_IDS } from "../core/gate.js";
import { readNote } from "../core/reader.js";
import { addHazards, cautious, type AiReading } from "../core/ai.js";
import { unanswered } from "../core/sample.js";
import type { Allergen, Answer, Cause, Condition, Lot, WasteType } from "../core/types.js";
import { ALLERGEN_NAMES, CAUSE, Choice, Field, TYPE } from "./bits.js";
import { Status } from "./Today.js";
import { newId, now, post, shrink, type Store } from "./store.js";
import { demoActive } from "./Demo.js";

const SAMPLE = "10 kilo elaichi rusk ka choora, sukha hai, aaj ka, slicer ke neeche se";

export function Record({ store: s }: { store: Store }) {
  const last = [...s.lots].reverse().find(l => !l.sample);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<{ small: string; large: string }>();
  const [kgText, setKg] = useState(""), [ageText, setAge] = useState("0");
  const [f, setF] = useState({
    product: last?.product ?? "", type: (last?.type ?? "rusk_crumbs") as WasteType, condition: "" as Condition | "", flavour: last?.flavour ?? "sweet" as Lot["flavour"],
    cause: "unknown" as Cause, allergens: last?.allergens ?? ["wheat"] as Allergen[], disposal: String(last?.disposalPerKg ?? 5), location: last?.location ?? "Karachi"
  });
  const [checks, setChecks] = useState(unanswered());
  const [filledBy, setFilledBy] = useState<Lot["filledBy"]>("person");
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string; list?: string[] }>();
  const [busy, setBusy] = useState(false), [tried, setTried] = useState(false);
  const set = (p: Partial<typeof f>) => setF(v => ({ ...v, ...p }));

  const weight = Number(kgText), age = ageText === "" ? NaN : Number(ageText), disposal = Number(f.disposal);
  const errors = {
    kg: !(weight > 0) ? "Enter the weight from the scale." : weight > 5000 ? "That is over 5,000 kg. Check the number." : "",
    product: f.product.trim() ? "" : "Name the product the crumbs came from.",
    condition: f.condition ? "" : "Choose how the crumbs feel.",
    age: !(age >= 0 && age <= 365) ? "Enter the age in days, 0 for today." : "",
    disposal: !(disposal >= 0 && disposal <= 100000) ? "Enter 0 or more." : ""
  };
  const gate = f.condition ? assess({ checks, condition: f.condition, ageDays: age }) : undefined;

  const apply = (d: { product?: string | null; type?: WasteType | null; kg?: number | null; condition?: Condition | null; ageDays?: number | null; flavour?: Lot["flavour"] | null; cause?: Cause; hazards: string[] }) => {
    if (d.kg) setKg(String(d.kg));
    // A reading may make condition and age more cautious, never less.
    const safe = cautious({ condition: f.condition, ageDays: ageText === "" ? undefined : Number(ageText) }, d);
    if (safe.ageDays != null) setAge(String(safe.ageDays));
    set(Object.fromEntries(Object.entries({ product: d.product, type: d.type, condition: safe.condition, flavour: d.flavour, cause: d.cause }).filter(([, v]) => v != null)));
    setChecks(c => addHazards(c, d.hazards));
  };
  const fill = () => {
    const d = readNote(note); apply(d); setFilledBy("note reader");
    const n = Object.keys(d).filter(k => k !== "hazards" && k !== "quantities").length + d.hazards.length;
    if (d.quantities) { setKg(""); setMsg({ tone: "bad", text: `Your note gives ${d.quantities.length} weights: ${d.quantities.map(q => `${q} kg`).join(", ")}. Weigh this lot and enter its weight yourself.${n ? ` ${n} other details were filled in; check each one.` : ""}${d.hazards.length ? " Your note mentions a problem, so it is marked below." : ""}` }); return; }
    setMsg(n ? { tone: "ok", text: `Filled in ${n} ${n === 1 ? "detail" : "details"} from your note by keyword. Check each one.${d.hazards.length ? " Your note mentions a problem, so it is marked below." : ""}` }
      : { tone: "bad", text: "Nothing recognised in that note. Fill in the form below." });
  };
  const askAi = async () => {
    setBusy(true); setMsg(undefined);
    try {
      const { reading: r } = await post<{ reading: AiReading }>("/api/read", { note, photo: photo?.large });
      if (!r.isBakeryWaste) { setMsg({ tone: "bad", text: `This does not look like bakery leftovers. ${r.summary}` }); return; }
      apply(r); setFilledBy("AI, checked by a person");
      setMsg({ tone: "ok", text: `AI reading: ${r.summary} Check each detail before you save.`, list: r.cannotTell });
    } catch (e) { setMsg({ tone: "bad", text: (e as Error).message }); } finally { setBusy(false); }
  };
  const addPhoto = async (file?: File) => {
    if (!file) return;
    try { const [small, large] = await Promise.all([shrink(file, 360, 0.7), shrink(file, 1280, 0.82)]); setPhoto({ small, large }); setMsg(undefined); }
    catch (e) { setMsg({ tone: "bad", text: (e as Error).message }); }
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault(); setTried(true);
    if (Object.values(errors).some(Boolean) || !f.condition) { setTimeout(() => document.querySelector(".error")?.scrollIntoView({ block: "center" }), 30); return; }
    const id = newId("L");
    s.saveLot({
      id, createdAt: now(), updatedAt: now(), product: f.product.trim().slice(0, 60), type: f.type, kg: weight, condition: f.condition, ageDays: age, checks,
      allergens: f.allergens, flavour: f.flavour, cause: f.cause, disposalPerKg: disposal, location: f.location.trim().slice(0, 60), note: note.slice(0, 600), photo: photo?.small, filledBy,
      // Recorded during the judge demo: simulated, kept apart from the bakery's own records.
      ...(demoActive() ? { sample: true } : {})
    });
    location.hash = `#/lot/${id}`;
  };
  const left = CHECK_IDS.filter(i => checks[i] === "unsure").length;

  return <form onSubmit={save} noValidate>
    <h1>Record crumbs</h1>
    <section className="panel" id="note">
      <Field label="Say it in your own words" hint="English or Roman Urdu. You can skip this and fill in the form.">
        <textarea rows={2} maxLength={600} value={note} placeholder={SAMPLE} onChange={e => setNote(e.target.value)} /></Field>
      <div className="line">
        <button type="button" className="btn small" disabled={!note.trim()} onClick={fill}>Fill in from note</button>
        {!note && <button type="button" className="link" onClick={() => setNote(SAMPLE)}>Use the example</button>}
        <label className="btn small quiet">{photo ? "Change photo" : "Add photo"}<input hidden type="file" accept="image/*" onChange={e => addPhoto(e.target.files?.[0])} /></label>
        {s.server.ai && <button type="button" className="btn small quiet" disabled={busy || (!note.trim() && !photo)} onClick={askAi}>{busy ? "Reading…" : "Read with AI"}</button>}
      </div>
      {photo && <img className="thumb" src={photo.small} alt="Crumbs you photographed" />}
      {!s.server.ai && photo && <p className="fine">AI photo reading is not switched on here. The photo is kept as a record only.</p>}
      {msg && <div className={`msg ${msg.tone}`} role="status">{msg.text}{msg.list?.length ? <ul>{msg.list.map(x => <li key={x}>{x}</li>)}</ul> : null}</div>}
    </section>

    <section className="grid">
      <Field label="Weight, kg" error={tried ? errors.kg : ""}><input inputMode="decimal" type="number" step="any" min="0" value={kgText} onChange={e => setKg(e.target.value)} /></Field>
      <Field label="What is it?"><select value={f.type} onChange={e => set({ type: e.target.value as WasteType })}>{Object.entries(TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Product it came from" error={tried ? errors.product : ""}><input maxLength={60} value={f.product} placeholder="Elaichi rusk" onChange={e => set({ product: e.target.value })} /></Field>
      <Field label="Age, days" error={tried ? errors.age : ""}><input inputMode="numeric" type="number" min="0" value={ageText} onChange={e => setAge(e.target.value)} /></Field>
      <Field label="Why did it happen?"><select value={f.cause} onChange={e => set({ cause: e.target.value as Cause })}>{Object.entries(CAUSE).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></Field>
      <Field label={`Disposal cost, ${s.settings.currency} per kg`} error={tried ? errors.disposal : ""}><input inputMode="decimal" type="number" min="0" value={f.disposal} onChange={e => set({ disposal: e.target.value })} /></Field>
      <Field label="Location"><input maxLength={60} value={f.location} onChange={e => set({ location: e.target.value })} /></Field>
      <div className="field"><span>Flavour</span><Choice label="Flavour" value={f.flavour} onChange={v => set({ flavour: v })} options={[["plain", "Plain"], ["sweet", "Sweet or spiced"]]} /></div>
      <div className="field"><span>How does it feel?</span><Choice label="Condition" value={f.condition as Condition} onChange={v => set({ condition: v })} options={[["dry", "Dry"], ["soft", "Soft"], ["damp", "Damp"]]} />{tried && errors.condition && <em className="error">{errors.condition}</em>}</div>
      <div className="field"><span>Contains</span><div className="chips">{ALLERGEN_NAMES.map(a => <button type="button" key={a} aria-pressed={f.allergens.includes(a)} onClick={() => set({ allergens: f.allergens.includes(a) ? f.allergens.filter(x => x !== a) : [...f.allergens, a] })}>{a}</button>)}</div></div>
    </section>

    <section>
      <h2>Look at the crumbs</h2>
      <p>Only a person can answer these. AI may add a warning here, but it can never clear one.</p>
      <ul className="checks">{CHECK_IDS.map(id => <li key={id} className={`a-${checks[id]}`}><span>{CHECKS[id].question}</span>
        <Choice<Answer> label={CHECKS[id].question} value={checks[id]} onChange={v => setChecks(c => ({ ...c, [id]: v }))} options={[["no", "No"], ["yes", "Yes"], ["unsure", "Not sure"]]} /></li>)}</ul>
    </section>
    <div className="savebar"><span>{gate ? <Status s={gate.status} /> : "Choose how it feels"}{left > 0 && <small>{left} left to check</small>}</span><button className="btn">Save lot</button></div>
  </form>;
}
