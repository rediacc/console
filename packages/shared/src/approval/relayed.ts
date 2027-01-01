/**
 * A relayed request: the approval of a command that rdc sends to a command service, which carries it out. It is an action request
 * (request.ts) with three differences: the passkey signs one sending of the command and not the command alone, the page has
 * to show the command in full, and the command service redeems it, not the one who asked.
 */

import type { z } from 'zod';
import { type DigestStep, isHashedStepValue, sha256Hex } from '../advisory/step-digest.js';
import { getCommand } from '../cli-contract/index.js';
import type { ContractCommand } from '../cli-contract/types.js';
import { LOWER_CASE_UUID } from '../config-crypto/constants.js';
import { isValidGuid } from '../validation/index.js';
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
const QUESTION_DOMAIN = 'rediacc-command-question-v1';

/**
 * The digest of a question that a command asks before it goes on: lower-case hex SHA-256 over the label and the text as it was
 * shown, one newline between them. It names the question that a yes belongs to, without its words.
 */
export function questionDigest(text: string): Promise<string> {
  return sha256Hex(new TextEncoder().encode(`${QUESTION_DOMAIN}\n${text}`));
}

/**
 * The digest of one run that a command service carries out for a terminal: lower-case hex SHA-256 over the label, the step digest
 * ({@link runStepDigest}), the request id of the run and, for a run that answers a question of the command, its
 * {@link questionDigest}, one newline between them and none at the end. A yes to it counts for that one sending of the
 * command and not for the same command later. Any other form is refused, not hashed.
 */
export async function relayedRunDigest(
  stepDigest: string,
  runRequestId: string,
  question?: string
): Promise<string> {
  if (!StepDigestSchema.safeParse(stepDigest).success) {
    throw new TypeError('A relayed run needs a step digest of 64 lower-case hex characters');
  }
  if (!LOWER_CASE_UUID.test(runRequestId)) {
    throw new TypeError('A relayed run needs a request id that is a lower-case UUID');
  }
  if (question !== undefined && !StepDigestSchema.safeParse(question).success) {
    throw new TypeError('A question is named by a digest of 64 lower-case hex characters');
  }
  return await sha256Hex(
    new TextEncoder().encode(
      [RELAYED_RUN_DOMAIN, stepDigest, runRequestId, ...(question ? [question] : [])].join('\n')
    )
  );
}

/**
 * The commands whose approval cannot be given for one sending through a command service, each with the reason. Their question comes
 * too late, is never put, or cannot be answered in the line, so a yes on the page would cover more than it says.
 */
export const NOT_RELAYED: ReadonlyMap<string, string> = new Map([
  ['machine infra push', 'it prepares the server before it asks'],
  ['machine infra set', 'its --yes also removes DNS records that no question lists'],
  ['machine provision', 'it asks about what it creates, and has no --yes'],
  ['machine deprovision', 'it asks about what it removes, and has no --yes'],
  ['cluster destroy', 'it asks about what it removes, and has no --yes'],
  ['cluster create', 'it records the cluster before it asks, and has no --yes'],
  ['repo migrate', 'with --provision it makes a server before it asks'],
  ['repo undelete', 'it drops a waiting copy before it asks, and it can ask twice'],
]);

/** Why this command takes no approval for one sending, or null when it does. */
export const notRelayedReason = (pathKey: string): string | null =>
  NOT_RELAYED.get(pathKey) ?? null;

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

/** The slots that name an app by its id: a whole GUID in the place of the name, in either case, with or without a tag and a server. */
function slotsWithId(
  entry: ContractCommand | undefined,
  { positionals, params }: ReturnType<typeof readableStepSlots>
): string[] {
  const isId = (value: unknown): boolean =>
    [value].flat().some((ref) => typeof ref === 'string' && isValidGuid(ref.split(/[:@]/)[0]));
  const apps = (entry?.positionals ?? []).filter(({ kind }) => /^(repo|artifact)-ref$/.test(kind));
  const options = (entry?.options ?? []).filter(({ kinds }) => kinds?.includes('repo'));
  return [
    ...apps.map(({ name }) => name).filter((name) => isId(positionals[name])),
    ...options.map(({ long }) => long).filter((long) => isId(params[long])),
  ];
}

/**
 * Why the approve page cannot say in full what a relayed run does, or null when it can: a value that it would draw as
 * {@link MASKED} and that the contract does not declare a secret (the command of `repo exec`, a size, a name), an app that is named
 * by its id, which a person cannot recognise, or no machine. `slots` names the values, never what they hold.
 */
export function relayedNotShowable(
  entry: ContractCommand | undefined,
  step: DigestStep
): { reason: 'hidden-value' | 'app-by-id' | 'no-machine'; slots: string[] } | null {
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
  const byId = slotsWithId(entry, readable);
  if (byId.length > 0) return { reason: 'app-by-id', slots: byId };
  return relayedTargets(entry, step).machine === null ? { reason: 'no-machine', slots: [] } : null;
}

/**
 * The body of `POST /action-requests/relayed`: a command that rdc sends to a command service. It names the request id of its run and
 * no requester kind, which the server sets; a further field is refused. Only a command that a command service runs has one.
 * `question` is the {@link questionDigest} of the one question that the run answers with yes, and the command then says `--yes`.
 */
export const RaiseRelayedRequestSchema = RaiseFields.omit({ requesterKind: true })
  .extend({ runRequestId: RunRequestIdSchema, question: StepDigestSchema.optional() })
  .strict()
  .superRefine((body, ctx) => {
    if (getCommand(body.step.pathKey)?.proxyCapable !== true) {
      ctx.addIssue({
        code: 'custom',
        path: ['step', 'pathKey'],
        message: 'No command service runs this command',
      });
    }
    if (notRelayedReason(body.step.pathKey) !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['step', 'pathKey'],
        message: 'This command takes no approval for one sending',
      });
    }
    if (body.question !== undefined && readableStepSlots(body.step).params.yes !== true) {
      ctx.addIssue({
        code: 'custom',
        path: ['question'],
        message: 'A run that answers a question says --yes',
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

type RaiseRelayedRequest = z.infer<typeof RaiseRelayedRequestSchema>;

export type { RaiseRelayedRequest };
