/**
 * `rdc repo up|down|delete|status` print the same stdout locally and through `--proxy`.
 *
 * The B4 e2e probe found two divergences. Through the proxy, `repo up` and
 * `repo down` printed renet's own repository-list JSON on stdout where a local run
 * printed nothing (the local step detector drops every renet line that is not a
 * step; the executor forwarded them as `output` events and as the raw result
 * capture, and the client printed both). And `repo status` printed the repo
 * record through the proxy while the local run printed nothing, even with
 * `-o json`: the answer was dropped by the same detector.
 *
 * Each case runs one command BOTH ways against the same scripted machine answer
 * (real Commander tree, real serve app over HTTP, real ProxyClient; only the
 * account server and the machine are faked) and compares the bytes.
 */

import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-repo-output-parity-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

// The proxy client reads its bearer token from the account login.
vi.mock('../../services/account/subscription-auth.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getSubscriptionTokenState: () => ({ kind: 'ready', token: { token: 'rdt_owner' } }),
}));

// A delete tells the account server what it retired; no request leaves this test.
vi.mock('../../services/account/account-client.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  accountServerFetch: () => Promise.reject(new Error('no account server in this test')),
}));

import { configFileStorage } from '../../adapters/config-file-storage.js';
import { createCli } from '../../cli.js';
import { configService } from '../../services/config/config-resources.js';
import {
  bindConfigWriteback,
  type CommandRequestContext,
  createOutputState,
  createRequestConfigScope,
  DispatchExit,
  runInRequestContext,
} from '../../services/core/request-context.js';
import type { ExecuteOptions, ExecuteResult, Executor } from '../../services/executor/types.js';
import { AuthVerifier } from '../../services/serve/auth.js';
import { serveCrypto } from '../../services/serve/crypto.js';
import type { ServeDeps } from '../../services/serve/deps.js';
import { authorize } from '../../services/serve/policy.js';
import { createServeApp } from '../../services/serve/server.js';
import { SessionStore } from '../../services/serve/sessions.js';

const IDENTITY = {
  active: true,
  scopes: ['proxy:exec', 'audit:write'],
  orgId: 'org-1',
  teamId: null,
  createdByUserId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
};

const CONFIG = {
  schemaVersion: 3,
  id: '00000000-0000-4000-8000-0000000000f0',
  version: 1,
  credentials: { ssh: { privateKey: 'KEY' } },
  resources: {
    machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
    repositories: {
      shop: {
        grand: 'latest',
        placement: { machine: 'm1' },
        tags: {
          latest: {
            repositoryGuid: '11111111-1111-4111-8111-111111111111',
            credential: 'set',
          },
          px: {
            repositoryGuid: '22222222-2222-4222-8222-222222222222',
            grandGuid: '11111111-1111-4111-8111-111111111111',
            parentGuid: '11111111-1111-4111-8111-111111111111',
            credential: 'set',
          },
        },
      },
    },
  },
  // v3 keeps a repo's network ID in state; a record without one asks its machine first.
  state: { repos: { shop: { latest: { networkId: 2816 }, px: { networkId: 2832 } } } },
  encryption: { mode: 'plaintext' },
} as unknown as RdcConfig;

const REPO_LIST = '{"repositories":[{"name":"shop","guid":"11111111"}]}';
const STATUS_RECORD = '{"guid":"22222222-2222-4222-8222-222222222222","mounted":true}';

/** A machine that answers with `stdout`, and says the same thing as `output` events the way renet's events mode does. */
function machine(stdout: string, failed = false): { executor: Executor; calls: ExecuteOptions[] } {
  const calls: ExecuteOptions[] = [];
  return {
    calls,
    executor: {
      execute(options): Promise<ExecuteResult> {
        calls.push(options);
        for (const line of stdout.split('\n')) options.onEvent?.({ type: 'output', msg: line });
        return Promise.resolve({
          success: !failed,
          exitCode: failed ? 1 : 0,
          ...(failed ? { error: 'the machine refused' } : {}),
          durationMs: 3,
          stdout: `${stdout}\n`,
        });
      },
    },
  };
}

/** Keep the one field that is a clock reading, so two runs of the same command compare equal. */
function normalize(stdout: string): string {
  // A request context stores one entry per write without its newline, and the client writes its whole capture as one entry with one, so only the trailing newline differs between the two captures.
  return stdout.trimEnd().replaceAll(/"duration_ms": \d+/g, '"duration_ms": 0');
}

