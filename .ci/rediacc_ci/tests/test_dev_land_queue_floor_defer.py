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


def test_a_lease_depending_on_an_unlanded_lease_outside_the_batch_is_held_before_its_floor(
    common, tmp_path
):
    _lease_record(common, tmp_path, "a-1")
    _lease_record(common, tmp_path, "b-1")
    ran = []

    def floor(tree):
        ran.append(tree.name)
        return 0, "ok"

    line = lq.land_delta.dependency_line("a-1", "dep-9", lq.land_delta.UNLANDED_ELSEWHERE)
    path = tmp_path / "floor.log"
    reds = lq.floor_reds(
        common,
        1,
        {"ids": ["a-1", "b-1"]},
        floor,
        path,
        run_reseed=lambda _root, _id: [],
        read_deferral=lambda _tree: None,
        read_holds=lambda _c, _e: {"a-1": line},
    )
    assert reds == {"a-1": line}
    assert ran == ["b-1"], "the dependent's floor never runs"
    text = path.read_text()
    assert "floor-held: " + line in text
    assert "floor-red" not in text
    assert any(
        row.get("id") == "a-1" and row.get("event") == "deferred" and row["why"] == line
        for row in lq._events(common)
    )


def test_dependency_holds_names_only_the_leases_whose_dependency_is_unlanded(
    common, tmp_path, monkeypatch
):
    links = {
        "a-1": lq.land_delta.Link("a-1", ("dep-9", "gone-1"), ""),
        "b-1": lq.land_delta.Link("b-1", (), ""),
    }
    monkeypatch.setattr(lq, "lease_group_inputs", lambda _c, _ids: ({}, links))
    monkeypatch.setattr(
        lq.worktree_land_run,
        "_outside_links",
        lambda _root, _links: ({"dep-9": lq.land_delta.UNLANDED_ELSEWHERE}, {}),
    )
    holds = lq.dependency_holds(common, {"ids": ["a-1", "b-1"], "root": str(tmp_path)})
    assert list(holds) == ["a-1"]
    assert "dep-9" in holds["a-1"]
    assert "gone-1" not in holds["a-1"]


GATE = "PYTHONPATH=.ci python3 -m rediacc_ci.quality.x"


def _gate_red(*findings):
    body = "".join("%s\n" % f for f in findings)
    return (
        "--- gate %s (+0.0s..+3.0s rc=1)\n%sverify: rc=1 3.0s gate %s\n"
        "verify: FAILED (1 step(s))\n" % (GATE, body, GATE)
    )


def test_a_gate_red_the_tip_shares_is_admitted_without_a_new_finding():
    out = _gate_red("x: finding A", "x: finding B")
    seen = []

    def run_step(_root, label):
        seen.append(label)
        return 1, "x: finding A\nx: finding B\n"

    new, line = lq.floor_compare("/nonexistent", 1, out, lambda _r, _i: (0, ""), run_step)
    assert seen == ["gate " + GATE]
    assert new == []
    assert "0 new" in line


def test_control_a_gate_red_with_a_finding_the_tip_lacks_stays_deferred():
    out = _gate_red("x: finding A", "x: finding NEW")
    new, _line = lq.floor_compare(
        "/nonexistent", 1, out, lambda _r, _i: (0, ""), lambda _r, _l: (1, "x: finding A\n")
    )
    assert new
    assert new == ["gate %s: x: finding NEW" % GATE]


def test_a_gate_red_that_is_green_on_the_tip_is_all_new():
    out = _gate_red("x: finding A")
    new, _line = lq.floor_compare(
        "/nonexistent", 1, out, lambda _r, _i: (0, ""), lambda _r, _l: (0, "")
    )
    assert new == ["gate %s: x: finding A" % GATE]


def test_a_tip_gate_run_with_no_output_cannot_be_compared():
    out = _gate_red("x: finding A")
    new, line = lq.floor_compare(
        "/nonexistent", 1, out, lambda _r, _i: (0, ""), lambda _r, _l: (2, "")
    )
    assert new is None
    assert "no tip compare" in line


def test_lease_tree_roots_do_not_make_a_shared_finding_new():
    lease = "/h/console/.claude/worktrees/agent-1/"
    out = _gate_red("%sa.ts:1 bad" % lease)
    new, _line = lq.floor_compare(
        "/h/console",
        1,
        out,
        lambda _r, _i: (0, ""),
        lambda _r, _l: (1, "/h/console/a.ts:1 bad\n"),
    )
    assert new == []


