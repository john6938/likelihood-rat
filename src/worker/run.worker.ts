/// <reference lib="webworker" />
/**
 * Runs experiments off the main thread. Receives the configuration and data,
 * posts progress, then the result. Nothing is sent anywhere else. The
 * part-of-speech tagger is loaded (from this site) only when a configuration needs it.
 */
import type { Config } from '../config/schema';
import { type Dataset, type EngineTools, needsTagger, runExperiment } from '../engine/experiment';

export interface RunRequest { id: number; config: Config; data: Dataset | null; customCase?: { q: string; k: string } }
export type RunMessage =
  | { id: number; type: 'progress'; fraction: number; label: string }
  | { id: number; type: 'done'; result: ReturnType<typeof runExperiment> }
  | { id: number; type: 'error'; message: string };

const post = (m: RunMessage) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

self.onmessage = async (e: MessageEvent<RunRequest>) => {
  const { id, config, data, customCase } = e.data;
  try {
    const tools: EngineTools = {};
    if (needsTagger(config)) {
      post({ id, type: 'progress', fraction: 0.01, label: 'Loading the part-of-speech tagger' });
      // Loaded on demand: the tagger and its English model are about 1 MB compressed.
      const { createTagger } = await import('../compute/tagger');
      tools.tagger = createTagger;
    }
    const result = runExperiment(config, data, (fraction, label) => post({ id, type: 'progress', fraction, label }), customCase, tools);
    post({ id, type: 'done', result });
  } catch (err) {
    post({ id, type: 'error', message: (err as Error).message || 'The computation failed.' });
  }
};
