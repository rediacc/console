/**
 * Real dependency wiring for `rdc backup download` and `rdc backup upload`: the pooled SSH helper
 * session, the target resolution from the config, the client rsync and the store fetch. The verbs
 * themselves are registered in backup-image.ts.
 */

import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { NETWORK_DEFAULTS } from '@rediacc/shared/config';
import type { Placement } from '@rediacc/shared/config-schema';
import { t } from '../i18n/index.js';
import {
  createTempKnownHostsFile,
  createTempSSHKeyFile,
  removeTempKnownHostsFile,
  removeTempSSHKeyFile,
} from '../remote/ssh/index.js';
import { assertRsyncCapable, runImageRsync } from '../remote/sync/image-rsync.js';
import { getRsyncSSHCommand, rsyncUserHost } from '../remote/sync/rsync.js';
import { accountServerFetch } from '../services/account/account-client.js';
import {
  getSubscriptionServerUrl,
  getSubscriptionTokenState,
} from '../services/account/subscription-auth.js';
import { pickStores } from '../services/backup/backup-store-pick.js';
import { bandwidthToBytesPerSecond } from '../services/backup/backup-strategy-validate.js';
import { warnIfConfigStorageUnenrolled } from '../services/backup/dr-nudge.js';
import { reconcileBackupSchedules } from '../services/backup/repo-change-hook.js';
import {
  buildExportCommand,
  buildImportCommand,
  type ExportSession,
  type ImportSession,
  type OpenSessionInput,
  startExportSession,
  startImportSession,
} from '../services/backup-image/session.js';
import {
  type RenetRun,
  type RestoreSession,
  type StoreFetchDeps,
} from '../services/backup-image/store-fetch.js';
import {
  DEFAULT_RETRIES,
  type DownloadDeps,
  type ImageTarget,
  type ImportTarget,
  type RegisterEntry,
  type SourceRepo,
  type UploadDeps,
} from '../services/backup-image/transfer.js';
import { namedDatastoreMount } from '../services/cluster/cluster-target.js';
import { configService } from '../services/config/config-resources.js';
import { targetFloor } from '../services/config/network-id-discovery.js';
import { outputService } from '../services/core/output.js';
import { writeStderr, writeStdout } from '../services/core/request-context.js';
import { opsExecutorService } from '../services/executor/ops-executor.js';
import { machineConnections } from '../services/machine/machine-connection.js';
import { REMOTE_RENET_PATH } from '../services/renet/renet-provisioner.js';
import { newRepoKey } from '../services/repo/repo-key.js';
import { knowsOrigin } from '../services/repo-migrate-license.js';
import { childTelemetryEnv } from '../services/telemetry/telemetry-switch.js';
import { ERROR_CODES } from '../types/errors.js';
import { CliExitError } from '../utils/cli-exit-error.js';
import { CMD, enforceResolvedTarget } from '../utils/command-policy.js';
import { assertResourceName, compositeKey } from '../utils/config-schema.js';
import { ValidationError } from '../utils/errors.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { resolveRepoRefLocal } from '../utils/repo-ref-local.js';
import { resolveRepoRef } from '../utils/repo-target.js';
import { assertNamesTheApp } from './backup-named.js';
import { lineageOf, resolveLineage } from './backup-storage-browse.js';
import { postPushDeploy } from './repo-backup.js';

const DEFAULT_SSH_PORT = 22;
const DEFAULT_IMAGE_TAG = 'latest';

const STDERR_TAIL = 8192;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Streaming sha256 of a local file. */
export function hashFile(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')));
  });
}

export function kibps(rate: string | undefined): number | undefined {
  const bytes = bandwidthToBytesPerSecond(rate);
  return bytes ? Math.max(1, Math.floor(bytes / 1024)) : undefined;
}

export function parseRetries(value: string | undefined): number {
  if (value === undefined) return DEFAULT_RETRIES;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) {
    throw new ValidationError(t('errors.backupImage.retriesInvalid', { value }));
  }
  return n;
}

function progressLine(text: string): void {
  writeStderr(text);
}

/** Runs `fn` with an AbortSignal that Ctrl-C trips; the handler is removed afterwards. */
export async function withInterrupt<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ac = new AbortController();
  const onSigint = () => ac.abort();
  process.on('SIGINT', onSigint);
  try {
    return await fn(ac.signal);
  } finally {
    process.off('SIGINT', onSigint);
  }
}

/**
 * Opens one helper session on the machine's pooled connection, with the temp key and known_hosts
 * files the system ssh under rsync needs. Everything is released when the session ends.
 */
