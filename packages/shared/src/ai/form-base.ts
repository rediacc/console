/**
 * The form card's base (form.ts): its limits, the value and field-reference schemas, the
 * `ask_form` input schema, and the contract slice a form reads. form-layout.ts, form-answer.ts and
 * form.ts build on it, and form.ts re-exports the public names.
 */

import { z } from 'zod';
import { isSensitiveParam } from '../cli-contract/mask.js';
import type { ContractCommand } from '../cli-contract/types.js';
import { AI_QUESTION_OTHER_MAX } from './question.js';

/** The UI tool that puts a form to the user. */
export const AI_ASK_FORM_TOOL = 'ask_form';

/** The code of a submit or cancel for a form another answer already claimed. */
export const AI_FORM_ANSWERED = 'AI_FORM_ANSWERED';

/** The code of a secret handle taken twice, expired, or presented for another command. */
export const AI_FORM_HANDLE_SPENT = 'AI_FORM_HANDLE_SPENT';

/** What the model reads for a secret field the user filled, and for one left empty. */
export const AI_FORM_SECRET_PROVIDED = 'provided';
export const AI_FORM_SECRET_EMPTY = 'empty';

/** The most commands one form covers. */
export const AI_FORM_COMMANDS_MAX = 6;
/** The longest card title and intro line, in characters. */
export const AI_FORM_TITLE_MAX = 120;
export const AI_FORM_INTRO_MAX = 500;
/** The longest section heading, in characters. */
export const AI_FORM_HEADING_MAX = 80;
/** The most prefilled fields of one command. */
export const AI_FORM_VALUES_MAX = 40;
/** The longest prefilled or submitted value, and the most items of a list value. */
export const AI_FORM_VALUE_MAX = 2000;
export const AI_FORM_LIST_MAX = 32;
/** The most link groups of one form, and the most fields one group joins. */
export const AI_FORM_LINKS_MAX = 12;
export const AI_FORM_LINK_FIELDS_MAX = 12;
/** The longest secret value a submit carries, and the most secrets one submit carries. */
export const AI_FORM_SECRET_MAX = 8192;
export const AI_FORM_SECRETS_MAX = 24;
/** The longest cancel reason, in characters: the question card's free-text bound. */
export const AI_FORM_REASON_MAX = AI_QUESTION_OTHER_MAX;

export const TOOL_CALL_ID_MAX = 200;
export const CONVERSATION_ID_MAX = 200;
export const FORM_TOKEN_MAX = 4096;

/** A contract pathKey: lowercase words joined by single spaces. */
export const PathKeySchema = z
  .string()
  .max(120)
  .regex(/^[a-z0-9][a-z0-9-]*( [a-z0-9][a-z0-9-]*){0,5}$/);

/** A field: an option's long name (no dashes) or a positional's name. */
export const FieldNameSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);

/** One field's value: text, a number, a switch, or a list. */
export const AiFormValueSchema = z.union([
  z.string().max(AI_FORM_VALUE_MAX),
  z.number().finite(),
  z.boolean(),
  z.array(z.string().max(AI_FORM_VALUE_MAX)).max(AI_FORM_LIST_MAX),
]);

type AiFormValue = z.infer<typeof AiFormValueSchema>;

export type { AiFormValue };

export const ValuesSchema = z
  .record(FieldNameSchema, AiFormValueSchema)
  .refine((values) => Object.keys(values).length <= AI_FORM_VALUES_MAX, {
    message: `at most ${AI_FORM_VALUES_MAX} fields per command`,
  });

