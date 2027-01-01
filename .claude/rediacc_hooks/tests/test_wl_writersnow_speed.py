"""The writers-now capacity read once per run, and its verdict unchanged by the speed-up (2026-12-07).

`writers_now_note.py` measured 15.1 s cold against the hook runner's 10 s kill. Inside `wl_writersnow.capacity` the runner items were read twice with a date parse per record, the Promoted sigs three times, the queue count and the review records on every call, and the ready verdict from scratch. These cases pin each reuse with a control that still moves it, and `test_the_verdict_is_the_same_with_and_without_every_reuse` compares the whole verdict (the note text, `capacity`'s facts, the ready verdict, the queue count and signature) read with every reuse off (`WORKLIST_READ_MEMO=off`, no run memo: every read computes, the pre-change behaviour) against a cold reuse run and a warm one.
"""

from __future__ import annotations

import datetime
import importlib
import importlib.util
import json
import os
import pathlib
import subprocess
import tempfile
import types
from typing import Any

import pytest

from rediacc_hooks import plan_gate, syspath
from rediacc_hooks.tests.test_plan_gate import _plan_root

syspath.on_sys_path(plan_gate.STOP_DIR)
B = importlib.import_module("wl_boxready")
C = importlib.import_module("wl_core")
D = importlib.import_module("wl_plandeps")
W = importlib.import_module("wl_worktrees")
WN = importlib.import_module("wl_writersnow")
WR = importlib.import_module("wl_review")

SESSION = "d778be9d-0000-0000-0000-000000000000"
LIVE = "a0f1e2d3c4b5a6978"
NOTE_FILE = pathlib.Path(plan_gate.STOP_DIR).parent / "post-bash" / "writers_now_note.py"
EFFORT_ON = "```stop-hook\neffort: on\n```\n"
# The clock every fixture read sees (`wl_core.utcnow` is patched to it), so a verdict compared across runs cannot differ by a minute boundary the runs straddle.
NOW = datetime.datetime(2026, 12, 7, 10, 0, tzinfo=datetime.UTC)


def load_note():
    """The post-bash note module, loaded by path as the hook runner does."""
    spec = importlib.util.spec_from_file_location("writers_now_note_under_test", NOTE_FILE)
    if spec is None or spec.loader is None:
        raise ImportError("no loadable %s" % NOTE_FILE)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _git(cwd, *argv):
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(
        GIT_AUTHOR_NAME="f",
        GIT_AUTHOR_EMAIL="f@example.invalid",
        GIT_COMMITTER_NAME="f",
        GIT_COMMITTER_EMAIL="f@example.invalid",
    )
    done = subprocess.run(
        ["git", *argv], cwd=str(cwd), env=env, capture_output=True, text=True, check=True
    )
    return done.stdout.strip()


def _plan(boxes, owns="docs/{name}/**", depends="no-dep -- stands alone in this fixture"):
    return (
        "# PLAN\nStatus: approved\nOwner: d778be9d\nDepends-On: %s\nPriority: P2 -- seed\n"
        "Concurrency: parallel\nOwns: %s\n\n## Boxes\n%s" % (depends, owns, boxes)
    )


TICKED = "    (ticked) 2026-12-07T08:00:00Z by d778be9d: commit:abc1234567 the evidence line\n"
PLANS = {
    "code": _plan(
        "- [x] C0 [writer] landed\n"
        + TICKED
        + "- [ ] C1 [writer] the parser\n  Owns: docs/code/parser.py\n"
        "- [ ] C2 [writer] the client\n  Owns: docs/code/client.py\n"
        "- [ ] C3 [writer] the tracked one\n  Owns: docs/code/tracked.py\n"
        "- [ ] LP-bench [live] bench proof\n"
    ),
    "fleet": _plan(
        "- [ ] F1 [writer] the renet side\n  Owns: private/renet/x.go\n    Needs: verified-vmcheck\n"
        "- [ ] F2 [writer] the plan-wide side\n    Needs: verified-vmcheck\n"
        "- [ ] F3 [writer] the tip check\n    Needs: pushed-head\n"
        "- [ ] LP-vm [live] fleet proof\n"
    ),
    "later": _plan("- [ ] L1 [writer] after the fleet\n", depends="PLAN-fleet.md"),
}


