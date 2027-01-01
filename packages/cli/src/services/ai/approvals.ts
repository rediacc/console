/**
 * Single-use AI approval tokens (AI3 of agent/plans/PLAN-console-ai-assistant.md, D2 and D6).
 *
 * A chat turn that ends on a held command asks this ledger for a token. The token is 32 random
 * bytes, handed out once in the `approval_required` event and kept here only as its SHA-256, bound
 * to four things: the verified principal, the conversation, the tool call, and the hash of the
 * exact command (pathKey, params, positionals). An answer redeems the token once:
 *
 *   - an unknown token (forged, already spent, or expired) and a token presented by another
 *     principal, conversation or tool call answer the same `AI_APPROVAL_UNKNOWN`, so a probe learns
 *     nothing about whose token it guessed;
 *   - a token presented with another command answers `AI_APPROVAL_COMMAND_MISMATCH` and stays
 *     pending, so a tampered answer cannot burn the real one;
 *   - a matching answer spends the token. An approval leaves one grant for that exact command in
 *     that conversation, which the next tool call naming the same argv consumes to run once with
 *     the confirmation granted (tools.ts); a rejection leaves nothing. The page's resume turn
 *     (serve/ai-chat-resume.ts) is that next call;
 *   - a spent token presented again with its own bindings (the same principal, conversation and
 *     tool call, which only its holder knows) answers `AI_APPROVAL_ANSWERED` naming the earlier
 *     answer, so a second click explains that the call was already answered and runs once.
 *
 * A token also records the state of the held call's target when its card was asked ({@link
 * ApprovalState}, guards/state.ts, GR25 of PLAN-sma-guardrails): the approval's grant carries it, and
 * the call that spends the grant reads it once ({@link AiApprovals.approvedState}), so the executor
 * runs the call only on the target the user approved. A token issued with no state (an `ask_form`
 * card) binds none.
 *
 * Everything is RAM only: an executor restart forgets every pending token and grant, which fails
 * closed (the page asks again).
 */

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { AiApprovalSubmit, AiApprovalVerdict } from '../serve/ai-routes.js';
import type { SessionPrincipal } from '../serve/sessions.js';
import { APPROVAL_TTL_MS } from './approval-time.js';

/** Pending approvals kept at once; the oldest is dropped beyond this. */
const MAX_PENDING = 10_000;

/** Pending approvals one principal keeps; its own oldest is dropped beyond this, so it cannot push out another's. */
const MAX_PENDING_PER_PRINCIPAL = 100;

export const AI_APPROVAL_UNKNOWN = 'AI_APPROVAL_UNKNOWN';
export const AI_APPROVAL_COMMAND_MISMATCH = 'AI_APPROVAL_COMMAND_MISMATCH';
export const AI_APPROVAL_ANSWERED = 'AI_APPROVAL_ANSWERED';

/** Spent tokens kept to explain a repeated answer; the oldest is forgotten beyond this. */
const MAX_SPENT = 10_000;

/** Bytes of entropy in one token. */
const TOKEN_BYTES = 32;

/** The value with its object keys sorted at every depth, so equal commands serialize equally. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    // Object keys are distinct, so the comparison never sees two equal keys.
    for (const key of Object.keys(value).sort((a, b) => (a < b ? -1 : 1))) {
      const inner = (value as Record<string, unknown>)[key];
      if (inner !== undefined) sorted[key] = canonical(inner);
    }
    return sorted;
  }
  return value;
}

/** The SHA-256 (hex) of a command's canonical argv: what a token and a grant are bound to. */
export function argvHashOf(command: AiApprovalCommand): string {
  const { pathKey, params, positionals } = command;
  return createHash('sha256')
    .update(JSON.stringify(canonical({ pathKey, params, positionals })))
    .digest('hex');
}

/** Where a machine is reached, as `machine add` was told. */
export interface MachineReach {
  readonly ip: string;
  readonly user: string;
  readonly port: number;
}

/** The state of a held call's target an approval token records (guards/state.ts `stateDigestOf`). */
export interface ApprovalState {
  /** The digest of the target's state: exists, GUID, original or fork, machine, running or stopped. */
  readonly digest: string;
  /** The same state as the sentence the refusal of a moved target reads. */
  readonly said: string;
  /** How the form that made the machine says it is reached, which its later steps are held to (guards/state.ts). */
  readonly reached?: MachineReach;
}

/** Drop the entries of `map` whose expiry has passed. */
function dropExpired(map: Map<string, { expiresAtMs: number }>, now: number): void {
  for (const [key, entry] of map) if (entry.expiresAtMs <= now) map.delete(key);
}

const principalKeyOf = (principal: SessionPrincipal): string =>
  `${principal.orgId}\u0000${principal.userId}`;

const sha256 = (text: string): Buffer => createHash('sha256').update(text).digest();

interface PendingApproval {
  principalKey: string;
  conversationId: string;
  toolCallId: string;
  argvHash: string;
  /** The state of the held call's target when the card was asked; absent when the issuer recorded none. */
  state?: ApprovalState;
  expiresAtMs: number;
}

