/** What of the portal fits the words of a search: pages to point at, and a setting to propose a change of (shared ai/). */
import { changeForm, PORTAL_CHANGES } from '@rediacc/shared/ai/portal-changes';
import { PORTAL_PLACES } from '@rediacc/shared/ai/portal-places';
import { Bm25 } from '@rediacc/shared/mcp/knowledge/bm25';

/** The most places one search names. */
const PLACES_SHOWN = 2;
/** An entry holds more than this share of the query's words: a question about a repository names no settings page. */
const ENOUGH = 0.5;

/** The entries of a fixed list that fit a query, best first; a name counts twice. */
function finder<T extends { name: string; words: string }>(entries: readonly T[], shown: number) {
  const ranker = new Bm25(entries.map(({ name, words }) => `${name}\n${name}\n${words}`));
  return (query: string): T[] =>
    ranker
      .rank(query)
      .filter((at) => ranker.coverage(query, at) > ENOUGH)
      .slice(0, shown)
      .flatMap((at) => entries[at] ?? []);
}

const places = finder(PORTAL_PLACES, PLACES_SHOWN);
const changes = finder(PORTAL_CHANGES, PORTAL_CHANGES.length);

/**
 * Words of a wish to loosen: "turn off two-factor" shares almost every word with the rule that turns it on. A wish that
 * is missed here does no harm, since the server makes a rule stricter or changes nothing; the card would only be odd.
 */
const LOOSENS =
  /\b(off|disable|remove|without|stop|loosen|relax|weaken|skip|exempt|exclude|allow|optional|longer|later|not|no|end|cancel)\b|n['’]t\b/i;
/** Words that make a rule strict, though they hold one of those above. */
const STRICT =
  /\b(?:no|not|without)(?: any)? (?:exceptions?|exemptions?|optional|excuses?)\b|\bnot even\b|\b(?:exempt|exclude|skip) (?:nobody|no one|none)\b|\b(?:nobody|no one|none) (?:is |are )?(?:exempt(?:ed)?|excluded)\b/gi;
const loosens = (query: string): boolean => LOOSENS.test(query.replaceAll(STRICT, ' '));

/** The portal's part of a search answer, each entry as the link the model copies. */
export interface PortalHits {
  places: string[];
  changes: string[];
}

export const NO_PORTAL: PortalHits = { places: [], changes: [] };

export const portalHits = (query: string): PortalHits => ({
  places: places(query).map(({ name, path }) => `[${name}](${path})`),
  changes: changes(query)
    .filter((change) => !('tightens' in change && loosens(query)))
    .slice(0, 1)
    .map((change) => changeForm(change)),
});
