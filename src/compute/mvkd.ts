/**
 * Feature-based LR with the multivariate kernel density (MVKD) model of
 * Aitken & Lucy (2004), for a small number p of continuous measurements per text.
 *
 * Two levels:
 *   within an author:  a text's vector x ~ N(θ_author, U)        (U: pooled within-author covariance)
 *   between authors:   θ ~ kernel density over the m training authors' means x̄_i,
 *                      with Gaussian kernels of covariance h²C   (C: between-author covariance)
 *
 * With ȳ_k the mean of n_k known texts and ȳ_q the mean of n_q questioned texts
 * (D_k = U/n_k, D_q = U/n_q, B = h²C):
 *
 *   p(ȳ_k, ȳ_q | Hp) = (1/m) Σ_i N₂ₚ( [ȳ_k; ȳ_q] ; [x̄_i; x̄_i], [[D_k + B, B], [B, D_q + B]] )
 *   p(ȳ_k, ȳ_q | Hd) = (1/m) Σ_i Nₚ(ȳ_k ; x̄_i, D_k + B) · (1/m) Σ_i Nₚ(ȳ_q ; x̄_i, D_q + B)
 *
 * Under Hp both means share one author mean θ, which is integrated out; this
 * joint-Gaussian form equals the factored formula in Aitken & Lucy (2004, Section 3).
 *
 * Estimates (Aitken & Lucy 2004): U = S_w / (N − m); C = S* / (m − 1) − S_w / (n̄ (N − m)),
 * where S_w is the within-author sum of squares and S* the sum of squares of author
 * means about their mean, n̄ = N/m; if that C is not positive definite, C = S* / (m − 1).
 * Bandwidth h = (4 / (m (2p + 1)))^(1/(p + 4)).
 */

type Mat = Float64Array[];

const zeros = (p: number): Mat => Array.from({ length: p }, () => new Float64Array(p));

/** Lower-triangular Cholesky factor L of a symmetric positive-definite matrix (A = L Lᵀ), or null. */
export function cholesky(A: Mat): Mat | null {
  const p = A.length, L = zeros(p);
  for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) {
    let s = A[i][j];
    for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
    if (i === j) { if (!(s > 0)) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
  }
  return L;
}

/** A Gaussian log-density with a fixed covariance, ready to evaluate: L flattened row by row, and a scratch buffer. */
interface Gauss { p: number; L: Float64Array; logNorm: number; z: Float64Array }
function gauss(S: Mat): Gauss | null {
  const Lm = cholesky(S);
  if (!Lm) return null;
  const p = Lm.length, L = new Float64Array(p * p);
  let logDet = 0;
  for (let i = 0; i < p; i++) { logDet += 2 * Math.log(Lm[i][i]); for (let k = 0; k <= i; k++) L[i * p + k] = Lm[i][k]; }
  return { p, L, logNorm: -0.5 * (p * Math.log(2 * Math.PI) + logDet), z: new Float64Array(p) };
}
/** ln N(d; 0, S) for a difference vector d (forward substitution L z = d; the quadratic form is |z|²). */
function lnDensity(g: Gauss, d: Float64Array): number {
  const { p, L, z } = g;
  let q = 0;
  for (let i = 0; i < p; i++) {
    let s = d[i];
    const row = i * p;
    for (let k = 0; k < i; k++) s -= L[row + k] * z[k];
    const v = s / L[row + i];
    z[i] = v;
    q += v * v;
  }
  return g.logNorm - 0.5 * q;
}
function logSumExp(xs: Float64Array): number {
  let m = -Infinity, s = 0;
  for (const x of xs) if (x > m) m = x;
  for (const x of xs) s += Math.exp(x - m);
  return m + Math.log(s);
}

export interface MvkdModel {
  p: number;
  /** Training authors' mean vectors x̄_i. */
  means: Float64Array[];
  U: Mat;
  C: Mat;
  h: number;
  /** True when C = S* / (m − 1) had to be used because the corrected C was not positive definite. */
  cFallback: boolean;
  nAuthors: number;
  nDocs: number;
}

