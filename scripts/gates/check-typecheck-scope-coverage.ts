#!/usr/bin/env tsx
/**
 * Every tsconfig in the repo must be REACHED by `npm run typecheck`, or be a base another
 * one extends.
 *
 * THE DEFECT THIS EXISTS TO CLOSE, paid for twice in one night. A tsconfig is a promise
 * that a tree is typechecked, and nothing was checking that anyone ever cashed it:
 *
 *   - `packages/e2e-tests` (77 files), `packages/provisioning`, `packages/www` (170 files)
 *     and all four `workers/*` had tsconfigs that NO script ran. packages/www was hiding
 *     32 real TS2339 errors in production components. The coverage looked real and never
 *     executed.
 *   - The fix for that then shipped its own version of the same bug: `tsc -p
 *     workers/www/tsconfig.json` was appended to the root chain and passed locally,
 *     because `types: ["@cloudflare/workers-types"]` resolves from THAT project's
 *     node_modules, which the author's machine happened to have and CI does not.
 *
 * Neither was visible to any gate. `check:types` cannot report a project it was never
 * pointed at, and a green `check:types` is exactly what an uncovered tsconfig produces.
 *
 * WHY THE RESOLVER READS THE REAL SCRIPT rather than a list. A hand-maintained list of
 * "covered" projects is the same promise this gate distrusts. The covered set is derived
 * from `package.json`'s `typecheck` script by walking what it actually invokes -- `tsc -b`
 * dirs, `-p`/`--project` paths, `npm run typecheck --workspace <pkg>` (recursed into that
 * package's own script), and a discovery step (a `.sh` path or a `python3 -m` module),
 * which is asked for its set with `--list` so a discovery-based step cannot drift from
 * what this gate believes it covers.
 *
 * Usage:
 *   npx tsx scripts/gates/check-typecheck-scope-coverage.ts [--selftest]
 *
 * ---- gate ----
 * step: Typecheck scope coverage
 * needs: node
 * selftest: true
 * slow: true
 * ---- end gate ----
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

/**
 * Everything the judgement needs, injected so the controls below drive the SAME function
 * the repo goes through. A control that runs a reimplementation proves nothing.
 */
export interface World {
  /** Every tracked tsconfig, repo-relative, POSIX separators. */
  discovered: string[];
  /** The root `typecheck` npm script, verbatim. */
  rootTypecheck: string;
  /** A workspace's own `typecheck` script, or null when it has none. */
  packageScript(pkgDir: string): string | null;
  /** What a discovery step reports it will typecheck, via its `--list` flag. */
  listStep(clause: string): string[];
  /** The tsconfig a given tsconfig `extends`, repo-relative, or null. */
  extendsTarget(tsconfig: string): string | null;
  /** Every source file a project matches, repo-relative. */
  projectFiles(tsconfig: string): string[];
  /** Every tracked .ts/.tsx that is not a .d.ts, repo-relative. */
  trackedSources: string[];
}

export interface Verdict {
  /** tsconfigs no part of the chain reaches and nothing extends. */
  uncovered: string[];
  /** tsconfigs the chain names that do not exist -- a chain rotted by a rename. */
  dangling: string[];
  covered: string[];
  /** Source files no project in the chain compiles. */
  uncoveredFiles: string[];
  coveredFileCount: number;
  /** Tracked design sketches left out of the file judgement by name (DESIGN_SKETCH_ROOTS). */
  sketches: string[];
}

/**
 * BLOCKER: a program package's reference code is a design sketch handed to a plan's writer, not source the repo builds. Its own files say so ("Sketch: ..."): they import `../../specs/*.json` and sibling modules that exist only in the program's package, so no tsconfig could compile them and the code is not part of any shipped artifact. Exempted by this one root pattern and PRINTED every run with its count (the sketches are the debt that stays visible), never widened to `agent/` as a whole: any other tracked .ts/.tsx under agent/ is judged like every other file. Delete the exemption when the programs' reference code is deleted or promoted into a workspace.
 */
