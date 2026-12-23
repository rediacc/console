"""scripts/dev/drill_facts.py: the facts behind the hand-run live checks. The controls: a note the limits contradict is marked STALE, a protected repository shows in the Limits table and never in a STALE mark, a cut or failed slice says so, and a run writes nothing."""

from __future__ import annotations

import ast
import datetime
import fcntl
import importlib.util
import json
import pathlib
import re
import subprocess
import sys
import tempfile
import types
from typing import Any, cast

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[3]
SCRIPT = ROOT / "scripts" / "dev" / "drill_facts.py"
_SPEC = importlib.util.spec_from_file_location("drill_facts", SCRIPT)
assert _SPEC is not None
assert _SPEC.loader is not None
DF = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(DF)

NOW = datetime.datetime(2026, 12, 23, 12, 0, tzinfo=datetime.UTC)
FREE_MACHINE = "a runner that owns a machine"
NEEDS_MACHINE = (
    "needs a machine or repo on hostinger or the VM fleet; this bench runner may not use them"
)


def _live() -> dict[str, Any]:
    return json.loads((ROOT / ".ci" / "config" / "proof-tiers.json").read_text())["tiers"]["live"]


def _limits(live: dict[str, Any] | None = None) -> dict[str, dict[str, Any]]:
    with tempfile.TemporaryDirectory() as tmp:
        path = pathlib.Path(tmp, ".ci", "config", "proof-tiers.json")
        path.parent.mkdir(parents=True)
        path.write_text(json.dumps({"tiers": {"live": _live() if live is None else live}}))
        return DF.read_limits(pathlib.Path(tmp), NOW)


def _note(reason: str, unblocker: str = "", state: str = "blocked", hours: float = 2) -> dict:
    at = (NOW - datetime.timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")
    return {
        "kind": "note",
        "plan": "agent/plans/PLAN-a.md",
        "sig": "aaaaaaa1",
        "state": state,
        "reason": reason,
        "unblocker": unblocker,
        "at": at,
    }


def _row(sig: str = "aaaaaaa1", **kw) -> types.SimpleNamespace:
    row = {
        "plan": "agent/plans/PLAN-a.md",
        "base": "PLAN-a.md",
        "sig": sig,
        "id": "L1",
        "cls": "HAND-DRILL",
        "block": "- [ ] L1 [live] Run it.\n  Accept: `curl -fsS x`\n",
        "drill_on": "bench",
        "needs": "none",
        "needs_met": True,
        "blockers": (),
    }
    row.update(kw)
    return types.SimpleNamespace(**row)


def _slice(fn, *args, limit: float = 10) -> str:
    return DF.section("T", DF.UF.collect(DF.UF.start_slice("t", lambda s: fn(s, *args), limit)))


# ---- limits ------------------------------------------------------------------------


def test_the_committed_access_entries_are_complete() -> None:
    assert set(_live()["access"]) == {"bench", "hostinger", "vm", "prod"}
    limits = DF.read_limits(ROOT, NOW)
    asked = re.compile(r"ASKED:\d{4}-\d\d-\d\dT\d\d:\d\dZ")
    for got in limits.values():
        assert got["open"] is True, got
        assert got["route"]
        assert got["rulings"]
        assert all(asked.fullmatch(r) for r in got["rulings"])
    assert "ASKED:2026-12-08T05:52Z" in limits["hostinger"]["rulings"]
    assert "--config eu-bench" in limits["hostinger"]["route"]


def test_production_is_no_target_of_the_proof_cycle() -> None:
    """The access entries sit beside `targets`: an entry there would give production an automatic lane."""
    assert "prod" not in _live()["targets"]


def test_a_protected_name_shows_in_limits() -> None:
    text = _slice(DF.slice_limits, _limits())
    row = next(line for line in text.splitlines() if line.startswith("| hostinger "))
    for repo in ("cloud", "mail", "nextcloud"):
        assert repo in row
    assert "02:00 to 06:00 Europe/Berlin, begun by 05:15 (closed now)" in row


def test_the_restart_window_reads_open_at_night() -> None:
    night = datetime.datetime(2026, 12, 23, 2, 0, tzinfo=datetime.UTC)
    assert "(open now)" in DF.read_limits(ROOT, night)["hostinger"]["restart"]


def test_a_missing_access_entry_reads_open() -> None:
    live = _live()
    del live["access"]["hostinger"]
    assert _limits(live)["hostinger"]["open"] is True
    del live["access"]
    assert all(got["open"] is True for got in _limits(live).values())


@pytest.mark.parametrize("entry", [None, [], {}, {"open": "yes"}])
def test_a_malformed_access_entry_reads_unknown(entry) -> None:
    live = _live()
    live["access"]["hostinger"] = entry
    limits = _limits(live)
    assert limits["hostinger"]["open"] is None
    assert "| hostinger | UNKNOWN: " in _slice(DF.slice_limits, limits)
    assert DF.contradiction(_note(NEEDS_MACHINE, FREE_MACHINE), "", limits) == ""


@pytest.mark.parametrize("rule", [None, {"repos": []}, {"repos": ["mail"]}])
def test_an_unreadable_protected_list_leaves_hostinger_unknown(rule) -> None:
    live = _live()
    live["targets"]["hostinger"]["protected"] = rule
    got = _limits(live)["hostinger"]
    assert got["open"] is None
    assert "protected list" in got["why"]


# ---- notes -------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("reason", "unblocker", "targets"),
    [
        (NEEDS_MACHINE, FREE_MACHINE, "hostinger, vm"),
        (
            "the audit device lives on hostinger, which this runner may not touch",
            "a hostinger runner",
            "hostinger",
        ),
        ("L5 needs forks there", "free text: hostinger runner", "hostinger"),
        ("A2 needs a production deploy, release or write", "the lead runs it", "prod"),
    ],
)
def test_a_reason_the_limits_contradict_is_stale(reason, unblocker, targets) -> None:
    mark = DF.contradiction(_note(reason, unblocker), "", _limits())
    assert mark.startswith("STALE: %s open" % targets)


