/**
 * Two workspaces on one device: the simulated demo bakery and the bakery's own.
 * Each has its own records and its own settings. Nothing moves from one to the other.
 * Pure functions, so every mode change can be tested without a browser.
 */
import type { Lot, Run, Settings } from "./types.js";
import { DEFAULTS, sampleData } from "./sample.js";

export interface Data {
  lots: Lot[]; runs: Run[];
  /** The bakery's own settings. Only these are ever copied to the cloud. */
  settings: Settings;
  /** The simulated bakery's settings. Edited only while the simulated records are shown. */
  demoSettings: Settings;
  started: boolean;
}

const stamp = () => new Date().toISOString();
const ownDefaults = (): Settings => ({ ...DEFAULTS, bakery: "My bakery", updatedAt: stamp() });
const isDemoName = (name: string) => /^(Sample|Simulated) bakery/.test(name);

/** First visit: the simulated bakery is shown, and the bakery's own settings start from the defaults. */
export function firstVisit(): Data {
  const s = sampleData();
  return { lots: s.lots, runs: s.runs, settings: ownDefaults(), demoSettings: s.settings, started: false };
}

/**
 * Reads what an older version saved. Before the split there was one settings object:
 * once the bakery had started, it was the bakery's; before that, it was the demo's.
 */
export function fromStored(d: Partial<Data> & { lots: Lot[]; runs: Run[] }): Data {
  const stored = { ...DEFAULTS, ...d.settings } as Settings;
  if (d.demoSettings) return { lots: d.lots, runs: d.runs, started: !!d.started, settings: stored, demoSettings: { ...DEFAULTS, ...d.demoSettings } };
  if (d.started) return { lots: d.lots, runs: d.runs, started: true, settings: isDemoName(stored.bakery) ? { ...stored, bakery: "My bakery" } : stored, demoSettings: sampleData().settings };
  return { lots: d.lots, runs: d.runs, started: false, settings: ownDefaults(), demoSettings: stored };
}

/**
 * Whether the simulated workspace is the one shown. Always while the judge demo runs.
 * Otherwise the bakery's own records win as soon as there is one.
 */
export function showsSimulated(d: Pick<Data, "lots" | "started">, demo: boolean): boolean {
  if (demo) return true;
  if (d.lots.some(l => !l.sample)) return false;
  return d.lots.some(l => l.sample) || !d.started;
}

/** The settings that belong to the workspace being shown. */
export const activeSettings = (d: Data, demo: boolean) => (showsSimulated(d, demo) ? d.demoSettings : d.settings);

/** Saves settings into the workspace being shown, never the other one. */
export function saveSettingsTo(d: Data, demo: boolean, s: Settings): Data {
  const next = { ...s, updatedAt: stamp() };
  return showsSimulated(d, demo) ? { ...d, demoSettings: next } : { ...d, settings: next };
}

/** Loads a fresh simulated bakery. The bakery's own records and settings are not touched. */
export function withSample(d: Data): Data {
  const s = sampleData();
  return { ...d, lots: [...d.lots.filter(l => !l.sample), ...s.lots], runs: [...d.runs.filter(r => !r.sample), ...s.runs], demoSettings: s.settings };
}

/**
 * "Start with my own bakery": the simulated records go, the bakery's own settings stay exactly as they were.
 * The caller must also end the judge demo.
 */
export function ownBakery(d: Data): Data {
  return {
    ...d, started: true,
    lots: d.lots.filter(l => !l.sample), runs: d.runs.filter(r => !r.sample),
    settings: isDemoName(d.settings.bakery) ? { ...d.settings, bakery: "My bakery", updatedAt: stamp() } : d.settings
  };
}
