#!/usr/bin/env python3
"""Read-only facts for the command that starts the hand-run live checks: what each target allows, which checks can start, which old notes hold nothing any more, and what is running now.

    python3 scripts/dev/drill_facts.py --me <session prefix>

A hand-run check is an open plan step of the class HAND-DRILL (`wl_survey`, THE ACCEPT ROUTE): its proof is a command somebody runs on a real target, so the proof cycle collects nothing for it.

1. Limits: per target, from `tiers.live` of `.ci/config/proof-tiers.json`: its `access` entry (open or not, the route, the rulings, the rules) and the `protected` list `rediacc_ci.proof.protected` enforces. The `access` entries sit beside `targets` and not inside them, since a key of `targets` is a lane of the proof cycle and production is none. Whether a target is open is `wl_planbox.target_open`, the reading a note with a `target:` unblocker is judged by.
2. Startable hand-run checks: the free HAND-DRILL rows of a survey compiled now (`wl_survey.compile_survey`), per target. A step whose newest note names `target:<name>` is on the list of that target.
3. Notes to re-check: the open live steps whose newest note is `blocked` or `not-run` and is older than 24 h, or names no unblocker a reader can watch. A step whose unblocker is known not to have moved is only counted. STALE marks a reason the Limits table contradicts (`contradiction`), LIMIT one that names a protected repository.
4. Held by a cycle: the targets of the proof cycle that holds the proof tree, and every fleet or bench lock taken now, read from the kernel's lock table so that nothing is locked for the reading.
5. May a local run start: whether a full check run, a land, a VM run or a local release is going.
6. Runner items: the open `runner:<target>` and `runner-hold:<target>` items that still count.

Each table is one slice under its own time limit, run beside the others, so the whole run stays under the 60 s it is given. A slice that is cut or fails says so in its place. No file of the checkout, no lock and no ledger is written; the survey compiler refreshes its own scratch cache outside the checkout, as it does for every reader.
"""

from __future__ import annotations

import argparse
import collections
import datetime
import functools
import importlib
import importlib.util
import json
import os
import pathlib
import re
import sys
import threading
import time
from typing import Any

ROOT = pathlib.Path(__file__).resolve().parents[2]
_SPEC = importlib.util.spec_from_file_location(
    "unblock_facts", pathlib.Path(__file__).resolve().with_name("unblock_facts.py")
)
if _SPEC is None or _SPEC.loader is None:
    raise ImportError("cannot load unblock_facts.py")
UF: Any = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(UF)

# The compile took 11 to 26 s on 2026-12-23, and over 45 s once, right beside a whole-tree type check.
SURVEY_LIMIT_S = 52
NOTES_LIMIT_S = 55
SHORT_LIMIT_S = 20
OLD_NOTE_MIN = 24 * 60
# The rows one table prints before it counts the rest.
ROWS_SHOWN = 40
PAST_SHOWN = 6
TITLES = (
    "Limits",
    "Startable hand-run checks",
    "Notes to re-check",
    "Held by a cycle",
    "May a local run start",
    "Runner items",
)
ROUTED_RE = re.compile(r"^target:([a-z]+)$")
# A reason that says a target is out of reach, not that something on it is missing.
NO_ACCESS_RE = re.compile(
    r"\bmay not (?:use|touch|enter|reach)\b|\bforbidden\b|\boff[ -]limits\b|\bnot allowed\b"
    r"|\bneeds? (?:an? |the )?(?:\w+ ){0,2}(?:machine|repo) (?:or \w+ )?on\b"
    r"|\bneeds? (?:an? )?production (?:deploy|release|write)|\bmutates production\b",
    re.IGNORECASE,
)
# An unblocker that waits for a runner of another target. `next bench runner` waits for time, not for access.
OTHER_RUNNER_RE = re.compile(
    r"(?<!next )\b(?:bench|hostinger|vm|fleet|production|prod) runner\b|\brunner that owns a machine\b",
    re.IGNORECASE,
)
# The runner that wrote the note names its own target; that is not the target it lacks.
OWN_RUNNER_RE = re.compile(r"\b(?:this|the) \w+ runner\b", re.IGNORECASE)
FULL_CHECK_CLONE = "scripts/ci-runner/quick-clone.ts"
CHECK_RUNNER = "scripts/ci-runner/run.ts"
PROC = pathlib.Path("/proc")
LOCK_TABLE = PROC / "locks"


