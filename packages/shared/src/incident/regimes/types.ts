/**
 * The regulatory-regime layer (D1 of PLAN-dora-incident-reporting): a regime is data
 * plus pure clock functions, so a new one needs no schema change. Every table stores
 * the regime id and stage as plain text, validated against the registry.
 */
import type { z } from 'zod';

export type RegimeAccess = 'included' | { addOn: `regime-${string}` };

export interface RegimeSource {
  title: string;
  /** ELI or URL of the legal text. */
  url: string;
  /** ISO date the text was retrieved. */
  retrievedAt: string;
}

/** What a stage's due instant counts from. */
export type StageAnchor =
  | { kind: 'awareness' }
  | { kind: 'classification' }
  | { kind: 'submission'; stage: string }
  | { kind: 'recovery' };

export interface RegimeStage {
  id: string;
  /** Key in the `regimeReport` i18n namespace. */
  labelKey: string;
  repeatable: boolean;
  anchor: StageAnchor;
}

export const CLOCK_STATES = [
  'not_started',
  'pending',
  'due_soon',
  'overdue',
  'met',
  'update_due',
] as const;
export type RegimeClockState = (typeof CLOCK_STATES)[number];

/** A recorded submission: the entity files with the authority, Rediacc records the instant. */
export interface RegimeSubmission {
  stage: string;
  submittedAt: string;
}

export interface RegimeClockInput {
  awareAt: string;
  classifiedAt?: string | null;
  recoveredAt?: string | null;
  submissions?: readonly RegimeSubmission[];
  now: Date;
  /** Regime-specific settings, already validated by `incidentSettings` or `orgSettings`. */
  settings?: Record<string, unknown>;
  /** The org's settings as they stand now; they can only make a deadline stricter. */
  orgSettings?: Record<string, unknown>;
}

export interface RegimeClock {
  stage: string;
  strictDue: string;
  /** The relaxed instant, with the rule that produced it, when one applies. */
  relaxedDue?: string;
  relaxedRule?: string;
  anchor: string;
  state: RegimeClockState;
}

export type RegimeExport = 'json' | 'pdf' | 'csv' | 'stix';

export interface RegimeAssessment {
  inputs: z.ZodType;
  assess(inputs: unknown): unknown;
}

export interface RegimeDefinition {
  /** Lower-case slug. */
  id: string;
  /** Template version string, for example `2025/302 of 2025-02-20`. */
  version: string;
  name: string;
  sources: readonly RegimeSource[];
  stages: readonly RegimeStage[];
  clocks(input: RegimeClockInput): RegimeClock[];
  /** Ordered template field numbers; empty when the regime keeps its own report model. */
  templateFields: readonly string[];
  /** Rediacc evidence path to template field number; the value `entity` marks entity input. */
  fieldMap: Readonly<Record<string, string>>;
  orgSettings: z.ZodType;
  incidentSettings: z.ZodType;
  assessment?: RegimeAssessment;
  access: RegimeAccess;
  exports: readonly RegimeExport[];
}
