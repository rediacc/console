/** Which pages of the portal fit the words of a search (shared ai/portal-places.ts), for the chat to point at. */
import { PORTAL_PLACES, type PortalPlace } from '@rediacc/shared/ai/portal-places';
import { Bm25 } from '@rediacc/shared/mcp/knowledge/bm25';

/** The most places one search names. */
const PLACES_SHOWN = 2;
/** A place holds more than this share of the query's words: a question about a repository names no settings page. */
const ENOUGH = 0.5;

const ranker = new Bm25(PORTAL_PLACES.map(({ name, words }) => `${name}\n${name}\n${words}`));

export function placesFor(query: string): PortalPlace[] {
  return ranker
    .rank(query)
    .filter((at) => ranker.coverage(query, at) > ENOUGH)
    .slice(0, PLACES_SHOWN)
    .flatMap((at) => PORTAL_PLACES[at] ?? []);
}
