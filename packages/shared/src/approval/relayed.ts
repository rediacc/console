/**
 * A relayed request: the approval of a command that rdc sends to a command service, which carries it out. It is an action request
 * (request.ts) with three differences: the passkey signs one sending of the command and not the command alone, the page has
 * to show the command in full, and the command service redeems it, not the one who asked.
 */
import { type DigestStep, isHashedStepValue, sha256Hex } from '../advisory/step-digest.js';
import { getCommand } from '../cli-contract/index.js';
import type { ContractCommand } from '../cli-contract/types.js';
import { LOWER_CASE_UUID } from '../config-crypto/constants.js';
import {
  checkReceipt,
  isSecretStepValue,
  judgeRaise,
  RaiseFields,
  type ReceiptCheck,
  type RelayedExpectation,
  RunRequestIdSchema,
  readableStepSlots,
  StepDigestSchema,
  summaryTargets,
} from './request.js';

const RELAYED_RUN_DOMAIN = 'rediacc-relayed-run-v1';

/**
 * The digest of one run that a command service carries out for a terminal: lower-case hex SHA-256 over the label, the step digest
 * ({@link runStepDigest}) and the request id of the run, one newline between them and none at the end. A yes to it
 * counts for that one sending of the command and not for the same command later. Any other form is refused, not hashed.
 */
export async function relayedRunDigest(stepDigest: string, runRequestId: string): Promise<string> {
  if (!StepDigestSchema.safeParse(stepDigest).success) {
    throw new TypeError('A relayed run needs a step digest of 64 lower-case hex characters');
  }
  if (!LOWER_CASE_UUID.test(runRequestId)) {
    throw new TypeError('A relayed run needs a request id that is a lower-case UUID');
  }
  return await sha256Hex(
    new TextEncoder().encode([RELAYED_RUN_DOMAIN, stepDigest, runRequestId].join('\n'))
  );
}

/**
 * The targets of a run that a command service carries out: those of {@link summaryTargets}, and the machine that a command on a whole
 * server names as its argument (`machine prune web-1`).
 */
export function relayedTargets(
  entry: ContractCommand | undefined,
  step: DigestStep
): ReturnType<typeof summaryTargets> {
  const targets = summaryTargets(entry, step);
  if (targets.machine !== null) return targets;
  const { positionals } = readableStepSlots(step);
  const named = (entry?.positionals ?? [])
    .filter(({ kind }) => kind === 'machine')
    .map(({ name }) => positionals[name])
    .find((value) => typeof value === 'string' && value !== '');
  return { ...targets, machine: typeof named === 'string' ? named : null };
}

/**
 * Why the approve page cannot say in full what a relayed run does, or null when it can: a value that it would draw as
 * {@link MASKED} and that the contract does not declare a secret (the command of `repo exec`, a size, a name), or no machine.
 * `slots` names the values, never what they hold.
 */
export function relayedNotShowable(
  entry: ContractCommand | undefined,
  step: DigestStep
): { reason: 'hidden-value' | 'no-machine'; slots: string[] } | null {
  const secrets = {
    params: new Set((entry?.options ?? []).filter((o) => o.sensitive).map((o) => o.long)),
    positionals: new Set((entry?.positionals ?? []).filter((p) => p.sensitive).map((p) => p.name)),
  };
  const readable = readableStepSlots(step);
  const hidden = (['positionals', 'params'] as const).flatMap((where) =>
    Object.entries(step[where] ?? {})
      .filter(([key, value]) => {
        if (secrets[where].has(key)) return false;
        return (
          isHashedStepValue(value) || isSecretStepValue(entry, where, key, readable[where][key])
        );
      })
      .map(([key]) => key)
  );
  if (hidden.length > 0) return { reason: 'hidden-value', slots: hidden };
  return relayedTargets(entry, step).machine === null ? { reason: 'no-machine', slots: [] } : null;
}

/**
 * The body of `POST /action-requests/relayed`: a command that rdc sends to a command service. It names the request id of its run and
 * no requester kind, which the server sets; a further field is refused. Only a command that a command service runs has one.
 */
export const RaiseRelayedRequestSchema = RaiseFields.omit({ requesterKind: true })
  .extend({ runRequestId: RunRequestIdSchema })
  .strict()
  .superRefine((body, ctx) => {
    if (getCommand(body.step.pathKey)?.proxyCapable !== true) {
      ctx.addIssue({
        code: 'custom',
        path: ['step', 'pathKey'],
        message: 'No command service runs this command',
      });
    }
    judgeRaise(relayedTargets)(body, ctx);
  });

/**
 * The command service's check of a receipt that it redeemed itself: for the run it opened (`digest` is its
 * {@link relayedRunDigest}), for this sending of it, and given by the very person whose bearer the run came with, in
 * the same organization. The requester id names the asking device and decides nothing.
 */
export function checkRelayedReceipt(
  receipt: unknown,
  expected: RelayedExpectation & { runRequestId: string; now: number }
): Promise<ReceiptCheck> {
  return checkReceipt(receipt, expected, (r) => {
    if (r.userId !== expected.userId || r.orgId !== expected.orgId) return 'other-person';
    return r.runRequestId === expected.runRequestId ? null : 'other-run';
  });
}
