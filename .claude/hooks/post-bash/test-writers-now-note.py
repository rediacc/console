#!/usr/bin/env python3
"""writers_now_note: a due round at effort on is named once inside the turn, then held for NOTE_EVERY_MIN; a round inside the window, effort off, and a short session id stay silent. The capacity refill rides the same note and throttle: every free survey cluster below the floor of 12 is named with the free slots, live writers at the floor stay silent, a clock-due note below the floor carries the free clusters, and an exhausted survey names the next round."""

import atexit
import contextlib
import datetime
import importlib
import importlib.util
import os
import pathlib
import shutil
import sys
import tempfile
import time
from unittest import mock

HERE = pathlib.Path(__file__).resolve().parent


def _drop_private_tmp(path):
    """Remove the suite's private TMPDIR on exit, naming a failure on stderr rather than leaving it unsaid."""
    try:
        shutil.rmtree(path)
    except OSError as exc:
        print(
            "%s: could not remove its private TMPDIR %s: %s" % (__file__, path, exc),
            file=sys.stderr,
        )


# Every cache the code under test writes beneath TMPDIR (`wl_boxaudit.cache_path`'s `claude-worklist/`, reached through the bindings read) lands in one private directory this suite removes on exit, child processes included, so it leaves the TMPDIR it was given as it found it. Real runs keep their cache location.
_PRIVATE_TMP = tempfile.mkdtemp(prefix="writers-now-note-")
atexit.register(_drop_private_tmp, _PRIVATE_TMP)
os.environ["TMPDIR"] = _PRIVATE_TMP
tempfile.tempdir = None


def _load_syspath():
    """The canonical `.claude` hop, loaded BY PATH: this runs as a script, so `rediacc_hooks` is not importable by name until the hop has run."""
    hop_file = HERE.parents[1] / "rediacc_hooks" / "syspath.py"
    spec = importlib.util.spec_from_file_location("rediacc_hooks_syspath", hop_file)
    if spec is None or spec.loader is None:
        raise ImportError("no loadable %s" % hop_file)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_load_syspath().on_sys_path(HERE.parent / "stop")
spec = importlib.util.spec_from_file_location("writers_now_note", HERE / "writers_now_note.py")
if spec is None or spec.loader is None:
    raise SystemExit("cannot load %s" % (HERE / "writers_now_note.py"))
note = importlib.util.module_from_spec(spec)
spec.loader.exec_module(note)
wl_core = importlib.import_module("wl_core")
wl_planqueue = importlib.import_module("wl_planqueue")
wl_writersnow = importlib.import_module("wl_writersnow")
wl_boxready = importlib.import_module("wl_boxready")
wl_roster = importlib.import_module("wl_roster")

FAILURES: list[str] = []
CASES = [0]
SESSION = "d778be9d-0000-0000-0000-000000000000"
NOW = datetime.datetime(2026, 11, 25, 18, 0, tzinfo=datetime.UTC)


def check(label, got, want):
    CASES[0] += 1
    if got != want:
        FAILURES.append("%s: got %r, want %r" % (label, got, want))


SURVEY = (
    "| a1a1a1a1 | A1 [writer] one | CODE | none | x |\n"
    "| b1b1b1b1 | B1 [writer] two | CODE | none | x |\n\n"
    "## 4. CODE boxes clustered by shared files\n\n### Startable now\n\n"
    "- **CL-A (sonnet)**: plan-a A1 a1a1a1a1. Files: a.py.\n"
    "- **CL-B (sonnet)**: plan-b B1 b1b1b1b1. Files: b.py.\n"
)
# Only an item leased to a live agent staffs a cluster (operator ruling #48709b8c, F1); `run` puts W_B in the roster.
W_B = "w-b"
LEASED_B = {"id": "1", "state": ">", "owner": SESSION, "text": "b1b1b1b1", "worker": W_B}
LEASED_A = {"id": "2", "state": ">", "owner": SESSION, "text": "a1a1a1a1", "worker": W_B}


def roster_rows(count, ids):
    """`count` roster rows, the first ones carrying `ids` as their worker ids."""
    return [{"id": ids[n] if n < len(ids) else "anon%d" % n, "writer": True} for n in range(count)]


