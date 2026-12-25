#!/usr/bin/env tsx
/**
 * No account portal page renders a list it fetched as raw rows: every fetched list goes through `DataTable`
 * (private/account/web/src/components/data-table/DataTable.tsx), which pages it with a server cursor, sorts it
 * newest first and caps a page at its page size, so a list that grows to thousands of rows stays one page.
 *
 * WHY THIS EXISTS (PLAN-ui-defect-classes D4, box T3). Operator, 2026-11-30: the API tokens page rendered 1,946
 * rows oldest first, with no filter, sort or paging. T1 built DataTable and T2 moved every list page onto it.
 * This gate keeps DataTable the only path: a `<table>` or a `.map` over fetched data written into a page later
 * brings the unbounded page back with every other gate green.
 *
 * WHAT IT CHECKS. Every non-test `.ts`/`.tsx` under web/src/pages and web/src/components (except the list
 * primitives, components/data-table and components/ui) is parsed with oxc. A finding is:
 *   - TABLE: a raw table root (`<table>`, the ui `<Table>`, an element with role="table" or role="grid"), or a
 *     row element (`tr`, `tbody`, `thead`, `tfoot`, `TableRow`, `TableBody`, `TableHeader`) with no table root
 *     above it in the same file. One finding per root, whatever it holds.
 *   - MAP: a `.map` or `.flatMap` whose callback returns JSX, over a FETCHED receiver, outside any raw table
 *     (the table finding already covers it) and outside a `<DataTable>` element.
 * FETCHED is a module-wide, name-based taint. A fetch is a call whose root identifier is a runtime import from
 * a NETWORK module: api/client.ts, plus every module under api/, hooks/ or lib/ that runtime-imports a network
 * module (transitively), so `portalApi.list()`, `useApi(...)` and `useRunHistory()` all count. The taint flows
 * through declarations and assignments (`const rows = data?.items ?? []`), `useState` setters called with a
 * tainted value, the parameters of a `.then` callback on a tainted value, and props a page passes to a component
 * it defines in the same file. A call any of whose arguments holds a fetch is itself a fetch (`useApi(() =>
 * portalApi.x())`). Name reuse over-taints on purpose: a false finding costs an exemption, a missed one costs
 * an unbounded page.
 * BOUNDED BY CONSTRUCTION, never findings: a receiver that is an array literal with no spread
 * (`[['Plan', data.plan], ...].map`), and a receiver chain holding `.slice(a, N)` with N a number literal or an
 * UPPER_CASE constant.
 * A file oxc cannot parse is a failure, never a skip: an unparsed file is an unscanned file. Zero page files,
 * or zero fetch calls across every page, is a failure too: the gate would not be seeing the portal.
 *
 * THE KEY. `site` names the finding by TEXT, never the line, so an entry survives code moving above it:
 *   TABLE  `<Owner> <table> rows:<receivers>`  where receivers are the fetched `.map` receivers inside the table,
 *          comma-joined, or `fixed` when it maps nothing fetched. A fixed table later fed fetched rows re-keys, so
 *          its bounded exemption stops covering it: that rewrite is when a human should look again.
 *   ROW    `<Owner> <tr> rows:<receivers>` for a row element outside any table root.
 *   MAP    `<Owner> <receiver>.map` (or `.flatMap`), receiver as written, whitespace collapsed.
 * `<Owner>` is the nearest enclosing named function, `(default)` for an anonymous default export, `(module)` at
 * the top level.
 *
 * THE EXEMPTION FILE is .ci/config/account-bounded-lists.json, `{ "entries": [ { file, site, kind, reason } ] }`.
 * `file` is web/src-relative. `kind` is `bounded` (a fixed or capped list: a key and value detail table, a
 * constant set of plans; the reason names the bound), `control` (a planted defect the UI crawler must report),
 * or `debt` (a fetched list that belongs on DataTable; the reason names the change). Every reason starts
 * `BLOCKER:` and passes the shared quality validator. Every exempt site is printed on every run, so the debt
 * stays visible. One entry covers one site; an entry that matches no site is STALE and fails. SHRINK-ONLY:
 * CEILING below equals the entry count; more fails (render it with DataTable), fewer fails until CEILING is
 * lowered, so freed slots cannot be refilled.
 *
 * WHAT IT CANNOT SEE, said out loud: lists rendered under web/src/components/data-table and components/ui;
 * data reaching a page component
 * through props from another file; a fetching hook whose module reaches the network through components/ only;
 * a list built with a `for` loop or `Array.from` instead of `.map`; and a `.map` over fetched data whose
 * callback returns a non-JSX value that is rendered later.
 *
 * Usage:
 *   npx tsx scripts/gates/check-account-bounded-lists.ts [--selftest]
 *   ACCOUNT_BOUNDED_LISTS_EXEMPTIONS=<file>  read another exemption file (the control seam)
 *   SUBMODULE_PRESENCE_ROOT=<dir>            read private/account from a mirror (the shared seam)
 *
 * ---- gate ----
 * step: Account pages render fetched lists through DataTable
 * needs: node, submodules
 * lane: quality-account
 * selftest: true
 * why: a raw table or a .map over a fetched array renders every row the server returns; the operator met 1,946
 *      API token rows on one page on 2026-11-30 (PLAN-ui-defect-classes D4)
 * ---- end gate ----
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { GREEN, NC, RED, YELLOW } from '../lib/console.js';
import { type ControlCase, dispatchSelftest, requireControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { requireSubmodule, submodulePath } from '../lib/submodule-presence.js';
import {
  blockerReason,
  ceilingProblems,
  exitWithProblems,
  kindProblem,
  listedFileControls,
  loadListFile,
  readEntries,
} from './lib/listed-exemptions.js';
import { lineAt, parseModule as parse, sourceFiles } from './lib/oxc-module.js';
import { type Node, resolveSpecifier, walk } from './lib/page-reachability.js';

/**
 * The web/src directories whose files are judged: the pages, and (PLAN-settings-ui-components SU3, extending
 * PLAN-ui-defect-classes D4) the components the settings dialog renders, where SignInSessions rendered every
 * session unpaged.
 */
