#!/usr/bin/env python3
"""Run the rediacc_ci suite, and refuse to call a collapsed collection green.

WHAT THIS GATE IS FOR. `pytest` on its own is not a gate. Point it at a directory that no longer exists, mistype `testpaths`, break an import in a conftest, and it prints `no tests ran` and exits 5 -- or, worse, collects a handful of the files it can still see and exits 0. A wrapper that only forwards pytest's exit code turns the second case into a green CI step forever, which is
the same failure `.ci/scripts/quality/check-python-lint.sh` documents for `ruff check` with an empty file list, and the same one `.ci/rediacc_ci/tests/gates/test_gate_gate_anti_vacuity.py` exists to catch across the whole battery.

So this refuses on three separate grounds before it will report a pass:

  1. THE CORPUS ITSELF. `MIN_TESTS` test functions must EXIST in the test files
     on disk. Below that the tests have been deleted or the directory has moved,
     and every count derived from them is meaningless.
  2. THE COLLECTION. pytest must collect at least as many tests as the corpus
     contains. This is the floor that actually catches things: an import error in
     one module, a `python_files` mismatch, a fixture that raises at collection
     time all reduce the collected count while leaving the files in place.
  3. THE RESULT. Every collected test must pass.

WHY TWO FLOORS AND NOT ONE, since docs/ci-overhaul/08-driver-contract.md section 6 rules that a floor must be corpus-derived rather than hand-typed. Floor 2 IS corpus-derived and is the primary: it re-keys itself as tests are added and removed, so a correct rename never reds it. But a corpus-derived floor has one hole, and it is the hole that matters most -- if the test DIRECTORY
disappears,
the corpus is 0, the derived floor is 0, and `0 >= 0` reports green. Floor 1 is
the base case under that recursion: a constant is the only thing that can catch the corpus itself vanishing. It is stated here, with its size argued, rather than being the whole design.

WHY `MIN_TESTS` IS 150 AND NOT 1. Sized to roughly two thirds of the corpus, so a legitimate consolidation has room and a HALF-broken glob does not. It read 40 against phase 2's 65 test functions; phase 3 landed `log`, `proc`, `gitx` and `workflows` with their differentials and the corpus is 187 across six modules, so the floor is re-sized in the same commit rather than left behind
at a number that one module's tests would satisfy on their own. That is the whole hazard a constant floor exists for: it only works while it is proportionate.

This is the same reasoning, and the same shape, as `MIN_PY_FILES=10` in
check-python-lint.sh. Raise it when the suite grows; a deliberate REMOVAL of most of this package's tests should have to edit this line and say why.

EXIT CODES, AND THE ONE DISTINCTION THAT MATTERS.

    0   the suite ran, collected enough, and passed
    1   a real verdict: a test failed, or a floor was not met
    77  pytest is NOT AVAILABLE, so no verdict was reached at all

77 is this repo's "could not run", classified by the ci-runner as BLOCKED -- counted, named and warned about, but never a judgement on the code. It exists because exit 1 here would say "the tests failed", which is false, and which made a pre-push lane refuse every push on a machine that simply lacked the tool. It is NOT a skip and NOT softer: under CI the bootstrap has run, so 77
never fires there; if it ever did, the workflow sees a plain non-zero and the lane is broken, which is correct.

A CONFIG ERROR IS NOT A 77. pytest exiting 4 (usage error) means this repo's own `[tool.pytest.ini_options]` is wrong, which is a defect in the tree and gets a 1. The line between the two is "is the tool here", not "did the tool complain".

HOW pytest IS FOUND. It is not resolved here. `.ci/bootstrap.sh doctor` already implements the three-rung ladder -- $PYTEST_BIN, then a PATH binary AT THE PIN, then the repo-local install under .ci/cache/ -- and its rungs are themselves lifted from `resolve_ruff` in check-python-lint.sh. This parses that report rather than growing a fourth copy of the ladder, so $PYTEST_BIN and the
pin are honoured here for free and cannot drift from what the bootstrap installs.

    .ci/rediacc_ci/check_pytest.py              run the suite and judge it
    .ci/rediacc_ci/check_pytest.py --selftest   prove this gate can fail

NOT YET REGISTERED. There is no `---- gate ----` header in this file on purpose, and the reason is no longer the one first written here: `scripts/gate-bind.ts`'s `inScope` regex has since widened to `^(\\.ci\\/scripts|\\.ci\\/rediacc_ci|scripts)\\/`, and its own selftest pins this very path as in scope, so a header here would now bind rather than sit inert. What is still
missing is the registration the header has to agree with, and that is the root driver's, via package.json, scripts/ci-runner/manifest.ts and the workflow.
"""

import ast
import dataclasses
import datetime
import json
import math
import os
import pathlib
import re
import sys
import tempfile
import time
import tomllib
import xml.etree.ElementTree as ET
from collections.abc import Mapping

# THE HOP, WRITTEN BY HAND EXACTLY ONCE. This file is a script, so it cannot
# import the module that would put its own package on sys.path until its package
# is on sys.path. Everything after this line goes through rediacc_ci.paths.
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from rediacc_ci import core_lease, gitx, log, paths, proc, pytest_impact, pytest_red_names
from rediacc_ci.controls import Controls
from rediacc_ci.core import xml_trusted
from rediacc_ci.quality import pytest_github_env, pytest_slow_quiet, pytest_slow_ratchet

# See the module docstring for why this is a constant and floor 2 is not.
MIN_TESTS = 150