def plant_survey(tmp, age_min):
    path = pathlib.Path(tmp) / "survey.md"
    path.write_text(SURVEY, encoding="utf-8")
    stamp = NOW.timestamp() - age_min * 60
    os.utime(path, (stamp, stamp))
    return str(path)


def run(
    minutes_ago,
    extra=None,
    effort="on",
    session=SESSION,
    stamp_dir=None,
    survey="/nonexistent",
    items=(),
    live=2,
    live_ids=(W_B,),
):
    at = (NOW - datetime.timedelta(minutes=minutes_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = [{"round": "feedf00d", "session": session, "at": at, "survey": survey}]
    settings = wl_planqueue.Settings(effort=effort)
    with (
        mock.patch.object(wl_core, "utcnow", return_value=NOW),
        mock.patch.object(wl_core, "project_root", return_value="/repo"),
        mock.patch.object(wl_planqueue, "settings_for", return_value=(settings, [])),
        mock.patch.object(wl_writersnow, "read_rounds", return_value=rows),
        mock.patch.object(wl_writersnow, "promoted_open", return_value=469),
        mock.patch.object(wl_writersnow, "promoted_done_sigs", return_value=set()),
        mock.patch.object(wl_writersnow, "promoted_open_sigs", return_value=set()),
        mock.patch.object(wl_boxready, "vmcheck_admits", return_value=False),
        mock.patch.object(note, "_items", return_value=list(items)),
        mock.patch.object(note, "_live_rows", return_value=roster_rows(live, live_ids)),
        # The roster lists agents only, so every id it carries is a live agent; no lease binding.
        mock.patch.object(
            wl_writersnow, "live_agent_ids", side_effect=lambda _r, _s, ids: set(ids)
        ),
        mock.patch.object(wl_writersnow, "bound_sigs", return_value=set()),
        mock.patch.object(note.tempfile, "gettempdir", return_value=stamp_dir),
    ):
        return note.note_for({"session_id": session, "cwd": "/repo", **(extra or {})})


def lead_only_cases():
    """#2f9e032d: a sub-agent payload and a lease cwd get no nudge; the lead in the main checkout still does."""
    for label, extra in (
        ("a sub-agent payload", {"agent_id": "agent-abc123"}),
        ("a lease cwd", {"cwd": "/repo/.claude/worktrees/d778be9d-945"}),
        ("a lease subdirectory", {"cwd": "/repo/.claude/worktrees/d778be9d-945/packages/cli"}),
    ):
        with tempfile.TemporaryDirectory() as tmp:
            check(label + " gets no nudge", run(75, stamp_dir=tmp, extra=extra), "")
    with tempfile.TemporaryDirectory() as tmp:
        got = run(75, stamp_dir=tmp)
        check(
            "control: the lead in the main checkout is nudged",
            got.startswith("WRITERS-NOW DUE"),
            True,
        )


def refill_cases():
    with tempfile.TemporaryDirectory() as tmp:
        survey = plant_survey(tmp, 10)
        got = run(12, stamp_dir=tmp, survey=survey, items=[LEASED_B])
        want = "WRITERS-NOW REFILL (2 live writer(s) against a floor of 12, 10 slot(s) free, effort on): start 1 writer(s)"
        check("a free cluster below the floor is named", got.startswith(want), True)
        check("the refill names the free cluster", "CL-A a1a1a1a1" in got, True)
        check("the refill is held by the same throttle", run(12, stamp_dir=tmp, survey=survey), "")
    with tempfile.TemporaryDirectory() as tmp:
        survey = plant_survey(tmp, 10)
        check(
            "live writers at the floor stay silent",
            run(12, stamp_dir=tmp, survey=survey, live=12),
            "",
        )
    with tempfile.TemporaryDirectory() as tmp:
        survey = plant_survey(tmp, 10)
        got = run(12, stamp_dir=tmp, survey=survey, items=[LEASED_B], live=11)
        check("eleven live writers, one below the floor, refill", "1 slot(s) free" in got, True)
    with tempfile.TemporaryDirectory() as tmp:
        survey = plant_survey(tmp, 40)
        got = run(45, stamp_dir=tmp, survey=survey, items=[LEASED_B])
        check(
            "a clock-due note names the round",
            got.startswith("WRITERS-NOW DUE (last round 45 min ago"),
            True,
        )
        check(
            "a clock-due note below the floor carries the free cluster",
            "10 slot(s) are free below the floor of 12" in got and "CL-A a1a1a1a1" in got,
            True,
        )
    with tempfile.TemporaryDirectory() as tmp:
        survey = plant_survey(tmp, 40)
        got = run(45, stamp_dir=tmp, survey=survey, items=[LEASED_B], live=12)
        check(
            "control: at the floor the clock-due note carries no shortfall", "slot(s)" in got, False
        )
    with tempfile.TemporaryDirectory() as tmp:
        survey = plant_survey(tmp, 10)
        got = run(12, stamp_dir=tmp, survey=survey, items=[LEASED_B, LEASED_A])
        want = "WRITERS-NOW DUE (the survey of round feedf00d has no unstaffed startable cluster"
        check("an exhausted survey names the next round", got.startswith(want), True)


STAFF_SURVEY = (
    SURVEY
    + "\n## Staffing\n\n| target | startable | runner |\n|---|---|---|\n| bench | 2 | none |\n"
)
BENCH_RUNNER = {
    "id": "3",
    "state": ">",
    "owner": SESSION,
    "text": "runner:bench live runner",
    "worker": "w1",
    "first": "2026-11-25T17:55:00Z",
    "upd": "2026-11-25T17:55:00Z",
}


def staff_cases():
    """A live target with startable boxes and no runner prints the STAFF order naming the target, ahead of the clock; once a runner item staffs it the same call prints nothing staff-shaped."""
    with tempfile.TemporaryDirectory() as tmp:
        path = pathlib.Path(tmp) / "survey.md"
        path.write_text(STAFF_SURVEY, encoding="utf-8")
        got = run(12, stamp_dir=tmp, survey=str(path), items=[LEASED_B, LEASED_A])
        check("a staff verdict prints the staff note", got.startswith("WRITERS-NOW STAFF ("), True)
        check("the staff note names the target", "  - bench: 2 startable box(es)" in got, True)
        check(
            "the staff note is held by the throttle", run(12, stamp_dir=tmp, survey=str(path)), ""
        )
    with tempfile.TemporaryDirectory() as tmp:
        path = pathlib.Path(tmp) / "survey.md"
        path.write_text(STAFF_SURVEY, encoding="utf-8")
        got = run(12, stamp_dir=tmp, survey=str(path), items=[LEASED_B, LEASED_A, BENCH_RUNNER])
        check("control: a staffed target prints no staff note", "STAFF" in got, False)


STALE_RUNNER = dict(
    BENCH_RUNNER, worker="w-live", upd="2026-11-25T15:00:00Z", first="2026-11-25T15:00:00Z"
)


def live_id_cases():
    """The roster's live worker ids reach capacity: a runner item too old to count as fresh still staffs its target while its worker is live, and a roster without that id reads it unstaffed (reviews beddbf39.1, .2). The roster is scanned once per note (beddbf39.4)."""
    items = [LEASED_B, LEASED_A, STALE_RUNNER]
    with tempfile.TemporaryDirectory() as tmp:
        path = pathlib.Path(tmp) / "survey.md"
        path.write_text(STAFF_SURVEY, encoding="utf-8")
        got = run(12, stamp_dir=tmp, survey=str(path), items=items, live_ids=("w-live",))
        check("a live roster id staffs a stale runner item", "STAFF" in got, False)
    with tempfile.TemporaryDirectory() as tmp:
        path = pathlib.Path(tmp) / "survey.md"
        path.write_text(STAFF_SURVEY, encoding="utf-8")
        got = run(12, stamp_dir=tmp, survey=str(path), items=items, live_ids=())
        check(
            "control: without the live id the stale runner leaves the target unstaffed",
            got.startswith("WRITERS-NOW STAFF ("),
            True,
        )
    with tempfile.TemporaryDirectory() as tmp:
        survey = plant_survey(tmp, 10)
        scans = []

        def counting(_cwd, _session, _now=None):
            scans.append(1)
            return roster_rows(2, ("w-live",))

        with (
            mock.patch.object(wl_core, "utcnow", return_value=NOW),
            mock.patch.object(wl_core, "project_root", return_value="/repo"),
            mock.patch.object(
                wl_planqueue,
                "settings_for",
                return_value=(wl_planqueue.Settings(effort="on"), []),
            ),
            mock.patch.object(
                wl_writersnow,
                "read_rounds",
                return_value=[
                    {
                        "round": "feedf00d",
                        "session": SESSION,
                        "at": (NOW - datetime.timedelta(minutes=12)).strftime("%Y-%m-%dT%H:%M:%SZ"),
                        "survey": survey,
                    }
                ],
            ),
            mock.patch.object(wl_writersnow, "promoted_open", return_value=469),
            mock.patch.object(wl_writersnow, "promoted_done_sigs", return_value=set()),
            mock.patch.object(wl_writersnow, "promoted_open_sigs", return_value=set()),
            mock.patch.object(wl_boxready, "vmcheck_admits", return_value=False),
            mock.patch.object(note, "_items", return_value=[LEASED_B]),
            mock.patch.object(wl_roster, "live_writers_estimate", counting),
            mock.patch.object(note.tempfile, "gettempdir", return_value=tmp),
        ):
            note.note_for({"session_id": SESSION, "cwd": "/repo"})
        check("one note scans the roster once", len(scans), 1)


# A standing `runner-hold:<cluster>` takes its cluster out of the free work (operator order 2026-12-06: the staffing order kept naming held work, which taught the lead to ignore it). The hold waits on item #1, the open lease of CL-B.
HOLD_A = {
    "id": "5",
    "state": " ",
    "owner": SESSION,
    "text": "(d778be9d) runner-hold:CL-A until:item:1 -- a.py waits on CL-B's landing",
    "first": "2026-11-25T17:50:00Z",
    "upd": "2026-11-25T17:50:00Z",
}


def held_cluster_cases():
    """REFILL never names a cluster a standing `runner-hold:<cluster>` holds; the same survey without the hold names it (the control)."""
    with tempfile.TemporaryDirectory() as tmp:
        survey = plant_survey(tmp, 10)
        got = run(12, stamp_dir=tmp, survey=survey, items=[LEASED_B, HOLD_A])
        check("a held cluster is not in the refill", "CL-A" in got, False)
        check(
            "a held cluster is not staffed as a refill", got.startswith("WRITERS-NOW REFILL"), False
        )
    with tempfile.TemporaryDirectory() as tmp:
        survey = plant_survey(tmp, 10)
        got = run(12, stamp_dir=tmp, survey=survey, items=[LEASED_B])
        check("control: without the hold the cluster is named", "CL-A a1a1a1a1" in got, True)


def quiet_cases():
    """A quiet verdict is reused for QUIET_EVERY_SEC: the store is not read again on the next call (review 7d036d68.3)."""
    with tempfile.TemporaryDirectory() as tmp:
        survey = plant_survey(tmp, 10)
        calls = []

        def counting_items(_doc):
            calls.append(1)
            return []

        for _ in range(3):
            # live=12 sits at the floor and the round is inside the window, so every call is quiet
            with mock.patch.object(note, "_items", counting_items):
                got = run_quiet(survey, tmp)
            check("a quiet call stays silent", got, "")
        check("three quiet calls read the store once", len(calls), 1)
        # review 70612d3d.2: the quiet verdict expires; a permanent one would read the store never again
        later = time.time() + note.QUIET_EVERY_SEC + 5
        with mock.patch.object(note, "_items", counting_items):
            run_quiet(survey, tmp, now=later)
        check("a call past QUIET_EVERY_SEC reads the store again", len(calls), 2)
        # a stamp dated in the future has a negative age, which is not "within QUIET_EVERY_SEC"
        with mock.patch.object(note.tempfile, "gettempdir", return_value=tmp):
            stamp = note._stamp_path(SESSION[:8], quiet=True)
        future = time.time() + 3600
        os.utime(stamp, (future, future))
        with mock.patch.object(note, "_items", counting_items):
            run_quiet(survey, tmp)
        check("a future-dated quiet stamp does not hold the verdict", len(calls), 3)
    # 2026-12-05: a read slower than the runner's 10 s kill left no stamp, so every Bash call restarted it; the stamp is claimed before the read
    with tempfile.TemporaryDirectory() as tmp:
        survey = plant_survey(tmp, 10)
        calls = []

        def killed_items(_doc):
            calls.append(1)
            raise KeyboardInterrupt("killed mid-read")

        with (
            mock.patch.object(note, "_items", killed_items),
            contextlib.suppress(KeyboardInterrupt),
        ):
            run_quiet(survey, tmp)
        with mock.patch.object(note, "_items", killed_items):
            got = run_quiet(survey, tmp)
        check("a call after a killed read is held by the quiet stamp", (got, len(calls)), ("", 1))


def run_quiet(survey, tmp, now=None):
    at = (NOW - datetime.timedelta(minutes=12)).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = [{"round": "feedf00d", "session": SESSION, "at": at, "survey": survey}]
    with (
        mock.patch.object(wl_core, "utcnow", return_value=NOW),
        mock.patch.object(wl_core, "project_root", return_value="/repo"),
        mock.patch.object(
            wl_planqueue, "settings_for", return_value=(wl_planqueue.Settings(effort="on"), [])
        ),
        mock.patch.object(wl_writersnow, "read_rounds", return_value=rows),
        mock.patch.object(wl_writersnow, "promoted_open", return_value=469),
        mock.patch.object(wl_writersnow, "promoted_done_sigs", return_value=set()),
        mock.patch.object(wl_writersnow, "promoted_open_sigs", return_value=set()),
        mock.patch.object(wl_boxready, "vmcheck_admits", return_value=False),
        mock.patch.object(note, "_live_rows", return_value=roster_rows(12, ())),
        mock.patch.object(note.tempfile, "gettempdir", return_value=tmp),
    ):
        return note.note_for({"session_id": SESSION, "cwd": "/repo"}, now=now)


def main():
    with tempfile.TemporaryDirectory() as tmp:
        first = run(75, stamp_dir=tmp)
        want = "WRITERS-NOW DUE (last round 75 min ago, 469 open"
        check("a round 75 min old is named", first.startswith(want), True)
        check("the next call within NOTE_EVERY_MIN is held", run(76, stamp_dir=tmp), "")
    with tempfile.TemporaryDirectory() as tmp:
        check("a round 12 min old is silent", run(12, stamp_dir=tmp), "")
    # review fd65e8ae.2: the window edge itself, so a window moved anywhere between 12 and 31 minutes turns a case red
    # The round's survey is written (a missing one stops counting after SURVEY_GRACE_MIN) and the roster sits at the floor, so only the clock speaks.
    with tempfile.TemporaryDirectory() as tmp:
        survey = plant_survey(tmp, 18)
        got = run(19, stamp_dir=tmp, survey=survey, live=12)
        check("a round 19 min old is silent (inside the 20-minute window)", got, "")
    with tempfile.TemporaryDirectory() as tmp:
        survey = plant_survey(tmp, 19)
        got = run(20, stamp_dir=tmp, survey=survey, live=12)
        check(
            "a round 20 min old is named (the 20-minute window)",
            got.startswith("WRITERS-NOW DUE (last round 20 min ago"),
            True,
        )
    with tempfile.TemporaryDirectory() as tmp:
        got = run(31, stamp_dir=tmp)
        check(
            "a round 31 min old is named (the 20-minute window)",
            got.startswith("WRITERS-NOW DUE (last round 31 min ago"),
            True,
        )
    with tempfile.TemporaryDirectory() as tmp:
        check("effort off is silent", run(75, effort="off", stamp_dir=tmp), "")
    with tempfile.TemporaryDirectory() as tmp:
        check("a short session id is silent", run(75, session="d77", stamp_dir=tmp), "")
    lead_only_cases()
    refill_cases()
    staff_cases()
    live_id_cases()
    held_cluster_cases()
    quiet_cases()
    if FAILURES:
        print("FAILURES: %d" % len(FAILURES))
        for f in FAILURES:
            print("  " + f)
        return 1
    print("%d case(s) passed; FAILURES: 0" % CASES[0])
    return 0


if __name__ == "__main__":
    sys.exit(main())
