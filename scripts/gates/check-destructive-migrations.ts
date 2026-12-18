/**
 * check:ci-destructive-migrations -- an account D1 migration that destroys data
 * declares why, or names the plan box that must be ticked before it runs.
 *
 * WHY. Migration 0095 deleted every production password key slot while its
 * operator prerequisite (K-M1 of agent/plans/PLAN-rmcp-policy-record.md) was
 * still open; the prerequisite lived only in prose (operator ruling
 * ASKED:2026-12-03T11:05Z). This gate makes the prerequisite machine-readable;
 * the release half (`.ci/rediacc_ci/deploy/migration_guard.py`, called by
 * deploy_account and deploy_bench) refuses a PENDING migration whose box is open.
 *
 * THE RULE. Every `private/account/drizzle/*.sql` holding a destructive
 * statement carries, in its leading comment block (the lines before the first
 * statement), one of
 *
 *   -- requires: PLAN-<slug>.md#<sig8 or box id>
 *   -- destructive-ok: <reason, 12+ characters>
 *
 * A destructive statement is DELETE FROM, DROP TABLE (a table rebuild is a DROP
 * TABLE, so every rebuild is judged, lossless or not: a false positive costs one
 * header line, a false negative costs production rows), or ALTER TABLE ... DROP
 * (`COLUMN` is optional in SQLite). Comments and single-quoted strings are
 * stripped first, so prose naming DELETE does not count. A header line below the
 * first statement, or one that does not parse, is a failure, never skipped.
 *
 * WHERE THE BOX-EXISTENCE CHECK LIVES. A `requires:` naming a plan or box that
 * does not resolve is refused by
 * .ci/rediacc_ci/tests/test_deploy_migration_guard.py
 * (test_every_requires_box_on_the_real_tree_resolves, under check:ci-pytest), and
 * again at deploy time, where an unresolvable box refuses like an open one. Not
 * here: a plan is a RECORD (.ci/policy/record-paths.json), and a gate that reads
 * one traces as whole-tree, which the gate contract refuses for a new id. This
 * gate reads no plan, so its traced inputs stay scoped.
 *
 * Header-less destructive statements that predate the grammar are frozen in
 * .ci/config/destructive-migrations-baseline.json, keyed on a hash of file,
 * kind and statement text, each with a BLOCKER reason. The baseline only
 * shrinks: a new finding fails, a baselined finding that is gone (headed, or the
 * statement removed) fails until `--write-baseline` drains it, and
 * `--write-baseline` refuses to ADD an entry.
 *
 * THE HELD FOLDER. `private/account/drizzle-held/` (migration_guard.held_dir)
 * holds a destructive migration whose box is still open, with no journal entry.
 * It is judged by the same header rules, so a header that does not parse never
 * hides there. A held file must carry `-- requires:` (a `destructive-ok:` names no
 * box to wait for, so that file belongs back in `drizzle/`), and a held file
 * with no destructive statement is refused: it has
 * nothing to hold and belongs in `drizzle/`. A held file is never baselined (the
 * baseline covers only the pre-grammar applied set). The folder may be absent;
 * the count of held files is printed either way.
 *
 * TWO PARSERS, ONE GRAMMAR. The release step parses headers in Python; every run
 * asks it (`python3 -m rediacc_ci.deploy.migration_guard scan --headers-only`)
 * for its reading of the same files and fails when the two disagree. Box
 * resolution is the Python side's (the Stop hook's plan-box tooling), never a
 * second parser here.
 *
 * ---- gate ----
 * step: Destructive account migrations declare a prerequisite or a reason
 * needs: node, submodules
 * lane: quality-account
 * selftest: true
 * ---- end gate ----
 */

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { validateBlockerQuality } from '../lib/blocker-validator.js';
import { dispatchSelftest, selftestFailer } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { shrinkOnlyRefusal } from '../lib/gate-shapes.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const DIR = 'private/account/drizzle';
// Destructive migrations wait here until their box closes (migration_guard.HELD_SUFFIX).
const HELD_DIR = `${DIR}-held`;
const BASELINE = '.ci/config/destructive-migrations-baseline.json';
// 188 migrations on 2026-12-03; a floor well under that catches a moved or emptied directory.
const MIN_FILES = 150;
const DESTRUCTIVE_OK_MIN = 12;

