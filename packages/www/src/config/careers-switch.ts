/**
 * The one build switch of the careers area: /<lang>/work-with-us and the role pages under it.
 *
 * On unless the build's environment sets PUBLIC_CAREERS_ENABLED to `false` or `0`. While off, no careers page is
 * built, and the header menu, footer and sitemap name none.
 *
 * Also imported by astro.config.mjs, so nothing here reads `import.meta.env` at module level and nothing imports a
 * module Node cannot load. Set the variable in the environment, not in a .env file: the config reads process.env.
 */
import { LOCALE_FORM, SITE_LOCALES } from '@rediacc/locales';

export const CAREERS_SEGMENT = 'work-with-us';

/** A switch that is off until somebody writes `true` or `1`: the reseller form, the open price lists. */
export const switchedOn = (value: unknown): boolean =>
  ['true', '1'].includes(String(value ?? '').toLowerCase());

export function careersEnabled(value: unknown): boolean {
  const flag = String(value ?? '').toLowerCase();
  return flag !== 'false' && flag !== '0';
}

/** The switch as pages and components see it. */
export function careersOn(): boolean {
  return careersEnabled(import.meta.env.PUBLIC_CAREERS_ENABLED);
}

/** getStaticPaths of /[lang]/work-with-us: no route at all while off. */
export function careersStaticPaths(on: boolean = careersOn()) {
  return on ? SITE_LOCALES.map((lang) => ({ params: { lang } })) : [];
}

/** getStaticPaths of /[lang]/work-with-us/[role]. */
export function careersRoleStaticPaths(roles: readonly string[], on: boolean = careersOn()) {
  return careersStaticPaths(on).flatMap(({ params }) =>
    roles.map((role) => ({ params: { ...params, role } }))
  );
}

const CAREERS_PATH = new RegExp(`^/${LOCALE_FORM}/${CAREERS_SEGMENT}(/|$)`);

export function isCareersPath(pathname: string): boolean {
  return CAREERS_PATH.test(pathname);
}

/** The robots value of a page: a careers page built while off (there should be none) stays out of search. */
export function careersRobots(pathname: string, robots: string, on: boolean = careersOn()): string {
  return !on && isCareersPath(pathname) ? 'noindex, nofollow' : robots;
}

export function sitemapIncludes(url: string, on: boolean): boolean {
  return on || !isCareersPath(new URL(url).pathname);
}
