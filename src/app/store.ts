/**
 * Workspace state and actions. The active configuration is the single source
 * of truth: views read it (and results derived from it) and change it only
 * through these actions, which record undo/redo history, persist the
 * workspace, invalidate results, and notify every view.
 */
import { configFromPreset, PRESETS } from '../config/presets';
import { cloneConfig, computationKey, type Config, type DataMode, type DecisionId, emptyConfig, newId, type ParamValue } from '../config/schema';
import type { Dataset, ExperimentResult } from '../engine/experiment';
import { DECISION_BY_ID } from '../kb/decisions';
import { assess, type Assessment, optName, type Suggestion } from '../rules/engine';
import { generatePipeline, type Pipeline } from '../pipeline/generate';
import { loadWorkspace, saveWorkspace } from './persist';

export type ViewId = 'decision' | 'pipeline' | 'linguistic' | 'mathematical' | 'statistical' | 'evaluation' | 'forensic' | 'implementation';
export const VIEWS: { id: ViewId; label: string; blurb: string }[] = [
  { id: 'decision', label: 'Decision', blurb: 'Methodological choices, options, dependencies and feedback.' },
  { id: 'pipeline', label: 'Pipeline', blurb: 'The computational system the choices define.' },
  { id: 'linguistic', label: 'Linguistic', blurb: 'The texts, their features and how they become numbers.' },
  { id: 'mathematical', label: 'Mathematical', blurb: 'Equations, variables and worked calculations.' },
  { id: 'statistical', label: 'Statistical', blurb: 'Distributions, calibration and likelihood ratios.' },
  { id: 'evaluation', label: 'Evaluation', blurb: 'How well the system performs on held-out authors.' },
  { id: 'forensic', label: 'Forensic', blurb: 'What the result means, and what it does not.' },
  { id: 'implementation', label: 'Implementation', blurb: 'Algorithms, code and data structures.' },
];

/** The workflow, in the order a user needs it. Each step shows its own views (Start and Data are pages). */
export type StepId = 'start' | 'data' | 'decisions' | 'results' | 'explore';
export const STEPS: { id: StepId; num: number; label: string; blurb: string; views: ViewId[] }[] = [
  { id: 'start', num: 1, label: 'Start', blurb: 'Choose a starting point: a published system, a conventional one, or a blank configuration.', views: [] },
  { id: 'data', num: 2, label: 'Data', blurb: 'Choose the data mode and the texts the system is built and tested on.', views: [] },
  { id: 'decisions', num: 3, label: 'Decisions', blurb: 'Make the twelve methodological decisions, in four stages.', views: ['decision'] },
  { id: 'results', num: 4, label: 'Results', blurb: 'How well the system performs, and what its LR for the case means.', views: ['evaluation', 'forensic'] },
  { id: 'explore', num: 5, label: 'Explore', blurb: 'Look inside the system, compare it with another, and export it.', views: ['pipeline', 'linguistic', 'statistical', 'mathematical', 'implementation'] },
];
export const stepOfView = (v: ViewId): StepId => STEPS.find((s) => s.views.includes(v))?.id ?? 'decisions';

export type Selection =
  | { kind: 'decision'; id: DecisionId; option?: string }
  | { kind: 'node'; id: string }
  | { kind: 'feature'; key: string }
  | null;

export interface HistoryEntry { config: Config; label: string; at: string }

export interface State {
  configs: Config[];
  activeId: string;
  past: Record<string, HistoryEntry[]>;
  future: Record<string, HistoryEntry[]>;
  /** The current workflow step. */
  step: StepId;
  view: ViewId;
  split: ViewId | null;
  decision: DecisionId;
  /** The Decision view shows the overview of all decisions instead of one decision. */
  overview: boolean;
  selection: Selection;
  compareWith: string | null;
  results: Record<string, ExperimentResult>;
  running: { configId: string; fraction: number; label: string } | null;
  runError: string | null;
  corpus: { status: 'idle' | 'loading' | 'ready' | 'error'; data: Dataset | null; meta?: Record<string, unknown>; error?: string };
  upload: Dataset | null;
  uploadNotes: string[];
  customCase: { q: string; k: string } | null;
  savedAt: string | null;
  sidebarOpen: boolean;
  toast: { title: string; body?: string } | null;
}

