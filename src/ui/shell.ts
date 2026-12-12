/** Application shell: top bar, workflow steps, the Start and Data pages, decision sidebar, view tabs, split view and the selection inspector. */
import { run } from '../app/runner';
import {
  active, derived, duplicate, redo, removeConfig, result, saveNow, select, setCompare, setDataMode, setDecision, setSplit, setStep, setView, showOverview,
  state, type StepId, STEPS, switchTo, toast, undo, VIEWS, type ViewId,
} from '../app/store';
import { openDialog, openDrawer } from '../app/ui';
import type { DataMode } from '../config/schema';
import { DECISION_BY_ID, DECISIONS, STAGES } from '../kb/decisions';
import { featureLabel } from '../views/linguistic';
import { inspectLinks, STAGE_COLOURS } from '../views/pipeline';
import { dataBody, presetChooser } from './dialogs';
import { h, icon } from './dom';

const STATUS_ICON = { complete: ['check', 'Complete'], caution: ['warn', 'Caution'], problem: ['cross', 'Incompatible'], review: ['review', 'Needs review'], empty: ['', 'Not decided'] } as const;

export function topbar(): HTMLElement {
  const cfg = active();
  const past = state.past[cfg.meta.id]?.length ?? 0, future = state.future[cfg.meta.id]?.length ?? 0;
  const item = (label: string, ic: string | null, fn: () => void, disabled = false) =>
    h('button', { class: 'menu-item', disabled, onclick: (e: Event) => { closeMenu(e); fn(); } }, ic ? icon(ic, 14) : null, ic ? ' ' : null, label);
  return h('header', { class: 'topbar' },
    state.step === 'decisions' ? h('button', { class: 'icon-btn mobile-only', 'aria-label': 'Decisions', onclick: () => { state.sidebarOpen = !state.sidebarOpen; select(state.selection); } }, icon('menu')) : null,
    h('div', { class: 'brand' },
      h('img', { class: 'logo', src: `${import.meta.env.BASE_URL}favicon.jpg`, alt: '', width: 37, height: 34 }),
      h('div', null, h('h1', { class: 'brand-name' }, 'Likelihood-rat'), h('div', { class: 'tagline' }, 'Exploring ', h('span', { class: 'hl' }, 'likelihood rat'), 'io systems for forensic authorship analysis'))),
    h('details', { class: 'menu config-menu' },
      h('summary', { 'aria-label': 'Configuration menu', 'data-tip': 'The configuration you are working on. Switch, start a new one, rename, import or export.' }, h('span', { class: 'cfg-name' }, cfg.meta.name), icon('chevDown', 14)),
      h('div', { class: 'menu-pop' },
        h('div', { class: 'label-caps' }, 'Configurations'),
        state.configs.map((c) => h('button', { class: `menu-item ${c.meta.id === cfg.meta.id ? 'on' : ''}`, onclick: (e: Event) => { closeMenu(e); switchTo(c.meta.id); } }, c.meta.name)),
        h('hr'),
        item('New from a preset…', 'plus', () => setStep('start')),
        item('Duplicate', 'copy', () => duplicate()),
        item('Rename…', null, () => openDialog('rename')),
        item('History…', 'history', () => openDialog('history')),
        h('hr'),
        item('Import…', 'upload', () => openDialog('import')),
        item('Export…', 'download', () => openDialog('export')),
        item('Compare with another…', 'compare', () => setCompare(state.configs.find((c) => c.meta.id !== cfg.meta.id)?.meta.id ?? '')),
        h('hr'),
        item('Delete', 'trash', () => { if (confirm(`Delete “${cfg.meta.name}”? This cannot be undone.`)) removeConfig(cfg.meta.id); }, state.configs.length < 2))),
    h('div', { class: 'top-actions' },
      h('button', { class: 'icon-btn', 'aria-label': 'Undo', 'data-tip': past ? `Undo: ${state.past[cfg.meta.id]!.at(-1)!.label}` : 'Nothing to undo', disabled: !past, onclick: undo }, icon('undo')),
      h('button', { class: 'icon-btn', 'aria-label': 'Redo', 'data-tip': future ? `Redo: ${state.future[cfg.meta.id]!.at(-1)!.label}` : 'Nothing to redo', disabled: !future, onclick: redo }, icon('redo')),
      h('button', { class: 'btn primary', 'data-tip': state.savedAt ? `Saved in this browser at ${new Date(state.savedAt).toLocaleTimeString('en-GB')}` : 'Save in this browser', onclick: () => { if (saveNow()) toast('Configuration saved', 'Saved in this browser. Use Export to keep a file.'); else toast('Could not save', 'This browser blocks local storage. Use Export instead.'); } }, icon('save'), h('span', { class: 'lbl' }, ' Save')),
      h('button', { class: 'help', 'aria-label': 'How it works', 'data-tip': 'How it works', onclick: () => openDialog('help') }, '?')));
}

