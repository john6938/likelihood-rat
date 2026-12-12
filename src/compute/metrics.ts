/**
 * Performance metrics for a set of validation LRs with known ground truth.
 * Inputs are log10 LRs of same-author (SA) and different-author (DA) comparisons,
 * with optional weights (used by the author-level bootstrap).
 */
import { pav } from './calibrate';

const LN2 = Math.LN2, LN10 = Math.LN10;

/** log2(1 + e^z), computed stably. */
const log2OnePlusExp = (z: number) => (z > 35 ? z / LN2 : Math.log1p(Math.exp(z)) / LN2);

const wmean = (xs: number[], f: (x: number) => number, w?: number[]) => {
  let s = 0, t = 0;
  // Zero-weight items (authors not drawn in a bootstrap replicate) are skipped: their LR may be ±∞.
  xs.forEach((x, i) => { const wi = w ? w[i] : 1; if (wi === 0) return; s += wi * f(x); t += wi; });
  return t > 0 ? s / t : NaN;
};

/**
 * Log-likelihood-ratio cost (Brümmer & du Preez 2006):
 * Cllr = ½ [ mean_SA log2(1 + 1/LR) + mean_DA log2(1 + LR) ].
 * 0 is perfect; 1 is the cost of a system that always reports LR = 1.
 */
export function cllr(ssLog10: number[], dsLog10: number[], wSS?: number[], wDS?: number[]): number {
  const a = wmean(ssLog10, (l) => log2OnePlusExp(-l * LN10), wSS);
  const b = wmean(dsLog10, (l) => log2OnePlusExp(l * LN10), wDS);
  return 0.5 * (a + b);
}

/**
 * Minimum Cllr: the Cllr after the best possible monotonic recalibration of the
 * same LRs (PAV), so it measures discrimination only. Calibration loss = Cllr − Cllr_min.
 * PAV posteriors are converted to LRs by dividing out the empirical prior odds.
 */
export function minCllr(ssLog10: number[], dsLog10: number[], wSS?: number[], wDS?: number[]): { minCllr: number; ssLog10: number[]; dsLog10: number[] } {
  const scores = [...ssLog10, ...dsLog10];
  const labels: (0 | 1)[] = [...ssLog10.map(() => 1 as const), ...dsLog10.map(() => 0 as const)];
  const w = wSS || wDS ? [...(wSS ?? ssLog10.map(() => 1)), ...(wDS ?? dsLog10.map(() => 1))] : undefined;
  const post = pav(scores, labels, w);
  const nSS = wSS ? wSS.reduce((s, v) => s + v, 0) : ssLog10.length;
  const nDS = wDS ? wDS.reduce((s, v) => s + v, 0) : dsLog10.length;
  const priorLog10 = Math.log10(nSS / nDS);
  const toLog10 = (p: number) => (p <= 0 ? -Infinity : p >= 1 ? Infinity : Math.log10(p / (1 - p)) - priorLog10);
  const ss = ssLog10.map((_, i) => toLog10(post[i]));
  const ds = dsLog10.map((_, i) => toLog10(post[ssLog10.length + i]));
  return { minCllr: cllr(ss, ds, wSS, wDS), ssLog10: ss, dsLog10: ds };
}

export interface RocPoint { threshold: number; fpr: number; fnr: number }

/**
 * Error rates at every threshold: a comparison is called "same author" when its
 * value ≥ threshold. fpr = proportion of DA comparisons called same author;
 * fnr = proportion of SA comparisons called different author.
 */
