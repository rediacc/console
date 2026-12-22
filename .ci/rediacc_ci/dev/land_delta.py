"""The red delta of a batch landing: what a batch's one gate run means against a cached base, which lease each new red belongs to, which area it opens, and when the green marker may move.

WHY. On 2026-12-04 a landing batch cost 21.7 minutes per completed lease. The narrow check ran the whole lane for a one-file change, a red union was bisected with one more full run per probe (30.9 minutes), and a run killed by systemd-oomd read as a red of the lease. The operator's rulings of that day replace all three: one touched-gate run per batch, judged against a cached known-red base so only a NEW red counts; no bisect, a new red goes to the leases whose paths select that gate; a killed run is UNJUDGED, never red; and the red limit, under which batches keep landing while repairs run but a lease whose paths touch an area still open in `open_delta` waits for that area's repair batch.

PURE. This module runs no git and no gate. Every fact comes in as an argument: the marker file's text, the runner's `{gate id: status}` report, and three callables the land wiring owns.

    selects(paths) -> iterable of gate ids   the gates a path list selects (the runner's touched list T)
    first_parent() -> iterable of shas       HEAD first, then its first-parent ancestors
    diff_paths(sha) -> iterable of paths     the paths changed between `sha` and HEAD

THE ORDER A LAND CALLS IT IN.

    marker = parse_marker(text of <git-common-dir>/rediacc-land-green.json)
    limiting = {g: a for g, a in marker.open_delta.items() if g not in outside}  # outside_areas(...) are logged and close
    held = blocked(leases, limiting, selects, items)                 # the red limit, before any pick
    order, linked = hold_linked(ids, links, deferred, pending, absent) # `Depends-On-Lease` and `Land-Group`, before any pick
    never = uncached_gates(lock rows, exempt ids)                      # never carried, never persisted
    carried, why = unreceipted(marker, never, <ids of `trace-receipt.ts --valid --json`>)  # a gate with no matching trace receipt is not carried
    base = valid_base(marker, first_parent, diff_paths, selects, uncached=carried)  # the newer pair: base_sha/base_known, else sha/known
        # carry rules or receipts unreadable: every cached gate is uncarried, the why says so (the whole cache drops)
    ids = base_run_ids(touched, base)                                 # T - known, usually nothing
    base = with_base_run(base, verdicts of `--only ids --json` over the pre-pick tree)
    ... picks, one generate, the accept commands ...
    cycle = judge(touched, base.known, marker.open_delta, verdicts, rc)
    if rerun_ids(cycle): cycle = merge(cycle, judge(rerun_ids(cycle), base.known, marker.open_delta, verdicts2, rc2))
    outcome = settle(leases, cycle, selects, accept_red)              # landed / red / unjudged per lease
    areas = group_areas(cycle.new_red, leases, selects, findings, uncached=...)  # one brief(area) each
    reading = base_reading(base, pre-pick HEAD, dropped=<killed, moved or blind>, never=never)  # written before any pick
    marker = next_marker(marker, base, head, verdicts, areas, held=[*outcome.red, *outcome.unjudged, *held], outside=...,
                         reading=judged_reading(reading, head, selects(diff pre-pick HEAD..head), verdicts, dropped=<killed>, never=never))
    write render_marker(marker)

STATUSES. The runner reports `ok`, `fail`, `skipped` and `blocked` (scripts/ci-runner/report.ts). `fail` and `skipped` are red, the two that make the runner exit 1. `blocked` and a gate the report does not name are no verdict: such a gate is unjudged, which withholds the leases that select it and never names them red.
"""

from __future__ import annotations

import json
import re
from types import MappingProxyType
from typing import TYPE_CHECKING, Any, NamedTuple

if TYPE_CHECKING:
    from collections.abc import Mapping

RED_STATUSES = ("fail", "skipped")
GREEN_STATUS = "ok"
# SIGKILL as a shell reports it, and as lease_weight.py's scope does when systemd-oomd kills the run.
KILLED_RCS = (137, 247)
WALK_LIMIT = 500
ONLY_COMMAND = "npm run ci -- --only %s"
ROOT_CWD = "."
# The `Writer-Agent` of a pick no agent made (`land_blame.LEAD`); it is no SendMessage target, so a brief never names it as a writer.
LEAD_WRITER = "lead"
# The `writers:` line of a brief whose leases name no agent: the Stop hook's `red-unrouted` check reads it as nobody to resume.
NO_WRITERS_LINE = "writers: none named (the lead's own commits, or no agent on record)"
PACKAGE_PARENTS = ("private", "packages")
# The brief line of gates whose verdict reads state the tree does not hold: in a lease (detached HEAD) `check:ci-review-resolutions` prints "not a PR branch: nothing to judge" and exits 0, so three resumed writers read a red branch as green (worklist #8d7d86a5).
OUTSIDE_LINE = "outside the tree: %s read state no lease holds (an env entry or carry-exempt.json); rerun in the checkout on the live branch, where a detached lease can pass with nothing judged"
# The default of every mapping field: read-only, so one tuple's default is never another's edit.
_EMPTY: Mapping = MappingProxyType({})


class Lease(NamedTuple):
    """One finished lease of a batch: its id, the paths its commits changed (repository-relative, a submodule's under `private/<name>/`), their shas, the plan files its `Plan-Box:` trailers name, and `writer`, the agent id its landed commits carry as `Writer-Agent` (`land_blame.LEAD` or "" when no agent is named)."""

    id: str
    paths: tuple = ()
    commits: tuple = ()
    plans: tuple = ()
    writer: str = ""


class Marker(NamedTuple):
    """The green marker file. `sha` is the last commit a batch left with nothing open, `known` the gate statuses read at it, `open_delta` the `{gate: area}` of the reds a batch added that no repair has closed yet. `base_sha` and `base_known` are the newest base reading, written by every batch whatever it leaves open: the pre-pick HEAD and the statuses that hold there (`base_reading`), written before any pick, then the judged HEAD and the statuses that hold there once the batch's gate run has read it (`judged_reading`); they are empty when the green pair is newer."""

    sha: str = ""
    known: Mapping = _EMPTY
    open_delta: Mapping = _EMPTY
    base_sha: str = ""
    base_known: Mapping = _EMPTY


class Base(NamedTuple):
    """The part of a marker still true at HEAD. `sha` is empty when no marker commit sits on the first-parent line; `stale` names the cached gates the diff since the marker touched, whose statuses were dropped from `known`."""

    sha: str = ""
    known: Mapping = _EMPTY
    stale: frozenset = frozenset()
    why: str = ""


class Cycle(NamedTuple):
    """One gate run, judged. Every field is a sorted tuple of gate ids, and a gate sits in exactly one. `open_red` is red and already in `open_delta`; `unjudged` has no verdict. `was_killed` records that the run died by a kill."""

    new_red: tuple = ()
    known_red: tuple = ()
    open_red: tuple = ()
    green: tuple = ()
    unjudged: tuple = ()
    was_killed: bool = False


