#!/usr/bin/env tsx
/**
 * Every account portal page links its manual: a row in the one route-to-doc table, a www doc that exists in all 13
 * locales with the named heading, an English summary, and a header that actually draws the "View docs" pill.
 *
 * WHY THIS EXISTS. Operator, 2026-11-30: every page under /account/* should carry a "View docs" link in its header
 * like Cloudflare's dashboard; /account/delegation-certs was "difficult to understand what it is for". It must be
 * mandatory, so a new page without a doc fails CI instead of shipping undocumented (agent/plans/PLAN-page-docs.md).
 *
 * WHAT IT CHECKS, against private/account/web/src:
 *   1. ROWS. router.tsx's createBrowserRouter table is parsed with scripts/gates/lib/page-reachability.ts
 *      (`parseRoutes`); every page route (not a layout) needs a row in lib/page-docs.ts `PAGE_DOCS`, keyed by its
 *      full path, and every row must name a page route that exists and renders UI (a <Navigate> redirect does not).
 *   2. DOCS. A row's doc must exist as packages/www/src/content/docs/<lang>/<doc>.md (or .mdx) in every locale the
 *      docs collection holds, and its anchor must be an English heading id of that doc, read with the www plugin's
 *      `englishAnchorsFor`, the same ids the rendered site carries in every language.
 *   3. SUMMARY. The row's summaryKey must be a key of web/src/i18n/locales/en/pageDocs.json.
 *   4. HEADER. The route's element files must draw the pill: AuthLayout (components/Layout.tsx, whose AuthLayout
 *      renders <PageDocsLink>) or a file rendering <PageHeader. A settings route (its element is in
 *      components/settings/SettingsPage.tsx) is judged by the tab page SettingsTabContent.tsx shows for it, found
 *      through the tab table in lib/nav-config.ts, and SettingsTabContent must wrap its tabs in <PageDocsScope>.
 *   5. THE PILL ITSELF. `PageHeader` in components/ui.tsx and `AuthLayout` in components/Layout.tsx must render
 *      <PageDocsLink> with no conditional (&&, ?:, if) between the function and the element.
 *
 * THE EXEMPTION FILE is .ci/config/account-page-docs.json, `{ "entries": [ { route | doc, kind, box?, reason } ] }`:
 *   - `redirect` (route): the element is <Navigate>; there is no page to document.
 *   - `fallback` (route `/*`): the catch-all not-found page.
 *   - `no-header` (route, box H1-H4): DEBT. The page has a row but renders no PageHeader yet; its box adopts it.
 *   - `pending-doc` (doc slug, box): DEBT. The doc is not yet in every locale (its English source or its
 *     translations are a later box). It excuses missing FILES only: once the English source exists, the rows'
 *     anchors are checked against it like any other doc.
 * Every entry is checked for life: a redirect must be a <Navigate> route, a fallback must be `/*`, and a debt entry
 * whose debt is paid (the page now renders a header, the doc is in every locale) is STALE and fails until deleted.
 * SHRINK-ONLY: CEILING below equals the entry count; more fails (document the page instead), fewer fails until
 * CEILING is lowered to match.
 *
 * WHAT IT CANNOT SEE, said out loud: a page that renders PageHeader only through a child component in another
 * file is reported as headerless (the check reads the route's own element files), and a page that renders the
 * header on one branch only still passes. The runtime half (PageHeader throws in development for a location with
 * no row; web/src/lib/__tests__/page-docs.test.tsx renders every row) covers what the source scan cannot.
 *
 * Usage:
 *   npx tsx scripts/gates/check-account-page-docs.ts [--selftest]
 *   ACCOUNT_PAGE_DOCS_EXEMPTIONS=<file>  read another exemption file (the control harness's seam)
 *   ACCOUNT_PAGE_DOCS_WWW=<dir>          the www package whose heading plugin and docs are read (default packages/www)
 *   ACCOUNT_PAGE_DOCS_CONTENT=<dir>      the docs collection the locale files are checked in (default <www>/src/content/docs)
 *   SUBMODULE_PRESENCE_ROOT=<dir>        read private/account from a mirror (the shared seam)
 *
 * ---- gate ----
 * step: Every account page links its docs
 * needs: node, submodules
 * lane: quality-account
 * selftest: true
 * why: every portal page must carry a View docs link to a manual page that exists in all 13 languages; the
 *      operator could not tell what /account/delegation-certs was for (2026-11-30)
 * ---- end gate ----
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { localesOn } from '@rediacc/locales';
import { helpStaysEnglish } from '../../packages/www/scripts/lib/english-help.js';
import { GREEN, NC, RED, YELLOW } from '../lib/console.js';
import { type ControlCase, requireControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import { requireSubmodule, submodulePath } from '../lib/submodule-presence.js';
import { type Node, Project, parseRoutes, type Route, walk } from './lib/page-reachability.js';
import { foldedControl } from './lib/run-control.js';

const ROUTER = 'router.tsx';
const TABLE = 'lib/page-docs.ts';
const SUMMARIES = 'i18n/locales/en/pageDocs.json';
const UI = 'components/ui.tsx';
const AUTH_LAYOUT_FILE = 'components/Layout.tsx';
const SETTINGS_PAGE_FILE = 'components/settings/SettingsPage.tsx';
const SETTINGS_TABS_FILE = 'components/settings/SettingsTabContent.tsx';
const NAV_CONFIG = 'lib/nav-config.ts';
const SETTINGS_TAB_ROUTE = '/account/settings/:tab/:sub?';

/** The number of entries in the exemption file. Lower it as debt is paid; raise it only together with a new debt entry that names the box that pays it (the config file's own rule), never to absorb an undocumented page. */
export const CEILING = 4;
const KINDS = ['redirect', 'fallback', 'no-header', 'pending-doc'] as const;
type Kind = (typeof KINDS)[number];
const DEBT: Kind[] = ['no-header', 'pending-doc'];

