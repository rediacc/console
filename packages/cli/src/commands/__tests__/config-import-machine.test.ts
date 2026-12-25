/**
 * `rdc config import-machine <machine> --from <config>` (PLAN-hostinger-to-bench Design 5), driven
 * end to end against real config files in a throwaway XDG_CONFIG_HOME: absent entries are added,
 * equal ones are no-ops, a same-name repository with another GUID and a differing strategy are
 * refused with nothing written, the output never carries a credential, key or GUID value, and the
 * write goes through `updateSyncedConfig`.
 */

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { Command } from 'commander';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const configHome = mkdtempSync(join(tmpdir(), 'rdc-import-machine-'));
const priorXdgConfigHome = process.env.XDG_CONFIG_HOME;
const priorRediaccConfig = process.env.REDIACC_CONFIG;
process.env.XDG_CONFIG_HOME = configHome;
delete process.env.REDIACC_CONFIG;

const SRC = 'imsrc';
const DST = 'imdst';

const GUID_MAIL = '11111111-1111-4111-8111-111111111111';
const GUID_MAIL_PRE = '22222222-2222-4222-8222-222222222222';
const GUID_OPS = '33333333-3333-4333-8333-333333333333';
const GUID_OTHER = '44444444-4444-4444-8444-444444444444';
const GUID_ELSEWHERE = '55555555-5555-4555-8555-555555555555';
const CRED_MAIL = 'cred-mail-0f9e8d7c6b5a';
const CRED_PRE = 'cred-pre-a1b2c3d4e5f6';
const CRED_OPS = 'cred-ops-99887766';
// Built from parts so the source carries no private-key header the secret-shape scans would flag.
const KEY_KIND = ['OPENSSH', 'PRIVATE', 'KEY'].join(' ');
const SSH_PRIV = `-----BEGIN ${KEY_KIND}-----\nsecretbody\n-----END ${KEY_KIND}-----`;
const SECRET_VALUE = 'repo-secret-value-xyz';
const SECRET_STRINGS = [
  GUID_MAIL,
  GUID_MAIL_PRE,
  GUID_OPS,
  GUID_OTHER,
  CRED_MAIL,
  CRED_PRE,
  CRED_OPS,
  'secretbody',
  SECRET_VALUE,
];

const out = vi.hoisted(() => ({
  print: vi.fn(),
  info: vi.fn(),
  success: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}));
// A person runs these cases, unless one says otherwise.
const who = vi.hoisted(() => ({ agent: false }));
vi.mock('../../utils/agent-guard.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => who.agent,
}));
const judge = vi.hoisted(() => vi.fn());
vi.mock('../../services/policy/lineage-owner.js', () => ({ assertAgentMayTakeBackups: judge }));
vi.mock('../../services/core/output.js', () => ({ outputService: out }));
vi.mock('../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/errors.js')>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

const sync = vi.hoisted(() => ({ passThrough: true, calls: [] as string[] }));
vi.mock('../../services/config/synced-write.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../services/config/synced-write.js')>();
  return {
    ...real,
    updateSyncedConfig: (...args: Parameters<typeof real.updateSyncedConfig>) => {
      sync.calls.push(args[0]);
      return sync.passThrough ? real.updateSyncedConfig(...args) : Promise.resolve();
    },
  };
});

const { getConfigDir } = await import('@rediacc/shared/paths');
const { configFileStorage } = await import('../../adapters/config-file-storage.js');
const { configService } = await import('../../services/config/config-resources.js');
const { registerImportMachineCommand } = await import('../config-import-machine.js');
const { CliExitError } = await import('../../utils/cli-exit-error.js');
const { ValidationError } = await import('../../utils/errors.js');

type Cfg = Awaited<ReturnType<typeof configFileStorage.load>>;
type Res = NonNullable<Cfg['resources']>;

const nightly = {
  destinations: [{ kind: 'hosted-service' as const, name: 'hosted' }],
  schedule: '0 2 * * *',
  mode: 'hot' as const,
  bandwidthLimit: '12M',
};