class Outcome(NamedTuple):
    """Each lease of the batch in exactly one place: `landed` (ids whose ticks, review commit and gc may run), `red` and `unjudged` (`{id: reason}`, tail withheld)."""

    landed: tuple = ()
    red: Mapping = _EMPTY
    unjudged: Mapping = _EMPTY


class Area(NamedTuple):
    """One repair area and what its brief needs: the red gates, their finding keys, the leases and commits attributed, the files that select the gates, the rerun command with its directory, `opened` (every area, this one included, that a lease of this area also opened, sorted), `writers`, the agent ids of the attributed leases in lease order, which the repair goes back to (operator ruling #c5ade565 (c)), and `outside`, its gates that read state outside the tree (`uncached_gates`)."""

    name: str
    gates: tuple = ()
    findings: Mapping = _EMPTY
    leases: tuple = ()
    commits: tuple = ()
    files: tuple = ()
    rerun: str = ""
    cwd: str = ROOT_CWD
    opened: tuple = ()
    writers: tuple = ()
    outside: tuple = ()


# ---------------------------------------------------------------- the marker file


def _str_map(value):
    if not isinstance(value, dict):
        return None
    if not all(isinstance(k, str) and isinstance(v, str) for k, v in value.items()):
        return None
    return dict(value)


def _open_map(value):
    """The `open_delta` entries a file holds: every key stays open, a value that is no string is read as its text, so a hand-edited or half-written entry still holds its area."""
    if not isinstance(value, dict):
        return {}
    return {str(k): v if isinstance(v, str) else str(v) for k, v in value.items()}


def parse_marker(text) -> Marker:
    """The marker a file's text holds. A missing, unreadable or mis-shaped file is the empty marker, under which every touched gate runs on the pre-pick tree: a cache that cannot be read costs one run and never invents a known red. The one part kept from a mis-shaped file is `open_delta` (a dict whose keys are gate ids): it is the red limit, and dropping it would release leases whose area is still under repair. A mis-shaped base pair (`base_sha` not a string, `base_known` not a string map) is read as no base pair, which costs the same one run."""
    try:
        doc = json.loads(text or "")
    except ValueError:
        return Marker()
    if not isinstance(doc, dict):
        return Marker()
    open_delta = _open_map(doc.get("open_delta", {}))
    known = _str_map(doc.get("known", {}))
    base_known = _str_map(doc.get("base_known", {}))
    base_sha = doc.get("base_sha", "")
    if not isinstance(base_sha, str) or base_known is None:
        base_sha, base_known = "", {}
    if not isinstance(doc.get("sha"), str) or known is None:
        return Marker("", {}, open_delta, base_sha, base_known)
    return Marker(doc["sha"], known, open_delta, base_sha, base_known)


def render_marker(marker: Marker) -> str:
    """The text of the marker file, keys sorted so two identical markers are identical bytes."""
    doc = {
        "sha": marker.sha,
        "known": dict(marker.known),
        "open_delta": dict(marker.open_delta),
        "base_sha": marker.base_sha,
        "base_known": dict(marker.base_known),
    }
    return json.dumps(doc, indent=2, sort_keys=True) + "\n"


# ---------------------------------------------------------------- the cached base and its staleness


def uncached_gates(rows, exempt) -> frozenset:
    """The gate ids whose status no marker may carry, from the rows of scripts/ci-runner/gates.lock.json and the ids of .ci/policy/carry-exempt.json: a gate with an `env` entry (it reads state the tree does not hold: a branch name, an event), a carry-exempt gate (clock, history, cache, network), and a gate whose `needs` names such a gate, transitively. A `needs` on a producer (`gate: false`) does not pass it on, the artifact edge of scripts/ci-runner/input-hash.ts, whose `inputHash` is null for the same three reasons; its rarer ones (a forbidden glob, a capped leaf closure) are not mirrored here.

    WHY (worklist #8d7d86a5). `check:ci-review-resolutions` reads `agent/reviews/<branch>/` and the branch name, none of which its `paths` name, so a status the marker cached 260 commits back still read `ok` while the branch had 22 open high findings. The batch that next selected it (lease d778be9d-514, through `package.json`) read it red after the picks, called that red NEW, blamed the lease and wrote a repair brief nobody could act on."""
    rows = _gate_rows(rows)
    return _with_dependents(rows, {row["id"] for row in rows if row.get("env")} | set(exempt or ()))


def _gate_rows(rows) -> list:
    """The rows of gates.lock.json that are objects with a string `id`."""
    return [row for row in rows or () if isinstance(row, dict) and isinstance(row.get("id"), str)]


def _with_dependents(rows, seed) -> frozenset:
    """`seed` with every gate whose `needs` names a member, transitively; a `needs` on a producer (`gate: false`) does not pass it on."""
    by_id = {row["id"]: row for row in rows}
    out = set(seed)
    grew = True
    while grew:
        grew = False
        for row in rows:
            if row["id"] in out:
                continue
            needs = row.get("needs") or ()
            if any(
                n in out and by_id.get(n, {}).get("gate", True) is not False
                for n in needs
                if isinstance(n, str)
            ):
                out.add(row["id"])
                grew = True
    return frozenset(out)


# The carry-exempt kinds whose verdict hangs on state no lease holds (a live service, the calendar, git history and branch state), so their red opens no area. `cache` is left out: a gate exempt for an untracked cache (`check:ci-pytest`, `check:ci-gen-gates`) turns red on code a lease wrote and keeps holding the leases that select it.
OUTSIDE_KINDS = frozenset({"network", "clock", "history"})
# Gates that read outside state only incidentally and turn red on code a lease wrote, so they keep holding whatever their kind or `env` entry says.
#   network: `check:ci-account-portal` (npm ci, tsc and vite build of private/account), `check:ci-renet` (Go may fetch a toolchain or a module, the lint and tests are the verdict), `check:ci-lockfile` (the registry resolves the tracked lockfile, which a lease edits). A landing no longer selects `check:ci-lockfile` (`landing_gates`), so it holds only through an open row a marker written before that carries; the other two carry `"landing": "keep"` and stay selected.
#   env: `build:www` (its GITHUB_TOKEN only lifts an API rate limit for the Astro build).
#   history: `check:ci-runner-selftest` (the runner's own selftest over scripts/ci-runner, which a lease edits), `check:ci-guard-mutations` and `check:ci-guard-mention-anchoring` (they run the hook guards a lease edits), `check:ci-paths-origin` (every gate glob against the tracked files: a lease adding, deleting or moving a file or a glob turns it red), `check:ci-renet-types` (the generated types against private/renet code a lease edits; only the `git describe` stamp reads history), `check:ci-commit-citations` (a code or test file a lease writes cites a sha origin/main does not carry), `check:ci-gate-paths-honest` (re-traces the gates whose scripts a lease's diff changed).
# The history gates left out read only `agent/**`, commit trailers or branch records, which no lease writes: check:ci-plan-deps, check:ci-plan-boxes, check:ci-plan-implementation, check:ci-plan-citations, check:ci-plan-record, check:ci-plan-live-proof, check:ci-decision-ids, check:ci-reggate-debt, check:ci-review-resolutions, check:ci-pr-task-trailers, check:ci-release-note-trailers, and check:ci-docker-image-freshness (Docker Hub tags and submodule history).
CODE_VERDICT_GATES = frozenset(
    {
        "check:ci-account-portal",
        "check:ci-renet",
        "check:ci-lockfile",
        "build:www",
        "check:ci-runner-selftest",
        "check:ci-guard-mutations",
        "check:ci-guard-mention-anchoring",
        "check:ci-paths-origin",
        "check:ci-renet-types",
        "check:ci-commit-citations",
        "check:ci-gate-paths-honest",
    }
)


