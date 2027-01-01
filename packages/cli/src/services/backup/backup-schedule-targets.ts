/**
 * Which repositories a scheduled backup unit covers, resolved from the config.
 *
 * renet takes repository GUIDs only (`backup snapshot --repo <guid>`, `--exclude-repo <guid>`), so a
 * strategy's include/exclude NAMES are resolved here, against the config, before anything is
 * rendered. An unknown name is an error, never a pass-through: a name on argv is refused by renet at
 * run time, inside a timer nobody watches.
 *
 * Name grammar, as in the rest of the strategy surface:
 *   - `name`      the original of the family;
 *   - `name:*`    the family with its forks, so a fork made later joins on the next render;
 *   - `name:tag`  exactly that tag.
 *
 * Automatic backups cover originals, and a fork is optional (operator order ASKED:2026-12-25T12:40Z). A strategy
 * without `include` keeps its datastore-wide unit and excludes the GUIDs of the forks the config KNOWS, so a
 * repository the config does not know stays covered. {@link knownForks} is the one place that says what a fork is.
 * `includeForks` on the strategy takes every fork in.
 *
 * Placement decides the datastore. A family placed on `{ machine: m }` lives on m's implicit
 * datastore; one placed on `{ datastore: ref }` lives on that named datastore. A unit is rendered per
 * (strategy, datastore), and only repositories placed on that datastore reach its argv.
 *
 * Everything here is pure over the config, so the unit content stays deterministic (the reconciler
 * diffs by hash).
 */

import { parseCellSizeBytes, parseDurationSeconds, rpoCron } from '@rediacc/shared/backup/duration';
import { DEFAULTS, NETWORK_DEFAULTS } from '@rediacc/shared/config';
import type { RdcConfig, RepoFamily } from '@rediacc/shared/config-schema';
import type { BackupStrategyConfig } from '../../types/index.js';
import { isForkConfig, storedGrandTag } from '../config/grand-tag.js';

/** One datastore of a machine that can carry a backup unit. */
export interface ScheduleDatastore {
  /** Registry key of a named datastore; undefined for the machine's implicit datastore. */
  key: string | undefined;
  /** Mount path renet is pointed at with --datastore. */
  path: string;
}

/**
 * A strategy as the scheduler reads it. `rpo` is the strategy's own declared target; `repoTargets` maps
 * an EXACT repo ref to a target of its own. The strategy's `schedule` applies to every repository
 * that has neither.
 */
export type ScheduledStrategy = BackupStrategyConfig & {
  /** The cron of the main unit when the strategy declares no `rpo`. */
  schedule: string;
};

/**
 * What one unit asks of `renet backup snapshot` beyond its scope: the declared target and the per-run
 * settings. Seconds and bytes throughout; the generator formats them. Absent means the verb's default.
 */
export interface UnitRun {
  /** The protection target, which also decides the timer, the deadline and the start timeout. */
  rpoSeconds?: number;
  cellBytes?: number;
  indexEverySeconds?: number;
  hookTimeoutSeconds?: number;
  hookFailure?: 'continue' | 'abort';
}

/** The repositories one unit covers. */
export interface UnitScope {
  /** `--repo <guid>` values; undefined means every repository on the datastore. */
  include?: string[];
  /** `--exclude-repo <guid>` values; only used when include is undefined. */
  exclude: string[];
}

/** One unit to render: a strategy on a datastore, at a cadence, over a scope. */
export interface ScheduleUnitSpec {
  /** Unit name suffix: `rediacc-backup-<unitName>.service`. */
  unitName: string;
  strategyName: string;
  strategy: BackupStrategyConfig;
  /** 5-field cron this unit's timer runs on. */
  schedule: string;
  datastore: ScheduleDatastore;
  scope: UnitScope;
  /** The ref of a per-repo target unit; absent for the strategy's main unit. */
  repoRef?: string;
  /** The target and run settings of this unit; absent when it asks for nothing beyond its scope. */
  run?: UnitRun;
}

