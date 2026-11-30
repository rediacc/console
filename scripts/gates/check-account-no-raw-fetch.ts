#!/usr/bin/env tsx
/**
 * No account portal page, component or hook calls the browser's `fetch` directly: every request goes through
 * `deadlineFetch` (private/account/web/src/api/client.ts), which bounds it by API_REQUEST_TIMEOUT_MS and turns a
 * hang into ApiError(0, 'timeout'), so the page's error branch runs instead of a spinner that never ends.
 *
 * WHY THIS EXISTS (PLAN-ui-defect-classes D1, box U2). Operator, 2026-11-30: `GET /account/api/v1/console/audit`
 * stayed pending 26 s and more and the audit page never left its loading state, because `apiFetch` called fetch
 * with no signal and no deadline. U1 put the deadline into one wrapper. This gate keeps it the only path: a raw
 * `fetch(` written into a page later brings the forever-pending page back with every other gate green.
 *
 * WHAT IT CHECKS. Every non-test `.ts`/`.tsx` under web/src/{pages,components,hooks} is parsed with oxc. A
 * finding is:
 *   - a call of the global `fetch` (`fetch(...)`, `window.fetch(...)`, `globalThis.fetch(...)`, `self.fetch(...)`);
 *   - a reference to it as a value (`useSWR(key, fetch)`, `const f = window.fetch`), which hands the raw call
 *     to someone else.
 * A file that binds its own `fetch` (an import, a parameter, a destructured name) has its bare `fetch` calls
 * left alone, since they do not reach the global; its `window.fetch` and `globalThis.fetch` still count.
 * A file oxc cannot parse is a failure, never a skip: an unparsed file is an unscanned file.
 *
 * THE EXEMPTION FILE is .ci/config/account-raw-fetch.json, `{ "entries": [ { file, arg, kind, reason } ] }`.
 * `file` is web/src-relative, `arg` is the call's first argument as written (whitespace collapsed; `(reference)`
 * for a value reference). Keyed on the TEXT, never the line, so an entry survives code moving above it and is
 * re-keyed by a rewrite of the call, which is when a human should look again. `kind` is `justified` (a raw
 * fetch the wrapper cannot serve, the reason says why) or `debt` (it should go through the wrapper; the reason
 * names the change). Every reason starts `BLOCKER:` and passes the shared quality validator. Every exempt site
 * is printed on every run, so the debt stays visible. An entry that matches no site is STALE and fails.
 * SHRINK-ONLY: CEILING below equals the entry count; more fails (use deadlineFetch), fewer fails until CEILING is
 * lowered, so freed slots cannot be refilled.
 *
 * WHAT IT CANNOT SEE, said out loud: a request made through another API (XMLHttpRequest, an EventSource, a
 * library's own client) and a raw fetch in web/src outside the three scoped directories (lib/, api/ itself).
 *
 * Usage:
 *   npx tsx scripts/gates/check-account-no-raw-fetch.ts [--selftest]
 *   ACCOUNT_RAW_FETCH_EXEMPTIONS=<file>  read another exemption file (the control seam)
 *   SUBMODULE_PRESENCE_ROOT=<dir>        read private/account from a mirror (the shared seam)
 *
 * ---- gate ----
 * step: Account portal requests go through deadlineFetch
 * needs: node, submodules
 * lane: quality-account
 * selftest: true
 * why: a raw fetch has no deadline, so a request that never answers leaves the page loading forever; the
 *      operator met that on the console audit page on 2026-11-30 (PLAN-ui-defect-classes D1)
 * ---- end gate ----
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { parseSync } from 'oxc-parser';
import { GREEN, NC, RED, YELLOW } from '../lib/console.js';
import { type ControlCase, dispatchSelftest, requireControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { requireSubmodule, submodulePath } from '../lib/submodule-presence.js';
import {
  blockerReason,
  ceilingProblems as ceilingFor,
  entriesOf,
  exitWithProblems,
  kindProblem,
  loadListFile,
} from './lib/listed-exemptions.js';
import { type Node, walk } from './lib/page-reachability.js';

/** The web/src directories whose code must not call fetch itself. */
export const SCOPES = ['pages', 'components', 'hooks'] as const;
/** Shrink-only: the number of entries in the exemption file. Lower it as entries go; never raise it to absorb a raw fetch. */
export const CEILING = 3;
const KINDS = ['justified', 'debt'] as const;
type Kind = (typeof KINDS)[number];
/** The globals whose `.fetch` is the browser's fetch. */
const GLOBAL_OBJECTS = new Set(['window', 'globalThis', 'self']);
export const REFERENCE = '(reference)';

