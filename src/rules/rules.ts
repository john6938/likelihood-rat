/**
 * Compatibility rules. Each rule is independent and tested in tests/rules.test.ts.
 * To add a rule: append an object with a unique id, a description, and a check
 * that returns null (no finding) or one or more findings.
 */
import type { Config } from '../config/schema';
import { first, has, param } from '../kb/params';
import type { Finding, Rule } from './engine';

const arch = (c: Config) => first(c, 'architecture');
const rep = (c: Config) => first(c, 'representation');
const est = (c: Config) => first(c, 'estimation');
const scoreFns = ['cosine', 'euclidean', 'manhattan'];
const featureModels = ['poisson', 'dirichlet-multinomial', 'mvkd', 'lambdag'];
const sel = (c: Config, d: Parameters<typeof has>[1]) => c.decisions[d].selected;

export const RULES: Rule[] = [
  // ------------------------------------------------------------------ hard constraints
  {
    id: 'poisson-needs-counts',
    description: 'Count models (Poisson, Dirichlet-multinomial) require non-negative integer counts. (In a hybrid system the count model reads raw counts directly; the representation applies to the score branch.)',
    check: (c) => arch(c) === 'feature' && (has(c, 'modelling', 'poisson') || has(c, 'modelling', 'dirichlet-multinomial')) && rep(c) && rep(c) !== 'counts' ? {
      rule: 'poisson-needs-counts', severity: 'hard', decisions: ['modelling', 'representation'], options: [has(c, 'modelling', 'poisson') ? 'poisson' : 'dirichlet-multinomial', rep(c)!],
      title: has(c, 'modelling', 'poisson') ? 'Poisson model needs raw counts' : 'Dirichlet-multinomial model needs raw counts',
      message: `A ${has(c, 'modelling', 'poisson') ? 'Poisson' : 'Dirichlet-multinomial'} distribution gives probabilities to whole numbers (0, 1, 2, …). The chosen representation produces ${rep(c) === 'binary' ? '0/1 indicators that discard the counts' : 'continuous values'}, which have no Poisson probability.`,
      suggestion: { decision: 'representation', option: 'counts', label: 'Use raw counts' },
    } : null,
  },
  {
    id: 'architecture-model-match',
    description: 'Each architecture needs the matching kind of model: feature-level modelling (feature-based), comparison scoring (score-based), or one of each (hybrid).',
    check: (c) => {
      const a = arch(c), m = sel(c, 'modelling');
      if (!a || !m.length) return null;
      const nF = m.filter((x) => featureModels.includes(x)).length, nS = m.filter((x) => scoreFns.includes(x)).length;
      const out: Finding[] = [];
      if ((a === 'feature' || a === 'hybrid') && nF === 0) out.push({ rule: 'architecture-model-match', severity: 'hard', decisions: ['modelling', 'architecture'], title: 'No feature-level model selected', message: 'A feature-based or hybrid system needs a feature-level model: a probability model of the features.', suggestion: { decision: 'modelling', option: 'poisson', label: 'Add the Poisson model' } });
      if ((a === 'score' || a === 'hybrid') && nS === 0) out.push({ rule: 'architecture-model-match', severity: 'hard', decisions: ['modelling', 'architecture'], title: 'No comparison scoring selected', message: 'A score-based or hybrid system needs a comparison scoring method to produce scores.', suggestion: { decision: 'modelling', option: 'cosine', label: 'Add cosine similarity' } });
      if (nF > 1 || nS > 1) out.push({ rule: 'architecture-model-match', severity: 'hard', decisions: ['modelling'], title: 'More than one model of the same kind', message: 'Choose at most one feature-level model and one comparison scoring method. To combine more, compare configurations instead.' });
      return out;
    },
  },
  {
    id: 'score-is-not-lr',
    description: 'A similarity score cannot be used directly as a likelihood ratio.',
    check: (c) => arch(c) === 'score' && est(c) === 'direct' ? {
      rule: 'score-is-not-lr', severity: 'hard', decisions: ['estimation', 'architecture'], options: ['direct'],
      title: 'A score is not a likelihood ratio',
      message: 'A similarity score has no probabilistic meaning by itself. It must be converted to an LR using same-author and different-author score distributions.',
      suggestion: { decision: 'estimation', option: 'logistic', label: 'Use logistic-regression calibration', replace: true },
    } : null,
  },
  {
    id: 'hybrid-needs-fusion',
    description: 'A hybrid system needs a fusion procedure.',
    check: (c) => arch(c) === 'hybrid' && est(c) && est(c) !== 'fusion' ? {
      rule: 'hybrid-needs-fusion', severity: 'hard', decisions: ['estimation', 'architecture'],
      title: 'Hybrid system without fusion', message: 'Two subsystems produce two outputs; they must be combined into one LR by an explicit fusion procedure.',
      suggestion: { decision: 'estimation', option: 'fusion', label: 'Use logistic-regression fusion', replace: true },
    } : null,
  },
  {
    id: 'categorical-not-lr',
    description: 'A categorical identification is not an LR-based report.',
    check: (c) => has(c, 'reporting', 'categorical') ? {
      rule: 'categorical-not-lr', severity: 'hard', decisions: ['reporting'], options: ['categorical'],
      title: 'Categorical conclusions are not likelihood ratios',
      message: 'Saying "X is the author" requires prior odds and a decision threshold. The LR system provides neither; such a conclusion belongs to the trier of fact.',
      suggestion: { decision: 'reporting', option: 'numeric', label: 'Report the numeric LR' },
    } : null,
  },
  {
    id: 'profiling-not-source',
    description: 'Profiling cannot be evaluated with same-author propositions.',
    check: (c) => first(c, 'problem') === 'profiling' && first(c, 'propositions') ? {
      rule: 'profiling-not-source', severity: 'hard', decisions: ['problem', 'propositions'],
      title: 'Profiling does not fit same-author propositions',
      message: 'Profiling asks what kind of person wrote a text; the propositions ask whether a particular person did. Choose verification, or a different system.',
      suggestion: { decision: 'problem', option: 'verification', label: 'Frame as verification', replace: true },
    } : null,
  },
  {
    id: 'performance-needs-cllr-or-eer',
    description: 'Evaluation needs at least one numerical metric.',
    check: (c) => sel(c, 'performance').length && !sel(c, 'performance').some((x) => ['cllr', 'cllr-min', 'eer'].includes(x)) ? {
      rule: 'performance-needs-cllr-or-eer', severity: 'soft', decisions: ['performance'],
      title: 'No numerical performance metric', message: 'Plots alone make systems hard to compare. Add Cllr (overall LR quality) at least.',
      suggestion: { decision: 'performance', option: 'cllr', label: 'Add Cllr' },
    } : null,
  },
  // ------------------------------------------------------------------ soft constraints
  {
    id: 'validation-leakage',
    description: 'Evaluating on calibration data leaks information and gives optimistic results.',
    check: (c) => first(c, 'validation') === 'same-data' ? {
      rule: 'validation-leakage', severity: 'soft', decisions: ['validation'], options: ['same-data'],
      title: 'Data leakage: tested on the calibration data',
      message: 'The calibration has already seen these pairs, so Cllr and EER will look better than the system really is. Use this only to demonstrate leakage.',
      suggestion: { decision: 'validation', option: 'author-split', label: 'Use an author-disjoint split', replace: true },
    } : null,
  },
  {
    id: 'poisson-assumptions',
    description: 'Poisson models assume independence and no overdispersion.',
    check: (c) => has(c, 'modelling', 'poisson') ? {
      rule: 'poisson-assumptions', severity: est(c) === 'direct' ? 'soft' : 'info', decisions: ['modelling', 'estimation'], options: ['poisson'],
      title: est(c) === 'direct' ? 'Uncalibrated Poisson LRs are usually overstated' : 'Poisson assumptions',
      message: 'Features are treated as independent and counts as Poisson, but an author’s texts vary more than Poisson allows and features are correlated. Both make raw LRs too extreme.' + (est(c) === 'direct' ? ' Calibrating the output corrects much of this.' : ''),
      suggestion: est(c) === 'direct' ? { decision: 'estimation', option: 'logistic', label: 'Calibrate with logistic regression', replace: true } : undefined,
    } : null,
  },
  {
    id: 'mvkd-continuous',
    description: 'MVKD assumes continuous, roughly normal measurements.',
    check: (c) => has(c, 'modelling', 'mvkd') && ['counts', 'binary'].includes(rep(c) ?? '') ? {
      rule: 'mvkd-continuous', severity: 'soft', decisions: ['modelling', 'representation'], options: ['mvkd', rep(c)!],
      title: 'MVKD needs continuous measurements',
      message: rep(c) === 'binary' ? 'Presence/absence values (0 or 1) are not normally distributed, so MVKD’s normal within-author model does not fit them.' : 'Raw counts depend on text length and are not continuous. MVKD works on rates: relative frequencies or z-scores.',
      suggestion: { decision: 'representation', option: 'zscore', label: 'Use z-scores', replace: true },
    } : null,
  },
  {
    id: 'mvkd-dimensions',
    description: 'MVKD needs few features compared with the number of training authors.',
    check: (c) => has(c, 'modelling', 'mvkd') && c.data.mode === 'empirical' && c.data.corpus === 'enron' && param<number>(c, 'modelling', 'mvkd.p') > Math.round(120 * c.data.split[0]) / 4 ? {
      rule: 'mvkd-dimensions', severity: 'soft', decisions: ['modelling', 'validation'], options: ['mvkd'],
      title: 'Many MVKD features for the training authors',
      message: `MVKD estimates two ${param<number>(c, 'modelling', 'mvkd.p')} × ${param<number>(c, 'modelling', 'mvkd.p')} covariance matrices from about ${Math.round(120 * c.data.split[0])} training authors. With this many features they are poorly estimated, and LRs become unstable.`,
    } : null,
  },
  {
    id: 'lambdag-calibration',
    description: 'λG is an uncalibrated log LR that grows with text length.',
    check: (c) => has(c, 'modelling', 'lambdag') && arch(c) === 'feature' ? {
      rule: 'lambdag-calibration', severity: est(c) === 'direct' ? 'soft' : 'info', decisions: ['modelling', 'estimation'], options: ['lambdag'],
      title: est(c) === 'direct' ? 'λG used directly as a log LR' : 'λG needs calibration',
      message: 'λG adds up a log ratio for every token, so longer texts give larger values, and the language models’ assumptions make it far too extreme. Nini et al. (2024) calibrate it with logistic regression.',
      suggestion: est(c) === 'direct' ? { decision: 'estimation', option: 'logistic', label: 'Calibrate with logistic regression', replace: true } : undefined,
    } : null,
  },
  {
    id: 'lambdag-own-input',
    description: 'LambdaG reads the texts itself; feature and representation choices do not affect it.',
    check: (c) => has(c, 'modelling', 'lambdag') && arch(c) === 'feature' && c.data.mode === 'empirical' ? {
      rule: 'lambdag-own-input', severity: 'info', decisions: ['modelling', 'features', 'representation', 'confounding'],
      title: 'LambdaG makes its own tokens',
      message: 'LambdaG puts each text through POSNoise and models the result, so the features, representation and topic masking chosen in decisions 4 to 6 do not change its LRs (text-length control does). They are still computed for the Linguistic view.',
    } : null,
  },
  {
    id: 'tagger-english',
    description: 'The part-of-speech tagger is trained on English.',
    check: (c) => c.data.mode === 'empirical' && c.data.corpus === 'upload' && (has(c, 'features', 'pos-ngrams') || (has(c, 'modelling', 'lambdag') && param<string>(c, 'modelling', 'lambdag.noise') !== 'plain')) ? {
      rule: 'tagger-english', severity: 'info', decisions: ['features', 'modelling'],
      title: 'The tagger is for English',
      message: 'Part-of-speech tags come from an English model (winkNLP). For texts in other languages the tags are unreliable: use tagger-free POSNoise, and leave out POS n-grams.',
    } : null,
  },
  {
    id: 'tfidf-function-words',
    description: 'TF-IDF down-weights features present in most documents, such as function words.',
    check: (c) => rep(c) === 'tfidf' && (has(c, 'features', 'function-words') || has(c, 'features', 'punctuation')) ? {
      rule: 'tfidf-function-words', severity: 'soft', decisions: ['representation', 'features'], options: ['tfidf'],
      title: 'TF-IDF suppresses function words',
      message: 'Function words and punctuation occur in almost every document, so their idf is close to its minimum and they are down-weighted — although they are among the most author-specific, topic-independent features.',
      suggestion: { decision: 'representation', option: 'zscore', label: 'Use z-scores instead', replace: true },
    } : null,
  },
  {
    id: 'unscaled-distance',
    description: 'Distances on unstandardised values are dominated by the most frequent features.',
    check: (c) => ['euclidean', 'manhattan'].some((x) => has(c, 'modelling', x)) && ['counts', 'relative', 'tfidf'].includes(rep(c) ?? '') ? {
      rule: 'unscaled-distance', severity: 'soft', decisions: ['modelling', 'representation'],
      title: 'Distance dominated by frequent features',
      message: rep(c) === 'counts' ? 'On raw counts, distances mostly measure text length and the most frequent features.' : 'Without standardisation, features with large values (the most frequent) dominate the distance.',
      suggestion: { decision: 'representation', option: 'zscore', label: 'Standardise (z-scores)', replace: true },
    } : null,
  },
  {
    id: 'counts-length',
    description: 'Raw counts in score-based comparison depend on text length.',
    check: (c) => rep(c) === 'counts' && has(c, 'modelling', 'cosine') && !has(c, 'confounding', 'fixed-length') && c.data.corpus === 'upload' ? {
      rule: 'counts-length', severity: 'info', decisions: ['representation', 'confounding'],
      title: 'Counts depend on text length', message: 'Uploaded documents may differ in length. Cosine similarity removes overall scale, but short texts are still noisier.',
    } : null,
  },
  {
    id: 'kde-tails',
    description: 'Kernel density ratios are unreliable in the tails and can be non-monotonic.',
    check: (c) => est(c) === 'kde' ? {
      rule: 'kde-tails', severity: 'soft', decisions: ['estimation'], options: ['kde'],
      title: 'Kernel density LRs are unstable in the tails',
      message: 'Where few calibration scores exist, density estimates are poor and the LR can swing to extreme values or fall as similarity rises.',
      suggestion: { decision: 'estimation', option: 'logistic', label: 'Use logistic regression (monotonic)', replace: true },
    } : null,
  },
  {
    id: 'gaussian-shape',
    description: 'Gaussian score models assume symmetric score distributions.',
    check: (c) => est(c) === 'gaussian' ? {
      rule: 'gaussian-shape', severity: 'info', decisions: ['estimation'],
      title: 'Normal-shape assumption', message: 'Similarity scores are often skewed. Check the Statistical view: if the curves fit poorly, so will the LRs. With unequal variances the LR is not monotonic in the score.',
    } : null,
  },
  {
    id: 'score-typicality',
    description: 'Score-based systems capture similarity; typicality must come from the population data.',
    check: (c) => arch(c) === 'score' ? {
      rule: 'score-typicality', severity: 'info', decisions: ['architecture', 'modelling'],
      title: 'Scores capture similarity, not typicality',
      message: 'Two texts that share a very common style get the same score as two that share a rare one. A pure similarity score cannot tell these apart (Morrison & Enzinger 2018).',
    } : null,
  },
  {
    id: 'no-confound-control',
    description: 'Not controlling confounds should be a deliberate, justified choice.',
    check: (c) => has(c, 'confounding', 'none') ? {
      rule: 'no-confound-control', severity: 'soft', decisions: ['confounding'],
      title: 'Confounds uncontrolled', message: 'Topic and register differences may be doing some of the work that looks like authorship. In the Enron data, same-author pairs often share topics.',
      suggestion: { decision: 'confounding', option: 'topic-masking', label: 'Add topic masking', replace: true },
    } : null,
  },
  {
    id: 'none-exclusive',
    description: '"No explicit control" cannot be combined with a control.',
    check: (c) => has(c, 'confounding', 'none') && sel(c, 'confounding').length > 1 ? {
      rule: 'none-exclusive', severity: 'hard', decisions: ['confounding'], title: 'Contradictory confound settings', message: '“No explicit control” is selected together with a control procedure.',
    } : null,
  },
  {
    id: 'topic-features',
    description: 'Open-class features are sensitive to topic.',
    check: (c) => (has(c, 'features', 'word-ngrams') || has(c, 'features', 'char-ngrams')) && !has(c, 'confounding', 'topic-masking') && c.data.mode === 'empirical' ? {
      rule: 'topic-features', severity: 'info', decisions: ['features', 'confounding'],
      title: 'Topic may drive the results', message: 'Character and word n-grams include fragments of content words, so they reflect topic as well as style. Try topic masking and compare.',
    } : null,
  },
  {
    id: 'convenience-population',
    description: 'A convenience sample is not an argued relevant population.',
    check: (c) => first(c, 'population') === 'convenience' ? {
      rule: 'convenience-population', severity: 'soft', decisions: ['population'], title: 'Population not argued',
      message: 'Typicality is estimated from whatever data were available. Results can illustrate the method but should not be presented as case evidence.',
    } : null,
  },
  {
    id: 'closed-set-generic-hd',
    description: 'Closed-set problems with a population alternative need care.',
    check: (c) => first(c, 'problem') === 'closed-set' ? {
      rule: 'closed-set-generic-hd', severity: 'soft', decisions: ['problem', 'propositions'], title: 'Is the author really in the set?',
      message: 'Closed-set attribution assumes the author is one of the candidates. If that is not certain, frame the problem as verification against each candidate.',
    } : null,
  },
  {
    id: 'verbal-scale',
    description: 'Verbal scales are contested.',
    check: (c) => has(c, 'reporting', 'verbal') ? {
      rule: 'verbal-scale', severity: has(c, 'reporting', 'numeric') ? 'info' : 'soft', decisions: ['reporting'], options: ['verbal'],
      title: has(c, 'reporting', 'numeric') ? 'Verbal scale: see the criticism' : 'Verbal scale without the number',
      message: 'Verbal bands discard information and are understood differently by different readers (Martire et al. 2013). Morrison argues for reporting numbers from validated systems. See the Forensic view.',
      suggestion: has(c, 'reporting', 'numeric') ? undefined : { decision: 'reporting', option: 'numeric', label: 'Also report the number' },
    } : null,
  },
  {
    id: 'posterior-role',
    description: 'Posterior probabilities belong to the trier of fact.',
    check: (c) => has(c, 'reporting', 'posterior') ? {
      rule: 'posterior-role', severity: 'info', decisions: ['reporting'], title: 'For illustration only',
      message: 'The tool shows how prior odds change; it never chooses a prior. Reporting a probability that the suspect wrote the text would transpose the conditional (the prosecutor’s fallacy).',
    } : null,
  },
  {
    id: 'no-cllr',
    description: 'EER without Cllr ignores calibration.',
    check: (c) => has(c, 'performance', 'eer') && !has(c, 'performance', 'cllr') ? {
      rule: 'no-cllr', severity: 'soft', decisions: ['performance'], title: 'EER ignores calibration',
      message: 'EER only measures how well same- and different-author pairs are separated. LRs can separate perfectly and still be wildly wrong in size; Cllr detects this.',
      suggestion: { decision: 'performance', option: 'cllr', label: 'Add Cllr' },
    } : null,
  },
  {
    id: 'small-test-set',
    description: 'Few test authors give imprecise performance estimates.',
    check: (c) => {
      if (c.data.mode !== 'empirical' || !sel(c, 'validation').length) return null;
      const n = c.data.corpus === 'enron' ? 120 : NaN;
      const test = Math.round(n * c.data.split[2]);
      return Number.isFinite(test) && test < 20 ? {
        rule: 'small-test-set', severity: 'info', decisions: ['validation', 'performance'], title: `Only about ${test} test authors`,
        message: 'Performance estimates from few authors are uncertain; add bootstrap intervals to see how much.',
        suggestion: has(c, 'performance', 'bootstrap') ? undefined : { decision: 'performance', option: 'bootstrap', label: 'Add bootstrap intervals' },
      } : null;
    },
  },
  {
    id: 'short-texts',
    description: 'Short texts give weak and unstable evidence.',
    check: (c) => has(c, 'confounding', 'fixed-length') && param<number>(c, 'confounding', 'length') < 200 ? {
      rule: 'short-texts', severity: 'info', decisions: ['confounding'], title: 'Short texts',
      message: 'Below about 200 words most features are rare or absent; expect weaker LRs and higher error rates.',
    } : null,
  },
  {
    id: 'compatibility-not-validity',
    description: 'Always shown: compatibility is not validity.',
    check: (c) => c.decisions.architecture.selected.length ? {
      rule: 'compatibility-not-validity', severity: 'info', decisions: [],
      title: 'Compatible is not the same as valid', message: 'These checks find combinations that cannot work or need care. Whether the system works for a case can only be shown by validation under case-like conditions.',
    } : null,
  },
];
