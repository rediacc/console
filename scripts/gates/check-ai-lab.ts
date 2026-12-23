#!/usr/bin/env tsx
/**
 * private/ai-lab passes its own quality stages: lint, format check, typecheck and vitest, each through the
 * submodule's own npm script, the way check:ci-account-server runs private/account's suite.
 *
 * WHY THIS EXISTS (PLAN-sma-foundation D2, box SF4; rulings R3 and R4). The private small-model slice lives in
 * its own repository, which has no workflows and, as a private repository on this plan, no server-side branch
 * protection. The console lane quality-ai-lab is therefore the ONLY gate it has, so this gate is what "the same
 * quality coverage as the console" means for it.
 *
 * WHAT IT RUNS, in order, every stage even after a red one so a single run names every broken stage:
 *   lint        npm run lint          (biome lint)
 *   format      npm run format:check  (biome format, no write)
 *   typecheck   npm run typecheck     (tsc --noEmit)
 *   test        npm run test          (vitest run)
 * The commands themselves live in private/ai-lab/package.json; this gate owns only the stage list, the
 * preflight and the verdict. A missing node_modules is installed first with `npm ci` under the submodule's own
 * .npmrc, as run_account.py does for private/account.
 *
 * CANNOT RUN IS RED, NEVER GREEN, in CI and locally alike. Each of these exits 1 before any stage runs:
 *   - private/ai-lab has no package.json (an uninitialised submodule is an empty directory);
 *   - package.json lacks one of the four stage scripts. `npm run <missing>` under --silent exits 1 with zero
 *     bytes on both streams, which reads exactly like a real failure, so the names are checked first;
 *   - package-lock.json is absent (`npm ci` would refuse, and an unlocked install is not reproducible);
 *   - zero source files, or zero test files: a lint of nothing and a vitest run of nothing are both a tick
 *     over an empty tree;
 *   - after the install, a stage binary (biome, tsc, vitest) is still missing from node_modules/.bin.
 * The local-skip arm submodule-presence.ts gives other gates is deliberately NOT taken: the box's own clause
 * says an empty ai-lab tree is CANNOT RUN, and a lease or a fresh `./run.sh setup` seeds the submodule.
 *
 * A stage that cannot be spawned at all (npm missing, a signal) is a failure with its reason printed, never
 * folded into a pass.
 *
 * THE SELFTEST plants defects in SCRATCH TREES, never in the real one: a lint error, a type error, a format
 * error and a failing test each turn exactly their own stage red, a clean scratch tree stays green (the
 * must-not-fire direction), and an empty directory, a missing script and a tree with no tests are each CANNOT
 * RUN. A scratch tree is ai-lab's REAL top-level config files (package.json, the lockfile, .npmrc, biome.json,
 * .gitignore, tsconfig.json, vitest.config.ts and whatever else sits at the top level) around a two-file
 * fixture of the selftest's own, with node_modules a symlink to the real install so the controls cost no second
 * install. So the plants judge the REAL configs: a lint rule switched off, a biome include that stops matching
 * src/, a typecheck that stops covering src/ or a vitest include that misses tests/ turns a control red. And
 * ai-lab's own sources stay out of it, so a real lint error reaches the reader as a red lint stage in the real
 * run, not as a failed control.
 *
 * BIOME IS ROOTED IN ai-lab. private/ai-lab/biome.json says `"root": true`, so biome run from the submodule
 * scans the submodule only, and the console's root biome.json force-ignores `!!private/ai-lab` so its own
 * scanner never meets a second root configuration (which stops every console-level biome run). Inheriting the
 * console config instead, as private/account does, made biome scan the whole console from ai-lab, untracked
 * .ci/cache included, which turned this gate's traced input into the whole tree.
 *
 * Usage:
 *   npx tsx scripts/gates/check-ai-lab.ts [--selftest]
 *   npx tsx scripts/gates/check-ai-lab.ts --dir <path>     judge another ai-lab tree (the control seam)
 *   SUBMODULE_PRESENCE_ROOT=<dir>                           read private/ai-lab from a mirror (the shared seam)
 *
 * ---- gate ----
 * step: Run ai-lab lint, format, typecheck and tests
 * needs: node, submodules
 * lane: quality-ai-lab
 * selftest: true
 * why: private/ai-lab has no CI of its own and no branch protection, so this lane is its only gate (R3, R4)
 * ---- end gate ----
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { GREEN, NC, RED } from '../lib/console.js';
import { type ControlCase, dispatchSelftest, requireControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import { submodulePath } from '../lib/submodule-presence.js';

/** The submodule this gate judges, relative to the console root. */
export const AI_LAB_REL = 'private/ai-lab';

