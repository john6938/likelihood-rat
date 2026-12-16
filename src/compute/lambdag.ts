/**
 * LambdaG (Nini et al. 2024, arXiv 2403.08462 v2): the ratio of the likelihoods
 * of a questioned text under a grammar model of the known author and under
 * grammar models of a reference population.
 *
 * Grammar models are n-gram language models with interpolated Kneser-Ney
 * smoothing and a constant discount D = 0.75 (Eqs. 15–19 of the paper). Each
 * sentence is padded with N <BOS> tokens on the left and one <EOS> on the right;
 * <EOS> is predicted (it is a token of 𝒯* = 𝒯 ∪ {<EOS>}), <BOS> never is. The
 * lowest order is interpolated with the uniform distribution over 𝒯*.
 *
 *   λG(t_k) = (1/r) Σ_j ln[ P(t_k | t_{k−N+1..k−1}; G_A) / P(t_k | …; G_j) ]   (Eq. 2)
 *   λG(text) = Σ_sentences Σ_tokens λG(t_k)                                    (Eqs. 3–4)
 *
 * Natural logarithms throughout (the paper does not state a base; the result is
 * calibrated afterwards, so the base only rescales it). The <EOS> term of each
 * sentence is included, as in the sentence probability of Eq. 14.
 */

/** Token ids: 0 is <UNK>; the vocabulary's tokens are 1 … V−1. <BOS> and <EOS> get the two ids after. */
export const UNK = 0;
export const KN_DISCOUNT = 0.75;

interface Node {
  /** Child contexts, keyed by the next-older token (a reversed-context trie: a child's context drops nothing and adds one older token). */
  ch: Map<number, Node>;
  /** c_KN(g t) for each next token t: raw counts at the highest order, continuation counts N1+(• g t) below it. */
  c: Map<number, number>;
  /** Raw counts of (g t), used while building to detect a new left extension. */
  raw: Map<number, number>;
  total: number;
  types: number;
}

const node = (): Node => ({ ch: new Map(), c: new Map(), raw: new Map(), total: 0, types: 0 });

/**
 * A fitted model, compiled into flat arrays for fast look-up. Context nodes are
 * numbered (0 = the empty context). One open-addressing hash table maps
 * (node, token) to the child context (node extended by one older token) and to
 * c_KN(context, token).
 */
export interface NgramModel {
  n: number;
  /** |𝒯*| = |𝒯| + 1: vocabulary including <UNK>, plus <EOS>. */
  outcomes: number;
  bos: number;
  eos: number;
  /** Per node: Σ_t c_KN(g t), and the number of t with c_KN(g t) > 0. */
  total: Float64Array;
  types: Float64Array;
  /** Hash table: key = node · stride + token; child node (−1 if none) and c_KN (0 if none). */
  keys: Float64Array;
  child: Int32Array;
  count: Int32Array;
  mask: number;
  stride: number;
}

/**
 * Fit an order-`n` interpolated Kneser-Ney model to sentences of token ids.
 * `vocabSize` is |𝒯| (including <UNK>); ids must be below it.
 */
export function fitNgram(sentences: ArrayLike<number>[], n: number, vocabSize: number): NgramModel {
  const bos = vocabSize, eos = vocabSize + 1, root = node();
  const path: Node[] = new Array(n), prev: number[] = new Array(n);
  for (const s of sentences) {
    const seq = padded(s, n, bos, eos);
    for (let k = n; k < seq.length; k++) {
      const t = seq[k];
      let nd = root;
      path[0] = root;
      for (let d = 1; d < n; d++) {
        const w = seq[k - d];
        let next = nd.ch.get(w);
        if (!next) nd.ch.set(w, (next = node()));
        path[d] = nd = next;
      }
      for (let d = 0; d < n; d++) {
        const raw = path[d].raw, was = raw.get(t) ?? 0;
        raw.set(t, was + 1);
        prev[d] = was;
      }
      // Highest order: raw counts. Lower orders: one more distinct left extension when the
      // (d+1)-token context + t is seen for the first time.
      inc(path[n - 1].c, t);
      for (let d = 0; d < n - 1; d++) if (prev[d + 1] === 0) inc(path[d].c, t);
    }
  }
  return compile(root, n, vocabSize);
}

function inc(m: Map<number, number>, k: number) { m.set(k, (m.get(k) ?? 0) + 1); }

const hash = (key: number, mask: number) => Math.imul(key | 0, 0x9e3779b1) >>> 0 & mask;

