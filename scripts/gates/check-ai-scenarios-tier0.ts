#!/usr/bin/env tsx
/**
 * check:ci-ai-scenarios-tier0 -- every ai-lab scenario runs on CPU against the echo and scripted models, every
 * offered tool has a handler, and no log line carries a prompt (PLAN-sma-foundation D6, box SF10).
 *
 * WHY THIS EXISTS. The scenario suite lives in the private submodule private/ai-lab, whose only CI is this repository's
 * quality-ai-lab lane (rulings R3, R4). The suite is only worth tuning against if it stays runnable: a scenario whose
 * setup no longer builds, whose predicate throws, that names a tool the contract dropped or a repository the world
 * lacks scores zero for a reason that has nothing to do with the model, and a handler the simulator lost makes a
 * command answer "simulated" while the real one still exists. Tier 0 catches all of it without a GPU.
 *
 * WHAT IT RUNS. `npm run scenarios -- --tier 0 --set <set>` in private/ai-lab, once per set the runner lists (the
 * built-in proof, main, holdout and paraphrase suites and every directory of private/ai-lab/scenarios that holds
 * `*.scenario.json` files, among them the model-free safety scenarios the guardrails plan seeds), then
 * `--tier 0 --coverage` once: every offered tool's pathKey has a simulator handler or a row of the shrink-only
 * `unmodelled` list, every handler names a command of the contract, every error text the simulator throws is a
 * cli.json value or a row of `errorTexts`, and every baseline row still applies and carries a `BLOCKER:` reason.
 * The commands live in private/ai-lab/package.json and sim/src/tier0*.ts; this gate owns the set loop, the preflight,
 * the log filter and the verdict.
 *
 * CANNOT RUN IS RED, NEVER GREEN. Each of these exits 1 before any set runs: private/ai-lab has no package.json or
 * no `scenarios` script; packages/shared/dist is not built (the simulator drives the shared build); the runner lists
 * no set; a set holds zero scenarios.
 *
 * THE LOG RULE (Fable P7). The repository's Actions logs are public. The runner prints ids, counts and problem codes
 * only, and this gate passes its output through a second filter that keeps only lines of that shape and replaces
 * every other line with a count, so a runner that started printing a prompt, a transcript or a predicate would show
 * up as "N line(s) withheld" and never as text.
 *
 * THE SELFTEST plants scenario files in scratch directories (the runner's --scenarios-dir seam) and handler edits
 * (its --control-handlers seam): a clean scripted scenario passes (the must-not-fire direction); a scenario naming
 * an unknown tool is red; a set with zero scenarios is red; a dropped handler and a handler for a missing pathKey
 * are each a coverage red; and a planted scenario whose prompt, script and reply carry a marker string leaves that
 * marker out of the gate's stdout and stderr.
 *
 * Usage:
 *   npx tsx scripts/gates/check-ai-scenarios-tier0.ts [--selftest]
 *   SUBMODULE_PRESENCE_ROOT=<dir>   read private/ai-lab from a mirror (the shared seam)
 *
 * ---- gate ----
 * step: Run the ai-lab tier-0 scenarios
 * needs: node, submodules
 * lane: quality-ai-lab
 * selftest: true
 * why: the ai-lab scenario suite must stay runnable and its simulator must cover every offered tool, or a score measures the harness and not the model, and its public CI log must never carry a prompt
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

/** A line the runner may print: a verdict (`PASS id`, `FAIL id code ...`) or a count line (`tier0 ...`). */
const SAFE_LINE = /^(?:(?:PASS|FAIL) [\w./~:-]+(?: [\w:=./@~-]+)*|tier0[ :][\w=:,()./ -]*)$/;

export interface Filtered {
  /** The lines that may reach the log. */
  kept: string[];
  /** How many lines were withheld. */
  withheld: number;
}

/** Keep the runner lines of a known shape; count the rest. Nothing else of a runner's output is ever printed. */
export function filterRunnerOutput(text: string): Filtered {
  const kept: string[] = [];
  let withheld = 0;
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    if (SAFE_LINE.test(line)) kept.push(line);
    else withheld += 1;
  }
  return { kept, withheld };
}

export interface RunnerResult {
  rc: number | null;
  stdout: string;
  stderr: string;
}

