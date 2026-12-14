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
 *   - a conversation allowance (one the user asked for when approving, operator asks 2026-11-30)
 *     lets a `caution` command run in any mode: for the same command on the repos it names (one
 *     or several), or on any repo (`*`). It never reaches a grand or destructive hold, and it is
 *     read only after `decide()` allowed, so the policy stays the ceiling. The user can list and
 *     revoke the allowances, and see what the conversation approved, from the chat's panel. The
 *     account keeps the allowances with the conversation and hands them to every turn
 *     (`restoreAllowances`), so they outlive an executor restart until the user revokes them.
 *
 * A mode the org or team policy disabled (`aiModesDisabled`) reads as Ask, so a conversation
 * stored in Auto or Skip before the policy changed never runs under the disabled mode.
 *
 * A fix conversation (PLAN-ai-security-fixes-mobile Design G3, H3-H4) adds two holds, read before
 * every other rule and cleared by nothing but the fix run context the account attaches:
 *
 *   - `AI_HOLD_TEAM_ADMIN`: a grand-repo change or a data-loss step waits until a team admin
 *     approved exactly this plan (an attested approval whose plan hash matches) and the call is one
 *     of the plan's steps; an off-plan production change waits for a revised plan;
 *   - `AI_HOLD_DATA_LOSS`: a step whose data loss is not `none`, and an off-plan destructive or
 *     grand call (read as `possible`), waits until its own data-loss card was answered by a team
 *     admin and the plan approved; an on-plan grand step the plan marks `none` needs the team
 *     admin's approval of the plan, not a data-loss card.
 *
 * Neither is cleared by a mode (Skip included), an allowance (`*` included), a grant an approval
 * token left, or an unattended window: {@link UNGRANTABLE_HOLDS} keeps the tool path from spending
 * a grant on them.
 */

import { randomUUID } from 'node:crypto';
import {
  type DataLossLevel,
  type FixRunContext,
  fixStepDigest,
  planHash,
  type StepKey,
} from '@rediacc/shared/advisory';
import type { AiApprovalCommand, AiApprovalRisk } from '@rediacc/shared/cli-contract/wire';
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
export const AI_HOLD_DATA_LOSS = 'AI_HOLD_DATA_LOSS';
export const AI_HOLD_TEAM_ADMIN = 'AI_HOLD_TEAM_ADMIN';

/** Holds no grant an approval token left can clear; only the fix run context does. */
export const UNGRANTABLE_HOLDS: ReadonlySet<string> = new Set([
  AI_HOLD_DATA_LOSS,
  AI_HOLD_TEAM_ADMIN,
]);

/** Allowances kept per conversation; at the cap the oldest makes room. */
const MAX_ALLOWANCES = 50;

/** Approved commands listed per conversation; the oldest is forgotten beyond this. */
const MAX_APPROVED = 100;

/** The repos an allowance covers: the refs it names (one or several), or `*` for any repo. */
export type AiAllowanceRepos = string[] | '*';

