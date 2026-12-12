/** Evaluation view: validation design and performance of the configured system on held-out authors. */
import { notify } from '../app/store';
import { createRng } from '../compute/rng';
import { probit, rocPoints, summarise, tippett } from '../compute/metrics';
import { has } from '../kb/params';
import { DA, figure, frame, label, legend, modeBadge, path, SA, vline } from '../ui/charts';
import { fmt, fmtInt, h, icon } from '../ui/dom';
import { closedSetEvaluation } from './closedset';
import { resultBanner, staleWrap, type ViewCtx } from './context';

const distort = { scale: 1, shift: 0 };
let distortKey = '';

function illustrativeLRs() {
  const rng = createRng(11);
  return { ss: Array.from({ length: 200 }, () => rng.normal(1.1, 0.9)), ds: Array.from({ length: 800 }, () => rng.normal(-1.2, 1.0)) };
}

export function renderEvaluation(c: ViewCtx): HTMLElement {
  const illustrative = c.cfg.data.mode === 'illustrative';
  const r = c.r;
  if (!illustrative && !r) return h('div', { class: 'view view-eval' }, resultBanner(c));
  const base = illustrative ? illustrativeLRs() : { ss: r!.test.ssLog10, ds: r!.test.dsLog10 };
  const key = illustrative ? 'ill' : r!.key;
  if (distortKey !== key) { distortKey = key; distort.scale = 1; distort.shift = 0; }
  const modified = distort.scale !== 1 || distort.shift !== 0;
  const tf = (v: number) => v * distort.scale + distort.shift;
  const ss = base.ss.map(tf), ds = base.ds.map(tf);
  const sum = summarise(ss, ds);
  const badge = illustrative ? 'illustrative' : (c.cfg.data.mode as 'simulation' | 'empirical');
  const sel = (o: string) => illustrative || has(c.cfg, 'performance', o);
  const boot = !illustrative && !modified ? r!.bootstrap : undefined;

  const tile = (name: string, v: number, ci: [number, number] | undefined, tip: string, kind: 'disc' | 'cal' | 'both') =>
    h('div', { class: `tile tile-${kind}`, 'data-tip': tip },
      h('div', { class: 'tile-name' }, name),
      h('div', { class: 'tile-value' }, fmt(v, 3)),
      ci ? h('div', { class: 'tile-ci' }, `95% interval ${fmt(ci[0], 3)}–${fmt(ci[1], 3)}`) : null,
      h('div', { class: 'tile-meter', 'aria-hidden': 'true' }, h('span', { style: `width:${Math.min(100, Math.max(0, v * 100))}%` })),
      h('div', { class: 'tile-kind' }, { disc: 'discrimination', cal: 'calibration', both: 'discrimination + calibration' }[kind]));

  const tiles = h('div', { class: 'tiles' },
    sel('cllr') ? tile('Cllr', sum.cllr, boot?.cllr, 'Overall LR quality. 0 = perfect; 1 = no better than always saying LR = 1; above 1 = worse than useless.', 'both') : null,
    sel('cllr-min') ? tile('Cllr min', sum.minCllr, boot?.minCllr, 'The Cllr after the best possible recalibration: how good the system could be.', 'disc') : null,
    sel('cllr-min') ? tile('Calibration loss', sum.calLoss, undefined, 'Cllr − Cllr min: how much is lost because the LR values are the wrong size.', 'cal') : null,
    sel('eer') ? tile('EER', sum.eer, boot?.eer, 'Equal error rate: proportion of errors where both error types are equally frequent. Lower is better.', 'disc') : null);

  // Tippett plot
  const grid = Array.from({ length: 241 }, (_, i) => -6 + i * 0.05);
  const allL = [...ss, ...ds], lo = Math.max(-6, Math.floor(Math.min(...allL)) - 0.5), hi = Math.min(6, Math.ceil(Math.max(...allL)) + 0.5);
  const tp = tippett(ss, ds, grid.filter((g) => g >= lo && g <= hi));
  const ft = frame({ x: [lo, hi], y: [0, 1], xLabel: 'log₁₀ LR (≥ this value)', yLabel: 'Proportion of comparisons', title: 'Tippett plot', height: 240, yFormat: (v) => `${Math.round(v * 100)}%` });
  vline(ft, 0, { stroke: '#9a9a9a', 'stroke-dasharray': '3 3', 'stroke-width': 1 });
  path(ft, tp.map((p) => [p.x, p.ss]), { stroke: SA });
  path(ft, tp.map((p) => [p.x, p.ds]), { stroke: DA, 'stroke-dasharray': '6 4' });
  // Direct labels beside each curve where it crosses 50%: same-author to the right, different-author to the left.
  const half = (k: 'ss' | 'ds') => tp.find((p) => p[k] <= 0.5)?.x ?? (lo + hi) / 2;
  label(ft, half('ss') + 0.12, 0.58, 'same author', { class: 'direct-label' });
  label(ft, half('ds') - 0.12, 0.4, 'different author', { class: 'direct-label', 'text-anchor': 'end' });

  const figures: HTMLElement[] = [];
  if (sel('tippett')) figures.push(figure({ title: 'Tippett plot', badge, chart: ft.svg,
    legend: legend([{ label: `Same-author pairs (${fmtInt(ss.length)})`, color: SA }, { label: `Different-author pairs (${fmtInt(ds.length)})`, color: DA, dashed: true }]),
    caption: `Read at log₁₀ LR = 0 (LR = 1): ${fmt(100 * sum.misleadingSS, 1)}% of same-author pairs got LR < 1 and ${fmt(100 * sum.misleadingDS, 1)}% of different-author pairs got LR > 1 — misleading evidence. Better systems push the solid curve right and the dashed curve left.`,
    table: { head: ['log10 LR', 'Same author ≥', 'Different author ≥'], rows: tp.filter((_, i) => i % 5 === 0).map((p) => [p.x, p.ss, p.ds]) }, file: 'tippett' }));
  const roc = rocPoints(ss, ds);
  if (sel('det')) {
    const fd = frame({ x: [-2.6, 2.6], y: [-2.6, 2.6], xLabel: 'False-alarm rate', yLabel: 'Miss rate', title: 'DET curve', height: 240,
      xTicks: [0.01, 0.05, 0.2, 0.5, 0.8].map(probit), yTicks: [0.01, 0.05, 0.2, 0.5, 0.8].map(probit),
      xFormat: (v) => pct(v), yFormat: (v) => pct(v) });
    // Rates near 0 or 1 have probits beyond the axes (±∞ at the ends): keep the curve inside the plot.
    const inPlot = (v: number) => Math.max(-2.6, Math.min(2.6, v));
    path(fd, roc.map((p) => [inPlot(probit(p.fpr)), inPlot(probit(p.fnr))]), { stroke: '#f0f0f0' });
    path(fd, [[-2.6, -2.6], [2.6, 2.6]], { stroke: '#777', 'stroke-dasharray': '3 3', 'stroke-width': 1 });
    figures.push(figure({ title: 'DET curve', badge, chart: fd.svg, caption: `Each point is a decision threshold. Closer to the lower-left corner = better discrimination. The dashed diagonal meets the curve at the EER (${fmt(100 * sum.eer, 1)}%).`, file: 'det' }));
  }
  if (sel('roc')) {
    const fr = frame({ x: [0, 1], y: [0, 1], xLabel: 'False-alarm rate', yLabel: 'Hit rate', title: 'ROC curve', height: 240 });
    path(fr, roc.map((p) => [p.fpr, 1 - p.fnr]), { stroke: '#f0f0f0' });
    path(fr, [[0, 0], [1, 1]], { stroke: '#777', 'stroke-dasharray': '3 3', 'stroke-width': 1 });
    figures.push(figure({ title: 'ROC curve', badge, chart: fr.svg, caption: `Area under the curve ${fmt(sum.auc, 3)}: the probability that a random same-author pair gets a higher LR than a random different-author pair. 0.5 = chance.`, file: 'roc' }));
  }

  const design = illustrative ? h('p', { class: 'small muted' }, 'Illustrative LRs drawn from two normal distributions (seed 11). Not a result.')
    : h('dl', { class: 'kv design' },
      h('dt', null, 'Data'), h('dd', null, r!.datasetName),
      h('dt', null, 'Authors'), h('dd', null, `${r!.split.train.length} training · ${r!.split.cal.length} calibration · ${r!.split.test.length} test (seed ${r!.seed})`),
      h('dt', null, 'Documents'), h('dd', null, `${r!.docsPerSet.train} · ${r!.docsPerSet.cal} · ${r!.docsPerSet.test}`),
      h('dt', null, 'Test comparisons'), h('dd', null, `${fmtInt(r!.summary.nSS)} same-author, ${fmtInt(r!.summary.nDS)} different-author`),
      boot ? [h('dt', null, 'Uncertainty'), h('dd', null, `Author-level bootstrap, ${boot.reps} replicates. Pairs that share an author are not independent, so authors (not pairs) are resampled.`)] : null);

  return h('div', { class: 'view view-eval' },
    illustrative ? null : resultBanner(c),
    r?.test.leakage && !illustrative ? h('div', { class: 'banner banner-blocked' }, icon('warn'), h('div', null, h('strong', null, 'Data leakage. '), 'These "validation" pairs are the calibration pairs. The numbers are optimistic; switch decision 10 to an author-disjoint split to see honest performance.')) : null,
    staleWrap(illustrative ? { ...c, current: true } : c,
      h('div', { class: 'view-toolbar' }, h('p', { class: 'muted small' }, 'Performance on test authors never seen during development or calibration.'), modeBadge(badge)),
      tiles,
      h('div', { class: 'explain-box' },
        h('strong', null, 'Discrimination or calibration? '),
        'Discrimination is whether same-author pairs get higher LRs than different-author pairs. Calibration is whether the LR values are the right size. EER and Cllr min measure only the first; Cllr measures both. Try it: stretch or shift every LR below. Discrimination does not change, but Cllr does.',
        h('div', { class: 'slider-row compact' }, h('label', { for: 'ev-scale' }, 'Stretch LRs ×'), h('input', { id: 'ev-scale', type: 'range', min: 0.2, max: 4, step: 0.05, value: String(distort.scale), oninput: (e: Event) => { distort.scale = Number((e.target as HTMLInputElement).value); notify(); } }), h('output', null, distort.scale.toFixed(2))),
        h('div', { class: 'slider-row compact' }, h('label', { for: 'ev-shift' }, 'Shift log₁₀ LRs'), h('input', { id: 'ev-shift', type: 'range', min: -3, max: 3, step: 0.05, value: String(distort.shift), oninput: (e: Event) => { distort.shift = Number((e.target as HTMLInputElement).value); notify(); } }), h('output', null, (distort.shift >= 0 ? '+' : '') + distort.shift.toFixed(2))),
        modified ? h('p', { class: 'small warn-text' }, icon('warn', 14), ' Modified for exploration: these are not the system’s results. ', h('button', { class: 'link-btn', onclick: () => { distort.scale = 1; distort.shift = 0; notify(); } }, 'Reset')) : null),
      h('div', { class: 'fig-grid' }, figures),
      illustrative ? null : closedSetEvaluation(c, badge as 'simulation' | 'empirical'),
      h('h3', { class: 'sub-title' }, 'Validation design'), design));
}

const pct = (p: number) => {
  const v = 0.5 * (1 + erf(p / Math.SQRT2));
  return `${+(v * 100).toPrecision(2)}%`;
};
function erf(x: number) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
}
