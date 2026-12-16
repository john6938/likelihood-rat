/** Statistical view: distributions, calibration, and the relationship between similarity, typicality and LR. */
import { notify } from '../app/store';
import { normalPdf } from '../compute/calibrate';
import { poissonLogPmf } from '../compute/poisson';
import { first, has, param } from '../kb/params';
import { area, bars, DA, figure, frame, histogram, hline, label, legend, path, SA, vline } from '../ui/charts';
import { fmt, fmtLR, h, s } from '../ui/dom';
import { featureLabel } from './linguistic';
import { resultBanner, staleWrap, type ViewCtx } from './context';
import { densitiesAt, log10LRAt, range } from './model';

let probe: number | null = null, probeKey = '';
// Illustrative two-curve parameters (Illustrative mode).
const ill = { mSA: 0.7, sSA: 0.1, mDA: 0.45, sDA: 0.12 };
// Similarity–typicality explorer state.
const tyc = { rate: 20, popRate: 20 };

export function renderStatistical(c: ViewCtx): HTMLElement {
  return h('div', { class: 'view view-stat' },
    c.cfg.data.mode === 'illustrative' ? twoCurvesIllustrative() : empirical(c),
    c.cfg.data.mode === 'illustrative' ? typicality() : caseTypicality(c));
}