def sig(name, box_id):
    """The sig of the box `box_id` names: its parsed id, or its first word for an `LP-<target>` box, which carries none."""
    return next(
        b.sig
        for b in D.plan_boxes(PLANS[name])
        if b.id == box_id or b.body.split(" ", 1)[0] == box_id
    )


class FakeProof:
    """The proof modules `vmcheck_admits` imports: Owns naming `renet` charge the renet side; `admit` counts its calls and admits."""

    def __init__(self):
        self.admits = []

    def owns_sides(self, owns):
        return frozenset({"renet"}) if any("renet" in g for g in owns) else frozenset()

    def inputs(self, _where, _tree):
        return "digest"

    def inputs_by(self, _where, _tree):
        return {"renet": "digest"}

    def receipt_dir(self, where):
        return pathlib.Path(where) / ".ci" / "cache" / "vm-check"

    def chain_for(self, _where, _head):
        return None

    def admit(self, _where, _tree, _digest, sides, _chain, **_kw):
        self.admits.append(tuple(sorted(sides)))
        return types.SimpleNamespace(ok=True)


def build_world(tmp_path, monkeypatch):
    """A committed checkout with three Promoted plans at effort on, one vm:check receipt, a review directory for the branch, a round of the test session older than the window and its survey, private TMPDIR and stamp directories, and fake proof modules. Returns (root, items, proof)."""
    tmpdir = tmp_path / "tmpdir"
    tmpdir.mkdir()
    monkeypatch.setenv("TMPDIR", str(tmpdir))
    monkeypatch.setattr(tempfile, "tempdir", None)
    monkeypatch.delenv("WORKLIST_READ_MEMO", raising=False)
    monkeypatch.setattr(C, "utcnow", lambda: NOW)
    root = pathlib.Path(_plan_root(tmp_path / "w", PLANS, list(PLANS), settings=EFFORT_ON))
    # The note resolves its root from CLAUDE_PROJECT_DIR first (`wl_core.project_start`), then from its own file's checkout, which for a lease is the main checkout: pinned here, or the note reads the real tree.
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(root))
    receipts = root / ".ci" / "cache" / "vm-check"
    receipts.mkdir(parents=True)
    (receipts / "receipt.json").write_text("{}", encoding="utf-8")
    _git(root, "init", "-q", "-b", "main")
    _git(root, "add", "agent")
    _git(root, "commit", "-q", "-m", "plans")
    reviews = WR.branch_dir(root, "main")
    reviews.mkdir(parents=True)
    survey = root / "survey.md"
    survey.write_text(
        "# survey\n\n## 1. Plan tables\n\n### PLAN-code.md\n\n"
        "| sig8 | box | group | needs | evidence |\n|---|---|---|---|---|\n"
        "| %s | C1 | CODE | none | x |\n| %s | C2 | CODE | none | x |\n"
        "| %s | LP-bench | LIVE-BENCH (bench) | none | x |\n| %s | LP-vm | LIVE-VM (vm) | none | x |\n\n"
        "## 4. CODE boxes clustered by shared files\n\n### Startable now\n\n"
        "- **CL-A (sonnet)**: PLAN-code C1 %s. Files: docs/code/parser.py.\n\n"
        "### Blocked behind other boxes\n\n- **CL-H (sonnet)**: PLAN-later L1 %s BLOCKED: BOX:PLAN-fleet.md#%s. Files: l.py.\n"
        % (
            sig("code", "C1"),
            sig("code", "C2"),
            sig("code", "LP-bench"),
            sig("fleet", "LP-vm"),
            sig("code", "C1"),
            sig("later", "L1"),
            sig("fleet", "F1"),
        ),
        encoding="utf-8",
    )
    at = (NOW - datetime.timedelta(minutes=WN.WINDOW_MIN + 5)).strftime("%Y-%m-%dT%H:%M:%SZ")
    ledger = WN.ledger_path(root)
    ledger.parent.mkdir(parents=True, exist_ok=True)
    ledger.write_text(
        json.dumps({"round": "feedf00d", "session": SESSION, "at": at, "survey": str(survey)})
        + "\n",
        encoding="utf-8",
    )
    stamp = (NOW - datetime.timedelta(minutes=3)).strftime("%Y-%m-%dT%H:%M:%SZ")
    items = [
        {
            "id": "t1",
            "state": ">",
            "owner": SESSION,
            "worker": LIVE,
            "text": "PLAN-code C3 %s" % sig("code", "C3"),
            "upd": stamp,
        },
        {
            "id": "r1",
            "state": " ",
            "owner": SESSION,
            "text": "runner:bench staffing it",
            "upd": stamp,
        },
        {
            "id": "h1",
            "state": "?",
            "owner": SESSION,
            "text": "runner-hold:vm -- the fleet is down for a rebuild",
            "first": stamp,
            "upd": stamp,
        },
        {
            "id": "x1",
            "state": "x",
            "owner": SESSION,
            "text": "runner:hostinger long done",
            "upd": stamp,
        },
    ]
    items += [
        {
            "id": "n%d" % n,
            "state": "x",
            "owner": SESSION,
            "text": "closed note %d" % n,
            "upd": stamp,
        }
        for n in range(40)
    ]
    proof = FakeProof()
    monkeypatch.setattr(B, "proof_modules", lambda: (proof, proof))
    return root, items, proof


