/**
 * Entry point. The whole interface is a function of the store: every
 * notification re-renders it. Scroll positions, keyboard focus and sliders
 * being dragged are carried over, so re-rendering is invisible to the user.
 */
import './styles.css';
import { run } from './app/runner';
import { loadBuiltinCorpus } from './corpus/builtin';
import { active, redo, restoreWorkspace, scheduleRun, setRunHook, state, subscribe, undo, VIEWS, type ViewId } from './app/store';
import { closeDialog, closeDrawer, openDialog, ui } from './app/ui';
import { discardDataDraft, renderDialog, renderDrawer, WELCOMED_KEY } from './ui/dialogs';
import { h, icon, replace } from './ui/dom';
import { installTooltips } from './ui/tooltip';
import { dataPage, inspector, sidebar, startPage, stepNav, stepper, tabs, topbar } from './ui/shell';
import { ctx, type ViewCtx } from './views/context';
import { renderCompare } from './views/compare';
import { renderDecision } from './views/decision';
import { renderEvaluation } from './views/evaluation';
import { renderForensic } from './views/forensic';
import { renderImplementation } from './views/implementation';
import { renderLinguistic } from './views/linguistic';
import { renderMathematical } from './views/mathematical';
import { renderPipeline } from './views/pipeline';
import { renderStatistical } from './views/statistical';

const RENDER: Record<ViewId, (c: ViewCtx) => HTMLElement> = {
  decision: renderDecision, pipeline: renderPipeline, linguistic: renderLinguistic, mathematical: renderMathematical,
  statistical: renderStatistical, evaluation: renderEvaluation, forensic: renderForensic, implementation: renderImplementation,
};

const app = document.getElementById('app')!;
const dialog = document.createElement('dialog');
dialog.className = 'modal';
dialog.setAttribute('aria-labelledby', 'modal-title');
dialog.addEventListener('close', () => { if (ui.dialog) closeDialog(); });
dialog.addEventListener('click', (e) => { if (e.target === dialog) closeDialog(); });
document.body.append(dialog);

const pane = (id: ViewId, c: ViewCtx, which: 'primary' | 'secondary') => {
  const v = VIEWS.find((x) => x.id === id)!;
  let body: HTMLElement;
  try { body = RENDER[id](c); } catch (e) {
    console.error(e);
    body = h('div', { class: 'banner banner-blocked' }, icon('cross'), h('div', null, h('strong', null, 'This view could not be drawn. '), (e as Error).message));
  }
  return h('section', { class: `pane pane-${which}`, id: `pane-${which}`, 'aria-label': `${v.label} view` },
    h('div', { class: 'pane-head' }, icon(id, 18), h('h2', null, `${v.label} view`), h('span', { class: 'small muted' }, v.blurb)),
    body);
};

function build(): HTMLElement[] {
  const c = ctx();
  if (state.step !== 'data' && ui.dialog !== 'data') discardDataDraft();
  const comparing = state.compareWith !== null;
  const main = comparing
    ? h('main', { class: 'main', id: 'main' }, h('section', { class: 'pane', id: 'pane-compare', 'aria-label': 'Compare configurations' }, h('div', { class: 'pane-head' }, icon('compare', 18), h('h2', null, 'Compare configurations')), renderCompare()))
    : state.step === 'start' ? h('main', { class: 'main', id: 'main' }, startPage())
      : state.step === 'data' ? h('main', { class: 'main', id: 'main' }, dataPage())
        : h('main', { class: 'main', id: 'main' }, tabs(), state.step === 'explore' ? inspector() : null,
          h('div', { class: `panes ${state.split ? 'is-split' : ''}` }, pane(state.view, c, 'primary'), state.split ? pane(state.split, c, 'secondary') : null),
          state.step === 'decisions' ? null : stepNav());
  const withSidebar = state.step === 'decisions' && !comparing;
  return [
    h('a', { class: 'skip', href: '#main' }, 'Skip to the main content'),
    topbar(),
    stepper(),
    h('div', { class: `layout ${withSidebar ? '' : 'no-side'}` }, withSidebar ? sidebar() : null, main, renderDrawer()),
    h('footer', { class: 'footer' },
      h('span', null, 'Likelihood-rat v0.1 · John Blake, Aston University · runs entirely in your browser; no text leaves this computer'),
      h('span', null, 'A teaching and research tool. Not validated for casework.')),
    state.toast ? h('div', { class: 'toast', role: 'status' }, h('strong', null, state.toast.title), state.toast.body ? h('div', { class: 'small' }, state.toast.body) : null) : null,
  ].filter(Boolean) as HTMLElement[];
}

