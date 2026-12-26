/** What an AI agent is refused by the config commands other than `config field`, and what stays open to it. */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WK_ACCOUNT_DEV_PORT, WK_BENCH_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import { DEFAULT_REGION } from '@rediacc/shared/regions';
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  agent: true,
  served: false,
  access: undefined as object | undefined,
  updateAccess: vi.fn(),
  addCloudProvider: vi.fn(),
  push: vi.fn(async () => ({ changes: [], written: false })),
}));
vi.mock('../../i18n/index.js', () => ({
  t: (key: string, vars?: object) => `${key} ${JSON.stringify(vars ?? {})}`,
}));
vi.mock('../../utils/agent-guard.js', () => ({
  isAgentEnvironment: () => m.agent,
  // The rule of the real one, without its overrides: a development VM is open to an agent.
  assertAgentMachineAccess: (name: string) =>
    m.agent && name !== 'dev-vm'
      ? Promise.reject(new Error(`machineGuard ${name}`))
      : Promise.resolve(),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getAccess: async () => m.access,
    updateAccess: m.updateAccess,
    getLocalMachine: async () => ({}),
    listMachines: async () => ['prod', 'dev-vm'].map((name) => ({ name, config: {} })),
    addCloudProvider: m.addCloudProvider,
  },
}));
vi.mock('../../services/core/request-context.js', async (actual) => ({
  ...(await actual<typeof import('../../services/core/request-context.js')>()),
  currentRequestContext: () => (m.served ? {} : undefined),
}));
vi.mock('../../services/machine/access-push.js', () => ({ pushAccess: m.push }));
vi.mock('../../services/core/output.js', () => ({
  outputService: { success: vi.fn(), info: vi.fn(), print: vi.fn(), warn: vi.fn() },
}));
vi.mock('../../utils/errors.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/errors.js')>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

const { registerAccessCommands } = await import('../config-access.js');
const { assertAgentKeepsPolicy } = await import('../../services/config/field-gate.js');
const { registerAccessCommands: registerMachineAccess } = await import('../machine/access.js');
const { registerProviderCommands } = await import('../machine/provider.js');
const { assertAgentMayImport, assertAgentMayUnlink } = await import('../config-remote-unlink.js');

const KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIN7gIAHNNi3h3d3UbYWPMG9ICxHNb8WcMmfMGrYmop66';

const run = async (...args: string[]) => {
  const program = new Command();
  program.exitOverride().option('-o, --output <format>', '', 'json');
  registerAccessCommands(program.command('config'), program);
  registerMachineAccess(program.command('machine'), program);
  registerProviderCommands(program);
  await program.parseAsync(args, { from: 'user' });
};
const boundTo = (machine: string) => ({
  keys: { ops: { publicKey: KEY, machines: { [machine]: {} } } },
});

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(m, { agent: true, served: false, access: undefined });
  process.env.TEST_PROVIDER_TOKEN = 'token';
});

describe('who may log in to a machine', () => {
  const commands = (machine: string) => [
    ['config', 'access', 'add', 'ops', '--public-key', KEY],
    ['config', 'access', 'ranges', '--ipv4', '203.0.113.0/24'],
    ['config', 'access', 'ranges', '--clear'],
    ['machine', 'access', 'set', machine, '--key', 'ops'],
    ['machine', 'access', 'push', machine],
    ['config', 'access', 'remove', 'ops'],
    ['machine', 'access', 'remove', machine, '--key', 'ops'],
  ];
  const changes = () => m.updateAccess.mock.calls.length + m.push.mock.calls.length;

  it('is not changed by an agent on a real machine', async () => {
    m.access = boundTo('prod');
    for (const args of commands('prod')) {
      await expect(run(...args), args.join(' ')).rejects.toThrow('machineGuard prod');
    }
    expect(changes()).toBe(0);
  });

  it('is changed by an agent on a development VM, and by a person anywhere', async () => {
    m.access = boundTo('dev-vm');
    for (const args of commands('dev-vm')) await run(...args);
    m.agent = false;
    m.access = boundTo('prod');
    for (const args of commands('prod')) await run(...args);
    expect(changes()).toBe(14);
  });

  it('a binding to a machine that is gone from the config may be cleaned up', async () => {
    m.access = boundTo('gone');
    await run('config', 'access', 'remove', 'ops');
    await run('machine', 'access', 'remove', 'gone', '--key', 'ops');
    expect(changes()).toBe(2);
    m.access = { keys: { ops: { publicKey: KEY, machines: { gone: {}, prod: {} } } } };
    await expect(run('config', 'access', 'remove', 'ops')).rejects.toThrow('machineGuard prod');
    expect(changes()).toBe(2);
  });

  it('a key bound to no machine, and a dry run, open nothing', async () => {
    await run('config', 'access', 'add', 'new', '--public-key', KEY);
    await run('machine', 'access', 'push', 'prod', '--dry-run');
    expect(changes()).toBe(2);
  });
});