export const SCOPES = ['pages', 'components'] as const;
/**
 * Directories under a scope that are the list primitives themselves (DataTable, the ui `Table`): they are the
 * path every list goes through, not a list a page forgot to page.
 */
export const PRIMITIVE_DIRS = ['components/data-table/', 'components/ui/'] as const;
/** True when `rel` (web/src-relative) is a list primitive, which this gate does not judge. */
export const isPrimitive = (rel: string): boolean => PRIMITIVE_DIRS.some((d) => rel.startsWith(d));
/** The web/src directories whose modules can be NETWORK modules (a call into one is a fetch). */
export const NETWORK_DIRS = ['api', 'hooks', 'lib'] as const;
/** The network root: every other network module reaches the wire through it. */
export const NETWORK_ROOT = 'api/client.ts';
/** Shrink-only: the number of entries in the exemption file. Lower it as entries go; never raise it to absorb a list. */
export const CEILING = 134;
const KINDS = ['bounded', 'control', 'debt'] as const;
type Kind = (typeof KINDS)[number];

const TABLE_ROOTS = new Set(['table', 'Table']);
const ROW_ELEMENTS = new Set([
  'tr',
  'tbody',
  'thead',
  'tfoot',
  'TableRow',
  'TableBody',
  'TableHeader',
]);
const TABLE_ROLES = new Set(['table', 'grid']);
const MAPPERS = new Set(['map', 'flatMap']);
const FUNCTIONS = new Set(['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration']);
const WRAPPERS = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'ParenthesizedExpression',
  'TSNonNullExpression',
  'ChainExpression',
]);

export type SiteKind = 'table' | 'row' | 'map';

export interface Site {
  /** web/src-relative path. */
  file: string;
  line: number;
  kind: SiteKind;
  /** The key, see THE KEY above. */
  site: string;
}

export interface Exemption {
  file: string;
  site: string;
  kind: Kind;
  reason: string;
}

/** Test code renders fixtures on purpose and is not portal code. */
export function isTestFile(rel: string): boolean {
  return /(^|\/)__tests__\//.test(rel) || /\.(test|spec)\.tsx?$/.test(rel);
}

const isNode = (v: unknown): v is Node =>
  typeof v === 'object' && v !== null && typeof (v as { type?: unknown }).type === 'string';
const child = (n: Node, k: string): Node | null => (isNode(n[k]) ? (n[k] as Node) : null);
const children = (n: Node, k: string): Node[] =>
  Array.isArray(n[k]) ? (n[k] as unknown[]).filter(isNode) : [];
const nameOf = (n: Node | null): string | null =>
  n && n.type === 'Identifier' && typeof n.name === 'string' ? n.name : null;
const collapse = (s: string): string => s.replace(/\s+/g, ' ').trim();

function unwrap(n: Node): Node {
  let cur = n;
  for (;;) {
    const inner = WRAPPERS.has(cur.type) ? child(cur, 'expression') : null;
    if (!inner) return cur;
    cur = inner;
  }
}

/** Runtime (non-type) imports of a module: local name to the specifier it came from. */
export function runtimeImports(ast: Node): Map<string, string> {
  const out = new Map<string, string>();
  for (const st of children(ast, 'body')) {
    if (st.type !== 'ImportDeclaration' || st.importKind === 'type') continue;
    const src = child(st, 'source');
    if (!src || typeof src.value !== 'string') continue;
    for (const sp of children(st, 'specifiers')) {
      if (sp.importKind === 'type') continue;
      const local = nameOf(child(sp, 'local'));
      if (local) out.set(local, src.value);
    }
  }
  return out;
}

/** Every import specifier of a module that brings at least one runtime binding (side-effect imports included). */
function runtimeSpecifiers(ast: Node): string[] {
  const out: string[] = [];
  for (const st of children(ast, 'body')) {
    if (st.type !== 'ImportDeclaration' || st.importKind === 'type') continue;
    const src = child(st, 'source');
    if (!src || typeof src.value !== 'string') continue;
    const sps = children(st, 'specifiers');
    if (sps.length === 0 || sps.some((sp) => sp.importKind !== 'type')) out.push(src.value);
  }
  return out;
}

/**
 * The network modules among `modules` (web/src-relative path to source): the root, plus every module that
 * runtime-imports a network module, to a fixpoint. Pure; `exists` answers whether a web/src path is a file.
 */
export function networkModules(
  modules: ReadonlyMap<string, string>,
  root: string,
  exists: (rel: string) => boolean
): Set<string> {
  const edges = new Map<string, string[]>();
  for (const [rel, src] of modules) {
    const deps = runtimeSpecifiers(parse(rel, src))
      .map((spec) => resolveSpecifier(rel, spec, exists))
      .filter((r): r is string => r !== null);
    edges.set(rel, deps);
  }
  const net = new Set<string>([root]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [rel, deps] of edges)
      if (!net.has(rel) && deps.some((d) => net.has(d))) {
        net.add(rel);
        grew = true;
      }
  }
  return net;
}

