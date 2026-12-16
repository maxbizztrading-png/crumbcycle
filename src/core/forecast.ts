/**
 * Crumb estimate test: can a day's crumbs be predicted from baking and humidity?
 *
 * Rules that keep it honest:
 * - Always split by time. A model is fitted on earlier days only and scored on later days it never saw.
 * - Always compare with two baselines: the plain historical average, and the average crumb rate × the day's baking.
 * - Say what each method needs on the day. No method here is a true advance forecast: the records hold the baking
 *   actually done, not a plan, so every method that uses baking is conditional on it. "given-baking" methods add
 *   only the humidity known the day before; "conditional" methods also use the day's own humidity.
 * - Report a 95% range for every skill figure. Associations only: nothing here shows cause.
 */
import type { DayRecord } from "./history.js";

export type Target = "totalCrumbsKg" | "floorKg";
export interface Point {
  date: string; productionKg: number; humidityPct: number;
  /** Humidity of the previous record, known before the day starts. NaN for the first record. */
  lastHumidityPct: number;
  y: number;
}
/**
 * baseline: a yardstick. given-baking: adds only humidity known the day before, but uses the day's RECORDED
 * baking, because the records hold baking actually done, not a plan. conditional: also uses the day's own humidity.
 */
export type Kind = "baseline" | "given-baking" | "conditional";
export interface Model { id: string; name: string; kind: Kind; uses: string; fit: (train: Point[]) => (p: Point) => number }

const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / (a.length || 1);

/** Solves A x = b by Gaussian elimination with partial pivoting. Returns null when singular. */
export function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-10) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}

/** Ordinary least squares through the normal equations. Fine for a handful of features. */
export function leastSquares(X: number[][], y: number[]): number[] | null {
  const k = X[0]?.length ?? 0;
  const A = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => X.reduce((s, r) => s + r[i] * r[j], 0)));
  const b = Array.from({ length: k }, (_, i) => X.reduce((s, r, n) => s + r[i] * y[n], 0));
  return solve(A, b);
}

const rateOf = (train: Point[]) => {
  const p = train.reduce((s, x) => s + x.productionKg, 0);
  return p ? train.reduce((s, x) => s + x.y, 0) / p : 0;
};

/** y = baking × (a + b × humidity / 100), fitted by least squares. Falls back to the plain rate. */
function humidityFit(train: Point[], h: (p: Point) => number) {
  const rows = train.filter(p => Number.isFinite(h(p)));
  const w = rows.length >= 3 ? leastSquares(rows.map(p => [p.productionKg, (p.productionKg * h(p)) / 100]), rows.map(p => p.y)) : null;
  const r = rateOf(train);
  return (p: Point) => {
    const hp = h(p);
    if (!w || !Number.isFinite(hp)) return r * p.productionKg;
    return Math.max(0, w[0] * p.productionKg + (w[1] * p.productionKg * hp) / 100);
  };
}

export const MODELS: Model[] = [
  { id: "average", name: "Historical average", kind: "baseline", uses: "Nothing about the day", fit: train => { const m = mean(train.map(p => p.y)); return () => m; } },
  { id: "rate", name: "Production-adjusted baseline", kind: "baseline", uses: "The day's baking", fit: train => { const r = rateOf(train); return p => r * p.productionKg; } },
  { id: "lagged", name: "Baking and yesterday's humidity", kind: "given-baking", uses: "The day's recorded baking and the last humidity recorded before it", fit: train => humidityFit(train, p => p.lastHumidityPct) },
  { id: "humidity", name: "Baking and the same day's humidity", kind: "conditional", uses: "The day's baking and humidity measured on the day", fit: train => humidityFit(train, p => p.humidityPct) }
];

export interface Score {
  id: string; name: string; kind: Kind; mae: number; rmse: number; bias: number;
  /** 1 − MAE / baseline MAE, with a 95% block-bootstrap range. Above 0 means closer than the baseline. */
  skill: number; skillRange: [number, number];
  skillVsRate: number; skillVsRateRange: [number, number];
}