describe('what only a person switches', () => {
  it('a local policy, by attaching the config to a store', () => {
    const governed = { policy: { version: 1 } } as never;
    expect(() => assertAgentKeepsPolicy(governed)).toThrow('/policy');
    assertAgentKeepsPolicy({} as never);
    m.agent = false;
    assertAgentKeepsPolicy(governed);
  });
});

describe('provider add', () => {
  const add = (...args: string[]) =>
    run('provider', 'add', 'p', '--token-env', 'TEST_PROVIDER_TOKEN', ...args);

  it('takes the module source from a person only', async () => {
    await expect(add('--source', 'x/y')).rejects.toThrow('fieldByPerson');
    expect(m.addCloudProvider).not.toHaveBeenCalled();
    await add('--provider', 'hetzner');
    m.agent = false;
    await add('--source', 'x/y');
    expect(m.addCloudProvider).toHaveBeenCalledTimes(2);
  });
});

describe('vault disable', () => {
  const context = (policy: object | null) => ({ policy }) as never;
  const governed = context({ org: { version: 1 }, locked: [] });
  const free = context({ locked: [] });
  // null: this device never recorded a session.
  const unlink = (server: string, local: boolean, recorded: unknown = free, live = recorded) =>
    assertAgentMayUnlink('c', server, local, async () => ({
      cachedPolicyContext: async () => (recorded ?? undefined) as never,
      policyContext: async () => live as never,
    }));
  // The list the CLI ships is a copy of this file (check_regions_sync.py).
  const file = join(import.meta.dirname, '..', '..', '..', '..', '..', 'regions.json');
  const rows = JSON.parse(readFileSync(file, 'utf8')).regions as {
    domain: string;
    bench: { host: string; retiredHosts?: string[]; proxyHost?: string };
  }[];
  const [retiredHost] = rows.flatMap(({ bench }) => bench.retiredHosts ?? []);
  const retired = `https://${retiredHost}`;

  describe.each([true, false])('--local: %s', (local) => {
    it.each([
      ['a production server', `https://${DEFAULT_REGION.domain}`],
      ['an address nobody knows', 'https://vault.example.com'],
      ['a name that only looks like bench', `${WK_BENCH_ORIGIN}.example.com`],
      ['bench on another port', `${WK_BENCH_ORIGIN}:8443`],
      ['a name that only starts like localhost', 'http://localhost.example.com'],
      ['no address at all', 'not a url'],
    ])('is refused to an agent on %s, with or without a policy', async (_what, server) => {
      for (const recorded of [free, governed, null]) {
        await expect(unlink(server, local, recorded)).rejects.toThrow('vaultDisable');
      }
    });

    it.each([
      ['bench', WK_BENCH_ORIGIN],
      ['the retired bench address', retired],
      ['localhost', `http://localhost:${WK_ACCOUNT_DEV_PORT}`],
      ['the loopback address', `http://127.0.0.1:${WK_ACCOUNT_DEV_PORT}`],
    ])('is open to an agent on %s, but not where a policy governs it', async (_what, server) => {
      await unlink(server, local);
      await expect(unlink(server, local, governed)).rejects.toThrow('vaultDisable');
    });
  });

  // Operator ruling of 2026-12-26: only a person switches the vault off. Bench and this computer are the two exceptions.
  it('is open to an agent on bench and on this computer, and on no other address', async () => {
    const bench = rows.flatMap((row) => [row.bench.host, ...(row.bench.retiredHosts ?? [])]);
    const exceptions = [
      ...bench.map((host) => `https://${host}`),
      'http://localhost',
      'http://127.0.0.1',
      'http://127.8.9.1:8080',
      'http://[::1]:8080',
    ];
    const others = [
      ...rows.map((row) => `https://${row.domain}`),
      ...rows.flatMap(({ bench: { proxyHost } }) => (proxyHost ? [`https://${proxyHost}`] : [])),
      ...bench.map((host) => `http://${host}`),
      ...bench.map((host) => `https://${host}@vault.example.com`),
      'https://localhost@vault.example.com',
      'https://127.0.0.1.example.com',
      'http://0.0.0.0',
      'http://10.0.0.5',
      'http://192.168.1.10:8080',
      'http://[::ffff:10.0.0.5]',
      'http://vault.local',
    ];
    const opened: string[] = [];
    for (const server of [...exceptions, ...others]) {
      const both = [unlink(server, true), unlink(server, false)];
      const answers = await Promise.allSettled(both);
      if (answers.some(({ status }) => status === 'fulfilled')) opened.push(server);
    }
    expect(rows.length).toBeGreaterThan(1);
    expect(opened).toEqual(exceptions);
  });

  it('a device that recorded nothing may unlink bench, and no server of this computer', async () => {
    await unlink(WK_BENCH_ORIGIN, true, null);
    await unlink(retired, true, null);
    await expect(unlink(`http://localhost:${WK_ACCOUNT_DEV_PORT}`, true, null)).rejects.toThrow(
      'vaultDisable'
    );
    await expect(unlink(`http://127.0.0.1:${WK_ACCOUNT_DEV_PORT}`, true, null)).rejects.toThrow(
      'vaultDisable'
    );
  });

  it('--local reads what this device recorded, and the other form asks the server', async () => {
    await unlink(WK_BENCH_ORIGIN, true, null, governed);
    await unlink(WK_BENCH_ORIGIN, true, free, governed);
    await unlink(WK_BENCH_ORIGIN, false, governed, free);
    await expect(unlink(WK_BENCH_ORIGIN, false, free, governed)).rejects.toThrow('vaultDisable');
  });

  it('is refused to a served request, and open to a person', async () => {
    Object.assign(m, { agent: false, served: true });
    const production = `https://${DEFAULT_REGION.domain}`;
    await expect(unlink(production, true)).rejects.toThrow('vaultDisable');
    m.served = false;
    await unlink(production, true, governed);
    await unlink(production, false, governed);
  });
});

