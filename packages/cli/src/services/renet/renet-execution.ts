/**
 * Shared renet execution utilities.
 * Extracted from local-executor.ts for reuse across the CLI's executors.
 */

import { execSync } from 'node:child_process';
import * as fsSync from 'node:fs';
import * as path from 'node:path';
import { DEFAULTS, NETWORK_DEFAULTS, PROCESS_DEFAULTS } from '@rediacc/shared/config';
import { STATUS_DEFAULTS } from '@rediacc/shared/config/defaults';
import type { RenetFunctionName } from '@rediacc/shared/renet-contract/data/functions.generated';
import { FUNCTION_REQUIREMENTS } from '@rediacc/shared/renet-contract/data/functions.generated';
import type { SFTPClient } from '../../remote/sftp/index.js';
import { passCertificateFor } from '../../remote/utils/sshPassCertificates.js';
import { EXIT_CODES, type MachineConfig } from '../../types/index.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { askConfirm } from '../../utils/prompt.js';
import { StatCheckedCache } from '../../utils/stat-checked-cache.js';
import { isSEA } from '../core/embedded-assets.js';
import { notify } from '../core/notices.js';
import { outputService } from '../core/output.js';
import type { ExtraMachine } from '../executor/types.js';
import { sftpConfigForMachine, withSharedOrPooledSftp } from '../machine/machine-connection.js';
import { previewTouchOption } from '../preview/touch.js';
import { deletedFunction } from '../repo/deleted-contract.js';
import { isSetupVerifiedFresh, recordSetupVerified } from './provision-state.js';
import {
  assertRenetSourceClean,
  gitOut,
  renetSourceState,
  selectRenetUploadBinary,
} from './renet-clean-build.js';
import type { RenetDrift } from './renet-inspect.js';
import { renetProvisioner } from './renet-provisioner.js';
import {
  inExecutor,
  mayInstallFirst,
  mayOfferReplacement,
  type RenetHold,
  renetHold,
  renetMayUpload,
} from './renet-upload-decision.js';
import { buildRepositories, type RepoEntryConfig, withLineage } from './renet-vault-sections.js';

// The SSH key helpers moved to services/machine/ssh-key.ts so the connection pool can read a team key without importing renet. Re-exported here: this module is where the rest of the CLI has always imported them from.
export { readOptionalSSHKey, readSSHKey } from '../machine/ssh-key.js';

/** Setup marker file created by `renet setup` on successful completion */
const SETUP_MARKER_PATH = '/var/lib/rediacc/setup_7111_completed';

/** Cache TTL for setup verification (1 hour) */
const SETUP_CACHE_TTL_MS = 60 * 60 * 1000;

/** In-memory cache: host:port -> timestamp of last successful verification */
const setupCache = new Map<string, number>();

/** Options for renet spawning */
export interface RenetSpawnOptions {
  /** Enable debug output */
  debug?: boolean;
  /** Output as JSON */
  json?: boolean;
  /** Timeout in milliseconds (default: 10 minutes) */
  timeout?: number;
  /** Skip restarting machine-managed services after binary update */
  skipRouterRestart?: boolean;
}

/** PATH lookups (`where`/`which`) already answered this process, by binary name; a miss is never cached, and a hit is re-checked on its file before reuse (StatCheckedCache states what that re-check does and does not prove). */
const pathLookupCache = new StatCheckedCache();

/**
 * Resolve a renet binary path, falling back to PATH lookup if the configured
 * path doesn't exist (e.g. stale config from another OS or worktree).
 */
export function resolveRenetPath(configuredPath: string): string {
  // Absolute path, verify it exists before using it
  if (path.isAbsolute(configuredPath)) {
    try {
      fsSync.accessSync(configuredPath);
      return configuredPath;
    } catch {
      // Fall through to PATH lookup
    }
  }

  // Bare name or missing absolute, resolve via PATH (handles .exe on Windows)
  const cmd = process.platform === 'win32' ? 'where' : 'which';
  const name = path.isAbsolute(configuredPath) ? 'renet' : configuredPath;
  const cached = pathLookupCache.get(name);
  if (cached !== undefined) return cached;
  try {
    const found = execSync(`${cmd} ${name}`, { encoding: 'utf-8' }).trim().split(/\r?\n/)[0];
    // `which`/`where` can exit 0 with no output; an empty answer is a miss and is never cached.
    if (!found) throw new Error('empty PATH lookup');
    pathLookupCache.set(name, found);
    return found;
  } catch {
    throw new Error(
      `Renet binary not found at "${configuredPath}" and not in PATH. ` +
        'Run ./rdc.sh to ensure renet is built, or update config with: rdc config init --renet-path <path>'
    );
  }
}