function empirical(c: ViewCtx): HTMLElement {
  const banner = resultBanner(c), r = c.r;
  if (!r) return h('div', null, banner);
  const arch = first(c.cfg, 'architecture');
  const cal = r.calibration, inputs = [...cal.inSS, ...cal.inDS];
  const [lo, hi] = range(inputs);
  if (probeKey !== r.key || probe === null) { probeKey = r.key; probe = r.case ? (arch === 'score' ? r.case.score! : r.case.uncalibratedLnLR!) : (lo + hi) / 2; }
  const x = Math.min(hi, Math.max(lo, probe));
  const xName = arch === 'score' ? (r.higherIsSimilar ? 'Similarity score' : 'Distance score (lower = more similar)') : arch === 'feature' ? (r.lambdaG ? 'λG (uncalibrated ln LR, LambdaG)' : `Uncalibrated ln LR (${r.dm ? 'Dirichlet-multinomial' : r.mvkd ? 'MVKD' : 'Poisson'})`) : 'Feature-subsystem ln LR (input 1 of 2)';
  const badge = c.cfg.data.mode as 'simulation' | 'empirical';

  // 1. Same- vs different-author distributions of the calibration inputs.
  const hSS = histogram(cal.inSS, lo, hi, 30), hDS = histogram(cal.inDS, lo, hi, 30);
  const grid = Array.from({ length: 160 }, (_, i) => lo + ((hi - lo) * i) / 159);
  const dens = grid.map((g) => densitiesAt(r, g));
  const yMax = Math.max(...hSS.map((b) => b.d), ...hDS.map((b) => b.d), ...dens.map((d) => Math.max(d.ss, d.ds))) * 1.1;
  const f1 = frame({ x: [lo, hi], y: [0, yMax], xLabel: xName, yLabel: 'Density', title: 'Same-author and different-author calibration pairs' });
  bars(f1, hDS, DA, 0.22); bars(f1, hSS, SA, 0.22);
  path(f1, grid.map((g, i) => [g, dens[i].ds]), { stroke: DA, 'stroke-dasharray': '6 4' });
  path(f1, grid.map((g, i) => [g, dens[i].ss]), { stroke: SA });
  const dx = densitiesAt(r, x);
  vline(f1, x, { 'stroke-width': 1.5 });
  f1.plot.append(s('circle', { cx: f1.x(x), cy: f1.y(dx.ss), r: 5, fill: SA, stroke: '#2e2e2e', 'stroke-width': 2 }), s('circle', { cx: f1.x(x), cy: f1.y(dx.ds), r: 5, fill: DA, stroke: '#2e2e2e', 'stroke-width': 2 }));
  const peakSS = grid[dens.reduce((bi, d, i) => (d.ss > dens[bi].ss ? i : bi), 0)], peakDS = grid[dens.reduce((bi, d, i) => (d.ds > dens[bi].ds ? i : bi), 0)];
  label(f1, peakSS, Math.max(...dens.map((d) => d.ss)) * 1.02, 'same author', { 'text-anchor': 'middle' });
  label(f1, peakDS, Math.max(...dens.map((d) => d.ds)) * 1.02, 'different author', { 'text-anchor': 'middle' });

  // 2. The fitted calibration function.
  const lr = grid.map((g) => log10LRAt(r, g));
  const lrRange = range(lr, 0.1);
  const f2 = frame({ x: [lo, hi], y: [Math.min(lrRange[0], -1), Math.max(lrRange[1], 1)], xLabel: xName, yLabel: 'log₁₀ LR', title: 'From input to likelihood ratio (fitted on calibration pairs)', height: 220 });
  hline(f2, 0);
  label(f2, lo + (hi - lo) * 0.02, 0.15, 'LR = 1', { class: 'direct-label faint' });
  if (arch !== 'hybrid') path(f2, grid.map((g, i) => [g, lr[i]]), { stroke: '#f0f0f0' });
  vline(f2, x, { 'stroke-width': 1.5 });
  if (r.case && arch !== 'hybrid') f2.plot.append(s('circle', { cx: f2.x(arch === 'score' ? r.case.score! : r.case.uncalibratedLnLR!), cy: f2.y(r.case.log10LR), r: 6, fill: '#ffe680', stroke: '#2e2e2e', 'stroke-width': 2 }, s('title', null, 'The case')));
  const atX = arch === 'hybrid' ? NaN : log10LRAt(r, x);

  const methodNote = cal.logistic ? (cal.logistic.b.length > 1 ? 'Fusion combines two inputs, so the LR is not a function of this axis alone; the curve is omitted.' : `Logistic regression: log₁₀ LR is a straight line in the input (a = ${fmt(cal.logistic.a, 2)}, b = ${fmt(cal.logistic.b[0], 2)}, natural-log units).`)
    : cal.kde ? 'Kernel density ratio: the LR is the ratio of the two smooth curves above, so it can wiggle and turn extreme where data are sparse.'
      : cal.gaussian ? 'Gaussian ratio: the ratio of two normal curves; with unequal spreads the line bends and can fall at extreme inputs.'
        : 'Direct: the model output is used as the LR, with no calibration.';
  return h('div', null, banner, staleWrap(c,
    figure({ title: 'Two distributions', badge, chart: f1.svg,
      legend: legend([{ label: `Same author (${cal.inSS.length} pairs)`, color: SA }, { label: `Different author (${cal.inDS.length} pairs)`, color: DA, dashed: true }]),
      caption: arch === 'hybrid' ? 'Hybrid: the first subsystem’s input is shown. Fusion also uses the score from the second subsystem.' : `At the marked value the same-author curve is ${fmt(dx.ss, 3)} high and the different-author curve ${fmt(dx.ds, 3)}: their ratio is what a density-ratio LR would be (${dx.ds > 0 ? fmt(dx.ss / dx.ds, 2) : '∞'}).`,
      table: { head: ['Class', 'Input'], rows: [...cal.inSS.map((v) => ['same author', v]), ...cal.inDS.map((v) => ['different author', v])] }, file: 'calibration-distributions' }),
    h('div', { class: 'slider-row' },
      h('label', { for: 'stat-probe' }, 'Move the marker'),
      h('input', { id: 'stat-probe', type: 'range', min: lo, max: hi, step: (hi - lo) / 300, value: String(x), oninput: (e: Event) => { probe = Number((e.target as HTMLInputElement).value); notify(); } }),
      h('output', { for: 'stat-probe' }, arch === 'hybrid' ? `input = ${fmt(x, 3)}` : `input = ${fmt(x, 3)} → log₁₀ LR = ${fmt(atX, 2)} (LR ≈ ${fmtLR(atX)})`)),
    figure({ title: 'Calibration function', badge, chart: f2.svg, caption: `${methodNote} Yellow dot: the case.`, file: 'calibration-function',
      table: arch === 'hybrid' ? undefined : { head: ['Input', 'log10 LR'], rows: grid.filter((_, i) => i % 4 === 0).map((g) => [g, log10LRAt(r, g)]) } })));
}

