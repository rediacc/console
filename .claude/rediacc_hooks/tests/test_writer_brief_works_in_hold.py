"""Review 35a72d00.1: `Works-In-Lease:` naming a held lease is refused; the overlap check exempts the named lease, so the hold is read where the exception is verified."""

from __future__ import annotations

import json
import types

from rediacc_hooks import guards

G = guards.load("block_writer_brief")
LEASE = "feedf00d-001"


def _core(tmp_path):
    git_dir = tmp_path / "git"
    git_dir.mkdir()
    return types.SimpleNamespace(_git_dirs=lambda _p: (git_dir, git_dir)), git_dir / G.RECORD_DIR


def _lease(store, tree, held=None):
    store.mkdir(parents=True)
    (store / (LEASE + ".json")).write_text(json.dumps({"path": str(tree)}), encoding="utf-8")
    if held is not None:
        (store / (LEASE + ".hold")).write_text(json.dumps({"reason": held}), encoding="utf-8")


def test_works_in_a_held_lease_is_refused_and_an_unheld_one_admitted(tmp_path):
    core, store = _core(tmp_path)
    tree = tmp_path / "tree"
    tree.mkdir()
    _lease(store, tree, held="wait for the docs pass")
    got = G.exception_problems(str(tmp_path), core, None, LEASE)
    assert len(got) == 1
    assert "held lease" in got[0]
    # CONTROL: the same lease without a hold verifies.
    (store / (LEASE + ".hold")).unlink()
    assert G.exception_problems(str(tmp_path), core, None, LEASE) == []
