/** Whether a company could become a reseller in a country, by the answer of `GET /availability`, and which country it is. */
import { placeEntry } from '@rediacc/shared/locale/visitor-place';
import { type AvailabilityRow, viewOf } from '../../utils/availability';
import { countryFromSearch } from '../../utils/availability-today';

export type ApplicantPlace = 'open' | 'not_yet' | 'closed';

/** The country that the form starts with: the one of the link before the location of the visitor. */
export function countryToFill(
  search: string,
  place: Parameters<typeof placeEntry>[0] | null
): string | undefined {
  const named = countryFromSearch(search);
  const entry = named ? { id: named, country: named.slice(0, 2) } : place;
  return (entry && placeEntry(entry)) ?? undefined;
}

/** `country` may be a part that is a place of its own (`CY-north`). Whether somebody could be invited there. Without the answer of today only the server says no. */
export function applicantPlace(
  rows: readonly AvailabilityRow[] | null,
  country: string
): ApplicantPlace {
  if (!rows || !country) return 'open';
  const { companies, partners } = viewOf(rows, country.slice(0, 2), country.slice(3)).states;
  if (companies === 'closed' || companies === 'check' || partners === 'closed') return 'closed';
  return companies === 'not_yet' ? 'not_yet' : 'open';
}
