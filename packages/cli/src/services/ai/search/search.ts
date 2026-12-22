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

interface Loaded {
  hits: SearchHit[];
  ranker: Bm25;
}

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
    hits: [...commands, ...docs],
    ranker: new Bm25([...index.commands.map(commandText), ...index.docs.map(docText)]),
  };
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
      const { hits, ranker } = await loaded();
      return ranker
        .rank(query)
        .flatMap((at) => hits[at] ?? [])
        .filter((hit) => kind === 'any' || kind === (hit.kind === 'command' ? 'commands' : 'docs'))
        .slice(0, SEARCH_MAX_HITS);
    },
  };
}