/**
 * What a caller is allowed to do to the machine's renet.
 *
 * - `'read-only'`: inspect the remote binary and run it as-is. Never uploads,
 *   never repoints `current` or `/usr/bin/renet`, never restarts a service.
 *   Drift is a warning; only a missing binary fails.
 * - `'provision'`: upload the local binary when it differs, activate it and
 *   restart `rediacc-router` (unless opted out).
 *
 * Required at every call site: a default is how every read-only verb once came
 * to replace the production binary. An executor gets `'read-only'` whatever it
 * asks for ({@link inExecutor}), except that an explicit setup puts the first
 * renet on a machine that has none ({@link mayInstallFirst}).
 */
export type RenetAccess = 'read-only' | 'provision';

export interface RenetAcquireResult {
  remotePath: string;
  uploaded: boolean;
  /** Drift seen by a read-only probe; null for provision, which removes it. */
  drift: RenetDrift | null;
  /** A router refresh the caller deferred (`deferRouterRefresh`) and still owes. */
  routerRefreshDue?: boolean;
}

/** Hosts already warned about drift in this process (one line per host). */
const driftWarned = new Set<string>();

function shortHash(hash: string | null): string {
  return hash ? hash.slice(0, 12) : STATUS_DEFAULTS.UNKNOWN_PLACEHOLDER;
}

/** The last sentence of the drift warning: who may replace the remote renet, and how. */
function driftRemedy(machineName: string, executor: boolean, held: RenetHold): string {
  if (executor) {
    return `The web console never updates it. To update it, run on a computer with rdc, without --proxy: rdc machine setup ${machineName}`;
  }
  if (held === 'env') {
    return `REDIACC_NO_PROVISION=1 keeps it. To update it: rdc machine setup ${machineName}`;
  }
  if (held === 'dev') {
    return `A development build does not update it by itself. To update it: rdc machine setup ${machineName}`;
  }
  return `The next command that changes something updates it, or now: rdc machine setup ${machineName}`;
}

async function acquireReadOnly(
  machine: MachineConfig,
  machineName: string,
  sshPrivateKey: string,
  localBinaryPath: string | undefined,
  sftp?: SFTPClient,
  held: RenetHold = null
): Promise<RenetAcquireResult> {
  const executor = inExecutor();
  const inspected = await renetProvisioner.inspect(
    sftpConfigForMachine(machine, sshPrivateKey, machineName),
    { localBinaryPath, ...(executor && { fresh: true }) },
    sftp
  );
  if (inspected.drift === 'missing' || inspected.remotePath === null) {
    if (executor) {
      throw new CliExitError(
        'RENET_NOT_ON_MACHINE',
        `renet is not installed on ${machineName}, and this command does not install it. Run 'rdc machine setup ${machineName}' first.`,
        { exitCode: EXIT_CODES.STATE_MISMATCH }
      );
    }
    throw new Error(
      `renet is not installed on ${machineName}; run 'rdc machine setup ${machineName}' to provision it`
    );
  }
  if (inspected.drift !== 'none') {
    const hostKey = `${machine.ip}:${machine.port ?? DEFAULTS.SSH.PORT}`;
    if (!driftWarned.has(hostKey)) {
      driftWarned.add(hostKey);
      outputService.warn(
        `The server agent on ${machineName} is another version than this CLI has (there ${inspected.remoteVersion ?? STATUS_DEFAULTS.UNKNOWN_PLACEHOLDER} ${shortHash(inspected.remoteHash)}, ` +
          `here ${inspected.localVersion} ${shortHash(inspected.localHash)}). The command uses the one on the server. ` +
          driftRemedy(machineName, executor, held)
      );
    }
  }
  return { remotePath: inspected.remotePath, uploaded: false, drift: inspected.drift };
}

/** Whether a fresh look finds no renet. A look that failed answers the same; the provisioner then asks again and stops. */
async function hasNoRenet(
  machine: MachineConfig,
  machineName: string,
  sshPrivateKey: string,
  localBinaryPath: string | undefined,
  sftp?: SFTPClient
): Promise<boolean> {
  const { drift } = await renetProvisioner.inspect(
    sftpConfigForMachine(machine, sshPrivateKey, machineName),
    { localBinaryPath, fresh: true },
    sftp
  );
  return drift === 'missing';
}

/** Answers already given this process, per host: a verb that connects twice asks once. */
const replacementAnswers = new Map<string, boolean>();

