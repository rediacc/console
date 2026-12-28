/**
 * Renet Provisioner - Remote binary provisioning via SFTP
 *
 * Provisions the appropriate renet binary to remote Linux machines
 * before execution. Handles architecture detection, verification, and caching.
 *
 * Installs renet to a versioned path under /usr/lib/rediacc/renet so
 * multiple CLI versions can coexist on the same remote machine.
 */

import * as fs from 'node:fs/promises';
import { DEFAULTS } from '@rediacc/shared/config';
import type { SFTPClient, SFTPClientConfig } from '../../remote/sftp/index.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { ValidationError } from '../../utils/errors.js';
import { VERSION } from '../../version.js';
import { computeSha256, isSEA, type RenetArch } from '../core/embedded-assets.js';
import { outputService } from '../core/output.js';
import { currentRequestContext } from '../core/request-context.js';
import { withSharedOrPooledSftp } from '../machine/machine-connection.js';
import type { SwitchBackOutcome } from '../preview/slot.js';
import {
  isPreviewTouchReplacement,
  pinAndRecordTouch,
  runSwitchBack,
} from '../preview/slot-ops.js';
import {
  dropProvisionEntry,
  getFreshProvisionEntry,
  recordProvisionVerified,
} from './provision-state.js';
import { RenetBinaryForArchMissing, resolveRenetBinary } from './renet-binary-source.js';
import { stageRenetBinary } from './renet-binary-transfer.js';
import {
  classifyInspect,
  matchedInspect,
  probeRemoteSlots,
  type RenetInspectResult,
} from './renet-inspect.js';
import { withLocalProvisionLock } from './renet-provision-lock.js';
import type {
  CacheEntry,
  InstallResult,
  LocalHashMemo,
  NamedMachine,
  ProvisionContext,
  ProvisionOptions,
  ProvisionResult,
} from './renet-provisioner-types.js';
import {
  buildStagingPath,
  installWithRemoteLock,
  REMOTE_CURRENT_DIR,
  REMOTE_CURRENT_PATH,
  REMOTE_FLOCK_TIMEOUT_EXIT,
  REMOTE_INSTALL_ROOT,
  REMOTE_LOCK_PATH,
} from './renet-remote-install.js';
import { detectRemoteArch, getRemoteHashAndVersion } from './renet-remote-probe.js';
import {
  decideRenetReplacement,
  type RenetRefusalCode,
  readRenetBuild,
} from './renet-replacement.js';
import {
  olderEngineCheck,
  type RouterOutcome,
  refreshServices,
  settleServices,
} from './router-engine.js';

/** Default renet binary path on remote machines (for ad-hoc invocations). */
export const REMOTE_RENET_PATH = REMOTE_CURRENT_PATH;

/**
 * Version-specific install path used by `acquireRemoteRenet` as the
 * committed binary location (the slot `current` points at). Persistent
 * artifacts such as scheduled backup units name REMOTE_RENET_PATH instead,
 * so an upgrade never leaves them on a replaced binary.
 */
export const REMOTE_INSTALL_PATH = `${REMOTE_INSTALL_ROOT}/${VERSION}/renet`;

const REMOTE_PATHS = { slot: REMOTE_INSTALL_PATH, current: REMOTE_CURRENT_PATH };

/** Cache TTL in milliseconds (1 hour) */
const CACHE_TTL_MS = 60 * 60 * 1000;

/** A provision's result; a refusal carries its code. */
type GuardedProvisionResult = ProvisionResult & { code?: RenetRefusalCode };

/** What a served request gets for a machine that has a renet: the machine keeps it. */
function refusedInExecutor(host: string): GuardedProvisionResult {
  return {
    success: false,
    action: 'failed',
    remotePath: REMOTE_INSTALL_PATH,
    code: 'RENET_UPLOAD_REFUSED_IN_EXECUTOR',
    error: `An executor never replaces a machine's renet: ${host} keeps the one it has. Run \`rdc machine setup\` without --proxy to update it.`,
  };
}