def note_run(note, root, items, monkeypatch):
    """One cold note: the throttle stamps cleared, the store and roster read as `items` and one live agent."""
    for quiet in (False, True):
        note._stamp_path(SESSION[:8], quiet=quiet).unlink(missing_ok=True)
    monkeypatch.setattr(note, "_items", lambda _doc: list(items))
    monkeypatch.setattr(note, "_live_rows", lambda _doc, _s: [{"id": LIVE, "writer": True}])
    monkeypatch.setattr(WN, "live_agent_ids", lambda _r, _s, ids: set(ids))
    monkeypatch.setattr(B, "live_agent_ids", lambda _r, _s, ids: set(ids))
    # The note's own capacity read would run the real pipeline verdict (host disk and load); pinned like `verdict()` above.
    monkeypatch.setattr(WN, "pipeline_verdict", lambda _root: {"verdict": "build"})
    return note.note_for({"session_id": SESSION, "cwd": str(root)})


def verdict(root, items):
    """Everything the note decides on, as plain data: the ready verdict, `capacity`'s facts (its clock-read `age` dropped), the open count, the queue signature and the vm:check answers."""
    now = NOW
    rows = WN.read_rounds(root)
    ready, skipped = WN.promoted_ready(root, items, SESSION, (LIVE,))
    cap = WN.capacity(
        rows,
        SESSION,
        root,
        items,
        1,
        lambda: WN.promoted_done_sigs(root),
        now=now,
        live_ids=(LIVE,),
        open_sigs=lambda: WN.promoted_open_sigs(root),
        vm_verified=lambda: B.vmcheck_admits(root),
        mem_gb=lambda: 64.0,
        # Pinned like the memory: the live load average differs between two reads.
        load=lambda: {"load1": 1.0, "cpus": 8, "mem_free": 0.5},
        verdict=lambda: {"verdict": "build"},
    )
    cap.pop("age", None)
    return json.loads(
        json.dumps(
            {
                "ready": [repr(b) for b in ready],
                "skipped": [repr(k) for k in skipped],
                "cap": cap,
                "open": WN.promoted_open(root),
                "sig": WN.current_queue_sig(root),
                "vm": [B.vmcheck_admits(root), B.vmcheck_admits(root, ("private/renet/x.go",))],
            },
            sort_keys=True,
            default=repr,
        )
    )


