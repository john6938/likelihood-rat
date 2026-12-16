# Limitations and outstanding tasks

## To verify (project lead)

- [x] **All references** in `src/kb/references.ts` (listed in [knowledge-base.md](knowledge-base.md)): checked by the project lead on 15 December 2026, all marked `checked: true`. New entries start as "to verify".
- [ ] **Morrison's criticism of verbal scales** (`VERBAL_CRITICISM` in `src/kb/concepts.ts`): a draft summary in five points, plus a counterpoint. It now cites Morrison et al. (2025), "What is the best way to present likelihood ratios?" (key `morrison2025`). The summary itself still needs to be shown to Geoffrey Morrison.
- [ ] **LambdaG**: now executable (16 December 2026), classified as feature-based. Confirm the classification with Andrea Nini, and check the description, formulas and the simplifications listed in the preset.
- [x] **New references**: Halvani & Graner (2021), Kneser & Ney (1995), Chen & Goodman (1999), Minka (2000) and Madsen et al. (2005) checked by the project lead on 16 December 2026; all references are now marked `checked: true`.
- [ ] **Dirichlet-multinomial and MVKD**: now executable (16 December 2026). Check the descriptions and formulas, and the two new conventional presets.
- [ ] **Published presets**: check the summaries and listed simplifications against Ishihara (2021), Carne & Ishihara (2020) and Nini et al. (2024). These could also be confirmed with Shunichi Ishihara and Andrea Nini.
- [ ] **ENFSI verbal bands** (`ENFSI_BANDS`): check the wording against ENFSI (2015).

## Open decisions (project lead)

- [x] **LambdaG implementation**: both forms of POSNoise, with winkNLP as the tagger (default) and tagger-free (16 December 2026).
- [x] **Dirichlet-multinomial model**: added, with fixed-set MVKD (16 December 2026).
- [ ] **MVKD feature set**: fixed (the p most frequent features). PCA is a possible alternative (see Possible next steps).
- [x] **Relabel "Character n"**: renamed "n-gram length" (16 December 2026).
- [ ] **Old builds** at jb11.org/ratview and jb11.org/hood-rat: the project lead will delete them.
- [x] **`reference list.docx`**: kept out of Git (`.gitignore`), and kept up to date with every reference the app cites (16 December 2026). New entries are in red until checked.
- [ ] **`docs/tech-stack.md`**: update the version, date and sizes again if the software changes before the paper is submitted (last updated for v0.9.0, 16 December 2026).

## Methodological limitations

- **Executable methods:**

  | Area | Executable options |
  |---|---|
  | Features | character n-grams, word n-grams, function words, punctuation, part-of-speech n-grams |
  | Representations | counts, relative frequencies, binary, TF-IDF, z-scores |
  | Confound control | fixed text length, topic masking |
  | Models | the Poisson, Dirichlet-multinomial and MVKD models, LambdaG; cosine, Euclidean and Manhattan scores |
  | LR estimation | direct, logistic regression, KDE, Gaussian, fusion |
  | Validation | author-disjoint split, same data (for demonstration) |

  Everything else is described only. This includes negative-binomial and other count models, and cross-validation.
- **Known material.** By default each comparison uses one known document. Known texts can be pooled (all of the author's other documents); the pooled text is then treated as one text, except by MVKD, which uses the mean of the document vectors.
- **Background statistics.** The population is the set of training authors' documents. No separate background corpus is selected.
- **Poisson model.** It assumes independent features and no overdispersion. Real counts are overdispersed, so LRs are overstated before calibration; the rule `poisson-assumptions` says so.
- **Dirichlet-multinomial model.** Allows for overdispersion, with one precision per feature type, so every feature of a type is assumed equally bursty. Feature types are still independent. Its uncalibrated LRs are less extreme than Poisson's but still overstated on Enron (direct Cllr 4.4 for function words, against 32.7 for Poisson); a known-text weight c below 1 reduces this.
- **MVKD.** Uses a fixed set of the p most frequent features (default 10), because the covariance matrices need far fewer features than training authors. Rare features are left out, and rates are only roughly normal. On Enron, MVKD on one known document is weak (Cllr about 0.96); with pooled known texts it is clearly better (about 0.80).
- **LambdaG.** A simplified implementation after Nini et al. (2024); the preset lists every simplification. In particular:
  - POSNoise is approximated (see design-decisions.md);
  - reference samples match the known size to within about ±11%;
  - r = 30 by default;
  - the reference population is the training authors.
  A run of the preset takes about 20 seconds on Enron, and longer with pooled known texts.
- **Tagger.** winkNLP was trained on edited English, not email, and it learns unseen words as it reads. A new tagger is made for each run and texts are read in a fixed order, so results are reproducible. Results can still change slightly if the corpus changes, even for texts that did not change.
- **Pairs.** All same-author pairs are used. Different-author pairs are sampled up to a cap. Pairs that share an author are not independent: bootstrap intervals resample authors for that reason, but the metrics themselves treat pairs as independent.
- **Calibration** uses all calibration pairs, weighted so that the two classes count equally. Regularisation is minimal (ridge 1e-6).
- **Case evaluation** uses the system fitted on the training and calibration authors. With "two test documents", the truth is known and shown as a teaching note.
- **Validity.** Compatibility rules do not establish validity. Likelihood-rat is a teaching and research tool. It has not been validated for casework, and its results must not be used as evidence.

## Corpus limitations

See [corpus.md](corpus.md): register, topic confound, residual quoted text, concatenated documents and the small test set.

## Interface

- History is kept for the session only. Configurations persist in local storage; uploaded texts never do.
- The whole interface re-renders on each change. This is fast at current sizes, but uploads with very large vocabularies may feel slower.
- Charts are SVG. Very large test sets (more than about 50,000 pairs) would make the Table view long.

## Possible next steps

- Add cross-validation.
- MVKD with PCA: reduce the vocabulary to its first p principal components, fitted on the training texts only, instead of using the p most frequent features. This keeps information from more features; the components are harder to interpret.
- Add ECE plots (Ramos et al.).
- Allow the background population to be chosen separately from the training authors.
- Add guided walkthroughs ("tours") for teaching.
