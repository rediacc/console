#!/usr/bin/env tsx
/**
 * Every request path the account portal sends has a server route that answers it.
 *
 * WHY THIS EXISTS (worklist d359a6a2, 2026-12-02). The root advisories page's Preview button posted to
 * `/admin/advisories/:id/preview`, which no route registered, so the button could only ever answer 404, and every
 * gate stayed green: the portal and the server are typechecked apart, and a client path is a string. This gate
 * joins the two sides so a client path with no route fails the day it is written.
 *
 * THE SERVER SIDE is Hono's own route table, read from the real app: `createApp` (private/account/src/app.ts) is
 * built twice, once with the cloud route factory and once with the on-premise one (routes/on-premise-index.ts), and
 * every route with a method other than ALL (ALL entries are middleware) is a route. Nothing is parsed by hand, so a
 * mount prefix, a nested `app.route` and a conditional mount are all exactly what the server serves.
 *
 * THE CLIENT SIDE is every non-test `.ts`/`.tsx` under private/account/web/src, parsed with oxc. A request is:
 *   - `api.get|post|put|patch|delete(<path>, ...)`: method from the member, path under /account/api/v1;
 *   - `configFetch(<path>, { method })`: path under /account/api/v1/configs, method from the literal `method`
 *     property of the second argument, GET when absent, any method when it is not a literal.
 * The path is evaluated from a string literal, a template literal (an expression is a DYNAMIC part), `+`
 * concatenation, a module-level `const` bound to one of those, or a call to a function of the same module whose body
 * is one of those (its parameters are dynamic). The query and hash are dropped. A path that does not start with a
 * literal `/` cannot be judged; it is counted and printed as UNRESOLVED, never passed silently as matched.
 *
 * MATCHING. Segment by segment, the same count, except a server `*` that takes the rest. A server `:param` matches
 * any client segment. A client segment that is wholly dynamic matches any server segment; one that mixes text and a
 * dynamic part matches a literal server segment by pattern (the dynamic part may be empty, so `runs${query}` matches
 * `runs`). The method must be the same. A request with no matching route is a finding.
 *
 * THE BASELINE FILE is .ci/config/account-client-routes.json, `{ "entries": [ { file, method, path, reason } ] }`:
 * a request that cannot be fixed now, keyed by its web/src-relative file, method and evaluated path text (dynamic
 * parts shown as `{}`), so an entry survives code moving. Every reason starts `BLOCKER:` and passes the shared
 * quality validator. An entry that matches no finding is STALE and fails. SHRINK-ONLY: CEILING equals the entry
 * count; more fails, fewer fails until CEILING is lowered.
 *
 * WHAT IT CANNOT SEE, said out loud: a request sent through another wrapper than `api.*` and `configFetch` (raw
 * `deadlineFetch` calls, the sealed transport's url field, EventSource and WebSocket URLs); a path built in another
 * module and passed in; and a request whose method is chosen at run time through `api.*` (there is none: the method
 * is the member name).
 *
 * Usage:
 *   npx tsx scripts/gates/check-account-client-routes.ts [--selftest]
 *   ACCOUNT_CLIENT_ROUTES_BASELINE=<file>  read another baseline file (the control seam)
 *   SUBMODULE_PRESENCE_ROOT=<dir>          read private/account from a mirror (the shared seam)
 *
 * ---- gate ----
 * step: Account portal request paths have a server route
 * needs: node, submodules
 * lane: quality-account
 * selftest: true
 * why: a portal request whose path no route registers can only answer 404; the advisory Preview button posted to
 *      /admin/advisories/:id/preview for weeks with every gate green (worklist d359a6a2)
 * ---- end gate ----
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { GREEN, NC, RED, YELLOW } from '../lib/console.js';
import { type ControlCase, dispatchSelftest, requireControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { requireSubmodule, submodulePath } from '../lib/submodule-presence.js';
import {
  blockerReason,
  ceilingProblems,
  exitWithProblems,
  listedFileControls,
  loadListFile,
  readEntries,
} from './lib/listed-exemptions.js';
import { lineAt, parseModule as parse, sourceFiles } from './lib/oxc-module.js';
import { type Node, walk } from './lib/page-reachability.js';

/** Shrink-only: the number of entries in the baseline file. Lower it as entries go; never raise it. */
export const CEILING = 0;
const BASELINE_REL = '.ci/config/account-client-routes.json';
const GATE_REL = 'scripts/gates/check-account-client-routes.ts';
const API_PREFIX = '/account/api/v1';
const CONFIG_PREFIX = `${API_PREFIX}/configs`;
/** Fewer routes or requests than these means the enumeration broke, and a green would mean nothing. */
const MIN_ROUTES = 500;
const MIN_REQUESTS = 300;
/** A dynamic part of a client path. */
const DYN = '\u0000';
/** The members of the portal's `api` that send a request, with the method each sends. */
const API_METHODS = new Map([
  ['get', 'GET'],
  ['post', 'POST'],
  ['put', 'PUT'],
  ['upload', 'PUT'],
  ['patch', 'PATCH'],
  ['delete', 'DELETE'],
]);