def shard_min_tests(of: int) -> int:
    """MIN_TESTS scaled down for a `--shard`-selected leg holding roughly 1/`of` the corpus -- so a leg that silently ran zero tests (a wrong manifest, an empty leg, a selection bug) still fails floor 1, exactly as the unsharded run already refuses an empty corpus. Integer floor division, floor of 1 so `of` values far above MIN_TESTS never divide it to 0 and turn floor 1 into `0 >= 0`, the exact collapse the module docstring already argues against for the unsharded case."""
    return max(1, MIN_TESTS // of)


# HOW LONG THE SUITE MAY TAKE BEFORE THIS GATE REFUSES, and it is a refusal rather than a crash: see the TimeoutExpired arm in run_pytest.
#
# 900 was the value until 2026-09-07, chosen when the corpus was small. That day it measured 810.16s -- 90 seconds of margin -- while the corpus grew from 318s to 675s in a single day and gains about 200 tests per gate-test port batch. The number is now sized against a MEASURED floor with real headroom, not against the last run that happened to fit, and it is a module constant so
# raising it is one visible edit rather than a literal buried in a call.
#
# 2400 -> 3600 on 2026-09-08, and the CAUSE is named because the number alone would look like drift. `test-claude-hooks.sh` became portable that day (`TWIN_TIMEOUT` in `.ci/rediacc_ci/tests/gates/test_twin_parity.py` replaced a hardcoded 600s that had made any slow twin unportable by construction). It runs 2 229 offline cases in 13m31s and now costs this suite THREE times: the
# ported module itself, plus `test_twin_parity` driving the bash twin, plus the same parity case driving the port. Measured immediately after: 1879s against a 2400s kill timer -- 78% of it, where the previous baseline was 381s.
#
# RAISING THE KILL TIMER IS NOT THE FIX, and must not be mistaken for one. It stops a spurious kill reporting as a gate failure; it does nothing about a 31-minute gate. The real options are to re-tier the claude-hooks parity case into its own lane, or to split that harness so no single subject is billed three times. Both are larger than this line and are tracked as findings.
#
# THAT THREE-TIMES BILLING IS GONE, re-checked 2026-11-18 (PLAN-ciquick-cpu W7). The bash harness was retired and `git ls-files` names no `test-claude-hooks.sh`; test_twin_parity.py registers no hook subject. What remains of test_hooks_delegates.py's cost (1,987 test-s in the 2026-11-17 junit) is its delegated guard suites, each run once: test-block_vm_unverified_push.py alone took 275 cpu-s run by itself, a dispatcher subprocess per case, re-run per mutant control. The one repeat this file still makes is the slow ratchet's serial re-time, and `still_open` re-runs only a test the first re-time left open.
#
# 3600 -> 1080 THE SAME DAY, because 3600 COULD NOT FIRE. This gate runs as the `Python package tests` step of `quality-security` in `ci-quality.yml`, and that job declares `timeout-minutes: 20` -- 1200s. An in-script kill timer above its own job's ceiling is dead code in CI: GitHub cancels the job first, and a cancelled job's only clue is `The operation was canceled.` with no
# verdict, no KILLED line, and no named cause. That is the exact chain `check_job_timeout_headroom.py` was written for, one level down, where that gate cannot see it -- it reads workflow ceilings, never in-script timers.
#
# 1080 = 18 minutes: above the 810.16s the suite measured on 2026-09-07 with real
# margin, and below the 1200s ceiling with two minutes left for the rest of the job. Under it, a suite that overruns is KILLED by this gate WITH its diagnostic instead of vanishing into an opaque cancel. It does not make the suite faster and is not pretending to: if the run genuinely needs longer than the job allows, the job's `timeout-minutes` is the number to argue about, not
# this one. `check:ci-inner-timeout-reachable` now enforces the relationship.
#
# 1080 -> 1800 on 2026-09-15, and this is the case the paragraph above predicted: "if the run genuinely needs longer than the job allows, the job's `timeout-minutes` is the number to argue about, not this one." It was argued and raised, 20 -> 45 minutes, so this timer moves with it and stays reachable.
#
# 2026-09-07 810.16s what 1080 was sized against 2026-09-15 1039.93s run 34970782616 -- 96% of 1080, still passing 2026-09-15 >1080s run 35000491823 -- KILLED at 92% of the corpus, 40 failures seen and no verdict reached
#
# THE SUITE REALLY DID GET SLOWER, and for a good reason rather than a bad one: in `quality-security` shfmt acquisition used to fail fast with exit 77, so eight differentials returned without running shfmt at all. They now acquire it and do the work. That is more coverage per run, and it costs seconds.
#
# 1800 = 30 minutes, under the job's 2700s ceiling with fifteen minutes left for
# the twenty-two steps around it -- including `Quality-gate unit tests`, which runs AFTER this one and has been cancelled on every run of this wave, so its cost is still unknown. As before: this does not make the suite faster and does not pretend to. It buys a VERDICT where there was an opaque kill, and the real fix is still to split what this gate is billed for.
#
# 1800 -> 600 on 2026-09-27 (spec W, quality-pytest split into 3 shard legs). The WHOLE-CORPUS number this constant used to bound no longer describes any single run of this gate: `--shard-manifest`/`--shard` (below) hand it roughly a THIRD of the corpus now, and the unsharded invocation (`npm run check:ci-pytest` with neither flag, still the local dev path) is untouched by this number's history -- it inherits whatever the corpus measures on the day it is run, same as always. 600 was a PROJECTION from the pre-split ratio (1800s bounded a measured 1389s, 1.30x; applied to a third of that corpus), not a measurement, and it was wrong: driven for real the same day against the balanced 3-leg manifest (6290 collected items per leg, LPT-balanced, then by collected-test count and since 2026-09-28 by measured per-file duration -- see this constant's job's own comment in `ci-quality.yml`), legs 2 and 3 were KILLED at 600s having reached 98% and 99%+ of their own progress bars, not because the suite is slow but because the projection undershot by roughly 5-10%.
#
# 600 -> 900 THE SAME DAY, on that measurement: a leg needs just over 600s and comfortably fits under 900s with real margin, matching the roughly 1.3-1.5x ratio this file has kept between a measured floor and its kill timer at every prior sizing (810s/1080s, 1389s/1800s). `timeout-minutes` on the `quality-pytest` job moves with it, 15 -> 20 (1200s), keeping the same 1.33x job-ceiling-over-kill-timer ratio the un-split value held (2400s/1800s). The exact per-leg number is still a projection from an incomplete run (98-99%, not a finished one) rather than a clean pass; `budget_report.py --refresh` (T3.2) reads each leg's own `unit-durations-quality-pytest-s<N>-<sha>` artifact once a green CI run lands, and this comment is due for a correction against that measurement rather than against a second guess.
# 840 s, a minute under the Quality / Pytest job's timeout-minutes: 15 (W T4.1), so this timer fires with a verdict before CI cancels the job without one.
#
# THIS NUMBER BOUNDS ONE LEG, NOT THE CORPUS. The 1800 -> 600 paragraph above said the unsharded invocation "inherits whatever the corpus measures on the day it is run". It did not: until 2026-09-30 the whole-corpus path read this same constant, so `npm run check:ci-pytest` with no `--shard` gave the ENTIRE corpus a one-leg budget.
# Measured 2026-09-30 on this 24-core host at `-n 8 --dist loadgroup`, load average 7-27 from concurrent sessions: 19,487 items, 7,335 test-seconds, 1014.06s wall, 90% of the progress bar at 775s. 7,335 / 8 workers is 917s of pure work, so no packing fits 840s: two runs that day ended "did not finish within 840s" with no verdict.
# The floor is throughput, not one pinned fixture: the 294.65s guards fixture the old `-n 8` cap cited is 233s of test time now, and the largest module is test_core_devbox.py at 1,006 test-seconds spread over all eight workers (its stub farm starts a Python interpreter per stubbed call).
# So the whole-corpus run gets `whole_corpus_timeout_s()` instead: this leg budget times the committed manifest's leg count. The legs are balanced by measured duration, so N legs' budget is the model of the whole, and it moves with this constant rather than drifting from it. 840 x 6 = 5040s, 5.0x the measured 1014s, with room for a host capping `-n` below 8.
# CI never takes that path (ci-quality.yml passes `--shard` on every leg), which is why the whole-corpus bound is a derivation and not a second declared timer: `check:ci-inner-timeout-reachable` compares declared timers against the job ceiling, and no job ceiling applies to a run CI does not make.
RUN_TIMEOUT_S = int(os.environ.get("PYTEST_RUN_TIMEOUT_S") or 840)

# The `of` of `.ci/config/shards/quality-pytest.json`, pinned by a selftest control against the committed manifest so the two cannot drift apart silently.
WHOLE_CORPUS_LEGS = 8
QUALITY_PYTEST_MANIFEST = ".ci/config/shards/quality-pytest.json"
QUALITY_WORKFLOW = ".github/workflows/ci-quality.yml"


def workflow_pytest_legs(workflow_text: str) -> tuple[int, int] | None:
    """The leg counts the `quality-pytest` job declares: its `shard: [1, ..., N]` matrix length and the N of its `(${{ matrix.shard }}/N)` name, or None when the job or either line is missing."""
    job = re.search(
        r"^  quality-pytest:\n(.*?)(?=^  [A-Za-z0-9_-]+:\n)",
        workflow_text,
        re.MULTILINE | re.DOTALL,
    )
    if job is None:
        return None
    body = job.group(1)
    matrix = re.search(r"^\s+shard:\s*\[([^\]]*)\]", body, re.MULTILINE)
    name = re.search(r"matrix\.shard \}\}/(\d+)\)", body)
    if matrix is None or name is None:
        return None
    return len([x for x in matrix.group(1).split(",") if x.strip()]), int(name.group(1))


def whole_corpus_timeout_s() -> int:
    """The kill timer for an unsharded run. An explicit PYTEST_RUN_TIMEOUT_S is the caller's own number and is honoured as given; otherwise the leg budget times the leg count."""
    if os.environ.get("PYTEST_RUN_TIMEOUT_S"):
        return RUN_TIMEOUT_S
    return RUN_TIMEOUT_S * WHOLE_CORPUS_LEGS


# T1.6 (PLAN-ci-time-budget): per-test durations, so budget_report.py --refresh (T3.2) has a real per-unit p90 for this lane instead of falling back to `weight`. `.ci/cache/` is the scratch root (gitignored, and the one place check:ci-gate-tree-writes files as SCRATCH: since PLAN-prepush-full-cpu PF16 this gate claims no `tree:repo`, so its report may not land in the tree), and `ci-quality.yml`'s `quality-pytest` job uploads this exact directory, with include-hidden-files because `.ci` is a dot directory, as `unit-durations-quality-pytest-<sha>`, `if: always()` so a red run's partial durations are captured too -- T3.2 only reads GREEN runs, but a red run is not this constant's business to guess at.
JUNIT_XML_RELPATH = pathlib.PurePosixPath(".ci/cache/quality-pytest/junit.xml")


def junit_xml_path(root: pathlib.Path, shard_index: int | None = None) -> pathlib.Path:
    """Where `--junitxml` writes, given the repo root. A pure function, so the selftest checks it without a pytest run: it moves with `root` rather than being hard-coded absolute, which is the property that keeps this gate runnable from a worktree other than the one it was written in.

    `shard_index` NONE (the default) is the unsharded path, byte-identical to before shard support existed. A leg gets its own `junit-shard-<N>.xml` sibling rather than sharing the bare name: each CI leg is its own job on its own runner, so this is not about avoiding a CI collision, it is about `npm run ci -- --lane quality-pytest --shard i/N` staying safe when a developer reproduces two legs locally, one after another or (accidentally) at once, against the same checkout. `budget_report.parse_unit_duration_artifact` matches any member ending `.xml` inside the uploaded zip, so the extra path segment changes nothing about how a leg's own artifact is read."""
    name = "junit.xml" if shard_index is None else "junit-shard-%d.xml" % shard_index
    return root / ".ci" / "cache" / "quality-pytest" / name


# HOW MANY WORKERS: the cores granted at launch, never a constant. Operator ruling 2026-10-05 (agent/plans/PLAN-prepush-full-cpu.md): no static worker counts in any local or CI lane; every parallel tool sizes itself from the cores actually available when it starts. This supersedes the "STOP AT 2.08x" ruling that fixed this lane at `-n 8` (`PYTEST_JOBS_CAP = 8`) with a matching `weight: 8` in the manifest.
#
# `core_lease.granted_cores()` is the one answer: the ci-runner's grant (`CI_RUNNER_CORES`, exported when the scheduler admits this gate with its elastic `cores: {min: 2, max: 'all'}` declaration), else the CPUs this process may run on (`os.sched_getaffinity`, so a container or taskset mask is honoured where `os.cpu_count()` would claim the whole host). CI runs each leg as its own step, so a leg sizes to its runner with no setting.
#
# `-n` AND THE GRANT ARE THE SAME NUMBER BY CONSTRUCTION, which is what the old `-n`/`weight` pairing was hand-keeping: an `-n` wider than the scheduler's budget is an undeclared claim on the machine, and reading the grant cannot drift from it.
#
# THE OLD FLOOR WAS THE GROUPS, NOT THE COUNT. `-n 16` bought nothing over `-n 8` on 2026-09-07 because a single xdist group (the guards differential) pinned about 460 s to one worker. PF11-PF18 of the plan break those serial chains up, which is what lets a wider grant shorten the wall.
#
# `PYTEST_JOBS` stays as the caller's own override (1 is serial). The `-n 2` in the selftest below is not a width: it is a header-parse fixture that needs exactly two real workers.


def jobs() -> int:
    """Worker count for the parallel run: PYTEST_JOBS when set to a positive integer (1 is serial), else the cores granted at launch."""
    override = os.environ.get("PYTEST_JOBS")
    if override and override.isdigit() and int(override) > 0:
        return int(override)
    return core_lease.granted_cores()


# Mirrors `python_files` in the root pyproject.toml. Pinned to one form there so the corpus count below and pytest's own collection cannot disagree about which files are in scope.
TEST_GLOB = "test_*.py"

# A test FUNCTION at module level. The anchor is the FALLBACK, not the primary, and the comment here used to claim it was enough: "anchored so a `def test_` inside a docstring or a nested helper does not inflate the count". It is not. `re.MULTILINE` anchors to a LINE, and a triple-quoted fixture holding a sample module writes its `def test_one(gate):` at column 0 like any other
# line, so the regex counts it. Measured 2026-09-08 across all three testpaths: 2228 by regex against 2216 real functions, 12 phantoms in the two gate tests that carry synthetic Python fixtures. Harmless that day only because parametrisation put
# collection at 3371, far above either number -- the floor is `collected >=
# corpus`, so an INFLATED corpus is a gate that reds for no reason, and it was 12 fixtures away from doing so.
TEST_DEF_RE = re.compile(r"^def (test_\w+)\s*\(", re.MULTILINE)

# pytest's own report lines. The collection count comes from the header, `N passed`
# from the summary. Both are parsed because they answer different questions: how
# many the collector FOUND, and how many actually ran to a pass.
#
# THE COLLECTION HEADER HAS TWO SPELLINGS, AND THIS IS THE UNION OF THEM. Under pytest-xdist the CONTROLLER does not collect: each worker collects, and the header changes shape entirely. Measured on this tree, 2026-09-07, pytest 9.1.1
# with xdist 3.8.0, all three byte-for-byte:
#
# serial collected 30 items -n 1 1 worker [30 items] -n 2 2 workers [30 items]
#
# THE SERIAL LINE IS NOT MERELY MOVED, IT IS GONE: an `-n` run prints no `collected` line anywhere. Matching only the first spelling therefore returns None the moment the gate is parallelised, `verdict` says "pytest printed no collection line", and the gate fails naming a problem that does not exist while a perfectly healthy suite is running. That is the exact mystery red this
# union exists to prevent, and it is why the second alternative landed BEFORE any `-n` reached the argv.
#
# The worker alternative is ANCHORED with re.MULTILINE and the serial one is not. The serial spelling was unanchored before this change and stays that way, so nothing that used to parse stops parsing; the worker spelling has to be anchored, because `\d+ workers \[` is a shape a traceback or a failure message could easily contain mid-line, and a count read out of prose is worse than
# no count at all.
COLLECTED_RE = re.compile(
    r"collected (\d+) items?"
    r"|^(\d+) workers? \[(\d+) items?\]",
    re.MULTILINE,
)
PASSED_RE = re.compile(r"(\d+) passed")
# The closing line of a session, `=== 1 failed, 8 passed in 2.10s ===` or the same bare under `-q`.
SUMMARY_RE = re.compile(
    r"^(?:=+ )?\d+ (?:failed|passed|skipped|errors?|xfailed|xpassed|deselected)\b.* in \d+\.\d+s\b.*$",
    re.MULTILINE,
)

#: A SKIP THIS GATE WILL TOLERATE, and the ONLY one. `-ra` (this repo's
#: `addopts`) prints one line per distinct skip reason, prefixed with the COUNT
#: of tests sharing it, so the counts are summed rather than the lines:
#:
#:     SKIPPED [1] .../test_proxies_ops_host_check.py:208: the twin reports
#:         cannot-run here: proxy ops-host-check: CANNOT RUN (1 of 2
#:         requirement(s) missing)
#:
#: `CANNOT RUN (N of M requirement(s) missing)` is the proxies' DECLARED
#: contract, emitted by `proxy_preflight` after `proxy_need_*` finds a tool
#: absent. It says, in the run's own output, which subject could not run and how
#: many of its stated requirements were missing.
#:
#: WHY ANY ALLOWANCE AT ALL, given this gate's whole stance is that a skip is not
#: a pass. Because the stance was aimed at ROT and this is not rot. It was
#: written after 17 tests sat permanently skipped behind `skipif(not
#: TWIN.is_file())` on a twin that had been deleted -- invisible, unowned, and
#: passing for months. A proxy that announces "I need a renet binary and there
#: isn't one" is the opposite: it names the subject, names the shortfall, and
#: reappears in every run until somebody provisions it.
#:
#: WHAT IT DELIBERATELY DOES NOT COVER, which is the part that keeps it honest:
#: a bare `pytest.skip()`, a `skipif` on a missing file, an `xfail`, or any other
#: reason text is still refused. The 16 `test_proxies_linux_packages` skips
#: ("packaging toolchain absent (createrepo_c)") do NOT match this pattern and
#: were fixed by PROVISIONING createrepo-c instead -- so if that provisioning
#: ever regresses, they refuse again rather than being quietly forgiven here.
CONTRACT_SKIP_RE = re.compile(
    r"^SKIPPED \[(\d+)\].*CANNOT RUN \(\d+ of \d+ requirement\(s\) missing\)",
    re.MULTILINE,
)

# The `pytest` row of `.ci/bootstrap.sh doctor`: name, pinned version, resolved path. ANSI is stripped before matching, because doctor colours the ABSENT marker and a colour code inside the field would be captured as part of a path.
ANSI_RE = re.compile(r"\x1b\[[0-9;]*m")

EXIT_OK = 0
EXIT_FAIL = 1
EXIT_CANNOT_RUN = 77


def _colours():
    """Empty strings under CI, so a log file does not carry escape sequences."""
    if os.environ.get("CI") == "true" or not sys.stdout.isatty():
        return "", "", ""
    return "\033[0;31m", "\033[0;32m", "\033[0m"


RED, GREEN, NC = _colours()


def corpus_test_count(tests_dir: pathlib.Path) -> int:
    """How many test functions EXIST on disk under `tests_dir`.

    Reads the files rather than asking pytest, on purpose: this number is what pytest's answer is checked AGAINST, so deriving it from pytest would make the comparison a tautology -- the exact "check that cannot fail" shape check-python-lint.sh records having introduced once in a control.

    PARSED WHEN IT PARSES, MATCHED WHEN IT DOES NOT. The old objection to an AST walk was sound -- "a floor that needs an AST walk to compute is a floor that can fail for its own reasons" -- and it is answered by falling back rather than by staying inexact: a file that will not parse is counted by the regex exactly as before, so the floor still cannot fail for its own reasons,
    while every file that DOES parse is counted exactly. Reading the file is still the
    point; only the way the text is read has changed, so nothing here asks pytest anything and the comparison stays a real one.
    """
    total = 0
    for path in sorted(tests_dir.glob(TEST_GLOB)):
        try:
            body = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        total += count_test_defs(body)
    return total


def corpus_test_count_files(files: list[pathlib.Path]) -> int:
    """`corpus_test_count`'s per-directory sum, but over an EXPLICIT file list -- what a `--shard`-selected leg needs, since its files are a manifest's ids rather than one root's whole glob. Same fallback-to-regex behaviour as `count_test_defs`, and the same reason: a leg's floor must not fail for its own reasons either."""
    total = 0
    for path in files:
        try:
            body = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        total += count_test_defs(body)
    return total


def count_test_defs(body: str) -> int:
    """Test functions really DEFINED in `body`; a string literal is not one."""
    try:
        tree = ast.parse(body)
    except SyntaxError:
        return len(TEST_DEF_RE.findall(body))

    # WHAT PYTEST ACTUALLY COLLECTS, which is neither "every `def test_`" nor "every line starting with `def test_`": a function at MODULE level, or a method of a `Test*` class. An `ast.walk` would also find a def nested inside another function -- pytest never collects that, and counting it inflates the floor exactly as the string fixtures did. The old regex got this one right by
    # accident, through the `^` anchor, so the parse must not lose it.
    def _named(nodes: list[ast.stmt]) -> int:
        return sum(
            1
            for n in nodes
            if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)) and n.name.startswith("test_")
        )

    total = _named(tree.body)
    for node in tree.body:
        if isinstance(node, ast.ClassDef) and node.name.startswith("Test"):
            total += _named(node.body)
    return total


def parse_counts(text: str) -> tuple[int | None, int | None]:
    """(collected, passed) from pytest's output; None for either it did not say.

    None rather than 0 for "not stated", because the two mean opposite things: a run that never printed a collection line did not get far enough to have one,
    while a run that collected zero got all the way there and found nothing. A
    zero substituted for the first turns a crashed pytest into a floor failure, which reports the wrong problem.
    """
    collected = COLLECTED_RE.search(text)
    passed = PASSED_RE.search(text)
    # WHICHEVER ALTERNATIVE MATCHED. Group 1 is the serial count, group 3 the worker-header one; group 2 is the worker COUNT and is deliberately not returned here, because this function answers "how many tests", not "how many processes".
    #
    # `is not None` rather than `or`, and that is not style: a genuine collection of ZERO makes group(1) the string "0", which is falsy, so `group(1) or group(3)` would fall through to None and crash int() -- turning the single most important refusal this gate makes (exit 0 having collected nothing) into a traceback.
    count = None
    if collected is not None:
        count = collected.group(1) if collected.group(1) is not None else collected.group(3)
    return (
        int(count) if count is not None else None,
        int(passed.group(1)) if passed else None,
    )


def parse_contract_skips(text: str) -> int:
    """How many tests skipped under the proxies' declared cannot-run contract.

    The COUNTS are summed, not the lines: `-ra` groups tests by reason and prefixes each with `[N]`, so two subjects that cannot run produce two lines
    while five tests behind one subject produce one line reading `[5]`.
    """
    return sum(int(m.group(1)) for m in CONTRACT_SKIP_RE.finditer(text or ""))


_KEY_UNSAFE_RE = re.compile(r"[^A-Za-z0-9._:/@#-]")


def junit_finding_keys(junit: pathlib.Path) -> list[str]:
    """One `::finding::` key per test the verdict can blame, from the run's junit: `pytest-fail:<node>` for a failure or an error, `pytest-skip:<node>` for a skip outside the CANNOT RUN contract.

    WHY THIS GATE KEYS ITS FINDINGS (2026-10-05). It used to emit none, so the only way to carry its four host-specific skips was `findings: "*"`, and that wildcard also carried seven real failures through a push. With a key per test the carry names exactly what it excuses, and a new failure is a new key the push guard refuses. The node is `<classname>::<name>`, with the xdist `@group` suffix dropped so a serial and a parallel run agree, and characters outside the key alphabet written as `#`.
    """

    try:
        root = xml_trusted.parse(junit)
    except (OSError, ET.ParseError):
        return []
    keys: set[str] = set()
    for case in root.iter("testcase"):
        node = pytest_slow_ratchet.node_of(case)
        kind = None
        if case.find("failure") is not None or case.find("error") is not None:
            kind = "pytest-fail"
        else:
            skipped = case.find("skipped")
            if skipped is not None and "CANNOT RUN (" not in (skipped.get("message") or ""):
                kind = "pytest-skip"
        if kind is None:
            continue
        key = "%s:%s" % (kind, _KEY_UNSAFE_RE.sub("#", node))
        if len(key) > 200:
            key = key[:180] + "#" + log.finding_key("n", node).split(":", 1)[1]
        keys.add(key)
    return sorted(keys)


def emit_junit_findings(junit: pathlib.Path) -> None:
    for key in junit_finding_keys(junit):
        log.emit_finding(key)


# The plugin that writes each test's phase durations beside the junit, so the slow ratchet judges a test on its own time rather than on the module fixture it was first to request (`pytest_phase_timing`'s docstring).
PHASE_PLUGIN = "rediacc_ci.quality.pytest_phase_timing"


def phase_args(junit: pathlib.Path) -> list[str]:
    """The pytest arguments that load the phase plugin and point it at `junit`'s phase file."""
    return ["-p", PHASE_PLUGIN, "--phase-timing", str(pytest_slow_ratchet.phases_path(junit))]


# Serial re-runs of the tests the parallel run judged slow; the ratchet judges a candidate on its fastest re-time, so it fails only when every re-time is over the threshold (`pytest_slow_ratchet.read_timing` states why the parallel run gets no vote). Three, not two (#c48ffcf5): a test whose own cost sits near the threshold read 9.4-11.3 s of CPU in four idle runs, and each further round re-times only the tests still over.
SLOW_CONFIRM_RUNS = 3

# When this process began, and the least time a re-time is worth starting with.
STARTED = time.monotonic()
LEAST_RETIME_S = 60


def leg_seconds_left() -> float | None:
    """What a leg on a hosted runner still has of RUN_TIMEOUT_S, which its job is sized for; None anywhere else. The re-times ran under the whole-corpus timer there too, so on a slow runner they went on until the job was cancelled, without a word and with the verdict of the suite lost (run 52767197253, Pytest 4/8)."""
    if ci_reason() is None:
        return None
    return RUN_TIMEOUT_S - (time.monotonic() - STARTED)


