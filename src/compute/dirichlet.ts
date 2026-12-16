/**
 * Feature-based LR with a Dirichlet-multinomial model of feature counts.
 *
 * Each feature type (e.g. function words, or character 3-grams) is one
 * multinomial: the counts of its vocabulary features, plus an "other" bin for
 * every unit of that type not in the vocabulary, so the counts add up to the
 * text's units n. A Dirichlet-multinomial lets the category proportions vary
 * from text to text, so it allows for overdispersion (texts vary more than a
 * multinomial or Poisson model allows):
 *
 *   ln DM(x; α) = ln Γ(A) − ln Γ(n + A) + Σ_j [ln Γ(x_j + α_j) − ln Γ(α_j)] + ln(n! / Π x_j!),  A = Σ α_j
 *
 *   Hd (different author): q ~ DM(α), α = s·μ fitted to the training texts
 *   Hp (same author):      q ~ DM(α + c·k), the population Dirichlet updated with the known counts k
 *
 * The multinomial coefficient cancels in the LR. c (the known-text weight) is 1
 * for the plain conjugate update, which treats the questioned and known texts
 * as drawn from the same proportions; smaller values discount the known text
 * because an author's texts also differ from one another. Feature types are
 * treated as independent, so their ln LRs add up.
 *
 * Fitting: μ = pooled training proportions (with 0.5 added to every count);
 * the precision s of each type maximises the training likelihood with the mean
 * fixed (Minka 2000), found by Newton's method on ln s.
 */

/** ln Γ(x) for x > 0 (Lanczos approximation, g = 7, 9 terms; relative error below 1e-14). */
export function lnGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
  const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  x -= 1;
  let a = c[0];
  const t = x + g + 0.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

/** ψ′(x), the trigamma function, for x > 0 (recurrence to x ≥ 6, then the asymptotic series). */
export function trigamma(x: number): number {
  let r = 0;
  while (x < 6) { r += 1 / (x * x); x += 1; }
  const f = 1 / (x * x);
  return r + 1 / x + f / 2 + (f / x) * (1 / 6 - f * (1 / 30 - f * (1 / 42 - f / 30)));
}

/** ψ(x) = d/dx ln Γ(x) for x > 0 (recurrence to x ≥ 6, then the asymptotic series). */
export function digamma(x: number): number {
  let r = 0;
  while (x < 6) { r -= 1 / x; x += 1; }
  const f = 1 / (x * x);
  return r + Math.log(x) - 0.5 / x - f * (1 / 12 - f * (1 / 120 - f * (1 / 252 - f * (1 / 240 - f / 132))));
}

export interface DMType {
  type: string;
  /** Vocabulary indices of this type's features. */
  idx: number[];
  /** Mean proportions: one per feature in `idx`, then the "other" bin. */
  mu: Float64Array;
  /** Precision s (α = s·μ). */
  s: number;
  /** Training documents with units of this type, and whether the fixed-point iteration converged. */
  nDocs: number;
  converged: boolean;
}
export interface DMModel { types: DMType[] }

/** The counts of one type as a category vector (features, then "other") and its total n. */
function categories(row: Float64Array, den: Float64Array, idx: number[]): { x: Float64Array; n: number } {
  const x = new Float64Array(idx.length + 1);
  let s = 0;
  idx.forEach((j, i) => { x[i] = row[j]; s += row[j]; });
  const n = idx.length ? den[idx[0]] : 0;
  x[idx.length] = Math.max(0, n - s);
  return { x, n: Math.max(n, s) };
}

