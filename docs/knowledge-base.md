# Knowledge base

_Generated from `src/kb/` by `npm run docs:kb`. Do not edit by hand._

Status: **executable** = implemented and tested against independent reference values; **simulation only** = runs on synthetic data; **described only** = explained, not implemented (a system using it can be designed but not executed).

## Stage 1: Conceptualisation (decisions 01–03)

What question is being asked, and against whom?

### 1. Authorship problem

*What authorship problem are we addressing?* — required, one option.

**Lay.** Before measuring anything, be clear about the question. Did the person who wrote the known texts also write the questioned text? Or which of several people wrote it?

**Technical.** The problem fixes what counts as evidence, which comparisons the system makes, and which propositions can be evaluated. A likelihood ratio answers a comparison between two propositions, so the problem must be framed as one. Verification (one candidate) maps directly onto a same-author vs different-author pair of propositions. Closed-set attribution can be expressed as pairwise LRs between candidates only if the set is known to contain the author. Profiling (e.g. age, L1) concerns a population, not a source, and does not give a same-source LR.

| Option | Status | Summary |
|---|---|---|
| Authorship verification | executable | Did the author of the known texts also write the questioned text? |
| Closed-set attribution | executable | Which of a fixed set of candidates wrote the questioned text? |
| Open-set attribution | described only | Which candidate, if any, wrote the questioned text? |
| Author profiling | described only | What kind of person wrote the text (e.g. age, first language)? |

### 2. Competing propositions

*What propositions are being evaluated?* — required, one option.

**Lay.** A likelihood ratio always compares two explanations of the evidence: Hp, the same-author proposition ("the person who wrote the known texts also wrote the questioned text"), and Hd, the different-author proposition ("someone else wrote it").

**Technical.** Hp (same author; conventionally the prosecution’s proposition) and Hd (different author; conventionally the defence’s) must be mutually exclusive and stated before the evidence is evaluated. Hd defines who "someone else" is, which in turn defines the relevant population. LR = p(E | Hp) / p(E | Hd). The LR is meaningful only relative to these propositions: change Hd (e.g. a specific alternative suspect instead of the relevant population) and the LR changes. Propositions should be at source level for this kind of system (Evett 1998; ENFSI 2015). Notation: Hp/Hd (prosecution/defence) is standard in the forensic literature; some authors write Hs/Hd (same/different source, common in forensic voice comparison) or H1/H2.

| Option | Status | Summary |
|---|---|---|
| Same author vs other author from the relevant population | executable | Hp (same author): the known author wrote it. Hd (different author): someone else from the relevant population did. |
| Same author vs a specific alternative author | described only | Hd names one other person who might have written the text. |

Parameters: `hp` (Hp: same-author proposition, default The questioned text was written by the author of the known texts.); `hd` (Hd: different-author proposition, default The questioned text was written by some other author from the relevant population.).

### 3. Relevant population

*What constitutes the relevant population?* — required, one option.

**Lay.** To know how unusual a match is, compare it with other writers who could have written the text. Those writers are the relevant population.

**Technical.** The population is defined by Hd and the case circumstances (register, genre, period, modality, dialect). The background and calibration data should be a sample of it. Typicality is estimated from population data, so a mismatched population biases the denominator p(E | Hd). Mismatch between case conditions and validation data is among the main threats to validity (Morrison et al. 2021).

| Option | Status | Summary |
|---|---|---|
| Matched to the case conditions | executable | Population data match the register, genre and period of the case texts. |
| Convenience sample | executable | Whatever data are available, without arguing that they represent the population. |
| Case-specific sample | described only | Data collected for this case from people who could plausibly be the author. |
| Synthetic population | simulation only | Authors generated from stated statistical assumptions (Simulation mode). |

Parameters: `description` (Population description, default Writers of corporate email in American English, c. 1999–2002 (Enron sent mail).).

## Stage 2: Representation (decisions 04–06)

How texts become numbers.

### 4. Feature extraction

*Which linguistic features should be extracted?* — required, one or more options.

**Lay.** Features are the countable things in a text that might reveal an author’s habits, such as common words, punctuation or short strings of letters.

