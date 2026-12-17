"""The queued floor lifts the writer's pytest cap and defers a huge selection to the batch gate (operator ruling 2026-12-17, "Uncap in queue, defer huge ones": 200 files, or a full-suite verdict).

`default_floor` passes `--queue-floor` and the grant's share of xdist workers; a green floor that left test files to the batch gate (`floor-deferred.json` in the lease's git dir) is named in the batch log and held in the queue's pending ledger, and only a green `npm run ci:quick` with an admitted receipt closes it.
"""

from __future__ import annotations

import json
import pathlib
import subprocess

import pytest

from rediacc_ci.dev import land_queue as lq

# The real floor, read before the autouse fixture below replaces it.
REAL_DEFAULT_FLOOR = lq.default_floor


@pytest.fixture(autouse=True)
def _no_ambient_forwarded_names(monkeypatch):
    for name in lq.forwarded_env_names():
        monkeypatch.delenv(name)


@pytest.fixture(autouse=True)
def _no_real_runs(monkeypatch):
    """No refresh, floor, tip run, canary or full check run of the real tree is reached by accident."""

    def no_refresh(_entry, lease_id, _path):
        raise AssertionError("no refresh here (%s)" % lease_id)

    class NoPush:
        def __getattr__(self, name):
            raise AssertionError("no full check run here (%s)" % name)

    monkeypatch.setattr(lq, "default_refresh", no_refresh)
    monkeypatch.setattr(lq, "default_floor", lambda _tree: (0, ""))
    monkeypatch.setattr(lq, "default_tip_floor", lambda _root, _ids: (2, "no tip run here"))
    monkeypatch.setattr(lq, "default_canary", lambda _entry: (0, ""))
    monkeypatch.setattr(lq, "CiQuickPush", NoPush)


@pytest.fixture
def common(tmp_path, monkeypatch):
    path = tmp_path / "git-common"
    path.mkdir()
    checkout = tmp_path / "checkout"
    (checkout / ".git").mkdir(parents=True)
    monkeypatch.setattr(lq.paths, "repo_root", lambda: checkout)
    return path


def _lease_record(common, tmp_path, lease_id):
    tree = tmp_path / "trees" / lease_id
    tree.mkdir(parents=True)
    record_dir = common / lq.RECORD_DIR
    record_dir.mkdir(exist_ok=True)
    (record_dir / ("%s.json" % lease_id)).write_text(
        json.dumps({"path": str(tree), "base": {".": "0" * 40}, "agent": "AG-1"}),
        encoding="utf-8",
    )
    return tree


class FakeCiPush:
    def __init__(self, ci_rc=0, refusal=None):
        self.ci_rc, self.refusal = ci_rc, refusal
        self.runs, self.pushes = [], []

    def run_ci(self, job, _path):
        self.runs.append(job["marker"])
        return self.ci_rc

    def head_commit(self, _root):
        return "s" * 40, "t" * 40

    def receipt_refusal(self, _root, _tree):
        return self.refusal

    def branch(self, _root):
        return "1121-1"

    def draft_pr(self, _root, _branch):
        return True, ""

    def push(self, _root, branch, _sha, _path):
        self.pushes.append(branch)
        return 0


def _green_batch(sha):
    def run(entry, path):
        common = pathlib.Path(path).parent.parent
        doc = {"sha": sha, "known": {}, "open_delta": {}}
        (common / "rediacc-land-green.json").write_text(json.dumps(doc), encoding="utf-8")
        with open(path, "a", encoding="utf-8") as out:
            out.write("".join("step picks %s rc=0\n" % i for i in entry["ids"]))
        return 0

    return run


def _no_then(_entry, _path):
    return 0


def _deferring(lease_id, count, ci_full=False):
    def read(tree):
        if tree.name != lease_id:
            return None
        files = ["tests/test_d_%d.py" % i for i in range(count)]
        return {"lease": lease_id, "sha": "a" * 40, "files": files, "ciFull": ci_full}

    return read


