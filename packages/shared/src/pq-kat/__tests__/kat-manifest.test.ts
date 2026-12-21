/**
 * PQ1 fixture integrity: every committed fixture hashes to its sources.json pin,
 * every upstream entry names a pinned URL and an upstream hash, and every
 * runner platform has its X-Wing, HPKE and ML-DSA revisions recorded.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COMMITTED_FIXTURES, readManifest } from './kat-fixtures.js';

const PLATFORMS = ['go', 'node', 'workerd', 'chromium'] as const;

describe('PQ known-answer fixtures', () => {
  const m = readManifest();

  it('hash to their pins and cover every file in the directory', () => {
    for (const e of m.sources) {
      const got = createHash('sha256')
        .update(readFileSync(join(COMMITTED_FIXTURES, e.file)))
        .digest('hex');
      expect(got, e.file).toBe(e.sha256);
    }
    const listed = new Set([...m.sources.map((e) => e.file), 'sources.json']);
    expect(readdirSync(COMMITTED_FIXTURES).filter((f) => !listed.has(f))).toEqual([]);
  });

  it('name a pinned source for every upstream vector set', () => {
    for (const e of m.sources.filter((s) => s.id !== 'rediacc-suite')) {
      expect(e.url, e.id).toMatch(
        /^https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/(draft-[a-z0-9-]+|[0-9a-f]{40})\//
      );
      expect(e.upstreamSha256, e.id).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('record the revisions each platform implements', () => {
    for (const p of PLATFORMS) {
      const r = m.platforms[p];
      expect(r, p).toBeDefined();
      expect(r!.xwing, p).toMatch(/^draft-connolly-cfrg-xwing-kem-/);
      expect(r!.hpke, p).toMatch(/^draft-ietf-hpke-pq-\d+ MLKEM768-X25519/);
      expect(r!.mldsa, p).toMatch(/^FIPS 204 .*ML-DSA-65/);
    }
  });
});
