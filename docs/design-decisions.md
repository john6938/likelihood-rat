# Design decisions

Agreed with the project lead on 2026-12-11 unless stated otherwise.

| Decision | Reason |
|---|---|
| Name **Likelihood-rat** (earlier RatView, Hood-rat), in white, with the subtitle "Exploring likelihood ratio systems for forensic authorship analysis", in which *likelihood rat* is orange | The name is contained in "likelihood-ratio". The remit's working title (PRISM) belongs to a different project. |
| Fully client-side; no server | Privacy: questioned texts never leave the user's machine. Also simple static hosting at jb11.org/likelihood-rat. |
| Five numbered steps (Start, Data, Decisions, Results, Explore) with a first-visit welcome screen (user decision 2026-12-12) | The earlier layout showed about 25 controls at once with no visible order. The steps put them in the order a user needs them. Each step shows only its own views, the data mode moved from the top bar into step 2, and every view can still be opened beside another with the split view. |
| Same look and stack as PRISM | One family of tools: dark jb11 theme, black chrome, orange accent, and the four section colours reused for the four stages. TypeScript + Vite + Vitest, plain DOM, Web Worker. |
| Highly visual, minimal interface | The main audience is non-statisticians. Detail sits in tooltips and the explanation drawer. Every decision and option has two explanations shown together: a lay explanation (plain language) and a technical one (method, computation, formulas and sources). An earlier version had three levels (Intro, Intermediate, Advanced) behind a switch; two explanations shown at once proved simpler, and nothing was lost: the technical explanation holds both former Intermediate and Advanced texts. |
| Enron corpus, not the Telegraph corpus | Copyright: the Enron emails are public. With 120 authors, a 70/20/10 split leaves 12 test authors, which is small; this is mitigated by author-level bootstrap intervals and a rule that says so. |
| 500-word documents, 4–20 per author | Long enough for stable function-word rates; enough documents for same-author pairs; the cap stops prolific authors dominating. |
| Split 70/20/10 by author | Training authors define the vocabulary and population, calibration authors fit the score-to-LR model, and test authors are unseen. The split is by author, never by document, so no author is in two sets. |
| Published presets as defaults: Ishihara score-based, Carne & Ishihara Poisson, Nini LambdaG | Users can choose any preset. Each published preset lists its simplifications and is described as "after", never as a reproduction. LambdaG is *described only*: grammar-model LRs need a tagger and language models that Likelihood-rat does not have. |
| LambdaG classified as feature-based | To be confirmed with Andrea Nini. |
| Verbal scale shown **with** Geoffrey Morrison's criticism | Both appear in the Forensic view. The criticism cites Morrison et al. (2025). The summary is shown without a "draft" label (user decision 2026-12-15) but still has to be checked with Morrison (the project lead will show him the tool). |
| Three data modes, never mixed | Every chart has a badge. Theoretical illustrations inside empirical views keep the Illustrative badge. |
| Statuses: executable, simulation only, described only | The tool can design more than it can run. A system that uses a described-only method cannot be executed, and the interface says so instead of pretending. |
| Results keyed to the configuration | Stale results are greyed and labelled, never shown as current. The pipeline marks stale components with ⟳. |
| Statistics verified against NumPy, SciPy and scikit-learn | So that numbers shown to students and experts can be trusted. |
| References checked by the project lead | All entries were checked on 15 December 2026 (from the project lead's reference list) and are marked `checked: true`. A new entry is marked "to verify" until it is checked. The References dialog shows the list only, without an introductory paragraph. |
| Decision pages framed in the stage colour (user decision 2026-12-15) | The content from the lay explanation to the justification sits in a box outlined in the stage colour (yellow, orange, green, blue), with a thick band on the left. The lay and technical explanation boxes both have the same grey outline, so no other colour competes with the stage colour. |
| TNT logo as the tool's image (user decision 2026-12-15) | One image for the browser tab, the title bar and the loading screen. |
| Hybrid: the Poisson branch reads raw counts | The representation choice applies to the score branch. The rule requiring counts applies only to feature-based systems. |
| Dual-axis charts avoided | The score distributions and the calibration function are two charts, each with one y-axis. |
| Colours | Same-author blue `#3d8fe0` with a solid line; different-author orange `#d98a26` with a dashed line. Checked for colour-vision deficiency on the dark surface. Line style is a second cue. |
