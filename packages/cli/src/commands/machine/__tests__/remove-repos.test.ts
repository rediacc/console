/**
 * `machine remove` and the repos placed on the machine (#f9759988): `--archive-repos` archives
 * them, `--force` names them with the way to archive them, and a machine without repos is unchanged.
 */

import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  config: undefined as unknown,
  archived: [] as string[][],
  removed: [] as string[],
  info: [] as string[],
  warn: [] as string[],
  called: [] as string[],
  isSilent: false,
}));

// Silent: a machine that is gone, or takes no renet. Whatever is asked of it fails.
vi.mock('../../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (call: { functionName: string }) => {
      h.called.push(call.functionName);
      return h.isSilent
        ? Promise.reject(new Error('no route to host'))
        : Promise.resolve({ success: true, stdout: '[]' });
    },
  }),
}));
vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key} ${JSON.stringify(params)}` : key,
}));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    listArchivedRepositories: () => Promise.resolve([]),
    getCurrent: () => Promise.resolve(h.config),
    listRepositories: () => {
      const repos = (h.config as { resources: { repositories: Record<string, unknown> } }).resources
        .repositories;
      return Promise.resolve(
        Object.entries(repos).map(([name, config]) => ({
          name,
          config: { repositoryGuid: `guid of ${name}`, ...(config as object) },
        }))
      );
    },
    removeMachine: (name: string) => {
      h.removed.push(name);
      return Promise.resolve();
    },
    archiveRepositories: (keys: string[]) => {
      h.archived.push(keys);
      return Promise.resolve(keys);
    },
  },
}));
vi.mock('../../../services/core/output.js', () => ({
  outputService: {
    info: (line: string) => h.info.push(line),
    warn: (line: string) => h.warn.push(line),
    success: vi.fn(),
  },
}));
vi.mock('../../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/errors.js')>()),
  handleError: (e: unknown) => {
    throw e;
  },
}));

const { registerMachineRegistrationCommands } = await import('../register.js');

function config(withRepos: boolean): unknown {
  return {
    resources: {
      machines: { 'obs-lab': {}, hostinger: {} },
      repositories: withRepos
        ? {
            obsram: {
              grand: 'latest',
              placement: { machine: 'obs-lab' },
              tags: { latest: { repositoryGuid: 'g1' }, t1: { repositoryGuid: 'g2' } },
            },
            shop: {
              grand: 'latest',
              placement: { machine: 'hostinger' },
              tags: { latest: { repositoryGuid: 'g3' } },
            },
          }
        : {},
    },
  };
}

async function run(...argv: string[]): Promise<void> {
  const program = new Command();
  program.exitOverride();
  registerMachineRegistrationCommands(program.command('machine'), program);
  await program.parseAsync(['machine', 'remove', 'obs-lab', '-y', ...argv], { from: 'user' });
}

beforeEach(() => {
  h.archived = [];
  h.removed = [];
  h.info = [];
  h.warn = [];
  h.isSilent = false;
  h.config = config(true);
});

describe('machine remove: the machine repos', () => {
  it('archives the repos placed on the machine with --archive-repos, and only those', async () => {
    await run('--archive-repos');
    expect(h.removed).toEqual(['obs-lab']);
    expect(h.archived).toEqual([['obsram:latest', 'obsram:t1']]);
    expect(h.warn).toEqual([]);
  });

  it('refuses without a flag, naming --archive-repos, and removes nothing', async () => {
    await expect(run()).rejects.toMatchObject({ exitCode: 12 });
    expect(h.removed).toEqual([]);
    expect(h.archived).toEqual([]);
  });

  it('with --force names the repos and the archive commands, archiving nothing', async () => {
    await run('--force');
    expect(h.removed).toEqual(['obs-lab']);
    expect(h.archived).toEqual([]);
    expect(h.warn.join('\n')).toContain('obsram');
    expect(h.info.join('\n')).toContain('reposLeftHint');
  });

  // It was once asked nothing. A repository that moved away can still live there and nowhere else in the config, and only the
  // machine knows it, so it is asked once. No answer takes nothing from --force.
  it('takes out a machine that does not answer, and asks it for no more than its list', async () => {
    Object.assign(h, { called: [], isSilent: true });
    await run('--force');
    expect([h.removed, h.called]).toEqual([['obs-lab'], ['repository_list']]);
    expect(h.warn.join('\n')).toContain('strangersUnknown');
  });

  it('is unchanged for a machine without repos', async () => {
    h.config = config(false);
    await run();
    expect(h.removed).toEqual(['obs-lab']);
    expect(h.archived).toEqual([]);
    expect([...h.info, ...h.warn]).toEqual([]);
  });
});
