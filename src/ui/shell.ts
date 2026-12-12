/** Application shell: top bar, decision sidebar, view tabs, split view and the selection inspector. */
import { run } from '../app/runner';
import {
  active, derived, duplicate, redo, removeConfig, result, saveNow, select, setCompare, setDataMode, setDecision, setSplit, setView, showOverview,
  state, switchTo, toast, undo, VIEWS, type ViewId,
} from '../app/store';
import { openDialog, openDrawer } from '../app/ui';
import type { DataMode } from '../config/schema';
import { DECISION_BY_ID, DECISIONS, STAGES } from '../kb/decisions';
import { featureLabel } from '../views/linguistic';
import { inspectLinks, STAGE_COLOURS } from '../views/pipeline';
import { h, icon } from './dom';

const STATUS_ICON = { complete: ['check', 'Complete'], caution: ['warn', 'Caution'], problem: ['cross', 'Incompatible'], review: ['review', 'Needs review'], empty: ['', 'Not decided'] } as const;

export function topbar(): HTMLElement {
  const cfg = active(), mode = cfg.data.mode;
  const modeBtn = (m: DataMode, label: string, tip: string) => h('button', { class: `mode-${m} ${mode === m ? 'on' : ''}`, 'aria-pressed': String(mode === m), 'data-tip': tip, onclick: () => setDataMode(m) }, label);
  const past = state.past[cfg.meta.id]?.length ?? 0, future = state.future[cfg.meta.id]?.length ?? 0;
  return h('header', { class: 'topbar' },
    h('button', { class: 'icon-btn mobile-only', 'aria-label': 'Decisions', onclick: () => { state.sidebarOpen = !state.sidebarOpen; select(state.selection); } }, icon('menu')),
    h('div', { class: 'brand' },
      h('img', { class: 'logo', src: `${import.meta.env.BASE_URL}favicon.jpg`, alt: '', width: 37, height: 34 }),
      h('div', null, h('h1', { class: 'brand-name' }, 'Likelihood-', h('span', { class: 'hl' }, 'rat')), h('div', { class: 'tagline' }, 'Likelihood-ratio systems for forensic authorship analysis'))),
    h('details', { class: 'menu config-menu' },
      h('summary', { 'aria-label': 'Configuration menu' }, h('span', { class: 'cfg-name' }, cfg.meta.name), icon('chevDown', 14)),
      h('div', { class: 'menu-pop' },
        h('div', { class: 'label-caps' }, 'Configurations'),
        state.configs.map((c) => h('button', { class: `menu-item ${c.meta.id === cfg.meta.id ? 'on' : ''}`, onclick: (e: Event) => { closeMenu(e); switchTo(c.meta.id); } }, c.meta.name)),
        h('hr'),
        h('button', { class: 'menu-item', onclick: (e: Event) => { closeMenu(e); openDialog('presets'); } }, icon('plus', 14), ' New from a preset…'),
        h('button', { class: 'menu-item', onclick: (e: Event) => { closeMenu(e); duplicate(); } }, icon('copy', 14), ' Duplicate'),
        h('button', { class: 'menu-item', onclick: (e: Event) => { closeMenu(e); openDialog('rename'); } }, 'Rename…'),
        h('button', { class: 'menu-item', onclick: (e: Event) => { closeMenu(e); openDialog('history'); } }, icon('history', 14), ' History…'),
        h('button', { class: 'menu-item', onclick: (e: Event) => { closeMenu(e); openDialog('import'); } }, icon('upload', 14), ' Import…'),
        h('button', { class: 'menu-item', disabled: state.configs.length < 2, onclick: (e: Event) => { closeMenu(e); if (confirm(`Delete “${cfg.meta.name}”? This cannot be undone.`)) removeConfig(cfg.meta.id); } }, icon('trash', 14), ' Delete'))),
    h('div', { class: 'segmented modes', role: 'group', 'aria-label': 'Data mode' },
      modeBtn('illustrative', 'Illustrative', 'Invented examples that explain concepts. No computation.'),
      modeBtn('simulation', 'Simulated', 'Synthetic data generated from stated assumptions.'),
      modeBtn('empirical', 'Empirical', 'Real texts and implemented methods.')),
    h('div', { class: 'top-actions' },
      h('button', { class: 'icon-btn', 'aria-label': 'Undo', 'data-tip': past ? `Undo: ${state.past[cfg.meta.id]!.at(-1)!.label}` : 'Nothing to undo', disabled: !past, onclick: undo }, icon('undo')),
      h('button', { class: 'icon-btn', 'aria-label': 'Redo', 'data-tip': future ? `Redo: ${state.future[cfg.meta.id]!.at(-1)!.label}` : 'Nothing to redo', disabled: !future, onclick: redo }, icon('redo')),
      h('button', { class: `btn ${state.compareWith !== null ? 'on' : ''}`, onclick: () => setCompare(state.compareWith !== null ? null : (state.configs.find((c) => c.meta.id !== cfg.meta.id)?.meta.id ?? '')), 'data-tip': 'Compare two configurations' }, icon('compare'), h('span', { class: 'lbl' }, ' Compare')),
      h('button', { class: 'btn', onclick: () => openDialog('data'), 'data-tip': 'Corpus, upload, split, seed, case texts, simulation settings' }, icon('data'), h('span', { class: 'lbl' }, ' Data')),
      h('button', { class: 'btn', onclick: () => openDialog('export') }, icon('download'), h('span', { class: 'lbl' }, ' Export')),
      h('button', { class: 'btn primary', 'data-tip': state.savedAt ? `Saved in this browser at ${new Date(state.savedAt).toLocaleTimeString('en-GB')}` : 'Save in this browser', onclick: () => { if (saveNow()) toast('Configuration saved', 'Saved in this browser. Use Export to keep a file.'); else toast('Could not save', 'This browser blocks local storage. Use Export instead.'); } }, icon('save'), h('span', { class: 'lbl' }, ' Save')),
      h('button', { class: 'help', 'aria-label': 'How it works', 'data-tip': 'How it works', onclick: () => openDialog('help') }, '?')));
}

