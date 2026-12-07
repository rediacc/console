import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  hashScenarioMessages,
  loadPublishedScenario,
  type ScenarioEvidenceRecord,
  shippedScenarioEvidence,
} from '../scenario-transcript';

const messages = [
  { role: 'user', text: 'List my machines' },
  { role: 'assistant', text: 'Two machines.', model: 'gemma-4-12b' },
];
const sha = createHash('sha256').update(JSON.stringify(messages)).digest('hex');

const transcript = (over: Record<string, unknown> = {}) => ({
  recordId: 'rec-001',
  runDate: '2026-12-06',
  cliVersion: '0.9.0',
  model: 'gemma-4-12b',
  environment: 'eu-bench',
  transcriptSha256: sha,
  messages,
  ...over,
});

const record = (over: Partial<ScenarioEvidenceRecord> = {}): ScenarioEvidenceRecord => ({
  recordId: 'rec-001',
  transcriptSha256: sha,
  aiLabCommit: 'abc1234',
  verifierVerdict: 'pass',
  approval: 'ASKED:2026-12-07T10:15Z',
  ...over,
});

describe('loadPublishedScenario', () => {
  it('hashes the messages array as compact JSON', () => {
    expect(hashScenarioMessages(messages)).toBe(sha);
  });

  it('control: a matching approved record loads the transcript', () => {
    const loaded = loadPublishedScenario(transcript(), [record()]);
    expect(loaded.envelope.recordId).toBe('rec-001');
    expect(loaded.items).toHaveLength(2);
  });

  it('refuses a transcript with no evidence record', () => {
    expect(() => loadPublishedScenario(transcript(), [])).toThrow(/no evidence record/);
    expect(() => loadPublishedScenario(transcript(), [record({ recordId: 'other' })])).toThrow(
      /no evidence record/
    );
  });

  it('refuses a record whose sha256 differs from the transcript', () => {
    expect(() =>
      loadPublishedScenario(transcript(), [record({ transcriptSha256: 'b'.repeat(64) })])
    ).toThrow(/hash mismatch/);
  });

  it('refuses a transcript whose messages no longer match its declared sha256', () => {
    const edited = transcript({ messages: [...messages, { role: 'user', text: 'extra' }] });
    expect(() => loadPublishedScenario(edited, [record()])).toThrow(/hash mismatch/);
  });

  it('refuses a record with no approval stamp or a malformed one', () => {
    expect(() => loadPublishedScenario(transcript(), [record({ approval: null })])).toThrow(
      /not approved/
    );
    expect(() => loadPublishedScenario(transcript(), [record({ approval: 'yes' })])).toThrow(
      /not approved/
    );
  });

  it('the shipped evidence file is well formed and every record is approved', () => {
    for (const row of shippedScenarioEvidence()) {
      expect(row.transcriptSha256).toMatch(/^[0-9a-f]{64}$/);
      expect(row.approval).toMatch(/^ASKED:\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/);
    }
  });
});
