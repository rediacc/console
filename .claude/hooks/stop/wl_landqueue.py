"""The land queue's dropped leases (worklist #ae2c208c): every finished lease with unlanded commits that no queue entry, deferral or hold accounts for.

WHY. A `land --batch` that defers a lease (a pick conflict, an open area, a held dependency) closes its queue entry, and before #ae2c208c the lease left the queue in silence: at 18:50Z on 2026-12-05 25 leases with unlanded commits were in no queue although each had been queued, and nothing named them. `land_queue` now records each deferral and lists it in `land --queue --status`; this module is the Stop hook's side, which names a lease that still slips through: unlanded, yet neither queued (an entry whose batch has not run or still runs), deferred-listed, held (a `worktree hold`) nor covered by an armed action.

The rows are the stop's own lease survey (`wl_worktrees.survey`): its `unlanded` rows already leave out the leases a live writer holds, the parked ones and the armed ones. A row in the `./run.sh worktree leases --json` shape (`unlanded` as `{repo: [sha]}` and a `hold`) is read too, so the same check runs over that listing by hand.

A second note (worklist #b3428729) covers the lease a batch deferred for the checkout's uncommitted work (`land_queue.DIRT_RE`): `dirt_deferred` names it with the dirty paths the deferral recorded and the command that queues it again, and `wl_checks.worktree_check` raises it under `worktree-unlanded`, in the Stop hook's own survey, so only the session that owns the lease reads it. A lease deferred for an open area with no repair is named by `area_lines`; every set-aside lease of the session, grouped by blocker, is named by `check_setaside` (PLAN-land-queue-speed.md LS3). The block comes once one such hold is older than DIRT_HOLD_SECONDS (30 minutes) and names the count held and the oldest age; a younger hold is advice (`check_dirt_advice`, `dirt_advice_lines`).

A third note (fable brief 1, hole 4) covers the lease the drainer's refresh left in a rebase conflict, deferred `needs-hand-resolution: <paths>; ...` (`land_queue.py`, the hand-off after a batch): `check_hand` names it and `hand_lines` gives one order line per lease, naming its paths and the `./run.sh worktree refresh <id> --resolve` a writer runs.

A third check (worklist a43284ad) covers the lease a batch refused before any pick for STAGED CHANGES (`land_queue.STAGED_RE`). On 2026-12-07 28 leases deferred for hours on plan records this session's own `worklist.py --plan-tick ... --write` had staged, and the only sign was the deferral reason in the queue log: the unlanded-lease block was held as "reported, not blocked" while the index was staged. `staged_report` reads each named checkout's stage now, says who staged it as far as the paths tell (every path a record of .ci/policy/record-paths.json: a record verb), and gives the ready commit command, with the render recipe of `.ci/config/generated-artifacts.json` when QUEUE.md or INDEX.md is among them (the plan-record hook refuses a stale render). `wl_checks.worktree_check` blocks on it under `worktree-unlanded`. A stage that is already gone raises nothing only while the drainer will queue the lease again by itself; with no drainer running, its stage requeues spent or its state unreadable, the stop names why and the queue command (review 6a70ec75.1).

    python3 .claude/hooks/stop/wl_landqueue.py <leases.json|->   # names the dropped leases, exit 1 when any
"""

from __future__ import annotations

import dataclasses
import datetime
import hashlib
import importlib.util
import json
import pathlib
import re
import shlex
import sys
from typing import Any

import wl_core

_SYSPATH_HOP = pathlib.Path(__file__).resolve().parents[2] / "rediacc_hooks" / "syspath.py"


def _land_queue():
    """`rediacc_ci.dev.land_queue` through the canonical `.claude` hop's scoped `.ci` loader. Raises ImportError when it cannot load."""
    spec = importlib.util.spec_from_file_location("_wl_landqueue_syspath", _SYSPATH_HOP)
    if spec is None or spec.loader is None:
        raise ImportError("no loadable %s" % _SYSPATH_HOP)
    hop = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(hop)
    return hop.import_from_ci("rediacc_ci.dev.land_queue")


def reading(lq, name, common):
    """`lq.<name>(common)` (`fold`, `deferred_leases`, `queued_ids`, `set_aside_ids`), read once per run (`wl_core.run_memo`) while the queue's event log stands: one stop parsed that log 25 times. Each caller gets its own container and its own rows."""
    log = pathlib.Path(common) / str(getattr(lq, "QUEUE", ""))
    got = wl_core.memoized(
        ("land-queue", id(lq), name, str(common), wl_core.file_sig(log)),
        lambda: getattr(lq, name)(common),
    )
    return {k: dict(v) for k, v in got.items()} if isinstance(got, dict) else set(got)


def _syspath_ci(module):
    """`module` (a `rediacc_ci.*` name) through the same scoped `.ci` loader as `_land_queue`."""
    spec = importlib.util.spec_from_file_location("_wl_landqueue_syspath", _SYSPATH_HOP)
    if spec is None or spec.loader is None:
        raise ImportError("no loadable %s" % _SYSPATH_HOP)
    hop = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(hop)
    return hop.import_from_ci(module)


# `worktree_land_run.REPAIR_ALL`: a repair entry of every open area.
_REPAIR_ALL = "all"


def _has_commits(row):
    for key in ("commits", "unlanded"):
        value = row.get(key)
        if isinstance(value, dict) and any(value.values()):
            return True
    return False


def dropped(rows, queued, deferred, held=()):
    """The ids of `rows` with unlanded commits that are not in `queued`, `deferred` or `held`, and carry no `hold` of their own, in row order."""
    skip = set(queued) | set(deferred) | set(held)
    return [
        str(row["id"])
        for row in rows
        if row.get("id") and _has_commits(row) and not row.get("hold") and row["id"] not in skip
    ]


def _lease_id(raw) -> str:
    """A queue id as the lease id: an entry enqueued by its tree path (`land --queue /abs/.claude/worktrees/<id>`) names the lease by that path's last part, so a reader keyed on the lease id finds it (2026-12-13: entry 1634 listed d778be9d-1525 by path and its item read as unstaffed)."""
    text = str(raw).rstrip("/")
    return text.rsplit("/", 1)[-1] if "/" in text else text


def _queued(lq, common):
    """The lease ids of the entries whose batch has not run or still runs, each reduced with `_lease_id`, minus the leases the queue set aside (`set_aside_ids`, raw ids reduced the same way: a later `deferred` event, so the open entry no longer holds them: worklist #5bd74c9a, entries 1539 and 1635)."""
    aside = {_lease_id(i) for i in reading(lq, "set_aside_ids", common)}
    return {_lease_id(i) for i in reading(lq, "queued_ids", common)} - aside


