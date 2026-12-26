/**
 * `plan redeem <code>`: redeem a campaign code for the organization of the current sign-in
 * (agent/plans/PLAN-pricing-coupons.md Design 5, ruling R6).
 *
 * The campaign's terms come first (`GET /redeem/preview`, no sign-in): the name, each effect with its
 * duration, the window and the terms text. Redeeming then calls `POST /redeem/token` with the login token's
 * `campaign:redeem` scope and the terms version that was shown, after a confirmation (`--yes` skips it).
 * A login made before the scope existed is refused with 403, and the hint says to log in again.
 */

import { t } from '../i18n/index.js';
import { type AccountFetchError, accountServerFetch } from '../services/account/account-client.js';
import { getSubscriptionTokenState } from '../services/account/subscription-auth.js';
import { outputService } from '../services/core/output.js';
import { EXIT_CODES } from '../types/index.js';
import { CliExitError } from '../utils/cli-exit-error.js';
import { getOutputFormat, ValidationError } from '../utils/errors.js';
import { askConfirm } from '../utils/prompt.js';
import {
  assertSubscriptionScopeMatchesConfig,
  unreadyTokenDiagnostic,
} from './subscription-token-guard.js';

const PREVIEW_PATH = '/account/api/v1/redeem/preview';
const REDEEM_PATH = '/account/api/v1/redeem/token';
const GIB = 1024 ** 3;

export interface SubscriptionRedeemOptions {
  yes?: boolean;
}

interface WireEffect {
  dimension: string;
  op: 'add' | 'set';
  amount: number;
  planCode?: string;
  duration: 'permanent' | 'until' | 'days';
  untilAt?: string;
  days?: number;
}

interface CampaignPreview {
  code: string;
  name: string;
  status: 'active' | 'paused' | 'ended';
  startsAt: string;
  endsAt: string;
  termsText: string;
  termsVersion: number;
  effects: WireEffect[];
}

interface Redemption {
  id: string;
  code: string;
  name: string;
  expiresAt: string | null;
}

/** The dimension names, each as its own literal key so the key-usage gate sees them. */
const DIMENSION_LABELS: Record<string, () => string> = {
  maxRepositorySizeGb: () => t('commands.plan.redeem.dimension.maxRepositorySizeGb'),
  maxRepoLicenseIssuancesPerMonth: () =>
    t('commands.plan.redeem.dimension.maxRepoLicenseIssuancesPerMonth'),
  storageQuotaBytes: () => t('commands.plan.redeem.dimension.storageQuotaBytes'),
  forensicsQuotaBytes: () => t('commands.plan.redeem.dimension.forensicsQuotaBytes'),
  maxUsers: () => t('commands.plan.redeem.dimension.maxUsers'),
  maxRepositories: () => t('commands.plan.redeem.dimension.maxRepositories'),
  maxCpusPerMachine: () => t('commands.plan.redeem.dimension.maxCpusPerMachine'),
  floatingLicences: () => t('commands.plan.redeem.dimension.floatingLicences'),
  plan: () => t('commands.plan.redeem.dimension.plan'),
  discountPercent: () => t('commands.plan.redeem.dimension.discountPercent'),
  discountFixedCents: () => t('commands.plan.redeem.dimension.discountFixedCents'),
};

function amountText(effect: WireEffect): string {
  switch (effect.dimension) {
    case 'storageQuotaBytes':
    case 'forensicsQuotaBytes':
      return `${Math.round((effect.amount / GIB) * 100) / 100} GiB`;
    case 'maxRepositorySizeGb':
      return `${effect.amount} GB`;
    case 'discountPercent':
      return `${effect.amount}%`;
    case 'discountFixedCents':
      return (effect.amount / 100).toFixed(2);
    case 'plan':
      return effect.planCode ?? '';
    default:
      return String(effect.amount);
  }
}

