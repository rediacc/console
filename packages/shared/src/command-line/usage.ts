/**
 * The usage line of a command and the fixed `rdc ` prefix of the console's dock box
 * (PLAN-console-dock-prompt Design 1, 4).
 *
 * The dock box shows `rdc ` outside its editable text: the caller keeps the whole line, the input
 * edits only what follows the prefix, and the analysed line always starts with it, so the box can
 * never raise `not-rdc`. The usage line is what the box's side card prints for a command.
 */
import type { ContractCommand, ContractOption, ContractPositional } from '../cli-contract/types.js';

/** The metavar shown for a value that names none. */
const VALUE_PLACEHOLDER = 'value';

/** The prefix every line of a prefixed box starts with. */
export const RDC_PREFIX = 'rdc ';

/** A leading `rdc` word typed or pasted into the editable text, with the whitespace after it (or alone). */
const LEADING_RDC = /^\s*rdc(?:\s+|$)/;

/** The editable text without a leading `rdc ` the user typed or pasted. */
export function stripRdcPrefix(text: string): string {
  return text.replace(LEADING_RDC, '');
}

/** The whole line of a prefixed box: `rdc ` and the editable text, never a doubled `rdc`. */
export function withRdcPrefix(text: string): string {
  return RDC_PREFIX + stripRdcPrefix(text);
}

/** The placeholder a resource positional shows: its noun, whatever the argument is called. */
const PLACEHOLDER_OF_KIND: Partial<Record<ContractPositional['kind'], string>> = {
  machine: 'machine',
  'repo-ref': 'repo',
  'datastore-ref': 'datastore',
  cluster: 'cluster',
  storage: 'storage',
  strategy: 'strategy',
  provider: 'provider',
};

/** A positional shows its name as `<name>` when required and `[name]` when optional (R15: never a real name). */
function positionalUsage(slot: ContractPositional): string {
  const base = PLACEHOLDER_OF_KIND[slot.kind] ?? slot.name;
  const name = slot.variadic ? `${base}...` : base;
  return slot.required ? `<${name}>` : `[${name}]`;
}

/** The value placeholder Commander's flags string names (`<dir>`), or `<value>` when it names none. */
function valuePlaceholder(option: ContractOption): string {
  const named = /[<[]([^>\]]+)[>\]]/.exec(option.flags);
  return `<${named?.[1] ?? VALUE_PLACEHOLDER}>`;
}

function mandatoryUsage(option: ContractOption): string {
  return option.valueTaking ? `--${option.long} ${valuePlaceholder(option)}` : `--${option.long}`;
}

/**
 * `rdc <path> <required> [optional] [rest...] --mandatory <value> [options]`: the positionals in
 * declared order, then every mandatory option with its value placeholder, then `[options]` when the
 * command takes any other option.
 */
export function usageLine(command: ContractCommand): string {
  const optional = command.options.some((option) => !option.mandatory);
  return [
    'rdc',
    ...command.path,
    ...command.positionals.map((slot) => positionalUsage(slot)),
    ...command.options.filter((option) => option.mandatory).map(mandatoryUsage),
    ...(optional ? ['[options]'] : []),
  ].join(' ');
}