type DatastoreMap = NonNullable<NonNullable<RdcConfig['resources']>['datastores']>;
type AttachMap = NonNullable<NonNullable<RdcConfig['state']>['datastores']>;

const byText = (a: string, b: string): number => a.localeCompare(b);

/** Where a named datastore is mounted on `machineName`, or undefined when it is not there. */
function namedDatastorePath(
  key: string,
  named: DatastoreMap,
  attached: AttachMap,
  machineName: string
): string | undefined {
  const backend = named[key].backend;
  if (backend.kind === 'local') return backend.machine === machineName ? backend.path : undefined;
  if (!(key in attached)) return undefined;
  const st = attached[key];
  return st.attachedTo === machineName ? st.mountPath : undefined;
}

/**
 * Every datastore of `machineName` a unit can run against: the implicit one, each named local
 * datastore anchored on the machine, and each mobile (rbd) datastore currently attached to it with a
 * known mount path. Sorted by key so rendering order is stable.
 */
export function scheduleDatastoresFor(config: RdcConfig, machineName: string): ScheduleDatastore[] {
  const machine = config.resources?.machines?.[machineName];
  if (!machine) throw new Error(`Machine "${machineName}" not found in config`);
  const result: ScheduleDatastore[] = [
    { key: undefined, path: machine.datastore ?? NETWORK_DEFAULTS.DATASTORE_PATH },
  ];
  const named: DatastoreMap = config.resources?.datastores ?? {};
  const attached: AttachMap = config.state?.datastores ?? {};
  for (const key of Object.keys(named).sort(byText)) {
    const path = namedDatastorePath(key, named, attached, machineName);
    if (path) result.push({ key, path });
  }
  return result;
}

function familyDatastoreKey(name: string, family: RepoFamily, machineName: string): string | null {
  const placement = family.placement;
  if (!placement) {
    throw new Error(
      `Repository "${name}" has no placement in the config, so the datastore its backup runs on is unknown. Record it with: rdc config reconcile`
    );
  }
  if ('datastore' in placement) return `ds:${placement.datastore}`;
  return placement.machine === machineName ? 'implicit' : null;
}

function datastoreToken(ds: ScheduleDatastore): string {
  return ds.key === undefined ? 'implicit' : `ds:${ds.key}`;
}

/** A resolved repo: its ref (`name:tag`) and GUID. */
interface ResolvedRepo {
  ref: string;
  guid: string;
}

type Families = Record<string, RepoFamily>;

/** Every repository GUID the config records. */
function recordedGuids(families: Families): Set<string> {
  return new Set(
    Object.values(families).flatMap((family) =>
      Object.values(family.tags).map((record) => record.repositoryGuid)
    )
  );
}

/**
 * Whether one record is provably a fork. An original that dropped out of a schedule would go unnoticed until it is
 * needed, so everything short of proof counts as an original:
 *
 * - the family's bare-name tag, whatever its GUIDs say: an app restored by an older rdc is recorded fork-shaped;
 * - `latest`, which `repo fork` refuses as a fork tag, so such a record was restored or created;
 * - a record without another repository as its origin;
 * - a family whose bare name points at no tag;
 * - a record whose origin is neither in the config nor the origin its family's bare-name record shares.
 */
function isKnownFork(
  name: string,
  family: RepoFamily,
  tag: string,
  recorded: ReadonlySet<string>
): boolean {
  const record = family.tags[tag];
  const grandTag = storedGrandTag(name, family);
  if (!isForkConfig(record) || !(grandTag in family.tags)) return false;
  if (tag === grandTag || tag === DEFAULTS.REPOSITORY.TAG) return false;
  const grand = family.tags[grandTag];
  return (
    [record.grandGuid, record.parentGuid].some((g) => g !== undefined && recorded.has(g)) ||
    record.grandGuid === (grand.grandGuid ?? grand.repositoryGuid)
  );
}

/** The tags of a family that count as originals, sorted. */
function originalTags(name: string, families: Families): string[] {
  const recorded = recordedGuids(families);
  return Object.keys(families[name].tags)
    .filter((tag) => !isKnownFork(name, families[name], tag, recorded))
    .sort(byText);
}

