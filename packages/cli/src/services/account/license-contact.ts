/**
 * What a customer is told before the first machine is set up, by whichever command does it (`machine setup`, `machine
 * provision`, `cluster create`, `--provision`): the machine will contact the account server for its
 * licenses, what it sends, and how often. The answer given in a terminal is kept in the settings (`state.licenseContact`)
 * per server, so it is asked once. `--yes` shows the notice and goes on; it is not an answer, so nothing is stored.
 */

import { LEGAL_URLS } from '@rediacc/shared/legal';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import { consentText } from '../../i18n/consent.js';
import { t } from '../../i18n/index.js';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { ValidationError } from '../../utils/errors.js';
import { askConfirm } from '../../utils/prompt.js';
import { expectedAccountServerOrigin } from '../backup/backup-store-universe.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { yesGiven } from '../core/request-context.js';
import { getSubscriptionServerUrl } from './subscription-auth.js';

/** Throws unless the contact is confirmed. Runs before the first byte reaches the machine. */
export async function confirmLicenseContact(): Promise<void> {
  const server = expectedAccountServerOrigin() ?? getSubscriptionServerUrl();
  const known = (await configService.getCurrent())?.state?.licenseContact;
  if (known?.server === server) return;

  const notice = consentText('cliContactNotice', { server, url: LEGAL_URLS.privacy });
  if (yesGiven()) {
    outputService.info(notice);
    return;
  }
  if (process.stdin.isTTY !== true || process.stdout.isTTY !== true || isAgentEnvironment()) {
    throw new ValidationError(`${notice} ${t('commands.machine.setup.contactNeedsYes')}`);
  }
  if (!(await askConfirm(`${notice} ${consentText('cliContactQuestion')}`))) {
    throw new ValidationError(consentText('cliContactDeclined'));
  }
  await configFileStorage.updateState(configService.getEffectiveConfigName(), (config) => ({
    ...config,
    state: {
      ...(config.state ?? {}),
      licenseContact: { server, confirmedAt: new Date().toISOString() },
    },
  }));
}
