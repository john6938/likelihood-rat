# How the accuracy of Likelihood-rat is evaluated

Written for the paper (16 December 2026, v0.9.0, commit 33c1865). It covers two questions that should be kept apart:

1. **Verification.** Does the software compute what it claims to compute? (§1)
2. **Validation.** How does the tool measure the performance of the LR systems that users build with it? (§2) Measured results for the built-in systems are in §3.

Verification is about the arithmetic. Validation is about the systems. A correctly computed system can still be a poor one, and the tool reports both kinds of check.

---

## 1. Verification: is the arithmetic right?

### 1.1 Independent reference values

Every statistical function in `src/compute/` is checked against values computed independently in Python (`scripts/reference_values.py`, run with `npm run reference`, NumPy 2.5.5 and SciPy 1.18.1). The script draws its own test data from a seeded generator and writes the inputs and expected outputs to `tests/reference/values.json`. The TypeScript tests then read the same inputs and compare.

Where possible the reference is a **different implementation**, not a transcription of the same code:

| Quantity | Reference |
|---|---|
| Cosine, Euclidean and Manhattan distances | NumPy |
| TF-IDF weights | scikit-learn `TfidfTransformer` (smooth idf) |
| Logistic-regression calibration and two-input fusion | scikit-learn `LogisticRegression` (no penalty, balanced class weights) |
| Kernel density (Scott's rule) and Gaussian densities | SciPy |
| Poisson LR | sum of SciPy Poisson log-pmfs (the tool uses a closed form) |
| Dirichlet-multinomial LR | SciPy `dirichlet_multinomial.logpmf`; precision fitted with `scipy.optimize.minimize_scalar` (the tool uses Newton's method) |
| MVKD LR | Aitken & Lucy's (2004) factored formula with SciPy `multivariate_normal` (the tool uses an equivalent joint-Gaussian form) |
| Kneser-Ney models and λG (LambdaG) | a direct transcription of the equations in Nini et al., with explicit n-gram counts (the tool compiles models into hash tables) |
| PAV | scikit-learn `IsotonicRegression` |
| ROC curve, EER and AUC | scikit-learn `roc_curve` and `roc_auc_score` |
| Cllr and Cllr_min | NumPy implementations of the published formulas (Brümmer & du Preez, 2006) |

Tolerances are absolute and mostly between 10⁻⁸ and 10⁻¹² on log-scale quantities. Two are looser, for stated reasons:
- 10⁻⁶ for logistic-regression coefficients, which come from two different iterative optimisers;
- 10⁻⁶ for the Dirichlet-multinomial ln LR, because the two precision optimisers stop at slightly different points (relative difference in the precision below 10⁻⁶).

For LambdaG the reference is a transcription of the paper's equations rather than the authors' own code, so it checks that the implementation matches the equations, not that it reproduces the published software exactly.

### 1.2 Properties that must hold

Further tests check identities that need no external reference. Examples:
- A system that always reports LR = 1 has Cllr = 1.
- Cllr_min ≤ Cllr, and a monotonic recalibration leaves the EER unchanged.
- Integer weights of 2 give the same Cllr as unweighted data (the bootstrap relies on weights).
- Each next-token distribution of a Kneser-Ney model sums to 1.
- Per-feature contributions add up to the LR that is shown: cosine terms, Poisson terms, Dirichlet-multinomial terms plus the rest, LambdaG sentence terms.
- The Dirichlet-multinomial LR is exactly 1 when the known text is given no weight.
- MVKD is invariant to affine rescaling of the features, so z-scores and relative frequencies give the same LRs (checked to 10⁻⁶ on the full Enron test set).
- Batch computation (used for speed) gives the same values as the one-pair explanation that the interface shows.

### 1.3 End to end

- **Reproducibility.** Every random choice (author split, pair sampling, LambdaG reference samples, bootstrap) comes from one seed. The tests run presets twice with the same seed and require identical results. The part-of-speech tagger learns as it reads, so the engine makes a new tagger for each run to keep results reproducible.
- **Split integrity.** The 120 Enron authors split 84 / 24 / 12 into training, calibration and test sets, with no author in two sets.
- **Leakage.** Testing on the calibration data (validation option "same-data") must not look worse than an author-disjoint test. This checks that the tool can demonstrate the effect of leakage, and a rule warns whenever it is chosen.
- **Blocking.** A configuration that uses a method that is only described cannot be run, and the tests check this.
- **Knowledge base.** Every option has a lay and a technical explanation, and cites only references that exist in the reference list.
- **Browser.** The built application is also run in a headless browser (Chromium) on the published presets, locally and on the live site, and checked for errors.

The suite has 130 tests in six files (`tests/`). All pass at commit 33c1865.

### 1.4 What verification does not cover

- The **winkNLP tagger** is a third-party component and is not tested for accuracy. It was trained on edited English, not email.
- **Simplified published systems.** The presets follow Ishihara (2021), Carne & Ishihara (2020) and Nini et al., but each lists its simplifications and is described as "after" the original. They are not reproductions, and their numbers are not expected to match the papers.
- The interface's text (explanations, formulas, rule messages) is checked by the project lead, not by tests. See `docs/limitations.md`.

---

## 2. Validation: how the tool measures an LR system

### 2.1 Design

- **Author-disjoint split** (default 70 / 20 / 10 by author, seed 20261211):
  - training authors give the population model and every fitted transformation (vocabulary, z-score means, TF-IDF weights, Poisson rates, Dirichlet parameters, MVKD covariances, LambdaG reference sentences);
  - calibration authors train the score-to-LR model;
  - test authors are used only for evaluation.
  No author, and so no text, appears in two sets.
- **Comparisons with known ground truth.** Within the test set, every same-author pair of documents is used. Different-author pairs are sampled with the seed, up to a cap (default 6,000). On Enron this gives 1,219 same-author and 6,000 different-author comparisons.
- **Known material.** By default one known document per comparison. With pooled known material, each questioned document is compared with all the other documents of the known author.
- **Calibration.** Logistic regression with equal class weights, so the output is an LR and not a posterior (Morrison, 2013). Kernel-density, Gaussian and uncalibrated ("direct") alternatives are available. Log₁₀ LRs are capped at ±30, and the interface warns when this happens.

### 2.2 Metrics

All metrics are computed on the test comparisons' log₁₀ LRs.

| Metric | What it measures |
|---|---|
| **Cllr** (Brümmer & du Preez, 2006) | Overall quality of the LRs: discrimination and calibration together. 0 is perfect; 1 is the cost of always reporting LR = 1. Cllr = ½ [mean over same-author pairs of log₂(1 + 1/LR) + mean over different-author pairs of log₂(1 + LR)]. |
| **Cllr_min** | Cllr after the best monotonic recalibration of the same LRs (PAV; Zadrozny & Elkan, 2002), so it measures discrimination only. Fitted on the test LRs themselves, so it is an optimistic bound. |
| **Calibration loss** | Cllr − Cllr_min. |
| **EER** | Error rate at the threshold where false-acceptance and false-rejection rates are equal (Martin et al., 1997). Independent of calibration. |
| **AUC** | Area under the ROC curve (Fawcett, 2006). Independent of calibration. |
| **Rates of misleading evidence** | Proportions of same-author LRs below 1 and different-author LRs above 1. |
| **Tippett plots** (Tippett et al., 1968) | Cumulative proportions of same- and different-author LRs above each value. |

The emphasis on Cllr, Cllr_min and Tippett plots follows the validation literature for forensic LR systems (Morrison, 2011; Meuwly et al., 2017; Morrison et al., 2021). EER and AUC are included because readers from authorship attribution expect them.

### 2.3 Uncertainty

**Author-level bootstrap** (default 200 replicates, 95% percentile intervals) for Cllr, Cllr_min and EER. Test **authors**, not pairs, are resampled with replacement, because pairs that share an author are not independent. A same-author pair is weighted by how many times its author was drawn. A different-author pair is weighted by the product of the counts of its two authors.

With 12 test authors the intervals are wide (§3). That is itself a finding worth reporting: a single Enron split cannot separate most of the systems.

### 2.4 Other evaluations

- **Closed-set attribution** (one questioned text, several candidate authors). Reports accuracy, log loss in bits (against the chance value log₂ n) and a confusion matrix. Posteriors assume equal priors over the candidate test authors.
- **Case evaluation.** A single questioned/known pair, which the user can upload or draw from the test set. It is evaluated with the system fitted on training and calibration authors. When the pair comes from the test set, the truth is shown as a teaching note.
- **Simulation mode.** Synthetic authors with Dirichlet profiles and Poisson counts, for showing how methods behave when the generating process is known. Results are labelled as simulated and never mixed with empirical results.

### 2.5 Limitations of the validation design

- **One corpus, one register.** Enron sent email, American corporate English, 1999–2002 (Klimt & Yang, 2004; see `docs/corpus.md`). Topic varies with each author's job and is confounded with style.
- **One split.** Cross-validation and seed-sensitivity analysis are described but not yet executable. Results depend on which 12 authors are in the test set.
- **Non-independent pairs.** The point estimates of the metrics treat pairs as independent; only the bootstrap intervals account for shared authors.
- **Background population = training authors.** No separate, case-relevant population is selected.
- **Not validated for casework.** These checks show how systems compare on Enron under the stated conditions. They do not make any system fit for evidential use.

---

## 3. Measured results (Enron, default settings)

All executable presets, run at commit 33c1865 on 16 December 2026 in Node with the default seed (20261211), split (70/20/10) and pair cap (6,000), with author-level bootstrap intervals (200 replicates). Each system uses one known document per comparison and is evaluated on 1,219 same-author and 6,000 different-author test comparisons from 12 test authors.

| Preset | Model | Calibration | Cllr [95% CI] | Cllr_min [95% CI] | EER [95% CI] | AUC |
|---|---|---|---|---|---|---|
| Score-based: bag of words + cosine (after Ishihara) | cosine | logistic | 0.757 [0.67, 0.86] | 0.741 [0.62, 0.84] | 0.255 [0.20, 0.33] | 0.814 |
| Grammar-model LR: LambdaG (after Nini et al.) | λG, tagged POSNoise | logistic | 0.776 [0.65, 0.89] | 0.682 [0.57, 0.74] | 0.226 [0.18, 0.27] | 0.836 |
| Hybrid system with logistic-regression fusion | Poisson + cosine | fusion | 0.845 [0.78, 0.90] | 0.818 [0.74, 0.86] | 0.295 [0.26, 0.33] | 0.764 |
| Feature-based: Poisson model (after Carne & Ishihara) | Poisson | logistic | 0.854 [0.76, 0.94] | 0.780 [0.67, 0.84] | 0.271 [0.23, 0.31] | 0.788 |
| Feature-based system with overdispersion | Dirichlet-multinomial | logistic | 0.889 [0.85, 0.93] | 0.852 [0.79, 0.89] | 0.316 [0.28, 0.34] | 0.738 |
| Conventional score-based system | character n-grams, cosine | logistic | 0.910 [0.86, 0.95] | 0.809 [0.75, 0.84] | 0.297 [0.26, 0.33] | 0.758 |
| Conventional feature-based system | Poisson, function words | logistic | 0.947 [0.90, 0.99] | 0.905 [0.85, 0.95] | 0.358 [0.32, 0.40] | 0.686 |
| Feature-based system with MVKD | MVKD, 10 function words | logistic | 0.958 [0.93, 0.98] | 0.921 [0.84, 0.97] | 0.376 [0.31, 0.43] | 0.669 |

The eighth preset ("A methodologically problematic system") is blocked by the compatibility rules by design and does not run.

**Single comparisons, measured in the same way** (same seed and split; logistic calibration unless stated):

| Variation | Cllr | Cllr_min | EER |
|---|---|---|---|
| LambdaG with tagger-free POSNoise | 0.796 | 0.723 | 0.243 |
| Carne & Ishihara preset with the Dirichlet-multinomial instead of Poisson | 0.803 | 0.754 | 0.261 |
| MVKD preset with pooled known texts | 0.800 | 0.744 | 0.260 |
| Function words, uncalibrated ("direct"): Poisson | 32.7 | 0.905 | 0.358 |
| Function words, uncalibrated ("direct"): Dirichlet-multinomial | 4.41 | 0.852 | 0.316 |

**Reading the results:**
- **Most differences are within the bootstrap intervals.** With 12 test authors, only the larger gaps (e.g. LambdaG or the Ishihara-style score-based system against MVKD or function-word Poisson) are clearly outside each other's intervals.
- **LambdaG discriminates best** (lowest Cllr_min and EER, highest AUC). The Ishihara-style system has a slightly lower Cllr because it is better calibrated (calibration loss 0.016 against 0.094).
- **Uncalibrated count models are badly overstated.** Allowing for overdispersion (Dirichlet-multinomial) reduces uncalibrated Cllr from 32.7 to 4.4, but calibration is still needed.
- **MVKD needs pooled known material.** With one 500-word known document it is the weakest system. With pooled known texts it is comparable to the others.

These figures depend on the corpus, split and settings above, and should be reported with them.

### Reproducing the table

Run each preset in the tool (Step 1 → preset → Explore) with "Author-level bootstrap intervals" ticked in decision 11. With the defaults the browser should give the same figures (the engine is the same code, and every random choice is seeded); results also export as JSON. The run time is about 1–6 s per preset in a browser, and about 20 s for LambdaG.

---

## References

All are in the app's reference list (`src/kb/references.ts`) and in `reference list.docx`.

- Aitken & Lucy (2004); Brümmer & du Preez (2006); Carne & Ishihara (2020); Fawcett (2006); Ishihara (2021); Klimt & Yang (2004); Martin et al. (1997); Meuwly, Ramos & Haraksim (2017); Morrison (2011, 2013); Morrison et al. (2021); Nini et al. (LambdaG); Tippett et al. (1968); Zadrozny & Elkan (2002).
