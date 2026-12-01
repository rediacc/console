/**
 * Whether the machine and repository an AI tool call names exist in the session config it runs
 * against (tools.ts `prepareCall`). Without this check a ref the config does not name resolves to
 * `unresolved` (policy/target.ts), which `decide()` treats as a grand, so a misspelt name reached
 * an approval card or a suggestion button before the command itself failed. The refusal lists the
 * names the config does hold, names only and never a field of their records, so the model can
 * correct the call.
 *
 * The repository lookup is the CLI's own (`configService.getRepository`: an exact key, or a bare or
 * `:base` name resolving to its family's grand). A ref addressed by GUID (an orphan image), a
 * `backup` command, and `repo pull` may name a repository the config does not hold, so they are not
 * checked; a ref that breaks the grammar is left for the command to refuse with its own message.
 */

import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { parseRef } from '@rediacc/shared/ref';
import { grandTagsOf, resolveRepoKey } from '../config/config-resources-resolve.js';
import { flattenRepositories } from '../config/resource-state.js';

/** Commands whose repository ref may name one the config does not hold. */
const REPO_MAY_BE_ABSENT_DOMAINS: ReadonlySet<string> = new Set(['backup']);
const REPO_MAY_BE_ABSENT_COMMANDS: ReadonlySet<string> = new Set(['repo pull']);

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const byCodeUnit = (a: string, b: string): number => Number(a > b) - Number(a < b);

/** The most names one refusal lists. */
export const LISTED_NAMES_MAX = 40;

function namesList(kind: string, names: readonly string[]): string {
  if (names.length === 0) return `This config has no ${kind}.`;
  const shown = names.slice(0, LISTED_NAMES_MAX).join(', ');
  const more =
    names.length > LISTED_NAMES_MAX ? ` and ${names.length - LISTED_NAMES_MAX} more` : '';
  return `The ${kind} in this config: ${shown}${more}.`;
}

/** The string values a field holds: one, a variadic list, or none. */
function stringsOf(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return values.filter((v): v is string => typeof v === 'string' && v !== '');
}

function fieldValue(
  option: string | null,
  positional: string | null,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>
): string[] {
  return [
    ...(option ? stringsOf(params[option]) : []),
    ...(positional ? stringsOf(positionals[positional]) : []),
  ];
}

function unknownMachine(config: RdcConfig, names: readonly string[]): string | undefined {
  const machines = Object.keys(config.resources?.machines ?? {}).sort(byCodeUnit);
  const unknown = names.find((name) => !machines.includes(name));
  if (unknown === undefined) return undefined;
  return `There is no machine "${unknown}" in this config. ${namesList('machines', machines)}`;
}

/** The config key a parseable, non-GUID ref names, or undefined when it is not to be checked. */
function checkedRepoKey(ref: string): string | undefined {
  if (GUID.test(ref)) return undefined;
  try {
    const parsed = parseRef(ref);
    return parsed.tag ? `${parsed.name}:${parsed.tag}` : parsed.name;
  } catch {
    return undefined;
  }
}

function unknownRepo(config: RdcConfig, refs: readonly string[]): string | undefined {
  const families = config.resources?.repositories;
  const repos = flattenRepositories(families, undefined);
  const grandTags = grandTagsOf(families);
  for (const ref of refs) {
    const key = checkedRepoKey(ref);
    if (key === undefined || resolveRepoKey(repos, key, grandTags) !== undefined) continue;
    const names = Object.keys(repos).sort(byCodeUnit);
    return `There is no repository "${key}" in this config. ${namesList('repositories', names)}`;
  }
  return undefined;
}

/** Why a call names a machine or repository the session config does not hold, or undefined. */
export function unknownRefProblem(
  entry: ContractCommand,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>,
  config: RdcConfig
): string | undefined {
  const machines = fieldValue(entry.machineOption, entry.machinePositional, params, positionals);
  const machine = unknownMachine(config, machines);
  if (machine !== undefined) return machine;
  if (REPO_MAY_BE_ABSENT_DOMAINS.has(entry.domain)) return undefined;
  if (REPO_MAY_BE_ABSENT_COMMANDS.has(entry.pathKey)) return undefined;
  const refs = fieldValue(entry.repoOption, entry.repoPositional, params, positionals);
  return unknownRepo(config, refs);
}