/** The leftmost identifier of a callee chain: `portalApi` for `portalApi.tokens.list`, `useApi` for `useApi`. */
function rootIdentifier(n: Node): string | null {
  let cur = unwrap(n);
  for (;;) {
    if (cur.type === 'Identifier') return nameOf(cur);
    if (cur.type === 'MemberExpression') {
      const obj = child(cur, 'object');
      if (!obj) return null;
      cur = unwrap(obj);
      continue;
    }
    if (cur.type === 'CallExpression') {
      const callee = child(cur, 'callee');
      if (!callee) return null;
      cur = unwrap(callee);
      continue;
    }
    return null;
  }
}

/** Identifier positions that are a name, not a reference: `x.name`, `{ name: v }` keys, type positions. */
function isNamePosition(n: Node, parent: Node | null): boolean {
  if (!parent) return false;
  const t = parent.type;
  if (t === 'MemberExpression' && child(parent, 'property') === n && !parent.computed) return true;
  if ((t === 'Property' || t === 'PropertyDefinition') && child(parent, 'key') === n)
    return parent.shorthand !== true && parent.computed !== true;
  return t.startsWith('TS') || t.startsWith('JSX');
}

/** Every name a binding pattern binds. */
function boundNames(p: Node | null): string[] {
  if (!p) return [];
  const out: string[] = [];
  walk(p, (n, parent) => {
    if (n.type === 'AssignmentPattern') {
      out.push(...boundNames(child(n, 'left')));
      return false;
    }
    if (
      n.type === 'Identifier' &&
      !(parent?.type === 'Property' && child(parent, 'key') === n && parent.shorthand !== true)
    ) {
      if (typeof n.name === 'string') out.push(n.name);
    }
    if (n.type.startsWith('TS')) return false;
    return undefined;
  });
  return out;
}

/** The JSX element's name as written: `table`, `Table`, `Foo.Bar`. */
function jsxName(el: Node): string | null {
  const open = child(el, 'openingElement');
  const name = open ? child(open, 'name') : null;
  if (!name) return null;
  if (name.type === 'JSXIdentifier' && typeof name.name === 'string') return name.name;
  if (name.type === 'JSXMemberExpression') {
    const obj = child(name, 'object');
    const prop = child(name, 'property');
    const o = obj ? (obj.type === 'JSXMemberExpression' ? null : obj.name) : null;
    return typeof o === 'string' && typeof prop?.name === 'string' ? `${o}.${prop.name}` : null;
  }
  return null;
}

/** The literal value of a JSX attribute `attr="v"` on an element, or null. */
function jsxAttr(el: Node, attr: string): string | null {
  const open = child(el, 'openingElement');
  for (const a of open ? children(open, 'attributes') : []) {
    if (a.type !== 'JSXAttribute') continue;
    const n = child(a, 'name');
    if (n?.name !== attr) continue;
    const v = child(a, 'value');
    if (v && typeof v.value === 'string') return v.value;
  }
  return null;
}

/** Whether a function node's body returns JSX (an expression body, or a `return` in its own body). */
function returnsJsx(fn: Node): boolean {
  const body = child(fn, 'body');
  if (!body) return false;
  const hasJsx = (n: Node): boolean => {
    let found = false;
    walk(n, (m) => {
      if (found) return false;
      if (m.type === 'JSXElement' || m.type === 'JSXFragment') {
        found = true;
        return false;
      }
      if (FUNCTIONS.has(m.type)) return false;
      return undefined;
    });
    return found;
  };
  if (body.type !== 'BlockStatement') return hasJsx(body);
  let found = false;
  walk(body, (m) => {
    if (found) return false;
    if (FUNCTIONS.has(m.type)) return false;
    if (m.type === 'ReturnStatement') {
      const arg = child(m, 'argument');
      if (arg && hasJsx(arg)) found = true;
      return false;
    }
    return undefined;
  });
  return found;
}

/** Whether a receiver is bounded by construction: an array literal with no spread, or a `.slice(a, N)` in its chain. */
export function boundedReceiver(recv: Node): boolean {
  const r = unwrap(recv);
  if (r.type === 'ArrayExpression')
    return !children(r, 'elements').some((e) => e.type === 'SpreadElement');
  let cur: Node | null = r;
  while (cur) {
    cur = unwrap(cur);
    if (cur.type === 'CallExpression') {
      const callee = child(cur, 'callee');
      const c = callee ? unwrap(callee) : null;
      if (c?.type === 'MemberExpression' && nameOf(child(c, 'property')) === 'slice') {
        const end = children(cur, 'arguments')[1];
        const e = end ? unwrap(end) : null;
        if (e && e.type === 'Literal' && typeof e.value === 'number') return true;
        const en = nameOf(e);
        if (en && /^[A-Z][A-Z0-9_]*$/.test(en)) return true;
      }
      cur = c?.type === 'MemberExpression' ? child(c, 'object') : null;
      continue;
    }
    if (cur.type === 'MemberExpression') {
      cur = child(cur, 'object');
      continue;
    }
    return false;
  }
  return false;
}

/**
 * The fetched names of one module: the taint fixpoint described in the header. `isNetwork(spec)` answers
 * whether an import specifier names a network module. Returns the tainted names and the number of fetch calls.
 */
