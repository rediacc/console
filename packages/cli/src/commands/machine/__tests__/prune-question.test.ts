/** `machine prune` looks, names what goes and asks, before the base run and before any disk. */

import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const LIVE = '11111111-1111-4111-8111-111111111111';
const COPY = '22222222-2222-4222-8222-222222222222';
const APP = '33333333-3333-4333-8333-333333333333';
const LATE = '44444444-4444-4444-8444-444444444444';

const NO_LEFTOVERS =
  '{"prune_phase":"datastore"}\n{"stale_locks":null}\n{"prune_phase":"units"}\nNothing to prune. All networks have repositories, no orphaned IPs or units found.';
const LEFTOVERS =
  '{"prune_phase":"datastore"}\n{"stale_locks":["a","b"],"empty_mounts":["c"]}\n{"prune_phase":"units"}\n=== RENET PRUNE PREVIEW ===\n\nOrphaned Systemd Units (1 found):\n  UNIT old.service (network 7, type: docker)\n\n-----\nTotal: 1 unit(s) will be pruned\n\nRun without --dry-run to execute cleanup.';

const mocks = vi.hoisted(() => ({
  images: [] as Record<string, unknown>[],
  archived: [] as object[],
  expired: [] as unknown[],
  others: {} as Record<string, unknown>,
  /** What happened, in order: looks, the question, the job and the deletes. */
  events: [] as string[],
  look: {} as Record<string, unknown>,
  statusFails: false,
  purged: 0,
  /** The answer of the person; undefined leaves the question to the real code. */
  answer: undefined as boolean | undefined,
  question: '',
  isAi: false,
  whileAsked: () => undefined as void,
}));

vi.mock('../../../utils/errors.js', async (original) => ({
  ...(await original<typeof import('../../../utils/errors.js')>()),
  getOutputFormat: () => 'table',
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../../utils/prompt.js', async (original) => {
  const real = await original<typeof import('../../../utils/prompt.js')>();
  return {
    ...real,
    askConfirm: (question: string) => {
      mocks.question = question;
      mocks.events.push('question');
      if (mocks.answer === undefined) return real.askConfirm(question);
      mocks.whileAsked();
      return Promise.resolve(mocks.answer);
    },
  };
});
vi.mock('../../../utils/ai-asking.js', () => ({
  isAiAsking: () => mocks.isAi,
  logForAi: () => ({}),
}));
vi.mock('../../_validate.js', () => ({ assertMachineExists: () => Promise.resolve() }));
vi.mock('../../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (call: { functionName: string; params: Record<string, unknown>; probe?: boolean }) => {
      if (call.functionName === 'machine_prune') {
        expect(call).toMatchObject({ params: { dry_run: true }, probe: true });
        mocks.events.push('look');
        return Promise.resolve(mocks.look);
      }
      if (call.functionName === 'repository_delete_keep') {
        const refusal = { code: 'is_a_copy', message: 'a copy', guid: 'g', appStopped: false };
        return Promise.resolve({ success: false, exitCode: 1, stderr: JSON.stringify(refusal) });
      }
      mocks.events.push(`delete ${String(call.params.repository)}`);
      return Promise.resolve({ success: true });
    },
  }),
}));
vi.mock('../../../services/account/license-retire.js', () => ({
  settleDeletedRepoLicense: () => Promise.resolve(),
}));
vi.mock('../../../services/machine/machine-status.js', () => ({
  fetchMachineStatus: () =>
    mocks.statusFails
      ? Promise.reject(new Error('the line broke'))
      : Promise.resolve({ system: {}, repositories: mocks.images }),
}));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve({}),
    getCurrentName: () => 'dev',
    applyDefaults: () => Promise.resolve({}),
    listRepositories: () =>
      Promise.resolve([
        { name: 'app', config: { repositoryGuid: '11111111-1111-4111-8111-111111111111' } },
      ]),
    listArchivedRepositories: () => Promise.resolve(mocks.archived),
    expiredArchives: () => Promise.resolve({ expired: mocks.expired, lastKeys: [] }),
    purgeArchivedRepositories: () => Promise.resolve(),
  },
}));
vi.mock('../../../services/repo/kept-disks.js', async (original) => ({
  ...(await original<typeof import('../../../services/repo/kept-disks.js')>()),
  purgeExpiredRecords: () => {
    mocks.purged += 1;
    return Promise.resolve({ expired: [], lastKeys: [] });
  },
}));
vi.mock('../../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    list: () => Promise.resolve(['dev', ...Object.keys(mocks.others)]),
    load: (name: string) =>
      name in mocks.others ? Promise.reject(new Error('bad')) : Promise.resolve({}),
  },
}));
vi.mock('../../../remote/vscode/index.js', () => ({
  listSSHConfigEntries: () => [],
  removePersistedKeys: () => undefined,
  removeSSHConfigEntry: () => undefined,
}));

