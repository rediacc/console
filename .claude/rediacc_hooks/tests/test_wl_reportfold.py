"""Rail 2, report capture (`.ci/cache/pause/d778be9d/rails-design.md` G2): a finished writer's report folds onto the item leased to it.

The SubagentStop hook reads the final report and, without the lead typing anything, appends one `update` event on the agent's leased item (lease ids, verified shas, `unverified:` tokens, backticked command plus rc lines), adds each bullet under a "left for the lead" heading as its own item (deduplicated by hash), then moves the item to `land:<lease>` when that lease holds unlanded commits, else releases it. Nothing is ticked. A failure is named in the stop-log row as `fold_error`.

Each behaviour has a firing case and a control; the planted miss (a bullet parser that returns nothing) must turn the fold check red.
"""

from __future__ import annotations

import json
import re
import subprocess
import types

import pytest

from rediacc_hooks.tests import wlfix

RF = wlfix.import_wl("wl_reportfold")
RP = wlfix.import_wl("wl_report")
S = wlfix.import_wl("wl_store")
LH = wlfix.import_wl("wl_leasehelp")
LV = wlfix.import_wl("wl_liveness")
WC = wlfix.import_wl("wl_core")
ME = wlfix.ME
AGENT = "a1b2c3d4e5f60718a"
LEASE = "deadbeef-404"
FAKE_SHA = "cafe1234beef5678"


def git(root, *args):
    return subprocess.run(
        ["git", "-C", str(root), *args], capture_output=True, text=True, check=True
    ).stdout.strip()


@pytest.fixture
def store(tmp_path, monkeypatch):
    d = tmp_path / "store"
    d.mkdir()
    root = tmp_path / "proj"
    root.mkdir()
    git(root, "init", "-q", "-b", "main")
    git(root, "config", "user.email", "t@t")
    git(root, "config", "user.name", "t")
    (root / "a.txt").write_text("a\n", encoding="utf-8")
    git(root, "add", "-A")
    git(root, "commit", "-qm", "feat: seed")
    sha = git(root, "rev-parse", "HEAD")
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(d))
    monkeypatch.setenv("TMPDIR", str(tmp_path))
    monkeypatch.setenv("WORKLIST_READ_MEMO", "off")
    monkeypatch.setenv("WORKLIST_SESSION_ID", ME + "-1111-2222-3333-444444444444")
    return types.SimpleNamespace(root=root, wl=tmp_path / "WORKLIST.md", sha=sha, tmp=tmp_path)


def held_one(_root, _leases):
    return {LEASE: 1}


def held_none(_root, _leases):
    return {}


def report(sha):
    return (
        "Finished the fold.\n\n"
        "Lease: %s (tree /x/.claude/worktrees/%s), commit %s on the detached HEAD.\n"
        "An older note named %s, which no repo holds; PR-TASK: 29d3123a, box #0123abcd.\n\n"
        "- `python3 -m pytest test_x.py` rc=0\n"
        "- red first: `python3 -m pytest test_x.py` rc=1\n\n"
        "## Left for the lead\n\n"
        "- add the land worker to wl_checks _PSEUDO_WORKERS\n"
        "- reword the roster-dead line\n"
        "  so it names the fold\n\n"
        "Done.\n" % (LEASE, LEASE, sha, FAKE_SHA)
    )


def leased_item(s, worker=AGENT, text="writer G2 report capture"):
    rid = S.add_item(s.wl, ME, "(%s) %s" % (ME, text), root=s.root)
    S.lease_item(s.wl, ME, rid, "2099-01-01T00:00Z", worker, "spawned")
    return rid


def fold(s, final, unlanded, agent=AGENT, transcript="", **kw):
    return RF.fold_report(
        s.root, s.wl, ME, agent, final, final, transcript=transcript, unlanded=unlanded, **kw
    )


def items(s):
    return S.load(s.wl, sync=False)