// Byte-equal with HEADER_RE / REQUIRES_RE in .ci/rediacc_ci/deploy/migration_guard.py.
export const HEADER_RE = /^--\s*(requires|destructive-ok):\s*(.*?)\s*$/;
export const REQUIRES_RE = /^(PLAN-[A-Za-z0-9._-]+\.md)#([0-9a-f]{8}|[A-Za-z0-9][A-Za-z0-9._-]*)$/;

export interface Requires {
  plan: string;
  selector: string;
}

export interface Header {
  requires: Requires[];
  destructiveOk: string | null;
  malformed: string[];
}

/** The header of one migration; the same reading as migration_guard.header_of. */
export function parseHeader(text: string): Header {
  const requires: Requires[] = [];
  let destructiveOk: string | null = null;
  const malformed: string[] = [];
  let leading = true;
  text.split(/\r?\n/).forEach((raw, i) => {
    const n = i + 1;
    const line = raw.trim();
    const isComment = line.startsWith('--') && !line.startsWith('-->');
    if (leading && line && !isComment) leading = false;
    const m = isComment ? HEADER_RE.exec(line) : null;
    if (!m) return;
    const key = m[1] as string;
    const value = m[2] as string;
    if (!leading) {
      malformed.push(
        `line ${n}: \`-- ${key}:\` sits below the first statement; a header line belongs in the leading comment block`
      );
      return;
    }
    if (key === 'requires') {
      const r = REQUIRES_RE.exec(value);
      if (!r) {
        malformed.push(
          `line ${n}: \`-- requires: ${value}\` is not \`PLAN-<slug>.md#<sig8 or box id>\``
        );
        return;
      }
      requires.push({ plan: r[1] as string, selector: r[2] as string });
      return;
    }
    if (value.length < DESTRUCTIVE_OK_MIN) {
      malformed.push(
        `line ${n}: \`-- destructive-ok:\` needs a reason of ${DESTRUCTIVE_OK_MIN}+ characters, got ${JSON.stringify(value)}`
      );
      return;
    }
    destructiveOk = value;
  });
  return { requires, destructiveOk, malformed };
}

/**
 * The SQL with comments removed and single-quoted strings emptied, newlines
 * kept so a statement's line number survives. Double-quoted and backticked
 * text are identifiers and stay.
 */
