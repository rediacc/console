import type {
  ContainerInfo,
  ListResult,
} from '@rediacc/shared/renet-contract/data/list-types.generated';
import { getContainers } from '@rediacc/shared/renet-contract/data/list-types.generated';
import { isValidGuid } from '@rediacc/shared/validation';
import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { testSSHConnectivity } from '../remote/ssh/index.js';
import { configService } from '../services/config/config-resources.js';
import { isForkConfig } from '../services/config/grand-tag.js';
import { outputService } from '../services/core/output.js';
import { writeStderr } from '../services/core/request-context.js';
import { fetchMachineStatus } from '../services/machine/machine-status.js';
import { getSSHConnectionDetails } from '../services/machine/ssh-connection.js';
import { acquireRemoteRenet, readSSHKey } from '../services/renet/renet-execution.js';
import { openRepoKey } from '../services/repo/repo-key-deployment.js';
import { assertRepoMountedOnMachine } from '../services/repo/repo-mount-check.js';
import { openRepoTunnel } from '../services/repo/repo-ssh-tunnel.js';
import { stateMismatch } from '../utils/cli-exit-error.js';
import { handleError, ValidationError } from '../utils/errors.js';
import { resolveRepoRef } from '../utils/repo-target.js';
import { withSpinner } from '../utils/spinner.js';

interface TunnelOptions {
  container?: string;
  port?: string;
  local?: string;
  urlOnly?: boolean;
}

interface TunnelTarget {
  containerName: string;
  remoteIP: string;
  remotePort: number;
  localPort: number;
}

/** The app of the tunnel: its key in the config, and the name as it was typed. */
interface TunnelApp {
  typed: string;
  key: string;
  guid: string;
}

/**
 * The running containers of one app. renet says of which one a container is by its GUID, and then nothing else counts: a bare name and
 * a fork under `latest` read the same. A name decides only for a container that comes with none.
 */
function runningOf(
  { typed, key, guid }: TunnelApp,
  all: readonly ContainerInfo[]
): ContainerInfo[] {
  // A fork's name can come with its tag twice ("shop:qa:qa").
  const names = new Set([typed, key, `${key}:${key.split(':')[1]}`]);
  return all.filter(({ repository, state }) => {
    if (state !== 'running') return false;
    return isValidGuid(repository) ? repository === guid : names.has(repository);
  });
}

/** Refuse a tunnel to an app that does not run. Where it is an original and forks of it run, each is named with its own command. */
async function nothingRuns(
  app: TunnelApp,
  all: readonly ContainerInfo[],
  options: TunnelOptions
): Promise<Error> {
  const said = t('commands.repo.tunnel.noContainers', { repository: app.typed });
  const family = app.key.split(':')[0];
  const entries = await configService.listRepositories();
  const own = entries.find(({ name }) => name === app.key);
  if (!own || isForkConfig(own.config)) return new Error(said);
  const forks = entries.flatMap(({ name, config }) => {
    if (name.split(':')[0] !== family || !isForkConfig(config)) return [];
    const running = runningOf({ typed: name, key: name, guid: config.repositoryGuid }, all);
    return running.length > 0 ? [{ name, running }] : [];
  });
  if (forks.length === 0) return new Error(said);
  return stateMismatch(said, {
    next: {
      summary: t('commands.repo.tunnel.forksRun', { repository: app.key }),
      options: forks.map(({ name, running }) => ({
        description: t('commands.repo.tunnel.toFork', { name }),
        run: `rdc repo tunnel ${name}${typedAgain(options, running)}`,
      })),
    },
  });
}

/** The options as they were typed. The container only where the fork has one of that name. */
function typedAgain({ container, port, local, urlOnly }: TunnelOptions, running: ContainerInfo[]) {
  return [
    ...(container && running.some(({ name }) => name === container) ? [` -c ${container}`] : []),
    ...(port ? [` --port ${port}`] : []),
    ...(local ? [` --local ${local}`] : []),
    ...(urlOnly ? [' --url-only'] : []),
  ].join('');
}

