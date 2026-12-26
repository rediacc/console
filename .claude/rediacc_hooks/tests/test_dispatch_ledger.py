"""The guard fire and cost ledger `dispatch.run_chain` appends (agent/plans/PLAN-tooling-code-reduction.md CR7).

Fake chains drive the shape: a refusal names its stem, an allow carries `refused_by: null`, a slow guard is listed under `slow`, and a raising guard is recorded as crashed while the chain keeps running. Two real-chain cases prove the same on the shipped pre-bash guards, and `main` is driven to prove the entry point really hands a ledger path, because a ledger only `run_chain` knows how to write and nothing asks it to is the vacuous green this file exists to refuse.

THE BUDGETS (#1198cd5a). In a blob:none partial clone, `git cat-file --batch-check` over 2,093 review-record shas lazily fetched each of the 595 missing ones from the promisor remote (about 0.8 s apiece); the dispatcher was killed at lifecycle's 120 s with no row here, and every guard behind the slow one never ran. The second half of this file pins the three layers that end it, each with a control showing the fixture really provokes what the layer stops: `hookio.run` (a deadline on every hook child, read as a failed command), the child-env floor GIT_NO_LAZY_FETCH=1, and the per-guard budget in `run_chain` (an overrun is named, listed under `timed_out`, and the chain goes on, except for a guard declaring ON_TIMEOUT = "closed", whose overrun refuses).
"""

import ast
import contextlib
import importlib
import io
import json
import os
import pathlib
import signal
import statistics
import subprocess
import time
import types

import pytest

from rediacc_hooks import commit_policy, dispatch, guards, hookio, lifecycle
from rediacc_hooks.guards import block_session_kill as SESSION_KILL
from rediacc_hooks.guards import block_unproven_bulk_transform as BULK

SESSION = "0123abcd-test-session"


def payload(command="ls", session=SESSION):
    return json.dumps(
        {"session_id": session, "tool_name": "Bash", "tool_input": {"command": command}}
    )


def fake(name, rc=0, say="", sleep_ms=0, raises=False):
    module = types.ModuleType("rediacc_hooks.guards.%s" % name)

    def run(event):
        if sleep_ms:
            time.sleep(sleep_ms / 1000.0)
        if raises:
            raise RuntimeError("planted crash in %s" % name)
        if say:
            event.say(say)
        return rc

    module.__dict__["run"] = run
    return module


@pytest.fixture
def chain(monkeypatch):
    """Install a fake chain; returns the setter."""

    def install(*modules):
        monkeypatch.setattr(dispatch.guards, "by_chain", lambda _chain: list(modules))

    return install