/** GUIDs of every known fork of the config, wherever it is. One that some record holds as an original is never among them. */
export function knownForks(config: Pick<RdcConfig, 'resources'>): Set<string> {
  const families = config.resources?.repositories ?? {};
  const recorded = recordedGuids(families);
  const forks = new Set<string>();
  const originals = new Set<string>();
  for (const [name, family] of Object.entries(families)) {
    for (const [tag, { repositoryGuid }] of Object.entries(family.tags)) {
      (isKnownFork(name, family, tag, recorded) ? forks : originals).add(repositoryGuid);
    }
  }
  return new Set([...forks].filter((guid) => !originals.has(guid)));
}

/** The known forks on each datastore of a machine. A family with no placement is on none: which unit would exclude it is unknown. */
export function knownForksByDatastore(
  config: RdcConfig,
  machineName: string
): { path: string; guids: string[] }[] {
  const forks = knownForks(config);
  const families = config.resources?.repositories ?? {};
  return scheduleDatastoresFor(config, machineName).map((ds) => ({
    path: ds.path,
    guids: guidsOnDatastore(families, machineName, ds).filter((guid) => forks.has(guid)),
  }));
}

/** Everything on each datastore of a machine that is not a known fork. */
export function originalsByDatastore(
  config: RdcConfig,
  machineName: string
): { path: string; guids: string[] }[] {
  const forks = knownForks(config);
  const families = config.resources?.repositories ?? {};
  return scheduleDatastoresFor(config, machineName).map((ds) => ({
    path: ds.path,
    guids: guidsOnDatastore(families, machineName, ds).filter((guid) => !forks.has(guid)),
  }));
}

/**
 * The forks of `guids` whose original this config does not have on the machine. Another config can have such a repository
 * as an original, and only a config that has both can tell. An app restored by an older rdc is fork-shaped, so a record
 * of the same origin that counts as an original here is one too.
 */
export function forksWithoutOriginal(
  guids: ReadonlySet<string>,
  config: RdcConfig,
  machineName: string
): Set<string> {
  const here = new Set(originalsByDatastore(config, machineName).flatMap((ds) => ds.guids));
  const records = Object.values(config.resources?.repositories ?? {}).flatMap((family) =>
    Object.values(family.tags)
  );
  const origins = new Set(
    records
      .filter(({ repositoryGuid }) => here.has(repositoryGuid))
      .flatMap(({ repositoryGuid, grandGuid }) => [repositoryGuid, grandGuid ?? repositoryGuid])
  );
  const hasOriginal = new Set(
    records
      .filter(({ grandGuid, parentGuid }) =>
        [grandGuid, parentGuid].some((guid) => guid !== undefined && origins.has(guid))
      )
      .map(({ repositoryGuid }) => repositoryGuid)
  );
  return new Set([...guids].filter((guid) => !hasOriginal.has(guid)));
}

/**
 * What a bare name takes: `originals` for a list that covers repositories, `exact` for one that singles a repository
 * out (an exclusion, a per-repo target), `family` when the strategy takes forks in.
 */
type BareName = 'originals' | 'exact' | 'family';

/** The tags one ref names. A bare name whose pointer names no tag takes every original of the family. */
function tagsOf(
  name: string,
  tag: string | undefined,
  families: Families,
  bare: BareName
): string[] {
  const family = families[name];
  if (tag !== undefined && tag !== '*') return [tag];
  if (tag === '*' || bare === 'family') return Object.keys(family.tags).sort(byText);
  const grandTag = storedGrandTag(name, family);
  return bare === 'exact' && grandTag in family.tags ? [grandTag] : originalTags(name, families);
}

/**
 * Resolve one strategy ref to the repos it names on the given datastore. Throws on an unknown family
 * or tag; returns [] when the family lives elsewhere (another machine or datastore).
 */
