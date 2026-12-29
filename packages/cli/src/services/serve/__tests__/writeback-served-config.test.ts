/**
 * The config-plane commands the console runs through the executor (EXECUTOR_SERVED in
 * packages/shared/src/cli-contract/executor-served.ts). Each one is dispatched through the real
 * serve app in container mode, as a sealed run on its slice, against the fake config store. The
 * executor holds no CEK and pushes nothing (PLAN-config-modes D1): a write comes back as write
 * intents, which the client saves as one new version that the next pull sees, and no machine is
 * called; a read returns no intents. The request-scope guards the serving needs are pinned beside them: a
 * value read from stdin, a device-local pointer, and the churn estimate the executor cannot make.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import ssh2 from 'ssh2';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
  assertAgentMachineAccess: async () => undefined,
}));

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-writeback-served-config-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { CLI_CONTRACT } from '@rediacc/shared/cli-contract';
import { EXECUTOR_SERVED } from '@rediacc/shared/cli-contract/executor-served';
import { WK_BENCH_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import { getConfigDir } from '@rediacc/shared/paths';
import { cutRunSlice } from './slice-fixture.js';
import {
  bootContainerExecutor,
  type ContainerExecutor,
  createFakeConfigStore,
  type FakeConfigStore,
  fakeRenet,
  OPEN_POLICY,
} from './writeback-harness.js';

const ACCESS_KEY = ssh2.utils.generateKeyPairSync('ed25519', { comment: 'console' }).public;
const CERT_DOMAIN = 'm1.example.com';

function packedAcme(): string {
  const acme = {
    letsencrypt: {
      Certificates: [{ domain: { main: CERT_DOMAIN }, certificate: 'C', key: 'K' }],
    },
  };
  return gzipSync(Buffer.from(JSON.stringify(acme), 'utf8')).toString('base64');
}

function storedConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000c1',
    version: 5,
    credentials: { ssh: { privateKey: 'KEY' } },
    defaults: { pruneGraceDays: 9 },
    access: {
      keys: {
        team: { publicKey: ACCESS_KEY, sourceRanges: { ipv4: ['198.51.100.0/24'] } },
      },
    },
    resources: {
      machines: {
        m1: { ip: '10.1.1.1', user: 'root', port: 22, backupStrategies: ['nightly'] },
        m2: { ip: '10.1.1.2', user: 'root', port: 22 },
      },
      backupStrategies: {
        nightly: { destinations: [], schedule: '0 3 * * *' },
      },
      repositories: {},
    },
    state: {
      certCache: {
        [CERT_DOMAIN]: {
          baseDomain: CERT_DOMAIN,
          updatedAt: '2026-11-30T00:00:00Z',
          sourceMachine: 'm1',
          certCount: 1,
          certs: { [CERT_DOMAIN]: '2027-03-01T00:00:00Z' },
          data: packedAcme(),
          rawSize: 0,
        },
      },
    },
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
}

type Config = RdcConfig & Record<string, unknown>;

interface WriteCase {
  pathKey: string;
  params: Record<string, unknown>;
  positionals: Record<string, unknown>;
  /** What the store must hold after the client saved the run's change. */
  check(stored: Config): void;
}

const machines = (c: Config) => c.resources?.machines ?? {};
const strategies = (c: Config) => c.resources?.backupStrategies ?? {};

