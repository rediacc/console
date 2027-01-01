/**
 * PQ1 known-answer runner: Chromium through Playwright, native WebCrypto in a
 * secure context. The page is served from a routed https origin, the core
 * (packages/shared/src/pq-kat/__tests__/kat-core.ts) is bundled by the esbuild
 * that packages/shared depends on, and the fixtures are read from the same
 * committed directory every other runner reads (PQ_KAT_FIXTURES overrides it).
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const SHARED = path.resolve(__dirname, '..', '..', '..', 'shared');
const KAT_DIR = path.join(SHARED, 'src', 'pq-kat', '__tests__');
const COMMITTED = path.join(KAT_DIR, 'fixtures');
const ORIGIN = 'https://pq-kat.test';
/** Native X-Wing and ML-DSA-65 WebCrypto (PLAN-post-quantum.md D10). */
const MIN_CHROMIUM = 155;

interface KatCase {
  id: string;
  ok: boolean;
  detail: string;
}

function readJson<T>(dir: string, file: string): T {
  return JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as T;
}

function loadFixtures() {
  const dir = process.env.PQ_KAT_FIXTURES || COMMITTED;
  const m = readJson<{ sources: { id: string; file: string }[] }>(COMMITTED, 'sources.json');
  const file = (id: string) => {
    const e = m.sources.find((s) => s.id === id);
    if (!e) throw new Error(`sources.json has no entry ${id}`);
    return e.file;
  };
  return {
    xwing: readJson<unknown[]>(dir, file('xwing-draft-11')),
    xwingDraft04: readJson<unknown[]>(dir, file('xwing-draft-04')),
    hpkePq: readJson<unknown[]>(dir, file('hpke-pq-draft-05')),
    acvp: readJson<unknown[]>(dir, file('acvp-mldsa65-sigver')),
    suite: readJson<{ seals: unknown[]; signatures: unknown[] }>(dir, file('rediacc-suite')),
  };
}

async function bundleCore(): Promise<string> {
  const esbuild = createRequire(path.join(SHARED, 'package.json'))(
    'esbuild'
  ) as typeof import('esbuild');
  const out = await esbuild.build({
    entryPoints: [path.join(KAT_DIR, 'kat-core.ts')],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    write: false,
    logLevel: 'silent',
  });
  return out.outputFiles[0]!.text;
}

test('PQ known answers on Chromium', async ({ page, browserName }) => {
  expect(browserName).toBe('chromium');
  const core = await bundleCore();
  const fx = loadFixtures();
  await page.route(`${ORIGIN}/**`, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/kat-core.mjs') {
      return route.fulfill({ status: 200, contentType: 'text/javascript', body: core });
    }
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><title>pq-kat</title>',
    });
  });
  await page.goto(`${ORIGIN}/`);

  const ua = await page.evaluate(() => navigator.userAgent);
  const major = Number(/Chrome\/(\d+)/.exec(ua)?.[1] ?? 0);
  expect(
    major,
    `PQ known answers need Chromium >= ${MIN_CHROMIUM}; this is ${ua}`
  ).toBeGreaterThanOrEqual(MIN_CHROMIUM);

  const report = await page.evaluate(
    async ({ fixtures, origin }) => {
      const m = await import(`${origin}/kat-core.mjs`);
      const r = await m.runKat(crypto.subtle, fixtures);
      return { ...r, expected: m.expectedCaseCount(fixtures) as number };
    },
    { fixtures: fx, origin: ORIGIN }
  );
  const failed = (report.cases as KatCase[]).filter((c) => !c.ok);
  expect(failed, JSON.stringify(failed, null, 2)).toEqual([]);
  expect(report.cases.length).toBe(report.expected);
  const platforms = readJson<{ platforms: Record<string, { xwing: string }> }>(
    COMMITTED,
    'sources.json'
  ).platforms;
  expect(report.xwingRevision).toBe(platforms.chromium.xwing);
});
