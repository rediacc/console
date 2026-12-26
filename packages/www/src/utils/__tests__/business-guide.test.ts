import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SITE_LOCALES } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';
import { isCareersPath } from '../../config/careers-switch';
import {
  guideCountries,
  guideCountryName,
  guideCountryStaticPaths,
  guideHref,
  guidePage,
  guideStaticPaths,
  isGuideWritten,
  POINTS,
} from '../business-guide';

const src = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const read = (path: string) => readFileSync(src(path), 'utf8');

/** Every country of the EU: a country without a page would look like a closed one. */
const EU = [
  ...['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE'],
  ...['IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE'],
];
/** The digits of a text, whatever its language puts between thousands. */
const numbers = (text: string) =>
  Array.from(
    // Japanese, Chinese and Korean write a month as a number.
    text
      .replace(/\d{1,2}\s?(?=[月월])/g, '')
      // They count in ten thousands, so "2 million" is 200 of them.
      .replace(/([\d,]+)\s?[万만]/g, (_, n: string) => `${Number(n.replaceAll(',', '')) / 100} `)
      .matchAll(/\d+(?:[.,\s\u00a0\u202f']\d{3})*(?:[.,]\d+)?/g),
    ([n]) => n.replace(/\D/g, '')
  ).toSorted((a, b) => a.localeCompare(b));

const everyPoint = () =>
  guideCountries().flatMap((country) =>
    POINTS.map((name) => ({ at: `${country.slug}.${name}`, point: country.points[name] }))
  );

describe('the guide data', () => {
  it('has one page for each EU country', () => {
    expect(new Set(guideCountries().map((c) => c.code))).toEqual(new Set(EU));
    expect(guideCountries()).toHaveLength(EU.length);
  });

  it('answers the same five points, or says that a point is not confirmed', () => {
    for (const country of guideCountries()) {
      expect(Object.keys(country.points), country.slug).toEqual([...POINTS]);
      expect(country.offices.length, country.slug).toBeGreaterThan(0);
    }
    for (const { at, point } of everyPoint()) {
      expect(point.text.length, at).toBeLessThanOrEqual(4);
      // A confirmed point says something, and what is said names its official page.
      expect(point.confirmed && point.text.length === 0, at).toBe(false);
      expect(point.text.length > 0 && point.links.length === 0, at).toBe(false);
    }
  });

  it('carries the day of its last check and only secure links', () => {
    for (const country of guideCountries()) {
      expect(country.checked, country.slug).toMatch(/^20\d\d-[01]\d-[0-3]\d$/);
      const links = [...country.offices, ...POINTS.flatMap((p) => country.points[p].links)];
      for (const { name, url } of links) {
        expect(new URL(url).protocol, url).toBe('https:');
        expect(name.trim(), url).not.toBe('');
      }
    }
  });

  it('gives no advice, no guarantee and nothing about our own program', () => {
    const forbidden =
      /rediacc|you should|we recommend|we advise|guarantee|best (choice|option)|[\u2013\u2014;]/i;
    for (const { at, point } of everyPoint())
      expect(point.text.join(' '), at).not.toMatch(forbidden);
  });
});

/** The sentences of one translated country that are empty, still English, or say another number. */
function wrongSentences(lang: string, { slug, points }: ReturnType<typeof guideCountries>[number]) {
  const page = guidePage(lang, slug);
  const pairs = POINTS.flatMap((name) =>
    points[name].text.map((english, i) => ({ english, text: page.points[name].text[i] }))
  );
  return pairs
    .filter(
      ({ english, text }) =>
        !text.trim() || text === english || String(numbers(text)) !== String(numbers(english))
    )
    .map(({ text }) => `${slug}: ${text}`);
}

describe('a translated page', () => {
  it.each(SITE_LOCALES.filter((lang) => lang !== 'en' && isGuideWritten(lang)))(
    'in %s has every sentence of the English one, with the same numbers',
    (lang) => {
      expect(guideCountries().flatMap((country) => wrongSentences(lang, country))).toEqual([]);
    }
  );
});

describe('a language without the guide', () => {
  it('shows the English sentences and stops no build', () => {
    expect(isGuideWritten('xx')).toBe(false);
    expect(guidePage('xx', 'austria')).toEqual(guidePage('en', 'austria'));
    expect(SITE_LOCALES.filter(isGuideWritten).length).toBeGreaterThanOrEqual(13);
  });
});

describe('the guide routes', () => {
  it('belong to the careers area and its switch', () => {
    expect(guideHref('de')).toBe('/de/work-with-us/start-a-business');
    expect(guideHref('de', 'austria')).toBe('/de/work-with-us/start-a-business/austria');
    expect(isCareersPath(guideHref('de', 'austria'))).toBe(true);
    expect(guideStaticPaths(false)).toEqual([]);
    expect(guideCountryStaticPaths(false)).toEqual([]);
    expect(guideStaticPaths(true)).toHaveLength(SITE_LOCALES.length);
    expect(guideCountryStaticPaths(true)).toHaveLength(SITE_LOCALES.length * EU.length);
  });

  it('name a country in the language of the reader, by the address the portal builds', () => {
    expect(guideCountryName('de', 'AT')).toBe('Österreich');
    // The portal makes the address from the code (private/account web/src/lib/business-guide.ts).
    for (const { code, slug } of guideCountries()) {
      expect(guideCountryName('en', code).toLowerCase()).toBe(slug);
    }
  });

  it('refuse a country without a page', () => {
    expect(() => guidePage('en', 'atlantis')).toThrow('atlantis');
  });
});

describe('the guide pages', () => {
  const PAGES = [
    'pages/[lang]/work-with-us/start-a-business/index.astro',
    'pages/[lang]/work-with-us/start-a-business/[country].astro',
  ] as const;

  it('show the notice before anything else under the title', () => {
    for (const path of PAGES) {
      const page = read(path);
      const notice = page.indexOf('<GuideNotice');
      expect(notice, path).toBeGreaterThan(-1);
      expect(page.slice(page.indexOf('</header>'), notice), path).not.toMatch(/<section|<h2/);
    }
  });

  it('say in the notice: information only, no advice, no guarantee, the law decides, the day, whom to ask', () => {
    const notice = read('components/guide/GuideNotice.astro');
    for (const key of ['title', 'noAdvice', 'law', 'ask', 'checked']) {
      expect(notice).toContain(`\${ns}.notice.${key}`);
    }
    const en = JSON.parse(read('i18n/translations/en.json')).pages.businessGuide.notice;
    expect(en.title).toMatch(/information only/i);
    expect(en.noAdvice).toMatch(/not legal or tax advice.*no guarantee/i);
    expect(en.law).toMatch(/law of your country and your own situation decide/i);
    expect(en.checked).toContain('{{date}}');
  });

  it('exist only as these two templates', () => {
    for (const path of PAGES) expect(existsSync(src(path)), path).toBe(true);
  });
});
