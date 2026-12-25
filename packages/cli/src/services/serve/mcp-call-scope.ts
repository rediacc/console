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
import type { McpToolEntry } from '@rediacc/shared/mcp/registry';
import { type DecisionTarget, matchesGlob } from '@rediacc/shared/policy';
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
  const placement = repo?.placement;
  if (!placement) return undefined;
  if ('machine' in placement) return placement.machine;
  return config.state?.datastores?.[placement.datastore]?.attachedTo;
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
  return limited('repository', `This connection does not cover the repository ${name}.`);
}

/** The refusal for a machine outside the limit; one the call did not name itself is not named to it either. */
function uncovered(machine: string, typed: boolean): LimitRefusal {
  return limited(
    'machine',
    typed
      ? `This connection does not cover the machine ${machine}.`
      : 'This connection does not cover the machine that this repository or datastore is on.'
  );
}

const covers = (globs: readonly string[], name: string): boolean =>
  globs.some((glob) => matchesGlob(glob, name));

async function machineRefusal(
  scope: AgentGrantScopeAnswer,
  target: DecisionTarget,
  config: RdcConfig
): Promise<LimitRefusal | undefined> {
  if (scope.machines === undefined) return undefined;
  const repoName = target.repo?.name;
  const home = repoName ? await machineOfRepo(config, repoName) : undefined;
  if (!target.machine && !home) {
    return limited(
      'machine',
      'This connection covers named machines only, and this call names none of them.'
    );
  }
  if (target.machine && !covers(scope.machines, target.machine)) {
    return uncovered(target.machine, true);
  }
  return home && !covers(scope.machines, home) ? uncovered(home, false) : undefined;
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

/** Another repository of the call: its name against the repo globs, and a `@machine` in it against the machine globs. */
function otherRepo(
  { machines, repos }: AgentGrantScopeAnswer,
  value: unknown
): LimitRefusal | undefined {
  const [name = '', place] = String(value).split('@');
  if (repos && !covers(repos, name)) {
    return limited('repository', `This connection does not cover the repository ${name}.`);
  }
  if (!machines || place === undefined || covers(machines, place)) return undefined;
  return uncovered(place, true);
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
    return attached && covers(machines, attached) ? undefined : uncovered(name, false);
  }
  // A cluster is no machine of the config, so a limit on machines does not admit it by its name.
  const known = Object.hasOwn(config.resources?.machines ?? {}, name);
  return known && covers(machines, name) ? undefined : uncovered(name, true);
}

/** Why one further target of a call is outside the connection's limits, or undefined. A value that cannot be judged is outside. */
function furtherRefusal(
  scope: AgentGrantScopeAnswer,
  further: [FieldKind, unknown],
  config: RdcConfig
): LimitRefusal | undefined {
  if (further[0] === 'repo') return otherRepo(scope, further[1]);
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
  if (writes) return writes;
  if (scope.machines === undefined && scope.repos === undefined) return undefined;
  const { params, positionals } = request;
  const target = await resolveExecutorTarget(
    entry,
    {
      ref: targetFrom(entry.repoOption, entry.repoPositional, params, positionals),
      machine: targetFrom(entry.machineOption, entry.machinePositional, params, positionals),
      subject: clusterSubjectOf(entry, positionals),
    },
    config
  );
  const own = repoRefusal(scope, target) ?? (await machineRefusal(scope, target, config));
  if (own) return own;
  const implied = IMPLIED_MACHINE[entry.pathKey];
  if (scope.machines && implied && !implied.some((name) => params[name])) {
    return limited(
      'machine',
      `This connection covers named machines only, so the call has to name the other machine (${implied[0]}).`
    );
  }
  for (const further of furtherTargets(entry, request)) {
    const refusal = furtherRefusal(scope, further, config);
    if (refusal) return refusal;
  }
  return undefined;
}
