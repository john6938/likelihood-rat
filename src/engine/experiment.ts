/**
 * Executes a configured LR system: split → confound control → features →
 * representation → model/score → LR estimation → validation metrics → case LR.
 * Pure function of (configuration, data); every random step uses the recorded
 * seed, so a configuration plus its data reproduce the same numbers.
 */
import { caseKey, computationKey, type Config } from '../config/schema';
import { fitGaussian, fitKde, fitLogistic, gaussianLnLR, kdeLnLR, LN10, logisticLnLR, type LogisticModel } from '../compute/calibrate';
import { cllr, eer, minCllr, type Summary, summarise } from '../compute/metrics';
import { fitPoissonBackground, poissonLnLR } from '../compute/poisson';
import { dmLnLR, fitDirichletMultinomial } from '../compute/dirichlet';
import { fitMvkd, meanVector, mvkdLnLR } from '../compute/mvkd';
import { applyTransform, buildVocabulary, countMatrix, type FittedTransform, fitTransform, type Representation, type Vocabulary } from '../compute/represent';
import { createRng } from '../compute/rng';
import { SCORE_FUNCTIONS, type ScoreFunction } from '../compute/score';
import { distortText, extractFeatures, type FeatureCounts, type FeatureSpec, topWords, truncateWords } from '../compute/text';
import { explainLambdaG, type LambdaGItem, type LambdaGSetup, scoreLambdaG } from '../compute/lambdag';
import { noiseVocabulary, plainTokens, posNoise, type TaggedToken, type Tagger, toIds } from '../compute/posnoise';
import { first, has, param } from '../kb/params';
import { generatePipeline, nodeSignature } from '../pipeline/generate';
import { simulateCorpus } from './simulate';

/** `id` is the stable key (saved in configurations); `name` is shown to users (defaults to the id). */
export interface TextAuthor { id: string; name?: string; docs: string[] }
export interface Dataset { id: string; name: string; authors: TextAuthor[] }

export interface PairSet {
  /**
   * Index of the known and questioned document, and author indices, for each pair.
   * `a` is the known author. With pooled known material `k` is -1: the known material is
   * all of author `a`'s documents in the set (minus the questioned one for same-author pairs).
   */
  ss: { k: number; q: number; a: number }[];
  ds: { k: number; q: number; a: number; b: number }[];
}

export interface Calibration {
  method: string;
  logistic?: LogisticModel;
  kde?: { hSS: number; hDS: number };
  gaussian?: { mSS: number; sSS: number; mDS: number; sDS: number };
  /** Calibration inputs (scores, or uncalibrated ln LRs) by class, for plotting. */
  inSS: number[];
  inDS: number[];
  /** Second input of a fused system (score branch). */
  inSS2?: number[];
  inDS2?: number[];
}

export interface CaseResult {
  key: string;
  qLabel: string;
  kLabel: string;
  /** Where the case texts came from: two test-set documents (with authors and 1-based document numbers) or texts supplied by the user. */
  source: 'test' | 'custom';
  q?: { author: string; name: string; doc: number };
  /** `doc` is 0 when the known material is several documents; `docs` lists their 1-based numbers. */
  k?: { author: string; name: string; doc: number; docs?: number[] };
  truth?: 'same' | 'different';
  /** Processed texts (after confound control) and raw texts, when the data are texts. */
  qText?: string; kText?: string; qRaw?: string; kRaw?: string;
  qCounts: number[]; kCounts: number[]; qUnits: number[]; kUnits: number[];
  /** Tagged tokens of the processed texts (when tagged), with offsets in qText and kText: for highlighting POS n-grams. */
  qTags?: TaggedToken[]; kTags?: TaggedToken[];
  qVec?: number[]; kVec?: number[];
  score?: number;
  uncalibratedLnLR?: number;
  /** Per-feature terms of a count model's uncalibrated ln LR (Poisson or Dirichlet-multinomial). */
  featureTerms?: number[];
  /** Dirichlet-multinomial: the part of the ln LR not attributable to single features (the "other" bins and text length). */
  featureTermsRest?: number;
  /** LambdaG: the questioned text in POSNoise form, sentence by sentence, with λG per token (the last term of a sentence is <EOS>). */
  lambdaG?: { sentences: { noise: string[]; words: string[]; terms: number[] }[]; total: number; refSize: number; knownSentences: number };
  log10LR: number;
}

/** Closed-set attribution: the questioned document against every test author (the candidates). */
export interface ClosedSetResult {
  candidates: string[];
  /** Test documents attributed in validation, and those skipped because their author had no other document. */
  nQuestioned: number;
  skipped: number;
  /** Share of test documents whose true author ranked first. */
  accuracy: number;
  /** Mean −log₂ of the probability given to the true author (bits), and the same for guessing at random. */
  logLoss: number;
  chanceLogLoss: number;
  /** Rows: true author; columns: top-ranked author (indices into `candidates`). */
  confusion: number[][];
  /** True when the candidate probabilities are exact (feature-based model, LR used directly). */
  exact: boolean;
  case?: { trueAuthor?: string; ranked: { author: string; name: string; log10LR: number; posterior: number }[] };
}

