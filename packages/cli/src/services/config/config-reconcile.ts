/**
 * `config reconcile` service layer (spec 04 §4).
 *
 * Rebuilds the STATE half of the config from what the fleet actually reports
 * (`renet list all --json` per machine), and, for configs migrated from v2 ,
 * fills MISSING repository placement by matching each repository GUID against
 * the machines' inventories. It NEVER overwrites a declared placement: spec is
 * declaration, state is observation. A GUID seen on a machine that conflicts
 * with a declared placement is reported, not auto-fixed (spec §4.3).
 *
 * The reconcile logic is dependency-injected (fetch status, load config, write
 * state) so it is unit-testable without SSH. The default `reconcile()` wires the
 * real machine-status fetch and the no-version-bump `updateState` writer.
 *
 * The runtime twin of this verb is `verifyRoutingHint` (§1.3 property 3): every
 * derived-machine op that resolves through `state.datastores[*].attachedTo`
 * must verify the hint against reality before acting, failing closed with a
 * message that names both sides and the fix.
 */

import type { Placement, RdcConfig, RdcState, RepoFamily } from '@rediacc/shared/config-schema';
import type { ListResult } from '@rediacc/shared/renet-contract/data/list-types.generated';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import type { DeletedEntry, DeletedListAnswer } from '../repo/deleted-contract.js';
import { listDeleted, sameGuid } from '../repo/deleted-week.js';
import { openMoveError } from '../repo/not-where-expected.js';
import { configService } from './config-resources.js';
import { storedGrandTag } from './grand-tag.js';
import { updateSyncedConfig } from './synced-write.js';

/** One repository as observed on a machine, keyed by its on-disk GUID. */
interface ObservedRepo {
  guid: string;
  machine: string;
  repoName?: string;
  mounted: boolean;
  mountPath?: string;
  /** renet's persisted network ID for this repo (from its state mirror), when recorded. */
  networkId?: number;
}

/** A repo whose network ID reconcile wrote from the machine. */
interface NetworkIdRebuilt {
  /** The composite key, `name:tag`. */
  repository: string;
  networkId: number;
  machine: string;
}

/** A repo whose recorded network ID differed from the machine's; the machine wins (D4(a)). */
interface NetworkIdDiverged extends NetworkIdRebuilt {
  /** The ID the config held before reconcile. */
  previous: number;
}

/**
 * @public BLOCKER: element type of ReconcileReport.conflicts, the P4 `config
 * reconcile` command renders these per-repo conflicts; exported so that command
 * can type its conflict formatter without indexing ReconcileReport internals.
 */
export interface ReconcileConflict {
  kind: 'placement' | 'duplicate' | 'network-id' | 'move';
  repository: string;
  message: string;
}

/** One declared placement that `--accept-observed` would rewrite to match reality. */
interface AcceptedPlacement {
  repository: string;
  from: string;
  to: string;
}

export interface ReconcileReport {
  reconciledAt: string;
  machinesSeen: string[];
  machinesUnreachable: { machine: string; error: string }[];
  placementsFilled: { repository: string; placement: Placement }[];
  /**
   * Declared placements rewritten to match observation under `--accept-observed`
   * (or, under `--dry-run`, the ones that WOULD be). Only the unambiguous
   * machine-arm drift class (spec/04 §4.3); duplicates never appear here.
   */
  placementsAccepted: AcceptedPlacement[];
  conflicts: ReconcileConflict[];
  /** Repos whose missing `state.repos[*][*].networkId` was rebuilt from the machine by GUID. */
  networkIdsRebuilt: NetworkIdRebuilt[];
  /** Repos whose recorded ID differed from the machine's; state now holds the machine's. */
  networkIdsDiverged: NetworkIdDiverged[];
}

