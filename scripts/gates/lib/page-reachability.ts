/**
 * The static analysis behind check-account-page-reachability.ts: the account portal's route table, the links each
 * page renders, and which routes a signed-in user can reach by clicking.
 *
 * Pure apart from the `read` callback the caller injects, so the gate's selftest drives every helper with fixture
 * sources and no tree.
 *
 * THE MODEL, in four parts.
 *   1. ROUTES. `createBrowserRouter([...])` in router.tsx is walked as an AST (oxc-parser): `path`, `index`,
 *      `children`, a pathless layout, and a spread `...LIST.flatMap((p) => [...])` whose LIST is a module-level
 *      array of object literals (FAMILY_PAGES), expanded once per element. A route's ELEMENT is read for the
 *      components it renders; `<Navigate to=...>` as the whole element marks a redirect route.
 *   2. LINKS. Every string literal and template literal in a source file that resolves to a path under `/account`
 *      is a link that file can render: `to=`, `href=`, `navigate(...)`, `<Navigate to=...>`, a nav-config entry,
 *      a breadcrumb. Template parts resolve through constants (`${CONSOLE_BASE}`, a file-local `const A =
 *      '/account'`, an imported one) and through `.map((p) => ...)` over a known list (`${page.slug}`); a part
 *      that cannot be resolved becomes a DYNAMIC segment, which matches a route parameter and never a static
 *      segment. A template that does not resolve to an `/account` prefix at all is counted as unresolved and
 *      printed, never guessed.
 *   3. PAGES. A route renders the import closure of its element components and of every ancestor route's element
 *      (the Layout, and with it the sidebar, the user menu and the palette, is the ancestor of every portal page).
 *      The closure stops at a file that is itself some route's element, so one page's links are never credited
 *      to another page that merely imports a hook from it.
 *   4. REACHABILITY. Breadth-first from the seed routes (the post-login home and every exempted entry route,
 *      since an email, the CLI or an OAuth client brings a user there from outside): a reached route adds the
 *      links of everything it renders, and every route a link matches is reached.
 *
 * WHICH WAY IT ERRS, on purpose. Any literal under `/account` counts as a link, including one that only feeds a
 * `pathname.startsWith(...)` check. That over-counts reachability, so the gate can miss an orphan whose path is
 * merely compared somewhere; it never reports a page as an orphan while a literal link to it is rendered. The
 * other direction (a page whose only link is built from an unresolvable expression) surfaces as a red naming
 * the route, which a reader fixes by linking it with a resolvable path.
 */
import path from 'node:path';
import { parseSync } from 'oxc-parser';

/** oxc emits ESTree; children are read through `c` / `cs` / `str` so nothing here needs an unchecked cast. */
export interface Node {
  type: string;
  start: number;
  end: number;
  [k: string]: unknown;
}

const NIL: Node = { type: 'Nil', start: 0, end: 0 };

const isNode = (v: unknown): v is Node =>
  typeof v === 'object' && v !== null && typeof (v as { type?: unknown }).type === 'string';

/** A child node, or the NIL sentinel when absent. */
const c = (n: Node, k: string): Node => {
  const v = n[k];
  return isNode(v) ? v : NIL;
};
/** A child array of nodes (holes and non-nodes dropped). */
const cs = (n: Node, k: string): Node[] => {
  const v = n[k];
  return Array.isArray(v) ? v.filter(isNode) : [];
};
const str = (n: Node, k: string): string | undefined => {
  const v = n[k];
  return typeof v === 'string' ? v : undefined;
};
/** An Identifier's name or a string Literal's value. */
const nameOf = (n: Node): string | undefined =>
  str(n, 'name') ?? (typeof n.value === 'string' ? n.value : undefined);

/** A segment that matches any single route parameter: an unresolvable template part. */
export const DYN = '\u0000';

export interface Route {
  /** Full path, e.g. `/account/config-storage/keys` or `/account/console/machines/:machine`. */
  path: string;
  /** web/src-relative files whose components this route itself renders. */
  files: string[];
  /** Index of the parent route node, or -1. */
  parent: number;
  /** `<Navigate to=...>` is the whole element. */
  redirect: boolean;
  /** A node with children (or a pathless one): recorded so its children inherit its element, never judged itself. */
  layout: boolean;
  /**
   * Element props bound to an iterated record (`<ResourceFamilyList page={page} />` inside the FAMILY_PAGES
   * spread): the element files' own links are read with `page.slug` resolved to that record's value.
   */
  bind: Map<string, Record<string, string>[]>;
  line: number;
}

