/**
 * The controls runner: one loop, instead of thirty-five.
 *
 * WHY A SHARED MODULE, and the argument is this repo's own. `shrink-only-baseline.ts:25-31`
 * already made it for the control *data*: "WHY A SHARED MODULE RATHER THAN SEVEN COPIES.
 * Because it was a class, not an instance… Seven copies of this logic would be seven
 * chances to drift." That reasoning stopped at the data. `sharedSelftestCases()` is
 * consumed at nine call sites and every one of them still writes its own assertion closure
 * and its own loop.
 *
 * Measured 2026-09-01 across `scripts/gates/check-*.ts`: 35 of 101 files hand-roll the closure,
 * in two idioms — a `failures: string[]` form (12 files, 8 byte-identical) and a counter
 * form (20 files, 5 clusters). ~196 duplicated lines.
 *
 * THE DRIFT IS NOT HYPOTHETICAL, though it is smaller than first reported. A survey of
 * those copies claimed three defects; probing each one kept ONE:
 *
 *   - REAL. Five gates inline unconditional `\x1b[…` escapes and pipe them into non-TTY CI
 *     logs -- `check-dead-css.ts:187`, `check-docker-image-freshness.ts:312`,
 *     `check-landmarks.ts:52`, `check-ssr-locale.ts:62`, `check-svg-theme-reach.ts:60`.
 *     Demonstrated with `cat -v` on a piped run. `scripts/lib/console.ts:8-15` already
 *     gates the identical codes on `process.stdout.isTTY`, and ten files import it.
 *   - NOT A DEFECT. `check-i18n-cross-locale.ts:555` was reported as discarding
 *     `selftest()`'s return value. It cannot: `selftest(): void` and it calls
 *     `process.exit(1)` itself at `:536`. Planting a failing control there exits 1 today.
 *   - NOT A DEFECT. `check-merge-method-prose.ts:78` writes `bad = 1` rather than `bad++`.
 *     Its caller is `process.exit(main())`, so a saturating 1 is a correct non-zero, and a
 *     true count is arguably worse -- an exit code above 125 wraps.
 *
 * Recording all three is the point. Two of them were a SUB-AGENT'S report taken at face
 * value and repeated in a commit message before anyone ran the code; the rule that a
 * report is not evidence until spot-checked was learned here at the cost of a correction.
 *
 * A SHARED HARNESS IS A SHARED POINT OF FAILURE, and that is the honest cost. If this
 * function ever passes silently, every gate on it goes blind AT ONCE — strictly worse than
 * 35 hand-rolled closures of which one is already broken. So it ships with a meta-control
 * that plants a failing case and requires a non-zero return; see
 * `.ci/rediacc_ci/tests/gates/test_gate_gate_anti_vacuity.py`. The harness may not acquire its
 * first consumer before that control exists.
 *
 * WHAT THIS DELIBERATELY DOES NOT OWN: the findings report. Measured across ten gates, the
 * pass/fail prose is TEN DISTINCT SHAPES, and that is correct — the sentence explaining
 * what failed and why is the gate's whole value. This module counts the scaffolding and
 * never the reasons.
 */
import { GREEN, NC, RED } from './console.js';

/** One control. Identical to the shape `sharedSelftestCases()` already returns. */
export interface ControlCase {
  name: string;
  ok: boolean;
  /** Printed indented under a FAIL. Never printed on a PASS. */
  detail?: string;
}

export interface RunControlsOptions {
  /**
   * Where PASS lines go. FAIL lines always go to stderr, so a red survives a caller that
   * pipes stdout somewhere. Default: `console.log`.
   */
  log?: (line: string) => void;
  /** Default: `console.error`. */
  err?: (line: string) => void;
}

/**
 * Run every case, print one line each, and return the FAILURE COUNT.
 *
 * Returns a count and never a boolean, deliberately: two gates in the corpus use a
 * saturating `bad = 1` and cannot say how many controls failed. `0` means every control
 * behaved. A caller wanting a boolean writes `=== 0` and is explicit about it.
 *
 * THE EMPTY ARRAY IS A FAILURE, not a pass. A controls run that verified nothing is the
 * exact vacuity this repo gates against everywhere else, and a caller whose case-builder
 * silently returned `[]` would otherwise get a confident `0`. It returns 1 and says so.
 */
export function runControls(cases: ControlCase[], opts: RunControlsOptions = {}): number {
  const log = opts.log ?? ((l: string) => console.log(l));
  const err = opts.err ?? ((l: string) => console.error(l));

  if (cases.length === 0) {
    err(`  ${RED}FAIL${NC}  no controls were supplied, so this run verified nothing`);
    return 1;
  }

  let failed = 0;
  for (const c of cases) {
    if (c.ok) {
      log(`  ${GREEN}PASS${NC}  ${c.name}`);
    } else {
      failed += 1;
      err(`  ${RED}FAIL${NC}  ${c.name}${c.detail ? `\n        ${c.detail}` : ''}`);
    }
  }
  return failed;
}

