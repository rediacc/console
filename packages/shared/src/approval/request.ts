/**
 * The shared vocabulary of an action request (PLAN-cli-approval-tap D1-D3): one risky command a requester (the
 * CLI, the portal AI chat or an MCP grant) raises, its approver taps once on a second device, and the requester
 * redeems once as a receipt bound to the command's step digest.
 *
 * The account server stores and decides requests, the approve page draws them, and the CLI raises, polls and runs
 * on the receipt; all three read the schemas, the gated-set predicates and the match code from here, so they
 * cannot drift apart.
 */
import { z } from 'zod';
import {
  type DigestStep,
  hashedStepDigest,
  hashStep,
  hasStepKeyRef,
  isHashedStepValue,
  isPlainStepValue,
  keyedStepDigest,
  PLAIN_VALUE_KEY,
  plainTaggedSlots,
  rawStepSlots,
  type SlotReadable,
  type StepKey,
} from '../advisory/step-digest.js';
import { contractSlotReadable } from '../advisory/step-display.js';
import {
  approvalTierOf,
  type GrandEntry,
  isDeleteCommand,
  targetsGrand,
} from '../auth/approval.js';
import { isPreviewRun } from '../auth/preview-run.js';
import { callWords, flagWords, inDeclaredOrder, shownWord } from '../cli-contract/call-words.js';
import { getCommand } from '../cli-contract/index.js';
import { isSensitiveParam, MASKED, maskParams } from '../cli-contract/mask.js';
import type { ContractCommand } from '../cli-contract/types.js';
import { LOWER_CASE_UUID } from '../config-crypto/constants.js';
import { approvalChallenge } from '../config-crypto/exec-approval.js';
import { fromBase64Url, toBase64Url } from '../config-crypto/exec-channel.js';
import type { SealedApproval } from '../config-crypto/exec-transport.js';
import { handoffPollVerifier } from '../config-crypto/handoff.js';
import { parseRef } from '../ref/index.js';
import { backupDeleteSlotReadable, isBackupDeletePath } from './backup-delete.js';
import { BackupDeleteFactsSchema } from './backup-facts.js';
import { isKeyChangePath, keyChangeSlotReadable } from './key-change.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// ─── Vocabulary ──────────────────────────────────────────────────────────────

/** Who raised a request: a person at the CLI or on a page of the portal, the portal AI chat agent, or an MCP agent grant. */
export const REQUESTER_KINDS = ['cli', 'portal', 'ai-chat', 'mcp-grant'] as const;
export type RequesterKind = (typeof REQUESTER_KINDS)[number];
export const RequesterKindSchema = z.enum(REQUESTER_KINDS);

/**
 * The life of a request; `consumed` follows the first redeem of an `approved` one. `tapped` is a delete's alone: the
 * passkey has signed, and the name is still to be typed.
 */
export const ACTION_REQUEST_STATUSES = [
  'pending',
  'tapped',
  'approved',
  'declined',
  'expired',
  'consumed',
] as const;
export type ActionRequestStatus = (typeof ACTION_REQUEST_STATUSES)[number];
export const ActionRequestStatusSchema = z.enum(ACTION_REQUEST_STATUSES);

/** The event-log rows of a request, one per transition. */
export const ACTION_REQUEST_EVENTS = [
  'action_request.raised',
  'action_request.tapped',
  'action_request.approved',
  'action_request.declined',
  'action_request.expired',
  'action_request.consumed',
] as const;
export type ActionRequestEvent = (typeof ACTION_REQUEST_EVENTS)[number];

/** A request expires this long after it is raised, for every requester kind (Open question 2). */
export const ACTION_REQUEST_TTL_MS = 10 * 60_000;

