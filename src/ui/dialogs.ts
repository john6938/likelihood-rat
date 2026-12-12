/** Modal dialogs and the explanation drawer. */
import { apaOrder, citedRefs, equationsLatex, methodsMarkdown, referencesText, resultsCsv } from '../app/export';
import { exportConfigs, importConfigs } from '../app/persist';
import { run } from '../app/runner';
import { active, addConfig, derived, newBlank, newFromPreset, notify, rename, restore, result, setData, setDataMode, setStep, showOverview, state, STEPS, toast } from '../app/store';
import { closeDialog, closeDrawer, onDialogClose, ui } from '../app/ui';
import { PRESETS } from '../config/presets';
import type { DataSpec } from '../config/schema';
import { type Dataset, splitAuthors } from '../engine/experiment';
import { LIMITS, readFiles, UploadError, filesFromDrop } from '../corpus/upload';
import { loadBuiltinCorpus } from '../corpus/builtin';
import { DECISION_BY_ID } from '../kb/decisions';
import { GLOSSARY } from '../kb/concepts';
import { apaSegments, doiUrl, REFERENCES, type Reference } from '../kb/references';
import { citeList, explanation, prose } from './cite';
import { statusChip } from '../views/decision';
import { download, fmtInt, h, icon, slug } from './dom';
import { tex } from './math';


export function renderDrawer(): HTMLElement | null {
  if (!ui.drawer) return null;
  const d = DECISION_BY_ID[ui.drawer.decision], o = ui.drawer.option ? d.options.find((x) => x.id === ui.drawer!.option) : undefined;
  const list = (title: string, xs?: string[]) => (xs?.length ? [h('h4', null, title), h('ul', null, xs.map((x) => h('li', null, prose(x))))] : null);
  const body = o ? [
    h('div', { class: 'eyebrow' }, `Decision ${d.num} · ${d.title}`),
    h('h2', { id: 'drawer-title' }, o.name, ' ', statusChip(o.status)),
    o.aka?.length ? h('p', { class: 'small muted' }, `Also called: ${o.aka.join(', ')}`) : null,
    h('p', { class: 'lead' }, o.short),
    explanation(o.explain),
    o.formula?.length ? [h('h4', null, 'Formula'), o.formula.map((f) => [tex(f.tex, true), f.caption ? h('p', { class: 'small' }, f.caption) : null, f.vars?.length ? h('dl', { class: 'vars' }, f.vars.flatMap(([s, m]) => [h('dt', null, tex(s)), h('dd', null, m)])) : null])] : null,
    o.example ? [h('h4', null, 'Example'), h('pre', { class: 'code' }, o.example)] : null,
    list('Assumptions', o.assumptions), list('Advantages', o.pros), list('Limitations', o.cons),
    o.forensic ? [h('h4', null, 'Forensic implications'), h('p', null, prose(o.forensic))] : null,
    o.io ? h('p', { class: 'small muted' }, `Input: ${o.io.in} → output: ${o.io.out}`) : null,
    o.refs?.length ? [h('h4', null, 'References'), h('p', { class: 'cites' }, citeList(o.refs))] : null,
  ] : [
    h('div', { class: 'eyebrow' }, `Decision ${d.num}`),
    h('h2', { id: 'drawer-title' }, d.title),
    h('p', { class: 'lead' }, d.question),
    explanation(d.explain),
    h('h4', null, 'Options'), h('ul', null, d.options.map((x) => h('li', null, h('strong', null, x.name), ' — ', prose(x.short), ' ', statusChip(x.status)))),
    d.refs?.length ? [h('h4', null, 'References'), h('p', { class: 'cites' }, citeList(d.refs))] : null,
  ];
  return h('aside', { class: 'drawer', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'drawer-title' },
    h('button', { class: 'icon-btn drawer-close', 'aria-label': 'Close explanation', onclick: closeDrawer, 'data-focus': 'drawer-close' }, icon('cross')),
    body);
}

/** Dialog content; main.ts places it in a single persistent <dialog> (so focus survives re-renders). */
function shell(title: string, ...body: (Node | null | (Node | null)[])[]) {
  return h('div', { class: 'modal-body' },
    h('div', { class: 'modal-head' }, h('h2', { id: 'modal-title' }, title), h('button', { class: 'icon-btn', 'aria-label': 'Close', id: 'modal-close', onclick: closeDialog }, icon('cross'))),
    ui.message ? h('div', { class: 'banner banner-blocked', role: 'alert' }, ui.message) : null,
    body);
}

