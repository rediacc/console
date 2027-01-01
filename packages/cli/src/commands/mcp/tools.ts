import type {
  CallToolResult,
  InputRequiredResult,
  McpServer,
  ServerContext,
} from '@modelcontextprotocol/server';
import { getCommand } from '@rediacc/shared/cli-contract';
import { dashProblem } from '@rediacc/shared/cli-contract/call-words';
import { shellQuote } from '@rediacc/shared/command-line/contract-index';
import { answerHelp, HELP_KINDS, HELP_TOOL_WIRE, HELP_USAGE } from '@rediacc/shared/mcp/help';
import { publicKnowledge } from '@rediacc/shared/mcp/knowledge/source';
import {
  FOREIGN_TEXT_NOTE,
  wireDescription,
  wireFieldDescription,
  wireTitle,
} from '@rediacc/shared/mcp/wire';
import { z } from 'zod';
import {
  SETTINGS_FILE,
  settingsFileOf,
  settingsFileReason,
} from '../../services/redact/settings-files.js';
import { PRINTS_A_FILE, pieceFor, withLookBehind } from '../../services/redact/window.js';
import { createSessionRedactor } from '../../services/serve/ai-redactor.js';
import { pageOf, RESULT_PAGE_CHARS } from '../../services/serve/result-page.js';
import { CUSTOM_TOOLS } from './custom-tools.js';
import {
  type ExecutionResult,
  executeRdcCommand,
  personRefusal,
  runUnderPolicy,
} from './executor.js';
import type { McpServerOptions } from './server.js';
import {
  buildToolsFromContract,
  type ToolDef,
  type ToolPoll,
  toolAnnotations,
} from './tool-factory.js';

export type { ToolDef } from './tool-factory.js';

export { RESULT_PAGE_CHARS };

/** The tools whose long output an agent reads in full, page by page; each takes a `page` argument. */
const PAGEABLE_TOOLS = new Set(['job_logs', 'repo_logs', 'config_audit_log']);

/** The `page` field of a pageable tool: 1 (the default) is the first page, the cursor of a page names the next. */
const PAGE_FIELD = z
  .number()
  .int()
  .min(1)
  .optional()
  .describe(
    `Page of a result longer than ${RESULT_PAGE_CHARS} characters, from 1; pass the cursor a page returned to read the next one. Each page re-runs the command, so a log that grows between pages can repeat or skip text at a page boundary.`
  );

function withPaging(tool: ToolDef): ToolDef {
  if (!PAGEABLE_TOOLS.has(tool.name)) return tool;
  if ('page' in tool.schema) throw new Error(`MCP tool ${tool.name} already has a page field`);
  return { ...tool, schema: { ...tool.schema, page: PAGE_FIELD }, pageable: true };
}

/** The `confirm` field of a destructive grand-guarded tool: the value a `needs_confirmation` refusal names, for a client that cannot elicit. */
const CONFIRM_FIELD = z
  .string()
  .optional()
  .describe(
    'Confirmation value a refusal of this tool named (the repository it would change); pass it to run the command on a grand repository.'
  );

function withConfirm(tool: ToolDef): ToolDef {
  if (!tool.isDestructive || getCommand(tool.commandPath)?.grandGuard !== true) return tool;
  if ('confirm' in tool.schema)
    throw new Error(`MCP tool ${tool.name} already has a confirm field`);
  return { ...tool, schema: { ...tool.schema, confirm: CONFIRM_FIELD } };
}

/** Build the complete list of MCP tools (contract-derived + custom). */
export function buildAllTools(): ToolDef[] {
  return [...buildToolsFromContract(), ...CUSTOM_TOOLS].map(withPaging).map(withConfirm);
}