export function taint(
  ast: Node,
  isNetwork: (spec: string) => boolean
): { tainted: Set<string>; fetches: number; holds: (n: Node) => boolean } {
  const imports = runtimeImports(ast);
  const netNames = new Set([...imports].filter(([, spec]) => isNetwork(spec)).map(([n]) => n));
  const tainted = new Set<string>();
  const fetchCalls = new Set<Node>();

  // A fetch: a call rooted in a network import, or a call any argument of which holds a fetch.
  const isFetch = (call: Node): boolean => {
    if (fetchCalls.has(call)) return true;
    const callee = child(call, 'callee');
    const root = callee ? rootIdentifier(callee) : null;
    let yes = root !== null && netNames.has(root);
    if (!yes)
      for (const a of children(call, 'arguments')) {
        walk(a, (m) => {
          if (yes) return false;
          if (m.type === 'CallExpression' && isFetch(m)) yes = true;
          return undefined;
        });
        if (yes) break;
      }
    if (yes) fetchCalls.add(call);
    return yes;
  };
  const holds = (expr: Node): boolean => {
    let yes = false;
    walk(expr, (m, parent) => {
      if (yes) return false;
      if (m.type === 'CallExpression' && isFetch(m)) yes = true;
      else if (
        m.type === 'Identifier' &&
        typeof m.name === 'string' &&
        tainted.has(m.name) &&
        !isNamePosition(m, parent)
      )
        yes = true;
      return undefined;
    });
    return yes;
  };

  // useState pairs: setter name to state name.
  const setters = new Map<string, string>();
  walk(ast, (n) => {
    if (n.type !== 'VariableDeclarator') return undefined;
    const id = child(n, 'id');
    const init = child(n, 'init');
    const callee =
      init && unwrap(init).type === 'CallExpression' ? child(unwrap(init), 'callee') : null;
    const cname = callee
      ? (nameOf(unwrap(callee)) ?? nameOf(child(unwrap(callee), 'property')))
      : null;
    if (id?.type === 'ArrayPattern' && cname === 'useState') {
      const [s, set] = children(id, 'elements');
      const sn = nameOf(s ?? null);
      const setn = nameOf(set ?? null);
      if (sn && setn) setters.set(setn, sn);
    }
    return undefined;
  });

  const mark = (names: string[]): void => {
    for (const nm of names) tainted.add(nm);
  };
  let before = -1;
  while (tainted.size !== before) {
    before = tainted.size;
    // Local components receiving a tainted prop: component name to the prop names.
    const props = new Map<string, Set<string>>();
    walk(ast, (n) => {
      if (n.type === 'VariableDeclarator') {
        const init = child(n, 'init');
        if (init && holds(init)) mark(boundNames(child(n, 'id')));
      } else if (n.type === 'AssignmentExpression') {
        const right = child(n, 'right');
        const left = child(n, 'left');
        if (right && left && holds(right)) mark(boundNames(left));
      } else if (n.type === 'CallExpression') {
        const callee = child(n, 'callee');
        const c = callee ? unwrap(callee) : null;
        const cn = nameOf(c);
        const state = cn ? setters.get(cn) : undefined;
        const arg = children(n, 'arguments')[0];
        if (state && arg && holds(arg)) tainted.add(state);
        if (c?.type === 'MemberExpression' && nameOf(child(c, 'property')) === 'then') {
          const obj = child(c, 'object');
          if (obj && holds(obj))
            for (const a of children(n, 'arguments'))
              if (FUNCTIONS.has(a.type)) for (const p of children(a, 'params')) mark(boundNames(p));
        }
      } else if (n.type === 'JSXElement') {
        const name = jsxName(n);
        const open = child(n, 'openingElement');
        if (name && /^[A-Z]/.test(name) && open)
          for (const a of children(open, 'attributes')) {
            const an = child(a, 'name');
            const v = child(a, 'value');
            const ex = v?.type === 'JSXExpressionContainer' ? child(v, 'expression') : null;
            if (a.type === 'JSXAttribute' && typeof an?.name === 'string' && ex && holds(ex)) {
              const set = props.get(name) ?? new Set<string>();
              set.add(an.name);
              props.set(name, set);
            }
          }
      }
      return undefined;
    });
    // Taint the matching parameter bindings of the components defined in this module.
    walk(ast, (n, parent) => {
      let fname: string | null = null;
      if (n.type === 'FunctionDeclaration') fname = nameOf(child(n, 'id'));
      else if (FUNCTIONS.has(n.type) && parent?.type === 'VariableDeclarator')
        fname = nameOf(child(parent, 'id'));
      const want = fname ? props.get(fname) : undefined;
      if (!want) return undefined;
      const p0 = children(n, 'params')[0];
      if (!p0) return undefined;
      if (p0.type === 'Identifier' && typeof p0.name === 'string') tainted.add(p0.name);
      else if (p0.type === 'ObjectPattern')
        for (const prop of children(p0, 'properties')) {
          const key = child(prop, 'key');
          const kn = nameOf(key) ?? (typeof key?.value === 'string' ? key.value : null);
          if (kn && want.has(kn)) mark(boundNames(child(prop, 'value')));
        }
      return undefined;
    });
  }
  walk(ast, (n) => {
    if (n.type === 'CallExpression') isFetch(n);
    return undefined;
  });
  return { tainted, fetches: fetchCalls.size, holds };
}

/** Component wrappers whose function argument is the component itself. */
const COMPONENT_WRAPPERS = new Set(['memo', 'forwardRef']);

/**
 * The owner name in force inside `n`: the nearest enclosing named function (a declaration, or a variable
 * initialised with a function or a memo/forwardRef call), `(default)` for an anonymous default export.
 */