export interface ReconcileOptions {
  /**
   * Overwrite a declared placement with the observed one, but ONLY for the
   * unambiguous machine-arm drift class (grand GUID on exactly one machine that
   * differs from the declaration). Duplicates stay conflicts even with the flag
   * (spec/04 §4.3: ambiguity errors, never guesses).
   */
  acceptObserved?: boolean;
}

export interface ReconcileDeps {
  loadConfig: () => Promise<RdcConfig | null>;
  fetchStatus: (machineName: string) => Promise<ListResult>;
  /** What a machine keeps aside, with the notes of the moves that it knows. Asked only when a repository is not where the config has it. */
  fetchDeleted: (machineName: string) => Promise<DeletedListAnswer>;
  /** State-half writer (no version bump, excluded from remote push). */
  writeState: (updater: (config: RdcConfig) => RdcConfig) => Promise<void>;
  /**
   * Spec-half writer (version-bumping, remote-push-dirty). Distinct from
   * `writeState` on purpose: `--accept-observed` rewrites a DECLARATION, which
   * is a version-bumping change, so the two write paths stay two visible calls.
   */
  writeResources: (updater: (config: RdcConfig) => RdcConfig) => Promise<void>;
}

type Classified = {
  fill?: { repository: string; placement: Placement };
  conflict?: ReconcileConflict;
  accept?: AcceptedPlacement;
};

/**
 * Classify a DECLARED machine placement against observation (spec §4.3). Never
 * an auto-edit: drift is a conflict, and the unambiguous single-machine drift
 * additionally carries the `accept` --accept-observed would apply (it always
 * rides alongside the conflict, so a run without the flag still reports it).
 */
function classifyDeclaredMachine(
  name: string,
  declared: string,
  machines: string[],
  grandGuid: string
): Classified {
  if (!machines.includes(declared)) {
    const conflict: ReconcileConflict = {
      kind: 'placement',
      repository: name,
      message: `repository "${name}" is placed on "${declared}" but its image was observed on ${machines.join(', ')}. Use 'rdc repo migrate' to move it, or accept the observed placement: 'rdc config reconcile --accept-observed'.`,
    };
    // Unambiguous drift: exactly one observed machine, different from the declaration. This is the only class --accept-observed rewrites.
    if (machines.length === 1) {
      return { conflict, accept: { repository: name, from: declared, to: machines[0] } };
    }
    return { conflict };
  }
  // R4: the declared machine holds a copy, but the grand GUID also lives on OTHER machines, stray copies (interrupted migrate, `--keep-source`, or a pushed backup left mounted). spec/04 §4.3 lists "same GUID on two machines" as a conflict class; this is its declared-plus-strays case.
  if (machines.length > 1) {
    const strays = machines.filter((m) => m !== declared);
    return {
      conflict: {
        kind: 'duplicate',
        repository: name,
        message: `repository "${name}" (guid ${grandGuid.slice(0, 8)}) is placed on "${declared}" but its image is ALSO on ${strays.join(', ')}. If that is a leftover from an interrupted migrate or 'rdc repo migrate --keep-source', remove it there ('rdc machine prune <machine>'); a pushed backup is fine unbooted but should be a storage artifact, not a mounted repo.`,
      },
    };
  }
  return {};
}

/**
 * Placement fill / conflict / would-accept for one family, from what was
 * observed.
 */
function classifyFamilyPlacement(
  name: string,
  family: RepoFamily,
  observed: Map<string, ObservedRepo[]>,
  isPartial: boolean
): Classified {
  const said = classifyApp(name, family, observed);
  const place = said.accept ?? said.fill;
  if (!place) return said;
  const to = 'to' in place ? place.to : (place.placement as { machine: string }).machine;
  const staying = membersNotOn(to, name, family, observed, isPartial && said.accept !== undefined);
  if (staying.length === 0) return said;
  return {
    conflict: {
      kind: 'placement',
      repository: name,
      message: `repository "${name}" was observed on ${to}, and not all of its family with it: ${staying.join(', ')}. An app and its forks have one place in the config, so none was written. Delete a fork that is not needed where it is ('rdc repo delete <name:tag>@<machine>'), then run 'rdc config reconcile' again.`,
    },
  };
}

