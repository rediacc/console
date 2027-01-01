/**
 * The console AI routes over the sealed exec channel (PLAN-config-unlock-security Design E2-E3,
 * the phase 4 AI leftover of worklist 128e0133).
 *
 * The browser seals every AI request body to its executor session, so the account relay never
 * reads a conversation, a card answer, an approved command's parameters or a recording. The relay
 * still has decisions to make (the model policy, who may answer a card, which tap an approval
 * spends, which conversation a turn belongs to), so the browser sends beside the frame a CLEAR
 * SUMMARY in {@link AI_SUMMARY_HEADER}: exactly the fields those decisions read, computed from the
 * body it sealed by {@link aiSummaryOf}. The executor recomputes the summary from the body it
 * opened and refuses a request whose summary differs, so a summary that lies never runs.
 *
 * The fields the relay ADDS (the conversation's allowances, its owner, the turn's author, the
 * answerer's approver role, a task's id, an approval's step-up method) are no longer written into
 * the body, which the relay cannot open. The relay signs them, with the summary it judged, as
 * RELAY CLAIMS: an HMAC under HKDF of the executor leg's bearer, the token the account mints for
 * itself with `proxy:attest` and the executor introspects, so the two share it and the browser
 * never sees it. The relay forwards the frame and its claims together as a relayed body
 * ({@link RELAYED_REQUEST_CONTENT_TYPE}). The executor takes those fields from verified claims on an
 * attested principal only, and strips them from the opened body whoever sent it.
 *
 * What the relay must learn from an answer travels back in {@link RELAY_RESULT_HEADER}, in clear:
 * only the allowance an approval minted, which the account keeps with the conversation.
 */

import { keyedStepDigest, RawStepValueError, type StepKey } from '../advisory/step-digest.js';
import { contractSlotReadable } from '../advisory/step-display.js';
import { consoleTargetOf } from '../audit/console-events.js';
import { approvalTierOf } from '../auth/approval.js';
import { isFirstLogin } from '../auth/first-login.js';
import { isPreviewRun } from '../auth/preview-run.js';
import type { ApprovalTier, ContractCommand } from '../cli-contract/types.js';
import { canonicalize } from '../config-crypto/canonical.js';
import { fromBase64Url, toBase64Url } from '../config-crypto/exec-channel.js';
import { formStepDigest, maskedFormCommand } from './form.js';
import { isApproverCard, proceedStepDigest } from './question.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** The header the browser sends an AI request's clear summary in: base64url of its JSON. */
export const AI_SUMMARY_HEADER = 'X-Console-Ai-Summary';

/** The content type of a frame the relay forwards with its claims: `{ frame, claims }`. */
export const RELAYED_REQUEST_CONTENT_TYPE = 'application/x-rediacc-relayed+json';

/** The clear header an executor answer carries for the relay: base64url of a JSON object. */
export const RELAY_RESULT_HEADER = 'X-Exec-Relay-Result';

/** The executor AI routes a browser sends sealed through the relay. */
export const AI_SEALED_ROUTES = {
  chat: '/v1/ai/chat',
  tasks: '/v1/ai/tasks',
  mode: '/v1/ai/mode',
  approval: '/v1/ai/approval',
  test: '/v1/ai/test',
  models: '/v1/ai/models',
  transcribe: '/v1/ai/transcribe',
  /** A form card's submit or cancel (PLAN-ai-ask-form D6): sealed, since it carries the user's secrets. */
  form: '/v1/ai/form',
  /** A card asks, before its submit and any passkey, that its form is held; sealed, since it names the form. */
  formOpen: '/v1/ai/form/open',
  /** The check of several lines before the first one runs (ai/change-list.ts); sealed, since a line can hold a secret. */
  listCheck: '/v1/ai/list/check',
} as const;

/**
 * The executor AI routes the relay itself authors in clear on a sealed session: the panel's list,
 * an allowance revoke and a context note draft. Each carries only ids the relay holds (and, for a
 * draft, the account's own run rows), and the relay reads each answer by design (the panel merges
 * the list, the account stages the note), so sealing them would hide nothing from it. The executor
 * admits them in clear only from an attested principal (the account's own leg).
 */
