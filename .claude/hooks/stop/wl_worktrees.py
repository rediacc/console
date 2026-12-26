"""wl_worktrees: the Stop hook follows lease trees (agent/plans/PLAN-worktree-lease.md Design 7).

`survey` joins three sources per store, the console's and each `<common>/modules/**` one: `git worktree list --porcelain`, the pins under `refs/worktrees/`, and the records in `<common>/rediacc-worktrees/<id>.json`. wl_checks turns the answer into `worktree-unlanded` (block, the owner session only, except a landing-cut lease, which blocks its lander and never its owner) and `worktree-orphan` (advisory, which also carries a peer's lease as one line).

THE RECORD, read here and written by the `lease` verb: `id`, `path`, `owner` (the session id or its prefix), `agent` (the id inside `agent-<id>`, or ""), `base` ({"." or `private/<name>`: sha}), `tree` (`development` or `landing`, the `--tree` it was cut with), `cut_from` and `created_at`, and optionally `lander`.

A LANDING-CUT LEASE IS ITS LANDER'S TO LAND (agent/plans/PLAN-simple-two-tree-loop.md D5, box B7). The development session cuts a lease with `--tree landing` to fix a failure the landing session handed over, and owns it; the landing session lands it once. So such a lease counts as unlanded for its lander only: the session the record's `lander` names, else any session whose own tree is the landing tree (`role` == `landing`). The owner's stop lists it as handed over and never blocks on it, so neither session's stop waits on the other's half.

LIVENESS COMES FROM THE ROSTER. A subagent's shell does not live between tool calls, so an empty cwd list proves nothing. A lease is held by a live roster row (by `agent`, or by the meta's recorded tree), by a worklist `[>]` item naming it, or by a process inside it. A blind roster says nothing, and a lease is never accused on a blind reading.

LANDED IS NOT `wl_scratch.git_doubt`, whose `--not --remotes` reads every commit landed on the unpushed live branch as undelivered. A commit counts as landed by `git cherry` against the live tip, or by its `(cherry picked from commit <sha>)` line on a local branch or the live tip. The live tip is the HEAD of the tree the survey stands in (`_tip_row`), except for a lease whose record's `cut_from` is the landing record's branch: its commits land on that branch, so they are judged against `refs/heads/<landing branch>` in each of its repos (`landing_tips`, R20261123.7). A landing branch a repo does not hold is a doubt, never a silent fall back to the development tip.

THE LANDING TREE IS NO LEASE (agent/plans/PLAN-two-track-merge-dev.md LT5). A lease is a linked tree under `<root>/.claude/worktrees/`, so the sibling landing tree, a linked tree outside it, is never surveyed, listed or accused from the development checkout. A stop in the landing tree surveys the leases under its own `.claude/worktrees/` against its own HEAD.

A STOP WITH NOTHING MOVED RUNS NO STATUS. Full figures are this session's leases only, cached in the state doc under a signature of each repo's lease HEAD, live tip, pin and index stat. A held lease drops its entry, so the stop after its writer ends reads the tree again. The limit: an unstaged edit made after the last reading moves none of these. The GC predicate runs its own status, so that limit costs a report and never a deletion.
"""

from __future__ import annotations

import calendar
import collections
import contextlib
import hashlib
import importlib.util
import json
import os
import pathlib
import re
import subprocess
import time
from typing import Any

import wl_core as C
import wl_leasehelp
import wl_parallel
import wl_roster
import wl_scratch

RECORD_DIR = "rediacc-worktrees"
# The record `tree` of a lease cut with `--tree landing`, and the tree role (wl_prscope.LANDING) of a stop in the landing tree.
LANDING_TREE = "landing"
PIN_ROOT = "refs/worktrees/"
HEADS_ROOT = "refs/heads/"
# The console's key in `tips`, `pins`, a lease's repos and a record's `base`; a submodule's is its store path under `modules/`.
CONSOLE = "."
GIT_TIMEOUT_S = 30
SHA_SHOWN = 12
PICKED_LINE = "(cherry picked from commit %s)"
# A lease commit whose change already landed through another commit (a duplicate fix by a second writer, whose pick was skipped): the lead records it with this trailer on a branch commit, `Lease-Landed-As: <lease sha> <landed sha>`. Equivalence of two different patches cannot be read mechanically, so it is an explicit record, never inferred.
LANDED_AS_LINE = "Lease-Landed-As: %s "
# A gitlink row whose commit moved with nothing else changed: submodule-first landing leaves it behind, and the submodule is judged on its own.
GITLINK_MOVED = "SC.."
# Waivers `gc --superseded-by` records, one JSON row per lease commit, beside the lease records (the `.jsonl` name keeps the `*.json` record glob off it).
SUPERSEDED_LEDGER = "superseded.jsonl"
# A hold, `<id>.hold` beside the records (the suffix keeps the `*.json` record glob off it): the lead parks a finished lease on purpose until its target lands (operator rulings ASKED:2026-12-04T18:10Z, rail 5). `{"item", "reason", "session", "held_at", "until", "never", "by", "answer", "state", "state_why"}`: `until` is the AND-combined target spec (`lease:<id>`, `box:<plan>#<sig8>`, `item:<id>`, `commit:<sha>`, `operator`), `never` a superseded copy that never lands (`by` names what superseded it), and `state` what the land tail last recorded: `held`, `released` or `needs-decision`.
HOLD_SUFFIX = ".hold"
HOLD_OPEN_STATES = (" ", "?", ">")
HOLD_STATE_HELD = "held"
HOLD_STATE_RELEASED = "released"
HOLD_STATE_DECIDE = "needs-decision"
HOLD_FIELDS = ("until", "by", "answer", "state", "state_why", "held_at")
ORPHAN_TREE = "a tree with no record"
ORPHAN_RECORD = "a record with no tree"
ORPHAN_PIN = "a pin with neither a record nor a tree"


# ONE READING PER RUN. The writers-now note (`.claude/hooks/post-bash/writers_now_note.py`) measured 15.1 s cold on 2026-12-07 against the hook runner's 10 s kill, and part of it was the same answer read again: `read_world` five times, `wl_boxaudit.bindings` three times, the vm:check probe twice. Inside `run_memo()` a value `memoized` computes is computed once per key and every later ask in that run gets the same object; outside one, every ask computes, so a long-lived process (the test suite, a stop that writes leases) never reads a world older than its own writes. A computation that raises stores nothing and the exception propagates. `RUN_MEMO_STATS` counts hits and misses for the tests.
# The scope and its counters live in wl_core, so the modules below this one share them; the names here are the same objects.
_RUN = C._RUN
RUN_MEMO_STATS = C.RUN_MEMO_STATS
run_memo = C.run_memo
memoized = C.memoized


