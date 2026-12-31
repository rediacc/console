/** `repo sync download --mirror` deletes local files the repository does not have: it says how many and asks first. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  extras: [] as string[],
  answer: true,
  asked: [] as string[],
  unusable: undefined as string | undefined,
  runs: [] as { mirror?: boolean }[],
}));

vi.mock('../../remote/sync/index.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  rsyncUnusableReason: () => Promise.resolve(h.unusable),
  getRsyncPreview: () =>
    Promise.resolve({
      newFiles: ['a'],
      modifiedFiles: ['b'],
      deletedFiles: h.extras,
      newDirs: [],
      other: [],
    }),
  executeRsync: (options: { mirror?: boolean }) => {
    h.runs.push(options);
    return Promise.resolve({
      success: true,
      filesTransferred: 1,
      bytesTransferred: 0,
      duration: 1,
      errors: [],
      skipped: [],
      deleted: h.extras.length,
    });
  },
}));
vi.mock('../../remote/ssh/index.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  createTempSSHKeyFile: () => Promise.resolve('/nowhere/key'),
  createTempKnownHostsFile: () => Promise.resolve('/nowhere/known_hosts'),
  removeTempSSHKeyFile: () => Promise.resolve(),
  removeTempKnownHostsFile: () => Promise.resolve(),
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: () => Promise.resolve({ name: 'app', repoKey: 'app:latest', machineName: 'm1' }),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getLocalConfig: () => Promise.resolve({ machines: {} }),
    getRepository: () => Promise.resolve(undefined),
  },
}));
vi.mock('../../services/machine/ssh-connection.js', () => ({
  getSSHConnectionDetails: () =>
    Promise.resolve({
      host: '127.0.0.1',
      port: 22,
      user: 'u',
      privateKey: 'KEY',
      ownKey: true,
      known_hosts: '',
      workingDirectory: '/mnt/repo',
      datastore: '/ds',
    }),
}));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: () => Promise.resolve(),
}));
vi.mock('../../services/core/audit.js', () => ({
  auditService: { recordOperation: () => undefined },
}));
vi.mock('../../services/core/request-context.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  writeStdout: () => undefined,
  writeStderr: () => undefined,
}));
vi.mock('../../utils/prompt.js', () => ({
  askConfirm: (question: string) => {
    h.asked.push(question);
    return Promise.resolve(h.answer);
  },
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<typeof import('../../utils/errors.js')>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

const { registerRepoSyncCommands } = await import('../repo-sync.js');

let dir: string;
const tty = process.stdin.isTTY;

async function download(...args: string[]): Promise<void> {
  const repo = new Command('repo').exitOverride();
  registerRepoSyncCommands(repo);
  await repo.parseAsync(['sync', 'download', 'app', '--local', dir, ...args], { from: 'user' });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mirror-'));
  Object.assign(h, {
    extras: ['x', 'y', 'z/'],
    answer: true,
    asked: [],
    unusable: undefined,
    runs: [],
  });
  process.stdin.isTTY = true;
  delete process.env.REDIACC_YES;
});
afterEach(() => {
  process.stdin.isTTY = tty;
  delete process.env.REDIACC_YES;
  rmSync(dir, { recursive: true, force: true });
});

describe('repo sync download --mirror', () => {
  it('asks with the number and the directory, then mirrors', async () => {
    await download('--mirror');
    expect(h.asked).toHaveLength(1);
    expect(h.asked[0]).toContain('3');
    expect(h.asked[0]).toContain(dir);
    expect(h.runs).toHaveLength(1);
  });

  it('a no transfers and deletes nothing', async () => {
    h.answer = false;
    await expect(download('--mirror')).rejects.toThrow(/--dry-run/);
    expect(h.runs).toEqual([]);
  });

  it('refuses without a terminal, --yes or not', async () => {
    process.env.REDIACC_YES = '1';
    await expect(download('--mirror')).rejects.toThrow(/3.*--force/);
    process.stdin.isTTY = false;
    await expect(download('--mirror')).rejects.toThrow(/3.*--force/);
    expect(h.runs).toEqual([]);
    expect(h.asked).toEqual([]);
  });

  it('--force goes on without a question', async () => {
    process.stdin.isTTY = false;
    await download('--mirror', '--force');
    expect(h.asked).toEqual([]);
    expect(h.runs).toHaveLength(1);
  });

  it('asks nothing when nothing would be deleted', async () => {
    h.extras = [];
    await download('--mirror');
    expect(h.asked).toEqual([]);
    expect(h.runs).toHaveLength(1);
  });

  it('asks nothing without --mirror, nor on a dry run', async () => {
    await download();
    await download('--mirror', '--dry-run');
    expect(h.asked).toEqual([]);
    expect(h.runs).toHaveLength(1);
  });

  it('leaves the refusal to the transfer when rsync cannot start', async () => {
    h.unusable = 'broken';
    await expect(download('--mirror')).rejects.toThrow(/mirror needs rsync/);
    expect(h.asked).toEqual([]);
  });
});
