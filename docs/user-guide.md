# Likelihood-rat user guide

Likelihood-rat (from "likelihood-**rat**io") helps you build, inspect, compare and run likelihood-ratio (LR) systems for forensic authorship analysis. It is a teaching and research tool, not a validated casework system.

It runs entirely in your browser. Texts you upload or paste are held in memory only and are never sent anywhere. Configurations (not texts) are saved in your browser's local storage.

## The idea in one paragraph

An LR answers one question: *how much more probable is the linguistic evidence if the same person wrote the questioned and known texts (Hp) than if someone else from a relevant population wrote it (Hd)?* An LR of 10 means the evidence is ten times more probable under Hp. It is **not** the probability that the suspect wrote the text: that would also need prior odds, which belong to the court. Building an LR system means making twelve methodological decisions, and every one of them changes the result.

## Screen layout

- **Top bar**:
  - the configuration menu (switch, new from a preset, duplicate, rename, history, import, delete);
  - the data mode (Illustrative, Simulated, Empirical);
  - undo and redo;
  - Compare, Data, Export and Save;
  - the **?** help button.
- **Left sidebar**: the twelve decisions in four coloured stages: Conceptualisation (yellow), Representation (orange), Computation (green) and Evaluation (blue). Each decision shows its status as an icon *and* text for screen readers:
  - ✓ complete;
  - ⚠ caution;
  - ✕ incompatible;
  - ↻ needs review.
- **Decision overview**: the Decision view opens on an overview of all twelve decisions, framed by the four stages. Each stage has a short description; each decision shows its question, what is chosen and its status, and links to its page. Return to the overview with **Overview of all decisions** at the top of the sidebar, the **All decisions** link above each decision, or **Overview** on decision 1.
- **Explanations**: each decision shows a **Lay explanation** (plain language) and, below it, a **Technical explanation** (method, computation, formulas and sources). There is no level switch: both are always shown.
- **View tabs**: eight views of the same system. Choose **+ view** in the selector next to the tabs to show two views side by side.
- **Selected strip**: the current selection, with **Inspect in** links to the other views that show it.
- **Explanation drawer**: opens from the ⓘ button on any option and shows its full knowledge-base entry (lay and technical explanation, formula, assumptions, advantages, limitations), with references.
- **Citations and the References page**: every author–year citation in the interface (for example “Ishihara (2017)”) is a link. It opens the References page (also in the footer of the sidebar) at that work, highlighted. The page lists every work in APA (7th edition) style, with a link to the work itself through its DOI where it has one, otherwise to the publisher or archive; “free copy” marks an openly available version.

## Data modes: never confused

| Mode | What you see | Badge |
|---|---|---|
| Illustrative | Invented numbers that explain a concept. Nothing is computed. | ILLUSTRATIVE |
| Simulated | Results computed from synthetic authors generated under assumptions you set (Data → Simulation settings). | SIMULATED |
| Empirical | Results computed from real texts (the built-in Enron corpus or your own) with the implemented methods. | EMPIRICAL |

Every chart carries its badge. Theoretical illustrations inside an empirical view, such as the typicality heatmap, keep the ILLUSTRATIVE badge.

## Building a system

1. A first visit starts with a blank configuration: no decisions made (0/3 in every stage), so nothing can run until each required decision is made. Work through the decisions from the overview, or start from a preset instead (configuration menu → New from a preset), for example the score-based system after Ishihara (2021). Published presets list their simplifications; **Blank configuration** in the same list starts again from scratch.
2. Work through the decisions in the sidebar. Each option shows its implementation status:
   - **Executable**: implemented and tested.
   - **Simulation only**: runs on synthetic data only.
   - **Described only**: explained but not implemented. You can design a system that uses it, but you cannot run it.
3. Read the feedback under the options:
   - **Incompatible** (red) blocks execution and usually offers a one-click fix.
   - **Caution** (amber) needs a justification: write one in *Add a justification*.
   - **Guidance** (blue) is information only.
   - "Compatible" does not mean valid: only validation shows whether a system works.
4. When the system can be executed, results are computed automatically about half a second after each change. The status next to the tabs says *Computing*, *Results up to date*, *Results out of date* or *Not executable*. Out-of-date results are greyed and labelled; they are never shown as current.

## The eight views