const MODE_NAME: Record<DataMode, string> = { illustrative: 'Illustrative', simulation: 'Simulated', empirical: 'Empirical' };

/** Run state of the active configuration: [css key, words]. */
function runStatus(): [string, string] {
  const { r, current } = result(), { assessment } = derived(), cfg = active();
  const running = state.running?.configId === cfg.meta.id;
  return cfg.data.mode === 'illustrative' ? ['illustrative', 'Illustrative: nothing computed']
    : running ? ['running', `Computing ${Math.round(state.running!.fraction * 100)}%`]
      : assessment.blockers.length ? ['blocked', `Not runnable yet (${assessment.blockers.length})`]
        : state.runError ? ['blocked', 'Computation failed']
          : current ? ['current', 'Results up to date'] : r ? ['stale', 'Results out of date'] : ['idle', 'Not run yet'];
}

/** The numbered workflow strip: where you are, what each step holds, and what comes next. */
export function stepper(): HTMLElement {
  const cfg = active(), { assessment } = derived();
  const hard = assessment.findings.some((f) => f.severity === 'hard');
  const rs = runStatus();
  const sub: Record<StepId, string> = {
    start: cfg.meta.name,
    data: cfg.data.mode === 'empirical' ? `Empirical · ${cfg.data.corpus === 'enron' ? 'Enron corpus' : 'your corpus'}` : MODE_NAME[cfg.data.mode],
    decisions: `${assessment.complete} of 12 made${hard ? ' · conflicts' : ''}`,
    results: rs[1],
    explore: 'Views, compare, export',
  };
  const done: Partial<Record<StepId, boolean>> = { decisions: !assessment.blockers.length && !hard && assessment.complete > 0, results: rs[0] === 'current' };
  const cur = STEPS.findIndex((s) => s.id === state.step);
  return h('nav', { class: 'stepper', 'aria-label': 'Steps' }, h('ol', null, STEPS.map((s, i) => {
    const on = s.id === state.step && state.compareWith === null;
    return h('li', { class: `step ${on ? 'on' : ''} ${i === cur + 1 ? 'next' : ''} ${i < cur ? 'before' : ''}` },
      h('button', { 'aria-current': on ? 'step' : null, 'data-tip': s.blurb, onclick: () => setStep(s.id) },
        h('span', { class: `step-num ${done[s.id] ? 'done' : ''}`, 'aria-hidden': 'true' }, done[s.id] ? icon('check', 13) : String(s.num)),
        h('span', { class: 'step-text' }, h('strong', null, s.label), h('small', { class: s.id === 'results' ? `rs-${rs[0]}` : '' }, sub[s.id])),
        i === cur + 1 ? h('span', { class: 'step-next' }, 'Next') : null),
      i < STEPS.length - 1 ? h('span', { class: 'step-arrow', 'aria-hidden': 'true' }, icon('chevRight', 14)) : null);
  })));
}

