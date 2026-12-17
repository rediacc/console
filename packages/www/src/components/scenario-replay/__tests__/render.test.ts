import { AiMessageBodySchema } from '@rediacc/shared/ai/seal';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../../../i18n/utils';
import { replayLabels } from '../labels';
import { REPLAY_RENDERED_FIELDS, renderReplay } from '../render';
import type { ScenarioTranscript } from '../types';

const labels = replayLabels(createTranslator('en').t);

const fixture: ScenarioTranscript = {
  envelope: {
    recordId: 'rec-1',
    runDate: '2026-12-01',
    cliVersion: '0.9.0',
    model: 'gemma-4-12b',
    environment: 'bench',
    transcriptSha256: 'a'.repeat(64),
  },
  messages: [
    { role: 'user', text: 'Back up the files repo <now>' },
    {
      role: 'assistant',
      text: 'Which machine?',
      runs: [
        {
          toolCallId: 'c1',
          runId: 'r1',
          pathKey: 'repo list',
          commandLine: 'rdc repo list --machine hostinger',
          ok: true,
          rows: 3,
        },
      ],
      question: {
        toolCallId: 'q1',
        questions: [
          {
            header: 'Machine',
            question: 'Which machine should hold the backup?',
            options: [{ label: 'hostinger' }, { label: 'eu-bench' }],
          },
        ],
      },
    },
    {
      role: 'user',
      text: '',
      questionAnswer: {
        toolCallId: 'q1',
        questions: [
          {
            header: 'Machine',
            question: 'Which machine should hold the backup?',
            options: [{ label: 'hostinger' }, { label: 'eu-bench' }],
          },
        ],
        answers: [{ selected: ['hostinger'] }],
      },
      formAnswer: {
        toolCallId: 'f1',
        status: 'submitted',
        commands: [
          {
            pathKey: 'backup push',
            values: { to: 'r2' },
            secrets: { token: 'provided' },
            edited: [],
          },
        ],
      },
    },
  ],
};

describe('renderReplay', () => {
  const html = renderReplay(fixture, labels);

  it('prints the real command line with its outcome', () => {
    expect(html).toContain('rdc repo list --machine hostinger');
    expect(html).toContain('Succeeded');
  });

  it('renders an answered question card with the picked option', () => {
    expect(html).toContain('Which machine should hold the backup?');
    expect(html).toContain('Answered');
    expect(html).toContain('sr-option-picked');
  });

  it('marks a secret field as hidden from AI', () => {
    expect(html).toContain('Hidden from AI');
  });

  it('prints the fixed caption', () => {
    expect(html).toContain('Recorded run, 2026-12-01, rdc 0.9.0, gemma-4-12b. Replayed, not live.');
  });

  it('escapes transcript text', () => {
    expect(html).toContain('&lt;now&gt;');
    expect(html).not.toContain('<now>');
  });

  it('refuses an empty transcript', () => {
    expect(() => renderReplay({ ...fixture, messages: [] }, labels)).toThrow(/no messages/);
  });

  it('declares only fields the message schema has', () => {
    const schemaFields = Object.keys(AiMessageBodySchema.shape);
    for (const field of REPLAY_RENDERED_FIELDS) expect(schemaFields).toContain(field);
  });

  it('renders in another locale without leaking English chrome keys', () => {
    const de = renderReplay(fixture, replayLabels(createTranslator('de').t));
    expect(de).toContain('Vor der KI verborgen');
    expect(de).not.toContain('scenarioReplay.');
  });
});
