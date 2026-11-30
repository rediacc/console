#!/usr/bin/env tsx
/**
 * Every account portal page is reachable by clicking: from the sidebar (or the user menu, the bell, the palette)
 * or from a button or link on another reachable page. A page only a typed URL opens is a hidden page.
 *
 * WHY THIS EXISTS. Operator, 2026-11-29: the config-storage key-slots page worked when its URL was pasted and
 * could not be found again from any other page; there were more like it. The 2026-11-29 survey found eight
 * routes with no menu entry. Five had no click path at all: /account/config-storage/rotate-key, /account/eval-licenses
 * (only an email linked it), /account/admin/contact/submissions, /account/admin/newsletter/subscribers and
 * /account/admin/newsletter/lead-magnets (dropped from the menu with no button left on their overview pages). Three,
 * the key-slots, members and machine-secrets pages, had a click path only as a chain of in-page buttons. The sidebar
 * redesign (PLAN-account-sidebar-redesign) moved every label into lib/nav-config.ts, so nothing compared the
 * route table with the menu any more.
 *
 * THE CONSOLE HUB. Operator ruling 2026-11-30 moved the console resource pages (machines, datastores, clusters,
 * cloud providers, backup strategies) out of the sidebar; the console hub's tiles (pages/console/Console.tsx over
 * CONSOLE_HUB_PAGES in lib/nav-config.ts), the palette and the breadcrumbs open them. A hub tile is a link on a
 * reached page, so the walk credits it with no exemption; the selftest's hub fixture holds that, and its control
 * shows the pages go red when the tiles go.
 *
 * WHAT IT CHECKS. scripts/gates/lib/page-reachability.ts parses router.tsx's createBrowserRouter table and walks
 * the link graph breadth-first from the post-login home (HOME) and from each exempted entry route. A route is
 * a FINDING when no walk reaches it and it has no exemption.
 *
 * THE EXEMPTION FILE is .ci/config/account-page-reachability.json, `{ "entries": [ { route, kind, reason } ] }`,
 * kinds `entry` (an email, the CLI, an OAuth client or a shared link opens it; the reason names the source),
 * `redirect` (the element is <Navigate>) and `fallback` (the `*` catch-all). Every entry is checked for life
 * here: the route must exist, a `redirect` must be a <Navigate> route, a `fallback` must be `*`, and an `entry`
 * that some reached page now links is STALE and fails until deleted. SHRINK-ONLY: CEILING below equals the entry
 * count; a list longer than CEILING fails (link the page instead), and a shorter one fails until CEILING is
 * lowered to match, so the slack cannot be refilled later.
 *
 * WHAT IT CANNOT SEE, said out loud: a link built from an expression the evaluator cannot resolve (a prop, a
 * function result) is counted as unresolved and printed in the success line; it reaches nothing. Any literal
 * under /account counts as a link even when it only feeds a comparison, so the gate over-counts reachability
 * rather than reporting a linked page.
 *
 * Usage:
 *   npx tsx scripts/gates/check-account-page-reachability.ts [--selftest]
 *   ACCOUNT_PAGE_REACHABILITY_EXEMPTIONS=<file>  read another exemption file (the control harness's seam)
 *   SUBMODULE_PRESENCE_ROOT=<dir>                read private/account from a mirror (the shared seam)
 *
 * ---- gate ----
 * step: Account pages reachable from the menu or another page
 * needs: node, submodules
 * lane: quality-account
 * selftest: true
 * why: a portal route that only a typed URL opens is a hidden page; the operator found the config-storage
 *      key-slots page that way on 2026-11-29, with more behind it
 * ---- end gate ----
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { GREEN, NC, RED, YELLOW } from '../lib/console.js';
import { type ControlCase, requireControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import { requireSubmodule, submodulePath } from '../lib/submodule-presence.js';
import {
  matches,
  normaliseLink,
  Project,
  parseRoutes,
  type Reachability,
  type Route,
  reach,
} from './lib/page-reachability.js';
import { foldedControl } from './lib/run-control.js';

/** Where a signed-in user lands (MODE_HOME.customer); the Layout it renders carries every mode's menu. */
export const HOME = '/account/dashboard';
const ROUTER = 'router.tsx';
/** Shrink-only: the number of entries in the exemption file. Lower it as entries go; never raise it to absorb a hidden page. */
export const CEILING = 14;
const KINDS = ['entry', 'redirect', 'fallback'] as const;
type Kind = (typeof KINDS)[number];

export interface Exemption {
  route: string;
  kind: Kind;
  reason: string;
}