export interface ExperimentResult {
  key: string;
  mode: Config['data']['mode'];
  configName: string;
  created: string;
  seed: number;
  datasetName: string;
  split: { train: string[]; cal: string[]; test: string[] };
  /** All author ids, indexed as in the pair records. */
  authors: string[];
  /** Display names by author id (equal to the id when the corpus has no names). */
  authorNames: Record<string, string>;
  docsPerSet: { train: number; cal: number; test: number };
  vocab: Vocabulary;
  transform: { kind: Representation; idf?: number[]; mean?: number[]; sd?: number[] };
  /** Training-set mean and sd of relative frequencies per vocabulary feature (population distribution). */
  population: { mean: number[]; sd: number[]; mu?: number[]; perDoc: number[][] };
  scoreFn?: ScoreFunction;
  higherIsSimilar?: boolean;
  /** LambdaG settings and sizes, when the feature-level model is LambdaG. */
  /** Dirichlet-multinomial: fitted precision per feature type, and the known-text weight. */
  /** MVKD: the fixed feature set (most frequent first), bandwidth and training sizes. */
  mvkd?: { features: string[]; h: number; nAuthors: number; nDocs: number; cFallback: boolean };
  dm?: { c: number; types: { type: string; s: number; nDocs: number; converged: boolean }[] };
  lambdaG?: { n: number; r: number; noise: 'tagged' | 'plain'; vocabSize: number; poolSentences: number; sentencesPerDoc: number };
  calibration: Calibration;
  test: { ssLog10: number[]; dsLog10: number[]; ssIn: number[]; dsIn: number[]; ssAuthor: number[]; dsA: number[]; dsB: number[]; leakage: boolean };
  summary: Summary;
  bootstrap?: { reps: number; cllr: [number, number]; eer: [number, number]; minCllr: [number, number] };
  case?: CaseResult;
  closedSet?: ClosedSetResult;
  nodeSignatures: Record<string, string>;
  warnings: string[];
  timingMs: number;
}

export type Progress = (fraction: number, label: string) => void;

interface Doc {
  id: number; author: number; text?: string; raw?: string; fc: FeatureCounts;
  /** LambdaG: sentences in POSNoise form, then as token ids. */
  noise?: string[][]; lg?: Int32Array[];
  /** Tagged tokens of the text after length control, kept for test-set and case documents (the case is explained from them). */
  tags?: TaggedToken[];
}

/**
 * Tools loaded outside the engine (the tagger is loaded only when a configuration needs it).
 * `tagger` makes a new tagger: the engine makes one per run, because winkNLP's tokens
 * depend on the texts it has already read.
 */
export interface EngineTools { tagger?: () => Tagger }

/** Does the configuration need the part-of-speech tagger? */
export function needsTagger(c: Config): boolean {
  if (c.data.mode !== 'empirical') return false;
  const lg = has(c, 'modelling', 'lambdag') && ['feature', 'hybrid'].includes(first(c, 'architecture') ?? '');
  return has(c, 'features', 'pos-ngrams') || (lg && param<string>(c, 'modelling', 'lambdag.noise') === 'tagged');
}

const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;

export function featureSpec(c: Config): FeatureSpec {
  return {
    char: has(c, 'features', 'char-ngrams') ? { n: param<number>(c, 'features', 'char.n') } : undefined,
    word: has(c, 'features', 'word-ngrams') ? { n: param<number>(c, 'features', 'word.n') } : undefined,
    fw: has(c, 'features', 'function-words'),
    punct: has(c, 'features', 'punctuation'),
    pos: has(c, 'features', 'pos-ngrams') ? { n: param<number>(c, 'features', 'pos.n') } : undefined,
    lowercase: param<boolean>(c, 'features', 'lowercase'),
  };
}

/** Seeded author split into train / calibration / test (proportions from the configuration). */
export function splitAuthors(n: number, split: [number, number, number], seed: number) {
  const idx = createRng(seed).shuffle(Array.from({ length: n }, (_, i) => i));
  const nTrain = Math.round(n * split[0]), nCal = Math.round(n * split[1]);
  return { train: idx.slice(0, nTrain), cal: idx.slice(nTrain, nTrain + nCal), test: idx.slice(nTrain + nCal) };
}

/** All same-author document pairs, and different-author pairs (all, or a seeded sample of `cap`). */
export function makePairs(docs: { author: number }[], cap: number, seed: number): PairSet {
  const ss: PairSet['ss'] = [], ds: PairSet['ds'] = [];
  for (let i = 0; i < docs.length; i++) for (let j = i + 1; j < docs.length; j++) {
    if (docs[i].author === docs[j].author) ss.push({ k: i, q: j, a: docs[i].author });
  }
  const totalDS = (docs.length * (docs.length - 1)) / 2 - ss.length;
  if (totalDS <= cap) {
    for (let i = 0; i < docs.length; i++) for (let j = i + 1; j < docs.length; j++) {
      if (docs[i].author !== docs[j].author) ds.push({ k: i, q: j, a: docs[i].author, b: docs[j].author });
    }
  } else {
    const rng = createRng(seed ^ 0xda), seen = new Set<number>();
    while (ds.length < cap) {
      const i = rng.int(docs.length), j = rng.int(docs.length);
      if (docs[i].author === docs[j].author) continue;
      const lo = Math.min(i, j), hi = Math.max(i, j), key = lo * docs.length + hi;
      if (seen.has(key)) continue;
      seen.add(key);
      ds.push({ k: lo, q: hi, a: docs[lo].author, b: docs[hi].author });
    }
  }
  return { ss, ds };
}

/**
 * Pairs for pooled known material: each document is questioned once against the rest of its
 * own author's documents (same author), and against all documents of every other author
 * (different author; all, or a seeded sample of `cap`).
 */
