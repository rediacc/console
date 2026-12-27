import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: (ref: string) => {
    h.calls.push(`resolve ${ref}`);
    return Promise.resolve({ name: ref, repoKey: ref, machineName: 'm1' });
  },
  resolveRepoTarget: () => Promise.resolve({ machineName: 'm1' }),
}));
vi.mock('../../utils/repo-executor.js', async (orig) => ({
  ...(await orig<object>()),
  executeRepoFunction: (name: string) => {
    h.calls.push(name);
    return Promise.resolve({ success: true });
  },
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<object>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

const { registerRepoCommands } = await import('../repo.js');
const { registerBackupImageCommands } = await import('../backup-image.js');
const run = async (...argv: string[]) => {
  const program = new Command('rdc').exitOverride();
  registerRepoCommands(program);
  registerBackupImageCommands(program.command('backup'));
  await program.parseAsync(argv, { from: 'user' });
};

beforeEach(() => {
  h.calls = [];
});

describe('`repo down --all` stops one after the other', () => {
  const longs = (name: string) => {
    const program = new Command('rdc');
    registerRepoCommands(program);
    const repo = program.commands.find((one) => one.name() === 'repo');
    const command = repo?.commands.find((one) => one.name() === name);
    return command?.options.map(({ long }) => long);
  };

  it('and has no option that says otherwise, as `repo up --all` does', () => {
    for (const option of ['--parallel', '--concurrency']) {
      expect(longs('down')).not.toContain(option);
      expect(longs('up')).toContain(option);
    }
  });

  it.each([['--parallel'], ['--concurrency', '5']])('%s is refused', async (...more) => {
    await expect(run('repo', 'down', '--all', '--machine', 'm1', '-y', ...more)).rejects.toThrow(
      'unknown option'
    );
    expect(h.calls).toEqual([]);
  });
});

describe('--checkpoint', () => {
  it.each([
    'repo down shop',
    'repo down shop --unmount',
    'repo down shop --dry-run',
    'repo down --all --machine m1 -y',
    'repo migrate shop --to m2',
    'repo migrate shop --to m2 --provision hetzner',
    'repo fork shop --tag test',
    'repo fork shop --tag test --up',
    'repo push shop --to m2',
    'repo push shop --to m2 --provision hetzner',
    'backup download shop --to /tmp/x',
    'backup download shop --to /tmp/x --store',
    'backup download --all -m m1 --to /tmp/x',
  ])('is refused by %s before anything is asked', async (line) => {
    await expect(run(...line.split(' '), '--checkpoint')).rejects.toThrow(
      '--checkpoint is not accepted in this version, and nothing was changed'
    );
    expect(h.calls).toEqual([]);
  });

  it('control: without it each command goes on to its repository', async () => {
    for (const line of ['repo down shop', 'repo fork shop --tag test', 'repo push shop --to m2']) {
      h.calls = [];
      await run(...line.split(' ')).catch(() => undefined);
      expect(h.calls[0]).toBe('resolve shop');
    }
  });
});
