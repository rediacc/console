/**
 * The TypeScript and JavaScript side of the docs-proof resolver (PLAN-ui-findings-docs-proof.md D2).
 *
 * D2 names "the TypeScript compiler API", but TypeScript 7 (the root devDependency) ships no JavaScript compiler API, so
 * the parse is oxc's, the parser the repository's own gates already use (scripts/gates/lib/oxc-module.ts). Its offsets
 * are UTF-16, the same units as a JavaScript string, so every span slices the source directly.
 *
 * A symbol is a top-level declaration by name, exported or not: a function (every overload signature with it), a class,
 * an interface, a type alias, an enum, a namespace, or a `const`/`let`/`var` binding. `export default` answers to
 * `default` and to its own name. A path `A.b.c` then walks members: a class's methods, properties and accessors (a
 * getter and its setter are both taken), an interface's or type literal's members, an object literal's properties (the
 * initialiser may sit under `as`, `satisfies` or parentheses), an enum's members and a namespace's declarations.
 */
import { parseSync } from 'oxc-parser';
import type { Lexed, Range, VerbatimRange } from './normalize.ts';

/** The slice of the oxc ESTree shape this resolver reads. */
interface Node {
  type: string;
  start: number;
  end: number;
  [k: string]: unknown;
}

const isNode = (v: unknown): v is Node =>
  typeof v === 'object' && v !== null && typeof (v as { type?: unknown }).type === 'string';

/** The nodes of a field that should hold a node list; anything else reads as no members. */
const list = (v: unknown): Node[] => (Array.isArray(v) ? v.filter(isNode) : []);

export interface TsParsed {
  program: Node;
  lexed: Lexed;
}

/** Parse a TS/JS file; a parse error is returned as a message, never an empty program. */
export function parseTs(file: string, src: string): TsParsed | { error: string } {
  const res = parseSync(file, src, { sourceType: 'module' });
  if (res.errors.length > 0) return { error: res.errors[0]?.message ?? 'unknown parse error' };
  const program = res.program as unknown as Node;
  const comments: Range[] = res.comments.map((c) => ({ start: c.start, end: c.end }));
  const verbatim: VerbatimRange[] = [];
  walk(program, (n) => {
    if (n.type === 'Literal' && (typeof n.value === 'string' || n.regex !== undefined)) {
      verbatim.push({ start: n.start, end: n.end });
      return false;
    }
    // An expression template's holes are `expressions`, a template literal type's are `types`; both keep their text
    // verbatim, since a space inside either changes the string it denotes.
    if (n.type === 'TemplateLiteral') {
      verbatim.push(...templateGaps(src, n, n.expressions));
      return true;
    }
    if (n.type === 'TSTemplateLiteralType') {
      verbatim.push(...templateGaps(src, n, n.types));
      return true;
    }
    return true;
  });
  verbatim.sort((a, b) => a.start - b.start);
  return { program, lexed: { comments: comments.sort((a, b) => a.start - b.start), verbatim } };
}

/** Visit every node depth first; `visit` returning false skips that node's children. */
function walk(n: Node, visit: (n: Node) => boolean): void {
  if (!visit(n)) return;
  for (const [k, v] of Object.entries(n)) {
    if (k === 'start' || k === 'end' || k === 'type') continue;
    if (Array.isArray(v)) {
      for (const c of v) if (isNode(c)) walk(c, visit);
    } else if (isNode(v)) walk(v, visit);
  }
}

/**
 * A template literal's (or a template literal type's) text between its holes, as verbatim ranges. The `${` that opens
 * a hole and the `}` that closes one are code, with the whitespace beside them, so `${ name }` and `${name}` hash alike
 * while a space in the template's text does not.
 */
function templateGaps(src: string, n: Node, holes: unknown): VerbatimRange[] {
  const exprs = list(holes).sort((a, b) => a.start - b.start);
  const out: VerbatimRange[] = [];
  let from = n.start;
  const push = (start: number, end: number): void => {
    let s = start;
    let e = end;
    const head = /^\s*\}/.exec(src.slice(s, e));
    if (s !== n.start && head) s += head[0].length;
    const tail = /\$\{\s*$/.exec(src.slice(s, e));
    if (tail) e -= tail[0].length;
    if (e > s) out.push({ start: s, end: e });
  };
  for (const x of exprs) {
    push(from, x.start);
    from = x.end;
  }
  push(from, n.end);
  return out;
}