/** The rate limits of D2. */
export const ACTION_REQUEST_LIMITS = {
  /** Raises one user may make in a minute; the next answers 429. */
  raisesPerUserPerMinute: 10,
  /** Requests of one person that an org may hold pending at once. */
  pendingPerPerson: 5,
  /** Requests one org may hold pending at once. */
  pendingPerOrg: 30,
  /** Of these, the ones that only an owner can take, so that nobody else keeps an owner from approving. */
  pendingKeptForOwner: 5,
  /** The shortest interval between two polls of one request. */
  pollIntervalMs: 1_000,
} as const;

// ─── Wire schemas ────────────────────────────────────────────────────────────

const HEX_DIGEST = /^[0-9a-f]{64}$/;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

/** A lowercase hex SHA-256 step digest. */
export const StepDigestSchema = z.string().regex(HEX_DIGEST);

/** The request id of one run: a lower-case UUID. */
export const RunRequestIdSchema = z.string().regex(LOWER_CASE_UUID);

/** The step a request is for: the `{pathKey, params, positionals, keyRef}` `hashedStepDigest` covers. */
export const DigestStepSchema = z.object({
  pathKey: z.string().min(1).max(200),
  params: z.record(z.string(), z.unknown()).optional(),
  positionals: z.record(z.string(), z.unknown()).optional(),
  /** The config and content-key version a keyed hashed step was hashed under (AP17). */
  keyRef: z
    .object({
      configId: z.string().min(1).max(200),
      configKeyVersion: z.number().int().nonnegative(),
    })
    .optional(),
});

/**
 * What the approve page draws. `command` is the command line with its sensitive params masked (`maskParams`). This
 * schema only bounds the fields; the raise schema below holds `command` to `summaryCommandLine` of the submitted
 * step, which is what keeps a secret out of it and the drawn command bound to the digest.
 */
export const ActionRequestSummarySchema = z.object({
  command: z.string().min(1).max(4_096),
  machine: z.string().max(200).nullable(),
  repo: z.string().max(200).nullable(),
  grand: z.boolean(),
  requesterLabel: z.string().max(200),
  deviceLabel: z.string().max(200).nullable(),
  /** The team whose config the command runs on, or `null` for the organization's; the account server fills it in, for a grant's request only. */
  configTeam: z.string().max(200).nullable().optional(),
});
type ActionRequestSummary = z.infer<typeof ActionRequestSummarySchema>;

/** The base64url SHA-256 of a 32-byte poll secret: 43 characters. */
export const PollVerifierSchema = z.string().length(43).regex(BASE64URL);

/** The words that need no quotes on the approve page. */
const PLAIN_WORD = /^[A-Za-z0-9_./:@=-]+$/;

const textOf = (value: unknown): string =>
  typeof value === 'string' ? value : JSON.stringify(value);

/** Whether a flag value shows on the command line: a set value, never an unset or false one. */
function shown(value: unknown): boolean {
  return value !== undefined && value !== null && value !== false;
}

/** A copy of a params or positionals record with every hashed value drawn as {@link MASKED} and every readable one as its value. */
function hashedAsMasked(slots: Record<string, unknown> | undefined): Record<string, unknown> {
  return Object.fromEntries(Object.entries(slots ?? {}).map(([k, v]) => [k, drawnValue(v)]));
}

/** How a wire value is drawn: a hashed one as {@link MASKED}, a readable one as its value. */
function drawnValue(value: unknown): unknown {
  if (isHashedStepValue(value)) return MASKED;
  if (isPlainStepValue(value)) return value[PLAIN_VALUE_KEY];
  return value;
}

/**
 * The command line the approve page draws for a step, with every sensitive value masked: an option by the
 * contract's `sensitive` flag (by its name when the contract does not know it, failing closed), a positional by its
 * name (`maskParams`), and any value sent in its hashed form. The words stand as they run (callWords). The requester builds `summary.command` with it, and
 * the raise schema refuses a summary whose command is anything else, so the page never draws a command the digest
 * does not cover, nor a secret.
 */
