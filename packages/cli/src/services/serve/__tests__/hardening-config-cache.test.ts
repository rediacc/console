/**
 * Design 4 of PLAN-rmcp-executor-hardening, on the sliced path: the container tier keeps what a
 * session's grant names per (session, team), so one user's team-A and team-B requests on one
 * session each run on their own team's config, and a slice cut for one team's config never runs
 * under the other team. The executor holds no CEK (PLAN-config-modes D1): each run opens only the
 * slice it carries, pulled fresh, so there is no decrypted-config cache to revalidate.
 *
 * Real X25519 and real config ciphertext; only the account server is a fake.
 */

import {
  type ConfigEnvelope,
  cutSliceKeys,
  derivePolicyKey,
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
import { leafPointersOf, wireSections } from '@rediacc/shared/config-slices';
import { describe, expect, it } from 'vitest';
import { createContainerConfigLoaders } from '../container-config.js';
import { serveCrypto } from '../crypto.js';
import { type SessionPrincipal, SessionStore } from '../sessions.js';
import { SliceRefusedError } from '../sliced-config.js';
import { sealToOfferWithChannel } from './grant-fixture.js';

const STORE_ID = 'store-1';
const CONFIG_A = '00000000-0000-0000-0000-00000000000a';
const CONFIG_B = '00000000-0000-0000-0000-00000000000b';
const TEAM_OF: Record<string, string> = { [CONFIG_A]: 'team-a', [CONFIG_B]: 'team-b' };

const asTeam = (teamId: string): SessionPrincipal => ({
  orgId: 'org-1',
  teamId,
  userId: 'user-1',
  userEmail: 'user-1@example.com',
  orgRole: 'member',
});
const TEAM_A = asTeam('team-a');
const TEAM_B = asTeam('team-b');

function configNamed(id: string, machine: string): RdcConfig {
  return {
    schemaVersion: 3,
    id,
    version: 1,
    resources: {
      machines: { [machine]: { ip: '10.0.0.1', user: 'root' } },
      repositories: {},
    },
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
}

/** A fake account server holding one config per team, and the client's slice of each. */
async function fakeStore(cek: CryptoKey) {
  const sdkEpoch = 7;
  const sdkDerived = await sdkDerive(generateSdkMaster(), sdkEpoch);
  const sdkDerivedB64 = toBase64(await exportAesKey(sdkDerived));
  const stored = new Map<
    string,
    { document: RdcConfig; payload: Awaited<ReturnType<typeof buildConfigPushPayload>> }
  >();
  for (const [configId, machine] of [
    [CONFIG_A, 'machine-of-a'],
    [CONFIG_B, 'machine-of-b'],
  ] as const) {
    const document = configNamed(configId, machine);
    stored.set(configId, {
      document,
      payload: await buildConfigPushPayload(document, {
        storeId: STORE_ID,
        version: 1,
        sdkEpoch,
        sdkDerived,
        cek,
        cekGeneration: 1,
        teamId: TEAM_OF[configId],
      }),
    });
  }
  const calls = { pulls: 0, mints: 0 };

  const fetchImpl = ((url: string | URL) => {
    const href = String(url);
    if (href.includes('/configs/executor-token')) {
      calls.mints += 1;
      return Promise.resolve(
        Response.json({
          token: 'rct',
          storeId: STORE_ID,
          serverSecret: toBase64(new Uint8Array(32)),
          configs: [...stored.keys()].map((configId) => ({
            configId,
            teamId: TEAM_OF[configId],
            version: 1,
          })),
        })
      );
    }
    // No config in this fake carries a policy record: the store answers the way it does for a config with none.
    if (new URL(href).pathname.endsWith('/policy')) {
      return Promise.resolve(Response.json({ newServerToken: 'rct', policy: null }));
    }
    const configId = decodeURIComponent(new URL(href).pathname.split('/').pop() ?? '');
    const entry = stored.get(configId);
    if (!entry) return Promise.resolve(Response.json({ error: 'not found' }, { status: 404 }));
    calls.pulls += 1;
    return Promise.resolve(
      Response.json({
        newServerToken: 'rct',
        sdk_derived: sdkDerivedB64,
        configData: entry.payload.encryptedBlob,
        envelope: entry.payload.envelope,
        hmac: entry.payload.hmac,
        policy: null,
      })
    );
  }) as typeof fetch;

  /** Every leaf of `configId`, cut the way the browser cuts a run's slice. */
  const sliceOf = async (configId: string): Promise<RunSlice> => {
    const entry = stored.get(configId);
    if (!entry) throw new Error(`no config ${configId}`);
    const binding = { storeId: STORE_ID, configId, teamId: TEAM_OF[configId] };
    const envelope = entry.payload.envelope as unknown as ConfigEnvelope;
    const contentKey = await unwrapEnvelopeConfigKey(envelope, cek, binding);
    const slice = await cutSliceKeys(
      contentKey,
      { ...binding, configKeyVersion: envelope.configKeyVersion as number },
      leafPointersOf(wireSections(entry.document))
    );
    const pointer = { configId, teamId: TEAM_OF[configId], cekGeneration: 1 };
    const policyKey = await derivePolicyKey(cek, { storeId: STORE_ID, ...pointer });
    return {
      v: 1,
      slice,
      baseVersion: 1,
      policy: [await runSlicePolicyKey(pointer, policyKey)],
      expiresAt: Date.now() + RUN_SLICE_TTL_MS,
    };
  };

  return { fetchImpl, calls, sliceOf };
}

async function grantedSession(sessions: SessionStore, who: SessionPrincipal) {
  const { sessionId, offer } = await sessions.open(
    who,
    serveCrypto.generateEphemeralKeyPair,
    serveCrypto.exportPublicKey
  );
  await sessions.grantCek(sessionId, (await sealToOfferWithChannel(offer)).blob, who);
  return sessionId;
}

const machinesOf = (config: RdcConfig) => Object.keys(config.resources?.machines ?? {});

describe('container grants keyed by (session, team)', () => {
  it("runs one user's team-A then team-B requests on one session each on its own team's config", async () => {
    const cek = await generateCek();
    const store = await fakeStore(cek);
    const sessions = new SessionStore();
    const sessionId = await grantedSession(sessions, TEAM_A);
    const { loadSlicedConfig } = createContainerConfigLoaders({
      accountUrl: 'https://account.test',
      executorToken: 'rdt_executor',
      sessions,
      fetchImpl: store.fetchImpl,
    });

    const sliceA = await store.sliceOf(CONFIG_A);
    const sliceB = await store.sliceOf(CONFIG_B);
    expect(machinesOf(await loadSlicedConfig(TEAM_A, sessionId, sliceA))).toEqual(['machine-of-a']);
    expect(machinesOf(await loadSlicedConfig(TEAM_B, sessionId, sliceB))).toEqual(['machine-of-b']);
    // One grant mint per (session, team); a second run of a team reuses its own.
    expect(store.calls.mints).toBe(2);
    expect(machinesOf(await loadSlicedConfig(TEAM_A, sessionId, sliceA))).toEqual(['machine-of-a']);
    expect(store.calls.mints).toBe(2);
  });

  it("refuses a team-A slice under a team-B request: each team's grant names its own config", async () => {
    const cek = await generateCek();
    const store = await fakeStore(cek);
    const sessions = new SessionStore();
    const sessionId = await grantedSession(sessions, TEAM_A);
    const { loadSlicedConfig } = createContainerConfigLoaders({
      accountUrl: 'https://account.test',
      executorToken: 'rdt_executor',
      sessions,
      fetchImpl: store.fetchImpl,
    });

    const sliceA = await store.sliceOf(CONFIG_A);
    await expect(loadSlicedConfig(TEAM_B, sessionId, sliceA)).rejects.toBeInstanceOf(
      SliceRefusedError
    );
    expect(store.calls.pulls).toBe(0);
  });
});
