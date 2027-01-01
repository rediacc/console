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
import { isSensitiveKey } from '../telemetry/utils.js';
import { AiChangeListSchema } from './change-list.js';
import {
  type AiFormFieldRef,
  type AiFormValue,
  type AskFormInput,
  AskFormInputSchema,
  contractFields,
  FORM_TOKEN_MAX,
  type FormCommandEntry,
  fieldOf,
  fitProblem,
  isGiven,
  isSecretField,
  TOOL_CALL_ID_MAX,
  targetKindOf,
} from './form-base.js';
import { AiFormLayoutSchema, mergeGroups } from './form-layout.js';
import { commandsInstead, fieldsInstead } from './meant.js';

/** The reason named when a blocked entry records none. */
const NOT_PROXYABLE = 'not proxyable';

export * from './form-answer.js';
export * from './form-base.js';
export * from './form-layout.js';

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
      const fields = contractFields(entry).map((known) => known.name);
      problems.push(`${at} has no field ${name}${fieldsInstead(name, fields)}`);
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
  entry: FormCommandEntry | undefined,
  known: readonly string[]
): string[] {
  const at = `command ${index + 1} (${command.pathKey})`;
  if (!entry) {
    return [`${at} is not a command of the CLI${commandsInstead(command.pathKey, known)}`];
  }
  const problems: string[] = [];
  if (!entry.proxyCapable) {
    problems.push(
      `${at} cannot run through the executor: ${entry.proxyBlockedReason ?? NOT_PROXYABLE}`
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
  entryOf: (pathKey: string) => FormCommandEntry | undefined,
  /** The commands a refusal may name in place of one that does not exist. */
  known: readonly string[] = []
): string[] {
  const entries = input.commands.map((command) => entryOf(command.pathKey));
  const linked = (input.links ?? []).flatMap((group, g) =>
    linkProblems(input, entries, group, `link ${g + 1}`)
  );
  return [
    ...input.commands.flatMap((command, index) =>
      commandProblems(index, command, entries[index], known)
    ),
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

/** What one asking reply keeps: the card's tool call id, the validated input and its layout. */
export const AiAskedFormSchema = z.strictObject({
  toolCallId: z.string().min(1).max(TOOL_CALL_ID_MAX),
  form: AskFormInputSchema,
  layout: AiFormLayoutSchema,
  /** What the check of a list of changes found; only beside a form of that kind. */
  list: AiChangeListSchema.optional(),
});

type AiAskedForm = z.infer<typeof AiAskedFormSchema>;

/**
 * What the page sends before it submits a card: the form as it was asked, so that an executor that no longer holds it
 * (it expired, or the container was started anew) can check it again and answer a fresh token.
 */
export const AiFormOpenSchema = z.strictObject({
  conversationId: z.string().min(1).max(200),
  toolCallId: z.string().min(1).max(TOOL_CALL_ID_MAX),
  formToken: z.string().min(1).max(FORM_TOKEN_MAX),
  form: AskFormInputSchema,
});

export type { AiAskedForm };
