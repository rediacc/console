/**
 * PLAN-config-unlock-security Design E4: the `--proxy` client cuts each run's config slice from the
 * config it holds in config storage, and saves the write intents a run on that slice comes back
 * with, the way the browser does (config-session.ts `cutRunSlice`, `applyRunIntents`).
 */

import { configStepKey } from '@rediacc/shared/advisory';
import {
  cutSliceKeys,
  derivePolicyKey,
  deriveRunTailScopeKey,
  exportAesKey,
  generateCek,
  generateConfigKey,
  RUN_SLICE_TTL_MS,
  runSlicePolicyKey,
  runSliceStepKey,
  toBase64,
} from '@rediacc/shared/config-crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createProxySlicer,
  INTENT_CONFLICT_REPLAYS,
  lazyProxySlicer,
  runTailKeyFor,
} from '../proxy-slice.js';
import {
  CONFIG,
  doc,
  fakeStore,
  GENERATION,
  intentsFor,
  KEY_VERSION,
  ORG_CONFIG,
  REPO_UP,
  STORE,
} from './proxy-slice-fixture.js';

describe('the --proxy slicer', () => {
  let cek: CryptoKey;
  let contentKey: CryptoKey;

  beforeEach(async () => {
    cek = await generateCek();
    contentKey = await generateConfigKey();
  });

  it("cuts exactly the run's leaves from the content key, with the config's policy key and a fresh expiry", async () => {
    const store = await fakeStore(cek, contentKey);
    const slicer = createProxySlicer(store, { now: () => 1_000 });

    const handle = await slicer.cut(REPO_UP, cek);

    // The intents are checked against every pointer the run resolved to, the absent repo included.
    expect([...handle.pointers]).toEqual(
      expect.arrayContaining(['/machines/prod', '/repositories/mail', '/ssh/privateKey'])
    );
    // Keys are cut only for leaves the document holds; the rest the run names are named absent.
    const pointers = ['/machines/prod', '/ssh/privateKey'];
    expect(handle.slice.absent).toContain('/repositories/mail');
    expect(new Set([...pointers, ...(handle.slice.absent ?? [])])).toEqual(
      new Set(handle.pointers)
    );
    // The leaf keys are the content key's own: the executor opens exactly these leaves.
    const expected = await cutSliceKeys(
      contentKey,
      { storeId: STORE, configId: CONFIG, teamId: null, configKeyVersion: KEY_VERSION },
      pointers
    );
    expect(handle.slice.slice).toEqual(expected);
    expect(handle.slice.baseVersion).toBe(4);
    expect(handle.slice.expiresAt).toBe(1_000 + RUN_SLICE_TTL_MS);
    const pointer = { configId: CONFIG, teamId: null, cekGeneration: GENERATION };
    expect(handle.slice.policy).toEqual([
      await runSlicePolicyKey(pointer, await derivePolicyKey(cek, { storeId: STORE, ...pointer })),
    ]);
    // AP17: the step key of the config at the version cut rides beside the leaf keys.
    expect(handle.slice.stepKey).toEqual(
      runSliceStepKey(
        await configStepKey(contentKey, { configId: CONFIG, configKeyVersion: KEY_VERSION })
      )
    );
    // Neither the CEK nor the content key is in what leaves.
    const wire = JSON.stringify(handle.slice);
    expect(wire).not.toContain(toBase64(await exportAesKey(cek)));
    expect(wire).not.toContain(toBase64(await exportAesKey(contentKey)));
  });

  it("adds the org-level config's policy key for a team config", async () => {
    const store = await fakeStore(cek, contentKey, 'team-1');
    const handle = await createProxySlicer(store).cut(REPO_UP, cek);

    expect(handle.slice.policy.map((entry) => [entry.configId, entry.teamId])).toEqual([
      [CONFIG, 'team-1'],
      [ORG_CONFIG, null],
    ]);
  });

  it('applies intents to the newest copy and pushes them with compare-and-swap', async () => {
    const store = await fakeStore(cek, contentKey);
    const slicer = createProxySlicer(store);
    const handle = await slicer.cut(REPO_UP, cek);

    const saved = await slicer.apply(
      handle,
      intentsFor(store, [
        { op: 'set', pointer: '/repositories/mail', value: { repositoryGuid: 'g1' } },
      ])
    );

    expect(saved).toEqual({ ok: true, version: 5 });
    expect(store.pushes).toHaveLength(1);
    const repos = store.doc.resources?.repositories as Record<string, unknown>;
    expect(repos.mail).toEqual({ repositoryGuid: 'g1' });
    // What the run did not touch stays as the store held it.
    expect((store.doc.resources?.machines as Record<string, unknown>).dev).toEqual(
      (doc.resources?.machines as Record<string, unknown>).dev
    );
  });

  it('replays a version conflict on a fresh pull, then gives up', async () => {
    const store = await fakeStore(cek, contentKey);
    const slicer = createProxySlicer(store);
    const handle = await slicer.cut(REPO_UP, cek);
    const raw = intentsFor(store, [{ op: 'set', pointer: '/repositories/mail', value: {} }]);

    store.raceNext = 2;
    expect(await slicer.apply(handle, raw)).toEqual({ ok: true, version: 7 });

    store.raceNext = INTENT_CONFLICT_REPLAYS + 1;
    expect(await slicer.apply(handle, raw)).toEqual({ ok: false, message: 'version conflict' });
  });

  it('refuses an intent outside the slice, and one for another config, pushing nothing', async () => {
    const store = await fakeStore(cek, contentKey);
    const slicer = createProxySlicer(store);
    const handle = await slicer.cut(REPO_UP, cek);

    const outside = await slicer.apply(
      handle,
      intentsFor(store, [{ op: 'set', pointer: '/machines/dev', value: { ip: '6.6.6.6' } }])
    );
    expect(outside.ok).toBe(false);
    const other = await slicer.apply(handle, intentsFor(store, [], { configId: 'another' }));
    expect(other).toEqual({
      ok: false,
      message: 'The executor returned a config change for another config.',
    });
    expect(store.pushes).toHaveLength(0);
  });

  it('answers a failed push as not saved, naming why', async () => {
    const store = await fakeStore(cek, contentKey);
    store.failPush = 'the server is gone';
    const slicer = createProxySlicer(store);
    const handle = await slicer.cut(REPO_UP, cek);

    expect(
      await slicer.apply(
        handle,
        intentsFor(store, [{ op: 'delete', pointer: '/repositories/mail' }])
      )
    ).toEqual({ ok: false, message: 'the server is gone' });
  });

  it('opens its store only on first use, and again after a failed open', async () => {
    const store = await fakeStore(cek, contentKey);
    let opens = 0;
    const slicer = lazyProxySlicer(() => {
      opens += 1;
      return opens === 1 ? Promise.reject(new Error('locked')) : Promise.resolve(store);
    });
    expect(opens).toBe(0);

    await expect(slicer.cut(REPO_UP, cek)).rejects.toThrow('locked');
    await slicer.cut(REPO_UP, cek);
    await slicer.cut(REPO_UP, cek);

    expect(opens).toBe(2);
  });

  it("derives a run's tail key from the CEK for the run's scope alone", async () => {
    const grant = await runTailKeyFor(cek, 'org-1', 'run-7');

    expect(grant.scope).toBe('run:run-7');
    const raw = await exportAesKey(cek);
    expect(grant.key).toBe(toBase64(await deriveRunTailScopeKey(raw, 'org-1', 'run:run-7')));
    expect(grant.key).not.toBe(toBase64(raw));
  });
});
