/**
 * A fake account server for agent-grant sessions, with REAL ciphertext: the config is sealed under a content key
 * exactly as a CLI push seals it, the grant's slice is cut from that key with `cutSliceKeys` and wrapped for the grant
 * with `wrapSliceForAgentGrant`, the browser's own functions. Nothing about the crypto is stubbed, so a session that
 * could not truly open its grant would hold nothing and every assertion over it would fail.
 *
 * The policy records are real too: sealed with `encryptPolicyRecord` under the grant's CEK, and their policy keys
 * carried in the slice, one for a grant on the org-level config and two (its own config's and the org-level
 * config's) for a team grant, as the console cuts them.
 */

import { configStepKey, type StepKey } from '@rediacc/shared/advisory';
import {
  type AgentGrantDeletes,
  cutSliceKeys,
  deriveAgentIntentKey,
  deriveAuthTag,
  derivePolicyKey,
  encryptPolicyRecord,
  exportAesKey,
  formatAgentBearer,
  generateCek,
  generateConfigKey,
  generateSdkMaster,
  hashAuthTag,
  newAgentGrantSecret,
  type PolicyRecord,
  type RunSlicePolicyKey,
  runSlicePolicyKey,
  runSliceStepKey,
  type SliceKeys,
  sdkDerive,
  toBase64,
  wrapSliceForAgentGrant,
} from '@rediacc/shared/config-crypto';
import { buildConfigPushPayload, type RdcConfig } from '@rediacc/shared/config-schema';
import { leafPointersOf, wireSections } from '@rediacc/shared/config-slices';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { expect } from 'vitest';

export const EXECUTOR_TOKEN = 'rdt_executor';
export const ORG_ID = 'org-1';
const STORE_ID = 'store-1';
/** The org-level config a team grant's listing carries beside its own. */
export const ORG_CONFIG_ID = 'cfg-org';

/** Everything allowed for every role: the policy a grant runs under unless a case names its own. */
export const OPEN_POLICY: PolicyDocument = {
  version: 1,
  defaults: { commands: { allow: ['*'] } },
};

const pointerOf = (configId: string, teamId: string | null) => `${configId}/${teamId ?? ''}`;

/** The ceiling the account records for a grant: the org-level config for a team grant, none for an org-level one. */
const ceilingOf = (teamId: string | null): string | null =>
  teamId === null ? null : ORG_CONFIG_ID;

export interface FakeGrant {
  grantId: string;
  /** The grant's intent key, when its slice carries one. */
  intentKey?: Uint8Array;
  /** The config's step key, when its slice carries one. */
  stepKey?: StepKey;
  /** The passkey for deletes in the slice, when the person ticked them. */
  deletes?: AgentGrantDeletes;
  teamId: string | null;
  configId: string;
  /** The ceiling the account recorded for a team grant (the org-level config); null for an org-level grant. */
  ceilingConfigId: string | null;
  /** The agent secret, as the Worker posts it (base64url of `S`). */
  secret: string;
  secretBytes: Uint8Array;
  /** What the account stores: SHA-256 of the auth tag. */
  authTagHash: string;
  scope: { readOnly: boolean; tools?: string[]; machines?: string[]; repos?: string[] };
  overrides: { grandRepos: '*' | string[] | null; clusterOps: '*' | string[] | null };
  expiresAt: string;
  /** The version the store holds the config at. */
  version: number;
  /** What the grant's config looks like now. */
  config: RdcConfig;
  /** The grant's leaf keys; wrapped with its policy keys on every open, as the account serves the stored wrap. */
  slice: SliceKeys;
  /** The leaf pointers the slice carries keys for. */
  pointers: string[];
  configKeyVersion: number;
  cekGeneration: number;
  payload: Awaited<ReturnType<typeof buildConfigPushPayload>>;
  sdkDerivedB64: string;
  /** The grant user, as the account reads it for every open. */
  orgRole: 'owner' | 'admin' | 'member';
  userEmail: string;
  teamSlug: string | null;
  /** The policy keys the grant's slice carries; empty for a grant minted with none. */
  policyKeys: RunSlicePolicyKey[];
  /** `configId/teamId` -> the policy record the store holds for it. */
  policyRecords: Map<string, PolicyRecord>;
}