function ownerAt(n: Node, owner: string): string {
  if (n.type === 'FunctionDeclaration') return nameOf(child(n, 'id')) ?? owner;
  if (n.type === 'ExportDefaultDeclaration') {
    const d = child(n, 'declaration');
    return d && FUNCTIONS.has(d.type) && !nameOf(child(d, 'id')) ? '(default)' : owner;
  }
  if (n.type === 'VariableDeclarator') {
    const id = nameOf(child(n, 'id'));
    const init = child(n, 'init');
    if (!id || !init) return owner;
    const u = unwrap(init);
    if (FUNCTIONS.has(u.type)) return id;
    if (u.type === 'CallExpression') {
      const callee = child(u, 'callee');
      const c = callee ? unwrap(callee) : null;
      const cn =
        nameOf(c) ?? (c?.type === 'MemberExpression' ? nameOf(child(c, 'property')) : null);
      if (cn && COMPONENT_WRAPPERS.has(cn)) return id;
    }
  }
  return owner;
}

/** Every finding in one page module, with its fetch-call count. Throws when oxc cannot parse the file. */
export function listSites(
  file: string,
  src: string,
  isNetwork: (spec: string) => boolean
): { sites: Site[]; fetches: number; dataTables: number } {
  const ast = parse(file, src);
  const { fetches, holds } = taint(ast, isNetwork);
  const sites: Site[] = [];
  let dataTables = 0;
  const text = (n: Node): string => collapse(src.slice(n.start, n.end));

  /** Fetched `.map` receivers under a node, outside DataTable. */
  const fetchedMaps = (root: Node): { call: Node; recv: string; mapper: string }[] => {
    const out: { call: Node; recv: string; mapper: string }[] = [];
    walk(root, (m) => {
      if (m.type === 'JSXElement' && jsxName(m) === 'DataTable') return false;
      if (m.type !== 'CallExpression') return undefined;
      const callee = child(m, 'callee');
      const c = callee ? unwrap(callee) : null;
      const mapper = c?.type === 'MemberExpression' ? nameOf(child(c, 'property')) : null;
      const recv = c?.type === 'MemberExpression' ? child(c, 'object') : null;
      const fn = children(m, 'arguments')[0];
      if (!mapper || !MAPPERS.has(mapper) || !recv || !fn || !FUNCTIONS.has(fn.type))
        return undefined;
      if (!returnsJsx(fn) || boundedReceiver(recv) || !holds(recv)) return undefined;
      out.push({ call: m, recv: text(recv), mapper });
      return undefined;
    });
    return out;
  };

  const covered = new Set<Node>();
  const visit = (n: Node, owner: string, inTable: boolean): void => {
    const own = ownerAt(n, owner);
    if (n.type === 'JSXElement') {
      const name = jsxName(n);
      if (name === 'DataTable') {
        dataTables++;
        return;
      }
      const role = jsxAttr(n, 'role');
      const isRoot =
        (name !== null && TABLE_ROOTS.has(name)) || (role !== null && TABLE_ROLES.has(role));
      const isRow = name !== null && ROW_ELEMENTS.has(name);
      if (!inTable && (isRoot || isRow)) {
        const maps = fetchedMaps(n);
        for (const m of maps) covered.add(m.call);
        const rows = maps.length > 0 ? maps.map((m) => m.recv).join(',') : 'fixed';
        const byName = name !== null && (TABLE_ROOTS.has(name) || ROW_ELEMENTS.has(name));
        const tag = byName ? `<${name}>` : `<role=${role}>`;
        sites.push({
          file,
          line: lineAt(src, n.start),
          kind: isRoot ? 'table' : 'row',
          site: `${own} ${tag} rows:${rows}`,
        });
        for (const k of Object.keys(n)) {
          if (k === 'type' || k === 'start' || k === 'end') continue;
          const v = n[k];
          if (Array.isArray(v)) {
            for (const x of v) if (isNode(x)) visit(x, own, true);
          } else if (isNode(v)) visit(v, own, true);
        }
        return;
      }
    }
    for (const k of Object.keys(n)) {
      if (k === 'type' || k === 'start' || k === 'end') continue;
      const v = n[k];
      if (Array.isArray(v)) {
        for (const x of v) if (isNode(x)) visit(x, own, inTable);
      } else if (isNode(v)) visit(v, own, inTable);
    }
  };
  visit(ast, '(module)', false);

  // MAP findings: fetched JSX maps not inside a table root (covered) nor inside DataTable (fetchedMaps skips it).
  const owners = new Map<Node, string>();
  const ownerWalk = (n: Node, owner: string): void => {
    const own = ownerAt(n, owner);
    if (n.type === 'CallExpression') owners.set(n, own);
    for (const k of Object.keys(n)) {
      if (k === 'type' || k === 'start' || k === 'end') continue;
      const v = n[k];
      if (Array.isArray(v)) {
        for (const x of v) if (isNode(x)) ownerWalk(x, own);
      } else if (isNode(v)) ownerWalk(v, own);
    }
  };
  ownerWalk(ast, '(module)');
  for (const m of fetchedMaps(ast)) {
    if (covered.has(m.call)) continue;
    sites.push({
      file,
      line: lineAt(src, m.call.start),
      kind: 'map',
      site: `${owners.get(m.call) ?? '(module)'} ${m.recv}.${m.mapper}`,
    });
  }
  return { sites: sites.sort((a, b) => a.line - b.line), fetches, dataTables };
}

