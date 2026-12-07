#!/usr/bin/env tsx
/**
 * trace-receipt: a per-gate proof that one gate's declared inputs are honest, which the landing queue reads before it carries that gate's cached status (operator faster-checks task, iteration 2, PR-TASK a43284ad).
 *
 * WHY. The landing batch carries a gate's status from an earlier reading while no diff since then selects the gate. That is sound only while the gate's declared `paths` name everything it reads. Iteration 1 gated the whole carry on the two estate-wide checkers (`check:ci-gate-paths-honest`, `check:ci-paths-origin`), and `trace-honest.ts --quick` selects 288 of 290 gates on a long-lived branch, so it never read ok and nothing was ever carried. A receipt narrows the question to one gate: this gate, at this lock entry and this leaf closure, was traced and read nothing it does not declare.
 *
 * SEED (`--gate <id> ...`). For each gate: fingerprint it (the sha256 of its canonical lock entry and of its leaf-closure files, quick-select.ts `leafClosure`, the closure trace-honest itself allows), run `trace-honest.ts --mode trace --jobs 1 --gate <id> --root <root>`, fingerprint it again, and append a receipt only when the run judged it clean: exit 0, no signal, its stdout names `OK, 1 traced`, and the fingerprint did not move under the trace. A red gate, an undeclared read, a capped (partial) trace, a killed or timed-out run, a vacuous run and a moved tree all write nothing and say why. Each line names the CPU seconds the trace cost (the children's user plus system time from /proc/self/stat) and its wall seconds; a host that cannot report CPU time records null and says so.
 *
 * QUERY (`--valid [--json]`). Folds the receipts file (the last row per gate wins) and recomputes each receipted gate's fingerprint at `--root`: `valid` names the gates whose receipt matches, `stale` the others with the reason (gone from the lock, lock entry changed, leaf-closure file changed, closure capped). A missing receipts file is zero receipts, never an error: nothing is carried. A malformed row is an error (exit 1), so the caller carries nothing rather than guess.
 *
 * WHERE. `<git common dir>/rediacc-trace-receipts.jsonl`: untracked, shared by the main checkout and its lease trees. A receipt is content-addressed, so one written in a lease matches the main checkout exactly when the gate's lock entry and closure files are byte-identical there.
 *
 * WHAT A RECEIPT DOES NOT COVER. The trace judge's own version: a stricter trace-honest.ts leaves older receipts standing. Every runner change selects every gate in the landing anyway, so no reading survives that change; only later readings carry under the old receipt.
 *
 * Usage:
 *   tsx scripts/ci-runner/trace-receipt.ts --gate <id> [--gate <id> ...] [--root <dir>] [--tracer <command>]
 *   tsx scripts/ci-runner/trace-receipt.ts --valid [--json] [--root <dir>]
 * `--tracer` replaces the trace-honest invocation with `<command> <gate id>` run by bash in `--root` (the tests' seam for a killed or vacuous tracer).
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { isEntryPoint } from '../lib/entry-point.js';
import { LOCK_REL, REPO_ROOT } from './path-trace.js';
import { leafClosure } from './quick-select.js';
import type { LockEntry } from './trace-judge.js';

export const RECEIPTS_NAME = 'rediacc-trace-receipts.jsonl';
export const RECEIPT_VERSION = 1;
/** Exit codes that mean the trace was stopped rather than judged: SIGKILL as a shell reports it (137), as a systemd scope reports it (247), and timeout(1) (124). */
export const KILLED_RCS: readonly number[] = [124, 137, 247];
const TRACE_HONEST = path.join(REPO_ROOT, 'scripts', 'ci-runner', 'trace-honest.ts');
const TSX = path.join(REPO_ROOT, 'node_modules', '.bin', 'tsx');

export interface Receipt {
  v: number;
  gate: string;
  entry: string;
  closure: string;
  files: number;
  head: string;
  at: string;
  cpuS: number | null;
  wallS: number;
}

export interface Fingerprint {
  entry: string;
  closure: string;
  files: number;
  capped: boolean;
}

