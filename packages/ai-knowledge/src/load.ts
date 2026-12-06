import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardFileSchema, type Card } from './schema.js';

export const DEFAULT_CARDS_DIR = fileURLToPath(new URL('../cards', import.meta.url));

/** Read every `<domain>.json` under `dir` into one map keyed by pathKey; a card must sit in the file of its first path word. */
export function loadCards(dir: string = DEFAULT_CARDS_DIR): Map<string, Card> {
  const cards = new Map<string, Card>();
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  for (const file of files) {
    const domain = basename(file, '.json');
    const parsed = cardFileSchema.safeParse(JSON.parse(readFileSync(join(dir, file), 'utf8')));
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const key = typeof issue.path[0] === 'string' ? issue.path[0] : '?';
      throw new Error(`${file}: card "${key}": ${issue.path.slice(1).join('.')} ${issue.message}`);
    }
    for (const [key, card] of Object.entries(parsed.data)) {
      if (key.split(' ')[0] !== domain) {
        throw new Error(`${file}: card "${key}" belongs in ${key.split(' ')[0]}.json, not ${domain}.json`);
      }
      cards.set(key, card);
    }
  }
  return cards;
}
