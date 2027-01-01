/**
 * A move whose job ends without a word, because its machine was reset, the job was killed or the line was cut. rdc is still there, so
 * it waits for the machine, asks how far the move is, and finishes it or says that the app stayed.
 *
 * The config is a real file under the real config service, and the machines are two that remember.
 */

import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-move-lost-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
  delete process.env.REDIACC_CONFIG;
});

import { type CliExitError, stateMismatch } from '../../utils/cli-exit-error.js';
import { type Call, END, machines as h, NEW, OLD, SHOP, type State, TEST } from './two-machines.js';

const said = vi.hoisted((): string[] => []);
const person = vi.hoisted(() => ({ says: true, isAgent: false }));
/** What the job says when it is followed again: undefined for an error of the line. */
const followed = vi.hoisted(() => ({ states: [] as (string | undefined)[], calls: 0 }));

/** What runs the steps behind a job: each of them is this observer's. */
const stepDeps = vi.hoisted(() => ({
  observer: { configName: 'rediacc' },
  warn: (line: string) => void said.push(line),
  claim: ({ steps }: { steps: string[] }) =>
    Promise.resolve(steps.map((name) => ({ name, result: 'claimed' as const }))),
  judge: () => Promise.resolve({}),
}));

vi.mock('../../services/jobs/remote-deps.js', async (orig) => ({
  ...(await orig<object>()),
  sshWaitDeps: () => ({
    steps: stepDeps,
    withConnection: (_machine: string, run: (conn: unknown) => Promise<unknown>) => run({}),
    // The log of the job from its first line: the mark of the new home, and the result.
    follow: (_conn: unknown, _job: string, _cursor: unknown, onEvent: (event: object) => void) => {
      onEvent({ type: 'step_done', step: 'cutover_complete', duration_ms: 1 });
      const phases = [{ name: 'bulk', transferredBytes: 1, transferMs: 1 }];
      const migrate_result = { phases, downtimeMs: 1 };
      onEvent({ type: 'output', msg: JSON.stringify({ migrate_result }) });
      return Promise.resolve(false);
    },
    readStatus: () => {
      followed.calls++;
      const state = followed.states.shift();
      if (state === undefined) return Promise.reject(new Error('connection lost'));
      const error = state === 'failed' ? 'job unit terminated without reporting a result' : null;
      return Promise.resolve({ job_id: 'j1-abcdef01', state, error, exit_code: error ? 1 : 0 });
    },
  }),
}));
vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

// Only the last step, the way to a machine, is a stand-in: what a job expects is put on it by the real code.
vi.mock('../../services/executor/daemon/client.js', async (orig) => {
  const { execute } = await import('./two-machines.js');
  const watched = async (call: Call) => {
    // As the daemon passes it on: a job that has started says so.
    const result = (await execute(call)) as { jobId?: string };
    if (result.jobId) (call as { onJobStarted?: () => void }).onJobStarted?.();
    // Whatever happened: never does an app have its name on both machines.
    for (const guid of [SHOP, TEST]) {
      expect([OLD, NEW].map((on) => h.disks.get(`${on}/${guid}`))).not.toEqual(['lives', 'lives']);
    }
    return result;
  };
  return { ...(await orig<object>()), createDaemonExecutor: () => ({ execute: watched }) };
});
vi.mock('../../services/account/account-client.js', () => ({
  EDGE_BLOCK_MESSAGE: 'blocked at the edge',
  accountServerFetch: () =>
    Promise.resolve({ cancelled: true, orphanedAt: END, orphanExpiresAt: END }),
}));
vi.mock('../../services/account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({ kind: 'ready' }),
}));
vi.mock('../../services/backup/backup-schedule.js', async (orig) => ({
  ...(await orig<object>()),
  reconcileSchedulesAfterRepoChange: () => Promise.resolve(),
}));
vi.mock('../../services/backup/repo-change-hook.js', () => ({
  reconcileBackupSchedules: () => Promise.resolve(),
}));
vi.mock('../../services/backup/backup-lines.js', () => ({
  linesOfFamily: () => Promise.resolve([]),
}));
vi.mock('../../services/backup/strategy-cover-guard.js', () => ({
  assertAgentMayBringBack: () => Promise.resolve(),
}));
vi.mock('../backup-purge-others.js', () => ({
  guestsOf: () => [],
  listGuests: () => [],
  warnOfGuests: vi.fn(),
}));
vi.mock('../../services/repo-migrate-license.js', () => ({
  assertTargetTakesRepo: () => Promise.resolve(),
  ensureTargetRepoLicense: () => Promise.resolve(),
}));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: () => Promise.resolve(),
  removeRepoKeyIfDeployed: () => Promise.resolve(),
}));
vi.mock('../repo-batch-utils.js', async (orig) => ({
  ...(await orig<object>()),
  postRepoUpTasks: () => Promise.resolve(),
}));
vi.mock('../../utils/agent-guard.js', async (orig) => ({
  ...(await orig<object>()),
  isAgentEnvironment: () => person.isAgent,
}));
vi.mock('../../utils/prompt.js', () => ({
  askConfirm: (question: string) =>
    Promise.resolve(said.push(question) > 0 && (person.says || process.env.REDIACC_YES === '1')),
  askInPerson: (question: string) => Promise.resolve(said.push(question) > 0 && person.says),
  askTyped: () => Promise.resolve(''),
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<object>()),
  getOutputFormat: () => 'json',
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../services/core/output.js', async () => {
  const { setExitCode } = await import('../../services/core/request-context.js');
  const partLeft = vi.fn(() => setExitCode(17));
  const say = (text: string) => void said.push(text);
  const about = { getCommandName: () => 'repo', getWarnings: () => [], getDurationMs: () => 0 };
  const silent = { partLeft, print: vi.fn(), setTimelineRendered: vi.fn() };
  return {
    outputService: { info: say, success: say, warn: say, error: say, ...silent, ...about },
  };
});

