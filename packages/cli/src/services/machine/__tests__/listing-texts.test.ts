/**
 * Each text field of the generated types of a listing is sorted in here: a text that says why, or one that says who, where, when or which.
 * A field that a newer renet adds is red until it is in one of the lists. The listing itself is made from the types, with a text of its own in every
 * field, so the list of the reasons is held against what a connection with limits gets.
 */

import type { ListResult } from '@rediacc/shared/renet-contract/data/list-types.generated';
import { describe, expect, it, vi } from 'vitest';
import {
  interfaceFields,
  interfaceNames,
} from '../../../../../shared/src/renet-contract/__tests__/list-type-fields.js';

const APP = '11111111-1111-4111-8111-111111111111';
const limits = vi.hoisted(() => ({ on: true }));
vi.mock('../../core/request-context.js', async (original) => ({
  ...(await original<object>()),
  areNamesHidden: () => limits.on,
}));
vi.mock('../../core/outside-names.js', async (original) => ({
  ...(await original<object>()),
  coverage: () => (id: string) => id === APP,
  isNameCovered: () => true,
  lineWithinLimits: (text: string) => text.replaceAll('harbour', 'another app'),
}));
vi.mock('../../../utils/ai-asking.js', () => ({ isAiAsking: () => false }));

const { listingWithinLimits } = await import('../listing-within-limits.js');

/**
 * Every text that says why, or that is a sentence.
 * - `replaced`: a connection with limits gets another text, or none.
 * - `code`: one word out of a list of the machine. It has no name and no path in it.
 * - `fixed`: a sentence of the machine without a name, a path or a reason.
 * - `own`: what a program of the app has printed. The names of others go.
 * - `job`: covered-jobs.ts and the way out of a job decide about it.
 */
const TEXTS: Record<string, 'replaced' | 'code' | 'fixed' | 'own' | 'job'> = {
  'AllRepositoriesSection.error': 'replaced',
  'BackupRepoStatus.last_skip_reason': 'replaced',
  'BackupstateKindRun.missed': 'replaced',
  'BackupstateKindRun.not_running': 'replaced',
  'BackupstateKindRun.reason': 'replaced',
  'BackupstateRun.missed': 'replaced',
  'CertificatesSection.error': 'replaced',
  'DatastoreProblem.problem': 'replaced',
  'DockerBridge.text': 'replaced',
  'DockerWait.text': 'replaced',
  'DockerWait.waits_for': 'replaced',
  'HealthDriftEntry.not_public': 'code',
  'HealthLog.output': 'own',
  'InterruptedRepository.command': 'replaced',
  'InterruptedRepository.text': 'replaced',
  'JobInfo.error': 'job',
  'LicenseBlockedBackup.message': 'replaced',
  'LicenseBlockedBackup.reason': 'code',
  'LicenseRenewal.message': 'replaced',
  'LicenseStatusEntry.message': 'replaced',
  'ListResult.router_not_serving_text': 'replaced',
  'LyingRepository.look_error': 'replaced',
  'RefusedTransfer.why': 'code',
  'RepositoryInfo.look_error': 'replaced',
  'RepositoryInfo.record_error': 'replaced',
  'RepositoryInfo.start_error': 'replaced',
  'StaleProcessesSection.error': 'replaced',
  'TransfersSection.error': 'replaced',
  'UnfinishedMove.command': 'replaced',
  'UnfinishedMove.text': 'replaced',
};

/** The other text fields: a name, an id, a place, a time, a size, a state or what the owner of the app has written into a file of it. */
const FACTS: Record<string, string> = {
  AsideCopy: 'at datastore from name path written',
  BackupCoverage: 'updated_at',
  BackupRepoStatus:
    'guid last_capture_at last_skip_kind last_skipped_at last_success_at last_verify_at last_verify_status name',
  BackupstateKindRun: 'at datastore result schedule store',
  BackupstateRun: 'at result',
  BlockDevice: 'model name path serial size_human smart_health type vendor',
  CertificateInfo: 'main not_after sans',
  CertificatesSection: 'delegated_names status',
  ChallengeInfo: 'cname name',
  ContainerInfo:
    'block_io command cpu_percent created id image labels memory_percent memory_usage mounts name net_io networks pids ports repository size state status',
  ContainersResult: 'docker_version',
  DatastoreProblem: 'datastore',
  DiskInfo: 'available path total use_percent used',
  DockerBridge: 'interface',
  DockerWait: 'since unit',
  EgressAdded: 'as at by through',
  HealthDriftEntry: 'container first_seen last_seen network_id next_try repo status',
  HealthDriftSummary: 'updated_at',
  HealthInfo: 'status',
  HealthLog: 'end start',
  InterruptedRepository: 'backups_skipped guid operation path repo_name since',
  JobInfo:
    'attach command finished_at function job_id lock_class machine repo_guid started_at state',
  JobOrigin: 'actor client config_id config_name ssh_user version',
  LicenseBlockedBackup: 'at code repositoryGuid source',
  LicenseRenewal: 'code datastoreId keyId newKeyId outcome repositoryGuid',
  LicenseStatusEntry:
    'datastoreId datastorePath expiresAt grandGuid hardExpiresAt issuedAt kind machineId refreshRecommendedAt repositoryGuid status',
  LyingRepository: 'cluster deleted_at earliest_end guid repo_name',
  NetworkInfo: 'default_gateway default_interface',
  NetworkInterface: 'default_gateway ipv4_addresses ipv6_addresses mac_address name state',
  Partition: 'filesystem mountpoint name path size_human',
  PoolStorageHealth: 'free_human transfer_pinned_human used_human',
  PortInfo: 'port protocol',
  PortMapping: 'container_port host host_port protocol',
  RefusedTransfer: 'datastore from last name since',
  RepositoryInfo:
    'created_at egress ends_at external_volume_names grand_guid image_path last_start lineage lineage_by modified_human mount_path name repo_name size_human volume_status',
  RepositoryResources: 'cpu_max io_max',
  RepositorySaid: 'as at through',
  RepositoryStorageHealth:
    'exclusive_human fragmentation guid name reclaimable_human shared_human size_human',
  RepositoryWorkers: 'as at by through',
  ScrubInfo: 'last_run last_run_human status',
  SentCopy: 'datastore name since',
  ServiceInfo:
    'active_since active_state description load_state memory_current memory_human name repository service_name sub_state',
  StaleProcess: 'exe unit',
  StaleProcessesSection: 'status',
  StorageHealthResult: 'savings_human',
  SystemInfo:
    'cpu_features cpu_model hostname kernel machine_id os_name system_time_human timezone uptime',
  ThinPoolHealth: 'mode name',
  UnfinishedMove: 'datastore name repo_name since state step to',
};

