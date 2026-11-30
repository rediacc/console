/**
 * The executor's autonomy gate (AI3 of agent/plans/PLAN-console-ai-assistant.md, D2, D4 and D6).
 *
 * `decide()` answers first, for an agent principal, and its refusal or confirmation always wins.
 * When it allows, the conversation's mode decides whether the command still waits for the user:
 *
 *   - a read (severity `none`) and a `readsGrandOnly` command (a fork) run in every mode;
 *   - a grand-repo target and a destructive command wait in every mode, Skip included;
 *   - a `caution` command waits in Ask, runs in Skip, and in Auto runs only on the judge's allow
 *     (judge.ts), a judge failure being a block;
 *   - a conversation allowance (one the user asked for when approving, operator ask 2026-11-30)
 *     lets a `caution` command run in any mode: for the same command on the same repo (`repo`
 *     scope), or on any repo (`all` scope). It never reaches a grand or destructive hold, and it is
 *     read only after `decide()` allowed, so the policy stays the ceiling. The user can list and
 *     revoke the allowances, and see what the conversation approved, from the chat's panel.
 *
 * A mode the org or team policy disabled (`aiModesDisabled`) reads as Ask, so a conversation
 * stored in Auto or Skip before the policy changed never runs under the disabled mode.
 */

import { randomUUID } from 'node:crypto';
import type { AiApprovalRisk } from '@rediacc/shared/cli-contract/wire';
import type { AiDisableableMode, DecisionTarget } from '@rediacc/shared/policy';
import type { AiMode } from '../serve/ai-routes.js';
import type { SessionPrincipal } from '../serve/sessions.js';

/** The mode a conversation starts in (D4): every action asks. */
export const DEFAULT_AI_MODE: AiMode = 'ask';

/** Codes of the holds the gate places on a command `decide()` allowed. */
export const AI_HOLD_GRAND = 'AI_HOLD_GRAND';
export const AI_HOLD_DESTRUCTIVE = 'AI_HOLD_DESTRUCTIVE';
export const AI_HOLD_ASK = 'AI_HOLD_ASK';
export const AI_HOLD_JUDGE = 'AI_HOLD_JUDGE';

/** Allowances kept per conversation; at the cap the oldest makes room. */
const MAX_ALLOWANCES = 50;

/** Approved commands listed per conversation; the oldest is forgotten beyond this. */
const MAX_APPROVED = 100;

/** How far an allowance reaches: the same command on the same repo, or on any repo. */
export type AiAllowanceScope = 'repo' | 'all';

/** One standing allowance of a conversation. */
export interface AiAllowance {
  id: string;
  pathKey: string;
  /** The repo a `repo` allowance covers (null for a command naming none); null on an `all` one. */
  repo: string | null;
  scope: AiAllowanceScope;
  createdAt: string;
}

/** One command the conversation approved. */
export interface AiApprovedCommand {
  toolCallId: string;
  pathKey: string;
  repo: string | null;
  approvedAt: string;
  /** The allowance the approval asked for, when it asked for one. */
  allowanceId?: string;
}

/** What the chat's panel lists for one conversation. */
export interface AiConversationApprovals {
  approved: AiApprovedCommand[];
  allowances: AiAllowance[];
}

const keyOf = (principal: SessionPrincipal, conversationId: string): string =>
  `${principal.orgId}\u0000${principal.userId}\u0000${conversationId}`;

/** The mode the gate enforces: the stored one, or Ask when the policy disabled it. */
export function effectiveMode(mode: AiMode, disabled: readonly AiDisableableMode[]): AiMode {
  return (disabled as readonly string[]).includes(mode) ? 'ask' : mode;
}

/** A grand-repo target as the grand-repo rule reads it: unresolved counts as grand; ops VMs never do. */
export function isGrandTarget(target: DecisionTarget): boolean {
  return !!target.repo && target.repo.state !== 'fork' && !target.isOpsVm;
}

/**
 * The risk of a command as the approval surfaces show it. `destructive` is the contract's own
 * severity with a preview run excluded by the caller; a changing command on a grand target is
 * `grand` whatever its severity. A command that only reads the repo it names and writes a new one
 * (`readsGrandOnly`, a fork) never changes that repo, so it is `safe` on any target (operator
 * ruling 2026-11-30).
 */
export function riskOf(args: {
  severity: 'none' | 'caution' | 'destructive';
  preview: boolean;
  target: DecisionTarget;
  readsGrandOnly?: boolean;
}): AiApprovalRisk {
  if (args.severity === 'none' || args.preview || args.readsGrandOnly) return 'safe';
  if (isGrandTarget(args.target)) return 'grand';
  return args.severity === 'destructive' ? 'destructive' : 'caution';
}