const { configFileStorage } = await import('../../adapters/config-file-storage.js');
const { configService } = await import('../../services/config/config-resources.js');
const { registerRepoMigrateCommand } = await import('../repo-migrate.js');
const { registerRepoUndeleteCommand } = await import('../repo-undelete.js');
const { resetVaultDirectives } = await import('../../services/executor/executor-factory.js');
const { setCommandJobDeps } = await import('../../services/jobs/command-job.js');
const { openEndOf } = await import('../../services/jobs/open-end.js');
const { setWaitClock } = await import('../../services/repo/machine-again.js');

const record = (guid: string, more: object = {}) => ({
  repositoryGuid: guid,
  credential: 'key',
  ...more,
});
const FORK = { grandGuid: SHOP, parentGuid: SHOP };
const MINUTE = 60_000;
let now = 0;
/** Runs in each pause between two tries. */
let onPause: () => void = () => undefined;

async function config(
  tags: Record<string, ReturnType<typeof record>>,
  more: object = {},
  machine = OLD
): Promise<void> {
  const before = (await configFileStorage.exists('rediacc'))
    ? await configFileStorage.load('rediacc')
    : await configFileStorage.init('rediacc');
  await configFileStorage.update('rediacc', () => ({
    ...before,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: {
      machines: {
        [OLD]: { ip: '10.1.1.1', user: 'root', port: 22 },
        [NEW]: { ip: '10.1.1.2', user: 'root', port: 22 },
      },
      repositories: { shop: { grand: 'latest', placement: { machine }, tags } },
      ...more,
    },
    state: { repos: { shop: { latest: { networkId: 11712 }, test: { networkId: 11776 } } } },
  }));
}
const alone = async () => {
  h.disks.delete(`${OLD}/${TEST}`);
  await config({ latest: record(SHOP) });
};
const placement = async () => {
  configFileStorage.clearCache();
  return (await configFileStorage.load('rediacc')).resources?.repositories?.shop?.placement;
};

async function run(...argv: string[]): Promise<void> {
  resetVaultDirectives();
  configService.resetResourceView();
  configFileStorage.clearCache();
  process.env.REDIACC_YES = '1';
  const repo = new Command().exitOverride();
  registerRepoMigrateCommand(repo);
  registerRepoUndeleteCommand(repo);
  await repo.parseAsync([...argv, '-y'], { from: 'user' });
}
const move = () => run('migrate', 'shop', '--to', NEW);
const failed = (): Promise<CliExitError> =>
  move().then(
    () => expect.fail('the move went through'),
    (error: unknown) => error as CliExitError
  );
