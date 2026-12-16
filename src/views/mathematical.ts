/** Mathematical view: the formulas of the selected methods, in pipeline order, with worked calculations. */
import { notify, select, state } from '../app/store';
import type { DecisionId } from '../config/schema';
import { DECISION_BY_ID } from '../kb/decisions';
import { first } from '../kb/params';
import { fmt, fmtLR, h } from '../ui/dom';
import { modeBadge } from '../ui/charts';
import { tex } from '../ui/math';
import { caseLine, type ViewCtx, resultBanner } from './context';
import { lnLRAt, range } from './model';

let sliderX: number | null = null;
let sliderKey = '';

const CORE = [
  { title: 'The likelihood ratio', tex: '\\mathrm{LR} = \\frac{p(E \\mid H_p)}{p(E \\mid H_d)}', caption: 'How many times more probable the evidence E is if the same author wrote both texts (Hp) than if a different author did (Hd).', vars: [['E', 'the evidence: the questioned and known texts, as represented by the system'], ['H_p', 'the same-author proposition (conventionally the prosecution’s; decision 2)'], ['H_d', 'the different-author proposition (conventionally the defence’s). Some authors write H_s/H_d or H_1/H_2']] },
  { title: 'Odds form of Bayes’ theorem', tex: '\\underbrace{\\frac{P(H_p\\mid E)}{P(H_d\\mid E)}}_{\\text{posterior odds}} = \\underbrace{\\frac{p(E\\mid H_p)}{p(E\\mid H_d)}}_{\\text{LR}} \\times \\underbrace{\\frac{P(H_p)}{P(H_d)}}_{\\text{prior odds}}', caption: 'The analyst reports the LR. The prior and posterior odds belong to the trier of fact.', vars: [] as string[][] },
];

export function renderMathematical(c: ViewCtx): HTMLElement {
  const steps: DecisionId[] = ['features', 'representation', 'modelling', 'estimation', 'performance'];
  const section = (title: string, src: string, caption?: string, vars?: string[][], decision?: DecisionId, option?: string) =>
    h('section', { class: `formula-card ${state.selection?.kind === 'decision' && state.selection.id === decision && (!state.selection.option || state.selection.option === option) ? 'related' : ''}` },
      h('div', { class: 'formula-head' }, h('h3', null, title), h('span', { class: 'tag', 'data-tip': 'Holds for any data; not a calculation on your texts.' }, 'General formulation'),
        decision ? h('button', { class: 'chip', onclick: () => select({ kind: 'decision', id: decision, option }) }, `Decision ${DECISION_BY_ID[decision].num}`) : null),
      tex(src, true),
      caption ? h('p', { class: 'small' }, caption) : null,
      vars?.length ? h('dl', { class: 'vars' }, vars.flatMap(([sym, m]) => [h('dt', null, tex(sym)), h('dd', null, m)])) : null);

  const cards: HTMLElement[] = CORE.map((x) => section(x.title, x.tex, x.caption, x.vars));
  for (const d of steps) for (const o of c.cfg.decisions[d].selected) {
    const opt = DECISION_BY_ID[d].options.find((x) => x.id === o);
    for (const f of opt?.formula ?? []) cards.push(section(`${opt!.name}`, f.tex, f.caption, f.vars, d, o));
  }
  return h('div', { class: 'view view-math' },
    h('div', { class: 'view-toolbar' }, h('p', { class: 'muted small' }, 'Formulas of the selected methods, in the order the system applies them.'), modeBadge(c.cfg.data.mode)),
    worked(c),
    h('div', { class: 'formula-list' }, cards));
}

