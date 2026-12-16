# Likelihood-rat developer guide

## Stack

The stack is the same as PRISM's:
- TypeScript (strict);
- Vite (build and dev server; `base: './'` so the build runs from any folder);
- Vitest (tests);
- plain DOM through a small hyperscript helper (`h`, `s` in `src/ui/dom.ts`); there is no framework;
- a Web Worker for computation;
- KaTeX for equations, fflate for zip uploads, and winkNLP for part-of-speech tagging (loaded on demand in the worker; see `src/compute/tagger.ts`).

There is no server code.

```
npm install
npm run dev        # http://localhost:5173
npm test           # 114 tests
npm run build      # typecheck + production build in dist/
npm run docs:kb    # regenerate docs/knowledge-base.md and docs/rules.md
npm run corpus     # rebuild public/corpus/enron.json from corpus-raw/ (see corpus.md)
npm run reference  # recompute tests/reference/values.json with numpy/scipy/scikit-learn
```

`npm run reference` needs a Python venv at `~/.venvs/hood-rat-ref` with numpy, scipy and scikit-learn.

## Architecture

```
src/
  config/     schema.ts    the configuration: the single source of truth (format: docs/configuration.md)
              presets.ts   published, conventional and problematic presets
  kb/         decisions.ts the 12 decisions, their options, explanations, formulas, parameters
              references.ts, concepts.ts (verbal scale, Morrison criticism, glossary), params.ts
  rules/      engine.ts    assess(config) → findings, per-decision status, blockers
              rules.ts     the compatibility rules (hard / soft / info)
  pipeline/   generate.ts  config → nodes and edges in four lanes; node signatures for staleness
  compute/    the statistics, all pure functions, each tested against reference values
  engine/     experiment.ts  split → features → representation → model → calibration → validation → case
              simulate.ts    synthetic corpora
  worker/     run.worker.ts  runs experiments off the main thread
  corpus/     builtin.ts (Enron), upload.ts (parsing and limits)
  app/        store.ts     state, actions, undo/redo, derived assessment and pipeline, result keys
              runner.ts    store ↔ worker; cancels superseded runs
              persist.ts   local storage and import/export; export.ts: methods, equations, CSV, references
              ui.ts        dialog and drawer state
  views/      one file per view, plus compare.ts, context.ts (shared view context and banners), model.ts
  ui/         shell.ts (top bar, step strip, Start and Data pages, sidebar, tabs, inspector), dialogs.ts, charts.ts, math.ts, tooltip.ts, dom.ts
  main.ts     render loop
```

### Data flow

1. Every change goes through an action in `store.ts`, such as `choose`, `setParam` or `setData`. The action clones the active configuration, applies the change, pushes the previous version onto the undo stack, saves, notifies and schedules a run.
2. `notify()` batches into one microtask. `main.ts` then re-renders the whole interface from the store.
   - Scroll positions and keyboard focus are restored.
   - A slider being dragged is never detached: `patchAround` replaces everything except it and its ancestors.
3. `derived()` memoises `assess(config)` and `generatePipeline(config)` for each configuration object.
4. Results are stored with `computationKey(config)`, which covers decisions 4–10, the bootstrap setting and the data specification. `result()` reports `current` only when the keys match. Views show stale results greyed, behind a banner.
5. `runner.ts` sends the configuration and data to the worker, which posts progress and the result. A newer run terminates an older one.

### Adding an option

1. Add an `OptionDef` to the decision in `src/kb/decisions.ts` with:
   - id, name, short description;
   - `explain`: a `lay` explanation (plain language) and `technical` paragraphs (method, computation, formulas, sources);
   - `status`;
   - optionally formula, params, assumptions, pros and cons, refs, `io` and `notApplicable`.
2. If it is executable, implement it:
   - add the computation in `src/compute/` with a test against an independent reference;
   - wire it into `src/engine/experiment.ts`;
   - add pipeline nodes or labels in `src/pipeline/generate.ts`;
   - add the source mapping in `src/views/implementation.ts` (`FUNCS`).
3. Add rules if the option interacts with others.
4. Run `npm test` and `npm run docs:kb`.

The knowledge-base tests check that every decision and option has a lay and a technical explanation and only cites references that exist.

References live in `src/kb/references.ts` as structured fields (kind, authors, journal or book, volume, issue, pages, publisher, DOI or URL, optional free copy) and are formatted in APA 7 by `apaSegments`/`formatReference`. Cite a work in knowledge-base prose as “Surname (year)”, “Surname & Surname year” or “Surname et al. year”: `findCitations` recognises the citation and `prose()` (in `src/ui/cite.ts`) renders it as a link to the References page. A group author can give a short citation name (`cite: 'ENFSI'`). A test lists the expected matches.

### Adding a rule

Add a `Rule` to `src/rules/rules.ts`: `id`, `description`, and `check(config)` returning findings or `null`. A finding has:
- `severity`, `decisions`, `options`, `title` and `message`;
- optionally a `suggestion` (decision and option) that the interface offers as a one-click fix.

Hard findings block execution. The rules tests check that every suggestion names a real option and removes the finding it addresses.

### Adding a view

Write `renderX(c: ViewCtx): HTMLElement` in `src/views/` and register it in `VIEWS` (`store.ts`) and `RENDER` (`main.ts`).
- Use `resultBanner` and `staleWrap` from `context.ts` for anything that depends on results.
- Use `figure()` and `modeBadge()` from `charts.ts` for every chart, so each one carries its data-mode badge, a table view and an SVG download.

## Statistics and verification

Each function in `src/compute/` is tested against values computed independently (`scripts/reference_values.py`):

| Function | Reference |
|---|---|
| logistic regression | scikit-learn `LogisticRegression` (unpenalised, balanced) |
| TF-IDF | scikit-learn `TfidfTransformer` |
| PAV | scikit-learn `IsotonicRegression` |
| ROC and EER | scikit-learn `roc_curve` |
| KDE and Gaussian | scipy |
| Poisson log-pmf | scipy |
| Dirichlet-multinomial | scipy `dirichlet_multinomial`; precision fitted with `minimize_scalar` |
| MVKD | the factored formula of Aitken & Lucy (2004), with scipy `multivariate_normal` |
| Cllr and Cllr min | numpy implementations of the published formulas (Brümmer & du Preez 2006) |

`tests/engine.test.ts` checks:
- author-disjoint splits;
- pair construction;
- reproducibility from the seed;
- detection of leakage;
- that the executable presets run on Enron and on simulated data;
- that a described-only method blocks execution.

`tests/featuremodels.test.ts` checks the Dirichlet-multinomial and MVKD models against those values, and runs both on Enron.

`tests/lambdag.test.ts` checks the Kneser-Ney models and λG against a Python transcription of the paper's equations, POSNoise, POS n-grams, and LambdaG runs (both POSNoise forms, closed-set, pooled, hybrid).

winkNLP learns unseen words as it reads, so a text's tokens can depend on the texts read before it. The engine therefore takes a tagger *factory* (`EngineTools.tagger`) and makes a new tagger for each run, and it keeps the tags of test-set and case texts from that first pass instead of tagging them again.

## Charts

Charts are hand-written SVG (`src/ui/charts.ts`).
- Same-author = `#3d8fe0`, solid line. Different-author = `#d98a26`, dashed line. Both were checked for colour-vision deficiency on the dark surface `#2e2e2e`. The line style is a second cue, so identity never rests on colour alone.
- Charts have one y-axis.
- Every chart has a legend or direct labels, a caption, a Table toggle and an SVG export.
