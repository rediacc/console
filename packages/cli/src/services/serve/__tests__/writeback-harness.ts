/**
 * The container executor tests' account server and executor.
 *
 * The fake account server keeps one config the way the real one does: as the
 * ciphertext the last push sent, behind a compare-and-swap on its version, with
 * config tokens that rotate on every use and allow three uses each. A push must
 * prove every committed key it drops with a tombstone equal to the stored
 * commitment, as the server's anti-downgrade rule demands. The executor never
 * pushes (it holds no CEK, PLAN-config-modes D1); `externalPush` stands in for
 * a client applying a run's write intents, and the test reads the result back
 * by decrypting what the fake stored.
 *
 * `bootContainerExecutor` runs the real serve app in container mode over real
 * HTTP, with a real X25519 v3 channel grant: every command is a sealed frame
 * carrying the run slice the client cut from the store's current document
 * (slice-fixture.ts), so the wiring from the sliced loader to request scope is
 * the production one. Nothing about the crypto is stubbed.
 */

import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import { configStepKey, type StepKey } from '@rediacc/shared/advisory';
import { CLI_CONTRACT_VERSION, getCommand } from '@rediacc/shared/cli-contract';
import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import {
  APPROVAL_ATTESTATION_TTL_MS,
  type ConfigEnvelope,
  cutSliceKeys,
  derivePolicyKey,
  describeRun,
  ExecChannelClient,
  encodeFrameHeader,
  encodeRunDescriptor,
  encryptPolicyRecord,
  exportAesKey,
  generateCek,
  generateSdkMaster,
  openResponseStream,
  type RequestKeys,
  RUN_ADMISSION_HEADER,
  RUN_DESCRIPTOR_HEADER,
  RUN_SLICE_TTL_MS,
  type RunAdmission,
  type RunSlice,
  runSlicePolicyKey,
  runSliceStepKey,
  SEALED_REQUEST_CONTENT_TYPE,
  SEALED_REQUEST_HEADER,
  type SealedPass,
  type SignedSessionOffer,
  sdkDerive,
  sealRequest,
  signRunAdmission,
  stepKeyOfSlice,
  toBase64,
  unwrapEnvelopeConfigKey,
} from '@rediacc/shared/config-crypto';
import { fullConfigToRdcConfig } from '@rediacc/shared/config-crypto/rotation';
import {
  buildConfigPushPayload,
  decryptConfigPullPayload,
  envelopeConfigKeyWrap,
  type RdcConfig,
} from '@rediacc/shared/config-schema';
import {
  documentFromSections,
  leafPointersOf,
  mergeWriteIntents,
  settingsAfterSave,
  settingsReadBy,
  type WriteIntents,
  wireSections,
} from '@rediacc/shared/config-slices';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { omitKey } from '../../../utils/omit-key.js';
import type { ExecuteOptions, ExecuteResult, Executor } from '../../executor/types.js';
import { AuthVerifier } from '../auth.js';
import { createContainerConfigLoaders, createExecutorGrantRecorder } from '../container-config.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { authorize } from '../policy.js';
import { createServeApp } from '../server.js';
import { SessionStore } from '../sessions.js';
import { offerClaims, sealToOfferWithChannel } from './grant-fixture.js';

export const OWNER_TOKEN = 'rdt_owner';
/** The token the account server itself sends the same owner's requests with (`proxy:attest`). */
export const ACCOUNT_TOKEN = 'rdt_account_leg';
export const EXECUTOR_TOKEN = 'rdt_executor';
export const STORE_ID = 'store-1';
export const CONFIG_ID = '00000000-0000-4000-8000-0000000000aa';
const ACCOUNT_URL = 'https://account.test';
const TOKEN_MAX_USES = 3;

const PRINCIPALS: Record<string, unknown> = {
  [EXECUTOR_TOKEN]: {
    active: true,
    scopes: ['proxy:exec', 'audit:write'],
    orgId: 'org-1',
    teamId: null,
    createdByUserId: 'user-executor',
    userEmail: 'executor@example.com',
    orgRole: 'admin',
  },
  [OWNER_TOKEN]: {
    active: true,
    scopes: ['proxy:exec'],
    orgId: 'org-1',
    teamId: null,
    createdByUserId: 'user-owner',
    userEmail: 'owner@example.com',
    orgRole: 'owner',
  },
  [ACCOUNT_TOKEN]: {
    active: true,
    scopes: ['proxy:exec', 'proxy:attest'],
    orgId: 'org-1',
    teamId: null,
    createdByUserId: 'user-owner',
    userEmail: 'owner@example.com',
    orgRole: 'owner',
  },
};

/** A PUT the fake accepted or refused, with what it carried. */
interface PutRecord {
  version: number;
  status: number;
  removedKeys: string[];
  /** The pushed envelope's version, content-key version and wrap, as the executor sealed them. */
  envelopeVersion: number;
  configKeyVersion: number | undefined;
  wrappedConfigKey: string | undefined;
}

