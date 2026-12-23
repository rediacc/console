/**
 * The date of a turn (CL8 of PLAN-sma-chat-loop, operator ruling of 2026-12-23): the model reads the
 * day, the weekday and the UTC offset with the newest user message, from the first message on, and the
 * system prompt never changes with the day.
 */
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { runAiTurn, SYSTEM_PROMPT } from '../loop.js';
import { clockLine } from '../turn-clock.js';

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV4['doStream']>>['stream'] extends ReadableStream<infer P>
    ? P
    : never;

const USAGE = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

/** What the provider is sent for one turn at `now`: the system text and the last user message. */
async function sentAt(now: string, more: { context?: string; utcOffsetMinutes?: number } = {}) {
  const model = new MockLanguageModelV4({
    doStream: () =>
      Promise.resolve({
        stream: simulateReadableStream({
          chunks: [
            { type: 'stream-start', warnings: [] },
            { type: 'finish', usage: USAGE, finishReason: { unified: 'stop', raw: 'end_turn' } },
          ] as StreamPart[],
        }),
      }),
  });
  await runAiTurn({
    model,
    tools: {},
    messages: [{ role: 'user', content: "restore yesterday's backup" }],
    emit: () => undefined,
    issueApproval: () => 'tok',
    now: new Date(now),
    ...more,
  });
  const prompt = model.doStreamCalls[0]?.prompt ?? [];
  return {
    system: prompt[0]?.content,
    user: JSON.stringify(prompt.at(-1)?.content),
    parts: (prompt.at(-1)?.content ?? []) as { text: string }[],
  };
}

describe('clockLine', () => {
  it('names the weekday, the day and the offset', () => {
    const now = new Date('2026-12-23T13:05:00Z');
    expect(clockLine(now, 60)).toBe('Today is Wednesday 2026-12-23, UTC+1.');
    expect(clockLine(now, undefined)).toBe('Today is Wednesday 2026-12-23, UTC.');
    expect(clockLine(now, -210)).toBe('Today is Wednesday 2026-12-23, UTC-3:30.');
    expect(clockLine(now, 330)).toBe('Today is Wednesday 2026-12-23, UTC+5:30.');
  });

  it('is the day of the person, not of the server', () => {
    const late = new Date('2026-12-23T23:30:00Z');
    expect(clockLine(late, 180)).toContain('Thursday 2026-12-24');
    expect(clockLine(late, -300)).toContain('Wednesday 2026-12-23');
  });
});

describe('a turn', () => {
  it('is one text with the words, a blank line between: some chat templates trim and glue the parts', async () => {
    const { parts } = await sentAt('2026-12-23T13:05:00Z', { context: 'r1 repo_list' });
    expect(parts.map((p) => p.text)).toEqual([
      "restore yesterday's backup\n\nToday is Wednesday 2026-12-23, UTC.\n\nr1 repo_list",
    ]);
  });

  it('carries the date with a first message, which has no ledger yet', async () => {
    const { user } = await sentAt('2026-12-23T13:05:00Z');
    expect(user).toContain('Today is Wednesday 2026-12-23, UTC.');
    expect(user).toContain("restore yesterday's backup");
  });

  it('keeps the ledger beside it', async () => {
    const { user } = await sentAt('2026-12-23T13:05:00Z', {
      context: 'r1 repo_list',
      utcOffsetMinutes: 60,
    });
    expect(user).toContain('UTC+1');
    expect(user).toContain('r1 repo_list');
  });

  it('sends the same system prompt on two days, and the same bytes within one', async () => {
    const [monday, tuesday, later] = await Promise.all([
      sentAt('2026-12-21T09:00:00Z'),
      sentAt('2026-12-22T09:00:00Z'),
      sentAt('2026-12-22T17:45:00Z'),
    ]);
    expect(monday.system).toEqual(tuesday.system);
    expect(JSON.stringify(monday.system)).toContain(SYSTEM_PROMPT.slice(0, 40));
    expect(monday.user).not.toBe(tuesday.user);
    // A turn resumed later the same day sends what it sent before, so the cached prefix still hits.
    expect(later.user).toBe(tuesday.user);
  });
});
