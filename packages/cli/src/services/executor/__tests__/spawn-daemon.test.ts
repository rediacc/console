/**
 * The real `spawnDaemon` (daemon/lifecycle.ts): its `exited` promise settles from the child's exit
 * and error events, and a failed spawn (ENOENT) raises no uncaught exception. Every daemon-client
 * test injects a fake spawn, so these listeners were exercised nowhere.
 */

import { EventEmitter } from 'node:events';
import * as os from 'node:os';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const spawnMock = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:child_process')>()),
  spawn: spawnMock,
}));

import { spawnDaemon } from '../daemon/lifecycle.js';

function fakeChild() {
  const child = new EventEmitter() as EventEmitter & { unref: () => void };
  child.unref = vi.fn();
  return child;
}

describe('spawnDaemon', () => {
  beforeEach(() => spawnMock.mockReset());

  it('detaches the child and settles `exited` with its exit code', async () => {
    const child = fakeChild();
    spawnMock.mockReturnValue(child);
    const { exited } = spawnDaemon();
    expect(spawnMock.mock.calls[0][2]).toMatchObject({ detached: true, stdio: 'ignore' });
    expect(child.unref).toHaveBeenCalled();
    child.emit('exit', 1, null);
    await expect(exited).resolves.toBe('exit code 1');
  });

  it('starts the daemon in the home directory, not the caller cwd, and keeps the other options', () => {
    spawnMock.mockReturnValue(fakeChild());
    spawnDaemon();
    const [command, args, options] = spawnMock.mock.calls[0];
    expect(options.cwd).toBe(os.homedir());
    expect(options).toEqual({ detached: true, stdio: 'ignore', cwd: os.homedir() });
    expect(command).toBe(process.execPath);
    expect(args.slice(-4)).toEqual(['--config', expect.any(String), 'executor-daemon', 'run']);
  });

  it('names the signal when the child was killed', async () => {
    const child = fakeChild();
    spawnMock.mockReturnValue(child);
    const { exited } = spawnDaemon();
    child.emit('exit', null, 'SIGKILL');
    await expect(exited).resolves.toBe('signal SIGKILL');
  });

  it('settles `exited` from a spawn error, and an error event has a listener (no uncaught exception)', async () => {
    const child = fakeChild();
    spawnMock.mockReturnValue(child);
    const { exited } = spawnDaemon();
    expect(child.listenerCount('error')).toBeGreaterThan(0);
    child.emit('error', new Error('spawn ENOENT'));
    await expect(exited).resolves.toBe('spawn failed: spawn ENOENT');
  });
});
