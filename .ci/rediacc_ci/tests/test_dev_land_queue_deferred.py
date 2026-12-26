"""A lease a land batch defers stays listed in `land --queue --status` until it lands or is queued again (worklist #ae2c208c)."""

from __future__ import annotations

import json
import subprocess
import time
from typing import Any

import pytest

from rediacc_ci.dev import land_queue as lq
from rediacc_ci.dev import worktree_land_run as run

# The real refresh, read before the autouse fixture below replaces it for every other test.
REAL_REFRESH = lq.default_refresh

CONFLICT = "deferred: lease L-2: .claude/hooks/stop/wl_checks.py; its picks are taken back and the next lease goes on."
OPEN_AREA = (
    "deferred: lease L-3 touches the open area family:ci-hook (gate(s) check:ci-hook-exec-baseline) "
    "and waits for that area's repair batch (no repair item recorded)"
)


@pytest.fixture(autouse=True)
def _no_ambient_forwarded_names(monkeypatch):
    for name in lq.forwarded_env_names():
        monkeypatch.delenv(name)


@pytest.fixture(autouse=True)
def _no_real_refresh_or_push(monkeypatch):
    """The drainer's defaults run `./run.sh worktree refresh` and `npm run ci:quick`; here a refresh is refused as a lease with no record is, and a full check run fails the test."""

    def refused(_entry, lease_id, _path):
        return 1, "refused: no lease %s\n" % lease_id

    class NoPush:
        def __getattr__(self, name):
            raise AssertionError("no full check run here (%s)" % name)

    monkeypatch.setattr(lq, "default_refresh", refused)
    monkeypatch.setattr(lq, "default_floor", lambda _tree: (0, ""))
    monkeypatch.setattr(lq, "default_canary", lambda _entry: (0, ""))
    monkeypatch.setattr(lq, "CiQuickPush", NoPush)


@pytest.fixture
def common(tmp_path, monkeypatch):
    """A git common dir under tmp, and a main checkout (its `.git` a directory) as the caller's tree, so `queue_root` answers the same whether the suite runs in the main checkout or in a lease."""
    path = tmp_path / "git-common"
    (path / lq.RECORD_DIR).mkdir(parents=True)
    checkout = tmp_path / "checkout"
    (checkout / ".git").mkdir(parents=True)
    monkeypatch.setattr(lq.paths, "repo_root", lambda: checkout)
    return path


def _record(common, *ids):
    for lease_id in ids:
        (common / lq.RECORD_DIR / ("%s.json" % lease_id)).write_text("{}", encoding="utf-8")


def _batch(lines, rc):
    def run(_entry, path):
        with open(path, "a", encoding="utf-8") as out:
            out.write("".join(line + "\n" for line in lines))
        return rc

    return run


def _no_then(_entry, _path):
    raise AssertionError("no then-step here")


def _enqueue(common, ids):
    return lq.enqueue(common, ids, "me", None, spawn=lambda _c: None)


def _status(common):
    return "\n".join(lq.status_lines(common))


def _open(common, *areas):
    """The green marker holding each area open under one gate: `--status` calls a hold an open area only while the marker holds it (worklist #e56c7d4e)."""
    doc = {"sha": "", "known": {}, "open_delta": {"g:%s" % a: a for a in areas}}
    (common / "rediacc-land-green.json").write_text(json.dumps(doc), encoding="utf-8")


def test_a_conflict_deferral_stays_listed_with_its_reason(common):
    _open(common, "family:ci-hook")
    _record(common, "L-1", "L-2", "L-3")
    _enqueue(common, ["L-1", "L-2", "L-3"])
    lq.drain(
        common,
        run_batch=_batch(["step picks L-1 rc=0 3s", CONFLICT, OPEN_AREA], 1),
        run_then=_no_then,
    )
    text = _status(common)
    assert "L-2 deferred .claude/hooks/stop/wl_checks.py; its picks are taken back" in text, text
    assert "L-3 deferred touches the open area family:ci-hook" in text, text
    assert "L-1 " not in text, "a landed lease is not listed: %s" % text
    assert "2 deferred" in text, text


def test_a_deferred_lease_leaves_the_list_once_queued_again(common):
    _record(common, "L-2")
    _enqueue(common, ["L-2"])
    lq.drain(common, run_batch=_batch([CONFLICT], 1), run_then=_no_then)
    assert "L-2 deferred" in _status(common)
    _enqueue(common, ["L-2"])
    text = _status(common)
    assert "L-2 deferred" not in text, text
    assert "pending L-2" in text, text