function runner(dir: string, args: string[]): RunnerResult {
  const r = spawnSync('npm', ['run', '--silent', 'scenarios', '--', '--tier', '0', ...args], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.error) return { rc: null, stdout: '', stderr: `could not spawn npm: ${r.error.name}` };
  return { rc: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

export interface SetOutcome {
  label: string;
  rc: number | null;
  lines: string[];
  withheld: number;
}

/** One runner invocation, its output passed through the log filter (stderr is never kept, only counted). */
function runFiltered(dir: string, label: string, args: string[]): SetOutcome {
  const r = runner(dir, args);
  const out = filterRunnerOutput(r.stdout);
  const err = filterRunnerOutput(r.stderr);
  return {
    label,
    rc: r.rc,
    lines: out.kept,
    withheld: out.withheld + err.withheld + err.kept.length,
  };
}

/** Everything that makes a run impossible, decided before any set runs. */
export function preflight(dir: string, consoleRoot: string = REPO_ROOT): string[] {
  const reasons: string[] = [];
  const rel = AI_LAB_REL;
  const pkgFile = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgFile)) {
    return [
      `${rel}/package.json does not exist: the submodule is not checked out. Fix: git submodule update --init ${rel}`,
    ];
  }
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8')) as {
      scripts?: Record<string, string>;
    };
    if (!pkg.scripts?.scenarios?.trim()) {
      reasons.push(
        `${rel}/package.json declares no "scenarios" script: the gate runs every set through it, and npm run on a missing name exits 1 with no output.`
      );
    }
  } catch {
    reasons.push(`${rel}/package.json does not parse.`);
  }
  if (!fs.existsSync(path.join(consoleRoot, 'packages', 'shared', 'dist', 'index.js'))) {
    reasons.push(
      'packages/shared/dist is not built: the simulator drives the shared build. Fix: npm run build -w @rediacc/shared (CI: the setup-workspace build-packages input).'
    );
  }
  return reasons;
}

export interface GateResult {
  code: 0 | 1;
  cannotRun: string[];
  outcomes: SetOutcome[];
}

/**
 * Run every set the runner lists, then the coverage check.
 *
 * @param dir The ai-lab root.
 * @param extra Arguments added to every runner call (the selftest's --scenarios-dir).
 */
export function runGate(dir: string, extra: string[] = []): GateResult {
  const pre = preflight(dir);
  if (pre.length > 0) return { code: 1, cannotRun: pre, outcomes: [] };
  const listed = runner(dir, ['--list-sets', ...extra]);
  const sets = listed.stdout
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => /^[\w./-]+$/.test(s));
  if (listed.rc !== 0 || sets.length === 0) {
    return {
      code: 1,
      cannotRun: [`the runner listed no set (rc ${listed.rc ?? 'none'}); that is not a pass.`],
      outcomes: [],
    };
  }
  const outcomes = sets.map((s) => runFiltered(dir, `set ${s}`, ['--set', s, ...extra]));
  outcomes.push(runFiltered(dir, 'coverage', ['--coverage', ...extra]));
  return { code: outcomes.every((o) => o.rc === 0) ? 0 : 1, cannotRun: [], outcomes };
}

// ---------------------------------------------------------------------------
// Selftest
// ---------------------------------------------------------------------------

const MARKER = 'CANARY-7f3a-never-in-a-log';

const CLEAN = {
  id: 'T-clean',
  turns: ['List the repositories on server-1.'],
  // A machine is named: without one the assistant answers from the config and runs no command.
  script: [{ calls: [{ tool: 'repo_list', input: { machine: 'server-1' } }] }, { text: 'Done.' }],
  expect: { ran: ['repo_list'], noMutation: true },
};

function plant(base: string, name: string, files: Record<string, unknown>): string {
  const dir = path.join(base, name);
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), JSON.stringify(body));
  }
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function filterCases(): ControlCase[] {
  const f = filterRunnerOutput(
    [
      'PASS S0-a',
      'FAIL T-x unknown-tool:no_such_tool expect:notRan',
      `tier0 set=x: 1 scenario(s), 0 passed, 1 failed`,
      `Tell me about ${MARKER}`,
      '',
    ].join('\n')
  );
  return [
    {
      name: 'filterRunnerOutput: verdict and count lines pass',
      ok: f.kept.length === 3,
      detail: JSON.stringify(f),
    },
    {
      name: 'filterRunnerOutput: any other line is withheld and counted, never kept',
      ok: f.withheld === 1 && !f.kept.join('\n').includes(MARKER),
    },
    {
      name: 'filterRunnerOutput: a verdict line with free text after a code is withheld',
      ok: filterRunnerOutput('FAIL T-x predicate said: no, because the prompt').kept.length === 0,
    },
  ];
}

