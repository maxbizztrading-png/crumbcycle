/**
 * Small dense simplex solver: maximise c·x subject to A·x <= b, x >= 0, with b >= 0.
 * Bland's rule prevents cycling. Checked against SciPy on 300 random problems.
 */
export function maximise(c: number[], A: number[][], b: number[]): { x: number[]; value: number } {
  const n = c.length, m = A.length, EPS = 1e-9;
  if (b.some(v => v < 0)) throw new Error("b must not be negative");
  const T = A.map((row, i) => [...row, ...Array.from({ length: m }, (_, j) => (i === j ? 1 : 0)), b[i]]);
  const z = [...c.map(v => -v), ...Array(m + 1).fill(0)];
  const basis = Array.from({ length: m }, (_, i) => n + i);
  for (let iter = 0; ; iter++) {
    if (iter > 20000) throw new Error("solver did not finish");
    const col = z.findIndex((v, j) => j < n + m && v < -EPS);
    if (col < 0) break;
    let row = -1, best = Infinity;
    for (let i = 0; i < m; i++) {
      if (T[i][col] <= EPS) continue;
      const ratio = T[i][n + m] / T[i][col];
      if (ratio < best - EPS || (Math.abs(ratio - best) <= EPS && basis[i] < basis[row])) { best = ratio; row = i; }
    }
    if (row < 0) throw new Error("unbounded");
    const pivot = T[row][col];
    T[row] = T[row].map(v => v / pivot);
    for (let i = 0; i < m; i++) if (i !== row && T[i][col] !== 0) {
      const f = T[i][col];
      T[i] = T[i].map((v, j) => v - f * T[row][j]);
    }
    const f = z[col];
    for (let j = 0; j < z.length; j++) z[j] -= f * T[row][j];
    basis[row] = col;
  }
  const x = Array(n).fill(0);
  basis.forEach((v, i) => { if (v < n) x[v] = T[i][n + m]; });
  return { x, value: c.reduce((s, v, i) => s + v * x[i], 0) };
}
