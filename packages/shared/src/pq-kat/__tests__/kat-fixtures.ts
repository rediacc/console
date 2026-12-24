/**
 * Loads the PQ1 known-answer fixtures from disk (Node side of every JavaScript runner).
 *
 * `PQ_KAT_FIXTURES` points the runners at another directory with the same file
 * names; the red-first control uses it to feed every runner one corrupted set.
 * The sha256 pins in sources.json are checked by kat-manifest.test.ts against
 * the committed directory only, so a corrupted copy fails on its cryptography,
 * not on its hash.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { KatFixtures } from './kat-core.js';

export const COMMITTED_FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

export interface SourceEntry {
  id: string;
  file: string;
  url: string | null;
  upstreamSha256: string | null;
  extract: string;
  sha256: string;
}

export interface SourcesManifest {
  sources: SourceEntry[];
  platforms: Record<string, { runtime: string; xwing: string; hpke: string; mldsa: string }>;
}

export function fixturesDir(): string {
  return process.env.PQ_KAT_FIXTURES || COMMITTED_FIXTURES;
}

export function readManifest(dir = COMMITTED_FIXTURES): SourcesManifest {
  return JSON.parse(readFileSync(join(dir, 'sources.json'), 'utf8')) as SourcesManifest;
}

function fileOf(manifest: SourcesManifest, id: string): string {
  const e = manifest.sources.find((s) => s.id === id);
  if (!e) throw new Error(`sources.json has no entry ${id}`);
  return e.file;
}

export function loadFixtures(dir = fixturesDir()): KatFixtures {
  const m = readManifest(COMMITTED_FIXTURES);
  const read = (id: string) => JSON.parse(readFileSync(join(dir, fileOf(m, id)), 'utf8'));
  return {
    xwing: read('xwing-draft-11'),
    xwingDraft04: read('xwing-draft-04'),
    hpkePq: read('hpke-pq-draft-05'),
    acvp: read('acvp-mldsa65-sigver'),
    suite: read('rediacc-suite'),
  };
}

/**
 * The runners need native X-Wing (MLKEM768-X25519) and ML-DSA-65 in WebCrypto,
 * which Node first ships in the 26 line; an older Node fails here by name
 * instead of failing deep inside a decapsulation.
 */
export const MIN_NODE = '26.10.0';

/** True when Node `version` (`26.10.0`) has the WebCrypto algorithms the Node runner needs. */
export function meetsNodeFloor(version: string): boolean {
  const [maj, mn] = version.split('.').map(Number);
  const [wantMaj, wantMin] = MIN_NODE.split('.').map(Number);
  return maj! > wantMaj! || (maj === wantMaj && mn! >= wantMin!);
}

export function assertNodeFloor(version = process.versions.node): void {
  if (!meetsNodeFloor(version)) {
    throw new Error(
      `PQ known-answer tests need Node >= ${MIN_NODE} (native WebCrypto MLKEM768-X25519 and ML-DSA-65); this is Node ${version}`
    );
  }
}

/** The runner that needs the floor, relative to packages/shared. */
export const NODE_RUNNER = 'src/pq-kat/__tests__/kat-node.test.ts';

/** The test files the package's own `vitest run` leaves to `npm run test:pq-node` under Node `version`: the Node runner below the floor, nothing at or above it. */
export function leftToPqNode(version: string): string[] {
  return meetsNodeFloor(version) ? [] : [NODE_RUNNER];
}
