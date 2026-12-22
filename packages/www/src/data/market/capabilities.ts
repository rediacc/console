import type { CapabilityId } from './types';

/** One idea, one label: a row's heading, wherever the row is drawn. */
export const CAPABILITIES: Readonly<Record<CapabilityId, `market.capabilities.${string}`>> = {
  'copy-holds': 'market.capabilities.copyHolds',
  'run-a-copy': 'market.capabilities.runACopy',
  'move-provider': 'market.capabilities.moveProvider',
  'whole-machine': 'market.capabilities.wholeMachine',
  'start-from-backup': 'market.capabilities.startFromBackup',
  'restore-elsewhere': 'market.capabilities.restoreElsewhere',
  protects: 'market.capabilities.protects',
  'locked-backups': 'market.capabilities.lockedBackups',
  'copy-with-data': 'market.capabilities.copyWithData',
  'backup-holds': 'market.capabilities.backupHolds',
  'move-server': 'market.capabilities.moveServer',
  'deploy-on-push': 'market.capabilities.deployOnPush',
};