interface StoredCommitments {
  fckSalt: string;
  fields: Record<string, { hmac: string; kind: string }>;
  removed?: Record<string, { hmac: string; kind: string }>;
  migrated?: unknown;
}

interface StoredEnvelope {
  envelopeVersion: number;
  configId: string;
  version: number;
  teamId: string | null;
  lastModified: string;
  sdkEpoch: number;
  commitments: StoredCommitments;
  wrappedConfigKey?: string;
  configKeyVersion?: number;
  cekGeneration?: number;
}

/** The store's CEK generation: the one the fake's key belongs to, named by /session and every pull. */
export const FAKE_CEK_GENERATION = 1;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export interface FakeConfigStore {
  cek: CryptoKey;
  fetch: typeof fetch;
  /** The config as the store holds it, decrypted with the session key. */
  current(): Promise<RdcConfig>;
  version(): number;
  /** One earlier version, as the store keeps it. */
  at(version: number): Promise<RdcConfig>;
  puts: PutRecord[];
  pulls: number;
  /** GET /configs listings, the version check a warm session makes before each command. */
  listings: number;
  /** Bodies of every executor-token mint. */
  mints: { userId: string; sessionId: string; write?: boolean }[];
  /** Push an edit as another device would, bumping the version. */
  externalPush(edit: (config: RdcConfig) => RdcConfig): Promise<void>;
  /** Called before the fake answers a PUT, after the token check: a test injects a racing push here. */
  beforePut?: () => Promise<void>;
  /** When false, answers carry no rotated token, so the executor reuses one token until it is spent. */
  rotate: boolean;
  /** When true, a minted token is born spent (every use answers 401 token_exhausted). */
  mintSpent: boolean;
  /** Config requests refused with 401 because their token was spent. */
  exhausted: number;
  /** The generation the /session answer names; undefined models an answer that names none. */
  sessionCekGeneration: number | undefined;
  /** The stored envelope as the fake holds it (its version and content-key wrap included). */
  storedEnvelope(): {
    envelopeVersion: number;
    configKeyVersion?: number;
    wrappedConfigKey?: string;
  };
}

/** A policy that lets every command through, grand repos included: the writeback tests exercise the push, not the policy. */
export const OPEN_POLICY: PolicyDocument = {
  version: 1,
  defaults: { commands: { allow: ['*'] }, allowGrandRepos: true },
};

/**
 * A fake account server holding `initial`, encrypted under a fresh config key, with `policy` (when
 * given) as the config's policy record, served beside the blob on every pull.
 */
