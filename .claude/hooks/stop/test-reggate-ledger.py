#!/usr/bin/env python3
"""Controls for the reggate effort-cap ledger's ERROR paths.

WHY THIS FILE EXISTS. The cap (operator ruling 2026-09-05T01:55Z) is an escape hatch from a blocking gate, so the question that matters is not "does it fire?" but "what happens when its own machinery breaks?" Every error path here has one correct direction -- FAIL STRICT -- and a silent flip to the lax direction is invisible from the outside: a demand that vanishes looks exactly
like a demand that was never raised.

Three paths shipped with error handling and no test, which is what this fixes:

  read_ledger   OSError    -> ([], True), NOT ([], False)
  debt_due      bad `at`   -> due, so corruption cannot hold a debt open
  the cap       any raise  -> falls through to the normal block

The debt-collection half (agent/plans/PLAN-reggate-debt-collection.md) adds the due rule, the cap on the cap, materialization, discharge and retire, each planted first and paired with its control.

Each assertion is PAIRED with a control proving the opposite input produces the opposite answer. Without the pair, a function hard-coded to return the strict answer would pass every strict assertion while having stopped working.
"""

import contextlib
import datetime
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import wl_core as C
import wl_epic as E
import wl_reggate as R
import wl_store as S
import worklist_messages as M


class Tally:
    count = 0
    fails = 0


def check(label, got, want):
    Tally.count += 1
    if got == want:
        print("ok    %s" % label)
    else:
        Tally.fails += 1
        print("FAIL  %s (got %r, want %r)" % (label, got, want), file=sys.stderr)


# --- 1. read_ledger: an unreadable ledger must be REPORTED, never read as empty
with tempfile.TemporaryDirectory() as td:
    root = pathlib.Path(td)
    br = "err-paths"
    R.append_ledger(br, {"kind": "charge", "sig": "a", "why": "proven"}, root=root)

    # A directory where the ledger file should be: read_text raises OSError.
    p = R.debt_path(br, root)
    p.unlink()
    p.mkdir()
    _recs, forgot = R.read_ledger(br, root)
    check("OSError on the ledger sets forgot=True", forgot, True)
    p.rmdir()

    # CONTROL: the very same call on a READABLE ledger must say forgot=False.
    # Without this, a read_ledger hard-wired to `return [], True` would satisfy the assertion above while having stopped reading anything at all.
    R.append_ledger(br, {"kind": "charge", "sig": "b", "why": "proven"}, root=root)
    recs, forgot = R.read_ledger(br, root)
    check("CONTROL: a readable ledger reports forgot=False", forgot, False)
    check("CONTROL: and it actually returns the record", len(recs), 1)

    # A corrupt LINE is a different path from an unreadable FILE: the file opens, one line fails to parse, and the rest must survive rather than the whole ledger being discarded.
    with p.open("a", encoding="utf-8") as f:
        f.write("{not json\n")
    recs, forgot = R.read_ledger(br, root)
    check("a corrupt line sets forgot=True", forgot, True)
    check("...and the VALID records still survive it", len(recs), 1)


# --- 2. budget_state: forgot must NOT be laundered into a usable budget
with tempfile.TemporaryDirectory() as td:
    root = pathlib.Path(td)
    br = "forgot-path"
    for i in range(R.REGGATE_CAP):
        R.charge(br, "s%d" % i, "proven", root=root)
    _c, remaining, _d, forgot = R.budget_state(br, root, live=br)
    check("a full budget reports remaining=0", remaining, 0)
    check("...with forgot=False, so the cap MAY fire", forgot, False)

    with R.debt_path(br, root).open("a", encoding="utf-8") as f:
        f.write("{not json\n")
    _c, _r, _d, forgot = R.budget_state(br, root, live=br)
    # THE LOAD-BEARING ONE. wl_checks gates the cap on `not forgot`, because an unreadable ledger folds to a FRESH budget -- the most permissive answer possible. Reporting forgot is what stops the cap firing on a fiction.
    check("a corrupt ledger still reports forgot=True at budget level", forgot, True)


# --- 3. debt_due (D1): not the live branch, or past grace. It replaced branch_merged, whose HEAD probe could not tell a landed branch from a fresh one.
_NOW = datetime.datetime(2026, 11, 20, 12, 0, tzinfo=datetime.UTC)
_FRESH = (_NOW - datetime.timedelta(minutes=5)).strftime("%Y-%m-%dT%H:%M:%SZ")
_OLD = (_NOW - datetime.timedelta(minutes=R.REGGATE_DEBT_GRACE_MIN + 1)).strftime(
    "%Y-%m-%dT%H:%M:%SZ"
)
check(
    "a FRESH debt on a branch that is not the live one is due",
    R.debt_due({"br": "1104-1", "at": _FRESH}, "1121-1", _NOW),
    True,
)
check(
    "a FRESH debt on the live branch is NOT due",
    R.debt_due({"br": "1121-1", "at": _FRESH}, "1121-1", _NOW),
    False,
)
# CONTROL for the pair: the same live-branch debt past grace IS due, so the False above is the clock and not a stub.
check(
    "CONTROL: a live-branch debt past grace is due",
    R.debt_due({"br": "1121-1", "at": _OLD}, "1121-1", _NOW),
    True,
)
check(
    "a fresh main.jsonl debt is due by the clock alone, not by branch",
    R.debt_due({"br": "main", "at": _FRESH}, "1121-1", _NOW),
    False,
)
check(
    "an unparseable `at` on the live branch is due (corruption cannot hold a debt open)",
    R.debt_due({"br": "1121-1", "at": "yesterday"}, "1121-1", _NOW),
    True,
)

# The counter resets for a ledger that is not the live branch; its debts stay.
with tempfile.TemporaryDirectory() as td:
    root = pathlib.Path(td)
    for i in range(R.REGGATE_CAP):
        R.charge("old-br", "c%d" % i, "proven", root=root)
    R.append_ledger("old-br", {"kind": "debt", "sig": "d1", "blind_spot": "x" * 20}, root=root)
    _c, remaining, debts, _f = R.budget_state("old-br", root, live="new-br")
    check("a non-live ledger's counter resets", remaining, R.REGGATE_CAP)
    check("...and its debts do NOT", len(debts), 1)
    _c, remaining, _d, _f = R.budget_state("old-br", root, live="old-br")
    check("CONTROL: the same ledger as the live branch is spent", remaining, 0)


# --- 3b. the cap on the cap (D2): a sixth outstanding debt is refused and the demand blocks
with tempfile.TemporaryDirectory() as td:
    root = pathlib.Path(td)
    br = "cap-cap"
    for i in range(R.REGGATE_CAP):
        R.charge(br, "c%d" % i, "proven", root=root)
    for i in range(R.REGGATE_MAX_DEBTS - 1):
        R.append_ledger(br, {"kind": "debt", "sig": "d%d" % i, "blind_spot": "x" * 20}, root=root)
    _c, remaining, debts, forgot = R.budget_state(br, root, live=br)
    check(
        "CONTROL: below REGGATE_MAX_DEBTS the cap still defers",
        R.cap_defers(remaining, forgot, len(debts)),
        True,
    )
    R.append_ledger(br, {"kind": "debt", "sig": "dlast", "blind_spot": "x" * 20}, root=root)
    _c, remaining, debts, forgot = R.budget_state(br, root, live=br)
    check("REGGATE_MAX_DEBTS outstanding debts are counted", len(debts), R.REGGATE_MAX_DEBTS)
    check(
        "the next demand is NOT deferred: it blocks normally",
        R.cap_defers(remaining, forgot, len(debts)),
        False,
    )
    # A discharged debt stops counting, so paying one reopens the cap.
    R.append_ledger(
        br, {"kind": "discharge", "sig": "d0", "artifact": "a", "proof": "p"}, root=root
    )
    _c, remaining, debts, forgot = R.budget_state(br, root, live=br)
    check("a discharged debt no longer counts against the cap", len(debts), R.REGGATE_MAX_DEBTS - 1)


