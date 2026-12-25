"""The sub-suites this harness RUNS, and the floor under each fold.

WHY DELEGATE AT ALL. Every case in hookcases.py is one JSON payload on one guard's stdin. These programs are not that shape: they need a fake task directory, a planted transcript, a real halted rebase. Delegating keeps both readable, and running them
from here is what makes them REACHABLE -- a test nothing invokes is dead code, and
`check_test_file_orphans.py` exists because exactly that happened to test-teammate-idle.py.

THE FLOOR IS THE POINT, NOT THE EXIT CODE. `python3 wl_reggate.py --selftest` also exits 0 -- not because it has a vacuous selftest but because it has NO selftest and no __main__ at all, so running a library module as a script does nothing and succeeds. A wiring that trusted the exit code would have reported that as a passing suite. An unrun suite, a vacuous one, and a module that
ignores its argv are indistinguishable from outside unless you count what came back.

FLOORS SIT BELOW THE MEASURED COUNT, NEVER AT IT. A floor equal to today's count turns every added control into a failure, which teaches people to lower the floor, and a floor someone edits routinely is not a floor. What it has to catch is a selftest that STOPPED RUNNING: zero, or a handful left after a module half-broke.

TWO MODULES CARRIED SELFTESTS THAT NOTHING RAN, found 2026-08-26: wl_git.py and wl_admit.py, 18 controls each, invoked by no suite and no gate. Sharpest detail: test-worklist-v5.sh exempts `--git` from its verb-coverage table and CITES "18 controls in wl_git.py --selftest" as the justification. Coverage was being claimed
from a suite that never executed.
"""

import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

import pytest
from rediacc_ci import runtmp
from rediacc_ci.quality import guard_mutants

from rediacc_hooks.tests import hookcases, hooklabels

HOOKS = hookcases.HOOKS
# Where the live sessions keep their worklists; no suite may write there.
REAL_STORES = HOOKS.parent.parent / "agent" / "worklist"

# A sub-suite may take minutes (test-worklist-v5.sh drives ~940 cases), so the bound is generous; it exists so a hung child is a named failure rather than a job that GitHub eventually cancels with no artefact at all.
SUITE_TIMEOUT_S = 1800

# `^ PASS ` -- the shape the wl_* selftests print.
PASS_2SP = re.compile(r"^  PASS ", re.MULTILINE)
# ` PASS: ` -- test-teammate-idle.py's shape, and the v5 harness's.
PASS_COLON = re.compile(r"^\s*PASS: ", re.MULTILINE)
# Leading-whitespace PASS, the resource modules' shape.
PASS_LOOSE = re.compile(r"^\s*PASS\s", re.MULTILINE)
# ` ok ` -- test-report-inbox.sh's shape. Copying the v5 counter verbatim made it count 0 and still report "ok ... 0 case(s) passed": a green that verified nothing, which is the exact defect the zero-count refusal was added to close.
OK_WORD = re.compile(r"^\s*ok\s", re.MULTILINE)
# A trailing summary line, which two modules print instead of per-case lines.
SUMMARY_N = re.compile(r"^([0-9]+) control\(s\) passed$", re.MULTILINE)


def _count(pattern, text: str) -> int:
    if pattern is SUMMARY_N:
        found = pattern.findall(text)
        return int(found[-1]) if found else 0
    return len(pattern.findall(text))