export interface Site {
  /** web/src-relative path. */
  file: string;
  line: number;
  /** `fetch`, `window.fetch`, ... */
  callee: string;
  /** The first argument as written, whitespace collapsed, or REFERENCE. */
  arg: string;
}

export interface Exemption {
  file: string;
  arg: string;
  kind: Kind;
  reason: string;
}

/** Test code mocks fetch on purpose and is not portal code. */
export function isTestFile(rel: string): boolean {
  return /(^|\/)__tests__\//.test(rel) || /\.(test|spec)\.tsx?$/.test(rel);
}

const isNode = (v: unknown): v is Node =>
  typeof v === 'object' && v !== null && typeof (v as { type?: unknown }).type === 'string';
const child = (n: Node, k: string): Node | null => (isNode(n[k]) ? (n[k] as Node) : null);
const nameOf = (n: Node | null): string | null =>
  n && n.type === 'Identifier' && typeof n.name === 'string' ? n.name : null;

/** Whether `n` is `window.fetch` / `globalThis.fetch` / `self.fetch`, returning the dotted name. */
function globalMember(n: Node): string | null {
  if (n.type !== 'MemberExpression' || n.computed) return null;
  const obj = nameOf(child(n, 'object'));
  const prop = nameOf(child(n, 'property'));
  return obj && GLOBAL_OBJECTS.has(obj) && prop === 'fetch' ? `${obj}.fetch` : null;
}

/** Identifier positions that are a name, not a reference: `x.fetch`, `{ fetch: v }`, a declaration, an import. */
function isNamePosition(n: Node, parent: Node | null): boolean {
  if (!parent) return false;
  const t = parent.type;
  if (t === 'MemberExpression' && child(parent, 'property') === n && !parent.computed) return true;
  if (
    (t === 'Property' || t === 'MethodDefinition' || t === 'PropertyDefinition') &&
    child(parent, 'key') === n
  )
    return parent.shorthand !== true;
  if (t === 'TSPropertySignature' || t === 'TSMethodSignature') return true;
  if (t === 'ImportSpecifier' || t === 'ImportDefaultSpecifier' || t === 'ImportNamespaceSpecifier')
    return true;
  if (t === 'ExportSpecifier') return true;
  if (t === 'TSTypeReference' || t === 'TSTypeQuery' || t === 'TSQualifiedName') return true;
  return false;
}

/** Whether the module binds a name `fetch` of its own anywhere (scope-insensitive on purpose: it only narrows bare calls). */
function bindsFetch(ast: Node): boolean {
  let found = false;
  const pattern = (p: Node | null): void => {
    if (!p || found) return;
    walk(p, (n, parent) => {
      if (n.type === 'Identifier' && n.name === 'fetch') {
        // `{ fetch: other }` binds `other`, not fetch; `{ fetch }` and `{ x: fetch }` bind fetch.
        if (parent?.type === 'Property' && child(parent, 'key') === n && parent.shorthand !== true)
          return false;
        found = true;
      }
      // A default value is an expression, not a binding.
      if (n.type === 'AssignmentPattern') {
        pattern(child(n, 'left'));
        return false;
      }
      return undefined;
    });
  };
  walk(ast, (n) => {
    if (found) return false;
    if (n.type === 'VariableDeclarator') pattern(child(n, 'id'));
    else if (
      n.type === 'FunctionDeclaration' ||
      n.type === 'FunctionExpression' ||
      n.type === 'ArrowFunctionExpression'
    ) {
      if (nameOf(child(n, 'id')) === 'fetch') found = true;
      for (const p of Array.isArray(n.params) ? n.params : []) if (isNode(p)) pattern(p);
    } else if (
      n.type === 'ImportSpecifier' ||
      n.type === 'ImportDefaultSpecifier' ||
      n.type === 'ImportNamespaceSpecifier'
    ) {
      if (nameOf(child(n, 'local')) === 'fetch') found = true;
    } else if (n.type === 'CatchClause') pattern(child(n, 'param'));
    return undefined;
  });
  return found;
}

const collapse = (s: string): string => s.replace(/\s+/g, ' ').trim();

