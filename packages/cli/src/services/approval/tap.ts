/**
 * The CLI's half of an approval tap (PLAN-cli-approval-tap D4, box AP4): a gated command raises an action request,
 * prints the approve URL and the match code, polls with backoff until the approver decides on a second device,
 * and checks the receipt it redeems against the digest of the command in hand before anything is dispatched.
 *
 * A command the gate does not name raises nothing. A decline, an expiry or a receipt that does not admit this
 * command ends the run with a non-zero exit before the command runs. The receipt's `{challenge, nonce}` is the
 * same pair an in-tab tap seals, so a sealed run can carry it as its approval.
 */

import type { StepKey } from '@rediacc/shared/advisory';
import {
  type ActionReceipt,
  checkActionReceipt,
  type GatedEntry,
  type GatedRun,
  gateReasons,
  hashedRaiseStep,
  newActionPollSecret,
  type ReceiptRefusal,
  type RequesterKind,
  runStepDigest,
  summaryCommandLine,
  summaryTargets,
} from '@rediacc/shared/approval';
import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { SealedApproval } from '@rediacc/shared/config-crypto';
import { t } from '../../i18n/index.js';
import { ERROR_CODES } from '../../types/errors.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import type { ActionRequestPoll, ActionRequestServer } from './action-request-client.js';

/** The first wait between two polls; the server admits one poll a second. */
export const TAP_POLL_FIRST_MS = 1_500;
/** The longest wait between two polls. */
export const TAP_POLL_MAX_MS = 5_000;

/** Who raises: the requester kind, its id (the device), and the labels the approve page shows. */
export interface TapRequester {
  kind: RequesterKind;
  id: string;
  label: string;
  deviceLabel: string | null;
}

export interface TapInput {
  entry: GatedEntry & ContractCommand;
  run: GatedRun;
  requester: TapRequester;
}

export interface TapDeps {
  server: ActionRequestServer;
  /** Where the URL and the match code are printed (stderr in the CLI). */
  write: (line: string) => void;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  /** The config's step key (`deriveStepKey` of its content key): every value is hashed under it before it leaves. */
  stepKey: () => Promise<StepKey>;
}

/** A redeemed receipt that admits the command in hand, and the approval a sealed run carries. */
export interface TapReceipt {
  requestId: string;
  digest: string;
  receipt: ActionReceipt;
  approval: SealedApproval;
}

/** A tap that ended without a receipt for this command: declined, expired, or a receipt that does not admit it. */
export class TapRefusedError extends CliExitError {
  constructor(
    readonly reason: 'declined' | 'expired' | ReceiptRefusal,
    message: string,
    requestId: string
  ) {
    super(ERROR_CODES.PERMISSION_DENIED, message, {
      details: [`APPROVAL_${reason.toUpperCase().replaceAll('-', '_')}`, `request ${requestId}`],
    });
    this.name = 'TapRefusedError';
  }
}

/** The next wait after `ms`: one and a half times longer, up to the ceiling. */
export function nextTapDelay(ms: number): number {
  return Math.min(Math.round(ms * 1.5), TAP_POLL_MAX_MS);
}

function isTooFast(error: unknown): boolean {
  return (error as { status?: number } | null)?.status === 429;
}

/** Raise the request for a gated run and print where to approve it; answers the request and the poll secret. */
async function raiseFor(input: TapInput, deps: TapDeps, reasons: readonly string[]) {
  // The digest is keyed (AP17, R7): every value of the run is hashed under the config's step key, so the step goes out with its structure readable and no value, and the account server recomputes the digest from it without the key and cannot confirm a guess at a weak secret.
  const run = {
    pathKey: input.entry.pathKey,
    params: input.run.params,
    positionals: input.run.positionals ?? {},
  };
  const stepKey = await deps.stepKey();
  const digest = await runStepDigest(run, stepKey);
  const step = await hashedRaiseStep(run, stepKey);
  // The account server holds the drawn targets to the ones the wire step names (AP17 display ruling).
  const targets = summaryTargets(input.entry, step);
  const { pollSecret, pollVerifier } = await newActionPollSecret();
  const raised = await deps.server.raise({
    requesterKind: input.requester.kind,
    requesterId: input.requester.id,
    step,
    stepDigest: digest,
    summary: {
      command: summaryCommandLine(input.entry, step),
      machine: targets.machine,
      repo: targets.repo,
      grand: targets.grand,
      requesterLabel: input.requester.label,
      deviceLabel: input.requester.deviceLabel,
    },
    pollVerifier,
  });
  deps.write(t('errors.approval.needsTap', { reasons: reasons.join(', ') }));
  deps.write(t('errors.approval.approveAt', { url: raised.approveUrl }));
  deps.write(t('errors.approval.matchCode', { code: raised.request.matchCode }));
  return { request: raised.request, digest, pollSecret };
}

/**
 * One poll; null while the request waits (or the poll came too fast), the answer once it is decided. The wait is
 * bounded by the request's expiry whatever the poll answered: a server that keeps answering 429, or `pending`, past
 * it ends the wait as expired, and so does an expiry that does not parse.
 */
async function pollOnce(
  deps: TapDeps,
  request: { id: string; expiresAt: string },
  pollSecret: string
): Promise<ActionRequestPoll | null> {
  let answer: ActionRequestPoll | null;
  try {
    answer = await deps.server.poll(request.id, pollSecret);
  } catch (error) {
    if (!isTooFast(error)) throw error;
    answer = null;
  }
  if (answer && answer.status !== 'pending') return answer;
  if (!(deps.now() <= Date.parse(request.expiresAt) + TAP_POLL_MAX_MS)) {
    throw new TapRefusedError('expired', t('errors.approval.expired'), request.id);
  }
  return null;
}

/** The checked receipt of a decided request, or the refusal of a decline, an expiry or a receipt for another run. */
async function receiptOf(
  answer: ActionRequestPoll,
  expected: {
    requestId: string;
    digest: string;
    requesterId: string;
    now: number;
  }
): Promise<TapReceipt> {
  if (answer.status === 'declined') {
    throw new TapRefusedError('declined', t('errors.approval.declined'), expected.requestId);
  }
  if (answer.status === 'expired') {
    throw new TapRefusedError('expired', t('errors.approval.expired'), expected.requestId);
  }
  const checked = await checkActionReceipt(answer.receipt, expected);
  if (!checked.ok) {
    throw new TapRefusedError(
      checked.reason,
      t('errors.approval.receiptRefused', { reason: checked.reason }),
      expected.requestId
    );
  }
  return {
    requestId: expected.requestId,
    digest: expected.digest,
    receipt: answer.receipt as ActionReceipt,
    approval: checked.approval,
  };
}

/**
 * Ask the approver for one tap on a gated command and wait for it. Answers null for a command the gate does not
 * name (nothing is raised); otherwise the checked receipt. Throws TapRefusedError on a decline, an expiry, or a
 * receipt that does not admit this exact command for this requester.
 */
export async function requestTap(input: TapInput, deps: TapDeps): Promise<TapReceipt | null> {
  const reasons = gateReasons(input.entry, input.run);
  if (reasons.length === 0) return null;
  const { request, digest, pollSecret } = await raiseFor(input, deps, reasons);
  let delay = TAP_POLL_FIRST_MS;
  for (;;) {
    await deps.sleep(delay);
    delay = nextTapDelay(delay);
    const answer = await pollOnce(deps, request, pollSecret);
    if (answer) {
      return receiptOf(answer, {
        requestId: request.id,
        digest,
        requesterId: input.requester.id,
        now: deps.now(),
      });
    }
  }
}
