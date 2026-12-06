/**
 * Control for scripts/lib/vitest-run-tmp.ts, the `globalSetup` every vitest config lists (PLAN-host-temp-disposal HT7).
 *
 * A fixture project whose one test leaks `mkdtempSync(tmpdir())` is run by a REAL `vitest run` under a fresh outer TMPDIR:
 *   - WITH the globalSetup the outer TMPDIR holds nothing afterwards (the leak went under the removed run dir);
 *   - WITHOUT it (the planted defect) the outer TMPDIR holds the leak, which proves the "holds nothing" verdict could fail;
 *   - a repo vitest config that drops the globalSetup is caught by the config scan.
 *
 * The same setup takes the run's workers from the machine-wide core lease (.ci/rediacc_ci/core_lease.py). Over a temp pool:
 *   - beside one other live run on a 2-token pool, a real `vitest run` asked for 3 workers runs its 3 files one at a time, and the pool is whole again afterwards;
 *   - under a grant already held (the planted control: the setup leases nothing) the same run overlaps its files, which proves the "one at a time" verdict could fail;
 *   - a run naming one file holds one token while its test runs, and a run naming none holds its whole share;
 *   - a full pool ends the bounded wait at one unleased worker, an unusable pool leaves the width alone, and CI takes no lease.
 *
 *   npx tsx scripts/__tests__/vitest-run-tmp.control.ts
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { ramFilesystemIn, removeTree, shared } from '../lib/runtmp.js';
import { holdCoreLease, recordGrant } from '../lib/vitest-run-tmp.js';

const REPO = path.resolve(import.meta.dirname, '../..');
const SETUP = path.join(REPO, 'scripts/lib/vitest-run-tmp.ts');
const VITEST = path.join(REPO, 'node_modules/.bin/vitest');
const LEASE_PY = path.join(REPO, '.ci/rediacc_ci/core_lease.py');
/** Names the grant contract and CI set; a lease case starts from an environment without them, so the enclosing gate's own grant never reaches the fixture. */
const GRANT_VARS = [
  'CI_CORE_LEASE_HELD',
  'CI_RUNNER_CORES',
  'VITEST_MAX_WORKERS',
  'REDIACC_VITEST_LEASE_WORKERS',
  'CI',
  'GITHUB_ACTIONS',
];

let bad = 0;
function check(ok: boolean, what: string): void {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) bad += 1;
}

/** True when the config source, comments removed, has a `globalSetup: [...]` array that names the setup file. */
function listsGlobalSetup(src: string): boolean {
  // Strings are matched first and kept, so a glob such as 'src/*.ts' never opens a block comment and `//` inside a URL never opens a line comment.
  const code = src.replace(
    /('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    (_m, str: string | undefined) => str ?? ''
  );
  return /globalSetup\s*:\s*\[[^\]]*scripts\/lib\/vitest-run-tmp\.ts/.test(code);
}

/** Runs the leaking fixture under a fresh outer TMPDIR; returns the entries left there and vitest's exit code. */
function runFixture(withSetup: boolean): { left: string[]; rc: number | null; out: string } {
  const root = fs.mkdtempSync(path.join(shared('vitest-run-tmp-ctl-'), 'case-'));
  const outer = path.join(root, 'outer');
  const proj = path.join(root, 'proj');
  fs.mkdirSync(outer, { mode: 0o700 });
  fs.mkdirSync(proj);
  fs.writeFileSync(
    path.join(proj, 'vitest.config.mjs'),
    `export default { test: { globals: true, include: ['leak.test.mjs']${
      withSetup ? `, globalSetup: [${JSON.stringify(SETUP)}]` : ''
    } } };\n`
  );
  fs.writeFileSync(
    path.join(proj, 'leak.test.mjs'),
    "import fs from 'node:fs';\nimport os from 'node:os';\nimport path from 'node:path';\n" +
      "test('leaks a temp dir', () => { fs.mkdtempSync(path.join(os.tmpdir(), 'leaky-')); });\n"
  );
  const res = spawnSync(
    VITEST,
    ['run', '--root', proj, '--config', path.join(proj, 'vitest.config.mjs')],
    { cwd: proj, env: { ...process.env, TMPDIR: outer }, encoding: 'utf8' }
  );
  const left = fs.readdirSync(outer);
  removeTree(root);
  return { left, rc: res.status, out: `${res.stdout}${res.stderr}` };
}

/** The environment of a lease case: the caller's without the grant names, the pool pointed at `pool` with `tokens` tokens. */
function leaseEnv(
  pool: string,
  tokens: number,
  extra: Record<string, string> = {}
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of GRANT_VARS) delete env[k];
  return {
    ...env,
    REDIACC_CORE_LEASE_DIR: pool,
    REDIACC_CORE_LEASE_TOKENS: String(tokens),
    ...extra,
  };
}