export function summaryCommandLine(entry: ContractCommand | undefined, step: DigestStep): string {
  const positionals = Object.values(
    maskParams(undefined, hashedAsMasked(inDeclaredOrder(entry, step.positionals ?? {})))
  )
    .filter((value) => value !== undefined && value !== null)
    .map(textOf);
  // An unset flag is judged on its raw value: masking turns a sensitive null or false into the placeholder,
  // which drew `--flag __redacted__` for a flag the run never passes (review 2a4eea79.3).
  const raw = hashedAsMasked(step.params);
  const flags = Object.entries(maskParams(entry, hashedAsMasked(step.params)))
    .filter(([key, value]) => shown(raw[key]) && shown(value))
    .flatMap(([key, value]) => flagWords(key, value === true ? [] : [textOf(value)]));
  const words = callWords(positionals, flags).map((word) => shownWord(word, PLAIN_WORD));
  return ['rdc', step.pathKey, ...words].join(' ');
}

/**
 * Whether a value must not travel in plain on an action request: an option the contract marks sensitive (by its
 * name when the contract does not know it), a positional whose name looks sensitive, or any value holding a nested
 * key `maskParams` would mask. Positionals are judged without the contract, as `maskParams` judges them.
 */
export function isSecretStepValue(
  entry: ContractCommand | undefined,
  where: 'params' | 'positionals',
  key: string,
  value: unknown
): boolean {
  const judge = where === 'params' ? entry : undefined;
  if (isSensitiveParam(judge, key)) return true;
  return JSON.stringify(maskParams(judge, { [key]: value })[key]) !== JSON.stringify(value);
}

/**
 * The step a requester sends on the wire (AP17): every value in its keyed hashed form under the config's step key,
 * the structure (path key, parameter names, arity) readable. The account server recomputes the digest from it
 * without the key, and no value, secret or not, reaches it.
 */
export function hashedRaiseStep(step: DigestStep, stepKey: StepKey): Promise<DigestStep> {
  return hashStep(step, stepKey, stepSlotReadable(step.pathKey));
}

/**
 * The readable slots of a step path: the targets of one of the account's own key changes (`KEY_CHANGE_TARGETS`), the
 * fields of a delete of hosted backups (backup-delete.ts), otherwise the readable display class of its contract row. An unknown path reads nothing (fail closed).
 */
export function stepSlotReadable(pathKey: string): SlotReadable {
  if (isKeyChangePath(pathKey)) return keyChangeSlotReadable(pathKey);
  if (isBackupDeletePath(pathKey)) return backupDeleteSlotReadable(pathKey);
  return contractSlotReadable(getCommand(pathKey));
}

/**
 * The digest of a raw run under the config's step key, the readable slots of its contract row committed as tagged
 * plain values: the one digest the requester states, the executor recomputes and the approve page checks.
 */
export function runStepDigest(step: DigestStep, stepKey: StepKey): Promise<string> {
  return keyedStepDigest(step, stepKey, stepSlotReadable(step.pathKey));
}

/**
 * The slots of a step that carry a value in plain where the contract does not allow it; empty for a step fit for
 * the wire. An absent value reveals nothing and passes; a tagged plain value passes only in a readable slot
 * (`stepSlotReadable`), and every other value must be hashed, secret or not (AP17).
 */
export function plainValueSlots(
  step: DigestStep
): Array<{ where: 'params' | 'positionals'; key: string }> {
  const readable = stepSlotReadable(step.pathKey);
  return [
    ...rawStepSlots(step),
    ...plainTaggedSlots(step).filter(({ where, key }) => !readable(where, key)),
  ];
}

/** The readable value of a slot, or undefined when it is hashed or unset. */
function readableValue(value: unknown): unknown {
  return isPlainStepValue(value) ? value[PLAIN_VALUE_KEY] : undefined;
}

/**
 * The targets the approve page draws, derived from the wire step instead of taken from the requester: the machine
 * from a readable `machine` option or the `@place` of a readable repo ref, the repo from the first readable repo
 * ref or `repo` option, and whether the run acts on a grand repo (`targetsGrand` over the readable values, a hashed
 * repo slot failing closed as grand).
 */
