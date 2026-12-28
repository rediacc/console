/**
 * Structural walker tests (registry, pointer traversal, commit paths).
 *
 * The SHA-256 fingerprint half of the old walker (redactClone, digestForPointer,
 * shortFingerprint) now lives in the CLI, and so do its tests:
 * packages/cli/src/schema/__tests__/fingerprint.test.ts.
 */

import { describe, expect, it } from 'vitest';
import { listSensitivityTemplates, SENSITIVITY_REGISTRY } from '../sensitivity.js';
import {
  buildPointer,
  canonicalJson,
  getByPointer,
  metaForPointer,
  pathsToCommit,
  setByPointer,
  walkSensitive,
} from '../walker.js';

describe('walker', () => {
  const sampleConfig = {
    schemaVersion: 3 as const,
    id: '00000000-0000-0000-0000-000000000001',
    version: 1,
    account: {
      userEmail: 'alice@example.com',
    },
    credentials: {
      ssh: {
        privateKey: '-----BEGIN OPENSSH PRIVATE KEY-----\nABC\n-----END OPENSSH PRIVATE KEY-----',
        publicKey: 'ssh-ed25519 AAA...',
      },
      cfDnsApiToken: 'cf-token-xyz',
    },
    resources: {
      machines: {
        'web-1': { ip: '10.0.0.1', user: 'deploy', port: 22 },
        'web-2': { ip: '10.0.0.2', user: 'deploy', port: 22 },
      },
      backupStrategies: {
        nightly: {
          schedule: '0 2 * * *',
          destinations: [
            {
              kind: 'hosted-service' as const,
              name: 's3-prod',
              target: 'offsite-r2',
            },
          ],
        },
      },
      repositories: {
        app: {
          grand: 'latest',
          tags: {
            latest: {
              repositoryGuid: '00000000-0000-0000-0000-aaaaaaaaaaaa',
              credential: 'luks-passphrase',
              secrets: {
                STRIPE_KEY: { mode: 'env' as const, value: 'sk_live_xxx' },
                DKIM_PRIVATE: { mode: 'file' as const, value: '-----BEGIN KEY-----\nABC\n' },
              },
            },
          },
        },
      },
    },
    encryption: { mode: 'plaintext' as const },
  };

  it('registry is populated from sensitivity.ts declarations', () => {
    expect(SENSITIVITY_REGISTRY.size).toBeGreaterThan(30);
    expect(listSensitivityTemplates()).toContain('/credentials/ssh/privateKey');
    expect(listSensitivityTemplates()).toContain('/resources/machines/*/ip');
  });

  it('walkSensitive yields entries for every registered concrete path in the config', () => {
    const entries = Array.from(walkSensitive(sampleConfig));
    const pointers = entries.map((e) => e.pointer).sort((a, b) => Number(a > b) - Number(a < b));
    expect(pointers).toContain('/account/userEmail');
    expect(pointers).toContain('/credentials/ssh/privateKey');
    expect(pointers).toContain('/credentials/cfDnsApiToken');
    expect(pointers).toContain('/resources/machines/web-1/ip');
    expect(pointers).toContain('/resources/machines/web-1/user');
    expect(pointers).toContain('/resources/machines/web-2/ip');
    expect(pointers).toContain('/resources/backupStrategies/nightly/destinations/0/target');
    expect(pointers).toContain('/resources/repositories/app/tags/latest/credential');
    expect(pointers).toContain('/resources/repositories/app/tags/latest/repositoryGuid');
  });

  it('pathsToCommit excludes public fields and returns sorted pointers', () => {
    const paths = pathsToCommit(sampleConfig);
    expect(paths).toEqual([...paths].sort((a, b) => Number(a > b) - Number(a < b))); // sorted
    expect(paths).not.toContain('/schemaVersion');
    expect(paths).not.toContain('/version');
    expect(paths).toContain('/resources/machines/web-1/ip');
    expect(paths).toContain('/credentials/ssh/privateKey');
  });

  it('getByPointer handles RFC 6901 escapes and array indices', () => {
    const config = {
      ...sampleConfig,
      resources: {
        ...sampleConfig.resources,
        deletedRepositories: [{ name: 'old', credential: 'pass', deletedAt: '2026-01-01' }],
      },
    };
    expect(getByPointer(config, '/resources/deletedRepositories/0/credential')).toBe('pass');
    expect(getByPointer(config, '/resources/deletedRepositories/99')).toBeUndefined();
    // Special-character record key.
    const withSlash = { 'a/b': { x: 1 } };
    expect(getByPointer(withSlash, '/a~1b/x')).toBe(1);
  });

  it('canonicalJson is stable across key-insertion-order differences', () => {
    const a = canonicalJson({ x: 1, y: 2, z: 3 });
    const b = canonicalJson({ z: 3, y: 2, x: 1 });
    expect(a).toBe(b);
  });

  it('canonicalJson distinguishes null, undefined, and empty string', () => {
    expect(canonicalJson(null)).not.toBe(canonicalJson(undefined));
    expect(canonicalJson(null)).not.toBe(canonicalJson(''));
    expect(canonicalJson(undefined)).not.toBe(canonicalJson(''));
  });

  it('buildPointer escapes segments correctly', () => {
    expect(buildPointer([])).toBe('');
    expect(buildPointer(['a', 'b'])).toBe('/a/b');
    expect(buildPointer(['a/b', 'c~d'])).toBe('/a~1b/c~0d');
  });

  it('per-repo secret values walk as kind=secret; modes walk as kind=public', () => {
    const entries = Array.from(walkSensitive(sampleConfig));
    const stripeValue = entries.find(
      (e) => e.pointer === '/resources/repositories/app/tags/latest/secrets/STRIPE_KEY/value'
    );
    const stripeMode = entries.find(
      (e) => e.pointer === '/resources/repositories/app/tags/latest/secrets/STRIPE_KEY/mode'
    );
    expect(stripeValue?.meta.kind).toBe('secret');
    expect(stripeMode?.meta.kind).toBe('public');
  });

  it('pathsToCommit includes secret values, excludes modes (public)', () => {
    const paths = pathsToCommit(sampleConfig);
    expect(paths).toContain('/resources/repositories/app/tags/latest/secrets/STRIPE_KEY/value');
    expect(paths).not.toContain('/resources/repositories/app/tags/latest/secrets/STRIPE_KEY/mode');
  });
});