interface ModuleInfo {
  rel: string;
  src: string;
  ast: Node;
  /** Relative-import local name -> { file, imported name }. */
  imports: Map<string, { file: string; name: string }>;
  /** Every relative import target, for the closure. */
  deps: string[];
}

/** Reads a web/src-relative file, or returns null when it does not exist. */
export type Reader = (rel: string) => string | null;

const EXTS = ['.tsx', '.ts', '/index.tsx', '/index.ts'];

/** Resolve an import specifier from `fromRel` to a web/src-relative file, or null when it leaves web/src. */
export function resolveSpecifier(
  fromRel: string,
  spec: string,
  exists: (rel: string) => boolean
): string | null {
  let base: string;
  if (spec.startsWith('@/')) base = spec.slice(2);
  else if (spec.startsWith('.'))
    base = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec));
  else return null;
  if (base.startsWith('..')) return null;
  if (/\.(tsx?|json)$/.test(base)) return exists(base) ? base : null;
  for (const ext of EXTS) if (exists(base + ext)) return base + ext;
  return null;
}

/** Depth-first visit of every node; `enter` returns false to skip a subtree. */
export function walk(
  node: Node,
  enter: (n: Node, parent: Node | null) => boolean | undefined,
  parent: Node | null = null
): void {
  if (node === NIL) return;
  if (enter(node, parent) === false) return;
  for (const key of Object.keys(node)) {
    if (key === 'type' || key === 'start' || key === 'end') continue;
    const v = node[key];
    if (Array.isArray(v)) {
      for (const x of v) if (isNode(x)) walk(x, enter, node);
    } else if (isNode(v)) walk(v, enter, node);
  }
}

function unwrap(n: Node): Node {
  let cur = n;
  while (
    [
      'TSAsExpression',
      'TSSatisfiesExpression',
      'ParenthesizedExpression',
      'TSNonNullExpression',
    ].includes(cur.type)
  )
    cur = c(cur, 'expression');
  return cur;
}

export class Project {
  private readonly cache = new Map<string, ModuleInfo | null>();
  constructor(private readonly read: Reader) {}

  exists = (rel: string): boolean => this.read(rel) !== null;

  module(rel: string): ModuleInfo | null {
    const hit = this.cache.get(rel);
    if (hit !== undefined) return hit;
    const src = rel.endsWith('.json') ? null : this.read(rel);
    if (src === null) {
      this.cache.set(rel, null);
      return null;
    }
    const res = parseSync(rel, src, { sourceType: 'module' });
    if (res.errors.length > 0) throw new Error(`${rel}: parse error: ${res.errors[0]?.message}`);
    const ast = res.program as unknown as Node;
    const imports = new Map<string, { file: string; name: string }>();
    const deps: string[] = [];
    for (const st of cs(ast, 'body')) {
      const isImport = st.type === 'ImportDeclaration';
      const isReExport =
        (st.type === 'ExportNamedDeclaration' || st.type === 'ExportAllDeclaration') &&
        c(st, 'source') !== NIL;
      if (!isImport && !isReExport) continue;
      if (st.importKind === 'type' || st.exportKind === 'type') continue;
      const spec = nameOf(c(st, 'source'));
      const file = spec ? resolveSpecifier(rel, spec, this.exists) : null;
      if (!file) continue;
      deps.push(file);
      if (!isImport) continue;
      for (const sp of cs(st, 'specifiers')) {
        if (sp.importKind === 'type') continue;
        const name =
          sp.type === 'ImportDefaultSpecifier'
            ? 'default'
            : sp.type === 'ImportNamespaceSpecifier'
              ? '*'
              : (nameOf(c(sp, 'imported')) ?? '');
        const local = nameOf(c(sp, 'local'));
        if (local) imports.set(local, { file, name });
      }
    }
    const info: ModuleInfo = { rel, src, ast, imports, deps };
    this.cache.set(rel, info);
    return info;
  }

