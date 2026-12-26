import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createInstance as createReal } from 'i18next';
import { describe, expect, it } from 'vitest';
import { createInstance as createLite } from '../i18n-lite/i18next';

/**
 * The website's i18next stand-in (i18n-lite/i18next.ts) against the real library, configured the way the shared
 * UI's UiI18nProvider configures it: every key of every portal namespace the islands read, in every locale,
 * with the counts that reach each plural form and the variables the strings name.
 */
const LOCALES = fileURLToPath(
  new URL('../../../../../../private/account/web/src/i18n/locales/', import.meta.url)
);
const NAMESPACES = ['common', 'console', 'aiChat', 'aiTimeline', 'configStorage'] as const;
const COUNTS = [0, 1, 2, 3, 5, 11, 21, 101, 1.5] as const;

function keysOf(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object'
      ? keysOf(v as Record<string, unknown>, `${prefix}${k}.`)
      : [`${prefix}${k}`]
  );
}

/** A key without its plural suffix, as a component asks for it. */
const baseOf = (key: string) => key.replace(/_(zero|one|two|few|many|other)$/, '');

type T = (key: string, options?: Record<string, unknown>) => string;

/** A locale's portal namespaces; a namespace the locale lacks is absent, as loadUiResources leaves it. */
function resourcesOf(lang: string): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const ns of NAMESPACES) {
    const path = `${LOCALES}${lang}/${ns}.json`;
    if (existsSync(path)) out[ns] = JSON.parse(readFileSync(path, 'utf8'));
  }
  return out;
}

/** Every key of a namespace, bare and with variables and counts, the same in both; returns how many keys. */
function compareNamespace(ns: string, bundle: Record<string, unknown>, liteT: T, realT: T): number {
  const keys = new Set(keysOf(bundle).map(baseOf));
  const vars = { name: 'shop', seconds: '4.2', target: undefined };
  for (const key of keys) {
    expect(liteT(key), `${ns}:${key}`).toBe(realT(key));
    expect(liteT(key, vars), `${ns}:${key} vars`).toBe(realT(key, vars));
    for (const count of COUNTS) {
      const opts = { count, ...vars };
      expect(liteT(key, opts), `${ns}:${key} ${count}`).toBe(realT(key, opts));
    }
  }
  const fallback = { defaultValue: 'Fallback {{name}}', name: 'x' };
  expect(liteT('no.such.key', fallback)).toBe(realT('no.such.key', fallback));
  expect(liteT('no.such.key')).toBe(realT('no.such.key'));
  return keys.size;
}

describe('i18n-lite matches i18next for the portal namespaces', () => {
  const langs = readdirSync(LOCALES, { withFileTypes: true }).filter((d) => d.isDirectory());
  for (const { name: lang } of langs) {
    it(lang, () => {
      const resources = resourcesOf(lang);
      const options = {
        lng: lang,
        fallbackLng: 'en',
        ns: [...NAMESPACES],
        defaultNS: 'common',
        resources: { [lang]: resources },
        interpolation: { escapeValue: false },
        initAsync: false,
      };
      const real = createReal();
      real.init(options);
      const lite = createLite().init(options);
      let compared = 0;
      for (const [ns, bundle] of Object.entries(resources)) {
        compared += compareNamespace(
          ns,
          bundle,
          lite.getFixedT(null, ns),
          real.getFixedT(lang, ns)
        );
      }
      expect(lite.t('aiChat:send')).toBe(real.t('aiChat:send'));
      expect(compared).toBeGreaterThan(100);
    });
  }
});