function lineAt(src: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < src.length; i++) if (src.charCodeAt(i) === 10) line++;
  return line;
}

/**
 * Every raw fetch site in one module. Throws when oxc reports a parse error, so a file the gate cannot read
 * fails the run instead of scanning as clean.
 */
export function rawFetchSites(file: string, src: string): Site[] {
  const res = parseSync(file, src, { sourceType: 'module' });
  if (res.errors.length > 0)
    throw new Error(
      `${file}: oxc could not parse it (${res.errors[0]?.message ?? 'unknown error'}), so it was not scanned`
    );
  const ast = res.program as unknown as Node;
  const shadowed = bindsFetch(ast);
  const sites: Site[] = [];
  const calleeNodes = new Set<Node>();
  walk(ast, (n) => {
    if (n.type !== 'CallExpression') return undefined;
    const callee = child(n, 'callee');
    if (!callee) return undefined;
    const name = nameOf(callee) === 'fetch' && !shadowed ? 'fetch' : (globalMember(callee) ?? null);
    if (!name) return undefined;
    calleeNodes.add(callee);
    const args = Array.isArray(n.arguments) ? n.arguments.filter(isNode) : [];
    const first = args[0];
    sites.push({
      file,
      line: lineAt(src, n.start),
      callee: name,
      arg: first ? collapse(src.slice(first.start, first.end)) : '',
    });
    return undefined;
  });
  walk(ast, (n, parent) => {
    if (calleeNodes.has(n)) return false;
    const member = globalMember(n);
    if (member) {
      sites.push({ file, line: lineAt(src, n.start), callee: member, arg: REFERENCE });
      return false;
    }
    if (n.type === 'Identifier' && n.name === 'fetch' && !shadowed && !isNamePosition(n, parent))
      sites.push({ file, line: lineAt(src, n.start), callee: 'fetch', arg: REFERENCE });
    return undefined;
  });
  return sites.sort((a, b) => a.line - b.line);
}

/** Lint the exemption file's shape. */
export function readExemptions(
  raw: unknown,
  file: string
): { problems: string[]; entries: Exemption[] } {
  const problems: string[] = [];
  const entries: Exemption[] = [];
  const list = entriesOf(raw, file);
  if (typeof list === 'string') return { problems: [list], entries };
  for (const [i, e] of list.entries()) {
    const ent = (e && typeof e === 'object' ? e : {}) as Partial<Exemption>;
    const id = `entries[${i}] ${JSON.stringify(ent.file ?? null)}`;
    if (typeof ent.file !== 'string' || ent.file === '' || typeof ent.arg !== 'string') {
      problems.push(
        `${file} ${id}: needs "file" (web/src-relative) and "arg" (the first argument as written)`
      );
      continue;
    }
    const badKind = kindProblem(ent.kind, KINDS, `${file} ${id}`);
    if (badKind) {
      problems.push(badKind);
      continue;
    }
    const r = blockerReason(id, ent.reason, file, 'say why the wrapper cannot serve it');
    if ('problem' in r) {
      problems.push(r.problem);
      continue;
    }
    entries.push({
      file: ent.file,
      arg: collapse(ent.arg),
      kind: ent.kind as Kind,
      reason: r.reason,
    });
  }
  return { problems, entries };
}

/** The shrink-only ratchet on the entry count. */
export function ceilingProblems(count: number, ceiling: number, file: string): string[] {
  return ceilingFor(
    count,
    ceiling,
    file,
    'scripts/gates/check-account-no-raw-fetch.ts',
    'send the request through deadlineFetch'
  );
}

export interface Verdict {
  findings: Site[];
  exempted: { site: Site; entry: Exemption }[];
  stale: Exemption[];
}

/** Match sites to entries one to one (a second identical call is a new finding). Pure. */
export function judge(sites: Site[], entries: Exemption[]): Verdict {
  const pool: { e: Exemption; used: boolean }[] = entries.map((e) => ({ e, used: false }));
  const findings: Site[] = [];
  const exempted: Verdict['exempted'] = [];
  for (const s of sites) {
    const hit = pool.find((p) => !p.used && p.e.file === s.file && p.e.arg === s.arg);
    if (hit) {
      hit.used = true;
      exempted.push({ site: s, entry: hit.e });
    } else findings.push(s);
  }
  return { findings, exempted, stale: pool.filter((p) => !p.used).map((p) => p.e) };
}