/** Lint the exemption file's shape: every entry, or the problem with it. */
export const readExemptions = (
  raw: unknown,
  file: string
): ReturnType<typeof readEntries<Exemption>> =>
  readEntries<Exemption>(raw, file, (ent, i) => {
    const id = `entries[${i}] ${JSON.stringify(ent.file ?? null)}`;
    if (
      typeof ent.file !== 'string' ||
      ent.file === '' ||
      typeof ent.site !== 'string' ||
      ent.site === ''
    )
      return `${file} ${id}: needs "file" (web/src-relative) and "site" (the key the gate prints for the finding)`;
    const badKind = kindProblem(ent.kind, KINDS, `${file} ${id}`);
    if (badKind) return badKind;
    const r = blockerReason(
      id,
      ent.reason,
      file,
      'say what bounds the list, or what moves it to DataTable'
    );
    if ('problem' in r) return r.problem;
    return { file: ent.file, site: collapse(ent.site), kind: ent.kind as Kind, reason: r.reason };
  });

/** The gate's own path and fix, for the shared shrink-only ratchet's message. */
const RATCHET = [
  'scripts/gates/check-account-bounded-lists.ts',
  'render the list with DataTable',
] as const;

export interface Verdict {
  findings: Site[];
  exempted: { site: Site; entry: Exemption }[];
  stale: Exemption[];
}

/** Match sites to entries one to one (a second identical site is a new finding). Pure. */
export function judge(sites: Site[], entries: Exemption[]): Verdict {
  const pool: { e: Exemption; used: boolean }[] = entries.map((e) => ({ e, used: false }));
  const findings: Site[] = [];
  const exempted: Verdict['exempted'] = [];
  for (const s of sites) {
    const hit = pool.find((p) => !p.used && p.e.file === s.file && p.e.site === s.site);
    if (hit) {
      hit.used = true;
      exempted.push({ site: s, entry: hit.e });
    } else findings.push(s);
  }
  return { findings, exempted, stale: pool.filter((p) => !p.used).map((p) => p.e) };
}

const GOOD_REASON =
  'BLOCKER: a key and value table over the six fields of one subscription record, so it never grows past six rows';

