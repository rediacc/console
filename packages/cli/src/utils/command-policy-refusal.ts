/** Command-policy refusals: the decision command, the agent opt-in texts and the refusal error, split out of command-policy.ts. */
import { isDeleteCommand } from '@rediacc/shared/auth';
import { type ContractCommand } from '@rediacc/shared/cli-contract';
import { POLICY_DEFAULTS } from '@rediacc/shared/config/defaults';
import {
  type Decision,
  type DecisionCommand,
  type DecisionTarget,
  isClusterLifecycleCommand,
} from '@rediacc/shared/policy';
import { COMMAND_METADATA } from '../config/command-metadata.js';
import { t } from '../i18n/index.js';
import { auditLog } from '../services/core/audit-log.js';
import { isGrandGuarded } from '../services/policy/grand-guard.js';
import { wayBackOf } from '../services/repo/way-back.js';
import { ERROR_CODES, type NextAction } from '../types/errors.js';
import { CliExitError } from './cli-exit-error.js';
import { isRepoAllowedByGrandEnv } from './grand-env.js';
import {
  isOverrideLegitimate,
  OVERRIDE_VAR_CLUSTER,
  OVERRIDE_VAR_GRAND,
  overrideOrigin,
} from './process-ancestry.js';

/** The root option a `needs_confirmation` retry repeats the asked-for name in (cli.ts registers it). */
export const CONFIRM_GRAND_FLAG = '--confirm-grand';

/** The `createsGrand` fields that name the repo a creating command makes. */
export interface CreatedNameBinding {
  namePositional: string;
  nameOption?: string;
}

/**
 * The contract fields `decide` reads. A hidden command has no contract entry (`rdc run`), so its
 * guard flags come from COMMAND_METADATA, the source the contract is generated from. `params` are the options of the run, which
 * decide for a command that changes an original with some of them alone; `undefined` says that the caller cannot see them.
 */
export function decisionCommandOf(
  commandPath: string,
  entry: ContractCommand | undefined,
  params: Record<string, unknown> | undefined
): DecisionCommand {
  const meta = COMMAND_METADATA[commandPath] as
    | {
        grandGuard?: boolean;
        readsGrandOnly?: boolean;
        createsGrand?: CreatedNameBinding;
        forkBlocked?: boolean;
        agentBlocked?: boolean;
      }
    | undefined;
  const source = entry ?? meta;
  return {
    pathKey: commandPath,
    destructive: entry?.destructive === true,
    grandGuard: isGrandGuarded(source, params),
    createsGrand: source?.createsGrand !== undefined,
    forkBlocked: source?.forkBlocked === true,
    agentBlocked: source?.agentBlocked === true,
  };
}

/**
 * Record that an agent ran a cluster operation through a legitimate operator opt-in.
 * actor.kind is stamped `agent` automatically by auditLog. Best-effort: an audit-log failure
 * never blocks the allowed operation.
 */
export function auditClusterOverride(commandPath: string, subject: string | undefined): void {
  try {
    const xdg = process.env.XDG_CONFIG_HOME ?? `${process.env.HOME ?? ''}/.config`;
    auditLog(`${xdg}/rediacc`, {
      command: commandPath,
      paths: subject ? [subject] : [],
      outcome: 'ok',
      reason: `${OVERRIDE_VAR_CLUSTER} override honored`,
    });
  } catch {
    /* audit-log failure must never block the operation */
  }
}

/** The grand-repo refusal for an agent, naming an opt-in the agent set itself when there is one. */
function grandOptInMessage(name: string): string {
  if (isRepoAllowedByGrandEnv(name) && !isOverrideLegitimate(OVERRIDE_VAR_GRAND)) {
    const key =
      overrideOrigin() === 'unverified'
        ? 'errors.agent.grandGuardUnverified'
        : 'errors.agent.grandGuardOverride';
    return t(key, { name });
  }
  return t('errors.agent.grandGuard', { name });
}

/** The create-gate refusal for an agent, naming an opt-in the agent set itself when there is one. */
function createOptInMessage(name: string): string {
  if (isRepoAllowedByGrandEnv(name) && !isOverrideLegitimate(OVERRIDE_VAR_GRAND)) {
    const key =
      overrideOrigin() === 'unverified'
        ? 'errors.agent.createGuardUnverified'
        : 'errors.agent.createGuardOverride';
    return t(key, { name });
  }
  return t('errors.agent.createGuard', { name });
}