@pytest.mark.parametrize(
    ("reason", "unblocker", "block"),
    [
        ("waits on K1 (unticked)", "waits on K1 of PLAN-b", ""),
        ("no session on bench has the tool yet", "next bench runner", ""),
        ("the mail repo on hostinger is off limits for this run", "a hostinger runner", ""),
        (NEEDS_MACHINE, FREE_MACHINE, "run `backup download mail@hostinger`"),
        ("needs a machine on hostinger", "target:hostinger", ""),
    ],
)
def test_control_other_reasons_are_not_stale(reason, unblocker, block) -> None:
    assert not DF.contradiction(_note(reason, unblocker), block, _limits()).startswith("STALE")


def test_a_closed_target_is_not_stale() -> None:
    live = _live()
    live["access"]["hostinger"]["open"] = False
    assert DF.contradiction(_note(NEEDS_MACHINE, FREE_MACHINE), "", _limits(live)) == ""


def test_a_protected_step_names_the_limit() -> None:
    mark = DF.contradiction(
        _note("the mail repo on hostinger is off limits", "a hostinger runner"), "", _limits()
    )
    assert mark == "LIMIT: mail is protected on hostinger"


def _notes_text(notes: list[dict], rows=None, limits=None) -> str:
    survey = DF.Survey()
    if rows is not None:
        survey.model = types.SimpleNamespace(rows=rows)
    survey.done.set()
    return _slice(DF.slice_notes, notes, [], survey, limits or _limits(), NOW)


def test_the_planted_stale_note_is_listed_first_with_its_mark() -> None:
    old = {**_note("a measurement", "time:2026-12-23T01:00Z", hours=30), "sig": "aaaaaaa2"}
    text = _notes_text(
        [old, _note(NEEDS_MACHINE, FREE_MACHINE)], [_row(), _row("aaaaaaa2", id="L2")]
    )
    table = [line for line in text.splitlines() if "PLAN-a.md" in line]
    assert "STALE: hostinger, vm open" in table[0]
    assert "aaaaaaa1" in table[0]
    assert "aaaaaaa2" in table[1]
    assert "STALE" not in table[1]
    assert "1 of 2 marked STALE" in text


