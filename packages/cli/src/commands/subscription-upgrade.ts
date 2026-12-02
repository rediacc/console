/**
 * `plan upgrade`: opens the portal Subscription page, where the owner picks a plan, floating licences and a term
 * (PLAN-pricing-billing-upgrade Design 2). The plan switches on at once and a manual invoice follows, payable by bank
 * transfer. The CLI never raises the invoice itself: the upgrade needs the owner's portal session and a complete
 * billing profile, so it points there rather than doing it.
 */

import { t } from '../i18n/index.js';
import {
  getSubscriptionServerUrl,
  normalizeServerUrl,
} from '../services/account/subscription-auth.js';
import { outputService } from '../services/core/output.js';
import { getOutputFormat } from '../utils/errors.js';
import { openBrowser } from '../utils/open-browser.js';

export interface SubscriptionUpgradeOptions {
  /** Print the link without opening a browser. */
  open?: boolean;
  server?: string;
}

/** The portal page the upgrade flow lives on, under the account server the config names. */
export function upgradeUrl(serverUrl: string): string {
  return `${normalizeServerUrl(serverUrl)}/account/subscription`;
}

export function executeSubscriptionUpgrade(options: SubscriptionUpgradeOptions = {}): void {
  const url = upgradeUrl(getSubscriptionServerUrl(options.server));
  const opened = options.open === false ? false : openBrowser(url);
  const format = getOutputFormat();
  if (format !== 'table') {
    outputService.print({ url, opened }, format);
    return;
  }
  outputService.info(t('commands.plan.upgrade.message', { url }));
}
