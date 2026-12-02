/**
 * Container tier: a session-granted key, a config pulled encrypted, a command run.
 *
 * This is the test that proves the convenience tier is actually functional. It
 * boots the real serve app in container mode, does a genuine X25519 CEK grant
 * over the real HTTP surface, and serves REAL ciphertext from a fake account
 * server, ciphertext produced by the same buildConfigPushPayload the CLI pushes
 * with. Nothing about the crypto is stubbed.
 *
 * What that buys: if the executor could not truly decrypt, it would hold an
 * opaque blob and every assertion here would fail. A test that fed it plaintext
 * would prove nothing about the tier that matters.
 *
 * Lives in its own file rather than loopback.test.ts because that file is being
 * edited concurrently for /v1/command.
 */

import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { serve } from '@hono/node-server';
import { CLI_CONTRACT_VERSION } from '@rediacc/shared/cli-contract';
import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import { WK_OPENAI_API_BASE } from '@rediacc/shared/config/well-known.generated';
import {
  ENVELOPE_VERSION,
  encryptPolicyRecord,
  exportAesKey,
  generateCek,
  generateConfigKey,
  generateSdkMaster,
  type SignedSessionOffer,
  sdkDerive,
  selectiveEncrypt,
  toBase64,
} from '@rediacc/shared/config-crypto';
import {
  buildCommitEntries,
  buildConfigPushPayload,
  envelopeConfigKeyWrap,
  type RdcConfig,
  toFullConfig,
} from '@rediacc/shared/config-schema';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configFileStorage } from '../../../adapters/config-file-storage.js';
import { createCli } from '../../../cli.js';
import { configService } from '../../config/config-resources.js';
import { boundEffectivePolicy, memoryPolicyHighWater } from '../../config/policy-record.js';
import {
  createOutputState,
  DispatchExit,
  runInRequestContext,
} from '../../core/request-context.js';
import { resetProxySessions } from '../../executor/proxy-client.js';
import type { SliceStore } from '../../executor/proxy-slice.js';
import type { ExecuteOptions, ExecuteResult } from '../../executor/types.js';
import { AuthVerifier } from '../auth.js';
import { ConfigChain, cekGenerationOf, SessionConfigStore } from '../config-writeback.js';
import {
  createContainerConfigLoaders,
  createExecutorGrantRecorder,
  teamOverSharedAiConfigs,
} from '../container-config.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { authorize } from '../policy.js';
import { createServeApp } from '../server.js';
import { SessionStore } from '../sessions.js';
import { sealToOffer } from './grant-fixture.js';
import {
  createFakeConfigStore,
  type FakeConfigStore,
  CONFIG_ID as HARNESS_CONFIG_ID,
  EXECUTOR_TOKEN as HARNESS_EXECUTOR_TOKEN,
  OWNER_TOKEN as HARNESS_OWNER_TOKEN,
  STORE_ID as HARNESS_STORE_ID,
  OPEN_POLICY,
} from './writeback-harness.js';