/** The renet source commit behind a local binary, or null when it sits outside a git work tree. */
function localRenetCommit(localBinaryPath: string | undefined): string | null {
  if (localBinaryPath === undefined) return null;
  try {
    const state = renetSourceState(localBinaryPath);
    return state === null ? null : gitOut(['rev-parse', 'HEAD'], state.top);
  } catch {
    return null;
  }
}

/**
 * Ask whether a development build may replace the machine's renet, naming the remote build and the local
 * commit. No question when nothing differs or renet is absent (the read-only path reports that).
 */
async function confirmReplacement(
  machine: MachineConfig,
  machineName: string,
  sshPrivateKey: string,
  localBinaryPath: string | undefined,
  sftp?: SFTPClient
): Promise<boolean> {
  const hostKey = `${machine.ip}:${machine.port ?? DEFAULTS.SSH.PORT}`;
  const known = replacementAnswers.get(hostKey);
  if (known !== undefined) return known;
  const inspected = await renetProvisioner.inspect(
    sftpConfigForMachine(machine, sshPrivateKey, machineName),
    { localBinaryPath },
    sftp
  );
  if (
    inspected.drift === 'none' ||
    inspected.drift === 'missing' ||
    inspected.remotePath === null
  ) {
    return false;
  }
  const commit = localRenetCommit(localBinaryPath);
  const answer = await askConfirm(
    `renet on ${machineName} is v${inspected.remoteVersion ?? STATUS_DEFAULTS.UNKNOWN_PLACEHOLDER} build ${shortHash(inspected.remoteHash)}; this development build has renet commit ${commit === null ? STATUS_DEFAULTS.UNKNOWN_PLACEHOLDER : commit.slice(0, 12)} (build ${shortHash(inspected.localHash)}). Replace the remote renet with it?`,
    false
  );
  replacementAnswers.set(hostKey, answer);
  return answer;
}

/**
 * Resolve the renet binary to run on a remote machine.
 *
 * `access` is required and positional on purpose: see {@link RenetAccess}.
 */
export async function acquireRemoteRenet(
  access: RenetAccess,
  config: { renetPath: string },
  machine: MachineConfig,
  sshPrivateKey: string,
  options: Pick<RenetSpawnOptions, 'debug' | 'skipRouterRestart'> & {
    restartServices?: boolean;
    /** Report the owed router refresh as `routerRefreshDue` instead of running it. */
    deferRouterRefresh?: boolean;
    /** Name used in operator-facing messages; defaults to the machine IP. */
    machineName?: string;
    /** `rdc machine setup` itself: provisions even under REDIACC_NO_PROVISION=1 ({@link renetHold}). */
    explicitSetup?: boolean;
  },
  sftp?: SFTPClient
): Promise<RenetAcquireResult> {
  let localBinaryPath: string | undefined;
  if (!isSEA()) {
    localBinaryPath = resolveRenetPath(config.renetPath);
  }
  const machineName = options.machineName ?? machine.ip;

  const held = options.explicitSetup === true ? null : renetHold();
  let mayUpload = renetMayUpload(access, options.explicitSetup);
  if (!mayUpload && mayOfferReplacement(access, options.explicitSetup)) {
    mayUpload = await confirmReplacement(
      machine,
      machineName,
      sshPrivateKey,
      localBinaryPath,
      sftp
    );
  }
  const firstInstallOnly =
    mayInstallFirst(access, options.explicitSetup) &&
    (await hasNoRenet(machine, machineName, sshPrivateKey, localBinaryPath, sftp));
  if (!mayUpload && !firstInstallOnly) {
    return acquireReadOnly(machine, machineName, sshPrivateKey, localBinaryPath, sftp, held);
  }

  // After a binary update an active rediacc-router is re-installed from the new binary (`renet proxy install`, which re-renders its unit) and restarted, so it runs the new code under the new unit text; see RenetProvisionerService.restartRunningServices. A machine whose router is not running is left alone. Opt out via skipRouterRestart=true or
  // REDIACC_SKIP_ROUTER_RESTART=1.
  const skipRestart = options.skipRouterRestart ?? !!process.env.REDIACC_SKIP_ROUTER_RESTART;
  const restartServices = skipRestart ? false : (options.restartServices ?? true);
  const selection =
    localBinaryPath === undefined ? null : await selectRenetUploadBinary(localBinaryPath);
  const uploadPath = selection?.localBinaryPath ?? localBinaryPath;

  const start = Date.now();
  const result = await renetProvisioner.provision(
    sftpConfigForMachine(machine, sshPrivateKey, machineName),
    {
      localBinaryPath: uploadPath,
      restartServices,
      deferRouterRefresh: options.deferRouterRefresh,
      machineName,
      debug: options.debug,
      ...(firstInstallOnly && { firstInstallOnly }),
      ...previewTouchOption(options.machineName),
      ...(selection?.guarded === true && {
        uploadGuard: () => assertRenetSourceClean(selection.localBinaryPath, machine),
      }),
    },
    sftp
  );
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);

  if (!result.success) {
    const message = result.error ?? PROCESS_DEFAULTS.RENET_PROVISION_ERROR;
    if (result.code) {
      throw new CliExitError(result.code, message, { exitCode: EXIT_CODES.STATE_MISMATCH });
    }
    throw new Error(message);
  }

  if (result.action === 'uploaded') {
    outputService.info(`Renet updated on ${machine.ip} (${result.arch}) in ${elapsed}s`);
    if (selection?.cleanCommit) {
      outputService.info(
        `Uploaded renet built from committed HEAD ${selection.cleanCommit.slice(0, 12)}; ${selection.excludedPaths} uncommitted path(s) in the renet working tree were not included`
      );
    }
  } else if (options.debug) {
    outputService.info(`Renet verified on ${machine.ip} (${elapsed}s)`);
  }
  if (result.servicesRestarted) {
    notify({ level: 'info', text: `Restarted rediacc-router on ${machine.ip}` });
  }

  return {
    remotePath: result.remotePath,
    uploaded: result.action === 'uploaded',
    drift: null,
    routerRefreshDue: result.routerRefreshDue === true,
  };
}

