/**
 * `rdc tools list` on Windows adds the pinned MSYS2 rsync row, and its JSON output carries `pinned.rsync` (review
 * 25ddc4b7.2). Everything below the command is faked; the platform is switched per test.
 */
import { Command } from 'commander';
import { afterEach, describe, expect, it, vi } from 'vitest';

const print = vi.hoisted(() => vi.fn());
const status = vi.hoisted(() => ({
  value: { pinned: '3.5.2', installed: false, path: undefined as string | undefined },
}));

vi.mock('../../services/core/output.js', () => ({
  outputService: { print, info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('../../services/tofu/executor.js', () => ({
  resolveTofu: () => Promise.resolve({ ok: false }),
}));
vi.mock('../../services/tools/install.js', () => ({
  installTofu: vi.fn(),
  listInstalledTofu: () => Promise.resolve([]),
  TOOL_NAMES: ['tofu', 'rsync'],
}));
vi.mock('../../services/tools/rsync.js', () => ({
  installRsync: vi.fn(),
  rsyncStatus: () => status.value,
}));

const { registerToolsCommands } = await import('../tools.js');

const realPlatform = process.platform;
function platform(value: NodeJS.Platform): void {
  Object.defineProperty(process, 'platform', { value });
}

async function list(args: string[]): Promise<void> {
  const program = new Command();
  program.exitOverride();
  registerToolsCommands(program);
  await program.parseAsync(['node', 'rdc', 'tools', 'list', ...args]);
}

afterEach(() => {
  platform(realPlatform);
  print.mockReset();
  status.value = { pinned: '3.5.2', installed: false, path: undefined };
});

describe('tools list rsync row', () => {
  it('lists the pinned rsync on win32, installed or not', async () => {
    platform('win32');
    await list([]);
    expect(print.mock.calls[0][0]).toEqual([
      expect.objectContaining({ tool: 'rsync', version: '3.5.2', active: false, path: '' }),
    ]);

    print.mockReset();
    status.value = { pinned: '3.5.2', installed: true, path: 'C:\\rdc\\rsync.exe' };
    await list([]);
    expect(print.mock.calls[0][0]).toEqual([
      expect.objectContaining({ tool: 'rsync', active: true, path: 'C:\\rdc\\rsync.exe' }),
    ]);
  });

  it('lists no rsync row off win32 (control)', async () => {
    platform('linux');
    await list([]);
    expect(print).not.toHaveBeenCalled();
  });

  it('carries pinned.rsync in the JSON output', async () => {
    platform('linux');
    await list(['--output', 'json']);
    expect(print.mock.calls[0][0]).toMatchObject({ pinned: { rsync: '3.5.2' }, tools: [] });
  });
});