def test_which_notes_are_listed() -> None:
    rows = [_row(), _row("aaaaaaa2", cls="CODE-START")]
    fresh = _note("waits", "time:2026-12-24T00:00Z")
    old = _note("waits", "time:2026-12-24T00:00Z", hours=30)
    assert "1 older note(s) name an unblocker that has not moved" in _notes_text([old], rows)
    assert "none:" in _notes_text([fresh], rows), "fresh and watchable: nothing to re-check"
    assert "aaaaaaa1" in _notes_text([_note("waits", "somebody")], rows), "free text at any age"
    assert "aaaaaaa1" in _notes_text([_note("waits")], rows), "no unblocker at all"
    assert "none:" in _notes_text([_note("ran", "somebody", state="failed")], rows)
    code = {**_note("waits", "somebody"), "sig": "aaaaaaa2"}
    assert "none:" in _notes_text([code], rows), "a code step is no live check"
    closed = {**_note("waits", "somebody"), "sig": "ccccccc1"}
    assert "none:" in _notes_text([closed], rows), "a ticked step needs no note"
    routed = _note(NEEDS_MACHINE, "target:hostinger", state="not-run")
    assert "none:" in _notes_text([routed], rows), "a routed step is already on its list"


def test_the_newest_note_of_a_step_decides() -> None:
    newer = _note("waits", "time:2026-12-24T00:00Z", hours=1)
    assert "none:" in _notes_text([_note(NEEDS_MACHINE, FREE_MACHINE), newer], [_row()])


# ---- startable checks --------------------------------------------------------------


def _checks_text(rows, notes=()) -> str:
    survey = DF.Survey()
    model = types.SimpleNamespace(rows=rows, targets={"bench": {"state": "staffed", "note": "#1"}})
    return _slice(DF.slice_checks, survey, lambda: model, list(notes))


def test_the_startable_checks_are_listed_per_target() -> None:
    text = _checks_text(
        [
            _row(),
            _row("aaaaaaa2", blockers=("x",)),
            _row("aaaaaaa3", cls="LIVE-BENCH"),
            _row("aaaaaaa4", drill_on="", block="- [ ] on bench and hostinger"),
        ]
    )
    assert "| bench | 1 | 2 | 1 | staffed #1 |" in text
    assert "aaaaaaa1" in text
    assert "aaaaaaa2" not in text
    assert "aaaaaaa3" not in text
    several = text.split("### several targets or none named")[1]
    assert "aaaaaaa4" in several
    assert "bench, hostinger" in several


def test_a_routed_step_is_on_the_list_of_its_target() -> None:
    text = _checks_text([_row()], [_note("needs hostinger", "target:hostinger", state="not-run")])
    assert "aaaaaaa1" in text.split("### hostinger")[1]
    assert "| bench | 0 | 0 |" in text


def test_a_long_list_says_what_it_leaves_out(monkeypatch) -> None:
    monkeypatch.setattr(DF, "ROWS_SHOWN", 1)
    assert "and 1 more" in _checks_text([_row(), _row("aaaaaaa2")])


# ---- cut and failed slices ----------------------------------------------------------


def test_a_cut_slice_says_so() -> None:
    def slow(sink) -> None:
        sink.out("| first row |")
        sink.deadline = 0
        sink.check()

    text = _slice(slow)
    assert "| first row |" in text
    assert "CUT" in text


def test_a_failed_slice_says_so_whatever_it_raised() -> None:
    def broken(_sink) -> None:
        raise ImportError("no module")

    assert "NOT READ: ImportError: no module" in _slice(DF.guarded(broken))