/** What a polling tool returns: the last run's result, how long the call waited, and the hint when it hit the ceiling. */
interface PolledResult extends Omit<ExecutionResult, 'next'> {
  next?: ExecutionResult['next'] | 'job_wait';
  waited_ms: number;
  nextPollSeconds?: number;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Repeat one tool's command until its data is final, it fails, or the next run would pass the ceiling. Each run
 * gets the time left before the ceiling and no more, so the call never outlasts it; a run that would get less
 * than half an interval is not started, and the latest result answers with the poll hint.
 */
async function runPolled(
  poll: ToolPoll,
  run: (timeoutMs: number) => Promise<ExecutionResult>
): Promise<PolledResult> {
  const started = Date.now();
  let last: ExecutionResult | undefined;
  for (;;) {
    const remaining = poll.ceilingMs - (Date.now() - started);
    if (last && remaining < poll.intervalMs / 2) return hinted(last, poll, Date.now() - started);
    const result = await run(remaining);
    last = result;
    const waited = Date.now() - started;
    if (!result.success || poll.done(result.data)) return { ...result, waited_ms: waited };
    if (waited + poll.intervalMs >= poll.ceilingMs) return hinted(result, poll, waited);
    await sleep(poll.intervalMs);
  }
}

/** A still-running result with the hint to call the tool again. */
function hinted(result: ExecutionResult, poll: ToolPoll, waited: number): PolledResult {
  return {
    ...result,
    waited_ms: waited,
    next: 'job_wait',
    nextPollSeconds: poll.intervalMs / 1000,
  };
}

/** A file the child printed, as an assistant reads it: its bytes came one character each (executor.ts). */
function withFileText<R extends ExecutionResult | PolledResult>(
  tool: ToolDef,
  args: Record<string, unknown>,
  result: R
): R {
  const { success, data } = result;
  if (tool.commandPath !== PRINTS_A_FILE || !success || typeof data !== 'string') return result;
  return { ...result, data: pieceFor(args, Buffer.from(data, 'latin1'), createSessionRedactor()) };
}

/** Why this server does not run a call, before any child starts; undefined for a call it runs. */
function notRunHere(
  tool: ToolDef,
  args: Record<string, unknown>,
  argv: string[]
): { code: string; message: string } | undefined {
  const entry = getCommand(tool.commandPath);
  const byOption = Object.fromEntries(
    (entry?.options ?? []).map(({ long }) => [long, args[long.replaceAll('-', '_')]])
  );
  const dash = entry && dashProblem(entry, args, byOption);
  if (dash) return { code: 'VALIDATION_ERROR', message: dash };
  // A file of passwords (services/redact/settings-files.ts).
  const file = settingsFileOf(tool.commandPath, args);
  if (file === undefined) return undefined;
  const line = ['rdc', ...argv].map(shellQuote).join(' ');
  return { code: SETTINGS_FILE, message: settingsFileReason(file, line) };
}

/** The answer to a call that this server does not run. */
function refusalOf(tool: ToolDef, args: Record<string, unknown>): CallToolResult | undefined {
  const argv = tool.command(args);
  const reason = notRunHere(tool, args, argv);
  if (reason === undefined) return undefined;
  const refusal: ExecutionResult = {
    success: false,
    command: argv.join(' '),
    data: null,
    errors: [reason],
    warnings: [],
    duration_ms: 0,
  };
  return { content: [{ type: 'text', text: JSON.stringify(refusal, null, 2) }], isError: true };
}

/**
 * Execute a tool call via the rdc child process and format the MCP response.
 *
 * No repo guard runs here (agent/plans/PLAN-rmcp-decide.md Design 3): the child runs with
 * `REDIACC_AGENT=1` (executor.ts) and meets the CLI's own command-policy check, so an MCP call and
 * the same command typed by an agent get one check and one answer. A polling tool (job_wait) runs
 * the same child call each time.
 *
 * What the child printed is cleaned by the shapes and the names of secrets, before it is cut into pages. This process
 * opens no config, so a value that only the config knows is recognised by its shape or its name and not by itself.
 */
async function executeTool(
  server: McpServer,
  tool: ToolDef,
  args: Record<string, unknown>,
  ctx: ServerContext,
  options: McpServerOptions
): Promise<CallToolResult | InputRequiredResult> {
  const refused = refusalOf(tool, args);
  if (refused) return refused;
  const ahead = withLookBehind(tool.commandPath, args);
  const argv = tool.command(ahead ? { ...ahead, max_bytes: ahead['max-bytes'] } : args);
  const run = (timeoutMs: number, confirm?: string) =>
    executeRdcCommand(argv, {
      ...options,
      timeoutMs,
      ...(confirm === undefined ? {} : { confirm }),
      ...(tool.attachWindowMs !== undefined && args.background === true
        ? { background: true }
        : {}),
    });
  const timeoutMs = tool.timeoutMs ?? options.defaultTimeoutMs;
  let result: ExecutionResult | PolledResult;
  if (tool.poll) {
    result = await runPolled(tool.poll, run);
  } else {
    const call = { server, ctx, tool: tool.name, args, asksPerson: tool.asksPerson === true };
    const outcome = await runUnderPolicy(call, (confirm) => {
      if (!call.asksPerson) return run(timeoutMs, confirm);
      // The yes stands for this call alone; the child takes it as its `--yes`, not as a `--confirm-grand` value.
      return confirm === undefined ? Promise.resolve(personRefusal(call, argv)) : run(timeoutMs);
    });
    if ('answer' in outcome) return createSessionRedactor().scrubResult(outcome.answer);
    result = outcome.result;
  }
  const page = tool.pageable && typeof args.page === 'number' ? args.page : 1;
  result = withFileText(tool, args, result);
  return answerWith(result, page, tool.pageable === true);
}

/** The masked page. A failure hands on what the machine and its programs said, whatever the tool, so it has the note. */
function answerWith(
  result: ExecutionResult | PolledResult,
  page: number,
  isPageable: boolean
): CallToolResult {
  const said = result.success ? result : { about: FOREIGN_TEXT_NOTE, ...result };
  const text = JSON.stringify(createSessionRedactor().scrub(said), null, 2);
  const answer = pageOf(text, page, isPageable, !result.success);
  // A later page starts in the middle of the text.
  if (result.success || page === 1) return answer;
  return { ...answer, content: [{ type: 'text', text: FOREIGN_TEXT_NOTE }, ...answer.content] };
}

/** A field with the short words both servers use (shared mcp/wire.ts); an optional one carries its text inside. */
function withShortText(field: z.ZodType): z.ZodType {
  if (field.description === undefined && field instanceof z.ZodOptional) {
    return withShortText(field.unwrap() as z.ZodType).optional();
  }
  const text = field.description ?? '';
  const short = wireFieldDescription(text);
  return short === text ? field : field.describe(short);
}

function withShortFields(schema: ToolDef['schema']): ToolDef['schema'] {
  return Object.fromEntries(
    Object.entries(schema).map(([name, field]) => [name, withShortText(field as z.ZodType)])
  ) as ToolDef['schema'];
}

/** `help`, the same tool the hosted server has: it reads public knowledge in this process and starts no child. */
function registerHelp(server: McpServer, offered: ReadonlySet<string>): void {
  const { name, title, description, annotations, _meta, inputSchema } = HELP_TOOL_WIRE;
  const { query, kind } = inputSchema.properties;
  server.registerTool(
    name,
    {
      title,
      description,
      annotations,
      _meta,
      inputSchema: z.object({
        query: z.string().min(query.minLength).max(query.maxLength).describe(query.description),
        kind: z.enum(HELP_KINDS).optional().describe(kind.description),
      }),
    },
    async (args: Record<string, unknown>): Promise<CallToolResult> => {
      const text = await answerHelp(publicKnowledge, args, {
        reachOf: (tool) => (offered.has(tool) ? 'here' : 'not-here'),
      });
      return { content: [{ type: 'text', text: text ?? HELP_USAGE }] };
    }
  );
}

export function registerAllTools(server: McpServer, options: McpServerOptions): void {
  const allTools = buildAllTools();

  registerHelp(server, new Set(allTools.map((tool) => tool.name)));
  for (const tool of allTools) {
    server.registerTool(
      tool.name,
      {
        title: wireTitle(tool.name),
        description: wireDescription(tool.name, tool.description),
        inputSchema: z.object(withShortFields(tool.schema)),
        annotations: toolAnnotations(tool),
      },
      async (args: Record<string, unknown>, ctx: ServerContext) =>
        executeTool(server, tool, args, ctx, options)
    );
  }
}
