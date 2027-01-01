/**
 * Types of the legal module (agent/plans/PLAN-terms-acceptance.md Design 2).
 *
 * The generated modules (`documents.generated.ts`, `consent.generated.ts`) are typed by these,
 * so a generator bug that drops a field is a type error rather than a silent blank.
 */
import type { SupportedLanguage } from '../i18n/types.js';

/** The documents `.ci/config/legal-documents.json` versions. Only `terms-of-service` drives assent. */
export const LEGAL_DOCUMENT_IDS = [
  'terms-of-service',
  'privacy-policy',
  'acceptable-use-policy',
  'data-processing-agreement',
  'service-level-agreement',
  'enterprise-license',
  'refund-policy',
] as const;
export type LegalDocumentId = (typeof LEGAL_DOCUMENT_IDS)[number];

/** How an acceptance was given. Each method has one consent notice per locale. */
export const ACCEPTANCE_METHODS = ['web-checkbox', 'cli-prompt', 'cli-flag-unattended'] as const;
export type AcceptanceMethod = (typeof ACCEPTANCE_METHODS)[number];

/** One published version of a document. `version` and `effective` are UTC dates, YYYY-MM-DD. */
export interface LegalDocumentVersion {
  readonly version: string;
  readonly effective: string;
  readonly material: boolean;
  /** The seller country whose own text this version is; absent for a version of the catalog text. */
  readonly seller?: string;
  /** The UTC day of the release that publishes the version. A draft has none, and nobody is mailed about a draft. */
  readonly releaseDay?: string;
  /** sha256 of the canonical English text, which is also the archive file's sha256. */
  readonly sha256: string;
  /** Where the immutable canonical text of this version is served. */
  readonly archiveUrl: string;
  /** Its archived translations by language. Where a law asks for one of them, that text counts for the order. */
  readonly translations?: Readonly<Record<string, ArchivedText>>;
}

/** The immutable text of a version in one language. */
export interface ArchivedText {
  readonly sha256: string;
  readonly archiveUrl: string;
}

/** The versions of one document, oldest first. */
export interface LegalDocument {
  readonly id: LegalDocumentId;
  /** The www page slug: `/<lang>/<page>`. */
  readonly page: string;
  readonly versions: readonly LegalDocumentVersion[];
}

/**
 * Which consent notice a web user is shown (agent/plans/PLAN-terms-region-notice.md Design 1):
 * DEFAULT is the checkbox label alone, US adds the arbitration line under it. The server resolves
 * the variant; a client never chooses it.
 */
export const CONSENT_VARIANTS = ['DEFAULT', 'US'] as const;
export type ConsentVariant = (typeof CONSENT_VARIANTS)[number];

/** One string per locale and acceptance method: the consent notices, or their sha256. */
export interface ConsentNotices
  extends Readonly<Record<SupportedLanguage, Readonly<Record<AcceptanceMethod, string>>>> {}

/** One string per locale. */
export interface ConsentPerLocale extends Readonly<Record<SupportedLanguage, string>> {}

/** Per locale, the web label and the US line with their `<a>` tags kept, for the portal. */
export interface ConsentMarkup
  extends Readonly<
    Record<SupportedLanguage, Readonly<{ webCheckbox: string; webUsNotice: string }>>
  > {}

/** Per locale, the consent texts only rdc shows, by name. */
export type CliConsentTexts<Name extends string> = Readonly<
  Record<SupportedLanguage, Readonly<Record<Name, string>>>
>;

/** A canonical notice and its sha256 (hex, UTF-8); both '' when no catalog carries it yet. */
export interface ConsentNoticeText {
  readonly text: string;
  readonly sha256: string;
}