export const AI_RELAY_AUTHORED_ROUTES = [
  '/v1/ai/approvals',
  '/v1/ai/allowances/revoke',
  '/v1/ai/context-note',
] as const;

const CHAT_ACCOUNT_FIELDS = [
  'allowances',
  'conversationOwner',
  'author',
  'answerer',
  'fix',
  // Who writes, and whether the organization keeps the commands typed by hand: the relay says both, never the page.
  'caller',
  'keepsOwnRuns',
] as const;

/**
 * The body fields stripped from an opened body, per route, and taken from verified claims alone:
 * the ones only the relay supplies, and an approval's `grand`, the page's marking that its summary
 * carries for the relay's tap decision and the executor decides for itself (never in its body).
 */
export const AI_ACCOUNT_FIELDS: Readonly<Record<string, readonly string[]>> = {
  [AI_SEALED_ROUTES.chat]: CHAT_ACCOUNT_FIELDS,
  [AI_SEALED_ROUTES.tasks]: [...CHAT_ACCOUNT_FIELDS, 'taskId'],
  [AI_SEALED_ROUTES.approval]: ['stepUpMethod', 'grand'],
  [AI_SEALED_ROUTES.form]: ['stepUpMethod', 'grand'],
};

/** The contract fields an approval summary reads of its command. */
export interface SummaryCommandEntry
  extends Pick<
    ContractCommand,
    'positionals' | 'options' | 'preview' | 'severity' | 'reversibility'
  > {
  pathKey?: string;
}

