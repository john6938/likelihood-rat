/**
 * Pipeline generation: translates a configuration into a dependency-aware
 * computational graph. Generation is conceptual and always possible — even
 * for incomplete configurations or methods that are only described — while
 * execution is allowed only when every component can run (src/rules/engine.ts).
 *
 * Lanes:
 *   train — development: background population, vocabulary, fitted transforms
 *   cal   — calibration: score/LR model fitted on known pairs
 *   test  — validation: LRs for held-out authors and performance metrics
 *   case  — case evaluation: questioned vs known text
 */
import type { Config, DecisionId, ParamValue } from '../config/schema';
import { DECISION_BY_ID } from '../kb/decisions';
import { first } from '../kb/params';
import type { DataType, ImplStatus } from '../kb/types';

export type Lane = 'train' | 'cal' | 'test' | 'case';
export const LANES: { id: Lane; label: string; blurb: string }[] = [
  { id: 'train', label: 'Development', blurb: 'Training authors: background population, vocabulary and fitted transforms.' },
  { id: 'cal', label: 'Calibration', blurb: 'Calibration authors: pairs with known truth train the score-to-LR model.' },
  { id: 'test', label: 'Validation', blurb: 'Test authors, never seen in development or calibration: measure performance.' },
  { id: 'case', label: 'Case evaluation', blurb: 'The questioned and known texts of the case.' },
];

export type NodeKind = 'data' | 'process' | 'fit' | 'output' | 'metric';
export type NodeStatus = ImplStatus | 'missing' | 'conceptual';

export interface PNode {
  id: string;
  lane: Lane;
  col: number;
  /** Row within the lane, for parallel branches (hybrid). */
  sub: number;
  kind: NodeKind;
  label: string;
  sub_label: string;
  decisions: DecisionId[];
  options: string[];
  status: NodeStatus;
  inType?: DataType;
  outType: DataType;
  params: Record<string, ParamValue>;
  description: string;
  pseudocode: string;
  /** Source module shown in the Implementation view. */
  code?: string;
}

export interface PEdge { from: string; to: string; type: DataType; problem?: string; crossLane?: boolean }

export interface Pipeline { nodes: PNode[]; edges: PEdge[]; architecture?: string }

const statusOf = (c: Config, d: DecisionId, opts: string[]): NodeStatus => {
  if (!opts.length) return 'missing';
  const st = opts.map((o) => DECISION_BY_ID[d].options.find((x) => x.id === o)?.status ?? 'described');
  if (st.includes('described')) return 'described';
  if (st.includes('simulated')) return c.data.mode === 'simulation' ? 'simulated' : 'described';
  return 'executable';
};
const name = (d: DecisionId, o?: string) => (o ? DECISION_BY_ID[d].options.find((x) => x.id === o)?.name ?? o : 'not chosen');