def not_retimed(pending: list[str]) -> int:
    """The leg's time is over: the tests that no re-time decided are named and fail nothing here. The full check judges the same tests before every push, on a machine that waits until it is quiet."""
    print(
        "pytest-slow: %d test(s) NOT JUDGED, the time of this leg is over: %s"
        % (len(pending), ", ".join(pending)),
        flush=True,
    )
    return EXIT_OK


def still_open(confirm: pathlib.Path, asked: list[str], root: pathlib.Path) -> list[str]:
    """The node ids of `asked` a further re-time could still decide: those `confirm` read over the threshold, and those it holds no sample for. A test it read at or under the threshold is decided, because the ratchet judges a re-timed test on its FASTEST re-time and no later reading can be faster than the minimum; re-running it would cost a serial run of the test and change nothing (PLAN-ciquick-cpu W7: 38 of 40 candidates on 2026-11-17 were under 10 s alone). Read through the ratchet's own `read_durations`, so the phase file beside `confirm` is honoured exactly as the verdict honours it."""
    # Read as the verdict reads a re-time, so a round never repeats a test the clock share already clears.
    timed = {
        nodeid: seconds
        for node, seconds in pytest_slow_ratchet.read_timing([], [confirm]).durations.items()
        if (nodeid := pytest_slow_ratchet.nodeid_of(node, root)) is not None
    }
    return [n for n in asked if timed.get(n, math.inf) > pytest_slow_ratchet.THRESHOLD_S]


def slow_ratchet(junit: pathlib.Path, pytest_bin: str, root: pathlib.Path) -> int:
    """Run the slow-test ratchet over the junit this run just wrote: 0 clean, 1 a test over 10 s that `pytest-slow-allow.json` does not list, 2 no verdict (no test case in the junit). Anything but 0 fails the gate, so a passing run that wrote no readable junit cannot go green past it.

    An unlisted test over the threshold in the parallel run is re-timed in up to `SLOW_CONFIRM_RUNS` serial runs first, and judged on its fastest re-time. Each re-run after the first takes only the tests `still_open` names, since a re-time at or under the threshold already decides a test whatever a later one reads. The re-runs write their junits to a temp directory, never the tree; a re-run that writes none adds no sample, so the parallel time stands.

    Each re-time waits for the machine to go quiet first (`pytest_slow_quiet.wait_for_quiet`, at most `pytest_slow_quiet.WAIT_BUDGET_S` across the rounds) and records the load it ran under beside its junit. A reading over the threshold fails the gate whether or not a re-time was quiet; the finding names the load, so the operator can tell a confirmed reading from one that may be contention (#c48ffcf5)."""
    nodeids = pytest_slow_ratchet.confirm_candidates(junit, root)
    with tempfile.TemporaryDirectory(prefix="pytest-slow-confirm-") as scratch:
        confirms: list[pathlib.Path] = []
        if nodeids:
            print(
                "info: pytest-slow: re-timing %d test(s) over %g s in up to %d serial run(s)"
                % (len(nodeids), pytest_slow_ratchet.THRESHOLD_S, SLOW_CONFIRM_RUNS)
            )
        pending = nodeids
        budget_end = time.monotonic() + pytest_slow_quiet.WAIT_BUDGET_S
        for run in range(1, SLOW_CONFIRM_RUNS + 1 if nodeids else 1):
            if not pending:
                break
            left = leg_seconds_left()
            if left is not None and left < LEAST_RETIME_S:
                return not_retimed(pending)
            confirm = pathlib.Path(scratch) / ("slow-confirm-%d.xml" % run)
            wait = pytest_slow_quiet.wait_for_quiet(max(0.0, budget_end - time.monotonic()))
            print(
                "info: pytest-slow: re-time %d (%d test(s)): %s"
                % (run, len(pending), wait.describe()),
                flush=True,
            )
            meter = pytest_slow_quiet.Meter()
            meter.start()
            run_pytest(
                pytest_bin,
                root,
                ["-n", "0", "--junitxml", str(confirm), *phase_args(confirm), *pending],
                # The whole-corpus timer: on 2026-12-23 the leg's 840 s killed a re-time of 72 tests on a busy machine, and a killed run writes no junit, so all of its readings were lost.
                timeout_s=RUN_TIMEOUT_S * WHOLE_CORPUS_LEGS
                if left is None
                else max(1, int(leg_seconds_left() or 0)),
            )
            others, limit = meter.stop()
            if left is not None and not confirm.is_file():
                return not_retimed(pending)
            pytest_slow_quiet.write_load(confirm, others, limit, wait, meter.clock_share())
            confirms.append(confirm)
            pending = still_open(confirm, pending, root)
        return pytest_slow_ratchet.main(
            ["--junit", str(junit), *(arg for j in confirms for arg in ("--confirm", str(j)))]
        )


def verdict(
    *,
    corpus: int,
    collected: int | None,
    passed: int | None,
    returncode: int,
    contract_skips: int = 0,
    min_tests: int = MIN_TESTS,
    timeout_s: int = RUN_TIMEOUT_S,
) -> str:
    """The whole decision, as a pure function of four numbers. "" means green.

    PURE ON PURPOSE. Every refusal this gate can make is decided here, so the selftest can exercise the entire matrix -- including combinations that are hard to produce for real, like `pytest exited 0 having collected nothing` -- without running pytest at all.

    `min_tests` DEFAULTS TO THE WHOLE-CORPUS FLOOR, so every existing caller (the unsharded run, and every selftest control that does not pass it) is unaffected byte-for-byte. A `--shard`-selected leg passes `shard_min_tests(of)` instead, the same floor scaled to roughly 1/`of` of the corpus.
    """
    if collected is None:
        return (
            "pytest printed no collection line, so it did not get far enough to have "
            "a verdict. Treating that as a pass would be reporting on a run that did "
            "not happen."
        )
    if corpus < min_tests:
        return (
            "only %d test function(s) exist on disk, floor %d. The suite has been "
            "deleted or the directory has moved; every count derived from it is "
            "meaningless, including the collection floor, which would be 0 and "
            "therefore satisfied by collecting nothing." % (corpus, min_tests)
        )
    if collected < corpus:
        return (
            "pytest collected %d test(s) but %d exist on disk. Something is failing to "
            "import or is not being collected, and a partial collection that passes "
            "reads exactly like a clean run." % (collected, corpus)
        )
    if returncode != EXIT_OK:
        # THIS GATE IS THE LIKELIEST IN THE ESTATE TO BE KILLED rather than to fail: it runs ~1900s against a 3600s kill timer, so a signal here means a deadline fired, not that a test failed. Reporting it as a plain exit sends the reader hunting a red test that does not exist.
        sig = -returncode if returncode < 0 else (returncode - 128 if 128 < returncode < 160 else 0)
        if sig:
            return (
                "pytest was KILLED by signal %d (exit %d), so no test verdict was "
                "reached. Something terminated the run -- usually this gate's kill "
                "timer (%ds) or an outer deadline shorter than it. Do not read this as a "
                "failing test." % (sig, returncode, timeout_s)
            )
        return "pytest exited %d." % returncode
    if (passed or 0) + contract_skips != collected:
        return (
            "pytest exited 0 but reports %s passed (+%d declared cannot-run) out of %d "
            "collected. A skipped or deselected test is not a passing one, and the "
            "difference is invisible in the exit code. Only a skip whose reason carries "
            "a proxy's `CANNOT RUN (N of M requirement(s) missing)` contract is counted; "
            "any other skip has to be fixed or provisioned."
            % ("no" if passed is None else str(passed), contract_skips, collected)
        )
    return ""


# How long `.ci/bootstrap.sh doctor` may take before this gate refuses. Named rather than inline so `check:ci-inner-timeout-reachable` can see it, and sized far below the 20-minute job ceiling this gate sits under.
DOCTOR_TIMEOUT_S = 120


# Filled by resolve_pytest when the doctor reports a pytest at another version than the pin, so the exit-77 message can say "found at X, pin is Y" instead of "not available".
WRONG_VERSION_NOTE: list[str] = []


def unavailable_reason(default: str) -> str:
    """`default`, or, when the bootstrap saw a pytest at the wrong version, that finding instead."""
    if WRONG_VERSION_NOTE:
        return "%s; the bootstrap resolved none at the pin." % WRONG_VERSION_NOTE[-1].strip("()")
    return default


def resolve_pytest(root: pathlib.Path) -> str | None:
    """The pytest binary the bootstrap resolves, or None.

    ONE LADDER, NOT A FOURTH COPY. `.ci/bootstrap.sh doctor` already implements $PYTEST_BIN -> a PATH binary at the pin -> the repo-local install, and reports what it resolved. Re-implementing those rungs in Python would be a second thing to drift, and the drift would be silent: both copies would find SOME pytest, just not the same one.
    """
    bootstrap = root / ".ci" / "bootstrap.sh"
    if not bootstrap.is_file():
        return None
    # THE TIMEOUT HAS TO KILL A PROCESS GROUP, NOT A CHILD. This was
    # `subprocess.run(..., capture_output=True, timeout=120)`, which looks bounded
    # and is not: on timeout `run` kills the direct child and then blocks in `communicate()` waiting for the read ends to close, and a GRANDCHILD the bootstrap spawned still holds them. Measured 2026-09-08: `timeout 20 .ci/rediacc_ci/check_pytest.py --help </dev/null` exited 124 having written ZERO bytes to stdout AND stderr.
    #
    # WHY THAT MATTERS MORE THAN A SLOW GATE. This is `check:ci-pytest`, whose job ceiling is 20 minutes. A CI run that cannot resolve pytest therefore does not report "cannot run" -- it produces nothing at all until GitHub cancels the job, and the only artefact is `The operation was canceled.` That is the same chain `check_job_timeout_headroom.py` and
    # `check:ci-inner-timeout-reachable` exist to close, arriving through a third door.
    #
    # `start_new_session=True` puts the bootstrap in its own process group so the
    # kill reaches every descendant; `stdin=DEVNULL` closes the other way this can
    # hang, a child that decides to read from the terminal. THROUGH `proc.run`, WHICH ALREADY SOLVES THIS. The first fix here hand-rolled a process-group kill beside `subprocess.run`; `.ci/rediacc_ci/proc.py` had carried one since it was written (`_kill(proc, group)` at :199,
    # `start_new_session=kill_group` at :256), and a second copy is how the two
    # drift. `proc.run` gives stdin=DEVNULL, a bounded wait, and a group kill that
    # reaches the grandchild still holding the read end.
    #
    # THE BUG IT REPLACES, measured 2026-09-08: `subprocess.run(...,
    # capture_output=True, timeout=120)` looks bounded and is not. On timeout it
    # kills the direct child and then blocks in `communicate()` on pipes a GRANDCHILD holds, so `timeout 20 check_pytest.py --help </dev/null` exited 124 having written ZERO bytes to stdout AND stderr. Under a 20-minute job ceiling that surfaces only as `The operation was canceled.`
    result = proc.run(
        ["bash", str(bootstrap), "doctor"],
        cwd=str(root),
        timeout=DOCTOR_TIMEOUT_S,
    )
    if result.timed_out:
        print(
            "%s✗%s `.ci/bootstrap.sh doctor` did not answer within %ds, so pytest could\n"
            "  not be resolved. Its process group was killed. This gate refuses rather\n"
            "  than hanging to the job ceiling, where the only symptom would be\n"
            "  `The operation was canceled.` with no output at all." % (RED, NC, DOCTOR_TIMEOUT_S),
            file=sys.stderr,
        )
        return None
    stdout = result.stdout
    for line in ANSI_RE.sub("", stdout).splitlines():
        fields = line.split()
        if (
            len(fields) > 3
            and fields[0] == "pytest"
            and fields[2] == "ABSENT"
            and "found at" in line
        ):
            WRONG_VERSION_NOTE.append(line.split("ABSENT", 1)[1].strip())
        if len(fields) == 3 and fields[0] == "pytest":
            candidate = fields[2]
            # ABSENT is a word, not a path. Checking executability rather than matching the word means a doctor that changes its wording cannot quietly turn a missing tool into an attempted exec.
            if os.path.isabs(candidate) and os.access(candidate, os.X_OK):
                return candidate
    return None


def cannot_run(reason: str) -> int:
    """Print the 77 advice and return 77. Never 0, and never 1."""
    print("%serror%s: %s" % (RED, NC, reason), file=sys.stderr)
    print("  install the Python toolchain first:", file=sys.stderr)
    print("    bash .ci/bootstrap.sh            # installs uv, then pytest", file=sys.stderr)
    print("    bash .ci/bootstrap.sh doctor     # shows what resolved", file=sys.stderr)
    print("  or point PYTEST_BIN at an existing binary:", file=sys.stderr)
    print("    PYTEST_BIN=/path/to/pytest .ci/rediacc_ci/check_pytest.py", file=sys.stderr)
    print(
        "  NOT skipping: exit 77 means NO VERDICT was reached, which the ci-runner\n"
        "  classifies as BLOCKED. A test runner that cannot run is a gate that\n"
        "  cannot fail, and reporting 0 here would say the suite passed.",
        file=sys.stderr,
    )
    return EXIT_CANNOT_RUN


def run_pytest(
    pytest_bin: str,
    cwd: pathlib.Path,
    args: list[str] | None = None,
    timeout_s: int = RUN_TIMEOUT_S,
    env: dict[str, str] | None = None,
):
    """(returncode, combined output). Args default to none, so `testpaths` applies. `env` replaces the environment when given.

    STDERR IS FOLDED INTO STDOUT deliberately. pytest writes its summary to stdout and its internal errors to stderr, and this function's caller needs to parse one text for both; splitting them here would mean a collection error that never reached the summary was parsed out of the wrong stream and read as "no collection line", which is a true statement about the wrong reason.
    """
    # THROUGH THE SHARED RUNNER, and for this call site that is the whole point: the main invocation passes `-n <jobs>`, so pytest forks xdist workers that
    # inherit the capture pipes. `subprocess.run(capture_output=True, timeout=...)`
    # kills the pytest process on timeout and then blocks in communicate() waiting
    # for a write end the workers still hold -- a gate that hangs instead of
    # refusing. `proc.run` puts the child in its own session and signals the group.
    result = proc.run(
        [pytest_bin, *(args or [])],
        cwd=cwd,
        env=env,
        timeout=timeout_s,
    )
    if result.timed_out:
        # A TIMEOUT IS A VERDICT, NOT A TRACEBACK. Until 2026-09-07 this call had a
        # bare `timeout=900` and `main()` no handler, so `TimeoutExpired` propagated
        # out of the gate as an uncaught exception: no verdict, no exit 77, just a stack trace naming subprocess. That was 90 seconds away from happening on its own -- the suite measured 810.16s the same day and grows about 200 tests per gate-test port batch.
        #
        # The partial output is RETURNED rather than discarded, because a suite that ran for RUN_TIMEOUT_S and then hung has usually printed the failing test already, and throwing that away leaves the reader with nothing to act on. `proc.run` drains the pipes a SECOND time after the group kill, so the partial text here is whatever the child managed to write before it died.
        partial = result.stdout + result.stderr
        return 1, (
            "%s\ncheck_pytest: the suite did not finish within %ds. That is this "
            "gate refusing, not pytest failing: no verdict was reached, so nothing "
            "here says the tests pass. Re-run on a quiesced tree; if it is genuinely "
            "this slow now, raise RUN_TIMEOUT_S against a measured floor rather than "
            "guessing.\n" % (partial, timeout_s)
        )
    return result.returncode, result.stdout + result.stderr


# --------------------------------------------------------------------------- THE SELFTEST. A gate that cannot fail is worse than no gate. ---------------------------------------------------------------------------


