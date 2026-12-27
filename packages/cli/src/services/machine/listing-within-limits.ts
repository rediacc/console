/**
 * What a machine says of its apps, for a connection with limits.
 *
 * A machine lists all that is on it. A connection hears of an app that it covers as anybody does, and of every other one the id, the
 * state and the size: no name, no container, no address and no text of it. Each field that stays is listed here, of a section as well as
 * of a row, so one that a newer renet adds is left out until somebody has decided about it. A row of an app that is covered stays whole.
 * Without limits a listing stays as it is.
 */

import type {
  AllRepositoriesSection,
  BackupCoverage,
  BackupRepoStatus,
  BackupstateKindRun,
  BlockDevice,
  CertificateInfo,
  CertificatesSection,
  ContainerInfo,
  ContainersResult,
  HealthDriftEntry,
  HealthDriftSummary,
  InterruptedRepository,
  LicenseStatusEntry,
  ListResult,
  NetworkInfo,
  RepositoryInfo,
  RepositoryStorageHealth,
  ServiceInfo,
  ServicesResult,
  StaleProcessesSection,
  StorageHealthResult,
  SystemInfo,
  TransfersSection,
} from '@rediacc/shared/renet-contract/data/list-types.generated';
import { coverage, isNameCovered } from '../core/outside-names.js';
import { areNamesHidden } from '../core/request-context.js';
import { jobsWithinLimits } from '../jobs/covered-jobs.js';

type IsCovered = (id: string) => boolean;

/** In the place of a reason that a sentence needs. */
const NOT_SAID = 'the reason is not given to this connection';

function only<T extends object, K extends keyof T>(row: T, fields: readonly K[]): Pick<T, K> {
  return Object.fromEntries(
    fields.filter((field) => field in row).map((field) => [field, row[field]])
  ) as Pick<T, K>;
}

/** renet writes a list that has nothing as null. */
const each = <T>(rows: readonly T[] | null | undefined, change: (row: T, at: number) => T): T[] =>
  (rows ?? []).map(change);

const REPOSITORY = [
  ...(['name', 'accessible', 'autostart', 'container_count', 'containers_running'] as const),
  ...(['created_at', 'disk_space', 'docker_running', 'external_volumes', 'grand_guid'] as const),
  ...(['has_rediaccfile', 'has_services', 'image_path', 'internal_volumes', 'is_fork'] as const),
  ...(['last_start', 'lineage', 'modified', 'modified_human', 'mount_path', 'mounted'] as const),
  ...(['network_id', 'parked', 'resources', 'service_count', 'size', 'size_human'] as const),
  ...(['start_failures', 'systemd_installed', 'total_volumes', 'volume_status'] as const),
] as const;

const repository = (row: RepositoryInfo): RepositoryInfo => ({
  ...only(row, REPOSITORY),
  external_volume_names: [],
});

const CONTAINER = [
  ...(['id', 'created', 'repository', 'state', 'status', 'size', 'pids'] as const),
  ...(['cpu_percent', 'memory_percent', 'memory_usage', 'net_io', 'block_io'] as const),
] as const;

const container = (row: ContainerInfo): ContainerInfo => ({
  ...only(row, CONTAINER),
  ...(row.health && { health: only(row.health, ['failing_streak', 'status']) }),
  ...{ name: row.id, image: '', command: '', ports: '', port_mappings: [] },
});

const SERVICE = [
  ...(['active_since', 'active_state', 'load_state', 'main_pid', 'memory_current'] as const),
  ...(['memory_human', 'repository', 'restart_count', 'sub_state'] as const),
] as const;

const service = (row: ServiceInfo): ServiceInfo => ({
  ...only(row, SERVICE),
  ...{ name: row.repository, service_name: row.repository, description: '' },
});

const LICENSE = [
  ...(['datastoreId', 'datastorePath', 'expiresAt', 'grandGuid', 'hardExpiresAt'] as const),
  ...(['installed', 'issuedAt', 'kind', 'machineId', 'refreshRecommendedAt'] as const),
  ...(['repositoryGuid', 'runtimeValid', 'status'] as const),
] as const;

const BLOCKED = ['at', 'code', 'reason', 'repositoryGuid', 'source'] as const;

const license = (row: LicenseStatusEntry): LicenseStatusEntry => ({
  ...only(row, LICENSE),
  ...(row.blockedBackup && {
    blockedBackup: { ...only(row.blockedBackup, BLOCKED), message: '' },
  }),
  ...(row.lastRenewal && {
    lastRenewal: only(row.lastRenewal, ['code', 'keyId', 'outcome', 'repositoryGuid']),
  }),
});

const STORAGE = [
  ...(['guid', 'allocated_bytes', 'discards_enabled', 'divergence_percent', 'exclusive'] as const),
  ...(['exclusive_human', 'extents', 'fragmentation', 'fs_free_bytes', 'fs_used_bytes'] as const),
  ...(['mounted', 'quota_bytes', 'reclaimable_bytes', 'reclaimable_human', 'shared'] as const),
  ...(['shared_human', 'size', 'size_human'] as const),
] as const;

