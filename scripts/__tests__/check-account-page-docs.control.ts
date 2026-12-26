#!/usr/bin/env tsx
/**
 * Control harness for check-account-page-docs.ts, through its REAL invocation on mirrors of the portal.
 *
 * A CONTROL OF THE CONTROL comes first: the gate must PASS on the unplanted mirror. Without it, a mirror that is
 * merely broken (a bad copy, a missing file) would make every plant "fire" and prove nothing about the gate.
 *
 * Then the nine planted defects of agent/plans/PLAN-page-docs.md Design 7, each in its own mirror and each required
 * to go red with its finding class named:
 *   1. a routed page's row deleted from lib/page-docs.ts (missing-row);
 *   2. a row for a route that does not exist (stale-row);
 *   3. a row naming a doc that is not in English (missing-en-doc);
 *   4. a doc file missing in one locale, through a docs-collection mirror (missing-locale-doc);
 *   5. an anchor that is no English heading id (bad-anchor);
 *   6. a summary key missing from en/pageDocs.json (missing-summary);
 *   7. a page whose element no longer renders <PageHeader> (no-header);
 *   8. PageHeader rendering <PageDocsLink> only under a condition (header-without-link);
 *   9. an exemption file one entry above the ceiling (ceiling).
 *
 * The plants go into mirrors under the OS temp dir, never into the real tree: the gate reads private/account
 * through the shared SUBMODULE_PRESENCE_ROOT seam, the docs collection through ACCOUNT_PAGE_DOCS_CONTENT and the
 * exemption file through ACCOUNT_PAGE_DOCS_EXEMPTIONS. ACCOUNT_PAGE_DOCS_WWW passes through from the caller.
 *
 * Run: npx tsx scripts/__tests__/check-account-page-docs.control.ts
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { GREEN, NC, RED } from '../lib/console.js';
import { refuseIfEmpty } from '../lib/controls.js';
import { REPO_ROOT } from '../lib/repo-root.js';

const GATE = 'scripts/gates/check-account-page-docs.ts';
const WEB_SRC = path.join(REPO_ROOT, 'private/account/web/src');
const EXEMPTIONS = path.join(REPO_ROOT, '.ci/config/account-page-docs.json');
const WWW = path.resolve(process.env.ACCOUNT_PAGE_DOCS_WWW ?? path.join(REPO_ROOT, 'packages/www'));
const CONTENT = path.join(WWW, 'src/content/docs');

interface Run {
  rc: number | null;
  out: string;
}

const roots: string[] = [];

function tmp(prefix: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  roots.push(root);
  return root;
}

function mirror(): string {
  const root = tmp('page-docs-');
  const dst = path.join(root, 'private/account/web/src');
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(WEB_SRC, dst, {
    recursive: true,
    filter: (src) =>
      !src.includes(`${path.sep}node_modules`) &&
      !/\.(png|jpe?g|webp|svg|woff2?|mp4|webm)$/.test(src),
  });
  return root;
}

/** A docs collection of symlinks to the real locale dirs, except `locale`, which lacks `file`. */
function contentWithout(locale: string, file: string): string {
  const root = tmp('page-docs-content-');
  const locales = refuseIfEmpty(
    fs.readdirSync(CONTENT),
    CONTENT,
    'the docs collection holds no locale directory, so the missing-locale-file plant would test nothing'
  );
  for (const l of locales) {
    const src = path.join(CONTENT, l);
    if (!fs.statSync(src).isDirectory()) continue;
    if (l !== locale) {
      fs.symlinkSync(src, path.join(root, l));
      continue;
    }
    fs.mkdirSync(path.join(root, l));
    for (const f of fs.readdirSync(src))
      if (f !== file) fs.symlinkSync(path.join(src, f), path.join(root, l, f));
  }
  return root;
}