# --- 3c. the ledger readers skip `*.*.jsonl`
with tempfile.TemporaryDirectory() as td:
    root = pathlib.Path(td)
    R.append_ledger("0923-1", {"kind": "debt", "sig": "real", "blind_spot": "x" * 20}, root=root)
    side = R.debt_dir(root) / "0923-1.shapedup-wide.jsonl"
    side.write_text(json.dumps({"kind": "ask", "sig": "s", "at": "2026-01-01T00:00:00Z"}) + "\n")
    names = [p.name for p in R.ledger_paths(root)]
    check(
        "a .shapedup-wide.jsonl file is not read as a ledger",
        "0923-1.shapedup-wide.jsonl" in names,
        False,
    )
    check("CONTROL: the real ledger beside it is", names, ["0923-1.jsonl"])


# --- 3d. a dotted branch name still lands in a ledger the readers list (review 896a95d5.4)
with tempfile.TemporaryDirectory() as td:
    root = pathlib.Path(td)
    R.append_ledger("rel.1.2", {"kind": "debt", "sig": "dotted", "blind_spot": "x" * 20}, root=root)
    check(
        "a debt on a dotted branch is read back by debt_entries",
        [e["sig"] for e in R.debt_entries(root)],
        ["dotted"],
    )
    check(
        "CONTROL: its ledger stem carries no dot, so ledger_paths lists it",
        [p.name for p in R.ledger_paths(root)],
        ["rel-1-2.jsonl"],
    )


# --- 3e. a defaulted live branch git cannot name resets no counter (review 896a95d5.1)
with tempfile.TemporaryDirectory() as td:
    root = pathlib.Path(td)
    for i in range(R.REGGATE_CAP):
        R.charge("spent-br", "c%d" % i, "proven", root=root)
    _real_branch = C.git_branch
    try:
        C.git_branch = lambda _root: ""
        _c, remaining, _d, _f = R.budget_state("spent-br", root)
        check("a failed branch probe leaves a spent budget spent", remaining, 0)
        C.git_branch = lambda _root: "other-br"
        _c, remaining, _d, _f = R.budget_state("spent-br", root)
        check("CONTROL: a probe naming another branch resets the counter", remaining, R.REGGATE_CAP)
    finally:
        C.git_branch = _real_branch


# --- 3f. cap_demand, the one call the wl_checks block site makes (review 896a95d5.2)
_GATE = {"blind_spot": "a blind spot long enough", "surface": "hooks", "artifact": "a/test.py"}
with tempfile.TemporaryDirectory() as td:
    root = pathlib.Path(td)
    br = "cap-demand"
    for i in range(R.REGGATE_CAP):
        R.charge(br, "c%d" % i, "proven", root=root)
    for i in range(R.REGGATE_MAX_DEBTS - 1):
        R.append_ledger(br, {"kind": "debt", "sig": "d%d" % i, "blind_spot": "x" * 20}, root=root)
    hit, _charged = R.cap_demand(br, "below-max", _GATE, root=root)
    check("CONTROL: below REGGATE_MAX_DEBTS cap_demand defers", hit, True)
    _c, _r, debts, _f = R.budget_state(br, root, live=br)
    check("...and writes the debt with the judge's finding", debts[-1].get("artifact"), "a/test.py")
    hit, _charged = R.cap_demand(br, "past-max", _GATE, root=root)
    check("at REGGATE_MAX_DEBTS cap_demand does NOT defer: the demand blocks", hit, False)
    _c, _r, debts, _f = R.budget_state(br, root, live=br)
    check("...and writes no debt for it", "past-max" in {d.get("sig") for d in debts}, False)
    hit, _charged = R.cap_demand("fresh-br", "unspent", _GATE, root=root)
    check("CONTROL: with budget left cap_demand does not defer", hit, False)

# The block site and the stop-time collection reach the ledger only through these calls, so the controls above and in section 7 are controls on the stop itself.
_WL_CHECKS = (pathlib.Path(__file__).resolve().parent / "wl_checks.py").read_text(encoding="utf-8")
check(
    "wl_checks' block site calls wl_reggate.cap_demand",
    "wl_reggate.cap_demand(" in _WL_CHECKS,
    True,
)
check(
    "...and reads no budget of its own beside it",
    "wl_reggate.budget_state(" in _WL_CHECKS or "wl_reggate.cap_defers(" in _WL_CHECKS,
    False,
)
check(
    "wl_checks' stop-time debt segment calls wl_reggate.collect_debts",
    "wl_reggate.collect_debts(" in _WL_CHECKS,
    True,
)
check(
    "...and runs no collection step of its own beside it",
    any(
        "wl_reggate.%s(" % name in _WL_CHECKS
        for name in ("materialize", "discharge_scan", "debt_status")
    ),
    False,
)


# --- 4. the cap's own guard condition: wl_checks calls R.cap_defers, so the suite drives the same function
def cap_fires(remaining, forgot):
    """R.cap_defers with no outstanding debt, the budget and read halves of the predicate."""
    return R.cap_defers(remaining, forgot, 0)


check("cap fires when the budget is spent", cap_fires(0, False), True)
check("cap does NOT fire while budget remains", cap_fires(1, False), False)
# If this control ever flips, an unreadable ledger would start deferring real demands on a budget nobody could read.
check("CONTROL: cap does NOT fire on an unreadable ledger", cap_fires(0, True), False)


# --- 5. the ledger must not write into the repo when redirected
with tempfile.TemporaryDirectory() as td:
    os.environ["WORKLIST_STORE_DIR"] = str(pathlib.Path(td) / "store")
    try:
        redirected = R.debt_dir()
        check("WORKLIST_STORE_DIR redirects the ledger", str(redirected).startswith(td), True)
    finally:
        del os.environ["WORKLIST_STORE_DIR"]
    # CONTROL: without the override it falls back to the repo-relative path, so the assertion above is testing the override and not a constant.
    check(
        "CONTROL: without it, the path is repo-relative",
        R.debt_dir(pathlib.Path("/tmp/x")) == pathlib.Path("/tmp/x/agent/reggate"),
        True,
    )


# --- 6. a record round-trips as JSON, stamped
with tempfile.TemporaryDirectory() as td:
    root = pathlib.Path(td)
    R.append_ledger("rt", {"kind": "debt", "sig": "z"}, root=root)
    line = R.debt_path("rt", root).read_text(encoding="utf-8").strip()
    obj = json.loads(line)
    check("the record is a JSON OBJECT, not a JSON string", isinstance(obj, dict), True)
    check("...carrying its branch", obj.get("br"), "rt")
    check("...and a timestamp", bool(obj.get("at")), True)


# --- 7. materialization (D3): a due debt becomes ONE worklist item, once, routed to the right epic
@contextlib.contextmanager
def scratch_store(td):
    """Point the store, the epics and the ledgers at `td` (WORKLIST_STORE_DIR also turns the checkout journal off), and restore the environment after."""
    prev = os.environ.get("WORKLIST_STORE_DIR")
    os.environ["WORKLIST_STORE_DIR"] = str(pathlib.Path(td) / "store")
    (pathlib.Path(td) / "store").mkdir()
    try:
        yield pathlib.Path(td) / "wl.md"
    finally:
        if prev is None:
            del os.environ["WORKLIST_STORE_DIR"]
        else:
            os.environ["WORKLIST_STORE_DIR"] = prev


