/**
 * The bundled pages' strings (server picker and offline page) in every open language of
 * the site (packages/locales/site-locales.json). Everything after the picker is the server's own portal, translated there.
 * English is the source; the others are naturalized, not word for word (docs/i18n/CONVENTIONS.md). The texts are
 * `locales/<language>.json`.
 */

import { DEFAULT_LANGUAGE, matchLanguage } from '../../shared/src/i18n/types.js';
import ar from './locales/ar.json' with { type: 'json' };
import bg from './locales/bg.json' with { type: 'json' };
import cs from './locales/cs.json' with { type: 'json' };
import da from './locales/da.json' with { type: 'json' };
import de from './locales/de.json' with { type: 'json' };
import el from './locales/el.json' with { type: 'json' };
import en from './locales/en.json' with { type: 'json' };
import es from './locales/es.json' with { type: 'json' };
import et from './locales/et.json' with { type: 'json' };
import fi from './locales/fi.json' with { type: 'json' };
import fr from './locales/fr.json' with { type: 'json' };
import hr from './locales/hr.json' with { type: 'json' };
import hu from './locales/hu.json' with { type: 'json' };
import id from './locales/id.json' with { type: 'json' };
import it from './locales/it.json' with { type: 'json' };
import ja from './locales/ja.json' with { type: 'json' };
import ko from './locales/ko.json' with { type: 'json' };
import lt from './locales/lt.json' with { type: 'json' };
import lv from './locales/lv.json' with { type: 'json' };
import nl from './locales/nl.json' with { type: 'json' };
import pl from './locales/pl.json' with { type: 'json' };
import pt from './locales/pt.json' with { type: 'json' };
import ro from './locales/ro.json' with { type: 'json' };
import ru from './locales/ru.json' with { type: 'json' };
import sk from './locales/sk.json' with { type: 'json' };
import sl from './locales/sl.json' with { type: 'json' };
import sv from './locales/sv.json' with { type: 'json' };
import th from './locales/th.json' with { type: 'json' };
import tr from './locales/tr.json' with { type: 'json' };
import zh from './locales/zh.json' with { type: 'json' };
import zhHant from './locales/zh-Hant.json' with { type: 'json' };

export const STRING_KEYS = [
  'title',
  'explain',
  'cloudHeading',
  'savedHeading',
  'customHeading',
  'customLabel',
  'connect',
  'checking',
  'remove',
  'errEmpty',
  'errInvalid',
  'errInsecure',
  'errUnreachable',
  'errNotRediacc',
  'errApiVersion',
  'offlineTitle',
  'offlineBody',
  'retry',
  'changeServer',
] as const;

/** One locale's strings, a value for every key in {@link STRING_KEYS}. */
export interface Strings extends Record<(typeof STRING_KEYS)[number], string> {}

/** By language; written with the imports by scripts/gen/gen-locale-list.ts from the list of languages. */
export const STRINGS: Readonly<Record<string, Strings>> = {
  en,
  de,
  es,
  fr,
  ja,
  ar,
  ru,
  tr,
  zh,
  et,
  ko,
  pt,
  it,
  nl,
  pl,
  sv,
  da,
  fi,
  cs,
  sk,
  sl,
  hr,
  hu,
  ro,
  bg,
  el,
  lv,
  lt,
  'zh-Hant': zhHant,
  id,
  th,
};

/** The best locale for a BCP 47 tag list (`navigator.languages`), falling back to English. */
export function pickLocale(
  tags: readonly string[],
  locales: readonly string[] = Object.keys(STRINGS)
): string {
  return matchLanguage(tags.join(','), locales) ?? DEFAULT_LANGUAGE;
}

export function stringsFor(tags: readonly string[]): Strings {
  return STRINGS[pickLocale(tags)] ?? en;
}
