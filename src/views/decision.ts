/** Decision view: the current decision's question, options, parameters and compatibility feedback. */
import { explanation, prose } from '../ui/cite';
import { applySuggestion, choose, resetDecision, setDecision, setNote, setParam, setStep, showOverview, state } from '../app/store';
import { STAGE_COLOURS } from './pipeline';
import { openDrawer } from '../app/ui';
import { DECISION_BY_ID, DECISIONS, STAGES } from '../kb/decisions';
import { param } from '../kb/params';
import type { OptionDef, ParamDef } from '../kb/types';
import { applicability, type Finding } from '../rules/engine';
import { h, icon } from '../ui/dom';
import type { ViewCtx } from './context';

export const STATUS_LABEL = { executable: 'Executable', simulated: 'Simulation only', described: 'Described only' } as const;
const STATUS_TIP = {
  executable: 'Implemented, tested against independent reference values, and runs on real texts.',
  simulated: 'Runs only on synthetic data in Simulation mode.',
  described: 'Explained here but not implemented: a system that uses it can be designed but not run.',
};
export const statusChip = (st: OptionDef['status']) => h('span', { class: `impl impl-${st}`, 'data-tip': STATUS_TIP[st] }, STATUS_LABEL[st]);

export function findingEl(f: Finding): HTMLElement {
  const meta = { hard: ['cross', 'Incompatible'], soft: ['warn', 'Caution'], info: ['info', 'Guidance'] }[f.severity];
  return h('div', { class: `finding finding-${f.severity}`, role: f.severity === 'hard' ? 'alert' : null },
    h('span', { class: 'finding-icon' }, icon(meta[0], 16)),
    h('div', null,
      h('div', { class: 'finding-title' }, h('span', { class: 'finding-sev' }, meta[1]), ' ', f.title),
      h('p', null, prose(f.message)),
      f.suggestion ? h('button', { class: 'link-btn', onclick: () => applySuggestion(f.suggestion!) }, `Resolve: ${f.suggestion.label}`) : null));
}

function paramControl(c: ViewCtx, p: ParamDef): HTMLElement {
  const d = state.decision, v = param(c.cfg, d, p.id), id = `param-${d}-${p.id}`;
  let input: HTMLElement;
  if (p.type === 'boolean') input = h('input', { id, type: 'checkbox', checked: Boolean(v), onchange: (e: Event) => setParam(d, p.id, (e.target as HTMLInputElement).checked) });
  else if (p.type === 'number') input = h('input', { id, type: 'number', value: String(v), min: p.min, max: p.max, step: p.step, class: 'num',
    onchange: (e: Event) => { const x = Number((e.target as HTMLInputElement).value); if (Number.isFinite(x)) setParam(d, p.id, Math.min(p.max ?? x, Math.max(p.min ?? x, x))); } });
  else if (p.type === 'select') input = h('select', { id, onchange: (e: Event) => {
    const x = (e.target as HTMLSelectElement).value;
    setParam(d, p.id, typeof p.default === 'number' ? Number(x) : x); // numeric settings stay numbers
  } }, (p.choices ?? []).map((ch) => h('option', { value: ch.value, selected: String(v) === ch.value }, ch.label)));
  else input = h('textarea', { id, rows: 3, onchange: (e: Event) => setParam(d, p.id, (e.target as HTMLTextAreaElement).value) }, String(v));
  return h('div', { class: `param param-${p.type}` }, h('label', { for: id, 'data-tip': p.tooltip }, p.label), input);
}

const STATUS_WORD = { complete: ['check', 'Complete'], caution: ['warn', 'Caution'], problem: ['cross', 'Incompatible'], review: ['review', 'Needs review'], empty: ['', 'Not decided'] } as const;

