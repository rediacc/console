/**
 * The Go side of the docs-proof resolver (PLAN-ui-findings-docs-proof.md D2): a lexer for comments and literals, and a
 * symbol resolver over the masked source (comments blanked, literals reduced to their opening character), so a brace or
 * keyword inside a string or comment is never read as structure.
 *
 * Symbols: `Name` is a top-level func, type, var or const (a grouped `const ( ... )` spec counts, a multi-name spec
 * `A, B = 1, 2` answers to each name); `Type.Name` is a method on `Type` (pointer or value receiver, with or without a
 * receiver name, generic receivers included) or, failing that, a field of the struct `Type`.
 */
import { type Lexed, mask, type Range, type VerbatimRange } from './normalize.ts';

export function lexGo(src: string): Lexed {
  const comments: Range[] = [];
  const verbatim: VerbatimRange[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') {
      const nl = src.indexOf('\n', i);
      const end = nl < 0 ? src.length : nl;
      comments.push({ start: i, end });
      i = end;
    } else if (c === '/' && d === '*') {
      const close = src.indexOf('*/', i + 2);
      const end = close < 0 ? src.length : close + 2;
      comments.push({ start: i, end });
      i = end;
    } else if (c === '`') {
      const close = src.indexOf('`', i + 1);
      const end = close < 0 ? src.length : close + 1;
      verbatim.push({ start: i, end });
      i = end;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
      const end = Math.min(j + 1, src.length);
      verbatim.push({ start: i, end });
      i = end;
    } else i++;
  }
  return { comments, verbatim };
}

const OPEN = '([{';
const CLOSE = ')]}';

/** Bracket depth at the start of every offset of `m` (masked source), as a running array. */
function depths(m: string): Int32Array {
  const out = new Int32Array(m.length + 1);
  let d = 0;
  for (let i = 0; i < m.length; i++) {
    out[i] = d;
    const ch = m[i] as string;
    if (OPEN.includes(ch)) d++;
    else if (CLOSE.includes(ch)) d = Math.max(0, d - 1);
  }
  out[m.length] = d;
  return out;
}

/** From `from`, the end of the line on which the depth first returns to `base` (exclusive of the newline). */
function endAtDepth(m: string, dep: Int32Array, from: number, base: number): number {
  for (let i = from; i < m.length; i++) if (m[i] === '\n' && dep[i] === base) return i;
  return m.length;
}

/** The end of a func whose header starts at `from`: its body's closing brace, skipping a struct{}/interface{} type. */
function funcEnd(m: string, dep: Int32Array, from: number): number {
  for (let i = from; i < m.length; i++) {
    if (m[i] !== '{' || dep[i] !== 0) continue;
    if (/\b(struct|interface)\s*$/.test(m.slice(Math.max(from, i - 32), i))) {
      // a type literal in the signature: skip to its close and keep looking for the body
      let j = i + 1;
      while (j < m.length && dep[j + 1] !== 0) j++;
      i = j;
      continue;
    }
    let j = i + 1;
    while (j < m.length && !(m[j] === '}' && dep[j] === 1)) j++;
    return Math.min(j + 1, m.length);
  }
  return endAtDepth(m, dep, from, 0);
}

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Top-level (depth 0) regex matches at line starts in masked source. */
function topMatches(m: string, dep: Int32Array, re: RegExp): RegExpExecArray[] {
  const out: RegExpExecArray[] = [];
  for (const x of m.matchAll(re)) if (dep[x.index] === 0) out.push(x as RegExpExecArray);
  return out;
}

/** A spec named `name` inside a grouped `var|const|type ( ... )` block, at depth 1. */
function groupedSpecs(m: string, dep: Int32Array, name: string): Range[] {
  const out: Range[] = [];
  for (const g of topMatches(m, dep, /^(?:var|const|type)\s*\(/gm)) {
    const open = g.index + g[0].length - 1;
    let close = open + 1;
    while (close < m.length && !(m[close] === ')' && dep[close] === 1)) close++;
    const re = new RegExp(
      `^[ \\t]*(?:[A-Za-z_]\\w*[ \\t]*,[ \\t]*)*${esc(name)}\\b(?![ \\t]*\\.)`,
      'gm'
    );
    re.lastIndex = open + 1;
    for (let x = re.exec(m); x && x.index < close; x = re.exec(m)) {
      if (dep[x.index + x[0].length - 1] !== 1) continue;
      const start = x.index + (/^[ \t]*/.exec(x[0])?.[0].length ?? 0);
      out.push({ start, end: Math.min(endAtDepth(m, dep, start, 1), close) });
    }
  }
  return out;
}

/** The field `field` inside the struct type spanning `type`. */
function structField(m: string, dep: Int32Array, type: Range, field: string): Range[] {
  const out: Range[] = [];
  const re = new RegExp(`^[ \\t]*${esc(field)}\\b`, 'gm');
  re.lastIndex = type.start;
  for (let x = re.exec(m); x && x.index < type.end; x = re.exec(m)) {
    if (dep[x.index] !== 1) continue;
    const start = x.index + (/^[ \t]*/.exec(x[0])?.[0].length ?? 0);
    out.push({ start, end: endAtDepth(m, dep, start, 1) });
  }
  return out;
}

export function resolveGoSymbol(src: string, lexed: Lexed, path: string[]): Range[] {
  const m = mask(src, lexed);
  const dep = depths(m);
  if (path.length === 1) {
    const name = esc(path[0] as string);
    const out: Range[] = [];
    for (const x of topMatches(m, dep, new RegExp(`^func[ \\t]+${name}[ \\t]*[[(]`, 'gm')))
      out.push({ start: x.index, end: funcEnd(m, dep, x.index) });
    for (const x of topMatches(m, dep, new RegExp(`^(?:type|var|const)[ \\t]+${name}\\b`, 'gm')))
      out.push({ start: x.index, end: endAtDepth(m, dep, x.index, 0) });
    out.push(...groupedSpecs(m, dep, path[0] as string));
    return out.sort((a, b) => a.start - b.start);
  }
  if (path.length !== 2) return [];
  const [type, member] = path.map(esc) as [string, string];
  const recv = `\\([ \\t]*(?:[A-Za-z_]\\w*[ \\t]+)?\\*?[ \\t]*${type}(?:\\[[^\\]]*\\])?[ \\t]*\\)`;
  const methods = topMatches(
    m,
    dep,
    new RegExp(`^func[ \\t]*${recv}[ \\t]*${member}[ \\t]*[[(]`, 'gm')
  ).map((x) => ({
    start: x.index,
    end: funcEnd(m, dep, x.index + x[0].length - 1),
  }));
  if (methods.length > 0) return methods;
  const types = resolveGoSymbol(src, lexed, [path[0] as string]).filter((r) =>
    /^(?:type[ \t]+)?[A-Za-z_]\w*[ \t]+struct\b/.test(m.slice(r.start, r.end))
  );
  return types.flatMap((t) => structField(m, dep, t, path[1] as string));
}
