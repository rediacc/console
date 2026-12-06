/**
 * AI tools (D9 and D10 of PLAN-console-ai-providers): the LM1 registry's
 * executor-served entries become AI SDK tools that run in process.
 *
 * Every call takes the executor's own path, in its order: `prepareCommand`
 * refuses an unknown, non-proxyable or smuggled-flag call; the target is
 * resolved from the session config the command will run against
 * (`resolveExecutorTarget`); and `authorize`, the executor's enforcement point
 * for `decide()` (PLAN-rmcp-decide.md D3), answers before anything is
 * dispatched. Nothing here judges a command itself.
 *
 * The principal is an agent, always, and this module is what makes it one: the
 * loop host hands over the verified session principal and, for a chat bound to
 * an agent grant, that grant's opt-ins. A tool's input is the registry's
 * schema, so a model cannot name a principal kind or an opt-in: a field the
 * schema does not declare is refused before anything else, including a
 * contract flag the registry leaves out (`--debug`, `--yes`), and
 * `prepareCommand` still refuses anything the contract does not declare. Without a grant the opt-ins are empty (`source: 'none'`), so
 * `decide()` refuses grand-repo and cluster mutations for the agent.
 *
 * A `needs_confirmation` answer, or a hold the chat's autonomy gate places on
 * an allowed call (autonomy.ts), runs nothing: the tool returns an
 * `approval_required` result carrying the exact command and its risk,
 * {@link stopOnApproval} ends the turn on it, and the loop issues the
 * single-use approval token (approvals.ts) in the `approval_required` event.
 * The only confirmation a call here claims is the grant an approved token left
 * for exactly its argv, consumed by that one call.
 *
 * Command output is untrusted (untrusted.ts): stripped and stored whole under a handle, and the
 * model reads a fenced compact view of it within a token budget (tool-results.ts).
 */

import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import { jsonSchema, type StopCondition, type ToolSet, tool } from 'ai';
import { modelOutputOf } from './tool-results.js';
import { DESCRIBE_COMMAND_TOOL, describeCommandTool } from './tools/describe.js';
import { runAiTool } from './tools/run.js';
import type { AiToolContext, AiToolResult } from './tools/types.js';

/** The gate seam lives with the guard pipeline (guards/pipeline.ts); its two types keep this path for their readers. */
export type { AiGateCall, AiToolGate } from './guards/pipeline.js';
export { COMMAND_REJECTED } from './guards/pipeline.js';
export {
  DESCRIBE_COMMAND_SEVERITY,
  DESCRIBE_COMMAND_TOOL,
  type DescribeAnswer,
  describeCommand,
} from './tools/describe.js';
export {
  callTargetRef,
  checkedCommandOf,
  requestOf,
  targetFrom,
  VIEW_SWITCHES,
} from './tools/request.js';
export { runAiTool, runStatusOf } from './tools/run.js';
export {
  type AiToolContext,
  type AiToolResult,
  type AiToolRun,
  type AiToolSpec,
  NO_GRANT,
} from './tools/types.js';

/** The registry entries the AI may call: the ones the executor serves. */
function aiToolEntries(): readonly McpToolEntry[] {
  return listProxyTools();
}

/** The AI SDK tool set of one chat, keyed by registry tool name. */
export function buildAiTools(ctx: AiToolContext): ToolSet {
  const tools: ToolSet = { [DESCRIBE_COMMAND_TOOL]: describeCommandTool() };
  for (const entry of aiToolEntries()) {
    tools[entry.name] = tool({
      description: entry.description,
      inputSchema: jsonSchema<Record<string, unknown>>(entry.inputSchema),
      execute: (input, options) =>
        runAiTool(ctx, entry, input, {
          toolCallId: options.toolCallId,
          ...(options.abortSignal ? { abortSignal: options.abortSignal } : {}),
        }),
      toModelOutput: ({ output }) => modelOutputOf(output),
    });
  }
  return tools;
}

function isApprovalResult(output: unknown): boolean {
  return (output as { status?: unknown } | null)?.status === 'approval_required';
}

/** The approval request a tool result carries, or null for any other result. */
export function approvalResultOf(
  output: unknown
): Extract<AiToolResult, { status: 'approval_required' }> | null {
  return isApprovalResult(output)
    ? (output as Extract<AiToolResult, { status: 'approval_required' }>)
    : null;
}

/** A stop condition that ends the turn after a step whose tool results include an approval request. */
export const stopOnApproval: StopCondition<ToolSet> = ({ steps }) =>
  steps.at(-1)?.toolResults.some((part) => isApprovalResult(part.output)) ?? false;

/**
 * The `tool_result` event of one tool result that is not an approval request (the loop turns an
 * approval request into `approval_required` with the token it issues).
 */
export function toolResultEventOf(part: { toolCallId: string; output: unknown }): AiEvent {
  const status = (part.output as { status?: unknown } | null)?.status;
  return {
    type: 'tool_result',
    toolCallId: part.toolCallId,
    ok: status === 'ok',
    ...(status === 'warnings' ? { warnings: true } : {}),
    output: part.output,
  };
}
