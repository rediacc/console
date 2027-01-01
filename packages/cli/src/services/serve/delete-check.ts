/**
 * Before a person is asked to approve the deletion of an original for a connected AI: whether its machine could keep the
 * disk if it were deleted now. A yes that no machine can carry out costs a person a passkey tap and a typed name for nothing.
 * So does one for an app that the config counts as a copy, which a machine never keeps, and one for an app that lies aside
 * already: its seven days have begun, and the page would promise them anew.
 * It is asked again on every call for the same delete, so a machine that is away at that moment does not use up a yes.
 */
import type { CallToolResult } from '@modelcontextprotocol/server';
import { parseRef } from '@rediacc/shared/ref';
import { kindOf } from '../../commands/repo-delete-week.js';
import { utcTime } from '../../utils/utc-time.js';
import { configService } from '../config/config-resources.js';
import { lineWithinLimits } from '../core/outside-names.js';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../core/request-context.js';
import type { Executor } from '../executor/types.js';
import { canKeepDeleted } from '../repo/can-keep-deleted.js';
import { entryOf, listDeleted } from '../repo/deleted-week.js';
import { olderDiskOf } from '../repo/two-disks.js';
import type { AgentGrantHandle } from './agent-grant-session.js';
import { toolError } from './mcp-call-result.js';
import { isLimited } from './mcp-call-scope.js';

interface Refusal {
  code: string;
  message: string;
}

/** The end of the week of an app that its machine keeps already; undefined when it does not, or cannot say. */
async function keptUntil(machine: string, guid: string): Promise<string | undefined> {
  try {
    const list = await listDeleted(machine, { asIs: true, repository: guid });
    const entry = entryOf(list, guid);
    // An app that lives there with an older disk of it beside is not deleted.
    if (!entry || olderDiskOf(list, guid)) return undefined;
    return entry.earliestEnd ?? entry.until ?? '';
  } catch {
    // The question after this one names what is wrong with the machine.
    return undefined;
  }
}

async function whyNot(machine: string, repository: string): Promise<Refusal | undefined> {
  const record = await configService.getRepository(repository);
  if (record && (await kindOf(record)) === 'copy') {
    const message = `"${repository}" counts as a copy in this config, and no machine keeps a copy that is deleted.`;
    return { code: 'is_a_copy', message };
  }
  const until = record && (await keptUntil(machine, record.repositoryGuid));
  if (until !== undefined) {
    const when = until === '' ? '' : `, until ${utcTime(until)} at the earliest`;
    const message = `"${repository}" is deleted already. "${machine}" still keeps its disk${when}, and the person can bring it back.`;
    return { code: 'already_deleted', message };
  }
  const kept = await canKeepDeleted(machine, repository);
  return kept.ok ? undefined : kept;
}

/** Why the person is not asked, or undefined when the machine can keep the disk. */
export async function cannotKeep(
  executor: Executor,
  { config, scope }: AgentGrantHandle,
  /** The app as the person would sign it: with its tag and its machine (`pinnedCall`). */
  ref: string
): Promise<CallToolResult | undefined> {
  const { name, tag, place } = parseRef(ref);
  if (!place) throw new Error('A delete is asked about without its machine');
  return await runInRequestContext(
    {
      output: createOutputState(),
      stdout: [],
      stderr: [],
      agent: true,
      executor,
      config: createRequestConfigScope(config),
      ...(isLimited(scope) ? { limits: { machines: scope.machines, repos: scope.repos } } : {}),
    },
    async () => {
      const why = await whyNot(place, tag ? `${name}:${tag}` : name);
      if (!why) return undefined;
      return toolError(
        'POLICY_DENIED',
        `${lineWithinLimits(why.message)} The person was not asked, and nothing was changed.`,
        { decisionCode: why.code }
      );
    }
  );
}