function resolveRef(
  ref: string,
  families: Families,
  machineName: string,
  ds: ScheduleDatastore,
  bare: BareName
): ResolvedRepo[] {
  const colon = ref.indexOf(':');
  const name = colon === -1 ? ref : ref.slice(0, colon);
  const tag = colon === -1 ? undefined : ref.slice(colon + 1);
  if (!(name in families)) {
    throw new Error(
      `Backup strategy names repository "${ref}", which is not in the config. Refusing to render a unit: renet takes GUIDs only, and a name it cannot resolve would fail the backup at run time.`
    );
  }
  const family = families[name];
  if (tag !== undefined && tag !== '*' && !(tag in family.tags)) {
    throw new Error(
      `Backup strategy names "${ref}", but repository "${name}" has no tag "${tag}".`
    );
  }
  if (familyDatastoreKey(name, family, machineName) !== datastoreToken(ds)) return [];
  return tagsOf(name, tag, families, bare).map((t) => ({
    ref: `${name}:${t}`,
    guid: family.tags[t].repositoryGuid,
  }));
}

function resolveRefs(
  refs: string[] | undefined,
  families: Record<string, RepoFamily>,
  machineName: string,
  ds: ScheduleDatastore,
  bare: BareName
): ResolvedRepo[] {
  const seen = new Set<string>();
  const out: ResolvedRepo[] = [];
  for (const ref of refs ?? []) {
    for (const repo of resolveRef(ref, families, machineName, ds, bare)) {
      if (seen.has(repo.guid)) continue;
      seen.add(repo.guid);
      out.push(repo);
    }
  }
  return out;
}

/** systemd unit names allow [A-Za-z0-9:_.\\-]; '.' separates the parts, ':' becomes '.'. */
function unitPart(value: string): string {
  return value.replaceAll(':', '.');
}

interface RepoOverride {
  repo: ResolvedRepo;
  target: RepoTarget;
}

type RepoTarget = NonNullable<ScheduledStrategy['repoTargets']>[string];

/** Exact refs sort before family refs, so a repo named both ways takes its own entry. */
function targetRefOrder(a: string, b: string): number {
  const rank = (ref: string): number => (ref.endsWith(':*') ? 1 : 0);
  return rank(a) - rank(b) || byText(a, b);
}

/**
 * The per-repo targets that apply on this datastore: a repo the strategy excludes, or does not
 * include, gets no unit of its own; the first entry naming a repo wins, exact before family. A target
 * that names a fork opts that fork in.
 */
function resolveOverrides(
  strategy: ScheduledStrategy,
  families: Record<string, RepoFamily>,
  machineName: string,
  ds: ScheduleDatastore,
  included: ResolvedRepo[] | undefined,
  excludedGuids: Set<string>
): RepoOverride[] {
  const targets = strategy.repoTargets ?? {};
  const inScope = (guid: string): boolean =>
    !excludedGuids.has(guid) && (!included || included.some((r) => r.guid === guid));
  const overrides: RepoOverride[] = [];
  for (const ref of Object.keys(targets).sort(targetRefOrder)) {
    for (const repo of resolveRef(ref, families, machineName, ds, 'exact')) {
      if (!inScope(repo.guid) || overrides.some((o) => o.repo.guid === repo.guid)) continue;
      overrides.push({ repo, target: targets[ref] });
    }
  }
  return overrides;
}

type RunFields = Pick<ScheduledStrategy, 'rpo' | 'indexEvery' | 'hookTimeout' | 'hookFailure'> & {
  cellSize?: string;
};

/** The run settings of a unit from the strategy's fields, with a repo target's own fields taking precedence. Undefined when nothing is set. */
function runOf(strategy: RunFields, target?: RunFields): UnitRun | undefined {
  const pick = <K extends keyof RunFields>(key: K): RunFields[K] => target?.[key] ?? strategy[key];
  const seconds = (value: string | undefined): number | undefined =>
    value === undefined ? undefined : parseDurationSeconds(value);
  const cell = pick('cellSize');
  const run: UnitRun = {
    rpoSeconds: seconds(pick('rpo')),
    cellBytes: cell === undefined ? undefined : parseCellSizeBytes(cell),
    indexEverySeconds: seconds(pick('indexEvery')),
    hookTimeoutSeconds: seconds(pick('hookTimeout')),
    hookFailure: pick('hookFailure'),
  };
  return Object.values(run).some((v) => v !== undefined) ? run : undefined;
}