def test_the_verdict_is_the_same_with_and_without_every_reuse(tmp_path, monkeypatch):
    root, items, _proof = build_world(tmp_path, monkeypatch)
    note = load_note()
    monkeypatch.setattr(WN, "live_agent_ids", lambda _r, _s, ids: set(ids))
    monkeypatch.setattr(B, "live_agent_ids", lambda _r, _s, ids: set(ids))
    judged = tmp_path / "tmpdir" / "claude-worklist" / ".judge"
    monkeypatch.setenv("WORKLIST_READ_MEMO", "off")
    plain = verdict(root, items)
    plain_note = note_run(note, root, items, monkeypatch)
    assert not list(judged.glob("ready-verdict-*"))
    monkeypatch.delenv("WORKLIST_READ_MEMO")
    with W.run_memo():
        cold = verdict(root, items)
    cold_note = note_run(note, root, items, monkeypatch)
    with W.run_memo():
        warm = verdict(root, items)
    warm_note = note_run(note, root, items, monkeypatch)
    # NOT BLIND: the fixture reaches every half of the verdict, so equal answers are not two empty ones.
    assert plain["cap"]["read"] is True
    assert plain["ready"]
    assert plain["skipped"]
    assert plain["open"] > 0
    assert plain["sig"]
    assert {t["target"]: t["state"] for t in plain["cap"]["targets"]}["vm"] == "held"
    assert plain_note.startswith("WRITERS-NOW ")
    assert "round feedf00d" in plain_note, "the note read the fixture, not the real tree"
    assert cold == plain
    assert warm == plain
    assert cold_note == plain_note
    assert warm_note == plain_note
    assert list(judged.glob("ready-verdict-*")), "control: the reuse run kept its verdict"


# ---- the runner items ---------------------------------------------------------------------


def test_every_runner_state_is_a_hold_state():
    """`runner_status` skips a record outside HOLD_STATES before it looks for a runner token, which is sound only while every runner state is also a hold state."""
    assert set(WN.RUNNER_STATES) <= set(WN.HOLD_STATES)


def test_a_record_naming_no_runner_costs_no_date_parse(monkeypatch):
    now = datetime.datetime(2026, 12, 7, 10, 0, tzinfo=datetime.UTC)
    stamp = "2026-12-07T09:58:00Z"
    parsed: list[Any] = []
    real = WN._upd_min
    monkeypatch.setattr(
        WN, "_upd_min", lambda rec, at: (parsed.__iadd__([rec["id"]]), real(rec, at))[1]
    )
    items = [
        {"id": "c%d" % n, "state": "x", "owner": SESSION, "text": "runner:bench done", "upd": stamp}
        for n in range(5)
    ] + [
        {"id": "o%d" % n, "state": " ", "owner": SESSION, "text": "an open note", "upd": stamp}
        for n in range(5)
    ]
    items.append(
        {"id": "r1", "state": " ", "owner": SESSION, "text": "runner:bench now", "upd": stamp}
    )
    got = WN.runner_status(items, SESSION, now)
    assert got == {"bench": ("staffed", "#r1")}
    assert parsed == ["r1"], "control: only the record naming a runner is aged"


def test_capacity_reads_the_runner_items_once(tmp_path, monkeypatch):
    root, items, _proof = build_world(tmp_path, monkeypatch)
    calls: list[Any] = []
    real = WN.runner_status
    monkeypatch.setattr(
        WN, "runner_status", lambda *a, **kw: (calls.__iadd__([1]), real(*a, **kw))[1]
    )
    facts = WN.capacity(
        WN.read_rounds(root),
        SESSION,
        root,
        items,
        1,
        lambda: WN.promoted_done_sigs(root),
        live_ids=(LIVE,),
        agents=lambda: {LIVE},
        mem_gb=lambda: 64.0,
        verdict=lambda: {"verdict": "build"},
    )
    assert facts["read"] is True
    assert facts["targets"]
    assert calls == [1]
    WN.live_targets("", set(), items, SESSION, C.utcnow())
    assert calls == [1, 1], "control: live_targets alone still reads them"


# ---- the Promoted sigs, the open count and the review ids -----------------------------------