import { createOutputState, runInRequestContext } from '../../../services/core/request-context.js';
import { installJobDeps } from '../../__tests__/job-deps.js';
import { registerPruneCommand } from '../prune.js';

const image = (name: string, more: Record<string, unknown> = {}) => ({
  name,
  is_fork: false,
  size_human: '3G',
  modified_human: '9 days ago',
  container_count: 0,
  lineage: 'original',
  ...more,
});
const looked = (stdout: string) => ({ success: true, exitCode: 0, durationMs: 1, stdout });

const tty = process.stdin.isTTY;
let restore: () => void;
let stderr = '';
let onJob: () => void = () => undefined;

beforeEach(() => {
  Object.assign(mocks, {
    images: [image(LIVE), image(COPY, { lineage: 'fork' }), image(APP)],
    ...{
      archived: [],
      expired: [],
      others: {},
      events: [],
      question: '',
      statusFails: false,
      isAi: false,
      purged: 0,
    },
    ...{ look: looked(NO_LEFTOVERS), answer: true, whileAsked: () => undefined },
  });
  stderr = '';
  onJob = () => undefined;
  process.exitCode = undefined;
  restore = installJobDeps(() => {
    mocks.events.push('job');
    onJob();
    return Promise.resolve({ ...looked(NO_LEFTOVERS), state: 'succeeded' as const });
  });
  vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  const keep = (...words: unknown[]) => {
    stderr += `${String(words[0])}\n`;
    return true;
  };
  vi.spyOn(process.stderr, 'write').mockImplementation(keep);
  vi.spyOn(console, 'error').mockImplementation(keep);
});
afterEach(() => {
  process.stdin.isTTY = tty;
  process.exitCode = undefined;
  restore();
  vi.restoreAllMocks();
});

async function prune(...flags: string[]): Promise<void> {
  const program = new Command().exitOverride();
  registerPruneCommand(program);
  await program.parseAsync(['node', 'rdc', 'prune', 'prod', ...flags]);
}
const deletes = () => mocks.events.filter((event) => event.startsWith('delete'));