export async function createFakeConfigStore(
  seed: RdcConfig,
  policy?: PolicyDocument
): Promise<FakeConfigStore> {
  // The document's id is the config id the envelope (and its AAD binding) carries.
  const initial = { ...seed, id: CONFIG_ID };
  const cek = await generateCek();
  const sdkEpoch = 4242;
  const sdkDerived = await sdkDerive(generateSdkMaster(), sdkEpoch);
  const sdkDerivedB64 = toBase64(await exportAesKey(sdkDerived));
  const first = await buildConfigPushPayload(initial, {
    storeId: STORE_ID,
    version: initial.version,
    sdkEpoch,
    sdkDerived,
    cek,
    cekGeneration: FAKE_CEK_GENERATION,
  });
  const policyRecord = policy
    ? await encryptPolicyRecord(policy, cek, {
        storeId: STORE_ID,
        configId: CONFIG_ID,
        teamId: null,
        version: 1,
        cekGeneration: FAKE_CEK_GENERATION,
      })
    : null;
  let stored = {
    version: initial.version,
    encryptedBlob: first.encryptedBlob,
    envelope: first.envelope as unknown as StoredEnvelope,
    hmac: first.hmac,
  };
  const tokens = new Map<string, { uses: number; writable: boolean }>();
  const grants = new Map<string, string>();
  let tokenSeq = 0;

  const issue = (writable: boolean, spent = false): string => {
    tokenSeq += 1;
    const token = `rct_${tokenSeq}`;
    tokens.set(token, { uses: spent ? TOKEN_MAX_USES : 0, writable });
    return token;
  };

  const earlier = new Map<number, RdcConfig>();
  const decryptStored = async (): Promise<RdcConfig> => {
    const decrypted = await decryptConfigPullPayload(
      {
        envelope: stored.envelope as never,
        encryptedBlob: stored.encryptedBlob,
        hmac: stored.hmac,
      },
      { cek, sdkDerived, binding: { storeId: STORE_ID, configId: CONFIG_ID, teamId: null } }
    );
    return { ...fullConfigToRdcConfig(decrypted), version: stored.version };
  };

  /** The server's anti-downgrade rule: a stored key may vanish only against a tombstone equal to it. */
  const tombstonesProve = (pushed: StoredCommitments): boolean => {
    const before = stored.envelope.commitments.fields;
    for (const [key, commitment] of Object.entries(before)) {
      if (key in pushed.fields) continue;
      if (pushed.removed?.[key]?.hmac !== commitment.hmac) return false;
    }
    return true;
  };

  /** Claim one use of the presented token: the answer's rotation field and whether it may write, or a 401 answer. */
  const claim = (
    token: string
  ): { rotated: Record<string, string>; writable: boolean } | Response => {
    const entry = tokens.get(token);
    if (!entry)
      return json({ error: 'Config auth failed: invalid_token', code: 'invalid_token' }, 401);
    if (entry.uses >= TOKEN_MAX_USES) {
      fake.exhausted += 1;
      return json({ error: 'Config auth failed: token_exhausted', code: 'token_exhausted' }, 401);
    }
    entry.uses += 1;
    return {
      rotated: fake.rotate ? { newServerToken: issue(entry.writable) } : {},
      writable: entry.writable,
    };
  };

  /** The stored document replaced by an accepted push; the server keeps neither tombstones nor the v2 key map. */
  const store = (body: { version: number; encryptedBlob: string; envelope: StoredEnvelope }) => {
    const kept = omitKey(omitKey(body.envelope.commitments, 'removed'), 'migrated');
    stored = {
      version: body.version,
      encryptedBlob: body.encryptedBlob,
      envelope: { ...body.envelope, commitments: kept },
      hmac: null,
    };
  };

  /** The server's envelope rule: v5 only, carrying its wrap under the store's generation, never lowering the content-key version. */
  const envelopeRefusal = (
    envelope: StoredEnvelope,
    rotated: Record<string, string>
  ): Response | undefined => {
    if (envelope.envelopeVersion !== 5) {
      return json({ ...rotated, error: 'requires v5', code: 'unsupported_envelope_version' }, 400);
    }
    const keyVersionLowered =
      (stored.envelope.configKeyVersion ?? 0) > (envelope.configKeyVersion ?? 0);
    if (
      !envelope.wrappedConfigKey ||
      envelope.cekGeneration !== FAKE_CEK_GENERATION ||
      keyVersionLowered
    ) {
      return json({ ...rotated, error: 'envelope v5 key fields', code: 'envelope_mismatch' }, 400);
    }
    return undefined;
  };

  /** The refusal a push meets: the envelope rule, a lost compare-and-swap, or a dropped key without its tombstone. */
  const casRefusal = (
    body: { version: number; envelope: StoredEnvelope },
    rotated: Record<string, string>
  ): Response | undefined => {
    const envelope = envelopeRefusal(body.envelope, rotated);
    if (envelope) return envelope;
    if (body.version !== stored.version + 1) {
      return json({ ...rotated, error: 'Version conflict' }, 409);
    }
    if (!tombstonesProve(body.envelope.commitments)) {
      return json(
        { ...rotated, error: 'precondition', code: 'precondition_failed', mismatchedPaths: [] },
        409
      );
    }
    return undefined;
  };

  /** POST /configs/session and GET /configs/:id answers. */
  const sessionAnswer = (rotated: Record<string, string>): Response =>
    json({
      ...rotated,
      server_secret: toBase64(new Uint8Array(32)),
      sdk_derived: sdkDerivedB64,
      sdkEpoch,
      ...(fake.sessionCekGeneration === undefined
        ? {}
        : { cekGeneration: fake.sessionCekGeneration }),
    });
  const pullAnswer = (rotated: Record<string, string>): Response => {
    fake.pulls += 1;
    return json({
      ...rotated,
      sdk_derived: sdkDerivedB64,
      configData: stored.encryptedBlob,
      envelope: stored.envelope,
      hmac: stored.hmac,
      cekGeneration: FAKE_CEK_GENERATION,
      // The account server serves the policy record beside the config.
      policy: policyRecord,
    });
  };

  /** PUT /configs/:id: read-only refusal, compare-and-swap, the tombstone rule, then the store. */
  const put = async (
    rotated: Record<string, string>,
    writable: boolean,
    raw: string
  ): Promise<Response> => {
    if (!writable) {
      return json(
        { ...rotated, error: 'This config token is read-only.', code: 'read_only_token' },
        403
      );
    }
    await fake.beforePut?.();
    const body = JSON.parse(raw) as {
      version: number;
      encryptedBlob: string;
      envelope: StoredEnvelope;
    };
    const removedKeys = Object.keys(body.envelope.commitments.removed ?? {});
    const refusal = casRefusal(body, rotated);
    fake.puts.push({
      version: body.version,
      status: refusal?.status ?? 200,
      removedKeys,
      envelopeVersion: body.envelope.envelopeVersion,
      configKeyVersion: body.envelope.configKeyVersion,
      wrappedConfigKey: body.envelope.wrappedConfigKey,
    });
    if (refusal) return refusal;
    store(body);
    return json({ ...rotated, version: body.version, sdkEpoch });
  };

  /** The X-Config-Token a call carries; empty when it carries none, which `claim` answers 401. */
  const configTokenOf = (init?: RequestInit): string =>
    ((init?.headers ?? {}) as Partial<Record<string, string>>)['X-Config-Token'] ?? '';

  const configCall = (href: string, init?: RequestInit): Promise<Response> => {
    const claimed = claim(configTokenOf(init));
    if (claimed instanceof Response) return Promise.resolve(claimed);
    let kind = 'config';
    if (href.endsWith('/configs/session')) kind = 'session';
    else if (href.endsWith('/configs')) kind = 'list';
    const call = `${init?.method ?? 'GET'} ${kind}`;
    switch (call) {
      case 'GET list':
        fake.listings += 1;
        return Promise.resolve(
          json({
            ...claimed.rotated,
            configs: [
              { configId: CONFIG_ID, teamId: null, version: stored.version, lastModified: '' },
            ],
          })
        );
      case 'PUT config':
        return put(claimed.rotated, claimed.writable, init?.body as string);
      case 'POST session':
        return Promise.resolve(sessionAnswer(claimed.rotated));
      case 'GET config':
        return Promise.resolve(pullAnswer(claimed.rotated));
      default:
        throw new Error(`unexpected config call: ${call} ${href}`);
    }
  };

  /** POST /configs/executor-grant: the grantor is the presented bearer's creator. */
  const recordGrant = (raw: string): Response => {
    const body = JSON.parse(raw) as { sessionId: string; token: string };
    const grantor = (PRINCIPALS[body.token] as { createdByUserId?: string } | undefined)
      ?.createdByUserId;
    if (!grantor) return json({ error: 'refused' }, 403);
    grants.set(body.sessionId, grantor);
    return json({ ok: true });
  };

  /** POST /configs/executor-token: minted only for the recorded grantor of the session. */
  const mint = (raw: string): Response => {
    const body = JSON.parse(raw) as { userId: string; sessionId: string; write?: boolean };
    fake.mints.push(body);
    if (grants.get(body.sessionId) !== body.userId) return json({ error: 'not granted' }, 403);
    return json({
      token: issue(body.write === true, fake.mintSpent),
      storeId: STORE_ID,
      serverSecret: toBase64(new Uint8Array(32)),
      configs: [{ configId: CONFIG_ID, teamId: null, version: stored.version }],
    });
  };

  const accountFetch = ((url: string | URL, init?: RequestInit) => {
    const href = String(url);
    const raw = init?.body as string;
    if (href.includes('/proxy/introspect')) {
      const body = JSON.parse(raw) as { token: string };
      return Promise.resolve(json(PRINCIPALS[body.token] ?? { active: false }));
    }
    if (href.includes('/configs/executor-grant')) return Promise.resolve(recordGrant(raw));
    if (href.includes('/configs/executor-token')) return Promise.resolve(mint(raw));
    if (href.includes('/configs/') || href.endsWith('/configs')) return configCall(href, init);
    throw new Error(`unexpected account call: ${href}`);
  }) as typeof fetch;

  const fake: FakeConfigStore = {
    cek,
    fetch: accountFetch,
    current: decryptStored,
    version: () => stored.version,
    puts: [],
    pulls: 0,
    listings: 0,
    mints: [],
    rotate: true,
    mintSpent: false,
    exhausted: 0,
    sessionCekGeneration: FAKE_CEK_GENERATION,
    storedEnvelope: () => stored.envelope,
    async at(version) {
      const kept = version === stored.version ? await decryptStored() : earlier.get(version);
      if (!kept) throw new Error(`the store keeps no version ${version}`);
      return structuredClone(kept);
    },
    async externalPush(edit) {
      const base = await decryptStored();
      earlier.set(stored.version, base);
      const next = edit(structuredClone(base));
      const payload = await buildConfigPushPayload(next, {
        storeId: STORE_ID,
        version: stored.version + 1,
        sdkEpoch,
        sdkDerived,
        cek,
        cekGeneration: FAKE_CEK_GENERATION,
        prior: {
          envelopeVersion: 5,
          fckSalt: stored.envelope.commitments.fckSalt,
          base,
          configKey: envelopeConfigKeyWrap(stored.envelope),
        },
      });
      const envelope = payload.envelope as unknown as StoredEnvelope;
      const kept = omitKey(omitKey(envelope.commitments, 'removed'), 'migrated');
      stored = {
        version: stored.version + 1,
        encryptedBlob: payload.encryptedBlob,
        envelope: { ...envelope, commitments: kept },
        hmac: null,
      };
    },
  };
  return fake;
}