const nextOf = (error: CliExitError) => error.next?.options?.map((one) => one.run);
const GO_ON = `rdc repo migrate shop --to ${NEW}`;
/** The calls that change something on a machine, in their order. */
const changes = () =>
  h.calls
    .filter((c) => /migrate|move_|_up$|undelete$|drop|delete_/.test(c.functionName))
    .filter((c) => c.functionName !== 'repository_deleted_list' && !c.params.firstCopyOnly)
    .map(
      ({ functionName, machineName, params }) =>
        `${functionName.replace('repository_', '')} ${params.repository === SHOP ? 'shop' : 'test'} ${machineName}`
    );
const at = (guid: string) => [h.disks.get(`${OLD}/${guid}`), h.disks.get(`${NEW}/${guid}`)];
const runs = (machine: string, guid: string) =>
  h.disks.get(`${machine}/${guid}`) === 'lives' && !h.stopped.has(`${machine}/${guid}`);
const dies = (
  when: 'undecided' | 'decided' | 'named' | 'done',
  { reboots = true, away = 0, functionName = 'repository_migrate' } = {}
) => {
  h.dies = { functionName, when, reboots, away };
};

beforeEach(async () => {
  Object.assign(h, { breaks: undefined, failed: undefined, refuses: undefined, dies: undefined });
  Object.assign(h, { calls: [], neverSent: [], finishSays: [], hasJobs: true });
  h.silent = new Map();
  h.cuts = false;
  h.stopped = new Set();
  h.disks = new Map<string, State>([
    [`${OLD}/${SHOP}`, 'lives'],
    [`${OLD}/${TEST}`, 'lives'],
  ]);
  said.length = 0;
  Object.assign(person, { says: true, isAgent: false });
  Object.assign(followed, { states: [], calls: 0 });
  now = 0;
  onPause = () => undefined;
  setWaitClock({
    now: () => now,
    sleep: (ms) => {
      now += ms;
      onPause();
      return Promise.resolve();
    },
  });
  setCommandJobDeps({
    stepDeps: () => Promise.resolve(stepDeps),
  });
  await config({ latest: record(SHOP), test: record(TEST, FORK) });
});

afterEach(() => {
  setWaitClock();
  setCommandJobDeps();
  delete process.env.REDIACC_YES;
  delete process.env.REDIACC_JOB_CLIENT;
  process.exitCode = 0;
});

describe('the machine is reset after the decision', () => {
  it.each(['decided', 'named'] as const)(
    '%s: one app is finished, started and confirmed',
    async (when) => {
      await alone();
      dies(when);
      await move();
      expect(changes()).toEqual([
        `migrate shop ${OLD}`,
        `move_finish shop ${OLD}`,
        `up shop ${NEW}`,
        `move_confirm shop ${OLD}`,
      ]);
      expect(at(SHOP)).toEqual(['moved', 'lives']);
      expect(await placement()).toEqual({ machine: NEW });
      expect(said.join('\n')).toMatch(
        /lost\.finishes[\s\S]*lost\.finished[\s\S]*migrate\.complete/
      );
    }
  );

  it('with a fork: the app is finished, the fork runs again where it was, and the command goes on', async () => {
    dies('decided');
    const error = await failed();
    expect(error.message).toContain('lost.othersStay');
    expect(nextOf(error)).toEqual([GO_ON]);
    expect(runs(NEW, SHOP)).toBe(true);
    expect(runs(OLD, TEST)).toBe(true);
    expect(changes().filter((c) => c.startsWith('migrate'))).toEqual([`migrate shop ${OLD}`]);
    // And it does go on.
    await move();
    expect(at(TEST)).toEqual(['moved', 'lives']);
  });

  it('it is away for some minutes: said once with the command, and the move goes on by itself', async () => {
    await alone();
    dies('decided', { away: 6 });
    await move();
    expect(at(SHOP)).toEqual(['moved', 'lives']);
    const waiting = said.filter((line) => line.includes('lost.waiting'));
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toContain(GO_ON);
    expect(now).toBe(MINUTE);
  });

  it('it never comes back: nothing is started, and after the time the command is named', async () => {
    dies('decided', { away: Number.POSITIVE_INFINITY });
    const error = await failed();
    expect(error.message).toContain('lost.timeOver');
    expect(nextOf(error)).toEqual([GO_ON]);
    expect(now).toBe(15 * MINUTE);
    expect(changes()).toEqual([`migrate shop ${OLD}`]);
    expect(at(SHOP)).toEqual(['decided', 'waiting']);
  });

  it('Ctrl-C while it is away: nothing is started, and it says how to go on', async () => {
    dies('decided', { away: Number.POSITIVE_INFINITY });
    onPause = () => void (now === 3 * 10_000 && process.emit('SIGINT'));
    const listeners = process.listenerCount('SIGINT');
    const error = await failed();
    expect(error).toMatchObject({ code: 'DETACHED', exitCode: 130 });
    expect(error.message).toContain('lost.stopped');
    expect(nextOf(error)).toEqual([GO_ON]);
    expect(changes()).toEqual([`migrate shop ${OLD}`]);
    expect(process.listenerCount('SIGINT')).toBe(listeners);
  });
});