  /** Top-level `const NAME = <init>` (exported or not) of a module, or null. */
  topConst(rel: string, name: string): Node | null {
    const m = this.module(rel);
    if (!m) return null;
    for (const top of cs(m.ast, 'body')) {
      const st = top.type === 'ExportNamedDeclaration' ? c(top, 'declaration') : top;
      if (st.type !== 'VariableDeclaration') continue;
      for (const d of cs(st, 'declarations'))
        if (str(c(d, 'id'), 'name') === name && c(d, 'init') !== NIL) return c(d, 'init');
    }
    return null;
  }

  private readonly constIndex = new Map<string, Map<string, Node[]>>();

  /** `const NAME = <init>` anywhere in a module; null when absent or bound more than once (ambiguous). */
  anyConst(rel: string, name: string): Node | null {
    let index = this.constIndex.get(rel);
    if (!index) {
      const built = new Map<string, Node[]>();
      const m = this.module(rel);
      if (m)
        walk(m.ast, (n) => {
          const id = str(c(n, 'id'), 'name');
          if (n.type === 'VariableDeclarator' && id && c(n, 'init') !== NIL)
            built.set(id, [...(built.get(id) ?? []), c(n, 'init')]);
          return undefined;
        });
      index = built;
      this.constIndex.set(rel, index);
    }
    const hits = index.get(name) ?? [];
    return hits.length === 1 ? (hits[0] ?? null) : null;
  }

  /** The module-level array of object literals NAME resolves to in `rel` (local or imported), as prop -> string maps. */
  objectList(rel: string, name: string, depth = 0): Record<string, string>[] | null {
    if (depth > 4) return null;
    const init = this.topConst(rel, name);
    if (init) {
      const arr = unwrap(init);
      if (arr.type !== 'ArrayExpression') return null;
      const out: Record<string, string>[] = [];
      for (const el of cs(arr, 'elements')) {
        if (el.type !== 'ObjectExpression') return null;
        const rec: Record<string, string> = {};
        for (const p of cs(el, 'properties')) {
          if (p.type !== 'Property' || p.computed) continue;
          const key = nameOf(c(p, 'key'));
          const val = c(p, 'value');
          if (key && val.type === 'Literal' && typeof val.value === 'string') rec[key] = val.value;
        }
        out.push(rec);
      }
      return out;
    }
    const imp = this.module(rel)?.imports.get(name);
    return imp ? this.objectList(imp.file, imp.name, depth + 1) : null;
  }
}

// ------------------------------------------------------------------ evaluation

/*
 * A scope is a `Map<string, Record<string, string>[]>`: a `.map((p) => ...)` callback parameter (or a bound element
 * prop) to the records it ranges over. Spelled out at each use, since the repo's lint refuses a type alias.
 */

const MAX_VARIANTS = 64;

/**
 * Every string a string-shaped expression can be: a literal, a template, a constant, `a + b`. An unresolvable
 * template part becomes DYN. Null when the expression is not string-shaped.
 */
export function evaluate(
  p: Project,
  rel: string,
  n: Node,
  scope: Map<string, Record<string, string>[]>,
  depth = 0
): string[] | null {
  if (depth > 6) return null;
  const e = unwrap(n);
  if (e.type === 'Literal') return typeof e.value === 'string' ? [e.value] : null;
  if (e.type === 'TemplateLiteral') {
    let acc = [''];
    const exprs = cs(e, 'expressions');
    cs(e, 'quasis').forEach((q, i) => {
      // A TemplateElement's `value` is a plain `{ raw, cooked }` record, not a node.
      const v = (q.value ?? {}) as { raw?: unknown; cooked?: unknown };
      const text = typeof v.cooked === 'string' ? v.cooked : typeof v.raw === 'string' ? v.raw : '';
      acc = acc.map((s) => s + text);
      const x = exprs[i];
      if (x) {
        const parts = evaluate(p, rel, x, scope, depth + 1) ?? [DYN];
        acc = acc.flatMap((s) => parts.map((y) => s + y)).slice(0, MAX_VARIANTS);
      }
    });
    return acc;
  }
  if (e.type === 'BinaryExpression' && e.operator === '+') {
    const l = evaluate(p, rel, c(e, 'left'), scope, depth + 1);
    const r = evaluate(p, rel, c(e, 'right'), scope, depth + 1);
    if (!l && !r) return null;
    return (l ?? [DYN]).flatMap((a) => (r ?? [DYN]).map((b) => a + b)).slice(0, MAX_VARIANTS);
  }
  if (e.type === 'Identifier') {
    const name = str(e, 'name') ?? '';
    const local = p.anyConst(rel, name);
    if (local) return evaluate(p, rel, local, scope, depth + 1);
    const imp = p.module(rel)?.imports.get(name);
    if (imp) {
      const init = p.topConst(imp.file, imp.name);
      if (init) return evaluate(p, imp.file, init, new Map(), depth + 1);
    }
    return null;
  }
  if (e.type === 'MemberExpression' && !e.computed) {
    const list = scope.get(str(c(e, 'object'), 'name') ?? '');
    const key = str(c(e, 'property'), 'name') ?? '';
    if (list) {
      const vals = list.map((r) => r[key]).filter((v): v is string => typeof v === 'string');
      return vals.length > 0 ? vals : null;
    }
  }
  return null;
}