# The carry-exempt kinds a landing never runs (operator ruling ASKED:2026-12-09T14:13Z, worklist #daf0f6d6): a gate whose verdict is a live service or the calendar (check:deps, check:ci-lockfile, check:ci-pin-freshness, ...) is judged where its verdict acts, the ci:quick run before a push (scripts/ci-runner/rank.ts puts it first), GitHub pull-request CI and release:local, never in a batch's base or post-pick run, whatever file a lease changes. `history` is not here: a history gate stays selected when its inputs change.
LANDING_SKIP_KINDS = frozenset({"network", "clock"})
# The `landing` field of a carry-exempt.json row and its one value: a gate of a `LANDING_SKIP_KINDS` kind whose verdict is still the code a lease wrote (`check:ci-renet` runs the Go lint and tests, `check:ci-account-portal` the portal's tsc and build) keeps its kind for every other reader (scripts/ci-runner/rank.ts orders the network gates first) and stays selected in a landing (expert design, worklist #5fdb441a part 4).
LANDING_FIELD = "landing"
LANDING_KEEP = "keep"


def landing_kept(exempt_rows) -> frozenset:
    """The ids of the carry-exempt.json `exempt_rows` that carry `"landing": "keep"`. Any other value of the field raises ValueError naming the row, never read as no field, so a typo cannot drop a gate from a landing unseen."""
    kept = set()
    for row in exempt_rows:
        if LANDING_FIELD not in row:
            continue
        if row[LANDING_FIELD] != LANDING_KEEP:
            raise ValueError(
                "%s has %s %r; the one value is %r"
                % (row.get("id"), LANDING_FIELD, row[LANDING_FIELD], LANDING_KEEP)
            )
        kept.add(row["id"])
    return frozenset(kept)


def landing_gates(ids, kinds, keep=frozenset()) -> tuple:
    """`ids` in their order without the gates a landing never runs: those `kinds` (`{gate id: kind}` from .ci/policy/carry-exempt.json) names with a kind of `LANDING_SKIP_KINDS`, unless `keep` (`landing_kept`) names them. Empty `kinds` (carry rules that could not be read, which the batch names in its `uncached` and `outside` notes) drops nothing, so every selected gate runs as before."""
    kinds = kinds or {}
    return tuple(gate for gate in ids if gate in keep or kinds.get(gate) not in LANDING_SKIP_KINDS)


def outside_state_gates(rows, kinds) -> frozenset:
    """The gate ids whose red no lease can repair, so it opens no area and holds no lease: a gate with an `env` entry that is not carry-exempt as `cache`, a carry-exempt gate of an `OUTSIDE_KINDS` kind, and a gate whose `needs` names such a gate, transitively (the edge `uncached_gates` follows); never a gate of `CODE_VERDICT_GATES`. `kinds` is `{gate id: kind}` from .ci/policy/carry-exempt.json."""
    rows = _gate_rows(rows)
    kinds = kinds or {}
    seed = {row["id"] for row in rows if row.get("env") and kinds.get(row["id"]) != "cache"} | {
        gate for gate, kind in kinds.items() if kind in OUTSIDE_KINDS
    }
    return _with_dependents(rows, seed - CODE_VERDICT_GATES) - CODE_VERDICT_GATES


def valid_base(
    marker,
    first_parent,
    diff_paths,
    selects,
    limit=WALK_LIMIT,
    uncached=(),
    uncached_why="read state outside the tree",
) -> Base:
    """The statuses of `marker` that still hold at HEAD, read from its newer pair: `base_sha` and `base_known` when a base pair is recorded, else `sha` and `known`. The walk follows `first_parent()` for at most `limit` commits; with the marker at HEAD nothing is stale and `diff_paths` is not called, with it further back every cached gate `selects(diff_paths(marker.sha))` names is stale, and with it not on the line the whole cache is stale.
    A cached gate of `uncached` (`uncached_gates`) is stale wherever the marker sits: its verdict hangs on state no diff shows, so only a reading of the pre-pick tree tells its old red from a new one. `uncached_why` names why in `Base.why`: a caller that drops the whole cache because the carry rules could not be read says so instead."""
    if marker.base_sha:
        marker = marker._replace(sha=marker.base_sha, known=marker.base_known, base_sha="")
    cached = frozenset(marker.known)
    never = cached & frozenset(uncached)
    if never:
        marker = marker._replace(known={g: s for g, s in marker.known.items() if g not in never})
        base = valid_base(marker, first_parent, diff_paths, selects, limit)
        return base._replace(
            stale=base.stale | never,
            why="%s; %d cached gate(s) %s and are never carried"
            % (base.why, len(never), uncached_why),
        )
    if not marker.sha:
        return Base(
            "",
            {},
            cached,
            "no green marker is recorded, so every touched gate runs on the pre-pick tree",
        )
    depth = None
    for i, sha in enumerate(first_parent()):
        if i >= limit:
            break
        if sha == marker.sha:
            depth = i
            break
    if depth is None:
        why = (
            "the green marker %s is not among the first %d first-parent commits of HEAD, so its cache is stale"
            % (marker.sha, limit)
        )
        return Base("", {}, cached, why)
    if depth == 0:
        return Base(marker.sha, dict(marker.known), frozenset(), "the green marker is HEAD")
    stale = cached & frozenset(selects(tuple(diff_paths(marker.sha))))
    known = {g: s for g, s in marker.known.items() if g not in stale}
    why = "the green marker %s is %d commit(s) back; %d cached gate(s) touched since are stale" % (
        marker.sha,
        depth,
        len(stale),
    )
    return Base(marker.sha, known, stale, why)


