#!/usr/bin/env tsx
/**
 * check:ci-gate-contract: every registered gate carries a contract (agent/plans/PLAN-ciquick-gate-contract.md C1).
 *
 * WHY. A gate with no declared inputs hashes the whole tree (scripts/ci-runner/input-hash.ts `WHOLE_TREE_GLOB`), so any tracked change re-runs it and ci:quick carries nothing across it. PLAN-ciquick-cpu W2.6 closed at 85 such gates on 2026-11-24; four days later the count was 108, because 7 new gates arrived without inputs and 15 existing ones lost theirs, and nothing refused either change. This gate is the refusal.
 *
 * THE CONTRACT, three parts per `gate: true` lock entry:
 *   1. INPUTS. `paths`, `lists` or `names` (input-hash.ts), or a row in `.ci/policy/gate-contract-baseline.json` `wholeTree` carrying a `BLOCKER:` reason. The baseline is shrink-only: a pathless gate not in it is red, and a baselined gate that now declares inputs is red too until `--write-baseline` drains it, which refuses to ADD an id (the composition trap: a drain that removes 30 and adds 1 keeps a shrinking total and enshrines the new one).
 *   2. A REUSE KIND. `input` for a carriable gate, else the `kind` of its `.ci/policy/carry-exempt.json` row (`clock|network|history|cache`, input-hash.ts `EXEMPT_KINDS`). Every exempt row names a kind, and every gate with an `env` entry (which input-hash.ts never carries) has an exempt row, so the reason it never carries is written down rather than implied.
 *   3. A TIME BUDGET. A fast gate inherits the 10 s tier (check-gate-manifest.ts `BUDGET_MS`) and may not declare its own; a `slow: true` gate declares `budgetS`. A gate whose CI step p90 (`.ci/config/lane-durations.json` `gate_step_p90_seconds`) is over its budget is a finding, held in the same baseline file under `overBudget`, shrink-only the same way.
 *
 * THE TRACE HALF. Declared paths are only worth carrying while they name everything the gate reads. scripts/ci-runner/path-trace.ts derives them from a strace run and records every verdict in scripts/ci-runner/trace-ledger.ts, and scripts/ci-runner/trace-honest.ts re-traces a gate and fails a read outside its paths. This gate holds the ledger and the lock together: a `pathsOrigin: 'traced'` entry must have a `paths` ledger row, and a whole-tree baseline row whose gate the ledger traced as scoped is stale (apply the trace). `--selftest` drives trace-honest's own `traceFindings` (from scripts/ci-runner/trace-judge.ts, its pure module) on a fixture read outside the declared paths, so the honesty judgement this contract leans on is proven to fire.
 *
 * The p90 is read from the committed CI timing only, never the local `.ci/cache/gate-durations.json`: a budget verdict that moved with an untracked cache would make this gate's own reuse kind `cache`, and a baseline seeded on one machine would red on the next. Gates with no CI step timing are counted as unjudged in the summary line.
 *
 * Usage:
 *   tsx scripts/gates/check-gate-contract.ts [--selftest] [--write-baseline] [--json]
 *
 * ---- gate ----
 * step: Gate contract
 * lane: quality-code
 * needs: node
 * selftest: true
 * why: every gate declares inputs (or a baselined whole-tree reason), a reuse kind and a
 *   time budget, so the pathless count cannot grow silently again
 * ---- end gate ----
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { EXEMPT_KINDS, exemptRowsOf } from '../ci-runner/input-hash';
import { TRACE_LEDGER, type TraceRow } from '../ci-runner/trace-ledger';
import { type ControlCase, summarizeControls } from '../lib/controls';
import { policyPath } from '../lib/policy-paths';
import { renderRefusal, writeBaselineVerdict } from '../lib/shrink-only-baseline';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const LOCK_REL = 'scripts/ci-runner/gates.lock.json';
export const EXEMPT_REL = path.relative(REPO, policyPath('carry-exempt.json'));
export const BASELINE_REL = path.relative(REPO, policyPath('gate-contract-baseline.json'));
export const DURATIONS_REL = '.ci/config/lane-durations.json';
/** The fast tier every gate without `slow: true` inherits (check-gate-manifest.ts `BUDGET_MS`). */
export const FAST_BUDGET_S = 10;
/** A lock with fewer gates than this is a broken read, not a clean estate. */
const MIN_GATES = 100;
/** A whole-tree reason shorter than this says nothing a reader can check. */
const MIN_REASON = 40;
/** Code-unit order, spelled out so a sort is not a locale question. */
const byteOrder = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export interface LockEntry {
  id: string;
  gate: boolean;
  run?: string;
  slow?: boolean;
  budgetS?: unknown;
  env?: Record<string, unknown>;
  paths?: string[];
  lists?: string[];
  names?: string[];
  pathsOrigin?: string;
}

