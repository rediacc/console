import { repoLineageOf } from '@rediacc/shared/policy';

export interface RepoEntryConfig {
  guid: string;
  name: string;
  networkId?: number;
  /** The family's grand GUID; absent or equal to `guid` on a grand. */
  grandGuid?: string;
  /** The repository it was forked from; absent on every record that `repo fork` did not make. */
  parentGuid?: string;
  /** A person's word on what it is, although it carries a lineage. */
  lineage?: 'original' | 'fork';
  /** The tag it is stored under: what lies under `latest` was never made by `repo fork`. */
  tag?: string;
  /**
   * File-mode secrets to materialize on the host at deploy time. Renet's
   * repository_up reads these from the vault payload and writes them to
   * /var/run/rediacc/net-<networkID>/secrets/<NAME>. Tmpfs only; never enters
   * the LUKS image; never inherited by forks.
   */
  secretFiles?: { name: string; value: string }[];
}

const GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** What the config says of a repository, for the two questions asked here. */
const lineageIn = (config: RepoEntryConfig) =>
  repoLineageOf({ ...config, repositoryGuid: config.guid });
const isOriginal = (config: RepoEntryConfig) => lineageIn(config) === 'original';

/**
 * A bare family name addresses the family's grand, whatever tag the grand is stored under. A family with no grand in the config whose only member is `<name>:latest` is a restored repo (registered under that key with the lineage as its grandGuid) and is addressed by it. Any other grandless family is never guessed: a lone fork under another tag is not what the bare name means, and several members are ambiguous.
 */
function findGrandByBareName(
  bareName: string,
  repositoryConfigs: Record<string, RepoEntryConfig>
): RepoEntryConfig | undefined {
  const family = Object.entries(repositoryConfigs).filter(
    ([key]) => key.split(':')[0] === bareName
  );
  const grand = family.find(([, config]) => isOriginal(config));
  if (grand) return grand[1];
  return family.length === 1 && family[0][0] === `${bareName}:latest` ? family[0][1] : undefined;
}

/**
 * A repo ref resolves to its config entry by key, then by GUID; a ref that is itself a GUID needs no entry. A bare name
 * that has an entry takes `judgedKey`, the one the command was judged by, so that no other repository is run.
 */
function findRepoConfig(
  repoRef: string,
  repositoryConfigs?: Record<string, RepoEntryConfig>,
  judgedKey?: string
): RepoEntryConfig | undefined {
  if (!repositoryConfigs) return undefined;
  const named =
    repositoryConfigs[repoRef] ??
    Object.values(repositoryConfigs).find((config) => config.guid === repoRef);
  if (named) return named;
  const byName = findGrandByBareName(repoRef, repositoryConfigs);
  return byName && judgedKey !== undefined ? repositoryConfigs[judgedKey] : byName;
}

/** The functions that start a repository and write down whether it is a fork. */
const STATES_LINEAGE: ReadonlySet<string> = new Set(['repository_up', 'repository_mount']);

/**
 * A start states the lineage the config records: the grand's GUID for a fork, the repository's own for an original.
 * renet takes silence as "unknown" and leaves the mark as it is, so an original has to be called one in words. A
 * lineage the caller names stands. A repository the config does not know is started without a word, and so is one that
 * carries a lineage under a tag of its own and was not made by `repo fork`: it can be a real app or a copy. A bare name
 * is read as {@link buildRepositories} reads it, so the statement is about the repository that starts.
 */
export function withLineage(
  functionName: string,
  params: Record<string, unknown>,
  repositoryConfigs?: Record<string, RepoEntryConfig>,
  judgedKey?: string
): Record<string, unknown> {
  if (!STATES_LINEAGE.has(functionName) || params.grand) return params;
  const ref = typeof params.repository === 'string' ? params.repository : '';
  const config = ref === '' ? undefined : findRepoConfig(ref, repositoryConfigs, judgedKey);
  if (!config) return params;
  switch (lineageIn(config)) {
    case 'fork':
      return {
        ...params,
        grand: config.grandGuid,
        lineage_by: config.parentGuid ? 'proven' : 'person',
      };
    case 'unproven':
      return params;
    default:
      // Without lineage_by it is a bare statement, which undoes nothing a machine knows better. A person's word in the
      // config goes along as that, so it holds on every machine the app moves to.
      return {
        ...params,
        grand: config.guid,
        ...(config.lineage === 'original' && { lineage_by: 'person' }),
      };
  }
}

