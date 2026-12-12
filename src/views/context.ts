import { active, derived, result, setStep, state } from '../app/store';
import type { Config } from '../config/schema';
import type { ExperimentResult } from '../engine/experiment';
import type { Pipeline } from '../pipeline/generate';
import type { Assessment } from '../rules/engine';
import { h, icon } from '../ui/dom';

export interface ViewCtx {
  cfg: Config;
  assessment: Assessment;
  pipeline: Pipeline;
  /** The latest result for this configuration, possibly stale. */
  r: ExperimentResult | null;
  /** True when r matches the current configuration. */
  current: boolean;
}

export function ctx(): ViewCtx {
  const cfg = active(), { assessment, pipeline } = derived(), { r, current } = result(cfg);
  return { cfg, assessment, pipeline, r, current };
}


/**
 * Banner shown wherever results would appear but are absent, stale or blocked.
 * Stale results are never shown as current: views render them only behind this banner, greyed.
 */
export function resultBanner(c: ViewCtx): HTMLElement | null {
  if (c.cfg.data.mode === 'illustrative') return h('div', { class: 'banner banner-illustrative' }, icon('info'), h('div', null, h('strong', null, 'Illustrative mode. '), 'Figures below use made-up numbers to explain the concepts. To compute real results, ', h('button', { class: 'link-btn', onclick: () => setStep('data') }, 'choose Simulated or Empirical in step 2, Data'), '.'));
  if (state.running?.configId === c.cfg.meta.id) return h('div', { class: 'banner banner-running', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('div', null, h('strong', null, 'Computing… '), `${state.running.label} (${Math.round(state.running.fraction * 100)}%)`, c.r && !c.current ? ' — results below belong to the previous configuration.' : ''));
  if (c.assessment.blockers.length) return h('div', { class: 'banner banner-blocked' }, icon('cross'), h('div', null, h('strong', null, 'This system cannot be executed yet. '), h('ul', null, c.assessment.blockers.slice(0, 4).map((b) => h('li', null, b))), c.r ? h('p', null, 'Results shown are from a previous configuration and are out of date.') : null));
  if (state.runError) return h('div', { class: 'banner banner-blocked' }, icon('cross'), h('div', null, h('strong', null, 'Computation failed. '), state.runError));
  if (c.r && !c.current) return h('div', { class: 'banner banner-stale' }, icon('review'), h('div', null, h('strong', null, 'Out of date. '), 'The configuration has changed since these results were computed; they will be recomputed.'));
  if (!c.r) return h('div', { class: 'banner' }, icon('info'), h('div', null, 'No results yet. They are computed automatically when the system is complete.'));
  return null;
}

/** Wrapper that greys out stale content. */
export const staleWrap = (c: ViewCtx, ...children: (Node | null)[]) => h('div', { class: c.current ? '' : 'is-stale', 'aria-hidden': c.current ? null : 'false' }, children);

/**
 * The case in plain words: which document of which author plays the questioned and the known text.
 * Author names carry a tooltip with the corpus identifier.
 */
export function caseLine(c: ViewCtx, opts: { lead?: string } = {}): HTMLElement | null {
  const cs = c.r?.case;
  if (!cs) return null;
  const lead = h('strong', null, opts.lead ?? 'Case: ');
  if (cs.source === 'custom' || !cs.q || !cs.k) return h('p', { class: 'small case-line' }, lead, 'your own questioned and known texts (pasted in step 2, Data). The true answer is unknown.');
  const corpus = c.cfg.data.mode === 'simulation' ? 'synthetic author' : c.cfg.data.corpus === 'enron' ? 'Enron author' : 'author';
  const who = (a: { author: string; name: string }) => h('span', { class: 'author-name', tabindex: '0', 'data-tip': c.cfg.data.corpus === 'enron' && c.cfg.data.mode === 'empirical' ? `Enron mailbox “${a.author}”. Documents are numbered in date order; each is about 500 words of this person’s sent email, joined together.` : `Author id “${a.author}”` }, a.name);
  const same = cs.truth === 'same';
  return h('p', { class: 'small case-line' }, lead,
    'questioned text = document ', String(cs.q.doc), ` of ${corpus} `, who(cs.q), '; known text',
    cs.k.docs ? [`s = all ${same ? 'other ' : ''}${cs.k.docs.length} documents of `, same ? 'the same author' : [`${corpus} `, who(cs.k)], ', pooled'] : [' = document ', String(cs.k.doc), ' of ', same ? 'the same author' : [`${corpus} `, who(cs.k)]], '. ',
    h('span', { class: 'muted' }, `Both come from the test set, so the true answer is known (${same ? 'same' : 'different'} author). Change the case in step 2, Data.`));
}
