/**
 * The turn budget (GR6 of PLAN-sma-guardrails, Design 8): per user turn, in every mode, at most 5
 * state-changing calls, 1 machine and 3 repos changed, and 3 read-write shell commands. A call over
 * the budget is held and the executor asks; the user's next turn starts a fresh budget.
 *
 * The limits are org settings with these defaults, the org policy's `aiTurnBudget` (shared
 * policy/schema.ts, read by {@link orgTurnBudgetSettings} from the config the call's gate came with):
 * an org may lower them freely and raise them to at most {@link TURN_BUDGET_MAX_FACTOR} times the
 * defaults, so no setting switches the guard off ({@link turnBudgetOf}). The counts live in the turn ledger (ledger.ts) and grow only from
 * dispatched calls (the pipeline's `shape` step), so a refused or held call spends nothing.
 *
 * Until the shell classifier (GR15, GR16) lands every shell command counts as read-write.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { type EffectivePolicy, mergePolicies, PolicyDocumentSchema } from '@rediacc/shared/policy';
import { boundEffectivePolicy } from '../../config/policy-record.js';
import { changesState, repoOf, turnLedgerOf } from './ledger.js';
import type { GuardCall, GuardModule, GuardStop } from './pipeline.js';

/** The code of a call over the turn budget; the executor asks before it runs. */
export const AI_TURN_BUDGET = 'AI_TURN_BUDGET';

/** One turn's limits. */
export interface TurnBudget {
  /** State-changing calls dispatched in one turn. */
  readonly stateChangingCalls: number;
  /** Distinct machines a machine command changed in one turn. */
  readonly machinesChanged: number;
  /** Distinct repos changed in one turn. */
  readonly reposChanged: number;
  /** Read-write shell commands in one turn. */
  readonly readWriteShell: number;
}

/** Design 8's defaults. */
export const TURN_BUDGET_DEFAULTS: TurnBudget = Object.freeze({
  stateChangingCalls: 5,
  machinesChanged: 1,
  reposChanged: 3,
  readWriteShell: 3,
});

/** How far above a default an org setting may go. */
export const TURN_BUDGET_MAX_FACTOR = 4;

/** The commands that run a shell command on a machine or in a container. */
export const SHELL_COMMANDS: ReadonlySet<string> = new Set(['repo exec', 'term connect']);

/** An org's settings, any field absent or malformed. */
export interface TurnBudgetSettings {
  readonly stateChangingCalls?: unknown;
  readonly machinesChanged?: unknown;
  readonly reposChanged?: unknown;
  readonly readWriteShell?: unknown;
}

/**
 * The effective limits for an org's settings: a whole number from 0 up to {@link TURN_BUDGET_MAX_FACTOR}
 * times the default; a value above that is clamped to it, and a missing, negative or non-numeric one
 * keeps the default.
 */
export function turnBudgetOf(settings: TurnBudgetSettings | undefined): TurnBudget {
  const limit = (key: keyof TurnBudget): number => {
    const fallback = TURN_BUDGET_DEFAULTS[key];
    const value = settings?.[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback;
    return Math.min(Math.floor(value), fallback * TURN_BUDGET_MAX_FACTOR);
  };
  return Object.freeze({
    stateChangingCalls: limit('stateChangingCalls'),
    machinesChanged: limit('machinesChanged'),
    reposChanged: limit('reposChanged'),
    readWriteShell: limit('readWriteShell'),
  });
}

/** The machine a machine command changes, or null for a call that is not one. */
function changedMachineOf(call: GuardCall): string | null {
  if (call.entry.domain !== 'machine') return null;
  const named = call.target.machine ?? call.command.positionals.name ?? call.command.params.machine;
  return typeof named === 'string' && named !== '' ? named : '(unnamed)';
}

function overBudget(call: GuardCall, budget: TurnBudget): string | null {
  const ledger = turnLedgerOf(call);
  if (!ledger) return null;
  const { changes } = ledger;
  if (changes.calls + 1 > budget.stateChangingCalls) {
    return `this turn already ran ${changes.calls} state-changing calls, the most one turn may run (${budget.stateChangingCalls})`;
  }
  const repo = repoOf(call);
  if (repo !== null && !changes.repos.has(repo) && changes.repos.size + 1 > budget.reposChanged) {
    return `this turn already changed ${changes.repos.size} repos, the most one turn may change (${budget.reposChanged})`;
  }
  const machine = changedMachineOf(call);
  if (
    machine !== null &&
    !changes.machines.has(machine) &&
    changes.machines.size + 1 > budget.machinesChanged
  ) {
    return `this turn already changed ${changes.machines.size} machine(s), the most one turn may change (${budget.machinesChanged})`;
  }
  if (SHELL_COMMANDS.has(call.entry.pathKey) && changes.shell + 1 > budget.readWriteShell) {
    return `this turn already ran ${changes.shell} read-write shell commands, the most one turn may run (${budget.readWriteShell})`;
  }
  return null;
}

/** Count one dispatched state-changing call against its turn's budget. */
function countDispatched(call: GuardCall): void {
  const changes = turnLedgerOf(call)?.changes;
  if (!changes) return;
  changes.calls += 1;
  const repo = repoOf(call);
  if (repo !== null) changes.repos.add(repo);
  const machine = changedMachineOf(call);
  if (machine !== null) changes.machines.add(machine);
  if (SHELL_COMMANDS.has(call.entry.pathKey)) changes.shell += 1;
}

/**
 * The `turn-budget` slot for an org settings source: holds a call over the turn's budget and counts
 * every dispatched state-changing call.
 */
export function turnBudgetGuard(
  settingsOf: (call: GuardCall) => TurnBudgetSettings | undefined
): GuardModule {
  return {
    slot: 'turn-budget',
    check(call): GuardStop | null {
      if (!changesState(call)) return null;
      const over = overBudget(call, turnBudgetOf(settingsOf(call)));
      if (over === null) return null;
      return {
        verdict: 'held',
        code: AI_TURN_BUDGET,
        reason: `The turn budget stops this call: ${over}. The user decides whether to go on.`,
      };
    },
    shape(call, result) {
      if (changesState(call) && 'exitCode' in result) countDispatched(call);
      return result;
    },
  };
}

/**
 * The effective policy a config carries: the policy records bound to a remote config, else the
 * `policy` field of a local-file config, the sources serve/policy.ts authorizes against (the same
 * reading as ai-approval.ts `effectivePolicyOf`). A malformed local document carries none.
 */
function effectivePolicyOf(config: RdcConfig): EffectivePolicy | null {
  const bound = boundEffectivePolicy(config);
  if (bound) return bound;
  if (config.remote !== undefined || config.policy === undefined) return null;
  const parsed = PolicyDocumentSchema.safeParse(config.policy);
  return parsed.success ? mergePolicies(parsed.data) : null;
}

/**
 * The org settings of a call: the org policy's `aiTurnBudget`, read from the config the call carries
 * (the session's, which the chat host's gate and the MCP route's gate run under). A team policy's is
 * ignored; absent, every limit keeps its default.
 */
export function orgTurnBudgetSettings(
  call: Pick<GuardCall, 'config'>
): TurnBudgetSettings | undefined {
  if (!call.config) return undefined;
  return effectivePolicyOf(call.config)?.org?.aiTurnBudget;
}

/** The `turn-budget` slot (Design 1) as registry.ts places it. */
export const turnBudget: GuardModule = turnBudgetGuard(orgTurnBudgetSettings);
