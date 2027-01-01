import { parseRepositoryListOutput } from '../../commands/repo-list-parser.js';
import { t } from '../../i18n/index.js';
import { ValidationError } from '../../utils/errors.js';
import { getExecutor } from '../executor/executor-factory.js';
import { recordedDatastoreMount } from './repo-location.js';

/**
 * Options shared by both probes.
 *
 * `datastore` is the caller's answer to "which datastore is this repo recorded
 * on" (#74). It matters because `repository_list` enumerates exactly ONE
 * datastore, there is no `--all-datastores` on it the way there is on the
 * licence verbs, so a probe that declares nothing looks only at the machine's
 * default, and a repo living on a NAMED datastore reads as absent. That is a
 * false negative in the worst direction: the mount probe files a live repo as
 * unmounted. Callers hold the repo key, so they pass
 * `recordedDatastoreMount(repoKey)`; undefined keeps the default-datastore
 * behaviour for repos that live there.
 */
export interface ProbeOptions {
  debug?: boolean;
  datastore?: string;
}

/**
 * Throw a ValidationError if `repoGuid` is not currently mounted on `machineName`.
 * It looks at the datastore the repo is recorded on, which it works out itself: every
 * caller that had to pass it forgot to, and an app on a named datastore read as not deployed.
 *
 * Probe failures (machine unreachable, renet error, parse error) are treated as
 * silent passes, preflight must never block a command for a flaky probe.
 */
export async function assertRepoMountedOnMachine(
  repoName: string,
  repoGuid: string,
  machineName: string
): Promise<void> {
  const datastore = await recordedDatastoreMount(repoName);
  const row = await probeRepoRow(repoGuid, machineName, {
    ...(datastore !== undefined && { datastore }),
  });
  if (row === undefined || row?.mounted === true) return;
  const refusal = new ValidationError(
    t('errors.repoNotDeployed', { repository: repoName, machine: machineName })
  );
  if (row !== null) throw refusal;
  // Not there at all: after a move away `repo up` is no advice, and the note of the machine names where it lives.
  const { notWhereExpected } = await import('./not-where-expected.js');
  throw (await notWhereExpected({ guid: repoGuid, machine: machineName, datastore })) ?? refusal;
}

/**
 * Probe whether `repoGuid` is mounted on `machineName`.
 *
 * Returns `undefined` when the probe itself fails (machine unreachable,
 * renet error, parse error), callers decide the fallback.
 */
export async function probeRepoMounted(
  repoGuid: string,
  machineName: string,
  options: ProbeOptions = {}
): Promise<boolean | undefined> {
  const result = await getExecutor().execute({
    functionName: 'repository_list',
    machineName,
    datastore: options.datastore,
    params: {},
    captureOutput: true,
    quietSpinners: true,
    // A probe: the caller reads the listing, so `--background` must not hand back a ticket here.
    probe: true,
    debug: options.debug,
  });

  if (!result.success || !result.stdout) return undefined;

  let repos: Record<string, unknown>[];
  try {
    repos = parseRepositoryListOutput(result.stdout);
  } catch {
    return undefined;
  }

  // renet's `list repositories --json` keys repos by GUID under `name` and has no `guid` field.
  const entry = repos.find((r) => r.name === repoGuid);
  return entry?.mounted === true;
}

/**
 * Probe whether `repoGuid`'s image is PRESENT on `machineName` (mounted or not).
 *
 * This is the step-5 derived-machine check (spec/03 §2.3): the invariant a
 * mutating verb needs is "the derived machine knows this repo's image", NOT
 * "it is mounted", a legitimately downed repo is unmounted and `repo up` must
 * still work. So it tests `entry !== undefined`, not `entry.mounted`.
 *
 * Returns `undefined` when the probe itself fails (machine unreachable, renet
 * error, parse error), callers fail OPEN, per the convention above.
 *
 * Honest limitation (design: derived-routing repair family, R6): With the stale
 * source image still present (pre-fix configs, --keep-source, interrupted
 * migrates), the presence probe passes on the wrong machine; it cannot detect
 * defect 1's scenario by itself. It becomes the effective config recover net
 * exactly when 2b's deletion has removed the fuel: recover restores pre-migrate
 * placement, old machine no longer has the image, probe fails closed, operator
 * is pointed at reconcile, and the amended reconcile (declared-plus-strays) or
 * the rewrite-carrying config fixes routing.
 */
export async function probeRepoPresent(
  repoGuid: string,
  machineName: string,
  options: ProbeOptions = {}
): Promise<boolean | undefined> {
  return (await probeRepoNetwork(repoGuid, machineName, options))?.present;
}

/**
 * A repository's row in `repository_list`: null when the machine does not have its image, undefined when the machine does
 * not say. For callers that must tell the two apart.
 */