function sourceResources(): Res {
  return {
    machines: {
      hostinger: {
        ip: '192.0.2.10',
        user: 'deploy',
        datastore: WK_DATASTORE_PATH,
        backupStrategies: ['nightly'],
      },
      elsewhere: { ip: '192.0.2.99', user: 'deploy' },
    },
    backupStrategies: { nightly },
    repositories: {
      mail: {
        placement: { machine: 'hostinger' },
        grand: 'latest',
        tags: {
          latest: {
            repositoryGuid: GUID_MAIL,
            credential: CRED_MAIL,
            sshPrivateKey: SSH_PRIV,
            secrets: { API_TOKEN: { mode: 'env', value: SECRET_VALUE } },
          },
          'pre-dms17': {
            repositoryGuid: GUID_MAIL_PRE,
            credential: CRED_PRE,
            grandGuid: GUID_MAIL,
          },
        },
      },
      ops: {
        placement: { machine: 'hostinger' },
        grand: 'latest',
        tags: { latest: { repositoryGuid: GUID_OPS, credential: CRED_OPS } },
      },
      faraway: {
        placement: { machine: 'elsewhere' },
        grand: 'latest',
        tags: { latest: { repositoryGuid: GUID_ELSEWHERE, credential: 'cred-far' } },
      },
    },
  };
}

type State = NonNullable<Cfg['state']>;

async function seed(name: string, resources: Res, state?: State): Promise<void> {
  await configFileStorage.delete(name).catch(() => undefined);
  await configFileStorage.init(name);
  await configFileStorage.update(name, (cfg) => ({
    ...cfg,
    resources,
    ...(state ? { state } : {}),
  }));
}

async function loadState(name: string): Promise<State> {
  return (await configFileStorage.loadDecrypted(name)).state ?? {};
}

function raw(name: string): string {
  return readFileSync(join(getConfigDir(), `${name}.json`), 'utf-8');
}

async function load(name: string): Promise<Res> {
  return (await configFileStorage.loadDecrypted(name)).resources ?? {};
}

async function run(args: string[], format = 'json'): Promise<void> {
  const program = new Command();
  program.exitOverride();
  program.option('-o, --output <format>', 'format', format);
  const config = program.command('config');
  registerImportMachineCommand(config, program);
  await program.parseAsync(['config', 'import-machine', ...args], { from: 'user' });
}

/** The JSON payload of the last `print` call. */
function report(): {
  changes: number;
  refusals: number;
  rows: { kind: string; name: string; status: string; reason?: string }[];
} {
  return out.print.mock.calls.at(-1)?.[0];
}

function status(name: string, kind?: string): string | undefined {
  return report().rows.find((r) => r.name === name && (!kind || r.kind === kind))?.status;
}

async function refusal(
  args: string[],
  format = 'json'
): Promise<InstanceType<typeof CliExitError>> {
  const err = await run(args, format).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(CliExitError);
  return err as InstanceType<typeof CliExitError>;
}

beforeEach(async () => {
  vi.clearAllMocks();
  who.agent = false;
  sync.passThrough = true;
  sync.calls = [];
  await seed(SRC, sourceResources());
  await seed(DST, {});
  configService.setRuntimeConfig(DST);
  configService.resetResourceView();
});