/** Fit μ and s for every feature type, on training documents only. */
export function fitDirichletMultinomial(rows: Float64Array[], denom: Float64Array[], types: string[], maxIter = 100): DMModel {
  const byType = new Map<string, number[]>();
  types.forEach((t, j) => { const l = byType.get(t); if (l) l.push(j); else byType.set(t, [j]); });
  const out: DMType[] = [];
  for (const [type, idx] of byType) {
    const docs = rows.map((r, i) => categories(r, denom[i], idx)).filter((d) => d.n > 0);
    const K = idx.length + 1, tot = new Float64Array(K).fill(0.5);
    for (const d of docs) for (let k = 0; k < K; k++) tot[k] += d.x[k];
    const sum = tot.reduce((a, b) => a + b, 0), mu = tot.map((v) => v / sum);
    // Start at s = 100 and iterate to the maximum-likelihood precision.
    // Newton's method on u = ln s for the log-likelihood L(s) = Σ_i [ln Γ(s) − ln Γ(n_i + s) + Σ_k ln Γ(x_ik + s μ_k) − ln Γ(s μ_k)].
    let s = 100, converged = false;
    for (let it = 0; it < maxIter && docs.length > 1; it++) {
      let g = 0, H = 0;
      for (const d of docs) {
        g += digamma(s) - digamma(d.n + s);
        H += trigamma(s) - trigamma(d.n + s);
        for (let k = 0; k < K; k++) if (d.x[k] > 0) {
          const a = s * mu[k];
          g += mu[k] * (digamma(d.x[k] + a) - digamma(a));
          H += mu[k] * mu[k] * (trigamma(d.x[k] + a) - trigamma(a));
        }
      }
      const gu = s * g, Hu = s * g + s * s * H;  // first and second derivatives with respect to ln s
      const step = Hu < 0 ? -gu / Hu : Math.sign(gu) * 0.5;   // not concave here: move by a fixed step uphill
      const du = Math.max(-2, Math.min(2, step));
      s *= Math.exp(du);
      if (Math.abs(du) < 1e-10) { converged = true; break; }
    }
    out.push({ type, idx, mu, s, nDocs: docs.length, converged });
  }
  return { types: out };
}

/** ln DM(x; α) without the multinomial coefficient (it cancels in an LR). */
export function dmKernel(x: ArrayLike<number>, alpha: ArrayLike<number>): number {
  let A = 0, n = 0, s = 0;
  for (let k = 0; k < x.length; k++) { A += alpha[k]; n += x[k]; if (x[k] > 0) s += lnGamma(x[k] + alpha[k]) - lnGamma(alpha[k]); }
  return lnGamma(A) - lnGamma(n + A) + s;
}

export interface DMTerms {
  /** Natural-log LR (uncalibrated). */
  lnLR: number;
  /** Per-vocabulary-feature terms. */
  terms: Float64Array;
  /** The rest of the ln LR: "other" bins and the per-type normalising terms (which depend on text length). */
  rest: number;
}

/** ln LR = Σ_types [ln DM(q; α + c·k) − ln DM(q; α)], with per-feature terms for explanation. */
export function dmLnLR(q: Float64Array, qUnits: Float64Array, k: Float64Array, kUnits: Float64Array, model: DMModel, c = 1): DMTerms {
  const terms = new Float64Array(q.length);
  let total = 0, rest = 0;
  for (const t of model.types) {
    const Q = categories(q, qUnits, t.idx), Kc = categories(k, kUnits, t.idx);
    if (Q.n <= 0) continue;
    let A0 = 0, A1 = 0;
    for (let i = 0; i < t.mu.length; i++) {
      const a0 = t.s * t.mu[i], a1 = a0 + c * Kc.x[i];
      A0 += a0; A1 += a1;
      const v = Q.x[i] > 0 ? (lnGamma(Q.x[i] + a1) - lnGamma(a1)) - (lnGamma(Q.x[i] + a0) - lnGamma(a0)) : 0;
      if (i < t.idx.length) terms[t.idx[i]] = v; else rest += v;
      total += v;
    }
    const norm = (lnGamma(A1) - lnGamma(Q.n + A1)) - (lnGamma(A0) - lnGamma(Q.n + A0));
    rest += norm; total += norm;
  }
  return { lnLR: total, terms, rest };
}