/** The overview: all twelve decisions, framed by the four stages, each linked to its page. */
function renderOverview(c: ViewCtx): HTMLElement {
  const a = c.assessment;
  return h('div', { class: 'view view-overview' },
    h('div', { class: 'overview-head' },
      h('div', { class: 'eyebrow' }, 'Overview'),
      h('h2', null, 'Twelve decisions in four stages'),
      h('p', { class: 'lead' }, 'Building a likelihood-ratio system for authorship means making twelve methodological decisions. They fall into four stages: frame the question, turn texts into numbers, turn numbers into a likelihood ratio, and test and report the result. Choose a decision to open its page.'),
      h('p', { class: 'small muted' }, `${a.complete} of 12 decided in “${c.cfg.meta.name}”.`)),
    h('ol', { class: 'overview-stages' }, STAGES.map((st) => h('li', { class: 'overview-stage', style: `--stage:${STAGE_COLOURS[st.id]}` },
      h('div', { class: 'overview-stage-head' },
        h('span', { class: 'stage-num' }, String(st.id + 1)),
        h('div', null, h('h3', null, st.name), h('div', { class: 'small' }, `Decisions ${st.range} · ${st.blurb}`))),
      h('p', { class: 'overview-stage-text' }, st.overview),
      h('ul', { class: 'overview-decisions' }, DECISIONS.filter((d) => d.stage === st.id).map((d) => {
        const stt = a.status[d.id], [ic, word] = STATUS_WORD[stt];
        const chosen = c.cfg.decisions[d.id].selected.map((o) => d.options.find((x) => x.id === o)?.name ?? o);
        return h('li', { class: `overview-decision st-${stt}` },
          h('a', { href: `#decision-${d.id}`, class: 'overview-link', onclick: (e: Event) => { e.preventDefault(); setDecision(d.id); } },
            h('span', { class: 'ov-num' }, String(d.num).padStart(2, '0')),
            h('span', { class: 'ov-body' },
              h('span', { class: 'ov-title' }, d.title, d.requirement === 'optional' ? h('span', { class: 'dl-opt' }, 'optional') : null),
              h('span', { class: 'ov-question' }, d.question),
              h('span', { class: 'ov-choice' }, chosen.length ? `Chosen: ${chosen.join(', ')}` : 'Not decided yet')),
            h('span', { class: `ov-status fl-${stt}`, 'data-tip': word }, ic ? icon(ic, 14) : null, h('span', { class: 'visually-hidden' }, word)),
            icon('chevRight', 16)));
      }))))),
    (() => {
      const next = DECISIONS.find((d) => d.requirement === 'required' && a.status[d.id] === 'empty');
      return h('div', { class: 'decision-nav' },
        h('button', { class: 'btn', onclick: () => setStep('data') }, icon('chevLeft'), ' 2. Data'),
        next ? h('button', { class: 'btn primary', onclick: () => setDecision(next.id) }, next.num === 1 ? 'Start with decision 1 ' : `Continue with decision ${next.num} `, icon('chevRight'))
          : h('button', { class: 'btn primary', onclick: () => setStep('results') }, 'Next: 4. Results ', icon('chevRight')));
    })());
}