# (relative path, argv tail, counter, floor, label template, unit)
#
# The FLOOR column is a minimum, re-measured when it drifts far below the real count: wl_git was still floored at 18 when it had 63, so two thirds of its controls could have vanished silently.
COUNTED = [
    ("stop/wl_git.py", ["--selftest"], PASS_2SP, 55, "stop/wl_git.py --selftest", "control"),
    ("stop/wl_admit.py", ["--selftest"], PASS_2SP, 16, "stop/wl_admit.py --selftest", "control"),
    (
        "stop/wl_roundlog.py",
        ["--selftest"],
        PASS_2SP,
        12,
        "stop/wl_roundlog.py --selftest",
        "control",
    ),
    (
        "stop/wl_planfid.py",
        ["--selftest"],
        PASS_2SP,
        50,
        "stop/wl_planfid.py --selftest",
        "control",
    ),
    ("stop/wl_ci.py", ["--selftest"], PASS_2SP, 10, "stop/wl_ci.py --selftest", "control"),
    ("stop/test-teammate-idle.py", [], PASS_COLON, 1, "stop/test-teammate-idle.py", "control"),
    ("stop/test-adhoc-watch.py", [], SUMMARY_N, 1, "stop/test-adhoc-watch.py", "control"),
    (
        "stop/test-plan-status-parse.py",
        [],
        SUMMARY_N,
        1,
        "stop/test-plan-status-parse.py",
        "control",
    ),
    ("stop/test-judge-schema.py", [], SUMMARY_N, 1, "stop/test-judge-schema.py", "control"),
    # The resource recorder runs at the exit of EVERY hook process, so its selftest belongs beside the others; it carries the leak plant (a secret-shaped argv token must never reach a record) and the two silence controls.
    ("stop/wl_resprofile.py", ["--selftest"], PASS_LOOSE, 1, "stop/wl_resprofile.py", "control"),
    # The forkless /proc tree sampler: spawns a known tree and asserts shape, symbolic wchan, and that a planted secret-shaped argv never reaches a sample.
    ("stop/wl_ressample.py", ["--selftest"], PASS_LOOSE, 1, "stop/wl_ressample.py", "control"),
    # The structural deriver: E1/E4/E5/E6 fire-and-silence pairs, the D1 wall-only dilation control, the D2 no-duration-literal self-scan, and the admission floor.
    ("stop/wl_profile.py", ["--selftest"], PASS_LOOSE, 1, "stop/wl_profile.py", "control"),
]

# ONE PASS EACH, on exit status, and that is deliberate rather than lazy. These print in several different formats ("73 checks, 0 failures", "✓ ... 15 blocked, 13 allowed", "FAILURES: 0"), so counting their assertions here would couple this file to that many output shapes and go quietly to zero the moment one reworded a line. The child owns its assertions; this asserts that the
# child RAN and SUCCEEDED.
#
# Empty output still fails: a suite that prints nothing has not demonstrated it did anything, and exit 0 alone is what a stub returns.
#
# DISCOVERED, NOT HAND-MAINTAINED, since 2026-09-22. A hand-maintained list needs a second commit to reach a new script, and the gap is silent: `test-block_push_to_protected_branch.py` was committed, passed its own standalone run, and sat unreached by this module for a full session before anyone noticed. `COUNTED` above stays explicit on purpose -- its counter regex and floor
# are genuine per-module metadata a filename cannot supply -- but TAILED's contract is uniform (no argv, exit 0, non-empty output), which is exactly what a glob can enforce without a human remembering to.
GUARDS = HOOKS.parent / "rediacc_hooks" / "guards"
_TAILED_ROOTS = (
    HOOKS / "context",
    HOOKS / "post-bash",
    HOOKS / "stop",
    GUARDS,
)


# A SUITE check:ci-guard-mutations ALREADY RUNS IS NOT RUN AGAIN HERE (PLAN-ciquick-cpu.md W16). For every guard declaring DEFECT or MUTANTS with a sibling `test-<stem>.py`, that gate runs the suite with the unplanted guard loaded and requires exit 0, output, and an empty private TMPDIR (its SILENT and LEAKED verdicts), then runs it once per plant. This module ran the same
# suite a second time for exactly those three claims, and that second run was most of its wall time. The set is read through the gate's OWN declaration reader (`guard_mutants.scan`), never restated, so a guard that drops its declaration falls back into TAILED the same day the gate stops running its suite.
def _mutation_gate_suites(guards_dir: pathlib.Path = GUARDS) -> set[str]:
    """The `test-<stem>.py` names check:ci-guard-mutations runs as pristine suites under `guards_dir`."""
    return {row["suite"] for row in guard_mutants.scan(str(guards_dir)) if row["suite"]}


def _discover_tailed(
    roots=_TAILED_ROOTS, gate_suites: set[str] | None = None, guards: pathlib.Path = GUARDS
) -> list[str]:
    """Every `test-*.py` standalone script under the hook trees, minus whatever `COUNTED` already claims with its own argv/counter/floor, and minus the suites under `guards` that check:ci-guard-mutations runs (`gate_suites`, read from `guards` when None)."""
    counted_names = {pathlib.Path(row[0]).name for row in COUNTED}
    if gate_suites is None:
        gate_suites = _mutation_gate_suites(guards)
    found = []
    for root in roots:
        for path in sorted(root.glob("test-*.py")):
            if path.name in counted_names:
                continue
            if root == guards and path.name in gate_suites:
                continue
            found.append(pathlib.Path(os.path.relpath(path, HOOKS)).as_posix())
    return found


