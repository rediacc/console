/**
 * What an outside AI hears when the hosted MCP route does not run its call. It has no approval card, and a
 * confirmation is never granted here (MCP_GATE), so a call that needs one is refused with the exact line the person
 * can run, instead of being asked for again: until 2026-12-25 the answer said "call again with confirm", and that
 * call failed. The approval of the person itself comes with AP6 of PLAN-cli-approval-tap.
 *
 * The line comes from the checked call, never from words of the model, and the text says what it would change.
 * `missing` names a right a person can give a connection; the server in front adds where (mcp-host/call.ts).
 */
import type { CallToolResult } from '@modelcontextprotocol/server';
import { cliLineOf } from '@rediacc/shared/ai/suggestion';
import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { AiToolResult } from '../ai/tools.js';
import { toolError } from './mcp-call-result.js';
import { targetFrom } from './mcp-call-scope.js';

type Held = Extract<AiToolResult, { status: 'refused' | 'approval_required' }>;

interface Asked {
  entry: ContractCommand;
  request: { params: Record<string, unknown>; positionals: Record<string, unknown> };
}

/** The refusals that only say that no right for this original was given. */
const NO_RIGHT = 'AGENT_OPT_IN_MISSING';

const SHELL = 'repo exec';

/** What is at stake, from the signed table (config/command-reversibility-table.ts), never from the command's name. */
function stakes({ reversibility }: ContractCommand): string {
  if (reversibility?.class === 'X') return ' It cannot be undone.';
  return reversibility?.needsRecoveryPoint
    ? ' It can lose data that only a backup brings back.'
    : '';
}

/** The line for the person, and what to say with it. */
function personRuns({ entry, request }: Asked): { line: string; text: string } {
  const line = cliLineOf({ pathKey: entry.pathKey, ...request });
  const shell =
    entry.pathKey === SHELL
      ? ' The command in it was written by an AI: read it before running it.'
      : '';
  return {
    line,
    text: `Only the person can run it, in their own terminal: \`${line}\`.${stakes(entry)}${shell}`,
  };
}

/** The answer for a call that was held or refused, in words that lead on. */
export function refusedCall(answer: Held, asked: Asked): CallToolResult {
  const { entry, request } = asked;
  if (answer.code === 'COMMAND_REJECTED') {
    return toolError('INVALID_REQUEST', answer.reason, { decisionCode: answer.code });
  }
  const { line, text } = personRuns(asked);
  const repo = targetFrom(
    entry.repoOption,
    entry.repoPositional,
    request.params,
    request.positionals
  );
  const what = repo ? `the original repository ${repo}` : 'something that is no fork';
  const extra = { decisionCode: answer.code, next: { run: line } };
  const noRight = answer.code === NO_RIGHT;
  if (answer.status === 'approval_required' || (noRight && entry.destructive === true)) {
    return toolError(
      'POLICY_DENIED',
      `This connection cannot run rdc ${entry.pathKey}, because it would change ${what}. Nothing was changed. ${text}`,
      extra
    );
  }
  if (noRight) {
    return toolError(
      'POLICY_DENIED',
      `This connection has no right to change or create ${what}. Nothing was changed. The person can also run it in their own terminal: \`${line}\`.`,
      { ...extra, missing: 'original' }
    );
  }
  return toolError('POLICY_DENIED', `${answer.reason} Nothing was changed.`, {
    ...extra,
    ...(answer.next ? { next: answer.next } : {}),
  });
}
