import { createHash } from 'node:crypto';
import type { AiReplyStep } from '@rediacc/shared/ai/reply-steps';
import { AiMessageBodySchema } from '@rediacc/shared/ai/seal';
import { z } from 'zod';
import scenarioEvidence from '../data/scenario-evidence.json';

/** The header of a published transcript: which recorded run it is and what produced it. */
const ScenarioEnvelopeSchema = z.strictObject({
  recordId: z.string().min(1),
  runDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  cliVersion: z.string().min(1),
  model: z.string().min(1),
  environment: z.string().min(1),
  transcriptSha256: z.string().regex(/^[0-9a-f]{64}$/),
});

type ScenarioEnvelope = z.infer<typeof ScenarioEnvelopeSchema>;
type ScenarioMessage = z.infer<typeof AiMessageBodySchema>;

/** One message of the replay: the parsed chat body with its steps always present (empty when none). */
interface ScenarioItem {
  index: number;
  role: ScenarioMessage['role'];
  message: ScenarioMessage;
  steps: AiReplyStep[];
}

interface ScenarioTranscript {
  envelope: ScenarioEnvelope;
  items: ScenarioItem[];
}

function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('; ');
}

/**
 * Parses a published transcript with the chat's own schemas: the envelope strictly, each message with
 * `AiMessageBodySchema`. A change to the chat's message model fails here on an old transcript, which
 * is the sync signal for the replay (Design 1).
 */
export function parseScenarioTranscript(raw: unknown): ScenarioTranscript {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('scenario transcript: envelope is not an object');
  }
  const { messages, ...header } = raw as Record<string, unknown>;
  const envelope = ScenarioEnvelopeSchema.safeParse(header);
  if (!envelope.success) {
    throw new Error(`scenario transcript: envelope: ${describeIssues(envelope.error)}`);
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error(`scenario transcript ${envelope.data.recordId}: no messages`);
  }
  const items = messages.map((entry, index): ScenarioItem => {
    const parsed = AiMessageBodySchema.safeParse(entry);
    if (!parsed.success) {
      throw new Error(
        `scenario transcript ${envelope.data.recordId}: message ${index}: ${describeIssues(parsed.error)}`
      );
    }
    return { index, role: parsed.data.role, message: parsed.data, steps: parsed.data.steps ?? [] };
  });
  return { envelope: envelope.data, items };
}

/** One published record: the evidence a transcript needs before the site may show it (Design 2). */
const ScenarioEvidenceRecordSchema = z.strictObject({
  recordId: z.string().min(1),
  transcriptSha256: z.string().regex(/^[0-9a-f]{64}$/),
  aiLabCommit: z.string().min(1),
  verifierVerdict: z.string().min(1),
  /** The operator's `ASKED:<minute>Z` stamp, bound to `transcriptSha256`; null while unapproved. */
  approval: z.string().nullable(),
});

type ScenarioEvidenceRecord = z.infer<typeof ScenarioEvidenceRecordSchema>;

const APPROVAL_STAMP = /^ASKED:\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;

/** The sha256 a record binds: the compact JSON of the transcript's `messages` array. */
export function hashScenarioMessages(messages: unknown): string {
  return createHash('sha256').update(JSON.stringify(messages)).digest('hex');
}

/** The records shipped in `src/data/scenario-evidence.json`, validated. */
export function shippedScenarioEvidence(): ScenarioEvidenceRecord[] {
  return z.strictObject({ records: z.array(ScenarioEvidenceRecordSchema) }).parse(scenarioEvidence)
    .records;
}

/**
 * Parses a transcript and refuses it unless a record names it, the record's sha256, the envelope's
 * and the recomputed hash of the messages all agree, and the record carries the operator's approval
 * stamp. The replay renders only what this returns, so no hand-written chat reaches a page (R25).
 */
export function loadPublishedScenario(
  raw: unknown,
  records: readonly ScenarioEvidenceRecord[] = shippedScenarioEvidence()
): ScenarioTranscript {
  const transcript = parseScenarioTranscript(raw);
  const { recordId, transcriptSha256 } = transcript.envelope;
  const record = records.find((row) => row.recordId === recordId);
  if (!record) {
    throw new Error(
      `scenario transcript ${recordId}: no evidence record in scenario-evidence.json`
    );
  }
  const actual = hashScenarioMessages((raw as { messages: unknown }).messages);
  if (record.transcriptSha256 !== transcriptSha256 || transcriptSha256 !== actual) {
    throw new Error(
      `scenario transcript ${recordId}: hash mismatch (record ${record.transcriptSha256}, envelope ${transcriptSha256}, messages ${actual})`
    );
  }
  if (record.approval === null || !APPROVAL_STAMP.test(record.approval)) {
    throw new Error(`scenario transcript ${recordId}: evidence record is not approved`);
  }
  return transcript;
}

export type {
  ScenarioEnvelope,
  ScenarioEvidenceRecord,
  ScenarioItem,
  ScenarioMessage,
  ScenarioTranscript,
};