const GOOD_REASON =
  'BLOCKER: a cross-origin no-cors beacon whose opaque answer nothing reads; the caller retries it on its own timer';

/** The controls: what must fire and what must not, through the same functions the real run uses. */
export function controls(): ControlCase[] {
  const page = 'pages/Planted.tsx';
  const sitesOf = (src: string, file = page): Site[] => rawFetchSites(file, src);
  const entry = (arg: string, file = page): Exemption => ({
    file,
    arg,
    kind: 'debt',
    reason: GOOD_REASON,
  });
  const cases: ControlCase[] = [];
  const add = (name: string, ok: boolean, detail?: unknown): void => {
    cases.push({ name, ok, detail: ok ? undefined : JSON.stringify(detail) });
  };

  const planted = sitesOf(
    `export function P() { useEffect(() => { void fetch('/account/api/v1/x'); }, []); }`
  );
  add(
    'a planted raw fetch in a page is a finding',
    planted.length === 1 && planted[0]?.arg === "'/account/api/v1/x'",
    planted
  );
  const win = sitesOf(
    `async function f() { await window.fetch(u, { mode: 'cors' }); globalThis.fetch(v); }`
  );
  add(
    'window.fetch and globalThis.fetch calls are findings',
    win.length === 2 && win[0]?.callee === 'window.fetch',
    win
  );
  const ref = sitesOf(`const f = window.fetch; useSWR(key, fetch);`);
  add(
    'a value reference to fetch is a finding',
    ref.length === 2 && ref.every((s) => s.arg === REFERENCE),
    ref
  );
  const wrapped = sitesOf(
    `import { deadlineFetch } from '@/api/client';\n// a comment saying fetch( is not a call\nconst s = 'fetch(';\nawait deadlineFetch('/x', {});\napi.fetch('/y'); obj.fetch(); const o = { fetch: 1 }; type T = { fetch(): void };`
  );
  add(
    'deadlineFetch, comments, strings and obj.fetch are not findings',
    wrapped.length === 0,
    wrapped
  );
  const shadow = sitesOf(`export function useX({ fetch }: { fetch: F }) { return fetch('/z'); }`);
  add('a module binding its own fetch has its bare calls left alone', shadow.length === 0, shadow);
  const shadowWin = sitesOf(`import { fetch } from './f'; fetch('/a'); window.fetch('/b');`);
  add(
    'a shadowing module still reports window.fetch',
    shadowWin.length === 1 && shadowWin[0]?.callee === 'window.fetch',
    shadowWin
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
      isTestFile('hooks/useX.test.ts') &&
      !isTestFile('pages/A.tsx')
  );

  const two = sitesOf(`fetch('/a'); fetch('/a');`);
  const v1 = judge(two, [entry("'/a'")]);
  add(
    'one entry covers one site, so a second identical call is a finding',
    v1.findings.length === 1 && v1.exempted.length === 1,
    v1
  );
  const moved = sitesOf(`\n\n\nconst x = 1;\nfetch('/a');`);
  add(
    'an entry keyed on the text survives the call moving lines',
    judge(moved, [entry("'/a'")]).findings.length === 0
  );
  const v2 = judge([], [entry("'/gone'")]);
  add('an entry that matches no site is stale', v2.stale.length === 1, v2);
  const multi = sitesOf('fetch(`${origin}/h?t=${\n  encode(t)\n}`, {});');
  add(
    'an argument spanning lines is keyed whitespace-collapsed',
    multi[0]?.arg === '`${origin}/h?t=${ encode(t) }`',
    multi
  );

  add('more entries than the ceiling fails', ceilingProblems(4, 3, 'f').length === 1);
  add(
    'fewer entries than the ceiling fails until it is lowered',
    ceilingProblems(2, 3, 'f').length === 1
  );
  add('entries equal to the ceiling passes', ceilingProblems(3, 3, 'f').length === 0);
  const shape = readExemptions(
    { entries: [{ file: page, arg: "'/a'", kind: 'debt', reason: 'because' }] },
    'f'
  );
  add(
    'a reason without BLOCKER: is refused',
    shape.problems.length === 1 && shape.entries.length === 0,
    shape
  );
  const good = readExemptions(
    { entries: [{ file: page, arg: "'/a'", kind: 'debt', reason: GOOD_REASON }] },
    'f'
  );
  add(
    'a well-formed entry is accepted',
    good.problems.length === 0 && good.entries.length === 1,
    good
  );
  const kind = readExemptions(
    { entries: [{ file: page, arg: "'/a'", kind: 'allowed', reason: GOOD_REASON }] },
    'f'
  );
  add('an unknown kind is refused', kind.problems.length === 1, kind);
  return cases;
}

