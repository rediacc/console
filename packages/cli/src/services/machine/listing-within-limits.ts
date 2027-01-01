/**
 * What a machine says of its apps, for a connection with limits.
 *
 * A machine lists all that is on it. A connection hears of an app that it covers as anybody does, and of every other one the id, the
 * state and the size: no name, no container, no address and no text of it. Each field that stays is listed here, of a section as well as
 * of a row, so one that a newer renet adds is left out until somebody has decided about it. A row of an app that is covered stays whole, but for the reasons in it.
 * No reason and no error of the machine is given, of no app and of no section: such a text can have a path or another app in it. What happened, and
 * when, stays. listing-texts.test.ts has each text field of the generated types, and is red for a new one.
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
  DockerBridge,
  DockerWait,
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
import type { EndedAppsOptions } from '@rediacc/shared/services/machine/ended-apps';
import { t } from '../../i18n/index.js';
import { isAiAsking } from '../../utils/ai-asking.js';
import { omitKey } from '../../utils/omit-key.js';
import { coverage, isNameCovered, lineWithinLimits, NOT_SAID } from '../core/outside-names.js';
import { areNamesHidden } from '../core/request-context.js';
import { jobsWithinLimits } from '../jobs/covered-jobs.js';
import type { DaemonUpgradeReport } from '../renet/renet-daemons.js';
import type { ConvergeReport, ConvergeResultRow } from '../renet/runtime-converge.js';

type IsCovered = (id: string) => boolean;

function only<T extends object, K extends keyof T>(row: T, fields: readonly K[]): Pick<T, K> {
  return Object.fromEntries(
    fields.filter((field) => field in row).map((field) => [field, row[field]])
  ) as Pick<T, K>;
}

/** The same with NOT_SAID in the place of this text, when it has one. */
const notSaid = <T extends object>(row: T, text: keyof T): T =>
  row[text] ? { ...row, [text]: NOT_SAID } : row;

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

/** That the machine could not read it whole. */
const notRead = (row: object) =>
  (row as { look_error?: string }).look_error
    ? { look_error: t('services.machineList.notRead') }
    : {};

/** An app whose move has not finished. The sentence of the machine has the other machine and a command in it. */
const openMove = <T extends { name: string }>(row: T): T => ({
  ...row,
  ...{ command: '', text: t('services.machineList.moveOpen', { guid: row.name }) },
});

/** A covered row. Why something of it failed is a text of the machine that can have a path or another app in it, so the reasons stay out. */
function withoutReasons<T extends object>(row: T): T {
  const { start_error: start, record_error: record } = row as Partial<RepositoryInfo>;
  const why = t('services.machineList.reasonNotGiven');
  return {
    // `renet repository list` has a move that has not finished as a row among the others.
    ...('step' in row ? openMove(row as unknown as T & { name: string }) : row),
    ...notRead(row),
    ...(start && { start_error: why }),
    ...(record && { record_error: why }),
  };
}

const repository = (row: RepositoryInfo): RepositoryInfo => ({
  ...only(row, REPOSITORY),
  ...notRead(row),
  external_volume_names: [],
});

const CONTAINER = [
  ...(['id', 'created', 'repository', 'state', 'status', 'size', 'pids'] as const),
  ...(['cpu_percent', 'memory_percent', 'memory_usage', 'net_io', 'block_io'] as const),
] as const;

/** How the check of a container stands, without what it has printed. */
const standing = ({ health }: ContainerInfo) =>
  health && { health: only(health, ['failing_streak', 'status']) };

/** What the check of an app has printed is its own, as its log is. */
const ownContainer = (row: ContainerInfo): ContainerInfo =>
  row.health?.log
    ? {
        ...row,
        health: {
          ...row.health,
          log: row.health.log.map((one) => ({ ...one, output: lineWithinLimits(one.output) })),
        },
      }
    : row;