def check_fold(s, result, rid):
    """The fold contract on the fixture report; raises AssertionError on any miss (the planted-miss control drives this)."""
    rec = items(s).by_id[rid]
    note = rec.get("lastnote") or ""
    assert result["item"] == rid, result
    assert LEASE in result["leases"], result
    assert s.sha[:12] in note, note
    assert "rc=0" in note, note
    assert "rc=1" in note, note
    # One item per report (PLAN-worklist-retirement.md WR5): both bullets ride it.
    assert len(result["added"]) == 1, result
    texts = [items(s).by_id[a]["text"] for a in result["added"]]
    assert any("_PSEUDO_WORKERS" in t for t in texts), texts
    assert any("roster-dead line so it names the fold" in t for t in texts), texts


# ---- extraction --------------------------------------------------------------------------


def test_extract_names_lease_real_sha_rc_lines_and_both_bullets(store):
    got = RF.extract(report(store.sha), store.root)
    assert got["leases"] == [LEASE]
    assert got["shas"] == [store.sha]
    assert got["unverified"] == [FAKE_SHA]
    assert got["rc"] == [
        "`python3 -m pytest test_x.py` rc=0",
        "`python3 -m pytest test_x.py` rc=1",
    ]
    assert got["bullets"] == [
        "add the land worker to wl_checks _PSEUDO_WORKERS",
        "reword the roster-dead line so it names the fold",
    ]


def test_control_lease_prefix_item_ids_and_box_sigs_are_not_shas(store):
    got = RF.extract(report(store.sha), store.root)
    flat = got["shas"] + got["unverified"]
    for tok in ("deadbeef", "29d3123a", "0123abcd"):
        assert tok not in flat, flat


def test_control_bullets_outside_the_heading_are_not_items(store):
    got = RF.extract("Report.\n\n- did a thing\n- did another\n", store.root)
    assert got["bullets"] == []


@pytest.mark.parametrize("heading", ["For the lead:", "**Owed**", "### Left for the lead"])
def test_heading_spellings(store, heading):
    got = RF.extract("x\n\n%s\n- one thing\n* two things\n\nend\n" % heading, store.root)
    assert got["bullets"] == ["one thing", "two things"]


def test_control_none_bullet_is_not_an_item(store):
    got = RF.extract("x\n\nLeft for the lead:\n- none\n", store.root)
    assert got["bullets"] == []


# ---- the fold ----------------------------------------------------------------------------


def test_fold_updates_adds_and_moves_to_land_worker(store):
    rid = leased_item(store)
    result = fold(store, report(store.sha), held_one)
    check_fold(store, result, rid)
    rec = items(store).by_id[rid]
    assert rec["state"] == ">"
    assert rec["worker"] == LH.land_worker(LEASE) == "land:" + LEASE
    assert result["action"] == "land:" + LEASE
    # Nothing is ticked: neither the item nor the added ones.
    assert all(items(store).by_id[i]["state"] != "x" for i in [rid, *result["added"]])


def test_no_unlanded_commit_retires_the_tracking_row(store):
    """PLAN-worklist-retirement.md WR4: a finished writer whose own lease holds nothing unlanded has its row retired, not put back to open."""
    rid = leased_item(store)
    result = fold(store, report(store.sha), held_none)
    assert result["action"] == "retire"
    loaded = items(store)
    assert rid not in loaded.by_id, "a retired row is no live item"
    retired = {r["id"]: r for r in loaded.retired}
    assert retired[rid]["retire_batch"].startswith("fold-")
    assert "sha:%s" % store.sha[:12] in (retired[rid].get("lastnote") or ""), (
        "the fold note survives the retirement"
    )


def test_fake_sha_is_never_recorded_as_evidence(store):
    leased_item(store)
    fold(store, report(store.sha), held_one)
    raw = "".join(p.read_text(encoding="utf-8") for p in (store.tmp / "store").rglob("*.jsonl"))
    hits = [m.start() for m in re.finditer(FAKE_SHA, raw)]
    assert hits, "the fold recorded nothing about the fake sha"
    for pos in hits:
        assert raw[pos - len("unverified:") : pos] == "unverified:", raw[pos - 40 : pos + 20]
    assert store.sha[:12] in raw


