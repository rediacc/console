/**
 * The console AI's form card (agent/plans/PLAN-ai-ask-form.md D1, D3, D4 and D8): the model's
 * `ask_form` tool names one or several rdc commands and prefills what it can infer, the turn
 * pauses, and the page shows one card with a Shared block and one section per command. The user
 * edits, skips a section, or cancels with a reason; a submit is the approval of exactly the
 * commands it sends.
 *
 * One definition for every side: the executor validates the tool input ({@link AskFormInputSchema},
 * then {@link formInputProblems} against the contract), computes the layout once
 * ({@link formLayoutOf}) and streams the `form` event (wire.ts); the page posts the submit
 * ({@link AiFormSubmitSchema}) sealed to the executor; the relay reads only the masked summary
 * (sealed-relay.ts); the recorder seals the asked form with the reply and the answer record with the
 * user message (seal.ts); the model reads {@link formToolResult}.
 *
 * Secrets: a field is secret when {@link isSensitiveParam} holds, the rule `maskParams` and the
 * console's CommandForm already share. The model never writes one (a prefill on a secret field is
 * refused), the layout never shares one, the answer record and the tool result know one only as
 * {@link AI_FORM_SECRET_PROVIDED} or {@link AI_FORM_SECRET_EMPTY}, and every digest that leaves the
 * sealed body is taken over the MASKED command ({@link formStepDigest}), so no digest of a
 * low-entropy secret travels in clear. The value itself travels only in the submit's `secrets`
 * list, inside the sealed frame, and the executor strips it before anything else reads the body.
 */

import { z } from 'zod';
import { stepDigest } from '../advisory/step-digest.js';
import { isSensitiveParam, MASKED } from '../cli-contract/mask.js';
import type { ContractCommand } from '../cli-contract/types.js';
import { isSensitiveKey } from '../telemetry/utils.js';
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

const TOOL_CALL_ID_MAX = 200;
const CONVERSATION_ID_MAX = 200;
const FORM_TOKEN_MAX = 4096;

/** A contract pathKey: lowercase words joined by single spaces. */
const PathKeySchema = z
  .string()
  .max(120)
  .regex(/^[a-z0-9][a-z0-9-]*( [a-z0-9][a-z0-9-]*){0,5}$/);

/** A field: an option's long name (no dashes) or a positional's name. */
const FieldNameSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);

/** One field's value: text, a number, a switch, or a list. */
export const AiFormValueSchema = z.union([
  z.string().max(AI_FORM_VALUE_MAX),
  z.number().finite(),
  z.boolean(),
  z.array(z.string().max(AI_FORM_VALUE_MAX)).max(AI_FORM_LIST_MAX),
]);

type AiFormValue = z.infer<typeof AiFormValueSchema>;

export type { AiFormValue };

const ValuesSchema = z
  .record(FieldNameSchema, AiFormValueSchema)
  .refine((values) => Object.keys(values).length <= AI_FORM_VALUES_MAX, {
    message: `at most ${AI_FORM_VALUES_MAX} fields per command`,
  });

