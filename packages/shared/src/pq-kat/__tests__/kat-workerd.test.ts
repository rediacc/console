/**
 * PQ1 known-answer runner: workerd, in process through Miniflare, with the
 * compatibility flags every crypto-running Worker carries (PQ0 b). The core is
 * bundled by esbuild into one module; the fixtures travel in the request body.
 * workerd carries its own WebCrypto, so this runner has no Node floor.
 */
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { describe, expect, it } from 'vitest';
import { expectedCaseCount, type KatReport } from './kat-core.js';
import { loadFixtures, readManifest } from './kat-fixtures.js';

const WORKER = fileURLToPath(new URL('./kat-worker.ts', import.meta.url));
/** The flags PQ0 (b) sets on every crypto-running Worker. */
const WORKERD_FLAGS = ['nodejs_compat', 'webcrypto_modern_algorithms'] as const;

describe('PQ known answers on workerd', () => {
  it('opens and verifies every fixture case, refusing every negative', async () => {
    const out = await build({
      entryPoints: [WORKER],
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      target: 'es2022',
      write: false,
      logLevel: 'silent',
    });
    const mf = new Miniflare(
      convertV4MiniflareOptions({
        modules: [{ type: 'ESModule', path: 'kat-worker.mjs', contents: out.outputFiles[0]!.text }],
        compatibilityDate: '2026-12-01',
        compatibilityFlags: [...WORKERD_FLAGS],
      })
    );
    const fx = loadFixtures();
    try {
      const res = await mf.dispatchFetch('https://kat.test/', {
        method: 'POST',
        body: JSON.stringify(fx),
      });
      const text = await res.text();
      expect(res.status, text).toBe(200);
      const report = JSON.parse(text) as KatReport & { runtime: string };
      const failed = report.cases.filter((c) => !c.ok);
      expect(failed, JSON.stringify(failed, null, 2)).toEqual([]);
      expect(report.cases.length).toBe(expectedCaseCount(fx));
      expect(report.xwingRevision).toBe(readManifest().platforms.workerd.xwing);
    } finally {
      await mf.dispose();
    }
  }, 120_000);
});
