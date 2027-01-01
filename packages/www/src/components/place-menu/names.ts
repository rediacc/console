/** What the button of the menu "Location and language" needs before anybody opens it; the rest comes with the panel. */
import { getPathWithoutLanguage } from '../../i18n/language-utils';
import type { Language } from '../../i18n/types';
import { countryName } from '../../utils/country-name';

/** The links without script (LanguageLinks.tsx); there is one footer on a page. */
export const NO_SCRIPT_ID = 'site-languages';

/** `Canada: Québec`, or the country alone for a part this page has no name for. */
export function placeName(
  id: string | null,
  lang: Language,
  areaName: (area: string) => string | null
): string | null {
  if (!id) return null;
  const country = countryName(lang, id.slice(0, 2));
  const area = areaName(id.slice(3));
  return area ? `${country}: ${area}` : country;
}

/** The page that is open, in another language. */
export function languageHref(
  lang: Language,
  { pathname, search, hash }: Pick<Location, 'pathname' | 'search' | 'hash'>
): string {
  return `/${lang}${getPathWithoutLanguage(pathname).replace(/\/$/, '')}${search}${hash}`;
}
