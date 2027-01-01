/**
 * The passkey of a run that a terminal sent: rdc hands over the approved request and its poll secret inside the sealed frame, and
 * this service redeems it at the account server for the run that it opened. One try with a deadline, and only a receipt that fits
 * counts: a refusal, a time-out and an answer that cannot be read are all no passkey.
 */

import { checkRelayedReceipt } from '@rediacc/shared/approval';
import type { SealedPass } from '@rediacc/shared/config-crypto';
import { accountServerFetch } from '../account/account-client.js';
import { withExecutorPrincipal } from '../account/executor-principal.js';
import { ACTION_REQUESTS_PATH } from '../approval/action-request-client.js';
import type { SessionPrincipal } from './sessions.js';

/** How long the account server has to answer. After it the run is not let in. */
export const REDEEM_TIMEOUT_MS = 5_000;

export interface RelayedRun {
  pass: SealedPass;
  /** `relayedRunDigest` of the request that this service opened. */
  digest: string;
  runRequestId: string;
  /** Who the bearer belongs to, as this service looked it up, never as the frame says. */
  principal: SessionPrincipal;
  /** The service runs at a customer and reaches the account server itself. */
  daemon?: boolean;
}

export type RedeemPass = (run: RelayedRun) => Promise<boolean>;

/** Whether the pass lets exactly this run in. It uses the approval up, whatever becomes of the run. */
export async function redeemPass(
  { pass, digest, runRequestId, principal, daemon }: RelayedRun,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  const { userId, orgId } = principal;
  const signal = AbortSignal.timeout(REDEEM_TIMEOUT_MS);
  try {
    const answer = await withExecutorPrincipal(
      { tokenId: principal.tokenId, ...(daemon ? { sealed: true } : {}) },
      () =>
        accountServerFetch<{ status?: unknown; receipt?: unknown }>(
          `${ACTION_REQUESTS_PATH}/${pass.requestId}/poll`,
          {
            method: 'POST',
            body: { pollSecret: pass.pollSecret, expected: { digest, userId, orgId } },
            fetchImpl: (input, init) => fetchImpl(input, { ...init, signal }),
          }
        )
    );
    if (answer.status !== 'consumed') return false;
    const now = Date.now();
    return (await checkRelayedReceipt(answer.receipt, { digest, userId, orgId, runRequestId, now }))
      .ok;
  } catch {
    return false;
  }
}
