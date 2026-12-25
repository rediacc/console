/**
 * The last strategy of a machine is disabled, unbound or removed: `backup schedule` takes its timers off the machine
 * (proof on the VMs, 2026-12-25: it ended with an error, and the backups went on). What it finds there may also belong to
 * another config, and those timers stay.
 */

import {
  WK_ACCOUNT_DEFAULT_ORIGIN,
  WK_BENCH_ORIGIN,
} from '@rediacc/shared/config/well-known.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const w = vi.hoisted(() => ({
  bound: [] as string[] | undefined,
  strategies: {} as Record<string, { enabled?: boolean }>,
  /** Unit names on the machine, and the account server they record. */
  units: [] as string[],
  origin: undefined as string | undefined,
  running: '',
  said: [] as string[],
  jobs: [] as { remove: { name: string; timer: boolean }[]; files: unknown[]; enable: string[] }[],
  steps: [] as unknown[],
  provisioned: 0,
}));

const DIR = '/etc/systemd/system';
/** What the machine answers to the reads of a reconcile. */
function machine(cmd: string): string {
  if (cmd.includes('grep -ho')) return w.origin ? `--expect-account-server ${w.origin}\n` : '';
  if (cmd.includes('find /etc/systemd')) {
    return w.units
      .flatMap((u) => [`${DIR}/rediacc-backup-${u}.service`, `${DIR}/rediacc-backup-${u}.timer`])
      .join('\n');
  }
  if (cmd.includes('systemctl show') && w.running) {
    return `Id=rediacc-backup-${w.running}.service\nLoadState=loaded\nActiveState=active\nSubState=running\n`;
  }
  return '';
}
vi.mock('../../machine/machine-connection.js', () => ({
  machineConnections: {
    acquireFor: () =>
      Promise.resolve({
        release: () => undefined,
        sftp: {
          execStreaming: (cmd: string, opts?: { onStdout?: (data: Buffer) => void }) => {
            opts?.onStdout?.(Buffer.from(machine(cmd)));
            return Promise.resolve(0);
          },
        },
      }),
  },
}));
vi.mock('../../renet/renet-execution.js', () => ({
  acquireRemoteRenet: () => {
    w.provisioned++;
    return Promise.resolve({ remotePath: '/usr/bin/renet', uploaded: false });
  },
  readSSHKey: () => Promise.resolve('KEY'),
}));
vi.mock('../../jobs/command-job.js', () => ({
  runCommandJob: (_verb: string, job: { commandKind: { payload: string } }, steps: unknown[]) => {
    w.jobs.push(JSON.parse(job.commandKind.payload));
    w.steps = steps;
    return Promise.resolve({ kind: 'finished', result: { success: true, exitCode: 0 } });
  },
  pendingExitCode: () => undefined,
}));
vi.mock('../../account/license.js', () => ({
  // The repositories may be gone from the machine by now.
  refreshRepoLicensesBatch: () => Promise.resolve({ scanned: 2, valid: 0, failed: 2 }),
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getBackupStrategy: (name: string) => Promise.resolve(w.strategies[name]),
    listBackupStrategies: () => Promise.resolve(w.strategies),
    getCurrent: () => Promise.resolve({ resources: { machines: { m1: {} } } }),
    getLocalConfig: () =>
      Promise.resolve({
        ...{ sshPrivateKey: 'KEY', ssh: { privateKeyPath: 'k' } },
        machines: { m1: { ip: '10.0.0.1', user: 'u', backupStrategies: w.bound } },
      }),
  },
}));
vi.mock('../../core/output.js', () => {
  const say = (line: string) => void w.said.push(line);
  return { outputService: { info: say, warn: say, success: say } };
});
vi.mock('../backup-store-universe.js', async (original) => ({
  ...(await original<object>()),
  expectedAccountServerOrigin: () => WK_BENCH_ORIGIN,
}));

const { pushBackupSchedule, reconcileSchedulesAfterRepoChange } = await import(
  '../backup-schedule.js'
);
const NIGHTLY = { schedule: '0 3 * * *', destinations: [] };
const removed = () => w.jobs.flatMap((job) => job.remove.map(({ name }) => name));