def _ci(name: str) -> Any:
    UF._PATHS.on_sys_path(ROOT / ".ci")
    return importlib.import_module("rediacc_ci." + name)


def guarded(fn):
    """`fn` with any failure turned into the error the slice runner prints: a gatherer names what it could not read and never dies of it."""

    @functools.wraps(fn)
    def run(*args):
        try:
            return fn(*args)
        except UF.SliceCutError:
            raise
        except Exception as exc:
            raise ValueError("%s: %s" % (type(exc).__name__, exc)) from exc

    return run


def section(title: str, got: dict) -> str:
    """One collected slice as its printed section."""
    out = ["## %s (%.1f s)" % (title, got["secs"]), *got["lines"]]
    if got["state"] == "cut":
        out.append("CUT at its %g s limit: what stands above is partial." % got["limit"])
    elif got["state"] == "error":
        out.append("NOT READ: " + got["error"].removeprefix("ValueError: "))
    return "\n".join(out) + "\n"


def _table(sink, head: tuple[str, ...], rows, limit: int | None = None) -> None:
    rows = list(rows)
    shown = rows if limit is None else rows[:limit]
    sink.out("| %s |" % " | ".join(head))
    sink.out("|%s" % ("---|" * len(head)))
    for row in shown:
        sink.check()
        sink.out("| %s |" % " | ".join(str(c) for c in row))
    if len(shown) < len(rows):
        sink.out("and %d more, not shown." % (len(rows) - len(shown)))


def _targets() -> tuple[str, ...]:
    return UF._hook("wl_survey").TARGETS


# ---- limits ------------------------------------------------------------------------


def _restart_text(rule: dict, now: datetime.datetime) -> str:
    protected = _ci("proof.protected")
    is_open = protected.window_open(rule, now)
    start, end = rule["restart_window"]
    last = datetime.datetime.strptime(end, "%H:%M").replace(tzinfo=datetime.UTC)
    last -= datetime.timedelta(minutes=protected.ROUND_MARGIN_MIN)
    return "%s to %s %s, begun by %s (%s now)" % (
        start,
        end,
        rule["time_zone"],
        last.strftime("%H:%M"),
        "open" if is_open else "closed",
    )


def read_limits(root: pathlib.Path, now: datetime.datetime) -> dict[str, dict[str, Any]]:
    """{target: {open, why, route, rulings, rules, repos, restart}} of the map under `root`. `open` and `why` are `wl_planbox.target_open`'s answer, the one a note's `target:` unblocker is judged by: True without an `access` entry, None (unknown) for a malformed one. A target that must carry a protected list and has no readable one is unknown too, since `protected.refusal` lets nothing run there."""
    protected = _ci("proof.protected")
    target_open = UF._hook("wl_planbox").target_open
    live = json.loads((root / protected.MAP_REL).read_text(encoding="utf-8"))["tiers"]["live"]
    out: dict[str, dict[str, Any]] = {}
    for target in _targets():
        is_open, why = target_open(root, target)
        access = live.get("access")
        entry = access.get(target) if isinstance(access, dict) else None
        entry = entry if isinstance(entry, dict) else {}
        got: dict[str, Any] = {
            "route": str(entry.get("route") or ""),
            "rulings": list(entry.get("rulings") or ()),
            "rules": list(entry.get("rules") or ()),
            "repos": [],
            "restart": "",
        }
        rule = (live.get("targets") or {}).get(target, {}).get("protected")
        if rule is not None or target in protected.REQUIRED:
            try:
                got["repos"] = [str(r) for r in rule["repos"]]
                got["restart"] = _restart_text(rule, now)
            except (ValueError, KeyError, TypeError) as exc:
                is_open, why = None, "the protected list cannot be read (%s)" % exc
            if not got["repos"]:
                is_open, why = None, "the protected list is missing or empty"
        out[target] = {**got, "open": is_open, "why": why}
    return out


@guarded
def slice_limits(sink, limits: dict[str, dict[str, Any]]) -> None:
    _table(
        sink,
        ("target", "open", "route", "never used", "full restart", "rules", "ruling"),
        (
            (
                target,
                "yes"
                if got["open"]
                else ("NO" if got["open"] is False else "UNKNOWN: " + got["why"]),
                got["route"] or "-",
                ", ".join(got["repos"]) or "-",
                got["restart"] or "-",
                "; ".join(got["rules"]) or "-",
                ", ".join(got["rulings"]) or "-",
            )
            for target, got in limits.items()
        ),
    )