/** Step-by-step calculation for the case, or an illustrative one. */
function worked(c: ViewCtx): HTMLElement {
  const est = first(c.cfg, 'estimation'), arch = first(c.cfg, 'architecture');
  if (c.cfg.data.mode === 'illustrative' || !c.r?.case) {
    // Illustrative numbers, stated as such.
    const s = 0.62, a = -4.1, b = 7.3, ln = a + b * s;
    return h('section', { class: 'worked' },
      h('div', { class: 'formula-head' }, h('h3', null, 'Worked example'), modeBadge('illustrative')),
      c.cfg.data.mode !== 'illustrative' ? resultBanner(c) : null,
      h('p', { class: 'small' }, 'Suppose a score-based system compares two texts and gets a cosine similarity s = 0.62, and calibration has learned a = −4.1, b = 7.3. These numbers are invented for the explanation.'),
      tex(`\\ln\\mathrm{LR} = a + b\\,s = -4.1 + 7.3 \\times 0.62 = ${ln.toFixed(3)}`, true),
      tex(`\\log_{10}\\mathrm{LR} = \\frac{${ln.toFixed(3)}}{\\ln 10} = ${(ln / Math.LN10).toFixed(3)} \\quad\\Rightarrow\\quad \\mathrm{LR} = 10^{${(ln / Math.LN10).toFixed(3)}} \\approx ${Math.exp(ln).toFixed(2)}`, true),
      h('p', { class: 'small' }, `The evidence would be about ${Math.exp(ln).toFixed(1)} times more probable if the same author wrote both texts than if a different author from the population did.`));
  }
  const r = c.r, cs = r.case!;
  const x1 = arch === 'hybrid' ? cs.uncalibratedLnLR! : arch === 'feature' ? cs.uncalibratedLnLR! : cs.score!;
  const x2 = arch === 'hybrid' ? cs.score : undefined;
  const lines: HTMLElement[] = [];
  const inputName = arch === 'score' ? 's' : 'y';
  if (arch !== 'score') lines.push(tex(c.r?.lambdaG ? `y = \\lambda_G = ${fmt(cs.uncalibratedLnLR!, 3)}\\quad(\\text{LambdaG, uncalibrated})` : `y = \\ln\\mathrm{LR}_{\\text{${c.r?.dm ? 'DM' : c.r?.mvkd ? 'MVKD' : 'Poisson'}}} = ${fmt(cs.uncalibratedLnLR!, 3)}\\quad(\\text{uncalibrated})`, true));
  if (arch !== 'feature') lines.push(tex(`s = \\text{${r.scoreFn}}(x_Q, x_K) = ${fmt(cs.score!, 4)}`, true));
  const cal = r.calibration;
  if (cal.logistic && cal.logistic.b.length === 1) lines.push(tex(`\\ln\\mathrm{LR} = a + b\\,${inputName} = ${fmt(cal.logistic.a, 3)} + ${fmt(cal.logistic.b[0], 3)} \\times ${fmt(x1, 4)} = ${fmt(lnLRAt(r, x1), 3)}`, true));
  if (cal.logistic && cal.logistic.b.length === 2) lines.push(tex(`\\ln\\mathrm{LR} = a + b_1 y + b_2 s = ${fmt(cal.logistic.a, 3)} + ${fmt(cal.logistic.b[0], 3)}\\times${fmt(x1, 3)} + ${fmt(cal.logistic.b[1], 3)}\\times${fmt(x2!, 4)} = ${fmt(lnLRAt(r, x1, x2), 3)}`, true));
  if (cal.kde || cal.gaussian) lines.push(tex(`\\ln\\mathrm{LR} = \\ln \\hat f_{SA}(${inputName}) - \\ln \\hat f_{DA}(${inputName}) = ${fmt(lnLRAt(r, x1), 3)}`, true));
  if (est === 'direct') lines.push(tex(`\\ln\\mathrm{LR} = y = ${fmt(x1, 3)}\\quad(\\text{used without calibration})`, true));
  lines.push(tex(`\\log_{10}\\mathrm{LR} = ${fmt(cs.log10LR, 3)} \\quad\\Rightarrow\\quad \\mathrm{LR} \\approx ${texLR(cs.log10LR)}`, true));

  // Interactive: slide the input and watch the LR (uses the fitted model; labelled as such).
  const inputs = [...cal.inSS, ...cal.inDS];
  const [lo, hi] = range(inputs);
  const key = r.key;
  if (sliderKey !== key || sliderX === null) { sliderKey = key; sliderX = x1; }
  const xv = Math.min(hi, Math.max(lo, sliderX));
  const out = lnLRAt(r, xv, x2) / Math.LN10;
  const sliderEl = arch === 'hybrid' ? null : h('div', { class: 'slider-row' },
    h('label', { for: 'math-slider' }, `Try another ${arch === 'score' ? 'score' : 'uncalibrated ln LR'}`),
    h('input', { id: 'math-slider', type: 'range', min: lo, max: hi, step: (hi - lo) / 200, value: String(xv), oninput: (e: Event) => { sliderX = Number((e.target as HTMLInputElement).value); notify(); } }),
    h('output', { for: 'math-slider' }, `${inputName} = ${fmt(xv, 3)} → log₁₀ LR = ${fmt(out, 2)} (LR ≈ ${fmtLR(out)})`));
  return h('section', { class: 'worked' },
    h('div', { class: 'formula-head' }, h('h3', null, 'This case, step by step'), modeBadge(c.cfg.data.mode)),
    resultBanner(c),
    caseLine(c),
    h('p', { class: 'small muted' }, `The calibration parameters (a, b, or the densities) were fitted on ${r.calibration.inSS.length} same-author and ${r.calibration.inDS.length} different-author calibration pairs.`),
    lines, sliderEl);
}

/** An LR in TeX from its log10: 120, \frac{1}{35}, 3.2\times10^{6}. */
export function texLR(l: number): string {
  const mag = (a: number) => {
    if (a < 4) { const v = 10 ** a; return v >= 10 ? String(Math.round(v)) : v.toFixed(2); }
    const e = Math.floor(a);
    return `${(10 ** (a - e)).toFixed(1)}\\times10^{${e}}`;
  };
  return l >= 0 ? mag(l) : `\\frac{1}{${mag(-l)}}`;
}
