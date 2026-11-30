#!/usr/bin/env tsx
/**
 * Control harness for check-vocabulary-parity.ts, through its REAL invocation on fixture repositories.
 *
 * Each fixture is a scratch git repository holding the files the gate reads: one file per scan root, every file
 * the debt file lists (so the real debt file judges it), the CLI contract, and two submodule repositories, the
 * account one carrying the real lib/nav-config.ts with its two sibling modules and one applied migration (so the
 * exclusion still matches a file). The gate reads the fixture through VOCABULARY_PARITY_ROOT and the shared
 * SUBMODULE_PRESENCE_ROOT seam, and lists it with its own `git ls-files`, so a plant is found the way a real file is.
 *
 * A CONTROL OF THE CONTROL comes first: the gate must PASS on the unplanted fixture. Without it, a fixture that is
 * merely broken would make every plant "fire" and prove nothing about the gate. Then four plants, each in a fresh
 * fixture, each required to go red NAMING the plant:
 *   1. a nav item added to the customer sidebar with no row in the noun table;
 *   2. a tracked doc that tells the reader to run `rdc subscription login`;
 *   3. a `subscription login` command added to the CLI contract;
 *   4. a debt-listed file whose hits were renamed, so its entry is STALE until drained.
 *
 * Run: npx tsx scripts/__tests__/check-vocabulary-parity.control.ts
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import {
  CONTRACT_REL,
  DEBT_REL,
  EXCLUDED,
  findRetired,
  isExcluded,
  NAV_REL,
  NOT_SCANNED_UNDER_ROOTS,
  SCAN_ROOTS,
  SUBMODULE_ROOTS,
} from '../gates/check-vocabulary-parity.ts';
import { GREEN, NC, RED } from '../lib/console.js';
import { refuseIfEmpty } from '../lib/controls.js';
import { REPO_ROOT } from '../lib/repo-root.js';

const GATE = 'scripts/gates/check-vocabulary-parity.ts';
const NAV_SIBLINGS = ['console-routes.ts', 'resource-pages.ts'];

interface Run {
  rc: number | null;
  out: string;
}

function git(dir: string, ...args: string[]): string {
  const r = spawnSync('git', ['-C', dir, ...args], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} in ${dir}: ${r.stderr.trim()}`);
  return r.stdout;
}

const tracked = (dir: string): string[] =>
  refuseIfEmpty(
    git(dir, 'ls-files', '-z').split('\0').filter(Boolean),
    `git ls-files in ${dir}`,
    'an empty listing would build a fixture of nothing; check that the checkout (and its submodules) is populated'
  );

function copy(rel: string, root: string): void {
  const dst = path.join(root, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, rel), dst);
}

/** The files every fixture holds, computed once from the real tree. */
function fixtureFiles(): { console: string[]; submodules: Map<string, string[]> } {
  const debt = (
    JSON.parse(fs.readFileSync(path.join(REPO_ROOT, DEBT_REL), 'utf8')) as {
      entries: { path: string }[];
    }
  ).entries.map((e) => e.path);
  const all = tracked(REPO_ROOT);
  const listed = new Set(debt);
  const out = new Set<string>([
    CONTRACT_REL,
    DEBT_REL,
    ...debt.filter((p) => !p.startsWith('private/')),
  ]);
  for (const r of SCAN_ROOTS) {
    if ([...out].some((f) => f === r || f.startsWith(r))) continue;
    const sample = all.find(
      (f) =>
        (f === r || f.startsWith(r)) &&
        !NOT_SCANNED_UNDER_ROOTS.some((x) => f.startsWith(x.prefix)) &&
        fs.lstatSync(path.join(REPO_ROOT, f)).isFile() &&
        !listed.has(f) &&
        findRetired(fs.readFileSync(path.join(REPO_ROOT, f), 'utf8')).length === 0
    );
    if (!sample) throw new Error(`no clean sample file under scan root ${r}`);
    out.add(sample);
  }
  for (const x of EXCLUDED.filter(
    (e) => !SUBMODULE_ROOTS.some((sm) => e.prefix.startsWith(`${sm}/`))
  )) {
    const one = all.find(
      (f) => isExcluded(f, [x]) && fs.lstatSync(path.join(REPO_ROOT, f)).isFile()
    );
    if (one) out.add(one);
  }
  const submodules = new Map<string, string[]>();
  for (const sm of SUBMODULE_ROOTS) {
    const files = debt.filter((p) => p.startsWith(`${sm}/`));
    if (sm === 'private/account') {
      const lib = path.dirname(NAV_REL);
      files.push(NAV_REL, ...NAV_SIBLINGS.map((f) => `${lib}/${f}`));
    }
    for (const x of EXCLUDED.filter((e) => e.prefix.startsWith(`${sm}/`))) {
      const one = tracked(path.join(REPO_ROOT, sm)).find((f) => isExcluded(`${sm}/${f}`, [x]));
      if (one) files.push(`${sm}/${one}`);
    }
    if (files.length === 0) files.push(`${sm}/${tracked(path.join(REPO_ROOT, sm))[0]}`);
    submodules.set(sm, [...new Set(files)]);
  }
  return { console: [...out], submodules };
}

function fixture(files: ReturnType<typeof fixtureFiles>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vocab-parity-'));
  git(root, 'init', '-q');
  for (const f of files.console) copy(f, root);
  for (const [sm, list] of files.submodules) {
    fs.mkdirSync(path.join(root, sm), { recursive: true });
    git(path.join(root, sm), 'init', '-q');
    for (const f of list) copy(f, root);
    git(path.join(root, sm), 'add', '-A');
  }
  git(root, 'add', '--', ...files.console);
  return root;
}