export interface PageDoc {
  doc: string;
  anchor?: string;
  summaryKey: string;
}

export interface Exemption {
  route?: string;
  doc?: string;
  kind: Kind;
  box?: string;
  reason: string;
}

/** The nine finding classes; each has a planted control below. */
export type FindingKind =
  | 'missing-row'
  | 'stale-row'
  | 'missing-en-doc'
  | 'missing-locale-doc'
  | 'bad-anchor'
  | 'missing-summary'
  | 'no-header'
  | 'header-without-link'
  | 'ceiling';

export interface Finding {
  kind: FindingKind | 'exemption';
  message: string;
}

// VACUITY FLOORS, measured 2026-11-30 (115 page routes, 115 rows, 13 locales, 99 headers): well below today so a
// refactor never trips them, far above zero so a parser gone blind cannot pass.
const MIN_PAGES = 60;
const MIN_ROWS = 60;
const MIN_LOCALES = 13;
const MIN_HEADERS = 50;

export function isVacuous(pages: number, rows: number, locales: number, headers: number): boolean {
  return pages < MIN_PAGES || rows < MIN_ROWS || locales < MIN_LOCALES || headers < MIN_HEADERS;
}

/** Lint the exemption file's shape. */
export function readExemptions(
  raw: unknown,
  file: string
): { problems: Finding[]; entries: Exemption[] } {
  const problems: Finding[] = [];
  const entries: Exemption[] = [];
  const bad = (message: string) => problems.push({ kind: 'exemption', message });
  const list = raw && typeof raw === 'object' ? (raw as { entries?: unknown }).entries : undefined;
  if (!Array.isArray(list)) {
    bad(`${file}: expected { "entries": [ ... ] }`);
    return { problems, entries };
  }
  const seen = new Set<string>();
  for (const [i, e] of list.entries()) {
    const ent = (e && typeof e === 'object' ? e : {}) as Partial<Exemption>;
    const target = ent.route ?? ent.doc ?? null;
    const id = `${file} entries[${i}] ${JSON.stringify(target)}`;
    if (!KINDS.includes(ent.kind as Kind)) {
      bad(`${id}: "kind" must be one of ${KINDS.join(', ')}`);
      continue;
    }
    const kind = ent.kind as Kind;
    if (kind === 'pending-doc') {
      if (typeof ent.doc !== 'string' || !/^[a-z0-9-]+$/.test(ent.doc) || ent.route !== undefined) {
        bad(`${id}: a pending-doc entry names a "doc" slug (and no route)`);
        continue;
      }
    } else if (
      typeof ent.route !== 'string' ||
      !ent.route.startsWith('/') ||
      ent.doc !== undefined
    ) {
      bad(`${id}: a ${kind} entry names a "route" that is a full path from the route table`);
      continue;
    }
    if (DEBT.includes(kind) && (typeof ent.box !== 'string' || !/^[A-Z]\d/.test(ent.box))) {
      bad(
        `${id}: a ${kind} entry is debt and names the plan "box" that pays it (H1, D2, L1-L3, ...)`
      );
      continue;
    }
    const reason = typeof ent.reason === 'string' ? ent.reason.trim() : '';
    if (reason.split(/\s+/).length < 8) {
      bad(`${id}: "reason" must say in a sentence why the page has no docs link yet`);
      continue;
    }
    const key = `${kind}:${target}`;
    if (seen.has(key)) {
      bad(`${id}: duplicate entry`);
      continue;
    }
    seen.add(key);
    const out: Exemption = { kind, reason };
    if (ent.route !== undefined) out.route = ent.route;
    if (ent.doc !== undefined) out.doc = ent.doc;
    if (ent.box !== undefined) out.box = ent.box;
    entries.push(out);
  }
  return { problems, entries };
}

/** The shrink-only ratchet on the entry count. */
export function ceilingProblems(count: number, ceiling: number, file: string): Finding[] {
  if (count > ceiling)
    return [
      {
        kind: 'ceiling',
        message: `${file} holds ${count} entries, above the ceiling of ${ceiling}. The list is shrink-only: give the page a row, a doc and a PageHeader. Do not add it to the exemption file.`,
      },
    ];
  if (count < ceiling)
    return [
      {
        kind: 'ceiling',
        message: `${file} holds ${count} entries and the ceiling is still ${ceiling}. Lower CEILING in scripts/gates/check-account-page-docs.ts to ${count}, so the freed slots cannot be refilled.`,
      },
    ];
  return [];
}

// ---------------------------------------------------------------- source checks

const c = (n: Node, k: string): Node | null => {
  const v = n[k];
  return v && typeof v === 'object' && typeof (v as Node).type === 'string' ? (v as Node) : null;
};

/**
 * Does the top-level function `fn` in `rel` render `<PageDocsLink` with no conditional between them? Returns
 * 'ok', 'conditional', 'absent' or 'no-function'.
 */
