/**
 * The fence takes the redactor (PLAN-sma-security-first SC2, PLAN-sma-secrets Design 2): a tool
 * result carrying a known secret gives the model a placeholder and the page the real value with
 * one span, `result_query` cannot read the value back, a later turn's history carries no value,
 * and the recorder's sealed input and the bug-report tail hold the redacted view too. A tool
 * result whose output skipped the fence, or a host context with no redactor, does not compile.
 */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { foldReplyStep } from '@rediacc/shared/ai/seal';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { describe, expect, it, vi } from 'vitest';
import { nearestNodeModules, nodeBin } from '../../../__tests__/node-bin.js';
import { createRedactor } from '../../redact/redactor.js';
import { messagesOf, replyFold } from '../../serve/ai-chat-history.js';
import { createSessionRedactor } from '../../serve/ai-redactor.js';
import type { ChatRequestMessage } from '../../serve/ai-request-schemas.js';
import { decideFeedbackOffer, type FeedbackOfferDeps } from '../feedback-offer.js';
import { RESULT_QUERY_TOOL } from '../result-query.js';
import { ResultStore, resultScopeOf } from '../result-store.js';
import { modelOutputOf, resultQueryTool, shapeOutput } from '../tool-results.js';
import { fenceUntrusted, UNTRUSTED_OUTPUT_LIMIT_BYTES } from '../untrusted.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const CLI_ROOT = resolve(HERE, '../../../..');

const SECRET = 'qW7rT2yU9iO4pA6sD1fG3hJ8kL5zX';
const LATE = 'late-slice-Vb8Nm3Qw6Er1Ty4U';
const PLACEHOLDER = '⟦secret:repo/shop/main/secrets/DB_PASSWORD⟧';

const CONFIG = {
  resources: {
    repositories: {
      shop: {
        grand: 'main',
        tags: { main: { secrets: { DB_PASSWORD: { mode: 'env', value: SECRET } } } },
      },
    },
  },
} as unknown as RdcConfig;

const session = () => createSessionRedactor({ config: CONFIG });

/** Every 8-character piece of `value`: none of them may survive a redaction. */
const pieces = (value: string): string[] =>
  Array.from({ length: value.length - 7 }, (_, i) => value.slice(i, i + 8));

function expectNoValue(text: string, value = SECRET): void {
  for (const piece of pieces(value)) expect(text).not.toContain(piece);
}

type Executable = { execute: (input: unknown, options: unknown) => Promise<unknown> };

async function query(
  results: ReturnType<typeof resultScopeOf>,
  redactor: ReturnType<typeof session>,
  input: Record<string, unknown>
): Promise<{ output: string; rows?: number }> {
  const tool = resultQueryTool(results, redactor)[RESULT_QUERY_TOOL] as unknown as Executable;
  return (await tool.execute(input, {})) as { output: string; rows?: number };
}

describe('a tool result through the fence', () => {
  it('gives the model a placeholder and the page the real value with one span', () => {
    const printed = `connected to shop\nkey ${SECRET} loaded\n`;
    const out = shapeOutput(printed, {
      tool: 'repo_info',
      input: {},
      status: 'ok',
      redactor: session(),
    });
    expectNoValue(out.output);
    expect(out.output).toContain(PLACEHOLDER);
    expectNoValue(out.summary ?? '');
    expect(out.raw).toContain(SECRET);
    expect(out.redactions).toHaveLength(1);
    const [span] = out.redactions ?? [];
    expect(out.raw?.slice(span?.start, span?.end)).toBe(SECRET);
    expect(span?.label).toBe('repo/shop/main/secrets/DB_PASSWORD');
    const model = JSON.stringify(modelOutputOf(out));
    expectNoValue(model);
    expect(model).not.toContain('redactions');
  });

  it('control: an output with no secret carries no spans and reads unchanged', () => {
    const out = shapeOutput('connected to shop\nall good\n', {
      tool: 'repo_info',
      input: {},
      status: 'ok',
      redactor: session(),
    });
    expect(out.redactions).toBeUndefined();
    expect(out.output).toContain('all good');
    expect(out.output).not.toContain('⟦secret:');
  });

  it('redacts before the cut, so a secret across the 16 KiB boundary leaves no half', () => {
    // The head keeps about half of the limit; the secret straddles that point.
    const head = 'a'.repeat(UNTRUSTED_OUTPUT_LIMIT_BYTES / 2 - 70);
    const text = `${head}${SECRET}${'b'.repeat(UNTRUSTED_OUTPUT_LIMIT_BYTES * 2)}`;
    const fenced = fenceUntrusted(text, session()).text;
    expectNoValue(fenced);
    // Control: the same cut over a redactor that knows nothing keeps a piece of it.
    const bare = fenceUntrusted(text, createRedactor()).text;
    expect(pieces(SECRET).some((piece) => bare.includes(piece))).toBe(true);
  });
});

