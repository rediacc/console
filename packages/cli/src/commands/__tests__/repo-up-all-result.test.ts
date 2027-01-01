import { beforeEach, describe, expect, it, vi } from 'vitest';

const w = vi.hoisted(() => ({
  said: [] as string[],
  exit: vi.fn(),
  /** Where the config has the app. */
  home: 'm1',
  /** What the config has as the password of the app, and of its fork. */
  keys: ['key', 'key'] as (string | undefined)[],
  answer: {} as Record<string, unknown>,
  calls: [] as object[],
  format: 'table',
  printed: [] as unknown[],
  ai: false,
  limited: false,
}));
// The words of a machine are for a person: who asks is said here, and not by where the test runs.
vi.mock('../../utils/agent-guard.js', async (original) => ({
  ...(await original<object>()),
  isAgentEnvironment: () => w.ai,
}));
vi.mock('../../services/core/output.js', () => {
  const say = (level: string) => (text: string) => void w.said.push(`${level}: ${text}`);
  return {
    outputService: {
      ...{ info: say('info'), warn: say('warn'), error: say('error'), success: say('success') },
      print: (document: unknown) => void w.printed.push(document),
    },
  };
});
vi.mock('../../services/core/request-context.js', async (original) => ({
  ...(await original<object>()),
  setExitCode: w.exit,
  areNamesHidden: () => w.limited,
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve(null),
    getRepositoryGuidMap: () => Promise.resolve({ [guid(2)]: 'shop:latest', [guid(3)]: 'shop:qa' }),
    listRepositories: () =>
      Promise.resolve([
        {
          name: 'shop:latest',
          config: {
            ...{ repositoryGuid: guid(2), credential: w.keys[0] },
            placement: { machine: w.home },
          },
        },
        {
          name: 'shop:qa',
          config: {
            ...{ repositoryGuid: guid(3), grandGuid: guid(2), lineage: 'fork' },
            credential: w.keys[1],
            placement: { machine: 'm1' },
          },
        },
      ]),
  },
}));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  getOutputFormat: () => w.format,
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (call: object) => {
      w.calls.push(call);
      return Promise.resolve(w.answer);
    },
  }),
}));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  deployAllRepoKeys: () => Promise.resolve(),
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoTarget: () => Promise.resolve({ machineName: 'm1' }),
}));

const { handleDownAll, handleUpAll } = await import('../repo-batch-utils.js');
const { prepareNames } = await import('../../utils/names-at-hand.js');

function guid(n: number): string {
  return `6c7ee0e9-1234-4678-9abc-00000000000${n}`;
}

/** The command, on an engine that ends with 0 and says this of each repository. */
async function upAll(...results: [number | string, string, string?][]): Promise<string[]> {
  const rows = results.map(([n, status, error]) => ({
    ...{ name: typeof n === 'number' ? guid(n) : n, status },
    ...(error ? { error } : {}),
  }));
  return await answered(`[repository_up_all] ${JSON.stringify({ results: rows })}`);
}
async function answered(stdout: string): Promise<string[]> {
  w.answer = { success: true, exitCode: 0, stdout };
  await handleUpAll({ machine: 'm1' });
  return w.said.slice(1); // after "Starting all repositories"
}

beforeEach(() => {
  w.said = [];
  Object.assign(w, { calls: [], format: 'table', printed: [], keys: ['key', 'key'], home: 'm1' });
  Object.assign(w, { ai: false, limited: false });
  w.exit.mockReset();
});

