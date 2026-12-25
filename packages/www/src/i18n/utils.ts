import { hasLegalBranch, type LegalBranch, withEnglishLegal } from './legal-branches';
import arTranslations from './translations/ar.json';
import bgTranslations from './translations/bg.json';
import csTranslations from './translations/cs.json';
import daTranslations from './translations/da.json';
import deTranslations from './translations/de.json';
import elTranslations from './translations/el.json';
import enTranslations from './translations/en.json';
import esTranslations from './translations/es.json';
import etTranslations from './translations/et.json';
import fiTranslations from './translations/fi.json';
import frTranslations from './translations/fr.json';
import hrTranslations from './translations/hr.json';
import huTranslations from './translations/hu.json';
import idTranslations from './translations/id.json';
import itTranslations from './translations/it.json';
import jaTranslations from './translations/ja.json';
import koTranslations from './translations/ko.json';
import ltTranslations from './translations/lt.json';
import lvTranslations from './translations/lv.json';
import nlTranslations from './translations/nl.json';
import plTranslations from './translations/pl.json';
import ptTranslations from './translations/pt.json';
import roTranslations from './translations/ro.json';
import ruTranslations from './translations/ru.json';
import skTranslations from './translations/sk.json';
import slTranslations from './translations/sl.json';
import svTranslations from './translations/sv.json';
import thTranslations from './translations/th.json';
import trTranslations from './translations/tr.json';
import zhTranslations from './translations/zh.json';
import zhHantTranslations from './translations/zh-Hant.json';
import { createTranslatorFrom, type TranslationCatalog } from './translator';
import type { Language } from './types';

/**
 * The FULL catalogs of the open languages, for server-side callers only.
 *
 * These static imports are load-bearing beyond loading data: they are the reason
 * deleting `src/i18n/translations/<locale>.json` is a build error rather than a silent
 * shipping of English. Three i18n gates (completeness, placeholders, value-types) cannot
 * see a missing FILE at all, so do not replace them with a glob or a dynamic import.
 *
 * Nothing that reaches a React island may import this module. The client path is
 * `react.ts`, which reads the generated slices in `src/i18n/client/`. Importing this from
 * an island puts every catalog into the shared vendor chunk that every page loads,
 * which cost 6.7 MB of JavaScript on every route until 2026-08.
 */
const translations: Record<Language, TranslationCatalog> = {
  en: enTranslations,
  de: deTranslations,
  es: esTranslations,
  fr: frTranslations,
  ja: jaTranslations,
  ar: arTranslations,
  ru: ruTranslations,
  tr: trTranslations,
  zh: zhTranslations,
  et: etTranslations,
  it: itTranslations,
  ko: koTranslations,
  pt: ptTranslations,
  nl: nlTranslations,
  pl: plTranslations,
  sv: svTranslations,
  da: daTranslations,
  fi: fiTranslations,
  cs: csTranslations,
  sk: skTranslations,
  sl: slTranslations,
  hr: hrTranslations,
  hu: huTranslations,
  ro: roTranslations,
  bg: bgTranslations,
  el: elTranslations,
  lv: lvTranslations,
  lt: ltTranslations,
  'zh-Hant': zhHantTranslations,
  id: idTranslations,
  th: thTranslations,
};

/** The catalogs with the English legal text where a language has none yet. */
const shown = Object.fromEntries(
  Object.entries(translations).map(([lang, catalog]) => [
    lang,
    withEnglishLegal(catalog, enTranslations),
  ])
) as Record<Language, TranslationCatalog>;

/** The language in which a page shows this legal text: its own, or English while the language has none. */
export const legalLanguage = (branch: LegalBranch, lang: Language): Language =>
  hasLegalBranch(translations[lang], branch) ? lang : 'en';

/**
 * Create a translation function bound to a specific language
 * Useful for Astro pages and server-side code
 */
export function createTranslator(lang: Language = 'en') {
  return createTranslatorFrom(shown, lang);
}
