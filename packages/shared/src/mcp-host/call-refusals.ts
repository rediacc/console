/** The refusals of a hosted `tools/call`: their shape, and which right or config a call is missing. */

import type { CallToolResult } from '@modelcontextprotocol/server';
import type { McpToolEntry } from '../mcp/registry.js';
import type { GrantContext } from './scope.js';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** An `isError` result whose `structuredContent` carries the code, the message, and any extra fields. */
export function toolError(
  code: string,
  message: string,
  extra: Record<string, unknown> = {}
): CallToolResult {
  return {
    content: [{ type: 'text', text: message }],
    structuredContent: { code, message, ...extra },
    isError: true,
  };
}

export function structured(result: CallToolResult): Record<string, unknown> {
  return isRecord(result.structuredContent) ? result.structuredContent : {};
}

export function messageOf(result: CallToolResult, fallback: string): string {
  const message = structured(result).message;
  return typeof message === 'string' ? message : fallback;
}

/** The argument names that select a config: the CLI's global `--config` and the spellings a client may use for it. */
const CONFIG_ARGUMENTS = ['config', 'config_id', 'configId'] as const;

/** The refusal when an argument names a config other than the grant's own (D55, Design 4), or undefined. The check runs before a slot is taken and before anything is forwarded. */
export function configRefusal(
  grant: GrantContext,
  args: Record<string, unknown>
): CallToolResult | undefined {
  for (const key of CONFIG_ARGUMENTS) {
    const named = args[key];
    if (named === undefined || named === null) continue;
    if (typeof named !== 'string' || named !== grant.configId) {
      return toolError(
        'REDIACC_GRANT_SCOPE',
        'This grant serves one config; the call names another. Remove the config argument or ask the user for a grant on that config.',
        { argument: key }
      );
    }
  }
  return undefined;
}

/** The refusal of a tool the grant does not admit: which right is missing and where a person gives it. */
export function outsideRights(
  { scope }: GrantContext,
  entry: McpToolEntry,
  connectionsUrl: string
): CallToolResult {
  const readOnly = scope.readOnly && !entry.annotations.readOnlyHint;
  const why = readOnly
    ? `This connection is read-only, so it cannot run ${entry.name}.`
    : `This connection was made without the tool ${entry.name}.`;
  return toolError(
    'POLICY_DENIED',
    `${why} Nothing was changed. The person can make a connection that has it at ${connectionsUrl}, or run rdc ${entry.command} in their terminal; the help tool gives the exact line.`,
    { missing: readOnly ? 'write' : 'tool', next: { url: connectionsUrl } }
  );
}

/** The rights a person can give a connection, as the executor's refusal names the missing one. */
const GIVABLE: ReadonlySet<unknown> = new Set(['machine', 'repository', 'original']);

/** The executor does not know the portal's address, so a refusal for a right a person can give gets it here. */
export function withWhere(result: CallToolResult, connectionsUrl: string): CallToolResult {
  const said = structured(result);
  if (result.isError !== true || !GIVABLE.has(said.missing)) return result;
  const where = `The person can make a connection that allows it at ${connectionsUrl}.`;
  const next = isRecord(said.next) ? said.next : {};
  return toolError(String(said.code), `${messageOf(result, 'Refused.')} ${where}`, {
    ...said,
    message: `${messageOf(result, 'Refused.')} ${where}`,
    next: { ...next, url: connectionsUrl },
  });
}