const isText = (type: string): boolean => /\bstring\b(?!,)/.test(type);
/** `Interface.field` of every text field of the generated types. */
const generated = interfaceNames.flatMap((name) =>
  [...interfaceFields(name)].filter(([, type]) => isText(type)).map(([field]) => `${name}.${field}`)
);
const facts = Object.entries(FACTS).flatMap(([name, fields]) =>
  fields.split(' ').map((field) => `${name}.${field}`)
);
const sorted = (names: readonly string[]) => names.toSorted((a, b) => a.localeCompare(b));

describe('the text fields of a listing', () => {
  it('are each in one list, and no list has one that is gone', () => {
    expect(generated.length).toBeGreaterThan(150);
    // Red here: put the new field into TEXTS when it says why or is a sentence, and into FACTS otherwise.
    expect(sorted([...Object.keys(TEXTS), ...facts])).toEqual(sorted(generated));
  });

  it('are no fact when their name says that they are a sentence', () => {
    const says = /reason|error|text|message|why|detail|note|problem|waits_for|missed|output/;
    expect(facts.filter((one) => says.test(one.split('.')[1]))).toEqual([]);
  });
});

/** The app of the connection, in each field that says whose row it is. */
const IDS = new Set([
  ...['AsideCopy.name', 'BackupRepoStatus.guid', 'ContainerInfo.repository', 'JobInfo.repo_guid'],
  ...['InterruptedRepository.guid', 'LicenseStatusEntry.repositoryGuid', 'LyingRepository.guid'],
  ...['RefusedTransfer.name', 'RepositoryInfo.name', 'RepositoryStorageHealth.guid'],
  ...['ServiceInfo.repository', 'UnfinishedMove.name'],
]);
const markOf = (field: string) => `<${field}> of harbour`;

/** A value of a type, with the name of its field in every text. */
function valueOf(type: string, field: string): unknown {
  const plain = type.replace(/\s*\|\s*null$/, '').trim();
  if (plain.endsWith('[]')) return [valueOf(plain.slice(0, -2), field)];
  const [, held] = /^Record<string, (\w+)>$/.exec(plain) ?? [];
  if (held) return { [APP]: valueOf(held, field) };
  if (IDS.has(field)) return APP;
  if (plain === 'number') return 1;
  if (plain === 'boolean') return true;
  if (interfaceNames.includes(plain)) return rowOf(plain);
  // The network of a drift entry says which app it is of.
  return field === 'HealthDriftEntry.network_id' ? '1' : markOf(field);
}

const rowOf = (name: string): object =>
  Object.fromEntries(
    [...interfaceFields(name)].map(([field, type]) => [field, valueOf(type, `${name}.${field}`)])
  );

describe('a listing with a text in each field', () => {
  const listing = rowOf('ListResult') as ListResult;
  const heard = (isLimited: boolean): string => {
    limits.on = isLimited;
    return JSON.stringify(listingWithinLimits(listing));
  };

  it('has each of them without limits', () => {
    const whole = heard(false);
    for (const field of Object.keys(TEXTS)) expect(whole, field).toContain(markOf(field));
  });

  it('has no reason, no error and no sentence of the machine for a connection with limits, and the rest', () => {
    const said = heard(true);
    for (const [field, how] of Object.entries(TEXTS)) {
      if (how === 'replaced') expect(said, field).not.toContain(`<${field}>`);
      else expect(said, field).toContain(`<${field}>`);
      if (how === 'own') expect(said, field).toContain(`<${field}> of another app`);
    }
  });

  it('says of each skip and of each run of a backup what happened and when', () => {
    const { backup_coverage: coverage } = JSON.parse(heard(true)) as ListResult;
    expect(coverage).toMatchObject({
      repos: [
        {
          last_skip_kind: markOf('BackupRepoStatus.last_skip_kind'),
          last_skipped_at: markOf('BackupRepoStatus.last_skipped_at'),
          last_skip_reason: 'the reason is not given to this connection',
        },
      ],
      last_runs: [{ at: markOf('BackupstateKindRun.at'), missed: { [APP]: expect.any(String) } }],
    });
  });
});