describe('result_query', () => {
  it('cannot read a known value back by grep, filter or rows', async () => {
    const results = resultScopeOf(new ResultStore(), 'scope-1');
    const redactor = session();
    const printed = JSON.stringify([
      { name: 'db', password: SECRET },
      { name: 'cache', password: 'none' },
    ]);
    const shaped = shapeOutput(printed, {
      tool: 'repo_env',
      input: {},
      status: 'ok',
      redactor,
      results,
    });
    const handle = shaped.handle as string;
    const rows = await query(results, redactor, { handle });
    expectNoValue(rows.output);
    const filtered = await query(results, redactor, {
      handle,
      where: [{ field: 'password', op: 'contains', value: SECRET.slice(0, 8) }],
      count: true,
    });
    expect(filtered.output).toContain('count: 0');
    // Control: a field that is no secret still answers.
    const names = await query(results, redactor, { handle, select: ['name'] });
    expect(names.output).toContain('cache');
  });

  it('masks a value the session learned after the result was stored', async () => {
    const results = resultScopeOf(new ResultStore(), 'scope-2');
    const redactor = session();
    const shaped = shapeOutput(`line one\nvalue ${LATE}\n`, {
      tool: 'repo_logs',
      input: {},
      status: 'ok',
      redactor,
      results,
    });
    const handle = shaped.handle as string;
    // Control: before the slice opens, the stored text still carries it, under a word that names no secret.
    expect((await query(results, redactor, { handle, grep: 'value' })).output).toContain(LATE);
    redactor.learn([{ value: LATE, label: 'repo/shop/main/secrets/LATE' }]);
    const answer = await query(results, redactor, { handle, grep: 'value' });
    expectNoValue(answer.output, LATE);
  });
});

/** The events of one turn whose single call printed `printed`, as the page receives them. */
function turnEvents(printed: string): AiEvent[] {
  const result = {
    status: 'ok',
    exitCode: 0,
    ...shapeOutput(printed, { tool: 'repo_info', input: {}, status: 'ok', redactor: session() }),
  };
  return [
    { type: 'text_delta', text: 'Reading the repo.' },
    {
      type: 'tool_call',
      toolCallId: 'c1',
      name: 'repo_info',
      input: {},
      commandLine: 'rdc repo info shop',
    },
    { type: 'tool_result', toolCallId: 'c1', ok: true, output: result },
    { type: 'text_delta', text: 'Done.' },
  ] as AiEvent[];
}

describe('the next turn and the record', () => {
  it("carries no value in a second turn's history", () => {
    const events = turnEvents(`key ${SECRET} loaded`);
    let steps: ReturnType<typeof foldReplyStep> = [];
    for (const event of events) steps = foldReplyStep(steps, event);
    const fold = replyFold('conv-1');
    for (const event of events) fold.take(event);
    const reply: ChatRequestMessage = {
      role: 'assistant',
      content: 'Reading the repo.Done.',
      steps,
      ...fold.extras(),
    } as ChatRequestMessage;
    const history: ChatRequestMessage[] = [
      { role: 'user', content: 'show the repo' },
      reply,
      { role: 'user', content: 'and again' },
    ];
    expectNoValue(JSON.stringify(messagesOf({ messages: history }, session())));
  });

  it('masks a value in the output of a command the user ran from the console prompt', () => {
    const history = [
      {
        role: 'user',
        content: 'what is this?',
        userRuns: [{ commandLine: 'rdc repo env shop', ok: true, output: `DB=${SECRET}` }],
      },
    ] as ChatRequestMessage[];
    expectNoValue(JSON.stringify(messagesOf({ messages: history }, session())));
    // Control: a redactor that does not know the value lets it through, so the session's does the work.
    const bare = JSON.stringify(messagesOf({ messages: history }, createRedactor()));
    expect(bare).toContain(SECRET);
  });

  it("control: the recorder's sealed input carries no value either", () => {
    const fold = replyFold('conv-1');
    for (const event of turnEvents(`key ${SECRET} loaded`)) fold.take(event);
    expectNoValue(JSON.stringify({ text: fold.text(), extras: fold.extras() }));
  });

  it('hands the bug-report draft a redacted tail', async () => {
    const draft = vi.fn(async () => ({ message: 'crashed', stderrTail: 'boom' }));
    const deps: FeedbackOfferDeps = {
      errorCodes: [{ code: 'INTERNAL_ERROR', origin: 'rediacc' }],
      settings: {},
      env: { cliVersion: '1.2.3', os: 'linux', arch: 'x64' },
      loadRun: async () => ({
        runId: 'run-1',
        pathKey: 'repo up',
        state: 'failed',
        exitCode: 1,
        errorCode: 'INTERNAL_ERROR',
        sealedTail: 'sealed',
      }),
      openTail: async () => `panic: key ${SECRET} refused`,
      classify: vi.fn(async () => ({ offer: true, reason: 'crash' })),
      draft,
      judged: new Set(),
      redactor: session(),
    };
    await decideFeedbackOffer('run-1', deps);
    expect(draft).toHaveBeenCalledTimes(1);
    expectNoValue(JSON.stringify(draft.mock.calls[0]));
  });
});

