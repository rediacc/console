/**
 * Unified SSH connection details service.
 * Consolidates vault extraction and environment building for term, vscode, and sync commands.
 */

import { DEFAULTS, NETWORK_DEFAULTS } from '@rediacc/shared/config';
import { repoDockerSocketPath } from '@rediacc/shared/config/runtime-paths';
import { t } from '../../i18n/index.js';
import { repoTagFromName } from '../../remote/repository/index.js';
import { debugLog } from '../../utils/debug.js';
import { getStateProvider } from '../state.js';

export interface ConnectionDetails {
  host: string;
  user: string;
  port: number;
  privateKey: string;
  known_hosts: string;
  datastore: string;
  universalUser: string;
  environment?: Record<string, string>;
  workingDirectory?: string;
  repositoryPath?: string;
  networkId?: string;
  repositoryGuid?: string;
  /** True when privateKey is the repository's own: the machine confines every session of it to the repository. */
  ownKey?: boolean;
  /**
   * Kubernetes namespace to pin the kubectl current-context to for a
   * `--cluster -r <repo>` session (design D14). Set by
   * applyClusterConnectionContext; consumed by the term/vscode preambles to run
   * `kubectl config set-context --current --namespace=<ns>`.
   */
  kubeNamespace?: string;
}

interface BaseConnectionInfo {
  host: string;
  port: number;
  privateKey: string;
  knownHosts: string;
  datastore: string;
  universalUser: string;
  sshUser: string;
}

function extractBaseConnectionInfo(
  machineVault: Record<string, unknown>,
  teamVault: Record<string, unknown>,
  machineName: string,
  teamName: string
): BaseConnectionInfo {
  const host = (machineVault.ip ?? machineVault.host) as string | undefined;
  const port = (machineVault.port ?? DEFAULTS.SSH.PORT) as number;
  const privateKey = (teamVault.SSH_PRIVATE_KEY ?? teamVault.sshPrivateKey) as string | undefined;
  const knownHosts = (machineVault.known_hosts ?? '') as string;
  const datastore = (machineVault.datastore ?? NETWORK_DEFAULTS.DATASTORE_PATH) as string;
  const universalUser = (machineVault.universalUser ??
    DEFAULTS.REPOSITORY.UNIVERSAL_USER) as string;
  const sshUser = (machineVault.user ?? universalUser) as string;

  if (!host) {
    throw new Error(t('errors.ssh.noIpAddress', { machine: machineName }));
  }
  if (!privateKey) {
    throw new Error(t('errors.ssh.noPrivateKey', { team: teamName }));
  }
  if (!knownHosts) {
    throw new Error(t('errors.ssh.noHostKey', { machine: machineName }));
  }

  return { host, port, privateKey, knownHosts, datastore, universalUser, sshUser };
}

function buildRepositoryEnvFromVault(
  teamName: string,
  machineName: string,
  repositoryName: string,
  machineVault: Record<string, unknown>,
  repoVault: Record<string, unknown>,
  datastore: string,
  universalUser: string
): {
  environment: Record<string, string>;
  workingDirectory: string;
  repositoryPath: string;
  networkId: string;
  repositoryGuid: string;
} {
  const repositoryPath = (repoVault.path ?? `/home/${repositoryName}`) as string;
  const networkId = (repoVault.networkId ?? '') as string;
  const repositoryGuid = (repoVault.repositoryGuid ?? '') as string;
  const networkMode = (repoVault.networkMode ??
    machineVault.networkMode ??
    DEFAULTS.REPOSITORY.NETWORK_MODE) as string;
  // For fork composite names like "gitlab:1", derive the tag from the suffix so REDIACC_REPO_TAG matches what renet writes into .envrc on the machine.
  const tag = (repoVault.tag ?? repoTagFromName(repositoryName, DEFAULTS.REPOSITORY.TAG)) as string;
  const immovable = repoVault.immovable ? 'true' : 'false';
  const workingDirectory = (repoVault.workingDirectory ?? repositoryPath) as string;

  // A repo session without a network id has no daemon of its own; it fails here instead of falling back to the host's system Docker socket.
  const vaultSocket = (machineVault.dockerSocket ?? '') as string;
  if (vaultSocket === '' && networkId === '') {
    throw new Error(t('errors.ssh.noNetworkId', { repository: repositoryName }));
  }
  const dockerSocket = vaultSocket === '' ? repoDockerSocketPath(networkId) : vaultSocket;
  const dockerHost = (machineVault.dockerHost ?? `unix://${dockerSocket}`) as string;

  const environment: Record<string, string> = {
    REDIACC_TEAM: teamName,
    REDIACC_MACHINE: machineName,
    REDIACC_REPOSITORY: repositoryName,
    REDIACC_WORKING_DIR: workingDirectory,
    REDIACC_NETWORK_ID: networkId,
    REDIACC_NETWORK_MODE: networkMode,
    REDIACC_REPO_TAG: tag,
    REDIACC_DATASTORE_PATH: datastore,
    REDIACC_DATASTORE_USER: universalUser,
    REDIACC_IMMOVABLE: immovable,
    DOCKER_DATA: `${datastore}${repositoryPath}`,
    DOCKER_HOST: dockerHost,
    DOCKER_SOCKET: dockerSocket,
    UNIVERSAL_USER_ID: (machineVault.universalUserId ??
      DEFAULTS.REPOSITORY.UNIVERSAL_USER_ID) as string,
    ...(typeof repoVault.environment === 'object' && repoVault.environment !== null
      ? (repoVault.environment as Record<string, string>)
      : {}),
  };

  return { environment, workingDirectory, repositoryPath, networkId, repositoryGuid };
}