def selftest(pytest_bin: str | None, *, verbose: bool = False) -> bool:
    """Controls in both directions, including one real planted defect.

    Uses the package's own Controls runner rather than a private tally, which is the point of having one: the gate that proves the suite runs is itself a consumer of the thing the suite tests.
    """
    # FLOOR RAISED WITH THE SUITE, 16 -> 25 -> 29 -> 35 (six corpus-counter controls, then two more for class methods). It was 16 against 19 controls; the parallel-header work adds nine (six string fixtures and three against a real two-worker run), so 19 -> 28. A floor left at 16 would keep passing with the entire parallel block deleted, which is precisely the "the file is not
    # being executed as written" failure the floor exists for. Slack is kept at three, the same margin the previous pair carried.
    # 46 -> 80 on 2026-09-27 (spec W, quality-pytest sharding): new controls for the shard-support functions (`junit_xml_path`'s shard_index, `shard_min_tests`, `parse_shard_args`, `parse_shard_spec`, `shard_leg_ids`, `shard_file_relpaths`, `corpus_test_count_files`, and `verdict`'s `min_tests` parameter), against 81 controls actually run. Same one-control slack as the previous pair carried in ratio.
    # 80 -> 85 on 2026-09-30: five BUDGET controls for the whole-corpus kill timer, against 86 run, keeping the same one-control slack.
    c = Controls("check_pytest", floor=85, verbose=verbose)

    # -- T1.6: junit_xml_path, pure and root-relative
    c.check(
        "junit_xml_path resolves under .ci/cache/quality-pytest, the path ci-quality.yml's quality-pytest job uploads as unit-durations-quality-pytest-<sha>",
        junit_xml_path(pathlib.Path("/x")),
        pathlib.Path("/x/.ci/cache/quality-pytest/junit.xml"),
    )
    c.check(
        "CONTROL: junit_xml_path moves with root rather than being hard-coded absolute -- two different roots must not collide on one file",
        junit_xml_path(pathlib.Path("/x")) == junit_xml_path(pathlib.Path("/y")),
        False,
    )
    c.check(
        "T2.10: a shard leg gets its own junit-shard-<N>.xml sibling, not the bare unsharded name",
        junit_xml_path(pathlib.Path("/x"), shard_index=2),
        pathlib.Path("/x/.ci/cache/quality-pytest/junit-shard-2.xml"),
    )
    c.check(
        "CONTROL: two different legs of the same root do not collide with each other either",
        junit_xml_path(pathlib.Path("/x"), shard_index=1)
        == junit_xml_path(pathlib.Path("/x"), shard_index=2),
        False,
    )

    # -- T2.8/T2.10: shard_min_tests, the per-leg floor
    c.check("a 3-leg split divides MIN_TESTS by 3", shard_min_tests(3), MIN_TESTS // 3)
    c.check(
        "CONTROL: the floor is never 0 even for an `of` far above MIN_TESTS -- 0 >= 0 is the exact collapse this floor exists to refuse",
        shard_min_tests(MIN_TESTS * 10),
        1,
    )
    c.check(
        "CONTROL: of=1 (unsharded framing) is the whole floor unchanged",
        shard_min_tests(1),
        MIN_TESTS,
    )

    # -- T2.10: parse_shard_args / parse_shard_spec / shard_leg_ids / shard_file_relpaths
    c.check(
        "both flags present are both read",
        parse_shard_args(["--shard-manifest", "a.json", "--shard", "2/3"]),
        ("a.json", "2/3"),
    )
    c.check("neither flag is (None, None)", parse_shard_args(["--selftest"]), (None, None))
    c.check(
        "CONTROL: a flag with nothing after it is not read as if it had a value",
        parse_shard_args(["--shard-manifest"]),
        (None, None),
    )
    c.check("a well-formed spec parses", parse_shard_spec("2/3"), (2, 3))
    c.raises("CONTROL: a non-numeric spec is refused", ValueError, parse_shard_spec, "a/b")
    c.raises("CONTROL: an index of 0 is refused (1-based)", ValueError, parse_shard_spec, "0/3")
    c.raises("CONTROL: an index above `of` is refused", ValueError, parse_shard_spec, "4/3")

    manifest_json = (
        '{"lane": "quality-pytest", "of": 2, "legs": '
        '[{"index": 1, "ids": ["pytest:a.py"]}, {"index": 2, "ids": ["pytest:b.py", "pytest:c.py"]}]}'
    )
    c.check(
        "shard_leg_ids reads the asked-for leg's ids, not the other one",
        shard_leg_ids(manifest_json, "m.json", 2, 2),
        ["pytest:b.py", "pytest:c.py"],
    )
    c.raises(
        "CONTROL: an `of` disagreeing with the manifest's own is refused rather than silently sliced",
        ValueError,
        shard_leg_ids,
        manifest_json,
        "m.json",
        1,
        3,
    )
    c.raises(
        "CONTROL: a manifest for a different lane is refused -- this file must never run another lane's leg",
        ValueError,
        shard_leg_ids,
        '{"lane": "test-renet-go", "of": 2, "legs": []}',
        "m.json",
        1,
        2,
    )
    c.raises(
        "CONTROL: unparseable JSON is refused by name",
        ValueError,
        shard_leg_ids,
        "{not json",
        "m.json",
        1,
        1,
    )
    c.check(
        "shard_file_relpaths strips the pytest: prefix",
        shard_file_relpaths(["pytest:a/b.py", "pytest:c.py"]),
        ["a/b.py", "c.py"],
    )
    c.check(
        "shard_file_relpaths keeps manifest order: an interleaved gates/ file keeps its conftest fixtures, since pytest 9.2.0 binds them for every collector of a directory (#6b5becd7), not through reordering",
        shard_file_relpaths(["pytest:t/gates/x.py", "pytest:t/y.py", "pytest:t/gates/z.py"]),
        ["t/gates/x.py", "t/y.py", "t/gates/z.py"],
    )
    c.raises(
        "CONTROL: an id this lane never minted (no pytest: prefix) is refused rather than handed to pytest as a literal path",
        ValueError,
        shard_file_relpaths,
        ["renet-integration:x.py"],
    )

    # -- T2.10: corpus_test_count_files matches corpus_test_count over the same files
    with tempfile.TemporaryDirectory() as td:
        d = pathlib.Path(td)
        (d / "test_shard_a.py").write_text("def test_one():\n    pass\n", encoding="utf-8")
        (d / "test_shard_b.py").write_text(
            "def test_two():\n    pass\ndef test_three():\n    pass\n", encoding="utf-8"
        )
        c.check(
            "corpus_test_count_files sums an explicit file list the same way corpus_test_count sums a whole directory",
            corpus_test_count_files([d / "test_shard_a.py", d / "test_shard_b.py"]),
            corpus_test_count(d),
        )
        c.check(
            "CONTROL: a SUBSET of the files counts only that subset, not the directory's whole total",
            corpus_test_count_files([d / "test_shard_a.py"]),
            1,
        )

    # -- T2.10: verdict's min_tests parameter
    c.check(
        "verdict defaults min_tests to MIN_TESTS, unchanged for every caller that does not pass it",
        verdict(corpus=MIN_TESTS - 1, collected=0, passed=0, returncode=0) != "",
        True,
    )
    c.check(
        "a custom min_tests can pass a corpus the default floor would refuse",
        verdict(
            corpus=MIN_TESTS - 1,
            collected=MIN_TESTS - 1,
            passed=MIN_TESTS - 1,
            returncode=0,
            min_tests=1,
        ),
        "",
    )

    # A CORPUS SIZE THAT IS COMFORTABLY ABOVE THE FLOOR, DERIVED FROM IT. These controls used to write 65 as a literal, and raising MIN_TESTS from 40 to 120 in phase 3 turned the first one -- the SANITY control, the one that asserts a healthy run is green -- red for a reason that had nothing to do with the thing under test. A literal that must be edited in step with another literal
    # is a second place to forget, so it is computed.
    healthy = MIN_TESTS + 25

    # -- parse_counts, both directions
    real = "collected %d items\n\n============ %d passed in 0.16s ============" % (
        healthy,
        healthy,
    )
    c.check("a real pytest summary parses", parse_counts(real), (healthy, healthy))
    c.check("a crashed run reports no collection", parse_counts("Traceback"), (None, None))
    c.check(
        "a red run parses its collection and its passes separately",
        parse_counts("collected %d items\n1 failed, %d passed in 0.2s" % (healthy, healthy - 1)),
        (healthy, healthy - 1),
    )
    c.check("'collected 1 item' is singular in pytest", parse_counts("collected 1 item")[0], 1)

    # -- the PARALLEL header, both directions. See COLLECTED_RE.
    c.check(
        "THE PARALLEL HEADER: `N workers [M items]` is a collection line too",
        parse_counts("2 workers [%d items]\n%d passed in 41.02s" % (healthy, healthy)),
        (healthy, healthy),
    )
    c.check(
        "'1 worker [1 item]' is singular on both nouns under -n 1",
        parse_counts("1 worker [1 item]")[0],
        1,
    )
    c.check(
        "CONTROL: the SERIAL header still parses, so the union added a form "
        "rather than replacing one",
        parse_counts("collected %d items" % healthy)[0],
        healthy,
    )
    c.check(
        "CONTROL: a run that printed NEITHER header is still refused (this is "
        "the -q shape: xdist prints `bringing up nodes...` and no count at all)",
        parse_counts("bringing up nodes...\nbringing up nodes...\n\n.....")[0],
        None,
    )
    c.check(
        "CONTROL: `created: 2/2 workers` is not a collection line -- it names "
        "processes, not tests, and carries no item count",
        parse_counts("created: 2/2 workers")[0],
        None,
    )
    c.check(
        "CONTROL: the worker form is ANCHORED, so `... 3 workers [7 items]` "
        "inside a failure message yields no count",
        parse_counts("E   AssertionError: expected 3 workers [7 items]")[0],
        None,
    )

    # -- the declared cannot-run allowance, and what it must NOT forgive
    contract_line = (
        "SKIPPED [1] .ci/rediacc_ci/tests/test_proxies_ops_host_check.py:208: the twin "
        "reports cannot-run here: proxy ops-host-check: CANNOT RUN (1 of 2 requirement(s) "
        "missing)"
    )
    rot_line = "SKIPPED [17] .ci/rediacc_ci/tests/test_setup_port.py:41: the bash twin is absent"
    c.check(
        "the proxies' declared contract is counted, and the COUNT is read, not the line",
        parse_contract_skips(
            contract_line
            + "\nSKIPPED [5] x.py:1: proxy q: CANNOT RUN (2 of 3 requirement(s) missing)"
        ),
        6,
    )
    c.check(
        "CONTROL: a skip with NO declared contract counts for nothing -- this is the "
        "17-dead-tests shape the refusal was written for",
        parse_contract_skips(rot_line),
        0,
    )
    c.check(
        "CONTROL: 'CANNOT RUN' without the requirement tally is not the contract",
        parse_contract_skips("SKIPPED [3] x.py:1: CANNOT RUN because I said so"),
        0,
    )
    c.check(
        "CONTROL: the pattern is ANCHORED at SKIPPED, so the phrase quoted inside a "
        "failure message forgives nothing",
        parse_contract_skips("E  AssertionError: CANNOT RUN (1 of 2 requirement(s) missing)"),
        0,
    )
    c.check(
        "a declared cannot-run skip lets an otherwise-complete run pass",
        verdict(
            corpus=healthy, collected=healthy, passed=healthy - 1, returncode=0, contract_skips=1
        ),
        "",
    )
    c.check(
        "CONTROL: THE SAME SHORTFALL WITHOUT THE CONTRACT IS STILL REFUSED -- this is the "
        "one that proves the allowance did not become a blanket skip amnesty",
        "passed (+0 declared cannot-run) out of"
        in verdict(
            corpus=healthy, collected=healthy, passed=healthy - 1, returncode=0, contract_skips=0
        ),
        True,
    )
    c.check(
        "CONTROL: a contract skip cannot paper over a SECOND, undeclared one",
        "out of"
        in verdict(
            corpus=healthy, collected=healthy, passed=healthy - 2, returncode=0, contract_skips=1
        ),
        True,
    )
    c.check(
        "CONTROL: the allowance does not rescue a non-zero exit",
        "pytest exited 1."
        in verdict(
            corpus=healthy, collected=healthy, passed=healthy - 1, returncode=1, contract_skips=1
        ),
        True,
    )

    # -- verdict, the whole matrix
    c.check(
        "SANITY: enough collected, all passed, exit 0 is green",
        verdict(corpus=healthy, collected=healthy, passed=healthy, returncode=0),
        "",
    )
    c.truthy(
        "THE FAILURE THIS GATE EXISTS FOR: exit 0 having collected nothing is refused",
        verdict(corpus=healthy, collected=0, passed=None, returncode=0),
    )
    c.truthy(
        "a PARTIAL collection is refused even though pytest exited 0",
        verdict(corpus=healthy, collected=healthy - 20, passed=healthy - 20, returncode=0),
    )
    c.truthy(
        "an empty corpus is refused before its derived floor can be satisfied by 0",
        verdict(corpus=0, collected=0, passed=None, returncode=0),
    )
    c.truthy(
        "a non-zero pytest exit is reported",
        verdict(corpus=healthy, collected=healthy, passed=healthy - 1, returncode=1),
    )
    # A KILLED RUN IS NOT A FAILING TEST, and this gate is the likeliest in the estate to be killed: ~1900s against a 3600s RUN_TIMEOUT_S. Reporting a signal as a plain exit sends the reader hunting a red test that does not exist. Verified ad-hoc when the fix landed; PERSISTED here because an ad-hoc check survives nothing and CI never sees it.
    c.check(
        "a SIGTERMed run says KILLED, not exited",
        "KILLED by signal 15"
        in verdict(corpus=healthy, collected=healthy, passed=healthy, returncode=143),
        True,
    )
    c.check(
        "...and a negative returncode, which is how subprocess spells it",
        "KILLED by signal 9"
        in verdict(corpus=healthy, collected=healthy, passed=healthy, returncode=-9),
        True,
    )
    # THE MIRROR, without which the two above pass for a verdict() that says KILLED unconditionally. 160 is outside the signal band on purpose: treating all of 128+ as signals would swallow real exit codes.
    c.check(
        "CONTROL: an ordinary exit 1 is NOT reported as killed",
        "KILLED" in verdict(corpus=healthy, collected=healthy, passed=healthy, returncode=1),
        False,
    )
    c.check(
        "CONTROL: 160 is outside the signal band",
        "KILLED" in verdict(corpus=healthy, collected=healthy, passed=healthy, returncode=160),
        False,
    )
    c.truthy(
        "exit 0 with fewer passes than collected is refused (a skip is not a pass)",
        verdict(corpus=healthy, collected=healthy, passed=healthy - 1, returncode=0),
    )
    c.truthy(
        "a run with no collection line at all is refused",
        verdict(corpus=healthy, collected=None, passed=None, returncode=2),
    )

    # -- corpus_test_count, both directions
    with tempfile.TemporaryDirectory() as td:
        d = pathlib.Path(td)
        (d / "test_fixture.py").write_text(
            'def test_a():\n    pass\n\n\ndef test_b():\n    """def test_not_this()."""\n    pass\n',
            encoding="utf-8",
        )
        c.check("the corpus counts module-level test functions", corpus_test_count(d), 2)
        c.check(
            "CONTROL: a directory with no test files counts zero",
            corpus_test_count(d / "nope"),
            0,
        )
        (d / "helper.py").write_text("def test_ignored():\n    pass\n", encoding="utf-8")
        c.check(
            "CONTROL: a file outside python_files is not counted",
            corpus_test_count(d),
            2,
        )

    # -- THE PLANTED DEFECT, end to end, against the real runner
    if pytest_bin is None:
        c.fail("the planted-defect control needs a pytest binary", "none resolved")
        return c.report()

    with tempfile.TemporaryDirectory() as td:
        d = pathlib.Path(td)
        # Its own pytest.ini pins the rootdir, so this fixture cannot pick up the repo's [tool.pytest.ini_options] by walking upward and cannot be affected by it.
        (d / "pytest.ini").write_text("[pytest]\n", encoding="utf-8")
        (d / "test_planted.py").write_text(
            "def test_planted_defect():\n"
            "    # Deliberately false. If this passes, the runner is not running.\n"
            "    assert 1 == 2\n",
            encoding="utf-8",
        )
        rc, out = run_pytest(pytest_bin, d, ["-p", "no:cacheprovider", str(d)])
        c.truthy("PLANTED: a false assertion makes the real pytest exit non-zero", rc != 0)
        c.truthy("PLANTED: and the output names the failing test", "test_planted_defect" in out)
        c.truthy(
            "PLANTED: and this gate's verdict refuses it",
            verdict(
                corpus=1, collected=parse_counts(out)[0], passed=parse_counts(out)[1], returncode=rc
            ),
        )

        # CONTROL FOR THE PLANT. Without this, a fixture that was broken for some unrelated reason -- an unwritable tempdir, a pytest that refuses every invocation -- would satisfy every assertion above while proving nothing about the assertion being false.
        (d / "test_planted.py").write_text(
            "def test_planted_defect():\n    assert 1 == 1\n", encoding="utf-8"
        )
        rc, out = run_pytest(pytest_bin, d, ["-p", "no:cacheprovider", str(d)])
        c.check("CONTROL: the same fixture with a TRUE assertion exits 0", rc, 0)
        c.check("CONTROL: ...and collects exactly the one test", parse_counts(out), (1, 1))

        # -- AND THE SAME FIXTURE UNDER -n, AGAINST THE REAL PLUGIN.
        #
        # The six string controls above prove the union matches bytes THIS FILE types. They cannot prove it matches bytes pytest EMITS, and those are the ones the gate reads. An xdist release rewording its header would leave every fixture green and the real gate blind, which is the whole shape this repo keeps paying for. So the header is parsed here out of a genuine two-worker run.
        # `-n 2` IS A FIXTURE, NOT A WIDTH, and is the one literal worker count the 2026-10-05 no-static-widths ruling leaves standing: the header being parsed is the multi-worker form ("2 workers [N items]"), so the fixture needs exactly two real workers on any host, and sizing it from the grant would change the bytes under test.
        rc, out = run_pytest(
            pytest_bin,
            d,
            ["-p", "no:cacheprovider", "-n", "2", "--dist", "loadgroup", str(d)],
        )
        if "unrecognized arguments" in out or "no such option" in out:
            # A NAMED REFUSAL, not a mystifying (None, None). Without this the reader sees a parse control fail and goes looking at the regex, which is correct-looking and innocent.
            c.fail(
                "pytest does not understand -n: pytest-xdist is not in this "
                "pytest's environment. Run `bash .ci/bootstrap.sh` (its xdist row "
                "reports ABSENT) rather than editing this control",
                out.strip().splitlines()[-1] if out.strip() else "no output",
            )
        else:
            c.check("PARALLEL: a real -n 2 run of the fixture exits 0", rc, 0)
            c.check(
                "PARALLEL: and THIS MACHINE's xdist header parses to the same "
                "(collected, passed) the serial run gave",
                parse_counts(out),
                (1, 1),
            )
            c.falsy(
                "CONTROL FOR THAT: the -n run printed no serial `collected` line "
                "at all, so it was the worker alternative that matched",
                "collected 1 item" in out,
            )

    # THE CORPUS COUNTER, whose old regex counted a `def test_` written at column
    # 0 INSIDE a string fixture. That inflates the floor `collected >= corpus`, so
    # the failure it produces is a gate red with no defect behind it -- the worst kind, because the next session goes looking for a broken test. Found by writing such a fixture: 2228 counted against 2216 real, 12 phantoms.
    c.check(
        "CORPUS: a real module-level test function is counted",
        count_test_defs("def test_real(gate):\n    pass\n"),
        1,
    )
    c.check(
        "CORPUS: a `def test_` at column 0 INSIDE a string fixture is NOT",
        count_test_defs('SAMPLE = """\ndef test_phantom(gate):\n    pass\n"""\n'),
        0,
    )
    c.check(
        "CORPUS: and a fixture beside a real one leaves exactly the real one",
        count_test_defs(
            'SAMPLE = """\ndef test_phantom(gate):\n    pass\n"""\n\n'
            "def test_real(gate):\n    pass\n"
        ),
        1,
    )
    c.check(
        "CORPUS: a def NESTED inside another function is not counted, because "
        "pytest does not collect one and the floor must not claim it does",
        count_test_defs("def outer():\n    def test_nested():\n        pass\n"),
        0,
    )
    c.check(
        "CORPUS: a method of a Test* class IS counted, because pytest collects it",
        count_test_defs("class TestThing:\n    def test_method(self):\n        pass\n"),
        1,
    )
    c.check(
        "CORPUS: a method of a non-Test class is not, for the same reason",
        count_test_defs("class Helper:\n    def test_method(self):\n        pass\n"),
        0,
    )
    # THE FALLBACK, which is what makes the parse safe to rely on: a file that cannot be parsed is counted exactly as it was before, so this floor still cannot fail for its own reasons.
    c.check(
        "CORPUS: an unparseable file falls back to the regex rather than raising, "
        "so it still counts the one the regex can see",
        count_test_defs("def test_broken(:\n"),
        1,
    )
    c.check(
        "CORPUS: and the fallback still counts what the regex can see in one",
        count_test_defs("def test_seen():\n    pass\ndef test_broken(:\n"),
        2,
    )

    # THE HANG THIS GATE SHIPPED WITH, controlled in both directions. Measured 2026-09-08: `--help` exited 124 after writing ZERO bytes to stdout AND
    # stderr, because it fell through to `resolve_pytest`, whose `timeout=120`
    # did not bound it -- `subprocess.run` killed the child and then blocked in `communicate()` on pipes a GRANDCHILD still held.
    c.check("HANG: --help is recognised", wants_help(["--help"]), True)
    c.check("HANG: and -h too, since a reader will try both", wants_help(["-h"]), True)
    c.check("HANG: an ordinary run is not mistaken for one", wants_help([]), False)
    c.truthy(
        "HANG: and the guard is placed BEFORE resolve_pytest, so --help cannot "
        "fall through into the resolution that hangs",
        help_precedes_resolution(),
    )
    c.truthy("HANG: the usage text names the kill timer", "PYTEST_RUN_TIMEOUT_S" in USAGE)

    # THE WHOLE-CORPUS BUDGET. Until 2026-09-30 the unsharded run read the one-leg timer and could not finish (1014.06s measured against 840s), so these pin that the two paths get different budgets and that the multiplier is the committed manifest's own leg count.
    manifest_of = json.loads(
        (paths.repo_root() / QUALITY_PYTEST_MANIFEST).read_text(encoding="utf-8")
    )["of"]
    c.check(
        "BUDGET: WHOLE_CORPUS_LEGS is the committed quality-pytest manifest's `of`",
        WHOLE_CORPUS_LEGS,
        manifest_of,
    )
    # The workflow's matrix and job name must carry the same leg count as the manifest: a manifest left at 7 under an 8-leg matrix priced seven overfull legs in check:ci-lane-budget while CI ran eight (review 6bbc423c.1).
    wf_legs = workflow_pytest_legs(
        (paths.repo_root() / QUALITY_WORKFLOW).read_text(encoding="utf-8")
    )
    c.check(
        "BUDGET: the ci-quality.yml quality-pytest matrix and job name both carry the manifest's `of`",
        wf_legs,
        (manifest_of, manifest_of),
    )
    c.check(
        "BUDGET: workflow_pytest_legs reads a 7-leg fixture as 7 (the control can fail)",
        workflow_pytest_legs(
            "jobs:\n  quality-pytest:\n    name: Pytest (${{ matrix.shard }}/7)\n    strategy:\n      matrix:\n        shard: [1, 2, 3, 4, 5, 6, 7]\n  next:\n    name: x\n"
        ),
        (7, 7),
    )
    saved_override = os.environ.pop("PYTEST_RUN_TIMEOUT_S", None)
    try:
        c.check(
            "BUDGET: with no override the whole-corpus timer is the leg timer times the leg count",
            whole_corpus_timeout_s(),
            RUN_TIMEOUT_S * WHOLE_CORPUS_LEGS,
        )
        # Judged only on the DEFAULTS: a caller's own PYTEST_RUN_TIMEOUT_S moves RUN_TIMEOUT_S at import, and this control is about the committed number, not theirs.
        c.truthy(
            "BUDGET: the default whole-corpus timer exceeds the 1014.06s measured on 2026-09-30, which the default leg timer alone did not",
            saved_override is not None or whole_corpus_timeout_s() > 1014 >= RUN_TIMEOUT_S,
        )
        os.environ["PYTEST_RUN_TIMEOUT_S"] = "77"
        c.check(
            "BUDGET: an explicit PYTEST_RUN_TIMEOUT_S is honoured as given for the whole corpus too",
            whole_corpus_timeout_s(),
            RUN_TIMEOUT_S,
        )
    finally:
        os.environ.pop("PYTEST_RUN_TIMEOUT_S", None)
        if saved_override is not None:
            os.environ["PYTEST_RUN_TIMEOUT_S"] = saved_override
    c.truthy(
        "BUDGET: a killed run names the timer it was given, not the leg constant",
        "(4321s)"
        in verdict(corpus=MIN_TESTS, collected=MIN_TESTS, passed=0, returncode=-9, timeout_s=4321),
    )

    # THE KILLER ITSELF, driven against the exact shape that hung: a child whose GRANDCHILD holds the read end open. Killing only the child blocks forever here; `proc.run` kills the GROUP, so it returns. Driven through the shared runner rather than a local copy, because the copy was the first mistake. `sleep`, not `tail -f /dev/null`: uutils tail exits 1 at once with "OS file watch limit reached" when the host has no inotify instance left (measured 2026-11-26), so the control stopped hanging and failed.
    t0 = time.monotonic()
    blocked = proc.run(
        ["bash", "-c", "sleep 20 & echo spawned; sleep 20"],
        timeout=3,
    )
    elapsed = time.monotonic() - t0
    # THE THRESHOLD IS MEASURED, NOT ROUND. With the group kill: 3.0s and stdout 'spawned'. Without it: 13.1s and stdout EMPTY -- the fallback drain times out and the child's own words are lost. A loose `< 20` passed both, so it proved nothing; 8 separates them and the stdout check below is sharper still, because losing the diagnostic is the part that actually hurts.
    c.truthy(
        "HANG: proc.run bounds a child whose grandchild holds the pipe "
        "(returned in %.1fs; without the group kill this is 13s)" % elapsed,
        elapsed < 8,
    )
    c.truthy(
        "HANG: and the group kill PRESERVES what the child said, which is the "
        "whole point of a diagnostic (stdout is empty without it)",
        "spawned" in blocked.stdout,
    )
    c.check("HANG: and it reports the timeout rather than pretending", blocked.timed_out, True)
    c.check("HANG: its stdout is a string, never None", isinstance(blocked.stdout, str), True)

    # -- B5 (PLAN-ciquick-cpu): impact locally, the whole suite in CI
    c.check("B5: --full asks for the whole suite", wants_full(["--full"], {}), "--full")
    c.check("B5: CI=true asks for the whole suite", wants_full([], {"CI": "true"}), "CI=true")
    c.check(
        "CONTROL: a local run with neither may use an impact selection", wants_full([], {}), None
    )
    c.check("CONTROL: CI=false is not CI", wants_full([], {"CI": "false"}), None)
    c.check("B5: --full is a known flag, never refused", unknown_args(["--full"]), [])
    c.check("B5: the impact floor is two thirds of the smoke corpus", impact_floor(300), 200)
    c.check(
        "CONTROL: the impact floor is never 0, so an empty selection cannot pass 0 >= 0",
        impact_floor(0),
        1,
    )

    return c.report()


def testpath_dirs(root: pathlib.Path) -> list[pathlib.Path]:
    """Every root pytest is configured to collect, read from pyproject.toml.

    THE CORPUS MUST COVER WHAT THE COLLECTION COVERS, or floor 2 stops working. This gate used to hard-code `.ci/rediacc_ci/tests` while pytest collected whatever `testpaths` listed. The moment a second root was added (.claude/rediacc_hooks/tests, 421 tests) the comparison became 615 collected against a 187-file corpus, and the rediacc_ci suite could have dropped to zero
    with the sum still comfortably above its floor -- a corpus-derived floor that
    no longer derives from the corpus it is judging.

    Read from the ini rather than restated here, because a second literal list is exactly the drift this repo pays for repeatedly.
    """
    with (root / "pyproject.toml").open("rb") as fh:
        cfg = tomllib.load(fh)
    listed = cfg.get("tool", {}).get("pytest", {}).get("ini_options", {}).get("testpaths", [])
    return [paths.from_root(*pathlib.PurePosixPath(p).parts, root=root) for p in listed]


# --------------------------------------------------------------------------- T2.8/T2.10 shard support. `--shard-manifest`/`--shard` select one committed leg of `.ci/config/shards/quality-pytest.json` (`qualityPytestUnits` in `scripts/ci-runner/unit-enumerators.ts` is the enumerator that manifest is checked against, by `check:ci-shard-manifest-coverage`) instead of the whole corpus `testpath_dirs` names. Both flags or neither, the same both-required discipline `run-account-e2e.sh`'s `--shard-manifest`/`--shard` pair and `run.ts`'s `--lane`/`--shard` pair already hold each other to.


def parse_shard_args(argv: list[str]) -> tuple[str | None, str | None]:
    """(`--shard-manifest` path, `--shard` spec) from argv, or (None, None) for either flag absent. The caller refuses one given without the other; this function only reads what is there."""
    manifest: str | None = None
    spec: str | None = None
    for i, arg in enumerate(argv):
        if arg == "--shard-manifest" and i + 1 < len(argv):
            manifest = argv[i + 1]
        elif arg == "--shard" and i + 1 < len(argv):
            spec = argv[i + 1]
    return manifest, spec


def parse_shard_spec(spec: str) -> tuple[int, int]:
    """`"i/N"` (1-based) to `(index, of)`, or raise ValueError naming exactly what is wrong -- the same two checks `run.ts`'s own `--shard` parser makes (a real "i/N" shape, then `1 <= i <= N`)."""
    parts = spec.split("/")
    if len(parts) != 2 or not parts[0].isdigit() or not parts[1].isdigit():
        raise ValueError('--shard needs "i/N" (1-based), got %r' % spec)
    index, of = int(parts[0]), int(parts[1])
    if of < 1 or not (1 <= index <= of):
        raise ValueError("--shard %s: index must be between 1 and %d" % (spec, of))
    return index, of


def shard_leg_ids(manifest_text: str, manifest_label: str, index: int, of: int) -> list[str]:
    """This leg's raw unit ids from a `ShardManifestFile`-shaped JSON text (`scripts/ci-runner/shard-manifest.ts`), or raise ValueError naming the disagreement. `manifest_label` is only for the message; the text itself is already read by the caller so this stays testable without a real file."""
    try:
        data = json.loads(manifest_text)
    except json.JSONDecodeError as exc:
        raise ValueError("%s is not valid JSON: %s" % (manifest_label, exc)) from exc
    if not isinstance(data, dict) or data.get("lane") != "quality-pytest":
        raise ValueError(
            "%s is not a quality-pytest shard manifest (lane=%r)"
            % (manifest_label, data.get("lane") if isinstance(data, dict) else None)
        )
    if data.get("of") != of:
        raise ValueError(
            "%s has %s leg(s); asked for %d/%d" % (manifest_label, data.get("of"), index, of)
        )
    legs = data.get("legs")
    leg = next(
        (leg for leg in (legs or []) if isinstance(leg, dict) and leg.get("index") == index), None
    )
    ids = leg.get("ids") if isinstance(leg, dict) else None
    if not ids:
        raise ValueError("%s has no non-empty leg %d" % (manifest_label, index))
    return list(ids)


def shard_file_relpaths(ids: list[str]) -> list[str]:
    """`pytest:<relpath>` unit ids to bare relpaths pytest can take as positional arguments, refusing an id this lane never minted -- a manifest pointed at the wrong lane's ids would otherwise silently strip nothing and hand pytest a literal `pytest:...` path that does not exist."""
    out = []
    for uid in ids:
        if not uid.startswith("pytest:"):
            raise ValueError(
                "shard id %r is not a quality-pytest unit (want 'pytest:<relpath>')" % uid
            )
        out.append(uid[len("pytest:") :])
    # Manifest order, interleaved directories included. The `fixture 'gate' not found` this once reordered around (#ebb52614: gates/x, tests/y, gates/z) was pytest before 9.2.0 binding a conftest's fixtures to the FIRST collector of its directory only; 9.2.0 binds them to every collector, so any order works (#6b5becd7).
    return out


USAGE = """\
check:ci-pytest -- run the Python test corpus and refuse a partial pass.

  check_pytest.py              judge the test files that the change since the last
                                green commit or finished red run can reach, or
                                since the last push with neither on record
                                (pytest_impact.py), plus every file that red run
                                left unproven. The whole suite when that answer
                                is unknown, when it was last judged in one run
                                over %d h or %d partial runs ago, and always
                                under CI=true
  check_pytest.py --full       judge the whole suite
  check_pytest.py --base <ref> select by the change set since <ref>'s merge-base
                                alone; the result is no base for a later run
  check_pytest.py --shard-manifest <path> --shard i/N
                                judge only that leg's files, from a committed
                                shard manifest (both flags together, or neither)
  check_pytest.py --selftest   run this gate's own controls and exit
  check_pytest.py --help       this text

Any other argument (a test path, a pytest option) is refused: a named test runs
as `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q <files>`.

Environment:
  PYTEST_RUN_TIMEOUT_S   kill timer, for a leg or the whole suite alike when
                         set (default %d seconds per --shard leg, which must
                         stay BELOW the job's timeout-minutes or it can never
                         fire -- check:ci-inner-timeout-reachable enforces
                         exactly that; an unsharded run defaults to %d, the
                         leg budget times the manifest's leg count)
  PYTEST_BIN             pytest to use, ahead of the bootstrap ladder
"""


def wants_help(argv: list[str]) -> bool:
    """Whether the caller asked for usage. A PREDICATE, so it can be controlled.

    The obvious control -- `c.check(main(["--help"]), EXIT_OK)` -- is a trap, and it caught me: with the early return planted away, that call falls through and runs the ENTIRE suite, so the plant produces a thirty-minute hang instead of a red. A control must fail fast or it is not usable as a control.
    """
    return "--help" in argv or "-h" in argv


FLAGS_ALONE = ("--help", "-h", "--selftest", "--full")

# --------------------------------------------------------------------------- B5 (agent/plans/PLAN-ciquick-cpu.md): impact locally, the whole suite in CI.
#
# A local unsharded run judges only the test files the change set can reach (`pytest_impact.select_for_tree`); `--full`, `CI=true`, or any `--shard` leg judges the whole suite. CI passes `--shard` on every leg and sets `CI=true`, so it is the full-suite backstop by two independent routes. Whatever ran, the scope lands in SCOPE_RELPATH and in one `pytest-scope:` line, so the receipt and its reader can tell an impact green from a full one.
SCOPE_RELPATH = pathlib.PurePosixPath(".ci/cache/quality-pytest/scope.json")
# THE LAST-GREEN RECORD (PLAN-ciquick-cpu W11) is separate from the scope because the two live different lives. The scope is this run's receipt and is removed at every run start; the last-green record names the commit the suite was last green at, is written only by a green run, and is never removed. While the base lived in scope.json, every red run (48 of the last 100 receipts on 2026-11-21) erased it, and the next run fell back to the push base and printed `pytest-impact: FULL`.
LAST_GREEN_RELPATH = pathlib.PurePosixPath(".ci/cache/quality-pytest/last-green.json")
# THE LAST-JUDGED RECORD (operator order of 2026-12-24). A run with one red test used to prove nothing, so ci:quick run 37 repeated 53,648 tests an hour after 53,646 of them had passed with 7 files changed since. A FINISHED red run over a clean tree now writes its commit and every test file with a red, errored, skipped or slow test (`record_red`), and the next run takes that commit as its base and always adds those files. Sound by the same induction as the last-green base: each file is either proven at the commit or in the list. A green run that moves the last-green record removes this one.
LAST_JUDGED_RELPATH = pathlib.PurePosixPath(".ci/cache/quality-pytest/last-judged.json")
LAST_JUDGED_SCHEMA = 1
# THE CHAIN LIMIT. Partial runs build on each other, and a red that only the order of the whole suite provokes hides in every one of them (run 37 was such a red). Past either limit the next run judges every test file.
COMPLETE_MAX_AGE = datetime.timedelta(hours=24)
COMPLETE_MAX_PARTIALS = 5
STAMP_FORMAT = "%Y-%m-%dT%H:%M:%SZ"
# The `dirtyDigest` a ci:quick receipt carries for a clean tree: the first 16 hex digits of sha256 over an empty `git status --porcelain=v1 -z` (scripts/ci-runner/run.ts `dirtyDigest`).
CLEAN_DIRTY_DIGEST = "e3b0c44298fc1c14"
# The receipts the ci-runner archives (scripts/ci-runner/run.ts `archiveReceipt`), and the toolchain cache a kept clone links back to its live checkout (scripts/ci-runner/quick-clone.ts `LINKED_CACHES`), which is how a run inside the clone finds the receipts kept beside the live checkout.
RECEIPTS_DIRNAME = "receipts"
LINKED_TOOLCHAIN_DIRNAME = "toolchain"


def ci_reason(env: Mapping[str, str] | None = None) -> str | None:
    """`CI=<value>` when this run is a CI run, else None."""
    ci = (os.environ if env is None else env).get("CI") or ""
    return "CI=%s" % ci if ci.lower() in ("true", "1") else None


def wants_full(argv: list[str], env: Mapping[str, str] | None = None) -> str | None:
    """Why this run must judge the whole suite, or None when an impact selection may be used."""
    if "--full" in argv:
        return "--full"
    return ci_reason(env)


def utc_now() -> datetime.datetime:
    """The clock the records are stamped and aged by. A seam for the tests."""
    return datetime.datetime.now(datetime.UTC)


def clean_head(root: pathlib.Path) -> str | None:
    """HEAD when the tree is exactly HEAD (nothing edited, nothing untracked), else None."""
    head = gitx.git(["rev-parse", "HEAD"], root=root)
    dirty = gitx.git(
        ["--no-optional-locks", "status", "--porcelain", "--untracked-files=normal"], root=root
    )
    clean = dirty.returncode == 0 and not dirty.stdout.strip()
    return head.stdout.strip() if head.returncode == 0 and clean else None


@dataclasses.dataclass(frozen=True)
class Chain:
    """The partial runs since every test file was last judged in one run. `complete` is that run's commit, None when no record knows one; `since` is when it finished, or when the first partial run of an unknown chain did; `partials` counts the recorded partial runs after it."""

    complete: str | None
    since: str
    partials: int

    def expired(self, now: datetime.datetime) -> str | None:
        """Why the next run must be complete, or None. A stamp in the future is no age at all, so it expires too."""
        name = short_ref(self.complete) if self.complete else "unknown"
        if self.partials >= COMPLETE_MAX_PARTIALS:
            return "last complete run %s is %d partial run(s) ago, limit %d" % (
                name,
                self.partials,
                COMPLETE_MAX_PARTIALS,
            )
        age = now - parse_stamp(self.since)
        if age > COMPLETE_MAX_AGE or age < datetime.timedelta(0):
            return "last complete run %s: counted since %s, limit %d h" % (
                name,
                self.since,
                COMPLETE_MAX_AGE.total_seconds() // 3600,
            )
        return None


def parse_stamp(text: str) -> datetime.datetime:
    return datetime.datetime.strptime(text, STAMP_FORMAT).replace(tzinfo=datetime.UTC)


def parse_chain(raw: object) -> Chain | None:
    """The chain of a record, None when it is not a well-formed one."""
    if not isinstance(raw, dict):
        return None
    complete, since, partials = raw.get("complete"), raw.get("since"), raw.get("partials")
    if not (complete is None or isinstance(complete, str)) or not isinstance(since, str):
        return None
    if not isinstance(partials, int) or isinstance(partials, bool) or partials < 0:
        return None
    try:
        parse_stamp(since)
    except ValueError:
        return None
    return Chain(complete, since, partials)


def next_chain(chain: Chain | None, complete_head: str | None, stamp: str) -> Chain:
    """The chain after a recorded run: a fresh one from a complete run, else one partial run longer. With no chain on record the count starts at this run, so a base no complete run is known for (the push base, a receipt, a record older than this field) is bounded like any other."""
    if complete_head is not None:
        return Chain(complete_head, stamp, 0)
    if chain is None:
        return Chain(None, stamp, 1)
    return dataclasses.replace(chain, partials=chain.partials + 1)


@dataclasses.dataclass(frozen=True)
class Basis:
    """What this run measures its change from, and what its result may claim. `started` is the clean HEAD at the start, None on a dirty tree; `files` are the test files the last finished red run left unproven; `forced` says why every test must run; `claims` is False for `--base <ref>`, whose selection proves nothing about the commits before the named ref."""

    started: str | None
    base: str | None = None
    files: tuple[str, ...] = ()
    chain: Chain | None = None
    forced: str | None = None
    claims: bool = True


def short_ref(ref: str) -> str:
    return ref[:12] if re.fullmatch(r"[0-9a-f]{40}", ref) else ref


def partial_line(selection: pytest_impact.Selection, basis: Basis) -> str:
    """The one line that keeps a partial result from reading as a complete one."""
    complete = basis.chain.complete if basis.chain is not None else None
    return "partial: %d of %d files, base %s, last complete %s" % (
        len(selection.files),
        selection.total,
        short_ref(basis.base) if basis.base else "the push base",
        short_ref(complete) if complete else "unknown",
    )


def impact_floor(smoke_corpus: int) -> int:
    """Floor 1 for an impact run: two thirds of the smoke floor's own test functions, never below 1. The smoke files are in every impact selection, so a selection that collapsed below this has lost the floor it is built on; the same two-thirds ratio MIN_TESTS holds against the whole corpus."""
    return max(1, smoke_corpus * 2 // 3)


def write_scope(
    root: pathlib.Path,
    record: dict,
    *,
    whole: bool = True,
    basis: Basis | None = None,
    complete: bool = False,
) -> None:
    """The scope of this run, for the receipt, and on a whole-suite or impact green over a clean tree the last-green record too. Both go to the `.ci/cache` scratch root like the junit beside them. Only a GREEN run reaches here (every failure returns first). `whole=False` is a `--shard` leg: it proved its own files, not the suite at HEAD, so it names no green commit. A run over uncommitted edits proved the working tree, not HEAD, so it leaves the previous record as it is.

    `basis` is the run's own start: a HEAD that moved since then, or a `--base <ref>` run, names no green commit either. `complete` says the run judged every test file, which restarts the chain."""
    target = root / ".ci" / "cache" / "quality-pytest" / SCOPE_RELPATH.name
    target.parent.mkdir(parents=True, exist_ok=True)
    head = clean_head(root)
    kept = None
    if not whole:
        kept = "a --shard leg proves its leg only"
    elif basis is not None and not basis.claims:
        kept = "a --base run proves nothing before its ref"
    elif head is None or (basis is not None and basis.started != head):
        kept = "the tree is not a clean HEAD"
    green_head = head if kept is None else None
    record = dict(record, python=sys.version, head=green_head)
    target.write_text(json.dumps(record, indent=1) + "\n", encoding="utf-8")
    print(
        "pytest-scope: %s files=%s collected=%s map=%s"
        % (
            record["pytestScope"],
            record.get("selectedFiles", "all"),
            record.get("collected"),
            record.get("mapDigest") or "-",
        )
    )
    if green_head is None:
        print("pytest-last-green: kept (%s)" % kept)
        return
    stamp = utc_now().strftime(STAMP_FORMAT)
    green = {
        "head": green_head,
        "python": sys.version,
        "mapDigest": record.get("mapDigest"),
        "pytestScope": record["pytestScope"],
        "finishedAt": stamp,
    }
    if basis is not None:
        chain = next_chain(basis.chain, green_head if complete else None, stamp)
        green["chain"] = dataclasses.asdict(chain)
    (root / ".ci" / "cache" / "quality-pytest" / LAST_GREEN_RELPATH.name).write_text(
        json.dumps(green, indent=1) + "\n", encoding="utf-8"
    )
    if basis is not None:
        # Every file it listed was selected and passed, so nothing is left unproven. After the write above: a run killed between the two leaves the list, which costs a re-run and never a proof.
        (root / ".ci" / "cache" / "quality-pytest" / LAST_JUDGED_RELPATH.name).unlink(
            missing_ok=True
        )
    print("pytest-last-green: %s" % green_head[:12])


def _is_fixture(node: ast.FunctionDef | ast.AsyncFunctionDef) -> bool:
    for deco in node.decorator_list:
        target = deco.func if isinstance(deco, ast.Call) else deco
        name = target.attr if isinstance(target, ast.Attribute) else getattr(target, "id", "")
        if name == "fixture":
            return True
    return False


def expected_tests(body: str) -> set[str]:
    """The tests a test file must have a result for: `test_x` at module level, `TestY::test_x` in a class. A fixture named `test_*` is not one."""
    try:
        tree = ast.parse(body)
    except SyntaxError:
        return set(TEST_DEF_RE.findall(body))

    def named(nodes: list[ast.stmt], prefix: str) -> set[str]:
        return {
            prefix + n.name
            for n in nodes
            if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))
            and n.name.startswith("test_")
            and not _is_fixture(n)
        }

    out = named(tree.body, "")
    for node in tree.body:
        if isinstance(node, ast.ClassDef) and node.name.startswith("Test"):
            out |= named(node.body, node.name + "::")
    return out


