/**
 * `machine prune --orphaned-repos` and `--prune-unknown` inside a hosted request (finding #dc29a962): only the images
 * this config archived itself are deleted, whatever flag is given.
 */

import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const LIVE = '11111111-1111-4111-8111-111111111111';
const EXPIRED = '22222222-2222-4222-8222-222222222222';
const FOREIGN = '33333333-3333-4333-8333-333333333333';

const mocks = vi.hoisted(() => ({
  deletes: [] as string[],
  jobs: 0,
  repos: () => Promise.resolve([] as unknown[]),
}));

vi.mock('../../../utils/errors.js', async (original) => ({
  ...(await original<typeof import('../../../utils/errors.js')>()),
  getOutputFormat: () => 'table',
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../_validate.js', () => ({ assertMachineExists: () => Promise.resolve() }));
vi.mock('../../../services/repo/orphan-repos.js', () => ({
  deleteRepoImageByGuid: (_machine: string, guid: string) => {
    mocks.deletes.push(guid);
    return Promise.resolve({ success: true });
  },
}));
vi.mock('../../../services/machine/machine-status.js', () => ({
  fetchMachineStatus: () =>
    Promise.resolve({
      repositories: [LIVE, EXPIRED, FOREIGN].map((name) => ({ name, is_fork: false })),
    }),
}));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve({}),
    getCurrentName: () => 'dev',
    applyDefaults: () => Promise.resolve({}),
    listRepositories: () => mocks.repos(),
    listArchivedRepositories: () =>
      Promise.resolve([{ repositoryGuid: EXPIRED, deletedAt: '2020-01-01T00:00:00.000Z' }]),
    purgeExpiredArchives: () => Promise.resolve([]),
  },
}));
vi.mock('../../../adapters/config-file-storage.js', () => ({
  configFileStorage: { list: () => Promise.resolve(['dev']), load: () => Promise.resolve({}) },
}));
vi.mock('../../../remote/vscode/index.js', () => ({
  listSSHConfigEntries: () => [],
  removePersistedKeys: () => undefined,
  removeSSHConfigEntry: () => undefined,
}));

import { createOutputState, runInRequestContext } from '../../../services/core/request-context.js';
import { installJobDeps } from '../../__tests__/job-deps.js';
import { registerPruneCommand } from '../prune.js';

let restore: () => void;

beforeEach(() => {
  mocks.deletes = [];
  mocks.jobs = 0;
  mocks.repos = () => Promise.resolve([{ name: 'app', config: { repositoryGuid: LIVE } }]);
  restore = installJobDeps(() => {
    mocks.jobs += 1;
    return Promise.resolve({
      success: true,
      exitCode: 0,
      durationMs: 1,
      state: 'succeeded' as const,
      stdout: '{"prune_phase":"datastore"}\n{"stale_locks":null}\n{"prune_phase":"units"}\nnone',
    });
  });
  vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  restore();
  vi.restoreAllMocks();
});

async function prune(...flags: string[]): Promise<void> {
  const program = new Command().exitOverride();
  registerPruneCommand(program);
  await program.parseAsync(['node', 'rdc', 'prune', 'prod', ...flags]);
}

async function hosted(...flags: string[]): Promise<string> {
  const context = { output: createOutputState(), stdout: [], stderr: [] as string[] };
  await runInRequestContext(context, () => prune(...flags));
  return context.stderr.join('\n');
}

const count = (text: string, part: string) => text.split(part).length - 1;

describe('machine prune in the hosted service', () => {
  it.each([
    ['--orphaned-repos'],
    ['--orphaned-repos', '--force', '--grace-days', '0'],
    ['--prune-unknown'],
    ['--prune-unknown', '--force', '--force-delete-mounted'],
  ])('leaves an image this config does not know: %s %s', async (...flags) => {
    const text = await hosted(...flags.filter(Boolean));
    expect(mocks.deletes).toEqual([EXPIRED]);
    expect(text).toContain(`${FOREIGN.slice(0, 8)}…: not known to this config`);
    expect(count(text, 'on a computer with rdc')).toBe(1);
  });

  it('says the sentence once when both forms run', async () => {
    const text = await hosted('--orphaned-repos', '--prune-unknown', '--dry-run');
    expect(count(text, 'on a computer with rdc')).toBe(1);
    expect(mocks.deletes).toEqual([]);
  });
});

describe('machine prune anywhere', () => {
  it('deletes nothing when the repositories of the config cannot be read', async () => {
    mocks.repos = () => Promise.reject(new Error('unreadable'));
    await expect(prune('--prune-unknown')).rejects.toThrow('unreadable');
    expect(mocks.deletes).toEqual([]);
  });

  it('refuses a grace time that is no number before anything runs', async () => {
    await expect(prune('--orphaned-repos', '--grace-days', 'abc')).rejects.toThrow('--grace-days');
    expect(mocks.jobs).toBe(0);
  });

  it.each(['--orphaned-repos', '--prune-unknown'])(
    'control: on a computer %s still deletes every image no config names',
    async (flag) => {
      await prune(flag);
      expect(mocks.deletes).toEqual([EXPIRED, FOREIGN]);
    }
  );
});