/**
 * Service for provisioning renet binaries to remote Linux machines.
 *
 * Works in both SEA and dev modes:
 * - SEA mode: extracts binary from embedded assets
 * - Dev mode: reads binary from a local file path
 *
 * Installation flow:
 * 1. Compute SHA256 of local binary
 * 2. Single SSH call: `renet hash` + `renet version` (sha256sum fallback)
 * 3. If the replacement guard passes: SFTP upload to staging when the hash differs, atomic mv to the versioned install path, `current` repointed
 *
 * Maintains an in-memory cache to avoid redundant checks within TTL.
 */
class RenetProvisionerService {
  private readonly cache = new Map<string, CacheEntry>();
  /** Hosts trusted from the persisted entry whose remote slot no mutating call has probed yet. */
  private readonly unprobed = new Set<string>();
  private readonly inflight = new Map<string, Promise<GuardedProvisionResult>>();
  /** Per-host arch memo so partial cache misses skip the remote `uname -m` exec */
  private readonly archByHost = new Map<string, RenetArch>();
  /** Local binary hash memo keyed by source path, validated by (mtime, size) */
  private readonly localHashMemo = new Map<string, LocalHashMemo>();
  /** Embedded (SEA) binary hash memo keyed by arch; embedded assets are immutable per process */
  private readonly embeddedHashMemo = new Map<RenetArch, string>();

  /**
   * Provision renet to a remote Linux machine.
   *
   * @param config - SFTP connection configuration
   * @param options - Optional provisioning options
   * @param options.localBinaryPath - Dev mode: read binary from this local file
   * @returns Provision result with action taken
   */
  async provision(
    config: SFTPClientConfig,
    options?: ProvisionOptions,
    sharedSftp?: SFTPClient
  ): Promise<GuardedProvisionResult> {
    // `acquireRemoteRenet` routes a served request away from here, except the first install of an explicit setup. This is the last line, ahead of the verified cache and any exec, so no other route inside a request can reach a machine's renet.
    const firstInstallOnly = options?.firstInstallOnly === true;
    if (currentRequestContext() !== undefined && !firstInstallOnly) {
      return refusedInExecutor(config.host);
    }
    const cacheKey = this.buildCacheKey(config);
    // A first install looks at the machine itself: a remembered match would answer for a machine that has renet.
    const verified = firstInstallOnly
      ? null
      : await this.lookupVerified(cacheKey, options?.localBinaryPath);
    const router =
      verified && (await this.confirmRemoteSlot(config, cacheKey, verified, sharedSftp, options));
    if (verified && router) {
      return { ...this.buildVerifiedResult(verified.arch, REMOTE_INSTALL_PATH), ...router };
    }

    const inflight = this.inflight.get(cacheKey);
    if (inflight !== undefined) {
      return inflight;
    }

    const provisioningPromise = withLocalProvisionLock(cacheKey, () =>
      this.provisionInternal(config, options, sharedSftp)
    );
    this.inflight.set(cacheKey, provisioningPromise);

    try {
      return await provisioningPromise;
    } finally {
      if (this.inflight.get(cacheKey) === provisioningPromise) {
        this.inflight.delete(cacheKey);
      }
    }
  }

  /**
   * Read-only probe of the remote renet. Never uploads, never repoints a
   * symlink, never restarts a service and never takes the provision locks: one
   * exec reads the hash and version of the versioned slot and of `current`
   * (renet-inspect.ts). A proven match is recorded, a local write only, when
   * both hold the local bytes, which is exactly what `provision()` leaves.
   *
   * `fresh` looks at the machine even when a provision was proven recently, for a
   * caller that runs what the machine has: a remembered match names the slot of a
   * binary that may have been replaced since, and hides the drift.
   */
  async inspect(
    config: SFTPClientConfig,
    options?: { localBinaryPath?: string; fresh?: boolean },
    sharedSftp?: SFTPClient
  ): Promise<RenetInspectResult> {
    const cacheKey = this.buildCacheKey(config);
    const verified =
      options?.fresh === true
        ? null
        : await this.lookupVerified(cacheKey, options?.localBinaryPath);
    if (verified) return matchedInspect(verified.arch, verified.hash, REMOTE_INSTALL_PATH);

    return withSharedOrPooledSftp(sharedSftp, config, async (sftp) => {
      const arch = await this.resolveArch(sftp, cacheKey);
      const localHash = await this.localHashFor(arch, options?.localBinaryPath);
      const { result, bothMatch } = classifyInspect(
        arch,
        localHash,
        await probeRemoteSlots(sftp, REMOTE_PATHS),
        REMOTE_PATHS
      );
      if (bothMatch) {
        await this.rememberVerified(cacheKey, localHash, arch, options?.localBinaryPath);
        // Nobody has looked at the router here, so the next provision of this process does.
        this.unprobed.add(cacheKey);
      }
      return result;
    });
  }