const container = (row: ContainerInfo): ContainerInfo => ({
  ...only(row, CONTAINER),
  ...standing(row),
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

/** The code says what it is about, and stays. The message is a sentence of the machine or an error of it. */
const ownLicense = (row: LicenseStatusEntry): LicenseStatusEntry => ({
  ...notSaid(row, 'message'),
  ...(row.blockedBackup && { blockedBackup: notSaid(row.blockedBackup, 'message') }),
  ...(row.lastRenewal && { lastRenewal: notSaid(row.lastRenewal, 'message') }),
});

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

/** The sentence of the machine has paths and a command in it, so only which work was cut off is said. */
const ownInterrupted = (row: InterruptedRepository): InterruptedRepository => ({
  ...omitKey(row, 'command'),
  text: t('services.machineList.cutOff', { guid: row.guid, operation: row.operation }),
});

const interrupted = (row: InterruptedRepository): InterruptedRepository => ({
  ...only(row, ['guid', 'operation', 'path', 'since']),
  text: row.operation,
});

const COUNTED = ['docker_version', 'running_count', 'stopped_count', 'total_count'] as const;

const containersOf = (all: ContainersResult, isCovered: IsCovered): ContainersResult => ({
  ...only(all, COUNTED),
  containers: each(all.containers, (row) =>
    isCovered(row.repository) ? ownContainer(row) : container(row)
  ),
});

const servicesOf = (all: ServicesResult, isCovered: IsCovered): ServicesResult => ({
  ...only(all, ['active_count', 'failed_count', 'total_count']),
  services: each(all.services, (row) => (isCovered(row.repository) ? row : service(row))),
});

/** The containers of the machine itself, which are no app. */
const SYSTEM_CONTAINER = [
  ...CONTAINER,
  ...(['name', 'image', 'command', 'ports', 'port_mappings', 'exposed_ports'] as const),
  ...(['labels', 'mounts', 'networks'] as const),
] as const;

const systemContainersOf = (all: ContainersResult): ContainersResult => ({
  ...only(all, COUNTED),
  containers: each(all.containers, (row) => ({ ...only(row, SYSTEM_CONTAINER), ...standing(row) })),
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
  ...notSaid(only(all, ['error', 'status']), 'error'),
  processes: each(all.processes, (row) => only(row, ['exe', 'pid', 'unit'])),
});

/** A sentence about each app, by its id: what was with it, and for no app why. */
const saidOf = (texts: Readonly<Record<string, string>>, sayOf: (id: string) => string) =>
  Object.fromEntries(Object.keys(texts).map((id) => [id, sayOf(id)]));

/** The sentence stands behind the run and its time. */
const notRunning = (id: string): string =>
  t('services.machineList.downAfterBackup', { guid: id, reason: NOT_SAID });

/** `not_running`: the apps that were stopped for their copy and were down at the end of the run, each with a whole sentence. */
type Run = Omit<BackupstateKindRun, 'datastore'> &
  Partial<Pick<BackupstateKindRun, 'datastore'>> & { not_running?: Record<string, string> };

/** A backup run: when, with which end, and of which apps. */
function runOf<T extends Run>(run: T): T {
  const { missed, not_running: down, reason } = run;
  return {
    ...only<Run, keyof Run>(run, ['at', 'datastore', 'result', 'schedule', 'store']),
    ...(missed && { missed: saidOf(missed, () => NOT_SAID) }),
    ...(down && { not_running: saidOf(down, notRunning) }),
    ...(reason && { reason: NOT_SAID }),
  } as T;
}

const BACKED_UP = [
  ...(['guid', 'achieved_rpo_ms', 'age_days', 'hook_failures', 'last_capture_at'] as const),
  ...(['last_skip_kind', 'last_skipped_at', 'last_success_at', 'last_verify_at'] as const),
  ...(['last_verify_status', 'target_met', 'target_seconds', 'ticks_missed'] as const),
] as const;

const backedUp = (row: BackupRepoStatus): BackupRepoStatus => only(row, BACKED_UP);

/** When an app was skipped, and of which kind the skip was, stays. */
const coverageOf = (all: BackupCoverage, isCovered: IsCovered): BackupCoverage => ({
  ...only(all, ['updated_at']),
  ...(all.last_run && { last_run: runOf(all.last_run) }),
  ...(all.last_runs && { last_runs: each(all.last_runs, runOf) }),
  repos: each(all.repos, (row) =>
    isCovered(row.guid) ? notSaid(row, 'last_skip_reason') : backedUp(row)
  ),
});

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
    ...notSaid(only(all, ['error', 'status']), 'error'),
    ...(all.delegated_names && { delegated_names: all.delegated_names.filter(isOwn) }),
    certificates: each(all.certificates, change),
  };
}

