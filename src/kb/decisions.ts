/**
 * Methodological knowledge base: the 12 decisions, their options, and the
 * a lay and a technical explanation. Content only: no interface code here.
 * To add a method, add an OptionDef to the right decision; add a rule in
 * src/rules/rules.ts if it constrains other choices, and (if executable) its
 * computation in src/compute and src/engine.
 */
import type { Config } from '../config/schema';
import type { DecisionDef, StageDef } from './types';

export const STAGES: StageDef[] = [
  { id: 0, name: 'Conceptualisation', range: '01–03', blurb: 'What question is being asked, and against whom?', overview: 'Frame the question before measuring anything: the authorship problem, the two competing propositions (Hp and Hd) that the likelihood ratio compares, and the relevant population of other possible authors. These choices fix what the final LR means.' },
  { id: 1, name: 'Representation', range: '04–06', blurb: 'How texts become numbers.', overview: 'Turn texts into numbers: which linguistic features are counted, how the counts are represented, and how variation that has nothing to do with authorship, such as topic and text length, is controlled.' },
  { id: 2, name: 'Computation', range: '07–09', blurb: 'How numbers become likelihood ratios.', overview: 'Turn the numbers into a likelihood ratio: model the features directly (feature-based) or reduce each comparison to a similarity score (score-based), choose the model, and estimate a calibrated LR.' },
  { id: 3, name: 'Evaluation', range: '10–12', blurb: 'How good is the system, and what may be said with it?', overview: 'Test the system and report the result: validate it on data kept apart from development, measure its performance and the uncertainty of that measurement, and decide how the LR is expressed in a report.' },
];

const arch = (c: Config) => c.decisions.architecture.selected[0];
const needsFeatureModel = (c: Config) => (arch(c) === 'feature' || arch(c) === 'hybrid' ? null : 'Applies to feature-based and hybrid architectures.');
const needsScoreFn = (c: Config) => (arch(c) === 'score' || arch(c) === 'hybrid' ? null : 'Applies to score-based and hybrid architectures.');
const notInSimulation = (c: Config) => (c.data.mode === 'simulation' ? 'Simulation mode generates synthetic feature counts, not texts.' : null);
const onlyInSimulation = (c: Config) => (c.data.mode === 'simulation' ? null : 'Available in Simulation mode only.');