const WRITES: WriteCase[] = [
  {
    pathKey: 'config set',
    params: {},
    positionals: { key: 'language', value: 'de' },
    check: (c) => expect(c.defaults?.language).toBe('de'),
  },
  {
    pathKey: 'config clear',
    params: {},
    positionals: { key: 'prune-grace-days' },
    check: (c) => expect(c.defaults?.pruneGraceDays).toBeUndefined(),
  },
  {
    pathKey: 'config field set',
    // A sensitive path: the caller proves the value it replaces with --current, as in a terminal.
    params: { pointer: '/resources/machines/m2/user', new: 'admin', current: 'root' },
    positionals: {},
    check: (c) => expect(machines(c).m2?.user).toBe('admin'),
  },
  {
    pathKey: 'config field unset',
    params: { pointer: '/resources/machines/m2/port' },
    positionals: {},
    check: (c) => expect(machines(c).m2?.port).toBeUndefined(),
  },
  {
    pathKey: 'backup strategy set',
    params: { cron: '30 4 * * *' },
    positionals: { strategy: 'nightly' },
    check: (c) => expect(strategies(c).nightly?.schedule).toBe('30 4 * * *'),
  },
  {
    pathKey: 'backup strategy bind',
    params: { machine: 'm2' },
    positionals: { strategy: 'nightly' },
    check: (c) => expect(machines(c).m2?.backupStrategies).toEqual(['nightly']),
  },
  {
    pathKey: 'backup strategy unbind',
    params: { machine: 'm1' },
    positionals: { strategy: 'nightly' },
    check: (c) => expect(machines(c).m1?.backupStrategies ?? []).toEqual([]),
  },
  {
    pathKey: 'backup strategy remove',
    params: { unbind: true },
    positionals: { strategy: 'nightly' },
    check: (c) => {
      expect(strategies(c).nightly).toBeUndefined();
      expect(machines(c).m1?.backupStrategies ?? []).toEqual([]);
    },
  },
  {
    pathKey: 'machine access set',
    params: { key: 'team' },
    positionals: { machine: 'm1' },
    check: (c) => expect(c.access?.keys?.team?.machines?.m1).toBeTruthy(),
  },
  {
    pathKey: 'machine infra set',
    params: { 'public-ipv4': '203.0.113.7', 'base-domain': 'apps.example.com' },
    positionals: { machine: 'm1' },
    check: (c) =>
      expect(machines(c).m1?.infra).toMatchObject({
        publicIPv4: '203.0.113.7',
        baseDomain: 'apps.example.com',
      }),
  },
  {
    pathKey: 'machine infra tls clear',
    params: {},
    positionals: {},
    check: (c) => expect(c.state?.certCache).toBeUndefined(),
  },
];

/** The reads: nothing is pushed, and the answer comes from the session config. */
const READS: { pathKey: string; params: Record<string, unknown>; stdout: RegExp }[] = [
  { pathKey: 'config field list', params: { sensitive: true }, stdout: /credentials/ },
  { pathKey: 'machine infra tls status', params: {}, stdout: new RegExp(CERT_DOMAIN) },
];