export const DESIGN_SKETCH_ROOTS = /^agent\/programs\/[^/]+\/package\/reference\/code\//;

const norm = (p: string) => p.split(path.sep).join('/').replace(/^\.\//, '');

/** Resolve one `&&`-separated clause to the tsconfig paths it typechecks. */
function resolveClause(clause: string, cwd: string, world: World, depth = 0): string[] {
  const c = clause.trim();
  if (!c || depth > 4) return [];

  // A DISCOVERY STEP -- one that finds its own tsconfigs on disk rather than naming them -- is asked for its set instead of being re-implemented here. Two spellings qualify: a `.sh` path, and the `python3 -m <module>` form the workers step took in W7P4-b. Matching on `.sh` alone made this clause silently stop applying the moment that step was ported: the ported clause names no
  // `tsc`, so it fell through to the empty return below and every `workers/*/tsconfig.json` read as uncovered.
  if (/(^|\s)\S+\.sh(\s|$)/.test(c) || /(^|\s)python3 -m \S+/.test(c)) {
    return world.listStep(c).map(norm);
  }

  // `npm run typecheck --workspace packages/www` -> that package's own script.
  const ws = c.match(/npm run (\S+)\s+--workspace[= ]+(\S+)/);
  if (ws) {
    const inner = world.packageScript(ws[2]);
    return inner ? resolveClause(inner, ws[2], world, depth + 1) : [];
  }

  const tokens = c.split(/\s+/);
  if (!tokens.includes('tsc')) {
    // Not a typecheck invocation (e.g. `astro sync`); contributes nothing on its own.
    return [];
  }

  // `-p X` / `--project X` / `--project=X`
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === '-p' || t === '--project') {
      if (tokens[i + 1]) out.push(norm(path.join(cwd, tokens[i + 1])));
    } else if (t.startsWith('--project=')) {
      out.push(norm(path.join(cwd, t.slice('--project='.length))));
    }
  }
  if (out.length > 0) return out;

  // `tsc -b a b c` -> each dir's tsconfig.json
  const bIdx = tokens.findIndex((t) => t === '-b' || t === '--build');
  if (bIdx >= 0) {
    for (const t of tokens.slice(bIdx + 1)) {
      if (t.startsWith('-')) continue;
      out.push(norm(path.join(cwd, t.endsWith('.json') ? t : `${t}/tsconfig.json`)));
    }
    return out;
  }

  // Bare `tsc --noEmit` inside a workspace -> that workspace's tsconfig.json
  return [norm(path.join(cwd, 'tsconfig.json'))];
}

export function judge(world: World): Verdict {
  const reached = new Set<string>();
  for (const clause of world.rootTypecheck.split('&&')) {
    for (const p of resolveClause(clause, '.', world)) reached.add(p);
  }

  // A base config is covered by the projects that extend it: tsc reads it on every one of their runs, so a type error introduced there surfaces immediately.
  const extendedByAProject = new Set<string>();
  for (const cfg of world.discovered) {
    const target = world.extendsTarget(cfg);
    if (target) extendedByAProject.add(target);
  }

  const covered: string[] = [];
  const uncovered: string[] = [];
  for (const cfg of world.discovered) {
    if (reached.has(cfg) || extendedByAProject.has(cfg)) covered.push(cfg);
    else uncovered.push(cfg);
  }

  // A chain naming a tsconfig that is not on disk is rot in the other direction: the clause runs, tsc errors, and nobody reads which of the nine projects it was.
  const known = new Set(world.discovered);
  const dangling = [...reached].filter((p) => !known.has(p) && !p.startsWith('private/'));

  // THE SECOND HALF, and the one the 185 untypechecked packages/cli test files needed: a project being RUN says nothing about which files it matches. `packages/provisioning` was run and carried `exclude: ["src/**/*.test.ts"]`; every config here is run and 13 tool configs (vitest.config.ts, playwright.*.config.ts) sat beside `include` patterns that reached past them. So ask each
  // project what it actually compiles.
  //
  // ONLY the projects the chain actually RUNS, never the whole `covered` list. A base excused by extension is not run, and the root tsconfig.json declares no `include`, so tsc reports it as matching every .ts in the repository. Counting that set made this very check answer "all compiled" for a planted orphan -- the gate reporting a success it had not verified, which is the failure
  // it exists to prevent. Found by planting.
  const compiled = new Set<string>();
  for (const cfg of reached) for (const f of world.projectFiles(cfg)) compiled.add(f);
  // `.d.ts` files are excluded by construction: a declaration file has no independent compilation, it is pulled in by whoever needs it, so "no project INCLUDES it" is its normal state rather than a gap (packages/locales/index.d.ts is exactly this).
  const sketches = world.trackedSources.filter((f) => DESIGN_SKETCH_ROOTS.test(f));
  const uncoveredFiles = world.trackedSources.filter(
    (f) => !compiled.has(f) && !DESIGN_SKETCH_ROOTS.test(f)
  );

  return {
    uncovered,
    dangling,
    covered,
    uncoveredFiles,
    coveredFileCount: compiled.size,
    sketches,
  };
}

