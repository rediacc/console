/**
 * The resume of a chat turn after an approval (operator report 2026-11-30, bench-eu).
 *
 * A turn that holds a command ends on its `approval_required` event, and an approval only leaves a
 * single-use grant for that exact command (approvals.ts). Nothing re-ran the held call: the page
 * showed the step as running forever, and a second click found the token spent. The page now sends
 * the next turn with `resume`, naming each approved call by its tool call id, tool and input. Each
 * one is run here through the chat's own tool, so `decide()`, the autonomy gate and the grant apply
 * exactly as on the first call, under the same tool call id, so the page's held step turns into the
 * run with its outcome. The grant is consumed by that run, so a held call runs once: a resume whose
 * grant is gone (spent, rejected, expired, or another argv) runs nothing and answers
 * `AI_APPROVAL_SPENT` instead of minting a fresh approval card. A call the autonomy gate allows
 * with no approval has no grant to consume, so a resume that names it runs it again. The model then reads each call and
 * its result as its own tool step and goes on from there.
 */

import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import type { ModelMessage, ToolSet } from 'ai';
import { modelOutputOf } from '../ai/tool-results.js';
import { approvalResultOf, COMMAND_REJECTED, toolResultEventOf } from '../ai/tools.js';

/** The code of a resumed call whose approval grant is gone, so nothing ran. */
export const AI_APPROVAL_SPENT = 'AI_APPROVAL_SPENT';

/** One approved call the page asks the turn to run before the model goes on. */
export interface ResumedCall {
  toolCallId: string;
  tool: string;
  input: Record<string, unknown>;
}

const spent = (tool: string) => ({
  status: 'refused' as const,
  code: AI_APPROVAL_SPENT,
  reason: `The approval of this ${tool} call was already used, rejected or has expired, so nothing ran. An approved command runs once; ask again to run it.`,
});

/** A tool's execute as a resumed call invokes it; a ToolSet types each input as its own. */
type ResumeExecute = (
  input: Record<string, unknown>,
  options: { toolCallId: string; messages: ModelMessage[]; abortSignal?: AbortSignal }
) => unknown;

/** The output of one resumed call: its run, its refusal, or AI_APPROVAL_SPENT when its grant is gone. */
async function outputOf(
  host: { tools: ToolSet; abortSignal?: AbortSignal },
  call: ResumedCall
): Promise<unknown> {
  const { toolCallId, tool: toolName, input } = call;
  // The resumed call's input is checked by the tool itself, as on the first call.
  const execute = host.tools[toolName]?.execute as ResumeExecute | undefined;
  if (!execute) {
    return {
      status: 'refused',
      code: COMMAND_REJECTED,
      reason: `There is no ${toolName} tool to resume.`,
    };
  }
  let output: unknown;
  try {
    output = await execute(input, {
      toolCallId,
      messages: [],
      ...(host.abortSignal ? { abortSignal: host.abortSignal } : {}),
    });
  } catch (error) {
    output = { status: 'failed', error: error instanceof Error ? error.message : String(error) };
  }
  // No grant: the call is not run, and no fresh approval card is minted for it.
  return approvalResultOf(output) ? spent(toolName) : output;
}

/**
 * Run each approved call through `tools`, emitting its `tool_call` and `tool_result` events, and
 * return the model messages that record the calls and their results.
 */
export async function runResumedCalls(
  calls: readonly ResumedCall[],
  host: {
    tools: ToolSet;
    emit: (event: AiEvent) => void;
    commandLineOf?: (name: string, input: unknown) => string | undefined;
    abortSignal?: AbortSignal;
  }
): Promise<ModelMessage[]> {
  const messages: ModelMessage[] = [];
  for (const call of calls) {
    if (host.abortSignal?.aborted) break;
    const { toolCallId, tool: toolName, input } = call;
    const commandLine = host.commandLineOf?.(toolName, input);
    host.emit({
      type: 'tool_call',
      toolCallId,
      name: toolName,
      input,
      ...(commandLine ? { commandLine } : {}),
    });
    const output = await outputOf(host, call);
    host.emit(toolResultEventOf({ toolCallId, output }));
    messages.push(
      { role: 'assistant', content: [{ type: 'tool-call', toolCallId, toolName, input }] },
      {
        role: 'tool',
        content: [{ type: 'tool-result', toolCallId, toolName, output: modelOutputOf(output) }],
      }
    );
  }
  return messages;
}
