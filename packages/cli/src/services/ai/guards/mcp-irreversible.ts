/**
 * The `mcp-irreversible` slot of the guard pipeline (GR2 of PLAN-sma-security-first, Design 2 of
 * PLAN-sma-guardrails, finding K1 in the private program record). The hosted MCP route has no
 * approval card: its gate (`MCP_GATE`) holds nothing and grants nothing, so until the approval tap
 * lands (PLAN-cli-approval-tap AP6) a call that cannot be undone is refused there rather than run.
 *
 * Until the reversibility table lands (PLAN-sma-guardrails GR8), X-class means a command of severity
 * `destructive`. Such a call from an agent grant's principal (the hosted MCP route and the
 * on-premise daemon's same route, `SessionPrincipal.agentGrantId`) is refused with
 * {@link IRREVERSIBLE_CLI_ONLY} and the CLI line that runs it, unless its resolved target is a fork:
 * a machine, a datastore, a cluster, a call that names no repository and an original repo are all
 * refused. The slot runs right after `decide`, so a call `decide` refuses or routes through
 * confirmation (an original repo under a grand-repo opt-in) keeps that answer. A chat principal never
 * carries `agentGrantId`, so the chat's own holds and cards are untouched. PLAN-sma-guardrails GR2b
 * turns this refusal into AP6's `PENDING_APPROVAL`.
 *
 * A call the person approved on the approve page (serve/mcp-approval.ts, `grantSpent`) passes when it can be undone: they
 * saw the exact command and signed it. Which commands may be put to them is `grantMayAsk`; it is asked again here, so
 * a yes never carries a delete or a command of class X through this slot.
 *
 * One delete is the exception: `repo delete` of one original and nothing beside it, on a connection whose person ticked it,
 * with a yes that took their passkey and the typed name (serve/mcp-delete.ts). Its gate says so (`deletes`).
 */

import { cliLineOf } from '@rediacc/shared/ai/suggestion';
import { grantMayAsk, grantMayAskDelete } from '@rediacc/shared/approval';
import type { GuardCall, GuardModule, GuardStop } from './pipeline.js';

/** The code of an X-class call the hosted MCP route refuses on a target that is not a fork. */
export const IRREVERSIBLE_CLI_ONLY = 'IRREVERSIBLE_CLI_ONLY';

/** What the call changes, as the refusal names it. */
function targetLabel(call: GuardCall): string {
  const { repo, machine, subject } = call.target;
  if (repo) return `the original repo ${repo.name}`;
  if (subject) return subject;
  if (machine) return `the machine ${machine}`;
  return 'a target that is not a fork';
}

/** Whether the yes that was spent covers a call of this kind. */
function approvedByPerson(call: GuardCall): boolean {
  if (call.gate?.deletes === true) return grantMayAskDelete(call.entry, call.command);
  return grantMayAsk(call.entry, call.command).ok;
}

/** Not frozen: the pipeline's tests spy on every slot's `check`, as on the pass-throughs. */
export const mcpIrreversibleGuard: GuardModule = {
  slot: 'mcp-irreversible',
  check(call): GuardStop | null {
    if (call.principal.agentGrantId === undefined) return null;
    if (call.entry.severity !== 'destructive') return null;
    if (call.target.repo?.state === 'fork') return null;
    if (call.grantSpent === true && approvedByPerson(call)) return null;
    const line = cliLineOf(call.command);
    return {
      verdict: 'refused',
      code: IRREVERSIBLE_CLI_ONLY,
      reason: `"rdc ${call.entry.pathKey}" cannot be undone and would change ${targetLabel(call)}, which is not a fork, so the hosted MCP route does not run it. Ask the user to run it from the CLI: ${line}`,
      next: { run: line },
    };
  },
};