/**
 * Run the cases, print the one-line verdict (`✓ N controls passed` or `✗ F/N controls failed`), and return the exit code. Three gates carried this tail verbatim until check:ci-shape-duplication counted the third copy (2026-09-26).
 */
export function summarizeControls(cases: ControlCase[], opts: RunControlsOptions = {}): number {
  const failed = runControls(cases, opts);
  const log = opts.log ?? ((l: string) => console.log(l));
  log(
    failed === 0
      ? `${GREEN}✓${NC} ${cases.length} controls passed`
      : `${RED}✗${NC} ${failed}/${cases.length} controls failed`
  );
  return failed === 0 ? 0 : 1;
}

/**
 * The case list and the `check(name, ok, detail?)` closure that every hand-written selftest builds its controls with. Returns both so the caller ends in `controlsPass(cases)`. The same four lines opened the selftests of eight gates until check:ci-shape-duplication counted the fourth copy (2026-12-15).
 */
export function controlRecorder(): {
  cases: ControlCase[];
  check: (name: string, ok: boolean, detail?: string) => void;
} {
  const cases: ControlCase[] = [];
  return {
    cases,
    check: (name, ok, detail = '') => {
      cases.push({ name, ok, detail: detail || undefined });
    },
  };
}

/** Like `controlRecorder`, for a control stated as `check(name, actual, expected)`: it passes when the two JSON-serialize alike and prints both on a FAIL. */
export function equalityRecorder(): {
  cases: ControlCase[];
  check: (name: string, actual: unknown, expected: unknown) => void;
} {
  const cases: ControlCase[] = [];
  return {
    cases,
    check: (name, actual, expected) => {
      cases.push({
        name,
        ok: JSON.stringify(actual) === JSON.stringify(expected),
        detail: `expected ${JSON.stringify(expected)}\n        got      ${JSON.stringify(actual)}`,
      });
    },
  };
}

/** Run and summarize the cases, and say whether every one passed. */
export function controlsPass(cases: ControlCase[]): boolean {
  return summarizeControls(cases) === 0;
}

/**
 * Controls that compare a rendered string with the expected one: `[name, got, want]` each, the detail naming both. Three gates
 * (check-account-i18n-casing, check-account-style-tokens, check-visual-kit) mapped their table this way until
 * check:ci-shape-duplication counted the third copy (2026-12-16).
 */
export function stringCases(cases: readonly (readonly [string, string, string])[]): ControlCase[] {
  return cases.map(([name, got, want]) => ({
    name,
    ok: got === want,
    detail: `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`,
  }));
}

/**
 * Print the gate's controls heading, run and summarize the cases, and exit 1 when any failed: the step every gate takes before it trusts its own verdict. The three account gates (i18n-key-usage, page-reachability, raw-keys) carried these five lines verbatim until check:ci-shape-duplication counted the third copy (2026-11-29).
 */
export function requireControls(
  heading: string,
  cases: ControlCase[] | (() => ControlCase[])
): void {
  console.log(heading);
  // A thunk is built after the heading is printed, as the pre-helper code did, so a case list that throws or logs while it is built still follows its heading (review 451831fe.2).
  if (summarizeControls(typeof cases === 'function' ? cases() : cases) !== 0)
    refuse('controls failed; the gate cannot be trusted');
}

/**
 * Refuse: print a diagnostic to stderr and exit 1, never returning.
 *
 * WHY THIS EXISTS. `check:ci-shape-duplication` found the same ~5-line span in three
 * gates on 2026-09-02 — a multi-line `console.error(...)` immediately followed by
 * `process.exit(1)`. The first response was to record an accepted divergence arguing the
 * three were "a shared token skeleton, not a shared purpose": a control-fixture table, a
 * missing-subject refusal, and an over-report control. The operator overruled that, and
 * reading the three spans side by side they were right — the intents differ, but the ACT
 * is identical and it is the act that was duplicated: state why the gate cannot answer,
 * then stop. That is one thing.
 *
 * `never` is load-bearing: at a call site the compiler then knows the code after it is
 * unreachable, which is exactly what a hand-written `console.error(); process.exit(1);`
 * pair does NOT give you.
 *
 * Lines are joined with '\n', so a caller passes the shape it already had rather than
 * pre-formatting a blob. The leading ✗ stays the caller's, because several of these
 * messages continue past the first line with indented detail that is not a failure marker.
 */
export function refuse(...lines: string[]): never {
  console.error(lines.join('\n'));
  process.exit(1);
}