/** Back / next buttons at the foot of a step. */
export function stepNav(nextLabel?: string): HTMLElement {
  const i = STEPS.findIndex((s) => s.id === state.step), prev = STEPS[i - 1], next = STEPS[i + 1];
  return h('div', { class: 'step-nav' },
    prev ? h('button', { class: 'btn', onclick: () => setStep(prev.id) }, icon('chevLeft'), ` ${prev.num}. ${prev.label}`) : h('span'),
    next ? h('button', { class: 'btn primary', onclick: () => setStep(next.id) }, nextLabel ?? `Next: ${next.num}. ${next.label}`, ' ', icon('chevRight')) : h('span'));
}

const pageHead = (num: number, title: string, lead: string) => h('div', { class: 'page-head' },
  h('div', { class: 'eyebrow' }, `Step ${num} of ${STEPS.length}`), h('h2', null, title), h('p', { class: 'lead' }, lead));

/** Step 1: choose a starting point, or carry on with the current configuration. */
export function startPage(): HTMLElement {
  const cfg = active(), { assessment } = derived();
  const others = state.configs.filter((c) => c.meta.id !== cfg.meta.id);
  const started = assessment.complete > 0 || !!cfg.meta.presetId;
  return h('section', { class: 'pane page', id: 'pane-primary', 'aria-label': 'Step 1: Start' },
    pageHead(1, 'Choose a starting point', 'Every LR system is defined by twelve methodological decisions. Start from a system based on published work to see a complete example, or start blank and make each decision yourself.'),
    started ? h('div', { class: 'current-card' },
      h('div', null, h('span', { class: 'label-caps' }, 'You are working on'), h('strong', null, cfg.meta.name), h('span', { class: 'small muted' }, `${assessment.complete} of 12 decisions made · ${MODE_NAME[cfg.data.mode]} mode`)),
      h('div', { class: 'current-actions' },
        h('button', { class: 'btn ghost', onclick: () => openDialog('rename') }, 'Rename'),
        h('button', { class: 'btn primary', onclick: () => setStep('data') }, 'Continue with this one ', icon('chevRight')))) : null,
    others.length ? h('div', { class: 'other-configs' }, h('span', { class: 'small muted' }, 'Or switch to: '), others.map((c) => h('button', { class: 'chip', onclick: () => switchTo(c.meta.id) }, c.meta.name))) : null,
    h('h3', { class: 'page-sub' }, started ? 'Or start a new configuration' : 'Start a configuration'),
    ...presetChooser(() => setStep('data')),
    h('p', { class: 'small muted' }, 'Have a configuration file? ', h('button', { class: 'link-btn', onclick: () => openDialog('import') }, 'Import it'), '.'),
    stepNav());
}

/** Step 2: the data mode, then the texts (or synthetic data) the system is built and tested on. */
export function dataPage(): HTMLElement {
  const cfg = active(), mode = cfg.data.mode;
  const card = (m: DataMode, title: string, text: string) => h('button', { class: `mode-card mode-${m} ${mode === m ? 'on' : ''}`, 'aria-pressed': String(mode === m), onclick: () => setDataMode(m) },
    h('span', { class: 'mode-radio', 'aria-hidden': 'true' }), h('strong', null, title), h('span', { class: 'small' }, text));
  return h('section', { class: 'pane page', id: 'pane-primary', 'aria-label': 'Step 2: Data' },
    pageHead(2, 'Choose the data', 'Decide what the system works on. The three modes are never mixed: every chart says which one it shows.'),
    h('div', { class: 'mode-cards', role: 'group', 'aria-label': 'Data mode' },
      card('illustrative', 'Illustrative', 'Learn the concepts. Views show invented examples; nothing is computed.'),
      card('simulation', 'Simulated', 'Synthetic authors generated from assumptions you set. Shows how methods behave when the truth is known.'),
      card('empirical', 'Empirical', 'Real texts: the built-in Enron email corpus or your own. Results describe those texts.')),
    mode === 'illustrative' ? h('p', { class: 'small muted' }, 'No data settings in Illustrative mode. Go on to the decisions.')
      : h('div', { class: 'data-settings' }, h('h3', { class: 'page-sub' }, mode === 'empirical' ? 'Texts, validation split and the case' : 'Simulation settings'), ...dataBody()),
    stepNav());
}
/** The first required decision not yet made, if any. */
export function nextDecision() {
  const { assessment } = derived();
  return DECISIONS.find((d) => d.requirement === 'required' && assessment.status[d.id] === 'empty')?.id ?? null;
}

