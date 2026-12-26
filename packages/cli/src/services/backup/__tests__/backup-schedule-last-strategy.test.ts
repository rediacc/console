/**
 * The last strategy of a machine is disabled, unbound or removed: `backup schedule` takes its timers off the machine
 * (proof on the VMs, 2026-12-25: it ended with an error, and the backups went on). What it finds there may also belong to
 * another config, and those timers stay.
 */

import {
  WK_ACCOUNT_DEFAULT_ORIGIN,
  WK_BENCH_ORIGIN,
} from '@rediacc/shared/config/well-known.generated';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const w = vi.hoisted(() => ({
  bound: [] as string[] | undefined,
  strategies: {} as Record<string, { enabled?: boolean }>,
  /** Unit names on the machine, and the account server they record. */
  units: [] as string[],
  origin: undefined as string | undefined,
  running: '',
  ip: '10.0.0.1',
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
/** Who runs it, and what a person answers. */
const who = vi.hoisted(() => ({
  agent: false,
  served: false,
  answer: true,
  asked: [] as string[],
}));
vi.mock('../../../utils/agent-guard.js', async (original) => ({
  ...(await original<object>()),
  isAgentEnvironment: () => who.agent,
}));
vi.mock('../../core/request-context.js', async (original) => ({
  ...(await original<object>()),
  currentRequestContext: () => (who.served ? {} : undefined),
}));
vi.mock('../../../utils/prompt.js', async (original) => ({
  ...(await original<object>()),
  askConfirm: (question: string) => {
    who.asked.push(question);
    return Promise.resolve(who.answer);
  },
}));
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
    getCurrent: () => Promise.resolve({ resources: { machines: { m1: { ip: w.ip } } } }),
    getLocalConfig: () =>
      Promise.resolve({
        ...{ sshPrivateKey: 'KEY', ssh: { privateKeyPath: 'k' } },
        machines: { m1: { ip: w.ip, user: 'u', backupStrategies: w.bound } },
      }),
  },
}));
vi.mock('../../core/output.js', () => {
  const say = (line: string) => void w.said.push(line);
  return { outputService: { info: say, warn: say, success: say, isQuiet: () => false } };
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

const terminal = { in: process.stdin.isTTY, out: process.stdout.isTTY };
const atTerminal = (is: boolean) => void (process.stdin.isTTY = process.stdout.isTTY = is);
afterEach(() => void ([process.stdin.isTTY, process.stdout.isTTY] = [terminal.in, terminal.out]));

beforeEach(() => {
  Object.assign(who, { agent: false, served: false, answer: true, asked: [] });
  atTerminal(true);
  w.ip = '10.0.0.1';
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

  // Every config of one account names the same server, so that says nothing about whose they are.
  it.each([WK_BENCH_ORIGIN, undefined])(
    'of another config of the same account, or that name none (%s): only with --adopt-origin',
    async (origin) => {
      w.origin = origin;
      w.units = ['nightly', 'nightly-of-somebody'];
      const error = await pushBackupSchedule('m1').catch((e: Error) => e.message);
      expect(error).toMatch(/still run: nightly-of-somebody\./);
      expect([w.jobs, who.asked]).toEqual([[], []]);
      expect(error).toContain('rdc backup schedule -m m1 --adopt-origin');
      await expect(pushBackupSchedule('m1', { adoptOrigin: true })).resolves.toBe('removed');
      expect(new Set(removed())).toEqual(new Set(w.units));
    }
  );

  it('of the same name: nobody can tell, so a person is asked, with every timer that goes', async () => {
    for (const answer of [false, true]) {
      Object.assign(who, { answer, asked: [] });
      const pushed = pushBackupSchedule('m1');
      if (answer) await expect(pushed).resolves.toBe('removed');
      else await expect(pushed).rejects.toThrow('Nothing was changed');
      expect(who.asked).toEqual([
        expect.stringMatching(/"m1".*nightly, .*another config.*same name/s),
      ]);
      for (const unit of w.units) expect(who.asked[0]).toContain(unit);
    }
    expect(w.jobs).toHaveLength(1);
  });
});

describe('who may stop every backup of a machine', () => {
  const COMMAND = 'rdc backup schedule -m m1';

  it.each([{}, { adoptOrigin: true, force: true }])(
    'an agent may not, whatever it adds (%j)',
    async (options) => {
      who.agent = true;
      const error = await pushBackupSchedule('m1', options).catch((e: Error) => e.message);
      expect(error).toMatch(/for a person/);
      expect(error).toContain(options.adoptOrigin ? `${COMMAND} --adopt-origin --force` : COMMAND);
      expect(w.jobs).toEqual([]);
    }
  );

  it('a request that is served may not: nobody there has read what stops', async () => {
    who.served = true;
    for (const options of [{}, { adoptOrigin: true }]) {
      await expect(pushBackupSchedule('m1', options)).rejects.toThrow(/at a terminal/);
    }
    expect(w.jobs).toEqual([]);
  });

  it('a script says it with --adopt-origin', async () => {
    atTerminal(false);
    await expect(pushBackupSchedule('m1')).rejects.toThrow('--adopt-origin');
    expect(w.jobs).toEqual([]);
    await expect(pushBackupSchedule('m1', { adoptOrigin: true })).resolves.toBe('removed');
  });

  it('on a development VM nobody is asked, and those of another config still stay', async () => {
    w.ip = '192.168.111.11';
    who.agent = true;
    await expect(pushBackupSchedule('m1')).resolves.toBe('removed');
    w.units = ['somebody'];
    await expect(pushBackupSchedule('m1')).rejects.toThrow('--adopt-origin');
    expect(w.jobs).toHaveLength(1);
  });

  it('everybody may look with --dry-run', async () => {
    who.agent = true;
    await expect(pushBackupSchedule('m1', { dryRun: true })).resolves.toBe('dry-run');
    expect([w.jobs, who.asked]).toEqual([[], []]);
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

  it('its strategies are all disabled: a repository that comes or goes stops nothing', async () => {
    w.origin = WK_BENCH_ORIGIN;
    w.strategies = { nightly: { ...NIGHTLY, enabled: false } };
    await expect(reconcileSchedulesAfterRepoChange('m1')).resolves.toBe(false);
    expect([w.said, w.jobs, who.asked]).toEqual([[], [], []]);
  });
});