describe('the question of machine prune', () => {
  it('comes after the look and before the base run, and a no changes nothing', async () => {
    mocks.answer = false;
    mocks.look = looked(LEFTOVERS);
    await prune('--orphaned-repos');
    expect(mocks.events).toEqual(['look', 'question']);
    expect(stderr).toContain('Cancelled');
  });

  it('is asked for the base run alone too, and names the kinds of leftovers and the units', async () => {
    mocks.look = looked(LEFTOVERS);
    await prune();
    expect(mocks.question).toContain('empty-mount 1, stale-lock 2');
    expect(mocks.question).toContain('  UNIT old.service (network 7, type: docker)');
    expect(mocks.question).not.toMatch(/dry-run|PREVIEW|Disks/);
    expect(mocks.events).toEqual(['look', 'question', 'job']);
  });

  it('names each disk with size, last write, state and how it ends', async () => {
    mocks.images.push(image(LATE, { lineage: undefined }));
    await prune('--orphaned-repos');
    const lines = mocks.question.split('\n');
    const about = (guid: string) => lines.find((line) => line.includes(guid.slice(0, 8)));
    expect(about(COPY)).toMatch(/3G, last written 9 days ago, it does not run\. .*at once/);
    expect(about(APP)).toMatch(/kept for at least seven days/);
    expect(about(LATE)).toMatch(/A copy is deleted at once, anything else/);
    expect(about(LIVE)).toBeUndefined();
    expect(deletes()).toHaveLength(3);
  });

  it('is left out when nothing would go', async () => {
    mocks.images = [image(LIVE)];
    await prune('--orphaned-repos', '--prune-unknown');
    expect(mocks.events).toEqual(['look', 'job']);
  });

  it.each([['-y'], ['--dry-run']])('is left out with %s, and so is the look', async (flag) => {
    mocks.look = looked(LEFTOVERS);
    await prune('--orphaned-repos', flag);
    expect(mocks.events.slice(0, 1)).toEqual(['job']);
    expect(mocks.events).not.toContain('question');
    expect(deletes()).toHaveLength(flag === '-y' ? 2 : 0);
  });

  it('without a terminal ends with code 2 and changes nothing', async () => {
    mocks.answer = undefined;
    process.stdin.isTTY = false;
    vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
    await expect(prune('--orphaned-repos')).rejects.toThrow('exit 2');
    expect(mocks.events).toEqual(['look', 'question']);
    expect(stderr).toContain(COPY.slice(0, 8));
    expect(stderr).toContain('--yes');
  });
});

describe('what the force options take in addition', () => {
  it('--force-delete-mounted: the disks in use, which are otherwise not in the question', async () => {
    mocks.images = [
      image(COPY, { mounted: true }),
      image(APP, { docker_running: true, containers_running: 1, container_count: 1 }),
    ];
    await prune('--orphaned-repos');
    expect(mocks.events).toEqual(['look', 'job']);
    await prune('--orphaned-repos', '--force-delete-mounted');
    expect(mocks.question).toContain('it is mounted now');
    expect(mocks.question).toContain('it runs now');
    expect(mocks.question).toMatch(/--force-delete-mounted, .*: 2 of them/);
  });

  it.each([[['--force']], [['--grace-days', '0']]])(
    '%j: the disks whose time in the archive is not over',
    async (flags) => {
      const placement = { machine: 'prod' };
      mocks.archived = [{ repositoryGuid: APP, placement, deletedAt: new Date().toISOString() }];
      await prune('--orphaned-repos');
      expect(mocks.question).not.toContain(APP.slice(0, 8));
      expect(mocks.question).not.toContain('not over yet');
      await prune('--orphaned-repos', ...flags);
      expect(mocks.question).toContain(APP.slice(0, 8));
      expect(mocks.question).toMatch(/not over yet: 1 of them/);
    }
  );
});