/** The cron a unit's timer runs on: the target's ticks when it has one, else the strategy's own. */
function scheduleOf(run: UnitRun | undefined, cron: string): string {
  return run?.rpoSeconds === undefined ? cron : rpoCron(run.rpoSeconds);
}

/** The main unit's scope, or null when an include list leaves nothing to back up here. */
function mainScope(
  included: ResolvedRepo[] | undefined,
  excludedGuids: Set<string>,
  overrideGuids: Set<string>,
  forkGuids: string[]
): UnitScope | null {
  if (!included) {
    return {
      exclude: [...new Set([...excludedGuids, ...overrideGuids, ...forkGuids])].sort(byText),
    };
  }
  const guids = included
    .map((r) => r.guid)
    .filter((g) => !excludedGuids.has(g) && !overrideGuids.has(g));
  return guids.length > 0 ? { include: guids, exclude: [] } : null;
}

/**
 * The units one strategy needs on one datastore: the main unit (unless its scope resolved to
 * nothing) and one unit per repository with a per-repo target.
 *
 * An include list that resolves to no repository on this datastore yields NO main unit. Emitting a
 * unit with no --repo would back up every repository on the datastore, the opposite of what an
 * include list says.
 */
export function strategyUnitSpecs(
  strategyName: string,
  strategy: ScheduledStrategy,
  config: RdcConfig,
  machineName: string,
  ds: ScheduleDatastore
): ScheduleUnitSpec[] {
  const families = config.resources?.repositories ?? {};
  const baseName = ds.key === undefined ? strategyName : `${strategyName}.ds.${unitPart(ds.key)}`;
  const included = strategy.include?.length
    ? resolveRefs(
        strategy.include,
        families,
        machineName,
        ds,
        strategy.includeForks ? 'family' : 'originals'
      )
    : undefined;
  const excludedGuids = new Set(
    resolveRefs(strategy.exclude, families, machineName, ds, 'exact').map((r) => r.guid)
  );
  const overrides = resolveOverrides(strategy, families, machineName, ds, included, excludedGuids);
  const forks = strategy.includeForks ? new Set<string>() : knownForks(config);
  const scope = mainScope(
    included,
    excludedGuids,
    new Set(overrides.map((o) => o.repo.guid)),
    guidsOnDatastore(families, machineName, ds).filter((guid) => forks.has(guid))
  );

  const common = { strategyName, strategy, datastore: ds };
  const specs: ScheduleUnitSpec[] = [];
  if (scope) {
    const run = runOf(strategy);
    specs.push({
      ...common,
      unitName: baseName,
      schedule: scheduleOf(run, strategy.schedule),
      scope,
      ...(run && { run }),
    });
  }
  for (const { repo, target } of overrides) {
    const run = runOf(strategy, target);
    specs.push({
      ...common,
      unitName: `${baseName}.repo.${unitPart(repo.ref)}`,
      // A per-repo entry always carries its own rpo (the schema requires it), so this is the target's cron.
      schedule: scheduleOf(run, strategy.schedule),
      scope: { include: [repo.guid], exclude: [] },
      repoRef: repo.ref,
      ...(run && { run }),
    });
  }
  return specs;
}

/**
 * Every unit the bound strategies need on a machine, across all of its datastores. A strategy whose
 * include list names only repositories on other datastores contributes nothing there.
 */
export function machineUnitSpecs(
  strategies: { name: string; config: ScheduledStrategy }[],
  config: RdcConfig,
  machineName: string
): ScheduleUnitSpec[] {
  const specs: ScheduleUnitSpec[] = [];
  for (const ds of scheduleDatastoresFor(config, machineName)) {
    for (const { name, config: strategy } of strategies) {
      specs.push(...strategyUnitSpecs(name, strategy, config, machineName, ds));
    }
  }
  return specs;
}