const ASIDE = ['allocated', 'at', 'datastore', 'directory', 'name', 'path', 'written'] as const;
const REFUSED = ['datastore', 'last', 'name', 'since', 'why'] as const;

const SENT = ['allocated', 'datastore', 'in_use', 'name', 'since'] as const;

const transfersOf = (all: TransfersSection, isCovered: IsCovered): TransfersSection => ({
  ...notSaid(only(all, ['error']), 'error'),
  put_aside: each(all.put_aside, (row) => (isCovered(row.name) ? row : only(row, ASIDE))),
  push_refused: each(all.push_refused, (row) => (isCovered(row.name) ? row : only(row, REFUSED))),
  sent_whole: each(all.sent_whole, (row) => only(row, SENT)),
});

const everyRepositoryOf = (
  all: AllRepositoriesSection,
  isCovered: IsCovered
): AllRepositoriesSection => ({
  ...notSaid(only(all, ['error']), 'error'),
  repositories: each(all.repositories, (row) =>
    isCovered(row.guid)
      ? withoutReasons(row)
      : { ...only(row, ['cluster', 'guid', 'kubernetes']), ...notRead(row) }
  ),
});

/** What the check of the ended apps needs: the whole listing without the reasons, so it can count, and names for the covered apps alone. */
export function endedAppsWithinLimits(
  listing: ListResult | null,
  nameOf: (guid: string) => string | undefined
): EndedAppsOptions {
  const isCovered = coverage();
  const wholeListing =
    listing && areNamesHidden()
      ? { ...listing, repositories: each(listing.repositories, withoutReasons) }
      : (listing ?? undefined);
  return {
    wholeListing,
    appLabel: (guid) => (isCovered(guid) ? (nameOf(guid) ?? guid) : null),
  };
}

const CONVERGE = ['aborted', 'dry_run', 'policy', 'runtime_epoch', 'summary'] as const;
const CONVERGE_PLAN = ['action', 'guid', 'stale_reasons'] as const;
const CONVERGE_RESULT = [
  ...(['duration_ms', 'guid', 'manual', 'network_id'] as const),
  ...(['reason', 'stale_unhandled', 'status'] as const),
] as const;

/** A row of an app that is covered, without the words of a refusal: they can name any app on the machine. */
const convergeRow = <T extends Pick<ConvergeResultRow, 'denials'>>(row: T): T => ({
  ...row,
  ...(row.denials && { denials: row.denials.map((one) => ({ ...one, message: NOT_SAID })) }),
});

/**
 * The report of `renet runtime converge`. No sentence of it stays, whatever the connection covers: one about the whole pass can name an
 * app that is in no row. The reasons that stay are fixed words of renet. Its command, which restarts apps, is for a person.
 */
export function convergeWithinLimits(all: ConvergeReport): ConvergeReport {
  if (!areNamesHidden()) return isAiAsking() ? omitKey(all, 'resume_command') : all;
  const isCovered = coverage();
  return {
    ...only(all, CONVERGE),
    ...(all.error && { error: NOT_SAID }),
    plan: each(all.plan, (row) =>
      isCovered(row.guid) ? convergeRow(row) : only(row, CONVERGE_PLAN)
    ),
    results: each(all.results, (row) =>
      isCovered(row.guid) ? notSaid(convergeRow(row), 'error') : only(row, CONVERGE_RESULT)
    ),
  };
}

const DAEMON_APP = ['healthy', 'networkId', 'unit', 'unsure', 'wasDown'] as const;

/**
 * The report of `renet daemons upgrade`. It names a unit by the number of its network, which stays, and gives its reasons in sentences
 * that can name any app, which do not. `apps`: the app of each network on that machine (services/repo/networks-on.ts).
 */
