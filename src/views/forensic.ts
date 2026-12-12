/** Forensic view: what the LR means for the case, what it does not mean, and how far it can be trusted. */
import { notify, select, setView } from '../app/store';
import { DECISION_BY_ID, DECISIONS } from '../kb/decisions';
import { ENFSI_BANDS, HD_TIP, HP_TIP, VERBAL_CRITICISM, verbal } from '../kb/concepts';
import { first, has, param } from '../kb/params';
import { citeList, prose } from '../ui/cite';
import { modeBadge } from '../ui/charts';
import { fmt, fmtInt, fmtLR, h, icon, s } from '../ui/dom';
import { closedSetCaseCard } from './closedset';
import { caseLine, resultBanner, staleWrap, type ViewCtx } from './context';

let priorN = 1000;

export function renderForensic(c: ViewCtx): HTMLElement {
  const illustrative = c.cfg.data.mode === 'illustrative';
  const cs = c.r?.case;
  const l10 = illustrative ? Math.log10(30) : cs?.log10LR;
  const hp = param<string>(c.cfg, 'propositions', 'hp'), hd = param<string>(c.cfg, 'propositions', 'hd');
  const pop = first(c.cfg, 'population');
  const badge = illustrative ? 'illustrative' : (c.cfg.data.mode as 'simulation' | 'empirical');
  const showVerbal = has(c.cfg, 'reporting', 'verbal'), showNumeric = has(c.cfg, 'reporting', 'numeric') || !c.cfg.decisions.reporting.selected.length;

  const props = h('section', { class: 'card' },
    h('h3', null, 'Competing propositions'),
    h('p', null, h('strong', { 'data-tip': HP_TIP, tabindex: '0' }, 'Hp'), h('span', { class: 'muted' }, ' (same-author proposition): '), hp),
    h('p', null, h('strong', { 'data-tip': HD_TIP, tabindex: '0' }, 'Hd'), h('span', { class: 'muted' }, ' (different-author proposition): '), hd),
    h('p', { class: 'small muted' }, 'Relevant population: ', pop ? DECISION_BY_ID.population.options.find((o) => o.id === pop)!.name.toLowerCase() : 'not defined', ' — ', param<string>(c.cfg, 'population', 'description'),
      ' ', h('button', { class: 'link-btn', onclick: () => { select({ kind: 'decision', id: 'propositions' }); setView('decision'); } }, 'Edit')));

  if (l10 === undefined) return h('div', { class: 'view view-forensic' }, resultBanner(c), props);

  // Where the LR falls among validation LRs: how often LRs at least this strong were misleading.
  let reliability: HTMLElement | null = null;
  if (!illustrative && c.r) {
    const t = c.r.test;
    const mis = l10 >= 0 ? t.dsLog10.filter((v) => v >= l10).length / t.dsLog10.length : t.ssLog10.filter((v) => v <= l10).length / t.ssLog10.length;
    reliability = h('section', { class: 'card' },
      h('h3', null, 'How far can this system be trusted?'),
      h('ul', null,
        h('li', null, `Validation Cllr ${fmt(c.r.summary.cllr, 3)}${c.r.bootstrap ? ` (95% interval ${fmt(c.r.bootstrap.cllr[0], 2)}–${fmt(c.r.bootstrap.cllr[1], 2)})` : ''}: ${c.r.summary.cllr < 0.5 ? 'informative' : c.r.summary.cllr < 1 ? 'weakly informative' : 'not informative — worse than reporting LR = 1'}.`),
        h('li', null, `In validation, ${fmt(100 * mis, 1)}% of ${l10 >= 0 ? 'different-author' : 'same-author'} pairs produced an LR at least as strong as this one in the same direction (misleading evidence of this strength).`),
        c.r.test.leakage ? h('li', { class: 'warn-text' }, 'Validation used the calibration pairs (leakage): these figures are optimistic.') : null,
        h('li', null, `Validation authors: ${c.r.split.test.length}. Conditions: ${c.r.datasetName}. If the case texts differ in register, length or period, these figures may not apply.`)));
  }

  const v = verbal(l10);
  const scale = lrScale(l10);
  const assumptions = [...new Set(DECISIONS.flatMap((d) => c.cfg.decisions[d.id].selected.flatMap((o) => d.options.find((x) => x.id === o)?.assumptions ?? [])))];
  const limits = c.assessment.findings.filter((f) => f.severity !== 'hard' && f.rule !== 'compatibility-not-validity');

  return h('div', { class: 'view view-forensic' },
    illustrative ? null : resultBanner(c),
    staleWrap(illustrative ? { ...c, current: true } : c,
      h('div', { class: 'view-toolbar' }, h('p', { class: 'muted small' }, illustrative ? 'An invented LR of 30 shows how a result is read.' : null), illustrative ? null : caseLine(c), modeBadge(badge)),
      props,
      h('section', { class: 'card lr-card' },
        h('h3', null, 'Strength of evidence'),
        showNumeric ? h('div', { class: 'lr-big' }, h('span', { class: 'lr-num' }, `LR ≈ ${fmtLR(l10)}`), h('span', { class: 'lr-log' }, `log₁₀ LR = ${fmt(l10, 2)}`)) : null,
        h('p', { class: 'lr-sentence' }, l10 >= 0
          ? `The evidence is about ${fmtLR(l10)} times more probable if Hp is true than if Hd is true.`
          : `The evidence is about ${fmtLR(-l10)} times more probable if Hd is true than if Hp is true.`),
        scale,
        showVerbal ? h('p', { class: 'verbal' }, h('span', { class: 'tag' }, 'ENFSI verbal scale'), ' ', v.sentence) : null,
        !illustrative && cs?.truth ? h('p', { class: 'small muted' }, `Teaching note: this pair was drawn from the test authors, so the truth is known (${cs.truth} author). In casework it is not.`) : null),
      illustrative ? null : closedSetCaseCard(c),
      h('section', { class: 'card warn-card' },
        h('h3', null, icon('warn', 16), ' What this does not say'),
        h('ul', null,
          h('li', null, 'It is not the probability that the suspect wrote the text. That would need prior odds, which belong to the trier of fact, not the analyst.'),
          h('li', null, `“The evidence is ${l10 >= 0 ? fmtLR(l10) + ' times more probable if Hp' : fmtLR(-l10) + ' times more probable if Hd'}” must not be turned into “Hp is ${fmtLR(Math.abs(l10))} times more probable” — the prosecutor’s fallacy (Thompson & Schumann 1987).`),
          h('li', null, 'It is conditional on the propositions, the relevant population, the data and the model assumptions listed here. Change any of them and the LR changes.'),
          h('li', null, 'It says nothing about guilt, intent or any other issue beyond authorship of this text.'))),
      showVerbal ? criticism() : h('details', { class: 'card' }, h('summary', null, 'About verbal scales'), criticismBody()),
      has(c.cfg, 'reporting', 'posterior') || illustrative ? posterior(l10) : null,
      reliability,
      h('section', { class: 'card' },
        h('h3', null, 'Assumptions and limitations'),
        assumptions.length ? h('ul', null, assumptions.map((a) => h('li', null, a))) : null,
        limits.length ? h('ul', null, limits.map((f) => h('li', null, h('strong', null, f.title + '. '), prose(f.message)))) : h('p', { class: 'small muted' }, 'No further limitations flagged.'),
        c.cfg.data.mode === 'simulation' ? h('p', { class: 'warn-text' }, 'Simulated data: this LR concerns synthetic authors and says nothing about real texts.') : null)));
}