export function renderDialog(): HTMLElement | null {
  switch (ui.dialog) {
    case 'presets': return presets();
    case 'history': return history();
    case 'data': return data();
    case 'export': return exporter();
    case 'help': return help();
    case 'references': return references();
    case 'rename': return renameDialog();
    case 'import': return importDialog();
    case 'welcome': return welcome();
    default: return null;
  }
}

function presets() {
  return shell('Start a configuration', presetChooser(closeDialog));
}

/** The starting points: blank, published, conventional and problematic systems. `after` runs once one is chosen. */
export function presetChooser(after: () => void): HTMLElement[] {
  const group = (kind: string, title: string, note: string) => h('section', null, h('h3', { class: 'sub-title' }, title), h('p', { class: 'small muted' }, note),
    PRESETS.filter((p) => p.kind === kind).map((p) => h('div', { class: 'preset' },
      h('div', null, h('strong', null, p.name), h('p', { class: 'small' }, prose(p.summary)),
        p.refs?.length ? h('p', { class: 'small muted' }, 'Based on ', citeList(p.refs), '.') : null,
        p.deviations?.length ? h('details', { class: 'small' }, h('summary', null, 'Simplifications and deviations'), h('ul', null, p.deviations.map((x) => h('li', null, prose(x))))) : null),
      h('button', { class: 'btn', onclick: () => { newFromPreset(p.id); after(); } }, 'Use'))));
  return [
    h('section', null, h('h3', { class: 'sub-title' }, 'From scratch'),
      h('div', { class: 'preset' },
        h('div', null, h('strong', null, 'Blank configuration'), h('p', { class: 'small' }, 'No decisions made. You make each of the twelve decisions yourself in step 3.')),
        h('button', { class: 'btn', onclick: () => { newBlank(); after(); } }, 'Use'))),
    group('published', 'Based on published systems', 'Inspired by the cited work, with the simplifications listed. Not exact reproductions: none has been verified against the original publication.'),
    group('conventional', 'Conventional systems', 'One example of each architecture.'),
    group('problematic', 'For exploration', 'A system with deliberate methodological problems. Find and fix them in step 3, Decisions.')];
}

function history() {
  const past = state.past[state.activeId] ?? [];
  return shell(`History of “${active().meta.name}”`,
    past.length ? h('ol', { class: 'history', reversed: true }, [...past].map((e, i) => ({ e, i })).reverse().map(({ e, i }) => h('li', null,
      h('span', { class: 'small muted' }, new Date(e.at).toLocaleTimeString('en-GB')), ' ', e.label,
      h('button', { class: 'link-btn', onclick: () => { restore(i); closeDialog(); }, 'data-tip': 'Return to the configuration as it was before this change (can be undone)' }, 'Restore')))) : h('p', { class: 'muted' }, 'No changes yet in this session.'),
    h('p', { class: 'small muted' }, 'History is kept for this browser session; configurations themselves are saved in this browser.'));
}

let uploadBusy = false;

/**
 * The Data dialog edits a draft. Nothing changes (and nothing is recomputed) until Apply;
 * closing the dialog or Discard drops the draft.
 */
interface DataDraft { cfgId: string; data: DataSpec; custom: { q: string; k: string }; upload?: { dataset: Dataset | null; notes: string[] } }
let draft: DataDraft | null = null;
onDialogClose(() => { draft = null; });

const CHANGE_NAMES: Record<string, string> = { corpus: 'corpus', seed: 'seed', split: 'split', maxDifferentPairs: 'pair limit', simulation: 'simulation settings', known: 'known material', case: 'case' };

function data() {
  return shell('Data', ...dataBody());
}

/** Drop unapplied changes in the Data page (when leaving it). */
export function discardDataDraft() { draft = null; }

