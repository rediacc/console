"""The retirement verb (agent/plans/PLAN-worklist-retirement.md WR1): admission per class, the defect rule, the store's tomb and its undo, and compaction."""

from __future__ import annotations

import subprocess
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


def test_a_row_naming_a_defect_closes_as_done_only_on_a_landed_commit(store):
    """Review finding e1c52069.1: a file:line that exists says where the code is, not that the defect is gone."""
    text = "the land step still fails on a lease with no paths"
    cls, why = _admit(store, text, "DONE", "see src/x.py:2")
    assert cls is None
    assert "names a defect" in why
    assert _admit(store, text, "OBSOLETE", "see src/x.py:2")[0] is None
    assert _admit(store, text, "DONE", "fixed in %s" % LANDED[:10])[0] == "done-sha"
    # Review finding afb3d800.1: a landed sha cited after a resolving file:line still counts.
    assert _admit(store, text, "DONE", "src/x.py:2, fixed in %s" % LANDED[:10])[0] == "done-sha"
    # Review finding 0064ca58.1: the same for an OBSOLETE row naming a defect.
    assert (
        _admit(store, text, "OBSOLETE", "src/x.py:2, fixed in %s" % LANDED[:10])[0]
        == "obsolete-proven"
    )
    # CONTROL: a row naming no defect still closes on a resolving file:line.
    assert _admit(store, "add the land step summary", "DONE", "see src/x.py:2")[0] == "done-file"


def test_line_zero_is_no_resolving_file_line(store):
    """Review finding e1c52069.5."""
    assert not WR._resolves(store.root, "src/x.py", "0")
    assert WR._resolves(store.root, "src/x.py", "1")


def test_a_duplicate_of_a_row_judged_duplicate_in_the_same_run_is_refused(store):
    """Review finding e1c52069.2: A duplicates B and B duplicates C; whatever the order, A must not point at a row this run retires."""
    cls, why = WR.admit(
        store.root,
        FakeLanded(),
        {"id": "aaaa0001", "state": " ", "text": "dup", "owner": ME},
        {"verdict": "DUPLICATE", "evidence": "same as #bbbb0002"},
        {"aaaa0001", "bbbb0002", "cccc0003"},
        set(),
        {},
        set(),
        {"aaaa0001", "bbbb0002"},
    )
    assert cls is None
    assert why == "duplicate of nothing open"
    # CONTROL: B, whose original C is no duplicate itself, still retires.
    assert (
        WR.admit(
            store.root,
            FakeLanded(),
            {"id": "bbbb0002", "state": " ", "text": "dup", "owner": ME},
            {"verdict": "DUPLICATE", "evidence": "same as #cccc0003"},
            {"aaaa0001", "bbbb0002", "cccc0003"},
            set(),
            {},
            set(),
            {"aaaa0001", "bbbb0002"},
        )[0]
        == "duplicate"
    )


def test_landed_reads_a_real_git_log_and_its_cherry_pick_lines(tmp_path):
    """Review finding e1c52069.4: the real Landed, not the fake, against a repository with a cherry-picked commit."""
    repo = tmp_path / "r"
    repo.mkdir()

    def git(*a):
        return subprocess.run(
            ["git", "-C", str(repo), *a], check=True, capture_output=True, text=True
        ).stdout.strip()

    git("init", "-q", "-b", "main")
    git("config", "user.email", "t@example.invalid")
    git("config", "user.name", "t")
    (repo / "f").write_text("1\n")
    git("add", "f")
    git("commit", "-q", "-m", "one")
    head = git("rev-parse", "HEAD")
    picked = "d" * 40
    (repo / "f").write_text("2\n")
    git("commit", "-q", "-am", "two\n\n(cherry picked from commit %s)" % picked)
    landed = WR.Landed(str(repo))
    assert landed.landed(head[:10])
    assert landed.landed(picked[:12]), "a cherry-picked-from sha counts as landed"
    # CONTROL: a sha on no branch is not landed.
    assert not landed.landed("e" * 12)


def test_a_retired_markdown_row_keeps_its_retirement_through_a_snapshot():
    """Review finding e1c52069.3: snapshot_events skipped every non-cli row, so a retired markdown-origin row lost its tomb at compaction."""
    row = {
        "id": "md-key-1",
        "origin": "md",
        "state": "~",
        "owner": ME,
        "text": "an old markdown item",
        "first": "2026-12-01T00:00:00Z",
        "retire_batch": "batch-md",
        "retire_why": "retire:done-sha commit abc",
    }
    fold = types.SimpleNamespace(items=[], retired=[row], md_hash="h", lineage=[], phase={})
    snap = S.snapshot_events(fold)
    records = S._fold_events(snap)[0]
    assert records["md-key-1"]["state"] == "~"
    assert records["md-key-1"]["retire_batch"] == "batch-md"
