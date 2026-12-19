"""The retirement verb (agent/plans/PLAN-worklist-retirement.md WR1): admission per class, the defect rule, the store's tomb and its undo, and compaction."""

from __future__ import annotations

import types

import pytest
import wl_retire as WR
import wl_store as S

ME = "cafe0004"
LANDED = "a" * 40


class FakeLanded:
    def landed(self, token):
        return LANDED.startswith(token)


@pytest.fixture
def store(tmp_path, monkeypatch):
    d = tmp_path / "store"
    d.mkdir()
    proj = tmp_path / "proj"
    proj.mkdir()
    (proj / "src").mkdir()
    (proj / "src" / "x.py").write_text("one\ntwo\n")
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(d))
    monkeypatch.setenv("TMPDIR", str(tmp_path))
    monkeypatch.setenv("WORKLIST_READ_MEMO", "off")
    monkeypatch.setenv("WORKLIST_SESSION_ID", ME + "-1111-2222-3333-444444444444")
    return types.SimpleNamespace(root=proj, wl=tmp_path / "WORKLIST.md")


def _admit(
    store, text, verdict, evidence, open_ids=(), batch=(), plan_sigs=None, trees=(), state=" "
):
    return WR.admit(
        store.root,
        FakeLanded(),
        {"id": "11112222", "state": state, "text": text, "owner": ME},
        {"verdict": verdict, "evidence": evidence},
        set(open_ids),
        set(batch),
        plan_sigs or {},
        set(trees),
    )


def test_done_admits_a_landed_sha_or_a_resolving_file_line_and_nothing_else(store):
    assert _admit(store, "fix x", "DONE", "landed as %s" % LANDED[:10])[0] == "done-sha"
    assert _admit(store, "fix x", "DONE", "see src/x.py:2")[0] == "done-file"
    assert _admit(store, "fix x", "DONE", "landed as bbbbbbbbbb")[0] is None
    assert _admit(store, "fix x", "DONE", "see src/x.py:9")[0] is None
    assert _admit(store, "fix x", "DONE", "the agent reported it")[0] is None


def test_a_row_naming_a_defect_never_retires_on_provenance_alone(store):
    """The rule the sweep's spot check bought: an old report fragment naming a bug is not proof the bug is gone."""
    text = "`wl_x.py:10` still reads the transcript from cwd  [report-fold:abc from agent a1]"
    cls, why = _admit(store, text, "OBSOLETE", "report-fold note of a finished agent")
    assert cls is None
    assert "names a defect" in why
    assert _admit(store, text, "OBSOLETE", "fixed in %s" % LANDED[:12])[0] == "obsolete-proven"


def test_bookkeeping_retires_only_with_no_lease_tree_left(store):
    text = "writer PLAN-x W1 round 52cd9ff4, agent a49751ec72b36fcf2, lease d778be9d-1234"
    assert _admit(store, text, "OBSOLETE", "finished worker")[0] == "bookkeeping"
    cls, why = _admit(store, text, "OBSOLETE", "finished worker", trees={"d778be9d-1234"})
    assert cls is None
    assert "still has a tree" in why


def test_a_duplicate_needs_an_original_that_stays_open(store):
    assert (
        _admit(store, "dup", "DUPLICATE", "same as #aaaa1111", open_ids={"aaaa1111"})[0]
        == "duplicate"
    )
    assert (
        _admit(
            store,
            "dup",
            "DUPLICATE",
            "same as #aaaa1111",
            open_ids={"aaaa1111"},
            batch={"aaaa1111"},
        )[0]
        is None
    )
    sigs = {"PLAN-x": {"deadbeef"}}
    assert (
        _admit(store, "dup", "DUPLICATE", "box PLAN-x.md#deadbeef", plan_sigs=sigs)[0]
        == "duplicate"
    )


def test_only_open_rows_and_retirable_verdicts_are_admitted(store):
    assert _admit(store, "x", "DONE", LANDED[:10], state="x")[0] is None
    assert _admit(store, "x", "DONE", LANDED[:10], state=">")[0] is None
    assert _admit(store, "x", "VALID", LANDED[:10])[0] is None
    assert _admit(store, "x", "UNSURE", LANDED[:10])[0] is None


def test_a_retired_batch_folds_to_state_tilde_survives_compaction_and_unretires(store):
    keep = S.add_item(store.wl, ME, "keep me", root=store.root)
    gone = S.add_item(store.wl, ME, "retire me", root=store.root)
    S.retire_items(store.wl, ME, [(gone, "retire:done-sha commit abc")], "batch-1")
    fold = S.load(store.wl, sync=False)
    assert gone not in {r["id"] for r in fold.items}, "a retired row is no live item"
    retired = {r["id"]: r for r in fold.retired}
    assert retired[gone]["state"] == "~"
    assert retired[gone]["retire_batch"] == "batch-1"
    assert {r["id"]: r for r in fold.items}[keep]["state"] == " "
    snap = S.snapshot_events(fold)
    add = next(e for e in snap if e.get("ev") == "add" and e.get("id") == gone)
    assert add["s"] == "~"
    assert add["rb"] == "batch-1"
    S.compact(store.wl)
    assert gone in {r["id"] for r in S.load(store.wl, sync=False).retired}, (
        "a compaction keeps the retired batch"
    )
    S.unretire_items(store.wl, ME, [gone])
    rows = {r["id"]: r for r in S.load(store.wl, sync=False).items}
    assert rows[gone]["state"] == " "
    assert "retire_batch" not in rows[gone]


def test_unretire_leaves_a_row_in_any_other_state_alone(store):
    rid = S.add_item(store.wl, ME, "open row", root=store.root)
    S.unretire_items(store.wl, ME, [rid])
    assert {r["id"]: r for r in S.load(store.wl, sync=False).items}[rid]["state"] == " "