def test_a_deferred_lease_leaves_the_list_once_a_later_batch_lands_it(common):
    _record(common, "L-2")
    _enqueue(common, ["L-2"])
    lq.drain(common, run_batch=_batch([CONFLICT], 1), run_then=_no_then)
    _enqueue(common, ["L-2"])
    lq.drain(common, run_batch=_batch(["step picks L-2 rc=0 2s"], 0), run_then=_no_then)
    assert lq.status_lines(common) == ["land queue: empty"]


def test_a_deferred_lease_whose_record_is_gone_is_not_listed(common):
    _record(common, "L-2")
    _enqueue(common, ["L-2"])
    lq.drain(common, run_batch=_batch([CONFLICT], 1), run_then=_no_then)
    (common / lq.RECORD_DIR / "L-2.json").unlink()
    assert lq.status_lines(common) == ["land queue: empty"]


def test_a_refused_batch_defers_every_lease_it_did_not_pick(common):
    _record(common, "L-1", "L-2")
    _enqueue(common, ["L-1", "L-2"])
    lq.drain(
        common,
        run_batch=_batch(["refused: staged changes in .; nothing was picked"], 1),
        run_then=_no_then,
    )
    text = _status(common)
    for lease_id in ("L-1", "L-2"):
        assert (
            "%s deferred the batch exited 1 before picking it: refused: staged changes" % lease_id
            in text
        ), text


def test_a_green_batch_defers_nothing():
    assert lq.batch_outcome("batch: 2 lease(s) landed\n", ["A", "B"], 0) == (["A", "B"], {})


def test_a_red_batch_with_no_stop_line_still_names_why():
    landed, deferred = lq.batch_outcome("step picks A rc=0 1s\n", ["A", "B"], 2)
    assert landed == ["A"]
    assert deferred == {
        "B": "the batch exited 2 before picking it (no refused: or stop: line in its log)"
    }


def test_queued_ids_are_the_entries_whose_batch_has_not_run(common):
    _enqueue(common, ["L-1"])
    assert lq.queued_ids(common) == {"L-1"}
    lq.drain(common, run_batch=_batch([], 0), run_then=_no_then)
    assert lq.queued_ids(common) == set()


# ---------------------------------------------------------------- the automatic resolve-and-retry (operator ruling #8c525042 item 1)


def _conflict(lease_id, paths="a.txt"):
    return (
        "deferred: lease %s: %s; its picks are taken back and the next lease goes on. Once this batch ends, "
        "`./run.sh worktree refresh %s --resolve` stops the rebase on those paths inside the lease tree; "
        "settle them there, run the same command again, and the lease lands with the next batch"
        % (lease_id, paths, lease_id)
    )


class Refresh:
    """A refresh stand-in returning one scripted `(rc, output)` and recording the lease ids."""

    def __init__(self, rc, output=""):
        self.rc, self.output, self.calls = rc, output, []

    def __call__(self, _entry, lease_id, _path):
        self.calls.append(lease_id)
        return self.rc, self.output


def _conflicting_once(calls, conflicts):
    """A batch that records its ids, defers each lease of `conflicts` on a pick conflict the first time it sees it, and lands the rest."""
    seen = set()

    def run(entry, path):
        calls.append(list(entry["ids"]))
        rc = 0
        with open(path, "a", encoding="utf-8") as out:
            for lease_id in entry["ids"]:
                if lease_id in conflicts and lease_id not in seen:
                    seen.add(lease_id)
                    out.write(_conflict(lease_id) + "\n")
                    rc = 1
                else:
                    out.write("step picks %s rc=0 1s\n" % lease_id)
        return rc

    return run


def test_a_conflict_deferred_lease_whose_rebase_is_clean_lands_ahead_of_later_entries(common):
    _record(common, "L-1", "L-9")
    lq.enqueue(common, ["L-1"], "one", None, spawn=lambda _c: None)
    lq.enqueue(common, ["L-9"], "two", None, spawn=lambda _c: None)
    calls: list[Any] = []
    refresh = Refresh(0, "refreshed L-1 onto abc (1 tree(s))\n")
    lq.drain(
        common, run_batch=_conflicting_once(calls, {"L-1"}), run_then=_no_then, run_refresh=refresh
    )
    assert refresh.calls == ["L-1"]
    assert calls == [["L-1"], ["L-1"], ["L-9"]], (
        "the rebased lease starts before the entry queued after it"
    )
    retry = lq.fold(common)[3]
    assert retry["ids"] == ["L-1"], retry
    assert retry["me"] == "one", retry
    assert "entry 1" in retry["retry"], retry
    assert lq.status_lines(common) == ["land queue: empty"]


