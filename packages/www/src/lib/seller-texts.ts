/**
 * Legal texts by the country of the company record, and by nothing else.
 *
 * The catalogs in `src/i18n/translations/` hold the legal texts for a seller in CATALOG_SELLER_COUNTRY.
 * The law of another country needs its own texts, so a record that names one reads
 * `src/i18n/seller-texts/<country>/<document>.<lang>.json` and refuses to build without them: the
 * catalog text must never appear under a company it was not written for. Only the texts in force
 * belong in that folder (check 11 of `check:ci-terms-version`). They are read from disk at build
 * time and never imported, so no bundle carries them.
 */
import fs from 'node:fs';
import path from 'node:path';
import { LEGAL_PAGES, type LegalPage } from './legal-pages.ts';

/** Every document a seller country has its own text for: the legal pages and the company details page. */
export const SELLER_TEXT_DOCUMENTS = [...LEGAL_PAGES, 'legalInformation'] as const;
export type SellerTextDocument = LegalPage | 'legalInformation';

/** The seller country the catalog texts are written for. */
export const CATALOG_SELLER_COUNTRY = 'EE';

/** From the packages/www directory, where Astro and vitest run. */
export const SELLER_TEXTS_DIR = 'src/i18n/seller-texts';

/** A document as its JSON file holds it: `hero`, `sections` and the rest, unchecked. */
export interface SellerText {
  readonly [key: string]: unknown;
}

/** The country whose own texts this record needs, or undefined when the catalog texts apply. */
export function sellerTextCountry(countryCode: string): string | undefined {
  if (!/^[A-Z]{2}$/.test(countryCode)) {
    throw new Error(`the company record has no usable country code: '${countryCode}'`);
  }
  return countryCode === CATALOG_SELLER_COUNTRY ? undefined : countryCode;
}

export function sellerTextFile(
  dir: string,
  country: string,
  document: SellerTextDocument,
  lang: string
): string {
  return path.join(dir, country, `${document}.${lang}.json`);
}

export function readSellerText(file: string): SellerText {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as SellerText;
}

/** Whether the date line holds a date: a line without a digit names none. A text without the line needs none. */
export function hasEffectiveDate(text: SellerText): boolean {
  const line = (text.hero as { effectiveDate?: unknown } | undefined)?.effectiveDate;
  return typeof line !== 'string' || /\p{Nd}/u.test(line);
}

/**
 * The text of `document` for the seller of `entity`, or undefined when the catalog text applies.
 * A missing file and a text without an effective date are refused: neither may reach a page.
 */
export function activeSellerText(
  entity: { countryCode: string },
  document: SellerTextDocument,
  lang: string,
  dir: string = path.resolve(SELLER_TEXTS_DIR)
): SellerText | undefined {
  const country = sellerTextCountry(entity.countryCode);
  if (!country) return undefined;
  const file = sellerTextFile(dir, country, document, lang);
  if (!fs.existsSync(file)) {
    throw new Error(`the seller is in ${country} but ${file} does not exist`);
  }
  const text = readSellerText(file);
  if (!hasEffectiveDate(text)) {
    throw new Error(`${file} has no effective date; set hero.effectiveDate first`);
  }
  return text;
}

/** The value at a dotted path of a seller text. */
export function sellerValue(text: SellerText, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>((cur, part) => (cur as Record<string, unknown> | undefined)?.[part], text);
}

/** The string at a dotted path of a seller text; a missing one is refused rather than shown as a key. */
export function sellerString(text: SellerText, key: string): string {
  const value = sellerValue(text, key);
  if (typeof value !== 'string') throw new Error(`the seller text has no string at ${key}`);
  return value;
}
