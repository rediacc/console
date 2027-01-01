import { repoDockerSocketFallbackShell } from '@rediacc/shared/config/runtime-paths';
import { Command } from 'commander';
import { t } from '../i18n/index.js';
import { generateSetupCommand, generateSourceCommand } from '../remote/repository/index.js';
import { SSHConnection, spawnSSH, testSSHConnectivity } from '../remote/ssh/index.js';
import { exitTrapShell, newExitMarker, waitForSessionEnd } from '../remote/ssh/session-exit.js';
import { sweepStaleTermTempFiles } from '../remote/utils/stale-temp.js';
import {
  applyClusterConnectionContext,
  namespaceOfApp,
} from '../services/cluster/cluster-target.js';
import { configService } from '../services/config/config-resources.js';
import { auditService } from '../services/core/audit.js';
import { writeStderr } from '../services/core/request-context.js';
import {
  type ConnectionDetails,
  getSSHConnectionDetails,
} from '../services/machine/ssh-connection.js';
import { acquireRemoteRenet, readSSHKey } from '../services/renet/renet-execution.js';
import { requireRepoKey } from '../services/repo/repo-key.js';
import { placeRepoKey } from '../services/repo/repo-key-deployment.js';
import { assertRepoMountedOnMachine } from '../services/repo/repo-mount-check.js';
import {
  assertNotDedicatedWrapper,
  isAgentEnvironment,
  isLegitimateWildcardOverride,
} from '../utils/agent-guard.js';
import { assertCommandNotBlank } from '../utils/command-blank.js';
import { CMD } from '../utils/command-policy.js';
import { debugLog } from '../utils/debug.js';
import { handleError, ValidationError } from '../utils/errors.js';
import {
  detectDirectRenetCommand,
  detectDockerComposeCommand,
  detectFileWriteCommand,
  detectRepoContextCommand,
} from '../utils/repo-context-guard.js';
import { type ConnectTarget, resolveConnectTarget } from '../utils/repo-target.js';
import {
  consumeStagedSecrets,
  parseStagedSecretsDir,
  STAGE_SECRETS_COMMAND,
  secretExportScript,
  splitSecretEnv,
} from '../utils/secret-env.js';
import { shellQuote } from '../utils/shell-quote.js';
import { withSpinner } from '../utils/spinner.js';
import { enforceConnectTarget, sayMachineShell } from './connect-gate.js';
import { launchExternalTerminal, reportExternalLaunchFailure } from './term-external.js';
import { createStderrTail, sshExitError } from './term-ssh-exit.js';

/**
 * `term connect <target>` (spec/03 §5.8). The target is a place (machine shell)
 * or a repo ref (repo shell); everything else the command needs is derived from
 * it. The container side door (`--container`, `--container-action`,
 * `--log-lines`, `--follow`) is retired in favour of `repo logs` / `repo exec`,
 * and `-t/--team` is dead vocabulary.
 */
export interface TermConnectOptions {
  /** Run one command instead of an interactive shell; the exit code passes through. */
  command?: string;
  /** Force an external terminal window. */
  external?: boolean;
}

/** `export K='v'; ` for each non-secret variable of the connection environment. */
function buildExports(environment?: Record<string, string>): string {
  const { plain } = splitSecretEnv(environment);
  return Object.entries(plain)
    .map(([key, value]) => `export ${key}=${shellQuote(String(value))}; `)
    .join('');
}

/**
 * The shell prefix that sets up a remote session: the non-secret environment,
 * the kube namespace pin and the working directory. Secret values
 * (`REDIACC_SECRET_*`) are left out; they are staged on the machine
 * (stageSessionSecrets) and loaded by the session, never carried in this text,
 * which lands in the local ssh argv, an external terminal's argv and the
 * remote `ps`.
 */
