"""Tests for `wl_boxaudit.py`, box T9 of agent/plans/PLAN-tick-tracking.md (`worklist.py --box-audit`).

One fixture repository holds a plan with one box per verdict, a live branch past `main`, a lease commit landed with `cherry-pick -x` that carries no Plan-Box trailer (only a PR-TASK one), a report store whose TICK line names that lease commit, and the three ledgers. Each verdict is asserted on its own box.

THE CONTROL is the report store pointed at an empty directory: the box linked only by its report reads `untouched`, which proves report linkage is what finds work that carries no trailer.
"""

from __future__ import annotations

import ast
import json
import os
import pathlib
import shutil
import subprocess
import sys
from typing import Any

import pytest

from rediacc_hooks.tests import wlfix

BA = wlfix.import_wl("wl_boxaudit")
R = wlfix.import_wl("wl_planrec")
REPORT = wlfix.import_wl("wl_report")
ME = "deadbeef"
BODIES = {
    "tick": "T1 the tickable box of the fixture plan",
    "stale": "T2 the stale box of the fixture plan",
    "live": "T3 the live-owed box of the fixture plan",
    "untouched": "T4 the untouched box of the fixture plan",
    "linked": "T5 the linked box of the fixture plan",
    "lp": "LP-bench [live] T6 the proved live box of the fixture plan",
}
SIG = {k: R.box_sig(v) for k, v in BODIES.items()}
PLAN = "PLAN-fx.md"
REL = "agent/plans/" + PLAN
GIT_ENV = {
    "GIT_AUTHOR_NAME": "t",
    "GIT_AUTHOR_EMAIL": "t@example.invalid",
    "GIT_COMMITTER_NAME": "t",
    "GIT_COMMITTER_EMAIL": "t@example.invalid",
    "GIT_CONFIG_GLOBAL": "/dev/null",
    "GIT_CONFIG_SYSTEM": "/dev/null",
}


def _git(root, *args):
    return subprocess.run(
        ["git", "-C", str(root), *args], capture_output=True, text=True, check=True
    ).stdout.strip()


def _commit(root, name, message):
    (root / name).write_text(name + "\n", encoding="utf-8")
    _git(root, "add", "--", name)
    _git(root, "commit", "-q", "--no-gpg-sign", "-m", message)
    return _git(root, "rev-parse", "HEAD")