function compile(root: Node, n: number, vocabSize: number): NgramModel {
  const nodes: Node[] = [root];
  let entries = 0;
  for (let i = 0; i < nodes.length; i++) {
    const nd = nodes[i];
    for (const ch of nd.ch.values()) nodes.push(ch);
    entries += nd.ch.size + nd.c.size;
  }
  const id = new Map(nodes.map((nd, i) => [nd, i]));
  const stride = vocabSize + 2;
  let size = 16;
  while (size < entries * 2) size *= 2;
  const keys = new Float64Array(size).fill(-1), child = new Int32Array(size).fill(-1), count = new Int32Array(size);
  const total = new Float64Array(nodes.length), types = new Float64Array(nodes.length), mask = size - 1;
  const slot = (key: number) => {
    let h = hash(key, mask);
    while (keys[h] !== -1 && keys[h] !== key) h = (h + 1) & mask;
    keys[h] = key;
    return h;
  };
  nodes.forEach((nd, i) => {
    let t = 0;
    for (const [w, v] of nd.c) { count[slot(i * stride + w)] = v; t += v; }
    for (const [w, ch] of nd.ch) child[slot(i * stride + w)] = id.get(ch)!;
    total[i] = t; types[i] = nd.c.size;
  });
  return { n, outcomes: vocabSize + 1, bos: vocabSize, eos: vocabSize + 1, total, types, keys, child, count, mask, stride };
}

/** The table slot of (node, token), or −1. */
function find(m: NgramModel, node: number, token: number): number {
  const key = node * m.stride + token, keys = m.keys, mask = m.mask;
  let h = hash(key, mask);
  for (;;) {
    const k = keys[h];
    if (k === key) return h;
    if (k === -1) return -1;
    h = (h + 1) & mask;
  }
}

/** A sentence with n <BOS> tokens before it and <EOS> after it. */
export function padded(s: ArrayLike<number>, n: number, bos: number, eos: number): Int32Array {
  const seq = new Int32Array(n + s.length + 1);
  seq.fill(bos, 0, n);
  for (let i = 0; i < s.length; i++) seq[n + i] = s[i];
  seq[seq.length - 1] = eos;
  return seq;
}

/** ln P(seq[k] | the preceding n−1 tokens) under the model (Eqs. 15–18, constant discount). */
export function lnProb(m: NgramModel, seq: ArrayLike<number>, k: number): number {
  const t = seq[k], D = KN_DISCOUNT;
  let p = 1 / m.outcomes, nd = 0, d = 0;
  for (;;) {
    const tot = m.total[nd];
    if (tot > 0) {
      const at = find(m, nd, t);
      p = Math.max((at < 0 ? 0 : m.count[at]) - D, 0) / tot + (D * m.types[nd] / tot) * p;
    }
    if (d === m.n - 1) break;
    const at = find(m, nd, seq[k - d - 1]);
    if (at < 0 || m.child[at] < 0) break;
    nd = m.child[at];
    d++;
  }
  return Math.log(p);
}

/** ln P of every predicted token of one sentence (its tokens, then <EOS>). */
export function sentenceLnProbs(m: NgramModel, s: ArrayLike<number>): Float64Array {
  const seq = padded(s, m.n, m.bos, m.eos), out = new Float64Array(s.length + 1);
  for (let k = m.n; k < seq.length; k++) out[k - m.n] = lnProb(m, seq, k);
  return out;
}

/** Σ over sentences and tokens of ln P (the log-likelihood of a text). */
export function textLnProb(m: NgramModel, sentences: ArrayLike<number>[]): number {
  let s = 0;
  for (const sent of sentences) for (const v of sentenceLnProbs(m, sent)) s += v;
  return s;
}

/**
 * λG of a questioned text: Σ_tokens [ln P_A − (1/r) Σ_j ln P_j]. Because the mean of
 * the log ratios equals ln P_A minus the mean of ln P_j, the reference part can be
 * computed once per questioned text and reference set (see `referenceLnProb`).
 */
export function lambdaG(q: ArrayLike<number>[], author: NgramModel, refs: NgramModel[]): number {
  return textLnProb(author, q) - referenceLnProb(q, refs);
}

/** (1/r) Σ_j ln P(q; G_j): the reference part of λG. */
export function referenceLnProb(q: ArrayLike<number>[], refs: NgramModel[]): number {
  let s = 0;
  for (const g of refs) s += textLnProb(g, q);
  return s / refs.length;
}

/** λG token by token, for explanation: one array per sentence, the last entry of each being <EOS>. */
export function lambdaGTerms(q: ArrayLike<number>[], author: NgramModel, refs: NgramModel[]): Float64Array[] {
  return q.map((s) => {
    const a = sentenceLnProbs(author, s), out = Float64Array.from(a);
    for (const g of refs) {
      const b = sentenceLnProbs(g, s);
      for (let i = 0; i < out.length; i++) out[i] -= b[i] / refs.length;
    }
    return out;
  });
}

/**
 * A reference sample: `size` sentences drawn uniformly without replacement from the
 * pool (with replacement if the pool is smaller). `int(n)` returns a uniform integer below n.
 */