**Technical.** Good features vary little within an author and a lot between authors, and are not driven by topic. Several feature types can be combined. The vocabulary (which features are used) is selected on the training set only. Open-class features (n-grams) keep the K most frequent; closed classes (function words, punctuation) keep all members seen in training.

| Option | Status | Summary |
|---|---|---|
| Character n-grams | executable | Overlapping sequences of n characters, including spaces and punctuation. |
| Word n-grams | executable | Single words (n = 1) or sequences of n words. |
| Function words | executable | Frequencies of grammatical words such as "the", "of", "which". |
| Punctuation | executable | Frequencies of punctuation marks. |
| Part-of-speech n-grams | executable | Sequences of grammatical categories (e.g. DET ADJ NOUN). |
| Synthetic feature counts | simulation only | Counts generated from the simulation settings instead of extracted from texts. |

Parameters: `char.n` (n-gram length, default 3); `word.n` (Word n-gram, default 1); `pos.n` (POS n-gram length, default 2); `topK` (Vocabulary size (per open feature type), default 200); `lowercase` (Lowercase, default true).

### 5. Feature representation

*How should linguistic features be represented?* — required, one option.

**Lay.** Counts can be used as they are or turned into proportions or weighted scores. The choice changes which models can be used.

**Technical.** Count models (Poisson) need whole-number counts; distance measures usually work better on relative frequencies or standardised values. Any fitted parameters (idf, means, standard deviations) are estimated on training documents only and applied unchanged elsewhere, to prevent leakage.

| Option | Status | Summary |
|---|---|---|
| Raw counts | executable | How many times each feature occurs. |
| Relative frequencies | executable | Counts divided by the number of units in the text. |
| TF-IDF | executable | Relative frequencies weighted down for features found in many documents. |
| Standardised frequencies (z-scores) | executable | Relative frequencies centred and scaled by their training mean and standard deviation. |
| Presence/absence | executable | 1 if the feature occurs, 0 if not. |

### 6. Confounding variation

*How should confounding variation be controlled?* — optional, one or more options.

**Lay.** Texts differ for reasons other than who wrote them: topic, length, genre, audience. Unless controlled, these can look like authorship.

**Technical.** Control can be by design (matching data), by representation (masking topic words), or by fixing length. Uncontrolled confounds make validation results look better or worse than real casework. In the built-in Enron data, authors differ in job role and period as well as style: same-author pairs share topics more than different-author pairs, which inflates discrimination for topic-sensitive features.

| Option | Status | Summary |
|---|---|---|
| Fixed text length | executable | Cut every document to the same number of words. |
| Topic masking (text distortion) | executable | Mask every word that is not among the most frequent words, keeping punctuation and word length. |
| Register matching by design | described only | Use only population and validation texts of the same register as the case. |
| No explicit control | executable | Proceed without controlling confounds (state this explicitly). |

Parameters: `length` (Text length (words), default 500); `keep` (Words kept unmasked, default 150).

## Stage 3: Computation (decisions 07–09)

How numbers become likelihood ratios.

### 7. LR architecture

*Should the system be feature-based, score-based or hybrid?* — required, one option.

**Lay.** Either model the features directly under each proposition (feature-based), or reduce each comparison to one similarity score and then ask how likely that score is under each proposition (score-based). A hybrid combines both.

**Technical.** Feature-based systems account for similarity and typicality directly but need a probability model for many features. Score-based systems are flexible but the score itself captures only similarity; typicality must come from the calibration data. Feature-based: LR = p(x_Q | x_K, Hp)/p(x_Q | Hd). Score-based: LR = f(s | Hp)/f(s | Hd), s = d(x_Q, x_K). See Bolck et al. (2015) and Morrison & Enzinger (2018).

| Option | Status | Summary |
|---|---|---|
| Score-based | executable | Compare texts with one similarity score, then convert the score into an LR. |
| Feature-based | executable | Model the probability of the observed features under each proposition directly. |
| Hybrid (feature-based + score-based) | executable | Two subsystems, one feature-based and one score-based, whose outputs are combined into one LR by fusion (decision 9). |

### 8. Modelling

*How should features or scores be modelled?* — required, one or more options.

**Lay.** For a feature-based system, choose how the feature counts themselves are modelled (feature-level modelling). For a score-based system, choose how two texts are compared to give one score (comparison scoring).