/** A module that builds an ok tool result and a host context; `fenced` picks the right spelling. */
function compileFixture(fenced: boolean): string {
  const types = join(CLI_ROOT, 'src/services/ai/tools/types.js');
  const untrusted = join(CLI_ROOT, 'src/services/ai/untrusted.js');
  const redactor = join(CLI_ROOT, 'src/services/redact/redactor.js');
  const pipeline = join(CLI_ROOT, 'src/services/ai/guards/pipeline.js');
  return [
    `import type { AiToolContext, AiToolResult } from '${types}';`,
    `import { fenceUntrusted } from '${untrusted}';`,
    `import { createRedactor } from '${redactor}';`,
    `import { TEST_GATE } from '${pipeline}';`,
    'void fenceUntrusted; void createRedactor;',
    'export const result: AiToolResult = {',
    "  status: 'ok',",
    '  exitCode: 0,',
    fenced ? "  output: fenceUntrusted('plain', createRedactor()).text," : "  output: 'plain',",
    '};',
    'export const ctx: AiToolContext = {',
    "  principal: { orgId: 'o', teamId: null, userId: 'u', userEmail: 'u@example.com', orgRole: 'owner' },",
    "  config: {} as AiToolContext['config'],",
    "  run: () => Promise.reject(new Error('never dispatched')),",
    '  gate: TEST_GATE,',
    fenced ? '  redactor: createRedactor(),' : '',
    '};',
    '',
  ].join('\n');
}

describe('the fence by type', () => {
  it('an unfenced output and a context with no redactor fail to compile; the fenced control compiles', () => {
    const dir = mkdtempSync(join(tmpdir(), 'secret-fence-'));
    const missing = join(dir, 'unfenced.ts');
    const control = join(dir, 'fenced.ts');
    writeFileSync(missing, compileFixture(false));
    writeFileSync(control, compileFixture(true));
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        extends: join(CLI_ROOT, 'tsconfig.json'),
        compilerOptions: {
          noEmit: true,
          composite: false,
          incremental: false,
          declaration: false,
          declarationMap: false,
          rootDir: '/',
          typeRoots: [nearestNodeModules('@types')],
          types: ['node'],
        },
        files: [
          missing,
          control,
          ...readdirSync(join(CLI_ROOT, 'src/types'))
            .filter((name) => name.endsWith('.d.ts'))
            .map((name) => join(CLI_ROOT, 'src/types', name)),
        ],
        include: [],
        references: [],
      })
    );
    const tsc = spawnSync(nodeBin('tsc'), ['--noEmit', '-p', join(dir, 'tsconfig.json')], {
      encoding: 'utf8',
    });
    const out = `${tsc.stdout}${tsc.stderr}`;
    expect(tsc.status, out).not.toBe(0);
    const errors = out.split('\n').filter((line) => line.includes('error TS'));
    for (const line of errors) expect(line, out).toContain('unfenced.ts');
    expect(
      errors.some((line) => line.includes("'Fenced'")),
      out
    ).toBe(true);
    expect(
      errors.some((line) => /Property 'redactor' is missing/.test(line)),
      out
    ).toBe(true);
  }, 240_000);
});