export function rendersLinkUnconditionally(
  p: Project,
  rel: string,
  fn: string
): 'ok' | 'conditional' | 'absent' | 'no-function' {
  const m = p.module(rel);
  if (!m) return 'no-function';
  let body: Node | null = null;
  walk(m.ast, (n) => {
    if (body) return false;
    if (n.type === 'FunctionDeclaration' && c(n, 'id')?.name === fn) {
      body = c(n, 'body');
      return false;
    }
    return undefined;
  });
  if (!body) return 'no-function';
  const CONDITIONAL = new Set(['LogicalExpression', 'ConditionalExpression', 'IfStatement']);
  let found = false;
  let conditional = false;
  const visit = (n: Node, under: boolean): void => {
    const isCond = under || CONDITIONAL.has(n.type);
    if (
      n.type === 'JSXOpeningElement' &&
      c(n, 'name')?.type === 'JSXIdentifier' &&
      c(n, 'name')?.name === 'PageDocsLink'
    ) {
      found = true;
      if (under) conditional = true;
    }
    for (const key of Object.keys(n)) {
      if (key === 'type' || key === 'start' || key === 'end') continue;
      const v = n[key];
      const kids = Array.isArray(v) ? v : [v];
      for (const k of kids)
        if (k && typeof k === 'object' && typeof (k as Node).type === 'string')
          visit(k as Node, isCond);
    }
  };
  visit(body, false);
  if (!found) return 'absent';
  return conditional ? 'conditional' : 'ok';
}

/** A page header, or a page with its own header (AiChat) that draws the pill itself with <PageDocsLink />. The match is file-wide: a <PageDocsLink /> inside a child component's markup in the same file counts too, so it proves the file draws a pill, not whose header it sits in. */
const rendersPageHeader = (src: string | null): boolean =>
  src !== null && /<(?:PageHeader|PageDocsLink)\b/.test(src);

/** Settings tab old route -> slug, from the `tab('<slug>', '<label>', Icon, <route>)` calls in nav-config.ts. */
export function settingsRoutes(navSrc: string): Map<string, string> {
  const out = new Map<string, string>();
  const re = /\btab\(\s*'([a-z-]+)',\s*'[^']*',\s*\w+,\s*(`\$\{A\}\/([^`]+)`|SETTINGS_PATH|null)/g;
  for (const m of navSrc.matchAll(re)) {
    const slug = m[1] ?? '';
    const route = m[3] ? `/account/${m[3]}` : m[2] === 'SETTINGS_PATH' ? '/account/settings' : null;
    if (route && !out.has(route)) out.set(route, slug);
  }
  return out;
}

/** Settings slug -> the web/src files of the components its PAGES entry renders, from SettingsTabContent.tsx. */
export function settingsPages(p: Project): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const m = p.module(SETTINGS_TABS_FILE);
  if (!m) return out;
  const start = m.src.indexOf('const PAGES');
  if (start < 0) return out;
  const end = m.src.indexOf('\n};', start);
  const body = m.src.slice(start, end < 0 ? undefined : end);
  const entry = /^\s{2}'?([a-z-]+)'?:\s*\(\)\s*=>([\s\S]*?)(?=^\s{2}'?[a-z-]+'?:|$(?![\s\S]))/gm;
  for (const e of body.matchAll(entry)) {
    const names = [...(e[2] ?? '').matchAll(/<([A-Z]\w*)/g)].map((x) => x[1] ?? '');
    const files = names.flatMap((n) => {
      const imp = m.imports.get(n);
      return imp ? [imp.file] : [];
    });
    out.set(e[1] ?? '', files);
  }
  return out;
}

// ---------------------------------------------------------------- judge

export interface Inputs {
  project: Project;
  routes: Route[];
  table: Record<string, PageDoc>;
  summaryKeys: Set<string>;
  locales: string[];
  /** Does docs/<locale>/<doc>.md(x) exist? */
  docExists: (locale: string, doc: string) => boolean;
  /** English heading ids of a doc, or null when its English source is missing. */
  anchorsOf: (doc: string) => string[] | null;
  entries: Exemption[];
  file: string;
}

export interface Verdict {
  findings: Finding[];
  exempted: Exemption[];
  headers: number;
  pages: number;
}