# ---- the survey --------------------------------------------------------------------


class Survey:
    """The compiled survey two slices share: the first fills it, the second waits for it until the first one's limit."""

    def __init__(self, limit_s: float = SURVEY_LIMIT_S) -> None:
        self.done = threading.Event()
        self.model: Any = None
        self.deadline = time.monotonic() + limit_s

    def wait(self) -> Any:
        self.done.wait(max(self.deadline - time.monotonic(), 0))
        return self.model


def compile_model(me: str, items: list[dict]) -> Any:
    return UF._hook("wl_survey").compile_survey(ROOT, session=me, items=items)


def _step(row) -> str:
    return "%s#%s %s" % (row.base, row.sig, UF.cell(row.id, 24))


def _routed(note: dict | None) -> str:
    found = ROUTED_RE.match(str((note or {}).get("unblocker") or ""))
    return found[1] if found and found[1] in _targets() else ""


@guarded
def slice_checks(sink, survey: Survey, compile_now, notes: list[dict]) -> None:
    sv, pb = UF._hook("wl_survey"), UF._hook("wl_planbox")
    try:
        survey.model = compile_now()
    finally:
        survey.done.set()
    rows = [r for r in survey.model.rows if r.cls == sv.HAND_DRILL]
    newest = pb.newest_notes(notes)
    # The survey's own reading of a one-command accept: one backticked span, and it reads as a whole command.
    commands = {id(r): sv.accept_commands(r.block) for r in rows}
    single = {
        k for k, got in commands.items() if len(got) == 1 and sv.SHELL_COMMAND_RE.match(got[0])
    }
    lists: dict[str, list] = {t: [] for t in (*_targets(), "")}
    for r in rows:
        lists[_routed(newest.get((r.base, r.sig))) or r.drill_on].append(r)
    free = {t: [r for r in got if r.needs_met and not r.blockers] for t, got in lists.items()}
    summary = []
    for target, got in lists.items():
        held = survey.model.targets.get(target) or {}
        summary.append(
            (
                target or "several or none",
                len(free[target]),
                len(got),
                sum(1 for r in free[target] if id(r) in single),
                UF.cell("%s %s" % (held.get("state", "-"), held.get("note", "")), 90).strip(),
            )
        )
    _table(sink, ("target", "startable", "open", "one-command accept", "staffing"), summary)
    for target, got in free.items():
        if not got:
            continue
        sink.out("")
        sink.out("### " + (target or "several targets or none named"))
        got.sort(key=lambda r: (id(r) not in single, r.plan, r.sig))
        _table(
            sink,
            ("step", "needs" if target else "names", "one-command accept", "newest note"),
            (
                (
                    _step(r),
                    r.needs if target else ", ".join(sv.targets_named(r.block)) or "-",
                    UF.cell(commands[id(r)][0], 110) if id(r) in single else "-",
                    (newest.get((r.base, r.sig)) or {}).get("state", "-"),
                )
                for r in got
            ),
            ROWS_SHOWN,
        )


# ---- the notes ---------------------------------------------------------------------


def _protected_name(text: str, limits: dict[str, dict[str, Any]], targets) -> str:
    """`<repo> is protected on <target>` for the first protected repository `text` names, or "". The word rule is `protected._names`'s, so a host such as `x.rediacc.cloud` names none."""
    named = _ci("proof.protected")._names
    for target in targets:
        repo = named([text], limits[target]["repos"]) if limits[target]["repos"] else ""
        if repo:
            return "%s is protected on %s" % (repo, target)
    return ""


def contradiction(note: dict, block: str, limits: dict[str, dict[str, Any]]) -> str:
    """What the Limits table says to a note's reason: `STALE: <targets> open` when the note claims a target is out of reach that the table opens, `LIMIT: ...` when the note or the step names a protected repository of it, "" otherwise. A note that already names `target:<name>` is routed and carries no mark."""
    reason, unblocker = str(note.get("reason") or ""), str(note.get("unblocker") or "")
    if ROUTED_RE.match(unblocker):
        return ""
    if not (NO_ACCESS_RE.search(reason) or OTHER_RUNNER_RE.search(unblocker)):
        return ""
    claimed = "%s %s" % (OWN_RUNNER_RE.sub("", reason), unblocker)
    targets = UF._hook("wl_survey").targets_named(claimed)
    if not targets or not all(limits[t]["open"] for t in targets):
        return ""
    limit = _protected_name(
        " ".join((claimed, str(note.get("next") or ""), block)), limits, targets
    )
    return "LIMIT: " + limit if limit else "STALE: %s open" % ", ".join(targets)


