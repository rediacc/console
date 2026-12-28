/**
 * What a chat history and its stored reply both read of a page-sent run and of a step's call input:
 * the contract path a run names, the outcome it carries, and the masking of a call's input (see
 * ai-chat-history.ts and ai-chat-history-reply.ts).
 */

import { type AiReplyStep, boundedStepOutputs } from '@rediacc/shared/ai/seal';
import { getCommand } from '@rediacc/shared/cli-contract';
import { maskParams } from '@rediacc/shared/cli-contract/mask';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import type { RanCommand } from '../ai/context-trim.js';
import type { ChatRun } from './ai-request-schemas.js';

/** The contract path of one registry tool ("repo_list" -> "repo list"); undefined for any other tool. */
export function pathKeyOfTool(name: string): string | undefined {
  const entry = listProxyTools().find((e) => e.name === name);
  if (!entry) return undefined;
  return getCommand(entry.command)?.pathKey ?? entry.command;
}

/** The contract path a page-sent run names, from its path or its tool. */
export function pathKeyOfRun(run: ChatRun): string | undefined {
  return run.pathKey ?? (run.tool ? pathKeyOfTool(run.tool) : undefined);
}

/** The line, outcome, rows and summary a page-sent run carries, each only when present. */
export function outcomeFieldsOf(
  run: ChatRun
): Pick<RanCommand, 'commandLine' | 'ok' | 'warnings' | 'running' | 'rows' | 'summary'> {
  return {
    ...(run.commandLine ? { commandLine: run.commandLine } : {}),
    ...(run.ok === undefined ? {} : { ok: run.ok }),
    ...(run.warnings ? { warnings: true } : {}),
    ...(run.running ? { running: true } : {}),
    ...(run.rows === undefined ? {} : { rows: run.rows }),
    ...(run.summary ? { summary: run.summary } : {}),
  };
}

/** The commands of one earlier reply the model's run record names. */
export function ranCommandsOf(runs: readonly ChatRun[] | undefined): RanCommand[] {
  return (runs ?? []).flatMap((run) => {
    const pathKey = pathKeyOfRun(run);
    if (!pathKey) return [];
    return [
      {
        pathKey,
        ...outcomeFieldsOf(run),
      },
    ];
  });
}

/**
 * A call's input as the next turn's model reads it: masked by the contract's `sensitive` flags
 * (the line commandLineOf shows masks the same values) and by the secret-name rule, so the
 * history never carries a secret the model once wrote. Masking twice changes nothing, so a step the
 * page sends live and the same step stored read the same.
 */
export function maskedStepInput(
  toolName: string,
  input: Record<string, unknown>
): Record<string, unknown> {
  const entry = listProxyTools().find((e) => e.name === toolName);
  const command = entry ? getCommand(entry.command) : undefined;
  if (!command) return maskParams(undefined, input);
  const positionals = new Set(command.positionals.map((p) => p.name));
  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => {
      if (positionals.has(key)) return [key, maskParams(command, { [key]: value })[key]];
      const long = key.replaceAll('_', '-');
      return [key, maskParams(command, { [long]: value })[long]];
    })
  );
}

/**
 * `steps` with every call input masked (see {@link maskedStepInput}) and the call outputs held to
 * their bounds (shared `boundedStepOutputs`), so a page-sent history seals as the live fold does.
 */
export function maskedSteps(steps: readonly AiReplyStep[]): AiReplyStep[] {
  return boundedStepOutputs(steps).map((step) =>
    step.calls
      ? {
          ...step,
          calls: step.calls.map((call) =>
            call.input === undefined
              ? call
              : { ...call, input: maskedStepInput(call.toolName, call.input) }
          ),
        }
      : step
  );
}

/**
 * The tool call id a form's command runs under (ai-form-routes.ts): provider-safe and unique per
 * command, so the history can fold the command's run back into the `ask_form` call's result.
 */
export function formSubCallId(toolCallId: string, index: number): string {
  return `${toolCallId}_form${index}`;
}

/** The index of the form command `callId` runs, when it is one of the form `toolCallId`; else undefined. */
export function formSubCallIndex(toolCallId: string, callId: string): number | undefined {
  const prefix = `${toolCallId}_form`;
  if (!callId.startsWith(prefix)) return undefined;
  const rest = callId.slice(prefix.length);
  return /^\d{1,2}$/.test(rest) ? Number(rest) : undefined;
}