export function summaryTargets(
  entry: ContractCommand | undefined,
  step: DigestStep
): { machine: string | null; repo: string | null; grand: boolean } {
  const { params, positionals } = readableStepSlots(step);
  let machine: string | null = typeof params.machine === 'string' ? params.machine : null;
  let repo: string | null = null;
  for (const parsed of repoRefsOf(entry, params, positionals)) {
    repo ??= parsed.tag === undefined ? parsed.name : `${parsed.name}:${parsed.tag}`;
    machine ??= parsed.place ?? null;
  }
  const grand =
    entry !== undefined &&
    entry.severity !== 'none' &&
    targetsGrand(entry, { params, positionals });
  return { machine, repo, grand };
}

/** A wire record with each readable value unwrapped, a hashed value kept as is (so grand fails closed on it). */
function readableSlots(slots: Record<string, unknown> | undefined): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(slots ?? {}).map(([k, v]) => [k, isHashedStepValue(v) ? v : readableValue(v)])
  );
}

/**
 * The params and positionals of a wire step as the contract rules read them (`stepUpFor`, `alwaysAskReasons`,
 * `targetsGrand`): each tagged plain value unwrapped, each hashed value kept as its one-key object, so a preview
 * flag hidden behind a hash reads as no preview and a hashed repo slot reads as grand. Both fail closed.
 */
export function readableStepSlots(step: DigestStep): {
  params: Record<string, unknown>;
  positionals: Record<string, unknown>;
} {
  return { params: readableSlots(step.params), positionals: readableSlots(step.positionals) };
}

/** The parsed readable repo refs of a step: its repo-ref positionals, then its `repo` option; an unparseable one is skipped. */
function repoRefsOf(
  entry: ContractCommand | undefined,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>
): ReturnType<typeof parseRef>[] {
  const refs = (entry?.positionals ?? [])
    .filter((p) => p.kind === 'repo-ref')
    .flatMap((p) => positionals[p.name])
    .concat(params.repo);
  const parsed: ReturnType<typeof parseRef>[] = [];
  for (const ref of refs) {
    if (typeof ref !== 'string' || ref.length === 0) continue;
    try {
      parsed.push(parseRef(ref));
    } catch {
      // An unparseable ref names no target; grand fails closed on it.
    }
  }
  return parsed;
}

/** The fields of a raise, in every form of it. */
export const RaiseFields = z.object({
  requesterKind: RequesterKindSchema,
  /** The device id, conversation id or grant id. */
  requesterId: z.string().min(1).max(200),
  /** The step with every value in its keyed hashed form (`hashedRaiseStep`); a plain value is refused. */
  step: DigestStepSchema,
  /** The digest the requester states; the server refuses one that differs from `hashedStepDigest(step)`. */
  stepDigest: StepDigestSchema,
  summary: ActionRequestSummarySchema,
  pollVerifier: PollVerifierSchema,
});

/** The rules between the fields of a raise: no plain value, a named config key, and a summary that is the step's own. */
export const judgeRaise =
  (targetsOf: typeof summaryTargets) =>
  (body: Pick<z.infer<typeof RaiseFields>, 'step' | 'summary'>, ctx: z.RefinementCtx): void => {
    const refuse = (path: string[], message: string) =>
      ctx.addIssue({ code: 'custom', path, message });
    const entry = getCommand(body.step.pathKey);
    for (const { where, key } of plainValueSlots(body.step)) {
      refuse(['step', where, key], 'A step value travels only in its keyed hashed form');
    }
    if (!hasStepKeyRef(body.step)) {
      refuse(['step', 'keyRef'], 'A step names the config key its values were hashed under');
    }
    const targets = targetsOf(entry, body.step);
    const fields = ['machine', 'repo', 'grand'] as const;
    for (const field of fields.filter((name) => body.summary[name] !== targets[name])) {
      refuse(['summary', field], `The summary ${field} is not the one the submitted step names`);
    }
    if (body.summary.command !== summaryCommandLine(entry, body.step)) {
      refuse(
        ['summary', 'command'],
        'The summary command is not the masked command line of the submitted step'
      );
    }
  };