/** The declared name(s) of a top-level statement, with the node whose span is hashed. */
function declared(stmt: Node): { name: string; node: Node }[] {
  if (stmt.type === 'ExportNamedDeclaration')
    return isNode(stmt.declaration) ? declared(stmt.declaration) : [];
  if (stmt.type === 'ExportDefaultDeclaration') {
    const d = stmt.declaration as Node;
    const inner = isNode(d) ? declared(d) : [];
    return [{ name: 'default', node: d }, ...inner.map((x) => ({ name: x.name, node: x.node }))];
  }
  if (stmt.type === 'VariableDeclaration') {
    const decls = stmt.declarations as Node[];
    return decls
      .filter((d) => isNode(d.id) && d.id.type === 'Identifier')
      .map((d) => ({ name: (d.id as Node).name as string, node: decls.length === 1 ? stmt : d }));
  }
  const id = stmt.id;
  if (!isNode(id)) return [];
  const name =
    typeof id.name === 'string' ? id.name : typeof id.value === 'string' ? id.value : undefined;
  return name ? [{ name, node: stmt }] : [];
}

/** Top-level declarations named `name` in a statement list. */
function topLevel(body: Node[], name: string): Node[] {
  return body.flatMap((s) =>
    declared(s)
      .filter((d) => d.name === name)
      .map((d) => d.node)
  );
}

/** The name a class member, interface member, property or enum member answers to. */
function keyName(n: Node): string | undefined {
  const k = (n.key ?? n.id) as Node | undefined;
  if (!isNode(k)) return undefined;
  if (k.type === 'PrivateIdentifier') return `#${k.name as string}`;
  if (typeof k.name === 'string') return k.name;
  if (typeof k.value === 'string' || typeof k.value === 'number') return String(k.value);
  return undefined;
}

/** Strip `as`, `satisfies`, `<T>` and parentheses off an expression. */
function unwrap(n: Node): Node {
  let cur = n;
  while (
    [
      'TSAsExpression',
      'TSSatisfiesExpression',
      'TSTypeAssertion',
      'ParenthesizedExpression',
    ].includes(cur.type) &&
    isNode(cur.expression)
  )
    cur = cur.expression;
  return cur;
}

/** The member lists a node holds, by its kind. */
function members(n: Node): Node[] {
  switch (n.type) {
    case 'VariableDeclaration': {
      const decls = n.declarations as Node[];
      return decls.length === 1 && decls[0] ? members(decls[0]) : [];
    }
    case 'VariableDeclarator':
      return isNode(n.init) ? members(unwrap(n.init)) : [];
    case 'ClassDeclaration':
    case 'ClassExpression':
      return list((n.body as Node).body);
    case 'TSInterfaceDeclaration':
      return list((n.body as Node).body);
    case 'TSTypeAliasDeclaration':
      return isNode(n.typeAnnotation) ? members(n.typeAnnotation) : [];
    case 'TSTypeLiteral':
      return list(n.members);
    case 'ObjectExpression':
      return list(n.properties).filter((p) => p.type === 'Property');
    case 'TSEnumDeclaration': {
      const body = n.body as Node | undefined;
      return list(isNode(body) ? body.members : n.members);
    }
    case 'TSModuleDeclaration': {
      const body = n.body as Node | undefined;
      return isNode(body) && Array.isArray(body.body) ? (body.body as Node[]) : [];
    }
    case 'Property':
    case 'PropertyDefinition':
      return isNode(n.value) ? members(unwrap(n.value)) : [];
    default:
      return [];
  }
}

/** Members named `name` under `n`; in a namespace, its declarations named `name`. */
function memberNamed(n: Node, name: string): Node[] {
  if (n.type === 'TSModuleDeclaration') return topLevel(members(n), name);
  return members(n).filter((m) => keyName(m) === name);
}

/** The spans a symbol path names, in source order; empty when any segment is not found. */
export function resolveTsSymbol(program: Node, path: string[]): Range[] {
  const [head, ...rest] = path;
  if (head === undefined) return [];
  let nodes = topLevel(program.body as Node[], head);
  for (const seg of rest) nodes = nodes.flatMap((n) => memberNamed(n, seg));
  return nodes.map((n) => ({ start: n.start, end: n.end })).sort((a, b) => a.start - b.start);
}
