/** Every failed call of the local server says that the text in it is data. */
import { FOREIGN_TEXT_NOTE } from '@rediacc/shared/mcp/wire';
import { describe, expect, it, vi } from 'vitest';
import { executeRdcCommand } from '../executor.js';
import { registerAllTools } from '../tools.js';

vi.mock('../executor.js', () => ({
  executeRdcCommand: vi.fn(),
  resolveRdcBinary: () => ({ command: 'node', prefixArgs: ['index.js'] }),
  runUnderPolicy: async (_call: unknown, run: (confirm: undefined) => Promise<unknown>) => ({
    result: await run(undefined),
  }),
}));

type Result = { content: { text: string }[] };

async function answerOf(tool: string, args: Record<string, unknown>, success: boolean) {
  vi.mocked(executeRdcCommand).mockResolvedValue({
    ...{ success, command: 'any', data: null, warnings: [], duration_ms: 1 },
    errors: success ? null : [{ code: 'EXECUTION_ERROR', message: 'word '.repeat(40_000) }],
  });
  let handler: ((args: Record<string, unknown>) => Promise<Result>) | undefined;
  registerAllTools(
    {
      registerTool: (name: string, _config: unknown, run: typeof handler) => {
        if (name === tool) handler = run;
      },
    } as never,
    { defaultTimeoutMs: 1000 }
  );
  const { content } = (await handler?.(args)) ?? { content: [] };
  return content.map(({ text }) => text).join('\n');
}

describe('a call of the local server', () => {
  it.each([
    ['repo_down', { ref: 'shop' }],
    ['machine_health', { name: 'm1' }],
    ['repo_logs', { ref: 'shop' }],
    ['repo_logs', { ref: 'shop', page: 2 }],
  ])('%s %j that failed has the note', async (tool, args) => {
    expect(await answerOf(tool, args, false)).toContain(FOREIGN_TEXT_NOTE);
  });

  it('control: one that went well has none', async () => {
    expect(await answerOf('repo_down', { ref: 'shop' }, true)).not.toContain(FOREIGN_TEXT_NOTE);
  });
});