export function sampleSentences<T>(pool: T[], size: number, int: (n: number) => number): T[] {
  if (size >= pool.length) return Array.from({ length: size }, () => pool[int(pool.length)]);
  const idx = Array.from({ length: pool.length }, (_, i) => i), out: T[] = [];
  for (let i = 0; i < size; i++) {
    const j = i + int(pool.length - i);
    [idx[i], idx[j]] = [idx[j], idx[i]];
    out.push(pool[idx[i]]);
  }
  return out;
}

// ------------------------------------------------------------------ scoring many comparisons

/**
 * Reference samples are matched to the size of the known material in sentences,
 * as in the paper, but to the nearest step of a geometric grid (ratio 1.25, so
 * within about ±11%), so that one set of reference models serves many comparisons.
 */
export const SIZE_RATIO = 1.25;
export const sizeBucket = (sentences: number) => Math.round(Math.log(Math.max(1, sentences)) / Math.log(SIZE_RATIO));
export const bucketSize = (b: number) => Math.max(1, Math.round(SIZE_RATIO ** b));

export interface LambdaGSetup {
  /** Order N of the n-gram models. */
  n: number;
  /** Number of reference models r. */
  r: number;
  /** |𝒯| (vocabulary including <UNK>). */
  vocabSize: number;
  /** Reference pool: sentences (token ids) of the training texts. */
  pool: Int32Array[];
  seed: number;
  /** A seeded uniform integer generator: rng(seed).int(n). */
  rng: (seed: number) => { int(n: number): number };
}

/** One comparison: the questioned text and the known material, both as sentences of token ids. */
export interface LambdaGItem {
  q: Int32Array[];
  known: Int32Array[][];
  /** Identifies the known material: items with the same key share the author model. */
  knownKey: string;
  /** Identifies the questioned text: items with the same key share its reference part. */
  qKey: string;
}

/** The r reference models for one size step; the same (seed, step, j) always gives the same sample. */
export function referenceModels(setup: LambdaGSetup, b: number, each?: (g: NgramModel, j: number) => void): NgramModel[] {
  const out: NgramModel[] = [];
  for (let j = 0; j < setup.r; j++) {
    const rng = setup.rng((setup.seed + 7919 * b + 104729 * j) >>> 0);
    const g = fitNgram(sampleSentences(setup.pool, bucketSize(b), (n) => rng.int(n)), setup.n, setup.vocabSize);
    if (each) each(g, j); else out.push(g);
  }
  return out;
}

/**
 * λG for many comparisons. Reference models are built one at a time and discarded
 * (each questioned text's reference part is accumulated), and each author model
 * is built once for all comparisons that share its known material.
 */
export function scoreLambdaG(items: LambdaGItem[], setup: LambdaGSetup, progress: (f: number) => void = () => {}): number[] {
  const flat = (k: Int32Array[][]) => k.flat();
  const sizeOf = items.map((it) => sizeBucket(it.known.reduce((s, d) => s + d.length, 0)));
  // Reference part, per size step and questioned text.
  const need = new Map<number, Map<string, Int32Array[]>>();
  items.forEach((it, i) => {
    let m = need.get(sizeOf[i]);
    if (!m) need.set(sizeOf[i], (m = new Map()));
    m.set(it.qKey, it.q);
  });
  const ref = new Map<string, number>();
  const groups = new Map<string, number[]>();
  items.forEach((it, i) => { const g = groups.get(it.knownKey); if (g) g.push(i); else groups.set(it.knownKey, [i]); });
  const work = [...need.values()].reduce((s, m) => s + m.size, 0) * setup.r + items.length;
  let done = 0;
  for (const [b, qs] of need) {
    referenceModels(setup, b, (g) => {
      for (const [key, q] of qs) ref.set(`${b}|${key}`, (ref.get(`${b}|${key}`) ?? 0) + textLnProb(g, q) / setup.r);
      done += qs.size;
      progress(done / work);
    });
  }
  const out = new Array<number>(items.length);
  for (const idx of groups.values()) {
    const a = fitNgram(flat(items[idx[0]].known), setup.n, setup.vocabSize);
    for (const i of idx) out[i] = textLnProb(a, items[i].q) - ref.get(`${sizeOf[i]}|${items[i].qKey}`)!;
    done += idx.length;
    progress(done / work);
  }
  return out;
}

/** λG of one comparison, with its value per token (for explanation). */
export function explainLambdaG(q: Int32Array[], known: Int32Array[][], setup: LambdaGSetup): { lambdaG: number; terms: Float64Array[]; refSize: number } {
  const b = sizeBucket(known.reduce((s, d) => s + d.length, 0));
  const terms = lambdaGTerms(q, fitNgram(known.flat(), setup.n, setup.vocabSize), referenceModels(setup, b));
  return { lambdaG: terms.reduce((s, t) => s + t.reduce((a, v) => a + v, 0), 0), terms, refSize: bucketSize(b) };
}