/** Data settings (corpus, split, seed, case texts, simulation), edited as a draft until Apply. Used in step 2 and in the Data dialog. */
export function dataBody(): (Node | null)[] {
  const cfg = active();
  if (!draft || draft.cfgId !== cfg.meta.id) draft = { cfgId: cfg.meta.id, data: structuredClone(cfg.data), custom: { q: state.customCase?.q ?? '', k: state.customCase?.k ?? '' } };
  const dr = draft, d = dr.data;
  const upd = (fn: (x: DataSpec) => void) => { fn(d); notify(); };
  const upload = dr.upload ? dr.upload.dataset : state.upload, uploadNotes = dr.upload ? dr.upload.notes : state.uploadNotes;
  const customChanged = () => dr.custom.q !== (state.customCase?.q ?? '') || dr.custom.k !== (state.customCase?.k ?? '');
  const changed = Object.keys(CHANGE_NAMES).filter((k) => JSON.stringify((d as unknown as Record<string, unknown>)[k]) !== JSON.stringify((cfg.data as unknown as Record<string, unknown>)[k]));
  const dirty = () => changed.length > 0 || !!dr.upload || customChanged();

  const num = (label: string, value: number, min: number, max: number, step: number, set: (v: number) => void, tip: string) =>
    h('div', { class: 'param' }, h('label', { 'data-tip': tip }, label, h('input', { type: 'number', class: 'num', value: String(value), min, max, step, onchange: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); if (Number.isFinite(v)) upd(() => set(Math.min(max, Math.max(min, v)))); } })));
  const onFiles = async (files: File[]) => {
    if (!files.length) return;
    uploadBusy = true; ui.message = null; notify();
    try {
      const p = await readFiles(files);
      dr.upload = { dataset: p.dataset, notes: p.notes };
      d.corpus = 'upload';
    } catch (e) {
      ui.message = e instanceof UploadError ? e.message : `Could not read the files: ${(e as Error).message}`;
    } finally { uploadBusy = false; notify(); }
  };
  const input = (attrs: Record<string, unknown>, label: string, tip: string) => {
    const el = h('input', { type: 'file', class: 'visually-hidden', ...attrs, onchange: (e: Event) => { void onFiles([...((e.target as HTMLInputElement).files ?? [])]); } });
    return h('label', { class: 'btn', 'data-tip': tip }, el, label);
  };

  // Test authors under the draft's corpus, split and seed (the same split the engine will use).
  const ds = d.corpus === 'enron' ? state.corpus.data : upload;
  if (d.mode === 'empirical' && d.corpus === 'enron' && !ds && state.corpus.status === 'idle') void loadBuiltinCorpus();
  const all = ds ? ds.authors.map((a) => ({ id: a.id, name: a.name ?? a.id, n: a.docs.length })) : [];
  const test = all.length ? splitAuthors(all.length, d.split, d.seed).test.map((i) => all[i]) : [];
  const qa = test.find((a) => a.id === d.case.questionedAuthor) ?? test[0];
  const ka = test.find((a) => a.id === d.case.knownAuthor) ?? qa;
  const qDoc = qa ? Math.min(d.case.questionedDoc ?? 1, qa.n - 1) : 0;
  let kDoc = ka ? Math.min(d.case.knownDoc ?? 0, ka.n - 1) : 0;
  if (qa && ka && qa.id === ka.id && kDoc === qDoc) kDoc = qDoc === 0 ? 1 : 0;
  const authorSelect = (label: string, cur: typeof qa, set: (x: DataSpec['case'], id: string) => void) =>
    h('select', { 'aria-label': `${label} author`, onchange: (e: Event) => upd((x) => set(x.case, (e.target as HTMLSelectElement).value)) },
      test.map((a) => h('option', { value: a.id, selected: a.id === cur?.id }, `${a.name} (${a.n} documents)`)));
  const docSelect = (label: string, author: typeof qa, cur: number, disabled: number | null, set: (x: DataSpec['case'], i: number) => void) =>
    h('select', { 'aria-label': `${label} document`, onchange: (e: Event) => upd((x) => set(x.case, Number((e.target as HTMLSelectElement).value))) },
      Array.from({ length: author?.n ?? 0 }, (_, i) => h('option', { value: i, selected: i === cur, disabled: i === disabled }, `Document ${i + 1}${i === disabled ? ' (the questioned text)' : ''}`)));

  const caseRows = h('div', { class: 'case-grid' },
    h('span'), h('span', { class: 'label-caps' }, 'Author'), h('span', { class: 'label-caps' }, 'Document'),
    h('strong', null, 'Questioned text'),
    authorSelect('Questioned', qa, (c, id) => { c.questionedAuthor = id; c.questionedDoc = Math.min(c.questionedDoc ?? 1, (test.find((a) => a.id === id)?.n ?? 1) - 1); }),
    docSelect('Questioned', qa, qDoc, null, (c, i) => { c.questionedDoc = i; }),
    h('strong', null, 'Known text'),
    authorSelect('Known', ka, (c, id) => { c.knownAuthor = id; c.knownDoc = Math.min(c.knownDoc ?? 0, (test.find((a) => a.id === id)?.n ?? 1) - 1); }),
    (() => {
      const same = !!(qa && ka && qa.id === ka.id), n = ka ? (same ? ka.n - 1 : ka.n) : 0;
      return h('select', { 'aria-label': 'Known document', onchange: (e: Event) => upd((x) => {
        const v = (e.target as HTMLSelectElement).value;
        if (v === 'all') x.known = 'all'; else { x.known = 'single'; x.case.knownDoc = Number(v); }
      }) },
      h('option', { value: 'all', selected: d.known === 'all' }, `All ${same ? 'other ' : ''}${n} documents (pooled)`),
      Array.from({ length: ka?.n ?? 0 }, (_, i) => h('option', { value: i, selected: d.known !== 'all' && i === kDoc, disabled: same && i === qDoc }, `Document ${i + 1}${same && i === qDoc ? ' (the questioned text)' : ''}`)));
    })());


  /** Which texts the validation results apply to: names the active corpus and its document length. */
  const validationNote = () => {
    let what: string, kind: string;
    if (d.corpus === 'enron') {
      what = 'Enron sent email cut into 500-word documents';
      kind = 'emails of about 500 words';
    } else if (upload) {
      const words = upload.authors.flatMap((a) => a.docs.map((t) => t.split(/\s+/).filter(Boolean).length));
      const avg = words.length ? Math.round(words.reduce((x, y) => x + y, 0) / words.length) : 0;
      what = `your uploaded corpus “${upload.name}” (documents of about ${fmtInt(avg)} words on average)`;
      kind = `texts of the same kind and register as that corpus, about ${fmtInt(avg)} words long`;
    } else {
      what = 'the corpus you upload under Corpus';
      kind = 'texts of the same kind and length as that corpus';
    }
    return h('p', { class: 'small muted' }, `Kept in memory only. The system is validated on ${what}, so its validation results apply only to ${kind}${d.known === 'all' ? ' (with a comparable amount of known text)' : ''}. `,
      d.corpus === 'enron' ? ['For another kind of text, upload a corpus of that kind under ', h('strong', null, 'Corpus'), ' first.'] : 'If your case texts differ in register or length, the reported performance does not describe them.');
  };
  const knownNote = () => h('p', { class: 'small known-note' }, d.known === 'all'
    ? 'Known text: all of the known author’s documents, pooled into one known text (without the questioned document). The calibration and test comparisons are made the same way, so the validation results describe this kind of comparison.'
    : 'Known text: one document. Choose “All documents” in the known document list to compare with everything the known author wrote; the calibration and test comparisons then change to match.');
  const knownControl = () => h('div', { class: 'known-design' },
    h('h3', { class: 'sub-title' }, 'Known material'),
    h('div', { class: 'segmented', role: 'group', 'aria-label': 'Known material' },
      h('button', { class: d.known !== 'all' ? 'on' : '', 'aria-pressed': String(d.known !== 'all'), onclick: () => upd((x) => { x.known = 'single'; }) }, 'One known document'),
      h('button', { class: d.known === 'all' ? 'on' : '', 'aria-pressed': String(d.known === 'all'), onclick: () => upd((x) => { x.known = 'all'; }) }, 'All documents of the known author')),
    h('p', { class: 'small muted' }, d.known === 'all'
      ? 'The questioned document is compared with all of the known author’s documents, pooled into one known text (the questioned document itself is left out). The calibration and test comparisons are made the same way, so the validation results describe this kind of comparison. Recomputes on Apply.'
      : 'The questioned document is compared with one document of the known author. The calibration and test comparisons are also one document against one document.'));
  const empirical = h('section', null,
    h('h3', { class: 'sub-title' }, 'Corpus'),
    h('div', { class: 'segmented' },
      h('button', { class: d.corpus === 'enron' ? 'on' : '', onclick: () => { upd((x) => { x.corpus = 'enron'; }); void loadBuiltinCorpus(); } }, 'Enron (built-in)'),
      h('button', { class: d.corpus === 'upload' ? 'on' : '', onclick: () => upd((x) => { x.corpus = 'upload'; }) }, 'Your own corpus')),
    d.corpus === 'enron' ? h('p', { class: 'small' }, `Sent email of ${state.corpus.meta ? (state.corpus.meta.counts as Record<string, number>).authors : 120} Enron employees, cut into 500-word documents (4–20 per author), quoted text removed and email addresses, URLs and phone numbers masked. Source: CMU Enron Email Dataset (Klimt & Yang 2004).`) :
      h('div', { class: 'upload' },
        h('div', { class: 'dropzone', tabindex: '0', ondragover: (e: DragEvent) => e.preventDefault(), ondrop: async (e: DragEvent) => { e.preventDefault(); if (e.dataTransfer) void onFiles(await filesFromDrop(e.dataTransfer)); } },
          icon('upload', 22), h('p', null, uploadBusy ? 'Reading…' : 'Drop a folder, a zip file, text files or a CSV here'),
          h('div', { class: 'upload-btns' },
            input({ webkitdirectory: true, multiple: true }, 'Choose a folder', 'A folder with one sub-folder per author, each holding .txt files'),
            input({ accept: '.zip' }, 'Choose a zip', 'A zip of that folder'),
            input({ accept: '.txt,.csv', multiple: true }, 'Choose files', 'Several .txt files named Author_anything.txt (or with a manifest.csv), or one .csv/.tsv file with columns author,text'))),
        h('ul', { class: 'small muted' },
          h('li', null, 'Folder: ', h('code', null, 'Corpus/AuthorName/any.txt'), '. Zip: the same, zipped. Files: ', h('code', null, 'Author_anything.txt'), ' or a ', h('code', null, 'manifest.csv'), ' (file,author). Table: one ', h('code', null, '.csv'), '/', h('code', null, '.tsv'), ' with columns author,text.'),
          h('li', null, `Plain text in UTF-8. Limits: ${LIMITS.totalBytes / 1048576} MB in total, ${fmtInt(LIMITS.files)} files, ${LIMITS.fileBytes / 1048576} MB per file.`),
          h('li', null, 'Each author needs at least 2 texts; at least about 20 authors are needed for meaningful calibration.'),
          h('li', null, 'Your texts stay in this browser’s memory only: they are never uploaded to a server or stored. Close the tab or press “Clear” to remove them.')),
        upload ? h('div', { class: 'upload-status' }, h('strong', null, upload.name), dr.upload ? h('span', { class: 'tag' }, 'not applied yet') : null, h('ul', { class: 'small' }, uploadNotes.map((n) => h('li', null, n))),
          h('button', { class: 'btn ghost', onclick: () => { dr.upload = { dataset: null, notes: [] }; notify(); } }, icon('trash', 14), ' Clear')) : null),
    h('h3', { class: 'sub-title' }, 'Validation data'),
    h('div', { class: 'param-grid' },
      num('Training %', Math.round(d.split[0] * 100), 10, 90, 5, (v) => { const rest = 1 - v / 100, r2 = d.split[1] / (d.split[1] + d.split[2]); d.split = [v / 100, rest * r2, rest * (1 - r2)]; }, 'Proportion of authors used to choose the vocabulary and model the population'),
      num('Calibration %', Math.round(d.split[1] * 100), 5, 80, 5, (v) => { const t = Math.max(0.05, 1 - d.split[0] - v / 100); d.split = [1 - v / 100 - t, v / 100, t]; }, 'Authors whose pairs train the score-to-LR model'),
      h('div', { class: 'param' }, h('label', null, 'Test %', h('output', null, ` ${Math.round(d.split[2] * 100)}`))),
      num('Seed', d.seed, 1, 2 ** 31 - 1, 1, (v) => { d.seed = v; }, 'Random seed for the split and pair sampling: the same seed reproduces the same results'),
      num('Max different-author pairs', d.maxDifferentPairs, 500, 50000, 500, (v) => { d.maxDifferentPairs = v; }, 'Per set; sampled with the seed')),
    h('h3', { class: 'sub-title' }, 'The case'),
    h('div', { class: 'segmented' },
      h('button', { class: d.case.source === 'test' ? 'on' : '', onclick: () => upd((x) => { x.case = { ...x.case, source: 'test' }; }) }, 'Two test documents'),
      h('button', { class: d.case.source === 'custom' ? 'on' : '', onclick: () => upd((x) => { x.case = { ...x.case, source: 'custom' }; }) }, 'Your own texts')),
    d.case.source === 'test'
      ? (test.length ? [caseRows, h('p', { class: 'small muted' }, `Only the ${test.length} test authors can be used: the others were used to build and calibrate the system. Documents are numbered in date order.`), knownNote(), cfg.decisions.problem.selected.includes('closed-set') ? h('p', { class: 'small known-note' }, `Closed-set attribution: the questioned text is also compared with every one of the ${test.length} test authors (the candidates), each represented the same way. The known author chosen here gives the single LR shown first in the Forensic view.`) : null]
        : h('p', { class: 'small muted' }, ds ? 'No test authors with this split.' : 'Loading the corpus…'))
      : h('div', { class: 'case-texts' },
        h('label', null, 'Questioned text', h('textarea', { rows: 5, placeholder: 'Paste the questioned text', oninput: (e: Event) => { dr.custom.q = (e.target as HTMLTextAreaElement).value; markDirty(); } }, dr.custom.q)),
        h('label', null, 'Known text', h('textarea', { rows: 5, placeholder: 'Paste the known text', oninput: (e: Event) => { dr.custom.k = (e.target as HTMLTextAreaElement).value; markDirty(); } }, dr.custom.k)),
        knownControl(),
        validationNote()));
  const sim = d.simulation;
  const simulation = h('section', null,
    h('h3', { class: 'sub-title' }, 'Simulation settings'),
    h('p', { class: 'small' }, 'Synthetic authors are generated from these assumptions (Dirichlet author and document profiles around a Zipf-shaped population, Poisson counts).'),
    h('div', { class: 'param-grid' },
      num('Authors', sim.authors, 20, 400, 10, (v) => { sim.authors = v; }, 'Number of synthetic authors'),
      num('Documents per author', sim.docsPerAuthor, 2, 30, 1, (v) => { sim.docsPerAuthor = v; }, 'Documents generated for each author'),
      num('Features', sim.features, 10, 400, 10, (v) => { sim.features = v; }, 'Number of synthetic features'),
      num('Document length', sim.docLength, 50, 5000, 50, (v) => { sim.docLength = v; }, 'Units per document'),
      num('Between-author concentration α', sim.between, 5, 5000, 5, (v) => { sim.between = v; }, 'Larger: authors more alike, so harder to tell apart'),
      num('Within-author concentration β', sim.within, 5, 20000, 5, (v) => { sim.within = v; }, 'Larger: an author’s documents more alike (less overdispersion)'),
      num('Seed', d.seed, 1, 2 ** 31 - 1, 1, (v) => { d.seed = v; }, 'Same seed, same synthetic data')),
    knownControl());

  const apply = () => {
    const names = [...changed.map((k) => CHANGE_NAMES[k]), ...(dr.upload ? ['uploaded corpus'] : []), ...(customChanged() ? ['case texts'] : [])];
    if (dr.upload) { state.upload = dr.upload.dataset; state.uploadNotes = dr.upload.notes; }
    if (customChanged()) state.customCase = { ...dr.custom };
    const next = structuredClone(d);
    if (changed.length) setData(`Data: ${names.join(', ')}`, (x) => { Object.assign(x, next); });
    else void run(true); // only texts changed: same configuration, new data
    draft = null;
    if (ui.dialog === 'data') closeDialog(); else notify();
    toast('Data settings applied', `Changed: ${names.join(', ')}. Recomputing.`);
  };
  const footer = h('div', { class: 'modal-footer' },
    h('span', { class: 'small muted', id: 'data-dirty' }, dirty() ? `Changes are not applied until you press Apply. ${ui.dialog === 'data' ? 'Closing' : 'Leaving this step'} discards them.` : 'No changes.'),
    h('button', { class: 'btn ghost', disabled: !dirty(), id: 'data-discard', onclick: () => { draft = null; ui.message = null; notify(); } }, 'Discard'),
    h('button', { class: 'btn primary', disabled: !dirty(), id: 'data-apply', onclick: apply }, icon('check', 14), ' Apply'));

  return [
    ui.dialog === 'data' ? h('p', null, 'Mode: ', h('strong', null, { illustrative: 'Illustrative', simulation: 'Simulated', empirical: 'Empirical' }[d.mode]), '. ',
      d.mode === 'illustrative' ? 'No data are used: views show invented examples. Change the mode in step 2, Data.' : d.mode === 'simulation' ? 'Synthetic data generated from the settings below.' : 'Real texts and implemented methods.') : null,
    d.mode === 'empirical' ? empirical : d.mode === 'simulation' ? simulation : null,
    d.mode === 'illustrative' ? null : footer];
}