/** Each conversation's mode, allowances and approved commands, per verified principal; RAM only. */
export class AiConversationStore {
  private readonly modes = new Map<string, AiMode>();
  private readonly allowanceSets = new Map<string, AiAllowance[]>();
  private readonly approvedLists = new Map<string, AiApprovedCommand[]>();

  constructor(private readonly now: () => Date = () => new Date()) {}

  set(principal: SessionPrincipal, conversationId: string, mode: AiMode): void {
    this.modes.set(keyOf(principal, conversationId), mode);
  }

  get(principal: SessionPrincipal, conversationId: string): AiMode {
    return this.modes.get(keyOf(principal, conversationId)) ?? DEFAULT_AI_MODE;
  }

  /** Add an allowance for this command on this repo, or on any repo; an equal one is kept as it is. */
  allow(
    principal: SessionPrincipal,
    conversationId: string,
    rule: { pathKey: string; repo: string | null; scope: AiAllowanceScope }
  ): AiAllowance {
    const key = keyOf(principal, conversationId);
    const list = this.allowanceSets.get(key) ?? [];
    const repo = rule.scope === 'all' ? null : rule.repo;
    const same = list.find(
      (a) => a.pathKey === rule.pathKey && a.scope === rule.scope && a.repo === repo
    );
    if (same) return same;
    const allowance: AiAllowance = {
      id: randomUUID(),
      pathKey: rule.pathKey,
      repo,
      scope: rule.scope,
      createdAt: this.now().toISOString(),
    };
    // At the cap the oldest makes room, so the allowance just asked for is the one kept.
    this.allowanceSets.set(key, [...list, allowance].slice(-MAX_ALLOWANCES));
    return allowance;
  }

  /** Whether an allowance of the conversation covers this command on this repo. */
  allows(
    principal: SessionPrincipal,
    conversationId: string,
    call: { pathKey: string; repo: string | null }
  ): boolean {
    const list = this.allowanceSets.get(keyOf(principal, conversationId)) ?? [];
    return list.some(
      (a) => a.pathKey === call.pathKey && (a.scope === 'all' || a.repo === call.repo)
    );
  }

  /** Revoke one allowance; false when the conversation holds none by that id. */
  revoke(principal: SessionPrincipal, conversationId: string, allowanceId: string): boolean {
    const key = keyOf(principal, conversationId);
    const list = this.allowanceSets.get(key) ?? [];
    const kept = list.filter((a) => a.id !== allowanceId);
    if (kept.length === list.length) return false;
    this.allowanceSets.set(key, kept);
    return true;
  }

  /** Record one approved command for the panel. */
  recordApproved(
    principal: SessionPrincipal,
    conversationId: string,
    entry: Omit<AiApprovedCommand, 'approvedAt'>
  ): void {
    const key = keyOf(principal, conversationId);
    const list = this.approvedLists.get(key) ?? [];
    const approved = { ...entry, approvedAt: this.now().toISOString() };
    this.approvedLists.set(key, [...list, approved].slice(-MAX_APPROVED));
  }

  /** The conversation's approved commands and standing allowances, oldest first. */
  approvals(principal: SessionPrincipal, conversationId: string): AiConversationApprovals {
    const key = keyOf(principal, conversationId);
    return {
      approved: [...(this.approvedLists.get(key) ?? [])],
      allowances: [...(this.allowanceSets.get(key) ?? [])],
    };
  }
}

export interface AiHold {
  code: string;
  reason: string;
}

/**
 * Whether a command `decide()` allowed still waits for the user. `judge` is asked only in Auto
 * mode for a `caution` command; it answers true for an allow.
 */
export async function autonomyHold(args: {
  mode: AiMode;
  risk: AiApprovalRisk;
  pathKey: string;
  /** A conversation allowance covers the call (it never reaches a grand or destructive hold). */
  allowed: boolean;
  judge?: () => Promise<boolean>;
}): Promise<AiHold | null> {
  const { mode, risk, pathKey } = args;
  if (risk === 'safe') return null;
  if (risk === 'grand') {
    return {
      code: AI_HOLD_GRAND,
      reason: `"rdc ${pathKey}" targets a grand repo, which always takes an approval.`,
    };
  }
  if (risk === 'destructive') {
    return {
      code: AI_HOLD_DESTRUCTIVE,
      reason: `"rdc ${pathKey}" is destructive, which always takes an approval.`,
    };
  }
  if (args.allowed || mode === 'skip') return null;
  if (mode === 'auto' && args.judge && (await args.judge())) return null;
  return mode === 'auto'
    ? { code: AI_HOLD_JUDGE, reason: `The Auto-mode judge did not allow "rdc ${pathKey}".` }
    : { code: AI_HOLD_ASK, reason: `The conversation is in Ask mode: "rdc ${pathKey}" waits.` };
}