/**
 * `LIST.map((p) => ...)` / `.flatMap` / `.forEach` binds `p` to LIST's object literals when LIST resolves to a
 * module-level array. Returns the parameter name and the list, or null.
 */
function iteration(
  p: Project,
  rel: string,
  call: Node
): { param: string; list: Record<string, string>[]; body: Node } | null {
  if (call.type !== 'CallExpression') return null;
  const callee = c(call, 'callee');
  if (callee.type !== 'MemberExpression') return null;
  const method = str(c(callee, 'property'), 'name');
  if (method !== 'map' && method !== 'flatMap' && method !== 'forEach') return null;
  const obj = c(callee, 'object');
  const fn = cs(call, 'arguments')[0];
  if (obj.type !== 'Identifier' || !fn) return null;
  if (fn.type !== 'ArrowFunctionExpression' && fn.type !== 'FunctionExpression') return null;
  const param = str(cs(fn, 'params')[0] ?? NIL, 'name');
  if (!param) return null;
  const list = p.objectList(rel, str(obj, 'name') ?? '');
  return list ? { param, list, body: c(fn, 'body') } : null;
}

// ------------------------------------------------------------------ links

export interface Link {
  /** Normalised path: no query or hash, no trailing slash, DYN for an unresolved segment. */
  path: string;
  line: number;
}