def rows(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def test_refusal_names_the_refusing_stem(chain, tmp_path):
    ledger = tmp_path / "ledger.jsonl"
    chain(fake("guard_allow"), fake("guard_refuse", rc=2), fake("guard_behind", say="ran"))
    rc, out, _err = dispatch.run_chain("pre-bash", payload(), ledger=ledger)
    assert rc == 2
    assert "ran" not in out, "a guard behind the refusal ran"
    (row,) = rows(ledger)
    assert row["refused_by"] == "guard_refuse"
    assert row["rc"] == 2
    assert row["chain"] == "pre-bash"
    assert row["session"] == SESSION
    assert row["crashed"] == []
    assert isinstance(row["ms"], float)
    assert row["ts"].endswith("Z")


def test_allow_records_refused_by_null(chain, tmp_path):
    ledger = tmp_path / "ledger.jsonl"
    chain(fake("guard_a"), fake("guard_b"))
    rc, _out, _err = dispatch.run_chain("pre-bash", payload(), ledger=ledger)
    assert rc == 0
    (row,) = rows(ledger)
    assert row["refused_by"] is None
    assert row["rc"] == 0
    assert row["slow"] == []


def test_slow_guard_is_listed_and_fast_guard_is_not(chain, tmp_path):
    ledger = tmp_path / "ledger.jsonl"
    chain(fake("guard_fast"), fake("guard_slow", sleep_ms=dispatch.SLOW_MS + 15))
    dispatch.run_chain("pre-bash", payload(), ledger=ledger)
    (row,) = rows(ledger)
    assert [stem for stem, _ms in row["slow"]] == ["guard_slow"]
    assert row["slow"][0][1] > dispatch.SLOW_MS


def test_control_raising_guard_is_crashed_and_does_not_block(chain, tmp_path):
    ledger = tmp_path / "ledger.jsonl"
    chain(fake("guard_crash", raises=True), fake("guard_after", say="after ran"))
    rc, out, err = dispatch.run_chain("pre-bash", payload(), ledger=ledger)
    assert rc == 1, "a crash must exit 1, never 2: it decided nothing"
    assert "after ran" in out, "the guard behind the crash did not run"
    assert "HOOK GUARD CRASHED" in err
    (row,) = rows(ledger)
    assert row["crashed"] == ["guard_crash"]
    assert row["refused_by"] is None
    assert row["rc"] == 1


def test_empty_chain_is_recorded_as_a_refusal(chain, tmp_path):
    ledger = tmp_path / "ledger.jsonl"
    chain()
    rc, _out, err = dispatch.run_chain("pre-bash", payload(), ledger=ledger)
    assert rc == hookio.DENY
    assert "ZERO guards" in err
    (row,) = rows(ledger)
    assert row["rc"] == hookio.DENY
    assert row["refused_by"] is None


def test_no_ledger_records_nothing(chain, monkeypatch):
    """The differential and every in-process caller pass no ledger, and must not reach `ledger_path`."""
    monkeypatch.setattr(
        dispatch, "ledger_path", lambda: pytest.fail("run_chain resolved the ledger")
    )
    chain(fake("guard_a", rc=2))
    assert dispatch.run_chain("pre-bash", payload())[0] == 2


def test_unwritable_ledger_keeps_the_chain_answer(chain, tmp_path):
    blocker = tmp_path / "a-file"
    blocker.write_text("not a directory", encoding="utf-8")
    chain(fake("guard_refuse", rc=2, say="refused"))
    rc, out, err = dispatch.run_chain("pre-bash", payload(), ledger=blocker / "ledger.jsonl")
    assert rc == 2
    assert out == "refused\n"
    assert "hook ledger: append to" in err


def test_main_hands_the_ledger_path(chain, tmp_path, monkeypatch):
    ledger = tmp_path / "nested" / "chains.jsonl"
    monkeypatch.setattr(dispatch, "ledger_path", lambda: ledger)
    monkeypatch.setattr("sys.stdin", io.StringIO(payload()))
    chain(fake("guard_refuse", rc=2))
    assert dispatch.main(["--chain", "pre-bash"]) == 2
    (row,) = rows(ledger)
    assert row["refused_by"] == "guard_refuse"


def test_default_ledger_is_under_the_gitignored_cache():
    path = dispatch.ledger_path()
    assert path == hookio.repo_root().joinpath(".ci", "cache", "hook-ledger", "chains.jsonl")


def test_real_chain_refusal_names_a_real_guard(tmp_path):
    ledger = tmp_path / "ledger.jsonl"
    rc, _out, _err = dispatch.run_chain(
        "pre-bash", payload("git commit --amend -m x"), ledger=ledger
    )
    assert rc == 2, "the planted amend was not refused; the control is broken, not the ledger"
    (row,) = rows(ledger)
    # WHICH guard refuses first is the chain's order, not this test's business; that the stem is a shipped guard that refuses the same payload on its own is.
    stem = row["refused_by"]
    assert stem in guards.stems()
    assert dispatch.run_one(stem, payload("git commit --amend -m x"))[0] == 2


def test_real_chain_allow(tmp_path):
    ledger = tmp_path / "ledger.jsonl"
    rc, _out, _err = dispatch.run_chain("pre-bash", payload("ls"), ledger=ledger)
    assert rc == 0
    (row,) = rows(ledger)
    assert row["refused_by"] is None


def test_append_costs_under_one_millisecond(tmp_path):
    """The selftest the plan asks for: the median of 200 appends, so one slow disk flush does not flake it."""
    ledger = tmp_path / "ledger.jsonl"
    record = {
        "chain": "pre-bash",
        "refused_by": None,
        "rc": 0,
        "ms": 12.5,
        "slow": [["block_example", 25.0]],
        "crashed": [],
        "session": SESSION,
        "ts": "2026-11-23T00:00:00Z",
    }
    dispatch.append_ledger(ledger, record)
    costs = []
    for _ in range(200):
        t0 = time.perf_counter()
        dispatch.append_ledger(ledger, record)
        costs.append((time.perf_counter() - t0) * 1000)
    assert len(rows(ledger)) == 201
    median = statistics.median(costs)
    assert median < 1.0, "median append took %.3f ms" % median


def test_a_short_write_is_an_oserror_not_a_truncated_row(tmp_path, monkeypatch):
    """Review 158d0384.1: os.write returning fewer bytes than the line must raise, so `_record` names it on stderr."""
    ledger = tmp_path / "ledger.jsonl"
    real = os.write
    monkeypatch.setattr(os, "write", lambda fd, data: real(fd, data[:5]))
    with pytest.raises(OSError, match="short write"):
        dispatch.append_ledger(ledger, {"chain": "pre-bash"})
    # CONTROL: an honest write appends the whole row.
    monkeypatch.setattr(os, "write", real)
    fresh = tmp_path / "fresh.jsonl"
    dispatch.append_ledger(fresh, {"chain": "pre-bash"})
    assert rows(fresh) == [{"chain": "pre-bash"}]


# =========================================================================== the budgets (#1198cd5a) ===========================================================================


def fake_git(tmp_path, body):
    """A `git` on a fresh PATH directory that runs `body` (sh); returns the PATH to use."""
    bindir = tmp_path / "bin"
    bindir.mkdir(exist_ok=True)
    script = bindir / "git"
    script.write_text("#!/bin/sh\n" + body + "\n", encoding="utf-8")
    script.chmod(0o755)
    return "%s%s%s" % (bindir, os.pathsep, os.environ.get("PATH", ""))


# --------------------------------------------------------------------------- hookio.run: the deadline ---------------------------------------------------------------------------


def test_a_hanging_child_is_cut_off_and_reads_as_a_failed_command(tmp_path, monkeypatch):
    monkeypatch.setenv("PATH", fake_git(tmp_path, "sleep 30"))
    t0 = time.monotonic()
    done = hookio.run(["git", "status"], capture_output=True, text=True, timeout=0.5)
    took = time.monotonic() - t0
    assert done.returncode == hookio.TIMED_OUT_RC
    assert done.stdout == ""
    assert "timed out after 0.5s" in done.stderr
    assert took < 5, "the deadline did not cut the child off (%.1fs)" % took


def test_the_timeout_answer_keeps_the_callers_output_type(tmp_path, monkeypatch):
    monkeypatch.setenv("PATH", fake_git(tmp_path, "sleep 30"))
    done = hookio.run(["git", "status"], capture_output=True, timeout=0.3)
    assert done.stdout == b""
    assert isinstance(done.stderr, bytes)
    assert hookio.run_out(["git", "status"], timeout=0.3) == ""
    assert hookio.run_out(["git", "status"], want_rc=True, timeout=0.3) is None
    assert hookio.run_rc(["git", "status"], timeout=0.3) == hookio.TIMED_OUT_RC


def test_check_true_keeps_subprocess_contract_and_raises(tmp_path, monkeypatch):
    monkeypatch.setenv("PATH", fake_git(tmp_path, "sleep 30"))
    with pytest.raises(subprocess.TimeoutExpired):
        hookio.run(["git", "status"], capture_output=True, check=True, timeout=0.3)


def test_control_the_fake_git_answers_when_it_does_not_hang(tmp_path, monkeypatch):
    """Without this, the three tests above could pass on a fake that never ran at all."""
    monkeypatch.setenv("PATH", fake_git(tmp_path, "echo answered"))
    assert hookio.run_out(["git", "status"], timeout=5) == "answered"


# --------------------------------------------------------------------------- the child-env floor ---------------------------------------------------------------------------

PRINT_FLOOR = 'echo "${GIT_NO_LAZY_FETCH-unset} ${GIT_TERMINAL_PROMPT-unset}"'


def test_every_child_gets_the_floor(tmp_path, monkeypatch):
    monkeypatch.setenv("PATH", fake_git(tmp_path, PRINT_FLOOR))
    monkeypatch.delenv("GIT_NO_LAZY_FETCH", raising=False)
    monkeypatch.delenv("GIT_TERMINAL_PROMPT", raising=False)
    assert hookio.run_out(["git", "x"]) == "1 0"
    # An explicit env is floored too, not replaced by it.
    assert hookio.run_out(["git", "x"], env={"PATH": os.environ["PATH"]}) == "1 0"


def test_a_caller_value_wins_and_lazy_fetch_switches_it_back_on(tmp_path, monkeypatch):
    monkeypatch.setenv("PATH", fake_git(tmp_path, PRINT_FLOOR))
    monkeypatch.setenv("GIT_TERMINAL_PROMPT", "1")
    monkeypatch.delenv("GIT_NO_LAZY_FETCH", raising=False)
    assert hookio.run_out(["git", "x"]) == "1 1"
    assert hookio.run_out(["git", "x"], lazy_fetch=True) == "0 1"


def test_a_historical_blob_read_through_commit_policy_may_still_fetch(tmp_path, monkeypatch):
    """`commit_policy.git(lazy=True)` is the way back for `show <rev>:<path>` under the runners' floor."""
    monkeypatch.setenv("PATH", fake_git(tmp_path, PRINT_FLOOR))
    monkeypatch.setenv("GIT_NO_LAZY_FETCH", "1")
    monkeypatch.setenv("GIT_TERMINAL_PROMPT", "0")
    assert commit_policy.git(["show", "x:y"]) == "1 0"
    assert commit_policy.git(["show", "x:y"], lazy=True) == "0 0"
    assert commit_policy.git(["show", "x:y"], foreign=True, lazy=True) == "0 0"


def test_lifecycle_carries_the_same_floor_as_hookio():
    """lifecycle cannot import the guard package, so it spells the floor; the two must not drift."""
    assert lifecycle.CHILD_ENV_FLOOR == hookio.CHILD_ENV_FLOOR


@pytest.fixture
def promisor(tmp_path):
    """A partial-clone repository whose promisor upload-pack writes a marker and hangs: any lazy fetch leaves the marker."""
    bare = tmp_path / "bare.git"
    work = tmp_path / "work"
    marker = tmp_path / "marker"
    subprocess.run(["git", "init", "-q", "--bare", str(bare)], check=True)
    subprocess.run(["git", "init", "-q", str(work)], check=True)
    tree = subprocess.run(
        ["git", "hash-object", "-t", "tree", "-w", "--stdin"],
        cwd=work,
        input="",
        capture_output=True,
        text=True,
        check=True,
    ).stdout.strip()
    commit = subprocess.run(
        ["git", "-c", "user.email=a@b", "-c", "user.name=a", "commit-tree", tree, "-m", "x"],
        cwd=work,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.strip()
    upload = tmp_path / "upload-pack.sh"
    upload.write_text("#!/bin/sh\necho hit > %s\nsleep 10\n" % marker, encoding="utf-8")
    upload.chmod(0o755)
    for key, value in (
        ("core.repositoryformatversion", "1"),
        ("extensions.partialClone", "origin"),
        ("remote.origin.promisor", "true"),
        ("remote.origin.url", "file://%s" % bare),
        ("remote.origin.uploadpack", str(upload)),
    ):
        subprocess.run(["git", "config", key, value], cwd=work, check=True)
    return types.SimpleNamespace(work=str(work), commit=commit, marker=marker)


MISSING = "1" * 40


def test_a_missing_sha_reads_as_not_a_commit_without_a_fetch(promisor, monkeypatch):
    monkeypatch.delenv("GIT_NO_LAZY_FETCH", raising=False)
    t0 = time.monotonic()
    got = BULK._commit_shas({MISSING, promisor.commit}, promisor.work)
    took = time.monotonic() - t0
    assert got == {promisor.commit}
    assert took < 5, "_commit_shas waited %.1fs on a missing object" % took
    assert not promisor.marker.exists(), "a lazy fetch was attempted"


def test_control_the_fixture_really_provokes_a_lazy_fetch(promisor):
    """Without this, the test above could pass in a repository git never fetched for."""
    done = hookio.run(
        ["git", "cat-file", "--batch-check=%(objecttype)"],
        input=MISSING + "\n",
        capture_output=True,
        text=True,
        cwd=promisor.work,
        lazy_fetch=True,
        timeout=3,
    )
    assert done.returncode == hookio.TIMED_OUT_RC
    assert promisor.marker.exists(), "the fixture's promisor was never asked"


# --------------------------------------------------------------------------- the per-guard budget ---------------------------------------------------------------------------


def budget_fake(name, rc=0, say="", sleep_s=0.0, closed=False, swallow=False, run=None):
    module = types.ModuleType("rediacc_hooks.guards.%s" % name)

    def default_run(event):
        if sleep_s:
            if swallow:
                # A blanket suppress is the guard under test: it must not be able to keep its deadline from firing.
                with contextlib.suppress(Exception):
                    time.sleep(sleep_s)
            else:
                time.sleep(sleep_s)
        if say:
            event.say(say)
        return rc

    module.__dict__["run"] = run or default_run
    if closed:
        module.__dict__["ON_TIMEOUT"] = "closed"
    return module


def test_an_open_guard_overrun_is_named_recorded_and_the_chain_goes_on(chain, tmp_path):
    ledger = tmp_path / "ledger.jsonl"
    chain(budget_fake("guard_slow", sleep_s=10), budget_fake("guard_behind", say="ran"))
    t0 = time.monotonic()
    rc, out, err = dispatch.run_chain("pre-bash", payload(), ledger=ledger, budget=0.3)
    assert time.monotonic() - t0 < 3
    assert rc == 1, "an overrun is a visible non-blocking error, not a clean 0"
    assert "ran" in out, "the guard behind the overrun did not run"
    assert "HOOK GUARD TIMED OUT: rediacc_hooks.guards.guard_slow" in err
    (row,) = rows(ledger)
    assert row["refused_by"] is None
    assert [t[0] for t in row["timed_out"]] == ["guard_slow"]
    assert row["timed_out"][0][2] == "open"


def test_a_closed_guard_overrun_refuses_and_stops_the_chain(chain, tmp_path):
    ledger = tmp_path / "ledger.jsonl"
    chain(
        budget_fake("guard_refusing", sleep_s=10, closed=True),
        budget_fake("guard_behind", say="ran"),
    )
    rc, out, err = dispatch.run_chain("pre-bash", payload(), ledger=ledger, budget=0.3)
    assert rc == hookio.DENY
    assert "ran" not in out
    assert "BLOCKED: hook guard rediacc_hooks.guards.guard_refusing" in err
    (row,) = rows(ledger)
    assert row["refused_by"] == "guard_refusing"
    assert row["timed_out"][0][2] == "closed"


def test_a_guard_cannot_swallow_its_deadline(chain):
    chain(
        budget_fake("guard_swallow", sleep_s=10, swallow=True),
        budget_fake("guard_behind", say="ran"),
    )
    t0 = time.monotonic()
    rc, _out, err = dispatch.run_chain("pre-bash", payload(), budget=0.3)
    assert time.monotonic() - t0 < 3
    assert rc == 1
    assert "guard_swallow" in err


def test_a_guard_hung_in_a_child_is_cut_off_and_the_child_dies(chain, tmp_path, monkeypatch):
    pidfile = tmp_path / "pid"
    monkeypatch.setenv("PATH", fake_git(tmp_path, "echo $$ > %s\nexec sleep 30" % pidfile))

    def hung(_event):
        hookio.run(["git", "fetch"], capture_output=True, timeout=60)
        return 0

    chain(budget_fake("guard_hung", run=hung), budget_fake("guard_behind", say="ran"))
    t0 = time.monotonic()
    rc, out, _err = dispatch.run_chain("pre-bash", payload(), budget=0.5)
    assert time.monotonic() - t0 < 3
    assert rc == 1
    assert "ran" in out
    pid = int(pidfile.read_text().strip())
    with pytest.raises(ProcessLookupError):
        os.kill(pid, 0)


def test_the_chain_budget_caps_the_guards_behind(chain, tmp_path):
    ledger = tmp_path / "ledger.jsonl"
    chain(
        budget_fake("guard_a", sleep_s=0.4),
        budget_fake("guard_b", sleep_s=10),
        budget_fake("guard_c", say="ran"),
    )
    t0 = time.monotonic()
    rc, out, _err = dispatch.run_chain(
        "pre-bash", payload(), ledger=ledger, budget=5, chain_budget=0.6
    )
    assert time.monotonic() - t0 < 3
    assert rc == 1
    timed = [t[0] for t in rows(ledger)[0]["timed_out"]]
    assert "guard_b" in timed
    assert "guard_a" not in timed
    assert "ran" not in out, "guard_c ran past an exhausted chain budget"


def test_control_a_guard_inside_its_budget_is_not_timed_out(chain, tmp_path):
    """Without this, the tests above could pass on a budget that cuts every guard off."""
    ledger = tmp_path / "ledger.jsonl"
    chain(budget_fake("guard_quick", sleep_s=0.05), budget_fake("guard_behind", say="ran"))
    rc, out, err = dispatch.run_chain("pre-bash", payload(), ledger=ledger, budget=2)
    assert rc == 0
    assert "ran" in out
    assert "TIMED OUT" not in err
    assert rows(ledger)[0]["timed_out"] == []


def test_an_outer_deadline_is_put_back_after_a_guard():
    """lifecycle's in-process runner arms its own itimer; a guard's budget must not erase it."""
    fired = []
    previous = signal.signal(signal.SIGALRM, lambda *_: fired.append(1))
    try:
        signal.setitimer(signal.ITIMER_REAL, 30)
        assert dispatch.call_with_budget(lambda: 7, 1) == 7
        left, _ = signal.getitimer(signal.ITIMER_REAL)
        assert 25 < left <= 30, "the outer deadline was not restored (%.2fs left)" % left
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, previous)
    assert fired == []


def test_the_refusing_guards_declare_closed():
    """The three guards whose whole job is to refuse must fail closed on their own timeout."""
    closed = {
        m.__name__.rsplit(".", 1)[-1]
        for m in dispatch.guards.by_chain("pre-bash")
        if dispatch.fails_closed(m)
    }
    assert {
        "block_commit_on_main",
        "block_push_to_protected_branch",
        "block_git_force_push",
    } <= closed


def test_the_chain_budget_stays_under_lifecycles_member_budget():
    """Above it, lifecycle kills the dispatcher before it writes its row, which is the defect."""
    pre_bash = lifecycle.PATTERNS["pre-bash"]["members"][0]
    assert pre_bash["timeout"] > dispatch.CHAIN_BUDGET_S
    assert dispatch.GUARD_BUDGET_S > hookio.CHILD_TIMEOUT_S


# --------------------------------------------------------------------------- no untimed child on the hook path ---------------------------------------------------------------------------

HERE = pathlib.Path(__file__).resolve().parents[1]

# Children that carry their own deadline by another route, keyed by (file, enclosing function), each with the route.
UNTIMED_BY_DESIGN = {
    # A watchdog thread kills the `git log --cc` stream at its deadline.
    ("git/githooks.py", "outgoing_secret_shapes"),
    # The backup worker is started DETACHED on purpose and outlives the hook.
    ("git/githooks.py", "_detach"),
    # `communicate(timeout=budget)` and a process-group kill bound the probe.
    ("guards/warn_staged_shape_duplication.py", "_run_probe"),
}


# Test support that lives beside the guards but never runs on a hook path: the in-process guard harness and the review-record suite's runner.
TEST_SUPPORT = {"run_tests.py", "guards/_harness.py", "guards/_review_file_suite.py"}


def _hook_path_files():
    for path in sorted(HERE.rglob("*.py")):
        rel = path.relative_to(HERE).as_posix()
        if rel.startswith("tests/") or path.name.startswith("test-") or rel in TEST_SUPPORT:
            continue
        yield rel, path


def untimed_calls(source):
    """(line, callee, enclosing function or "") of every `subprocess.<spawn>(...)` with no `timeout=`."""
    out = []

    def visit(node, owner):
        for child in ast.iter_child_nodes(node):
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                visit(child, child.name)
                continue
            fn = getattr(child, "func", None)
            if (
                isinstance(child, ast.Call)
                and isinstance(fn, ast.Attribute)
                and isinstance(fn.value, ast.Name)
                and fn.value.id == "subprocess"
                and fn.attr in ("run", "Popen", "check_output", "check_call", "call")
                and not any(k.arg == "timeout" for k in child.keywords)
            ):
                out.append((child.lineno, fn.attr, owner))
            visit(child, owner)

    visit(ast.parse(source), "")
    return sorted(out)


def test_the_scanner_sees_an_untimed_call_and_not_a_timed_one():
    assert untimed_calls("import subprocess\nsubprocess.run(['git'])\n") == [(2, "run", "")]
    assert untimed_calls("def f():\n    subprocess.Popen(['x'])\n") == [(2, "Popen", "f")]
    assert untimed_calls("import subprocess\nsubprocess.run(['git'], timeout=5)\n") == []
    assert untimed_calls("hookio.run(['git'])\n") == []


def test_a_search_for_a_session_that_runs_out_of_time_counts_as_found(monkeypatch):
    """block_session_kill asks grep whether a name hits a process of the session; no answer in time is no permission."""

    def answer(rc):
        return lambda argv, **_k: subprocess.CompletedProcess(argv, rc, stdout="", stderr="")

    monkeypatch.setattr(SESSION_KILL.hookio, "run", answer(hookio.TIMED_OUT_RC))
    assert SESSION_KILL._finds_session("vitest", whole_line=False) is True
    # CONTROL: grep's own "nothing found" is the one answer that clears a name.
    monkeypatch.setattr(SESSION_KILL.hookio, "run", answer(1))
    assert SESSION_KILL._finds_session("vitest", whole_line=False) is False


def test_no_untimed_subprocess_call_on_the_hook_path():
    files = list(_hook_path_files())
    assert len(files) > 50, "only %d hook files scanned; the scan is not seeing the tree" % len(
        files
    )
    found = []
    exempted = set()
    for rel, path in files:
        for line, attr, owner in untimed_calls(path.read_text(encoding="utf-8")):
            if (rel, owner) in UNTIMED_BY_DESIGN:
                exempted.add((rel, owner))
                continue
            found.append("%s:%d subprocess.%s in %s" % (rel, line, attr, owner or "<module>"))
    assert not found, (
        "untimed child(ren) on the hook path; route each through hookio.run (a deadline and the "
        "child-env floor), or pass timeout=:\n  " + "\n  ".join(found)
    )
    # An exemption nothing matches any more is a stale one; drop it rather than let it shelter a future call.
    assert exempted == UNTIMED_BY_DESIGN, "stale exemption(s): %s" % (UNTIMED_BY_DESIGN - exempted)


# --------------------------------------------------------------------------- block_unverified_push under a git deadline (review 7ee091c4.1-3)

UP = importlib.import_module("rediacc_hooks.guards.block_unverified_push")


def _push_timed_out(_argv):
    return subprocess.CompletedProcess(_argv, hookio.TIMED_OUT_RC, stdout=b"", stderr=b"deadline")


def _push_absent(_argv):
    return subprocess.CompletedProcess(_argv, 128, stdout=b"", stderr=b"path does not exist")


def test_unverified_push_an_overrun_of_the_guard_refuses():
    assert UP.ON_TIMEOUT == "closed"


def test_unverified_push_a_timed_out_carry_read_is_unparseable_not_nothing_carried(monkeypatch):
    monkeypatch.setattr(UP, "_show_blob", _push_timed_out)
    assert UP.UNPARSEABLE in (UP._carried_at_head("/x") or {})


def test_unverified_push_an_absent_carry_file_is_still_nothing_carried(monkeypatch):
    """Control: the same call with a real 'no such path' answer stays None."""
    monkeypatch.setattr(UP, "_show_blob", _push_absent)
    assert UP._carried_at_head("/x") is None


def test_unverified_push_a_timed_out_record_policy_read_says_so(monkeypatch):
    monkeypatch.setattr(UP, "_show_blob", _push_timed_out)
    records, error = UP._record_policy_at("/x", "HEAD^{tree}")
    assert records == []
    assert "timed out" in error
    assert "has no" not in error


def test_unverified_push_an_absent_record_policy_is_still_reported_as_absent(monkeypatch):
    monkeypatch.setattr(UP, "_show_blob", _push_absent)
    _records, error = UP._record_policy_at("/x", "HEAD^{tree}")
    assert "has no" in error
