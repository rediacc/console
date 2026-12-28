/**
 * The config as the earlier steps of a list would leave it, so that a later step can name what they make. It is a copy for
 * the check alone: nothing runs on it and nothing of it is saved. What a step really made is read from the config itself
 * when the next one's turn comes (serve/ai-chat-resume.ts), and a step that failed stops the ones after it.
 */
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { parseRef } from '@rediacc/shared/ref';
import { grandTagsOf, resolveRepoKey } from '../config/config-resources-resolve.js';
import { flattenRepositories } from '../config/flat-repositories.js';

type Families = NonNullable<NonNullable<RdcConfig['resources']>['repositories']>;
type Family = Families[string];

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

/** A GUID that no app has: of what a list would make nobody knows the real one yet. */
const plannedGuid = (step: number): string =>
  `ffffffff-ffff-4fff-8fff-${String(step).padStart(12, '0')}`;

/** An app of the config by a ref of any spelling: its key (`family:tag`), and its record. */
export function appOf(config: RdcConfig, ref: unknown) {
  const families = config.resources?.repositories;
  const flat = flattenRepositories(families, undefined);
  const given = text(ref);
  if (given === undefined) return undefined;
  try {
    const { name, tag } = parseRef(given);
    const key = resolveRepoKey(flat, tag ? `${name}:${tag}` : name, grandTagsOf(families));
    const record = key === undefined ? undefined : flat[key];
    return key !== undefined && record ? { key, record } : undefined;
  } catch {
    return undefined;
  }
}

/** The name a `repo fork` makes: on another machine a fork has a family of its own (commands/repo-fork-elsewhere.ts). */
export function forkNameOf(
  command: AiApprovalCommand
): { family: string; tag: string } | undefined {
  const source = text(command.positionals.ref) ?? text(command.params.ref);
  const tag = text(command.params.tag);
  const to = text(command.params.to);
  if (source === undefined || tag === undefined) return undefined;
  try {
    const { name } = parseRef(source);
    return { family: to === undefined ? name : `${name}-${to}`, tag };
  } catch {
    return undefined;
  }
}

function withFamily(config: RdcConfig, name: string, family: Family): RdcConfig {
  const { resources } = config;
  return {
    ...config,
    resources: { ...resources, repositories: { ...resources?.repositories, [name]: family } },
  } as RdcConfig;
}

function withFork(config: RdcConfig, command: AiApprovalCommand, step: number): RdcConfig {
  const made = forkNameOf(command);
  const parent = appOf(config, command.positionals.ref ?? command.params.ref);
  if (!made || !parent) return config;
  const { repositoryGuid, grandGuid } = parent.record;
  const own = config.resources?.repositories?.[made.family];
  const to = text(command.params.to);
  const placement = to === undefined ? own?.placement : { machine: to };
  const record = {
    repositoryGuid: plannedGuid(step),
    grandGuid: grandGuid ?? repositoryGuid,
    parentGuid: repositoryGuid,
  };
  return withFamily(config, made.family, {
    grand: made.tag,
    ...own,
    ...(placement ? { placement } : {}),
    tags: { ...own?.tags, [made.tag]: record },
  } as Family);
}

function withApp(config: RdcConfig, command: AiApprovalCommand, step: number): RdcConfig {
  const name = text(command.positionals.name);
  const machine = text(command.params.machine);
  if (name === undefined || name.includes(':')) return config;
  return withFamily(config, name, {
    grand: 'latest',
    ...(machine ? { placement: { machine } } : {}),
    tags: { latest: { repositoryGuid: plannedGuid(step) } },
  } as Family);
}

function withMachine(config: RdcConfig, command: AiApprovalCommand): RdcConfig {
  const name = text(command.positionals.name);
  if (name === undefined) return config;
  const machine = { ip: text(command.params.ip) ?? '', user: 'root', port: 22 };
  return {
    ...config,
    resources: {
      ...config.resources,
      machines: { ...config.resources?.machines, [name]: machine },
    },
  } as RdcConfig;
}

/** The config after step `step` (counted from 0) had run; the same one for a command that makes no name. */
export function configAfter(
  config: RdcConfig,
  command: AiApprovalCommand,
  step: number
): RdcConfig {
  switch (command.pathKey) {
    case 'repo fork':
      return withFork(config, command, step);
    case 'repo create':
      return withApp(config, command, step);
    case 'machine add':
    case 'machine provision':
      return withMachine(config, command);
    default:
      return config;
  }
}