def test_a_cut_survey_leaves_the_notes_readable() -> None:
    survey = DF.Survey(limit_s=0)
    note = {**_note(NEEDS_MACHINE, FREE_MACHINE), "plan": "agent/plans/PLAN-proof-auto.md"}
    note["sig"] = "00000000"
    text = _slice(DF.slice_notes, [note], [], survey, _limits(), NOW)
    assert "the survey was not read" in text


# ---- the host ----------------------------------------------------------------------


def _proc(tmp_path: pathlib.Path, argvs: dict[int, list[str]]) -> pathlib.Path:
    for pid, argv in argvs.items():
        (tmp_path / str(pid)).mkdir(parents=True)
        (tmp_path / str(pid) / "cmdline").write_bytes(b"\0".join(a.encode() for a in argv) + b"\0")
    return tmp_path


def test_full_check_runs_are_told_from_narrow_ones(tmp_path) -> None:
    run = "/c/scripts/ci-runner/run.ts"
    proc = _proc(
        tmp_path,
        {
            11: ["node", "--import", "l.mjs", "scripts/ci-runner/quick-clone.ts"],
            12: ["node", run, "--quick"],
            13: ["node", run, "--narrow"],
            14: ["grep", "scripts/ci-runner/quick-clone.ts"],
            15: ["node", run, "--only", "check:x"],
            16: ["node", run],
        },
    )
    assert DF.full_checks(proc) == [11, 12, 16]
    with pytest.raises(OSError, match="absent"):
        DF.full_checks(tmp_path / "absent")


def test_a_process_table_without_a_process_is_no_answer(tmp_path) -> None:
    (tmp_path / "sys").mkdir()
    with pytest.raises(OSError, match="VACUOUS"):
        DF.full_checks(tmp_path)


def test_free_locks_say_how_many_lock_files_were_read(tmp_path, monkeypatch) -> None:
    fake = types.SimpleNamespace(lock_path=lambda name: tmp_path / name, LOCK_RESOURCE="tree")
    monkeypatch.setattr(DF, "_ci", lambda _name: fake)
    assert "of 0 bench lock file(s) none is held" in _slice(DF.slice_held)
    (tmp_path / "rediacc-bench-eu.lock").write_text("{}")
    assert "of 1 bench lock file(s) none is held" in _slice(DF.slice_held)


def _local(**kw) -> str:
    facts = {"full": [], "land": False, "vm": "", "release": False, **kw}
    return _slice(DF.slice_local_run, lambda: facts)


def test_may_a_local_run_start() -> None:
    assert "yes" in _local()
    assert "no: a full check run is going (pid 11)" in _local(full=[11])
    assert "no: a land is running" in _local(land=True)
    assert "no: the VM fleet is in use (pid 7)" in _local(vm="pid 7")
    assert "no: a local release is building" in _local(release=True)


def test_held_reads_the_kernel_lock_table(tmp_path) -> None:
    lock = tmp_path / "x.lock"
    lock.write_text("{}")
    table = tmp_path / "locks"
    table.write_text("1: FLOCK  ADVISORY  WRITE 7 %s 0 EOF\n" % DF.lock_key(lock))
    assert DF.is_locked(lock, table)
    table.write_text("1: -> FLOCK  ADVISORY  WRITE 7 %s 0 EOF\n" % DF.lock_key(lock))
    assert not DF.is_locked(lock, table), "a waiter holds nothing"
    assert not DF.is_locked(tmp_path / "absent.lock", table)


def test_the_real_lock_table_shows_a_real_flock(tmp_path) -> None:
    lock = tmp_path / "real.lock"
    with lock.open("w") as fh:
        assert not DF.is_locked(lock)
        fcntl.flock(fh, fcntl.LOCK_EX)
        assert DF.is_locked(lock)


def test_cycle_targets() -> None:
    base = ["python3", "-m", "rediacc_ci.dev.worktree", "proof", "cycle", "--me", "d778be9d"]
    assert DF.cycle_targets([*base, "--targets", "vm,bench"]) == ["vm", "bench"]
    assert set(DF.cycle_targets(base)) >= {"vm", "bench", "hostinger"}
    assert set(DF.cycle_targets([])) >= {"vm", "bench", "hostinger"}, "unreadable: all of them"