describe('config import-machine out of a config that a policy limits', () => {
  const policy = { version: 1 };
  const production = `https://${DEFAULT_REGION.domain}`;
  const from = (source: object, recorded: unknown = { locked: [] }) =>
    assertAgentMayImport(source as never, 'c', async () => ({
      cachedPolicyContext: async () => (recorded ?? undefined) as never,
      policyContext: () => Promise.reject(new Error('the server was asked')),
    }));

  it('is refused to an agent and to a served request', async () => {
    for (const who of [{ agent: true }, { agent: false, served: true }]) {
      Object.assign(m, who);
      for (const source of [{ policy }, { remote: { apiUrl: production } }]) {
        await expect(from(source)).rejects.toThrow('importLimited');
      }
      await from({});
    }
  });

  it('is open on a test server, where no policy governs the config', async () => {
    const remote = { apiUrl: WK_BENCH_ORIGIN };
    await from({ remote });
    await from({ remote: { apiUrl: `http://localhost:${WK_ACCOUNT_DEV_PORT}` } });
    // Nothing recorded, as right after `vault enable`, does not say that there is no policy.
    await expect(from({ remote }, null)).rejects.toThrow('importLimited');
    await expect(from({ remote }, { policy: { org: { version: 1 } } })).rejects.toThrow(
      'importLimited'
    );
    await expect(from({ remote, policy })).rejects.toThrow('importLimited');
  });

  it('is open to a person', async () => {
    m.agent = false;
    await from({ policy, remote: { apiUrl: production } });
  });
});