# ---- LS2 (PLAN-land-queue-speed.md): a green floor receipt that still names the lease's tree and base skips the floor ----


def _git(repo, *args):
    return subprocess.run(
        ["git", "-C", str(repo), *args], capture_output=True, text=True, check=True
    ).stdout.strip()


def _receipt_repo(tmp_path):
    repo = tmp_path / "rcpt"
    repo.mkdir()
    _git(repo, "init", "-q")
    _git(repo, "config", "user.email", "r@example.invalid")
    _git(repo, "config", "user.name", "r")
    (repo / "a.txt").write_text("one\n")
    _git(repo, "add", "a.txt")
    _git(repo, "commit", "-qm", "one")
    base = _git(repo, "rev-parse", "HEAD")
    (repo / "a.txt").write_text("two\n")
    _git(repo, "commit", "-qam", "two")
    return repo, base


def _write_receipt(repo, **over):
    receipt = {
        "tree": _git(repo, "rev-parse", "HEAD^{tree}"),
        "base": over.pop("base"),
        "form": lq.FLOOR_RECEIPT_FORM,
        "rc": 0,
        "at": "2026-12-19T08:00:00Z",
    }
    receipt.update(over)
    (repo / ".git" / lq.FLOOR_RECEIPT_FILE).write_text(json.dumps(receipt), encoding="utf-8")


def test_a_receipt_naming_the_head_tree_and_base_of_a_clean_tree_holds(tmp_path):
    repo, base = _receipt_repo(tmp_path)
    _write_receipt(repo, base=base)
    assert lq.floor_receipt(repo, base)["base"] == base


@pytest.mark.parametrize(
    ("over", "dirty"),
    [
        ({"tree": "0" * 40}, False),
        ({"rc": 1}, False),
        ({"form": "changed"}, False),
        ({}, True),
    ],
    ids=["another-tree", "red", "another-form", "uncommitted-change"],
)
def test_control_a_receipt_that_no_longer_matches_does_not_hold(tmp_path, over, dirty):
    repo, base = _receipt_repo(tmp_path)
    _write_receipt(repo, base=base, **over)
    if dirty:
        (repo / "a.txt").write_text("three\n")
    assert lq.floor_receipt(repo, base) is None


def test_control_a_receipt_over_another_base_or_no_base_does_not_hold(tmp_path):
    repo, base = _receipt_repo(tmp_path)
    _write_receipt(repo, base=base)
    assert lq.floor_receipt(repo, _git(repo, "rev-parse", "HEAD")) is None
    assert lq.floor_receipt(repo, None) is None


def test_floor_reds_reuses_a_holding_receipt_and_runs_the_other_floor(common, tmp_path):
    _lease_record(common, tmp_path, "a-1")
    _lease_record(common, tmp_path, "b-1")
    ran = []

    def floor(tree):
        ran.append(tree.name)
        return 0, "ok"

    path = tmp_path / "floor.log"
    reds = lq.floor_reds(
        common,
        7,
        {"ids": ["a-1", "b-1"]},
        floor,
        path,
        run_reseed=lambda _root, _id: [],
        read_deferral=lambda _tree: None,
        read_holds=lambda _c, _e: {},
        read_receipt=lambda tree, _base: {"tree": "f" * 40} if tree.name == "a-1" else None,
    )
    assert reds == {}
    assert ran == ["b-1"], "the lease with a holding receipt runs no floor"
    assert "floor: lease a-1 reused its floor receipt for tree ffffffffffff" in path.read_text()
    events = [json.loads(line) for line in (common / lq.QUEUE).read_text().splitlines()]
    assert [
        (e["event"], e["id"], e["n"]) for e in events if e["event"] == lq.FLOOR_REUSED_EVENT
    ] == [(lq.FLOOR_REUSED_EVENT, "a-1", 7)]