**Technical.** Feature-based and score-based systems need different kinds of model; a hybrid needs one of each. Choose one option per group: feature-level modelling (feature-based) and comparison scoring (score-based). Score-based systems are probabilistic too: the probability model is of the score, not the features, and is chosen in decision 9 (LR estimation), e.g. a kernel or Gaussian density of the scores under Hp and Hd.

| Option | Status | Summary |
|---|---|---|
| Poisson model | executable | Feature counts follow Poisson distributions with author-specific (Hp) or population (Hd) rates. |
| Dirichlet-multinomial model | executable | A count model that allows an author’s texts to vary more than Poisson or multinomial models allow (overdispersion). |
| Multivariate kernel density (MVKD) | executable | Two-level model of a few continuous measurements: normal variation within an author, a kernel density of author means between authors. |
| LambdaG (grammar-model LR) | executable | Compares how well a language model of the known author’s grammar and models of other authors’ grammar predict the questioned text. |
| Cosine similarity | executable | The cosine of the angle between two feature vectors: 1 = same direction. |
| Euclidean distance | executable | Straight-line distance between two feature vectors: 0 = identical. |
| Manhattan distance | executable | Sum of absolute differences between feature values: 0 = identical. |

Parameters: `lambdag.noise` (POSNoise, default tagged); `lambdag.n` (Grammar model order N, default 10); `lambdag.r` (Reference models r, default 30); `mvkd.p` (MVKD features p, default 10); `dm.c` (Known-text weight c, default 1); `poisson.c` (Shrinkage (pseudo-units), default 100).

### 9. LR estimation

*How should likelihood ratios be estimated or calibrated?* — required, one option.

**Lay.** A score is not yet a likelihood ratio. This step learns, from pairs whose truth is known, how to turn scores (or raw model outputs) into LRs that mean what they say.

**Technical.** A well-calibrated system’s LR of 100 really is 100 times more likely under Hp than Hd. Calibration is trained on the calibration set, never on the test set. Score-to-LR conversion either models the two score densities (kernel density, Gaussian) and takes their ratio, or fits the log LR directly (logistic regression). Feature-based outputs can be used directly or recalibrated.

| Option | Status | Summary |
|---|---|---|
| Logistic-regression calibration | executable | Fit ln LR = a + b·s on calibration pairs. |
| Kernel density ratio | executable | Smooth histograms of same- and different-author scores; LR = ratio of their heights. |
| Gaussian density ratio | executable | Fit a normal curve to each class of scores; LR = ratio of the two curves. |
| Direct (model output used as LR) | executable | Use the probability model’s LR as it is, without calibration. |
| Logistic-regression fusion | executable | Combine the subsystems’ outputs: ln LR = a + b₁y₁ + b₂y₂, fitted on calibration pairs. |
| PAV (isotonic) calibration | described only | Non-parametric monotonic calibration. |

Parameters: `kde.bw` (Bandwidth multiplier, default 1).

## Stage 4: Evaluation (decisions 10–12)

How good is the system, and what may be said with it?

### 10. Validation

*How should the system be validated?* — required, one option.

**Lay.** Test the system on pairs it has never seen, whose truth is known, to find out how well it works.

**Technical.** Authors are split into training (background population), calibration and test sets. No author appears in more than one set, so nothing about the test authors leaks into the system. Validation conditions should reflect case conditions (Morrison et al. 2021; Meuwly et al. 2017). The split is reproducible from the recorded seed.

| Option | Status | Summary |
|---|---|---|
| Author-disjoint train / calibration / test split | executable | Different authors in each set (default 70 / 20 / 10 %). |
| Author-level cross-validation | described only | Rotate which authors are held out, and pool results. |
| Test on the calibration data | executable | Evaluate on the same pairs used to train the calibration (not recommended). |

### 11. Performance & uncertainty

*How should performance and uncertainty be quantified?* — required, one or more options.

**Lay.** Two things matter: does the system separate same-author from different-author pairs (discrimination), and are its LR values honest (calibration)?

**Technical.** EER and ROC measure discrimination only. Cllr measures the whole LR, penalising both poor discrimination and poor calibration; Cllr_min isolates discrimination, and the difference is calibration loss. Cllr = ½[mean_SA log₂(1+1/LR) + mean_DA log₂(1+LR)] (Brümmer & du Preez 2006). Uncertainty: author-level bootstrap resamples test authors, because pairs that share an author are not independent.

