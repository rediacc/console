/**
 * What an outside AI hears when the hosted MCP route does not run its call. It has no approval card, and nothing it
 * sends is a confirmation. A held call is put to the person on the approve page where that is possible
 * (mcp-approval.ts), and the AI hears where the person says yes ({@link personAnswer}). Every other one is refused
 * with the exact line the person can run.
 *
 * The line comes from the checked call, never from words of the model, and the text says what it would change.
 * `missing` names a right a person can give a connection; the server in front adds where (mcp-host/call.ts).
 */
import type { CallToolResult } from '@modelcontextprotocol/server';
import { cliLineOf } from '@rediacc/shared/ai/suggestion';
import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { AiToolResult } from '../ai/tools.js';
import type { NotAsked, PersonAnswer } from './mcp-approval.js';
import { APPROVAL_WAIT_MS } from './mcp-approval.js';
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

/** The code of a call that waits for the person's yes. */
export const PENDING_APPROVAL = 'PENDING_APPROVAL';

/** The hour and minute a request ends, for a person who may be anywhere. */
const endsAt = (iso: string): string => `${iso.slice(11, 16)} UTC`;

/** The answer while the person has not said yes; undefined when they did, or could not be asked. */
export function personAnswer(said: PersonAnswer, asked: Asked): CallToolResult | undefined {
  const { line } = personRuns(asked);
  const refused = (message: string, extra: Record<string, unknown> = {}) =>
    toolError('POLICY_DENIED', message, { decisionCode: 'CONFIRMATION_REQUIRED', ...extra });
  switch (said.kind) {
    case 'waiting': {
      const { approveUrl, matchCode, expiresAt } = said;
      const seconds = Math.round(APPROVAL_WAIT_MS / 1000);
      const lead =
        said.asked === 'now'
          ? 'The person has to approve this first.'
          : 'The person has not answered yet.';
      return toolError(
        PENDING_APPROVAL,
        `${lead} Nothing has run. They see the exact command and approve it with their passkey at ${approveUrl} (code ${matchCode}). Show them this link and the code, then call the same tool again with the same arguments: it waits up to ${seconds} seconds for their answer. The request ends at ${endsAt(expiresAt)}. The command: \`${line}\`.${stakes(asked.entry)}`,
        { next: { url: approveUrl }, matchCode, expiresAt }
      );
    }
    case 'declined':
      return refused(
        `The person declined \`${line}\`. Nothing was changed. Do not ask for it again; ask them what they want instead.`,
        { declined: true }
      );
    case 'spent':
      return refused(
        `The approval of \`${line}\` has ended or was already used. This call ran nothing. If the person still wants it, call the same tool again to ask them anew.`
      );
    case 'busy':
      return refused(
        `The person was not asked about \`${line}\`: ${said.reason || 'another request waits for them'}. Nothing was changed.`
      );
    default:
      return undefined;
  }
}

/** What a person can do about not having been asked; nothing for a command that is never put to them. */
const ASK_HINTS: Partial<Record<NotAsked, string>> = {
  'old-connection':
    ' This connection was made before connections could ask for an approval; a new one can.',
  unavailable:
    ' The person could not be asked for an approval, since the account server gave no answer.',
};

/** The answer for a call that was held or refused, in words that lead on. */
export function refusedCall(answer: Held, asked: Asked, notAsked?: NotAsked): CallToolResult {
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
      `This connection cannot run rdc ${entry.pathKey}, because it would change ${what}. Nothing was changed. ${text}${(notAsked && ASK_HINTS[notAsked]) ?? ''}`,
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
