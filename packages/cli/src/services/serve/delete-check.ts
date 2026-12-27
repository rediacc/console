/**
 * Before a person is asked to approve the deletion of an original for a connected AI: whether its machine could keep the
 * disk if it were deleted now. A yes that no machine can carry out costs a person a passkey tap and a typed name for nothing.
 * It is asked again on every call for the same delete, so a machine that is away at that moment does not use up a yes.
 */
import type { CallToolResult } from '@modelcontextprotocol/server';
import { parseRef } from '@rediacc/shared/ref';
import { lineWithinLimits } from '../core/outside-names.js';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../core/request-context.js';
import type { Executor } from '../executor/types.js';
import { canKeepDeleted } from '../repo/can-keep-deleted.js';
import type { AgentGrantHandle } from './agent-grant-session.js';
import { toolError } from './mcp-call-result.js';
import { isLimited } from './mcp-call-scope.js';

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
      const kept = await canKeepDeleted(place, tag ? `${name}:${tag}` : name);
      if (kept.ok) return undefined;
      return toolError(
        'POLICY_DENIED',
        `${lineWithinLimits(kept.message)} The person was not asked, and nothing was changed.`,
        { decisionCode: kept.code }
      );
    }
  );
}
