/**
 * T2.8. A test lane's units are not lock entries -- adding one gates.lock entry per
 * Playwright spec, Go package or pytest file would distort `npm run ci`'s own manifest by
 * hundreds of rows for gates that are not check gates at all. Each test lane instead
 * declares an ENUMERATOR here: a function that inspects the real tree (or shells out to
 * the same tool CI would run) and returns `{id, mutex?, needs?}` per unit, in the exact
 * shape `shardPlan` (`scripts/ci-runner/lanes.ts`) already consumes as `ShardInput` --
 * `weight` and `ci` are filled in by the caller, which knows the lane and the shard count,
 * not by the enumerator, which only knows what units exist.
 *
 * READ-ONLY, LIKE `laneCapabilities`. An enumerator inspects the tree or asks a tool to
 * list what it would run (`--list`, `go list`, a frontmatter read); none of them build,
 * launch a browser, start a daemon or run a single test. `shardPlan` takes their output
 * unchanged, so its refusals (an empty shard, a unit split across shards, a lost unit)
 * stay the correctness backbone for test lanes exactly as they are for `quality-code`.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface Unit {
  id: string;
  /** Mutual-exclusion group; two units sharing one never land in different shards' concurrent leg (`shardPlan` merges them into one unit). */
  mutex?: string;
  /** Ordering edges, id-to-id, INSIDE this lane's own unit set. */
  needs?: string[];
}

export type UnitEnumerator = (repoRoot: string) => Promise<Unit[]>;

