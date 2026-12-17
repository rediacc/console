#!/usr/bin/env python3
"""wl_writersnow capacity refill: every unstaffed startable cluster of the newest survey is named while live writers sit below CAPACITY_FLOOR, inside the clock's window or not; the survey is re-run once it has none left or REFRESH_TICKS of its boxes were ticked; and the half-hourly clock still fires on its own, carrying the shortfall when the roster is below the floor.
A live target with startable boxes that no `runner:<target>` item staffs and no fresh `runner-hold:<target> -- <reason>` item holds orders STAFF RUNNERS ahead of any new survey, and a held cluster whose named blockers all closed is free again (operator order 2026-11-27); each of those rules has a mutant that removes it and makes its case fail. Each branch has a silent control beside it, and the Stop segment renders every message under the one `writers-now-due` key."""

import atexit
import datetime
import importlib
import importlib.util
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import types
from typing import Any, cast

HERE = pathlib.Path(__file__).resolve().parent


def _load_syspath():
    """The canonical `.claude` hop, loaded BY PATH: this runs as a script, so `rediacc_hooks` is not importable by name until the hop has run."""
    hop_file = HERE.parents[1] / "rediacc_hooks" / "syspath.py"
    spec = importlib.util.spec_from_file_location("rediacc_hooks_syspath", hop_file)
    if spec is None or spec.loader is None:
        raise ImportError("no loadable %s" % hop_file)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_load_syspath().on_sys_path(HERE)
wl_checks = importlib.import_module("wl_checks")
wl_hints = importlib.import_module("wl_hints")
wl_storestatus = importlib.import_module("wl_storestatus")
wl_boxready = importlib.import_module("wl_boxready")
W = importlib.import_module("wl_writersnow")
WA = importlib.import_module("wl_armed")

# The VM probes the segment asked: the push-charged per-phase reader (PLAN-proof-tree D2) and the whole-tier one it replaced.
VM_ASKED: list = []
WHOLE_TIER_ASKED: list = []

FAILURES: list[str] = []
CASES = [0]
ME = "d778be9d-0000-0000-0000-000000000000"
NOW = datetime.datetime(2026, 11, 25, 18, 0, tzinfo=datetime.UTC)
OPEN = {"why": "", "open": 40}

# Three startable clusters: CL-A (free), CL-B (its sig named by a leased item), CL-C (its one box ticked). The review-finding block after the bold paragraph and the blocked heading are not startable; `#aaaa0001` is an item id and `0badc0de` a commit sha no plan table lists, so neither is read as a box.
SURVEY = """# survey

## 1. Plan tables

| sig8 | box | group | needs | evidence |
|---|---|---|---|---|
| a1a1a1a1 | A1 [writer] first | CODE | none | x |
| a2a2a2a2 | A2 [writer] second | CODE | none | x |
| b1b1b1b1 | B1 [writer] third | CODE | none | x |
| c1c1c1c1 | C1 [writer] fourth | CODE | none | x |
| d1d1d1d1 | D1 [writer] blocked | CODE | none | x |
| e1e1e1e1 | E1 [writer] review | CODE | none | x |

## 4. CODE boxes clustered by shared files

### Startable now

- **CL-A (sonnet)**: plan-a A1 a1a1a1a1 + A2 a2a2a2a2, plus seed #aaaa0001, after 0badc0de. Files: a.py, b1b1b1b1.txt.
- **CL-B (opus, new oracle)**: plan-b B1 b1b1b1b1. Files: b.py.
- **CL-C (sonnet)**: plan-c C1 c1c1c1c1. Files: c.py.

**Review-finding clusters:**

- **CL-RV1 (sonnet)**: e1e1e1e1. Files: r.py.

### Blocked behind another box

- **CL-D (sonnet)**: plan-d D1 d1d1d1d1. Files: d.py.
"""

# The one live agent of these fixtures: only a `[>]` item leased to it staffs a cluster (operator ruling #48709b8c, F1).
LIVE = "a0f1e2d3c4b5a6978"
SHELL = "bz9qbxzai"
LEASED_B = {"id": "1", "state": ">", "owner": ME, "text": "CL-B writer b1b1b1b1", "worker": LIVE}
PEER_A = {"id": "2", "state": ">", "owner": "ffffffff-peer", "text": "a1a1a1a1", "worker": LIVE}
CLOSED_A = {"id": "3", "state": "x", "owner": ME, "text": "a1a1a1a1", "worker": LIVE}
OPEN_A2 = {"id": "4", "state": " ", "owner": ME, "text": "a2a2a2a2"}
LEASED_A2 = {**OPEN_A2, "state": ">", "worker": LIVE}


def check(label, got, want):
    CASES[0] += 1
    if got != want:
        FAILURES.append("%s: got %r, want %r" % (label, got, want))


