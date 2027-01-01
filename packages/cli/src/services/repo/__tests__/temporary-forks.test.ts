/** What became of the temporary copy of a fork to another machine: an answer in every case, and the note is the last thing to go. */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  config: {} as { leftCopies?: { temporaryForks?: Record<string, object> } },
  execute: vi.fn(),
  guids: vi.fn(),
  write: vi.fn(),
}));

vi.mock('../../executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: h.execute }),
}));
vi.mock('../repo-mount-check.js', () => ({ listRepoGuids: h.guids }));
// A person asks: an AI hears that the words of the machine are for a person.
vi.mock('../../../utils/ai-asking.js', async (original) => ({
  ...(await original<object>()),
  isAiAsking: () => false,
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve(h.config),
    getEffectiveConfigName: () => 'main',
  },
}));
vi.mock('../../config/synced-write.js', () => ({ updateSyncedConfig: h.write }));

import { deleteTemporaryFork } from '../temporary-forks.js';

const GUID = 'g1';
const end = () => deleteTemporaryFork(GUID, { machine: 'src', datastore: '/data' });

describe('the end of a temporary copy', () => {
  beforeEach(() => {
    h.config = { leftCopies: { temporaryForks: { [GUID]: { machine: 'src' } } } };
    h.execute.mockReset().mockResolvedValue({ success: true, exitCode: 0 });
    h.guids.mockReset().mockResolvedValue(new Set([GUID]));
    h.write.mockReset().mockImplementation((_name: string, change: (c: object) => object) => {
      h.config = change(h.config);
      return Promise.resolve();
    });
  });

  it('is gone with its note, by the ID of the disk in its own datastore', async () => {
    expect(await end()).toEqual({ isGone: true });
    expect(h.config).toEqual({});
    expect(h.execute.mock.calls[0][0]).toMatchObject({
      ...{ machineName: 'src', datastore: '/data' },
      params: { repository: GUID, network_id: 0, now: true },
    });
  });

  it.each([
    ['refuses', () => Promise.resolve({ success: false, exitCode: 1, error: 'busy' }), 'busy'],
    ['does not answer', () => Promise.reject(new Error('no route')), 'no route'],
    [
      'is still at it',
      () => Promise.resolve({ success: true, exitCode: 0, state: 'running' }),
      'running',
    ],
  ])('stays with its note when the machine %s', async (_what, answer, reason) => {
    h.execute.mockImplementation(answer);
    expect(await end()).toEqual({ isGone: false, reason });
    expect(h.write).not.toHaveBeenCalled();
    // A machine that cannot say whether it has the disk counts as having it.
    h.guids.mockRejectedValue(new Error('no list'));
    expect(await end()).toEqual({ isGone: false, reason });
  });

  it('is gone when the delete failed and the machine has no such disk', async () => {
    h.execute.mockResolvedValue({ success: false, exitCode: 1, error: 'not there' });
    h.guids.mockResolvedValue(new Set());
    expect(await end()).toEqual({ isGone: true });
    expect(h.config).toEqual({});
  });

  it('is gone, with the reason why its note is not', async () => {
    h.write.mockRejectedValue(new Error('read-only'));
    expect(await end()).toEqual({ isGone: true, reason: 'read-only' });
  });
});
