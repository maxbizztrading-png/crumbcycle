import { cloneElement, isValidElement, useId, type ReactElement } from "react";
import type { ReactNode } from "react";
import type { Allergen, Cause, Destination, WasteType } from "../core/types.js";
import { SOURCES } from "../core/sources.js";

export const TYPE: Record<WasteType, string> = {
  rusk_crumbs: "Rusk crumbs", broken_rusk: "Broken rusk", bread_crumbs: "Bread crumbs",
  unsold_bread: "Unsold bread", unsold_cake: "Unsold cake or sweet buns", offcuts: "Baked offcuts and ends"
};
export const CAUSE: Record<Cause, { name: string; tip: string }> = {
  slicing: { name: "Slicing", tip: "Let loaves cool fully before slicing and check the blade. Then weigh again for a week." },
  packing: { name: "Packing", tip: "Check how pieces are stacked and dropped into packs." },
  overbake: { name: "Over-baking", tip: "Check the oven for hot spots and note tray positions." },
  unsold: { name: "Not sold", tip: "Bake a smaller last batch on the slowest day and compare." },
  handling: { name: "Dropped or damaged", tip: "Look at trays, trolleys and where crumbs are stored." },
  startup: { name: "First batch of the day", tip: "Hold the first batch until the oven is steady." },
  unknown: { name: "Not known", tip: "Ask the team to note the cause. You cannot fix what is not named." }
};
export const ALLERGEN_NAMES: Allergen[] = ["wheat", "milk", "egg", "nuts", "sesame", "soy"];
export const DEST: Record<Destination, string> = { same: "Same product", food: "Other food", feed: "Animal feed", compost: "Compost" };

export const kg = (v: number) => `${v.toLocaleString("en", { maximumFractionDigits: v < 1 ? 2 : 1 })} kg`;
export const money = (v: number, c: string) => `${v < -0.5 ? "−" : ""}${c} ${Math.abs(Math.round(v)).toLocaleString("en")}`;
export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export interface Segment { label: string; kg: number; tone: "food" | "feed" | "compost" | "bin" | "open"; planned?: boolean }
/** The scale bar: solid means weighed, striped means only planned. Used everywhere weight is shown. */
export function ScaleBar({ parts, total, big }: { parts: Segment[]; total: number; big?: boolean }) {
  const shown = parts.filter(p => p.kg > 0.04);
  return (
    <div className={`scale ${big ? "big" : ""}`}>
      <div className="track" role="img" aria-label={shown.map(p => `${p.label}${p.planned ? ", planned" : ""}: ${kg(p.kg)}`).join("; ")}>
        {shown.map(p => <span key={p.label} className={`seg ${p.tone} ${p.planned ? "planned" : ""}`} style={{ flexGrow: p.kg / (total || 1) }} />)}
      </div>
      <ul className="key">{shown.map(p => <li key={p.label}><i className={`seg ${p.tone} ${p.planned ? "planned" : ""}`} /><span>{p.label}</span> <b>{kg(p.kg)}</b></li>)}</ul>
    </div>
  );
}

export function Bars({ rows }: { rows: { label: string; value: number; text: string }[] }) {
  const max = Math.max(...rows.map(r => r.value), 0.001);
  return <ul className="bars">{rows.map((r, i) => (
    <li key={r.label}><span className="bar-label">{r.label}</span><b>{r.text}</b>
      <span className="bar"><span className={i ? "" : "top"} style={{ width: `${Math.max(1.5, 100 * r.value / max)}%` }} /></span></li>
  ))}</ul>;
}
export const Cite = ({ ids }: { ids: string[] }) => <>{ids.map(i => SOURCES[i] && <a key={i} className="cite" href={SOURCES[i].url} target="_blank" rel="noreferrer">{SOURCES[i].title}</a>)}</>;
/** A labelled form field. The label, hint and error are tied to the input by id, so screen readers announce all three. */
export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  const id = useId(), note = error || hint ? `${id}-note` : undefined;
  const input = isValidElement(children) ? cloneElement(children as ReactElement<Record<string, unknown>>, { id, "aria-describedby": note, "aria-invalid": error ? true : undefined }) : children;
  return <div className="field"><label htmlFor={id}>{label}</label>{input}{error ? <em className="error" id={note} role="alert">{error}</em> : hint ? <small id={note}>{hint}</small> : null}</div>;
}
export function Choice<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return <div className="choice" role="group" aria-label={label}>{options.map(([v, t]) =>
    <button type="button" key={v} aria-pressed={v === value} className={`c-${v}`} onClick={() => onChange(v)}>{t}</button>)}</div>;
}
