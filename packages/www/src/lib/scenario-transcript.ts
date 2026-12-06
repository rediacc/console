import type { AiReplyStep } from '@rediacc/shared/ai/reply-steps';
import { AiMessageBodySchema } from '@rediacc/shared/ai/seal';
import { z } from 'zod';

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

export type { ScenarioEnvelope, ScenarioItem, ScenarioMessage, ScenarioTranscript };