def _jsonl(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")


class World:
    def __init__(self, root, reports, shas):
        self.root = root
        self.reports = reports
        self.shas = shas


@pytest.fixture
def world(tmp_path, monkeypatch):
    for key, value in GIT_ENV.items():
        monkeypatch.setenv(key, value)
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    root = (tmp_path / "proj").resolve()
    root.mkdir()
    _git(root, "init", "-q", "-b", "main")
    plan = root / "agent" / "plans" / PLAN
    plan.parent.mkdir(parents=True)
    plan.write_text(
        "# PLAN: fx\n\nStatus: approved\nOwner: %s\n\n## Tasks\n\n" % ME
        + "".join("- [ ] %s\n" % b for b in BODIES.values()),
        encoding="utf-8",
    )
    base = _commit(root, "base.txt", "base")
    # A commit no branch keeps: the stale row's head.
    _git(root, "switch", "-q", "-c", "gone")
    gone = _commit(root, "gone.txt", "chore: a commit a rebase dropped")
    _git(root, "switch", "-q", "main")
    _git(root, "branch", "-q", "-D", "gone")
    # The lease commit, on a side line, picked onto the live branch with -x and no trailer.
    _git(root, "switch", "-q", "-c", "lease")
    lease = _commit(root, "lease.txt", "feat: the live-owed code half\n\nPR-TASK: 1d805023\n")
    _git(root, "switch", "-q", "-c", "0101-1", "main")
    tick = _commit(
        root, "t1.txt", "feat: t1\n\nPlan-Box: %s#%s clauses=all\n" % (PLAN, SIG["tick"])
    )
    stale = _commit(
        root, "t2.txt", "feat: t2\n\nPlan-Box: %s#%s clauses=all\n" % (PLAN, SIG["stale"])
    )
    linked = _commit(
        root, "t5.txt", "feat: t5\n\nPlan-Box: %s#%s clauses=C1\n" % (PLAN, SIG["linked"])
    )
    lp_code = _commit(
        root, "t6.txt", "feat: t6\n\nPlan-Box: %s#%s clauses=all\n" % (PLAN, SIG["lp"])
    )
    _git(root, "cherry-pick", "-x", lease)
    picked = _git(root, "rev-parse", "HEAD")
    head = picked
    _jsonl(
        root / "agent" / "ledgers" / "plan-investigation.jsonl",
        [
            {"plan": REL, "sig": SIG["tick"], "verdict": "absent", "head": base},
            {"plan": REL, "sig": SIG["stale"], "verdict": "absent", "head": gone},
            {"plan": REL, "sig": SIG["linked"], "verdict": "absent", "head": base},
            {"plan": REL, "sig": SIG["lp"], "verdict": "absent", "head": base},
        ],
    )
    _jsonl(
        root / "agent" / "ledgers" / "plan-box-progress.jsonl",
        [
            {
                "kind": "define",
                "plan": REL,
                "sig": SIG["linked"],
                "clauses": [
                    {"id": "C1", "half": "code", "text": "one code half"},
                    {"id": "C2", "half": "code", "text": "another code half"},
                ],
            }
        ],
    )
    _jsonl(
        root / "agent" / "ledgers" / "live-proof.jsonl",
        [
            {
                "id": "lp-000000000001",
                "plan": REL,
                "box": SIG["lp"],
                "status": "VERIFIED",
                "head": head,
                "target": "bench",
                "check": {"id": "c", "rc": 0},
            },
            {
                "id": "lp-000000000002",
                "plan": REL,
                "box": SIG["live"],
                "status": "VERIFIED",
                "head": base,
                "target": "bench",
                "check": {"id": "c", "rc": 0},
            },
        ],
    )
    reports = tmp_path / "reports"
    body = (
        "Done with the code half.\n\n"
        "TICK %s#%s partial commits=%s landed=all owed=C2:live\n"
        "  close: worklist.py --live-proof %s %s %s --write\n"
        % (PLAN, SIG["live"], lease[:9], ME, REL, SIG["live"])
    )
    (reports / "0101-1").mkdir(parents=True)
    (reports / "0101-1" / "w.md").write_text("---\nagent_id: a1\n---\n\n" + body, encoding="utf-8")
    _jsonl(
        reports / "index.jsonl",
        [
            {
                "ev": "report",
                "id": "rep000000001",
                "at": "2099-01-01T00:00:00Z",
                "body": "0101-1/w.md",
            }
        ],
    )
    monkeypatch.setenv("WORKLIST_REPORTS_DIR", str(reports))
    shas = {
        "tick": tick,
        "stale": stale,
        "linked": linked,
        "lp": lp_code,
        "live": picked,
        "lease": lease,
    }
    return World(root, reports, shas)


def _by_sig(rows):
    return {a.sig: a for a in rows}


def test_one_verdict_per_box(world):
    rows, _head, _base = BA.audit(world.root, ME)
    got = {k: _by_sig(rows)[SIG[k]].verdict for k in BODIES}
    assert got == {
        "tick": "tickable-now",
        "stale": "stale-investigation",
        "live": "live-owed",
        "untouched": "untouched",
        "linked": "linked",
        "lp": "tickable-now",
    }


def test_tickable_now_prints_the_ready_plan_tick_line(world):
    a = _by_sig(BA.audit(world.root, ME)[0])[SIG["tick"]]
    assert a.tick == "worklist.py --plan-tick %s %s %s 'commit:%s landed for box %s' --write" % (
        ME,
        REL,
        SIG["tick"],
        world.shas["tick"][:12],
        SIG["tick"],
    )


def test_a_verified_receipt_on_the_landed_code_proves_the_lp_box(world):
    a = _by_sig(BA.audit(world.root, ME)[0])[SIG["lp"]]
    assert "live-proof lp-000000000001" in a.tick


def _add_landed_box(world, body, verdict):
    """Append an open box to the fixture plan, land a trailer commit for it, and record one investigation row with `verdict` taken at the new HEAD; returns the box sig."""
    root = world.root
    plan = root / REL
    plan.write_text(plan.read_text(encoding="utf-8") + "- [ ] %s\n" % body, encoding="utf-8")
    sig = R.box_sig(body)
    name = "x-%s.txt" % sig
    _commit(root, name, "feat: x\n\nPlan-Box: %s#%s clauses=all\n" % (PLAN, sig))
    ledger = root / "agent" / "ledgers" / "plan-investigation.jsonl"
    row = {"plan": REL, "sig": sig, "verdict": verdict, "head": _git(root, "rev-parse", "HEAD")}
    ledger.write_text(ledger.read_text(encoding="utf-8") + json.dumps(row) + "\n", encoding="utf-8")
    return sig


def test_a_partial_verdict_with_a_ci_run_id_accept_is_owed_not_tickable(world):
    body = "J6 suite runs in CI nightly. Accept: a green CI run id recorded here."
    sig = _add_landed_box(world, body, "partial")
    a = _by_sig(BA.audit(world.root, ME)[0])[sig]
    assert a.verdict == "live-owed"
    assert a.tick == ""


def test_a_partial_verdict_alone_is_owed_not_tickable(world):
    sig = _add_landed_box(world, "J9 a local thing. Accept: unit test rc=0.", "partial")
    a = _by_sig(BA.audit(world.root, ME)[0])[sig]
    assert a.verdict == "live-owed"
    assert a.tick == ""


def test_a_ci_run_id_accept_is_owed_even_when_the_verdict_is_present(world):
    sig = _add_landed_box(world, "J10 gate. Accept: a green CI run id recorded here.", "present")
    assert _by_sig(BA.audit(world.root, ME)[0])[sig].verdict == "live-owed"


def test_control_a_present_verdict_with_a_local_accept_stays_tickable_now(world):
    sig = _add_landed_box(world, "J11 a local thing. Accept: pytest tests rc=0.", "present")
    a = _by_sig(BA.audit(world.root, ME)[0])[sig]
    assert a.verdict == "tickable-now"
    assert a.tick


def test_a_local_accept_saying_verified_or_nightly_not_required_stays_tickable_now(world):
    """Review 8f904df6.1/.4: the word VERIFIED or a bare `nightly` in a local Accept does not make a box live-owed."""
    for body in (
        "J12 a local thing. Accept: unit tests verified rc=0.",
        "J13 a local thing. Accept: nightly not required; unit rc=0.",
    ):
        sig = _add_landed_box(world, body, "present")
        assert _by_sig(BA.audit(world.root, ME)[0])[sig].verdict == "tickable-now"


def test_a_nightly_run_or_live_receipt_accept_is_owed(world):
    """Review 8f904df6.4: the `nightly run` and `live receipt` alternatives are live-owed."""
    for body in (
        "J14 gate. Accept: a nightly run is green.",
        "J15 gate. Accept: a live receipt is recorded.",
        "J15a gate. Accept: nightly is green.",
        "J15b gate. Accept: the nightly suite passes.",
        "J15c gate. Accept: nightly running.",
    ):
        sig = _add_landed_box(world, body, "present")
        assert _by_sig(BA.audit(world.root, ME)[0])[sig].verdict == "live-owed"


def test_a_partial_verdict_taken_before_the_landing_is_not_owed(world):
    """Review 8f904df6.3: a partial verdict whose head predates the landed commit says nothing about the landed code, so the box is not live-owed."""
    root = world.root
    old_head = _git(root, "rev-parse", "HEAD")
    body = "J16 a local thing. Accept: unit test rc=0."
    plan = root / REL
    plan.write_text(plan.read_text(encoding="utf-8") + "- [ ] %s\n" % body, encoding="utf-8")
    sig = R.box_sig(body)
    _commit(root, "x-%s.txt" % sig, "feat: x\n\nPlan-Box: %s#%s clauses=all\n" % (PLAN, sig))
    ledger = root / "agent" / "ledgers" / "plan-investigation.jsonl"
    row = {"plan": REL, "sig": sig, "verdict": "partial", "head": old_head}
    ledger.write_text(ledger.read_text(encoding="utf-8") + json.dumps(row) + "\n", encoding="utf-8")
    a = _by_sig(BA.audit(root, ME)[0])[sig]
    assert a.verdict == "tickable-now"


def test_live_owed_box_is_linked_by_its_report_through_the_x_line(world):
    a = _by_sig(BA.audit(world.root, ME)[0])[SIG["live"]]
    assert [s for s, _src in a.landed] == [world.shas["live"]]
    assert a.owed == [("C2", "live")]
    assert a.lp == [], "a receipt taken before the landed code proves nothing"
    assert a.judge == "worklist.py --box-judge %s %s %s --write" % (ME, REL, SIG["live"])


def test_a_landed_box_with_nothing_owed_suggests_the_judge_not_a_partial_row(world):
    """PLAN-box-lease-binding.md D5: the post-landing `--plan-investigate ... partial` suggestion is gone (a row written after the landing made the tick refusable by Clause 1); the box names its `--box-judge` line."""
    root = world.root
    body = "J17 a landed thing with no investigation. Accept: unit test rc=0."
    plan = root / REL
    plan.write_text(plan.read_text(encoding="utf-8") + "- [ ] %s\n" % body, encoding="utf-8")
    sig = R.box_sig(body)
    _commit(root, "y-%s.txt" % sig, "feat: y\n\nPlan-Box: %s#%s clauses=all\n" % (PLAN, sig))
    rows, head, base = BA.audit(root, ME)
    a = _by_sig(rows)[sig]
    assert a.verdict == "linked"
    assert "--box-judge" in a.judge
    text, _rc = BA.render(rows, head, base)
    assert "--plan-investigate" not in text, text
    assert "worklist.py --box-judge %s %s %s --write" % (ME, REL, sig) in text, text


def test_stale_investigation_names_the_unreachable_head(world):
    a = _by_sig(BA.audit(world.root, ME)[0])[SIG["stale"]]
    assert "unreachable from HEAD with no rebase successor" in a.why


def test_render_sha_names_each_landed_sha_against_its_box(world):
    rows, head, base = BA.audit(world.root, ME)
    text, rc = BA.render(rows, head, base, shas=[world.shas["live"][:9], "0000000"])
    assert rc == 0
    assert "%s -> live-owed" % world.shas["live"][:9] in text
    assert "0000000 untouched" in text


def test_render_sha_names_the_closed_box_an_investigation_row_links(world):
    """T9 review ef3c5efa.2: a sha whose box is already ticked found no open row and read as `untouched`."""
    rows, head, base = BA.audit(world.root, ME)
    given = "abcdef123"
    text, _rc = BA.render(rows, head, base, shas=[given])
    assert "%s untouched" % given in text, "CONTROL: an unlinked sha reads untouched"
    inv = world.root / "agent" / "ledgers" / "plan-investigation.jsonl"
    with inv.open("a", encoding="utf-8") as fh:
        fh.write(
            json.dumps(
                {
                    "at": "2026-11-07T06:58:47Z",
                    "plan": "agent/plans/PLAN-closed.md",
                    "sig": "afa91934",
                    "pointers": [["commit", given]],
                    "resolved": [["commit", True, given + "0" * 31]],
                }
            )
            + "\n"
        )
    closed = BA.closed_links(world.root, base, [given])
    assert closed[given] == [
        ("agent/plans/PLAN-closed.md", "afa91934", "investigation row 2026-11-07T06:58:47Z")
    ]
    text, rc = BA.render(rows, head, base, shas=[given], closed=closed)
    assert rc == 0
    assert "%s -> closed box agent/plans/PLAN-closed.md#afa91934" % given in text
    assert "untouched" not in text


def test_closed_links_trailer_path_skips_absent_rows_and_empty_tokens(world):
    """Reviews 014e4b51.1-.3: a Plan-Box trailer links its sha, an `absent` investigation row does not, and an empty token links nothing."""
    _rows, _head, base = BA.audit(world.root, ME)
    tick = world.shas["tick"]
    closed = BA.closed_links(world.root, base, [tick[:10], ""])
    assert [(sig, src) for _plan, sig, src in closed[tick[:10]]] == [
        (SIG["tick"], "trailer %s" % tick[:12])
    ]
    assert "" not in closed
    given = "nosuchsha"
    inv = world.root / "agent" / "ledgers" / "plan-investigation.jsonl"
    with inv.open("a", encoding="utf-8") as fh:
        fh.write(
            json.dumps(
                {
                    "at": "2026-11-07T07:00:00Z",
                    "plan": "agent/plans/PLAN-closed.md",
                    "sig": "afa91934",
                    "verdict": "absent",
                    "pointers": [["commit", given]],
                }
            )
            + "\n"
        )
    assert BA.closed_links(world.root, base, [given]) == {given: []}


def test_index_since_without_a_merge_base_reads_the_whole_index(world, monkeypatch):
    """Review d7a5dc68.1: an empty `since` kept only the index tail."""
    seen = []
    real = REPORT.read_index

    def spy(store, max_bytes=REPORT.INDEX_READ_MAX_BYTES):
        seen.append(max_bytes)
        return real(store, max_bytes=max_bytes)

    monkeypatch.setattr(REPORT, "read_index", spy)
    BA._index_since(REPORT, REPORT.store_root(world.root), "")
    assert seen == [None]


def test_inputs_stamp_keeps_the_live_proof_ledger_when_its_import_fails(world, monkeypatch):
    """Review d7a5dc68.3."""
    monkeypatch.setitem(sys.modules, "wl_liveproof", None)
    names = [e[0] for e in BA.inputs_stamp(world.root)]
    assert any(n.endswith("live-proof.jsonl") for n in names)


def test_mixed_unsplit_lists_landed_boxes_with_no_map_and_exits_1(world):
    rows, head, base = BA.audit(world.root, ME)
    text, rc = BA.render(rows, head, base, mixed=True)
    assert rc == 1
    for k in ("tick", "stale", "live", "lp"):
        assert "#%s" % SIG[k] in text
    assert "#%s" % SIG["linked"] not in text


def test_live_owed_filter_lists_only_the_live_owed_box(world):
    rows, head, base = BA.audit(world.root, ME)
    text, _rc = BA.render(rows, head, base, live_owed=True)
    assert "#%s" % SIG["live"] in text
    assert "#%s" % SIG["tick"] not in text


def test_control_an_empty_report_store_leaves_the_report_linked_box_untouched(world, monkeypatch):
    empty = world.reports.parent / "empty"
    empty.mkdir()
    monkeypatch.setenv("WORKLIST_REPORTS_DIR", str(empty))
    # The old receipt of the live box is dropped too: with no landed commit it would prove the box on its own, and the control is about the report alone.
    ledger = world.root / "agent" / "ledgers" / "live-proof.jsonl"
    ledger.write_text(ledger.read_text(encoding="utf-8").splitlines()[0] + "\n", encoding="utf-8")
    rows, head, base = BA.audit(world.root, ME)
    assert _by_sig(rows)[SIG["live"]].verdict == "untouched"
    text, _ = BA.render(rows, head, base, shas=[world.shas["live"][:9]])
    assert "%s untouched" % world.shas["live"][:9] in text


def test_cli_box_audit_runs_from_the_project(world):
    done = subprocess.run(
        ["python3", str(wlfix.HOOK), "--box-audit", ME, "--mixed-unsplit"],
        cwd=str(world.root),
        env={
            **wlfix.scrubbed_environ(),
            "CLAUDE_PROJECT_DIR": str(world.root),
            "WORKLIST_SESSION_ID": wlfix.SID,
            "WORKLIST_REPORTS_DIR": str(world.reports),
            **GIT_ENV,
            "TMPDIR": str(world.root.parent / "tmp"),
        },
        capture_output=True,
        text=True,
        check=False,
    )
    assert done.returncode == 1, done.stderr
    assert "open box(es) with landed work and no clause map" in done.stdout
    assert pathlib.Path(world.root / "agent" / "plans" / PLAN).is_file()


# ---- T11: live-owed on release ------------------------------------------------------------


def test_release_of_an_item_naming_a_landed_box_appends_live_owed_and_lists_it(world):
    pb = wlfix.import_wl("wl_planbox")
    rows = BA.release_live_owed(world.root, "finish the box %s" % SIG["live"], ME, "abcd1234")
    assert [(r["sig"], r["clause"], r["state"], r["ref"]) for r in rows] == [
        (SIG["live"], "all", "live-owed", "released #abcd1234")
    ]
    assert pb.box_state(world.root, REL, SIG["live"])["all"][0] == "live-owed"
    again = BA.release_live_owed(world.root, "finish the box %s" % SIG["live"], ME, "abcd1234")
    assert again == []
    audit, head, base = BA.audit(world.root, ME)
    text, _rc = BA.render(audit, head, base, live_owed=True)
    assert "#%s" % SIG["live"] in text


def test_release_control_a_box_with_no_landed_work_appends_nothing(world):
    ledger = world.root / "agent" / "ledgers" / "plan-box-progress.jsonl"
    before = ledger.read_bytes()
    assert BA.release_live_owed(world.root, "box %s" % SIG["untouched"], ME, "abcd1234") == []
    assert BA.release_live_owed(world.root, "no box named here", ME, "abcd1234") == []
    assert ledger.read_bytes() == before


def test_release_control_the_message_stays_byte_identical(wl):
    added = wl.cli("--add", wlfix.ME, "release probe for box 0123abcd")
    item = added.out.split("#", 1)[1].split()[0].rstrip(":.,")
    assert wl.cli("--lease", wlfix.ME, item, "+30", "worker:relbg").rc == 0
    got = wl.cli("--lease", wlfix.ME, item, "release")
    assert got.rc == 0, got.err
    assert got.out == (
        "released #%s back to open; it is ordinary open work again, claimed by no worker\n" % item
    )


def test_release_writes_and_lists_the_live_owed_row_through_the_cli_helper(world, capsys):
    """Review 0e0808a5.1, CONTROL half: the helper the `--lease ... release` branch calls writes the row and lists it, rc 0."""
    wl = wlfix.import_wl("worklist").CLI
    assert wl._release_live_owed(world.root, "box %s" % SIG["live"], ME, "beef0001") == 0
    got = capsys.readouterr()
    assert "live-owed %s#%s clause all" % (PLAN, SIG["live"]) in got.out
    assert got.err == ""


def test_release_names_a_failed_live_owed_write_and_exits_1(world, capsys, monkeypatch):
    """Review 0e0808a5.1: an audit or ledger failure was swallowed by `contextlib.suppress(Exception)`, so the release read as complete with the half unscheduled. It is said now, with the command that lists what is owed."""
    wl = wlfix.import_wl("worklist").CLI

    def broken(*_a, **_k):
        raise OSError("ledger is read-only")

    monkeypatch.setattr(BA, "release_live_owed", broken)
    assert wl._release_live_owed(world.root, "box %s" % SIG["live"], ME, "beef0002") == 1
    err = capsys.readouterr().err
    assert "live-owed: NOT WRITTEN for #beef0002 (OSError: ledger is read-only)" in err
    assert "--box-audit %s --live-owed" % ME in err


def test_state_owed_demand_reads_the_cached_audit(world, capsys):
    """Review a94cd7a7.2: the `--state` wiring hands `agent_state_shape` exactly what the cached audit answers, silently."""
    wl = wlfix.import_wl("worklist").CLI
    assert wl._owed_for_state(world.root, ME) == BA.owned_owed_cached(world.root, ME)
    assert capsys.readouterr().err == ""


def test_state_owed_demand_says_when_the_audit_cannot_run(world, capsys, monkeypatch):
    """Review a94cd7a7.2: a failing audit demands nothing (the document is never locked), and says the demand went unchecked rather than reading as nothing owed."""
    wl = wlfix.import_wl("worklist").CLI

    def broken(*_a, **_k):
        raise ValueError("bad ledger row")

    monkeypatch.setattr(BA, "owned_owed_cached", broken)
    assert wl._owed_for_state(world.root, ME) is None
    assert "owed ticks: UNCHECKED" in capsys.readouterr().err


@pytest.mark.parametrize(
    ("cached", "computes"),
    [("uninvestigated_cached", "_compute_bindings"), ("owned_owed_cached", "audit")],
)
def test_the_audit_cache_misses_on_every_input_it_reads(
    world, monkeypatch, tmp_path, cached, computes
):
    """Review 82fd346d.1 and ec1efb0e.2: at one HEAD a plan edit, a live-proof row or a captured report changes a verdict, so each must miss the cache. CONTROL: an unchanged world hits it. `uninvestigated_cached` reads the bindings since PLAN-box-lease-binding.md D5, so its recompute is `_compute_bindings`."""
    monkeypatch.setenv("TMPDIR", str(tmp_path))
    fn = getattr(BA, cached)
    fn(world.root, ME)
    calls = []
    real = getattr(BA, computes)

    def counting(*a, **k):
        calls.append(1)
        return real(*a, **k)

    monkeypatch.setattr(BA, computes, counting)
    fn(world.root, ME)
    assert calls == [], "an unchanged world missed the cache"
    plan = world.root / "agent" / "plans" / PLAN
    ledger = world.root / "agent" / "ledgers" / "live-proof.jsonl"
    # Review 1a8431fd.1: the progress ledger, the investigation ledger and the report index each miss the stamp too.
    progress = world.root / "agent" / "ledgers" / "plan-box-progress.jsonl"
    investigations = world.root / "agent" / "ledgers" / "plan-investigation.jsonl"
    index = world.reports / "index.jsonl"
    other_plan = world.root / "agent" / "plans" / "PLAN-other.md"
    other_plan.write_text("# PLAN: other\n\nStatus: approved\nOwner: %s\n" % ME, encoding="utf-8")
    fn(world.root, ME)
    calls.clear()
    for path in (plan, ledger, progress, investigations, index, other_plan):
        before = path.read_bytes()
        try:
            path.write_bytes(before + b"\n")
            fn(world.root, ME)
        finally:
            path.write_bytes(before)
        assert calls, "a change to %s hit the stale cache" % path.name
        calls.clear()
        fn(world.root, ME)
        calls.clear()


def test_report_rows_compare_the_merge_base_in_utc(world):
    """Review ec1efb0e.5: the report at 2099-01-01T00:00:00Z is AFTER a merge-base of 2099-01-01T00:30:00+01:00 once the offset is applied (that is 23:30Z the day before, so the report stays); a bare cut of the offset compared 00:30 with 00:00 and dropped it."""
    assert [rid for rid, _row in BA.report_rows(world.root, "2099-01-01T00:30:00+01:00")]
    assert not [rid for rid, _row in BA.report_rows(world.root, "2099-01-01T00:30:00+00:00")]


def test_report_rows_keep_a_capped_row_whose_body_is_gone(world):
    """Review c44d4b9a.1: a `boxes_capped` row with an unreadable body still yields the boxes the index kept."""
    box = {"plan": PLAN, "sig": SIG["tick"], "state": "done", "commits": [], "landed": "all"}
    _jsonl(
        world.reports / "index.jsonl",
        [
            {
                "ev": "report",
                "id": "rep000000002",
                "at": "2099-01-01T00:00:00Z",
                "body": "missing/none.md",
                "boxes": [box],
                "boxes_capped": True,
            }
        ],
    )
    got = BA.report_rows(world.root)
    assert [(rid, row.sig) for rid, row in got] == [("rep000000002", SIG["tick"])]


def test_the_descends_memo_asks_git_once_per_pair(world, monkeypatch):
    """Review ec1efb0e.3: the receipts of a box share their landed commits and heads."""
    calls = []
    real = BA._git

    def counting(root, *args):
        calls.append(args)
        return real(root, *args)

    monkeypatch.setattr(BA, "_git", counting)
    memo: dict[tuple[str, str], bool] = {}
    older, newer = world.shas["tick"], world.shas["live"]
    assert BA._descends(world.root, older, newer, memo)
    assert BA._descends(world.root, older, newer, memo)
    assert len(calls) == 1


# ---- T10: the blocking check plan-box-owed -----------------------------------------------


def test_stopcheck_the_threshold_is_two_stops():
    assert BA.OWED_STOPS == 2


def test_stopcheck_a_landed_box_nothing_has_read_blocks_on_the_second_stop_and_the_verdict_silences_it(
    world,
):
    """The world's live box landed through a report's TICK line with no Plan-Box trailer, so the binding reader does not bind it; the trailer-landed linked box does."""
    root = world.root
    body = "J18 a trailer-landed box with no investigation. Accept: unit test rc=0."
    plan = root / REL
    plan.write_text(plan.read_text(encoding="utf-8") + "- [ ] %s\n" % body, encoding="utf-8")
    sig = R.box_sig(body)
    _commit(root, "z-%s.txt" % sig, "feat: z\n\nPlan-Box: %s#%s clauses=all\n" % (PLAN, sig))
    key = "%s#%s" % (PLAN, sig)
    memo = None
    for stop in (1, 2):
        memo, blocking = BA.stop_check(memo, BA.uninvestigated(BA.bindings(root), ME))
        keys = [k for k, _l, _c in blocking]
        if stop < 2:
            assert key not in keys
        else:
            assert key in keys
            got = {k: c for k, _l, c in blocking}[key]
            assert got == "worklist.py --box-judge %s %s %s --write" % (ME, REL, sig)
    _jsonl_append(
        root / "agent" / "ledgers" / "plan-investigation.jsonl",
        {
            "plan": REL,
            "sig": sig,
            "verdict": "partial",
            "owed": "live",
            "head": _git(root, "rev-parse", "HEAD"),
        },
    )
    memo, blocking = BA.stop_check(memo, BA.uninvestigated(BA.bindings(root), ME))
    assert key not in [k for k, _l, _c in blocking]
    assert key not in memo


PROJECT = pathlib.Path("/home/developer/console")


def _fake_proc(tmp_path, pid, argv, cwd=None, age_min=1, root=PROJECT):
    """One /proc entry: cmdline, a cwd symlink, and a stat whose start time is `age_min` minutes before the fake now (clock 1000000 s, btime 0, 100 ticks/s)."""
    d = tmp_path / str(pid)
    d.mkdir()
    (d / "cmdline").write_bytes(b"\0".join(a.encode() for a in argv) + b"\0")
    (d / "cwd").symlink_to(str(cwd if cwd is not None else root))
    start = 1000000 - age_min * 60
    fields = ["S"] + ["0"] * 18 + [str(int(start * 100))] + ["0"] * 5
    (d / "stat").write_text("%d (python3) %s\n" % (pid, " ".join(fields)), encoding="utf-8")
    (tmp_path / "stat").write_text("cpu 0\nbtime 0\n", encoding="utf-8")


def _runs(tmp_path, root=PROJECT):
    return BA.live_judge_runs(ME, root, proc=str(tmp_path), now=1000000)


SCRIPT = str(PROJECT / ".claude/hooks/stop/worklist.py")
ROWS = [
    ("PLAN-a.md#aaaaaaaa", "line a", "cmd a"),
    ("PLAN-b.md#bbbbbbbb", "line b", "cmd b"),
]


def test_live_judge_run_of_this_session_is_found_and_covers_landed(tmp_path):
    _fake_proc(tmp_path, 4242, ["python3", SCRIPT, "--box-judge", ME, "--landed", "--write"])
    fresh, stale = _runs(tmp_path)
    assert [r[0] for r in fresh] == [4242]
    assert stale == []
    blocking, advisory, note = BA.owed_split(ROWS, fresh, stale)
    assert blocking == []
    assert "pid 4242" in advisory
    assert note == ""


def test_a_run_naming_one_box_covers_only_that_box(tmp_path):
    _fake_proc(
        tmp_path,
        7,
        ["python3", SCRIPT, "--box-judge", ME, "/x/agent/plans/PLAN-a.md", "aaaaaaaa", "--write"],
    )
    fresh, stale = _runs(tmp_path)
    blocking, advisory, _note = BA.owed_split(ROWS, fresh, stale)
    assert [r[0] for r in blocking] == ["PLAN-b.md#bbbbbbbb"]
    assert "1 landed box" in advisory


def test_control_no_dry_foreign_or_wrong_script_run_stands_the_check_down(tmp_path):
    assert _runs(tmp_path) == ([], [])
    _fake_proc(tmp_path, 1, ["python3", SCRIPT, "--box-judge", ME, "--landed"])
    _fake_proc(tmp_path, 2, ["python3", SCRIPT, "--box-judge", "cafe1234", "--write"])
    _fake_proc(tmp_path, 3, ["vim", "--box-judge", ME, "--write"])
    assert _runs(tmp_path) == ([], [])
    assert BA.live_judge_runs(ME, PROJECT, proc=str(tmp_path / "missing")) == ([], [])
    blocking, advisory, _n = BA.owed_split(ROWS, [], [])
    assert blocking == ROWS
    assert advisory is None


def test_a_run_in_another_checkout_is_foreign(tmp_path):
    other = tmp_path / "elsewhere"
    other.mkdir()
    _fake_proc(
        tmp_path,
        5,
        ["python3", str(other / "worklist.py"), "--box-judge", ME, "--landed", "--write"],
        cwd=other,
    )
    _fake_proc(
        tmp_path, 6, ["python3", SCRIPT, "--box-judge", ME, "--landed", "--write"], cwd=other
    )
    assert _runs(tmp_path) == ([], [])


def test_a_stale_run_does_not_stand_down_and_the_block_names_it(tmp_path):
    _fake_proc(
        tmp_path, 9, ["python3", SCRIPT, "--box-judge", ME, "--landed", "--write"], age_min=61
    )
    fresh, stale = _runs(tmp_path)
    assert fresh == []
    assert [r[0] for r in stale] == [9]
    blocking, advisory, note = BA.owed_split(ROWS, fresh, stale)
    assert blocking == ROWS
    assert advisory is None
    assert "pid 9" in note


def test_a_run_with_an_unreadable_stat_is_stale_with_an_unknown_age_and_the_block_names_it(
    tmp_path, monkeypatch
):
    _fake_proc(tmp_path, 8, ["python3", SCRIPT, "--box-judge", ME, "--landed", "--write"])
    (tmp_path / "8" / "stat").unlink()
    fresh, stale = _runs(tmp_path)
    assert fresh == []
    assert [r[0] for r in stale] == [8]
    blocking, _adv, note = BA.owed_split(ROWS, fresh, stale)
    assert blocking == ROWS
    assert "pid 8, age unknown" in note
    checks = wlfix.import_wl("wl_checks")
    vadds, _adv = _drive_landed_work(checks, monkeypatch, [], stale)
    text = next(t for k, t in vadds if k == "plan-box-owed")
    assert "HOOK BUG" not in text
    assert "pid 8" in text


def test_control_a_known_age_still_renders_in_minutes(tmp_path):
    _fake_proc(
        tmp_path, 9, ["python3", SCRIPT, "--box-judge", ME, "--landed", "--write"], age_min=75
    )
    _fresh, stale = _runs(tmp_path)
    assert "pid 9, 75 min old" in BA.owed_split(ROWS, [], stale)[2]


def test_a_lease_run_covers_no_box_even_with_landed_and_a_plain_landed_run_covers_all():
    a = ["python3", "worklist.py", "--box-judge", ME]
    assert BA._judge_cover([*a, "--lease", "d778be9d-1", "--landed", "--write"], 2) == set()
    assert BA._judge_cover([*a, "--landed", "--write"], 2) is None


def _drive_landed_work(checks, monkeypatch, fresh, stale):
    """Run the real `landed-work` segment of the Stop hook over two owed rows with the live-run reader faked; returns (vadd calls, outq_add calls)."""
    wl_ci = wlfix.import_wl("wl_ci")
    vadds: list[Any] = []
    advisories: list[Any] = []
    monkeypatch.setattr(BA, "uninvestigated_cached", lambda _root, _me: list(ROWS))
    monkeypatch.setattr(BA, "stop_check", lambda _memo, cur, _threshold=2: ({}, list(cur)))
    monkeypatch.setattr(BA, "live_judge_runs", lambda _me, _root, **_k: (fresh, stale))
    monkeypatch.setattr(wl_ci, "publish_divergence", lambda _root: ("ok", 0, ""))
    monkeypatch.setattr(wl_ci, "submodule_pointer_moves", lambda _root: [])
    monkeypatch.setattr(checks, "outq_add", lambda *a, **_k: (advisories.__iadd__([a]), True)[1])
    ns = {
        "me8": ME,
        "root": str(PROJECT),
        "state_doc": {},
        "vadd": lambda key, _always, text, **_k: vadds.append((key, text)),
        "vsig_clear": lambda *_a, **_k: None,
        "worklist": None,
        "session_id": ME,
    }
    checks._stop_landed_work(ns)
    return vadds, advisories


def test_the_check_files_owed_boxes_as_an_advisory_while_a_fresh_run_covers_them(monkeypatch):
    checks = wlfix.import_wl("wl_checks")
    fresh = [(4242, "worklist.py --box-judge", None, 1.0)]
    vadds, advisories = _drive_landed_work(checks, monkeypatch, fresh, [])
    assert [k for k, _t in vadds if k == "plan-box-owed"] == []
    assert len(advisories) == 1
    assert "plan-box-owed" in advisories[0]
    assert "pid 4242" in advisories[0][4]


def test_control_the_check_blocks_when_no_run_exists(monkeypatch):
    checks = wlfix.import_wl("wl_checks")
    vadds, advisories = _drive_landed_work(checks, monkeypatch, [], [])
    texts = [t for k, t in vadds if k == "plan-box-owed"]
    assert len(texts) == 1
    # The crash branch files under the same key (review 2298a04c.3), so the text is the control.
    assert "HOOK BUG" not in texts[0]
    assert "LANDED, AWAITING A TICK" in texts[0]
    assert "line a" in texts[0]
    assert advisories == []


def test_the_check_blocks_and_names_a_stale_run(monkeypatch):
    checks = wlfix.import_wl("wl_checks")
    vadds, advisories = _drive_landed_work(
        checks, monkeypatch, [], [(9, "worklist.py --box-judge", None, 75.0)]
    )
    text = next(t for k, t in vadds if k == "plan-box-owed")
    assert "pid 9" in text
    assert advisories == []


NOW = 1_000_000.0
BATCH = ["python3", "-m", "rediacc_ci", "worktree", "land", "--batch-all", "--all", "--me", ME]
# The review 62bba439.1 spoof: the words in a free-form argv of a process that is no landing.
SPOOF = [
    "python3",
    "-c",
    "import time; time.sleep(600)",
    "worktree",
    "land",
    "--batch-all",
    "--me",
    ME,
]
HOLD = ["/usr/bin/python3", "-I", "-c", "import sys; sys.stdin.buffer.read()"]


def _land_fixture(tmp_path):
    """`(proc dir, checkout root)`: a fake /proc whose boot time puts the fake now at NOW, and a checkout with a `.git` directory (the git common dir the landing records sit in)."""
    proc = tmp_path / "proc"
    root = tmp_path / "co"
    proc.mkdir()
    (root / ".git").mkdir(parents=True)
    (proc / "stat").write_text("cpu 0\nbtime %d\n" % (NOW - 100000), encoding="utf-8")
    return proc, root


def _start(age_min):
    return int((100000 - age_min * 60) * os.sysconf("SC_CLK_TCK"))


def _fake_land_proc(proc, pid, argv, cwd, age_min=5, exe="/usr/bin/python3.14", ppid=1):
    """One fake /proc entry: cmdline, cwd and exe links, a stat started `age_min` minutes before NOW, and a status naming `ppid`."""
    d = proc / str(pid)
    d.mkdir()
    (d / "cmdline").write_bytes(b"\0".join(a.encode() for a in argv) + b"\0")
    (d / "cwd").symlink_to(str(cwd))
    (d / "exe").symlink_to(exe)
    fields = ["S"] + ["0"] * 18 + [str(_start(age_min))] + ["0"] * 5
    (d / "stat").write_text("%d (python3) %s\n" % (pid, " ".join(fields)), encoding="utf-8")
    (d / "status").write_text("Name:\tpython3\nPPid:\t%d\n" % ppid, encoding="utf-8")


def _lock(root, pid, label="batch:%s-1,%s-2" % (ME, ME)):
    (root / ".git" / "rediacc-land.lock").write_text("%d %s\n" % (pid, label), encoding="utf-8")


def _batches(proc, root, **kw):
    return BA.live_batch_lands(ME, root, proc=str(proc), now=NOW, **kw)


def test_a_batch_named_by_the_land_lock_stands_the_check_down(tmp_path):
    proc, root = _land_fixture(tmp_path)
    _fake_land_proc(proc, 777, BATCH, root)
    _lock(root, 777)
    rows, problems = _batches(proc, root)
    assert [p for p, _a, _c in rows] == [777]
    assert problems == []
    note = BA.batch_standdown_note([("k", "l", "c")], rows)
    assert "pid 777" in note
    assert "stood down" in note
    # Review 62bba439.3: the note says what the code does; no verdict is read.
    assert "verdict" not in note
    assert "%d minutes" % BA.BATCH_LAND_MAX_MIN in note


def test_a_batch_named_by_its_check_marker_stands_down_only_at_the_recorded_start(tmp_path):
    proc, root = _land_fixture(tmp_path)
    _fake_land_proc(proc, 778, BATCH, root)
    marker = root / ".git" / ("rediacc-land.check.778")
    marker.write_text("778 %d batch:%s-1\n" % (_start(5), ME), encoding="utf-8")
    assert [p for p, _a, _c in _batches(proc, root)[0]] == [778]
    # Control: the pid now belongs to a process started at another time.
    marker.write_text("778 %d batch:%s-1\n" % (_start(9), ME), encoding="utf-8")
    assert _batches(proc, root)[0] == []


def test_a_batch_holding_a_lease_tree_of_this_session_stands_down(tmp_path):
    proc, root = _land_fixture(tmp_path)
    tree = root / ".claude" / "worktrees" / ("%s-5" % ME)
    other = root / ".claude" / "worktrees" / "cafe1234-5"
    tree.mkdir(parents=True)
    other.mkdir(parents=True)
    _fake_land_proc(proc, 779, BATCH, root)
    _fake_land_proc(proc, 780, HOLD, other, ppid=779)
    # Control: a holder in another session's lease tree names no batch of this session.
    assert _batches(proc, root)[0] == []
    _fake_land_proc(proc, 781, HOLD, tree, ppid=779)
    assert [p for p, _a, _c in _batches(proc, root)[0]] == [779]


def test_a_free_form_argv_carrying_the_land_words_does_not_stand_down(tmp_path):
    """Review 62bba439.1: the spoof stood the check down for up to 120 minutes; it now does not, with or without a record naming its pid."""
    proc, root = _land_fixture(tmp_path)
    _fake_land_proc(proc, 900, SPOOF, root)
    assert _batches(proc, root) == ([], [])
    _lock(root, 900)
    tree = root / ".claude" / "worktrees" / ("%s-5" % ME)
    tree.mkdir(parents=True)
    _fake_land_proc(proc, 901, HOLD, tree, ppid=900)
    assert _batches(proc, root) == ([], [])


def test_the_tool_argv_without_a_landing_record_or_under_another_exe_does_not_stand_down(tmp_path):
    proc, root = _land_fixture(tmp_path)
    _fake_land_proc(proc, 910, BATCH, root)
    # A batch still before its first pick, or a process that only looks like one: no lock, marker or holder names it.
    assert _batches(proc, root) == ([], [])
    _fake_land_proc(proc, 911, BATCH, root, exe="/usr/bin/sleep")
    _lock(root, 911)
    assert _batches(proc, root) == ([], [])


def test_control_stale_foreign_checkout_other_session_or_absent_batch_does_not_stand_down(tmp_path):
    proc, root = _land_fixture(tmp_path)
    other = tmp_path / "other"
    other.mkdir()
    assert _batches(proc, root) == ([], [])
    _lock(root, 1)
    assert _batches(proc, root) == ([], [])  # the lock names a pid that is gone
    _fake_land_proc(proc, 1, BATCH, root, age_min=500)
    assert _batches(proc, root)[0] == []
    _fake_land_proc(proc, 2, BATCH, other)
    _lock(root, 2)
    assert _batches(proc, root)[0] == []
    _fake_land_proc(proc, 3, [*BATCH[:-1], "cafe1234"], root)
    _lock(root, 3)
    assert _batches(proc, root)[0] == []
    _fake_land_proc(proc, 4, BATCH, root)
    _lock(root, 4, label="%s-9" % ME)  # a single-lease land, not a batch
    assert _batches(proc, root)[0] == []


def test_an_unreadable_land_lock_is_named_and_stands_nothing_down(tmp_path):
    proc, root = _land_fixture(tmp_path)
    _fake_land_proc(proc, 777, BATCH, root)
    (root / ".git" / "rediacc-land.lock").mkdir()
    rows, problems = _batches(proc, root)
    assert rows == []
    assert len(problems) == 1
    assert "rediacc-land.lock" in problems[0]
    (root / ".git" / "rediacc-land.lock").rmdir()
    (root / ".git" / "rediacc-land.lock").write_text("garbage\n", encoding="utf-8")
    rows, problems = _batches(proc, root)
    assert rows == []
    assert "no `<pid> <label>` line" in problems[0]


def _drive_with_batches(checks, monkeypatch, tmp_path, setup):
    """Run the real landed-work segment with `live_batch_lands` reading the fake /proc and checkout `setup(proc, root)` built (review 62bba439.2)."""
    proc, root = _land_fixture(tmp_path)
    setup(proc, root)
    real = BA.live_batch_lands
    monkeypatch.setattr(
        BA, "live_batch_lands", lambda me, _root, **_k: real(me, root, proc=str(proc), now=NOW)
    )
    return _drive_landed_work(checks, monkeypatch, [], [])


def _alive(proc, root):
    _fake_land_proc(proc, 777, BATCH, root)
    _lock(root, 777)


def test_the_segment_files_an_advisory_while_a_batch_is_alive(monkeypatch, tmp_path):
    checks = wlfix.import_wl("wl_checks")
    vadds, advisories = _drive_with_batches(checks, monkeypatch, tmp_path, _alive)
    assert [k for k, _t in vadds if k == "plan-box-owed"] == []
    assert len(advisories) == 1
    assert advisories[0][3] == "plan-box-owed"
    assert "pid 777" in advisories[0][4]


def test_the_segment_blocks_once_the_batch_is_gone(monkeypatch, tmp_path):
    checks = wlfix.import_wl("wl_checks")
    vadds, advisories = _drive_with_batches(
        checks, monkeypatch, tmp_path, lambda _proc, root: _lock(root, 777)
    )
    texts = [t for k, t in vadds if k == "plan-box-owed"]
    assert len(texts) == 1
    assert "LANDED, AWAITING A TICK" in texts[0]
    assert advisories == []


def test_the_segment_blocks_once_the_batch_ages_out(monkeypatch, tmp_path):
    checks = wlfix.import_wl("wl_checks")

    def aged(proc, root):
        _fake_land_proc(proc, 777, BATCH, root, age_min=BA.BATCH_LAND_MAX_MIN + 5)
        _lock(root, 777)

    vadds, advisories = _drive_with_batches(checks, monkeypatch, tmp_path, aged)
    texts = [t for k, t in vadds if k == "plan-box-owed"]
    assert len(texts) == 1
    assert "LANDED, AWAITING A TICK" in texts[0]
    assert advisories == []


def test_the_segment_blocks_and_names_an_unreadable_land_lock(monkeypatch, tmp_path):
    checks = wlfix.import_wl("wl_checks")

    def unreadable(proc, root):
        _fake_land_proc(proc, 777, BATCH, root)
        (root / ".git" / "rediacc-land.lock").mkdir()

    vadds, advisories = _drive_with_batches(checks, monkeypatch, tmp_path, unreadable)
    texts = [t for k, t in vadds if k == "plan-box-owed"]
    assert len(texts) == 1
    assert "A batch landing could not be read" in texts[0]
    assert "rediacc-land.lock" in texts[0]
    assert advisories == []


def _jsonl_append(path, row):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(row) + "\n")


