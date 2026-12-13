/**
 * The run animation families the website draws, imported one file each by deep path. Never the package index
 * or `defaultFamilies`: those glob all twelve families, and RunAnimation.tsx also pulls the contract's zod
 * schemas, about 170 KB minified that no replay here needs.
 */
import BackupVault from '@rediacc/account-ui/run-animations/families/backup-vault';
import CowClone from '@rediacc/account-ui/run-animations/families/cow-clone';
import HealthCheck from '@rediacc/account-ui/run-animations/families/health-check';
import Transfer from '@rediacc/account-ui/run-animations/families/transfer';
import type { FamilyComponent } from '@rediacc/account-ui/run-animations/RunAnimation';
import type { ReplayFamily } from './family-replay-data';

export const replayFamilies: Readonly<Record<ReplayFamily, FamilyComponent>> = {
  'cow-clone': CowClone,
  'backup-vault': BackupVault,
  transfer: Transfer,
  'health-check': HealthCheck,
};
