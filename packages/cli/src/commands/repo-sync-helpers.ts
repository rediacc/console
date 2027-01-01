import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import chalk from 'chalk';
import { t } from '../i18n/index.js';
import type { SFTPClientConfig } from '../remote/sftp/index.js';
import {
  formatChangesSummary,
  formatDetailedChanges,
  getRsyncPreview,
  type RsyncChanges,
  type RsyncExecutorOptions,
  rsyncUnusableReason,
} from '../remote/sync/index.js';
import { displayName } from '../remote/sync/rsync-skipped.js';
import { writeStdout } from '../services/core/request-context.js';
import type { getSSHConnectionDetails } from '../services/machine/ssh-connection.js';
import { askBeforeLoss } from '../utils/output-target.js';
import { requirePerson } from '../utils/prompt.js';
import { askWhileSeen } from '../utils/seen-question.js';

export interface SyncUploadOptions {
  team?: string;
  machine?: string;
  repository?: string;
  local?: string[];
  remote?: string;
  remoteFile?: string;
  mirror?: boolean;
  verify?: boolean;
  confirm?: boolean;
  exclude?: string[];
  dryRun?: boolean;
  [key: string]: unknown;
}

export interface SyncDownloadOptions {
  team?: string;
  machine?: string;
  repository?: string;
  local?: string;
  remote?: string;
  remoteFile?: string;
  mirror?: boolean;
  verify?: boolean;
  confirm?: boolean;
  /** With --mirror: delete the local extras without a question. */
  force?: boolean;
  exclude?: string[];
  dryRun?: boolean;
  /** `repo sync status`: also report the files only the local side holds. */
  localOnly?: boolean;
  [key: string]: unknown;
}

export interface ResolvedLocalSource {
  /** Absolute path; directories carry a trailing slash (rsync "contents-of" semantics). */
  path: string;
  /** Absolute path without any trailing slash (for SFTP / stat / basename use). */
  rawPath: string;
  /** True if the path points at a file (not a directory). */
  isFile: boolean;
}

export function withTrailingSlash(p: string): string {
  return p.endsWith('/') ? p : `${p}/`;
}

export interface SyncRemotePaths {
  /** rsync destination path. File mode: no trailing slash. Dir mode: trailing slash. */
  remotePath: string;
  /** SFTP-relative path. File mode: subpath as given (no slash). Dir mode: subpath with trailing slash, or '.' when undefined. */
  sftpRemotePath: string;
}

export function buildSyncRemotePaths(
  baseRemotePath: string,
  remoteSubPath: string | undefined,
  isFile: boolean
): SyncRemotePaths {
  // Strip leading + trailing slashes from the user-provided sub-path so we never produce `path//` or `//path` even if the caller passes a pre-slashed value. In single-file mode the result has no trailing
  // slash; in directory mode we add exactly one.
  const sub = (remoteSubPath ?? '').replaceAll(/^\/+|\/+$/g, '');
  if (isFile) {
    return {
      remotePath: sub ? `${baseRemotePath}/${sub}` : baseRemotePath,
      sftpRemotePath: sub,
    };
  }
  return {
    remotePath: sub ? `${baseRemotePath}/${sub}/` : `${baseRemotePath}/`,
    sftpRemotePath: sub ? `${sub}/` : '.',
  };
}

export function resolveUploadLocalPaths(local: string[] | undefined): ResolvedLocalSource[] {
  const inputs = local && local.length > 0 ? local : [process.cwd()];
  return inputs.map((p) => {
    const rawPath = resolve(p);
    if (!existsSync(rawPath)) {
      throw new Error(t('errors.sync.localPathNotFound', { path: rawPath }));
    }
    const isFile = statSync(rawPath).isFile();
    const path = isFile ? rawPath : withTrailingSlash(rawPath);
    return { path, rawPath, isFile };
  });
}

/**
 * Validate download options: remote/remote-file exclusivity, mirror+file guard,
 * and local-is-directory check when pulling a single file.
 */