def _git(cwd, *args):
    """stdout, or None when git failed or could not run. `--no-optional-locks` is load-bearing: a plain status rewrites the index the signature reads (wl_scratch.git_doubt records the same trap). A call fixed by the full shas it names is answered from the fact table (`wl_core.git_fact`), which every lease of the checkout shares."""
    fact = C.git_fact(args)
    if fact:
        kept = C.fact_get(cwd, args)
        if kept is not None:
            return kept[1] if kept[0] == 0 else None
    try:
        done = subprocess.run(
            ["git", "--no-optional-locks", "-C", str(cwd), *args],
            capture_output=True,
            text=True,
            errors="replace",
            timeout=GIT_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if fact and C.fact_kept(args, done.returncode):
        C.fact_put(cwd, args, done.returncode, done.stdout)
    return done.stdout if done.returncode == 0 else None


def ref_tip(tree, ref):
    """(sha, "") for `ref` peeled to a commit in `tree`, or ("", why): a ref `rev-parse --verify --quiet` reports absent (exit 1), or a git that failed or could not run, each named with its exit code and stderr."""
    try:
        done = subprocess.run(
            [
                "git",
                "--no-optional-locks",
                "-C",
                str(tree),
                "rev-parse",
                "--verify",
                "--quiet",
                ref + "^{commit}",
            ],
            capture_output=True,
            text=True,
            errors="replace",
            timeout=GIT_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return "", "git rev-parse %s could not run in %s: %s" % (ref, tree, exc)
    sha = done.stdout.strip()
    if done.returncode == 0 and sha:
        return sha, ""
    if done.returncode == 1:
        return "", "%s does not exist in %s" % (ref, tree)
    return "", "git rev-parse %s in %s exited %d: %s" % (
        ref,
        tree,
        done.returncode,
        done.stderr.strip()[:200],
    )


def landing_tips(repos, branch):
    """({repo: sha}, "") with each repo of one lease at `refs/heads/<branch>`, read through the lease's own tree (a linked tree shares its store's refs), or ({}, why) naming the first repo that could not say."""
    tips = {}
    for repo in sorted(repos):
        sha, why = ref_tip(repos[repo]["path"], "refs/heads/%s" % branch)
        if why:
            return {}, "cut from the landing branch %s, but %s" % (branch, why)
        tips[repo] = sha
    return tips, ""


def stores(common):
    """[(repo key, git dir)]: the console's, then each submodule store under `<common>/modules`."""
    out = [(CONSOLE, common)]
    modules = common / "modules"
    for pattern in ("*/HEAD", "*/*/HEAD"):
        out.extend(
            (head.parent.relative_to(modules).as_posix(), head.parent)
            for head in sorted(modules.glob(pattern))
        )
    return out


def parse_list(text):
    """`git worktree list --porcelain` as one {attribute: value} per tree, the main checkout first."""
    rows: list[dict[str, str]] = []
    row: dict[str, str] = {}
    for line in text.splitlines():
        if not line:
            if row:
                rows.append(row)
            row = {}
            continue
        key, _, value = line.partition(" ")
        row[key] = value
    if row:
        rows.append(row)
    return rows


def dirty_count(text):
    """The changed paths in `status --porcelain=v2` output, a moved gitlink's `.M SC..` row excused. `MM SC..` is also a staged change, so it counts, as `gc` keeps it."""
    count = 0
    for line in text.splitlines():
        fields = line.split(" ", 3)
        if (
            fields[0] in ("1", "2")
            and len(fields) > 2
            and fields[1] == ".M"
            and fields[2] == GITLINK_MOVED
        ):
            continue
        if line:
            count += 1
    return count


def _lease_id(path, base):
    """The first path segment under `base`, or ""."""
    prefix = str(base) + os.sep
    return path[len(prefix) :].split(os.sep, 1)[0] if path.startswith(prefix) else ""


def _tip_row(rows, here):
    """The listed tree the survey stands in (`here`, resolved), else git's first row, the main checkout. A landing tree (agent/plans/PLAN-two-track-merge-dev.md LT5) lands its leases on its own branch, so its HEAD is the live tip there, never the main checkout's."""
    for row in rows:
        path = row.get("worktree", "")
        if here and path and os.path.realpath(path) == here:
            return row
    return rows[0]


def _read_store(world, repo, store, base, here=""):
    # The branch heads ride the pin read: `lease_commits` keeps a lease whose live tip only moved forward when no branch lost a commit, and a `-x` line is searched over every branch.
    refs = _git(store, "for-each-ref", "--format=%(objectname) %(refname)", PIN_ROOT, HEADS_ROOT)
    if refs is None:
        world["doubts"].append("%s: its pins could not be read" % repo)
    else:
        heads = world["heads"].setdefault(repo, {})
        for line in refs.splitlines():
            sha, _, ref = line.partition(" ")
            if ref.startswith(HEADS_ROOT):
                heads[ref] = sha
            else:
                world["pins"].setdefault(ref[len(PIN_ROOT) :], {})[repo] = sha
    # No admin directory means no linked tree, by git's own layout, so most stores spend no second call.
    if not (store / "worktrees").is_dir():
        return
    listed = _git(store, "worktree", "list", "--porcelain")
    if listed is None:
        world["doubts"].append("%s: its trees could not be listed" % repo)
        return
    rows = parse_list(listed)
    if rows:
        world["tips"][repo] = _tip_row(rows, here).get("HEAD", "")
    for row in rows[1:]:
        path = row.get("worktree", "")
        lease_id = _lease_id(path, base)
        if not lease_id or not os.path.isdir(path):
            continue
        if repo == CONSOLE and C.lease_main(pathlib.Path(path)) is None:
            continue
        world["leases"].setdefault(lease_id, {})[repo] = {"path": path, "head": row.get("HEAD", "")}


def read_records(common, base):
    """{id: record} for every record whose tree belongs under `base`. An unreadable one stays, marked `broken`, because a record that cannot be read is still a claim on a tree."""
    out = {}
    for path in sorted((common / RECORD_DIR).glob("*.json")):
        try:
            record = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            record = None
        if not isinstance(record, dict):
            out[path.stem] = {"id": path.stem, "broken": True}
            continue
        if _lease_id(os.path.realpath(str(record.get("path") or "")), base):
            out[str(record.get("id") or path.stem)] = record
    return out


def mark_finished(root, agent_id, transcript, interim, now=None):
    """Write `<common>/rediacc-worktrees/agent-<agent_id>.finished` (`{"agent", "finished_at", "transcript"}`) when that agent has a lease record and this stop is final; rewritten atomically on every later final stop. Returns the marker path, or "" when nothing was written (an interim stop, an agent with no record, an unwritable directory). The sweep of host_temp.py reads it (agent/plans/PLAN-host-temp-disposal.md D6)."""
    if interim or not agent_id:
        return ""
    dirs = C._git_dirs(pathlib.Path(root))
    if dirs is None:
        return ""
    lease_id = "agent-%s" % agent_id
    records = dirs[1] / RECORD_DIR
    if not (records / (lease_id + ".json")).is_file():
        return ""
    marker = records / (lease_id + ".finished")
    body = {
        "agent": str(agent_id),
        "finished_at": int(time.time() if now is None else now),
        "transcript": str(transcript or ""),
    }
    tmp = records / ("%s.finished.%d.tmp" % (lease_id, os.getpid()))
    try:
        tmp.write_text(json.dumps(body), encoding="utf-8")
        os.replace(tmp, marker)
    except OSError:
        with contextlib.suppress(OSError):
            tmp.unlink()
        return ""
    return str(marker)


def read_holds(common):
    """{lease id: {"item", "reason", "session", "never", ...HOLD_FIELDS}} from `<id>.hold`. A hold that cannot be read, has no reason, or names no target (no item, no `until`, not `never`) stays as `{"broken": True}`, which parks nothing, so a damaged hold blocks again rather than hiding a lease. `session` is the writer's id prefix, "" when the record names none (`hold_check` then refuses it)."""
    out: dict[str, dict] = {}
    for path in sorted((common / RECORD_DIR).glob("*" + HOLD_SUFFIX)):
        lease_id = path.name[: -len(HOLD_SUFFIX)]
        try:
            hold = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            hold = None
        targeted = isinstance(hold, dict) and (
            hold.get("item") or hold.get("until") or hold.get("never")
        )
        if targeted and hold.get("reason"):
            out[lease_id] = {
                "item": str(hold.get("item") or ""),
                "reason": str(hold["reason"]),
                "session": str(hold.get("session") or ""),
                "never": bool(hold.get("never")),
                **{key: str(hold.get(key) or "") for key in HOLD_FIELDS},
            }
        else:
            out[lease_id] = {"broken": True}
    return out


def never_held(holds):
    """The ids among `holds` (`read_holds`' dict) held never (`worktree hold --never`): retired, they will not land, so no landing, deferral or unlanded count waits on them."""
    return frozenset(k for k, v in (holds or {}).items() if v.get("never"))


def hold_target(hold):
    """The words a report names a hold by: `#<item>`, `until <spec>` or `never`, joined."""
    if hold.get("never"):
        return "never (%s)" % (
            "superseded by %s" % hold["by"] if hold.get("by") else "no superseder named"
        )
    parts = []
    if hold.get("item"):
        parts.append("#%s" % hold["item"])
    if hold.get("until") and hold.get("until") != "item:%s" % hold.get("item"):
        parts.append("until %s" % hold["until"])
    return " ".join(parts) or "?"


TAG_MIN_CHARS = 4


def _tags_agree(owner, tag):
    """Whether a lease's `owner` and a writer's or item's `tag` name one session: the TAG is at least TAG_MIN_CHARS long and one is a prefix of the other, so a one- or two-character tag never agrees with every owner that starts with it. The owner is the lease record's own field (the session id "or its prefix"), so a short owner still agrees with its own full tag (review c9c88f05.1); an empty one agrees with nothing."""
    if not owner or len(tag or "") < TAG_MIN_CHARS:
        return False
    return owner.startswith(tag) or tag.startswith(owner)


def resolve_open_item(items, ref):
    """`(record, "")` for the open item (`[ ]`, `[?]`, `[>]`) `ref` names: its full id, else the one open id it is a prefix of. `(None, why)` for none or for an ambiguous prefix. Used where a hold is WRITTEN; the stop check reads the full id only (`hold_check`)."""
    ref = str(ref).lstrip("#")
    if not ref:
        return None, "no item id given"
    live = [rec for rec in items if rec.get("state") in HOLD_OPEN_STATES]
    for rec in live:
        if str(rec.get("id", "")) == ref:
            return rec, ""
    near = [rec for rec in live if str(rec.get("id", "")).startswith(ref)]
    if len(near) > 1:
        return None, "#%s is ambiguous: it starts %s" % (
            ref,
            ", ".join("#" + str(rec["id"]) for rec in near),
        )
    if near:
        return near[0], ""
    return None, "#%s is not an open worklist item" % ref


def owner_problem(hold_session, item, lease_owner):
    """Why a hold written by `hold_session` naming the folded item `item` is no hold of the lease `lease_owner` owns, or "". Both the writer and the item's `(<prefix>)` tag must be the lease's owner, so a session cannot park a peer's lease or hide behind a peer's item."""
    if not _tags_agree(lease_owner, hold_session):
        return "hold written by session %s, not the lease owner %s" % (
            hold_session or "(none recorded)",
            lease_owner or "(none recorded)",
        )
    tag = str(item.get("owner") or "")
    if not _tags_agree(lease_owner, tag):
        return "item #%s is %s, not the lease owner %s's" % (
            item["id"],
            "tagged %s" % tag if tag else "untagged",
            lease_owner,
        )
    return ""


def hold_check(hold, items, record):
    """`(parking record, "")` when the hold parks its lease: the item's record for an item hold, else `{"id": <item or "">, "state": ...}`. `(None, "")` for a hold whose target landed (its item closed, or the land tail recorded it released). `(None, why)` for a hold not honoured: unreadable, an id that is no open item's FULL id, or one that `owner_problem` refuses.

    Rail 5 (operator rulings ASKED:2026-12-04T18:10Z): a `never` hold parks for good; a hold the land tail recorded `needs-decision` parks and says so; an item target that is gone from the live items (removed with `~`) answers `(None, "needs-decision: ...")`, which the Stop hook reports and `worktree_lease` keeps out of every batch; a hold whose `until` names more than its item is released only by the land tail (`worktree_lease.release_holds`)."""
    if hold.get("broken"):
        return None, "its hold record could not be read"
    owner = str(record.get("owner") or "")[:8]
    if hold.get("never"):
        return {"id": hold.get("item") or "", "state": "never"}, ""
    state = hold.get("state") or HOLD_STATE_HELD
    if state == HOLD_STATE_RELEASED:
        return None, ""
    if state == HOLD_STATE_DECIDE:
        return {"id": hold.get("item") or "", "state": HOLD_STATE_DECIDE}, ""
    ref = hold.get("item") or ""
    if not ref or hold.get("until", "item:%s" % ref) not in ("", "item:%s" % ref):
        if not _tags_agree(owner, hold.get("session") or ""):
            return (
                None,
                "its hold is not honoured: hold written by session %s, not the lease owner %s"
                % (
                    hold.get("session") or "(none recorded)",
                    owner or "(none recorded)",
                ),
            )
        return {"id": ref, "state": HOLD_STATE_HELD}, ""
    found = next((rec for rec in items if str(rec.get("id", "")) == ref), None)
    if found is None:
        near = [rec for rec in items if str(rec.get("id", "")).startswith(ref)]
        if any(rec.get("state") in HOLD_OPEN_STATES for rec in near):
            return None, "its hold names #%s, which is not a full item id" % ref
        # Gone from the live items: removed with `~` (or never one), which is no landing of its target. It parks nothing here, so the Stop hook blocks and says why, and `worktree_lease` keeps the lease out of every batch (rail 5 (c)).
        return (
            None,
            "%s: item #%s is gone from the worklist (removed with ~), which lands nothing"
            % (
                HOLD_STATE_DECIDE,
                ref,
            ),
        )
    if found.get("state") not in HOLD_OPEN_STATES:
        return None, ""
    why = owner_problem(hold["session"], found, str(record.get("owner") or "")[:8])
    return (None, "its hold is not honoured: %s" % why) if why else (found, "")


def _stray_dirs(base):
    """Direct child directories of `base`, symlinks excluded."""
    try:
        with os.scandir(base) as it:
            return sorted(e.name for e in it if e.is_dir(follow_symlinks=False))
    except OSError:
        return []


def read_world(root):
    """Every lease fact readable from git and the record store. A checkout git cannot read holds nothing to follow. Read once per `run_memo()` scope per checkout (`memoized`); callers share that dict, and the one key a reader adds to it, `pending_of`'s `pending_read`, is a reading of the same world."""
    return memoized(("read_world", os.path.realpath(str(root))), lambda: _read_world(root))


def _read_world(root):
    world: dict[str, Any] = {
        "leases": {},
        "tips": {},
        "pins": {},
        "heads": {},
        "records": {},
        "holds": {},
        "dirs": [],
        "doubts": [],
    }
    root = pathlib.Path(root)
    dirs = C._git_dirs(root) if (root / ".git").exists() else None
    if dirs is None or not (dirs[1] / "HEAD").is_file():
        return world
    common = dirs[1]
    base = pathlib.Path(os.path.realpath(root / ".claude" / "worktrees"))
    # Only the console's store lists `root` itself; a submodule store keeps git's first row.
    here = os.path.realpath(root)
    for repo, store in stores(common):
        _read_store(world, repo, store, base, here if repo == CONSOLE else "")
    world["records"] = read_records(common, base)
    world["holds"] = read_holds(common)
    world["dirs"] = _stray_dirs(base)
    return world


def live_work(roster, cwd, session_id):
    """{"ids", "trees", "cwd"}: this session's live agents and the session's own directory, or None when the roster cannot say."""
    if not roster or roster.get("blind"):
        return None
    ids = set(roster.get("rows") or ())
    metas = wl_roster.load_metas(wl_roster.session_subagents_dir(cwd, session_id))
    trees = {
        os.path.realpath(metas[aid]["worktree"])
        for aid in ids
        if (metas.get(aid) or {}).get("worktree")
    }
    # A lead hands a lease over by path in the brief, so the record's agent is empty and the meta names no tree: only the prompt says who holds it, the way `gc` reads it.
    prompts = [
        (aid, wl_leasehelp.first_prompt((metas.get(aid) or {}).get("jsonl"))) for aid in sorted(ids)
    ]
    # A writer that cut its own lease (`./run.sh worktree lease`) has no agent in the record, no tree in its meta and no lease in its brief: only its transcript, which holds the printed path, ties it to the lease.
    transcripts = [
        (aid, str(metas[aid]["jsonl"]))
        for aid in sorted(ids)
        if (metas.get(aid) or {}).get("jsonl")
    ]
    return {
        "ids": ids,
        "trees": trees,
        "prompts": prompts,
        "transcripts": transcripts,
        "cwd": os.path.realpath(cwd) if cwd else "",
    }


TRANSCRIPT_CHUNK = 1 << 20


def transcript_names(jsonl, needle):
    """True when the transcript file holds `needle` (bytes of a lease path), read in chunks with an overlap so a match across a boundary counts. Raises OSError when the file cannot be read."""
    keep = len(needle) - 1
    tail = b""
    with open(jsonl, "rb") as fh:
        while True:
            block = fh.read(TRANSCRIPT_CHUNK)
            if not block:
                return False
            if needle in tail + block:
                return True
            tail = (tail + block)[-keep:] if keep > 0 else b""


# How far past a lease directory's own path `_named_after` keeps what a transcript wrote: longer than any lease id.
_NAME_WINDOW = 96


def _named_after(jsonl, base):
    """Every distinct run of _NAME_WINDOW bytes that follows `base` in the transcript, read once per file state: the survey asks each live transcript about each of some 90 leases of one directory. Raises OSError when the file cannot be read."""

    def scan():
        out = set()
        with open(jsonl, "rb") as fh:
            data = fh.read()
        at = data.find(base)
        while at >= 0:
            start = at + len(base)
            out.add(data[start : start + _NAME_WINDOW])
            at = data.find(base, at + 1)
        return out

    return C.file_memo(b"named-after:" + base, jsonl, scan)


def _transcript_names(jsonl, needle):
    """`transcript_names`, answered from `_named_after` for a path whose last part fits its window."""
    cut = needle.rfind(b"/") + 1
    if not cut or len(needle) - cut > _NAME_WINDOW:
        return transcript_names(jsonl, needle)
    return any(run.startswith(needle[cut:]) for run in _named_after(jsonl, needle[:cut]))


def transcript_holder(path, live):
    """(agent id, "") of the first live writer whose transcript names the lease `path`, or ("", why) naming the transcripts that could not be read (a lease is then never taken as held by them)."""
    needle = path.encode("utf-8")
    unreadable = []
    for aid, jsonl in live.get("transcripts") or ():
        try:
            if _transcript_names(jsonl, needle):
                return aid, ""
        except OSError as exc:
            unreadable.append("%s (%s)" % (aid, exc.strerror or exc))
    return "", "; ".join(unreadable)


def _holder(lease_id, record, live, leases, cwds):
    """What keeps this lease in use, or ""."""
    raw = str(record.get("path") or "")
    # realpath("") is the hook's own cwd, so a record with no path would read as the session standing inside it.
    path = os.path.realpath(raw) if raw else ""
    agent = str(record.get("agent") or "")
    if (agent and agent in live["ids"]) or (path and path in live["trees"]):
        return "a live writer"
    if not path:
        return ""
    if wl_scratch.lease_holder(lease_id, path, live.get("prompts") or ()):
        return "a live writer"
    if transcript_holder(path, live)[0]:
        return "a live writer"
    # A session working inside its own lease has no roster row, and its shell does not live between tool calls.
    here = live.get("cwd") or ""
    if here == path or here.startswith(path + os.sep):
        return "this session"
    item = wl_scratch.lease_holder(lease_id, path, leases)
    if item:
        return "live item #%s" % item
    if any(c == path or c.startswith(path + os.sep) for c in cwds):
        return "a process inside it"
    return ""


def signature(repos, tips, pins, pending=frozenset()):
    """What the cached figures of one lease rest on. Reads files only, so an unmoved lease costs no git call. The live `pending` leases a waiver may name are part of it, so a collected pending tree reads the commit unlanded again."""
    parts = []
    for repo in sorted(repos):
        row = repos[repo]
        parts.append(
            [repo, row["head"], tips.get(repo, ""), pins.get(repo, ""), index_stamp(row["path"])]
        )
    parts.append(sorted(pending))
    return hashlib.sha1(json.dumps(parts).encode("utf-8")).hexdigest()[:16]


def index_stamp(path):
    """[mtime_ns, size] of the index of the tree at `path`, [] when it cannot be read: what a cached `git status` count rests on."""
    dirs = C.memoized(("git-dirs", str(path)), lambda: C._git_dirs(pathlib.Path(path)))
    if dirs is None:
        return []
    try:
        st = os.stat(dirs[0] / "index")
    except OSError:
        return []
    return [st.st_mtime_ns, st.st_size]


def _changed_lines(tree, sha):
    """The multiset of (file, sign, line) a commit adds and removes, or None when git could not say."""
    text = _git(tree, "show", "--format=", "--no-color", "--no-ext-diff", "-U0", sha)
    if text is None:
        return None
    rows: collections.Counter = collections.Counter()
    current = ""
    header = False  # between a `diff --git` line and its first `@@`: only there are `--- `/`+++ ` file names (review b354045b.1/.2)
    for line in text.splitlines():
        if line.startswith("diff --git "):
            header = True
        elif line.startswith("@@"):
            header = False
        elif header:
            if line.startswith("+++ "):
                current = line[4:]
        elif line[:1] in ("+", "-"):  # `in "+-"` holds for an empty line too (review b354045b.3)
            rows[(current, line[0], line[1:])] += 1
    return rows


def rewritten_twins(tree, shas, tip):
    """The members of `shas` the live `tip` holds a rewritten twin of, or None when git could not say. A rebase, a conflict resolution or an amend keeps the author, the author date, the subject and the files a commit touches and changes its patch, so neither `git cherry` nor a `-x` line (which names only the last rewrite) can tie an older head in the reflog to what landed. The same key alone is not proof, since a resolution can drop a hunk: a twin counts only when its patch holds every added and removed line of the older commit (review 71e8f295.1), and a rewrite that changed a line instead of keeping it reads as unlanded, which keeps the tree."""
    wanted = {}
    for sha in shas:
        head = _git(tree, "log", "-1", "--format=%at%x00%ae%x00%s", sha)
        files = _git(tree, "diff-tree", "--root", "--no-commit-id", "--name-only", "-r", sha)
        if head is None or files is None:
            return None
        wanted[sha] = (tuple(head.rstrip("\n").split("\0")), sorted(files.split()))
    if not wanted:
        return set()
    since = min(int(key[0]) for key, _files in wanted.values()) - 1
    text = _git(tree, "log", "--since=%d" % since, "--format=%H%x00%at%x00%ae%x00%s", tip)
    if text is None:
        return None
    twins: dict[tuple, list[str]] = {}
    for line in text.splitlines():
        sha, *key = line.split("\0")
        twins.setdefault(tuple(key), []).append(sha)
    found = set()
    for sha, (key, files) in wanted.items():
        for twin in twins.get(key, []):
            touched = _git(tree, "diff-tree", "--root", "--no-commit-id", "--name-only", "-r", twin)
            if touched is None:
                return None
            if sorted(touched.split()) != files:
                continue
            old_rows = _changed_lines(tree, sha)
            new_rows = _changed_lines(tree, twin)
            if old_rows is None or new_rows is None:
                return None
            if not old_rows - new_rows:
                found.add(sha)
                break
    return found


def unlanded_commits(tree, head, pin, tip, base, pending=frozenset(), rewritten=False):
    """The commits of `head` and `pin` the live tip does not hold, or None when git could not say. `base` only narrows the history searched for a `-x` line. `pending` is the set of lease ids a `--superseded-by <sha>=pending:<lease-id>` waiver may name while they are live (`pending_alive`). `rewritten` also reads a commit as landed when the tip holds its rewritten twin (`rewritten_twins`), which the listing and gc set for the older heads a reflog keeps."""
    got = _unlanded_detail(tree, head, pin, tip, base, pending, rewritten)
    return None if got is None else got["left"]


def _unlanded_detail(
    tree, head, pin, tip, base, pending=frozenset(), rewritten=False, branches=True
):
    """`unlanded_commits`' answer as {"left", "pre", "sensitive"}, or None when git could not say. `branches` False reads a `-x` or `Lease-Landed-As:` line only on the history of `tip` itself, never on any other branch: the landed-claim guard's count (wl_landclaim, operator ruling R1 of 2026-12-08), where a pick on a side branch lands nothing.
    `pre` is what stays unlanded before the revert pairs are dropped: every test a commit passes to read as landed (the tip's patch-equivalent, a `-x` line on a branch or the tip, a `Lease-Landed-As:` row or a ledger waiver whose landed sha the tip holds) keeps passing while the tip and the branches only gain commits, so a reading whose `pre` is empty stays empty then (`_tip_moved_keeps`).
    `sensitive` is true when a `Lease-Landed-As:` line or a ledger row names a member of `pre`: its landed sha may reach the tip later without the commit itself showing up anywhere a newer tip adds, so such a reading is never carried."""
    found: list[str] = []
    for ref in dict.fromkeys(r for r in (head, pin) if r):
        text = _git(tree, "cherry", tip, ref)
        if text is None:
            return None
        for line in text.splitlines():
            if line.startswith("+ ") and line[2:].strip() not in found:
                found.append(line[2:].strip())
    if not found:
        return {"left": [], "pre": [], "sensitive": False}
    greps = ["--grep=" + PICKED_LINE % sha for sha in found]
    greps += ["--grep=" + LANDED_AS_LINE % sha for sha in found]
    narrow = ["--not", base] if base else []
    text = _git(
        tree,
        "log",
        "-F",
        *greps,
        "--format=%B",
        *(["--branches"] if branches else []),
        tip,
        *narrow,
    )
    if text is None:
        return None
    recorded = {
        pair[0]
        for pair in (
            ln.split()[1:] for ln in text.splitlines() if ln.startswith("Lease-Landed-As:")
        )
        if len(pair) >= 2
        and tip
        and _git(tree, "merge-base", "--is-ancestor", pair[1] + "^{commit}", tip) is not None
    }
    left = [sha for sha in found if PICKED_LINE % sha not in text and sha not in recorded]
    if left:
        waived = superseded_commits(tree, set(left), tip, pending)
        left = [sha for sha in left if sha not in waived]
    if left and rewritten:
        twins = rewritten_twins(tree, left, tip)
        if twins is None:
            return None
        left = [sha for sha in left if sha not in twins]
    named = {
        ln.split()[1]
        for ln in text.splitlines()
        if ln.startswith("Lease-Landed-As:") and len(ln.split()) > 1
    }
    if left:
        named.update(str(row.get("sha") or "") for row in ledger_rows(tree) if row.get("landed"))
    return {
        "left": _drop_revert_pairs(tree, left),
        "pre": left,
        "sensitive": any(sha in named for sha in left),
    }


def ledger_path(tree):
    """The ledger file of the console's store as seen from `tree` (a console tree, or a submodule tree whose store sits below it), or None."""
    dirs = C._repo_git_dirs(tree)
    if dirs is not None:
        here = pathlib.Path(os.path.realpath(dirs[1]))
    else:
        common = _git(tree, "rev-parse", "--path-format=absolute", "--git-common-dir")
        if not common or not common.strip():
            return None
        here = pathlib.Path(common.strip())
    for candidate in (here, *here.parents):
        if (candidate / RECORD_DIR).is_dir():
            return candidate / RECORD_DIR / SUPERSEDED_LEDGER
    return None


def ledger_rows(tree):
    """The dict rows of the superseded ledger as seen from `tree`, [] when there is none or it cannot be read."""
    path = ledger_path(tree)
    if path is None:
        return []
    return list(C.file_memo("superseded-ledger", path, lambda: _ledger_rows(path)))


def _ledger_rows(path):
    """`ledger_rows`, parsed from the file; the callers only read the rows."""
    try:
        text = path.read_text(encoding="utf-8")
    except OSError:
        return []
    rows = []
    for line in text.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            rows.append(row)
    return rows


def superseded_commits(tree, shas, tip, pending=frozenset()):
    """The members of `shas` the ledger waives: a `dropped` row (`gc --drop`) always, others each only while its landed sha is still an ancestor of `tip`, or, for a row recorded as `pending:<lease-id>` (R20261117.6), while that lease is in `pending` (`pending_alive`): the change waits in a second live lease, so this commit is no work of its own, and the waiver ends with that lease."""
    if not tip:
        return set()
    out = set()
    for row in ledger_rows(tree):
        sha, landed = str(row.get("sha") or ""), str(row.get("landed") or "")
        waiting = str(row.get("pending") or "")
        if sha in shas and waiting and not landed:
            # A lease cannot wait on itself: its own commits are the work.
            if waiting in pending and waiting != str(row.get("lease") or ""):
                out.add(sha)
            continue
        if sha in shas and row.get("dropped") is True and not landed:
            # `gc --drop` is the lead's recorded decision to give this commit up with no landed twin: it is no work to land, for land, the listing and gc alike (lease d778be9d-1451 kept listing a dropped 8ae6aab41f; item #87533612 point 2).
            out.add(sha)
            continue
        # A change split across commits records them joined with "+"; every one must still be on the tip, and a row with no part at all ("+", "++") waives nothing (review 918cfd41.2).
        parts = [part for part in landed.split("+") if part]
        if (
            sha in shas
            and parts
            and all(
                _git(tree, "merge-base", "--is-ancestor", part + "^{commit}", tip) is not None
                for part in parts
            )
        ):
            out.add(sha)
    return out


def pending_alive(world, root, live, leases, cwds, cache=None):
    """The lease ids that `pending:<lease-id>` ledger rows name and that are live (R20261117.6): a record and a tree exist, and the lease has a holder or unlanded commits of its own (read without any pending waiver, so two leases cannot keep each other alive). `cache` is `lease_commits`' cache: each pending lease's unwaived reading is kept under its entry's `unwaived` and carried the way `_lease_reading` carries a repo."""
    names = {
        str(row.get("pending") or "")
        for row in ledger_rows(pathlib.Path(root))
        if row.get("pending") and not row.get("landed")
    }
    alive = set()
    for lease_id in sorted(names):
        record = world["records"].get(lease_id)
        repos = world["leases"].get(lease_id)
        if not isinstance(record, dict) or record.get("broken") or not repos:
            continue
        if live is not None and _holder(lease_id, record, live, leases, cwds):
            alive.add(lease_id)
            continue
        if not isinstance(cache, dict):
            got = figures(
                repos,
                world["tips"],
                world["pins"].get(lease_id) or {},
                record.get("base") or {},
            )
        else:
            entry = cache.get(lease_id)
            entry = entry if isinstance(entry, dict) else {}
            prior = entry.get("unwaived")
            got = _lease_reading(
                repos,
                world["tips"],
                world["pins"].get(lease_id) or {},
                record.get("base") or {},
                frozenset(),
                ledger_stamp(root),
                world.get("heads") or {},
                prior if isinstance(prior, dict) else {},
                {},
            )
            if "repos" in got:
                entry["unwaived"] = got["repos"]
                cache[lease_id] = entry
        if got.get("commits"):
            alive.add(lease_id)
    return alive


def ledger_stamp(root):
    """ "<size>.<mtime_ns>" of the superseded ledger as seen from `root`, "" when there is none: a waiver written to it moves no lease's signature, so every cached reading that applied it carries this stamp."""
    ledger = ledger_path(pathlib.Path(root))
    if ledger is None:
        return ""
    try:
        st = ledger.stat()
    except OSError:
        return ""
    return "%d.%d" % (st.st_size, st.st_mtime_ns)


def _patch_id(tree, *diff_args):
    """The stable patch-id of `git diff <diff_args>`, or "" for an empty patch or when git could not say. Between two full shas it is a git fact, kept under a `patch-id` key so neither the diff nor the hash runs again."""
    call = ("diff", "--no-ext-diff", *diff_args)
    fact = ("patch-id", *call) if C.git_fact(call) else None
    if fact:
        kept = C.fact_get(tree, fact)
        if kept is not None:
            return kept[1]
    patch = _git(tree, *call)
    if not patch:
        if patch == "" and fact:
            C.fact_put(tree, fact, 0, "")
        return ""
    try:
        done = subprocess.run(
            ["git", "--no-optional-locks", "-C", str(tree), "patch-id", "--stable"],
            input=patch,
            capture_output=True,
            text=True,
            errors="replace",
            timeout=GIT_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return ""
    if done.returncode != 0 or not done.stdout.split():
        return ""
    if fact:
        C.fact_put(tree, fact, 0, done.stdout.split()[0])
    return done.stdout.split()[0]


def _same_file_set_commits(tree, shas):
    """The members of `shas` whose changed-path set equals another member's, in `shas` order (`_file_sets`), so two paths differing only by leading or trailing whitespace stay distinct. A commit whose paths could not be read (git failed, or a merge with no diff of its own) stays a candidate, so the filter only ever narrows what a patch-id comparison would have decided."""
    files = _file_sets(tree, shas)
    if files is None:
        return list(shas)
    count: dict[frozenset[str], int] = {}
    for sha in shas:
        if files.get(sha):
            count[files[sha]] = count.get(files[sha], 0) + 1
    return [sha for sha in shas if sha not in files or not files[sha] or count[files[sha]] > 1]


def _drop_revert_pairs(tree, left):
    """`left` without every commit and its exact revert. A lease that committed a change and then reverted it holds a net-zero pair that no pick could ever land, so it would keep the tree uncollectable forever. A revert counts only when its patch-id equals that of the commit's diff reversed (`git diff C C^`), whatever its message says; a partial revert differs and both stay."""
    if len(left) < 2:
        return left
    # One `git log` names every commit's file set; an exact inverse touches the very same paths, so only commits that share a file set with another can be a pair and the patch-ids are read for those alone.
    candidates = _same_file_set_commits(tree, left)
    if len(candidates) < 2:
        return left
    left_all, left = left, candidates
    forward = {sha: _patch_id(tree, sha + "^", sha) for sha in left}
    inverse = {sha: _patch_id(tree, sha, sha + "^") for sha in left}
    dropped: set[str] = set()
    for change in left:
        if change in dropped or not inverse[change]:
            continue
        for revert in left:
            if revert != change and revert not in dropped and forward[revert] == inverse[change]:
                dropped.update((change, revert))
                break
    return [sha for sha in left_all if sha not in dropped]


def figures(repos, tips, pins, base, pending=frozenset()):
    """{"dirty", "commits", "paths"} for one lease, or {"doubt"} naming the repo git could not read. `pending` is `pending_alive`'s set."""
    dirty, commits, paths = 0, {}, {}
    for repo in sorted(repos):
        row = repos[repo]
        status = _git(row["path"], "status", "--porcelain=v2", "--untracked-files=normal")
        if status is None:
            return {"doubt": "git status failed in %s" % repo}
        dirty += dirty_count(status)
        left = unlanded_commits(
            row["path"],
            row["head"],
            pins.get(repo, ""),
            tips.get(repo, ""),
            base.get(repo, ""),
            pending,
        )
        if left is None:
            return {"doubt": "the landed reading failed in %s" % repo}
        if left:
            commits[repo] = left
            # The paths the unlanded commits touch, read once per signature: `unlanded_lines` names the resolver classes `land --all` is predicted to use for them (PLAN-landing-all.md D5).
            touched = _git(row["path"], "show", "--no-renames", "--name-only", "--format=", *left)
            if touched is None:
                return {"doubt": "the touched-path reading failed in %s" % repo}
            paths[repo] = sorted({ln.strip() for ln in touched.splitlines() if ln.strip()})
    return {"dirty": dirty, "commits": commits, "paths": paths}


def finished_marker(root, lease_id):
    """True when `<common>/rediacc-worktrees/<lease_id>.finished` exists (`mark_finished`): the lease's agent reached a final stop."""
    dirs = C._git_dirs(pathlib.Path(root))
    return dirs is not None and (dirs[1] / RECORD_DIR / (lease_id + ".finished")).is_file()


def lease_commits(root, world=None, cache=None):
    """{lease id: {"record", "repos", "commits", "dirty"}} for every lease of every owner that has a readable record and a tree, or {lease id: {"record", "doubt"}} for one git could not read (agent/plans/PLAN-box-lease-binding.md D1).

    `commits` is {repo: [sha]}: each repo's commits past the record's `base` on the lease HEAD and its pin that `unlanded_commits` does not find landed, superseded or reverted, so a landed or waived commit is never listed. The live tip is the one `survey` judges against: the HEAD of the tree `root` stands in, or the landing branch for a lease cut from it. `world` is `read_world(root)` when the caller already holds one.

    `cache` ({lease id: {"sig", "commits", "dirty", "repos"}}, updated in place) keeps what has not moved off git. A lease whose `signature` has not moved is answered whole, the way `survey` keeps its own. Each repo of a lease is also kept on its own (`repos`, keyed by `_repo_key`: its HEAD, pin, base, index stamp, the pending set and the ledger's stat), so a repo whose live tip did not move costs nothing when a sibling's did, and one whose tip only moved forward is carried when `_tip_moved_keeps` proves no commit the move added can land what it read as unlanded: a commit on the live branch moves every lease's tip, and reading all of them again cost 26 s on 2026-12-05. An unstaged edit after the last reading moves no signature, the limit `survey` documents.
    """
    world = read_world(root) if world is None else world
    out: dict[str, dict] = {}
    landing = C.landing_record(pathlib.Path(root))
    landing_branch = landing["branch"] if landing else ""
    pending = pending_of(world, root, cache)
    # A waiver written to the superseded ledger moves no lease's signature, so the ledger's own stat is part of each cached entry's.
    waivers = ledger_stamp(root)
    deltas: dict = {}
    for lease_id in sorted(set(world["leases"]) & set(world["records"])):
        record = world["records"][lease_id]
        if record.get("broken"):
            continue
        repos = world["leases"][lease_id]
        tips = world["tips"]
        if landing_branch and str(record.get("cut_from") or "") == landing_branch:
            tips, why = landing_tips(repos, landing_branch)
            if why:
                out[lease_id] = {"record": record, "doubt": why}
                continue
        pins = world["pins"].get(lease_id) or {}
        sig = "%s:%s" % (signature(repos, tips, pins, pending), waivers)
        got = cache.get(lease_id) if isinstance(cache, dict) else None
        if not isinstance(got, dict) or got.get("sig") != sig:
            prior = got.get("repos") if isinstance(got, dict) else None
            got = _lease_reading(
                repos,
                tips,
                pins,
                record.get("base") or {},
                pending,
                waivers,
                world.get("heads") or {},
                prior if isinstance(prior, dict) else {},
                deltas,
            )
            if "doubt" in got:
                out[lease_id] = {"record": record, "doubt": got["doubt"]}
                continue
            got["sig"] = sig
            if isinstance(cache, dict):
                unwaived = (cache.get(lease_id) or {}).get("unwaived")
                if unwaived is not None:
                    got["unwaived"] = unwaived
                cache[lease_id] = got
        out[lease_id] = {
            "record": record,
            "repos": {repo: row["path"] for repo, row in repos.items()},
            "commits": got["commits"],
            "dirty": got["dirty"],
        }
    return out


def pending_of(world, root, cache=None):
    """`pending_alive(world, root, None, [], [], cache)`, read once per `world`: the binding key and the lease figures both sign with it, and each reading runs git in every pending lease the cache cannot carry."""
    memo = world.get("pending_read")
    if not isinstance(memo, frozenset):
        memo = frozenset(pending_alive(world, root, None, [], [], cache))
        world["pending_read"] = memo
    return set(memo)


def _repo_key(row, pin, base, pending, waivers):
    """What one repo's cached reading rests on apart from the live tip and the branch heads: the lease HEAD, its pin, the record's base, the index stamp (the `git status` count), the live pending set and the superseded ledger's stat."""
    return json.dumps([row["head"], pin, base, index_stamp(row["path"]), sorted(pending), waivers])


def _lease_reading(repos, tips, pins, base, pending, waivers, heads, prior, deltas):
    """{"commits", "dirty", "repos"} for one lease, or {"doubt"} naming the repo git could not read. Each repo's reading in `prior` is carried when its `_repo_key` holds and its live tip and branch heads are the ones it was read at, or moved only forward with nothing landing what it read as unlanded (`_tip_moved_keeps`); otherwise the repo is read again. `deltas` memoizes `_tip_delta` across the leases of one call."""
    dirty, commits, kept = 0, {}, {}
    for repo in sorted(repos):
        row = repos[repo]
        tip = tips.get(repo, "")
        now_heads = heads.get(repo) or {}
        key = _repo_key(row, pins.get(repo, ""), base.get(repo, ""), pending, waivers)
        was = prior.get(repo)
        reading: dict[str, Any] | None = None
        if isinstance(was, dict) and was.get("key") == key:
            memo = (
                repo,
                str(was.get("tip") or ""),
                tip,
                json.dumps(was.get("heads") or {}, sort_keys=True),
            )
            if memo not in deltas:
                deltas[memo] = _tip_delta(
                    row["path"], was.get("tip") or "", tip, was.get("heads") or {}, now_heads
                )
            if _tip_moved_keeps(was, deltas[memo]):
                reading = dict(was, tip=tip, heads=now_heads)
        if reading is None:
            reading = _repo_reading(row, pins.get(repo, ""), tip, base.get(repo, ""), pending)
            if "doubt" in reading:
                return {"doubt": "%s in %s" % (reading["doubt"], repo)}
            reading.update(key=key, tip=tip, heads=now_heads)
        kept[repo] = reading
        dirty += int(reading["dirty"])
        if reading["left"]:
            commits[repo] = list(reading["left"])
    return {"commits": commits, "dirty": dirty, "repos": kept}


def _repo_reading(row, pin, tip, base, pending):
    """One repo's fresh reading: {"dirty", "left", "pre", "sensitive", "files"} (`_unlanded_detail`, and the path set of each `pre` commit), or {"doubt"}."""
    status = _git(row["path"], "status", "--porcelain=v2", "--untracked-files=normal")
    if status is None:
        return {"doubt": "git status failed"}
    got = _unlanded_detail(row["path"], row["head"], pin, tip, base, pending)
    if got is None:
        return {"doubt": "the landed reading failed"}
    files = {}
    if got["pre"]:
        sets = _file_sets(row["path"], got["pre"])
        # Path sets unread: the reading is still right, only never carried across a tip move.
        files = {sha: sorted(paths) for sha, paths in (sets or {}).items()}
    return {
        "dirty": dirty_count(status),
        "left": got["left"],
        "pre": got["pre"],
        "sensitive": got["sensitive"],
        "files": files,
    }


def _tip_delta(tree, old_tip, new_tip, old_heads, new_heads):
    """What moved between two readings of one store: {"shas", "bodies", "sets", "merge"} over the commits the new tip and branch heads reach that the old ones did not (their shas, their messages joined, their changed-path sets, and whether one is a merge), or None when the move was not forward only (the old tip is not an ancestor of the new one, a branch lost a commit, or git could not say), which no carried reading survives."""
    if old_tip == new_tip and old_heads == new_heads:
        return {"shas": set(), "bodies": "", "sets": set(), "merge": False}
    if not old_tip or not new_tip:
        return None
    if _git(tree, "rev-list", "-1", old_tip, "--not", new_tip) != "":
        return None
    old = sorted(set(old_heads.values()))
    new = sorted(set(new_heads.values()))
    if old and _git(tree, "rev-list", "-1", *old, "--not", new_tip, *new) != "":
        return None
    text = _git(
        tree,
        "log",
        "-z",
        "--no-renames",
        "--name-only",
        "--format=%x01%H%x00%P%x00%B%x02",
        new_tip,
        *new,
        "--not",
        old_tip,
        *old,
    )
    if text is None:
        return None
    delta: dict[str, Any] = {"shas": set(), "bodies": "", "sets": set(), "merge": False}
    bodies = []
    for chunk in text.split("\x01")[1:]:
        head, _, rest = chunk.partition("\x02")
        sha, _, tail = head.partition("\0")
        parents, _, body = tail.partition("\0")
        delta["shas"].add(sha.strip())
        delta["merge"] = delta["merge"] or len(parents.split()) > 1
        bodies.append(body)
        names = rest.removeprefix("\0").removeprefix("\n").split("\0")
        delta["sets"].add(frozenset(n for n in names if n))
    delta["bodies"] = "\n".join(bodies)
    return delta


def _tip_moved_keeps(was, delta):
    """True when a repo reading taken at an older tip still answers at the newer one. The move must be forward only (`delta` not None). A reading with nothing unlanded before the revert pairs (`pre` empty) then stays so (`_unlanded_detail`). Otherwise each unlanded commit must stay untouched by what the move added: not reached by it, its sha named in none of the added messages (a `-x` line or a `Lease-Landed-As:` row), and no added commit changing the very path set it changes, which a patch-equivalent commit (`git cherry`) always does; an added merge, a commit whose path set was not read, and a reading `sensitive` to a landed sha are read again."""
    if delta is None:
        return False
    pre = was.get("pre")
    if not isinstance(pre, list):
        return False
    if not pre:
        return True
    if was.get("sensitive") or delta["merge"]:
        return False
    files = was.get("files") or {}
    for sha in pre:
        paths = files.get(sha)
        if not paths or sha in delta["shas"] or sha in delta["bodies"]:
            return False
        if frozenset(paths) in delta["sets"]:
            return False
    return True


def _file_sets(tree, shas):
    """{sha: frozenset of changed paths} for `shas` from one `git log -z`, or None when git failed. Paths are read verbatim (NUL between names, whitespace kept); a merge or an empty commit maps to an empty set."""
    text = _git(
        tree,
        "log",
        "-z",
        "--no-walk=unsorted",
        "--no-renames",
        "--name-only",
        "--format=%x01%H",
        *shas,
    )
    if text is None:
        return None
    files: dict[str, frozenset[str]] = {}
    # With -z a record is `\x01<sha>\0\n<name>\0<name>\0`: the sha ends at the first NUL, one newline follows it, and every name after that is NUL-terminated and kept verbatim.
    for chunk in text.split("\x01")[1:]:
        sha, _, rest = chunk.partition("\0")
        names = rest.removeprefix("\n").split("\0")
        files[sha.strip()] = frozenset(n for n in names if n)
    return files


# The class every path meets first in `land --all` (land_resolvers.resolve's pre-pass), the class of a path no table rule matches (a stop for a hand resolution), and the answer when the table cannot be read.
CLASS_IDENTICAL = "identical"
CLASS_UNMATCHED = "unmatched"
CLASS_UNREAD = "unread"
# What `_entry_classes` keys on: the table and the module that reads it.
RESOLVER_TABLE = ".ci/config/land-resolvers.json"
RESOLVER_CODE = ".ci/rediacc_ci/dev/land_resolvers.py"
_SYSPATH_HOP = pathlib.Path(__file__).resolve().parents[2] / "rediacc_hooks" / "syspath.py"


def _land_resolvers():
    """`rediacc_ci.dev.land_resolvers` through the canonical `.claude` hop's scoped `.ci` loader, loaded by file because this module lives outside the `rediacc_hooks` package. Raises ImportError when it cannot load."""
    spec = importlib.util.spec_from_file_location("_wl_worktrees_syspath", _SYSPATH_HOP)
    if spec is None or spec.loader is None:
        raise ImportError("no loadable %s" % _SYSPATH_HOP)
    hop = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(hop)
    return hop.import_from_ci("rediacc_ci.dev.land_resolvers")


def resolver_classes(root, paths):
    """The resolver classes `land --all` is predicted to use for `paths` ({repo: [path]}, `.` for the console), in table order: `identical` first, then each matched rule's resolver, then `unmatched` when a path matches no rule. `["unread"]` when the table cannot be read, so a blind prediction is said rather than guessed; `[]` for no path."""
    if not any(paths.values()):
        return []
    try:
        table = _land_resolvers().load_table(pathlib.Path(root))
    except Exception:
        return [CLASS_UNREAD]
    used, unmatched = set(), False
    for repo, rels in paths.items():
        for rel in rels:
            rule = table.match(repo, rel)
            if rule is None:
                unmatched = True
            else:
                used.add(rule.resolver)
    ordered = [CLASS_IDENTICAL]
    ordered.extend(dict.fromkeys(rule.resolver for rule in table.rules if rule.resolver in used))
    if unmatched:
        ordered.append(CLASS_UNMATCHED)
    return ordered


def _entry_classes(root, entry):
    """`resolver_classes` of a cached lease reading, kept in the entry beside the paths it answers for while the resolver table's file and its reader stand; an unread table is never kept."""
    where = pathlib.Path(root) / RESOLVER_TABLE
    here = pathlib.Path(__file__).resolve().parents[3] / RESOLVER_CODE
    sig = [list(C.file_sig(p) or ()) for p in (where, here)]
    kept = entry.get("classes")
    if isinstance(kept, list) and len(kept) == 2 and kept[0] == sig:
        return list(kept[1])
    classes = resolver_classes(root, entry.get("paths") or {})
    if classes != [CLASS_UNREAD]:
        entry["classes"] = [sig, list(classes)]
    return classes


def _record_orphans(world, trees):
    records = set(world["records"])
    return (
        [(lease_id, ORPHAN_TREE) for lease_id in sorted(trees - records)]
        + [(lease_id, ORPHAN_RECORD) for lease_id in sorted(records - trees)]
        + [(lease_id, ORPHAN_PIN) for lease_id in sorted(set(world["pins"]) - trees - records)]
    )


def landing_cut(record):
    """True for a lease cut with `--tree landing` (its record's `tree`)."""
    return str(record.get("tree") or "") == LANDING_TREE


def lands_it(record, session_id, role):
    """Is this stop's session the one that lands `record`? A landing-cut lease: the session its `lander` names, else any stop whose own tree is the landing tree. Any other lease: its owner."""
    if landing_cut(record):
        lander = str(record.get("lander") or "")[:8]
        if lander:
            return C.owned_by_me(lander, session_id)
        return role == LANDING_TREE
    return C.owned_by_me(str(record.get("owner") or "")[:8] or None, session_id)


def _figures_ahead(mine, world, cache, pending, landing_branch):
    """{lease id: (signature, figures)} for each lease of `mine` whose cached entry `survey` will not reuse, read at once (wl_parallel): each `figures` is a few read-only gits (`--no-optional-locks`), and fifteen leases in a row cost about 8 s of one stop on 2026-12-12.

    Read ahead of `survey`'s loop, so a lease the loop then skips (held, parked, unknown) is read for nothing; the loop takes an answer only under the signature it computes itself and otherwise reads as before. A lease cut from the landing branch is left to the loop, whose tips come from `landing_tips` there."""
    owed = []
    for lease_id, record in mine:
        repos = world["leases"].get(lease_id)
        if not repos or (landing_branch and str(record.get("cut_from") or "") == landing_branch):
            continue
        pins = world["pins"].get(lease_id) or {}
        sig = signature(repos, world["tips"], pins, pending)
        entry = cache.get(lease_id) if isinstance(cache, dict) else None
        if isinstance(entry, dict) and entry.get("sig") == sig and "paths" in entry:
            continue
        owed.append(
            (lease_id, sig, (repos, world["tips"], pins, record.get("base") or {}, pending))
        )
    got = wl_parallel.map_ordered(figures, [args for _lid, _sig, args in owed])
    return {lid: (sig, fig) for (lid, sig, _args), fig in zip(owed, got, strict=True)}


def survey(root, session_id, items, live_fn, cache, role="", armed=None):
    """The stop's reading. `items` are the store's folded records, `live_fn` answers `live_work` when first needed, `cache` is what the last stop returned, `role` is this stop's tree role (wl_prscope.tree_role: `landing`, `development` or ""), and `armed` maps a lease id to the armed action covering it right now ({"item", "aid", "state"}; wl_checks.armed_lease_cover, agent/plans/PLAN-armed-actions.md Design 6).

    Returns `unlanded` [{"id", "path", "dirty", "commits"}], `armed` (the same rows plus "item", "aid" and "state", for leases an armed action covers, which block nothing), `held` and `unknown` (ids), `peers` [{"id", "owner", "path"}], `handed` [{"id", "lander", "path"}] (landing-cut leases this session owns and its lander lands), `parked` [{"id", "item", "reason"}] (leases this session owns that a hold keeps from blocking while its item is open), `orphans` [(id, why)], `doubts` [text] and `cache`.
    """
    world = read_world(root)
    out: dict[str, Any] = {
        "unlanded": [],
        "armed": [],
        "held": [],
        "unknown": [],
        "peers": [],
        "handed": [],
        "parked": [],
        "orphans": [],
        "doubts": list(world["doubts"]),
        "cache": {},
    }
    trees = set(world["leases"]) | set(world["dirs"])
    out["orphans"] = _record_orphans(world, trees)
    mine = []
    for lease_id in sorted(trees & set(world["records"])):
        record = world["records"][lease_id]
        if record.get("broken"):
            out["doubts"].append("%s: its record could not be read" % lease_id)
            continue
        owner = str(record.get("owner") or "")[:8] or None
        if lands_it(record, session_id, role):
            mine.append((lease_id, record))
        elif landing_cut(record) and C.owned_by_me(owner, session_id):
            out["handed"].append(
                {
                    "id": lease_id,
                    "lander": str(record.get("lander") or "")[:8] or "the landing tree",
                    "path": str(record.get("path") or ""),
                }
            )
        else:
            out["peers"].append(
                {"id": lease_id, "owner": owner, "path": str(record.get("path") or "")}
            )
    if not mine:
        return out
    live = live_fn()
    leases = wl_scratch.lease_texts(items)
    cwds = wl_scratch.process_cwds()
    landing = C.landing_record(pathlib.Path(root))
    landing_branch = landing["branch"] if landing else ""
    pending = pending_alive(world, root, live, leases, cwds)
    # Each lease's holder and hold answered once, before the loop: the reads below (`_figures_ahead`) skip a held or parked lease exactly as the loop does, so neither spends a git status on one.
    holders: dict[str, str] = {}
    held_by: dict[str, tuple] = {}
    if live is not None:
        for lease_id, record in mine:
            holders[lease_id] = _holder(lease_id, record, live, leases, cwds)
            hold = world["holds"].get(lease_id)
            if hold and not holders[lease_id]:
                held_by[lease_id] = hold_check(hold, items, record)
    skip = {lid for lid in holders if holders[lid] or (held_by.get(lid) or (None,))[0]}
    ready = (
        _figures_ahead([m for m in mine if m[0] not in skip], world, cache, pending, landing_branch)
        if live is not None
        else {}
    )
    for lease_id, record in mine:
        if live is None:
            out["unknown"].append(lease_id)
            continue
        if holders[lease_id]:
            out["held"].append(lease_id)
            continue
        raw_path = str(record.get("path") or "")
        if raw_path:
            why = transcript_holder(os.path.realpath(raw_path), live)[1]
            if why:
                out["doubts"].append(
                    "%s: a live writer's transcript could not be read, so it is not counted as holding the lease: %s"
                    % (lease_id, why)
                )
        hold = world["holds"].get(lease_id)
        if hold:
            found, why = held_by[lease_id]
            if found:
                state = found.get("state") if isinstance(found, dict) else ""
                # A needs-decision or never hold is reported to the operator by its state, not hidden as an ordinary park.
                note = (
                    " [%s: %s]"
                    % (state, found.get("why") or hold.get("state_why") or hold_target(hold))
                    if state in (HOLD_STATE_DECIDE, "never")
                    else ""
                )
                out["parked"].append(
                    {"id": lease_id, "item": hold["item"], "reason": hold["reason"] + note}
                )
                continue
            if why:
                out["doubts"].append("%s: %s" % (lease_id, why))
        repos = world["leases"].get(lease_id)
        if not repos:
            out["doubts"].append("%s: a directory git lists no tree for" % lease_id)
            continue
        pins = world["pins"].get(lease_id) or {}
        tips = world["tips"]
        if landing_branch and str(record.get("cut_from") or "") == landing_branch:
            tips, why = landing_tips(repos, landing_branch)
            if why:
                out["doubts"].append("%s: %s" % (lease_id, why))
                continue
        sig = signature(repos, tips, pins, pending)
        entry = cache.get(lease_id) if isinstance(cache, dict) else None
        # An entry cached before `paths` existed is read again once, so its row can name its resolver classes.
        if not isinstance(entry, dict) or entry.get("sig") != sig or "paths" not in entry:
            ahead = ready.get(lease_id)
            if ahead is not None and ahead[0] == sig:
                entry = dict(ahead[1])
            else:
                entry = figures(repos, tips, pins, record.get("base") or {}, pending)
            if "doubt" in entry:
                out["doubts"].append("%s: %s" % (lease_id, entry["doubt"]))
                continue
            entry["sig"] = sig
        out["cache"][lease_id] = entry
        # Dirty paths alone block too: a finished lease with edits and no commit still holds work that only `worktree land` carries into the main tree.
        if entry["dirty"] or entry["commits"]:
            row = {
                "id": lease_id,
                "path": str(record.get("path") or ""),
                "dirty": entry["dirty"],
                "commits": entry["commits"],
                "classes": _entry_classes(root, entry),
                "finished_at": finished_at(root, lease_id, record),
            }
            # An armed action naming this lease makes the hold legitimate while it covers (wl_armed.covers): the row is listed armed, and `armed-action-due` blocks once the trigger fires. An uncovered row (no arm, or one expired, voided or started) still blocks.
            cover = (armed or {}).get(lease_id)
            if cover:
                out["armed"].append(
                    dict(
                        row,
                        item=str(cover.get("item") or ""),
                        aid=str(cover.get("aid") or ""),
                        state=str(cover.get("state") or "armed"),
                    )
                )
            else:
                out["unlanded"].append(row)
    return out


def _names_finding(message, finding_id):
    """True when `message` holds `finding_id` as a whole token: `1234abcd.1` is not named by `1234abcd.12` or `x1234abcd.1`, and a sentence's closing period does not hide it."""
    return (
        re.search(r"(?<![0-9A-Za-z_.])%s(?![0-9A-Za-z_]|\.[0-9])" % re.escape(finding_id), message)
        is not None
    )


_FIXES_REVIEW_ID = re.compile(r"Fixes-Review:[ \t]*`?#?([0-9a-f]{8})\.(\d+)")


def _full_sha(tree, short):
    """`git rev-parse --verify -q <short>^{commit}`, asked once per run and object store: every lease of a checkout shares one."""
    return memoized(
        _full_sha_key(tree, short),
        lambda: _git(tree, "rev-parse", "--verify", "-q", short + "^{commit}"),
    )


def _full_sha_key(tree, short):
    dirs = C._repo_git_dirs(tree)
    return ("full-sha", str(dirs[1]) if dirs else str(tree), short)


def _resolve_trailers(asks):
    """Answer `_full_sha` ahead for `asks` ([(tree, short)]), one `git cat-file --batch-check` per object store instead of one `rev-parse` per sha (60 of one stop's processes). Only inside a run, whose memo holds the answers; a store git cannot read answers nothing here and is asked sha by sha."""
    stores: dict[str, tuple[Any, dict[str, tuple]]] = {}
    for tree, short in asks:
        key = _full_sha_key(tree, short)
        stores.setdefault(key[1], (tree, {}))[1][short] = key
    if C._RUN["memo"] is None:
        return
    for tree, wanted in stores.values():
        try:
            done = subprocess.run(
                ["git", "--no-optional-locks", "-C", str(tree), "cat-file", "--batch-check"],
                input="".join(short + "^{commit}\n" for short in wanted),
                capture_output=True,
                text=True,
                errors="replace",
                timeout=GIT_TIMEOUT_S,
                check=False,
            )
        except (OSError, subprocess.SubprocessError):
            continue
        rows = done.stdout.splitlines()
        if done.returncode != 0 or len(rows) != len(wanted):
            continue
        for key, row in zip(wanted.values(), rows, strict=True):
            parts = row.split()
            found = parts[0] + "\n" if len(parts) == 3 and parts[1] == "commit" else None
            memoized(key, lambda found=found: found)


def _names_twin_finding(tree, message, finding_id):
    """True when `message` carries a `Fixes-Review: <old>.<n>` trailer whose `<old>` commit is the pre-rewrite twin of the commit `finding_id` (`<new>.<n>`) reviews: a refresh or a hand-resolved rebase rewrote `<old>` into `<new>`, the review queue raised the same finding again under the new id, and the fix still names the old one. The twin is the same patch (`git patch-id --stable`) or a rewrite that keeps the author, date, subject and files and holds every changed line (`rewritten_twins`); an `<old>` that no longer resolves in the tree is no twin."""
    new, _, index = finding_id.partition(".")
    if not index:
        return False
    for old, n in _FIXES_REVIEW_ID.findall(message):
        if n != index or old == new:
            continue
        old_sha, new_sha = _full_sha(tree, old), _full_sha(tree, new)
        if not old_sha or not new_sha:
            continue
        old_sha, new_sha = old_sha.strip(), new_sha.strip()
        if _is_twin(tree, old_sha, new_sha):
            return True
    return False


# The key a twin answer is kept under. The number moves when the test below changes, so an older test's answer is never read.
TWIN_FACT = "review-twin-1"


def _is_twin(tree, old_sha, new_sha):
    """Whether the commit `old_sha` is the pre-rewrite twin of `new_sha`. Both are full shas and every reading behind the answer is of objects they reach, so a definite answer is a git fact; one git could not give is not kept."""
    if old_sha == new_sha:
        return False
    fact = (TWIN_FACT, old_sha, new_sha)
    kept = C.fact_get(tree, fact)
    if kept is not None:
        return kept[1] == "yes"
    twins: set | None = set()
    if _git(tree, "merge-base", "--is-ancestor", old_sha, new_sha) is not None:
        found = False  # an ancestor is history, never a rewrite of the commit
    else:
        pid = _patch_id(tree, old_sha + "^", old_sha)
        found = bool(pid) and pid == _patch_id(tree, new_sha + "^", new_sha)
        if not found:
            twins = rewritten_twins(tree, [old_sha], new_sha)
            found = old_sha in (twins or ())
    if twins is not None:
        C.fact_put(tree, fact, 0, "yes" if found else "no")
    return found


def _lease_logs(world, landing_branch):
    """{(lease id, repo): the messages of its commits the live tip lacks, oldest first} for every lease repo `review_fixes` reads, None where git could not say. One `git log` per tree, run at once (wl_parallel): a hundred of them in a row cost 1 to 3 s of every stop."""
    asks = []
    for lease_id in sorted(world["leases"]):
        record = world["records"].get(lease_id)
        if not record or record.get("broken"):
            continue
        repos, tips = world["leases"][lease_id], world["tips"]
        if landing_branch and str(record.get("cut_from") or "") == landing_branch:
            tips, why = landing_tips(repos, landing_branch)
            if why:
                continue
        pins, base = world["pins"].get(lease_id) or {}, record.get("base") or {}
        for repo in sorted(repos):
            tip = tips.get(repo, "")
            heads = [
                h
                for h in dict.fromkeys((repos[repo]["head"], pins.get(repo, "")))
                if h and h != tip
            ]
            if not tip or not heads or all(h == base.get(repo) for h in heads):
                continue
            call = ("log", "--reverse", "--format=%H%x1f%B%x1e", *heads, "--not", tip)
            asks.append(((lease_id, repo), (repos[repo]["path"], *call)))
    got = wl_parallel.map_ordered(_git, [args for _key, args in asks])
    return {key: text for (key, _args), text in zip(asks, got, strict=True)}


def review_fixes(root, finding_ids, items=(), failures=None):
    """{finding id: {"lease", "repo", "sha", "owner", "path"}} for each of `finding_ids` (per-commit review finding ids) that a commit of an UNLANDED lease names, in a `Fixes-Review: <id>` trailer or anywhere in its message. The first lease in id order wins, and within it the oldest commit.

    Every lease with a readable record is read, a peer's too: the fix is on its way either way, and the lease's own session is held to landing it (`worktree-unlanded`). A tree at the live tip costs no git call; a tree with commits costs one `git log`, and the landed reading (`unlanded_commits`) runs only for a lease whose message names a wanted finding. A lease git cannot read holds no fix, so its finding keeps blocking.

    A finding no commit message names is still on its way when one of `items` (worklist records the caller already narrowed to its own session) is in flight (state `>`) with a `land:<lease id>` worker and names the finding as a whole token (`_names_finding`) in its text, last note or lease note, and that lease's record reads and it still holds an unlanded commit that touches the file the finding names (its review record's repo and path, `_finding_paths`): a fix committed before its finding id was known is never amended, so the item waiting for its landing is what ties the two, and the touched file is what keeps an item naming the wrong lease from clearing it (review bc5023f5.1).
    The answer is the same row with `sha` the lease's oldest unlanded commit touching that file.
    A lease with no record, a broken one, nothing unlanded or no unlanded commit touching the file does not count; one whose live tip, landed reading or touched files cannot be read does not count either, nor does a finding whose review record cannot be read, and each reason is appended to `failures` (a list, when the caller passes one) so the caller records it."""
    wanted = [fid for fid in dict.fromkeys(finding_ids or ()) if fid]
    if not wanted:
        return {}
    world = read_world(root)
    landing = C.landing_record(pathlib.Path(root))
    landing_branch = landing["branch"] if landing else ""
    out: dict[str, dict[str, str]] = {}
    logs = _lease_logs(world, landing_branch)
    index_of: dict[str, list[str]] = {fid.partition(".")[2]: [] for fid in wanted}
    for fid in wanted:
        index_of[fid.partition(".")[2]].append(fid.partition(".")[0])
    _resolve_trailers(
        [
            (world["leases"][lease_id][repo]["path"], short)
            for (lease_id, repo), text in logs.items()
            for old, n in _FIXES_REVIEW_ID.findall(text or "")
            for new in index_of.get(n, ())
            if new and n and old != new
            for short in (old, new)
        ]
    )
    for lease_id in sorted(world["leases"]):
        record = world["records"].get(lease_id)
        if not record or record.get("broken"):
            continue
        repos = world["leases"][lease_id]
        tips = world["tips"]
        if landing_branch and str(record.get("cut_from") or "") == landing_branch:
            tips, why = landing_tips(repos, landing_branch)
            if why:
                continue
        pins = world["pins"].get(lease_id) or {}
        base = record.get("base") or {}
        for repo in sorted(repos):
            row = repos[repo]
            tip = tips.get(repo, "")
            pin = pins.get(repo, "")
            heads = [h for h in dict.fromkeys((row["head"], pin)) if h and h != tip]
            if not tip or not heads or all(h == base.get(repo) for h in heads):
                continue
            text = logs.get((lease_id, repo))
            if text is None:
                continue
            named: dict[str, str] = {}
            entries = []
            for entry in text.split("\x1e"):
                sha, _, message = entry.strip().partition("\x1f")
                entries.append((sha, message))
                for fid in wanted:
                    if sha and fid not in out and fid not in named and _names_finding(message, fid):
                        named[fid] = sha
            for fid in wanted:
                if fid in out or fid in named:
                    continue
                for sha, message in entries:
                    if sha and _names_twin_finding(row["path"], message, fid):
                        named[fid] = sha
                        break
            if not named:
                continue
            left = unlanded_commits(row["path"], row["head"], pin, tip, base.get(repo, ""))
            for fid, sha in named.items():
                if left and sha in left:
                    out[fid] = {
                        "lease": lease_id,
                        "repo": repo,
                        "sha": sha,
                        "owner": str(record.get("owner") or "")[:8],
                        "path": str(record.get("path") or ""),
                    }
    asked = {fid: _land_items_naming(items, fid) for fid in wanted if fid not in out}
    paths = _finding_paths(root, [fid for fid, leases in asked.items() if leases], failures)
    for fid, leases in asked.items():
        if fid not in paths:
            continue
        for lease_id in leases:
            found = _oldest_unlanded(world, lease_id, landing_branch, failures, paths[fid])
            if found:
                record = world["records"][lease_id]
                out[fid] = {
                    "lease": lease_id,
                    "repo": found[0],
                    "sha": found[1],
                    "owner": str(record.get("owner") or "")[:8],
                    "path": str(record.get("path") or ""),
                }
                break
    return out


def _land_items_naming(items, finding_id):
    """The lease ids, in id order, of the in-flight (`>`) records of `items` whose worker is `land:<lease id>` and whose text, last note or lease note names `finding_id` (`_names_finding`)."""
    leases = set()
    for rec in items or ():
        worker = str(rec.get("worker") or "")
        if rec.get("state") != ">" or not wl_leasehelp.is_land_worker(worker):
            continue
        text = " ".join(str(rec.get(k) or "") for k in ("text", "lastnote", "lease_note"))
        if _names_finding(text, finding_id):
            leases.add(worker[len(wl_leasehelp.LAND_WORKER_PREFIX) :])
    return sorted(leases)


def _finding_paths(root, finding_ids, failures):
    """{finding id: (lease repo key, repo-relative path)} of each of `finding_ids`, read from its review record on the checkout's branch (`agent/reviews/<branch>/<sha8>*.md`, the finding's `file` and the review's `Repo:`, `console` read as `CONSOLE`). A finding whose record is missing, unreadable, ambiguous or without that finding is left out and its reason appended to `failures` (when a list), so it keeps blocking."""
    if not finding_ids:
        return {}
    import wl_review

    def fail(fid, why):
        if failures is not None:
            failures.append("finding %s: %s" % (fid, why))

    branch = wl_review.current_branch(root)
    if not branch:
        for fid in finding_ids:
            fail(fid, "the checkout is on no branch, so its review record cannot be found")
        return {}
    folder = wl_review.branch_dir(root, branch)
    out: dict[str, tuple[str, str]] = {}
    for fid in finding_ids:
        sha8 = fid.split(".", 1)[0]
        hits = sorted(folder.glob("%s*.md" % sha8)) if re.fullmatch(r"[0-9a-f]{4,40}", sha8) else []
        if len(hits) != 1:
            fail(fid, "%d review records match %s under %s" % (len(hits), sha8, folder))
            continue
        review, err = wl_review.read_review(hits[0])
        if review is None:
            fail(fid, "review record %s: %s" % (hits[0].name, err))
            continue
        finding = next((f for f in review.findings if f.id == fid), None)
        if finding is None or not finding.file:
            fail(fid, "review record %s names no file for it" % hits[0].name)
            continue
        repo = CONSOLE if review.repo in ("", "console") else review.repo
        out[fid] = (repo, finding.file)
    return out


def _touching(tree, shas, path):
    """The members of `shas` (in their order) whose own change touches `path`, or None when git could not say. Names are read NUL-separated (`-z`), so a non-ASCII or quoted name compares as written rather than as core.quotePath escapes it, and a merge commit is read against its first parent (`--diff-merges=first-parent`), the side a lease's own work lands on, because a plain `--name-only` lists no file for a merge."""
    if not shas:
        return []
    text = _git(
        tree,
        "log",
        "--no-walk=unsorted",
        "-z",
        "--diff-merges=first-parent",
        "--format=%x1e%H",
        "--name-only",
        *shas,
        "--",
    )
    if text is None:
        return None
    hit = set()
    for entry in text.split("\x1e"):
        parts = entry.split("\0")
        if len(parts) < 2:
            continue
        names = [parts[1].removeprefix("\n"), *parts[2:]]
        if path in names:
            hit.add(parts[0].strip())
    return [sha for sha in shas if sha in hit]


def _oldest_unlanded(world, lease_id, landing_branch, failures, target):
    """(repo, sha) of lease `lease_id`'s oldest unlanded commit that touches `target` (lease repo key, repo-relative path), or None when it holds none, has no readable record, does not hold that repo, or cannot be read; an unreadable tip, landed reading or touched-file reading appends its reason to `failures` (when a list)."""
    record = world["records"].get(lease_id)
    repos = world["leases"].get(lease_id)
    if not record or record.get("broken") or not repos:
        return None

    def fail(why):
        if failures is not None:
            failures.append("lease %s: %s" % (lease_id, why))

    tips = world["tips"]
    if landing_branch and str(record.get("cut_from") or "") == landing_branch:
        tips, why = landing_tips(repos, landing_branch)
        if why:
            fail(why)
            return None
    pins = world["pins"].get(lease_id) or {}
    base = record.get("base") or {}
    repo, path = target
    row = repos.get(repo)
    if not row:
        return None
    tip = tips.get(repo, "")
    if not tip:
        fail("no live tip for repo %s" % repo)
        return None
    left = unlanded_commits(row["path"], row["head"], pins.get(repo, ""), tip, base.get(repo, ""))
    if left is None:
        fail("git could not read the unlanded commits of repo %s" % repo)
        return None
    hits = _touching(row["path"], left, path)
    if hits is None:
        fail("git could not read the files the unlanded commits of repo %s touch" % repo)
        return None
    return (repo, hits[0]) if hits else None


def finished_at(root, lease_id, record=None):
    """Epoch seconds the lease's agent reached its final stop (`mark_finished`), else the record's `created_at`, else 0 when neither reads."""
    dirs = C._git_dirs(pathlib.Path(root))
    if dirs is not None:
        try:
            body = json.loads((dirs[1] / RECORD_DIR / (lease_id + ".finished")).read_text("utf-8"))
            return float(body.get("finished_at") or 0)
        except (OSError, ValueError, AttributeError):
            pass
    stamp = str((record or {}).get("created_at") or "")
    try:
        return calendar.timegm(time.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ"))
    except ValueError:
        return 0


def attach_bindings(got, bound):
    """Name on each unlanded row of `got` (`survey`'s answer) the boxes its lease serves (`boxes`: `PLAN-x.md#<sig8>` of every IN-FLIGHT row of `bound`, `wl_boxaudit.bindings`' answer, naming the lease) and, when one of those rows reads `stranded` (its writer reached a final stop with a dirty tree), the writer's agent id (`stranded`). PLAN-box-lease-binding.md D5. Returns `got`."""
    by_lease: dict[str, list] = {}
    for (rel, sig), row in sorted((bound or {}).items()):
        if row.get("state") != "IN-FLIGHT" or not row.get("lease"):
            continue
        key = "%s#%s" % (str(rel).rsplit("/", 1)[-1], sig)
        by_lease.setdefault(row["lease"], []).append((key, row))
    for row in got.get("unlanded") or ():
        served = by_lease.get(row["id"]) or []
        if served:
            row["boxes"] = [key for key, _r in served]
        stranded = [r for _key, r in served if r.get("status") == "stranded"]
        if stranded:
            row["stranded"] = str(stranded[0].get("agent") or "") or "?"
    return got


def unlanded_lines(got, me):
    """The waiting leases (one row each: dirty paths, unlanded commit count and shas, predicted resolver classes, the boxes it serves, and a `stranded` line with the resume order when its writer finished with a dirty tree), then ONE ready `./run.sh worktree land --queue <id>... --me <me>` that hands them all to the land-queue drainer, which lands them in batches of at most 12 (operator rulings 2026-12-04 and ASKED:2026-12-09T13:53Z: a hand `--batch-all` of every row made batches of 10 to 69 leases and collided with the drainer). `me` is the stop's session prefix."""
    if not got["unlanded"]:
        return ""
    lines = []
    for row in got["unlanded"]:
        commits = ", ".join(
            "%s %s" % (repo, " ".join(sha[:SHA_SHOWN] for sha in row["commits"][repo]))
            for repo in sorted(row["commits"])
        )
        count = sum(len(shas) for shas in row["commits"].values())
        lines.append(
            "    %s (%s): %d dirty path(s); %d unlanded commit(s): %s; resolver classes: %s%s"
            % (
                row["id"],
                row["path"],
                row["dirty"],
                count,
                commits or "none",
                ", ".join(row.get("classes") or ()) or "none",
                ("; boxes: %s" % ", ".join(row["boxes"])) if row.get("boxes") else "",
            )
        )
        if row.get("stranded"):
            lines.append(
                "      stranded: writer %s reached its final stop with %d dirty path(s) uncommitted; "
                "resume it with SendMessage to %s so it commits, or land the edits by hand"
                % (row["stranded"], row["dirty"], row["stranded"])
            )
    # The queue refuses a whole enqueue that names a lease with no commit beyond the live branch, so a dirty-only lease stays off the line until it commits.
    ready = [row["id"] for row in got["unlanded"] if any(row["commits"].values())]
    if ready:
        lines.append("      ./run.sh worktree land --queue %s --me %s" % (" ".join(ready), me))
    else:
        lines.append(
            "      no lease here holds a commit yet: commit in the lease, then queue it with "
            "./run.sh worktree land --queue <id> --me %s" % me
        )
    return "\n".join(lines)


def armed_lines(got):
    """One line per lease an armed action covers, naming the item and the arm that holds it."""
    lines = []
    for row in got.get("armed", ()):
        commits = ", ".join(
            "%s %s" % (repo, " ".join(sha[:SHA_SHOWN] for sha in row["commits"][repo]))
            for repo in sorted(row["commits"])
        )
        lines.append(
            "    %s (%s): %d dirty path(s); unlanded commits: %s; armed on #%s (aid %s, %s)"
            % (
                row["id"],
                row["path"],
                row["dirty"],
                commits or "none",
                row["item"],
                row["aid"],
                row["state"],
            )
        )
    return "\n".join(lines)


def report_lines(got):
    """The advisory body, one line per orphan, peer lease, doubt or unread lease; "" when nothing is owed."""
    lines = ["  orphan %s: %s" % (lease_id, why) for lease_id, why in got["orphans"]]
    lines.extend(
        "  peer lease %s (session %s): %s" % (row["id"], row["owner"], row["path"])
        for row in got["peers"]
    )
    lines.extend(
        "  handed lease %s (%s lands it): %s" % (row["id"], row["lander"], row["path"])
        for row in got.get("handed", ())
    )
    lines.extend(
        "  parked lease %s, held for #%s: %s" % (row["id"], row["item"], row["reason"])
        for row in got.get("parked", ())
    )
    queued = got.get("queued") or ()
    if queued:
        lines.append(
            "  land queue attends to %d finished lease(s), no batch landing is ordered for them: %s"
            % (len(queued), "; ".join("%s (%s)" % (row["id"], row["why"]) for row in queued))
        )
    lines.extend("  unreadable %s" % doubt for doubt in got["doubts"])
    lines.extend(
        "  lease %s: not judged, the roster cannot see its writer" % lease_id
        for lease_id in got["unknown"]
    )
    return "\n".join(lines)