async function openHelperSession<S>(
  machineName: string,
  command: string,
  start: (input: OpenSessionInput) => Promise<S>
): Promise<S> {
  const lease = await machineConnections.acquire(machineName);
  const temp: string[] = [];
  let released = false;
  const cleanup = () => {
    if (released) return;
    released = true;
    lease.release();
    const [key, knownHosts] = temp;
    if (key) void removeTempSSHKeyFile(key).catch(() => undefined);
    if (knownHosts) void removeTempKnownHostsFile(knownHosts).catch(() => undefined);
  };
  try {
    const sftp = await lease.ensure();
    const machine = lease.machine;
    temp.push(await createTempSSHKeyFile(lease.sshPrivateKey));
    const port = machine.port ?? DEFAULT_SSH_PORT;
    // The rsync ssh dials the address the pooled session reached, which after an IPv6 fallback is not the configured one.
    const host = sftp.dialedHost;
    temp.push(await createTempKnownHostsFile(machine.knownHosts, { host, port }));
    const sshCommand = await getRsyncSSHCommand(
      `-o StrictHostKeyChecking=yes -o UserKnownHostsFile="${temp[1]}" -p ${port} -i "${temp[0]}" ` +
        '-o BatchMode=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=4'
    );
    let stderr = '';
    const handle = await sftp.execSession(command, {
      onStderr: (data) => {
        stderr = (stderr + data.toString()).slice(-STDERR_TAIL);
      },
    });
    return await start({
      handle,
      stderrTail: () => stderr,
      transport: { sshCommand, userHost: rsyncUserHost(machine.user, host) },
      onClosed: cleanup,
    });
  } catch (error) {
    cleanup();
    throw error;
  }
}

async function machineDatastorePath(machineName: string, datastore?: string): Promise<string> {
  if (datastore) return namedDatastoreMount(datastore);
  const machine = await configService.getLocalMachine(machineName);
  return machine.datastore ?? NETWORK_DEFAULTS.DATASTORE_PATH;
}

interface ListedRepo {
  key: string;
  family: string;
  tag: string;
  guid: string;
  grandGuid: string | null;
  restoredFrom?: string;
  credential?: string;
  networkId?: number;
  isGrand: boolean;
}

async function listedRepos(): Promise<ListedRepo[]> {
  const repos = await configService.listRepositories();
  return repos.map(({ name, config }) => {
    const [family, keyTag] = name.split(':');
    return {
      key: name,
      family,
      tag: config.tag ?? keyTag ?? DEFAULT_IMAGE_TAG,
      guid: config.repositoryGuid,
      grandGuid: config.grandGuid ?? null,
      restoredFrom: config.restoredFrom,
      credential: config.credential,
      networkId: config.networkId,
      isGrand: !config.grandGuid || config.grandGuid === config.repositoryGuid,
    };
  });
}

/** A cluster repo has no machine image to copy; under `--all` it is simply not this machine's. */
class ClusterRepoError extends ValidationError {}

async function targetFor(ref: string, listed: ListedRepo[]): Promise<ImageTarget> {
  await assertNamesTheApp(ref);
  const resolved = await resolveRepoRef(ref, { readOnly: true });
  if (resolved.kubeCluster) {
    throw new ClusterRepoError(t('errors.backupImage.clusterRepo', { ref }));
  }
  const repo = await configService.getRepository(resolved.repoKey);
  if (!repo) throw new ValidationError(t('errors.backupImage.repoUnknown', { ref }));
  await enforceResolvedTarget(CMD.BACKUP_DOWNLOAD, { ref: resolved.repoKey });
  const entry = listed.find((r) => r.guid === repo.repositoryGuid);
  return {
    repo: resolved.name,
    tag: entry?.tag ?? resolved.tag,
    machine: resolved.machineName,
    guid: repo.repositoryGuid,
    grandGuid: repo.grandGuid ?? null,
    datastore:
      (await recordedDatastoreMount(resolved.repoKey)) ??
      (await machineDatastorePath(resolved.machineName)),
  };
}

/** A cluster repo, or one whose datastore is detached, resolves to no machine at all. */
function isNotOnAnyMachine(error: unknown): boolean {
  return (
    error instanceof ClusterRepoError ||
    (error instanceof CliExitError && error.code === ERROR_CODES.DETACHED)
  );
}

/**
 * `--all -m <machine>`: the grand repos (and forks, with `--include-forks`) placed on that machine.
 * Only "not on this machine" skips silently: a repo whose datastore is detached has no machine, and
 * one placed elsewhere or in a cluster is not this machine's. Anything else (a policy refusal, a
 * config error) is that repo's own failure and stops the run with its message.
 */