function criticismBody() {
  return [
    h('p', { class: 'small muted' }, VERBAL_CRITICISM.status),
    h('ul', null, VERBAL_CRITICISM.points.map((p) => h('li', null, prose(p)))),
    h('p', { class: 'small' }, prose(VERBAL_CRITICISM.counterpoint)),
    h('p', { class: 'small muted' }, 'Sources: ', citeList([...VERBAL_CRITICISM.refs, ...VERBAL_CRITICISM.counterRefs]), '.'),
  ];
}
const criticism = () => h('section', { class: 'card' }, h('h3', null, 'The case against verbal scales'), criticismBody());

/** A horizontal log10 LR axis with the ENFSI bands, mirrored for Hd, and the case marked. */
function lrScale(l10: number): SVGSVGElement {
  const W = 640, H = 92, L = 20, R = 20, lo = -7, hi = 7, x = (v: number) => L + ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (W - L - R);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart lr-scale', role: 'img', 'aria-label': `LR scale; this case at log10 LR ${l10.toFixed(2)}`, width: '100%' });
  ENFSI_BANDS.forEach((b, i) => {
    const t = i / (ENFSI_BANDS.length - 1);
    for (const sign of [1, -1]) {
      const a = x(sign * b.from), e = x(sign * Math.min(b.to, hi));
      svg.append(s('rect', { x: Math.min(a, e), y: 26, width: Math.abs(e - a), height: 20, fill: sign > 0 ? `rgba(61,143,224,${0.1 + 0.6 * t})` : `rgba(217,138,38,${0.1 + 0.6 * t})` }, s('title', null, `${b.words} for ${sign > 0 ? 'Hp' : 'Hd'}`)));
    }
  });
  for (let v = -6; v <= 6; v += 2) svg.append(s('text', { x: x(v), y: 62, 'text-anchor': 'middle' }, v === 0 ? '1' : v > 0 ? `10${'⁰¹²³⁴⁵⁶'[v]}` : `1/10${'⁰¹²³⁴⁵⁶'[-v]}`));
  svg.append(s('text', { x: L, y: 16 }, '← supports Hd (different author)'), s('text', { x: W - R, y: 16, 'text-anchor': 'end' }, 'supports Hp (same author) →'),
    s('line', { x1: x(0), x2: x(0), y1: 22, y2: 50, stroke: '#f0f0f0', 'stroke-width': 1 }),
    s('path', { d: `M${x(l10)},50 l-7,12 h14z`, fill: '#ffe680' }), s('text', { x: x(l10), y: 84, 'text-anchor': 'middle', class: 'direct-label' }, 'this case'));
  return svg;
}

