import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LEGAL_ENTITY } from '@rediacc/shared/legal/entity.generated';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildOutputs,
  legalLocales,
  loadSources,
  renderDocumentsTs,
} from '../../../../../scripts/gen/gen-legal.ts';
import { apply, preview } from '../../../../../scripts/gen/seller-texts.ts';
import {
  namesCatalogSeller,
  recordProblems,
  referencesIn,
  sellerTextFindings,
} from '../../../../../scripts/lib/seller-texts-check.ts';
import {
  FIXTURE_COUNTRY,
  FIXTURE_RECORD,
  writeFixtureTexts,
} from '../../../../../scripts/lib/seller-texts-fixture.ts';
import { interpolateTree, legalTokens } from '../../utils/legal-tokens';
import { sellerTokens } from '../../utils/seller-tokens';
import { ownCompanyDetails } from '../own-company-details';
import {
  activeSellerText,
  hasEffectiveDate,
  SELLER_TEXT_DOCUMENTS,
  sellerString,
  sellerTextCountry,
} from '../seller-texts';

const root = path.resolve(import.meta.dirname, '../../../../..');
/** The languages with legal texts of their own. */
const LEGAL = legalLocales(root);
const dirs: string[] = [];
function tmp(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seller-texts-test-'));
  dirs.push(dir);
  return dir;
}
/** A folder with the invented texts of the invented country, in every site language. */
function texts(dated: boolean): string {
  const dir = tmp();
  writeFixtureTexts(dir, root, LEGAL, dated);
  return dir;
}
afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('the selector', () => {
  it('uses the catalog texts for the committed company record, without opening a file', () => {
    const read = vi.spyOn(fs, 'readFileSync');
    const look = vi.spyOn(fs, 'existsSync');
    for (const doc of SELLER_TEXT_DOCUMENTS) {
      expect(activeSellerText(LEGAL_ENTITY, doc, 'en')).toBeUndefined();
    }
    expect(read).not.toHaveBeenCalled();
    expect(look).not.toHaveBeenCalled();
  });

  it('asks for own texts for every other country and refuses a code it cannot read', () => {
    expect(sellerTextCountry('EE')).toBeUndefined();
    expect(sellerTextCountry(FIXTURE_COUNTRY)).toBe(FIXTURE_COUNTRY);
    for (const code of ['ee', 'xx', 'E', '']) expect(() => sellerTextCountry(code)).toThrow(/code/);
  });

  it.each(LEGAL)('gives a record of another country its own text in %s', (lang) => {
    const text = activeSellerText(FIXTURE_RECORD, 'termsOfService', lang, texts(true));
    expect(sellerString(text as never, 'hero.title')).toBe(`[${lang}] Example termsOfService`);
  });

  it('refuses a text without a date and a file that is missing', () => {
    const dir = texts(false);
    expect(() => activeSellerText(FIXTURE_RECORD, 'termsOfService', 'en', dir)).toThrow(
      /no effective date/
    );
    expect(() => activeSellerText(FIXTURE_RECORD, 'termsOfService', 'xx', dir)).toThrow(
      /does not exist/
    );
  });

  it('reads a date in any script of digits', () => {
    expect(hasEffectiveDate({ hero: { effectiveDate: 'Effective Date: not set' } })).toBe(false);
    expect(hasEffectiveDate({ hero: { effectiveDate: 'تاريخ السريان: ٢٠٩٩' } })).toBe(true);
  });
});

describe('the tokens', () => {
  it('adds nothing for a record without facts', () => {
    expect(sellerTokens(LEGAL_ENTITY, 'en')).toEqual({});
    expect(legalTokens('en')).not.toHaveProperty('openingHours');
  });

  it('gives each fact under its name, a date as the language writes it', () => {
    expect(sellerTokens(FIXTURE_RECORD, 'de')).toEqual({
      openingHours: '9 to 5',
      founded: '31. Januar 2099',
    });
    expect(legalTokens('en', FIXTURE_RECORD).legalName).toBe(FIXTURE_RECORD.legalName);
  });

  it('refuses an unknown token only when asked to', () => {
    expect(interpolateTree('{{openingHours}}', {})).toBe('{{openingHours}}');
    expect(() => interpolateTree({ a: ['{{openingHours}}'] }, {}, true)).toThrow(/openingHours/);
    const noVat = { vatNumber: undefined } as unknown as Record<string, string>;
    expect(() => interpolateTree('{{vatNumber}}', noVat, true)).toThrow(/vatNumber/);
  });
});

describe('the company details page', () => {
  it('keeps the catalog text for the committed record', () => {
    expect(ownCompanyDetails('en')).toBeUndefined();
  });

  it('adds the rows and notes of the own text, every token filled', () => {
    const own = ownCompanyDetails('de', FIXTURE_RECORD, texts(true));
    expect(own?.rows).toEqual([{ label: '[de] Open', value: '9 to 5' }]);
    expect(own?.notes).toEqual(['[de] Example Fixture Ltd was founded on 31. Januar 2099.']);
    expect(own?.address).toBe('1 Example Way, Exampletown, XX');
  });
});

