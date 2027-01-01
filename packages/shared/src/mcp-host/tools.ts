/**
 * `tools/list` for the hosted Worker, built from the one shared registry (agent/plans/PLAN-rmcp-remote-worker.md Design 1, PLAN-rmcp-local-mcp.md LM1).
 *
 * Only `surface === 'proxy'` tools are served, filtered by the grant's scope, in the registry's order (sorted by UTF-16 code units), so two calls under one scope answer byte-identical lists. The wire shape of each entry is the one the local stdio server emits for the same tool (D18), which `packages/shared/src/mcp/__tests__/tools-list.snapshot.json` records: the SDK's JSON Schema output names its draft in `$schema` and carries no `additionalProperties` key.
 */

import { HELP_TOOL_WIRE } from '../mcp/help.js';
import { listProxyTools, type McpToolEntry } from '../mcp/registry.js';
import { wireDescription, wireFieldDescription, wireTitle } from '../mcp/wire.js';
import { omitKey } from '../utils/omit-key.js';
import { type GrantScope, scopeAdmitsTool } from './scope.js';

/** The draft the local server's schema conversion stamps on every input schema. */
const JSON_SCHEMA_DRAFT = 'https://json-schema.org/draft/2020-12/schema';

export interface WireTool {
  name: string;
  title: string;
  description: string;
  inputSchema: { type: 'object'; [key: string]: unknown };
  annotations: McpToolEntry['annotations'];
  _meta?: Record<string, unknown>;
}

function byCodeUnits(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function withShortText(field: unknown): unknown {
  if (typeof field !== 'object' || field === null) return field;
  const { description } = field as { description?: unknown };
  return typeof description === 'string'
    ? { ...field, description: wireFieldDescription(description) }
    : field;
}

function wireInputSchema(entry: McpToolEntry): WireTool['inputSchema'] {
  const rest = omitKey(entry.inputSchema, 'additionalProperties');
  // `confirm` stays out: this server never grants a confirmation (serve/mcp-refusal.ts), so the field would only mislead.
  const properties = Object.fromEntries(
    Object.entries(entry.inputSchema.properties ?? {})
      .filter(([name]) => name !== 'confirm')
      .map(([name, field]) => [name, withShortText(field)])
  );
  return { $schema: JSON_SCHEMA_DRAFT, ...rest, properties, type: 'object' };
}

function toWireTool(entry: McpToolEntry): WireTool {
  return {
    name: entry.name,
    title: wireTitle(entry.name),
    description: wireDescription(entry.name, entry.description),
    inputSchema: wireInputSchema(entry),
    annotations: { ...entry.annotations },
  };
}

/** The tools a grant with `scope` sees and `help`, which needs no right, in the registry's order. */
export function listGrantTools(scope: GrantScope): WireTool[] {
  const { inputSchema, ...help } = HELP_TOOL_WIRE;
  const tools = [
    { ...help, inputSchema: { $schema: JSON_SCHEMA_DRAFT, ...inputSchema } },
    ...listProxyTools()
      .filter((entry) => scopeAdmitsTool(scope, entry))
      .map(toWireTool),
  ];
  return tools.sort((a, b) => byCodeUnits(a.name, b.name));
}
