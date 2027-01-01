import { buildRediaccProfile, type Profile } from '@rediacc/shared/ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { decideFeedbackOffer } from '../../ai/feedback-offer.js';
import { createRedactor } from '../../redact/redactor.js';
import { chatFeedbackHost } from '../ai-feedback-host.js';

/** A failed command may ask the model whether to offer a bug report; an org never pays Rediacc credits for that. */

const OWN: Profile = {
  format: 'openai-chat',
  baseURL: 'https://llm.example.com/v1',
  key: 'k',
  authScheme: 'bearer',
  model: 'm',
  capabilities: { tools: true, streaming: true, parallelToolCalls: false, vision: false },
};

async function askedFor(profile: Profile): Promise<number> {
  const model = new MockLanguageModelV4({ doGenerate: () => Promise.reject(new Error('asked')) });
  const host = chatFeedbackHost({
    conversationId: 'conv-1',
    flags: { offerBugReports: true, offersOff: false },
    runLog: {
      read: () => ({ pathKey: 'repo up', state: 'failed', exitCode: 1, tail: 'boom' }),
    } as never,
    model,
    profile,
    abortSignal: new AbortController().signal,
    redactor: createRedactor(),
  });
  const verdict = await decideFeedbackOffer(host.runIdOf('call-1'), host.deps);
  expect(verdict.offer).toBe(false);
  return model.doGenerateCalls.length;
}

describe('the bug-report offer of a chat', () => {
  it.each(['standard', 'premium'] as const)('asks no model on rediacc:%s', async (tier) => {
    expect(await askedFor(buildRediaccProfile(tier))).toBe(0);
  });

  it("control: on a key of the org's own the classifier is asked", async () => {
    expect(await askedFor(OWN)).toBeGreaterThan(0);
  });
});
