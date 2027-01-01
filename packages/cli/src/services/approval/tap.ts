/**
 * The CLI's half of an approval tap (PLAN-cli-approval-tap D4, box AP4): a gated command raises an action request,
 * prints the approve URL, its QR code for a phone and the match code, polls with backoff until the approver decides on a second device,
 * and checks the receipt it redeems against the digest of the command in hand before anything is dispatched.
 *
 * A command the gate does not name raises nothing. A decline, an expiry or a receipt that does not admit this
 * command ends the run with a non-zero exit before the command runs. The receipt's `{challenge, nonce}` is the
 * same pair an in-tab tap seals, so a sealed run can carry it as its approval.
 *
 * A split enrollment (D8) also gets its PRF half back through the tap: the raise names an X25519 key only this
 * process holds (`prfSealKey`), the approve page seals the PRF half to it bound to the request id and the digest,
 * and only once the receipt admits the command in hand is that half held for the window (`holdPrfHalf`), in secure
 * storage beside the device half so the window outlives this process.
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
import {
  type CekHandoffBlob,
  cekHandoffDecrypt,
  type SealedApproval,
  toBase64,
} from '@rediacc/shared/config-crypto';
import { holdPrfHalf } from '../../adapters/remote-config-adapter.js';
import { t } from '../../i18n/index.js';
import { ERROR_CODES } from '../../types/errors.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { plainWords } from '../core/foreign-text.js';
import type {
  ActionRequestPoll,
  ActionRequestServer,
  RaisedActionRequest,
} from './action-request-client.js';
import { PRF_HOLD_MAX_MS } from './device-half-store.js';
import { withdrawnOnInterrupt } from './interrupt.js';
import { qrLinesFor } from './qr.js';

/** The first wait between two polls; the server admits one poll a second. */
export const TAP_POLL_FIRST_MS = 1_500;
/** The longest wait between two polls. */
export const TAP_POLL_MAX_MS = 5_000;

/** How long a PRF half is held when the approver's window is 0 (a tap per command): long enough for the command in hand. */
export const TAP_PRF_COMMAND_MS = 5 * 60_000;
/** The longest window a PRF half is held for, whatever the poll answers (the largest window choice, D5). */
export const TAP_PRF_MAX_MS = PRF_HOLD_MAX_MS;

/** The X25519 key pair the approve page seals a split enrollment's PRF half to, and the slot that half joins. */
export interface TapPrfSeal {
  storageKeyId: string;
  keyPair: CryptoKeyPair;
  /** The public key as base64 SPKI, sent on the raise as `prfSealKey`. */
  publicKey: string;
}