export interface Baseline {
  schema: 1;
  note?: string;
  wholeTree: Record<string, string>;
  overBudget: Record<string, string>;
}

export interface Inputs {
  lock: LockEntry[];
  /** carry-exempt.json as id -> kind (null for a row naming none). */
  exempt: Map<string, string | null>;
  baseline: Baseline;
  /** gate id -> CI step p90 seconds. */
  p90: Record<string, number>;
  ledger: Readonly<Record<string, Pick<TraceRow, 'verdict' | 'reason'>>>;
}

export interface Finding {
  id: string;
  part: 'inputs' | 'kind' | 'budget' | 'trace' | 'baseline';
  what: string;
  fix: string;
}

export const isScoped = (e: LockEntry): boolean =>
  [e.paths, e.lists, e.names].some((x) => Array.isArray(x) && x.length > 0);

/** The reuse kind of one gate: `input`, the exempt row's kind, or null when the row names none. */
export function reuseKind(e: LockEntry, exempt: Map<string, string | null>): string | null {
  if (exempt.has(e.id)) return exempt.get(e.id) ?? null;
  return 'input';
}

/** The budget in seconds a gate is held to, or null when a slow gate declares none. */
export function budgetOf(e: LockEntry): number | null {
  if (e.slow !== true) return FAST_BUDGET_S;
  return typeof e.budgetS === 'number' && Number.isInteger(e.budgetS) && e.budgetS > FAST_BUDGET_S
    ? e.budgetS
    : null;
}

/** The ids each part of the contract currently refuses, before the baseline excuses any. */
export function violators(inp: Inputs): { wholeTree: string[]; overBudget: string[] } {
  const gates = inp.lock.filter((e) => e.gate);
  const wholeTree = gates.filter((e) => !isScoped(e)).map((e) => e.id);
  const overBudget = gates
    .filter((e) => {
      const b = budgetOf(e);
      const p = inp.p90[e.id];
      return b !== null && typeof p === 'number' && p > b;
    })
    .map((e) => e.id);
  return { wholeTree: wholeTree.sort(byteOrder), overBudget: overBudget.sort(byteOrder) };
}

const fixTrace = (id: string): string =>
  `trace its reads and write them: npx tsx scripts/ci-runner/path-trace.ts --gate ${id} --write`;

