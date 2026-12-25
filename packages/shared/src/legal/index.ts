/**
 * The legal module: the contracting entity, the document versions and the consent notices
 * (agent/plans/PLAN-terms-acceptance.md Design 2). Server, portal and CLI read these, never a
 * copy, so the version a user accepts and the version a server requires are one value.
 *
 * Sources: `entity.generated.ts` (`./run.sh legal-entity sync`), `documents.generated.ts` and
 * `consent.generated.ts` (`npx tsx scripts/gen/gen-legal.ts --write`).
 */
import { WK_CONTACT_EMAIL, WK_SITE_ORIGIN } from '../config/well-known.generated.js';
import type { SupportedLanguage } from '../i18n/types.js';
import type { LegalTranslationState } from '../locale/legal-translations.js';
import {
  type CLI_CONSENT_TEXT_NAMES,
  CONSENT_NOTICE_SHA256,
  CONSENT_NOTICES,
  CONSENT_WEB_US_NOTICE,
  CONSENT_WEB_US_SHA256,
} from './consent.generated.js';
import { LEGAL_DOCUMENTS } from './documents.generated.js';
import TRANSLATIONS from './legal-translations.generated.json' with { type: 'json' };
import type {
  AcceptanceMethod,
  ArchivedText,
  ConsentNoticeText,
  ConsentVariant,
  LegalDocumentId,
  LegalDocumentVersion,
} from './types.js';

export {
  CLOSED_PLACE_CODE,
  CLOSED_PLACE_STATUS,
  CLOSED_PLACES,
  type ClosedDoor,
  isClosedPlace,
  PLACE_STATEMENT,
} from './closed-places.js';
export {
  CLI_CONSENT_TEXT_NAMES,
  CLI_CONSENT_TEXTS,
  CONSENT_MARKUP,
  CONSENT_NOTICE_SHA256,
  CONSENT_NOTICES,
  CONSENT_WEB_US_NOTICE,
  CONSENT_WEB_US_SHA256,
} from './consent.generated.js';
export { DISPUTE_BODIES, type DisputeBody } from './dispute-bodies.js';
export { LEGAL_DOCUMENTS } from './documents.generated.js';
export { LEGAL_ENTITY, type LegalEntity } from './entity.generated.js';
export {
  ACCEPTANCE_METHODS,
  type AcceptanceMethod,
  type ArchivedText,
  CONSENT_VARIANTS,
  type ConsentMarkup,
  type ConsentNotices,
  type ConsentNoticeText,
  type ConsentPerLocale,
  type ConsentVariant,
  LEGAL_DOCUMENT_IDS,
  type LegalDocument,
  type LegalDocumentId,
  type LegalDocumentVersion,
} from './types.js';

/** The name of a consent text only rdc shows. */
export type CliConsentTextName = (typeof CLI_CONSENT_TEXT_NAMES)[number];

/** Where the documents live. The English page is the binding one. */
export const LEGAL_URLS = {
  site: WK_SITE_ORIGIN,
  archiveBase: `${WK_SITE_ORIGIN}/legal/archive/`,
  terms: `${WK_SITE_ORIGIN}/en/terms-of-service`,
  privacy: `${WK_SITE_ORIGIN}/en/privacy-policy`,
  dpa: `${WK_SITE_ORIGIN}/en/data-processing-agreement`,
  /** Where a customer writes about these documents, an objection to a subprocessor included. */
  contactEmail: WK_CONTACT_EMAIL,
  /** A document's page in one language. */
  documentUrl(page: string, lang: SupportedLanguage = 'en'): string {
    return `${WK_SITE_ORIGIN}/${lang}/${page}`;
  },
} as const;

/** The versions of a document, oldest first. */
export function documentVersions(id: LegalDocumentId): readonly LegalDocumentVersion[] {
  const doc = LEGAL_DOCUMENTS[id];
  if (!doc || doc.versions.length === 0) {
    throw new Error(`legal: ${id} has no version in .ci/config/legal-documents.json`);
  }
  return doc.versions;
}

/** The languages in which a version is archived: English, the original, and its archived translations. */
export const languagesOfVersion = (version: LegalDocumentVersion): string[] => [
  'en',
  ...Object.keys(version.translations ?? {}),
];