/** A first visit starts with no decisions made: the user makes each one (or starts from a preset). */
const first = emptyConfig('My LR system');
export const state: State = {
  configs: [first], activeId: first.meta.id, past: {}, future: {},
  step: 'start', view: 'decision', split: null, decision: 'problem', overview: true, selection: { kind: 'decision', id: 'problem' },
  compareWith: null, results: {}, running: null, runError: null,
  corpus: { status: 'idle', data: null }, upload: null, uploadNotes: [], customCase: null,
  savedAt: null, sidebarOpen: false, toast: null,
};

// ------------------------------------------------------------------ subscription
const listeners = new Set<() => void>();
export const subscribe = (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); };
let scheduled = false;
export function notify() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => { scheduled = false; derivedCache = null; listeners.forEach((f) => f()); });
}

// ------------------------------------------------------------------ derived data (memoised per notification)
let derivedCache: { cfg: Config; assessment: Assessment; pipeline: Pipeline } | null = null;
export function active(): Config {
  return state.configs.find((c) => c.meta.id === state.activeId) ?? state.configs[0];
}
export function derived() {
  const cfg = active();
  if (!derivedCache || derivedCache.cfg !== cfg) derivedCache = { cfg, assessment: assess(cfg), pipeline: generatePipeline(cfg) };
  return derivedCache;
}
/** The latest result for the active configuration and whether it still matches the configuration. */
export function result(cfg: Config = active()): { r: ExperimentResult | null; current: boolean } {
  const r = state.results[cfg.meta.id] ?? null;
  return { r, current: !!r && r.key === computationKey(cfg) && r.mode === cfg.data.mode };
}

// ------------------------------------------------------------------ editing (with history)
function commit(next: Config, label: string) {
  const cur = active();
  next.meta.modified = new Date().toISOString();
  (state.past[cur.meta.id] ??= []).push({ config: cur, label, at: next.meta.modified });
  if (state.past[cur.meta.id].length > 200) state.past[cur.meta.id].shift();
  state.future[cur.meta.id] = [];
  state.configs = state.configs.map((c) => (c.meta.id === cur.meta.id ? next : c));
  persist();
  notify();
  scheduleRun();
}

export function edit(label: string, fn: (c: Config) => void) {
  const next = cloneConfig(active());
  fn(next);
  commit(next, label);
}

export function choose(d: DecisionId, option: string) {
  const def = DECISION_BY_ID[d], cur = active().decisions[d].selected;
  const on = cur.includes(option);
  if (def.select === 'single' && on) { state.selection = { kind: 'decision', id: d, option }; notify(); return; }
  let label: string;
  edit('', (c) => {
    if (def.select === 'single') {
      c.decisions[d].selected = [option];
      label = `${def.title}: ${cur.length ? optName(d, cur[0]) + ' → ' : ''}${optName(d, option)}`;
    } else {
      const grp = def.options.find((o) => o.id === option)?.group;
      let sel = on ? cur.filter((x) => x !== option) : [...cur, option];
      // Within a grouped decision (modelling), choosing an option replaces the other option of the same group.
      if (!on && grp) sel = sel.filter((x) => x === option || def.options.find((o) => o.id === x)?.group !== grp);
      if (!on && option === 'none') sel = ['none'];
      if (!on && option !== 'none') sel = sel.filter((x) => x !== 'none');
      c.decisions[d].selected = sel;
      label = `${def.title}: ${on ? 'removed' : 'added'} ${optName(d, option)}`;
    }
  });
  relabelLast(label!);
  state.selection = { kind: 'decision', id: d, option };
}

function relabelLast(label: string) {
  const p = state.past[active().meta.id];
  if (p?.length) p[p.length - 1].label = label;
}

export function setParam(d: DecisionId, id: string, value: ParamValue) {
  const p = DECISION_BY_ID[d].params?.find((x) => x.id === id);
  edit(`${DECISION_BY_ID[d].title}: ${p?.label ?? id} = ${String(value)}`, (c) => { c.decisions[d].params[id] = value; });
}

export function setNote(d: DecisionId, note: string) {
  edit(`${DECISION_BY_ID[d].title}: note edited`, (c) => { c.decisions[d].note = note || undefined; });
}

export function resetDecision(d: DecisionId) {
  edit(`${DECISION_BY_ID[d].title}: reset`, (c) => { c.decisions[d] = { selected: [], params: {} }; });
}

export function resetConfig() {
  const cur = active();
  const fresh = cur.meta.presetId ? configFromPreset(cur.meta.presetId) : emptyConfig();
  edit(cur.meta.presetId ? 'Reset to preset' : 'Reset configuration', (c) => { c.decisions = fresh.decisions; c.data = fresh.data; });
}

