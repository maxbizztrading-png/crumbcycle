import { useCallback, useEffect, useRef, useState } from "react";
import type { Lot, Run, Settings } from "../core/types.js";
import { activeSettings, firstVisit, fromStored, ownBakery, saveSettingsTo, showsSimulated, withSample, type Data } from "../core/workspace.js";
import { endDemo, useDemo } from "./mode.js";

const KEY = "crumbcycle.v1", WS = "crumbcycle.workspace";
export interface Server { ai: { provider: string; model: string } | null; cloud: boolean }
type Row = { kind: "lot" | "run" | "settings"; id: string; updatedAt: string; deleted: boolean; data: object };

export const now = () => new Date().toISOString();
export const newId = (p: string) => `${p}-${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 4)}`.toUpperCase();

function load(): Data {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (d && Array.isArray(d.lots) && Array.isArray(d.runs)) return fromStored(d);
  } catch { /* blocked or damaged storage: start from the sample */ }
  return firstVisit();
}
export function workspaceCode(): string {
  try {
    let c = localStorage.getItem(WS);
    if (!c) { c = crypto.randomUUID(); localStorage.setItem(WS, c); }
    return c;
  } catch { return ""; }
}
export const openWorkspace = (code: string) => { localStorage.setItem(WS, code); localStorage.removeItem(KEY); location.reload(); };

const rowsOf = (d: Data): Row[] => [
  ...d.lots.filter(l => !l.sample).map(l => ({ kind: "lot" as const, id: l.id, updatedAt: l.updatedAt, deleted: false, data: l })),
  ...d.runs.filter(r => !r.sample).map(r => ({ kind: "run" as const, id: r.id, updatedAt: r.updatedAt, deleted: false, data: r })),
  ...(d.started ? [{ kind: "settings" as const, id: "main", updatedAt: d.settings.updatedAt, deleted: false, data: d.settings }] : [])
];

export function useStore() {
  const [data, setData] = useState<Data>(load);
  const [server, setServer] = useState<Server>({ ai: null, cloud: false });
  const [sync, setSync] = useState<"off" | "saving" | "saved" | "failed">("off");
  const [storageOk, setStorageOk] = useState(true);
  const sent = useRef(new Map<string, string>());
  const pulled = useRef(false);

  useEffect(() => {
    if (__SINGLE__) return;
    fetch("/api/health").then(r => r.ok && r.headers.get("content-type")?.includes("json") ? r.json() : null).then(h => h && setServer(h)).catch(() => { });
  }, []);

  // Pull first, keep whichever copy of each record is newer, then start pushing.
  useEffect(() => {
    if (!server.cloud) return;
    setSync("saving");
    fetch("/api/records", { headers: { "x-workspace": workspaceCode() } }).then(async r => {
      if (!r.ok) throw new Error();
      const { rows } = await r.json() as { rows: Row[] };
      for (const x of rows) sent.current.set(`${x.kind}:${x.id}`, new Date(x.updatedAt).toISOString());
      if (rows.length) setData(d => {
        const base: Data = d.started ? d : { ...d, lots: [], runs: [], started: true };
        const merge = <T extends { id: string; updatedAt: string }>(mine: T[], kind: string) => {
          const m = new Map(mine.map(x => [x.id, x]));
          for (const x of rows) if (x.kind === kind && !x.deleted) {
            const old = m.get(x.id);
            if (!old || old.updatedAt < new Date(x.updatedAt).toISOString()) m.set(x.id, x.data as T);
          }
          return [...m.values()];
        };
        const st = rows.find(x => x.kind === "settings")?.data as Settings | undefined;
        return { started: true, lots: merge(base.lots, "lot"), runs: merge(base.runs, "run"), demoSettings: base.demoSettings, settings: st && st.updatedAt > base.settings.updatedAt ? fromStored({ lots: [], runs: [], started: true, settings: st, demoSettings: base.demoSettings }).settings : base.settings };
      });
      pulled.current = true; setSync("saved"); setData(d => ({ ...d }));
    }).catch(() => setSync("failed"));
  }, [server.cloud]);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(data)); setStorageOk(true); } catch { setStorageOk(false); }
    if (!server.cloud || !pulled.current) return;
    const rows = rowsOf(data).filter(r => sent.current.get(`${r.kind}:${r.id}`) !== r.updatedAt).slice(0, 50);
    if (!rows.length) return;
    const t = setTimeout(() => {
      setSync("saving");
      fetch("/api/records", { method: "PUT", headers: { "content-type": "application/json", "x-workspace": workspaceCode() }, body: JSON.stringify({ rows }) })
        .then(r => { if (!r.ok) throw new Error(); rows.forEach(x => sent.current.set(`${x.kind}:${x.id}`, x.updatedAt)); setSync("saved"); })
        .catch(() => setSync("failed"));
    }, 600);
    return () => clearTimeout(t);
  }, [data, server.cloud]);

  const saveLot = useCallback((l: Lot) => setData(d => {
    const lot = { ...l, updatedAt: now() };
    return { ...d, lots: d.lots.some(x => x.id === l.id) ? d.lots.map(x => x.id === l.id ? lot : x) : [...d.lots, lot] };
  }), []);
  const saveRuns = useCallback((list: Run[]) => setData(d => {
    const m = new Map(d.runs.map(r => [r.id, r]));
    for (const r of list) m.set(r.id, { ...r, updatedAt: now() });
    return { ...d, runs: [...m.values()] };
  }), []);
  const demo = useDemo() !== null;
  // Settings are saved into the workspace on screen: the simulated bakery's or the bakery's own.
  const saveSettings = useCallback((s: Settings) => setData(d => saveSettingsTo(d, demo, s)), [demo]);
  // Leaving the simulated bakery also ends the judge demo, so nothing recorded later is marked simulated.
  const startFresh = useCallback(() => { endDemo(); setData(ownBakery); }, []);
  const loadSample = useCallback(() => setData(withSample), []);
  const { demoSettings, ...rest } = data;
  return { ...rest, settings: activeSettings(data, demo), bakerySettings: data.settings, demoSettings, simulated: showsSimulated(data, demo), server, sync, storageOk, saveLot, saveRuns, saveSettings, startFresh, loadSample };
}
export type Store = ReturnType<typeof useStore>;

export async function post<T>(url: string, payload: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }); }
  catch { throw new Error("No connection. Check the internet and try again."); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? "Something went wrong. Try again.");
  return j as T;
}

/** Shrinks a photo on the device. Redrawing also drops location data. */
export async function shrink(file: File, max: number, quality: number): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose a photo file.");
  if (file.size > 25e6) throw new Error("That photo is over 25 MB. Choose a smaller one.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url;
    await img.decode().catch(() => { throw new Error("This photo could not be opened. Try a JPEG or PNG."); });
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", quality);
  } finally { URL.revokeObjectURL(url); }
}
