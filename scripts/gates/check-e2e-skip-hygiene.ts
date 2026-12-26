#!/usr/bin/env node
/**
 * Static half of the E2E zero-skip contract (runtime half: run-e2e.sh
 * --fail-on-skip).
 *
 * WHY. The E2E suites are topology-partitioned: worker tests live flat under
 * tests/, and each specialized topology lives in its own subdir (tests/ceph,
 * tests/kube, tests/migrate, tests/ops-lifecycle) with a dedicated
 * playwright.<topology>.config.ts that scopes to it. The BASE
 * playwright.config.ts drives the E2E Workers job and matches `NN-*.test.ts`
 * recursively, so any topology subdir it does NOT list in `testIgnore` gets
 * COLLECTED and then skipped at runtime for lack of that topology — dishonest
 * "skipped" lines that look like coverage but actually run in another job.
 *
 * That is exactly what happened: `testIgnore` excluded ceph but never kube or
 * migrate (added later), so 38 kube/migrate tests were collected-then-skipped
 * in every E2E Workers run. The runtime gate catches it after the fact; this
 * gate makes it impossible to reintroduce: every test-bearing subdir of
 * tests/ MUST be excluded by the base config's testIgnore.
 *
 * CONVENTION ENCODED. A subdirectory of packages/e2e-tests/tests/ that
 * contains *.test.ts files is topology-specific and has its own config; the
 * base config must ignore it. If a subdir is ever meant to run in the base
 * worker job, add it to BASE_ALLOWED below with a reason.
 *
 * SECOND DIRECTION (every test is SELECTED somewhere). The first direction
 * only proves the base config does not collect topology suites. It cannot see
 * the opposite loss: a `*.test.ts` that NO playwright*.config.ts selects, which
 * is never run by anything and still reads as coverage (ops-lifecycle was in
 * exactly that state). So every `*.test.ts` under tests/ must be selected by
 * at least one config (inside its testDir, matched by a testMatch, not caught
 * by that config's testIgnore) or be named in DELIBERATE_OMISSIONS with a
 * reason. The omission list lives in this file, so dropping an entry fails the
 * gate rather than hiding the file.
 *
 * TEST SEAM. E2E_HYGIENE_ROOT overrides the repo root.
 *
 * ---- gate ----
 * step: Check E2E skip hygiene (no collected-then-skipped suites)
 * needs: node
 * lane: quality-content
 * ---- end gate ----
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { envRoot } from '../lib/repo-root.js';

// ANCHORED ON THIS FILE, not on the caller's working directory. This read `process.env.E2E_HYGIENE_ROOT ?? process.cwd()`, which check:ci-gate-cwd-independence did not see: its pattern only matched cwd as the FIRST argument of path.resolve/join, so the commonest shape of its own rule passed. The seam is preserved -- E2E_HYGIENE_ROOT still overrides -- but the default is derived
// from this file's location.
const ROOT = envRoot('E2E_HYGIENE_ROOT');
const E2E = join(ROOT, 'packages/e2e-tests');
const TESTS_DIR = join(E2E, 'tests');
const BASE_CONFIG = join(E2E, 'playwright.config.ts');

// Subdirs that intentionally run in the base worker config (none today). Add here with a reason if a non-topology subdir is ever introduced.
const BASE_ALLOWED = new Set<string>();

// Playwright's default testMatch, used when a config declares none: every *.spec / *.test script. The enumeration below uses the same pattern, so a `.spec.ts` or `.js` test is never invisible to the gate.
const TEST_FILE_RE = /\.(?:spec|test)\.[cm]?[jt]sx?$/;

function hasTestFiles(dir: string): boolean {
  let found = false;
  const walk = (d: string): void => {
    for (const entry of readdirSync(d)) {
      const p = join(d, entry);
      if (statSync(p).isDirectory()) walk(p);
      else if (TEST_FILE_RE.test(entry)) found = true;
    }
  };
  walk(dir);
  return found;
}

function topologySubdirs(): string[] {
  return readdirSync(TESTS_DIR)
    .filter((e) => statSync(join(TESTS_DIR, e)).isDirectory())
    .filter((e) => hasTestFiles(join(TESTS_DIR, e)))
    .filter((e) => !BASE_ALLOWED.has(e))
    .sort();
}

/**
 * The ONE computed testIgnore this gate reads: every subdirectory of tests/, as `**\/<dir>/**` (packages/e2e-tests/playwright.config.ts since 1144ac67eb, so a new topology subdir cannot be forgotten):
 *
 *   testIgnore: fs.readdirSync(path.join(__dirname, 'tests'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => `**\/${e.name}/**`)
 *
 * The shape is matched exactly (whitespace aside, any one identifier for the arrow parameter), and the subdirectories are read from disk the way the config reads them, so the gate sees what Playwright sees. Any other computed form is still refused as unreadable: a looser reading would count files as ignored that the real config does not ignore.
 */
