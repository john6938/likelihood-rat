/**
 * The model of the application: knowledge base integrity, presets, rules,
 * configuration format, pipeline generation, staleness, exports and uploads.
 */
import { describe, expect, it } from 'vitest';
import { strToU8 } from 'fflate';
import { citedRefs, equationsLatex, methodsMarkdown } from '../src/app/export';
import { exportConfigs, importConfigs, loadWorkspace, saveWorkspace } from '../src/app/persist';
import { configFromPreset, PRESETS } from '../src/config/presets';
import { cloneConfig, computationKey, DECISION_IDS, parseConfig } from '../src/config/schema';
import { LIMITS, parseCorpus, parseDelimited, UploadError } from '../src/corpus/upload';
import { DECISION_BY_ID, DECISIONS } from '../src/kb/decisions';
import { REFERENCES } from '../src/kb/references';
import { generatePipeline, staleNodes } from '../src/pipeline/generate';
import { assess } from '../src/rules/engine';
import { RULES } from '../src/rules/rules';

describe('knowledge base', () => {
  it('has the 12 decisions in 4 stages of 3, in schema order', () => {
    expect(DECISIONS.map((d) => d.id)).toEqual([...DECISION_IDS]);
    for (let st = 0; st < 4; st++) expect(DECISIONS.filter((d) => d.stage === st)).toHaveLength(3);
  });
  it('gives every decision and option a lay and a technical explanation', () => {
    for (const d of DECISIONS) {
      expect(d.explain.lay.length, d.id).toBeGreaterThan(20);
      expect(d.explain.technical.join(' ').length, d.id).toBeGreaterThan(40);
      for (const o of d.options) { expect(o.explain.lay.length, `${d.id}.${o.id}`).toBeGreaterThan(10); expect(o.explain.technical.join(' ').length, `${d.id}.${o.id}`).toBeGreaterThan(20); }
    }
  });
  it('cites only references that exist', () => {
    const keys = [...DECISIONS.flatMap((d) => [...(d.refs ?? []), ...d.options.flatMap((o) => o.refs ?? [])]), ...PRESETS.flatMap((p) => p.refs ?? [])];
    for (const k of keys) expect(REFERENCES[k], k).toBeDefined();
  });
  it('has unique option ids within each decision', () => {
    for (const d of DECISIONS) expect(new Set(d.options.map((o) => o.id)).size).toBe(d.options.length);
  });
});

describe('presets', () => {
  it('select only options that exist', () => {
    for (const p of PRESETS) {
      const c = configFromPreset(p.id);
      for (const id of DECISION_IDS) for (const o of c.decisions[id].selected) expect(DECISION_BY_ID[id].options.some((x) => x.id === o), `${p.id}: ${id}.${o}`).toBe(true);
    }
  });
  it('published executable presets are complete and without incompatibilities', () => {
    for (const id of ['ishihara-score', 'carne-poisson', 'score-char', 'feature-fw', 'hybrid-fusion']) {
      const a = assess(configFromPreset(id));
      expect(a.complete, id).toBe(12);
      expect(a.findings.filter((f) => f.severity === 'hard'), id).toEqual([]);
      expect(a.blockers, id).toEqual([]);
    }
  });
  it('the LambdaG preset is executable, and LambdaG is not offered in Simulation mode', () => {
    const c = configFromPreset('nini-lambdag');
    expect(assess(c).blockers).toEqual([]);
    c.data.mode = 'simulation';
    expect(assess(c).blockers.length).toBeGreaterThan(0);
  });
  it('the problematic preset raises the intended problems', () => {
    const rules = new Set(assess(configFromPreset('problematic')).findings.map((f) => f.rule));
    for (const r of ['poisson-needs-counts', 'validation-leakage', 'tfidf-function-words', 'convenience-population', 'verbal-scale']) expect(rules.has(r), r).toBe(true);
  });
});