/** An approved grant: its expiry, and the state its token recorded. */
interface Grant {
  expiresAtMs: number;
  /** The account service has verified the person's passkey for exactly this command. */
  isByPasskey: boolean;
  state?: ApprovalState;
}

/** A redeemed token: its bindings and the answer it carried, until it expires. */
interface SpentApproval {
  principalKey: string;
  conversationId: string;
  toolCallId: string;
  decision: 'approve' | 'reject';
  expiresAtMs: number;
}

/** The ledger seam the routes and the chat tools use. */
export interface AiApprovals {
  /** Issue the single-use token of one held tool call, recording its target's state when given. */
  issue(
    principal: SessionPrincipal,
    conversationId: string,
    toolCallId: string,
    command: AiApprovalCommand,
    state?: ApprovalState
  ): string;
  /** Redeem one answer: verify the token's bindings, spend it, and grant an approved command once. */
  submit(answer: AiApprovalSubmit): Promise<AiApprovalVerdict>;
  /** Consume the grant an approval left for exactly this command; false when there is none. */
  takeGrant(
    principal: SessionPrincipal,
    conversationId: string,
    command: AiApprovalCommand
  ): boolean;
  /** Whether the grant that waits for exactly this command was given with the person's passkey; spends nothing. */
  isPasskeyGrant?(
    principal: SessionPrincipal,
    conversationId: string,
    command: AiApprovalCommand
  ): boolean;
  /** Withdraw a grant whose approval could not be recorded (approval-audit.ts). */
  revokeGrant(
    principal: SessionPrincipal,
    conversationId: string,
    command: AiApprovalCommand
  ): void;
  /**
   * The state the token behind the grant this command last spent recorded, read once; undefined when
   * no grant was spent for it or its token recorded none. Absent on a ledger that binds no state.
   */
  approvedState?(
    principal: SessionPrincipal,
    conversationId: string,
    command: AiApprovalCommand
  ): ApprovalState | undefined;
  /**
   * The state a waiting grant is compared with, once an earlier command of the same approval made its target
   * (guards/state.ts `stateOnceMade`): `now` in place of `seen`, and nothing when the grant recorded another state.
   */
  expectState?(
    principal: SessionPrincipal,
    conversationId: string,
    command: AiApprovalCommand,
    change: { seen: ApprovalState; now: ApprovalState }
  ): void;
}

export class AiApprovalLedger implements AiApprovals {
  /** Pending approvals by the hex SHA-256 of their token. */
  private readonly pending = new Map<string, PendingApproval>();
  /** Pending token hashes per principal, oldest first, so the per-principal cap needs no full scan. */
  private readonly pendingByPrincipal = new Map<string, Set<string>>();
  /** Approved grants by (principal, conversation, argv hash), with their expiry and recorded state. */
  private readonly grants = new Map<string, Grant>();
  /** The recorded state of each spent grant by the same key, until its one read or its expiry. */
  private readonly spentStates = new Map<string, Grant>();
  /** Redeemed tokens by the hex SHA-256 of the token. */
  private readonly spent = new Map<string, SpentApproval>();

  constructor(private readonly now: () => number = Date.now) {}

  private sweep(): void {
    const now = this.now();
    for (const [key, entry] of this.pending) if (entry.expiresAtMs <= now) this.dropPending(key);
    dropExpired(this.grants, now);
    dropExpired(this.spentStates, now);
    dropExpired(this.spent, now);
  }

  private grantKey(
    principal: SessionPrincipal,
    conversationId: string,
    command: AiApprovalCommand
  ): string {
    return `${principalKeyOf(principal)}\u0000${conversationId}\u0000${argvHashOf(command)}`;
  }

  private dropPending(key: string): void {
    const entry = this.pending.get(key);
    if (entry === undefined) return;
    this.pending.delete(key);
    const keys = this.pendingByPrincipal.get(entry.principalKey);
    keys?.delete(key);
    if (keys?.size === 0) this.pendingByPrincipal.delete(entry.principalKey);
  }

  /** Approvals issued and neither answered nor expired; read only, so a count never drops an entry. */
  pendingCount(): number {
    const now = this.now();
    let count = 0;
    for (const entry of this.pending.values()) if (entry.expiresAtMs > now) count += 1;
    return count;
  }

  /** Make room for one more pending approval of `principalKey` under its own cap. */
  private dropOldestOf(principalKey: string): void {
    const keys = this.pendingByPrincipal.get(principalKey);
    if (keys === undefined || keys.size < MAX_PENDING_PER_PRINCIPAL) return;
    const oldest = keys.values().next().value;
    if (oldest !== undefined) this.dropPending(oldest);
  }

