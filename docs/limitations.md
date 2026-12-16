# Limitations and outstanding tasks

## To verify (project lead)

- [x] **All references** in `src/kb/references.ts` (listed in [knowledge-base.md](knowledge-base.md)): checked by the project lead on 15 December 2026, all marked `checked: true`. New entries start as "to verify".
- [ ] **Morrison's criticism of verbal scales** (`VERBAL_CRITICISM` in `src/kb/concepts.ts`): a draft summary in five points, plus a counterpoint. It now cites Morrison et al. (2025), "What is the best way to present likelihood ratios?" (key `morrison2025`). The summary itself still needs to be shown to Geoffrey Morrison.
- [ ] **LambdaG**: now executable (16 December 2026), classified as feature-based. Confirm the classification with Andrea Nini, and check the description, formulas and the simplifications listed in the preset.
- [ ] **New references** (marked "to verify"): Halvani & Graner (2021, POSNoise), Kneser & Ney (1995), Chen & Goodman (1999).
- [ ] **Published presets**: check the summaries and listed simplifications against Ishihara (2021), Carne & Ishihara (2020) and Nini et al. (2024). These could also be confirmed with Shunichi Ishihara and Andrea Nini.
- [ ] **ENFSI verbal bands** (`ENFSI_BANDS`): check the wording against ENFSI (2015).

## Open decisions (project lead)

- [x] **LambdaG implementation**: both forms of POSNoise, with winkNLP as the tagger (default) and tagger-free (16 December 2026).
- [ ] **Dirichlet-multinomial model**: add it or not.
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
  | Models | the Poisson model, LambdaG; cosine, Euclidean and Manhattan scores |
  | LR estimation | direct, logistic regression, KDE, Gaussian, fusion |
  | Validation | author-disjoint split, same data (for demonstration) |

  Everything else is described only. This includes the Dirichlet-multinomial and other overdispersed models, cross-validation, and closed- or open-set problems.
- **One questioned and one known document per comparison.** Known texts are not pooled across documents.
- **Background statistics.** The population is the set of training authors' documents. No separate background corpus is selected.
- **Poisson model.** It assumes independent features and no overdispersion. Real counts are overdispersed, so LRs are overstated before calibration; the rule `poisson-assumptions` says so.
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

- Add cross-validation and multiple known documents per comparison.
- Add a Dirichlet-multinomial model (feature-based, overdispersed).
- Add ECE plots (Ramos et al.).
- Allow the background population to be chosen separately from the training authors.
- Add guided walkthroughs ("tours") for teaching.