export function applySuggestion(s: Suggestion) {
  const def = DECISION_BY_ID[s.decision];
  if (def.select === 'single' || s.replace) {
    edit(`Applied suggestion: ${def.title} → ${optName(s.decision, s.option)}`, (c) => {
      if (def.select === 'single') c.decisions[s.decision].selected = [s.option];
      else {
        const grp = def.options.find((o) => o.id === s.option)?.group;
        c.decisions[s.decision].selected = [...c.decisions[s.decision].selected.filter((x) => x !== 'none' && (!grp || def.options.find((o) => o.id === x)?.group !== grp) && !(s.decision === 'confounding' && x === 'none')), s.option];
      }
    });
  } else if (!active().decisions[s.decision].selected.includes(s.option)) choose(s.decision, s.option);
}

export function setDataMode(mode: DataMode) {
  const cur = active();
  if (cur.data.mode === mode) return;
  edit(`Data mode: ${cur.data.mode} → ${mode}`, (c) => {
    c.data.mode = mode;
    // Synthetic data have no text: swap text-based options for their synthetic counterparts (and back), visibly in history.
    if (mode === 'simulation') {
      c.decisions.features.params._textSelection = c.decisions.features.selected.join(',');
      c.decisions.features.selected = ['synthetic'];
      if (c.decisions.population.selected.length) c.decisions.population.params._textSelection = c.decisions.population.selected.join(',');
      c.decisions.population.selected = ['synthetic'];
      c.decisions.confounding.selected = c.decisions.confounding.selected.filter((x) => x !== 'topic-masking');
    } else if (cur.data.mode === 'simulation') {
      const back = (d: DecisionId, fallback: string[]) => {
        const saved = String(c.decisions[d].params._textSelection ?? '');
        c.decisions[d].selected = saved ? saved.split(',') : fallback;
        delete c.decisions[d].params._textSelection;
      };
      back('features', ['char-ngrams']);
      back('population', ['matched']);
    }
  });
}

export function setData(label: string, fn: (d: Config['data']) => void) {
  edit(label, (c) => fn(c.data));
}

export function undo() {
  const id = active().meta.id, p = state.past[id];
  if (!p?.length) return;
  const e = p.pop()!;
  (state.future[id] ??= []).push({ config: active(), label: e.label, at: e.at });
  state.configs = state.configs.map((c) => (c.meta.id === id ? e.config : c));
  persist(); notify(); scheduleRun();
}
export function redo() {
  const id = active().meta.id, f = state.future[id];
  if (!f?.length) return;
  const e = f.pop()!;
  (state.past[id] ??= []).push({ config: active(), label: e.label, at: e.at });
  state.configs = state.configs.map((c) => (c.meta.id === id ? e.config : c));
  persist(); notify(); scheduleRun();
}
/** Restore an earlier version from history (itself recorded, so it can be undone). */
export function restore(index: number) {
  const e = state.past[active().meta.id]?.[index];
  if (!e) return;
  const next = cloneConfig(e.config);
  next.meta = { ...active().meta };
  commit(next, `Restored version: ${e.label}`);
}

// ------------------------------------------------------------------ configurations
export function addConfig(c: Config, makeActive = true) {
  state.configs = [...state.configs, c];
  if (makeActive) switchTo(c.meta.id);
  persist(); notify(); scheduleRun();
}
/** True for an untouched blank configuration (as on a first visit): starting from a preset replaces it rather than adding another. */
function pristine(c: Config) {
  return !c.meta.presetId && !(state.past[c.meta.id]?.length) && Object.values(c.decisions).every((d) => !d.selected.length);
}
function addOrReplace(c: Config) {
  const cur = active();
  if (pristine(cur) && state.configs.length === 1) {
    state.configs = [c]; delete state.past[cur.meta.id]; delete state.future[cur.meta.id]; delete state.results[cur.meta.id];
    state.activeId = c.meta.id; persist(); notify(); scheduleRun();
  } else addConfig(c);
}
/** A new configuration with no decisions made. */
export function newBlank() {
  if (pristine(active())) { toast('Blank configuration', 'Choose the data next, then make each decision.'); return; }
  addConfig(emptyConfig('My LR system')); toast('Blank configuration created', 'Choose the data next, then make each decision.');
}
export function newFromPreset(id: string) { addOrReplace(configFromPreset(id)); toast('Configuration created', PRESETS.find((p) => p.id === id)?.name); }
export function duplicate(id = state.activeId) {
  const src = state.configs.find((c) => c.meta.id === id)!;
  const c = cloneConfig(src);
  const now = new Date().toISOString();
  c.meta = { ...c.meta, id: newId(), name: `${src.meta.name} (copy)`, created: now, modified: now };
  addConfig(c);
  if (state.results[src.meta.id]) state.results[c.meta.id] = state.results[src.meta.id];
  toast('Configuration duplicated', 'Change one component and compare it with the original.');
  return c.meta.id;
}
export function rename(name: string) {
  edit(`Renamed to “${name}”`, (c) => { c.meta.name = name.trim() || 'Untitled LR system'; });
}
export function removeConfig(id: string) {
  if (state.configs.length <= 1) return;
  state.configs = state.configs.filter((c) => c.meta.id !== id);
  delete state.results[id]; delete state.past[id]; delete state.future[id];
  if (state.activeId === id) state.activeId = state.configs[0].meta.id;
  if (state.compareWith === id) state.compareWith = null;
  persist(); notify();
}
export function switchTo(id: string) {
  state.activeId = id;
  if (state.compareWith === id) state.compareWith = null;
  notify(); scheduleRun();
}

