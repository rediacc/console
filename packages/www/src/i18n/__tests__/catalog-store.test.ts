import { SITE_LOCALES } from '@rediacc/locales';
import { describe, expect, it, vi } from 'vitest';
import { type CatalogLoader, createCatalogStore } from '../react/catalog-store';
import type { Language } from '../types';

const LOCALES = SITE_LOCALES;

describe('the locale set the store tests iterate', () => {
  it('is pinned, so a shrunken export cannot quietly weaken the per-locale assertions', () => {
    expect(LOCALES).toContain('en');
    expect(LOCALES.length).toBeGreaterThanOrEqual(13);
  });
});

function loaders(overrides: Partial<Record<(typeof LOCALES)[number], CatalogLoader>> = {}) {
  const calls: string[] = [];
  const map = Object.fromEntries(
    LOCALES.map((lang) => [
      lang,
      overrides[lang] ??
        (() => {
          calls.push(lang);
          return Promise.resolve({ default: { greeting: `hello-${lang}` } });
        }),
    ])
  ) as Record<(typeof LOCALES)[number], CatalogLoader>;
  return { map, calls };
}

describe('createCatalogStore', () => {
  it('holds nothing from the start, English neither', () => {
    const { map, calls } = loaders();
    const store = createCatalogStore(map);
    for (const lang of LOCALES) expect(store.get(lang)).toBeUndefined();
    expect(store.standIn()).toBeUndefined();
    expect(calls).toEqual([]);
  });

  it('fetches only the locale asked for, once, and notifies subscribers', async () => {
    const { map, calls } = loaders();
    const store = createCatalogStore(map);
    const listener = vi.fn();
    store.subscribe(listener);

    await Promise.all([store.load('de'), store.load('de')]);
    await store.load('de');

    expect(calls).toEqual(['de']);
    expect(store.get('de')).toEqual({ greeting: 'hello-de' });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('gives a page its own locale and nothing more', async () => {
    const { map, calls } = loaders();
    const store = createCatalogStore(map);
    await store.loadForPage('de');
    expect(calls).toEqual(['de']);
    expect(store.standIn()).toEqual({ greeting: 'hello-de' });
  });

  it('gives it English when its own does not arrive, and rejects when neither does', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const gone = () => Promise.reject(new Error('offline'));
    const store = createCatalogStore(loaders({ de: gone }).map);
    await store.loadForPage('de');
    expect(store.get('de')).toBeUndefined();
    expect(store.standIn()).toEqual({ greeting: 'hello-en' });
    await expect(
      createCatalogStore(loaders({ de: gone, en: gone }).map).loadForPage('de')
    ).rejects.toThrow('de');
    errors.mockRestore();
  });

  it('loadAll fetches every locale', async () => {
    const { map, calls } = loaders();
    const store = createCatalogStore(map);
    await store.loadAll();
    const byCode = (a: string, b: string) => a.localeCompare(b);
    expect(calls.toSorted(byCode)).toEqual(LOCALES.toSorted(byCode));
    expect(Object.keys(store.all()).toSorted(byCode)).toEqual(LOCALES.toSorted(byCode));
  });

  it('forgets a failed fetch so the next ask retries', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    let attempts = 0;
    const { map } = loaders({
      ja: () => {
        attempts += 1;
        return attempts === 1
          ? Promise.reject(new Error('offline'))
          : Promise.resolve({ default: { greeting: 'konnichiwa' } });
      },
    });
    const store = createCatalogStore(map);

    await store.load('ja');
    expect(store.get('ja')).toBeUndefined();
    expect(errors).toHaveBeenCalledTimes(1);

    await store.load('ja' as Language);
    expect(store.get('ja')).toEqual({ greeting: 'konnichiwa' });
    errors.mockRestore();
  });

  it('stops notifying a listener once it unsubscribes', async () => {
    const { map } = loaders();
    const store = createCatalogStore(map);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    unsubscribe();
    await store.load('fr');
    expect(listener).not.toHaveBeenCalled();
  });
});