function twoCurvesIllustrative(): HTMLElement {
  const lo = 0, hi = 1, grid = Array.from({ length: 200 }, (_, i) => lo + (hi - lo) * (i / 199));
  if (probe === null || probe < 0 || probe > 1 || probeKey !== 'ill') { probe = 0.6; probeKey = 'ill'; }
  const x = probe;
  const fs = (v: number) => normalPdf(v, ill.mSA, ill.sSA), fd = (v: number) => normalPdf(v, ill.mDA, ill.sDA);
  const yMax = Math.max(...grid.map((g) => Math.max(fs(g), fd(g)))) * 1.15;
  const f = frame({ x: [lo, hi], y: [0, yMax], xLabel: 'Similarity score', yLabel: 'Density', title: 'Illustrative score distributions' });
  area(f, grid.map((g) => [g, fd(g)]), DA, 0.14); area(f, grid.map((g) => [g, fs(g)]), SA, 0.14);
  path(f, grid.map((g) => [g, fd(g)]), { stroke: DA, 'stroke-dasharray': '6 4' });
  path(f, grid.map((g) => [g, fs(g)]), { stroke: SA });
  vline(f, x);
  f.plot.append(s('circle', { cx: f.x(x), cy: f.y(fs(x)), r: 5, fill: SA, stroke: '#2e2e2e', 'stroke-width': 2 }), s('circle', { cx: f.x(x), cy: f.y(fd(x)), r: 5, fill: DA, stroke: '#2e2e2e', 'stroke-width': 2 }));
  label(f, ill.mSA, fs(ill.mSA) * 1.03, 'same author', { 'text-anchor': 'middle' });
  label(f, ill.mDA, fd(ill.mDA) * 1.03, 'different author', { 'text-anchor': 'middle' });
  const ratio = fs(x) / fd(x);
  const slider = (id: keyof typeof ill, lab: string, min: number, max: number) => h('div', { class: 'slider-row compact' },
    h('label', { for: `ill-${id}` }, lab), h('input', { id: `ill-${id}`, type: 'range', min, max, step: 0.01, value: String(ill[id]), oninput: (e: Event) => { ill[id] = Number((e.target as HTMLInputElement).value); notify(); } }), h('output', null, ill[id].toFixed(2)));
  return h('div', null,
    figure({ title: 'The LR is a ratio of two heights', badge: 'illustrative', chart: f.svg,
      legend: legend([{ label: 'Same author', color: SA }, { label: 'Different author', color: DA, dashed: true }]),
      caption: `At score ${x.toFixed(2)} the same-author curve is ${fs(x).toFixed(2)} high and the different-author curve ${fd(x).toFixed(2)}: LR = ${fs(x).toFixed(2)} / ${fd(x).toFixed(2)} ≈ ${ratio >= 1 ? ratio.toFixed(1) : '1/' + (1 / ratio).toFixed(1)}. The curves are invented; in a real system they are learned from calibration pairs.` }),
    h('div', { class: 'slider-row' }, h('label', { for: 'ill-probe' }, 'Score of the case'), h('input', { id: 'ill-probe', type: 'range', min: 0, max: 1, step: 0.005, value: String(x), oninput: (e: Event) => { probe = Number((e.target as HTMLInputElement).value); notify(); } }), h('output', null, `LR ≈ ${fmtLR(Math.log10(ratio))}`)),
    h('details', { class: 'more' }, h('summary', null, 'Change the curves'),
      slider('mSA', 'Same-author mean', 0, 1), slider('sSA', 'Same-author spread', 0.03, 0.3),
      slider('mDA', 'Different-author mean', 0, 1), slider('sDA', 'Different-author spread', 0.03, 0.3),
      h('p', { class: 'small muted' }, 'Pull the curves apart and LRs grow (better discrimination). Make them overlap and every LR moves towards 1.')));
}

