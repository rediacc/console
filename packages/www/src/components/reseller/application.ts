/**
 * The application of a reseller without its looks: what the visitor typed, what is wrong with it, and how it is sent. The
 * server has the last word (`resellerApplicationSchema` of the account server); this answers sooner and in words.
 */
import {
  RESELLER_FIELDS,
  RESELLER_NOTICE_VERSION,
  type ResellerPayWay,
} from '@rediacc/shared/legal/reseller-application';
import { languagesOfCountry } from '@rediacc/shared/locale/visitor-place';
import type en from '../../i18n/translations/en.json';
import { type AvailabilityRow, REGION_COUNTRIES } from '../../utils/availability';
import { applicantPlace } from './applicant-place';

type Said = typeof en.pages.partners.reseller;
/** The texts of `pages.partners.reseller`, with a few of the form of today. The page hands them over in its language alone. */
export interface ResellerWords extends Omit<Said, 'form'> {
  /** The names of the parts that stand in the list of countries (`pages.availability.areas`). */
  areas: Readonly<Record<string, string>>;
  form: Said['form'] &
    Record<
      | 'company'
      | 'website'
      | 'email'
      | 'sending'
      | 'generic'
      | 'captcha'
      | 'captchaUnavailable'
      | 'captchaRetry',
      string
    >;
}

export interface Draft {
  company: string;
  website: string;
  /** Where it wants to sell: a country, or a part that is a place of its own (`CY-north`). */
  country: string;
  companyCountry: string;
  contactName: string;
  email: string;
  sells: string;
  customers: string;
  languages: readonly string[];
  payWay: ResellerPayWay | '';
  payNote: string;
}
export type Field = keyof Draft;

export const EMPTY_DRAFT: Draft = {
  ...{ company: '', website: '', country: '', companyCountry: '', contactName: '', email: '' },
  ...{ sells: '', customers: '', languages: [], payWay: '', payNote: '' },
};

/** In the order of the form, so that the first problem is the first field with one. */
export const FIELDS: readonly Field[] = [
  ...(['company', 'website', 'country', 'companyCountry', 'contactName', 'email'] as const),
  ...(['sells', 'customers', 'languages', 'payWay', 'payNote'] as const),
];
const OPTIONAL: readonly Field[] = ['website', 'payNote'] as const;

const GENERIC: Refusal = 'generic';

/** Every language that is one of some country, by its tag. */
export const LANGUAGE_OPTIONS: readonly string[] = [
  ...new Set(Object.values(REGION_COUNTRIES).flat().flatMap(languagesOfCountry)),
];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WEBSITE = /^https?:\/\/[^\s/]+\.[^\s]+$/i;
/** The server takes no name with an address in it, because the name stands in mails. */
const ADDRESS = /:\/\/|\bwww\./i;

/** People type `example.com`. */
const websiteOf = (typed: string): string => {
  const text = typed.trim();
  return text === '' || /^https?:\/\//i.test(text) ? text : `https://${text}`;
};

export type Problem = 'required' | 'email' | 'website' | 'name' | 'closed';

export function problemsOf(
  draft: Draft,
  rows: readonly AvailabilityRow[] | null
): Partial<Record<Field, Problem>> {
  const isClosed = (country: string) => applicantPlace(rows, country) === 'closed';
  const wrong: Partial<Record<Field, [isWrong: boolean, problem: Problem]>> = {
    company: [ADDRESS.test(draft.company), 'name'],
    website: [!WEBSITE.test(websiteOf(draft.website)), 'website'],
    country: [isClosed(draft.country), 'closed'],
    companyCountry: [isClosed(draft.companyCountry), 'closed'],
    contactName: [ADDRESS.test(draft.contactName), 'name'],
    email: [!EMAIL.test(draft.email.trim()), 'email'],
  };
  const problemOf = (field: Field): Problem | null => {
    const value = draft[field];
    const isEmpty = typeof value === 'string' ? value.trim() === '' : value.length === 0;
    if (isEmpty) return OPTIONAL.includes(field) ? null : 'required';
    const [isWrong, problem] = wrong[field] ?? [false, null];
    return isWrong ? problem : null;
  };
  return Object.fromEntries(
    FIELDS.flatMap((field) => {
      const problem = problemOf(field);
      return problem ? [[field, problem]] : [];
    })
  );
}

interface Sent {
  lang: string;
  token?: string | null;
  /** The hidden field; only a robot fills it. */
  honeypot?: string;
}

export function bodyOf(draft: Draft, { lang, token, honeypot }: Sent) {
  const text = (value: string) => value.trim() || undefined;
  return {
    ...{ company: text(draft.company), contactName: text(draft.contactName) },
    ...{ email: text(draft.email), website: text(websiteOf(draft.website)) },
    ...{ country: draft.country, companyCountry: draft.companyCountry },
    ...{ sells: text(draft.sells), customers: text(draft.customers) },
    ...{ languages: draft.languages, payWay: draft.payWay, payNote: text(draft.payNote) },
    ...{ lang, privacyVersion: RESELLER_NOTICE_VERSION },
    ...{ turnstileToken: token ?? undefined, company_url: honeypot === '' ? undefined : honeypot },
  };
}

/** Why the server took no application. */
export type Refusal = 'closed' | 'off' | 'tooMany' | 'check' | 'captcha' | 'generic';

const BY_STATUS: Readonly<Record<number, Refusal>> = {
  ...{ 400: 'check', 403: 'captcha', 404: 'off', 429: 'tooMany' },
};

/** Null once the server has the application. Its own text never reaches the page. */
export async function sendApplication(
  draft: Draft,
  sent: Sent,
  fetchImpl: typeof fetch = fetch
): Promise<Refusal | null> {
  try {
    const res = await fetchImpl('/account/api/v1/reseller-applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyOf(draft, sent)),
    });
    if (res.ok) return null;
    const answer = (await res.json().catch(() => null)) as { code?: string } | null;
    if (answer?.code === 'RESELLER_COUNTRY_CLOSED') return 'closed';
    return BY_STATUS[res.status] ?? GENERIC;
  } catch {
    return GENERIC;
  }
}

/** The longest text of each field. */
export const LIMITS = RESELLER_FIELDS;
