/**
 * A session under the name of a repository asks for the key of the repository before anything else, and looks up no connection without it. The machine form asks for none.
 */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ asked: [] as string[], connections: 0, errors: [] as string[] }));
vi.mock('../../services/repo/repo-key.js', () => ({
  requireRepoKey: (repo: string, machine: string) => {
    h.asked.push(`${repo} on ${machine}`);
    return Promise.reject(new Error('no key'));
  },
}));
vi.mock('../../services/machine/ssh-connection.js', () => ({
  getSSHConnectionDetails: () => {
    h.connections += 1;
    return Promise.reject(new Error('connected'));
  },
}));
vi.mock('../../utils/repo-target.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  resolveConnectTarget: (target: string) =>
    Promise.resolve(
      target === 'm1'
        ? { kind: 'place', machineName: 'm1', label: 'm1' }
        : { kind: 'repo', repoKey: `${target}:latest`, machineName: 'm1', label: 'm1' }
    ),
}));
vi.mock('../../utils/command-policy.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  enforceResolvedTarget: () => Promise.resolve(),
}));
vi.mock('../../utils/agent-guard.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  assertAgentMachineAccess: () => Promise.resolve(),
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  handleError: (error: Error) => {
    h.errors.push(error.message);
  },
}));
vi.mock('../../remote/vscode/index.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  findVSCode: () => Promise.resolve({ path: 'code', isInsiders: false }),
  isRemoteSSHExtensionInstalled: () => Promise.resolve(true),
}));

import { registerTermCommands } from '../term.js';
import { registerVSCodeCommands } from '../vscode.js';

async function run(...args: string[]): Promise<void> {
  const program = new Command().exitOverride();
  registerTermCommands(program);
  registerVSCodeCommands(program);
  await program.parseAsync(args, { from: 'user' });
}

beforeEach(() => {
  Object.assign(h, { asked: [], connections: 0, errors: [] });
});

describe('a session under the name of a repository', () => {
  it.each([
    ['a terminal', ['term', 'connect', 'shop']],
    ['one command', ['term', 'connect', 'shop', '-c', 'ls']],
    ['VS Code', ['vscode', 'connect', 'shop']],
    ['VS Code in the browser', ['vscode', 'connect', 'shop', '--browser']],
    ['the state of the browser server', ['vscode', 'serve', 'status', 'shop']],
  ])('%s is refused without the key, before any connection', async (_name, args) => {
    await run(...args);
    expect(h).toEqual({ asked: ['shop:latest on m1'], connections: 0, errors: ['no key'] });
  });

  it('a terminal on the machine itself needs none', async () => {
    await run('term', 'connect', 'm1', '-c', 'uptime');
    expect(h).toEqual({ asked: [], connections: 1, errors: ['connected'] });
  });
});
