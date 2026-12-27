import { t } from '../../i18n/index.js';

/** What is said when the infra push that belongs to a larger command fails: how the machine stands, and the command that goes on. */
export const infraPushFailed = (name: string, error: unknown): string =>
  t('commands.machine.infra.push.failedOnTheWay', {
    name,
    error: error instanceof Error ? error.message : String(error),
  });