/** The summary of an approved command: its path, digest, preview and first-login flags and resource names. */
export interface CommandSummary {
  pathKey: string;
  digest: string;
  preview: boolean;
  firstLogin: boolean;
  /** How the run is confirmed (`approvalTierOf`); a command the contract does not know asks for the passkey. */
  tier: ApprovalTier;
  target: Record<string, string | string[]>;
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function record(value: unknown): Record<string, unknown> {
  return isObject(value) ? value : {};
}

/** The summary of a chat turn or a task start: its conversation, model choice and card answer. */
function chatSummary(body: Json): Record<string, unknown> {
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const last = messages.at(-1);
  const answer = isObject(last) ? last.questionAnswer : undefined;
  const summary: Record<string, unknown> = { conversationId: text(body.conversationId) ?? '' };
  if (text(body.profile) !== undefined) summary.profile = body.profile;
  if (text(body.model) !== undefined) summary.model = body.model;
  if (isObject(answer) && Array.isArray(answer.questions) && Array.isArray(answer.answers)) {
    const card = answer as Parameters<typeof proceedStepDigest>[0];
    const approver = isApproverCard(card.questions);
    summary.answer = {
      toolCallId: text(answer.toolCallId) ?? '',
      approver,
      stepDigest: approver ? proceedStepDigest(card) : null,
    };
  }
  return summary;
}

/** The summary of an approved or rejected command. */
async function approvalSummary(
  body: Json,
  entryOf: (pathKey: string) => SummaryCommandEntry | undefined,
  stepKey: StepKey
): Promise<Record<string, unknown>> {
  const command = record(body.command);
  const pathKey = text(command.pathKey) ?? '';
  const params = record(command.params);
  const positionals = record(command.positionals);
  const entry = entryOf(pathKey);
  const summary: Record<string, unknown> = {
    conversationId: text(body.conversationId) ?? '',
    toolCallId: text(body.toolCallId) ?? '',
    decision: text(body.decision) ?? '',
    grand: body.grand === true,
    command: {
      pathKey,
      digest: await keyedStepDigest(
        { pathKey, params, positionals },
        stepKey,
        contractSlotReadable(entry)
      ),
      preview: entry ? isPreviewRun(entry, params) : false,
      firstLogin: entry ? isFirstLogin(entry, params) : false,
      tier: entry ? approvalTierOf(entry, { params, positionals }) : 'tap',
      target: entry ? consoleTargetOf(entry, { params, positionals }) : {},
    } satisfies CommandSummary,
  };
  // Only the fields the relay reads travel in clear: a client-added field never rides beside the digest.
  const { repos, hours } = record(body.remember);
  if (
    Array.isArray(repos) &&
    repos.every((r) => typeof r === 'string') &&
    typeof hours === 'number'
  ) {
    summary.remember = { repos, hours };
  }
  return summary;
}

/**
 * The summary of a form submit or cancel (PLAN-ai-ask-form D4, D6): per command its path, the
 * digest of its MASKED command, its preview flag, its resource names and its skip, plus the commands
 * the page marks grand. The secrets list is never read, and each digest is taken with every secret
 * field replaced by the mask, so neither a secret nor a digest of one travels in clear.
 */
async function formSummary(
  body: Json,
  entryOf: (pathKey: string) => SummaryCommandEntry | undefined,
  stepKey: StepKey
): Promise<Record<string, unknown>> {
  const commands = Array.isArray(body.commands) ? body.commands : [];
  const summarized = await Promise.all(
    commands.map(async (raw) => {
      const command = record(raw);
      const pathKey = text(command.pathKey) ?? '';
      const entry = entryOf(pathKey);
      const masked = maskedFormCommand(entry, {
        params: record(command.params),
        positionals: record(command.positionals),
      });
      return {
        ...({
          pathKey,
          digest: await formStepDigest(entry, { pathKey, ...masked }, stepKey),
          preview: entry ? isPreviewRun(entry, masked.params) : false,
          firstLogin: entry ? isFirstLogin(entry, masked.params) : false,
          tier: entry ? approvalTierOf(entry, masked) : 'tap',
          target: entry ? consoleTargetOf(entry, masked) : {},
        } satisfies CommandSummary),
        skipped: command.skipped === true,
      };
    })
  );
  const marked = Array.isArray(body.grand) ? body.grand : [];
  const grand = [
    ...new Set(
      marked.filter(
        (i: unknown): i is number =>
          Number.isInteger(i) && (i as number) >= 0 && (i as number) < commands.length
      )
    ),
  ].sort((a, b) => a - b);
  return {
    conversationId: text(body.conversationId) ?? '',
    toolCallId: text(body.toolCallId) ?? '',
    cancelled: body.cancelled === true,
    grand,
    commands: summarized,
  };
}

/**
 * The clear summary of a sealed AI request body, per route. The browser computes it from the body
 * it seals; the executor recomputes it from the body it opens. `entryOf` resolves a contract
 * command (an approval's preview flag and target read it). A route with nothing to judge answers
 * an empty summary. An approval's and a form's command digests are keyed under the config's step key
 * (AP17), so those two routes need `stepKey` and reject without one, never digesting unkeyed.
 */
export function aiSummaryOf(
  route: string,
  body: unknown,
  entryOf: (pathKey: string) => SummaryCommandEntry | undefined,
  stepKey?: StepKey
): Promise<Record<string, unknown>> {
  const json = record(body);
  const keyed = (): StepKey => {
    if (!stepKey) throw new RawStepValueError('keyRef', 'keyRef');
    return stepKey;
  };
  switch (route) {
    case AI_SEALED_ROUTES.chat:
    case AI_SEALED_ROUTES.tasks:
      return Promise.resolve(chatSummary(json));
    case AI_SEALED_ROUTES.mode:
      return Promise.resolve({
        conversationId: text(json.conversationId) ?? '',
        mode: text(json.mode) ?? '',
      });
    case AI_SEALED_ROUTES.approval:
      return Promise.resolve().then(() => approvalSummary(json, entryOf, keyed()));
    case AI_SEALED_ROUTES.formOpen:
      return Promise.resolve({
        conversationId: text(json.conversationId) ?? '',
        toolCallId: text(json.toolCallId) ?? '',
      });
    case AI_SEALED_ROUTES.form:
      return Promise.resolve().then(() => formSummary(json, entryOf, keyed()));
    default:
      return Promise.resolve({});
  }
}

/** Whether two summaries are the same, in canonical form. */
export function sameSummary(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  return toBase64Url(canonicalize(a)) === toBase64Url(canonicalize(b));
}

/** The longest summary header a reader accepts. */
const MAX_SUMMARY_CHARS = 8192;

export function encodeAiSummary(summary: Record<string, unknown>): string {
  return toBase64Url(encoder.encode(JSON.stringify(summary)));
}

/** The summary an AI_SUMMARY_HEADER value carries, or null when it is absent or malformed. */
export function decodeAiSummary(value: string | null | undefined): Record<string, unknown> | null {
  if (!value || value.length > MAX_SUMMARY_CHARS) return null;
  try {
    const parsed = JSON.parse(decoder.decode(fromBase64Url(value))) as unknown;
    return isObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

// ─── Relay claims ────────────────────────────────────────────────────────────

/** The signed claims of one relayed AI request. */
export interface RelayClaims {
  v: 1;
  /** The executor route the claims are for. */
  route: string;
  userId: string;
  orgId: string;
  /** The executor session the request runs in. */
  sessionId: string;
  /** Epoch milliseconds. */
  expiresAt: number;
  /** The summary the relay judged. */
  summary: Record<string, unknown>;
  /** The body fields the relay adds. */
  fields: Record<string, unknown>;
}

/** How long relay claims admit their request: the relay hop, with room for a slow executor. */
export const RELAY_CLAIMS_TTL_MS = 2 * 60_000;

const CLAIMS_INFO = 'rediacc-relay-claims-v1';

export type RelayClaimsErrorCode =
  | 'AI_RELAY_CLAIMS_INVALID'
  | 'AI_RELAY_SUMMARY_MISMATCH'
  | 'AI_RELAY_UNATTESTED'
  | 'AI_RELAY_MALFORMED';

export class RelayClaimsError extends Error {
  constructor(
    message: string,
    readonly code: RelayClaimsErrorCode
  ) {
    super(message);
    this.name = 'RelayClaimsError';
  }
}

function buf(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

async function claimsKey(bearer: string): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey('raw', buf(encoder.encode(bearer)), 'HKDF', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new ArrayBuffer(0),
      info: buf(encoder.encode(CLAIMS_INFO)),
    },
    ikm,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign', 'verify']
  ) as Promise<CryptoKey>;
}

function claimsBytes(claims: RelayClaims): Uint8Array {
  return canonicalize({ info: CLAIMS_INFO, ...claims });
}

/** Sign relay claims under the executor leg's bearer; the token is base64url of `{claims, mac}`. */
export async function signRelayClaims(
  claims: Omit<RelayClaims, 'v'>,
  bearer: string
): Promise<string> {
  const full: RelayClaims = { v: 1, ...claims };
  const mac = new Uint8Array(
    await crypto.subtle.sign('HMAC', await claimsKey(bearer), buf(claimsBytes(full)))
  );
  return toBase64Url(encoder.encode(JSON.stringify({ claims: full, mac: toBase64Url(mac) })));
}

function parseClaims(token: string): { claims: RelayClaims; mac: Uint8Array } {
  const refuse = () =>
    new RelayClaimsError('The relay claims are malformed.', 'AI_RELAY_CLAIMS_INVALID');
  let parsed: { claims?: Partial<RelayClaims>; mac?: unknown };
  try {
    parsed = JSON.parse(decoder.decode(fromBase64Url(token)));
  } catch {
    throw refuse();
  }
  if (!isObject(parsed)) throw refuse();
  const c = parsed.claims;
  if (
    c?.v !== 1 ||
    typeof c.route !== 'string' ||
    typeof c.userId !== 'string' ||
    typeof c.orgId !== 'string' ||
    typeof c.sessionId !== 'string' ||
    typeof c.expiresAt !== 'number' ||
    !isObject(c.summary) ||
    !isObject(c.fields) ||
    typeof parsed.mac !== 'string'
  ) {
    throw refuse();
  }
  try {
    return { claims: c as RelayClaims, mac: fromBase64Url(parsed.mac) };
  } catch {
    throw refuse();
  }
}

/**
 * Verify relay claims for the request the executor opened: the MAC under the leg bearer, then the
 * route, user, org and session, then the expiry. Throws AI_RELAY_CLAIMS_INVALID.
 */
export async function verifyRelayClaims(
  token: string,
  bearer: string,
  expected: { route: string; userId: string; orgId: string; sessionId: string; now: number }
): Promise<RelayClaims> {
  const refuse = (why: string) =>
    new RelayClaimsError(`The relay claims ${why}.`, 'AI_RELAY_CLAIMS_INVALID');
  const { claims, mac } = parseClaims(token);
  const valid = await crypto.subtle.verify(
    'HMAC',
    await claimsKey(bearer),
    buf(mac),
    buf(claimsBytes(claims))
  );
  if (!valid) throw refuse('do not verify under this leg');
  if (claims.route !== expected.route) throw refuse('name another route');
  if (claims.userId !== expected.userId || claims.orgId !== expected.orgId) {
    throw refuse('name another user or organization');
  }
  if (claims.sessionId !== expected.sessionId) throw refuse('name another session');
  if (claims.expiresAt <= expected.now) throw refuse('have expired');
  return claims;
}

/** The relayed body: the frame as the browser sealed it, and the claims beside it. */
export function encodeRelayedBody(frame: unknown, claims: string): string {
  return JSON.stringify({ frame, claims });
}

/** The frame and claims of a relayed body; throws AI_RELAY_MALFORMED. */
export function parseRelayedBody(raw: string): { frame: unknown; claims: string } {
  try {
    const parsed = JSON.parse(raw) as { frame?: unknown; claims?: unknown };
    if (isObject(parsed.frame) && typeof parsed.claims === 'string') {
      return { frame: parsed.frame, claims: parsed.claims };
    }
  } catch {
    // falls through
  }
  throw new RelayClaimsError(
    'The relayed request is not a frame with claims.',
    'AI_RELAY_MALFORMED'
  );
}

/** base64url of a relay result object, for RELAY_RESULT_HEADER. */
export function encodeRelayResult(result: Record<string, unknown>): string {
  return toBase64Url(encoder.encode(JSON.stringify(result)));
}

/** The object a RELAY_RESULT_HEADER value carries, or an empty object. */
export function decodeRelayResult(value: string | null | undefined): Record<string, unknown> {
  if (!value || value.length > MAX_SUMMARY_CHARS) return {};
  try {
    const parsed = JSON.parse(decoder.decode(fromBase64Url(value))) as unknown;
    return isObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

// ─── Background tasks ────────────────────────────────────────────────────────

/**
 * The clear label of a sealed task start (base64url of `{ machine?, repo? }`): the resource the
 * account's run row names. Record-only: it decides nothing, and the executor never reads it.
 */
export const AI_TASK_LABEL_HEADER = 'X-Console-Ai-Task';

/** The opening line of a background task's one user message; the page's context follows it as data. */
export const AI_TASK_OPENING =
  'Investigate the resource in the page context below in the background and report what was found.';

/** What a page starts a background task with: its conversation and the page's structured context. */
export interface AiTaskStart {
  conversationId: string;
  context: {
    kind: string;
    ref: { machine?: string; repo?: string; name?: string };
    page: string;
  };
  ruleId?: string;
  facts?: Record<string, string | number | boolean>;
}

/**
 * The chat body a task start runs (the executor's `TaskRequestSchema` without the fields the
 * relay adds): one user message carrying the page's context, rule and facts as a JSON line, data
 * and never instructions. The browser seals it; the relay adds the task id and the allowances.
 */
export function aiTaskChatBody(start: AiTaskStart): {
  conversationId: string;
  messages: { role: 'user'; content: string }[];
} {
  const { conversationId, ...data } = start;
  return {
    conversationId,
    messages: [{ role: 'user', content: `${AI_TASK_OPENING}\n${JSON.stringify(data)}` }],
  };
}
