/**
 * The one repo resolver every enforcement path uses to build `decide`'s target
 * (packages/shared/src/policy/decide.ts).
 *
 * A repo ref resolves through `configService.getRepository` with the same `name[:tag]` key the
 * action bodies pass. A repo is a fork exactly when its config record has a `grandGuid` naming
 * another repository. A ref that does not parse, or that the config does not name, comes back as
 * `unresolved` rather than absent, and `decide` treats it as grand (fail closed).
 *
 * The ops-VM test is the placement's (`isOpsVmPlacement`) for a repo the config names, and
 * otherwise the machine's (`isOpsVmMachine`): the ref's `@place`, else the machine the caller
 * passes, else the machine the named datastore is attached to (a repo created on a datastore).
 *
 * The lookups read the active config; the executor runs this inside its request context so they
 * read the request's config instead.
 */

import {
  DESTINATION_OPTIONS,
  type DecisionTarget,
  type RepoState,
  repoStateOfRecord,
} from '@rediacc/shared/policy';
import { isBenchServer } from '@rediacc/shared/regions';
import type { RepositoryConfig } from '../../types/index.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { isOpsVmMachine, isOpsVmPlacement } from '../../utils/ops-vm.js';
import { expectedAccountServerOrigin } from '../account/account-origin.js';
import { type ParsedRef, parseRef } from '../addressing/ref-parser.js';
import { configService } from '../config/config-resources.js';
import { machineOf } from '../repo/machine-of.js';
import { reachesOnlyOpsVms } from './cluster-reach.js';

export interface TargetRef {
  /** The repo ref as typed (`name`, `name:tag`, `name@machine`); absent when the command names none. */
  ref?: string;
  /** The machine the command targets, when it names one apart from the ref. */
  machine?: string;
  /** The other machine that the command sends the repo to, as {@link destinationOf} reads it. */
  destination?: string | null;
  /** The cluster or datastore name a cluster opt-in must cover. */
  subject?: string;
  /** A cluster or datastore command with its arguments, whose machines are looked up (cluster-reach.ts). */
  clusterOp?: {
    pathKey: string;
    params: Readonly<Record<string, unknown>>;
    positionals: Readonly<Record<string, unknown>>;
  };
  /**
   * The datastore a new repo is placed on (`repo create --datastore`), read only for the ops-VM
   * test of a repo the config does not name yet and only when no machine is named.
   */
  datastore?: string;
  /** The command acts on the account server (account-effect.ts): a placement on an ops VM lifts no rule, save on bench. */
  onAccount?: boolean;
  /**
   * A repo the caller identified without the config: an orphan image addressed by GUID, whose fork
   * state the machine's own marker reports. It takes the place of `ref`, and the ops-VM test is the
   * machine's.
   */
  identified?: { name: string; state: RepoState };
}

/** The name under which Commander has the value of a long option. */
const camelCase = (option: string): string =>
  option.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

/**
 * The machine that a call sends its repo to, for a command that can (`repo fork --to`): its name, or null for a call that stays
 * where the repo is. Nothing for a value that is no name, which `decide` then counts as not said. `options`: the values by the
 * long names of the options.
 */
export function destinationOf(
  pathKey: string,
  options: Readonly<Record<string, unknown>>
): Pick<TargetRef, 'destination'> {
  const names = DESTINATION_OPTIONS.get(pathKey);
  if (names === undefined) return {};
  const values = names
    .flatMap((name) => [options[name], options[camelCase(name)]])
    .filter((value) => value !== undefined && value !== null);
  const [value = null, ...others] = new Set(values);
  // Two options that name two machines say nothing certain.
  if (others.length > 0) return {};
  return value === null || (typeof value === 'string' && value !== '')
    ? { destination: value }
    : {};
}

/** Parse a ref, or null when it breaks the ref grammar (any other failure propagates). */
function tryParseRef(ref: string): ParsedRef | null {
  try {
    return parseRef(ref);
  } catch (error) {
    if (error instanceof CliExitError) return null;
    throw error;
  }
}

/** The config key of a parsed ref: its name and tag without the `@place`. */
const repoKey = (parsed: ParsedRef): string =>
  parsed.tag ? `${parsed.name}:${parsed.tag}` : parsed.name;

/** The ops-VM test of a target the config names no repo for: its machine, else its datastore's. */
function unnamedIsOpsVm(machine: string | undefined, datastore: string | undefined) {
  if (machine === undefined && datastore !== undefined) return isOpsVmPlacement({ datastore });
  return isOpsVmMachine(machine);
}

/** Resolve a typed target into the plain data `decide` reads. */
export async function resolveTarget(input: TargetRef): Promise<DecisionTarget> {
  const target = await resolvePlaced(input);
  if (!input.onAccount) return target;
  const origin = expectedAccountServerOrigin();
  // Bench is known by its name. A server on this computer may be a self-hosted one with real backups.
  const isOpsVm = target.isOpsVm && origin !== undefined && isBenchServer(origin);
  return { ...target, isOpsVm, onAccount: true };
}

/** Whether a cluster or datastore command reaches test VMs alone. */
async function reachOf({ clusterOp }: TargetRef): Promise<Pick<DecisionTarget, 'onlyOpsVms'>> {
  if (!clusterOp) return {};
  const { pathKey, params, positionals } = clusterOp;
  return { onlyOpsVms: await reachesOnlyOpsVms(pathKey, params, positionals) };
}

/** Where a command goes that names its repo without a place. */
async function recordedAt({
  placement,
}: RepositoryConfig): Promise<Pick<DecisionTarget, 'recordedMachine'>> {
  const recordedMachine = await machineOf(placement);
  return recordedMachine ? { recordedMachine } : {};
}

async function resolvePlaced(input: TargetRef): Promise<DecisionTarget> {
  const { ref } = input;
  const parsed = ref ? tryParseRef(ref) : null;
  const machine = parsed?.place ?? input.machine;
  const base = {
    ...(machine ? { machine } : {}),
    ...(input.destination === undefined ? {} : { destination: input.destination }),
    ...(input.subject ? { subject: input.subject } : {}),
    ...(await reachOf(input)),
  };
  if (input.identified) {
    return { ...base, repo: input.identified, isOpsVm: await isOpsVmMachine(machine) };
  }
  if (!ref) return { ...base, isOpsVm: await unnamedIsOpsVm(machine, input.datastore) };

  // The policy's `repos` globs and the opt-in lists name a repo without its `@place`.
  const key = parsed ? repoKey(parsed) : ref;
  const repo = parsed ? await configService.getRepository(key) : undefined;
  if (!repo) {
    return {
      ...base,
      repo: { name: key, state: 'unresolved' },
      isOpsVm: await unnamedIsOpsVm(machine, input.datastore),
    };
  }
  return {
    ...base,
    ...(await recordedAt(repo)),
    repo: { name: key, state: repoStateOfRecord(repo) },
    isOpsVm: await isOpsVmPlacement(repo.placement),
  };
}