// NO configService mock. The dispatched command reads its config through the REAL configService and configFileStorage, which in container mode must serve the config decrypted for the session (B3). The config dir points at an empty scratch directory, so a dispatch that fell through to the disk would find no machine and no repo, and the developer's own config is never read.
await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const scratch = mkdtempSync(`${tmpdir()}/rdc-container-config-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
});

// The re-attach route's only machine seam. The fake resolves the machine exactly as the real connectForJobs does (configService.getLocalMachine), records what it saw, and stops before any SSH.
const { reattachResolved } = vi.hoisted(() => ({ reattachResolved: [] as string[] }));
vi.mock('../../executor/job-remote.js', async (original) => {
  const { configService: service } = await import('../../config/config-resources.js');
  return {
    ...(await original<Record<string, unknown>>()),
    connectForJobs: async (machineName: string) => {
      const machine = await service.getLocalMachine(machineName);
      reattachResolved.push(machine.ip);
      throw new Error('stopped before SSH');
    },
  };
});

// The loopback variant drives the REAL `rdc --proxy` CLI, which needs a login token and its enrollment's CEK. The token comes from the account login; the CEK unwrap talks to config storage, so the adapter hands back the test's CEK (the enrollment's one real network dependency) and everything around it, the pointer read and the seal, is production code.
const { enrolledCek } = vi.hoisted(() => ({
  enrolledCek: { keys: [] as Awaited<ReturnType<typeof generateCek>>[] },
}));
vi.mock('../../account/subscription-auth.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getSubscriptionTokenState: () => ({
    kind: 'ready',
    token: { token: 'rdt_owner', orgId: 'org-1' },
  }),
}));
// The adapter below never reads the slot secret, and the OS secure storage is never real in a test: selecting it proves the keyring with a round trip, which a CI runner's session keyring refuses.
vi.mock('../../../utils/secure-storage.js', () => ({
  getSecureStorage: () => ({
    type: 'mem',
    get: () => Promise.resolve(null),
    set: () => Promise.resolve(),
    delete: () => Promise.resolve(),
  }),
}));
vi.mock('../../../adapters/remote-config-adapter.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  RemoteConfigAdapter: class {
    unwrapCek(): Promise<CryptoKey> {
      const [key] = enrolledCek.keys;
      if (!key) throw new Error('no enrolled CEK in this test');
      return Promise.resolve(key);
    }
    pull() {
      return Promise.resolve({
        config: {
          schemaVersion: 3,
          id: CLIENT_CONFIG_ID,
          version: 1,
          encryption: { mode: 'plaintext' },
        },
        version: 1,
        sdkEpoch: 1,
      });
    }
  },
}));

// A container session holds no key, so the real `rdc --proxy` cuts each run's slice from the config it holds in config storage (executor/proxy-slice-store.ts). The store it reads is the one boot() sealed for the executor: the same blob, the same content-key wrap. Every key the slice carries is then derived by production code.
const { sliceSource } = vi.hoisted(() => ({
  sliceSource: { store: undefined as SliceStore | undefined },
}));
vi.mock('../../executor/proxy-slice-store.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  activeSliceStore: () =>
    sliceSource.store
      ? Promise.resolve(sliceSource.store)
      : Promise.reject(new Error('no slice store in this test')),
}));

// Telemetry would otherwise try the network on every dispatched command.
process.env.REDIACC_TELEMETRY_DISABLED = '1';

const OWNER_TOKEN = 'rdt_owner';
const CLIENT_CONFIG_ID = '00000000-0000-4000-8000-0000000000cc';
const OTHER_TOKEN = 'rdt_other';
const EXECUTOR_TOKEN = 'rdt_executor';
const CONFIG_ID = '00000000-0000-0000-0000-0000000000aa';
/** A real, non-destructive contract command the executor will authorize. */
const COMMAND_PATH = 'repo status';

const PRINCIPALS: Record<string, unknown> = {
  // The executor's own token: it may record audit events.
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
  // A second real user in the same org, who never grants a key.
  [OTHER_TOKEN]: {
    active: true,
    scopes: ['proxy:exec'],
    orgId: 'org-1',
    teamId: null,
    createdByUserId: 'user-other',
    userEmail: 'other@example.com',
    orgRole: 'owner',
  },
};

/**
 * The config that only ever exists encrypted, until the executor opens it.
 *
 * The optional `forgedPolicy` is a policy field written INTO the config document,
 * the way a member with push access could forge one; the real rules ride in the
 * policy record beside the config (boot's second argument), and the forged
 * field must decide nothing.
 */
function secretConfig(forgedPolicy?: PolicyDocument): RdcConfig {
  const config: RdcConfig = {
    schemaVersion: 3,
    id: CONFIG_ID,
    version: 4,
    credentials: { ssh: { privateKey: 'THE-SSH-KEY' } },
    resources: {
      machines: { 'prod-1': { ip: '10.9.9.9', user: 'deploy', port: 22 } },
      // `demo` exists ONLY in the ciphertext, placed on prod-1, so `repo status demo` can derive its machine from nothing but the decrypted config.
      repositories: {
        demo: {
          grand: 'latest',
          placement: { machine: 'prod-1' },
          tags: { latest: { repositoryGuid: '11111111-1111-4111-8111-111111111111' } },
        },
      },
    },
    // A recorded network ID: a repo without one asks its machine first, and the fake executor is no machine.
    state: { repos: { demo: { latest: { networkId: 2816 } } } },
    encryption: { mode: 'plaintext' },
    ...(forgedPolicy === undefined ? {} : { policy: forgedPolicy }),
  };
  return config;
}

describe('container-tier config loading', () => {
  let server: ReturnType<typeof serve>;
  let baseUrl: string;
  let sessions: SessionStore;
  let cek: CryptoKey;
  let executed: ExecuteOptions[];
  /** What the execution seam resolved for each call, read the way LocalExecutorService reads it. */
  let resolvedAtExecution: { ip: string; user: string; sshPrivateKey?: string }[];
  /** Configs that reached policy. Proves what the executor actually decrypted. */
  let authorizedAgainst: RdcConfig[];
  let accountCalls: string[];
  /** The fake account server's grant records (PLAN-backup-program S7): sessionId -> grantor userId. */
  let grants: Map<string, string>;
  /** Bodies the executor posted to /configs/executor-grant and /configs/executor-token. */
  let grantBodies: { sessionId: string; token: string }[];
  let mintBodies: { userId: string; sessionId: string }[];
  /** When set, the fake account server refuses to record grants. */
  let refuseGrants: boolean;
  /** The envelope version of the payload the fake pull serves. */
  let servedEnvelopeVersion: number;

  /**
   * Boot the executor against `config`, with `policy` (when given) sealed as the
   * config's policy record, which the fake pull serves beside the blob exactly as
   * the account server does; null when there is none.
   */
  async function boot(
    config: RdcConfig,
    policy?: PolicyDocument,
    sealedFor: string = CONFIG_ID
  ): Promise<void> {
    cek = await generateCek();
    executed = [];
    resolvedAtExecution = [];
    authorizedAgainst = [];
    accountCalls = [];
    grants = new Map();
    grantBodies = [];
    mintBodies = [];
    refuseGrants = false;

    const sdkEpoch = 12345;
    const sdkDerived = await sdkDerive(generateSdkMaster(), sdkEpoch);
    // Real ciphertext, built exactly as a CLI push builds it; a forged policy field is sealed by hand, past the builder that refuses it, as a member forging one would.
    const payload =
      config.policy === undefined
        ? await buildConfigPushPayload(config, {
            storeId: 'store-1',
            version: 4,
            sdkEpoch,
            sdkDerived,
            cek,
            cekGeneration: 1,
          })
        : await selectiveEncrypt(toFullConfig(config, { version: 4, sdkEpoch }), sdkDerived, cek, {
            sdkEpoch,
            storeId: 'store-1',
            commitEntries: buildCommitEntries(config),
            configKey: { key: await generateConfigKey(), version: 1, cekGeneration: 1 },
          });
    servedEnvelopeVersion = payload.envelope.envelopeVersion;
    // What the client's config storage holds: this blob's document and content-key wrap (see sliceSource).
    const wrap = envelopeConfigKeyWrap(payload.envelope);
    sliceSource.store = {
      storeId: 'store-1',
      configId: CONFIG_ID,
      teamId: null,
      pull: () =>
        Promise.resolve({ config: structuredClone(config), version: 4, wrap, cekGeneration: 1 }),
      orgConfigId: () => Promise.resolve(undefined),
      push: () =>
        Promise.resolve({ ok: false, conflict: 'other', message: 'this test saves no change' }),
    };
    const sdkDerivedB64 = toBase64(await exportAesKey(sdkDerived));
    const policyRecord =
      policy === undefined
        ? null
        : await encryptPolicyRecord(policy, cek, {
            storeId: 'store-1',
            configId: sealedFor,
            teamId: null,
            version: 1,
            cekGeneration: 1,
          });

    /** The fake /configs/executor-grant. Mirrors the server: the grantor is the presented bearer's creator. */
    const recordGrantCall = (init?: RequestInit): Response => {
      expect(init?.headers).toMatchObject({ authorization: `Bearer ${EXECUTOR_TOKEN}` });
      const body = JSON.parse(init?.body as string) as { sessionId: string; token: string };
      grantBodies.push(body);
      const grantor = (PRINCIPALS[body.token] as { createdByUserId?: string } | undefined)
        ?.createdByUserId;
      if (refuseGrants || !grantor) {
        return new Response(JSON.stringify({ error: 'refused' }), { status: 403 });
      }
      grants.set(body.sessionId, grantor);
      return json({ ok: true });
    };

    /** The fake /configs/executor-token. S7: the mint names the session it serves, and only its recorded grantor is served. */
    const mintCall = (init?: RequestInit): Response => {
      expect(init?.headers).toMatchObject({ authorization: `Bearer ${EXECUTOR_TOKEN}` });
      const body = JSON.parse(init?.body as string) as { userId: string; sessionId: string };
      mintBodies.push(body);
      if (grants.get(body.sessionId) !== body.userId) {
        return new Response(JSON.stringify({ error: 'not granted' }), { status: 403 });
      }
      return json({
        token: 'rct_executor_scoped',
        storeId: 'store-1',
        serverSecret: toBase64(new Uint8Array(32)),
        configs: [{ configId: CONFIG_ID, teamId: null, version: 4 }],
      });
    };

    /** GET /configs: the one config at the version it was sealed under. */
    const listingAnswer = (): Response =>
      json({
        newServerToken: 'rct_rotated',
        configs: [
          {
            configId: CONFIG_ID,
            teamId: null,
            version: payload.envelope.version,
            lastModified: '',
          },
        ],
      });

    /** Every account call but the grant record, which stays out of accountCalls so the pull/mint counts below measure what they say. */
    const countedCall = (href: string, init?: RequestInit): Response => {
      accountCalls.push(href);

      if (href.includes('/proxy/introspect')) {
        const body = JSON.parse(init?.body as string) as { token: string };
        return json(PRINCIPALS[body.token] ?? { active: false });
      }

      // Checked BEFORE the generic /configs/ pull: the literal path is a prefix match.
      if (href.includes('/configs/executor-token')) return mintCall(init);

      if (href.includes('/configs/')) {
        // The executor must present the token it was just minted, not its own.
        expect((init?.headers as Record<string, string>)['X-Config-Token']).toBe(
          'rct_executor_scoped'
        );
        // A pull that declares less than v5 (or no header) gets 426 (the R1 and Design 8 clean breaks).
        expect((init?.headers as Record<string, string>)['x-config-envelope']).toBe(
          String(ENVELOPE_VERSION)
        );
        return json({
          newServerToken: 'rct_rotated',
          sdk_derived: sdkDerivedB64,
          configData: payload.encryptedBlob,
          envelope: payload.envelope,
          hmac: payload.hmac,
          policy: policyRecord,
        });
      }

      throw new Error(`unexpected account call: ${href}`);
    };

    const accountFetch = vi.fn((url: string | URL, init?: RequestInit) => {
      const href = String(url);
      // The version check a warm session makes before each later command (Design 5 of PLAN-rmcp-executor-hardening). The stored version never moves here, so it never re-pulls; the counts below filter on '/configs/' and leave it out.
      if (href.endsWith('/configs')) {
        accountCalls.push(href);
        return listingAnswer();
      }
      return href.includes('/configs/executor-grant')
        ? recordGrantCall(init)
        : countedCall(href, init);
    }) as unknown as typeof fetch;

    sessions = new SessionStore();

    const deps: ServeDeps = {
      mode: 'container',
      auth: new AuthVerifier({
        accountUrl: 'https://account.test',
        executorToken: EXECUTOR_TOKEN,
        fetchImpl: accountFetch,
      }),
      sessions,
      crypto: serveCrypto,
      executor: {
        async execute(options: ExecuteOptions): Promise<ExecuteResult> {
          executed.push(options);
          // Exactly the calls LocalExecutorService makes to find the host and key it SSHes with (local-executor.ts resolveRepoLicenseInputs / getLocalConfig). Run at the seam, inside the dispatch, so they see whatever config the dispatch really runs against.
          const machine = await configService.getLocalMachine(options.machineName);
          const local = await configService.getLocalConfig();
          resolvedAtExecution.push({
            ip: machine.ip,
            user: machine.user,
            sshPrivateKey: local.sshPrivateKey,
          });
          return { success: true, exitCode: 0, durationMs: 1, stdout: 'ok' };
        },
      },
      // Both container-tier loaders, as the executor wires them: a sealed run opens its slice.
      ...createContainerConfigLoaders({
        accountUrl: 'https://account.test',
        executorToken: EXECUTOR_TOKEN,
        sessions,
        fetchImpl: accountFetch,
      }),
      recordGrant: createExecutorGrantRecorder({
        accountUrl: 'https://account.test',
        executorToken: EXECUTOR_TOKEN,
        fetchImpl: accountFetch,
      }),
      authorize: (args) => {
        authorizedAgainst.push(args.config);
        return authorize(args);
      },
      audit: async () => {},
    };

    const app = createServeApp(deps);
    server = serve({ fetch: app.fetch, port: 0 });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  beforeEach(async () => {
    await boot(secretConfig());
  });

  afterEach(() => {
    server.close();
  });

  function json(body: unknown): Response {
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }

  /** Open a session and seal the CEK to the executor's ephemeral key, for real. */
  async function grantKey(token = OWNER_TOKEN): Promise<string> {
    const opened = await fetch(`${baseUrl}/v1/session`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
    });
    const { sessionId, offer } = (await opened.json()) as {
      sessionId: string;
      offer: SignedSessionOffer;
    };

    const blob = await sealToOffer(await exportAesKey(cek), offer);

    const granted = await fetch(`${baseUrl}/v1/session/${sessionId}/cek`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(blob),
    });
    expect(granted.status).toBe(200);
    return sessionId;
  }

  function runCommand(
    token = OWNER_TOKEN,
    extraHeaders: Record<string, string> = {}
  ): Promise<Response> {
    return fetch(`${baseUrl}${PROXY_ROUTES.command}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        ...extraHeaders,
      },
      body: JSON.stringify({
        contractVersion: CLI_CONTRACT_VERSION,
        pathKey: COMMAND_PATH,
        positionals: { ref: 'demo' },
      }),
    });
  }

  // ── The property that matters ────────────────────────────────────────

  it('decrypts the remote config with the granted key and runs against it', async () => {
    await grantKey();

    const response = await runCommand();
    expect(response.status).toBe(200);
    await response.text();

    expect(executed).toHaveLength(1);
    // The blob it opened is an envelope v5, sealed leaf by leaf under the config's content key.
    expect(servedEnvelopeVersion).toBe(5);

    // The config policy ran against is the DECRYPTED one. If the executor had failed to open the blob, these fields could not exist.
    expect(authorizedAgainst).toHaveLength(1);
    const config = authorizedAgainst[0];
    expect(config.resources?.machines).toEqual({
      'prod-1': { ip: '10.9.9.9', user: 'deploy', port: 22 },
    });
    expect(config.credentials?.ssh?.privateKey).toBe('THE-SSH-KEY');

    // B3: and EXECUTION ran against it too, not just policy. The machine was derived from the decrypted placement, and the host and key the executor would SSH with are the decrypted ones. Before the fix the dispatch read the container's empty disk and the command died with "not in this config".
    expect(executed[0].machineName).toBe('prod-1');
    expect(resolvedAtExecution).toEqual([
      { ip: '10.9.9.9', user: 'deploy', sshPrivateKey: 'THE-SSH-KEY' },
    ]);
  });

  it('polls a job against the decrypted config too', async () => {
    reattachResolved.length = 0;
    await grantKey();

    const response = await fetch(
      `${baseUrl}${PROXY_ROUTES.jobPoll('j1a2b-0123abcd')}?machine=prod-1&sinceLine=0`,
      { headers: { authorization: `Bearer ${OWNER_TOKEN}` } }
    );
    // The mocked connect throws before SSH, which the poll route answers as a 500 carrying the message.
    expect(response.status).toBe(500);
    const body = await response.text();

    // B3, poll route: the machine was looked up in the session's decrypted config (10.9.9.9). Before the fix the lookup read the empty container disk and failed with "has no machines configured".
    expect(reattachResolved).toEqual(['10.9.9.9']);
    expect(body).toContain('stopped before SSH');
  });

  // ── B4: the real CLI completes the grant itself (missing test 3, loopback) ──

  it('lets a real `rdc --proxy` grant its enrolled key and run against the decrypted config', async () => {
    resetProxySessions();
    enrolledCek.keys = [cek];
    // The CLIENT's own config: only an enrollment pointer, no machines, no repos.
    expect(configFileStorage.getConfigDir().startsWith(tmpdir())).toBe(true);
    await configFileStorage.save(
      {
        schemaVersion: 3,
        id: CLIENT_CONFIG_ID,
        version: 1,
        encryption: { mode: 'plaintext' },
        remote: {
          apiUrl: 'https://account.test',
          storeId: '00000000-0000-4000-8000-0000000000dd',
          configId: '00000000-0000-4000-8000-0000000000aa',
          storageKeyId: 'rediacc:test-slot',
        },
      },
      'rediacc'
    );

    const context = { output: createOutputState(), stdout: [] as string[], stderr: [] as string[] };
    const exitCode = await runInRequestContext(context, async () => {
      try {
        await createCli().parseAsync(['--proxy', baseUrl, 'repo', 'status', 'demo'], {
          from: 'user',
        });
        return 0;
      } catch (error) {
        if (error instanceof DispatchExit) return error.code;
        throw error;
      }
    });

    const stderr = context.stderr.join('');
    expect(stderr).not.toMatch(/no config key/);
    expect(exitCode).toBe(0);
    // Nothing but the client's own grant could have given this container a key (see "refuses to run before the key grant"), so a command that ran against the decrypted config proves the client completed it.
    expect(executed).toHaveLength(1);
    expect(resolvedAtExecution).toEqual([
      { ip: '10.9.9.9', user: 'deploy', sshPrivateKey: 'THE-SSH-KEY' },
    ]);
  });

  // ── The rules must actually reach the executor ───────────────────────

  it('enforces a deny rule that exists ONLY inside the encrypted policy record', async () => {
    // The policy rides in its own record, sealed under the CEK, and nowhere else. The account server cannot read it and the executor has no local copy: the ONLY way this rule can bind is if the executor genuinely opened the record it was handed.
    server.close();
    await boot(secretConfig(), {
      version: 1,
      defaults: { commands: { allow: ['*'], deny: [COMMAND_PATH] } },
    });

    await grantKey(OWNER_TOKEN);
    const response = await runCommand(OWNER_TOKEN);

    // BEFORE THE FIX THIS WAS A 200. The policy was dropped on push, so the executor saw no document, fell back to MISSING_POLICY_DEFAULT, and an owner sailed straight through a rule that explicitly forbade the command.
    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: string }).error).toMatch(/denies/);
    expect(executed).toHaveLength(0);

    // And the rule really came out of the record: the policy bound to the config authorize() saw.
    expect(authorizedAgainst).toHaveLength(1);
    expect(boundEffectivePolicy(authorizedAgainst[0])?.org).toEqual({
      version: 1,
      defaults: { commands: { allow: ['*'], deny: [COMMAND_PATH] } },
    });
  });

  it('a policy field forged into the config document decides nothing', async () => {
    // A member who may push the config writes a deny-all policy into the document. The executor reads the policy from the record only, and there is none, so the owner is allowed by the missing-policy default.
    server.close();
    await boot(secretConfig({ version: 1, defaults: { commands: { allow: ['*'], deny: ['*'] } } }));

    await grantKey(OWNER_TOKEN);
    const response = await runCommand(OWNER_TOKEN);

    expect(response.status).toBe(200);
    await response.text();
    expect(executed).toHaveLength(1);
    expect(boundEffectivePolicy(authorizedAgainst[0])).toEqual({ locked: [], ignoredLocked: [] });
  });

  it('refuses the session when the policy record does not open for this config', async () => {
    server.close();
    // A record sealed for another config, served beside this one (a swapped record): the tag fails, and the executor runs nothing rather than falling back to the missing-policy default.
    await boot(secretConfig(), { version: 1, defaults: { commands: { allow: ['*'] } } }, 'cfg-x');

    await grantKey(OWNER_TOKEN);
    const response = await runCommand(OWNER_TOKEN);

    expect(response.status).not.toBe(200);
    expect(((await response.json()) as { error: string }).error).toMatch(/policy record/i);
    expect(executed).toHaveLength(0);
  });

  it('still allows what the encrypted rules permit', async () => {
    server.close();
    await boot(secretConfig(), {
      version: 1,
      defaults: { commands: { allow: ['repo *'], deny: ['repo delete'] } },
    });

    await grantKey(OWNER_TOKEN);
    const response = await runCommand(OWNER_TOKEN);

    expect(response.status).toBe(200);
    await response.text();
    expect(executed).toHaveLength(1);
  });

  it('mints its OWN config token rather than using the executor account token', async () => {
    await grantKey();
    await (await runCommand()).text();

    // The pull asserted X-Config-Token === the minted token (see accountFetch),
    // and the mint asserted the executor's own bearer. Both were exercised.
    expect(accountCalls.some((u) => u.includes('/configs/executor-token'))).toBe(true);
    expect(accountCalls.some((u) => u.includes(`/configs/${CONFIG_ID}`))).toBe(true);
  });

  // ── S7: the config token is minted only under the session the user granted ──

  it('records the grant with the bearer that completed it, and mints naming that session', async () => {
    const sessionId = await grantKey();
    expect(grantBodies).toEqual([{ sessionId, token: OWNER_TOKEN }]);

    await (await runCommand()).text();
    // Minted writable: the session's config changes are pushed back through this chain (PLAN-rmcp-writeback.md WB1).
    expect(mintBodies).toEqual([{ userId: 'user-owner', sessionId, write: true }]);
    expect(executed).toHaveLength(1);
  });

  it('sends the session the X-Config-Session header names', async () => {
    const first = await grantKey();
    await grantKey();

    await (await runCommand(OWNER_TOKEN, { 'X-Config-Session': first })).text();
    expect(mintBodies).toEqual([{ userId: 'user-owner', sessionId: first, write: true }]);
  });

  it('drops the session when the account server refuses to record the grant', async () => {
    refuseGrants = true;
    const opened = await fetch(`${baseUrl}/v1/session`, {
      method: 'POST',
      headers: { authorization: `Bearer ${OWNER_TOKEN}` },
    });
    const { sessionId, offer } = (await opened.json()) as {
      sessionId: string;
      offer: SignedSessionOffer;
    };
    const blob = await sealToOffer(await exportAesKey(cek), offer);
    const granted = await fetch(`${baseUrl}/v1/session/${sessionId}/cek`, {
      method: 'POST',
      headers: { authorization: `Bearer ${OWNER_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify(blob),
    });

    expect(granted.status).toBe(403);
    // The key the server will not serve a config under is not held.
    expect(sessions.size()).toBe(0);
    const response = await runCommand();
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(executed).toHaveLength(0);
  });

  // ── Without a grant there is nothing to run against ──────────────────

  it('refuses to run before the key grant, naming the fix', async () => {
    const response = await runCommand();

    expect(response.status).toBeGreaterThanOrEqual(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/Complete the key grant before running commands/);
    expect(executed).toHaveLength(0);

    // And it never even tried to fetch a config it could not have opened.
    expect(accountCalls.some((u) => u.includes('/configs/'))).toBe(false);
  });

  it('does not lend one user the key another user granted', async () => {
    await grantKey(OWNER_TOKEN);

    // A different real user in the same org, with no grant of their own.
    const response = await runCommand(OTHER_TOKEN);

    expect(response.status).toBeGreaterThanOrEqual(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/Complete the key grant before running commands/);
    expect(executed).toHaveLength(0);
  });

  // ── Warm-container economics ─────────────────────────────────────────

  it('caches the decrypted config per session: the second command pulls nothing', async () => {
    await grantKey();

    await (await runCommand()).text();
    const afterFirst = accountCalls.filter((u) => u.includes('/configs/')).length;

    await (await runCommand()).text();
    const afterSecond = accountCalls.filter((u) => u.includes('/configs/')).length;

    expect(executed).toHaveLength(2);
    // Exactly one mint + one pull, for two commands; the second pays one metadata listing and no pull.
    expect(afterFirst).toBe(2);
    expect(afterSecond).toBe(2);
    expect(accountCalls.filter((u) => u.endsWith('/configs'))).toHaveLength(1);
  });

  it('drops the decrypted config when the session goes, so it never outlives its key', async () => {
    const sessionId = await grantKey();
    await (await runCommand()).text();
    expect(accountCalls.filter((u) => u.includes('/configs/'))).toHaveLength(2);

    // The session dies. The config it decrypted must die with it.
    sessions.close(sessionId);

    const response = await runCommand();
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(((await response.json()) as { error: string }).error).toMatch(/Complete the key grant/);

    // A fresh grant re-pulls rather than serving the dead session's plaintext.
    await grantKey();
    await (await runCommand()).text();
    expect(accountCalls.filter((u) => u.includes('/configs/'))).toHaveLength(4);
  });

  // ── X-Config-Session: the console names the session it granted through ──

  it('runs under the session the X-Config-Session header names', async () => {
    const sessionId = await grantKey();

    const response = await runCommand(OWNER_TOKEN, { 'X-Config-Session': sessionId });
    expect(response.status).toBe(200);
    await response.text();

    // The command genuinely ran against the config that session's key opened.
    expect(executed).toHaveLength(1);
    expect(authorizedAgainst[0].credentials?.ssh?.privateKey).toBe('THE-SSH-KEY');
  });

  it('draws the key from the NAMED session, not the latest-grant index', async () => {
    // Two live grants by the same user: the index points at the second, but the request names the first. The per-session config cache makes the selection observable: repeating the named-session request must pull NOTHING new,
    // while the headerless fallback (the second session) pays its own pull.
    const first = await grantKey();
    await grantKey();

    await (await runCommand(OWNER_TOKEN, { 'X-Config-Session': first })).text();
    await (await runCommand(OWNER_TOKEN, { 'X-Config-Session': first })).text();
    expect(accountCalls.filter((u) => u.includes('/configs/'))).toHaveLength(2);

    await (await runCommand(OWNER_TOKEN)).text();
    expect(accountCalls.filter((u) => u.includes('/configs/'))).toHaveLength(4);
    expect(executed).toHaveLength(3);
  });

  it('refuses a header naming a session someone ELSE granted (principal mismatch)', async () => {
    const sessionId = await grantKey(OWNER_TOKEN);

    // A different real user in the same org names the owner's session. Same ownership rule as the grant itself: refused, and indistinguishable from a session that does not exist.
    const response = await runCommand(OTHER_TOKEN, { 'X-Config-Session': sessionId });

    expect(response.status).toBe(404);
    expect(((await response.json()) as { error: string }).error).toMatch(/unknown or expired/i);
    expect(executed).toHaveLength(0);
  });

  it('refuses a header naming a session that does not exist', async () => {
    await grantKey(OWNER_TOKEN);

    const response = await runCommand(OWNER_TOKEN, {
      'X-Config-Session': '33333333-3333-3333-3333-333333333333',
    });

    expect(response.status).toBe(404);
    expect(executed).toHaveLength(0);
  });

  it('keeps the headerless CLI fallback intact alongside header-named sessions', async () => {
    await grantKey(OWNER_TOKEN);

    // No header: exactly the pre-header behavior, found via sessionFor().
    const response = await runCommand(OWNER_TOKEN);
    expect(response.status).toBe(200);
    await response.text();
    expect(executed).toHaveLength(1);
  });
});

describe('createExecutorGrantRecorder status mapping', () => {
  const record = (status: number) =>
    createExecutorGrantRecorder({
      accountUrl: 'https://account.test',
      executorToken: 't',
      fetchImpl: (() => Promise.resolve(new Response('x', { status }))) as typeof fetch,
    })('s', 'b');

  it('keeps a 401 and a 403 as AuthError with their own status', async () => {
    await expect(record(401)).rejects.toMatchObject({ name: 'AuthError', status: 401 });
    await expect(record(403)).rejects.toMatchObject({ name: 'AuthError', status: 403 });
  });

  it('reports a 503 and a 429 as a plain error, not a refusal', async () => {
    for (const status of [503, 429]) {
      const error = await record(status).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).name).not.toBe('AuthError');
    }
  });
});

describe('the executor loader on envelope v5 (PLAN-rmcp-policy-record.md SK3)', () => {
  /** A session store opened straight through the chain, as the container loader opens one. */
  async function openDirect(store: FakeConfigStore): Promise<SessionConfigStore> {
    const sessionId = 'session-v4';
    await store.fetch('https://account.test/account/api/v1/configs/executor-grant', {
      method: 'POST',
      headers: { authorization: `Bearer ${HARNESS_EXECUTOR_TOKEN}` },
      body: JSON.stringify({ sessionId, token: HARNESS_OWNER_TOKEN }),
    });
    const chain = new ConfigChain({
      accountUrl: 'https://account.test',
      executorToken: HARNESS_EXECUTOR_TOKEN,
      userId: 'user-owner',
      fetchImpl: store.fetch,
    });
    await chain.mint(sessionId);
    return SessionConfigStore.open({
      chain,
      sessionId,
      cek: store.cek,
      target: { storeId: HARNESS_STORE_ID, configId: HARNESS_CONFIG_ID, teamId: null },
      orgConfigId: HARNESS_CONFIG_ID,
      policyHighWater: memoryPolicyHighWater(),
    });
  }

  const seeded = (): RdcConfig =>
    ({
      schemaVersion: 3,
      id: HARNESS_CONFIG_ID,
      version: 3,
      resources: {
        machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
        repositories: {},
      },
      encryption: { mode: 'plaintext' },
    }) as unknown as RdcConfig;

  const addMachine = (config: RdcConfig): RdcConfig => ({
    ...config,
    resources: {
      ...config.resources,
      machines: { ...config.resources?.machines, m2: { ip: '10.1.1.2', user: 'root', port: 22 } },
    },
  });

  it('names the CEK generation the store wrapped each served document under', async () => {
    const store = await createFakeConfigStore(seeded(), OPEN_POLICY);
    const generation = (store.storedEnvelope() as { cekGeneration?: number }).cekGeneration;
    expect(typeof generation).toBe('number');
    const session = await openDirect(store);
    expect(cekGenerationOf(session.config)).toBe(generation);
    const written = await session.write(addMachine);
    expect(cekGenerationOf(written)).toBe(generation);
    expect(cekGenerationOf(seeded())).toBeUndefined();
  });

  it('pulls a v5 config and pushes v5 under the same content key', async () => {
    const store = await createFakeConfigStore(seeded(), OPEN_POLICY);
    expect(store.storedEnvelope().envelopeVersion).toBe(5);
    const pulledWrap = store.storedEnvelope().wrappedConfigKey;
    const session = await openDirect(store);
    expect(session.config.resources?.machines).toHaveProperty('m1');

    await session.write(addMachine);
    expect(store.puts).toHaveLength(1);
    expect(store.puts[0]).toMatchObject({ status: 200, envelopeVersion: 5, configKeyVersion: 1 });
    // A fresh wrap (new IV) of the same key at the same version: the store's copy still opens under the session key.
    expect(store.puts[0]?.wrappedConfigKey).toBeTruthy();
    expect(store.puts[0]?.wrappedConfigKey).not.toBe(pulledWrap);
    expect((await store.current()).resources?.machines).toHaveProperty('m2');

    // The second write reuses the wrap the first one recorded, and proves the deletion against it.
    await session.write((config) => {
      const machines = { ...config.resources?.machines };
      delete machines.m2;
      return { ...config, resources: { ...config.resources, machines } };
    });
    expect(store.puts[1]).toMatchObject({ status: 200, envelopeVersion: 5, configKeyVersion: 1 });
    expect(store.puts[1]?.removedKeys.length).toBeGreaterThan(0);
  });

  it('fails the write before the PUT when /session names no CEK generation', async () => {
    const store = await createFakeConfigStore(seeded(), OPEN_POLICY);
    const session = await openDirect(store);
    store.sessionCekGeneration = undefined;
    await expect(session.write(addMachine)).rejects.toThrow(/CEK generation/);
    expect(store.puts).toHaveLength(0);
  });
});

describe('teamOverSharedAiConfigs', () => {
  const profile = (model: string) => ({
    providers: {
      main: {
        format: 'openai-chat' as const,
        baseURL: WK_OPENAI_API_BASE,
        key: 'sk-test',
        authScheme: 'bearer' as const,
        model,
        capabilities: { tools: true, streaming: true, parallelToolCalls: false, vision: false },
      },
    },
    default: 'main',
  });
  const configWith = (model: string) =>
    ({ schemaVersion: 3, id: 'cfg', version: 1, ai: profile(model) }) as unknown as RdcConfig;
  const member = {
    orgId: 'org-1',
    teamId: 'team-a',
    userId: 'user-1',
    userEmail: 'u@example.com',
    orgRole: 'member' as const,
  };

  it("opens the org's shared config beside a team member's config, under the same session", async () => {
    const asked: { teamId: string | null; session: string | undefined }[] = [];
    const sources = teamOverSharedAiConfigs((principal, session) => {
      asked.push({ teamId: principal.teamId, session });
      return Promise.resolve(configWith('shared-model'));
    });
    const team = configWith('team-model');
    const answer = await sources(member, team, 'sess-1');
    expect(asked).toEqual([{ teamId: null, session: 'sess-1' }]);
    expect(answer.team?.providers.main?.model).toBe('team-model');
    expect(answer.shared?.providers.main?.model).toBe('shared-model');
  });

  it('gives a principal with no team, and an agent grant, the one config they run against', async () => {
    const loader = vi.fn(() => Promise.resolve(configWith('never')));
    const sources = teamOverSharedAiConfigs(loader);
    const own = configWith('own-model');
    expect(await sources({ ...member, teamId: null }, own)).toEqual({ team: own.ai });
    expect(await sources({ ...member, agentGrantId: 'g1' }, own)).toEqual({ team: own.ai });
    expect(loader).not.toHaveBeenCalled();
  });

  it('fails the request when the shared config cannot be opened', async () => {
    const sources = teamOverSharedAiConfigs(() => Promise.reject(new Error('pull refused')));
    await expect(sources(member, configWith('team-model'))).rejects.toThrow('pull refused');
  });
});
