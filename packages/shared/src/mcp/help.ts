/**
 * The `help` tool of both MCP servers: the exact line of a command and the docs, found by a few words, so that an
 * AI does not make a command up. It runs nothing, reads only the public index (knowledge/source.ts) and needs no
 * right of a grant. On 2026-12-25 claude.ai wrote `rdc repo create name@machine`, a line the CLI refuses.
 */
import { WK_SITE_ORIGIN } from '../config/well-known.generated.js';
import type { Found, KnowledgeSearch, SearchKind } from './knowledge/search.js';

export const HELP_TOOL = 'help';

const QUERY_MAX = 200;
const EXCERPT_MAX = 700;

/** The tool as both servers list it. The description states what it does and asks nothing of the model. */
export const HELP_TOOL_WIRE = {
  name: HELP_TOOL,
  title: 'Rediacc help',
  description:
    'Looks up rdc commands and the Rediacc documentation by a few English words. Answers with the exact command line and its options, the tool that runs it, and excerpts of the docs with links. Reads public documentation only and changes nothing.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      query: {
        type: 'string',
        minLength: 1,
        maxLength: QUERY_MAX,
        description: 'A few English words, for example "create repository" or "restore one file"',
      },
      kind: {
        type: 'string',
        enum: ['any', 'commands', 'docs'],
        description: 'What to look in (default: any)',
      },
    },
    required: ['query'],
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  // Clients that load tools on demand (Claude Code) have this one from the start.
  _meta: { 'anthropic/alwaysLoad': true },
};

/** How a tool the index names stands to the connection that asks. */
export type ToolReach = 'here' | 'not-here';

export interface HelpContext {
  reachOf: (tool: string) => ToolReach;
  /** Where a person makes a connection with other rights; absent on the local server, which has none. */
  connectionsUrl?: string;
}

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}

function whoRuns({ run }: Found['commands'][number], context: HelpContext): string {
  if (run.kind === 'tool') {
    if (context.reachOf(run.tool) === 'here') return `Runs here with the tool ${run.tool}.`;
    const wider = context.connectionsUrl
      ? ` A connection that has the tool ${run.tool} is made at ${context.connectionsUrl}.`
      : '';
    return `Not available in this connection: the person runs the line in their terminal.${wider}`;
  }
  const secret =
    run.kind === 'handoff' && run.secret
      ? ' It takes a secret, which the person types in the terminal and never in the chat.'
      : '';
  return `No tool runs it: the person runs the line in their terminal.${secret}`;
}

function commandText(hit: Found['commands'][number], context: HelpContext): string {
  return [
    `rdc ${hit.path} ${hit.signature}`.trim(),
    `  ${clip(hit.purpose, 300)}`,
    ...(hit.example ? [`  Example: ${hit.example}`] : []),
    `  ${whoRuns(hit, context)}`,
  ].join('\n');
}

function docText({ title, heading, url, text }: Found['docs'][number]): string {
  const name = heading && heading !== title ? `${title}: ${heading}` : title;
  return `${name}\n  ${WK_SITE_ORIGIN}${url}\n  ${clip(text, EXCERPT_MAX)}`;
}

/** What one look-up answers. */
export function helpText(found: Found, context: HelpContext): string {
  const none = found.commands.length === 0 && found.docs.length === 0;
  if (none) return 'Nothing found. Try other English words, for example the thing and the action.';
  return [
    ...(found.weak ? ['Weak match: check that it really fits.'] : []),
    ...(found.commands.length > 0
      ? ['COMMANDS', ...found.commands.map((hit) => commandText(hit, context))]
      : []),
    ...(found.also.length > 0
      ? [
          `Also: ${found.also.map(({ path, purpose }) => `rdc ${path} (${clip(purpose, 90)})`).join('; ')}`,
        ]
      : []),
    ...(found.docs.length > 0 ? ['DOCS', ...found.docs.map(docText)] : []),
  ].join('\n\n');
}

/** Said to a call whose arguments are not usable. */
export const HELP_USAGE = 'help takes a query of a few words, and kind: any, commands or docs.';

const KINDS: ReadonlySet<unknown> = new Set(['any', 'commands', 'docs']);

/** The answer to one `help` call, or undefined when its arguments are not usable. */
export async function answerHelp(
  knowledge: KnowledgeSearch,
  args: Record<string, unknown>,
  context: HelpContext
): Promise<string | undefined> {
  const { query, kind = 'any' } = args;
  if (typeof query !== 'string' || query.trim() === '' || !KINDS.has(kind)) return undefined;
  return helpText(await knowledge.search(query.slice(0, QUERY_MAX), kind as SearchKind), context);
}
