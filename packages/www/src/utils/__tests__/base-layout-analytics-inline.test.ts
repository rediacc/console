import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import {
  WK_ACCOUNT_DEFAULT_ORIGIN,
  WK_SANDBOX_ORIGIN,
  WK_SITE_ORIGIN,
} from '@rediacc/shared/config/well-known.generated';
import { describe, expect, it } from 'vitest';
import { isAnalyticsHost, sectionForPath } from '../marketing-host';

const layout = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../layouts/BaseLayout.astro'),
  'utf8'
);
const scripts = [...layout.matchAll(/<script is:inline[^>]*>([\s\S]*?)<\/script>/g)].map(
  (m) => m[1]
);
const hostScript = scripts.find((s) => s.includes('analyticsHost'));
const sectionScript = scripts.find((s) => s.includes('plausible.init({'));

const SITE_HOST = new URL(WK_SITE_ORIGIN).hostname;

function runHostScript(hostname: string): boolean {
  const appended: unknown[] = [];
  const document = {
    createElement: () => ({}),
    head: { appendChild: (n: unknown) => appended.push(n) },
  };
  runInNewContext(`var analyticsHost = ${JSON.stringify(SITE_HOST)};\n${hostScript}`, {
    location: { hostname },
    document,
  });
  return appended.length > 0;
}

function runSectionScript(pathname: string): string | undefined {
  let section: string | undefined;
  const plausible = Object.assign(() => undefined, {
    init: (o: { customProperties: { section: string } }) => {
      section = o.customProperties.section;
    },
  });
  const ctx: Record<string, unknown> = { location: { pathname }, plausible };
  ctx.window = ctx;
  runInNewContext(`${sectionScript}`, ctx);
  return section;
}

describe('BaseLayout inline analytics scripts', () => {
  it('finds both inline scripts', () => {
    expect(hostScript).toBeDefined();
    expect(sectionScript).toBeDefined();
  });

  it.each([
    SITE_HOST,
    'localhost',
    'pr-1.rediacc.workers.dev',
    new URL(WK_SANDBOX_ORIGIN).hostname,
    new URL(WK_ACCOUNT_DEFAULT_ORIGIN).hostname,
  ])('host gate agrees with isAnalyticsHost for %s', (hostname) => {
    expect(runHostScript(hostname)).toBe(isAnalyticsHost(hostname));
  });

  it.each([
    '/',
    '/en',
    '/en/',
    '/docs/x',
    '/de/docs/x',
    '/blog',
    '/fr/blog/a',
    '/pricing',
    '/zh-Hans/pricing',
    '/zz-ZZZZZ/docs',
    '/docs',
  ])('section rule agrees with sectionForPath for %s', (pathname) => {
    expect(runSectionScript(pathname)).toBe(sectionForPath(pathname));
  });
});