def test_the_queued_floor_passes_queue_floor_and_the_worker_share(monkeypatch, tmp_path):
    seen = {}

    def fake_run(argv, **_kwargs):
        seen["argv"] = list(argv)
        return subprocess.CompletedProcess(argv, 0, "ok", "")

    monkeypatch.setattr(lq.subprocess, "run", fake_run)
    REAL_DEFAULT_FLOOR(tmp_path)
    argv = seen["argv"]
    assert "--queue-floor" in argv
    workers = int(argv[argv.index("--pytest-workers") + 1])
    assert workers == lq.FLOOR_PYTEST_WORKERS
    assert workers >= 4
    assert workers == max(4, lq.core_lease.granted_cores() // max(1, lq.FLOOR_WORKERS))


def test_a_green_floor_that_deferred_files_is_logged_and_its_gate_covers_them(
    common, tmp_path, monkeypatch
):
    _lease_record(common, tmp_path, "a-1")
    monkeypatch.setattr(lq, "lease_deferral", _deferring("a-1", 372))
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: [])
    ci = FakeCiPush()
    assert lq.drain(common, _green_batch("m1"), _no_then, ci_push=ci) == 0
    log = (common / lq.LOG_DIR / "1.log").read_text(encoding="utf-8")
    assert "floor-deferred: lease a-1: 372 test file(s) deferred to the batch gate" in log, log
    assert "372 deferred test file(s) of lease(s) a-1 wait on the batch gate" in log, log
    ci_log = (common / lq.LOG_DIR / "ci-quick-push.1.log").read_text(encoding="utf-8")
    assert "this run is the batch gate for 372 deferred test file(s) of lease(s) a-1" in ci_log
    assert "the batch gate covered 372 deferred test file(s) of lease(s) a-1" in ci_log
    assert lq.pending_deferrals(common) == {}, "a green gate closes the deferral"
    assert ci.pushes == ["1121-1"]


def test_a_full_verdict_deferral_is_named_as_such(common, tmp_path, monkeypatch):
    _lease_record(common, tmp_path, "a-1")
    monkeypatch.setattr(lq, "lease_deferral", _deferring("a-1", 50, ci_full=True))
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: [])
    lq.drain(common, _green_batch("m1"), _no_then, ci_push=FakeCiPush())
    log = (common / lq.LOG_DIR / "1.log").read_text(encoding="utf-8")
    assert "the CI selector called the change FULL" in log


def test_a_red_gate_keeps_the_deferral_open(common, tmp_path, monkeypatch):
    _lease_record(common, tmp_path, "a-1")
    monkeypatch.setattr(lq, "lease_deferral", _deferring("a-1", 300))
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: [])
    ci = FakeCiPush(ci_rc=1)
    lq.drain(common, _green_batch("m1"), _no_then, ci_push=ci)
    ci_log = (common / lq.LOG_DIR / "ci-quick-push.1.log").read_text(encoding="utf-8")
    assert (
        "the batch gate exited 1, so 300 deferred test file(s) of lease(s) a-1 stay uncovered"
        in (ci_log)
    )
    assert set(lq.pending_deferrals(common)) == {"a-1"}
    assert ci.pushes == []


def test_a_gate_exit_0_without_an_admitted_receipt_keeps_the_deferral_open(
    common, tmp_path, monkeypatch
):
    _lease_record(common, tmp_path, "a-1")
    monkeypatch.setattr(lq, "lease_deferral", _deferring("a-1", 300))
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: [])
    lq.drain(common, _green_batch("m1"), _no_then, ci_push=FakeCiPush(refusal="red: check:x"))
    assert set(lq.pending_deferrals(common)) == {"a-1"}


def test_the_green_close_is_refused_when_a_deferral_exists_and_no_batch_gate_ran(common):
    lq._write_deferrals(
        common, {"a-1": {"n": 1, "sha": "a" * 40, "count": 9, "ci_full": False, "landed": True}}
    )
    closed, why = lq.close_deferrals(common, ["a-1"], None)
    assert closed == {}
    assert (
        why
        == "the batch gate did not run, so 9 deferred test file(s) of lease(s) a-1 stay uncovered"
    )
    assert set(lq.pending_deferrals(common)) == {"a-1"}
    closed, why = lq.close_deferrals(common, ["a-1"], 0)
    assert set(closed) == {"a-1"}
    assert why == ""
    assert lq.pending_deferrals(common) == {}


def test_a_batch_marker_with_open_areas_starts_no_gate_and_says_the_deferral_stays(
    common, tmp_path, monkeypatch
):
    _lease_record(common, tmp_path, "a-1")
    monkeypatch.setattr(lq, "lease_deferral", _deferring("a-1", 250))

    def held_batch(entry, path):
        common_ = pathlib.Path(path).parent.parent
        doc = {"sha": "m1", "known": {}, "open_delta": {"g:x": "pkg:x"}}
        (common_ / "rediacc-land-green.json").write_text(json.dumps(doc), encoding="utf-8")
        with open(path, "a", encoding="utf-8") as out:
            out.write("".join("step picks %s rc=0\n" % i for i in entry["ids"]))
        return 0

    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: [])
    lq.drain(common, held_batch, _no_then)
    drainer = (common / lq.LOG_DIR / lq.DRAINER_LOG).read_text(encoding="utf-8")
    assert "250 deferred test file(s) of lease(s) a-1 stay uncovered" in drainer, drainer
    log = (common / lq.LOG_DIR / "1.log").read_text(encoding="utf-8")
    assert "it did not start for this batch" in log
    assert set(lq.pending_deferrals(common)) == {"a-1"}
    assert any("floor-deferred" in line for line in lq.status_lines(common))


