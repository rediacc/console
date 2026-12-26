import { describe, expect, it } from 'vitest';
import { runAdvisoryCheck } from '../check.js';
import type { LoadedAdvisories } from '../source.js';
import { loadAdvisories } from '../source.js';
import { verifyAdvisoryEntry } from '../trust.js';
import { fakeRuntime, OPENSSH_ADVISORY, testSigner } from './fixture.js';

describe('advisory signature verification', () => {
  it('accepts an entry signed by a shipped key', async () => {
    const signer = await testSigner();
    const verdict = await verifyAdvisoryEntry(await signer.sign(OPENSSH_ADVISORY), signer.keys);
    expect(verdict.ok).toBe(true);
  });

  it('refuses an unsigned spec, a flipped byte and a key rdc does not ship', async () => {
    const signer = await testSigner();
    const signed = await signer.sign(OPENSSH_ADVISORY);
    expect(await verifyAdvisoryEntry({ advisory: OPENSSH_ADVISORY }, signer.keys)).toEqual({
      ok: false,
      reason: 'malformed',
      id: OPENSSH_ADVISORY.id,
    });
    const flipped = {
      ...signed,
      advisory: {
        ...signed.advisory,
        probe: {
          version: 1,
          probes: [
            {
              id: 'pkg',
              component: 'openssh',
              kind: 'package-version',
              manager: 'dpkg',
              package: 'openssh-client',
            },
          ],
        },
      },
    };
    expect(await verifyAdvisoryEntry(flipped, signer.keys)).toMatchObject({
      ok: false,
      reason: 'signature',
    });
    const stranger = await testSigner('other');
    expect(
      await verifyAdvisoryEntry(await stranger.sign(OPENSSH_ADVISORY), signer.keys)
    ).toMatchObject({ ok: false, reason: 'unknown-key' });
    // Same key id, different key: the entry cannot bring its own key.
    const impostor = await testSigner('test-1');
    expect(
      await verifyAdvisoryEntry(await impostor.sign(OPENSSH_ADVISORY), signer.keys)
    ).toMatchObject({ ok: false, reason: 'signature' });
  });
});

describe('rdc advisory check', () => {
  it('refuses an unsigned spec before any probe runs', async () => {
    const signer = await testSigner();
    const runtime = fakeRuntime([]);
    let runtimesBuilt = 0;
    const load = (): Promise<LoadedAdvisories> =>
      loadAdvisories({
        fetchFeedPage: () =>
          Promise.resolve({
            advisories: [
              { advisory: OPENSSH_ADVISORY, signature: `${'A'.repeat(86)}==`, keyId: 'test-1' },
            ],
            nextCursor: null,
          }),
        storePath: () => '/nonexistent/advisories.json',
        keys: signer.keys,
      });
    await expect(
      runAdvisoryCheck(OPENSSH_ADVISORY.id, ['shell'], {
        load,
        repoRefs: () => Promise.resolve(['shell']),
        runtimeFor: () => {
          runtimesBuilt++;
          return Promise.resolve({ repo: 'shell', runtime });
        },
      })
    ).rejects.toThrow(/refused.*signature/);
    expect(runtimesBuilt).toBe(0);
    expect(runtime.calls).toEqual([]);
  });

  it('checks every repository of the config when no ref is named, and reports one it cannot read', async () => {
    const signer = await testSigner();
    const signed = await signer.sign(OPENSSH_ADVISORY);
    const runtime = fakeRuntime([]);
    const result = await runAdvisoryCheck(OPENSSH_ADVISORY.id, [], {
      load: () =>
        loadAdvisories({
          fetchFeedPage: () => Promise.resolve({ advisories: [signed], nextCursor: null }),
          storePath: () => '/nonexistent/advisories.json',
          keys: signer.keys,
        }),
      repoRefs: () => Promise.resolve(['a', 'b']),
      runtimeFor: (ref) =>
        ref === 'b'
          ? Promise.reject(new Error('machine unreachable'))
          : Promise.resolve({ repo: ref, runtime }),
    });
    expect(result.rows).toEqual([]);
    expect(result.failures).toEqual([{ repo: 'b', error: 'machine unreachable' }]);
    expect(runtime.calls).toEqual(['list']);
  });

  it('refuses a withdrawn advisory and names an id nobody published', async () => {
    const signer = await testSigner();
    const withdrawn = await signer.sign({
      ...OPENSSH_ADVISORY,
      withdrawnAt: '2026-12-02T00:00:00Z',
    });
    const deps = {
      load: () =>
        loadAdvisories({
          fetchFeedPage: () => Promise.resolve({ advisories: [withdrawn], nextCursor: null }),
          storePath: () => '/nonexistent/advisories.json',
          keys: signer.keys,
        }),
      repoRefs: () => Promise.resolve([]),
      runtimeFor: () => Promise.reject(new Error('unreachable')),
    };
    await expect(runAdvisoryCheck(OPENSSH_ADVISORY.id, [], deps)).rejects.toThrow(/withdrawn/);
    await expect(runAdvisoryCheck('RDC-2026-9999', [], deps)).rejects.toThrow(/No advisory/);
  });
});
