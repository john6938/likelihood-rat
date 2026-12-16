/** Linguistic view: the case texts, their features, and how features become numbers. */
import { notify, select, state } from '../app/store';
import { extractFeatures, keyType, keyValue, occurrences } from '../compute/text';
import { first } from '../kb/params';
import { bars, DA, figure, frame, histogram, legend, modeBadge, SA, vline } from '../ui/charts';
import { h, icon } from '../ui/dom';
import { caseLine, resultBanner, staleWrap, type ViewCtx } from './context';

let sortBy: 'frequency' | 'contribution' = 'frequency';
let showProcessed = true;

const TYPE_LABEL: Record<string, string> = { fw: 'function word', p: 'punctuation', sim: 'synthetic feature' };
export const featureLabel = (k: string) => {
  const t = keyType(k), v = keyValue(k);
  const shown = t.startsWith('c') ? `“${v.replace(/ /g, '␣')}”` : `“${v}”`;
  return { shown, type: TYPE_LABEL[t] ?? (t.startsWith('pos') ? `part-of-speech ${t.slice(3)}-gram` : t.startsWith('c') ? `character ${t.slice(1)}-gram` : `word ${t.slice(1)}-gram`) };
};

function highlighted(text: string, ranges: [number, number][]): HTMLElement {
  const box = h('div', { class: 'text-box', tabindex: '0' });
  if (!ranges.length) { box.textContent = text; return box; }
  const merged = ranges.sort((a, b) => a[0] - b[0]).reduce<[number, number][]>((acc, r) => {
    const last = acc[acc.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]); else acc.push([...r]);
    return acc;
  }, []);
  let pos = 0;
  for (const [a, b] of merged) {
    if (a > pos) box.append(text.slice(pos, a));
    box.append(h('mark', null, text.slice(a, b)));
    pos = b;
  }
  box.append(text.slice(pos));
  return box;
}

/** A small made-up example for Illustrative mode. */
const ILLUSTRATIVE = {
  q: 'Please send me the figures by Friday. I will check them over the weekend and get back to you.',
  k: 'Can you send the numbers to me by Monday? I will look at them tonight and get back to you.',
};