/** A fake renet: records every call; `answer` decides each result (success by default). */
export function fakeRenet(answer?: (options: ExecuteOptions) => ExecuteResult): {
  executor: Executor;
  calls: ExecuteOptions[];
} {
  const calls: ExecuteOptions[] = [];
  return {
    calls,
    executor: {
      execute(options): Promise<ExecuteResult> {
        calls.push(options);
        const done = { success: true, exitCode: 0, durationMs: 1 };
        // A machine that uses no network number says so with an empty list.
        if (options.functionName === 'network_used') {
          return Promise.resolve({ ...done, stdout: '[]' });
        }
        return Promise.resolve(answer?.(options) ?? { ...done, stdout: '' });
      },
    },
  };
}

/** The result line of a /v1/command response. */
export interface CommandResultLine {
  kind: 'result';
  result: {
    success: boolean;
    exitCode: number;
    error?: string;
    errorCode?: string;
    jobId?: string;
  };
  stdout?: string;
  stderr?: string;
  /** The run's net config change, for the client to apply and push (sliced-config.ts). */
  configIntents?: WriteIntents;
}

/** The clear request body of a command, sealed into its frame by `post`. */
export interface CommandBody {
  pathKey: string;
  params: Record<string, unknown>;
  positionals: Record<string, unknown>;
  /** The run's id; a sealed run always carries one (its descriptor names it), generated when absent. */
  requestId?: string;
  background?: boolean;
  agent?: boolean;
  confirmed?: boolean;
  confirmedQuestion?: string;
}

