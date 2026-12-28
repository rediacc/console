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
 *     and the executor asks; an approval of exactly that call lets it run.
 *
 * Scope: one ledger per user turn of one conversation of one principal, keyed over the dispatcher's
 * requestId (guards/pipeline.ts `AiConversationFacts.requestIdOf`, `<conversation>:<toolCallId>`):
 * the requestId prefix every call of the conversation shares, and the turn id. A card answered in
 * the middle of a turn adds to what the user authored and leaves the ledger as it was, and two
 * conversations whose turns carry the same ordinal and the same words never share one. A replay tells
 * the model what the earlier run answered and what is left to do, never a requestId: it is random, says
 * nothing to the model, and makes two equal conversations differ. A host with no
 * user turns or no conversation (a null `turnId` or `requestIdOf`, as `NO_CONVERSATION_FACTS`
 * carries) keeps no ledger: the guard passes its calls.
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
  /** The outcome of each dispatched state-changing call, by argv hash. */
  readonly outcomes: Map<string, AiToolResult>;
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

/**
 * The commands that make a machine, a cluster or a datastore, by the positional that names it. A new repository is known by
 * `createsGrand` of the contract. guard-provenance.test.ts compares this list with the contract.
 */
export const MAKES_RESOURCE: ReadonlyMap<string, string> = new Map([
  ['machine add', 'name'],
  ['machine provision', 'name'],
  ['cluster create', 'cluster'],
  ['datastore create', 'datastore'],
]);

const namedText = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;

/** The fork that a `repo fork` makes; on another machine (`to`) it gets a family of its own (`elsewhereKey` of the command). */
function forkRefOf({ positionals, params }: GuardCall['command']): string | null {
  const source = namedText(positionals.ref) ?? namedText(params.ref);
  const tag = namedText(params.tag);
  const to = namedText(params.to);
  const family = source === null ? undefined : normalisedRef(source)?.split(':')[0];
  if (family === undefined || tag === null) return null;
  return normalisedRef(`${to === null ? family : `${family}-${to}`}:${tag}`);
}

/** The ref a successful call created: the fork `repo fork` makes, or what a command that makes something names. */
export function createdRefOf(call: Pick<GuardCall, 'entry' | 'command'>): string | null {
  const { entry, command } = call;
  if (entry.pathKey === 'repo fork') return forkRefOf(command);
  const positional = entry.createsGrand?.namePositional ?? MAKES_RESOURCE.get(entry.pathKey);
  const name = positional === undefined ? null : namedText(command.positionals[positional]);
  return name === null ? null : normalisedRef(name);
}

/**
 * The earlier outcome of a call, as the text the model reads in place of a second run. The output is
 * quoted whole as the run's view left it (tool-results.ts), fence included, so tool output stays
 * marked as untrusted.
 */
function replayReason(result: AiToolResult): string {
  const said =
    'This exact call already ran in this turn, so it was not run again, and calling it once more gives this same answer.';
  if (result.status === 'running') return `${said} ${result.note}`;
  if (!('exitCode' in result)) return said;
  const next =
    result.status === 'failed'
      ? 'Do not repeat it: change what the output says is wrong, use another command, or tell the user what failed.'
      : 'Go on from that result.';
  return `${said} ${next} The earlier run ended ${result.status} with exit code ${result.exitCode}. Its output:\n${result.output}`;
}

function repeatCheck(call: GuardCall): GuardStop | null {
  if (!changesState(call)) return null;
  const ledger = turnLedgerOf(call);
  if (!ledger) return null;
  const recorded = ledger.outcomes.get(argvHashOf(call.command));
  if (recorded) {
    return { verdict: 'refused', code: AI_REPEAT_REPLAYED, reason: replayReason(recorded) };
  }
  const repo = repoOf(call);
  if (repo !== null && ledger.failedRepos.has(repo) && !call.gate?.takeGrant(call.command)) {
    return {
      verdict: 'held',
      code: AI_REPEAT_AFTER_FAILURE,
      reason: `An earlier change on ${repo} failed in this turn, so further changes on it wait for the user.`,
    };
  }
  return null;
}

function repeatShape(call: GuardCall, result: AiToolResult): AiToolResult {
  const isRunning = result.status === 'running';
  if (!changesState(call) || !(isRunning || 'exitCode' in result)) return result;
  const ledger = turnLedgerOf(call);
  if (!ledger) return result;
  ledger.outcomes.set(argvHashOf(call.command), result);
  // It made nothing yet that a later call could count on.
  if (isRunning) return result;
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