export interface ServerRoute {
  method: string;
  path: string;
}

export interface ClientRequest {
  file: string;
  line: number;
  /** Upper case, or `*` when the method is not a literal. */
  method: string;
  /** Full path from the origin, dynamic parts as DYN; null when it could not be evaluated. */
  path: string | null;
  /** The source text of the path argument, for an UNRESOLVED line. */
  source: string;
}

// ─── Client scan ─────────────────────────────────────────────────────────────

const child = (n: Node, k: string): Node | null => {
  const v = n[k];
  return v && typeof v === 'object' && typeof (v as Node).type === 'string' ? (v as Node) : null;
};
const children = (n: Node, k: string): Node[] => {
  const v = n[k];
  return Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Node[]) : [];
};
const nameOf = (n: Node | null): string | undefined =>
  n && n.type === 'Identifier' && typeof n.name === 'string' ? n.name : undefined;

function unwrap(n: Node): Node {
  let cur = n;
  while (
    [
      'TSAsExpression',
      'TSSatisfiesExpression',
      'ParenthesizedExpression',
      'TSNonNullExpression',
    ].includes(cur.type)
  ) {
    const inner = child(cur, 'expression');
    if (!inner) break;
    cur = inner;
  }
  return cur;
}

/** The module's const bindings and same-module functions whose value is a path expression. */
interface Bindings {
  consts: Map<string, Node>;
  /** Names declared more than once in the module (a const twice, or a const and a parameter): the file-wide `consts` map cannot say which one a request argument means, so such a name never resolves. */
  ambiguous: ReadonlySet<string>;
  fns: Map<string, { params: Set<string>; body: Node }>;
}

/** The single expression a function returns, or null when its body is not one return. */
function returnedExpression(fn: Node): Node | null {
  const body = child(fn, 'body');
  if (!body) return null;
  if (body.type !== 'BlockStatement') return body;
  const stmts = children(body, 'body');
  if (stmts.length !== 1 || stmts[0]?.type !== 'ReturnStatement') return null;
  return child(stmts[0], 'argument');
}

function paramNames(fn: Node): Set<string> {
  const out = new Set<string>();
  for (const p of children(fn, 'params')) {
    const name = nameOf(p.type === 'AssignmentPattern' ? child(p, 'left') : p);
    if (name) out.add(name);
  }
  return out;
}

function bindingsOf(ast: Node): Bindings {
  const consts = new Map<string, Node>();
  const fns = new Map<string, { params: Set<string>; body: Node }>();
  const declared = new Map<string, number>();
  const declare = (name: string | undefined) => {
    if (name) declared.set(name, (declared.get(name) ?? 0) + 1);
  };
  walk(ast, (n) => {
    if (
      n.type === 'FunctionDeclaration' ||
      n.type === 'FunctionExpression' ||
      n.type === 'ArrowFunctionExpression'
    )
      for (const p of paramNames(n)) declare(p);
    if (n.type === 'VariableDeclarator') {
      const name = nameOf(child(n, 'id'));
      declare(name);
      const init = child(n, 'init');
      if (!name || !init) return true;
      const value = unwrap(init);
      if (value.type === 'ArrowFunctionExpression' || value.type === 'FunctionExpression') {
        const body = returnedExpression(value);
        if (body && !fns.has(name)) fns.set(name, { params: paramNames(value), body });
      } else if (!consts.has(name)) consts.set(name, value);
    } else if (n.type === 'FunctionDeclaration') {
      const name = nameOf(child(n, 'id'));
      const body = returnedExpression(n);
      if (name && body && !fns.has(name)) fns.set(name, { params: paramNames(n), body });
    }
    return true;
  });
  const ambiguous = new Set([...declared].filter(([, n]) => n > 1).map(([name]) => name));
  return { consts, ambiguous, fns };
}