describe('the last step', () => {
  beforeEach(async () => {
    await alone();
    dies('decided');
  });

  it.each([
    ['somebody is at work with the app', ['busy', 'busy']],
    ['the other machine does not answer', ['', '', '']],
    ['something has the disk open for a moment', ['still_open', 'still_open']],
  ])('%s: again, and then it goes well', async (_what, finishSays) => {
    h.finishSays = [...finishSays];
    await move();
    expect(at(SHOP)).toEqual(['moved', 'lives']);
    const finishes = changes().filter((c) => c.startsWith('move_finish'));
    expect(finishes).toHaveLength(finishSays.length + 1);
  });

  it.each(['unsettled', 'no_copy_there', 'not_the_copy', 'another_there', 'other_target'])(
    '%s ends the tries, and nothing is started',
    async (code) => {
      h.finishSays = [code];
      const error = await failed();
      expect(error).toMatchObject({ data: { code } });
      expect(changes()).toEqual([`migrate shop ${OLD}`, `move_finish shop ${OLD}`]);
    }
  );

  it('something keeps the disk open: after some minutes the refusal of the machine', async () => {
    h.finishSays = Array.from({ length: 200 }, () => 'still_open');
    expect(await failed()).toMatchObject({ data: { code: 'still_open' } });
    expect(now).toBeLessThan(6 * MINUTE);
  });

  it('its answer is lost, or its machine dies again: the machine is asked how far it is', async () => {
    const second = { functionName: 'repository_move_finish', when: 'done', reboots: true, away: 2 };
    h.finishSays = [''];
    onPause = () => {
      h.dies ??= second as never;
      onPause = () => undefined;
    };
    await move();
    expect(at(SHOP)).toEqual(['moved', 'lives']);
    expect(changes().filter((c) => c.startsWith('up'))).toEqual([`up shop ${NEW}`]);
  });

  it('the other machine is gone for good: a fork that was off through the restart runs again', async () => {
    h.disks.set(`${OLD}/${TEST}`, 'lives');
    await config({ latest: record(SHOP), test: record(TEST, FORK) });
    h.finishSays = Array.from({ length: 200 }, () => '');
    const error = await failed();
    expect(error.message).toContain('lost.timeOver');
    expect(runs(OLD, TEST)).toBe(true);
    expect(at(SHOP)).toEqual(['decided', 'waiting']);
  });
});

describe('the machine is reset before the decision', () => {
  it('nobody else starts them: what ran runs again there, and the move is refused with its command', async () => {
    dies('undecided');
    const error = await failed();
    expect(said.join('\n')).toContain('lost.notDecided');
    expect(nextOf(error)).toEqual([GO_ON]);
    // Both start beside each other.
    const [first, ...starts] = changes();
    expect([first, ...starts.toSorted((a, b) => a.localeCompare(b))]).toEqual([
      ...[`migrate shop ${OLD}`, `up shop ${OLD}`, `up test ${OLD}`],
    ]);
    expect([runs(OLD, SHOP), runs(OLD, TEST)]).toEqual([true, true]);
    expect(await placement()).toEqual({ machine: OLD });
  });

  it('the machine starts them itself: rdc starts nothing', async () => {
    dies('undecided');
    await alone();
    onPause = () => void (now >= MINUTE && h.stopped.clear());
    await failed();
    expect(changes()).toEqual([`migrate shop ${OLD}`]);
  });

  it('what was off before the move stays off', async () => {
    h.stopped.add(`${OLD}/${TEST}`);
    dies('undecided');
    await failed();
    expect(changes()).toEqual([`migrate shop ${OLD}`, `up shop ${OLD}`]);
    expect(runs(OLD, TEST)).toBe(false);
  });

  it('a start that is refused is said with its command, and the end is still the one of the move', async () => {
    await alone();
    dies('undecided');
    h.refuses = { functionName: 'repository_up', error: stateMismatch('no licence') };
    const error = await failed();
    expect(said.join('\n')).toMatch(/lost\.runsNotAgain.*rdc repo up shop.*no licence/);
    expect(nextOf(error)).toEqual([GO_ON]);
  });
});