export function validateDownloadOptions(options: SyncDownloadOptions): {
  localPath: string;
  isFileMode: boolean;
} {
  if (options.remote && options.remoteFile) {
    throw new Error(t('errors.sync.remoteAndRemoteFile'));
  }
  if (options.remoteFile && options.mirror) {
    throw new Error(t('errors.sync.mirrorWithFile'));
  }
  const localPath = resolve(options.local ?? process.cwd());
  if (options.remoteFile) {
    if (!existsSync(localPath) || !statSync(localPath).isDirectory()) {
      throw new Error(t('errors.sync.remoteFileLocalNotDir', { path: localPath }));
    }
  }
  return { localPath, isFileMode: Boolean(options.remoteFile) };
}

/**
 * Validate upload options: remote/remote-file exclusivity, mirror+file guards,
 * and require a single-file local source when --remote-file is set.
 *
 * Returns the resolved local sources alongside `isFileMode` so callers can
 * thread both into rsync source construction and the SFTP dispatcher.
 */
export function validateUploadOptions(options: SyncUploadOptions): {
  isFileMode: boolean;
  sources: ResolvedLocalSource[];
} {
  if (options.remote && options.remoteFile) {
    throw new Error(t('errors.sync.remoteAndRemoteFile'));
  }
  if (options.remoteFile && options.mirror) {
    throw new Error(t('errors.sync.mirrorWithFile'));
  }
  const sources = resolveUploadLocalPaths(options.local);
  if (options.mirror && sources.some((s) => s.isFile)) {
    throw new Error(t('errors.sync.mirrorWithFile'));
  }
  if (options.remoteFile) {
    if (sources.length !== 1 || !sources[0].isFile) {
      throw new Error(t('errors.sync.remoteFileRequiresSingleFile'));
    }
  }
  return { isFileMode: Boolean(options.remoteFile), sources };
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${Number.parseFloat((bytes / k ** i).toFixed(2))} ${sizes[i]}`;
}

function hasNoChanges(changes: RsyncChanges): boolean {
  return (
    changes.newFiles.length === 0 &&
    changes.modifiedFiles.length === 0 &&
    changes.deletedFiles.length === 0
  );
}

async function interactiveConfirmation(changes: RsyncChanges): Promise<boolean> {
  const readline = await import('node:readline');
  writeStdout(`${formatChangesSummary(changes)}\n`);

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const ask = (): Promise<string> =>
    askWhileSeen(
      'stdout',
      () =>
        new Promise((resolveAnswer) => {
          rl.question(t('prompts.syncConfirm'), (answer) => {
            // Into a pipe nothing echoes the Enter: this ends the line, and a pipe without a reader reports itself here.
            if (process.stdout.isTTY !== true) writeStdout('\n');
            resolveAnswer(answer);
          });
        })
    );

  let answered = false;
  let proceed = false;

  while (!answered) {
    const answer = (await ask()).toLowerCase().trim();
    switch (answer) {
      case 'y':
      case 'yes':
        proceed = true;
        answered = true;
        break;
      case 'n':
      case 'no':
      case '':
        proceed = false;
        answered = true;
        break;
      case 'd':
      case 'details':
        writeStdout(
          `${formatDetailedChanges(changes, {
            colorNew: chalk.green,
            colorModified: chalk.yellow,
            colorDeleted: chalk.red,
            colorDim: chalk.dim,
          })}\n`
        );
        writeStdout(`\n${formatChangesSummary(changes)}\n`);
        break;
      default:
        writeStdout(`${t('prompts.syncConfirmHelp')}\n`);
    }
  }

  rl.close();
  return proceed;
}

export async function handleConfirmMode(
  rsyncOptions: RsyncExecutorOptions,
  options: { confirm?: boolean; dryRun?: boolean }
): Promise<boolean> {
  if (!options.confirm || options.dryRun) return true;
  // `--confirm` asks for a person's look at the changes, so no `--yes` stands in for it.
  requirePerson(t('commands.sync.confirmQuestion'));

  writeStdout(`${t('commands.sync.previewingChanges')}\n`);

  const changes = await getRsyncPreview(rsyncOptions);

  if (hasNoChanges(changes)) {
    writeStdout(`${t('commands.sync.noChanges')}\n`);
    return false;
  }

  const proceed = await interactiveConfirmation(changes);
  if (!proceed) {
    writeStdout(`${t('commands.sync.cancelled')}\n`);
    return false;
  }

  return true;
}

/**
 * Before `repo sync download --mirror` deletes what only the local side holds: ask with the number, or refuse without a
 * terminal unless `--force`. A `--confirm` run has shown the deletions and been answered already. An rsync that is
 * missing or cannot start is left to the transfer, which refuses a mirror by name.
 */
export async function assertLocalDeletionsAgreed(
  rsyncOptions: RsyncExecutorOptions,
  options: { mirror?: boolean; confirm?: boolean; dryRun?: boolean; force?: boolean },
  localPath: string
): Promise<void> {
  if (!options.mirror || options.dryRun || options.confirm || options.force) return;
  if ((await rsyncUnusableReason()) !== undefined) return;
  let count: number;
  try {
    count = (await getRsyncPreview(rsyncOptions)).deletedFiles.length;
  } catch (error) {
    if (isRsyncNotFoundError(error)) return;
    throw error;
  }
  if (count === 0) return;
  const about = { count, path: localPath };
  await askBeforeLoss(
    t('errors.sync.mirrorDeletesQuestion', about),
    t('errors.sync.mirrorDeletes', about),
    options
  );
}

const LOCAL_ONLY_SHOWN = 10;

/**
 * `repo sync status` compares in the download direction, where rsync lists a file only the local side holds solely as a
 * deletion of a mirror run. The preview runs as a mirror, so those deletions are the local-only files: shown under their own
 * heading, never as pending changes, and never folded into "in sync".
 */
export async function handleDryRun(
  rsyncOptions: RsyncExecutorOptions,
  opts: { localOnly?: boolean } = {}
): Promise<void> {
  writeStdout(`${t('commands.sync.dryRunHeader')}\n`);
  const changes = await getRsyncPreview(rsyncOptions);
  if (!opts.localOnly) {
    writeStdout(`${formatChangesSummary(changes)}\n`);
    return;
  }
  const localOnly = changes.deletedFiles;
  const remoteChanges: RsyncChanges = { ...changes, deletedFiles: [] };
  if (localOnly.length === 0) {
    writeStdout(`${formatChangesSummary(remoteChanges)}\n`);
    return;
  }
  const lines: string[] = [];
  const hasRemoteChanges =
    remoteChanges.newFiles.length +
      remoteChanges.modifiedFiles.length +
      remoteChanges.newDirs.length >
    0;
  if (hasRemoteChanges) lines.push(formatChangesSummary(remoteChanges));
  lines.push(t('commands.sync.status.localOnly', { count: localOnly.length }));
  for (const name of localOnly.slice(0, LOCAL_ONLY_SHOWN)) lines.push(`  ${displayName(name)}`);
  if (localOnly.length > LOCAL_ONLY_SHOWN) {
    lines.push(
      t('commands.sync.status.localOnlyMore', { count: localOnly.length - LOCAL_ONLY_SHOWN })
    );
  }
  writeStdout(`${lines.join('\n')}\n`);
}

export interface SyncConnectionContext {
  details: Awaited<ReturnType<typeof getSSHConnectionDetails>>;
  remotePath: string;
  sftpRemotePath: string;
  /** The repo's remote root that `--remote`/`--remote-file` are relative to. */
  baseRemotePath?: string;
  /** Connect options for the SFTP fallback; leased from the pool when rsync is absent. */
  sftpConfig: SFTPClientConfig;
  /** What rsync starts on the machine for a repository without a key of its own; absent, the key confines the transfer. */
  remoteRsyncPath?: string;
}

export function isRsyncNotFoundError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.message.includes('rsync not found')) return true;
  // Older rsync (<3.2.3) doesn't recognize --mkpath; treat that as a
  // "fallback to SFTP" signal rather than failing the upload outright. The error surface from rsync is an unrecognized-option message on stderr which carries through to the wrapped Error.message.
  if (err.message.includes('--mkpath')) return true;
  return false;
}
