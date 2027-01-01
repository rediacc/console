/**
 * `machine health` names the backup units that `rdc backup schedule` would change. The machine here holds what this rdc writes,
 * and each test takes one thing away from it.
 */

import { createHash } from 'node:crypto';
import { WK_ETC_DIR } from '@rediacc/shared/config/well-known.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const SERVER = 'https://account.example.com';
const GUID = '11111111-1111-4111-8111-111111111111';

const m = vi.hoisted(() => ({
  config: {} as Record<string, unknown>,
  strategies: {} as Record<string, object>,
  server: undefined as string | undefined,
  files: new Map<string, string>(),
  commands: [] as string[],
  sliced: false,
  released: 0,
  /** A part of the command that the machine ends with an error. */
  fails: undefined as string | undefined,
  /** What the machine lists, or undefined when it cannot be read. */
  listed: undefined as string[] | undefined,
}));

vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve(m.config),
    getLocalConfig: () =>
      Promise.resolve({
        sshPrivateKey: 'key',
        ssh: { privateKeyPath: '' },
        machines: { m1: { ip: '10.0.0.1', user: 'u', backupStrategies: ['nightly'] } },
      }),
    getBackupStrategy: (name: string) => Promise.resolve(m.strategies[name]),
  },
}));
vi.mock('../../repo/orphan-repos.js', () => ({
  holdsNothing: () =>
    m.listed ? Promise.resolve(m.listed.length === 0) : Promise.reject(new Error('no answer')),
}));
vi.mock('../backup-schedule-slice.js', () => ({
  scheduleSliceOf: () => Promise.resolve(m.sliced ? {} : undefined),
}));
vi.mock('../backup-store-universe.js', async (original) => ({
  ...(await original<typeof import('../backup-store-universe.js')>()),
  expectedAccountServerOrigin: () => m.server,
}));

/** The few commands that the check sends, answered from `files`. */
function answer(command: string): string {
  m.commands.push(command);
  const paths = [...m.files.keys()];
  if (command.includes('find /etc/systemd')) return paths.join('\n');
  if (command.includes('grep -ho')) {
    const text = [...m.files.values()].join('\n');
    return (text.match(/--expect-account-server \S+/g) ?? []).join('\n');
  }
  if (command === 'sudo true') return '';
  if (command === 'nproc') return '4\n';
  if (command.includes('--help')) return '--store string --expect-account-server string';
  if (command.startsWith('sudo tail')) {
    const units = paths.filter((path) => !path.endsWith('.env'));
    return units.map((path) => `==> ${path} <==\n${m.files.get(path)}`).join('\n');
  }
  const env = paths.find((path) => path.endsWith('.env') && command.includes(path)) ?? '';
  const lines = (m.files.get(env) ?? '').split('\n').filter((l) => l !== '' && l[0] !== '#');
  const text = lines.sort().map((line) => `${line}\n`);
  return `${createHash('sha256').update(text.join('')).digest('hex')}  -\n`;
}

const sftp = {
  execStreaming: (command: string, { onStdout }: { onStdout: (data: Buffer) => void }) => {
    if (m.fails !== undefined && command.includes(m.fails)) return Promise.resolve(1);
    onStdout(Buffer.from(answer(command)));
    return Promise.resolve(0);
  },
};
vi.mock('../../machine/machine-connection.js', () => ({
  machineConnections: {
    acquireFor: () => Promise.resolve({ sftp, release: () => void m.released++ }),
  },
}));

const { meaningOfUnit, outdatedScheduleUnits } = await import('../backup-schedule-drift.js');
const { computeDesiredUnits } = await import('../backup-schedule-reconcile.js');
const { machineUnitSpecs } = await import('../backup-schedule-targets.js');
const { REMOTE_RENET_PATH } = await import('../../renet/renet-provisioner.js');

const strategy = (more: object = {}) => ({
  schedule: '0 2 * * *',
  mode: 'cold',
  destinations: [{ name: 'hosted', kind: 'hosted-service', enabled: true }],
  ...more,
});
const UNIT = '/etc/systemd/system/rediacc-backup-nightly.service';

/** What `rdc backup schedule` leaves on the machine with this strategy. */
function deploy(as: object): void {
  const specs = machineUnitSpecs(
    [{ name: 'nightly', config: as }] as never,
    m.config as never,
    'm1'
  );
  const units = computeDesiredUnits(specs, REMOTE_RENET_PATH, 4, m.server, true);
  m.files.clear();
  for (const { strategyName, serviceContent, timerContent, envFileContent } of units.values()) {
    const at = `/etc/systemd/system/rediacc-backup-${strategyName}`;
    m.files.set(`${at}.service`, serviceContent);
    if (timerContent) m.files.set(`${at}.timer`, timerContent);
    if (envFileContent) m.files.set(`${WK_ETC_DIR}/backup-${strategyName}.env`, envFileContent);
  }
}
const change = (from: string | RegExp, to: string, path = UNIT): void => {
  const text = m.files.get(path) ?? '';
  expect(text).toMatch(from);
  m.files.set(path, text.replace(from, to));
};

beforeEach(() => {
  Object.assign(m, { server: SERVER, sliced: false, commands: [], released: 0, fails: undefined });
  m.listed = undefined;
  m.config = {
    resources: {
      machines: { m1: { ip: '10.0.0.1', user: 'u' } },
      repositories: {
        shop: {
          grand: 'latest',
          placement: { machine: 'm1' },
          tags: { latest: { repositoryGuid: GUID, networkId: 2816 } },
        },
      },
    },
  };
  m.strategies = { nightly: strategy() };
  deploy(m.strategies.nightly);
});