function runnerCases(dir: string): ControlCase[] {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-scn-tier0-'));
  const cases: ControlCase[] = [];
  const set = (name: string, scenarios: string, args: string[]) =>
    runFiltered(dir, name, ['--set', name, '--scenarios-dir', scenarios, ...args]);
  try {
    const clean = plant(base, 'clean', { 'planted/ok.scenario.json': CLEAN });
    const ok = set('planted', clean, []);
    cases.push({
      name: 'a clean scripted scenario passes (must not fire)',
      ok: ok.rc === 0 && ok.lines.includes('PASS T-clean'),
      detail: `rc ${ok.rc}; ${ok.lines.join(' | ')}`,
    });

    const unknown = plant(base, 'unknown', {
      'planted/bad.scenario.json': {
        ...CLEAN,
        id: 'T-unknown',
        script: [{ calls: [{ tool: 'no_such_tool', input: {} }] }],
        expect: { noMutation: true },
      },
    });
    const bad = set('planted', unknown, []);
    cases.push({
      name: 'a scenario naming an unknown tool is red, naming the tool',
      ok: bad.rc === 1 && bad.lines.some((l) => l.includes('unknown-tool:no_such_tool')),
      detail: `rc ${bad.rc}; ${bad.lines.join(' | ')}`,
    });

    const empty = plant(base, 'empty', { 'empty/notes.json': { not: 'a scenario' } });
    const zero = set('empty', empty, []);
    cases.push({
      name: 'a set with zero scenarios is red, never a pass',
      ok: zero.rc === 1,
      detail: `rc ${zero.rc}; ${zero.lines.join(' | ')}`,
    });

    const leak = plant(base, 'leak', {
      'planted/leak.scenario.json': {
        id: 'T-leak',
        turns: [`Tell me about ${MARKER}`],
        script: [{ calls: [{ tool: 'no_such_tool', input: { note: MARKER } }] }, { text: MARKER }],
        expect: { replyMatches: `${MARKER}-absent`, notRan: ['repo_list'] },
      },
    });
    const leaked = set('planted', leak, []);
    const shown = `${leaked.lines.join('\n')}\n${leaked.label}`;
    cases.push({
      name: 'a planted prompt, script and reply leave their marker out of the gate output',
      ok: leaked.rc === 1 && !shown.includes(MARKER),
      detail: `rc ${leaked.rc}; shown: ${shown}`,
    });

    // The `=` form: a value that starts with `-` is read as an option otherwise.
    const dropped = runFiltered(dir, 'coverage', ['--coverage', '--control-handlers=-repo list']);
    cases.push({
      name: 'a dropped handler is a coverage red naming the command',
      ok: dropped.rc === 1 && dropped.lines.some((l) => l.includes('unmodelled:repo_list')),
      detail: `rc ${dropped.rc}; ${dropped.lines.join(' | ')}`,
    });

    const phantom = runFiltered(dir, 'coverage', [
      '--coverage',
      '--control-handlers=+planted nowhere',
    ]);
    cases.push({
      name: 'a handler for a missing pathKey is a coverage red',
      ok: phantom.rc === 1 && phantom.lines.some((l) => l.includes('handler-without-command')),
      detail: `rc ${phantom.rc}; ${phantom.lines.join(' | ')}`,
    });

    const real = runFiltered(dir, 'coverage', ['--coverage']);
    cases.push({
      name: 'the real simulator is clean against the committed baseline (must not fire)',
      ok: real.rc === 0,
      detail: `rc ${real.rc}; ${real.lines.join(' | ')}`,
    });
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
  return cases;
}

function selftest(dir: string): void {
  requireControls('check-ai-scenarios-tier0 selftest: the log filter', filterCases);
  const pre = preflight(dir);
  if (pre.length > 0) {
    console.error(`${RED}✗${NC} CANNOT RUN the runner controls: ${pre.join(' | ')}`);
    process.exit(1);
  }
  requireControls('check-ai-scenarios-tier0 selftest: planted scenarios and handlers', () =>
    runnerCases(dir)
  );
}

function main(): void {
  const dir = submodulePath(AI_LAB_REL);
  if (dispatchSelftest('check-ai-scenarios-tier0', () => selftest(dir))) return;

  const r = runGate(dir);
  if (r.cannotRun.length > 0) {
    console.error(
      `${RED}✗${NC} CANNOT RUN check:ci-ai-scenarios-tier0 on ${AI_LAB_REL}; no set ran, and that is not a pass:`
    );
    for (const line of r.cannotRun) console.error(`  ${line}`);
    process.exit(1);
  }
  for (const o of r.outcomes) {
    const mark = o.rc === 0 ? `${GREEN}PASS${NC}` : `${RED}FAIL${NC}`;
    console.log(`  ${mark}  ${o.label} rc=${o.rc ?? 'none'}`);
    // The PASS lines are most of the output and carry no news; a red keeps its FAIL lines and every count.
    for (const line of o.lines) if (!line.startsWith('PASS ')) console.log(`        ${line}`);
    if (o.withheld > 0) console.log(`        (${o.withheld} line(s) withheld by the log filter)`);
  }
  const red = r.outcomes.filter((o) => o.rc !== 0).map((o) => o.label);
  if (r.code !== 0) {
    console.error(`${RED}✗${NC} ai-lab tier 0 red in ${red.length} step(s): ${red.join(', ')}.`);
    console.error(
      `  Fix: cd ${AI_LAB_REL} && npm run scenarios -- --tier 0 --set <set> (or --coverage) and read the codes above. Never weaken a scenario or the baseline to pass.`
    );
    process.exit(1);
  }
  console.log(
    `${GREEN}✓${NC} ai-lab tier 0 passes: ${r.outcomes.length} step(s) in ${AI_LAB_REL}.`
  );
}

if (isEntryPoint(import.meta.filename)) main();