def _watchable(note: dict) -> bool:
    """Whether a reader can see the note's unblocker move: a lease, an item, a box, a time or a push, or a target the step was handed to."""
    pb = UF._hook("wl_planbox")
    if _routed(note):
        return True
    try:
        return pb.parse_unblocker(note.get("unblocker"))[0] not in ("", "text", "operator")
    except pb.PlanBoxError:
        return False


@guarded
def slice_notes(sink, notes: list[dict], items: list[dict], survey: Survey, limits, now) -> None:
    sv, pb = UF._hook("wl_survey"), UF._hook("wl_planbox")
    newest = {
        key: note
        for key, note in pb.newest_notes(notes).items()
        if note.get("state") in ("blocked", "not-run")
    }
    model = survey.wait()
    blocks: dict[tuple[str, str], str] = {}
    if model is None:
        sink.out(
            "the survey was not read, so notes of ticked steps and of code steps are listed too."
        )
        blocks = dict.fromkeys(newest, "")
    else:
        blocks = {(r.base, r.sig): r.block for r in model.rows if r.cls in sv.LIVE_RUN_CLASSES}
    tip = pb.default_lease_tip(ROOT)
    groups: dict[tuple[str, ...], list[tuple[float, str, str]]] = collections.defaultdict(list)
    waiting = 0
    for (plan, sig), note in newest.items():
        sink.check()
        age = UF._stamp_min(str(note.get("at") or ""), now)
        if (plan, sig) not in blocks:
            continue
        if age is not None and age < OLD_NOTE_MIN and _watchable(note):
            continue
        mark = contradiction(note, blocks[plan, sig], limits)
        if not mark:
            status, why = pb.note_wait(ROOT, note, now=now, items=items, rows=notes, lease_tip=tip)
            if status == "waiting":
                waiting += 1
                continue
            mark = "moved: " + why if status == "moved" else "no reader can watch it"
        # `L2 needs a production deploy` and `P4 needs a production deploy` are one reason.
        reason = re.sub(r"^[A-Z][\w-]* (?=needs|mutates)", "", str(note.get("reason") or ""))
        key = (mark, str(note.get("state")), reason, str(note.get("unblocker") or "none"))
        groups[key].append((age or 0.0, plan, sig))
    if waiting:
        sink.out("%d older note(s) name an unblocker that has not moved; not listed." % waiting)
    total = sum(len(g) for g in groups.values())
    if not total:
        sink.out("none: no blocked or not-run note is ready to be looked at again.")
        return
    stale = sum(len(g) for key, g in groups.items() if key[0].startswith("STALE"))
    sink.out("%d of %d marked STALE: the Limits table contradicts the reason." % (stale, total))
    order = sorted(
        groups.items(),
        key=lambda kv: (
            not kv[0][0].startswith("STALE"),
            not kv[0][0].startswith("moved"),
            -max(kv[1])[0],
            kv[0],
        ),
    )
    _table(
        sink,
        ("mark", "note", "oldest", "reason", "unblocker", "steps"),
        (
            (
                UF.cell(key[0], 70),
                key[1],
                UF.fmt_age(max(got)[0]),
                UF.cell(key[2], 110),
                UF.cell(key[3], 60),
                _steps(got),
            )
            for key, got in order
        ),
        ROWS_SHOWN,
    )


def _steps(got: list[tuple[float, str, str]]) -> str:
    """`PLAN-a.md#<sig> #<sig>, PLAN-b.md#<sig>`: every step of a group, each plan named once."""
    plans: dict[str, list[str]] = {}
    for _age, plan, sig in sorted(got, key=lambda g: g[1:]):
        plans.setdefault(plan, []).append("#" + sig)
    return ", ".join(plan + " ".join(sigs) for plan, sigs in plans.items())


# ---- the host ----------------------------------------------------------------------


def lock_key(path: pathlib.Path) -> str:
    """`<major>:<minor>:<inode>` of a file, as the kernel's lock table writes it."""
    st = path.stat()
    return "%02x:%02x:%d" % (os.major(st.st_dev), os.minor(st.st_dev), st.st_ino)