/** The archived text of a version in one language; null where it was never archived in it. */
export const textOfVersion = (
  version: LegalDocumentVersion,
  language: string
): ArchivedText | null =>
  language === 'en'
    ? { sha256: version.sha256, archiveUrl: version.archiveUrl }
    : (version.translations?.[language] ?? null);

function utcDate(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export interface TermsState {
  /** The newest version in force at `now` (the oldest version when none is in force yet). */
  readonly current: LegalDocumentVersion;
  /** The newest MATERIAL version whose effective date is still ahead of `now`: the notice window. */
  readonly upcoming?: LegalDocumentVersion;
  /** The newest public version, in force or not. */
  readonly latest: LegalDocumentVersion;
}

/** The notice Terms and Privacy Policy promise before a material change takes effect. */
export const LEGAL_NOTICE_DAYS = 30;
const HOUR_MS = 3_600_000;

/**
 * The first day a change can apply to a user whose mail goes out at `sentAt`: the first UTC midnight later than
 * LEGAL_NOTICE_DAYS full days and one hour. The hour covers the time the mail takes, so a mail sent in the last hour of
 * a day names one day more, and the day named is never early.
 */
export function noticeAppliesFrom(sentAt: Date): string {
  const day = utcDate(new Date(sentAt.getTime() + (LEGAL_NOTICE_DAYS * 24 + 1) * HOUR_MS));
  return utcDate(new Date(Date.parse(`${day}T00:00:00Z`) + 24 * HOUR_MS));
}

/** A notice mail that went out: the version it announced and the day it named. */
export interface LegalNoticeSent {
  readonly version: string;
  readonly appliesFrom: string;
}

/** What one account knows of a document; an account server counts the notice period for each account. */
export interface LegalReader {
  /** The version the account accepted, or the day the account was created: it came under everything up to here. */
  readonly known: string;
  readonly notices: readonly LegalNoticeSent[];
}

/** The later of two UTC days, YYYY-MM-DD. */
export function laterDay(a: string, b: string): string {
  return a.localeCompare(b, 'en') > 0 ? a : b;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Whether the release day of `v` has come. Anything but a day is none: an empty text would sort before every day and pass for one long past. */
function isReleased(v: Pick<LegalDocumentVersion, 'releaseDay'>, now: Date): boolean {
  return DAY.test(v.releaseDay ?? '') && (v.releaseDay ?? '') <= utcDate(now);
}

/**
 * What is published at `now`, from 00:00 UTC of the release day on. THE ONE RULE: the offer, the public list and every
 * acceptance use it or `isPublished`, and nothing else compares a release day. The first version and each change need a
 * release day. A correction without one is published with the text it corrects; one with a day waits for it, and so do
 * the corrections after it, which carry its words.
 */
export function publicVersions<V extends Pick<LegalDocumentVersion, 'material' | 'releaseDay'>>(
  versions: readonly V[],
  now: Date
): V[] {
  let open = false;
  return versions.filter((v, i) => {
    if (i === 0 || v.material) open = isReleased(v, now);
    else if (v.releaseDay !== undefined) open &&= isReleased(v, now);
    return open;
  });
}

/** Whether `version` of a document is published at `now` (`publicVersions`); false for one the document does not have. */
export function isPublished(
  version: string,
  versions: readonly LegalDocumentVersion[],
  now: Date
): boolean {
  return publicVersions(versions, now).some((v) => v.version === version);
}

/**
 * The versions that have a day for `reader`, each with that day as `effective`. A material version later than what the
 * reader knows applies on its published date or on the day the mail named, whichever is later, and has no day while no
 * mail went out. `versions` are the published ones, and on the bench the drafts as well: a draft
 * always needs the mail, however old its text is. A correction never applies before the change whose text it corrects.
 */
function datedFor(
  reader: LegalReader,
  versions: readonly LegalDocumentVersion[],
  published: readonly LegalDocumentVersion[]
): LegalDocumentVersion[] {
  const out: LegalDocumentVersion[] = [];
  let changeDay: string | undefined = '';
  for (const v of versions) {
    if (v.material) {
      const isKnown = v.version <= reader.known && published.includes(v);
      const mailed = reader.notices.find((n) => n.version === v.version);
      changeDay = isKnown ? v.effective : mailed?.appliesFrom;
    }
    if (changeDay !== undefined) out.push({ ...v, effective: laterDay(v.effective, changeDay) });
  }
  return out;
}

/**
 * A document's versions at an instant (the Terms by default). Without a `reader` the published dates decide: that is
 * the answer for the public, for an anonymous machine and for a new account, and a draft is no part of it. With one, `effective` is the day that
 * applies to that account, and a material version nobody mailed the account about is neither current nor upcoming, nor
 * is a correction of it. A correction of a text the account is under needs no mail and applies on its published date.
 * `showsDrafts`: the bench offers a version before its release day, to an account it mailed about it.
 */
export function termsAt(
  now: Date,
  versions: readonly LegalDocumentVersion[] = documentVersions('terms-of-service'),
  reader?: LegalReader,
  showsDrafts = false
): TermsState {
  const today = utcDate(now);
  const published = publicVersions(versions, now);
  const dated = reader
    ? datedFor(reader, showsDrafts ? versions : published, published)
    : published;
  const current = dated.filter((v) => v.effective <= today).at(-1) ?? versions[0];
  const upcoming = dated
    .filter((v) => v.material && v.effective > today && v.version > current.version)
    .at(-1);
  const newest = published.at(-1) ?? versions[0];
  const shown = showsDrafts ? dated.at(-1) : undefined;
  const latest = shown && shown.version > newest.version ? shown : newest;
  return upcoming ? { current, upcoming, latest } : { current, latest };
}

/**
 * The newest material version after the first one: what existing accounts are mailed about, in force or not. With `now`
 * only a version whose release day has come counts, so a draft is passed over, and so is a release that is still ahead:
 * its date can move. The version before the draft stays announced, for the accounts of a server that got it late.
 */
export function announcedVersion(
  versions: readonly LegalDocumentVersion[],
  now?: Date
): LegalDocumentVersion | undefined {
  const announced = now ? publicVersions(versions, now) : versions;
  return announced.findLast((v) => v.material && v !== versions[0]);
}

/**
 * Whether an acceptance of `acceptedVersion` satisfies `required`: true when the accepted version
 * is the latest MATERIAL version at or before `required`, or a later one. A non-material version
 * (a typo fix) never asks anyone again. An accepted version the manifest does not declare
 * satisfies nothing.
 */
export function satisfies(
  acceptedVersion: string,
  required: string,
  versions: readonly LegalDocumentVersion[] = documentVersions('terms-of-service')
): boolean {
  if (!versions.some((v) => v.version === acceptedVersion)) return false;
  const material = versions.filter((v) => v.material && v.version <= required);
  if (material.length === 0) return true;
  return acceptedVersion >= material[material.length - 1].version;
}

/** The canonical notice text shown for `method` in `locale`; '' when no catalog carries it yet. */
export function consentNotice(method: AcceptanceMethod, locale: SupportedLanguage): string {
  return CONSENT_NOTICES[locale][method];
}

/** sha256 (hex, UTF-8) of the canonical notice for `method` in `locale`; '' when the notice is empty. */
export function noticeSha256(method: AcceptanceMethod, locale: SupportedLanguage): string {
  return CONSENT_NOTICE_SHA256[locale][method];
}

/**
 * The canonical notice a user is shown for `method` in `locale` under `variant`, and its sha256
 * (agent/plans/PLAN-terms-region-notice.md Design 2). Only `web-checkbox` differs by variant: its US
 * text is the label, a newline, then the US line. Every other method shows one notice to every
 * reader, so both variants return it. Both fields are '' when no catalog carries the text yet.
 */
export function consentNoticeFor(
  method: AcceptanceMethod,
  locale: SupportedLanguage,
  variant: ConsentVariant
): ConsentNoticeText {
  if (method === 'web-checkbox' && variant === 'US') {
    const label = CONSENT_NOTICES[locale][method];
    const line = CONSENT_WEB_US_NOTICE[locale];
    return label && line
      ? { text: `${label}\n${line}`, sha256: CONSENT_WEB_US_SHA256[locale] }
      : { text: '', sha256: '' };
  }
  return { text: consentNotice(method, locale), sha256: noticeSha256(method, locale) };
}

/** Which translations of the website's legal texts are up to date (`npm run legal:translations`). */
export const LEGAL_TRANSLATIONS: LegalTranslationState = TRANSLATIONS;

/** The version of the Privacy Policy in force at `now`. */
export function privacyVersionAt(
  now: Date,
  versions: readonly LegalDocumentVersion[] = documentVersions('privacy-policy')
): string {
  return termsAt(now, versions).current.version;
}
