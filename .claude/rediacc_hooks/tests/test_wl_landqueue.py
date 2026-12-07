"""The Stop hook names a lease with unlanded commits that the land queue dropped: neither queued, deferred-listed nor held (worklist #ae2c208c)."""

from __future__ import annotations

import pytest

from rediacc_hooks.tests import wlfix

LQ = wlfix.import_wl("wl_landqueue")
land_queue = LQ._land_queue()


def _row(lease_id, commits=True, hold=None):
    return {"id": lease_id, "commits": {".": ["a" * 40]} if commits else {}, "hold": hold}


@pytest.fixture
def common(tmp_path, monkeypatch):
    """A git common dir under tmp; the caller's tree is a main checkout (its `.git` a directory), so `land_queue.queue_root` answers the same in the main checkout and in a lease."""
    checkout = tmp_path / "checkout"
    (checkout / ".git").mkdir(parents=True)
    monkeypatch.setattr(land_queue.paths, "repo_root", lambda: checkout)
    path = tmp_path / "git-common"
    (path / land_queue.RECORD_DIR).mkdir(parents=True)
    for lease_id in ("Q-1", "D-1", "X-1", "H-1", "P-1", "A-1"):
        (path / land_queue.RECORD_DIR / ("%s.json" % lease_id)).write_text("{}", encoding="utf-8")
    return path


def _deferred(common, lease_id):
    land_queue.enqueue(common, [lease_id], "me", None, spawn=lambda _c: None)

    def run(_entry, path):
        with open(path, "a", encoding="utf-8") as out:
            out.write("deferred: lease %s: a.py; its picks are taken back\n" % lease_id)
        return 1

    land_queue.drain(common, run_batch=run, run_then=lambda *_a: 0)


def test_only_the_dropped_lease_is_named(common):
    _deferred(common, "D-1")
    land_queue.enqueue(common, ["Q-1"], "me", None, spawn=lambda _c: None)
    got = {
        "unlanded": [_row("Q-1"), _row("D-1"), _row("X-1"), _row("E-1", commits=False)],
        "parked": [{"id": "P-1"}],
        "armed": [dict(_row("A-1"))],
    }
    assert LQ.check(got, common) == ["X-1"]
    text = LQ.lines(LQ.check(got, common), "deadbeef")
    assert "LAND QUEUE DROPPED 1 lease(s)" in text
    assert "./run.sh worktree land --queue X-1 --me deadbeef" in text


def test_queued_and_held_leases_are_not_named(common):
    land_queue.enqueue(common, ["Q-1"], "me", None, spawn=lambda _c: None)
    rows = [_row("Q-1"), _row("H-1", hold={"reason": "waits", "note": ""})]
    queued, deferred = LQ.queue_view(common)
    assert LQ.dropped(rows, queued, deferred) == []
    assert LQ.dropped(rows, queued, deferred, held=["Q-1"]) == []


def test_a_lease_listing_row_reads_its_unlanded_map():
    rows = [{"id": "X-1", "unlanded": {".": ["b" * 40]}, "hold": None}]
    assert LQ.dropped(rows, set(), {}) == ["X-1"]
    assert LQ.lines([], "deadbeef") == ""


def test_a_lease_named_deferred_by_its_batch_is_not_dropped_until_it_lands(common):
    _deferred(common, "D-1")
    assert LQ.check({"unlanded": [_row("D-1")]}, common) == []
    (common / land_queue.RECORD_DIR / "D-1.json").unlink()
    # Record gone but commits still unlanded: the listing no longer covers it, so the hook names it.
    assert LQ.check({"unlanded": [_row("D-1")]}, common) == ["D-1"]


def test_main_exits_1_naming_a_dropped_lease(common, monkeypatch, tmp_path, capsys):
    """Review 0b54773b.4: the command form's exit codes, 1 for a dropped lease."""
    monkeypatch.setattr(LQ, "_common_dir", lambda: common)
    listing = tmp_path / "leases.json"
    listing.write_text('[{"id": "X-1", "commits": {".": ["%s"]}}]' % ("a" * 40), encoding="utf-8")
    assert LQ.main(["wl_landqueue.py", str(listing)]) == 1
    assert "X-1" in capsys.readouterr().out


def test_control_main_exits_0_when_every_lease_is_queued(common, monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(LQ, "_common_dir", lambda: common)
    land_queue.enqueue(common, ["Q-1"], "me", None, spawn=lambda _c: None)
    listing = tmp_path / "leases.json"
    listing.write_text('[{"id": "Q-1", "commits": {".": ["%s"]}}]' % ("a" * 40), encoding="utf-8")
    assert LQ.main(["wl_landqueue.py", str(listing)]) == 0
    assert "every unlanded lease is queued" in capsys.readouterr().out


def test_main_exits_2_on_a_bad_call(tmp_path, capsys):
    assert LQ.main(["wl_landqueue.py"]) == 2
    assert "usage:" in capsys.readouterr().err
    listing = tmp_path / "leases.json"
    listing.write_text("{}", encoding="utf-8")
    assert LQ.main(["wl_landqueue.py", str(listing)]) == 2
    assert "not a JSON list" in capsys.readouterr().err


def test_check_at_stands_down_outside_a_git_repo(tmp_path):
    """A project root that is not a git repo has no lease to drop: no raise, nothing named."""
    got = {"unlanded": [_row("Z-1")]}
    assert LQ.check_at(got, tmp_path) == []


def test_check_at_reads_the_common_dir_through_git_run(common, monkeypatch, tmp_path):
    """check_at asks the owned `wl_core.git_run` for the common dir; the direct `land_queue.common_dir` path would raise here."""
    calls = []

    def planted(root, args, **_kw):
        calls.append((root, list(args)))
        return 0, (str(common) + "\n").encode()

    def direct(_root):
        raise AssertionError("check_at must not use land_queue.common_dir")

    monkeypatch.setattr(LQ.wl_core, "git_run", planted)
    monkeypatch.setattr(land_queue, "common_dir", direct)
    got = {"unlanded": [_row("Z-1")]}
    assert LQ.check_at(got, tmp_path) == LQ.check(got, common) == ["Z-1"]
    assert calls == [(tmp_path, ["rev-parse", "--path-format=absolute", "--git-common-dir"])]


def test_check_at_names_a_git_that_cannot_run(monkeypatch, tmp_path, capsys):
    """git_run answering None stands the check down and names the failure on stderr."""
    monkeypatch.setattr(LQ.wl_core, "git_run", lambda *_a, **_k: None)
    assert LQ.check_at({"unlanded": [_row("Z-1")]}, tmp_path) == []
    assert "git could not run" in capsys.readouterr().err