  /**
   * A host this or a recent rdc process already proved current: the in-memory
   * cache first, then the persisted provision state (trust envelope in
   * provision-state.ts), which skips the SHA-256 over the ~220MB dev binary and
   * every SSH exec.
   */
  private async lookupVerified(
    cacheKey: string,
    localBinaryPath: string | undefined
  ): Promise<{ arch: RenetArch; hash: string; fromDisk?: boolean } | null> {
    const cached = this.getFreshCacheEntry(cacheKey);
    if (cached) return { ...cached, fromDisk: this.unprobed.has(cacheKey) };
    const persisted = await getFreshProvisionEntry(cacheKey, localBinaryPath ?? null).catch(
      () => null
    );
    if (persisted?.arch !== 'amd64' && persisted?.arch !== 'arm64') return null;
    this.cache.set(cacheKey, {
      hash: persisted.hash,
      arch: persisted.arch,
      provisionedAt: persisted.verifiedAt,
    });
    this.archByHost.set(cacheKey, persisted.arch);
    this.unprobed.add(cacheKey);
    return { arch: persisted.arch, hash: persisted.hash, fromDisk: true };
  }

  /**
   * A persisted entry only records what an earlier process (possibly another
   * config) saw. A mutating call confirms with one exec that the slot and
   * `current` still hold the recorded bytes; a replaced or moved slot drops
   * the entry so the full path runs. A probe that cannot run counts as
   * not current. In-process entries were proven by this process and skip it,
   * unless it left an older router running. Returns what became of the router,
   * or null when the slot is not current.
   */
  private async confirmRemoteSlot(
    config: SFTPClientConfig,
    cacheKey: string,
    verified: { hash: string; fromDisk?: boolean },
    sharedSftp: SFTPClient | undefined,
    options: ProvisionOptions | undefined
  ): Promise<RouterOutcome | null> {
    if (verified.fromDisk !== true) return {};
    const look = olderEngineCheck(REMOTE_CURRENT_PATH, (word) => `echo ${word}`);
    let router: RouterOutcome | null = null;
    try {
      router = await withSharedOrPooledSftp(sharedSftp, config, async (sftp) => {
        const { slot, current, extra } = await probeRemoteSlots(sftp, REMOTE_PATHS, look);
        if (slot.hash !== verified.hash || current.hash !== verified.hash) return null;
        this.unprobed.delete(cacheKey);
        return this.settle(sftp, config, { engines: extra, currentUpdated: false }, options);
      });
    } catch {
      // Not proven current, as with another hash.
    }
    if (router === null) await this.forgetHost(config);
    return router;
  }

  /** Settle the router and the hub (router-engine.ts). This process looks again while one may be older. */
  private async settle(
    sftp: SFTPClient,
    config: SFTPClientConfig,
    seen: Pick<InstallResult, 'engines' | 'currentUpdated'>,
    options: ProvisionOptions | undefined
  ): Promise<RouterOutcome> {
    const host = this.buildCacheKey(config);
    const machine = { name: options?.machineName ?? config.host, host };
    const outcome = await settleServices(sftp, REMOTE_PATHS, seen, machine, options);
    const { lookAgain, ...router } = outcome;
    if (lookAgain) this.unprobed.add(host);
    return router;
  }