def at(minutes_ago):
    return (NOW - datetime.timedelta(minutes=minutes_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")


def plant(tmp, text=SURVEY, survey_age_min=12):
    """One round of this session started two minutes before its survey was written, so the round counts and the clock stays quiet while the survey is younger than WINDOW_MIN minus two."""
    path = pathlib.Path(tmp) / "survey.md"
    path.write_text(text, encoding="utf-8")
    stamp = NOW.timestamp() - survey_age_min * 60
    os.utime(path, (stamp, stamp))
    return [{"round": "feedf00d", "session": ME, "at": at(survey_age_min + 2), "survey": str(path)}]


def cap(
    tmp,
    items=(LEASED_B,),
    live=2,
    done=("c1c1c1c1",),
    sig=None,
    open_sig=None,
    agents=lambda: {LIVE},
    bound=set,
    **kw,
):
    rows = plant(tmp, **kw)
    if open_sig:
        rows[0]["open_sig"] = open_sig
    return W.capacity(
        rows,
        ME,
        tmp,
        list(items),
        live,
        lambda: set(done),
        now=NOW,
        sig_now=lambda: sig,
        mem_gb=lambda: None,
        agents=agents,
        bound=bound,
        verdict=lambda: {"verdict": "build"},
    )


def free_ids(facts):
    return [c["id"] for c in facts["free"]]


def parse_cases():
    clusters, sigs = W.parse_survey(SURVEY)
    check(
        "the startable run holds three clusters",
        [c["id"] for c in clusters],
        ["CL-A", "CL-B", "CL-C"],
    )
    check("only plan-table sigs before Files: count", clusters[0]["sigs"], ["a1a1a1a1", "a2a2a2a2"])
    check("the table sigs are read", "e1e1e1e1" in sigs, True)
    check("a survey with no section 4 is unknown", W.parse_survey("# x\n")[0], None)


def refill_cases(tmp):
    got = cap(tmp)
    check("one leased and one ticked leave one free cluster", free_ids(got), ["CL-A"])
    check("the ticked count reads the table sigs", got["ticked"], 1)
    check("refill fires below the target", W.assess(False, OPEN, got), ("refill", ""))
    fields = W.refill_fields(got, ME[:8])
    check(
        "the refill names the free cluster",
        fields["rows"].startswith("  - CL-A a1a1a1a1 a2a2a2a2: plan-a"),
        True,
    )
    check("the refill names one free cluster", fields["n"], 1)
    roomy = cap(tmp, items=(), done=(), live=W.CAPACITY_FLOOR - 1)
    check("the floor triggers the refill and never caps it", len(W.refill_shown(roomy)), 3)
    roomy_fields = W.refill_fields(roomy, ME[:8])
    check("one slot free below the floor", (roomy_fields["slots"], roomy_fields["n"]), (1, 3))
    at_floor = cap(tmp, live=W.CAPACITY_FLOOR)
    check("live writers at the floor refill nothing", W.assess(False, OPEN, at_floor), ("", ""))
    check("the floor is 12", W.CAPACITY_FLOOR, 12)
    # Control (operator request 2026-11-26): no open CODE box, so no capacity trigger even with no writer alive. Every startable cluster ticked, the survey younger than the refresh gap.
    no_code = cap(
        tmp,
        items=(),
        done=("a1a1a1a1", "a2a2a2a2", "b1b1b1b1", "c1c1c1c1"),
        live=0,
        survey_age_min=W.REFRESH_GAP_MIN - 3,
    )
    check("no open CODE cluster: not short", W.short(no_code), False)
    check("no open CODE cluster: no trigger", W.assess(False, OPEN, no_code), ("", ""))
    check(
        "an uncountable roster refills nothing",
        W.assess(False, OPEN, cap(tmp, live=None)),
        ("", ""),
    )
    stood = {"why": "the landing tree", "open": 40}
    check("a stand-down silences the refill", W.assess(False, stood, cap(tmp)), ("", ""))
    empty = {"why": "", "open": 0}
    check("an empty Promoted queue silences the refill", W.assess(False, empty, cap(tmp)), ("", ""))
    check(
        "a peer's item does not staff a cluster", free_ids(cap(tmp, items=(PEER_A,)))[:1], ["CL-A"]
    )
    check(
        "a closed item does not staff a cluster",
        free_ids(cap(tmp, items=(CLOSED_A,)))[:1],
        ["CL-A"],
    )
    partly = cap(tmp, items=(), done=("a1a1a1a1", "c1c1c1c1"))
    check(
        "a partly ticked cluster carries only its open sigs",
        partly["free"][0]["sigs"],
        ["a2a2a2a2"],
    )


def refresh_cases(tmp):
    staffed = (LEASED_B, LEASED_A2)
    want = ("due", W.WHY_EXHAUSTED % "feedf00d")
    check(
        "an exhausted survey asks for a new round",
        W.assess(False, OPEN, cap(tmp, items=staffed)),
        want,
    )
    # A survey its round's agent is still writing is in progress, not spent: a partial file read as exhausted ordered a second round over the running one (2026-12-03, round e9b67f8f).
    producing = {**cap(tmp, items=staffed), "producing": True}
    check(
        "a survey still being written is not exhausted",
        W.assess(False, OPEN, producing),
        ("", ""),
    )
    # Cluster C staffed by an item rather than closed by a tick, so the survey is exhausted with zero ticks since it was written.
    quiet = (
        *staffed,
        {"id": "9", "state": ">", "owner": ME, "text": "CL-C writer c1c1c1c1", "worker": LIVE},
    )
    # Movement is the queue signature the round recorded (R20261202.2), not HEAD time.
    still = cap(tmp, items=quiet, done=(), sig="s1", open_sig="s1")
    check(
        "an exhausted survey with no tick and an unchanged queue waits for the clock",
        W.assess(False, OPEN, still),
        ("", ""),
    )
    landed = cap(tmp, items=quiet, done=(), sig="s2", open_sig="s1")
    check(
        "a changed queue signature makes the exhausted survey due",
        W.assess(False, OPEN, landed),
        want,
    )
    unknown = cap(tmp, items=quiet, done=(), sig="s1")
    check("a round without open_sig counts as moved", W.assess(False, OPEN, unknown), want)
    # A survey table that still lists a box ticked BEFORE the round started is no movement: the round's open_sig already left that box out (2026-12-03, rounds 2526d22e to 2e2a8ece: two working-tree ticks the survey listed as IN-LEASE ordered four re-surveys of an unchanged queue).
    stale = cap(tmp, items=staffed, sig="s1", open_sig="s1")
    check("a pre-round tick in the survey table is counted", stale["ticked"], 1)
    check(
        "an exhausted survey whose table lists a pre-round tick waits for the clock",
        W.assess(False, OPEN, stale),
        ("", ""),
    )
    ticked_since = cap(tmp, items=staffed, sig="s2", open_sig="s1")
    check(
        "a tick since the round started makes the exhausted survey due",
        W.assess(False, OPEN, ticked_since),
        want,
    )
    young = cap(tmp, items=staffed, survey_age_min=3)
    check("an exhausted survey younger than the gap waits", W.assess(False, OPEN, young), ("", ""))
    unreadable = cap(tmp, text="# survey with no cluster section\n")
    check("an unreadable survey asks for nothing", W.assess(False, OPEN, unreadable), ("", ""))
    many = ["%08x" % (0x10000000 + i) for i in range(W.REFRESH_TICKS)]
    table = "".join("| %s | X [writer] t | CODE | none | x |\n" % s for s in many)
    text = SURVEY.replace("## 4.", table + "\n## 4.", 1)
    want = ("due", W.WHY_TICKED % (W.REFRESH_TICKS, "feedf00d", W.REFRESH_TICKS))
    check(
        "REFRESH_TICKS ticks ask for a new round",
        W.assess(False, OPEN, cap(tmp, text=text, done=tuple(many))),
        want,
    )
    fewer = cap(tmp, text=text, done=tuple(many[1:]))
    check("one tick fewer refills instead", W.assess(False, OPEN, fewer), ("refill", ""))
    # The same ticks made before the round started (its open_sig unchanged since) are the survey's own lag, not a reason to re-survey: the round refills instead.
    before = cap(tmp, text=text, done=tuple(many), sig="s1", open_sig="s1")
    check(
        "pre-round ticks with an unchanged queue refill instead",
        W.assess(False, OPEN, before),
        ("refill", ""),
    )
    after = cap(tmp, text=text, done=tuple(many), sig="s2", open_sig="s1")
    check(
        "the same ticks with a changed queue ask for a new round",
        W.assess(False, OPEN, after),
        want,
    )
    check("the refresh numbers are 1.5x faster", (W.REFRESH_TICKS, W.REFRESH_GAP_MIN), (5, 5))


def clock_cases(tmp):
    rows = [
        {
            "round": "feedf00d",
            "session": ME,
            "at": at(75),
            "survey": str(pathlib.Path(tmp) / "survey.md"),
        }
    ]
    fires, facts = W.due(rows, ME, NOW, 40, None, root=tmp)
    check(
        "the clock still fires after 20 minutes",
        (fires, W.assess(fires, facts, cap(tmp))),
        (True, ("due", W.WHY_CLOCK)),
    )
    check("the window is 20 minutes", (W.WINDOW_MIN, W.SURVEY_GRACE_MIN), (20, 15))
    fresh = [dict(rows[0], at=at(15))]
    check(
        "a round 15 minutes old keeps the clock quiet",
        W.due(fresh, ME, NOW, 40, None, root=tmp)[0],
        False,
    )
    fired = run_segment(tmp, [LEASED_B], rows=rows)
    clock = "WRITERS-NOW DUE: run /writers-now now. This session started no round in the last 20"
    check(
        "the segment renders the clock message",
        [(k, t.startswith(clock)) for k, t in fired],
        [("writers-now-due", True)],
    )
    # Below the floor with a free cluster, the clock message names the slots and the cluster to start while the new survey runs.
    check(
        "the clock message carries the shortfall below the floor",
        [
            (
                "Meanwhile the roster counts 1 live writer(s) against a floor of 12 (11 slot(s) free)"
                in t
                and "  - CL-A a1a1a1a1 a2a2a2a2" in t
            )
            for _k, t in fired
        ],
        [True],
    )
    writers = ["w%d" % i for i in range(W.CAPACITY_FLOOR)]
    full = run_segment(tmp, [LEASED_B], writers, rows=rows)
    check(
        "control: at the floor the clock message carries no shortfall",
        [(t.startswith(clock), "Meanwhile" in t) for _k, t in full],
        [(True, False)],
    )


READY = "ready-unstaffed"
CADENCE = "writers-now-due"
# The latch subjects the segment handed vadd, by key, for the newest run_segment call.
SUBJECTS: dict = {}


def segment_ns(tmp, items, fired, writers=("w1",)):
    def vadd(key, _block, text, subject=None, latch_min=None):
        SUBJECTS[key] = (subject, latch_min)
        fired.append((key, text))

    return {
        "_ss_rows": [],
        "me8": ME[:8],
        "vadd": vadd,
        "root": pathlib.Path(tmp),
        "worklist": pathlib.Path(tmp) / "wl",
        "session_id": ME,
        "_loop": types.SimpleNamespace(role=""),
        "event": {},
        "live_bg": [],
        "fold": types.SimpleNamespace(items=items),
        "_live_worker_ids": set(),
        "_roster": {"writers": list(writers)},
    }


class Patched:
    """Replace the segment's other readers and the round, queue and clock reads for one call."""

    def __init__(self, rows):
        self.rows = rows
        self.saved = []

    def _set(self, obj, name, value):
        self.saved.append((obj, name, getattr(obj, name)))
        setattr(obj, name, value)

    def __enter__(self):
        self._set(wl_storestatus, "blocking", lambda _rows: False)
        self._set(wl_hints, "weekly_block", lambda *_a, **_k: "")
        self._set(W, "read_rounds", lambda _root: self.rows)
        self._set(W, "promoted_open", lambda _root: 40)
        self._set(W, "promoted_done_sigs", lambda _root: {"c1c1c1c1"})
        self._set(W, "promoted_open_sigs", lambda _root: set())
        self._set(
            WA, "vmcheck_admits_push", lambda root: cast("Any", VM_ASKED.append)(root) or False
        )
        self._set(
            wl_boxready,
            "vmcheck_admits",
            lambda *_a, **_k: cast("Any", WHOLE_TIER_ASKED.append)(_a) or False,
        )
        self._set(W, "mem_available_gb", lambda: None)
        self._set(W, "live_agent_ids", lambda _root, _session, _ids: {LIVE})
        self._set(W, "bound_sigs", lambda _root, _items: set())
        self._set(wl_checks.wl_roster, "session_subagents_dir", lambda *_a: None)
        self._set(W.C, "utcnow", lambda: NOW)
        self._set(wl_checks.C, "utcnow", lambda: NOW)
        return self

    def __exit__(self, *_exc):
        for obj, name, value in reversed(self.saved):
            setattr(obj, name, value)


def run_segment(
    tmp, items, writers=("w1",), rows=None, text=SURVEY, live_bg=(), key=CADENCE, extra=None
):
    fired: list = []
    SUBJECTS.clear()
    ns = segment_ns(tmp, items, fired, writers)
    ns.update(extra or {})
    ns["live_bg"] = list(live_bg)
    planted = plant(tmp, text=text)
    with Patched(rows or planted):
        wl_checks._stop_store_freshness(ns)
    return [(k, t) for k, t in fired if k == key]


def cfg(effort, note=None):
    return types.SimpleNamespace(effort=effort, notes={"effort": note} if note else {})


def segment_cases(tmp):
    # THE STAFFING FLOOR (operator ruling ASKED:2026-12-04, item #57610e77): a free startable cluster is `ready-unstaffed`, a FLOOR key, and no longer a refill under `writers-now-due`.
    ready = "READY WORK UNSTAFFED (blocks at every effort level)"
    check("a free cluster no longer fires the cadence key", run_segment(tmp, [LEASED_B]), [])
    fired = run_segment(tmp, [LEASED_B], key=READY)
    check(
        "the segment renders the free cluster under ready-unstaffed",
        [(k, t.startswith(ready)) for k, t in fired],
        [(READY, True)],
    )
    check(
        "the text is the shared staffing order and names the cluster and the pause exit",
        "STAFF READY WORK: 1 cluster(s) and 0 live target(s)" in fired[0][1]
        and "  - CL-A a1a1a1a1 a2a2a2a2" in fired[0][1]
        and "effort=off -- pause: <why>" in fired[0][1],
        True,
    )
    check(
        "the latch subject is the cluster, for 30 minutes",
        SUBJECTS.get(READY),
        (["cluster:CL-A"], 30),
    )
    due = "WRITERS-NOW DUE: run /writers-now now. A new round is due before the window closes: the survey"
    fired = run_segment(tmp, [LEASED_B, LEASED_A2])
    check(
        "the segment renders an exhausted survey",
        [(k, t.startswith(due)) for k, t in fired],
        [(CADENCE, True)],
    )
    check(
        "control: a staffed cluster is not ready work",
        run_segment(tmp, [LEASED_B, LEASED_A2], key=READY),
        [],
    )
    # The live-writer floor plays no part: ready work with nobody on it is staffed whatever the roster counts.
    writers = ["w%d" % i for i in range(W.CAPACITY_FLOOR)]
    check(
        "at the old floor the free cluster still fires",
        [k for k, _t in run_segment(tmp, [LEASED_B], writers, key=READY)],
        [READY],
    )
    # It blocks at every level: `on`, and `off` with no pause note. Only a pause stands it down.
    for label, settings, want in (
        ("effort on", cfg("on"), [READY]),
        ("effort off with no pause note", cfg("off"), [READY]),
        ("effort off with a note that is no pause note", cfg("off", "operator said so"), [READY]),
        ("a pause", cfg("off", "pause: an operator restart"), []),
        ("control: a pause note on effort on stands nothing down", cfg("on", "pause: x"), [READY]),
    ):
        check(
            "ready-unstaffed, %s" % label,
            [k for k, _t in run_segment(tmp, [LEASED_B], key=READY, extra={"_cfg": settings})],
            want,
        )
    # The stand-downs it keeps: the landing tree, the merge phase, and a roster that cannot count.
    for label, extra in (
        ("the landing tree", {"_loop": types.SimpleNamespace(role=W.LANDING_ROLE)}),
        ("the merge phase", {"_loop": types.SimpleNamespace(role="", kind=W.MERGED_KIND)}),
        ("a blind roster", {"_roster": {"blind": True, "writers": []}}),
        ("no roster", {"_roster": None}),
    ):
        check(
            "ready-unstaffed stands down in %s" % label,
            run_segment(tmp, [LEASED_B], key=READY, extra=extra),
            [],
        )
    with Mutant("staffing_subject", lambda _cap: {"clusters": [], "targets": []}):
        check(
            "mutant: without the staffing subject the free cluster orders nothing",
            run_segment(tmp, [LEASED_B], key=READY),
            [],
        )
    check("no read failure is noted", CADENCE in wl_checks.READ_FAILURES, False)
    check("no ready read failure is noted", READY in wl_checks.READ_FAILURES, False)


def producing_segment_cases(tmp):
    """Review e60d5609.1: the Stop segment's own wiring sets `producing` from the round its survey belongs to, through the live tasks it reads; .2: the clock bounds that suppression, since a round older than WINDOW_MIN no longer counts."""
    staffed = [LEASED_B, LEASED_A2]
    due = "WRITERS-NOW DUE: run /writers-now now. A new round is due before the window closes: the survey"
    writing = [{"id": "t1", "type": "local_bash", "description": "survey agent writing survey.md"}]
    check(
        "a live task still writing the round's survey keeps the exhausted survey quiet",
        run_segment(tmp, staffed, live_bg=writing),
        [],
    )
    other = [{"id": "t1", "type": "local_bash", "description": "survey agent writing other.md"}]
    check(
        "control: a live task naming another file leaves the survey exhausted",
        [t.startswith(due) for _k, t in run_segment(tmp, staffed, live_bg=other)],
        [True],
    )
    with Mutant("producing", lambda *_a, **_k: False):
        check(
            "mutant: without the segment's producing wiring the live survey reads exhausted",
            [t.startswith(due) for _k, t in run_segment(tmp, staffed, live_bg=writing)],
            [True],
        )
    old = plant(tmp)
    old[0]["at"] = at(W.WINDOW_MIN + 5)
    clock = "WRITERS-NOW DUE: run /writers-now now. This session started no round in the last 20"
    check(
        "the clock still fires on a round older than the window that a live task keeps writing",
        [t.startswith(clock) for _k, t in run_segment(tmp, staffed, rows=old, live_bg=writing)],
        [True],
    )
    check("no read failure is noted", "writers-now-due" in wl_checks.READ_FAILURES, False)


REVIEW_SURVEY = SURVEY.replace(
    "- **CL-C (sonnet)**: plan-c C1 c1c1c1c1. Files: c.py.\n",
    "- **CL-C (sonnet)**: plan-c C1 c1c1c1c1. Files: c.py.\n"
    "- **CL-W-CI-PY-1**: 30 findings (10 medium, 0 high), box none, console. Findings: de7bea05.1. Files: x.py.\n"
    "- **CL-W-ROOT**: 11 findings, box none, console. Findings: 77d836f1.3. Files: knip.jsonc.\n",
)


def review_cases(tmp):
    """A review cluster (`box none`) is startable work: free until an item of this round names its id, in any spelling (review of the r40/r41 misfire, where a survey of open review clusters read as exhausted)."""
    clusters, _sigs = W.parse_survey(REVIEW_SURVEY)
    check(
        "review clusters are read beside the box clusters",
        [c["id"] for c in clusters],
        ["CL-A", "CL-B", "CL-C", "CL-W-CI-PY-1", "CL-W-ROOT"],
    )
    new = {
        "id": "9",
        "state": ">",
        "owner": ME,
        "text": "(me) writer r41 CL W ROOT",
        "first": at(1),
    }
    old = {"id": "8", "state": "x", "owner": ME, "text": "writer r40 CL-W-CI-PY-1", "first": at(60)}
    peer = {
        "id": "7",
        "state": ">",
        "owner": "ffffffff-peer",
        "text": "CL-W-CI-PY-1",
        "first": at(1),
    }
    facts = cap(tmp, items=(LEASED_B, new, old, peer), text=REVIEW_SURVEY)
    check(
        "a review cluster an item of the round names is staffed",
        "CL-W-ROOT" in free_ids(facts),
        False,
    )
    check(
        "control: an item from before the round, or a peer's, leaves it free",
        "CL-W-CI-PY-1" in free_ids(facts),
        True,
    )
    done = {**new, "state": "x"}
    facts = cap(tmp, items=(LEASED_B, done), text=REVIEW_SURVEY)
    check(
        "a finished writer of the round keeps its cluster off the free list",
        "CL-W-ROOT" in free_ids(facts),
        False,
    )
    facts = cap(
        tmp,
        items=(LEASED_B, LEASED_A2, new, {**old, "first": at(1), "text": "CL-W-CI-PY-1 writer"}),
        text=REVIEW_SURVEY,
        survey_age_min=20,
    )
    check(
        "a survey whose review clusters are all staffed is exhausted",
        W.assess(False, {"open": 3}, facts)[0],
        "due",
    )


PREFIX_SURVEY = REVIEW_SURVEY.replace(
    "- **CL-W-ROOT**",
    "- **CL-W-CI**: 2 findings, box none, console. Findings: aaaa1111.1. Files: y.py.\n- **CL-W-ROOT**",
)


def prefix_cases(tmp):
    """f6904b91.1/.2: a review cluster whose id is a prefix of another named id (`CL-W-CI` beside `CL-W-CI-PY-1`) is not staffed by the longer one's item."""
    longer = {"id": "5", "state": ">", "owner": ME, "text": "writer CL-W-CI-PY-1", "first": at(1)}
    facts = cap(tmp, items=(LEASED_B, longer), text=PREFIX_SURVEY)
    check("the shorter prefix id stays free", "CL-W-CI" in free_ids(facts), True)
    check("the longer id is staffed", "CL-W-CI-PY-1" in free_ids(facts), False)
    shorter = {"id": "6", "state": ">", "owner": ME, "text": "writer CL W CI", "first": at(1)}
    facts = cap(tmp, items=(LEASED_B, longer, shorter), text=PREFIX_SURVEY)
    check("control: an item naming the shorter id staffs it", "CL-W-CI" in free_ids(facts), False)
    check("control: and the longer one stays staffed", "CL-W-CI-PY-1" in free_ids(facts), False)
    # ac243a48.2: the longer id need not be a survey cluster for its hyphen continuation to leave the shorter one free.
    unlisted = {"id": "4", "state": ">", "owner": ME, "text": "writer CL-W-CI-PY-2", "first": at(1)}
    facts = cap(tmp, items=(LEASED_B, unlisted), text=PREFIX_SURVEY)
    check("an unlisted longer id does not staff the shorter", "CL-W-CI" in free_ids(facts), True)
    # ac243a48.3: one item naming both staffs the shorter one it names.
    both = {
        "id": "3",
        "state": ">",
        "owner": ME,
        "text": "writer CL-W-CI-PY-1 and CL-W-CI",
        "first": at(1),
    }
    facts = cap(tmp, items=(LEASED_B, both), text=PREFIX_SURVEY)
    check("an item naming both ids staffs the shorter", "CL-W-CI" in free_ids(facts), False)
    check("and the longer", "CL-W-CI-PY-1" in free_ids(facts), False)
    spaced = {"id": "2", "state": ">", "owner": ME, "text": "writer CL W CI PY 1", "first": at(1)}
    facts = cap(tmp, items=(LEASED_B, spaced), text=PREFIX_SURVEY)
    check("a spaced longer survey id leaves the shorter free", "CL-W-CI" in free_ids(facts), True)
    check("a spaced longer survey id staffs itself", "CL-W-CI-PY-1" in free_ids(facts), False)


def shared_sig_cases(tmp):
    """A box text shared by two plans (the LP-bench receipts) shares one sig: ticked in one plan and open in the other, it is not done (2026-11-27: two such sigs made every survey read as "ticked since")."""
    import wl_planqueue as PQ

    root = pathlib.Path(tmp)
    box = "- [{}] LP-bench [live] Fresh bench receipt.\n  Accept: live-proof bench account-smoke\n"
    (root / "a.md").write_text("# a\n\n" + box.format("x"), encoding="utf-8")
    (root / "b.md").write_text("# b\n\n" + box.format(" "), encoding="utf-8")
    (root / "c.md").write_text(
        "# c\n\n" + box.format("x").replace("Fresh", "Only"), encoding="utf-8"
    )
    queue = root / PQ.QUEUE_REL
    queue.parent.mkdir(parents=True, exist_ok=True)
    queue.write_text("queue\n", encoding="utf-8")
    real = PQ.promoted_numbered

    def three_plans(text: str) -> list[tuple[str, str]]:
        del text  # the stub ignores the queue text; the parameter name matches the real signature
        return [("1", "a.md"), ("2", "b.md"), ("3", "c.md")]

    PQ.promoted_numbered = three_plans
    try:
        done = W.promoted_done_sigs(root)
    finally:
        PQ.promoted_numbered = real
    import wl_planrec as PR

    only_c = {b[3] for b in PR.done_boxes((root / "c.md").read_text(encoding="utf-8"))}
    shared = {b[3] for b in PR.done_boxes((root / "a.md").read_text(encoding="utf-8"))}
    # review c4e31ac4.1: pin WHICH sig survives, not only how many
    check("only the sig ticked everywhere is done", done, only_c)
    check("the shared sig is not done", bool(done & shared), False)


# The live staffing (operator order 2026-11-27): five rounds closed "no startable cluster" over hundreds of live boxes with no runner staffed. CL-A is staffed by LEASED_LA so the CODE side never decides these cases; CL-D is held behind a `BOX:` blocker and CL-E behind a bare sig.
LIVE_SURVEY = """# survey

## 1. Plan tables

| sig8 | box | group | needs | evidence |
|---|---|---|---|---|
| a1a1a1a1 | A1 [writer] first | CODE | none | x |
| d1d1d1d1 | D1 [writer] held | CODE | none | x |
| d2d2d2d2 | D2 [writer] held | CODE | none | x |
| f1f1f1f1 | V1 [live] vm | LIVE-VM | none | x |
| f2f2f2f2 | V2 [live] vm after vm:check | LIVE-VM | verified-vmcheck | x |
| f7f7f7f7 | V3 [live] vm after push | LIVE-VM | pushed-head | x |
| f9f9f9f9 | V4 [vm] the changed suites, owed to the vm:check receipt | VMCHECK-SUITE | none | x |
| fafafafa | V5 [ops] machine setup on an ops VM by hand | HAND-DRILL (on vm) | pushed-head | x |
| fbfbfbfb | B2 [bench] license renew on bench by an rdc verb | HAND-DRILL (on bench) | pushed-head | x |
| f3f3f3f3 | B1 [live] bench | LIVE-BENCH | bench-deploy | x |
| f4f4f4f4 | H1 [live] hostinger | LIVE-HOSTINGER | verified-vmcheck | x |
| f5f5f5f5 | H2 [live] hostinger after push | LIVE-HOSTINGER | pushed-head | x |
| f6f6f6f6 | P1 [live] prod after push | LIVE-PROD | pushed-head | x |
| f8f8f8f8 | P2 [live] prod on bench | LIVE-PROD | bench-deploy | x |

## 4. CODE boxes clustered by shared files

### Startable now

- **CL-A (sonnet)**: plan-a A1 a1a1a1a1. Files: a.py.

### Blocked behind live boxes or unlanded work

- **CL-D (sonnet)**: plan-d D1 d1d1d1d1, blocked behind BOX:PLAN-x.md#e9e9e9e9 and BOX:PLAN-y.md#e8e8e8e8 (lease commit 0badc0de). Files: d.py.
- CL-E: plan-e D2 d2d2d2d2 after 0e0e0e0e. Files: e.py.

## 5. LIVE run order per target
"""

LEASED_LA = {"id": "10", "state": ">", "owner": ME, "text": "CL-A writer a1a1a1a1", "worker": LIVE}


def runner(target, rid, minutes_ago, state=">", worker="", hold=""):
    text = "runner-hold:%s -- %s" % (target, hold) if hold else "runner:%s live runner" % target
    return {
        "id": rid,
        "state": state,
        "owner": ME,
        "text": text,
        "worker": worker,
        "first": at(minutes_ago),
        "upd": at(minutes_ago),
    }


def live_cap(tmp, items=(), done=(), opened=(), vm_ok=False, live_ids=(), text=LIVE_SURVEY):
    rows = plant(tmp, text=text)
    return W.capacity(
        rows,
        ME,
        tmp,
        [LEASED_LA, *items],
        2,
        lambda: set(done),
        now=NOW,
        sig_now=lambda: None,
        mem_gb=lambda: None,
        live_ids=live_ids,
        open_sigs=lambda: set(opened),
        vm_verified=lambda: vm_ok,
        agents=lambda: {LIVE},
        bound=set,
        verdict=lambda: {"verdict": "build"},
    )


def by_target(facts):
    return {t["target"]: (t["startable"], t["state"]) for t in facts["targets"]}


def staff_order(facts, clock=False):
    return W.assess(clock, OPEN, facts) == ("staff", "")


def held_free(facts):
    return [c["id"] for c in facts["free"]]


class Mutant:
    """Swap one attribute of the module for the length of a `with`, the way each rule below is shown to be load-bearing: its case is run again with the rule removed and must fail."""

    def __init__(self, name, value):
        self.name, self.value = name, value

    def __enter__(self):
        self.saved = getattr(W, self.name)
        setattr(W, self.name, self.value)

    def __exit__(self, *_exc):
        setattr(W, self.name, self.saved)


# THE HAND DRILLS ARE STAFFED (operator order ASKED:2026-12-17T13:26Z): two startable HAND-DRILL bench boxes and one unstartable (pushed-head) one, with no LIVE box of any target. Before the fix the hook stayed silent here, so an idle lead stopped with every hand drill untouched.
DRILL_SURVEY = """# survey

## 1. Plan tables

| sig8 | box | group | needs | evidence |
|---|---|---|---|---|
| a1a1a1a1 | A1 [writer] first | CODE | none | x |
| d3d3d3d3 | B3 [bench] license renew on bench by an rdc verb | HAND-DRILL (on bench) | none | x |
| d4d4d4d4 | B4 [bench] drill script on bench | HAND-DRILL (on bench) | bench-deploy | x |
| d5d5d5d5 | H3 [hostinger] curl after push | HAND-DRILL (on hostinger) | pushed-head | x |

## 4. CODE boxes clustered by shared files

### Startable now

- **CL-A (sonnet)**: plan-a A1 a1a1a1a1. Files: a.py.

## 5. LIVE run order per target
"""


def drill_cases(tmp):
    got = live_cap(tmp, text=DRILL_SURVEY)
    check(
        "startable HAND-DRILL bench boxes raise the bench demand; a pushed-head drill raises none",
        by_target(got),
        {
            "bench": (2, "unstaffed"),
            "hostinger": (0, "unstaffed"),
            "vm": (0, "unstaffed"),
            "prod": (0, "unstaffed"),
        },
    )
    check(
        "ready-unstaffed names bench for its hand drills",
        wl_checks.ready_unstaffed(dict(got, live=2))["targets"],
        ["bench"],
    )
    order = W.staffing_order(got, ME[:8])
    check(
        "the staffing order briefs bench from the HAND-DRILL list and says a failure continues",
        [
            "  - bench: 2 startable box(es); " + W.PROOF_CYCLE_CMD % (ME[:8], "bench") in order,
            W.DRILL_BRIEF % (2, "bench") in order,
            "continues with the next box" in order,
        ],
        [True, True, True],
    )
    check(
        "a ticked hand drill is not startable",
        by_target(live_cap(tmp, text=DRILL_SURVEY, done=("d3d3d3d3",)))["bench"],
        (1, "unstaffed"),
    )
    # Controls: a runner item, or a hold with an `until:` clause, settles the target; the order is then empty.
    for label, item in (
        ("a runner:bench item", runner("bench", "21", 5, state=" ")),
        ("a runner-hold:bench item", runner("bench", "22", 5, hold="the bench Workers redeploy")),
    ):
        facts = live_cap(tmp, items=(item,), text=DRILL_SURVEY)
        check(
            "control: %s silences the hand-drill demand" % label,
            (wl_checks.ready_unstaffed(dict(facts, live=2))["targets"], W.staffing_order(facts)),
            ([], ""),
        )
    # The compiled `## Staffing` cell carries the drill count, and the hook reads it back.
    table = (
        "# survey\n\n## Staffing\n\n| target | startable | runner item or hold reason |\n|---|---|---|\n"
        "| bench | 3 of 4 (none 3; %s) | unstaffed |\n| vm | 0 of 0 (none startable) | unstaffed |\n"
        % (W.DRILL_CELL % 2)
    )
    drills: dict = {}
    check(
        "the Staffing cell's hand-drill count is read back",
        (W.staffing_table(table, drills), drills),
        ({"bench": 3, "vm": 0}, {"bench": 2}),
    )
    check(
        "control: drill_counts reads only HAND-DRILL rows, by their (on <target>)",
        W.drill_counts(LIVE_SURVEY, set()),
        dict.fromkeys(W.LIVE_TARGETS, 0),
    )


def staffing_cases(tmp):
    got = live_cap(tmp)
    check(
        "each target counts only the boxes its rules start",
        by_target(got),
        {
            "bench": (1, "unstaffed"),
            "hostinger": (0, "unstaffed"),
            "vm": (2, "unstaffed"),
            "prod": (0, "unstaffed"),
        },
    )
    rows = W.survey_rows(LIVE_SURVEY)
    check(
        "a VMCHECK-SUITE and a HAND-DRILL row of vm or bench are read, and none is writer work",
        [
            (rows[s][0], rows[s][0] in W.NOT_WRITER_GROUPS)
            for s in ("f9f9f9f9", "fafafafa", "fbfbfbfb")
        ],
        [("VMCHECK-SUITE", True), ("HAND-DRILL", True), ("HAND-DRILL", True)],
    )
    check(
        "target_counts reads no VMCHECK-SUITE or HAND-DRILL row (drill_counts reads the hand drills)",
        W.target_counts({s: rows[s] for s in ("f9f9f9f9", "fafafafa", "fbfbfbfb")}, set()),
        {t: {} for t in W.LIVE_TARGETS},
    )
    check(
        "a VERIFIED vm:check receipt starts hostinger's verified-vmcheck box",
        by_target(live_cap(tmp, vm_ok=True))["hostinger"],
        (1, "unstaffed"),
    )
    check(
        "prod is counted like every target, with no held-by-default (ruling ASKED:2026-12-17T05:50Z)",
        [(t["state"], t["note"]) for t in got["targets"] if t["target"] == "prod"],
        [("unstaffed", "")],
    )
    # Unstaffed live target: STAFF, not a new survey, over an exhausted survey and over the clock.
    check(
        "an unstaffed live target orders STAFF RUNNERS", W.assess(False, OPEN, got), ("staff", "")
    )
    check("STAFF comes ahead of the clock", staff_order(got, clock=True), True)
    fields = W.staff_fields(got, ME[:8])
    check(
        "the order names each unstaffed target, its count and its section",
        fields["rows"].splitlines(),
        [
            "  - bench: 1 startable box(es) (1 needs bench-deploy); brief from the survey's section 5 `LIVE-BENCH` list",
            "  - vm: 2 startable box(es) (1 needs none, 1 needs verified-vmcheck); brief from the survey's section 5 `LIVE-VM` list",
        ],
    )
    prod_free = LIVE_SURVEY.replace("| LIVE-PROD | pushed-head |", "| LIVE-PROD | none |")
    others_staffed = (runner("vm", "11", 1), runner("bench", "12", 1))
    check(
        "a startable prod box with no item orders the prod runner like any target (ruling ASKED:2026-12-17T05:50Z)",
        W.staff_fields(live_cap(tmp, items=others_staffed, text=prod_free), ME[:8])[
            "rows"
        ].splitlines(),
        [
            "  - prod: 1 startable box(es) (1 needs none); brief from the survey's section 5 `LIVE-PROD` list"
        ],
    )
    # Staffed: a live-leased runner item, and a fresh open one with no verified worker.
    staffed = (runner("vm", "11", 90, worker="agent-vm"), runner("bench", "12", 5, state=" "))
    facts = live_cap(tmp, items=staffed, live_ids={"agent-vm"})
    check("staffed targets order nothing", W.assess(False, OPEN, facts)[0] != "staff", True)
    check("the staffed survey is then exhausted", W.assess(False, OPEN, facts)[0], "due")
    stale = (runner("vm", "11", 90, worker="agent-gone"), runner("bench", "12", 5, state=" "))
    check(
        "control: a runner item whose worker is gone and which has not moved staffs nothing",
        staff_order(live_cap(tmp, items=stale, live_ids={"agent-vm"})),
        True,
    )
    closed = ({**runner("vm", "11", 1), "state": "x"}, runner("bench", "12", 5))
    check(
        "control: a closed runner item staffs nothing",
        staff_order(live_cap(tmp, items=closed)),
        True,
    )
    cites = (
        {**runner("vm", "11", 1), "text": "ci:quick; the vm:check comes from runner:vm #b201a49d"},
        runner("bench", "12", 5),
    )
    check(
        "control: a token citing another item's runner staffs nothing",
        staff_order(live_cap(tmp, items=cites)),
        True,
    )
    quoted = (
        {
            **runner("bench", "11", 1),
            "text": "hook misfire report: the survey read runner:bench|hostinger|vm all-targets proof cycle as a runner",
        },
    )
    check(
        "control: a token quoted mid-sentence staffs nothing",
        by_target(live_cap(tmp, items=quoted))["bench"][1] != "staffed",
        True,
    )
    check(
        "a token opening the text still staffs, after a session tag too",
        [
            by_target(live_cap(tmp, items=(r,)))["bench"]
            for r in (
                {**runner("bench", "11", 1), "text": "runner:bench all-targets proof cycle"},
                {
                    **runner("bench", "11", 1),
                    "text": "(d778be9d) runner:bench all-targets proof cycle",
                },
            )
        ],
        [(1, "staffed")] * 2,
    )
    quoted_hold = (
        {
            **runner("vm", "13", 10, state=" "),
            "text": "report: it wrote runner-hold:vm -- load above nproc",
        },
    )
    check(
        "control: a hold token quoted mid-sentence holds nothing",
        W.hold_tokens(quoted_hold[0]["text"]),
        [],
    )
    check(
        "a hold token opening the text still holds",
        [t for t, _c, _r in W.hold_tokens("(d778be9d) runner-hold:vm -- load above nproc")],
        ["vm"],
    )
    note = ({**runner("vm", "11", 1), "text": "fleet", "lastnote": "runner:vm agent a1"},)
    check(
        "a token in the last note staffs the target",
        by_target(live_cap(tmp, items=note))["vm"],
        (2, "staffed"),
    )
    ranked = (note[0], {**runner("vm", "16", 1), "text": "runner:vm the fleet"})
    check(
        "an item carrying the token in its own text is named first",
        [t["note"] for t in live_cap(tmp, items=ranked)["targets"] if t["target"] == "vm"],
        ["#16"],
    )
    leased_hold = {
        **runner("prod", "17", 1, hold="after the edge release"),
        "basetext": "runner-hold:prod -- after the edge release",
        "text": "runner-hold:prod -- after the edge release  auto-lease: named by live task a1",
    }
    check(
        "a hold's reason is its own text, without the appended lease note",
        [
            t["note"]
            for t in live_cap(tmp, items=(leased_hold,))["targets"]
            if t["target"] == "prod"
        ],
        ["#17: after the edge release"],
    )
    peer = ({**runner("vm", "11", 1), "owner": "ffffffff-peer"}, runner("bench", "12", 5))
    check(
        "control: a peer's runner item staffs nothing", staff_order(live_cap(tmp, items=peer)), True
    )
    # Holds: fresh holds, expired holds.
    fresh = (runner("vm", "13", 10, state=" ", hold="load above nproc"), runner("bench", "12", 5))
    check("a fresh hold orders nothing", staff_order(live_cap(tmp, items=fresh)), False)
    check(
        "the hold's reason is carried",
        by_target(live_cap(tmp, items=fresh))["vm"],
        (2, "held"),
    )
    expired = (
        runner("vm", "13", W.HOLD_MAX_MIN + 10, state=" ", hold="load above nproc"),
        runner("bench", "12", 5),
    )
    check("an expired hold orders STAFF again", staff_order(live_cap(tmp, items=expired)), True)
    bare = (
        {**runner("vm", "13", 10, state=" "), "text": "runner-hold:vm"},
        runner("bench", "12", 5),
    )
    check(
        "control: a hold with no reason holds nothing", staff_order(live_cap(tmp, items=bare)), True
    )
    # A target whose every startable box is pushed-head only is not startable.
    pushed = LIVE_SURVEY.replace("| LIVE-VM | none |", "| LIVE-VM | pushed-head |").replace(
        "| LIVE-VM | verified-vmcheck |", "| LIVE-VM | pushed-head |"
    )
    only_bench = (runner("bench", "12", 5),)
    check(
        "a pushed-head-only target orders nothing",
        staff_order(live_cap(tmp, items=only_bench, text=pushed)),
        False,
    )
    ticked = live_cap(tmp, items=only_bench, done=("f1f1f1f1", "f2f2f2f2"))
    check("a ticked box is not startable", by_target(ticked)["vm"], (0, "unstaffed"))
    # The `## Staffing` table, when present, gives the startable counts; staffing still comes from the items.
    table = LIVE_SURVEY.replace(
        "## 1. Plan tables",
        "## Staffing\n\n| target | startable | runner item or hold reason |\n|---|---|---|\n"
        "| LIVE-BENCH | 0 | #12 |\n| VM fleet | 7 | none |\n| hostinger | 3 | none |\n| production | 4 | held |\n\n"
        "## 1. Plan tables",
    )
    check(
        "the Staffing table decides the counts",
        by_target(live_cap(tmp, items=(runner("hostinger", "14", 5),), text=table)),
        {
            "bench": (0, "unstaffed"),
            "hostinger": (3, "staffed"),
            "vm": (7, "unstaffed"),
            "prod": (4, "unstaffed"),
        },
    )
    # The mutants: each rule removed makes its case fail.
    with Mutant("startable_for", lambda _t, _n, _v: True):
        check(
            "mutant: without the needs rule a pushed-head-only target orders",
            staff_order(live_cap(tmp, items=only_bench, text=pushed)),
            True,
        )
    with Mutant("runner_status", lambda *_a, **_k: {}):
        check(
            "mutant: without the runner tokens a staffed target orders",
            staff_order(live_cap(tmp, items=staffed, live_ids={"agent-vm"})),
            True,
        )
    with Mutant("HOLD_MAX_MIN", 10**9):
        check(
            "mutant: without the hold expiry an expired hold still holds",
            staff_order(live_cap(tmp, items=expired)),
            False,
        )
    with Mutant("unstaffed", lambda _cap: []):
        check(
            "mutant: without the STAFF step an unstaffed target asks for a new survey",
            W.assess(False, OPEN, live_cap(tmp))[0],
            "due",
        )


BOTH = ("e9e9e9e9", "e8e8e8e8")


def held_cases(tmp):
    staffed = (runner("vm", "11", 1), runner("bench", "12", 1))
    half = live_cap(tmp, items=staffed, done=("e9e9e9e9",), opened=("e8e8e8e8",))
    check("an open BOX: blocker keeps the cluster held", "CL-D" in held_free(half), False)
    closed = live_cap(tmp, items=staffed, done=BOTH)
    check("closed BOX: blockers free the cluster", "CL-D" in held_free(closed), True)
    freed = [c for c in closed["free"] if c["id"] == "CL-D"]
    check(
        "the freed cluster carries its own sigs and names the closed blockers",
        (freed[0]["sigs"], freed[0]["head"].startswith("(blocker e9e9e9e9 e8e8e8e8 closed)")),
        (["d1d1d1d1"], True),
    )
    check(
        "the BOX: tokens decide, so the commit sha beside them is not read as a blocker",
        freed[0]["unblocked"],
        list(BOTH),
    )
    check(
        "control: an unknown BOX: blocker keeps the cluster held though the other closed",
        "CL-D" in held_free(live_cap(tmp, items=staffed, done=("e9e9e9e9",))),
        False,
    )
    check("a freed held cluster is refilled", W.assess(False, OPEN, closed), ("refill", ""))
    check(
        "a bare blocker sig that closed frees its cluster",
        "CL-E" in held_free(live_cap(tmp, items=staffed, done=("0e0e0e0e",))),
        True,
    )
    check(
        "control: a bare token no plan knows keeps the cluster held",
        "CL-E" in held_free(live_cap(tmp, items=staffed)),
        False,
    )
    named = {"id": "15", "state": ">", "owner": ME, "text": "d1d1d1d1", "worker": LIVE}
    check(
        "control: a held cluster an item already names stays off the free list",
        "CL-D" in held_free(live_cap(tmp, items=(*staffed, named), done=BOTH)),
        False,
    )
    with Mutant("unblocked", lambda *_a, **_k: []):
        check(
            "mutant: without the blocker re-check closed blockers leave the cluster held",
            "CL-D" in held_free(live_cap(tmp, items=staffed, done=BOTH)),
            False,
        )
    with Mutant("blocker_open", lambda _blockers, _opened: False):
        check(
            "mutant: without the open-blocker clause an open blocker frees the cluster",
            "CL-D"
            in held_free(live_cap(tmp, items=staffed, done=("e9e9e9e9",), opened=("e8e8e8e8",))),
            True,
        )


def live_segment_cases(tmp):
    del VM_ASKED[:], WHOLE_TIER_ASKED[:]
    fired = run_segment(tmp, [LEASED_LA], text=LIVE_SURVEY)
    # PLAN-proof-tree D2: hostinger's verified-vmcheck row is judged by the push guard's per-phase reader, never the whole-tier one (control: the old whole-tier lambda leaves VM_ASKED empty).
    check(
        "the segment asks VM-CHECK:verified through the push-charged per-phase reader",
        (len(VM_ASKED), len(WHOLE_TIER_ASKED)),
        (1, 0),
    )
    check("unstaffed live targets no longer fire the cadence key", fired, [])
    fired = run_segment(tmp, [LEASED_LA], text=LIVE_SURVEY, key=READY)
    check(
        "the segment renders the unstaffed targets under ready-unstaffed",
        [(k, "STAFF READY WORK: 0 cluster(s) and 2 live target(s)" in t) for k, t in fired],
        [(READY, True)],
    )
    check(
        "the latch subject is the two targets",
        SUBJECTS.get(READY),
        (["target:%s" % t for t in W.staffing_subject(live_cap(tmp))["targets"]], 30),
    )
    check(
        "the order names both exits, the runner item and the hold with its until clause",
        "`runner:<target>`" in fired[0][1]
        and "`runner-hold:<target> until:<clause>[,<clause>] -- <reason>`" in fired[0][1],
        True,
    )
    for label, settings, want in (
        ("off with no pause note", cfg("off"), [READY]),
        ("a pause", cfg("off", "pause: an operator restart"), []),
    ):
        check(
            "unstaffed targets, effort %s" % label,
            [
                k
                for k, _t in run_segment(
                    tmp, [LEASED_LA], text=LIVE_SURVEY, key=READY, extra={"_cfg": settings}
                )
            ],
            want,
        )
    # The two exits: a runner item staffs its target, and a hold with a checkable reason holds it.
    targets = W.staffing_subject(live_cap(tmp))["targets"]
    run_segment(tmp, [LEASED_LA, runner(targets[0], "20", 1)], text=LIVE_SURVEY, key=READY)
    check(
        "a runner item takes its target out of the subject",
        SUBJECTS.get(READY, ([], 0))[0],
        ["target:%s" % t for t in targets[1:]],
    )
    check("no read failure is noted", "writers-now-due" in wl_checks.READ_FAILURES, False)


def old_named_sigs(items, session, *_a, **_k):
    """The staffing rule before operator ruling #48709b8c (F1): any 8-hex token of an open, deferred or leased item of this session, with no worker test."""
    out: set = set()
    for rec in items or ():
        if rec.get("state") in (" ", "?", ">") and W.C.owned_by_me(rec.get("owner"), session):
            for k in ("text", "lastnote", "lease_note"):
                out.update(W.SIG_TOKEN_RE.findall(str(rec.get(k) or "")))
    return out


def staffing_source_cases(tmp):
    """Operator ruling #48709b8c (F1): a cluster is staffed only by a `[>]` item leased to a live agent or by an IN-FLIGHT lease binding. Three stale notes of 2026-12-03 (#992e3ad0, #e1ebd1c7, #51edd9b7) named the sigs of 7 clusters and kept the FLOOR check `ready-unstaffed` silent."""
    check(
        "an open unleased note naming a cluster's sig no longer staffs it",
        "CL-A" in free_ids(cap(tmp, items=(LEASED_B, OPEN_A2))),
        True,
    )
    check(
        "a deferred note naming a cluster's sig does not staff it",
        "CL-A" in free_ids(cap(tmp, items=(LEASED_B, {**OPEN_A2, "state": "?"}))),
        True,
    )
    for label, worker in (
        ("a shell", SHELL),
        ("lead", "lead"),
        ("a land placeholder", "land:d778be9d-1"),
        ("a gone agent", "a999999999999999f"),
        ("nobody", ""),
    ):
        check(
            "an item leased to %s does not staff its cluster" % label,
            "CL-B" in free_ids(cap(tmp, items=({**LEASED_B, "worker": worker},))),
            True,
        )
    check(
        "control: an item leased to a live agent staffs its cluster",
        "CL-B" in free_ids(cap(tmp, items=(LEASED_B,))),
        False,
    )
    check(
        "control: an item leased to a live agent staffs through its lease note",
        "CL-A"
        in free_ids(
            cap(
                tmp,
                items=(
                    {
                        "id": "5",
                        "state": ">",
                        "owner": ME,
                        "worker": LIVE,
                        "text": "w",
                        "lease_note": "a1a1a1a1",
                    },
                ),
            )
        ),
        False,
    )
    check(
        "control: a lease binding staffs its cluster with no item at all",
        free_ids(cap(tmp, items=(), bound=lambda: {"b1b1b1b1"})),
        ["CL-A"],
    )
    check(
        "control: a binding on another sig staffs nothing here",
        free_ids(cap(tmp, items=(), bound=lambda: {"0e0e0e0e"})),
        ["CL-A", "CL-B"],
    )
    with Mutant("named_sigs", old_named_sigs):
        check(
            "mutant: the old rule lets the open note staff CL-A",
            "CL-A" in free_ids(cap(tmp, items=(LEASED_B, OPEN_A2))),
            False,
        )

    # A failed read staffs nothing through its source and says so: the cluster is offered, never hidden.
    def boom():
        raise RuntimeError("no roster")

    got = cap(tmp, items=(LEASED_B,), agents=boom)
    check("an agent read that raises leaves the cluster free", "CL-B" in free_ids(got), True)
    check(
        "and names the error",
        got.get("staffing_error"),
        "agents: RuntimeError: no roster",
    )
    got = cap(tmp, items=(), bound=boom)
    check(
        "a binding read that raises names the error",
        got.get("staffing_error"),
        "bound: RuntimeError: no roster",
    )
    check("control: clean reads name no error", "staffing_error" in cap(tmp), False)

    # The default readers: `capacity` asks `live_agent_ids` with its `live_ids`, and `bound_sigs` with its items.
    asked: list = []
    rows = plant(tmp)
    with (
        Mutant(
            "live_agent_ids",
            lambda _root, _session, ids: cast("Any", asked.append)(set(ids)) or {LIVE},
        ),
        Mutant("bound_sigs", lambda _root, items: cast("Any", asked.append)(len(items)) or set()),
    ):
        got = W.capacity(
            rows,
            ME,
            tmp,
            [LEASED_B],
            2,
            lambda: {"c1c1c1c1"},
            now=NOW,
            sig_now=lambda: None,
            mem_gb=lambda: None,
            live_ids={LIVE, SHELL},
            ready=list,
            verdict=lambda: {"verdict": "build"},
        )
    check("the default readers are asked with live_ids and the items", asked, [{LIVE, SHELL}, 1])
    check("and the live agent's item staffs", free_ids(got), ["CL-A"])

    # `live_agent_ids` keeps the ids with a subagent meta of the session.
    roster: Any = importlib.import_module("wl_roster")
    saved = (roster.session_subagents_dir, roster.load_metas)
    try:
        roster.session_subagents_dir = lambda _cwd, _sid: pathlib.Path(tmp)
        roster.load_metas = lambda _d: {LIVE: {"type": "general-purpose"}, "aother": {}}
        check(
            "live_agent_ids keeps only the live ids with an agent meta",
            W.live_agent_ids(tmp, ME, {LIVE, SHELL, "lead", "queue"}),
            {LIVE},
        )
        check("no live id, no agent", W.live_agent_ids(tmp, ME, ()), set())
        roster.session_subagents_dir = lambda _cwd, _sid: None
        roster.load_metas = saved[1]
        check(
            "an unlocatable subagents directory gives no agent",
            W.live_agent_ids(tmp, ME, {LIVE}),
            set(),
        )
    finally:
        roster.session_subagents_dir, roster.load_metas = saved

    # `bound_sigs` keeps the IN-FLIGHT rows only: a landed box waits for its tick, not a writer.
    audit: Any = importlib.import_module("wl_boxaudit")
    _items_seen: list = []
    saved_b = audit.bindings
    try:
        audit.bindings = lambda _root, items=(): (
            cast("Any", _items_seen.append)(items)
            or {
                ("p.md", "b1b1b1b1"): {"state": audit.IN_FLIGHT, "sig": "b1b1b1b1"},
                ("p.md", "a1a1a1a1"): {"state": audit.LANDED_AWAITING_TICK, "sig": "a1a1a1a1"},
                ("p.md", "a2a2a2a2"): {"state": audit.JUDGED_PARTIAL, "sig": "a2a2a2a2"},
            }
        )
        check("bound_sigs keeps the IN-FLIGHT rows", W.bound_sigs(tmp, [LEASED_B]), {"b1b1b1b1"})
        check("and hands the items to the binding reader", _items_seen, [[LEASED_B]])
    finally:
        audit.bindings = saved_b

    # End to end: the FLOOR check fires over the cluster only a note names, and the old rule silenced it.
    fired = run_segment(tmp, [LEASED_B, OPEN_A2], key=READY)
    check(
        "the segment orders CL-A staffed though an open note names its sigs",
        [("  - CL-A a1a1a1a1 a2a2a2a2" in t) for _k, t in fired],
        [True],
    )
    with Mutant("named_sigs", old_named_sigs):
        check(
            "mutant: under the old rule the note silences ready-unstaffed",
            run_segment(tmp, [LEASED_B, OPEN_A2], key=READY),
            [],
        )


# Round b6238525 (2026-12-06T04:15Z): eight boxes ready by wl_boxready sat in section 1 as `CODE (HELD, judged)` with a reason, and `missed_ready` still named each as a READY cluster to staff. A settled class under the box's own plan heading keeps it out; a box the survey dropped altogether is still named (the 2026-12-02 case `missed_ready` exists for).
SETTLED_SURVEY = """# survey

## 1. Boxes per plan (table order)

### PLAN-held.md

| sig8 | box | group | needs | evidence |
|---|---|---|---|---|
| 6e6e5335 | NC6 [writer] contingency | CODE (HELD, judged) | none | judged:6-conditional: judged HELD |
| 4fc47cd5 | WL21 [writer] tooling | CODE (LANDED-UNTICKED local) | none | 5-binding |
| 7a7a7a7a | X1 [writer] ruled | CODE (CLOSED-BY-RULING) | none | ruling |
| 8b8b8b8b | X2 [writer] leased | CODE (IN-LEASE) | none | lease |
| 9c9c9c9c | X3 [writer] lead | CODE (CODE-LEAD) | none | x |

### PLAN-other.md

| sig8 | box | group | needs | evidence |
|---|---|---|---|---|
| 1d1d1d1d | O1 [writer] other | CODE (HELD, judged) | none | judged HELD |

## 4. CODE boxes clustered by shared files

### Startable now

- **CL-Z (sonnet)**: PLAN-held.md Z1 0f0f0f0f. Files: z.py.
"""


def settled_ready_cases(tmp):
    rb = wl_boxready.ReadyBox
    ready = [
        rb("agent/plans/PLAN-held.md", "6e6e5335", "NC6", "t", ()),
        rb("agent/plans/PLAN-held.md", "4fc47cd5", "WL21", "t", ()),
        rb("agent/plans/PLAN-held.md", "7a7a7a7a", "X1", "t", ()),
        rb("agent/plans/PLAN-held.md", "8b8b8b8b", "X2", "t", ()),
        rb("agent/plans/PLAN-held.md", "9c9c9c9c", "X3", "t", ()),
        rb("agent/plans/PLAN-held.md", "2e2e2e2e", "D1", "t", ()),
        # The same sig held under ANOTHER plan's heading does not hold this plan's box.
        rb("agent/plans/PLAN-held.md", "1d1d1d1d", "H9", "t", ()),
    ]
    facts = W.capacity(
        plant(tmp, text=SETTLED_SURVEY),
        ME,
        tmp,
        [],
        2,
        set,
        now=NOW,
        sig_now=lambda: None,
        mem_gb=lambda: None,
        agents=set,
        bound=set,
        ready=lambda: ready,
        verdict=lambda: {"verdict": "build"},
    )
    missed = [c for c in facts["free"] if c.get("ready")]
    sigs = sorted(s for c in missed for s in c["sigs"])
    check(
        "a judged HELD, landed-unticked, ruled or leased box is not ordered staffed",
        [s for s in sigs if s in ("6e6e5335", "4fc47cd5", "7a7a7a7a", "8b8b8b8b")],
        [],
    )
    check(
        "a ready box the survey dropped, a CODE-LEAD row and a sig held only under another plan stay named",
        sigs,
        ["1d1d1d1d", "2e2e2e2e", "9c9c9c9c"],
    )
    classes: dict = getattr(W, "survey_classes", lambda _t: {})(SETTLED_SURVEY)
    check(
        "the section 1 classes are read per plan heading",
        (
            classes.get(("PLAN-held.md", "6e6e5335")),
            classes.get(("PLAN-other.md", "1d1d1d1d")),
            classes.get(("PLAN-held.md", "1d1d1d1d")),
        ),
        ("HELD", "HELD", None),
    )


# Red-area steering (operator ruling ASKED:2026-12-09T13:53Z, item #98a26e6f): three free clusters, one under a package, one under a gate's input, one outside both.
STEER_SURVEY = """# survey

## 1. Plan tables

| sig8 | box | group | needs | evidence |
|---|---|---|---|---|
| 51515151 | P1 [writer] cli | CODE | none | x |
| 52525252 | Q1 [writer] www | CODE | none | x |
| 53535353 | G1 [writer] gate input | CODE | none | x |

## 4. CODE boxes clustered by shared files

### Startable now

- **CL-P (sonnet)**: plan-p P1 51515151. Files: packages/cli/src/x.ts.
- **CL-Q (sonnet)**: plan-q Q1 52525252. Files: packages/www/src/y.ts.
- **CL-G (sonnet)**: plan-g G1 53535353. Files: scripts/gen/foo.ts.
"""


def red(open_delta, repairs=(), inputs=None, briefs=None):
    """The `red` facts `capacity` reads: the green marker's open rows, the queued repairs, the gate input predicates and the repair briefs."""
    return lambda: {
        "open_delta": dict(open_delta),
        "repairs": set(repairs),
        "inputs": dict(inputs or {}),
        "briefs": dict(briefs or {}),
    }


def steered(tmp, red_facts, items=(), **kw):
    # The pipeline verdict reads the real queue, marker and disk; a case that does not test it gets a fixed `build` (PLAN-lease-backlog.md LB3).
    kw.setdefault("verdict", lambda: {"verdict": "build"})
    return W.capacity(
        plant(tmp, text=STEER_SURVEY),
        ME,
        tmp,
        list(items),
        2,
        set,
        now=NOW,
        sig_now=lambda: None,
        mem_gb=lambda: None,
        agents=set,
        bound=set,
        ready=list,
        red=red_facts,
        **kw,
    )


def red_area_cases(tmp):
    cli = {"check:cli-unit": "pkg:packages/cli"}
    brief = {
        "pkg:packages/cli": {
            "path": "/c/rediacc-land-briefs/pkg-packages-cli.md",
            "files": ["packages/cli/src/x.ts"],
        }
    }
    facts = steered(tmp, red(cli, briefs=brief))
    check(
        "a cluster under an open red package is not offered; the others are, and the area's repair joins them",
        free_ids(facts),
        ["CL-Q", "CL-G", "REPAIR-pkg-packages-cli"],
    )
    check(
        "the steered cluster names its area",
        facts.get("red_steered"),
        [{"id": "CL-P", "area": "pkg:packages/cli"}],
    )
    repair = facts["free"][-1]
    check(
        "the repair cluster names its area, its gate and its brief",
        (repair.get("repair"), repair["sigs"], repair["files"]),
        ("pkg:packages/cli", [], "packages/cli/src/x.ts"),
    )
    check(
        "its head names the trailer and the brief",
        (
            "Land-Repair: pkg:packages/cli" in repair["head"],
            "pkg-packages-cli.md" in repair["head"],
        ),
        (True, True),
    )
    order = W.staffing_order(facts, "d778be9d")
    check("the staffing order names the repair cluster", "REPAIR-pkg-packages-cli" in order, True)
    # Control: no open area steers nothing and adds no repair.
    check(
        "a green marker steers nothing", free_ids(steered(tmp, red({}))), ["CL-P", "CL-Q", "CL-G"]
    )
    # A gate input: the area's family name is no path, the gate's declared inputs are.
    gate = {"check:ci-foo": "family:ci-foo"}
    facts = steered(tmp, red(gate, inputs={"check:ci-foo": lambda p: p.startswith("scripts/gen/")}))
    check(
        "a cluster changing an input of an open gate is not offered",
        free_ids(facts),
        ["CL-P", "CL-Q", "REPAIR-family-ci-foo"],
    )
    # A queued repair, or an item naming the area, staffs the repair: no second one is ordered, and the cluster stays steered.
    check(
        "a queued repair entry orders no repair cluster",
        free_ids(steered(tmp, red(cli, repairs=("pkg:packages/cli",)))),
        ["CL-Q", "CL-G"],
    )
    check(
        "a queued `all` repair orders none either",
        free_ids(steered(tmp, red(cli, repairs=("all",)))),
        ["CL-Q", "CL-G"],
    )
    item = {
        "id": "9",
        "state": " ",
        "owner": "ffffffff-peer",
        "text": "repair pkg:packages/cli after lease 1200",
    }
    check(
        "an open item naming the area orders no repair cluster",
        free_ids(steered(tmp, red(cli), items=[item])),
        ["CL-Q", "CL-G"],
    )
    closed = {**item, "state": "x"}
    check(
        "a closed item naming the area does not staff it",
        free_ids(steered(tmp, red(cli), items=[closed]))[-1],
        "REPAIR-pkg-packages-cli",
    )
    # A record-state gate holds no lease at the land, so it steers no cluster either.
    record = {"check:ci-review-resolutions": "pkg:packages/cli"}
    check(
        "a record-state gate steers nothing",
        free_ids(steered(tmp, red(record))),
        ["CL-P", "CL-Q", "CL-G"],
    )

    def boom():
        raise RuntimeError("no git common dir")

    facts = steered(tmp, boom)
    check(
        "a red read that raises steers nothing and is named",
        (free_ids(facts), "red: RuntimeError" in (facts.get("steer_error") or "")),
        (["CL-P", "CL-Q", "CL-G"], True),
    )
    # The real reader (`red=None`): a green marker and a repair brief under a git common dir, written as the land writes them.
    repo = pathlib.Path(tmp) / "repo"
    subprocess.run(["git", "init", "-q", str(repo)], check=True)
    ld = W._land_delta()
    marker = ld.Marker(open_delta={"check:cli-unit": "pkg:packages/cli"})
    (repo / ".git" / "rediacc-land-green.json").write_text(ld.render_marker(marker))
    briefs = repo / ".git" / "rediacc-land-briefs"
    briefs.mkdir()
    (briefs / "pkg-packages-cli.md").write_text(
        "repair brief: area pkg:packages/cli\nfiles: packages/cli/src/x.ts\n"
    )
    facts = W.capacity(
        plant(tmp, text=STEER_SURVEY),
        ME,
        repo,
        [],
        2,
        set,
        now=NOW,
        sig_now=lambda: None,
        mem_gb=lambda: None,
        agents=set,
        bound=set,
        ready=list,
        # This case tests the red-area steering's real readers; the planted open area would also make the real pipeline verdict `repair` (PLAN-lease-backlog.md LB3), which `verdict_cases` covers.
        verdict=lambda: {"verdict": "build"},
    )
    check(
        "the land's own marker and brief readers steer the cluster and name the repair",
        (free_ids(facts), facts["free"][-1]["files"], "red:" in (facts.get("steer_error") or "")),
        (["CL-Q", "CL-G", "REPAIR-pkg-packages-cli"], "packages/cli/src/x.ts", False),
    )


def snapshot(tmp, leases, age_s=0):
    """A lease snapshot under `tmp`, written as `lease_snapshot.write` writes it: `{lease id: row}` with `changed`, `dirty`, `status` and `hold`."""
    import json
    import time

    path = pathlib.Path(tmp) / ".ci" / "cache" / "leases-snapshot.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = {
        lid: {
            "changed": list(changed),
            "dirty": [],
            "status": status,
            "hold": None,
            "owner": "d778be9d",
        }
        for lid, (changed, status) in leases.items()
    }
    path.write_text(json.dumps({"version": 1, "written_at": time.time() - age_s, "leases": rows}))


def overlap_cases(tmp):
    """File-overlap steering (operator ruling ASKED:2026-12-09T13:53Z, item #98a26e6f): a cluster whose files an unlanded lease already changed is not offered."""
    root = pathlib.Path(tmp) / "ov"
    root.mkdir()
    snapshot(
        root,
        {
            "d778be9d-1": (["packages/cli/src/x.ts"], "idle"),
            "d778be9d-2": (["other/z.py"], "writing"),
        },
    )
    facts = steered(root, red({}), overlap=None)
    check("a cluster an unlanded lease changed is not offered", free_ids(facts), ["CL-Q", "CL-G"])
    check(
        "the steered cluster names the lease and the shared path",
        [
            (row["id"], "d778be9d-1" in row["leases"], "packages/cli/src/x.ts" in row["leases"])
            for row in facts.get("overlap_steered") or ()
        ],
        [("CL-P", True, True)],
    )
    # A lease still being written that shares a path steers it too.
    snapshot(root, {"d778be9d-3": (["scripts/gen/foo.ts"], "writing")})
    check(
        "a lease still being written steers the cluster",
        free_ids(steered(root, red({}), overlap=None)),
        ["CL-P", "CL-Q"],
    )
    # Control: no unlanded overlap, every cluster is offered.
    snapshot(root, {"d778be9d-4": (["unrelated/a.py"], "idle")})
    check(
        "no unlanded overlap offers every cluster",
        free_ids(steered(root, red({}), overlap=None)),
        ["CL-P", "CL-Q", "CL-G"],
    )
    # A stale or missing snapshot steers nothing and is named.
    snapshot(root, {"d778be9d-1": (["packages/cli/src/x.ts"], "idle")}, age_s=3600)
    facts = steered(root, red({}), overlap=None)
    check(
        "a stale snapshot steers nothing and is named",
        (free_ids(facts), "overlap:" in (facts.get("steer_error") or "")),
        (["CL-P", "CL-Q", "CL-G"], True),
    )
    # Injected: the overlap reader's verdict is applied as given.
    facts = steered(
        tmp, red({}), overlap=lambda _clusters: {"CL-Q": "lease x shares packages/www/src/y.ts"}
    )
    check("an injected overlap verdict steers its cluster", free_ids(facts), ["CL-P", "CL-G"])


def plan_file(root, name, owns, concurrency="parallel -- disjoint writers"):
    """A plan header under `root/agent/plans` with the two fields `wl_planconc.plan_x` reads."""
    path = pathlib.Path(root) / "agent" / "plans" / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        "# PLAN: %s\n\nStatus: approved\nConcurrency: %s\nOwns: %s\n\n## Boxes\n"
        % (name, concurrency, owns),
        encoding="utf-8",
    )