| Option | Status | Summary |
|---|---|---|
| Cllr | executable | Overall LR quality: 0 is perfect, 1 is no better than always saying LR = 1. |
| Cllr_min and calibration loss | executable | Cllr after the best possible recalibration (discrimination only), and the gap to Cllr. |
| Equal error rate | executable | The error rate at the threshold where both kinds of error are equally frequent. |
| Tippett plot | executable | Cumulative proportions of same- and different-author LRs above each value. |
| DET curve | executable | Miss rate against false-alarm rate on normal-deviate axes. |
| ROC curve | executable | Hit rate against false-alarm rate for every threshold. |
| Author-level bootstrap intervals | executable | 95% intervals for Cllr and EER, resampling test authors. |
| Split-seed sensitivity | described only | Repeat validation with different random splits. |

Parameters: `bootstrap.reps` (Bootstrap replicates, default 200).

### 12. Evidential reporting

*How should the evidence be interpreted and reported?* — required, one or more options.

**Lay.** An LR says how much more probable the evidence is under one proposition than the other. It does not say how probable either proposition is.

**Technical.** Report the LR (or its log) with the propositions, population and validation results. Verbal scales are common but contested. Posterior odds = LR × prior odds. The prior belongs to the trier of fact; a forensic practitioner reporting posterior probabilities of authorship oversteps their role and risks the prosecutor’s fallacy (Thompson & Schumann 1987).

| Option | Status | Summary |
|---|---|---|
| Numeric LR (and log₁₀ LR) | executable | Report the number itself, e.g. LR = 120 (log₁₀ LR = 2.1). |
| Verbal scale (ENFSI 2015) | executable | Translate the LR into words such as "moderate support". |
| Posterior illustration (prior × LR) | executable | Show how the LR would change a range of prior odds, without choosing a prior. |
| Categorical conclusion ("is / is not the author") | described only | A yes/no identification. |

## Presets

| Preset | Kind | Summary |
|---|---|---|
| Score-based: bag of words + cosine (after Ishihara 2021) | published | Frequent-word profile, standardised frequencies, cosine similarity, logistic-regression calibration. |
| Feature-based: Poisson model (after Carne & Ishihara 2020) | published | Word counts modelled as Poisson under each proposition, then logistic-regression calibration. |
| Grammar-model LR: LambdaG (after Nini et al. 2024) | published | Texts reduced to grammar by POSNoise; n-gram grammar models (N = 10) of the known author and of 30 reference samples; λG calibrated by logistic regression. |
| Conventional score-based system | conventional | Character 3-grams, relative frequencies, cosine similarity, logistic-regression calibration. |
| Conventional feature-based system | conventional | Function-word counts, Poisson model, logistic-regression calibration. |
| Feature-based system with overdispersion | conventional | Function-word counts, Dirichlet-multinomial model (texts by one author may vary), logistic-regression calibration. |
| Feature-based system with MVKD | conventional | Standardised rates of the 10 most frequent function words, multivariate kernel density model, logistic-regression calibration. |
| Hybrid system with logistic-regression fusion | conventional | Function words and punctuation: a Poisson subsystem and a cosine subsystem, fused on calibration pairs. Conceptually similar to fused systems such as Ishihara (2017), not a reproduction. |
| A methodologically problematic system | problematic | For exploration: contains an invalid combination and several weaknesses. Find and fix them. |

**Score-based: bag of words + cosine (after Ishihara 2021)** — simplifications: Applied to Enron email, not the data of the original study. Vocabulary size, standardisation and score details are Likelihood-rat defaults, not taken from the paper. Validation design (70/20/10 author split) is Likelihood-rat’s.

**Feature-based: Poisson model (after Carne & Ishihara 2020)** — simplifications: Simplified Poisson model: independent features, known-author rate shrunk towards the population rate. Features and data differ from the original study. Calibration step follows Likelihood-rat’s logistic regression.

