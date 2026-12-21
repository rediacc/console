"""The gates marker a land writes from its first pick until its verdict (worklist #5790580c, `worktree_land_run.GATES_MARKER`).

WHY. On 2026-12-21 three commits in the main checkout landed while a land was between its picks and its verdict, each moving HEAD under the running gates, and the land read every lease of its batch UNJUDGED. The land lock is no witness for that window, so the land writes `<git-common-dir>/rediacc-land-gates.json`, and the commit-policy pre-commit hook (`githooks.land_gates_commit_refusal`) refuses a commit of that checkout while it names a live pid.

WHAT IS PROVED, over the fixture repository and the stand-ins of `test_dev_worktree_land_run`:
  the batch's gate run and the direct land's check each run with the marker standing, naming this pid, the checkout and the leases, and the marker is gone once the landing returns (red before: no marker);
  the marker is removed when the batch or the direct land raises during the gates (control);
  `leave_gates` never removes a marker another pid wrote (control);
  the hook reads the marker the land writes: it refuses a commit outside the land and admits the land's own (the reader and the writer agree on the format).
"""

from __future__ import annotations

import importlib.util
import json
import os
import pathlib

import pytest

from rediacc_ci.dev import worktree_land_run as run
from rediacc_ci.tests.test_dev_worktree_land_run import (
    NONE_BOX,
    Calls,
    _neutral_gates,
    _recorded_followups,
    batch_lease,
    fake_gates,
    land_all,
    land_batch,
    new_lease_commit,
    repo,
)

# The fixtures this module borrows by name: pytest finds them in the module namespace.
BORROWED_FIXTURES = (repo, _neutral_gates, _recorded_followups)

HOOKS = pathlib.Path(__file__).resolve().parents[3] / ".claude" / "rediacc_hooks" / "git"


def _marker(live) -> pathlib.Path:
    return run.land_lock_path(live).with_name(run.GATES_MARKER)


def _seen(live, seen):
    path = _marker(live)
    seen.append(json.loads(path.read_text(encoding="utf-8")) if path.exists() else None)


def _watch_gates(monkeypatch, live, seen, boom=False):
    real = run._gate_cycle

    def watched(*args, **kw):
        _seen(live, seen)
        if boom:
            raise RuntimeError("fixture: the gate run died")
        return real(*args, **kw)

    monkeypatch.setattr(run, "_gate_cycle", watched)


def test_the_batch_gates_run_under_the_marker_and_it_is_gone_after(repo, tmp_path, monkeypatch):
    gates, _runs = fake_gates(tmp_path)
    made = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    seen: list = []
    _watch_gates(monkeypatch, repo, seen)
    rc, lines = land_batch([made[0]], gates=gates)
    assert rc == 0, lines
    assert seen, "the gate step never ran"
    assert seen[0] is not None, "the batch's gates ran with no marker"
    assert seen[0]["pid"] == os.getpid()
    assert seen[0]["live"] == os.path.realpath(str(repo))
    assert seen[0]["label"] == "batch:l1"
    assert seen[0]["ids"] == ["l1"]
    assert seen[0]["started_at"].endswith("Z")
    assert not _marker(repo).exists(), "the marker outlived the batch"


def test_the_marker_is_removed_when_the_batch_raises(repo, tmp_path, monkeypatch):
    gates, _runs = fake_gates(tmp_path)
    made = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    seen: list = []
    _watch_gates(monkeypatch, repo, seen, boom=True)
    with pytest.raises(RuntimeError, match="the gate run died"):
        land_batch([made[0]], gates=gates)
    assert seen, "the gate step never ran"
    assert seen[0] is not None, "the land ran it with no marker"
    assert not _marker(repo).exists(), "a land that raised left its marker"


def _watch_check(monkeypatch, live, seen, boom=False):
    def check(*_args, **_kw):
        _seen(live, seen)
        if boom:
            raise RuntimeError("fixture: the check died")
        return True

    monkeypatch.setattr(run, "_check", check)


def test_the_direct_land_checks_under_the_marker_and_it_is_gone_after(repo, monkeypatch):
    sha = new_lease_commit(repo, {"a.txt": "a\n"}, NONE_BOX)
    seen: list = []
    _watch_check(monkeypatch, repo, seen)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: NONE_BOX})
    assert rc == 0, lines
    assert seen, "the gate step never ran"
    assert seen[0] is not None, "the direct land checked with no marker"
    assert seen[0]["label"] == "lease1"
    assert seen[0]["ids"] == ["lease1"]
    assert not _marker(repo).exists()


def test_the_marker_is_removed_when_the_direct_land_raises(repo, monkeypatch):
    sha = new_lease_commit(repo, {"a.txt": "a\n"}, NONE_BOX)
    seen: list = []
    _watch_check(monkeypatch, repo, seen, boom=True)
    with pytest.raises(RuntimeError, match="the check died"):
        land_all(repo, [sha], Calls(repo), messages={sha: NONE_BOX})
    assert seen, "the gate step never ran"
    assert seen[0] is not None, "the land ran it with no marker"
    assert not _marker(repo).exists()


def test_leave_gates_keeps_another_lands_marker(repo):
    path = run.enter_gates(repo, "batch:a,b", pid=os.getpid() + 1)
    run.leave_gates(path)
    assert path.exists(), "a land removed a marker another pid wrote"
    run.leave_gates(path, pid=os.getpid() + 1)
    assert not path.exists()
    run.leave_gates(path)


def _githooks():
    spec = importlib.util.spec_from_file_location("githooks_gates_marker", HOOKS / "githooks.py")
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_the_hook_reads_the_marker_the_land_writes(repo, monkeypatch, capfd):
    hooks = _githooks()
    for name in ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "COMMIT_POLICY_OK"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.chdir(repo)
    path = run.enter_gates(repo, "batch:l1,l2")
    try:
        # This process wrote it, so the hook reads a commit from here as the land's own.
        assert hooks.land_gates_commit_refusal() == 0
        monkeypatch.setattr(hooks, "_is_ancestor", lambda _pid: False)
        assert hooks.land_gates_commit_refusal() == 1
        err = capfd.readouterr().err
        assert "pid %d, batch:l1,l2" % os.getpid() in err, err
    finally:
        run.leave_gates(path)
    assert hooks.land_gates_commit_refusal() == 0