def test_a_retry_entry_still_starts_after_a_live_repair():
    entries = [
        {"n": 1, "state": "pending", "ids": ["a"]},
        {"n": 2, "state": "pending", "ids": ["b"], "retry": "conflict"},
        {"n": 3, "state": "pending", "ids": ["r"], "repairs": ["pkg:x"]},
    ]
    assert [e["n"] for e in lq._start_order(entries, {"pkg:x"})] == [3, 2, 1]


def test_a_rebase_that_conflicts_is_listed_for_a_hand_resolution_and_not_retried(common):
    _record(common, "L-1", "L-9")
    lq.enqueue(common, ["L-1"], "one", None, spawn=lambda _c: None)
    lq.enqueue(common, ["L-9"], "two", None, spawn=lambda _c: None)
    calls: list[Any] = []
    refresh = Refresh(
        1,
        "refused: the rebase of . onto abc conflicts in: a.txt, b/c.txt; every tree is as it was\n",
    )
    lq.drain(
        common, run_batch=_conflicting_once(calls, {"L-1"}), run_then=_no_then, run_refresh=refresh
    )
    assert calls == [["L-1"], ["L-9"]], "nothing is queued again for a conflicted rebase"
    text = _status(common)
    assert (
        "L-1 deferred needs-hand-resolution: a.txt b/c.txt; a writer runs `./run.sh worktree refresh L-1 --resolve`"
        in text
    ), text
    log = (common / lq.LOG_DIR / "1.retry.log").read_text(encoding="utf-8")
    assert "needs-hand-resolution: L-1 a.txt b/c.txt;" in log, log


def test_a_lease_that_conflicts_again_after_its_retry_is_not_looped(common):
    _record(common, "L-1")
    lq.enqueue(common, ["L-1"], "one", None, spawn=lambda _c: None)
    calls = []

    def always(entry, path):
        calls.append(list(entry["ids"]))
        assert len(calls) <= 3, "the conflict is retried in a loop"
        with open(path, "a", encoding="utf-8") as out:
            out.write(_conflict("L-1", "b.txt") + "\n")
        return 1

    refresh = Refresh(0, "refreshed\n")
    assert lq.drain(common, run_batch=always, run_then=_no_then, run_refresh=refresh) == 0
    assert refresh.calls == ["L-1"], "one automatic retry, never a second"
    assert calls == [["L-1"], ["L-1"]]
    assert "L-1 deferred b.txt; its picks are taken back" in _status(common)
    log = (common / lq.LOG_DIR / "2.retry.log").read_text(encoding="utf-8")
    assert "L-1 conflicted again after its automatic retry" in log, log


def test_control_an_open_area_or_pathless_deferral_is_never_refreshed(common):
    _record(common, "L-2", "L-3")
    _enqueue(common, ["L-2", "L-3"])
    refresh = Refresh(0)
    pathless = "deferred: lease L-2: no conflicted path (its stop line above names why); its picks are taken back and the next lease goes on"
    lq.drain(
        common, run_batch=_batch([pathless, OPEN_AREA], 1), run_then=_no_then, run_refresh=refresh
    )
    assert refresh.calls == []
    assert not [e for e in lq.fold(common).values() if e.get("retry")], (
        "no conflict retry is queued"
    )


def test_a_refused_refresh_keeps_the_conflict_deferral_and_says_why(common):
    _record(common, "L-2")
    _enqueue(common, ["L-2"])
    refresh = Refresh(1, "refused: lease L-2 is dirty in . (1 .M a.txt), so it is not refreshed\n")
    lq.drain(common, run_batch=_batch([CONFLICT], 1), run_then=_no_then, run_refresh=refresh)
    assert "L-2 deferred .claude/hooks/stop/wl_checks.py; its picks are taken back" in _status(
        common
    )
    log = (common / lq.LOG_DIR / "1.retry.log").read_text(encoding="utf-8")
    assert "exited 1 (refused: lease L-2 is dirty" in log, log


