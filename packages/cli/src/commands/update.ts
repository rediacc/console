import { spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import { DEFAULTS, STATUS_DEFAULTS } from '@rediacc/shared/config/defaults';
import { isCooldownExpired } from '@rediacc/shared/update';
import { Command } from 'commander';
import { configFileStorage } from '../adapters/config-file-storage.js';
import { t } from '../i18n/index.js';
import { getSubscriptionServerUrl } from '../services/account/subscription-auth.js';
import { getEffectiveConfigName } from '../services/config/config-name.js';
import { updateSyncedConfig } from '../services/config/synced-write.js';
import { outputService } from '../services/core/output.js';
import { setExitCode, writeStderr } from '../services/core/request-context.js';
import { applyPendingUpdate, getAppliedAtStartup } from '../services/update/background-updater.js';
import { readUpdateState, writeUpdateState } from '../services/update/update-state.js';
import {
  checkForUpdate,
  compareVersions,
  performUpdate,
  resolveChannel,
} from '../services/update/updater.js';
import { handleError } from '../utils/errors.js';
import {
  getInstallMethod,
  getNpmUpdateCommand,
  getOldBinaryPath,
  isSEA,
} from '../utils/platform.js';
import { VERSION } from '../version.js';

/**
 * Handle --channel switch. Returns true if the action is complete (no further update needed).
 */
export async function handleChannelSwitch(
  channel: string,
  options: { force?: boolean; checkOnly?: boolean }
): Promise<boolean> {
  if (!channel) {
    outputService.error(t('commands.update.invalidChannel', { channel }));
    process.exit(1);
  }
  const name = getEffectiveConfigName();
  if (name === DEFAULTS.CONTEXT.CONFIG_NAME) {
    // Ensure the default config exists before writing to it.
    await configFileStorage.getOrCreateDefault();
  } else if (!(await configFileStorage.exists(name))) {
    outputService.error(t('commands.update.configMissing', { name }));
    process.exit(1);
  }
  await updateSyncedConfig(name, (cfg) => ({
    ...cfg,
    account: { ...(cfg.account ?? {}), updateChannel: channel },
  }));
  outputService.success(t('commands.update.channelSet', { channel }));
  return !options.force && !options.checkOnly;
}

/** Say why there is no update in this country, when that is the answer. The installed version goes on. */
function reportRefusal(result: { refusal?: string }): boolean {
  if (!result.refusal) return false;
  outputService.error(result.refusal);
  setExitCode(1);
  return true;
}

/**
 * The update check, ending the command with an error when the release manifest's signature is refused.
 */
async function checkOrRefuse(): ReturnType<typeof checkForUpdate> {
  const result = await checkForUpdate();
  if (result.refused) {
    outputService.error(t('commands.update.failed', { error: t(result.refused) }));
    process.exit(1);
  }
  return result;
}

/**
 * Handle the --check-only flow.
 */
async function handleCheckOnly(): Promise<void> {
  // Show pending staged update info if present
  const state = await readUpdateState();
  if (state.pendingUpdate) {
    outputService.info(t('commands.update.staged', { version: state.pendingUpdate.version }));
  }

  const result = await checkOrRefuse();
  if (reportRefusal(result)) return;
  if (result.updateAvailable) {
    outputService.info(
      t('commands.update.available', {
        version: result.latestVersion!,
        current: result.currentVersion,
      })
    );
    if (result.releaseNotesUrl) {
      outputService.info(t('commands.update.releaseNotes', { url: result.releaseNotesUrl }));
    }
  } else {
    outputService.success(t('commands.update.upToDate', { version: VERSION }));
  }
}

/**
 * Try to apply a pending staged update. Returns true if applied successfully.
 */
async function tryApplyPending(): Promise<boolean> {
  const state = await readUpdateState();
  if (!state.pendingUpdate) return false;

  outputService.info(t('commands.update.downloading', { version: state.pendingUpdate.version }));
  const applied = await applyPendingUpdate();
  if (applied) {
    outputService.success(t('commands.update.success', { from: VERSION, to: applied }));
  }
  return applied !== null;
}

/**
 * Handle the result from performUpdate.
 */
async function handleUpdateResult(
  result: Awaited<ReturnType<typeof performUpdate>>
): Promise<void> {
  if (result.success && result.error === 'commands.update.errors.binaryBusy') {
    writeStderr('\n');
    outputService.info(t('commands.update.stagedFallback', { version: result.toVersion }));
    return;
  }
  if (result.success && result.fromVersion !== result.toVersion) {
    writeStderr('\n');
    outputService.success(
      t('commands.update.success', { from: result.fromVersion, to: result.toVersion })
    );
    const state = await readUpdateState();
    state.pendingUpdate = null;
    state.lastCheckAt = new Date().toISOString();
    await writeUpdateState(state);
    return;
  }
  if (result.success) {
    outputService.success(t('commands.update.upToDate', { version: VERSION }));
    return;
  }
  const failure = result.error ? t(result.error) : t('commands.update.errors.unknown');
  const errorMessage = result.refusal ?? failure;
  outputService.error(t('commands.update.failed', { error: errorMessage }));
  process.exit(1);
}

/**
 * Handle the update execution flow.
 */
async function handleUpdate(force: boolean): Promise<void> {
  // applyPendingUpdate may already have replaced the on-disk binary at startup (index.ts:62). When that happened, the in-memory VERSION constant is the OLD version (baked into the binary that just got replaced), so a naive "VERSION vs manifest" comparison would falsely decide we are still outdated and run selfReplace again, that overwrites .old with the same new version, leaving
  // `current` and `.old` at the same bytes and turning `rdc update --rollback` into a silent no-op.
  //
  // We still call checkForUpdate() so that a release published AFTER the staged version (e.g. startup applied 1.0.7, manifest now at 1.0.8) is not silently missed. The decision uses the effective post-apply version (`appliedAtStartup ?? VERSION`) instead of the stale in-memory VERSION.
  const appliedAtStartup = force ? null : getAppliedAtStartup();
  if (!force && !appliedAtStartup && (await tryApplyPending())) return;

  outputService.info(t('commands.update.checking'));
  const checkResult = await checkOrRefuse();
  if (reportRefusal(checkResult)) return;

  // Effective current = post-apply version if applyPendingUpdate ran this
  // process; otherwise the binary's compiled-in VERSION. checkResult's
  // updateAvailable was computed against the stale in-memory VERSION, so recompute against the effective one, this is what catches "manifest is newer than what we just applied" without re-installing the same version.
  const effectiveCurrent = appliedAtStartup ?? VERSION;
  const newerAvailable =
    !!checkResult.latestVersion && compareVersions(effectiveCurrent, checkResult.latestVersion) < 0;

  if (!force && !newerAvailable) {
    outputService.success(t('commands.update.upToDate', { version: effectiveCurrent }));
    return;
  }

  const targetVersion = checkResult.latestVersion ?? VERSION;
  outputService.info(t('commands.update.downloading', { version: targetVersion }));

  const result = await performUpdate({
    force,
    onProgress: (downloaded, total) => {
      if (total > 0) {
        const percent = Math.round((downloaded / total) * 100);
        writeStderr(`\r${t('commands.update.progress', { percent: percent.toString() })}`);
      }
    },
  });

  await handleUpdateResult(result);
}

/**
 * Handle the --rollback flow.
 */
async function handleRollback(): Promise<void> {
  const oldPath = getOldBinaryPath();

  // Check if .old binary exists
  try {
    await fs.access(oldPath);
  } catch {
    outputService.error(t('commands.update.rollbackNoBackup'));
    process.exit(1);
  }

  try {
    // Optionally validate the .old binary with --warmup
    const warmupResult = spawnSync(oldPath, ['--warmup'], {
      timeout: 10_000,
      stdio: 'ignore',
    });
    if (warmupResult.status !== 0) {
      outputService.error(
        t('commands.update.rollbackFailed', { error: 'Previous binary failed warmup validation' })
      );
      process.exit(1);
    }

    const execPath = process.execPath;
    const execDir = dirname(execPath);
    const rollbackTmp = join(execDir, `.rdc-rollback-${Date.now()}.tmp`);

    // Atomic swap: current → tmp, old → current, delete tmp
    await fs.rename(execPath, rollbackTmp);
    try {
      await fs.rename(oldPath, execPath);
    } catch (err) {
      // Rollback the rollback: restore current binary
      await fs.rename(rollbackTmp, execPath).catch((restoreErr: unknown) => {
        const msg = restoreErr instanceof Error ? restoreErr.message : String(restoreErr);
        writeStderr(
          `CRITICAL: Failed to restore binary during rollback. CLI may be broken. Please reinstall. Error: ${msg}\n`
        );
      });
      throw err;
    }
    await fs.unlink(rollbackTmp).catch(() => {});

    if (process.platform !== 'win32') {
      await fs.chmod(execPath, 0o755);
    }

    // Clear pendingUpdate to prevent re-applying the bad version
    const state = await readUpdateState();
    state.pendingUpdate = null;
    await writeUpdateState(state);

    outputService.success(t('commands.update.rollbackSuccess'));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    outputService.error(t('commands.update.rollbackFailed', { error: message }));
    process.exit(1);
  }
}

/**
 * Show the npm install command to upgrade. Used for --check-only and the main update flow.
 */
function showNpmUpdateHint(): void {
  outputService.info(
    t('commands.update.npmUpdateHint', { command: getNpmUpdateCommand(resolveChannel()) })
  );
}

/**
 * Handle update flow for npm installations.
 * Checks for updates and shows the npm install command.
 */
async function handleNpmUpdate(): Promise<void> {
  outputService.info(t('commands.update.checking'));
  const result = await checkOrRefuse();
  if (reportRefusal(result)) return;

  if (result.updateAvailable) {
    outputService.info(
      t('commands.update.available', {
        version: result.latestVersion!,
        current: result.currentVersion,
      })
    );
    if (result.releaseNotesUrl) {
      outputService.info(t('commands.update.releaseNotes', { url: result.releaseNotesUrl }));
    }
    showNpmUpdateHint();
  } else {
    outputService.success(t('commands.update.upToDate', { version: VERSION }));
  }
}

/**
 * Handle the --status flow.
 */
async function handleStatus(): Promise<void> {
  const state = await readUpdateState();

  const lines: string[] = [];
  lines.push(`Current version: ${VERSION}`);
  lines.push(`Channel: ${resolveChannel()}`);
  lines.push(`Account server: ${getSubscriptionServerUrl()}`);
  lines.push(`Auto-update: ${isSEA() ? 'enabled' : 'disabled (not SEA)'}`);
  lines.push(`Last check: ${state.lastCheckAt ?? STATUS_DEFAULTS.NEVER}`);
  lines.push(`Last attempt: ${state.lastAttemptAt ?? STATUS_DEFAULTS.NEVER}`);
  lines.push(`Consecutive failures: ${state.consecutiveFailures}`);

  if (state.lastError) {
    lines.push(`Last error: ${state.lastError}`);
  }

  if (state.pendingUpdate) {
    lines.push('');
    lines.push('Pending update:');
    lines.push(`  Version: ${state.pendingUpdate.version}`);
    lines.push(`  Downloaded at: ${state.pendingUpdate.downloadedAt}`);
    lines.push(`  Platform: ${state.pendingUpdate.platformKey}`);
    lines.push(`  Apply attempts: ${state.pendingUpdate.applyAttempts ?? 0}`);
  }

  // Next check computation
  if (state.lastAttemptAt) {
    const cooldownExpired = isCooldownExpired(state);
    lines.push('');
    lines.push(
      `Next check: ${cooldownExpired ? 'now (cooldown expired)' : 'waiting for cooldown'}`
    );
  }

  outputService.info(lines.join('\n'));
}

async function showNpmHintIfUpdateAvailable(): Promise<void> {
  const result = await checkOrRefuse();
  if (result.updateAvailable) showNpmUpdateHint();
}

async function dispatchUpdate(
  installMethod: ReturnType<typeof getInstallMethod>,
  force: boolean
): Promise<void> {
  if (installMethod === 'sea') {
    await handleUpdate(force);
  } else if (installMethod === 'npm') {
    await handleNpmUpdate();
  } else {
    outputService.error(t('commands.update.errors.notSEA'));
    process.exit(1);
  }
}

async function runUpdateAction(options: {
  channel?: string;
  status?: boolean;
  rollback?: boolean;
  checkOnly?: boolean;
  force?: boolean;
}): Promise<void> {
  const installMethod = getInstallMethod();

  if (options.channel) {
    const done = await handleChannelSwitch(options.channel, options);
    if (done) return;
  }

  if (options.status) {
    await handleStatus();
    return;
  }

  if (options.rollback) {
    if (installMethod !== 'sea') {
      outputService.error(t('commands.update.rollbackRequiresSEA'));
      process.exit(1);
    }
    await handleRollback();
    return;
  }

  if (options.checkOnly) {
    await handleCheckOnly();
    if (installMethod === 'npm') await showNpmHintIfUpdateAvailable();
    return;
  }

  await dispatchUpdate(installMethod, options.force ?? false);
}

export function registerUpdateCommand(program: Command): void {
  program
    .command('update')
    .summary(t('commands.update.descriptionShort'))
    .description(t('commands.update.description'))
    .option('--force', t('commands.update.force'))
    .option('--check-only', t('commands.update.checkOnly'))
    .option('--rollback', t('commands.update.rollback'))
    .option('--status', t('commands.update.statusDescription'))
    // No .choices(): the channel is a free-form R2 path segment (edge, stable, and per-PR pr-N channels are all legal), so the set is open by design.
    .option('--channel <channel>', t('commands.update.channelDescription'))
    .action(async (options) => {
      try {
        await runUpdateAction(options);
      } catch (error) {
        handleError(error);
      }
    });
}
