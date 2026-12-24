import { jsonSchema, simulateReadableStream, tool } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { expect, it } from 'vitest';
import { type AiTurnInput, runAiTurn } from '../loop.js';

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};
const plain = () =>
  tool({
    inputSchema: jsonSchema<object>({ type: 'object', properties: {} }),
    execute: () => Promise.resolve({ status: 'ok' }),
  });

/** The host tools each of the two calls of a turn was offered. */
async function offered(withheld?: AiTurnInput['withheld']): Promise<string[][]> {
  let calls = 0;
  const model = new MockLanguageModelV4({
    doStream: () => {
      calls += 1;
      const call = { type: 'tool-call' as const, toolCallId: 'c1', toolName: 'one', input: '{}' };
      const reason = calls === 1 ? ('tool-calls' as const) : ('stop' as const);
      return Promise.resolve({
        stream: simulateReadableStream({
          chunks: [
            { type: 'stream-start' as const, warnings: [] },
            ...(calls === 1 ? [call] : []),
            { type: 'finish' as const, finishReason: { unified: reason, raw: reason }, usage },
          ],
        }),
      });
    },
  });
  await runAiTurn({
    model,
    tools: { one: plain(), two: plain() },
    messages: [{ role: 'user', content: 'go' }],
    emit: () => undefined,
    issueApproval: () => 'tok',
    ...(withheld ? { withheld } : {}),
  });
  return model.doStreamCalls.map(({ tools = [] }) =>
    tools.map(({ name }) => name).filter((name) => name === 'one' || name === 'two')
  );
}

it('keeps a tool back until the host lets it join, step by step', async () => {
  const seen = await offered((steps) => new Set(steps.length === 0 ? ['two'] : []));
  expect(seen).toEqual([['one'], ['one', 'two']]);
});

it('control: a host that keeps nothing back offers every tool in every step', async () => {
  expect(await offered()).toEqual([
    ['one', 'two'],
    ['one', 'two'],
  ]);
});