def test_the_update_note_carries_verified_sha_and_unverified_token(store, monkeypatch):
    rid = leased_item(store)
    seen = []
    orig = S.update_item

    def spy(wl, by, item_id, note):
        seen.append((item_id, note))
        return orig(wl, by, item_id, note)

    monkeypatch.setattr(RF.S, "update_item", spy)
    fold(store, report(store.sha), held_none)
    assert [i for i, _n in seen] == [rid]
    note = seen[0][1]
    assert "sha:%s" % store.sha[:12] in note, note
    assert "unverified:%s" % FAKE_SHA in note, note
    # Only `sha:<hex>` tokens are evidence; an `unverified:` token never is.
    assert re.findall(r"(?<![A-Za-z])sha:([0-9a-f]{7,40})", note) == [store.sha[:12]]


def test_bullets_are_deduplicated_by_hash_across_folds(store):
    rid = leased_item(store)
    first = fold(store, report(store.sha), held_one)
    assert len(first["added"]) == 1
    leased_item(store, text="second writer")
    again = RF.fold_report(
        store.root, store.wl, ME, AGENT, report(store.sha), "", unlanded=held_none
    )
    assert again["added"] == []
    assert rid  # the first item stays the one folded


def _two_items(s, monkeypatch, worker=AGENT):
    """The spawn-tracking row and the item leased seconds later to one agent, oldest first (#67cb0f5b and #43920479, 2026-12-23)."""
    stamps = iter(["2026-12-23T03:00:00Z", "2026-12-23T03:00:40Z"])
    rids = []
    for text in ("spawned: writer", "the item the lead leased"):
        with monkeypatch.context() as m:
            at = next(stamps)
            m.setattr(S.C, "stamp_now", lambda at=at: at)
            rid = S.add_item(s.wl, ME, "(%s) %s" % (ME, text), root=s.root)
            S.lease_item(s.wl, ME, rid, "2099-01-01T00:00Z", worker, "spawned")
        rids.append(rid)
    return rids


@pytest.mark.parametrize(
    ("text", "unlanded", "action"),
    [
        ("report", held_one, "land:" + LEASE),
        ("report", held_none, "retire"),
        ("Finished; the commit is on the detached HEAD.\n", held_none, "release"),
    ],
)
def test_every_item_of_the_finished_agent_is_folded(store, monkeypatch, text, unlanded, action):
    """R20261223.1: the newest item takes the full note and the lease move, the older one a pointer to it, and neither stays leased to the finished agent."""
    older, newer = _two_items(store, monkeypatch)
    final = report(store.sha) if text == "report" else text
    result = fold(store, final, unlanded)
    loaded = items(store)
    rows = {r["id"]: r for r in [*loaded.items, *loaded.retired]}
    assert [r for r in rows.values() if r.get("worker") == AGENT and r["state"] == ">"] == []
    assert (result["item"], result["others"], result["action"]) == (newer, [older], action)
    assert "#" + newer in rows[older]["lastnote"], rows[older]
    assert store.sha[:12] not in rows[older]["lastnote"], "the older item gets the pointer alone"
    retired = {r["id"] for r in loaded.retired}
    if action == "retire":
        assert retired == {older, newer}
    else:
        assert retired == set()
        assert rows[older]["state"] == " "
        assert rows[newer]["state"] == (">" if action.startswith("land:") else " ")
    if text == "report":
        assert "sha:" + store.sha[:12] in rows[newer]["lastnote"]


def test_control_an_item_of_another_agent_stays_leased(store, monkeypatch):
    other = leased_item(store, worker="b9999999999999999", text="another writer")
    _two_items(store, monkeypatch)
    result = fold(store, report(store.sha), held_none)
    assert other not in [result["item"], *result.get("others", [])]
    assert items(store).by_id[other]["worker"] == "b9999999999999999"


def test_a_childs_report_reaches_one_item_of_its_parent(store, monkeypatch, tmp_path):
    parent, child = "aparent0000000001", "achild00000000002"
    older, newer = _two_items(store, monkeypatch, worker=parent)
    sub = tmp_path / "subagents"
    sub.mkdir()
    (sub / ("agent-%s.meta.json" % parent)).write_text(json.dumps({"agentType": "w"}))
    (sub / ("agent-%s.meta.json" % child)).write_text(
        json.dumps({"agentType": "w", "parentAgentId": parent, "spawnDepth": 2})
    )
    tx = sub / ("agent-%s.jsonl" % child)
    tx.write_text("", encoding="utf-8")
    result = fold(store, report(store.sha), held_none, agent=child, transcript=str(tx))
    assert (result["item"], result.get("others", []), result["action"]) == (newer, [], "none")
    rows = items(store).by_id
    assert rows[older]["worker"] == rows[newer]["worker"] == parent
    assert rows[older]["lastnote"] == "spawned"