describe('nothing to say', () => {
  it('for units that are what this config would write', async () => {
    expect(await outdatedScheduleUnits('m1')).toEqual([]);
    expect(m.files.has(UNIT)).toBe(true);
    expect(m.released).toBe(1);
  });

  it('for a comment, an empty line, a description or another order', async () => {
    change('[Service]\n', '\n# by hand\n[Service]\n; note\n');
    change(/Description=.*/, 'Description=my backups');
    change(/(TimeoutStartSec=.*)\n(KillMode=.*)/, '$2\n$1');
    expect(await outdatedScheduleUnits('m1')).toEqual([]);
  });

  it('for the units of another config, or of nobody that can be named', async () => {
    change(/TimeoutStopSec=.*/, 'TimeoutStopSec=1');
    m.server = 'https://us.rediacc.com';
    expect(await outdatedScheduleUnits('m1')).toEqual([]);
    m.server = SERVER;
    for (const [path, text] of m.files) {
      m.files.set(path, text.replaceAll(/ --expect-account-server \S+/g, ''));
    }
    expect(await outdatedScheduleUnits('m1')).toEqual([]);
  });

  it('for a machine without units, and for a run that holds a part of the config', async () => {
    change(/TimeoutStopSec=.*/, 'TimeoutStopSec=1');
    m.sliced = true;
    expect(await outdatedScheduleUnits('m1')).toEqual([]);
    expect(m.commands).toEqual([]);
    m.sliced = false;
    m.files.clear();
    expect(await outdatedScheduleUnits('m1')).toEqual([]);
  });
});

describe('named', () => {
  it('a unit of an older rdc, with another bound for the stop', async () => {
    change(/TimeoutStopSec=.*/, 'TimeoutStopSec=930');
    expect(await outdatedScheduleUnits('m1')).toEqual(['nightly']);
  });

  it('a schedule that has changed in the config since', async () => {
    m.strategies = { nightly: strategy({ schedule: '0 4 * * *' }) };
    expect(await outdatedScheduleUnits('m1')).toContain('nightly');
  });

  it('a unit that is missing, and one that the config wants no more', async () => {
    const verify = [...m.files.keys()].filter((path) => path.includes('nightly.verify.'));
    expect(verify.length).toBeGreaterThan(0);
    for (const path of verify) m.files.delete(path);
    expect(await outdatedScheduleUnits('m1')).toContain('nightly.verify');
    deploy(m.strategies.nightly);
    m.files.set(UNIT.replace('nightly', 'weekly'), m.files.get(UNIT) ?? '');
    expect(await outdatedScheduleUnits('m1')).toEqual(['weekly']);
  });
});

it.each(['sudo true', '--help', 'nproc', 'sudo tail'])(
  'is no answer when the machine fails at %s, neither "fine" nor "differs"',
  async (command) => {
    m.fails = command;
    await expect(outdatedScheduleUnits('m1')).rejects.toThrow();
    expect(m.released).toBe(1);
  }
);

it('the order of the commands of a unit counts, the order of their options does not', () => {
  const unit = (...lines: string[]) => meaningOfUnit(['[Service]', ...lines].join('\n'));
  expect(unit('ExecStart=a --x 1 --y 2')).toBe(unit('ExecStart=a --y 2 --x 1'));
  expect(unit('ExecStart=a', 'ExecStart=b')).not.toBe(unit('ExecStart=b', 'ExecStart=a'));
  expect(meaningOfUnit('[Unit]\nA=1')).not.toBe(unit('A=1'));
});

it('no credential leaves the machine: of an env file only a hash is read', async () => {
  m.files.set(`${WK_ETC_DIR}/backup-nightly.env`, 'TOKEN="t"\n');
  expect(await outdatedScheduleUnits('m1')).toEqual(['nightly']);
  const about = m.commands.filter((command) => command.includes('backup-nightly.env'));
  expect(about).toEqual([expect.stringMatching(/\| sha256sum$/)]);
});

describe('a unit of an older rdc', () => {
  it('is named until it is written again, also one with a shell for several destinations', async () => {
    const second = { name: 'second', kind: 'hosted-service', target: 'offsite', enabled: true };
    const two = strategy({ destinations: [...strategy().destinations, second] });
    for (const now of [strategy(), two]) {
      m.strategies = { nightly: now };
      deploy(now);
      expect(await outdatedScheduleUnits('m1')).toEqual([]);
      change('KillMode=mixed\n', '');
      expect(await outdatedScheduleUnits('m1')).toEqual(['nightly']);
    }
  });

  it.each([
    ['cold', 'SuccessExitStatus=22\n', ''],
    ['cold', 'TimeoutStopSec=1890', 'TimeoutStopSec=1860'],
    ['hot', 'KillMode=mixed\n', ''],
    ['hot', 'SuccessExitStatus=22\n', ''],
  ])('a %s one is named without %j', async (mode, now, before) => {
    m.strategies = { nightly: strategy({ mode }) };
    deploy(m.strategies.nightly);
    expect(await outdatedScheduleUnits('m1')).toEqual([]);
    change(now, before);
    expect(await outdatedScheduleUnits('m1')).toEqual(['nightly']);
  });
});

describe('the unit for a datastore that has no repository', () => {
  beforeEach(() => {
    const { shop } = (m.config as { resources: { repositories: Record<string, object> } }).resources
      .repositories;
    Object.assign(shop, { placement: { machine: 'm2' } });
    deploy(m.strategies.nightly);
    change('Nice=', 'Nice=1');
  });

  it('may be there or not, and is not called outdated', async () => {
    m.listed = [];
    expect(await outdatedScheduleUnits('m1')).toEqual([]);
  });

  it.each([[[GUID]], [undefined]])('control: with the list %j it is', async (listed) => {
    m.listed = listed;
    expect(await outdatedScheduleUnits('m1')).toEqual(['nightly']);
  });
});
