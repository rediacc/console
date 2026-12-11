"""Land-queue batches grouped by area: a combination red in one package cannot hold the leases of another."""

from __future__ import annotations

import pytest

from rediacc_ci.dev import land_delta, land_groups
from rediacc_ci.dev import land_queue as lq
from rediacc_ci.tests import test_dev_land_queue as base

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


def test_one_entry_of_two_areas_gives_two_batches(queue_dir, monkeypatch):
    table = {"a1": ACCOUNT, "c1": CLI, "a2": ACCOUNT, "c2": CLI, "a3": ACCOUNT}
    _inputs(monkeypatch, table)
    _enqueue(queue_dir, list(table))
    runs = base.FakeRuns()
    assert lq.drain(queue_dir, runs.batch, runs.then) == 0
    assert runs.calls == [["a1", "a2", "a3"], ["c1", "c2"]]


def test_separate_entries_join_only_when_they_share_an_area(queue_dir, monkeypatch):
    table = {"a1": ACCOUNT, "c1": CLI, "a2": ACCOUNT}
    _inputs(monkeypatch, table)
    for lease_id in table:
        _enqueue(queue_dir, [lease_id])
    runs = base.FakeRuns()
    lq.drain(queue_dir, runs.batch, runs.then)
    assert runs.calls == [["a1", "a2"], ["c1"]]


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
    assert runs.calls == [["r-1", "c1"], ["a1", "a2"]]


def test_leases_with_no_readable_paths_keep_the_plain_cap(queue_dir, monkeypatch):
    _inputs(monkeypatch, {})
    ids = ["l-%02d" % i for i in range(20)]
    _enqueue(queue_dir, ids)
    runs = base.FakeRuns()
    lq.drain(queue_dir, runs.batch, runs.then)
    assert runs.calls == [ids[:12], ids[12:]]