def test_a_refresh_that_cannot_run_keeps_the_conflict_deferral_and_names_why(common):
    """Review ad120b49.1: the branch where the refresh raises."""
    _record(common, "L-2")
    _enqueue(common, ["L-2"])

    def broken(_entry, _lease_id, _path):
        raise OSError("no such file: ./run.sh")

    lq.drain(common, run_batch=_batch([CONFLICT], 1), run_then=_no_then, run_refresh=broken)
    assert "L-2 deferred .claude/hooks/stop/wl_checks.py; its picks are taken back" in _status(
        common
    )
    log = (common / lq.LOG_DIR / "1.retry.log").read_text(encoding="utf-8")
    assert "exited 255 (the refresh could not run: no such file: ./run.sh)" in log, log
    assert not [e for e in lq.fold(common).values() if e.get("retry")], "nothing is retried"


def _run_sh(tmp_path, body):
    root = tmp_path / "checkout"
    root.mkdir()
    script = root / "run.sh"
    script.write_text("#!/bin/sh\n" + body, encoding="utf-8")
    script.chmod(0o755)
    return root


def test_a_hung_refresh_is_killed_at_its_deadline(tmp_path, monkeypatch):
    """Review ad120b49.2: the drainer holds its lock while a refresh runs, so the refresh is bounded."""
    root = _run_sh(tmp_path, "sleep 19\n")
    monkeypatch.setattr(lq, "REFRESH_TIMEOUT", 1)
    path = tmp_path / "retry.log"
    started = time.monotonic()
    rc, output = REAL_REFRESH({"root": str(root)}, "L-1", path)
    assert time.monotonic() - started < 10, "the refresh outlived its deadline"
    assert rc == lq.proc.TIMEOUT_RC, (rc, output)
    assert "timed out after" in output, output
    assert "timed out after" in path.read_text(encoding="utf-8")


def test_control_a_refresh_inside_its_deadline_returns_its_own_rc_and_output(tmp_path, monkeypatch):
    root = _run_sh(tmp_path, 'echo "refreshed $3"\nexit 0\n')
    monkeypatch.setattr(lq, "REFRESH_TIMEOUT", 30)
    rc, output = REAL_REFRESH({"root": str(root)}, "L-1", tmp_path / "retry.log")
    assert (rc, output) == (0, "refreshed L-1\n")