# ---- runner items ------------------------------------------------------------------


def test_the_open_runner_items_are_listed() -> None:
    base = {"owner": "d778be9d", "upd": "2026-12-23T11:40:00Z", "first": "2026-12-23T11:40:00Z"}
    items = [
        {**base, "id": "1111aaaa", "state": ">", "text": "runner:bench drills", "worker": "a1"},
        {**base, "id": "2222aaaa", "state": "x", "text": "runner:vm drills"},
        {**base, "id": "3333aaaa", "state": " ", "text": "a note on runner:prod"},
        {**base, "id": "5555aaaa", "state": " ", "text": "x", "lastnote": "runner:prod started"},
        {
            **base,
            "id": "6666aaaa",
            "state": " ",
            "text": "runner:vm",
            "upd": "2026-12-01T11:00:00Z",
        },
        {**base, "id": "4444aaaa", "state": " ", "text": "runner-hold:vm -- the fleet is down"},
    ]
    text = _slice(DF.slice_items, items, NOW)
    assert "#1111aaaa" in text
    assert "#4444aaaa" in text
    assert "| #5555aaaa | prod | staffed |" in text, "the hook reads a note's token too"
    assert "1 more are open but past their time" in text
    assert "2222aaaa" not in text
    assert "3333aaaa" not in text


# ---- the whole run -----------------------------------------------------------------

# Every write the interpreter makes is recorded; the survey compile is replaced, since it alone takes over 20 s.
WRITE_PROBE = """
import importlib.util, os, sys, types
writes = []
FLAGS = os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC
def hook(event, args):
    if event == "open" and isinstance(args[0], (str, bytes, os.PathLike)):
        if args[2] & FLAGS and os.fspath(args[0]) != os.devnull:
            writes.append((event, args[0]))
    elif event in ("os.mkdir", "os.rename", "os.remove", "os.truncate"):
        writes.append((event, args[0]))
sys.addaudithook(hook)
spec = importlib.util.spec_from_file_location("drill_facts", sys.argv[1])
df = importlib.util.module_from_spec(spec)
spec.loader.exec_module(df)
df.compile_model = lambda me, items: types.SimpleNamespace(rows=[], targets={})
if len(sys.argv) > 2:
    open(sys.argv[2], "w").close()
rc = df.main(["--me", "d778be9d"])
print("WRITES", writes)
sys.exit(rc)
"""


def _probe(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, "-B", "-c", WRITE_PROBE, str(SCRIPT), *args],
        capture_output=True,
        text=True,
        timeout=90,
        check=False,
    )


def test_a_run_writes_nothing_and_prints_every_table(tmp_path) -> None:
    done = _probe()
    assert done.returncode == 0, done.stderr
    # The scratch folder of the hook modules is made by the import of their store, outside the checkout.
    writes = ast.literal_eval(done.stdout.rstrip().splitlines()[-1].removeprefix("WRITES "))
    assert [w for w in writes if not str(w[1]).endswith("/claude-worklist")] == []
    heads = [line for line in done.stdout.splitlines() if line.startswith("## ")]
    assert [h.split(" (")[0] for h in heads] == ["## " + t for t in DF.TITLES]
    # CONTROL: the probe sees a write.
    planted = tmp_path / "planted"
    assert str(planted) in _probe(str(planted)).stdout.rstrip().splitlines()[-1]


def test_usage() -> None:
    with pytest.raises(SystemExit) as exc:
        DF.main(["--me", "nobody!"])
    assert cast("SystemExit", exc.value).code == 2


def test_the_limits_of_every_slice_fit_the_expansion() -> None:
    assert max(DF.SURVEY_LIMIT_S, DF.NOTES_LIMIT_S, DF.SHORT_LIMIT_S) < 60
