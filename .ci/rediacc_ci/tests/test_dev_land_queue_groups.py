"""Land-queue batches: since PLAN-land-queue-speed-2.md QS5 (ASKED:2026-12-19T17:56Z) a batch mixes areas up to an adaptive limit, links keep leases together, and `land_groups.groups(by_area=True)` keeps the per-area packing for its other callers."""

from __future__ import annotations

import json
import subprocess

import pytest

from rediacc_ci.dev import land_delta, land_groups
from rediacc_ci.dev import land_queue as lq
from rediacc_ci.tests import test_dev_land_queue as base

# A stored limit of 2 in the form `land_groups.batch_limit` reads.
LIMIT_TWO = json.dumps({"limit": 2, "v": land_groups.SIZE_VERSION}) + "\n"
ACCOUNT = ["private/account/src/a.ts"]
CLI = ["packages/cli/src/c.ts"]


@pytest.fixture(autouse=True)
def _guards(monkeypatch):
    """The drainer's refresh and push defaults and the ambient forwarded names, as the queue suite fences them."""
    for name in lq.forwarded_env_names():
        monkeypatch.delenv(name)

    def no_refresh(_entry, lease_id, _path):
        raise AssertionError("no refresh here (%s)" % lease_id)

    monkeypatch.setattr(lq, "default_refresh", no_refresh)
    monkeypatch.setattr(lq, "CiQuickPush", _NoPush)


class _NoPush:
    def __getattr__(self, name):
        raise AssertionError("no full check run here (%s)" % name)


@pytest.fixture
def queue_dir(tmp_path, monkeypatch):
    path = tmp_path / "git-common"
    path.mkdir()
    checkout = tmp_path / "checkout"
    (checkout / ".git").mkdir(parents=True)
    monkeypatch.setattr(lq.paths, "repo_root", lambda: checkout)
    return path


def _inputs(monkeypatch, table, links=None):
    """Plant what `lease_group_inputs` reads: `{lease id: [paths]}` and `{lease id: Link}`."""
    links = links or {}

    def read(_common, ids):
        return (
            {i: table[i] for i in ids if i in table},
            {i: links.get(i, land_delta.Link(i)) for i in ids if i in table},
        )

    monkeypatch.setattr(lq, "lease_group_inputs", read, raising=False)


def _enqueue(queue_dir, ids, **kw):
    lq.enqueue(queue_dir, ids, "me", None, spawn=lambda _c: None, **kw)


def test_groups_split_by_package_and_chunk_to_four():
    paths = {"a1": ACCOUNT, "c1": CLI, "a2": ACCOUNT, "a3": ACCOUNT, "a4": ACCOUNT, "a5": ACCOUNT}
    got = land_groups.groups(list(paths), paths, {})
    assert got == [["a1", "a2", "a3", "a4"], ["c1"], ["a5"]]


def test_groups_never_split_a_dependency_pair_or_a_land_group():
    paths = {"a1": ACCOUNT, "c1": CLI, "a2": ACCOUNT, "c2": CLI, "d1": ["docs/x.md"]}
    links = {"a1": land_delta.Link("a1", ("c1",)), "a2": land_delta.Link("a2", (), "g")}
    links["d1"] = land_delta.Link("d1", (), "g")
    got = land_groups.groups(list(paths), paths, links, cap=2)
    assert next(g for g in got if "a1" in g) == ["a1", "c1"]
    assert next(g for g in got if "a2" in g) == ["a2", "d1"]


def test_one_entry_of_two_areas_is_one_mixed_batch(queue_dir, monkeypatch):
    table = {"a1": ACCOUNT, "c1": CLI, "a2": ACCOUNT, "c2": CLI, "a3": ACCOUNT}
    _inputs(monkeypatch, table)
    _enqueue(queue_dir, list(table))
    runs = base.FakeRuns()
    assert lq.drain(queue_dir, runs.batch, runs.then) == 0
    assert runs.calls == [["a1", "c1", "a2", "c2", "a3"]]


