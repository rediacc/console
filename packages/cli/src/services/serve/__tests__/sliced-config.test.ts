/**
 * Box E12 (PLAN-config-unlock-security Design E4): an executor runs a command on the config slice
 * the client sealed beside it. It opens exactly the slice's leaves with the slice's keys, reads the
 * policy with the slice's policy keys, keeps every write in the run's own document and answers the
 * net change as write intents; it pushes nothing, and it refuses an expired slice or one cut for
 * another config before any request.
 *
 * Real crypto; the config chain is a fake that answers the pull and records every request.
 */

import { type AiConfig, type Profile, resolveProfile } from '@rediacc/shared/ai';
import {
  cutSliceKeys,
  derivePolicyKey,
  encryptPolicyRecord,
  exportAesKey,
  generateCek,
  generateSdkMaster,
  RUN_SLICE_TTL_MS,
  type RunSlice,
  runSlicePolicyKey,
  sdkDerive,
  toBase64,
  unwrapEnvelopeConfigKey,
} from '@rediacc/shared/config-crypto';
import { buildConfigPushPayload, type RdcConfig } from '@rediacc/shared/config-schema';
import type { WriteIntents } from '@rediacc/shared/config-slices';
import { describe, expect, it } from 'vitest';
import { boundEffectivePolicy, memoryPolicyHighWater } from '../../config/policy-record.js';
import { createRequestConfigScope } from '../../core/request-context.js';
import type { ConfigChain } from '../config-writeback.js';
import { openSlicedConfig, SliceRefusedError, sliceRecorderOf } from '../sliced-config.js';

const STORE = 'store-s';
const CONFIG = '00000000-0000-4000-8000-0000000005e1';
const TARGET = { storeId: STORE, configId: CONFIG, teamId: null };
const GENERATION = 1;

const doc: RdcConfig = {
  schemaVersion: 3,
  id: CONFIG,
  version: 3,
  credentials: { ssh: { privateKey: 'PRIVATE' }, cfDnsApiToken: 'CF-TOKEN' },
  resources: {
    machines: {
      prod: { ip: '10.0.0.1', user: 'rediacc', port: 22 },
      dev: { ip: '10.0.0.2', user: 'rediacc', port: 22 },
    },
    repositories: {},
  },
} as unknown as RdcConfig;

/** A sealed store copy of `doc`, a chain that serves it, and the keys the browser would cut a slice with. */
async function world(withPolicy = false, ai?: AiConfig) {
  const cek = await generateCek();
  const sdkDerived = await sdkDerive(generateSdkMaster(), 7);
  const payload = await buildConfigPushPayload(ai ? { ...doc, ai } : doc, {
    version: 3,
    sdkEpoch: 7,
    sdkDerived,
    cek,
    cekGeneration: GENERATION,
    storeId: STORE,
  });
  const policy = withPolicy
    ? await encryptPolicyRecord({ version: 1, defaults: { commands: { allow: ['*'] } } }, cek, {
        ...TARGET,
        version: 1,
        cekGeneration: GENERATION,
      })
    : null;
  const requests: { path: string; method: string }[] = [];
  const sdk = toBase64(await exportAesKey(sdkDerived));
  const chain = {
    request(path: string, init: { method?: string }) {
      requests.push({ path, method: init.method ?? 'GET' });
      if (path.endsWith('/policy')) return Promise.resolve({ status: 200, body: { policy } });
      return Promise.resolve({
        status: 200,
        body: {
          configData: payload.encryptedBlob,
          sdk_derived: sdk,
          envelope: payload.envelope,
          policy,
        },
      });
    },
  } as unknown as ConfigChain;
  const contentKey = await unwrapEnvelopeConfigKey(payload.envelope, cek, TARGET);
  const cut = async (
    pointers: string[],
    extra: { expiresAt?: number; withPolicyKey?: boolean; version?: number } = {}
  ): Promise<RunSlice> => {
    const slice = await cutSliceKeys(
      contentKey,
      { ...TARGET, configKeyVersion: payload.envelope.configKeyVersion as number },
      pointers
    );
    const pointer = { configId: CONFIG, teamId: null, cekGeneration: GENERATION };
    const policyKeys =
      extra.withPolicyKey === false
        ? []
        : [
            await runSlicePolicyKey(
              extra.version ? { ...pointer, version: extra.version } : pointer,
              await derivePolicyKey(cek, { storeId: STORE, ...pointer })
            ),
          ];
    return {
      v: 1,
      slice,
      baseVersion: 3,
      policy: policyKeys,
      expiresAt: extra.expiresAt ?? Date.now() + RUN_SLICE_TTL_MS,
    };
  };
  const open = (slice: RunSlice) =>
    openSlicedConfig({
      chain,
      sessionId: 'session-1',
      target: TARGET,
      orgConfigId: null,
      policyHighWater: memoryPolicyHighWater(),
      slice,
    });
  return { requests, cut, open };
}