/**
 * Select a single container from the list by name, or auto-select if only one.
 */
function selectContainer(
  repoContainers: ContainerInfo[],
  repoName: string,
  containerName?: string
): ContainerInfo {
  if (containerName) {
    const found = repoContainers.find((c) => c.name === containerName);
    if (!found) {
      throw new Error(
        t('commands.repo.tunnel.containerNotFound', {
          name: containerName,
          repository: repoName,
        })
      );
    }
    return found;
  }
  if (repoContainers.length === 1) {
    return repoContainers[0];
  }
  const list = repoContainers.map((c) => `  - ${c.name}`).join('\n');
  throw new Error(t('commands.repo.tunnel.multipleContainers', { list }));
}

/**
 * Resolve the remote port from labels, exposed ports, or explicit option.
 */
function resolvePort(container: ContainerInfo, portOption?: string): number {
  if (portOption) {
    return Number.parseInt(portOption, 10);
  }
  const servicePort = container.labels?.['rediacc.service_port'];
  if (servicePort) {
    return Number.parseInt(servicePort, 10);
  }
  const exposedPorts = container.exposed_ports ?? [];
  if (exposedPorts.length === 1) {
    return Number.parseInt(exposedPorts[0].port, 10);
  }
  if (exposedPorts.length === 0) {
    throw new Error(t('commands.repo.tunnel.noPorts', { container: container.name }));
  }
  const list = exposedPorts.map((p) => `  - ${p.port}/${p.protocol}`).join('\n');
  throw new Error(t('commands.repo.tunnel.multiplePorts', { container: container.name, list }));
}

/**
 * Resolve which container and port to tunnel to.
 * Auto-detects container (if only one running) and port (if only one exposed).
 */
async function resolveContainerTarget(
  listResult: ListResult,
  app: TunnelApp,
  options: TunnelOptions
): Promise<TunnelTarget> {
  const all = getContainers(listResult);
  const repoContainers = runningOf(app, all);
  if (repoContainers.length === 0) throw await nothingRuns(app, all, options);

  const container = selectContainer(repoContainers, app.typed, options.container);

  const remoteIP = container.labels?.['rediacc.service_ip'];
  if (!remoteIP) {
    throw new Error(t('commands.repo.tunnel.noServiceIP', { container: container.name }));
  }

  const remotePort = resolvePort(container, options.port);
  const localPort = options.local ? Number.parseInt(options.local, 10) : remotePort;

  return { containerName: container.name, remoteIP, remotePort, localPort };
}

/** The entry that a ref means, read once: its key and its GUID are of the same one. */
async function appOf(typed: string): Promise<TunnelApp> {
  const key = (await configService.getRepositoryKey(typed)) ?? typed;
  const guid = (await configService.getRepository(key))?.repositoryGuid;
  if (guid === undefined) {
    throw new ValidationError(t('commands.repo.tunnel.noContainers', { repository: typed }));
  }
  return { typed, key, guid };
}