def queue_view(common):
    """`(queued ids, {deferred id: entry})` of the land queue under the git common dir `common`."""
    lq = _land_queue()
    return _queued(lq, common), {
        _lease_id(k): v for k, v in reading(lq, "deferred_leases", common).items()
    }


def revive(common):
    """Start the land queue's drainer again when it died with work owed (`land_queue.revive_drainer`, the second net after its watchdog): the line saying so, or "" when nothing was started. A watchdog killed with its whole process group left the queue idle until the next enqueue or `land --queue --status`, so the Stop hook runs this net every stop (fable report of lease agent-a663e0f734828c391, 2026-12-21)."""
    return _land_queue().revive_drainer(common)


def revive_note(root):
    """The Stop hook's one line for `revive` under the checkout `root`: its line, "" when nothing was started, or the raise named as a note, so a broken queue reader never stops the worktree check (review fe113538.1)."""
    try:
        lq = _land_queue()
        # The common dir is read from the .git files (wl_core._repo_git_dirs), never by a git process: the Stop hook's git budget (test_wl_stop_speed_git.py) admits no new git site.
        dirs = wl_core._repo_git_dirs(root)
        if dirs is None:
            return "drainer: the revive check could not run: no git dir above %s" % root
        return lq.revive_drainer(dirs[1])
    except Exception as exc:
        return "drainer: the revive check raised %s: %s" % (type(exc).__name__, str(exc)[:160])


def check(got, common):
    """The dropped lease ids of a stop's survey `got` (its `unlanded` rows; `parked` and `armed` ids count as held)."""
    queued, deferred = queue_view(common)
    held = [p.get("id") for p in got.get("parked") or ()] + [
        a.get("id") for a in got.get("armed") or ()
    ]
    return dropped(got.get("unlanded") or (), queued, deferred, held)


# A deferral reason that is a hold (`worktree hold ... --never` or an item hold): the lease never lands on purpose.
HELD_DEFERRAL = "is held for "


def land_waiting(common):
    """The lease ids the land queue under `common` still attends to: an entry whose batch has not run or still runs while the drainer lives (the same reading as `covered`), or a deferral that is not a hold (`HELD_DEFERRAL`: the lease never lands on purpose). The queue's own readers (`queued_ids`, `_drainer_alive`, `deferred_leases`) decide; a lease that landed, is held never-land or left the queue is not listed, nor a queued one whose drainer is dead, since nothing runs its entry. Raises when the queue cannot be read."""
    lq = _land_queue()
    out = _queued(lq, common) if lq._drainer_alive(common) else set()
    for lease_id, entry in reading(lq, "deferred_leases", common).items():
        if not str((entry or {}).get("why") or "").startswith(HELD_DEFERRAL):
            out.add(_lease_id(lease_id))
    return out


def queued_alive(common):
    """The lease ids of the land queue's pending or running entries under `common` while a drainer lives, else the empty set. Deferrals are not queued and never count (unlike `land_waiting`)."""
    lq = _land_queue()
    return _queued(lq, common) if lq._drainer_alive(common) else set()


def live_entries(common):
    """`({lease id: (entry number, state)}, drainer alive)` under the git common dir `common`: every lease of an entry whose batch has not run yet or still runs (pending, or running with no `batch` event, the reading of `queued_ids`), each with the first such entry that lists it, and whether a drainer holds its lock now. A lease the queue set aside (`set_aside_ids`: its latest event is a `deferred` one) is not listed even while an entry that still names it is open, since a fresh `--queue` may take it. Keys are lease ids: a path-enqueued id is reduced through `_lease_id`, on both the entries and the set-aside ids, before they are compared. One fold of the queue log."""
    lq = _land_queue()
    out: dict[str, tuple] = {}
    entries = reading(lq, "fold", common)
    aside = {_lease_id(i) for i in lq.set_aside_ids(common, entries)}
    for n, entry in sorted(entries.items(), key=lambda kv: str(kv[0]).zfill(12)):
        if entry.get("state") == "done" or "batch_rc" in entry:
            continue
        for lease_id in entry.get("ids") or ():
            if _lease_id(lease_id) in aside:
                continue
            out.setdefault(_lease_id(lease_id), (n, entry.get("state") or "pending"))
    return out, bool(lq._drainer_alive(common))


# `live_entries_at` per root for this process: the Stop hook is one process per stop, and three of its readers (the plan enforcement, the store freshness, the judge's STAFFING) ask the same question, so the queue log (1.3 MB, about 7,800 events on 2026-12-11) is folded once per stop (finding #01255fc2).
_LIVE_ENTRIES: dict[str, Any] = {}


def live_entries_at(root):
    """`live_entries` for the project at `root`, or None when the queue cannot be read (no git common dir, git cannot run, an unreadable event log). Read once per root per process (`_LIVE_ENTRIES`); `_LIVE_ENTRIES.clear()` forgets it."""
    key = str(root)
    if key in _LIVE_ENTRIES:
        return _LIVE_ENTRIES[key]
    got = None
    try:
        answer = wl_core.git_run(
            root, ["rev-parse", "--path-format=absolute", "--git-common-dir"], timeout=20
        )
        if answer is not None:
            code, out = answer
            text = out.decode("utf-8", "surrogateescape").strip()
            if code == 0 and text:
                got = live_entries(pathlib.Path(text))
    except (OSError, ValueError, RuntimeError, ImportError) as exc:
        print(
            "wl_landqueue: the land queue under %s cannot be read (%s: %s); no lease counts as queued"
            % (root, type(exc).__name__, exc),
            file=sys.stderr,
        )
    _LIVE_ENTRIES[key] = got
    return got


def queued_alive_at(root):
    """`queued_alive` for the project at `root`, or the empty set when the queue cannot be read (the caller then treats no box as in flight). Read through `live_entries_at`, so the stop folds the queue once."""
    got = live_entries_at(root)
    if not got:
        return set()
    entries, drainer = got
    return set(entries) if drainer else set()


def land_waiting_at(root):
    """`land_waiting` for the project at `root`, or None when the queue cannot be read (no git common dir, git cannot run, an unreadable event log): the caller then falls back to the lease's `until` stamp."""
    try:
        answer = wl_core.git_run(
            root, ["rev-parse", "--path-format=absolute", "--git-common-dir"], timeout=20
        )
        if answer is None:
            return None
        code, out = answer
        text = out.decode("utf-8", "surrogateescape").strip()
        if code != 0 or not text:
            return None
        return land_waiting(pathlib.Path(text))
    except (OSError, ValueError, RuntimeError, ImportError) as exc:
        print(
            "wl_landqueue: the land queue under %s cannot be read (%s: %s); falling back to the lease's until stamp"
            % (root, type(exc).__name__, exc),
            file=sys.stderr,
        )
        return None