/** The body of `POST /action-requests`. */
export const RaiseActionRequestSchema = RaiseFields.superRefine(judgeRaise(summaryTargets));

type RaiseActionRequest = z.infer<typeof RaiseActionRequestSchema>;

/** What the read route answers and the approve page draws. */
export const ActionRequestViewSchema = z.object({
  id: z.string().min(1),
  status: ActionRequestStatusSchema,
  requesterKind: RequesterKindSchema,
  requesterId: z.string(),
  stepDigest: StepDigestSchema,
  summary: ActionRequestSummarySchema,
  /**
   * The wire step the request was raised with (keyed hashes and readable values): the approve page draws from it
   * and recomputes `hashedStepDigest` before it signs. Null for a row stored before the step was kept.
   */
  step: DigestStepSchema.nullable(),
  /** What a delete of hosted backups would remove, from the server's own database; null for every other request. */
  facts: BackupDeleteFactsSchema.nullable().optional(),
  /** Set by the server on a command that rdc sends to a command service; only that service redeems it. */
  relayed: z.literal(true).optional(),
  /** The name of the organization, on a relayed request. */
  organization: z.string().optional(),
  /** On a relayed request the run that it is for, and the digest of the question that it answers: the page signs for both. */
  runRequestId: RunRequestIdSchema.optional(),
  question: StepDigestSchema.optional(),
  matchCode: z.string(),
  createdAt: z.string(),
  expiresAt: z.string(),
  decidedAt: z.string().nullable(),
});
type ActionRequestView = z.infer<typeof ActionRequestViewSchema>;

/** What a command service states about the run in hand when it redeems a relayed request. */
export const RelayedExpectationSchema = z.strictObject({
  /** {@link relayedRunDigest} of the request it opened. */
  digest: StepDigestSchema,
  /** Who the bearer of the run belongs to, as the service itself looked it up. */
  userId: z.string().min(1).max(200),
  orgId: z.string().min(1).max(200),
});
type RelayedExpectation = z.infer<typeof RelayedExpectationSchema>;

/**
 * The body of `POST /action-requests/:id/poll`: the poll secret only the requester holds, base64url, and from the
 * command service that redeems a relayed request what it expects.
 */
export const PollActionRequestSchema = z.object({
  pollSecret: z.string().length(43).regex(BASE64URL),
  expected: RelayedExpectationSchema.optional(),
});

/** The WebAuthn assertion a receipt carries, in its JSON form; the account server verifies its signature. */
export const ReceiptAssertionSchema = z.looseObject({
  id: z.string().min(1),
  rawId: z.string().optional(),
  type: z.string().optional(),
  response: z.looseObject({
    clientDataJSON: z.string().min(1),
    authenticatorData: z.string().min(1),
    signature: z.string().min(1),
    userHandle: z.string().optional(),
  }),
});
type ReceiptAssertion = z.infer<typeof ReceiptAssertionSchema>;

/**
 * The single-use receipt an approved request redeems into (D2). `nonce` and the assertion's challenge make the
 * same `{challenge, nonce}` pair an in-tab tap seals, so `admitRun` and `verifySealedApproval` accept it as one.
 */
export const ActionReceiptSchema = z
  .object({
    requestId: z.string().min(1),
    digest: StepDigestSchema,
    userId: z.string().min(1),
    requesterId: z.string().min(1),
    /** The organization and the request id of the run: both on the receipt of a relayed request, neither on another. */
    orgId: z.string().min(1).optional(),
    runRequestId: RunRequestIdSchema.optional(),
    nonce: z.string().min(1).regex(BASE64URL),
    assertion: ReceiptAssertionSchema,
    /** Epoch milliseconds. */
    expiresAt: z.number().int().positive(),
  })
  .refine((r) => (r.orgId === undefined) === (r.runRequestId === undefined), {
    message: 'A receipt names both the organization and the run, or neither',
  });
