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

describe('postVerification', () => {
  // A block body: mockReset returns the mock, and a function returned by beforeEach runs as a teardown.
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('repeats the post after a 504 deadline answer, since the server records it idempotently', async () => {
    mockFetch.mockRejectedValueOnce(failure(504, 'ACCOUNT_DEADLINE')).mockResolvedValueOnce(ANSWER);
    const answer = await postVerification(SNAPSHOT, 'restore-test', 'proven', {
      sleep: async () => {},
    });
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
      sleep: async () => {},
    }).catch((e: unknown) => e);
    expect((error as { status?: number }).status).toBe(503);
    expect(mockFetch.mock.calls.length).toBe(VERIFICATION_POST_ATTEMPTS);
  });

  it('never repeats a 4xx refusal (control)', async () => {
    mockFetch.mockImplementation(async () => {
      throw failure(404, 'NOT_FOUND');
    });
    const error = await postVerification(SNAPSHOT, 'test-open', 'proven', {
      sleep: async () => {},
    }).catch((e: unknown) => e);
    expect((error as { status?: number }).status).toBe(404);
    expect(mockFetch.mock.calls.length).toBe(1);
  });

  it('waits 2 s then 4 s between the attempts', async () => {
    mockFetch.mockImplementation(async () => {
      throw failure(503);
    });
    const sleep = vi.fn(async (_ms: number) => {});
    await postVerification(SNAPSHOT, 'test-open', 'proven', { sleep }).catch(() => undefined);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([2000, 4000]);
  });

  it('repeats a network failure that carries no status', async () => {
    const lost = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
    mockFetch.mockRejectedValueOnce(lost).mockResolvedValueOnce(ANSWER);
    const sleep = vi.fn(async (_ms: number) => {});
    expect(await postVerification(SNAPSHOT, 'test-open', 'proven', { sleep })).toEqual(ANSWER);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([2000]);
  });

  it('repeats a timeout that carries no status', async () => {
    const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    mockFetch.mockRejectedValueOnce(timeout).mockResolvedValueOnce(ANSWER);
    await postVerification(SNAPSHOT, 'test-open', 'proven', { sleep: async () => {} });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('repeats a bare fetch TypeError with no cause code, by its message alone', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce(ANSWER);
    const sleep = vi.fn(async (_ms: number) => {});
    expect(await postVerification(SNAPSHOT, 'test-open', 'proven', { sleep })).toEqual(ANSWER);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([2000]);
  });

  it('repeats an AbortError that carries no status', async () => {
    const aborted = Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
    mockFetch.mockRejectedValueOnce(aborted).mockResolvedValueOnce(ANSWER);
    const sleep = vi.fn(async (_ms: number) => {});
    expect(await postVerification(SNAPSHOT, 'test-open', 'proven', { sleep })).toEqual(ANSWER);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([2000]);
  });

  it('throws a TypeError with another message at once, with no wait (control)', async () => {
    const bad = new TypeError('Invalid URL');
    mockFetch.mockImplementation(async () => {
      throw bad;
    });
    const sleep = vi.fn(async (_ms: number) => {});
    const error = await postVerification(SNAPSHOT, 'test-open', 'proven', { sleep }).catch(
      (e: unknown) => e
    );
    expect(error).toBe(bad);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('throws a local error with no status at once, with no wait', async () => {
    const local = new Error('config is missing the account server');
    mockFetch.mockImplementation(async () => {
      throw local;
    });
    const sleep = vi.fn(async (_ms: number) => {});
    const error = await postVerification(SNAPSHOT, 'test-open', 'proven', { sleep }).catch(
      (e: unknown) => e
    );
    expect(error).toBe(local);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});