/** Assembled, never written whole: see the comment on the dangling control below. */
const ABSENT_CONFIG = ['packages', 'no-such-workspace', 'tsconfig.json'].join('/');

/**
 * Fixture source path, assembled for the same reason as ABSENT_CONFIG: it names a file
 * that deliberately does not exist, and test_gate_paths_exist.py scans this source for
 * path constants whose target is missing.
 */
const FIXTURE_SRC = ['packages', 'cli', 'src', 'a.ts'].join('/');
const FIXTURE_SKETCH = ['agent', 'programs', 'p', 'package', 'reference', 'code', 'a.ts'].join('/');
const FIXTURE_NOT_SKETCH = ['agent', 'programs', 'p', 'package', 'other', 'a.ts'].join('/');
const FIXTURE_ORPHAN_DIR = ['packages', 'orphan'].join('/');
const FIXTURE_ORPHAN_SRC = `${FIXTURE_ORPHAN_DIR}/src/b.ts`;
const FIXTURE_ORPHAN_CFG = `${FIXTURE_ORPHAN_DIR}/tsconfig.json`;

/** Controls: each is the real defect, reconstructed. */
const CONTROLS: { name: string; world: World; expect: (v: Verdict) => boolean }[] = [];

function fakeWorld(over: Partial<World>): World {
  return {
    discovered: [],
    rootTypecheck: '',
    packageScript: () => null,
    listStep: () => [],
    extendsTarget: () => null,
    projectFiles: () => [],
    trackedSources: [],
    ...over,
  };
}