/** Whether a value counts as given: a non-empty string or list, a number, or a switch. */
function isGiven(value: AiFormValue | undefined): boolean {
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
    .max(AI_FORM_COMMANDS_MAX - 1),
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
            message: `link ${g + 1} names command ${ref.command + 1}, which the form does not have`,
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
interface MaskEntry extends Pick<ContractCommand, 'options'> {}

/** The fields slice of a contract command. */
interface FieldsEntry extends Pick<ContractCommand, 'positionals' | 'options'> {}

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
function contractFields(entry: FieldsEntry): ContractField[] {
  return [
    ...entry.positionals.map(
      (p): ContractField => ({ name: p.name, shape: p.variadic ? 'list' : 'value' })
    ),
    ...entry.options.map(
      (o): ContractField => ({
        name: o.long,
        shape: optionShape(o),
        ...(o.choices && o.choices.length > 0 ? { choices: o.choices } : {}),
      })
    ),
  ];
}

/** The field `name` of a command (a positional wins a name both carry), or undefined. */
function fieldOf(entry: FieldsEntry, name: string): ContractField | undefined {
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
function fitProblem(field: ContractField, value: AiFormValue): string | null {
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
function targetKindOf(entry: FormCommandEntry, field: string): 'machine' | 'repo' | null {
  if (field === entry.machineOption || field === entry.machinePositional) return 'machine';
  if (field === entry.repoOption || field === entry.repoPositional) return 'repo';
  return null;
}

/** Why each prefilled value of a command is refused: undeclared, misfit, or a secret. */
function valueProblems(
  at: string,
  entry: FormCommandEntry,
  values: Record<string, AiFormValue>
): string[] {
  const problems: string[] = [];
  for (const [name, value] of Object.entries(values)) {
    const field = fieldOf(entry, name);
    if (!field) {
      problems.push(`${at} has no field ${name}`);
      continue;
    }
    const misfit = fitProblem(field, value);
    if (misfit) problems.push(`${at} field ${name} ${misfit}`);
    if (isSecretField(entry, name) && isGiven(value)) {
      problems.push(`${at} prefills the secret field ${name}; the user types a secret`);
    }
  }
  return problems;
}

/** Why one command of a form is refused. */
function commandProblems(
  index: number,
  command: AskFormInput['commands'][number],
  entry: FormCommandEntry | undefined
): string[] {
  const at = `command ${index + 1} (${command.pathKey})`;
  if (!entry) return [`${at} is not an rdc command`];
  const problems: string[] = [];
  if (!entry.proxyCapable) {
    problems.push(
      `${at} cannot run through the executor: ${entry.proxyBlockedReason ?? 'not proxyable'}`
    );
  }
  // The contract cannot flag a positional secret, so a form cannot carry one (mask.ts names the gap).
  const positional = entry.positionals.find((p) => isSensitiveKey(p.name))?.name;
  if (positional !== undefined) {
    problems.push(`${at} takes the secret positional <${positional}>, which a form cannot carry`);
  }
  return [...problems, ...valueProblems(at, entry, command.values ?? {})];
}

/** Why one link group is refused. */
function linkProblems(
  input: AskFormInput,
  entries: readonly (FormCommandEntry | undefined)[],
  group: readonly AiFormFieldRef[],
  label: string
): string[] {
  const problems: string[] = [];
  const known: { ref: AiFormFieldRef; entry: FormCommandEntry }[] = [];
  for (const ref of group) {
    const entry = entries[ref.command];
    if (entry && fieldOf(entry, ref.field)) known.push({ ref, entry });
    else if (entry)
      problems.push(`${label} names ${ref.field}, which command ${ref.command + 1} lacks`);
  }
  for (const { ref } of known.filter(({ ref, entry }) => isSecretField(entry, ref.field))) {
    problems.push(`${label} names the secret field ${ref.field}; a secret is never shared`);
  }
  const kinds = new Set(known.map(({ ref, entry }) => targetKindOf(entry, ref.field)));
  if (kinds.has('machine') && kinds.has('repo')) {
    problems.push(`${label} joins a machine with a repository`);
  }
  const prefills = new Set(
    known
      .map(({ ref }) => input.commands[ref.command]?.values?.[ref.field])
      .filter(isGiven)
      .map((value) => JSON.stringify(value))
  );
  if (prefills.size > 1) problems.push(`${label} joins fields prefilled differently`);
  return problems;
}

/** Why links that pass alone still merge two different prefills: groups chain through a shared bucket (R2 of the layout). */
function chainProblems(
  input: AskFormInput,
  entries: readonly (FormCommandEntry | undefined)[],
  linked: readonly string[]
): string[] {
  if (linked.some((problem) => problem.endsWith('prefilled differently'))) return [];
  const { groups, prefillOf } = mergeGroups(input, entries);
  const conflicted = groups.some(
    (members) =>
      new Set(
        members
          .map(prefillOf)
          .filter(isGiven)
          .map((v) => JSON.stringify(v))
      ).size > 1
  );
  return conflicted ? ['links chain fields prefilled differently into one shared field'] : [];
}

/**
 * Everything the contract refuses in a form (D2), in order: an unknown pathKey, a command the
 * executor cannot run, a secret positional, an undeclared field, a value that does not fit its
 * field, a prefilled secret, and a link that names an unknown or secret field, joins a machine
 * with a repository, or joins two different prefills. An empty list is a form the contract admits;
 * the executor adds the config and policy checks. A mandatory field left empty is no problem (R2).
 */
export function formInputProblems(
  input: AskFormInput,
  entryOf: (pathKey: string) => FormCommandEntry | undefined
): string[] {
  const entries = input.commands.map((command) => entryOf(command.pathKey));
  const linked = (input.links ?? []).flatMap((group, g) =>
    linkProblems(input, entries, group, `link ${g + 1}`)
  );
  return [
    ...input.commands.flatMap((command, index) => commandProblems(index, command, entries[index])),
    ...linked,
    ...chainProblems(input, entries, linked),
  ];
}

/**
 * The `ask_form` input schema under a contract: the shape of {@link AskFormInputSchema}, then every
 * problem of {@link formInputProblems} as an issue, so a prefilled secret, an undeclared field or a
 * command the executor cannot run is a schema refusal.
 */
export function askFormInputSchemaFor(entryOf: (pathKey: string) => FormCommandEntry | undefined) {
  return AskFormInputSchema.superRefine((input, ctx) => {
    for (const message of formInputProblems(input, entryOf)) {
      ctx.addIssue({ code: 'custom', message, path: ['commands'] });
    }
  });
}

// ─── Layout ──────────────────────────────────────────────────────────────────

/** One field shown once for several commands: editing it sets every member. */
export const AiFormSharedFieldSchema = z.strictObject({
  /** The picker the field draws: the strictest member's resource, or a plain value. */
  kind: z.enum(['machine', 'repo', 'value']),
  members: z
    .array(AiFormFieldRefSchema)
    .min(2)
    .max(AI_FORM_COMMANDS_MAX * 4),
  /** The members' common prefill, when they have one. */
  value: AiFormValueSchema.optional(),
});

/** One command's section: its divider and heading, then its fields the Shared block does not hold. */
export const AiFormSectionSchema = z.strictObject({
  command: AiFormFieldRefSchema.shape.command,
  pathKey: PathKeySchema,
  heading: z.string().max(AI_FORM_HEADING_MAX).optional(),
  /** Contract order (positionals, then options); the page orders them for display. */
  fields: z.array(FieldNameSchema).max(200),
});

/** The card's layout (D3), computed once by the executor so the page and the model agree on it. */
export const AiFormLayoutSchema = z.strictObject({
  shared: z.array(AiFormSharedFieldSchema).max(AI_FORM_COMMANDS_MAX * 4),
  sections: z.array(AiFormSectionSchema).min(1).max(AI_FORM_COMMANDS_MAX),
});

type AiFormLayout = z.infer<typeof AiFormLayoutSchema>;
type AiFormSharedField = z.infer<typeof AiFormSharedFieldSchema>;

export type { AiFormLayout, AiFormSharedField };

/** A union-find over `command:field` keys. */
function unionFind() {
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    let root = key;
    while (parent.get(root) !== undefined && parent.get(root) !== root) {
      root = parent.get(root) as string;
    }
    parent.set(key, root);
    return root;
  };
  const union = (a: string, b: string): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };
  return { find, union };
}

const keyOf = (ref: AiFormFieldRef): string => `${ref.command}:${ref.field}`;

/** The picker a shared field draws: machine when any member is one, then repo, else a value. */
function sharedKindOf(kinds: readonly ('machine' | 'repo' | null)[]): AiFormSharedField['kind'] {
  if (kinds.includes('machine')) return 'machine';
  if (kinds.includes('repo')) return 'repo';
  return 'value';
}

/** The fields of a form in order, their prefills, their target kinds, and which of them may merge. */
function formFields(input: AskFormInput, entries: readonly (FormCommandEntry | undefined)[]) {
  const order: AiFormFieldRef[] = [];
  entries.forEach((entry, command) => {
    if (!entry) return;
    for (const field of contractFields(entry)) order.push({ command, field: field.name });
  });
  const prefillOf = (ref: AiFormFieldRef): AiFormValue | undefined =>
    input.commands[ref.command]?.values?.[ref.field];
  const targetOf = (ref: AiFormFieldRef): 'machine' | 'repo' | null => {
    const entry = entries[ref.command];
    return entry ? targetKindOf(entry, ref.field) : null;
  };
  const mergeable = (ref: AiFormFieldRef): boolean => {
    const entry = entries[ref.command];
    return (
      entry !== undefined &&
      fieldOf(entry, ref.field) !== undefined &&
      !isSecretField(entry, ref.field)
    );
  };
  return { order, prefillOf, targetOf, mergeable };
}

/** Every merge group of a form, singletons included: rule (a) target buckets and rule (b) link groups, joined transitively. */
function mergeGroups(input: AskFormInput, entries: readonly (FormCommandEntry | undefined)[]) {
  const fields = formFields(input, entries);
  const { order, prefillOf, targetOf, mergeable } = fields;
  const { find, union } = unionFind();
  const join = (members: readonly AiFormFieldRef[]): void => {
    for (const ref of members.slice(1)) union(keyOf(members[0]), keyOf(ref));
  };

  // Rule (a): one bucket per resource kind and prefill.
  const buckets = new Map<string, AiFormFieldRef[]>();
  for (const ref of order.filter((r) => targetOf(r) !== null && mergeable(r))) {
    const prefill = prefillOf(ref);
    const bucket = JSON.stringify([targetOf(ref), isGiven(prefill) ? prefill : '']);
    buckets.set(bucket, [...(buckets.get(bucket) ?? []), ref]);
  }
  for (const members of buckets.values()) join(members);
  // Rule (b): every link group.
  for (const group of input.links ?? []) join(group.filter(mergeable));

  const groups = new Map<string, AiFormFieldRef[]>();
  for (const ref of order) {
    const root = find(keyOf(ref));
    groups.set(root, [...(groups.get(root) ?? []), ref]);
  }
  return { ...fields, groups: [...groups.values()] };
}

/**
 * The card's layout (D3). Fields merge into the Shared block by two rules, never by flag names:
 * (a) target fields the contract binds to the same resource kind whose prefills are equal or both
 * empty; (b) every `links` group. A secret field never merges. A target whose prefill differs from
 * its siblings stays in its own section. Call it on an input {@link formInputProblems} admitted.
 */
export function formLayoutOf(
  input: AskFormInput,
  entryOf: (pathKey: string) => FormCommandEntry | undefined
): AiFormLayout {
  const entries = input.commands.map((command) => entryOf(command.pathKey));
  const { order, prefillOf, targetOf, groups } = mergeGroups(input, entries);
  const shared: AiFormSharedField[] = groups
    .filter((members) => members.length >= 2)
    .map((members) => {
      const value = members.map(prefillOf).find(isGiven);
      return {
        kind: sharedKindOf(members.map(targetOf)),
        members,
        ...(value === undefined ? {} : { value }),
      };
    });
  const sharedKeys = new Set(shared.flatMap((field) => field.members.map(keyOf)));

  const sections = input.commands.map((command, index) => ({
    command: index,
    pathKey: command.pathKey,
    ...(command.heading === undefined ? {} : { heading: command.heading }),
    fields: order
      .filter((ref) => ref.command === index && !sharedKeys.has(keyOf(ref)))
      .map((ref) => ref.field),
  }));
  return { shared, sections };
}

/** What one asking reply keeps: the card's tool call id, the validated input and its layout. */
export const AiAskedFormSchema = z.strictObject({
  toolCallId: z.string().min(1).max(TOOL_CALL_ID_MAX),
  form: AskFormInputSchema,
  layout: AiFormLayoutSchema,
});

type AiAskedForm = z.infer<typeof AiAskedFormSchema>;

export type { AiAskedForm };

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
 * The step digest of a form command over its MASKED params and positionals: the one digest the
 * relay's passkey tap, the clear summary and the executor's grant bind a form command by. Whatever
 * the page put into a secret field, the digest never covers it.
 */
export function formStepDigest(
  entry: MaskEntry | undefined,
  command: {
    pathKey: string;
    params: Record<string, unknown>;
    positionals: Record<string, unknown>;
  }
): Promise<string> {
  return stepDigest({ pathKey: command.pathKey, ...maskedFormCommand(entry, command) });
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
  asked: Pick<AiAskedForm, 'toolCallId' | 'form'>,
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

/** How one form command ended. */
export const AI_FORM_OUTCOMES = ['ok', 'warnings', 'failed', 'not_run', 'refused'] as const;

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