def unreceipted(marker: Marker, never, receipted) -> tuple:
    """`(uncached, uncached_why)` for `valid_base`: `never` (`uncached_gates`) plus every gate either pair of the marker holds a status for that `receipted` does not name. `receipted` is the set of gates whose trace receipt (scripts/ci-runner/trace-receipt.ts) matches their current lock entry and leaf closure, or None when the receipts could not be read, under which every cached gate is uncarried.

    WHY PER GATE (operator faster-checks task, iteration 2). A carried status is stale only when a diff selects its gate, which is sound only while the gate's declared paths name everything it reads. Iteration 1 gated the whole carry on the two estate-wide checkers (`check:ci-gate-paths-honest`, `check:ci-paths-origin`); on this branch `trace-honest.ts --quick` selected 288 of 290 gates and never read ok, so nothing was ever carried. A receipt proves one gate honest at its own lock entry and leaf closure, so the gates that hold one carry whatever the rest of the estate reads."""
    cached = frozenset(marker.known) | frozenset(marker.base_known)
    if receipted is None:
        return cached | frozenset(never), "are dropped because the trace receipts could not be read"
    without = cached - frozenset(never) - frozenset(receipted)
    return frozenset(never) | without, (
        "read state outside the tree (%d) or hold no trace receipt matching their lock entry and leaf closure (%d)"
        % (len(cached & frozenset(never)), len(without))
    )


def green_at(marker: Marker, gate) -> str:
    """The newest commit the marker reads `gate` green at, "" when it does not. The base pair is the newer reading, so a red there hides an older green."""
    for sha, known in (
        (marker.base_sha, marker.base_known),
        (marker.sha, marker.known),
    ):
        if sha and gate in known:
            return sha if known[gate] == GREEN_STATUS else ""
    return ""


def base_reading(base: Base, at, dropped=(), never=()) -> tuple:
    """`(base_sha, base_known)`, the base reading a batch persists: `at` is the commit the statuses of `base` hold at (the pre-pick HEAD `valid_base` walked from), and `base_known` keeps each red or green status of `base.known` except the gates of `dropped` (a reading of a killed or cut-short base run, a gate another land moved under the run, a gate with no base reading) and of `never` (the gates no marker may carry, `uncached_gates`; the wiring persists no status at all while the carry rules cannot be read).
    A gate with no matching trace receipt is still persisted: `valid_base` checks the receipt when it reads the pair, and a change to its lock entry or leaf closure since `at` selects it, so its reading turns stale before any later receipt could carry it. A status that is neither red nor green is never persisted."""
    drop = frozenset(dropped) | frozenset(never)
    return at, {
        g: s
        for g, s in base.known.items()
        if g not in drop and (s in RED_STATUSES or s == GREEN_STATUS)
    }


def judged_reading(reading, at, stale, verdicts, dropped=(), never=()) -> tuple:
    """`(base_sha, base_known)` at `at`, the HEAD the batch's gate run judged: the statuses of `reading` (the pre-pick `base_reading`) whose gates `stale` (the gates the diff from the pre-pick HEAD to `at` selects) does not name, with each red or green status of `verdicts` (the run's report, unjudged gates left out) laid over them, except the gates of `dropped` (read by a run that did not finish) and of `never` (`uncached_gates`).

    WHY THE JUDGED HEAD. A gate the base run reads is selected by a lease of that batch, whose picks then change its inputs, so the next batch finds every such reading stale: kept at the pre-pick HEAD alone, the three batches before 2026-12-07 12:21 would have run 190 base gates instead of 194. The reading taken after the picks is the one the next batch's diff can leave standing."""
    drop = frozenset(dropped) | frozenset(never)
    known = {g: s for g, s in reading[1].items() if g not in frozenset(stale) and g not in drop}
    known.update(
        {
            g: s
            for g, s in (verdicts or {}).items()
            if g not in drop and (s in RED_STATUSES or s == GREEN_STATUS)
        }
    )
    return at, known


def base_run_ids(touched, base: Base) -> list:
    """The gates to run over the pre-pick tree: the touched ones the base holds no status for."""
    return sorted(set(touched) - set(base.known))


def with_base_run(base: Base, verdicts) -> Base:
    """`base` with the pre-pick run's statuses added. A gate that run left without a red or green status stays unknown, so a red of it after the picks counts as new (fail closed)."""
    judged = {g: s for g, s in (verdicts or {}).items() if s in RED_STATUSES or s == GREEN_STATUS}
    return base._replace(known={**base.known, **judged})


# ---------------------------------------------------------------- known, new and unjudged


def killed(rc) -> bool:
    """True when a run's exit code says it was killed: a negative code (a signal, as subprocess reports it), 137 or 247."""
    return rc is not None and (rc < 0 or rc in KILLED_RCS)


def judge(touched, known, open_delta, verdicts, rc=0) -> Cycle:
    """One run's report read gate by gate. A red gate is `open_red` when `open_delta` already holds it, `known_red` when the base was red on it, and `new_red` otherwise. A gate of `touched` the report does not name, or names `blocked`, is `unjudged`, whatever `rc` is: a killed run keeps the gates that finished, and an unreadable report (`verdicts` None) leaves every gate unjudged and none red or green."""
    verdicts = verdicts or {}
    new, old, still_open, green, none = [], [], [], [], []
    for gate in sorted(set(touched) | set(verdicts)):
        status = verdicts.get(gate)
        if status in RED_STATUSES:
            if gate in open_delta:
                still_open.append(gate)
            elif known.get(gate) in RED_STATUSES:
                old.append(gate)
            else:
                new.append(gate)
        elif status == GREEN_STATUS:
            green.append(gate)
        else:
            none.append(gate)
    return Cycle(tuple(new), tuple(old), tuple(still_open), tuple(green), tuple(none), killed(rc))


def rerun_ids(cycle: Cycle) -> list:
    """The gates the one rerun covers: the unjudged ones, and nothing that finished."""
    return list(cycle.unjudged)


def merge(first: Cycle, second: Cycle) -> Cycle:
    """`first` with the rerun `second` laid over it. A gate the rerun judged takes its rerun verdict; one it left unjudged, or never named, stays unjudged. There is no third run."""
    settled = set(second.new_red + second.known_red + second.open_red + second.green)
    unjudged = sorted(set(first.unjudged) - settled | set(second.unjudged))

    def both(a, b):
        return tuple(sorted(set(a) | set(b)))

    return Cycle(
        both(first.new_red, second.new_red),
        both(first.known_red, second.known_red),
        both(first.open_red, second.open_red),
        both(first.green, second.green),
        tuple(unjudged),
        second.was_killed,
    )


# ---------------------------------------------------------------- attribution without a bisect