/** The path text of an expression (dynamic parts as DYN), or null when it is not a path expression. */
export function evalPath(
  node: Node,
  b: Bindings,
  dynamic: ReadonlySet<string> = new Set(),
  depth = 0
): string | null {
  if (depth > 8) return null;
  const n = unwrap(node);
  const again = (x: Node, d: ReadonlySet<string> = dynamic) => evalPath(x, b, d, depth + 1);
  if (n.type === 'Literal' || n.type === 'StringLiteral') {
    return typeof n.value === 'string' ? n.value : null;
  }
  if (n.type === 'TemplateLiteral') {
    const quasis = children(n, 'quasis');
    const exprs = children(n, 'expressions');
    let out = '';
    quasis.forEach((q, i) => {
      const value = q.value as { cooked?: string; raw?: string } | undefined;
      out += value?.cooked ?? value?.raw ?? '';
      const e = exprs[i];
      if (e) out += again(e) ?? DYN;
    });
    return out;
  }
  if (n.type === 'BinaryExpression' && n.operator === '+') {
    const left = child(n, 'left');
    const right = child(n, 'right');
    if (!left || !right) return null;
    return (again(left) ?? DYN) + (again(right) ?? DYN);
  }
  if (n.type === 'Identifier') {
    const name = nameOf(n);
    if (!name || dynamic.has(name) || b.ambiguous.has(name)) return null;
    const bound = b.consts.get(name);
    return bound ? again(bound) : null;
  }
  if (n.type === 'CallExpression') {
    const fn = b.fns.get(nameOf(child(n, 'callee')) ?? '');
    return fn ? again(fn.body, fn.params) : null;
  }
  return null;
}

/** The literal `method` of a configFetch options object: upper case, GET when absent, `*` when not literal. */
function configMethod(options: Node | undefined): string {
  if (!options) return 'GET';
  const o = unwrap(options);
  if (o.type !== 'ObjectExpression') return '*';
  for (const p of children(o, 'properties')) {
    if (p.type === 'SpreadElement') return '*';
    const key = child(p, 'key');
    const keyName = nameOf(key) ?? (key && typeof key.value === 'string' ? key.value : undefined);
    if (keyName !== 'method') continue;
    const v = child(p, 'value');
    return v && v.type === 'Literal' && typeof v.value === 'string' ? v.value.toUpperCase() : '*';
  }
  return 'GET';
}

/** Every api.* and configFetch request of one module. */
export function scanSource(file: string, src: string): ClientRequest[] {
  const ast = parse(file, src);
  const b = bindingsOf(ast);
  // `api` is the portal client only when the module imports it under that name; a local `api` (a prop or a
  // parameter holding another object) is not a request.
  let apiImported = false;
  for (const st of children(ast, 'body')) {
    if (st.type !== 'ImportDeclaration' || st.importKind === 'type') continue;
    for (const sp of children(st, 'specifiers'))
      if (sp.importKind !== 'type' && nameOf(child(sp, 'local')) === 'api') apiImported = true;
  }
  const out: ClientRequest[] = [];
  walk(ast, (n) => {
    if (n.type !== 'CallExpression') return true;
    const callee = child(n, 'callee');
    const args = children(n, 'arguments');
    const first = args[0];
    if (!callee || !first) return true;
    let method: string | null = null;
    let prefix = '';
    if (
      callee.type === 'MemberExpression' &&
      !callee.computed &&
      apiImported &&
      nameOf(child(callee, 'object')) === 'api' &&
      API_METHODS.has(nameOf(child(callee, 'property')) ?? '')
    ) {
      method = API_METHODS.get(nameOf(child(callee, 'property')) as string) ?? null;
      prefix = API_PREFIX;
    } else if (nameOf(callee) === 'configFetch') {
      method = configMethod(args[1]);
      prefix = CONFIG_PREFIX;
    }
    if (method === null) return true;
    // `cond ? a : b` is two requests, each judged on its own.
    const arg = unwrap(first);
    const branches =
      arg.type === 'ConditionalExpression'
        ? [child(arg, 'consequent'), child(arg, 'alternate')].filter((x): x is Node => x !== null)
        : [first];
    for (const branch of branches) {
      const text = evalPath(branch, b);
      // '' is the wrapper's own base (configFetch('') is /configs); anything else must start at the root.
      const judged = text !== null && (text === '' || /^[/?]/.test(text)) ? prefix + text : null;
      out.push({
        file,
        line: lineAt(src, n.start),
        method,
        path: judged,
        source: src.slice(branch.start, branch.end),
      });
    }
    return true;
  });
  return out;
}