export async function probeRepoRow(
  repoGuid: string,
  machineName: string,
  options: ProbeOptions & {
    /** The config has other repositories there. A list without any of them comes from a folder that could not be read. */
    hasOthers?: boolean;
  } = {}
): Promise<Record<string, unknown> | null | undefined> {
  const result = await getExecutor().execute({
    functionName: 'repository_list',
    machineName,
    datastore: options.datastore,
    params: {},
    captureOutput: true,
    quietSpinners: true,
    probe: true,
    debug: options.debug,
  });
  if (!result.success || !result.stdout) return undefined;
  try {
    const rows = parseRepositoryListOutput(result.stdout);
    if (rows.length === 0 && options.hasOthers) return undefined;
    return rows.find((r) => r.name === repoGuid) ?? null;
  } catch {
    return undefined;
  }
}

/** What one `repository_list` call says about a repo and its datastore's network IDs. */
export interface RepoNetworkProbe {
  /** The repo's image is on the machine (mounted or not). */
  present: boolean;
  /** The repo's network ID from renet's state mirror, when recorded. */
  networkId?: number;
  /** renet lists the repo as a fork; a never-up fork records no network ID by design. */
  isFork?: boolean;
  /** Every network ID the listed repos in this datastore record (the floor's fallback on a renet without `network_used`). */
  listedIds: number[];
}

/**
 * The presence probe plus the `network_id` renet already reports per repo
 * (PLAN-config-networkid-discovery T3(a)): the same `repository_list` call, so
 * discovery costs no extra round trip over presence. `undefined` when the probe
 * itself fails, exactly as for `probeRepoPresent`.
 */
export async function probeRepoNetwork(
  repoGuid: string,
  machineName: string,
  options: ProbeOptions = {}
): Promise<RepoNetworkProbe | undefined> {
  const result = await getExecutor().execute({
    functionName: 'repository_list',
    machineName,
    datastore: options.datastore,
    params: {},
    captureOutput: true,
    quietSpinners: true,
    // A probe: the caller reads the listing, so `--background` must not hand back a ticket here.
    probe: true,
    debug: options.debug,
  });

  if (!result.success || !result.stdout) return undefined;

  let repos: Record<string, unknown>[];
  try {
    repos = parseRepositoryListOutput(result.stdout);
  } catch {
    return undefined;
  }

  const listedIds: number[] = [];
  for (const r of repos) {
    const id = validNetworkId(r.network_id);
    if (id !== undefined) listedIds.push(id);
  }
  const entry = repos.find((r) => r.name === repoGuid);
  const networkId = validNetworkId(entry?.network_id);
  return {
    present: entry !== undefined,
    ...(networkId !== undefined && { networkId }),
    ...(entry?.is_fork === true && { isFork: true }),
    listedIds,
  };
}

function validNetworkId(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined;
}

/** One repository of a machine's list, by its GUID in lowercase. */
export interface ListedRepo {
  guid: string;
  repoName?: string;
  networkId?: number;
  isFork: boolean;
  grandGuid?: string;
}

/**
 * Every repository one datastore of the machine holds: one `repository_list` call. Unlike the
 * probes above this THROWS when the listing cannot be read, because its callers
 * treat an absent GUID as proof the repository is gone and must never read a failed probe as an empty machine.
 */
export async function listRepos(
  machineName: string,
  options: ProbeOptions = {}
): Promise<ListedRepo[]> {
  const result = await getExecutor().execute({
    functionName: 'repository_list',
    machineName,
    datastore: options.datastore,
    params: {},
    captureOutput: true,
    quietSpinners: true,
    // A probe: the caller reads the listing, so `--background` must not hand back a ticket here.
    probe: true,
    debug: options.debug,
  });
  if (!result.success || !result.stdout) {
    const reason = result.error ?? result.stderr?.trim();
    throw new Error(reason || `repository_list exited ${result.exitCode}`);
  }
  const repos = parseRepositoryListOutput(result.stdout);
  const text = (value: unknown): string | undefined =>
    typeof value === 'string' && value !== '' ? value : undefined;
  return repos.flatMap((r) => {
    const guid = text(r.name)?.toLowerCase();
    if (guid === undefined) return [];
    return [
      {
        guid,
        repoName: text(r.repo_name),
        networkId: validNetworkId(r.network_id),
        isFork: r.is_fork === true,
        grandGuid: text(r.grand_guid),
      },
    ];
  });
}

/** The GUIDs (lowercase) of `listRepos`, which throws when the list cannot be read. */
export async function listRepoGuids(
  machineName: string,
  options: ProbeOptions = {}
): Promise<Set<string>> {
  return new Set((await listRepos(machineName, options)).map((r) => r.guid));
}