type ActionReceipt = z.infer<typeof ActionReceiptSchema>;

export type {
  ActionReceipt,
  ActionRequestSummary,
  ActionRequestView,
  RaiseActionRequest,
  ReceiptAssertion,
  RelayedExpectation,
};

// ─── Digest, poll secret and match code ──────────────────────────────────────

/** Whether the digest a requester states is the one the server recomputes from the step it submitted. */
export async function statedDigestMatches(step: DigestStep, stated: string): Promise<boolean> {
  // A step still holding a plain value is no digest-bearing step: refuse, never hash it unkeyed.
  if (rawStepSlots(step).length > 0 || !hasStepKeyRef(step)) return false;
  return (await hashedStepDigest(step)) === stated;
}

/** A fresh poll secret (32 random bytes, base64url) and the verifier the server stores for it. */
export async function newActionPollSecret(): Promise<{ pollSecret: string; pollVerifier: string }> {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  return { pollSecret: toBase64Url(raw), pollVerifier: await handoffPollVerifier(raw) };
}

/**
 * The verifier of a base64url poll secret: base64url SHA-256 over its 32 raw bytes, the relay handoff's shape
 * (`handoffPollVerifier`). Rejects a secret that is not base64url.
 */
export async function actionPollVerifier(pollSecret: string): Promise<string> {
  return await handoffPollVerifier(fromBase64Url(pollSecret));
}

/** 32 symbols, 5 bits each, without the letters that read like zero and one (the relay pairing alphabet). */
const MATCH_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MATCH_CODE_LENGTH = 6;
const MATCH_DOMAIN = 'rediacc-action-match-v1';

/**
 * The match code the CLI prints and the approve page shows beside the command: the first 30 bits of
 * SHA-256("rediacc-action-match-v1" || 0x00 || digest || 0x00 || requestId) over the 32-symbol alphabet. One
 * digest and request id always give one code, and a swapped command or request gives another.
 */
export async function actionMatchCode(digest: string, requestId: string): Promise<string> {
  const bytes = encoder.encode(`${MATCH_DOMAIN}\0${digest}\0${requestId}`);
  const hash = new Uint8Array(
    await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>)
  );
  let code = '';
  for (let i = 0; i < MATCH_CODE_LENGTH; i++) {
    const bit = i * 5;
    const byte = bit >> 3;
    const window = ((hash[byte] as number) << 8) | (hash[byte + 1] as number);
    code += MATCH_ALPHABET[(window >> (11 - (bit & 7))) & 0x1f];
  }
  return code;
}

// ─── Decline capability token (R6, AP16) ─────────────────────────────────────

const DECLINE_DOMAIN = 'rediacc-action-decline-v1';
const DECLINE_TOKEN = /^[A-Za-z0-9_-]{43}$/;
const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The push capability token of one request: base64url HMAC-SHA256 of the server key over the domain label and the
 * request id. The push carries it to the approver's own devices (in the notification's URL fragment) and nothing
 * else prints it, so a request id leaked through CLI output or logs cannot decline on its own.
 */
export async function actionDeclineToken(serverKey: string, requestId: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(serverKey) as Uint8Array<ArrayBuffer>,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`${DECLINE_DOMAIN}\0${requestId}`) as Uint8Array<ArrayBuffer>
  );
  return toBase64Url(new Uint8Array(mac));
}

/** Whether `token` is the decline token of `requestId` under `serverKey`, compared without an early exit. */
export async function declineTokenMatches(
  serverKey: string,
  requestId: string,
  token: string
): Promise<boolean> {
  if (!DECLINE_TOKEN.test(token)) return false;
  const expected = await actionDeclineToken(serverKey, requestId);
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}

/** The push payload's id field of an approval that carries a decline token: `<requestId>.<token>`. */
export function joinPushApprovalId(requestId: string, token: string): string {
  return `${requestId}.${token}`;
}