def test_control_a_combined_group_tree_runs_its_floor_even_with_holding_receipts(
    common, tmp_path, monkeypatch
):
    """Review 1dfa7167.3: a receipt names one lease's tree; a dependency group's combined tree has none, so its floor always runs."""
    _lease_record(common, tmp_path, "a-1")
    _lease_record(common, tmp_path, "b-1")
    links = {
        "a-1": lq.land_delta.Link("a-1", ("b-1",), ""),
        "b-1": lq.land_delta.Link("b-1", ("a-1",), ""),
    }
    monkeypatch.setattr(lq, "lease_group_inputs", lambda _c, _ids: ({}, links))
    ran = []

    class Combined:
        def __init__(self, _common, members):
            self.members = members

        def __enter__(self):
            return tmp_path / "combined", "0" * 40

        def __exit__(self, *_exc):
            return False

    def floor(tree, base=None):
        ran.append((tree.name, base))
        return 0, "ok"

    reds = lq.floor_reds(
        common,
        8,
        {"ids": ["a-1", "b-1"]},
        floor,
        tmp_path / "floor.log",
        run_reseed=lambda _root, _id: [],
        read_deferral=lambda _tree: None,
        read_holds=lambda _c, _e: {},
        make_combined=Combined,
        read_receipt=lambda _tree, _base: {"tree": "f" * 40},
    )
    assert reds == {}
    assert ran == [("combined", "0" * 40)]
    assert not any(e["event"] == lq.FLOOR_REUSED_EVENT for e in lq._events(common))


def test_a_git_that_cannot_run_reads_as_no_receipt(tmp_path, monkeypatch):
    """Review 1dfa7167.2: the docstring promises None whenever anything cannot be read."""

    def boom(*_a, **_k):
        raise OSError("git missing")

    monkeypatch.setattr(lq.git_bounded, "run", boom)
    assert lq.floor_receipt(tmp_path, "0" * 40) is None


# ---- review findings 505d3b79.1, .2 and .3: the group notes tell the truth, and a floor error is handled alike for a lone lease and a group.


def _two_linked(common, tmp_path, monkeypatch):
    _lease_record(common, tmp_path, "a-1")
    _lease_record(common, tmp_path, "b-1")
    links = {
        "a-1": lq.land_delta.Link("a-1", ("b-1",), ""),
        "b-1": lq.land_delta.Link("b-1", ("a-1",), ""),
    }
    monkeypatch.setattr(lq, "lease_group_inputs", lambda _c, _ids: ({}, links))


def _reds(common, tmp_path, floor, **extra):
    return lq.floor_reds(
        common,
        9,
        {"ids": ["a-1", "b-1"]},
        floor,
        tmp_path / "floor.log",
        run_reseed=lambda _root, _id: [],
        read_deferral=lambda _tree: None,
        read_holds=lambda _c, _e: {},
        read_receipt=lambda _tree, _base: None,
        **extra,
    )


def test_unreadable_group_links_are_named_in_the_log(common, tmp_path, monkeypatch):
    _lease_record(common, tmp_path, "a-1")
    _lease_record(common, tmp_path, "b-1")

    def unreadable(_c, _ids):
        raise RuntimeError("no such record")

    monkeypatch.setattr(lq, "lease_group_inputs", unreadable)
    assert _reds(common, tmp_path, lambda _t, **_k: (0, "ok")) == {}
    text = (tmp_path / "floor.log").read_text()
    assert "floor-group: the Depends-On-Lease and Land-Group links could not be read" in text
    assert "no such record" in text


def test_a_combined_tree_that_cannot_be_built_is_not_logged_as_judged_on_one(
    common, tmp_path, monkeypatch
):
    _two_linked(common, tmp_path, monkeypatch)

    def broken(_common, _members):
        raise RuntimeError("picks do not apply")

    reds = _reds(common, tmp_path, lambda _t, **_k: (0, "ok"), make_combined=broken)
    text = (tmp_path / "floor.log").read_text()
    assert "judged on one combined tree" not in text
    assert "could not get a combined tree" in text
    assert "picks do not apply" in text
    assert set(reds) == {"a-1", "b-1"}


def test_a_group_floor_that_raises_aborts_the_batch_with_a_runtime_error_like_a_lone_lease(
    common, tmp_path, monkeypatch
):
    _two_linked(common, tmp_path, monkeypatch)

    class Combined:
        def __init__(self, _common, members):
            pass

        def __enter__(self):
            return tmp_path / "combined", "0" * 40

        def __exit__(self, *_exc):
            return False

    def floor(_tree, **_k):
        raise ValueError("boom in the floor")

    with pytest.raises(RuntimeError, match="raised ValueError: boom"):
        _reds(common, tmp_path, floor, make_combined=Combined)


