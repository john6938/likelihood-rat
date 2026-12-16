/**
 * Tokens, sentences and POSNoise for grammar models (LambdaG) and part-of-speech
 * features.
 *
 * POSNoise (Halvani & Graner 2021, as used by Nini et al. 2024) keeps grammatical
 * words and punctuation and replaces every other word with a placeholder for its
 * part of speech, so that a language model sees grammar rather than topic. Two
 * versions are offered:
 *
 *   tagged      (with the winkNLP tagger): closed-class words (Universal POS tags
 *               ADP, AUX, CCONJ, DET, PART, PRON, SCONJ), punctuation and the words
 *               of Likelihood-rat's function-word list are kept; every other word
 *               becomes its tag (NOUN, VERB, ADJ, ADV, PROPN, NUM, …).
 *   tagger-free (no tagger): the function-word list and punctuation are kept;
 *               every other word becomes "*". Nini et al. (2024, Table 4) report
 *               that a single placeholder changes results little.
 *
 * Kept words keep their case, as in the paper's examples. Sentences end after
 * sentence-final punctuation (. ! ? …) or at a blank line. A single line break is
 * not a boundary, because email text is often wrapped mid-sentence.
 */
import { FUNCTION_WORDS } from './text';

/** A token of the original text: its characters, offsets and Universal POS tag ('' when untagged). */
export interface TaggedToken { text: string; start: number; end: number; tag: string }
/** Splits a text into tokens (no whitespace tokens), with offsets in the text. */
export type Tagger = (text: string) => TaggedToken[];

/** Universal POS tags of closed-class words, kept by tagged POSNoise. */
export const KEPT_TAGS: ReadonlySet<string> = new Set(['ADP', 'AUX', 'CCONJ', 'DET', 'PART', 'PRON', 'SCONJ', 'PUNCT']);
export const MASK = '*';
const FW = new Set(FUNCTION_WORDS);
const WORDISH = /^[\p{L}\p{N}]/u;
const FINAL = /^[.!?…]+$/;

/** Tokenizer used without a tagger: runs of letters and digits (with internal apostrophes), and every other non-space character alone. */
export function plainTokens(text: string): TaggedToken[] {
  const out: TaggedToken[] = [];
  for (const m of text.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*|\S/gu)) out.push({ text: m[0], start: m.index!, end: m.index! + m[0].length, tag: '' });
  return out;
}

/** The POSNoise form of one token. */
export function noiseOf(t: TaggedToken, tagged: boolean): string {
  const lower = t.text.toLowerCase().replace(/’/g, "'");
  if (!WORDISH.test(t.text)) return t.text;                   // punctuation and symbols
  if (FW.has(lower)) return t.text;
  if (tagged) return KEPT_TAGS.has(t.tag) ? t.text : t.tag || MASK;
  return MASK;
}

/** One sentence: the POSNoise tokens, and the original tokens they come from. */
export interface NoiseSentence { noise: string[]; tokens: TaggedToken[] }

/** POSNoise text, split into sentences. `tokens` come from a tagger, or from `plainTokens` (tagger-free). */
export function posNoise(text: string, tokens: TaggedToken[], tagged: boolean): NoiseSentence[] {
  const out: NoiseSentence[] = [];
  let cur: NoiseSentence = { noise: [], tokens: [] };
  const close = () => { if (cur.tokens.length) out.push(cur); cur = { noise: [], tokens: [] }; };
  tokens.forEach((t, i) => {
    if (i > 0 && /\n[^\S\n]*\n/.test(text.slice(tokens[i - 1].end, t.start))) close();
    cur.tokens.push(t);
    cur.noise.push(noiseOf(t, tagged));
    if (FINAL.test(t.text) && !(tokens[i + 1] && FINAL.test(tokens[i + 1].text))) close();
  });
  close();
  return out;
}

/** Map POSNoise sentences to token ids, using a vocabulary (unknown tokens become id 0, <UNK>). */
export function toIds(sentences: NoiseSentence[], vocab: ReadonlyMap<string, number>): Int32Array[] {
  return sentences.map((s) => Int32Array.from(s.noise, (w) => vocab.get(w) ?? 0));
}

/** A vocabulary of every POSNoise token in the given sentences: ids from 1 (0 is <UNK>), in order of first appearance. */
export function noiseVocabulary(sentences: Iterable<NoiseSentence>): Map<string, number> {
  const v = new Map<string, number>();
  for (const s of sentences) for (const w of s.noise) if (!v.has(w)) v.set(w, v.size + 1);
  return v;
}

/**
 * Offsets of tokens returned by a tagger that gives token strings only: each is
 * searched for in order from the end of the previous one. A token not found
 * verbatim (if the tagger normalised it) gets an empty range at the current position.
 */
export function locate(text: string, values: string[], tags: string[]): TaggedToken[] {
  let pos = 0;
  const out: TaggedToken[] = [];
  values.forEach((v, i) => {
    const at = text.indexOf(v, pos);
    if (at >= 0 && at - pos < 200) { out.push({ text: v, start: at, end: at + v.length, tag: tags[i] }); pos = at + v.length; }
    else out.push({ text: v, start: pos, end: pos, tag: tags[i] });
  });
  return out;
}