afterAll(() => {
  if (priorXdgConfigHome === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = priorXdgConfigHome;
  if (priorRediaccConfig === undefined) delete process.env.REDIACC_CONFIG;
  else process.env.REDIACC_CONFIG = priorRediaccConfig;
  rmSync(configHome, { recursive: true, force: true });
});

describe('config import-machine network IDs', () => {
  const srcState: State = {
    repos: { mail: { latest: { networkId: 2880 } }, ops: { latest: { networkId: 2944 } } },
    networkIds: { next: 3008 },
  };

  beforeEach(async () => {
    await seed(SRC, sourceResources(), srcState);
  });

  it('carries each imported repo networkId, leaves a repo without one bare, and moves the counter past them', async () => {
    await seed(DST, {}, { networkIds: { next: 2816 } });
    await run(['hostinger', '--from', SRC]);
    const state = await loadState(DST);
    expect(state.repos?.mail?.latest?.networkId).toBe(2880);
    expect(state.repos?.ops?.latest?.networkId).toBe(2944);
    // mail:pre-dms17 has no networkId in the source and gets none.
    expect(state.repos?.mail?.['pre-dms17']).toBeUndefined();
    expect(state.networkIds?.next).toBe(3008);
    expect(status('mail:latest', 'networkId')).toBe('added');
    expect(report().rows.some((r) => r.name === 'mail:pre-dms17' && r.kind === 'networkId')).toBe(
      false
    );
  });

  it('never lowers a counter already past the imported ids, and a rerun is a no-op', async () => {
    await seed(DST, {}, { networkIds: { next: 9000 } });
    await run(['hostinger', '--from', SRC]);
    expect((await loadState(DST)).networkIds?.next).toBe(9000);
    const before = raw(DST);
    await run(['hostinger', '--from', SRC]);
    expect(report().changes).toBe(0);
    expect(raw(DST)).toBe(before);
  });

  it('moves a counter that sits below an id the target already holds equal to the source', async () => {
    await seed(
      DST,
      {},
      {
        repos: { mail: { latest: { networkId: 2880 } }, ops: { latest: { networkId: 2944 } } },
        networkIds: { next: 2816 },
      }
    );
    await run(['hostinger', '--from', SRC]);
    expect(status('mail:latest', 'networkId')).toBe('equal');
    expect((await loadState(DST)).networkIds?.next).toBe(3008);
  });

  it('fills a networkId missing from an already imported tag', async () => {
    await run(['hostinger', '--from', SRC]);
    await configFileStorage.updateState(DST, (cfg) => ({ ...cfg, state: { repos: {} } }));
    await run(['hostinger', '--from', SRC]);
    expect(status('mail:latest', 'networkId')).toBe('added');
    expect((await loadState(DST)).repos?.mail?.latest?.networkId).toBe(2880);
  });

  it('refuses an id the target holds for another repository, naming both, and writes nothing', async () => {
    await seed(DST, {}, { repos: { other: { latest: { networkId: 2880 } } } });
    const before = raw(DST);
    const err = await refusal(['hostinger', '--from', SRC]);
    expect(err.exitCode).toBe(12);
    expect(err.details?.join('\n')).toMatch(/mail:latest and other:latest both hold 2880/);
    expect(raw(DST)).toBe(before);
    expect(sync.calls).toEqual([]);
  });

  it('refuses a tag the target holds under another networkId', async () => {
    await run(['hostinger', '--from', SRC]);
    await configFileStorage.updateState(DST, (cfg) => ({
      ...cfg,
      state: {
        ...cfg.state,
        repos: { ...cfg.state?.repos, mail: { latest: { networkId: 4096 } } },
      },
    }));
    const err = await refusal(['hostinger', '--from', SRC]);
    expect(err.details).toContain('networkId mail:latest: network-id-differs');
  });
});

describe('config import-machine', () => {
  it('adds the machine, its bound strategy, every repository placed on it and every tag', async () => {
    await run(['hostinger', '--from', SRC]);

    const dst = await load(DST);
    const src = sourceResources();
    expect(dst.machines?.hostinger).toEqual(src.machines?.hostinger);
    expect(dst.backupStrategies?.nightly).toEqual(nightly);
    expect(dst.repositories?.mail).toEqual(src.repositories?.mail);
    expect(dst.repositories?.ops).toEqual(src.repositories?.ops);
    expect(report().changes).toBe(8);
    expect(status('mail:pre-dms17')).toBe('added');
    expect(status('hostinger/nightly', 'binding')).toBe('added');
  });

  it('control: leaves other machines and the repositories placed on them alone', async () => {
    await run(['hostinger', '--from', SRC]);
    const dst = await load(DST);
    expect(dst.machines?.elsewhere).toBeUndefined();
    expect(dst.repositories?.faraway).toBeUndefined();
  });

  it('a second run reports 0 changes and writes nothing', async () => {
    await run(['hostinger', '--from', SRC]);
    const before = raw(DST);
    sync.calls = [];
    await run(['hostinger', '--from', SRC]);
    expect(report().changes).toBe(0);
    expect(report().refusals).toBe(0);
    expect(report().rows.every((r) => r.status === 'equal')).toBe(true);
    expect(raw(DST)).toBe(before);
    expect(sync.calls).toEqual([]);
  });

  it('adds only the missing tags and bindings to an existing machine and family, keeping target-owned fields', async () => {
    const src = sourceResources();
    await seed(DST, {
      machines: {
        hostinger: {
          ...src.machines!.hostinger,
          backupStrategies: undefined,
          maintenanceWindow: '00:00-01:00',
        },
      },
      repositories: {
        mail: { ...src.repositories!.mail, tags: { latest: src.repositories!.mail.tags.latest } },
      },
    });
    await run(['hostinger', '--from', SRC]);

    const dst = await load(DST);
    expect(dst.machines?.hostinger.maintenanceWindow).toBe('00:00-01:00');
    expect(dst.machines?.hostinger.backupStrategies).toEqual(['nightly']);
    expect(dst.repositories?.mail.tags['pre-dms17']).toEqual(
      src.repositories!.mail.tags['pre-dms17']
    );
    expect(status('hostinger', 'machine')).toBe('equal');
    expect(status('mail:latest')).toBe('equal');
    expect(status('mail:pre-dms17')).toBe('added');
    expect(status('ops', 'repository')).toBe('added');
  });

  it('refuses a same-name repository with a different GUID and writes nothing', async () => {
    const src = sourceResources();
    await seed(DST, {
      repositories: {
        ops: {
          ...src.repositories!.ops,
          tags: { latest: { repositoryGuid: GUID_OTHER, credential: 'x' } },
        },
      },
    });
    const before = raw(DST);
    const err = await refusal(['hostinger', '--from', SRC]);
    expect(err.exitCode).toBe(12);
    expect(err.details).toContain('tag ops:latest: guid-differs');
    expect(raw(DST)).toBe(before);
    expect(sync.calls).toEqual([]);
  });

  it('refuses a differing strategy without --strategy-from-source, and replaces it with the flag', async () => {
    await seed(DST, { backupStrategies: { nightly: { ...nightly, schedule: '0 4 * * *' } } });
    const before = raw(DST);
    const err = await refusal(['hostinger', '--from', SRC]);
    expect(err.details).toContain('strategy nightly: strategy-differs');
    expect(raw(DST)).toBe(before);

    await run(['hostinger', '--from', SRC, '--strategy-from-source']);
    expect((await load(DST)).backupStrategies?.nightly).toEqual(nightly);
    expect(status('nightly', 'strategy')).toBe('replaced');
  });

  it('refuses the same machine name at another address', async () => {
    await seed(DST, { machines: { hostinger: { ip: '198.51.100.7', user: 'deploy' } } });
    const err = await refusal(['hostinger', '--from', SRC]);
    expect(err.details).toContain('machine hostinger: machine-differs');
  });

  it('--dry-run reports the changes and writes nothing', async () => {
    const before = raw(DST);
    await run(['hostinger', '--from', SRC, '--dry-run']);
    expect(report().changes).toBe(8);
    expect(raw(DST)).toBe(before);
    expect(sync.calls).toEqual([]);
  });

  it('--dry-run exits 12 when the plan holds a refusal, and still writes nothing', async () => {
    await seed(DST, {
      repositories: {
        ops: {
          ...sourceResources().repositories!.ops,
          tags: { latest: { repositoryGuid: GUID_OTHER } },
        },
      },
    });
    const before = raw(DST);
    const err = await refusal(['hostinger', '--from', SRC, '--dry-run']);
    expect(err.exitCode).toBe(12);
    expect(err.details).toContain('tag ops:latest: guid-differs');
    expect(report().refusals).toBe(1);
    expect(raw(DST)).toBe(before);
    expect(sync.calls).toEqual([]);
  });

  it('copies a family placed through a local datastore anchored on the machine, with the datastore', async () => {
    const src = sourceResources();
    await seed(SRC, {
      ...src,
      datastores: { pool: { backend: { kind: 'local', machine: 'hostinger', path: '/mnt/pool' } } },
      repositories: {
        ...src.repositories,
        viaPool: {
          placement: { datastore: 'pool' },
          grand: 'latest',
          tags: { latest: { repositoryGuid: GUID_OTHER, credential: 'cred-pool' } },
        },
      },
    });
    await run(['hostinger', '--from', SRC]);
    const dst = await load(DST);
    expect(dst.repositories?.viaPool?.placement).toEqual({ datastore: 'pool' });
    expect(dst.datastores?.pool).toEqual({
      backend: { kind: 'local', machine: 'hostinger', path: '/mnt/pool' },
    });
    expect(status('pool', 'datastore')).toBe('added');
    expect(status('viaPool:latest')).toBe('added');
  });

  it('never prints a credential, key or GUID value, in JSON or table output, on success or refusal', async () => {
    await run(['hostinger', '--from', SRC], 'json');
    await run(['hostinger', '--from', SRC], 'table');
    await seed(DST, {
      repositories: {
        ops: {
          ...sourceResources().repositories!.ops,
          tags: { latest: { repositoryGuid: GUID_OTHER } },
        },
      },
    });
    const err = await refusal(['hostinger', '--from', SRC]);
    const dryErr = await refusal(['hostinger', '--from', SRC, '--dry-run'], 'table');
    expect(dryErr.exitCode).toBe(12);

    const emitted = JSON.stringify([
      out.print.mock.calls,
      out.info.mock.calls,
      out.success.mock.calls,
      out.warn.mock.calls,
      err.message,
      err.details,
      dryErr.message,
      dryErr.details,
    ]);
    expect(emitted).toContain('mail:pre-dms17');
    for (const s of SECRET_STRINGS) expect(emitted).not.toContain(s);
  });

  it('writes through updateSyncedConfig and nowhere else', async () => {
    sync.passThrough = false;
    const before = raw(DST);
    await run(['hostinger', '--from', SRC]);
    expect(sync.calls).toEqual([DST]);
    // With the synced writer stubbed out, the file is untouched: no direct write path exists.
    expect(raw(DST)).toBe(before);
  });

  it('refuses the active config as the source and a machine the source lacks', async () => {
    await expect(run(['hostinger', '--from', DST])).rejects.toThrow(ValidationError);
    await expect(run(['hostinger', '--from', DST])).rejects.toThrow(/is the active config/);
    await expect(run(['nosuch', '--from', SRC])).rejects.toThrow(/"nosuch" is not in the source/);
    await expect(run(['hostinger', '--from', 'absentcfg'])).rejects.toThrow(/does not exist/);
    expect(sync.calls).toEqual([]);
  });
});

describe('config import-machine grand pointer', () => {
  const COMMIT = GUID_OTHER;
  const commit = { repositoryGuid: COMMIT, credential: 'cred-commit', immutable: true };
  const checkout = { repositoryGuid: GUID_ELSEWHERE, credential: 'cred-co', grandGuid: COMMIT };
  const onHostinger = (grand: string, tags: Record<string, unknown>) => ({
    machines: { hostinger: { ip: '192.0.2.10', user: 'deploy' } },
    repositories: { [COMMIT]: { placement: { machine: 'hostinger' }, grand, tags } },
  });

  // A commit's GUID means the commit whatever its stored pointer says, so a pointer left on a
  // checkout by an older config is no difference between the two sides.
  it('merges a commit family whose stored pointer still names a checkout', async () => {
    await seed(SRC, onHostinger('latest', { latest: commit }) as unknown as Res);
    await seed(DST, onHostinger('c1', { latest: commit, c1: checkout }) as unknown as Res);
    await run(['hostinger', '--from', SRC]);
    expect(status(COMMIT, 'repository')).toBe('equal');
    expect(status(`${COMMIT}:latest`, 'tag')).toBe('equal');
    expect(report().refusals).toBe(0);
  });

  it('still refuses an ordinary repository whose grand differs', async () => {
    const tags = { latest: commit, c1: checkout };
    const ordinary = (grand: string) =>
      onHostinger(grand, { ...tags, latest: { ...commit, immutable: false } }) as unknown as Res;
    await seed(SRC, ordinary('latest'));
    await seed(DST, ordinary('c1'));
    await refusal(['hostinger', '--from', SRC]);
    expect(report().rows.find((r) => r.name === COMMIT)?.reason).toBe('grand-differs');
  });
});

describe('config import-machine and what counts as a fork, for an agent', () => {
  const latest = { repositoryGuid: GUID_OPS, credential: CRED_OPS };
  const marked = { ...latest, grandGuid: GUID_OTHER };
  const family = (record: object) => ({
    placement: { machine: 'hostinger' },
    grand: 'latest',
    tags: { latest: record },
  });
  const machines = { hostinger: { ip: '192.0.2.10', user: 'deploy' } };
  const configWith = (repositories: object) => ({ machines, repositories }) as unknown as Res;

  it('a strategy from the source that covers more with its rule: an agent is asked', async () => {
    const nightly = { schedule: '0 3 * * *', destinations: [], retention: { keepLast: 1 } };
    const withStrategy = (include: string[] | undefined) =>
      ({
        machines: { hostinger: { ...machines.hostinger, backupStrategies: ['nightly'] } },
        repositories: { ops: family(latest), other: family({ repositoryGuid: GUID_OTHER }) },
        backupStrategies: { nightly: { ...nightly, ...(include && { include }) } },
      }) as unknown as Res;
    await seed(DST, withStrategy(['ops']));
    await seed(SRC, withStrategy(undefined));
    const args = ['hostinger', '--from', SRC, '--strategy-from-source'];
    who.agent = true;
    judge.mockRejectedValueOnce(new Error('refused'));
    await expect(run(args)).rejects.toThrow('refused');
    expect(judge.mock.calls).toEqual([[GUID_OTHER]]);
    expect((await load(DST)).backupStrategies?.nightly.include).toEqual(['ops']);
    await run(args);
    expect((await load(DST)).backupStrategies?.nightly.include).toBeUndefined();
    // A repository that comes with the import has had no backup here: it is one of the machine, as a new one is.
    judge.mockClear();
    const { repositories, ...rest } = withStrategy(undefined);
    const fresh = family({ repositoryGuid: 'aaaaaaaa-0000-4000-8000-000000000009' });
    await seed(SRC, { ...rest, repositories: { ...repositories, fresh } } as unknown as Res);
    await run(args);
    expect((await load(DST)).repositories?.fresh).toBeDefined();
    expect(judge).not.toHaveBeenCalled();
  });

  it('a record that is there is never changed, for nobody', async () => {
    await seed(DST, configWith({ ops: family(latest) }));
    await seed(SRC, configWith({ ops: family(marked) }));
    for (const agent of [true, false]) {
      who.agent = agent;
      const before = raw(DST);
      expect((await refusal(['hostinger', '--from', SRC])).message).toBeTruthy();
      expect(status('ops:latest', 'tag')).toBe('refused');
      expect(raw(DST)).toBe(before);
    }
  });

  it.each([
    ['a second name for a repository that is there', { ops: family(latest) }],
    ['a repository that this config does not know', {}],
  ])('%s does not come in as a fork', async (_what, there) => {
    await seed(DST, configWith(there));
    await seed(SRC, configWith({ other: family(marked) }));
    who.agent = true;
    const before = raw(DST);
    await expect(run(['hostinger', '--from', SRC])).rejects.toThrow('rdc repo fork');
    expect(raw(DST)).toBe(before);
    who.agent = false;
    await run(['hostinger', '--from', SRC]);
    expect(status('other', 'repository')).toBe('added');
  });

  it('an original comes in as before', async () => {
    await seed(SRC, configWith({ ops: family(latest) }));
    who.agent = true;
    await run(['hostinger', '--from', SRC]);
    expect(status('ops', 'repository')).toBe('added');
  });
});