/** Small seeded generator, so every run reports the same ranges. */
function rng(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
}

/**
 * 95% range for 1 − MAE(a)/MAE(b) by moving-block bootstrap: days next to each other are alike,
 * so whole runs of days are resampled together, keeping each model's errors paired by date.
 */
export function skillRange(a: number[], b: number[], block = 5, draws = 2000, seed = 7): [number, number] {
  const n = a.length, rand = rng(seed), out: number[] = [];
  if (n < 2) return [NaN, NaN];
  const L = Math.min(block, n);
  for (let d = 0; d < draws; d++) {
    let sa = 0, sb = 0, k = 0;
    while (k < n) {
      const start = Math.floor(rand() * (n - L + 1));
      for (let j = 0; j < L && k < n; j++, k++) { sa += Math.abs(a[start + j]); sb += Math.abs(b[start + j]); }
    }
    out.push(sb ? 1 - sa / sb : 0);
  }
  out.sort((x, y) => x - y);
  return [out[Math.floor(0.025 * draws)], out[Math.ceil(0.975 * draws) - 1]];
}

function score(points: Point[], preds: number[][]): Score[] {
  const err = preds.map(pr => pr.map((v, i) => v - points[i].y));
  const mae = err.map(e => mean(e.map(Math.abs)));
  const base = MODELS.findIndex(m => m.id === "average"), rate = MODELS.findIndex(m => m.id === "rate");
  return MODELS.map((m, k) => ({
    id: m.id, name: m.name, kind: m.kind, mae: mae[k], rmse: Math.sqrt(mean(err[k].map(e => e * e))), bias: mean(err[k]),
    skill: mae[base] ? 1 - mae[k] / mae[base] : 0, skillRange: skillRange(err[k], err[base]),
    skillVsRate: mae[rate] ? 1 - mae[k] / mae[rate] : 0, skillVsRateRange: skillRange(err[k], err[rate])
  }));
}

export const toPoints = (days: DayRecord[], target: Target): Point[] => {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((d, i) => ({ date: d.date, productionKg: d.productionKg, humidityPct: d.humidityPct, lastHumidityPct: i ? sorted[i - 1].humidityPct : NaN, y: d[target] }));
};

type Row = { date: string; actual: number } & Record<string, number | string>;
const rowsOf = (test: Point[], preds: number[][]): Row[] =>
  test.map((p, i) => ({ date: p.date, actual: p.y, ...Object.fromEntries(MODELS.map((m, k) => [m.id, preds[k][i]])) }));

/** One split: the first share of days trains, the rest tests. Nothing from the test days reaches training. */
export function holdout(points: Point[], trainShare = 0.7) {
  const cut = Math.round(points.length * trainShare);
  const train = points.slice(0, cut), test = points.slice(cut);
  if (train.length < 7 || test.length < 7) return null;
  const fitted = MODELS.map(m => m.fit(train));
  const preds = fitted.map(f => test.map(f));
  return {
    train: { from: train[0].date, to: train.at(-1)!.date, days: train.length },
    test: { from: test[0].date, to: test.at(-1)!.date, days: test.length },
    scores: score(test, preds), series: rowsOf(test, preds)
  };
}

/** Rolling origin: each day is predicted by models fitted only on the days before it. */
export function rolling(points: Point[], minTrain = 28) {
  if (points.length <= minTrain + 7) return null;
  const preds: number[][] = MODELS.map(() => []), tested = points.slice(minTrain);
  for (let i = minTrain; i < points.length; i++) {
    const train = points.slice(0, i);
    MODELS.forEach((m, k) => preds[k].push(m.fit(train)(points[i])));
  }
  return { firstTestDate: tested[0].date, days: tested.length, scores: score(tested, preds), series: rowsOf(tested, preds) };
}

export function experiment(days: DayRecord[]) {
  return (["totalCrumbsKg", "floorKg"] as Target[]).map(target => {
    const pts = toPoints(days, target);
    return { target, holdout: holdout(pts), rolling: rolling(pts) };
  });
}
