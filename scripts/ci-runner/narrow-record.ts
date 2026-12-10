/**
 * The lease narrow record: what `npm run ci -- --narrow` judged in a lease tree, kept where the land queue can read it (operator rulings #8c525042 item 3 and #9f7d2560: a lease enqueue requires a green lease-anchored narrow record).
 *
 * WHERE. `<git-common-dir>/rediacc-lease-narrow/<lease id>.json`, the lease id being the basename of the lease tree (`.claude/worktrees/<id>`, detected by quick-clone.ts `leaseMainOf`). One file per lease; each narrow run replaces it through a temp file and a rename, so a reader never sees half a record. Outside a lease nothing is written. A failed write is one stderr line naming the path and never changes the run's exit code.
 *
 * THE JSON CONTRACT (schema 1), read by Python as plain JSON (`json.load`):
 *
 *     {
 *       "schema": 1,
 *       "lease": "<lease id>",
 *       "tree": "<HEAD^{tree} at the run's start, '' when HEAD moved during the run or a submodule disagreed with its gitlink>",
 *       "head": "<HEAD sha>",
 *       "clean": true,               // the lease tree had no dirty or untracked path at the end, and its status did not change during the run
 *       "at": "<ISO 8601 UTC, when the run finished>",
 *       "exitCode": 0,               // the VERDICT: 0 when every gate in "gates" is ok; the outside gates do not count
 *       "runExit": 0,                // the runner's own exit code, outside gates included
 *       "gates": ["<id>", ...],      // the selected ids the verdict covers, sorted
 *       "failed": ["<id>", ...],     // the ids in "gates" not ok (fail, skipped, blocked, or no result), sorted
 *       "outside": ["<id>", ...],    // the selected ids excluded from the verdict, sorted
 *       "outsideFailed": ["<id>", ...]  // the ids in "outside" not ok, sorted (information only)
 *     }
 *
 * GREEN FOR A TREE (the queue's test, `isGreenFor` below): `schema == 1 and exitCode == 0 and clean and tree != '' and tree == <the lease's current HEAD^{tree}>`.
 *
 * OUTSIDE. A gate whose verdict reads state the tree does not hold is excluded from the verdict, the same set land_delta.py `uncached_gates` names: a gates.lock.json row with an `env` entry, an id in .ci/policy/carry-exempt.json, and a gate whose `needs` names such a gate that is not a producer (`gate: false`), transitively. In a detached lease such a gate can pass with nothing judged (`check:ci-review-resolutions`, worklist #8d7d86a5), so its green vouches for nothing and its red is not the lease's.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { leaseMainOf } from './quick-clone';

export const NARROW_RECORD_SCHEMA = 1;
export const NARROW_RECORD_DIR = 'rediacc-lease-narrow';

export interface NarrowRecord {
  schema: number;
  lease: string;
  tree: string;
  head: string;
  clean: boolean;
  at: string;
  exitCode: number;
  runExit: number;
  gates: string[];
  failed: string[];
  outside: string[];
  outsideFailed: string[];
}

export interface LockRow {
  id: string;
  gate?: boolean;
  needs?: string[];
  env?: Record<string, unknown>;
  [k: string]: unknown;
}

/** The ids whose verdict reads state outside the tree: the TS twin of land_delta.py `uncached_gates`. */
export function outsideGates(rows: readonly LockRow[], exempt: Iterable<string>): Set<string> {
  const good = rows.filter((r) => r !== null && typeof r === 'object' && typeof r.id === 'string');
  const byId = new Map(good.map((r) => [r.id, r]));
  const out = new Set<string>([
    ...good.filter((r) => r.env && Object.keys(r.env).length > 0).map((r) => r.id),
    ...exempt,
  ]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const row of good) {
      if (out.has(row.id)) continue;
      const needs = Array.isArray(row.needs) ? row.needs : [];
      if (needs.some((n) => typeof n === 'string' && out.has(n) && byId.get(n)?.gate !== false)) {
        out.add(row.id);
        grew = true;
      }
    }
  }
  return out;
}