async function onMachineOrNull(
  key: string,
  machine: string,
  resolve: (key: string) => Promise<ImageTarget>
): Promise<ImageTarget | null> {
  try {
    const target = await resolve(key);
    return target.machine === machine ? target : null;
  } catch (error) {
    if (isNotOnAnyMachine(error)) return null;
    throw error;
  }
}

export async function selectAllTargets(
  listed: Pick<ListedRepo, 'key' | 'isGrand'>[],
  opts: { all: string; includeForks?: boolean },
  resolve: (key: string) => Promise<ImageTarget>
): Promise<ImageTarget[]> {
  const out: ImageTarget[] = [];
  for (const repo of listed) {
    if (!repo.isGrand && !opts.includeForks) continue;
    const target = await onMachineOrNull(repo.key, opts.all, resolve);
    if (target) out.push(target);
  }
  return out;
}

async function resolveDownloadTargets(
  refs: string[],
  opts: { all?: string; includeForks?: boolean }
): Promise<ImageTarget[]> {
  const listed = await listedRepos();
  if (!opts.all) return Promise.all(refs.map((ref) => targetFor(ref, listed)));
  return selectAllTargets(listed, { all: opts.all, includeForks: opts.includeForks }, (key) =>
    targetFor(key, listed)
  );
}

export function realDownloadDeps(
  signal: AbortSignal,
  opts: { checkpoint?: boolean; json: boolean }
): DownloadDeps {
  const networkIds = new Map<string, number | undefined>();
  return {
    assertRsyncCapable: () => assertRsyncCapable(),
    resolveTargets: async (refs, o) => {
      const targets = await resolveDownloadTargets(refs, o);
      for (const r of await listedRepos()) networkIds.set(r.guid, r.networkId);
      return targets;
    },
    openSession: (target: ImageTarget): Promise<ExportSession> =>
      openHelperSession(
        target.machine,
        buildExportCommand({
          renetPath: REMOTE_RENET_PATH,
          guid: target.guid,
          datastore: target.datastore,
          checkpoint: opts.checkpoint,
          networkId: networkIds.get(target.guid),
        }),
        startExportSession
      ),
    runRsync: (req) =>
      runImageRsync({
        ...req,
        signal,
        onProgress: (p) =>
          progressLine(
            `\r${t('commands.backup.download.progress', { percent: String(p.percentage), speed: p.speed, eta: p.eta })}`
          ),
      }).then((outcome) => {
        progressLine('\n');
        return outcome;
      }),
    hashFile,
    sleep,
    now: () => new Date(),
    write: (text) => writeStdout(text),
    progress: opts.json ? undefined : progressLine,
    signal,
  };
}

function sourceOf(r: ListedRepo): SourceRepo {
  return {
    name: r.family,
    tag: r.tag,
    credential: r.credential,
    grandGuid: r.grandGuid,
    guid: r.guid,
    restoredFrom: r.restoredFrom,
  };
}

async function registerUploaded(entry: RegisterEntry): Promise<void> {
  assertResourceName(entry.name);
  const placement: Placement = entry.datastore
    ? { datastore: entry.datastore }
    : { machine: entry.machine };
  const networkId = await configService.allocateNetworkId({
    floor: await targetFloor({ machine: entry.machine }),
  });
  // A fresh GUID minted before the transfer (so a resume lands in the same staging). The record is a new root, as the one `backup restore` registers: no grandGuid, which would call it a fork and leave it out of backups. Its own snapshots open their own lineage; the source's stay with the source.
  await configService.addRepository(compositeKey(entry.name, entry.tag), {
    repositoryGuid: entry.guid,
    ...newRepoKey(),
    restoredFrom: entry.restoredFrom,
    restored: { from: entry.restoredFrom, at: new Date().toISOString() },
    tag: entry.tag,
    // The image bytes are the source's ciphertext, so the copy unlocks with the source's credential under its new GUID.
    credential: entry.credential,
    networkId,
    placement,
  });
  await warnIfConfigStorageUnenrolled();
  await reconcileBackupSchedules(entry.machine);
}

