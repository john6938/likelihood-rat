/**
 * Linguistic feature extraction. Every feature key has the form
 * `<type>:<value>`, e.g. `c3:the` (character 3-gram), `w2:of the`
 * (word bigram), `fw:of` (function word), `p:,` (punctuation mark),
 * `pos2:DET NOUN` (part-of-speech bigram, Universal POS tags from the tagger).
 * Extraction keeps character offsets so that features can be traced back
 * to the text (Linguistic view).
 */

export type FeatureType = 'char' | 'word' | 'fw' | 'punct' | 'pos' | 'sim';

/** A tagged token (see posnoise.ts): its characters, offsets and Universal POS tag. */
export interface PosToken { text: string; start: number; end: number; tag: string }

export interface FeatureSpec {
  char?: { n: number };
  word?: { n: number };
  fw?: boolean;
  punct?: boolean;
  /** Part-of-speech n-grams: needs the tagger's tokens. */
  pos?: { n: number };
  lowercase: boolean;
}

/** Counts per feature key, and the number of units of each type in the document (the denominator for relative frequencies). */
export interface FeatureCounts {
  counts: Map<string, number>;
  totals: Record<string, number>;
}

/**
 * A closed list of 152 English function words (articles, determiners, pronouns,
 * prepositions, conjunctions, auxiliaries and modal verbs, and common
 * adverbial particles). Compiled for Likelihood-rat; it is not taken from a published list.
 */
export const FUNCTION_WORDS: readonly string[] = [
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'although', 'am', 'among', 'an', 'and', 'any', 'are', 'as', 'at',
  'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by', 'can', 'could', 'did', 'do', 'does',
  'doing', 'down', 'during', 'each', 'either', 'enough', 'every', 'few', 'for', 'from', 'further', 'had', 'has', 'have',
  'having', 'he', 'her', 'here', 'hers', 'herself', 'him', 'himself', 'his', 'how', 'however', 'i', 'if', 'in', 'into', 'is',
  'it', 'its', 'itself', 'just', 'least', 'less', 'like', 'many', 'may', 'me', 'might', 'more', 'most', 'much', 'must', 'my',
  'myself', 'neither', 'no', 'nor', 'not', 'now', 'of', 'off', 'on', 'once', 'only', 'or', 'other', 'ought', 'our', 'ours',
  'ourselves', 'out', 'over', 'own', 'same', 'shall', 'she', 'should', 'since', 'so', 'some', 'such', 'than', 'that', 'the',
  'their', 'theirs', 'them', 'themselves', 'then', 'there', 'these', 'they', 'this', 'those', 'though', 'through', 'thus',
  'to', 'too', 'toward', 'under', 'unless', 'until', 'up', 'upon', 'us', 'very', 'was', 'we', 'were', 'what', 'when',
  'where', 'whether', 'which', 'while', 'who', 'whom', 'whose', 'why', 'will', 'with', 'within', 'without', 'would', 'yet',
  'you', 'your',
];
const FW_SET = new Set(FUNCTION_WORDS);

/** Punctuation marks counted by the punctuation feature set. */
export const PUNCTUATION = ['.', ',', ';', ':', '!', '?', "'", '"', '(', ')', '-', '–', '—', '…', '/', '&', '*', '[', ']', '’', '“', '”'];
const PUNCT_SET = new Set(PUNCTUATION);

const WORD_RE = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu;

export interface Token { text: string; start: number; end: number }

export function tokenize(text: string, lowercase = true): Token[] {
  const out: Token[] = [];
  for (const m of text.matchAll(WORD_RE)) {
    const t = lowercase ? m[0].toLowerCase() : m[0];
    out.push({ text: t.replace(/’/g, "'"), start: m.index!, end: m.index! + m[0].length });
  }
  return out;
}

/** Character n-grams over the text with every whitespace character mapped to a space (offsets are preserved). */
export function charNgramSource(text: string, lowercase: boolean): string {
  const t = lowercase ? text.toLowerCase() : text;
  return t.replace(/\s/g, ' ');
}

function add(m: Map<string, number>, k: string, by = 1) { m.set(k, (m.get(k) ?? 0) + by); }

