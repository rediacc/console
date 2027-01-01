/**
 * What the command route does with a run that came with a pass (relayed-pass.ts, relayed-runs.ts): it names the run, sends a
 * repeat to the first one, and redeems the approval once everything else has been judged.
 */

import { notRelayedReason, relayedRunDigest } from '@rediacc/shared/approval';
import type { Context } from 'hono';
import { streamText } from 'hono/streaming';
import { t } from '../../i18n/index.js';
import { PASS_REFUSED_CODE, PASSKEY_REQUIRED_CODE } from '../../types/errors.js';
import { statusFor } from './error-status.js';
import { type RedeemPass, type RelayedRun, redeemPass } from './relayed-pass.js';
import { type RelayedSending, RunLines } from './relayed-runs.js';
import { sealedContextOf } from './sealed-channel.js';
import type { SessionPrincipal } from './sessions.js';

/**
 * The run of a request with a pass, a refusal, or undefined when there is no pass that counts. A run that calls itself an
 * agent's has none: its approval is left as it is.
 */
export async function relayedRunOf(
  c: Context,
  request: {
    pathKey: string;
    requestId?: string;
    agent?: boolean;
    confirmedQuestion?: string;
  },
  principal: SessionPrincipal,
  mode: 'container' | 'daemon'
): Promise<RelayedRun | Response | undefined> {
  const { pass, stepDigest } = sealedContextOf(c.req.raw) ?? {};
  if (!pass || !stepDigest || request.agent === true) return undefined;
  const reason = notRelayedReason(request.pathKey);
  if (reason !== null) {
    const error = t('errors.approval.notOverProxy', { command: request.pathKey, reason });
    return c.json({ error, code: PASS_REFUSED_CODE }, 403);
  }
  const { requestId = '', confirmedQuestion } = request;
  let digest: string;
  try {
    digest = await relayedRunDigest(stepDigest, requestId, confirmedQuestion);
  } catch (error) {
    return c.json({ error: (error as Error).message, code: PASS_REFUSED_CODE }, 400);
  }
  const daemon = mode === 'daemon';
  return { pass, digest, runRequestId: requestId, principal, ...(daemon ? { daemon } : {}) };
}

/** The answer to a repeat: what the first sending got, and what it still gets. */
export async function attached(c: Context, sending: RelayedSending): Promise<Response> {
  const outcome = await sending.outcome;
  if (!(outcome instanceof RunLines)) {
    return Response.json(outcome.body, { status: outcome.status });
  }
  return streamText(c, (stream) => outcome.follow((line) => stream.write(line)));
}

/** Tell the repeats of a run that it was refused. A run that started has settled already, and this changes nothing. */
export async function refusedOf(
  sending: RelayedSending | undefined,
  answer: Response
): Promise<void> {
  if (!sending || sending.isStarted) return;
  sending.refused({ status: answer.status, body: await answer.clone().json() });
}

/**
 * Redeem the approval, once, and judge the run again with it. Answers the refusal, or undefined when the run may start. Nothing
 * has been changed up to here, and the refusal says so.
 */
export async function redeemFor(
  c: Context,
  sending: RelayedSending,
  judge: () => void,
  redeem: RedeemPass = redeemPass
): Promise<Response | undefined> {
  const sealed = sealedContextOf(c.req.raw);
  sending.redeeming();
  if (!sealed || !(await redeem(sending.run))) {
    return c.json({ error: t('errors.approval.passRefused'), code: PASS_REFUSED_CODE }, 403);
  }
  sealed.approved = true;
  sealed.admittedBy = 'passkey';
  try {
    judge();
    return undefined;
  } catch (error) {
    const { status, message, code } = statusFor(error);
    const spent = `${message} ${t('errors.approval.passSpent')}`;
    return c.json(
      { error: spent, code: code === PASSKEY_REQUIRED_CODE ? PASS_REFUSED_CODE : code },
      status
    );
  }
}