export function judge(inp: Inputs): Verdict {
  const { project: p, routes, table, entries, file } = inp;
  const findings: Finding[] = [];
  const add = (kind: Finding['kind'], message: string) => findings.push({ kind, message });
  const exempted: Exemption[] = [];
  const pages = routes.filter((r) => !r.layout);
  const byPath = new Map(pages.map((r) => [r.path, r]));
  const used = new Set<Exemption>();
  const routeEntry = (route: string, kinds: Kind[]) =>
    entries.find((e) => e.route === route && kinds.includes(e.kind));

  // Exemptions that point at nothing, or at the wrong kind of route.
  for (const e of entries) {
    if (e.route === undefined) continue;
    const r = byPath.get(e.route);
    if (!r) {
      add('exemption', `${file}: ${e.route} is not a route in router.tsx; delete the entry`);
      used.add(e);
    } else if (e.kind === 'redirect' && !r.redirect) {
      add('exemption', `${file}: ${e.route} is kind redirect but its element is not <Navigate>`);
      used.add(e);
    } else if (e.kind === 'fallback' && e.route !== '/*') {
      add('exemption', `${file}: ${e.route} is kind fallback but only the catch-all "/*" is`);
      used.add(e);
    }
  }

  // 1. Every page route has a row, unless it is an exempted redirect or the fallback.
  for (const r of pages) {
    if (table[r.path]) continue;
    const ex = routeEntry(r.path, ['redirect', 'fallback']);
    if (ex && !used.has(ex)) {
      exempted.push(ex);
      used.add(ex);
      continue;
    }
    add(
      'missing-row',
      `${r.path} (router.tsx:${r.line}) has no row in web/src/${TABLE}; add one naming its doc, anchor and summary key`
    );
  }

  // 2. Every row names a page route that renders UI.
  for (const key of Object.keys(table)) {
    const r = byPath.get(key);
    if (!r)
      add(
        'stale-row',
        `web/src/${TABLE}: row ${key} names no route in router.tsx; delete or rename it`
      );
    else if (r.redirect)
      add(
        'stale-row',
        `web/src/${TABLE}: row ${key} is a <Navigate> redirect with no page; delete it`
      );
  }

  // 3-5. Docs, locales, anchors.
  const pending = new Map(entries.filter((e) => e.kind === 'pending-doc').map((e) => [e.doc, e]));
  const docs = new Map<string, string[]>();
  for (const [key, row] of Object.entries(table))
    docs.set(row.doc, [...(docs.get(row.doc) ?? []), key]);
  for (const [doc, keys] of docs) {
    const missing = inp.locales.filter((l) => !inp.docExists(l, doc));
    const ex = pending.get(doc);
    if (ex) {
      used.add(ex);
      if (missing.length === 0)
        add(
          'exemption',
          `${file}: STALE pending-doc ${doc}: it exists in all ${inp.locales.length} locales now; delete the entry and lower CEILING`
        );
      else exempted.push(ex);
    } else if (missing.includes('en')) {
      add(
        'missing-en-doc',
        `${doc} (rows ${keys.join(', ')}) is not in packages/www/src/content/docs/en; write it or point the rows at an existing doc`
      );
    } else if (missing.length > 0) {
      add(
        'missing-locale-doc',
        `${doc} (rows ${keys.join(', ')}) is missing in ${missing.length} locale(s): ${missing.join(', ')}`
      );
    }
    const anchors = inp.anchorsOf(doc);
    if (anchors === null) continue;
    for (const key of keys) {
      const a = table[key]?.anchor;
      if (a !== undefined && !anchors.includes(a))
        add(
          'bad-anchor',
          `row ${key}: #${a} is not a heading id of docs/en/${doc}.md (ids: ${anchors.slice(0, 12).join(', ')}${anchors.length > 12 ? ', ...' : ''})`
        );
    }
  }
  for (const e of pending.values())
    if (e && !used.has(e)) {
      used.add(e);
      add('exemption', `${file}: pending-doc ${e.doc} is named by no row; delete the entry`);
    }

  // 6. Summary keys.
  for (const [key, row] of Object.entries(table))
    if (!inp.summaryKeys.has(row.summaryKey))
      add(
        'missing-summary',
        `row ${key}: summary key "${row.summaryKey}" is not in web/src/${SUMMARIES}`
      );

  // 7. Each page draws the pill.
  const tabRoutes = settingsRoutes(p.module(NAV_CONFIG)?.src ?? '');
  const tabPages = settingsPages(p);
  const tabsScoped = /<PageDocsScope\b/.test(p.module(SETTINGS_TABS_FILE)?.src ?? '');
  let headers = 0;
  const headerOf = (r: Route): boolean => {
    if (r.files.includes(AUTH_LAYOUT_FILE)) return true;
    if (r.files.includes(SETTINGS_PAGE_FILE)) {
      if (!tabsScoped) return false;
      if (r.path === SETTINGS_TAB_ROUTE) return true;
      const slug = tabRoutes.get(r.path);
      const files = slug ? (tabPages.get(slug) ?? []) : [];
      return files.some((f) => rendersPageHeader(p.module(f)?.src ?? null));
    }
    return r.files.some((f) => rendersPageHeader(p.module(f)?.src ?? null));
  };
  for (const r of pages) {
    if (r.redirect || !table[r.path]) continue;
    const has = headerOf(r);
    if (has) headers++;
    const ex = routeEntry(r.path, ['no-header']);
    if (ex && !used.has(ex)) {
      used.add(ex);
      if (has)
        add(
          'exemption',
          `${file}: STALE no-header ${r.path}: the page renders its docs link now; delete the entry and lower CEILING`
        );
      else exempted.push(ex);
      continue;
    }
    if (!has)
      add(
        'no-header',
        `${r.path} renders no docs link: none of ${r.files.join(', ') || '(no element files)'} renders <PageHeader> or sits in AuthLayout${r.files.includes(SETTINGS_PAGE_FILE) ? ' (settings: the tab page SettingsTabContent shows for it, inside <PageDocsScope>)' : ''}`
      );
  }

  // 8. The pill itself, unconditional.
  for (const [rel, fn] of [
    [UI, 'PageHeader'],
    [AUTH_LAYOUT_FILE, 'AuthLayout'],
  ] as const) {
    const v = rendersLinkUnconditionally(p, rel, fn);
    if (v !== 'ok')
      add(
        'header-without-link',
        `web/src/${rel}: ${fn} ${v === 'no-function' ? 'was not found' : v === 'absent' ? 'renders no <PageDocsLink>' : 'renders <PageDocsLink> only under a condition'}; it must render it on every path`
      );
  }

  // Any remaining entry that matched nothing.
  for (const e of entries)
    if (!used.has(e) && !exempted.includes(e))
      add(
        'exemption',
        `${file}: ${e.kind} ${e.route ?? e.doc} matched nothing it could excuse; delete the entry`
      );

  return { findings, exempted, headers, pages: pages.length };
}

