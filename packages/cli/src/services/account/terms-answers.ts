/** What the account server says about the Terms in its answers: a newer version announced, or an acceptance missing. */

import { LEGAL_URLS } from '@rediacc/shared/legal';
import { consentText } from '../../i18n/consent.js';
import { t } from '../../i18n/index.js';
import { ValidationError } from '../../utils/errors.js';
import { writeStderr } from '../core/request-context.js';

/** The server's refusal code when the account (or an anonymous FREE request) has not accepted the current Terms. */
export const TERMS_ACCEPTANCE_REQUIRED = 'TERMS_ACCEPTANCE_REQUIRED';
/** The response header a server adds while a newer Terms version is announced but not yet in force. */
export const TERMS_NOTICE_HEADER = 'x-rediacc-terms';

/** Whether this process already printed the upcoming-Terms notice. */
let termsNoticeShown = false;

/** Test seam: forget that the upcoming-Terms notice was printed. */
export function resetTermsNoticeForTests(): void {
  termsNoticeShown = false;
}

/** Parse `upcoming=<v>; effective=<d>; url=<u>` into its fields. */
function parseTermsNotice(header: string): { upcoming?: string; effective?: string; url?: string } {
  const fields: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0) fields[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  return fields;
}

/** Print the upcoming-Terms notice on stderr, once per process. It never refuses anything. */
export function warnUpcomingTerms(header: string | null): void {
  if (termsNoticeShown || !header) return;
  const { upcoming, effective, url } = parseTermsNotice(header);
  if (!upcoming) return;
  termsNoticeShown = true;
  writeStderr(
    `${consentText('cliTermsUpcoming', { version: upcoming, effective: effective ?? '', url: url ?? '' })}\n`
  );
}

/** A text that this rdc showed is not the one the server shows now (409); undefined for any other refusal. */
export function textVersionError(
  status: number,
  details: Record<string, unknown>
): ValidationError | undefined {
  const { code } = details;
  if (status !== 409) return undefined;
  let message: string;
  if (code === 'TERMS_VERSION_NOT_PUBLISHED') {
    message = t('errors.terms.notPublished', { version: String(details.version ?? '-') });
  } else if (code === 'TEXT_VERSION_CHANGED') {
    message = t('errors.terms.statementChanged');
  } else {
    return undefined;
  }
  return Object.assign(new ValidationError(message), { status, code, details });
}

/**
 * The refusal as one validation-class line with the URL to accept at. No prompt is ever opened:
 * a token call cannot accept for the account, and an anonymous FREE call is answered by the
 * acceptance flow before the request, so a refusal here means the cached acceptance went stale.
 */
export function termsRequiredError(details: Record<string, unknown>): ValidationError {
  // A refusal without a document URL still names where the Terms are.
  const url = typeof details.url === 'string' && details.url ? details.url : LEGAL_URLS.terms;
  const acceptUrl = typeof details.acceptUrl === 'string' ? details.acceptUrl : '';
  const flag = typeof details.flag === 'string' ? details.flag : undefined;
  const env = typeof details.env === 'string' ? details.env : undefined;
  let message: string;
  if (flag && env) {
    message = t('errors.terms.requiredFree', { url, flag, env });
  } else if (acceptUrl) {
    message = t('errors.terms.requiredAccept', { url, acceptUrl });
  } else {
    message = t('errors.terms.required', { url });
  }
  return Object.assign(new ValidationError(message), {
    status: 403,
    code: TERMS_ACCEPTANCE_REQUIRED,
    details,
  });
}
