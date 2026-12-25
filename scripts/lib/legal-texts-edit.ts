/**
 * Puts the words of a translator into the files of the legal texts, one string or paragraph at a time, so that nothing
 * else in a file moves (scripts/lib/legal-texts.ts).
 */
import { blocksOf, formatOf, formsOf, type LegalText } from './legal-texts.js';

interface Node {
  start: number;
  end: number;
  children: Map<string, Node> | null;
  list: boolean;
}

/** Where each value of a JSON source stands. The source was read by JSON.parse before, so it is well formed. */
function nodesOf(source: string): Node {
  let at = 0;
  const space = () => {
    while (/\s/.test(source[at] ?? '')) at++;
  };
  const text = (): string => {
    const start = at++;
    while (source[at] !== '"') at += source[at] === '\\' ? 2 : 1;
    at++;
    return JSON.parse(source.slice(start, at)) as string;
  };
  const value = (): Node => {
    space();
    const start = at;
    const open = source[at];
    if (open === '"') text();
    else if (open === '{' || open === '[') {
      const list = open === '[';
      const children = new Map<string, Node>();
      at++;
      space();
      while (source[at] !== '}' && source[at] !== ']') {
        const key = list ? String(children.size) : text();
        space();
        if (!list) at++;
        children.set(key, value());
        space();
        if (source[at] === ',') at++;
        space();
      }
      at++;
      return { start, end: at, children, list };
    } else while (/[^\s,\]}]/.test(source[at] ?? ',')) at++;
    return { start, end: at, children: null, list: false };
  };
  return value();
}

const childOf = (node: Node | undefined, key: string): Node | undefined => node?.children?.get(key);
const nodeAt = (root: Node, path: readonly string[]): Node | undefined => {
  let node: Node | undefined = root;
  for (const key of path) node = childOf(node, key);
  return node;
};

const indentAt = (source: string, at: number): string =>
  /^[ \t]*/.exec(source.slice(source.lastIndexOf('\n', at - 1) + 1))?.[0] ?? '';

/** Sets one string, or puts it behind its neighbour in the order of the original. */
function setString(
  source: string,
  original: string,
  path: string[],
  fromPath: string[],
  words: string
): string {
  const root = nodesOf(source);
  const node = nodeAt(root, path);
  if (node) {
    if (node.children) throw new Error(`${path.join('/')} is no text`);
    return source.slice(0, node.start) + JSON.stringify(words) + source.slice(node.end);
  }
  // The highest level that the translation lacks: the rest of the branch is made with it.
  let depth = 1;
  while (nodeAt(root, path.slice(0, depth))) depth++;
  const parent = nodeAt(root, path.slice(0, depth - 1));
  const from = nodesOf(original);
  const level = fromPath.length - path.length + depth;
  const model = nodeAt(from, fromPath.slice(0, level - 1));
  if (!parent?.children || !model?.children)
    throw new Error(`${path.join('/')} has no place in the file`);
  let branch: unknown = words;
  for (let i = path.length - 1; i >= depth; i--) {
    const list = nodeAt(from, fromPath.slice(0, fromPath.length - path.length + i))?.list;
    branch = list ? [branch] : { [path[i] ?? '']: branch };
  }
  const key = path[depth - 1] ?? '';
  const before = [...model.children.keys()];
  const neighbour = before
    .slice(0, before.indexOf(key))
    .reverse()
    .map((sibling) => parent.children?.get(sibling))
    .find((sibling) => sibling !== undefined);
  const first = [...parent.children.values()][0];
  if (!first)
    throw new Error(
      `${path.slice(0, depth - 1).join('/')} is empty: write the first value by hand`
    );
  const pad = indentAt(source, (neighbour ?? first).start);
  const body = JSON.stringify(branch, null, 2).replaceAll('\n', `\n${pad}`);
  const line = parent.list ? body : `${JSON.stringify(key)}: ${body}`;
  if (neighbour) {
    return `${source.slice(0, neighbour.end)},\n${pad}${line}${source.slice(neighbour.end)}`;
  }
  const at = parent.start + 1;
  return `${source.slice(0, at)}\n${pad}${line},${source.slice(at)}`;
}

/** Takes a value out, with the comma that belongs to it. */
function removeValue(source: string, path: string[]): string {
  const root = nodesOf(source);
  const parent = nodeAt(root, path.slice(0, -1));
  const siblings = [...(parent?.children?.entries() ?? [])];
  const i = siblings.findIndex(([key]) => key === path.at(-1));
  const own = siblings[i]?.[1];
  if (!parent || !own) return source;
  const before = siblings[i - 1]?.[1];
  const after = siblings[i + 1]?.[1];
  if (before) return source.slice(0, before.end) + source.slice(own.end);
  if (!after) return removeValue(source, path.slice(0, -1));
  const lineOf = (node: Node, key: string) =>
    parent.list ? node.start : source.lastIndexOf(JSON.stringify(key), node.start);
  return (
    source.slice(0, lineOf(own, siblings[i]?.[0] ?? '')) +
    source.slice(lineOf(after, siblings[i + 1]?.[0] ?? ''))
  );
}

export interface Edit {
  part: string;
  /** Null takes the part out. */
  words: string | null;
}

/** The new source of a translation. `original` is the source of the original file: it gives a new part its place. */
export function withEdits(
  text: LegalText,
  language: string,
  source: string,
  original: string,
  edits: readonly Edit[]
): string {
  if (formatOf(text) !== 'json') return withBlocks(text, source, edits);
  const base = (of: string) => (text.at ?? '').replaceAll('{lang}', of).split('/').filter(Boolean);
  let out = source;
  const set = (steps: string[], words: string) => {
    out = setString(
      out,
      original,
      [...base(language), ...steps],
      [...base(text.original), ...steps],
      words
    );
  };
  // From the last item of a list to the first, so that the places of the others stay.
  const gone = edits.filter((edit) => edit.words === null);
  for (const { part } of [...gone].sort((a, b) =>
    b.part.localeCompare(a.part, 'en', { numeric: true })
  )) {
    out = removeValue(out, [...base(language), ...part.split('/')]);
  }
  for (const { part, words } of edits) {
    if (words === null) continue;
    const steps = part.split('/');
    const last = steps.pop() ?? '';
    if (last.endsWith('_')) {
      for (const [form, value] of Object.entries(formsOf(words)))
        set([...steps, `${last}${form}`], value);
    } else if (nodeAt(nodesOf(out), [...base(language), ...steps, last])?.children) {
      for (const [form, value] of Object.entries(formsOf(words)))
        set([...steps, last, form], value);
    } else set([...steps, last], words);
  }
  JSON.parse(out);
  return out;
}

function withBlocks(text: LegalText, source: string, edits: readonly Edit[]): string {
  const blocks = new Map(blocksOf(text, source).map((block) => [block.key, block]));
  const placed = edits.map(({ part, words }) => {
    const block = blocks.get(part);
    if (!block || words === null) {
      throw new Error(
        `${part}: put a new paragraph in, or take an old one out, by hand and then use "record"`
      );
    }
    return { block, words };
  });
  let out = source;
  for (const { block, words } of placed.sort((a, b) => b.block.start - a.block.start)) {
    out = out.slice(0, block.start) + words + out.slice(block.end);
  }
  return out;
}
