#!/usr/bin/env tsx
/**
 * Control harness for check-account-page-reachability.ts, through its REAL invocation on a mirror of the portal.
 *
 * A CONTROL OF THE CONTROL comes first: the gate must PASS on the unplanted mirror. Without it, a mirror that is
 * merely broken (a bad copy, a missing file) would make every plant "fire" and prove nothing about the gate.
 *
 * Then three plants, each in a fresh mirror, each required to go red NAMING the planted route:
 *   1. an orphan route added to router.tsx that nothing links;
 *   2. the rotate-key entry dropped from lib/nav-config.ts, which hides the wizard again (the operator's
 *      2026-11-29 case: a page only its URL opened);
 *   3. an exemption file with one entry too many (the shrink-only ceiling).
 *
 * The plants go into a mirror under the OS temp dir, never into the real tree: the gate reads private/account
 * through the shared SUBMODULE_PRESENCE_ROOT seam and the exemption file through
 * ACCOUNT_PAGE_REACHABILITY_EXEMPTIONS.
 *
 * Run: npx tsx scripts/__tests__/check-account-page-reachability.control.ts
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { closure, LOOKUP_TABLE_FILES, type Project } from '../gates/lib/page-reachability.js';
import { GREEN, NC, RED } from '../lib/console.js';
import { REPO_ROOT } from '../lib/repo-root.js';

const GATE = 'scripts/gates/check-account-page-reachability.ts';
const WEB_SRC = path.join(REPO_ROOT, 'private/account/web/src');
const EXEMPTIONS = path.join(REPO_ROOT, '.ci/config/account-page-reachability.json');

interface Run {
  rc: number | null;
  out: string;
}

function mirror(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'page-reach-'));
  const dst = path.join(root, 'private/account/web/src');
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(WEB_SRC, dst, {
    recursive: true,
    filter: (src) =>
      !src.includes(`${path.sep}node_modules`) && !/\.(png|jpe?g|webp|svg|woff2?)$/.test(src),
  });
  return root;
}

/** One real gate run on a mirror. Async, so the four runs overlap and the harness stays inside the fast tier. */
function gate(root: string, exemptions = EXEMPTIONS): Promise<Run> {
  return new Promise((resolve) => {
    const child = spawn('npx', ['tsx', GATE], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        SUBMODULE_PRESENCE_ROOT: root,
        ACCOUNT_PAGE_REACHABILITY_EXEMPTIONS: exemptions,
        FORCE_COLOR: '0',
        CI: 'true',
      },
    });
    let out = '';
    child.stdout.on('data', (d: Buffer) => {
      out += d.toString();
    });
    child.stderr.on('data', (d: Buffer) => {
      out += d.toString();
    });
    const timer = setTimeout(() => child.kill('SIGKILL'), 300_000);
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ rc: null, out: `${out}${String(e)}` });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ rc: code, out });
    });
  });
}

/** Replace exactly one occurrence, or throw: a plant that silently matches nothing is a control that cannot fire. */
function plant(file: string, find: string, replace: string): void {
  const text = fs.readFileSync(file, 'utf8');
  const n = text.split(find).length - 1;
  if (n !== 1)
    throw new Error(
      `plant anchor found ${n} time(s) in ${file}: ${JSON.stringify(find.slice(0, 60))}`
    );
  fs.writeFileSync(file, text.replace(find, replace));
}

let failures = 0;
let passed = 0;
function check(name: string, ok: boolean, r: Run): void {
  if (ok) {
    passed++;
    console.log(`  ${GREEN}PASS${NC}  ${name}`);
    return;
  }
  failures++;
  console.error(`  ${RED}FAIL${NC}  ${name} (rc=${r.rc})`);
  console.error(
    r.out
      .split('\n')
      .slice(-25)
      .map((l) => `        ${l}`)
      .join('\n')
  );
}

/**
 * closure() prunes the named lookup tables WITH their subtree: a module only they import drops out of the
 * closure, and an ordinary shared helper with the same shape stays in (so the pruning is the two named files only).
 */