// VACUITY FLOORS, measured 2026-11-29 on the fixed tree (121 route nodes, 116 pages, 274 links in 412 files, 112
// pages reached): well below today so a refactor never trips them, far above zero so a parser gone blind cannot pass.
const MIN_ROUTES = 60;
const MIN_LINKS = 100;
const MIN_FILES = 100;
const MIN_REACHED = 50;

export function isVacuous(routes: number, links: number, files: number, reached: number): boolean {
  return routes < MIN_ROUTES || links < MIN_LINKS || files < MIN_FILES || reached < MIN_REACHED;
}

/** Lint the exemption file's shape. Returns the problems and the well-formed entries. */
export function readExemptions(
  raw: unknown,
  file: string
): { problems: string[]; entries: Exemption[] } {
  const problems: string[] = [];
  const entries: Exemption[] = [];
  const list = raw && typeof raw === 'object' ? (raw as { entries?: unknown }).entries : undefined;
  if (!Array.isArray(list))
    return { problems: [`${file}: expected { "entries": [ ... ] }`], entries };
  const seen = new Set<string>();
  for (const [i, e] of list.entries()) {
    const ent = (e && typeof e === 'object' ? e : {}) as Partial<Exemption>;
    const id = `${file} entries[${i}] ${JSON.stringify(ent.route ?? null)}`;
    if (typeof ent.route !== 'string' || !ent.route.startsWith('/')) {
      problems.push(`${id}: needs a "route" that is a full path from the route table`);
      continue;
    }
    if (!KINDS.includes(ent.kind as Kind)) {
      problems.push(`${id}: "kind" must be one of ${KINDS.join(', ')}`);
      continue;
    }
    const reason = typeof ent.reason === 'string' ? ent.reason.trim() : '';
    if (reason.split(/\s+/).length < 8) {
      problems.push(
        `${id}: "reason" must say in a sentence why no click reaches it (and, for an entry, what opens it)`
      );
      continue;
    }
    if (seen.has(ent.route)) {
      problems.push(`${id}: duplicate route`);
      continue;
    }
    seen.add(ent.route);
    entries.push({ route: ent.route, kind: ent.kind as Kind, reason });
  }
  return { problems, entries };
}

/** The shrink-only ratchet on the entry count. */
export function ceilingProblems(count: number, ceiling: number, file: string): string[] {
  if (count > ceiling)
    return [
      `${file} holds ${count} entries, above the ceiling of ${ceiling}. The list is shrink-only: link the new page from lib/nav-config.ts or a button on its parent page. Do not add it to the exemption file.`,
    ];
  if (count < ceiling)
    return [
      `${file} holds ${count} entries and the ceiling is still ${ceiling}. Lower CEILING in scripts/gates/check-account-page-reachability.ts to ${count}, so the freed slots cannot be refilled.`,
    ];
  return [];
}

export interface Verdict {
  /** Unreached, unexempted pages. */
  orphans: Route[];
  /** Exemption problems: a missing route, a wrong kind, a stale entry. */
  problems: string[];
  exempted: { route: Route; entry: Exemption }[];
}

/** Judge the walk against the exemptions. Pure. */
export function judge(
  routes: Route[],
  res: Reachability,
  entries: Exemption[],
  file: string
): Verdict {
  const problems: string[] = [];
  const exempted: Verdict['exempted'] = [];
  const byPath = new Map<string, number[]>();
  routes.forEach((r, i) => {
    if (r.layout) return;
    byPath.set(r.path, [...(byPath.get(r.path) ?? []), i]);
  });
  const covered = new Set<number>();
  for (const e of entries) {
    const idx = byPath.get(e.route) ?? [];
    const first = idx[0];
    if (first === undefined) {
      problems.push(`${file}: ${e.route} is not a route in router.tsx; delete the entry`);
      continue;
    }
    const route = routes[first] as Route;
    if (e.kind === 'redirect' && !idx.every((i) => routes[i]?.redirect)) {
      problems.push(`${file}: ${e.route} is kind redirect but its element is not <Navigate>`);
      continue;
    }
    if (e.kind === 'fallback' && e.route !== '/*') {
      problems.push(`${file}: ${e.route} is kind fallback but only the catch-all "/*" is`);
      continue;
    }
    if (e.kind === 'entry') {
      const link = idx.map((i) => res.inbound.get(i)).find((x) => x !== undefined);
      if (link) {
        problems.push(
          `${file}: STALE entry ${e.route}: ${link} links it now, so no exemption is needed; delete the entry and lower CEILING`
        );
        continue;
      }
    }
    for (const i of idx) covered.add(i);
    exempted.push({ route, entry: e });
  }
  const orphans = routes.filter((r, i) => !r.layout && !res.reached.has(i) && !covered.has(i));
  return { orphans, problems, exempted };
}

