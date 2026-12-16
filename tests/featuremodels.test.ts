/**
 * Dirichlet-multinomial and MVKD feature-level models against independent
 * Python values (scripts/reference_values.py), and end-to-end runs on Enron.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { digamma, dmLnLR, fitDirichletMultinomial, lnGamma, trigamma } from '../src/compute/dirichlet';
import { cholesky, fitMvkd, mvkdLnLR } from '../src/compute/mvkd';
import { configFromPreset } from '../src/config/presets';
import { type Dataset, runExperiment } from '../src/engine/experiment';
import { assess } from '../src/rules/engine';

const R = JSON.parse(readFileSync(new URL('./reference/values.json', import.meta.url), 'utf8'));
const close = (a: number, b: number, tol: number) => expect(Math.abs(a - b)).toBeLessThan(tol);
const F = (x: number[]) => Float64Array.from(x);

describe('special functions', () => {
  it('ln Γ matches scipy.special.gammaln', () => (R.dm.gammaln.x as number[]).forEach((x, i) => close(lnGamma(x), R.dm.gammaln.y[i], 1e-10 * Math.max(1, Math.abs(R.dm.gammaln.y[i])))));
  it('ψ and ψ′ are the derivatives of ln Γ and ψ', () => {
    for (const x of [0.05, 0.7, 3.2, 40]) {
      const e = 1e-5;
      close(digamma(x), (lnGamma(x + e) - lnGamma(x - e)) / (2 * e), 1e-5 * Math.max(1, Math.abs(digamma(x))));
      close(trigamma(x), (digamma(x + e) - digamma(x - e)) / (2 * e), 1e-4 * Math.max(1, trigamma(x)));
    }
  });
});

describe('Dirichlet-multinomial (vs scipy.stats.dirichlet_multinomial)', () => {
  const rows = (R.dm.rows as number[][]).map(F), den = (R.dm.denom as number[][]).map(F);
  const model = fitDirichletMultinomial(rows, den, R.dm.types);
  it('fits the maximum-likelihood precision of each feature type', () => {
    for (const t of model.types) { expect(t.converged).toBe(true); close(t.s, R.dm.s[t.type], 1e-6 * R.dm.s[t.type]); }
  });
  // The tolerance allows for the two precision optimisers stopping at slightly different points (relative 1e-6 in s).
  it('gives the same ln LR', () => close(dmLnLR(rows[0], den[0], rows[1], den[1], model, R.dm.c).lnLR, R.dm.lnLR, 1e-6));
  it('per-feature terms and the rest add up to the ln LR', () => {
    const r = dmLnLR(rows[0], den[0], rows[1], den[1], model, R.dm.c);
    close(r.terms.reduce((a, b) => a + b, 0) + r.rest, r.lnLR, 1e-10);
  });
  it('with no known text (c = 0) the LR is 1', () => close(dmLnLR(rows[0], den[0], rows[1], den[1], model, 0).lnLR, 0, 1e-12));
});

describe('MVKD (vs the factored formula of Aitken & Lucy 2004, with scipy densities)', () => {
  const X = (R.mvkd.X as number[][]).map(F), model = fitMvkd(X, R.mvkd.authors);
  it('estimates U, C and h as defined in the paper', () => {
    (R.mvkd.U as number[][]).forEach((r, a) => r.forEach((v, b) => close(model.U[a][b], v, 1e-12)));
    (R.mvkd.C as number[][]).forEach((r, a) => r.forEach((v, b) => close(model.C[a][b], v, 1e-12)));
    close(model.h, R.mvkd.h, 1e-14);
  });
  for (const [i, x] of (R.mvkd.cases as { yk: number[]; nk: number; yq: number[]; nq: number; lnLR: number }[]).entries()) {
    it(`gives the same ln LR (case ${i + 1}: ${x.nk} known, ${x.nq} questioned)`, () => close(mvkdLnLR(F(x.yk), x.nk, F(x.yq), x.nq, model), x.lnLR, 1e-9));
  }
  it('Cholesky refuses a matrix that is not positive definite', () => expect(cholesky([F([1, 2]), F([2, 1])])).toBeNull());
});

describe('end to end on Enron', () => {
  const enron = JSON.parse(readFileSync(new URL('../public/corpus/enron.json', import.meta.url), 'utf8'));
  const data: Dataset = { id: 'enron', name: 'Enron', authors: enron.authors.map((a: { id: string; docs: string[] }) => ({ id: a.id, docs: a.docs })) };
  const quick = (id: string) => { const c = configFromPreset(id); c.decisions.performance.selected = ['cllr', 'cllr-min', 'eer']; return c; };

  it('the Dirichlet-multinomial preset runs, and its uncalibrated LRs are less extreme than Poisson’s', () => {
    const c = quick('feature-dm');
    expect(assess(c).blockers).toEqual([]);
    const dm = runExperiment(c, data);
    expect(dm.summary.cllr).toBeLessThan(1);
    c.decisions.estimation.selected = ['direct'];
    const dmDirect = runExperiment(c, data);
    c.decisions.modelling.selected = ['poisson'];
    const poDirect = runExperiment(c, data);
    expect(dmDirect.summary.cllr).toBeLessThan(poDirect.summary.cllr);
    expect(dm.case?.featureTerms?.length).toBe(dm.vocab.keys.length);
  }, 120000);
  it('the MVKD preset runs; z-scores and relative frequencies give the same LRs (affine invariance)', () => {
    const c = quick('feature-mvkd');
    expect(assess(c).blockers).toEqual([]);
    const z = runExperiment(c, data);
    expect(z.mvkd?.features.length).toBe(10);
    expect(z.summary.cllr).toBeLessThan(1);
    c.decisions.representation.selected = ['relative'];
    const rel = runExperiment(c, data);
    z.test.ssLog10.forEach((v, i) => close(v, rel.test.ssLog10[i], 1e-6));
  }, 120000);
  it('MVKD with pooled known texts, closed-set attribution and too many features', () => {
    const c = quick('feature-mvkd');
    c.data.known = 'all';
    c.decisions.problem.selected = ['closed-set'];
    const r = runExperiment(c, data);
    expect(r.closedSet!.accuracy).toBeGreaterThan(1 / r.closedSet!.candidates.length);
    c.decisions.modelling.params = { 'mvkd.p': 30 };
    expect(assess(c).findings.some((f) => f.rule === 'mvkd-dimensions')).toBe(true);
    c.decisions.representation.selected = ['counts'];
    expect(assess(c).findings.some((f) => f.rule === 'mvkd-continuous')).toBe(true);
  }, 120000);
  it('Dirichlet-multinomial needs counts, and works in a hybrid system', () => {
    const c = quick('feature-dm');
    c.decisions.representation.selected = ['zscore'];
    expect(assess(c).blockers.length).toBeGreaterThan(0);
    c.decisions.architecture.selected = ['hybrid'];
    c.decisions.modelling.selected = ['dirichlet-multinomial', 'cosine'];
    c.decisions.estimation.selected = ['fusion'];
    expect(assess(c).blockers).toEqual([]);
    expect(runExperiment(c, data).summary.cllr).toBeLessThan(1);
  }, 120000);
});