function pruningControls(lookupTables: Iterable<string> = LOOKUP_TABLE_FILES): string | undefined {
  const tables = [...lookupTables];
  if (tables.length === 0) {
    return 'LOOKUP_TABLE_FILES is empty; the pruning controls would pass vacuously.';
  }
  const deps: Record<string, string[]> = {
    'a.tsx': [...tables, 'lib/helper.ts', 'b.tsx'],
    'lib/helper.ts': ['only-via-helper.tsx'],
    'b.tsx': [],
    'only-via-helper.tsx': [],
  };
  for (const [i, table] of tables.entries()) {
    deps[table] = [`only-via-table-${i}.tsx`];
    deps[`only-via-table-${i}.tsx`] = [];
  }
  const project = {
    module: (f: string) => (f in deps ? { deps: deps[f] } : undefined),
  } as unknown as Project;
  const reached = closure(project, 'a.tsx', new Set());
  const none: Run = { rc: null, out: JSON.stringify(reached) };
  for (const [i, table] of tables.entries()) {
    check(
      `CONTROL: lookup table ${table} and the modules only it imports are pruned from a route closure`,
      !reached.includes(table) && !reached.includes(`only-via-table-${i}.tsx`),
      none
    );
  }
  check(
    'CONTROL: an ordinary shared helper and its imports stay in the closure',
    reached.includes('lib/helper.ts') && reached.includes('only-via-helper.tsx'),
    none
  );
  return undefined;
}

async function main(): Promise<void> {
  const before = passed;
  const empty = pruningControls([]);
  check(
    'CONTROL: an empty lookup-table list is refused by name and registers no pruning check',
    empty !== undefined && empty.includes('LOOKUP_TABLE_FILES is empty') && passed === before,
    { rc: null, out: String(empty) }
  );
  const refused = pruningControls();
  if (refused !== undefined) {
    console.error(`${RED}\u2717${NC} ${refused}`);
    process.exit(1);
  }
  if (!fs.existsSync(path.join(WEB_SRC, 'router.tsx'))) {
    console.error(
      `${RED}✗${NC} ${WEB_SRC}/router.tsx is missing; the control cannot run (git submodule update --init private/account).`
    );
    process.exit(1);
  }
  const roots: string[] = [];
  try {
    const clean = mirror();
    const orphan = mirror();
    const hidden = mirror();
    roots.push(clean, orphan, hidden);
    plant(
      path.join(orphan, 'private/account/web/src/router.tsx'),
      "{ path: 'machines', element: <Machines /> },",
      "{ path: 'machines', element: <Machines /> },\n      { path: 'zz-orphan-probe', element: <Machines /> },"
    );
    // The link itself goes, not just its label: the isolation page has no menu entry, only the config storage
    // overview's action link, and the rotate-key wizard stays reachable through that page's own link.
    plant(
      path.join(hidden, 'private/account/web/src/pages/ConfigStorage.tsx'),
      `            <Link
              to="/account/config-storage/isolation"
              className="inline-flex items-center justify-center rounded-md border bg-background px-3 py-2 text-sm font-medium hover:bg-accent"
              data-testid="overview-isolation"
            >
              {t('isolationTitle')}
            </Link>
`,
      ''
    );
    const ex = JSON.parse(fs.readFileSync(EXEMPTIONS, 'utf8')) as { entries: unknown[] };
    ex.entries.push({
      route: '/account/eval-licenses',
      kind: 'entry',
      reason: 'a probe entry that grows the list past its ceiling on purpose',
    });
    const exFile = path.join(clean, 'exemptions-grown.json');
    fs.writeFileSync(exFile, JSON.stringify(ex));

    const [base, r1, r2, r3] = await Promise.all([
      gate(clean),
      gate(orphan),
      gate(hidden),
      gate(clean, exFile),
    ]);
    check('CONTROL OF THE CONTROL: the gate passes on the unplanted mirror', base.rc === 0, base);
    check(
      'PLANT: an orphan route goes red and is named',
      r1.rc === 1 && r1.out.includes('/account/zz-orphan-probe'),
      r1
    );
    check(
      'PLANT: dropping the overview link to team isolation hides that page again, and it is named',
      r2.rc === 1 && r2.out.includes('/account/config-storage/isolation'),
      r2
    );
    check(
      'PLANT: one exemption above the ceiling goes red and says not to add it',
      r3.rc === 1 && r3.out.includes('Do not add it to the exemption file'),
      r3
    );
  } finally {
    for (const r of roots) fs.rmSync(r, { recursive: true, force: true });
  }
  if (failures > 0) {
    console.error(
      `${RED}✗${NC} ${failures}/${failures + passed} page-reachability control(s) failed`
    );
    process.exit(1);
  }
  console.log(`${GREEN}✓${NC} ${passed} page-reachability controls passed`);
}

main().catch((e: unknown) => {
  console.error(
    `${RED}✗${NC} page-reachability control harness crashed: ${e instanceof Error ? e.message : String(e)}`
  );
  process.exit(1);
});