/** The other members of a family that are not on `machine`, each with where it is; one that nobody has counts while a machine is silent. */
function membersNotOn(
  machine: string,
  name: string,
  family: RepoFamily,
  observed: Map<string, ObservedRepo[]>,
  isPartial: boolean
): string[] {
  return Object.entries(family.tags).flatMap(([tag, { repositoryGuid }]) => {
    const on = (observed.get(repositoryGuid) ?? []).map((one) => one.machine);
    if (on.includes(machine) || (on.length === 0 && !isPartial)) return [];
    return [`${name}:${tag} (${on.length === 0 ? 'not every machine answered' : on.join(', ')})`];
  });
}

/** The same by the app alone. */
function classifyApp(
  name: string,
  family: RepoFamily,
  observed: Map<string, ObservedRepo[]>
): Classified {
  const grandGuid = family.tags[storedGrandTag(name, family)].repositoryGuid;
  const machines = [...new Set((observed.get(grandGuid) ?? []).map((s) => s.machine))];

  if (family.placement) {
    if ('machine' in family.placement && machines.length > 0) {
      return classifyDeclaredMachine(name, family.placement.machine, machines, grandGuid);
    }
    return {};
  }

  if (machines.length === 1) {
    return { fill: { repository: name, placement: { machine: machines[0] } } };
  }
  if (machines.length > 1) {
    return {
      conflict: {
        kind: 'duplicate',
        repository: name,
        message: `repository "${name}" (guid ${grandGuid.slice(0, 8)}) observed on multiple machines: ${machines.join(', ')}. Resolve before reconcile can fill placement.`,
      },
    };
  }
  return {};
}

/** The families of which a member is not on the machine that the config names, although that machine has answered. */
function familiesAway(
  config: RdcConfig,
  observed: Map<string, ObservedRepo[]>,
  seen: readonly string[]
): { name: string; machine: string; away: string[] }[] {
  return Object.entries(config.resources?.repositories ?? {}).flatMap(([name, family]) => {
    const { placement } = family;
    if (!placement || !('machine' in placement) || !seen.includes(placement.machine)) return [];
    const { machine } = placement;
    const away = Object.values(family.tags)
      .map((record) => record.repositoryGuid)
      .filter((guid) => !observed.get(guid)?.some((one) => one.machine === machine));
    return away.length > 0 ? [{ name, machine, away }] : [];
  });
}

/** The note on `from` that says why a member is away from `machine`: its own, or one of its family that is on the way there. */
function openNoteOf(
  deleted: readonly DeletedEntry[],
  at: { from: string; machine: string; away: readonly string[]; guids: readonly string[] }
): DeletedEntry | undefined {
  const isOneOf = (guids: readonly string[], entry: DeletedEntry) =>
    guids.some((guid) => sameGuid(entry.guid, guid));
  const moved = deleted.filter(
    ({ move }) => move && (move.to === at.machine || at.from === at.machine)
  );
  return (
    moved.find((entry) => isOneOf(at.away, entry)) ??
    moved.find(
      (entry) =>
        isOneOf(at.guids, entry) &&
        entry.move?.to === at.machine &&
        entry.move.family.some(({ place }) => place !== 'there')
    )
  );
}

/**
 * The families whose move is not complete, by the notes on the machines. For them no placement is taken from an observation: the
 * members can lie on two machines, and the command of the move brings all of them to one.
 */