function closeMenu(e: Event) { (e.target as Element).closest('details')?.removeAttribute('open'); }

export function sidebar(): HTMLElement {
  const { assessment } = derived();
  const pct = Math.round((100 * assessment.complete) / 12);
  const nextId = nextDecision();
  return h('aside', { class: `sidebar ${state.sidebarOpen ? 'open' : ''}`, 'aria-label': 'Methodological decisions' },
    h('div', { class: 'progress-block' },
      h('div', { class: 'row-head' }, h('span', { class: 'label-caps' }, 'System progress'), h('strong', null, `${pct}%`)),
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Decisions made' }, h('span', { style: `width:${pct}%` })),
      h('p', { class: 'small muted' }, `${assessment.complete} of 12 decisions made`, assessment.findings.some((f) => f.severity === 'hard') ? ' · conflicts to resolve' : '')),
    h('nav', null,
      h('button', { class: `overview-btn ${state.view === 'decision' && state.overview ? 'active' : ''}`, onclick: showOverview }, icon('decision', 14), ' Overview of all decisions'),
      STAGES.map((st) => {
      const ds = DECISIONS.filter((d) => d.stage === st.id);
      const done = ds.filter((d) => assessment.status[d.id] !== 'empty').length;
      return h('div', { class: 'stage', style: `--stage:${STAGE_COLOURS[st.id]}` },
        h('div', { class: 'stage-title', 'data-tip': st.blurb }, h('span', { class: 'stage-num' }, String(st.id + 1)), h('div', null, h('strong', null, st.name), h('small', null, `${done}/3 decided`)), h('span', { class: 'range' }, st.range)),
        h('ul', { class: 'decision-list' }, ds.map((d) => {
          const stt = assessment.status[d.id], [ic, word] = STATUS_ICON[stt];
          const on = state.decision === d.id && !state.overview;
          return h('li', null, h('button', { class: `decision-link ${on ? 'active' : ''} ${d.id === nextId ? 'is-next' : ''} st-${stt}`, 'aria-current': on ? 'step' : null, onclick: () => { setDecision(d.id); if (state.view !== 'decision' && state.split !== 'decision') setView('decision'); } },
            h('span', { class: 'dot', 'aria-hidden': 'true' }, ic ? icon(ic, 12) : String(d.num)),
            h('span', { class: 'dl-name' }, d.title),
            h('span', { class: 'visually-hidden' }, `, ${word}`),
            stt !== 'complete' && stt !== 'empty' ? h('span', { class: `dl-flag fl-${stt}`, 'aria-hidden': 'true', 'data-tip': word }, icon(ic, 13)) : null,
            d.id === nextId ? h('span', { class: 'dl-next' }, 'next') : d.requirement === 'optional' && stt === 'empty' ? h('span', { class: 'dl-opt' }, 'optional') : null));
        })));
    })),
    h('div', { class: 'sidebar-footer' },
      h('button', { class: 'link-btn', onclick: () => openDialog('help') }, icon('decision', 14), ' How it works'),
      h('button', { class: 'link-btn', onclick: () => openDialog('references') }, icon('book', 14), ' References')));
}

