# Likelihood-rat: technology stack

A summary of how Likelihood-rat is built, for describing the software in a paper. All version numbers are those installed for version 0.9.0 (16 December 2026). Live site: https://jb11.org/likelihood-rat/. Source code: https://github.com/john6938/likelihood-rat.

## 1. Architecture in brief

Likelihood-rat is a **static, client-side web application**. Everything runs in the user's browser: text processing, feature extraction, model fitting, calibration, validation and charting.
- **No server-side code.** The web server only delivers static files.
- **No requests to other sites.** The application loads only its own files from its own folder, including the built-in corpus.
- **Uploaded texts never leave the browser.** They are held in memory only and are neither stored nor transmitted.
- **Configurations are stored locally.** They are saved in the browser's `localStorage`, and the user can export them as JSON files.

This design makes the tool easy to host anywhere, and it means that confidential case texts can be analysed without uploading them to a third party.

The application has three layers:

| Layer | Role | Location |
|---|---|---|
| Knowledge base and rules | The 12 methodological decisions, their options, explanations, formulas and references; 31 compatibility rules | `src/kb/`, `src/rules/` |
| Computation engine | Pure functions for the statistics; one function that runs a whole configured system | `src/compute/`, `src/engine/` |
| Interface | State store, five-step workflow, eight synchronised views, dialogs, charts | `src/app/`, `src/views/`, `src/ui/` |

The computation runs in a **Web Worker** (a background thread), so the interface stays responsive during a run. The worker receives the configuration and the data, reports progress, and returns the full result. A newer change to the configuration cancels an older run.

## 2. Languages and runtime

| Item | Version | Notes |
|---|---|---|
| TypeScript | 7.0.2 | Strict mode, with no unused locals or parameters. The compiler is used only for type checking; it emits no code. |
| JavaScript target | ES2022 | Runs in current versions of Chrome, Edge, Firefox and Safari. |
| Node.js (development only) | 24.14.0 | Version 20 or later is required to build. Not needed to run the application. |
| Python (data preparation and test references only) | 3.12.3 | Not part of the application. |

## 3. Libraries

Likelihood-rat has **three runtime dependencies**. Everything else (statistics, language models, charts, interface) is written for the project.

| Library | Version | Licence | Used for |
|---|---|---|---|
| KaTeX | 0.19.1 | MIT | Typesetting the formulas (LaTeX to HTML and MathML), bundled so that no external request is made |
| fflate | 0.8.4 | MIT | Reading uploaded zip files in the browser |
| winkNLP (`wink-nlp`) with `wink-eng-lite-web-model` | 2.4.0 and 1.8.1 | MIT | Part-of-speech tagging (Universal POS tags) for POS n-grams and LambdaG. Loaded only when a configuration needs it, inside the worker (3.8 MB, 1.0 MB compressed) |

Development tools:

| Tool | Version | Licence | Used for |
|---|---|---|---|
| Vite | 8.4.2 | MIT | Development server and production build (bundling, hashing, worker bundling) |
| Vitest | 5.1.2 | MIT | Unit and integration tests |
| jsdom | 29.1.1 | MIT | Simulated browser environment for the state-store tests |
| Rolldown | 1.4.0 | MIT | Bundling the script that generates the knowledge-base documentation |
| Playwright (core), Chromium headless shell | — | Apache-2.0 | End-to-end checks of the running application in a headless browser (run manually during development; not a project dependency) |

No interface framework is used (such as React or Vue). The interface is built from plain DOM elements with a small helper function (`h`/`s` in `src/ui/dom.ts`). A single state store re-renders every view after each change, preserving focus and scroll positions. This keeps the bundle small and the code free of framework-specific concepts.

## 4. Computation

All statistical functions are implemented in TypeScript as pure functions: the same inputs always give the same outputs.

**Text processing and features** (`src/compute/text.ts`, `represent.ts`):
- character n-grams (n = 1–6);
- word n-grams (unigrams, bigrams, trigrams);
- function words;
- punctuation;
- part-of-speech n-grams (n = 1–3), tagged in the browser by winkNLP;
- confound control by fixed text length, and topic masking by text distortion after Stamatatos (2017);
- representations: raw counts, relative frequencies, TF-IDF, z-scores, presence/absence. Every representation is fitted on the training authors only.