  /**
   * Drop what is remembered about a host's remote slot, in memory and on disk.
   * Callers invoke it when a remote command exits 127 on the renet path: the
   * binary the cache vouched for is gone.
   */
  async forgetHost(config: SFTPClientConfig): Promise<void> {
    const cacheKey = this.buildCacheKey(config);
    this.cache.delete(cacheKey);
    this.unprobed.delete(cacheKey);
    await dropProvisionEntry(cacheKey).catch(() => undefined);
  }

  /** Remember a proven-current host in memory and, best-effort, across processes. */
  private async rememberVerified(
    cacheKey: string,
    hash: string,
    arch: RenetArch,
    sourcePath: string | undefined
  ): Promise<void> {
    this.cache.set(cacheKey, { hash, arch, provisionedAt: Date.now() });
    this.unprobed.delete(cacheKey);
    await recordProvisionVerified(cacheKey, { hash, arch, sourcePath: sourcePath ?? null }).catch(
      () => undefined
    );
  }

  /** The first replacement of a server's renet while a preview is active: pinned and recorded before any upload (D9, preview/slot-ops.ts). */
  private async pinAndRecordPreviewTouch(
    sftp: SFTPClient,
    options: ProvisionOptions | undefined,
    slot: { hash: string | null; version: string | null },
    current: { hash: string | null; version: string | null },
    context: ProvisionContext
  ): Promise<void> {
    const touch = options?.previewTouch;
    if (!touch) return;
    const running = current.hash ? current : slot;
    if (touch.refusal && isPreviewTouchReplacement(running, context.localHash)) throw touch.refusal;
    if (touch.machine === undefined) return;
    await pinAndRecordTouch(sftp, touch.machine, {
      running,
      localHash: context.localHash,
      binaryPath: current.hash ? REMOTE_CURRENT_PATH : context.remoteInstallPath,
    });
  }

  /**
   * Point `current` back at a pinned slot (the other half of D9), under the same host lock as an install,
   * then move the router and daemons onto it as after any install.
   */
  async switchBackToPinnedSlot(
    sftp: SFTPClient,
    pinned: { slotDir: string; sha256: string },
    machine: NamedMachine
  ): Promise<SwitchBackOutcome> {
    const outcome = await runSwitchBack(sftp, pinned, {
      currentDir: REMOTE_CURRENT_DIR,
      currentPath: REMOTE_CURRENT_PATH,
      lockPath: REMOTE_LOCK_PATH,
      flockTimeoutExit: REMOTE_FLOCK_TIMEOUT_EXIT,
    });
    if (outcome === 'switched') await this.refreshRouter(sftp, `${pinned.slotDir}/renet`, machine);
    return outcome;
  }