describe('rdc cannot finish the move of a family: a person hears where every member is', () => {
  const places = () => said.filter((line) => line.includes('migrate.place.'));
  const place = (name: string, where: string) =>
    expect.stringMatching(new RegExp(`place\\.${where}:.*"name":"${name}"`));

  it('the last step is refused for good', async () => {
    dies('decided');
    h.finishSays = ['unsettled'];
    await failed();
    expect(places()).toEqual([place('shop', 'between'), place('shop:test', 'here')]);
    expect(places()[1]).toContain(GO_ON);
  });

  it('the other machine does not come back: the old one still says it', async () => {
    dies('decided');
    h.finishSays = Array.from({ length: 200 }, () => '');
    const error = await failed();
    expect(places()).toEqual([place('shop', 'between'), place('shop:test', 'here')]);
    expect(error).toMatchObject({ data: { family: [{ guid: SHOP }, { guid: TEST }] } });
  });

  it('the old machine does not come back: nobody knows it, of each of them', async () => {
    dies('decided', { away: Number.POSITIVE_INFINITY });
    await failed();
    expect(places()).toEqual([place('shop', 'unknown'), place('shop:test', 'unknown')]);
  });

  it('control: one app alone has it in the error', async () => {
    await alone();
    dies('decided', { away: Number.POSITIVE_INFINITY });
    expect((await failed()).message).toContain('lost.timeOver');
    expect(places()).toEqual([]);
  });
});

describe('only the line to the machine is cut', () => {
  beforeEach(() => void (h.cuts = true));

  it('it is followed again to its good end, and the family goes on', async () => {
    followed.states = [undefined, 'succeeded', 'succeeded'];
    await move();
    expect(followed.calls).toBeGreaterThan(1);
    expect(at(SHOP)).toEqual(['moved', 'lives']);
    expect(at(TEST)).toEqual(['moved', 'lives']);
    expect(changes().some((c) => c.startsWith('move_finish'))).toBe(false);
  });

  it('its end cannot be seen: its ticket stays, and nothing is asked of the machines', async () => {
    followed.states = [];
    await move();
    expect(followed.calls).toBe(3);
    expect(process.exitCode).toBe(16);
    expect(changes()).toEqual([`migrate shop ${OLD}`]);
  });
});

it('a caller with a clock of its own gets the refusal at once', async () => {
  process.env.REDIACC_JOB_CLIENT = 'mcp';
  dies('decided');
  const error = await failed();
  expect(nextOf(error)).toEqual([GO_ON]);
  expect(now).toBe(0);
  expect(changes()).toEqual([`migrate shop ${OLD}`]);
});

describe('the same command again, with the app aside and the fork still there', () => {
  const inOrder = () =>
    h.calls
      .filter((c) => /repository_(migrate|move_|up$)/.test(c.functionName))
      .map(({ functionName, params }) => {
        const what = params.firstCopyOnly ? 'first copy' : functionName.replace('repository_', '');
        return `${what} ${params.repository === SHOP ? 'shop' : 'test'}`;
      });
  beforeEach(() => {
    h.disks.set(`${OLD}/${SHOP}`, 'decided');
    h.disks.set(`${NEW}/${SHOP}`, 'waiting');
  });

  it('the app runs and is confirmed before the fork is copied', async () => {
    await move();
    expect(inOrder()).toEqual([
      ...['move_finish shop', 'up shop', 'move_confirm shop'],
      ...['first copy test', 'migrate test', 'up test', 'move_confirm test'],
    ]);
  });

  it('the app is refused: nothing of the fork is copied', async () => {
    h.finishSays = ['unsettled'];
    await failed();
    expect(inOrder()).toEqual(['move_finish shop']);
    expect(at(TEST)).toEqual(['lives', undefined]);
  });
});