/** Check whether a renet function requires the BTRFS datastore. */
function functionRequiresDatastore(functionName: string): boolean {
  if (deletedFunction(functionName)?.repository) return true;
  if (!(functionName in FUNCTION_REQUIREMENTS)) return false;
  const reqs = FUNCTION_REQUIREMENTS[functionName as RenetFunctionName];
  return reqs.requirements.repository === true;
}

/**
 * Verify that a remote machine has completed `renet setup`.
 * Checks for the setup marker file and BTRFS datastore via SSH.
 * Only enforced for functions that require the `repository` requirement
 * (backup, snapshot, repo operations). System and admin functions
 * (machine_ping, setup_machine, machine_uninstall, etc.) skip verification
 * so they can operate on machines regardless of setup state.
 * Bypass with REDIACC_SKIP_SETUP_CHECK=1 environment variable.
 */
export async function verifyMachineSetup(
  machine: MachineConfig,
  sshPrivateKey: string,
  options: Pick<RenetSpawnOptions, 'debug'> & { functionName?: string },
  sharedSftp?: SFTPClient
): Promise<void> {
  if (process.env.REDIACC_SKIP_SETUP_CHECK) return;

  // Only verify setup for functions that require the BTRFS datastore. System functions (machine_ping, machine_version, setup_machine, machine_install, machine_uninstall, etc.) must work on machines regardless of setup state.
  const needsDatastore = options.functionName
    ? functionRequiresDatastore(options.functionName)
    : true;
  if (!needsDatastore) return;

  const cacheKey = `${machine.ip}:${machine.port ?? DEFAULTS.SSH.PORT}`;
  const cached = setupCache.get(cacheKey);
  if (cached && Date.now() - cached < SETUP_CACHE_TTL_MS) return;

  // Persistent-state second: a recent rdc process may have verified setup on this machine already, skip both SSH round-trips (marker + btrfs check).
  if (await isSetupVerifiedFresh(cacheKey).catch(() => false)) {
    setupCache.set(cacheKey, Date.now());
    return;
  }

  await withSharedOrPooledSftp(
    sharedSftp,
    sftpConfigForMachine(machine, sshPrivateKey),
    async (sftp) => {
      const result = await sftp.exec(`test -f ${SETUP_MARKER_PATH} && echo OK || echo MISSING`);
      if (result.trim() !== 'OK') {
        throw new Error(
          `Machine '${machine.ip}' has not been set up. ` +
            `Run 'rdc machine setup <name>' or 'sudo renet setup --auto' directly on the machine.`
        );
      }

      const datastorePath = machine.datastore ?? NETWORK_DEFAULTS.DATASTORE_PATH;
      // Use multiple detection methods matching the Go bridge's approach: 1. findmnt (preferred), 2. stat -f, 3. /proc/mounts grep
      const fsCheck = await sftp.exec(
        `findmnt -n -o FSTYPE -T '${datastorePath}' 2>/dev/null || ` +
          `stat -f -c '%T' '${datastorePath}' 2>/dev/null || ` +
          `awk '$2 == "${datastorePath}" { print $3 }' /proc/mounts 2>/dev/null || ` +
          `echo UNKNOWN`
      );
      if (fsCheck.trim() !== 'btrfs') {
        throw new Error(
          `Machine '${machine.ip}' datastore at ${datastorePath} is not BTRFS (found: ${fsCheck.trim()}). ` +
            `Run 'rdc machine setup <name>' to initialize the BTRFS datastore.`
        );
      }

      setupCache.set(cacheKey, Date.now());
      // Best-effort cross-process memo (annotates the provision entry only).
      await recordSetupVerified(cacheKey).catch(() => undefined);
      if (options.debug) {
        outputService.info(`Setup verified on ${machine.ip}`);
      }
    }
  );
}

