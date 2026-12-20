/**
 * Recording a passphrase-holder's verdict on a stored snapshot
 * (`POST /backups/snapshots/:id/verification`), shared by `backup check` and
 * `backup verify --restore-test`. Only the CLI can post it: the machine's
 * scheduled unit holds no passphrase, so only a run from here proves one opens.
 */

import { accountServerFetch } from '../services/account/account-client.js';

export type VerificationLevel = 'test-open' | 'restore-test';

/** The route's answer. `verificationState` is what the SERVER now holds, which is not always what was posted. */
export interface VerificationAnswer {
  snapshotId: string;
  verificationState: string;
  verificationLevel: string | null;
  verifiedAt: string | null;
}

/** How many times a verdict is posted before its server error is reported. */
export const VERIFICATION_POST_ATTEMPTS = 3;

/** The wait before attempt n+1 (n counts from 1). */
const RETRY_BASE_MS = 2_000;

const NETWORK_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'UND_ERR_SOCKET',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
]);

/** A lost connection or a timeout: a fetch TypeError ("fetch failed"), a timeout/abort, or a socket error code. */
function isNetworkFailure(error: unknown): boolean {
  const e = error as { name?: unknown; message?: unknown; code?: unknown; cause?: unknown } | null;
  if (e === null || typeof e !== 'object') return false;
  if (e.name === 'TimeoutError' || e.name === 'AbortError') return true;
  if (typeof e.code === 'string' && NETWORK_CODES.has(e.code)) return true;
  const cause = e.cause as { code?: unknown } | null | undefined;
  if (typeof cause?.code === 'string' && NETWORK_CODES.has(cause.code)) return true;
  return e.name === 'TypeError' && e.message === 'fetch failed';
}

/** A 5xx (the request deadline's 504 included), or no status and a network failure (the request never landed). */
function isRetryable(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  if (typeof status === 'number') return status >= 500;
  return isNetworkFailure(error);
}

/**
 * Post a verdict. A 200 can answer `failed` for a `proven` post, so callers read `verificationState` and never echo what they sent.
 *
 * The verdict closes a restore test that can run for twenty minutes, so a server error does not lose
 * it: the post is repeated on a 5xx or on a network failure with no status (a lost connection, a
 * timeout or abort), which is safe because the server records a repeat of the same
 * verdict as the same state and never lets a weaker proof replace a stronger one. A 4xx is a refusal,
 * and any other error without a status (a config or validation failure) is thrown at once.
 */
export async function postVerification(
  snapshotId: string,
  level: VerificationLevel,
  status: 'proven' | 'failed',
  options: { sleep?: (ms: number) => Promise<void> } = {}
): Promise<VerificationAnswer> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let attempt = 1; ; attempt++) {
    try {
      return await accountServerFetch<VerificationAnswer>(
        `/account/api/v1/backups/snapshots/${encodeURIComponent(snapshotId)}/verification`,
        { method: 'POST', body: { level, status } }
      );
    } catch (error) {
      if (attempt >= VERIFICATION_POST_ATTEMPTS || !isRetryable(error)) throw error;
      await sleep(RETRY_BASE_MS * attempt);
    }
  }
}
