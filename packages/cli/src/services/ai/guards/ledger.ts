/**
 * The turn ledger and the repeat guard (GR6 of PLAN-sma-guardrails, Design 8).
 *
 * The ledger is the executor's own record of what the calls of one user turn did: the outcome of
 * every state-changing call it dispatched, keyed by the hash of the exact argv (approvals.ts
 * `argvHashOf`), the repos whose read-write call failed, the refs a successful call created, and the
 * counts the turn budget (budget.ts) reads. It is written only from dispatched results (the
 * pipeline's `shape` step), never from model text, so a model cannot claim an outcome or a creation.
 *
 * The repeat guard reads it before policy:
 *
 *   - an identical state-changing call after a recorded outcome is not run again; it is answered
 *     with the earlier outcome (status, exit code and output), so a model that saw an empty result
 *     and retries does not run the command twice. A refused or held call never reaches `shape`, so
 *     it is not recorded, and its retry (after a recovery point, say) runs;
 *   - after a failed state-changing call on a repo, further changes on that repo stop for the turn
 *     and the executor asks.
 *
 * Scope: one ledger per user turn of one conversation of one principal, keyed over the dispatcher's
 * requestId (guards/pipeline.ts `AiConversationFacts.requestIdOf`, `<conversation>:<toolCallId>`):
 * the requestId prefix every call of the conversation shares, and the turn id. A card answered in
 * the middle of a turn adds to what the user authored and leaves the ledger as it was, and two
 * conversations whose turns carry the same ordinal and the same words never share one. Each recorded
 * outcome keeps the requestId of the run it came from, so a replay names that run. A host with no
 * user turns or no conversation (a null `turnId` or `requestIdOf`, as `NO_CONVERSATION_FACTS`
 * carries) keeps no ledger: the guard passes its calls.
 *
 * The guard also tells every registered sighting observer about each call before policy runs
 * ({@link onCallSighted}), whatever the host: the state digest (state.ts, GR25) records the state a
 * call's target had when it was first seen, which is when its approval card was asked.
 *
 * RAM only and bounded: the oldest turn's ledger is dropped first.
 */

import { parseRef } from '@rediacc/shared/ref';
import { isReadOnlyCommand } from '../../serve/policy.js';
import { argvHashOf } from '../approvals.js';
import type { AiToolResult } from '../tools.js';
import type { GuardCall, GuardModule, GuardStop } from './pipeline.js';

/** The code of an identical state-changing call answered with its earlier outcome; nothing ran. */
export const AI_REPEAT_REPLAYED = 'AI_REPEAT_REPLAYED';

/** The code of a change on a repo whose earlier change failed in this turn; the executor asks. */
export const AI_REPEAT_AFTER_FAILURE = 'AI_REPEAT_AFTER_FAILURE';

/** The most turn ledgers kept at once; the oldest is dropped first. */
const LEDGERS_MAX = 2048;

/** What one user turn's calls did, as the guards read it. */
export interface TurnLedger {
  /** The outcome of each dispatched state-changing call and the requestId it ran under, by argv hash. */
  readonly outcomes: Map<string, { readonly requestId: string; readonly result: AiToolResult }>;
  /** Repos (normalised refs) whose state-changing call failed this turn. */
  readonly failedRepos: Set<string>;
  /** Refs (normalised, `name` or `name:tag`) a successful call of this turn created. */
  readonly created: Set<string>;
  /** What the turn changed, for the turn budget (budget.ts). */
  readonly changes: {
    calls: number;
    readonly repos: Set<string>;
    readonly machines: Set<string>;
    shell: number;
  };
}

const ledgers = new Map<string, TurnLedger>();

function newLedger(): TurnLedger {
  return {
    outcomes: new Map(),
    failedRepos: new Set(),
    created: new Set(),
    changes: { calls: 0, repos: new Set(), machines: new Set(), shell: 0 },
  };
}

/**
 * The key of a call's turn: the principal, the conversation as the dispatcher's requestId names it
 * (the prefix a requestId of every call of the conversation shares) and the turn id; null for a host
 * with no turns or no conversation.
 */
function turnKeyOf(call: GuardCall): string | null {
  const { facts, principal } = call;
  if (facts.turnId === null || facts.requestIdOf === null) return null;
  return [principal.orgId, principal.userId, facts.requestIdOf(''), facts.turnId].join('\u0000');
}

/**
 * The ledger of the call's user turn, created on first use; null for a host with no user turns or no
 * conversation (a null `turnId` or `requestIdOf`), which keeps none.
 */
