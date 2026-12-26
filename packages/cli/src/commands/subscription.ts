import { Command } from 'commander';
import { t } from '../i18n/index.js';
import { handleError } from '../utils/errors.js';
import { registerPlanMachinesCommands } from './plan-machines.js';
import { sensitiveArgument } from './sensitive-argument.js';
import {
  executeMachineStatus,
  executeSubscriptionRefresh,
  executeSubscriptionStatus,
} from './subscription-actions.js';
import { executeSubscriptionRedeem } from './subscription-redeem.js';
import { executeSubscriptionRetire } from './subscription-retire.js';
import { executeSubscriptionUpgrade } from './subscription-upgrade.js';

/** `rdc plan status|machines|refresh|retire|redeem`: the plan, its machines and the repository licences. */
export function registerPlanCommands(program: Command): void {
  const plan = program
    .command('plan')
    .summary(t('commands.plan.descriptionShort'))
    .description(t('commands.plan.description'));

  // plan status [-m <machine>]
  // No -m = the account view. With -m = that machine's activation state plus its
  // per-repo license table (what `activation status` and `repo status` used to be).
  plan
    .command('status')
    .summary(t('commands.plan.status.descriptionShort'))
    .description(t('commands.plan.status.description'))
    .option('-m, --machine <name>', t('options.machine'))
    .option('--all', t('commands.plan.status.optionAll'))
    .action(async (options) => {
      try {
        if (options.machine) {
          await executeMachineStatus(options.machine);
          return;
        }
        await executeSubscriptionStatus({ all: options.all });
      } catch (error) {
        handleError(error);
      }
    });

  registerPlanMachinesCommands(plan);

  // plan retire <guid> [--force] | --expired [--apply]; -y/--yes is the global option (the single-GUID prompt).
  plan
    .command('retire')
    .summary(t('commands.plan.retire.descriptionShort'))
    .description(t('commands.plan.retire.description'))
    .argument('[guid]', t('commands.plan.retire.argGuid'))
    .option('--force', t('commands.plan.retire.optionForce'))
    .option('--expired', t('commands.plan.retire.optionExpired'))
    .option('--apply', t('commands.plan.retire.optionApply'))
    .action(async (guid: string | undefined, options) => {
      try {
        await executeSubscriptionRetire(guid, options);
      } catch (error) {
        handleError(error);
      }
    });

  // plan redeem <code>; -y/--yes is the global option (the confirmation after the terms).
  plan
    .command('redeem')
    .summary(t('commands.plan.redeem.descriptionShort'))
    .description(t('commands.plan.redeem.description'))
    .addArgument(sensitiveArgument('<code>', t('commands.plan.redeem.argCode')))
    .action(async (code: string, options) => {
      try {
        await executeSubscriptionRedeem(code, options);
      } catch (error) {
        handleError(error);
      }
    });

  // plan upgrade [--no-open]: the portal Subscription page, where the owner upgrades (Design 2).
  plan
    .command('upgrade')
    .summary(t('commands.plan.upgrade.descriptionShort'))
    .description(t('commands.plan.upgrade.description'))
    .option('--no-open', t('commands.plan.upgrade.optionNoOpen'))
    .action((options) => {
      try {
        executeSubscriptionUpgrade({ open: options.open });
      } catch (error) {
        handleError(error);
      }
    });

  // plan refresh [-m <machine>] [--repo <ref>]
  //
  // A PLAIN LEAF: it carries an .action() and MUST NOT grow subcommands. It used to be an actionable parent (an .action() plus `activation`/`repos`/`repo` children) with a .requiredOption('-m'), and Commander walks the parent chain in _checkForMissingMandatoryOptions(), so that required flag fired for every child too and bound to the parent even when typed after the subcommand.
  // Scope is chosen by flags now: none = account, -m = machine, --repo = one repo.
  plan
    .command('refresh')
    .summary(t('commands.plan.refresh.descriptionShort'))
    .description(t('commands.plan.refresh.description'))
    .option('-m, --machine <name>', t('options.machine'))
    .option('--repo <ref>', t('options.repoRef'))
    .option('--adopt-origin', t('commands.plan.refresh.adoptOrigin'))
    .action(async (options) => {
      try {
        await executeSubscriptionRefresh(options);
      } catch (error) {
        handleError(error);
      }
    });
}

// Re-export execution functions so existing consumers (tests) continue to work
export {
  executeAccountRefresh,
  executeMachineRefresh,
  executeMachineStatus,
  executeRepoLicenseRefresh,
  executeSubscriptionStatus,
} from './subscription-actions.js';