describe('the archive', () => {
  const src = () => loadSources(root);
  const version = {
    version: '2099-01-01',
    effective: '2099-01-01',
    material: true,
    seller: FIXTURE_COUNTRY,
  };
  const entity = FIXTURE_RECORD as unknown as Record<string, string>;

  it('refuses a record of another country while the newest version is of the catalog text', () => {
    expect(() => buildOutputs({ ...src(), entity })).toThrow(
      /add a version entry with "seller": "XX"/
    );
  });

  it('refuses a version marked for a seller the record does not name', () => {
    const sources = src();
    sources.manifest.documents['terms-of-service'].versions.push({ ...version });
    expect(() => buildOutputs(sources)).toThrow(/marked "seller": "XX" but the company record/);
  });

  it('refuses a marked version whose text is not in the repository', () => {
    const sources = src();
    for (const doc of Object.values(sources.manifest.documents)) doc.versions.push({ ...version });
    expect(() => buildOutputs({ ...sources, entity })).toThrow(/does not exist/);
  });

  it('writes the seller of a version only where there is one', () => {
    const manifest = src().manifest;
    expect(renderDocumentsTs(manifest, '')).not.toContain('seller');
    manifest.documents['terms-of-service'].versions[0].seller = FIXTURE_COUNTRY;
    expect(renderDocumentsTs(manifest, '')).toContain("seller: 'XX'");
  });
});

describe('the hand tools', () => {
  it('previews every document outside the repository only', () => {
    const from = texts(false);
    const files = preview(root, from, FIXTURE_RECORD, tmp());
    expect(files).toHaveLength(9);
    for (const file of files) expect(fs.readFileSync(file, 'utf8')).not.toContain('{{');
    expect(() => preview(root, from, FIXTURE_RECORD, path.join(root, 'packages'))).toThrow(
      /outside the repository/
    );
  });

  it('applies nothing while the catalog texts are in force or the record lacks a fact', () => {
    expect(() => apply(root, texts(true))).toThrow(/stay as they are/);
    const bare = { ...FIXTURE_RECORD, facts: { openingHours: '9 to 5' } };
    expect(() => apply(root, texts(true), bare)).toThrow(/the fact founded is missing/);
  });

  it('puts documents and short sentences in place in every language', () => {
    const { files, left, problems } = apply(root, texts(true), FIXTURE_RECORD);
    expect(problems).toEqual([]);
    expect(left).toEqual(['example.later (code): a page that does not exist']);
    for (const lang of LEGAL) {
      const terms = `packages/www/src/i18n/seller-texts/XX/termsOfService.${lang}.json`;
      expect(files.get(terms)).toContain(`[${lang}] Example termsOfService`);
      const catalog = JSON.parse(
        files.get(`packages/www/src/i18n/translations/${lang}.json`) as string
      );
      expect(catalog.pages.pricing.ui.taxDisclaimer).toBe(`[${lang}] An invented tax sentence.`);
      expect(files.get(`packages/www/src/content/docs/${lang}/dora-provider-sheet.md`)).toContain(
        `## [${lang}] Example 9 to 5`
      );
    }
  });

  it('refuses a document without its effective date', () => {
    expect(apply(root, texts(false), FIXTURE_RECORD).problems).toContain(
      'termsOfService.ja.json has no effective date'
    );
  });
});

describe('the check', { timeout: 60_000 }, () => {
  it('finds complete texts clean in every language', () => {
    const verdict = sellerTextFindings(root, {
      locales: LEGAL,
      entity: LEGAL_ENTITY,
      siteOrigin: 'https://www.example.invalid',
      privateDir: texts(false),
    });
    expect(verdict).toEqual({ findings: [], privateFindings: [], notes: [] });
  });

  it('names the fields of an incomplete record and no value', () => {
    const rules = { fixture: FIXTURE_RECORD, facts: ['a'], record: { city: '^Z' }, statutes: '^$' };
    expect(recordProblems(FIXTURE_RECORD, rules)).toEqual([
      'the fact a is missing',
      'city does not have the form this country asks for',
    ]);
  });

  it('knows the city of the catalog texts from the Japanese word for clustering', () => {
    expect(namesCatalogSeller('タリンの裁判所')).toBe(true);
    expect(namesCatalogSeller('クラスタリング')).toBe(false);
  });

  it('reads references, their document and their paragraph', () => {
    const statutes = /^\s*of the Example Act\b/;
    expect(
      referencesIn(
        'See Sections 18, 19(2) and 21 of the Terms of Service.',
        'refundPolicy',
        statutes
      )
    ).toEqual([
      { target: 'termsOfService', section: '18' },
      { target: 'termsOfService', section: '19', paragraph: '2' },
      { target: 'termsOfService', section: '21' },
    ]);
    expect(referencesIn('Section 5 of the Example Act', 'termsOfService', statutes)).toEqual([]);
  });
});