function gate(root: string, env: Record<string, string> = {}): Promise<Run> {
  return new Promise((resolve) => {
    const child = spawn('npx', ['tsx', GATE], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        SUBMODULE_PRESENCE_ROOT: root,
        ACCOUNT_PAGE_DOCS_EXEMPTIONS: EXEMPTIONS,
        ACCOUNT_PAGE_DOCS_WWW: WWW,
        FORCE_COLOR: '0',
        CI: 'true',
        ...env,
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
function plant(root: string, rel: string, find: string, replace: string): void {
  const file = path.join(root, 'private/account/web/src', rel);
  const text = fs.readFileSync(file, 'utf8');
  const n = text.split(find).length - 1;
  if (n !== 1)
    throw new Error(
      `plant anchor found ${n} time(s) in ${rel}: ${JSON.stringify(find.slice(0, 60))}`
    );
  // tree-write: safe root is always a mirror() result, a mkdtemp directory under os.tmpdir() holding a copied (not symlinked) web/src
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

const DASHBOARD = "  '/account/dashboard': d('portal-inventory', 'dashboard'),\n";

async function main(): Promise<void> {
  if (!fs.existsSync(path.join(WEB_SRC, 'lib/page-docs.ts'))) {
    console.error(
      `${RED}✗${NC} ${WEB_SRC}/lib/page-docs.ts is missing; the control cannot run (git submodule update --init private/account).`
    );
    process.exit(1);
  }
  try {
    const clean = mirror();
    const plants: {
      name: string;
      kind: string;
      needle: string;
      root: string;
      env?: Record<string, string>;
    }[] = [];
    const add = (
      name: string,
      kind: string,
      needle: string,
      edit: ((root: string) => void) | null,
      env?: Record<string, string>
    ) => {
      const root = edit ? mirror() : clean;
      if (edit) edit(root);
      plants.push({ name, kind, needle, root, ...(env ? { env } : {}) });
    };

    add('a routed page with its row deleted', 'missing-row', '/account/dashboard', (r) =>
      plant(r, 'lib/page-docs.ts', DASHBOARD, '')
    );
    add('a row for a route that does not exist', 'stale-row', '/account/zz-gone', (r) =>
      plant(
        r,
        'lib/page-docs.ts',
        DASHBOARD,
        `${DASHBOARD}  '/account/zz-gone': d('quick-start', 'dashboard'),\n`
      )
    );
    add('a row naming a doc missing in English', 'missing-en-doc', 'zz-missing-doc', (r) =>
      plant(
        r,
        'lib/page-docs.ts',
        "d('portal-inventory', 'dashboard')",
        "d('zz-missing-doc', 'dashboard')"
      )
    );
    add('a doc file missing in one locale', 'missing-locale-doc', 'quick-start', null, {
      ACCOUNT_PAGE_DOCS_CONTENT: contentWithout('de', 'quick-start.md'),
    });
    add('an anchor that is no English heading id', 'bad-anchor', 'zz-no-such-heading', (r) =>
      plant(
        r,
        'lib/page-docs.ts',
        "'inviteAccept', 'members-and-roles'",
        "'inviteAccept', 'zz-no-such-heading'"
      )
    );
    add('a summary key missing from en/pageDocs.json', 'missing-summary', 'zzMissingKey', (r) =>
      plant(
        r,
        'lib/page-docs.ts',
        "d('portal-inventory', 'dashboard')",
        "d('account-management', 'zzMissingKey')"
      )
    );
    add('a page whose element renders no PageHeader', 'no-header', '/account/notices', (r) =>
      plant(r, 'pages/Notices.tsx', '<PageHeader', '<PageHeaderGone')
    );
    add(
      'PageHeader rendering PageDocsLink only under a condition',
      'header-without-link',
      'PageHeader',
      (r) => plant(r, 'components/ui.tsx', '<PageDocsLink />', '{title !== "" && <PageDocsLink />}')
    );
    const ex = JSON.parse(fs.readFileSync(EXEMPTIONS, 'utf8')) as { entries: unknown[] };
    ex.entries.push({
      route: '/account/dashboard',
      kind: 'no-header',
      box: 'H1',
      reason: 'a probe entry that grows the list past its ceiling on purpose',
    });
    const grown = path.join(tmp('page-docs-ex-'), 'exemptions-grown.json');
    fs.writeFileSync(grown, JSON.stringify(ex));
    add(
      'an exemption file one entry above the ceiling',
      'ceiling',
      'Do not add it to the exemption file',
      null,
      {
        ACCOUNT_PAGE_DOCS_EXEMPTIONS: grown,
      }
    );

    const [base, ...runs] = await Promise.all([
      gate(clean),
      ...plants.map((p) => gate(p.root, p.env ?? {})),
    ]);
    check(
      'CONTROL OF THE CONTROL: the gate passes on the unplanted mirror',
      base?.rc === 0,
      base as Run
    );
    plants.forEach((p, i) => {
      const r = runs[i] as Run;
      check(
        `PLANT ${i + 1}: ${p.name} goes red as [${p.kind}] naming ${p.needle}`,
        r.rc === 1 && r.out.includes(`[${p.kind}]`) && r.out.includes(p.needle),
        r
      );
    });
  } finally {
    for (const r of roots) fs.rmSync(r, { recursive: true, force: true });
  }
  if (failures > 0) {
    console.error(`${RED}✗${NC} ${failures}/${failures + passed} page-docs control(s) failed`);
    process.exit(1);
  }
  console.log(`${GREEN}✓${NC} ${passed} page-docs controls passed`);
}

main().catch((e: unknown) => {
  for (const r of roots) fs.rmSync(r, { recursive: true, force: true });
  console.error(
    `${RED}✗${NC} page-docs control harness crashed: ${e instanceof Error ? e.message : String(e)}`
  );
  process.exit(1);
});