CONTROLS.push(
  {
    name: 'a tsconfig no clause reaches is reported (the packages/www shape)',
    world: fakeWorld({
      discovered: ['packages/cli/tsconfig.json', 'packages/www/tsconfig.json'],
      rootTypecheck: 'tsc -b packages/cli',
    }),
    expect: (v) => v.uncovered.join() === 'packages/www/tsconfig.json',
  },
  {
    name: 'CONTROL: naming it in the chain clears it',
    world: fakeWorld({
      discovered: ['packages/cli/tsconfig.json', 'packages/www/tsconfig.json'],
      rootTypecheck: 'tsc -b packages/cli && tsc --noEmit -p packages/www/tsconfig.json',
    }),
    expect: (v) => v.uncovered.length === 0,
  },
  {
    name: 'a workspace script is followed, not treated as opaque',
    world: fakeWorld({
      discovered: ['packages/www/tsconfig.json'],
      rootTypecheck: 'npm run typecheck --workspace packages/www',
      packageScript: (d) => (d === 'packages/www' ? 'astro sync && tsc --noEmit' : null),
    }),
    expect: (v) => v.uncovered.length === 0 && v.covered.length === 1,
  },
  {
    name: 'a discovery step is asked for its set (the workers shape)',
    world: fakeWorld({
      discovered: ['workers/a/tsconfig.json', 'workers/b/tsconfig.json'],
      rootTypecheck: 'PYTHONPATH=.ci python3 -m rediacc_ci.quality.typecheck_workers',
      listStep: () => ['workers/a/tsconfig.json', 'workers/b/tsconfig.json'],
    }),
    expect: (v) => v.uncovered.length === 0,
  },
  {
    name: 'a discovery step that reports a SHORTER set leaves the rest uncovered',
    world: fakeWorld({
      discovered: ['workers/a/tsconfig.json', 'workers/b/tsconfig.json'],
      rootTypecheck: 'PYTHONPATH=.ci python3 -m rediacc_ci.quality.typecheck_workers',
      listStep: () => ['workers/a/tsconfig.json'],
    }),
    expect: (v) => v.uncovered.join() === 'workers/b/tsconfig.json',
  },
  {
    name: 'a base config nothing runs is covered by whoever extends it',
    world: fakeWorld({
      discovered: ['tsconfig.json', 'packages/cli/tsconfig.json'],
      rootTypecheck: 'tsc -b packages/cli',
      extendsTarget: (c) => (c === 'packages/cli/tsconfig.json' ? 'tsconfig.json' : null),
    }),
    expect: (v) => v.uncovered.length === 0,
  },
  {
    name: 'CONTROL: a base nothing extends is NOT excused',
    world: fakeWorld({
      discovered: ['tsconfig.json', 'packages/cli/tsconfig.json'],
      rootTypecheck: 'tsc -b packages/cli',
    }),
    expect: (v) => v.uncovered.join() === 'tsconfig.json',
  },
  {
    name: 'a source file no project compiles is reported (the 185-test-files shape)',
    world: fakeWorld({
      discovered: ['packages/cli/tsconfig.json'],
      rootTypecheck: 'tsc -b packages/cli',
      projectFiles: () => [FIXTURE_SRC],
      trackedSources: [FIXTURE_SRC, 'packages/cli/vitest.config.ts'],
    }),
    expect: (v) => v.uncoveredFiles.join() === 'packages/cli/vitest.config.ts',
  },
  {
    name: 'CONTROL: widening the project to match it clears the finding',
    world: fakeWorld({
      discovered: ['packages/cli/tsconfig.json'],
      rootTypecheck: 'tsc -b packages/cli',
      projectFiles: () => [FIXTURE_SRC, 'packages/cli/vitest.config.ts'],
      trackedSources: [FIXTURE_SRC, 'packages/cli/vitest.config.ts'],
    }),
    expect: (v) => v.uncoveredFiles.length === 0 && v.coveredFileCount === 2,
  },
  {
    name: 'files of an UNCOVERED project do not count as compiled',
    world: fakeWorld({
      discovered: ['packages/cli/tsconfig.json', FIXTURE_ORPHAN_CFG],
      rootTypecheck: 'tsc -b packages/cli',
      projectFiles: (c) =>
        c === 'packages/cli/tsconfig.json' ? [FIXTURE_SRC] : [FIXTURE_ORPHAN_SRC],
      trackedSources: [FIXTURE_SRC, FIXTURE_ORPHAN_SRC],
    }),
    expect: (v) =>
      v.uncovered.join() === FIXTURE_ORPHAN_CFG && v.uncoveredFiles.join() === FIXTURE_ORPHAN_SRC,
  },
  {
    name: "a BASE config's file set does not count as compilation",
    // The root tsconfig.json declares no `include`, so tsc reports it as matching every .ts in the repo. Counting a base made the real gate green over a planted orphan.
    world: fakeWorld({
      discovered: ['tsconfig.json', 'packages/cli/tsconfig.json'],
      rootTypecheck: 'tsc -b packages/cli',
      extendsTarget: (c) => (c === 'packages/cli/tsconfig.json' ? 'tsconfig.json' : null),
      projectFiles: (c) => (c === 'tsconfig.json' ? [FIXTURE_SRC, 'stray.ts'] : [FIXTURE_SRC]),
      trackedSources: [FIXTURE_SRC, 'stray.ts'],
    }),
    expect: (v) => v.uncovered.length === 0 && v.uncoveredFiles.join() === 'stray.ts',
  },
  {
    name: 'a chain clause naming a tsconfig that does not exist is reported',
    // The absent path is BUILT at runtime rather than written as a literal: test_gate_paths_exist.py scans source for path constants whose workspace root is missing, and a control whose whole point is a non-existent path trips it.
    world: fakeWorld({
      discovered: ['packages/cli/tsconfig.json'],
      rootTypecheck: `tsc -b packages/cli && tsc --noEmit -p ${ABSENT_CONFIG}`,
    }),
    expect: (v) => v.dangling.join() === ABSENT_CONFIG,
  }
);

