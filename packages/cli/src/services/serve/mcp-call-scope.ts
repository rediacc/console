/**
 * The agent grant's scope, enforced where a hosted call resolves (agent/plans/PLAN-rmcp-agent-grants.md Design 2 and 4).
 *
 * The MCP Worker checks the read-only flag and the tool list against the call's raw arguments; it cannot see the
 * machine and repository a call resolves to, so the machine and repo globs travel with the grant to the executor
 * (`agent-session` answers the scope) and are applied here, against the target the executor's own resolver finds.
 * The tool checks are repeated here too: the executor does not rely on the Worker having made them.
 */

import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { repoHomeOf, requiredSectionsOf } from '@rediacc/shared/config-slices';
import type { McpToolEntry } from '@rediacc/shared/mcp/registry';
import { type DecisionTarget, matchesGlob } from '@rediacc/shared/policy';
import { isIdRef, refOfIdIn } from '../addressing/ref-of-id.js';
import type { requestOf } from '../ai/tools.js';
import { configService } from '../config/config-resources.js';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../core/request-context.js';
import type { AgentGrantScopeAnswer } from './agent-grant-session.js';
import { clusterSubjectOf, resolveExecutorTarget } from './policy.js';

/** The registry tool's own scope check (workers/mcp/src/scope.ts `scopeAdmitsTool`). */
export function scopeAdmitsTool(scope: AgentGrantScopeAnswer, tool: McpToolEntry): boolean {
  if (scope.readOnly && !tool.annotations.readOnlyHint) return false;
  return scope.tools === undefined || scope.tools.includes(tool.name);
}

/** The ref or machine a command names, by flag or by positional (the executor route's own rule). */
export function targetFrom(
  option: string | null,
  positional: string | null,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>
): string | undefined {
  const fromFlag = option ? params[option] : undefined;
  if (typeof fromFlag === 'string') return fromFlag;
  const fromPositional = positional ? positionals[positional] : undefined;
  return typeof fromPositional === 'string' ? fromPositional : undefined;
}

/** The machine a repo lives on: its placement's machine, or the machine its datastore is attached to. */
async function machineOfRepo(config: RdcConfig, name: string): Promise<string | undefined> {
  const repo = await runInRequestContext(
    {
      output: createOutputState(),
      stdout: [],
      stderr: [],
      config: createRequestConfigScope(config),
    },
    () => configService.getRepository(name)
  );
  return repoHomeOf(repo?.placement, config.state);
}

/** Why a limit of the grant refuses a call, and which right a person would have to widen. */
export interface LimitRefusal {
  missing: 'machine' | 'repository' | 'write';
  reason: string;
}

const limited = (missing: LimitRefusal['missing'], reason: string): LimitRefusal => ({
  missing,
  reason: `${reason} Nothing was changed.`,
});

function repoRefusal(
  scope: AgentGrantScopeAnswer,
  target: DecisionTarget
): LimitRefusal | undefined {
  if (scope.repos === undefined) return undefined;
  const name = target.repo?.name;
  if (!name) {
    return limited(
      'repository',
      'This connection covers named repositories only, and this call names none of them.'
    );
  }
  if (scope.repos.some((glob) => matchesGlob(glob, name))) return undefined;
  return outside('repository', name);
}

/** Whether a connection sees only a part of the config, so that no answer may tell what else there is. */
export const isLimited = ({ machines, repos }: AgentGrantScopeAnswer): boolean =>
  machines !== undefined || repos !== undefined;

/**
 * The refusal for a name outside a limit. It says the same for one that the config does not hold, and for a
 * repository or datastore whose machine is outside: the difference would tell what the connection may not see.
 */
const outside = (missing: 'machine' | 'repository', name: string): LimitRefusal =>
  limited(missing, `This connection does not cover ${name}, or there is nothing of that name.`);

/** The same refusal with the id that the call has. The name behind it is a part of the config that this connection may not see. */
const saidAs = (said: string, { missing }: LimitRefusal): LimitRefusal => ({
  ...outside('repository', said),
  missing,
});

const covers = (globs: readonly string[], name: string): boolean =>
  globs.some((glob) => matchesGlob(glob, name));

/** Why the machine a repository is on refuses it, or undefined; one that is not in the config is on none. */
async function homeRefusal(
  machines: readonly string[],
  repo: string,
  config: RdcConfig
): Promise<LimitRefusal | undefined> {
  const home = await machineOfRepo(config, repo);
  return home && covers(machines, home) ? undefined : outside('machine', repo);
}

/** Whether a connection may hear the name of a repository: its name and its machine are both inside the limits. */
export async function mayHearOf(
  { repos, machines }: AgentGrantScopeAnswer,
  repo: string,
  config: RdcConfig
): Promise<boolean> {
  if (repos !== undefined && !covers(repos, repo)) return false;
  return machines === undefined || (await homeRefusal(machines, repo, config)) === undefined;
}