function freeTokens(env: NodeJS.ProcessEnv): number {
  const res = spawnSync('python3', [LEASE_PY, 'free'], { env, encoding: 'utf8' });
  return res.status === 0 ? Number.parseInt(res.stdout.trim(), 10) : -1;
}

function pause(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

const OTHER_RUN_REFUSAL = 'otherRun refuses a pool outside its root';

/** A second live run on the pool: a broker that holds its run marker (and `take` tokens) until `stop()`. */
function otherRun(env: NodeJS.ProcessEnv, take: number, root: string): { stop: () => void } {
  const pool = env.REDIACC_CORE_LEASE_DIR;
  // Refused rather than defaulted: an unset pool would put the output at `../broker-N.out` under the process cwd, and a
  // pool outside root would put it beside that pool; either way outside the mkdtemp root the declaration below names.
  const rel = pool ? path.relative(root, pool) : '';
  if (!pool || rel === '' || rel.startsWith('..') || path.isAbsolute(rel))
    throw new Error(
      `${OTHER_RUN_REFUSAL}: REDIACC_CORE_LEASE_DIR=${pool ?? '(unset)'}, root ${root}`
    );
  const out = path.join(pool, '..', `broker-${take}.out`);
  // tree-write: safe the pool is checked above to sit under root, so the output beside it does too
  const fd = fs.openSync(out, 'w');
  const child = spawn('python3', [LEASE_PY, 'broker', '--label', 'control'], {
    env,
    stdio: ['pipe', fd, 'inherit'],
  });
  fs.closeSync(fd);
  child.stdin?.write(
    `${JSON.stringify(take > 0 ? { op: 'acquire', min: take, max: take } : { op: 'free' })}\n`
  );
  const deadline = Date.now() + 20_000;
  while (!fs.readFileSync(out, 'utf8').includes('\n') && Date.now() < deadline) pause(20);
  return {
    stop: () => {
      child.stdin?.end();
      child.kill();
    },
  };
}

interface LeaseMark {
  start: number;
  end: number;
  /** The pool's free count while the test ran. */
  free: number;
  cores: string;
  held: string;
}

interface LeaseRun {
  rc: number | null;
  out: string;
  /** The most test files that ran at one instant. */
  overlap: number;
  seen: LeaseMark[];
}

/** Runs a fixture of 3 sleeping test files under a real `vitest run` with the globalSetup, in `env`, with `args` after `run`. */
function runLeaseFixture(root: string, env: NodeJS.ProcessEnv, args: string[]): LeaseRun {
  const proj = fs.mkdtempSync(path.join(root, 'proj-'));
  const marks = path.join(proj, 'marks');
  fs.mkdirSync(marks);
  fs.writeFileSync(
    path.join(proj, 'vitest.config.mjs'),
    `export default { test: { globals: true, include: ['*.test.mjs'], globalSetup: [${JSON.stringify(SETUP)}] } };\n`
  );
  for (const name of ['a', 'b', 'c']) {
    fs.writeFileSync(
      path.join(proj, `${name}.test.mjs`),
      "import { spawnSync } from 'node:child_process';\nimport fs from 'node:fs';\n" +
        `test('sleeps ${name}', async () => {\n` +
        '  const start = Date.now();\n' +
        `  const free = spawnSync('python3', [${JSON.stringify(LEASE_PY)}, 'free'], { encoding: 'utf8' }).stdout.trim();\n` +
        '  await new Promise((r) => setTimeout(r, 1500));\n' +
        `  fs.writeFileSync(${JSON.stringify(`${marks}/${name}.json`)}, JSON.stringify({ start, end: Date.now(), free: Number(free), ` +
        "cores: process.env.CI_RUNNER_CORES ?? '', held: process.env.CI_CORE_LEASE_HELD ?? '' }));\n" +
        '});\n'
    );
  }
  const res = spawnSync(
    VITEST,
    ['run', '--root', proj, '--config', path.join(proj, 'vitest.config.mjs'), ...args],
    { cwd: proj, env, encoding: 'utf8' }
  );
  const seen = fs
    .readdirSync(marks)
    .map((f) => JSON.parse(fs.readFileSync(path.join(marks, f), 'utf8')) as LeaseMark);
  const overlap = Math.max(
    0,
    ...seen.map((r) => seen.filter((o) => o.start < r.end && r.start < o.end).length)
  );
  return { rc: res.status, out: `${res.stdout}${res.stderr}`, overlap, seen };
}

function leaseControls(): void {
  const root = fs.mkdtempSync(path.join(shared('vitest-core-lease-ctl-'), 'case-'));
  const poolOf = (name: string): string => {
    const dir = path.join(root, name, 'pool');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    return dir;
  };

  // Beside one other live run on a 2-token pool the share is 1: three files asked for at 3 workers run one at a time.
  const shareEnv = leaseEnv(poolOf('share'), 2, { VITEST_MAX_WORKERS: '3' });
  const other = otherRun(shareEnv, 0, root);
  const leased = runLeaseFixture(root, shareEnv, []);
  check(leased.rc === 0, `lease: the fixture passes under the leased setup (rc ${leased.rc})`);
  if (leased.rc !== 0) console.log(leased.out);
  check(
    leased.seen.length === 3 && leased.overlap === 1,
    `lease: beside one other run on a 2-token pool, 3 files asked for at 3 workers run one at a time (overlap ${leased.overlap} of ${leased.seen.length})`
  );
  check(
    leased.seen.every((r) => r.cores === '1' && r.held === '1' && r.free === 1),
    `lease: every test sees a held grant of 1, and 1 of 2 tokens free (${JSON.stringify(leased.seen)})`
  );
  check(
    freeTokens(shareEnv) === 2,
    `lease: the pool is whole once the run ends (free ${freeTokens(shareEnv)} of 2)`
  );
  // The planted control: with a grant already held the setup leases nothing, and the same request overlaps.
  const planted = runLeaseFixture(root, { ...shareEnv, CI_CORE_LEASE_HELD: '1' }, []);
  check(
    planted.rc === 0 && planted.overlap > 1,
    `lease CONTROL: under a grant already held the setup takes no lease and the files overlap (rc ${planted.rc}, overlap ${planted.overlap})`
  );
  check(
    planted.seen.every((r) => r.free === 2),
    `lease CONTROL: no token is held under an enclosing grant (free seen ${JSON.stringify(planted.seen.map((r) => r.free))})`
  );
  other.stop();

  // A run naming its files asks for one token per file; a run naming none asks for its whole share.
  const argEnv = leaseEnv(poolOf('args'), 4);
  const one = runLeaseFixture(root, argEnv, ['a.test.mjs']);
  check(
    one.rc === 0 && one.seen.length === 1 && one.seen[0]?.free === 3,
    `lease: a run naming one file holds one token of 4 (rc ${one.rc}, free seen ${JSON.stringify(one.seen.map((r) => r.free))})`
  );
  const all = runLeaseFixture(root, argEnv, []);
  check(
    all.rc === 0 && all.seen.length === 3 && all.seen.every((r) => r.free === 0),
    `lease CONTROL: a run naming no file holds the whole pool of 4 (rc ${all.rc}, free seen ${JSON.stringify(all.seen.map((r) => r.free))})`
  );

  // An env with no pool, or a pool outside root, is refused before anything is written (reviews 21112612.1, 9a8261be.1-.2,
  // 1d877026.1-.2). The unset probe runs from root/cwd-probe, where a cwd-relative `../broker-0.out` default would land at
  // root/broker-0.out; the outside probe names a pool in a second mkdtemp dir, where a helper that trusted it would write.
  const probeCwd = path.join(root, 'cwd-probe');
  fs.mkdirSync(probeCwd, { recursive: true });
  const outside = fs.mkdtempSync(path.join(shared('vitest-core-lease-outside-'), 'case-'));
  const refusal = (env: NodeJS.ProcessEnv): string => {
    const before = process.cwd();
    process.chdir(probeCwd);
    try {
      otherRun(env, 0, root).stop();
      return '(not refused)';
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    } finally {
      process.chdir(before);
    }
  };
  const noPool = { ...leaseEnv(poolOf('nopool'), 1) };
  delete noPool.REDIACC_CORE_LEASE_DIR;
  const unsetSays = refusal(noPool);
  check(
    unsetSays.startsWith(OTHER_RUN_REFUSAL) &&
      !fs.existsSync(path.join(root, 'broker-0.out')) &&
      !fs.existsSync(path.join(probeCwd, 'broker-0.out')),
    `lease CONTROL: the broker helper refuses an env with no pool and writes nothing beside the cwd (${unsetSays})`
  );
  const outsideSays = refusal(leaseEnv(path.join(outside, 'pool'), 1));
  check(
    outsideSays.startsWith(OTHER_RUN_REFUSAL) && !fs.existsSync(path.join(outside, 'broker-0.out')),
    `lease CONTROL: the broker helper refuses a pool outside its root and writes nothing there (${outsideSays})`
  );
  fs.rmSync(outside, { recursive: true, force: true });

  // A full pool: the bounded wait ends at one unleased worker.
  const fullEnv = leaseEnv(poolOf('full'), 2);
  const hog = otherRun(fullEnv, 2, root);
  const short = holdCoreLease({ env: fullEnv, cwd: root, waitSeconds: 1 });
  check(
    short.state === 'short' && short.workers === 1,
    `lease: a full pool ends the wait at one unleased worker (${short.state}, workers ${short.workers})`
  );
  hog.stop();
  const freed = holdCoreLease({ env: fullEnv, cwd: root, waitSeconds: 20 });
  check(
    freed.state === 'held' && freed.workers === 2,
    `lease CONTROL: the same pool, freed, grants both tokens (${freed.state}, workers ${freed.workers})`
  );
  check(freeTokens(fullEnv) === 0, 'lease: a held grant shows in the pool');
  freed.release();
  const deadline = Date.now() + 10_000;
  while (freeTokens(fullEnv) !== 2 && Date.now() < deadline) pause(50);
  check(freeTokens(fullEnv) === 2, 'lease: release() returns the tokens');

  // A later project of the same run leases nothing after ANY grant that fixed a width, a short one included.
  const envKeys = [
    'CI_RUNNER_CORES',
    'CI_CORE_LEASE_HELD',
    'REDIACC_VITEST_LEASE_WORKERS',
  ] as const;
  const keep = envKeys.map((k) => [k, process.env[k]] as const);
  for (const k of envKeys) delete process.env[k];
  recordGrant({ state: 'short', workers: 1, release: () => undefined });
  check(
    process.env.REDIACC_VITEST_LEASE_WORKERS === '1' &&
      process.env.CI_CORE_LEASE_HELD === undefined &&
      process.env.CI_RUNNER_CORES === undefined,
    `lease: a short grant is recorded for the run's later projects, with no held-token marks (taken ${process.env.REDIACC_VITEST_LEASE_WORKERS}, held ${process.env.CI_CORE_LEASE_HELD})`
  );
  for (const k of envKeys) delete process.env[k];
  recordGrant({ state: 'held', workers: 2, release: () => undefined });
  check(
    process.env.REDIACC_VITEST_LEASE_WORKERS === '2' &&
      process.env.CI_CORE_LEASE_HELD === '1' &&
      process.env.CI_RUNNER_CORES === '2',
    'lease CONTROL: a held grant records the workers and the held-token marks'
  );
  for (const k of envKeys) delete process.env[k];
  recordGrant({ state: 'unusable', release: () => undefined });
  check(
    envKeys.every((k) => process.env[k] === undefined),
    'lease CONTROL: an unusable lease records nothing, so a later project asks again'
  );
  for (const [k, v] of keep) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }

  // An unusable pool (its directory is a file) leaves the width alone; CI and an enclosing grant take no lease.
  const notDir = path.join(root, 'not-a-dir');
  fs.writeFileSync(notDir, '');
  const unusable = holdCoreLease({ env: leaseEnv(notDir, 2), cwd: root, waitSeconds: 5 });
  check(
    unusable.state === 'unusable' && unusable.workers === undefined,
    `lease: an unusable pool leaves the width alone (${unusable.state}, workers ${unusable.workers})`
  );
  for (const [name, extra] of [
    ['CI', { CI: 'true' }],
    ['an enclosing grant', { CI_CORE_LEASE_HELD: '1' }],
  ] as const) {
    const skipped = holdCoreLease({ env: leaseEnv(poolOf('skip'), 2, extra), cwd: root });
    check(
      skipped.state === 'skipped' && skipped.workers === undefined,
      `lease: ${name} takes no lease (${skipped.state})`
    );
  }
  removeTree(root);
}

