/**
 * Network-ID discovery and allocation floor (PLAN-config-networkid-discovery T3).
 *
 * State sync carries every repo's `networkId` to every device (ruling D1(b)), so
 * the local record normally answers. This module covers the record WITHOUT an
 * ID (data pushed before sync carried IDs, or a diverged device): the machine
 * is asked first, an allocation happens only on a definite absence, and an
 * unreachable machine fails closed (D6(a)). Allocations take the TARGET
 * machine's used set as a floor (D3(a)), so a lagging counter never hands out
 * an ID another device already placed there.
 */
import { t } from '../../i18n/index.js';
import { ERROR_CODES } from '../../types/errors.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { ValidationError } from '../../utils/errors.js';
import { namesAtHand } from '../../utils/names-at-hand.js';
import { outputService } from '../core/output.js';
import { getExecutor, requestNetworkIdAuto } from '../executor/executor-factory.js';
import type { ExecuteResult } from '../executor/types.js';
import { probeRepoNetwork } from '../repo/repo-mount-check.js';

/** Where a repo's network ID is asked for: the machine, and the datastore mount it lives on. */
export interface NetworkIdTarget {
  machine: string;
  /** Mount path of a named datastore; undefined = the machine's default datastore. */
  datastore?: string;
  /** Set for a kubernetes-placed repo, which `repository_list` cannot see (#92). */
  kubeCluster?: string;
}

/** A record with no ID whose machine could not be asked (D6(a): fail closed). */
export class NetworkIdUndiscoverableError extends ValidationError {
  constructor(repository: string, machine: string) {
    super(t('errors.repo.networkIdUndiscoverable', { repository, machine }));
  }
}

/** The machine did not say which network IDs it uses, so none is given to something new on it. */
export class NetworkIdsUnknownError extends CliExitError {
  constructor(machine: string) {
    super(ERROR_CODES.NETWORK_ERROR, t('errors.repo.networkIdsUnknown', { machine }), {
      retryable: true,
      next: {
        summary: t('errors.repo.networkIdsUnknownNext'),
        options: [
          {
            description: t('errors.repo.networkIdsUnknownLook', { machine }),
            run: `rdc machine health ${machine}`,
          },
        ],
      },
    });
  }
}

/** The machine answered and holds the repo, but its state mirror records no ID (not a fork): reconcile cannot fill it either. */
export class NetworkIdNotRecordedError extends ValidationError {
  constructor(repository: string, machine: string) {
    super(t('errors.repo.networkIdNotRecorded', { repository, machine }));
  }
}

type NetworkIdDiscovery =
  | { kind: 'found'; networkId: number }
  | { kind: 'absent'; listedIds: number[] }
  /** Present on the machine with no ID recorded: a never-up fork (renet allocates on its first up) or a repo whose mirror lost it. */
  | { kind: 'present-without-id'; isFork: boolean }
  | { kind: 'unknown' };

/**
 * Ask the machine for a repo's network ID through the presence probe's own
 * `repository_list` call. `found` carries renet's persisted ID; `absent` is a
 * definite "this datastore has no such repo"; `unknown` covers an unreachable
 * machine and a failed listing; a present repo whose mirror records no ID is `present-without-id`.
 */
async function discoverNetworkId(input: {
  repoGuid: string;
  machine: string;
  datastore?: string;
}): Promise<NetworkIdDiscovery> {
  const probe = await probeRepoNetwork(input.repoGuid, input.machine, {
    ...(input.datastore !== undefined && { datastore: input.datastore }),
  });
  if (probe === undefined) return { kind: 'unknown' };
  if (!probe.present) return { kind: 'absent', listedIds: probe.listedIds };
  return probe.networkId === undefined
    ? { kind: 'present-without-id', isFork: probe.isFork === true }
    : { kind: 'found', networkId: probe.networkId };
}

/**
 * Every network ID with a footprint on `machine` (repos in every datastore,
 * k3s members, units, loopback aliases), from renet's `network_used`.
 * `undefined` when the machine did not answer.
 */