async function machineRefusal(
  scope: AgentGrantScopeAnswer,
  target: DecisionTarget,
  config: RdcConfig
): Promise<LimitRefusal | undefined> {
  if (scope.machines === undefined) return undefined;
  const repoName = target.repo?.name;
  if (!target.machine && !repoName) {
    return limited(
      'machine',
      'This connection covers named machines only, and this call names none of them.'
    );
  }
  if (target.machine && !covers(scope.machines, target.machine)) {
    return outside('machine', target.machine);
  }
  return repoName ? await homeRefusal(scope.machines, repoName, config) : undefined;
}

/** What a field names beside the call's own target, for a field whose contract row does not say it. */
const FURTHER_FIELDS: Readonly<Record<string, Readonly<Record<string, FieldKind>>>> = {
  'backup verify': { 'restore-to': 'machine' },
};

/** Commands whose other machine may be left out and is then found in the config, so a limit cannot judge it. */
const IMPLIED_MACHINE: Readonly<Record<string, readonly string[]>> = {
  'repo push': ['to', 'to-machine'],
  'repo pull': ['from', 'from-machine'],
};

type FieldKind = 'machine' | 'repo' | 'datastore' | 'provider';

const KIND_OF: Readonly<Record<string, FieldKind>> = {
  machine: 'machine',
  cluster: 'machine',
  repo: 'repo',
  'repo-ref': 'repo',
  'artifact-ref': 'repo',
  datastore: 'datastore',
  'datastore-ref': 'datastore',
  provider: 'provider',
};

/** The machines, repositories and datastores a call names beside its own target, as [kind, value]. */
function furtherTargets(
  entry: ContractCommand,
  { params, positionals }: ReturnType<typeof requestOf>
): [FieldKind, unknown][] {
  const own = new Set([
    entry.machineOption,
    entry.machinePositional,
    entry.repoOption,
    entry.repoPositional,
  ]);
  const listed = FURTHER_FIELDS[entry.pathKey] ?? {};
  const found: [FieldKind | undefined, unknown][] = [
    ...entry.positionals
      .filter(({ name }) => !own.has(name))
      .map(({ name, kind }): [FieldKind | undefined, unknown] => [
        KIND_OF[kind],
        positionals[name],
      ]),
    ...entry.options
      .filter(({ long }) => !own.has(long))
      .map(({ long, kinds }): [FieldKind | undefined, unknown] => [
        listed[long] ?? (kinds ?? []).map((kind) => KIND_OF[kind]).find(Boolean),
        params[long],
      ]),
  ];
  return found.filter(
    (row): row is [FieldKind, unknown] =>
      row[0] !== undefined && row[1] !== undefined && row[1] !== null && row[1] !== ''
  );
}

/** Another repository of the call: its name, a `@machine` in it and the machine it is on, each against its limit. */
async function otherRepo(
  { machines, repos }: AgentGrantScopeAnswer,
  value: unknown,
  config: RdcConfig
): Promise<LimitRefusal | undefined> {
  const [name = '', place] = refOfIdIn(String(value), config).split('@');
  const [said = ''] = String(value).split('@');
  if (repos && !covers(repos, name)) return outside('repository', said);
  if (machines && place !== undefined && !covers(machines, place)) return outside('machine', place);
  const home = machines && (await homeRefusal(machines, name, config));
  if (home) return saidAs(said, home);
  if (machines) return undefined;
  return (await machineOfRepo(config, name)) ? undefined : outside('repository', said);
}

/** Another machine of the call, or the one a datastore is attached to; a provider makes a machine no glob names yet. */
function otherMachine(
  machines: readonly string[],
  [kind, value]: [FieldKind, unknown],
  config: RdcConfig
): LimitRefusal | undefined {
  const name = String(value);
  if (kind === 'provider') {
    return limited(
      'machine',
      'This connection covers named machines only, and this call makes one.'
    );
  }
  if (kind === 'datastore') {
    const attached = config.state?.datastores?.[name]?.attachedTo;
    return attached && covers(machines, attached) ? undefined : outside('machine', name);
  }
  // A cluster is no machine of the config, so a limit on machines does not admit it by its name.
  const known = Object.hasOwn(config.resources?.machines ?? {}, name);
  return known && covers(machines, name) ? undefined : outside('machine', name);
}

/** Why one further target of a call is outside the connection's limits, or undefined. A value that cannot be judged is outside. */
async function furtherRefusal(
  scope: AgentGrantScopeAnswer,
  further: [FieldKind, unknown],
  config: RdcConfig
): Promise<LimitRefusal | undefined> {
  if (further[0] === 'repo') return await otherRepo(scope, further[1], config);
  return scope.machines ? otherMachine(scope.machines, further, config) : undefined;
}

/** Fields that make a command that reads write something: a test restore makes a copy, a sync changes the config. */
const WRITING_FIELDS: Readonly<Record<string, readonly string[]>> = {
  'backup verify': ['restore-test', 'restore-to'],
  'machine status': ['sync-certs'],
};