export interface PostOptions {
  signal?: AbortSignal;
  /** The session to run under; the last one `grantKey` granted when absent. */
  sessionId?: string;
  /** The run's slice; cut from the store's current document for the command when absent, none when null. */
  slice?: RunSlice | null;
  /** The scoped keys sealed beside the run (its tail key, its conversation key). */
  keys?: RequestKeys;
  /** The approved request that rdc hands over beside the run. */
  pass?: SealedPass;
  /** The run comes from the account server, which let it in by this way. */
  admittedBy?: RunAdmission;
}

export interface ContainerExecutor {
  baseUrl: string;
  sessions: SessionStore;
  /** Open a session and grant it a v3 sealed channel over real X25519; answers the session id. */
  grantKey(): Promise<string>;
  /**
   * POST one command as a sealed frame on a granted session, and answer the opened response: the
   * executor's status and its plain body.
   */
  post(body: CommandBody, options?: PostOptions): Promise<Response>;
  /**
   * Poll a handed-back job as a sealed GET on the latest granted session, carrying the slice of the
   * run that started it, the way the console does; the client saves the poll's write intents.
   */
  poll(
    jobId: string,
    query: string,
    run: CommandBody,
    /** The slice's pointers, when not the run's own resolution. */
    pointers?: string[]
  ): Promise<{ status: number; body: Record<string, unknown> }>;
  /** Run one command; answers its result line. */
  command(
    pathKey: string,
    params: Record<string, unknown>,
    positionals: Record<string, unknown>,
    extra?: { background?: boolean; admittedBy?: RunAdmission }
  ): Promise<CommandResultLine>;
  close(): Promise<void>;
}

/**
 * Seal and send one request with the client's other requests held back until the executor has
 * answered its headers, as the console's sealed session does (`proxy-sealed-session.ts`): the
 * executor opens requests strictly in counter order, so a request sealed second but delivered
 * first is refused as a gap.
 */
const sendQueues = new WeakMap<ExecChannelClient, Promise<unknown>>();
export function sendInOrder<T>(client: ExecChannelClient, work: () => Promise<T>): Promise<T> {
  const run = (sendQueues.get(client) ?? Promise.resolve()).then(work);
  sendQueues.set(
    client,
    run.catch(() => undefined)
  );
  return run;
}

/** The fixed test step key bytes a slice cut without its content key carries (any 32 bytes do for the executor). */
const TEST_STEP_KEY_BYTES = new Uint8Array(32).fill(0x5a);

/** The key a run sent with no slice is keyed under: no slice carries it, so the executor cannot check the digest. */
const UNSENT_STEP_KEY: StepKey = {
  configId: 'unsent',
  configKeyVersion: 0,
  key: TEST_STEP_KEY_BYTES,
};

/**
 * The slice with its step key (AP17): a slice already carrying one is kept, else it is given the fixed test key bound
 * to the config and content-key version of its leaf keys, as parseRunSlice requires.
 */
export function withStepKey(slice: RunSlice | null | undefined): RunSlice | undefined {
  if (!slice) return undefined;
  if (slice.stepKey) return slice;
  return {
    ...slice,
    stepKey: runSliceStepKey({
      configId: slice.slice.configId,
      configKeyVersion: slice.slice.configKeyVersion,
      key: TEST_STEP_KEY_BYTES,
    }),
  };
}

/** The step key a run's descriptor is keyed under: its slice's, else the {@link UNSENT_STEP_KEY}. */
export function descriptorKeyOf(slice: RunSlice | undefined): StepKey {
  return slice ? stepKeyOfSlice(slice) : UNSENT_STEP_KEY;
}

/**
 * POST one command to `baseUrl` as a sealed frame on `sessionId`'s channel, the way the console
 * does, and answer the opened response: the executor's status and its plain body. A refusal ahead
 * of the channel (an unknown session, a malformed frame) is answered as it came, in clear JSON.
 */