describe('the config-plane commands the console runs through the executor', () => {
  let executor: ContainerExecutor | undefined;
  let store: FakeConfigStore;
  let renet: ReturnType<typeof fakeRenet>;

  beforeEach(async () => {
    store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    renet = fakeRenet();
    executor = await bootContainerExecutor(store, renet.executor);
    await executor.grantKey();
  });

  afterEach(async () => {
    await executor?.close();
    executor = undefined;
  });

  it('serves exactly these commands, every one proxyCapable in the contract', () => {
    const served = [...WRITES, ...READS, { pathKey: 'machine access remove' }].map(
      (c) => c.pathKey
    );
    for (const pathKey of served) {
      expect(EXECUTOR_SERVED[pathKey], pathKey).toBeTruthy();
      const entry = CLI_CONTRACT.commands.find((c) => c.pathKey === pathKey);
      expect(entry?.proxyCapable, pathKey).toBe(true);
    }
  });

  it.each(WRITES.map((c) => [c.pathKey, c] as const))(
    '%s comes back as write intents the client saves once, and the next pull sees it',
    async (_pathKey, c) => {
      const before = store.version();
      // As inside an open window, which lets in the ones that ask for a passkey.
      const ran = await executor!.command(c.pathKey, c.params, c.positionals, {
        admittedBy: 'window',
      });

      expect(ran.result.success, `${ran.stdout ?? ''}${ran.stderr ?? ''}`).toBe(true);
      expect(renet.calls).toEqual([]);
      expect(ran.configIntents?.intents.length).toBeGreaterThan(0);
      expect(store.puts).toEqual([]);
      expect(store.version()).toBe(before + 1);
      c.check((await store.current()) as Config);
    }
  );

  it('machine access remove drops the binding machine access set wrote, one save each', async () => {
    const before = store.version();
    const set = await executor!.command('machine access set', { key: 'team' }, { machine: 'm1' });
    expect(set.result.success).toBe(true);
    expect((await store.current()).access?.keys?.team?.machines?.m1).toBeTruthy();

    const removed = await executor!.command(
      'machine access remove',
      { key: 'team' },
      { machine: 'm1' }
    );
    expect(removed.result.success, `${removed.stdout ?? ''}${removed.stderr ?? ''}`).toBe(true);
    expect((await store.current()).access?.keys?.team?.machines?.m1).toBeUndefined();
    expect(store.version()).toBe(before + 2);
    expect(store.puts).toEqual([]);
    expect(renet.calls).toEqual([]);
  });

  it.each(READS.map((c) => [c.pathKey, c] as const))(
    '%s answers from its slice and changes nothing',
    async (_pathKey, c) => {
      const before = store.version();
      const ran = await executor!.command(c.pathKey, c.params, {});
      expect(ran.result.success, `${ran.stdout ?? ''}${ran.stderr ?? ''}`).toBe(true);
      expect(`${ran.stdout ?? ''}${ran.stderr ?? ''}`).toMatch(c.stdout);
      expect(ran.configIntents).toBeUndefined();
      expect(store.version()).toBe(before);
      expect(renet.calls).toEqual([]);
    }
  );

  it('refuses a value passed as "-": the executor has no stdin of the caller', async () => {
    const before = store.version();
    const ran = await executor!.command(
      'config field set',
      { pointer: '/resources/machines/m2/user', new: '-', current: 'root' },
      {}
    );
    expect(ran.result.success).toBe(false);
    expect(`${ran.result.error ?? ''}${ran.stdout ?? ''}${ran.stderr ?? ''}`).toMatch(/stdin/);
    expect(store.version()).toBe(before);
  });

  it('refuses a device-local pointer: it names the executor copy, not the synced config', async () => {
    const before = store.version();
    const ran = await executor!.command(
      'config field set',
      { pointer: '/credentials/masterPasswordVerifier', new: 'x' },
      {}
    );
    expect(ran.result.success).toBe(false);
    expect(`${ran.result.error ?? ''}${ran.stdout ?? ''}${ran.stderr ?? ''}`).toMatch(
      /device-local/
    );
    expect(store.version()).toBe(before);
  });

  it('refuses what only a person may change', async () => {
    const before = store.version();
    const edit = { pointer: '/renetPath', new: '/tmp/renet' };
    const ran = await executor!.command('config field set', edit, {});
    expect(ran.result.success).toBe(false);
    expect(`${ran.result.error ?? ''}${ran.stdout ?? ''}${ran.stderr ?? ''}`).toContain(
      'Only a person may change /renetPath'
    );
    expect(store.version()).toBe(before);
  });

  it('prices no RPO target from the executor host: the churn estimate needs --no-estimate there', async () => {
    // The executor's own sidecar holds a measurement under the session's config name; it belongs to the executor's config, so it must not price the caller's target.
    const dir = join(getConfigDir(), 'churn-probes');
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'rediacc.json'),
      JSON.stringify({
        'host-repo': {
          measuredAt: new Date().toISOString(),
          summary: {
            samples: 3,
            baselines: 0,
            skipped: 0,
            failed: 0,
            maxChangedCellsPerRun: { '4MiB': 12 },
          },
        },
      })
    );
    const before = store.version();
    const refused = await executor!.command(
      'backup strategy set',
      { rpo: '6h' },
      { strategy: 'nightly' }
    );
    expect(refused.result.success).toBe(false);
    expect(store.version()).toBe(before);

    const unestimated = await executor!.command(
      'backup strategy set',
      { rpo: '6h', 'no-estimate': true },
      { strategy: 'nightly' }
    );
    expect(
      unestimated.result.success,
      `${unestimated.stdout ?? ''}${unestimated.stderr ?? ''}`
    ).toBe(true);
    expect(store.version()).toBe(before + 1);
  });
});