def test_stopcheck_a_failing_audit_is_reported_not_swallowed():
    """Review 82fd346d.3: the try around the audit in run_stop must name its failure, never end in a bare pass."""
    path = pathlib.Path(wlfix.import_wl("wl_checks").__file__)
    tree = ast.parse(path.read_text(encoding="utf-8"))
    tries = [
        node
        for node in ast.walk(tree)
        if isinstance(node, ast.Try)
        and "uninvestigated_cached" in ast.unparse(ast.Module(node.body, []))
    ]
    assert len(tries) == 1
    handler = tries[0].handlers[0]
    assert not all(isinstance(stmt, ast.Pass) for stmt in handler.body)
    assert "plan-box-owed" in ast.unparse(ast.Module(handler.body, []))
    # Review 7301f987.1/.2: the second vadd argument is `always` (the tier), not pass/fail; the failure report rides the key's own tier, so it is False and the call still adds a violation.
    call = next(
        n
        for n in ast.walk(ast.Module(handler.body, []))
        if isinstance(n, ast.Call) and getattr(n.func, "id", "") == "vadd"
    )
    assert [ast.literal_eval(a) for a in call.args[:2]] == ["plan-box-owed", False]


def test_stopcheck_the_key_is_in_the_effort_table_and_off_at_off():
    effort = wlfix.import_wl("wl_effort")
    blocking, _advisory = effort.produced_keys()
    assert "plan-box-owed" in blocking
    assert effort.verdict("plan-box-owed", "off") == "off"
    assert effort.verdict("plan-box-owed", "on") == "block"
    # Review 1f562c00.3: every level outside `off` is pinned. The dial has `on` and, since 2026-12-22, `proof`; the retired words are no levels, and an unknown level blocks.
    assert effort.LEVELS == ("off", "proof", "on")
    assert effort.verdict("plan-box-owed", "proof") == "off"
    assert effort.verdict("plan-box-owed", "high") == "block"