describe('a run on a config slice (E12)', () => {
  it('opens only the leaves of its slice', async () => {
    const w = await world();
    const recorder = await w.open(await w.cut(['/machines/prod', '/ssh/privateKey']));
    expect(recorder.config.resources?.machines).toEqual({
      prod: { ip: '10.0.0.1', user: 'rediacc', port: 22 },
    });
    expect(recorder.config.credentials?.ssh?.privateKey).toBe('PRIVATE');
    expect(recorder.config.credentials?.cfDnsApiToken).toBeUndefined();
    expect(recorder.config.version).toBe(3);
  });

  it('keeps writes in the run and answers them as write intents, pushing nothing', async () => {
    const w = await world();
    const recorder = await w.open(await w.cut(['/machines/prod']));
    const scope = createRequestConfigScope(recorder.config);
    expect(scope.writeback).toBe(recorder);
    const written = await recorder.write((config) => {
      const machines = config.resources?.machines as Record<string, unknown>;
      (machines.prod as { ip: string }).ip = '10.9.9.9';
      machines.fresh = { ip: '10.0.0.7', user: 'rediacc', port: 22 };
      return config;
    });
    expect(written.version).toBe(3);
    expect(sliceRecorderOf(written)).toBe(recorder);
    expect(recorder.intents()).toEqual({
      v: 2,
      storeId: STORE,
      configId: CONFIG,
      teamId: null,
      baseVersion: 3,
      base: 'read',
      intents: [
        {
          op: 'set',
          pointer: '/machines/fresh',
          value: { ip: '10.0.0.7', user: 'rediacc', port: 22 },
        },
        {
          op: 'set',
          pointer: '/machines/prod',
          value: { ip: '10.9.9.9', user: 'rediacc', port: 22 },
        },
      ],
    });
    expect(w.requests.every((request) => request.method === 'GET')).toBe(true);
  });

  it('opens a config whose AI providers were left out, with the name of a Rediacc tier as its default', async () => {
    const own = { format: 'anthropic', key: 'own-key', model: 'm' } as unknown as Profile;
    const w = await world(false, { providers: { own }, default: 'rediacc:standard' });
    const tier = await w.open(await w.cut(['/machines/prod', '/ai/default']));
    expect(JSON.stringify(tier.config)).not.toContain('own-key');
    expect(resolveProfile({ team: tier.config.ai })).toMatchObject({ ok: true, source: 'rediacc' });
    // A shared slice of no leaves is still a slice: the config names no provider.
    const none = await w.open(await w.cut([]));
    expect(none.config.ai).toBeUndefined();
    expect(resolveProfile({ team: none.config.ai }, 'own')).toMatchObject({ ok: false });
  });

  it('a run that writes nothing answers no intents', async () => {
    const w = await world();
    const recorder = await w.open(await w.cut(['/machines/prod']));
    expect(recorder.intents()).toBeUndefined();
  });

  it('refuses an expired slice before any request', async () => {
    const w = await world();
    const slice = await w.cut(['/machines/prod'], { expiresAt: Date.now() - 1 });
    await expect(w.open(slice)).rejects.toBeInstanceOf(SliceRefusedError);
    expect(w.requests).toHaveLength(0);
  });

  it('refuses a slice cut for another config before any request', async () => {
    const w = await world();
    const slice = await w.cut(['/machines/prod']);
    const moved: RunSlice = { ...slice, slice: { ...slice.slice, configId: 'other-config' } };
    await expect(w.open(moved)).rejects.toThrow(/cut for config "other-config"/);
    expect(w.requests).toHaveLength(0);
  });

  it('sends what a run wrote while its last change was on its way', async () => {
    const w = await world();
    const recorder = await w.open(await w.cut(['/machines/prod']));
    const note = (next: number) =>
      recorder.write((config) => ({ ...config, state: { networkIds: { next } } }));
    await note(2880);
    const sent = recorder.intents() as WriteIntents;
    await note(2944);
    recorder.markSaved(4, sent);
    expect(recorder.intents()).toMatchObject({
      ...{ baseVersion: 4, base: 'saved' },
      intents: [{ op: 'set', pointer: '/state/networkIds', value: { next: 2944 } }],
    });
    // Only a change of this run can have been saved.
    expect(() => recorder.markSaved(5, { ...sent })).toThrow('did not send');
  });

  it('reads the policy record with the slice policy key, and refuses a slice without it', async () => {
    const w = await world(true);
    const recorder = await w.open(await w.cut(['/machines/prod']));
    expect(boundEffectivePolicy(recorder.config)).toBeDefined();
    await expect(w.open(await w.cut(['/machines/prod'], { withPolicyKey: false }))).rejects.toThrow(
      /carries no policy key/
    );
  });

  it('refuses a run whose client has read a policy that is not there, or a newer one than it is given', async () => {
    const none = await world();
    await expect(none.open(await none.cut(['/machines/prod'], { version: 1 }))).rejects.toThrow(
      /older than version 1/
    );
    const first = await world(true);
    await expect(first.open(await first.cut(['/machines/prod'], { version: 2 }))).rejects.toThrow(
      /older than version 2/
    );
    // Control: the version the client has read, and a client that has read none.
    await first.open(await first.cut(['/machines/prod'], { version: 1 }));
    await none.open(await none.cut(['/machines/prod']));
  });
});