@dataclasses.dataclass
class Judged:
    """What one run's junit says per test file. `red` files hold a failed, errored or skipped test; `short` files lack a result for a test they define; `absent` files have no result at all."""

    tests: int
    passed: int
    red: set[str]
    short: set[str]
    absent: set[str]


def read_judged(junit: pathlib.Path, root: pathlib.Path, relpaths: list[str]) -> Judged | str:
    """The junit's reading over `relpaths`, or why it supports no claim. A result that did not pass and belongs to no file on disk supports none: the file it speaks for could not be recorded."""
    try:
        tree = xml_trusted.parse(junit)
    except (OSError, ET.ParseError):
        return "the run wrote no readable junit"
    seen: dict[str, bool] = {}
    got: dict[str, set[str]] = {}
    red: set[str] = set()
    memo: dict[str, str | None] = {}
    for case in tree.iter("testcase"):
        node = pytest_slow_ratchet.node_of(case)
        ok = all(case.find(kind) is None for kind in ("failure", "error", "skipped"))
        seen[node] = seen.get(node, True) and ok
        classname, _, name = node.partition("::")
        # A module that failed to import has an empty classname and its dotted path as the name.
        module = classname or name
        if module not in memo:
            memo[module] = pytest_slow_ratchet.nodeid_of(module + "::", root)
        nodeid = memo[module]
        if nodeid is None:
            if not ok:
                return "the red %s belongs to no test file on disk" % node
            continue
        rel, _, inner = nodeid.partition("::")
        if classname:
            got.setdefault(rel, set()).add(inner + name.partition("[")[0])
        if not ok:
            red.add(rel)
    short: set[str] = set()
    absent: set[str] = set()
    for rel in relpaths:
        try:
            want = expected_tests((root / rel).read_text(encoding="utf-8", errors="replace"))
        except OSError:
            return "%s is no longer on disk" % rel
        if want - got.get(rel, set()):
            short.add(rel)
            if rel not in got:
                absent.add(rel)
    return Judged(len(seen), sum(seen.values()), red, short, absent)