/** One real gate run on a fixture. Async, so the runs overlap. */
function gate(root: string): Promise<Run> {
  return new Promise((resolve) => {
    const child = spawn('npx', ['tsx', GATE], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        VOCABULARY_PARITY_ROOT: root,
        SUBMODULE_PRESENCE_ROOT: root,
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
  // tree-write: safe file is joined onto a fixture root; every fixture root is a mkdtemp directory fixture() made under os.tmpdir()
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

async function main(): Promise<void> {
  if (!fs.existsSync(path.join(REPO_ROOT, NAV_REL))) {
    console.error(
      `${RED}✗${NC} ${NAV_REL} is missing; the control cannot run (git submodule update --init private/account).`
    );
    process.exit(1);
  }
  const files = fixtureFiles();
  const roots: string[] = [];
  try {
    const [clean, nav, doc, contract, stale] = Array.from({ length: 5 }, () => fixture(files));
    roots.push(clean, nav, doc, contract, stale);

    plant(
      path.join(nav, NAV_REL),
      "item('dashboard', `${A}/dashboard`, LayoutDashboard),",
      "item('dashboard', `${A}/dashboard`, LayoutDashboard),\n        item('zzPlantedProbe', `${A}/zz-planted-probe`, Server),"
    );

    const probe = 'docs/zz-planted-probe.md';
    // tree-write: safe doc is a fixture root; every fixture root is a mkdtemp directory fixture() made under os.tmpdir()
    fs.mkdirSync(path.join(doc, 'docs'), { recursive: true });
    // tree-write: safe doc is a fixture root; every fixture root is a mkdtemp directory fixture() made under os.tmpdir()
    fs.writeFileSync(
      path.join(doc, probe),
      '# Probe\n\nSign in first:\n\n```bash\nrdc subscription login\n```\n'
    );
    git(doc, 'add', '--', probe);

    const cAbs = path.join(contract, CONTRACT_REL);
    const c = JSON.parse(fs.readFileSync(cAbs, 'utf8')) as { commands: Record<string, unknown>[] };
    c.commands.push({
      ...c.commands[0],
      path: ['subscription', 'login'],
      pathKey: 'subscription login',
    });
    // tree-write: safe cAbs is under the contract fixture root; every fixture root is a mkdtemp directory fixture() made under os.tmpdir()
    fs.writeFileSync(cAbs, JSON.stringify(c));

    // The first console file the debt lists, with every retired command in it renamed.
    const debt = (
      JSON.parse(fs.readFileSync(path.join(REPO_ROOT, DEBT_REL), 'utf8')) as {
        entries: { path: string }[];
      }
    ).entries;
    const target = debt.find((e) => !e.path.startsWith('private/'))?.path;
    if (target) {
      const abs = path.join(stale, target);
      // tree-write: safe abs is under the stale fixture root; every fixture root is a mkdtemp directory fixture() made under os.tmpdir()
      fs.writeFileSync(
        abs,
        fs
          .readFileSync(abs, 'utf8')
          .replace(/\brdc\b/g, 'zzrdc')
          .replace(/["'](subscription|config|machine|server|repo)["']\s*,/g, '"zz",')
      );
    }

    const [base, r1, r2, r3, r4] = await Promise.all([
      gate(clean),
      gate(nav),
      gate(doc),
      gate(contract),
      gate(stale),
    ]);
    check(
      'CONTROL OF THE CONTROL: the gate passes on the unplanted fixture',
      base.rc === 0 && base.out.includes('vocabulary parity:'),
      base
    );
    check(
      'PLANT: a nav item with no row goes red and is named',
      r1.rc === 1 && r1.out.includes('`zzPlantedProbe`'),
      r1
    );
    check(
      'PLANT: a doc naming `rdc subscription login` goes red, naming the file, the line and the new command',
      r2.rc === 1 && r2.out.includes(`${probe}:6:`) && r2.out.includes('rdc auth login'),
      r2
    );
    check(
      'PLANT: a `subscription login` command in the CLI contract goes red as a reserved path',
      r3.rc === 1 && r3.out.includes('a command at `rdc subscription login`, a reserved path'),
      r3
    );
    if (target)
      check(
        'PLANT: a debt-listed file whose hits were renamed is STALE until drained',
        r4.rc === 1 && r4.out.includes('STALE') && r4.out.includes(target),
        r4
      );
    else
      console.log(
        '  (no console file in the debt file: the STALE plant has nothing to rename; its pure control still runs)'
      );
  } finally {
    // tree-write: safe roots holds only fixture() results; every fixture root is a mkdtemp directory fixture() made under os.tmpdir()
    for (const r of roots) fs.rmSync(r, { recursive: true, force: true });
  }
  if (failures > 0) {
    console.error(
      `${RED}✗${NC} ${failures}/${failures + passed} vocabulary-parity control(s) failed`
    );
    process.exit(1);
  }
  console.log(`${GREEN}✓${NC} ${passed} vocabulary-parity controls passed`);
}

main().catch((e: unknown) => {
  console.error(
    `${RED}✗${NC} vocabulary-parity control harness crashed: ${e instanceof Error ? e.message : String(e)}`
  );
  process.exit(1);
});