def test_latest_investigations_keeps_the_later_row_and_skips_unhashable_keys():
    """Review cd51d482.1: the per-(plan, sig) index keeps the LATER row, which is `investigation_for`'s answer, and skips a row whose plan or sig cannot be a key instead of raising."""
    rows = [
        {"plan": REL, "sig": "aaaa0001", "verdict": "partial"},
        {"plan": REL, "sig": "bbbb0002", "verdict": "partial"},
        {"plan": ["not", "hashable"], "sig": "aaaa0001", "verdict": "bad"},
        {"plan": REL, "sig": {"no": "key"}, "verdict": "bad"},
        {"plan": REL, "sig": "aaaa0001", "verdict": "complete"},
    ]
    got = BA.latest_investigations(rows)
    assert got[(REL, "aaaa0001")]["verdict"] == "complete"
    assert got[(REL, "bbbb0002")]["verdict"] == "partial"
    assert len(got) == 2
    for sig in ("aaaa0001", "bbbb0002"):
        assert got[(REL, sig)] is R.investigation_for(None, REL, sig, rows=rows)


def test_control_latest_investigations_an_earlier_row_does_not_win():
    """The control: reversed, the other row is the latest, so the index follows order, not the verdict."""
    rows = [
        {"plan": REL, "sig": "aaaa0001", "verdict": "complete"},
        {"plan": REL, "sig": "aaaa0001", "verdict": "partial"},
    ]
    assert BA.latest_investigations(rows)[(REL, "aaaa0001")]["verdict"] == "partial"


