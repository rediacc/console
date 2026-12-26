import type { TranslationCatalog } from '../translator';
import type { Language } from '../types';

/** One lazily imported catalog: the shape `import('./client/<locale>.json')` resolves to. */
export type CatalogLoader = () => Promise<{ default: TranslationCatalog }>;

/**
 * The client catalogs as a store: every locale is fetched on demand and kept once it arrives.
 *
 * WHY A STORE AND NOT A RECORD. The thirteen slices used to sit in one eager chunk, about
 * 142 KB that every page paid for to read one of them. Here each slice, English too, is a
 * separate chunk behind its own loader, so a page fetches its own locale and nothing else,
 * and a component that asks for a locale not yet fetched re-renders when it lands instead of
 * forcing the whole set up front.
 *
 * `listeners` is the `useSyncExternalStore` contract: `subscribe` registers, `get` is the
 * snapshot, and a catalog's arrival is the one event that changes it.
 */
export function createCatalogStore(loaders: Readonly<Record<Language, CatalogLoader>>) {
  const loaded: Partial<Record<Language, TranslationCatalog>> = {};
  const pending = new Map<Language, Promise<void>>();
  const listeners = new Set<() => void>();

  const load = (lang: Language): Promise<void> => {
    if (loaded[lang]) return Promise.resolve();
    const inFlight = pending.get(lang);
    if (inFlight !== undefined) return inFlight;
    const request = loaders[lang]()
      .then((module) => {
        loaded[lang] = module.default;
        for (const listener of listeners) listener();
      })
      .catch((error: unknown) => {
        // Forget the failed request so the next ask retries.
        pending.delete(lang);
        console.error(`Failed to load the ${lang} client translations`, error);
      });
    pending.set(lang, request);
    return request;
  };

  return {
    load,
    /** The locale of the page, else English. Rejects when neither arrives: the islands then never start, and the server's words stay on the page. */
    loadForPage: async (lang: Language): Promise<void> => {
      await load(lang);
      if (!loaded[lang]) await load('en');
      if (Object.keys(loaded).length === 0) throw new Error(`No client translations for ${lang}`);
    },
    /** What stands in while a locale is on its way: English where it is held, else the locale of the page. */
    standIn: (): TranslationCatalog | undefined => loaded.en ?? Object.values(loaded)[0],
    /** Every locale the loaders know, for the server, which renders all of them. */
    loadAll: (): Promise<void[]> =>
      Promise.all(Object.keys(loaders).map((lang) => load(lang as Language))),
    get: (lang: Language): TranslationCatalog | undefined => loaded[lang],
    /** Every catalog held so far, for the SSR set assertion. */
    all: (): Partial<Record<Language, TranslationCatalog>> => ({ ...loaded }),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