export async function postSealed(call: {
  baseUrl: string;
  client: ExecChannelClient;
  sessionId: string;
  body: CommandBody;
  slice?: RunSlice | null;
  keys?: RequestKeys;
  pass?: SealedPass;
  signal?: AbortSignal;
  bearer?: string;
  admittedBy?: RunAdmission;
  /**
   * The store the client saves the run's config change to, as the console does: each flush
   * (`config-intents` line) is applied and pushed, then confirmed to the executor, and the result
   * line's remaining change is applied too. Absent, a flush is left unanswered.
   */
  saveTo?: FakeConfigStore;
}): Promise<Response> {
  const { client } = call;
  const slice = withStepKey(call.slice);
  const body = { ...call.body, requestId: call.body.requestId ?? randomUUID() };
  const entry = getCommand(body.pathKey);
  if (!entry) throw new Error(`${body.pathKey} is not in the contract`);
  // AP17: the descriptor's digest is keyed under the step key the slice carries; a run sent with no slice is
  // keyed under a key the executor never sees, so it is refused as the console's would be.
  const described = await describeRun(entry, body, descriptorKeyOf(slice));
  const descriptor = encodeRunDescriptor(described);
  const bearer = call.bearer ?? (call.admittedBy ? ACCOUNT_TOKEN : OWNER_TOKEN);
  const admission =
    call.admittedBy &&
    (await signRunAdmission(
      {
        ...{ digest: described.digest, by: call.admittedBy, sessionId: call.sessionId },
        ...{ userId: 'user-owner', orgId: 'org-1' },
        expiresAt: Date.now() + APPROVAL_ATTESTATION_TTL_MS,
      },
      bearer
    ));
  const { frame, response } = await sendInOrder(client, async () => {
    const sealed = await sealRequest(client, {
      method: 'POST',
      path: PROXY_ROUTES.command,
      contentType: 'application/json',
      body: toBase64(
        new TextEncoder().encode(JSON.stringify({ contractVersion: CLI_CONTRACT_VERSION, ...body }))
      ),
      ...(slice ? { slice } : {}),
      ...(call.keys ? { keys: call.keys } : {}),
      ...(call.pass ? { pass: call.pass } : {}),
    });
    const answered = await fetch(`${call.baseUrl}${PROXY_ROUTES.command}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${bearer}`,
        'content-type': SEALED_REQUEST_CONTENT_TYPE,
        'x-config-session': call.sessionId,
        [RUN_DESCRIPTOR_HEADER]: descriptor,
        ...(admission ? { [RUN_ADMISSION_HEADER]: admission } : {}),
      },
      body: JSON.stringify(sealed),
      ...(call.signal ? { signal: call.signal } : {}),
    });
    return { frame: sealed, response: answered };
  });
  if (!response.body || response.headers.get('content-type')?.includes('application/json')) {
    return response;
  }
  const opened = await openResponseStream(client, frame.n, response.body);
  let plain = opened.body;
  let saved: Promise<void> = Promise.resolve();
  if (call.saveTo) {
    const [tapped, returned] = opened.body.tee();
    saved = saveRunChanges(tapped, call.saveTo, (ack) => postIntentAck(call, ack));
    plain = returned;
  }
  const answer = new Response(plain, {
    status: opened.head.status,
    ...(opened.head.contentType ? { headers: { 'content-type': opened.head.contentType } } : {}),
  });
  runSaves.set(answer, saved);
  return answer;
}

/** The client's save of each run's config change, keyed by the response `postSealed` answered. */
const runSaves = new WeakMap<Response, Promise<void>>();

/** Settles once the client has saved every change of the run `response` answered. */
export function savedOf(response: Response): Promise<void> {
  return runSaves.get(response) ?? Promise.resolve();
}

/** The settings each run of a store was left with by its last save, by the version that save made. */
const afterSaves = new WeakMap<FakeConfigStore, Map<number, Record<string, unknown>>>();

/** Save a run's write intents the way the console does: merged into the newest copy of the store, pushed. */
function applyToStore(store: FakeConfigStore, intents: WriteIntents): Promise<void> {
  // One save at a time per store, as the console's compare-and-swap push allows: each applies to the newest copy.
  const own = afterSaves.get(store) ?? new Map<number, Record<string, unknown>>();
  afterSaves.set(store, own);
  const save = (clientSaves.get(store) ?? Promise.resolve()).then(async () => {
    const read = await settingsReadBy(intents, { saves: own }, async (version) =>
      wireSections(await store.at(version))
    );
    await store.externalPush((newest) =>
      documentFromSections(
        mergeWriteIntents(wireSections(newest), intents.intents, read.sections).sections,
        {
          id: newest.id,
          version: newest.version,
        }
      )
    );
    own.set(store.version(), settingsAfterSave(read, intents.intents));
  });
  clientSaves.set(
    store,
    save.catch(() => undefined)
  );
  return save;
}

/** The client's last save per store, so concurrent runs' saves apply one after another. */
const clientSaves = new WeakMap<FakeConfigStore, Promise<void>>();