  private async provisionInternal(
    config: SFTPClientConfig,
    options?: ProvisionOptions,
    sharedSftp?: SFTPClient
  ): Promise<GuardedProvisionResult> {
    try {
      return await withSharedOrPooledSftp(sharedSftp, config, (sftp) =>
        this.doProvision(sftp, config, options)
      );
    } catch (error) {
      // Fail open: a machine that failed to provision must not be skipped by the persistent cache on the next attempt.
      await dropProvisionEntry(this.buildCacheKey(config)).catch(() => undefined);
      // Any CliExitError is a coded refusal (today BUSY on the remote install lock) and keeps its code, exit status and next action. The one ValidationError that passes is the caller's own unnamed-machine refusal, matched by identity; any other failure, a stray ValidationError included, becomes a failed result.
      if (
        error instanceof CliExitError ||
        (error instanceof ValidationError && error === options?.previewTouch?.refusal)
      )
        throw error;
      const errorMessage = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        action: 'failed',
        remotePath: REMOTE_INSTALL_PATH,
        error: `Failed to provision renet: ${errorMessage}`,
      };
    }
  }

  /** Core provisioning logic after connection is established. */
  private async doProvision(
    sftp: SFTPClient,
    config: SFTPClientConfig,
    options?: ProvisionOptions
  ): Promise<GuardedProvisionResult> {
    const context = await this.buildProvisionContext(sftp, config, options?.localBinaryPath);
    // A probe that cannot run throws for the slot and for `current` alike: reading it as "no renet" would upload past the replacement guard. An absent binary is not a failed exec, since the probe command ends in `|| true`, so strict mode throws only when the exec itself fails.
    const remote = await getRemoteHashAndVersion(sftp, context.remoteInstallPath, {
      strict: true,
    });
    // `current` is what the machine runs, and the install below repoints it even when the slot already holds the local binary.
    const current = await getRemoteHashAndVersion(sftp, REMOTE_CURRENT_PATH, {
      strict: true,
    });
    if (options?.firstInstallOnly === true && (remote.hash || current.hash)) {
      return refusedInExecutor(config.host);
    }
    const versionRejected = this.buildVersionRejectedResult(config.host, remote, current, context);
    if (versionRejected) return versionRejected;
    // The only point where a binary is about to leave this workstation: the guard runs here, ahead of the pin and its record so a refusal leaves neither behind, and a no-op provision (hashes already match) never pays for it.
    if (remote.hash !== context.localHash) await options?.uploadGuard?.();
    await this.pinAndRecordPreviewTouch(sftp, options, remote, current, context);

    const stagingPath = buildStagingPath();
    if (remote.hash !== context.localHash) {
      await stageRenetBinary(sftp, config, stagingPath, context.binary, context.localHash, {
        installRoot: REMOTE_INSTALL_ROOT,
        currentPath: REMOTE_CURRENT_PATH,
      });
    }
    if (options?.debug) {
      outputService.info(`Activating remote renet slot ${context.remoteInstallPath}...`);
    }
    const installResult = await installWithRemoteLock(
      sftp,
      stagingPath,
      context.localHash,
      context.remoteInstallPath
    );
    this.logInstallResult(config.host, installResult, options?.debug === true);

    // Remember the proven-current state so consecutive rdc commands skip the whole cold path.
    await this.rememberVerified(
      context.cacheKey,
      context.localHash,
      context.arch,
      options?.localBinaryPath
    );
    const router = await this.settle(sftp, config, installResult, options);
    return {
      success: true,
      action: installResult.binaryUpdated ? 'uploaded' : 'verified',
      arch: context.arch,
      servicesRestarted: router.servicesRestarted === true,
      routerRefreshDue: router.routerRefreshDue === true,
      remotePath: context.remoteInstallPath,
    };
  }

  private async buildProvisionContext(
    sftp: SFTPClient,
    config: SFTPClientConfig,
    localBinaryPath?: string
  ): Promise<ProvisionContext> {
    const remoteInstallPath = REMOTE_INSTALL_PATH;
    const cacheKey = this.buildCacheKey(config);
    const arch = await this.resolveArch(sftp, cacheKey);
    const { binary, sourcePath } = await resolveRenetBinary(arch, localBinaryPath);
    return {
      arch,
      binary,
      localHash: await this.computeLocalHash(arch, binary, sourcePath),
      cacheKey,
      remoteInstallPath,
    };
  }

  private buildCacheKey(config: SFTPClientConfig): string {
    return `${config.host}:${config.port ?? DEFAULTS.SSH.PORT}`;
  }

  private getFreshCacheEntry(cacheKey: string): CacheEntry | null {
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.provisionedAt < CACHE_TTL_MS) {
      return cached;
    }
    return null;
  }

  /** Resolve the remote arch, preferring the per-host memo over a remote exec. */
  private async resolveArch(sftp: SFTPClient, cacheKey: string): Promise<RenetArch> {
    const memoized = this.archByHost.get(cacheKey);
    if (memoized) {
      return memoized;
    }
    const arch = await detectRemoteArch(sftp);
    this.archByHost.set(cacheKey, arch);
    return arch;
  }

  /** The hash of this rdc's renet for a processor, or '' when it holds none: a look needs no binary. */
  private async localHashFor(
    arch: RenetArch,
    localBinaryPath: string | undefined
  ): Promise<string> {
    try {
      const { binary, sourcePath } = await resolveRenetBinary(arch, localBinaryPath);
      return await this.computeLocalHash(arch, binary, sourcePath);
    } catch (error) {
      if (error instanceof RenetBinaryForArchMissing) return '';
      throw error;
    }
  }

  /**
   * Compute the local binary's SHA256, memoized so repeat misses don't re-hash.
   * File-based binaries are keyed by source path and validated by (mtime, size);
   * embedded SEA binaries are keyed by arch (immutable within a process).
   */
  private async computeLocalHash(
    arch: RenetArch,
    binary: Buffer,
    sourcePath: string | null
  ): Promise<string> {
    if (sourcePath === null) {
      const memoized = this.embeddedHashMemo.get(arch);
      if (memoized) {
        return memoized;
      }
      const hash = computeSha256(binary);
      this.embeddedHashMemo.set(arch, hash);
      return hash;
    }

    const stat = await fs.stat(sourcePath);
    const memoized = this.localHashMemo.get(sourcePath);
    if (memoized?.mtimeMs === stat.mtimeMs && memoized.size === stat.size) {
      return memoized.hash;
    }
    const hash = computeSha256(binary);
    this.localHashMemo.set(sourcePath, { mtimeMs: stat.mtimeMs, size: stat.size, hash });
    return hash;
  }

  private buildVerifiedResult(arch: RenetArch, remoteInstallPath: string): ProvisionResult {
    return { success: true, action: 'verified', arch, remotePath: remoteInstallPath };
  }

  /**
   * The refusal of the replacement this provision would make, or null. The renet being replaced is
   * `current`, or the slot on a machine with no `current`. A machine already running the local bytes
   * has nothing replaced.
   */
  private buildVersionRejectedResult(
    host: string,
    slot: { hash: string | null; version: string | null },
    current: { hash: string | null; version: string | null },
    context: ProvisionContext
  ): GuardedProvisionResult | null {
    if (process.env.REDIACC_ALLOW_DOWNGRADE) return null;
    const running = current.hash ? current : slot;
    if (!running.hash || running.hash === context.localHash) return null;

    const embedded = isSEA();
    const refusal = decideRenetReplacement({
      cli: VERSION,
      embedded,
      // A SEA carries the renet built with it, which is the answer when its stamp cannot be read.
      local: readRenetBuild(context.binary).version ?? (embedded ? VERSION : null),
      running: running.version,
      host,
    });
    if (!refusal) return null;

    return {
      success: false,
      action: 'version_rejected',
      arch: context.arch,
      remotePath: context.remoteInstallPath,
      code: refusal.code,
      error: refusal.message,
    };
  }

  private logInstallResult(host: string, installResult: InstallResult, debug: boolean): void {
    if (!debug) {
      return;
    }

    if (installResult.binaryUpdated || installResult.currentUpdated) {
      outputService.info(
        `Remote renet ready on ${host} (${installResult.binaryUpdated ? 'slot updated' : 'slot verified'}${installResult.currentUpdated ? ', current updated' : ''})`
      );
      return;
    }

    outputService.info(`Remote renet already current on ${host}`);
  }

  /**
   * Re-install and restart an active rediacc-router from `remoteInstallPath`
   * ({@link buildRouterRefreshCommand}), then move the other renet daemons onto
   * the new binary (`upgradeDaemons`, renet-daemons.ts). Both halves run after every binary
   * update, deferred or not, so no hub keeps running a deleted binary.
   * Best-effort: returns true only when the router was restarted. One that could not be is a warning, and this process
   * looks at its machines again.
   */
  async refreshRouter(
    sftp: Pick<SFTPClient, 'exec'>,
    remoteInstallPath: string,
    machine: NamedMachine,
    onlyIfOlder = false
  ): Promise<boolean> {
    const paths = { ...REMOTE_PATHS, slot: remoteInstallPath };
    const { restarted, staysOlder } = await refreshServices(sftp, paths, machine, onlyIfOlder);
    if (staysOlder) for (const key of this.cache.keys()) this.unprobed.add(key);
    return restarted;
  }

  /**
   * Clear the in-memory caches (provision results, arch memos, hash memos).
   * Useful for testing or forcing re-verification.
   */
  clearCache(): void {
    this.cache.clear();
    this.unprobed.clear();
    this.archByHost.clear();
    this.localHashMemo.clear();
    this.embeddedHashMemo.clear();
  }
}

export const renetProvisioner = new RenetProvisionerService(); // singleton