// ─── Matching ────────────────────────────────────────────────────────────────

/** The path without its query and hash. */
export function pathOnly(p: string): string {
  const cut = p.search(/[?#]/);
  return cut < 0 ? p : p.slice(0, cut);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function segmentMatches(client: string, server: string): boolean {
  if (server.startsWith(':')) return client !== '';
  if (client === server) return true;
  if (!client.includes(DYN)) return false;
  if (client === DYN) return true;
  const pattern = new RegExp(`^${client.split(DYN).map(escape).join('.*')}$`);
  return pattern.test(server);
}

export function pathMatches(client: string, server: string): boolean {
  const c = pathOnly(client).replace(/\/+$/, '').split('/');
  const s = server.replace(/\/+$/, '').split('/');
  for (let i = 0; i < s.length; i++) {
    const seg = s[i] as string;
    if (seg === '*') return c.length >= i;
    if (i >= c.length || !segmentMatches(c[i] as string, seg)) return false;
  }
  return c.length === s.length;
}

export function hasRoute(req: { method: string; path: string }, routes: readonly ServerRoute[]) {
  return routes.some(
    (r) => (req.method === '*' || r.method === req.method) && pathMatches(req.path, r.path)
  );
}

/** The key a baseline entry names: the path text with dynamic parts as `{}`, without its query. */
export function keyPath(p: string): string {
  return pathOnly(p).replaceAll(DYN, '{}');
}

// ─── Baseline ────────────────────────────────────────────────────────────────

interface Entry {
  file: string;
  method: string;
  path: string;
  reason: string;
}

function readBaseline(raw: unknown, file: string) {
  return readEntries<Entry>(raw, file, (e, i) => {
    const where = `${file} entry ${i}`;
    for (const k of ['file', 'method', 'path'] as const) {
      if (typeof e[k] !== 'string' || (e[k] as string) === '')
        return `${where}: "${k}" must be a non-empty string`;
    }
    const r = blockerReason(where, e.reason, file, 'name why the route cannot exist yet');
    if ('problem' in r) return r.problem;
    return {
      file: e.file as string,
      method: e.method as string,
      path: e.path as string,
      reason: r.reason,
    };
  });
}

const RATCHET = [
  GATE_REL,
  'add the server route the request names, or remove the request',
] as const;

export function judge(
  requests: readonly ClientRequest[],
  routes: readonly ServerRoute[],
  entries: readonly Entry[]
) {
  const findings: ClientRequest[] = [];
  const baselined: ClientRequest[] = [];
  const used = new Set<Entry>();
  for (const req of requests) {
    if (req.path === null || hasRoute({ method: req.method, path: req.path }, routes)) continue;
    const key = keyPath(req.path);
    const entry = entries.find(
      (e) => e.file === req.file && e.method === req.method && e.path === key
    );
    if (entry) {
      used.add(entry);
      baselined.push(req);
    } else findings.push(req);
  }
  return { findings, baselined, stale: entries.filter((e) => !used.has(e)) };
}

// ─── The server's route table ────────────────────────────────────────────────

async function serverRoutes(accountRoot: string): Promise<ServerRoute[]> {
  const app = (await import(pathToFileURL(path.join(accountRoot, 'src/app.ts')).href)) as {
    createApp: (...a: unknown[]) => { routes: { method: string; path: string }[] };
  };
  const onPrem = (await import(
    pathToFileURL(path.join(accountRoot, 'src/routes/on-premise-index.ts')).href
  )) as { createOnPremiseRoutes: () => unknown };
  const none = () => ({}) as never;
  const seen = new Map<string, ServerRoute>();
  for (const factory of [undefined, onPrem.createOnPremiseRoutes]) {
    for (const r of app.createApp(none, none, undefined, factory).routes) {
      if (r.method === 'ALL') continue;
      seen.set(`${r.method} ${r.path}`, { method: r.method, path: r.path });
    }
  }
  return [...seen.values()];
}

// ─── Controls ────────────────────────────────────────────────────────────────

const ROUTES: ServerRoute[] = [
  { method: 'GET', path: '/account/api/v1/admin/advisories/:id' },
  { method: 'POST', path: '/account/api/v1/admin/advisories/:id/publish' },
  { method: 'GET', path: '/account/api/v1/console/runs' },
  { method: 'POST', path: '/account/api/v1/configs/passkey/verify' },
  { method: 'GET', path: '/account/api/v1/files/*' },
];

function controls(): ControlCase[] {
  const src = [
    "import { api } from '../../api/client';",
    'const idPath = (id: string) => `/admin/advisories/${encodeURIComponent(id)}`;',
    'const RUNS = "/console/runs";',
    'export const x = {',
    '  get: (id: string) => api.get(idPath(id)),',
    '  publish: (id: string) => api.post(`${idPath(id)}/publish`),',
    '  preview: (id: string) => api.post(`${idPath(id)}/preview`, {}),',
    '  runs: (q: string) => api.get(`${RUNS}${q}`),',
    "  runsQuery: () => api.get('/console/runs?filter=failed'),",
    "  verify: () => configFetch('/passkey/verify', { method: 'POST' }),",
    "  verifyGet: () => configFetch('/passkey/verify'),",
    "  file: () => api.get('/files/a/b/c'),",
    '  opaque: (p: string) => api.get(p),',
    "  pick: (c: string) => api.get(c ? `/console/runs?c=${c}` : '/console/missing'),",
    '};',
  ].join('\n');
  const requests = scanSource('planted.ts', src);
  const verdict = judge(requests, ROUTES, []);
  const missing = verdict.findings.map((f) => `${f.method} ${keyPath(f.path ?? '')}`);
  const unresolved = requests.filter((r) => r.path === null);
  const baselined = judge(requests, ROUTES, [
    {
      file: 'planted.ts',
      method: 'POST',
      path: '/account/api/v1/admin/advisories/{}/preview',
      reason: 'BLOCKER: control',
    },
  ]);
  const stale = judge([], ROUTES, [
    { file: 'gone.ts', method: 'GET', path: '/x', reason: 'BLOCKER: control' },
  ]);
  return [
    {
      name: 'scans every api.* and configFetch call, the opaque one included',
      ok: requests.length === 11,
      detail: JSON.stringify(requests.map((r) => [r.method, r.path])),
    },
    {
      name: 'a planted unknown path reds: the Preview POST with no route',
      ok:
        missing.includes('POST /account/api/v1/admin/advisories/{}/preview') &&
        missing.includes('GET /account/api/v1/configs/passkey/verify') &&
        missing.includes('GET /account/api/v1/console/missing') &&
        missing.length === 3,
      detail: JSON.stringify(missing),
    },
    {
      name: 'a same-module function and const resolve into the path',
      ok: requests.some(
        (r) => r.method === 'POST' && r.path === `/account/api/v1/admin/advisories/${DYN}/publish`
      ),
    },
    {
      name: 'a local `api` that is not the imported client is no request',
      ok:
        scanSource('local.ts', 'const api = { put: (x: unknown) => x };\napi.put({ a: 1 });')
          .length === 0,
    },
    {
      name: 'a path that cannot be evaluated is UNRESOLVED, never matched',
      ok: unresolved.length === 1 && unresolved[0]?.source === 'p',
    },
    {
      name: 'a baseline entry covers its finding, and an unused one is STALE',
      ok:
        baselined.findings.length === 2 &&
        baselined.baselined.length === 1 &&
        stale.stale.length === 1,
    },
    {
      name: 'a server * takes the rest, a :param one segment, a query is dropped',
      ok:
        pathMatches('/account/api/v1/files/a/b', '/account/api/v1/files/*') &&
        !pathMatches('/a/b/c', '/a/:id') &&
        pathMatches('/a/b?x=1', '/a/:id'),
    },
    {
      name: 'a parameter that shares its name with a module const is unresolved, never the const',
      ok:
        scanSource(
          'shadow.ts',
          "import { api } from '../../api/client';\nconst p = '/console/runs';\nexport const f = (p: string) => api.get(p);"
        )[0]?.path === null,
    },
    {
      name: 'CONTROL: the same const used under its own name still resolves',
      ok:
        scanSource(
          'unshadowed.ts',
          "import { api } from '../../api/client';\nconst RUNS = '/console/runs';\nexport const f = (q: string) => api.get(RUNS + q);"
        )[0]?.path === `/account/api/v1/console/runs${DYN}`,
    },
    // The listed-file controls also build a `kind` case for baselines that carry a kind field; this baseline has none, so that case is dropped on purpose.
    ...listedFileControls(
      readBaseline,
      (over) => ({ file: 'f.ts', method: 'GET', path: '/x', ...over }),
      'BLOCKER: the route lands with the plan box that serves it; the portal request ships first behind a flag',
      (count, ceiling) => ceilingProblems(count, ceiling, 'f', ...RATCHET)
    ).filter((c) => !c.name.includes('kind')),
  ];
}

function selftest(): void {
  requireControls('check-account-client-routes controls:', controls);
}

// ─── Main ────────────────────────────────────────────────────────────────────

export async function main(): Promise<void> {
  if (dispatchSelftest('check-account-client-routes', selftest)) return;
  const accountRoot = submodulePath('private/account');
  if (
    !requireSubmodule('account portal request paths', [
      'private/account/src/app.ts',
      'private/account/web/src',
      'private/account/node_modules/hono',
    ])
  )
    return;
  const webSrc = path.join(accountRoot, 'web/src');
  const files = sourceFiles(webSrc, webSrc).filter(
    (f) => !/(^|\/)__tests__\//.test(f) && !/\.test\.tsx?$/.test(f)
  );
  const requests: ClientRequest[] = [];
  const parseFailures: string[] = [];
  for (const f of files) {
    try {
      requests.push(...scanSource(f, fs.readFileSync(path.join(webSrc, f), 'utf8')));
    } catch (error) {
      parseFailures.push(error instanceof Error ? error.message : String(error));
    }
  }
  const routes = await serverRoutes(accountRoot);
  if (routes.length < MIN_ROUTES || requests.length < MIN_REQUESTS) {
    console.error(
      `${RED}✗${NC} VACUOUS: ${routes.length} server route(s) and ${requests.length} portal request(s), below the floors of ${MIN_ROUTES} and ${MIN_REQUESTS}; the enumeration broke and a green would mean nothing.`
    );
    process.exit(1);
  }
  const { raw, rel } = loadListFile('ACCOUNT_CLIENT_ROUTES_BASELINE', BASELINE_REL);
  const { problems: shapeProblems, entries } = readBaseline(raw, rel);
  const verdict = judge(requests, routes, entries);
  const unresolved = requests.filter((r) => r.path === null);
  for (const r of unresolved)
    console.log(
      `${YELLOW}!${NC} unresolved: private/account/web/src/${r.file}:${r.line} ${r.method} ${r.source.replace(/\s+/g, ' ')}`
    );
  for (const r of verdict.baselined)
    console.log(
      `${YELLOW}!${NC} baselined: private/account/web/src/${r.file}:${r.line} ${r.method} ${keyPath(r.path ?? '')}`
    );
  const staleProblems = verdict.stale.map(
    (e) =>
      `${rel}: STALE entry ${e.file} ${e.method} ${e.path}: the request has a route now or is gone; delete the entry and lower CEILING`
  );
  const ratchet = ceilingProblems(entries.length, CEILING, rel, ...RATCHET);
  const problems = parseFailures.concat(shapeProblems, ratchet, staleProblems);
  const shape = `${files.length} portal file(s), ${requests.length} request(s) (${unresolved.length} unresolved), ${routes.length} server route(s), ${verdict.baselined.length} baselined, ceiling ${CEILING}.`;
  if (verdict.findings.length > 0 || problems.length > 0) {
    if (verdict.findings.length > 0) {
      console.error(
        `${RED}✗${NC} ${verdict.findings.length} portal request(s) with no server route:`
      );
      for (const r of verdict.findings)
        console.error(
          `    private/account/web/src/${r.file}:${r.line}  ${r.method} ${keyPath(r.path ?? '')}`
        );
      console.error(
        '  Fix: register the route on the server (private/account/src/routes/**), or correct the path or method the portal sends. A request that genuinely cannot have its route yet may be baselined in the file above with a BLOCKER: reason.'
      );
    }
    exitWithProblems(problems, shape);
  }
  console.log(`${GREEN}✓${NC} every account portal request path has a server route: ${shape}`);
}

if (isEntryPoint(import.meta.filename)) await main();
