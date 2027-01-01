import { globSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { KNOWN_LOCALES, localesOn, SITE_LOCALES, type SiteLocale } from '@rediacc/locales';
import { afterEach, describe, expect, it } from 'vitest';
import { helpStaysEnglish } from '../../../scripts/lib/english-help.js';
import { indexFiles, indexSources } from '../../../scripts/lib/index-sources.js';
import {
  contentPattern,
  HELP_LANGUAGES,
  helpAddresses,
  helpPagesOf,
  isEnglishStandIn,
} from '../help-pages';

const page = (language: string, slug: string) => ({
  id: `${language.toLowerCase()}/${slug}`,
  data: { language },
});
/** The help pages with one planted Polish draft. */
const DOCS = [page('en', 'a'), page('en', 'b'), page('de', 'a'), page('de', 'b'), page('pl', 'a')];
/** The open languages once Polish is open. */
const WITH_POLISH = ['en', 'de', 'pl'] as unknown as SiteLocale[];
const at = (translated: string[]) =>
  helpAddresses(DOCS, WITH_POLISH, translated, () => false)
    .filter(({ lang }) => (lang as string) === 'pl')
    .map(({ slug, doc }) => `${slug} from ${doc.id}`);

let root = '';
afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

describe('a planted help page in a language', () => {
  it('is read in each language that has help pages, and in no other', () => {
    root = mkdtempSync(join(tmpdir(), 'help-pages-'));
    for (const file of ['en/a.md', 'de/a.mdx', 'pl/a.md', 'zh-Hant/a.md', 'no/a.md']) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), '');
    }
    const files = globSync(contentPattern(HELP_LANGUAGES), { cwd: root });
    expect(new Set(files)).toEqual(new Set(['de/a.mdx', 'en/a.md', 'pl/a.md', 'zh-Hant/a.md']));
    for (const code of KNOWN_LOCALES) {
      expect(HELP_LANGUAGES.includes(code as SiteLocale), code).toBe(
        (SITE_LOCALES as readonly string[]).includes(code) &&
          (localesOn('docs') as readonly string[]).includes(code)
      );
    }
  });

  it('gives way to the complete English pages while the help is English for now', () => {
    expect(at(['en', 'de'])).toEqual(['a from en/a', 'b from en/b']);
    expect(helpPagesOf('pl', DOCS, ['en', 'de']).map((doc) => doc.id)).toEqual(['en/a', 'en/b']);
  });

  it('stands alone once the help is open', () => {
    expect(at(['en', 'de', 'pl'])).toEqual(['a from pl/a']);
  });

  it('leaves the generated pages to English, page by page, and no other page', () => {
    const docs = [...DOCS, page('en', 'cli-application'), page('en', 'admin-portal-books')];
    const later = (surfaces: string[]) => (slug: string, language: string) =>
      helpStaysEnglish(slug, language, (code, surface) =>
        code === 'pl' && surfaces.includes(surface) ? 'english-for-now' : 'open'
      );
    const shown = (surfaces: string[]) =>
      helpPagesOf('pl', docs, ['en', 'pl'], later(surfaces)).map((doc) => doc.id);
    expect(shown(['cli', 'operator'])).toEqual([
      'pl/a',
      'en/cli-application',
      'en/admin-portal-books',
    ]);
    expect(shown(['cli'])).toEqual(['pl/a', 'en/cli-application']);
    expect(shown([])).toEqual(['pl/a']);
    const isEnglish = later(['cli', 'operator']);
    expect(isEnglishStandIn('/pl/docs/cli-application', ['en', 'pl'], isEnglish)).toBe(true);
    expect(isEnglishStandIn('/pl/docs/a', ['en', 'pl'], isEnglish)).toBe(false);
    expect(isEnglishStandIn('/en/docs/cli-application', ['en', 'pl'], isEnglish)).toBe(false);
    const list = (folder: string) => (folder === 'en' ? ['a.md', 'cli-application.md'] : ['a.md']);
    expect(indexFiles({ language: 'pl', folder: 'pl' }, list, isEnglish)).toEqual([
      { folder: 'pl', file: 'a.md' },
      { folder: 'en', file: 'cli-application.md' },
    ]);
  });

  it('changes nothing for the languages that have their texts', () => {
    expect(helpAddresses(DOCS, WITH_POLISH, ['en', 'de']).slice(0, 4)).toEqual([
      { lang: 'en', slug: 'a', doc: DOCS[0] },
      { lang: 'en', slug: 'b', doc: DOCS[1] },
      { lang: 'de', slug: 'a', doc: DOCS[2] },
      { lang: 'de', slug: 'b', doc: DOCS[3] },
    ]);
  });
});

describe('what a search engine is told', () => {
  it('leaves an English stand-in out of the sitemap, and nothing else', () => {
    const translated = ['en', 'de'];
    expect(isEnglishStandIn('/pl/docs/a', translated)).toBe(true);
    for (const path of ['/pl/docs', '/pl/docs/', '/pl/pricing', '/de/docs/a', '/en/docs/a', '/']) {
      expect(isEnglishStandIn(path, translated), path).toBe(false);
    }
    for (const lang of SITE_LOCALES.filter((code) => HELP_LANGUAGES.includes(code))) {
      expect(isEnglishStandIn(`/${lang}/docs/a`)).toBe(false);
    }
  });
});

describe('the search index', () => {
  const stage = (later: string[]) => (code: string, surface: string) =>
    code === 'pl' && later.includes(surface) ? 'english-for-now' : 'open';
  const polish = (area: 'docs' | 'blog', later: string[]) =>
    indexSources(area, ['pl', 'en'], stage(later)).at(-1);

  it('has one entry for each open language and none for a hidden folder', () => {
    const languages = indexSources('docs').map(({ language }) => language);
    expect(languages).toHaveLength(SITE_LOCALES.length);
    expect(new Set(languages)).toEqual(new Set(SITE_LOCALES));
  });

  it('is filled from the English help pages until the own ones and the search are open', () => {
    expect(polish('docs', ['docs'])).toEqual({ language: 'pl', folder: 'en' });
    expect(polish('docs', ['search'])).toEqual({ language: 'pl', folder: 'en' });
    expect(polish('docs', [])).toEqual({ language: 'pl', folder: 'pl' });
    expect(polish('blog', ['docs'])).toEqual({ language: 'pl', folder: 'pl' });
    expect(polish('blog', ['blog'])).toEqual({ language: 'pl', folder: 'en' });
  });
});