// ------------------------------------------------------------------ render with focus and scroll preservation
const SCROLLERS = ['#pane-primary', '#pane-secondary', '#pane-compare', '.sidebar', '.drawer'];
function pathOf(el: Element, root: Element): number[] | null {
  const p: number[] = [];
  for (let e: Element | null = el; e && e !== root; e = e.parentElement) {
    if (!e.parentElement) return null;
    p.unshift([...e.parentElement.children].indexOf(e));
  }
  return p;
}
const atPath = (root: Element, p: number[]) => p.reduce<Element | null>((e, i) => e?.children[i] ?? null, root);

/** Replace everything except `keep` and its ancestors, which take the new attributes. False if the structure differs. */
function patchAround(oldRoot: Element, newRoot: Element, keep: Element): boolean {
  const path = pathOf(keep, oldRoot);
  if (!path) return false;
  let o: Element = oldRoot, n: Element = newRoot;
  const pairs: [Element, Element, number][] = [];
  for (const i of path) {
    const oc = o.children[i], nc = n.children[i];
    if (!oc || !nc || oc.tagName !== nc.tagName || (oc === keep && nc.id !== keep.id)) return false;
    pairs.push([o, n, i]); o = oc; n = nc;
  }
  for (const [op, np, i] of pairs) {
    const kept = op.children[i], target = np.children[i];
    for (const c of [...op.childNodes]) if (c !== kept) c.remove();
    const nodes = [...np.childNodes], at = nodes.indexOf(target);
    kept.before(...nodes.slice(0, at));
    kept.after(...nodes.slice(at + 1));
    if (kept !== keep) {
      for (const a of [...kept.attributes]) if (!target.hasAttribute(a.name)) kept.removeAttribute(a.name);
      for (const a of [...target.attributes]) kept.setAttribute(a.name, a.value);
    }
  }
  return true;
}

function render() {
  const focused = document.activeElement instanceof HTMLElement && app.contains(document.activeElement) ? document.activeElement : null;
  const keep = focused && focused.id && focused.matches('input[type=range], textarea, input[type=text], input[type=number]') ? focused : null;
  const focusKey = focused ? { id: focused.id, data: focused.getAttribute('data-focus'), path: pathOf(focused, app), tag: focused.tagName, text: focused.textContent } : null;
  const scroll = SCROLLERS.map((sel) => [sel, app.querySelector(sel)?.scrollTop ?? 0] as const);
  const winY = window.scrollY;

  const next = h('div', null, build());
  // A slider being dragged (or a field being typed in) must never leave the document, or the browser ends the
  // drag. Everything else is replaced; the chain of ancestors leading to that control is patched in place.
  if (!(keep && patchAround(app, next, keep))) replace(app, ...next.childNodes);
  for (const [sel, top] of scroll) { const el = app.querySelector(sel); if (el) el.scrollTop = top; }
  window.scrollTo({ top: winY });
  if (focusKey && !(keep && keep.isConnected)) {
    const target = (focusKey.id && document.getElementById(focusKey.id))
      || (focusKey.data && app.querySelector(`[data-focus="${focusKey.data}"]`))
      || (focusKey.path && atPath(app, focusKey.path));
    if (target instanceof HTMLElement && target.tagName === focusKey.tag) target.focus({ preventScroll: true });
  }

  // Dialog: one persistent element, content swapped.
  const content = renderDialog();
  if (content) {
    const fIn = dialog.contains(document.activeElement) ? pathOf(document.activeElement!, dialog) : null;
    replace(dialog, content);
    if (!dialog.open) { dialog.showModal(); (dialog.querySelector('[data-focus]') as HTMLElement | null)?.focus(); }
    else if (fIn) (atPath(dialog, fIn) as HTMLElement | null)?.focus?.({ preventScroll: true });
  } else if (dialog.open) dialog.close();
  document.title = 'Likelihood-rat';
}

subscribe(render);

// ------------------------------------------------------------------ keyboard
document.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement;
  const typing = t.matches('input[type=text], input[type=number], textarea, [contenteditable]');
  if ((e.ctrlKey || e.metaKey) && !typing && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  else if ((e.ctrlKey || e.metaKey) && !typing && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  else if (e.key === 'Escape' && ui.drawer && !ui.dialog) closeDrawer();
});

// ------------------------------------------------------------------ start
async function start() {
  installTooltips();
  const returning = restoreWorkspace();
  setRunHook(() => void run());
  render();
  let welcomed = false;
  try { welcomed = !!localStorage.getItem(WELCOMED_KEY); localStorage.setItem(WELCOMED_KEY, '1'); } catch { /* storage blocked: show it */ }
  if (!returning && !welcomed) openDialog('welcome');
  const splash = document.getElementById('splash');
  splash?.classList.add('done');
  setTimeout(() => splash?.remove(), 400);
  if (active().data.mode === 'empirical' && active().data.corpus === 'enron') await loadBuiltinCorpus();
  scheduleRun(0);
}

start().catch((e) => {
  const st = document.getElementById('splash-status');
  if (st) st.textContent = `Likelihood-rat could not start: ${(e as Error).message}`;
  document.getElementById('splash')?.classList.add('failed');
});