def test_a_group_tree_that_cannot_be_entered_is_a_red_of_the_group(common, tmp_path, monkeypatch):
    _two_linked(common, tmp_path, monkeypatch)

    class Combined:
        def __init__(self, _common, members):
            pass

        def __enter__(self):
            raise RuntimeError("the picks of lease a-1 do not apply")

        def __exit__(self, *_exc):
            return False

    reds = _reds(common, tmp_path, lambda _t, **_k: (0, "ok"), make_combined=Combined)
    assert set(reds) == {"a-1", "b-1"}


# ---- a floor finding located in a file the lease never changes is not the lease's (2026-12-20, lease a853d130 set aside twice for import-order findings in two account files it did not touch) ----

ORDER = (
    "tsx scripts/gates/check-import-order.ts --selftest && tsx scripts/gates/check-import-order.ts"
)


def _order_red(*files):
    body = (
        "  %d file(s). Repair with: npx biome check --only=source/organizeImports --write -- <file>...\n"
        % len(files)
    )
    body += "".join("✗ %s  imports are not in organizeImports order\n" % f for f in files)
    return (
        "--- gate %s (+0.0s..+15.2s rc=1)\n%sverify: rc=1 15.2s gate %s\n"
        "verify: FAILED (1 step(s))\n" % (ORDER, body, ORDER)
    )


STALE = (
    "private/account/scripts/email-preview.ts",
    "private/account/tests/integration/pq-cutover-notice.test.ts",
)
CHANGED = "packages/cli/src/a.ts"


def _write(root, rel, text):
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def _order_floor_reds(common, tmp_path, monkeypatch, out, lease_text, tip_text):
    """The floor of lease a-1 changing only CHANGED, red with `out`, its tree holding every STALE file as `lease_text` and the tip checkout as `tip_text`; the tip's import-order run is green."""
    tree = _lease_record(common, tmp_path, "a-1")
    root = tmp_path / "checkout"
    for rel in STALE:
        _write(tree, rel, lease_text)
        _write(root, rel, tip_text)
    _write(tree, CHANGED, "import b from 'b';\nimport a from 'a';\n")
    _write(root, CHANGED, "import a from 'a';\n")
    monkeypatch.setattr(lq, "lease_paths", lambda _c, _id: [CHANGED])
    path = tmp_path / "floor.log"
    reds = lq.floor_reds(
        common,
        2757,
        {"ids": ["a-1"], "root": str(root)},
        lambda _tree, **_kw: (1, out),
        path,
        run_reseed=lambda _root, _id: [],
        read_deferral=lambda _tree: None,
        read_holds=lambda _c, _e: {},
        read_receipt=lambda _tree, _base: None,
        run_step=lambda _root, _label: (0, "✓ import order: 0 file(s)\n"),
    )
    return reds, path.read_text()


def test_a_stale_base_red_in_a_file_the_lease_never_changes_does_not_defer_it(
    common, tmp_path, monkeypatch
):
    reds, text = _order_floor_reds(
        common, tmp_path, monkeypatch, _order_red(*STALE), "unsorted\n", "sorted\n"
    )
    assert reds == {}
    assert "floor-known: lease a-1" in text
    assert "floor-red" not in text


def test_control_an_import_order_red_in_a_file_the_lease_changes_still_defers_it(
    common, tmp_path, monkeypatch
):
    reds, text = _order_floor_reds(
        common, tmp_path, monkeypatch, _order_red(STALE[0], CHANGED), "unsorted\n", "sorted\n"
    )
    assert list(reds) == ["a-1"]
    assert "floor-red: lease a-1" in text
    compared = reds["a-1"].split(" new: ", 1)[-1]
    assert "2 new finding(s)" in reds["a-1"]
    assert "✗ %s" % CHANGED in compared


def test_control_a_red_in_an_untouched_file_that_matches_the_tip_still_defers_it(
    common, tmp_path, monkeypatch
):
    """A caller of a changed signature: the file is the tip's own, so its new finding comes from what the lease changed."""
    reds, text = _order_floor_reds(
        common, tmp_path, monkeypatch, _order_red(*STALE), "same\n", "same\n"
    )
    assert list(reds) == ["a-1"]
    assert "3 new finding(s)" in reds["a-1"]
    assert "floor-red: lease a-1" in text