async function findOpenMoves(
  config: RdcConfig,
  { observed, seen }: { observed: Map<string, ObservedRepo[]>; seen: readonly string[] },
  deps: ReconcileDeps
): Promise<Map<string, ReconcileConflict>> {
  const open = new Map<string, ReconcileConflict>();
  const families = familiesAway(config, observed, seen);
  if (families.length === 0) return open;
  const notes = await Promise.all(
    seen.map(async (from) => ({
      from,
      deleted: await deps.fetchDeleted(from).then(
        (list) => list.deleted,
        () => []
      ),
    }))
  );
  for (const { name, machine, away } of families) {
    const tags = Object.entries(config.resources?.repositories?.[name].tags ?? {});
    const guids = tags.map(([, record]) => record.repositoryGuid);
    for (const { from, deleted } of notes) {
      const note = openNoteOf(deleted, { from, machine, away, guids });
      if (!note?.move || open.has(name)) continue;
      // The note of the app also tells of a fork that has not left yet.
      const guid = away.find((one) => sameGuid(one, note.guid)) ?? away[0];
      const tag = tags.find(([, record]) => record.repositoryGuid === guid)?.[0];
      const who = { name: `${name}:${tag}`, guid };
      const { message, next } = openMoveError(who, { from, move: note.move });
      const commands = next?.options?.map(({ description, run }) => `${description}: ${run}`) ?? [];
      open.set(name, {
        kind: 'move',
        repository: name,
        message: [message, ...commands].join(' '),
      });
    }
  }
  return open;
}

/** Collect the repositories each machine reports, keyed by GUID. */
async function collectObserved(
  config: RdcConfig,
  deps: ReconcileDeps
): Promise<{
  observed: Map<string, ObservedRepo[]>;
  seen: string[];
  unreachable: { machine: string; error: string }[];
}> {
  const observed = new Map<string, ObservedRepo[]>();
  const seen: string[] = [];
  const unreachable: { machine: string; error: string }[] = [];

  for (const machine of Object.keys(config.resources?.machines ?? {})) {
    let result: ListResult;
    try {
      result = await deps.fetchStatus(machine);
    } catch (err) {
      unreachable.push({ machine, error: err instanceof Error ? err.message : String(err) });
      continue;
    }
    seen.push(machine);
    for (const repo of result.repositories) {
      const entry: ObservedRepo = {
        guid: repo.name,
        machine,
        repoName: repo.repo_name,
        mounted: repo.mounted,
        mountPath: repo.mount_path,
        ...(typeof repo.network_id === 'number' &&
          repo.network_id > 0 && { networkId: repo.network_id }),
      };
      const list = observed.get(repo.name) ?? [];
      list.push(entry);
      observed.set(repo.name, list);
    }
  }
  return { observed, seen, unreachable };
}

/** The one network ID observation gives a GUID, preferring the declared machine's copy. */
function observedNetworkId(
  sightings: ObservedRepo[],
  declaredMachine: string | undefined
): { networkId: number; machine: string } | 'ambiguous' | undefined {
  const withId = sightings.filter((s) => s.networkId !== undefined);
  const declared = withId.find((s) => s.machine === declaredMachine);
  if (declared) return { networkId: declared.networkId as number, machine: declared.machine };
  const ids = new Set(withId.map((s) => s.networkId));
  if (ids.size > 1) return 'ambiguous';
  const only = withId[0];
  return only ? { networkId: only.networkId as number, machine: only.machine } : undefined;
}

interface NetworkIdPlan {
  rebuilt: NetworkIdRebuilt[];
  diverged: NetworkIdDiverged[];
  conflicts: ReconcileConflict[];
}

/**
 * spec 04 §4.2: rebuild `state.repos[*][*].networkId` by GUID from what renet reports. A missing ID is filled; a differing one is replaced by the machine's (D4(a)); a GUID seen with different IDs on several machines (none of them the declared one) is a conflict, never a guess.
 */