function buildMachineEnvFromVault(
  teamName: string,
  machineName: string,
  datastore: string,
  universalUser: string
): { environment: Record<string, string>; workingDirectory: string } {
  return {
    environment: {
      REDIACC_TEAM: teamName,
      REDIACC_MACHINE: machineName,
      REDIACC_DATASTORE_PATH: datastore,
      REDIACC_DATASTORE_USER: universalUser,
    },
    workingDirectory: datastore,
  };
}

/**
 * Everything a session on a machine needs. `withMachineKey` leaves a repository's own key out: that key opens the mount of the repository and nothing else, which one in a cluster does not have.
 */
export async function getSSHConnectionDetails(
  teamName: string,
  machineName: string,
  repositoryName?: string,
  { withMachineKey = false }: { withMachineKey?: boolean } = {}
): Promise<ConnectionDetails> {
  debugLog(
    `Getting SSH connection details for team=${teamName}, machine=${machineName}, repository=${repositoryName ?? '(none)'}`
  );

  const provider = getStateProvider();
  const vaults = await provider.vaults.getConnectionVaults(teamName, machineName, repositoryName);
  const { machineVault, teamVault } = vaults;

  debugLog(`Machine vault fields: ${Object.keys(machineVault).join(', ') || '(empty)'}`);
  debugLog(`Team vault fields: ${Object.keys(teamVault).join(', ') || '(empty)'}`);

  const baseInfo = extractBaseConnectionInfo(machineVault, teamVault, machineName, teamName);

  let envData: {
    environment: Record<string, string>;
    workingDirectory: string;
    repositoryPath?: string;
    networkId?: string;
    repositoryGuid?: string;
  };

  if (repositoryName) {
    debugLog(`Using repository vault for: ${repositoryName}`);
    const repoVault = vaults.repositoryVault ?? {};
    debugLog(`Repository vault fields: ${Object.keys(repoVault).join(', ') || '(empty)'}`);

    envData = buildRepositoryEnvFromVault(
      teamName,
      machineName,
      repositoryName,
      machineVault,
      repoVault,
      baseInfo.datastore,
      baseInfo.universalUser
    );
    debugLog(`Working directory: ${envData.workingDirectory}`);
  } else {
    debugLog('Machine-only connection (no repository specified)');
    envData = buildMachineEnvFromVault(
      teamName,
      machineName,
      baseInfo.datastore,
      baseInfo.universalUser
    );
    debugLog(`Working directory set to datastore: ${envData.workingDirectory}`);
  }

  debugLog(
    `Final connection: ${baseInfo.sshUser}@${baseInfo.host}:${baseInfo.port}, workingDirectory=${envData.workingDirectory}`
  );
  debugLog(`Environment variables count: ${Object.keys(envData.environment).length}`);

  // Use per-repo SSH key if available (enables server-side sandbox via authorized_keys command=).
  // Falls back to team key for repos without per-repo keys.
  let privateKey = baseInfo.privateKey;
  let ownKey = false;
  if (repositoryName && !withMachineKey) {
    // Dynamic import to avoid circular dependency
    const { configService } = await import('../config/config-resources.js');
    const repoConfig = await configService.getRepository(repositoryName);
    if (repoConfig?.sshPrivateKey) {
      privateKey = repoConfig.sshPrivateKey;
      ownKey = true;
      debugLog(`Using per-repo SSH key for ${repositoryName}`);
    }
  }

  return {
    host: baseInfo.host,
    user: baseInfo.sshUser,
    port: baseInfo.port,
    privateKey,
    ownKey,
    known_hosts: baseInfo.knownHosts,
    datastore: baseInfo.datastore,
    universalUser: baseInfo.universalUser,
    environment: envData.environment,
    workingDirectory: envData.workingDirectory,
    repositoryPath: envData.repositoryPath,
    networkId: envData.networkId,
    repositoryGuid: envData.repositoryGuid,
  };
}