# ---- the binding reader, agent/plans/PLAN-box-lease-binding.md D1 (box BB1) ---------------------
#
# One fixture repository per test: a plan of open boxes on a live branch past `main`, a commit before the merge base naming one box, and lease trees cut under `.claude/worktrees/<id>` the way `./run.sh worktree lease` cuts them (a detached linked tree plus its record in `<common>/rediacc-worktrees/<id>.json`). THE CONTROL is the lease source switched off: the box whose only work is an unlanded lease commit then reads unbound.

W = wlfix.import_wl("wl_worktrees")
BIND = {
    "lease": "B1 the box an unlanded lease commit serves",
    "declared": "B2 the box a lease record declares",
    "past": "B3 the box landed before the merge base",
    "free": "B4 the box nothing serves",
}
BSIG = {k: R.box_sig(v) for k, v in BIND.items()}


class Bound:
    def __init__(self, root):
        self.root = root
        self.common = pathlib.Path(
            _git(root, "rev-parse", "--path-format=absolute", "--git-common-dir")
        )

    def lease(self, lease_id, *, agent="", declared=()):
        path = self.root / ".claude" / "worktrees" / lease_id
        path.parent.mkdir(parents=True, exist_ok=True)
        _git(self.root, "worktree", "add", "-q", "--detach", str(path), "HEAD")
        record = {
            "id": lease_id,
            "path": str(path),
            "owner": ME,
            "agent": agent,
            "base": {".": _git(self.root, "rev-parse", "HEAD")},
            "tree": "development",
            "created_at": "2026-12-03T18:00:00Z",
        }
        if declared:
            record["boxes"] = [
                {"plan": PLAN, "sig": BSIG[k], "source": "declared", "at": "2026-12-03T18:00:00Z"}
                for k in declared
            ]
        store = self.common / "rediacc-worktrees"
        store.mkdir(exist_ok=True)
        (store / ("%s.json" % lease_id)).write_text(json.dumps(record), encoding="utf-8")
        return path

    def finish(self, lease_id):
        store = self.common / "rediacc-worktrees"
        (store / ("%s.finished" % lease_id)).write_text('{"agent": "x"}', encoding="utf-8")

    def inv(self, key, verdict, **extra):
        ledger = self.root / "agent" / "ledgers" / "plan-investigation.jsonl"
        ledger.parent.mkdir(parents=True, exist_ok=True)
        row = {"plan": REL, "sig": BSIG[key], "verdict": verdict}
        row["head"] = _git(self.root, "rev-parse", "HEAD")
        row.update(extra)
        with ledger.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(row) + "\n")

    def bindings(self, **kw):
        return BA.bindings(self.root, **kw)

    def state(self, key, **kw):
        row = self.bindings(**kw).get((REL, BSIG[key]))
        return row["state"] if row else None


def _trailer(key, clauses="all"):
    return "feat: %s\n\nPlan-Box: %s#%s clauses=%s\n" % (key, PLAN, BSIG[key], clauses)


@pytest.fixture
def bound(tmp_path, monkeypatch):
    for key, value in GIT_ENV.items():
        monkeypatch.setenv(key, value)
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    monkeypatch.setenv("WORKLIST_REPORTS_DIR", str(tmp_path / "no-reports"))
    root = (tmp_path / "proj").resolve()
    root.mkdir()
    _git(root, "init", "-q", "-b", "main")
    plan = root / "agent" / "plans" / PLAN
    plan.parent.mkdir(parents=True)
    plan.write_text(
        "# PLAN: fx\n\nStatus: approved\nOwner: %s\n\n## Tasks\n\n" % ME
        + "".join("- [ ] %s\n" % b for b in BIND.values()),
        encoding="utf-8",
    )
    _commit(root, "base.txt", "base")
    _commit(root, "past.txt", _trailer("past"))
    _git(root, "switch", "-q", "-c", "0101-1")
    _commit(root, "branch.txt", "chore: the live branch moves past main")
    return Bound(root)


def test_bind_an_unlanded_lease_commit_naming_an_open_box_reads_in_flight(bound):
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    sha = _commit(tree, "b1.txt", _trailer("lease"))
    row = bound.bindings()[(REL, BSIG["lease"])]
    assert row["state"] == BA.IN_FLIGHT, row
    assert row["lease"] == "agent-aaaa1111"
    assert row["commits"] == 1
    assert row["status"] == "live", "no finished marker and no roster: the writer counts as live"
    assert bound.state("free") is None
    links = BA.lease_links(bound.root)
    assert links["agent-aaaa1111"]["boxes"] == {(PLAN, BSIG["lease"]): [sha]}


def test_bind_control_the_lease_source_switched_off_reads_the_box_unbound(bound, monkeypatch):
    """CONTROL: the same world with `lease_links` answering nothing; the box the lease commit serves is unbound, so the case above reads IN-FLIGHT only through the lease source."""
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    _commit(tree, "b1.txt", _trailer("lease"))
    monkeypatch.setattr(BA, "lease_links", lambda *_a, **_k: {})
    assert bound.state("lease", use_cache=False) is None


def test_bind_a_finished_writer_with_an_unlanded_commit_stays_in_flight(bound):
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    _commit(tree, "b1.txt", _trailer("lease"))
    bound.finish("agent-aaaa1111")
    row = bound.bindings()[(REL, BSIG["lease"])]
    assert (row["state"], row["status"]) == (BA.IN_FLIGHT, "finished"), row


def test_bind_the_commit_landed_by_cherry_pick_x_reads_landed_awaiting_tick(bound):
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    sha = _commit(tree, "b1.txt", _trailer("lease"))
    _git(bound.root, "cherry-pick", "-x", sha)
    picked = _git(bound.root, "rev-parse", "HEAD")
    assert W.lease_commits(bound.root)["agent-aaaa1111"]["commits"] == {}
    row = bound.bindings()[(REL, BSIG["lease"])]
    assert row["state"] == BA.LANDED_AWAITING_TICK, row
    assert row["landed"] == [picked]
    # An investigation row taken before the landing has not read it.
    bound.inv("lease", "present", head=_git(bound.root, "rev-parse", "HEAD~1"))
    assert bound.state("lease") == BA.LANDED_AWAITING_TICK


def test_bind_a_partial_row_taken_after_the_landing_reads_judged_partial(bound):
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    sha = _commit(tree, "b1.txt", _trailer("lease"))
    _git(bound.root, "cherry-pick", "-x", sha)
    bound.inv("lease", "partial", owed="live", note="the bench half is owed")
    row = bound.bindings()[(REL, BSIG["lease"])]
    assert row["state"] == BA.JUDGED_PARTIAL, row
    assert row["owed"] == "live"
    assert row["note"] == "the bench half is owed"


def _land_stamped(bound, sha, lease_id):
    """Land `sha` the way the lander does: `cherry-pick -x`, then its `Lease:` stamp (`land_blame.stamp_text`). Returns the landed sha."""
    _git(bound.root, "cherry-pick", "-x", sha)
    msg = _git(bound.root, "log", "-1", "--format=%B")
    _git(bound.root, "commit", "-q", "--amend", "-m", msg.rstrip("\n") + "\nLease: %s\n" % lease_id)
    return _git(bound.root, "rev-parse", "HEAD")


NONE_TRAILER = (
    "feat: the rest of the track\n\nPlan-Box: none -- partial track, baseline drain pending\n"
)


def test_bind_a_judged_partial_box_whose_lease_holds_an_unnamed_remainder_reads_in_flight(bound):
    """2026-12-08: RA13 read JUDGED-PARTIAL while lease d778be9d-987, which landed its first half, still held the rest under `Plan-Box: none -- partial track`; the refill offered it to a second writer. The box reads IN-FLIGHT in that lease, keeping its landed shas, and the judged-partial reading returns once the remainder lands."""
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    first = _commit(tree, "b1.txt", _trailer("lease"))
    picked = _land_stamped(bound, first, "agent-aaaa1111")
    bound.inv("lease", "partial", owed="code", note="the overlays are owed")
    assert bound.state("lease") == BA.JUDGED_PARTIAL
    rest = _commit(tree, "b1-rest.txt", NONE_TRAILER)
    row = bound.bindings()[(REL, BSIG["lease"])]
    assert (row["state"], row["lease"]) == (BA.IN_FLIGHT, "agent-aaaa1111"), row
    assert row["landed"] == [picked], row
    assert row["owed"] == "code", row
    _land_stamped(bound, rest, "agent-aaaa1111")
    row = bound.bindings()[(REL, BSIG["lease"])]
    assert (row["state"], row["lease"]) == (BA.JUDGED_PARTIAL, ""), row


