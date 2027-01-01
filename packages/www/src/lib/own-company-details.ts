import { LEGAL_ENTITY } from '@rediacc/shared/legal/entity.generated';
import type { Language } from '../i18n/types';
import { interpolateTree, legalTokens } from '../utils/legal-tokens';
import { activeSellerText, sellerString, sellerValue } from './seller-texts';

export interface OwnCompanyDetails {
  /** The filled text at a key of `legalInformation.<lang>.json`. */
  text: (key: string) => string;
  /** The rows this seller's page adds, in reading order (`sections.companyDetails.rows`). */
  rows: { label: string; value: string }[];
  /** The paragraphs under the table (`sections.companyDetails.notes`). */
  notes: string[];
  /** The registered address with the country in the language of the page. */
  address: string;
}

/** The company details page of a seller with its own legal texts, or undefined for the catalog text. */
export function ownCompanyDetails(
  lang: Language,
  entity: { countryCode: string; legalName: string; registeredAddress: string } = LEGAL_ENTITY,
  dir?: string
): OwnCompanyDetails | undefined {
  const own = activeSellerText(entity, 'legalInformation', lang, dir);
  if (!own) return undefined;
  const tokens = { ...legalTokens(lang, entity), companyName: entity.legalName };
  const list = <T>(key: string) =>
    interpolateTree(
      (sellerValue(own, `sections.companyDetails.${key}`) ?? []) as T[],
      tokens,
      true
    );
  const country = new Intl.DisplayNames([lang], { type: 'region' }).of(entity.countryCode);
  return {
    text: (key) => interpolateTree(sellerString(own, key), tokens, true),
    address: `${entity.registeredAddress}, ${country ?? entity.countryCode}`,
    rows: list<{ label: string; value: string }>('rows'),
    notes: list<string>('notes'),
  };
}