def own_selects(selects, is_global, declares):
    """The selection of a lease's OWN paths, for the red limit and the blame (`blocked`, `attribute`, `settle`). A path the runner hashes into every scoped gate (input-hash.ts `GLOBAL_INPUTS`: `scripts/ci-runner/**`, the root lockfiles, `pyproject.toml`, the toolchain pin, so `gates.lock.json` and `manifest.ts`) makes `selects` name every scoped gate, which is right for what a batch RUNS and wrong for whom it HOLDS or blames: on 2026-12-08 leases 532 and 994, whose only path the open gates select is `gates.lock.json`, `manifest.ts` or `trace-ledger.ts`, were deferred behind the open area of `check:ci-swallowed-failures` (a red of `.claude/hooks/stop/wl_checks.py` from another lease) and then behind each new area in turn, a hold no edit of theirs could end (worklist #3badcf51).
    Here a path `is_global(path)` matches counts only for the gates `declares(path)` names, the gates whose own declared paths or leaves match it, and every other path reaches the runner's `selects` as before. The cost: a lease that edits only a global input lands while an open gate that does not declare it stays open, so a red that edit adds to that gate reads as already open; the gate is read again every batch and its area closes only on an `ok`."""

    def chosen(paths):
        found = dict.fromkeys(selects([p for p in paths if not is_global(p)]) or ())
        for path in paths:
            if is_global(path):
                found.update(dict.fromkeys(declares(path)))
        return tuple(found)

    return chosen


def _owners(gate, leases, chosen, fallback):
    """The leases a red `gate` belongs to: those whose own selection (`chosen`) names it, else those whose full selection (`fallback`) names it, so a red only a global input reaches still has an owner."""
    ids = tuple(lease.id for lease in leases if gate in chosen[lease.id])
    return ids or tuple(lease.id for lease in leases if gate in fallback[lease.id])


def attribute(gates, leases, selects, own=None):
    """`({gate: lease ids}, unattributed gates)`. A gate belongs to every lease whose own paths select it (`own`, `own_selects`; `selects` when None), in batch order, and only when no lease's own paths do, to every lease whose paths select it through a global input; one no lease selects is unattributed, which withholds no lease but still opens an area and holds the marker."""
    chosen = {lease.id: frozenset(selects(lease.paths)) for lease in leases}
    mine = chosen if own is None else {lease.id: frozenset(own(lease.paths)) for lease in leases}
    by_gate, loose = {}, []
    for gate in sorted(set(gates)):
        ids = _owners(gate, leases, mine, chosen)
        if ids:
            by_gate[gate] = ids
        else:
            loose.append(gate)
    return by_gate, tuple(loose)


KILLED_CAUSE = "its run was killed or left no report"
NO_BASE_CAUSE = "red with no base reading to tell a new red from an old one"
FOREIGN_CAUSE = "touched by a commit another land made while the gates ran"


def _unjudged_reason(blind, causes):
    """The UNJUDGED text of one lease: its gates grouped by cause (`causes` is `{gate: cause}`; a gate it does not name was killed or left no report), each cause once."""
    by_cause: dict = {}
    for gate in blind:
        by_cause.setdefault(causes.get(gate, KILLED_CAUSE), []).append(gate)
    return "UNJUDGED: %s, so nothing is ticked and nothing is blamed" % "; ".join(
        "no verdict for %s; %s" % (", ".join(gates), cause) for cause, gates in by_cause.items()
    )


def settle(leases, cycle: Cycle, selects, accept_red=None, causes=None, own=None) -> Outcome:
    """Where each lease of the batch ends. Red: its accept command was red (`accept_red` is `{lease id: detail}`), or a new red is attributed to it (`attribute`, with `own` as there). Unjudged: neither, and a gate its own paths select (`own`, as in `attribute`: a global input counts only for the gates that declare it; the runner's full `selects` when `own` is None) has no verdict; `causes` (`{gate: cause}`) names why a gate has none, a gate it does not name reading as killed or left with no report (finding #c7e95c85: a red with no base reading was reported as a killed run). Landed: the rest. A known red and a red already open withhold nobody."""
    accept_red = accept_red or {}
    causes = causes or {}
    by_gate, _loose = attribute(cycle.new_red, leases, selects, own)
    landed, red, unjudged = [], {}, {}
    for lease in leases:
        chosen = frozenset(selects(lease.paths) if own is None else own(lease.paths))
        reasons = []
        if lease.id in accept_red:
            reasons.append("accept red: %s" % accept_red[lease.id])
        mine = [g for g in cycle.new_red if lease.id in by_gate.get(g, ())]
        if mine:
            reasons.append("new red: %s" % ", ".join(mine))
        blind = [g for g in cycle.unjudged if g in chosen]
        if reasons:
            red[lease.id] = "; ".join(reasons)
        elif blind:
            unjudged[lease.id] = _unjudged_reason(blind, causes)
        else:
            landed.append(lease.id)
    return Outcome(tuple(landed), red, unjudged)


# ---------------------------------------------------------------- areas and repair briefs


def package_of(path):
    """`private/<name>` or `packages/<name>` for a path under one, else None."""
    parts = path.split("/")
    if len(parts) >= 3 and parts[0] in PACKAGE_PARENTS:
        return "/".join(parts[:2])
    return None


def family_of(gate) -> str:
    """The first two dash-separated words of a gate id after its last colon: `check:ci-gate-contract` is `ci-gate`, `check:lint` is `lint`."""
    return "-".join(gate.rsplit(":", 1)[-1].split("-")[:2])


def area_of(gate, paths, plans) -> str:
    """The area a red gate opens: `pkg:<dir>` when the paths that select it sit in exactly one submodule or package, else `plan:<file>` when the attributed leases name exactly one plan, else `family:<gate-id family>`."""
    packages = {package_of(p) for p in paths}
    if len(packages) == 1 and None not in packages:
        return "pkg:%s" % packages.pop()
    named = set(plans)
    if len(named) == 1:
        return "plan:%s" % named.pop()
    return "family:%s" % family_of(gate)


def group_areas(
    new_red,
    leases,
    selects,
    findings=None,
    only_command=ONLY_COMMAND,
    cwd=ROOT_CWD,
    uncached=(),
    own=None,
):
    """The new reds grouped into areas, sorted by name. `findings` is `{gate: finding keys}` as the runner's receipt names them. Each area's rerun command is `only_command` over its gates, run from `cwd` (the repository root, where the runner lives); an area's gates in `uncached` are its `outside`; `own` is as in `attribute`."""
    findings = findings or {}
    by_gate, _loose = attribute(new_red, leases, selects, own)
    by_id = {lease.id: lease for lease in leases}
    grouped: dict[Any, Any] = {}
    for gate in sorted(set(new_red)):
        owners = [by_id[i] for i in by_gate.get(gate, ())]
        files = sorted(
            {p for lease in owners for p in lease.paths if gate in set((own or selects)((p,)))}
        ) or sorted({p for lease in owners for p in lease.paths if gate in set(selects((p,)))})
        plans = [plan for lease in owners for plan in lease.plans]
        slot = grouped.setdefault(
            area_of(gate, files, plans), {"gates": [], "owners": [], "files": set()}
        )
        slot["gates"].append(gate)
        slot["owners"] += [lease for lease in owners if lease not in slot["owners"]]
        slot["files"] |= set(files)
    areas = []
    for name in sorted(grouped):
        slot = grouped[name]
        mates = {lease.id for lease in slot["owners"]}
        opened = tuple(
            sorted(
                other
                for other, theirs in grouped.items()
                if other == name or mates & {lease.id for lease in theirs["owners"]}
            )
        )
        gates = tuple(slot["gates"])
        areas.append(
            Area(
                name,
                gates,
                {g: tuple(findings[g]) for g in gates if findings.get(g)},
                tuple(lease.id for lease in slot["owners"]),
                tuple(sha for lease in slot["owners"] for sha in lease.commits),
                tuple(sorted(slot["files"])),
                only_command % ",".join(gates),
                cwd,
                opened,
                tuple(
                    dict.fromkeys(
                        lease.writer
                        for lease in slot["owners"]
                        if lease.writer and lease.writer != LEAD_WRITER
                    )
                ),
                tuple(g for g in gates if g in frozenset(uncached)),
            )
        )
    return areas