**Models** (`poisson.ts`, `dirichlet.ts`, `mvkd.ts`, `lambdag.ts`, `posnoise.ts`, `score.ts`):
- feature-based: a Poisson model with shrinkage towards population rates (after Carne & Ishihara 2020);
- feature-based: a Dirichlet-multinomial model, which allows for overdispersion. Each feature type is one multinomial with an “other” bin; the precision of each type is fitted by maximum likelihood (Newton's method on ln s, after Minka 2000);
- feature-based: multivariate kernel density (MVKD; Aitken & Lucy 2004) on a fixed set of the p most frequent features, with in-house Cholesky factorisation and log-sum-exp;
- feature-based: LambdaG (after Nini et al. 2024). Texts are reduced to grammar by POSNoise (with the tagger, or tagger-free), split into sentences, and modelled by order-N n-gram language models with interpolated Kneser-Ney smoothing, compiled into flat hash tables. λG compares the known author's model with r reference models fitted to samples of training sentences. Reference samples are matched to the known material's size on a geometric grid (within about ±11%), so that each questioned text's reference part is computed once per size;
- score-based: cosine similarity, Euclidean distance and Manhattan distance;
- hybrid: a feature-based and a score-based subsystem combined by logistic-regression fusion.

**LR estimation and calibration** (`calibrate.ts`):
- logistic-regression calibration and fusion, with equal class weights, fitted by Newton–Raphson (iteratively reweighted least squares) with a negligible ridge penalty (10⁻⁶) for numerical stability;
- kernel density ratio, with Scott's rule bandwidth (as in SciPy's `gaussian_kde`) and an adjustable multiplier;
- Gaussian density ratio;
- the model output used directly as the LR;
- pool-adjacent-violators (isotonic) regression, implemented and tested but not yet offered as an option.

**Validation and performance** (`metrics.ts`):
- author-disjoint training / calibration / test split (default 70/20/10), from a recorded seed;
- validation comparisons that match the case design: one known document, or all of the known author's documents pooled;
- Cllr, Cllr min (via pool-adjacent-violators) and calibration loss (Brümmer & du Preez 2006);
- equal error rate, Tippett, DET and ROC curves;
- 95% intervals from an author-level bootstrap. Authors, not comparisons, are resampled, because comparisons that share an author are not independent.
- **Closed-set attribution:** the questioned document is compared with every test author, giving one LR per candidate, a ranking, and probabilities under equal priors. Validation reports accuracy, log-loss in bits, and a confusion matrix.

**Reproducibility.**
- Every random step uses a seeded pseudo-random number generator (mulberry32). The seed is recorded in the configuration, so a configuration plus its data always reproduces the same numbers.
- Simulated data use Dirichlet author and document profiles drawn with the Marsaglia & Tsang (2000) gamma sampler, and Poisson counts.
- A result is stored under a key made from every setting that affects the computation, so the interface never presents a result that belongs to an earlier configuration.

## 5. Verification

Each statistical function is tested against values computed independently in Python, by library code or by a direct transcription of the published formula, never by porting Likelihood-rat's code (`scripts/reference_values.py`, `tests/reference/values.json`). Reference environment: Python 3.12.3, NumPy 2.5.5, SciPy 1.18.1, scikit-learn 1.10.0.

| Likelihood-rat function | Independent reference |
|---|---|
| Logistic-regression calibration | scikit-learn `LogisticRegression` (unpenalised, balanced class weights) |
| TF-IDF | scikit-learn `TfidfTransformer` |
| Pool-adjacent-violators | scikit-learn `IsotonicRegression` |
| ROC curve and EER | scikit-learn `roc_curve` |
| Kernel density and Gaussian densities | SciPy |
| Poisson log-probability | SciPy |
| Dirichlet-multinomial log-probability, and the fitted precision | SciPy `dirichlet_multinomial` and `minimize_scalar` |
| MVKD | Aitken & Lucy's (2004) factored formula, with SciPy `multivariate_normal` (the TypeScript uses an equivalent joint form) |
| Kneser-Ney language models and λG | a direct Python transcription of the equations in Nini et al. (2024), with explicit n-gram counts |
| Cllr and Cllr min | NumPy implementation of the published formulas |

The test suite (Vitest) has 130 tests in six files:
- **statistical functions** against the reference values;
- **LambdaG**: language models and λG against the reference values, POSNoise, part-of-speech features, and runs with both forms of POSNoise, closed-set attribution and a hybrid system;
- **Dirichlet-multinomial and MVKD** against the reference values, and runs of both on Enron (pooled known texts, closed-set attribution, a hybrid system);
- **end-to-end runs** of the executable presets on the Enron corpus and on simulated data. These check reproducibility, author-disjoint splits, detection of leakage, pooled known material and closed-set attribution;
- **the knowledge base and rules**: every option has a lay and a technical explanation and cites only references that exist;
- **the state store**: history, undo and redo, results going stale, the workflow steps, and reading files and saved workspaces from earlier versions of the tool.