def test_a_mixed_batch_stops_at_the_adaptive_limit(queue_dir, monkeypatch):
    """QS5: the stored limit, not the area, bounds a batch; the rest queue as the next entry in order."""
    (queue_dir / land_groups.SIZE_FILE).write_text(LIMIT_TWO)
    table = {"a1": ACCOUNT, "c1": CLI, "a2": ACCOUNT, "c2": CLI, "a3": ACCOUNT}
    _inputs(monkeypatch, table)
    _enqueue(queue_dir, list(table))
    runs = base.FakeRuns()
    lq.drain(queue_dir, runs.batch, runs.then)
    assert runs.calls == [["a1", "c1"], ["a2", "c2"], ["a3"]]


def test_separate_entries_of_any_area_join(queue_dir, monkeypatch):
    table = {"a1": ACCOUNT, "c1": CLI, "a2": ACCOUNT}
    _inputs(monkeypatch, table)
    for lease_id in table:
        _enqueue(queue_dir, [lease_id])
    runs = base.FakeRuns()
    lq.drain(queue_dir, runs.batch, runs.then)
    assert runs.calls == [["a1", "c1", "a2"]]


def test_control_separate_entries_still_stop_at_the_limit(queue_dir, monkeypatch):
    (queue_dir / land_groups.SIZE_FILE).write_text(LIMIT_TWO)
    table = {"a1": ACCOUNT, "c1": CLI, "a2": ACCOUNT}
    _inputs(monkeypatch, table)
    for lease_id in table:
        _enqueue(queue_dir, [lease_id])
    runs = base.FakeRuns()
    lq.drain(queue_dir, runs.batch, runs.then)
    assert runs.calls == [["a1", "c1"], ["a2"]]


def test_a_dependency_pair_across_areas_stays_in_one_batch(queue_dir, monkeypatch):
    table = {"a1": ACCOUNT, "c1": CLI, "a2": ACCOUNT, "a3": ACCOUNT, "a4": ACCOUNT}
    _inputs(monkeypatch, table, {"a1": land_delta.Link("a1", ("c1",))})
    _enqueue(queue_dir, list(table))
    runs = base.FakeRuns()
    lq.drain(queue_dir, runs.batch, runs.then)
    assert any({"a1", "c1"} <= set(call) for call in runs.calls)
    assert sorted(i for call in runs.calls for i in call) == sorted(table)


def test_a_repair_still_leads(queue_dir, monkeypatch):
    base.open_area(queue_dir, "pkg:packages/cli")
    reader = base.trailers_of({"r-1": "pkg:packages/cli"})
    table = {"a1": ACCOUNT, "a2": ACCOUNT, "c1": CLI, "r-1": CLI}
    _inputs(monkeypatch, table)
    _enqueue(queue_dir, ["a1", "a2"], trailers=reader)
    _enqueue(queue_dir, ["c1"], trailers=reader)
    _enqueue(queue_dir, ["r-1"], trailers=reader)
    runs = base.FakeRuns()
    lq.drain(queue_dir, runs.batch, runs.then)
    assert runs.calls == [["r-1", "a1", "a2", "c1"]], "the repair still leads its batch"


def test_leases_with_no_readable_paths_keep_the_plain_cap(queue_dir, monkeypatch):
    _inputs(monkeypatch, {})
    ids = ["l-%02d" % i for i in range(20)]
    _enqueue(queue_dir, ids)
    runs = base.FakeRuns()
    lq.drain(queue_dir, runs.batch, runs.then)
    assert runs.calls == [ids[:12], ids[12:]]


def test_an_area_less_batch_takes_an_entry_with_readable_paths(queue_dir, monkeypatch):
    """Since QS5 areas no longer split batches, so the 750ae527.2 rule (an area-less batch took no readable entry) is retired with it. Was: review 750ae527.2: a batch whose leases git cannot read joins only entries with no readable paths either, so a readable entry never shares its batch, and its red, with no area in common."""
    _inputs(monkeypatch, {"c1": CLI})
    for lease_id in ("x1", "c1", "x2"):
        _enqueue(queue_dir, [lease_id])
    runs = base.FakeRuns()
    lq.drain(queue_dir, runs.batch, runs.then)
    assert runs.calls == [["x1", "c1", "x2"]]