/** Fit U, C and h on training texts (vectors) grouped by author. */
export function fitMvkd(vectors: Float64Array[], authors: number[]): MvkdModel {
  const p = vectors[0]?.length ?? 0, groups = new Map<number, Float64Array[]>();
  vectors.forEach((v, i) => { const g = groups.get(authors[i]); if (g) g.push(v); else groups.set(authors[i], [v]); });
  const m = groups.size, N = vectors.length;
  if (m < 2 || N <= m) throw new Error('MVKD needs at least two training authors and more training texts than authors.');
  const means: Float64Array[] = [], Sw = zeros(p), Sb = zeros(p), grand = new Float64Array(p);
  for (const docs of groups.values()) {
    const mu = new Float64Array(p);
    for (const v of docs) for (let j = 0; j < p; j++) mu[j] += v[j] / docs.length;
    for (const v of docs) for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) Sw[a][b] += (v[a] - mu[a]) * (v[b] - mu[b]);
    means.push(mu);
    for (let j = 0; j < p; j++) grand[j] += mu[j] / m;
  }
  for (const mu of means) for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) Sb[a][b] += (mu[a] - grand[a]) * (mu[b] - grand[b]);
  const nBar = N / m;
  const U = Sw.map((r) => r.map((x) => x / (N - m)));
  const Cbetween = Sb.map((r) => r.map((x) => x / (m - 1)));
  let C = Cbetween.map((r, a) => r.map((x, b) => x - Sw[a][b] / (nBar * (N - m))));
  let cFallback = false;
  if (!cholesky(C)) { C = Cbetween; cFallback = true; }
  if (!cholesky(U) || !cholesky(C)) throw new Error('MVKD: the covariance matrices are singular. Use fewer features, or features that vary between texts.');
  const h = (4 / (m * (2 * p + 1))) ** (1 / (p + 4));
  return { p, means, U, C, h, cFallback, nAuthors: m, nDocs: N };
}

/** Cache of the Gaussians for given numbers of known and questioned texts. */
const cache = new WeakMap<MvkdModel, Map<string, { joint: Gauss; k: Gauss; q: Gauss }>>();
function gaussians(model: MvkdModel, nk: number, nq: number) {
  let byN = cache.get(model);
  if (!byN) cache.set(model, (byN = new Map()));
  const key = `${nk}|${nq}`;
  let g = byN.get(key);
  if (!g) {
    const p = model.p, h2 = model.h * model.h;
    const B = model.C.map((r) => r.map((x) => x * h2));
    const Dk = (a: number, b: number) => model.U[a][b] / nk, Dq = (a: number, b: number) => model.U[a][b] / nq;
    const joint = zeros(2 * p), Sk = zeros(p), Sq = zeros(p);
    for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) {
      Sk[a][b] = Dk(a, b) + B[a][b]; Sq[a][b] = Dq(a, b) + B[a][b];
      joint[a][b] = Sk[a][b]; joint[p + a][p + b] = Sq[a][b]; joint[a][p + b] = B[a][b]; joint[p + a][b] = B[a][b];
    }
    const jg = gauss(joint), kg = gauss(Sk), qg = gauss(Sq);
    if (!jg || !kg || !qg) throw new Error('MVKD: a covariance matrix is not positive definite.');
    byN.set(key, (g = { joint: jg, k: kg, q: qg }));
  }
  return g;
}

/** Natural-log LR for the mean ȳ_k of n_k known texts and the mean ȳ_q of n_q questioned texts. */
export function mvkdLnLR(yk: Float64Array, nk: number, yq: Float64Array, nq: number, model: MvkdModel): number {
  const p = model.p, g = gaussians(model, nk, nq), m = model.means.length;
  const both = new Float64Array(2 * p), dk = new Float64Array(p), dq = new Float64Array(p);
  const num = new Float64Array(m), den1 = new Float64Array(m), den2 = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    const mu = model.means[i];
    for (let j = 0; j < p; j++) { dk[j] = yk[j] - mu[j]; dq[j] = yq[j] - mu[j]; both[j] = dk[j]; both[p + j] = dq[j]; }
    num[i] = lnDensity(g.joint, both); den1[i] = lnDensity(g.k, dk); den2[i] = lnDensity(g.q, dq);
  }
  return (logSumExp(num) - Math.log(m)) - (logSumExp(den1) - Math.log(m)) - (logSumExp(den2) - Math.log(m));
}

/** The mean of several vectors (the known material's mean). */
export function meanVector(vs: Float64Array[]): Float64Array {
  const out = new Float64Array(vs[0].length);
  for (const v of vs) for (let j = 0; j < out.length; j++) out[j] += v[j] / vs.length;
  return out;
}