describe('a job in the background that failed says that this is not the whole answer', () => {
  const steps = [
    { name: 'moveArrived', on: 'success' as const },
    {
      name: 'moveComplete',
      on: 'success' as const,
      params: { repo: 'shop', target: NEW, keepSource: true },
    },
  ];
  const ticket = { function: 'repository_migrate', machine: OLD, steps };

  it.each(['failed', 'cancelled'])(
    '%s: where the app is, and the command of this move',
    (state) => {
      const text = openEndOf({ state }, ticket);
      expect(text).toMatch(/moveOpenNext.*"from":"r401a","name":"shop"/);
      expect(text).toContain(`${GO_ON} --keep-source`);
    }
  );

  it('without a ticket: the machine at least', () => {
    const job = { function: 'repository_migrate', machine: OLD, state: 'failed' };
    expect(openEndOf(job)).toMatch(/moveOpen:.*r401a/);
  });

  it('nothing for a good end, another job or a first copy, which stops nothing', () => {
    expect(openEndOf({ state: 'succeeded' }, ticket)).toBeUndefined();
    expect(openEndOf({ state: 'failed', function: 'backup_push' })).toBeUndefined();
    const first = { ...ticket, steps: [{ name: 'reportTransfer', on: 'success' as const }] };
    expect(openEndOf({ state: 'failed' }, first)).toBeUndefined();
  });

  it('the notice after it has it too', async () => {
    const { printFinishedNotices } = await import('../../services/jobs/finished-notice.js');
    const lines: string[] = [];
    const all = {
      ...ticket,
      jobId: 'j1-abcdef01',
      requestId: 'r1',
      state: 'failed',
      stepsDone: [],
    };
    const store = {
      pending: () => [all],
      append: () => undefined,
      compactIfNeeded: () => undefined,
    };
    printFinishedNotices({ store: store as never, write: (line) => void lines.push(line) });
    expect(lines.join('\n')).toMatch(/notice\.failed[\s\S]*moveOpenNext/);
  });
});

it('forks run again beside a long last step, not after it', async () => {
  dies('decided');
  // The other machine answers only once the fork runs again.
  h.finishSays = Array.from({ length: 200 }, () => '');
  let ranAt: number | undefined;
  onPause = () => {
    if (!runs(OLD, TEST)) return;
    ranAt ??= now;
    h.finishSays = [];
  };
  await failed();
  // The engine puts back only what its own move has stopped, so nothing waits for it.
  expect(ranAt).toBeLessThan(MINUTE);
  expect(at(SHOP)).toEqual(['moved', 'lives']);
});

describe('the way back is cut by a reset', () => {
  const kept = {
    ...{ ...record(SHOP), name: 'shop', tag: 'latest', deletedAt: '2026-12-25T20:15:00Z' },
    ...{ placement: { machine: OLD }, asideOn: OLD, asideIn: WK_DATASTORE_PATH, asideUntil: END },
  };
  beforeEach(async () => {
    h.disks = new Map<string, State>([[`${OLD}/${SHOP}`, 'kept']]);
    await config({}, { repositories: {}, deletedRepositories: [kept] });
  });

  it.each([
    ['undecided', 2],
    ['done', 1],
  ] as const)(
    '%s: the machine is waited for, and the config says what it says',
    async (when, times) => {
      dies(when, { away: 6, functionName: 'repository_undelete' });
      await run('undelete', 'shop');
      expect(at(SHOP)[0]).toBe('lives');
      expect(changes()).toEqual(Array.from({ length: times }, () => `undelete shop ${OLD}`));
      expect(await placement()).toEqual({ machine: OLD });
      expect(await configService.listArchivedRepositories()).toEqual([]);
      // The app came back stopped, so the end names its start.
      expect(said.join('\n')).toMatch(/undelete\.start:.*rdc repo up shop/);
    }
  );

  it('it never comes back: the config is as it was before', async () => {
    dies('undecided', { away: Number.POSITIVE_INFINITY, functionName: 'repository_undelete' });
    await run('undelete', 'shop').catch(() => undefined);
    expect(await configService.listArchivedRepositories()).toHaveLength(1);
    expect(await placement()).toBeUndefined();
  });
});