function main(): void {
  // The lease is fcntl-based and the setup skips it on Windows, so its controls have nothing to drive there.
  if (process.platform !== 'win32') leaseControls();
  const guarded = runFixture(true);
  check(
    guarded.rc === 0,
    `fixture passes under vitest run with the globalSetup (rc ${guarded.rc})`
  );
  if (guarded.rc !== 0) console.log(guarded.out);
  check(
    guarded.left.length === 0,
    `with the globalSetup the outer TMPDIR holds nothing (left: ${JSON.stringify(guarded.left)})`
  );
  const planted = runFixture(false);
  check(planted.rc === 0, `fixture passes without the globalSetup (rc ${planted.rc})`);
  check(
    planted.left.some((n) => n.startsWith('leaky-')),
    `without the globalSetup the leak lands in the outer TMPDIR (planted-defect control; left: ${JSON.stringify(planted.left)})`
  );

  const configs = [
    ...fs.readdirSync(path.join(REPO, 'packages')).map((d) => `packages/${d}`),
    ...fs.readdirSync(path.join(REPO, 'workers')).map((d) => `workers/${d}`),
  ].flatMap((dir) =>
    ['vitest.config.ts', 'vitest.config.mjs']
      .map((f) => path.join(REPO, dir, f))
      .filter((f) => fs.existsSync(f))
  );
  // A scan that finds no config checks nothing; 10 configs on 2026-11-26, and the floor only catches a broken walk. A config that drops its globalSetup is the per-config check below, not the count.
  const MIN_VITEST_CONFIGS = 10;
  check(
    configs.length >= MIN_VITEST_CONFIGS,
    `the config scan found ${configs.length} vitest configs (at least ${MIN_VITEST_CONFIGS})`
  );
  const live =
    "globalSetup: [fileURLToPath(new URL('../../scripts/lib/vitest-run-tmp.ts', import.meta.url))],";
  check(
    listsGlobalSetup(`export default { test: { ${live} } };`),
    'CONTROL (scan): a live globalSetup line is accepted'
  );
  check(
    !listsGlobalSetup(`export default { test: { // ${live}\n } };`),
    'CONTROL (scan): a line-commented globalSetup is refused'
  );
  check(
    !listsGlobalSetup(`export default { test: { /* ${live} */ } };`),
    'CONTROL (scan): a block-commented globalSetup is refused'
  );
  check(
    listsGlobalSetup(
      `export default { test: { include: ['src/*.ts'], ${live} exclude: ['test/**/x.ts'] } };`
    ),
    'CONTROL (scan): globs holding a comment opener do not swallow a live globalSetup line (review 4ac9adcd.2)'
  );
  check(
    !listsGlobalSetup("const p ='scripts/lib/vitest-run-tmp.ts';\nexport default { test: {} };"),
    'CONTROL (scan): the path outside a globalSetup array is refused'
  );
  // CONTROL (runtmp.ts onRamFilesystem, review aca7dc2d.1): a fabricated mount table drives the longest-mount ranking and the octal unescape.
  const table = [
    'rootfs / ext4 rw 0 0',
    'tmpfs /tmp tmpfs rw 0 0',
    'ext4 /tmp/disk ext4 rw 0 0',
    'tmpfs /mnt/my\\040ram tmpfs rw 0 0',
    'ramfs /mnt/rf ramfs rw 0 0',
  ].join('\n');
  check(
    ramFilesystemIn(table, '/tmp/x'),
    'CONTROL (ram): a path under a tmpfs /tmp is on a RAM filesystem'
  );
  check(
    !ramFilesystemIn(table, '/tmp/disk/x'),
    'CONTROL (ram): the longer ext4 mount under a tmpfs /tmp wins'
  );
  check(
    !ramFilesystemIn(table, '/var/tmp/x'),
    'CONTROL (ram): a path outside every tmpfs falls to the root mount'
  );
  check(
    ramFilesystemIn(table, '/mnt/my ram/x'),
    'CONTROL (ram): an octal-escaped mount point is unescaped before matching'
  );
  check(
    ramFilesystemIn(table, '/mnt/rf'),
    'CONTROL (ram): ramfs counts and the mount point itself is inside'
  );
  check(
    !ramFilesystemIn(table, '/tmpfoo/x'),
    'CONTROL (ram): a sibling sharing a name prefix is not under the mount'
  );
  for (const cfg of configs) {
    check(
      listsGlobalSetup(fs.readFileSync(cfg, 'utf8')),
      `${path.relative(REPO, cfg)} lists the globalSetup`
    );
  }
  console.log(
    bad === 0 ? 'vitest-run-tmp controls: all passed' : `vitest-run-tmp controls: ${bad} failed`
  );
  process.exitCode = bad === 0 ? 0 : 1;
}

main();