describe('setByPointer', () => {
  it('creates missing parent objects, as its contract says', () => {
    const root = { credentials: {} };
    expect(setByPointer(root, '/credentials/ssh/privateKey', 'k')).toEqual({
      credentials: { ssh: { privateKey: 'k' } },
    });
    expect(setByPointer({}, '/a/b/c', 1)).toEqual({ a: { b: { c: 1 } } });
    expect(root).toEqual({ credentials: {} });
  });

  it('removing a leaf under a missing parent creates nothing', () => {
    expect(setByPointer({ credentials: {} }, '/credentials/ssh/privateKey', undefined)).toEqual({
      credentials: {},
    });
  });

  it('never replaces a primitive on the path, and never grows an array past its end', () => {
    expect(setByPointer({ a: 'text' }, '/a/b', 1)).toEqual({ a: 'text' });
    expect(setByPointer({ a: [] }, '/a/3/b', 1)).toEqual({ a: [] });
    expect(setByPointer({ a: [{}] }, '/a/0/b', 1)).toEqual({ a: [{ b: 1 }] });
  });

  it('creates an array, not an object, for a missing parent that an index descends into', () => {
    const out = setByPointer({}, '/list/0/secret', 's') as { list: unknown };
    expect(Array.isArray(out.list)).toBe(true);
    expect(out).toEqual({ list: [{ secret: 's' }] });
    expect(setByPointer({ list: [{ a: 1 }] }, '/list/1/secret', 's')).toEqual({
      list: [{ a: 1 }, { secret: 's' }],
    });
    expect(setByPointer({}, '/list/2/secret', 's')).toEqual({ list: [] });
  });

  it('a leaf index past the end of an array extends it, as documented', () => {
    const out = setByPointer({ a: [] }, '/a/3', 1) as { a: unknown[] };
    expect(out.a.length).toBe(4);
    expect(out.a[3]).toBe(1);
  });

  it('never reaches Object.prototype through a __proto__ segment', () => {
    setByPointer({}, '/a/__proto__/polluted', true);
    setByPointer({ a: {} }, '/a/__proto__/polluted', true);
    setByPointer({}, '/__proto__/polluted', true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(getByPointer({ a: {} }, '/a/__proto__')).toBeUndefined();
    expect(getByPointer({}, '/constructor')).toBeUndefined();
  });
});

describe('the meta of a pointer', () => {
  const partsOf = (pointer: string) => pointer.split('/').slice(1);

  /** What the lookup has to answer: the pointer itself, else the first registered template that matches it. */
  function byTryingAll(table: readonly (readonly [string, string[]])[], pointer: string) {
    const segments = partsOf(pointer);
    const fits = (parts: string[]) =>
      parts.length === segments.length &&
      parts.every((part, at) => part === '*' || part === segments[at]);
    const found = SENSITIVITY_REGISTRY.has(pointer)
      ? pointer
      : table.find(([, parts]) => fits(parts))?.[0];
    return found === undefined ? undefined : SENSITIVITY_REGISTRY.get(found);
  }

  /** A template with a name in each open place, and what stands close to it: longer, shorter, with another word in a place. */
  function neighboursOf(parts: string[], wordsAt: readonly Set<string>[]): string[][] {
    const filled = parts.map((part) => (part === '*' ? 'web~1x' : part));
    const near = [filled, parts, [...filled, 'more'], filled.slice(0, -1), ['x', ...filled]];
    return [
      ...near,
      ...filled.flatMap((_, at) => [...wordsAt[at]].map((word) => filled.with(at, word))),
    ];
  }

  it('is the one that trying every template in turn finds, for each template and its neighbours', () => {
    const table = listSensitivityTemplates().map((one) => [one, partsOf(one)] as const);
    const wordsAt = Array.from(
      { length: Math.max(...table.map(([, parts]) => parts.length)) },
      (_, at) => new Set(table.flatMap(([, parts]) => parts.slice(at, at + 1)))
    );
    const open = table.filter(([one]) => one.includes('*'));
    const near = table.flatMap(([, parts]) => neighboursOf(parts, wordsAt));
    const pointers = [...new Set(['', '/', ...near.map((one) => `/${one.join('/')}`)])];
    const wrong = pointers.filter((one) => metaForPointer(one) !== byTryingAll(open, one));
    expect(wrong).toEqual([]);
    expect(pointers.length).toBeGreaterThan(2000);
    expect(pointers.filter((one) => metaForPointer(one)).length).toBeGreaterThan(400);
  });

  it('knows a template that was registered after the first lookup', () => {
    const template = '/later/*/secret';
    expect(metaForPointer('/later/x/secret')).toBeUndefined();
    const meta = [...SENSITIVITY_REGISTRY.values()].find(({ kind }) => kind === 'secret');
    if (!meta) throw new Error('no secret is registered');
    SENSITIVITY_REGISTRY.set(template, meta);
    try {
      expect(metaForPointer('/later/x/secret')).toBe(meta);
    } finally {
      SENSITIVITY_REGISTRY.delete(template);
    }
    expect(metaForPointer('/later/x/secret')).toBeUndefined();
  });
});
