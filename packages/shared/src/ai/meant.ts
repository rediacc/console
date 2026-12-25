/**
 * What a refused call meant (operator idea of 2026-12-24). A model that hears only "there is no such field" guesses
 * again; one that hears the closest name and the names that exist corrects the call. Every list here is bounded.
 */

import { nearest } from '../command-line/contract-index.js';

/** The most names one refusal lists. */
const NAMES_MAX = 15;

const listed = (names: readonly string[]): string => {
  const more = names.length - NAMES_MAX;
  return `${names.slice(0, NAMES_MAX).join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
};

/** Said after "has no field <name>": the field that was meant, when one is close, and the fields there are. */
export function fieldsInstead(name: string, fields: readonly string[]): string {
  if (fields.length === 0) return '; it takes no fields';
  const plain = (field: string) => field.replaceAll('_', '-').toLowerCase();
  const same = fields.find((field) => plain(field) === plain(name));
  if (same !== undefined) return `; its name is ${same}`;
  const close = nearest(name, fields);
  return `${close === undefined ? '' : `; did you mean ${close}?`} Its fields: ${listed(fields)}`.replace(
    /^ Its/,
    '; its'
  );
}

/** Said after "is not a command": the commands beside it, else the closest one; empty when nothing is near. */
export function commandsInstead(pathKey: string, commands: readonly string[]): string {
  const group = pathKey.split(' ').slice(0, -1).join(' ');
  const beside = group === '' ? [] : commands.filter((path) => path.startsWith(`${group} `));
  // `backup strategy set daily` is a command with a value written into its path.
  const inside = commands
    .filter((path) => pathKey.startsWith(`${path} `))
    .sort((a, b) => b.length - a.length)[0];
  if (inside !== undefined)
    return `; the command is "${inside}", and a value goes in a field of it`;
  if (beside.length > 0) return `; the commands of "${group}": ${listed(beside)}`;
  const close = nearest(pathKey, commands);
  return close === undefined ? '' : `; did you mean "${close}"?`;
}