def record_red(
    root: pathlib.Path,
    basis: Basis | None,
    *,
    out: str,
    returncode: int,
    collected: int | None,
    corpus: int,
    min_tests: int,
    junit: pathlib.Path,
    relpaths: list[str],
    whole: bool,
    digest: str | None,
) -> None:
    """Write the last-judged record of a run that ended red, or print why it proves nothing and keep the previous one. Only a run that got to its end counts: killed, timed out, short of its collection floor, over a dirty tree or a HEAD that moved, each leaves no claim."""
    if basis is None or ci_reason() is not None:
        return
    outcome = _judge_red(
        root,
        basis,
        out=out,
        returncode=returncode,
        collected=collected,
        floors_met=collected is not None and corpus >= min_tests and collected >= corpus,
        junit=junit,
        relpaths=relpaths,
    )
    if isinstance(outcome, str):
        print("pytest-last-judged: kept (%s)" % outcome)
        return
    head, judged, slow = outcome
    stamp = utc_now().strftime(STAMP_FORMAT)
    # A listed file this run did not select stays listed.
    files = judged.red | judged.short | slow | (set(basis.files) - set(relpaths))
    chain = next_chain(basis.chain, head if whole and not judged.absent else None, stamp)
    (root / ".ci" / "cache" / "quality-pytest" / LAST_JUDGED_RELPATH.name).write_text(
        json.dumps(
            {
                "schema": LAST_JUDGED_SCHEMA,
                "head": head,
                "python": sys.version,
                "mapDigest": digest,
                "pytestScope": "full" if whole else "impact",
                "finishedAt": stamp,
                "chain": dataclasses.asdict(chain),
                "files": sorted(files),
            },
            indent=1,
        )
        + "\n",
        encoding="utf-8",
    )
    print(
        "pytest-last-judged: %s, %d test file(s) stay selected until they pass"
        % (head[:12], len(files))
    )