def delta_of(areas) -> dict:
    """`{gate: area name}`, the rows a batch adds to `open_delta`."""
    return {gate: area.name for area in areas for gate in area.gates}


def brief(area: Area) -> str:
    """One ready repair brief: the area, its gates and finding keys, the leases and commits, the files, the writers to resume with `SendMessage`, the exact rerun command with its directory, the areas the same lease(s) opened, and the trailer that admits a repair into all of them."""
    lines = ["repair brief: area %s" % area.name, "gates: %s" % ", ".join(area.gates)]
    for gate in area.gates:
        keys = area.findings.get(gate)
        lines.append(
            "findings %s: %s" % (gate, ", ".join(keys) if keys else "none read from the report")
        )
    if area.leases:
        lines.append("leases: %s" % ", ".join(area.leases))
        lines.append("commits: %s" % (", ".join(area.commits) or "none named"))
        lines.append("files: %s" % ", ".join(area.files))
        lines.append("writers: %s" % ", ".join(area.writers) if area.writers else NO_WRITERS_LINE)
    else:
        lines.append(
            "leases: no lease of the batch selects these gates; the red came from the generated outputs or a foreign commit"
        )
    lines.append("cwd: %s" % area.cwd)
    lines.append("rerun: %s" % area.rerun)
    if area.outside:
        lines.append(OUTSIDE_LINE % ", ".join(area.outside))
    every = area.opened or (area.name,)
    if len(every) > 1:
        lines.append("areas opened by the same lease(s): %s" % ", ".join(every))
        lines.append("repair lease trailer:")
        lines.extend("Land-Repair: %s" % name for name in every)
    else:
        lines.append("repair lease trailer: Land-Repair: %s" % every[0])
    return "\n".join(lines)


# ---------------------------------------------------------------- the red limit: area blocking


def _under(path, directory) -> bool:
    return path == directory or path.startswith(directory + "/")


def _touches(lease, area, gates, chosen):
    """What of `lease` touches the open `area`, as text; empty when nothing does."""
    kind, _, name = area.partition(":")
    if kind == "pkg":
        inside = [p for p in lease.paths if _under(p, name)]
        if inside:
            return "path(s) %s" % ", ".join(inside)
    if kind == "plan" and name in lease.plans:
        return "plan %s" % name
    hit = sorted(g for g in gates if g in chosen)
    if hit:
        return "gate(s) %s" % ", ".join(hit)
    return ""


# The gates whose red is a record state rather than code, so they open no red limit: `check:ci-review-resolutions` is red while a per-commit review finding of the branch stays open (`agent/reviews/<branch>/`), which no lease's paths create and no lease can clear, since a lease never commits `agent/**` and the lead's `--review-mark` closes a finding. Holding the leases that select it deferred the very `Fixes-Review:` fixes its red waits on (worklist #29d3123a, 2026-12-05: leases 558, 568 and 572 deferred behind area family:ci-review since 10:03). Such a gate still opens its area, is read again every batch and leaves `open_delta` on its first `ok`; the cost is that any lease selecting such a gate while it is open (by its own code, a shared module or `package.json`, with or without a `Fixes-Review:` trailer, which `blocked` never reads) lands with its red read as already open.
RECORD_STATE_GATES = frozenset({"check:ci-review-resolutions"})


def blocked(leases, open_delta, selects, items=None) -> dict:
    """`{lease id: line}` of the leases the red limit holds back. A lease touches an open area when a path of it sits under a `pkg:` area's directory, when a `Plan-Box:` trailer of it names a `plan:` area's file, or when its paths select a gate that is open, whatever the area's kind; the land passes `own_selects` as `selects`, so a global input such as `gates.lock.json` holds a lease only behind a gate that declares it. A gate of `RECORD_STATE_GATES` holds nothing, and an area whose open gates are all such gates holds no lease by any of the three.
    `items` is `{area: repair item}`, named in the line. The line names the first area it touches (sorted) and, after `; it also touches the open area(s) `, every other one, so the land queue (`land_queue.hold_areas`) releases the lease only once every one of them is closed (worklist #a43284ad)."""
    items = items or {}
    by_area: dict[Any, Any] = {}
    for gate, area in open_delta.items():
        if gate in RECORD_STATE_GATES:
            continue
        by_area.setdefault(area, []).append(gate)
    held = {}
    for lease in leases:
        chosen = frozenset(selects(lease.paths))
        touched = [
            (area, what)
            for area in sorted(by_area)
            for what in [_touches(lease, area, by_area[area], chosen)]
            if what
        ]
        if not touched:
            continue
        (area, what), more = touched[0], touched[1:]
        also = (
            "; it also touches the open area(s) %s" % ", ".join("%s (%s)" % pair for pair in more)
            if more
            else ""
        )
        held[lease.id] = (
            "deferred: lease %s touches the open area %s (%s) and waits for that area's repair batch (%s)%s; the trailer `Land-Repair: %s` admits a repair lease"
            % (
                lease.id,
                area,
                what,
                items.get(area) or "no repair item recorded",
                also,
                area,
            )
        )
    return held


# ---------------------------------------------------------------- the green marker


def outside_areas(open_delta, outside) -> dict:
    """`{area: sorted gate ids}` of the rows of `open_delta` whose gate is in `outside` (`outside_state_gates`): the open rows a batch reports and drops, since no lease can repair them."""
    found: dict = {}
    for gate, area in open_delta.items():
        if gate in outside:
            found.setdefault(area, []).append(gate)
    return {area: sorted(gates) for area, gates in found.items()}


