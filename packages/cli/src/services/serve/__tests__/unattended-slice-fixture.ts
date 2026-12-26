/**
 * A fake account for unattended slices (PLAN-config-unlock-security E6-E7), with REAL ciphertext: two configs sealed
 * as a CLI push seals them (a team config with machines m1 and m2, and the org-level config whose policy record is the
 * ceiling), and a slice cut and sealed exactly as the approving browser does it: `scopedPointers` over the approved
 * names, `cutSliceKeys` with the config's content key, the policy keys of its records, `sealUnattendedSlice` to the
 * recipient's X25519 key. Nothing about the crypto is stubbed.
 */

import {
  cutSliceKeys,
  derivePolicyKey,
  encryptPolicyRecord,
  exportAesKey,
  generateCek,
  generateConfigKey,
  generateSdkMaster,
  runSlicePolicyKey,
  sdkDerive,
  sealUnattendedSlice,
  toBase64,
  type UnattendedSliceKind,
  type UnattendedSlicePayload,
} from '@rediacc/shared/config-crypto';
import { buildConfigPushPayload, type RdcConfig } from '@rediacc/shared/config-schema';
import { scopedPointers, wireSections } from '@rediacc/shared/config-slices';
import type { PolicyDocument } from '@rediacc/shared/policy';

export const ACCOUNT = 'https://account.test';
export const STORE_ID = 'store-1';
export const ORG_ID = 'org-1';
export const TEAM_CONFIG = 'cfg-team';
export const ORG_CONFIG = 'cfg-org';
export const TEAM_ID = 'team-1';
const CEK_GENERATION = 1;

const OPEN: PolicyDocument = { version: 1, defaults: { commands: { allow: ['*'] } } };