export interface Stage {
  /** The name printed in the verdict. */
  id: string;
  /** The npm script in private/ai-lab/package.json that runs it. */
  script: string;
  /** The node_modules/.bin entry the script needs; absent after the install is CANNOT RUN. */
  bin: string;
}

/** The four stages, in the order they run. */
export const STAGES: readonly Stage[] = [
  { id: 'lint', script: 'lint', bin: 'biome' },
  { id: 'format', script: 'format:check', bin: 'biome' },
  { id: 'typecheck', script: 'typecheck', bin: 'tsc' },
  { id: 'test', script: 'test', bin: 'vitest' },
];

/** Vacuity floors: fewer source or test files than this is an empty corpus, and the gate refuses it. */
export const MIN_SOURCE_FILES = 1;
export const MIN_TEST_FILES = 1;

/** Directories never walked for sources: installs, VCS data and caches. */
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.cache', 'coverage']);
const SOURCE_RE = /\.(?:[cm]?ts|tsx|[cm]?js|jsx)$/;
const TEST_RE = /\.test\.(?:[cm]?ts|tsx|[cm]?js|jsx)$/;

/**
 * The stage scripts a package.json does not declare.
 *
 * @param pkg The parsed package.json (anything; a non-object declares nothing).
 */
export function missingScripts(pkg: unknown): string[] {
  const scripts =
    pkg !== null && typeof pkg === 'object' && 'scripts' in pkg
      ? (pkg as { scripts?: unknown }).scripts
      : undefined;
  const has = (name: string): boolean =>
    scripts !== null &&
    typeof scripts === 'object' &&
    typeof (scripts as Record<string, unknown>)[name] === 'string' &&
    ((scripts as Record<string, string>)[name] ?? '').trim() !== '';
  return STAGES.map((s) => s.script).filter((name) => !has(name));
}

/**
 * Every source file under `dir`, relative to it and sorted, skipping installs, VCS data and caches.
 * Symlinked directories are not followed, so a scratch copy's linked node_modules is never walked.
 */
export function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (rel: string): void => {
    for (const ent of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const child = rel === '' ? ent.name : `${rel}/${ent.name}`;
      if (ent.isDirectory()) {
        if (!SKIP_DIRS.has(ent.name)) walk(child);
      } else if (ent.isFile() && SOURCE_RE.test(ent.name)) {
        out.push(child);
      }
    }
  };
  walk('');
  return out.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** The test files among `sources`. */
export const testFiles = (sources: readonly string[]): string[] =>
  sources.filter((f) => TEST_RE.test(f));

export type Preflight =
  { ok: true; sources: string[]; tests: string[] } | { ok: false; reasons: string[] };

/**
 * Everything that makes a run impossible, decided before any install or stage. An empty `reasons` never
 * reaches the caller: a failed preflight always names at least one cause.
 */