/** The controls: what must fire and what must not, through the same functions the real run uses. */
export function controls(): ControlCase[] {
  const page = 'pages/Planted.tsx';
  const net = (spec: string): boolean =>
    ['/api/endpoints', '/api/client', '/hooks/usePolling'].some((end) => spec.endsWith(end));
  const sitesOf = (src: string): ReturnType<typeof listSites> => listSites(page, src, net);
  const head = `import { portalApi } from '../api/endpoints';\nimport { useApi } from '../hooks/usePolling';\nimport { useState, useEffect } from 'react';\n`;
  const entry = (site: string, kind: Kind = 'bounded'): Exemption => ({
    file: page,
    site,
    kind,
    reason: GOOD_REASON,
  });
  const cases: ControlCase[] = [];
  const add = (name: string, ok: boolean, detail?: unknown): void => {
    cases.push({ name, ok, detail: ok ? undefined : JSON.stringify(detail) });
  };

  const planted = sitesOf(
    `${head}export default function Tokens() { const { data } = useApi(() => portalApi.listTokens(), []); const rows = data?.items ?? []; return <ul>{rows.map((t) => <li key={t.id}>{t.name}</li>)}</ul>; }`
  );
  add(
    'a planted .map over a useApi result rendered as rows is a finding',
    planted.sites.length === 1 &&
      planted.sites[0]?.site === 'Tokens rows.map' &&
      planted.fetches >= 1,
    planted
  );
  const table = sitesOf(
    `${head}export function Audit() { const [events, setEvents] = useState([]); useEffect(() => { portalApi.audit().then((r) => setEvents(r.events)); }, []); return <table><tbody>{events.map((e) => <tr key={e.id}><td>{e.type}</td></tr>)}</tbody></table>; }`
  );
  add(
    'a raw table fed by a useState setter in a .then is one table finding naming its fetched rows',
    table.sites.length === 1 && table.sites[0]?.site === 'Audit <table> rows:events',
    table
  );
  const fixedTable = sitesOf(
    `${head}export function Plan({ d }) { return <Table><TableBody>{[['Plan', d.plan], ['Seats', d.seats]].map(([k, v]) => <TableRow key={k}><td>{v}</td></TableRow>)}</TableBody></Table>; }`
  );
  add(
    'a ui Table over a fixed array literal is a table finding keyed rows:fixed',
    fixedTable.sites.length === 1 && fixedTable.sites[0]?.site === 'Plan <Table> rows:fixed',
    fixedTable
  );
  const orphan = sitesOf(`${head}function Row({ r }) { return <tr><td>{r}</td></tr>; }`);
  add(
    'a row element outside any table root is a row finding',
    orphan.sites.length === 1 &&
      orphan.sites[0]?.kind === 'row' &&
      orphan.sites[0].site === 'Row <tr> rows:fixed',
    orphan
  );
  const role = sitesOf(
    `${head}export function G() { return <div role="grid"><div role="row" /></div>; }`
  );
  add(
    'an element with role="grid" is a table root',
    role.sites.length === 1 && role.sites[0]?.site === 'G <role=grid> rows:fixed',
    role
  );
  const viaProp = sitesOf(
    `${head}function List({ items, title }) { return <div>{items.map((i) => <p key={i.id}>{i.name}</p>)}{title}</div>; }\nexport default function Page() { const res = useApi(() => portalApi.list(), []); return <List items={res.data} title="x" />; }`
  );
  add(
    'fetched data passed as a prop to a component in the same file taints its parameter',
    viaProp.sites.length === 1 && viaProp.sites[0]?.site === 'List items.map',
    viaProp
  );
  const viaAwait = sitesOf(
    `${head}export function P() { const [rows, setRows] = useState([]); useEffect(() => { (async () => { const r = await portalApi.list(); setRows(r.rows); })(); }, []); return <div>{rows.map((x) => <span key={x}>{x}</span>)}</div>; }`
  );
  add(
    'a state set from an awaited api call is fetched',
    viaAwait.sites.length === 1 && viaAwait.sites[0]?.site === 'P rows.map',
    viaAwait
  );

  const constant = sitesOf(
    `${head}const PLANS = ['a', 'b'];\nexport function C({ label }) { const [open, setOpen] = useState(false); return <div>{PLANS.map((p) => <b key={p}>{p}</b>)}{['x', 'y'].map((k) => <i key={k}>{k}</i>)}{label}</div>; }`
  );
  add(
    'a .map over a constant array or local state is not a finding',
    constant.sites.length === 0,
    constant
  );
  const notJsx = sitesOf(
    `${head}export function N() { const { data } = useApi(() => portalApi.list(), []); const names = (data ?? []).map((d) => d.name).join(', '); return <p>{names}</p>; }`
  );
  add(
    'a .map over fetched data that returns no JSX is not a finding',
    notJsx.sites.length === 0,
    notJsx
  );
  const sliced = sitesOf(
    `${head}const PREVIEW = 3;\nexport function S() { const { data } = useApi(() => portalApi.list(), []); return <div>{(data ?? []).slice(0, PREVIEW).map((d) => <i key={d}>{d}</i>)}{(data ?? []).slice(0, 5).map((d) => <b key={d}>{d}</b>)}</div>; }`
  );
  add('a fetched receiver capped by .slice(0, N) is bounded', sliced.sites.length === 0, sliced);
  const inDataTable = sitesOf(
    `${head}export function D() { const { data } = useApi(() => portalApi.list(), []); return <DataTable rows={data} empty={<div>{data.hints.map((h) => <p key={h}>{h}</p>)}</div>} />; }`
  );
  add(
    'a fetched .map inside a DataTable element is not a finding, and the DataTable is counted',
    inDataTable.sites.length === 0 && inDataTable.dataTables === 1,
    inDataTable
  );
  const typeOnly = sitesOf(
    `import type { Token } from '../api/endpoints';\nexport function T({ t }: { t: Token[] }) { const local: Token[] = []; return <div>{local.map((x) => <p key={x.id} />)}</div>; }`
  );
  add(
    'a type-only import from a network module taints nothing',
    typeOnly.sites.length === 0 && typeOnly.fetches === 0,
    typeOnly
  );
  let threw = false;
  try {
    sitesOf('export const = ;');
  } catch {
    threw = true;
  }
  add('a file oxc cannot parse fails instead of scanning clean', threw);
  add(
    'test files are out of scope',
    isTestFile('pages/__tests__/A.test.tsx') &&
      isTestFile('pages/a.spec.tsx') &&
      !isTestFile('pages/A.tsx')
  );
  add(
    'the scope covers components, and the list primitives are the only exclusion',
    SCOPES.includes('components') &&
      isPrimitive('components/data-table/DataTable.tsx') &&
      isPrimitive('components/ui/table.tsx') &&
      !isPrimitive('components/settings/SignInSessions.tsx') &&
      !isPrimitive('pages/ApiTokens.tsx')
  );

  const files = new Map<string, string>([
    ['api/client.ts', 'export async function deadlineFetch() {}'],
    ['api/endpoints.ts', "import { deadlineFetch } from './client';\nexport const portalApi = {};"],
    ['api/types.ts', 'export interface T { a: 1 }'],
    [
      'hooks/useRunHistory.ts',
      "import { portalApi } from '../api/endpoints';\nexport function useRunHistory() {}",
    ],
    [
      'hooks/useTheme.ts',
      "import type { T } from '../api/types';\nimport { useState } from 'react';\nexport function useTheme() {}",
    ],
    ['lib/format.ts', 'export const f = 1;'],
  ]);
  const netSet = networkModules(files, 'api/client.ts', (r) => files.has(r));
  add(
    'network modules: the root and its transitive runtime importers, nothing else',
    netSet.has('api/endpoints.ts') &&
      netSet.has('hooks/useRunHistory.ts') &&
      !netSet.has('hooks/useTheme.ts') &&
      !netSet.has('lib/format.ts') &&
      !netSet.has('api/types.ts'),
    [...netSet]
  );

  const twice = sitesOf(`${head}export function W() { return <div><table /><table /></div>; }`);
  const v1 = judge(twice.sites, [entry('W <table> rows:fixed')]);
  add(
    'one entry covers one site, so a second identical table is a finding',
    v1.findings.length === 1 && v1.exempted.length === 1,
    v1
  );
  const moved = sitesOf(`${head}\n\n\nconst x = 1;\nexport function W() { return <table />; }`);
  add(
    'an entry keyed on the text survives the table moving lines',
    judge(moved.sites, [entry('W <table> rows:fixed')]).findings.length === 0
  );
  const refed = sitesOf(
    `${head}export function W() { const { data } = useApi(() => portalApi.list(), []); return <table><tbody>{data.map((d) => <tr key={d} />)}</tbody></table>; }`
  );
  add(
    'a fixed table later fed fetched rows re-keys, so its bounded entry no longer covers it',
    judge(refed.sites, [entry('W <table> rows:fixed')]).findings.length === 1,
    refed
  );
  const v2 = judge([], [entry('Gone <table> rows:fixed')]);
  add('an entry that matches no site is stale', v2.stale.length === 1, v2);

  cases.push(
    ...listedFileControls(
      readExemptions,
      (over) => ({ file: page, site: 'W <table> rows:fixed', kind: 'bounded', ...over }),
      GOOD_REASON,
      (count, ceiling) => ceilingProblems(count, ceiling, 'f', ...RATCHET)
    )
  );
  return cases;
}

