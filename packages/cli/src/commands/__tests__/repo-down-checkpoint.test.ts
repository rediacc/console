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
const down = async (...argv: string[]) => {
  const program = new Command('rdc').exitOverride();
  registerRepoCommands(program);
  await program.parseAsync(['repo', 'down', ...argv], { from: 'user' });
};

beforeEach(() => {
  h.calls = [];
});

describe('repo down --checkpoint', () => {
  it.each([
    [['shop', '--checkpoint']],
    [['shop', '--checkpoint', '--unmount']],
    [['shop', '--checkpoint', '--dry-run']],
    [['--all', '--machine', 'm1', '--checkpoint', '-y']],
  ])('is refused before a machine is asked: %j', async (argv) => {
    await expect(down(...argv)).rejects.toThrow('repo down does not take --checkpoint for now');
    expect(h.calls).toEqual([]);
  });

  it('control: without it the app is stopped', async () => {
    await down('shop');
    expect(h.calls).toEqual(['resolve shop', 'repository_down']);
  });
});
