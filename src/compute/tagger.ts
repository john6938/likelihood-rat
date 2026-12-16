/**
 * The part-of-speech tagger: winkNLP (MIT) with its English "lite web" model,
 * which gives Universal POS tags. It is about 1 MB compressed, so it is loaded
 * only when a configuration needs it (LambdaG with tagged POSNoise, or POS n-grams),
 * and only inside the background worker.
 */
import winkNLP from 'wink-nlp';
import model from 'wink-eng-lite-web-model';
import { locate, type Tagger } from './posnoise';

export const TAGGER_NAME = 'winkNLP (wink-eng-lite-web-model)';

/**
 * A new tagger. winkNLP learns words it has not seen before as it reads, so the
 * way a text is split into tokens can depend on the texts read before it. Each run
 * therefore gets a new tagger (about 50 ms to start) and reads the texts in a fixed
 * order, which makes results reproducible.
 */
export function createTagger(): Tagger {
  const nlp = winkNLP(model, ['sbd', 'pos']);
  const its = nlp.its;
  return (text: string) => {
    const doc = nlp.readDoc(text);
    const values = doc.tokens().out(its.value) as string[], tags = doc.tokens().out(its.pos) as string[], types = doc.tokens().out(its.type) as string[];
    const keep = types.map((t) => t !== 'tabCRLF');
    return locate(text, values.filter((_, i) => keep[i]), tags.filter((_, i) => keep[i])).filter((t) => t.tag !== 'SPACE' && t.text.trim() !== '');
  };
}
