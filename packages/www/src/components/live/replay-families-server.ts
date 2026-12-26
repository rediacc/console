/**
 * Server only: every family the website draws, imported statically and held (replay-families.ts holdFamilies), so
 * server rendering draws each family at once and never streams a Suspense fallback. Imported for its effect by the
 * .astro files that render a family (HomeChatStage, SolutionChatStage, RunStill); never from an island, where
 * it would put every family back in the player's first JavaScript.
 */
import BackupVault from '@rediacc/account-ui/run-animations/families/backup-vault';
import CowClone from '@rediacc/account-ui/run-animations/families/cow-clone';
import Destructive from '@rediacc/account-ui/run-animations/families/destructive';
import HealthCheck from '@rediacc/account-ui/run-animations/families/health-check';
import Inspect from '@rediacc/account-ui/run-animations/families/inspect';
import Transfer from '@rediacc/account-ui/run-animations/families/transfer';
import { holdFamilies } from './replay-families';

holdFamilies({
  'cow-clone': CowClone,
  'backup-vault': BackupVault,
  transfer: Transfer,
  'health-check': HealthCheck,
  inspect: Inspect,
  destructive: Destructive,
});