def test_the_promoted_sigs_are_read_once_per_run_and_kept_until_a_plan_moves(tmp_path, monkeypatch):
    root, _items, _proof = build_world(tmp_path, monkeypatch)
    calls: list[Any] = []
    real = WN._promoted_box_sigs
    monkeypatch.setattr(WN, "_promoted_box_sigs", lambda r: (calls.__iadd__([1]), real(r))[1])
    with W.run_memo():
        done = WN.promoted_done_sigs(root)
        opened = WN.promoted_open_sigs(root)
        done.add("planted")
        assert "planted" not in WN.promoted_done_sigs(root), "each caller gets its own set"
    assert calls == [1]
    assert sig("code", "C0") in done
    assert sig("code", "C1") in opened
    assert WN.promoted_open_sigs(root) == opened
    assert calls == [1], "a later process on the same plans parses nothing"
    path = root / "agent" / "plans" / "PLAN-code.md"
    path.write_text(
        path.read_text(encoding="utf-8").replace("- [ ] C1", "- [x] C1"), encoding="utf-8"
    )
    assert sig("code", "C1") not in WN.promoted_open_sigs(root)
    assert calls == [1, 1], "control: an edited plan is parsed again"
    monkeypatch.setenv("WORKLIST_READ_MEMO", "off")
    WN.promoted_open_sigs(root)
    WN.promoted_open_sigs(root)
    assert calls == [1, 1, 1, 1], "control: with persistence off each call parses"


def test_the_open_count_is_kept_until_a_plan_moves(tmp_path, monkeypatch):
    root, _items, _proof = build_world(tmp_path, monkeypatch)
    calls: list[Any] = []
    real = WN._promoted_open
    monkeypatch.setattr(WN, "_promoted_open", lambda r: (calls.__iadd__([1]), real(r))[1])
    first = WN.promoted_open(root)
    assert WN.promoted_open(root) == first
    assert calls == [1]
    path = root / "agent" / "plans" / "PLAN-code.md"
    path.write_text(
        path.read_text(encoding="utf-8") + "- [ ] C9 [writer] one more\n", encoding="utf-8"
    )
    assert WN.promoted_open(root) == first + 1
    assert calls == [1, 1], "control: an edited plan is counted again"


def test_an_unreadable_open_count_raises_and_is_not_kept(tmp_path, monkeypatch):
    root, _items, _proof = build_world(tmp_path, monkeypatch)
    queue = root / "agent" / "plans" / "QUEUE.md"
    queue.write_text(
        queue.read_text(encoding="utf-8") + "9. agent/plans/PLAN-gone.md\n", encoding="utf-8"
    )
    with pytest.raises(ValueError, match=r"PLAN-gone\.md"):
        WN.promoted_open(root)
    with pytest.raises(ValueError, match=r"PLAN-gone\.md"):
        WN.promoted_open(root)


def test_the_review_ids_are_kept_until_the_review_folder_moves(tmp_path, monkeypatch):
    root, _items, _proof = build_world(tmp_path, monkeypatch)
    calls: list[Any] = []
    real = WR.dir_records
    monkeypatch.setattr(WR, "dir_records", lambda d: (calls.__iadd__([1]), real(d))[1])
    first = WN.current_queue_sig(root)
    assert WN.current_queue_sig(root) == first
    assert calls == [1]
    assert WN.open_review_ids(root) == WN.open_finding_ids(WN.gather_reviews(root))
    (WR.branch_dir(root, "main") / ("%s.md" % ("c" * 40))).write_text(
        "not a review\n", encoding="utf-8"
    )
    WN.current_queue_sig(root)
    assert len(calls) == 3, "control: a new review file is read again"


def test_a_records_argument_is_read_as_given(tmp_path, monkeypatch):
    root, _items, _proof = build_world(tmp_path, monkeypatch)
    finding = types.SimpleNamespace(id="abcd1234.1", resolution=WN.OPEN_FINDING)
    records = [(None, types.SimpleNamespace(findings=[finding]))]
    with_records = WN.current_queue_sig(root, records)
    assert with_records == WN.queue_sig(WN.promoted_open_sigs(root), ["abcd1234.1"])
    assert with_records != WN.current_queue_sig(root), "control: the folder holds no finding"
