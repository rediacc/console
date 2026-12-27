/**
 * The form card's layout (D3): the Shared block and one section per command, and the merge groups
 * the layout and the link-chain check both read. form.ts re-exports the public names.
 */

import { z } from 'zod';
import {
  AI_FORM_COMMANDS_MAX,
  AI_FORM_HEADING_MAX,
  type AiFormFieldRef,
  AiFormFieldRefSchema,
  type AiFormValue,
  AiFormValueSchema,
  type AskFormInput,
  contractFields,
  FieldNameSchema,
  type FormCommandEntry,
  fieldOf,
  isGiven,
  isSecretField,
  PathKeySchema,
  targetKindOf,
} from './form-base.js';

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
/** What a question of a blueprint shows beside its field: the page knows no blueprints, so the layout says it. */
export const AiFormAskSchema = z.strictObject({
  field: FieldNameSchema,
  label: z.string().min(1).max(120),
  /** What to know before the answer, each a sentence of its own. */
  hints: z.array(z.string().min(1).max(120)).max(3).optional(),
  choices: z.array(z.string().max(60)).max(8).optional(),
  default: z.string().max(200).optional(),
});

export const AiFormLayoutSchema = z.strictObject({
  shared: z.array(AiFormSharedFieldSchema).max(AI_FORM_COMMANDS_MAX * 4),
  sections: z.array(AiFormSectionSchema).min(1).max(AI_FORM_COMMANDS_MAX),
  /** The questions of the app that an install names; only a page that says it knows them gets a form with some. */
  asks: z.array(AiFormAskSchema).max(6).optional(),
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
export function mergeGroups(
  input: AskFormInput,
  entries: readonly (FormCommandEntry | undefined)[]
) {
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