interface BuildLocalVaultOptions {
  functionName: string;
  machineName: string;
  machine: MachineConfig;
  sshPrivateKey: string;
  /** The OpenSSH certificate line for `sshPrivateKey` (a member SSH pass); defaults to the one recorded for the key. */
  sshCertificate?: string;
  sshPublicKey: string;
  sshKnownHosts: string;
  params: Record<string, unknown>;
  extraMachines?: Record<string, ExtraMachine>;
  repositoryCredentials?: Record<string, string>;
  repositoryConfigs?: Record<string, RepoEntryConfig>;
  /** The config key that `params.repository` was judged by, for a bare name that could mean several. */
  judgedKey?: string;
  /** The machine is not the place that the config has for the repository. */
  elsewhere?: boolean;
}

/**
 * The vault's `ssh` credentials. A member pass key carries its certificate as `certificate`: renet's own SSH to
 * other machines (push, pull, replicate) presents it, since those machines trust only the org cert-authority line
 * and refuse the bare pass key. A plain key carries no `certificate` field at all.
 */
function sshCredentials(
  sshPrivateKey: string,
  sshPublicKey: string,
  sshCertificate: string | undefined
): { private_key: string; certificate?: string; public_key: string } {
  return {
    private_key: sshPrivateKey,
    ...(sshCertificate ? { certificate: sshCertificate } : {}),
    public_key: sshPublicKey,
  };
}

function buildExtraMachines(
  machines: Record<string, ExtraMachine> | undefined,
  sshPrivateKey: string,
  sshPublicKey: string,
  sshCertificate: string | undefined
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (!machines) return result;
  for (const [name, cfg] of Object.entries(machines)) {
    result[name] = {
      ip: cfg.ip,
      user: cfg.user,
      port: cfg.port ?? DEFAULTS.SSH.PORT,
      datastore: cfg.datastore ?? NETWORK_DEFAULTS.DATASTORE_PATH,
      known_hosts: cfg.knownHosts ?? '',
      ssh: sshCredentials(sshPrivateKey, sshPublicKey, sshCertificate),
    };
  }
  return result;
}

/**
 * Build RenetVault structure for local/s3 execution.
 */
export function buildLocalVault(opts: BuildLocalVaultOptions): string {
  const sshCertificate = opts.sshCertificate ?? passCertificateFor(opts.sshPrivateKey);
  const extraMachines = buildExtraMachines(
    opts.extraMachines,
    opts.sshPrivateKey,
    opts.sshPublicKey,
    sshCertificate
  );
  const { repoGuid, repoName, repositories } = buildRepositories(
    opts.params,
    opts.repositoryConfigs,
    opts.judgedKey,
    opts.functionName,
    opts.elsewhere
  );

  const vault = {
    $schema: 'queue-vault-v2',
    version: '2.0',
    task: {
      function: opts.functionName,
      machine: opts.machineName,
      team: 'local',
      repository: repoGuid,
      ...(repoName ? { repo_name: repoName } : {}),
    },
    ssh: {
      ...sshCredentials(opts.sshPrivateKey, opts.sshPublicKey, sshCertificate),
      known_hosts: opts.sshKnownHosts,
      password: '',
    },
    machine: {
      ip: opts.machine.ip,
      user: opts.machine.user,
      port: opts.machine.port ?? DEFAULTS.SSH.PORT,
      datastore: opts.machine.datastore ?? NETWORK_DEFAULTS.DATASTORE_PATH,
      known_hosts: opts.sshKnownHosts,
    },
    params: withLineage(opts.functionName, opts.params, opts.repositoryConfigs, opts.judgedKey),
    extra_machines: extraMachines,
    repository_credentials: opts.repositoryCredentials ?? {},
    repositories,
    context: {
      organization_id: '',
      api_url: '',
      universal_user_id: '7111',
      universal_user_name: 'rediacc',
    },
  };

  return JSON.stringify(vault);
}
