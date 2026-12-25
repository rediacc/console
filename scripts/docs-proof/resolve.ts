/**
 * Resolve one proof ref to the normalised text and hash of the code it names (PLAN-ui-findings-docs-proof.md D2).
 *
 * Files come through a `Reader`, so the same resolver answers for the working tree (`readerAt(root)`) and, for the
 * gate's old side, for any other source of file text (a git blob). A resolution is `ok` (hash, normalised text, the
 * spans' 1-based lines, whether it is a fragile line range) or `missing` with a reason: `ref` (malformed or escaping),
 * `file`, `symbol`, `region`, `range`, `parse` (the file does not parse, so nothing in it was read) or `unsupported`
 * (a symbol in a language with no symbol resolver; a region or range works in any file).
 *
 * An empty normalised text is `missing` too: a region holding only comments or blank lines proves nothing, and a proof
 * that hashes the empty string would never move.
 */
import fs from 'node:fs';
import path from 'node:path';
import { lexGo, resolveGoSymbol } from './lang-go.ts';
import { lexPython, resolvePythonSymbol } from './lang-python.ts';
import { parseTs, resolveTsSymbol } from './lang-ts.ts';
import {
  hash12,
  type Lexed,
  lineOf,
  lineStarts,
  type Mode,
  normalizeSpan,
  type Range,
} from './normalize.ts';
import { parseRef } from './ref.ts';

/** File text by repository-relative path, or undefined when there is no such file. */
export type Reader = (rel: string) => string | undefined;

export type MissingReason =
  'ref' | 'file' | 'symbol' | 'region' | 'range' | 'parse' | 'unsupported';

export type Resolution =
  | {
      status: 'ok';
      hash: string;
      normalized: string;
      fragile: boolean;
      spans: { startLine: number; endLine: number }[];
    }
  | { status: 'missing'; reason: MissingReason; detail: string };

/**
 * A reader over a directory. A missing path answers undefined, and so does a path that leaves the root, lexically or
 * through a symlink anywhere along it (the real path is checked against the root's real path, so a link inside the
 * tree pointing outside it reads as no file). Any other read error throws.
 */
export function readerAt(root: string): Reader {
  const base = path.resolve(root);
  let realBase: string | undefined;
  const inside = (p: string, b: string): boolean => p === b || p.startsWith(b + path.sep);
  return (rel) => {
    const abs = path.resolve(base, rel);
    if (!inside(abs, base)) return undefined;
    try {
      realBase ??= fs.realpathSync(base);
      if (!inside(fs.realpathSync(abs), realBase)) return undefined;
      if (!fs.statSync(abs).isFile()) return undefined;
      return fs.readFileSync(abs, 'utf8');
    } catch (e) {
      if (
        (e as NodeJS.ErrnoException).code === 'ENOENT' ||
        (e as NodeJS.ErrnoException).code === 'ENOTDIR'
      )
        return undefined;
      throw e;
    }
  };
}

type Lang = 'ts' | 'go' | 'python' | 'json' | 'other';

function langOf(file: string): Lang {
  if (/\.(?:[cm]?[jt]sx?)$/.test(file)) return 'ts';
  if (file.endsWith('.go')) return 'go';
  if (/\.pyi?$/.test(file)) return 'python';
  if (file.endsWith('.json')) return 'json';
  return 'other';
}

const missing = (reason: MissingReason, detail: string): Resolution => ({
  status: 'missing',
  reason,
  detail,
});