export function turnLedgerOf(call: GuardCall): TurnLedger | null {
  const key = turnKeyOf(call);
  if (key === null) return null;
  const found = ledgers.get(key);
  if (found) {
    ledgers.delete(key);
    ledgers.set(key, found);
    return found;
  }
  const created = newLedger();
  ledgers.set(key, created);
  for (const oldest of ledgers.keys()) {
    if (ledgers.size <= LEDGERS_MAX) break;
    ledgers.delete(oldest);
  }
  return created;
}

/** Forget every turn ledger (tests). */
export function clearTurnLedgers(): void {
  ledgers.clear();
}

/** Whether a call changes state: anything the contract does not annotate as a pure read. */
export function changesState(call: Pick<GuardCall, 'entry'>): boolean {
  return !isReadOnlyCommand(call.entry);
}

/** A ref in its normalised form (`name`, or `name:tag`), or null when it does not parse. */
export function normalisedRef(ref: string): string | null {
  try {
    const parsed = parseRef(ref);
    return parsed.tag === undefined ? parsed.name : `${parsed.name}:${parsed.tag}`;
  } catch {
    return null;
  }
}

/** The repo a call changes, normalised; null for a call that names none. */
export function repoOf(call: Pick<GuardCall, 'target'>): string | null {
  const name = call.target.repo?.name;
  return name === undefined ? null : (normalisedRef(name) ?? name);
}

/** The ref a successful call created: the fork `repo fork` makes, or the repo a create names. */
export function createdRefOf(call: Pick<GuardCall, 'entry' | 'command'>): string | null {
  const { entry, command } = call;
  const named = (value: unknown): string | null =>
    typeof value === 'string' && value !== '' ? value : null;
  if (entry.pathKey === 'repo fork') {
    const source = named(command.positionals.ref) ?? named(command.params.ref);
    const tag = named(command.params.tag);
    if (source === null || tag === null) return null;
    const family = normalisedRef(source)?.split(':')[0];
    return family === undefined ? null : normalisedRef(`${family}:${tag}`);
  }
  const positional = entry.createsGrand?.namePositional;
  if (positional) {
    const name = named(command.positionals[positional]);
    return name === null ? null : normalisedRef(name);
  }
  return null;
}

/** Receives each call the pipeline sees, before policy. */
export type CallSightingObserver = (call: GuardCall) => void | Promise<void>;

const observers = new Set<CallSightingObserver>();

/** Register an observer of every call the pipeline sees before policy (state.ts uses it). */
export function onCallSighted(observer: CallSightingObserver): void {
  observers.add(observer);
}

/**
 * The earlier outcome of a call, as the text the model reads in place of a second run. The output is
 * quoted whole as the run's view left it (tool-results.ts), fence included, so tool output stays
 * marked as untrusted.
 */
function replayReason(recorded: { requestId: string; result: AiToolResult }): string {
  const { requestId, result } = recorded;
  const said = `This exact call already ran in this turn (request ${requestId}), so it was not run again.`;
  if (!('exitCode' in result)) return said;
  return `${said} The earlier run ended ${result.status} with exit code ${result.exitCode}. Its output:\n${result.output}`;
}

async function repeatCheck(call: GuardCall): Promise<GuardStop | null> {
  for (const observer of observers) await observer(call);
  if (!changesState(call)) return null;
  const ledger = turnLedgerOf(call);
  if (!ledger) return null;
  const recorded = ledger.outcomes.get(argvHashOf(call.command));
  if (recorded) {
    return { verdict: 'refused', code: AI_REPEAT_REPLAYED, reason: replayReason(recorded) };
  }
  const repo = repoOf(call);
  if (repo !== null && ledger.failedRepos.has(repo)) {
    return {
      verdict: 'held',
      code: AI_REPEAT_AFTER_FAILURE,
      reason: `An earlier change on ${repo} failed in this turn, so further changes on it wait for the user.`,
    };
  }
  return null;
}

function repeatShape(call: GuardCall, result: AiToolResult): AiToolResult {
  if (!changesState(call) || !('exitCode' in result)) return result;
  const ledger = turnLedgerOf(call);
  const requestId = call.facts.requestIdOf?.(call.toolCallId);
  if (!ledger || requestId === undefined) return result;
  ledger.outcomes.set(argvHashOf(call.command), { requestId, result });
  const repo = repoOf(call);
  if (result.status === 'failed') {
    if (repo !== null) ledger.failedRepos.add(repo);
    return result;
  }
  const created = createdRefOf(call);
  if (created !== null) ledger.created.add(created);
  return result;
}

/** The `repeat` slot (Design 1): the repeat guard over the turn ledger. */
export const repeatGuard: GuardModule = {
  slot: 'repeat',
  check: repeatCheck,
  shape: repeatShape,
};