/** The seed route indexes: HOME plus every exempted entry route. */
export function seedsFor(routes: Route[], entries: Exemption[]): number[] {
  const want = new Set([HOME, ...entries.filter((e) => e.kind === 'entry').map((e) => e.route)]);
  return routes.flatMap((r, i) => (!r.layout && want.has(r.path) ? [i] : []));
}

// ---------------------------------------------------------------- selftest

function fixtureProject(files: Record<string, string>): Project {
  return new Project((rel) => files[rel] ?? null);
}

const FIX_ROUTER = `
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { Layout } from './Layout';
import { Home } from './pages/Home';
import { Keys } from './pages/Keys';
import { Hidden } from './pages/Hidden';
import { List, Detail } from './pages/Family';
import { Token } from './pages/Token';
import { LIST } from './lib/list';
export const router = createBrowserRouter([
  { path: '/account/token', element: <Token /> },
  {
    path: '/account',
    element: <Layout />,
    children: [
      { path: 'dashboard', element: <Home /> },
      { path: 'store/keys', element: <Keys /> },
      { path: 'hidden', element: <Hidden /> },
      { path: 'old', element: <Navigate to="/account/dashboard" replace /> },
      ...LIST.flatMap((page) => [
        { path: page.slug, element: <List page={page} /> },
        { path: \`\${page.slug}/:name\`, element: <Detail page={page} /> },
      ]),
    ],
  },
  { path: '*', element: <Home /> },
]);
`;

function fixture(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    'router.tsx': FIX_ROUTER,
    'Layout.tsx': `import { NAV } from './lib/nav';\nexport function Layout() { return null; }`,
    'lib/nav.ts': `import { LIST } from './list';\nconst A = '/account';\nexport const NAV = [\`\${A}/dashboard\`, ...LIST.map((p) => \`\${A}/\${p.slug}\`)];`,
    'lib/list.ts': `export const LIST = [{ slug: 'alpha' }, { slug: 'beta' }];`,
    'pages/Home.tsx': `export function Home() { return <a href="/account/store/keys?x=1">k</a>; }`,
    'pages/Keys.tsx': `export function Keys() { return null; }`,
    'pages/Hidden.tsx': `export function Hidden() { return null; }`,
    'pages/Family.tsx': `export function List({ page }) { return <a href={\`/account/\${page.slug}/\${name}\`} />; }\nexport function Detail() { return null; }`,
    'pages/Token.tsx': `export function Token() { return <a href="/account/hidden">h</a>; }`,
    ...overrides,
  };
}

function runFixture(
  files: Record<string, string>,
  entries: Exemption[]
): Verdict & { routes: Route[] } {
  const p = fixtureProject(files);
  const scan = parseRoutes(p, 'router.tsx');
  const res = reach(p, scan, seedsFor(scan.routes, entries));
  return { ...judge(scan.routes, res, entries, 'ex.json'), routes: scan.routes };
}

const R = 'a reason long enough to say why nothing in the portal links here';