export function contractFindings(inp: Inputs): Finding[] {
  const out: Finding[] = [];
  const add = (id: string, part: Finding['part'], what: string, fix: string): void => {
    out.push({ id, part, what, fix });
  };
  const byId = new Map(inp.lock.map((e) => [e.id, e]));
  const gates = inp.lock.filter((e) => e.gate);
  const v = violators(inp);

  // 1. INPUTS, against the shrink-only whole-tree baseline.
  const wt = new Set(v.wholeTree);
  for (const id of v.wholeTree) {
    const reason = inp.baseline.wholeTree[id];
    if (reason === undefined) {
      add(
        id,
        'inputs',
        'declares no paths, lists or names, so its input is the whole tree and any tracked change re-runs it',
        `${fixTrace(id)}. Do not add it to ${BASELINE_REL}: that file only shrinks`
      );
    } else if (!reason.startsWith('BLOCKER:') || reason.length < MIN_REASON) {
      add(
        id,
        'baseline',
        `its whole-tree row in ${BASELINE_REL} carries no substantive \`BLOCKER:\` reason`,
        `write why it cannot declare inputs, starting \`BLOCKER:\`, at least ${MIN_REASON} characters`
      );
    }
  }
  for (const id of Object.keys(inp.baseline.wholeTree)) {
    if (!byId.has(id) || byId.get(id)?.gate !== true) {
      add(
        id,
        'baseline',
        `is in ${BASELINE_REL} wholeTree but is not a registered gate`,
        'drain it: npx tsx scripts/gates/check-gate-contract.ts --write-baseline'
      );
    } else if (!wt.has(id)) {
      add(
        id,
        'baseline',
        `declares inputs now, but is still listed in ${BASELINE_REL} wholeTree`,
        'drain it: npx tsx scripts/gates/check-gate-contract.ts --write-baseline'
      );
    }
  }

  // 2. REUSE KIND.
  const kinds = new Set<string>(EXEMPT_KINDS);
  for (const [id, kind] of inp.exempt) {
    if (kind === null || !kinds.has(kind)) {
      add(
        id,
        'kind',
        `its ${EXEMPT_REL} row names no reuse kind`,
        `add \`"kind": "<${EXEMPT_KINDS.join('|')}>"\` naming what moves its verdict with no tracked input moving`
      );
    }
  }
  for (const e of gates) {
    if (e.env !== undefined && Object.keys(e.env).length > 0 && !inp.exempt.has(e.id)) {
      add(
        e.id,
        'kind',
        `carries an env entry (${Object.keys(e.env).join(', ')}), so it never carries, and no ${EXEMPT_REL} row says why`,
        `add a row with the reason and a kind (${EXEMPT_KINDS.join('|')}), or drop the env`
      );
    }
  }

  // 3. BUDGET.
  for (const e of gates) {
    if (e.slow === true && budgetOf(e) === null) {
      add(
        e.id,
        'budget',
        `is \`slow: true\` and declares no \`budgetS\` (an integer above the ${FAST_BUDGET_S} s fast tier), got ${JSON.stringify(e.budgetS)}`,
        'declare `budgetS: <seconds>` on its scripts/ci-runner/manifest.ts entry, then npm run gen:gates-lock'
      );
    }
    if (e.slow !== true && e.budgetS !== undefined) {
      add(
        e.id,
        'budget',
        `is fast and declares \`budgetS\`; a fast gate inherits the ${FAST_BUDGET_S} s tier`,
        'drop `budgetS`, or mark it `slow: true` with the reason'
      );
    }
  }
  const ob = new Set(v.overBudget);
  for (const id of v.overBudget) {
    if (inp.baseline.overBudget[id] === undefined) {
      const e = byId.get(id) as LockEntry;
      add(
        id,
        'budget',
        `its CI step p90 is ${inp.p90[id]} s, over its ${budgetOf(e)} s budget`,
        e.slow === true
          ? 'make it faster, or raise its `budgetS` with the measurement that justifies it'
          : 'make it faster, or mark it `slow: true` with a `budgetS`'
      );
    }
  }
  for (const id of Object.keys(inp.baseline.overBudget)) {
    if (!ob.has(id)) {
      add(
        id,
        'baseline',
        `is in ${BASELINE_REL} overBudget but is within its budget now (or no longer measured)`,
        'drain it: npx tsx scripts/gates/check-gate-contract.ts --write-baseline'
      );
    }
  }

  // THE TRACE HALF: the lock and the trace ledger tell one story.
  for (const e of gates) {
    const row = inp.ledger[e.id];
    if (e.pathsOrigin === 'traced' && row?.verdict !== 'paths') {
      add(
        e.id,
        'trace',
        `says pathsOrigin 'traced' but scripts/ci-runner/trace-ledger.ts holds ${row ? `a ${row.verdict} row` : 'no row'} for it`,
        fixTrace(e.id)
      );
    }
    if (!isScoped(e) && row?.verdict === 'paths') {
      add(
        e.id,
        'trace',
        'was traced as scoped (a paths row in scripts/ci-runner/trace-ledger.ts) but declares no inputs',
        fixTrace(e.id)
      );
    }
  }
  return out;
}

/**
 * The drained baseline: the old rows the tree still needs, never a new one. Returns the ids a drain would have to ADD as `added`, which the caller refuses.
 */
export function drain(inp: Inputs): { next: Baseline; added: string[]; removed: string[] } {
  const v = violators(inp);
  const added: string[] = [];
  const removed: string[] = [];
  const pick = (
    cur: string[],
    old: Record<string, string>,
    key: string
  ): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const id of cur) {
      if (old[id] === undefined) added.push(`${key}:${id}`);
      else out[id] = old[id];
    }
    for (const id of Object.keys(old)) if (!cur.includes(id)) removed.push(`${key}:${id}`);
    return out;
  };
  const next: Baseline = {
    schema: 1,
    ...(inp.baseline.note === undefined ? {} : { note: inp.baseline.note }),
    wholeTree: pick(v.wholeTree, inp.baseline.wholeTree, 'wholeTree'),
    overBudget: pick(v.overBudget, inp.baseline.overBudget, 'overBudget'),
  };
  return { next, added, removed };
}