The deployed application was also checked end to end in a headless browser.

## 6. Data

**Built-in corpus.** Enron sent email (CMU Enron Email Dataset, release of 7 May 2015; Klimt & Yang 2004), prepared by `scripts/build_enron.py`, which uses the Python standard library only.
- The script reads each mailbox owner's sent folders and keeps only the owner's own messages.
- It removes quoted and forwarded text, short messages and duplicates.
- It masks email addresses, URLs and phone numbers.
- It joins each author's emails in date order and cuts them into 500-word documents, keeping 4–20 per author.
- Result: 120 authors and 1,843 documents. Of 125,683 emails read, 67,269 were kept.
- The corpus file is 5.4 MB, or 1.95 MB compressed. The browser downloads it only when it is needed.

**User corpora.** Users can upload their own texts as:
- a folder of per-author sub-folders;
- a zip file;
- text files named by author;
- a CSV or TSV table.

Parsing happens entirely in the browser.

## 7. Interface and visualisation

- **A five-step workflow**, shown as a numbered strip under the title bar: 1 Start (a published, conventional or blank configuration), 2 Data (data mode, corpus, validation split and case), 3 Decisions (the twelve decisions, with compatibility feedback), 4 Results (Evaluation and Forensic views) and 5 Explore (the remaining views, Compare and Export). Each step shows its state and only its own views; a welcome screen on the first visit offers three ways in.
- **Eight synchronised views** of the same configured system, grouped by step: Decision, Pipeline, Linguistic, Mathematical, Statistical, Evaluation, Forensic and Implementation. Any two can be shown side by side, and a Compare mode sets two configurations against each other.
- **Charts** are hand-written SVG, with no charting library. Each chart has:
  - a badge showing its data mode (Illustrative, Simulated or Empirical);
  - a caption;
  - a table view of the data behind it;
  - an SVG download.
- **Colours for same-author and different-author results** were checked for colour-vision deficiency, and a line-style difference is always used as a second cue.
- **Accessibility:**
  - keyboard navigation and ARIA roles and labels;
  - status shown as text as well as icons;
  - support for reduced motion and Windows forced-colours (high-contrast) mode.
- **Exports:**
  - methods text (Markdown, in three sections: proposed, configured, executed);
  - formulas (LaTeX);
  - comparison-level results (CSV);
  - references (APA 7th edition, with DOI links);
  - configurations (JSON).

## 8. Build and deployment

- `npm run build` type-checks the code, then produces a static `dist/` folder: 68 files, 11 MB in total, most of it fonts, the corpus and the tagger.
- The main script is 652 kB (210 kB compressed), the worker script 106 kB (36 kB compressed), the tagger 3.8 MB (1.0 MB compressed, loaded only when needed), and the stylesheet 66 kB (16 kB compressed).
- File names carry content hashes, so browsers never use an outdated file.
- Vite's relative base path (`./`) lets the build run from any folder.
- **Hosting:** an Apache web server (GoDaddy shared hosting), in the folder `public_html/likelihood-rat/`, uploaded by FTPS (FTP over TLS).
- An `.htaccess` file in that folder sets content types, compresses text and JSON, sets cache lifetimes and turns off directory listings.
- **Source code:** Git, hosted on GitHub.

## 9. Suggested description for a paper

> Likelihood-rat is a browser-based workspace for designing, running and evaluating likelihood-ratio (LR) systems for forensic authorship analysis. It guides users through five steps (choosing a starting point, choosing the data, making twelve methodological decisions, inspecting the results, and exploring the system from eight perspectives), with compatibility feedback at each decision. It is a static client-side application written in TypeScript (7.0) and built with Vite (8.4); all computation runs in the user's browser, in a background Web Worker, so that no text is transmitted to a server. Apart from KaTeX (formula typesetting), fflate (zip parsing) and winkNLP (part-of-speech tagging), every component, including feature extraction, Poisson, LambdaG (Kneser-Ney grammar models) and score-based models, logistic-regression, kernel-density and Gaussian calibration, Cllr, Cllr_min, EER, Tippett, DET and ROC analysis, and an author-level bootstrap, was implemented for the project, and each statistical function was verified against independent reference values computed with NumPy, SciPy and scikit-learn. Every random step uses a recorded seed, so any configuration reproduces its results exactly. The built-in validation corpus is derived from the sent email of 120 Enron employees (1,843 documents of 500 words); users can also upload their own corpora, which remain in the browser. The tool is available at https://jb11.org/likelihood-rat/ and its source code at https://github.com/john6938/likelihood-rat.

Adjust the version numbers if the software is updated before submission. `package.json` and `package-lock.json` record the exact versions used to build any given release.