beforeEach(() => {
  Object.assign(w, {
    ...{
      bound: [],
      strategies: { nightly: NIGHTLY },
      said: [],
      jobs: [],
      steps: [],
      provisioned: 0,
    },
    ...{
      units: ['nightly', 'nightly.verify', 'nightly.ds.usb'],
      origin: WK_BENCH_ORIGIN,
      running: '',
    },
  });
});

describe('nothing is bound to the machine any more', () => {
  it.each([
    ['unbound', [], { nightly: NIGHTLY }],
    ['never had a list', undefined, { nightly: NIGHTLY }],
    ['disabled', ['nightly'], { nightly: { ...NIGHTLY, enabled: false } }],
    ['removed from the config', [], {}],
  ])(
    '%s: every timer goes, and it is said that no backup runs there',
    async (_name, bound, strategies) => {
      Object.assign(w, { bound, strategies });
      await expect(pushBackupSchedule('m1', { steps: [{ name: 'x' }] as never })).resolves.toBe(
        'removed'
      );
      expect(new Set(removed())).toEqual(new Set(w.units));
      expect(w.jobs[0].remove.every(({ timer }) => timer)).toBe(true);
      expect([w.jobs[0].files, w.jobs[0].enable]).toEqual([[], []]);
      expect(w.said.join('\n')).toContain('no backup runs on "m1" by itself any more');
      // Neither needs a licence, nor what a deployed schedule needs after it.
      expect([w.provisioned, w.steps]).toEqual([0, []]);
    }
  );

  it('--dry-run says what goes, and nothing goes', async () => {
    await expect(pushBackupSchedule('m1', { dryRun: true })).resolves.toBe('dry-run');
    expect(w.said.filter((line) => line.startsWith('removed '))).toHaveLength(3);
    expect(w.jobs).toEqual([]);
  });

  it('a backup that runs is not cut off without --force', async () => {
    w.running = 'nightly';
    await expect(pushBackupSchedule('m1')).rejects.toThrow('currently running');
    expect(w.jobs).toEqual([]);
    await pushBackupSchedule('m1', { force: true });
    expect(removed()).toHaveLength(3);
  });

  it('there are no timers: it says how to bind one, as before', async () => {
    w.units = [];
    await expect(pushBackupSchedule('m1')).rejects.toThrow('No backup strategies bound');
    w.bound = ['nightly'];
    w.strategies = { nightly: { ...NIGHTLY, enabled: false } };
    await expect(pushBackupSchedule('m1')).rejects.toThrow('are disabled');
    expect(w.jobs).toEqual([]);
  });
});

describe('the timers may be those of another config', () => {
  it('of another account server: refused, and they stay', async () => {
    w.origin = WK_ACCOUNT_DEFAULT_ORIGIN;
    await expect(pushBackupSchedule('m1')).rejects.toThrow('--adopt-origin');
    expect(w.jobs).toEqual([]);
  });

  it('they name no account server: only those of a strategy that this config has go', async () => {
    w.origin = undefined;
    await expect(pushBackupSchedule('m1')).resolves.toBe('removed');
    expect(removed()).toHaveLength(3);
    w.jobs = [];
    w.units = ['nightly', 'nightly-of-somebody'];
    const error = await pushBackupSchedule('m1').catch((e: Error) => e.message);
    expect(error).toContain('nightly-of-somebody');
    expect(error).toContain('still run');
    expect(w.jobs).toEqual([]);
    const [, again] = /(rdc backup schedule -m m1 --adopt-origin)/.exec(String(error)) ?? [];
    expect(again).toBeDefined();
    await expect(pushBackupSchedule('m1', { adoptOrigin: true })).resolves.toBe('removed');
    expect(new Set(removed())).toEqual(new Set(w.units));
  });
});

describe('a repository is deleted on a machine whose strategy is still bound', () => {
  beforeEach(() => void Object.assign(w, { bound: ['nightly'], origin: undefined }));

  it('there is no timer on it: nothing to render, and nothing is said', async () => {
    w.units = [];
    await expect(reconcileSchedulesAfterRepoChange('m1')).resolves.toBe(false);
    expect([w.said, w.jobs, w.provisioned]).toEqual([[], [], 0]);
  });

  it('control: there are timers that do not say whose they are', async () => {
    await expect(reconcileSchedulesAfterRepoChange('m1')).resolves.toBe(false);
    expect(w.said.join()).toContain('record no account server');
    expect(w.jobs).toEqual([]);
  });
});