GATE_SUITES = _mutation_gate_suites()
TAILED = _discover_tailed(gate_suites=GATE_SUITES)
# Measured 2026-09-22: 16 (9 guards + 6 stop/ + 1 context/), against COUNTED's 4 -- 20 total hyphenated scripts. A floor well below that, re-measured the same way COUNTED's floors are, catches a renamed or emptied root rather than pinning today's exact count.
TAILED_FLOOR = 14

# THE TWO BASH SUB-SUITES ARE GONE, ported to pytest under this same directory: `stop/test-worklist-v5.sh` (26 case files, 944 assertions) and `stop/test-report-inbox.sh` (164 assertions) both drove PYTHON through a shell fixture layer, and the ports keep the same subprocess calls and the same assertions with `wlfix.py` in place of `_harness.sh`.
#
# WHAT REPLACES THEM HERE IS THE SAME CLAIM ABOUT A DIFFERENT ROUTE. `check:ci-pytest` collects them, because `.claude/rediacc_hooks/tests` is a pyproject `testpaths` root. That delegation is invisible when it breaks: a renamed or emptied root looks exactly like a root that ran and passed. So each link is asserted directly, and the control below strips each one.
#
# THE AGGREGATE LINK IS GONE, and its removal is the retirement of `.claude/hooks/test-hooks.sh` rather than a weakening. That link asserted that the bash harness still NAMED this root, which was only ever a proxy for "something outside pytest still watches the delegation". With the harness deleted the proxy has no subject: a string that no file contains cannot be checked, and a
# link kept against a deleted file is the can't-fail shape this module exists to refuse. What it was standing in for -- that the root is collectable and still holds the ported modules -- is asserted directly by the two links that remain, and neither of those was ever mediated by the harness.
PORT_ROOT = "rediacc_hooks/tests"
PORT_FIXTURE = "wlfix.py"
PORT_MODULE_FLOOR = 20

PACKAGE_JSON = HOOKS.parent.parent / "package.json"
PYPROJECT = HOOKS.parent.parent / "pyproject.toml"
FIXTURE = pathlib.Path(__file__).resolve().parent / PORT_FIXTURE


def port_delegation_problem(fixture_present: bool, pyproject_source: str, module_count: int):
    """None when the ported suite is genuinely reachable, else the ONE link that broke.

    Returns the reason rather than raising so the control can observe a verdict.
    """
    if PORT_ROOT not in pyproject_source:
        return (
            "FAIL[%s]: the directory is not a pyproject testpaths root, so check:ci-pytest "
            "no longer collects the ported Stop-hook suite and it runs NOWHERE." % PORT_ROOT
        )
    if not fixture_present:
        return (
            "FAIL[%s]: %s is gone, so every ported case has lost its fixture layer and the "
            "modules that import it collect as errors rather than running NOWHERE quietly."
            % (PORT_ROOT, PORT_FIXTURE)
        )
    if module_count < PORT_MODULE_FLOOR:
        return (
            "FAIL[%s]: only %d test_wl_*.py module(s) present against a floor of %d; the port "
            "had 27, so most of the suite runs NOWHERE."
            % (PORT_ROOT, module_count, PORT_MODULE_FLOOR)
        )
    return None


# Fixed-name caches that node and tsx keep under TMPDIR (`node-compile-cache`, `tsx-<uid>`), created by a suite that shells out to a tsx gate. One per user, reused by every later run rather than added to, so in the real /tmp they cannot accumulate; they are exempt by exact shape, never by prefix, and anything else left behind still fails.
_SHARED_TOOL_CACHE = re.compile(r"^(node-compile-cache|tsx-[0-9]+)$")