function planNetworkIds(config: RdcConfig, observed: Map<string, ObservedRepo[]>): NetworkIdPlan {
  const plan: NetworkIdPlan = { rebuilt: [], diverged: [], conflicts: [] };
  for (const [name, family] of Object.entries(config.resources?.repositories ?? {})) {
    const declaredMachine =
      family.placement && 'machine' in family.placement ? family.placement.machine : undefined;
    for (const [tag, record] of Object.entries(family.tags)) {
      const repository = `${name}:${tag}`;
      const seen = observedNetworkId(observed.get(record.repositoryGuid) ?? [], declaredMachine);
      if (seen === undefined) continue;
      if (seen === 'ambiguous') {
        plan.conflicts.push({
          kind: 'network-id',
          repository,
          message: `repository "${repository}" (guid ${record.repositoryGuid.slice(0, 8)}) carries different network IDs on several machines; its network ID is left as recorded.`,
        });
        continue;
      }
      const previous = config.state?.repos?.[name]?.[tag]?.networkId;
      if (previous === seen.networkId) continue;
      const entry = { repository, networkId: seen.networkId, machine: seen.machine };
      if (previous === undefined || previous <= 0) plan.rebuilt.push(entry);
      else plan.diverged.push({ ...entry, previous });
    }
  }
  return plan;
}

/** Write the planned network IDs into `state.repos`, keeping every sibling runtime key (D5(a)). */
function applyNetworkIds(state: RdcState, plan: NetworkIdPlan): void {
  const changes = [...plan.rebuilt, ...plan.diverged];
  if (changes.length === 0) return;
  const repos: NonNullable<RdcState['repos']> = { ...(state.repos ?? {}) };
  for (const { repository, networkId } of changes) {
    const idx = repository.indexOf(':');
    const name = repository.slice(0, idx);
    const tag = repository.slice(idx + 1);
    repos[name] = { ...(repos[name] ?? {}), [tag]: { ...(repos[name]?.[tag] ?? {}), networkId } };
  }
  state.repos = repos;
}

/**
 * Reconcile the state half. Returns a report; writes the rebuilt state via the
 * injected `writeState` (which must not bump the version counter).
 */
export async function reconcileState(
  deps: ReconcileDeps,
  options: ReconcileOptions = {}
): Promise<ReconcileReport> {
  const config = await deps.loadConfig();
  if (!config) throw new Error('No active config to reconcile');

  const { observed, seen, unreachable } = await collectObserved(config, deps);
  const reconciledAt = new Date().toISOString();

  const placementsFilled: { repository: string; placement: Placement }[] = [];
  const placementsAccepted: AcceptedPlacement[] = [];
  const conflicts: ReconcileConflict[] = [];
  const pendingPlacement = new Map<string, Placement>();
  // Declared-placement rewrites accepted under --accept-observed (spec-half).
  const pendingAccept = new Map<string, Placement>();
  const openMoves = await findOpenMoves(config, { observed, seen }, deps);
  for (const [name, family] of Object.entries(config.resources?.repositories ?? {})) {
    const openMove = openMoves.get(name);
    if (openMove) {
      conflicts.push(openMove);
      continue;
    }
    const { fill, conflict, accept } = classifyFamilyPlacement(
      name,
      family,
      observed,
      unreachable.length > 0
    );
    if (fill) {
      pendingPlacement.set(fill.repository, fill.placement);
      placementsFilled.push(fill);
    }
    // The unambiguous drift carries both `accept` and `conflict`. With the flag, resolve it (record the acceptance, suppress the conflict); without, report the conflict as usual. Duplicates have no `accept`, so they stay conflicts even under the flag.
    if (accept && options.acceptObserved) {
      pendingAccept.set(accept.repository, { machine: accept.to });
      placementsAccepted.push(accept);
    } else if (conflict) {
      conflicts.push(conflict);
    }
  }

  const networkIds = planNetworkIds(config, observed);
  conflicts.push(...networkIds.conflicts);

  // Rebuild state.machines observations and state.repos network IDs (by GUID, the machine wins).
  await deps.writeState((cfg) => {
    const state: RdcState = { ...(cfg.state ?? {}) };
    const machines: NonNullable<RdcState['machines']> = { ...(state.machines ?? {}) };
    for (const machine of seen) {
      machines[machine] = { ...(machines[machine] ?? {}), lastSeenAt: reconciledAt };
    }
    state.machines = machines;
    state.reconciledAt = reconciledAt;
    applyNetworkIds(state, networkIds);

    const repositories = { ...(cfg.resources?.repositories ?? {}) };
    for (const [name, placement] of pendingPlacement) {
      // Only while it is still there and declares no placement: another command can have written since the fleet was read.
      const family: RepoFamily | undefined = repositories[name];
      if (family && !family.placement) repositories[name] = { ...family, placement };
    }

    return {
      ...cfg,
      resources: { ...(cfg.resources ?? {}), repositories },
      state,
    };
  });

  // Spec-half rewrite (--accept-observed), a SEPARATE, version-bumping write, kept visibly distinct from the state write above (spec/04 §4.3). Under --dry-run the command wires this to a no-op, so placementsAccepted still reports what WOULD change while nothing is written.
  if (pendingAccept.size > 0) {
    await deps.writeResources((cfg) => {
      const repositories = { ...(cfg.resources?.repositories ?? {}) };
      for (const [name, placement] of pendingAccept) {
        // An app that another command has deleted since does not come back as a name without a repository.
        const family: RepoFamily | undefined = repositories[name];
        if (family) repositories[name] = { ...family, placement };
      }
      return { ...cfg, resources: { ...(cfg.resources ?? {}), repositories } };
    });
  }

  return {
    reconciledAt,
    machinesSeen: seen,
    machinesUnreachable: unreachable,
    placementsFilled,
    placementsAccepted,
    conflicts,
    networkIdsRebuilt: networkIds.rebuilt,
    networkIdsDiverged: networkIds.diverged,
  };
}