def stamp(minutes_ago):
    return (C.utcnow() - datetime.timedelta(minutes=minutes_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")


def debt_items(worklist):
    return [r for r in S.load(worklist, sync=False).items if "reggate-debt:" in r.get("text", "")]


def debt(branch, sig, blind, minutes_ago, root, **extra):
    """A `debt` record as cap_demand writes it: its content snapshot is taken from `root` NOW (empty outside a git checkout with a commit), unless `extra` overrides a field."""
    rec = {"kind": "debt", "sig": sig, "blind_spot": blind, "at": stamp(minutes_ago)}
    rec.update(R.debt_snapshot(root))
    rec.update(extra)
    R.append_ledger(branch, rec, root=root)


BLIND = "the stop hook never refuses a lease whose worker id is a placeholder"
PR_PLAN = "agent/plans/PLAN-live-pr.md"
OLD = R.REGGATE_DEBT_GRACE_MIN + 5
with tempfile.TemporaryDirectory() as td, scratch_store(td) as wl:
    root = pathlib.Path(td)
    debt("1104-1", "aaaa1111bbbb", BLIND, 5, root, surface="hooks", artifact="x/test.py")
    debt("1121-1", "cccc2222dddd", "a fresh live-branch debt", 5, root)
    debt("1121-1", "eeee3333ffff", "a live-branch debt past its grace", OLD, root)
    pr_epic = E.new_epic("abcd1234", "the live PR", plan=PR_PLAN)
    made = dict(R.materialize(root, wl, "abcd1234", "1121-1", (PR_PLAN,)))
    check(
        "two due debts materialize, the fresh live one does not",
        sorted(made),
        ["aaaa1111bbbb", "eeee3333ffff"],
    )
    texts = {r["id"]: r.get("text", "") for r in debt_items(wl)}
    first = texts.get(made.get("aaaa1111bbbb"), "")
    check("C4: the blind spot returns VERBATIM in the item text", BLIND in first, True)
    check(
        "...tagged with the debt's sig8 and the session",
        "reggate-debt:aaaa1111 (abcd1234)" in first,
        True,
    )
    again = R.materialize(root, wl, "abcd1234", "1121-1", (PR_PLAN,))
    check("materialize runs once: a second stop adds nothing", again, [])
    check("...and the store still holds exactly two debt items", len(debt_items(wl)), 2)
    epics = E.load_epics()
    backlog = R.backlog_epic("abcd1234")
    check(
        "a non-live-branch debt lands in the backlog epic",
        made["aaaa1111bbbb"] in epics[backlog]["covers"],
        True,
    )
    check("the backlog epic carries this plan", epics[backlog].get("plan"), R.BACKLOG_PLAN)
    check(
        "a live-branch debt lands in the PR plan's epic",
        made["eeee3333ffff"] in epics[pr_epic]["covers"],
        True,
    )
    check(
        "CONTROL: the non-live one is NOT in the PR plan's epic",
        made["aaaa1111bbbb"] in epics[pr_epic]["covers"],
        False,
    )

# CONTROL: off the loop (no PR plan) a live-branch debt falls back to the backlog epic rather than to no epic at all.
with tempfile.TemporaryDirectory() as td, scratch_store(td) as wl:
    root = pathlib.Path(td)
    debt("1121-1", "9999aaaa0000", "an old live-branch debt", OLD, root)
    made = dict(R.materialize(root, wl, "abcd1234", "1121-1", ()))
    covers = E.load_epics()[R.backlog_epic("abcd1234")]["covers"]
    check(
        "CONTROL: with no PR plan the live debt joins the backlog epic",
        made.get("9999aaaa0000") in covers,
        True,
    )
    open_n, legacy_n, oldest = R.debt_status(root, legacy={"9999aaaa0000"})
    check("the status counts the unpaid debt and its legacy membership", (open_n, legacy_n), (1, 1))
    check(
        "REGGATE_DEBT_STATUS renders one line",
        M.REGGATE_DEBT_STATUS % (open_n, legacy_n, oldest),
        "REGGATE DEBT: 1 open (1 legacy), oldest %s" % oldest,
    )


# collect_debts: the stop's sequence, materialize then discharge then the status line (review ee1cb780.3).
with tempfile.TemporaryDirectory() as td, scratch_store(td) as wl:
    root = pathlib.Path(td)
    check(
        "CONTROL: with no debt collect_debts returns no line",
        R.collect_debts(root, wl, "abcd1234", "1121-1"),
        "",
    )
    subprocess.run(["git", "-C", str(root), "init", "-q"], check=True, capture_output=True)
    _ident = ["-c", "user.name=t", "-c", "user.email=t@t"]
    subprocess.run(
        ["git", "-C", str(root), *_ident, "commit", "-q", "--allow-empty", "-m", "seed"],
        check=True,
        capture_output=True,
    )
    debt("1104-1", "7777eeee8888", "a debt the stop collects", 5, root)
    debt("1104-1", "8888ffff9999", "a debt its artifact pays", 5, root, artifact="t/test_a.py")
    (root / "t").mkdir()
    (root / "t" / "test_a.py").write_text("def test(): pass\n")
    line = R.collect_debts(root, wl, "abcd1234", "1121-1", (), [])
    check("collect_debts materializes both due debts", len(debt_items(wl)), 2)
    check(
        "...discharges the one its changed artifact pays",
        {e["sig"]: e["paid"] for e in R.debt_entries(root)}.get("8888ffff9999"),
        True,
    )
    check(
        "...and returns the status line for the other",
        line.startswith("REGGATE DEBT: 1 open (0 legacy)"),
        True,
    )

# A stop that raised between the item append and its materialize record must not add the item twice (review ee1cb780.2).
with tempfile.TemporaryDirectory() as td, scratch_store(td) as wl:
    root = pathlib.Path(td)
    debt("1104-1", "abab1212cdcd", "a debt whose record write fails once", 5, root)
    _real_append = R.append_ledger

    def _failing_append(branch, record, root=None):
        if record.get("kind") == "materialize":
            raise OSError("disk full")
        return _real_append(branch, record, root=root)

    R.append_ledger = _failing_append
    try:
        with contextlib.suppress(OSError):
            R.materialize(root, wl, "abcd1234", "1121-1", ())
    finally:
        R.append_ledger = _real_append
    check("the failed stop left its one item behind", len(debt_items(wl)), 1)
    made = dict(R.materialize(root, wl, "abcd1234", "1121-1", ()))
    check("the next stop adds no second item for the debt", len(debt_items(wl)), 1)
    check(
        "...and records the item already there", made.get("abab1212cdcd"), debt_items(wl)[0]["id"]
    )
    check(
        "CONTROL: a third stop materializes nothing",
        R.materialize(root, wl, "abcd1234", "1121-1", ()),
        [],
    )


# --- 8. discharge (D4) and retire (D5): only an artifact or an operator minute pays a debt
def git(root, *args, env=None):
    full = dict(os.environ, **(env or {}))
    subprocess.run(
        ["git", "-C", str(root), "-c", "user.name=t", "-c", "user.email=t@t", *args],
        check=True,
        capture_output=True,
        env=full,
    )


def paid(root, sig):
    return next(e["paid"] for e in R.debt_entries(root) if e["sig"] == sig)


def deny(_text):
    """An `asked_ok` that finds no operator answer at the minute."""
    return False


def allow(_text):
    """An `asked_ok` that finds one."""
    return True


with tempfile.TemporaryDirectory() as td, scratch_store(td) as wl:
    root = pathlib.Path(td)
    git(root, "init", "-q")
    (root / "seed").write_text("x\n")
    git(root, "add", "seed")
    git(root, "commit", "-q", "-m", "seed")
    # CONTROL before the history: a debt whose artifact is not on disk discharges nothing.
    debt("0914-1", "0000aaaa1111", "an artifact never written", 60, root, artifact="tests/nope.py")
    check(
        "CONTROL: with no artifact on disk, the scan discharges nothing",
        R.discharge_scan(root, wl, "abcd1234", []),
        [],
    )
    # The history BEFORE the debt: a case committed two hours ago, then an uncommitted edit to it (review 6253c25c.1).
    (root / "tests").mkdir()
    (root / "tests" / "test_case.py").write_text("def test(): pass\n")
    (root / "tests" / "test_clean.py").write_text("def test(): pass\n")
    git(root, "add", "tests/test_case.py", "tests/test_clean.py")
    before = stamp(120)
    git(
        root,
        "commit",
        "-q",
        "-m",
        "old case",
        env={"GIT_COMMITTER_DATE": before, "GIT_AUTHOR_DATE": before},
    )
    (root / "tests" / "test_case.py").write_text("def test(): assert 1\n")
    debt("0914-1", "1111aaaa2222", "a case nobody wrote", 60, root, artifact="tests/test_case.py")
    debt(
        "0914-1",
        "2222bbbb3333",
        "a clean file as the artifact",
        60,
        root,
        artifact="tests/test_clean.py",
    )
    made = dict(R.materialize(root, wl, "abcd1234", "1121-1", ()))
    item = made["1111aaaa2222"]
    recs, _f = R.read_ledger("0914-1", root)
    snap = next(r for r in recs if r.get("sig") == "1111aaaa2222")
    hashed = sorted(k for k in (snap.get("dirty") or {}) if k.startswith("tests/"))
    check(
        "the debt record hashes the path dirty when it was written", hashed, ["tests/test_case.py"]
    )
    check("...and names the commit it stood on", len(str(snap.get("head") or "")), 40)

    # C5: a hand tick closes the ITEM and nothing else.
    S.set_state(wl, "abcd1234", item, "x", "done by hand")
    items = S.load(wl, sync=False).items
    check("C5: a hand tick leaves the debt unpaid", paid(root, "1111aaaa2222"), False)
    check("...and the status still counts it", R.debt_status(root, legacy=set())[0], 3)
    check(
        "committed before the debt and dirty with the pre-debt edit: nothing discharges",
        R.discharge_scan(root, wl, "abcd1234", items),
        [],
    )
    check("...so the debt stays unpaid", paid(root, "1111aaaa2222"), False)

    # Review 6b9a0176.1: a pre-debt edit rewritten after the debt (stash and pop, touch) has a fresh mtime and the same bytes.
    git(root, "stash", "-q")
    git(root, "stash", "pop", "-q")
    _new = (C.utcnow() + datetime.timedelta(minutes=5)).timestamp()
    os.utime(root / "tests" / "test_case.py", (_new, _new))
    os.utime(root / "tests" / "test_clean.py", (_new, _new))
    check(
        "a stash/pop'd and touched pre-debt edit does not discharge the debt",
        R.discharge_scan(root, wl, "abcd1234", items),
        [],
    )
    check("...so the debt stays unpaid after the rewrite", paid(root, "1111aaaa2222"), False)

    # C6: the same artifact changed after the debt discharges it (dirty-tree proof).
    (root / "tests" / "test_case.py").write_text("def test(): assert True\n")
    got = R.discharge_scan(root, wl, "abcd1234", items)
    check(
        "C6: a changed named artifact discharges the debt",
        got,
        [("1111aaaa2222", "tests/test_case.py")],
    )
    recs, _f = R.read_ledger("0914-1", root)
    proof = next((r.get("proof", "") for r in recs if r.get("kind") == "discharge"), "")
    check("...with a dirty-tree proof in the record", proof.startswith("dirty-tree:"), True)
    check("...and the debt is now paid", paid(root, "1111aaaa2222"), True)
    # The hook's own tick line must pass the completion-evidence check: a bare path was refused as "COMPLETION WITHOUT EVIDENCE" (2026-12-08, item #320222db).
    import wl_checks

    note = R._discharge_note(root, "1111aaaa2222", "tests/test_case.py")
    check(
        "the discharge tick line carries checkable evidence",
        bool(wl_checks.completion_evidence(str(root), note)),
        True,
    )
    check("a second scan writes nothing more", R.discharge_scan(root, wl, "abcd1234", items), [])
    # A path clean when the debt was written is judged against that commit's blob.
    (root / "tests" / "test_clean.py").write_text("def test(): assert 2\n")
    check(
        "a clean-at-debt artifact changed afterwards discharges its debt",
        dict(R.discharge_scan(root, wl, "abcd1234", items)).get("2222bbbb3333"),
        "tests/test_clean.py",
    )

with tempfile.TemporaryDirectory() as td, scratch_store(td) as wl:
    root = pathlib.Path(td)
    git(root, "init", "-q")
    (root / "tests").mkdir()
    (root / "tests" / "test_two.py").write_text("x = 1\n")
    git(root, "add", "tests/test_two.py")
    git(root, "commit", "-q", "-m", "case")
    debt(
        "0914-1",
        "3333bbbb4444",
        "a case committed after the debt",
        60,
        root,
        artifact="tests/test_two.py",
    )
    debt(
        "0914-1",
        "5555cccc6666",
        "a gate defined but never run",
        60,
        root,
        artifact="scripts/gates/check-x.ts",
    )
    (root / "scripts" / "gates").mkdir(parents=True)
    (root / "scripts" / "gates" / "check-x.ts").write_text("// gate\n")
    git(root, "add", "scripts/gates/check-x.ts")
    git(root, "commit", "-q", "-m", "gate")
    got = dict(R.discharge_scan(root, wl, "abcd1234", []))
    check(
        "a commit after the debt discharges it (commit-date proof)",
        got.get("3333bbbb4444"),
        "tests/test_two.py",
    )
    recs, _f = R.read_ledger("0914-1", root)
    proof = next(
        (
            r.get("proof", "")
            for r in recs
            if r.get("sig") == "3333bbbb4444" and r.get("kind") == "discharge"
        ),
        "",
    )
    check(
        "...and the proof says it is the weaker one",
        "not that it fails on the defect" in proof,
        True,
    )
    check(
        "a check script nothing `npm run ci` runs does not discharge", "5555cccc6666" in got, False
    )

    # D5: retire needs the operator minute.
    rc, text = R.retire(
        root, wl, "abcd1234", "5555cccc", "ASKED:2026-11-20T10:00Z", "subject gone", deny
    )
    check("a retire without a matching ASKED minute is refused", rc, 2)
    check("...and the debt stays unpaid", paid(root, "5555cccc6666"), False)
    rc, _t = R.retire(root, wl, "abcd1234", "5555cccc", "2026-11-20T10:00", "subject gone", allow)
    check("a retire without the ASKED: shape is refused", rc, 2)
    R.append_ledger(
        "0914-1", {"kind": "retire", "sig": "5555cccc6666", "reason": "hand-written"}, root=root
    )
    check("a retire record WITHOUT its stamp pays nothing", paid(root, "5555cccc6666"), False)
    rc, text = R.retire(
        root, wl, "abcd1234", "5555cccc", "ASKED:2026-11-20T10:00Z", "subject gone", allow
    )
    check("CONTROL: with a matching minute the retire is written", rc, 0)
    check("...and the debt is paid", paid(root, "5555cccc6666"), True)
    rc, _t = R.retire(root, wl, "abcd1234", "5555cccc", "ASKED:2026-11-20T10:00Z", "again", allow)
    check("a paid debt cannot be retired twice", rc, 2)


# --- 9. reachability (review 6253c25c.2, 6253c25c.3): a check script `npm run ci` runs discharges; a hook path nothing runs does not
with tempfile.TemporaryDirectory() as td, scratch_store(td) as wl:
    root = pathlib.Path(td)
    git(root, "init", "-q")
    (root / "package.json").write_text(
        json.dumps(
            {
                "scripts": {
                    "ci": "npm run check:ci-y && npm run check:ci-pytest",
                    "check:ci-y": "tsx scripts/gates/check-y.ts",
                    "check:ci-pytest": "python3 .ci/rediacc_ci/check_pytest.py",
                }
            }
        )
    )
    (root / "pyproject.toml").write_text(
        '[tool.pytest.ini_options]\ntestpaths = [".claude/rediacc_hooks/tests"]\n'
        'python_files = ["test_*.py"]\n'
    )
    git(root, "add", "package.json", "pyproject.toml")
    git(root, "commit", "-q", "-m", "seed")
    debt(
        "0914-1",
        "1212ababcdcd",
        "a gate npm run ci runs",
        60,
        root,
        artifact="scripts/gates/check-y.ts",
    )
    debt(
        "0914-1",
        "3434cdcdefef",
        "a hook suite with no driver",
        60,
        root,
        artifact=".claude/hooks/stop/test-orphan.py",
    )
    debt(
        "0914-1",
        "5656efef0101",
        "a hook shell script nothing runs",
        60,
        root,
        artifact=".claude/hooks/stop/test-orphan.sh",
    )
    (root / "scripts" / "gates").mkdir(parents=True)
    (root / "scripts" / "gates" / "check-y.ts").write_text("// gate\n")
    (root / ".claude" / "hooks" / "stop").mkdir(parents=True)
    (root / ".claude" / "hooks" / "stop" / "test-orphan.py").write_text("print('ok')\n")
    (root / ".claude" / "hooks" / "stop" / "test-orphan.sh").write_text("echo ok\n")
    got = dict(R.discharge_scan(root, wl, "abcd1234", []))
    check(
        "CONTROL: a check script `npm run ci` runs discharges its debt",
        got.get("1212ababcdcd"),
        "scripts/gates/check-y.ts",
    )
    check("a hook suite no driver runs does not discharge", "3434cdcdefef" in got, False)
    check("a hook test-*.sh no runner reads does not discharge", "5656efef0101" in got, False)
    driver = root / R.HOOK_SUITE_DRIVER
    driver.parent.mkdir(parents=True)
    driver.write_text("def test_x(): pass\n")
    (root / ".claude" / "hooks" / "stop" / "test-orphan.py").write_text("print('ok again')\n")
    got = dict(R.discharge_scan(root, wl, "abcd1234", []))
    check(
        "CONTROL: with the driver collected under a reachable check:ci-pytest the suite discharges",
        got.get("3434cdcdefef"),
        ".claude/hooks/stop/test-orphan.py",
    )
    check("...while the shell script still does not", "5656efef0101" in got, False)


# --- 10. submodule history (debt triage #6ccdfc87): a case committed inside a submodule after the debt discharges it
# A root `git log -- private/<sm>/<path>` prints nothing, because the root history records only the gitlink; nine debts whose covering test was committed in private/account or private/renet could never discharge.
with tempfile.TemporaryDirectory() as td, scratch_store(td) as wl:
    root = pathlib.Path(td)
    git(root, "init", "-q")
    sub = root / "private" / "sm"
    sub.mkdir(parents=True)
    git(sub, "init", "-q")
    (sub / "tests").mkdir()
    (sub / "tests" / "old.test.ts").write_text("// old case\n")
    before = stamp(120)
    git(sub, "add", "tests/old.test.ts")
    git(
        sub,
        "commit",
        "-q",
        "-m",
        "old case",
        env={"GIT_COMMITTER_DATE": before, "GIT_AUTHOR_DATE": before},
    )
    _sub_head = subprocess.run(
        ["git", "-C", str(sub), "rev-parse", "HEAD"], capture_output=True, text=True, check=True
    ).stdout.strip()
    git(root, "update-index", "--add", "--cacheinfo", "160000,%s,private/sm" % _sub_head)
    git(root, "commit", "-q", "-m", "gitlink")
    debt(
        "0914-1",
        "7777dddd8888",
        "a submodule case committed after the debt",
        60,
        root,
        artifact="private/sm/tests/new.test.ts",
    )
    debt(
        "0914-1",
        "9999eeee0000",
        "a submodule case committed before the debt",
        60,
        root,
        artifact="private/sm/tests/old.test.ts",
    )
    (sub / "tests" / "new.test.ts").write_text("// new case\n")
    git(sub, "add", "tests/new.test.ts")
    git(sub, "commit", "-q", "-m", "new case")
    got = dict(R.discharge_scan(root, wl, "abcd1234", []))
    check(
        "a case committed in a submodule after the debt discharges it",
        got.get("7777dddd8888"),
        "private/sm/tests/new.test.ts",
    )
    check(
        "CONTROL: a submodule case committed before the debt does not discharge",
        "9999eeee0000" in got,
        False,
    )
    _note = R._discharge_note(root, "7777dddd8888", "private/sm/tests/new.test.ts")
    check(
        "...and the tick line names the submodule commit",
        re.search(r"commit:[0-9a-f]{4,}", _note) is not None,
        True,
    )


# --- 11. key-less gates (debt triage #6ccdfc87): a gate the manifest runs with no package.json key is still reached
# Since the CR2 refactors (7d74e8a7a2) many gates run their command straight from scripts/ci-runner/gates.lock.json; a lookup by npm key alone could not reach scripts/gates/check-gate-manifest.ts and its kin.
with tempfile.TemporaryDirectory() as td, scratch_store(td) as wl:
    root = pathlib.Path(td)
    git(root, "init", "-q")
    (root / "package.json").write_text(
        json.dumps({"scripts": {"ci": "tsx scripts/ci-runner/run.ts"}})
    )
    (root / "scripts" / "ci-runner").mkdir(parents=True)
    (root / "scripts" / "ci-runner" / "gates.lock.json").write_text(
        json.dumps(
            [
                {"id": "check:ci-z", "run": "tsx scripts/gates/check-z.ts", "gate": True},
                {
                    "id": "check:ci-mod",
                    "run": "PYTHONPATH=.ci python3 -m rediacc_ci.quality.mod_probe",
                    "gate": True,
                },
                {"id": "check:ci-off", "run": "tsx scripts/gates/check-off.ts", "gate": False},
            ]
        )
    )
    git(root, "add", "package.json", "scripts/ci-runner/gates.lock.json")
    git(root, "commit", "-q", "-m", "seed")
    debt(
        "0914-1",
        "abab1212cdcd",
        "a key-less gate reached through its run line",
        60,
        root,
        artifact="scripts/gates/check-z.ts",
    )
    debt(
        "0914-1",
        "cdcd3434efef",
        "a gate whose manifest entry is not a gate",
        60,
        root,
        artifact="scripts/gates/check-off.ts",
    )
    (root / "scripts" / "gates").mkdir(parents=True)
    (root / "scripts" / "gates" / "check-z.ts").write_text("// gate\n")
    (root / "scripts" / "gates" / "check-off.ts").write_text("// not a gate\n")
    git(root, "add", "scripts/gates/check-z.ts", "scripts/gates/check-off.ts")
    git(root, "commit", "-q", "-m", "gates")
    got = dict(R.discharge_scan(root, wl, "abcd1234", []))
    check(
        "a key-less gate reached through its manifest run line discharges its debt",
        got.get("abab1212cdcd"),
        "scripts/gates/check-z.ts",
    )
    check(
        "CONTROL: a run line on a `gate: false` entry does not discharge",
        "cdcd3434efef" in got,
        False,
    )
    _scripts = R.package_scripts(root)
    check(
        "a .ci module gate is found by its `-m rediacc_ci.<dotted>` run line",
        R._gate_key(_scripts, ".ci/rediacc_ci/quality/mod_probe.py", root),
        "check:ci-mod",
    )
    check(
        "CONTROL: a module whose name only prefixes the run line's is not",
        R._gate_key(_scripts, ".ci/rediacc_ci/quality/mod.py", root),
        "",
    )
    check(
        "the key-less gate runs its manifest command, not `npm run <id>`",
        R._gate_command(_scripts, "check:ci-z", root)[1],
        "tsx scripts/gates/check-z.ts",
    )


# R8's import count (agent/plans/PLAN-reggate-debt-collection.md R8, survey r93). The live tree read 138 materialized sigs against 69 open `reggate-debt:` items, which looked like double counting. Folding that tree said otherwise: 148 debts across the ledgers, 148 distinct sigs, 138 `materialize` records for 138 distinct sigs, each naming its own item (all 138 in the
# store, one owner), and 69 of those debts since DISCHARGED, which ticks their items. The materialize side counts every debt ever materialized; `--list --open` counts only the unpaid ones. This fixture pins both halves: each debt is materialized and counted exactly once across several ledgers and a dotted side file, and the open items equal the materialized sigs minus the paid ones.
def ledger_records_all():
    """Every record of every ledger the readers fold (`R.ledger_paths`, so the dotted side files are NOT read), which is the set the debt counts come from."""
    out = []
    for p in R.ledger_paths():
        out += [json.loads(x) for x in p.read_text(encoding="utf-8").splitlines() if x.strip()]
    return out


with tempfile.TemporaryDirectory() as td, scratch_store(td) as wl:
    root = pathlib.Path(td)
    git(root, "init", "-q")
    git(root, "commit", "-q", "--allow-empty", "-m", "seed")
    known = {
        "1111000011110000": ("1104-1", 5, "t/test_one.py"),
        "2222000022220000": ("1104-1", 5, ""),
        "3333000033330000": ("0923-1", 5, "t/test_three.py"),
        "4444000044440000": ("main", OLD, ""),
    }
    for sig, (br, ago, art) in known.items():
        debt(br, sig, "known debt " + sig[:4], ago, root, artifact=art)
    debt("1121-1", "5555000055550000", "a fresh live-branch debt, not due", 5, root)
    # The shape-duplication side file: a dotted stem beside a ledger. In the live tree it holds `ask` records only; this fixture plants a `materialize` record beside its `ask` (review f71d2ea5.1), so a reader that folded side files would see sig 1111 as already materialized and the once-each check below would fail.
    (R.debt_dir() / "1104-1.shapedup-wide.jsonl").write_text(
        json.dumps({"kind": "ask", "sig": "1111000011110000"})
        + "\n"
        + json.dumps({"kind": "materialize", "sig": "1111000011110000", "item": "sidefile0"})
        + "\n",
        encoding="utf-8",
    )
    R.collect_debts(root, wl, "abcd1234", "1121-1", (), [])
    (root / "t").mkdir()
    for rel in ("t/test_one.py", "t/test_three.py"):
        (root / rel).write_text("def test(): pass\n")
    git(root, "add", "t")
    git(root, "commit", "-q", "-m", "the two cases, after the debts")
    paid_now = dict(R.discharge_scan(root, wl, "abcd1234", S.load(wl, sync=False).items))
    R.collect_debts(root, wl, "abcd1234", "1121-1", (), S.load(wl, sync=False).items)

    recs = ledger_records_all()
    mat = [r["sig"] for r in recs if r.get("kind") == "materialize"]
    paid_set = {r["sig"] for r in recs if r.get("kind") == "discharge"}
    items_all = debt_items(wl)
    open_items = [r for r in items_all if r.get("state", " ") == " "]
    check("the two committed cases discharge their debts", sorted(paid_now), sorted(paid_set))
    check("...which are exactly the two with an artifact", len(paid_set), 2)
    check(
        "every due debt is materialized once, across three ledgers, with a materialize record planted in a side file that no reader folds",
        sorted(mat),
        sorted(known),
    )
    check("...one item per materialized debt, open and closed together", len(items_all), len(mat))
    check(
        "...and each record names a distinct item",
        len({r["item"] for r in recs if r.get("kind") == "materialize"}),
        len(mat),
    )
    check(
        "CONTROL: R8's literal comparison (materialized sigs vs open items) differs by the paid count",
        (len(set(mat)), len(open_items)),
        (len(known), len(known) - len(paid_set)),
    )
    check(
        "materialized minus paid sigs equals the open debt items",
        len(set(mat) - paid_set),
        len(open_items),
    )
    check(
        "...and the debt status counts the same debts unpaid, plus the not-yet-due live one",
        R.debt_status(root, legacy=set())[0],
        len(open_items) + 1,
    )


# --- 10. a test shipped in the fix commit settles the fix-set (operator-approved loop fix, ASKED:2026-12-04T04:45Z). The fix 6f45ac7825 carried .claude/hooks/stop/test-release-hold.py in its own commit and was asked for that test again on about twelve stops: `prove_named_artifact` accepted a dirty path only, and a landed commit leaves the path clean.
def hooks_verdict(artifact, existing=""):
    """A judge answer that routes to the hooks surface and names `artifact`, citing `existing` as coverage."""
    return {
        "applicable": True,
        "blind_spot": "nothing ran the release hold",
        "existing_gate": existing,
        "recurring": True,
        "gate_needed": True,
        "gate_proven": False,
        "instruction": "add the case",
        "surface": "hooks",
        "artifact": artifact,
    }


def fresh_state(head):
    return {"head": head, "gate_runs": {}, "seen_ticks": [], "fixsets": {}}


def verdict_of(root, scripts, head, artifact, existing=""):
    """(kind, payload) of `apply_regression_verdict` for one answer, against a fresh marker whose last-seen head is `head`."""
    kind, payload, _detail = R.apply_regression_verdict(
        hooks_verdict(artifact, existing),
        scripts,
        root,
        fresh_state(head),
        "feedfacecafe",
        [],
        "abcd1234",
    )
    return kind, payload


with tempfile.TemporaryDirectory() as td:
    root = pathlib.Path(td)
    git(root, "init", "-q")
    scripts = {
        "ci": "npm run check:ci-pytest",
        "check:ci-pytest": "python3 .ci/rediacc_ci/check_pytest.py",
    }
    (root / "package.json").write_text(json.dumps({"scripts": scripts}))
    (root / "pyproject.toml").write_text(
        '[tool.pytest.ini_options]\ntestpaths = [".claude/rediacc_hooks/tests"]\n'
        'python_files = ["test_*.py"]\n'
    )
    stop = root / ".claude" / "hooks" / "stop"
    stop.mkdir(parents=True)
    driver = root / R.HOOK_SUITE_DRIVER
    driver.parent.mkdir(parents=True)
    driver.write_text("def test_x(): pass\n")
    for name in ("test-shipped.py", "test-untouched.py", "test-later.py", "wl_thing.py"):
        (stop / name).write_text("print('before')\n")
    # In the seed, because a suite file NEW since the marker's head is accepted on change by `prove_new_gate` for whatever fix is being asked about, which would settle every case below before the named artifact is read.
    (stop / "test-orphan.sh").write_text("echo ok\n")
    git(root, "add", ".")
    git(root, "commit", "-q", "-m", "seed")
    seed = C._git(root, "rev-parse", "HEAD")
    # The fix commit carries its own test, a shell script no runner reads, and the fixed module.
    (stop / "test-shipped.py").write_text("print('after')\n")
    (stop / "test-orphan.sh").write_text("echo ok again\n")
    (stop / "wl_thing.py").write_text("print('fixed')\n")
    git(root, "add", ".")
    git(root, "commit", "-q", "-m", "fix(hooks): the release hold")
    # A later commit that is no fix changes another suite inside the same range.
    (stop / "test-later.py").write_text("print('after')\n")
    git(root, "add", ".")
    git(root, "commit", "-q", "-m", "chore(hooks): an unrelated edit")
    shipped = ".claude/hooks/stop/test-shipped.py"
    check(
        "the fixture's tree is clean, so no dirty-path proof can apply",
        C._git(root, "status", "--porcelain"),
        "",
    )
    kind, payload = verdict_of(root, scripts, seed, shipped)
    check("a clean artifact committed in the fix commit settles", kind, "settle")
    check("...as proven", payload, "proven")
    kind, _p = verdict_of(root, scripts, seed, ".claude/hooks/stop/test-untouched.py")
    check("CONTROL: an untouched, uncommitted artifact still blocks", kind, "block")
    kind, _p = verdict_of(root, scripts, seed, ".claude/hooks/stop/test-later.py")
    check("an artifact only a non-fix commit of the range changed still blocks", kind, "block")
    kind, payload = verdict_of(root, scripts, seed, ".claude/hooks/stop/test-orphan.sh")
    check("an artifact in the fix commit that no runner reaches still blocks", kind, "block")
    check(
        "...and the block says the path is committed but unreached",
        "nothing `npm run ci` runs" in payload,
        True,
    )
    head = C._git(root, "rev-parse", "HEAD")
    kind, _p = verdict_of(root, scripts, head, shipped)
    check(
        "CONTROL: with the marker already at HEAD the range holds no fix commit and the artifact blocks",
        kind,
        "block",
    )
    kind, _p = verdict_of(root, scripts, "", shipped)
    check(
        "CONTROL: a marker with no head names no fix commit and the artifact blocks", kind, "block"
    )
    check(
        "the direct probe proves the artifact from the fix commit's id",
        R.prove_named_artifact(root, shipped, scripts, [C._git(root, "rev-parse", "HEAD~1")])[0],
        True,
    )
    check(
        "CONTROL: the direct probe with no fix ids refuses the same clean path",
        R.prove_named_artifact(root, shipped)[0],
        False,
    )
    # A hook suite cited as EXISTING coverage: a real, driver-run suite is coverage, with or without a case qualifier.
    kind, payload = verdict_of(root, scripts, head, "", existing=shipped)
    check(
        "a hook suite the driver runs is accepted as existing coverage",
        (kind, payload),
        ("settle", "covered"),
    )
    kind, payload = verdict_of(
        root, scripts, head, "", existing="./" + shipped + "::case_release_hold"
    )
    check("...with a case qualifier and a leading ./ too", (kind, payload), ("settle", "covered"))
    kind, payload = verdict_of(
        root, scripts, head, "", existing=".claude/hooks/stop/test-absent.py"
    )
    check("CONTROL: a hook suite that is not on disk is no coverage", kind, "block")
    check("...and is reported as hallucinated", "HALLUCINATED" in payload, True)
    kind, _p = verdict_of(root, scripts, head, "", existing=".claude/hooks/stop/test-orphan.sh")
    check("CONTROL: a hook test-*.sh no runner reads is no coverage", kind, "block")
    kind, _p = verdict_of(root, scripts, head, "", existing=".claude/hooks/stop/wl_thing.py")
    check("CONTROL: a hook module that is no suite is no coverage", kind, "block")
    driver.unlink()
    kind, _p = verdict_of(root, scripts, head, "", existing=shipped)
    check("CONTROL: with the driver gone the cited suite is no coverage", kind, "block")
    kind, _p = verdict_of(root, scripts, seed, shipped)
    check("CONTROL: ...and the artifact in the fix commit no longer settles", kind, "block")

# --- 11. the verdict reads the fix-set's own commits, not every fix commit since the marker (review bae871b7.1). With no `fix_ids`, `apply_regression_verdict` derives them from `state["head"]..HEAD`, so a test an EARLIER fix of the range committed settled the verdict of a later, unrelated fix that never touched it. The Stop segment asks about one fix per stop and holds that fix-set's ids (`reg_ids`), so it passes them.
with tempfile.TemporaryDirectory() as td:
    root = pathlib.Path(td)
    git(root, "init", "-q")
    scripts = {
        "ci": "npm run check:ci-pytest",
        "check:ci-pytest": "python3 .ci/rediacc_ci/check_pytest.py",
    }
    (root / "package.json").write_text(json.dumps({"scripts": scripts}))
    (root / "pyproject.toml").write_text(
        '[tool.pytest.ini_options]\ntestpaths = [".claude/rediacc_hooks/tests"]\n'
        'python_files = ["test_*.py"]\n'
    )
    stop = root / ".claude" / "hooks" / "stop"
    stop.mkdir(parents=True)
    driver = root / R.HOOK_SUITE_DRIVER
    driver.parent.mkdir(parents=True)
    driver.write_text("def test_x(): pass\n")
    for name in ("test-first.py", "wl_first.py", "wl_second.py"):
        (stop / name).write_text("print('before')\n")
    git(root, "add", ".")
    git(root, "commit", "-q", "-m", "seed")
    seed = C._git(root, "rev-parse", "HEAD")
    # The first fix ships its own test; the second, unrelated fix touches one module and no test.
    (stop / "test-first.py").write_text("print('after')\n")
    (stop / "wl_first.py").write_text("print('fixed')\n")
    git(root, "add", ".")
    git(root, "commit", "-q", "-m", "fix(hooks): the first defect")
    first_fix = C._git(root, "rev-parse", "HEAD")
    (stop / "wl_second.py").write_text("print('fixed')\n")
    git(root, "add", ".")
    git(root, "commit", "-q", "-m", "fix(hooks): the second defect")
    second_fix = C._git(root, "rev-parse", "HEAD")
    first_test = ".claude/hooks/stop/test-first.py"

    def verdict_with(fix_ids):
        return R.apply_regression_verdict(
            hooks_verdict(first_test),
            scripts,
            root,
            fresh_state(seed),
            "feedfacecafe",
            [],
            "abcd1234",
            fix_ids=fix_ids,
        )[0]

    check(
        "the second fix's verdict is not settled by the first fix's test",
        verdict_with([second_fix]),
        "block",
    )
    check(
        "CONTROL: the first fix's own verdict is settled by the test it shipped",
        verdict_with([first_fix]),
        "settle",
    )
    check(
        "CONTROL: with no fix ids the whole range is read, and the first fix's test settles it",
        verdict_with(None),
        "settle",
    )

# The wiring: the Stop segment's one call hands the verdict the fix-set it asked about.
_checks_src = (pathlib.Path(__file__).resolve().parent / "wl_checks.py").read_text(encoding="utf-8")
_calls = re.findall(
    r"wl_reggate\.apply_regression_verdict\((.*?)\n            \)", _checks_src, re.DOTALL
)
check("the Stop segment calls apply_regression_verdict exactly once", len(_calls), 1)


def _hands_own_ids(lines):
    """True when a call's lines pass the fix-set's own ids: the exact `fix_ids=reg_ids,` argument, not a wider or defaulted one."""
    return any(ln.strip() == "fix_ids=reg_ids," for ln in lines)


check(
    "CONTROL: the predicate refuses `reg_ids or None` and `reg_ids_all`",
    _hands_own_ids(["fix_ids=reg_ids or None,", "fix_ids=reg_ids_all,"]),
    False,
)
check("CONTROL: ...and accepts the exact argument", _hands_own_ids(["    fix_ids=reg_ids,"]), True)
check(
    "...and the Stop segment's one call passes the fix-set's own ids",
    bool(_calls) and _hands_own_ids(_calls[0].splitlines()),
    True,
)

# The judge prompt names the runner that exists. `.claude/hooks/test-hooks.sh` retired with the bash batteries, and a prompt naming it sent the judge's instruction to a file nobody can add a case to.
check("the judge prompt names the hook suite driver", R.HOOK_SUITE_DRIVER in M.REGGATE_PROMPT, True)
check("...and not the retired shell runner", "test-hooks.sh" in M.REGGATE_PROMPT, False)
check(
    "CONTROL: the driver the prompt names is a real file in this tree",
    (pathlib.Path(__file__).resolve().parents[3] / R.HOOK_SUITE_DRIVER).is_file(),
    True,
)


# --- 11. a fix that ships its own test, run by a check:* key, is covered without the judge (worklist #bb81fd6d). Fix 35987098f4 added its case to the guard's sibling test-<stem>.py, which check:ci-guard-mutations-hooks runs for a guard declaring DEFECT, and the question came back on three stops.
def own_test_repo(td, guard_src, scripts, touch_test=True):
    """(root, fix sha, scripts): a seed with a guard and its sibling test, then a fix commit that changes the test (or only the guard when `touch_test` is false)."""
    root = pathlib.Path(td)
    git(root, "init", "-q")
    (root / "package.json").write_text(json.dumps({"scripts": scripts}))
    guards = root / R.GUARD_DIR
    guards.mkdir(parents=True)
    (guards / "block_thing.py").write_text(guard_src)
    (guards / "test-block_thing.py").write_text("print('before')\n")
    git(root, "add", ".")
    git(root, "commit", "-q", "-m", "seed")
    (guards / "block_thing.py").write_text(guard_src + "# fixed\n")
    if touch_test:
        (guards / "test-block_thing.py").write_text("print('after')\n")
    git(root, "add", ".")
    git(root, "commit", "-q", "-m", "fix: thing")
    return root, C._git(root, "rev-parse", "HEAD")


def own_test_kind(td, guard_src, scripts, touch_test=True):
    root, sha = own_test_repo(td, guard_src, scripts, touch_test)
    kind, payload, _d = R.apply_regression_verdict(
        hooks_verdict(""), scripts, root, fresh_state(""), "feedfacecafe", [], "abcd1234", [sha]
    )
    return kind, payload, R.own_test_coverage(root, scripts, [sha])


MUT_SCRIPTS = {
    "ci": "npm run check:ci-guard-mutations-hooks",
    "check:ci-guard-mutations-hooks": "tsx scripts/gates/check-guard-mutations.ts --hook-only",
}
with tempfile.TemporaryDirectory() as td:
    check(
        "a fix whose commit changes the sibling test of a DEFECT guard settles covered by the hooks key",
        own_test_kind(td, 'DEFECT = ("a", "b")\n', MUT_SCRIPTS),
        ("settle", "covered", R.GUARD_MUTATION_KEY),
    )
with tempfile.TemporaryDirectory() as td:
    check(
        "CONTROL: a guard that declares neither DEFECT nor MUTANTS is not covered by that key",
        own_test_kind(td, "x = 1\n", MUT_SCRIPTS)[0],
        "block",
    )
with tempfile.TemporaryDirectory() as td:
    check(
        "CONTROL: a fix commit that leaves the test alone is not covered",
        own_test_kind(td, 'DEFECT = ("a", "b")\n', MUT_SCRIPTS, touch_test=False)[0],
        "block",
    )
with tempfile.TemporaryDirectory() as td:
    check(
        "CONTROL: with the hooks key missing from the scripts nothing runs the test",
        own_test_kind(td, 'DEFECT = ("a", "b")\n', {"ci": "true"})[0],
        "block",
    )
with tempfile.TemporaryDirectory() as td:
    check(
        "CONTROL: a tick id (no commit) is never covered",
        R.own_test_coverage(td, MUT_SCRIPTS, ["deadbeef"]),
        "",
    )

with tempfile.TemporaryDirectory() as td:
    root, sha = own_test_repo(td, "x = 1\n", MUT_SCRIPTS, touch_test=False)
    key = "check:ci-guard-mutations-hooks"
    for label, msg, want in (
        (
            "a message naming the fix sha and a real check key settles covered",
            "fix %s is run by %s" % (sha[:10], key),
            key,
        ),
        ("the full sha works too", "%s covered by `%s`." % (sha, key), key),
        ("CONTROL: a key without a sha settles nothing", "covered by %s" % key, ""),
        ("CONTROL: a sha without a key settles nothing", "fix %s landed" % sha[:10], ""),
        (
            "CONTROL: an unknown key settles nothing",
            "fix %s by check:ci-no-such-gate" % sha[:10],
            "",
        ),
        ("CONTROL: a sha of another commit settles nothing", "fix deadbee by %s" % key, ""),
        ("CONTROL: an empty message settles nothing", "", ""),
        ("CONTROL: a non-text message settles nothing", None, ""),
    ):
        check(label, R.message_coverage(root, [sha], msg), want)
    check(
        "CONTROL: an empty fix-set settles nothing",
        R.message_coverage(root, [], "x %s %s" % (sha[:10], key)),
        "",
    )
with tempfile.TemporaryDirectory() as td:
    root, sha = own_test_repo(td, "x = 1\n", MUT_SCRIPTS, touch_test=False)
    (root / "package.json").write_text("{not json")
    check(
        "CONTROL: an unreadable package.json never settles",
        R.message_coverage(root, [sha], "%s check:ci-guard-mutations-hooks" % sha[:10]),
        "",
    )
    (root / "package.json").unlink()
    check(
        "CONTROL: a missing package.json never settles",
        R.message_coverage(root, [sha], "%s check:ci-guard-mutations-hooks" % sha[:10]),
        "",
    )


# --- the stop path itself: _stop_reggate_detect settles a fix-set from the last message (review 3a66c50b.2)
def _stop_detect(td, message):
    """The fix-set verdict `_stop_reggate_detect` stores after a stop whose last message is `message`: ([] when the fix-set stays unsettled)."""
    import types

    import wl_checks

    root, sha = own_test_repo(td, "x = 1\n", MUT_SCRIPTS)
    # Rewind the marker to the seed so the fix commit is the unit asked about.
    seed = C._git(root, "rev-parse", "HEAD~1")
    wl = pathlib.Path(td) / "wl.jsonl"
    marker = R.reggate_path(wl, "abcd1234")
    state = {"head": seed, "seen_ticks": [], "fixsets": {}, "gate_runs": {}, "task_status": {}}
    R.save_reggate(marker, state)
    ns = {
        "event": {"last_assistant_message": message.replace("SHA", sha[:10])},
        "fold": types.SimpleNamespace(items=[]),
        "root": str(root),
        "session_id": "abcd1234",
        "state_doc": {},
        "worklist": wl,
    }
    wl_checks._stop_reggate_detect(ns)
    got, _forgot = R.load_reggate(marker)
    return [v.get("verdict", "") for v in got["fixsets"].values()]


check(
    "CONTROL: _stop_detect's docstring names the list it returns, not an empty string",
    '("" when' not in (_stop_detect.__doc__ or ""),
    True,
)

for label, msg, want_verdicts in (
    (
        "a message naming the fix sha and a real key settles it covered",
        "SHA check:ci-guard-mutations-hooks",
        ["covered"],
    ),
    ("CONTROL: a message naming only the sha settles nothing", "SHA landed", []),
    (
        "CONTROL: a message naming the key and another sha settles nothing",
        "deadbee check:ci-guard-mutations-hooks",
        [],
    ),
    ("CONTROL: an unknown key settles nothing", "SHA check:ci-no-such-gate", []),
):
    with tempfile.TemporaryDirectory() as td:
        check("stop path: " + label, _stop_detect(td, msg), want_verdicts)

if Tally.count < 147:
    Tally.fails += 1
    print(
        "FAIL  only %d control(s) ran; the file is not being executed as written" % Tally.count,
        file=sys.stderr,
    )

if Tally.fails:
    print("FAIL: %d of %d control(s) failed" % (Tally.fails, Tally.count), file=sys.stderr)
    sys.exit(1)
print("%d control(s) passed" % Tally.count)