def plan_cases(tmp):
    """Plan-concurrency steering (worklist item #5fdb441a): a cluster `block_plan_concurrency` would refuse on a live plan's Owns or mutex is not offered."""
    import wl_planconc as X

    plan_file(tmp, "PLAN-live.md", "packages/cli/**")
    plan_file(tmp, "PLAN-mutex.md", "scripts/gen/**", "exclusive -- one generator writer")

    def live(**plans):
        return lambda: X.LivePlans({k.replace("_", "-") + ".md": v for k, v in plans.items()})

    facts = steered(tmp, red({}), plans_live=live(PLAN_live=["writer a1 (general-purpose)"]))
    check(
        "a cluster overlapping a live plan's Owns is not offered", free_ids(facts), ["CL-Q", "CL-G"]
    )
    check(
        "the steered cluster names the refusal",
        [
            (row["id"], row["plans"].startswith("overlap:"))
            for row in facts.get("plan_steered") or ()
        ],
        [("CL-P", True)],
    )
    check(
        "a live exclusive plan steers the cluster under its Owns",
        free_ids(steered(tmp, red({}), plans_live=live(PLAN_mutex=["lease #ab12cd34 worker:w"]))),
        ["CL-P", "CL-Q"],
    )
    # Control: no live plan, every cluster is offered.
    check(
        "no live plan offers every cluster",
        free_ids(steered(tmp, red({}), plans_live=live())),
        ["CL-P", "CL-Q", "CL-G"],
    )

    def boom():
        raise RuntimeError("roster blind")

    facts = steered(tmp, red({}), plans_live=boom)
    check(
        "a live-plan read that raises steers nothing and is named",
        (free_ids(facts), "plans: RuntimeError: roster blind" in (facts.get("steer_error") or "")),
        (["CL-P", "CL-Q", "CL-G"], True),
    )