export function parseBaseline(text: string): Baseline {
  const doc = JSON.parse(text) as Partial<Baseline>;
  if (doc.schema !== 1 || typeof doc.wholeTree !== 'object' || typeof doc.overBudget !== 'object') {
    throw new Error(
      `${BASELINE_REL}: expected {"schema": 1, "wholeTree": {...}, "overBudget": {...}}`
    );
  }
  return doc as Baseline;
}

export function serialiseBaseline(b: Baseline): string {
  const sorted = (r: Record<string, string>): Record<string, string> =>
    Object.fromEntries(
      Object.keys(r)
        .sort(byteOrder)
        .map((k) => [k, r[k]])
    );
  return `${JSON.stringify(
    {
      schema: 1,
      ...(b.note === undefined ? {} : { note: b.note }),
      wholeTree: sorted(b.wholeTree),
      overBudget: sorted(b.overBudget),
    },
    null,
    2
  )}\n`;
}

function readInputs(root: string): Inputs {
  const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
  const durations = JSON.parse(read(DURATIONS_REL)) as {
    gate_step_p90_seconds?: Record<string, number>;
  };
  return {
    lock: JSON.parse(read(LOCK_REL)) as LockEntry[],
    exempt: exemptRowsOf(read(EXEMPT_REL)),
    baseline: parseBaseline(read(BASELINE_REL)),
    p90: durations.gate_step_p90_seconds ?? {},
    ledger: TRACE_LEDGER,
  };
}

// ---------------------------------------------------------------------------
// selftest
// ---------------------------------------------------------------------------