def test_child_agent_folds_onto_parent_item_without_releasing_it(store, tmp_path):
    parent = "aparent0000000001"
    child = "achild00000000002"
    rid = leased_item(store, worker=parent)
    sub = tmp_path / "subagents"
    sub.mkdir()
    (sub / ("agent-%s.meta.json" % parent)).write_text(json.dumps({"agentType": "w"}))
    (sub / ("agent-%s.meta.json" % child)).write_text(
        json.dumps({"agentType": "w", "parentAgentId": parent, "spawnDepth": 2})
    )
    tx = sub / ("agent-%s.jsonl" % child)
    tx.write_text("", encoding="utf-8")
    result = fold(store, report(store.sha), held_none, agent=child, transcript=str(tx))
    rec = items(store).by_id[rid]
    assert result["item"] == rid
    assert result["action"] == "none"
    assert rec["state"] == ">"
    assert rec["worker"] == parent
    assert store.sha[:12] in (rec.get("lastnote") or "")


def test_control_no_leased_item_still_adds_bullets_and_moves_nothing(store):
    result = fold(store, report(store.sha), held_one)
    assert result["item"] == ""
    assert result["action"] == "none"
    assert len(result["added"]) == 1


@pytest.mark.parametrize(
    ("interim", "final"),
    [("shell:b1", None), ("", "API Error: No response from API (waited 3m)")],
)
def test_control_interim_or_api_error_stop_folds_nothing(store, interim, final):
    rid = leased_item(store)
    err = RF.fold_safely(
        store.root, ME, AGENT, final or report(store.sha), "", "", interim, worklist=store.wl
    )
    assert err == ""
    rec = items(store).by_id[rid]
    assert rec["worker"] == AGENT
    assert (rec.get("lastnote") or "") == "spawned"


def test_planted_miss_empty_bullet_parser_goes_red(store, monkeypatch):
    rid = leased_item(store)
    monkeypatch.setattr(RF, "parse_bullets", lambda _text: [])
    result = fold(store, report(store.sha), held_one)
    with pytest.raises(AssertionError):
        check_fold(store, result, rid)


# ---- the hook call site and fold_error -----------------------------------------------


def stop_rows(root):
    path = RP.stop_log_path(root, ME)
    return [json.loads(ln) for ln in path.read_text(encoding="utf-8").splitlines()]


def test_hook_folds_and_a_raising_fold_lands_as_fold_error(store, monkeypatch, tmp_path):
    monkeypatch.setenv("WORKLIST_REPORTS_DIR", str(tmp_path / "reports"))
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(store.root))
    rid = leased_item(store)
    monkeypatch.setattr(RF, "unlanded_of", held_none)
    event = {
        "agent_id": AGENT,
        "session_id": ME + "-1111-2222-3333-444444444444",
        "cwd": str(store.root),
        "last_assistant_message": report(store.sha),
        "agent_transcript_path": "",
    }
    RP.handle_subagent_stop(dict(event))
    assert rid in {r["id"] for r in items(store).retired}, (
        "nothing unlanded: the tracking row is retired (WR4)"
    )
    assert stop_rows(store.root)[-1].get("fold_error") == ""

    def boom(*_a, **_k):
        raise RuntimeError("planted")

    monkeypatch.setattr(RF, "fold_report", boom)
    RP.handle_subagent_stop(dict(event))
    assert stop_rows(store.root)[-1]["fold_error"] == "RuntimeError: planted"


# ---- the land placeholder is not a dead worker -------------------------------------------


