/**
 * The text a card's source hash is taken over. A card describes what its command does, so the hash follows the
 * command's code and not the order of its import block: an import sort (biome organizeImports) reorders the leading
 * imports, sorts the names inside braces, merges two imports of one module and moves `type` between the clause and
 * the name, and none of that changes a command. Everything else stays byte-exact, the import SET included: an added,
 * dropped or retargeted import still moves the hash, and so does any edit below the import block.
 *
 * The leading import block is the run of `import` declarations at the top of the file, read past comments and blank
 * lines and stopping at the first other statement. Within it each declaration becomes atoms (one per bound name, keyed
 * by module and attributes), sorted and de-duplicated per chunk. A side-effect import (`import './x.js'`) is a chunk
 * boundary, because its position is evaluation order. Comments between imports are kept in their order. A file that
 * is not JavaScript or TypeScript is hashed as it is.
 */

const SCRIPT_EXT = /\.(?:[cm]?[jt]sx?)$/;

/** True when `file` names a JavaScript or TypeScript source whose import block is normalized. */
export function isScriptSource(file: string): boolean {
  return SCRIPT_EXT.test(file);
}

interface Decl {
  start: number;
  end: number;
  text: string;
}

/**
 * One import declaration at the start of the text: an optional `type`, a default name, a namespace, a brace list
 * (newlines allowed), `from`, the module string, optional attributes and the semicolon. A side-effect import is the
 * module string alone. Anything else (`import x = require(...)`, a dynamic `import(...)`) ends the block.
 */
const DECL =
  /^import(?:\s+type)?(?:\s*[\w$]+\s*,?)?(?:\s*\*\s*as\s+[\w$]+)?(?:\s*\{[^}]*\})?\s*(?:from)?\s*(['"])[^'"\n]*\1(?:[ \t]*(?:with|assert)[ \t]*\{[^}]*\})?[ \t]*;?/;

/** The comment or blank run at `i`: its end and the comment text (empty for whitespace), or null when code starts. */
function trivia(s: string, i: number): { end: number; comment: string } | null {
  const ws = /^\s+/.exec(s.slice(i, i + 4096));
  if (ws) return { end: i + ws[0].length, comment: '' };
  if (s.startsWith('//', i)) {
    const nl = s.indexOf('\n', i);
    const end = nl < 0 ? s.length : nl;
    return { end, comment: s.slice(i, end).trimEnd() };
  }
  if (s.startsWith('/*', i)) {
    const close = s.indexOf('*/', i + 2);
    return close < 0 ? null : { end: close + 2, comment: s.slice(i, close + 2) };
  }
  return null;
}

/** The next piece of the leading block at `i`: a blank run, a comment or one import, or null where code starts. */
function piece(s: string, i: number): { end: number; comment: string; decl: boolean } | null {
  const t = trivia(s, i);
  if (t) return { ...t, decl: false };
  const m = DECL.exec(s.slice(i));
  return m ? { end: i + m[0].length, comment: '', decl: true } : null;
}

/** The leading import declarations of `s` and the comments that sit between them. */
function leadingImports(s: string): { decls: Decl[]; between: string[] } {
  const decls: Decl[] = [];
  const comments: { at: number; text: string }[] = [];
  let at = s.startsWith('#!') && s.includes('\n') ? s.indexOf('\n') : 0;
  for (let p = piece(s, at); p; at = p.end, p = piece(s, at)) {
    if (p.decl) decls.push({ start: at, end: p.end, text: s.slice(at, p.end) });
    else if (p.comment) comments.push({ at, text: p.comment });
  }
  const first = decls[0]?.start ?? 0;
  const last = decls.at(-1)?.end ?? 0;
  return { decls, between: comments.filter((c) => c.at > first && c.at < last).map((c) => c.text) };
}

const byCodeUnit = (x: string, y: string): number => {
  if (x === y) return 0;
  return x < y ? -1 : 1;
};

const squash = (t: string): string => t.replace(/\s+/g, ' ').trim();

/** One atom per name inside the braces; an inline `type` and an `import type` read the same. */
function namedAtoms(key: string, typeOnly: string, list: string): string[] {
  return list
    .split(',')
    .map(squash)
    .filter(Boolean)
    .map((spec) => {
      const inlineType = /^type\s+/.test(spec) ? 'type ' : '';
      return `${key}\0named\0${typeOnly || inlineType}${spec.replace(/^type\s+/, '')}`;
    });
}

/** The atoms one import declaration binds, or null for a side-effect import. */
function atoms(text: string): string[] | null {
  const t = squash(text.replace(/;\s*$/, ''));
  if (/^import\s*['"]/.test(t)) return null;
  const m = /^import\s+(type\s+)?([\s\S]*?)\s*from\s*(['"][^'"]*['"])\s*(.*)$/.exec(t);
  if (!m) return [`raw\0${t}`];
  const typeOnly = m[1] ? 'type ' : '';
  const key = `${m[3].slice(1, -1)}\0${m[4]}`;
  const brace = /\{([^}]*)\}/.exec(m[2]);
  const out = brace ? namedAtoms(key, typeOnly, brace[1]) : [];
  const rest = (brace ? m[2].replace(brace[0], '') : m[2]).split(',').map(squash).filter(Boolean);
  for (const r of rest) {
    const ns = /^\*\s*as\s+(\S+)$/.exec(r);
    out.push(ns ? `${key}\0ns\0${typeOnly}${ns[1]}` : `${key}\0default\0${typeOnly}${r}`);
  }
  return out.length > 0 ? out : [`${key}\0empty\0${typeOnly}`];
}

/** The text a card source hash is taken over (see the module comment). */
export function normalizeSource(file: string, content: string): string {
  if (!isScriptSource(file)) return content;
  const { decls, between } = leadingImports(content);
  if (decls.length === 0) return content;
  const chunks: string[] = [];
  let set = new Set<string>();
  const flush = (): void => {
    if (set.size > 0) chunks.push([...set].sort(byCodeUnit).join('\n'));
    set = new Set<string>();
  };
  for (const d of decls) {
    const a = atoms(d.text);
    if (a === null) {
      flush();
      chunks.push(`side-effect\0${squash(d.text.replace(/;\s*$/, ''))}`);
    } else {
      for (const x of a) set.add(x);
    }
  }
  flush();
  const head = content.slice(0, decls[0].start).trimEnd();
  const tail = content.slice(decls[decls.length - 1].end).replace(/^\s+/, '');
  return [
    head,
    '\0imports\0',
    chunks.join('\n\0chunk\0\n'),
    '\0between\0',
    between.join('\n'),
    '\0body\0',
    tail,
  ].join('\n');
}