export function stripSql(sql: string): string {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    const c = sql[i] as string;
    const next = sql[i + 1];
    if (c === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && next === '*') {
      i += 2;
      while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) {
        if (sql[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }
    if (c === "'") {
      out += "''";
      i++;
      while (i < sql.length) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          i++;
          break;
        }
        if (sql[i] === '\n') out += '\n';
        i++;
      }
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

export type Kind = 'DELETE' | 'DROP TABLE' | 'DROP COLUMN';

const KINDS: [Kind, RegExp][] = [
  ['DELETE', /\bDELETE\s+FROM\b/i],
  ['DROP TABLE', /\bDROP\s+TABLE\b/i],
  ['DROP COLUMN', /\bALTER\s+TABLE\s+\S+\s+DROP\b/i],
];

export interface Finding {
  kind: Kind;
  line: number;
  statement: string;
}

/** Every destructive statement of one migration, in file order. */
export function destructiveFindings(sql: string): Finding[] {
  const clean = stripSql(sql);
  const out: Finding[] = [];
  let start = 0;
  for (const piece of clean.split(';')) {
    const lead = piece.length - piece.trimStart().length;
    const line = clean.slice(0, start + lead).split('\n').length;
    const statement = piece.replace(/\s+/g, ' ').trim();
    start += piece.length + 1;
    if (!statement) continue;
    for (const [kind, re] of KINDS) {
      if (re.test(statement)) out.push({ kind, line, statement });
    }
  }
  return out;
}

export function findingId(file: string, f: Pick<Finding, 'kind' | 'statement'>): string {
  return crypto
    .createHash('sha256')
    .update(`${file}\n${f.kind}\n${f.statement}`)
    .digest('hex')
    .slice(0, 12);
}

export interface BaselineEntry {
  id: string;
  migration: string;
  kind: Kind;
  statement: string;
  reason: string;
}

export interface Baseline {
  _comment: string;
  entries: BaselineEntry[];
}

export interface Unheaded {
  id: string;
  file: string;
  finding: Finding;
}

export interface BaselineVerdict {
  fresh: Unheaded[];
  baselined: Unheaded[];
  stale: BaselineEntry[];
}

/** Split the header-less findings against the baseline, in both directions. */
export function compareBaseline(unheaded: Unheaded[], baseline: BaselineEntry[]): BaselineVerdict {
  const known = new Set(baseline.map((e) => e.id));
  const live = new Set(unheaded.map((u) => u.id));
  return {
    fresh: unheaded.filter((u) => !known.has(u.id)),
    baselined: unheaded.filter((u) => known.has(u.id)),
    stale: baseline.filter((e) => !live.has(e.id)),
  };
}

/**
 * The drained baseline: stale entries removed, nothing added. Refuses (throws)
 * while a fresh finding exists, because a drain that runs then is how a new
 * violation gets enshrined.
 */
export function drainBaseline(v: BaselineVerdict, baseline: BaselineEntry[]): BaselineEntry[] {
  if (v.fresh.length > 0) {
    throw new Error(
      `${v.fresh.length} new destructive finding(s) exist; --write-baseline only removes entries. ` +
        'Add a `-- requires:` or `-- destructive-ok:` header instead. Do not add it to the baseline.'
    );
  }
  const stale = new Set(v.stale.map((e) => e.id));
  const next = baseline.filter((e) => !stale.has(e.id));
  const refusalOfWrite = shrinkOnlyRefusal(
    baseline.map((e) => e.id),
    next.map((e) => e.id),
    { baselineLabel: 'the destructive-migration baseline', noun: 'entry' }
  );
  if (refusalOfWrite !== null) throw new Error(refusalOfWrite);
  return next;
}

/**
 * The refusals for one file in the held folder: a header that does not parse, a
 * file with no destructive statement (nothing to hold), and a destructive file
 * with no header (the guard cannot name its box).
 */
export function judgeHeld(label: string, text: string): string[] {
  const out: string[] = [];
  const header = parseHeader(text);
  for (const m of header.malformed) out.push(`${label}: ${m}`);
  const found = destructiveFindings(text);
  if (found.length === 0) {
    out.push(
      `${label}: holds no destructive statement, so there is nothing to hold; move it into ${DIR}/ under the next free number with a journal entry`
    );
  } else if (header.malformed.length === 0 && header.requires.length === 0) {
    const why =
      header.destructiveOk === null
        ? 'with no header'
        : 'with only `-- destructive-ok:`, which names no box';
    out.push(
      `${label}:${found[0]?.line ?? 1}  ${found[0]?.kind ?? 'statement'} ${why}; a held migration needs the box it waits for (\`-- requires: PLAN-<slug>.md#<sig8>\`), or it belongs back in ${DIR}/. Do not add it to the baseline.`
    );
  }
  return out;
}

export interface PyRequires {
  plan: string;
  selector: string;
  state: string;
  sig: string;
  label: string;
  why: string;
}

export interface PyRow {
  requires: PyRequires[];
  destructive_ok: string | null;
  malformed: string[];
}

/** Where the TypeScript and Python readings of one file's header differ, as sentences; empty when they agree. */
export function headerDrift(file: string, ts: Header, py: PyRow | undefined): string[] {
  if (!py) return [`${file}: the Python reader did not list this file`];
  const out: string[] = [];
  const a = ts.requires.map((r) => `${r.plan}#${r.selector}`).join(',');
  const b = py.requires.map((r) => `${r.plan}#${r.selector}`).join(',');
  if (a !== b) out.push(`${file}: requires differ (ts [${a}], py [${b}])`);
  if (ts.destructiveOk !== py.destructive_ok)
    out.push(
      `${file}: destructive-ok differs (ts ${JSON.stringify(ts.destructiveOk)}, py ${JSON.stringify(py.destructive_ok)})`
    );
  if (ts.malformed.length !== py.malformed.length)
    out.push(
      `${file}: malformed count differs (ts ${ts.malformed.length}, py ${py.malformed.length})`
    );
  return out;
}

function selftest(): void {
  const fail = selftestFailer((m) => `  FAIL  ${m}`);
  const pass = (m: string): void => console.log(`  PASS  ${m}`);
  const del = "DELETE FROM `config_key_slots` WHERE `method` = 'password';\n";

  // Detection, both directions.
  if (destructiveFindings(del).length !== 1) fail('a bare DELETE is not found');
  pass('a bare DELETE is found');
  for (const plant of [
    'DROP TABLE IF EXISTS `x`;',
    'ALTER TABLE `x` DROP COLUMN `y`;',
    'ALTER TABLE x DROP y;',
    'WITH a AS (SELECT 1) DELETE FROM x WHERE id IN (SELECT * FROM a);',
    'CREATE TABLE `__new_x` (`id` text);\nINSERT INTO `__new_x`("id") SELECT "id" FROM `x`;\nDROP TABLE `x`;\nALTER TABLE `__new_x` RENAME TO `x`;',
  ]) {
    if (destructiveFindings(plant).length !== 1) fail(`plant not found exactly once: ${plant}`);
  }
  pass(
    'DROP TABLE, DROP COLUMN (with and without COLUMN), a CTE DELETE and a rebuild are each found'
  );
  for (const clean of [
    '-- DELETE FROM x is what the old code did\nCREATE TABLE y (a text);',
    "INSERT INTO notes (body) VALUES ('DELETE FROM x; DROP TABLE y');",
    '/* DROP TABLE x */ CREATE INDEX i ON t (a);',
    'DROP INDEX `idx_x`;\nDROP TRIGGER t;\nDROP VIEW v;',
    'ALTER TABLE `x` ADD `dropped_at` text;',
    'UPDATE t SET deleted_at = 1 WHERE id = 2;',
  ]) {
    if (destructiveFindings(clean).length !== 0)
      fail(`CONTROL: a non-destructive migration was flagged: ${clean}`);
  }
  pass(
    'CONTROL: comments, string literals, DROP INDEX/TRIGGER/VIEW, ADD and UPDATE are not flagged'
  );
  const lined = destructiveFindings('CREATE TABLE a (b text);\n\n-- x\nDELETE FROM a;');
  if (lined[0]?.line !== 4) fail(`a finding's line is ${String(lined[0]?.line)}, want 4`);
  pass('a finding carries the line of its statement');

  // Header grammar.
  const ok = parseHeader('-- destructive-ok: drops the retired x table, never read\n' + del);
  if (ok.destructiveOk === null || ok.malformed.length)
    fail('a valid destructive-ok header was not read');
  const req = parseHeader('-- prose\n-- requires: PLAN-rmcp-policy-record.md#5a78f987\n' + del);
  if (req.requires.length !== 1 || req.requires[0]?.selector !== '5a78f987')
    fail('a valid requires header was not read');
  const byId = parseHeader('-- requires: PLAN-x.md#K-M1\n' + del);
  if (byId.requires[0]?.selector !== 'K-M1') fail('a box-id selector was not read');
  pass('valid requires (sig and box id) and destructive-ok headers are read');
  for (const [bad, why] of [
    ['-- destructive-ok: short\n' + del, 'a short reason'],
    ['-- requires: rmcp-policy-record.md\n' + del, 'a requires with no PLAN- file and no #'],
    ['-- requires: PLAN-x.md#\n' + del, 'a requires with an empty selector'],
    [
      del + '-- destructive-ok: written below the statement it excuses\n',
      'a header below the first statement',
    ],
  ] as const) {
    if (parseHeader(bad).malformed.length !== 1) fail(`malformed header not refused: ${why}`);
  }
  pass('a short reason, a bad requires and a header below the first statement are each malformed');
  if (parseHeader('--> statement-breakpoint\n' + del).malformed.length !== 0)
    fail('a statement-breakpoint was read as a header');

  // Baseline, both directions, and the composition trap.
  const f = destructiveFindings(del)[0] as Finding;
  const u: Unheaded = {
    id: findingId('0001_a.sql', f),
    file: '0001_a.sql',
    finding: f,
  };
  const entry: BaselineEntry = {
    id: u.id,
    migration: u.file,
    kind: f.kind,
    statement: f.statement,
    reason: 'BLOCKER: x',
  };
  const fresh = compareBaseline([u], []);
  if (fresh.fresh.length !== 1) fail('a new unheaded finding passed with an empty baseline');
  pass('a planted header-less DELETE is a NEW finding');
  const held = compareBaseline([u], [entry]);
  if (held.fresh.length || held.stale.length || held.baselined.length !== 1)
    fail('CONTROL: a baselined finding was not held');
  pass('CONTROL: a baselined finding is held, not new');
  const gone = compareBaseline([], [entry]);
  if (gone.stale.length !== 1) fail('a fixed baselined finding was not reported stale');
  if (drainBaseline(gone, [entry]).length !== 0) fail('the drain did not remove the stale entry');
  pass('a fixed baselined finding is stale, and the drain removes it');
  let refused = false;
  try {
    drainBaseline(compareBaseline([u], []), []);
  } catch {
    refused = true;
  }
  if (!refused) fail('--write-baseline absorbed a new finding');
  pass('--write-baseline refuses while a new finding exists (composition trap)');
  if (
    findingId('0001_a.sql', f) !== findingId('0001_a.sql', { kind: f.kind, statement: f.statement })
  )
    fail('the finding id depends on the line number');
  if (findingId('0001_a.sql', f) === findingId('0002_a.sql', f))
    fail('the finding id ignores the file');
  pass('the finding id hashes file, kind and text, never the line');

  // The two-parser cross-check.
  const py: PyRow = {
    requires: [
      {
        plan: 'PLAN-x.md',
        selector: 'K-M1',
        state: 'open',
        sig: 'abcdef12',
        label: 'K-M1',
        why: '',
      },
    ],
    destructive_ok: null,
    malformed: [],
  };
  if (headerDrift('a.sql', byId, py).length !== 0)
    fail('CONTROL: agreeing readers were reported as drift');
  if (headerDrift('a.sql', ok, py).length === 0) fail('disagreeing readers were not reported');
  if (headerDrift('a.sql', ok, undefined).length !== 1)
    fail('a file the Python reader skipped was not reported');
  pass('the TypeScript/Python header cross-check fires on disagreement and only then');

  // The held folder, both directions.
  const goodHeld = '-- requires: PLAN-x.md#abcdef12\n' + del;
  if (judgeHeld('h/0218_a.sql', goodHeld).length !== 0)
    fail('CONTROL: a held file with a good header was refused');
  pass('CONTROL: a held destructive file with a requires: header passes');
  const okOnly = judgeHeld('h/0218_a.sql', '-- destructive-ok: drops the retired x table\n' + del);
  if (okOnly.length !== 1 || !/needs the box it waits for/.test(okOnly[0] as string))
    fail('a held file with only destructive-ok was not refused');
  pass('a held file with only destructive-ok is refused (it needs a box, or belongs in drizzle/)');
  if (judgeHeld('h/0218_a.sql', '-- requires: not-a-plan\n' + del).length !== 1)
    fail('a held file with a malformed requires header was not refused');
  if (judgeHeld('h/0218_a.sql', del + '-- requires: PLAN-x.md#abcdef12\n').length !== 1)
    fail('a held file with a header below the statement was not refused');
  pass('a held file with a bad header is refused');
  if (judgeHeld('h/0218_a.sql', del).length !== 1) fail('a header-less held file was not refused');
  pass('a header-less held destructive file is refused');
  const nothing = judgeHeld(
    'h/0219_b.sql',
    '-- requires: PLAN-x.md#abcdef12\nCREATE TABLE y (a text);\n'
  );
  if (nothing.length !== 1 || !/nothing to hold/.test(nothing[0] as string))
    fail('a non-destructive held file was not refused');
  pass('a non-destructive held file is refused (nothing to hold)');
}

function readBaseline(): Baseline {
  const abs = path.join(ROOT, BASELINE);
  if (!fs.existsSync(abs)) {
    console.error(
      `✗ ${BASELINE} is missing. Seed it once with --seed-baseline (refused when it exists).`
    );
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(abs, 'utf-8')) as Baseline;
}

function writeBaseline(b: Baseline): void {
  b.entries.sort((x, y) => (x.migration + x.id < y.migration + y.id ? -1 : 1));
  fs.writeFileSync(path.join(ROOT, BASELINE), JSON.stringify(b, null, 2) + '\n');
}

function pythonScan(dirRel: string): Record<string, PyRow> {
  const r = spawnSync(
    'python3',
    ['-P', '-m', 'rediacc_ci.deploy.migration_guard', 'scan', '--headers-only', dirRel],
    {
      cwd: ROOT,
      encoding: 'utf-8',
      env: { ...process.env, PYTHONPATH: path.join(ROOT, '.ci') },
    }
  );
  if (r.error || r.status !== 0) {
    console.error(
      `✗ the Python header reader failed (${r.error ? r.error.message : `exit ${String(r.status)}`}), so the two-parser header cross-check did not run.\n` +
        `  run: PYTHONPATH=.ci python3 -m rediacc_ci.deploy.migration_guard scan --headers-only ${dirRel}\n${(r.stderr ?? '').trim()}`
    );
    process.exit(1);
  }
  return JSON.parse(r.stdout) as Record<string, PyRow>;
}

const SEED_REASON = (file: string): string =>
  `BLOCKER: ${file} predates the destructive-migration header grammar (2026-12-03) and has run on every account database, ` +
  'so a header on it would gate nothing at release time; it is listed so the gate can refuse every NEW header-less destructive statement';

function main(): void {
  if (dispatchSelftest('check-destructive-migrations', selftest, ' (17 controls)')) return;
  const dir = path.join(ROOT, DIR);
  if (!fs.existsSync(dir)) {
    console.error(
      `✗ ${DIR} does not exist (submodule not checked out?), so this gate checked NOTHING.`
    );
    process.exit(1);
  }
  const files = fs
    .readdirSync(dir)
    .filter((n) => n.endsWith('.sql'))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (files.length < MIN_FILES) {
    console.error(
      `✗ VACUOUS: ${files.length} migration(s) under ${DIR}, below the floor of ${MIN_FILES}.`
    );
    process.exit(1);
  }

  const py = pythonScan(DIR);
  const errors: string[] = [];
  const unheaded: Unheaded[] = [];
  const destructiveFiles = new Set<string>();
  let statements = 0;
  let headedRequires = 0;
  let headedOk = 0;
  const requiresLines: string[] = [];
  for (const file of files) {
    const text = fs.readFileSync(path.join(dir, file), 'utf-8');
    const header = parseHeader(text);
    for (const m of header.malformed) errors.push(`${DIR}/${file}: ${m}`);
    errors.push(...headerDrift(`${DIR}/${file}`, header, py[file]));
    for (const r of header.requires)
      requiresLines.push(
        `  ${file} requires ${r.plan}#${r.selector} (a deploy refuses it while pending and the box is open)`
      );
    const found = destructiveFindings(text);
    if (found.length === 0) continue;
    destructiveFiles.add(file);
    statements += found.length;
    if (header.requires.length > 0) {
      headedRequires++;
      continue;
    }
    if (header.destructiveOk !== null) {
      headedOk++;
      continue;
    }
    for (const f of found) unheaded.push({ id: findingId(file, f), file, finding: f });
  }
  const pyExtra = Object.keys(py).filter((k) => !files.includes(k));
  if (pyExtra.length)
    errors.push(`the Python reader listed files this gate did not: ${pyExtra.join(', ')}`);

  // The held folder: same header rules, never baselined, absent is fine.
  const heldAbs = path.join(ROOT, HELD_DIR);
  const heldFiles = fs.existsSync(heldAbs)
    ? fs
        .readdirSync(heldAbs)
        .filter((n) => n.endsWith('.sql'))
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    : [];
  if (heldFiles.length > 0) {
    const heldPy = pythonScan(HELD_DIR);
    for (const file of heldFiles) {
      const text = fs.readFileSync(path.join(heldAbs, file), 'utf-8');
      errors.push(...judgeHeld(`${HELD_DIR}/${file}`, text));
      errors.push(...headerDrift(`${HELD_DIR}/${file}`, parseHeader(text), heldPy[file]));
      console.log(`  held (waiting on its box): ${HELD_DIR}/${file}`);
    }
    const heldExtra = Object.keys(heldPy).filter((k) => !heldFiles.includes(k));
    if (heldExtra.length)
      errors.push(`the Python reader listed held files this gate did not: ${heldExtra.join(', ')}`);
  }

  if (process.argv.includes('--seed-baseline')) {
    if (fs.existsSync(path.join(ROOT, BASELINE))) {
      console.error(
        `✗ ${BASELINE} exists; --seed-baseline only creates it. Drain with --write-baseline.`
      );
      process.exit(1);
    }
    writeBaseline({
      _comment:
        'Shrink-only (scripts/gates/check-destructive-migrations.ts). Header-less destructive statements in account migrations that predate the header grammar. Never add an entry: a new destructive migration carries `-- requires:` or `-- destructive-ok:`.',
      entries: unheaded.map((u) => ({
        id: u.id,
        migration: u.file,
        kind: u.finding.kind,
        statement: u.finding.statement.slice(0, 160),
        reason: SEED_REASON(u.file),
      })),
    });
    console.log(`seeded ${BASELINE} with ${unheaded.length} entr(ies)`);
    return;
  }

  const baseline = readBaseline();
  for (const e of baseline.entries) {
    if (!e.reason.startsWith('BLOCKER:'))
      errors.push(`${BASELINE} ${e.id}: the reason does not start with BLOCKER:`);
    const v = validateBlockerQuality(e.id, e.reason.replace(/^BLOCKER:\s*/, ''), BASELINE);
    if (v) errors.push(v.message);
  }
  const verdict = compareBaseline(unheaded, baseline.entries);

  if (process.argv.includes('--write-baseline')) {
    let next: BaselineEntry[];
    try {
      next = drainBaseline(verdict, baseline.entries);
    } catch (e) {
      console.error(`✗ ${(e as Error).message}`);
      process.exit(1);
    }
    const refusal = shrinkOnlyRefusal(
      baseline.entries.map((e) => e.id),
      next.map((e) => e.id),
      { baselineLabel: BASELINE, noun: 'entry' }
    );
    if (refusal !== null) {
      console.error(`✗ ${refusal}`);
      process.exit(1);
    }
    writeBaseline({ ...baseline, entries: next });
    console.log(`${BASELINE}: ${baseline.entries.length} -> ${next.length} entr(ies), 0 added`);
    return;
  }

  for (const u of verdict.fresh) {
    errors.push(
      `${DIR}/${u.file}:${u.finding.line}  ${u.finding.kind} with no header: ${u.finding.statement.slice(0, 120)}\n` +
        '      Add `-- requires: PLAN-<slug>.md#<sig8>` (the box that must be ticked before this runs anywhere) or ' +
        '`-- destructive-ok: <why the data loss is intended>` to the leading comment block. Do not add it to the baseline.'
    );
  }
  for (const e of verdict.stale) {
    errors.push(
      `${BASELINE} ${e.id} (${e.migration} ${e.kind}) no longer matches a header-less statement; drain it: npx tsx scripts/gates/check-destructive-migrations.ts --write-baseline`
    );
  }

  const baselinedFiles = [...new Set(verdict.baselined.map((u) => u.file))];
  for (const l of requiresLines) console.log(l);
  console.log(`  baselined (pre-grammar, shrink-only): ${baselinedFiles.join(', ') || 'none'}`);
  if (errors.length > 0) {
    for (const e of errors) console.error(`✗ ${e}`);
    console.error(`\n  ${errors.length} problem(s) across ${files.length} migration(s).`);
    process.exit(1);
  }
  console.log(
    `✓ destructive migrations: ${files.length} migration(s) scanned, ${statements} destructive statement(s) in ${destructiveFiles.size} file(s): ` +
      `${headedRequires} headed requires:, ${headedOk} headed destructive-ok:, ${baselinedFiles.length} baselined (${verdict.baselined.length} statement(s)), 0 new; ` +
      `${requiresLines.length} requires: header(s), ${heldFiles.length} held file(s) in ${HELD_DIR}, box existence asserted by test_deploy_migration_guard.py`
  );
}

if (isEntryPoint(import.meta.filename)) main();