// ---------------------------------------------------------------- selftest

const FIX_ROUTER = `
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AuthLayout } from './components/Layout';
import { SettingsRedirect, SettingsPage } from './components/settings/SettingsPage';
import { Login } from './pages/Login';
import { Home } from './pages/Home';
import { Bare } from './pages/Bare';
import { NotFound } from './pages/NotFound';
export const router = createBrowserRouter([
  { path: '/account/login', element: <AuthLayout><Login /></AuthLayout> },
  {
    path: '/account',
    element: <Home />,
    children: [
      { path: 'dashboard', element: <Home /> },
      { path: 'bare', element: <Bare /> },
      { path: 'api-tokens', element: <SettingsRedirect /> },
      { path: 'settings/:tab/:sub?', element: <SettingsPage /> },
      { path: 'old', element: <Navigate to="/account/dashboard" replace /> },
    ],
  },
  { path: '*', element: <NotFound /> },
]);
`;

const FIX_UI_OK = `export function PageHeader({ title }) { return <div><h1>{title}</h1><PageDocsLink /></div>; }`;

function fixtureFiles(over: Record<string, string> = {}): Record<string, string> {
  return {
    'router.tsx': FIX_ROUTER,
    'components/Layout.tsx':
      'export function AuthLayout({ children }) { return <div><PageDocsLink />{children}</div>; }',
    'components/ui.tsx': FIX_UI_OK,
    'components/settings/SettingsPage.tsx':
      'export function SettingsPage() { return null; }\nexport function SettingsRedirect() { return null; }',
    'components/settings/SettingsTabContent.tsx': `import { ApiTokens } from '../../pages/ApiTokens';\nconst PAGES = {\n  tokens: () => <ApiTokens />,\n};\nexport function SettingsTabContent({ slug }) { return <PageDocsScope route={slug}>{PAGES[slug]()}</PageDocsScope>; }`,
    'lib/nav-config.ts':
      "const A = '/account';\nexport const G = [tab('tokens', 'nav:item.apiTokens', Key, `${A}/api-tokens`)];",
    'pages/Login.tsx': 'export function Login() { return <form />; }',
    'pages/Home.tsx': 'export function Home() { return <PageHeader title="h" />; }',
    'pages/Bare.tsx': 'export function Bare() { return <p />; }',
    'pages/ApiTokens.tsx': 'export function ApiTokens() { return <PageHeader title="t" />; }',
    'pages/NotFound.tsx': 'export function NotFound() { return <p />; }',
    ...over,
  };
}

const FIX_TABLE: Record<string, PageDoc> = {
  '/account/login': { doc: 'security', anchor: 'sign-in', summaryKey: 'login' },
  '/account/dashboard': { doc: 'manage', summaryKey: 'dashboard' },
  '/account/bare': { doc: 'manage', anchor: 'bare', summaryKey: 'bare' },
  '/account/api-tokens': { doc: 'security', anchor: 'tokens', summaryKey: 'tokens' },
  '/account/settings/:tab/:sub?': { doc: 'manage', summaryKey: 'settings' },
  '/account/new': { doc: 'fresh', summaryKey: 'fresh' },
};
const LOCALES = ['en', 'de', 'ja'];
const DOCS: Record<string, { locales: string[]; anchors: string[] }> = {
  security: { locales: LOCALES, anchors: ['sign-in', 'tokens'] },
  manage: { locales: LOCALES, anchors: ['bare'] },
  fresh: { locales: [], anchors: [] },
};
const R = 'a reason long enough to say why this page has no docs link yet';
const FIX_ENTRIES: Exemption[] = [
  { route: '/account/old', kind: 'redirect', reason: R },
  { route: '/*', kind: 'fallback', reason: R },
  { route: '/account/bare', kind: 'no-header', box: 'H1', reason: R },
  { doc: 'fresh', kind: 'pending-doc', box: 'D1', reason: R },
];

function runFixture(opts: {
  files?: Record<string, string>;
  table?: Record<string, PageDoc>;
  docs?: typeof DOCS;
  summaries?: string[];
  entries?: Exemption[];
}): Verdict {
  const files = fixtureFiles(opts.files);
  const project = new Project((rel) => files[rel] ?? null);
  const routes = parseRoutes(project, ROUTER).routes;
  const table = opts.table ?? FIX_TABLE;
  // The fixture's /account/new route is planted by the router below only where a case wants it.
  const docs = opts.docs ?? DOCS;
  return judge({
    project,
    routes,
    table,
    summaryKeys: new Set(opts.summaries ?? Object.values(table).map((r) => r.summaryKey)),
    locales: LOCALES,
    docExists: (l, d) => docs[d]?.locales.includes(l) ?? false,
    anchorsOf: (d) => (docs[d]?.locales.includes('en') ? (docs[d]?.anchors ?? []) : null),
    entries: opts.entries ?? FIX_ENTRIES,
    file: 'ex.json',
  });
}

const WITH_NEW = FIX_ROUTER.replace(
  "{ path: 'bare', element: <Bare /> },",
  "{ path: 'bare', element: <Bare /> },\n      { path: 'new', element: <Home /> },"
);