describe('a purge of backups that a console run asks for', () => {
  const vmConfig = (): RdcConfig => {
    const config = storedConfig();
    const tags = { latest: { repositoryGuid: '11111111-1111-4111-8111-111111111111' } };
    Object.assign(config.resources ?? {}, {
      machines: { vm: { ip: '192.168.111.11', user: 'root', port: 22 } },
      repositories: { app: { grand: 'latest', placement: { machine: 'vm' }, tags } },
    });
    return config;
  };

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('is judged as on any original, wherever the repository is placed, save on bench', async () => {
    const store = await createFakeConfigStore(vmConfig());
    const executor = await bootContainerExecutor(store, fakeRenet().executor);
    try {
      await executor.grantKey();
      const status = async (params: Record<string, unknown>) => {
        const body = { pathKey: 'repo delete', params, positionals: { ref: 'app' } };
        const response = await executor.post(body);
        await response.text();
        return response.status;
      };
      const preview = { 'dry-run': true };
      expect(await status(preview)).toBe(200);
      expect(await status({ ...preview, 'purge-backups': true })).toBe(403);
      vi.stubEnv('REDIACC_ACCOUNT_SERVER', WK_BENCH_ORIGIN);
      expect(await status({ ...preview, 'purge-backups': true })).toBe(200);
    } finally {
      await executor.close();
    }
  });
});

describe('config field set on a slice that leaves something out', () => {
  const GUID = '11111111-1111-4111-8111-111111111111';
  const seed = (): RdcConfig => {
    const config = storedConfig();
    const tags = { latest: { repositoryGuid: GUID } };
    Object.assign(config.resources ?? {}, {
      repositories: { app: { grand: 'latest', placement: { machine: 'm1' }, tags } },
    });
    const provider = { baseURL: 'https://ai.example.com', key: 'provider-key' };
    return { ...config, ai: { providers: { own: provider } } } as unknown as RdcConfig;
  };
  const machine = JSON.stringify({ ip: '10.1.1.9', user: 'root' });
  const family = JSON.stringify({
    grand: 'other',
    placement: { machine: 'm2' },
    tags: { other: { repositoryGuid: GUID.replaceAll('1', '2') } },
  });

  async function edit(pointer: string, value: string, carried?: string[]) {
    const store = await createFakeConfigStore(seed(), OPEN_POLICY);
    const executor = await bootContainerExecutor(store, fakeRenet().executor);
    try {
      await executor.grantKey();
      const run = { pathKey: 'config field set', params: { pointer, new: value }, positionals: {} };
      const slice = await cutRunSlice(store, run, carried ? { pointers: carried } : {});
      const response = await executor.post(run, { slice });
      const text = await response.text();
      const line = text.split('\n').find((l) => l.includes('"kind":"result"')) ?? '{}';
      return { text, result: JSON.parse(line) as { configIntents?: { intents: unknown[] } } };
    } finally {
      await executor.close();
    }
  }

  it.each([
    ['the address of a provider', '/ai/providers/own/baseURL', 'https://other.example.com'],
    ['a repository', '/resources/repositories/app', family],
    ['the tag behind a name', '/resources/repositories/app/grand', 'other'],
  ])(
    'refuses %s that was left out, which looks like an addition',
    async (_what, pointer, value) => {
      const { text, result } = await edit(pointer, value, ['/machines/m1', '/ssh']);
      expect(text).toContain('not visible to this run');
      expect(result.configIntents).toBeUndefined();
    }
  );

  it('refuses the policy with or without a slice of it', async () => {
    for (const carried of [undefined, ['/machines/m1']]) {
      const { text, result } = await edit('/policy', '{"version":1}', carried);
      expect(text).toMatch(/Only a person may change \/policy|not visible to this run/);
      expect(result.configIntents).toBeUndefined();
    }
  });

  it('adds a new entry when the whole config was cut, and changes one that the slice carries', async () => {
    const added = await edit('/resources/machines/m9', machine);
    expect(added.result.configIntents?.intents, added.text).toHaveLength(1);
    const changed = await edit('/resources/machines/m2/port', '2222', ['/machines/m2']);
    expect(changed.result.configIntents?.intents, changed.text).toHaveLength(1);
  });
});
