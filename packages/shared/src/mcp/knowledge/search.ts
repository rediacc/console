import { Bm25 } from './bm25.js';
import {
  type CommandEntry,
  type DocEntry,
  type SearchIndex,
  searchIndexSchema,
} from './index-schema.js';

/** The most commands and docs chunks one search answers in full. */
export const SEARCH_MAX_HITS = 5;

/** The further commands a search names in one line each. */
export const SEARCH_MAX_ALSO = 4;

/** Below this share of the query's words in the best hit, a search says that its match is weak. */
const WEAK_COVERAGE = 1 / 3;

export type SearchKind = 'any' | 'commands' | 'docs';

type CommandHit = Omit<CommandEntry, 'terms'>;

/** What one search found, best first. */
export interface Found {
  commands: CommandHit[];
  /** The next commands in rank, for a card whose words the query did not use. */
  also: Pick<CommandHit, 'path' | 'purpose'>[];
  docs: DocEntry[];
  /** No hit holds enough of the query's words to be trusted. */
  weak: boolean;
}

export interface KnowledgeSearch {
  /** The names of all docs pages. */
  pages(): Promise<ReadonlySet<string>>;
  search(query: string, kind?: SearchKind): Promise<Found>;
}

/** One kind of entry with a ranker of its own: a long docs page never competes with a one-line card. */
interface Shelf<T> {
  entries: T[];
  ranker: Bm25;
}

interface Loaded {
  commands: Shelf<CommandHit>;
  docs: Shelf<DocEntry>;
}

/** How many of each kind a search shows. */
const SHOWN: Record<SearchKind, { commands: number; docs: number }> = {
  any: { commands: 3, docs: 2 },
  commands: { commands: SEARCH_MAX_HITS, docs: 0 },
  docs: { commands: 0, docs: 3 },
};

/** The path and the title count twice: a query that names a command or a page means it. */
function commandText(entry: CommandEntry): string {
  return [entry.path, entry.path, entry.purpose, ...entry.terms].join('\n');
}

/** Without `above`: ranked, the headings above would lift every part below them for their words. */
function docText(entry: DocEntry): string {
  return [entry.title, entry.heading, entry.heading, entry.text].join('\n');
}

/** The name of a part of a page as a reader sees it: the page, the headings above the part, and its own. */
export function docName({ title, heading, above }: DocEntry): string {
  const path = [above, heading].filter(Boolean).join(' > ');
  return path === '' || path === title ? title : `${title}: ${path}`;
}

/** Docs pages the index leaves out (build-search-index.ts `SKIPPED_DOCS`): they exist all the same. */
const UNINDEXED_PAGES = ['cli-application', 'admin-portal'] as const;

/** The name of the page a chunk's `/en/docs/<name>#<heading>` is on. */
const pageOf = (url: string): string => url.replace(/#.*$/, '').replace(/^.*\//, '');

function load(index: SearchIndex): Loaded {
  return {
    commands: {
      entries: index.commands.map(({ terms: _, ...shown }) => shown),
      ranker: new Bm25(index.commands.map(commandText)),
    },
    docs: { entries: index.docs, ranker: new Bm25(index.docs.map(docText)) },
  };
}

/** The best `count` entries of a shelf, and how much of the query the first one holds. */
function best<T>({ entries, ranker }: Shelf<T>, query: string, count: number) {
  const order = count > 0 ? ranker.rank(query).slice(0, count) : [];
  return {
    hits: order.flatMap((at) => entries[at] ?? []),
    coverage: order[0] === undefined ? 0 : ranker.coverage(query, order[0]),
  };
}

/**
 * Search over the CLI commands and the docs. `read` hands over the parsed JSON of the index; it runs on the
 * first search only, and again on the next one when it failed.
 */
export function createKnowledgeSearch(read: () => Promise<unknown>): KnowledgeSearch {
  let loading: Promise<Loaded> | undefined;
  const loaded = (): Promise<Loaded> => {
    loading ??= read()
      .then((raw) => load(searchIndexSchema.parse(raw)))
      .catch((error: unknown) => {
        loading = undefined;
        throw error;
      });
    return loading;
  };
  return {
    async pages() {
      const { docs } = await loaded();
      return new Set([...UNINDEXED_PAGES, ...docs.entries.map(({ url }) => pageOf(url))]);
    },
    async search(query, kind = 'any') {
      const shelves = await loaded();
      const shown = SHOWN[kind];
      const wanted = shown.commands > 0 ? shown.commands + SEARCH_MAX_ALSO : 0;
      const commands = best(shelves.commands, query, wanted);
      const docs = best(shelves.docs, query, shown.docs);
      return {
        commands: commands.hits.slice(0, shown.commands),
        also: commands.hits.slice(shown.commands).map(({ path, purpose }) => ({ path, purpose })),
        docs: docs.hits,
        weak: Math.max(commands.coverage, docs.coverage) < WEAK_COVERAGE,
      };
    },
  };
}