**Grammar-model LR: LambdaG (after Nini et al. 2024)** — simplifications: Applied to Enron email with Likelihood-rat’s author split (70/20/10), every same-author pair and sampled different-author pairs. The original study used a 40/60 split with one same-author and one different-author case per author. POSNoise is approximated: closed-class words (by Universal POS tag) and Likelihood-rat’s 152 function words are kept, and other words become their tag. The original word list and placeholder symbols differ. The tagger is winkNLP (English “lite web” model), not necessarily the one used in the original study. Sentences end at final punctuation or a blank line, not at every line break, because the email text is wrapped. r = 30 reference models (the paper uses 100 and reports that results level off by 30). Reference samples match the size of the known material to within about ±11%, so that reference models can be shared between comparisons. The reference population is the training authors. Kneser-Ney discount 0.75; natural logarithms; each sentence end counts as a token. Classification as "feature-based" is Likelihood-rat’s, for consistency with its architecture decision (to confirm with the author).

## References

APA 7th edition. All entries are marked unchecked until verified against the original publication.

- Aitken, C. G. G., & Lucy, D. (2004). Evaluation of trace evidence in the form of multivariate data. *Journal of the Royal Statistical Society: Series C (Applied Statistics), 53*(1), 109–122. https://doi.org/10.1046/j.0035-9254.2003.05271.x (key `aitken2004`)
- Aitken, C. G. G., & Taroni, F. (2004). *Statistics and the evaluation of evidence for forensic scientists* (2nd ed.). Wiley. https://doi.org/10.1002/0470011238 (key `aitken2004book`)
- Bolck, A., Ni, H., & Lopatka, M. (2015). Evaluating score- and feature-based likelihood ratio models for multivariate continuous data: Applied to forensic MDMA comparison. *Law, Probability and Risk, 14*(3), 243–266. https://doi.org/10.1093/lpr/mgv009 (key `bolck2015`)
- Brümmer, N., & du Preez, J. (2006). Application-independent evaluation of speaker detection. *Computer Speech & Language, 20*(2–3), 230–275. https://doi.org/10.1016/j.csl.2005.08.001 (key `brummer2006`)
- Burrows, J. (2002). ‘Delta’: A measure of stylistic difference and a guide to likely authorship. *Literary and Linguistic Computing, 17*(3), 267–287. https://doi.org/10.1093/llc/17.3.267 (key `burrows2002`)
- Carne, M., & Ishihara, S. (2020). Feature-based forensic text comparison using a Poisson model for likelihood ratio estimation. In *Proceedings of the 18th Annual Workshop of the Australasian Language Technology Association* (pp. 32–42). Australasian Language Technology Association. https://aclanthology.org/2020.alta-1.4/ (key `carne2020`)
- Chen, S. F., & Goodman, J. (1999). An empirical study of smoothing techniques for language modeling. *Computer Speech & Language, 13*(4), 359–394. https://doi.org/10.1006/csla.1999.0128 (key `chen1999`)
- European Network of Forensic Science Institutes. (2015). *ENFSI guideline for evaluative reporting in forensic science*. https://enfsi.eu/docfile/enfsi-guideline-for-evaluative-reporting-in-forensic-science/ (key `enfsi2015`)
- Evert, S., Proisl, T., Jannidis, F., Reger, I., Pielström, S., Schöch, C., & Vitt, T. (2017). Understanding and explaining Delta measures for authorship attribution. *Digital Scholarship in the Humanities, 32*(Suppl. 2), ii4–ii16. https://doi.org/10.1093/llc/fqx023 (key `evert2017`)
- Evett, I. W. (1998). Towards a uniform framework for reporting opinions in forensic science casework. *Science & Justice, 38*(3), 198–202. https://doi.org/10.1016/S1355-0306(98)72105-7 (key `evett1998`)
- Fawcett, T. (2006). An introduction to ROC analysis. *Pattern Recognition Letters, 27*(8), 861–874. https://doi.org/10.1016/j.patrec.2005.10.010 (key `fawcett2006`)
- Grant, T. (2022). *The idea of progress in forensic authorship analysis*. Elements in Forensic Linguistics. Cambridge University Press. https://doi.org/10.1017/9781108974714 (key `grant2022`)
- Halvani, O., & Graner, L. (2021). POSNoise: An effective countermeasure against topic biases in authorship analysis. In *Proceedings of the 16th International Conference on Availability, Reliability and Security (ARES 2021)* (Article 47). Association for Computing Machinery. https://doi.org/10.1145/3465481.3470050 (key `halvani2021`)
- Ishihara, S. (2014). A likelihood ratio-based evaluation of strength of authorship attribution evidence in SMS messages using N-grams. *International Journal of Speech, Language and the Law, 21*(1), 23–49. https://doi.org/10.1558/ijsll.v21i1.23 (key `ishihara2014`)
- Ishihara, S. (2017). Strength of linguistic text evidence: A fused forensic text comparison system. *Forensic Science International, 278*, 184–197. https://doi.org/10.1016/j.forsciint.2017.06.040 (key `ishihara2017`)
- Ishihara, S. (2021). Score-based likelihood ratios for linguistic text evidence with a bag-of-words model. *Forensic Science International, 327*, Article 110980. https://doi.org/10.1016/j.forsciint.2021.110980 (key `ishihara2021`)
- Klimt, B., & Yang, Y. (2004). The Enron corpus: A new dataset for email classification research. In *Machine learning: ECML 2004 (Lecture Notes in Computer Science, Vol. 3201)* (pp. 217–226). Springer. https://doi.org/10.1007/978-3-540-30115-8_22 (key `klimt2004`)
- Kneser, R., & Ney, H. (1995). Improved backing-off for M-gram language modeling. In *1995 International Conference on Acoustics, Speech, and Signal Processing (ICASSP-95)* (pp. 181–184). IEEE. https://doi.org/10.1109/ICASSP.1995.479394 (key `kneser1995`)
- Madsen, R. E., Kauchak, D., & Elkan, C. (2005). Modeling word burstiness using the Dirichlet distribution. In *Proceedings of the 22nd International Conference on Machine Learning (ICML 2005)* (pp. 545–552). Association for Computing Machinery. https://doi.org/10.1145/1102351.1102420 (key `madsen2005`)
- Marquis, R., Biedermann, A., Cadola, L., Champod, C., Gueissaz, L., Massonnet, G., Mazzella, W. D., Taroni, F., & Hicks, T. (2016). Discussion on how to implement a verbal scale in a forensic laboratory: Benefits, pitfalls and suggestions to avoid misunderstandings. *Science & Justice, 56*(5), 364–370. https://doi.org/10.1016/j.scijus.2016.05.009 (key `marquis2016`)
- Martin, A., Doddington, G., Kamm, T., Ordowski, M., & Przybocki, M. (1997). The DET curve in assessment of detection task performance. In *Proceedings of the 5th European Conference on Speech Communication and Technology (Eurospeech 1997)* (pp. 1895–1898). ISCA. https://doi.org/10.21437/Eurospeech.1997-504 (key `martin1997`)
- Martire, K. A., Kemp, R. I., Watkins, I., Sayle, M. A., & Newell, B. R. (2013). The expression and interpretation of uncertain forensic science evidence: Verbal equivalence, evidence strength, and the weak evidence effect. *Law and Human Behavior, 37*(3), 197–207. https://doi.org/10.1037/lhb0000027 (key `martire2013`)
- Meuwly, D., Ramos, D., & Haraksim, R. (2017). A guideline for the validation of likelihood ratio methods used for forensic evidence evaluation. *Forensic Science International, 276*, 142–153. https://doi.org/10.1016/j.forsciint.2016.03.048 (key `meuwly2017`)
- Minka, T. P. (2000). *Estimating a Dirichlet distribution*. https://tminka.github.io/papers/dirichlet/ (key `minka2000`)
- Morrison, G. S. (2011). Measuring the validity and reliability of forensic likelihood-ratio systems. *Science & Justice, 51*(3), 91–98. https://doi.org/10.1016/j.scijus.2011.03.002 (key `morrison2011`)
- Morrison, G. S. (2013). Tutorial on logistic-regression calibration and fusion: Converting a score to a likelihood ratio. *Australian Journal of Forensic Sciences, 45*(2), 173–197. https://doi.org/10.1080/00450618.2012.733025 (key `morrison2013`)
- Morrison, G. S., & Enzinger, E. (2016). What should a forensic practitioner’s likelihood ratio be? *Science & Justice, 56*(5), 374–379. https://doi.org/10.1016/j.scijus.2016.05.007 (key `morrison2016`)
- Morrison, G. S., & Enzinger, E. (2018). Score based procedures for the calculation of forensic likelihood ratios – Scores should take account of both similarity and typicality. *Science & Justice, 58*(1), 47–58. https://doi.org/10.1016/j.scijus.2017.06.005 (key `morrison2018`)
- Morrison, G. S., Enzinger, E., Hughes, V., Jessen, M., Meuwly, D., Neumann, C., Planting, S., Thompson, W. C., van der Vloed, D., Ypma, R. J. F., Zhang, C., Anonymous, A., & Anonymous, B. (2021). Consensus on validation of forensic voice comparison. *Science & Justice, 61*(3), 299–309. https://doi.org/10.1016/j.scijus.2021.02.002 (key `morrison2021`)
- Morrison, G. S., Bali, A. S., Martire, K. A., Grady, R. H., & Thompson, W. C. (2025). What is the best way to present likelihood ratios? A review of past research and recommendations for future research. *Science & Justice, 65*(6), Article 101342. https://doi.org/10.1016/j.scijus.2025.101342 (key `morrison2025`)
- Mosteller, F., & Wallace, D. L. (1964). *Inference and disputed authorship: The Federalist*. Addison-Wesley. (key `mosteller1964`)
- Nini, A. (2023). *A theory of linguistic individuality for authorship analysis*. Elements in Forensic Linguistics. Cambridge University Press. https://doi.org/10.1017/9781108974851 (key `nini2023`)
- Nini, A., Halvani, O., Graner, L., Titze, S., Gherardi, V., & Ishihara, S. (2026). Grammar as a behavioral biometric: Using cognitively motivated grammar models for authorship verification. *Humanities and Social Sciences Communications, 13*, Article 455. https://doi.org/10.1057/s41599-025-06340-3 (key `nini2024`)
- Robertson, B., Vignaux, G. A., & Berger, C. E. H. (2016). *Interpreting evidence: Evaluating forensic science in the courtroom* (2nd ed.). Wiley. https://doi.org/10.1002/9781118492475 (key `robertson2016`)
- Salton, G., & Buckley, C. (1988). Term-weighting approaches in automatic text retrieval. *Information Processing & Management, 24*(5), 513–523. https://doi.org/10.1016/0306-4573(88)90021-0 (key `salton1988`)
- Silverman, B. W. (1986). *Density estimation for statistics and data analysis*. Chapman and Hall. Reprinted by Routledge in 2018 (https://doi.org/10.1201/9781315140919). (key `silverman1986`)
- Stamatatos, E. (2009). A survey of modern authorship attribution methods. *Journal of the American Society for Information Science and Technology, 60*(3), 538–556. https://doi.org/10.1002/asi.21001 (key `stamatatos2009`)
- Stamatatos, E. (2017). Authorship attribution using text distortion. In *Proceedings of the 15th Conference of the European Chapter of the Association for Computational Linguistics: Volume 1, Long Papers* (pp. 1138–1149). Association for Computational Linguistics. https://doi.org/10.18653/v1/E17-1107 (key `stamatatos2017`)
- Thompson, W. C., & Schumann, E. L. (1987). Interpretation of statistical evidence in criminal trials: The prosecutor’s fallacy and the defense attorney’s fallacy. *Law and Human Behavior, 11*(3), 167–187. https://doi.org/10.1007/BF01044641 (key `thompson1987`)
- Tippett, C. F., Emerson, V. J., Fereday, M. J., Lawton, F., Richardson, A., Jones, L. T., & Lampert, S. M. (1968). The evidential value of the comparison of paint flakes from sources other than vehicles. *Journal of the Forensic Science Society, 8*(2–3), 61–65. https://doi.org/10.1016/S0015-7368(68)70442-4 (key `tippett1968`)
- Zadrozny, B., & Elkan, C. (2002). Transforming classifier scores into accurate multiclass probability estimates. In *Proceedings of the Eighth ACM SIGKDD International Conference on Knowledge Discovery and Data Mining* (pp. 694–699). Association for Computing Machinery. https://doi.org/10.1145/775047.775151 (key `zadrozny2002`)