def repair_entries(lq, common):
    """`{area: (entry number, state, lease ids)}` of the first repair entry (its `repairs`: a `Land-Repair:` trailer or `--repair`) per area, `all` included, whose batch has not run or still runs: the entries `land_queue.queued_repairs` counts."""
    out: dict[Any, Any] = {}
    for n, entry in sorted(reading(lq, "fold", common).items()):
        if entry.get("state") == "done" or "batch_rc" in entry:
            continue
        for area in entry.get("repairs") or ():
            out.setdefault(area, (n, entry.get("state") or "pending", list(entry.get("ids") or ())))
    return out


def direct_repair_areas(lq, common):
    """The areas (and `all`) a hand-run landing that is alive right now repairs: a lease a live land covers (`land_phase.running_leases`, read from the land lock and the check markers, so no git runs while none lives) whose unlanded commits carry `Land-Repair: <area>` (`lq.lease_repair_trailers`). `./run.sh worktree land <lease> --all` is no queue entry (`.claude/commands/r-unblock.md` prescribes it when a repair sits behind its own area), and `repair_entries` never saw it: the stop kept ordering a repair already running. A dead or finished land holds no lock and no marker, and a trailer that cannot be read names no area."""
    try:
        running = _syspath_ci("rediacc_ci.dev.land_phase").running_leases(common)
    except (ImportError, OSError):
        return set()
    areas = set()
    for lease_id in sorted(running):
        try:
            areas.update(lq.lease_repair_trailers(common, [lease_id]))
        except (RuntimeError, OSError):
            continue
    return areas


def queued_trailer_areas(lq, common):
    """The areas (and `all`) a queued or running entry's leases repair by their `Land-Repair:` trailers (`lq.lease_repair_trailers`), whether or not the entry was queued with `--repair`: `./run.sh worktree land --queue <lease>` on a repair lease records no `repairs` when the lease was already queued, and `repair_entries` then never saw it (live case 2026-12-11: area plan:PLAN-settings-ui-gates.md, repair lease d778be9d-1387 pending in an untagged entry, the stop ordered a repair of the wrong lease). Only while the drainer lives (`covered` gates its queued set the same way). Git runs per queued lease; callers ask only once a lease is deferred behind an open area."""
    if not lq._drainer_alive(common):
        return set()  # a dead drainer starts no entry, so nothing queued repairs anything
    areas = set()
    seen = set()
    for _n, entry in sorted(reading(lq, "fold", common).items()):
        if entry.get("state") == "done" or "batch_rc" in entry:
            continue
        for lease_id in entry.get("ids") or ():
            if lease_id in seen:
                continue
            seen.add(lease_id)
            try:
                areas.update(lq.lease_repair_trailers(common, [lease_id]))
            except (RuntimeError, OSError):
                continue
    return areas


def covered(rows, common):
    """`{lease id: why}` of the `rows` the land queue already attends to, so no second landing or repair is ordered beside it: an entry whose batch has not run or still runs while the drainer lives (`pending`/`running`), a deferral recorded for a hold (`HELD_DEFERRAL`), a deferral behind an open area a repair entry is pending or running for (worklist #e56c7d4e: the stop ordered `--repair family:ci-i18n` beside `1000 pending d778be9d-1155 repairs family:ci-i18n`), and a deferral behind an area the green marker no longer holds open, which the drainer queues again after its next batch and whose `--repair` the enqueue refuses. A deferral behind an open area that a live hand-run landing repairs (`direct_repair_areas`) is covered too, when no repair entry is.
    A finished lease with no entry, a dead drainer, or any other deferral (an open area no repair entry, hand-run landing or queued `Land-Repair:` lease covers, a pick conflict, uncommitted work, a dependency) is not covered: nothing attends to it."""
    lq = _land_queue()
    queued = _queued(lq, common) if lq._drainer_alive(common) else set()
    deferred = reading(lq, "deferred_leases", common)
    held_on = {}
    for row in rows:
        hit = lq.AREA_HOLD_RE.match(str((deferred.get(row.get("id")) or {}).get("why") or ""))
        if hit:
            held_on[row["id"]] = hit.group(1)
    repairs = repair_entries(lq, common) if held_on else {}
    direct = (
        direct_repair_areas(lq, common) | queued_trailer_areas(lq, common) if held_on else set()
    )
    opened = lq.open_areas(common) if held_on else set()
    out = {}
    for row in rows:
        lease_id = row.get("id")
        if not lease_id:
            continue
        if lease_id in queued:
            out[lease_id] = "queued, the drainer is running"
            continue
        why = str((deferred.get(lease_id) or {}).get("why") or "")
        if why.startswith(HELD_DEFERRAL):
            out[lease_id] = "held, never lands: %s" % why[:100]
            continue
        area = held_on.get(lease_id)
        if area is None:
            continue
        repair = repairs.get(area) or repairs.get(_REPAIR_ALL)
        if repair is None and {area, _REPAIR_ALL} & direct:
            out[lease_id] = (
                "deferred behind %s; a landing or queued lease repairs it by its Land-Repair trailer"
                % area
            )
        elif repair is not None:
            out[lease_id] = "deferred behind %s; repair entry %d (%s) is %s for it" % (
                area,
                repair[0],
                " ".join(repair[2]),
                repair[1],
            )
        elif area not in opened:
            out[lease_id] = (
                "deferred behind %s, which the green marker no longer holds open; the drainer queues it again after its next batch"
                % area
            )
    return out


AREA_GATES_RE = re.compile(r"\(gate\(s\) ([^)]*)\)")