function controls(): ControlCase[] {
  const out: ControlCase[] = [];
  const add = (name: string, ok: boolean, detail: unknown) =>
    out.push({ name, ok, detail: JSON.stringify(detail) });
  const paths = (v: Verdict) =>
    v.orphans.map((r) => r.path).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const plain = runFixture(fixture(), []);
  add(
    'CONTROL: a route nothing links fires, as do the redirect and the catch-all without exemptions',
    JSON.stringify(paths(plain)) ===
      JSON.stringify(['/*', '/account/hidden', '/account/old', '/account/token']),
    paths(plain)
  );
  add(
    'SILENT: a menu link through a constant and a .map over a list reaches every family list',
    !paths(plain).some((x) => x.includes('alpha') || x.includes('beta')),
    paths(plain)
  );
  add(
    'SILENT: an element prop bound to the spread record resolves the detail link (page.slug)',
    !paths(plain).some((x) => x.endsWith(':name')),
    paths(plain)
  );
  add(
    'SILENT: a link with a query string reaches its page',
    !paths(plain).includes('/account/store/keys'),
    paths(plain)
  );

  const ex: Exemption[] = [
    { route: '/account/token', kind: 'entry', reason: R },
    { route: '/account/old', kind: 'redirect', reason: R },
    { route: '/*', kind: 'fallback', reason: R },
  ];
  const fixed = runFixture(fixture(), ex);
  add(
    'SILENT: an exempted entry route seeds the walk, so the page it links is reached',
    fixed.orphans.length === 0 && fixed.problems.length === 0,
    fixed
  );

  const unlinked = runFixture(
    fixture({ 'pages/Home.tsx': 'export function Home() { return null; }' }),
    ex
  );
  add(
    'CONTROL: removing the only in-page button to a page turns it into a finding',
    JSON.stringify(paths(unlinked)) === JSON.stringify(['/account/store/keys']),
    paths(unlinked)
  );
  const menuDrop = runFixture(
    fixture({ 'lib/nav.ts': `const A = '/account';\nexport const NAV = [\`\${A}/dashboard\`];` }),
    ex
  );
  add(
    'CONTROL: dropping the menu entries turns the family lists into findings',
    paths(menuDrop).includes('/account/alpha') && paths(menuDrop).includes('/account/beta'),
    paths(menuDrop)
  );

  // The console hub (operator ruling 2026-11-30): resource pages left the menu and are opened by the hub page's
  // tiles, a .map over a list the menu does not render. The walk reads the hub's links like any reached page's.
  const hubFixture = (hubBody: string) =>
    fixture({
      'lib/nav.ts': `const A = '/account';\nexport const NAV = [\`\${A}/dashboard\`];`,
      'lib/hub.ts': `export const HUB = [{ slug: 'alpha' }, { slug: 'beta' }];`,
      'pages/Home.tsx': `import { HUB } from '../lib/hub';\nconst A = '/account';\nexport function Home() { return <>${hubBody}<a href="/account/store/keys" /></>; }`,
    });
  const hub = runFixture(
    hubFixture('{HUB.map((tile) => <a key={tile.slug} href={`${A}/${tile.slug}`} />)}'),
    ex
  );
  add(
    'SILENT: pages only the hub tiles link (a .map over a list the menu omits) are reached',
    hub.orphans.length === 0 && hub.problems.length === 0,
    paths(hub)
  );
  const hubDrop = runFixture(hubFixture(''), ex);
  add(
    'CONTROL: dropping the hub tiles turns the pages they opened into findings',
    paths(hubDrop).includes('/account/alpha') && paths(hubDrop).includes('/account/beta'),
    paths(hubDrop)
  );

  const stale = runFixture(
    fixture({ 'pages/Home.tsx': 'export function Home() { return <a href="/account/token" />; }' }),
    ex
  );
  add(
    'CONTROL: an entry exemption for a route a reached page links is STALE',
    stale.problems.some((x) => x.includes('STALE entry /account/token')),
    stale.problems
  );
  const ghost = runFixture(fixture(), [
    ...ex,
    { route: '/account/gone', kind: 'entry', reason: R },
  ]);
  add(
    'CONTROL: an exemption for a route that does not exist fails',
    ghost.problems.some((x) => x.includes('/account/gone is not a route')),
    ghost.problems
  );
  const wrongKind = runFixture(fixture(), [
    { route: '/account/hidden', kind: 'redirect', reason: R },
    ...ex,
  ]);
  add(
    'CONTROL: kind redirect on a route that is not <Navigate> fails',
    wrongKind.problems.some((x) => x.includes('is kind redirect')),
    wrongKind.problems
  );

  const shape = readExemptions(
    {
      entries: [
        { route: '/account/a', kind: 'entry', reason: 'too short' },
        { route: '/account/b', kind: 'debt', reason: R },
        { route: 'account/c', kind: 'entry', reason: R },
        { route: '/account/d', kind: 'entry', reason: R },
        { route: '/account/d', kind: 'entry', reason: R },
      ],
    },
    'ex.json'
  );
  add(
    'CONTROL: a short reason, an unknown kind, a relative route and a duplicate each fail',
    shape.problems.length === 4 && shape.entries.length === 1,
    shape
  );
  add(
    'CONTROL: one entry above the ceiling fails and says not to add it',
    ceilingProblems(15, 14, 'ex.json')[0]?.includes('Do not add it') === true,
    ceilingProblems(15, 14, 'ex.json')
  );
  add(
    'CONTROL: one entry below the ceiling fails until the ceiling is lowered',
    ceilingProblems(13, 14, 'ex.json')[0]?.includes('Lower CEILING') === true,
    ceilingProblems(13, 14, 'ex.json')
  );
  add('SILENT: a count at the ceiling passes', ceilingProblems(14, 14, 'ex.json').length === 0, '');

  add(
    'SILENT: matching handles params, optional params and a splat',
    matches('/account/a/x', '/account/a/:id') &&
      matches('/account/v', '/account/v/:n?') &&
      matches('/account/v/1', '/account/v/:n?') &&
      matches('/account/c/x/y', '/account/c/*'),
    ''
  );
  add(
    'CONTROL: matching refuses a static mismatch, a too-long link and the bare catch-all',
    !matches('/account/a', '/account/b') &&
      !matches('/account/a/x/y', '/account/a/:id') &&
      !matches('/account/x', '/*'),
    ''
  );
  add(
    'SILENT: a link keeps its path and drops query, hash and a glued suffix expression',
    normaliseLink('/account/x/?a=1') === '/account/x' &&
      normaliseLink('/account/mcp/authorize\u0000') === '/account/mcp/authorize' &&
      normaliseLink('/accounts') === null,
    ''
  );
  add('CONTROL: nothing scanned is vacuous', isVacuous(0, 0, 0, 0), '');
  add(
    'SILENT: at the floors is not vacuous',
    !isVacuous(MIN_ROUTES, MIN_LINKS, MIN_FILES, MIN_REACHED),
    ''
  );
  return out;
}

