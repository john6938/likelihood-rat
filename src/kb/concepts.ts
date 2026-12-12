/**
 * Cross-cutting forensic and statistical concepts used by several views:
 * verbal scale, its criticism, and a glossary for tooltips.
 */

/** ENFSI (2015) verbal equivalents. `from` = lower bound of log10 LR (for support of Hp; mirrored for Hd). */
export const ENFSI_BANDS: { from: number; to: number; words: string }[] = [
  { from: 0, to: Math.log10(2), words: 'no support for either proposition' },
  { from: Math.log10(2), to: 1, words: 'weak support' },
  { from: 1, to: 2, words: 'moderate support' },
  { from: 2, to: 3, words: 'moderately strong support' },
  { from: 3, to: 4, words: 'strong support' },
  { from: 4, to: 6, words: 'very strong support' },
  { from: 6, to: Infinity, words: 'extremely strong support' },
];

/** The ENFSI-style verbal expression for a log10 LR, stated relative to the propositions. */
export function verbal(log10: number): { band: string; sentence: string } {
  const a = Math.abs(log10);
  const b = ENFSI_BANDS.find((x) => a >= x.from && a < x.to) ?? ENFSI_BANDS[ENFSI_BANDS.length - 1];
  if (b.from === 0) return { band: b.words, sentence: 'The findings provide no support for either proposition.' };
  return { band: b.words, sentence: `The findings provide ${b.words} for ${log10 > 0 ? 'Hp (same author)' : 'Hd (different author)'} rather than ${log10 > 0 ? 'Hd' : 'Hp'}.` };
}

/**
 * Morrison's criticism of verbal expressions — DRAFT summary written for
 * Likelihood-rat from his published position; to be checked with Geoffrey Morrison
 * before use. Kept here so that the wording can be revised in one place.
 */
export const VERBAL_CRITICISM = {
  status: 'Draft summary of Geoffrey Morrison’s position — to be checked with him.',
  points: [
    'Bands discard information: an LR of 11 and one of 99 receive the same words, while 99 and 101 receive different words.',
    'The band boundaries (powers of ten) are conventions; nothing about the case or the reader makes them meaningful thresholds.',
    'Readers interpret verbal expressions inconsistently, and weak support for one proposition can be read as support for the other (the "weak evidence effect", Martire et al. 2013).',
    'Words can lend authority to numbers that come from systems never validated under case-like conditions. What matters is that the LR comes from a validated system and that its performance is reported.',
    'If words are used at all, they should accompany the number, not replace it.',
  ],
  refs: ['morrison-verbal', 'morrison2016', 'martire2013'],
  counterpoint: 'Proponents argue that verbal scales help courts understand findings, provided their limitations are explained (Marquis et al. 2016; ENFSI 2015).',
  counterRefs: ['marquis2016', 'enfsi2015'],
};

/** Tooltips for the proposition symbols, used wherever Hp and Hd appear. */
export const HP_TIP = 'Hp: the same-author proposition (conventionally the prosecution’s). Some authors write the same pair as Hs and Hd (same source, different source) or H1 and H2.';
export const HD_TIP = 'Hd: the different-author proposition (conventionally the defence’s). Some authors write the same pair as Hs and Hd (same source, different source) or H1 and H2.';

export const GLOSSARY: Record<string, string> = {
  LR: 'Likelihood ratio: how many times more probable the evidence is if Hp is true than if Hd is true.',
  'log10 LR': 'The LR on a log scale: 0 means LR = 1 (no support either way), +2 means LR = 100, −2 means LR = 1/100.',
  Hp: 'Same-author proposition (conventionally the prosecution’s): the author of the known texts wrote the questioned text.',
  Hd: 'Different-author proposition (conventionally the defence’s): someone else from the relevant population wrote the questioned text.',
  'Hs, H1 / H2': 'Some authors write the same pair as Hs and Hd (same source, different source) or H1 and H2. They mean the same as Hp and Hd.',
  SA: 'Same-author comparison: both texts written by one person.',
  DA: 'Different-author comparison: the texts written by two different people.',
  similarity: 'How alike the questioned and known texts are.',
  typicality: 'How common that degree of likeness is among other authors in the relevant population.',
  calibration: 'Whether the LR values mean what they say: in a calibrated system, LRs of about 100 occur about 100 times more often for same-author than different-author pairs.',
  discrimination: 'How well the system separates same-author from different-author pairs, whatever the size of its LRs.',
  Cllr: 'Log-likelihood-ratio cost: 0 is perfect, 1 is no better than always reporting LR = 1. Penalises both poor discrimination and poor calibration.',
  'Cllr min': 'The Cllr after the best possible recalibration: measures discrimination only.',
  EER: 'Equal error rate: where the two kinds of error (missed same-author, false same-author) are equally frequent. Discrimination only.',
  prior: 'The odds of the propositions before the evidence is considered. Set by the trier of fact, not by the analyst.',
  posterior: 'The odds after the evidence: posterior odds = LR × prior odds.',
};
