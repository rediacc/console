/**
 * The catalogs that hold translated texts beside their English: the website, the portal and the mails of the account server.
 * A check that compares a translation with its English reads them from here, so all of them cover the same files.
 */
import fs from 'node:fs';
import path from 'node:path';
import { isSiteLocale, NON_ENGLISH_LOCALES } from '@rediacc/locales';
import { REPO_ROOT } from './repo-root.js';
import { submodulePath } from './submodule-presence.js';

export const SOURCE_LOCALE = 'en';

/** `flat` sets keep one JSON per locale (www/ja.json), `dir` sets a directory per locale of JSON files (account-web/ja/common.json). */
export interface LocaleSet {
  name: string;
  dir: string;
  layout: 'flat' | 'dir';
  /** The `.git` entry of the private submodule the set lives in; absent for in-tree sets. */
  submoduleMarker?: string;
}

export const LOCALE_SETS: LocaleSet[] = [
  { name: 'www', dir: path.join(REPO_ROOT, 'packages/www/src/i18n/translations'), layout: 'flat' },
  {
    name: 'account-web',
    dir: submodulePath('private/account/web/src/i18n/locales'),
    layout: 'dir',
    submoduleMarker: submodulePath('private/account/.git'),
  },
  {
    name: 'account-emails',
    dir: submodulePath('private/account/src/i18n/locales'),
    layout: 'dir',
    submoduleMarker: submodulePath('private/account/.git'),
  },
];

/** Every text of a catalog by its dotted key. */
export function flattenTexts(
  node: unknown,
  prefix = '',
  out: Record<string, string> = {}
): Record<string, string> {
  if (typeof node === 'string') out[prefix] = node;
  else if (node && typeof node === 'object')
    for (const [k, v] of Object.entries(node as Record<string, unknown>))
      flattenTexts(v, prefix ? `${prefix}.${k}` : k, out);
  return out;
}

export function loadLocale(set: LocaleSet, locale: string): Record<string, string> {
  const read = (file: string): unknown => JSON.parse(fs.readFileSync(file, 'utf-8'));
  if (set.layout === 'flat') return flattenTexts(read(path.join(set.dir, `${locale}.json`)));
  const out: Record<string, string> = {};
  const dir = path.join(set.dir, locale);
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json')))
    flattenTexts(read(path.join(dir, f)), f.replace(/\.json$/, ''), out);
  return out;
}

/** The refusal of a set that lost languages: a comparison with English would cover fewer texts and still report them clean. Throws the message. */
export function assertAllLanguages(set: string, translated: number): void {
  if (translated < NON_ENGLISH_LOCALES.length) {
    throw new Error(
      `VACUOUS: [${set}] holds ${translated} translated language(s), floor ${NON_ENGLISH_LOCALES.length}`
    );
  }
}

/** The languages of a set without English; throws when one of the languages of the site is not there. */
export function translatedLocales(set: LocaleSet): string[] {
  // A dot file is a hash table beside the languages, not a language.
  const names = fs.readdirSync(set.dir).filter((n) => !n.startsWith('.'));
  const locales = (
    set.layout === 'flat'
      ? names
          .filter((f) => f.endsWith('.json') && f !== `${SOURCE_LOCALE}.json`)
          .map((f) => f.slice(0, -5))
      : names.filter((n) => n !== SOURCE_LOCALE && fs.statSync(path.join(set.dir, n)).isDirectory())
  ).sort();
  // A hidden language may have files already: it is compared as well, and stands in for no open one.
  assertAllLanguages(set.name, locales.filter(isSiteLocale).length);
  return locales;
}