/** Natural-frequency demonstration of prior × LR (the analyst never chooses the prior). */
function posterior(l10: number): HTMLElement {
  const LR = 10 ** l10, others = priorN - 1;
  const post = LR / (LR + others);
  return h('section', { class: 'card' },
    h('h3', null, 'Why the LR is not the answer: prior odds'),
    h('p', { class: 'small' }, 'Suppose, before this evidence, the author were equally likely to be any one of N people, one of them the suspect. The trier of fact — not the analyst — decides what N should be.'),
    h('div', { class: 'slider-row' }, h('label', { for: 'prior-n' }, 'Possible authors N'),
      h('input', { id: 'prior-n', type: 'range', min: 0.3, max: 6, step: 0.01, value: String(Math.log10(priorN)), oninput: (e: Event) => { priorN = Math.max(2, Math.round(10 ** Number((e.target as HTMLInputElement).value))); notify(); } }),
      h('output', null, fmtInt(priorN))),
    h('p', { class: 'result-line' }, `Prior odds 1 : ${fmtInt(others)} × LR ${fmtLR(l10)} = posterior odds ${LR >= others ? `${fmt(LR / others, 1)} : 1` : `1 : ${fmt(others / LR, 1)}`}.`),
    h('div', { class: 'freq-bar', 'aria-hidden': 'true' }, h('span', { style: `width:${(100 * post).toFixed(2)}%` })),
    h('p', { class: 'small' }, `Same LR, different starting points: with N = 10 the posterior would be ${fmt(100 * LR / (LR + 9), 1)}%; with N = 1,000,000 it would be ${fmt(100 * LR / (LR + 999999), 3)}%.`),
    h('p', { class: 'small muted' }, 'Illustration only. Likelihood-rat never reports a probability of authorship.'));
}