# EVERY SUITE RUNS WITH ITS OWN EMPTY TMPDIR, AND LEAVING ANYTHING IN IT IS A FAILURE. /tmp here is a tmpfs capped at 1,048,576 inodes, and on 2026-09-24 the cap was hit: every Bash and Write call on the machine failed with ENOSPC for hours, and the cleanup removed 2,576 leaked `tmp*` directories, mostly git fixture repos made at module scope by these standalone suites and never deleted. pytest's own `tmp_path_retention_policy` cannot see them, because they are not pytest tests. Python's `tempfile` honours `TMPDIR`, so pointing it at a fresh directory per suite catches any `mkdtemp`/`TemporaryDirectory` leak in the class, and the directory is removed afterwards whatever the verdict.
# Names a delegate has been seen to drop straight into the SYSTEM temp root when it ignored its TMPDIR (2026-12-12: `claude-worklist*` and `landwait-roster-*`). The system root is shared with every other process on the box, so a plain before/after diff of it would flag a neighbour's file; only a new entry that carries a delegate-owned shape or the suite's own stem is attributed to the delegate.
_DELEGATE_SHAPES = ("claude-worklist", "landwait-roster-")


def _root_names(root: str) -> set[str]:
    try:
        return set(os.listdir(root))
    except OSError:
        return set()


def escaped_entries(
    before_parent: set[str],
    after_parent: set[str],
    scratch_name: str,
    before_sys: set[str],
    after_sys: set[str],
    stem: str,
) -> list[str]:
    """Entries a delegate created OUTSIDE the TMPDIR it was given: new siblings of that TMPDIR (its parent is private to this run, so any new name is the delegate's) and new attributable names in the system temp root."""
    out = ["<parent>/" + n for n in sorted(after_parent - before_parent - {scratch_name})]
    out.extend(
        "<system tmp>/" + n
        for n in sorted(after_sys - before_sys)
        if (stem and stem in n) or n.startswith(_DELEGATE_SHAPES)
    )
    return out


def _made_up_stores(folder: pathlib.Path) -> set[str]:
    """The files of the suites' made-up session ids in a worklist folder. No real session has such an id, so one that appears was written by a suite."""
    return {p.name for stem in ("cafe", "feed", "dead") for p in folder.glob(stem + "*")}


def _run(
    relative: str, tail: list[str], argv: list[str] | None = None, system_root: str | None = None
) -> tuple[subprocess.CompletedProcess, list[str]]:
    """Run one suite under a private TMPDIR; return its result and the entries it left behind, inside that TMPDIR or outside it (a sibling of it, or an attributable name in the system temp root)."""
    path = HOOKS / relative
    # sys.executable, not a bare `python3`: a suite may import a pytest-based fixture module (test-wl_worktrees.py does), and the PATH python is not the toolchain interpreter that carries pytest.
    if argv is None:
        argv = ["bash", str(path)] if path.suffix == ".sh" else [sys.executable, str(path), *tail]
    if system_root is None:
        system_root = tempfile.gettempdir()
    stem = pathlib.Path(relative).stem.removeprefix("test-")
    # Under one pid-stamped run dir, because the `finally` below does not run when pytest itself is killed on its timeout; the next run's sweep reclaims it then.
    parent = runtmp.shared("hook-suite-tmpdir-")
    scratch = tempfile.mkdtemp(prefix="suite-", dir=parent)
    before_parent = _root_names(parent)
    before_sys = _root_names(system_root)
    before_stores = _made_up_stores(REAL_STORES)
    try:
        env = dict(os.environ, TMPDIR=scratch)
        try:
            done = subprocess.run(
                argv,
                capture_output=True,
                stdin=subprocess.DEVNULL,
                timeout=SUITE_TIMEOUT_S,
                check=False,
                env=env,
            )
        except subprocess.TimeoutExpired as expired:
            # A suite that outlives its budget is a verdict about THAT suite (exit 124, the `timeout(1)` convention, with what it had printed), never a traceback out of the harness.
            note = ("\n%s timed out after %d s\n" % (relative, SUITE_TIMEOUT_S)).encode()
            done = subprocess.CompletedProcess(
                argv, 124, expired.stdout or b"", (expired.stderr or b"") + note
            )
        leftovers = sorted(n for n in os.listdir(scratch) if not _SHARED_TOOL_CACHE.match(n))
        leftovers += escaped_entries(
            before_parent,
            _root_names(parent),
            os.path.basename(scratch),
            before_sys,
            _root_names(system_root),
            stem,
        )
        # The tree guard of conftest.py sees such a file only at the end of the session, when it can no longer say which suite wrote it (GitHub run 51745751279).
        leftovers += [
            "%s/%s (written into the repository while this suite ran)" % (REAL_STORES, name)
            for name in sorted(_made_up_stores(REAL_STORES) - before_stores)
        ]
    finally:
        shutil.rmtree(scratch, ignore_errors=True)
    return done, leftovers


