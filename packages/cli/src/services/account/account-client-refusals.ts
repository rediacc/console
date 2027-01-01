/** The refusals of the account server that a person reads as one line of rdc: a closed country, the session of an organization, and its second factor. */

import { consentText } from '../../i18n/consent.js';
import { t } from '../../i18n/index.js';
import { ValidationError } from '../../utils/errors.js';

/** The server's refusal code for a country the law closes. */
const COUNTRY_CLOSED = 'COUNTRY_CLOSED';

/** 451: the request came from a country the law closes. One line for the user; licenses already issued stay valid. */
export function closedPlaceError(
  status: number,
  details: Record<string, unknown> = {}
): ValidationError | undefined {
  if (status !== 451) return undefined;
  return Object.assign(new ValidationError(consentText('cliClosedPlace')), {
    status,
    code: COUNTRY_CLOSED,
    details,
  });
}

/** The refusal's fields from the top level of the body and from `details`, `details` winning (the server spreads them to the top level). */
export function mergedFields(parsed: {
  details?: Record<string, unknown>;
}): Record<string, unknown> {
  return { ...(parsed as Record<string, unknown>), ...parsed.details };
}

/**
 * The organization-session refusals as one validation-class line each: a session bound to another organization
 * (403 ORG_SESSION_MISMATCH), an organization that requires its own sign-in (403 SSO_REQUIRED) and a session the
 * server revoked whole (401 SESSION_REBIND). The fields sit at the top level of the body or under `details`.
 */
const ORG_SESSION_REFUSAL_STATUS: Record<string, number> = {
  ORG_SESSION_MISMATCH: 403,
  SSO_REQUIRED: 403,
  SESSION_REBIND: 401,
};

function orgSessionMessage(code: string, text: (key: string) => string): string {
  if (code === 'ORG_SESSION_MISMATCH') {
    const orgId = text('sessionOrgId');
    return orgId ? t('errors.session.orgMismatch', { orgId }) : t('errors.session.orgMismatchNoId');
  }
  if (code === 'SSO_REQUIRED') {
    const loginUrl = text('loginUrl');
    return loginUrl
      ? t('errors.session.ssoRequired', { loginUrl })
      : t('errors.session.ssoRequiredNoUrl');
  }
  const reason = text('reason');
  return reason ? t('errors.session.rebind', { reason }) : t('errors.session.rebindNoReason');
}

export function orgSessionRefusalError(
  parsed: { code?: string; details?: Record<string, unknown> },
  status: number
): ValidationError | undefined {
  const code = parsed.code ?? '';
  if (ORG_SESSION_REFUSAL_STATUS[code] !== status) return undefined;
  const fields = mergedFields(parsed);
  const text = (key: string): string => {
    const value = fields[key];
    return typeof value === 'string' ? value : '';
  };
  return Object.assign(new ValidationError(orgSessionMessage(code, text)), {
    status,
    code,
    details: fields,
  });
}

/** The server's refusal code for a member suspended in an organization that requires two-factor authentication. */
const ORG_TWO_FACTOR_REQUIRED = 'ORG_TWO_FACTOR_REQUIRED';

/** The org 2FA refusal (403) as one validation-class line naming the organization and where to turn 2FA on, as far as the body carries them: a body with no `orgId` gets the `requiredNoOrg` or `requiredBare` line, which names no organization. */
export function orgTwoFactorRefusalError(
  parsed: { code?: string; details?: Record<string, unknown> },
  status: number
): ValidationError | undefined {
  if (status !== 403 || parsed.code !== ORG_TWO_FACTOR_REQUIRED) return undefined;
  const fields = mergedFields(parsed);
  const orgId = typeof fields.orgId === 'string' ? fields.orgId : '';
  const setupUrl = typeof fields.setupUrl === 'string' ? fields.setupUrl : '';
  let message: string;
  if (orgId && setupUrl) message = t('errors.orgTwoFactor.required', { orgId, setupUrl });
  else if (orgId) message = t('errors.orgTwoFactor.requiredNoUrl', { orgId });
  else if (setupUrl) message = t('errors.orgTwoFactor.requiredNoOrg', { setupUrl });
  else message = t('errors.orgTwoFactor.requiredBare');
  return Object.assign(new ValidationError(message), {
    status,
    code: ORG_TWO_FACTOR_REQUIRED,
    details: fields,
  });
}