async function machineUsedNetworkIds(machine: string): Promise<number[] | undefined> {
  let result: ExecuteResult;
  try {
    result = await getExecutor().execute({
      functionName: 'network_used',
      machineName: machine,
      params: {},
      captureOutput: true,
      quietSpinners: true,
      // The allocation reads the answer: a ticket would leave the floor empty.
      probe: true,
    });
  } catch {
    return undefined;
  }
  if (!result.success || !result.stdout) return undefined;
  return parseNetworkUsed(result.stdout);
}

/** Parse `renet network used --json` (one JSON array of claims) into its IDs. */
export function parseNetworkUsed(stdout: string): number[] | undefined {
  const lines = stdout.split('\n').map((l) => l.trim());
  for (let i = lines.length - 1; i >= 0; i--) {
    const ids = claimIds(lines[i]);
    if (ids !== undefined) return ids;
  }
  return undefined;
}

/** The network IDs of one claims line, or `undefined` when the line is not one. */
function claimIds(line: string): number[] | undefined {
  if (!line.startsWith('[')) return undefined;
  let claims: unknown;
  try {
    claims = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (!Array.isArray(claims)) return undefined;
  return claims
    .map((c) => (c as { network_id?: unknown } | null)?.network_id)
    .filter((id): id is number => typeof id === 'number' && Number.isInteger(id) && id > 0);
}

/**
 * The network IDs that the target machine uses. A machine that uses none answers with an empty list. One that does not answer is
 * no empty list: a number that another repository has there would take over what is set for that one, so nothing gets a new number.
 */
export async function targetFloor(target: NetworkIdTarget): Promise<number[]> {
  const used = await machineUsedNetworkIds(target.machine);
  if (used === undefined) throw new NetworkIdsUnknownError(target.machine);
  return used;
}

/** Allocate in the active config with `floor` as the target machine's used set. */
export async function allocateNetworkIdWithFloor(floor: number[]): Promise<number> {
  const { configService } = await import('./config-resources.js');
  return configService.allocateNetworkId({ floor });
}

/** A network ID renet allocates inside the repo's next `job start` (`network_id: "auto"`). */
export const NETWORK_ID_AUTO = 'auto';

/**
 * The resolution order for a record with no ID (plan §2.2, steps 2-4):
 * the machine's persisted ID; else, on a definite absence, {@link NETWORK_ID_AUTO}:
 * renet allocates the ID inside the job, above the machine's used set and the
 * caller's IDs, under its spool lock (agent/plans/PLAN-detached-jobs.md section 14),
 * which replaces the client's `network_used` probe and allocation; else a
 * fail-closed error. A kubernetes-placed repo is invisible to the probe (#92),
 * so it goes to renet's allocation directly.
 */
export async function resolveMissingNetworkId(input: {
  repository: string;
  repoGuid: string;
  target: NetworkIdTarget;
}): Promise<number | typeof NETWORK_ID_AUTO> {
  const { target } = input;
  if (target.kubeCluster !== undefined) return NETWORK_ID_AUTO;

  const found = await discoverNetworkId({
    repoGuid: input.repoGuid,
    machine: target.machine,
    ...(target.datastore !== undefined && { datastore: target.datastore }),
  });
  if (found.kind === 'found') return found.networkId;
  if (found.kind === 'unknown') {
    throw new NetworkIdUndiscoverableError(input.repository, target.machine);
  }
  // A never-up fork carries no ID on the machine by design: renet allocates it in the first job.
  if (found.kind === 'present-without-id' && !found.isFork) {
    throw new NetworkIdNotRecordedError(input.repository, target.machine);
  }
  return NETWORK_ID_AUTO;
}

/**
 * Derive a repo's target from its recorded placement alone (no remote call),
 * for `ensureRepositoryNetworkId` callers that resolved no target themselves.
 */
async function resolveNetworkIdTarget(repoKey: string): Promise<NetworkIdTarget> {
  const { configService } = await import('./config-resources.js');
  const { placementViewFromConfig, resolveMachine } = await import(
    '../addressing/resolve-machine.js'
  );
  const { namedDatastoreMount } = await import('../cluster/cluster-target.js');
  const config = await configService.getCurrent();
  if (!config) throw new Error(t('errors.config.noActiveConfig'));
  const resolved = await resolveMachine(repoKey, placementViewFromConfig(config), {
    readOnly: true,
  });
  return {
    machine: resolved.machine,
    ...(resolved.datastore !== undefined && {
      datastore: namedDatastoreMount(resolved.datastore),
    }),
    ...(resolved.cluster !== undefined && { kubeCluster: resolved.cluster }),
  };
}

/** The holder of a network on which the environment of a hub user runs. */
const HUB_USER = 'hub-user';

/** renet's refusal of a network ID (`private/renet/pkg/repository/netid_guard.go`). */
export interface NetworkIdConflict {
  code: 'network_id_in_use' | 'network_id_mismatch';
  /** What renet says to it, only where rdc shows it: for the environment of a hub user. */
  message?: string;
  networkId: number;
  persistedNetworkId?: number;
  holder?: { kind: string; name: string; datastore: string };
}

/**
 * Find renet's one-line JSON refusal in a failed result's output. renet prints
 * it to stderr; the relay may prefix the line, so the JSON is taken from the
 * first `{` on a line that names a network-ID code.
 */
export function parseNetworkIdConflict(
  result: Pick<ExecuteResult, 'stderr' | 'stdout' | 'error'>
): NetworkIdConflict | undefined {
  const text = [result.stderr, result.stdout, result.error].filter(Boolean).join('\n');
  for (const line of text.split('\n')) {
    const conflict = conflictFromLine(line);
    if (conflict) return conflict;
  }
  return undefined;
}

function conflictFromLine(line: string): NetworkIdConflict | undefined {
  if (!line.includes('"network_id_in_use"') && !line.includes('"network_id_mismatch"')) {
    return undefined;
  }
  const start = line.indexOf('{');
  const end = line.lastIndexOf('}');
  if (start === -1 || end <= start) return undefined;
  try {
    return toConflict(JSON.parse(line.slice(start, end + 1)) as Record<string, unknown>);
  } catch {
    return undefined;
  }
}

/** Who it is stays out. An older renet names the user, beside its message or in it, and then the message is not taken either. */
function ofHubUser(
  message: unknown,
  { name }: Record<string, unknown>
): Pick<NetworkIdConflict, 'holder' | 'message'> {
  const isSaid = typeof message === 'string' && !message.includes(HUB_USER);
  return {
    ...(isSaid && !name && { message }),
    holder: { kind: HUB_USER, name: '', datastore: '' },
  };
}

function toConflict(raw: Record<string, unknown>): NetworkIdConflict | undefined {
  const code = raw.code;
  if (code !== 'network_id_in_use' && code !== 'network_id_mismatch') return undefined;
  if (typeof raw.network_id !== 'number') return undefined;
  const holder = raw.holder as Record<string, unknown> | undefined;
  if (holder?.kind === HUB_USER)
    return { code, networkId: raw.network_id, ...ofHubUser(raw.message, holder) };
  return {
    code,
    networkId: raw.network_id,
    ...(typeof raw.persisted_network_id === 'number' && {
      persistedNetworkId: raw.persisted_network_id,
    }),
    ...(holder &&
      typeof holder === 'object' && {
        holder: {
          kind: String(holder.kind ?? ''),
          name: String(holder.name ?? ''),
          datastore: String(holder.datastore ?? ''),
        },
      }),
  };
}

/**
 * The ID a refused verb moves to: a mismatch adopts the repo's persisted ID
 * (the machine wins, D4(a)); an ID in use allocates past the holder, above the
 * machine's used set. `undefined` when the mismatch names a persisted ID this
 * run already saw refused: the repo can only run on that ID, so no retry can succeed.
 * `undefined` as well when the machine does not say which IDs it uses.
 */
export async function nextNetworkIdAfterConflict(
  conflict: NetworkIdConflict,
  target: NetworkIdTarget,
  allocate: (floor: number[]) => Promise<number> = allocateNetworkIdWithFloor,
  refused: number[] = []
): Promise<number | undefined> {
  if (conflict.code === 'network_id_mismatch' && conflict.persistedNetworkId !== undefined) {
    return refused.includes(conflict.persistedNetworkId) ? undefined : conflict.persistedNetworkId;
  }
  const used = await machineUsedNetworkIds(target.machine);
  // The refusal that is there already is what the caller shows then.
  if (used === undefined) return undefined;
  return allocate([...new Set([...used, ...refused, conflict.networkId])]);
}

/** Who has a network ID, in words. An engine can name a kind that this rdc does not know, and leave the name empty. */
export function holderWords({ holder }: Pick<NetworkIdConflict, 'holder'>): string {
  const { kind = '', name = '' } = holder ?? {};
  switch (kind) {
    case 'job':
      return name ? t('errors.repo.networkIdJob', { name }) : t('errors.repo.networkIdSomeJob');
    case 'grant':
      return name ? t('errors.repo.networkIdGrant', { name }) : t('errors.repo.networkIdSomeGrant');
    case HUB_USER:
      return t('errors.repo.networkIdHubUser');
    default:
      return name ? `${kind} ${name}`.trim() : t('errors.repo.networkIdSomebody');
  }
}

/**
 * The operator-facing text for a refusal on a verb that must not re-allocate
 * (`up`/`mount` of an existing repo): names the holder and points to
 * `rdc config reconcile`. That changes nothing where a hub user has the network: what helps there is said by renet.
 */
export function networkIdConflictMessage(
  conflict: NetworkIdConflict,
  repository: string,
  machine: string
): string {
  if (conflict.holder?.kind === HUB_USER) {
    return conflict.message
      ? namesAtHand(conflict.message)
      : t('errors.repo.networkIdOfHubUser', { repository, machine, networkId: conflict.networkId });
  }
  return t('errors.repo.networkIdInUse', {
    networkId: conflict.networkId,
    repository,
    holder: holderWords(conflict),
    machine,
  });
}

/**
 * A repo's network ID: a synced local ID wins; a record without one asks its machine first, and an
 * unreachable machine fails closed. Lives here rather than on ConfigService so a config-only verb
 * importing the config service never reaches the executor.
 *
 * Returns 0 when no ID exists yet (a definite absence, or a kubernetes-placed repo): the repo's next
 * job on its machine then carries `network_id: "auto"`, renet allocates the ID in `job start`, and
 * the executor seam records it in the config (executor-factory `requestNetworkIdAuto`). 0 is the
 * vault's "no ID" value, so nothing downstream reads it as an ID.
 */
export async function ensureRepositoryNetworkId(
  repoRef: string,
  target?: NetworkIdTarget
): Promise<number> {
  const { configService } = await import('./config-resources.js');
  const key = await configService.getRepositoryKey(repoRef);
  if (!key) throw new Error(`Repository "${repoRef}" not found`);
  const repo = (await configService.getResourceState()).getRepositories()[key];
  if (repo.networkId !== undefined && repo.networkId > 0) return repo.networkId;
  const resolvedTarget = target ?? (await resolveNetworkIdTarget(key));
  const networkId = await resolveMissingNetworkId({
    repository: key,
    repoGuid: repo.repositoryGuid,
    target: resolvedTarget,
  });
  if (networkId === NETWORK_ID_AUTO) {
    requestNetworkIdAuto({
      machine: resolvedTarget.machine,
      aliases: [key, repoRef, repo.repositoryGuid],
      repoGuid: repo.repositoryGuid,
      repoName: key.split(':')[0],
      recordAs: key,
    });
    return 0;
  }
  await recordNetworkId(key, networkId);
  return networkId;
}

/** Write a repo's network ID into the active config's state (also the executor seam's record of an ID renet allocated). */
export async function recordNetworkId(repoKey: string, networkId: number): Promise<void> {
  const { configService } = await import('./config-resources.js');
  const state = await configService.getResourceState();
  const key = (await configService.getRepositoryKey(repoKey)) ?? repoKey;
  const repos = state.getRepositories();
  if (!(key in repos)) return;
  repos[key] = { ...repos[key], networkId };
  await state.setRepositories(repos);
}

/**
 * After renet refused a verb's network ID: move to the next one (past the holder, or the persisted ID on a mismatch), record it, and run `rerun` once with it. `undefined` when the failure is not a network-ID refusal, or is a mismatch whose persisted ID was already refused.
 */
export async function rerunAfterNetworkIdConflict(input: {
  failed: ExecuteResult;
  repoKey: string;
  target: NetworkIdTarget;
  rerun: (networkId: number) => Promise<ExecuteResult>;
  allocate?: (floor: number[]) => Promise<number>;
  /** IDs already refused earlier in this run, kept out of the next allocation. */
  refused?: number[];
}): Promise<ExecuteResult | undefined> {
  const conflict = parseNetworkIdConflict(input.failed);
  if (!conflict) return undefined;
  const next = await nextNetworkIdAfterConflict(
    conflict,
    input.target,
    input.allocate,
    input.refused
  );
  if (next === undefined) return undefined;
  await recordNetworkId(input.repoKey, next);
  return input.rerun(next);
}

/** Attempts that something new gets, the first included, on a shared machine whose IDs keep colliding. */
export const MAX_NETWORK_ID_ATTEMPTS = 6;

/** Something new that is registered already and gets its network ID on a machine: its entry, and where it goes. */
export interface NewOnMachine {
  repoKey: string;
  guid: string;
  target: NetworkIdTarget;
}

/** The app itself has the ID: another one would leave what it has there behind, and the next start would say the same. */
const isHeldByItself = ({ holder }: NetworkIdConflict, guid: string): boolean =>
  holder?.kind === 'repo' && holder.name.toLowerCase() === guid.toLowerCase();

/**
 * Start something new (a fork, a restore), and when the machine refuses its network ID before there is a job, start it again
 * with the next one, up to {@link MAX_NETWORK_ID_ATTEMPTS} attempts. The entry stays registered and gets the new ID. Every
 * refused ID and all that the machine uses stay out of each allocation. A failure with a job, any other one, and the refusal
 * of the last attempt are returned as they are. `run` gets no ID the first time.
 */
export async function startWithFreeNetworkId(
  { repoKey, guid, target }: NewOnMachine,
  run: (networkId?: number) => Promise<ExecuteResult>,
  allocate?: (floor: number[]) => Promise<number>
): Promise<ExecuteResult> {
  const refused: number[] = [];
  let result = await run();
  while (!result.success && !result.jobId && refused.length < MAX_NETWORK_ID_ATTEMPTS - 1) {
    const conflict = parseNetworkIdConflict(result);
    if (conflict?.code !== 'network_id_in_use' || isHeldByItself(conflict, guid)) break;
    refused.push(conflict.networkId);
    const next = await nextNetworkIdAfterConflict(conflict, target, allocate, refused);
    if (next === undefined) break;
    await recordNetworkId(repoKey, next);
    outputService.info(
      t('errors.repo.networkIdNext', {
        repository: repoKey,
        networkId: conflict.networkId,
        holder: holderWords(conflict),
        next,
      })
    );
    result = { ...(await run(next)), networkId: next };
  }
  return result;
}

/** A start that the machine refused for its network ID, said in words: the machine's own line is JSON. */
export function sayNetworkIdTaken(
  result: ExecuteResult,
  { repoKey, target }: NewOnMachine
): ExecuteResult {
  const conflict = result.success || result.jobId ? undefined : parseNetworkIdConflict(result);
  if (!conflict) return result;
  return {
    ...result,
    error: t('errors.repo.networkIdTaken', {
      repository: repoKey,
      networkId: conflict.networkId,
      holder: holderWords(conflict),
      machine: target.machine,
    }),
  };
}
