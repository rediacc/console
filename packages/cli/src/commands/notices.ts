import { Command } from 'commander';
import { t } from '../i18n/index.js';
import { handleError } from '../utils/errors.js';
import { executeSubscriptionNotices } from './subscription-notices.js';

/** `rdc notices`: the account notices addressed to this sign-in. */
export function registerNoticesCommand(program: Command): void {
  // notices [--all] [--unread] [--mark-read]
  program
    .command('notices')
    .summary(t('commands.notices.descriptionShort'))
    .description(t('commands.notices.description'))
    .option('--all', t('commands.subscription.notices.optionAll'))
    .option('--unread', t('commands.subscription.notices.optionUnread'))
    .option('--mark-read', t('commands.subscription.notices.optionMarkRead'))
    .action(async (options) => {
      try {
        await executeSubscriptionNotices(options);
      } catch (error) {
        handleError(error);
      }
    });
}