export interface FakeAccount {
  fetch: typeof fetch;
  grants: Map<string, FakeGrant>;
  /** Every request, as `METHOD path`. */
  calls: string[];
  /** Bodies posted to agent-session. */
  openBodies: { grantId: string; authTag: string }[];
  /** Grants the account refuses to open (403 with the one code). */
  refused: Set<string>;
  /** Answer 401 token_expired to the next store request of a token, once. */
  expireNextToken: boolean;
  /** Answer this status to the next agent-session call. */
  failNextOpenWith?: number;
  /** While set, every agent-session call waits for it before it is answered (a slow account, for races). */
  holdOpens?: Promise<void>;
  /** Bodies posted to agent-grant-intents (a call's sealed config change). */
  intentPosts: Record<string, unknown>[];
  /** Answer this status to the next agent-grant-intents post. */
  failNextIntentsWith?: number;
  /** Throw a network error from the next agent-grant-intents post (the request never answers). */
  throwNextIntents?: boolean;
  /**
   * Whether the store admits a team grant's chain to `GET /configs/<org-level config>/policy`, the one read of the
   * ceiling's record. True models that route; false is the account's agent scope as it stands, which admits only the
   * grant's own config (private/account/src/middleware/config-token.ts `enforceAgentScope`).
   */
  admitOrgPolicy: boolean;
  /** Answers the action-request routes; without it they are 404, as on a server without them. */
  actionRequests?: (path: string, init?: RequestInit) => Promise<Response>;
  /** Re-seal a grant's config at a new version. */
  bump(grantId: string, config: RdcConfig): Promise<void>;
  count(prefix: string): number;
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export function configOf(id: string, machine: string): RdcConfig {
  return {
    schemaVersion: 3,
    id,
    version: 1,
    credentials: { ssh: { privateKey: `KEY-${id}` } },
    resources: {
      machines: { [machine]: { ip: '10.9.9.9', user: 'deploy', port: 22 } },
      repositories: {
        demo: {
          grand: 'latest',
          placement: { machine },
          tags: { latest: { repositoryGuid: '11111111-1111-4111-8111-111111111111' } },
        },
      },
    },
    state: { repos: { demo: { latest: { networkId: 2816 } } } },
    encryption: { mode: 'plaintext' },
  };
}

/**
 * The policy records that apply to a grant, sealed under its CEK, and the policy keys its slice carries: its own
 * config, and for a team grant the org-level config too (one key or two, as the console cuts them).
 */
async function sealPolicies(input: {
  configId: string;
  teamId: string | null;
  cek: CryptoKey;
  cekGeneration: number;
  policies: { org?: PolicyDocument; team?: PolicyDocument } | undefined;
  wraps: boolean;
}): Promise<{ policyKeys: RunSlicePolicyKey[]; policyRecords: Map<string, PolicyRecord> }> {
  const { cek, cekGeneration } = input;
  const org = input.policies?.org ?? OPEN_POLICY;
  const pointers: { configId: string; teamId: string | null; document?: PolicyDocument }[] =
    input.teamId === null
      ? [{ configId: input.configId, teamId: null, document: org }]
      : [
          { configId: input.configId, teamId: input.teamId, document: input.policies?.team },
          { configId: ORG_CONFIG_ID, teamId: null, document: org },
        ];
  const policyKeys: RunSlicePolicyKey[] = [];
  const policyRecords = new Map<string, PolicyRecord>();
  for (const pointer of pointers) {
    const binding = { storeId: STORE_ID, configId: pointer.configId, teamId: pointer.teamId };
    if (pointer.document) {
      policyRecords.set(
        pointerOf(pointer.configId, pointer.teamId),
        await encryptPolicyRecord(pointer.document, cek, { ...binding, version: 1, cekGeneration })
      );
    }
    if (!input.wraps) continue;
    const policyKey = await derivePolicyKey(cek, { ...binding, cekGeneration });
    policyKeys.push(
      await runSlicePolicyKey(
        { configId: pointer.configId, teamId: pointer.teamId, cekGeneration },
        policyKey
      )
    );
  }
  return { policyKeys, policyRecords };
}

/**
 * The account's agent scope (private/account/src/middleware/config-token.ts `enforceAgentScope`): a route that
 * addresses no config (the listing among them) is refused, and a route that does must name the grant's config and
 * team. `admitOrgPolicy` adds the one read a team grant's ceiling needs: the org-level config's policy record.
 */
function agentScopeAdmits(
  grant: FakeGrant,
  configId: string | undefined,
  teamId: string | null,
  sub: string,
  admitOrgPolicy: boolean
): boolean {
  if (configId === undefined) return false;
  if (configId === grant.configId && teamId === grant.teamId) return true;
  return (
    admitOrgPolicy &&
    grant.teamId !== null &&
    sub === '/policy' &&
    configId === ORG_CONFIG_ID &&
    teamId === null
  );
}

/** The store's answer to a request the grant's chain may make, once its token checked out. */
function storeAnswer(
  grant: FakeGrant,
  url: string,
  path: string,
  newServerToken: string,
  admitOrgPolicy: boolean
): Response {
  const route = /^\/configs\/([^/]+)(\/.*)?$/.exec(path);
  const teamId = new URL(url).searchParams.get('teamId') || null;
  if (!agentScopeAdmits(grant, route?.[1], teamId, route?.[2] ?? '', admitOrgPolicy)) {
    // The error body carries the rotated token too (error-handler.ts withConfigToken).
    return json(
      {
        error: 'This agent config token reaches only the config of its grant.',
        code: 'agent_config_scope',
        newServerToken,
      },
      403
    );
  }
  if (route?.[2] === '/policy') {
    const record = grant.policyRecords.get(pointerOf(route[1] as string, teamId));
    return json({ newServerToken, policy: record ?? null });
  }
  if (route?.[2] !== undefined) return json({ error: 'not found', newServerToken }, 404);
  return json({
    newServerToken,
    sdk_derived: grant.sdkDerivedB64,
    configData: grant.payload.encryptedBlob,
    envelope: grant.payload.envelope,
    hmac: grant.payload.hmac,
    policy: grant.policyRecords.get(pointerOf(grant.configId, grant.teamId)) ?? null,
  });
}

/** The config a grant is minted over: the one named, else `configOf(configId, machine)`. */
function grantConfigOf(input: {
  configId: string;
  machine: string;
  config?: RdcConfig;
}): RdcConfig {
  return input.config ?? configOf(input.configId, input.machine);
}

/** The step key a grant's slice carries, unless the case mints an older grant. */
function stepKeyFor(
  asks: boolean | undefined,
  configKey: CryptoKey,
  configId: string,
  configKeyVersion: number
): Promise<StepKey> | undefined {
  return asks === false ? undefined : configStepKey(configKey, { configId, configKeyVersion });
}

/** The parts of a slice that not every grant carries. */
function optionalKeys({ intentKey, stepKey, deletes }: FakeGrant) {
  return {
    ...(intentKey ? { intentKey: toBase64(intentKey) } : {}),
    ...(stepKey ? { stepKey: runSliceStepKey(stepKey) } : {}),
    ...(deletes ? { deletes } : {}),
  };
}

export async function makeGrant(input: {
  grantId: string;
  teamId?: string | null;
  configId: string;
  machine: string;
  scope?: FakeGrant['scope'];
  overrides?: FakeGrant['overrides'];
  expiresAt?: string;
  /** The org policy (the org-level config's record) and the team policy (a team grant's own record). */
  policies?: { org?: PolicyDocument; team?: PolicyDocument };
  orgRole?: FakeGrant['orgRole'];
  userEmail?: string;
  /** False mints the grant with no policy key in its slice, as no grant may be any more. */
  wraps?: boolean;
  /** The leaves the grant's slice carries keys for; every leaf of the config by default. */
  pointers?: (config: RdcConfig) => string[];
  /** False mints the grant with no intent key in its slice (a grant that cannot return a change). */
  intents?: boolean;
  /** False mints the grant with no step key, as grants were before a person could be asked. */
  asks?: boolean;
  /** The passkey a delete may be signed with, as the person's tick puts it into the slice. */
  deletes?: AgentGrantDeletes;
  /** The config the grant is minted over, its slice cut from this config's leaves; `configOf(configId, machine)` by default. */
  config?: RdcConfig;
}): Promise<FakeGrant & { cek: CryptoKey; sdkDerived: CryptoKey; configKey: CryptoKey }> {
  const teamId = input.teamId ?? null;
  const secretBytes = newAgentGrantSecret();
  const bearer = formatAgentBearer(input.grantId, secretBytes);
  const secret = bearer.slice(bearer.indexOf('.') + 1);
  const authTagHash = await hashAuthTag(await deriveAuthTag(secretBytes));
  const cek = await generateCek();
  const configKey = await generateConfigKey();
  const cekGeneration = 1;
  const configKeyVersion = 1;
  const sdkEpoch = 777;
  const sdkDerived = await sdkDerive(generateSdkMaster(), sdkEpoch);
  const config = grantConfigOf(input);
  const payload = await buildConfigPushPayload(config, {
    storeId: STORE_ID,
    ...(teamId ? { teamId } : {}),
    version: 4,
    sdkEpoch,
    sdkDerived,
    cek,
    cekGeneration,
    configKey: { key: configKey, version: configKeyVersion, cekGeneration },
  });
  const { policyKeys, policyRecords } = await sealPolicies({
    configId: input.configId,
    teamId,
    cek,
    cekGeneration,
    policies: input.policies,
    wraps: input.wraps !== false,
  });
  const binding = { storeId: STORE_ID, configId: input.configId, teamId };
  const pointers = (input.pointers ?? ((c: RdcConfig) => leafPointersOf(wireSections(c))))(config);
  const slice = await cutSliceKeys(configKey, { ...binding, configKeyVersion }, pointers);
  const intentKey =
    input.intents === false
      ? undefined
      : await deriveAgentIntentKey(configKey, { ...binding, configKeyVersion }, input.grantId);
  const stepKey = await stepKeyFor(input.asks, configKey, input.configId, configKeyVersion);
  return {
    intentKey,
    stepKey,
    deletes: input.deletes,
    grantId: input.grantId,
    teamId,
    configId: input.configId,
    ceilingConfigId: ceilingOf(teamId),
    secret,
    secretBytes,
    authTagHash,
    scope: input.scope ?? { readOnly: false },
    overrides: input.overrides ?? { grandRepos: null, clusterOps: null },
    expiresAt: input.expiresAt ?? new Date(Date.now() + 3_600_000).toISOString(),
    version: 4,
    config,
    slice,
    pointers,
    configKeyVersion,
    cekGeneration,
    payload,
    sdkDerivedB64: toBase64(await exportAesKey(sdkDerived)),
    orgRole: input.orgRole ?? 'owner',
    userEmail: input.userEmail ?? `person-${input.grantId}@example.test`,
    teamSlug: teamId ? `slug-${teamId}` : null,
    policyKeys,
    policyRecords,
    cek,
    sdkDerived,
    configKey,
  };
}

/** The fake account over `grants`. Tokens rotate on every store request, as the real store's do. */
export function fakeAccount(
  grants: (FakeGrant & { cek: CryptoKey; sdkDerived: CryptoKey; configKey: CryptoKey })[]
): FakeAccount {
  const byId = new Map(grants.map((g) => [g.grantId, g]));
  /** token -> grant id; a rotated token replaces its predecessor. */
  const tokens = new Map<string, string>();
  let serial = 0;
  const mint = (grantId: string): string => {
    serial += 1;
    const token = `rct_${grantId}_${serial}`;
    tokens.set(token, grantId);
    return token;
  };
  /** `POST /configs/agent-session` under the executor's bearer. A tag that is not the grant's is refused, as the account refuses it. */
  const openSession = async (init?: RequestInit): Promise<Response> => {
    expect(init?.headers).toMatchObject({ authorization: `Bearer ${EXECUTOR_TOKEN}` });
    const body = JSON.parse(init?.body as string) as { grantId: string; authTag: string };
    account.openBodies.push(body);
    if (account.failNextOpenWith) {
      const status = account.failNextOpenWith;
      account.failNextOpenWith = undefined;
      return json({ error: 'down' }, status);
    }
    const grant = byId.get(body.grantId);
    const tagMatches =
      grant !== undefined && (await hashAuthTag(body.authTag)) === grant.authTagHash;
    if (!grant || !tagMatches || account.refused.has(body.grantId)) {
      return json({ error: 'refused', code: 'agent_session_refused' }, 403);
    }
    const wrappedSlice = await wrapSliceForAgentGrant(
      {
        v: 1,
        slice: grant.slice,
        baseVersion: 4,
        policy: grant.policyKeys,
        ...optionalKeys(grant),
      },
      grant.secretBytes,
      {
        grantId: grant.grantId,
        storeId: STORE_ID,
        configId: grant.configId,
        teamId: grant.teamId,
        configKeyVersion: grant.configKeyVersion,
        cekGeneration: grant.cekGeneration,
      }
    );
    return json({
      wrappedSlice,
      configKeyVersion: grant.configKeyVersion,
      cekGeneration: grant.cekGeneration,
      storeId: STORE_ID,
      configId: grant.configId,
      teamId: grant.teamId,
      ceilingConfigId: grant.ceilingConfigId,
      configToken: mint(grant.grantId),
      expiresAt: grant.expiresAt,
      overrides: grant.overrides,
      scope: grant.scope,
      orgRole: grant.orgRole,
      userEmail: grant.userEmail,
      teamSlug: grant.teamSlug,
    });
  };

  /** The config store: a config token, no Authorization; every answer rotates the token. */
  const storeRequest = (url: string, path: string, init?: RequestInit): Response => {
    const token = (init?.headers as Record<string, string>)['X-Config-Token'];
    const grantId = tokens.get(token);
    if (account.expireNextToken) {
      account.expireNextToken = false;
      return json({ code: 'token_expired', error: 'expired' }, 401);
    }
    const grant = grantId === undefined ? undefined : byId.get(grantId);
    if (!grant) return json({ code: 'invalid_token', error: 'unknown' }, 401);
    tokens.delete(token);
    return storeAnswer(grant, url, path, mint(grant.grantId), account.admitOrgPolicy);
  };

  /** `POST /agent-grant-intents` under the executor's bearer: the sealed change of one call. */
  const postIntents = (init?: RequestInit): Response => {
    expect(init?.headers).toMatchObject({ authorization: `Bearer ${EXECUTOR_TOKEN}` });
    const body = JSON.parse(init?.body as string) as Record<string, unknown>;
    account.intentPosts.push(body);
    if (account.throwNextIntents) {
      account.throwNextIntents = undefined;
      throw new TypeError('fetch failed');
    }
    if (account.failNextIntentsWith) {
      const status = account.failNextIntentsWith;
      account.failNextIntentsWith = undefined;
      return json({ error: 'refused', code: 'agent_intents_refused' }, status);
    }
    return json({ id: `ai-${account.intentPosts.length}` });
  };

  /** The posts an executor makes with its own token; undefined for a request of the grant's chain. */
  const posted = (path: string, init?: RequestInit): Promise<Response> | undefined => {
    if (path === '/configs/agent-session') {
      return (account.holdOpens ?? Promise.resolve()).then(() => openSession(init));
    }
    if (path === '/agent-grant-intents') return Promise.resolve(postIntents(init));
    if (path.startsWith('/action-requests')) {
      return account.actionRequests?.(path, init) ?? Promise.resolve(json({ error: 'none' }, 404));
    }
    return undefined;
  };

  const account: FakeAccount = {
    grants: byId,
    intentPosts: [],
    calls: [],
    openBodies: [],
    refused: new Set(),
    expireNextToken: false,
    admitOrgPolicy: true,
    count: (prefix) => account.calls.filter((call) => call.startsWith(prefix)).length,
    async bump(grantId, config) {
      const grant = byId.get(grantId) as (typeof grants)[number];
      grant.version += 1;
      grant.config = config;
      grant.payload = await buildConfigPushPayload(config, {
        storeId: STORE_ID,
        ...(grant.teamId ? { teamId: grant.teamId } : {}),
        version: grant.version,
        sdkEpoch: 777,
        sdkDerived: grant.sdkDerived,
        cek: grant.cek,
        cekGeneration: grant.cekGeneration,
        configKey: {
          key: grant.configKey,
          version: grant.configKeyVersion,
          cekGeneration: grant.cekGeneration,
        },
      });
    },
    fetch: ((url: string | URL, init?: RequestInit) => {
      const path = new URL(String(url)).pathname.replace('/account/api/v1', '');
      const method = init?.method ?? 'GET';
      account.calls.push(`${method} ${path}`);
      const asked = method === 'POST' ? posted(path, init) : undefined;
      return asked ?? Promise.resolve(storeRequest(String(url), path, init));
    }) as unknown as typeof fetch,
  };
  return account;
}