/** Splits a push approval id into the request id and, when it carries one, the decline token. */
export function splitPushApprovalId(pushId: string): { id: string; token?: string } {
  const dot = pushId.indexOf('.');
  if (dot > 0) {
    const id = pushId.slice(0, dot);
    const token = pushId.slice(dot + 1);
    if (REQUEST_ID.test(id) && DECLINE_TOKEN.test(token)) return { id, token };
  }
  return { id: pushId };
}

// ─── Receipts ────────────────────────────────────────────────────────────────

/** Why a receipt does not admit the run in hand. */
export type ReceiptRefusal =
  | 'malformed'
  | 'digest-mismatch'
  | 'challenge-mismatch'
  | 'other-requester'
  | 'other-person'
  | 'other-run'
  | 'expired';

/** The challenge a receipt's assertion signed, read from its clientDataJSON; null when unreadable. */
export function receiptChallenge(receipt: Pick<ActionReceipt, 'assertion'>): string | null {
  try {
    const client = JSON.parse(
      decoder.decode(fromBase64Url(receipt.assertion.response.clientDataJSON))
    ) as { challenge?: unknown };
    return typeof client.challenge === 'string' && client.challenge.length > 0
      ? client.challenge
      : null;
  } catch {
    return null;
  }
}

/**
 * The requester's check before it dispatches a run on a receipt: the receipt names the digest of the run in hand,
 * its assertion signed `approvalChallenge(digest, nonce)` for that digest, it was minted for this requester (an MCP
 * receipt for grant A never runs for grant B), and it has not expired. The signature and the single use stay the
 * account server's and the executor's to verify; this check refuses early what they would refuse later.
 */
export function checkActionReceipt(
  receipt: unknown,
  expected: { digest: string; requesterId: string; now: number }
): Promise<ReceiptCheck> {
  return checkReceipt(receipt, expected, (r) => {
    // One that names a run was given for that one sending through a command service, whatever digest it states.
    if (r.runRequestId !== undefined) return 'other-run';
    return r.requesterId === expected.requesterId ? null : 'other-requester';
  });
}

export type ReceiptCheck =
  { ok: true; approval: SealedApproval } | { ok: false; reason: ReceiptRefusal };

