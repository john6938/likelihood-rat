// @vitest-environment jsdom
/** The store keeps every view synchronised: one configuration, history, and results that go stale. */
import { beforeAll, describe, expect, it } from 'vitest';
import { active, choose, derived, duplicate, newFromPreset, redo, result, setDataMode, setStep, setView, state, stepOfView, STEPS, undo } from '../src/app/store';
import { computationKey } from '../src/config/schema';
import type { ExperimentResult } from '../src/engine/experiment';

describe('first visit', () => {
  it('starts with no decisions made', () => {
    expect(Object.values(active().decisions).every((d) => d.selected.length === 0)).toBe(true);
    expect(derived().assessment.complete).toBe(0);
    expect(state.overview).toBe(true);
  });
  it('opens on step 1 with a single view', () => {
    expect(state.step).toBe('start');
    expect(state.split).toBeNull();
  });
  it('replaces the untouched blank configuration when a preset is chosen', () => {
    const blank = state.activeId;
    newFromPreset('ishihara-score');
    expect(state.configs).toHaveLength(1);
    expect(state.activeId).not.toBe(blank);
  });
});

describe('workflow steps', () => {
  it('places every view in exactly one step, in workflow order', () => {
    const all = STEPS.flatMap((s) => s.views);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(8);
    expect(STEPS.map((s) => s.id)).toEqual(['start', 'data', 'decisions', 'results', 'explore']);
  });
  it('shows the first view of a step, and follows a view to its step', () => {
    setStep('results');
    expect(state.view).toBe('evaluation');
    setView('pipeline');
    expect(state.step).toBe('explore');
    expect(stepOfView('forensic')).toBe('results');
    setStep('data');
    expect(state.view).toBe('pipeline'); // pages keep the last view for when the user returns
    setStep('decisions');
    expect(state.view).toBe('decision');
  });
});

describe('store', () => {
  beforeAll(() => newFromPreset('ishihara-score'));
  it('records choices in history and undoes and redoes them', () => {
    expect(active().decisions.architecture.selected).toEqual(['score']);
    choose('architecture', 'feature');
    expect(active().decisions.architecture.selected).toEqual(['feature']);
    expect(state.past[state.activeId].at(-1)!.label).toMatch(/Score-based → Feature-based/);
    undo();
    expect(active().decisions.architecture.selected).toEqual(['score']);
    redo();
    expect(active().decisions.architecture.selected).toEqual(['feature']);
    undo();
  });
  it('treats re-selecting a single-choice option as a no-op', () => {
    const n = state.past[state.activeId]?.length ?? 0;
    choose('architecture', 'score');
    expect(state.past[state.activeId]?.length ?? 0).toBe(n);
  });
  it('derives assessment and pipeline from the active configuration', () => {
    const a = derived();
    choose('estimation', 'direct');
    const b = derived();
    expect(b.cfg).not.toBe(a.cfg);
    expect(b.assessment.findings.some((f) => f.rule === 'score-is-not-lr')).toBe(true);
    undo();
  });
  it('never presents a result as current once the configuration changes', () => {
    const cfg = active();
    state.results[cfg.meta.id] = { key: computationKey(cfg), mode: cfg.data.mode } as ExperimentResult;
    expect(result().current).toBe(true);
    choose('representation', 'relative');
    expect(result().current).toBe(false);
    expect(result().r).not.toBeNull();
    undo();
    expect(result().current).toBe(true);
  });
  it('swaps text features for synthetic ones in simulation mode and restores them', () => {
    const before = active().decisions.features.selected;
    setDataMode('simulation');
    expect(active().decisions.features.selected).toEqual(['synthetic']);
    setDataMode('empirical');
    expect(active().decisions.features.selected).toEqual(before);
  });
  it('duplicates a configuration with its own history', () => {
    const n = state.configs.length;
    const id = duplicate();
    expect(state.activeId).toBe(id);
    expect(state.configs).toHaveLength(n + 1);
    expect(state.past[id] ?? []).toEqual([]);
  });
});
