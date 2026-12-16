/**
 * LambdaG: Kneser-Ney grammar models and λG against independent Python values
 * (scripts/reference_values.py), POSNoise, part-of-speech features, and
 * end-to-end runs on part of the Enron corpus.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { explainLambdaG, fitNgram, lambdaG, lambdaGTerms, lnProb, padded, sampleSentences, scoreLambdaG, sizeBucket, bucketSize, textLnProb, type LambdaGSetup } from '../src/compute/lambdag';
import { MASK, noiseVocabulary, plainTokens, posNoise, toIds } from '../src/compute/posnoise';
import { createRng } from '../src/compute/rng';
import { createTagger } from '../src/compute/tagger';
import { extractFeatures, occurrences } from '../src/compute/text';
import { configFromPreset } from '../src/config/presets';
import { type Dataset, needsTagger, runExperiment } from '../src/engine/experiment';
import { assess } from '../src/rules/engine';

const R = JSON.parse(readFileSync(new URL('./reference/values.json', import.meta.url), 'utf8'));
const close = (a: number, b: number, tol = 1e-9) => expect(Math.abs(a - b)).toBeLessThan(tol);
type Case = { N: number; V: number; author: number[][]; refs: number[][][]; q: number[][]; authorLnProb: number; terms: number[][]; lambdaG: number };

describe('Kneser-Ney grammar models and λG (vs a Python transcription of the paper’s equations)', () => {
  for (const x of R.lambdag as Case[]) {
    const V = x.V; // the same ids: |𝒯| = V tokens (id 0 plays the part of <UNK>), <BOS> = V, <EOS> = V + 1
    const shift = (s: number[][]) => s;
    const a = fitNgram(shift(x.author), x.N, V), refs = x.refs.map((r) => fitNgram(shift(r), x.N, V)), q = shift(x.q);
    it(`N = ${x.N}: log-likelihood of a text`, () => close(textLnProb(a, q), x.authorLnProb));
    it(`N = ${x.N}: λG token by token and in total`, () => {
      lambdaGTerms(q, a, refs).forEach((t, i) => t.forEach((v, j) => close(v, x.terms[i][j])));
      close(lambdaG(q, a, refs), x.lambdaG);
    });
    it(`N = ${x.N}: every next-token distribution sums to 1`, () => {
      // Contexts from the author's own sentences and an unseen one; outcomes are every token id and <EOS> (not <BOS>).
      const ctxs = [...shift(x.author).slice(0, 3).map((s) => padded(s, x.N, a.bos, a.eos)), padded([V - 1, V - 1, V - 1], x.N, a.bos, a.eos)];
      for (const seq of ctxs) for (let k = x.N; k < seq.length; k++) {
        let sum = 0;
        for (const t of [...Array.from({ length: V }, (_, i) => i), a.eos]) { const s2 = Int32Array.from(seq); s2[k] = t; sum += Math.exp(lnProb(a, s2, k)); }
        close(sum, 1, 1e-12);
      }
    });
  }
});

describe('LambdaG scoring', () => {
  const rng = createRng(5);
  const sent = () => Int32Array.from({ length: 3 + rng.int(8) }, () => 1 + rng.int(6));
  const text = (n: number) => Array.from({ length: n }, sent);
  const setup: LambdaGSetup = { n: 3, r: 4, vocabSize: 8, pool: text(200), seed: 9, rng: createRng };

  it('batch scores equal λG computed directly with the same reference models', () => {
    const k1 = text(20), k2 = text(31), q1 = text(12), q2 = text(9);
    const items = [{ q: q1, known: [k1], knownKey: 'k1', qKey: 'q1' }, { q: q2, known: [k1], knownKey: 'k1', qKey: 'q2' }, { q: q1, known: [k2, k1], knownKey: 'k2k1', qKey: 'q1' }];
    const got = scoreLambdaG(items, setup);
    items.forEach((it, i) => close(got[i], explainLambdaG(it.q, it.known, setup).lambdaG, 1e-8));
  });
  it('is reproducible and depends on the seed', () => {
    const it1 = [{ q: text(10), known: [text(15)], knownKey: 'k', qKey: 'q' }];
    expect(scoreLambdaG(it1, setup)).toEqual(scoreLambdaG(it1, setup));
    expect(scoreLambdaG(it1, { ...setup, seed: 10 })).not.toEqual(scoreLambdaG(it1, setup));
  });
  it('reference samples match the known size to within the grid step', () => {
    for (const s of [1, 7, 20, 55, 140, 900]) expect(Math.abs(bucketSize(sizeBucket(s)) / s - 1)).toBeLessThanOrEqual(0.125);
  });
  it('samples sentences without replacement', () => {
    const pool = Array.from({ length: 50 }, (_, i) => i), r = createRng(3);
    const s = sampleSentences(pool, 30, (n) => r.int(n));
    expect(new Set(s).size).toBe(30);
    expect(sampleSentences(pool, 80, (n) => r.int(n)).length).toBe(80);
  });
});

describe('POSNoise', () => {
  const t = 'Hi Jeff,\nI think we are ready for the\nQ3 meeting. Please send the numbers!!\n\nThanks Mark';
  it('tagger-free: keeps function words and punctuation, masks other words, splits sentences', () => {
    const s = posNoise(t, plainTokens(t), false);
    expect(s.map((x) => x.noise.join(' '))).toEqual([
      `${MASK} ${MASK} , I ${MASK} we are ${MASK} for the ${MASK} ${MASK} .`,
      `${MASK} ${MASK} the ${MASK} ! !`,
      `${MASK} ${MASK}`,
    ]);
  });
  it('with the tagger: content words become their Universal POS tag', () => {
    const tag = createTagger(), s = posNoise(t, tag(t), true);
    expect(s.length).toBe(3);
    expect(s[0].noise).toContain('the');
    expect(s[0].noise).toContain('NOUN');
    expect(s[0].noise).not.toContain('meeting');
    expect(s[0].tokens.every((x) => t.slice(x.start, x.end) === x.text)).toBe(true);
  });
  it('maps unseen tokens to <UNK>', () => {
    const s = posNoise(t, plainTokens(t), false), v = noiseVocabulary(s.slice(0, 1));
    expect(toIds(posNoise('Zebra ; zebra', plainTokens('Zebra ; zebra'), false), v)[0]).toEqual(Int32Array.from([v.get(MASK)!, 0, v.get(MASK)!]));
  });
});

describe('part-of-speech n-grams', () => {
  it('counts tag n-grams and finds them in the text', () => {
    const text = 'The cat sat on the mat.', tags = createTagger()(text);
    const fc = extractFeatures(text, { pos: { n: 2 }, lowercase: true }, tags);
    expect(fc.counts.get('pos2:DET NOUN')).toBe(2);
    expect(fc.totals.pos2).toBe(tags.length - 1);
    expect(occurrences(text, 'pos2:DET NOUN', true, tags).map(([a, b]) => text.slice(a, b))).toEqual(['The cat', 'the mat']);
  });
});

describe('LambdaG end to end (30 Enron authors, small settings)', () => {
  const enron = JSON.parse(readFileSync(new URL('../public/corpus/enron.json', import.meta.url), 'utf8'));
  const data: Dataset = { id: 'enron', name: 'Enron', authors: enron.authors.slice(0, 30).map((a: { id: string; docs: string[] }) => ({ id: a.id, docs: a.docs.slice(0, 8) })) };
  const cfg = (noise: string) => {
    const c = configFromPreset('nini-lambdag');
    c.data.split = [0.5, 0.3, 0.2];
    c.decisions.modelling.params = { 'lambdag.noise': noise, 'lambdag.n': 3, 'lambdag.r': 3 };
    c.decisions.performance.selected = c.decisions.performance.selected.filter((x) => x !== 'bootstrap');
    return c;
  };
  const tagger = createTagger;

  it('the preset is executable and needs the tagger only with tagged POSNoise or POS n-grams', () => {
    expect(assess(configFromPreset('nini-lambdag')).blockers).toEqual([]);
    expect(needsTagger(cfg('tagged'))).toBe(true);
    const plain = cfg('plain'); plain.decisions.features = { selected: ['function-words'], params: {} };
    expect(needsTagger(plain)).toBe(false);
    expect(() => runExperiment(cfg('tagged'), data)).toThrow(/tagger/);
  });
  for (const noise of ['tagged', 'plain']) {
    it(`runs with ${noise} POSNoise, reproducibly, with a case explanation`, () => {
      const r = runExperiment(cfg(noise), data, () => {}, undefined, { tagger });
      expect(r.lambdaG?.noise).toBe(noise);
      expect(Number.isFinite(r.summary.cllr)).toBe(true);
      expect(r.summary.cllr).toBeLessThan(1.2);
      const cs = r.case!.lambdaG!;
      close(cs.sentences.reduce((s, x) => s + x.terms.reduce((a, v) => a + v, 0), 0), cs.total, 1e-6);
      expect(cs.sentences.every((x) => x.terms.length === x.noise.length + 1)).toBe(true);
      const again = runExperiment(cfg(noise), data, () => {}, undefined, { tagger });
      expect(again.test.ssLog10).toEqual(r.test.ssLog10);
    }, 120000);
  }
  it('works in closed-set attribution, with pooled known texts, and in a hybrid system', () => {
    const c = cfg('plain');
    c.decisions.problem.selected = ['closed-set'];
    c.data.known = 'all';
    const r = runExperiment(c, data, () => {}, undefined, { tagger });
    expect(r.closedSet!.nQuestioned).toBeGreaterThan(0);
    expect(r.closedSet!.accuracy).toBeGreaterThan(1 / r.closedSet!.candidates.length);
    const hy = cfg('plain');
    hy.decisions.architecture.selected = ['hybrid'];
    hy.decisions.modelling.selected = ['lambdag', 'cosine'];
    hy.decisions.estimation.selected = ['fusion'];
    hy.decisions.representation.selected = ['relative'];
    expect(assess(hy).blockers).toEqual([]);
    expect(Number.isFinite(runExperiment(hy, data, () => {}, undefined, { tagger }).summary.cllr)).toBe(true);
  }, 180000);
});
