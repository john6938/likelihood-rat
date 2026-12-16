# Compatibility rules

_Generated from `src/rules/rules.ts` by `npm run docs:kb`._

Severity: **hard** = invalid, blocks execution; **soft** = questionable, needs justification; **info** = guidance. Rules check compatibility, not validity: only empirical validation shows whether a system works.

| Rule | Description |
|---|---|
| `poisson-needs-counts` | Count models (Poisson, Dirichlet-multinomial) require non-negative integer counts. (In a hybrid system the count model reads raw counts directly; the representation applies to the score branch.) |
| `architecture-model-match` | Each architecture needs the matching kind of model: feature-level modelling (feature-based), comparison scoring (score-based), or one of each (hybrid). |
| `score-is-not-lr` | A similarity score cannot be used directly as a likelihood ratio. |
| `hybrid-needs-fusion` | A hybrid system needs a fusion procedure. |
| `categorical-not-lr` | A categorical identification is not an LR-based report. |
| `profiling-not-source` | Profiling cannot be evaluated with same-author propositions. |
| `performance-needs-cllr-or-eer` | Evaluation needs at least one numerical metric. |
| `validation-leakage` | Evaluating on calibration data leaks information and gives optimistic results. |
| `poisson-assumptions` | Poisson models assume independence and no overdispersion. |
| `mvkd-continuous` | MVKD assumes continuous, roughly normal measurements. |
| `mvkd-dimensions` | MVKD needs few features compared with the number of training authors. |
| `lambdag-calibration` | λG is an uncalibrated log LR that grows with text length. |
| `lambdag-own-input` | LambdaG reads the texts itself; feature and representation choices do not affect it. |
| `tagger-english` | The part-of-speech tagger is trained on English. |
| `tfidf-function-words` | TF-IDF down-weights features present in most documents, such as function words. |
| `unscaled-distance` | Distances on unstandardised values are dominated by the most frequent features. |
| `counts-length` | Raw counts in score-based comparison depend on text length. |
| `kde-tails` | Kernel density ratios are unreliable in the tails and can be non-monotonic. |
| `gaussian-shape` | Gaussian score models assume symmetric score distributions. |
| `score-typicality` | Score-based systems capture similarity; typicality must come from the population data. |
| `no-confound-control` | Not controlling confounds should be a deliberate, justified choice. |
| `none-exclusive` | "No explicit control" cannot be combined with a control. |
| `topic-features` | Open-class features are sensitive to topic. |
| `convenience-population` | A convenience sample is not an argued relevant population. |
| `closed-set-generic-hd` | Closed-set problems with a population alternative need care. |
| `verbal-scale` | Verbal scales are contested. |
| `posterior-role` | Posterior probabilities belong to the trier of fact. |
| `no-cllr` | EER without Cllr ignores calibration. |
| `small-test-set` | Few test authors give imprecise performance estimates. |
| `short-texts` | Short texts give weak and unstable evidence. |
| `compatibility-not-validity` | Always shown: compatibility is not validity. |
