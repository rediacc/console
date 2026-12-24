/**
 * The consent texts of rdc live in the shared legal module and hold the exact words the cli.json files carried.
 * English is gone from its cli.json; the 12 translated files still hold the old words, and this test is deleted together with them.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLI_CONSENT_TEXT_NAMES, CLI_CONSENT_TEXTS } from '@rediacc/shared/legal';
import { describe, expect, it } from 'vitest';

const LOCALES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'locales');

const MOVED = {
  cliTermsDeclined: 'errors.terms.declined',
  cliTermsUpcoming: 'errors.terms.upcoming',
  cliContactNotice: 'commands.machine.setup.contactNotice',
  cliContactQuestion: 'commands.machine.setup.contactQuestion',
  cliContactDeclined: 'commands.machine.setup.contactDeclined',
} as const;

function oldText(locale: string, key: string): unknown {
  const catalog: unknown = JSON.parse(
    fs.readFileSync(path.join(LOCALES_DIR, locale, 'cli.json'), 'utf8')
  );
  return key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], catalog);
}

const TRANSLATED = (Object.keys(CLI_CONSENT_TEXTS) as (keyof typeof CLI_CONSENT_TEXTS)[]).filter(
  (locale) => locale !== 'en'
);

describe('the consent texts moved out of cli.json', () => {
  it('covers every text of the list and all 12 translations', () => {
    expect(Object.keys(MOVED)).toEqual([...CLI_CONSENT_TEXT_NAMES]);
    expect(TRANSLATED).toHaveLength(12);
  });

  it.each(TRANSLATED)('%s: every text is byte for byte the old one', (locale) => {
    for (const name of CLI_CONSENT_TEXT_NAMES) {
      const old = oldText(locale, MOVED[name]);
      expect(old, `${locale} ${MOVED[name]}`).toEqual(expect.any(String));
      const bytes = Buffer.from(CLI_CONSENT_TEXTS[locale][name], 'utf8').toString('hex');
      expect(bytes, `${locale} ${name}`).toBe(Buffer.from(old as string, 'utf8').toString('hex'));
    }
  });
});
