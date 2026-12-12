/**
 * Browser-local persistence. Only configurations and interface preferences are
 * stored (localStorage, this browser only). Texts — built-in, uploaded or
 * pasted — are never stored and never leave the browser.
 */
import { type Config, parseConfig } from '../config/schema';

const KEY = 'likelihood-rat.workspace.v1';
/** Storage keys and formats used under the earlier names (RatView, Hood-rat); read once, then saved under the new key. */
const LEGACY_KEYS = ['ratview.workspace.v1', 'hood-rat.workspace.v1'];
const WORKSPACE_FORMATS = ['likelihood-rat/workspace', 'ratview/workspace', 'hood-rat/workspace'];
const CONFIGURATIONS_FORMATS = ['likelihood-rat/configurations', 'ratview/configurations', 'hood-rat/configurations'];
const isWorkspace = (f?: string) => !!f && WORKSPACE_FORMATS.includes(f);

export interface SavedWorkspace {
  format: 'likelihood-rat/workspace';
  version: 1;
  savedAt?: string;
  configs: Config[];
  activeId: string;
  /** No longer used (explanation levels were removed); ignored when reading older saves. */
  level?: string;
  step?: string;
  view?: string;
  split?: string | null;
}

export function saveWorkspace(w: Omit<SavedWorkspace, 'format' | 'version' | 'savedAt'>): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ format: 'likelihood-rat/workspace', version: 1, savedAt: new Date().toISOString(), ...w }));
    return true;
  } catch {
    return false;  // storage disabled or full: the app keeps working without persistence
  }
}

export function loadWorkspace(): SavedWorkspace | null {
  try {
    const raw = [KEY, ...LEGACY_KEYS].map((k) => localStorage.getItem(k)).find((v) => v) ?? null;
    if (!raw) return null;
    const w = JSON.parse(raw) as SavedWorkspace;
    if (!isWorkspace(w.format) || !Array.isArray(w.configs) || !w.configs.length) return null;
    // Re-validate each stored configuration, keeping its identity.
    const configs = w.configs.map((c) => ({ ...parseConfig(c), meta: c.meta }));
    return { ...w, format: 'likelihood-rat/workspace', configs };
  } catch {
    return null;
  }
}

export function clearWorkspace() {
  try { for (const k of [KEY, ...LEGACY_KEYS]) localStorage.removeItem(k); } catch { /* ignore */ }
}

/** Export file format for one or more configurations. */
export function exportConfigs(configs: Config[]): string {
  return JSON.stringify(configs.length === 1 ? configs[0] : { format: 'likelihood-rat/configurations', version: 1, exported: new Date().toISOString(), configurations: configs }, null, 2);
}

export function importConfigs(text: string): Config[] {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error('The file is not valid JSON.'); }
  const o = raw as { format?: string; configurations?: unknown[] };
  if (o && o.format && CONFIGURATIONS_FORMATS.includes(o.format) && Array.isArray(o.configurations)) return o.configurations.map(parseConfig);
  return [parseConfig(raw)];
}
