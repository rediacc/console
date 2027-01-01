import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_CARDS_DIR, loadCards } from '../load.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function fixture(files: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), 'cards-'));
  dirs.push(dir);
  mkdirSync(dir, { recursive: true });
  for (const [name, body] of Object.entries(files)) {
    writeFileSync(join(dir, `${name}.json`), JSON.stringify(body));
  }
  return dir;
}

const card = {
  purpose: 'Copy a repo (fork)',
  for: ['copy'],
  notFor: [],
  questions: ['a?', 'b?', 'c?', 'd?', 'e?'],
  heldOut: [],
  aiDescription: 'Copies a repo.',
  cliOnly: null,
  sources: [{ file: 'x.ts', symbol: 'fork' }],
  review: { by: 'writer', at: '2026-12-06', sourceHash: 'h' },
};

describe('loadCards', () => {
  it('loads the shipped domain files: every card parses and none is empty', () => {
    const cards = loadCards(DEFAULT_CARDS_DIR);
    expect(cards.size).toBeGreaterThanOrEqual(159);
    expect(cards.has('repo fork')).toBe(true);
  });

  it('keys cards by pathKey across domain files', () => {
    const dir = fixture({ repo: { 'repo fork': card }, backup: {} });
    expect([...loadCards(dir).keys()]).toEqual(['repo fork']);
  });

  it('refuses a card filed under the wrong domain', () => {
    const dir = fixture({ backup: { 'repo fork': card } });
    expect(() => loadCards(dir)).toThrow(/repo fork.*backup/);
  });

  it('refuses an invalid card and names its file and key', () => {
    const dir = fixture({ repo: { 'repo fork': { ...card, purpose: undefined } } });
    expect(() => loadCards(dir)).toThrow(/repo\.json.*repo fork/);
  });
});
