import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { generate, loadGeneratedCards } from '../generate-cli-docs.js';
import { toAnchorId } from '../lib/cli-reference-catalog.js';

const en = JSON.parse(
  fs.readFileSync(
    fileURLToPath(new URL('../../../cli/src/i18n/locales/en/cli.json', import.meta.url)),
    'utf-8'
  )
);
const cards = loadGeneratedCards() as Record<
  string,
  { questions?: string[]; for?: string[]; notFor?: { use: string; when: string }[] }
>;

describe('every generated command card renders as an anchored section (R60, CT20)', () => {
  const rendered = new Set<string>();
  const doc = generate('en', en, { cards, rendered }) as string;

  it('every card key found a command section on the page', () => {
    expect(Object.keys(cards).filter((k) => !rendered.has(k))).toEqual([]);
  });

  it('every card has its anchor, its questions, for lines and use-instead links', () => {
    for (const [key, card] of Object.entries(cards)) {
      expect(doc, key).toContain(`<a id="${toAnchorId('local', key)}-card"></a>`);
      for (const q of card.questions ?? []) expect(doc, `${key} question`).toContain(`- ${q}`);
      for (const f of card.for ?? []) expect(doc, `${key} for`).toContain(`- ${f}`);
      for (const n of card.notFor ?? []) {
        expect(doc, `${key} notFor`).toContain(`[\`rdc ${n.use}\`](#${toAnchorId('local', n.use)})`);
      }
    }
  });

  it('control: a card for a command the page lacks is reported as not rendered', () => {
    const orphan = { 'no such command': { questions: ['q'] } };
    const seen = new Set<string>();
    generate('en', en, { cards: orphan, rendered: seen });
    expect(seen.has('no such command')).toBe(false);
  });
});
