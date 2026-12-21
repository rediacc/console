/**
 * The portal deep link of a plan choice (PLAN-pricing-audience-tabs.md PT12, R11): every plan button of the pricing
 * page (the table's Choose Professional and Choose Business, the "Size it" result and its phone dock, the
 * calculator's buy-direct and the final call to action) opens
 * `/account/subscription?upgrade=PROFESSIONAL|BUSINESS&licences=N&term=annual|monthly`. The portal parks that intent
 * through sign-in and sign-up and preselects it in its upgrade panel; nothing is submitted by itself.
 *
 * The parameter names and values are a contract with private/account/web/src/lib/upgrade-intent.ts
 * (parseUpgradeIntent); __tests__/portal-links.contract.test.ts parses every link the site builds with the portal's
 * own parser. Like the apply links (free-professional-apply.ts) it is a query, never a hash, so it survives the
 * portal's sign-in round trip.
 */
import { ACCOUNT_PATH } from '../../config/constants';

/** The self-serve paid plans a link can name. */
export type UpgradePlan = 'professional' | 'business';
export type UpgradeTerm = 'annual' | 'monthly';

const PLAN_CODES: Record<UpgradePlan, string> = {
  professional: 'PROFESSIONAL',
  business: 'BUSINESS',
};

/** The upgrade link for a plan, a licence count (a whole number, at least 1) and a term (yearly unless named). */
export function planUpgradeHref(
  plan: UpgradePlan,
  licences: number,
  term: UpgradeTerm = 'annual'
): string {
  const count = Number.isFinite(licences) ? Math.max(1, Math.floor(licences)) : 1;
  const params = new URLSearchParams({
    upgrade: PLAN_CODES[plan],
    licences: String(count),
    term,
  });
  return `${ACCOUNT_PATH}subscription?${params.toString()}`;
}

/** Whether a plan id is one the upgrade link can name. */
export function isUpgradePlan(plan: string): plan is UpgradePlan {
  return plan === 'professional' || plan === 'business';
}
