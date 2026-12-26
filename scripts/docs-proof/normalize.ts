/**
 * The docs-proof hash (PLAN-ui-findings-docs-proof.md D2): sha256 of a code span's NORMALISED text, truncated to 12 hex.
 * The hash is the contract every proof in a docs page's front matter is stamped with, so the normalisation below is the
 * definition of "the code moved". It must hold across an edit that changes only layout or comments, and move on any
 * edit that changes what the code says.
 *
 * Each language supplies a lexing of the WHOLE file (comment ranges, and the verbatim ranges whose inner whitespace is
 * content: string, template and regex literals), so a span sliced out of the file (a symbol, a region or a line range)
 * is normalised with the file's real token boundaries rather than by re-lexing a fragment that may open mid-string.
 *
 * Two modes:
 *   - `braces` (TypeScript, JavaScript, Go, and any other file): comments dropped; outside verbatim ranges every
 *     whitespace run is removed, except between two word characters (where it becomes one space) and between two of
 *     `+` and `-` (so `a + +b` never reads as `a ++b`). So `f( a )`, `f(a)` and a re-indent all hash alike, while
 *     `return x` and `returnx` do not. Verbatim ranges are copied byte for byte, CRLF folded to LF.
 *   - `python`: the same within a logical line, but indentation is syntax there, so the text is kept as logical lines
 *     (a bracket, a triple-quoted string or a backslash continues a line), each prefixed by its block DEPTH rather than
 *     its column. A 4-to-2-space re-indent holds; moving a statement into or out of a block moves the hash. Blank and
 *     comment-only lines are dropped. A triple-quoted string's whitespace runs collapse to one space, since it is
 *     almost always a docstring and a re-indent would otherwise move it.
 *
 * Accepted limits, named so nobody rediscovers them: a newline is layout here, so an edit that changes JavaScript's or
 * Go's automatic semicolon insertion by moving a line break alone (`return\nx`) does not move the hash.
 */
import { createHash } from 'node:crypto';

export const HASH_LENGTH = 12;

export interface Range {
  start: number;
  end: number;
}

export interface VerbatimRange extends Range {
  /** Collapse whitespace runs inside to one space (a Python triple-quoted string). */
  collapse?: boolean;
}

/** A whole file's comment and verbatim ranges, each sorted by start and non-overlapping. */
export interface Lexed {
  comments: Range[];
  verbatim: VerbatimRange[];
}

export type Mode = 'braces' | 'python';

export function hash12(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex').slice(0, HASH_LENGTH);
}

const WORD = /[\p{L}\p{N}_$]/u;
const SIGN = new Set(['+', '-']);

/** Whether a whitespace run between `prev` and `next` must survive as one space. */
function keepsSpace(prev: string, next: string): boolean {
  return (WORD.test(prev) && WORD.test(next)) || (SIGN.has(prev) && SIGN.has(next));
}

/** An index over sorted ranges: `at(i)` is the range holding offset i, if any, moving forward only. */
class Cursor<T extends Range> {
  private k = 0;
  constructor(private readonly ranges: T[]) {}
  at(i: number): T | undefined {
    while (this.k < this.ranges.length && (this.ranges[this.k] as T).end <= i) this.k++;
    const r = this.ranges[this.k];
    return r && r.start <= i ? r : undefined;
  }
}

/** One piece of a span: code characters (whitespace-normalised) or a verbatim run (copied). */
type Piece = { code: string } | { verbatim: string; collapse: boolean };

/** Split `src[start, end)` into code and verbatim pieces, comments dropped (a dropped comment separates like a space). */
function pieces(src: string, start: number, end: number, lexed: Lexed): Piece[] {
  const out: Piece[] = [];
  const comments = new Cursor(lexed.comments);
  const verbatim = new Cursor(lexed.verbatim);
  let code = '';
  let i = start;
  while (i < end) {
    const c = comments.at(i);
    if (c) {
      code += ' ';
      i = Math.min(c.end, end);
      continue;
    }
    const v = verbatim.at(i);
    if (v) {
      if (code) out.push({ code });
      code = '';
      const stop = Math.min(v.end, end);
      out.push({ verbatim: src.slice(i, stop), collapse: v.collapse === true });
      i = stop;
      continue;
    }
    code += src[i];
    i++;
  }
  if (code) out.push({ code });
  return out;
}