def test_the_new_findings_of_a_mixed_step_keep_only_the_leases_file(tmp_path):
    out = _order_red(STALE[0], CHANGED)
    new, _line = lq.floor_compare(
        str(tmp_path),
        1,
        out,
        lambda _r, _i: (0, ""),
        lambda _r, _l: (0, ""),
        lambda path: path != CHANGED,
    )
    assert [f.split(": ", 1)[1] for f in new] == [
        "  2 file(s). Repair with: npx biome check --only=source/organizeImports --write -- <file>...",
        "✗ %s  imports are not in organizeImports order" % CHANGED,
    ]


def test_unread_lease_paths_keep_every_finding_judged_as_before(common, tmp_path):
    _lease_record(common, tmp_path, "a-1")

    def unreadable(_c, _id):
        raise RuntimeError("no record")

    assert lq.floor_foreign(common, ["a-1"], tmp_path, unreadable) is None
    new, _line = lq.floor_compare(
        "/nonexistent",
        1,
        _order_red(*STALE),
        lambda _r, _i: (0, ""),
        lambda _r, _l: (0, ""),
        None,
    )
    assert len(new) == 3


def test_a_pathless_finding_of_a_step_with_no_located_line_stays_the_leases():
    out = _gate_red("x: finding A")
    new, _line = lq.floor_compare(
        "/nonexistent", 1, out, lambda _r, _i: (0, ""), lambda _r, _l: (0, ""), lambda _p: True
    )
    assert new == ["gate %s: x: finding A" % GATE]


@pytest.mark.parametrize(
    ("line", "path"),
    [
        (
            "✗ private/account/scripts/email-preview.ts  imports are not sorted",
            "private/account/scripts/email-preview.ts",
        ),
        ("packages/cli/src/a.ts:12:5 lint/style", "packages/cli/src/a.ts"),
        ("packages/cli/src/a.ts(12,5): error TS2304", "packages/cli/src/a.ts"),
        ("  2 file(s). Repair with: npx biome", None),
        ("quality-pytest leg 1/7: estimated 12.4m", None),
        ("package.json: bad", None),
    ],
)
def test_finding_path_reads_the_file_a_line_is_located_in(line, path):
    assert lq.finding_path(line) == path


def test_a_floor_whose_output_ends_in_a_cut_utf8_character_is_read_not_raised(
    tmp_path: pathlib.Path,
) -> None:
    """2026-12-21: a floor's output ended in a lone 0xc2 (a two-byte character cut in half), the strict decode raised UnicodeDecodeError, and the drainer aborted the whole queue. The floor's output is now read with errors replaced."""
    wrapper = tmp_path / ".ci" / "rediacc_ci" / "dev" / "lease_weight.py"
    wrapper.parent.mkdir(parents=True)
    wrapper.write_text(
        "import sys\nsys.stdout.buffer.write(b'floor said \\xc2')\nsys.stdout.flush()\nsys.exit(1)\n",
        encoding="utf-8",
    )
    rc, output = REAL_DEFAULT_FLOOR(tmp_path)
    assert rc == 1
    assert output.startswith("floor said ")
    assert "\ufffd" in output


def test_lease_deferral_reads_a_record_under_a_git_dir_with_a_unicode_line_separator(tmp_path):
    """Review 79dbe897.1: `splitlines` also cuts at U+2028 and form feed; the git dir stays whole when split on newline alone."""
    tree = tmp_path / "a\u2028tree\x0cx"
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


def _push_job(common, steps):
    lq._write_deferrals(common, {"a-1": {"n": 1, "sha": "s", "count": 3, "ci_full": False}})
    job = {"n": 7, "marker": "m" * 40, "root": "/r", "deferrals": ["a-1"]}
    lq._ci_push_job(common, job, steps)
    return (lq._log_dir(common) / ("%s.7.log" % lq.CI_PUSH)).read_text(encoding="utf-8")


def test_the_push_job_names_a_refused_receipt_and_keeps_the_deferral_open(common):
    """Review 79dbe897.2: a green exit with no admitted receipt is no covering gate, and the log names the refusal, not an exit 1."""
    log = _push_job(common, FakeCiPush(refusal="red: check:x"))
    assert "red: check:x" in log
    assert "exited 1" not in log
    assert set(lq.pending_deferrals(common)) == {"a-1"}


def test_the_push_job_with_an_admitted_receipt_closes_the_deferral(common):
    """Control: the same job with no refusal is covered by the gate."""
    log = _push_job(common, FakeCiPush(refusal=None))
    assert "the batch gate covered" in log
    assert lq.pending_deferrals(common) == {}