# The journal rows of worklist #edc404a (2026-12-08, `.git/rediacc-land-queue.jsonl` lines 4161-4390), reasons cut short: leases 1081 (entries 888, 906), 1067 (entry 900) and 1093 (entry 904) were merged into the batches of entries 876, 895 and 904, deferred behind open areas, and their entries closed `done rc=1` as merged.
HOOK = "touches the open area family:ci-hook (gate(s) check:ci-hook-cross-os) and waits for that area's repair batch"
ANIM = "touches the open area plan:PLAN-run-animations.md (gate(s) check:ci-i18n-hashes) and waits for that area's repair batch"
PATHS = "touches the open area family:ci-paths (gate(s) check:ci-paths-origin) and waits for that area's repair batch"
EDC404A_JOURNAL = [
    {
        "event": "enqueue",
        "n": 876,
        "ids": ["d778be9d-1064", "d778be9d-1066"],
        "me": "d778be9d",
        "root": "/r",
        "then": None,
        "env": [],
    },
    {
        "event": "enqueue",
        "n": 888,
        "ids": ["d778be9d-1081"],
        "me": "d778be9d",
        "root": "/r",
        "then": None,
        "env": [],
    },
    {
        "event": "enqueue",
        "n": 895,
        "ids": ["d778be9d-1089"],
        "me": "d778be9d",
        "root": "/r",
        "then": None,
        "env": [],
    },
    {
        "event": "enqueue",
        "n": 900,
        "ids": ["d778be9d-1067"],
        "me": "d778be9d",
        "root": "/r",
        "then": None,
        "env": [],
    },
    {"event": "start", "n": 876},
    {"event": "start", "n": 888},
    {"event": "landed", "id": "d778be9d-1066", "n": 876},
    {"event": "deferred", "id": "d778be9d-1064", "n": 876, "prepick": False, "why": HOOK},
    {"event": "deferred", "id": "d778be9d-1081", "n": 876, "prepick": False, "why": ANIM},
    {"event": "batch", "n": 876, "rc": 1},
    {"event": "batch", "n": 888, "rc": 1},
    {"event": "done", "n": 876, "rc": 1, "why": ""},
    {"event": "done", "n": 888, "rc": 1, "why": "merged into entry 876 (log 876.log)"},
    {"event": "start", "n": 895},
    {"event": "start", "n": 900},
    {
        "event": "enqueue",
        "n": 904,
        "ids": ["d778be9d-1093"],
        "me": "d778be9d",
        "root": "/r",
        "then": None,
        "env": [],
    },
    {
        "event": "enqueue",
        "n": 906,
        "ids": ["d778be9d-1081"],
        "me": "d778be9d",
        "root": "/r",
        "then": None,
        "env": [],
    },
    {"event": "landed", "id": "d778be9d-1089", "n": 895},
    {"event": "deferred", "id": "d778be9d-1067", "n": 895, "prepick": False, "why": HOOK},
    {"event": "batch", "n": 895, "rc": 1},
    {"event": "batch", "n": 900, "rc": 1},
    {"event": "done", "n": 895, "rc": 1, "why": ""},
    {"event": "done", "n": 900, "rc": 1, "why": "merged into entry 895 (log 895.log)"},
    {"event": "start", "n": 904},
    {"event": "start", "n": 906},
    {"event": "deferred", "id": "d778be9d-1093", "n": 904, "prepick": False, "why": PATHS},
    {"event": "deferred", "id": "d778be9d-1081", "n": 904, "prepick": False, "why": ANIM},
    {"event": "batch", "n": 904, "rc": 1},
    {"event": "batch", "n": 906, "rc": 1},
    {"event": "done", "n": 904, "rc": 1, "why": ""},
    {"event": "done", "n": 906, "rc": 1, "why": "merged into entry 904 (log 904.log)"},
    {
        "event": "candidate",
        "area": "family:ci-paths",
        "id": "d778be9d-1093",
        "n": 904,
        "ok": False,
        "why": "its refresh onto the live tip exited 1",
    },
    {
        "event": "deferred",
        "id": "d778be9d-1093",
        "n": 904,
        "why": PATHS
        + "; tried as the repair of family:ci-paths: its refresh onto the live tip exited 1",
    },
    {
        "event": "recheck",
        "area": "family:ci-hook",
        "closed": False,
        "head": "958324f5",
        "ok": [],
        "red": ["check:ci-hook-cross-os fail"],
    },
    {
        "event": "recheck",
        "area": "family:ci-paths",
        "closed": False,
        "head": "958324f5",
        "ok": [],
        "red": ["check:ci-paths-origin fail"],
    },
    {
        "event": "recheck",
        "area": "plan:PLAN-run-animations.md",
        "closed": False,
        "head": "958324f5",
        "ok": [],
        "red": ["check:ci-i18n-hashes fail"],
    },
]
EDC404A_HELD = ("d778be9d-1067", "d778be9d-1081", "d778be9d-1093")


def _journal(common, rows):
    with open(common / lq.QUEUE, "a", encoding="utf-8") as out:
        out.write("".join(json.dumps(r, sort_keys=True) + "\n" for r in rows))


def test_edc404a_merged_entries_closed_after_a_deferral_keep_their_leases_listed(common):
    """Worklist #edc404a: the three leases the Stop hook called gone at 12:4xZ were still listed deferred by the queue; their entries closing `done rc=1` (merged) drops none of them. Only a later `landed` event, a new enqueue, or a collected lease record takes one off."""
    _open(common, "family:ci-hook", "family:ci-paths", "plan:PLAN-run-animations.md")
    _record(common, "d778be9d-1064", "d778be9d-1066", "d778be9d-1089", *EDC404A_HELD)
    _journal(common, EDC404A_JOURNAL)
    listed = lq.deferred_leases(common)
    for lease_id in EDC404A_HELD:
        assert lease_id in listed, (lease_id, sorted(listed))
    assert listed["d778be9d-1067"]["n"] == 895
    assert listed["d778be9d-1081"]["n"] == 904
    assert listed["d778be9d-1093"]["why"].startswith(PATHS)
    assert not set(EDC404A_HELD) & lq.queued_ids(common), "a deferred lease is listed, not queued"
    text = _status(common)
    for lease_id in EDC404A_HELD:
        assert "%s deferred touches the open area" % lease_id in text, text


def test_control_edc404a_a_landed_lease_still_leaves_the_queue(common):
    _record(common, "d778be9d-1064", "d778be9d-1066", "d778be9d-1089", *EDC404A_HELD)
    _journal(common, EDC404A_JOURNAL)
    _journal(common, [{"event": "landed", "id": "d778be9d-1067", "n": 933}])
    listed = lq.deferred_leases(common)
    assert "d778be9d-1067" not in listed
    assert "d778be9d-1066" not in listed
    assert "d778be9d-1089" not in listed
    assert {"d778be9d-1081", "d778be9d-1093"} <= set(listed)