@pytest.mark.parametrize(("worker", "gone"), [("land:" + LEASE, False), ("bgdeadshell1", True)])
def test_liveness_ladder_never_calls_a_land_placeholder_gone(store, worker, gone):
    rid = S.add_item(store.wl, ME, "(%s) waits to land" % ME, root=store.root)
    until = WC.stamp_ahead(60)[:16] + "Z"
    S.lease_item(store.wl, ME, rid, until, worker, "x", worker_verified=True)
    sid = ME + "-1111-2222-3333-444444444444"
    event = {"background_tasks": [], "cwd": str(store.root), "session_id": sid}
    gones = LV.ladder(items(store), sid, event, {})[3]
    assert bool([g for g in gones if rid in g]) is gone, gones
    assert LH.is_land_worker(worker) is not gone


def test_only_the_writers_own_lease_decides_the_land_move(store):
    rid = leased_item(store)
    other = "deadbeef-7"
    text = "Builds on %s, which is not landed yet.\n\n" % other + report(store.sha)
    assert RF.extract(text, store.root)["own"] == LEASE
    seen = []

    def held_other(_root, leases):
        seen.append(list(leases))
        return {other: 3}

    result = fold(store, text, held_other)
    assert seen == [[LEASE]]
    # The dependency's unlanded commits are not the writer's: its own lease holds none, so its row retires (WR4).
    assert result["action"] == "retire"
    assert rid in {r["id"] for r in items(store).retired}


def test_control_agent_id_and_session_prefix_are_not_unverified_shas(store):
    text = "agent %s in lease %s\n" % (AGENT, LEASE)
    got = RF.extract(text, store.root, agent_id=AGENT)
    assert got["unverified"] == []
    assert RF.extract(text, store.root)["unverified"] == [AGENT]


# ---- review e6471069: the own lease, the release record and the heading ---------------------


def test_a_dependency_lease_alone_is_never_the_writers_own(store):
    """e6471069.2: a report that names only the lease it builds on has no own lease, so that lease is never checked for the writer's land move."""
    text = "Builds on deadbeef-7, which is not landed yet. Done.\n"
    assert RF.extract(text, store.root)["own"] == ""
    assert RF.extract("Depends-On-Lease: deadbeef-7\n", store.root)["own"] == ""
    # CONTROL: one lease named outside dependency wording is still the writer's own.
    assert RF.extract("Worked in deadbeef-404; one commit.\n", store.root)["own"] == LEASE


def test_a_lease_label_after_builds_on_is_not_the_own_lease():
    """Review cc08ffd9.1: `Builds on lease <id>` carries the `lease` label, yet names a dependency."""
    text = "Builds on lease deadbeef-7. Own lease: cafe0001-2."
    assert RF.own_lease(text, ["deadbeef-7", "cafe0001-2"]) == "cafe0001-2"
    assert RF.own_lease("Builds on lease deadbeef-7.", ["deadbeef-7"]) == ""


def test_a_labelled_lease_is_still_the_own_lease():
    """Control: the plain `lease <id>` label keeps deciding."""
    assert (
        RF.own_lease("lease cafe0001-2, depends on deadbeef-7", ["deadbeef-7", "cafe0001-2"])
        == "cafe0001-2"
    )


def test_the_lease_word_inside_dependency_wording_never_makes_the_dependency_own(store):
    """cc08ffd9.1 and .2: `Builds on lease <id>` and `Depends on lease <id>` name a dependency even though a `lease` label sits before the id."""
    for text in (
        "Builds on lease deadbeef-7, which is not landed yet.\n",
        "Depends on lease deadbeef-7.\n",
        "Built on unlanded lease deadbeef-7.\n",
        "On top of lease: deadbeef-7.\n",
    ):
        assert RF.extract(text, store.root)["own"] == "", text
    # CONTROL: the dependency does not hide the writer's own lease, named by a label or by path.
    both = "Builds on lease deadbeef-7. My lease deadbeef-404 holds the commit.\n"
    assert RF.extract(both, store.root)["own"] == LEASE
    by_path = "Builds on lease deadbeef-7; work is in .claude/worktrees/deadbeef-404.\n"
    assert RF.extract(by_path, store.root)["own"] == LEASE
    assert RF.extract("Lease deadbeef-404 holds the commit.\n", store.root)["own"] == LEASE


