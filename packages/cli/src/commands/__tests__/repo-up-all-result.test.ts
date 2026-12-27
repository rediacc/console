import { beforeEach, describe, expect, it, vi } from 'vitest';

const w = vi.hoisted(() => ({
  said: [] as string[],
  exit: vi.fn(),
  /** Where the config has the app. */
  home: 'm1',
  answer: {} as Record<string, unknown>,
}));
vi.mock('../../services/core/output.js', () => {
  const say = (level: string) => (text: string) => void w.said.push(`${level}: ${text}`);
  return {
    outputService: {
      ...{ info: say('info'), warn: say('warn'), error: say('error'), success: say('success') },
    },
  };
});
vi.mock('../../services/core/request-context.js', async (original) => ({
  ...(await original<object>()),
  setExitCode: w.exit,
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepositoryGuidMap: () => Promise.resolve({ [guid(2)]: 'shop:latest', [guid(3)]: 'shop:qa' }),
    listRepositories: () =>
      Promise.resolve([
        {
          name: 'shop:latest',
          config: { repositoryGuid: guid(2), placement: { machine: w.home } },
        },
      ]),
  },
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: () => Promise.resolve(w.answer) }),
}));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  deployAllRepoKeys: () => Promise.resolve(),
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoTarget: () => Promise.resolve({ machineName: 'm1' }),
}));

const { handleUpAll } = await import('../repo-batch-utils.js');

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
  w.exit.mockReset();
});

describe('repo up --all says what became of each repository', () => {
  it('all have started', async () => {
    expect(await upAll([1, 'started'], [2, 'started'])).toEqual([
      'success: 2 started, 0 skipped, 0 failed',
    ]);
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