export function daemonsWithinLimits<T extends Omit<DaemonUpgradeReport, 'ran' | 'restarted'>>(
  all: T,
  apps: ReadonlyMap<number, string | undefined>
): T {
  if (!areNamesHidden()) return all;
  const isIdCovered = coverage();
  const isCovered = (network: number) => isIdCovered(apps.get(network) ?? '');
  return {
    ...notSaid(all, 'error'),
    failed: all.failed.map((row) => notSaid(row, 'error')),
    stale: all.stale.map((row) => notSaid(row, 'reason')),
    repos: all.repos.map((row) =>
      isCovered(row.networkId)
        ? notSaid(row, 'error')
        : {
            ...only(row, DAEMON_APP),
            containers: row.containers.map((one) => ({ ...one, name: one.id })),
          }
    ),
  };
}

/** The rows of `renet repository list`. */
export function repositoriesWithinLimits<T extends object>(rows: readonly T[]): T[] {
  if (!areNamesHidden()) return [...rows];
  const isCovered = coverage();
  return each(rows, (row) => {
    const listed = row as unknown as RepositoryInfo;
    return isCovered(String(listed.name))
      ? withoutReasons(row)
      : (repository(listed) as unknown as T);
  });
}

/** A section as it is given. The number of containers is one of the whole machine, so it is not in it. */
type Given<K extends keyof ListResult> = K extends 'docker_bridge'
  ? Omit<DockerBridge, 'running'>
  : ListResult[K];

type Section<K extends keyof ListResult> = (
  value: NonNullable<ListResult[K]>,
  isCovered: IsCovered,
  all: ListResult
) => Given<K> | undefined;

/** What the own Docker of the machine waits for can be the unit of an app, and the sentence of the machine names it. */
const waitOf = (all: DockerWait): DockerWait => ({
  ...only(all, ['since', 'unit']),
  ...{ waits_for: [], text: t('services.machineList.dockerWaits') },
});

/** The sentence of the machine has a command for the machine itself. */
const bridgeOf = (all: DockerBridge): Given<'docker_bridge'> => ({
  ...only(all, ['interface', 'live_restore']),
  text: t('services.machineList.bridgeMissing'),
});

/** The sentence of the machine has addresses, and a line of a log, which is data and no word for an AI. */
const routerText = (): string => t('services.machineList.routerDoesNotServe');

const forAi = (all: ListResult): ListResult =>
  all.router_not_serving_text ? { ...all, ...{ router_not_serving_text: routerText() } } : all;

/** Every section of a listing. A section that is not here is not given. */
const SECTIONS: { readonly [K in keyof Required<ListResult>]: Section<K> } = {
  all_repositories: everyRepositoryOf,
  backup_coverage: coverageOf,
  block_devices: devicesOf,
  certificates: certificatesOf,
  containers: containersOf,
  datastore_problems: (all) =>
    each(all, ({ datastore }) => ({
      datastore,
      problem: t('services.machineList.datastoreProblem', { datastore, reason: NOT_SAID }),
    })),
  docker_bridge: bridgeOf,
  docker_wait: waitOf,
  health_drift: driftOf,
  interrupted: (all, isCovered) =>
    each(all, (row) => (isCovered(row.guid) ? ownInterrupted(row) : interrupted(row))),
  jobs: jobsWithinLimits,
  license_statuses: (all, isCovered) =>
    each(all, (row) => (isCovered(row.repositoryGuid) ? ownLicense(row) : license(row))),
  moves_unfinished: (all, isCovered) => all.filter(({ name }) => isCovered(name)).map(openMove),
  network: networkOf,
  // One number for all apps of the machine: how many of them this connection covers, it does not say.
  not_public: () => undefined,
  repositories: repositoriesWithinLimits,
  router_not_serving_text: routerText,
  services: servicesOf,
  stale_processes: processesOf,
  storage_health: storageOf,
  system: systemOf,
  system_containers: systemContainersOf,
  transfers: transfersOf,
};

/** The answer of `renet list all`. An AI without limits gets it whole but for that one sentence. */
export function listingWithinLimits(all: ListResult): ListResult {
  if (!areNamesHidden()) return isAiAsking() ? forAi(all) : all;
  const isCovered = coverage();
  const given = Object.entries(SECTIONS).flatMap(([key, change]) => {
    const value = all[key as keyof ListResult];
    if (value === undefined || value === null) return [];
    const said = (change as Section<keyof ListResult>)(value as never, isCovered, all);
    return said === undefined ? [] : [[key, said]];
  });
  return Object.fromEntries(given) as ListResult;
}
