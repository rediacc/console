import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stopSSHAgent } from '../../../remote/ssh/agent.js';
import { acquireLocalLock as acquireImageLock } from '../../backup-image/state.js';
import { acquireLocalLock } from '../file-lock.js';

describe('a recorded pid that is not positive is not a live holder', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pid-alive-cli-'));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const options = () => ({ deadline: Date.now() + 50, pollMs: 5 });

  it.each(['0', '-1'])('file-lock takes over a lock whose pid file reads %s', async (pid) => {
    const lock = path.join(dir, 'lock');
    fs.mkdirSync(lock);
    fs.writeFileSync(path.join(lock, 'pid'), pid);
    await expect(acquireLocalLock(lock, options())).resolves.toBeUndefined();
  });

  it('control: file-lock keeps a lock held by a live pid', async () => {
    const lock = path.join(dir, 'lock');
    fs.mkdirSync(lock);
    fs.writeFileSync(path.join(lock, 'pid'), String(process.pid));
    await expect(acquireLocalLock(lock, options())).rejects.toThrow();
  });

  it.each([0, -1])('backup-image takes over a lock recording pid %i', (pid) => {
    const lock = path.join(dir, 'image.lock');
    fs.writeFileSync(lock, JSON.stringify({ pid, host: 'h', startedAt: 'then' }));
    expect(acquireImageLock(lock, { host: 'h' }).host).toBe('h');
  });

  it('control: backup-image keeps a lock held by a live pid', () => {
    const lock = path.join(dir, 'image.lock');
    fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, host: 'h', startedAt: 'then' }));
    expect(() => acquireImageLock(lock, { host: 'h' })).toThrow();
  });

  it.each(['0', '-1'])('stopSSHAgent never signals for pid %s (a process group)', async (pid) => {
    const kill = vi.spyOn(process, 'kill').mockImplementation(() => true);
    await stopSSHAgent(pid, 1);
    expect(kill).not.toHaveBeenCalled();
  });

  it('control: stopSSHAgent signals a positive pid', async () => {
    const kill = vi.spyOn(process, 'kill').mockImplementation(() => true);
    await stopSSHAgent('424242', 1);
    expect(kill).toHaveBeenCalledWith(424242, 'SIGTERM');
  });
});
