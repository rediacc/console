/**
 * The guide "How to start as a small business": one overview and one short page for each EU country.
 *
 * One data file for each country and one template for all, in place of 28 pages in 13 languages (364 texts). The facts,
 * the official links and the day of the check stand once, in `data/business-guide/countries/<slug>.json`, with the
 * English sentences. `data/business-guide/text/<lang>.json` holds only the sentences of the other languages. So a
 * corrected link or a new day is one edit, a new amount is one sentence in each language, and every page answers the
 * same five points. The words around them are `pages.businessGuide` in the catalogs.
 *
 * .ci/rediacc_ci/ops/guide_links.py asks the links of the same files each week. It reports and never changes one.
 */

import { SITE_LOCALES } from '@rediacc/locales';
import { dateTag } from '@rediacc/shared/i18n/types';
import { CAREERS_SEGMENT, careersOn, careersStaticPaths } from '../config/careers-switch';

export const POINTS = ['register', 'where', 'cost', 'tax', 'think'] as const;
export type GuidePoint = (typeof POINTS)[number];

/** The name is the one the office uses itself, so it is not translated. */
export interface GuideLink {
  name: string;
  url: string;
}

interface PointFacts {
  /** False when an official page did not answer it, or not all of it: the page then says so. */
  confirmed: boolean;
  text: string[];
  links: GuideLink[];
}

interface CountryFile {
  code: string;
  /** The day a person or an agent last read the official pages, YYYY-MM-DD. */
  checked: string;
  offices: GuideLink[];
  points: Record<GuidePoint, PointFacts>;
}

export interface GuideCountry extends CountryFile {
  /** The last part of the address: the English name in small letters. */
  slug: string;
}

type Translated = Record<string, Record<GuidePoint, string[]>>;

const nameOf = (path: string) => path.replace(/^.*\/|\.json$/g, '');
const byName = <T>(files: Record<string, T>): Map<string, T> =>
  new Map(Object.entries(files).map(([path, file]) => [nameOf(path), file]));

const COUNTRIES = byName(
  import.meta.glob<CountryFile>('../data/business-guide/countries/*.json', {
    eager: true,
    import: 'default',
  })
);
const TEXTS = byName(
  import.meta.glob<Translated>('../data/business-guide/text/*.json', {
    eager: true,
    import: 'default',
  })
);

export function guideCountries(): GuideCountry[] {
  return [...COUNTRIES].map(([slug, file]) => ({ ...file, slug }));
}

/** Whether the guide has texts in a language. One without any shows the English sentences and says so on the page. */
export const isGuideWritten = (lang: string): boolean => lang === 'en' || TEXTS.has(lang);

/** One country in one language. A gap in a translation stops the build: English on a German page is a defect. */
export function guidePage(lang: string, slug: string): GuideCountry {
  const file = COUNTRIES.get(slug);
  if (!file) throw new Error(`The guide has no country "${slug}"`);
  if (lang === 'en' || !isGuideWritten(lang)) return { ...file, slug };
  const texts = TEXTS.get(lang)?.[slug];
  const points = Object.fromEntries(
    POINTS.map((name) => {
      const text = texts?.[name];
      if (text?.length !== file.points[name].text.length) {
        throw new Error(`The guide for ${slug} has no complete "${name}" in ${lang}`);
      }
      return [name, { ...file.points[name], text }];
    })
  ) as GuideCountry['points'];
  return { ...file, points, slug };
}

export function guideCountryName(lang: string, code: string): string {
  return new Intl.DisplayNames([lang], { type: 'region' }).of(code) ?? code;
}

export function guideDate(lang: string, day: string): string {
  return new Intl.DateTimeFormat(dateTag(lang), { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`)
  );
}

/** The countries in the order of their names in one language. */
export function guideCountryLinks(lang: string): { name: string; href: string }[] {
  return guideCountries()
    .map(({ code, slug }) => ({ name: guideCountryName(lang, code), href: guideHref(lang, slug) }))
    .sort((a, b) => a.name.localeCompare(b.name, lang));
}

/** The oldest check of all countries: the overview must not look newer than its oldest page. */
export function guideOldestCheck(): string {
  return guideCountries()
    .map((c) => c.checked)
    .reduce((oldest, day) => (day < oldest ? day : oldest));
}

/** Under the careers area, so its build switch, sitemap rule and robots rule hold here too. */
const GUIDE_SEGMENT = 'start-a-business';

export function guideHref(lang: string, slug?: string): string {
  const base = `/${lang}/${CAREERS_SEGMENT}/${GUIDE_SEGMENT}`;
  return slug === undefined ? base : `${base}/${slug}`;
}

export const guideStaticPaths = (on: boolean = careersOn()) => careersStaticPaths(on);

export function guideCountryStaticPaths(on: boolean = careersOn()) {
  return on
    ? SITE_LOCALES.flatMap((lang) =>
        guideCountries().map(({ slug }) => ({ params: { lang, country: slug } }))
      )
    : [];
}