export function preflight(dir: string): Preflight {
  const rel = displayPath(dir);
  const pkgFile = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgFile)) {
    return {
      ok: false,
      reasons: [
        `${rel}/package.json does not exist: the submodule is not checked out, or it holds no package yet.`,
        'Fix: git submodule update --init private/ai-lab (a lease and ./run.sh setup seed it).',
      ],
    };
  }
  let pkg: unknown;
  try {
    pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  } catch (e) {
    return { ok: false, reasons: [`${rel}/package.json does not parse: ${(e as Error).message}`] };
  }
  const reasons: string[] = [];
  const missing = missingScripts(pkg);
  if (missing.length > 0) {
    reasons.push(
      `${rel}/package.json declares no ${missing.map((m) => `"${m}"`).join(', ')} script; every stage runs through ai-lab's own npm script, and npm run on a missing name exits 1 with no output.`
    );
  }
  if (!fs.existsSync(path.join(dir, 'package-lock.json'))) {
    reasons.push(
      `${rel}/package-lock.json does not exist: npm ci refuses an unlocked tree. Fix: npm install --prefix ${rel} and commit the lockfile inside the submodule.`
    );
  }
  const sources = sourceFiles(dir);
  const tests = testFiles(sources);
  if (sources.length < MIN_SOURCE_FILES) {
    reasons.push(
      `${rel} holds 0 source files: lint and typecheck over nothing would pass, so the gate refuses.`
    );
  } else if (tests.length < MIN_TEST_FILES) {
    reasons.push(
      `${rel} holds ${sources.length} source file(s) and 0 test files (*.test.ts): a vitest run of nothing is no test.`
    );
  }
  return reasons.length > 0 ? { ok: false, reasons } : { ok: true, sources, tests };
}

/** The stage binaries a tree's node_modules/.bin still lacks. */
export function missingBins(dir: string): string[] {
  const bins = [...new Set(STAGES.map((s) => s.bin))];
  return bins.filter((b) => !fs.existsSync(path.join(dir, 'node_modules', '.bin', b)));
}

export interface StageResult {
  id: string;
  script: string;
  /** null when the process could not be spawned or died on a signal. */
  rc: number | null;
  /** Why rc is null, or the captured output tail when output was captured. */
  note: string;
}

export interface GateResult {
  code: 0 | 1;
  /** Non-empty exactly when the gate could not run. */
  cannotRun: string[];
  stages: StageResult[];
  sources: number;
  tests: number;
}

/** The exit code a set of stage results earns: 0 only when every stage ran and returned 0. */
export function foldStages(stages: readonly StageResult[]): 0 | 1 {
  if (stages.length !== STAGES.length) return 1;
  return stages.every((s) => s.rc === 0) ? 0 : 1;
}

function displayPath(dir: string): string {
  const rel = path.relative(REPO_ROOT, dir);
  return rel === '' || rel.startsWith('..') || path.isAbsolute(rel) ? dir : rel;
}

interface RunOptions {
  /** Capture child output instead of streaming it (the selftest). */
  quiet?: boolean;
}