# ---- a landed lease holds nothing back and claims no repair (worklist a43284ad)


def _git(cwd, *args):
    return subprocess.run(
        ["git", "-C", str(cwd), "-c", "user.name=t", "-c", "user.email=t@t", *args],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()


def _repair_tree(tmp_path):
    tree = tmp_path / "lease"
    tree.mkdir()
    _git(tree, "init", "-q")
    (tree / "f").write_text("0\n")
    _git(tree, "add", "f")
    _git(tree, "commit", "-q", "-m", "base")
    base = _git(tree, "rev-parse", "HEAD")
    (tree / "f").write_text("1\n")
    _git(tree, "commit", "-q", "-am", "fix: x\n\nLand-Repair: family:ci-gate\n")
    return tree, base, _git(tree, "rev-parse", "HEAD")


def test_the_repair_areas_of_a_landed_commit_are_not_claimed(common, tmp_path, monkeypatch):
    tree, base, sha = _repair_tree(tmp_path)
    _write = (common / lq.RECORD_DIR / "a-1.json").write_text
    _write(json.dumps({"path": str(tree), "base": {".": base}}), encoding="utf-8")
    monkeypatch.setattr(lq, "_still_unlanded", lambda _c, _i: [])
    assert lq.lease_repair_trailers(common, ["a-1"]) == set()
    monkeypatch.setattr(lq, "_still_unlanded", lambda _c, _i: [(tree, sha)])
    assert lq.lease_repair_trailers(common, ["a-1"]) == {"family:ci-gate"}


def test_a_dependency_the_land_reader_reads_as_landed_holds_nothing_back(tmp_path, monkeypatch):
    tree, _base, _sha = _repair_tree(tmp_path)
    dep = tmp_path / run.WORKTREES_REL / "dep"
    dep.parent.mkdir(parents=True)
    tree.rename(dep)
    live = tmp_path / "live"
    live.mkdir()
    _git(live, "init", "-q")
    # The plain history still calls the lease's commit unlanded (a rewritten twin landed under another sha); `land` reads it as landed.
    monkeypatch.setattr(run, "lease_unlanded", lambda _live, _id: [])
    assert run._tree_unlanded(tmp_path, dep) == []
    monkeypatch.setattr(
        run, "lease_unlanded", lambda _live, _id: [(dep, _git(dep, "rev-parse", "HEAD"))]
    )
    assert len(run._tree_unlanded(tmp_path, dep)) == 1


def test_the_real_land_reader_claims_only_the_repairs_still_to_land(tmp_path):
    """Review a6d93bac.2: no stand-in for the reader; `worktree_land_run.lease_unlanded` runs `worktree_lease._repo_plan` against a real main checkout whose branch holds one pick of the lease under `-x`."""
    live = tmp_path / "live"
    live.mkdir()
    _git(live, "init", "-q", "-b", "dev")
    (live / "f").write_text("0\n")
    _git(live, "add", "f")
    _git(live, "commit", "-q", "-m", "base")
    base = _git(live, "rev-parse", "HEAD")
    tree = tmp_path / "lease"
    _git(live, "worktree", "add", "-q", "--detach", str(tree))
    (tree / "f").write_text("1\n")
    _git(tree, "commit", "-q", "-am", "fix: landed\n\nLand-Repair: family:landed\n")
    landed = _git(tree, "rev-parse", "HEAD")
    (tree / "g").write_text("1\n")
    _git(tree, "add", "g")
    _git(tree, "commit", "-q", "-m", "fix: open\n\nLand-Repair: family:open\n")
    still = _git(tree, "rev-parse", "HEAD")
    common = live / ".git"
    (common / lq.RECORD_DIR).mkdir()
    (common / lq.RECORD_DIR / "a-1.json").write_text(
        json.dumps({"id": "a-1", "path": str(tree), "base": {".": base}}), encoding="utf-8"
    )
    assert lq.lease_repair_trailers(common, ["a-1"]) == {"family:landed", "family:open"}, (
        "control: with nothing landed, both commits still have to land"
    )
    _git(live, "cherry-pick", "-x", landed)
    assert [sha for _tree, sha in lq._still_unlanded(common, "a-1")] == [still]
    assert lq.lease_repair_trailers(common, ["a-1"]) == {"family:open"}
