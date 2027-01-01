/**
 * The subprocessor list of the Data Processing Agreement, for the mail its Section 7 promises before a change.
 *
 * The lists come from the agreement itself: the English one of each version from its archive, and the newest one in
 * every language from the translation files the page is built from (scripts/gen/gen-legal.ts). So the mail and the agreement cannot name
 * different companies. This module is not part of the `legal` index: only the account server sends the mail.
 */
import type { SupportedLanguage } from '../i18n/types.js';
import { SUBPROCESSOR_LISTS } from './subprocessors.generated.js';

export { SUBPROCESSOR_LISTS } from './subprocessors.generated.js';

export interface SubprocessorLists {
  /** The English entries of each version, oldest version first. */
  readonly versions: Readonly<Record<string, readonly string[]>>;
  /** The entries of the newest version per language, in the order of its English ones. */
  readonly latest: Readonly<Partial<Record<SupportedLanguage, readonly string[]>>>;
}

export interface SubprocessorChanges {
  /** Entries of companies the older list does not name. */
  readonly added: readonly string[];
  /** Entries whose company the older list names with another description. */
  readonly changed: readonly string[];
  /** Companies only the older list names. */
  readonly removed: readonly string[];
}

/** The company of an entry `Name (place): task`. */
function company(entry: string): string {
  return entry.split(' (', 1)[0];
}

/**
 * What changed from the list of version `since` to the list of version `until`, in `language`. Only the newest list is
 * translated, so an entry the newest one no longer has in the same words is English.
 */
export function subprocessorChanges(
  since: string,
  until: string,
  language: SupportedLanguage,
  lists: SubprocessorLists = SUBPROCESSOR_LISTS
): SubprocessorChanges {
  const older = lists.versions[since];
  const newer = lists.versions[until];
  const newest = Object.values(lists.versions).at(-1);
  if (!older || !newer || !newest) {
    throw new Error(`legal: no subprocessor list for the agreement of ${older ? until : since}`);
  }
  const shown = (entry: string) => lists.latest[language]?.[newest.indexOf(entry)] ?? entry;
  const known = new Set(older.map(company));
  const listed = new Set(newer.map(company));
  const news = newer
    .filter((entry) => !older.includes(entry))
    .map((entry) => ({ text: shown(entry), added: !known.has(company(entry)) }));
  return {
    added: news.filter((n) => n.added).map((n) => n.text),
    changed: news.filter((n) => !n.added).map((n) => n.text),
    removed: [...known].filter((name) => !listed.has(name)),
  };
}
