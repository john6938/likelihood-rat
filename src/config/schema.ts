/**
 * The LR system configuration: the single source of truth. Every view reads
 * it; every edit goes through the store (src/config/store.ts), which records
 * history for undo/redo. Format documented in docs/configuration.md.
 */
export const CONFIG_SCHEMA = 'likelihood-rat/config';
/** Schema names used under the tool's earlier names (RatView, Hood-rat); still accepted on import. */
export const LEGACY_CONFIG_SCHEMAS = ['ratview/config', 'hood-rat/config'];
export const CONFIG_VERSION = 1;

export const DECISION_IDS = [
  'problem', 'propositions', 'population',
  'features', 'representation', 'confounding',
  'architecture', 'modelling', 'estimation',
  'validation', 'performance', 'reporting',
] as const;
export type DecisionId = (typeof DECISION_IDS)[number];

export type ParamValue = number | string | boolean;

export interface DecisionState {
  /** Selected option ids (one for single-choice decisions). */
  selected: string[];
  /** Parameter values, keyed by parameter id. Missing values fall back to the knowledge-base default. */
  params: Record<string, ParamValue>;
  /** The user's justification or notes for this decision. */
  note?: string;
}

export type DataMode = 'illustrative' | 'simulation' | 'empirical';

export interface SimulationParams {
  authors: number;
  docsPerAuthor: number;
  features: number;
  docLength: number;
  /** Between-author concentration: larger = authors closer to the population (harder to tell apart). */
  between: number;
  /** Within-author concentration: larger = an author's documents more alike (less overdispersion). */
  within: number;
}

export interface CaseSpec {
  /** 'test' = questioned and known documents drawn from the held-out test authors; 'custom' = texts supplied by the user. */
  source: 'test' | 'custom';
  questionedAuthor?: string;
  questionedDoc?: number;
  knownAuthor?: string;
  knownDoc?: number;
}

export interface DataSpec {
  mode: DataMode;
  /** Corpus used in empirical mode. */
  corpus: 'enron' | 'upload';
  seed: number;
  /** Proportions of authors for training, calibration and test. */
  split: [number, number, number];
  /** Cap on different-author comparisons per set (randomly sampled with the seed). */
  maxDifferentPairs: number;
  simulation: SimulationParams;
  /**
   * Known material in every comparison: 'single' = one known document; 'all' = all of the
   * known author's documents pooled (leaving out the questioned document when it is the
   * same author's). Applies to calibration and test comparisons as well as the case, so the
   * validation matches the case conditions.
   */
  known: 'single' | 'all';
  case: CaseSpec;
}

export interface ConfigMeta {
  id: string;
  name: string;
  created: string;
  modified: string;
  /** Preset this configuration started from, if any. */
  presetId?: string;
  description?: string;
}

export interface Config {
  schema: typeof CONFIG_SCHEMA;
  version: number;
  meta: ConfigMeta;
  decisions: Record<DecisionId, DecisionState>;
  data: DataSpec;
}

export const DEFAULT_SIMULATION: SimulationParams = { authors: 100, docsPerAuthor: 8, features: 60, docLength: 500, between: 150, within: 400 };

export const DEFAULT_DATA: DataSpec = {
  mode: 'empirical', corpus: 'enron', seed: 20261211, split: [0.7, 0.2, 0.1], maxDifferentPairs: 6000,
  simulation: { ...DEFAULT_SIMULATION }, known: 'single', case: { source: 'test' },
};

export function newId(): string {
  return `cfg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyConfig(name = 'Untitled LR system'): Config {
  const now = new Date().toISOString();
  return {
    schema: CONFIG_SCHEMA, version: CONFIG_VERSION,
    meta: { id: newId(), name, created: now, modified: now },
    decisions: Object.fromEntries(DECISION_IDS.map((d) => [d, { selected: [], params: {} }])) as unknown as Record<DecisionId, DecisionState>,
    data: structuredClone(DEFAULT_DATA),
  };
}

/** Deep copy. Configurations are treated as immutable values: edits produce new objects. */
export const cloneConfig = (c: Config): Config => structuredClone(c);

/** Validate and upgrade an imported object. Throws a readable error if it is not a Likelihood-rat configuration. */
export function parseConfig(raw: unknown): Config {
  if (!raw || typeof raw !== 'object') throw new Error('Not a JSON object.');
  const o = raw as Partial<Config>;
  if (LEGACY_CONFIG_SCHEMAS.includes(o.schema as string)) o.schema = CONFIG_SCHEMA;
  if (o.schema !== CONFIG_SCHEMA) throw new Error(`Not a Likelihood-rat configuration (expected schema "${CONFIG_SCHEMA}").`);
  if (typeof o.version !== 'number' || o.version > CONFIG_VERSION) throw new Error(`Unsupported configuration version ${String(o.version)}; this version of Likelihood-rat reads up to version ${CONFIG_VERSION}.`);
  const base = emptyConfig();
  const decisions = { ...base.decisions };
  for (const id of DECISION_IDS) {
    const d = (o.decisions as Record<string, DecisionState> | undefined)?.[id];
    if (!d) continue;
    if (!Array.isArray(d.selected) || d.selected.some((s) => typeof s !== 'string')) throw new Error(`Decision "${id}": "selected" must be a list of option ids.`);
    const params: Record<string, ParamValue> = {};
    for (const [k, v] of Object.entries(d.params ?? {})) if (['number', 'string', 'boolean'].includes(typeof v)) params[k] = v as ParamValue;
    decisions[id] = { selected: [...d.selected], params, note: typeof d.note === 'string' ? d.note : undefined };
  }
  const data = { ...base.data, ...(o.data ?? {}), simulation: { ...base.data.simulation, ...(o.data?.simulation ?? {}) }, case: { ...base.data.case, ...(o.data?.case ?? {}) } };
  if (!['illustrative', 'simulation', 'empirical'].includes(data.mode)) throw new Error('Unknown data mode.');
  const s = data.split;
  if (!Array.isArray(s) || s.length !== 3 || s.some((v) => typeof v !== 'number' || v < 0) || Math.abs(s[0] + s[1] + s[2] - 1) > 1e-6) throw new Error('The data split must be three proportions that sum to 1.');
  return {
    schema: CONFIG_SCHEMA, version: CONFIG_VERSION,
    meta: { ...base.meta, ...(o.meta ?? {}), id: newId(), modified: new Date().toISOString() },
    decisions, data,
  };
}

/**
 * A stable string of everything that affects computed results: decisions 4–10,
 * the bootstrap setting of decision 11, and the data specification. Results are stored with this key; a result whose
 * key differs from the current configuration's is stale and is never shown as current.
 */
export function computationKey(c: Config): string {
  const ids: DecisionId[] = ['features', 'representation', 'confounding', 'architecture', 'modelling', 'estimation', 'validation'];
  const pick = Object.fromEntries(ids.map((id) => [id, { s: [...c.decisions[id].selected].sort(), p: sortObj(c.decisions[id].params) }]));
  const { case: _case, ...data } = c.data;
  // Of decision 11, only the bootstrap is computed (the plots and metrics are derived from the same LRs).
  const perf = c.decisions.performance;
  const boot = perf.selected.includes('bootstrap') ? perf.params['bootstrap.reps'] ?? 'default' : null;
  return JSON.stringify({ pick, boot, data: { ...data, simulation: data.mode === 'simulation' ? data.simulation : undefined } });
}

/** The key for the case evaluation: the computation key plus the case specification. */
export const caseKey = (c: Config) => computationKey(c) + JSON.stringify(c.data.case);

function sortObj(o: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
}