/** Normalise a run of pieces as one line of code (newlines are layout). */
function flatten(ps: Piece[]): string {
  let out = '';
  let pending = false;
  const emit = (ch: string): void => {
    if (pending && out && keepsSpace(out[out.length - 1] as string, ch)) out += ' ';
    pending = false;
    out += ch;
  };
  for (const p of ps) {
    if ('code' in p) {
      for (const ch of p.code) {
        if (/\s/.test(ch)) pending = true;
        else emit(ch);
      }
      continue;
    }
    const text = p.collapse ? p.verbatim.replace(/\s+/g, ' ') : p.verbatim.replace(/\r\n/g, '\n');
    if (!text) continue;
    emit(text[0] as string);
    out += text.slice(1);
  }
  return out;
}

/** The normalised text of `src[start, end)` under `mode`. */
export function normalizeSpan(
  src: string,
  start: number,
  end: number,
  lexed: Lexed,
  mode: Mode
): string {
  const ps = pieces(src, start, end, lexed);
  return mode === 'python' ? pythonLines(ps) : flatten(ps);
}

/** Column width of a leading-whitespace run, a tab counting to the next multiple of 8 as Python's tokenizer does. */
function width(ws: string): number {
  let w = 0;
  for (const ch of ws) w = ch === '\t' ? w + 8 - (w % 8) : w + 1;
  return w;
}

/**
 * Python: cut the pieces into logical lines (a newline in code at bracket depth 0, not after a backslash, ends one;
 * newlines inside verbatim pieces never do), then emit `<depth>|<flattened line>` per non-empty logical line.
 */
function pythonLines(ps: Piece[]): string {
  const lines: Piece[][] = [];
  let cur: Piece[] = [];
  let buf = '';
  let depth = 0;
  const flushBuf = (): void => {
    if (buf) cur.push({ code: buf });
    buf = '';
  };
  for (const p of ps) {
    if (!('code' in p)) {
      flushBuf();
      cur.push(p);
      continue;
    }
    for (const ch of p.code) {
      if ('([{'.includes(ch)) depth++;
      else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
      if (ch === '\n' && depth === 0 && !/\\\r?$/.test(buf)) {
        flushBuf();
        lines.push(cur);
        cur = [];
        continue;
      }
      buf += ch;
    }
  }
  flushBuf();
  lines.push(cur);

  const out: string[] = [];
  const stack: number[] = [];
  for (const line of lines) {
    const first = line[0];
    const lead =
      first && 'code' in first ? ((/^[ \t]*/.exec(first.code) as RegExpExecArray)[0] ?? '') : '';
    const body = flatten(
      line.map((p) => ('code' in p ? { code: p.code.replace(/\\\r?\n/g, ' ') } : p))
    );
    if (!body) continue;
    const w = width(lead);
    while (stack.length > 0 && (stack[stack.length - 1] as number) > w) stack.pop();
    if (stack.length === 0 || (stack[stack.length - 1] as number) < w) stack.push(w);
    out.push(`${stack.length - 1}|${body}`);
  }
  return out.join('\n');
}

/** Offsets of each line start (0-based line index to offset), plus a sentinel at src.length. */
export function lineStarts(src: string): number[] {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}

/** The 1-based line of an offset. */
export function lineOf(starts: number[], offset: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((starts[mid] as number) <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/** `src` with every comment blanked and every verbatim range reduced to its first character, newlines kept, so a
 * line-oriented scanner sees code structure only and every offset still lines up with `src`. */
export function mask(src: string, lexed: Lexed): string {
  const chars = src.split('');
  for (const r of lexed.comments)
    for (let i = r.start; i < r.end; i++) if (chars[i] !== '\n') chars[i] = ' ';
  for (const r of lexed.verbatim)
    for (let i = r.start + 1; i < r.end; i++) if (chars[i] !== '\n') chars[i] = ' ';
  return chars.join('');
}
