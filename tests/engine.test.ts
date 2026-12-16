/**
 * End-to-end execution on the built-in Enron corpus and on synthetic data:
 * reproducibility, absence of leakage between sets, and sanity of results.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { configFromPreset } from '../src/config/presets';
import { computationKey } from '../src/config/schema';
import { authorBootstrap, type Dataset, makePairs, makePooledPairs, runExperiment, splitAuthors } from '../src/engine/experiment';
import { assess } from '../src/rules/engine';

const enron = JSON.parse(readFileSync(new URL('../public/corpus/enron.json', import.meta.url), 'utf8'));
const data: Dataset = { id: 'enron', name: 'Enron', authors: enron.authors.map((a: { id: string; docs: string[] }) => ({ id: a.id, docs: a.docs })) };

describe('split and pairs', () => {
  it('splits 120 authors 84 / 24 / 12, disjoint and reproducible', () => {
    const s = splitAuthors(120, [0.7, 0.2, 0.1], 1);
    expect([s.train.length, s.cal.length, s.test.length]).toEqual([84, 24, 12]);
    expect(new Set([...s.train, ...s.cal, ...s.test]).size).toBe(120);
    expect(splitAuthors(120, [0.7, 0.2, 0.1], 1)).toEqual(s);
    expect(splitAuthors(120, [0.7, 0.2, 0.1], 2)).not.toEqual(s);
  });
  it('makes every same-author pair and caps different-author pairs', () => {
    const docs = [0, 0, 0, 1, 1, 2].map((author) => ({ author, fc: { counts: new Map(), totals: {} } }));
    const p = makePairs(docs, 100, 1);
    expect(p.ss.length).toBe(4);
    expect(p.ds.length).toBe(11);
    expect(makePairs(docs, 5, 1).ds.length).toBe(5);
    expect(p.ds.every((x) => x.a !== x.b)).toBe(true);
  });
});

describe('Enron execution', () => {
  for (const id of ['ishihara-score', 'carne-poisson', 'hybrid-fusion', 'score-char']) {
    it(`${id}: runs, discriminates better than chance, and is reproducible`, () => {
      const c = configFromPreset(id);
      c.decisions.performance.selected = c.decisions.performance.selected.filter((x) => x !== 'bootstrap');
      expect(assess(c).blockers).toEqual([]);
      const r = runExperiment(c, data);
      console.log(id, JSON.stringify({ cllr: r.summary.cllr.toFixed(3), min: r.summary.minCllr.toFixed(3), eer: r.summary.eer.toFixed(3), nSS: r.summary.nSS, nDS: r.summary.nDS, case: r.case?.log10LR.toFixed(2), ms: r.timingMs }));
      expect(r.key).toBe(computationKey(c));
      expect(r.summary.eer).toBeLessThan(0.4);
      expect(r.summary.minCllr).toBeLessThan(r.summary.cllr + 1e-9);
      const overlap = r.split.test.filter((a) => r.split.train.includes(a) || r.split.cal.includes(a));
      expect(overlap).toEqual([]);
      expect(r.case?.truth).toBe('same');
      const again = runExperiment(c, data);
      expect(again.test.ssLog10).toEqual(r.test.ssLog10);
    }, 120_000);
  }
  it('leakage makes results look better than they are (or no worse)', () => {
    const c = configFromPreset('score-char');
    c.decisions.performance.selected = ['cllr'];
    const honest = runExperiment(c, data);
    c.decisions.validation.selected = ['same-data'];
    const leaky = runExperiment(c, data);
    expect(leaky.test.leakage).toBe(true);
    expect(leaky.summary.cllr).toBeLessThanOrEqual(honest.summary.cllr + 0.05);
  }, 120_000);
});

describe('simulation', () => {
  it('runs on synthetic counts with a feature-based Poisson system', () => {
    const c = configFromPreset('feature-fw');
    c.data.mode = 'simulation';
    c.decisions.features.selected = ['synthetic'];
    c.decisions.population.selected = ['synthetic'];
    expect(assess(c).blockers).toEqual([]);
    const r = runExperiment(c, null);
    expect(r.mode).toBe('simulation');
    expect(r.summary.eer).toBeLessThan(0.3);
  });
  it('blocks execution when a method is only described', () => {
    const c = configFromPreset('carne-poisson');
    c.decisions.modelling.selected = ['dirichlet-multinomial'];
    expect(assess(c).blockers.length).toBeGreaterThan(0);
  });
});

describe('bootstrap', () => {
  it('gives an interval that contains the point estimate', () => {
    const c = configFromPreset('score-char');
    c.decisions.performance.selected = ['cllr'];
    const r = runExperiment(c, data);
    const pairs = { ss: r.test.ssAuthor.map((a) => ({ a, k: 0, q: 0 })), ds: r.test.dsA.map((a, i) => ({ a, b: r.test.dsB[i], k: 0, q: 0 })) };
    const b = authorBootstrap(r.test.ssLog10, r.test.dsLog10, pairs, 100, 9);
    expect(b.cllr[0]).toBeLessThanOrEqual(r.summary.cllr);
    expect(b.cllr[1]).toBeGreaterThanOrEqual(r.summary.cllr);
  }, 120_000);
});

describe('pooled known material (one questioned document against all of the known author’s documents)', () => {
  it('makes one same-author pair per document and one different-author pair per document and other author', () => {
    const docs = [0, 0, 0, 1, 1, 2].map((author) => ({ author, fc: { counts: new Map(), totals: {} } }));
    const p = makePooledPairs(docs, 100, 1);
    expect(p.ss.length).toBe(5); // author 2 has a single document: no same-author pair
    expect(p.ds.length).toBe(12); // 6 documents × 2 other authors
    expect(p.ds.every((x) => x.a !== x.b && docs[x.q].author === x.b)).toBe(true);
    expect(makePooledPairs(docs, 4, 1).ds.length).toBe(4);
  });
  for (const id of ['ishihara-score', 'carne-poisson', 'hybrid-fusion']) {
    it(`${id}: runs, validates with pooled comparisons and pools the case's known texts`, () => {
      const c = configFromPreset(id);
      c.decisions.performance.selected = c.decisions.performance.selected.filter((x) => x !== 'bootstrap');
      const single = runExperiment(c, data);
      c.data.known = 'all';
      expect(computationKey(c)).not.toBe(computationKey({ ...c, data: { ...c.data, known: 'single' } }));
      const r = runExperiment(c, data);
      const testDocs = r.docsPerSet.test;
      expect(r.summary.nSS).toBe(testDocs);
      expect(r.summary.cllr).toBeLessThan(1);
      expect(Number.isFinite(r.case!.log10LR)).toBe(true);
      expect(r.case!.k!.docs!.length).toBeGreaterThan(1);
      expect(r.case!.k!.docs).not.toContain(r.case!.q!.doc); // same author: the questioned document is left out
      expect(r.case!.kLabel).toMatch(/all other \d+ documents/);
      console.log(id, 'pooled', JSON.stringify({ cllr: r.summary.cllr.toFixed(3), eer: r.summary.eer.toFixed(3), case: r.case!.log10LR.toFixed(2) }), 'single', JSON.stringify({ cllr: single.summary.cllr.toFixed(3), eer: single.summary.eer.toFixed(3), case: single.case!.log10LR.toFixed(2) }));
    });
  }
  it('runs on synthetic data', () => {
    const c = configFromPreset('carne-poisson');
    c.data.mode = 'simulation'; c.data.known = 'all';
    c.decisions.performance.selected = c.decisions.performance.selected.filter((x) => x !== 'bootstrap');
    const r = runExperiment(c, null);
    expect(Number.isFinite(r.summary.cllr)).toBe(true);
    expect(r.case!.kText).toBeUndefined();
  });
});

describe('closed-set attribution', () => {
  for (const [id, known] of [['carne-poisson', 'all'], ['ishihara-score', 'all'], ['ishihara-score', 'single']] as const) {
    it(`${id} (${known} known documents): attributes every test document and ranks the case candidates`, () => {
      const c = configFromPreset(id);
      c.decisions.problem.selected = ['closed-set'];
      c.decisions.performance.selected = c.decisions.performance.selected.filter((x) => x !== 'bootstrap');
      c.data.known = known;
      expect(assess(c).blockers).toEqual([]);
      const r = runExperiment(c, data);
      const cs = r.closedSet!;
      expect(cs.candidates.length).toBe(r.split.test.length);
      expect(cs.nQuestioned + cs.skipped).toBe(r.docsPerSet.test);
      expect(cs.confusion.flat().reduce((a, b) => a + b, 0)).toBe(cs.nQuestioned);
      expect(cs.accuracy).toBeGreaterThan(1 / cs.candidates.length); // better than guessing
      expect(cs.logLoss).toBeLessThan(cs.chanceLogLoss);
      const ranked = cs.case!.ranked;
      expect(ranked.reduce((a, x) => a + x.posterior, 0)).toBeCloseTo(1, 9);
      expect(ranked.every((x, i) => i === 0 || x.posterior <= ranked[i - 1].posterior)).toBe(true);
      expect(cs.case!.trueAuthor).toBe(r.case!.q!.author);
      console.log(id, known, JSON.stringify({ acc: cs.accuracy.toFixed(3), logLoss: cs.logLoss.toFixed(2), chance: cs.chanceLogLoss.toFixed(2), caseTop: ranked[0].name, truthRank: ranked.findIndex((x) => x.author === cs.case!.trueAuthor) + 1 }));
    });
  }
  it('is not computed for verification', () => {
    const c = configFromPreset('ishihara-score');
    c.decisions.performance.selected = c.decisions.performance.selected.filter((x) => x !== 'bootstrap');
    expect(runExperiment(c, data).closedSet).toBeUndefined();
  });
});
