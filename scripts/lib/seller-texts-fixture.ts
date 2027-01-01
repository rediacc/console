/**
 * Invented legal texts of an invented seller, for the controls of check 11 of check:ci-terms-version
 * and for packages/www/src/lib/__tests__/seller-texts.test.ts. `XX` is assigned to no country, and
 * no sentence here comes from a real text.
 */
import fs from 'node:fs';
import path from 'node:path';

import { SELLER_TEXT_DOCUMENTS } from '../../packages/www/src/lib/seller-texts.ts';
import type { SellerRules, StringEntry, StringPair } from './seller-texts-check.ts';

export const FIXTURE_COUNTRY = 'XX';

/** A company that cannot be mistaken for a real one, as `./run.sh legal-entity sync` writes a record. */
export const FIXTURE_RECORD = {
  legalName: 'Example Fixture Ltd',
  registryCode: 'FIX 0001',
  registerName: 'Example Register',
  vatNumber: 'XX0000000',
  addressLine1: '1 Example Way',
  addressLine2: 'Example Quarter',
  city: 'Exampletown',
  postalCode: '00000',
  countryCode: FIXTURE_COUNTRY,
  registeredAddress: '1 Example Way, Exampletown',
  facts: { openingHours: '9 to 5', founded: '2099-01-31' },
};

const RULES: SellerRules = {
  fixture: FIXTURE_RECORD,
  facts: ['openingHours', 'founded'],
  record: { registryCode: '^FIX \\d+$', 'facts.founded': '^\\d{4}-\\d{2}-\\d{2}$' },
  statutes: '^\\s*of the Example Act\\b',
};

const TAX_KEY = 'pages.pricing.ui.taxDisclaimer';
const INDEX: Record<string, StringEntry> = {
  'example.tax': {
    file: 'packages/www/src/i18n/translations/{lang}.json',
    apply: 'file',
    key: TAX_KEY,
  },
  'example.heading': {
    file: 'packages/www/src/content/docs/{lang}/dora-provider-sheet.md',
    apply: 'file',
  },
  'example.later': { file: 'a page that does not exist', apply: 'code' },
};

function at(tree: unknown, key: string): string {
  return key
    .split('.')
    .reduce<unknown>((cur, part) => (cur as Record<string, unknown>)[part], tree) as string;
}

function documentText(doc: string, lang: string, dated: boolean): Record<string, unknown> {
  const p = `[${lang}]`;
  if (doc === 'legalInformation') {
    return {
      hero: { title: `${p} Example details` },
      sections: {
        companyDetails: {
          rows: [{ label: `${p} Open`, value: '{{openingHours}}' }],
          notes: [`${p} {{companyName}} was founded on {{founded}}.`],
        },
      },
    };
  }
  return {
    hero: {
      title: `${p} Example ${doc}`,
      effectiveDate: `${p} Effective Date: ${dated ? 'January 1, 2099' : 'not set'}`,
    },
    sections: {
      introduction: {
        id: 'introduction',
        title: `1. ${p} Introduction`,
        content: [
          `${p} {{legalName}} in {{country}} is open {{openingHours}}.`,
          `${p} This invented sentence of ${doc} is long enough to be looked for in every file that the website serves, and it stands in no real text.`,
          `${p} See Section 26 of the <a href="/${lang}/terms-of-service">Terms of Service</a>, and Section 99 of the Example Act.`,
        ],
      },
      usArbitration: {
        id: 'us-arbitration',
        title: `26. ${p} Arbitration`,
        content: [`${p} An invented clause.`],
      },
    },
  };
}

/** Writes `<dir>/XX/`: every document and short sentence in every language of LOCALES, measured against the live texts of ROOT. */
export function writeFixtureTexts(
  dir: string,
  root: string,
  locales: readonly string[],
  dated = false
): void {
  const out = path.join(dir, FIXTURE_COUNTRY);
  // tree-write: safe dir is a mkdtemp directory of the calling test
  fs.mkdirSync(out, { recursive: true });
  const write = (name: string, value: unknown) =>
    // tree-write: safe dir is a mkdtemp directory of the calling test
    fs.writeFileSync(path.join(out, name), `${JSON.stringify(value, null, 2)}\n`);
  write('check.json', RULES);
  write('strings.index.json', INDEX);
  for (const lang of locales) {
    for (const doc of SELLER_TEXT_DOCUMENTS) {
      write(`${doc}.${lang}.json`, documentText(doc, lang, dated));
    }
    const live = (id: string) =>
      fs.readFileSync(path.join(root, INDEX[id].file.replace('{lang}', lang)), 'utf8');
    const heading = live('example.heading')
      .split('\n')
      .find((line) => line.startsWith('## ')) as string;
    const pairs: Record<string, StringPair> = {
      'example.tax': {
        today: at(JSON.parse(live('example.tax')), TAX_KEY),
        new: `[${lang}] An invented tax sentence.`,
      },
      'example.heading': { today: heading, new: `## [${lang}] Example {{openingHours}}` },
      'example.later': { today: null, new: `[${lang}] An invented banner.` },
    };
    write(`strings.${lang}.json`, pairs);
  }
}