def test_an_area_less_batch_takes_a_linked_entry_with_readable_paths(queue_dir, monkeypatch):
    """Review 06eb8ba0.1: a linked entry joins an area-less batch whatever its paths, and the batch then holds its area, so a later area-less entry waits for the next batch."""
    _inputs(monkeypatch, {"c1": CLI}, {"c1": land_delta.Link("c1", ("x1",))})
    for lease_id in ("x1", "c1", "x2"):
        _enqueue(queue_dir, [lease_id])
    runs = base.FakeRuns()
    lq.drain(queue_dir, runs.batch, runs.then)
    assert runs.calls == [["x1", "c1", "x2"]]


def test_the_merge_reads_the_pending_entries_before_it_takes_the_queue_lock(queue_dir, monkeypatch):
    """Review 06eb8ba0.2: the `git log` of every same-key pending entry runs outside QUEUE_LOCK."""
    held = []
    real_flock = lq._flock

    class Tracked:
        def __init__(self, path):
            self.inner = real_flock(path)

        def __enter__(self):
            held.append(True)
            return self.inner.__enter__()

        def __exit__(self, *exc):
            held.pop()
            return self.inner.__exit__(*exc)

    under_lock = []

    def read(_common, ids):
        under_lock.append((tuple(ids), bool(held)))
        return dict.fromkeys(ids, CLI), {i: land_delta.Link(i) for i in ids}

    monkeypatch.setattr(lq, "lease_group_inputs", read, raising=False)
    for lease_id in ("c1", "c2"):
        _enqueue(queue_dir, [lease_id])
    first = lq.fold(queue_dir)
    entry = min(first.values(), key=lambda e: e["n"])
    monkeypatch.setattr(lq, "_flock", Tracked)
    under_lock.clear()
    lq._merge_pending(queue_dir, entry)
    assert under_lock, "the inputs were read"
    assert not any(locked for _ids, locked in under_lock), under_lock


def test_an_entry_enqueued_after_the_pre_lock_read_is_read_under_the_lock(queue_dir, monkeypatch):
    """Review cdbfef63.1: an entry that enqueues between the pre-lock read and the lock still joins, read under the lock."""
    _inputs(monkeypatch, {"c1": CLI, "c2": CLI})
    _enqueue(queue_dir, ["c1"])
    entry = min(lq.fold(queue_dir).values(), key=lambda e: e["n"])
    real = lq.lease_group_inputs

    def late(common, ids):
        if tuple(ids) == ("c1",) and not any(e["ids"] == ["c2"] for e in lq.fold(common).values()):
            _enqueue(queue_dir, ["c2"])
        return real(common, ids)

    monkeypatch.setattr(lq, "lease_group_inputs", late)
    assert ["c2"] in [e["ids"] for e in lq._merge_pending(queue_dir, entry)]


# ---- the real reader of paths and trailers (review 750ae527.1, 750ae527.3)


