/** The backup strategies of a config: the part of the config service that reads and edits them. */

import type {
  BackupStrategyConfig,
  BackupStrategyDestination,
  RdcConfig,
} from '../../types/index.js';
import {
  applyDestinationRemoval,
  applyDestinationUpsert,
  strategyUpdate,
  withStrategies,
} from './backup-strategy-edits.js';
import { ConfigAccessService } from './config-access.js';
import { updateSyncedConfig } from './synced-write.js';
export abstract class ConfigBackupStrategyService extends ConfigAccessService {
  async getBackupStrategy(strategyName: string): Promise<BackupStrategyConfig | undefined> {
    const config = await this.requireSelfHosted();
    return config.resources?.backupStrategies?.[strategyName];
  }

  async listBackupStrategies(): Promise<Record<string, BackupStrategyConfig>> {
    const config = await this.requireSelfHosted();
    return config.resources?.backupStrategies ?? {};
  }

  async setBackupStrategy(
    strategyName: string,
    update: Partial<BackupStrategyConfig>,
    recheck?: (before: RdcConfig, after: RdcConfig) => void
  ): Promise<void> {
    await this.editBackupStrategies(strategyUpdate(strategyName, update, recheck));
  }

  async removeBackupStrategy(strategyName: string): Promise<void> {
    await this.editBackupStrategies((strategies) => {
      delete strategies[strategyName];
    });
  }

  async addBackupDestination(strategyName: string, dest: BackupStrategyDestination): Promise<void> {
    const current = await this.requireSelfHosted();
    // Checked up front for the teaching error; the edit below re-checks against the document it is given.
    if (!Object.hasOwn(current.resources?.backupStrategies ?? {}, strategyName)) {
      throw new Error(
        `Backup strategy "${strategyName}" not found. Create it first with: rdc backup strategy set ${strategyName} --cron "..."`
      );
    }
    await this.editBackupStrategies((strategies) =>
      applyDestinationUpsert(strategies, strategyName, dest)
    );
  }

  async removeBackupDestination(strategyName: string, destName: string): Promise<void> {
    await this.editBackupStrategies((strategies) =>
      applyDestinationRemoval(strategies, strategyName, destName)
    );
  }

  /**
   * Edit `resources.backupStrategies` of the active config through the synced write path. `edit`
   * mutates a copy taken from the document being written, so a push that replays after a version
   * conflict applies it to the fresh server copy.
   */
  private async editBackupStrategies(
    edit: (strategies: Record<string, BackupStrategyConfig>, cfg: RdcConfig) => void
  ): Promise<void> {
    const configName = this.getEffectiveConfigName();
    await this.requireSelfHosted(configName);
    await updateSyncedConfig(configName, (cfg) => {
      const strategies: Record<string, BackupStrategyConfig> = {
        ...(cfg.resources?.backupStrategies ?? {}),
      };
      edit(strategies, cfg);
      return withStrategies(cfg, strategies);
    });
  }
}
