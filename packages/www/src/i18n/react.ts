import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { resolveClientCatalogs } from './client-catalogs';
import { languageOfPage } from './language-utils';
import { createCatalogStore } from './react/catalog-store';
import { createTranslatorFrom, type TranslationCatalog } from './translator';
import type { Language } from './types';

/**
 * The catalogs every route draws on: `src/i18n/client/<locale>.json`, generated and
 * committed by `packages/www/scripts/generate-client-i18n.ts`.
 *
 * They hold only the keys reachable from the islands `BaseLayout` hydrates on every page,
 * about 219 leaves and 10-16 KB per locale, against 9.28 MB for the full set. Before the
 * client split, `useTranslation` reached `utils.ts` and its thirteen static imports, and an
 * English visitor downloaded Korean, Arabic, Russian and Japanese marketing copy to read the
 * homepage: 6,708,716 bytes in one asset, 89.5% of the page.
 *
 * ONE LOCALE PER PAGE, NOT THIRTEEN. The slices were once one eager glob, a 142,457 B chunk
 * that pushed the homepage to 516,318 B against the 500,000 B budget of
 * check:ci-client-bundle-budget while every visitor read exactly one of them. Now every
 * locale, English included, is a member of the keyed map below, so a page fetches its own
 * slice and nothing else. The gate charges such a map at its largest member, which is the
 * honest cost of a choice a visitor makes once.
 *
 * EVERY ISLAND GETS `lang` FROM ITS PAGE. There is no English slice on /de/ to hydrate
 * against, so an island that server-rendered English there would be a mismatch: the prop is
 * required in each of them, and nothing reads the locale from `window` while it renders.
 */
const catalogs = createCatalogStore({
  ar: () => import('./client/ar.json'),
  bg: () => import('./client/bg.json'),
  cs: () => import('./client/cs.json'),
  da: () => import('./client/da.json'),
  de: () => import('./client/de.json'),
  el: () => import('./client/el.json'),
  en: () => import('./client/en.json'),
  es: () => import('./client/es.json'),
  et: () => import('./client/et.json'),
  fi: () => import('./client/fi.json'),
  fr: () => import('./client/fr.json'),
  hr: () => import('./client/hr.json'),
  hu: () => import('./client/hu.json'),
  id: () => import('./client/id.json'),
  it: () => import('./client/it.json'),
  ja: () => import('./client/ja.json'),
  ko: () => import('./client/ko.json'),
  lt: () => import('./client/lt.json'),
  lv: () => import('./client/lv.json'),
  nl: () => import('./client/nl.json'),
  pl: () => import('./client/pl.json'),
  pt: () => import('./client/pt.json'),
  ro: () => import('./client/ro.json'),
  ru: () => import('./client/ru.json'),
  sk: () => import('./client/sk.json'),
  sl: () => import('./client/sl.json'),
  sv: () => import('./client/sv.json'),
  th: () => import('./client/th.json'),
  tr: () => import('./client/tr.json'),
  zh: () => import('./client/zh.json'),
  'zh-Hant': () => import('./client/zh-Hant.json'),
});

/*
 * Loaded BEFORE any island renders, through top-level await: every island that translates
 * imports this module, so none evaluates, and none hydrates, until its page's slice is in
 * hand. That is what keeps first paint free of raw keys and of a hydration mismatch. A
 * language switch is a full navigation (no page renders `<ClientRouter />`, see
 * BaseLayout), so the next page evaluates this again for its own locale.
 *
 * The server holds every slice, because one build renders all thirteen locales, and checks
 * the set against `@rediacc/locales` so a missing or extra slice still fails the build.
 */
if (typeof window === 'undefined') {
  await catalogs.loadAll();
  resolveClientCatalogs(
    Object.fromEntries(
      Object.entries(catalogs.all()).map(([lang, catalog]) => [`./client/${lang}.json`, catalog])
    ),
    'client'
  );
} else {
  await catalogs.loadForPage(languageOfPage(document));
}

/**
 * React hook for using translations in React components.
 *
 * The page's own locale is always in hand (see above), so on every first render, server or
 * hydration, the translator reads the requested catalog synchronously. Any other locale, such
 * as a `lang` prop that names a different language, renders the one of the page for the
 * frame it takes to fetch, then re-renders through the store subscription.
 */
export function useTranslation(lang: Language = 'en') {
  const catalog = useSyncExternalStore(
    catalogs.subscribe,
    () => catalogs.get(lang),
    () => catalogs.get(lang)
  );

  useEffect(() => {
    if (!catalog) void catalogs.load(lang);
  }, [catalog, lang]);

  return useMemo(
    () =>
      createTranslatorFrom(
        { [lang]: catalog ?? catalogs.standIn() ?? {} } as Record<Language, TranslationCatalog>,
        lang
      ),
    [catalog, lang]
  );
}