def test_a_release_without_an_own_lease_says_nothing_was_checked(store):
    """e6471069.1: with no own lease named, the unlanded check never runs, so the release record must not claim the worker left no unlanded commit."""
    rid = leased_item(store)
    seen = []

    def spy(_root, leases):
        seen.append(list(leases))
        return {}

    result = fold(store, "Finished; the commit is on the detached HEAD.\n", spy)
    assert result["action"] == "release"
    assert items(store).by_id[rid]["state"] == " "
    raw = "".join(p.read_text(encoding="utf-8") for p in (store.tmp / "store").rglob("*.jsonl"))
    unleases = [
        json.loads(line)
        for line in raw.splitlines()
        if line.strip() and json.loads(line).get("ev") == "unlease"
    ]
    assert len(unleases) == 1, unleases
    assert "no unlanded lease commit" not in unleases[0]["t"], unleases[0]
    assert "named no lease" in unleases[0]["t"], unleases[0]
    # CONTROL: a named own lease with nothing unlanded keeps the checked wording.
    rid2 = leased_item(store, text="second writer")
    fold(store, "Lease: %s, nothing left to land.\n" % LEASE, held_none)
    raw = "".join(p.read_text(encoding="utf-8") for p in (store.tmp / "store").rglob("*.jsonl"))
    # A checked own lease with nothing unlanded retires the row (WR4), and its tomb keeps the checked wording.
    last = [
        json.loads(line)
        for line in raw.splitlines()
        if line.strip() and json.loads(line).get("ev") == "tomb" and rid2 in line
    ]
    assert last, raw[-400:]
    assert "no unlanded lease commit" in last[-1]["why"], last


def test_a_prose_sentence_naming_owed_is_not_the_leads_heading(store):
    """e6471069.3: "Nothing is owed." followed by a verification list must not turn the list into new items."""
    text = "Report.\n\nNothing is owed.\n- `pytest test_x.py` rc=0\n- `ruff check` rc=0\n"
    assert RF.extract(text, store.root)["bullets"] == []
    text = "Report.\n\nThe lead owes nothing for the lead to do here, all landed.\n- a verification line\n"
    assert RF.extract(text, store.root)["bullets"] == []


@pytest.mark.parametrize(
    "heading", ["**Left for the lead:**", "Owed:", "## Owed", "__For the lead__"]
)
def test_control_heading_forms_still_read(store, heading):
    got = RF.extract("x\n\n%s\n- one thing\n\nend\n" % heading, store.root)
    assert got["bullets"] == ["one thing"]


def _unreadable_metas(monkeypatch):
    def torn(_directory):
        raise OSError("metas directory unreadable")

    monkeypatch.setattr(wlfix.import_wl("wl_roster"), "load_metas", torn)


def test_sf10_an_unreadable_ancestor_chain_is_named_and_the_own_item_still_folds(
    store, monkeypatch
):
    """PLAN-silent-failure-sweep SF10: the ancestor read used to answer [] for any failure with nothing said, so a child's report silently lost its parent's item. The report still folds onto the agent's own item, the result carries `ancestor_error`, and the SubagentStop entry returns it for the stop-log row's `fold_error`."""
    _unreadable_metas(monkeypatch)
    rid = leased_item(store)
    transcript = str(store.tmp / ("agent-%s.jsonl" % AGENT))
    result = fold(store, report(store.sha), held_one, transcript=transcript)
    check_fold(store, result, rid)
    assert result["own"] is True
    assert result["ancestor_error"] == "OSError: metas directory unreadable"
    err = RF.fold_safely(
        store.root, ME, AGENT, report(store.sha), "", transcript, "", worklist=store.wl
    )
    assert "OSError: metas directory unreadable" in err
    assert "ancestor" in err
    assert "folded" in err


def test_sf10_control_a_readable_chain_reports_no_ancestor_error(store):
    rid = leased_item(store)
    transcript = str(store.tmp / ("agent-%s.jsonl" % AGENT))
    result = fold(store, report(store.sha), held_one, transcript=transcript)
    check_fold(store, result, rid)
    assert "ancestor_error" not in result
    assert (
        RF.fold_safely(
            store.root, ME, AGENT, report(store.sha), "", transcript, "", worklist=store.wl
        )
        == ""
    )


# ---- worker:lead is live exactly while a background task of the session runs ----------------


