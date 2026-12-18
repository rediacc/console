import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockFetch = vi.hoisted(() => vi.fn());
vi.mock('../../services/account/account-client.js', () => ({ accountServerFetch: mockFetch }));

import { postVerification, VERIFICATION_POST_ATTEMPTS } from '../backup-verification.js';

const SNAPSHOT = '20261218T020358Z-9173b98ccc410fad';
const ANSWER = {
  snapshotId: SNAPSHOT,
  verificationState: 'proven',
  verificationLevel: 'restore-test',
  verifiedAt: '2026-12-18T10:00:00.000Z',
};

function failure(status: number, code?: string): Error {
  return Object.assign(new Error(`HTTP ${status}`), { status, code });
}

const noWait = async () => {};

describe('postVerification', () => {
  // A block body: mockReset returns the mock, and a function returned by beforeEach runs as a teardown.
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('repeats the post after a 504 deadline answer, since the server records it idempotently', async () => {
    mockFetch.mockRejectedValueOnce(failure(504, 'ACCOUNT_DEADLINE')).mockResolvedValueOnce(ANSWER);
    const answer = await postVerification(SNAPSHOT, 'restore-test', 'proven', { sleep: noWait });
    expect(answer).toEqual(ANSWER);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    for (const call of mockFetch.mock.calls) {
      expect(call[0]).toBe(
        `/account/api/v1/backups/snapshots/${encodeURIComponent(SNAPSHOT)}/verification`
      );
      expect(call[1]).toEqual({
        method: 'POST',
        body: { level: 'restore-test', status: 'proven' },
      });
    }
  });

  it('gives up after the last attempt and throws the server error', async () => {
    mockFetch.mockImplementation(async () => {
      throw failure(503);
    });
    const error = await postVerification(SNAPSHOT, 'test-open', 'failed', {
      sleep: noWait,
    }).catch((e: unknown) => e);
    expect((error as { status?: number }).status).toBe(503);
    expect(mockFetch.mock.calls.length).toBe(VERIFICATION_POST_ATTEMPTS);
  });

  it('never repeats a 4xx refusal (control)', async () => {
    mockFetch.mockImplementation(async () => {
      throw failure(404, 'NOT_FOUND');
    });
    const error = await postVerification(SNAPSHOT, 'test-open', 'proven', {
      sleep: noWait,
    }).catch((e: unknown) => e);
    expect((error as { status?: number }).status).toBe(404);
    expect(mockFetch.mock.calls.length).toBe(1);
  });
});