def is_locked(path: pathlib.Path, table: pathlib.Path = LOCK_TABLE) -> bool:
    """Whether a process holds an flock on `path` now. OSError when the lock table cannot be read; a missing lock file is held by nobody."""
    try:
        key = lock_key(path)
    except FileNotFoundError:
        return False
    for line in table.read_text(encoding="utf-8").splitlines():
        words = line.split()
        if words[1:2] == ["FLOCK"] and key in words:
            return True
    return False


def _argv(pid: int, proc: pathlib.Path = PROC) -> list[str]:
    try:
        raw = (proc / str(pid) / "cmdline").read_bytes()
    except OSError:
        return []
    return [w.decode("utf-8", "replace") for w in raw.split(b"\0") if w]


def cycle_targets(argv: list[str]) -> list[str]:
    """The targets a running proof cycle covers, from its command line; every target of the cycle when it names none or cannot be read."""
    cycle = _ci("dev.proof_cycle")
    named = None
    if "cycle" in argv:
        try:
            named = cycle.parse(argv[argv.index("cycle") + 1 :])["targets"]
        except cycle.CycleRefusedError:
            named = None
    return list(named or cycle.known_targets())


def _holder(path: pathlib.Path) -> tuple[int, str]:
    lock = _ci("core.resource_lock")
    raw = path.read_bytes()
    return lock.payload_pid(raw), lock.describe_payload(raw)


@guarded
def slice_held(sink) -> None:
    lock = _ci("core.resource_lock")
    tree = lock.lock_path(_ci("dev.worktree_proof").LOCK_RESOURCE)
    rows = []
    if is_locked(tree):
        pid, said = _holder(tree)
        if "purpose proof cycle" in said or not pid:
            rows += [(t, "the proof cycle", said) for t in cycle_targets(_argv(pid))]
        else:
            rows.append(("none", "the proof tree is in use, no cycle", said))
    others = [("vm", lock.lock_path("fleet"))]
    bench = sorted(tree.parent.glob("rediacc-bench-*.lock"))
    others += [("bench", p) for p in bench]
    rows += [(t, "the lock " + p.name, _holder(p)[1]) for t, p in others if is_locked(p)]
    if rows:
        _table(sink, ("target", "held by", "holder"), rows)
    else:
        # A lock file appears with the first run that takes it, so none is an answer; the count keeps it apart from a scan that saw nothing.
        sink.out(
            "none: no proof cycle runs, the fleet lock is free, and of %d bench lock file(s) none is held."
            % len(bench)
        )
    sink.out("No lock covers hostinger or production outside a cycle: the runner items show those.")


def full_checks(proc: pathlib.Path = PROC) -> list[int]:
    """The pids of the full check runs going on this machine: the kept clone's driver, and the check runner with `--quick` or no option. A narrowed run is none. OSError when the process table cannot be read or lists no process, since this one is always in it."""
    checks = UF._hook("wl_checks")
    out = []
    pids = sorted(int(p.name) for p in proc.iterdir() if p.name.isdigit())
    if not pids:
        raise OSError("VACUOUS: %s lists no process" % proc)
    for pid in pids:
        argv = _argv(pid, proc)
        if checks.argv_runs(argv, (CHECK_RUNNER,)):
            last = max(i for i, w in enumerate(argv) if w.endswith(CHECK_RUNNER))
            options = argv[last + 1 :]
            if not options or "--quick" in options:
                out.append(pid)
        elif checks.argv_runs(argv, (FULL_CHECK_CLONE,)):
            out.append(pid)
    return out


def local_facts() -> dict[str, Any]:
    checks = UF._hook("wl_checks")
    fleet = _ci("core.resource_lock").lock_path("fleet")
    return {
        "full": full_checks(),
        "land": checks.land_running(str(ROOT)),
        "vm": _holder(fleet)[1] if is_locked(fleet) else "",
        "release": checks.release_local_running(str(ROOT)),
    }


@guarded
def slice_local_run(sink, read_facts) -> None:
    facts = read_facts()
    why = []
    if facts["full"]:
        why.append("a full check run is going (pid %s)" % ", ".join(map(str, facts["full"])))
    if facts["land"]:
        why.append("a land is running")
    if facts["vm"]:
        why.append("the VM fleet is in use (%s)" % facts["vm"])
    if facts["release"]:
        why.append("a local release is building")
    for reason in why:
        sink.out("no: " + reason)
    if not why:
        sink.out("yes: no full check run, land, VM run or local release is going.")
    sink.out("This binds VM checks and anything that builds here; the remote targets do not wait.")


