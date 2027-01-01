/**
 * The body for consumer disputes stands on the website and in the Terms with the facts of the one record
 * (packages/shared/src/legal/dispute-bodies.ts), and only while the company is Estonian (Consumer Protection Act § 26).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DISPUTE_BODIES } from '@rediacc/shared/legal';
import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../../i18n/types';
import { legalLanguage } from '../../i18n/utils';

const TEXTS = join(import.meta.dirname, '../../i18n/translations');
/** The languages with Terms of their own. */
const langs = LANGUAGES.filter((lang) => legalLanguage('pages.termsOfService', lang) === lang);

/** The English name stands in the English text only, and the address without its country, which each text writes itself. */
const FACTS = Object.entries(DISPUTE_BODIES.EE)
  .filter(([key]) => key !== 'englishName' && key !== 'open')
  .map(([, fact]) => String(fact).replace(', Estonia', ''));

describe.each(langs)('the Estonian dispute body in %s', (lang) => {
  const { pages } = JSON.parse(readFileSync(join(TEXTS, `${lang}.json`), 'utf8'));
  const terms: string[] = pages.termsOfService.sections.governingLaw.content;
  const row = pages.legalInformation.sections.companyDetails.consumerDisputes;

  it('has its name, contact, website and the place of its rules, in the Terms and on the website', () => {
    for (const text of [
      terms.find((part) => part.includes(DISPUTE_BODIES.EE.name)) ?? '',
      row.value,
    ]) {
      for (const fact of FACTS) {
        expect(text).toContain(fact);
      }
    }
    expect(row.label.length).toBeGreaterThan(3);
  });
});

it('covers every language with Terms', () => expect(langs.length).toBeGreaterThanOrEqual(13));