/**
 * Similarity vs typicality with one feature and a Poisson model: both texts show
 * the feature at the same rate (perfect similarity); the LR depends on how common
 * that rate is in the population. Theoretical calculation, labelled illustrative.
 */
function typicality(): HTMLElement {
  const n = 500, c = 100;
  const lnLR = (rate: number, pop: number) => {
    const q = Math.round((rate * n) / 1000), mu = Math.max(pop, 0.1) / 1000, lam = (q + c * mu) / (n + c);
    const v = (poissonLogPmf(q, n * lam) - poissonLogPmf(q, n * mu)) / Math.LN10;
    return Math.abs(v) < 1e-9 ? 0 : v; // exactly LR = 1 on the diagonal (avoid −0.000… from rounding)
  };
  const rates = Array.from({ length: 15 }, (_, i) => 2 + i * 4), pops = Array.from({ length: 15 }, (_, i) => 2 + i * 4);
  const cell = 22, L = 64, T = 10, W = L + rates.length * cell + 8, H = T + pops.length * cell + 44;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart heat', role: 'img', 'aria-label': 'log10 LR by observed rate and population rate', width: '100%' });
  // A perfect match never favours a different author under this model (LR ≥ 1), so one hue: grey (LR = 1) to blue.
  const col = (v: number) => (v < 0.05 ? 'rgba(120,120,120,.3)' : `rgba(61,143,224,${0.18 + 0.82 * Math.min(1, v / 2)})`);
  pops.forEach((p, i) => rates.forEach((rt, j) => {
    const v = lnLR(rt, p);
    const sel = rt === tyc.rate && p === tyc.popRate;
    svg.append(s('rect', { x: L + j * cell, y: T + (pops.length - 1 - i) * cell, width: cell - 2, height: cell - 2, rx: 3, fill: col(v), stroke: sel ? '#ffe680' : 'none', 'stroke-width': 2, tabindex: sel ? 0 : null },
      s('title', null, `both texts ${rt}/1,000; population ${p}/1,000 → log₁₀ LR ${v.toFixed(2)}`)));
  }));
  svg.append(
    ...rates.filter((_, j) => j % 3 === 0).map((rt) => s('text', { x: L + rates.indexOf(rt) * cell + cell / 2, y: T + pops.length * cell + 14, 'text-anchor': 'middle' }, String(rt))),
    ...pops.filter((_, i) => i % 3 === 0).map((p) => s('text', { x: L - 6, y: T + (pops.length - 1 - pops.indexOf(p)) * cell + cell / 2 + 4, 'text-anchor': 'end' }, String(p))),
    s('text', { x: L + (rates.length * cell) / 2, y: H - 8, 'text-anchor': 'middle', class: 'axis-title' }, 'Rate in both texts (per 1,000 words) — similarity held perfect'),
    s('text', { x: 12, y: T + (pops.length * cell) / 2, 'text-anchor': 'middle', class: 'axis-title', transform: `rotate(-90 12 ${T + (pops.length * cell) / 2})` }, 'Population rate'));
  const v = lnLR(tyc.rate, tyc.popRate);
  const slider = (k: keyof typeof tyc, lab: string) => h('div', { class: 'slider-row compact' }, h('label', { for: `ty-${k}` }, lab),
    h('input', { id: `ty-${k}`, type: 'range', min: 2, max: 58, step: 4, value: String(tyc[k]), oninput: (e: Event) => { tyc[k] = Number((e.target as HTMLInputElement).value); notify(); } }), h('output', null, `${tyc[k]} per 1,000`));
  return h('div', { class: 'typicality' },
    figure({ title: 'Similarity is not enough: typicality matters', badge: 'illustrative', chart: svg,
      legend: h('div', { class: 'legend' }, h('span', { class: 'legend-item' }, h('i', { class: 'sw', style: 'background:rgba(120,120,120,.3)' }), 'LR ≈ 1: the match says nothing'), h('span', { class: 'legend-item' }, h('i', { class: 'sw', style: 'background:rgba(61,143,224,.55)' }), 'supports same author'), h('span', { class: 'legend-item' }, h('i', { class: 'sw', style: 'background:rgba(61,143,224,1)' }), 'strongly (log₁₀ LR ≥ 2)')),
      caption: 'Every cell is a perfect match: the questioned and known texts use one feature at the same rate. The match is strong evidence only when that rate is unusual in the population (far from the diagonal); on the diagonal the rate is typical and LR = 1. No cell supports a different author: with identical rates, the observed count is always at least as probable under the author’s rate as under the population rate. Evidence for a different author comes from features whose rates differ between the texts. Theoretical calculation (Poisson model, 500 words, one feature): it does not use your texts.' }),
    slider('rate', 'Rate in both texts'), slider('popRate', 'Population rate'),
    h('p', { class: 'result-line' }, `Same rate in both texts (${tyc.rate}/1,000), population ${tyc.popRate}/1,000: log₁₀ LR = ${v.toFixed(2)}, LR ≈ ${fmtLR(v)}. ${Math.abs(v) < 0.3 ? 'The match is typical, so it says little.' : 'The match is unusual, so it supports the same-author proposition.'}`));
}