export function tabs(): HTMLElement | null {
  const step = STEPS.find((s) => s.id === state.step)!;
  if (!step.views.length) return null;
  const { assessment } = derived(), cfg = active();
  const running = state.running?.configId === cfg.meta.id;
  const rs = runStatus();
  const views = VIEWS.filter((v) => step.views.includes(v.id));
  return h('div', { class: 'view-tabs-row' },
    views.length > 1 ? h('div', { class: 'view-tabs', role: 'tablist', 'aria-label': `${step.label} views` }, views.map((v) => h('button', {
      role: 'tab', id: `tab-${v.id}`, 'aria-selected': String(state.view === v.id), class: `${state.view === v.id ? 'on' : ''} ${state.split === v.id ? 'split-on' : ''}`, 'data-tip': v.blurb,
      onclick: () => setView(v.id), onkeydown: (e: KeyboardEvent) => tabKeys(e, v.id, views.map((x) => x.id)),
    }, icon(v.id, 16), h('span', null, v.label)))) : null,
    h('label', { class: 'split-pick', 'data-tip': 'Show a second view beside this one' }, icon('split', 16),
      h('select', { 'aria-label': 'Second view', onchange: (e: Event) => setSplit(((e.target as HTMLSelectElement).value || null) as ViewId | null) },
        h('option', { value: '', selected: !state.split }, 'Single view'), VIEWS.filter((v) => v.id !== state.view).map((v) => h('option', { value: v.id, selected: state.split === v.id }, `+ ${v.label}`)))),
    state.step === 'explore' ? h('span', { class: 'tab-actions' },
      h('button', { class: 'btn', 'data-tip': 'Compare this configuration with another', onclick: () => setCompare(state.configs.find((c) => c.meta.id !== cfg.meta.id)?.meta.id ?? '') }, icon('compare'), ' Compare'),
      h('button', { class: 'btn', onclick: () => openDialog('export') }, icon('download'), ' Export')) : null,
    h('span', { class: `run-status rs-${rs[0]}`, role: 'status', 'data-tip': assessment.blockers[0] ?? state.runError ?? 'Results are recomputed automatically after each change' }, h('i', { 'aria-hidden': 'true' }), rs[1]),
    cfg.data.mode !== 'illustrative' ? h('button', { class: 'icon-btn', 'aria-label': 'Run now', 'data-tip': 'Recompute now', disabled: !!assessment.blockers.length || running, onclick: () => void run(true) }, icon('play', 14)) : null);
}

function tabKeys(e: KeyboardEvent, id: ViewId, ids: ViewId[]) {
  const i = ids.indexOf(id);
  const next = e.key === 'ArrowRight' ? (i + 1) % ids.length : e.key === 'ArrowLeft' ? (i - 1 + ids.length) % ids.length : -1;
  if (next >= 0) { e.preventDefault(); setView(ids[next]); requestAnimationFrame(() => document.getElementById(`tab-${ids[next]}`)?.focus()); }
}

/** The selection, as seen across views: what it is and where else to inspect it. */
export function inspector(): HTMLElement | null {
  const sel = state.selection, { pipeline } = derived();
  if (!sel) return null;
  let title = '', sub = '', views: ViewId[] = [];
  if (sel.kind === 'decision') {
    const d = DECISION_BY_ID[sel.id], o = sel.option ? d.options.find((x) => x.id === sel.option) : undefined;
    title = o ? o.name : `${d.num}. ${d.title}`; sub = o ? `Decision ${d.num} · ${d.title}` : d.question;
    const nodes = pipeline.nodes.filter((n) => n.decisions.includes(sel.id));
    views = [...new Set(nodes.flatMap(inspectLinks))];
  } else if (sel.kind === 'node') {
    const n = pipeline.nodes.find((x) => x.id === sel.id);
    if (!n) return null;
    title = n.label; sub = `Pipeline component · ${n.sub_label}`; views = ['pipeline', ...inspectLinks(n)];
  } else {
    title = featureLabel(sel.key).shown; sub = `Feature · ${featureLabel(sel.key).type}`; views = ['linguistic'];
  }
  return h('div', { class: 'inspector', 'aria-label': 'Current selection' },
    h('span', { class: 'label-caps' }, 'Selected'), h('strong', null, title), h('span', { class: 'small muted' }, sub),
    sel.kind === 'decision' ? h('button', { class: 'link-btn', onclick: () => openDrawer(sel.id, sel.option) }, 'Explain') : null,
    h('span', { class: 'cross-links' }, views.length ? h('span', { class: 'small muted' }, 'Inspect in') : null,
      [...new Set(views)].filter((v) => v !== state.view).slice(0, 5).map((v) => h('button', { class: 'chip', onclick: () => setView(v) }, VIEWS.find((x) => x.id === v)!.label, ' ', icon('chevRight', 12)))));
}