/** Typing in the case texts must not re-render (that would move the caret): enable the buttons directly. */
function markDirty() {
  for (const id of ['data-apply', 'data-discard']) (document.getElementById(id) as HTMLButtonElement | null)?.removeAttribute('disabled');
  const n = document.getElementById('data-dirty');
  if (n) n.textContent = `Changes are not applied until you press Apply. ${ui.dialog === 'data' ? 'Closing' : 'Leaving this step'} discards them.`;
}

function exporter() {
  const cfg = active(), { assessment } = derived(), { r, current } = result(cfg);
  const name = slug(cfg.meta.name);
  const item = (label: string, note: string, fn: () => void, disabled = false) => h('div', { class: 'export-item' }, h('div', null, h('strong', null, label), h('p', { class: 'small muted' }, note)), h('button', { class: 'btn', disabled, onclick: fn }, icon('download', 14), ' Download'));
  return shell('Export',
    item('Configuration', 'JSON in the documented likelihood-rat/config format: reopens the system exactly, and with the data reproduces its results.', () => download(`${name}.likelihood-rat.json`, exportConfigs([cfg]))),
    item('All configurations', 'Every configuration in this workspace, in one file.', () => download('likelihood-rat-workspace.json', exportConfigs(state.configs))),
    item('Methods description', 'Markdown: proposed, configured and executed methodology, with references.', () => download(`${name}-methods.md`, methodsMarkdown(cfg, assessment, r), 'text/markdown')),
    item('Equations', 'LaTeX source of the formulas of the selected methods.', () => download(`${name}-equations.tex`, equationsLatex(cfg), 'text/x-tex')),
    item('Results', current ? 'Test-set log10 LRs with ground truth (CSV).' : 'Available after a run of the current configuration.', () => download(`${name}-test-lrs.csv`, resultsCsv(r!), 'text/csv'), !current),
    item('References', 'All works cited for the selected methods (plain text; entries marked “to verify” have not been checked).', () => download(`${name}-references.txt`, referencesText(citedRefs(cfg)), 'text/plain')),
    h('p', { class: 'small muted' }, 'Charts and the pipeline diagram have their own SVG buttons. Code: see the Implementation view.'));
}