def rebase_marker(start: Marker, now: Marker, verdicts) -> Marker:
    """The marker a batch builds its own on: `now`, the file as it reads under the land lock right before the write, with the rows of `start` (the marker the batch read at its start) that another writer closed meanwhile put back only when this batch's own report reads that gate red. An area opened by another land since stays open, and its `sha`, `known` and base pair are the newer ones.

    WHY (worklist #a3e47bf8). The batch releases the land lock for its gate run, and the drainer's tip re-check (`land_queue._close_rows`) or another land writes the marker meanwhile. Built from `start`, the batch's write held a closed area open again: on 2026-12-08 the re-check read check:ci-fixture-event-timestamps ok, the area was held open once more and a batch deferred 11 leases on it."""
    verdicts = verdicts or {}
    open_delta = dict(now.open_delta)
    for gate, area in start.open_delta.items():
        if gate not in open_delta and verdicts.get(gate) in RED_STATUSES:
            open_delta[gate] = area
    return now._replace(open_delta=open_delta)


def next_marker(
    marker: Marker,
    base: Base,
    head,
    verdicts,
    areas=(),
    held=(),
    outside=(),
    reading=None,
) -> Marker:
    """The marker a batch leaves. A gate leaves `open_delta` only when this batch's report reads it `ok` (a gate the report does not name stays open), or when it is in `outside` (`outside_state_gates`), and the batch's own areas join it without their `outside` gates. `sha` moves to `head`, with `known` rebuilt from the valid base and the report, only when `open_delta` is then empty and `held` (the red, unjudged and deferred leases) is empty too; otherwise `sha` and `known` stay as they were and only `open_delta` changes.

    The base pair is written whatever stays open: `reading` is the `(base_sha, base_known)` of `judged_reading` (or of `base_reading` when the run's statuses cannot be laid over it), None keeping the marker's own. When `sha` moves the pair is cleared, since the green pair is then newer and `valid_base` reads it.

    WHY THE BASE PAIR (worklist #a43284ad, operator task 2026-12-07). `sha` and `known` move only on a batch that leaves nothing open, and the marker 5c61240cf623 had areas open for so long that it fell past `WALK_LIMIT` first-parent commits, after which `valid_base` dropped the whole cache: 2,206 of 3,635 landing gate runs (61%) were pre-pick base runs, up to 346 gates a batch, each re-reading statuses the batch before had just read. The base pair keeps those readings at the commit they were read at, so a gate no diff since then selects is carried; the green meaning of `sha` (the full check run, `proof_cycle --at green`, `land_blame`) is untouched.

    WHY `outside` (worklist #a43284ad). The free-budget worker declared a Durable Object in workers/account/wrangler*.toml for every region while only bench-eu had it deployed, so `check:ci-cf-inventory` and `check:ci-cf-inventory-readonly`, which list the live Cloudflare account, read red and opened area plan:PLAN-sma-executor-cost.md.
    Only a production release turns them green, no lease can, and the red limit deferred every lease whose paths select them (lease d778be9d-816, and with it the repair of family:ci-i18n that about twenty leases waited on). A gate whose verdict reads state outside the tree (`outside_state_gates`, never a `cache`-kind or `CODE_VERDICT_GATES` gate, whose red a lease wrote) is reported in the batch log and its brief, never kept open."""
    verdicts = verdicts or {}
    outside = frozenset(outside)
    open_delta = {
        g: a
        for g, a in marker.open_delta.items()
        if verdicts.get(g) != GREEN_STATUS and g not in outside
    }
    open_delta.update({g: a for g, a in delta_of(areas).items() if g not in outside})
    base_sha, base_known = (
        (marker.base_sha, dict(marker.base_known)) if reading is None else reading
    )
    if open_delta or tuple(held):
        return Marker(marker.sha, dict(marker.known), open_delta, base_sha, dict(base_known))
    known = dict(base.known)
    known.update({g: s for g, s in verdicts.items() if s in RED_STATUSES or s == GREEN_STATUS})
    return Marker(head, known, {}, "", {})


# ---------------------------------------------------------------- lease links (operator ruling #d0255524, incident #b69d4981)
#
# On 2026-12-04 a docs lease landed while the two code leases it describes were deferred on conflicts, so the branch told of behaviour it did not hold. A lease now says what it needs in its commit trailers. `Depends-On-Lease: <id>` (repeatable): the lease is not picked while that lease is deferred or unlanded. `Land-Group: <name>`: the leases carrying one name land together or not at all. Both are decided here from facts the land wiring passes in; the wiring takes back a group member that had landed when a later member defers at its pick.

DEPENDS_RE = re.compile(r"^Depends-On-Lease:[ \t]*(\S+)[ \t]*$", re.MULTILINE)
GROUP_RE = re.compile(r"^Land-Group:[ \t]*(\S+)[ \t]*$", re.MULTILINE)
DEFERRED_HERE = "deferred in this batch"
UNLANDED_ELSEWHERE = "unlanded and not in this batch"


class Link(NamedTuple):
    """What one lease's commit trailers declare: the leases it depends on and the group it lands with ("" for none)."""

    lease: str
    depends: tuple = ()
    group: str = ""


def link_of(lease_id, messages) -> Link:
    """The `Link` of a lease, read from the trailers of every commit message of it: each `Depends-On-Lease:` id once, sorted, without the lease itself, and the first `Land-Group:` name."""
    text = "\n".join(m or "" for m in messages)
    depends = sorted({d for d in DEPENDS_RE.findall(text) if d != lease_id})
    groups = GROUP_RE.findall(text)
    return Link(lease_id, tuple(depends), groups[0] if groups else "")


def dependency_line(lease_id, dependency, state) -> str:
    return (
        "deferred: lease %s: it depends on lease %s (`Depends-On-Lease`), which is %s; "
        "nothing of it is picked until that lease has landed" % (lease_id, dependency, state)
    )


def group_line(lease_id, group, mate, state) -> str:
    return (
        "deferred: lease %s: its group %s (`Land-Group`) lands whole or not at all, and lease %s is %s; "
        "nothing of the group stays picked" % (lease_id, group, mate, state)
    )


def link_block(link: Link, out, links) -> str:
    """The `deferred:` line of a lease whose dependency or group mate is in `out` (`{lease id: state}`), or "" when nothing holds it. `links` maps every lease of the batch to its `Link`."""
    for dependency in link.depends:
        if dependency in out:
            return dependency_line(link.lease, dependency, out[dependency])
    if link.group:
        for mate, state in out.items():
            other = links.get(mate)
            if mate != link.lease and other is not None and other.group == link.group:
                return group_line(link.lease, link.group, mate, state)
    return ""


def _stable_order(nodes, needs):
    """`(ordered, stuck)`: `nodes` with every node after the nodes it needs, otherwise in the order given; `stuck` are the nodes of a cycle and the nodes behind one."""
    ordered: list[Any] = []
    left = list(nodes)
    while left:
        ready = next((n for n in left if not (needs(n) & set(left)) - {n}), None)
        if ready is None:
            return ordered, left
        ordered.append(ready)
        left.remove(ready)
    return ordered, []


