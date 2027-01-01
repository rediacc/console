import { availabilityHref } from '../../utils/availability';

/**
 * What happens after a quote, from the server's `replyFrom`: a certified partner or Rediacc
 * writes, Rediacc alone (a request with a partner's code), or nobody without the consent.
 */
export function replyMessage(
  replyFrom: string | null | undefined,
  messages: { partner: string; rediacc: string; none: string }
): string {
  if (replyFrom === 'partner-or-rediacc') return messages.partner;
  return replyFrom === 'rediacc' ? messages.rediacc : messages.none;
}

const NOT_YET: ReadonlySet<string> = new Set(['COUNTRY_NO_PAYMENT', 'COUNTRY_NOT_YET']);

/** The page that says what is possible in the country, for a refusal because of it. */
export function refusalHref(
  code: string | undefined,
  lang: string,
  country: string | undefined
): string | null {
  if (code !== 'COUNTRY_BY_RESELLER' && !NOT_YET.has(code ?? '')) return null;
  return `${availabilityHref(lang)}${country ? `?country=${country}` : ''}`;
}

/** Why there is no quote, by the server's code. Its free text is never shown, and a code without words of its own gets the general text. */
export function refusalMessage(
  code: string | undefined,
  labels: Record<
    | 'quoteError'
    | 'quoteCountryClosed'
    | 'quoteCountryNotYet'
    | 'quoteByReseller'
    | 'quoteYearlyOnly'
    | 'quoteTextChanged',
    string
  >
): string {
  if (code === 'COUNTRY_CLOSED') return labels.quoteCountryClosed;
  if (NOT_YET.has(code ?? '')) return labels.quoteCountryNotYet;
  if (code === 'COUNTRY_BY_RESELLER') return labels.quoteByReseller;
  if (code === 'TEXT_VERSION_CHANGED') return labels.quoteTextChanged;
  return code === 'WAY_YEARLY_ONLY' ? labels.quoteYearlyOnly : labels.quoteError;
}