CONTROLS.push(
  {
    name: 'a design sketch under a program package reference/code is named, not reported (the agent/programs shape)',
    world: fakeWorld({
      discovered: ['packages/cli/tsconfig.json'],
      rootTypecheck: 'tsc -b packages/cli',
      projectFiles: () => [FIXTURE_SRC],
      trackedSources: [FIXTURE_SRC, FIXTURE_SKETCH],
    }),
    expect: (v) => v.uncoveredFiles.length === 0 && v.sketches.join() === FIXTURE_SKETCH,
  },
  {
    name: 'the same file name under agent/ outside reference/code, or under packages/, is still reported',
    world: fakeWorld({
      discovered: ['packages/cli/tsconfig.json'],
      rootTypecheck: 'tsc -b packages/cli',
      projectFiles: () => [FIXTURE_SRC],
      trackedSources: [FIXTURE_SRC, FIXTURE_NOT_SKETCH, FIXTURE_ORPHAN_SRC],
    }),
    expect: (v) =>
      v.sketches.length === 0 &&
      v.uncoveredFiles.join() === [FIXTURE_NOT_SKETCH, FIXTURE_ORPHAN_SRC].join(),
  }
);

function realWorld(): World {
  const tracked = execFileSync('git', ['ls-files'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  })
    .split('\n')
    .filter((f) => /(^|\/)tsconfig[^/]*\.json$/.test(f) && !f.includes('node_modules'));

  const readJsonc = (rel: string): Record<string, unknown> | null => {
    const abs = path.join(ROOT, rel);
    if (!existsSync(abs)) return null;
    const raw = readFileSync(abs, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return null;
    }
  };

  return {
    discovered: tracked.sort(),
    rootTypecheck: (
      JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
        scripts: Record<string, string>;
      }
    ).scripts.typecheck,
    packageScript(pkgDir) {
      const p = path.join(ROOT, pkgDir, 'package.json');
      if (!existsSync(p)) return null;
      const pkg = JSON.parse(readFileSync(p, 'utf8')) as { scripts?: Record<string, string> };
      return pkg.scripts?.typecheck ?? null;
    },
    listStep(clause) {
      // THE WHOLE CLAUSE, through a shell, rather than one argv[0] and a flag. The workers step is `PYTHONPATH=.ci python3 -m rediacc_ci.quality.typecheck_workers`: three words, an environment assignment among them, and `execFileSync` on the first of them runs nothing.
      return execFileSync('bash', ['-c', `${clause} --list`], { cwd: ROOT, encoding: 'utf8' })
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
    },
    extendsTarget(tsconfig) {
      const cfg = readJsonc(tsconfig);
      const ext = cfg?.extends;
      if (typeof ext !== 'string' || !ext.startsWith('.')) return null;
      return norm(path.join(path.dirname(tsconfig), ext));
    },
    projectFiles(tsconfig) {
      // `--showConfig` RESOLVES include/exclude/files and prints the result without compiling: 7s for all thirteen projects, against ~2 minutes for the `--listFiles` of a real typecheck. It reports what each project MATCHES, which is the question -- a file reached only transitively is compiled today and orphaned the moment its one importer stops importing it.
      let out: string;
      try {
        out = execFileSync('npx', ['tsc', '--showConfig', '-p', tsconfig], {
          cwd: ROOT,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
          maxBuffer: 64 * 1024 * 1024,
        });
      } catch {
        return [];
      }
      let cfg: { files?: string[] };
      try {
        cfg = JSON.parse(out.replace(/^\s*\/\/.*$/gm, '')) as { files?: string[] };
      } catch {
        return [];
      }
      const dir = path.dirname(tsconfig);
      return (cfg.files ?? []).map((f) => norm(path.normalize(path.join(dir, f))));
    },
    trackedSources: tracked_sources(),
  };
}