/** What every receipt is checked for; `otherOwner` says whether it was given to somebody or for something else. */
export async function checkReceipt(
  receipt: unknown,
  expected: { digest: string; now: number },
  otherOwner: (receipt: ActionReceipt) => ReceiptRefusal | null
): Promise<ReceiptCheck> {
  const parsed = ActionReceiptSchema.safeParse(receipt);
  if (!parsed.success) return { ok: false, reason: 'malformed' };
  const r = parsed.data;
  if (r.digest !== expected.digest) return { ok: false, reason: 'digest-mismatch' };
  const other = otherOwner(r);
  if (other) return { ok: false, reason: other };
  const signed = receiptChallenge(r);
  if (signed === null) return { ok: false, reason: 'malformed' };
  let recomputed: string;
  try {
    recomputed = toBase64Url(await approvalChallenge(expected.digest, r.nonce));
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (recomputed !== signed) return { ok: false, reason: 'challenge-mismatch' };
  if (r.expiresAt <= expected.now) return { ok: false, reason: 'expired' };
  return { ok: true, approval: { challenge: signed, nonce: r.nonce } };
}

// ─── What is gated, and what always taps (D3) ────────────────────────────────

/** Commands that change a key, a slot or a policy: gated, and always one tap per command. */
export const KEY_CHANGE_COMMANDS: ReadonlySet<string> = new Set([
  'vault rotate-key',
  'config field rotate',
  'config master-password set',
  'config master-password change',
  'config master-password remove',
  'config access add',
  'config access remove',
  'config ssh set',
  'config ssh remove',
  'machine access push',
  'backup toc-key sync',
  'backup store key set',
  'backup store key remove',
  'repo policy set',
  'repo privilege grant',
]);

/**
 * Params that turn a run into a secret reveal or export once given: any value but undefined, null, false or the
 * empty string (`given`), so `0` and the string `'false'` gate too, failing closed.
 */
const SECRET_REVEAL_PARAMS = ['reveal'] as const;

/** The param whose value enrolls or changes a machine secret. */
const MACHINE_SECRET_PARAM = 'machine-secret';

/** Why a run is gated: it needs a tap from the approver before it runs. */
export type GateReason =
  'destructive' | 'delete' | 'grand' | 'secret-reveal' | 'key-change' | 'machine-secret';

/** Why a gated run needs a tap of its own, whatever an elevation window says. */
export type PerCommandReason = 'delete' | 'grand' | 'ai-proposed' | 'key-change' | 'mcp-grant';

/** The slice of a contract entry the gate reads. */
export type GatedEntry = GrandEntry &
  Pick<ContractCommand, 'pathKey' | 'severity' | 'preview' | 'reversibility'>;

/** The run the gate decides on. */
export interface GatedRun {
  params: Record<string, unknown>;
  positionals?: Record<string, unknown>;
}

function given(value: unknown): boolean {
  return value !== undefined && value !== null && value !== false && value !== '';
}

/**
 * Why a run is gated, empty when it is not. A preview never is, since it cannot act. The commands are the ones that the
 * web console asks for a passkey (operator decision 2026-12-26), and the runs that show or enroll a secret. A grand-repo target alone gates
 * nothing; beside another reason it is named, since such a run taps once per command (`perCommandReasons`).
 */
export function gateReasons(entry: GatedEntry, run: GatedRun): GateReason[] {
  if (isPreviewRun(entry, run.params)) return [];
  const reasons: GateReason[] = [];
  // The one rule sees the options too: a push that buys a machine is no plain push (auth/approval-tier.ts).
  const byRule = entry.reversibility !== undefined && approvalTierOf(entry, run) === 'tap';
  if (entry.severity === 'destructive' || byRule) {
    reasons.push('destructive');
  }
  if (isDeleteCommand(entry.pathKey)) reasons.push('delete');
  if (SECRET_REVEAL_PARAMS.some((p) => given(run.params[p]))) reasons.push('secret-reveal');
  if (KEY_CHANGE_COMMANDS.has(entry.pathKey)) reasons.push('key-change');
  if (given(run.params[MACHINE_SECRET_PARAM])) reasons.push('machine-secret');
  if (reasons.length > 0 && targetsGrand(entry, run)) reasons.push('grand');
  return reasons;
}

/** Whether a run needs an approver's tap before it runs. */
export function isGatedRun(entry: GatedEntry, run: GatedRun): boolean {
  return gateReasons(entry, run).length > 0;
}

/**
 * Why a gated run taps once per command even inside an elevation window: a delete, a grand target, a command an AI
 * proposed, a key, slot or policy change, and every receipt an MCP grant redeems. Empty for a run that is not
 * gated, and for a gated run a live window may admit.
 */
export function perCommandReasons(
  entry: GatedEntry,
  run: GatedRun,
  requester: { kind: RequesterKind; aiProposed?: boolean }
): PerCommandReason[] {
  const gated = gateReasons(entry, run);
  if (gated.length === 0) return [];
  const reasons: PerCommandReason[] = [];
  if (gated.includes('delete')) reasons.push('delete');
  if (gated.includes('grand')) reasons.push('grand');
  if (requester.kind === 'ai-chat' || requester.aiProposed === true) reasons.push('ai-proposed');
  if (gated.includes('key-change')) reasons.push('key-change');
  if (requester.kind === 'mcp-grant') reasons.push('mcp-grant');
  return reasons;
}

/** Whether a gated run may ride a live elevation window instead of a tap of its own. */
export function windowMayAdmit(
  entry: GatedEntry,
  run: GatedRun,
  requester: { kind: RequesterKind; aiProposed?: boolean }
): boolean {
  return isGatedRun(entry, run) && perCommandReasons(entry, run, requester).length === 0;
}
