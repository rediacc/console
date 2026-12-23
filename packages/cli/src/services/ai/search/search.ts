import { Bm25 } from './bm25.js';
import {
  type CommandEntry,
  type DocEntry,
  type SearchIndex,
  searchIndexSchema,
} from './index-schema.js';

/** The most hits one search answers. */
export const SEARCH_MAX_HITS = 5;

export type SearchKind = 'commands' | 'docs' | 'any';

export type SearchHit =
  ({ kind: 'command' } & Omit<CommandEntry, 'terms'>) | ({ kind: 'doc' } & DocEntry);

export interface KnowledgeSearch {
  search(query: string, kind?: SearchKind): Promise<SearchHit[]>;
}

/** One kind of entry with a ranker of its own: a long docs page never competes with a one-line card. */
interface Shelf {
  hits: SearchHit[];
  ranker: Bm25;
}

interface Loaded {
  commands: Shelf;
  docs: Shelf;
}

/** The commands a mixed search shows before docs take their places. */
const MIXED_COMMANDS = 3;

/** The path and the title count twice: a query that names a command or a page means it. */
function commandText(entry: CommandEntry): string {
  return [entry.path, entry.path, entry.purpose, ...entry.terms].join('\n');
}

function docText(entry: DocEntry): string {
  return [entry.title, entry.heading, entry.heading, entry.text].join('\n');
}

function load(index: SearchIndex): Loaded {
  const commands = index.commands.map(({ terms: _, ...shown }): SearchHit => {
    return { kind: 'command', ...shown };
  });
  const docs = index.docs.map((entry): SearchHit => ({ kind: 'doc', ...entry }));
  return {
    commands: { hits: commands, ranker: new Bm25(index.commands.map(commandText)) },
    docs: { hits: docs, ranker: new Bm25(index.docs.map(docText)) },
  };
}

function ranked({ hits, ranker }: Shelf, query: string): SearchHit[] {
  return ranker
    .rank(query)
    .slice(0, SEARCH_MAX_HITS)
    .flatMap((at) => hits[at] ?? []);
}

/** Both kinds: the best commands, then docs, and either fills the places the other leaves. */
function mixed(commands: SearchHit[], docs: SearchHit[]): SearchHit[] {
  const lead = commands.slice(0, MIXED_COMMANDS);
  const pages = docs.slice(0, SEARCH_MAX_HITS - lead.length);
  const rest = commands.slice(lead.length, SEARCH_MAX_HITS - pages.length);
  return [...lead, ...rest, ...pages];
}

/**
 * Search over the command cards and the docs. `read` hands over the parsed JSON of the index; it runs on the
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
    async search(query, kind = 'any') {
      const shelves = await loaded();
      if (kind === 'commands') return ranked(shelves.commands, query);
      const docs = ranked(shelves.docs, query);
      return kind === 'docs' ? docs : mixed(ranked(shelves.commands, query), docs);
    },
  };
}