export function rocPoints(ss: number[], ds: number[], wSS?: number[], wDS?: number[]): RocPoint[] {
  const items = [
    ...ss.map((v, i) => ({ v, sa: true, w: wSS ? wSS[i] : 1 })),
    ...ds.map((v, i) => ({ v, sa: false, w: wDS ? wDS[i] : 1 })),
  ].sort((a, b) => b.v - a.v);
  const tSS = items.reduce((s, x) => s + (x.sa ? x.w : 0), 0), tDS = items.reduce((s, x) => s + (x.sa ? 0 : x.w), 0);
  const pts: RocPoint[] = [{ threshold: Infinity, fpr: 0, fnr: 1 }];
  let tp = 0, fp = 0;
  for (let i = 0; i < items.length; ) {
    const v = items[i].v;
    while (i < items.length && items[i].v === v) { if (items[i].sa) tp += items[i].w; else fp += items[i].w; i++; }
    pts.push({ threshold: v, fpr: tDS > 0 ? fp / tDS : 0, fnr: tSS > 0 ? 1 - tp / tSS : 0 });
  }
  return pts;
}

/**
 * Equal error rate: the point on the ROC curve (linearly interpolated between
 * operating points) where the false-positive and false-negative rates are equal.
 * EER measures discrimination only: it is unaffected by calibration.
 */
export function eer(ss: number[], ds: number[], wSS?: number[], wDS?: number[]): number {
  const pts = rocPoints(ss, ds, wSS, wDS);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const da = a.fnr - a.fpr, db = b.fnr - b.fpr;
    if (da >= 0 && db <= 0) {
      if (da === db) return (a.fpr + a.fnr) / 2;
      const t = da / (da - db);
      return a.fpr + t * (b.fpr - a.fpr);
    }
  }
  return NaN;
}

/** Area under the ROC curve (trapezoidal), i.e. the probability that a random SA comparison outranks a random DA one. */
export function auc(ss: number[], ds: number[]): number {
  const pts = rocPoints(ss, ds);
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += (pts[i].fpr - pts[i - 1].fpr) * ((1 - pts[i].fnr) + (1 - pts[i - 1].fnr)) / 2;
  return s;
}

/**
 * Tippett plot data: for each x, the proportion of SA and of DA comparisons
 * whose log10 LR is ≥ x. (Conventions differ; Likelihood-rat plots "≥ x" for both curves.)
 */
export function tippett(ss: number[], ds: number[], grid: number[]): { x: number; ss: number; ds: number }[] {
  const s1 = [...ss].sort((a, b) => a - b), d1 = [...ds].sort((a, b) => a - b);
  const geq = (xs: number[], x: number) => {
    let lo = 0, hi = xs.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < x) lo = m + 1; else hi = m; }
    return (xs.length - lo) / xs.length;
  };
  return grid.map((x) => ({ x, ss: geq(s1, x), ds: geq(d1, x) }));
}

/** Rates of misleading evidence: SA with LR < 1 and DA with LR > 1. */
export function misleading(ss: number[], ds: number[]): { ss: number; ds: number } {
  return { ss: ss.filter((l) => l < 0).length / ss.length, ds: ds.filter((l) => l > 0).length / ds.length };
}

/** Inverse standard normal CDF (Acklam's rational approximation), for DET-plot axes. */
export function probit(p: number): number {
  const q = Math.min(Math.max(p, 1e-9), 1 - 1e-9);
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
  const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
  const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
  const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
  const pl = 0.02425;
  if (q < pl) { const r = Math.sqrt(-2 * Math.log(q)); return (((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1); }
  if (q > 1 - pl) { const r = Math.sqrt(-2 * Math.log(1 - q)); return -(((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1); }
  const r = q - 0.5, s = r * r;
  return ((((((a[0] * s + a[1]) * s + a[2]) * s + a[3]) * s + a[4]) * s + a[5]) * r) / (((((b[0] * s + b[1]) * s + b[2]) * s + b[3]) * s + b[4]) * s + 1);
}

export interface Summary { cllr: number; minCllr: number; calLoss: number; eer: number; auc: number; misleadingSS: number; misleadingDS: number; nSS: number; nDS: number }

export function summarise(ss: number[], ds: number[]): Summary {
  const c = cllr(ss, ds), m = minCllr(ss, ds).minCllr, mis = misleading(ss, ds);
  return { cllr: c, minCllr: m, calLoss: c - m, eer: eer(ss, ds), auc: auc(ss, ds), misleadingSS: mis.ss, misleadingDS: mis.ds, nSS: ss.length, nDS: ds.length };
}
