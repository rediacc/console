/**
 * Requests that delete backups by hand, or keep them for a shorter time (PLAN-own-storage-cleanup CU4, Design 8).
 *
 * The account server decides which of them needs a person: it refuses such a request with the step to raise. That step is
 * raised as an action request, the link and the match code go to stderr, and once the person approved with the passkey the same
 * request goes out once more with the receipt. A script waits in the same way, since its person can approve on any device.
 * The receipt is sent to the account server and shown to nobody, an agent included.
 *
 * Nothing is repeated beyond that: a decline, an expiry and a receipt that the server does not take each end the command.
 */

import { hostname } from 'node:os';
import {
  BACKUP_DELETE_APPROVAL_REFUSED,
  BACKUP_DELETE_APPROVAL_REQUIRED,
  DigestStepSchema,
  isBackupDeletePath,
  KEY_CHANGE_RECEIPT_HEADER,
  newActionPollSecret,
  summaryCommandLine,
} from '@rediacc/shared/approval';
import { t } from '../../i18n/index.js';
import type { TapDeps } from '../approval/tap.js';
import { writeStderr } from '../core/request-context.js';
import {
  type AccountFetchError,
  type AccountFetchOptions,
  accountServerFetch,
  fetchServerInfo,
} from './account-client.js';
import { getSubscriptionTokenState } from './subscription-auth.js';

type Seam = Pick<TapDeps, 'write' | 'qr' | 'sleep' | 'now'>;

let seam: Seam = {
  write: (line) => writeStderr(`${line}\n`),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
};

/** Replace the terminal and the clock (tests); answers the previous ones. */
export function setDeleteApprovalSeam(next: Seam): Seam {
  const previous = seam;
  seam = next;
  return previous;
}

/**
 * Whether the account server asks for the passkey before a delete of backups, so that rdc leaves its own question out. One that
 * does not say so counts as one that does not ask, and so does one that cannot be read: rather asked twice than not at all.
 */
export async function accountAsksForDeletes(): Promise<boolean> {
  const account = getSubscriptionTokenState();
  if (account.kind !== 'ready') return false;
  try {
    return (await fetchServerInfo(account.serverUrl)).asksPasskeyForBackupDeletes === true;
  } catch {
    return false;
  }
}

/** The step the server wants approved, or undefined for any other error and for a step that is no delete of backups. */
function askedStep(error: unknown) {
  const { code, details } = (error ?? {}) as Partial<AccountFetchError>;
  if (code !== BACKUP_DELETE_APPROVAL_REQUIRED) return undefined;
  const step = DigestStepSchema.safeParse(details?.step);
  const stepDigest = details?.stepDigest;
  if (!step.success || typeof stepDigest !== 'string') return undefined;
  return isBackupDeletePath(step.data.pathKey) ? { step: step.data, stepDigest } : undefined;
}

/** A line for the person who is about to get a link, on the stream of the link. */
export const sayBeforeAsking = (line: string): void => seam.write(line);

/** Raise the step, wait for the person, and answer the id of the request and its receipt as the header carries it. */
async function approvedReceipt({ step, stepDigest }: NonNullable<ReturnType<typeof askedStep>>) {
  const { announceTap, awaitTap } = await import('../approval/tap.js');
  const { accountActionRequestServer } = await import('../approval/action-request-client.js');
  const server = accountActionRequestServer();
  const deviceLabel = hostname();
  const requesterId = `backups@${deviceLabel}`.slice(0, 200);
  const { pollSecret, pollVerifier } = await newActionPollSecret();
  const raised = await server.raise({
    requesterKind: 'cli',
    requesterId,
    step,
    stepDigest,
    summary: {
      command: summaryCommandLine(undefined, step),
      machine: null,
      repo: null,
      grand: false,
      requesterLabel: deviceLabel,
      deviceLabel,
    },
    pollVerifier,
  });
  const deletes = / (delete|purge)$/.test(step.pathKey);
  announceTap(raised, [deletes ? 'delete' : 'destructive'], seam);
  const { tap } = await awaitTap(
    { request: raised.request, digest: stepDigest, pollSecret, requesterId },
    { ...seam, server }
  );
  const header = Buffer.from(JSON.stringify(tap.receipt)).toString('base64url');
  return { requestId: tap.requestId, header };
}

/** `accountServerFetch` for a request that deletes backups or shortens how long they are kept. `onAsk` runs before a person is asked. */
export async function fetchWithDeleteApproval<T>(
  path: string,
  options: AccountFetchOptions,
  onAsk?: () => void
): Promise<T> {
  let asked: ReturnType<typeof askedStep>;
  try {
    return await accountServerFetch<T>(path, options);
  } catch (error) {
    asked = askedStep(error);
    if (!asked) throw error;
  }
  onAsk?.();
  const { requestId, header } = await approvedReceipt(asked);
  try {
    const headers = { ...options.headers, [KEY_CHANGE_RECEIPT_HEADER]: header };
    return await accountServerFetch<T>(path, { ...options, headers });
  } catch (error) {
    const { code, details } = error as Partial<AccountFetchError>;
    if (code !== BACKUP_DELETE_APPROVAL_REFUSED && code !== BACKUP_DELETE_APPROVAL_REQUIRED) {
      throw error;
    }
    const { TapRefusedError } = await import('../approval/tap.js');
    const reason = typeof details?.reason === 'string' ? details.reason : 'missing';
    throw new TapRefusedError(
      'not-taken',
      t('errors.approval.receiptRefused', { reason }),
      requestId
    );
  }
}