| View | Shows |
|---|---|
| Decision | The current decision: options, parameters, feedback, justification note. |
| Pipeline | The computational system as four lanes (development, calibration, validation, case). Components that learn from data are outlined; dashed boxes cannot run; red ✕ arrows are invalid data flows; ⟳ marks out-of-date components. Select a component to inspect it. |
| Linguistic | The questioned and known texts with the selected feature highlighted; feature rates against the population; how typical the feature is; how text becomes a vector. |
| Mathematical | The formulas of the selected methods (labelled *general formulation*), what each symbol means, and this case worked through step by step. |
| Statistical | Same-author and different-author distributions, the calibration function that turns a score into an LR, and why typicality matters as well as similarity: in Illustrative mode a theoretical heatmap; with data, every feature of the case texts plotted by its rate in the questioned and known text and coloured by whether it supports the same or a different author. |
| Evaluation | Cllr, Cllr min, calibration loss and EER with bootstrap intervals; Tippett, DET and ROC plots; a control that stretches or shifts all the LRs to show that calibration and discrimination are different things. |
| Forensic | The propositions, the case LR on a log scale with the ENFSI verbal bands, what the LR does *not* say, the case against verbal scales, prior odds as a natural-frequency illustration, reliability and limitations. |
| Implementation | Pseudocode and the actual tested source for each component, an illustrative Python sketch, intermediate results and the configuration JSON. |

## Data

Open **Data** to:
- choose the corpus: built-in Enron, or your own (see below);
- set the author split (default 70/20/10 for training, calibration and test) and the random seed (the same seed reproduces the same results);
- set the maximum number of different-author pairs;
- choose the case: two documents from the test authors, or your own questioned and known texts pasted in. The questioned text and the known text each have their own row, with an author and a document. Only the test authors are offered, because the others were used to build and calibrate the system. Documents are numbered in date order.

The known document list starts with **All documents (pooled)**. Choosing it compares the questioned document with all of the known author's documents, pooled into one known text. When the questioned document is the same author's, it is left out of the pool. Choosing a numbered document goes back to one known document. With **Your own texts** (and in simulation mode) the same choice is a **Known material** switch.

This choice applies to every comparison, not only the case: the calibration and test comparisons are made the same way, so the validation results (Cllr, EER, Tippett plots) describe the kind of comparison made in the case. Pooling more known text usually gives stronger, better-calibrated LRs. On Enron, with the Ishihara bag-of-words preset, Cllr falls from about 0.76 to about 0.34.

**Closed-set attribution** (decision 1) compares the questioned text with every test author, the candidates, each represented by one document or by all their other documents, as set here. The Forensic view ranks the candidates, with each one's LR against the population and its probability if the author is one of them and all were equally likely beforehand. The Evaluation view attributes every test document in turn and reports accuracy, log-loss and a confusion matrix. The probabilities are exact for a feature-based model with LRs used directly, and approximate otherwise.

Nothing changes while you edit: press **Apply** to use the new settings, which then recompute and are recorded in the history (so they can be undone). **Discard** or closing the dialog drops the changes.

**Uploading your own corpus.** Accepted:
- a folder with one sub-folder per author holding `.txt` files;
- a zip of such a folder;
- several `.txt` files named `Author_anything.txt`, or accompanied by a `manifest.csv` with columns `file,author`;
- one `.csv` or `.tsv` file with columns `author,text`.

Requirements and limits:
- plain UTF-8 text;
- at most 50 MB in total, 5,000 files and 2 MB per file;
- each author needs at least 2 texts, and about 20 or more authors are needed for meaningful calibration.

`truth.txt` files are ignored. Clear the corpus with **Clear** or by closing the tab.

## Comparing systems

Press **Compare**. Configuration A is the active one; choose B from the list. You see:
- which decisions differ;
- both pipelines with the differing components highlighted;
- warnings and formulas that differ;
- the performance of each system.

A banner lists any reason the figures are not directly comparable, such as different data, seeds, splits, text lengths or propositions. To isolate one effect, duplicate a configuration, change one thing, and compare.

## Saving, history and export

- **Save** stores all configurations in this browser. Changes are also saved automatically.
- **History** (configuration menu) lists every change in this session. **Restore** returns to an earlier state, and the restore can itself be undone. Ctrl+Z and Ctrl+Y also undo and redo.
- **Export**:
  - the configuration (JSON; reopens the system exactly);
  - all configurations;
  - a methods description (Markdown that separates *proposed*, *configured* and *executed*);
  - equations (LaTeX);
  - test-set LRs (CSV);
  - references.

  Each chart and the pipeline also have their own **SVG** button. The Implementation view downloads a Python sketch and the results as JSON.
- **Import** (configuration menu) adds configurations from a file; nothing is replaced.

## Accessibility

- Everything works from the keyboard: Tab, Enter or Space, arrow keys between view tabs, and Esc to close.
- Tooltips appear on focus as well as on hover.
- Status is always given in text or with an icon, never by colour alone.
- Every chart has a **Table** button that shows its data.
- Motion is reduced when the system asks for it.