const sha256 = (text: string | Buffer): string => createHash('sha256').update(text).digest('hex');
/** Code-unit order, the same on every host and locale. */
export const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** JSON with every object's keys sorted, so two equal lock entries hash alike whatever order the lock writer used. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort(byCode)
      .filter((k) => o[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/** The sha256 over the sorted closure files, each as `<path> NUL <sha256 of its bytes>`; a file that cannot be read hashes as `missing`, so a deleted leaf moves the hash. */
export function closureHash(root: string, files: Iterable<string>): string {
  const lines = [...files].sort(byCode).map((f) => {
    let digest: string;
    try {
      digest = sha256(fs.readFileSync(path.join(root, f)));
    } catch {
      digest = 'missing';
    }
    return `${f}\0${digest}\n`;
  });
  return sha256(lines.join(''));
}

export function fingerprint(root: string, entry: LockEntry): Fingerprint {
  const closure = leafClosure(root, entry.leaves ?? []);
  return {
    entry: sha256(canonical(entry)),
    closure: closureHash(root, closure.files),
    files: closure.files.size,
    capped: closure.capped,
  };
}

export interface TraceResult {
  status: number | null;
  signal: string | null;
  stdout: string;
}

/** Whether a trace-honest run judged its one gate clean. Clean is exit 0, no signal, and stdout naming exactly one traced gate: a run that traced nothing (a filter that matched no gate) exits 0 too, and is no proof. */
export function judgeTrace(r: TraceResult): { clean: boolean; why: string } {
  if (r.signal !== null) return { clean: false, why: `the trace was killed by ${r.signal}` };
  if (r.status === null) return { clean: false, why: 'the trace left no exit status' };
  if (KILLED_RCS.includes(r.status))
    return { clean: false, why: `the trace was killed or timed out (rc ${r.status})` };
  if (r.status !== 0)
    return {
      clean: false,
      why: `trace-honest judged the gate not clean (rc ${r.status}): an undeclared read, a red gate, or a partial trace`,
    };
  if (!/^trace-honest: OK, 1 traced and 0 sparse-run of 1 selected\b/m.test(r.stdout))
    return {
      clean: false,
      why: 'the trace exited 0 without naming one traced gate, so it judged nothing',
    };
  return { clean: true, why: '' };
}

/** `{gate: receipt}` of a receipts file's text, the last row per gate winning. Throws on a row that is not a receipt of this version, naming its line. */
export function foldReceipts(text: string): Map<string, Receipt> {
  const out = new Map<string, Receipt>();
  text.split('\n').forEach((line, i) => {
    if (line.trim() === '') return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch (e) {
      throw new Error(`receipts line ${i + 1} is not JSON (${(e as Error).message})`);
    }
    const row = parsed as Partial<Receipt> | null;
    if (
      row === null ||
      typeof row !== 'object' ||
      row.v !== RECEIPT_VERSION ||
      typeof row.gate !== 'string' ||
      typeof row.entry !== 'string' ||
      typeof row.closure !== 'string'
    )
      throw new Error(`receipts line ${i + 1} is not a version ${RECEIPT_VERSION} receipt`);
    out.set(row.gate, row as Receipt);
  });
  return out;
}

/** Which receipts still match their gate: `valid` ids sorted, `stale` `{id: reason}`. */
export function validity(
  receipts: ReadonlyMap<string, Receipt>,
  lockById: ReadonlyMap<string, LockEntry>,
  fingerprintOf: (e: LockEntry) => Fingerprint
): { valid: string[]; stale: Record<string, string> } {
  const valid: string[] = [];
  const stale: Record<string, string> = {};
  for (const [id, r] of [...receipts].sort(([a], [b]) => byCode(a, b))) {
    const e = lockById.get(id);
    if (e === undefined) {
      stale[id] = 'the gate is no longer in the lock';
      continue;
    }
    const now = fingerprintOf(e);
    if (now.capped) stale[id] = 'its leaf closure exceeds the walk cap, so it cannot be hashed';
    else if (now.entry !== r.entry) stale[id] = 'its lock entry changed since the receipt';
    else if (now.closure !== r.closure)
      stale[id] = 'a file of its leaf closure changed since the receipt';
    else valid.push(id);
  }
  return { valid, stale };
}

export function receiptsPath(root: string): string {
  const r = spawnSync(
    'git',
    ['-C', root, 'rev-parse', '--path-format=absolute', '--git-common-dir'],
    {
      encoding: 'utf8',
    }
  );
  if (r.status !== 0 || r.stdout.trim() === '')
    throw new Error(`${root} is not a git checkout (git rev-parse: ${(r.stderr || '').trim()})`);
  return path.join(r.stdout.trim(), RECEIPTS_NAME);
}

function readReceipts(file: string): Map<string, Receipt> {
  if (!fs.existsSync(file)) return new Map();
  return foldReceipts(fs.readFileSync(file, 'utf8'));
}

function readLock(root: string): Map<string, LockEntry> {
  const rows = JSON.parse(fs.readFileSync(path.join(root, LOCK_REL), 'utf8')) as LockEntry[];
  return new Map(rows.map((e) => [e.id, e]));
}

/** The CPU seconds of the waited-for children of this process (user plus system), or null when the host does not report them. */
function childCpuSeconds(): number | null {
  let stat: string;
  try {
    stat = fs.readFileSync('/proc/self/stat', 'utf8');
  } catch {
    return null;
  }
  const after = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  const tick = spawnSync('getconf', ['CLK_TCK'], { encoding: 'utf8' });
  const hz = Number(tick.stdout.trim());
  const cutime = Number(after[13]);
  const cstime = Number(after[14]);
  if (!Number.isFinite(hz) || hz <= 0 || !Number.isFinite(cutime) || !Number.isFinite(cstime))
    return null;
  return (cutime + cstime) / hz;
}

interface Args {
  gates: string[];
  valid: boolean;
  json: boolean;
  root: string;
  tracer?: string;
}

function parseArgs(argv: string[]): Args {
  const a: Args = { gates: [], valid: false, json: false, root: REPO_ROOT };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    const val = (): string => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${t} needs a value`);
      return v;
    };
    if (t === '--gate') a.gates.push(val());
    else if (t === '--valid') a.valid = true;
    else if (t === '--json') a.json = true;
    else if (t === '--root') a.root = path.resolve(val());
    else if (t === '--tracer') a.tracer = val();
    else throw new Error(`unknown argument ${t}`);
  }
  if (a.valid === a.gates.length > 0)
    throw new Error('name either --valid or one or more --gate <id>');
  return a;
}

function query(a: Args): number {
  const file = receiptsPath(a.root);
  const receipts = readReceipts(file);
  const lock = readLock(a.root);
  const { valid, stale } = validity(receipts, lock, (e) => fingerprint(a.root, e));
  if (a.json) {
    console.log(JSON.stringify({ receipts: receipts.size, valid, stale }));
  } else {
    console.log(
      `trace-receipt: ${receipts.size} receipt(s) in ${file}; ${valid.length} match their gate, ${Object.keys(stale).length} stale`
    );
    for (const id of valid) console.log(`  valid  ${id}`);
    for (const [id, why] of Object.entries(stale)) console.log(`  stale  ${id}: ${why}`);
  }
  return 0;
}

function seed(a: Args): number {
  const file = receiptsPath(a.root);
  const lock = readLock(a.root);
  const head = spawnSync('git', ['-C', a.root, 'rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).stdout.trim();
  let refused = 0;
  let cpuTotal = 0;
  let cpuKnown = true;
  for (const id of a.gates) {
    const e = lock.get(id);
    if (e === undefined) {
      console.error(`trace-receipt: REFUSED ${id}: not in ${LOCK_REL}`);
      refused++;
      continue;
    }
    const before = fingerprint(a.root, e);
    const cpu0 = childCpuSeconds();
    const t0 = Date.now();
    const r =
      a.tracer === undefined
        ? spawnSync(
            TSX,
            [TRACE_HONEST, '--mode', 'trace', '--jobs', '1', '--gate', id, '--root', a.root],
            { cwd: a.root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
          )
        : spawnSync('bash', ['-c', `${a.tracer} "$1"`, 'tracer', id], {
            cwd: a.root,
            encoding: 'utf8',
            maxBuffer: 64 * 1024 * 1024,
          });
    const wallS = Math.round((Date.now() - t0) / 100) / 10;
    const cpu1 = childCpuSeconds();
    const cpuS = cpu0 === null || cpu1 === null ? null : Math.round((cpu1 - cpu0) * 10) / 10;
    if (cpuS === null) cpuKnown = false;
    else cpuTotal += cpuS;
    const cost = `cpu ${cpuS === null ? 'unknown (no /proc/self/stat)' : `${cpuS}s`}, wall ${wallS}s`;
    const after = fingerprint(a.root, e);
    const verdict = judgeTrace({ status: r.status, signal: r.signal, stdout: r.stdout ?? '' });
    let why = verdict.why;
    if (r.error !== undefined) why = `the tracer could not start: ${r.error.message}`;
    else if (verdict.clean && before.capped)
      why = 'its leaf closure exceeds the walk cap, so no receipt can name it';
    else if (verdict.clean && (before.entry !== after.entry || before.closure !== after.closure))
      why = 'its lock entry or a leaf-closure file changed while the trace ran';
    if (why !== '') {
      refused++;
      console.error(`trace-receipt: REFUSED ${id} (${cost}): ${why}`);
      const tail = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').slice(-12).join('\n');
      if (tail !== '') console.error(tail.replace(/^/gm, '    | '));
      continue;
    }
    const receipt: Receipt = {
      v: RECEIPT_VERSION,
      gate: id,
      entry: after.entry,
      closure: after.closure,
      files: after.files,
      head,
      at: new Date().toISOString(),
      cpuS,
      wallS,
    };
    fs.appendFileSync(file, `${JSON.stringify(receipt)}\n`);
    console.log(`trace-receipt: WROTE ${id} (${cost}; ${after.files} closure file(s))`);
  }
  console.log(
    `trace-receipt: ${a.gates.length - refused} of ${a.gates.length} receipt(s) written to ${file}; trace cpu ${cpuKnown ? `${Math.round(cpuTotal * 10) / 10}s` : 'not fully known'}`
  );
  return refused === 0 ? 0 : 1;
}

export function main(argv: string[]): number {
  let a: Args;
  try {
    a = parseArgs(argv);
  } catch (e) {
    console.error(
      `trace-receipt: ${(e as Error).message} (usage: the header of scripts/ci-runner/trace-receipt.ts)`
    );
    return 2;
  }
  try {
    return a.valid ? query(a) : seed(a);
  } catch (e) {
    console.error(`trace-receipt: ${(e as Error).message}`);
    return 1;
  }
}

if (isEntryPoint(import.meta.filename)) process.exitCode = main(process.argv.slice(2));