def _judge_red(
    root: pathlib.Path,
    basis: Basis,
    *,
    out: str,
    returncode: int,
    collected: int | None,
    floors_met: bool,
    junit: pathlib.Path,
    relpaths: list[str],
) -> tuple[str, Judged, set[str]] | str:
    """`(head, reading, files with a slow test)` of a finished red run, or why it supports no record."""
    if not basis.claims:
        return "a --base run proves nothing before its ref"
    head = clean_head(root)
    if head is None or head != basis.started:
        return "the tree is not a clean HEAD, or HEAD moved during the run"
    # pytest's 0 and 1 are the only codes of a session that ran to its end.
    if returncode not in (0, 1) or not floors_met:
        return "the run did not finish, or collected fewer tests than exist"
    # Reds no test file carries, so no list of files could hold them.
    if "TREE TRIPWIRE" in out:
        return "the tree tripwire is red, which no test file carries"
    summaries = SUMMARY_RE.findall(out)
    if not summaries:
        return "pytest printed no summary line"
    # The last one: a failing test that drives pytest itself prints its own summary above.
    summary = summaries[-1]
    if "xpassed" in summary:
        return "a test passed that was expected to fail, which the junit does not show"
    judged = read_judged(junit, root, relpaths)
    if isinstance(judged, str):
        return judged
    match = PASSED_RE.search(summary)
    passed = int(match.group(1)) if match else 0
    if judged.tests < (collected or 0) or judged.passed > passed:
        return "the junit holds %d result(s), %d passed; pytest collected %s, %d passed" % (
            judged.tests,
            judged.passed,
            collected,
            passed,
        )
    slow = {n.partition("::")[0] for n in pytest_slow_ratchet.confirm_candidates(junit, root)}
    if not judged.red and not slow:
        return "no test file explains the red"
    return head, judged, slow


def _is_ancestor(root: pathlib.Path, head: object) -> bool:
    return (
        isinstance(head, str)
        and bool(head)
        and gitx.git(["merge-base", "--is-ancestor", head, "HEAD"], root=root).returncode == 0
    )


def receipt_dirs(root: pathlib.Path) -> list[pathlib.Path]:
    """Where ci:quick receipts for `root` can be: its own `.ci/cache/receipts`, and for a kept clone the live checkout's, reached through the toolchain cache link the clone holds."""
    cache = root / ".ci" / "cache"
    dirs = [cache / RECEIPTS_DIRNAME]
    link = cache / LINKED_TOOLCHAIN_DIRNAME
    if link.is_symlink():
        dirs.append(link.resolve().parent / RECEIPTS_DIRNAME)
    out: list[pathlib.Path] = []
    for d in dirs:
        if d.is_dir() and d.resolve() not in [o.resolve() for o in out]:
            out.append(d)
    return out