const COMPUTED_SUBDIR_IGNORE =
  /testIgnore:\s*fs\s*\.readdirSync\(\s*path\.join\(\s*__dirname\s*,\s*'tests'\s*\)\s*,\s*\{\s*withFileTypes:\s*true\s*\}\s*\)\s*\.filter\(\s*\(\s*(\w+)\s*\)\s*=>\s*\1\.isDirectory\(\)\s*\)\s*\.map\(\s*\(\s*(\w+)\s*\)\s*=>\s*`\*\*\/\$\{\2\.name\}\/\*\*`\s*\)/g;

/** The patterns the computed form yields, or null when the source does not carry it. */
function computedSubdirIgnores(src: string): string[] | null {
  COMPUTED_SUBDIR_IGNORE.lastIndex = 0;
  if (!COMPUTED_SUBDIR_IGNORE.test(src)) return null;
  return readdirSync(TESTS_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => `**/${e.name}/**`);
}

/**
 * The helper form the base config carries since ff97836692: `testIgnore: subdirectoryIgnores(__dirname)`, imported from `./src/utils/suiteDirs`. The gate imports that same module and calls it on the same directory, so it reads exactly what Playwright reads; the helper throws for a subdirectory no `playwright.<suite>.config.ts` owns, and that throw is a failure here, as it fails the config load.
 */
