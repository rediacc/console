/**
 * The form card's submit and answer (D6 to D8): the submit body the page seals, the masked step
 * digest, the answer record the transcript keeps, and the tool result the model reads. form.ts
 * re-exports the public names.
 */

import { z } from 'zod';
import { keyedStepDigest, type StepKey } from '../advisory/step-digest.js';
import { contractSlotReadable } from '../advisory/step-display.js';
import { MASKED } from '../cli-contract/mask.js';
import type { ContractCommand } from '../cli-contract/types.js';
import {
  AI_FORM_COMMANDS_MAX,
  AI_FORM_REASON_MAX,
  AI_FORM_SECRET_EMPTY,
  AI_FORM_SECRET_MAX,
  AI_FORM_SECRET_PROVIDED,
  AI_FORM_SECRETS_MAX,
  AiFormFieldRefSchema,
  type AiFormValue,
  type AskFormInput,
  CONVERSATION_ID_MAX,
  contractFields,
  FieldNameSchema,
  type FieldsEntry,
  FORM_TOKEN_MAX,
  isSecretField,
  type MaskEntry,
  PathKeySchema,
  TOOL_CALL_ID_MAX,
  ValuesSchema,
} from './form-base.js';

// ─── Submit ──────────────────────────────────────────────────────────────────

/** One command as the user submits it: masked (a secret field holds {@link MASKED} or nothing). */
export const AiFormCommandSubmitSchema = z.strictObject({
  pathKey: PathKeySchema,
  params: ValuesSchema,
  positionals: ValuesSchema,
  /** The user switched "Skip this command" on. */
  skipped: z.literal(true).optional(),
});

type AiFormCommandSubmit = z.infer<typeof AiFormCommandSubmitSchema>;

export type { AiFormCommandSubmit };

/** One secret the user typed, for one field of one command: it travels sealed, never in clear. */
export const AiFormSecretSchema = z.strictObject({
  command: AiFormFieldRefSchema.shape.command,
  field: FieldNameSchema,
  value: z.string().min(1).max(AI_FORM_SECRET_MAX),
});

/**
 * The body of a form submit or cancel (D6, D7), sealed by the page to the executor's
 * `/v1/ai/form`. `grand` is the page's marking of the commands whose target is a grand repo, for
 * the relay's tap decision; the executor strips it and decides for itself (sealed-relay.ts
 * AI_ACCOUNT_FIELDS), as it does for an approval's.
 */
export const AiFormSubmitSchema = z
  .strictObject({
    conversationId: z.string().min(1).max(CONVERSATION_ID_MAX),
    toolCallId: z.string().min(1).max(TOOL_CALL_ID_MAX),
    formToken: z.string().min(1).max(FORM_TOKEN_MAX),
    cancelled: z.literal(true).optional(),
    reason: z.string().trim().max(AI_FORM_REASON_MAX).optional(),
    commands: z.array(AiFormCommandSubmitSchema).max(AI_FORM_COMMANDS_MAX),
    secrets: z.array(AiFormSecretSchema).max(AI_FORM_SECRETS_MAX).optional(),
    grand: z.array(AiFormFieldRefSchema.shape.command).max(AI_FORM_COMMANDS_MAX).optional(),
  })
  .refine((body) => body.cancelled === true || body.reason === undefined, {
    message: 'only a cancel carries a reason',
    path: ['reason'],
  })
  .refine((body) => body.cancelled !== true || (body.secrets ?? []).length === 0, {
    message: 'a cancel carries no secret',
    path: ['secrets'],
  });

type AiFormSubmit = z.infer<typeof AiFormSubmitSchema>;

export type { AiFormSubmit };

/** A command's params and positionals with every secret field replaced by {@link MASKED}. */
export function maskedFormCommand(
  entry: MaskEntry | undefined,
  command: { params: Record<string, unknown>; positionals: Record<string, unknown> }
): { params: Record<string, unknown>; positionals: Record<string, unknown> } {
  const mask = (values: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(values).map(([k, v]) => [k, isSecretField(entry, k) ? MASKED : v])
    );
  // A positional is never a contract option, so the name rule alone masks it.
  return { params: mask(command.params), positionals: mask(command.positionals) };
}

