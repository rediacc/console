import type { AiMessageBody } from '@rediacc/shared/ai/seal';

/**
 * The transcript model the replay reads. CT1's loader (src/lib/scenario-transcript.ts) returns
 * this shape after parsing every message with `AiMessageBodySchema`; until it lands, the type
 * lives here so the component codes against the envelope and message list the plan defines
 * (PLAN-sma-content-translation.md Design 1).
 */
export interface ScenarioEnvelope {
  recordId: string;
  runDate: string;
  cliVersion: string;
  model: string;
  environment: string;
  transcriptSha256: string;
}

export interface ScenarioTranscript {
  envelope: ScenarioEnvelope;
  messages: AiMessageBody[];
}

/** The chrome strings of the replay, resolved by the caller from the locale catalog. */
export interface ReplayLabels {
  caption: (p: { date: string; version: string; model: string }) => string;
  recordedInEnglish: string;
  you: string;
  assistant: string;
  commandRan: string;
  rows: (count: number) => string;
  outcome: Record<'ok' | 'warnings' | 'failed' | 'refused' | 'held' | 'rejected', string>;
  answered: string;
  skipped: string;
  cancelled: string;
  submitted: string;
  hiddenFromAi: string;
  secretProvided: string;
  secretEmpty: string;
  error: string;
  revealNext: string;
  revealAll: string;
  stepOf: (p: { current: number; total: number }) => string;
  duration: (seconds: string) => string;
}