def hold_linked(order, links, out, pending=None, absent=None):
    """`(the order to pick in, {lease id: its deferred line})` for the batch leases `order` still landable.

    `out` maps the batch leases already deferred (the preflight, the red limit) to their state, `pending` the leases outside the batch that still hold an unlanded commit, and `absent` a group name to the leases outside the batch that carry it unlanded. A lease is held when a dependency of it is in `out`, in `pending` or held here, when a member of its group is, when its group has an absent member, or when its dependencies form a cycle. A dependency that is in no batch and is not pending has landed. The order returned keeps the given one except that a dependency comes before its dependents and the members of a group sit side by side, so a group that is taken back holds no other lease's commit."""
    state = {**(pending or {}), **out}
    held: dict = {}
    links = {**{lease: Link(lease) for lease in order}, **links}
    kept = list(order)
    changed = True
    while changed:
        changed = False
        for lease in list(kept):
            link = links[lease]
            line = link_block(link, state, links)
            missing = (absent or {}).get(link.group, ()) if link.group else ()
            if not line and missing:
                line = group_line(lease, link.group, missing[0], UNLANDED_ELSEWHERE)
            if line:
                held[lease] = line
                state[lease] = DEFERRED_HERE
                kept.remove(lease)
                changed = True
        if changed:
            continue
        unit_of = {lease: links[lease].group or lease for lease in kept}
        members: dict = {}
        for lease in kept:
            members.setdefault(unit_of[lease], []).append(lease)

        def unit_needs(unit, members=members, unit_of=unit_of):
            return {unit_of[d] for m in members[unit] for d in links[m].depends if d in unit_of} - {
                unit
            }

        units, stuck = _stable_order(list(members), unit_needs)
        cyclic = [lease for unit in stuck for lease in members[unit]]
        placed = []
        for unit in units:
            mates = set(members[unit])
            inside, knot = _stable_order(
                members[unit], lambda m, mates=mates: set(links[m].depends) & mates
            )
            cyclic += knot
            placed += inside
        for lease in cyclic:
            held[lease] = (
                "deferred: lease %s: its `Depends-On-Lease` trailers form a cycle with %s; nothing of it is picked"
                % (lease, " ".join(x for x in cyclic if x != lease) or "itself")
            )
            state[lease] = DEFERRED_HERE
            kept.remove(lease)
            changed = True
        if not changed:
            kept = placed
    return kept, held


# ---------------------------------------------------------------- repair candidates (worklist #3908f2ee)
#
# On 2026-12-08 batch 778 deferred lease d778be9d-1016 behind family:ci-swallowed although its commit was the fix of the one swallowed handler that kept `check:ci-swallowed-failures` red on the tip, and lease d778be9d-997 (the run-animations translations) behind plan:PLAN-run-animations.md, whose completeness and hash reds it fixes. Each needed a hand `land --queue <id> --repair <area>`. A lease the red limit holds whose paths name a file the area's brief names (its `files:` line, or a path a finding key of its gates names) is now a repair candidate: the queue runs the area's gates over the lease on the tip and queues it as the area's repair only when they read green.

BRIEF_FILES_PREFIX = "files: "
BRIEF_FINDINGS_RE = re.compile(r"^findings (\S+): (.*)$")


def brief_targets(text) -> tuple:
    """`(files, finding keys)` a repair brief's text names: the comma-separated paths of its `files:` line, and every key of its `findings <gate>:` lines (a line reading `none read from the report` names none). Both are empty for a text with neither."""
    files, keys = [], []
    for line in (text or "").splitlines():
        if line.startswith(BRIEF_FILES_PREFIX):
            files += [p.strip() for p in line[len(BRIEF_FILES_PREFIX) :].split(",") if p.strip()]
            continue
        hit = BRIEF_FINDINGS_RE.match(line)
        if hit and hit.group(2).strip() != "none read from the report":
            keys += [k.strip() for k in hit.group(2).split(",") if k.strip()]
    return tuple(dict.fromkeys(files)), tuple(dict.fromkeys(keys))


def candidate_paths(paths, targets, names_path) -> tuple:
    """The paths of `paths` the brief `targets` (`brief_targets`) names: a path its `files:` line lists, or one a finding key names whole (`names_path(key, path)`, the land wiring's `key_names_path`)."""
    files, keys = targets
    listed = set(files)
    return tuple(p for p in paths if p in listed or any(names_path(k, p) for k in keys))


def repair_candidates(
    holds, paths_of, targets_of, in_flight, tried, names_path, inputs_of=None
) -> dict:
    """`{area: (lease id, matched paths)}`, at most one lease per area, chosen in two passes. First the lease of `holds` (`{lease id: the area the red limit held it on}`, in the batch's order) whose paths (`paths_of`) name a file the area's brief names (`targets_of`: `{area: brief_targets}`); then, for an area still without one, the first lease with a path `inputs_of[area](path)` accepts, the predicate of the area's open gates' own inputs (their script and declared paths), so a lease that edits what the failing gate reads is tried as its repair although the brief's `files:` line (read from the report) does not list it (worklist #db435d69: lease d778be9d-1202 fixed check:ci-enumeration-vacuity and sat behind its area).
    An area in `in_flight` (a repair entry is queued or running for it, or `all` is) gets none, a `(lease id, area)` pair in `tried` (a try already failed and the lease was not queued again since) is skipped, and an area with no brief gets none."""
    in_flight = frozenset(in_flight)
    inputs_of = inputs_of or {}
    found: dict = {}
    if "all" in in_flight:
        return found
    for lease_id, area in holds.items():
        if area in found or area in in_flight or (lease_id, area) in tried:
            continue
        targets = targets_of.get(area)
        if not targets or not (targets[0] or targets[1]):
            continue
        hit = candidate_paths(paths_of.get(lease_id, ()), targets, names_path)
        if hit:
            found[area] = (lease_id, hit)
    for lease_id, area in holds.items():
        accepts = inputs_of.get(area)
        if accepts is None or area in found or area in in_flight or (lease_id, area) in tried:
            continue
        if area not in targets_of:
            continue
        hit = tuple(p for p in paths_of.get(lease_id, ()) if accepts(p))
        if hit:
            found[area] = (lease_id, hit)
    return found


def candidate_verdict(gates, verdicts) -> tuple:
    """`(green, the gates of `gates` that did not read ok, as "<gate> <status>")` of one candidate run: green only when every gate of the area reads `ok`; a gate the run does not name reads as `<gate> no verdict`, and one that names any other status (`blocked` included) reads as `<gate> <status>`, never as green."""
    verdicts = verdicts or {}
    left = [
        "%s %s" % (g, verdicts.get(g) or "no verdict")
        for g in gates
        if verdicts.get(g) != GREEN_STATUS
    ]
    return not left and bool(gates), tuple(left)