/**
 * The step digest of a form command over its MASKED params and positionals, keyed under the config's step key with
 * the readable slots of its contract row committed as tagged plain values (AP17): the one digest the relay's passkey
 * tap, the clear summary and the executor's grant bind a form command by. Whatever the page put into a secret field,
 * the digest never covers it, and without the key the account server cannot confirm a guess at any hashed value.
 */
export function formStepDigest(
  entry: (MaskEntry & Pick<ContractCommand, 'positionals'>) | undefined,
  command: {
    pathKey: string;
    params: Record<string, unknown>;
    positionals: Record<string, unknown>;
  },
  stepKey: StepKey
): Promise<string> {
  return keyedStepDigest(
    { pathKey: command.pathKey, ...maskedFormCommand(entry, command) },
    stepKey,
    contractSlotReadable(entry)
  );
}

// ─── Answer record and tool result ──────────────────────────────────────────

const SecretStateSchema = z.enum([AI_FORM_SECRET_PROVIDED, AI_FORM_SECRET_EMPTY]);

/**
 * One command of an answered form, as the transcript keeps it. The schema cannot tell a secret field
 * without the contract; {@link formAnswerRecord} builds the record and keeps no secret value.
 */
const AiFormAnsweredCommandSchema = z
  .strictObject({
    pathKey: PathKeySchema,
    /** The submitted values of the command's non-secret fields, keyed by field name. */
    values: ValuesSchema,
    /** Each secret field of the command: whether the user filled it. */
    secrets: z.record(FieldNameSchema, SecretStateSchema).optional(),
    /** The fields the user changed from the model's prefill. */
    edited: z.array(FieldNameSchema).max(200),
    skipped: z.literal(true).optional(),
  })
  .superRefine((command, ctx) => {
    for (const field of Object.keys(command.values)) {
      if (command.secrets?.[field] !== undefined) {
        ctx.addIssue({
          code: 'custom',
          message: `${field} is both a value and a secret`,
          path: ['secrets', field],
        });
      }
    }
  });

/**
 * The answer to a form card, as the answering user message keeps it and the account claims once
 * per tool call: submitted with each command's masked values, or cancelled with the user's reason.
 */
export const AiFormAnswerRecordSchema = z
  .strictObject({
    toolCallId: z.string().min(1).max(TOOL_CALL_ID_MAX),
    status: z.enum(['submitted', 'cancelled']),
    reason: z.string().trim().max(AI_FORM_REASON_MAX).optional(),
    commands: z.array(AiFormAnsweredCommandSchema).max(AI_FORM_COMMANDS_MAX),
  })
  .refine((record) => record.status === 'cancelled' || record.reason === undefined, {
    message: 'only a cancel carries a reason',
    path: ['reason'],
  });

type AiFormAnswerRecord = z.infer<typeof AiFormAnswerRecordSchema>;

export type { AiFormAnswerRecord };

/** The secret fields of a submitted command: its contract's, and any submitted key that is one. */
function secretNamesOf(
  entry: FieldsEntry | undefined,
  command: Pick<AiFormCommandSubmit, 'params' | 'positionals'>
): Set<string> {
  const declared = entry ? contractFields(entry).map((f) => f.name) : [];
  const submitted = Object.keys({ ...command.params, ...command.positionals });
  return new Set([...declared, ...submitted].filter((name) => isSecretField(entry, name)));
}

/** The fields whose submitted value differs from the model's prefill. */
function editedFields(
  values: Record<string, AiFormValue>,
  prefill: Record<string, AiFormValue>,
  secretNames: ReadonlySet<string>
): string[] {
  const names = new Set([...Object.keys(values), ...Object.keys(prefill)]);
  return [...names].filter(
    (field) =>
      !secretNames.has(field) &&
      JSON.stringify(values[field] ?? '') !== JSON.stringify(prefill[field] ?? '')
  );
}

