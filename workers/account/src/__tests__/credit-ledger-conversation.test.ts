import { describe, expect, it, vi } from 'vitest';
import type { TokenCounts } from '../credit-ledger-types.js';
import { funded, NOW } from './helpers/credit-core.js';
import { request } from './helpers/credit-requests.js';

vi.mock('cloudflare:workers', () => import('./helpers/cloudflare-workers.js'));

const { DEFAULT_LIMITS } = await import('../credit-ledger.js');
const { bookedUsage, NO_FACTS, streamFacts } = await import(
  '../../../proxy/src/ai-egress-answer.js'
);

/** What ends a conversation over many calls; the single decisions are in credit-ledger.test.ts. */

describe('a long premium conversation', () => {
  const PREFIX = 20_000;

  /** How many questions of five calls each fit, every call carrying the tool list and 300 more tokens. */
  function questionsServed(
    cacheOf: (prompt: number, call: number) => Partial<TokenCounts>
  ): number {
    const core = funded(1_000_000);
    for (let call = 0; ; call += 1) {
      const id = `r${call}`;
      const prompt = PREFIX + 300 * (call + 1);
      const answer = core.reserve(
        request(id, { model: 'anthropic/claude-sonnet-5.6', bodyBytes: Math.floor(1.9 * prompt) }),
        NOW,
        false
      );
      if (!answer.ok) {
        expect(answer.code).toBe('CONVERSATION_TOKEN_CAP');
        return Math.floor(call / 5);
      }
      const usage = { promptTokens: prompt, completionTokens: 250, ...cacheOf(prompt, call) };
      core.commit(id, usage, NOW);
    }
  }

  it('ends when it has cost the cap, not when the same prefix was sent ten times', () => {
    expect(questionsServed(() => ({}))).toBe(1);
    const served = questionsServed((prompt, call) => {
      const written = call === 0 ? prompt : 300;
      return { cacheReadTokens: prompt - written, cacheWriteTokens: written };
    });
    expect(served).toBeGreaterThan(5);
  });

  it('reaches the cap before the call count even when each call adds next to nothing', () => {
    // Under the default limits a refusal for the count fails the check inside questionsServed.
    questionsServed((prompt) => ({
      completionTokens: 1,
      cacheReadTokens: prompt - 1,
      cacheWriteTokens: 1,
    }));
  });

  it('control: calls that cost nothing end at the call count', () => {
    const core = funded(1_000_000);
    const nothing = { promptTokens: 0, completionTokens: 0 };
    let calls = 0;
    let answer = core.reserve(request('r0'), NOW, false);
    while (answer.ok && calls < 1000) {
      core.commit(`r${calls}`, nothing, NOW);
      calls += 1;
      answer = core.reserve(request(`r${calls}`), NOW, false);
    }
    expect(answer).toEqual({ ok: false, code: 'LOOP_DEPTH' });
    expect(calls).toBe(DEFAULT_LIMITS.loopDepth);
  });
});

describe('calls the model declined', () => {
  const DECLINED = { promptTokens: 0, completionTokens: 0, declined: true };
  const ENDED = { ok: false, code: 'DECLINED_CALLS' };

  it('end their conversation after a few, charged nothing, and leave another one alone', () => {
    const core = funded(10_000);
    for (let n = 0; n < DEFAULT_LIMITS.declinedCalls; n += 1) {
      // An answered call between two declined ones does not start the count again.
      expect(core.reserve(request(`a${n}`), NOW, false).ok).toBe(true);
      core.commit(`a${n}`, { promptTokens: 0, completionTokens: 0 }, NOW);
      expect(core.reserve(request(`d${n}`), NOW, false).ok).toBe(true);
      expect(core.commit(`d${n}`, DECLINED, NOW)).toMatchObject({ ok: true, charged: 0 });
    }
    expect(core.reserve(request('next'), NOW, false)).toEqual(ENDED);
    expect(core.reserve(request('other', { conversationId: 'c2' }), NOW, false).ok).toBe(true);
  });

  it('control: answered calls and calls without a report are not counted', () => {
    const core = funded(100_000);
    for (let n = 0; n <= DEFAULT_LIMITS.declinedCalls; n += 1) {
      expect(core.reserve(request(`r${n}`), NOW, false).ok).toBe(true);
      core.commit(`r${n}`, n % 2 ? undefined : { promptTokens: 5, completionTokens: 1 }, NOW);
    }
    expect(core.reserve(request('next'), NOW, false).ok).toBe(true);
  });
});

describe('answers stopped again and again after their thinking', () => {
  /** How many of ten calls a day with 400 credits takes, each stopped after two sentences. */
  function served(first: string) {
    const events = [
      { type: 'message_start', message: { usage: { input_tokens: 1000, output_tokens: 1 } } },
      { type: 'content_block_start', content_block: { type: first } },
      { type: 'content_block_start', content_block: { type: 'text' } },
      { type: 'content_block_delta', delta: { type: 'text_delta', text: 'One. Two.' } },
    ];
    const lines = events.map((event) => `data: ${JSON.stringify(event)}`);
    const usage = bookedUsage(streamFacts(lines, NO_FACTS), 4096);
    const core = funded(1_000_000, { ...DEFAULT_LIMITS, dailyCreditCap: 400 });
    for (let call = 0; call < 10; call += 1) {
      const ask = request(`r${call}`, { conversationId: `c${call}`, maxTokens: 4096 });
      const answer = core.reserve(ask, NOW, false);
      if (!answer.ok) return [call, answer.code];
      core.commit(`r${call}`, usage, NOW);
    }
    return [10, 'all'];
  }

  it('reach the cap of the day, each booked with its whole output', () => {
    expect(served('thinking')).toEqual([6, 'DAILY_CAP']);
  });

  it('control: without thinking all ten are taken', () => {
    expect(served('text')).toEqual([10, 'all']);
  });
});