/** Cut query and hash, drop a DYN glued to the end of the last segment (`/authorize${search}`), trim a trailing slash. */
export function normaliseLink(raw: string): string | null {
  let s = raw;
  const cut = s.search(/[?#]/);
  if (cut >= 0) s = s.slice(0, cut);
  if (s !== '/account' && !s.startsWith('/account/')) return null;
  const segs = s.split('/');
  const out = segs
    .map((seg, i) => {
      if (seg === DYN || !seg.includes(DYN)) return seg;
      if (i === segs.length - 1 && seg.endsWith(DYN) && !seg.startsWith(DYN))
        return seg.replaceAll(DYN, '');
      return DYN;
    })
    .join('/');
  return out.length > 1 ? out.replace(/\/+$/, '') : out;
}

export interface LinkScan {
  links: Link[];
  /** Path-shaped templates (`${x}/...`) whose leading part does not resolve, so their target is unknown. */
  unresolved: number;
}

/** Every `/account` path a module's source can render. Import and export sources are skipped. */
export function moduleLinks(
  p: Project,
  rel: string,
  initial: Map<string, Record<string, string>[]> = new Map()
): LinkScan {
  const out: LinkScan = { links: [], unresolved: 0 };
  const m = p.module(rel);
  if (!m) return out;
  const lineOf = (pos: number) => m.src.slice(0, pos).split('\n').length;
  const visit = (root: Node, scope: Map<string, Record<string, string>[]>): void => {
    walk(root, (n, parent) => {
      if (
        n.type === 'ImportDeclaration' ||
        n.type === 'ExportAllDeclaration' ||
        n.type === 'ImportExpression'
      )
        return false;
      if (n.type === 'ExportNamedDeclaration' && c(n, 'source') !== NIL) return false;
      if (n !== root) {
        const it = iteration(p, rel, n);
        if (it) {
          const inner = new Map(scope);
          inner.set(it.param, it.list);
          visit(c(n, 'callee'), scope);
          visit(it.body, inner);
          for (const a of cs(n, 'arguments').slice(1)) visit(a, scope);
          return false;
        }
      }
      if (n.type !== 'Literal' && n.type !== 'TemplateLiteral') return undefined;
      if (parent?.type === 'TaggedTemplateExpression') return false;
      const vals = evaluate(p, rel, n, scope);
      if (!vals) return false;
      for (const v of vals) {
        const norm = normaliseLink(v);
        if (norm) out.links.push({ path: norm, line: lineOf(n.start) });
        else if (v.startsWith(`${DYN}/`) && n.type === 'TemplateLiteral') out.unresolved++;
      }
      return false;
    });
  };
  visit(m.ast, initial);
  return out;
}

// ------------------------------------------------------------------ routes

const prop = (obj: Node, name: string): Node | undefined => {
  const hit = cs(obj, 'properties').find(
    (x) => x.type === 'Property' && !x.computed && nameOf(c(x, 'key')) === name
  );
  return hit ? c(hit, 'value') : undefined;
};

/**
 * Capitalised JSX component names used in an element expression, whether the element is `<Navigate/>` itself, and
 * the props passed a bare identifier (`page={page}`), so a caller can bind them.
 */
function elementInfo(el: Node): {
  names: string[];
  redirect: boolean;
  idProps: Map<string, string>;
} {
  const names: string[] = [];
  const idProps = new Map<string, string>();
  const top = unwrap(el);
  const redirect =
    top.type === 'JSXElement' && str(c(c(top, 'openingElement'), 'name'), 'name') === 'Navigate';
  walk(top, (n) => {
    if (n.type === 'JSXOpeningElement') {
      const nm = c(n, 'name');
      const id = str(nm, 'name');
      if (nm.type === 'JSXIdentifier' && id && /^[A-Z]/.test(id)) names.push(id);
      for (const a of cs(n, 'attributes')) {
        const val = c(c(a, 'value'), 'expression');
        const attr = str(c(a, 'name'), 'name');
        if (a.type === 'JSXAttribute' && attr && val.type === 'Identifier')
          idProps.set(attr, str(val, 'name') ?? '');
      }
    }
    return undefined;
  });
  return { names, redirect, idProps };
}

export interface RouteScan {
  routes: Route[];
  /** Every file that is some route's element: the closure walk stops there. */
  routeFiles: Set<string>;
}

/** Parse the `createBrowserRouter([...])` table in `routerRel`. Throws on a shape it cannot read, never skips it. */
export function parseRoutes(p: Project, routerRel: string): RouteScan {
  const m = p.module(routerRel);
  if (!m) throw new Error(`${routerRel} is not readable`);
  const lineOf = (pos: number) => m.src.slice(0, pos).split('\n').length;
  let table: Node = NIL;
  walk(m.ast, (n) => {
    if (table !== NIL) return false;
    if (n.type === 'CallExpression' && str(c(n, 'callee'), 'name') === 'createBrowserRouter') {
      table = unwrap(cs(n, 'arguments')[0] ?? NIL);
      return false;
    }
    return undefined;
  });
  if (table.type !== 'ArrayExpression')
    throw new Error(`${routerRel}: no createBrowserRouter([...]) array literal found`);

  // A component name -> the files it stands for: an import into web/src, or a local function whose JSX is followed.
  const filesOf = (name: string, seen = new Set<string>()): string[] => {
    if (seen.has(name)) return [];
    seen.add(name);
    const imp = m.imports.get(name);
    if (imp) return [imp.file];
    for (const top of cs(m.ast, 'body')) {
      const fn = top.type === 'ExportNamedDeclaration' ? c(top, 'declaration') : top;
      if (fn.type === 'FunctionDeclaration' && str(c(fn, 'id'), 'name') === name)
        return elementInfo(c(fn, 'body')).names.flatMap((x) => filesOf(x, seen));
    }
    return [];
  };

  const routes: Route[] = [];
  const routeFiles = new Set<string>();
  const addObject = (
    obj: Node,
    base: string,
    parent: number,
    scope: Map<string, Record<string, string>[]>
  ): void => {
    const pathNode = prop(obj, 'path');
    let own = '';
    if (pathNode) {
      const v = evaluate(p, routerRel, pathNode, scope);
      if (v?.length !== 1 || v[0]?.includes(DYN))
        throw new Error(
          `${routerRel}:${lineOf(obj.start)}: a route path that does not resolve to one string`
        );
      own = v[0] ?? '';
    }
    const full = own.startsWith('/') ? own : own === '' ? base : `${base}/${own}`;
    const el = prop(obj, 'element');
    const info = el
      ? elementInfo(el)
      : { names: [], redirect: false, idProps: new Map<string, string>() };
    const files = [...new Set(info.names.flatMap((nm) => filesOf(nm)))];
    for (const f of files) routeFiles.add(f);
    const bind: Map<string, Record<string, string>[]> = new Map();
    for (const [attr, id] of info.idProps) {
      const recs = scope.get(id);
      if (recs) bind.set(attr, recs);
    }
    // A node with children renders only an outlet at its own path (its index child is the page there), so it is
    // recorded as a layout: its element still renders on every child, and it is never judged as a page itself.
    const kids = prop(obj, 'children');
    const isRoute = (pathNode !== undefined || prop(obj, 'index') !== undefined) && !kids;
    let idx = parent;
    if (isRoute || files.length > 0) {
      routes.push({
        path: full,
        files,
        parent,
        redirect: info.redirect,
        layout: !isRoute,
        bind,
        line: lineOf(obj.start),
      });
      idx = routes.length - 1;
    }
    if (kids) addArray(unwrap(kids), full, idx, scope);
  };
  const addArray = (
    arr: Node,
    base: string,
    parent: number,
    scope: Map<string, Record<string, string>[]>
  ): void => {
    if (arr.type !== 'ArrayExpression')
      throw new Error(
        `${routerRel}:${lineOf(arr.start)}: route children that are not an array literal`
      );
    for (const el of cs(arr, 'elements')) {
      if (el.type === 'SpreadElement') {
        const it = iteration(p, routerRel, unwrap(c(el, 'argument')));
        if (!it)
          throw new Error(
            `${routerRel}:${lineOf(el.start)}: a spread in the route table this gate cannot expand`
          );
        const body = unwrap(it.body);
        const items = body.type === 'ArrayExpression' ? cs(body, 'elements') : [body];
        // Each element of the iterated list is its own pass, so `${page.slug}` binds one value at a time.
        for (const rec of it.list) {
          const one = new Map(scope);
          one.set(it.param, [rec]);
          for (const item of items) {
            const o = unwrap(item);
            if (o.type !== 'ObjectExpression')
              throw new Error(
                `${routerRel}:${lineOf(item.start)}: a spread route that is not an object literal`
              );
            addObject(o, base, parent, one);
          }
        }
        continue;
      }
      const obj = unwrap(el);
      if (obj.type !== 'ObjectExpression')
        throw new Error(
          `${routerRel}:${lineOf(el.start)}: a route entry that is not an object literal`
        );
      addObject(obj, base, parent, scope);
    }
  };
  addArray(table, '', -1, new Map());
  return { routes, routeFiles };
}

// ------------------------------------------------------------------ matching

/** Does a normalised link reach a route pattern (`:param`, `:param?`, a trailing `*`)? */
export function matches(link: string, pattern: string): boolean {
  const ls = link.split('/').filter(Boolean);
  const ps = pattern.split('/').filter(Boolean);
  // The catch-all renders for an unmatched URL; no link "reaches" it.
  if (ps.length === 1 && ps[0] === '*') return false;
  const go = (i: number, j: number): boolean => {
    if (j === ps.length) return i === ls.length;
    const seg = ps[j] ?? '';
    if (seg === '*') return true;
    if (seg.startsWith(':') && seg.endsWith('?'))
      return go(i, j + 1) || (i < ls.length && go(i + 1, j + 1));
    if (i >= ls.length) return false;
    if (seg.startsWith(':')) return go(i + 1, j + 1);
    return ls[i] === seg && go(i + 1, j + 1);
  };
  return go(0, 0);
}

// ------------------------------------------------------------------ closure and reachability

/** Code-unit order, never localeCompare: the walk order must not depend on the host locale. */
const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const TEST_FILE = /(^|\/)__tests__\/|\.test\.tsx?$|(^|\/)test\//;

/**
 * Modules whose `/account` literals are lookup KEYS, never rendered links, so the closure does not enter them.
 * lib/page-docs.ts maps every route to its docs page for the header pill; the Layout imports it, so counting its
 * keys as links marked every route reached and emptied the gate (the rotate-key plant stopped firing, and seven
 * entry exemptions read as STALE, on 2026-11-30). utils/safePortalPath.ts only tests paths: its CONSENT_PAGE_PATHS
 * list is what an emailed `next` may never name, the opposite of a link.
 */
export const LOOKUP_TABLE_FILES: ReadonlySet<string> = new Set([
  'lib/page-docs.ts',
  'utils/safePortalPath.ts',
]);

/** Files a starting file renders: its relative imports, transitively, stopping at another route's element file. */
export function closure(p: Project, start: string, routeFiles: Set<string>): string[] {
  const seen = new Set<string>([start]);
  const stack = [start];
  while (stack.length > 0) {
    const cur = stack.pop() ?? '';
    for (const dep of p.module(cur)?.deps ?? []) {
      if (
        seen.has(dep) ||
        routeFiles.has(dep) ||
        TEST_FILE.test(dep) ||
        LOOKUP_TABLE_FILES.has(dep)
      )
        continue;
      seen.add(dep);
      stack.push(dep);
    }
  }
  return [...seen].sort(byCodeUnit);
}

export interface Reachability {
  reached: Set<number>;
  /** Route index -> the first link that reached it, `file:line`, or `(seed)`. */
  via: Map<number, string>;
  /**
   * Route index -> the first link to it rendered by a DIFFERENT reached route, seeds included. An exempted entry
   * route with an inbound link no longer needs its exemption.
   */
  inbound: Map<number, string>;
  linksSeen: number;
  unresolved: number;
  filesScanned: number;
}

/** Breadth-first over the route graph from the seed route indexes. */
export function reach(p: Project, scan: RouteScan, seeds: number[]): Reachability {
  const { routes, routeFiles } = scan;
  const linkCache = new Map<string, LinkScan>();
  const linksOf = (
    f: string,
    bind: Map<string, Record<string, string>[]> = new Map()
  ): LinkScan => {
    const key = bind.size === 0 ? f : `${f}\u0000${JSON.stringify([...bind])}`;
    let got = linkCache.get(key);
    if (!got) {
      got = moduleLinks(p, f, bind);
      linkCache.set(key, got);
    }
    return got;
  };
  const closureCache = new Map<string, string[]>();
  const rendered = (i: number): string[] => {
    const files = new Set<string>();
    for (let k = i; k >= 0; k = routes[k]?.parent ?? -1) {
      for (const f of routes[k]?.files ?? []) {
        let cl = closureCache.get(f);
        if (!cl) {
          cl = closure(p, f, routeFiles);
          closureCache.set(f, cl);
        }
        for (const x of cl) files.add(x);
      }
    }
    return [...files].sort(byCodeUnit);
  };
  const reached = new Set<number>();
  const via = new Map<number, string>();
  const inbound = new Map<number, string>();
  const queue: number[] = [];
  for (const s of seeds) {
    if (reached.has(s)) continue;
    reached.add(s);
    via.set(s, '(seed)');
    queue.push(s);
  }
  const pages = routes.map((r, i) => ({ r, i })).filter(({ r }) => !r.layout);
  // A file's links match the same routes whichever page renders it, so each (file, binding) is matched once.
  const targetCache = new Map<string, { i: number; at: string }[]>();
  const targetsOf = (
    f: string,
    bind: Map<string, Record<string, string>[]>
  ): { i: number; at: string }[] => {
    const key = bind.size === 0 ? f : `${f}\u0000${JSON.stringify([...bind])}`;
    let got = targetCache.get(key);
    if (!got) {
      got = [];
      for (const l of linksOf(f, bind).links)
        for (const { r, i } of pages)
          if (matches(l.path, r.path)) got.push({ i, at: `${f}:${l.line}` });
      targetCache.set(key, got);
    }
    return got;
  };
  while (queue.length > 0) {
    const cur = queue.shift() ?? -1;
    const own = routes[cur];
    for (const f of rendered(cur)) {
      const bind = own?.files.includes(f) ? own.bind : new Map();
      for (const { i, at } of targetsOf(f, bind)) {
        if (i !== cur && !inbound.has(i)) inbound.set(i, at);
        if (reached.has(i)) continue;
        reached.add(i);
        via.set(i, at);
        queue.push(i);
      }
    }
  }
  let linksSeen = 0;
  let unresolved = 0;
  for (const s of linkCache.values()) {
    linksSeen += s.links.length;
    unresolved += s.unresolved;
  }
  const files = new Set([...linkCache.keys()].map((k) => k.split('\u0000')[0]));
  return { reached, via, inbound, linksSeen, unresolved, filesScanned: files.size };
}