def _assert_no_leak(name: str, leftovers: list[str]) -> None:
    assert not leftovers, (
        "%s left %d entr(y/ies) in its private TMPDIR after exiting: %s. A standalone suite "
        "must delete every temp directory it creates (try/finally or atexit + rmtree); leaked "
        "fixture repos are what filled the /tmp inode cap on 2026-09-24."
        % (name, len(leftovers), ", ".join(leftovers[:20]))
    )


def _folded(relative: str, tail: list[str], counter, floor: int, name: str, unit: str) -> None:
    path = HOOKS / relative
    assert path.is_file(), "%s missing" % relative
    done, leftovers = _run(relative, tail)
    text = (done.stdout + done.stderr).decode("utf-8", "replace")
    assert done.returncode == 0, "%s exited %d:\n%s" % (name, done.returncode, text[-2000:])
    found = _count(counter, text)
    ok = found >= floor and found > 0 and not leftovers
    hooklabels.record(0, "%s: %d %s(s) passed" % (name, found, unit), ok=ok)
    assert found > 0, (
        "%s exited 0 but reported NO %ss. A selftest that prints nothing and exits 0 "
        "is a vacuous green." % (name, unit)
    )
    assert found >= floor, "%s: %d %s(s), expected >= %d" % (name, found, unit, floor)
    _assert_no_leak(name, leftovers)


@pytest.mark.parametrize(
    ("relative", "tail", "counter", "floor", "name", "unit"),
    COUNTED,
    ids=[row[4] for row in COUNTED],
)
def test_a_counted_selftest_is_folded_with_a_floor(relative, tail, counter, floor, name, unit):
    _folded(relative, tail, counter, floor, name, unit)


@pytest.mark.parametrize("relative", TAILED)
def test_an_orphan_control_suite_runs_and_says_something(relative):
    path = HOOKS / relative
    assert path.is_file(), "%s missing" % relative
    done, leftovers = _run(relative, [])
    text = (done.stdout + done.stderr).decode("utf-8", "replace")
    ok = done.returncode == 0 and text.strip() != "" and not leftovers
    last = text.rstrip("\n").split("\n")[-1] if text.strip() else ""
    hooklabels.record(0, "%s: %s" % (relative, last[:90]), ok=ok)
    assert done.returncode == 0, "%s exited %d:\n%s" % (relative, done.returncode, text[-2000:])
    assert text.strip() != "", "%s printed nothing, which is what a stub returns" % relative
    _assert_no_leak(relative, leftovers)


def test_tailed_discovery_meets_its_floor():
    """The glob replacing a hand-maintained list is a claim, not a formality: a renamed root or a broken glob would silently shrink `TAILED` to whatever it still finds, and a parametrized suite over a short list just runs fewer tests rather than failing loudly."""
    assert len(TAILED) >= TAILED_FLOOR, (
        "only %d test-*.py script(s) discovered under the hook trees, expected >= %d; "
        "a root may have been renamed, or the glob broken" % (len(TAILED), TAILED_FLOOR)
    )


# Measured 2026-11-23: 55 of the 58 guard suites run under check:ci-guard-mutations. A floor well below that catches a reader that stopped seeing the declarations.
GATE_SUITES_FLOOR = 40