# ---- the runner items --------------------------------------------------------------


@guarded
def slice_items(sink, items: list[dict], now: datetime.datetime) -> None:
    core, writers = UF._hook("wl_core"), UF._hook("wl_writersnow")
    rows, past = [], []
    for rec in items:
        if rec.get("state") not in writers.HOLD_STATES:
            continue
        own = str(rec.get("basetext") or rec.get("text") or "")
        targets = []
        # The hook reads the token from a note too, so an item can take a target over without naming it in its text.
        for part in (own, str(rec.get("lastnote") or ""), str(rec.get("lease_note") or "")):
            targets += writers.RUNNER_TOKEN_RE.findall(part)
            targets += [t for t, _until, _y in writers.hold_tokens(part) if t in _targets()]
        if not targets:
            continue
        # The hook's own reading of this one item; a lease that has not run out stands for its worker.
        until = core.parse_stamp(rec.get("until") or "")
        live = {rec.get("worker")} if until is not None and until > now else set()
        counts = writers.runner_status([rec], rec.get("owner"), now, live)
        idle = UF.fmt_age(UF._stamp_min(str(rec.get("upd") or ""), now))
        named = ", ".join(dict.fromkeys(targets))
        if counts:
            state = ", ".join(sorted({s for s, _n in counts.values()}))
            rows.append(
                (
                    "#%s" % rec.get("id"),
                    named,
                    state,
                    rec.get("owner"),
                    rec.get("worker") or "-",
                    idle,
                    UF.cell(own, 110),
                )
            )
        else:
            past.append("#%s (%s, idle %s)" % (rec.get("id"), named, idle))
    if rows:
        _table(sink, ("item", "target", "state", "session", "worker", "idle", "text"), rows)
    else:
        sink.out("none counts now.")
    if past:
        sink.out(
            "%d more are open but past their time and hold nothing, the newest last: %s."
            % (len(past), ", ".join(past[-PAST_SHOWN:]))
        )


# ---- the run -----------------------------------------------------------------------


def _items() -> list[dict]:
    items, problem = UF.load_items()
    if problem:
        raise ValueError(problem)
    return items


def older_survey() -> str:
    """Where the last written survey lists the same checks, for a run whose own compile was cut."""
    path, _text = UF.latest_survey()
    if not path:
        return "No written survey can be read either: run this script again."
    age = UF.fmt_age((time.time() - pathlib.Path(path).stat().st_mtime) / 60)
    return "Run this script again, or read `### HAND-DRILL` in %s, %s old." % (path, age)


def gather(me: str) -> list[str]:
    now = datetime.datetime.now(datetime.UTC)
    # Read once, by whichever slice asks first; a source that fails fails in every slice that needs it, and in no other.
    lock = threading.Lock()
    seen: dict[str, Any] = {}

    def once(name: str, read):
        with lock:
            if name not in seen:
                seen[name] = read()
            return seen[name]

    def items():
        return once("items", _items)

    def notes():
        return once("notes", lambda: UF._hook("wl_planbox").read_progress(ROOT))

    def limits():
        return once("limits", lambda: read_limits(ROOT, now))

    survey = Survey()
    fns = (
        (lambda s: slice_limits(s, limits()), SHORT_LIMIT_S),
        (
            lambda s: slice_checks(s, survey, lambda: compile_model(me, items()), notes()),
            SURVEY_LIMIT_S,
        ),
        (lambda s: slice_notes(s, notes(), items(), survey, limits(), now), NOTES_LIMIT_S),
        (slice_held, SHORT_LIMIT_S),
        (lambda s: slice_local_run(s, local_facts), SHORT_LIMIT_S),
        (lambda s: slice_items(s, items(), now), SHORT_LIMIT_S),
    )
    handles = [
        UF.start_slice(title, guarded(fn), limit)
        for title, (fn, limit) in zip(TITLES, fns, strict=True)
    ]
    out = []
    for h in handles:
        got = UF.collect(h)
        if h["name"] == TITLES[1] and got["state"] != "done":
            got["lines"].append(older_survey())
        out.append(section(h["name"], got))
    return out


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="drill_facts.py", description="Facts for hand-run checks")
    parser.add_argument("--me", required=True, help="the session prefix, 8 hex characters")
    args = parser.parse_args(argv)
    if not re.fullmatch(r"[0-9a-f]{8}", args.me):
        parser.error("--me takes the first 8 hex characters of the session id")
    for text in gather(args.me):
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