describe('a look that does not succeed', () => {
  it.each([
    ['refused', { success: false, exitCode: 1, error: 'no such function' }],
    ['unreadable', { success: true, exitCode: 0, stdout: 'hello' }],
  ])('at the leftovers (%s) is said and not guessed at', async (_how, look) => {
    mocks.images = [];
    mocks.look = look;
    mocks.answer = false;
    await prune();
    expect(mocks.question).toContain('could not say first which leftovers go');
    expect(mocks.events).toEqual(['look', 'question']);
  });

  it('at the disks is said too, beside what does go', async () => {
    mocks.look = looked(LEFTOVERS);
    mocks.statusFails = true;
    mocks.answer = false;
    await prune('--orphaned-repos');
    expect(mocks.question).toMatch(
      /In this run no disk .* goes, because .* could not say first which disks go: the line broke/
    );
    // An AI does not get the words of a machine.
    mocks.isAi = true;
    await prune('--orphaned-repos');
    expect(mocks.question).toContain('could not say first which disks go');
    expect(mocks.question).not.toContain('the line broke');
  });

  describe.each(['--orphaned-repos', '--prune-unknown'])('at the disks, with %s', (form) => {
    beforeEach(() => {
      Object.assign(mocks, { statusFails: true, expired: [{}] });
    });

    it('a yes covers no disk and no record, although the machine answers at the run', async () => {
      mocks.look = looked(LEFTOVERS);
      mocks.whileAsked = () => void (mocks.statusFails = false);
      await prune(form);
      expect(mocks.events).toEqual(['look', 'question', 'job']);
      expect(mocks.purged).toBe(0);
      const said = stderr.replace(/\s+/g, ' ');
      for (const guid of [COPY, APP]) {
        expect(said).toContain(`Skipping ${guid.slice(0, 8)}…: the machine could not say`);
      }
      expect(said).not.toContain('it was not there when');
    });

    it('is no question when no leftover goes, and is said all the same', async () => {
      onJob = () => void (mocks.statusFails = false);
      await prune(form);
      expect(mocks.events).toEqual(['look', 'job']);
      expect(stderr.replace(/\s+/g, ' ')).toContain('In this run no disk');
      expect(mocks.purged).toBe(0);
    });

    it('control: with -y they go as before', async () => {
      mocks.statusFails = false;
      await prune(form, '-y');
      expect(deletes()).toHaveLength(2);
      expect(mocks.purged).toBe(form === '--orphaned-repos' ? 1 : 0);
    });
  });

  it('at a config refuses before the base run', async () => {
    mocks.others = { broken: undefined };
    await expect(prune('--orphaned-repos')).rejects.toThrow(/broken \(bad\)/);
    expect(mocks.events).toEqual(['look']);
  });
});

describe('a yes', () => {
  it.each(['--orphaned-repos', '--prune-unknown'])(
    'covers the named disks and none that turned up since: %s',
    async (form) => {
      mocks.images = [image(APP)];
      mocks.whileAsked = () => void mocks.images.push(image(LATE));
      await prune(form);
      expect(deletes()).toEqual([`delete ${APP}`]);
      expect(stderr.replace(/\s+/g, ' ')).toContain(
        `Skipping ${LATE.slice(0, 8)}…: it was not there when the question was asked`
      );
    }
  );

  it('counts the archived entries that can go', async () => {
    mocks.images = [image(LIVE)];
    mocks.expired = [{}, {}];
    await prune('--orphaned-repos');
    expect(mocks.question).toContain('Up to 2 archived config entries');
    expect(mocks.purged).toBe(1);
  });
});

it('archived entries that were not named stay', async () => {
  mocks.whileAsked = () => void mocks.expired.push({});
  await prune('--orphaned-repos');
  expect(mocks.question).not.toContain('archived config entries');
  expect(deletes()).toHaveLength(2);
  expect(mocks.purged).toBe(0);
});

it('a service names the archived entries that it can drop', async () => {
  mocks.answer = undefined;
  mocks.expired = [{}];
  const context = { output: createOutputState(), stdout: [], stderr: [] as string[] };
  const run = runInRequestContext(context, () => prune('--orphaned-repos'));
  await expect(run).rejects.toThrow('--yes');
  expect(mocks.question).toContain('Up to 1 archived config entries');
});

it('a service names no disk, since it deletes none, and hands the question to the caller', async () => {
  mocks.answer = undefined;
  // One that this config has archived itself, and its time is over.
  const placement = { machine: 'prod' };
  mocks.archived = [{ repositoryGuid: COPY, placement, deletedAt: '2020-01-01T00:00:00.000Z' }];
  mocks.look = looked(LEFTOVERS);
  const context = { output: createOutputState(), stdout: [], stderr: [] as string[] };
  const run = runInRequestContext(context, () => prune('--orphaned-repos', '--prune-unknown'));
  await expect(run).rejects.toThrow('--yes');
  expect(context).toMatchObject({ confirmQuestion: expect.stringContaining('stale-lock 2') });
  expect(mocks.question).not.toContain('Disks');
  expect(mocks.events).toEqual(['look', 'question']);
});