def area_deferred(rows, common):
    """`[(lease id, area, gates)]` of the `rows` the newest batch that saw them deferred behind an open area's repair batch (`land_queue.AREA_HOLD_RE` on the reason; `gates` is the text after "gate(s)" in it, or ""), in row order, and only while the green marker still holds that area open (`land_queue.open_areas`) and no repair entry is pending or running for it and no live hand-run landing repairs it (`direct_repair_areas`; `covered` names those): a lease whose area has closed since is not named here, and `covered` says the drainer queues it again. Both a queue entry's batch and a batch started by hand record their deferrals in the queue's event log."""
    lq = _land_queue()
    deferred = reading(lq, "deferred_leases", common)
    opened = lq.open_areas(common)
    repairs = repair_entries(lq, common)
    direct = None
    out = []
    for row in rows:
        why = str((deferred.get(row.get("id")) or {}).get("why") or "")
        hit = lq.AREA_HOLD_RE.match(why)
        if not (
            hit and hit.group(1) in opened and not ({hit.group(1), _REPAIR_ALL} & set(repairs))
        ):
            continue
        if direct is None:
            direct = direct_repair_areas(lq, common) | queued_trailer_areas(lq, common)
        if not ({hit.group(1), _REPAIR_ALL} & direct):
            gates = AREA_GATES_RE.search(why)
            out.append((str(row["id"]), hit.group(1), gates.group(1) if gates else ""))
    return out


def area_lines(found, me):
    """The note naming each lease deferred behind an open area with its gate and the repair command, in place of a batch landing, or "" when none."""
    if not found:
        return ""
    rows = "\n".join(
        "  %s: waits on area %s%s: fix that gate directly in the main checkout (writers-now section 2); a lease that already carries the fix lands with ./run.sh worktree land --queue %s --me %s --repair %s"
        % (lease_id, area, " (gate %s)" % gates if gates else "", lease_id, me, area)
        for lease_id, area, gates in found
    )
    return (
        "UNLANDED LEASE, deferred behind an open area (%d): a batch landing defers them again until that area's repair batch runs.\n%s"
        % (len(found), rows)
    )


# A dirty path that has held a lease this long blocks the stop; a younger hold is advice (fable brief 1, hole 2: 69 "stop: dirty" lines, 11 leases waiting a median 24.9 h, and no stop said how long).
DIRT_HOLD_SECONDS = 30 * 60


@dataclasses.dataclass
class DirtHold:
    """One lease the checkout's uncommitted work holds: its id, the dirty paths and `at`, the deferral's stamp as the queue wrote it ("" when none). It unpacks as the `(lease id, paths)` pair every caller reads (`wl_checks.worktree_check`)."""

    lease_id: str
    paths: list[str]
    at: str = ""

    def __iter__(self):
        return iter((self.lease_id, self.paths))


def _utcnow():
    return datetime.datetime.now(datetime.UTC)


def _held_seconds(hold, now):
    """Seconds since the deferral of `hold`, or None when its stamp is absent or does not parse."""
    try:
        at = datetime.datetime.strptime(str(getattr(hold, "at", "")), "%Y-%m-%dT%H:%M:%S%z")
    except ValueError:
        return None
    return (now - at).total_seconds()


