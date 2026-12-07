import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Card, type CardFile, cardFileSchema } from './schema.js';

export const DEFAULT_CARDS_DIR = fileURLToPath(new URL('../cards', import.meta.url));

/** One card file parsed against the schema, the first issue named in the error. */
function parseCardFile(file: string, dir: string): CardFile {
  const parsed = cardFileSchema.safeParse(JSON.parse(readFileSync(join(dir, file), 'utf8')));
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const key = typeof issue.path[0] === 'string' ? issue.path[0] : '?';
  throw new Error(`${file}: card "${key}": ${issue.path.slice(1).join('.')} ${issue.message}`);
}

/** Read every `<domain>.json` under `dir` into one map keyed by pathKey; a card must sit in the file of its first path word. */
export function loadCards(dir: string = DEFAULT_CARDS_DIR): Map<string, Card> {
  const cards = new Map<string, Card>();
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  for (const file of files) {
    const domain = basename(file, '.json');
    for (const [key, card] of Object.entries(parseCardFile(file, dir))) {
      if (key.split(' ')[0] !== domain) {
        throw new Error(
          `${file}: card "${key}" belongs in ${key.split(' ')[0]}.json, not ${domain}.json`
        );
      }
      cards.set(key, card);
    }
  }
  return cards;
}
