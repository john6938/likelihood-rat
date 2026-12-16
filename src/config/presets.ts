/**
 * Predefined configurations. Published-system presets are inspired by the cited
 * work and list their known simplifications; none is claimed to be an exact
 * reproduction (none has been verified against the original publication).
 */
import { type Config, type DecisionId, emptyConfig, type ParamValue } from './schema';

export interface Preset {
  id: string;
  name: string;
  kind: 'published' | 'conventional' | 'problematic';
  summary: string;
  refs?: string[];
  /** Simplifications, approximations or deviations from the cited work. */
  deviations?: string[];
  decisions: Partial<Record<DecisionId, { selected: string[]; params?: Record<string, ParamValue> }>>;
}

const conceptual = {
  problem: { selected: ['verification'] },
  propositions: { selected: ['same-vs-population'] },
  population: { selected: ['matched'] },
};
const evaluation = {
  validation: { selected: ['author-split'] },
  performance: { selected: ['cllr', 'cllr-min', 'eer', 'tippett', 'bootstrap'] },
  reporting: { selected: ['numeric', 'verbal'] },
};

export const PRESETS: Preset[] = [
  {
    id: 'ishihara-score', name: 'Score-based: bag of words + cosine (after Ishihara 2021)', kind: 'published',
    summary: 'Frequent-word profile, standardised frequencies, cosine similarity, logistic-regression calibration.',
    refs: ['ishihara2021'],
    deviations: [
      'Applied to Enron email, not the data of the original study.',
      'Vocabulary size, standardisation and score details are Likelihood-rat defaults, not taken from the paper.',
      'Validation design (70/20/10 author split) is Likelihood-rat’s.',
    ],
    decisions: { ...conceptual, features: { selected: ['word-ngrams'], params: { 'word.n': 1, topK: 300 } }, representation: { selected: ['zscore'] }, confounding: { selected: ['fixed-length'] },
      architecture: { selected: ['score'] }, modelling: { selected: ['cosine'] }, estimation: { selected: ['logistic'] }, ...evaluation },
  },
  {
    id: 'carne-poisson', name: 'Feature-based: Poisson model (after Carne & Ishihara 2020)', kind: 'published',
    summary: 'Word counts modelled as Poisson under each proposition, then logistic-regression calibration.',
    refs: ['carne2020'],
    deviations: [
      'Simplified Poisson model: independent features, known-author rate shrunk towards the population rate.',
      'Features and data differ from the original study.',
      'Calibration step follows Likelihood-rat’s logistic regression.',
    ],
    decisions: { ...conceptual, features: { selected: ['word-ngrams'], params: { 'word.n': 1, topK: 200 } }, representation: { selected: ['counts'] }, confounding: { selected: ['fixed-length'] },
      architecture: { selected: ['feature'] }, modelling: { selected: ['poisson'], params: { 'poisson.c': 100 } }, estimation: { selected: ['logistic'] }, ...evaluation },
  },
  {
    id: 'nini-lambdag', name: 'Grammar-model LR: LambdaG (after Nini et al. 2024)', kind: 'published',
    summary: 'Texts reduced to grammar by POSNoise; n-gram grammar models (N = 10) of the known author and of 30 reference samples; λG calibrated by logistic regression.',
    refs: ['nini2024', 'nini2023', 'halvani2021'],
    deviations: [
      'Applied to Enron email with Likelihood-rat’s author split (70/20/10), every same-author pair and sampled different-author pairs. The original study used a 40/60 split with one same-author and one different-author case per author.',
      'POSNoise is approximated: closed-class words (by Universal POS tag) and Likelihood-rat’s 152 function words are kept, and other words become their tag. The original word list and placeholder symbols differ.',
      'The tagger is winkNLP (English “lite web” model), not necessarily the one used in the original study.',
      'Sentences end at final punctuation or a blank line, not at every line break, because the email text is wrapped.',
      'r = 30 reference models (the paper uses 100 and reports that results level off by 30). Reference samples match the size of the known material to within about ±11%, so that reference models can be shared between comparisons.',
      'The reference population is the training authors. Kneser-Ney discount 0.75; natural logarithms; each sentence end counts as a token.',
      'Classification as "feature-based" is Likelihood-rat’s, for consistency with its architecture decision (to confirm with the author).',
    ],
    decisions: { ...conceptual, features: { selected: ['pos-ngrams'], params: { 'pos.n': 2 } }, representation: { selected: ['counts'] }, confounding: { selected: ['fixed-length'] },
      architecture: { selected: ['feature'] }, modelling: { selected: ['lambdag'], params: { 'lambdag.noise': 'tagged', 'lambdag.n': 10, 'lambdag.r': 30 } }, estimation: { selected: ['logistic'] }, ...evaluation },
  },
  {
    id: 'score-char', name: 'Conventional score-based system', kind: 'conventional',
    summary: 'Character 3-grams, relative frequencies, cosine similarity, logistic-regression calibration.',
    decisions: { ...conceptual, features: { selected: ['char-ngrams'], params: { 'char.n': 3, topK: 300 } }, representation: { selected: ['relative'] }, confounding: { selected: ['fixed-length'] },
      architecture: { selected: ['score'] }, modelling: { selected: ['cosine'] }, estimation: { selected: ['logistic'] }, ...evaluation },
  },
  {
    id: 'feature-fw', name: 'Conventional feature-based system', kind: 'conventional',
    summary: 'Function-word counts, Poisson model, logistic-regression calibration.',
    decisions: { ...conceptual, features: { selected: ['function-words'] }, representation: { selected: ['counts'] }, confounding: { selected: ['fixed-length'] },
      architecture: { selected: ['feature'] }, modelling: { selected: ['poisson'] }, estimation: { selected: ['logistic'] }, ...evaluation },
  },
  {
    id: 'feature-dm', name: 'Feature-based system with overdispersion', kind: 'conventional',
    summary: 'Function-word counts, Dirichlet-multinomial model (texts by one author may vary), logistic-regression calibration.',
    refs: ['madsen2005'],
    decisions: { ...conceptual, features: { selected: ['function-words'] }, representation: { selected: ['counts'] }, confounding: { selected: ['fixed-length'] },
      architecture: { selected: ['feature'] }, modelling: { selected: ['dirichlet-multinomial'], params: { 'dm.c': 1 } }, estimation: { selected: ['logistic'] }, ...evaluation },
  },
  {
    id: 'feature-mvkd', name: 'Feature-based system with MVKD', kind: 'conventional',
    summary: 'Standardised rates of the 10 most frequent function words, multivariate kernel density model, logistic-regression calibration.',
    refs: ['aitken2004'],
    decisions: { ...conceptual, features: { selected: ['function-words'] }, representation: { selected: ['zscore'] }, confounding: { selected: ['fixed-length'] },
      architecture: { selected: ['feature'] }, modelling: { selected: ['mvkd'], params: { 'mvkd.p': 10 } }, estimation: { selected: ['logistic'] }, ...evaluation },
  },
  {
    id: 'hybrid-fusion', name: 'Hybrid system with logistic-regression fusion', kind: 'conventional',
    summary: 'Function words and punctuation: a Poisson subsystem and a cosine subsystem, fused on calibration pairs. Conceptually similar to fused systems such as Ishihara (2017), not a reproduction.',
    refs: ['ishihara2017', 'morrison2013'],
    decisions: { ...conceptual, features: { selected: ['function-words', 'punctuation'] }, representation: { selected: ['zscore'] }, confounding: { selected: ['fixed-length'] },
      architecture: { selected: ['hybrid'] }, modelling: { selected: ['poisson', 'cosine'] }, estimation: { selected: ['fusion'] }, ...evaluation },
  },
  {
    id: 'problematic', name: 'A methodologically problematic system', kind: 'problematic',
    summary: 'For exploration: contains an invalid combination and several weaknesses. Find and fix them.',
    decisions: {
      problem: { selected: ['verification'] }, propositions: { selected: ['same-vs-population'] }, population: { selected: ['convenience'] },
      features: { selected: ['function-words'] }, representation: { selected: ['tfidf'] }, confounding: { selected: ['none'] },
      architecture: { selected: ['feature'] }, modelling: { selected: ['poisson'] }, estimation: { selected: ['direct'] },
      validation: { selected: ['same-data'] }, performance: { selected: ['eer'] }, reporting: { selected: ['verbal'] },
    },
  },
];

export const DEFAULT_PRESET = 'ishihara-score';

export function configFromPreset(id: string): Config {
  const p = PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown preset ${id}`);
  const c = emptyConfig(p.name);
  c.meta.presetId = p.id;
  c.meta.description = p.summary;
  for (const [d, v] of Object.entries(p.decisions)) c.decisions[d as DecisionId] = { selected: [...v.selected], params: { ...(v.params ?? {}) } };
  return c;
}