export function buildEnvPrefix(connectionDetails?: ConnectionDetails): string {
  const parts: string[] = [];

  const exports = buildExports(connectionDetails?.environment);
  if (exports) parts.push(exports.slice(0, -2));

  // A daemon still on the flat socket layout (an older renet, or one not restarted since renet moved) keeps the session working.
  const socketFallback = repoDockerSocketFallbackShell(connectionDetails?.environment ?? {});
  if (socketFallback) parts.push(socketFallback);

  // Pin the kubectl current-context to the repo's namespace for a cluster-placed repo session (the k8s analog of the repo `cd` below). KUBECONFIG is already
  // exported by the loop, so this runs against the cluster's kubeconfig; the
  // `|| true` keeps a shell open even if kubectl is momentarily unavailable.
  if (connectionDetails?.kubeNamespace) {
    parts.push(
      `kubectl config set-context --current --namespace=${shellQuote(connectionDetails.kubeNamespace)} >/dev/null 2>&1 || true`
    );
  }

  if (connectionDetails?.workingDirectory) {
    parts.push(`cd ${shellQuote(connectionDetails.workingDirectory)} 2>/dev/null`);
  }

  return parts.length > 0 ? `${parts.join('; ')}; ` : '';
}

/** Runs one non-interactive remote command with `input` on its stdin; resolves its exit code and stdout. */
export type StagingRunner = (
  remoteCommand: string,
  input: string
) => Promise<{ code: number | null; stdout: string }>;

/**
 * Stage the session's secrets on the machine (see utils/secret-env.ts) and
 * return the shell prefix that loads them, or '' when there are none. The
 * staging call carries the session's non-secret exports too, so the sandbox
 * gateway resolves the same repo sandbox for both connections. A secret whose
 * name cannot be exported is skipped with a warning naming it.
 */
export async function stageSessionSecrets(
  connectionDetails: ConnectionDetails,
  run: StagingRunner,
  warn: (message: string) => void
): Promise<string> {
  const { secrets } = splitSecretEnv(connectionDetails.environment);
  const script = secretExportScript(secrets, (name) =>
    warn(t('warnings.secretNameSkipped', { name }))
  );
  if (!script) return '';
  const result = await run(
    `${buildExports(connectionDetails.environment)}${STAGE_SECRETS_COMMAND}`,
    script
  );
  const dir = result.code === 0 ? parseStagedSecretsDir(result.stdout) : undefined;
  if (!dir) {
    throw new Error(t('errors.term.secretStagingFailed', { code: String(result.code) }));
  }
  return consumeStagedSecrets(dir);
}

/**
 * The staging runner over a term session's SSH connection: the same options
 * without a TTY (a remote pty would echo and rewrite the bytes on stdin).
 */
function sshStagingRunner(sshConnection: SSHConnection, destination: string): StagingRunner {
  const options = [...sshConnection.sshOptions.filter((opt) => opt !== '-tt'), '-T'];
  return (remoteCommand, input) =>
    new Promise((resolve, reject) => {
      const child = spawnSSH(destination, options, remoteCommand, {
        env: process.env,
        stdio: 'pipe',
        agentSocketPath: sshConnection.agentSocketPath,
      });
      let stdout = '';
      child.stdout?.on('data', (d: Buffer) => {
        stdout += d.toString();
      });
      child.stderr?.on('data', (d: Buffer) => {
        debugLog(`secret staging: ${d.toString().trim()}`);
      });
      child.stdin?.on('error', () => {
        // An early exit closes the pipe; the exit code reports the failure.
      });
      child.stdin?.end(input);
      child.on('close', (code: number | null) => resolve({ code, stdout }));
      child.on('error', reject);
    });
}

// Sandbox is enforced server-side via ForceCommand in authorized_keys. The CLI just sends the raw command, sandbox-gateway on the remote reads REDIACC_REPOSITORY from env and applies Landlock + OverlayFS.

export function buildRemoteCommand(
  options: TermConnectOptions,
  connectionDetails: ConnectionDetails,
  secretsPrefix = '',
  exitMarker?: string
): string {
  const envPrefix = `${secretsPrefix}${buildEnvPrefix(connectionDetails)}`;
  const ensureBashSetup = generateSetupCommand();
  const sourceCmd = generateSourceCommand();
  const userCmd = options.command;

  // --rcfile sources ~/.bashrc first, then our functions, so PS1 isn't overridden
  const rcfile = `--rcfile <(echo "source ~/.bashrc 2>/dev/null; ${sourceCmd}")`;

  if (userCmd) {
    // `;`, not `&&`: sourceCmd already ends in `|| true`, and `&&` made the user's first command part of one AND-list with it, so `X & Y` backgrounded `source … || true && X` as a SUBSHELL that kept the channel's stdout and stderr and waited on X, and the ssh channel never closed (vm:check I1.8, 2026-10-24).
    // The EXIT trap reports the command's own exit on stderr, so the session ends with it even while a child it started still holds the channel (remote/ssh/session-exit.ts).
    const exitTrap = exitMarker ? `${exitTrapShell(exitMarker)}; ` : '';
    return `${envPrefix}${ensureBashSetup}; ${sourceCmd}; ${exitTrap}${userCmd}`;
  }
  return `${envPrefix}${ensureBashSetup}; exec bash ${rcfile}`;
}