function spawnNpm(
  dir: string,
  args: string[],
  quiet: boolean
): { rc: number | null; note: string } {
  const r = spawnSync('npm', args, {
    cwd: dir,
    stdio: quiet ? 'pipe' : 'inherit',
    encoding: 'utf8',
    // npm's weekly look for a newer npm would make this gate reach the network; npm is pinned. The console's .npmrc files say so themselves (test_npmrc_loglevel.py), and this submodule's holds no such key.
    env: {
      ...process.env,
      NO_COLOR: '1',
      FORCE_COLOR: '0',
      npm_config_update_notifier: 'false',
    },
  });
  if (r.error) return { rc: null, note: `could not spawn npm: ${r.error.message}` };
  if (r.status === null) return { rc: null, note: `npm died on signal ${r.signal ?? 'unknown'}` };
  const tail = quiet
    ? `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').slice(-12).join('\n')
    : '';
  return { rc: r.status, note: tail };
}

/**
 * Judge one ai-lab tree: preflight, install when node_modules is absent, then every stage.
 *
 * @param dir The ai-lab root.
 * @param opts `quiet` captures the stage output instead of streaming it.
 */
export function runGate(dir: string, opts: RunOptions = {}): GateResult {
  const quiet = opts.quiet ?? false;
  const pre = preflight(dir);
  if (!pre.ok) return { code: 1, cannotRun: pre.reasons, stages: [], sources: 0, tests: 0 };
  if (!fs.existsSync(path.join(dir, 'node_modules'))) {
    if (!quiet) console.log(`installing ${displayPath(dir)} dependencies (npm ci)`);
    const install = spawnNpm(dir, ['ci'], quiet);
    if (install.rc !== 0) {
      return {
        code: 1,
        cannotRun: [
          `npm ci in ${displayPath(dir)} failed (rc ${install.rc ?? 'none'}): ${install.note || 'see the output above'}`,
        ],
        stages: [],
        sources: pre.sources.length,
        tests: pre.tests.length,
      };
    }
  }
  const bins = missingBins(dir);
  if (bins.length > 0) {
    return {
      code: 1,
      cannotRun: [
        `${displayPath(dir)}/node_modules/.bin lacks ${bins.join(', ')}. Fix: rm -rf ${displayPath(dir)}/node_modules && npm ci --prefix ${displayPath(dir)}`,
      ],
      stages: [],
      sources: pre.sources.length,
      tests: pre.tests.length,
    };
  }
  const stages: StageResult[] = [];
  for (const stage of STAGES) {
    if (!quiet) console.log(`---- ai-lab ${stage.id}: npm run ${stage.script} ----`);
    const r = spawnNpm(dir, ['run', stage.script], quiet);
    stages.push({ id: stage.id, script: stage.script, rc: r.rc, note: r.note });
  }
  return {
    code: foldStages(stages),
    cannotRun: [],
    stages,
    sources: pre.sources.length,
    tests: pre.tests.length,
  };
}

// ---------------------------------------------------------------------------
// Selftest
// ---------------------------------------------------------------------------

/** The selftest's own clean sources: one module and one passing test, formatted the way biome writes them. */
export const FIXTURE: Readonly<Record<string, string>> = {
  'src/fixture.ts': 'export function double(n: number): number {\n  return n * 2;\n}\n',
  'tests/fixture.test.ts':
    "import { expect, it } from 'vitest';\nimport { double } from '../src/fixture.js';\n\nit('doubles', () => {\n  expect(double(2)).toBe(4);\n});\n",
};

/**
 * A scratch tree at `base`: the real tree's top-level FILES (its configs; `.git`, a file in a submodule, is left
 * out), the FIXTURE sources and a node_modules symlink to the real install. Returns `base`.
 */
export function scratchTree(src: string, base: string): string {
  fs.mkdirSync(base, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (ent.isFile() && ent.name !== '.git') {
      fs.copyFileSync(path.join(src, ent.name), path.join(base, ent.name));
    }
  }
  for (const [rel, text] of Object.entries(FIXTURE)) {
    fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
    fs.writeFileSync(path.join(base, rel), text);
  }
  fs.symlinkSync(path.join(src, 'node_modules'), path.join(base, 'node_modules'), 'dir');
  return base;
}

/** The ids of the stages that went red. */
const redStages = (r: GateResult): string[] => r.stages.filter((s) => s.rc !== 0).map((s) => s.id);

function describe(r: GateResult): string {
  if (r.cannotRun.length > 0) return `CANNOT RUN: ${r.cannotRun.join(' | ')}`;
  return r.stages
    .map((s) => `${s.id} rc=${s.rc ?? 'none'}${s.rc !== 0 && s.note ? `\n${s.note}` : ''}`)
    .join('; ');
}

/** A plant must turn exactly `stage` red: the gate exits 1, ran every stage, and no other stage moved. */
function onlyRed(name: string, r: GateResult, stage: string): ControlCase {
  const red = redStages(r);
  return {
    name,
    ok: r.code === 1 && r.cannotRun.length === 0 && red.length === 1 && red[0] === stage,
    detail: `code ${r.code}, red stages [${red.join(', ')}]; ${describe(r)}`,
  };
}

function cannotRunCase(name: string, r: GateResult, needle: RegExp): ControlCase {
  return {
    name,
    ok: r.code === 1 && r.stages.length === 0 && r.cannotRun.some((l) => needle.test(l)),
    detail: `code ${r.code}, ${r.stages.length} stage(s) ran; ${describe(r)}`,
  };
}

function helperCases(): ControlCase[] {
  const full = { scripts: { lint: 'x', 'format:check': 'x', typecheck: 'x', test: 'x' } };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-lab-helpers-'));
  try {
    fs.mkdirSync(path.join(tmp, 'src'));
    fs.mkdirSync(path.join(tmp, 'node_modules', 'dep'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'src', 'a.ts'), '');
    fs.writeFileSync(path.join(tmp, 'src', 'a.test.ts'), '');
    fs.writeFileSync(path.join(tmp, 'src', 'notes.md'), '');
    fs.writeFileSync(path.join(tmp, 'node_modules', 'dep', 'index.js'), '');
    const sources = sourceFiles(tmp);
    const bare = path.join(tmp, 'bare');
    fs.mkdirSync(bare);
    fs.writeFileSync(path.join(bare, 'package.json'), JSON.stringify(full));
    fs.writeFileSync(path.join(bare, 'package-lock.json'), '{}');
    const bareRun = preflight(bare);
    return [
      {
        name: 'preflight: a tree with a package.json and no source files is refused, never judged clean',
        ok: !bareRun.ok && bareRun.reasons.some((r) => /0 source files/.test(r)),
        detail: JSON.stringify(bareRun),
      },
      {
        name: 'missingScripts: a package declaring all four stage scripts misses none',
        ok: missingScripts(full).length === 0,
      },
      {
        name: 'missingScripts: a package without typecheck names exactly typecheck',
        ok:
          JSON.stringify(missingScripts({ scripts: { ...full.scripts, typecheck: undefined } })) ===
          '["typecheck"]',
      },
      {
        name: 'missingScripts: an empty script string counts as missing',
        ok: missingScripts({ scripts: { ...full.scripts, lint: '  ' } }).includes('lint'),
      },
      {
        name: 'missingScripts: a non-object package declares nothing',
        ok: missingScripts(null).length === STAGES.length,
      },
      {
        name: 'sourceFiles: counts src files, skips node_modules and non-sources',
        ok: JSON.stringify(sources) === '["src/a.test.ts","src/a.ts"]',
        detail: JSON.stringify(sources),
      },
      {
        name: 'testFiles: picks the *.test.ts file only',
        ok: JSON.stringify(testFiles(sources)) === '["src/a.test.ts"]',
      },
      {
        name: 'foldStages: every stage at rc 0 is green',
        ok: foldStages(STAGES.map((s) => ({ id: s.id, script: s.script, rc: 0, note: '' }))) === 0,
      },
      {
        name: 'foldStages: a stage that could not spawn (rc null) is red, never a pass',
        ok:
          foldStages(
            STAGES.map((s, i) => ({ id: s.id, script: s.script, rc: i === 2 ? null : 0, note: '' }))
          ) === 1,
      },
      {
        name: 'foldStages: fewer results than stages is red',
        ok: foldStages([]) === 1,
      },
    ];
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** The plants: each one file, written so it trips one stage only. */
const PLANTS: ReadonlyArray<{ stage: string; file: string; text: string; what: string }> = [
  {
    stage: 'lint',
    file: 'src/planted-lint.ts',
    text: 'export function planted(a: number): boolean {\n  debugger;\n  return a === 1;\n}\n',
    what: 'a debugger statement',
  },
  {
    stage: 'typecheck',
    file: 'src/planted-type.ts',
    text: "export const planted: number = 'not a number';\n",
    what: 'a string assigned to a number',
  },
  {
    stage: 'format',
    file: 'src/planted-format.ts',
    text: 'export const planted   =   1;\n',
    what: 'unformatted whitespace',
  },
  {
    stage: 'test',
    file: 'tests/planted.test.ts',
    text: "import { expect, it } from 'vitest';\n\nit('fails on purpose', () => {\n  expect(1).toBe(2);\n});\n",
    what: 'a failing assertion',
  },
];

function treeCases(real: string): ControlCase[] {
  const cases: ControlCase[] = [];
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-lab-selftest-'));
  try {
    const empty = path.join(base, 'empty');
    fs.mkdirSync(empty);
    cases.push(
      cannotRunCase(
        'an empty ai-lab directory is CANNOT RUN, never green',
        runGate(empty, { quiet: true }),
        /package\.json does not exist/
      )
    );

    const clean = scratchTree(real, path.join(base, 'clean'));
    const cleanRun = runGate(clean, { quiet: true });
    cases.push({
      name: 'a clean scratch tree on the real configs passes all four stages (must not fire)',
      ok: cleanRun.code === 0 && cleanRun.stages.length === STAGES.length,
      detail: describe(cleanRun),
    });

    for (const plant of PLANTS) {
      const dir = scratchTree(real, path.join(base, `plant-${plant.stage}`));
      fs.writeFileSync(path.join(dir, plant.file), plant.text);
      cases.push(
        onlyRed(
          `planted ${plant.what} in ${plant.file} turns the ${plant.stage} stage red, and only it`,
          runGate(dir, { quiet: true }),
          plant.stage
        )
      );
    }

    const noScript = scratchTree(real, path.join(base, 'no-script'));
    const pkgFile = path.join(noScript, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8')) as { scripts: Record<string, string> };
    delete pkg.scripts.typecheck;
    fs.writeFileSync(pkgFile, JSON.stringify(pkg));
    cases.push(
      cannotRunCase(
        'a package.json without the typecheck script is CANNOT RUN naming it',
        runGate(noScript, { quiet: true }),
        /"typecheck"/
      )
    );

    const noTests = scratchTree(real, path.join(base, 'no-tests'));
    for (const f of testFiles(sourceFiles(noTests))) fs.rmSync(path.join(noTests, f));
    cases.push(
      cannotRunCase(
        'a tree with no test files is CANNOT RUN, never a vitest run of nothing',
        runGate(noTests, { quiet: true }),
        /0 test files/
      )
    );
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
  return cases;
}

function selftest(real: string): void {
  requireControls('check-ai-lab selftest: helpers', helperCases);
  // The tree controls need the real install for their node_modules symlink, so a failed install or an
  // unrunnable real tree stops the selftest here with the gate's own reason.
  const pre = preflight(real);
  if (!pre.ok) {
    console.error(
      `${RED}✗${NC} CANNOT RUN the tree controls: the real ai-lab tree is not runnable.`
    );
    for (const r of pre.reasons) console.error(`  ${r}`);
    process.exit(1);
  }
  if (!fs.existsSync(path.join(real, 'node_modules'))) {
    console.log(`installing ${displayPath(real)} dependencies (npm ci) for the scratch controls`);
    const install = spawnNpm(real, ['ci'], false);
    if (install.rc !== 0) {
      console.error(
        `${RED}✗${NC} CANNOT RUN: npm ci in ${displayPath(real)} failed (rc ${install.rc ?? 'none'}) ${install.note}`
      );
      process.exit(1);
    }
  }
  requireControls(
    'check-ai-lab selftest: planted defects in scratch trees on the real configs',
    () => treeCases(real)
  );
}

function parseDir(argv: readonly string[]): string {
  const i = argv.indexOf('--dir');
  if (i === -1) return submodulePath(AI_LAB_REL);
  const value = argv[i + 1];
  if (value === undefined || value.startsWith('--')) {
    console.error(`${RED}✗${NC} --dir needs a path`);
    process.exit(1);
  }
  return path.resolve(value);
}

function main(): void {
  const dir = parseDir(process.argv.slice(2));
  if (dispatchSelftest('check-ai-lab', () => selftest(dir))) return;

  const r = runGate(dir);
  const rel = displayPath(dir);
  if (r.cannotRun.length > 0) {
    console.error(
      `${RED}✗${NC} CANNOT RUN check:ci-ai-lab on ${rel}; no stage ran, and that is not a pass:`
    );
    for (const line of r.cannotRun) console.error(`  ${line}`);
    process.exit(1);
  }
  const shape = `${STAGES.length} stages over ${r.sources} source file(s), ${r.tests} test file(s), in ${rel}`;
  for (const s of r.stages) {
    const mark = s.rc === 0 ? `${GREEN}PASS${NC}` : `${RED}FAIL${NC}`;
    const tail = s.rc === null ? ` (${s.note})` : '';
    console.log(`  ${mark}  ${s.id.padEnd(9)} npm run ${s.script} rc=${s.rc ?? 'none'}${tail}`);
  }
  if (r.code !== 0) {
    const red = redStages(r);
    console.error(
      `${RED}✗${NC} ai-lab quality red in ${red.length} stage(s): ${red.join(', ')} (${shape}).`
    );
    console.error(
      `  Fix: cd ${rel} && npm run <stage script> and read its output above; for format, npm run format writes the fix. Never weaken the script or the config to pass.`
    );
    process.exit(1);
  }
  console.log(`${GREEN}✓${NC} ai-lab lint, format, typecheck and tests pass: ${shape}.`);
}

if (isEntryPoint(import.meta.filename)) main();
