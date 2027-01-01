import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  computeSourceHash,
  validateTranslationFreshness,
} from '../validate-translation-freshness.js';

const EN = 'packages/www/src/content/docs/en/a-page.md';
const DE = EN.replace('/en/', '/de/');
const BODY = `\n${Array.from({ length: 12 }, (_, i) => `Line ${i}.`).join('\n')}\n`;
const roots: string[] = [];

/**
 * The rules that a changed English page breaks while its German page was not changed. With `before`, the German page names the
 * commit in which the English one had those fields.
 */
function rulesOf(
  germanHash: string,
  { en = '', de = '', before }: { en?: string; de?: string; before?: string } = {}
): string[] {
  const root = mkdtempSync(path.join(tmpdir(), 'freshness-'));
  roots.push(root);
  const write = (file: string, front: string) => {
    mkdirSync(path.join(root, path.dirname(file)), { recursive: true });
    writeFileSync(path.join(root, file), `---\ntitle: A page\n${front}\n---\n${BODY}`);
  };
  let commit = 'abc';
  if (before !== undefined) {
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.test', ...args], {
        cwd: root,
        encoding: 'utf-8',
      }).trim();
    write(EN, `language: en\n${before}`);
    git('init', '-q');
    git('add', '.');
    git('-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'before');
    commit = git('rev-parse', 'HEAD');
  }
  write(EN, `language: en\nproofs:\n  - id: a\n    hash: 0123456789ab\n${en}`);
  write(DE, `language: de\nsourceHash: "${germanHash}"\nsourceCommit: "${commit}"\n${de}`);
  const { errors } = validateTranslationFreshness({
    repoRoot: path.join(root, 'packages/www'),
    changedFiles: [EN],
    languages: ['de'],
  });
  return errors.map((error: { rule: string }) => error.rule);
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const SAME = computeSourceHash({ title: 'A page' }, BODY);

describe('a changed English page and a translation that was not changed', () => {
  it('needs nothing when the translation has the hash of the English text', () => {
    expect(rulesOf(SAME)).toEqual([]);
    expect(rulesOf(SAME, { en: 'order: 3', de: 'order: 3' })).toEqual([]);
  });

  it.each([
    ['a translated field', { en: 'benefit: A new one', de: 'benefit: Der alte' }],
    ['a copied field', { en: 'order: 4', de: 'order: 3' }],
    ['a field that is new in English', { en: 'audience: Teams' }],
    ['a field that is gone in English', { de: 'audience: Teams' }],
  ])('control: %s outside the hash is reported although the hash is the same', (_what, fields) => {
    expect(rulesOf(SAME, fields)).toEqual(['translation-not-updated']);
  });

  describe.each(['audience', 'readerProblem', 'benefit'])('the translated field %s', (field) => {
    const rules = (before: string, en: string, de: string) =>
      rulesOf(SAME, {
        before: `${field}: ${before}`,
        en: `${field}: ${en}`,
        de: `${field}: ${de}`,
      });

    it('needs nothing while the English one is as it was, whatever the translation says', () => {
      expect(rules('Teams', 'Teams', 'Teams')).toEqual([]);
      expect(rules('Teams', 'Teams', 'Gruppen')).toEqual([]);
    });

    it('is looked at when the English one changed, also when both read the same now', () => {
      expect(rules('People', 'Teams', 'Teams')).toEqual(['translation-not-updated']);
      expect(rules('People', 'Teams', 'Leute')).toEqual(['translation-not-updated']);
    });

    it('is looked at when the English page of the translation is not at hand', () => {
      const same = `${field}: Teams`;
      expect(rulesOf(SAME, { en: same, de: same })).toEqual(['translation-not-updated']);
    });
  });

  it.each(['order: 3', 'updatedDate: 2026-01-02', 'cardGrid: true'])(
    'a field that is the same in every language needs nothing when both pages have it: %s',
    (field) => {
      expect(rulesOf(SAME, { before: 'order: 1', en: field, de: field })).toEqual([]);
    }
  );

  it('control: is reported when the English text is another one, or the translation names none', () => {
    expect(rulesOf('0000000000000000')).toEqual([
      'translation-not-updated',
      'translation-source-hash-mismatch',
    ]);
    expect(rulesOf('')).toEqual(['translation-not-updated', 'translation-source-hash-missing']);
  });
});
