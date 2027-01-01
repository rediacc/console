/** What a person said by sending a form (ai-form-routes.ts): its targets, which of them they typed, and no secret. */
import { type AiFormSubmit, type AskFormInput, isSecretField } from '@rediacc/shared/ai/form';
import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { HeardForm } from './ai-routes-heard.js';
import { entriesOfForm } from './form-install.js';

type SentForm = Pick<AiFormSubmit, 'toolCallId' | 'commands'>;

export const isEmpty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

/** A bag without its empty values and without the fields `drop` names. */
export function kept<V>(
  bag: Record<string, V>,
  drop: (field: string) => boolean
): Record<string, V> {
  return Object.fromEntries(Object.entries(bag).filter(([k, v]) => !isEmpty(v) && !drop(k)));
}

/** The fields of a command that say what it is about: its positionals, and an option that names a machine or a repository. */
function targetsOf(entry: ContractCommand, values: Record<string, unknown>): Map<string, string> {
  const fields = [
    ...entry.positionals.map(({ name }) => name),
    ...[entry.machineOption, entry.repoOption].filter((name) => name !== null),
  ];
  const given = fields.map((field) => [field, values[field]] as const);
  return new Map(
    given.filter(
      (one): one is readonly [string, string] => typeof one[1] === 'string' && one[1] !== ''
    )
  );
}

/** What the person sent, for the conversation's facts: their targets, which of them they typed, and no secret. */
export function heardFormOf(body: SentForm, asked: AskFormInput): HeardForm {
  const entryOf = entriesOfForm(asked);
  const commands = body.commands.map(({ pathKey, params, positionals, skipped }, index) => {
    const entry = entryOf(pathKey);
    const before = asked.commands[index]?.values ?? {};
    const values = kept({ ...params, ...positionals }, (field) => isSecretField(entry, field));
    const targets = entry && !skipped ? [...targetsOf(entry, values)] : [];
    return {
      ...{ pathKey, values },
      targets: targets.map(([, name]) => name),
      typed: targets.filter(([field, name]) => before[field] !== name).map(([, name]) => name),
    };
  });
  return { toolCallId: body.toolCallId, commands };
}