def test_bind_a_judged_partial_box_with_an_unlanded_commit_naming_it_reads_in_flight(bound):
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    first = _commit(tree, "b1.txt", _trailer("lease"))
    picked = _land_stamped(bound, first, "agent-aaaa1111")
    bound.inv("lease", "partial", owed="code", note="the overlays are owed")
    other = bound.lease("agent-cccc3333", agent="cccc3333")
    _commit(other, "b1-more.txt", _trailer("lease"))
    row = bound.bindings()[(REL, BSIG["lease"])]
    assert (row["state"], row["lease"]) == (BA.IN_FLIGHT, "agent-cccc3333"), row
    assert row["landed"] == [picked], row


def test_bind_control_a_judged_partial_box_with_no_lease_commit_stays_judged_partial(bound):
    """CONTROL: the landing lease holds nothing more, a commit-free lease from elsewhere holds nothing either; the box stays JUDGED-PARTIAL."""
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    first = _commit(tree, "b1.txt", _trailer("lease"))
    _land_stamped(bound, first, "agent-aaaa1111")
    bound.lease("agent-cccc3333", agent="cccc3333")
    bound.inv("lease", "partial", owed="code", note="the overlays are owed")
    assert bound.state("lease") == BA.JUDGED_PARTIAL


def test_bind_control_an_unnamed_commit_in_an_unrelated_lease_binds_nothing(bound):
    """CONTROL: a `Plan-Box: none` commit binds only in the lease the box's landed half came from."""
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    first = _commit(tree, "b1.txt", _trailer("lease"))
    _land_stamped(bound, first, "agent-aaaa1111")
    bound.inv("lease", "partial", owed="code", note="the overlays are owed")
    other = bound.lease("agent-cccc3333", agent="cccc3333")
    _commit(other, "unrelated.txt", NONE_TRAILER)
    assert bound.state("lease") == BA.JUDGED_PARTIAL


def test_bind_control_a_landing_lease_whose_rest_names_another_box_stays_judged_partial(bound):
    """CONTROL: the landing lease's remaining commit names a different box, so the remainder of this one is not waiting there."""
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    first = _commit(tree, "b1.txt", _trailer("lease"))
    _land_stamped(bound, first, "agent-aaaa1111")
    bound.inv("lease", "partial", owed="code", note="the overlays are owed")
    _commit(tree, "b4.txt", _trailer("free"))
    assert bound.state("lease") == BA.JUDGED_PARTIAL
    assert bound.state("free") == BA.IN_FLIGHT


def test_bind_an_unread_landing_row_taken_after_the_landing_reads_landed_awaiting_tick(bound):
    """A `partial` row the land step wrote ("recorded by land at <sha>, not read", operator ruling ASKED:2026-12-04T17:57Z) read no box text: it is no judgment, so the box stays LANDED-AWAITING-TICK, the set `--box-judge --landed` judges and the survey classes LANDED-UNTICKED. Six writers were sent to finished boxes on 2026-12-07 while it read as JUDGED-PARTIAL."""
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    sha = _commit(tree, "b1.txt", _trailer("lease"))
    _git(bound.root, "cherry-pick", "-x", sha)
    at = _git(bound.root, "rev-parse", "HEAD")[:12]
    bound.inv(
        "lease",
        "partial",
        owed="code",
        note="post-landing: box %s has landed work in %s and no investigation row; "
        "recorded by land at %s, not read" % (BSIG["lease"], at, at),
    )
    row = bound.bindings()[(REL, BSIG["lease"])]
    assert row["state"] == BA.LANDED_AWAITING_TICK, row
    assert BA.unread_investigation(
        {"verdict": "partial", "note": "recorded by land at abc, not read"}
    )
    assert not BA.unread_investigation({"verdict": "partial", "note": "the bench half is owed"})


def test_bind_control_a_read_row_after_an_unread_landing_row_still_decides(bound):
    """CONTROL: an unread landing row is skipped, not a reset: a judged partial written after it keeps its JUDGED-PARTIAL reading."""
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    sha = _commit(tree, "b1.txt", _trailer("lease"))
    _git(bound.root, "cherry-pick", "-x", sha)
    bound.inv("lease", "partial", owed="code", note="recorded by land at abc, not read")
    bound.inv("lease", "partial", owed="live", note="the bench half is owed")
    bound.inv("lease", "partial", owed="code", note="recorded by land at def, not read")
    row = bound.bindings()[(REL, BSIG["lease"])]
    assert row["state"] == BA.JUDGED_PARTIAL, row
    assert row["owed"] == "live"


def test_bind_a_present_row_taken_after_the_landing_binds_nothing(bound):
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    sha = _commit(tree, "b1.txt", _trailer("lease"))
    _git(bound.root, "cherry-pick", "-x", sha)
    bound.inv("lease", "present")
    assert bound.state("lease") is None


def test_bind_a_declared_box_on_a_dead_clean_commit_free_lease_reads_none(bound):
    bound.lease("agent-bbbb2222", agent="bbbb2222", declared=("declared",))
    assert bound.state("declared") == BA.IN_FLIGHT, "a live writer holds its declared box"
    bound.finish("agent-bbbb2222")
    assert bound.state("declared") is None


def test_bind_a_declared_box_on_a_dead_dirty_lease_reads_stranded(bound):
    tree = bound.lease("agent-bbbb2222", agent="bbbb2222", declared=("declared",))
    (tree / "half-done.txt").write_text("edit\n", encoding="utf-8")
    bound.finish("agent-bbbb2222")
    row = bound.bindings()[(REL, BSIG["declared"])]
    assert (row["state"], row["status"], row["agent"]) == (BA.IN_FLIGHT, "stranded", "bbbb2222")


def test_bind_a_declared_box_on_a_held_lease_reads_in_flight_with_the_hold(bound):
    bound.lease("agent-bbbb2222", agent="bbbb2222", declared=("declared",))
    bound.finish("agent-bbbb2222")
    hold = {"item": "c0ffee01", "reason": "waits for the vm:check run", "session": ME}
    (bound.common / "rediacc-worktrees" / "agent-bbbb2222.hold").write_text(
        json.dumps(hold), encoding="utf-8"
    )
    items = [{"id": "c0ffee01", "state": " ", "owner": ME, "text": "(deadbeef) the hold's item"}]
    row = bound.bindings(items=items)[(REL, BSIG["declared"])]
    assert (row["state"], row["status"]) == (BA.IN_FLIGHT, "held"), row
    assert row["hold"] == {"item": "c0ffee01", "reason": "waits for the vm:check run"}
    closed = [dict(items[0], state="x")]
    assert bound.state("declared", items=closed) is None, "a hold ends with its item"


def test_bind_a_roster_reading_decides_liveness_when_given(bound):
    bound.lease("agent-bbbb2222", agent="bbbb2222", declared=("declared",))
    seen = {"ids": {"bbbb2222"}, "trees": set(), "cwd": "", "prompts": []}
    nobody = {"ids": set(), "trees": set(), "cwd": "", "prompts": []}
    assert bound.state("declared", live=seen) == BA.IN_FLIGHT
    assert bound.state("declared", live=nobody) is None


def test_bind_a_superseded_commit_binds_nothing(bound):
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    sha = _commit(tree, "b1.txt", _trailer("lease"))
    bound.finish("agent-aaaa1111")
    assert bound.state("lease") == BA.IN_FLIGHT
    tip = _git(bound.root, "rev-parse", "HEAD")
    ledger = bound.common / "rediacc-worktrees" / "superseded.jsonl"
    ledger.write_text(json.dumps({"sha": sha, "landed": tip}) + "\n", encoding="utf-8")
    assert bound.state("lease") is None


def test_bind_a_box_landed_before_the_merge_base_reads_landed_awaiting_tick(bound):
    """Context 9: the trailer commit sits below the merge base, outside `trailer_links`' range."""
    base = BA.merge_base(bound.root)
    assert (PLAN, BSIG["past"]) not in BA.trailer_links(bound.root, base)
    row = bound.bindings()[(REL, BSIG["past"])]
    assert row["state"] == BA.LANDED_AWAITING_TICK, row
    assert row["landed"] == [_git(bound.root, "rev-parse", "main")]


def test_bind_the_cache_answers_again_and_misses_on_a_new_row(bound):
    first = bound.bindings()
    assert first == bound.bindings()
    bound.inv("past", "present")
    assert bound.state("past") is None


def test_bind_an_unstaged_edit_in_a_finished_declared_lease_moves_the_cache(bound):
    """Review 83807110.3: the clean finished lease read unbound, the edit that followed moved no signature, and the cached answer kept saying unbound."""
    tree = bound.lease("agent-bbbb2222", agent="bbbb2222", declared=("declared",))
    bound.finish("agent-bbbb2222")
    assert bound.state("declared") is None
    (tree / "half-done.txt").write_text("edit\n", encoding="utf-8")
    row = bound.bindings()[(REL, BSIG["declared"])]
    assert (row["state"], row["status"]) == (BA.IN_FLIGHT, "stranded"), row


def test_bind_the_key_rests_on_the_pending_leases_as_the_lease_figures_do(bound, monkeypatch):
    """Review 83807110.4: the key signed each lease without the pending set the per-lease figures rest on."""
    bound.lease("agent-bbbb2222", agent="bbbb2222", declared=("declared",))
    head = BA.head_of(bound.root)
    plain = BA._bindings_key(bound.root, head, W.read_world(bound.root), None, ())
    monkeypatch.setattr(W, "pending_alive", lambda *_a, **_k: {"agent-bbbb2222"})
    # The pending set is read once per world (`wl_worktrees.pending_of`), so the second key reads a fresh one.
    assert BA._bindings_key(bound.root, head, W.read_world(bound.root), None, ()) != plain


def test_bind_an_unreadable_history_below_the_merge_base_raises_not_unbinds(bound, monkeypatch):
    """Review 83807110.2: a failed `git log` made the landed commit below the merge base vanish, reading the box unbound."""
    real = BA._git

    def failing(root, *args):
        if args and args[0] == "log" and "--grep=Plan-Box:" in args:
            return 1, ""
        return real(root, *args)

    monkeypatch.setattr(BA, "_git", failing)
    with pytest.raises(BA.BindingsUnreadableError):
        bound.bindings(use_cache=False)


def test_bind_control_a_readable_history_below_the_merge_base_still_binds(bound):
    assert bound.state("past", use_cache=False) == BA.LANDED_AWAITING_TICK


def test_bind_a_lease_git_could_not_read_binds_its_declared_box_as_doubt(bound, monkeypatch):
    """Review 83807110.1: a doubted lease was dropped, so its declared box read unbound with no sign of the failure."""
    bound.lease("agent-bbbb2222", agent="bbbb2222", declared=("declared",))
    real = W.lease_commits

    def doubting(root, world=None, cache=None):
        got = real(root, world, cache)
        return {
            k: {"record": v["record"], "doubt": "git status failed in ."} for k, v in got.items()
        }

    monkeypatch.setattr(W, "lease_commits", doubting)
    row = bound.bindings(use_cache=False)[(REL, BSIG["declared"])]
    assert (row["state"], row["status"]) == (BA.IN_FLIGHT, "doubt"), row
    assert "git status failed" in row["note"]


def test_bind_control_a_lease_git_can_read_keeps_its_status(bound):
    bound.lease("agent-bbbb2222", agent="bbbb2222", declared=("declared",))
    row = bound.bindings(use_cache=False)[(REL, BSIG["declared"])]
    assert row["status"] == "live"
    assert row["note"] == ""


def test_bind_a_cache_hit_is_answered_from_the_file_without_recomputing(bound, monkeypatch):
    """Review 83807110.6: equal answers prove nothing when a cache that never answers still passes, so the second read runs with the compute path made to raise."""
    first = bound.bindings()

    def boom(*_a, **_k):
        raise AssertionError("a cache hit must not recompute")

    monkeypatch.setattr(BA, "_compute_bindings", boom)
    assert bound.bindings() == first
    bound.inv("past", "present")
    with pytest.raises(AssertionError):
        bound.bindings()