/** Whether a value counts as given: a non-empty string or list, a number, or a switch. */
export function isGiven(value: AiFormValue | undefined): boolean {
  if (value === undefined) return false;
  if (typeof value === 'string') return value !== '';
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

/** A field of one command of the form. */
export const AiFormFieldRefSchema = z.strictObject({
  command: z
    .number()
    .int()
    .nonnegative()
    .max(AI_FORM_COMMANDS_MAX - 1)
    .describe('The place of the command in `commands`, counted from 0: the first is 0'),
  field: FieldNameSchema,
});

type AiFormFieldRef = z.infer<typeof AiFormFieldRefSchema>;

export type { AiFormFieldRef };

const AskFormCommandSchema = z.strictObject({
  pathKey: PathKeySchema,
  heading: z.string().trim().min(1).max(AI_FORM_HEADING_MAX).optional(),
  values: ValuesSchema.optional(),
});

/**
 * The shape of the `ask_form` tool's input (D1), links included. It knows no contract, so it cannot
 * tell a secret field: {@link askFormInputSchemaFor} is the schema that refuses everything the
 * contract refuses, a prefilled secret among it.
 */
export const AskFormInputSchema = z
  .strictObject({
    /** A list of changes to start with one press (change-list.ts); absent for a form with questions. The executor sets it. */
    kind: z.literal('changes').optional(),
    title: z.string().trim().min(1).max(AI_FORM_TITLE_MAX),
    intro: z.string().max(AI_FORM_INTRO_MAX).optional(),
    commands: z.array(AskFormCommandSchema).min(1).max(AI_FORM_COMMANDS_MAX),
    links: z
      .array(z.array(AiFormFieldRefSchema).min(2).max(AI_FORM_LINK_FIELDS_MAX))
      .max(AI_FORM_LINKS_MAX)
      .optional(),
  })
  .superRefine((input, ctx) => {
    const seen = new Set<string>();
    (input.links ?? []).forEach((group, g) => {
      group.forEach((ref, m) => {
        const key = `${ref.command}:${ref.field}`;
        if (ref.command >= input.commands.length) {
          ctx.addIssue({
            code: 'custom',
            message: `link ${g + 1} has "command": ${ref.command}, but commands count from 0, so the last one here is ${input.commands.length - 1}`,
            path: ['links', g, m],
          });
        }
        if (seen.has(key)) {
          ctx.addIssue({
            code: 'custom',
            message: `link ${g + 1} names ${ref.field} of command ${ref.command + 1} a second time`,
            path: ['links', g, m],
          });
        }
        seen.add(key);
      });
    });
  });

type AskFormInput = z.infer<typeof AskFormInputSchema>;

export type { AskFormInput };

// ─── Contract fields ─────────────────────────────────────────────────────────

/** The contract slice the form reads of a command. */
export interface FormCommandEntry
  extends Pick<
    ContractCommand,
    | 'pathKey'
    | 'positionals'
    | 'options'
    | 'proxyCapable'
    | 'proxyBlockedReason'
    | 'machineOption'
    | 'machinePositional'
    | 'repoOption'
    | 'repoPositional'
  > {}

/** The masking slice of a contract command: its options. */
export interface MaskEntry extends Pick<ContractCommand, 'options'> {}

/** The fields slice of a contract command. */
export interface FieldsEntry extends Pick<ContractCommand, 'positionals' | 'options'> {}

/**
 * Whether `field` of a command is secret: the contract's `sensitive` flag on an option, the name
 * rule on anything else (a positional, an undeclared key), exactly as {@link isSensitiveParam}.
 */
export function isSecretField(entry: MaskEntry | undefined, field: string): boolean {
  // isSensitiveParam reads only `options`; the wider type is the mask module's signature.
  return isSensitiveParam(entry as ContractCommand | undefined, field);
}

/** A field of a command: positionals first (as the CLI takes them), then options. */
interface ContractField {
  name: string;
  /** `switch` takes a boolean, `list` several strings, `value` one string or number. */
  shape: 'switch' | 'list' | 'value';
  choices?: string[];
}

function optionShape(option: ContractCommand['options'][number]): ContractField['shape'] {
  if (!option.valueTaking) return 'switch';
  return option.variadic ? 'list' : 'value';
}

/** Every field of a command, positionals first, then options, in contract order. */
export function contractFields(entry: FieldsEntry): ContractField[] {
  return [
    ...entry.positionals.map(
      (p): ContractField => ({ name: p.name, shape: p.variadic ? 'list' : 'value' })
    ),
    // An option for the caller's own terminal has no place in a form.
    ...entry.options
      .filter((o) => o.proxyCapable !== false)
      .map(
        (o): ContractField => ({
          name: o.long,
          shape: optionShape(o),
          ...(o.choices && o.choices.length > 0 ? { choices: o.choices } : {}),
        })
      ),
  ];
}

/** The field `name` of a command (a positional wins a name both carry), or undefined. */
export function fieldOf(entry: FieldsEntry, name: string): ContractField | undefined {
  return contractFields(entry).find((f) => f.name === name);
}

/** Why `value` does not fit a one-value field, or null when it does. */
function singleFitProblem(field: ContractField, value: AiFormValue): string | null {
  if (typeof value === 'boolean' || Array.isArray(value)) return 'takes one value';
  if (field.choices && value !== '' && !field.choices.includes(String(value))) {
    return `takes one of ${field.choices.join(', ')}`;
  }
  return null;
}

/** Why `value` does not fit `field`, or null when it does. */
export function fitProblem(field: ContractField, value: AiFormValue): string | null {
  switch (field.shape) {
    case 'switch':
      return typeof value === 'boolean' ? null : 'takes true or false';
    case 'list':
      return Array.isArray(value) || typeof value === 'string' ? null : 'takes a list of values';
    case 'value':
      return singleFitProblem(field, value);
  }
}

/** The resource a target field names: the contract's own binding, never a flag name. */
export function targetKindOf(entry: FormCommandEntry, field: string): 'machine' | 'repo' | null {
  if (field === entry.machineOption || field === entry.machinePositional) return 'machine';
  if (field === entry.repoOption || field === entry.repoPositional) return 'repo';
  return null;
}