export function makePooledPairs(docs: { author: number }[], cap: number, seed: number): PairSet {
  const count = new Map<number, number>();
  docs.forEach((d) => count.set(d.author, (count.get(d.author) ?? 0) + 1));
  const authors = [...count.keys()];
  const ss: PairSet['ss'] = docs.flatMap((d, q) => (count.get(d.author)! >= 2 ? [{ k: -1, q, a: d.author }] : []));
  const ds: PairSet['ds'] = [];
  const total = docs.length * (authors.length - 1);
  if (total <= cap) {
    docs.forEach((d, q) => authors.forEach((a) => { if (a !== d.author) ds.push({ k: -1, q, a, b: d.author }); }));
  } else {
    const rng = createRng(seed ^ 0xda), seen = new Set<number>();
    while (ds.length < cap) {
      const q = rng.int(docs.length), a = authors[rng.int(authors.length)];
      if (a === docs[q].author || seen.has(q * authors.length + authors.indexOf(a))) continue;
      seen.add(q * authors.length + authors.indexOf(a));
      ds.push({ k: -1, q, a, b: docs[q].author });
    }
  }
  return { ss, ds };
}

const addTo = (t: Float64Array, x: Float64Array, sign = 1) => { for (let j = 0; j < t.length; j++) t[j] += sign * x[j]; return t; };

