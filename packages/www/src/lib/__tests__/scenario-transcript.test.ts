import { describe, expect, it } from 'vitest';
import { parseScenarioTranscript } from '../scenario-transcript';

const envelope = {
  recordId: 'rec-001',
  runDate: '2026-12-06',
  cliVersion: '0.9.0',
  model: 'gemma-4-12b',
  environment: 'eu-bench',
  transcriptSha256: 'a'.repeat(64),
};

const userMessage = { role: 'user', text: 'List my machines' };
const assistantMessage = {
  role: 'assistant',
  text: 'Two machines.',
  model: 'gemma-4-12b',
  steps: [
    {
      textChars: 8,
      calls: [
        {
          toolCallId: 'c1',
          toolName: 'rdc_run',
          input: { argv: ['machine', 'list'] },
          outcome: 'ok',
          exitCode: 0,
        },
      ],
    },
  ],
};

const transcript = (messages: unknown[], env: Record<string, unknown> = envelope) => ({
  ...env,
  messages,
});

describe('parseScenarioTranscript', () => {
  it('returns typed items in order with the envelope', () => {
    const parsed = parseScenarioTranscript(transcript([userMessage, assistantMessage]));
    expect(parsed.envelope.recordId).toBe('rec-001');
    expect(parsed.items.map((item) => item.role)).toEqual(['user', 'assistant']);
    expect(parsed.items[1]?.steps[0]?.calls?.[0]?.toolName).toBe('rdc_run');
    expect(parsed.items[0].steps).toEqual([]);
  });

  it('refuses a message with a field the chat schema does not name', () => {
    expect(() => parseScenarioTranscript(transcript([{ ...userMessage, secret: 'x' }]))).toThrow(
      /message 0/
    );
  });

  it('refuses steps on a user message', () => {
    const bad = { ...userMessage, steps: assistantMessage.steps };
    expect(() => parseScenarioTranscript(transcript([bad]))).toThrow(/message 0/);
  });

  it.each(Object.keys(envelope))('refuses a missing envelope field %s', (field) => {
    const rest: Record<string, unknown> = { ...envelope };
    delete rest[field];
    expect(() => parseScenarioTranscript(transcript([userMessage], rest))).toThrow(/envelope/);
  });

  it('refuses an unknown envelope field', () => {
    expect(() =>
      parseScenarioTranscript(transcript([userMessage], { ...envelope, extra: 1 }))
    ).toThrow(/envelope/);
  });

  it('refuses an empty transcript and a non-object', () => {
    expect(() => parseScenarioTranscript(transcript([]))).toThrow(/no messages/);
    expect(() => parseScenarioTranscript(null)).toThrow(/envelope/);
  });
});
