/** The second step of `backup strategy set --retention`: the rule goes to the account server. */

import { t } from '../i18n/index.js';
import { hasAccountToken, pushStrategyRetention } from '../services/backup/backup-retention.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { CliExitError } from '../utils/cli-exit-error.js';

function sayPushed(name: string, pushed: number): void {
  if (pushed > 0) {
    outputService.info(t('commands.backup.strategy.set.retentionPushed', { count: pushed }));
    return;
  }
  outputService.warn(
    `The retention of strategy "${name}" is saved and was sent for no repository, so it deletes nothing now`
  );
}

/**
 * Apply a just-saved strategy retention to the lineages the strategy covers. The config write has
 * already happened, so a server that cannot be reached is a warning, not a failed command.
 */
export async function applyRetentionNow(name: string): Promise<void> {
  const strategy = await configService.getBackupStrategy(name);
  if (!strategy?.retention) return;
  if (!hasAccountToken()) {
    outputService.warn(t('commands.backup.strategy.set.retentionNotPushed', { strategy: name }));
    return;
  }
  try {
    const { pushed } = await pushStrategyRetention(strategy, { name, overwrite: true });
    sayPushed(name, pushed);
  } catch (error) {
    // A 4xx is the server's verdict on this retention (plan limits, bad values): retrying cannot help, so it fails the command with the server's message. A 408 or 429 is not a verdict, a later run succeeds, so it warns like every other failure (an unreachable server, a 5xx, or a local error with no HTTP status).
    const status = (error as { status?: unknown } | null)?.status;
    // A passkey that was declined, not given in time or not taken is a verdict too, of the person.
    const refused = error instanceof CliExitError;
    const transient = status === 408 || status === 429;
    const verdict = typeof status === 'number' && status >= 400 && status < 500 && !transient;
    if (refused || verdict) {
      outputService.warn(
        `Strategy "${name}" is saved in this config, with a retention that the server did not take`
      );
      throw error;
    }
    outputService.warn(
      t('commands.backup.strategy.set.retentionPushFailed', {
        strategy: name,
        reason: error instanceof Error ? error.message : String(error),
      })
    );
  }
}