def test_control_a_floor_that_deferred_nothing_writes_no_ledger(common, tmp_path, monkeypatch):
    _lease_record(common, tmp_path, "a-1")
    monkeypatch.setattr(lq, "lease_deferral", lambda _tree: None)
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: [])
    lq.drain(common, _green_batch("m1"), _no_then, ci_push=FakeCiPush())
    log = (common / lq.LOG_DIR / "1.log").read_text(encoding="utf-8")
    assert "floor-deferred" not in log
    assert not (common / lq.LOG_DIR / lq.DEFERRALS_PENDING).exists()


def test_a_lease_the_batch_deferred_drops_its_floor_deferral(common, tmp_path, monkeypatch):
    """A lease that did not land owes the batch gate nothing; its floor runs again when it is queued."""
    _lease_record(common, tmp_path, "a-1")
    monkeypatch.setattr(lq, "lease_deferral", _deferring("a-1", 250))

    def deferring_batch(_entry, path):
        with open(path, "a", encoding="utf-8") as out:
            out.write(
                "deferred: lease a-1: x.py; its picks are taken back and the next lease goes on.\n"
            )
        return 1

    monkeypatch.setattr(lq, "_retry_conflicts", lambda *_a, **_k: None)
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: [])
    lq.drain(common, deferring_batch, _no_then)
    assert lq.pending_deferrals(common) == {}


def test_lease_deferral_reads_the_record_only_at_the_trees_head(tmp_path):
    tree = tmp_path / "t"
    subprocess.run(["git", "init", "-q", str(tree)], check=True)
    subprocess.run(
        [
            "git",
            "-C",
            str(tree),
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@t",
            "-c",
            "core.hooksPath=/dev/null",
            "commit",
            "-q",
            "--allow-empty",
            "-m",
            "seed",
        ],
        check=True,
    )
    head = subprocess.run(
        ["git", "-C", str(tree), "rev-parse", "HEAD"], capture_output=True, text=True, check=True
    ).stdout.strip()
    record = tree / ".git" / lq.DEFERRAL_FILE
    assert lq.lease_deferral(tree) is None
    record.write_text(json.dumps({"sha": head, "files": ["tests/test_a.py"]}), encoding="utf-8")
    assert lq.lease_deferral(tree)["files"] == ["tests/test_a.py"]
    record.write_text(json.dumps({"sha": "b" * 40, "files": ["x"]}), encoding="utf-8")
    assert lq.lease_deferral(tree) is None, "a record of another commit is a stale run's"


def test_lease_deferral_reads_a_record_under_a_git_dir_with_a_space(tmp_path):
    tree = tmp_path / "a tree with spaces"
    subprocess.run(["git", "init", "-q", str(tree)], check=True)
    subprocess.run(
        [
            "git",
            "-C",
            str(tree),
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@t",
            "-c",
            "core.hooksPath=/dev/null",
            "commit",
            "-q",
            "--allow-empty",
            "-m",
            "seed",
        ],
        check=True,
    )
    head = subprocess.run(
        ["git", "-C", str(tree), "rev-parse", "HEAD"], capture_output=True, text=True, check=True
    ).stdout.strip()
    (tree / ".git" / lq.DEFERRAL_FILE).write_text(
        json.dumps({"sha": head, "files": ["tests/test_a.py"]}), encoding="utf-8"
    )
    assert lq.lease_deferral(tree)["files"] == ["tests/test_a.py"]


def test_a_refused_receipt_after_gate_exit_0_does_not_claim_the_gate_exited_1(common):
    lq._write_deferrals(common, {"a-1": {"n": 1, "sha": "s", "count": 3, "ci_full": False}})
    closed, why = lq.close_deferrals(common, ["a-1"], 0, refused="red: check:x")
    assert closed == {}
    assert "exited 1" not in why
    assert "red: check:x" in why
    assert set(lq.pending_deferrals(common)) == {"a-1"}
