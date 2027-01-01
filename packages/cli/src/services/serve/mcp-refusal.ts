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
import type { DecisionTarget } from '@rediacc/shared/policy';
import { CLI_IN_CONTAINER } from '../ai/guards/cli-in-container.js';
import { IRREVERSIBLE_CLI_ONLY } from '../ai/guards/mcp-irreversible.js';
import type { AiToolResult } from '../ai/tools.js';
import type { NotAsked, PersonAnswer } from './mcp-approval.js';
import { APPROVAL_WAIT_MS } from './mcp-approval.js';
import { toolError } from './mcp-call-result.js';

type Held = Extract<AiToolResult, { status: 'refused' | 'approval_required' }>;

interface Asked {
  entry: ContractCommand;
  request: { params: Record<string, unknown>; positionals: Record<string, unknown> };
  /** What the executor resolved the call to. */
  target?: DecisionTarget;
  /** Why a name of the call is not in the config; the call then changed nothing for that reason first. */
  unknown?: string;
}

/** The refusals that only say that no right for this original was given. */
const NO_RIGHT = 'AGENT_OPT_IN_MISSING';

/** What is at stake, from the signed table (config/command-reversibility-table.ts), never from the command's name. */
function stakes({ reversibility, pathKey }: ContractCommand): string {
  if (pathKey === 'repo delete') {
    return ' The app stops at once. The machine keeps the disk of an original for at least seven days; until then the person can bring it back, and after that it is gone for good.';
  }
  if (reversibility?.class === 'X') return ' It cannot be undone.';
  return reversibility?.needsRecoveryPoint
    ? ' It can lose data that only a backup brings back.'
    : '';
}

/** Stands beside every line that is meant for the person. */
const AI_WROTE_IT = ' An AI wrote this command, so they should read it first.';

/** The line for the person, and what to say with it: an AI chose the command, so they read it first. */
function personRuns({ entry, request }: Asked): { line: string; text: string } {
  const line = cliLineOf({ pathKey: entry.pathKey, ...request });
  return {
    line,
    text: `The person can run it in their own terminal: \`${line}\`.${stakes(entry)}${AI_WROTE_IT}`,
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
    case 'no-memory':
      return refused(
        `The person approved \`${line}\`, but the command service could not reach its memory of used approvals, and without it no delete runs. Nothing was changed. If it says so again, this server has no such memory (a self-hosted one never has), and the person deletes it in their own terminal: \`${line}\`.`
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

/** What the call would change, from the target the executor resolved and not from the words of the call. */
function wouldChange({ entry, target }: Asked): string {
  const { repo, machine, subject } = target ?? {};
  if (repo) {
    return entry.createsGrand
      ? `make the original repository ${repo.name}`
      : `change the original repository ${repo.name}`;
  }
  if (subject) return `change ${subject}`;
  return machine ? `change the machine ${machine}` : 'change something that is no copy';
}

/** A next step that is another command than the refused one; the refused one is never the next step. */
function otherStep({ next }: Held, line: string): { next?: { run: string } } {
  const run = next && 'run' in next ? next.run : undefined;
  return run && run !== line ? { next: { run } } : {};
}

/** Any refusal but the ones a person can lift: the reason stands, and no way around it is offered. */
function policyRefusal(
  { code, reason }: Held,
  step: ReturnType<typeof otherStep>,
  instead: string
): CallToolResult {
  const read = code === CLI_IN_CONTAINER ? AI_WROTE_IT : '';
  return toolError('POLICY_DENIED', `${reason}${read} Nothing was changed.${instead}`, {
    decisionCode: code,
    ...step,
  });
}

/**
 * The answer for a call that was held or refused, in words that lead on. The refused command goes only into
 * `person.run`, with the warning beside it: `next.run` is what an AI may do itself.
 */
export function refusedCall(answer: Held, asked: Asked, notAsked?: NotAsked): CallToolResult {
  const { entry, unknown } = asked;
  if (answer.code === 'COMMAND_REJECTED' || unknown) {
    const why = unknown ? `${unknown} Nothing was changed.` : answer.reason;
    return toolError('INVALID_REQUEST', why, { decisionCode: answer.code });
  }
  const { line, text } = personRuns(asked);
  const step = otherStep(answer, line);
  const instead = step.next ? ` Possible here: \`${step.next.run}\`.` : '';
  const extra = { decisionCode: answer.code, person: { run: line }, ...step };
  if (answer.status === 'approval_required') {
    return toolError(
      'POLICY_DENIED',
      `This connection cannot run rdc ${entry.pathKey}, because it would ${wouldChange(asked)}. Nothing was changed. ${text}${(notAsked && ASK_HINTS[notAsked]) ?? ''}`,
      extra
    );
  }
  if (answer.code === NO_RIGHT) {
    return toolError(
      'POLICY_DENIED',
      `This connection has no right to ${wouldChange(asked)}. Nothing was changed.${instead} ${text}`,
      { ...extra, missing: 'original' }
    );
  }
  if (answer.code === IRREVERSIBLE_CLI_ONLY) {
    return toolError(
      'POLICY_DENIED',
      `This connection cannot run rdc ${entry.pathKey}, because it cannot be undone and would ${wouldChange(asked)}. Nothing was changed. ${text}`,
      extra
    );
  }
  return policyRefusal(answer, step, instead);
}