export function extractFeatures(text: string, spec: FeatureSpec, tags?: PosToken[]): FeatureCounts {
  const counts = new Map<string, number>();
  const totals: Record<string, number> = {};
  if (spec.char) {
    const n = spec.char.n, s = charNgramSource(text, spec.lowercase);
    let total = 0;
    for (let i = 0; i + n <= s.length; i++) {
      const g = s.slice(i, i + n);
      if (g.trim() === '' ) continue;  // skip all-space grams (runs of line breaks)
      add(counts, `c${n}:${g}`); total++;
    }
    totals[`c${n}`] = total;
  }
  const tokens = spec.word || spec.fw ? tokenize(text, spec.lowercase) : [];
  if (spec.word) {
    const n = spec.word.n;
    let total = 0;
    for (let i = 0; i + n <= tokens.length; i++) {
      add(counts, `w${n}:${tokens.slice(i, i + n).map((t) => t.text).join(' ')}`); total++;
    }
    totals[`w${n}`] = total;
  }
  if (spec.fw) {
    // Denominator = all word tokens, so a function word's relative frequency is its share of running words.
    for (const t of tokens) if (FW_SET.has(t.text.toLowerCase())) add(counts, `fw:${t.text.toLowerCase()}`);
    totals.fw = tokens.length;
  }
  if (spec.punct) {
    let chars = 0;
    for (const ch of text) {
      if (/\s/.test(ch)) continue;
      chars++;
      if (PUNCT_SET.has(ch)) add(counts, `p:${ch}`);
    }
    totals.p = chars;  // per non-space character
  }
  if (spec.pos) {
    if (!tags) throw new Error('Part-of-speech n-grams need the tagger.');
    const n = spec.pos.n;
    let total = 0;
    for (let i = 0; i + n <= tags.length; i++) { add(counts, `pos${n}:${tags.slice(i, i + n).map((t) => t.tag).join(' ')}`); total++; }
    totals[`pos${n}`] = total;
  }
  return { counts, totals };
}

/** The type prefix of a feature key: 'c3', 'w1', 'fw', 'p', 'pos2' or 'sim'. */
export const keyType = (key: string) => key.slice(0, key.indexOf(':'));
export const keyValue = (key: string) => key.slice(key.indexOf(':') + 1);

/** Character offsets [start, end) of every occurrence of a feature in the text, for highlighting. */
export function occurrences(text: string, key: string, lowercase = true, tags?: PosToken[]): [number, number][] {
  const type = keyType(key), value = keyValue(key), out: [number, number][] = [];
  if (type.startsWith('pos')) {
    const n = Number(type.slice(3)), parts = value.split(' ');
    if (!tags) return out;
    for (let i = 0; i + n <= tags.length; i++) {
      let ok = true;
      for (let j = 0; j < n; j++) if (tags[i + j].tag !== parts[j]) { ok = false; break; }
      if (ok) out.push([tags[i].start, tags[i + n - 1].end]);
    }
  } else if (type.startsWith('c')) {
    const s = charNgramSource(text, lowercase);
    for (let i = s.indexOf(value); i >= 0; i = s.indexOf(value, i + 1)) out.push([i, i + value.length]);
  } else if (type.startsWith('w') || type === 'fw') {
    const n = type === 'fw' ? 1 : Number(type.slice(1));
    const toks = tokenize(text, lowercase), parts = value.split(' ');
    for (let i = 0; i + n <= toks.length; i++) {
      let ok = true;
      for (let j = 0; j < n; j++) if (toks[i + j].text.toLowerCase() !== parts[j]) { ok = false; break; }
      if (ok) out.push([toks[i].start, toks[i + n - 1].end]);
    }
  } else if (type === 'p') {
    for (let i = text.indexOf(value); i >= 0; i = text.indexOf(value, i + 1)) out.push([i, i + value.length]);
  }
  return out;
}

/**
 * Text distortion (Stamatatos 2017, "DV-MA" variant): every word that is not
 * among the `keep` most frequent words is masked character by character with '*'.
 * Retains function-word structure, punctuation and word length while hiding topic words.
 */
export function distortText(text: string, keep: ReadonlySet<string>): string {
  return text.replace(WORD_RE, (w) => (keep.has(w.toLowerCase().replace(/’/g, "'")) ? w : '*'.repeat(w.length)));
}

/** The k most frequent word types in a set of texts (ties broken alphabetically, so the result is deterministic). */
export function topWords(texts: string[], k: number): string[] {
  const c = new Map<string, number>();
  for (const t of texts) for (const tok of tokenize(t, true)) add(c, tok.text);
  return [...c.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, k).map(([w]) => w);
}

/** Keep the first n whitespace-delimited words of a text (text-length control). */
export function truncateWords(text: string, n: number): string {
  const m = text.match(new RegExp(`^(?:\\s*\\S+){0,${Math.max(0, Math.floor(n))}}`));
  return m ? m[0].trim() : '';
}