function durationText(effect: WireEffect): string {
  if (effect.duration === 'until' && effect.untilAt) {
    return t('commands.plan.redeem.durationUntil', { date: effect.untilAt.slice(0, 10) });
  }
  if (effect.duration === 'days' && effect.days !== undefined) {
    return t('commands.plan.redeem.durationDays', { days: effect.days });
  }
  return t('commands.plan.redeem.durationPermanent');
}

/** One line: "Hosted backup storage: +50 GiB (for 30 days after redemption)". */
export function describeRedeemEffect(effect: WireEffect): string {
  const label = DIMENSION_LABELS[effect.dimension]?.() ?? effect.dimension;
  const amount = amountText(effect);
  const value = effect.op === 'add' && effect.dimension !== 'plan' ? `+${amount}` : amount;
  return t('commands.plan.redeem.effectLine', {
    dimension: label,
    value,
    duration: durationText(effect),
  });
}

function printTerms(preview: CampaignPreview): void {
  outputService.info(
    t('commands.plan.redeem.campaign', { name: preview.name, code: preview.code })
  );
  for (const effect of preview.effects) {
    outputService.info(`  ${describeRedeemEffect(effect)}`);
  }
  outputService.info(
    t('commands.plan.redeem.window', {
      from: preview.startsAt.slice(0, 10),
      to: preview.endsAt.slice(0, 10),
    })
  );
  outputService.info(preview.termsText);
}

/** Each refusal the account server answers, as its own literal message key and the exit code of its class. */
const REFUSALS: Record<string, { code: string; message: () => string; exitCode: number }> = {
  CAMPAIGN_NOT_FOUND: {
    code: 'CAMPAIGN_NOT_FOUND',
    message: () => t('commands.plan.redeem.refusal.notFound'),
    exitCode: EXIT_CODES.NOT_FOUND,
  },
  CAMPAIGN_EMAIL_UNVERIFIED: {
    code: 'CAMPAIGN_EMAIL_UNVERIFIED',
    message: () => t('commands.plan.redeem.refusal.emailUnverified'),
    exitCode: EXIT_CODES.PERMISSION_DENIED,
  },
  CAMPAIGN_NOT_STARTED: {
    code: 'CAMPAIGN_NOT_STARTED',
    message: () => t('commands.plan.redeem.refusal.notStarted'),
    exitCode: EXIT_CODES.API_ERROR,
  },
  CAMPAIGN_WINDOW_CLOSED: {
    code: 'CAMPAIGN_WINDOW_CLOSED',
    message: () => t('commands.plan.redeem.refusal.windowClosed'),
    exitCode: EXIT_CODES.API_ERROR,
  },
  CAMPAIGN_PAUSED: {
    code: 'CAMPAIGN_PAUSED',
    message: () => t('commands.plan.redeem.statusPaused'),
    exitCode: EXIT_CODES.API_ERROR,
  },
  CAMPAIGN_ENDED: {
    code: 'CAMPAIGN_ENDED',
    message: () => t('commands.plan.redeem.statusEnded'),
    exitCode: EXIT_CODES.API_ERROR,
  },
  CAMPAIGN_EXHAUSTED: {
    code: 'CAMPAIGN_EXHAUSTED',
    message: () => t('commands.plan.redeem.refusal.exhausted'),
    exitCode: EXIT_CODES.API_ERROR,
  },
  CAMPAIGN_ORG_REDEEMED: {
    code: 'CAMPAIGN_ORG_REDEEMED',
    message: () => t('commands.plan.redeem.refusal.orgRedeemed'),
    exitCode: EXIT_CODES.API_ERROR,
  },
  CAMPAIGN_EMAIL_REDEEMED: {
    code: 'CAMPAIGN_EMAIL_REDEEMED',
    message: () => t('commands.plan.redeem.refusal.emailRedeemed'),
    exitCode: EXIT_CODES.API_ERROR,
  },
  CAMPAIGN_IP_UNKNOWN: {
    code: 'CAMPAIGN_IP_UNKNOWN',
    message: () => t('commands.plan.redeem.refusal.ipUnknown'),
    exitCode: EXIT_CODES.INVALID_ARGUMENTS,
  },
  CAMPAIGN_TERMS_CHANGED: {
    code: 'CAMPAIGN_TERMS_CHANGED',
    message: () => t('commands.plan.redeem.refusal.termsChanged'),
    exitCode: EXIT_CODES.API_ERROR,
  },
};

