import { SUBSCRIPTION_DEFAULTS } from '@rediacc/shared/config';
import { t } from '../i18n/index.js';
import { planName } from '../services/account/plan-name.js';
import type { ClaimTerms } from '../services/account/subscription-device-auth.js';
import { outputService } from '../services/core/output.js';
import { telemetryService } from '../services/telemetry/telemetry.js';
import { outputSubscriptionScope } from './subscription-scope-output.js';

export function setSubscriptionTelemetryContext(input: {
  subscriptionId?: string;
  planCode?: string;
  status?: string;
  source: string;
}): void {
  if (!input.subscriptionId && !input.planCode && !input.status) {
    return;
  }

  telemetryService.setUserContext({
    subscriptionId: input.subscriptionId,
    subscriptionPlanCode: input.planCode,
    subscriptionStatus: input.status,
    subscriptionSource: input.source,
  });
}

/** The one terms line of the login summary: accepted, pending with an accept URL, or pending. */
function termsSummaryLine(terms: ClaimTerms): string {
  if (terms.accepted) {
    return t('commands.auth.login.termsAccepted', {
      version: terms.acceptedVersion ?? terms.latest,
    });
  }
  if (terms.acceptUrl) {
    return t('commands.auth.login.termsPendingAccept', {
      url: terms.url,
      acceptUrl: terms.acceptUrl,
    });
  }
  return t('commands.auth.login.termsPending', { url: terms.url });
}

/**
 * The post-login summary. One renderer for both login paths (an explicit
 * `--token` and the device-code flow), which had drifted into two copies of the
 * same four lines.
 */
export function renderLoginSummary(
  status: {
    orgName?: string;
    planCode?: string;
    pricingBasis?: string;
    activeMachineCount?: number;
    maxMachines?: number;
    overLimitCount?: number;
    monthlyMachines?: { licensedThisMonth: number; limitThisMonth: number };
  },
  teamName: string | undefined,
  serverUrl: string,
  terms?: ClaimTerms
): void {
  outputService.success(t('commands.auth.login.success'));
  outputSubscriptionScope({ orgName: status.orgName, teamName, serverUrl });
  outputService.info(
    t('commands.auth.login.plan', {
      plan: status.planCode
        ? planName(status.planCode, status.pricingBasis)
        : SUBSCRIPTION_DEFAULTS.UNKNOWN_PLAN,
    })
  );
  outputService.info(
    t('commands.auth.login.machines', {
      active: status.activeMachineCount ?? 0,
      max: status.maxMachines ?? SUBSCRIPTION_DEFAULTS.UNKNOWN_QUOTA,
    })
  );
  if (status.monthlyMachines) {
    // The line `plan status` prints, without the indent it has under that command's heading.
    outputService.info(
      t('commands.plan.status.remoteMonthlyMachines', {
        used: status.monthlyMachines.licensedThisMonth,
        max: status.monthlyMachines.limitThisMonth,
      }).trim()
    );
  }
  if (terms) {
    outputService.info(termsSummaryLine(terms));
  }
  // Machines over the limit keep renewing, but new servers, copies, moves and restores are refused, so say it at login rather than at the next `repo create`.
  if ((status.overLimitCount ?? 0) > 0) {
    outputService.warn(
      t('commands.auth.login.machinesOverLimit', { count: status.overLimitCount })
    );
  }
}