function run(cmd: string, args: readonly string[], cwd: string): string {
  return execFileSync(cmd, args, { cwd, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/**
 * `test-renet-go`. One unit per Go package under `pkg/` and `cmd/`, from `go list` itself
 * rather than a hand-rolled directory walk -- `go list` is the one authority on what a
 * `go test ./...` invocation would actually build, build tags and all. Measured against the
 * real tree 2026-09-26: 83 packages, matching this plan's own section 3 count.
 *
 * NO MUTEX GROUP YET for the subscription/root/btrfs/eBPF/CSI packages T2.14 pins to one
 * leg -- that pinning is T2.14's own box (the renet submodule PR), not this enumerator's;
 * adding an unverified guess at which packages need it would be exactly the kind of
 * speculative extra the operator's constraint on this dispatch rules out.
 */
export async function renetGoUnits(repoRoot: string): Promise<Unit[]> {
  const cwd = path.join(repoRoot, 'private', 'renet');
  // -buildvcs=false: a listing needs no VCS stamp, and the stamp runs `git status` in the submodule, which died of SIGBUS under ci:quick load on 2026-09-30 ("error obtaining VCS status: signal: bus error") while other gates were rewriting the index.
  const out = run('go', ['list', '-buildvcs=false', './pkg/...', './cmd/...'], cwd);
  const ids = out
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (ids.length === 0) {
    throw new Error(
      `VACUOUS: renetGoUnits: "go list ./pkg/... ./cmd/..." in ${cwd} returned no packages.`
    );
  }
  return ids.map((id) => ({ id }));
}

/**
 * `test-renet-integration`. One unit per pytest file under `tests/integration`, by file
 * listing rather than `pytest --collect-only`: the files ARE the units the plan's own table
 * asks for ("pytest file (14 in `private/renet/tests/integration`)"), and a file listing
 * needs no Python environment to be correct, matching `laneCapabilities`'s own "no
 * dependency in the fast lane" reasoning for why it hand-parses YAML instead of importing a
 * parser.
 */
export async function renetIntegrationUnits(repoRoot: string): Promise<Unit[]> {
  const dir = path.join(repoRoot, 'private', 'renet', 'tests', 'integration');
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith('test_') && f.endsWith('.py'))
    .sort();
  if (files.length === 0) {
    throw new Error(`VACUOUS: renetIntegrationUnits: ${dir} holds no test_*.py file.`);
  }
  return files.map((f) => ({ id: `renet-integration:${f}` }));
}

const TUTORIAL_DOC_RE = /^tutorial-(.+)\.mdx$/;
const ORDER_RE = /^order:\s*(\d+)\s*$/m;

/**
 * `ops-tutorials`. One unit per tutorial, independent -- per the operator's D-W4 revision
 * ("make every tutorial self-contained, then shard by tutorial", replacing the earlier
 * contiguous-segment and `needs`-chained design this box's own text still describes -- the
 * later ruling supersedes it). Order and membership come from the SAME source
 * `.ci/tutorials/run-sequence.sh` already treats as the single source of truth: the `order:`
 * frontmatter of `packages/www/src/content/docs/en/tutorial-*.mdx`, cross-checked one-to-one
 * against `.ci/tutorials/tutorial-<slug>.sh`. A doc with no script, or a script with no doc,
 * is drift there and a refusal here, for the same reason.
 */
export async function opsTutorialUnits(repoRoot: string): Promise<Unit[]> {
  const docsDir = path.join(repoRoot, 'packages', 'www', 'src', 'content', 'docs', 'en');
  const scriptsDir = path.join(repoRoot, '.ci', 'tutorials');
  const pairs: { order: number; slug: string }[] = [];
  for (const name of fs.readdirSync(docsDir)) {
    const m = TUTORIAL_DOC_RE.exec(name);
    if (m === null) continue;
    const slug = m[1] as string;
    const text = fs.readFileSync(path.join(docsDir, name), 'utf-8');
    const orderMatch = ORDER_RE.exec(text);
    if (orderMatch === null) {
      throw new Error(`opsTutorialUnits: ${name} has no "order:" frontmatter.`);
    }
    pairs.push({ order: Number(orderMatch[1]), slug });
  }
  if (pairs.length === 0) {
    throw new Error(`VACUOUS: opsTutorialUnits: ${docsDir} holds no tutorial-*.mdx file.`);
  }
  pairs.sort((a, b) => a.order - b.order);
  const drift: string[] = [];
  for (const { slug } of pairs) {
    if (!fs.existsSync(path.join(scriptsDir, `tutorial-${slug}.sh`))) {
      drift.push(`doc tutorial-${slug}.mdx has no script tutorial-${slug}.sh`);
    }
  }
  for (const f of fs.readdirSync(scriptsDir)) {
    const m = /^tutorial-(.+)\.sh$/.exec(f);
    if (m === null) continue;
    if (!pairs.some((p) => p.slug === (m[1] as string))) {
      drift.push(`script ${f} has no doc tutorial-${m[1] as string}.mdx`);
    }
  }
  if (drift.length > 0) {
    throw new Error(
      `opsTutorialUnits: docs/scripts drift:\n${drift.map((d) => `  - ${d}`).join('\n')}`
    );
  }
  // No `needs`: D-W4 makes every tutorial self-contained, so units are independent.
  return pairs.map(({ slug }) => ({ id: `tutorial:${slug}` }));
}

/** The portal crawl, which runs in legs of its own (the `crawl-*` entries of test-account-e2e's matrix in ct-tests.yml, one per role) and so is no unit of the shard legs. */
export const ACCOUNT_CRAWL_SPEC = '30-crawl/30-01-crawl.test.ts';

/**
 * `test-account-e2e`. One unit per spec file but the crawl (ACCOUNT_CRAWL_SPEC), except every file
 * under `10-stripe/` folds into ONE mutex unit: the plan's own table records that only the
 * leg holding that unit may start `stripe listen`, because two listeners on one sandbox
 * both receive every webhook.
 */
export async function accountE2eUnits(repoRoot: string): Promise<Unit[]> {
  const dir = path.join(repoRoot, 'private', 'account', 'e2e', 'tests');
  const files: string[] = [];
  const walk = (rel: string): void => {
    for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) walk(childRel);
      else if (entry.isFile() && entry.name.endsWith('.test.ts')) files.push(childRel);
    }
  };
  walk('');
  if (files.length === 0) {
    throw new Error(`VACUOUS: accountE2eUnits: ${dir} holds no *.test.ts file.`);
  }
  if (!files.includes(ACCOUNT_CRAWL_SPEC)) {
    throw new Error(
      `accountE2eUnits: ${ACCOUNT_CRAWL_SPEC} is gone from ${dir}. It is left out of the legs because the crawl-* legs of test-account-e2e run it; name its new path here and check their titles.`
    );
  }
  files.sort((a, b) => Number(a > b) - Number(a < b));
  return files
    .filter((f) => f !== ACCOUNT_CRAWL_SPEC)
    .map((f) => ({
      id: `account-e2e:${f}`,
      // 10-stripe and 12-stripe-e2e both drive the one real Stripe sandbox, so they share a leg (CI run 36277725732 scattered 12-stripe-e2e with no webhook forwarder).
      mutex:
        f.startsWith('10-stripe/') || f.startsWith('12-stripe-e2e/')
          ? 'account-e2e-stripe-sandbox'
          : undefined,
    }));
}

interface PlaywrightListSuite {
  suites?: PlaywrightListSuite[];
  specs?: { file?: string }[];
}
interface PlaywrightListReport {
  suites?: PlaywrightListSuite[];
}

function collectFiles(suite: PlaywrightListSuite, into: Set<string>): void {
  for (const spec of suite.specs ?? []) {
    if (typeof spec.file === 'string' && spec.file !== '') into.add(spec.file);
  }
  for (const child of suite.suites ?? []) collectFiles(child, into);
}