// ---------------------------------------------------------------- main

function main(): void {
  requireControls('account-page-reachability controls', controls());
  if (foldedControl(() => import('../__tests__/check-account-page-reachability.control.ts')))
    return;

  const webSrc = submodulePath('private/account/web/src');
  if (!requireSubmodule('account portal page reachability', [path.join(webSrc, ROUTER)]))
    process.exit(0);

  const exFile = process.env.ACCOUNT_PAGE_REACHABILITY_EXEMPTIONS
    ? path.resolve(process.env.ACCOUNT_PAGE_REACHABILITY_EXEMPTIONS)
    : path.join(REPO_ROOT, '.ci/config/account-page-reachability.json');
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

  const project = new Project((rel) => {
    const f = path.join(webSrc, rel);
    return fs.existsSync(f) && fs.statSync(f).isFile() ? fs.readFileSync(f, 'utf8') : null;
  });
  const scan = parseRoutes(project, ROUTER);
  const seeds = seedsFor(scan.routes, entries);
  if (!seeds.some((i) => scan.routes[i]?.path === HOME)) {
    console.error(
      `${RED}✗${NC} ${HOME} is not a route in ${ROUTER}, so the walk has no start; update HOME.`
    );
    process.exit(1);
  }
  const res = reach(project, scan, seeds);
  const pages = scan.routes.filter((r) => !r.layout).length;
  if (isVacuous(scan.routes.length, res.linksSeen, res.filesScanned, res.reached.size)) {
    console.error(
      `${RED}✗${NC} VACUOUS: ${scan.routes.length} route node(s), ${res.linksSeen} link(s) in ${res.filesScanned} file(s), ${res.reached.size} page(s) reached; floors ${MIN_ROUTES}, ${MIN_LINKS}, ${MIN_FILES}, ${MIN_REACHED}. The gate is not seeing the portal, so its green would mean nothing.`
    );
    process.exit(1);
  }
  const verdict = judge(scan.routes, res, entries, exRel);
  for (const { route, entry } of verdict.exempted)
    console.log(`${YELLOW}!${NC} exempt (${entry.kind}): ${route.path}`);

  const problems = [
    ...shapeProblems,
    ...ceilingProblems(entries.length, CEILING, exRel),
    ...verdict.problems,
  ];
  const shape = `${pages} page route(s), ${res.reached.size} reached from ${HOME} and ${seeds.length - 1} entry route(s), ${verdict.exempted.length} exempt, ${res.linksSeen} link(s) in ${res.filesScanned} file(s), ${res.unresolved} unresolvable path template(s) not counted.`;
  if (verdict.orphans.length > 0 || problems.length > 0) {
    if (verdict.orphans.length > 0) {
      console.error(
        `${RED}✗${NC} ${verdict.orphans.length} account page(s) no click reaches (only a typed URL opens them):`
      );
      for (const r of verdict.orphans)
        console.error(
          `    ${r.path}  (private/account/web/src/${ROUTER}:${r.line}${r.files.length > 0 ? `, renders ${r.files.join(', ')}` : ''})`
        );
      console.error(
        '  Fix: add the page to NAV in private/account/web/src/lib/nav-config.ts (a group item, or a child of the item it belongs under), or render a <Link> to it on its parent page.'
      );
      console.error(
        `  A page that only an email, the CLI, an OAuth client or a shared link opens goes in ${exRel} as kind "entry" with that source named, and CEILING rises with it in review.`
      );
    }
    for (const p of problems) console.error(`${RED}✗${NC} ${p}`);
    console.error(`  (${shape})`);
    process.exit(1);
  }
  console.log(
    `${GREEN}✓${NC} every account page is reachable from the menu or another page: ${shape}`
  );
}

if (isEntryPoint(import.meta.filename)) main();
