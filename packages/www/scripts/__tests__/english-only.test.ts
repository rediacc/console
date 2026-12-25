import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_LOCALE, localesOn } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';
import { ENGLISH_ONLY, isEnglishOnly } from '../lib/english-only.js';

type Entry = { collection: string; path: string; reason: string };
const CONTENT = fileURLToPath(new URL('../../src/content', import.meta.url));

function findPendingReasons(entries: Entry[]): Entry[] {
  return entries.filter((e) => /pending/i.test(e.reason) || e.reason.trim().length < 12);
}

function findFullyTranslated(entries: Entry[], content = CONTENT): Entry[] {
  return entries.filter(
    (e) =>
      !e.path.endsWith('/') &&
      localesOn(e.collection as 'docs' | 'blog')
        .filter((l) => l !== DEFAULT_LOCALE)
        .every((l) => existsSync(join(content, e.collection, l, e.path)))
  );
}

describe('english-only declaration', () => {
  it('no entry names a pending state', () => {
    expect(findPendingReasons(ENGLISH_ONLY)).toEqual([]);
  });
  it('no entry has every locale copy', () => {
    expect(findFullyTranslated(ENGLISH_ONLY)).toEqual([]);
  });
  it('control: the checks fail on planted defects', () => {
    const planted = { collection: 'docs', path: 'repo-diff.md', reason: 'pending translation' };
    expect(findPendingReasons([planted])).toEqual([planted]);
    expect(findFullyTranslated([planted])).toEqual([planted]);
  });
  it('matches directories by prefix and files exactly', () => {
    expect(isEnglishOnly('docs', 'cli/x.md')).toBe(true);
    expect(isEnglishOnly('docs', 'repo-diff.md')).toBe(false);
  });
});
