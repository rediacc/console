/**
 * The Python side of the docs-proof resolver (PLAN-ui-findings-docs-proof.md D2): a lexer for comments and string
 * literals (prefixed, triple-quoted and f-strings included), and a block resolver over the masked source.
 *
 * Symbols: `name` is a top-level `def`, `async def` or `class` (with the decorators right above it) or a module-level
 * assignment `NAME = ...` / `NAME: T = ...`; `A.b` (and deeper) walks into a class body the same way. A block runs to
 * the last line before the next logical line indented at or left of its header; a line inside a bracket, a
 * triple-quoted string or after a backslash is a continuation, never a dedent.
 */
import { type Lexed, lineStarts, mask, type Range, type VerbatimRange } from './normalize.ts';

const PREFIX = /[rRbBuUfF]{0,2}$/;

export function lexPython(src: string): Lexed {
  const comments: Range[] = [];
  const verbatim: VerbatimRange[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '#') {
      const nl = src.indexOf('\n', i);
      const end = nl < 0 ? src.length : nl;
      comments.push({ start: i, end });
      i = end;
      continue;
    }
    if (c !== '"' && c !== "'") {
      i++;
      continue;
    }
    // A string prefix (r, b, f, rb, ...) is part of the literal.
    const pre = PREFIX.exec(src.slice(Math.max(0, i - 2), i))?.[0] ?? '';
    const start = /[\w]/.test(src[i - pre.length - 1] ?? '') ? i : i - pre.length;
    const raw = /[rR]/.test(src.slice(start, i));
    const triple = src.startsWith(c.repeat(3), i);
    const q = triple ? c.repeat(3) : c;
    let j = i + q.length;
    while (j < src.length) {
      if (!raw && src[j] === '\\') {
        j += 2;
        continue;
      }
      if (src.startsWith(q, j)) break;
      if (!triple && src[j] === '\n') break;
      j++;
    }
    const end = Math.min(j + (src.startsWith(q, j) ? q.length : 0), src.length);
    verbatim.push({ start, end, collapse: triple });
    i = end;
  }
  return { comments, verbatim };
}

interface Line {
  start: number;
  end: number;
  indent: number;
  /** Starts a logical line: depth 0, not continued, not blank once masked. */
  logical: boolean;
  text: string;
}

/** The masked source's lines, each marked logical or continuation. */
function lines(m: string): Line[] {
  const starts = lineStarts(m);
  const out: Line[] = [];
  let depth = 0;
  let continued = false;
  for (let k = 0; k < starts.length; k++) {
    const start = starts[k] as number;
    const next = starts[k + 1];
    const end = next === undefined ? m.length : next - 1;
    if (start > m.length) break;
    const text = m.slice(start, end);
    const blank = text.trim() === '';
    const indent = (/^[ \t]*/.exec(text)?.[0] ?? '').replace(/\t/g, '        ').length;
    out.push({ start, end, indent, text, logical: depth === 0 && !continued && !blank });
    for (const ch of text) {
      if ('([{'.includes(ch)) depth++;
      else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
    }
    continued = /\\\s*$/.test(text);
  }
  return out;
}

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Blocks named `name` among the logical lines of `ls[from, to)` indented exactly `indent`. */
interface Block {
  /** First line (a decorator, or the header). */
  k: number;
  /** The header line. */
  h: number;
  /** One past the last line. */
  end: number;
}

function blocksNamed(ls: Line[], from: number, to: number, indent: number, name: string): Block[] {
  const header = new RegExp(`^[ \\t]*(?:(?:async[ \\t]+)?def|class)[ \\t]+${esc(name)}\\b`);
  const assign = new RegExp(`^[ \\t]*${esc(name)}[ \\t]*(?::[^=]*)?=(?!=)`);
  const out: Block[] = [];
  for (let k = from; k < to; k++) {
    const l = ls[k] as Line;
    if (!l.logical || l.indent !== indent) continue;
    const isHeader = header.test(l.text);
    if (!isHeader && !assign.test(l.text)) continue;
    // A block runs to the next logical line at or left of the header; an assignment to the next logical line.
    let e = k + 1;
    while (e < to) {
      const n = ls[e] as Line;
      if (n.logical && (!isHeader || n.indent <= indent)) break;
      e++;
    }
    while (e > k + 1 && (ls[e - 1] as Line).text.trim() === '') e--;
    let s = k;
    while (
      s > from &&
      (ls[s - 1] as Line).logical &&
      (ls[s - 1] as Line).indent === indent &&
      /^[ \t]*@/.test((ls[s - 1] as Line).text)
    )
      s--;
    out.push({ k: s, h: k, end: e });
  }
  return out;
}

export function resolvePythonSymbol(src: string, lexed: Lexed, path: string[]): Range[] {
  const ls = lines(mask(src, lexed));
  let scopes = [{ from: 0, to: ls.length, indent: 0 }];
  let found: Block[] = [];
  for (const seg of path) {
    found = scopes.flatMap((sc) => blocksNamed(ls, sc.from, sc.to, sc.indent, seg));
    scopes = found.map((b) => {
      const body = ls.slice(b.h + 1, b.end).find((l) => l.logical);
      return { from: b.h + 1, to: b.end, indent: body ? body.indent : -1 };
    });
  }
  return found.map((b) => ({ start: (ls[b.k] as Line).start, end: (ls[b.end - 1] as Line).end }));
}
