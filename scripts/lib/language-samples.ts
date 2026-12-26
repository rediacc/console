/**
 * One correct sentence for each open language, for the controls of the checks that refuse a locale tree with a language
 * missing. The first 13 stand in those checks, because their planted defects are built from them; the later languages
 * come from `scripts/data/language-samples.json`, so opening one changes no control.
 */
import { readFileSync } from 'node:fs';
import { SITE_LOCALES } from '@rediacc/locales';

// Read, not imported: check:ci-gate-tree-writes parses every file that a gate imports as TypeScript.
const samples = JSON.parse(
  readFileSync(new URL('../data/language-samples.json', import.meta.url), 'utf8')
) as Record<string, Partial<Record<Sample, string>>>;

export type Sample = 'choose' | 'empty';

export function withLaterLanguages(
  sample: Sample,
  first: Readonly<Record<string, string>>
): Record<string, string> {
  return Object.fromEntries(
    SITE_LOCALES.map((code) => {
      const text = first[code] ?? samples[code]?.[sample];
      if (text === undefined) {
        throw new Error(`${code} has no sample; add one to scripts/data/language-samples.json`);
      }
      return [code, text];
    })
  );
}