describe('repo up|down|delete|status stdout parity between a local run and --proxy', () => {
  let server: ReturnType<typeof serve> | undefined;

  afterEach(async () => {
    const running = server;
    server = undefined;
    if (running) await new Promise<void>((resolve) => running.close(() => resolve()));
  });

  async function runBothWays(argv: string[], stdout: string, failed = false) {
    // A daemon-mode executor runs against its own enrolled config file.
    await configFileStorage.save(structuredClone(CONFIG), 'rediacc');
    // The config service keeps the view a delete of an earlier case left; this run starts from the file.
    configService.setRuntimeConfig('rediacc');
    const { executor } = machine(stdout, failed);
    // A delete archives the config entry: each run writes its own copy, as a config store would take it.
    const configOf = (): RdcConfig => {
      const config = structuredClone(CONFIG);
      bindConfigWriteback(config, {
        write: (edit) => Promise.resolve(edit(structuredClone(config))),
      });
      return config;
    };

    // Local: the real tree against the same config and machine, no proxy.
    const local: CommandRequestContext = {
      output: createOutputState(),
      stdout: [],
      stderr: [],
      executor,
      config: createRequestConfigScope(configOf()),
      // The words of a call within a context set no global option, so those of this terminal are named here.
      rootOptions: { output: 'json', yes: true },
    };
    const localExit = await runInRequestContext(local, async () => {
      try {
        await createCli().parseAsync(['--output', 'json', '--yes', ...argv], { from: 'user' });
        return local.exitCode ?? 0;
      } catch (error) {
        if (error instanceof DispatchExit) return error.code;
        throw error;
      }
    });

    // Proxied: the same words, through a real serve app.
    const deps: ServeDeps = {
      mode: 'daemon',
      auth: new AuthVerifier({
        accountUrl: 'https://account.test',
        executorToken: 'rdt_executor',
        fetchImpl: () => Promise.resolve(Response.json(IDENTITY)),
      }),
      sessions: new SessionStore(),
      crypto: serveCrypto,
      executor: machine(stdout, failed).executor,
      loadConfig: () => Promise.resolve(configOf()),
      authorize,
      audit: () => Promise.resolve(),
    };
    server = serve({ fetch: createServeApp(deps).fetch, port: 0 });
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const proxied: CommandRequestContext = {
      output: createOutputState(),
      stdout: [],
      stderr: [],
      rootOptions: { proxy: baseUrl, output: 'json', yes: argv.includes('--yes') || undefined },
    };
    const proxiedExit = await runInRequestContext(proxied, async () => {
      try {
        await createCli().parseAsync(['--proxy', baseUrl, '--output', 'json', ...argv], {
          from: 'user',
        });
        return proxied.exitCode ?? 0;
      } catch (error) {
        if (error instanceof DispatchExit) return error.code;
        throw error;
      }
    });

    return {
      localExit,
      proxiedExit,
      localOut: normalize(local.stdout.join('\n')),
      proxiedOut: normalize(proxied.stdout.join('\n')),
    };
  }

  it.each([
    [
      'down',
      ['repo', 'down', 'shop:px'],
      'shop:px',
      '22222222-2222-4222-8222-222222222222',
      'down',
    ],
    [
      'down --unmount',
      ['repo', 'down', 'shop:px', '--unmount'],
      'shop:px',
      '22222222-2222-4222-8222-222222222222',
      'unmount',
    ],
    [
      'delete',
      ['repo', 'delete', 'shop:px', '--yes'],
      'shop:px',
      '22222222-2222-4222-8222-222222222222',
      'delete',
    ],
  ])(
    'repo %s prints one result document on stdout either way, not the renet repository list',
    async (_verb, argv, repository, repositoryGuid, action) => {
      const run = await runBothWays(argv, REPO_LIST);

      expect(run.localExit).toBe(0);
      expect(run.proxiedExit).toBe(0);
      expect(run.proxiedOut).toBe(run.localOut);
      expect(JSON.parse(run.localOut)).toMatchObject({
        success: true,
        data: { repository, repositoryGuid, machine: 'm1', action },
      });
    }
  );

  it.each([
    ['down', ['repo', 'down', 'shop:px']],
    ['delete', ['repo', 'delete', 'shop:px', '--yes']],
  ])('a failed repo %s prints no result document and exits non-zero', async (_verb, argv) => {
    const run = await runBothWays(argv, '', true);

    expect(run.localExit).not.toBe(0);
    expect(run.proxiedExit).not.toBe(0);
    expect(`${run.localOut}${run.proxiedOut}`).not.toMatch(/"success": true|"action"/);
  });

  it('repo up prints one result document on stdout either way, not the renet repository list', async () => {
    const run = await runBothWays(['repo', 'up', 'shop:px', '--no-start'], REPO_LIST);

    expect(run.localExit).toBe(0);
    expect(run.proxiedExit).toBe(0);
    expect(run.proxiedOut).toBe(run.localOut);
    expect(JSON.parse(run.localOut)).toMatchObject({
      success: true,
      data: {
        repository: 'shop:px',
        repositoryGuid: '22222222-2222-4222-8222-222222222222',
        machine: 'm1',
        action: 'mount',
      },
    });
  });

  it('repo status prints the record on stdout either way, as a single JSON document', async () => {
    const run = await runBothWays(['repo', 'status', 'shop:px'], STATUS_RECORD);

    expect(run.localExit).toBe(0);
    expect(run.proxiedExit).toBe(0);
    expect(run.localOut).toContain('22222222-2222-4222-8222-222222222222');
    expect(run.proxiedOut).toBe(run.localOut);
    expect(run.proxiedOut.match(/22222222-2222-4222-8222-222222222222/g)).toHaveLength(1);
    expect(() => JSON.parse(run.localOut)).not.toThrow();
  });
});