/** The record of one run. `selected` is every id the run selected; `results` its statuses by id. */
export function narrowRecordOf(input: {
  lease: string;
  tree: string;
  head: string;
  clean: boolean;
  at: string;
  runExit: number;
  selected: Iterable<string>;
  results: ReadonlyArray<{ id: string; status: string }>;
  outside: ReadonlySet<string>;
}): NarrowRecord {
  const status = new Map(input.results.map((r) => [r.id, r.status]));
  const selected = [...new Set(input.selected)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const gates = selected.filter((id) => !input.outside.has(id));
  const outside = selected.filter((id) => input.outside.has(id));
  const red = (id: string): boolean => status.get(id) !== 'ok';
  const failed = gates.filter(red);
  const outsideFailed = outside.filter(red);
  // A red run whose only reds are outside is green for the lease; a red run with no red gate at all (a refusal, a moved HEAD) keeps its exit.
  const exitCode =
    failed.length > 0
      ? input.runExit !== 0
        ? input.runExit
        : 1
      : input.runExit !== 0 && outsideFailed.length === 0
        ? input.runExit
        : 0;
  return {
    schema: NARROW_RECORD_SCHEMA,
    lease: input.lease,
    tree: input.tree,
    head: input.head,
    clean: input.clean,
    at: input.at,
    exitCode,
    runExit: input.runExit,
    gates,
    failed,
    outside,
    outsideFailed,
  };
}

/** The record file of `leaseId` under the git common dir. */
export function narrowRecordPath(commonDir: string, leaseId: string): string {
  return path.join(commonDir, NARROW_RECORD_DIR, `${leaseId}.json`);
}

/** Write atomically: a temp file beside the target, then a rename. Throws on failure. */
export function writeNarrowRecord(file: string, record: NarrowRecord): void {
  // tree-write: safe the record directory sits under the git common dir (narrowRecordPath), outside the work tree
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    // tree-write: safe the temp sibling of the record file, under the git common dir
    fs.writeFileSync(tmp, `${JSON.stringify(record, null, 2)}\n`);
    // tree-write: safe renames the temp sibling onto the record file under the git common dir, outside the work tree
    fs.renameSync(tmp, file);
  } catch (err) {
    // tree-write: safe removes the temp sibling of the record file, which lives under the git common dir
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

/** The record at `file`, or undefined when absent, unreadable or of another schema. */
export function readNarrowRecord(file: string): NarrowRecord | undefined {
  try {
    const doc = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<NarrowRecord> | null;
    if (
      doc?.schema !== NARROW_RECORD_SCHEMA ||
      typeof doc.lease !== 'string' ||
      typeof doc.exitCode !== 'number'
    )
      return undefined;
    return doc as NarrowRecord;
  } catch {
    return undefined;
  }
}

/** The queue's test: a green, clean record of exactly this tree. */
export function isGreenFor(record: NarrowRecord | undefined, tree: string): boolean {
  return (
    record !== undefined &&
    record.schema === NARROW_RECORD_SCHEMA &&
    record.exitCode === 0 &&
    record.clean === true &&
    record.tree !== '' &&
    record.tree === tree
  );
}

function git(root: string, args: readonly string[]): string {
  return execFileSync('git', [...args], {
    cwd: root,
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

/**
 * Write the narrow record when `root` is a lease tree. Returns the path written, or undefined outside a lease or on a failed write (which is reported through `warn` with the path, never silently).
 * `tree` is the run's judged tree ('' when it vouches for none); `stable` says the tree's status did not change during the run.
 */
export function recordLeaseNarrow(input: {
  root: string;
  tree: string;
  stable: boolean;
  runExit: number;
  selected: Iterable<string>;
  results: ReadonlyArray<{ id: string; status: string }>;
  lockRows: readonly LockRow[];
  exempt: Iterable<string>;
  now?: Date;
  warn: (line: string) => void;
}): string | undefined {
  if (leaseMainOf(input.root) === undefined) return undefined;
  const lease = path.basename(input.root);
  let file = path.join('<git-common-dir>', NARROW_RECORD_DIR, `${lease}.json`);
  try {
    const common = git(input.root, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
    file = narrowRecordPath(common, lease);
    let head = '';
    try {
      head = git(input.root, ['rev-parse', 'HEAD']);
    } catch {
      head = '';
    }
    let clean = false;
    try {
      clean = input.stable && git(input.root, ['status', '--porcelain=v1']) === '';
    } catch {
      clean = false;
    }
    writeNarrowRecord(
      file,
      narrowRecordOf({
        lease,
        tree: input.tree,
        head,
        clean,
        at: (input.now ?? new Date()).toISOString(),
        runExit: input.runExit,
        selected: input.selected,
        results: input.results,
        outside: outsideGates(input.lockRows, input.exempt),
      })
    );
    return file;
  } catch (err) {
    input.warn(
      `ci-runner: could not write the lease narrow record ${file}: ${(err as Error).message}\n`
    );
    return undefined;
  }
}

/** The named floor on the record directory listing: below it the no-temp-file check proves nothing. */
export const MIN_LISTED = 1;

export function listingFloorRefusal(names: readonly string[]): string | null {
  return names.length >= MIN_LISTED
    ? null
    : `VACUOUS: the record directory lists ${names.length} entries (floor ${MIN_LISTED}), so the no-temp-file check below proves nothing`;
}

/** Controls, on a real fixture lease (a main repo with a detached worktree under `.claude/worktrees/<id>`). */
export function narrowRecordSelftest(tmpRoot: string = os.tmpdir()): {
  failures: string[];
  assertions: number;
} {
  const failures: string[] = [];
  let assertions = 0;
  const require_ = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) failures.push(message);
  };
  const tmp = fs.mkdtempSync(path.join(tmpRoot, 'narrow-record-'));
  try {
    const main = path.join(tmp, 'main');
    fs.mkdirSync(main);
    const sh = (cwd: string, ...args: string[]): string => git(cwd, args);
    sh(main, 'init', '-q');
    sh(main, 'config', 'user.email', 'selftest@example.invalid');
    sh(main, 'config', 'user.name', 'selftest');
    sh(main, 'config', 'commit.gpgsign', 'false');
    sh(main, 'config', 'core.hooksPath', '/dev/null');
    fs.writeFileSync(path.join(main, 'a.txt'), 'a\n');
    fs.writeFileSync(path.join(main, '.gitignore'), '.claude/\n');
    sh(main, 'add', 'a.txt', '.gitignore');
    sh(main, 'commit', '-q', '-m', 'init');
    const lease = path.join(main, '.claude', 'worktrees', 'sel-1');
    fs.mkdirSync(path.dirname(lease), { recursive: true });
    sh(main, 'worktree', 'add', '-q', '--detach', lease, 'HEAD');
    const tree = sh(lease, 'rev-parse', 'HEAD^{tree}');
    const head = sh(lease, 'rev-parse', 'HEAD');
    // The common dir of a repository created by `git init` in a temp directory is its `.git`: spelled as a path under that temp directory (not read back from git) so the tree-write scan resolves every write below as TEMP; the recorder derives its own path through git, so the equality asserted below still tests that derivation.
    const common = path.join(main, '.git');
    const lockRows: LockRow[] = [
      { id: 'g:a' },
      { id: 'g:b' },
      { id: 'g:env', env: { BRANCH: 'x' } },
      { id: 'g:needs-env', needs: ['g:env'] },
      { id: 'p:build', gate: false, env: { TOKEN: 'x' } },
      { id: 'g:needs-build', needs: ['p:build'] },
      { id: 'g:exempt' },
    ];
    const warns: string[] = [];
    const base = {
      root: lease,
      tree,
      stable: true,
      lockRows,
      exempt: ['g:exempt'],
      now: new Date('2026-12-06T00:00:00Z'),
      warn: (l: string) => warns.push(l),
    };

    // A green run in a lease writes the record with the tree, head and exitCode 0; outside gates are listed apart.
    const written = recordLeaseNarrow({
      ...base,
      runExit: 1,
      selected: ['g:a', 'g:env', 'g:needs-build'],
      results: [
        { id: 'g:a', status: 'ok' },
        { id: 'g:env', status: 'fail' },
        { id: 'g:needs-build', status: 'ok' },
      ],
    });
    const want = narrowRecordPath(common, 'sel-1');
    require_(written === want, `a lease run writes ${want}, wrote ${written}`);
    const rec = readNarrowRecord(want);
    require_(
      rec?.lease === 'sel-1' &&
        rec.tree === tree &&
        rec.head === head &&
        rec.clean === true &&
        rec.at === '2026-12-06T00:00:00.000Z',
      `the record names the lease, tree, head and time, got ${JSON.stringify(rec)}`
    );
    require_(
      rec?.exitCode === 0 && rec.runExit === 1 && JSON.stringify(rec.failed) === '[]',
      `a red only outside the tree leaves the verdict green, got ${JSON.stringify(rec)}`
    );
    require_(
      JSON.stringify(rec?.gates) === '["g:a","g:needs-build"]' &&
        JSON.stringify(rec?.outside) === '["g:env"]' &&
        JSON.stringify(rec?.outsideFailed) === '["g:env"]',
      `outside gates sit apart, and a needs on a producer passes nothing on, got ${JSON.stringify(rec)}`
    );
    require_(isGreenFor(rec, tree), 'the record is green for its tree');
    require_(!isGreenFor(rec, 'other'), 'CONTROL: the record is not green for another tree');
    const listing = (): string[] =>
      fs.existsSync(path.dirname(want)) ? fs.readdirSync(path.dirname(want)) : [];
    const floorRefusal = listingFloorRefusal(listing());
    require_(floorRefusal === null, floorRefusal ?? '');
    require_(
      listingFloorRefusal([]) !== null,
      'CONTROL: an empty record directory listing is refused by name'
    );
    require_(!listing().some((f) => f.endsWith('.tmp')), 'no temp file is left behind');

    // A red gate writes exitCode != 0 and lists it; a blocked or missing gate is not green either.
    recordLeaseNarrow({
      ...base,
      runExit: 1,
      selected: ['g:a', 'g:b', 'g:needs-env', 'g:missing'],
      results: [
        { id: 'g:a', status: 'fail' },
        { id: 'g:b', status: 'blocked' },
        { id: 'g:needs-env', status: 'fail' },
      ],
    });
    const red = readNarrowRecord(want);
    require_(
      red !== undefined &&
        red.exitCode !== 0 &&
        JSON.stringify(red.failed) === '["g:a","g:b","g:missing"]',
      `a red gate makes exitCode non-zero and is listed, got ${JSON.stringify(red)}`
    );
    require_(
      JSON.stringify(red?.outside) === '["g:needs-env"]',
      'a needs on an env gate is outside, transitively'
    );
    require_(!isGreenFor(red, tree), 'CONTROL: a red record is not green');

    // A dirty lease is not clean, so not green.
    fs.writeFileSync(path.join(lease, 'dirty.txt'), 'x\n');
    recordLeaseNarrow({
      ...base,
      runExit: 0,
      selected: ['g:a'],
      results: [{ id: 'g:a', status: 'ok' }],
    });
    const dirty = readNarrowRecord(want);
    require_(
      dirty?.exitCode === 0 && dirty.clean === false && !isGreenFor(dirty, tree),
      'a dirty lease records clean: false and is not green'
    );
    fs.rmSync(path.join(lease, 'dirty.txt'));

    // Outside a lease nothing is written.
    const before = listing().length;
    const outsideRun = recordLeaseNarrow({
      ...base,
      root: main,
      runExit: 0,
      selected: ['g:a'],
      results: [{ id: 'g:a', status: 'ok' }],
    });
    require_(
      outsideRun === undefined && listing().length === before,
      'outside a lease nothing is written'
    );
    require_(warns.length === 0, `no warning on a clean write, got ${warns.join('')}`);

    // A failed write names the path on the warn channel and returns undefined.
    const dir = path.join(common, NARROW_RECORD_DIR);
    // tree-write: safe the selftest temp common dir, never the checkout
    fs.rmSync(dir, { recursive: true, force: true });
    // tree-write: safe the fixture plants a file where the record directory belongs, under the selftest temp common dir
    fs.writeFileSync(dir, 'not a directory\n');
    const failedWrite = recordLeaseNarrow({
      ...base,
      runExit: 0,
      selected: ['g:a'],
      results: [{ id: 'g:a', status: 'ok' }],
    });
    require_(
      failedWrite === undefined && warns.length === 1 && warns[0].includes(want),
      `a failed write is reported with its path, got ${JSON.stringify(warns)}`
    );
  } catch (err) {
    require_(false, `the fixture lease threw: ${(err as Error).message}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return { failures, assertions };
}