export function runExperiment(c: Config, data: Dataset | null, progress: Progress = () => {}, customCase?: { q: string; k: string }, tools: EngineTools = {}): ExperimentResult {
  const t0 = Date.now(), warnings: string[] = [];
  const simulation = c.data.mode === 'simulation';
  const arch = first(c, 'architecture')!, est = first(c, 'estimation')!, repr = first(c, 'representation') as Representation;
  const useF = arch === 'feature' || arch === 'hybrid', useS = arch === 'score' || arch === 'hybrid';
  const sFn = c.decisions.modelling.selected.find((m) => m in SCORE_FUNCTIONS) as ScoreFunction | undefined;
  const leakage = first(c, 'validation') === 'same-data';
  const lgOn = useF && has(c, 'modelling', 'lambdag');
  const lgNoise = param<string>(c, 'modelling', 'lambdag.noise') === 'plain' ? 'plain' : 'tagged';
  const usePoisson = useF && has(c, 'modelling', 'poisson');
  const useDM = useF && has(c, 'modelling', 'dirichlet-multinomial');
  const useMvkd = useF && has(c, 'modelling', 'mvkd');
  if (needsTagger(c) && !tools.tagger) throw new Error('The part-of-speech tagger is not loaded.');
  const tagger = needsTagger(c) ? tools.tagger!() : null;

  // ---------------------------------------------------------------- data and split
  progress(0.02, 'Splitting authors');
  const authorNames: Record<string, string> = {};
  const nameOf = (id: string) => authorNames[id] ?? id;
  let authorIds: string[], textDocs: { author: number; text: string }[] = [], synthDocs: { author: number; fc: FeatureCounts }[] = [];
  if (simulation) {
    const sim = simulateCorpus(c.data.simulation, c.data.seed);
    authorIds = sim.map((a) => a.id);
    sim.forEach((a, i) => a.docs.forEach((fc) => synthDocs.push({ author: i, fc })));
  } else {
    if (!data) throw new Error('No corpus loaded.');
    authorIds = data.authors.map((a) => a.id);
    data.authors.forEach((a) => { if (a.name) authorNames[a.id] = a.name; });
    data.authors.forEach((a, i) => a.docs.forEach((text) => textDocs.push({ author: i, text })));
  }
  const sp = splitAuthors(authorIds.length, c.data.split, c.data.seed);
  if (sp.cal.length < 2 || sp.test.length < 2) throw new Error('The split leaves fewer than two calibration or test authors. Use more authors or larger proportions.');
  const setOf = new Map<number, 'train' | 'cal' | 'test'>();
  sp.train.forEach((a) => setOf.set(a, 'train')); sp.cal.forEach((a) => setOf.set(a, 'cal')); sp.test.forEach((a) => setOf.set(a, 'test'));

  // ---------------------------------------------------------------- confound control (texts only)
  const fixedLen = has(c, 'confounding', 'fixed-length') ? param<number>(c, 'confounding', 'length') : 0;
  const masking = has(c, 'confounding', 'topic-masking');
  let keep: Set<string> | null = null;
  /** Length control only: what the tagger and LambdaG read (POSNoise does its own topic masking). */
  const base = (raw: string) => (fixedLen ? truncateWords(raw, fixedLen) : raw);
  if (masking && !simulation) {
    progress(0.05, 'Finding frequent words for masking (training texts)');
    const trainTexts = textDocs.filter((d) => setOf.get(d.author) === 'train').map((d) => (fixedLen ? truncateWords(d.text, fixedLen) : d.text));
    keep = new Set(topWords(trainTexts, param<number>(c, 'confounding', 'keep')));
  }

  // ---------------------------------------------------------------- features
  const spec = featureSpec(c);
  const tagLabel = tagger ? 'Tagging and extracting features' : 'Extracting features';
  const textDoc = (raw: string, author: number, id: number): Doc => {
    const b = base(raw), tags = tagger ? tagger(b) : undefined, text = keep ? distortText(b, keep) : b;
    const noise = lgOn ? posNoise(b, lgNoise === 'tagged' ? tags! : plainTokens(b), lgNoise === 'tagged').map((s) => s.noise) : undefined;
    const keepTags = tags && (author < 0 || setOf.get(author) === 'test');
    return { id, author, text, raw, fc: extractFeatures(text, spec, tags), noise, tags: keepTags ? tags : undefined };
  };
  const docs: Doc[] = simulation
    ? synthDocs.map((d, i) => ({ id: i, author: d.author, fc: d.fc }))
    : textDocs.map((d, i) => {
      if (i % 50 === 0) progress(0.08 + 0.4 * (i / textDocs.length), tagLabel);
      return textDoc(d.text, d.author, i);
    });
  const bySet = (s: 'train' | 'cal' | 'test') => docs.filter((d) => setOf.get(d.author) === s);
  const trainDocs = bySet('train'), calDocs = bySet('cal'), testDocs = bySet('test');

  // ---------------------------------------------------------------- LambdaG: vocabulary and reference pool (training texts)
  let lgSetup: LambdaGSetup | null = null, lgVocab: Map<string, number> | null = null;
  const lgIds = (d: Doc) => { if (!d.lg) { d.lg = toIds((d.noise ?? []).map((noise) => ({ noise, tokens: [] })), lgVocab!); d.noise = undefined; } return d.lg; };
  if (lgOn) {
    lgVocab = noiseVocabulary(trainDocs.flatMap((d) => d.noise!.map((noise) => ({ noise, tokens: [] }))));
    docs.forEach(lgIds);
    lgSetup = {
      n: param<number>(c, 'modelling', 'lambdag.n'), r: param<number>(c, 'modelling', 'lambdag.r'), vocabSize: lgVocab.size + 1,
      pool: trainDocs.flatMap((d) => d.lg!), seed: c.data.seed + 4, rng: createRng,
    };
    if (!lgSetup.pool.length) throw new Error('The training texts contain no sentences for the reference grammar models.');
  }
  /** A LambdaG comparison: questioned document q of `set`, known material k (or author a's pooled documents, without q). */
  const lgItem = (set: Doc[], k: number, q: number, a: number): LambdaGItem => {
    const known = k >= 0 ? [set[k]] : set.filter((d, i) => d.author === a && i !== q);
    return { q: lgIds(set[q]), known: known.map(lgIds), knownKey: known.map((d) => d.id).join(','), qKey: String(set[q].id) };
  };

  progress(0.5, 'Choosing vocabulary (training texts)');
  const vocab = buildVocabulary(trainDocs.map((d) => d.fc), param<number>(c, 'features', 'topK'));
  if (!vocab.keys.length) throw new Error('No features were found in the training texts.');
  const toMatrix = (ds: Doc[]) => countMatrix(ds.map((d) => d.fc), vocab);
  const mTrain = toMatrix(trainDocs), mCal = toMatrix(calDocs), mTest = toMatrix(testDocs);

  // ---------------------------------------------------------------- representation (fitted on training only)
  progress(0.55, 'Fitting representation (training texts)');
  const tf: FittedTransform = fitTransform(repr, mTrain.rows, mTrain.denom);
  const vec = (m: ReturnType<typeof toMatrix>) => m.rows.map((r, i) => applyTransform(tf, r, m.denom[i]));
  const vCal = vec(mCal), vTest = vec(mTest);
  const relTrain = mTrain.rows.map((r, i) => applyTransform({ kind: 'relative' }, r, mTrain.denom[i]));
  const p = vocab.keys.length;
  const popMean = Array.from({ length: p }, (_, j) => mean(relTrain.map((r) => r[j])));

  // ---------------------------------------------------------------- MVKD: a fixed set of the p most frequent features (training texts)
  const mvP = Math.min(param<number>(c, 'modelling', 'mvkd.p'), p);
  const mvIdx = useMvkd ? popMean.map((v, j) => [v, j]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, mvP).map(([, j]) => j) : [];
  const pick = (v: Float64Array) => Float64Array.from(mvIdx, (j) => v[j]);
  let mv: ReturnType<typeof fitMvkd> | null = null;
  if (useMvkd) {
    progress(0.57, 'Fitting the MVKD model (training texts)');
    if (sp.train.length <= mvP + 1) throw new Error(`MVKD with ${mvP} features needs more than ${mvP + 1} training authors (there are ${sp.train.length}). Use fewer features.`);
    mv = fitMvkd(vec(mTrain).map(pick), trainDocs.map((d) => d.author));
    if (mv.cFallback) warnings.push('MVKD: the corrected between-author covariance was not positive definite, so the covariance of the author means was used.');
  }
  /** MVKD ln LR: the questioned vector against the mean of the known vectors. */
  const mvLnLR = (qv: Float64Array, kvs: Float64Array[]) => mvkdLnLR(meanVector(kvs.map(pick)), kvs.length, pick(qv), 1, mv!);
  const popSd = popMean.map((m, j) => Math.sqrt(relTrain.reduce((s, r) => s + (r[j] - m) ** 2, 0) / relTrain.length));
  const bg = usePoisson ? fitPoissonBackground(mTrain.rows, mTrain.denom) : null;
  const shrink = param<number>(c, 'modelling', 'poisson.c');
  const dm = useDM ? fitDirichletMultinomial(mTrain.rows, mTrain.denom, vocab.types) : null, dmC = param<number>(c, 'modelling', 'dm.c');
  dm?.types.filter((t) => !t.converged).forEach((t) => warnings.push(`Dirichlet-multinomial: the precision of feature type “${t.type}” did not converge.`));
  /** The count model's ln LR (Poisson or Dirichlet-multinomial) for questioned counts q and known counts k. */
  const countLnLR = (qr: Float64Array, qd: Float64Array, kr: Float64Array, kd: Float64Array): { lnLR: number; terms: Float64Array; rest?: number } =>
    usePoisson ? poissonLnLR(qr, qd, kr, kd, bg!, shrink) : dmLnLR(qr, qd, kr, kd, dm!, dmC);
  const useCounts = usePoisson || useDM;

  // ---------------------------------------------------------------- comparisons
  const cap = c.data.maxDifferentPairs;
  progress(0.6, 'Scoring calibration pairs');
  const pooled = c.data.known === 'all';
  const pairsOf = pooled ? makePooledPairs : makePairs;
  const pCal = pairsOf(calDocs, cap, c.data.seed + 1);
  const pTest = leakage ? pCal : pairsOf(testDocs, cap, c.data.seed + 2);
  if (!pCal.ss.length || !pTest.ss.length) throw new Error('No same-author pairs: every author needs at least two documents.');
  type M = ReturnType<typeof toMatrix>;
  /** The known material of a pair: one document, or the known author's pooled documents. */
  const knownOf = (m: M, v: Float64Array[], set: Doc[]) => {
    if (!pooled) return (k: number) => ({ row: m.rows[k], den: m.denom[k], vec: v[k] });
    const tot = new Map<number, { row: Float64Array; den: Float64Array }>();
    set.forEach((d, i) => {
      let t = tot.get(d.author);
      if (!t) tot.set(d.author, (t = { row: new Float64Array(p), den: new Float64Array(p) }));
      addTo(t.row, m.rows[i]); addTo(t.den, m.denom[i]);
    });
    const vecCache = new Map<number, Float64Array>();
    return (_k: number, q: number, a: number) => {
      const t = tot.get(a)!;
      if (set[q].author === a) { // leave the questioned document out of its own author's pool
        const row = addTo(Float64Array.from(t.row), m.rows[q], -1), den = addTo(Float64Array.from(t.den), m.denom[q], -1);
        return { row, den, vec: applyTransform(tf, row, den) };
      }
      let vec = vecCache.get(a);
      if (!vec) vecCache.set(a, (vec = applyTransform(tf, t.row, t.den)));
      return { row: t.row, den: t.den, vec };
    };
  };
  const inputs = (m: M, v: Float64Array[], ps: PairSet, set: Doc[], span: [number, number], label: string) => {
    const K = knownOf(m, v, set);
    const lg = lgOn ? scoreLambdaG([...ps.ss, ...ps.ds].map((x) => lgItem(set, x.k, x.q, x.a)), lgSetup!, (f) => progress(span[0] + f * (span[1] - span[0]), label)) : null;
    const both = (k: number, q: number, a: number, i: number) => {
      const kk = K(k, q, a);
      return {
        f: lg ? lg[i] : useCounts ? countLnLR(m.rows[q], m.denom[q], kk.row, kk.den).lnLR
          : useMvkd ? mvLnLR(v[q], (k >= 0 ? [k] : set.map((d, j) => (d.author === a && j !== q ? j : -1)).filter((j) => j >= 0)).map((j) => v[j])) : NaN,
        s: useS ? SCORE_FUNCTIONS[sFn!].fn(v[q], kk.vec) : NaN,
      };
    };
    const ss = ps.ss.map((x, i) => both(x.k, x.q, x.a, i)), ds = ps.ds.map((x, i) => both(x.k, x.q, x.a, ps.ss.length + i));
    const one = (r: { f: number; s: number }) => (useF ? r.f : r.s);
    return {
      ss: ss.map(one), ds: ds.map(one),
      ss2: arch === 'hybrid' ? ss.map((r) => r.s) : undefined, ds2: arch === 'hybrid' ? ds.map((r) => r.s) : undefined,
    };
  };
  const lgLabel = (s: string) => `${s} (LambdaG: ${lgSetup?.r} reference models)`;
  const iCal = inputs(mCal, vCal, pCal, calDocs, [0.6, 0.7], lgLabel('Scoring calibration pairs'));
  progress(0.7, 'Scoring test pairs');
  const iTest = leakage ? iCal : inputs(mTest, vTest, pTest, testDocs, [0.7, 0.8], lgLabel('Scoring test pairs'));

  // ---------------------------------------------------------------- LR estimation (fitted on calibration only)
  progress(0.8, 'Fitting calibration');
  const calib: Calibration = { method: est, inSS: iCal.ss, inDS: iCal.ds, inSS2: iCal.ss2, inDS2: iCal.ds2 };
  let toLn: (x: number, x2?: number) => number;
  const labels: (0 | 1)[] = [...iCal.ss.map(() => 1 as const), ...iCal.ds.map(() => 0 as const)];
  if (est === 'logistic') {
    const m = fitLogistic([...iCal.ss, ...iCal.ds].map((x) => [x]), labels, 1e-6);
    calib.logistic = m; toLn = (x) => logisticLnLR(m, [x]);
    if (!m.converged) warnings.push('Logistic calibration did not fully converge.');
  } else if (est === 'fusion') {
    const X = [...iCal.ss.map((x, i) => [x, iCal.ss2![i]]), ...iCal.ds.map((x, i) => [x, iCal.ds2![i]])];
    const m = fitLogistic(X, labels, 1e-6);
    calib.logistic = m; toLn = (x, x2) => logisticLnLR(m, [x, x2!]);
  } else if (est === 'kde') {
    const m = fitKde(iCal.ss, iCal.ds, param<number>(c, 'estimation', 'kde.bw'));
    calib.kde = { hSS: m.hSS, hDS: m.hDS }; toLn = (x) => kdeLnLR(m, x);
  } else if (est === 'gaussian') {
    const m = fitGaussian(iCal.ss, iCal.ds);
    calib.gaussian = m; toLn = (x) => gaussianLnLR(m, x);
  } else if (est === 'direct') {
    toLn = (x) => x;
  } else throw new Error(`LR estimation method “${est}” is not executable.`);

  const ssLog10 = iTest.ss.map((x, i) => toLn(x, iTest.ss2?.[i]) / LN10);
  const dsLog10 = iTest.ds.map((x, i) => toLn(x, iTest.ds2?.[i]) / LN10);
  const clamp = (v: number) => Math.max(-30, Math.min(30, v));
  const ssC = ssLog10.map(clamp), dsC = dsLog10.map(clamp);
  if (ssC.some((v, i) => v !== ssLog10[i]) || dsC.some((v, i) => v !== dsLog10[i])) warnings.push('Some log₁₀ LRs exceeded ±30 and were capped for display and metrics.');

  progress(0.86, 'Computing performance');
  const summary = summarise(ssC, dsC);
  let bootstrap: ExperimentResult['bootstrap'];
  if (has(c, 'performance', 'bootstrap')) {
    const reps = param<number>(c, 'performance', 'bootstrap.reps');
    bootstrap = authorBootstrap(ssC, dsC, pTest, reps, c.data.seed + 3, (f) => progress(0.86 + 0.1 * f, 'Bootstrap intervals'));
  }

  // ---------------------------------------------------------------- case
  progress(0.97, 'Evaluating the case');
  let caseResult: CaseResult | undefined;
  let caseQ: Doc | undefined;
  try {
    let q: Doc, k: Doc[], qLabel: string, kLabel: string, truth: CaseResult['truth'], qInfo: CaseResult['q'] = undefined, kInfo: CaseResult['k'] = undefined;
    if (c.data.case.source === 'custom') {
      if (simulation || !customCase) throw new Error('No case texts supplied.');
      q = textDoc(customCase.q, -1, -1);
      k = [textDoc(customCase.k, -2, -2)];
      qLabel = 'Questioned text (supplied)'; kLabel = 'Known text (supplied)';
    } else {
      const testAuthors = sp.test.map((a) => authorIds[a]);
      const qa = c.data.case.questionedAuthor && testAuthors.includes(c.data.case.questionedAuthor) ? c.data.case.questionedAuthor : testAuthors[0];
      const ka = c.data.case.knownAuthor && testAuthors.includes(c.data.case.knownAuthor) ? c.data.case.knownAuthor : qa;
      const qDocs = testDocs.filter((d) => authorIds[d.author] === qa), kDocs = testDocs.filter((d) => authorIds[d.author] === ka);
      const qi = Math.min(c.data.case.questionedDoc ?? 1, qDocs.length - 1);
      let ki = Math.min(c.data.case.knownDoc ?? 0, kDocs.length - 1);
      if (qa === ka && ki === qi) ki = qi === 0 ? 1 : 0;
      q = qDocs[qi];
      truth = qa === ka ? 'same' : 'different';
      qLabel = `${nameOf(qa)} · document ${qi + 1}`;
      qInfo = { author: qa, name: nameOf(qa), doc: qi + 1 };
      if (pooled) {
        const idx = kDocs.map((_, i) => i).filter((i) => !(qa === ka && i === qi));
        if (!idx.length) throw new Error('The known author has no other documents.');
        k = idx.map((i) => kDocs[i]);
        kLabel = `${nameOf(ka)} · ${idx.length === kDocs.length ? 'all' : 'all other'} ${idx.length} documents`;
        kInfo = { author: ka, name: nameOf(ka), doc: 0, docs: idx.map((i) => i + 1) };
      } else {
        k = [kDocs[ki]];
        kLabel = `${nameOf(ka)} · document ${ki + 1}`;
        kInfo = { author: ka, name: nameOf(ka), doc: ki + 1 };
      }
    }
    caseQ = q;
    const mk = countMatrix(k.map((d) => d.fc), vocab), mq = countMatrix([q.fc], vocab);
    const kRow = new Float64Array(p), kDen = new Float64Array(p);
    mk.rows.forEach((r, i) => { addTo(kRow, r); addTo(kDen, mk.denom[i]); });
    const m = { rows: [kRow, mq.rows[0]], denom: [kDen, mq.denom[0]] };
    const [kv, qv] = m.rows.map((r, i) => applyTransform(tf, r, m.denom[i]));
    const joined = (f: (d: Doc) => string | undefined) => (k.length === 1 || f(k[0]) === undefined ? f(k[0]) : k.map((d, i) => `[Document ${kInfo?.docs?.[i] ?? i + 1}]\n${f(d) ?? ''}`).join('\n\n'));
    /** Tags of the known material, shifted to their place in the joined text (see `joined`). */
    const kTags = () => {
      if (k.some((d) => !d.tags)) return undefined;
      if (k.length === 1) return k[0].tags;
      let off = 0;
      return k.flatMap((d, i) => {
        off += `[Document ${kInfo?.docs?.[i] ?? i + 1}]\n`.length;
        const out = d.tags!.map((t) => ({ ...t, start: t.start + off, end: t.end + off }));
        off += (d.text ?? '').length + 2;
        return out;
      });
    };
    let x1: number, x2: number | undefined, terms: Float64Array | undefined, score: number | undefined, unc: number | undefined;
    let lgCase: CaseResult['lambdaG'];
    let termsRest: number | undefined;
    if (useCounts) { const r = countLnLR(m.rows[1], m.denom[1], m.rows[0], m.denom[0]); unc = r.lnLR; terms = r.terms; termsRest = r.rest; }
    if (useMvkd) unc = mvLnLR(qv, mk.rows.map((r, i) => applyTransform(tf, r, mk.denom[i])));
    if (lgOn) {
      const kIds = k.map(lgIds), qIds = lgIds(q);
      unc = scoreLambdaG([{ q: qIds, known: kIds, knownKey: 'k', qKey: 'q' }], lgSetup!)[0];
      const ex = explainLambdaG(qIds, kIds, lgSetup!);
      const b = base(q.raw ?? ''), sents = posNoise(b, lgNoise === 'tagged' ? q.tags! : plainTokens(b), lgNoise === 'tagged');
      lgCase = {
        sentences: sents.map((s, i) => ({ noise: s.noise, words: s.tokens.map((t) => t.text), terms: Array.from(ex.terms[i] ?? []) })),
        total: unc, refSize: ex.refSize, knownSentences: kIds.reduce((a, d) => a + d.length, 0),
      };
    }
    if (useS) score = SCORE_FUNCTIONS[sFn!].fn(qv, kv);
    if (arch === 'hybrid') { x1 = unc!; x2 = score; } else x1 = useF ? unc! : score!;
    caseResult = {
      key: caseKey(c), qLabel, kLabel, truth, source: c.data.case.source, q: qInfo, k: kInfo, qText: q.text, kText: joined((d) => d.text), qRaw: q.raw, kRaw: joined((d) => d.raw),
      qTags: q.tags, kTags: kTags(),
      qCounts: Array.from(m.rows[1]), kCounts: Array.from(m.rows[0]), qUnits: Array.from(m.denom[1]), kUnits: Array.from(m.denom[0]),
      qVec: Array.from(qv), kVec: Array.from(kv), score, uncalibratedLnLR: unc, featureTerms: terms && Array.from(terms), featureTermsRest: termsRest, lambdaG: lgCase,
      log10LR: clamp(toLn(x1, x2) / LN10),
    };
  } catch (e) {
    warnings.push(`Case not evaluated: ${(e as Error).message}`);
  }


  // ---------------------------------------------------------------- closed-set attribution
  let closedSet: ClosedSetResult | undefined;
  if (first(c, 'problem') === 'closed-set') {
    progress(0.98, 'Closed-set attribution');
    closedSet = closedSetAttribution();
  }
  function closedSetAttribution(): ClosedSetResult {
    const cand = [...new Set(testDocs.map((d) => d.author))];
    const docsOf = new Map(cand.map((a) => [a, testDocs.map((d, i) => (d.author === a ? i : -1)).filter((i) => i >= 0)]));
    /** Known material of candidate `a`, leaving out test document `skip` (the questioned one). */
    const known = (a: number, skip: number) => {
      const idx = docsOf.get(a)!.filter((i) => i !== skip);
      const use = pooled ? idx : idx.slice(0, 1);
      if (!use.length) return null;
      const row = new Float64Array(p), den = new Float64Array(p);
      for (const i of use) { addTo(row, mTest.rows[i]); addTo(den, mTest.denom[i]); }
      return { row, den, vec: applyTransform(tf, row, den), idx: use };
    };
    /** LambdaG values by questioned document and candidate, computed in one batch (reference models are shared). */
    const lgVal = new Map<string, number>();
    const lgFill = (qs: { doc: Doc; skip: number }[]) => {
      const items: LambdaGItem[] = [], keys: string[] = [];
      for (const { doc, skip } of qs) for (const a of cand) {
        const idx = docsOf.get(a)!.filter((i) => i !== skip), use = pooled ? idx : idx.slice(0, 1);
        if (!use.length) continue;
        const kd = use.map((i) => testDocs[i]);
        items.push({ q: lgIds(doc), known: kd.map(lgIds), knownKey: kd.map((d) => d.id).join(','), qKey: String(doc.id) });
        keys.push(`${doc.id}|${a}`);
      }
      scoreLambdaG(items, lgSetup!, (f) => progress(0.98 + 0.015 * f, 'Closed-set attribution (LambdaG)')).forEach((v, i) => lgVal.set(keys[i], v));
    };
    if (lgOn) lgFill(testDocs.map((doc, i) => ({ doc, skip: i })));
    const lnLRs = (qRow: Float64Array, qDen: Float64Array, qVec: Float64Array, skip: number, qDoc?: Doc) => cand.map((a) => {
      const k = known(a, skip);
      if (!k) return null;
      const f = lgOn ? lgVal.get(`${qDoc!.id}|${a}`)! : useCounts ? countLnLR(qRow, qDen, k.row, k.den).lnLR
        : useMvkd ? mvLnLR(qVec, k.idx.map((i) => vTest[i])) : NaN;
      const sc = useS ? SCORE_FUNCTIONS[sFn!].fn(qVec, k.vec) : NaN;
      const x1 = arch === 'hybrid' ? f : useF ? f : sc;
      return Math.max(-30 * LN10, Math.min(30 * LN10, toLn(x1, arch === 'hybrid' ? sc : undefined)));
    });
    /** Probabilities under equal priors, assuming the author is one of the candidates: proportional to the LRs. */
    const posterior = (ln: (number | null)[]) => {
      const m = Math.max(...ln.map((x) => x ?? -Infinity));
      const w = ln.map((x) => (x === null ? 0 : Math.exp(x - m))), z = w.reduce((a, b) => a + b, 0);
      return w.map((x) => x / z);
    };
    const n = cand.length, confusion = cand.map(() => new Array(n).fill(0));
    let right = 0, loss = 0, done = 0, skipped = 0;
    testDocs.forEach((d, qi) => {
      const ln = lnLRs(mTest.rows[qi], mTest.denom[qi], vTest[qi], qi, d);
      const t = cand.indexOf(d.author);
      if (ln[t] === null) { skipped++; return; }
      const post = posterior(ln), top = post.indexOf(Math.max(...post));
      confusion[t][top]++; done++;
      if (top === t) right++;
      loss += -Math.log2(Math.max(post[t], 1e-300));
    });
    let caseOut: ClosedSetResult['case'];
    if (caseResult) {
      const cs = caseResult;
      const qa = cs.q?.author, qDocIdx = qa ? docsOf.get(authorIds.indexOf(qa))?.[cs.q!.doc - 1] ?? -1 : -1;
      const qRow = Float64Array.from(cs.qCounts), qDen = Float64Array.from(cs.qUnits), qVec = Float64Array.from(cs.qVec ?? []);
      const qDoc = qDocIdx >= 0 ? testDocs[qDocIdx] : caseQ;
      if (lgOn && qDocIdx < 0 && caseQ) lgFill([{ doc: caseQ, skip: -1 }]);
      const ln = lnLRs(qRow, qDen, qVec, qDocIdx, qDoc), post = posterior(ln);
      caseOut = {
        trueAuthor: cs.source === 'test' ? qa : undefined,
        ranked: cand.map((a, i) => ({ author: authorIds[a], name: nameOf(authorIds[a]), log10LR: ln[i] === null ? NaN : ln[i]! / LN10, posterior: post[i] }))
          .filter((x) => Number.isFinite(x.log10LR)).sort((a, b) => b.posterior - a.posterior),
      };
    }
    return {
      candidates: cand.map((a) => authorIds[a]), nQuestioned: done, skipped,
      accuracy: done ? right / done : NaN, logLoss: done ? loss / done : NaN, chanceLogLoss: Math.log2(n),
      confusion, exact: arch === 'feature' && est === 'direct', case: caseOut,
    };
  }

  const pipeline = generatePipeline(c);
  progress(1, 'Done');
  return {
    key: computationKey(c), mode: c.data.mode, configName: c.meta.name, created: new Date().toISOString(), seed: c.data.seed,
    datasetName: simulation ? 'Synthetic corpus' : data!.name,
    split: { train: sp.train.map((a) => authorIds[a]), cal: sp.cal.map((a) => authorIds[a]), test: sp.test.map((a) => authorIds[a]) },
    authors: authorIds,
    authorNames: Object.fromEntries(authorIds.map((id) => [id, nameOf(id)])),
    docsPerSet: { train: trainDocs.length, cal: calDocs.length, test: testDocs.length },
    vocab,
    transform: { kind: tf.kind, idf: tf.idf && Array.from(tf.idf), mean: tf.mean && Array.from(tf.mean), sd: tf.sd && Array.from(tf.sd) },
    population: { mean: popMean, sd: popSd, mu: bg ? Array.from(bg.mu) : undefined, perDoc: relTrain.slice(0, 400).map((r) => Array.from(r)) },
    scoreFn: sFn, higherIsSimilar: sFn ? SCORE_FUNCTIONS[sFn].higherIsSimilar : undefined,
    mvkd: mv ? { features: mvIdx.map((j) => vocab.keys[j]), h: mv.h, nAuthors: mv.nAuthors, nDocs: mv.nDocs, cFallback: mv.cFallback } : undefined,
    dm: dm ? { c: dmC, types: dm.types.map((t) => ({ type: t.type, s: t.s, nDocs: t.nDocs, converged: t.converged })) } : undefined,
    lambdaG: lgSetup ? { n: lgSetup.n, r: lgSetup.r, noise: lgNoise, vocabSize: lgSetup.vocabSize, poolSentences: lgSetup.pool.length, sentencesPerDoc: docs.reduce((a, d) => a + (d.lg?.length ?? 0), 0) / docs.length } : undefined,
    calibration: calib,
    test: { ssLog10: ssC, dsLog10: dsC, ssIn: iTest.ss, dsIn: iTest.ds, ssAuthor: pTest.ss.map((x) => x.a), dsA: pTest.ds.map((x) => x.a), dsB: pTest.ds.map((x) => x.b), leakage },
    summary, bootstrap, case: caseResult, closedSet,
    nodeSignatures: Object.fromEntries(pipeline.nodes.map((n) => [n.id, nodeSignature(c, n)])),
    warnings, timingMs: Date.now() - t0,
  };
}

