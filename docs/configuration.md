# Configuration format (`likelihood-rat/config`, version 1)

A configuration is the single source of truth for an LR system. It is plain JSON. Exporting a configuration and importing it again reproduces the system exactly. With the same data, it also reproduces the results.

```jsonc
{
  "schema": "likelihood-rat/config",
  "version": 1,
  "meta": {
    "id": "…",                 // replaced on import
    "name": "Score-based: bag of words + cosine (after Ishihara 2021)",
    "presetId": "ishihara-score", // optional
    "created": "2026-12-11T…", "modified": "2026-12-11T…"
  },
  "decisions": {               // all 12, keyed by decision id
    "problem":        { "selected": ["verification"], "params": {} },
    "propositions":   { "selected": ["generic"], "params": { "hp": "…", "hd": "…" } },
    "population":     { "selected": ["matched"], "params": { "description": "…" } },
    "features":       { "selected": ["word-ngrams"], "params": { "word.n": 1, "topK": 300 } },
    "representation": { "selected": ["zscore"], "params": {} },
    "confounding":    { "selected": ["fixed-length"], "params": { "length": 500 } },
    "architecture":   { "selected": ["score"], "params": {} },
    "modelling":      { "selected": ["cosine"], "params": {} },
    "estimation":     { "selected": ["logistic"], "params": {} },
    "validation":     { "selected": ["split"], "params": {} },
    "performance":    { "selected": ["cllr", "cllr-min", "eer", "tippett", "bootstrap"], "params": { "bootstrap.reps": 200 } },
    "reporting":      { "selected": ["numeric", "verbal"], "params": {},
                        "note": "Optional justification written by the user." }
  },
  "data": {
    "mode": "empirical",       // "illustrative" | "simulation" | "empirical"
    "corpus": "enron",         // "enron" | "upload" (uploaded texts are never stored in the configuration)
    "seed": 20261211,
    "split": [0.7, 0.2, 0.1],  // training / calibration / test authors; must sum to 1
    "maxDifferentPairs": 6000,
    "simulation": { "authors": 100, "docsPerAuthor": 8, "features": 60, "docLength": 500, "between": 150, "within": 400 },
    "known": "single",         // "single" = one known document; "all" = all of the known author's documents, pooled.
                               // Applies to calibration and test comparisons as well as the case.
    "case": { "source": "test", "questionedAuthor": "…", "questionedDoc": 1, "knownAuthor": "…", "knownDoc": 0 }
  }
}
```

The option and parameter ids are listed in [knowledge-base.md](knowledge-base.md). A missing parameter takes its default value. Parameters whose names begin with `_` are internal. For example, `_textSelection` remembers the text features while simulation mode is on.

A workspace export wraps several configurations:

```json
{ "format": "likelihood-rat/configurations", "version": 1, "exported": "…", "configurations": [ … ] }
```

## Validation on import

Import (`parseConfig`) rejects:
- a wrong `schema`;
- a newer `version`;
- `selected` values that are not lists of strings;
- an unknown data mode;
- a split that does not sum to 1.

Unknown decisions and non-scalar parameters are dropped. Missing decisions are left empty, and the rule engine then reports them as incomplete. Option ids are not checked against the knowledge base at import. An unknown id shows as incomplete or not applicable rather than failing.

## What makes results stale

`computationKey` covers decisions 4–10 (features, representation, confounding, architecture, modelling, estimation, validation), the bootstrap setting of decision 11, and the data specification except the case. Changing any of these invalidates results. These changes do not:
- changing the name, notes, propositions, population or reporting;
- choosing which plots and metrics to show, since they are all derived from the same LRs.

Changing the case re-evaluates only the case. Upgrading from future versions will go through `parseConfig`, which fills defaults for anything missing.