export async function realUploadDeps(
  signal: AbortSignal,
  opts: {
    datastore?: string;
    debug?: boolean;
    json: boolean;
  }
): Promise<UploadDeps> {
  const listed = await listedRepos();
  const byName = (name: string): ListedRepo | undefined => {
    const exact = listed.find((r) => r.key === name || compositeKey(r.family, r.tag) === name);
    if (exact) return exact;
    const family = listed.filter((r) => r.family === name);
    return family.find((r) => r.isGrand) ?? family[0];
  };
  return {
    assertRsyncCapable: () => assertRsyncCapable(),
    findRepoByGuid: (guid) => {
      const r = listed.find((x) => x.guid === guid);
      return r ? sourceOf(r) : undefined;
    },
    findRepoByName: (name) => {
      const r = byName(name);
      return r ? sourceOf(r) : undefined;
    },
    mintGuid: () => randomUUID(),
    openImportSession: (target: ImportTarget): Promise<ImportSession> =>
      openHelperSession(
        target.machine,
        buildImportCommand({
          renetPath: REMOTE_RENET_PATH,
          guid: target.guid,
          datastore: target.datastore,
          seedGuid: target.seedGuid,
          adoptSha256: target.adoptSha256,
          allocatedBytes: target.allocatedBytes,
        }),
        startImportSession
      ),
    runRsync: (req) =>
      runImageRsync({
        ...req,
        signal,
        onProgress: (p) =>
          progressLine(
            `\r${t('commands.backup.download.progress', { percent: String(p.percentage), speed: p.speed, eta: p.eta })}`
          ),
      }).then((outcome) => {
        progressLine('\n');
        return outcome;
      }),
    hashFile,
    register: registerUploaded,
    sleep,
    now: () => new Date(),
    write: (text) => writeStdout(text),
    progress: opts.json ? undefined : progressLine,
    signal,
    datastorePath: (machine, datastore) => machineDatastorePath(machine, datastore),
    assertCreate: async (name, machine) => {
      // The ops-VM test reads the machine, else the datastore the image lands on.
      await enforceResolvedTarget(CMD.BACKUP_UPLOAD, {
        ref: name,
        ...(machine ? { machine } : {}),
        ...(opts.datastore ? { datastore: opts.datastore } : {}),
      });
      // The upload is registered after its last byte, so a machine that does not say its numbers is found out before the first.
      await targetFloor({ machine });
    },
    knowsOrigin,
    warn: (text) => outputService.warn(text),
    deploy: (name, machine) => postPushDeploy(name, machine, { debug: opts.debug }),
  };
}

export function realStoreFetchDeps(): StoreFetchDeps {
  return {
    resolveLineage,
    snapshotsOf: async (ref, at, store) => {
      const { restoreResolver } = await import('./backup-restore-chunk.js');
      const { repoKey, place: machine } = await resolveRepoRefLocal(ref);
      const repo = await configService.getRepository(repoKey);
      if (!repo) throw new Error(`Repository "${repoKey}" not found in this config.`);
      const named = {
        ...{ key: repoKey, guid: repo.repositoryGuid, lineage: lineageOf(repo) },
        ...(machine === undefined ? {} : { machine }),
        command: 'download' as const,
      };
      return restoreResolver({ named, at, anyStream: false, store });
    },
    mintSession: (lineageGuid, store) =>
      accountServerFetch<RestoreSession>('/account/api/v1/backups/restore-session', {
        method: 'POST',
        body: store === undefined ? { lineageGuid } : { lineageGuid, storeId: store },
      }),
    pickStores: (lineageGuid) => pickStores(lineageGuid),
    apiBase: () => {
      const state = getSubscriptionTokenState();
      const server = state.kind === 'ready' ? state.serverUrl : getSubscriptionServerUrl();
      return `${server}/account/api/v1/backups`;
    },
    renetPath: () => opsExecutorService.getRenetPath(),
    runRenet: spawnRenetWithStdin,
    readHead: async (file, length) => {
      const handle = await open(file, 'r');
      try {
        const buf = Buffer.alloc(length);
        const { bytesRead } = await handle.read(buf, 0, length, 0);
        return buf.subarray(0, bytesRead);
      } finally {
        await handle.close();
      }
    },
    now: () => new Date(),
  };
}

/** Runs renet with the session on stdin (never argv) and collects its output. */
function spawnRenetWithStdin(
  renet: string,
  args: string[],
  stdin: string,
  signal?: AbortSignal
): Promise<RenetRun> {
  return new Promise((resolve, reject) => {
    const child = spawn(renet, args, {
      env: { ...process.env, ...childTelemetryEnv() },
      stdio: ['pipe', 'pipe', 'pipe'],
      signal,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d: Buffer) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-STDERR_TAIL);
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
    child.stdin.on('error', () => undefined);
    child.stdin.end(stdin);
  });
}