const storage = (row: RepositoryStorageHealth): RepositoryStorageHealth => ({
  ...only(row, STORAGE),
  name: row.guid,
});

const STORAGE_SECTION = [
  ...(['pool', 'savings_bytes', 'savings_human', 'scan_duration_ms', 'thin_pools'] as const),
  ...(['total_exclusive', 'total_repos', 'total_shared', 'total_size'] as const),
] as const;

const storageOf = (all: StorageHealthResult, isCovered: IsCovered): StorageHealthResult => ({
  ...only(all, STORAGE_SECTION),
  repositories: each(all.repositories, (row) => (isCovered(row.guid) ? row : storage(row))),
});

const interrupted = (row: InterruptedRepository): InterruptedRepository => ({
  ...only(row, ['guid', 'operation', 'path', 'since']),
  text: row.operation,
});

const COUNTED = ['docker_version', 'running_count', 'stopped_count', 'total_count'] as const;

const containersOf = (all: ContainersResult, isCovered: IsCovered): ContainersResult => ({
  ...only(all, COUNTED),
  containers: each(all.containers, (row) => (isCovered(row.repository) ? row : container(row))),
});

const servicesOf = (all: ServicesResult, isCovered: IsCovered): ServicesResult => ({
  ...only(all, ['active_count', 'failed_count', 'total_count']),
  services: each(all.services, (row) => (isCovered(row.repository) ? row : service(row))),
});

/** The containers of the machine itself, which are no app. */
const SYSTEM_CONTAINER = [
  ...CONTAINER,
  ...(['name', 'image', 'command', 'ports', 'port_mappings', 'exposed_ports'] as const),
  ...(['health', 'labels', 'mounts', 'networks'] as const),
] as const;

const systemContainersOf = (all: ContainersResult): ContainersResult => ({
  ...only(all, COUNTED),
  containers: each(all.containers, (row) => only(row, SYSTEM_CONTAINER)),
});

const SYSTEM = [
  ...(['cpu_count', 'cpu_features', 'cpu_model', 'datastore', 'disk', 'hostname'] as const),
  ...(['kernel', 'machine_id', 'memory', 'os_name', 'scrub_status', 'system_time'] as const),
  ...(['system_time_human', 'timezone', 'uptime'] as const),
] as const;

const systemOf = (all: SystemInfo): SystemInfo => only(all, SYSTEM);

const networkOf = (all: NetworkInfo): NetworkInfo =>
  only(all, ['default_gateway', 'default_interface', 'interfaces']);

const DEVICE = [
  ...(['discard_granularity', 'logical_sector_size', 'model', 'name', 'partitions'] as const),
  ...(['path', 'physical_sector_size', 'removable', 'serial', 'size_bytes'] as const),
  ...(['size_human', 'smart_health', 'temperature', 'type', 'vendor'] as const),
] as const;

const devicesOf = (all: BlockDevice[]): BlockDevice[] => each(all, (row) => only(row, DEVICE));

const processesOf = (all: StaleProcessesSection): StaleProcessesSection => ({
  ...only(all, ['error', 'status']),
  processes: each(all.processes, (row) => only(row, ['exe', 'pid', 'unit'])),
});

/** A sentence about each app, by its id: of another app that there is one, and not what it says. */
const saidOf = (texts: Readonly<Record<string, string>>, isCovered: IsCovered) =>
  Object.fromEntries(
    Object.entries(texts).map(([id, text]) => [id, isCovered(id) ? text : NOT_SAID])
  );

/** `not_running`: the apps that were stopped for their copy and were down at the end of the run, each with a whole sentence. */
type Run = Omit<BackupstateKindRun, 'datastore'> &
  Partial<Pick<BackupstateKindRun, 'datastore'>> & { not_running?: Record<string, string> };

/** A backup run. Why it did not come to its end can be about each app of the machine, so it is given only to who covers them all. */
function runOf<T extends Run>(run: T, isCovered: IsCovered, isAllCovered: boolean): T {
  const { missed, not_running: down, reason } = run;
  const isWhole = isAllCovered && Object.keys({ ...missed, ...down }).every(isCovered);
  return {
    ...only<Run, keyof Run>(run, ['at', 'datastore', 'result', 'schedule', 'store']),
    ...(missed && { missed: saidOf(missed, isCovered) }),
    ...(down && { not_running: saidOf(down, isCovered) }),
    ...(reason && { reason: isWhole ? reason : NOT_SAID }),
  } as T;
}

const BACKED_UP = [
  ...(['guid', 'achieved_rpo_ms', 'age_days', 'hook_failures', 'last_capture_at'] as const),
  ...(['last_skip_kind', 'last_skipped_at', 'last_success_at', 'last_verify_at'] as const),
  ...(['last_verify_status', 'target_met', 'target_seconds', 'ticks_missed'] as const),
] as const;

const backedUp = (row: BackupRepoStatus): BackupRepoStatus => only(row, BACKED_UP);