/** A fresh seal key pair for one tap of the enrollment under `storageKeyId`; the private key never leaves this process. */
export async function newTapPrfSeal(storageKeyId: string): Promise<TapPrfSeal> {
  const keyPair = (await crypto.subtle.generateKey({ name: 'X25519' }, false, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', keyPair.publicKey));
  return { storageKeyId, keyPair, publicKey: toBase64(spki) };
}

/** What a sealed PRF half is bound to: the request and the digest it approves, so it opens for no other tap. */
export function prfHalfBinding(requestId: string, digest: string): string {
  return `rdc-prf-half-v1|${requestId}|${digest}`;
}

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
  /** The QR code of the approve URL as lines for `write`; by default drawn when stderr is a terminal. */
  qr?: (url: string) => string[];
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  /** The config's step key (`deriveStepKey` of its content key): every value is hashed under it before it leaves. */
  stepKey: () => Promise<StepKey>;
  /** Present for a split enrollment: the key its PRF half comes back sealed to. */
  prfSeal?: TapPrfSeal;
}

/** What the wait for an answer needs. */
type TapWaitDeps = Pick<TapDeps, 'sleep' | 'now'> & {
  server: Pick<ActionRequestServer, 'poll' | 'withdraw'>;
};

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
    readonly reason: 'declined' | 'expired' | 'not-taken' | 'prf-half-unopened' | ReceiptRefusal,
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

/** The body of a raise without its kind: the step with every value hashed, its digest, and the words that the page draws. */
export async function raiseBodyOf(
  input: Pick<TapInput, 'entry' | 'run'> & { requester: Omit<TapRequester, 'kind'> },
  stepKey: StepKey,
  targetsOf: typeof summaryTargets = summaryTargets
) {
  // The digest is keyed (AP17, R7): every value of the run is hashed under the config's step key, so the step goes out with its structure readable and no value, and the account server recomputes the digest from it without the key and cannot confirm a guess at a weak secret.
  const run = {
    pathKey: input.entry.pathKey,
    params: input.run.params,
    positionals: input.run.positionals ?? {},
  };
  const digest = await runStepDigest(run, stepKey);
  const step = await hashedRaiseStep(run, stepKey);
  // The account server holds the drawn targets to the ones the wire step names (AP17 display ruling).
  const targets = targetsOf(input.entry, step);
  const { pollSecret, pollVerifier } = await newActionPollSecret();
  const body = {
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
  };
  return { body, digest, pollSecret };
}

/** Raise the request for a gated run and print where to approve it; answers the request and the poll secret. */
async function raiseFor(input: TapInput, deps: TapDeps, reasons: readonly string[]) {
  const { body, digest, pollSecret } = await raiseBodyOf(input, await deps.stepKey());
  const raised = await deps.server.raise({
    ...body,
    requesterKind: input.requester.kind,
    ...(deps.prfSeal ? { prfSealKey: deps.prfSeal.publicKey } : {}),
  });
  announceTap(raised, reasons, deps);
  return { request: raised.request, digest, pollSecret };
}

/** Print why a person is asked, where to approve, and the code that both sides show. */
export function announceTap(
  raised: RaisedActionRequest,
  reasons: readonly string[],
  deps: Pick<TapDeps, 'write' | 'qr'>
): void {
  deps.write(t('errors.approval.needsTap', { reasons: reasons.join(', ') }));
  // The link and the code are the words of the server, in the terminal of the person who decides by them.
  const url = plainWords(raised.approveUrl);
  deps.write(t('errors.approval.approveAt', { url }));
  const qr = deps.qr ?? ((link: string) => qrLinesFor(link, process.stderr));
  for (const line of qr(url)) deps.write(line);
  deps.write(t('errors.approval.matchCode', { code: plainWords(raised.request.matchCode) }));
}

/**
 * One poll; null while the request waits (or the poll came too fast), the answer once it is decided. The wait is
 * bounded by the request's expiry whatever the poll answered: a server that keeps answering 429, or `pending`, past
 * it ends the wait as expired, and so does an expiry that does not parse.
 */
async function pollOnce(
  deps: TapWaitDeps,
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

/** Throws the refusal of a request that was declined, or that ran out. */
function assertNotRefused(answer: ActionRequestPoll, requestId: string): void {
  if (answer.status === 'declined') {
    // The server names a decline made from the push notification (R6, AP16), which the approver did on a device
    // that never opened the printed link.
    const fromNotification = (answer as { declinedVia?: string }).declinedVia === 'link';
    throw new TapRefusedError(
      'declined',
      t(fromNotification ? 'errors.approval.declinedFromNotification' : 'errors.approval.declined'),
      requestId
    );
  }
  if (answer.status === 'expired') {
    throw new TapRefusedError('expired', t('errors.approval.expired'), requestId);
  }
}

/** The checked receipt of an approved request, or the refusal of a receipt for another run. */
async function receiptOf(
  answer: ActionRequestPoll,
  expected: {
    requestId: string;
    digest: string;
    requesterId: string;
    now: number;
  }
): Promise<TapReceipt> {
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

/** The hold for a window of `minutes`: a per-command setting (0) or an unreadable one holds for the command in hand. */
function prfHoldMs(minutes: unknown): number {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
    return TAP_PRF_COMMAND_MS;
  }
  return Math.min(minutes * 60_000, TAP_PRF_MAX_MS);
}

/**
 * Hold the PRF half a checked receipt brought, opened with this process's seal key under the request's binding.
 * Nothing sealed holds nothing (the key opening then fails closed on its own); a half that does not open for this
 * request is refused. The opened bytes are zeroed once held.
 */
async function holdRefreshedPrf(
  answer: ActionRequestPoll,
  seal: TapPrfSeal | undefined,
  tap: TapReceipt,
  now: number
): Promise<void> {
  if (!seal || answer.sealedPrfHalf === undefined) return;
  let half: Uint8Array;
  try {
    half = await cekHandoffDecrypt(
      answer.sealedPrfHalf as CekHandoffBlob,
      seal.keyPair.privateKey,
      prfHalfBinding(tap.requestId, tap.digest)
    );
  } catch {
    throw new TapRefusedError(
      'prf-half-unopened',
      t('errors.approval.receiptRefused', { reason: 'prf-half-unopened' }),
      tap.requestId
    );
  }
  try {
    await holdPrfHalf(seal.storageKeyId, toBase64(half), prfHoldMs(answer.windowMinutes), now);
  } finally {
    half.fill(0);
  }
}

/**
 * The answer to a raised request once it is no longer pending; TapRefusedError for a decline and an expiry. Ctrl-C takes the
 * request back before the command ends.
 */
export function awaitDecision(
  request: { id: string; expiresAt: string },
  pollSecret: string,
  deps: TapWaitDeps
): Promise<ActionRequestPoll> {
  return withdrawnOnInterrupt(
    () => deps.server.withdraw(request.id, pollSecret),
    () => pollUntilDecided(request, pollSecret, deps)
  );
}

async function pollUntilDecided(
  request: { id: string; expiresAt: string },
  pollSecret: string,
  deps: TapWaitDeps
): Promise<ActionRequestPoll> {
  let delay = TAP_POLL_FIRST_MS;
  for (;;) {
    await deps.sleep(delay);
    delay = nextTapDelay(delay);
    const answer = await pollOnce(deps, request, pollSecret);
    if (!answer) continue;
    assertNotRefused(answer, request.id);
    return answer;
  }
}

/** Poll a raised request until the person decides: its checked receipt, or a TapRefusedError. */
export async function awaitTap(
  raised: {
    request: { id: string; expiresAt: string };
    digest: string;
    pollSecret: string;
    requesterId: string;
  },
  deps: TapWaitDeps
): Promise<{ answer: ActionRequestPoll; tap: TapReceipt; now: number }> {
  const { request, digest, pollSecret, requesterId } = raised;
  const answer = await awaitDecision(request, pollSecret, deps);
  const now = deps.now();
  const tap = await receiptOf(answer, { requestId: request.id, digest, requesterId, now });
  return { answer, tap, now };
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
  const requesterId = input.requester.id;
  const { answer, tap, now } = await awaitTap({ request, digest, pollSecret, requesterId }, deps);
  await holdRefreshedPrf(answer, deps.prfSeal, tap, now);
  return tap;
}
