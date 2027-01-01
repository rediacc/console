/**
 * The website's stand-in for `i18next` (astro.config.mjs aliases the bare specifier here): the shared UI package
 * (@rediacc/account-ui, its i18n.tsx) creates ONE instance per island with the page's portal strings and reads
 * them back through `useTranslation`. The real library is 49,634 B in the hero player's chunk
 * (check:ci-client-bundle-budget, 2026-12-13), and the islands use a small part of it.
 *
 * What it keeps, to the letter of i18next 26 for the options UiI18nProvider sets (one language, no fallback
 * resources, `escapeValue: false`): `ns:key` and the hook's namespace, nested and dotted keys (getPath, then
 * deepFind), plurals by Intl.PluralRules with the `_zero` lookup at count 0, `defaultValue`, `{{var}}` and
 * `{{- var}}` with dotted paths (a missing variable stays as written, one passed as undefined becomes empty),
 * the key itself when nothing is found, and the object sentence when a key names a branch. Nesting (a
 * dollar-sign t call inside a value), formatters (`{{x, number}}`) and contexts are not supported: the portal namespaces use none
 * (src/components/live/__tests__/i18n-lite.test.ts compares every key of every locale with the real library).
 */

type Resources = Partial<Record<string, Partial<Record<string, Record<string, unknown>>>>>;
export type TOptions = Record<string, unknown> & { count?: unknown; defaultValue?: unknown };
export type TFunction = (key: string, options?: TOptions) => string;

interface InitOptions {
  lng?: string;
  defaultNS?: string;
  resources?: Resources;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * i18next's key walk: `.` separates levels, and a level's own key may hold dots (a flat `a.b` beside nested
 * ones), so each prefix of the remaining segments is tried, shortest first.
 */
function find(obj: unknown, tokens: readonly string[]): unknown {
  if (tokens.length === 0) return obj;
  if (!isRecord(obj)) return undefined;
  for (let j = 1; j <= tokens.length; j++) {
    const key = tokens.slice(0, j).join('.');
    if (!Object.hasOwn(obj, key)) continue;
    const found = find(obj[key], tokens.slice(j));
    if (found !== undefined) return found;
  }
  return undefined;
}

const DEFAULT_LANGUAGE = 'en';
const DEFAULT_NAMESPACE = 'translation';
const VAR = /\{\{-?(.+?)\}\}/g;

/** `{{var}}` and `{{- var}}`: a missing variable stays as written, one passed as undefined becomes empty. */
function interpolate(text: string, options: TOptions): string {
  return text.replace(VAR, (match, name: string) => {
    const variable = name.trim();
    const value = find(options, variable.split('.'));
    if (value === undefined) return Object.hasOwn(options, variable) ? '' : match;
    return typeof value === 'string' ? value : String(value);
  });
}

export class LiteI18n {
  language = 'en';
  options: InitOptions = {};
  private resources: Resources = {};
  private defaultNS = 'translation';
  private rules: Intl.PluralRules | undefined;

  use(_plugin: unknown): this {
    return this;
  }

  init(options: InitOptions): this {
    this.options = options;
    this.language = options.lng ?? DEFAULT_LANGUAGE;
    this.resources = options.resources ?? {};
    this.defaultNS = options.defaultNS ?? DEFAULT_NAMESPACE;
    return this;
  }

  /** `t` bound to a namespace, as react-i18next's hook hands it out. */
  getFixedT(_lng: string | null, ns?: string): TFunction {
    const fixed = ns ?? this.defaultNS;
    return (key, options) => this.t(key, { ...options, ns: options?.ns ?? fixed });
  }

  /** The keys tried, first to last: `_zero` at count 0, the plural form, the key itself. */
  private candidatesOf(key: string, count: unknown): string[] {
    if (count === undefined || typeof count === 'string') return [key];
    const n = Number(count);
    this.rules ??= new Intl.PluralRules(this.language);
    const forms = [`${key}_${this.rules.select(n)}`, key];
    return n === 0 ? [`${key}_zero`, ...forms] : forms;
  }

  private resolve(ns: string, key: string, count: unknown): unknown {
    const bundle = this.resources[this.language]?.[ns];
    for (const candidate of this.candidatesOf(key, count)) {
      const found = find(bundle, candidate.split('.'));
      if (found !== undefined && found !== null) return found;
    }
    return undefined;
  }

  t(rawKey: string, options: TOptions = {}): string {
    const colon = rawKey.indexOf(':');
    const ns = colon > 0 ? rawKey.slice(0, colon) : String(options.ns ?? this.defaultNS);
    const key = colon > 0 ? rawKey.slice(colon + 1) : rawKey;
    const found = this.resolve(ns, key, options.count);
    if (isRecord(found)) {
      return `key '${key} (${this.language})' returned an object instead of string.`;
    }
    const res = found ?? ('defaultValue' in options ? options.defaultValue : undefined) ?? key;
    return typeof res === 'string' ? interpolate(res, options) : String(res);
  }
}

export function createInstance(): LiteI18n {
  return new LiteI18n();
}