def backpressure_cases(tmp):
    """Set-aside back-pressure (PLAN-land-queue-speed.md LS6): at SETASIDE_BACKPRESSURE set-aside leases a step can move, no code cluster is offered."""
    facts = steered(tmp, red({}), setaside=lambda: W.SETASIDE_BACKPRESSURE + 5)
    check("twenty-five set-aside leases offer no code cluster", free_ids(facts), [])
    check(
        "each held-back cluster is named with the count",
        [(row["id"], row["setaside"]) for row in facts.get("backpressure_steered") or ()],
        [("CL-P", 25), ("CL-Q", 25), ("CL-G", 25)],
    )
    # Control: below the threshold every cluster is offered and nothing is named.
    facts = steered(tmp, red({}), setaside=lambda: W.SETASIDE_BACKPRESSURE - 1)
    check(
        "nineteen set-aside leases offer every cluster",
        (free_ids(facts), facts.get("backpressure_steered"), facts.get("setaside")),
        (["CL-P", "CL-Q", "CL-G"], None, 19),
    )

    def blind():
        raise RuntimeError("queue unreadable")

    facts = steered(tmp, red({}), setaside=blind)
    check(
        "a set-aside read that raises steers nothing and is named",
        (free_ids(facts), "setaside: RuntimeError" in (facts.get("steer_error") or "")),
        (["CL-P", "CL-Q", "CL-G"], True),
    )