/**
 * Refused: print the same diagnostic to stderr and hand back the exit CODE.
 *
 * WHY A SIBLING RATHER THAN A SECOND CALLER OF `refuse`. `refuse` is typed `never` and
 * calls `process.exit(1)`, which is right for a gate whose entry point is bare. It is
 * wrong for the larger half of this estate, where the work happens in a `main(): number`
 * and the caller does `process.exit(main())`: exiting from inside `main` skips whatever
 * the caller does with the code, and in a `--selftest` run it takes the process down
 * before the remaining controls have run. So those gates hand-rolled the act instead,
 * and `check:ci-shape-duplication` found the result on 2026-09-06 as three separate
 * fingerprints over nineteen sites:
 *
 *   fa4c5266d492  4 copies   `<report>(` ... `);` `return 1;` `}`
 *   688d3ea329cc  3 copies   the same span shifted one line
 *   9528ce83ba0f  3 copies   the `console.error(` spelling of it
 *
 * That is the identical ACT the `refuse` docstring above records the operator ruling on:
 * state why the gate cannot answer, then stop. The only difference is HOW it stops, so
 * the answer is a second verb rather than a second argument, and a return type of `1`
 * rather than `number` so a `main` that returns a union still narrows.
 *
 * ADOPTION IS LOSSLESS, and that is worth stating because it is what made the conversion
 * safe. `process.stderr.write('x\n')`, `console.error('x')` and `refused('x')` emit the
 * same bytes: the joined lines plus exactly one trailing newline. A site whose message
 * ended in `\n` therefore drops that `\n` and nothing else changes on the wire.
 */
export function refused(...lines: string[]): 1 {
  console.error(lines.join('\n'));
  return 1;
}

/**
 * VACUOUS: the corpus this gate enumerates came back EMPTY.
 *
 * A gate that scans a corpus and finds nothing prints a tick, and that tick is
 * indistinguishable from a clean tree. `check:ci-enumeration-vacuity` exists to refuse
 * that shape, and on 2026-09-06 it turned out that gate could not SEE most of its
 * subjects: its predicate wants `git\s+ls-files`, and every TypeScript enumerator here
 * writes the argv-array form, `execFileSync('git', ['ls-files', ...])`, where a comma
 * stands between the two words. Nineteen tracked scripts were invisible to it, six of
 * them without any guard at all, and this helper is what those six got.
 *
 * SET-BASED, NEVER A TYPED COUNT. Driver contract section 6: a floor must be set-based
 * or corpus-derived. "The enumeration returned nothing" needs no number, cannot drift as
 * the tree grows, and is the only floor that is exactly as strong the day it is written
 * as five years later. A typed `MIN_FILES = 300` is worse than nothing, because it reads
 * as diligence while sitting below any realistic truncation: the gates-lock emitter
 * carried one 120 below its live count until it was replaced with a two-reading
 * agreement check.
 *
 * `label` names the corpus in the operator's words, not the variable's: "tracked .sh
 * files under .ci/scripts" tells a reader which pathspec to go and look at, where
 * "files" tells them nothing.
 */
export function refuseIfEmpty<T>(items: T[], label: string, hint: string): T[] {
  if (items.length > 0) return items;
  refuse(
    `✗ VACUOUS: the corpus is empty (${label}).`,
    '  A scan of nothing prints the same tick as a clean tree, so this gate refuses',
    '  rather than reporting a pass it did not earn.',
    `  ${hint}`
  );
}

/**
 * The fail callback of a hand-written selftest: print `format(message)` to stderr and exit 1.
 * `never` lets the compiler treat the code after a `fail(...)` call as unreachable.
 */
export function selftestFailer(format: (message: string) => string): (message: string) => never {
  return (message: string): never => {
    console.error(format(message));
    process.exit(1);
  };
}

/**
 * The `--selftest` dispatch of a gate's main(): when the flag is present, run `selftest`
 * (which exits non-zero itself on a failed control), print the ok line and return true so
 * the caller returns before the real scan.
 */
export function dispatchSelftest(gate: string, selftest: () => void, detail = ''): boolean {
  if (!process.argv.includes('--selftest')) return false;
  selftest();
  console.log(`${gate}: selftest ok${detail}`);
  return true;
}

/**
 * The head of a gate's main() when it has controls and a `--selftest` flag: under the flag, run the controls once and print the ok line (return true so the caller returns before the real scan); otherwise run the controls before the real verdict (return false). The same eight lines sat at the top of check-account-live-state-leases, check-account-no-raw-fetch and check-scenario-replay-coverage until check:ci-shape-duplication counted the third copy (2026-12-07).
 */
export function selftestThenControls(
  gate: string,
  heading: string,
  cases: ControlCase[] | (() => ControlCase[])
): boolean {
  if (dispatchSelftest(gate, () => requireControls(heading, cases))) return true;
  requireControls(heading, cases);
  return false;
}

/**
 * The tail of a check or a selftest: print the failure line to stderr and return 1 when `failed` is above zero, otherwise print the ok line and return 0. The same five-line `if (failed) { console.error; return 1 } console.log; return 0` ended check-ai-command-cards, check-package-key-budget and check-shard-manifest-coverage until check:ci-shape-duplication counted the third copy (2026-12-07); the lines differ, the act (say which, then return the exit code) is one.
 */
export function verdictRc(failed: number, failLine: string, okLine: string): number {
  if (failed > 0) {
    console.error(failLine);
    return 1;
  }
  console.log(okLine);
  return 0;
}
