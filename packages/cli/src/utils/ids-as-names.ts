/** The ids in the arguments of a command as names, wherever the contract says that a value names an app. */

import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { Command } from 'commander';
import { isIdRef, refOfIdIn } from '../services/addressing/ref-of-id.js';
import { configService } from '../services/config/config-resources.js';

const REF_KINDS: ReadonlySet<string> = new Set(['repo-ref', 'artifact-ref', 'target']);

/** Refs that the contract carries as plain words. */
const PLAIN_REFS: Readonly<Record<string, string>> = {
  'backup download': 'refs',
  'repo route reset': 'parent',
  'repo route switch': 'parent',
};

const positionalHasRef = (entry: ContractCommand, { name, kind }: { name: string; kind: string }) =>
  REF_KINDS.has(kind) || PLAIN_REFS[entry.pathKey] === name;

/** The long names of the options whose value is the ref of an app that exists. */
const refOptions = (entry: ContractCommand): Set<string> =>
  new Set(
    entry.options.filter(({ kinds }) => kinds?.includes('repo') === true).map(({ long }) => long)
  );

type Rename = (value: unknown) => unknown;

function renameIn(config: RdcConfig | null | undefined, commandPath: string): Rename {
  const rename: Rename = (value) => {
    if (typeof value === 'string') return refOfIdIn(value, config, commandPath);
    return Array.isArray(value) ? value.map(rename) : value;
  };
  return rename;
}

const hasId = (value: unknown): boolean =>
  Array.isArray(value) ? value.some(hasId) : typeof value === 'string' && isIdRef(value);

/**
 * Rewrites the parsed command before its target is judged. The config is read only when a value is an id. One that cannot be
 * read leaves the id as it is, and the command says what is wrong with the config.
 */
export async function nameIdsOfCommand(
  entry: ContractCommand | undefined,
  action: Command
): Promise<void> {
  if (!entry) return;
  const args = action.processedArgs as unknown[];
  const isRef = (index: number): boolean => {
    const positional = entry.positionals.at(index);
    return positional !== undefined && positionalHasRef(entry, positional);
  };
  const longs = refOptions(entry);
  const options = action.options.filter(
    ({ long }) => long !== undefined && longs.has(long.replace(/^--/, ''))
  );
  const isAnyId =
    args.some((value, index) => isRef(index) && hasId(value)) ||
    options.some((option) => hasId(action.getOptionValue(option.attributeName())));
  if (!isAnyId) return;

  const config = await configService.getCurrent().catch(() => undefined);
  const rename = renameIn(config, entry.pathKey);
  action.processedArgs = args.map((value, index) => (isRef(index) ? rename(value) : value));
  // The last positional takes all further words.
  const last = entry.positionals.length - 1;
  action.args = action.args.map((word, index) =>
    isRef(Math.min(index, last)) ? String(rename(word)) : word
  );
  for (const option of options) {
    const key = option.attributeName();
    const value = action.getOptionValue(key);
    if (hasId(value)) {
      action.setOptionValueWithSource(key, rename(value), action.getOptionValueSource(key));
    }
  }
}

/** The input of a tool call with names for ids. A field has the name of the positional, or of the option with `_` for `-`. */
export function nameIdsOfInput(
  entry: ContractCommand,
  input: Record<string, unknown>,
  config: RdcConfig | undefined
): Record<string, unknown> {
  const fields = new Set([
    ...entry.positionals.filter((one) => positionalHasRef(entry, one)).map(({ name }) => name),
    ...[...refOptions(entry)].map((long) => long.replaceAll('-', '_')),
  ]);
  const rename = renameIn(config, entry.pathKey);
  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key, fields.has(key) ? rename(value) : value])
  );
}
