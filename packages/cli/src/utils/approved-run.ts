/**
 * What a served request has to bring for a step that a policy alone does not open: the passkey of a person for this exact run,
 * over the sealed channel. The route that takes the request proves it (services/core/request-context.ts `RequestProof`).
 */

import { t } from '../i18n/index.js';
import {
  type CommandRequestContext,
  currentRequestContext,
} from '../services/core/request-context.js';
import { PASSKEY_REQUIRED_CODE } from '../types/errors.js';
import type { CliExitError } from './cli-exit-error.js';
import { personOnly } from './person-only.js';

/** Whether a person approved exactly this served request with the passkey. */
export const isApprovedRun = ({ proof }: Pick<CommandRequestContext, 'proof'>): boolean =>
  proof?.sealed === true && proof.approved;

/**
 * Whether a passkey for exactly this run would let it in: the request came sealed, its caller is known as no AI, and nobody
 * approved it yet.
 */
export const passkeyWouldHelp = ({
  agent,
  proof,
}: Pick<CommandRequestContext, 'agent' | 'proof'>): boolean =>
  agent === false && proof?.sealed === true && !proof.approved;

/**
 * The refusal of a served request that lacks the passkey. It has the code PASSKEY_REQUIRED only where that would help
 * ({@link passkeyWouldHelp}). Otherwise it is refused with `code`.
 */
export function withoutPasskey(
  request: Pick<CommandRequestContext, 'agent' | 'proof'>,
  message: string,
  code?: string
): CliExitError {
  return personOnly(message, { code: passkeyWouldHelp(request) ? PASSKEY_REQUIRED_CODE : code });
}

/**
 * Refuse a served request whose `options` give an app more reach than it was made with, unless it was approved with the passkey.
 * That holds for a copy as well, and for an AI whose run a person approved. An empty list asks for nothing. At a terminal it says
 * nothing: the rules there are those of the command.
 *
 * Counted: `repo privilege grant --root` and `--path`, a device of `repo gpu grant`, and the options that `wideningOptions`
 * (commands/repo-policy-egress.ts) names. Not counted: `--workers run` and `--lineage`, which no served request may say at all;
 * sizes, memory and limits, which share out the server and open nothing; ports, an exposed editor and a published app, which
 * decide who reaches the app and not what it reaches; what takes a right away; and `repo promote`, which has its own guard.
 */
export function assertReachApproved(repository: string, options: readonly string[]): void {
  const request = currentRequestContext();
  if (request === undefined || options.length === 0 || isApprovedRun(request)) return;
  const words = { repository, options: options.join(', ') };
  throw withoutPasskey(request, t('errors.approval.reachNeedsPasskey', words));
}