/**
 * Default wiring: reconcile the active (or named) config against the live fleet.
 * State is written via `updateState`, so reconcile never bumps the version
 * counter or dirties the remote-push document.
 *
 * @public BLOCKER: the `rdc config reconcile` command that calls this default
 * wiring ships in the P4 CLI reshape (config-reconcile.test.ts already asserts
 * the error copy pointing users at it); reconcileState is the DI core, this is
 * the production entry point that command binds to.
 */
export async function reconcile(configName?: string): Promise<ReconcileReport> {
  const { fetchMachineStatus } = await import('../machine/machine-status.js');
  const name = configName ?? configService.getEffectiveConfigName();
  return reconcileState({
    loadConfig: () =>
      configName ? configFileStorage.load(configName) : configService.getCurrent(),
    fetchStatus: (machine) => fetchMachineStatus(machine),
    fetchDeleted: (machine) => listDeleted(machine, { asIs: true, olderHasNone: true }),
    writeState: async (updater) => {
      await configFileStorage.updateState(name, updater);
    },
    // Version-bumping write for the --accept-observed declaration rewrite, pushed for a remote config.
    writeResources: async (updater) => {
      await updateSyncedConfig(name, updater);
    },
  });
}

export interface RoutingVerification {
  ok: boolean;
  error?: string;
}

/**
 * Runtime twin of reconcile (spec §1.3 property 3). A derived-machine op that
 * resolved a datastore through `state.datastores[*].attachedTo` must call this
 * with the machine renet actually reports the datastore mounted on. A mismatch
 * is a hard error naming both sides plus the fix, never a retry elsewhere.
 */
export function verifyRoutingHint(params: {
  datastore: string;
  hintedMachine: string;
  observedMountedOn: string | null;
}): RoutingVerification {
  if (params.observedMountedOn === params.hintedMachine) return { ok: true };
  return {
    ok: false,
    error:
      `state says ${params.datastore} is attached to ${params.hintedMachine}, but ` +
      `${params.hintedMachine} does not have it mounted${
        params.observedMountedOn ? ` (it is on ${params.observedMountedOn})` : ''
      }. Run 'rdc config reconcile' to refresh, or 'rdc datastore attach ${params.datastore} --to <m>'.`,
  };
}