def test_bind_the_lister_reuses_a_lease_whose_signature_has_not_moved(bound):
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    sha = _commit(tree, "b1.txt", _trailer("lease"))
    cache: dict = {}
    got = W.lease_commits(bound.root, cache=cache)
    assert got["agent-aaaa1111"]["commits"] == {".": [sha]}
    cache["agent-aaaa1111"]["commits"] = {".": ["f" * 40]}
    assert W.lease_commits(bound.root, cache=cache)["agent-aaaa1111"]["commits"] == {
        ".": ["f" * 40]
    }, "an unmoved signature is answered from the cache"
    _commit(tree, "b1b.txt", "chore: the lease moves")
    moved = W.lease_commits(bound.root, cache=cache)["agent-aaaa1111"]["commits"]["."]
    assert sha in moved, "a moved lease HEAD is read again"
    assert len(moved) == 2, moved


# ---- a live tip that only moved forward (worklist #eac658ed) ---------------------------------
#
# A commit on the live branch moves every lease's tip and so every lease signature; reading 109 leases again cost 26 s a call on 2026-12-05. `lease_commits` carries each repo's reading across a forward-only move that cannot land what it read as unlanded, and reads again otherwise. Every test compares the carried answer with a fresh reading (`cache=None`).


def _counted(monkeypatch):
    """A list that grows by one per git call `wl_worktrees` makes."""
    calls: list = []
    real = W._git

    def counting(cwd, *args):
        calls.append(args[:1])
        return real(cwd, *args)

    monkeypatch.setattr(W, "_git", counting)
    return calls


def _three_leases(bound):
    """An unlanded lease, a lease landed with `cherry-pick -x`, and a lease with no commit."""
    open_tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    unlanded = _commit(open_tree, "a1.txt", _trailer("lease"))
    picked_tree = bound.lease("agent-cccc3333", agent="cccc3333")
    landed = _commit(picked_tree, "c1.txt", "feat: landed work\n")
    _git(bound.root, "cherry-pick", "-x", landed)
    bound.lease("agent-dddd4444", agent="dddd4444")
    return open_tree, unlanded


def _fresh(bound):
    return {k: v["commits"] for k, v in W.lease_commits(bound.root).items()}


def _carried(bound, cache):
    return {k: v["commits"] for k, v in W.lease_commits(bound.root, cache=cache).items()}


def test_bind_a_tip_moved_forward_by_unrelated_work_reads_no_lease_again(bound, monkeypatch):
    """The second call after an unrelated commit on the live branch spends git only on the move itself (two `rev-list` and one `log` for the one store), never per lease; the old reader ran `status` and `cherry` in every lease."""
    _three_leases(bound)
    cache: dict = {}
    first = _carried(bound, cache)
    _commit(bound.root, "unrelated.txt", "chore: the live branch moves on")
    world = W.read_world(bound.root)
    calls = _counted(monkeypatch)
    got = {k: v["commits"] for k, v in W.lease_commits(bound.root, world, cache).items()}
    # The ledger lookup (`rev-parse`) and the move (`rev-list` twice, `log` once) are per call, not per lease.
    assert len(calls) <= 5, calls
    assert ("status",) not in calls, calls
    assert ("cherry",) not in calls, calls
    monkeypatch.undo()
    assert got == first == _fresh(bound)


def test_bind_control_a_tip_that_did_not_move_spends_no_git_call(bound, monkeypatch):
    _three_leases(bound)
    cache: dict = {}
    _carried(bound, cache)
    world = W.read_world(bound.root)
    calls = _counted(monkeypatch)
    W.lease_commits(bound.root, world, cache)
    assert set(calls) <= {("rev-parse",)}, "only the ledger lookup: %s" % calls


def test_bind_a_lease_whose_head_moves_is_read_again_across_a_tip_move(bound):
    open_tree, unlanded = _three_leases(bound)
    cache: dict = {}
    _carried(bound, cache)
    _commit(bound.root, "unrelated.txt", "chore: the live branch moves on")
    # `commit-tree` and `update-ref` move the lease HEAD without touching its index, so the HEAD in the key is what notices.
    tree_id = _git(open_tree, "rev-parse", "HEAD^{tree}")
    more = _git(
        open_tree, "commit-tree", "-p", "HEAD", "-m", "feat: the writer adds a commit", tree_id
    )
    _git(open_tree, "update-ref", "HEAD", more)
    got = _carried(bound, cache)
    assert got["agent-aaaa1111"] == {".": [unlanded, more]}, got
    assert got == _fresh(bound)


def test_bind_a_tip_move_that_picks_an_unlanded_commit_reads_it_landed(bound):
    _open_tree, unlanded = _three_leases(bound)
    cache: dict = {}
    assert _carried(bound, cache)["agent-aaaa1111"] == {".": [unlanded]}
    _git(bound.root, "cherry-pick", "-x", unlanded)
    got = _carried(bound, cache)
    assert got["agent-aaaa1111"] == {}, got
    assert got == _fresh(bound)


def test_bind_a_tip_move_that_lands_an_equal_patch_without_a_pick_line_reads_it_landed(bound):
    """No `-x` line names the commit: only the path set it shares with the new commit (`git cherry`'s patch-id) says it may have landed."""
    _open_tree, unlanded = _three_leases(bound)
    cache: dict = {}
    _carried(bound, cache)
    _git(bound.root, "cherry-pick", unlanded)
    assert unlanded not in _git(bound.root, "show", "-s", "--format=%B", "HEAD")
    got = _carried(bound, cache)
    assert got["agent-aaaa1111"] == {}, got
    assert got == _fresh(bound)


def test_bind_a_tip_moved_backwards_reads_a_landed_lease_unlanded_again(bound):
    """A rewound live branch drops the pick that landed the lease commit; no carried reading survives a move that is not forward only."""
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    before = _git(bound.root, "rev-parse", "HEAD")
    sha = _commit(tree, "a1.txt", _trailer("lease"))
    _git(bound.root, "cherry-pick", "-x", sha)
    cache: dict = {}
    assert _carried(bound, cache)["agent-aaaa1111"] == {}
    _git(bound.root, "reset", "-q", "--hard", before)
    got = _carried(bound, cache)
    assert got["agent-aaaa1111"] == {".": [sha]}, got
    assert got == _fresh(bound)


def test_bind_a_branch_that_lost_its_pick_reads_the_lease_commit_unlanded_again(bound):
    """A `-x` line is searched over every branch, so a deleted branch that held the only pick unlands the commit while the live tip never moved."""
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    sha = _commit(tree, "a1.txt", _trailer("lease"))
    _git(bound.root, "switch", "-q", "-c", "keeper")
    _git(bound.root, "cherry-pick", "-x", sha)
    _git(bound.root, "switch", "-q", "0101-1")
    cache: dict = {}
    assert _carried(bound, cache)["agent-aaaa1111"] == {}
    _git(bound.root, "branch", "-q", "-D", "keeper")
    _commit(bound.root, "unrelated.txt", "chore: the live branch moves on")
    got = _carried(bound, cache)
    assert got["agent-aaaa1111"] == {".": [sha]}, got
    assert got == _fresh(bound)


def test_bind_tip_moved_keeps_reads_again_on_each_named_reason():
    """Each guard of `_tip_moved_keeps` on its own, against one carried reading it would keep."""
    was = {"pre": ["a" * 40], "files": {"a" * 40: ["x.txt"]}, "sensitive": False}
    quiet = {
        "shas": {"b" * 40},
        "bodies": "chore: other",
        "sets": {frozenset({"y.txt"})},
        "merge": False,
    }
    assert W._tip_moved_keeps(was, quiet) is True
    assert W._tip_moved_keeps(was, None) is False
    assert W._tip_moved_keeps(dict(was, pre=[]), None) is False
    assert W._tip_moved_keeps(dict(was, pre=[]), dict(quiet, merge=True)) is True
    assert W._tip_moved_keeps(dict(was, sensitive=True), quiet) is False
    assert W._tip_moved_keeps(was, dict(quiet, merge=True)) is False
    assert W._tip_moved_keeps(was, dict(quiet, shas={"a" * 40})) is False
    assert (
        W._tip_moved_keeps(was, dict(quiet, bodies="(cherry picked from commit %s)" % ("a" * 40)))
        is False
    )
    assert W._tip_moved_keeps(was, dict(quiet, sets={frozenset({"x.txt"})})) is False
    assert W._tip_moved_keeps(dict(was, files={}), quiet) is False


def test_bind_a_landed_as_row_makes_a_reading_sensitive(bound):
    """A `Lease-Landed-As:` row whose landed sha the tip does not hold yet keeps the commit unlanded, and only a fresh reading sees that sha arrive."""
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    sha = _commit(tree, "a1.txt", _trailer("lease"))
    _git(bound.root, "switch", "-q", "-c", "side")
    other = _commit(bound.root, "other.txt", "fix: the same change by another hand")
    _git(bound.root, "switch", "-q", "0101-1")
    _commit(bound.root, "rec.txt", "chore: record\n\nLease-Landed-As: %s %s\n" % (sha, other))
    tip = _git(bound.root, "rev-parse", "HEAD")
    got = W._unlanded_detail(tree, sha, "", tip, "")
    assert got["pre"] == [sha], got
    assert got["sensitive"] is True, got
    plain = bound.lease("agent-eeee5555", agent="eeee5555")
    lone = _commit(plain, "e1.txt", "feat: no record names it")
    assert W._unlanded_detail(plain, lone, "", tip, "")["sensitive"] is False


def test_bind_an_unreadable_facts_cache_is_said_and_the_answer_is_computed(bound, capsys):
    first = bound.bindings(use_cache=False)
    facts = BA.cache_path(bound.root, "bind-facts")
    facts.write_text("{not json", encoding="utf-8")
    assert bound.bindings() == first
    assert "bind-facts cache" in capsys.readouterr().err


@pytest.mark.parametrize(
    "doc",
    [{"trailers": ["a"]}, {"descends": 7}, {"descends": {"a": 1}, "trailers": {}}],
    ids=["trailers-list", "descends-int", "descends-object"],
)
def test_bind_a_facts_cache_of_the_wrong_shape_is_said_and_the_answer_is_computed(
    bound, capsys, doc
):
    """Review 38022714.2: valid JSON of the wrong shape is said on stderr, never an AttributeError or TypeError."""
    first = bound.bindings(use_cache=False)
    BA.cache_path(bound.root, "bind-facts").write_text(json.dumps(doc), encoding="utf-8")
    assert bound.bindings() == first
    assert "bind-facts cache" in capsys.readouterr().err


def test_bind_control_a_facts_cache_of_the_right_shape_is_silent(bound, capsys):
    BA.cache_path(bound.root, "bind-facts").write_text(
        json.dumps({"descends": [], "trailers": {}}), encoding="utf-8"
    )
    bound.bindings()
    assert capsys.readouterr().err == ""


def test_bind_control_a_missing_facts_cache_is_silent(bound, capsys):
    bound.bindings()
    assert capsys.readouterr().err == ""


def test_bind_an_unreadable_lease_figures_cache_is_said(bound, capsys):
    bound.lease("agent-aaaa1111", agent="aaaa1111")
    first = bound.bindings(use_cache=False)
    BA.cache_path(bound.root, "bind-leases").write_text("[]", encoding="utf-8")
    assert bound.bindings() == first
    assert "lease figures cache" in capsys.readouterr().err


def test_bind_a_failed_ancestry_answer_is_not_kept(bound, monkeypatch):
    memo: dict = {}
    monkeypatch.setattr(BA, "_git", lambda *_a, **_k: (128, ""))
    assert BA._descends(bound.root, "a" * 40, "b" * 40, memo) is False
    assert memo == {}, "a git failure is read again, never kept as a no"
    monkeypatch.setattr(BA, "_git", lambda *_a, **_k: (1, ""))
    BA._descends(bound.root, "a" * 40, "b" * 40, memo)
    assert memo == {("a" * 40, "b" * 40): False}


def test_bind_the_trailers_of_a_lease_commit_are_read_once(bound, monkeypatch):
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    sha = _commit(tree, "a1.txt", _trailer("lease"))
    trailers: dict = {}
    first = BA.lease_links(bound.root, trailers=trailers)["agent-aaaa1111"]["boxes"]
    assert first == {(PLAN, BSIG["lease"]): [sha]}
    assert trailers == {sha: [[PLAN, BSIG["lease"]]]}

    def boom(*_a, **_k):
        raise AssertionError("a known sha is not read again")

    monkeypatch.setattr(BA, "_messages", boom)
    assert BA.lease_links(bound.root, trailers=trailers)["agent-aaaa1111"]["boxes"] == first