export function renderDecision(c: ViewCtx): HTMLElement {
  if (state.overview) return renderOverview(c);
  const def = DECISION_BY_ID[state.decision], st = c.cfg.decisions[def.id];
  const stage = STAGES[def.stage];
  const findings = c.assessment.findings.filter((f) => f.decisions.includes(def.id));
  const inapp = c.assessment.inapplicable.filter((i) => i.decision === def.id);
  const groups = [...new Set(def.options.map((o) => o.group ?? ''))];
  const idx = DECISIONS.indexOf(def);

  const optionCard = (o: OptionDef) => {
    const selected = st.selected.includes(o.id), na = applicability(c.cfg, def.id, o.id);
    const type = def.select === 'single' ? 'radio' : 'checkbox';
    const inputId = `opt-${def.id}-${o.id}`;
    return h('div', { class: `option ${selected ? 'selected' : ''} ${na ? 'na' : ''}` },
      h('input', { type, id: inputId, name: `d-${def.id}${o.group ? '-' + o.group : ''}`, checked: selected, disabled: !!na && !selected, onchange: () => choose(def.id, o.id) }),
      h('label', { for: inputId, class: 'option-body', 'data-tip': na ?? o.short },
        h('span', { class: 'option-name' }, o.name, ' ', statusChip(o.status)),
        h('span', { class: 'option-short' }, na && selected ? `No longer applies: ${na}` : o.short)),
      h('button', { class: 'info-btn', 'aria-label': `More about ${o.name}`, 'data-tip': 'Explanation, formula, assumptions and references', onclick: () => openDrawer(def.id, o.id) }, 'i'));
  };

  const visibleParams = (def.params ?? []).filter((p) => !p.when || st.selected.includes(p.when));
  return h('div', { class: 'view view-decision' },
    h('div', { class: 'decision-head' },
      h('div', { class: 'eyebrow' }, h('a', { href: '#overview', class: 'crumb', onclick: (e: Event) => { e.preventDefault(); showOverview(); } }, 'All decisions'), ' › ', `Decision ${String(def.num).padStart(2, '0')} · ${stage.name}`),
      h('h2', null, def.question),
      h('div', { class: 'decision-tags' },
        h('span', { class: `req req-${def.requirement}`, 'data-tip': def.requirement === 'required' ? 'The system is incomplete without this decision.' : 'May be left empty; leaving it empty is itself a choice.' }, def.requirement === 'required' ? 'Required' : 'Optional'),
        def.select === 'multi' ? h('span', { class: 'req', 'data-tip': groups.length > 1 ? 'Choose one option per group.' : 'Choose one or more.' }, groups.length > 1 ? 'One per group' : 'Choose one or more') : null,
        h('button', { class: 'link-btn', onclick: () => openDrawer(def.id) }, icon('book', 14), ' Learn the concept'))),
    h('div', { class: 'decision-body', style: `--stage:${STAGE_COLOURS[def.stage]}` },
    explanation(def.explain, { lead: true }),
    inapp.length ? h('div', { class: 'finding finding-review', role: 'alert' }, h('span', { class: 'finding-icon' }, icon('review', 16)),
      h('div', null, h('div', { class: 'finding-title' }, h('span', { class: 'finding-sev' }, 'Needs review'), ' An earlier change affected this decision'), inapp.map((i) => h('p', null, `“${DECISION_BY_ID[i.decision].options.find((o) => o.id === i.option)?.name}”: ${i.reason}`)))) : null,
    groups.map((g) => h('fieldset', { class: 'options' }, h('legend', { class: g ? 'group-legend' : 'visually-hidden' }, g || def.title), def.options.filter((o) => (o.group ?? '') === g).map(optionCard))),
    visibleParams.length ? h('div', { class: 'params' }, h('div', { class: 'label-caps' }, 'Settings'), visibleParams.map((p) => paramControl(c, p))) : null,
    findings.length ? h('div', { class: 'findings', 'aria-label': 'Compatibility feedback' }, findings.sort((a, b) => ['hard', 'soft', 'info'].indexOf(a.severity) - ['hard', 'soft', 'info'].indexOf(b.severity)).map(findingEl))
      : st.selected.length ? h('div', { class: 'finding finding-ok' }, h('span', { class: 'finding-icon' }, icon('check', 16)), h('div', null, h('div', { class: 'finding-title' }, 'No conflicts found'), h('p', null, 'Compatible does not mean empirically valid: only validation can show that.'))) : null,
    h('details', { class: 'note' }, h('summary', null, st.note ? 'Justification (written)' : 'Add a justification'),
      h('textarea', { rows: 3, 'aria-label': 'Justification for this decision', placeholder: 'Why this choice, for this case?', onchange: (e: Event) => setNote(def.id, (e.target as HTMLTextAreaElement).value) }, st.note ?? ''))),
    h('div', { class: 'decision-nav' },
      idx === 0 ? h('button', { class: 'btn', onclick: showOverview }, icon('chevLeft'), ' Overview') : h('button', { class: 'btn', onclick: () => setDecision(DECISIONS[idx - 1].id) }, icon('chevLeft'), ' Previous'),
      h('button', { class: 'btn ghost', disabled: !st.selected.length, onclick: () => resetDecision(def.id), 'data-tip': 'Clear this decision (can be undone)' }, icon('reset', 14), ' Reset decision'),
      idx === DECISIONS.length - 1
        ? h('button', { class: 'btn primary', onclick: () => setStep('results') }, 'Next: 4. Results ', icon('chevRight'))
        : h('button', { class: 'btn', onclick: () => setDecision(DECISIONS[idx + 1].id) }, 'Next decision ', icon('chevRight'))));
}