const HELPER_CALL = /testIgnore:\s*subdirectoryIgnores\(\s*__dirname\s*\)/;
const HELPER_IMPORT =
  /import\s*\{[^}]*\bsubdirectoryIgnores\b[^}]*\}\s*from\s*['"]\.\/src\/utils\/suiteDirs(?:\.js|\.ts)?['"]/;

/** Every playwright*.config.ts of the package, the base config included. */
function playwrightConfigs(): string[] {
  return readdirSync(E2E)
    .filter((e) => /^playwright.*\.config\.ts$/.test(e))
    .map((e) => join(E2E, e));
}

type SuiteDirsModule = { subdirectoryIgnores: (packageDir: string) => string[] };

/** The helper module, imported once by `loadHelper` before `main`, and only when a config calls it (a fixture tree without the helper has no such file). */
let suiteDirs: SuiteDirsModule | null = null;

async function loadHelper(configPaths: string[]): Promise<void> {
  if (!configPaths.some((c) => HELPER_CALL.test(readFileSync(c, 'utf8')))) return;
  suiteDirs = (await import(
    pathToFileURL(join(E2E, 'src/utils/suiteDirs.ts')).href
  )) as SuiteDirsModule;
}

/** The patterns the helper yields, or null when the source does not call it. */
function helperSubdirIgnores(src: string, configPath: string): string[] | null {
  if (!HELPER_CALL.test(src)) return null;
  if (!HELPER_IMPORT.test(src) || suiteDirs === null) {
    console.error(
      `FAIL: ${configPath} calls subdirectoryIgnores(__dirname) without importing it from ./src/utils/suiteDirs, so the gate cannot read what it returns`
    );
    return process.exit(1);
  }
  try {
    return suiteDirs.subdirectoryIgnores(E2E);
  } catch (err) {
    console.error(
      `FAIL: ${configPath}'s testIgnore throws, so the config does not load: ${(err as Error).message}`
    );
    return process.exit(1);
  }
}

/** Extract the string entries of the base config's testIgnore array (or one of its two computed forms). */
function baseTestIgnore(): string[] {
  const src = readFileSync(BASE_CONFIG, 'utf8');
  const helper = helperSubdirIgnores(src, BASE_CONFIG);
  if (helper) return helper;
  const computed = computedSubdirIgnores(src);
  if (computed) return computed;
  const m = src.match(/testIgnore:\s*\[([^\]]*)\]/s);
  if (!m) {
    console.error(`FAIL: could not find a testIgnore array in ${BASE_CONFIG}`);
    process.exit(1);
  }
  return [...m[1].matchAll(/['"`]([^'"`]+)['"`]/g)].map((x) => x[1]);
}

// Test files no config selects ON PURPOSE, keyed by path relative to packages/e2e-tests/tests, each with the reason it stays unselected.
const DELIBERATE_OMISSIONS = new Map<string, string>([
  [
    'ops-lifecycle/18-ops-lifecycle.test.ts',
    'DESTRUCTIVE: stops/resets the very VMs the shared bridge topology uses, so no CI job may select it; run it locally by pointing Playwright at the file.',
  ],
]);

function allTestFiles(dir: string, prefix = ''): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir).sort()) {
    const p = join(dir, entry);
    const rel = prefix ? `${prefix}/${entry}` : entry;
    if (statSync(p).isDirectory()) out.push(...allTestFiles(p, rel));
    else if (TEST_FILE_RE.test(entry)) out.push(rel);
  }
  return out;
}

/**
 * The minimatch subset Playwright globs use: `**`, `*`, `?`, `[..]`, `{a,b}` and the extglob `@(a|b)`. Anything outside it is escaped literally. `@`, `?`, brackets and braces were once escaped or passed through wrongly, so `*.@(spec|test).ts` became literal text and real tests read as orphaned.
 */
function globToRegExp(glob: string): RegExp {
  let out = '';
  let braces = 0;
  let extglobs = 0;
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') {
        out += '(?:.*/)?';
        i += 2;
      } else {
        out += '.*';
        i += 1;
      }
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else if (c === '@' && glob[i + 1] === '(') {
      out += '(?:';
      extglobs++;
      i += 1;
    } else if (c === '[') {
      const close = glob.indexOf(']', i + 2);
      if (close === -1) out += '\\[';
      else {
        out += glob.slice(i, close + 1).replace(/^\[!/, '[^');
        i = close;
      }
    } else if (c === '{') {
      out += '(?:';
      braces++;
    } else if (c === '}' && braces > 0) {
      out += ')';
      braces--;
    } else if (c === ',' && braces > 0) out += '|';
    else if (c === '|' && extglobs > 0) out += '|';
    else if (c === ')' && extglobs > 0) {
      out += ')';
      extglobs--;
    } else out += c.replace(/[.+^${}()|\\\][]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

function quoted(src: string): string[] {
  return [...src.matchAll(/['"`]([^'"`]+)['"`]/g)].map((x) => x[1]);
}

/**
 * String entries of every `key: [..]` / `key: '..'` occurrence (top level and per project). A value this reader cannot enumerate (a RegExp literal, a variable, a call) makes the gate FAIL: falling back to Playwright's default pattern would count files as selected that the real matcher rejects.
 */
function configValues(configSrc: string, key: string, configPath: string): string[] {
  const out: string[] = [];
  // A computed testIgnore (the helper call or the readdirSync form) is read for what it is, then blanked to an empty array so the string reader below sees only literals.
  const helper = key === 'testIgnore' ? helperSubdirIgnores(configSrc, configPath) : null;
  const computed = helper ?? (key === 'testIgnore' ? computedSubdirIgnores(configSrc) : null);
  if (computed) out.push(...computed);
  const src = helper
    ? configSrc.replace(HELPER_CALL, 'testIgnore: []')
    : computed
      ? configSrc.replace(COMPUTED_SUBDIR_IGNORE, 'testIgnore: []')
      : configSrc;
  const unreadable = (what: string): never => {
    console.error(
      `FAIL: ${key} is not a string or an array of strings (${what.slice(0, 60)}); this gate cannot read it`
    );
    return process.exit(1);
  };
  for (const m of src.matchAll(new RegExp(`\\b${key}:\\s*(\\[[^\\]]*\\]|\\S[^\\n]*)`, 'g'))) {
    const head = m[1];
    if (head.startsWith('[')) {
      const items = head
        .slice(1, -1)
        .split(',')
        .map((x) => x.trim())
        .filter((x) => x !== '');
      for (const item of items) if (!/^(['"`])[^'"`]+\1$/.test(item)) unreadable(item);
    } else if (!/^(['"`])[^'"`]+\1/.test(head)) unreadable(head);
  }
  const re = new RegExp(`\\b${key}:\\s*(\\[[^\\]]*\\]|['"\`][^'"\`]+['"\`])`, 'g');
  for (const m of src.matchAll(re)) out.push(...quoted(m[1]));
  return out;
}

/** Test files (relative to tests/) that this one config selects. */
function selectedBy(configPath: string, files: string[]): Set<string> {
  const src = readFileSync(configPath, 'utf8');
  const dirM = src.match(/testDir:\s*['"]\.\/tests(?:\/([^'"]+))?['"]/);
  if (!dirM) return new Set();
  const sub = dirM[1] ? `${dirM[1].replace(/\/$/, '')}/` : '';
  const declared = configValues(src, 'testMatch', configPath).map(globToRegExp);
  // No testMatch means Playwright's own default, every *.spec / *.test script.
  const matchers = declared.length > 0 ? declared : [/\.(?:spec|test)\.[cm]?[jt]sx?$/];
  const ignorers = configValues(src, 'testIgnore', configPath).map(globToRegExp);
  const selected = new Set<string>();
  for (const f of files) {
    if (!f.startsWith(sub)) continue;
    const inDir = f.slice(sub.length);
    const hit = (re: RegExp): boolean => re.test(inDir) || re.test(inDir.split('/').pop() ?? inDir);
    if (!matchers.some(hit)) continue;
    if (ignorers.some((re) => re.test(f) || re.test(`tests/${f}`) || re.test(inDir))) continue;
    selected.add(f);
  }
  return selected;
}

function staleOmissions(files: string[]): string[] {
  return [...DELIBERATE_OMISSIONS.keys()].filter((k) => !files.includes(k));
}

function unselectedTests(): string[] {
  const files = allTestFiles(TESTS_DIR);
  const stale = staleOmissions(files);
  if (stale.length > 0) {
    console.error(
      `FAIL: DELIBERATE_OMISSIONS names ${stale.length} file(s) that no longer exist: ${stale.join(', ')}`
    );
    console.error(
      'A stale key would silently exempt a future test added at that path. Remove or rename it.'
    );
    process.exit(1);
  }
  const configs = playwrightConfigs();
  const selected = new Set<string>();
  for (const c of configs) for (const f of selectedBy(c, files)) selected.add(f);
  return files.filter((f) => !selected.has(f) && !DELIBERATE_OMISSIONS.has(f));
}

function main(): void {
  const subdirs = topologySubdirs();
  const ignores = baseTestIgnore();
  const covered = (sub: string): boolean =>
    ignores.some((g) => g === `**/${sub}/**` || g === `${sub}/**` || g.includes(`/${sub}/`));

  const missing = subdirs.filter((s) => !covered(s));

  console.log('E2E skip-hygiene: base playwright.config.ts vs topology subdirs');
  console.log('='.repeat(60));
  console.log(`  topology subdirs: ${subdirs.join(', ') || '(none)'}`);
  console.log(`  base testIgnore : ${ignores.join(', ')}`);

  if (missing.length > 0) {
    console.error('');
    console.error(`FAIL: ${missing.length} topology subdir(s) NOT excluded by the base config:`);
    for (const s of missing) console.error(`  tests/${s}/  -> add '**/${s}/**' to testIgnore`);
    console.error('');
    console.error('Without the exclusion the E2E Workers job collects these and skips them');
    console.error('(invisible coverage loss). Each has its own playwright.<topology>.config.ts.');
    process.exit(1);
  }
  const orphans = unselectedTests();
  if (orphans.length > 0) {
    console.error('');
    console.error(
      `FAIL: ${orphans.length} test file(s) selected by NO playwright*.config.ts and not in DELIBERATE_OMISSIONS:`
    );
    for (const f of orphans) console.error(`  tests/${f}`);
    console.error('');
    console.error('A test no config selects never runs. Select it from a config, or name it in');
    console.error('DELIBERATE_OMISSIONS with the reason it stays unselected.');
    process.exit(1);
  }
  console.log('');
  console.log(`OK: all ${subdirs.length} topology subdir(s) excluded from the base worker run.`);
}

await loadHelper(playwrightConfigs());
main();