function help() {
  return shell('How Likelihood-rat works',
    h('p', null, 'Likelihood-rat helps you build, inspect and compare likelihood-ratio (LR) systems for forensic authorship analysis. An LR system is defined by 12 decisions, in four stages. Every view shows the same system from a different perspective.'),
    h('h3', { class: 'sub-title' }, 'Five steps'),
    h('ol', null, STEPS.map((s) => h('li', null, h('strong', null, `${s.label}: `), s.blurb))),
    h('p', { class: 'small' }, 'The numbered strip under the title bar takes you through them in order; you can go back to any step at any time.', ' ',
      h('button', { class: 'link-btn', onclick: () => { ui.dialog = 'welcome'; notify(); } }, 'Show the welcome screen')),
    h('h3', { class: 'sub-title' }, 'Three data modes'),
    h('ul', null,
      h('li', null, h('strong', null, 'Illustrative: '), 'invented numbers that explain a concept. Never results.'),
      h('li', null, h('strong', null, 'Simulated: '), 'computed from synthetic data generated under assumptions you set.'),
      h('li', null, h('strong', null, 'Empirical: '), 'computed from real texts (the Enron corpus or your own) with the implemented methods.')),
    h('p', { class: 'small' }, 'Every chart carries a badge saying which of these it is.'),
    h('h3', { class: 'sub-title' }, 'Method status'),
    h('ul', null, h('li', null, statusChip('executable'), ' implemented and tested against independent reference values.'), h('li', null, statusChip('simulated'), ' runs on synthetic data only.'), h('li', null, statusChip('described'), ' explained but not implemented: a system using it can be designed, not run.')),
    h('h3', { class: 'sub-title' }, 'Feedback'),
    h('ul', null, h('li', null, icon('cross', 14), ' Incompatible: the combination cannot work.'), h('li', null, icon('warn', 14), ' Caution: defensible only with justification.'), h('li', null, icon('info', 14), ' Guidance.'), h('li', null, 'Compatible does not mean valid: only validation shows that.')),
    h('h3', { class: 'sub-title' }, 'Privacy'),
    h('p', { class: 'small' }, 'Likelihood-rat runs entirely in your browser. No text is sent anywhere; uploaded or pasted texts are held in memory only and disappear when you close the tab. Configurations (not texts) are saved in this browser’s local storage.'),
    h('h3', { class: 'sub-title' }, 'Keyboard'),
    h('p', { class: 'small' }, 'Tab moves between controls, Enter or Space activates, Esc closes. Ctrl+Z / Ctrl+Y undo and redo. Tooltips also appear on keyboard focus.'),
    h('h3', { class: 'sub-title' }, 'Glossary'),
    h('dl', { class: 'kv glossary' }, Object.entries(GLOSSARY).flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)])),
    h('p', { class: 'small muted' }, 'Likelihood-rat v0.1 · jb11.org/likelihood-rat'));
}