/** One standing allowance of a conversation. */
export interface AiAllowance {
  id: string;
  pathKey: string;
  repos: AiAllowanceRepos;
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

/** A repo set in one order with no repeats, so equal sets compare equal. */
function normalRepos(repos: AiAllowanceRepos): AiAllowanceRepos {
  return repos === '*' ? '*' : [...new Set(repos)].sort((a, b) => (a < b ? -1 : 1));
}

function sameRepos(a: AiAllowanceRepos, b: AiAllowanceRepos): boolean {
  if (a === '*' || b === '*') return a === b;
  return a.length === b.length && a.every((repo, i) => repo === b[i]);
}

/** The mode the gate enforces: the stored one, or Ask when the policy disabled it. */
export function effectiveMode(mode: AiMode, disabled: readonly AiDisableableMode[]): AiMode {
  return (disabled as readonly string[]).includes(mode) ? 'ask' : mode;
}

/** A grand-repo target as the grand-repo rule reads it: unresolved counts as grand; ops VMs never do. */
export function isGrandTarget(target: DecisionTarget): boolean {
  return !!target.repo && target.repo.state !== 'fork' && !target.isOpsVm;
}

/**
 * Commands that never change the repo they name and run on their own on any target (operator
 * ruling ASKED:2026-12-14T08:59Z): a backup snapshot of a live repo, and a fork (also `--immutable`).
 * Up, migrate, promote, route switch, restore over live data and delete stay at the grand class.
 */
const SAFE_ON_ANY_TARGET: ReadonlySet<string> = new Set(['backup snapshot', 'repo fork']);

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
  /** The command path; a snapshot never changes the repo it reads, so it is safe like a fork. */
  pathKey?: string;
}): AiApprovalRisk {
  if (args.severity === 'none' || args.preview || args.readsGrandOnly) return 'safe';
  if (args.pathKey && SAFE_ON_ANY_TARGET.has(args.pathKey)) return 'safe';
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

  /**
   * Add an allowance for this command on these repos, or on any repo (`*`); an equal one (the same
   * command and repo set) is kept as it is.
   */
  allow(
    principal: SessionPrincipal,
    conversationId: string,
    rule: { pathKey: string; repos: AiAllowanceRepos }
  ): AiAllowance {
    const key = keyOf(principal, conversationId);
    const list = this.allowanceSets.get(key) ?? [];
    const repos = normalRepos(rule.repos);
    const same = list.find((a) => a.pathKey === rule.pathKey && sameRepos(a.repos, repos));
    if (same) return same;
    const allowance: AiAllowance = {
      id: randomUUID(),
      pathKey: rule.pathKey,
      repos,
      createdAt: this.now().toISOString(),
    };
    // At the cap the oldest makes room, so the allowance just asked for is the one kept.
    this.allowanceSets.set(key, [...list, allowance].slice(-MAX_ALLOWANCES));
    return allowance;
  }

  /**
   * Replace the conversation's allowances with the ones the account keeps for it, handed in at the
   * start of every turn: an executor that restarted holds the user's allowances again, and one the
   * user revoked while this executor was away is gone.
   */
  restoreAllowances(
    principal: SessionPrincipal,
    conversationId: string,
    allowances: readonly AiAllowance[]
  ): void {
    const restored = allowances.map((a) => ({ ...a, repos: normalRepos(a.repos) }));
    this.allowanceSets.set(keyOf(principal, conversationId), restored.slice(-MAX_ALLOWANCES));
  }

  /** Whether an allowance of the conversation covers this command on this repo. */
  allows(
    principal: SessionPrincipal,
    conversationId: string,
    call: { pathKey: string; repo: string | null }
  ): boolean {
    const list = this.allowanceSets.get(keyOf(principal, conversationId)) ?? [];
    return list.some(
      (a) =>
        a.pathKey === call.pathKey &&
        (a.repos === '*' || (call.repo !== null && a.repos.includes(call.repo)))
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

/** What the fix holds read for one call of a fix conversation ({@link fixHoldState}). */
export interface AiFixHoldState {
  /** The call's data loss: its plan step's level, or `possible` for an off-plan destructive or grand call. */
  dataLoss: DataLossLevel;
  /** A team admin answered the data-loss card of exactly this step. */
  dataLossAnswered: boolean;
  /** The call is a step of the plan, and a team admin's attested approval names this plan's hash. */
  planApproved: boolean;
  /** The call changes a grand repo or can lose data, so it waits for a team admin. */
  teamAdminRequired: boolean;
}

const DATA_LOSS_RANK: Record<DataLossLevel, number> = { none: 0, possible: 1, certain: 2 };

/**
 * The fix hold state of one call. The plan hash is recomputed from the plan, so a context whose plan
 * was changed after the approval clears nothing; an approval the worker did not attest, or one for
 * another hash, clears nothing either.
 */
export async function fixHoldState(
  fix: FixRunContext,
  call: { command: AiApprovalCommand; risk: AiApprovalRisk },
  stepKey: StepKey | undefined
): Promise<AiFixHoldState> {
  // The call's command and a plan step share one keyed digest form (shared fix-plan.ts, AP17) under the step key the
  // turn's slice carries; a value the plan schema would refuse simply digests to something no plan step carries. A
  // turn with no key matches no step and clears nothing (fail closed).
  const digest = stepKey
    ? await fixStepDigest(
        call.command as Pick<
          FixRunContext['plan']['steps'][number],
          'pathKey' | 'params' | 'positionals'
        >,
        stepKey
      )
    : null;
  const digests = stepKey
    ? await Promise.all(fix.plan.steps.map((step) => fixStepDigest(step, stepKey)))
    : [];
  // A plan may list one step twice; the call takes the highest data loss of every step it matches.
  const matching = fix.plan.steps.filter((_, i) => digest !== null && digests[i] === digest);
  const step = matching[0];
  const offPlanLoss = call.risk === 'grand' || call.risk === 'destructive' ? 'possible' : 'none';
  const dataLoss: DataLossLevel = step
    ? matching.reduce<DataLossLevel>(
        (worst, m) => (DATA_LOSS_RANK[m.dataLoss] > DATA_LOSS_RANK[worst] ? m.dataLoss : worst),
        step.dataLoss
      )
    : offPlanLoss;
  const approval = fix.approval;
  const hashHolds =
    approval !== null &&
    approval.attested === true &&
    approval.planHash === fix.planHash &&
    stepKey !== undefined &&
    (await planHash(fix.plan, stepKey)) === fix.planHash;
  return {
    dataLoss,
    dataLossAnswered: digest !== null && fix.dataLossAnswered.includes(digest),
    planApproved: hashHolds && step !== undefined,
    teamAdminRequired: call.risk === 'grand' || dataLoss !== 'none',
  };
}

/** The fix hold on one call, or null when the fix run context clears it. */
export function fixHold(state: AiFixHoldState, pathKey: string): AiHold | null {
  if (state.teamAdminRequired && !state.planApproved) {
    return {
      code: AI_HOLD_TEAM_ADMIN,
      reason: `"rdc ${pathKey}" changes production or can lose data, so it waits for a team admin to approve a plan that names it.`,
    };
  }
  if (state.dataLoss !== 'none' && !state.dataLossAnswered) {
    return {
      code: AI_HOLD_DATA_LOSS,
      reason: `"rdc ${pathKey}" can lose data (${state.dataLoss}), so it waits for its own data-loss question to be answered by a team admin.`,
    };
  }
  return null;
}

/** The hold a grand-repo or destructive call takes in every mode, or null for any other risk. */
function alwaysHeld(risk: AiApprovalRisk, pathKey: string): AiHold | null {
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
  return null;
}

/**
 * Whether a command `decide()` allowed still waits for the user. `judge` is asked only in Auto
 * mode for a `caution` command; it answers true for an allow. In a fix conversation `fix` is read
 * first: its holds win over every mode and allowance, and a step of a plan a team admin approved
 * (with its data-loss card answered when it has one) runs without a second approval.
 */
export function autonomyHold(args: {
  mode: AiMode;
  risk: AiApprovalRisk;
  pathKey: string;
  /** A conversation allowance covers the call (it never reaches a grand or destructive hold). */
  allowed: boolean;
  judge?: () => Promise<boolean>;
  /** The fix hold state of the call, in a conversation the account attached a fix run to. */
  fix?: AiFixHoldState;
}): Promise<AiHold | null> {
  const { mode, risk, pathKey } = args;
  if (args.fix) {
    const hold = fixHold(args.fix, pathKey);
    if (hold) return Promise.resolve(hold);
    if (args.fix.planApproved) return Promise.resolve(null);
  }
  if (risk === 'safe') return Promise.resolve(null);
  const always = alwaysHeld(risk, pathKey);
  return always ? Promise.resolve(always) : cautionHold(mode, pathKey, args.allowed, args.judge);
}

/** The mode's answer for a `caution` call: an allowance or Skip runs it, Auto asks the judge. */
async function cautionHold(
  mode: AiMode,
  pathKey: string,
  allowed: boolean,
  judge?: () => Promise<boolean>
): Promise<AiHold | null> {
  if (allowed || mode === 'skip') return null;
  if (mode === 'auto' && judge && (await judge())) return null;
  return mode === 'auto'
    ? { code: AI_HOLD_JUDGE, reason: `The Auto-mode judge did not allow "rdc ${pathKey}".` }
    : { code: AI_HOLD_ASK, reason: `The conversation is in Ask mode: "rdc ${pathKey}" waits.` };
}