/** GUIDs of every placed repository on one datastore of the machine. */
function guidsOnDatastore(
  families: Record<string, RepoFamily>,
  machineName: string,
  ds: ScheduleDatastore
): string[] {
  const token = datastoreToken(ds);
  return Object.entries(families)
    .filter(
      ([name, family]) =>
        family.placement && familyDatastoreKey(name, family, machineName) === token
    )
    .flatMap(([, family]) => Object.values(family.tags).map((t) => t.repositoryGuid));
}

/**
 * GUIDs of every repository a unit set covers on a machine, mapped to the crons of the units
 * covering it. A unit with no include list covers every repository placed on its datastore, minus
 * its exclude list.
 */
export function coverageByGuid(
  specs: ScheduleUnitSpec[],
  config: RdcConfig,
  machineName: string
): Map<string, string[]> {
  const result = new Map<string, string[]>();
  for (const spec of specs) {
    for (const guid of specRepoGuids(spec, config, machineName)) {
      result.set(guid, [...(result.get(guid) ?? []), spec.schedule]);
    }
  }
  return result;
}

/** GUIDs of every repository a unit set covers with a declared target, mapped to its length in seconds. A repo has at most one unit, so at most one target. */
export function targetsByGuid(
  specs: ScheduleUnitSpec[],
  config: RdcConfig,
  machineName: string
): Map<string, number> {
  const result = new Map<string, number>();
  for (const spec of specs) {
    const seconds = spec.run?.rpoSeconds;
    if (seconds === undefined) continue;
    for (const guid of specRepoGuids(spec, config, machineName)) result.set(guid, seconds);
  }
  return result;
}

/** GUIDs of every repository one unit covers: its include list, or every placed repository on its datastore minus its exclude list. */
export function specRepoGuids(
  spec: ScheduleUnitSpec,
  config: RdcConfig,
  machineName: string
): string[] {
  if (spec.scope.include) return spec.scope.include;
  const excluded = new Set(spec.scope.exclude);
  return guidsOnDatastore(config.resources?.repositories ?? {}, machineName, spec.datastore).filter(
    (g) => !excluded.has(g)
  );
}

/** Every repository of the config as a person names it: `name` for the bare-name tag, else `name:tag`. */
export function repoRefs(config: RdcConfig): { ref: string; guid: string }[] {
  return Object.entries(config.resources?.repositories ?? {}).flatMap(([name, family]) =>
    Object.entries(family.tags).map(([tag, { repositoryGuid: guid }]) => ({
      ref: tag === storedGrandTag(name, family) ? name : `${name}:${tag}`,
      guid,
    }))
  );
}

/** What a unit set does with the repositories the config places on a machine, as refs (`name` for the bare-name tag, else `name:tag`). */
export interface ScheduleForkSplit {
  /** Originals some unit covers. */
  originals: string[];
  /** Known forks no unit covers. */
  forksLeftOut: string[];
}

/** Split a machine's repositories into the originals its units cover and the known forks they leave out. */
export function scheduleForkSplit(
  specs: ScheduleUnitSpec[],
  config: RdcConfig,
  machineName: string
): ScheduleForkSplit {
  const families = config.resources?.repositories ?? {};
  const covered = coverageByGuid(specs, config, machineName);
  const datastores = scheduleDatastoresFor(config, machineName);
  const here = new Set(datastores.flatMap((ds) => guidsOnDatastore(families, machineName, ds)));
  const forks = knownForks(config);
  const placed = repoRefs(config)
    .filter(({ guid }) => here.has(guid))
    .sort((a, b) => byText(a.ref, b.ref));
  const refs = (wanted: (guid: string) => boolean): string[] =>
    placed.filter(({ guid }) => wanted(guid)).map(({ ref }) => ref);
  return {
    originals: refs((guid) => !forks.has(guid) && covered.has(guid)),
    forksLeftOut: refs((guid) => forks.has(guid) && !covered.has(guid)),
  };
}