def green_receipt_heads(root: pathlib.Path) -> list[tuple[str, str, pathlib.Path]]:
    """`(finishedAt, head, file)` of every receipt that judged THIS root with check:ci-pytest `ok`, over a clean tree that did not move during the run, newest first. A receipt of another root (the live checkout's own `--here` runs, a second clone) proved a different tree path and is not read; neither is a red, dirty or unstable one, nor a file that does not parse."""
    here = root.resolve()
    found: list[tuple[str, str, pathlib.Path]] = []
    for d in receipt_dirs(root):
        for f in d.glob("*.json"):
            try:
                doc = json.loads(f.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            if not isinstance(doc, dict):
                continue
            judged = doc.get("judgedRoot")
            gates = doc.get("gates")
            row = gates.get("check:ci-pytest") if isinstance(gates, dict) else None
            head = doc.get("head")
            if (
                not isinstance(judged, str)
                or pathlib.Path(judged).resolve() != here
                or not isinstance(row, dict)
                or row.get("verdict") != "ok"
                or doc.get("dirtyDigest") != CLEAN_DIRTY_DIGEST
                or doc.get("stable") is not True
                or not isinstance(head, str)
            ):
                continue
            found.append((str(doc.get("finishedAt") or ""), head, f))
    found.sort(key=lambda t: t[0], reverse=True)
    return found


def last_green_base(root: pathlib.Path) -> str | None:
    """The commit the suite was last GREEN at, as the impact base, so a round re-judges only what changed since the suite last passed rather than the whole unpushed batch. Sound by induction: a green full run proves every test at its head, and a green impact run over base B proves every test the B..head diff reaches while the rest were proven at B.

    The order: the last-green record (`write_scope`), which survives a red run; with no record, the newest green ci:quick receipt this root judged that HEAD descends from; then None, so the push base stands. A record whose Python differs (a new interpreter is a new suite) or whose head HEAD does not descend from (a rebase, another branch) also gives None and not a receipt, since a receipt cannot say which interpreter ran it."""
    try:
        record = json.loads(
            (root / ".ci" / "cache" / "quality-pytest" / LAST_GREEN_RELPATH.name).read_text(
                encoding="utf-8"
            )
        )
    except FileNotFoundError:
        record = None
    except (OSError, ValueError):
        return None
    if record is not None:
        if not isinstance(record, dict) or record.get("python") != sys.version:
            return None
        head = record.get("head")
        return head if isinstance(head, str) and _is_ancestor(root, head) else None
    for _finished, head, f in green_receipt_heads(root):
        if _is_ancestor(root, head):
            print(
                "pytest-impact: no last-green record; base from the green receipt %s" % f.name,
                file=sys.stderr,
            )
            return head
    return None


def _read_record(root: pathlib.Path, name: str) -> dict | str | None:
    """The record, None when there is none, or why it cannot be read."""
    path = root / ".ci" / "cache" / "quality-pytest" / name
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as exc:
        return str(exc)
    return doc if isinstance(doc, dict) else "not an object"


@dataclasses.dataclass(frozen=True)
class Records:
    """What the two records of this checkout say together: the last-judged record when it is the newer one, the test files it lists (whichever is newer), the chain of the newer one, and why a complete run is due when a part cannot be read."""

    judged: dict | None = None
    files: tuple[str, ...] = ()
    chain: Chain | None = None
    problem: str | None = None


def read_records(root: pathlib.Path) -> Records:
    judged = _read_record(root, LAST_JUDGED_RELPATH.name)
    green = _read_record(root, LAST_GREEN_RELPATH.name)
    # An unreadable last-green record is no record, as `last_green_base` reads it.
    newest = green if isinstance(green, dict) else None
    files: tuple[str, ...] = ()
    if judged is not None:
        listed = judged.get("files") if isinstance(judged, dict) else None
        if (
            not isinstance(judged, dict)
            or judged.get("schema") != LAST_JUDGED_SCHEMA
            or not isinstance(listed, list)
            or not all(isinstance(f, str) for f in listed)
        ):
            return Records(
                problem="%s cannot be read, so the files it lists are unknown"
                % LAST_JUDGED_RELPATH.name
            )
        files = tuple(f for f in listed if (root / f).is_file())
        # One stamp format, so the text order is the time order; a last-green record older than the stamp is the older one.
        if newest is None or str(judged.get("finishedAt")) >= str(newest.get("finishedAt") or ""):
            newest = judged
    chain = parse_chain(newest["chain"]) if newest is not None and "chain" in newest else None
    if chain is None and newest is not None and ("chain" in newest or newest is judged):
        return Records(files=files, problem="the chain of partial runs cannot be read")
    return Records(newest if newest is judged else None, files, chain)


def next_basis(root: pathlib.Path, now: datetime.datetime) -> Basis:
    """The basis of a run that names no `--base`: the newer of the last finished red run and the last green commit, the files the red run left unproven, and the chain both extend.

    The listed files are added whatever the base is, so a rebase or another Python, which take the recorded commit out of use, do not lose them. A record that exists and cannot be read has lost its list, so the run judges every test."""
    started = clean_head(root)
    records = read_records(root)
    forced = records.problem or (records.chain.expired(now) if records.chain else None)
    if forced is not None:
        return Basis(started, files=records.files, chain=records.chain, forced=forced)
    judged = records.judged
    base: str | None
    if (
        judged is not None
        and judged.get("python") == sys.version
        and _is_ancestor(root, judged.get("head"))
    ):
        base = str(judged["head"])
        print(
            "pytest-impact: base = the last finished run %s (red, last-judged.json); %d listed test file(s) stay selected"
            % (base[:12], len(records.files))
        )
    else:
        base = last_green_base(root)
        if base is not None:
            print(
                "pytest-impact: base = the last green commit %s (last-green.json or a green receipt), not the push base"
                % base[:12]
            )
    return Basis(started, base=base, files=records.files, chain=records.chain)


def select_impact(root: pathlib.Path, base: str | None = None):
    """The impact selection for the real tree, against the push base or `--base <ref>`. A seam, so a test drives main() without a repository."""
    return pytest_impact.select_for_tree(root, base)


def parse_base(argv: list[str]) -> str | None:
    """`--base <ref>`: select by the change set since that ref's merge-base instead of the push base, for a detached tree or a scratch clone with no push ref of its own."""
    for i, arg in enumerate(argv):
        if arg == "--base" and i + 1 < len(argv):
            return argv[i + 1]
    return None


FLAGS_WITH_VALUE = ("--shard-manifest", "--shard", "--base")


def unknown_args(argv: list[str]) -> list[str]:
    """The arguments this gate does not read. A test path used to be dropped without a word, so `npm run check:ci-pytest -- <file>` ran the WHOLE suite and its verdict passed for a run of the named file; any such argument is now refused before anything runs."""
    out, skip = [], False
    for arg in argv:
        if skip:
            skip = False
        elif arg in FLAGS_WITH_VALUE:
            skip = True
        elif arg not in FLAGS_ALONE:
            out.append(arg)
    if skip:
        out.append("%s (needs a value)" % argv[-1])
    return out


def help_precedes_resolution() -> bool:
    """The help guard must come BEFORE any resolution, checked structurally.

    This is an ORDERING property, and no run can demonstrate it: a `--help` that resolves first still prints usage on a healthy host, and only hangs on the broken one. So it is read off the AST rather than driven.
    """
    tree = ast.parse(pathlib.Path(__file__).read_text(encoding="utf-8"))
    for node in ast.walk(tree):
        if not (isinstance(node, ast.FunctionDef) and node.name == "main"):
            continue
        guard = next(
            (
                n.lineno
                for n in ast.walk(node)
                if isinstance(n, ast.Call)
                and isinstance(n.func, ast.Name)
                and n.func.id == "wants_help"
            ),
            None,
        )
        resolve = next(
            (
                n.lineno
                for n in ast.walk(node)
                if isinstance(n, ast.Call)
                and isinstance(n.func, ast.Name)
                and n.func.id == "resolve_pytest"
            ),
            None,
        )
        return guard is not None and resolve is not None and guard < resolve
    return False


def runner_env_run(
    pytest_bin: str, root: pathlib.Path, junit: pathlib.Path, basis: Basis | None = None
) -> int:
    """After a green suite: the tests the change can have broken for a runner only, once more with a runner's environment (quality/pytest_github_env.py). 0 when they pass, 1 when one fails. Measured from an explicit `--base`, else the last green commit, else the push base; never from the last red run, which ended before this pass."""
    if ci_reason() is not None:
        return EXIT_OK
    named = basis.base if basis is not None and not basis.claims else None
    changed = pytest_impact.change_set(root, named or last_green_base(root))
    if changed is None:
        print("pytest-runner-env: NOT JUDGED, no push base resolves, so the change is unknown")
        return EXIT_OK
    if not any(rel.endswith(".py") for rel in changed):
        print("pytest-runner-env: none of %d changed file(s) is Python" % len(changed))
        return EXIT_OK
    # Built here (about 15 s) rather than read through pytest_impact's cache, whose writes have one caller: with a second one check:ci-gate-tree-writes can no longer place them.
    tests = pytest_impact.build_map(
        root,
        [rel for rel in pytest_impact.present_files(root) or [] if rel.endswith(".py")],
        pytest_impact.pythonpath_roots(root),
        pytest_impact.testpath_roots(root),
    )["tests"]
    times = pytest_impact.junit_file_times(junit.read_text(encoding="utf-8"), tests)
    workers = jobs()
    picked = pytest_github_env.pick(
        changed,
        {test: entry["closure"] for test, entry in tests.items()},
        lambda rel: (
            (root / rel).is_file()
            and pytest_github_env.reads_runner_env((root / rel).read_text(encoding="utf-8"))
        ),
        {test: total for test, (_n, total, _slowest) in times.items()},
        workers,
    )
    if picked.left or picked.left_importers:
        print(
            "pytest-runner-env: %d file(s) NOT JUDGED, over %d s per worker: %s"
            % (
                len(picked.left) + picked.left_importers,
                pytest_github_env.BUDGET_S,
                ", ".join(
                    [*picked.left]
                    + (
                        ["%d that import a changed module" % picked.left_importers]
                        if picked.left_importers
                        else []
                    )
                ),
            )
        )
    if not picked.files:
        print("pytest-runner-env: no test of %d changed file(s) to run again" % len(changed))
        return EXIT_OK
    # Literal joins, so check:ci-gate-tree-writes resolves them to the `.ci/cache` scratch root.
    (root / ".ci" / "cache" / "quality-pytest").mkdir(parents=True, exist_ok=True)
    again = root / ".ci" / "cache" / "quality-pytest" / "junit-runner-env.xml"
    (root / ".ci" / "cache" / "quality-pytest" / "junit-runner-env.xml").unlink(missing_ok=True)
    started = time.monotonic()
    with tempfile.TemporaryDirectory(prefix="pytest-runner-env-") as scratch:
        returncode, out = run_pytest(
            pytest_bin,
            root,
            [
                "-n",
                str(workers),
                "--dist",
                "loadgroup",
                "--junitxml",
                str(again),
                *picked.files,
            ],
            env=pytest_github_env.runner_env(os.environ, pathlib.Path(scratch)),
        )
    collected, passed = parse_counts(out)
    problem = verdict(
        corpus=corpus_test_count_files([root / rel for rel in picked.files]),
        collected=collected,
        passed=passed,
        returncode=returncode,
        contract_skips=parse_contract_skips(out),
        min_tests=1,
    )
    if problem:
        print(out, file=sys.stderr)
        print(
            "\n%s✗%s %s\n"
            "  The same tests passed a moment ago without a runner's environment. Reproduce:\n"
            "  CI=true GITHUB_ACTIONS=true PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q %s"
            % (RED, NC, problem, " ".join(picked.files[:5])),
            file=sys.stderr,
        )
        emit_junit_findings(again)
        return EXIT_FAIL
    print(
        "pytest-runner-env: %d test(s) of %d file(s) also pass with GITHUB_ACTIONS=true CI=true (%.0f s)"
        % (collected or 0, len(picked.files), time.monotonic() - started)
    )
    return EXIT_OK


def main(argv: list[str]) -> int:
    # ANSWERED BEFORE ANY RESOLUTION. `--help` used to fall straight through to `resolve_pytest`, so on a host where the bootstrap hangs, asking this gate how to use it hung too, with no output on either stream. A usage message that depends on a subprocess is not a usage message.
    if wants_help(argv):
        print(
            USAGE
            % (
                COMPLETE_MAX_AGE.total_seconds() // 3600,
                COMPLETE_MAX_PARTIALS,
                RUN_TIMEOUT_S,
                whole_corpus_timeout_s(),
            )
        )
        return EXIT_OK

    extra = unknown_args(argv)
    if extra:
        print(
            "%s✗%s check:ci-pytest judges the whole suite or one --shard leg and takes no test\n"
            "  paths or pytest options; refused: %s\n"
            "  A named test runs as: PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q <files>"
            % (RED, NC, " ".join(extra)),
            file=sys.stderr,
        )
        return EXIT_FAIL

    root = paths.repo_root()

    # Once the arguments are accepted, a scope record is this run's or nothing (a usage refusal above judged no suite and leaves the previous record, which still describes that earlier run): a red or killed run, a bad shard manifest, a failed control and an unavailable pytest included, must not leave the receipt reading the previous green's scope. `--selftest` records no scope and judges no suite, so it leaves the last run's record alone. The last-green record (LAST_GREEN_RELPATH) is NOT removed here: it names the last commit the suite was green at, which a red run does not change, and removing it made every run after a red one fall back to the push base.
    if "--selftest" not in argv:
        (root / ".ci" / "cache" / "quality-pytest" / SCOPE_RELPATH.name).unlink(missing_ok=True)

    manifest_arg, shard_spec_arg = parse_shard_args(argv)
    if (manifest_arg is None) != (shard_spec_arg is None):
        print(
            "%s✗%s --shard-manifest and --shard must both be given, or neither." % (RED, NC),
            file=sys.stderr,
        )
        return EXIT_FAIL
    shard: tuple[int, int, list[str]] | None = None
    if manifest_arg is not None and shard_spec_arg is not None:
        try:
            index, of = parse_shard_spec(shard_spec_arg)
            manifest_text = (root / manifest_arg).read_text(encoding="utf-8")
            ids = shard_leg_ids(manifest_text, manifest_arg, index, of)
            relpaths = shard_file_relpaths(ids)
        except (ValueError, OSError) as exc:
            print("%s✗%s %s" % (RED, NC, exc), file=sys.stderr)
            return EXIT_FAIL
        shard = (index, of, relpaths)

    test_dirs = testpath_dirs(root)
    pytest_bin = resolve_pytest(root)

    if "--selftest" in argv:
        if pytest_bin is None:
            return cannot_run("pytest is not available, so the selftest cannot be run either.")
        return EXIT_OK if selftest(pytest_bin, verbose=True) else EXIT_FAIL

    if pytest_bin is None:
        return cannot_run(
            unavailable_reason("pytest is not available and the bootstrap did not resolve one.")
        )

    # The controls run BEFORE the real suite is judged, and a control failure refuses to judge it at all. Same order and same reason as check-python-lint.sh: a verdict from an instrument that cannot fail is worse than no verdict.
    if not selftest(pytest_bin):
        print(
            "%s✗ CONTROL FAILED%s: this gate's own controls did not pass, so it refuses\n"
            "  to report on the suite." % (RED, NC),
            file=sys.stderr,
        )
        return EXIT_FAIL

    if shard is not None:
        index, of, relpaths = shard
        files = [root / rp for rp in relpaths]
        corpus = corpus_test_count_files(files)
        leg_min_tests = shard_min_tests(of)
        print(
            "info: shard %d/%d: %d file(s), %d test function(s) on disk (floor %d)"
            % (index, of, len(files), corpus, leg_min_tests)
        )
        junit_path = junit_xml_path(root, shard_index=index)
        # A literal join, so check:ci-gate-tree-writes resolves it to the `.ci/cache` scratch root; junit_xml_path's selftest pins junit_path under this same directory.
        (root / ".ci" / "cache" / "quality-pytest").mkdir(parents=True, exist_ok=True)
        # A run that dies before pytest writes its junit (the timeout, a crash) must emit no finding: a previous run's file left here would name its failures as this run's.
        (root / ".ci" / "cache" / "quality-pytest" / junit_path.name).unlink(missing_ok=True)
        (
            root
            / ".ci"
            / "cache"
            / "quality-pytest"
            / pytest_slow_ratchet.phases_path(junit_path).name
        ).unlink(missing_ok=True)
        red_names = pytest_red_names.red_names_path(junit_path)
        (root / ".ci" / "cache" / "quality-pytest" / red_names.name).unlink(missing_ok=True)
        with pytest_red_names.announce(red_names):
            returncode, out = run_pytest(
                pytest_bin,
                root,
                [
                    "-n",
                    str(jobs()),
                    "--dist",
                    "loadgroup",
                    "--junitxml",
                    str(junit_path),
                    *phase_args(junit_path),
                    *pytest_red_names.red_args(junit_path),
                    *relpaths,
                ],
            )
        collected, passed = parse_counts(out)
        contract_skips = parse_contract_skips(out)
        if contract_skips:
            print(
                "info: %d test(s) skipped under a proxy's declared cannot-run contract"
                % contract_skips
            )
        problem = verdict(
            corpus=corpus,
            collected=collected,
            passed=passed,
            returncode=returncode,
            contract_skips=contract_skips,
            min_tests=leg_min_tests,
        )
        if problem:
            print(out, file=sys.stderr)
            print("\n%s✗%s %s" % (RED, NC, problem), file=sys.stderr)
            emit_junit_findings(junit_path)
            return EXIT_FAIL
        if slow_ratchet(junit_path, pytest_bin, root) != 0:
            return EXIT_FAIL
        write_scope(
            root,
            {
                "pytestScope": "full",
                "reason": "--shard %d/%d" % (index, of),
                "selectedFiles": len(files),
                "collected": collected,
                "mapDigest": None,
            },
            whole=False,
        )
        print(
            "%s✓%s %d test(s) collected and passed (shard %d/%d, corpus %d, floor %d)"
            % (GREEN, NC, collected or 0, index, of, corpus, leg_min_tests)
        )
        return EXIT_OK

    if not test_dirs:
        print(
            "%s✗%s pyproject.toml lists no `testpaths`, so this gate has no corpus to\n"
            "  measure and pytest has nothing it is required to collect." % (RED, NC),
            file=sys.stderr,
        )
        return EXIT_FAIL

    per_root = [(d, corpus_test_count(d)) for d in test_dirs]
    corpus = sum(n for _, n in per_root)
    for d, n in per_root:
        print("info: %d test function(s) on disk in %s" % (n, paths.relative_to_root(d, root)))
        # A CONFIGURED ROOT THAT HOLDS NOTHING is the shape the sum hides: the other root carries the total past the floor while this one is empty.
        if n == 0:
            print(
                "%s✗%s %s is listed in testpaths and holds no test functions.\n"
                "  Either the suite was deleted or the path is wrong; the summed floor\n"
                "  below cannot see one root collapse."
                % (RED, NC, paths.relative_to_root(d, root)),
                file=sys.stderr,
            )
            return EXIT_FAIL
    print("info: corpus %d across %d root(s) (floor %d)" % (corpus, len(per_root), MIN_TESTS))

    full_reason = wants_full(argv)
    selection = None
    if full_reason is None:
        explicit = parse_base(argv)
        if explicit is None:
            basis = next_basis(root, utc_now())
        else:
            basis = Basis(
                clean_head(root), base=explicit, chain=read_records(root).chain, claims=False
            )
        if basis.forced is not None:
            selection = pytest_impact.full(basis.forced)
        else:
            selection = pytest_impact.with_files(select_impact(root, basis.base), basis.files)
        print(selection.line())
        if selection.scope != "impact":
            full_reason = "pytest-impact: %s" % selection.reason
    else:
        # CI reads no record: a runner that ever restored one would still judge every test.
        records = Records() if ci_reason() is not None else read_records(root)
        basis = Basis(clean_head(root), chain=records.chain)
    if selection is not None and selection.scope == "impact":
        # First and last line of the run: at the top for a reader who watches it, at the end for one who reads the verdict.
        print(partial_line(selection, basis), flush=True)
        code = run_impact(pytest_bin, root, selection, basis)
        print(partial_line(selection, basis))
        return code
    # Every test runs, so a red one is judged whatever the change was measured from.
    basis = dataclasses.replace(basis, claims=True)

    # T1.6: the parent directory is created here rather than left to pytest's junitxml plugin -- some releases refuse to write into a missing directory, and a gate that will not `mkdir -p` its own output path is a worse failure mode than the run it is judging.
    junit_path = junit_xml_path(root)
    # A literal join, so check:ci-gate-tree-writes resolves it to the `.ci/cache` scratch root; junit_xml_path's selftest pins junit_path under this same directory.
    (root / ".ci" / "cache" / "quality-pytest").mkdir(parents=True, exist_ok=True)
    # A run that writes no junit (a timeout, a crash) emits no finding: a junit left by an earlier run would name its failures as this run's, so the file is removed first.
    (root / ".ci" / "cache" / "quality-pytest" / junit_path.name).unlink(missing_ok=True)
    (
        root / ".ci" / "cache" / "quality-pytest" / pytest_slow_ratchet.phases_path(junit_path).name
    ).unlink(missing_ok=True)
    red_names = pytest_red_names.red_names_path(junit_path)
    (root / ".ci" / "cache" / "quality-pytest" / red_names.name).unlink(missing_ok=True)
    with pytest_red_names.announce(red_names):
        returncode, out = run_pytest(
            pytest_bin,
            root,
            [
                "-n",
                str(jobs()),
                "--dist",
                "loadgroup",
                "--junitxml",
                str(junit_path),
                *phase_args(junit_path),
                *pytest_red_names.red_args(junit_path),
            ],
            timeout_s=whole_corpus_timeout_s(),
        )
    collected, passed = parse_counts(out)
    # pytest exit 4 is a USAGE error: this repo's own ini table is wrong. That is a defect in the tree, not an absent tool, so it is a 1 and never a 77.
    contract_skips = parse_contract_skips(out)
    if contract_skips:
        print(
            "info: %d test(s) skipped under a proxy's declared cannot-run contract" % contract_skips
        )
    problem = verdict(
        corpus=corpus,
        collected=collected,
        passed=passed,
        returncode=returncode,
        contract_skips=contract_skips,
        timeout_s=whole_corpus_timeout_s(),
    )
    if problem:
        print(out, file=sys.stderr)
        print("\n%s✗%s %s" % (RED, NC, problem), file=sys.stderr)
        emit_junit_findings(junit_path)
    if problem or slow_ratchet(junit_path, pytest_bin, root) != 0:
        record_red(
            root,
            basis,
            out=out,
            returncode=returncode,
            collected=collected,
            corpus=corpus,
            min_tests=MIN_TESTS,
            junit=junit_path,
            relpaths=[
                str(f.relative_to(root)) for d in test_dirs for f in sorted(d.glob(TEST_GLOB))
            ],
            whole=True,
            digest=selection.digest if selection is not None else None,
        )
        return EXIT_FAIL
    if runner_env_run(pytest_bin, root, junit_path, basis) != 0:
        return EXIT_FAIL
    write_scope(
        root,
        {
            "pytestScope": "full",
            "reason": full_reason,
            "collected": collected,
            "mapDigest": selection.digest if selection is not None else None,
        },
        basis=basis,
        complete=True,
    )
    print(
        "%s✓%s %d test(s) collected and passed (corpus %d, floor %d)"
        % (GREEN, NC, collected or 0, corpus, MIN_TESTS)
    )
    return EXIT_OK


def run_impact(pytest_bin: str, root: pathlib.Path, selection, basis: Basis | None = None) -> int:
    """Judge an impact selection with the same three floors as a full run, scaled to it: the corpus is the selected files' own test functions, collection must reach it, and floor 1 is `impact_floor` of the smoke files inside it."""
    relpaths = list(selection.files)
    files = [root / rp for rp in relpaths]
    missing = [rp for rp, f in zip(relpaths, files, strict=True) if not f.is_file()]
    if missing:
        print(
            "%s✗%s the impact selection names %s, which is not on disk" % (RED, NC, missing[0]),
            file=sys.stderr,
        )
        return EXIT_FAIL
    corpus = corpus_test_count_files(files)
    smoke_set = set(selection.smoke_files)
    smoke = [root / f for f in relpaths if f in smoke_set]
    floor = impact_floor(corpus_test_count_files(smoke))
    print(
        "info: impact: %d of %d file(s), %d test function(s) on disk (floor %d)"
        % (len(files), selection.total, corpus, floor)
    )
    junit_path = junit_xml_path(root)
    (root / ".ci" / "cache" / "quality-pytest").mkdir(parents=True, exist_ok=True)
    # The same stale-junit rule as the full run: a run that writes no junit emits no finding.
    (root / ".ci" / "cache" / "quality-pytest" / junit_path.name).unlink(missing_ok=True)
    (
        root / ".ci" / "cache" / "quality-pytest" / pytest_slow_ratchet.phases_path(junit_path).name
    ).unlink(missing_ok=True)
    red_names = pytest_red_names.red_names_path(junit_path)
    (root / ".ci" / "cache" / "quality-pytest" / red_names.name).unlink(missing_ok=True)
    with pytest_red_names.announce(red_names):
        returncode, out = run_pytest(
            pytest_bin,
            root,
            [
                "-n",
                str(jobs()),
                "--dist",
                "loadgroup",
                "--junitxml",
                str(junit_path),
                *phase_args(junit_path),
                *pytest_red_names.red_args(junit_path),
                *relpaths,
            ],
            timeout_s=whole_corpus_timeout_s(),
        )
    collected, passed = parse_counts(out)
    contract_skips = parse_contract_skips(out)
    if contract_skips:
        print(
            "info: %d test(s) skipped under a proxy's declared cannot-run contract" % contract_skips
        )
    problem = verdict(
        corpus=corpus,
        collected=collected,
        passed=passed,
        returncode=returncode,
        contract_skips=contract_skips,
        min_tests=floor,
        timeout_s=whole_corpus_timeout_s(),
    )
    if problem:
        print(out, file=sys.stderr)
        print("\n%s✗%s %s" % (RED, NC, problem), file=sys.stderr)
        emit_junit_findings(junit_path)
    if problem or slow_ratchet(junit_path, pytest_bin, root) != 0:
        record_red(
            root,
            basis,
            out=out,
            returncode=returncode,
            collected=collected,
            corpus=corpus,
            min_tests=floor,
            junit=junit_path,
            relpaths=relpaths,
            whole=False,
            digest=selection.digest,
        )
        return EXIT_FAIL
    if runner_env_run(pytest_bin, root, junit_path, basis) != 0:
        return EXIT_FAIL
    write_scope(
        root,
        {
            "pytestScope": "impact",
            "reason": selection.reason,
            "selectedFiles": len(files),
            "totalFiles": selection.total,
            "collected": collected,
            "mapDigest": selection.digest,
        },
        basis=basis,
    )
    print(
        "%s✓%s %d test(s) collected and passed (impact: %d of %d file(s), corpus %d, floor %d)"
        % (GREEN, NC, collected or 0, len(files), selection.total, corpus, floor)
    )
    return EXIT_OK


if __name__ == "__main__":
    from rediacc_ci.quality import gate_args

    # The accepted set IS what `unknown_args` accepts (the same two tuples), so the two cannot drift. `main` keeps its own refusal, with the hint for a named test, for in-process callers; this one runs first on the command line and exits 2, the contract's code.
    gate_args.parse("check_pytest.py", sys.argv[1:], switches=FLAGS_ALONE, valued=FLAGS_WITH_VALUE)
    sys.exit(main(sys.argv[1:]))
