/**
 * The approval and mode judgements of ai-routes.ts: the modes the policy disables for a caller, and what the executor makes of an approval (destructive, grand repo, step-up). Moved out so the route module stays under the line budget.
 */

import { isTypedName } from '@rediacc/shared/ai/approval-card';
import {
  approvalOf,
  isPreviewRun,
  isStepUpMethod,
  logsInWithPassword,
  type NamedRepo,
} from '@rediacc/shared/auth';
import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import {
  type AiDisableableMode,
  type DecisionTarget,
  disabledAiModes,
} from '@rediacc/shared/policy';
import { auditApproval, auditRefusal } from '../ai/approval-audit.js';
import { approvalCardOf } from '../ai/approval-card.js';
import { isGrandTarget } from '../ai/autonomy.js';
import { callTargetRef } from '../ai/tools.js';
import { effectivePolicyOf } from '../config/policy-record.js';
import { toolRequestId } from './ai-chat-tools.js';
import type { ApprovalRequest } from './ai-routes.js';
import { prepareCommand } from './command-dispatch.js';
import type { ExecutorAuditEvent } from './deps.js';
import { resolveExecutorTarget } from './policy.js';
import type { SessionPrincipal } from './sessions.js';

/** Refusal code of an approval of a destructive or grand-repo command that names no step-up method. */
export const AI_APPROVAL_STEPUP_REQUIRED = 'AI_APPROVAL_STEPUP_REQUIRED';

/** Refusal code of an approval whose card asks for a name that was not typed, or not that one. */
export const AI_APPROVAL_NAME_REQUIRED = 'AI_APPROVAL_NAME_REQUIRED';

/** A request these routes refuse before any policy work. */
export class BadAiRequest extends Error {}

/** The modes the policy disables for this caller (D6), in `AI_DISABLEABLE_MODES` order. */
export function disabledModesFor(
  config: RdcConfig,
  principal: SessionPrincipal
): AiDisableableMode[] {
  const effective = effectivePolicyOf(config);
  if (!effective) return [];
  return disabledAiModes(effective, {
    userEmail: principal.userEmail,
    ...(principal.teamSlug ? { teamSlug: principal.teamSlug } : {}),
  });
}

function stringOf(name: string | null, bag: Record<string, unknown>): string | undefined {
  const value = name ? bag[name] : undefined;
  return typeof value === 'string' ? value : undefined;
}

/** The refusal of an approval without the name its card asks for, which is worked out again here. */
function nameRefusal(
  { command, typedName }: ApprovalRequest,
  name: string | undefined
): Record<string, unknown> | undefined {
  if (name === undefined || isTypedName(typedName, name)) return undefined;
  return {
    error: `Approving "rdc ${command.pathKey}" needs the name "${name}" typed. If the page shows no field for it, reload the page.`,
    code: AI_APPROVAL_NAME_REQUIRED,
    typedName: name,
  };
}

/**
 * What the executor itself makes of an approval: whether the command is destructive (and not a
 * preview) and whether its target is a grand repo, and the refusal of an approval that lacks the step-up
 * method or the typed name it needs.
 */
export async function judgeApproval(
  body: ApprovalRequest,
  config: RdcConfig | undefined
): Promise<
  | {
      grand: boolean;
      destructive: boolean;
      repo: string | null;
      /** The copy the card offers "don't ask" for; undefined where it offers none. */
      dontAskFor: string | undefined;
      entry: ContractCommand;
      target: DecisionTarget;
    }
  | { refusal: Record<string, unknown> }
> {
  const { pathKey, params, positionals } = body.command;
  const { entry } = prepareCommand(pathKey, params, positionals);
  // The run's own way to its target: a create or a restore names its repository in a place of its own, and a
  // second way of reading it let a new original be approved without the step-up.
  const machineName =
    stringOf(entry.machineOption, params) ?? stringOf(entry.machinePositional, positionals);
  const target = await resolveExecutorTarget(
    entry,
    callTargetRef(entry, { params, positionals }, machineName),
    config
  );
  const grand = isGrandTarget(target);
  const destructive = entry.severity === 'destructive' && !isPreviewRun(entry, params);
  const card = approvalCardOf({ entry, command: body.command, target, config, userTexts: [] });
  const judged = {
    grand,
    destructive,
    repo: target.repo?.name ?? null,
    entry,
    target,
    dontAskFor: card.dontAskFor,
  };
  if (body.decision !== 'approve') return judged;
  const { tier } = approvalOf(entry, { params, repo: repoOf(target) });
  const firstLogin = logsInWithPassword(pathKey, params);
  const refusal =
    stepUpRefusal(body, { ...judged, firstLogin, passkey: tier === 'tap' }) ??
    nameRefusal(body, card.typedName);
  return refusal ? { refusal } : judged;
}

/** The repository a run acts on, as its config tells: what is not known to be a copy counts as an original. */
function repoOf({ repo }: DecisionTarget): NamedRepo {
  if (!repo) return 'none';
  return repo.state === 'fork' ? 'fork' : 'grand';
}

/** What the executor found out about a command that an approval has to live up to. */
interface Held {
  grand: boolean;
  destructive: boolean;
  repo: string | null;
  firstLogin: boolean;
  /** The one rule asks for the passkey (`approvalOf`). */
  passkey: boolean;
}

/** Why a command needs a step-up, or undefined when it needs none. */
function holdReason(held: Held): string | undefined {
  if (held.grand) return `targets the grand repo "${held.repo}"`;
  if (held.destructive) return 'is destructive';
  if (held.firstLogin) return 'logs in to a new machine with a password';
  return held.passkey ? 'always asks for the passkey' : undefined;
}

/** The refusal of an approval that names no step-up method, for a destructive or grand-repo command or a first login with a password. */
function stepUpRefusal(
  { command, stepUpMethod }: ApprovalRequest,
  held: Held
): Record<string, unknown> | undefined {
  const { grand, destructive } = held;
  const why = holdReason(held);
  if (why === undefined || isStepUpMethod(stepUpMethod)) return undefined;
  return {
    error: `Approving "rdc ${command.pathKey}" needs a fresh re-authentication: the command ${why}.`,
    code: AI_APPROVAL_STEPUP_REQUIRED,
    grand,
    destructive,
  };
}

type AuditSink = ((event: ExecutorAuditEvent) => Promise<void>) | undefined;

/** Audit one redeemed answer; an approval whose record cannot be delivered loses its grant. */
export async function recordApproval(
  audit: AuditSink,
  ledger: {
    revokeGrant(
      principal: SessionPrincipal,
      conversationId: string,
      command: ApprovalRequest['command']
    ): void;
  },
  principal: SessionPrincipal,
  body: ApprovalRequest,
  judged: { destructive: boolean }
): Promise<void> {
  try {
    await auditApproval(audit, {
      principal,
      decision: body.decision,
      pathKey: body.command.pathKey,
      destructive: judged.destructive,
      requestId: toolRequestId(body.conversationId, body.toolCallId),
    });
  } catch (error) {
    ledger.revokeGrant(principal, body.conversationId, body.command);
    throw error;
  }
}

/** Audit the refusal of an approval the executor judged needs a step-up. */
export function recordRefusal(
  audit: AuditSink,
  principal: SessionPrincipal,
  body: ApprovalRequest,
  refusal: { destructive?: unknown }
): Promise<void> {
  return auditRefusal(audit, {
    principal,
    pathKey: body.command.pathKey,
    destructive: Boolean(refusal.destructive),
    requestId: toolRequestId(body.conversationId, body.toolCallId),
  });
}