  issue(
    principal: SessionPrincipal,
    conversationId: string,
    toolCallId: string,
    command: AiApprovalCommand,
    state?: ApprovalState
  ): string {
    this.sweep();
    this.dropOldestOf(principalKeyOf(principal));
    if (this.pending.size >= MAX_PENDING) {
      const oldest = this.pending.keys().next().value;
      if (oldest !== undefined) this.dropPending(oldest);
    }
    const token = randomBytes(TOKEN_BYTES).toString('base64url');
    const tokenKey = sha256(token).toString('hex');
    const principalKey = principalKeyOf(principal);
    const owned = this.pendingByPrincipal.get(principalKey) ?? new Set<string>();
    owned.add(tokenKey);
    this.pendingByPrincipal.set(principalKey, owned);
    this.pending.set(tokenKey, {
      principalKey,
      conversationId,
      toolCallId,
      argvHash: argvHashOf(command),
      ...(state ? { state } : {}),
      expiresAtMs: this.now() + APPROVAL_TTL_MS,
    });
    return token;
  }

  /** The 409 of a spent token presented again with its own bindings, or null. */
  private repeatedAnswer(key: string, answer: AiApprovalSubmit): AiApprovalVerdict | null {
    const answered = this.spent.get(key);
    if (
      answered === undefined ||
      answered.principalKey !== principalKeyOf(answer.principal) ||
      answered.conversationId !== answer.conversationId ||
      answered.toolCallId !== answer.toolCallId
    ) {
      return null;
    }
    return {
      ok: false,
      status: 409,
      code: AI_APPROVAL_ANSWERED,
      message:
        answered.decision === 'approve'
          ? 'This command was already approved; an approved command runs once.'
          : 'This command was already rejected; nothing ran.',
    };
  }

  submit(answer: AiApprovalSubmit): Promise<AiApprovalVerdict> {
    this.sweep();
    const key = sha256(answer.approvalToken).toString('hex');
    const entry = this.pending.get(key);
    const bound =
      entry !== undefined &&
      entry.principalKey === principalKeyOf(answer.principal) &&
      entry.conversationId === answer.conversationId &&
      entry.toolCallId === answer.toolCallId;
    if (!bound) {
      const repeated = this.repeatedAnswer(key, answer);
      if (repeated) return Promise.resolve(repeated);
      return Promise.resolve({
        ok: false,
        status: 404,
        code: AI_APPROVAL_UNKNOWN,
        message: 'No approval is pending for this token.',
      });
    }
    const presented = Buffer.from(argvHashOf(answer.command), 'hex');
    if (!timingSafeEqual(presented, Buffer.from(entry.argvHash, 'hex'))) {
      return Promise.resolve({
        ok: false,
        status: 409,
        code: AI_APPROVAL_COMMAND_MISMATCH,
        message: 'The answer names another command than the one the model asked to run.',
      });
    }
    this.dropPending(key);
    if (this.spent.size >= MAX_SPENT) {
      const oldest = this.spent.keys().next().value;
      if (oldest !== undefined) this.spent.delete(oldest);
    }
    this.spent.set(key, {
      principalKey: entry.principalKey,
      conversationId: entry.conversationId,
      toolCallId: entry.toolCallId,
      decision: answer.decision,
      expiresAtMs: this.now() + APPROVAL_TTL_MS,
    });
    if (answer.decision === 'approve') this.grant(answer, entry.state);
    return Promise.resolve({ ok: true });
  }

  /** Leave one grant for an approved answer's exact command, carrying the state its token recorded. */
  private grant(answer: AiApprovalSubmit, state: ApprovalState | undefined): void {
    const key = this.grantKey(answer.principal, answer.conversationId, answer.command);
    this.grants.set(key, {
      expiresAtMs: this.now() + APPROVAL_TTL_MS,
      isByPasskey: answer.stepUpMethod === 'passkey',
      ...(state ? { state } : {}),
    });
  }

  takeGrant(
    principal: SessionPrincipal,
    conversationId: string,
    command: AiApprovalCommand
  ): boolean {
    this.sweep();
    const key = this.grantKey(principal, conversationId, command);
    const grant = this.grants.get(key);
    if (grant === undefined) return false;
    this.grants.delete(key);
    if (grant.state) this.spentStates.set(key, grant);
    else this.spentStates.delete(key);
    return true;
  }

  isPasskeyGrant(
    principal: SessionPrincipal,
    conversationId: string,
    command: AiApprovalCommand
  ): boolean {
    this.sweep();
    return this.grants.get(this.grantKey(principal, conversationId, command))?.isByPasskey === true;
  }

  approvedState(
    principal: SessionPrincipal,
    conversationId: string,
    command: AiApprovalCommand
  ): ApprovalState | undefined {
    this.sweep();
    const key = this.grantKey(principal, conversationId, command);
    const spent = this.spentStates.get(key);
    this.spentStates.delete(key);
    return spent?.state;
  }

  expectState(
    principal: SessionPrincipal,
    conversationId: string,
    command: AiApprovalCommand,
    { seen, now }: { seen: ApprovalState; now: ApprovalState }
  ): void {
    const grant = this.grants.get(this.grantKey(principal, conversationId, command));
    if (grant?.state?.digest === seen.digest) grant.state = now;
  }

  revokeGrant(
    principal: SessionPrincipal,
    conversationId: string,
    command: AiApprovalCommand
  ): void {
    this.grants.delete(this.grantKey(principal, conversationId, command));
  }
}