function illustrative(c: ViewCtx): HTMLElement {
  const fwKey = 'fw:the';
  const sel = state.selection?.kind === 'feature' ? state.selection.key : 'fw:to';
  const spec = { fw: true, punct: true, lowercase: true };
  const fq = extractFeatures(ILLUSTRATIVE.q, spec), fk = extractFeatures(ILLUSTRATIVE.k, spec);
  const keys = [...new Set([...fq.counts.keys(), ...fk.counts.keys()])].sort((a, b) => ((fq.counts.get(b) ?? 0) + (fk.counts.get(b) ?? 0)) - ((fq.counts.get(a) ?? 0) + (fk.counts.get(a) ?? 0)));
  void fwKey; void c;
  return h('div', { class: 'view view-linguistic' },
    h('div', { class: 'view-toolbar' }, h('p', { class: 'muted small' }, 'Two invented sentences show how features are found and counted. Click a feature to see where it occurs.'), modeBadge('illustrative')),
    h('div', { class: 'texts' },
      h('div', null, h('div', { class: 'label-caps' }, 'Questioned (illustrative)'), highlighted(ILLUSTRATIVE.q, occurrences(ILLUSTRATIVE.q, sel))),
      h('div', null, h('div', { class: 'label-caps' }, 'Known (illustrative)'), highlighted(ILLUSTRATIVE.k, occurrences(ILLUSTRATIVE.k, sel)))),
    h('table', { class: 'data-table feat-table' },
      h('thead', null, h('tr', null, h('th', null, 'Feature'), h('th', null, 'Type'), h('th', null, 'Questioned'), h('th', null, 'Known'))),
      h('tbody', null, keys.map((k) => h('tr', { class: k === sel ? 'sel' : '', tabindex: '0', onclick: () => select({ kind: 'feature', key: k }), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') select({ kind: 'feature', key: k }); } },
        h('td', null, featureLabel(k).shown), h('td', null, featureLabel(k).type), h('td', null, fq.counts.get(k) ?? 0), h('td', null, fk.counts.get(k) ?? 0))))),
    h('p', { class: 'small muted' }, `Running words: questioned ${fq.totals.fw}, known ${fk.totals.fw}. A relative frequency divides a count by these totals.`));
}

export function renderLinguistic(c: ViewCtx): HTMLElement {
  if (c.cfg.data.mode === 'illustrative') return illustrative(c);
  const banner = resultBanner(c);
  const r = c.r, cs = r?.case;
  if (!r || !cs) return h('div', { class: 'view view-linguistic' }, banner, r && !cs ? h('p', null, 'The case was not evaluated. ', r.warnings.join(' ')) : null);
  const keys = r.vocab.keys;
  const arch = first(c.cfg, 'architecture');
  const terms = cs.featureTerms;
  const order = keys.map((_, j) => j).sort((a, b) => sortBy === 'contribution' && terms
    ? Math.abs(terms[b]) - Math.abs(terms[a])
    : (cs.qCounts[b] + cs.kCounts[b]) - (cs.qCounts[a] + cs.kCounts[a]));
  const selKey = state.selection?.kind === 'feature' && keys.includes(state.selection.key) ? state.selection.key : keys[order[0]];
  const j = keys.indexOf(selKey);
  const per = (n: number, d: number) => (d > 0 ? (1000 * n) / d : 0);
  const maxRel = Math.max(1e-9, ...order.slice(0, 25).map((i) => Math.max(per(cs.qCounts[i], cs.qUnits[i]), per(cs.kCounts[i], cs.kUnits[i]), 1000 * r.population.mean[i])));
  const simulation = c.cfg.data.mode === 'simulation';
  const qText = showProcessed ? cs.qText : cs.qRaw, kText = showProcessed ? cs.kText : cs.kRaw;

  // Population distribution of the selected feature across training documents.
  const pop = r.population.perDoc.map((row) => row[j] * 1000);
  const qv = per(cs.qCounts[j], cs.qUnits[j]), kv = per(cs.kCounts[j], cs.kUnits[j]);
  const hi = Math.max(...pop, qv, kv) * 1.05 || 1;
  const hist = histogram(pop, 0, hi, 24);
  const f = frame({ x: [0, hi], y: [0, Math.max(...hist.map((b) => b.d)) * 1.15 || 1], xLabel: `Rate per 1,000 ${keyType(selKey) === 'fw' ? 'words' : 'units'}`, yLabel: 'Density', title: `Population distribution of ${featureLabel(selKey).shown}`, height: 200 });
  bars(f, hist, '#9a9a9a', 0.45);
  vline(f, qv, { stroke: SA, 'stroke-width': 2.5 });
  vline(f, kv, { stroke: DA, 'stroke-width': 2.5, 'stroke-dasharray': '5 3' });
  const typical = r.population.sd[j] > 0 ? (qv / 1000 - r.population.mean[j]) / r.population.sd[j] : 0;

  const fName = r.dm ? 'Dirichlet-multinomial' : r.mvkd ? 'MVKD' : 'Poisson';
  const contribNote = r.mvkd ? `MVKD compares the ${r.mvkd.features.length} most frequent features jointly, with their correlations (${r.mvkd.features.map((k) => featureLabel(k).shown).join(', ')}), so a single feature’s contribution cannot be isolated.`
    : r.dm && arch === 'feature' ? `Contributions to the uncalibrated Dirichlet-multinomial log LR. A further ${cs.featureTermsRest !== undefined ? (cs.featureTermsRest >= 0 ? '+' : '') + cs.featureTermsRest.toFixed(2) : '—'} comes from the “other” bins and text length. The features of a type are modelled together, so these terms are not independent effects.`
    : r.lambdaG ? (arch === 'hybrid' ? 'LambdaG reads the texts directly, so these features feed only the score-based subsystem. See the token-by-token λG above.' : 'LambdaG reads the texts directly: these features are shown for exploration and do not change its LR. See the token-by-token λG above.')
    : arch === 'feature' ? 'Contributions to the uncalibrated Poisson log LR. They add up exactly — but only because the model assumes independent features, which is not true of real texts.'
    : arch === 'hybrid' ? `Contributions are shown for the ${fName} subsystem only. After fusion, the contribution of an individual feature cannot be isolated.`
      : 'This score-based system compares whole vectors: the contribution of a single feature to the LR cannot be isolated, because the LR depends on the calibration data, not on the features directly.';

  return h('div', { class: 'view view-linguistic' }, banner,
    staleWrap(c,
      h('div', { class: 'view-toolbar' },
        caseLine(c),
        modeBadge(c.cfg.data.mode),
        !simulation && cs.qRaw !== cs.qText ? h('label', { class: 'toggle', 'data-tip': 'Confound control changes the text before features are counted (e.g. topic masking).' },
          h('input', { type: 'checkbox', checked: showProcessed, onchange: () => { showProcessed = !showProcessed; notify(); } }), ' As the system sees it') : null),
      simulation ? h('p', { class: 'banner' }, icon('info'), 'Simulation mode: documents are synthetic counts, so there is no text to show. The table below lists the synthetic features.') :
        h('div', { class: 'texts' },
          h('div', null, h('div', { class: 'label-caps' }, h('i', { class: 'key-line sa' }), 'Questioned text'), highlighted(qText ?? '', occurrences(qText ?? '', selKey, true, showProcessed || cs.qRaw === cs.qText ? cs.qTags : undefined))),
          h('div', null, h('div', { class: 'label-caps' }, h('i', { class: 'key-line da' }), cs.k?.docs ? `Known texts (${cs.k.docs.length} documents, pooled)` : 'Known text'), highlighted(kText ?? '', occurrences(kText ?? '', selKey, true, showProcessed || cs.kRaw === cs.kText ? cs.kTags : undefined)))),
      r.lambdaG && cs.lambdaG ? lambdaGPanel(c) : null,
      h('div', { class: 'ling-grid' },
        h('div', null,
          h('div', { class: 'row-head' }, h('h3', { class: 'sub-title' }, `Features (${keys.length} in the vocabulary)`),
            terms ? h('div', { class: 'segmented small' }, ['frequency', 'contribution'].map((k) => h('button', { class: sortBy === k ? 'on' : '', 'aria-pressed': String(sortBy === k), onclick: () => { sortBy = k as typeof sortBy; notify(); } }, k === 'frequency' ? 'By frequency' : 'By contribution'))) : null),
          h('table', { class: 'data-table feat-table' },
            h('thead', null, h('tr', null, h('th', null, 'Feature'), h('th', { 'data-tip': 'Rate per 1,000 units in each text, and the training-population mean' }, 'Rate per 1,000: Q · K · population'), terms ? h('th', { 'data-tip': `Term of the uncalibrated ${fName} ln LR` }, 'ln LR term') : null)),
            h('tbody', null, order.slice(0, 25).map((i) => {
              const k = keys[i], q = per(cs.qCounts[i], cs.qUnits[i]), kk = per(cs.kCounts[i], cs.kUnits[i]), m = 1000 * r.population.mean[i];
              return h('tr', { class: k === selKey ? 'sel' : '', tabindex: '0', onclick: () => select({ kind: 'feature', key: k }), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') select({ kind: 'feature', key: k }); } },
                h('td', { 'data-tip': featureLabel(k).type }, featureLabel(k).shown),
                h('td', { class: 'ratebars' },
                  h('span', { class: 'rb sa', style: `width:${(100 * q) / maxRel}%`, 'aria-label': `questioned ${q.toFixed(1)}` }),
                  h('span', { class: 'rb da', style: `width:${(100 * kk) / maxRel}%`, 'aria-label': `known ${kk.toFixed(1)}` }),
                  h('span', { class: 'rb pop', style: `width:${(100 * m) / maxRel}%`, 'aria-label': `population ${m.toFixed(1)}` }),
                  h('span', { class: 'rb-num' }, `${q.toFixed(1)} · ${kk.toFixed(1)} · ${m.toFixed(1)}`)),
                terms ? h('td', { class: terms[i] >= 0 ? 'pos' : 'neg' }, (terms[i] >= 0 ? '+' : '') + terms[i].toFixed(2)) : null);
            }))),
          legend([{ label: 'Questioned', color: SA }, { label: 'Known', color: DA, dashed: true }, { label: 'Population mean', color: '#9a9a9a' }]),
          h('p', { class: 'small muted caveat' }, icon('info', 14), ' ', contribNote)),
        h('div', null,
          figure({ title: `How typical is ${featureLabel(selKey).shown}?`, badge: c.cfg.data.mode as 'simulation' | 'empirical', chart: f.svg,
            legend: legend([{ label: 'Questioned', color: SA }, { label: 'Known', color: DA, dashed: true }, { label: 'Training documents', color: '#9a9a9a' }]),
            caption: `Grey: this feature’s rate in ${pop.length} training documents (the relevant population). The questioned text is ${Math.abs(typical).toFixed(1)} standard deviations ${typical >= 0 ? 'above' : 'below'} the population mean. A match on a rare value is stronger evidence than a match on a common one.`,
            table: { head: ['Training document', 'Rate per 1,000'], rows: pop.map((v, i) => [i + 1, v]) }, file: 'population-distribution' }),
          h('h3', { class: 'sub-title' }, 'From counts to numbers'),
          h('p', { class: 'small' }, `${featureLabel(selKey).shown}: questioned count ${cs.qCounts[j]} of ${cs.qUnits[j]} units, known ${cs.kCounts[j]} of ${cs.kUnits[j]}. Representation (${first(c.cfg, 'representation')}): questioned ${cs.qVec?.[j]?.toPrecision(3)}, known ${cs.kVec?.[j]?.toPrecision(3)}.`),
          vectorStrip(cs.qVec ?? [], cs.kVec ?? [], keys, selKey)))));
}

/** Two rows of cells: the questioned and known feature vectors (first 60 features), on a shared scale. */
function vectorStrip(q: number[], k: number[], keys: string[], selKey: string): HTMLElement {
  const n = Math.min(60, q.length), all = [...q.slice(0, n), ...k.slice(0, n)];
  const lo = Math.min(0, ...all), hi = Math.max(...all) || 1;
  const cell = (v: number, i: number) => {
    const t = (v - lo) / (hi - lo || 1);
    return h('span', { class: `vcell ${keys[i] === selKey ? 'sel' : ''}`, style: `background:rgba(61,143,224,${0.08 + 0.92 * t})`, 'data-tip': `${featureLabel(keys[i]).shown}: ${v.toPrecision(3)}`, onclick: () => select({ kind: 'feature', key: keys[i] }) });
  };
  return h('div', { class: 'vstrip', 'aria-label': 'Feature vectors of the questioned and known texts' },
    h('div', { class: 'vrow' }, h('span', { class: 'vlab' }, 'Q'), q.slice(0, n).map(cell)),
    h('div', { class: 'vrow' }, h('span', { class: 'vlab' }, 'K'), k.slice(0, n).map(cell)),
    h('p', { class: 'small muted' }, `Each cell is one feature (first ${n} of ${q.length}); darker = larger value. Similar patterns of shading = similar vectors.`));
}

/** LambdaG: the questioned text as the grammar models see it, each token shaded by its λG. */
function lambdaGPanel(c: ViewCtx): HTMLElement {
  const r = c.r!, cs = r.case!, lg = cs.lambdaG!, set = r.lambdaG!;
  const max = Math.max(1e-9, ...lg.sentences.flatMap((s) => s.terms.map(Math.abs)));
  const shade = (v: number) => {
    const a = Math.min(1, Math.abs(v) / max);
    return `background:${v >= 0 ? `rgba(61,143,224,${0.1 + 0.75 * a})` : `rgba(217,138,38,${0.1 + 0.75 * a})`}`;
  };
  const fmt = (v: number) => (v >= 0 ? '+' : '') + v.toFixed(2);
  const sentences = lg.sentences.map((s) => {
    const sum = s.terms.reduce((a, v) => a + v, 0);
    return h('div', { class: 'lg-sent' },
      h('span', { class: 'lg-sum', 'data-tip': 'λG of this sentence (sum of its tokens)' }, fmt(sum)),
      s.noise.map((w, i) => h('span', { class: 'lg-tok', style: shade(s.terms[i]), 'data-tip': `${s.words[i]}${s.words[i] === w ? '' : ` → ${w}`}: λG ${fmt(s.terms[i])}` }, w)),
      h('span', { class: 'lg-tok lg-eos', style: shade(s.terms[s.noise.length]), 'data-tip': `End of sentence: λG ${fmt(s.terms[s.noise.length])}` }, '¶'));
  });
  return h('section', { class: 'lg-panel' },
    h('h3', { class: 'sub-title' }, 'LambdaG: the questioned text as the grammar models see it'),
    h('p', { class: 'small' },
      set.noise === 'tagged' ? 'Function words and punctuation are kept; every other word is replaced by its word class (POSNoise, with the tagger). ' : 'Function words and punctuation are kept; every other word is replaced by * (tagger-free POSNoise). ',
      `Each token is shaded by its λG: blue where the known author’s grammar model (order N = ${set.n}) predicts it better than the ${set.r} reference models do on average, orange where they predict it better. Hover over a token to see the original word.`),
    h('div', { class: 'lg-text', tabindex: '0', 'aria-label': 'Questioned text in POSNoise form, shaded by λG' }, sentences),
    h('p', { class: 'result-line' }, `λG = ${fmt(lg.total)} (natural log, uncalibrated) over ${lg.sentences.length} sentences. Known material: ${lg.knownSentences} sentences; each reference model: ${lg.refSize} sentences sampled from ${set.poolSentences.toLocaleString('en-GB')} training sentences. After calibration: log₁₀ LR = ${cs.log10LR.toFixed(2)}.`),
    h('p', { class: 'small muted caveat' }, icon('info', 14), ' ', 'The token values add up to λG exactly, because the models treat sentences as independent and predict each token from the N − 1 before it.'));
}