function filesUnder(dir: string, base: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name !== 'node_modules') out.push(...filesUnder(abs, base));
    } else if (/\.tsx?$/.test(ent.name) && !ent.name.endsWith('.d.ts'))
      out.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return out;
}

function main(): void {
  if (
    dispatchSelftest('check-account-no-raw-fetch', () =>
      requireControls('account-no-raw-fetch controls', controls())
    )
  )
    return;
  requireControls('account-no-raw-fetch controls', controls());

  const webSrc = submodulePath('private/account/web/src');
  const client = path.join(webSrc, 'api/client.ts');
  if (
    !requireSubmodule('account portal raw fetch', [
      client,
      ...SCOPES.map((s) => path.join(webSrc, s)),
    ])
  )
    process.exit(0);
  if (!/export\s+async\s+function\s+deadlineFetch\s*\(/.test(fs.readFileSync(client, 'utf8'))) {
    console.error(
      `${RED}✗${NC} private/account/web/src/api/client.ts no longer exports deadlineFetch, the path this gate sends every request to. Restore it, or point the gate at its replacement.`
    );
    process.exit(1);
  }

  const { raw, rel: exRel } = loadListFile(
    'ACCOUNT_RAW_FETCH_EXEMPTIONS',
    '.ci/config/account-raw-fetch.json'
  );
  const { problems: shapeProblems, entries } = readExemptions(raw, exRel);

  const all = SCOPES.flatMap((s) => filesUnder(path.join(webSrc, s), webSrc));
  const tests = all.filter(isTestFile);
  const files = all.filter((f) => !isTestFile(f));
  if (files.length === 0) {
    console.error(
      `${RED}✗${NC} VACUOUS: no .ts/.tsx file under web/src/{${SCOPES.join(',')}}; the gate is not seeing the portal, so its green would mean nothing.`
    );
    process.exit(1);
  }
  const sites: Site[] = [];
  const parseFailures: string[] = [];
  for (const f of files) {
    try {
      sites.push(...rawFetchSites(f, fs.readFileSync(path.join(webSrc, f), 'utf8')));
    } catch (e) {
      parseFailures.push(e instanceof Error ? e.message : String(e));
    }
  }
  const verdict = judge(sites, entries);
  for (const { site, entry } of verdict.exempted)
    console.log(
      `${YELLOW}!${NC} exempt (${entry.kind}): private/account/web/src/${site.file}:${site.line} ${site.callee}(${site.arg})`
    );

  const problems = [
    ...parseFailures,
    ...shapeProblems,
    ...ceilingProblems(entries.length, CEILING, exRel),
    ...verdict.stale.map(
      (e) =>
        `${exRel}: STALE entry ${e.file} ${e.arg}: no such raw fetch any more; delete the entry and lower CEILING`
    ),
  ];
  const debt = verdict.exempted.filter((x) => x.entry.kind === 'debt').length;
  const shape = `${files.length} file(s) under web/src/{${SCOPES.join(',')}} (${tests.length} test file(s) not scanned), ${sites.length} raw fetch site(s), ${verdict.exempted.length} exempt (${verdict.exempted.length - debt} justified, ${debt} debt), ceiling ${CEILING}.`;
  if (verdict.findings.length > 0 || problems.length > 0) {
    if (verdict.findings.length > 0) {
      console.error(`${RED}✗${NC} ${verdict.findings.length} raw fetch site(s) with no deadline:`);
      for (const s of verdict.findings)
        console.error(`    private/account/web/src/${s.file}:${s.line}  ${s.callee}(${s.arg})`);
      console.error(
        "  Fix: import { deadlineFetch } from '@/api/client' and call it with the same arguments (a stream named in STREAMS_WITHOUT_TIMEOUT keeps no timeout), or use api.get/api.post. Do not add it to the exemption file."
      );
    }
    exitWithProblems(problems, shape);
  }
  console.log(
    `${GREEN}✓${NC} no raw fetch in account pages, components and hooks beyond the named exemptions: ${shape}`
  );
}

if (isEntryPoint(import.meta.filename)) main();