describe('rules', () => {
  it('have unique ids', () => {
    expect(new Set(RULES.map((r) => r.id)).size).toBe(RULES.length);
  });
  it('make suggestions that name real options and resolve the finding', () => {
    for (const p of PRESETS) {
      const c = configFromPreset(p.id);
      for (const f of assess(c).findings.filter((x) => x.severity === 'hard' && x.suggestion)) {
        const s = f.suggestion!;
        expect(DECISION_BY_ID[s.decision].options.some((o) => o.id === s.option), `${f.rule}: ${s.option}`).toBe(true);
        const fixed = cloneConfig(c);
        fixed.decisions[s.decision].selected = DECISION_BY_ID[s.decision].select === 'single' ? [s.option] : [...fixed.decisions[s.decision].selected, s.option];
        expect(assess(fixed).findings.some((g) => g.rule === f.rule && g.title === f.title), `${p.id}: ${f.rule}`).toBe(false);
      }
    }
  });
  it('apply the Poisson count requirement only to feature-based systems', () => {
    const c = configFromPreset('hybrid-fusion');
    c.decisions.representation.selected = ['zscore'];
    expect(assess(c).findings.some((f) => f.rule === 'poisson-needs-counts')).toBe(false);
    const f = configFromPreset('carne-poisson');
    f.decisions.representation.selected = ['zscore'];
    expect(assess(f).findings.some((x) => x.rule === 'poisson-needs-counts' && x.severity === 'hard')).toBe(true);
  });
  it('mark an empty configuration as incomplete, with no decision complete', () => {
    const c = configFromPreset('ishihara-score');
    for (const id of DECISION_IDS) c.decisions[id] = { selected: [], params: {} };
    const a = assess(c);
    expect(a.complete).toBe(0);
    expect(a.blockers.length).toBeGreaterThan(0);
  });
});