/** A token without the `campaign:redeem` scope is told to log in again; each campaign refusal gets its own code and message, origin user. */
function redeemFailure(error: unknown): Error {
  const failure = error as Partial<AccountFetchError> | null;
  if (failure?.status === 403 && /Missing required scope/.test(failure.message ?? '')) {
    return new ValidationError(t('commands.plan.redeem.needsRelogin'));
  }
  const code = failure?.code ?? failure?.details?.code;
  // The per-IP refusal is a rate limit, not a general failure: its own code and the rate-limited exit.
  if (failure?.status === 429 && code === 'CAMPAIGN_IP_LIMIT') {
    return new CliExitError(
      'CAMPAIGN_IP_LIMIT',
      failure.message ?? t('commands.plan.redeem.ipLimit'),
      {
        exitCode: EXIT_CODES.RATE_LIMITED,
        retryable: false,
      }
    );
  }
  const refusal = typeof code === 'string' ? REFUSALS[code] : undefined;
  if (refusal) {
    return new CliExitError(refusal.code, refusal.message(), {
      exitCode: refusal.exitCode,
      retryable: false,
    });
  }
  return error instanceof Error ? error : new Error(String(error));
}

/** The checks before any call: a well-formed code and a ready login scoped to this config. */
async function assertCanRedeem(codeArg: string): Promise<string> {
  const code = codeArg.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{2,31}$/.test(code)) {
    throw new ValidationError(t('commands.plan.redeem.badCode', { code: codeArg }));
  }
  const tokenState = getSubscriptionTokenState();
  if (tokenState.kind !== 'ready') {
    throw new ValidationError(unreadyTokenDiagnostic(tokenState));
  }
  await assertSubscriptionScopeMatchesConfig(tokenState.token);
  return code;
}

/** A paused or ended campaign is refused before the confirmation (its terms were shown for a table or a prompt); the rest waits for the confirmation. */
function assertActive(preview: CampaignPreview): void {
  if (preview.status === 'active') return;
  throw new ValidationError(
    preview.status === 'paused'
      ? t('commands.plan.redeem.statusPaused')
      : t('commands.plan.redeem.statusEnded')
  );
}

/** Whether the terms were accepted: `--yes`, else a prompt on a terminal, else a refusal. */
function termsAccepted(
  preview: CampaignPreview,
  options: SubscriptionRedeemOptions
): Promise<boolean> {
  if (options.yes) return Promise.resolve(true);
  if (process.stdin.isTTY !== true) {
    throw new ValidationError(t('commands.plan.redeem.needsYes'));
  }
  return askConfirm(t('commands.plan.redeem.confirm', { name: preview.name }));
}

export async function executeSubscriptionRedeem(
  codeArg: string,
  options: SubscriptionRedeemOptions = {}
): Promise<void> {
  const code = await assertCanRedeem(codeArg);
  const preview = await accountServerFetch<CampaignPreview>(
    `${PREVIEW_PATH}?code=${encodeURIComponent(code)}`,
    { noAuth: true }
  );
  const format = getOutputFormat();
  // The terms are shown for a table, and for any other format unless --yes skips the confirmation: the prompt, or the refusal that asks for --yes, never comes over unseen terms.
  if (format === 'table' || !options.yes) printTerms(preview);
  assertActive(preview);
  if (!(await termsAccepted(preview, options))) return;

  let redemption: Redemption;
  try {
    ({ redemption } = await accountServerFetch<{ redemption: Redemption }>(REDEEM_PATH, {
      method: 'POST',
      body: { code: preview.code, termsVersion: preview.termsVersion },
    }));
  } catch (error) {
    throw redeemFailure(error);
  }
  if (format === 'table') {
    outputService.success(t('commands.plan.redeem.success', { name: redemption.name }));
  } else {
    outputService.print(redemption, format);
  }
}