export function generatePipeline(c: Config): Pipeline {
  const closedSet = c.decisions.problem.selected.includes('closed-set');
  const nodes: PNode[] = [], edges: PEdge[] = [];
  const a = first(c, 'architecture');
  const feats = c.decisions.features.selected, repr = first(c, 'representation'), est = first(c, 'estimation');
  const model = c.decisions.modelling.selected;
  const fModel = model.find((m) => ['poisson', 'dirichlet-multinomial', 'mvkd', 'lambdag'].includes(m));
  const sFn = model.find((m) => ['cosine', 'euclidean', 'manhattan'].includes(m));
  const useF = a === 'feature' || a === 'hybrid', useS = a === 'score' || a === 'hybrid' || !a;
  const confound = c.decisions.confounding.selected.filter((x) => x !== 'none');
  const simulation = c.data.mode === 'simulation';
  const leak = first(c, 'validation') === 'same-data';

  const add = (n: Omit<PNode, 'params' | 'sub'> & { params?: Record<string, ParamValue>; sub?: number }) => { nodes.push({ params: {}, sub: 0, ...n }); return n.id; };
  const link = (from: string, to: string, type: DataType, crossLane = false) => edges.push({ from, to, type, crossLane });

  const reprOut: DataType = repr === 'counts' ? 'counts' : 'real-vectors';
  const lanes: Lane[] = ['train', 'cal', 'test', 'case'];

  // Column 0: data
  add({ id: 'corpus', lane: 'cal', col: 0, kind: 'data', label: simulation ? 'Synthetic corpus' : c.data.corpus === 'enron' ? 'Enron corpus' : 'Uploaded corpus',
    sub_label: 'Seeded split by author', decisions: ['population', 'validation'], options: [], status: simulation ? 'simulated' : 'executable', outType: 'texts',
    params: { seed: c.data.seed, split: c.data.split.map((v) => `${Math.round(v * 100)}%`).join(' / ') },
    description: 'Authors are shuffled with the recorded seed and divided into training, calibration and test sets. No author is in more than one set.',
    pseudocode: 'authors ← shuffle(authors, seed)\ntrain ← first 70%; cal ← next 20%; test ← last 10%', code: 'engine' });
  for (const lane of lanes) {
    const label = { train: 'Training authors', cal: 'Calibration authors', test: 'Test authors', case: 'Questioned & known texts' }[lane];
    add({ id: `${lane}:data`, lane, col: 1, kind: 'data', label, sub_label: lane === 'case' ? (c.data.case.source === 'custom' ? 'Supplied by user' : 'Drawn from test authors') : `${Math.round(c.data.split[lanes.indexOf(lane)] * 100)}% of authors`,
      decisions: lane === 'case' ? ['problem', 'propositions'] : ['validation'], options: [], status: 'executable', outType: 'texts',
      description: lane === 'case' ? 'The texts whose authorship is in question, and the texts known to be by the candidate author.' : LANES.find((l) => l.id === lane)!.blurb, pseudocode: '' });
    if (lane !== 'case') link('corpus', `${lane}:data`, 'texts');
  }
  // Column 2: confound control
  let prevCol = (lane: Lane) => `${lane}:data`;
  if (confound.length) {
    for (const lane of lanes) {
      add({ id: `${lane}:confound`, lane, col: 2, kind: lane === 'train' && confound.includes('topic-masking') ? 'fit' : 'process', label: confound.map((o) => name('confounding', o)).join(' + '),
        sub_label: 'Confound control', decisions: ['confounding'], options: confound, status: statusOf(c, 'confounding', confound), outType: 'texts',
        params: { ...c.decisions.confounding.params },
        description: confound.includes('topic-masking') ? (lane === 'train' ? 'Finds the most frequent words in training texts, then masks every other word.' : 'Masks every word not on the training list of frequent words.') : 'Cuts every document to the same length.',
        pseudocode: 'for each text:\n  text ← first L words\n  if masking: replace each char of words ∉ keep with *', code: 'text' });
      link(prevCol(lane), `${lane}:confound`, 'texts');
      if (lane !== 'train' && confound.includes('topic-masking')) link('train:confound', `${lane}:confound`, 'texts', true);
    }
    prevCol = (lane) => `${lane}:confound`;
  }
  // Column 3: features
  for (const lane of lanes) {
    add({ id: `${lane}:features`, lane, col: 3, kind: lane === 'train' ? 'fit' : 'process', label: feats.length ? feats.map((o) => name('features', o)).join(' + ') : 'Features not chosen',
      sub_label: lane === 'train' ? 'Extract + choose vocabulary' : 'Feature extraction', decisions: ['features'], options: feats, status: statusOf(c, 'features', feats), inType: 'texts', outType: 'counts',
      params: { ...c.decisions.features.params },
      description: lane === 'train' ? 'Counts features in training texts and keeps the most frequent n-grams (and every function word and punctuation mark seen) as the vocabulary.' : 'Counts the vocabulary features chosen in development.',
      pseudocode: 'for each text:\n  counts ← count every feature of the selected types\nvocab ← top-K n-grams in TRAINING texts ∪ closed classes', code: 'text' });
    link(prevCol(lane), `${lane}:features`, 'texts');
    if (lane !== 'train') link('train:features', `${lane}:features`, 'counts', true);
  }
  // Column 4: representation
  for (const lane of lanes) {
    add({ id: `${lane}:repr`, lane, col: 4, kind: lane === 'train' && (repr === 'tfidf' || repr === 'zscore') ? 'fit' : 'process', label: repr ? name('representation', repr) : 'Representation not chosen',
      sub_label: lane === 'train' && (repr === 'tfidf' || repr === 'zscore') ? 'Fit + transform' : 'Representation', decisions: ['representation'], options: repr ? [repr] : [],
      status: statusOf(c, 'representation', repr ? [repr] : []), inType: 'counts', outType: reprOut,
      description: repr === 'tfidf' ? 'Relative frequencies weighted by idf; idf from training documents.' : repr === 'zscore' ? 'Relative frequencies standardised with training means and standard deviations.' : `Turns counts into ${name('representation', repr).toLowerCase()}.`,
      pseudocode: repr === 'zscore' ? 'm, s ← mean, sd of training relative frequencies\nz ← (x − m) / s' : repr === 'tfidf' ? 'idf ← ln((1+N)/(1+df)) + 1  (training)\nx ← tf · idf' : 'x ← transform(counts)', code: 'represent' });
    link(`${lane}:features`, `${lane}:repr`, 'counts');
    if (lane !== 'train' && (repr === 'tfidf' || repr === 'zscore')) link('train:repr', `${lane}:repr`, reprOut, true);
  }
  // Column 5: model (feature-based branch on sub-row 0, score branch on sub-row 1 when hybrid)
  const subF = 0, subS = a === 'hybrid' ? 1 : 0;
  if (useF && fModel === 'lambdag') {
    // LambdaG reads the texts (after length control) and makes its own tokens with POSNoise.
    const noise = c.decisions.modelling.params['lambdag.noise'] === 'plain' ? 'tagger-free' : 'with the tagger';
    add({ id: 'train:bg', lane: 'train', col: 5, sub: subF, kind: 'fit', label: 'Reference grammar models', sub_label: `LambdaG · POSNoise ${noise}`, decisions: ['modelling', 'population'], options: ['lambdag'],
      status: statusOf(c, 'modelling', ['lambdag']), inType: 'texts', outType: 'counts', params: { ...c.decisions.modelling.params },
      description: 'Puts every training text through POSNoise and splits it into sentences. These sentences are the reference pool: each reference grammar model is an n-gram model fitted to a random sample of them, as many as the known material has.',
      pseudocode: 'pool ← sentences(POSNoise(training texts))\nfor j in 1..r:\n  G_j ← KneserNey_N(sample(pool, |S_known|))', code: 'lambdag' });
    link(prevCol('train'), 'train:bg', 'texts');
    for (const lane of ['cal', 'test', 'case'] as Lane[]) {
      add({ id: `${lane}:fmodel`, lane, col: 5, sub: subF, kind: 'process', label: 'LambdaG (λG)',
        sub_label: lane === 'case' ? 'Case comparison' : 'Pairwise comparisons', decisions: ['modelling', 'architecture'], options: ['lambdag'],
        status: statusOf(c, 'modelling', ['lambdag']), inType: 'texts', outType: 'uncalibrated-llr', params: { ...c.decisions.modelling.params },
        description: 'For each pair (questioned, known): fit a grammar model G_A to the known text, then add up, over every token of the questioned text, ln P(token | G_A) minus the mean of ln P(token | G_j) over the reference models.',
        pseudocode: 'for each pair (Q, K):\n  G_A ← KneserNey_N(sentences(POSNoise(K)))\n  λG ← Σ_tokens of Q [ln P_A − mean_j ln P_j]', code: 'lambdag' });
      link(prevCol(lane), `${lane}:fmodel`, 'texts');
      link('train:bg', `${lane}:fmodel`, 'counts', true);
    }
  } else if (useF) {
    const fm = fModel === 'dirichlet-multinomial' ? {
      bg: 'Population Dirichlet α', bgDesc: 'Estimates each feature type’s mean proportions μ and precision s (how much texts vary) from the training documents.',
      bgPseudo: 'for each feature type:\n  μ ← (pooled counts + 0.5) / total, incl. an “other” bin\n  s ← maximum likelihood (Newton’s method on ln s)\n  α ← s·μ',
      desc: 'For each pair (questioned, known): ln LR = ln DM(q; α + c·k) − ln DM(q; α), summed over feature types.',
      pseudo: 'for each pair (Q, K), each feature type:\n  lnLR += ln DM(q; α + c·k) − ln DM(q; α)', code: 'dm', inT: 'counts' as DataType,
    } : fModel === 'mvkd' ? {
      bg: 'Covariances U, C', bgDesc: 'Picks the p most frequent features and estimates the within-author covariance U, the between-author covariance C, the author means and the kernel bandwidth h from the training documents.',
      bgPseudo: 'features ← p most frequent in training\nU ← pooled within-author covariance\nC ← covariance of author means − U/n̄\nh ← (4 / (m(2p+1)))^(1/(p+4))',
      desc: 'For each pair (questioned, known): the Aitken & Lucy (2004) LR, a two-level model with kernel densities over the training authors’ means.',
      pseudo: 'for each pair (Q, K):\n  num ← mean_i N₂ₚ([ȳK; ȳQ]; [x̄ᵢ; x̄ᵢ], joint covariance)\n  den ← mean_i Nₚ(ȳK; x̄ᵢ, U/nK + h²C) · mean_i Nₚ(ȳQ; x̄ᵢ, U + h²C)\n  lnLR ← ln num − ln den', code: 'mvkd', inT: 'real-vectors' as DataType,
    } : {
      bg: 'Population rates μ', bgDesc: 'Estimates each feature’s rate in the background population from the training documents.',
      bgPseudo: 'μ_j ← (Σ counts_j + 0.5) / (Σ units_j + 1)  over training docs',
      desc: 'For each pair (questioned, known): ln LR = Σ_j [q_j ln(λ_j/μ_j) − n_j(λ_j − μ_j)], with λ from the known text and μ from the population.',
      pseudo: 'for each pair (Q, K):\n  λ ← (k + c·μ)/(m + c)\n  lnLR ← Σ q·ln(λ/μ) − n·(λ − μ)', code: 'poisson', inT: 'counts' as DataType,
    };
    add({ id: 'train:bg', lane: 'train', col: 5, sub: subF, kind: 'fit', label: fm.bg, sub_label: name('modelling', fModel), decisions: ['modelling', 'population'], options: fModel ? [fModel] : [],
      status: statusOf(c, 'modelling', fModel ? [fModel] : []), inType: fm.inT, outType: fm.inT, params: { ...c.decisions.modelling.params },
      description: fm.bgDesc, pseudocode: fm.bgPseudo, code: fm.code });
    // In a hybrid system the probability model reads raw counts; the representation feeds the score branch.
    // MVKD reads the representation's vectors in either architecture.
    const rawCounts = a === 'hybrid' && fModel !== 'mvkd';
    const fSrc = (lane: Lane) => (rawCounts ? `${lane}:features` : `${lane}:repr`);
    const fType: DataType = rawCounts ? 'counts' : reprOut;
    link(fSrc('train'), 'train:bg', fType);
    for (const lane of ['cal', 'test', 'case'] as Lane[]) {
      add({ id: `${lane}:fmodel`, lane, col: 5, sub: subF, kind: 'process', label: fModel ? `${name('modelling', fModel)} LR` : 'Feature-level model not chosen',
        sub_label: lane === 'case' ? 'Case comparison' : 'Pairwise comparisons', decisions: ['modelling', 'architecture'], options: fModel ? [fModel] : [],
        status: statusOf(c, 'modelling', fModel ? [fModel] : []), inType: fm.inT, outType: 'uncalibrated-llr', params: { ...c.decisions.modelling.params },
        description: fm.desc, pseudocode: fm.pseudo, code: fm.code });
      const e = edges.push({ from: fSrc(lane), to: `${lane}:fmodel`, type: fType });
      if ((fModel === 'poisson' || fModel === 'dirichlet-multinomial') && fType !== 'counts') edges[e - 1].problem = `${name('modelling', fModel)} needs counts but receives continuous values.`;
      link('train:bg', `${lane}:fmodel`, fm.inT, true);
    }
  }
  if (useS) {
    for (const lane of ['cal', 'test', 'case'] as Lane[]) {
      add({ id: `${lane}:score`, lane, col: 5, sub: subS, kind: 'process', label: sFn ? name('modelling', sFn) : 'Comparison scoring not chosen',
        sub_label: lane === 'case' ? 'Case score' : 'Pairwise scores', decisions: ['modelling', 'architecture'], options: sFn ? [sFn] : [],
        status: statusOf(c, 'modelling', sFn ? [sFn] : []), inType: 'real-vectors', outType: 'scores',
        description: lane === 'case' ? 'One score for the questioned–known pair.' : 'Scores for every same-author pair and a seeded sample of different-author pairs.',
        pseudocode: 'SA ← all document pairs within an author\nDA ← sample of pairs across authors (seeded)\ns ← score(x_Q, x_K)', code: 'score' });
      link(`${lane}:repr`, `${lane}:score`, reprOut);
    }
  }
  // Column 6: LR estimation
  const estStatus = statusOf(c, 'estimation', est ? [est] : []);
  const fitsModel = est && est !== 'direct';
  const fused = a === 'hybrid';
  if (fitsModel) {
    add({ id: 'cal:fit', lane: 'cal', col: 6, kind: 'fit', label: `Fit ${name('estimation', est).toLowerCase()}`, sub_label: 'Trained on calibration pairs',
      decisions: ['estimation'], options: [est!], status: estStatus, inType: fused ? 'scores' : useF ? 'uncalibrated-llr' : 'scores', outType: 'llr', params: { ...c.decisions.estimation.params },
      description: 'Learns the mapping from score (or uncalibrated ln LR) to ln LR using pairs whose truth is known.', pseudocode: est === 'logistic' || est === 'fusion' ? 'weights ← equal total weight per class\n(a, b) ← argmax weighted log-likelihood' : 'f_SA, f_DA ← densities of SA and DA scores', code: 'calibrate' });
    if (useF) link('cal:fmodel', 'cal:fit', 'uncalibrated-llr');
    if (useS) link('cal:score', 'cal:fit', 'scores');
  }
  for (const lane of ['test', 'case'] as Lane[]) {
    add({ id: `${lane}:lr`, lane, col: 6, kind: 'output', label: lane === 'case' ? (closedSet ? 'Case LR + candidates' : 'Case LR') : 'Validation LRs', sub_label: fitsModel ? `Apply ${name('estimation', est).toLowerCase()}` : est === 'direct' ? 'Model output used directly' : 'Estimation not chosen',
      decisions: ['estimation'], options: est ? [est] : [], status: estStatus, outType: 'llr',
      description: lane === 'case' ? 'The likelihood ratio for the case comparison.' : 'One log LR per test pair, with known truth.', pseudocode: fitsModel ? 'lnLR ← model(score)' : 'lnLR ← model output', code: 'calibrate' });
    if (useF) link(`${lane}:fmodel`, `${lane}:lr`, 'uncalibrated-llr');
    if (useS) {
      const i = edges.push({ from: `${lane}:score`, to: `${lane}:lr`, type: 'scores' });
      if (est === 'direct' && a === 'score') edges[i - 1].problem = 'A score is not a likelihood ratio.';
    }
    if (fitsModel) link('cal:fit', `${lane}:lr`, 'llr', true);
  }
  if (leak) {
    // Leakage: the "validation" pairs are the calibration pairs.
    edges.push({ from: useS ? 'cal:score' : 'cal:fmodel', to: 'test:lr', type: 'scores', crossLane: true, problem: 'Leakage: validation uses the calibration pairs.' });
  }
  // Column 7: outputs
  const perf = c.decisions.performance.selected;
  add({ id: 'test:metrics', lane: 'test', col: 7, kind: 'metric', label: 'Performance', sub_label: (closedSet ? 'Attribution accuracy, log-loss; ' : '') + (perf.length ? perf.map((p) => name('performance', p)).slice(0, 3).join(', ') + (perf.length > 3 ? '…' : '') : 'Metrics not chosen'),
    decisions: ['performance', 'validation'], options: perf, status: statusOf(c, 'performance', perf), inType: 'llr', outType: 'metrics',
    params: { ...c.decisions.performance.params },
    description: 'Cllr, Cllr_min, EER and plots, from test LRs and their ground truth.', pseudocode: 'Cllr ← ½[mean log₂(1+1/LR_SA) + mean log₂(1+LR_DA)]\nCllr_min ← Cllr after PAV', code: 'metrics' });
  link('test:lr', 'test:metrics', 'llr');
  const rep = c.decisions.reporting.selected;
  add({ id: 'case:report', lane: 'case', col: 7, kind: 'metric', label: 'Evidential report', sub_label: rep.length ? rep.map((p) => name('reporting', p)).join(', ') : 'Reporting not chosen',
    decisions: ['reporting', 'propositions', 'population'], options: rep, status: statusOf(c, 'reporting', rep), inType: 'llr', outType: 'report',
    description: 'States the LR with the propositions, population, validation results and limitations.', pseudocode: 'report LR, log10 LR, (verbal band), propositions, population, Cllr' });
  link('case:lr', 'case:report', 'llr');
  link('test:metrics', 'case:report', 'metrics', true);

  return { nodes, edges, architecture: a };
}

