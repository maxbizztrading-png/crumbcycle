/**
 * Forecasting experiment: can tomorrow's crumbs be predicted from what the bakery plans to bake
 * and the weather? Always split by time (train on earlier days, test on later ones) and always
 * compare with the plain historical average, so a model only counts if it beats that.
 */
import type { DayRecord } from "./history.js";

export type Target = "totalCrumbsKg" | "floorKg";
export interface Point { date: string; productionKg: number; humidityPct: number; y: number }
export interface Model { id: string; name: string; fit: (train: Point[]) => (p: Point) => number }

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

export const MODELS: Model[] = [
  { id: "average", name: "Historical average (baseline)", fit: train => { const m = mean(train.map(p => p.y)); return () => m; } },
  { id: "rate", name: "Average rate × planned baking", fit: train => { const r = rateOf(train); return p => r * p.productionKg; } },
  {
    id: "humidity", name: "Rate that changes with humidity × planned baking",
    // y = production × (a + b × humidity / 100). Falls back to the plain rate if the fit is impossible.
    fit: train => {
      const w = leastSquares(train.map(p => [p.productionKg, (p.productionKg * p.humidityPct) / 100]), train.map(p => p.y));
      if (!w) { const r = rateOf(train); return p => r * p.productionKg; }
      return p => Math.max(0, w[0] * p.productionKg + (w[1] * p.productionKg * p.humidityPct) / 100);
    }
  }
];

export interface Score { id: string; name: string; mae: number; rmse: number; bias: number; skill: number }
function score(points: Point[], preds: number[][], ids: Model[]): Score[] {
  const base = ids.findIndex(m => m.id === "average");
  const err = preds.map(pr => pr.map((v, i) => v - points[i].y));
  const mae = err.map(e => mean(e.map(Math.abs)));
  return ids.map((m, k) => ({
    id: m.id, name: m.name, mae: mae[k], rmse: Math.sqrt(mean(err[k].map(e => e * e))), bias: mean(err[k]),
    skill: mae[base] ? 1 - mae[k] / mae[base] : 0
  }));
}

export const toPoints = (days: DayRecord[], target: Target): Point[] =>
  [...days].sort((a, b) => a.date.localeCompare(b.date)).map(d => ({ date: d.date, productionKg: d.productionKg, humidityPct: d.humidityPct, y: d[target] }));

/** One split: the first share of days trains, the rest tests. Nothing from the test days leaks into training. */
export function holdout(points: Point[], trainShare = 0.7) {
  const cut = Math.round(points.length * trainShare);
  const train = points.slice(0, cut), test = points.slice(cut);
  if (train.length < 7 || test.length < 7) return null;
  const fitted = MODELS.map(m => m.fit(train));
  const preds = fitted.map(f => test.map(f));
  return {
    train: { from: train[0].date, to: train.at(-1)!.date, days: train.length },
    test: { from: test[0].date, to: test.at(-1)!.date, days: test.length },
    scores: score(test, preds, MODELS),
    series: test.map((p, i) => ({ date: p.date, actual: p.y, ...Object.fromEntries(MODELS.map((m, k) => [m.id, preds[k][i]])) }))
  };
}

/** Rolling origin: predict each day using only the days before it. Harder to get lucky with one split. */
export function rolling(points: Point[], minTrain = 28) {
  if (points.length <= minTrain + 7) return null;
  const preds: number[][] = MODELS.map(() => []), tested = points.slice(minTrain);
  for (let i = minTrain; i < points.length; i++) {
    const train = points.slice(0, i);
    MODELS.forEach((m, k) => preds[k].push(m.fit(train)(points[i])));
  }
  return { firstTestDate: tested[0].date, days: tested.length, scores: score(tested, preds, MODELS) };
}

export function experiment(days: DayRecord[]) {
  return (["totalCrumbsKg", "floorKg"] as Target[]).map(target => {
    const pts = toPoints(days, target);
    return { target, holdout: holdout(pts), rolling: rolling(pts) };
  });
}