function controls(): ControlCase[] {
  const out: ControlCase[] = [];
  const add = (name: string, ok: boolean, detail: unknown) =>
    out.push({ name, ok, detail: JSON.stringify(detail) });
  const kinds = (v: Verdict) => v.findings.map((f) => f.kind);
  const only = (v: Verdict, k: Finding['kind']) =>
    v.findings.length > 0 && v.findings.every((f) => f.kind === k);

  const clean = runFixture({ files: { 'router.tsx': WITH_NEW } });
  add(
    'SILENT: the clean fixture (AuthLayout, a settings tab, a redirect, the fallback, both debts) passes',
    clean.findings.length === 0 && clean.exempted.length === 4,
    clean
  );

  // The nine planted defects, one per class.
  const noRowTable = { ...FIX_TABLE };
  delete noRowTable['/account/dashboard'];
  const noRow = runFixture({ files: { 'router.tsx': WITH_NEW }, table: noRowTable });
  add(
    'CONTROL 1: a page route with no row is reported',
    only(noRow, 'missing-row') &&
      noRow.findings[0]?.message.includes('/account/dashboard') === true,
    kinds(noRow)
  );
  const stale = runFixture({
    files: { 'router.tsx': WITH_NEW },
    table: { ...FIX_TABLE, '/account/gone': { doc: 'manage', summaryKey: 'dashboard' } },
  });
  add(
    'CONTROL 2: a row for a route that does not exist is reported',
    only(stale, 'stale-row'),
    kinds(stale)
  );
  const noEn = runFixture({
    files: { 'router.tsx': WITH_NEW },
    table: { ...FIX_TABLE, '/account/dashboard': { doc: 'nowhere', summaryKey: 'dashboard' } },
  });
  add('CONTROL 3: a doc missing in en is reported', only(noEn, 'missing-en-doc'), kinds(noEn));
  const noDe = runFixture({
    files: { 'router.tsx': WITH_NEW },
    docs: { ...DOCS, manage: { locales: ['en', 'ja'], anchors: ['bare'] } },
  });
  add(
    'CONTROL 4: a doc missing in one locale is reported, naming the locale',
    only(noDe, 'missing-locale-doc') && noDe.findings[0]?.message.includes(': de') === true,
    kinds(noDe)
  );
  const anchor = runFixture({
    files: { 'router.tsx': WITH_NEW },
    table: {
      ...FIX_TABLE,
      '/account/login': { doc: 'security', anchor: 'nope', summaryKey: 'login' },
    },
  });
  add(
    'CONTROL 5: an anchor that is not an English heading id is reported',
    only(anchor, 'bad-anchor'),
    kinds(anchor)
  );
  const summary = runFixture({
    files: { 'router.tsx': WITH_NEW },
    summaries: ['login', 'bare', 'tokens', 'settings', 'fresh'],
  });
  add(
    'CONTROL 6: a summary key missing from en pageDocs.json is reported',
    only(summary, 'missing-summary'),
    kinds(summary)
  );
  const bare = runFixture({
    files: { 'router.tsx': WITH_NEW, 'pages/Home.tsx': 'export function Home() { return <p />; }' },
  });
  add(
    'CONTROL 7: a page whose element renders no PageHeader is reported',
    only(bare, 'no-header') &&
      bare.findings.some((f) => f.message.startsWith('/account/dashboard')),
    kinds(bare)
  );
  const ownHeader = runFixture({
    files: {
      'router.tsx': WITH_NEW,
      'pages/Home.tsx': 'export function Home() { return <h1><PageDocsLink /></h1>; }',
    },
  });
  add(
    'CONTROL 7d: a page drawing the pill with <PageDocsLink /> in its own header is not reported',
    !ownHeader.findings.some((f) => f.message.startsWith('/account/dashboard')),
    kinds(ownHeader)
  );
  const tabBare = runFixture({
    files: {
      'router.tsx': WITH_NEW,
      'pages/ApiTokens.tsx': 'export function ApiTokens() { return <p />; }',
    },
  });
  add(
    'CONTROL 7b: a settings route whose tab page renders no PageHeader is reported',
    only(tabBare, 'no-header') &&
      tabBare.findings[0]?.message.startsWith('/account/api-tokens') === true,
    kinds(tabBare)
  );
  const unscoped = runFixture({
    files: {
      'router.tsx': WITH_NEW,
      'components/settings/SettingsTabContent.tsx': `import { ApiTokens } from '../../pages/ApiTokens';\nconst PAGES = {\n  tokens: () => <ApiTokens />,\n};\nexport function SettingsTabContent({ slug }) { return PAGES[slug](); }`,
    },
  });
  add(
    'CONTROL 7c: settings tabs not wrapped in PageDocsScope report every settings route',
    only(unscoped, 'no-header') && unscoped.findings.length === 2,
    unscoped.findings
  );
  const condLink = runFixture({
    files: {
      'router.tsx': WITH_NEW,
      'components/ui.tsx':
        'export function PageHeader({ title, docs }) { return <div><h1>{title}</h1>{docs && <PageDocsLink />}</div>; }',
    },
  });
  add(
    'CONTROL 8: PageHeader rendering PageDocsLink only under a condition is reported',
    only(condLink, 'header-without-link') &&
      condLink.findings[0]?.message.includes('under a condition') === true,
    condLink.findings
  );
  const noLink = runFixture({
    files: {
      'router.tsx': WITH_NEW,
      'components/ui.tsx': 'export function PageHeader({ title }) { return <h1>{title}</h1>; }',
    },
  });
  add(
    'CONTROL 8b: PageHeader without PageDocsLink is reported',
    only(noLink, 'header-without-link'),
    kinds(noLink)
  );
  add(
    'CONTROL 9: one exemption above the ceiling is reported and says not to add it',
    ceilingProblems(5, 4, 'ex.json')[0]?.message.includes('Do not add it') === true,
    ceilingProblems(5, 4, 'ex.json')
  );
  add(
    'CONTROL 9b: one exemption below the ceiling fails until CEILING is lowered',
    ceilingProblems(3, 4, 'ex.json')[0]?.message.includes('Lower CEILING') === true,
    ''
  );
  add('SILENT: a count at the ceiling passes', ceilingProblems(4, 4, 'ex.json').length === 0, '');

  // Exemption life.
  const paidHeader = runFixture({
    files: {
      'router.tsx': WITH_NEW,
      'pages/Bare.tsx': 'export function Bare() { return <PageHeader title="b" />; }',
    },
  });
  add(
    'CONTROL: a no-header entry for a page that renders PageHeader now is STALE',
    paidHeader.findings.some((f) => f.message.includes('STALE no-header /account/bare')),
    paidHeader.findings
  );
  const paidDoc = runFixture({
    files: { 'router.tsx': WITH_NEW },
    docs: { ...DOCS, fresh: { locales: LOCALES, anchors: [] } },
  });
  add(
    'CONTROL: a pending-doc entry for a doc in every locale is STALE',
    paidDoc.findings.some((f) => f.message.includes('STALE pending-doc fresh')),
    paidDoc.findings
  );
  const enLanded = runFixture({
    files: { 'router.tsx': WITH_NEW },
    table: { ...FIX_TABLE, '/account/new': { doc: 'fresh', anchor: 'nope', summaryKey: 'fresh' } },
    docs: { ...DOCS, fresh: { locales: ['en'], anchors: ['real'] } },
  });
  add(
    'CONTROL: a pending-doc excuses missing locale files but not a wrong anchor once English exists',
    only(enLanded, 'bad-anchor'),
    enLanded.findings
  );
  const noRedirectEx = runFixture({
    files: { 'router.tsx': WITH_NEW },
    entries: FIX_ENTRIES.filter((e) => e.kind !== 'redirect'),
  });
  add(
    'CONTROL: a redirect route without its exemption is a missing row',
    only(noRedirectEx, 'missing-row') &&
      noRedirectEx.findings[0]?.message.startsWith('/account/old') === true,
    noRedirectEx.findings
  );
  const wrongKind = runFixture({
    files: { 'router.tsx': WITH_NEW },
    entries: [...FIX_ENTRIES, { route: '/account/dashboard', kind: 'redirect', reason: R }],
  });
  add(
    'CONTROL: kind redirect on a route that is not <Navigate> fails',
    wrongKind.findings.some((f) => f.message.includes('is kind redirect')),
    wrongKind.findings
  );
  const ghost = runFixture({
    files: { 'router.tsx': WITH_NEW },
    entries: [...FIX_ENTRIES, { route: '/account/gone', kind: 'no-header', box: 'H1', reason: R }],
  });
  add(
    'CONTROL: an exemption for a route that does not exist fails',
    ghost.findings.some((f) => f.message.includes('/account/gone is not a route')),
    ghost.findings
  );
  const shape = readExemptions(
    {
      entries: [
        { route: '/account/a', kind: 'redirect', reason: 'too short' },
        { route: '/account/b', kind: 'debt', reason: R },
        { route: '/account/c', kind: 'no-header', reason: R },
        { route: '/account/d', kind: 'pending-doc', box: 'D1', reason: R },
        { route: '/account/e', kind: 'redirect', reason: R },
        { route: '/account/e', kind: 'redirect', reason: R },
      ],
    },
    'ex.json'
  );
  add(
    'CONTROL: a short reason, an unknown kind, debt without a box, a pending-doc with a route and a duplicate each fail',
    shape.problems.length === 5 && shape.entries.length === 1,
    shape
  );
  add(
    'SILENT: nav-config tab parsing reads a template route, SETTINGS_PATH and skips null',
    JSON.stringify([
      ...settingsRoutes(
        "tab('account', 'a', U, SETTINGS_PATH)\ntab('tokens', 'b', K, `${A}/api-tokens`)\ntab('language', 'c', L, null)"
      ),
    ]) ===
      JSON.stringify([
        ['/account/settings', 'account'],
        ['/account/api-tokens', 'tokens'],
      ]),
    ''
  );
  add('CONTROL: nothing scanned is vacuous', isVacuous(0, 0, 0, 0), '');
  add(
    'SILENT: at the floors is not vacuous',
    !isVacuous(MIN_PAGES, MIN_ROWS, MIN_LOCALES, MIN_HEADERS),
    ''
  );
  return out;
}