/**
 * Similarity and typicality in the case texts: each vocabulary feature is a point at its rate in the
 * questioned text (x) and the known text (y); colour shows whether a Poisson model of that feature
 * favours the same author (blue) or a different author (orange), given its population rate.
 */
function caseTypicality(c: ViewCtx): HTMLElement | null {
  const r = c.r, cs = r?.case;
  if (!r || !cs) return null;
  const mu = r.population.mu ?? r.population.mean;
  const shrink = has(c.cfg, 'modelling', 'poisson') ? param<number>(c.cfg, 'modelling', 'poisson.c') : 100;
  const per = (x: number, n: number) => (n > 0 ? (1000 * x) / n : 0);
  const feats = r.vocab.keys.map((key, j) => {
    const m = Math.max(mu[j], 1e-7), lam = (cs.kCounts[j] + shrink * m) / (cs.kUnits[j] + shrink);
    const term = (cs.qCounts[j] * Math.log(lam / m) - cs.qUnits[j] * (lam - m)) / Math.LN10;
    return { key, q: per(cs.qCounts[j], cs.qUnits[j]), k: per(cs.kCounts[j], cs.kUnits[j]), pop: 1000 * mu[j], term };
  }).filter((f) => f.q > 0 || f.k > 0);
  const shown = [...feats].sort((a, b) => Math.abs(b.term) - Math.abs(a.term)).slice(0, 80);
  if (!shown.length) return null;
  const max = Math.max(...shown.flatMap((f) => [f.q, f.k]), 1);
  const sq = (v: number) => Math.sqrt(v / max); // square-root axes spread out the many rare features
  const S = 300, L = 46, T = 10, W = L + S + 16, H = T + S + 40;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart case-typ', role: 'img', 'aria-label': 'Feature rates in the questioned and known texts, coloured by which proposition they support' });
  const ticks = [0, 1, 5, 20, 50, 100, 200].filter((t) => t <= max);
  for (const t of ticks) {
    const p = sq(t) * S;
    svg.append(s('line', { x1: L + p, x2: L + p, y1: T, y2: T + S, stroke: '#444' }), s('line', { x1: L, x2: L + S, y1: T + S - p, y2: T + S - p, stroke: '#444' }),
      s('text', { x: L + p, y: T + S + 14, 'text-anchor': 'middle' }, String(t)), s('text', { x: L - 6, y: T + S - p + 4, 'text-anchor': 'end' }, String(t)));
  }
  svg.append(s('line', { x1: L, y1: T + S, x2: L + S, y2: T, stroke: '#9a9a9a', 'stroke-dasharray': '3 3' }));
  const big = Math.max(...shown.map((f) => Math.abs(f.term)), 1e-9);
  // Many features share the same whole-number counts: a small fixed offset (from the feature's index) keeps their dots visible.
  const jitter = (i: number, axis: number) => (((i * 7919 + axis * 104729) % 13) - 6) * 0.7;
  for (const [i, f] of [...shown].reverse().entries()) {
    const fl = featureLabel(f.key);
    const tip = `${fl.shown} (${fl.type}): questioned ${fmt(f.q, 1)}, known ${fmt(f.k, 1)}, population ${fmt(f.pop, 1)} per 1,000 → log₁₀ LR contribution ${f.term >= 0 ? '+' : ''}${fmt(f.term, 2)} (${f.term >= 0 ? 'supports same author' : 'supports different author'})`;
    svg.append(s('circle', { cx: L + sq(f.q) * S + jitter(i, 0), cy: T + S - sq(f.k) * S + jitter(i, 1), r: 3 + 6 * Math.sqrt(Math.abs(f.term) / big), fill: f.term >= 0 ? SA : DA, 'fill-opacity': 0.8, stroke: '#2e2e2e', 'stroke-width': 1.5, 'data-tip': tip }));
  }
  svg.append(s('text', { x: L + S / 2, y: H - 6, 'text-anchor': 'middle', class: 'axis-title' }, 'Rate in the questioned text (per 1,000)'),
    s('text', { x: 12, y: T + S / 2, 'text-anchor': 'middle', class: 'axis-title', transform: `rotate(-90 12 ${T + S / 2})` }, 'Rate in the known text'));
  const pos = feats.filter((f) => f.term > 0).reduce((a, f) => a + f.term, 0), neg = feats.filter((f) => f.term < 0).reduce((a, f) => a + f.term, 0);
  const top = (sign: 1 | -1) => [...feats].filter((f) => sign * f.term > 0).sort((a, b) => sign * (b.term - a.term)).slice(0, 3).map((f) => featureLabel(f.key).shown).join(', ');
  const featureBased = has(c.cfg, 'architecture', 'feature') || has(c.cfg, 'architecture', 'hybrid');
  return h('div', { class: 'typicality' },
    figure({ title: 'Similarity and typicality in your texts', badge: c.cfg.data.mode as 'simulation' | 'empirical', chart: svg,
      legend: legend([{ label: 'supports same author', color: SA }, { label: 'supports different author', color: DA }]),
      caption: `Each dot is a feature (the ${shown.length} that weigh most; dots are nudged slightly so that features with the same counts do not hide each other). Dots near the dashed diagonal are used at similar rates in both texts; larger dots weigh more. A similar rate supports the same author most when it is unusual in the population; rates that differ support a different author. Contributions from a Poisson model of each feature (pseudo-units c = ${shrink})${featureBased ? '.' : ': the configured system is score-based, so its LR is not built from these, but they show which features make the texts alike or different.'}`,
      table: { head: ['Feature', 'Questioned /1,000', 'Known /1,000', 'Population /1,000', 'log10 LR contribution'], rows: shown.map((f) => [featureLabel(f.key).shown, f.q, f.k, f.pop, f.term]) },
      file: 'case-typicality' }),
    h('p', { class: 'result-line' }, `In total, features supporting the same author add ${fmt(pos, 2)} to log₁₀ LR (most: ${top(1) || 'none'}); features supporting a different author subtract ${fmt(-neg, 2)} (most: ${top(-1) || 'none'}).${featureBased && has(c.cfg, 'modelling', 'poisson') ? ` Net ${fmt(pos + neg, 2)}: the uncalibrated Poisson log₁₀ LR, before calibration.` : ''}`));
}