/**
 * `test-e2e-workers`. One unit per spec FILE (not per test), read from Playwright's own
 * `--list --reporter=json` rather than a directory walk, so a file excluded by the config's
 * own `testMatch`/`testIgnore` cannot silently appear as a unit that never runs. Verified
 * against the real tree 2026-09-26: 26 files, no browsers launched (`--list` only
 * enumerates).
 *
 * `13-postgres-fork-isolation`'s own 3-describe split (the plan's per-job table) is T2.12's
 * dependency-probe work, not this enumerator's -- it is one unit here until that lands.
 */
export async function e2eWorkersUnits(repoRoot: string): Promise<Unit[]> {
  const cwd = path.join(repoRoot, 'packages', 'e2e-tests');
  const out = run('npx', ['playwright', 'test', '--list', '--reporter=json'], cwd);
  let parsed: PlaywrightListReport;
  try {
    parsed = JSON.parse(out) as PlaywrightListReport;
  } catch (err) {
    throw new Error(
      `e2eWorkersUnits: "playwright test --list --reporter=json" did not print JSON: ${err instanceof Error ? err.message : String(err)}`
    );
  }
  const files = new Set<string>();
  for (const suite of parsed.suites ?? []) collectFiles(suite, files);
  if (files.size === 0) {
    throw new Error('e2eWorkersUnits: playwright --list enumerated zero spec files.');
  }
  return [...files]
    .sort((a, b) => Number(a > b) - Number(a < b))
    .map((f) => ({ id: `e2e-workers:${f}` }));
}

const TESTPATHS_RE = /testpaths\s*=\s*\[([^\]]*)\]/;

/**
 * `quality-pytest`. One unit per `test_*.py` file under every root `pyproject.toml`'s
 * `[tool.pytest.ini_options].testpaths` names -- read from that file rather than run
 * through pytest itself, because pytest is not guaranteed to be installed wherever this
 * enumerator runs (`check_pytest.py`'s own docstring: exit 77 means "not available", not
 * "failed"), while the config file always is. A root appearing twice (`.ci/rediacc_ci/tests`
 * and its own `.../tests/gates` subdirectory are both listed, deliberately, per
 * `pyproject.toml`'s comment on why) is de-duplicated by absolute path, so a file under both
 * is one unit, not two.
 */
/**
 * `quality-pytest`'s cross-file `xdist_group`s, as `mutex` -- the plan's own P2c table
 * ("file units with xdist groups as mutex"). `--dist loadgroup` (pyproject.toml addopts)
 * only ever serialises items WITHIN one pytest session, so this buys nothing for two
 * separate CI runners' separate checkouts; it matters for `npm run ci -- --lane
 * quality-pytest --shard i/N` reproducing two legs against the SAME local tree, where
 * two of a group's files landing on two legs run concurrently is exactly the shared-
 * resource race `.ci/rediacc_ci/xdist_groups.py`'s module docstring describes.
 *
 * HAND-DERIVED, NOT RE-COMPUTED HERE, and that is a deliberate choice, not a shortcut
 * skipped for time: the real derivation imports every module and asks `xdist_groups
 * .group_for()`, which needs a working Python/pytest environment this enumerator's own
 * docstring says NOT to assume. So the groups below are the ones with more than one
 * FILE, found by grepping the corpus for every module-level `XDIST_GROUP = ...` and
 * `pytest.mark.xdist_group(...)` declaration (re-derived 2026-10-05, PLAN-prepush-full-cpu
 * PF14-PF17; `.ci/rediacc_ci/xdist_groups.py` carries the mechanism). Every OTHER declared
 * group is confined to a single file, so it needs no cross-file placement care and is not
 * listed. The retired groups are gone on purpose: `ports` (test_core_account.py now marks
 * only its own items, each group named for its resource and confined to that file),
 * `housekeeping-cleanup-versions` and `hooks-delegates` (PF17: the floor test reads its
 * own source, and each suite runs under a private TMPDIR). If a group grows a second
 * file, this table is the one to update.
 *
 *   "real-tree"    test_gate_runner_advice.py only, a reader: its BASH_TWIN
 *                  ("test-runner-advice.sh") resolves into the group through gates.lock.json's
 *                  `tree:` declarations (xdist_groups.real_tree_twins). The four writers
 *                  plant into copies now and declare nothing.
 *   "hooks-guards" test_guards_process_table.py (XDIST_GROUP = "hooks-guards") and
 *                  test_hooks_procs.py, which marks three of its own items with that
 *                  module's XDIST_GROUP via `@pytest.mark.xdist_group(test_guards_process_table.XDIST_GROUP)`
 *   "hooks-fixtures" test_hooks_fixtures.py and test_pr_body_guards_repo_scope.py, which
 *                  both mark items `@pytest.mark.xdist_group("hooks-fixtures")`
 */