async function tunnelConnect(ref: string, options: TunnelOptions): Promise<void> {
  const { repoKey, machineName, kubeCluster } = await resolveRepoRef(ref);
  // Tunnelling uses per-container docker service IPs (rediacc.service_ip labels);
  // there is no kubernetes tunnel in v1, so refuse a cluster-placed repo early.
  if (kubeCluster) {
    throw new ValidationError(t('errors.cluster.dockerOnlyVerb', { verb: 'tunnel' }));
  }

  const repoName = repoKey;
  const teamName = '';

  const app = await appOf(repoName);
  await assertRepoMountedOnMachine(repoName, app.guid, machineName);

  // Fetch container info from remote machine
  const listResult = await withSpinner(
    t('commands.repo.tunnel.fetching', { machine: machineName }),
    () => fetchMachineStatus(machineName, { sections: ['containers'] })
  );

  // Find the target container, IP, and port
  const target = await resolveContainerTarget(listResult, app, options);

  // Get SSH connection details
  const connectionDetails = await withSpinner(t('commands.term.fetchingDetails'), () =>
    getSSHConnectionDetails(teamName, machineName, repoName)
  );

  // Verify SSH connectivity
  const connectivityResult = await withSpinner(
    t('commands.term.testingConnectivity', {
      host: connectionDetails.host,
      port: connectionDetails.port,
    }),
    () => testSSHConnectivity(connectionDetails.host, connectionDetails.port, 10000)
  );
  if (!connectivityResult.success) {
    throw new Error(
      t('errors.term.connectivityFailed', {
        host: connectionDetails.host,
        port: connectionDetails.port,
        error: connectivityResult.error,
      })
    );
  }

  // Check renet (read-only: a tunnel never replaces the machine's binary) and deploy repo key
  const localConfig = await configService.getLocalConfig();
  const machine = localConfig.machines[machineName];
  if (!machine) {
    throw new Error(`Machine "${machineName}" not found in local config`);
  }
  const sshPrivateKey =
    localConfig.sshPrivateKey ?? (await readSSHKey(localConfig.ssh.privateKeyPath));
  await acquireRemoteRenet('read-only', localConfig, machine, sshPrivateKey, { machineName });
  // The session above has its key already, and a port forward opens no shell, so no key is made for it.
  await openRepoKey(repoName, machineName);
  if (!connectionDetails.ownKey) {
    writeStderr(
      `${t('commands.repo.tunnel.machineKey', { repository: app.typed, machine: machineName })}\n`
    );
  }

  // Open the forward over the shared repo-tunnel primitive (port pre-check, ssh -N -L, readiness poll) and hold it until Ctrl+C.
  const tunnel = await openRepoTunnel({
    connectionDetails,
    localPort: target.localPort,
    remoteIP: target.remoteIP,
    remotePort: target.remotePort,
  });

  try {
    if (options.urlOnly) {
      // Machine-readable contract (e.g. browser-scene urlFromCommand): exactly one URL line on stdout, then hold the tunnel.
      outputService.print(`http://localhost:${target.localPort}`);
    } else {
      outputService.print(
        t('commands.repo.tunnel.active', {
          localPort: String(target.localPort),
          container: target.containerName,
          remoteIP: target.remoteIP,
          remotePort: String(target.remotePort),
        })
      );
      outputService.print(t('commands.repo.tunnel.hint'));
    }

    // Graceful shutdown on SIGINT/SIGTERM
    const cleanup = () => {
      tunnel.child.kill('SIGTERM');
    };
    process.on('SIGINT', cleanup);
    process.on('SIGTERM', cleanup);
    try {
      await tunnel.waitUntilExit();
    } finally {
      process.removeListener('SIGINT', cleanup);
      process.removeListener('SIGTERM', cleanup);
    }

    if (!options.urlOnly) {
      outputService.print(t('commands.repo.tunnel.closed'));
    }
  } finally {
    await tunnel.close();
  }
}

export function registerRepoTunnelCommand(repoCommand: Command): void {
  const tunnel = repoCommand
    .command('tunnel')
    .summary(t('commands.repo.tunnel.descriptionShort'))
    .description(t('commands.repo.tunnel.description'));

  tunnel.addHelpText(
    'after',
    `
${t('help.examples')}
  $ rdc repo tunnel sonarqube -c sonarqube-database --port 5432
  $ rdc repo tunnel sonarqube                    # auto-detect container & port
  $ rdc repo tunnel sonarqube --port 5432 --local 15432
`
  );

  // rdc repo tunnel <ref>
  tunnel
    .argument('<ref>', t('options.repoRef'))
    .option('-c, --container <name>', t('commands.repo.tunnel.containerOption'))
    .option('--port <port>', t('commands.repo.tunnel.portOption'))
    .option('--local <port>', t('commands.repo.tunnel.localOption'))
    .option('--url-only', t('commands.repo.tunnel.urlOnlyOption'))
    .action(async (ref: string, options: TunnelOptions) => {
      try {
        await tunnelConnect(ref, options);
      } catch (error) {
        handleError(error);
      }
    });
}