let scrolledTo: string | null = null;
onDialogClose(() => { scrolledTo = null; });

function refEntry(r: Reference, focus: boolean) {
  const link = doiUrl(r) ?? r.url;
  const ext = (href: string, label: string) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, label);
  return h('li', { class: `ref${focus ? ' focus' : ''}`, id: `ref-${r.key}` },
    apaSegments(r).map((x) => (x.i ? h('i', null, x.t) : x.t)),
    link ? [' ', ext(link, link)] : null,
    r.free ? [' ', h('span', { class: 'ref-extra' }, '(', ext(r.free, 'free copy'), ')')] : null,
    r.note ? h('span', { class: 'ref-note' }, r.note) : null,
    r.checked ? null : h('span', { class: 'tag tag-verify', 'data-tip': 'Not yet checked against the original publication' }, 'to verify'));
}

function references() {
  const keys = Object.keys(REFERENCES).sort(apaOrder);
  const focus = ui.refFocus;
  if (focus && scrolledTo !== focus) {
    scrolledTo = focus;
    requestAnimationFrame(() => document.getElementById(`ref-${focus}`)?.scrollIntoView({ block: 'center' }));
  }
  const withLink = keys.filter((k) => REFERENCES[k].doi || REFERENCES[k].url).length;
  return shell('References',
    h('p', { class: 'small muted' }, `${keys.length} works, in APA (7th edition) style. ${withLink} link to the work itself: through its DOI where it has one, otherwise to the publisher or archive. Links open in a new tab; some publishers require a subscription, and “free copy” marks an openly available version. Entries marked “to verify” have not yet been checked against the original publication.`),
    h('ul', { class: 'refs refs-full' }, keys.map((k) => refEntry(REFERENCES[k], k === focus))));
}

