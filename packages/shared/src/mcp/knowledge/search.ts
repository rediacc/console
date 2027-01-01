import { Bm25, tokens } from './bm25.js';
import { saidByDocs, subjectOf } from './everyday-words.js';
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

/** A stretch of one docs page, in the words of the page. */
export interface PageText {
  title: string;
  url: string;
  text: string;
  /** What `read` takes to go on from here; absent at the end of the page. */
  next?: string;
}

/** The most characters one reading of a page gives. */
export const READ_MAX_CHARS = 3400;

export interface KnowledgeSearch {
  /**
   * A page from the part a hit's link names, or from its start. `ref` is a link, the name of a page, or the `next` of
   * an earlier reading. Undefined for a page the index does not hold.
   */
  read(ref: string): Promise<PageText | undefined>;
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
  pages: Pages;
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

/** Splits `backup-restore#restore` or `backup-restore@4`, with or without the address before it. */
function refParts(ref: string): { page: string; anchor?: string; from?: number } {
  const [, page = '', mark, place = ''] = /^([^#@]*)(?:([#@])(.*))?$/.exec(ref.trim()) ?? [];
  const name = page.replace(/\/+$/, '').replace(/^.*\//, '');
  if (mark === '#') return { page: name, anchor: place };
  return mark === '@' ? { page: name, from: Number(place) } : { page: name };
}

/** Where on its page a reading begins: a part that is not there means the start. */
function startOf(parts: readonly DocEntry[], { anchor, from }: ReturnType<typeof refParts>) {
  if (from !== undefined) return Number.isInteger(from) && from > 0 ? from : 0;
  return Math.max(
    0,
    parts.findIndex(({ url }) => anchor !== undefined && url.endsWith(`#${anchor}`))
  );
}

function readPage(docs: readonly DocEntry[], ref: string): PageText | undefined {
  const asked = refParts(ref);
  const parts = docs.filter(({ url }) => pageOf(url) === asked.page);
  const start = startOf(parts, asked);
  const first = parts[start];
  if (first === undefined) return undefined;
  const texts: string[] = [];
  let length = 0;
  let at = start;
  for (; at < parts.length; at++) {
    const part = parts[at] as DocEntry;
    const same = at > start && parts[at - 1]?.url === part.url;
    const text = same ? part.text : `## ${part.heading}\n${part.text}`;
    // The first part is always given: a part is shorter than a reading.
    if (at > start && length + text.length > READ_MAX_CHARS) break;
    texts.push(text);
    length += text.length + 2;
  }
  return {
    title: first.title,
    url: first.url,
    text: texts.join('\n\n'),
    ...(at < parts.length ? { next: `${asked.page}@${at}` } : {}),
  };
}

/** Pages by their name, title and own description: what a page is about, apart from what a part of it mentions. */
interface Pages {
  ranker: Bm25;
  /** The place of each chunk's page in the ranker. */
  of: number[];
  /** The chunk that opens each page. */
  opens: ReadonlySet<number>;
}

/** How much a word of the docs counts that stands for one the person used. */
const SAID_WEIGHT = 0.35;
/** How much the page counts beside the part: a deep section that has the words is not yet the page about them. */
const PAGE_WEIGHT = 1;
/** How much the opening of a page gains when the page fits: it explains, where a deep part goes into one case. */
const OPENING_GAIN = 1.1;

/** The name of a part of a page as a reader sees it: the page, the headings above the part, and its own. */
export function docName({ title, heading, above }: DocEntry): string {
  const path = [above, heading].filter(Boolean).join(' > ');
  return path === '' || path === title ? title : `${title}: ${path}`;
}

/** Docs pages the index leaves out (build-search-index.ts `SKIPPED_DOCS`): they exist all the same. */
const UNINDEXED_PAGES = ['cli-application', 'admin-portal'] as const;

/** The name of the page a chunk's `/en/docs/<name>#<heading>` is on. */
const pageOf = (url: string): string => url.replace(/#.*$/, '').replace(/^.*\//, '');

function pagesOf(docs: readonly DocEntry[]): Pages {
  const at = new Map<string, number>();
  const texts: string[] = [];
  const opens = new Set<number>();
  const of = docs.map((doc, chunk) => {
    const page = pageOf(doc.url);
    const known = at.get(page);
    if (known !== undefined) return known;
    at.set(page, texts.length);
    opens.add(chunk);
    texts.push([page.replaceAll('-', ' '), doc.title, doc.title, doc.about ?? ''].join('\n'));
    return texts.length - 1;
  });
  return { ranker: new Bm25(texts), of, opens };
}

/** Passes the first entry of each group: two parts of one page would hide the page that explains it. */
function firstOf<T>(groupOf: (entry: T) => unknown): (entry: T) => boolean {
  const seen = new Set<unknown>();
  return (entry) => {
    const group = groupOf(entry);
    if (seen.has(group)) return false;
    seen.add(group);
    return true;
  };
}

/** The docs chunks that answer a query best: each by its own words and by what its page is about. */
function bestDocs({ docs, pages }: Loaded, query: string, count: number) {
  if (count === 0) return { hits: [], coverage: 0 };
  const said = saidByDocs(query);
  // A question that names nothing in particular keeps all of its words.
  const subject = tokens(subjectOf(query)).length > 0 || said ? subjectOf(query) : query;
  const both = (ranker: Bm25): number[] => {
    const other = ranker.scores(said);
    return ranker.scores(subject).map((score, at) => score + SAID_WEIGHT * (other[at] ?? 0));
  };
  const own = both(docs.ranker);
  const page = both(pages.ranker);
  const order = own
    .map((score, at) => {
      const about = page[pages.of[at] ?? -1] ?? 0;
      const opening = pages.opens.has(at) && about > 0 ? OPENING_GAIN : 1;
      return { at, score: (score + PAGE_WEIGHT * about) * opening };
    })
    .filter(({ at, score }) => score > 0 && (own[at] ?? 0) > 0)
    .sort((a, b) => b.score - a.score || a.at - b.at)
    .map(({ at }) => at)
    .filter(firstOf((at) => pages.of[at]))
    .slice(0, count);
  return {
    hits: order.flatMap((at) => docs.entries[at] ?? []),
    coverage: order[0] === undefined ? 0 : docs.ranker.coverage(query, order[0]),
  };
}

function load(index: SearchIndex): Loaded {
  return {
    commands: {
      entries: index.commands.map(({ terms: _, ...shown }) => shown),
      ranker: new Bm25(index.commands.map(commandText)),
    },
    docs: { entries: index.docs, ranker: new Bm25(index.docs.map(docText)) },
    pages: pagesOf(index.docs),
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
    async read(ref) {
      return readPage((await loaded()).docs.entries, ref);
    },
    async search(query, kind = 'any') {
      const shelves = await loaded();
      const shown = SHOWN[kind];
      const wanted = shown.commands > 0 ? shown.commands + SEARCH_MAX_ALSO : 0;
      const commands = best(shelves.commands, query, wanted);
      const docs = bestDocs(shelves, query, shown.docs);
      return {
        commands: commands.hits.slice(0, shown.commands),
        also: commands.hits.slice(shown.commands).map(({ path, purpose }) => ({ path, purpose })),
        docs: docs.hits,
        weak: Math.max(commands.coverage, docs.coverage) < WEAK_COVERAGE,
      };
    },
  };
}