def test_bind_the_pending_reading_is_carried_in_the_lease_cache(bound, monkeypatch):
    """`pending_alive` with a cache keeps each pending lease's unwaived reading, so a second call spends no git on it."""
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    sha = _commit(tree, "a1.txt", "feat: waits for a second lease\n")
    ledger = bound.common / "rediacc-worktrees" / "superseded.jsonl"
    ledger.write_text(
        json.dumps({"sha": "f" * 40, "pending": "agent-aaaa1111"}) + "\n", encoding="utf-8"
    )
    cache: dict = {}
    world = W.read_world(bound.root)
    assert W.pending_alive(world, bound.root, None, [], [], cache) == {"agent-aaaa1111"}
    assert cache["agent-aaaa1111"]["unwaived"]["."]["left"] == [sha]
    again = W.read_world(bound.root)
    calls = _counted(monkeypatch)
    assert W.pending_alive(again, bound.root, None, [], [], cache) == {"agent-aaaa1111"}
    assert set(calls) <= {("rev-parse",)}, "only the ledger lookup: %s" % calls
    monkeypatch.undo()
    assert W.pending_alive(world, bound.root, None, [], []) == {"agent-aaaa1111"}


# ---- submodule Plan-Box trailers (writers-now compiler, W1) ----------------------------------------
#
# A box served only inside a submodule carries its `Plan-Box:` trailer on the submodule commit, and the console commit that lands it is a bare gitlink bump. The fixture is the `bound` world plus a nested repository at `private/sub`, registered in `.gitmodules` and committed as a gitlink.

SUB = "private/sub"


def _sub_init(bound):
    sub = bound.root / SUB
    sub.mkdir(parents=True)
    _git(sub, "init", "-q", "-b", "main")
    _commit(sub, "s0.txt", "chore: the submodule's first commit")
    (bound.root / ".gitmodules").write_text(
        '[submodule "%s"]\n\tpath = %s\n\turl = https://example.invalid/sub.git\n' % (SUB, SUB),
        encoding="utf-8",
    )
    return sub


def _bump(bound, message="chore: move the submodule pointer"):
    """Commit the submodule's checked-out HEAD as the console gitlink, with no trailer."""
    _git(bound.root, "add", "--", ".gitmodules", SUB)
    _git(bound.root, "commit", "-q", "--no-gpg-sign", "-m", message)
    return _git(bound.root, "rev-parse", "HEAD")


def test_bind_a_submodule_trailer_under_a_trailerless_gitlink_commit_reads_landed(bound):
    sub = _sub_init(bound)
    first = _bump(bound, "chore: add the submodule")
    served = _commit(sub, "s1.txt", _trailer("free"))
    assert bound.state("free") is None, "the gitlink is not committed yet"
    landing = _bump(bound)
    assert "plan-box" not in _git(bound.root, "show", "-s", "--format=%B", landing).lower()
    base = BA.merge_base(bound.root)
    assert BA.trailer_links(bound.root, base)[(PLAN, BSIG["free"])] == [(landing, "all")]
    row = bound.bindings()[(REL, BSIG["free"])]
    assert row["state"] == BA.LANDED_AWAITING_TICK, row
    assert row["landed"] == [landing], "the console commit that moved the gitlink, not %s" % served
    assert first != landing
    # A later bump does not move the landing, and a row that read it settles the box.
    _commit(sub, "s2.txt", "chore: unrelated submodule work")
    _bump(bound)
    assert bound.bindings()[(REL, BSIG["free"])]["landed"] == [landing]
    bound.inv("free", "present")
    assert bound.state("free") is None


def test_bind_control_a_submodule_commit_past_the_committed_gitlink_is_ignored(bound):
    """CONTROL: the trailer commit exists in the submodule checkout, on its HEAD and on a side branch, and the gitlink committed at the console HEAD does not reach it."""
    sub = _sub_init(bound)
    _bump(bound, "chore: add the submodule")
    _git(sub, "switch", "-q", "-c", "side")
    _commit(sub, "side.txt", _trailer("free"))
    _git(sub, "switch", "-q", "main")
    _commit(sub, "ahead.txt", _trailer("declared"))
    base = BA.merge_base(bound.root)
    assert BA.trailer_links(bound.root, base) == {}
    assert bound.state("free", use_cache=False) is None
    assert bound.state("declared", use_cache=False) is None
    # Staging the gitlink is not committing it.
    _git(bound.root, "add", "--", SUB)
    assert bound.state("declared", use_cache=False) is None


def test_bind_control_a_submodule_commit_below_the_base_gitlink_is_out_of_range(bound):
    """CONTROL: the range is the merge base's gitlink to HEAD's, as it is for the console log."""
    sub = _sub_init(bound)
    _git(bound.root, "switch", "-q", "main")
    _commit(sub, "old.txt", _trailer("free"))
    _bump(bound, "chore: add the submodule on main")
    _git(bound.root, "switch", "-q", "0101-1")
    _git(bound.root, "rebase", "-q", "main")
    _commit(sub, "new.txt", "chore: no trailer")
    _bump(bound)
    assert BA.trailer_links(bound.root, BA.merge_base(bound.root)) == {}


def test_bind_control_the_console_only_reading_is_unchanged_beside_a_submodule(bound):
    """CONTROL: a console trailer reads the same with and without a submodule, and a path with no checkout is skipped."""
    sha = _commit(bound.root, "c1.txt", _trailer("lease", "C1"))
    base = BA.merge_base(bound.root)
    before = BA.trailer_links(bound.root, base)
    assert before == {(PLAN, BSIG["lease"]): [(sha, ("C1",))]}
    sub = _sub_init(bound)
    _commit(sub, "s1.txt", _trailer("free"))
    _bump(bound)
    with_sub = BA.trailer_links(bound.root, base)
    assert with_sub != before, "the submodule trailer is read while the checkout exists"
    assert with_sub[(PLAN, BSIG["lease"])] == before[(PLAN, BSIG["lease"])], (
        "the console link is unchanged beside the submodule"
    )
    # A registered submodule that is not checked out reads as no links, not as an error.
    shutil.rmtree(sub)
    assert BA.trailer_links(bound.root, base) == before
    assert bound.bindings(use_cache=False)[(REL, BSIG["lease"])]["landed"] == [sha]


def test_bind_control_a_base_gitlink_missing_from_the_checkout_links_nothing(bound, tmp_path):
    """CONTROL (review 1f562c00.1): a shallow submodule that lacks the base gitlink cannot bound the range, so its trailer is not charged to an in-range console commit."""
    sub = _sub_init(bound)
    base = _bump(bound, "chore: add the submodule")
    _commit(sub, "s1.txt", "chore: no trailer")
    _commit(sub, "s2.txt", _trailer("free"))
    _bump(bound)
    assert BA.trailer_links(bound.root, base), "precondition: the full checkout links the trailer"
    shallow = tmp_path / "shallow"
    _git(tmp_path, "clone", "-q", "--depth", "1", "file://%s" % sub, str(shallow))
    shutil.rmtree(sub)
    shutil.move(str(shallow), str(sub))
    assert BA.trailer_links(bound.root, base) == {}


# ---- the Stop duty over the bindings (agent/plans/PLAN-box-lease-binding.md D5, BB7) --------

M_MSG = wlfix.import_wl("worklist_messages")


def _land_lease_box(bound):
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    sha = _commit(tree, "b1.txt", _trailer("lease"))
    _git(bound.root, "cherry-pick", "-x", sha)
    return _git(bound.root, "rev-parse", "HEAD")


def _old_predicate(root):
    """The predicate `plan-box-owed` used before D5: landed work and NO investigation row."""
    rows, _h, _b = BA.audit(root, ME)
    return {
        "%s#%s" % (a.plan.rsplit("/", 1)[-1], a.sig) for a in rows if a.landed and a.inv is None
    }


def test_owed_a_landed_box_with_an_old_row_and_no_tick_blocks_on_the_second_stop(bound):
    picked = _land_lease_box(bound)
    bound.inv("lease", "present", head=_git(bound.root, "rev-parse", "HEAD~1"))
    key = "%s#%s" % (PLAN, BSIG["lease"])
    memo, blocking = BA.stop_check(None, BA.uninvestigated(bound.bindings(), ME))
    assert key not in [k for k, _l, _c in blocking], "the first stop only counts"
    memo, blocking = BA.stop_check(memo, BA.uninvestigated(bound.bindings(), ME))
    rows = {k: (line, cmd) for k, line, cmd in blocking}
    assert key in rows, blocking
    line, cmd = rows[key]
    assert picked[:12] in line, line
    assert cmd == "worklist.py --box-judge %s %s %s --write" % (ME, REL, BSIG["lease"])


def test_owed_control_the_old_predicate_never_names_the_box_with_an_old_row(bound):
    """CONTROL: the pre-D5 predicate (no investigation row at all) misses the box the case above blocks on, at any stop count."""
    _land_lease_box(bound)
    bound.inv("lease", "present", head=_git(bound.root, "rev-parse", "HEAD~1"))
    assert "%s#%s" % (PLAN, BSIG["lease"]) not in _old_predicate(bound.root)


def test_owed_a_judged_box_drops_its_key(bound):
    _land_lease_box(bound)
    key = "%s#%s" % (PLAN, BSIG["lease"])
    memo, _blocking = BA.stop_check(None, BA.uninvestigated(bound.bindings(), ME))
    assert key in memo
    bound.inv("lease", "absent")
    memo, blocking = BA.stop_check(memo, BA.uninvestigated(bound.bindings(), ME))
    assert key not in memo
    assert key not in [k for k, _l, _c in blocking]


def test_owed_the_message_carries_the_judge_and_no_partial_investigate_line(bound):
    _land_lease_box(bound)
    rows = BA.uninvestigated(bound.bindings(), ME)
    text = M_MSG.V_PLAN_BOX_OWED % {
        "n": len(rows),
        "stops": BA.OWED_STOPS,
        "rows": "\n".join("  %s\n    %s" % (line, cmd) for _k, line, cmd in rows),
        "me": ME,
    }
    assert "--plan-investigate" not in text, text
    assert "--owed" not in text, text
    assert "worklist.py --box-judge %s --landed --write" % ME in text, text
    assert "worklist.py --box-judge %s %s %s --write" % (ME, REL, BSIG["lease"]) in text, text


def _unlanded_got(lease_id, path, dirty=0, commits=None):
    return {
        "unlanded": [
            {
                "id": lease_id,
                "path": str(path),
                "dirty": dirty,
                "commits": commits or {},
                "classes": [],
            }
        ]
    }


def test_owed_an_unlanded_row_names_the_boxes_its_lease_serves(bound):
    tree = bound.lease("agent-aaaa1111", agent="aaaa1111")
    sha = _commit(tree, "b1.txt", _trailer("lease"))
    got = W.attach_bindings(
        _unlanded_got("agent-aaaa1111", tree, commits={".": [sha]}), bound.bindings()
    )
    text = W.unlanded_lines(got, ME)
    assert "boxes: %s#%s" % (PLAN, BSIG["lease"]) in text, text
    assert "stranded" not in text, text


def test_owed_control_an_unlanded_row_with_no_bound_box_names_none(bound):
    tree = bound.lease("agent-cccc3333", agent="cccc3333")
    got = W.attach_bindings(_unlanded_got("agent-cccc3333", tree, dirty=1), bound.bindings())
    text = W.unlanded_lines(got, ME)
    assert "boxes:" not in text, text
    assert "stranded" not in text, text


def test_owed_a_stranded_lease_is_named_with_its_resume_line(bound):
    tree = bound.lease("agent-bbbb2222", agent="bbbb2222", declared=("declared",))
    (tree / "half-done.txt").write_text("edit\n", encoding="utf-8")
    bound.finish("agent-bbbb2222")
    got = W.attach_bindings(_unlanded_got("agent-bbbb2222", tree, dirty=1), bound.bindings())
    text = W.unlanded_lines(got, ME)
    assert "boxes: %s#%s" % (PLAN, BSIG["declared"]) in text, text
    assert "stranded: writer bbbb2222" in text, text
    assert "SendMessage to bbbb2222" in text, text