function closeMenu(e: Event) { (e.target as Element).closest('details')?.removeAttribute('open'); }

export function sidebar(): HTMLElement {
  const { assessment } = derived();
  const pct = Math.round((100 * assessment.complete) / 12);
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
          return h('li', null, h('button', { class: `decision-link ${on ? 'active' : ''} st-${stt}`, 'aria-current': on ? 'step' : null, onclick: () => { setDecision(d.id); if (state.view !== 'decision' && state.split !== 'decision') setView('decision'); } },
            h('span', { class: 'dot', 'aria-hidden': 'true' }, ic ? icon(ic, 12) : String(d.num)),
            h('span', { class: 'dl-name' }, d.title),
            h('span', { class: 'visually-hidden' }, `, ${word}`),
            stt !== 'complete' && stt !== 'empty' ? h('span', { class: `dl-flag fl-${stt}`, 'aria-hidden': 'true', 'data-tip': word }, icon(ic, 13)) : null,
            d.requirement === 'optional' && stt === 'empty' ? h('span', { class: 'dl-opt' }, 'optional') : null));
        })));
    })),
    h('div', { class: 'sidebar-footer' },
      h('button', { class: 'link-btn', onclick: () => openDialog('help') }, icon('decision', 14), ' How it works'),
      h('button', { class: 'link-btn', onclick: () => openDialog('references') }, icon('book', 14), ' References')));
}

export function tabs(): HTMLElement {
  const { r, current } = result();
  const { assessment } = derived();
  const cfg = active();
  const running = state.running?.configId === cfg.meta.id;
  const status = cfg.data.mode === 'illustrative' ? ['illustrative', 'Illustrative — no computation']
    : running ? ['running', `Computing ${Math.round(state.running!.fraction * 100)}%`]
      : assessment.blockers.length ? ['blocked', `Not executable (${assessment.blockers.length})`]
        : state.runError ? ['blocked', 'Computation failed']
          : current ? ['current', 'Results up to date'] : r ? ['stale', 'Results out of date'] : ['idle', 'Not run yet'];
  return h('div', { class: 'view-tabs-row' },
    h('div', { class: 'view-tabs', role: 'tablist', 'aria-label': 'Views of the system' }, VIEWS.map((v) => h('button', {
      role: 'tab', id: `tab-${v.id}`, 'aria-selected': String(state.view === v.id), class: `${state.view === v.id ? 'on' : ''} ${state.split === v.id ? 'split-on' : ''}`, 'data-tip': v.blurb,
      onclick: () => setView(v.id), onkeydown: (e: KeyboardEvent) => tabKeys(e, v.id),
    }, icon(v.id, 16), h('span', null, v.label)))),
    h('label', { class: 'split-pick', 'data-tip': 'Show a second view beside the first' }, icon('split', 16),
      h('select', { 'aria-label': 'Second view', onchange: (e: Event) => setSplit(((e.target as HTMLSelectElement).value || null) as ViewId | null) },
        h('option', { value: '' , selected: !state.split }, 'Single view'), VIEWS.filter((v) => v.id !== state.view).map((v) => h('option', { value: v.id, selected: state.split === v.id }, `+ ${v.label}`)))),
    h('span', { class: `run-status rs-${status[0]}`, role: 'status', 'data-tip': assessment.blockers[0] ?? state.runError ?? 'Results are recomputed automatically after each change' }, h('i', { 'aria-hidden': 'true' }), status[1]),
    cfg.data.mode !== 'illustrative' ? h('button', { class: 'icon-btn', 'aria-label': 'Run now', 'data-tip': 'Recompute now', disabled: !!assessment.blockers.length || running, onclick: () => void run(true) }, icon('play', 14)) : null);
}

function tabKeys(e: KeyboardEvent, id: ViewId) {
  const i = VIEWS.findIndex((v) => v.id === id);
  const next = e.key === 'ArrowRight' ? (i + 1) % VIEWS.length : e.key === 'ArrowLeft' ? (i - 1 + VIEWS.length) % VIEWS.length : -1;
  if (next >= 0) { e.preventDefault(); setView(VIEWS[next].id); requestAnimationFrame(() => document.getElementById(`tab-${VIEWS[next].id}`)?.focus()); }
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