/** One submitted command as the transcript keeps it: no secret value, only provided or empty. */
function answeredCommand(
  command: AiFormCommandSubmit,
  index: number,
  prefill: Record<string, AiFormValue>,
  entry: FieldsEntry | undefined,
  typed: AiFormSubmit['secrets']
) {
  const secretNames = secretNamesOf(entry, command);
  const values = Object.fromEntries(
    Object.entries({ ...command.params, ...command.positionals }).filter(
      ([field]) => !secretNames.has(field)
    )
  );
  const secrets = Object.fromEntries(
    [...secretNames].map((field) => {
      const provided = (typed ?? []).some((s) => s.command === index && s.field === field);
      return [field, provided ? AI_FORM_SECRET_PROVIDED : AI_FORM_SECRET_EMPTY];
    })
  );
  // A provided secret counts as edited: the model never prefills one.
  const edited = [
    ...editedFields(values, prefill, secretNames),
    ...Object.keys(secrets).filter((field) => secrets[field] === AI_FORM_SECRET_PROVIDED),
  ];
  return {
    pathKey: command.pathKey,
    values,
    ...(secretNames.size > 0 ? { secrets } : {}),
    edited,
    ...(command.skipped ? { skipped: true as const } : {}),
  };
}

/**
 * The answer record of a submit or cancel, built with the contract: every secret field leaves the
 * values and is kept as provided or empty, and `edited` names the fields whose value differs from
 * the model's prefill.
 */
export function formAnswerRecord(
  asked: { toolCallId: string; form: AskFormInput },
  body: Pick<AiFormSubmit, 'cancelled' | 'reason' | 'commands' | 'secrets'>,
  entryOf: (pathKey: string) => FieldsEntry | undefined
): AiFormAnswerRecord {
  if (body.cancelled === true) {
    const reason = body.reason?.trim();
    return {
      toolCallId: asked.toolCallId,
      status: 'cancelled',
      ...(reason ? { reason } : {}),
      commands: [],
    };
  }
  return AiFormAnswerRecordSchema.parse({
    toolCallId: asked.toolCallId,
    status: 'submitted',
    commands: body.commands.map((command, index) =>
      answeredCommand(
        command,
        index,
        asked.form.commands[index]?.values ?? {},
        entryOf(command.pathKey),
        body.secrets
      )
    ),
  });
}

/** How one form command ended; `running` when its job went on after the answer. */
export const AI_FORM_OUTCOMES = [
  'ok',
  'warnings',
  'failed',
  'not_run',
  'refused',
  'running',
] as const;

type AiFormOutcome = (typeof AI_FORM_OUTCOMES)[number];

/** One command's run, as the resume turn reports it; `output` is already scrubbed and fenced. */
export interface AiFormCommandRun {
  outcome: AiFormOutcome;
  why?: string;
  output?: unknown;
}

/** The tool result the model reads for an answered form (D8). */
export interface AiFormToolResult {
  status: 'submitted' | 'cancelled';
  reason?: string;
  commands: {
    pathKey: string;
    values: Record<string, AiFormValue>;
    edited: string[];
    outcome: AiFormOutcome;
    why?: string;
    output?: unknown;
  }[];
}

/**
 * The tool result of the `ask_form` call: each command's masked values (a secret reads as
 * provided or empty), the fields the user edited, and how the command ended. A command without a
 * run is `not_run`: skipped by the user, or not reached.
 */
export function formToolResult(
  record: AiFormAnswerRecord,
  runs: readonly (AiFormCommandRun | undefined)[] = []
): AiFormToolResult {
  return {
    status: record.status,
    ...(record.reason === undefined ? {} : { reason: record.reason }),
    commands: record.commands.map((command, index) => {
      const run: AiFormCommandRun = runs[index] ?? {
        outcome: 'not_run',
        why: command.skipped ? 'skipped by the user' : 'not run',
      };
      return {
        pathKey: command.pathKey,
        values: { ...command.values, ...command.secrets },
        edited: command.edited,
        outcome: run.outcome,
        ...(run.why === undefined ? {} : { why: run.why }),
        ...(run.output === undefined ? {} : { output: run.output }),
      };
    }),
  };
}