export const DECISIONS: DecisionDef[] = [
  // ============================================================ Stage 1: Conceptualisation
  {
    id: 'problem', num: 1, stage: 0, title: 'Authorship problem', question: 'What authorship problem are we addressing?',
    select: 'single', requirement: 'required', computational: false,
    explain: {
      lay: 'Before measuring anything, be clear about the question. Did the person who wrote the known texts also write the questioned text? Or which of several people wrote it?',
      technical: ['The problem fixes what counts as evidence, which comparisons the system makes, and which propositions can be evaluated. A likelihood ratio answers a comparison between two propositions, so the problem must be framed as one.', 'Verification (one candidate) maps directly onto a same-author vs different-author pair of propositions. Closed-set attribution can be expressed as pairwise LRs between candidates only if the set is known to contain the author. Profiling (e.g. age, L1) concerns a population, not a source, and does not give a same-source LR.'],
    },
    refs: ['grant2022', 'nini2023'],
    options: [
      { id: 'verification', name: 'Authorship verification', aka: ['one-to-one comparison', 'forensic text comparison'], status: 'executable',
        short: 'Did the author of the known texts also write the questioned text?',
        explain: { lay: 'You have texts known to be by one person and one questioned text. The question is whether the same person wrote both.', technical: ['Each comparison is a pair (questioned, known). The system is trained on pairs known to be same-author and different-author.', 'The standard framing for forensic text comparison in the LR framework (e.g. Ishihara 2021); it supports same-source propositions with a relevant-population alternative.'] },
        refs: ['ishihara2021', 'nini2024'] },
      { id: 'closed-set', name: 'Closed-set attribution', status: 'executable',
        short: 'Which of a fixed set of candidates wrote the questioned text?',
        explain: { lay: 'There is a list of suspects and one of them is assumed to be the author. Likelihood-rat compares the questioned text with each candidate and ranks them. Here the candidates are the test authors.', technical: ['For each candidate i, the system computes LR_i: the questioned text compared with the candidate’s known material, against the relevant population. Ratios LR_i / LR_j compare two candidates. If the author is assumed to be in the set and every candidate is equally likely beforehand, the probability of candidate i is LR_i / Σ_j LR_j. This is exact for a feature-based model whose LRs are used directly (every LR_i shares the same denominator p(E | population)); with a score-based or calibrated system it is an approximation.', 'Validation attributes every test document in turn: accuracy (true author ranked first), log-loss (−log₂ of the probability given to the true author, against log₂ N for guessing) and a confusion matrix. The assumption that the set contains the author must be justified; if it may not, frame the problem as verification against each candidate.'] },
        assumptions: ['The author is one of the candidates.', 'Every candidate is equally likely before the evidence (equal priors).'],
        pros: ['Answers the question investigators often ask: which of these people wrote it?', 'Gives a ranked list with an LR and a probability for every candidate.'],
        cons: ['Rests on the assumption that the author is in the set.', 'Probabilities from a score-based or calibrated system are approximate.'] },
      { id: 'open-set', name: 'Open-set attribution', status: 'described',
        short: 'Which candidate, if any, wrote the questioned text?',
        explain: { lay: 'Like closed-set attribution, but the real author may be someone not on the list.', technical: ['Combines verification against each candidate with the possibility of none.', 'Usually decomposed into one verification LR per candidate, each against the relevant population.'] } },
      { id: 'profiling', name: 'Author profiling', status: 'described',
        short: 'What kind of person wrote the text (e.g. age, first language)?',
        explain: { lay: 'Profiling estimates characteristics of an unknown author rather than comparing texts.', technical: ['Profiling concerns membership of a group, not identity, so it does not give a same-author likelihood ratio.', 'An LR can be defined for group-level propositions (e.g. "written by an L1 Arabic speaker" vs "by an L1 English speaker"), but that is a different system from the one built here.'] } },
    ],
  },
  {
    id: 'propositions', num: 2, stage: 0, title: 'Competing propositions', question: 'What propositions are being evaluated?',
    select: 'single', requirement: 'required', computational: false,
    explain: {
      lay: 'A likelihood ratio always compares two explanations of the evidence: Hp, the same-author proposition ("the person who wrote the known texts also wrote the questioned text"), and Hd, the different-author proposition ("someone else wrote it").',
      technical: ['Hp (same author; conventionally the prosecution’s proposition) and Hd (different author; conventionally the defence’s) must be mutually exclusive and stated before the evidence is evaluated. Hd defines who "someone else" is, which in turn defines the relevant population.', 'LR = p(E | Hp) / p(E | Hd). The LR is meaningful only relative to these propositions: change Hd (e.g. a specific alternative suspect instead of the relevant population) and the LR changes. Propositions should be at source level for this kind of system (Evett 1998; ENFSI 2015). Notation: Hp/Hd (prosecution/defence) is standard in the forensic literature; some authors write Hs/Hd (same/different source, common in forensic voice comparison) or H1/H2.'],
    },
    refs: ['evett1998', 'enfsi2015', 'robertson2016'],
    params: [
      { id: 'hp', label: 'Hp: same-author proposition', type: 'text', default: 'The questioned text was written by the author of the known texts.', tooltip: 'Conventionally the prosecution’s proposition. Some authors write the same pair as Hs and Hd (same source, different source) or H1 and H2.' },
      { id: 'hd', label: 'Hd: different-author proposition', type: 'text', default: 'The questioned text was written by some other author from the relevant population.', tooltip: 'Conventionally the defence’s proposition. It defines the relevant population. Some authors write the same pair as Hs and Hd (same source, different source) or H1 and H2.' },
    ],
    options: [
      { id: 'same-vs-population', name: 'Same author vs other author from the relevant population', status: 'executable',
        short: 'Hp (same author): the known author wrote it. Hd (different author): someone else from the relevant population did.',
        explain: { lay: 'The usual pair: either the known author wrote it, or somebody else like them did.', technical: ['The alternative is not "any other person in the world" but another author from a defined population (e.g. corporate email writers).', 'Corresponds to a same-source vs different-source evaluation with a random-source alternative; the background and calibration data must sample that population.'] },
        forensic: 'The defence alternative is generic. If a specific alternative author is suggested, the propositions (and the data) must change.' },
      { id: 'specific-alternative', name: 'Same author vs a specific alternative author', status: 'described',
        short: 'Hd names one other person who might have written the text.',
        explain: { lay: 'Used when the defence suggests a particular other person.', technical: ['The denominator then needs texts by that person, not by a population.', 'The LR compares two specific sources; relevant-population data are then used only for modelling variability, not for typicality.'] } },
    ],
  },
  {
    id: 'population', num: 3, stage: 0, title: 'Relevant population', question: 'What constitutes the relevant population?',
    select: 'single', requirement: 'required', computational: false,
    explain: {
      lay: 'To know how unusual a match is, compare it with other writers who could have written the text. Those writers are the relevant population.',
      technical: ['The population is defined by Hd and the case circumstances (register, genre, period, modality, dialect). The background and calibration data should be a sample of it.', 'Typicality is estimated from population data, so a mismatched population biases the denominator p(E | Hd). Mismatch between case conditions and validation data is among the main threats to validity (Morrison et al. 2021).'],
    },
    refs: ['morrison2021', 'morrison2018'],
    params: [{ id: 'description', label: 'Population description', type: 'text', default: 'Writers of corporate email in American English, c. 1999–2002 (Enron sent mail).', tooltip: 'Who could have written the questioned text, according to Hd and the case circumstances.' }],
    options: [
      { id: 'matched', name: 'Matched to the case conditions', status: 'executable', notApplicable: notInSimulation,
        short: 'Population data match the register, genre and period of the case texts.',
        explain: { lay: 'The comparison writers produce the same kind of text as the case (here: work emails).', technical: ['Matching register and period controls much of the variation that is not about authorship.', 'Matching is a judgement made for a case; it must be argued, not assumed. The built-in Enron data are matched to corporate email only.'] } },
      { id: 'convenience', name: 'Convenience sample', status: 'executable', notApplicable: notInSimulation,
        short: 'Whatever data are available, without arguing that they represent the population.',
        explain: { lay: 'Using the data you happen to have.', technical: ['Easy, but typicality estimates may not apply to the case.', 'A convenience sample can be used for teaching or for method development, but LRs from it should not be presented as case evidence.'] },
        cons: ['Typicality may be misestimated.'] },
      { id: 'case-specific', name: 'Case-specific sample', status: 'described', short: 'Data collected for this case from people who could plausibly be the author.',
        explain: { lay: 'Collecting texts from people who really could have written the questioned text.', technical: ['Best match to Hd, but often small.', 'Small samples make density estimates and calibration unstable; consider the uncertainty this introduces.'] } },
      { id: 'synthetic', name: 'Synthetic population', status: 'simulated', notApplicable: onlyInSimulation,
        short: 'Authors generated from stated statistical assumptions (Simulation mode).',
        explain: { lay: 'Made-up authors whose properties you control, used to see how the mathematics behaves.', technical: ['Every author has a profile drawn around a population profile; documents are drawn around the author profile.', 'Author profiles ~ Dirichlet(α·p); document profiles ~ Dirichlet(β·θ_author); counts ~ Poisson(L·θ_doc). α and β control between- and within-author variability.'] } },
    ],
  },
  // ============================================================ Stage 2: Representation
  {
    id: 'features', num: 4, stage: 1, title: 'Feature extraction', question: 'Which linguistic features should be extracted?',
    select: 'multi', requirement: 'required', computational: true,
    explain: {
      lay: 'Features are the countable things in a text that might reveal an author’s habits, such as common words, punctuation or short strings of letters.',
      technical: ['Good features vary little within an author and a lot between authors, and are not driven by topic. Several feature types can be combined.', 'The vocabulary (which features are used) is selected on the training set only. Open-class features (n-grams) keep the K most frequent; closed classes (function words, punctuation) keep all members seen in training.'],
    },
    refs: ['stamatatos2009', 'mosteller1964'],
    params: [
      { id: 'char.n', label: 'Character n', type: 'number', default: 3, min: 1, max: 6, step: 1, when: 'char-ngrams', tooltip: 'Length of character sequences, e.g. 3 gives "the", "he ", "e c"…' },
      { id: 'word.n', label: 'Word n-gram', type: 'select', default: 1, choices: [{ value: '1', label: 'Unigram (single words)' }, { value: '2', label: 'Bigram (word pairs)' }, { value: '3', label: 'Trigram (word triples)' }], when: 'word-ngrams', tooltip: 'How many consecutive words make one feature: unigrams count single words (“the”), bigrams count pairs (“of the”), trigrams count triples (“one of the”).' },
      { id: 'topK', label: 'Vocabulary size (per open feature type)', type: 'number', default: 200, min: 10, max: 2000, step: 10, tooltip: 'How many of the most frequent n-grams (in training data) are kept.' },
      { id: 'lowercase', label: 'Lowercase', type: 'boolean', default: true, tooltip: 'Treat "The" and "the" as the same feature.' },
    ],
    options: [
      { id: 'char-ngrams', name: 'Character n-grams', status: 'executable', notApplicable: notInSimulation,
        short: 'Overlapping sequences of n characters, including spaces and punctuation.',
        explain: { lay: 'Short letter sequences such as "the" or "ing" capture spelling, morphology and punctuation habits at once.', technical: ['Robust and language-independent; among the best-performing features in authorship studies. Partly sensitive to topic (content-word fragments).', 'Every window of n characters is counted after mapping whitespace to a space; windows of spaces only are skipped. Denominator: number of n-gram windows.'] },
        formula: [{ tex: 'c_j(T) = \\#\\{\\, i : T_{i..i+n-1} = g_j \\,\\}', vars: [['c_j(T)', 'count of n-gram g_j in text T'], ['n', 'n-gram length']] }],
        refs: ['stamatatos2009'], io: { in: 'texts', out: 'counts' } },
      { id: 'word-ngrams', name: 'Word n-grams', status: 'executable', notApplicable: notInSimulation,
        short: 'Single words (n = 1) or sequences of n words.',
        explain: { lay: 'Counts of words or short word sequences.', technical: ['Unigrams of frequent words are classic stylometric features; longer n-grams are sparse in short texts.', 'Tokens: maximal runs of letters and digits, with internal apostrophes. Denominator: number of n-gram positions.'] },
        refs: ['burrows2002', 'ishihara2014'], io: { in: 'texts', out: 'counts' } },
      { id: 'function-words', name: 'Function words', status: 'executable', notApplicable: notInSimulation,
        short: 'Frequencies of grammatical words such as "the", "of", "which".',
        explain: { lay: 'Little words used by everyone, but in personal proportions, and largely independent of topic.', technical: ['A closed list of 152 English function words (Likelihood-rat’s own list). Relative frequency = share of all running words.', 'Used since Mosteller & Wallace (1964). Less topic-sensitive than open-class features, but still sensitive to register.'] },
        refs: ['mosteller1964'], io: { in: 'texts', out: 'counts' } },
      { id: 'punctuation', name: 'Punctuation', status: 'executable', notApplicable: notInSimulation,
        short: 'Frequencies of punctuation marks.',
        explain: { lay: 'How often someone uses commas, dashes, exclamation marks and so on.', technical: ['Few features, so weak alone; useful in combination. Sensitive to keyboard and software conventions in email.', 'Denominator: non-space characters.'] }, io: { in: 'texts', out: 'counts' } },
      { id: 'pos-ngrams', name: 'Part-of-speech n-grams', status: 'described', notApplicable: notInSimulation,
        short: 'Sequences of grammatical categories (e.g. DET ADJ NOUN).',
        explain: { lay: 'Grammar patterns rather than words.', technical: ['Needs a tagger; Likelihood-rat does not run one in the browser yet.', 'Grammar-based features are central to Nini’s (2023) theory of linguistic individuality and LambdaG (Nini et al. 2024).'] }, refs: ['nini2023', 'nini2024'] },
      { id: 'synthetic', name: 'Synthetic feature counts', status: 'simulated', notApplicable: onlyInSimulation,
        short: 'Counts generated from the simulation settings instead of extracted from texts.',
        explain: { lay: 'In Simulation mode the "texts" are counts drawn from known distributions.', technical: ['Because the truth is known, you can see what each modelling choice does to the LRs.', 'Population profile p ∝ Zipf(1.07) over F features; see the Relevant population decision for the generative model.'] }, io: { in: 'texts', out: 'counts' } },
    ],
  },
  {
    id: 'representation', num: 5, stage: 1, title: 'Feature representation', question: 'How should linguistic features be represented?',
    select: 'single', requirement: 'required', computational: true,
    explain: {
      lay: 'Counts can be used as they are or turned into proportions or weighted scores. The choice changes which models can be used.',
      technical: ['Count models (Poisson) need whole-number counts; distance measures usually work better on relative frequencies or standardised values.', 'Any fitted parameters (idf, means, standard deviations) are estimated on training documents only and applied unchanged elsewhere, to prevent leakage.'],
    },
    options: [
      { id: 'counts', name: 'Raw counts', status: 'executable', short: 'How many times each feature occurs.',
        explain: { lay: 'The simplest representation: a number of occurrences.', technical: ['Needed by count models; depends on text length.', 'x_j = c_j. Integer-valued, non-negative.'] }, io: { in: 'counts', out: 'counts' } },
      { id: 'relative', name: 'Relative frequencies', status: 'executable', short: 'Counts divided by the number of units in the text.',
        explain: { lay: 'Proportions, so long and short texts can be compared.', technical: ['Removes the direct effect of length, but short texts still give noisier proportions.', 'x_j = c_j / N_t(j), where N_t(j) is the number of units of feature j’s type.'] },
        formula: [{ tex: 'x_j = \\frac{c_j}{N_{t(j)}}', vars: [['c_j', 'count of feature j'], ['N_{t(j)}', 'units of j’s type in the text (e.g. words)']] }], io: { in: 'counts', out: 'real-vectors' } },
      { id: 'tfidf', name: 'TF-IDF', aka: ['term frequency–inverse document frequency'], status: 'executable', short: 'Relative frequencies weighted down for features found in many documents.',
        explain: { lay: 'Gives more weight to features that only some documents use.', technical: ['Designed for information retrieval (finding topics). It down-weights frequent features — which are often the most useful stylistic ones.', 'idf_j = ln((1+N)/(1+df_j)) + 1 on training documents (scikit-learn’s smoothed form); x_j = tf_j · idf_j with tf = relative frequency.'] },
        formula: [{ tex: 'x_j = \\frac{c_j}{N_{t(j)}}\\cdot\\Big(\\ln\\frac{1+N}{1+\\mathrm{df}_j}+1\\Big)', vars: [['N', 'number of training documents'], ['\\mathrm{df}_j', 'training documents containing feature j']] }],
        refs: ['salton1988'], cons: ['Not a count: incompatible with count models.', 'Down-weights function words.'], io: { in: 'counts', out: 'real-vectors' } },
      { id: 'zscore', name: 'Standardised frequencies (z-scores)', status: 'executable', short: 'Relative frequencies centred and scaled by their training mean and standard deviation.',
        explain: { lay: 'Puts every feature on the same scale, so frequent words do not dominate.', technical: ['The basis of Burrows’s Delta (Manhattan distance on z-scores).', 'z_j = (x_j − m_j)/s_j, with m_j and s_j from training documents.'] },
        formula: [{ tex: 'z_j = \\frac{x_j - m_j}{s_j}', vars: [['m_j, s_j', 'mean and standard deviation of x_j in training documents']] }],
        refs: ['burrows2002', 'evert2017'], io: { in: 'counts', out: 'real-vectors' } },
      { id: 'binary', name: 'Presence/absence', status: 'executable', short: '1 if the feature occurs, 0 if not.',
        explain: { lay: 'Only whether a feature is used, not how often.', technical: ['Robust to length differences but discards frequency information.', 'x_j = 1[c_j > 0].'] }, io: { in: 'counts', out: 'real-vectors' } },
    ],
  },
  {
    id: 'confounding', num: 6, stage: 1, title: 'Confounding variation', question: 'How should confounding variation be controlled?',
    select: 'multi', requirement: 'optional', computational: true,
    explain: {
      lay: 'Texts differ for reasons other than who wrote them: topic, length, genre, audience. Unless controlled, these can look like authorship.',
      technical: ['Control can be by design (matching data), by representation (masking topic words), or by fixing length. Uncontrolled confounds make validation results look better or worse than real casework.', 'In the built-in Enron data, authors differ in job role and period as well as style: same-author pairs share topics more than different-author pairs, which inflates discrimination for topic-sensitive features.'],
    },
    params: [
      { id: 'length', label: 'Text length (words)', type: 'number', default: 500, min: 50, max: 500, step: 50, when: 'fixed-length', tooltip: 'Every document is cut to this many words before features are extracted.' },
      { id: 'keep', label: 'Words kept unmasked', type: 'number', default: 150, min: 20, max: 1000, step: 10, when: 'topic-masking', tooltip: 'The most frequent words in training data stay visible; all other words are masked.' },
    ],
    options: [
      { id: 'fixed-length', name: 'Fixed text length', status: 'executable', short: 'Cut every document to the same number of words.',
        explain: { lay: 'Compare like with like: equal-length texts.', technical: ['Shorter texts give noisier features and weaker LRs; varying this shows the effect of length.', 'Documents are truncated to the first L words. The built-in Enron documents are 500 words.'] } },
      { id: 'topic-masking', name: 'Topic masking (text distortion)', status: 'executable', notApplicable: notInSimulation,
        short: 'Mask every word that is not among the most frequent words, keeping punctuation and word length.',
        explain: { lay: '"The *** sat on the ***." Topic words disappear; style words remain.', technical: ['Reduces the influence of topic on character and word features.', 'Stamatatos’s (2017) DV-MA: each character of a non-retained word is replaced by *. The retained list is the k most frequent words in the training set.'] },
        refs: ['stamatatos2017'], example: 'Please send the *** *** to *** by ***.' },
      { id: 'register-matching', name: 'Register matching by design', status: 'described', short: 'Use only population and validation texts of the same register as the case.',
        explain: { lay: 'Compare emails with emails, not with novels.', technical: ['Achieved through data collection rather than computation.', 'Part of matching validation conditions to case conditions (Morrison et al. 2021).'] }, refs: ['morrison2021'] },
      { id: 'none', name: 'No explicit control', status: 'executable', short: 'Proceed without controlling confounds (state this explicitly).',
        explain: { lay: 'A deliberate decision to do nothing — which should be justified.', technical: ['Validation results then include whatever topic or length effects the data contain.', 'Acceptable for teaching; in casework the absence of control must be argued.'] } },
    ],
  },
  // ============================================================ Stage 3: Computation
  {
    id: 'architecture', num: 7, stage: 2, title: 'LR architecture', question: 'Should the system be feature-based, score-based or hybrid?',
    select: 'single', requirement: 'required', computational: true,
    explain: {
      lay: 'Either model the features directly under each proposition (feature-based), or reduce each comparison to one similarity score and then ask how likely that score is under each proposition (score-based). A hybrid combines both.',
      technical: ['Feature-based systems account for similarity and typicality directly but need a probability model for many features. Score-based systems are flexible but the score itself captures only similarity; typicality must come from the calibration data.', 'Feature-based: LR = p(x_Q | x_K, Hp)/p(x_Q | Hd). Score-based: LR = f(s | Hp)/f(s | Hd), s = d(x_Q, x_K). See Bolck et al. (2015) and Morrison & Enzinger (2018).'],
    },
    refs: ['bolck2015', 'morrison2018', 'ishihara2017'],
    options: [
      { id: 'score', name: 'Score-based', status: 'executable', short: 'Compare texts with one similarity score, then convert the score into an LR.',
        explain: { lay: 'How similar are the two texts? Then: how often do same-author and different-author pairs get a score like that?', technical: ['Needs calibration data with known same- and different-author pairs.', 'Scores discard typicality; a common style and a rare style can give the same score. Morrison & Enzinger (2018) recommend scores that take typicality into account.'] },
        pros: ['Works with high-dimensional representations.', 'Simple and robust.'], cons: ['Score captures similarity, not typicality.'] },
      { id: 'feature', name: 'Feature-based', status: 'executable', short: 'Model the probability of the observed features under each proposition directly.',
        explain: { lay: 'Ask directly: how probable are these feature counts if the known author wrote the text, and if someone else did?', technical: ['Needs an explicit probability model, with assumptions (e.g. independent features) that are rarely exactly true.', 'Typicality enters through the population model. Independence assumptions over many features typically over-state the strength of evidence, so calibration is still advisable.'] },
        pros: ['Accounts for typicality.', 'Interpretable model.'], cons: ['Strong distributional assumptions.'] },
      { id: 'hybrid', name: 'Hybrid (fusion)', status: 'executable', short: 'Run a feature-based and a score-based subsystem, then fuse their outputs into one LR.',
        explain: { lay: 'Two systems look at the evidence differently; fusion combines them.', technical: ['Fusion learns how much weight to give each subsystem, on calibration data.', 'Logistic-regression fusion (Brümmer & du Preez 2006; Morrison 2013) fits ln LR = a + b₁ y₁ + b₂ y₂, which also corrects correlated subsystems to some extent.'] },
        refs: ['ishihara2017', 'morrison2013'] },
    ],
  },
  {
    id: 'modelling', num: 8, stage: 2, title: 'Modelling', question: 'How should features or scores be modelled?',
    select: 'multi', requirement: 'required', computational: true,
    explain: {
      lay: 'For a feature-based system, choose how the feature counts themselves are modelled (feature-level modelling). For a score-based system, choose how two texts are compared to give one score (comparison scoring).',
      technical: ['Feature-based and score-based systems need different kinds of model; a hybrid needs one of each.', 'Choose one option per group: feature-level modelling (feature-based) and comparison scoring (score-based).', 'Score-based systems are probabilistic too: the probability model is of the score, not the features, and is chosen in decision 9 (LR estimation), e.g. a kernel or Gaussian density of the scores under Hp and Hd.'],
    },
    params: [
      { id: 'poisson.c', label: 'Shrinkage (pseudo-units)', type: 'number', default: 100, min: 0, max: 5000, step: 10, when: 'poisson', tooltip: 'How strongly the known author’s rate is pulled towards the population rate. 0 = no shrinkage.' },
    ],
    options: [
      { id: 'poisson', name: 'Poisson model', group: 'Feature-level modelling', status: 'executable', notApplicable: needsFeatureModel,
        short: 'Feature counts follow Poisson distributions with author-specific (Hp) or population (Hd) rates.',
        explain: { lay: 'Counts of each feature are treated as random, with a typical rate for the author and another for the population.', technical: ['Rates for the known author are estimated from the known text, pulled towards the population rate. Features are treated as independent.', 'Simplified from Carne & Ishihara (2020). Ignores overdispersion (texts by one author vary more than Poisson allows) and dependence between features, which inflate |ln LR|.'] },
        formula: [
          { tex: 'q_j \\mid H_p \\sim \\mathrm{Pois}(n_j\\lambda_j),\\quad q_j \\mid H_d \\sim \\mathrm{Pois}(n_j\\mu_j)', vars: [['q_j', 'count of feature j in the questioned text'], ['n_j', 'units of j’s type in the questioned text'], ['\\lambda_j', 'known author’s rate'], ['\\mu_j', 'population rate']] },
          { tex: '\\ln \\mathrm{LR} = \\sum_j \\Big[q_j \\ln\\frac{\\lambda_j}{\\mu_j} - n_j(\\lambda_j - \\mu_j)\\Big]', caption: 'Independence makes the LR a product over features (a sum of logs).' },
          { tex: '\\lambda_j = \\frac{k_j + c\\,\\mu_j}{m_j + c}', vars: [['k_j, m_j', 'count and units in the known text'], ['c', 'shrinkage pseudo-units']] },
        ],
        assumptions: ['Counts are non-negative integers.', 'Features are independent.', 'No overdispersion.'],
        refs: ['carne2020'], io: { in: 'counts', out: 'uncalibrated-llr' } },
      { id: 'dirichlet-multinomial', name: 'Dirichlet-multinomial model', group: 'Feature-level modelling', status: 'described', notApplicable: needsFeatureModel,
        short: 'A count model that allows an author’s texts to vary more than Poisson/multinomial models allow.',
        explain: { lay: 'Like the Poisson model, but expects more variation between texts by the same author.', technical: ['Handles overdispersion, the main weakness of Poisson models of text.', 'Counts ~ Multinomial(n, θ), θ ~ Dirichlet(α). Not yet implemented in Likelihood-rat.'] } },
      { id: 'mvkd', name: 'Multivariate kernel density (MVKD)', group: 'Feature-level modelling', status: 'described', notApplicable: needsFeatureModel,
        short: 'Two-level model of continuous features: within-author normal, between-author kernel density.',
        explain: { lay: 'A standard forensic model for continuous measurements.', technical: ['Used by Ishihara (2017) for lexical features in a fused system.', 'Aitken & Lucy (2004): within-source normal with pooled covariance, between-source kernel density over source means. Not yet implemented in Likelihood-rat.'] }, refs: ['aitken2004', 'ishihara2017'] },
      { id: 'lambdag', name: 'LambdaG (grammar-model LR)', group: 'Feature-level modelling', status: 'described', notApplicable: needsFeatureModel,
        short: 'Compares how well a language model of the known author’s grammar and a reference model predict the questioned text.',
        explain: { lay: 'Does the questioned text look more like the known author’s grammar than like everyone’s grammar?', technical: ['Built on n-gram language models of grammatical sequences (Nini et al. 2024). Classed here as feature-based.', 'λG sums, over sentences, log ratios of probabilities under the author’s and a reference grammar model, then calibrates. Likelihood-rat describes it only; a simplified implementation is planned and will be labelled as such.'] },
        refs: ['nini2024', 'nini2023'] },
      { id: 'cosine', name: 'Cosine similarity', group: 'Comparison scoring', status: 'executable', notApplicable: needsScoreFn,
        short: 'The cosine of the angle between two feature vectors: 1 = same direction.',
        explain: { lay: 'Do the two texts use features in the same proportions?', technical: ['Ignores overall size, so it is insensitive to length after relative-frequency scaling.', 'cos(x, y) = x·y / (‖x‖‖y‖). On z-scores, related to Cosine Delta (Evert et al. 2017).'] },
        formula: [{ tex: 's = \\frac{\\sum_j x_j y_j}{\\sqrt{\\sum_j x_j^2}\\sqrt{\\sum_j y_j^2}}', vars: [['x, y', 'feature vectors of the questioned and known texts']] }],
        refs: ['evert2017', 'ishihara2021'], io: { in: 'real-vectors', out: 'scores' } },
      { id: 'euclidean', name: 'Euclidean distance', group: 'Comparison scoring', status: 'executable', notApplicable: needsScoreFn,
        short: 'Straight-line distance between two feature vectors: 0 = identical.',
        explain: { lay: 'How far apart the texts are, feature by feature, combined like a ruler measurement.', technical: ['Dominated by features with large values unless the representation is standardised.', 'd = √Σ(x_j − y_j)².'] },
        formula: [{ tex: 'd = \\sqrt{\\sum_j (x_j - y_j)^2}' }], io: { in: 'real-vectors', out: 'scores' } },
      { id: 'manhattan', name: 'Manhattan distance', aka: ['city-block distance'], group: 'Comparison scoring', status: 'executable', notApplicable: needsScoreFn,
        short: 'Sum of absolute differences between feature values: 0 = identical.',
        explain: { lay: 'Add up how different the texts are on each feature.', technical: ['On z-scores, divided by the number of features, this is Burrows’s Delta.', 'd = Σ|x_j − y_j|.'] },
        formula: [{ tex: 'd = \\sum_j \\lvert x_j - y_j \\rvert' }], refs: ['burrows2002'], io: { in: 'real-vectors', out: 'scores' } },
    ],
  },
  {
    id: 'estimation', num: 9, stage: 2, title: 'LR estimation', question: 'How should likelihood ratios be estimated or calibrated?',
    select: 'single', requirement: 'required', computational: true,
    explain: {
      lay: 'A score is not yet a likelihood ratio. This step learns, from pairs whose truth is known, how to turn scores (or raw model outputs) into LRs that mean what they say.',
      technical: ['A well-calibrated system’s LR of 100 really is 100 times more likely under Hp than Hd. Calibration is trained on the calibration set, never on the test set.', 'Score-to-LR conversion either models the two score densities (kernel density, Gaussian) and takes their ratio, or fits the log LR directly (logistic regression). Feature-based outputs can be used directly or recalibrated.'],
    },
    refs: ['morrison2013', 'brummer2006'],
    params: [
      { id: 'kde.bw', label: 'Bandwidth multiplier', type: 'number', default: 1, min: 0.2, max: 4, step: 0.1, when: 'kde', tooltip: 'Multiplies Scott’s-rule bandwidth. Smaller = bumpier density estimates.' },
    ],
    options: [
      { id: 'logistic', name: 'Logistic-regression calibration', status: 'executable', notApplicable: (c) => (arch(c) === 'hybrid' ? 'Hybrid systems use logistic-regression fusion.' : null),
        short: 'Fit ln LR = a + b·s on calibration pairs.',
        explain: { lay: 'Draws the best straight line from score to log LR, learned from known pairs.', technical: ['Monotonic and smooth: a higher score always means a larger LR. Robust with modest data.', 'Prior-weighted logistic regression with equal class weights, so the fitted log-odds is the log LR (Brümmer & du Preez 2006; Morrison 2013). Fitted by Newton–Raphson with a tiny ridge on b.'] },
        formula: [{ tex: '\\ln \\mathrm{LR}(s) = a + b\\,s', vars: [['a, b', 'intercept and slope fitted on calibration pairs'], ['s', 'score (or uncalibrated ln LR)']] }],
        refs: ['morrison2013', 'brummer2006'], io: { in: 'scores', out: 'llr' } },
      { id: 'kde', name: 'Kernel density ratio', status: 'executable', notApplicable: (c) => (arch(c) === 'hybrid' ? 'Hybrid systems use logistic-regression fusion.' : null),
        short: 'Smooth histograms of same- and different-author scores; LR = ratio of their heights.',
        explain: { lay: 'Draw the two score distributions as smooth curves, and read the LR as the ratio of curve heights at the case score.', technical: ['Flexible, but bumpy with few data and unreliable in the tails, where LRs can become extreme.', 'Gaussian kernels, Scott bandwidth h = σ̂n^(−1/5) times a multiplier. Densities are floored at 10⁻¹² to avoid infinite LRs. Not monotonic in general.'] },
        formula: [{ tex: '\\mathrm{LR}(s) = \\frac{\\hat f_{SA}(s)}{\\hat f_{DA}(s)},\\quad \\hat f(s)=\\frac1{nh}\\sum_i \\phi\\Big(\\frac{s-s_i}{h}\\Big)' }],
        refs: ['silverman1986'], io: { in: 'scores', out: 'llr' } },
      { id: 'gaussian', name: 'Gaussian density ratio', status: 'executable', notApplicable: (c) => (arch(c) === 'hybrid' ? 'Hybrid systems use logistic-regression fusion.' : null),
        short: 'Fit a normal curve to each class of scores; LR = ratio of the two curves.',
        explain: { lay: 'Like the kernel method, but each distribution is assumed to be a bell curve.', technical: ['Smooth and stable, but wrong if scores are skewed (cosine similarities often are).', 'With unequal variances the log LR is quadratic in s, so it is not monotonic: very high scores can get lower LRs.'] },
        formula: [{ tex: '\\mathrm{LR}(s) = \\frac{\\phi(s;\\,m_{SA},\\sigma_{SA})}{\\phi(s;\\,m_{DA},\\sigma_{DA})}' }], io: { in: 'scores', out: 'llr' } },
      { id: 'direct', name: 'Direct (model output used as LR)', status: 'executable', notApplicable: (c) => (arch(c) === 'feature' ? null : 'Applies to feature-based systems only: a score is not a likelihood ratio.'),
        short: 'Use the probability model’s LR as it is, without calibration.',
        explain: { lay: 'Trust the model’s own answer.', technical: ['Only as good as the model’s assumptions; independence assumptions usually make LRs far too large or small.', 'Validation will show the miscalibration as a gap between Cllr and Cllr_min.'] } },
      { id: 'fusion', name: 'Logistic-regression fusion', status: 'executable', notApplicable: (c) => (arch(c) === 'hybrid' ? null : 'Applies to hybrid systems only.'),
        short: 'Combine the subsystems’ outputs: ln LR = a + b₁y₁ + b₂y₂, fitted on calibration pairs.',
        explain: { lay: 'Learns how much to trust each subsystem, and combines them.', technical: ['Same method as logistic calibration, with one input per subsystem.', 'Brümmer & du Preez (2006); Morrison (2013). Correlated subsystems receive smaller weights.'] },
        formula: [{ tex: '\\ln \\mathrm{LR} = a + b_1 y_1 + b_2 y_2', vars: [['y_1', 'feature-based subsystem output (uncalibrated ln LR)'], ['y_2', 'score-based subsystem score']] }],
        refs: ['brummer2006', 'morrison2013', 'ishihara2017'], io: { in: 'scores', out: 'llr' } },
      { id: 'pav-cal', name: 'PAV (isotonic) calibration', status: 'described',
        short: 'Non-parametric monotonic calibration.',
        explain: { lay: 'The most flexible monotonic mapping from score to LR.', technical: ['Over-fits: it gives infinite LRs at the extremes of the training data.', 'Used in Likelihood-rat to compute Cllr_min (the best achievable calibration), not as a reporting method.'] }, refs: ['zadrozny2002', 'brummer2006'] },
    ],
  },
  // ============================================================ Stage 4: Evaluation
  {
    id: 'validation', num: 10, stage: 3, title: 'Validation', question: 'How should the system be validated?',
    select: 'single', requirement: 'required', computational: true,
    explain: {
      lay: 'Test the system on pairs it has never seen, whose truth is known, to find out how well it works.',
      technical: ['Authors are split into training (background population), calibration and test sets. No author appears in more than one set, so nothing about the test authors leaks into the system.', 'Validation conditions should reflect case conditions (Morrison et al. 2021; Meuwly et al. 2017). The split is reproducible from the recorded seed.'],
    },
    refs: ['meuwly2017', 'morrison2021'],
    options: [
      { id: 'author-split', name: 'Author-disjoint train / calibration / test split', status: 'executable', short: 'Different authors in each set (default 70 / 20 / 10 %).',
        explain: { lay: 'The system is tested on authors it has never seen.', technical: ['Mimics casework, where the suspect is not in the training data.', 'Split by author with a seeded shuffle. Same-author pairs: all document pairs within an author; different-author pairs: sampled up to a cap.'] } },
      { id: 'cross-validation', name: 'Author-level cross-validation', status: 'described', short: 'Rotate which authors are held out, and pool results.',
        explain: { lay: 'Every author gets a turn in the test set.', technical: ['Uses data more efficiently than a single split.', 'Not yet implemented; calibration must be refitted inside each fold.'] } },
      { id: 'same-data', name: 'Test on the calibration data', status: 'executable', short: 'Evaluate on the same pairs used to train the calibration (not recommended).',
        explain: { lay: 'Marking your own homework.', technical: ['Gives optimistic results because the system has already seen the answers.', 'Included to demonstrate data leakage: compare its Cllr with a proper split.'] } },
    ],
  },
  {
    id: 'performance', num: 11, stage: 3, title: 'Performance & uncertainty', question: 'How should performance and uncertainty be quantified?',
    select: 'multi', requirement: 'required', computational: false,
    explain: {
      lay: 'Two things matter: does the system separate same-author from different-author pairs (discrimination), and are its LR values honest (calibration)?',
      technical: ['EER and ROC measure discrimination only. Cllr measures the whole LR, penalising both poor discrimination and poor calibration; Cllr_min isolates discrimination, and the difference is calibration loss.', 'Cllr = ½[mean_SA log₂(1+1/LR) + mean_DA log₂(1+LR)] (Brümmer & du Preez 2006). Uncertainty: author-level bootstrap resamples test authors, because pairs that share an author are not independent.'],
    },
    refs: ['brummer2006', 'morrison2011'],
    params: [{ id: 'bootstrap.reps', label: 'Bootstrap replicates', type: 'number', default: 200, min: 50, max: 2000, step: 50, when: 'bootstrap', tooltip: 'More replicates = more stable intervals, slower.' }],
    options: [
      { id: 'cllr', name: 'Cllr', aka: ['log-likelihood-ratio cost'], status: 'executable', short: 'Overall LR quality: 0 is perfect, 1 is no better than always saying LR = 1.',
        explain: { lay: 'One number for how good and how honest the LRs are.', technical: ['Penalises misleading LRs, more heavily the more extreme they are.', 'Expected cost over all priors of decisions made with the LRs (Brümmer & du Preez 2006).'] },
        formula: [{ tex: 'C_{llr} = \\frac12\\Big[\\frac1{N_{SA}}\\sum_{i\\in SA}\\log_2\\big(1+\\tfrac1{\\mathrm{LR}_i}\\big)+\\frac1{N_{DA}}\\sum_{j\\in DA}\\log_2(1+\\mathrm{LR}_j)\\Big]' }], refs: ['brummer2006'] },
      { id: 'cllr-min', name: 'Cllr_min and calibration loss', status: 'executable', short: 'Cllr after the best possible recalibration (discrimination only), and the gap to Cllr.',
        explain: { lay: 'How good the system could be if its numbers were perfectly calibrated.', technical: ['Cllr − Cllr_min = calibration loss.', 'Computed by PAV on the test LRs, with posteriors converted to LRs by removing the empirical prior.'] },
        formula: [{ tex: 'C_{llr}^{cal} = C_{llr} - C_{llr}^{min}' }], refs: ['brummer2006', 'zadrozny2002'] },
      { id: 'eer', name: 'Equal error rate', status: 'executable', short: 'The error rate at the threshold where both kinds of error are equally frequent.',
        explain: { lay: 'If the LRs were used to make yes/no calls, how often would it be wrong?', technical: ['Measures discrimination only; it ignores the size of the LRs.', 'Interpolated on the ROC between operating points.'] } },
      { id: 'tippett', name: 'Tippett plot', status: 'executable', short: 'Cumulative proportions of same- and different-author LRs above each value.',
        explain: { lay: 'Shows at a glance how strong, and how often misleading, the LRs are.', technical: ['Good systems: same-author curve far right, different-author curve far left.', 'Likelihood-rat plots the proportion ≥ x for both curves (Tippett et al. 1968; conventions vary).'] }, refs: ['tippett1968'] },
      { id: 'det', name: 'DET curve', status: 'executable', short: 'Miss rate against false-alarm rate on normal-deviate axes.',
        explain: { lay: 'Trade-off between the two kinds of error.', technical: ['Discrimination only.', 'Probit-scaled axes make Gaussian-like score distributions plot as straight lines (Martin et al. 1997).'] }, refs: ['martin1997'] },
      { id: 'roc', name: 'ROC curve', status: 'executable', short: 'Hit rate against false-alarm rate for every threshold.',
        explain: { lay: 'Another picture of discrimination.', technical: ['Area under the curve = probability that a random same-author pair outranks a random different-author pair.', 'See Fawcett (2006).'] }, refs: ['fawcett2006'] },
      { id: 'bootstrap', name: 'Author-level bootstrap intervals', status: 'executable', short: '95% intervals for Cllr and EER, resampling test authors.',
        explain: { lay: 'How much would the numbers change with different test authors?', technical: ['With few test authors, intervals are wide: that is real uncertainty.', 'Authors are resampled with replacement; same-author pairs weighted by author multiplicity, different-author pairs by the product of both authors’ multiplicities; percentile intervals.'] } },
      { id: 'seed-sensitivity', name: 'Split-seed sensitivity', status: 'described', short: 'Repeat validation with different random splits.',
        explain: { lay: 'Does the result depend on which authors happened to be in the test set?', technical: ['Planned: rerun with several seeds and show the spread.', 'Complements the bootstrap, which keeps the trained system fixed.'] } },
    ],
  },
  {
    id: 'reporting', num: 12, stage: 3, title: 'Evidential reporting', question: 'How should the evidence be interpreted and reported?',
    select: 'multi', requirement: 'required', computational: false,
    explain: {
      lay: 'An LR says how much more probable the evidence is under one proposition than the other. It does not say how probable either proposition is.',
      technical: ['Report the LR (or its log) with the propositions, population and validation results. Verbal scales are common but contested.', 'Posterior odds = LR × prior odds. The prior belongs to the trier of fact; a forensic practitioner reporting posterior probabilities of authorship oversteps their role and risks the prosecutor’s fallacy (Thompson & Schumann 1987).'],
    },
    refs: ['enfsi2015', 'thompson1987', 'robertson2016'],
    options: [
      { id: 'numeric', name: 'Numeric LR (and log₁₀ LR)', status: 'executable', short: 'Report the number itself, e.g. LR = 120 (log₁₀ LR = 2.1).',
        explain: { lay: 'The most precise statement of strength of evidence.', technical: ['Should be accompanied by the propositions and validation results.', 'Morrison argues for numeric reporting from validated systems, without verbal glosses.'] }, refs: ['morrison2016'] },
      { id: 'verbal', name: 'Verbal scale (ENFSI 2015)', status: 'executable', short: 'Translate the LR into words such as "moderate support".',
        explain: { lay: 'Words instead of numbers, e.g. "moderately strong support".', technical: ['ENFSI bands: 2–10 weak, 10–100 moderate, 100–1,000 moderately strong, 1,000–10,000 strong, 10,000–1,000,000 very strong, > 1,000,000 extremely strong support.', 'Criticised (Morrison) because bands discard information, cut-offs are arbitrary, and lay readers interpret the words inconsistently (Martire et al. 2013). See the Forensic view.'] },
        refs: ['enfsi2015', 'marquis2016', 'martire2013', 'morrison-verbal'] },
      { id: 'posterior', name: 'Posterior illustration (prior × LR)', status: 'executable', short: 'Show how the LR would change a range of prior odds, without choosing a prior.',
        explain: { lay: 'Demonstrates that the same LR leads to very different conclusions depending on the starting point.', technical: ['For teaching: the prior is not the analyst’s to set.', 'Posterior odds = LR × prior odds, shown for a range of priors as natural frequencies.'] }, refs: ['robertson2016'] },
      { id: 'categorical', name: 'Categorical conclusion ("is / is not the author")', status: 'described', short: 'A yes/no identification.',
        explain: { lay: 'A definite statement of who wrote the text.', technical: ['Requires a prior and a decision threshold, neither of which an LR system provides.', 'Incompatible with LR reporting: it converts strength of evidence into a decision about a proposition.'] } },
    ],
  },
];

export const DECISION_BY_ID = Object.fromEntries(DECISIONS.map((d) => [d.id, d])) as Record<DecisionDef['id'], DecisionDef>;

export function optionDef(decision: DecisionDef['id'], option: string) {
  return DECISION_BY_ID[decision].options.find((o) => o.id === option);
}
