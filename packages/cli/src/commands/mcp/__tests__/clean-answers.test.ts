/** What the local server hands to an AI program: no value of a secret, and no file of passwords at all. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeRdcCommand } from '../executor.js';
import { registerAllTools } from '../tools.js';

const { answer } = vi.hoisted(() => ({ answer: { early: undefined as unknown } }));
vi.mock('../executor.js', () => ({
  executeRdcCommand: vi.fn(),
  resolveRdcBinary: () => ({ command: 'node', prefixArgs: ['index.js'] }),
  runUnderPolicy: async (_call: unknown, run: (confirm: undefined) => Promise<unknown>) =>
    answer.early ? { answer: answer.early } : { result: await run(undefined) },
}));

const VALUE = 'kR7vQ2mZx9Lw4TbN';

type Result = { content: { type: string; text: string }[]; isError?: boolean };

async function call(name: string, args: Record<string, unknown>): Promise<Result> {
  let handler: ((args: Record<string, unknown>) => Promise<Result>) | undefined;
  let fields: { parse: (args: unknown) => Record<string, unknown> } | undefined;
  registerAllTools(
    {
      registerTool: (tool: string, config: { inputSchema: typeof fields }, run: typeof handler) => {
        if (tool !== name) return;
        handler = run;
        fields = config.inputSchema;
      },
    } as never,
    { defaultTimeoutMs: 1000 }
  );
  if (!handler || !fields) throw new Error(`no MCP tool ${name}`);
  // As the server does it: a field the tool does not have is gone before the handler sees the call.
  const read = fields.parse(args);
  expect(new Set(Object.keys(read))).toEqual(new Set(Object.keys(args)));
  return await handler(read);
}

const printed = (data: unknown, errors: { code: string; message: string }[] | null = null) =>
  vi.mocked(executeRdcCommand).mockResolvedValue({
    success: errors === null,
    command: 'repo logs',
    data,
    errors,
    warnings: [],
    duration_ms: 1,
  });

beforeEach(() => {
  answer.early = undefined;
  vi.mocked(executeRdcCommand).mockReset();
});

describe('an answer of the local server', () => {
  it.each([
    ['a log', `DB_PASSWORD=${VALUE}\nready`],
    ['an object', { app: { adminPassword: VALUE, state: 'ready' } }],
    ['a settings file of an app', `define( 'DB_PASSWORD', '${VALUE}' );\nready`],
  ])('%s', async (_, data) => {
    printed(data);
    const text = JSON.stringify(await call('repo_logs', { ref: 'shop' }));
    expect(text).toContain('ready');
    expect(text).not.toContain(VALUE);
  });

  it('a failure', async () => {
    printed(null, [{ code: 'EXECUTION_ERROR', message: `no login, password: ${VALUE}` }]);
    const result = await call('repo_logs', { ref: 'shop' });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result)).not.toContain(VALUE);
  });

  it('an answer of the policy', async () => {
    answer.early = { content: [{ type: 'text', text: `password: ${VALUE}` }], isError: true };
    expect(JSON.stringify(await call('repo_logs', { ref: 'shop' }))).not.toContain(VALUE);
  });

  it('a value at the edge of a page', async () => {
    printed(`PASSWORD_ADMIN=${VALUE}\n`.repeat(6000));
    for (const page of [1, 2]) {
      const text = JSON.stringify(await call('repo_logs', { ref: 'shop', page }));
      expect(text).not.toContain(VALUE.slice(0, 8));
      expect(text).not.toContain(VALUE.slice(-8));
    }
  });
});

describe('a file of passwords', () => {
  it.each(['app/../.env', 'secrets/db', '.env'])(
    '%s is not read, and the person gets the line for their terminal',
    async (file) => {
      const result = await call('repo_cat', { ref: 'shop', remote_file: file });
      expect(executeRdcCommand).not.toHaveBeenCalled();
      expect(result.isError).toBe(true);
      expect(result.content[0]?.text).toContain('SETTINGS_FILE');
      expect(result.content[0]?.text).toContain('rdc repo cat shop');
    }
  );
});

describe('any other file', () => {
  const read = async (args: Record<string, unknown>, file: string) => {
    printed(Buffer.from(file, 'utf8').toString('latin1'));
    const result = await call('repo_cat', { ref: 'shop', remote_file: 'compose.yml', ...args });
    return JSON.parse(result.content[0]?.text ?? '').data as string;
  };

  it('is read with what stands before it also beside `head: "0"`', async () => {
    const before = 'tokens:\n  - first\n';
    const text = await read(
      { offset: String(before.length - 1), head: '0' },
      `${before}  - ${VALUE}\nport: 1\n`
    );
    expect(text).toContain('port: 1');
    expect(text).not.toContain(VALUE);
  });

  it('is text, with its letters as they are and its secrets hidden', async () => {
    expect(await read({}, 'title: Café 日本\n')).toBe('title: Café 日本\n');
    expect(await read({}, `DB_PASSWORD=${VALUE}\n`)).not.toContain(VALUE);
  });

  it('is read from a little before the place that was asked for, so that a name before it is seen', async () => {
    const before = `tokens:\n  - first\n`;
    const text = await read(
      { offset: String(before.length - 1) },
      `${before}  - ${VALUE}\nport: 1\n`
    );
    const [argv = []] = vi.mocked(executeRdcCommand).mock.calls[0] ?? [];
    expect(argv.join(' ')).toMatch(/--offset 0\b/);
    expect(text).toContain('port: 1');
    expect(text).not.toContain(VALUE);
    expect(text).not.toContain('first');
  });
});