/** Nodes that realise a decision (used to synchronise selection across views). */
export const nodesForDecision = (p: Pipeline, d: DecisionId) => p.nodes.filter((n) => n.decisions.includes(d));

/** A signature of everything a node's output depends on; when it changes, the node's results are stale. */
export function nodeSignature(c: Config, n: PNode): string {
  const ds = new Set<DecisionId>(n.decisions);
  // Upstream decisions also affect a node: anything left of it in the pipeline.
  const order: DecisionId[] = ['confounding', 'features', 'representation', 'modelling', 'estimation'];
  const colDecision: Record<number, DecisionId | undefined> = { 2: 'confounding', 3: 'features', 4: 'representation', 5: 'modelling', 6: 'estimation' };
  for (const d of order) { const col = Number(Object.entries(colDecision).find(([, v]) => v === d)?.[0]); if (col <= n.col) ds.add(d); }
  if (n.col >= 5) ds.add('architecture');
  const { case: caseSpec, ...data } = c.data;
  return JSON.stringify({ d: [...ds].sort().map((d) => [d, c.decisions[d].selected, c.decisions[d].params]), data, caseSpec: n.lane === 'case' ? caseSpec : undefined });
}

/** Ids of nodes whose signature differs between two configurations (what must be recomputed). */
export function staleNodes(prev: Config, next: Config): Set<string> {
  const p = generatePipeline(next), out = new Set<string>();
  for (const n of p.nodes) if (nodeSignature(prev, n) !== nodeSignature(next, n)) out.add(n.id);
  return out;
}