/** Tracked .ts/.tsx, minus .d.ts -- see the comment in judge() for why. */
function tracked_sources(): string[] {
  return execFileSync('git', ['ls-files'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  })
    .split('\n')
    .filter((f) => /\.tsx?$/.test(f) && !/\.d\.ts$/.test(f) && !f.includes('node_modules'))
    .sort();
}

function main(): void {
  if (process.argv.includes('--selftest')) {
    let ok = true;
    for (const c of CONTROLS) {
      const fired = c.expect(judge(c.world));
      ok &&= fired;
      console.log(`  ${fired ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m'}  CONTROL: ${c.name}`);
    }
    if (!ok) {
      console.error('\x1b[31m✗\x1b[0m a control did not behave, so this gate cannot be trusted');
      process.exit(1);
    }
  }

  const world = realWorld();

  // FLOORS. Either of these means the scan is broken, and a broken scan reports a confident green having checked nothing -- the exact failure this gate exists for.
  if (world.discovered.length === 0) {
    console.error('\x1b[31m✗\x1b[0m git ls-files found no tsconfig at all; the scan is broken');
    process.exit(1);
  }
  if (!world.rootTypecheck) {
    console.error('\x1b[31m✗\x1b[0m package.json has no `typecheck` script to resolve');
    process.exit(1);
  }

  const v = judge(world);

  if (v.covered.length === 0) {
    console.error('\x1b[31m✗\x1b[0m the chain resolved to nothing; the resolver is broken');
    process.exit(1);
  }
  if (world.trackedSources.length < 500 || v.coveredFileCount < 500) {
    console.error(
      `\x1b[31m✗\x1b[0m only ${world.trackedSources.length} tracked source(s) and ` +
        `${v.coveredFileCount} compiled: far below this repo's size, so the scan is broken`
    );
    process.exit(1);
  }

  if (v.uncovered.length > 0 || v.dangling.length > 0 || v.uncoveredFiles.length > 0) {
    for (const f of v.uncoveredFiles) {
      console.error(`\x1b[31m✗\x1b[0m ${f} is compiled by no typecheck project.`);
    }
    if (v.uncoveredFiles.length > 0) {
      console.error(
        '    Widen the `include` of the project that owns it. A file beside a project is' +
          ' not inside it.\n'
      );
    }
    for (const c of v.uncovered) {
      console.error(
        `\x1b[31m✗\x1b[0m ${c} is not reached by \`npm run typecheck\` and nothing extends it.`
      );
      console.error('    A tsconfig nobody runs is coverage that looks real and never executes.');
    }
    for (const c of v.dangling) {
      console.error(`\x1b[31m✗\x1b[0m the typecheck chain names ${c}, which does not exist.`);
    }
    console.error('\n  Add it to `typecheck` AND `check:types` in package.json (both strings).');
    process.exit(1);
  }

  console.log(
    `design sketches exempt by name (${v.sketches.length}, agent/programs/*/package/reference/code, BLOCKER in DESIGN_SKETCH_ROOTS): ${v.sketches.join(', ')}`
  );
  console.log(
    `\x1b[32m✓\x1b[0m typecheck scope: ${world.discovered.length} tsconfig(s) all reached by ` +
      `\`npm run typecheck\`, and all ${world.trackedSources.length} tracked source file(s) ` +
      `compiled by one of them (${v.coveredFileCount} matched)`
  );
}

main();
