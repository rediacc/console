import { describe, expect, it } from 'vitest';
import {
  type LanguageDuties,
  type LegalLanguageFacts,
  languageLineOf,
  legalLanguageOf,
  mayRelyOnTranslation,
  NO_DUTY,
  problemsOf,
} from '../legal-language.js';

const OPEN = 'en de fr it es'.split(' ');
const TEXTS = { contract: OPEN, information: OPEN, withdrawal: OPEN, button: OPEN };
const READ = {
  law: 'Act 1, Art. 2',
  link: 'https://law.example/1',
  readOn: '2026-12-23',
  proof: 'official',
  onlyIfMarketed: false,
  note: null,
} as const;
const row = (
  privatePeople: Partial<LanguageDuties['privatePeople']>,
  companies: Partial<LanguageDuties['companies']> = {},
  more: Partial<LanguageDuties> = {}
): LanguageDuties => ({
  ...READ,
  privatePeople: { ...NO_DUTY, ...privatePeople },
  companies: { ...NO_DUTY, ...companies },
  ...more,
});
const ask = (duties: LanguageDuties, facts: Partial<LegalLanguageFacts> = {}) =>
  legalLanguageOf({ duties, buyer: 'private', page: 'de', texts: TEXTS, ...facts });
const all = (languages: readonly string[]) => ({
  contract: languages,
  information: languages,
  withdrawal: languages,
  button: languages,
});

describe('without a duty', () => {
  it('English counts, the translation stands beside it, and the button speaks the language of the page', () => {
    expect(ask(row({}))).toEqual({
      contract: 'en',
      information: 'en',
      withdrawal: 'en',
      button: 'de',
      translation: 'de',
      outOfDate: [],
      noText: [],
      unknown: [],
    });
  });

  it('an English page needs no translation', () => {
    expect(ask(row({}), { page: 'en' })).toMatchObject({ contract: 'en', translation: null });
  });
});

describe('with a duty', () => {
  it('the text in the language of the country counts, whatever the page speaks', () => {
    const france = row(all(['fr']));
    expect(ask(france)).toMatchObject({ ...one('fr'), translation: 'de' });
    expect(ask(france, { page: 'fr' })).toMatchObject({ ...one('fr'), translation: null });
    expect(ask(france, { page: 'en' })).toMatchObject({ ...one('fr'), translation: 'en' });
  });

  it('of several languages the one of the page wins, else the first of the row', () => {
    const country = row(all(['nl', 'fr', 'de']));
    expect(ask(country, { page: 'de' })).toMatchObject(one('de'));
    expect(ask(country, { page: 'fr' })).toMatchObject(one('fr'));
    // Dutch has no text yet, so the next language of the row that has one counts.
    expect(ask(country, { page: 'es' })).toMatchObject({ ...one('fr'), noText: [] });
    const texts = Object.fromEntries(Object.keys(TEXTS).map((key) => [key, [...OPEN, 'nl']]));
    expect(ask(country, { page: 'es', texts: texts as typeof TEXTS })).toMatchObject(one('nl'));
  });

  it('for the withdrawal text alone leaves the others English', () => {
    expect(ask(row({ withdrawal: ['fr'] }))).toMatchObject({
      contract: 'en',
      information: 'en',
      withdrawal: 'fr',
      button: 'de',
      translation: 'de',
    });
  });

  it('for private people says nothing to a company', () => {
    const country = row(all(['fr']), { contract: ['it'] });
    expect(ask(country, { buyer: 'company' })).toMatchObject({ contract: 'it', information: 'en' });
  });

  it('in a language without a text is named, and English stands in', () => {
    expect(ask(row(all(['pl'])))).toEqual({
      contract: 'en',
      information: 'en',
      withdrawal: 'en',
      button: 'de',
      translation: 'de',
      outOfDate: [],
      noText: ['contract', 'information', 'withdrawal', 'button'],
      unknown: [],
    });
  });

  it('for one text can lack it alone', () => {
    const texts = { ...TEXTS, contract: ['en'] };
    expect(ask(row(all(['fr'])), { texts })).toMatchObject({
      contract: 'en',
      information: 'fr',
      noText: ['contract'],
    });
  });

  it('that English satisfies too leaves English in place', () => {
    expect(ask(row(all(['en', 'mt'])), { page: 'de' })).toMatchObject(one('en'));
  });

  it('that follows our own advertising begins with a page in that language', () => {
    const country = row(all(['fr', 'da']), {}, { onlyIfMarketed: true });
    expect(ask(country)).toMatchObject(one('fr'));
    const danish = row(all(['da']), {}, { onlyIfMarketed: true });
    expect(ask(danish)).toMatchObject({ contract: 'en', button: 'de', noText: [] });
  });

  it('that nobody could find out is named, and English counts', () => {
    expect(ask(row({ contract: 'unknown' }))).toMatchObject({
      contract: 'en',
      unknown: ['contract'],
      noText: [],
    });
  });
});