def _oldest(found, now):
    """The oldest hold's age as text ("31 min", "2 h 5 min"), or "an unknown time" when no hold carries a readable stamp."""
    ages = [s for s in (_held_seconds(h, now) for h in found) if s is not None]
    if not ages:
        return "an unknown time"
    minutes = int(max(ages) // 60)
    return "%d h %d min" % divmod(minutes, 60) if minutes >= 60 else "%d min" % minutes


def dirt_deferred(rows, deferred, dirt_re=None):
    """`[DirtHold(lease id, [dirty paths], at)]` of the `rows` with unlanded commits that a batch deferred for the checkout's uncommitted work (`land_queue.DIRT_RE` on the deferral's reason, whose group `land_queue.dirt_paths` reduces to its path-shaped words), in row order. A lease deferred for any other reason (an open area, a pick conflict) is not named: those have their own cure."""
    out: list[Any] = []
    if not deferred:
        return out
    pattern = dirt_re or _land_queue().DIRT_RE
    for row in rows:
        entry = deferred.get(row.get("id")) if row.get("id") else None
        if entry is None or not _has_commits(row):
            continue
        hit = pattern.match(str(entry.get("why") or ""))
        if hit:
            out.append(
                DirtHold(str(row["id"]), dirt_paths(hit.group(1)), str(entry.get("at") or ""))
            )
    return out


def _stop_prose_words():
    """The words of the prose that `land_preflight.preflight_lines` writes before the paths of each dirty-state `stop:` line (`dirty overlap between the checkout and the planned picks:`, `dirty generator input:`, `dirty submodule checkout:`), read from the writer by rendering each line over a sentinel path, so a reworded line needs no edit here. Raises when `land_preflight` cannot load."""
    lp = _syspath_ci("rediacc_ci.dev.land_preflight")
    mark = "\0"
    lines = lp.preflight_lines([mark], [mark], generator_inputs=(mark,), dirty_submodules=(mark,))
    words = set()
    for line in lines:
        words.update(line.split(": ", 1)[-1].replace(mark, " ").split())
    return frozenset(words)


def dirt_paths(group):
    """The dirty paths of a dirt deferral's parenthesised group (`land_queue.DIRT_RE` group 1). `worktree_land_run._preflight` splits each `stop:` line at its first `: `, so a deferral it wrote carries the line's prose words beside the paths (lease d778be9d-1169, 2026-12-09: `.ci/config/cloud-inventory.json and between checkout dirty overlap picks: planned the`, #d32b3f67); those words (`_stop_prose_words`) are dropped and the paths kept in order. The queue log is append-only, so a deferral already written that way reads right too."""
    prose = _stop_prose_words()
    return [w for w in dict.fromkeys(str(group or "").split()) if w not in prose]


def asked_about(found, items, session_id, window_min=None, age_min=None):
    """The subset of `found` (`dirt_deferred`) that an open deferral of ANOTHER session (`items`, the worklist records; state `?`, tagged to a session other than `session_id`, never this session's own or an untagged one, which the agent could file to silence the block) answers while its DEFAULT window is open: one whose text carries a `DEFAULT:` and names every lease id of `found` as a whole word, or names every dirty path of `found`, stands the whole set down, because the operator has been asked about exactly this. A deferral past `window_min` minutes (its `upd` stamp, `age_min` reading it) answers nothing: its DEFAULT is due. Returns `[]` when no deferral answers."""
    if not found:
        return []
    if window_min is None:
        import wl_store

        window_min = wl_store.DEFER_WINDOW_MIN
    age_min = age_min or wl_core.stamp_age_min
    ids = {h.lease_id for h in found}
    paths = {p for h in found for p in h.paths}
    for rec in items or ():
        # Only a peer's item counts: this session writes its own `[?]` items, so one naming the lease would let the agent silence the block by filing it (review b543da03.1).
        if (
            rec.get("state") != "?"
            or rec.get("owner") is None
            or wl_core.owned_by_me(rec.get("owner"), session_id)
        ):
            continue
        age = age_min(rec.get("upd", ""))
        # An unreadable stamp is no open window: `dirt_split` also reads an age nobody can read as an old one.
        if age is None or age >= window_min:
            continue
        text = " ".join(str(rec.get(k) or "") for k in ("text", "lastnote"))
        # A deferral with no DEFAULT never executes, so it could only silence the block (review 21f0df86.1).
        if not wl_core.DEFAULT_TOKEN.search(text):
            continue
        words = set(re.findall(r"[\w./@-]+", text))
        if ids <= words or (paths and paths <= words):
            return list(found)
    return []


def dirt_split(found, now=None, limit=DIRT_HOLD_SECONDS):
    """`(block, advise)` over `found` (`dirt_deferred`): every hold goes to `block` once any one of them has held its lease over `limit` seconds or carries no readable stamp (an age nobody can read is not a young one), and to `advise` otherwise. One of the two is always empty."""
    now = now or _utcnow()
    ages = [_held_seconds(h, now) for h in found]
    if any(a is None or a > limit for a in ages):
        return list(found), []
    return [], list(found)


def check_dirt(got, common, now=None, items=(), session_id=""):
    """The holds of `dirt_deferred` over a stop's survey `got` (its `unlanded` rows, which leave out the leases a live writer holds, the parked ones and the armed ones: the session's own finished leases) that block the stop: all of them once one has held its lease over DIRT_HOLD_SECONDS, else none (`check_dirt_advice` names those). None of them block while an open deferral of another session in `items` answers them (`asked_about`); `check_dirt_advice` carries them then."""
    _queued, deferred = queue_view(common)
    found = dirt_deferred(got.get("unlanded") or (), deferred)
    if asked_about(found, items, session_id):
        return []
    return dirt_split(found, now or _utcnow())[0]


def check_dirt_advice(got, common, now=None, items=(), session_id=""):
    """The holds of `dirt_deferred` over `got` that are advice: all of them while none has held its lease over DIRT_HOLD_SECONDS or while an open deferral of another session in `items` answers them (`asked_about`), else none (`check_dirt` blocks on those)."""
    _queued, deferred = queue_view(common)
    found = dirt_deferred(got.get("unlanded") or (), deferred)
    if asked_about(found, items, session_id):
        return found
    return dirt_split(found, now or _utcnow())[1]


def _dirt_rows(found):
    return "\n".join(
        "  %s: %s" % (lease_id, ", ".join(paths) or "(no path named)") for lease_id, paths in found
    )


def dirt_lines(found, me, now=None):
    """The block naming each lease deferred for uncommitted work with its dirty paths, the count held and the oldest hold's age, and the command that queues them again, or "" when none."""
    if not found:
        return ""
    ids = " ".join(lease_id for lease_id, _paths in found)
    now = now or _utcnow()
    # `dirt_split` blocks on a hold past the limit or on one whose stamp cannot be read; the line says which, so an unreadable stamp is never reported as an age over the limit.
    ages = [_held_seconds(h, now) for h in found]
    unread = sum(1 for a in ages if a is None)
    reasons = []
    if any(a is not None and a > DIRT_HOLD_SECONDS for a in ages):
        reasons.append("over the %d min limit" % (DIRT_HOLD_SECONDS // 60))
    if unread:
        reasons.append(
            "%d hold(s) with no readable deferral stamp, whose age nobody can read" % unread
        )
    why = "; ".join(reasons) or "under the %d min limit" % (DIRT_HOLD_SECONDS // 60)
    return (
        "LAND QUEUE SET ASIDE %d lease(s) for uncommitted work in the checkout; each waits until its owner commits or reverts the paths named, and none lands before then (%d lease(s) held, oldest held %s, %s):\n%s\n"
        "  once the paths are committed or put back to HEAD by their owner, queue again: ./run.sh worktree land --queue %s --me %s"
        % (
            len(found),
            len(found),
            _oldest(found, now),
            why,
            _dirt_rows(found),
            ids,
            me,
        )
    )


def dirt_advice_lines(found, me, now=None, asked=False):
    """The advisory note for holds younger than DIRT_HOLD_SECONDS, or held back by an open deferral that asks the operator (`asked`, from `asked_about`), with the same rows and command as `dirt_lines`, or "" when none."""
    if not found:
        return ""
    ids = " ".join(lease_id for lease_id, _paths in found)
    when = (
        "an open deferral of another session asks the operator about it, so this does not block until its DEFAULT window closes"
        if asked
        else "this blocks the stop at %d min" % (DIRT_HOLD_SECONDS // 60)
    )
    return (
        "land queue: %d lease(s) held by uncommitted work in the checkout, oldest held %s; %s:\n%s\n"
        "  once the paths are committed or put back to HEAD by their owner, queue again: ./run.sh worktree land --queue %s --me %s"
        % (
            len(found),
            _oldest(found, now or _utcnow()),
            when,
            _dirt_rows(found),
            ids,
            me,
        )
    )


# The reason `land_queue` records for a refresh whose rebase conflicted (`needs-hand-resolution: <paths>; <tail>`): the drainer never resolves code, so a writer must.
HAND_PREFIX = "needs-hand-resolution:"


def hand_deferred(rows, deferred):
    """`[(lease id, [conflicted paths])]` of the `rows` with unlanded commits whose deferral reason starts HAND_PREFIX, in row order; the paths are the words between the prefix and the first `;`."""
    out = []
    for row in rows:
        entry = (deferred or {}).get(row.get("id")) if row.get("id") else None
        if entry is None or not _has_commits(row):
            continue
        why = str(entry.get("why") or "")
        if why.startswith(HAND_PREFIX):
            out.append((str(row["id"]), why[len(HAND_PREFIX) :].split(";", 1)[0].split()))
    return out


def check_hand(got, common):
    """`hand_deferred` over a stop's survey `got` (its `unlanded` rows)."""
    _queued, deferred = queue_view(common)
    return hand_deferred(got.get("unlanded") or (), deferred)


def hand_lines(found, me):
    """One order line per lease a refresh left in a pick conflict: the lease, its paths, and the `refresh --resolve` a writer runs; or "" when none."""
    if not found:
        return ""
    rows = "\n".join(
        "  %s (%s): start a writer in the lease to run `./run.sh worktree refresh %s --resolve`, settle those paths in the lease tree, run it again, then queue it with ./run.sh worktree land --queue %s --me %s"
        % (lease_id, ", ".join(paths) or "no path named", lease_id, lease_id, me)
        for lease_id, paths in found
    )
    return (
        "LAND QUEUE NEEDS A HAND RESOLUTION for %d lease(s): the drainer's refresh met a rebase conflict and never resolves code itself.\n%s"
        % (len(found), rows)
    )


# ---- THE PENDING-TICK ROWS A LANDING KEPT (worklist #a43284ad). Since commit 4060fe175c a landing's after-picks step (`worktree_land_run._apply_ticks`) keeps a refused row in the queue instead of failing (a row of no writer of the landing, or a standing refusal: an investigation owed), and names it once in the landing log's `kept:` line. The lead reads that log only when a landing fails, so the Stop hook names each such row under `ticks-kept`. A row is "kept" when `wl_planbox.readiness` gives it the verdict `--apply-ticks --write` refuses: `owed` or `refused`.
KEPT_VERDICTS = ("refused", "owed")


@dataclasses.dataclass
class KeptTick:
    """One pending-tick row the queue keeps: its queue key, `<plan>#<sig> <state>` label, the reporting writer (the last 12 of its agent id), the readiness verdict and its reason, the queue stamp, and `sig`, the row's identity for the once-per-context latch (the key with the verdict and reason, so a changed refusal is named again)."""

    key: str
    label: str
    agent: str
    verdict: str
    why: str
    at: str
    sig: str


def kept_ticks(verdicts):
    """The kept rows of `verdicts`, `[(row, (verdict, detail, picks))]` as `wl_planbox.pending_rows` and `readiness` give them, oldest first."""
    out = []
    for row, (verdict, detail, _picks) in verdicts:
        if verdict not in KEPT_VERDICTS:
            continue
        key = str(row.get("key") or "")
        out.append(
            KeptTick(
                key=key,
                label="%s#%s %s" % (row.get("plan"), row.get("sig"), row.get("state")),
                agent=str(row.get("agent") or "?")[-12:],
                verdict=verdict,
                why=str(detail or ""),
                at=str(row.get("at") or ""),
                sig=hashlib.sha1(
                    "\x00".join((key, verdict, str(detail or ""))).encode("utf-8")
                ).hexdigest()[:16],
            )
        )
    return out


def kept_unnamed(kept, seen, epoch):
    """The rows of `kept` this context has not named yet: `seen` is the latch the caller keeps (`{"epoch": <context epoch>, "sigs": [sig...]}`, or None), and a latch of another epoch names every row again."""
    if not isinstance(seen, dict) or seen.get("epoch") != epoch:
        return list(kept)
    named = set(seen.get("sigs") or ())
    return [k for k in kept if k.sig not in named]


def kept_latch(kept, shown, seen, epoch):
    """The latch after a stop showed `shown` (rows of `kept`): this epoch's named sigs that are still kept, plus the shown ones. A row ticked, retired or changed leaves the latch, so a changed row is named again."""
    live = {k.sig for k in kept}
    prior = (
        set(seen.get("sigs") or ())
        if isinstance(seen, dict) and seen.get("epoch") == epoch
        else set()
    )
    return {"epoch": epoch, "sigs": sorted((prior & live) | {k.sig for k in shown})}


def _age(stamp):
    minutes = wl_core.stamp_age_min(stamp)
    if minutes is None:
        return "at an unreadable time %r" % stamp
    minutes = int(minutes)
    return ("%d h %d min ago" % divmod(minutes, 60)) if minutes >= 60 else "%d min ago" % minutes


def kept_rows(kept):
    """One line per kept row: label, writer, age in the queue, verdict and the refusal reason."""
    return "\n".join(
        "  %s (agent %s, queued %s, %s): %s" % (k.label, k.agent, _age(k.at), k.verdict, k.why)
        for k in kept
    )


def staged_deferred(rows, deferred, staged_dirs=None):
    """`[(lease id, [checkouts])]` of the `rows` with unlanded commits that a batch refused before any pick for staged changes, in row order, each with the checkouts the refusal named (`land_queue.staged_dirs`)."""
    out: list[Any] = []
    if not deferred:
        return out
    reader = staged_dirs or _land_queue().staged_dirs
    for row in rows:
        entry = deferred.get(row.get("id")) if row.get("id") else None
        if entry is None or not _has_commits(row) or not entry.get("prepick"):
            continue
        dirs = reader(str(entry.get("why") or ""))
        if dirs is not None:
            out.append((str(row["id"]), dirs))
    return out


def check_staged(got, common):
    """`staged_deferred` over a stop's survey `got` (its `unlanded` rows: the session's own finished leases)."""
    _queued, deferred = queue_view(common)
    return staged_deferred(got.get("unlanded") or (), deferred)


def _staged_now(checkout):
    """The paths staged in `checkout` now, [] when none, or None when git cannot answer."""
    answer = wl_core.git_run(checkout, ["diff", "--cached", "--name-only"], timeout=20)
    if answer is None or answer[0] != 0:
        return None
    return [ln for ln in answer[1].decode("utf-8", "surrogateescape").splitlines() if ln.strip()]


def _render_recipe(root, paths):
    """The generator of each generated artifact (`.ci/config/generated-artifacts.json`) whose outputs are among `paths`, as `(generator, outputs)`."""
    try:
        doc = json.loads(
            (pathlib.Path(root) / ".ci" / "config" / "generated-artifacts.json").read_text(
                encoding="utf-8"
            )
        )
    except (OSError, ValueError):
        return []
    arts = doc.get("artifacts") if isinstance(doc, dict) else doc
    out = []
    for art in arts if isinstance(arts, list) else ():
        outputs = [o for o in art.get("outputs") or () if o in paths]
        if outputs and art.get("generator"):
            out.append((str(art["generator"]), list(art.get("outputs"))))
    return out


def _requeue_blocker(ids, root):
    """Why nothing will queue the leases `ids` again by itself once their stage is empty, or "" when the drainer will (review 6a70ec75.1): the drainer requeues a staged deferral only while it runs and only `STAGE_REQUEUE_CAP` times in a row. A drainer state that cannot be read is named as such."""
    try:
        lq = _land_queue()
        common = lq.common_dir(pathlib.Path(root))
        if not lq._drainer_alive(common):
            return "no land-queue drainer runs"
        streak = lq._stage_streaks(common)
        spent = [i for i in ids if streak.get(i, 0) >= lq.STAGE_REQUEUE_CAP]
    except Exception as exc:  # swallowed-failure-ok: the failure is returned as the blocker text, so the stop names it instead of going silent.
        return "the drainer state cannot be read (%s: %s)" % (type(exc).__name__, exc)
    if spent:
        return "the drainer's %d stage requeues in a row are spent for %s" % (
            lq.STAGE_REQUEUE_CAP,
            ", ".join(spent),
        )
    return ""


def staged_report(found, root, me, record_only=None, blocker=None):
    """The blocking note for the leases `found` (`staged_deferred`): every checkout's staged paths now, who staged them as far as the paths tell, the ready commit command and the render recipe when a generated plan render is staged. When every named stage is already empty the note is "" only while the drainer will queue the leases again itself (`_requeue_blocker`, seam `blocker`); with no drainer running, its requeue cap spent or its state unreadable, the note names why and the queue command (review 6a70ec75.1). A stage git cannot read is named as unreadable."""
    if not found:
        return ""
    is_records = record_only or _land_queue().worktree_land_run.record_paths_only
    ids = [lease_id for lease_id, _dirs in found]
    why_not = (blocker or _requeue_blocker)(ids, root)
    queue = "./run.sh worktree land --queue %s --me %s" % (" ".join(ids), me)
    checkouts = []
    for _lease_id, dirs in found:
        for d in dirs or [str(root)]:
            if d not in checkouts:
                checkouts.append(d)
    blocks = []
    for d in checkouts:
        names = _staged_now(d) if pathlib.Path(d).is_dir() else []
        if names is None:
            blocks.append("  %s: the stage cannot be read (git diff --cached failed)" % d)
            continue
        if not names:
            continue
        quoted = " ".join(shlex.quote(n) for n in names)
        records = is_records(d, names)
        who = (
            "a record verb of this repo (`worklist.py --plan-tick ... --write`, the proof cycle's tick-proven): every path is a record of .ci/policy/record-paths.json, so the session that ran it commits them"
            if records
            else "unknown (git records no author of a stage); at least one path is outside the record set, so its owner commits it"
        )
        text = [
            "  %s: %d staged path(s): %s" % (d, len(names), quoted),
            "    staged by: %s" % who,
            "    commit them: git -C %s commit -F <msg> -- %s   (<msg>: a Conventional Commits subject, a PR-TASK: trailer and Plan-Box: none -- <reason>)"
            % (shlex.quote(d), quoted),
        ]
        for generator, outputs in _render_recipe(d, names):
            text.append(
                "    if the plan-record hook refuses it, render first: %s, then git -C %s add -- %s and commit again with the same pathspec"
                % (generator, shlex.quote(d), " ".join(shlex.quote(o) for o in outputs))
            )
        blocks.append("\n".join(text))
    if not blocks:
        if not why_not:
            return ""
        return (
            "LAND QUEUE DEFERRED %d lease(s) for staged changes whose stage is now empty, and nothing queues them again: %s (%s)\n"
            "  queue them: %s" % (len(ids), ", ".join(ids), why_not, queue)
        )
    after = (
        "once the stage is empty nothing queues them again by itself (%s): %s" % (why_not, queue)
        if why_not
        else "once the stage is empty the running drainer queues them again by itself; if it has stopped by then: %s"
        % queue
    )
    return (
        "LAND QUEUE DEFERRED %d lease(s) for staged changes and none lands while the stage stands: %s\n%s\n  %s"
        % (
            len(ids),
            ", ".join(ids),
            "\n".join(blocks),
            after,
        )
    )


def lines(ids, me):
    """The note naming the dropped leases with the one command that queues them all, or "" when none."""
    if not ids:
        return ""
    return (
        "LAND QUEUE DROPPED %d lease(s) with unlanded commits: neither queued, deferred-listed "
        "(`./run.sh worktree land --queue --status`) nor held: %s\n"
        "  queue them: ./run.sh worktree land --queue %s --me %s\n"
        "  or park one on purpose: ./run.sh worktree hold <id> --until <target> --reason <text>"
        % (len(ids), ", ".join(ids), " ".join(ids), me)
    )


def check_at(got, root):
    """`check` for the project at `root`; a root with no git common dir has no lease to drop, so the check stands down and returns []. The common dir comes through `wl_core.git_run`, the owned git site of the Stop hooks. A git that cannot run or times out stands down too, and says so on stderr."""
    answer = wl_core.git_run(
        root, ["rev-parse", "--path-format=absolute", "--git-common-dir"], timeout=20
    )
    if answer is None:
        sys.stderr.write("wl_landqueue: git could not run in %s; land queue check skipped\n" % root)
        return []
    code, out = answer
    text = out.decode("utf-8", "surrogateescape").strip()
    if code != 0 or not text:
        return []
    return check(got, pathlib.Path(text))


def _common_dir():
    """The git common directory of the checkout this hook sits in, read from the `.git` file and `commondir` (`wl_core._repo_git_dirs`) with no git process; `land_queue.common_dir` (a `git rev-parse`) answers only when that cannot read it. `wl_starve` calls this on every stop (test_wl_stop_speed_git.py)."""
    root = pathlib.Path(__file__).resolve().parents[3]
    dirs = wl_core._repo_git_dirs(root)
    if dirs is not None:
        return pathlib.Path(dirs[1]).resolve()
    return _land_queue().common_dir(root)


# THE SET-ASIDE ORDER (PLAN-land-queue-speed.md LS3, operator ruling ASKED:2026-12-19T06:07Z). From 2026-12-18 to 2026-12-19 the queue set 93 leases aside 258 times, 45 of them three or more times, and the Stop hook named almost none: an area deferral counted as covered while a repair entry existed, and every other unlanded row was only reported while a batch ran (wl_checks.py, the land_running branch), which was most of the day. This order names every lease of the session the queue set aside, grouped by what blocks it, with the one command that moves it, whether or not a batch runs.
SETASIDE_BLOCK_SECONDS = 30 * 60
TIP_RED = "a gate red on the tip"
FLOOR_RED = "its floor is red"
REFRESH = "its base is behind the tip"
WAITS = "it waits on another lease"
OTHER = "another reason"
# Groups in the order the lead works them: a tip red holds every lease behind it, so it goes first; a dependency is the one group nobody can act on, so it never blocks.
SETASIDE_GROUPS = (TIP_RED, FLOOR_RED, REFRESH, OTHER, WAITS)


def setaside_class(why):
    """The group of one deferral reason, or None for a reason another order already names (a hold, a hand resolution, uncommitted work in the checkout, staged changes)."""
    why = str(why or "")
    lq = _land_queue()
    if (
        why.startswith((HELD_DEFERRAL, HAND_PREFIX))
        or lq.DIRT_RE.match(why)
        or lq.STAGED_RE.match(why)
    ):
        # A staged-changes deferral has its own order in the staged check (review b06ccaa6.2).
        return None
    if lq.AREA_HOLD_RE.match(why):
        return TIP_RED
    if "floor red" in why:
        return FLOOR_RED
    if "conflict" in why or "picks are taken back" in why:
        return REFRESH
    if "Depends-On-Lease" in why:
        return WAITS
    return OTHER


def _owner(common, lease_id):
    """The `owner` of the lease record under `rediacc-worktrees/`, or "" when it cannot be read."""
    try:
        record = json.loads(
            (pathlib.Path(common) / "rediacc-worktrees" / (lease_id + ".json")).read_text(
                encoding="utf-8"
            )
        )
    except (OSError, ValueError):
        return ""
    return str(record.get("owner") or "") if isinstance(record, dict) else ""


def setaside_groups(deferred, me, owner_of, skip=(), now=None):
    """`({group: [(lease id, age seconds or None, reason, log)]}, oldest blocking age)` of the `deferred` leases (`land_queue.deferred_leases`) whose owner is `me`, leaving out `skip` (leases a live writer holds). The blocking age is the oldest age among the groups other than WAITS, 0 when none."""
    now = now or _utcnow()
    groups: dict[str, list] = {}
    oldest = 0.0
    for lease_id, entry in sorted((deferred or {}).items()):
        if lease_id in skip or owner_of(lease_id) != me:
            continue
        group = setaside_class(entry.get("why"))
        if group is None:
            continue
        try:
            at = datetime.datetime.strptime(str(entry.get("at") or ""), "%Y-%m-%dT%H:%M:%S%z")
            age = (now - at).total_seconds()
        except ValueError:
            age = None
        groups.setdefault(group, []).append(
            (lease_id, age, str(entry.get("why") or ""), str(entry.get("log") or ""))
        )
        if group != WAITS and age is not None:
            oldest = max(oldest, age)
    return groups, oldest


def _seconds_age(age):
    """A duration in seconds as "N min" or "H h M min"; `_age` above reads a timestamp. Two functions named `_age` let this one replace that one, so the kept-ticks report crashed (str // int)."""
    if age is None:
        return "age unknown"
    minutes = int(age // 60)
    return "%d h %d min" % divmod(minutes, 60) if minutes >= 60 else "%d min" % minutes


def setaside_lines(groups, me):
    """The order text: one block per group, in SETASIDE_GROUPS order, each lease with its age, its reason's head and the command that moves it."""
    total = sum(len(v) for v in groups.values())
    out = [
        "SET-ASIDE LEASES (%d): the land queue set these aside; each group names the one step that moves it (PLAN-land-queue-speed.md)."
        % total
    ]
    for group in SETASIDE_GROUPS:
        rows = groups.get(group) or []
        if not rows:
            continue
        if group == TIP_RED:
            areas = sorted(
                {_land_queue().AREA_HOLD_RE.match(why).group(1) for _i, _a, why, _l in rows}
            )
            out.append(
                "  %s (%d): fix the area's red gate directly in the main checkout and commit it by path (writers-now section 2); the drainer then requeues these. Areas: %s"
                % (group, len(rows), ", ".join(areas))
            )
        elif group == FLOOR_RED:
            out.append(
                "  %s (%d): read the entry log; a test also red on the tip is a tip red (fix it in the main checkout), otherwise fix it in the lease and run ./run.sh worktree land --queue <id> --me %s"
                % (group, len(rows), me)
            )
        elif group == REFRESH:
            out.append(
                "  %s (%d): ./run.sh worktree refresh <id>, then ./run.sh worktree land --queue <id> --me %s"
                % (group, len(rows), me)
            )
        elif group == WAITS:
            out.append(
                "  %s (%d): lands after the lease it names; nothing to do here" % (group, len(rows))
            )
        else:
            out.append("  %s (%d): read the entry log and act on its reason" % (group, len(rows)))
        for lease_id, age, why, log in rows:
            out.append(
                "    %s (%s): %s%s"
                % (lease_id, _seconds_age(age), why[:140], " [log %s]" % log if log else "")
            )
    return "\n".join(out)


def _held(common, lease_id):
    """True while `<id>.hold` under `rediacc-worktrees/` still holds (its `state` missing or "held"); a released, absent or unreadable hold is no hold here, so the lease stays named."""
    try:
        hold = json.loads(
            (pathlib.Path(common) / "rediacc-worktrees" / (lease_id + ".hold")).read_text(
                encoding="utf-8"
            )
        )
    except (OSError, ValueError):
        return False
    return isinstance(hold, dict) and (hold.get("state") or "held") == "held"


def setaside_total(common, me):
    """How many set-aside leases of `me` a step of the session can move: every group of `check_setaside` but WAITS, live holds left out. The back-pressure of `wl_writersnow.steer_backpressure` reads it."""
    deferred = reading(_land_queue(), "deferred_leases", common)
    held = {lease_id for lease_id in deferred if _held(common, lease_id)}
    groups, _oldest = setaside_groups(deferred, me, lambda i: _owner(common, i), held)
    return sum(len(rows) for group, rows in groups.items() if group != WAITS)


def check_setaside(common, me, skip=(), now=None):
    """`(order text or "", oldest blocking age)` for the session `me` (its 8-character prefix) over the queue at `common`. A lease under a live `worktree hold` is left out: its hold names why it waits."""
    deferred = reading(_land_queue(), "deferred_leases", common)
    held = {lease_id for lease_id in deferred if _held(common, lease_id)}
    groups, oldest = setaside_groups(
        deferred, me, lambda i: _owner(common, i), set(skip) | held, now
    )
    return (setaside_lines(groups, me) if groups else ""), oldest


def main(argv):
    if len(argv) != 2:
        sys.stderr.write(
            "usage: wl_landqueue.py <leases.json|->  (the `worktree leases --json` output)\n"
        )
        return 2
    text = sys.stdin.read() if argv[1] == "-" else pathlib.Path(argv[1]).read_text(encoding="utf-8")
    rows = json.loads(text)
    if not isinstance(rows, list):
        sys.stderr.write("wl_landqueue: %s is not a JSON list of lease rows\n" % argv[1])
        return 2
    queued, deferred = queue_view(_common_dir())
    ids = dropped(rows, queued, deferred)
    if ids:
        sys.stdout.write(lines(ids, "<me>") + "\n")
        return 1
    sys.stdout.write("land queue: every unlanded lease is queued, deferred-listed or held\n")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