async function selftest(): Promise<number> {
  const cases: ControlCase[] = [];
  const check = (name: string, ok: boolean, detail = ''): void => {
    cases.push({ name, ok, detail: detail || undefined });
  };
  const good: LockEntry[] = [
    { id: 'g:scoped', gate: true, paths: ['src/**'], pathsOrigin: 'declared' },
    { id: 'g:whole', gate: true },
    { id: 'g:slow', gate: true, slow: true, budgetS: 60, names: ['**'], pathsOrigin: 'traced' },
    { id: 'g:env', gate: true, env: { T: 'v' }, lists: [''], pathsOrigin: 'declared' },
    { id: 'b:build', gate: false },
  ];
  const base = (over: Partial<Inputs> = {}): Inputs => ({
    lock: good,
    exempt: new Map([['g:env', 'network']]),
    baseline: {
      schema: 1,
      wholeTree: { 'g:whole': 'BLOCKER: reads every tracked file by design, measured 2026-11-28' },
      overBudget: {},
    },
    p90: { 'g:scoped': 2, 'g:slow': 40 },
    ledger: { 'g:slow': { verdict: 'paths' } },
    ...over,
  });
  const parts = (inp: Inputs): string[] => contractFindings(inp).map((f) => `${f.part}:${f.id}`);
  const sw = (lock: LockEntry[]): LockEntry[] => lock;

  check(
    'CONTROL: a complete fixture estate has no finding',
    parts(base()).length === 0,
    parts(base()).join(' ')
  );

  // One red per missing field.
  check(
    'a gate missing its inputs, and not in the baseline, reds on inputs',
    parts(base({ lock: sw([...good, { id: 'g:new', gate: true }]) })).includes('inputs:g:new')
  );
  check(
    'a gate whose exempt row names no kind reds on kind',
    parts(
      base({
        exempt: new Map([
          ['g:env', 'network'],
          ['g:scoped', null],
        ]),
      })
    ).includes('kind:g:scoped')
  );
  check(
    'a gate with an env entry and no exempt row reds on kind',
    parts(base({ exempt: new Map() })).includes('kind:g:env')
  );
  check(
    'a slow gate with no budgetS reds on budget',
    parts(
      base({ lock: good.map((e) => (e.id === 'g:slow' ? { ...e, budgetS: undefined } : e)) })
    ).includes('budget:g:slow')
  );
  check(
    'a slow gate whose budgetS is not above the fast tier reds on budget',
    parts(base({ lock: good.map((e) => (e.id === 'g:slow' ? { ...e, budgetS: 5 } : e)) })).includes(
      'budget:g:slow'
    )
  );
  check(
    'a fast gate declaring budgetS reds on budget',
    parts(
      base({ lock: good.map((e) => (e.id === 'g:scoped' ? { ...e, budgetS: 30 } : e)) })
    ).includes('budget:g:scoped')
  );
  check(
    'a gate whose p90 is over its budget reds on budget',
    parts(base({ p90: { 'g:scoped': 11, 'g:slow': 40 } })).includes('budget:g:scoped') &&
      parts(base({ p90: { 'g:scoped': 2, 'g:slow': 61 } })).includes('budget:g:slow')
  );
  check(
    'CONTROL: the same over-budget gate held in the overBudget baseline is silent',
    !parts(
      base({
        p90: { 'g:scoped': 11, 'g:slow': 40 },
        baseline: {
          ...base().baseline,
          overBudget: { 'g:scoped': 'BLOCKER: measured over, fix tracked' },
        },
      })
    ).includes('budget:g:scoped')
  );
  check(
    'a baselined whole-tree gate that now declares inputs reds until drained',
    parts(
      base({
        lock: good.map((e) =>
          e.id === 'g:whole' ? { ...e, paths: ['x'], pathsOrigin: 'declared' } : e
        ),
      })
    ).includes('baseline:g:whole')
  );
  check(
    'a whole-tree row without a BLOCKER reason reds',
    parts(
      base({ baseline: { schema: 1, wholeTree: { 'g:whole': 'because' }, overBudget: {} } })
    ).includes('baseline:g:whole')
  );
  check(
    "a pathsOrigin 'traced' gate with no paths ledger row reds on trace",
    parts(base({ ledger: {} })).includes('trace:g:slow')
  );
  check(
    'a whole-tree gate the ledger traced as scoped reds on trace',
    parts(
      base({ ledger: { 'g:slow': { verdict: 'paths' }, 'g:whole': { verdict: 'paths' } } })
    ).includes('trace:g:whole')
  );

  // The shrink-only drain: never adds.
  const grown = base({ lock: sw([...good, { id: 'g:new', gate: true }]) });
  const d1 = drain(grown);
  check(
    'a drain that would ADD an id reports it (and main refuses to write)',
    d1.added.includes('wholeTree:g:new') && !('g:new' in d1.next.wholeTree),
    JSON.stringify(d1.added)
  );
  const fixed = base({
    lock: good.map((e) =>
      e.id === 'g:whole' ? { ...e, paths: ['x'], pathsOrigin: 'declared' } : e
    ),
  });
  const d2 = drain(fixed);
  check(
    'CONTROL: a pure drain removes the fixed id and adds nothing',
    d2.added.length === 0 &&
      d2.removed.includes('wholeTree:g:whole') &&
      !('g:whole' in d2.next.wholeTree)
  );
  check(
    'the baseline round-trips through its serialiser with sorted keys',
    serialiseBaseline(
      parseBaseline(serialiseBaseline({ schema: 1, wholeTree: { b: 'x', a: 'y' }, overBudget: {} }))
    ).indexOf('"a"') <
      serialiseBaseline({ schema: 1, wholeTree: { b: 'x', a: 'y' }, overBudget: {} }).indexOf('"b"')
  );

  // THE TRACE CONTROL, through trace-honest's own judgement (trace-judge.ts, the pure module trace-honest.ts runs): a fixture gate reading a file outside its paths is red, and the same gate reading only its declared file is not. Imported from trace-judge.ts, never trace-honest.ts, so this gate's reach holds no tracer and none of its tree writes or record reads.
  const th = await import('../ci-runner/trace-judge');
  const attr = (reads: string[]) => ({
    reads: new Set(reads),
    gitlinkReads: new Set<string>(),
    listed: new Set<string>(),
    gitHistory: [],
    gitIndex: [],
    ignored: new Map<string, number>(),
    buildOutput: [],
    cacheState: [],
  });
  const fixture = {
    id: 'g:fixture',
    run: 'x',
    gate: true,
    paths: ['src/a.ts'],
    pathsOrigin: 'traced',
    leaves: [],
  };
  const outside = th.traceFindings(
    fixture as never,
    attr(['src/a.ts', 'src/b.ts']) as never,
    0,
    new Set()
  );
  check(
    'TRACE: a fixture gate reading a file outside its paths is red through trace-judge traceFindings (the judgement trace-honest runs)',
    outside.some((f) => f.what.includes('src/b.ts')),
    JSON.stringify(outside)
  );
  const inside = th.traceFindings(fixture as never, attr(['src/a.ts']) as never, 0, new Set());
  check(
    'TRACE CONTROL: the same gate reading only its declared file is green',
    inside.length === 0,
    JSON.stringify(inside)
  );

  // Review 049ee30b.1: a hand-built attribution with folded name globs and no recorded scan command says so, and never prints an invented `git ls-files` line.
  const folded = th.traceFindings(
    fixture as never,
    { ...attr(['src/a.ts']), gitNameGlobs: ['docs/**'] } as never,
    0,
    new Set()
  );
  check(
    'TRACE: folded name globs with no recorded scan command are named as such, with no invented command',
    folded.length === 1 &&
      folded[0]?.what.includes('(no scan command recorded)') === true &&
      !folded[0]?.what.includes('git ls-files'),
    JSON.stringify(folded)
  );

  // THE REAL TREE, read the way main reads it.
  const real = readInputs(REPO);
  const findings = contractFindings(real);
  check(
    `the real lock (${real.lock.filter((e) => e.gate).length} gates) carries no contract finding today`,
    findings.length === 0,
    findings
      .slice(0, 5)
      .map((f) => `${f.id}: ${f.what}`)
      .join('; ')
  );
  return summarizeControls(cases);
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

async function main(argv: string[]): Promise<number> {
  if (argv.includes('--selftest')) return selftest();
  const unknown = argv.filter((a) => !['--write-baseline', '--json'].includes(a));
  if (unknown.length > 0) {
    console.error(`check-gate-contract: unknown argument(s) ${unknown.join(' ')}`);
    return 2;
  }
  const inp = readInputs(REPO);
  const gates = inp.lock.filter((e) => e.gate);
  if (gates.length < MIN_GATES) {
    console.error(
      `✗ VACUOUS: ${LOCK_REL} holds ${gates.length} gate(s), below the floor of ${MIN_GATES}; the read broke, so a green would mean nothing`
    );
    return 1;
  }

  if (argv.includes('--write-baseline')) {
    const d = drain(inp);
    // THE WRITE DECISION IS the shared guard's; `drain` already computed the growth (`added`), so it is passed as the additions.
    const verdict = writeBaselineVerdict({
      baselineExists: true,
      firstSeedFlag: false,
      additions: d.added,
    });
    if (verdict !== null) {
      const held =
        Object.keys(inp.baseline.wholeTree).length + Object.keys(inp.baseline.overBudget).length;
      console.error(
        `\n\u2717 ${renderRefusal(verdict, {
          baselineLabel: BASELINE_REL,
          noun: 'row',
          previousCount: held,
          newCount: held - d.removed.length + d.added.length,
          rekeyHint: false,
        })}`
      );
      return 1;
    }
    fs.writeFileSync(path.join(REPO, BASELINE_REL), serialiseBaseline(d.next));
    console.log(
      `check-gate-contract: drained ${d.removed.length} row(s) (${d.removed.join(', ') || 'none'}), added none`
    );
    return 0;
  }

  const findings = contractFindings(inp);
  const v = violators(inp);
  const kinds: Record<string, number> = {};
  for (const e of gates) {
    const k = reuseKind(e, inp.exempt) ?? 'none';
    kinds[k] = (kinds[k] ?? 0) + 1;
  }
  const judged = gates.filter((e) => typeof inp.p90[e.id] === 'number').length;
  const shape =
    `${gates.length} gates: ${gates.length - v.wholeTree.length} declare inputs, ${v.wholeTree.length} whole-tree (baseline ${Object.keys(inp.baseline.wholeTree).length}); ` +
    `reuse ${Object.entries(kinds)
      .sort((a, b) => byteOrder(a[0], b[0]))
      .map(([k, n]) => `${k}=${n}`)
      .join(' ')}; ` +
    `budgets: ${gates.filter((e) => e.slow === true).length} slow declared, ${judged} judged by CI p90, ${gates.length - judged} unjudged, ${v.overBudget.length} over (baseline ${Object.keys(inp.baseline.overBudget).length})`;
  if (argv.includes('--json')) {
    console.log(
      JSON.stringify({ findings, wholeTree: v.wholeTree, overBudget: v.overBudget, kinds }, null, 2)
    );
  }
  if (findings.length > 0) {
    console.error(`✗ gate-contract: ${findings.length} finding(s). ${shape}`);
    for (const f of findings)
      console.error(`    [${f.part}] ${f.id}: ${f.what}\n        fix: ${f.fix}`);
    console.error(
      '  The contract: agent/plans/PLAN-ciquick-gate-contract.md (Design), and .claude/agents/gate-author.md (Wiring).'
    );
    return 1;
  }
  console.log(`✓ gate-contract: ${shape}`);
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    console.error(`check-gate-contract: ${(err as Error).stack ?? String(err)}`);
    process.exitCode = 1;
  }
);