def verdict_cases(tmp):
    """Pipeline verdict steering (PLAN-lease-backlog.md LB3): under repair or drain no code cluster is offered."""
    for v in ("drain", "repair"):
        facts = steered(
            tmp, red({}), setaside=lambda: 0, verdict=lambda v=v: {"verdict": v, "reasons": ["why"]}
        )
        check("a %s verdict offers no code cluster" % v, free_ids(facts), [])
        check(
            "each cluster held back by the %s verdict is named" % v,
            [(row["id"], row["verdict"]) for row in facts.get("verdict_steered") or ()],
            [("CL-P", v), ("CL-Q", v), ("CL-G", v)],
        )
    # Control: build and unknown offer every cluster and name nothing.
    for v in ("build", "unknown"):
        facts = steered(tmp, red({}), setaside=lambda: 0, verdict=lambda v=v: {"verdict": v})
        check(
            "a %s verdict offers every cluster" % v,
            (free_ids(facts), facts.get("verdict_steered"), facts["pipeline"]["verdict"]),
            (["CL-P", "CL-Q", "CL-G"], None, v),
        )

    def blind():
        raise RuntimeError("pipeline unreadable")

    facts = steered(tmp, red({}), setaside=lambda: 0, verdict=blind)
    check(
        "a verdict read that raises holds the code clusters and is named (review ec112409.1)",
        (free_ids(facts), "verdict: RuntimeError" in (facts.get("steer_error") or "")),
        ([], True),
    )


def main():
    parse_cases()
    for group in (
        red_area_cases,
        overlap_cases,
        plan_cases,
        backpressure_cases,
        verdict_cases,
        settled_ready_cases,
        staffing_source_cases,
        staffing_cases,
        drill_cases,
        held_cases,
        live_segment_cases,
        shared_sig_cases,
        refill_cases,
        refresh_cases,
        clock_cases,
        segment_cases,
        producing_segment_cases,
        review_cases,
        prefix_cases,
    ):
        with tempfile.TemporaryDirectory() as tmp:
            group(tmp)
    if FAILURES:
        print("FAILURES: %d" % len(FAILURES))
        for f in FAILURES:
            print("  " + f)
        return 1
    print("%d case(s) passed; FAILURES: 0" % CASES[0])
    return 0


if __name__ == "__main__":
    # The judge caches under `$TMPDIR/claude-worklist/`; a standalone suite deletes what it created.
    atexit.register(
        shutil.rmtree,
        os.path.join(os.environ.get("TMPDIR", "/tmp"), "claude-worklist"),
        ignore_errors=True,
    )
    sys.exit(main())