async function validateAndGetConnectionDetails(opts: {
  machine: string;
  repository?: string;
  quiet?: boolean;
}): Promise<ConnectionDetails> {
  const connectionDetails = opts.quiet
    ? await getSSHConnectionDetails('', opts.machine, opts.repository)
    : await withSpinner(t('commands.term.fetchingDetails'), () =>
        getSSHConnectionDetails('', opts.machine, opts.repository)
      );

  const connectivityResult = opts.quiet
    ? await testSSHConnectivity(connectionDetails.host, connectionDetails.port, 10000)
    : await withSpinner(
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

  return connectionDetails;
}

function enforceDirectRenetGuard(command: string): void {
  const match = detectDirectRenetCommand(command);
  if (!match) return;
  if (isAgentEnvironment() && !isLegitimateWildcardOverride()) {
    throw new ValidationError(
      `Direct "${match.renetCommand}" is not allowed in agent mode.\n\nRun "${match.cliHelpCommand}" to see available CLI commands.`
    );
  }
  writeStderr(
    `\x1b[33mWarning:\x1b[0m Running "${match.renetCommand}" directly bypasses CLI orchestration.\nRun "${match.cliHelpCommand}" to see available CLI commands.\n`
  );
}

function enforceFileWriteGuard(command: string): void {
  const match = detectFileWriteCommand(command);
  if (!match) return;
  if (isAgentEnvironment()) {
    throw new ValidationError(t('errors.term.fileWriteDetected', { detected: match.label }));
  }
  writeStderr(
    `\x1b[33mHint:\x1b[0m Detected file write pattern (${match.label}). ` +
      `For file transfer, consider: rdc repo sync upload <ref> --local FILE --remote PATH\n`
  );
}

/**
 * The gate (spec §4.7): the repo form is class B (grandGuard on the addressed
 * repo), the machine form is class A plus the agent machine-access check. A
 * cluster-placed repo is judged as both, since its session is a shell of the machine (connect-gate.ts); the target resolver
 * derives it from config; the retired `--cluster -r <namespace>` form could not
 * be repo-gated, since its `-r` was a bare namespace string.
 */
async function enforceTermPolicy(
  options: TermConnectOptions,
  target: ConnectTarget
): Promise<void> {
  if (options.command && detectDockerComposeCommand(options.command)) {
    throw new ValidationError(t('errors.term.dockerComposeForbidden'));
  }

  if (options.command && target.kind === 'place') {
    const match = detectRepoContextCommand(options.command);
    if (match) {
      throw new ValidationError(
        t('errors.term.repoContextRequired', {
          detected: match.label,
          machine: target.machineName,
          command: options.command,
        })
      );
    }
  }

  if (options.command) {
    enforceDirectRenetGuard(options.command);
    enforceFileWriteGuard(options.command);
    // The -c command runs in a shell on the machine (a repo shell, or the machine shell of a place target), not in a container, so it is judged in the repo context.
    assertNotDedicatedWrapper(options.command, 'repo');
  }

  await enforceConnectTarget(CMD.TERM_CONNECT, target);
}

function shouldUseExternalTerminal(options: TermConnectOptions): boolean {
  const isTTY = process.stdin.isTTY && process.stdout.isTTY;
  return options.command ? options.external === true : (options.external ?? !isTTY);
}

async function executeSSH(
  sshConnection: SSHConnection,
  destination: string,
  remoteCommand: string | undefined,
  title: string,
  connectionDetails: ConnectionDetails,
  useExternal: boolean,
  quiet: boolean,
  machineName: string,
  /** `--external` was passed: a failed launch refuses instead of going inline. */
  externalRequired: boolean,
  /** The inline form of a `-c` command: the same command carrying the exit trap, and its marker. */
  inline?: { remoteCommand: string; exitMarker: string }
): Promise<void> {
  if (!useExternal) {
    await runInlineSSH(
      sshConnection,
      destination,
      inline?.remoteCommand ?? remoteCommand,
      title,
      connectionDetails,
      quiet,
      machineName,
      inline?.exitMarker
    );
    return;
  }

  try {
    await launchExternalTerminal(
      sshConnection,
      destination,
      remoteCommand,
      title,
      connectionDetails
    );
  } catch (error) {
    reportExternalLaunchFailure(error, externalRequired);
    await runInlineSSH(
      sshConnection,
      destination,
      inline?.remoteCommand ?? remoteCommand,
      title,
      connectionDetails,
      quiet,
      machineName,
      inline?.exitMarker
    );
  }
}

// Determines client-side output suppression and remote-TTY allocation for a connectTerminal invocation.
//
// - quietOutput: skip the spinners and the "Connecting to..." stderr line so `term connect <target> -c "..."` keeps stdout clean for the command's own output. - noTTY: disable ssh -tt. The remote sandbox banner is gated by `[ -t 1 ]`, and ssh prints "Connection to HOST closed." only when -t allocated a PTY, so a one-shot command must not allocate one. The container side door was
//   the only case that needed a PTY for a `-c` invocation (docker exec -it);
// it is retired, so one-shot and no-TTY now coincide exactly.
export function resolveTermOutputMode(opts: TermConnectOptions): {
  quietOutput: boolean;
  noTTY: boolean;
} {
  const oneShot = !!opts.command;
  return { quietOutput: oneShot, noTTY: oneShot };
}

/**
 * Split a resolved target into the two roles the connection layer keeps apart:
 * a docker repo (mount check, per-repo key, DOCKER_HOST + working dir) and a
 * kubernetes namespace (KUBECONFIG + a kubectl context pin). A repo has exactly
 * one of them, decided by whether its datastore lives in a cluster.
 */
function splitTargetRoles(target: ConnectTarget): {
  dockerRepo?: string;
  kubeNamespace?: string;
  sessionScope?: string;
} {
  if (target.kind !== 'repo') return {};
  return {
    ...(target.kubeCluster === undefined && { dockerRepo: target.repoKey }),
    ...(target.kubeCluster !== undefined && { kubeNamespace: target.repoKey }),
    sessionScope: target.repoKey,
  };
}

async function connectTerminal(targetRef: string, options: TermConnectOptions): Promise<void> {
  assertCommandNotBlank(options);
  const startTime = Date.now();
  sweepStaleTermTempFiles();

  const target = await resolveConnectTarget(targetRef, { readOnly: true });
  await enforceTermPolicy(options, target);

  const { dockerRepo, kubeNamespace, sessionScope } = splitTargetRoles(target);
  const { quietOutput, noTTY } = resolveTermOutputMode(options);
  const machineName = target.machineName;
  if (dockerRepo) await requireRepoKey(dockerRepo, machineName);
  sayMachineShell(target);

  const connectionDetails = await validateAndGetConnectionDetails({
    machine: machineName,
    repository: dockerRepo,
    quiet: quietOutput,
  });

  if (target.kubeCluster) {
    applyClusterConnectionContext(
      connectionDetails,
      target.kubeCluster,
      kubeNamespace && (await namespaceOfApp(kubeNamespace))
    );
  }

  const localConfig = await configService.getLocalConfig();
  const machine = localConfig.machines[machineName];
  if (!machine) {
    throw new Error(`Machine "${machineName}" not found in local config`);
  }
  const sshPrivateKey =
    localConfig.sshPrivateKey ?? (await readSSHKey(localConfig.ssh.privateKeyPath));
  await acquireRemoteRenet('read-only', localConfig, machine, sshPrivateKey, { machineName });

  if (dockerRepo) {
    const repoConfig = await configService.getRepository(dockerRepo);
    if (repoConfig) {
      await assertRepoMountedOnMachine(dockerRepo, repoConfig.repositoryGuid, machineName);
    }
    await placeRepoKey(dockerRepo, machineName);
  }

  const sshConnection = new SSHConnection(
    connectionDetails.privateKey,
    connectionDetails.known_hosts,
    {
      host: connectionDetails.host,
      port: connectionDetails.port,
      forceTTY: !noTTY,
      onlyThisKey: connectionDetails.ownKey,
    }
  );

  let success = true;
  let error: string | undefined;
  try {
    await sshConnection.setup();

    // The label is the cluster for a k8s target and the machine otherwise; the
    // scope is the repo key, absent for a plain machine shell.
    const title = sessionScope
      ? `Rediacc - ${target.label}/${sessionScope}`
      : `Rediacc - ${target.label}`;

    const destination = `${connectionDetails.user}@${connectionDetails.host}`;
    const secretsPrefix = await stageSessionSecrets(
      connectionDetails,
      sshStagingRunner(sshConnection, destination),
      (message) => writeStderr(`\x1b[33mWarning:\x1b[0m ${message}\n`)
    );
    const remoteCommand = buildRemoteCommand(options, connectionDetails, secretsPrefix);
    // Only the inline session reads the exit marker; an external terminal would show it.
    const exitMarker = options.command ? newExitMarker() : undefined;
    const inline = exitMarker
      ? {
          remoteCommand: buildRemoteCommand(options, connectionDetails, secretsPrefix, exitMarker),
          exitMarker,
        }
      : undefined;

    await executeSSH(
      sshConnection,
      destination,
      remoteCommand,
      title,
      connectionDetails,
      shouldUseExternalTerminal(options),
      quietOutput,
      machineName,
      options.external === true,
      inline
    );
  } catch (err) {
    success = false;
    error = err instanceof Error ? err.message : String(err);
    throw err;
  } finally {
    await sshConnection.cleanup();
    auditService.recordOperation({
      functionName: 'term_connect',
      machineName,
      repoName: sessionScope,
      success,
      exitCode: success ? 0 : 1,
      durationMs: Date.now() - startTime,
      error,
    });
  }
}

async function runInlineSSH(
  sshConnection: SSHConnection,
  destination: string,
  remoteCommand: string | undefined,
  title: string,
  connectionDetails: ConnectionDetails,
  quiet: boolean,
  machineName: string,
  exitMarker?: string
): Promise<void> {
  if (!quiet) {
    // Progress message on stderr, keeps stdout reserved for command output when -c piping is in play, matching the Unix convention used by ssh's own progress / banner messages.
    writeStderr(`${t('commands.term.connectingTo', { title })}\n`);
  }

  // stderr is piped rather than inherited so its tail can explain a failure and the exit marker can be read off it; every other chunk is still teed to the terminal as it arrives.
  const child = spawnSSH(destination, sshConnection.sshOptions, remoteCommand, {
    env: { ...process.env, ...splitSecretEnv(connectionDetails.environment).plain },
    stdio: ['inherit', 'inherit', 'pipe'],
    agentSocketPath: sshConnection.agentSocketPath,
  });

  const stderrTail = createStderrTail();
  const { code, forced } = await waitForSessionEnd(child, {
    marker: exitMarker,
    onStderr: (text) => {
      writeStderr(text);
      stderrTail.add(text);
    },
  });
  if (forced) debugLog('term: the command exited while a child kept the channel open; ssh ended');
  if (code === 0 || code === null) return;
  throw sshExitError(code, stderrTail.read(), machineName, exitMarker !== undefined);
}

/**
 * Registers the term commands
 */
export function registerTermCommands(program: Command): void {
  const term = program
    .command('term')
    .summary(t('commands.term.descriptionShort'))
    .description(t('commands.term.description'));

  term.addHelpText(
    'after',
    `
${t('help.examples')}
  $ rdc term connect server-1                     ${t('help.term.machine')}
  $ rdc term connect my-app                       ${t('help.term.repo')}
  $ rdc term connect my-app:test                  ${t('help.term.fork')}
  $ rdc term connect server-1 -c "uptime"         ${t('help.term.command')}
  $ rdc term connect prod                         ${t('help.term.cluster')}

  ${t('help.term.collisionHint')}
  ${t('help.term.syncHint')}
`
  );

  term
    .command('connect')
    .summary(t('commands.term.connect.descriptionShort'))
    .description(t('commands.term.connect.description'))
    .argument('<target>', t('options.connectTarget'))
    .option('-c, --command <cmd>', t('options.command'))
    .option('--external', t('options.external'))
    .action(async (target: string, options: TermConnectOptions) => {
      try {
        await connectTerminal(target, options);
      } catch (error) {
        handleError(error);
      }
    });
}