describe('repo up --all says what became of each repository', () => {
  it('all have started', async () => {
    expect(await upAll([1, 'started'], [2, 'started'])).toEqual([
      'success: 2 started, 0 skipped, 0 failed',
    ]);
    expect(w.exit).not.toHaveBeenCalled();
  });

  it('an app without a password in the config has not started, although the engine passes over it', async () => {
    w.keys = [undefined, undefined];
    w.format = 'json';
    expect(await upAll([1, 'started'])).toEqual([
      expect.stringMatching(/^warn: "shop" did not start: this config has no password/),
      'error: 1 started, 0 skipped, 1 failed',
    ]);
    expect(w.exit).toHaveBeenCalledWith(1);
    expect(w.printed).toEqual([
      expect.objectContaining({
        results: expect.arrayContaining([
          expect.objectContaining({ guid: guid(2), status: 'skipped_no_password' }),
        ]),
      }),
    ]);
  });

  it('a fork without a password counts in a run that starts forks', async () => {
    w.keys = ['key', undefined];
    w.answer = { success: true, exitCode: 0, stdout: JSON.stringify({ results: [] }) };
    await handleUpAll({ machine: 'm1', includeForks: true });
    expect(w.said.join()).toContain('"shop:qa" did not start: this config has no password');
  });

  it('an app of another machine without a password is no part of the batch', async () => {
    Object.assign(w, { keys: [undefined, undefined], home: 'm2' });
    expect(await upAll([1, 'started'])).toEqual(['success: 1 started, 0 skipped, 0 failed']);
    expect(w.exit).not.toHaveBeenCalled();
  });

  it('some were skipped: they are named with the reason, and the command has not failed', async () => {
    const said = await upAll([1, 'started'], [2, 'skipped_busy'], [3, 'skipped_former_data']);
    expect(said).toEqual([
      'info: Skipped "shop": another operation on it is in progress',
      'info: Skipped "shop:qa": former data',
      'success: 1 started, 2 skipped, 0 failed',
    ]);
    expect(w.exit).not.toHaveBeenCalled();
  });

  it('a copy that nobody has started here: no failure, and only a command that works', async () => {
    const here = await upAll([2, 'skipped_never_started_here']);
    expect(here[0]).toMatch(/^info: Skipped "shop": .*nobody has started it.*rdc repo up shop$/);
    expect(here.at(-1)).toBe('success: 0 started, 1 skipped, 0 failed');
    w.said = [];
    w.home = 'm9';
    const [elsewhere] = await upAll([2, 'skipped_never_started_here']);
    expect(elsewhere).toMatch(/on "m9".*rdc config reconcile --accept-observed.*rdc repo up shop$/);
    w.home = 'm1';
    w.said = [];
    const [unknown] = await upAll([1, 'skipped_never_started_here']);
    expect(unknown).not.toContain('rdc repo up');
    expect(w.exit).not.toHaveBeenCalled();
  });

  it('one has failed: it is named with its reason, and so has the command', async () => {
    const said = await upAll([1, 'started'], [2, 'failed', 'no licence'], [3, 'already_running']);
    expect(said).toContain('warn: "shop" did not start: no licence');
    expect(said.at(-1)).toBe('error: 1 started, 1 skipped, 1 failed');
    expect(w.exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('a dry run says what it would start', async () => {
    const said = await upAll([2, 'would_start'], [3, 'would_restart_services']);
    expect(said).toEqual([
      'info: Would start "shop"',
      'info: Would start "shop:qa"',
      'success: Dry run: 2 would start, 0 skipped, 0 failed',
    ]);
  });

  it('a file that is no repository is not one that failed', async () => {
    expect(await upAll([1, 'started'], [`.lock-${guid(1)}`, 'failed', 'network_id'])).toEqual([
      'success: 1 started, 0 skipped, 0 failed',
    ]);
  });

  it.each(['', '{"other":1}'])(
    'the engine has not said it (%j): nothing is claimed',
    async (stdout) => {
      expect(await answered(stdout)).toEqual([expect.stringMatching(/^warn: .*did not say/)]);
      expect(w.exit).not.toHaveBeenCalled();
    }
  );
});

describe('why an app did not start or stop, in the lines and in the data', () => {
  const BANK = `bank holds /mnt/data, and ${guid(3)} too`;
  const NOT_GIVEN = 'the reason is not given to this connection';
  const answer = () =>
    JSON.stringify({ results: [{ name: guid(2), status: 'failed', error: BANK }] });
  const verbs = {
    up: () => answered(answer()),
    down: async () => {
      // The engine ends well also when one did not stop.
      w.answer = { success: true, exitCode: 0, stdout: answer() };
      await handleDownAll({ machine: 'm1', yes: true });
      return w.said;
    },
  };

  it.each([
    ['up', 'a person', {}, 'bank holds /mnt/data, and shop:qa too'],
    ['down', 'a person', {}, 'bank holds /mnt/data, and shop:qa too'],
    ['up', 'an AI', { ai: true }, 'its answer is for a person'],
    ['down', 'an AI', { ai: true }, 'its answer is for a person'],
    ['up', 'a connection with limits', { limited: true }, NOT_GIVEN],
    ['down', 'a connection with limits', { limited: true }, NOT_GIVEN],
  ] as const)('%s --all to %s', async (verb, _who, who, reason) => {
    Object.assign(w, { format: 'json', ...who });
    // The call to the machine does it before it begins, and its stand-in here does not.
    await prepareNames();
    const said = await verbs[verb]();
    const did = verb === 'up' ? 'start' : 'stop';
    expect(said).toContain(`warn: "shop" did not ${did}: ${reason}`);
    expect(w.printed).toMatchObject([{ results: [{ guid: guid(2), error: reason }] }]);
    expect(w.exit).toHaveBeenCalledWith(1);
  });

  it('a password that this config does not have is a word of rdc, which an AI hears too', async () => {
    Object.assign(w, { ai: true, keys: [undefined, 'key'] });
    const [said] = await answered(JSON.stringify({ results: [] }));
    expect(said).toMatch(/^warn: "shop" did not start: this config has no password/);
  });
});

describe('the forks that up --all leaves out', () => {
  const rows = [
    { name: guid(2), status: 'started' },
    { name: guid(3), status: 'skipped_fork', command: `rdc repo up ${guid(3)}` },
    { name: guid(4), status: 'skipped_fork', command: `rdc repo up ${guid(4)}` },
  ];
  const stdout = JSON.stringify({ results: rows });

  it('each is named with its command, by its name when the config has one', async () => {
    const [known, unknown, total] = await answered(stdout);
    expect(known).toMatch(/^info: Skipped "shop:qa": it is a fork\. .*rdc repo up shop:qa$/);
    // One that this config does not know has no name to start it by.
    expect(unknown).toContain(`Skipped "${guid(4)}": it is a fork.`);
    expect(unknown).not.toContain('rdc repo up');
    expect(total).toBe('success: 1 started, 2 skipped, 0 failed');
    expect(w.exit).not.toHaveBeenCalled();
    expect(w.printed).toEqual([]);
  });

  it('they are in the JSON answer too', async () => {
    w.format = 'json';
    await answered(stdout);
    expect(w.printed).toEqual([
      {
        machine: 'm1',
        results: [
          expect.objectContaining({ name: 'shop', guid: guid(2), status: 'started' }),
          {
            ...{ name: 'shop:qa', guid: guid(3), status: 'skipped_fork' },
            start: expect.stringMatching(/rdc repo up shop:qa$/),
          },
          expect.objectContaining({ guid: guid(4), start: expect.any(String) }),
        ],
      },
    ]);
  });
});

describe('repo down --all', () => {
  const downAll = async (
    rows: [number, string, string?][],
    options: object = {}
  ): Promise<string[]> => {
    const results = rows.map(([n, status, error]) => ({
      ...{ name: guid(n), status },
      ...(error && { error }),
    }));
    w.answer = { success: true, exitCode: 0, stdout: JSON.stringify({ results }) };
    await handleDownAll({ machine: 'm1', yes: true, ...options });
    return w.said.slice(1);
  };

  it('says that forks stopped too, and how all of them start again', async () => {
    const said = await downAll([
      [2, 'stopped'],
      [3, 'stopped'],
    ]);
    expect(said[0]).toMatch(/^warn: 1 of .* forks.*rdc repo up --all -m m1 --include-forks$/);
    expect(said.at(-1)).toBe('success: 2 stopped, 0 skipped, 0 failed');
  });

  it('without a fork among the stopped ones nothing is said of forks', async () => {
    const said = await downAll([
      [2, 'stopped'],
      [3, 'skipped'],
    ]);
    expect(said).toEqual(['success: 1 stopped, 1 skipped, 0 failed']);
  });

  it('one that did not stop fails the command', async () => {
    const said = await downAll([[2, 'failed', 'still in use']]);
    expect(said).toEqual([
      'warn: "shop" did not stop: still in use',
      'error: 0 stopped, 0 skipped, 1 failed',
    ]);
    expect(w.exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('--unmount reaches the machine', async () => {
    await downAll([[2, 'stopped']], { unmount: true });
    expect(w.calls).toEqual([
      expect.objectContaining({
        functionName: 'repository_down_all',
        params: { unmount: true },
      }),
    ]);
  });
});