def _git(cwd, *args):
    return subprocess.run(
        ["git", "-C", str(cwd), "-c", "user.name=t", "-c", "user.email=t@t", *args],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()


def _lease(common, tmp_path, lease_id, rel, message):
    """A lease tree with one commit changing `rel` under `message`, and its record under `common`."""
    tree = tmp_path / lease_id
    tree.mkdir()
    _git(tree, "init", "-q")
    _git(tree, "commit", "-q", "--allow-empty", "-m", "base")
    base_sha = _git(tree, "rev-parse", "HEAD")
    (tree / rel).parent.mkdir(parents=True, exist_ok=True)
    (tree / rel).write_text("x\n", encoding="utf-8")
    _git(tree, "add", rel)
    _git(tree, "commit", "-q", "-m", message)
    (common / lq.RECORD_DIR).mkdir(exist_ok=True)
    (common / lq.RECORD_DIR / ("%s.json" % lease_id)).write_text(
        json.dumps({"path": str(tree), "base": {".": base_sha}}), encoding="utf-8"
    )


def test_the_real_reader_takes_paths_and_link_trailers_from_the_lease(queue_dir, tmp_path):
    _lease(
        queue_dir,
        tmp_path,
        "a-1",
        CLI[0],
        "feat: x\n\nDepends-On-Lease: b-1\nLand-Group: g\n",
    )
    _lease(queue_dir, tmp_path, "b-1", ACCOUNT[0], "feat: y\n")
    paths_of, links = lq.lease_group_inputs(queue_dir, ["a-1", "b-1"])
    assert paths_of == {"a-1": CLI, "b-1": ACCOUNT}
    assert links["a-1"] == land_delta.Link("a-1", ("b-1",), "g")
    assert links["b-1"] == land_delta.Link("b-1")
    assert lq._area_split(queue_dir, ["a-1", "b-1"]) == [["a-1", "b-1"]], (
        "the Depends-On-Lease trailer read from the log keeps the pair in one batch"
    )


def test_control_the_real_reader_mixes_two_areas_with_no_link(queue_dir, tmp_path):
    _lease(queue_dir, tmp_path, "a-1", CLI[0], "feat: x\n")
    _lease(queue_dir, tmp_path, "b-1", ACCOUNT[0], "feat: y\n")
    assert lq._area_split(queue_dir, ["a-1", "b-1"]) == [["a-1", "b-1"]]
    assert lq._area_split(queue_dir, ["a-1", "b-1"], cap=1) == [["a-1"], ["b-1"]]


def test_a_lease_whose_log_git_cannot_read_counts_as_unreadable(queue_dir, tmp_path, monkeypatch):
    _lease(queue_dir, tmp_path, "a-1", CLI[0], "feat: x\n\nDepends-On-Lease: b-1\n")
    real = lq.git_bounded.run

    def no_log(argv, **kw):
        if "log" in argv:
            return subprocess.CompletedProcess(argv, 128, "", "fatal: log refused")
        return real(argv, **kw)

    monkeypatch.setattr(lq.git_bounded, "run", no_log)
    paths_of, links = lq.lease_group_inputs(queue_dir, ["a-1"])
    assert paths_of == {}, "a lease with paths but no readable trailers is area-less, not half-read"
    assert links == {}


def test_the_limit_is_pinned_at_the_cap_and_only_a_red_batch_halves_it(tmp_path):
    """Operator ruling ASKED:2026-12-19T17:56Z: the limit stands at MIXED_CAP; a batch red after its picks halves it, never under MIXED_FLOOR, and ONE clean batch puts it back (the first form climbed by 2)."""
    assert land_groups.batch_limit(tmp_path) == land_groups.MIXED_CAP == 8
    assert land_groups.record_batch(tmp_path, True) == 8
    assert land_groups.record_batch(tmp_path, False) == 4
    assert land_groups.record_batch(tmp_path, False) == 2
    assert land_groups.record_batch(tmp_path, False) == land_groups.MIXED_FLOOR
    assert land_groups.batch_limit(tmp_path) == land_groups.MIXED_FLOOR
    assert land_groups.record_batch(tmp_path, True) == land_groups.MIXED_CAP
    assert land_groups.batch_limit(tmp_path) == land_groups.MIXED_CAP


def test_a_record_of_the_first_form_is_not_read(tmp_path):
    """The record deferrals halved to 2 (2026-12-21) carries no version, so the limit starts at the cap again."""
    (tmp_path / land_groups.SIZE_FILE).write_text('{"limit": 2}\n')
    assert land_groups.batch_limit(tmp_path) == land_groups.MIXED_CAP


def test_control_a_record_of_this_form_is_read(tmp_path):
    (tmp_path / land_groups.SIZE_FILE).write_text(LIMIT_TWO)
    assert land_groups.batch_limit(tmp_path) == 2


def test_control_an_unreadable_limit_reads_as_the_cap(tmp_path):
    (tmp_path / land_groups.SIZE_FILE).write_text("not json")
    assert land_groups.batch_limit(tmp_path) == land_groups.MIXED_CAP


PICKED = "step pick abc rc=0 1s\nstep picks a-1 rc=0 1s\n"


def test_only_a_red_after_the_picks_reads_as_a_red_batch(tmp_path):
    log = tmp_path / "1.log"
    log.write_text("step phase base rc=0 1s\nbatch rc=1\n")
    assert lq.size_outcome(1, log) is None, "no pick: the batch says nothing about size"
    log.write_text(PICKED + "deferred: lease b-1: uncommitted work (? x)\nbatch rc=1\n")
    assert lq.size_outcome(1, log) is None, "a deferral is no red of the batch's size"
    log.write_text(PICKED + "unjudged: lease a-1: UNJUDGED: the run was killed\nbatch rc=1\n")
    assert lq.size_outcome(1, log) is None, "an unjudged lease is no red"
    log.write_text(PICKED + "stop: the generated outputs x are left uncommitted\nbatch rc=1\n")
    assert lq.size_outcome(1, log) is None, "a stop is no red"
    log.write_text(
        PICKED + "red: lease a-1: new red: check:x; its ticks are withheld\nbatch rc=1\n"
    )
    assert lq.size_outcome(1, log) is None, "a red pinned on one lease keeps the limit"
    log.write_text(
        PICKED
        + "red: lease a-1: new red: check:x; its ticks are withheld\n"
        + "red: lease b-1: new red: check:x; its ticks are withheld\nbatch rc=1\n"
    )
    assert lq.size_outcome(1, log) is False, "CONTROL: a red that stayed with the batch halves"
    log.write_text(PICKED + "batch rc=0\n")
    assert lq.size_outcome(0, log) is True
    assert lq.size_outcome(0, tmp_path / "missing.log") is None


class _LogRuns(base.FakeRuns):
    """A batch runner that writes `lines[first lease id]` to the batch log before its scripted rc."""

    def __init__(self, rcs, lines):
        super().__init__(rcs)
        self.lines = lines

    def batch(self, entry, log_path):
        with open(log_path, "a", encoding="utf-8") as out:
            out.write(self.lines.get(entry["ids"][0], ""))
        return super().batch(entry, log_path)


def test_the_drainer_keeps_the_limit_after_a_batch_that_only_deferred(queue_dir, monkeypatch):
    """The wiring: a batch that picked and exited 1 on a deferral leaves the stored limit alone."""
    _inputs(monkeypatch, {"a1": ACCOUNT})
    _enqueue(queue_dir, ["a1"])
    runs = _LogRuns({"a1": 1}, {"a1": PICKED + "deferred: lease zz: uncommitted work (? x)\n"})
    lq.drain(queue_dir, runs.batch, runs.then)
    assert runs.calls == [["a1"]]
    assert land_groups.batch_limit(queue_dir) == land_groups.MIXED_CAP
    assert not (queue_dir / land_groups.SIZE_FILE).exists(), "nothing was recorded"


def test_the_drainer_keeps_the_limit_after_a_red_pinned_on_one_lease(queue_dir, monkeypatch):
    _inputs(monkeypatch, {"a1": ACCOUNT})
    _enqueue(queue_dir, ["a1"])
    runs = _LogRuns({"a1": 1}, {"a1": PICKED + "red: lease a1: new red: check:x; kept\n"})
    lq.drain(queue_dir, runs.batch, runs.then)
    assert land_groups.batch_limit(queue_dir) == land_groups.MIXED_CAP


def test_control_the_drainer_halves_the_limit_after_a_red_that_stayed_with_the_batch(
    queue_dir, monkeypatch
):
    _inputs(monkeypatch, {"a1": ACCOUNT, "a2": ACCOUNT})
    _enqueue(queue_dir, ["a1", "a2"])
    log = PICKED + "red: lease a1: new red: check:x; kept\nred: lease a2: new red: check:x; kept\n"
    runs = _LogRuns({"a1": 1, "a2": 1}, {"a1": log, "a2": log})
    lq.drain(queue_dir, runs.batch, runs.then)
    assert land_groups.batch_limit(queue_dir) == land_groups.MIXED_CAP // 2


def test_an_entry_that_does_not_fit_is_passed_over_and_a_later_one_joins(queue_dir, monkeypatch):
    """The merge used to end at the first entry that would overflow, so a two-lease entry behind the head kept the batch at one lease."""
    (queue_dir / land_groups.SIZE_FILE).write_text(LIMIT_TWO)
    table = {"a1": ACCOUNT, "c1": CLI, "a2": ACCOUNT, "c2": CLI}
    _inputs(monkeypatch, table)
    _enqueue(queue_dir, ["a1"])
    _enqueue(queue_dir, ["c1", "a2"])
    _enqueue(queue_dir, ["c2"])
    runs = base.FakeRuns()
    lq.drain(queue_dir, runs.batch, runs.then)
    assert runs.calls == [["a1", "c2"], ["c1", "a2"]]


def test_eight_single_entries_are_one_batch(queue_dir, monkeypatch):
    table = {"l%d" % i: (ACCOUNT if i % 2 else CLI) for i in range(9)}
    _inputs(monkeypatch, table)
    for lease_id in table:
        _enqueue(queue_dir, [lease_id])
    runs = base.FakeRuns()
    lq.drain(queue_dir, runs.batch, runs.then)
    assert [len(c) for c in runs.calls] == [8, 1]


def _floor_red(monkeypatch, red_ids, seen):
    """Plant `floor_reds`: the leases of `red_ids` fail their floor; `seen` collects each call's ids."""

    def floors(_common, _n, entry, *_a, **_kw):
        seen.append(list(entry["ids"]))
        return {i: "floor red (planted)" for i in entry["ids"] if i in red_ids}

    monkeypatch.setattr(lq, "floor_reds", floors)


def test_a_floor_red_is_refilled_from_the_pending_entries(queue_dir, monkeypatch):
    """A slot a floor red empties is filled from the queue (leases whose floor is known green, here planted): the batch pays its base and gate run whatever its size."""
    (queue_dir / land_groups.SIZE_FILE).write_text(LIMIT_TWO)
    table = {"a1": ACCOUNT, "c1": CLI, "a2": ACCOUNT}
    _inputs(monkeypatch, table)
    for lease_id in table:
        _enqueue(queue_dir, [lease_id])
    seen: list = []
    _floor_red(monkeypatch, {"a1"}, seen)
    monkeypatch.setattr(lq, "floor_known_green_ids", lambda _c, ids, _e, **_k: set(ids))
    runs = base.FakeRuns()
    lq.drain(queue_dir, runs.batch, runs.then)
    assert runs.calls == [["c1", "a2"]]
    assert seen == [["a1", "c1"], ["a2"]], "only the refill's leases are floored in its round"
    entries = lq.fold(queue_dir)
    assert all(entries[n]["state"] == "done" for n in (1, 2, 3)), entries
    assert "refill: entry 1 lost 1 lease(s)" in (lq._log_dir(queue_dir) / "drainer.log").read_text()


def test_control_no_floor_red_takes_no_refill(queue_dir, monkeypatch):
    (queue_dir / land_groups.SIZE_FILE).write_text(LIMIT_TWO)
    table = {"a1": ACCOUNT, "c1": CLI, "a2": ACCOUNT}
    _inputs(monkeypatch, table)
    for lease_id in table:
        _enqueue(queue_dir, [lease_id])
    seen: list = []
    _floor_red(monkeypatch, set(), seen)
    runs = base.FakeRuns()
    lq.drain(queue_dir, runs.batch, runs.then)
    assert runs.calls == [["a1", "c1"], ["a2"]]


def test_a_refill_leaves_a_linked_entry_for_the_next_batch(queue_dir, monkeypatch):
    """A lease tied to the batch is floored on one combined tree with its mates, so a refill never takes it alone; the control is the first merge, which takes it."""
    (queue_dir / land_groups.SIZE_FILE).write_text(LIMIT_TWO)
    table = {"c1": CLI, "a2": ACCOUNT, "c2": CLI}
    _inputs(monkeypatch, table, {"a2": land_delta.Link("a2", ("c1",))})
    _enqueue(queue_dir, ["a2"])
    _enqueue(queue_dir, ["c2"])
    head = {"n": 99, "ids": ["c1"], "me": "me", "root": lq.fold(queue_dir)[1]["root"], "env": []}
    refill = lq._merge_pending(queue_dir, head, have=["c1"], refill=True)
    assert [e["ids"] for e in refill] == [["c2"]]
    first = lq._merge_pending(queue_dir, head)
    assert [e["ids"] for e in first] == [["a2"]], "CONTROL: the first merge takes the linked entry"


def test_the_early_floors_cover_a_full_batch_whatever_the_limit(queue_dir, monkeypatch):
    (queue_dir / land_groups.SIZE_FILE).write_text(LIMIT_TWO)
    asked = {}

    def leases(_common, _entries, _skip, limit, _root):
        asked["limit"] = limit
        return []

    monkeypatch.setattr(lq, "early_floor_leases", leases)
    lq._start_early_floors(queue_dir, object(), {"ids": ["a1"], "n": 1}, {})
    assert asked == {"limit": land_groups.MIXED_CAP}