function coverageOf(
  all: BackupCoverage,
  isCovered: IsCovered,
  { repositories }: ListResult
): BackupCoverage {
  const apps = [
    ...each(all.repos, (row) => row).map(({ guid }) => guid),
    ...each(repositories, (row) => row).map(({ name }) => name),
  ];
  const isAllCovered = apps.length > 0 && apps.every(isCovered);
  return {
    ...only(all, ['updated_at']),
    ...(all.last_run && { last_run: runOf(all.last_run, isCovered, isAllCovered) }),
    ...(all.last_runs && {
      last_runs: each(all.last_runs, (run) => runOf(run, isCovered, isAllCovered)),
    }),
    repos: each(all.repos, (row) => (isCovered(row.guid) ? row : backedUp(row))),
  };
}

const DRIFT = ['failing_streak', 'first_seen', 'last_seen', 'network_id', 'status'] as const;

/** By its network: the entry has the name of its container and of its app, and no id. */
function driftOf(
  all: HealthDriftSummary,
  isCovered: IsCovered,
  { repositories }: ListResult
): HealthDriftSummary {
  const idOf = new Map(
    each(repositories, (row) => row).map((one) => [String(one.network_id), one.name])
  );
  const change = (row: HealthDriftEntry): HealthDriftEntry => {
    const id = idOf.get(String(row.network_id));
    if (id !== undefined && isCovered(id)) return row;
    return { ...only(row, DRIFT), container: id ?? '-' };
  };
  return { ...only(all, ['updated_at']), entries: each(all.entries, change) };
}

/** A certificate names the hosts of the apps. The part of a host that is an app of this connection says that it may be named. */
function certificatesOf(all: CertificatesSection): CertificatesSection {
  const isOwn = (host: string) => host.split('.').some(isNameCovered);
  const change = (row: CertificateInfo, at: number): CertificateInfo => ({
    ...only(row, ['not_after']),
    main: isOwn(row.main) ? row.main : `certificate ${at + 1}`,
    sans: row.sans.filter(isOwn),
    ...(row.challenges && {
      challenges: row.challenges
        .filter(({ name }) => isOwn(name))
        .map((one) => only(one, ['cname', 'name', 'unknown'])),
    }),
  });
  return {
    ...only(all, ['error', 'status']),
    ...(all.delegated_names && { delegated_names: all.delegated_names.filter(isOwn) }),
    certificates: each(all.certificates, change),
  };
}

const ASIDE = ['allocated', 'at', 'datastore', 'directory', 'name', 'path', 'written'] as const;
const REFUSED = ['datastore', 'last', 'name', 'since', 'why'] as const;

const transfersOf = (all: TransfersSection, isCovered: IsCovered): TransfersSection => ({
  ...only(all, ['error']),
  put_aside: each(all.put_aside, (row) => (isCovered(row.name) ? row : only(row, ASIDE))),
  push_refused: each(all.push_refused, (row) => (isCovered(row.name) ? row : only(row, REFUSED))),
});

const everyRepositoryOf = (
  all: AllRepositoriesSection,
  isCovered: IsCovered
): AllRepositoriesSection => ({
  ...only(all, ['error']),
  repositories: each(all.repositories, (row) =>
    isCovered(row.guid) ? row : only(row, ['cluster', 'guid', 'kubernetes'])
  ),
});

/** The rows of `renet repository list`. */
export function repositoriesWithinLimits<T extends object>(rows: readonly T[]): T[] {
  if (!areNamesHidden()) return [...rows];
  const isCovered = coverage();
  return each(rows, (row) => {
    const listed = row as unknown as RepositoryInfo;
    return isCovered(String(listed.name)) ? row : (repository(listed) as unknown as T);
  });
}

type Section<K extends keyof ListResult> = (
  value: NonNullable<ListResult[K]>,
  isCovered: IsCovered,
  all: ListResult
) => ListResult[K];

/** Every section of a listing. A section that is not here is not given. */
const SECTIONS: { readonly [K in keyof Required<ListResult>]: Section<K> } = {
  all_repositories: everyRepositoryOf,
  backup_coverage: coverageOf,
  block_devices: devicesOf,
  certificates: certificatesOf,
  containers: containersOf,
  datastore_problems: (all) => each(all, (row) => only(row, ['datastore', 'problem'])),
  health_drift: driftOf,
  interrupted: (all, isCovered) =>
    each(all, (row) => (isCovered(row.guid) ? row : interrupted(row))),
  jobs: jobsWithinLimits,
  license_statuses: (all, isCovered) =>
    each(all, (row) => (isCovered(row.repositoryGuid) ? row : license(row))),
  network: networkOf,
  repositories: repositoriesWithinLimits,
  services: servicesOf,
  stale_processes: processesOf,
  storage_health: storageOf,
  system: systemOf,
  system_containers: systemContainersOf,
  transfers: transfersOf,
};

/** The answer of `renet list all`. */
export function listingWithinLimits(all: ListResult): ListResult {
  if (!areNamesHidden()) return all;
  const isCovered = coverage();
  const given = Object.entries(SECTIONS).flatMap(([key, change]) => {
    const value = all[key as keyof ListResult];
    if (value === undefined || value === null) return [];
    return [[key, (change as Section<keyof ListResult>)(value as never, isCovered, all)]];
  });
  return Object.fromEntries(given) as ListResult;
}