describe('the line about the version that counts', () => {
  const line = (duties: LanguageDuties, page: string, buyer: 'private' | 'company' = 'private') =>
    languageLineOf(ask(duties, { page, buyer }), buyer);

  it('stays away where the page itself counts', () => {
    expect(line(row({}), 'en')).toBeNull();
    expect(line(row(all(['fr'])), 'fr')).toBeNull();
  });

  it('names one language and the translation', () => {
    expect(line(row({}), 'de')).toMatchObject({ all: 'en', help: 'de' });
  });

  it('names each document where they differ', () => {
    const country = row({ information: ['fr'], withdrawal: ['fr'] });
    const each = {
      ...{ all: null, contract: 'en', information: 'fr', withdrawal: 'fr' },
      onlyOriginal: { terms: false, order: false },
    };
    expect(line(country, 'fr')).toEqual({ ...each, help: null });
    expect(line(country, 'de')).toEqual({ ...each, help: 'de' });
  });

  it('says that the Terms exist only in English where the law asks for another language that has no archived text', () => {
    const only = (written: string[]) => ({ ...TEXTS, contract: written });
    const france = row(all(['fr']), { contract: ['fr'] });
    const lineOf = (written: string[], page: string, buyer: 'private' | 'company' = 'private') =>
      languageLineOf(ask(france, { page, buyer, texts: only(written) }), buyer);
    expect(lineOf(['en'], 'en')).toMatchObject({
      ...{ all: null, contract: null, information: 'fr', withdrawal: 'fr', help: 'en' },
      onlyOriginal: { terms: true, order: false },
    });
    // The order itself is in French there, and its Terms are not.
    expect(lineOf(['en'], 'fr')).toMatchObject({
      ...{ contract: null, help: null, onlyOriginal: { terms: true } },
    });
    expect(lineOf(['en'], 'de', 'company')).toMatchObject({
      ...{ all: null, contract: null, information: 'en', withdrawal: null, help: 'de' },
    });
    // The archived translation is there: it counts, and the line names it.
    expect(lineOf(['en', 'fr'], 'en')).toMatchObject({
      ...{ all: 'fr', contract: 'fr', help: 'en', onlyOriginal: { terms: false } },
    });
  });

  it('promises no better translation of Terms that it does not speak of', () => {
    const poland = ask(row(all(['pl'])), { page: 'de' });
    expect(mayRelyOnTranslation(poland, 'private', '2026-12-22')).toBe(false);
    expect(mayRelyOnTranslation(ask(row({})), 'private', '2026-12-22')).toBe(true);
  });

  it('does not speak of a withdrawal to a company', () => {
    const country = row({}, { withdrawal: ['fr'] });
    expect(line(country, 'en', 'company')).toBeNull();
    expect(line(country, 'de', 'company')).toMatchObject({ all: 'en', withdrawal: null });
  });
});

describe('a translation that is better for the buyer', () => {
  it('counts for a private person since the Terms say so, and not where the page itself counts', () => {
    const de = { contract: 'en', translation: 'de' };
    expect(mayRelyOnTranslation(de, 'private', '2026-12-22')).toBe(true);
    expect(mayRelyOnTranslation(de, 'private', '2026-12-18')).toBe(false);
    expect(mayRelyOnTranslation(de, 'company', '2026-12-22')).toBe(false);
    expect(mayRelyOnTranslation({ ...de, translation: null }, 'private', '2026-12-22')).toBe(false);
    // Only the order counts in another language here.
    expect(mayRelyOnTranslation({ contract: 'de', translation: 'de' }, 'private', '2027')).toBe(
      false
    );
  });
});

describe('a translation that is out of date', () => {
  const fresh = { contract: TEXTS.button, information: TEXTS.button, withdrawal: TEXTS.button };
  const without = (stale: Partial<LegalLanguageFacts['texts']>) => ({
    upToDate: { ...fresh, button: TEXTS.button, ...stale },
  });

  it('stands beside nothing, and the line says which texts exist in one language only', () => {
    const some = ask(row({}), without({ contract: ['en'] }));
    expect(some).toMatchObject({ translation: 'de', outOfDate: ['contract'] });
    expect(languageLineOf(some, 'private')).toMatchObject({
      ...{ all: 'en', help: 'de' },
      onlyOriginal: { terms: true, order: false },
    });
    expect(mayRelyOnTranslation(some, 'private', '2026-12-22')).toBe(false);
    const none = ask(
      row({}),
      without({ contract: ['en'], information: ['en'], withdrawal: ['en'] })
    );
    expect(none).toMatchObject({
      translation: null,
      outOfDate: ['contract', 'information', 'withdrawal'],
    });
    expect(languageLineOf(none, 'private')).toMatchObject({
      ...{ all: 'en', help: null },
      onlyOriginal: { terms: true, order: true },
    });
  });

  it('speaks of no withdrawal to a company, and of nothing on an English page', () => {
    const stale = without({ withdrawal: ['en'] });
    expect(languageLineOf(ask(row({}), { ...stale, buyer: 'company' }), 'company')).toMatchObject({
      onlyOriginal: { terms: false, order: false },
    });
    expect(ask(row({}), { ...stale, page: 'en' }).outOfDate).toEqual([]);
  });
});

describe('a row', () => {
  it('without its law, its link or its day is refused', () => {
    expect(problemsOf(row(all(['fr'])))).toEqual([]);
    for (const gap of [{ law: null }, { link: null }, { readOn: null }, { link: 'page 3' }]) {
      expect(problemsOf(row(all(['fr']), {}, gap))).not.toEqual([]);
      expect(problemsOf(row({}, {}, gap))).not.toEqual([]);
    }
  });

  it('that says only "unknown" needs none', () => {
    const unknown = { ...NO_DUTY };
    for (const key of Object.keys(unknown) as (keyof typeof unknown)[]) unknown[key] = 'unknown';
    const nothing = { law: null, link: null, readOn: null, proof: 'none' } as const;
    expect(problemsOf(row(unknown, unknown, nothing))).toEqual([]);
  });

  it('with a duty in no language, or in something that is no language, is refused', () => {
    expect(problemsOf(row({ contract: [] }))).not.toEqual([]);
    expect(problemsOf(row({ contract: ['French'] }))).not.toEqual([]);
    expect(problemsOf(row({ contract: ['zh-Hant'] }))).toEqual([]);
  });
});

function one(language: string) {
  return { contract: language, information: language, withdrawal: language, button: language };
}