// ---------------------------------------------------------------- main

async function main(): Promise<void> {
  requireControls('account-page-docs controls', controls);
  if (foldedControl(() => import('../__tests__/check-account-page-docs.control.ts'))) return;

  const webSrc = submodulePath('private/account/web/src');
  if (
    !requireSubmodule('account portal page docs', [
      path.join(webSrc, ROUTER),
      path.join(webSrc, TABLE),
    ])
  )
    process.exit(0);

  const www = path.resolve(
    process.env.ACCOUNT_PAGE_DOCS_WWW ?? path.join(REPO_ROOT, 'packages/www')
  );
  const content = path.resolve(
    process.env.ACCOUNT_PAGE_DOCS_CONTENT ?? path.join(www, 'src/content/docs')
  );
  const exFile = process.env.ACCOUNT_PAGE_DOCS_EXEMPTIONS
    ? path.resolve(process.env.ACCOUNT_PAGE_DOCS_EXEMPTIONS)
    : path.join(REPO_ROOT, '.ci/config/account-page-docs.json');
  const exRel = path.relative(REPO_ROOT, exFile);
  if (!fs.existsSync(exFile)) {
    console.error(
      `${RED}✗${NC} ${exRel} is missing; it must exist, even with no entries ({ "entries": [] }).`
    );
    process.exit(1);
  }
  const { problems: shapeProblems, entries } = readExemptions(
    JSON.parse(fs.readFileSync(exFile, 'utf8')),
    exRel
  );

  const tableMod = (await import(pathToFileURL(path.join(webSrc, TABLE)).href)) as {
    PAGE_DOCS?: Record<string, PageDoc>;
  };
  if (!tableMod.PAGE_DOCS || typeof tableMod.PAGE_DOCS !== 'object') {
    console.error(`${RED}✗${NC} web/src/${TABLE} exports no PAGE_DOCS table.`);
    process.exit(1);
  }
  const summaries = JSON.parse(fs.readFileSync(path.join(webSrc, SUMMARIES), 'utf8')) as Record<
    string,
    unknown
  >;
  const plugin = (await import(
    pathToFileURL(path.join(www, 'src/plugins/heading-anchors.mjs')).href
  )) as {
    englishAnchorsFor: (collection: string, filename: string) => { id: string }[];
  };
  const locales = fs
    .readdirSync(content)
    .filter(
      (d) =>
        (localesOn('docs') as readonly string[]).includes(d) &&
        fs.statSync(path.join(content, d)).isDirectory()
    )
    .sort();
  // A page that a language shows in English on purpose stands at its address all the same.
  const docExists = (l: string, d: string): boolean =>
    (l !== 'en' && helpStaysEnglish(d, l) && docExists('en', d)) ||
    fs.existsSync(path.join(content, l, `${d}.md`)) ||
    fs.existsSync(path.join(content, l, `${d}.mdx`));
  const anchorsOf = (d: string): string[] | null => {
    const ext = fs.existsSync(path.join(www, 'src/content/docs/en', `${d}.md`))
      ? '.md'
      : fs.existsSync(path.join(www, 'src/content/docs/en', `${d}.mdx`))
        ? '.mdx'
        : null;
    return ext ? plugin.englishAnchorsFor('docs', `${d}${ext}`).map((a) => a.id) : null;
  };

  const project = new Project((rel) => {
    const f = path.join(webSrc, rel);
    return fs.existsSync(f) && fs.statSync(f).isFile() ? fs.readFileSync(f, 'utf8') : null;
  });
  const routes = parseRoutes(project, ROUTER).routes;
  const table = tableMod.PAGE_DOCS;
  const verdict = judge({
    project,
    routes,
    table,
    summaryKeys: new Set(Object.keys(summaries)),
    locales,
    docExists,
    anchorsOf,
    entries,
    file: exRel,
  });
  const rows = Object.keys(table).length;
  if (isVacuous(verdict.pages, rows, locales.length, verdict.headers)) {
    console.error(
      `${RED}✗${NC} VACUOUS: ${verdict.pages} page route(s), ${rows} row(s), ${locales.length} locale(s), ${verdict.headers} header(s); floors ${MIN_PAGES}, ${MIN_ROWS}, ${MIN_LOCALES}, ${MIN_HEADERS}. The gate is not seeing the portal, so its green would mean nothing.`
    );
    process.exit(1);
  }
  for (const e of verdict.exempted)
    console.log(
      `${YELLOW}!${NC} exempt (${e.kind}${e.box ? `, ${e.box}` : ''}): ${e.route ?? e.doc}`
    );

  const findings = [
    ...shapeProblems,
    ...ceilingProblems(entries.length, CEILING, exRel),
    ...verdict.findings,
  ];
  const shape = `${verdict.pages} page route(s), ${rows} row(s), ${verdict.headers} drawing the docs link, ${locales.length} locale(s), ${verdict.exempted.length} exempt (${verdict.exempted.filter((e) => DEBT.includes(e.kind)).length} of them debt).`;
  if (findings.length > 0) {
    console.error(`${RED}✗${NC} ${findings.length} account page docs finding(s):`);
    for (const f of findings) console.error(`    [${f.kind}] ${f.message}`);
    console.error(
      '  Fix: every routed page gets a row in private/account/web/src/lib/page-docs.ts, a doc in packages/www/src/content/docs/<lang>/ for all locales, a summary in en/pageDocs.json and a PageHeader.'
    );
    console.error(`  (${shape})`);
    process.exit(1);
  }
  console.log(`${GREEN}✓${NC} every account page links its docs: ${shape}`);
}

if (isEntryPoint(import.meta.filename)) {
  main().catch((e: unknown) => {
    console.error(
      `${RED}✗${NC} check-account-page-docs crashed: ${e instanceof Error ? e.message : String(e)}`
    );
    process.exit(1);
  });
}
