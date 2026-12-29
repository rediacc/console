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
import {
  machineOfPlacement,
  type RdcConfig,
  type RepositoryConfig,
} from '@rediacc/shared/config-schema';
import { parseRef } from '@rediacc/shared/ref';
import { grandTagsOf, resolveRepoKey } from '../config/config-resources-resolve.js';
import { flattenRepositories } from '../config/flat-repositories.js';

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

/** The names a refusal adds to help, unless the caller may not see all of them (`listed` false). */
const namesHint = (kind: string, names: readonly string[], listed: boolean): string =>
  listed ? ` ${namesList(kind, names)}` : '';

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

/** Where an app is, for a call that gave its name as the machine: the next try needs no look then. */
function homeHint(config: RdcConfig, name: string): string {
  const families = config.resources?.repositories;
  const repos = flattenRepositories(families, undefined);
  const key = checkedRepoKey(name);
  const found = key === undefined ? undefined : resolveRepoKey(repos, key, grandTagsOf(families));
  const placement = found === undefined ? undefined : repos[found]?.placement;
  const { machine } = machineOfPlacement(placement, config.resources?.datastores ?? {});
  return machine ? ` "${name}" is a repository, on the machine ${machine}.` : '';
}

function unknownMachine(
  config: RdcConfig,
  names: readonly string[],
  listed: boolean
): string | undefined {
  const machines = Object.keys(config.resources?.machines ?? {}).sort(byCodeUnit);
  const unknown = names.find((name) => !machines.includes(name));
  if (unknown === undefined) return undefined;
  const hint = `${namesHint('machines', machines, listed)}${listed ? homeHint(config, unknown) : ''}`;
  return `There is no machine "${unknown}" in this config.${hint}`;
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

function unknownRepo(
  config: RdcConfig,
  refs: readonly string[],
  listed: boolean
): string | undefined {
  const families = config.resources?.repositories;
  const repos = flattenRepositories(families, undefined);
  const grandTags = grandTagsOf(families);
  for (const ref of refs) {
    const key = checkedRepoKey(ref);
    if (key === undefined || resolveRepoKey(repos, key, grandTags) !== undefined) continue;
    const names = Object.keys(repos).sort(byCodeUnit);
    return `There is no repository "${key}" in this config.${namesHint('repositories', names, listed)}`;
  }
  return undefined;
}

/**
 * Why a call names a machine or repository the session config does not hold, or undefined. `listed` adds the names it
 * does hold; a caller that may not see all of them is told none.
 */
export function unknownRefProblem(
  entry: ContractCommand,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>,
  config: RdcConfig,
  listed = true
): string | undefined {
  const machines = fieldValue(entry.machineOption, entry.machinePositional, params, positionals);
  const machine = unknownMachine(config, machines, listed);
  if (machine !== undefined) return machine;
  if (REPO_MAY_BE_ABSENT_DOMAINS.has(entry.domain)) return undefined;
  if (REPO_MAY_BE_ABSENT_COMMANDS.has(entry.pathKey)) return undefined;
  const refs = fieldValue(entry.repoOption, entry.repoPositional, params, positionals);
  return unknownRepo(config, refs, listed);
}

/**
 * Whether a command changes state: any severity above `none`, or the MCP `destructive` annotation
 * (the union of the two flags until the reversibility table replaces them, K4). Only these calls are
 * held to {@link unresolvedTargetProblem}; reads keep the checks above.
 */
export function isStateChanging(entry: ContractCommand): boolean {
  return entry.severity !== 'none' || entry.destructive === true;
}

const REF_GRAMMAR = 'repo[:tag][@machine]';

/** Every value a target field holds, kept raw: a non-string or an empty string is a value too. */
function rawValues(value: unknown): unknown[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function rawFieldValues(
  option: string | null,
  positional: string | null,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>
): unknown[] {
  return [
    ...(option ? rawValues(params[option]) : []),
    ...(positional ? rawValues(positionals[positional]) : []),
  ];
}

/** A value as the refusal quotes it: JSON, so whitespace and control characters stay visible. */
const quoted = (value: unknown): string => JSON.stringify(value);

/**
 * Why a machine value is no name at all: a non-string or the empty string, both of which
 * {@link unknownRefProblem} skips. Any other string is matched exactly against the config's machine
 * keys there (no wildcard, case folding or trimming), so a name the config does not hold is that
 * check's refusal, answered inside `decide`.
 */
function machineProblem(config: RdcConfig, value: unknown, listed: boolean): string | undefined {
  if (typeof value === 'string' && value !== '') return undefined;
  const machines = Object.keys(config.resources?.machines ?? {}).sort(byCodeUnit);
  return `The machine ${quoted(value)} is not a machine name, so this call that changes state was not run.${namesHint('machines', machines, listed)}`;
}

/** The config keys of every live repository record whose GUID is exactly `guid`. */
function keysWithGuid(repos: Record<string, { repositoryGuid: string }>, guid: string): string[] {
  return Object.keys(repos).filter((key) => repos[key]?.repositoryGuid === guid);
}

/** Whether a `@place` names exactly one machine or cluster of the config. */
function placeResolves(config: RdcConfig, place: string): boolean {
  const machines = Object.keys(config.resources?.machines ?? {});
  const clusters = Object.keys(config.resources?.clusters ?? {});
  return [...machines, ...clusters].filter((name) => name === place).length === 1;
}

/** What a repository or artifact field admits beyond a ref that parses. */
interface RefRules {
  /** A GUID no live record carries is admitted (a `backup` command, `repo pull`). */
  mayBeAbsent: boolean;
  /** A parsed name must resolve to a config record here (an artifact, which nothing else reads). */
  mustResolve: boolean;
  /** The refusal lists the names the config does hold. */
  listed: boolean;
}

/** Why a GUID ref names no single live record: exact equality with `repositoryGuid`, no case folding. */
function guidProblem(
  repos: Record<string, { repositoryGuid: string }>,
  guid: string,
  rules: RefRules
): string | undefined {
  const matches = keysWithGuid(repos, guid).length;
  if (matches === 1 || (matches === 0 && rules.mayBeAbsent)) return undefined;
  return 'does not name exactly one repository in this config by its GUID';
}

/** Why a ref that is not a GUID breaks the grammar, names an unknown place, or (with `mustResolve`) no record. */
function namedRefProblem(
  config: RdcConfig,
  repos: Record<string, RepositoryConfig>,
  ref: string,
  rules: RefRules
): string | undefined {
  let parsed: ReturnType<typeof parseRef>;
  try {
    parsed = parseRef(ref);
  } catch {
    return `is not a repository reference (${REF_GRAMMAR})`;
  }
  if (parsed.place !== undefined && !placeResolves(config, parsed.place)) {
    return `has the place "${parsed.place}", which does not name exactly one machine or cluster in this config`;
  }
  if (!rules.mustResolve) return undefined;
  const key = parsed.tag ? `${parsed.name}:${parsed.tag}` : parsed.name;
  const families = config.resources?.repositories;
  if (resolveRepoKey(repos, key, grandTagsOf(families)) !== undefined) return undefined;
  return 'does not name exactly one repository in this config';
}

/**
 * Why a repository or artifact value does not parse and resolve: a non-string, a string that breaks
 * the ref grammar, a GUID no single live record carries (unless `mayBeAbsent`), or a `@place` the
 * config does not hold. With `mustResolve`, a parsed name no record resolves to is refused too.
 * There is no prefix match, wildcard or case folding: the grammar admits none, and a GUID matches
 * only when it equals a record's `repositoryGuid` exactly.
 */
function repoRefProblem(
  config: RdcConfig,
  field: string,
  value: unknown,
  rules: RefRules
): string | undefined {
  const repos = flattenRepositories(config.resources?.repositories, undefined);
  let why: string | undefined;
  if (typeof value !== 'string') why = 'is not a repository reference';
  else if (GUID.test(value)) why = guidProblem(repos, value, rules);
  else why = namedRefProblem(config, repos, value, rules);
  if (why === undefined) return undefined;
  const names = Object.keys(repos).sort(byCodeUnit);
  return `The ${field} ${quoted(value)} ${why}, so this call that changes state was not run.${namesHint('repositories', names, rules.listed)}`;
}

/** The first problem `check` finds among `values`, or undefined. */
function firstProblem(
  values: readonly unknown[],
  check: (value: unknown) => string | undefined
): string | undefined {
  for (const value of values) {
    const problem = check(value);
    if (problem !== undefined) return problem;
  }
  return undefined;
}

/**
 * Fail-closed target resolution (H1, GR3 of PLAN-sma-security-first): why a state-changing call's
 * repository, artifact or machine field does not parse and resolve to exactly one config entry, or
 * undefined. Every value of those fields is checked, the empty string and a non-string included,
 * where {@link unknownRefProblem} skips what it cannot parse: a value that breaks the grammar, a GUID
 * no single live record carries, and a `@place` the config does not hold are refused here.
 *
 * A well-formed repository or machine name the config does not hold is left to
 * {@link unknownRefProblem}, which `decide` answers after policy, so the decision code of a policy
 * refusal on an unknown name stays the one every surface gives (the parity table's
 * `null-agent-unresolved-no-optin` row); that refusal also comes before any card. The two together
 * leave no state-changing call whose target resolves to anything but one config entry.
 *
 * A `backup` command and `repo pull` may still name a repository the config does not hold, by a ref
 * that parses or by a GUID. The artifact of `backup restore` is its source repository, which the
 * command itself requires the config to hold and {@link unknownRefProblem} never reads, so it must
 * resolve here.
 */
export function unresolvedTargetProblem(
  entry: ContractCommand,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>,
  config: RdcConfig,
  listed = true
): string | undefined {
  const { machineOption, machinePositional, repoOption, repoPositional } = entry;
  const machines = rawFieldValues(machineOption, machinePositional, params, positionals);
  const mayBeAbsent =
    REPO_MAY_BE_ABSENT_DOMAINS.has(entry.domain) || REPO_MAY_BE_ABSENT_COMMANDS.has(entry.pathKey);
  const refs = rawFieldValues(repoOption, repoPositional, params, positionals);
  const artifacts = entry.positionals
    .filter((p) => p.kind === 'artifact-ref')
    .flatMap((p) => rawValues(positionals[p.name]));
  return (
    firstProblem(machines, (value) => machineProblem(config, value, listed)) ??
    firstProblem(refs, (value) =>
      repoRefProblem(config, 'repository', value, { mayBeAbsent, mustResolve: false, listed })
    ) ??
    firstProblem(artifacts, (value) =>
      repoRefProblem(config, 'artifact', value, { mayBeAbsent: false, mustResolve: true, listed })
    )
  );
}