function main(): void {
  const selftest = (): void => requireControls('account-bounded-lists controls', controls);
  if (dispatchSelftest('check-account-bounded-lists', selftest)) return;
  selftest();

  const webSrc = submodulePath('private/account/web/src');
  const dataTable = path.join(webSrc, 'components/data-table/DataTable.tsx');
  if (
    !requireSubmodule('account portal bounded lists', [
      dataTable,
      path.join(webSrc, NETWORK_ROOT),
      ...SCOPES.map((d) => path.join(webSrc, d)),
    ])
  )
    process.exit(0);
  if (!/export\s+function\s+DataTable\b/.test(fs.readFileSync(dataTable, 'utf8'))) {
    console.error(
      `${RED}✗${NC} private/account/web/src/components/data-table/DataTable.tsx no longer exports DataTable, the path this gate sends every list to. Restore it, or point the gate at its replacement.`
    );
    process.exit(1);
  }

  const { raw, rel: exRel } = loadListFile(
    'ACCOUNT_BOUNDED_LISTS_EXEMPTIONS',
    '.ci/config/account-bounded-lists.json'
  );
  const { problems: shapeProblems, entries } = readExemptions(raw, exRel);

  const exists = (rel: string): boolean =>
    fs.existsSync(path.join(webSrc, rel)) && fs.statSync(path.join(webSrc, rel)).isFile();
  const parseFailures: string[] = [];
  const modules = new Map<string, string>();
  for (const dir of NETWORK_DIRS)
    for (const f of sourceFiles(path.join(webSrc, dir), webSrc))
      if (!isTestFile(f)) modules.set(f, fs.readFileSync(path.join(webSrc, f), 'utf8'));
  let net = new Set<string>();
  try {
    net = networkModules(modules, NETWORK_ROOT, exists);
  } catch (e) {
    parseFailures.push(e instanceof Error ? e.message : String(e));
  }

  const all = SCOPES.flatMap((d) => sourceFiles(path.join(webSrc, d), webSrc)).filter(
    (f) => !isPrimitive(f)
  );
  const tests = all.filter(isTestFile);
  const files = all.filter((f) => !isTestFile(f));
  if (files.length === 0) {
    console.error(
      `${RED}✗${NC} VACUOUS: no .ts/.tsx file under web/src/${SCOPES.join(', web/src/')}; the gate is not seeing the portal, so its green would mean nothing.`
    );
    process.exit(1);
  }
  const sites: Site[] = [];
  let fetches = 0;
  let dataTables = 0;
  for (const f of files) {
    const isNetwork = (spec: string): boolean => {
      const r = resolveSpecifier(f, spec, exists);
      return r !== null && net.has(r);
    };
    try {
      const res = listSites(f, fs.readFileSync(path.join(webSrc, f), 'utf8'), isNetwork);
      sites.push(...res.sites);
      fetches += res.fetches;
      dataTables += res.dataTables;
    } catch (e) {
      parseFailures.push(e instanceof Error ? e.message : String(e));
    }
  }
  if (fetches === 0 && parseFailures.length === 0) {
    console.error(
      `${RED}✗${NC} VACUOUS: 0 fetch calls across ${files.length} page file(s) (${net.size} network module(s)); the gate cannot tell a fetched array from a constant, so its green would mean nothing. Check that ${NETWORK_ROOT} is still the network root.`
    );
    process.exit(1);
  }
  const verdict = judge(sites, entries);
  for (const { site, entry } of verdict.exempted)
    console.log(
      `${YELLOW}!${NC} exempt (${entry.kind}): private/account/web/src/${site.file}:${site.line} ${site.site}`
    );

  const problems = [
    ...parseFailures,
    ...shapeProblems,
    ...ceilingProblems(entries.length, CEILING, exRel, ...RATCHET),
    ...verdict.stale.map(
      (e) =>
        `${exRel}: STALE entry ${e.file} "${e.site}": no such site any more; delete the entry and lower CEILING`
    ),
  ];
  const count = (k: Kind): number => verdict.exempted.filter((x) => x.entry.kind === k).length;
  const byKind = (k: SiteKind): number => sites.filter((s) => s.kind === k).length;
  const shape = `${files.length} page file(s) (${tests.length} test file(s) not scanned), ${net.size} network module(s), ${fetches} fetch call(s), ${dataTables} DataTable(s), ${sites.length} site(s) (${byKind('table')} table, ${byKind('row')} row, ${byKind('map')} map), ${verdict.exempted.length} exempt (${count('bounded')} bounded, ${count('control')} control, ${count('debt')} debt), ceiling ${CEILING}.`;
  if (verdict.findings.length > 0 || problems.length > 0) {
    if (verdict.findings.length > 0) {
      console.error(`${RED}✗${NC} ${verdict.findings.length} list(s) rendered outside DataTable:`);
      for (const s of verdict.findings)
        console.error(`    private/account/web/src/${s.file}:${s.line}  [${s.kind}] ${s.site}`);
      console.error(
        '  Fix: render a fetched list with DataTable (components/data-table/DataTable.tsx) and a list route taking limit, cursor and sort (api/list-page.ts). A list that is fixed by construction (a key and value detail table) may be exempted in the file above with kind "bounded" and a BLOCKER: reason naming its bound. Do not add a fetched list to the exemption file.'
      );
    }
    exitWithProblems(problems, shape);
  }
  console.log(
    `${GREEN}✓${NC} account pages render fetched lists through DataTable beyond the named exemptions: ${shape}`
  );
}

if (isEntryPoint(import.meta.filename)) main();