/**
 * Author-level bootstrap: resample test authors with replacement. A same-author
 * pair is weighted by its author's multiplicity; a different-author pair by the
 * product of its two authors' multiplicities. Percentile 95% intervals.
 */
export function authorBootstrap(ss: number[], ds: number[], pairs: PairSet, reps: number, seed: number, progress: (f: number) => void = () => {}) {
  const authors = [...new Set([...pairs.ss.map((x) => x.a), ...pairs.ds.flatMap((x) => [x.a, x.b])])];
  const rng = createRng(seed), cl: number[] = [], er: number[] = [], mc: number[] = [];
  for (let r = 0; r < reps; r++) {
    if (r % 20 === 0) progress(r / reps);
    const mult = new Map<number, number>();
    for (let i = 0; i < authors.length; i++) { const a = authors[rng.int(authors.length)]; mult.set(a, (mult.get(a) ?? 0) + 1); }
    const wSS = pairs.ss.map((x) => mult.get(x.a) ?? 0), wDS = pairs.ds.map((x) => (mult.get(x.a) ?? 0) * (mult.get(x.b) ?? 0));
    if (!wSS.some((w) => w > 0) || !wDS.some((w) => w > 0)) continue;
    cl.push(cllr(ss, ds, wSS, wDS)); er.push(eer(ss, ds, wSS, wDS)); mc.push(minCllr(ss, ds, wSS, wDS).minCllr);
  }
  const ci = (xs: number[]): [number, number] => { const s = [...xs].sort((a, b) => a - b); return [s[Math.floor(0.025 * (s.length - 1))], s[Math.ceil(0.975 * (s.length - 1))]]; };
  return { reps: cl.length, cllr: ci(cl), eer: ci(er), minCllr: ci(mc) };
}