// ------------------------------------------------------------------ navigation and selection
export function setView(v: ViewId) { state.view = v; state.step = stepOfView(v); state.compareWith = null; if (state.split === v) state.split = null; persistUi(); notify(); }
/** Go to a workflow step, showing its first view unless one of its views is already shown. */
export function setStep(s: StepId) {
  const st = STEPS.find((x) => x.id === s)!;
  state.step = s;
  state.compareWith = null;
  state.sidebarOpen = false;
  if (st.views.length && !st.views.includes(state.view)) state.view = st.views[0];
  if (state.split === state.view) state.split = null;
  persistUi(); notify();
  window.scrollTo({ top: 0 });
}
export function setSplit(v: ViewId | null) { state.split = v === state.view ? null : v; persistUi(); notify(); }
export function setDecision(d: DecisionId) { state.decision = d; state.overview = false; state.selection = { kind: 'decision', id: d }; state.sidebarOpen = false; notify(); }
/** Show the overview of all decisions in the Decision view. */
export function showOverview() { state.overview = true; state.view = 'decision'; state.step = 'decisions'; state.sidebarOpen = false; notify(); }
export function select(sel: Selection) {
  state.selection = sel;
  if (sel?.kind === 'decision') { state.decision = sel.id; state.overview = false; }
  if (sel?.kind === 'node') { const n = derived().pipeline.nodes.find((x) => x.id === sel.id); if (n?.decisions[0]) state.decision = n.decisions[0]; }
  notify();
}
export function setCompare(id: string | null) { state.compareWith = id; if (id !== null) state.step = 'explore'; notify(); }

let toastTimer = 0;
export function toast(title: string, body?: string) {
  state.toast = { title, body };
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { state.toast = null; notify(); }, 3200);
  notify();
}

// ------------------------------------------------------------------ persistence (configurations only — never texts)
let saveTimer = 0;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveNow, 400);
}
export function saveNow() {
  const ok = saveWorkspace({ configs: state.configs, activeId: state.activeId, step: state.step, view: state.view, split: state.split });
  state.savedAt = ok ? new Date().toISOString() : null;
  notify();
  return ok;
}
const persistUi = persist;

/** Restore the saved workspace. False on a first visit (nothing saved). */
export function restoreWorkspace(): boolean {
  const w = loadWorkspace();
  if (!w) return false;
  state.configs = w.configs;
  state.activeId = w.configs.some((c) => c.meta.id === w.activeId) ? w.activeId : w.configs[0].meta.id;
  state.view = (w.view as ViewId) ?? state.view;
  state.split = (w.split as ViewId | null) ?? null;
  state.step = STEPS.some((s) => s.id === w.step) ? (w.step as StepId) : stepOfView(state.view);
  state.savedAt = w.savedAt ?? null;
  return true;
}

// ------------------------------------------------------------------ running (wired up by src/app/runner.ts)
let runHook: (() => void) | null = null;
export const setRunHook = (fn: () => void) => { runHook = fn; };
let runTimer = 0;
/** Results are recomputed automatically shortly after a change, when the system can be executed. */
export function scheduleRun(delay = 500) {
  clearTimeout(runTimer);
  runTimer = window.setTimeout(() => runHook?.(), delay);
}