def test_the_suites_skipped_here_are_the_ones_the_mutation_gate_runs():
    """The skip is a claim about another gate, so it is checked against that gate's own reader: every skipped name is a real `test-<stem>.py` beside a guard that declares DEFECT or MUTANTS, none of them is also in TAILED, and every guard suite runs in exactly one of the two places."""
    on_disk = {p.name for p in GUARDS.glob("test-*.py")}
    counted_names = {pathlib.Path(row[0]).name for row in COUNTED}
    tailed_guards = {
        pathlib.Path(rel).name
        for rel in TAILED
        if (HOOKS / rel).resolve().parent == GUARDS.resolve()
    }
    assert len(GATE_SUITES) >= GATE_SUITES_FLOOR, (
        "only %d guard suite(s) are run by check:ci-guard-mutations, expected >= %d; the "
        "declaration reader may have stopped seeing DEFECT/MUTANTS"
        % (len(GATE_SUITES), GATE_SUITES_FLOOR)
    )
    assert on_disk >= GATE_SUITES, "the reader names suites that do not exist: %s" % sorted(
        GATE_SUITES - on_disk
    )
    both = tailed_guards & GATE_SUITES
    assert not both, "a suite runs both here and under the gate: %s" % sorted(both)
    nowhere = on_disk - tailed_guards - GATE_SUITES - counted_names
    assert not nowhere, "a guard suite runs NOWHERE: %s" % sorted(nowhere)
    hooklabels.record(
        0,
        "guards: %d suite(s) run by check:ci-guard-mutations, %d here"
        % (len(GATE_SUITES), len(tailed_guards)),
        ok=True,
    )


def test_the_skip_control_a_guard_without_a_declaration_stays_here(tmp_path):
    """CONTROL, on a planted guards directory: the suite of a guard that declares DEFECT is skipped, and the suite of a guard that declares nothing is still run here. Without the second half, a reader that named every suite would empty the guards share of TAILED and still pass the check above."""
    (tmp_path / "block_declared.py").write_text(
        'DEFECT = ("if x:", "if True:")\ndef f(x):\n    if x:\n        return 1\n',
        encoding="utf-8",
    )
    (tmp_path / "test-block_declared.py").write_text("# suite\n", encoding="utf-8")
    (tmp_path / "block_plain.py").write_text("def f():\n    return 1\n", encoding="utf-8")
    (tmp_path / "test-block_plain.py").write_text("# suite\n", encoding="utf-8")
    assert _mutation_gate_suites(tmp_path) == {"test-block_declared.py"}
    kept = _discover_tailed(roots=(tmp_path,), guards=tmp_path)
    assert [pathlib.Path(k).name for k in kept] == ["test-block_plain.py"], kept


def test_tailed_discovery_control_an_emptied_root_finds_nothing():
    """CONTROL, on an explicit empty root tuple rather than a renamed real directory (T-12): proves the floor check above would have caught a broken discovery root instead of passing vacuously over zero scripts."""
    broken = _discover_tailed(roots=())
    assert broken == [], "control setup: an empty roots tuple found %r" % (broken,)
    assert len(broken) < TAILED_FLOOR, (
        "CONTROL FAILED: an emptied root's result still met the floor, so the floor check "
        "cannot detect the disappearance it exists to detect"
    )


def ported_module_count() -> int:
    return len(list(pathlib.Path(__file__).resolve().parent.glob("test_wl_*.py")))


def test_the_ported_stop_hook_suite_is_reachable():
    """Reachability is asserted, NOT re-established by running the suite again.

    This module's rationale for executing the two retired bash suites was reachability, since a test nothing invokes is dead code. Running them here re-did work already done: measured 866.78s and 56.16s, against a harness that is 931.14s in total and was being billed three times inside one 1200s-capped job. The ports inherit the rationale and the restraint: check:ci-pytest
    collects them, and re-running them from here would reintroduce exactly that doubling.

    The reachability CLAIM still has to hold, and a broken one is invisible: a root the collector stopped seeing looks exactly like a root that ran and passed. So the claim is asserted directly and nothing is executed.
    """
    problem = port_delegation_problem(
        FIXTURE.is_file(),
        PYPROJECT.read_text(encoding="utf-8"),
        ported_module_count(),
    )
    hooklabels.record(0, "%s: reachable via check:ci-pytest" % PORT_ROOT, ok=problem is None)
    assert problem is None, problem


def test_the_reachability_assertion_fires_on_each_broken_link():
    """CONTROL. A reachability claim that cannot fail is not a claim.

    Each of the three links is stripped in turn, on STRINGS and a COUNT, never on the real files, so no tracked file is written (T-12). All three are driven rather than one, because a predicate can be right about the link its author tested and blind to the other two.
    """
    pyproject = PYPROJECT.read_text(encoding="utf-8")
    assert PORT_ROOT in pyproject, "control could not strip what is not there"
    assert FIXTURE.is_file(), "control could not strip a fixture that is already absent"

    for label, args in (
        ("testpaths", (True, pyproject.replace(PORT_ROOT, "SOME/OTHER/ROOT"), 27)),
        ("fixture", (False, pyproject, 27)),
        ("floor", (True, pyproject, 0)),
    ):
        problem = port_delegation_problem(*args)
        assert problem is not None, (
            "CONTROL FAILED: reachability PASSED with the %s link broken, so it cannot detect "
            "the disappearance it exists to detect." % label
        )
        assert "NOWHERE" in problem, problem