const PYTEST_XDIST_MUTEX_GROUPS: Readonly<Record<string, readonly string[]>> = {
  'quality-pytest-real-tree': ['.ci/rediacc_ci/tests/gates/test_gate_runner_advice.py'],
  'quality-pytest-hooks-guards': [
    '.claude/rediacc_hooks/tests/test_guards_process_table.py',
    '.claude/rediacc_hooks/tests/test_hooks_procs.py',
  ],
  'quality-pytest-hooks-fixtures': [
    '.claude/rediacc_hooks/tests/test_hooks_fixtures.py',
    '.claude/rediacc_hooks/tests/test_pr_body_guards_repo_scope.py',
  ],
};

export async function qualityPytestUnits(repoRoot: string): Promise<Unit[]> {
  const pyproject = fs.readFileSync(path.join(repoRoot, 'pyproject.toml'), 'utf-8');
  const m = TESTPATHS_RE.exec(pyproject);
  if (m === null) {
    throw new Error(
      'qualityPytestUnits: pyproject.toml has no [tool.pytest.ini_options].testpaths.'
    );
  }
  const roots = [...(m[1] as string).matchAll(/"([^"]+)"/g)].map((mm) => mm[1] as string);
  if (roots.length === 0) {
    throw new Error('VACUOUS: qualityPytestUnits: testpaths parsed to zero roots.');
  }
  const seen = new Map<string, string>();
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.startsWith('test_') && entry.name.endsWith('.py')) {
        seen.set(fs.realpathSync(full), path.relative(repoRoot, full));
      }
    }
  };
  for (const root of roots) {
    const dir = path.join(repoRoot, root);
    if (fs.existsSync(dir)) walk(dir);
  }
  if (seen.size === 0) {
    throw new Error(`qualityPytestUnits: testpaths ${roots.join(', ')} hold no test_*.py file.`);
  }
  const relToMutex = new Map<string, string>();
  for (const [group, rels] of Object.entries(PYTEST_XDIST_MUTEX_GROUPS)) {
    for (const rel of rels) relToMutex.set(rel, group);
  }
  return [...seen.values()]
    .sort((a, b) => Number(a > b) - Number(a < b))
    .map((rel) => {
      const mutex = relToMutex.get(rel);
      return mutex === undefined ? { id: `pytest:${rel}` } : { id: `pytest:${rel}`, mutex };
    });
}

/**
 * `check:ci-account-server` (PLAN-ciquick-gate-contract K7). One unit per vitest file the account suite includes (`vitest.config.ts` `include`: tests/integration, tests/pricing, tests/unit under private/account), id `account-server:<path under private/account>`. NOT in LANE_ENUMERATORS: that table is for sharded test lanes and the coverage and budget gates demand a shard manifest of every lane in it; this gate is one step whose units only carry (`account-unit-carry.ts`).
 */
export async function accountServerUnits(repoRoot: string): Promise<Unit[]> {
  const base = path.join(repoRoot, 'private', 'account');
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile() && e.name.endsWith('.test.ts')) out.push(path.relative(base, full));
    }
  };
  for (const d of ['tests/integration', 'tests/pricing', 'tests/unit']) {
    if (fs.existsSync(path.join(base, d))) walk(path.join(base, d));
  }
  if (out.length === 0)
    throw new Error(`VACUOUS: accountServerUnits: ${base} holds no vitest file.`);
  return out
    .sort((a, b) => Number(a > b) - Number(a < b))
    .map((rel) => ({ id: `account-server:${rel}` }));
}

/** The T2.7 test lanes, each to its enumerator. A lane absent here has no enumerator yet. */
export const LANE_ENUMERATORS: Readonly<Record<string, UnitEnumerator>> = {
  'test-e2e-workers': e2eWorkersUnits,
  'test-account-e2e': accountE2eUnits,
  'test-renet-go': renetGoUnits,
  'test-renet-integration': renetIntegrationUnits,
  'quality-pytest': qualityPytestUnits,
  'ops-tutorials': opsTutorialUnits,
};

export async function unitsFrom(lane: string, repoRoot: string): Promise<Unit[]> {
  const enumerator = LANE_ENUMERATORS[lane];
  if (enumerator === undefined) {
    throw new Error(
      `unitsFrom: lane "${lane}" has no declared enumerator. Known lanes: ` +
        `${Object.keys(LANE_ENUMERATORS)
          .sort((a, b) => Number(a > b) - Number(a < b))
          .join(', ')}.`
    );
  }
  return enumerator(repoRoot);
}