def _timers(tasks):
    """The timers among `tasks`, by the Stop hook's own reading (`wl_wake.split_wakers`)."""
    return wlfix.import_wl("wl_wake").split_wakers(tasks)[1]


WAKE_TIMER = {
    "id": "bgwake001",
    "type": "shell",
    "status": "running",
    "command": "python3 .claude/hooks/stop/wl_wake.py %s --minutes 30" % ME,
}


@pytest.mark.parametrize(
    ("tasks", "verdict", "gone"),
    [
        ([{"id": "bgagent01", "type": "agent", "status": "running"}], "unverifiable", False),
        # The wake timer alone: a background shell task in the event's list, so it covers the lead while a process holds its stream.
        ([WAKE_TIMER], "confirmed", False),
        # CONTROL: the same timer with no process holding its stream does not cover the lead, the roster's shell rule.
        ([WAKE_TIMER], "suspect", True),
        ([], "unverifiable", True),
    ],
)
def test_liveness_ladder_reads_worker_lead_by_the_lead_covered_rule(
    store, monkeypatch, tasks, verdict, gone
):
    assert [t for t in tasks if t["type"] == "shell"] == _timers(tasks)
    monkeypatch.setattr(LV, "verify_background", lambda bg: {str(b["id"]): verdict for b in bg})
    rid = S.add_item(store.wl, ME, "(%s) lead drives this inline" % ME, root=store.root)
    until = WC.stamp_ahead(60)[:16] + "Z"
    S.lease_item(store.wl, ME, rid, until, "lead", "x", worker_verified=True)
    sid = ME + "-1111-2222-3333-444444444444"
    event = {"background_tasks": tasks, "cwd": str(store.root), "session_id": sid}
    gones = LV.ladder(items(store), sid, event, {})[3]
    assert bool([g for g in gones if rid in g]) is gone, gones


def _fake_world(monkeypatch, holds):
    wt = wlfix.import_wl("wl_worktrees")
    world = {
        "records": {"d778be9d-1": {}, "d778be9d-2": {}},
        "leases": {"d778be9d-1": {}, "d778be9d-2": {}},
        "holds": holds,
    }
    monkeypatch.setattr(wt, "read_world", lambda _root: world)
    monkeypatch.setattr(
        wt,
        "lease_commits",
        lambda _root, w: {k: {"commits": {"console": ["aaa"]}} for k in w["records"]},
    )


def test_unlanded_of_counts_a_lease_held_never_as_retired(monkeypatch):
    # Sibling of 18f76c14ae: a never-held lease will not land, so no fold says its commits wait for a landing.
    _fake_world(monkeypatch, {"d778be9d-1": {"never": True, "reason": "superseded"}})
    assert RF.unlanded_of("/x", ["d778be9d-1", "d778be9d-2"]) == {"d778be9d-2": 1}


def test_control_unlanded_of_counts_a_plainly_held_lease(monkeypatch):
    _fake_world(monkeypatch, {"d778be9d-1": {"never": False, "reason": "wait", "item": "abc"}})
    assert RF.unlanded_of("/x", ["d778be9d-1", "d778be9d-2"]) == {
        "d778be9d-1": 1,
        "d778be9d-2": 1,
    }


def test_a_long_report_spills_into_more_items_and_each_mark_names_only_its_own_bullets():
    """Review finding 11e6e500.1: a report past REPORT_ITEM_MAX was cut mid-body while its mark still listed every bullet."""
    fresh = [(RF.bullet_hash("b%d" % n), ("bullet %d " % n) + "x" * 580) for n in range(8)]
    texts = RF.report_item_texts("cafe0004", "a1234567890abcdef", fresh)
    assert len(texts) > 1
    for t in texts:
        assert len(t) <= RF.REPORT_ITEM_MAX
    for h, body in fresh:
        carrying = [t for t in texts if body[:20] in t]
        assert len(carrying) == 1, "every bullet rides exactly one item"
        assert h in carrying[0], "the item carrying a bullet marks its hash"
        assert sum(h in t for t in texts) == 1, "no other item claims it"
    # CONTROL: a short report stays one item.
    assert len(RF.report_item_texts("cafe0004", "a1", fresh[:2])) == 1