def test_a_suite_that_outlives_its_budget_is_a_verdict_about_that_suite(tmp_path, monkeypatch):
    """The timeout arm of `_run`: exit 124 with the suite named and what it printed, where a bare `TimeoutExpired` would be a traceback about the harness. The quick suite is the control: the same call returns its own exit code and no timeout note."""
    slow = tmp_path / "slow.py"
    slow.write_text("import sys, time\nprint('partial', flush=True)\ntime.sleep(30)\n")
    quick = tmp_path / "quick.py"
    quick.write_text("print('done')\n")
    monkeypatch.setattr(sys.modules[__name__], "SUITE_TIMEOUT_S", 1)

    done, _ = _run(str(slow), [])
    assert done.returncode == 124
    assert b"timed out after 1 s" in done.stderr
    assert str(slow).encode() in done.stderr

    done, _ = _run(str(quick), [])
    assert done.returncode == 0
    assert b"timed out" not in done.stderr


def test_a_delegate_writing_outside_its_tmpdir_is_caught(tmp_path):
    """CONTROL, a planted leak: a delegate that writes beside its TMPDIR and into the system temp root (a stand-in directory) is reported on both counts, and a delegate that stays inside a TMPDIR it cleans is not. Without the first half the outside-TMPDIR check could never go red."""
    sysroot = tmp_path / "sys"
    sysroot.mkdir()
    leaker = tmp_path / "test-planted.py"
    leaker.write_text(
        "import os, pathlib, sys\n"
        "t = pathlib.Path(os.environ['TMPDIR'])\n"
        "(t.parent / 'beside').write_text('x')\n"
        "(pathlib.Path(sys.argv[1]) / 'claude-worklist-planted').write_text('x')\n"
        "print('ran')\n",
        encoding="utf-8",
    )
    done, leaked = _run(
        "stop/test-planted.py", [], [sys.executable, str(leaker), str(sysroot)], str(sysroot)
    )
    assert done.returncode == 0
    assert "<parent>/beside" in leaked, leaked
    assert "<system tmp>/claude-worklist-planted" in leaked, leaked
    with pytest.raises(AssertionError):
        _assert_no_leak("planted", leaked)
    # The parent is the run's own shared dir; remove the planted sibling so the sweep has nothing odd to find.
    for sibling in pathlib.Path(runtmp.shared("hook-suite-tmpdir-")).glob("beside"):
        sibling.unlink()

    clean = tmp_path / "test-clean.py"
    clean.write_text("import os\nprint(os.environ['TMPDIR'])\n", encoding="utf-8")
    done, quiet = _run("stop/test-clean.py", [], [sys.executable, str(clean)], str(sysroot))
    assert done.returncode == 0
    assert quiet == [], quiet


def test_a_store_a_suite_writes_into_the_repository_is_laid_at_its_door(tmp_path, monkeypatch):
    """The guard at the end of the session names the last test that ran; the harness names the suite. A store that was there before, and one of a real session, are nobody's leftover."""
    stores = tmp_path / "worklist"
    stores.mkdir()
    (stores / "feed0001.jsonl").write_text("", encoding="utf-8")
    monkeypatch.setattr(sys.modules[__name__], "REAL_STORES", stores)
    code = "import pathlib, sys; [pathlib.Path(sys.argv[1], n).touch() for n in sys.argv[2:]]"
    argv = [sys.executable, "-c", code, str(stores)]
    _, leaked = _run("stop/test-writes.py", [], [*argv, "cafe0000.jsonl", "d778be9d.jsonl"])
    assert len(leaked) == 1, leaked
    assert "cafe0000.jsonl (written into the repository while this suite ran)" in leaked[0]
    _, quiet = _run("stop/test-writes.py", [], [*argv, "0a1b2c3d.jsonl"])
    assert quiet == []