function configOf(id: string, machines: string[]): RdcConfig {
  return {
    schemaVersion: 3,
    id,
    version: 1,
    credentials: { ssh: { privateKey: `KEY-${id}` } },
    resources: {
      machines: Object.fromEntries(
        machines.map((m, i) => [m, { ip: `10.1.1.${i + 1}`, user: 'root', port: 22 }])
      ),
      repositories: {},
    },
    state: {},
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
}

interface StoredConfig {
  configId: string;
  teamId: string | null;
  config: RdcConfig;
  contentKey: CryptoKey;
  served: Record<string, unknown>;
}

/** A fresh X25519 pair: a recipient other than the one a case seals to. */
export async function x25519(): Promise<{ privateKey: CryptoKey; publicKeySpki: string }> {
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  return { privateKey: pair.privateKey, publicKeySpki: toBase64(spki) };
}

async function storeConfig(
  cek: CryptoKey,
  configId: string,
  teamId: string | null,
  machines: string[]
): Promise<StoredConfig> {
  const sdkEpoch = 4242;
  const sdkDerived = await sdkDerive(generateSdkMaster(), sdkEpoch);
  const contentKey = await generateConfigKey();
  const config = configOf(configId, machines);
  const pushed = await buildConfigPushPayload(config, {
    storeId: STORE_ID,
    ...(teamId ? { teamId } : {}),
    version: 3,
    sdkEpoch,
    sdkDerived,
    cek,
    cekGeneration: CEK_GENERATION,
    configKey: { key: contentKey, version: 1, cekGeneration: CEK_GENERATION },
  });
  const policy = await encryptPolicyRecord(OPEN, cek, {
    storeId: STORE_ID,
    configId,
    teamId,
    version: 1,
    cekGeneration: CEK_GENERATION,
  });
  return {
    configId,
    teamId,
    config,
    contentKey,
    served: {
      sdk_derived: toBase64(await exportAesKey(sdkDerived)),
      configData: pushed.encryptedBlob,
      envelope: { ...pushed.envelope, configId, teamId, version: 3 },
      hmac: pushed.hmac ?? null,
      policy,
    },
  };
}

export interface SliceSpec {
  sliceId?: string;
  kind?: UnattendedSliceKind;
  recipientSpki: string;
  expiresAt?: number;
  machines?: string[];
  /** Cut a slice for the org-level config too (by default only the team config carries one). */
  withOrgSlice?: boolean;
}

export interface SliceStore {
  cek: CryptoKey;
  team: StoredConfig;
  org: StoredConfig;
  /** Cut and seal a slice as the approving browser does. */
  seal(spec: SliceSpec): Promise<{ sealed: string; payload: UnattendedSlicePayload }>;
  /** The configs answer of `GET /portal/executor-slices/:id/configs`. */
  configsAnswer(): Record<string, unknown>;
}

export async function sliceStore(): Promise<SliceStore> {
  const cek = await generateCek();
  const team = await storeConfig(cek, TEAM_CONFIG, TEAM_ID, ['m1', 'm2']);
  const org = await storeConfig(cek, ORG_CONFIG, null, ['m-org']);
  const policyKey = async (configId: string, teamId: string | null) =>
    runSlicePolicyKey(
      { configId, teamId, cekGeneration: CEK_GENERATION },
      await derivePolicyKey(cek, {
        storeId: STORE_ID,
        configId,
        teamId,
        cekGeneration: CEK_GENERATION,
      })
    );
  const configSlice = async (stored: StoredConfig, machines: string[]) => ({
    slice: await cutSliceKeys(
      stored.contentKey,
      { storeId: STORE_ID, configId: stored.configId, teamId: stored.teamId, configKeyVersion: 1 },
      scopedPointers(wireSections(stored.config), { machines, repos: [] })
    ),
    baseVersion: 3,
    policy: [await policyKey(stored.configId, stored.teamId), await policyKey(ORG_CONFIG, null)],
  });
  return {
    cek,
    team,
    org,
    async seal(spec) {
      const machines = spec.machines ?? ['m1'];
      const configs = [await configSlice(team, machines)];
      if (spec.withOrgSlice) configs.push(await configSlice(org, ['m-org']));
      const payload: UnattendedSlicePayload = {
        v: 1,
        sliceId: spec.sliceId ?? 'slice-1',
        orgId: ORG_ID,
        kind: spec.kind ?? 'window',
        scope: { machines, repos: [] },
        configs,
        expiresAt: spec.expiresAt ?? Date.now() + 24 * 3_600_000,
        approvedBy: 'user-alice',
      };
      return { sealed: await sealUnattendedSlice(payload, spec.recipientSpki), payload };
    },
    configsAnswer: () => ({
      storeId: STORE_ID,
      cekGeneration: CEK_GENERATION,
      configs: [team.served, org.served],
    }),
  };
}

export interface FakeSliceAccount {
  fetch: typeof fetch;
  /** Every request path, without the API prefix. */
  calls: string[];
  /** Slice ids the account answers 410 for. */
  gone: Set<string>;
}

const GONE = { code: 'EXECUTOR_SLICE_GONE' };
const missing = () => new Response('{}', { status: 404 });

/**
 * The account routes an unattended run calls: the sealed slice (`slices` keyed by slice id), the slice's configs, and
 * a machine key (`machineKeys` keyed by key id). An id in `gone` answers 410.
 */
export function fakeSliceAccount(input: {
  store: SliceStore;
  slices?: Record<string, Record<string, unknown>>;
  machineKeys?: Record<string, Record<string, unknown>>;
}): FakeSliceAccount {
  const gone = new Set<string>();
  const sliceRoute = (id: string, leg: string): Response => {
    if (gone.has(id)) return Response.json(GONE, { status: 410 });
    if (leg === 'configs') return Response.json(input.store.configsAnswer());
    const answer = input.slices?.[id];
    return answer ? Response.json(answer) : missing();
  };
  const keyRoute = (id: string): Response => {
    const answer = input.machineKeys?.[id];
    return answer && !gone.has(id) ? Response.json(answer) : Response.json(GONE, { status: 410 });
  };
  const route = (path: string): Response => {
    const slice = /^\/portal\/executor-slices\/([^/]+)\/(sealed|configs)$/.exec(path);
    if (slice) return sliceRoute(slice[1] as string, slice[2] as string);
    const key = /^\/portal\/unattended\/machine-keys\/([^/]+)\/sealed$/.exec(path);
    return key ? keyRoute(key[1] as string) : missing();
  };
  const account: FakeSliceAccount = {
    calls: [],
    gone,
    fetch: ((url: string | URL) => {
      const path = new URL(String(url)).pathname.replace('/account/api/v1', '');
      account.calls.push(path);
      return Promise.resolve(route(path));
    }) as unknown as typeof fetch,
  };
  return account;
}