/** Read a run's stream as the console does: save each flush and confirm it, and save the result's change. */
async function saveRunChanges(
  stream: ReadableStream<Uint8Array>,
  store: FakeConfigStore,
  ack: (answer: { flushId: string; ok: true; version: number }) => Promise<void>
): Promise<void> {
  const decoder = new TextDecoder();
  const reader = stream.getReader();
  let buffered = '';
  const handle = async (line: string) => {
    let parsed: {
      kind?: string;
      flushId?: string;
      intents?: WriteIntents;
      configIntents?: WriteIntents;
    };
    try {
      parsed = JSON.parse(line) as typeof parsed;
    } catch {
      return;
    }
    if (parsed.kind === 'config-intents' && parsed.flushId && parsed.intents) {
      await applyToStore(store, parsed.intents);
      await ack({ flushId: parsed.flushId, ok: true, version: store.version() });
    } else if (parsed.kind === 'result' && parsed.configIntents) {
      await applyToStore(store, parsed.configIntents);
    }
  };
  for (;;) {
    const { done, value } = await reader.read().catch(() => ({ done: true, value: undefined }));
    if (done) break;
    buffered += decoder.decode(value, { stream: true });
    let newline = buffered.indexOf('\n');
    while (newline >= 0) {
      await handle(buffered.slice(0, newline));
      buffered = buffered.slice(newline + 1);
      newline = buffered.indexOf('\n');
    }
  }
  if (buffered.trim()) await handle(buffered);
}

/** `POST /v1/command/intents` on the run's sealed session: the client's answer to a flush. */
async function postIntentAck(
  call: { baseUrl: string; client: ExecChannelClient; sessionId: string; bearer?: string },
  ack: { flushId: string; ok: true; version: number }
): Promise<void> {
  const response = await sendInOrder(call.client, async () => {
    const frame = await sealRequest(call.client, {
      method: 'POST',
      path: PROXY_ROUTES.commandIntents,
      contentType: 'application/json',
      body: toBase64(new TextEncoder().encode(JSON.stringify(ack))),
    });
    return fetch(`${call.baseUrl}${PROXY_ROUTES.commandIntents}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${call.bearer ?? OWNER_TOKEN}`,
        'content-type': SEALED_REQUEST_CONTENT_TYPE,
        'x-config-session': call.sessionId,
      },
      body: JSON.stringify(frame),
    });
  });
  await response.arrayBuffer();
}

/**
 * Open a session on the executor at `baseUrl` and grant it a v3 sealed channel over real X25519:
 * the session id and the client half of its channel.
 */
export async function grantSealedSession(
  baseUrl: string,
  bearer: string = OWNER_TOKEN
): Promise<{ sessionId: string; client: ExecChannelClient }> {
  const opened = await fetch(`${baseUrl}/v1/session`, {
    method: 'POST',
    headers: { authorization: `Bearer ${bearer}` },
  });
  const { sessionId, offer } = (await opened.json()) as {
    sessionId: string;
    offer: SignedSessionOffer;
  };
  const { blob, channel } = await sealToOfferWithChannel(offer);
  const granted = await fetch(`${baseUrl}/v1/session/${sessionId}/cek`, {
    method: 'POST',
    headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
    body: JSON.stringify(blob),
  });
  if (granted.status !== 200) throw new Error(`grant failed: ${await granted.text()}`);
  const claims = offerClaims(offer);
  const client = new ExecChannelClient(channel, {
    sessionId,
    orgId: claims.orgId,
    target: claims.target,
  });
  return { sessionId, client };
}

/**
 * GET a job's poll as a sealed request on `sessionId`'s channel, carrying `slice`, and answer the
 * opened status and body; the poll's write intents are saved to `saveTo`, as the console saves them.
 */