/** The agent opt-in refusal: the cluster, create or grand-repo text by the command's kind. */
function optInMessage(command: DecisionCommand, name: string): string {
  if (isClusterLifecycleCommand(command)) {
    return t('errors.agent.clusterOpBlocked', { command: command.pathKey });
  }
  return command.createsGrand ? createOptInMessage(name) : grandOptInMessage(name);
}

/**
 * Whether the grand-repo rule refused a ref the config does not name. Such a ref counts as a grand
 * so the refusal stands, but calling it a grand repository would be false: it was not found.
 */
function refusedAsUnknown(
  decision: Decision,
  command: DecisionCommand,
  target: DecisionTarget
): boolean {
  if (target.repo?.state !== 'unresolved') return false;
  if (command.createsGrand || isClusterLifecycleCommand(command)) return false;
  return UNKNOWN_REPO_CODES.has(decision.code);
}

const UNKNOWN_REPO_CODES: ReadonlySet<string> = new Set([
  'AGENT_OPT_IN_MISSING',
  'GRAND_REPO_DENIED',
  'CONFIRMATION_REQUIRED',
]);

/** The not-found refusal, with the opt-in a human may still set (a proxy client's config names no repo). */
function unknownRepoMessage(decision: Decision, command: DecisionCommand, name: string): string {
  const message = t('errors.agent.unresolvedRepo', { command: command.pathKey, name });
  if (decision.code !== 'AGENT_OPT_IN_MISSING') return message;
  return `${message}\n\n${t('errors.agent.unresolvedRepoOptIn', { name })}`;
}

/** The message of a refusal, chosen by its stable code. */
function decisionMessage(
  decision: Decision,
  command: DecisionCommand,
  target: DecisionTarget
): string {
  const name = target.repo?.name ?? POLICY_DEFAULTS.UNNAMED_REPO;
  if (refusedAsUnknown(decision, command, target)) {
    return unknownRepoMessage(decision, command, name);
  }
  switch (decision.code) {
    case 'AGENT_BLOCKED':
      return t('errors.agent.commandBlocked', { command: command.pathKey });
    case 'FORK_BLOCKED':
      return t('errors.agent.forkBlocked', { command: command.pathKey });
    case 'AGENT_OPT_IN_MISSING':
      return optInMessage(command, name);
    case 'POLICY_DENIED':
      return t('errors.agent.policyDenied', { command: command.pathKey });
    case 'GRAND_REPO_DENIED':
    case 'PASSKEY_REQUIRED':
      return t('errors.agent.grandRepoDenied', { command: command.pathKey, name });
    case 'CLUSTER_OPS_DENIED':
      return t('errors.agent.clusterOpsDenied', { command: command.pathKey });
    case 'CONFIRMATION_REQUIRED':
      return t('errors.agent.confirmationRequired', {
        command: command.pathKey,
        name,
        flag: CONFIRM_GRAND_FLAG,
        value: decision.next?.confirm?.value ?? name,
      });
    case 'ALLOWED':
      return decision.reason;
  }
}

/** A refusal as the CLI error: the message, then the code, the reason and the way past. */
export function refusalError(
  decision: Decision,
  command: DecisionCommand,
  target: DecisionTarget,
  wayBack?: NextAction
) {
  const { code, next } = decision;
  const unknown = refusedAsUnknown(decision, command, target);
  const reason = unknown
    ? `"${target.repo?.name}" names no repository in this config (not found), so it counts as a grand.`
    : decision.reason;
  return new CliExitError(
    ERROR_CODES.VALIDATION_ERROR,
    decisionMessage(decision, command, target),
    {
      details: [
        code,
        reason,
        // A fork of a repository that does not exist is no way past.
        ...(next?.run && !unknown ? [next.run] : []),
        ...(next?.confirm ? [`${CONFIRM_GRAND_FLAG} ${next.confirm.value}`] : []),
      ],
      ...(wayBack && { next: wayBack }),
    }
  );
}

/** {@link refusalError}, which names the way back too when the app is deleted and a machine still keeps it, unless the command wants it gone. */
export async function refusalFor(
  decision: Decision,
  command: DecisionCommand,
  target: DecisionTarget
): Promise<CliExitError> {
  const asksBack = refusedAsUnknown(decision, command, target) && !isDeleteCommand(command.pathKey);
  const name = asksBack ? target.repo?.name : undefined;
  return refusalError(decision, command, target, name ? await wayBackOf(name) : undefined);
}