function renameDialog() {
  const input = h('input', { type: 'text', value: active().meta.name, 'aria-label': 'Configuration name', class: 'wide', 'data-focus': 'rename' });
  return shell('Rename configuration', h('form', { onsubmit: (e: Event) => { e.preventDefault(); rename(input.value); closeDialog(); } }, input, h('div', { class: 'modal-actions' }, h('button', { class: 'btn primary', type: 'submit' }, 'Rename'))));
}

function importDialog() {
  return shell('Import configurations',
    h('p', { class: 'small' }, 'Choose a .json file exported from Likelihood-rat (one configuration or a workspace). Imported configurations are added; nothing is replaced.'),
    h('label', { class: 'btn' }, h('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', onchange: async (e: Event) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      try {
        const cs = importConfigs(await f.text());
        cs.forEach((c, i) => addConfig(c, i === cs.length - 1));
        closeDialog();
        toast(`Imported ${cs.length} configuration${cs.length > 1 ? 's' : ''}`);
      } catch (err) { ui.message = (err as Error).message; notify(); }
    } }), icon('upload', 14), ' Choose file'));
}


/** First visit: three ways in, then the five steps. Shown once (see main.ts); reopened from Help. */
export const WELCOMED_KEY = 'likelihood-rat.welcomed';
function welcome() {
  const go = (fn: () => void) => () => { closeDialog(); fn(); };
  const way = (ic: string, title: string, text: string, fn: () => void, primary = false) =>
    h('button', { class: `welcome-way ${primary ? 'primary' : ''}`, onclick: go(fn) }, icon(ic, 22), h('strong', null, title), h('span', { class: 'small' }, text));
  return shell('Welcome to Likelihood-rat',
    h('p', { class: 'lead' }, 'Build, run and question likelihood-ratio systems for forensic authorship analysis, one decision at a time. Everything runs in your browser.'),
    h('div', { class: 'welcome-ways' },
      way('book', 'Start from a published system', 'Open a system based on published work and see how it was built and how well it performs.', () => setStep('start'), true),
      way('decision', 'Build my own, step by step', 'Choose the data, then make the twelve decisions yourself, with feedback at each one.', () => { newBlank(); setStep('data'); }),
      way('info', 'Learn the concepts first', 'Illustrative mode: invented examples explain each idea. Nothing is computed.', () => { if (active().data.mode !== 'illustrative') setDataMode('illustrative'); showOverview(); })),
    h('h3', { class: 'sub-title' }, 'Five steps'),
    h('ol', { class: 'welcome-steps' }, STEPS.map((s) => h('li', null, h('span', { class: 'step-num' }, String(s.num)), h('div', null, h('strong', null, s.label), h('span', { class: 'small muted' }, s.blurb))))),
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn ghost', 'data-focus': 'welcome-skip', onclick: closeDialog }, 'Skip: I know my way around')),
    h('p', { class: 'small muted' }, 'A teaching and research tool, not validated for casework. You can reopen this screen from Help (?).'));
}