describe('configuration format', () => {
  it('round-trips through export and import (new id, same content)', () => {
    const c = configFromPreset('carne-poisson');
    c.decisions.problem.note = 'Because.';
    const [back] = importConfigs(exportConfigs([c]));
    expect(back.meta.id).not.toBe(c.meta.id);
    expect(back.decisions).toEqual(c.decisions);
    expect(back.data).toEqual(c.data);
    expect(computationKey(back)).toBe(computationKey(c));
  });
  it('imports a workspace of several configurations', () => {
    const cs = PRESETS.map((p) => configFromPreset(p.id));
    expect(importConfigs(exportConfigs(cs))).toHaveLength(cs.length);
  });
  it('restores a workspace saved under an earlier name (RatView, Hood-rat)', () => {
    const store = new Map<string, string>();
    const ls = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    (globalThis as { localStorage?: unknown }).localStorage = ls;
    try {
      const c = configFromPreset('ishihara-score');
      for (const [key, prefix] of [['ratview.workspace.v1', 'ratview'], ['hood-rat.workspace.v1', 'hood-rat']]) {
        store.clear();
        store.set(key, JSON.stringify({ format: `${prefix}/workspace`, version: 1, configs: [{ ...c, schema: `${prefix}/config` }], activeId: c.meta.id }));
        const w = loadWorkspace();
        expect(w?.format).toBe('likelihood-rat/workspace');
        expect(w?.configs[0].schema).toBe('likelihood-rat/config');
      }
      expect(saveWorkspace({ configs: [c], activeId: c.meta.id })).toBe(true);
      expect(JSON.parse(store.get('likelihood-rat.workspace.v1')!).format).toBe('likelihood-rat/workspace');
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
  it('rejects files that are not valid configurations', () => {
    const c = JSON.parse(exportConfigs([configFromPreset('ishihara-score')]));
    expect(() => importConfigs('not json')).toThrow(/valid JSON/);
    expect(() => parseConfig({ ...c, schema: 'other' })).toThrow(/Not a Likelihood-rat/);
    expect(parseConfig({ ...c, schema: 'hood-rat/config' }).schema).toBe('likelihood-rat/config'); // files saved under earlier names
    expect(parseConfig({ ...c, schema: 'ratview/config' }).schema).toBe('likelihood-rat/config');
    expect(importConfigs(JSON.stringify({ format: 'ratview/configurations', version: 1, configurations: [c, c] }))).toHaveLength(2);
    expect(() => parseConfig({ ...c, version: 99 })).toThrow(/version/);
    expect(() => parseConfig({ ...c, data: { ...c.data, split: [0.5, 0.5, 0.5] } })).toThrow(/sum to 1/);
    expect(() => parseConfig({ ...c, decisions: { ...c.decisions, features: { selected: 'x' } } })).toThrow(/list/);
  });
  it('keys results by what affects them: not the name, case or reporting', () => {
    const a = configFromPreset('ishihara-score'), b = cloneConfig(a);
    b.meta.name = 'Other'; b.data.case = { source: 'test', questionedAuthor: 'x' }; b.decisions.reporting.selected = ['verbal'];
    expect(computationKey(b)).toBe(computationKey(a));
    const c = cloneConfig(b);
    c.decisions.performance.selected = c.decisions.performance.selected.filter((x) => x !== 'bootstrap');
    expect(computationKey(c), 'bootstrap is computed, so it is part of the key').not.toBe(computationKey(a));
    b.decisions.performance.selected = b.decisions.performance.selected.filter((x) => x !== 'roc');
    expect(computationKey(b), 'plots are derived, not computed').toBe(computationKey(a));
    b.decisions.features.params.topK = 50;
    expect(computationKey(b)).not.toBe(computationKey(a));
  });
});

describe('pipeline generation', () => {
  it('builds four lanes for every executable preset, with no problem edges', () => {
    for (const id of ['ishihara-score', 'carne-poisson', 'hybrid-fusion']) {
      const p = generatePipeline(configFromPreset(id));
      expect(new Set(p.nodes.map((n) => n.lane))).toEqual(new Set(['train', 'cal', 'test', 'case']));
      expect(p.edges.filter((e) => e.problem), id).toEqual([]);
      for (const e of p.edges) { expect(p.nodes.some((n) => n.id === e.from), e.from).toBe(true); expect(p.nodes.some((n) => n.id === e.to), e.to).toBe(true); }
    }
  });
  it('reflects the architecture', () => {
    const ids = (id: string) => new Set(generatePipeline(configFromPreset(id)).nodes.map((n) => n.id));
    expect(ids('ishihara-score').has('cal:score')).toBe(true);
    expect(ids('ishihara-score').has('cal:fmodel')).toBe(false);
    expect(ids('carne-poisson').has('cal:fmodel')).toBe(true);
    const hy = ids('hybrid-fusion');
    expect(hy.has('cal:score') && hy.has('cal:fmodel')).toBe(true);
  });
  it('marks invalid data flows in the problematic system', () => {
    expect(generatePipeline(configFromPreset('problematic')).edges.some((e) => e.problem)).toBe(true);
  });
  it('marks only downstream components stale after a change', () => {
    const a = configFromPreset('ishihara-score'), b = cloneConfig(a);
    b.decisions.estimation.selected = ['kde'];
    const st = staleNodes(a, b);
    expect(st.has('cal:fit')).toBe(true);
    expect(st.has('train:features')).toBe(false);
    const c = cloneConfig(a);
    c.data.case = { source: 'test', questionedAuthor: 'someone' };
    expect([...staleNodes(a, c)].every((id) => id.startsWith('case:'))).toBe(true);
  });
});

describe('exports', () => {
  it('describes proposed, configured and executed methodology, with references', () => {
    const c = configFromPreset('carne-poisson');
    const md = methodsMarkdown(c, assess(c), null);
    expect(md).toContain('## 1. Proposed methodology');
    expect(md).toContain('## 2. Configured system');
    expect(md).toContain('## 3. Executed');
    expect(md).toContain('Not yet executed');
    expect(md).toContain('Carne');
    for (const k of citedRefs(c)) expect(REFERENCES[k]).toBeDefined();
    expect(equationsLatex(c)).toContain('\\mathrm{LR}');
  });
});

describe('corpus upload', () => {
  const f = (path: string, text: string) => ({ path, bytes: strToU8(text) });
  const text = (n: number) => Array.from({ length: n }, (_, i) => `word${i % 50}`).join(' ');
  it('reads a folder of author folders, dropping a common root', () => {
    const r = parseCorpus([f('Corpus/alice/1.txt', text(300)), f('Corpus/alice/2.txt', text(300)), f('Corpus/bob/1.txt', text(300)), f('Corpus/bob/2.txt', text(300))]);
    expect(r.dataset.authors.map((a) => [a.id, a.docs.length])).toEqual([['alice', 2], ['bob', 2]]);
    expect(r.notes.some((n) => /Only 2 authors/.test(n))).toBe(true);
  });
  it('reads Author_x.txt names and a manifest', () => {
    expect(parseCorpus([f('ann_a.txt', 'one two'), f('ann_b.txt', 'three'), f('ben_a.txt', 'four')]).dataset.authors.map((a) => a.id)).toEqual(['ann', 'ben']);
    const m = parseCorpus([f('m/manifest.csv', 'file,author\nx.txt,Zed\ny.txt,Zed'), f('m/x.txt', 'a b'), f('m/y.txt', 'c d')]);
    expect(m.dataset.authors).toEqual([{ id: 'Zed', docs: ['a b', 'c d'] }]);
  });
  it('reads a CSV with quoted fields, commas and newlines', () => {
    expect(parseDelimited('a,b\n"x, y","line1\nline2 ""q"""\n', ',')).toEqual([['a', 'b'], ['x, y', 'line1\nline2 "q"']]);
    const r = parseCorpus([f('c.csv', 'author,text\nA,"Hello, world"\nA,second\nB,third')]);
    expect(r.dataset.authors.map((a) => [a.id, a.docs.length])).toEqual([['A', 2], ['B', 1]]);
    expect(r.notes.some((n) => /only one text/.test(n))).toBe(true);
  });
  it('ignores truth.txt and system files, and refuses unattributable or oversized input', () => {
    const r = parseCorpus([f('c/a/1.txt', 'x'), f('c/a/2.txt', 'y'), f('c/truth.txt', 'a'), f('__MACOSX/c/a/._1.txt', 'junk')]);
    expect(r.dataset.authors).toEqual([{ id: 'a', docs: ['x', 'y'] }]);
    expect(() => parseCorpus([f('noauthor.txt', 'x')])).toThrow(UploadError);
    expect(() => parseCorpus([f('a.pdf', 'x')])).toThrow(/No .txt/);
    expect(() => parseCorpus([{ path: 'a/big.txt', bytes: new Uint8Array(LIMITS.fileBytes + 1) }])).toThrow(UploadError);
  });
  it('refuses text that is not UTF-8', () => {
    expect(() => parseCorpus([{ path: 'a/1.txt', bytes: new Uint8Array([0xff, 0xfe, 0x41]) }])).toThrow(UploadError);
  });
});

import { apaSegments, findCitations, formatReference } from '../src/kb/references';
describe('references', () => {
  it('formats APA 7 references with DOI links', () => {
    expect(formatReference(REFERENCES.morrison2011)).toBe('Morrison, G. S. (2011). Measuring the validity and reliability of forensic likelihood-ratio systems. Science & Justice, 51(3), 91–98. https://doi.org/10.1016/j.scijus.2011.03.002');
    expect(formatReference(REFERENCES.aitken2004book)).toBe('Aitken, C. G. G., & Taroni, F. (2004). Statistics and the evaluation of evidence for forensic scientists (2nd ed.). Wiley. https://doi.org/10.1002/0470011238');
    expect(formatReference(REFERENCES.carne2020)).toBe('Carne, M., & Ishihara, S. (2020). Feature-based forensic text comparison using a Poisson model for likelihood ratio estimation. In Proceedings of the 18th Annual Workshop of the Australasian Language Technology Association (pp. 32–42). Australasian Language Technology Association. https://aclanthology.org/2020.alta-1.4/');
    expect(formatReference(REFERENCES.ishihara2021, 'markdown')).toContain('*Forensic Science International, 327*, Article 110980.');
    expect(apaSegments(REFERENCES.enfsi2015).map((s) => s.t).join('')).toBe('European Network of Forensic Science Institutes. (2015). ENFSI guideline for evaluative reporting in forensic science.');
  });
  it('links author–year citations in prose', () => {
    const t = 'See Ishihara (2017), Carne & Ishihara 2020, Brümmer & du Preez 2006, Morrison et al. 2021, ENFSI 2015 and Nini et al. 2024; not Ishihara 2099.';
    expect(findCitations(t).map((m) => m.key)).toEqual(['ishihara2017', 'carne2020', 'brummer2006', 'morrison2021', 'enfsi2015', 'nini2024']);
  });
  it('every reference has a link unless it is a book without a DOI or a placeholder', () => {
    for (const r of Object.values(REFERENCES)) if (!['mosteller1964', 'silverman1986'].includes(r.key)) expect(r.doi ?? r.url, r.key).toBeTruthy();
  });
});