async function pollSealed(call: {
  baseUrl: string;
  client: ExecChannelClient;
  sessionId: string;
  jobId: string;
  query: string;
  slice: RunSlice;
  saveTo: FakeConfigStore;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const route = PROXY_ROUTES.jobPoll(call.jobId);
  const { frame, response } = await sendInOrder(call.client, async () => {
    const sealed = await sealRequest(call.client, {
      method: 'GET',
      path: `${route}?${call.query}`,
      slice: call.slice,
    });
    const answered = await fetch(`${call.baseUrl}${route}`, {
      headers: {
        authorization: `Bearer ${OWNER_TOKEN}`,
        'x-config-session': call.sessionId,
        [SEALED_REQUEST_HEADER]: encodeFrameHeader(sealed),
      },
    });
    return { frame: sealed, response: answered };
  });
  if (!response.body) throw new Error('no poll body');
  const opened = await openResponseStream(call.client, frame.n, response.body);
  const body = JSON.parse(await new Response(opened.body).text()) as Record<string, unknown>;
  if (body.configIntents) await applyToStore(call.saveTo, body.configIntents as WriteIntents);
  return { status: opened.head.status, body };
}

/** The real serve app in container mode, over real HTTP, against `store`. */
export function bootContainerExecutor(
  store: FakeConfigStore,
  executor: Executor,
  overrides: Partial<ServeDeps> = {}
): Promise<ContainerExecutor> {
  const sessions = new SessionStore();
  const loaders = createContainerConfigLoaders({
    accountUrl: ACCOUNT_URL,
    executorToken: EXECUTOR_TOKEN,
    sessions,
    fetchImpl: store.fetch,
  });
  const deps: ServeDeps = {
    mode: 'container',
    auth: new AuthVerifier({
      accountUrl: ACCOUNT_URL,
      executorToken: EXECUTOR_TOKEN,
      fetchImpl: store.fetch,
    }),
    sessions,
    crypto: serveCrypto,
    executor,
    loadConfig: loaders.loadConfig,
    loadSlicedConfig: loaders.loadSlicedConfig,
    recordGrant: createExecutorGrantRecorder({
      accountUrl: ACCOUNT_URL,
      executorToken: EXECUTOR_TOKEN,
      fetchImpl: store.fetch,
    }),
    authorize,
    audit: () => Promise.resolve(),
    // The fake renet answers each call synchronously; no job spool.
    detach: () => false,
    ...overrides,
  };
  const server = serve({ fetch: createServeApp(deps).fetch, port: 0 });
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  /** sessionId -> the client half of its sealed channel. */
  const channels = new Map<string, ExecChannelClient>();
  let latest: string | undefined;

  const post = async (body: CommandBody, options: PostOptions = {}): Promise<Response> => {
    const sessionId = options.sessionId ?? latest;
    const client = sessionId ? channels.get(sessionId) : undefined;
    if (!sessionId || !client) throw new Error('no granted session: call grantKey() first');
    // Imported here: slice-fixture.ts reads this module's constants at its top level.
    const { cutRunSlice } = await import('./slice-fixture.js');
    const slice = options.slice === undefined ? await cutRunSlice(store, body) : options.slice;
    return postSealed({ baseUrl, client, sessionId, body, slice, saveTo: store, ...options });
  };

  return Promise.resolve({
    baseUrl,
    sessions,
    async grantKey() {
      const { sessionId, client } = await grantSealedSession(baseUrl);
      channels.set(sessionId, client);
      latest = sessionId;
      return sessionId;
    },
    post,
    async poll(jobId, query, run, pointers) {
      const sessionId = latest;
      const client = sessionId ? channels.get(sessionId) : undefined;
      if (!sessionId || !client) throw new Error('no granted session: call grantKey() first');
      const { cutRunSlice } = await import('./slice-fixture.js');
      const slice = await cutRunSlice(store, run, pointers ? { pointers } : {});
      return pollSealed({ baseUrl, client, sessionId, jobId, query, slice, saveTo: store });
    },
    async command(pathKey, params, positionals, extra = {}) {
      const response = await post(
        { pathKey, params, positionals, ...(extra.background ? { background: true } : {}) },
        extra.admittedBy ? { admittedBy: extra.admittedBy } : {}
      );
      const text = await response.text();
      // The command answers once the client saved its change, as the console's run does.
      await savedOf(response);
      if (response.status !== 200) throw new Error(`command refused (${response.status}): ${text}`);
      const lines = text
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as { kind: string });
      const result = lines.find((line) => line.kind === 'result');
      if (!result) throw new Error(`no result line in: ${text}`);
      return result as CommandResultLine;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  });
}

/**
 * Every leaf of `document`, cut from its stored envelope the way the browser cuts a run's slice,
 * with the policy key of the config's own records: for a test whose account fake is its own.
 */
export async function cutDocumentSlice(source: {
  cek: CryptoKey;
  envelope: unknown;
  document: RdcConfig;
  storeId: string;
  configId: string;
  teamId: string | null;
  cekGeneration: number;
  baseVersion: number;
}): Promise<RunSlice> {
  const binding = { storeId: source.storeId, configId: source.configId, teamId: source.teamId };
  const envelope = source.envelope as ConfigEnvelope;
  const contentKey = await unwrapEnvelopeConfigKey(envelope, source.cek, binding);
  const slice = await cutSliceKeys(
    contentKey,
    { ...binding, configKeyVersion: envelope.configKeyVersion as number },
    leafPointersOf(wireSections(source.document))
  );
  const stepKey = await configStepKey(contentKey, {
    configId: source.configId,
    configKeyVersion: envelope.configKeyVersion as number,
  });
  const pointer = {
    configId: source.configId,
    teamId: source.teamId,
    cekGeneration: source.cekGeneration,
  };
  const policyKey = await derivePolicyKey(source.cek, { storeId: source.storeId, ...pointer });
  return {
    v: 1,
    slice,
    baseVersion: source.baseVersion,
    policy: [await runSlicePolicyKey(pointer, policyKey)],
    expiresAt: Date.now() + RUN_SLICE_TTL_MS,
    stepKey: runSliceStepKey(stepKey),
  };
}