/** The GUID a single-repo verb addresses: config entry, else the caller's guid param, else a ref that is itself a GUID. A bare name is never promoted to a GUID. */
function resolveRepoGuid(
  repoRef: string,
  params: Record<string, unknown>,
  repoConfig: RepoEntryConfig | undefined
): string {
  if (repoConfig) return repoConfig.guid;
  if (typeof params.guid === 'string' && params.guid !== '') return params.guid;
  if (GUID_PATTERN.test(repoRef)) return repoRef;
  throw new Error(
    `Repository "${repoRef}" has no GUID in the active config; refusing to use the name as the GUID`
  );
}

/**
 * The functions that also run on a copy at another place than the config has. The network ID in the config is that of the repository
 * at its own place, so here the one that the caller states goes first, and 0 leaves it to the machine.
 */
const STATES_NETWORK: ReadonlySet<string> = new Set([
  'repository_delete',
  'repository_delete_keep',
  'repository_down',
]);

function networkIdFor(
  params: Record<string, unknown>,
  repoConfig: RepoEntryConfig | undefined,
  functionName: string | undefined,
  elsewhere: boolean | undefined
): unknown {
  if (elsewhere) return params.network_id;
  const isStated = functionName !== undefined && STATES_NETWORK.has(functionName);
  if (isStated && typeof params.network_id === 'number') return params.network_id;
  return repoConfig?.networkId ?? params.network_id;
}

/** Build a single repository entry from config and params, keyed by GUID with the friendly name as `name`. */
function buildSingleRepoEntry(
  repoGuid: string,
  repoName: string,
  networkId: unknown,
  repoConfig: RepoEntryConfig | undefined
): Record<string, unknown> {
  const repoEntry: Record<string, unknown> = {
    guid: repoGuid,
    name: repoName,
  };
  if (networkId !== undefined && networkId !== '' && networkId !== 0) {
    repoEntry.network_id = typeof networkId === 'number' ? networkId : Number(networkId);
  }
  if (repoConfig?.secretFiles && repoConfig.secretFiles.length > 0) {
    repoEntry.secret_files = repoConfig.secretFiles;
  }
  return repoEntry;
}

/** Build repository entries for all repos in config (multi-repo mode). */
function buildAllRepoEntries(
  repositoryConfigs: Record<string, RepoEntryConfig>
): Record<string, unknown> {
  const repositories: Record<string, unknown> = {};
  for (const [name, config] of Object.entries(repositoryConfigs)) {
    const repoEntry: Record<string, unknown> = {
      guid: config.guid,
      name,
    };
    if (config.networkId !== undefined && config.networkId !== 0) {
      repoEntry.network_id = config.networkId;
    }
    if (config.secretFiles && config.secretFiles.length > 0) {
      repoEntry.secret_files = config.secretFiles;
    }
    repositories[name] = repoEntry;
  }
  return repositories;
}

/**
 * `repoGuid` is the vault's `task.repository`; `repoName` is the friendly name the caller passed, carried as `task.repo_name` and the entry's `name`.
 */
export function buildRepositories(
  params: Record<string, unknown>,
  repositoryConfigs?: Record<string, RepoEntryConfig>,
  judgedKey?: string,
  functionName?: string,
  elsewhere?: boolean
): { repoGuid: string; repoName: string; repositories: Record<string, unknown> } {
  const repoRef = (params.repository ?? '') as string;

  if (repoRef) {
    const repoConfig = findRepoConfig(repoRef, repositoryConfigs, judgedKey);
    const repoGuid = resolveRepoGuid(repoRef, params, repoConfig);
    const repoName = repoConfig?.name ?? repoRef;
    const networkId = networkIdFor(params, repoConfig, functionName, elsewhere);
    return {
      repoGuid,
      repoName,
      repositories: {
        [repoGuid]: buildSingleRepoEntry(repoGuid, repoName, networkId, repoConfig),
      },
    };
  }

  if (repositoryConfigs) {
    return { repoGuid: '', repoName: '', repositories: buildAllRepoEntries(repositoryConfigs) };
  }

  return { repoGuid: '', repoName: '', repositories: {} };
}