/** A region marker line: `// docs-proof: x`, `# docs-proof-end: x`, `/* ... *\/`, `{/* ... *\/}` or `<!-- ... -->`. */
const MARKER =
  /^[ \t]*(?:\/\/|#|\{?\/\*|<!--)[ \t]*docs-proof(-end)?:[ \t]*([A-Za-z0-9_.-]+)[ \t]*(?:\*\/\}?|-->)?[ \t]*\r?$/;

function regionSpan(src: string, name: string): Range | string {
  const starts = lineStarts(src);
  const opens: number[] = [];
  const closes: number[] = [];
  for (let k = 0; k < starts.length; k++) {
    const s = starts[k] as number;
    const e = k + 1 < starts.length ? (starts[k + 1] as number) - 1 : src.length;
    const x = MARKER.exec(src.slice(s, e));
    if (x && x[2] === name) (x[1] ? closes : opens).push(k);
  }
  if (opens.length === 0) return `no \`docs-proof: ${name}\` marker`;
  if (closes.length === 0)
    return `\`docs-proof: ${name}\` has no \`docs-proof-end: ${name}\` marker`;
  if (opens.length > 1 || closes.length > 1)
    return `region ${name} is marked ${opens.length} time(s) and closed ${closes.length} time(s); a region is marked once`;
  const [o] = opens as [number];
  const [c] = closes as [number];
  if (c <= o) return `region ${name} closes on line ${c + 1}, before it opens on line ${o + 1}`;
  return { start: starts[o + 1] as number, end: starts[c] as number };
}

const JSON_NAME = 'json';
const JSON_HEAD = `const ${JSON_NAME} =`;

/** A JSON file is one object literal, so its keys are the members of a constant: `en.json#pages.terms.sections.law`. */
function resolveJsonSymbol(file: string, src: string, keys: string[]): Range[] | string {
  const parsed = parseTs(`${file}.ts`, JSON_HEAD + src);
  if ('error' in parsed) return parsed.error;
  return resolveTsSymbol(parsed.program, [JSON_NAME, ...keys]).map(({ start, end }) => ({
    start: start - JSON_HEAD.length,
    end: end - JSON_HEAD.length,
  }));
}

export function resolveProof(ref: string, read: Reader): Resolution {
  const parsed = parseRef(ref);
  if ('error' in parsed) return missing('ref', parsed.error);
  const src = read(parsed.file);
  if (src === undefined) return missing('file', `${parsed.file} does not exist inside the tree`);
  const lang = langOf(parsed.file);

  let lexed: Lexed = { comments: [], verbatim: [] };
  let program: Parameters<typeof resolveTsSymbol>[0] | undefined;
  if (lang === 'ts') {
    const p = parseTs(parsed.file, src);
    if ('error' in p)
      return missing(
        'parse',
        `${parsed.file} does not parse (${p.error}), so nothing in it was resolved`
      );
    lexed = p.lexed;
    program = p.program;
  } else if (lang === 'go') lexed = lexGo(src);
  else if (lang === 'python') lexed = lexPython(src);
  const mode: Mode = lang === 'python' ? 'python' : 'braces';

  let spans: Range[];
  if (parsed.kind === 'symbol') {
    const name = parsed.path.join('.');
    if (lang === 'other')
      return missing(
        'unsupported',
        `${parsed.file} has no symbol resolver; bind it with #region:<name> or a line range`
      );
    if (lang === 'json') {
      const found = resolveJsonSymbol(parsed.file, src, parsed.path);
      if (typeof found === 'string')
        return missing('parse', `${parsed.file} does not parse (${found})`);
      spans = found;
    } else {
      spans =
        lang === 'ts'
          ? resolveTsSymbol(program as NonNullable<typeof program>, parsed.path)
          : lang === 'go'
            ? resolveGoSymbol(src, lexed, parsed.path)
            : resolvePythonSymbol(src, lexed, parsed.path);
    }
    if (spans.length === 0) return missing('symbol', `${parsed.file} declares no ${name}`);
  } else if (parsed.kind === 'region') {
    const r = regionSpan(src, parsed.name);
    if (typeof r === 'string') return missing('region', `${parsed.file}: ${r}`);
    spans = [r];
  } else {
    const starts = lineStarts(src);
    const lastLine = src.endsWith('\n') ? starts.length - 1 : starts.length;
    if (parsed.end > lastLine)
      return missing(
        'range',
        `${parsed.file} has ${lastLine} line(s); the range ${parsed.start}-${parsed.end} runs past it`
      );
    const end = parsed.end < starts.length ? (starts[parsed.end] as number) : src.length;
    spans = [{ start: starts[parsed.start - 1] as number, end }];
  }

  const texts = spans.map((s) => normalizeSpan(src, s.start, s.end, lexed, mode));
  const normalized = texts.join('\n');
  if (texts.every((t) => t === ''))
    return missing(
      parsed.kind === 'range' ? 'range' : parsed.kind,
      `${ref} holds no code once comments and whitespace are dropped`
    );
  const starts = lineStarts(src);
  return {
    status: 'ok',
    hash: hash12(normalized),
    normalized,
    fragile: parsed.kind === 'range',
    spans: spans.map((s) => ({
      startLine: lineOf(starts, s.start),
      endLine: lineOf(starts, Math.max(s.start, s.end - 1)),
    })),
  };
}
