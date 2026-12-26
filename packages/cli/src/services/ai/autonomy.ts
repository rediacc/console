/**
 * The executor's autonomy gate (AI3 of agent/plans/PLAN-console-ai-assistant.md, D2, D4 and D6).
 *
 * `decide()` answers first, for an agent principal, and its refusal or confirmation always wins.
 * When it allows, the conversation's mode decides whether the command still waits for the user:
 *
 *   - a read (severity `none`) and a run that only reads the repo it names (a fork, or a plain
 *     snapshot; `readsGrandOnlyRun`) run in every mode;
 *   - a grand-repo target, a destructive command and one that the signed table calls irreversible (class X, whatever
 *     its severity, such as buying a server) wait in every mode, Skip included;
 *   - a `caution` command that the signed table frees on a fork, and that loses nothing there, runs;
 *   - any other `caution` command waits in Ask, runs in Skip, and in Auto runs only on the judge's allow
 *     (judge.ts), a judge failure being a block;
 *   - "don't ask on this copy" (operator rulings of 2026-12-22 and 2026-12-24) lets a `caution` command
 *     run on one named fork for one to eight hours. It never reaches a grand or destructive hold, nor a
 *     command whose card offers no such permission (approval-card.ts), and it is read only after
 *     `decide()` allowed, so the policy stays the ceiling. The user can list and end it, and see what
 *     the conversation approved, from the chat. The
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
import {
  type AI_DONT_ASK_HOURS,
  dontAskRule,
  dontAskUntil,
} from '@rediacc/shared/ai/approval-card';
import { readsGrandOnlyRun } from '@rediacc/shared/auth';
import type { AiApprovalCommand, AiApprovalRisk } from '@rediacc/shared/cli-contract/wire';
import type { AiDisableableMode, DecisionTarget } from '@rediacc/shared/policy';
import type { AiMode } from '../serve/ai-routes.js';
import type { SessionPrincipal } from '../serve/sessions.js';

/** The mode a conversation starts in (D4): every action asks. */
export const DEFAULT_AI_MODE: AiMode = 'ask';

/** The hours one permission may last. */
export type DontAskHours = (typeof AI_DONT_ASK_HOURS)[number];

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

/**
 * The repos an allowance names. "Don't ask" names one copy; the wider sets are what older conversations
 * stored, which cover nothing any more.
 */
export type AiAllowanceRepos = string[] | '*';

/**
 * One "don't ask on this copy" permission of a conversation (operator ruling of 2026-12-22): `pathKey` is
 * the rule with its hours (shared/ai/approval-card.ts), `repos` the copy.
 */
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
 * `grand` whatever its severity. A `readsGrandOnly` command only reads the repo it names: a fork
 * writes a new repo (operator ruling 2026-11-30) and a backup snapshot adds objects to the backup
 * store (operator ruling ASKED:2026-12-14T08:59Z). Such a run is `safe` on any target unless its
 * params set an option that changes that repo (`--cold`, `--accept-identity-change`), and without
 * params to read it is judged like any other command. A command of class X counts as destructive.
 */
export function riskOf(args: {
  severity: 'none' | 'caution' | 'destructive';
  preview: boolean;
  target: DecisionTarget;
  readsGrandOnly?: boolean;
  /** The run's params, read for the options that make a `readsGrandOnly` run change the repo. */
  params?: Record<string, unknown>;
  /** The class of the command's signed row (contract `reversibility`). */
  reversibility?: { class: string };
}): AiApprovalRisk {
  if (args.severity === 'none' || args.preview) return 'safe';
  if (args.params && readsGrandOnlyRun({ readsGrandOnly: args.readsGrandOnly }, args.params)) {
    return 'safe';
  }
  if (isGrandTarget(args.target)) return 'grand';
  const lasting = args.severity === 'destructive' || args.reversibility?.class === 'X';
  return lasting ? 'destructive' : 'caution';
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

  /** Stop asking on one copy for `hours`; a new permission takes the place of the copy's earlier one. */
  allow(
    principal: SessionPrincipal,
    conversationId: string,
    rule: { repo: string; hours: DontAskHours }
  ): AiAllowance {
    const key = keyOf(principal, conversationId);
    const others = (this.allowanceSets.get(key) ?? []).filter(
      ({ repos }) => !repos.includes(rule.repo)
    );
    const allowance: AiAllowance = {
      id: randomUUID(),
      pathKey: dontAskRule(rule.hours),
      repos: [rule.repo],
      createdAt: this.now().toISOString(),
    };
    // At the cap the oldest makes room, so the allowance just asked for is the one kept.
    this.allowanceSets.set(key, [...others, allowance].slice(-MAX_ALLOWANCES));
    return allowance;
  }

  /**
   * Replace the conversation's allowances with the ones the account keeps for it, handed in at the
   * start of every turn: an executor that restarted holds the user's allowances again, and one the
   * user revoked while this executor was away is gone. What has no end, as every permission had before
   * 2026-12-24, and what is over is left out.
   */
  restoreAllowances(
    principal: SessionPrincipal,
    conversationId: string,
    allowances: readonly AiAllowance[]
  ): void {
    this.allowanceSets.set(
      keyOf(principal, conversationId),
      allowances.filter((a) => this.isOpen(a)).slice(-MAX_ALLOWANCES)
    );
  }

  /** Whether a permission is one of this kind and has time left. */
  private isOpen(allowance: AiAllowance): boolean {
    const until = dontAskUntil(allowance);
    return until !== undefined && this.now().getTime() < until;
  }

  /** Whether the person said not to ask on this copy, and the time is not over. */
  allows(principal: SessionPrincipal, conversationId: string, repo: string | null): boolean {
    if (repo === null) return false;
    const list = this.allowanceSets.get(keyOf(principal, conversationId)) ?? [];
    return list.some((a) => a.repos !== '*' && a.repos.includes(repo) && this.isOpen(a));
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
      allowances: (this.allowanceSets.get(key) ?? []).filter((a) => this.isOpen(a)),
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
  // The call's command and a plan step share one keyed digest form (shared fix-plan.ts, AP17) under the step key the turn's slice carries; a value the plan schema would refuse simply digests to something no plan step carries. A turn with no key matches no step and clears nothing (fail closed).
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
      reason: `"rdc ${pathKey}" cannot be undone or loses data, which always takes an approval.`,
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
  /** The signed table frees the call on its copy (approval-card.ts `runsUnasked`). */
  free?: boolean;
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
  if (risk === 'safe' || (risk === 'caution' && args.free)) return Promise.resolve(null);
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
