/** The lists of the menu "Location and language": their names, the search in them, and what a key does. No DOM in here. */
import { countryTerms, plainText, type SearchOption } from '@rediacc/shared/locale/place-search';
import { PLACES_OF_THEIR_OWN } from '@rediacc/shared/locale/visitor-place';
import { getLanguageName, SUPPORTED_LANGUAGES } from '../../i18n/language-utils';
import type { Language } from '../../i18n/types';
import { countryName } from '../../utils/country-name';
import { REGION_COUNTRIES } from '../../utils/region-countries';
import { placeName } from './names';

export { matchOptions } from '@rediacc/shared/locale/place-search';

export interface Option extends SearchOption {
  value: string;
  /** Beside the label, when it says something else. */
  note?: string;
  /** The language of the label, when it is not the one of the page. */
  lang?: string;
}

/** The names of languages or currencies, or null where the browser has none for the code. */
function namer(lang: string, type: 'language' | 'currency'): (code: string) => string | null {
  const names = new Intl.DisplayNames([lang], { type, fallback: 'none' });
  return (code) => names.of(code) ?? null;
}

const filled = (terms: readonly (string | null | undefined)[]) =>
  terms.filter((term): term is string => Boolean(term));

const placeCodes = () => [...Object.values(REGION_COUNTRIES).flat(), ...PLACES_OF_THEIR_OWN];

export const PLACE_COUNT = placeCodes().length;

/** Every country by its name in the language of the page, and the parts that are a place of their own. */
export function placeOptions(
  lang: Language,
  areaName: (area: string) => string | null = () => null
): Option[] {
  return placeCodes()
    .map((code) => ({
      value: code,
      label: placeName(code, lang, areaName) ?? code,
      terms: countryTerms(code, (of, language) => countryName(language, of)),
    }))
    .sort((a, b) => a.label.localeCompare(b.label, lang));
}

/** The same country chosen again keeps the part that is known, unless the list has that part for itself. */
export const placeToStore = (
  chosen: string,
  { id, country }: { id: string | null; country: string | null }
): string => (chosen === country && id && !PLACES_OF_THEIR_OWN.includes(id) ? id : chosen);

/** The languages in their own words, in the order of the menus. */
export function languageOptions(lang: Language): Option[] {
  const here = namer(lang, 'language');
  const english = namer('en', 'language');
  return SUPPORTED_LANGUAGES.map((code) => {
    const label = getLanguageName(code);
    const note = here(code);
    return {
      value: code,
      label,
      lang: code,
      note: note && plainText(note) !== plainText(label) ? note : undefined,
      terms: filled([code, note, english(code)]),
    };
  });
}

export function currencyOptions(lang: Language, open: readonly string[]): Option[] {
  const name = namer(lang, 'currency');
  return open.map((currency) => {
    const code = currency.toUpperCase();
    return { value: currency, label: name(code) ?? code, note: code, terms: [code] };
  });
}

export type KeyAction =
  | { do: 'open' }
  | { do: 'move'; to: number }
  | { do: 'choose' }
  | { do: 'close' }
  /** Closes the list and lets the focus go on. */
  | { do: 'leave' };

const PAGE = 8;

/** What a key does in a field, by the combobox pattern of the ARIA practices; null for a key it leaves alone. */
export function keyAction(
  key: string,
  { open, active, count }: { open: boolean; active: number; count: number }
): KeyAction | null {
  if (!open) return ['ArrowDown', 'ArrowUp', 'Enter'].includes(key) ? { do: 'open' } : null;
  if (key === 'Escape') return { do: 'close' };
  if (key === 'Tab') return { do: 'leave' };
  if (count === 0) return null;
  const moves: Record<string, number> = {
    ArrowDown: active < count - 1 ? active + 1 : 0,
    ArrowUp: active > 0 ? active - 1 : count - 1,
    PageDown: Math.min(active + PAGE, count - 1),
    PageUp: Math.max(active - PAGE, 0),
  };
  if (key in moves) return { do: 'move', to: moves[key] };
  return key === 'Enter' ? { do: 'choose' } : null;
}