/** Why a read-only connection refuses a call of a tool that reads, or undefined: the call sets a field that writes. */
function readOnlyRefusal(
  scope: AgentGrantScopeAnswer,
  entry: ContractCommand,
  { params }: ReturnType<typeof requestOf>
): LimitRefusal | undefined {
  if (!scope.readOnly) return undefined;
  const field = (WRITING_FIELDS[entry.pathKey] ?? []).find(
    (name) => params[name] !== undefined && params[name] !== null && params[name] !== false
  );
  return field
    ? limited(
        'write',
        `This connection is read-only, and ${field} makes rdc ${entry.pathKey} change something.`
      )
    : undefined;
}

/**
 * The commands that find the app of a job on its machine and judge it by the limits themselves (services/jobs/covered-jobs.ts).
 * The call names no app, so a limit on apps leaves the question to them. Stopping a job and removing records are not among them.
 */
export const JUDGES_ITS_JOBS: ReadonlySet<string> = new Set(['job list', 'job logs', 'job status']);

/**
 * Why a limit on apps refuses such a call: its machine is the home of no app that the connection covers. It is said from
 * the config, before anything is contacted, and the same for a machine that is there and for one that is not.
 */
function jobRefusal(
  repos: readonly string[],
  machine: string | undefined,
  { resources, state }: RdcConfig
): LimitRefusal | undefined {
  if (!machine) return limited('machine', 'The call has to name the machine of the job.');
  const isHome = Object.entries(resources?.repositories ?? {}).some(
    ([family, { placement, tags }]) =>
      repoHomeOf(placement, state) === machine &&
      [family, ...Object.keys(tags).map((tag) => `${family}:${tag}`)].some((name) =>
        covers(repos, name)
      )
  );
  return isHome ? undefined : outside('machine', machine);
}

/** The limits against the call's own machine and repository. */
async function ownRefusal(
  scope: AgentGrantScopeAnswer,
  entry: ContractCommand,
  { params, positionals }: ReturnType<typeof requestOf>,
  config: RdcConfig
): Promise<LimitRefusal | undefined> {
  const ref = targetFrom(entry.repoOption, entry.repoPositional, params, positionals);
  const machine = targetFrom(entry.machineOption, entry.machinePositional, params, positionals);
  // A `@machine` in the repository's name hides a machine given beside it, so this one is judged for itself.
  if (scope.machines && machine && !covers(scope.machines, machine)) {
    return outside('machine', machine);
  }
  if (scope.repos && JUDGES_ITS_JOBS.has(entry.pathKey)) {
    return jobRefusal(scope.repos, machine, config);
  }
  const subject = clusterSubjectOf(entry, positionals);
  const target = await resolveExecutorTarget(entry, { ref, machine, subject }, config);
  const refusal = repoRefusal(scope, target) ?? (await machineRefusal(scope, target, config));
  return refusal && ref !== undefined && isIdRef(ref) ? saidAs(ref, refusal) : refusal;
}

/** The refusal of a call that leaves its other machine to the config, where no limit on machines can judge it. */
function impliedRefusal(
  scope: AgentGrantScopeAnswer,
  { pathKey }: ContractCommand,
  { params }: ReturnType<typeof requestOf>
): LimitRefusal | undefined {
  const implied = IMPLIED_MACHINE[pathKey];
  if (!scope.machines || !implied || implied.some((name) => params[name])) return undefined;
  return limited(
    'machine',
    `This connection covers named machines only, so the call has to name the other machine (${implied[0]}).`
  );
}

/**
 * The refusal of a command that judges by what the config does NOT hold (`requiredSectionsOf` in config-slices): a
 * limited connection holds a part of it, so what lies outside the limit would read as unknown.
 */
function wholeConfigRefusal(
  entry: ContractCommand,
  request: ReturnType<typeof requestOf>
): LimitRefusal | undefined {
  if (requiredSectionsOf(entry, request).length === 0) return undefined;
  return limited(
    'machine',
    `rdc ${entry.pathKey} needs the whole config, and this connection covers a part of it. A person can run it in a terminal, or set up a connection with no limit on machines and repos.`
  );
}

/**
 * Why the connection's limits refuse this call, or undefined when they admit it: its read-only flag, and its machine
 * and repo globs against every machine and repository the call names, the destination of a copy as well as its
 * source. A limit that is set and a target the call does not name or resolve is a refusal: a limit that cannot be
 * checked does not admit.
 */
export async function globRefusal(
  scope: AgentGrantScopeAnswer,
  entry: ContractCommand,
  request: ReturnType<typeof requestOf>,
  config: RdcConfig
): Promise<LimitRefusal | undefined> {
  const writes = readOnlyRefusal(scope, entry, request);
  if (writes || !isLimited(scope)) return writes;
  const whole = wholeConfigRefusal(entry, request);
  if (whole) return whole;
  const own =
    (await ownRefusal(scope, entry, request, config)) ?? impliedRefusal(scope, entry, request);
  if (own) return own;
  for (const further of furtherTargets(entry, request)) {
    const refusal = await furtherRefusal(scope, further, config);
    if (refusal) return refusal;
  }
  return undefined;
}
