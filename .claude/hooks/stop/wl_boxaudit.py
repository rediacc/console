"""wl_boxaudit: one verdict per open plan box from five sources (agent/plans/PLAN-tick-tracking.md Design 4, box T9).

THE FIVE SOURCES, read per open box of a live plan:

1. landed commits on HEAD since the merge-base with main whose `Plan-Box:` trailer names the box (`wl_planbox.parse_plan_box`);
2. captured writer reports whose TICK lines name the box (`wl_planbox.parse_tick`, the legacy prose reader included), each named lease sha mapped to its landed sha by the `-x` line (`wl_planbox.landed_map`); a report row whose commits never landed links nothing;
3. VERIFIED rows for the box in `agent/ledgers/live-proof.jsonl` (`wl_liveproof.verified_rows`);
4. the latest investigation row (`wl_planrec.investigation_for`);
5. the `define` and `progress` rows of `agent/ledgers/plan-box-progress.jsonl`.

ONE VERDICT PER BOX, first match wins:

- `tickable-now`: every clause (or `all`) is landed or proved, and a live investigation row exists. The ready `--plan-tick` line is printed.
- `stale-investigation`: work is linked, but the latest row's `head` is unreachable from HEAD with no rebase successor (a commit on the branch with the same author time and subject), or the row was taken before the merge-base (`wl_planpreflight.survey`'s `current` rule).
- `live-owed`: something landed and a live or operator clause is not proved. A box with no clause map owes its live half when its latest report TICK carries a live or operator owed entry, when a progress row records `live-owed`, or when it is an `LP-` box with no VERIFIED row.
- `linked`: work is linked and none of the above holds (a code clause still open, or no investigation row yet). This fifth verdict is the plan's deviation note: Design 4 names four, and a box with landed code, no row and nothing owed live fits none of them.
- `untouched`: nothing linked. A box whose worklist item is leased to a live writer is shown with that lease by the caller.

`investigated` is a separate fact on every row; `plan-box-owed` (T10) reads the binding reader's LANDED-AWAITING-TICK state instead (PLAN-box-lease-binding.md D5).

THE BINDING READER (agent/plans/PLAN-box-lease-binding.md D1). A sixth source, the lease trees, feeds `bindings`, one row per open box that work is bound to, first match wins: `IN-FLIGHT` (an unlanded lease commit's `Plan-Box:` trailer names the box, or the lease record declares it and the lease is live, dirty or held, or the box is judged partial and the lease its landed half came from, per the `Lease:` stamp, still holds an unlanded commit naming no box), `LANDED-AWAITING-TICK` (a landed trailer commit names the box and no investigation row was taken on it), `JUDGED-PARTIAL` (the newest row is `partial` and was taken on every landed commit). A declared box is never trusted alone: a finished writer's clean, commit-free tree releases it. The landed half also reads past the merge base for a box with no link in range, so a rebase onto main keeps it.

REPORT SCOPE. Only reports captured since the merge-base's commit time are read, and a body is parsed only when it holds the word TICK or the index row already carries `boxes` (T6): the store holds every report of every branch, tens of megabytes, and the audit runs inside a Stop hook.
"""

from __future__ import annotations

import contextlib
import dataclasses
import datetime
import hashlib
import json
import os
import pathlib
import re
import sys
from typing import Any

import wl_planbox as PB

VERDICTS = ("tickable-now", "stale-investigation", "live-owed", "linked", "untouched")
OWED_VERDICTS = ("tickable-now", "live-owed")
LIVE_HALVES = ("live", "operator")
GIT_TIMEOUT_S = 60
SHOWN_LANDED = 4
CACHE_NAME = "box-audit-%s.json"


class BindingsUnreadableError(RuntimeError):
    """A git read the bindings rest on failed: the answer would have dropped boxes silently, so the reader raises and each caller decides (the writer-spawn guard names it and fails open, loudly)."""


@dataclasses.dataclass
class BoxAudit:
    plan: str
    sig: str
    body: str
    landed: list = dataclasses.field(default_factory=list)  # [(landed sha, source)]
    reports: list = dataclasses.field(default_factory=list)  # [(report id, TickRow)]
    covered: set = dataclasses.field(default_factory=set)
    owed: list = dataclasses.field(default_factory=list)  # [(clause, half)]
    cmap: Any = None
    inv: Any = None
    lp: list = dataclasses.field(default_factory=list)
    progress: dict = dataclasses.field(default_factory=dict)
    verdict: str = "untouched"
    why: str = ""
    tick: str = ""
    # The `--box-judge` line of a box with landed work and no ready tick (PLAN-box-lease-binding.md D5).
    judge: str = ""

    @property
    def investigated(self):
        return self.inv is not None and not self.inv.get("retro")

    @property
    def linked(self):
        return bool(self.landed or self.lp or self.progress_hits())

    def progress_hits(self):
        return [c for c, (state, _ref) in self.progress.items() if state in ("landed", "proved")]


# ---- git ---------------------------------------------------------------------------


def _git(root, *args):
    """(exit code, stdout) of `git --no-optional-locks -C root <args>`, run through `wl_core.git_run`, which answers a read-only query from its HEAD-keyed cache while the state it was read at holds; (1, "") when git could not run or timed out."""
    import wl_core as C

    got = C.git_run(root, args, timeout=GIT_TIMEOUT_S, opts=("--no-optional-locks",))
    if got is None:
        return 1, ""
    return got[0], got[1].decode("utf-8", errors="replace")


def merge_base(root):
    import wl_planpreflight as PP

    return PP.merge_base(root)


def head_of(root):
    rc, out = _git(root, "rev-parse", "HEAD")
    return out.strip() if rc == 0 else ""


def _trailer_boxes(out):
    """[(sha, PlanBox)] of one `git log --format=%H%x00%B%x1e` output, newest first."""
    found: list[Any] = []
    for rec in out.split("\x1e"):
        sha, _, msg = rec.strip("\n").partition("\x00")
        if not sha or "plan-box" not in msg.lower():
            continue
        found.extend((sha.strip(), box) for box in PB.parse_plan_box(msg).boxes)
    return found


def trailer_links(root, base):
    """`_trailer_links(root, base)`, read once per run (`wl_core.run_memo`): one stop asked it for each of its two binding readings. Each caller gets its own lists."""
    import wl_core as C

    got = C.memoized(
        ("trailer-links", os.path.realpath(str(root)), str(base)),
        lambda: _trailer_links(root, base),
    )
    return {key: list(rows) for key, rows in got.items()}


def _trailer_links(root, base):
    """{(plan basename, sig): [(landed sha, clauses)]} from the Plan-Box trailers of base..HEAD, the console log first and then each submodule's (`submodule_trailer_links`)."""
    rng = "%s..HEAD" % base if base else "HEAD"
    rc, out = _git(root, "log", "--format=%H%x00%B%x1e", rng)
    links: dict[tuple[str, str], list[tuple[str, str]]] = {}
    if rc != 0:
        return links
    for sha, box in _trailer_boxes(out):
        links.setdefault((box.plan, box.sig), []).append((sha, box.clauses))
    for key, landed in submodule_trailer_links(root, base).items():
        have = links.setdefault(key, [])
        have.extend(entry for entry in landed if entry not in have)
    return links


GITLINK_MODE = "160000"


def _gitlinks(root, rev, paths):
    """{path: gitlink sha} of the submodule `paths` as committed at `rev`; a path that is no gitlink there is left out."""
    if not rev or not paths:
        return {}
    rc, out = _git(root, "ls-tree", rev, "--", *paths)
    got: dict[str, str] = {}
    if rc != 0:
        return got
    for line in out.splitlines():
        meta, _, path = line.partition("\t")
        parts = meta.split()
        if len(parts) == 3 and parts[0] == GITLINK_MODE:
            got[path] = parts[2]
    return got


def _gitlink_moves(root, rng, path):
    """[(console sha, gitlink sha it committed)] for `path` over `rng`, oldest first."""
    rc, out = _git(
        root,
        "log",
        "--reverse",
        "--raw",
        "--no-abbrev",
        "-m",
        "--first-parent",
        "--format=%x1e%H",
        rng,
        "--",
        path,
    )
    moves: list[Any] = []
    if rc != 0:
        return moves
    for rec in out.split("\x1e"):
        lines = rec.strip().splitlines()
        if not lines:
            continue
        for line in lines[1:]:
            parts = line.split()
            if line.startswith(":") and len(parts) >= 5 and parts[1] == GITLINK_MODE:
                moves.append((lines[0].strip(), parts[3]))
    return moves


def submodule_trailer_links(root, base):
    """{(plan basename, sig): [(console sha, clauses)]} from the Plan-Box trailers of each submodule's own log.

    A box served inside a submodule carries its trailer on the submodule commit, and the console commit that lands it is a gitlink move with no trailer (box C5 9647f1d7: private/account 66a39735 under console ad87539bfa), so the console log alone reads the box as untouched. Per submodule of HEAD's `.gitmodules` the range is the gitlink committed at `base` to the gitlink committed at HEAD: a submodule commit the committed gitlink does not reach (the checkout ahead of it, a staged pointer, a side branch) is not landed and links nothing. The sha reported is the console commit whose gitlink first reached the trailer commit, so every reader keeps comparing console shas (`_descends`, `_oldest_first`, `closed_links`); HEAD stands in when no gitlink move in the range accounts for it. A submodule with no checkout, or whose gitlink did not move, costs no log and links nothing.
    """
    root = pathlib.Path(root)
    rc, out = _git(
        root, "config", "--blob", "HEAD:.gitmodules", "--get-regexp", r"^submodule\..*\.path$"
    )
    if rc != 0:
        return {}
    paths = sorted({line.split(None, 1)[1].strip() for line in out.splitlines() if " " in line})
    tips = _gitlinks(root, "HEAD", paths)
    olds = _gitlinks(root, base, sorted(tips))
    rng = "%s..HEAD" % base if base else "HEAD"
    links: dict[tuple[str, str], list[tuple[str, str]]] = {}
    for path in sorted(tips):
        tip, old = tips[path], olds.get(path, "")
        if tip == old:
            continue
        sub = root / path
        fmt = ("-F", "--grep=Plan-Box:", "-i", "--format=%H%x00%B%x1e")
        rc, out = _git(sub, "log", *fmt, tip, *(["^" + old] if old else []))
        if rc != 0 and old:
            # The base gitlink is not in this checkout (a shallow or rewritten submodule): the range cannot be bounded, and the whole history would charge a trailer committed before the base to an in-range console commit (review 1f562c00.1). Nothing is linked.
            continue
        found = _trailer_boxes(out) if rc == 0 else []
        if not found:
            continue
        # Each trailer commit is charged to the oldest console commit whose gitlink reaches it. The submodule's graph is read once and walked from each gitlink move in turn, every commit visited once (one `rev-list` per move cost 678 git calls and 1.5 s on the live branch, 2026-12-04).
        rc, graph = _git(sub, "rev-list", "--parents", tip, *(["^" + old] if old else []))
        parents = {}
        for line in graph.splitlines() if rc == 0 else ():
            sha, *rest = line.split()
            parents[sha] = rest
        landed_by: dict[str, str] = {}
        waiting = {s for s, _box in found}
        seen: set[str] = set()
        for console_sha, link in _gitlink_moves(root, rng, path):
            if not waiting:
                break
            stack = [link]
            while stack:
                sha = stack.pop()
                if sha in seen or sha not in parents:
                    continue
                seen.add(sha)
                if sha in waiting:
                    landed_by[sha] = console_sha
                    waiting.discard(sha)
                stack.extend(parents[sha])
        head = head_of(root)
        for sha, box in found:
            entry = (landed_by.get(sha) or head, box.clauses)
            have = links.setdefault((box.plan, box.sig), [])
            if entry not in have:
                have.append(entry)
    return links


def _descends(root, older, newer, memo=None):
    """Whether `newer` descends from `older`. `memo` ({(older, newer): bool}, one per audit) keeps a pair already asked off the next `git` call: the receipts of a box share heads and landed commits (review ec1efb0e.3)."""
    if not newer:
        return False
    if memo is not None and (older, newer) in memo:
        return memo[(older, newer)]
    rc, _ = _git(root, "merge-base", "--is-ancestor", older, newer)
    # Exit 0 and 1 are git's answer and hold for good between two commits; any other exit is a failure, read again next time rather than kept as a "no".
    if memo is not None and rc in (0, 1):
        memo[(older, newer)] = rc == 0
    return rc == 0


def _oldest_first(root, landed):
    """`landed` [(sha, source)] in commit order, oldest first, so the last entry is the newest landed commit."""
    if len(landed) < 2:
        return landed
    rc, out = _git(root, "log", "--no-walk", "--format=%H", *[s for s, _src in landed])
    if rc != 0:
        return landed
    order = {s: i for i, s in enumerate(reversed(out.split()))}
    return sorted(landed, key=lambda x: order.get(x[0], -1))


def _commit_time(root, sha):
    rc, out = _git(root, "show", "-s", "--format=%cI", sha)
    return out.strip() if rc == 0 else ""


# ---- reports -------------------------------------------------------------------------


def _utc_stamp(iso):
    """`iso` (git's `%cI`, with its UTC offset) as the `YYYY-MM-DDTHH:MM:SS` UTC second the report index's `at` is written in (`C.stamp_now`), or its first 19 characters when it does not parse. Review ec1efb0e.5: cutting the offset off compared a local wall time with a UTC one."""
    try:
        stamp = datetime.datetime.fromisoformat(iso)
    except (TypeError, ValueError):
        return str(iso or "")[:19]
    if stamp.tzinfo is None:
        return stamp.strftime("%Y-%m-%dT%H:%M:%S")
    return stamp.astimezone(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%S")


def _index_since(rp, store, since):
    """The report index rows from `since` (a `_utc_stamp`) on. The index is append-ordered and grows for good, so the tail is read, four times wider until its oldest row reaches back past `since` or the whole file is in hand (review ec1efb0e.4: the audit read it all with `max_bytes=None`)."""
    try:
        size = rp.index_path(store).stat().st_size
    except OSError:
        return []
    limit = rp.INDEX_READ_MAX_BYTES
    while True:
        if not since:
            # No merge-base: every report counts, so read the whole index (review d7a5dc68.1). The audit result is cached on the index's stamp, so the whole read repeats only when a report lands (review 09a7b151.1).
            return rp.read_index(store, max_bytes=None)
        rows = rp.read_index(store, max_bytes=limit)
        if limit >= size:
            return rows
        if rows and str(rows[0].get("at") or "")[:19] < since:
            return rows
        limit *= 4


def report_rows(root, since_iso=""):
    """[(report id, TickRow)] of every captured report since `since_iso` that names a box."""
    import wl_report as RP

    store = RP.store_root(root)
    out: list[Any] = []
    since = _utc_stamp(since_iso) if since_iso else ""
    for entry in _index_since(RP, store, since):
        if since and str(entry.get("at") or "") < since:
            continue
        rid = str(entry.get("id"))
        boxes = entry.get("boxes")
        # A capped list (`boxes_capped`) lost a box or a commit; the body holds them all.
        if isinstance(boxes, list) and boxes and not entry.get("boxes_capped"):
            out.extend((rid, _row_of(b)) for b in boxes if isinstance(b, dict) and b.get("sig"))
            continue
        try:
            body = (store / str(entry.get("body") or "")).read_text(
                encoding="utf-8", errors="replace"
            )
        except OSError:
            # An unreadable body must not drop the row: a capped list is still the boxes the index kept (review c44d4b9a.1).
            if isinstance(boxes, list):
                out.extend((rid, _row_of(b)) for b in boxes if isinstance(b, dict) and b.get("sig"))
            continue
        if "TICK" not in body:
            continue
        out += [(rid, row) for row in PB.parse_tick(body)]
    return out


def _row_of(b):
    """A TickRow from an index row's `boxes` entry (T6's shape)."""
    landed = b.get("landed")
    return PB.TickRow(
        str(b.get("plan") or ""),
        str(b.get("sig") or ""),
        str(b.get("state") or "unknown"),
        tuple(b.get("commits") or ()),
        "all" if landed == "all" else tuple(landed or ()),
        tuple(tuple(x) for x in b.get("owed") or ()),
        None,
        bool(b.get("legacy")),
        0,
    )


# ---- the audit -----------------------------------------------------------------------


def open_plan_boxes(root, only=None):
    """[(rel, sig, body)] of every open box of a live plan under agent/plans/ (records and terminal folders excluded)."""
    import wl_checks as CK
    import wl_core as C
    import wl_planrec as R

    out = []
    for rel, status, _n in CK.plan_records(root):
        if status in R.RECORD_STATES or not rel.startswith("agent/plans/PLAN-"):
            continue
        if only and not PB.same_plan(rel, only):
            continue
        try:
            text = C.kept_text(pathlib.Path(root, rel))
        except OSError:
            continue
        out += [(rel, sig, body) for _i, _line, body, sig in R.open_boxes(text)]
    return out


def _stale(root, row, base, head):
    """Why the latest investigation row is stale, or ""."""
    rhead = str(row.get("head") or "").strip()
    if not rhead:
        return ""
    rc, _ = _git(root, "merge-base", "--is-ancestor", rhead, head)
    if rc != 0:
        rc2, info = _git(root, "show", "-s", "--format=%at%x00%s", rhead)
        if rc2 != 0 or not info.strip():
            return "the row's head %s is unknown to this checkout" % rhead[:12]
        when, _, subject = info.strip().partition("\x00")
        rng = "%s..HEAD" % base if base else "HEAD"
        rc3, log = _git(root, "log", "--format=%at%x00%s", rng)
        if rc3 != 0 or ("%s\x00%s" % (when, subject)) not in log.splitlines():
            return (
                "the row's head %s is unreachable from HEAD with no rebase successor" % rhead[:12]
            )
    if base:
        rc4, _ = _git(root, "merge-base", "--is-ancestor", base, rhead)
        if rc4 != 0:
            return "the row's head %s predates the merge-base %s" % (rhead[:12], base[:12])
    return ""


LIVE_ACCEPT_RE = re.compile(
    r"Accept:[^\n]*\b(?:CI run(?: id)?s?|run ids?|nightly (?:(?:is|are|suite|job) )*(?:runs?|running|receipts?|proof|verdicts?|green|passe?s?|passing)|live receipts?|live[- ]proof)\b",
    re.IGNORECASE,
)


def _proof_owed(root, a):
    """Whether a box with no clause map still owes proof: its Accept names a CI run id, a nightly or a live receipt (the one caller reaches here only for a box with no live-proof row, `not a.lp`, and the pattern carries no VERIFIED word of its own), or its newest investigation verdict is `partial` and was taken on code that includes the landing. Without this a partial verdict on landed code read as tickable-now (finding #2a4ebecd, box 575e0098)."""
    if LIVE_ACCEPT_RE.search(a.body):
        return True
    inv = a.inv
    if inv is None or str(inv.get("verdict") or "").strip().lower() != "partial":
        return False
    last = a.landed[-1][0] if a.landed else ""
    return not last or _descends(root, last, str(inv.get("head") or ""))


def _judge(root, a, base, head, me):
    ids = [c["id"] for c in a.cmap] if a.cmap else []
    halves = {c["id"]: c.get("half") for c in a.cmap or []}
    proved = {c for c, (state, _ref) in a.progress.items() if state == "proved"}
    for c, (state, _ref) in a.progress.items():
        if state in ("landed", "proved"):
            a.covered.add(c)
    if a.lp:
        live_ids = [i for i in ids if halves.get(i) in LIVE_HALVES]
        a.covered.update(live_ids or ["live"])
        proved.update(live_ids or ["live"])
    if a.cmap:
        owed = [(i, halves[i]) for i in ids if halves.get(i) in LIVE_HALVES and i not in a.covered]
        done = bool(ids) and set(ids) <= a.covered
        code_landed = any(halves.get(i) == "code" for i in a.covered) or "all" in a.covered
    else:
        owed = []
        if not a.lp and "live" not in proved:
            latest = a.reports[-1][1] if a.reports else None
            if latest is not None:
                owed += [(c, h) for c, h in latest.owed if h in LIVE_HALVES]
            owed += [(c, "live") for c, (state, _r) in a.progress.items() if state == "live-owed"]
            if a.body.startswith("LP-") and not owed:
                owed.append(("*", "live"))
            if not owed and _proof_owed(root, a):
                owed.append(("*", "live"))
        done = "all" in a.covered and not owed
        code_landed = bool(a.landed)
    a.owed = owed
    if not a.linked:
        a.verdict, a.why = "untouched", "nothing links work to this box"
        return a
    last = a.landed[-1][0] if a.landed else ""
    if done and a.investigated:
        a.verdict = "tickable-now"
        if a.lp:
            import wl_liveproof as LP

            evidence = LP.evidence(a.lp[-1])
        else:
            evidence = "commit:%s landed for box %s" % (last[:12], a.sig)
        a.tick = "worklist.py --plan-tick %s %s %s '%s' --write" % (me, a.plan, a.sig, evidence)
        stale = _stale(root, a.inv, base, head) if a.inv else ""
        if stale:
            a.verdict, a.why, a.tick = "stale-investigation", stale, ""
        return a
    if a.inv is not None:
        stale = _stale(root, a.inv, base, head)
        if stale:
            a.verdict, a.why = "stale-investigation", stale
            return a
    if code_landed and owed:
        a.verdict = "live-owed"
        a.why = "owed %s" % ",".join("%s:%s" % (c, h) for c, h in owed)
    else:
        a.verdict = "linked"
        if not a.investigated:
            a.why = "no investigation row"
        else:
            a.why = "open clause(s) %s" % (",".join(i for i in ids if i not in a.covered) or "?")
    if last:
        a.judge = "worklist.py --box-judge %s %s %s --write" % (me, a.plan, a.sig)
    return a


# The note the land step's follow-up wrote on a `partial` row from 2026-12-04 to 2026-12-06 (operator ruling ASKED:2026-12-04T17:57Z, `land_followups`): a tool recorded the row and no box text was read. Seven such rows sit in the append-only ledger.
UNREAD_NOTE = re.compile(r"recorded by land at \S+, not read")


def unread_investigation(row) -> bool:
    """True for a row no reader of the box wrote (`UNREAD_NOTE`). It is no judgment: `latest_investigations` skips it, so a box whose only row after its landing is unread stays LANDED-AWAITING-TICK, which `--box-judge --landed` judges and the survey classes LANDED-UNTICKED (BB3 writer finding, 2026-12-07: six writers were sent to finished boxes while it read as JUDGED-PARTIAL)."""
    return bool(UNREAD_NOTE.search(str(row.get("note") or "")))


def latest_investigations(rows) -> dict[Any, Any]:
    """{(plan, sig): the latest row} over the investigation ledger's `rows`, indexed once: `R.investigation_for` scans every row, and asking it per box cost 943 scans of the whole ledger (0.66 s a stop under the profiler, 2026-11-24, PLAN-tooling-speed.md SP8). A later row overwrites an earlier one, so this is `investigation_for`'s "latest"; a row with an unhashable plan or sig can never equal a string key and is skipped (both rules pinned by test_wl_boxaudit.py, review cd51d482.1), and so is an unread row (`unread_investigation`), so the latest READ row answers."""
    out: dict[Any, Any] = {}
    for r in rows:
        if isinstance(r, dict) and unread_investigation(r):
            continue
        with contextlib.suppress(TypeError):
            out[(r.get("plan"), r.get("sig"))] = r
    return out


def audit(root, me, plan=None, *, reports=True):
    """[BoxAudit] for every open box (of `plan` when given), linked or not, plus `(head, base)`."""
    import wl_liveproof as LP
    import wl_planrec as R

    root = pathlib.Path(root)
    base = merge_base(root) or ""
    head = head_of(root)
    links = trailer_links(root, base)
    rep = report_rows(root, _commit_time(root, base) if base else "") if reports else []
    lease_shas = sorted({s for _rid, row in rep for s in row.commits})
    landed_of = PB.landed_map(root, lease_shas, rev="HEAD", since=base or None) or {}
    progress = PB.read_progress(root)
    inv_last = latest_investigations(R.read_investigations(root))
    lp_rows = LP.verified_rows(root)
    out = []
    descends_memo: dict[tuple[str, str], bool] = {}
    for rel, sig, body in open_plan_boxes(root, plan):
        base_name = rel.rsplit("/", 1)[-1]
        a = BoxAudit(rel, sig, body)
        for sha, clauses in links.get((base_name, sig), []):
            a.landed.append((sha, "trailer"))
            a.covered.update(["all"] if clauses == "all" else clauses)
        for rid, row in rep:
            if row.sig != sig or not PB.same_plan(row.plan, base_name):
                continue
            mapped = [landed_of[c.lower()] for c in row.commits if landed_of.get(c.lower())]
            if not mapped:
                continue
            a.reports.append((rid, row))
            for sha in mapped:
                if sha not in [s for s, _src in a.landed]:
                    a.landed.append((sha, "report:%s" % rid))
            if row.landed == "all" or (row.legacy and row.state in ("done", "present")):
                a.covered.add("all")
            elif row.landed:
                a.covered.update(row.landed)
        a.landed = _oldest_first(root, a.landed)
        a.cmap = PB.clause_map(root, rel, sig, progress)
        a.progress = PB.box_state(root, rel, sig, progress)
        a.inv = inv_last.get((rel, sig))
        # A receipt proves the live half of the code that landed only when it was taken on that code: a VERIFIED row whose head does not descend from every landed commit of the box is an older receipt (7692f2db had 19 of them, all before its landed code).
        a.lp = [
            r
            for r in lp_rows
            if r.get("box") == sig
            and PB.same_plan(r.get("plan"), rel)
            and all(
                _descends(root, s, str(r.get("head") or ""), descends_memo) for s, _src in a.landed
            )
        ]
        out.append(_judge(root, a, base, head, me))
    return out, head, base


# ---- the binding reader (agent/plans/PLAN-box-lease-binding.md D1) ----------------------------

IN_FLIGHT = "IN-FLIGHT"
LANDED_AWAITING_TICK = "LANDED-AWAITING-TICK"
JUDGED_PARTIAL = "JUDGED-PARTIAL"
BINDING_STATES = (IN_FLIGHT, LANDED_AWAITING_TICK, JUDGED_PARTIAL)
# A declared box binds while its lease is one of these; a `finished` lease (its writer reached a final stop, its tree clean and commit-free) releases it.
# `doubt` is a lease git could not read: its declared boxes stay bound, because an unreadable tree may hold the work.
BINDING_LEASE_STATES = ("live", "held", "stranded", "doubt")
DECLARED_SOURCE = "declared"


def _messages(tree, shas):
    """{sha: message} of `shas` read in `tree`, {} when git could not say."""
    if not shas:
        return {}
    rc, out = _git(tree, "log", "--no-walk=unsorted", "--format=%H%x00%B%x1e", *shas)
    if rc != 0:
        return {}
    found = {}
    for rec in out.split("\x1e"):
        sha, _, msg = rec.strip("\n").partition("\x00")
        if sha.strip():
            found[sha.strip()] = msg
    return found


# The reason prefix of a hold that marks its lease never-land; the same words as `wl_planconc.NEVER_LAND_PREFIX` and `block_writer_brief`.
NEVER_LAND_REASON = "do not land"


def _lease_status(root, lease_id, record, world, live, items, dirty):
    """`(status, hold)` of one lease: `live` (a live roster row, else, with no roster, a lease with no `.finished` marker, whether or not it names an agent), `held` (a hold whose item is open), `stranded` (a finished writer, a dirty tree), `finished`. `hold` is {"item", "reason"} or None."""
    import wl_scratch
    import wl_worktrees as W

    hold = None
    raw = world["holds"].get(lease_id)
    if raw:
        found, _why = W.hold_check(raw, list(items or ()), record)
        if found:
            hold = {"item": str(found.get("id") or ""), "reason": raw["reason"]}
        elif str(raw.get("reason") or "").strip().lower().startswith(NEVER_LAND_REASON):
            # A `do not land` hold parks its lease for good, whether or not the reader was handed the worklist items its item check needs (`bindings(root)` passes none), so a box the brief supersedes is seen held.
            hold = {"item": str(raw.get("item") or ""), "reason": raw["reason"]}
    if live is not None:
        alive = bool(
            W._holder(lease_id, record, live, wl_scratch.lease_texts(list(items or ())), ())
        )
    else:
        alive = not W.finished_marker(root, lease_id)
    if alive:
        return "live", hold
    if hold:
        return "held", hold
    if dirty:
        return "stranded", None
    return "finished", None


def lease_links(root, *, items=(), live=None, world=None, cache=None, trailers=None):
    """{lease id: {"boxes": {(plan basename, sig): [lease sha]}, "declared": [(plan basename, sig)], "commits", "unnamed" (the unlanded commits whose message names no box, `Plan-Box: none`), "dirty", "status", "hold", "agent"}} over every lease record (`wl_worktrees.lease_commits`): the `Plan-Box:` trailers of each lease's UNLANDED commits, and the boxes its record declares (`boxes` rows with `source: declared`, PLAN-box-lease-binding.md D2).
    A lease git could not read keeps its declared boxes with `status` `doubt` and the reason in `doubt`: its trailers are unknown, so only the record's own claim binds. `live` is `wl_worktrees.live_work`'s answer, or None to read liveness from the `.finished` markers; `items` are the worklist records a hold is checked against; `cache` is `wl_worktrees.lease_commits`' per-lease cache; `trailers` ({sha: [[plan basename, sig]]}, updated in place) keeps the boxes each commit message names, which never change for a sha, so a lease commit read once costs no `git log` again."""
    import wl_worktrees as W

    root = pathlib.Path(root)
    world = W.read_world(root) if world is None else world
    out = {}
    for lease_id, got in W.lease_commits(root, world, cache).items():
        record = got["record"]
        boxes: dict[tuple[str, str], list[str]] = {}
        unnamed = 0
        for repo, shas in sorted((got.get("commits") or {}).items()):
            known = trailers if isinstance(trailers, dict) else {}
            unread = [sha for sha in shas if sha not in known]
            msgs = _messages(got["repos"][repo], unread) if unread else {}
            for sha in unread:
                if sha not in msgs:
                    continue
                msg = msgs[sha]
                named = []
                if "plan-box" in msg.lower():
                    named = [
                        [box.plan.rsplit("/", 1)[-1], box.sig]
                        for box in PB.parse_plan_box(msg).boxes
                    ]
                known[sha] = named
            for sha in shas:
                for plan, sig in known.get(sha) or ():
                    boxes.setdefault((plan, sig), []).append(sha)
                if sha in known and not known[sha]:
                    unnamed += 1
        declared = []
        for row in record.get("boxes") or ():
            if not isinstance(row, dict) or str(row.get("source") or "") != DECLARED_SOURCE:
                continue
            plan, sig = str(row.get("plan") or ""), str(row.get("sig") or "")
            if plan and sig:
                declared.append((plan.rsplit("/", 1)[-1], sig))
        if "doubt" in got:
            out[lease_id] = {
                "boxes": boxes,
                "declared": declared,
                "commits": 0,
                "unnamed": 0,
                "dirty": 0,
                "status": "doubt",
                "hold": None,
                "agent": str(record.get("agent") or ""),
                "doubt": str(got["doubt"]),
            }
            continue
        status, hold = _lease_status(root, lease_id, record, world, live, items, got["dirty"])
        out[lease_id] = {
            "boxes": boxes,
            "declared": declared,
            "commits": sum(len(s) for s in got["commits"].values()),
            "unnamed": unnamed,
            "dirty": got["dirty"],
            "status": status,
            "hold": hold,
            "agent": str(record.get("agent") or ""),
            "doubt": "",
        }
    return out


def past_base_links(root, base, wanted):
    """{(plan basename, sig): [(sha, clauses)]} for the keys in `wanted` from the `Plan-Box:` trailers of the history BEFORE the merge base (`base` and its ancestors), so an open box whose landed commit a rebase moved below the merge base keeps its link (PLAN-box-lease-binding.md Context 9). One `git log` serves every box; {} with no base (the in-range reading already covered all of HEAD) or nothing wanted. A failed `git log` raises `BindingsUnreadableError`: an empty answer would read a box landed below the merge base as unbound."""
    if not base or not wanted:
        return {}
    import wl_core as C

    got = C.memoized(
        ("past-base-links", os.path.realpath(str(root)), str(base)),
        lambda: _past_base_links(root, base),
    )
    return {key: list(rows) for key, rows in got.items() if key in wanted}


def _past_base_links(root, base):
    """Every link of `past_base_links`, whatever box it names."""
    rc, out = _git(root, "log", "-F", "--grep=Plan-Box:", "--format=%H%x00%B%x1e", base)
    if rc != 0:
        raise BindingsUnreadableError("git log below the merge base %s failed" % base[:12])
    links: dict[tuple[str, str], list[tuple[str, Any]]] = {}
    for rec in out.split("\x1e"):
        sha, _, msg = rec.strip("\n").partition("\x00")
        if not sha.strip():
            continue
        for box in PB.parse_plan_box(msg).boxes:
            key = (box.plan.rsplit("/", 1)[-1], box.sig)
            links.setdefault(key, []).append((sha.strip(), box.clauses))
    return links


def _declared_dirt(world):
    """{lease id: sha1 of the `git status` of each of its trees} for every lease whose record declares a box. An unstaged edit moves no `wl_worktrees.signature`, and it is what turns a finished declared lease from released to stranded, so these leases are read fresh on every call (a few per stop, never all 65)."""
    import wl_worktrees as W

    out = {}
    for lease_id, record in sorted((world.get("records") or {}).items()):
        rows = record.get("boxes") if isinstance(record, dict) else None
        if not any(isinstance(r, dict) and r.get("source") == DECLARED_SOURCE for r in rows or ()):
            continue
        parts = []
        for repo, row in sorted((world["leases"].get(lease_id) or {}).items()):
            status = W._git(row["path"], "status", "--porcelain=v2", "--untracked-files=normal")
            parts.append([repo, status])
        out[lease_id] = hashlib.sha1(json.dumps(parts).encode("utf-8")).hexdigest()
    return out


def _bindings_key(root, head, world, live, items, dirt=None, lease_cache=None):
    """What a cached `bindings` answer rests on: HEAD, every lease's pins and `wl_worktrees.signature` (its HEAD, the live tip, the pin, the index stat, the live pending set), the record directory's files (records, holds, `.finished` markers, the superseded ledger), `inputs_stamp`, the live roster's ids and trees, and the state of every item a hold names, and the working-tree state of each lease that declares a box (`dirt`, `_declared_dirt`). `lease_cache` is the per-lease cache the pending set is read through (`wl_worktrees.pending_of`)."""
    import wl_worktrees as W

    leases = []
    # The per-lease figures (`lease_commits`) sign each lease with the live pending set, so the key does too.
    pending = W.pending_of(world, root, lease_cache)
    for lease_id in sorted(world["leases"]):
        pins = world["pins"].get(lease_id) or {}
        leases.append(
            [lease_id, W.signature(world["leases"][lease_id], world["tips"], pins, pending)]
        )
    files = []
    dirs = _git_dirs_of(root)
    if dirs is not None:
        for path in sorted((dirs[1] / W.RECORD_DIR).glob("*")):
            with contextlib.suppress(OSError):
                st = path.stat()
                files.append([path.name, st.st_size, st.st_mtime_ns])
    held = {str(h.get("item") or "") for h in world["holds"].values() if isinstance(h, dict)}
    states = sorted(
        [str(r.get("id") or ""), str(r.get("state") or "")]
        for r in items or ()
        if str(r.get("id") or "") in held
    )
    seen = (
        None
        if live is None
        else [sorted(live.get("ids") or ()), sorted(live.get("trees") or ()), live.get("cwd")]
    )
    doc = [
        head,
        sorted(world["pins"].items()),
        leases,
        files,
        inputs_stamp(root),
        seen,
        states,
        sorted((dirt or {}).items()),
    ]
    return hashlib.sha1(json.dumps(doc, sort_keys=True, default=str).encode("utf-8")).hexdigest()


def _git_dirs_of(root):
    """`wl_core._git_dirs(root)`, imported late like the module's other helpers."""
    import wl_core as C

    return C._git_dirs(pathlib.Path(root))


def _bind_row(state, rel, sig, **extra):
    row = {
        "state": state,
        "plan": rel,
        "sig": sig,
        "lease": "",
        "agent": "",
        "commits": 0,
        "status": "",
        "hold": None,
        "landed": [],
        "remaining": [],
        "owed": "",
        "note": "",
    }
    row.update(extra)
    return row


# The lease a landed commit came from: the lander's `Lease: <id>` trailer on each pick, and the gitlink commit's "landed <sha> from lease <id>" line.
LEASE_TRAILER_RE = re.compile(r"^Lease:\s*(\S+)\s*$", re.MULTILINE)
LEASE_LANDED_RE = re.compile(r"\blanded [0-9a-f]{7,40} from lease ([\w.-]+?)\.?(?:\s|$)")


def _landed_sources(root, shas, cache):
    """The lease ids `shas` (landed commits on HEAD) were landed from, read from their messages; `cache` ({sha: [lease id]}, updated in place) keeps each answer, which never changes for a sha."""
    unread = [s for s in shas if s not in cache]
    if unread:
        msgs = _messages(root, unread)
        for sha in unread:
            if sha in msgs:
                msg = msgs[sha]
                cache[sha] = sorted(
                    set(LEASE_TRAILER_RE.findall(msg)) | set(LEASE_LANDED_RE.findall(msg))
                )
    out: list[Any] = []
    for sha in shas:
        out.extend(cache.get(sha) or ())
    return out


def _compute_bindings(root, base, items, live, world, lease_cache=None, facts=None):
    """The rows `bindings` answers. `facts` ({"descends": {(older, newer): bool}, "trailers": {sha: [[plan, sig]]}}, updated in place) carries what never changes for a pair of commits or one commit across calls."""
    import wl_planrec as R

    facts = facts if isinstance(facts, dict) else {}
    boxes = open_plan_boxes(root)
    links = lease_links(
        root,
        items=items,
        live=live,
        world=world,
        cache=lease_cache,
        trailers=facts.setdefault("trailers", {}),
    )
    in_range = trailer_links(root, base)
    wanted = {(rel.rsplit("/", 1)[-1], sig) for rel, sig, _b in boxes} - set(in_range)
    past = past_base_links(root, base, wanted)
    inv_last = latest_investigations(R.read_investigations(root))
    progress = PB.read_progress(root)
    memo: dict[tuple[str, str], bool] = facts.setdefault("descends", {})
    out = {}
    sources: dict[str, list[str]] = facts.setdefault("sources", {})
    for rel, sig, _body in boxes:
        key = (rel.rsplit("/", 1)[-1], sig)
        row = None
        landed = [(s, c) for s, c in in_range.get(key, []) + past.get(key, [])]
        settled = None
        if landed:
            inv = inv_last.get((rel, sig))
            ihead = str((inv or {}).get("head") or "")
            awaiting = [s for s, _c in landed if not _descends(root, s, ihead, memo)]
            if awaiting:
                settled = _bind_row(LANDED_AWAITING_TICK, rel, sig, landed=awaiting)
            elif str((inv or {}).get("verdict") or "").strip().lower() == "partial":
                covered: set = set()
                for _s, clauses in landed:
                    covered.update(["all"] if clauses == "all" else clauses)
                for c, (state, _ref) in PB.box_state(root, rel, sig, progress).items():
                    if state in ("landed", "proved"):
                        covered.add(c)
                cmap = PB.clause_map(root, rel, sig, progress) or []
                remaining = [c["id"] for c in cmap if c["id"] not in covered]
                settled = _bind_row(
                    JUDGED_PARTIAL,
                    rel,
                    sig,
                    landed=[s for s, _c in landed],
                    remaining=remaining,
                    owed=str((inv or {}).get("owed") or ""),
                    note=str((inv or {}).get("note") or "")[:200],
                )
        # A judged-partial box whose landed half came from a lease that still holds an unlanded commit naming no box (`Plan-Box: none -- partial track`) has its remainder waiting there: it reads IN-FLIGHT in that lease, so a refill does not offer it to a second writer (2026-12-08, RA13 on lease d778be9d-987). Once that lease lands or is collected, the judged-partial reading returns.
        origin = set()
        if settled is not None and settled["state"] == JUDGED_PARTIAL:
            origin = set(_landed_sources(root, settled["landed"], sources))
        for lease_id in sorted(links):
            got = links[lease_id]
            named = got["boxes"].get(key)
            waiting = lease_id in origin and got.get("unnamed", 0) > 0
            if (
                named
                or waiting
                or (key in got["declared"] and got["status"] in BINDING_LEASE_STATES)
            ):
                extra = {}
                if settled is not None and settled["state"] == JUDGED_PARTIAL:
                    extra = {k: settled[k] for k in ("landed", "remaining", "owed")}
                row = _bind_row(
                    IN_FLIGHT,
                    rel,
                    sig,
                    lease=lease_id,
                    agent=got["agent"],
                    commits=got["commits"],
                    status=got["status"],
                    hold=got["hold"],
                    note=got["doubt"],
                    **extra,
                )
                break
        if row is None:
            row = settled
        if row is not None:
            out[(rel, sig)] = row
    return out


def bindings(root, *, items=(), live=None, use_cache=True):
    """{(plan rel, sig): row} for every open box of a live plan that work is bound to (module docstring, THE BINDING READER). A row carries `state` (BINDING_STATES), `plan`, `sig`, and per state: `lease`, `agent`, `commits` (the lease's unlanded commit count), `status` (`live`, `held`, `stranded` or `finished`) and `hold` for IN-FLIGHT; `landed` (the landed shas no investigation row has read) for LANDED-AWAITING-TICK; `landed`, `remaining` (the clause ids no trailer or progress row covers), `owed` and `note` of the partial row for JUDGED-PARTIAL. An unbound box has no row.

    `items` are the worklist records a lease hold is checked against; `live` is `wl_worktrees.live_work`'s answer, or None to read a writer's liveness from its `.finished` marker. Cached per HEAD, lease pin set and `inputs_stamp` (`_bindings_key`), and read once per `wl_worktrees.run_memo()` scope for one checkout, `items`, `live` and `use_cache` (`_memo_fingerprint`); each caller gets its own outer dict over the shared rows.
    """
    import wl_worktrees as W

    key = (
        "bindings",
        os.path.realpath(str(root)),
        _memo_fingerprint(list(items or ())),
        _memo_fingerprint(live),
        bool(use_cache),
    )
    return dict(
        W.memoized(key, lambda: _bindings(root, items=items, live=live, use_cache=use_cache))
    )


def _memo_fingerprint(value):
    """A sha256 of `value` as sorted JSON, sets sorted and anything else by its repr: equal inputs give equal keys, so a memo answer is only ever reused for the same question."""

    def other(obj):
        if isinstance(obj, (set, frozenset)):
            return sorted(obj, key=repr)
        return repr(obj)

    body = json.dumps(value, sort_keys=True, default=other)
    return hashlib.sha256(body.encode("utf-8")).hexdigest()


def _bindings(root, *, items=(), live=None, use_cache=True):
    """The rows `bindings` answers, read from its HEAD-keyed cache file or computed."""
    import wl_worktrees as W

    root = pathlib.Path(root)
    head = head_of(root)
    base = merge_base(root) or ""
    world = W.read_world(root)
    cache = cache_path(root, "bind-%s" % (head or "nohead"))
    dirt = _declared_dirt(world) if use_cache else {}
    # The per-lease figures outlive a HEAD: a lease whose signature has not moved costs no git call even when the answer below misses (65 leases read cold cost 20 s, 2026-12-03). They are read before the key, which signs with the pending set their `unwaived` readings carry.
    figures_file = cache_path(root, "bind-leases")
    lease_cache = _read_lease_cache(figures_file, world, dirt) if use_cache else {}
    key = _bindings_key(root, head, world, live, items, dirt, lease_cache) if use_cache else ""
    if use_cache:
        try:
            doc = json.loads(cache.read_text(encoding="utf-8"))
            if doc.get("key") == key:
                return {(r["plan"], r["sig"]): r for r in doc.get("rows") or []}
        except (OSError, ValueError, AttributeError, KeyError, TypeError):
            pass
    # What never changes for a commit or a pair of commits (an ancestry answer, the boxes a message names) outlives every key: 169 `merge-base` and 70 `git log` calls a recompute paid on 2026-12-05.
    facts_file = cache_path(root, "bind-facts")
    facts = _read_facts(facts_file) if use_cache else {}
    out = _compute_bindings(root, base, items, live, world, lease_cache, facts)
    if use_cache:
        with contextlib.suppress(OSError):
            cache.write_text(json.dumps({"key": key, "rows": list(out.values())}), encoding="utf-8")
            figures_file.write_text(json.dumps(lease_cache), encoding="utf-8")
            facts_file.write_text(json.dumps(_facts_doc(facts)), encoding="utf-8")
    return out


FACTS_KEEP = 20000


def _read_lease_cache(path, world, dirt):
    """`wl_worktrees.lease_commits`' cache as the `bind-leases` file holds it, narrowed to the leases that still exist, {} when there is none yet. A lease in `dirt` (it declares a box) keeps only its `unwaived` readings: its dirty count is the one figure no signature carries, so its own reading is taken again. A file that exists and cannot be read or parsed is said on stderr, and the call computes from git."""
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except (OSError, ValueError) as exc:
        print(
            "wl_boxaudit: the lease figures cache %s is unreadable (%s); reading git" % (path, exc),
            file=sys.stderr,
        )
        return {}
    if not isinstance(loaded, dict):
        print(
            "wl_boxaudit: the lease figures cache %s is not an object; reading git" % path,
            file=sys.stderr,
        )
        return {}
    out = {}
    for lease_id, entry in loaded.items():
        if lease_id not in world["leases"] or not isinstance(entry, dict):
            continue
        if lease_id in dirt:
            if "unwaived" in entry:
                out[lease_id] = {"unwaived": entry["unwaived"]}
            continue
        out[lease_id] = entry
    return out


def _read_facts(path):
    """The `bind-facts` cache as `_compute_bindings` takes it, {} when there is none yet. A file that exists and cannot be read or parsed is said on stderr, and the call computes from git."""
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except (OSError, ValueError) as exc:
        print(
            "wl_boxaudit: the bind-facts cache %s is unreadable (%s); reading git" % (path, exc),
            file=sys.stderr,
        )
        return {}
    if not isinstance(doc, dict):
        print(
            "wl_boxaudit: the bind-facts cache %s is not an object; reading git" % path,
            file=sys.stderr,
        )
        return {}
    # A parsed object of the wrong shape is said the same way, never an AttributeError (review 38022714.2).
    if not isinstance(doc.get("descends") or [], list) or not isinstance(
        doc.get("trailers") or {}, dict
    ):
        print(
            "wl_boxaudit: the bind-facts cache %s holds a descends that is not a list or"
            " trailers that are not an object; reading git" % path,
            file=sys.stderr,
        )
        return {}
    descends = {}
    for row in doc.get("descends") or ():
        if isinstance(row, list) and len(row) == 3 and isinstance(row[2], bool):
            descends[(str(row[0]), str(row[1]))] = row[2]
    trailers = {
        str(sha): [list(pair) for pair in named if isinstance(pair, list) and len(pair) == 2]
        for sha, named in (doc.get("trailers") or {}).items()
        if isinstance(named, list)
    }
    return {"descends": descends, "trailers": trailers}


def _facts_doc(facts):
    """`facts` as JSON, the last FACTS_KEEP entries of each kind in insertion order, so the oldest entries go first. The cap only bounds the file: an entry it drops is read from git again when next asked."""
    descends = [[a, b, v] for (a, b), v in (facts.get("descends") or {}).items()][-FACTS_KEEP:]
    trailers = dict(list((facts.get("trailers") or {}).items())[-FACTS_KEEP:])
    return {"descends": descends, "trailers": trailers}


# ---- the blocking check `plan-box-owed` (T10, widened by PLAN-box-lease-binding.md D5) ------

# Two stops: a landed box nothing has read is one `--box-judge` call away from a verdict, so it blocks on the second stop it is seen.
OWED_STOPS = 2


def uninvestigated(bound, me):
    """[(key, line, judge command)] of every LANDED-AWAITING-TICK box of `bound` (`bindings`' answer): a landed commit names the open box and no investigation row was taken at or after it, whether or not an older row exists. The command is the box's `worklist.py --box-judge <me> <plan> <sig> --write`, which reads the box against the landed diff and writes the verdict; the old post-landing `--plan-investigate ... partial` suggestion is gone, because a row written after the landing made the tick it was meant to license refusable (Clause 1)."""
    out = []
    for (rel, sig), row in sorted(bound.items()):
        if row.get("state") != LANDED_AWAITING_TICK:
            continue
        shas = " ".join(s[:12] for s in (row.get("landed") or ())[:SHOWN_LANDED])
        out.append(
            (
                "%s#%s" % (rel.rsplit("/", 1)[-1], sig),
                "%s#%s landed %s, not read against the box since" % (rel, sig, shas or "?"),
                "worklist.py --box-judge %s %s %s --write" % (me[:8], rel, sig),
            )
        )
    return out


def stop_check(memo, current, threshold=OWED_STOPS):
    """`(new memo, blocking rows)`. `memo` is {key: consecutive stops seen}; `current` is `uninvestigated`'s rows for this stop. A key blocks once it has held for `threshold` stops in a row; a key absent this stop (the box was judged, or it closed) is dropped and starts over."""
    memo = memo if isinstance(memo, dict) else {}
    new = {}
    blocking = []
    for key, line, cmd in current:
        n = int(memo.get(key) or 0) + 1
        new[key] = n
        if n >= threshold:
            blocking.append((key, line, cmd))
    return new, blocking


JUDGE_RUN_MAX_MIN = 60


def _proc_start_epoch(proc, pid):
    """Start time of `pid` in epoch seconds from <proc>/<pid>/stat (field 22, clock ticks since boot) and <proc>/stat's btime; None when either is unreadable."""
    try:
        with open(os.path.join(proc, str(pid), "stat"), encoding="utf-8") as fh:
            ticks = int(fh.read().rsplit(")", 1)[1].split()[19])
        with open(os.path.join(proc, "stat"), encoding="utf-8") as fh:
            btime = next(int(ln.split()[1]) for ln in fh if ln.startswith("btime "))
        return btime + ticks / os.sysconf("SC_CLK_TCK")
    except (OSError, ValueError, IndexError, StopIteration):
        return None


def _under(path, root):
    try:
        pathlib.Path(path).resolve().relative_to(pathlib.Path(root).resolve())
        return True
    except (ValueError, OSError):
        return False


def _judge_cover(argv, i):
    """None when the run judges every landed box (`--landed` without `--lease`), else the set of `<PLAN-file>.md#<sig>` keys its argv names (a `--lease` run names none, `--landed` or not: it narrows to that lease's boxes, unknown here)."""
    rest = argv[i + 2 :]
    if "--landed" in rest and "--lease" not in rest:
        return None
    pos = [a for a in rest if not a.startswith("--")]
    if len(pos) >= 2 and "--lease" not in rest:
        return {"%s#%s" % (pos[0].rsplit("/", 1)[-1], pos[1])}
    return set()


def live_judge_runs(me, root, proc="/proc", max_age_min=JUDGE_RUN_MAX_MIN, now=None):
    """`(fresh, stale)`: lists of `(pid, command line, covers, age minutes)` for every `worklist.py --box-judge <me> ... --write` process alive now. A run counts only when its script and its cwd both resolve under `root` (this checkout), and it is fresh when younger than `max_age_min`; an older one is returned as stale so the block can name it. `covers` is `_judge_cover`'s answer. This hook's own pid and other sessions' runs are not counted."""
    import time

    me8 = (me or "")[:8]
    now = time.time() if now is None else now
    fresh: list[Any] = []
    stale: list[Any] = []
    try:
        entries = os.listdir(proc)
    except OSError:
        return fresh, stale
    for name in sorted(entries):
        if not name.isdigit() or int(name) == os.getpid():
            continue
        try:
            with open(os.path.join(proc, name, "cmdline"), "rb") as fh:
                argv = [a.decode("utf-8", "replace") for a in fh.read().split(b"\0") if a]
            cwd = os.readlink(os.path.join(proc, name, "cwd"))
        except OSError:
            continue
        if "--box-judge" not in argv or "--write" not in argv:
            continue
        scripts = [a for a in argv if os.path.basename(a) == "worklist.py"]
        i = argv.index("--box-judge")
        if not scripts or argv[i + 1 : i + 2] == [] or argv[i + 1][:8] != me8:
            continue
        script = scripts[0] if os.path.isabs(scripts[0]) else os.path.join(cwd, scripts[0])
        if not (_under(script, root) and _under(cwd, root)):
            continue
        started = _proc_start_epoch(proc, int(name))
        age = (now - started) / 60 if started is not None else float("inf")
        row = (int(name), " ".join(argv)[:160], _judge_cover(argv, i), age)
        (fresh if age < max_age_min else stale).append(row)
    return fresh, stale


def _age_text(age):
    """`N min old`, or `age unknown` when the process start time was unreadable (age inf)."""
    return "age unknown" if age == float("inf") else "%d min old" % age


def owed_split(rows, fresh, stale, max_age_min=JUDGE_RUN_MAX_MIN):
    """`(blocking rows, advisory or None, stale note or "")` for the owed `rows` (`stop_check`'s blocking rows). A row a fresh run covers (its argv names the box, or carries `--landed` without `--lease <id>`; a `--lease <id> --landed` run covers no box, see `_judge_cover`) is stood down in the advisory; every other row keeps blocking, and a stale run is named in the note so the block says why it returned."""
    covered: list[Any] = []
    blocking: list[Any] = []
    for row in rows:
        ok = any(c is None or row[0] in c for _p, _c, c, _a in fresh)
        (covered if ok else blocking).append(row)
    advisory = None
    if covered:
        advisory = (
            "plan-box-owed stood down: %d landed box(es) await a tick and a --box-judge run of this "
            "session is alive (%s); the check blocks again if that run ends without a verdict."
            % (len(covered), ", ".join("pid %d: %s" % (r[0], r[1]) for r in fresh[:3]))
        )
    note = ""
    if blocking and stale:
        note = "A --box-judge run older than %d minutes does not stand the check down (%s)." % (
            max_age_min,
            ", ".join("pid %d, %s" % (r[0], _age_text(r[3])) for r in stale[:3]),
        )
    return blocking, advisory, note


BATCH_LAND_MAX_MIN = 120
# The landing tool's own command line: `./run.sh worktree land ...` runs `python3 -m rediacc_ci worktree land ...`, so these are argv[1:5] exactly. A process that only carries the words somewhere in its argv (`python3 -c "..." worktree land --batch-all --me <me8>`) is no landing (review 62bba439.1).
LAND_TOOL_ARGV = ("-m", "rediacc_ci", "worktree", "land")
# The records a batch landing leaves under the git common directory (`.ci/rediacc_ci/dev/worktree_land_run.py`, `land_phase.py`), read here without importing them: the land lock `<pid> <label>` while it picks and runs its tail, a check marker `rediacc-land.check.<pid>` holding `<pid> <start ticks> <label>` (the format `land_phase.enter_check` writes; `worktree_land_run.LandLock.begin_check` calls it when a landing enters its check phase, and a batch in that phase is also found by its holders), and one idle child per lease tree (`TreeHold`, from the first pick to each lease's gc step) whose cwd is that tree. A batch's label is `batch:<id>,<id>`.
LAND_LOCK = "rediacc-land.lock"
LAND_CHECK_PREFIX = "rediacc-land.check."
BATCH_LABEL = "batch:"
LEASE_TREES = (".claude", "worktrees")
HOLD_ARGV = ("-I", "-c", "import sys; sys.stdin.buffer.read()")
_STAT_STARTTIME = 19


def _proc_age_min(proc, pid, now):
    """Minutes since process `pid` started, from `<proc>/<pid>/stat` field 22 against the boot time in `<proc>/stat`; None when unreadable."""
    try:
        with open(os.path.join(proc, str(pid), "stat"), "rb") as fh:
            tail = fh.read().decode("utf-8", "replace").rsplit(")", 1)[1].split()
        start_ticks = int(tail[_STAT_STARTTIME])
        with open(os.path.join(proc, "stat"), encoding="utf-8") as fh:
            btime = next(int(ln.split()[1]) for ln in fh if ln.startswith("btime "))
        tick = os.sysconf("SC_CLK_TCK")
    except (OSError, IndexError, ValueError, StopIteration):
        return None
    return (now - (btime + start_ticks / tick)) / 60.0


def _start_ticks(proc, pid):
    """The start time of `pid` in clock ticks (`<proc>/<pid>/stat` field 22), or None when unreadable."""
    try:
        with open(os.path.join(proc, str(pid), "stat"), "rb") as fh:
            return int(
                fh.read().decode("utf-8", "replace").rsplit(")", 1)[1].split()[_STAT_STARTTIME]
            )
    except (OSError, IndexError, ValueError):
        return None


def _proc_argv(proc, pid):
    """The argv of `pid`; raises OSError when it cannot be read."""
    with open(os.path.join(proc, str(pid), "cmdline"), "rb") as fh:
        return [a.decode("utf-8", "replace") for a in fh.read().split(b"\0") if a]


def _proc_ppid(proc, pid):
    """The parent pid of `pid` from `<proc>/<pid>/status`, or None when unreadable."""
    try:
        with open(os.path.join(proc, str(pid), "status"), encoding="utf-8", errors="replace") as fh:
            return next(int(ln.split()[1]) for ln in fh if ln.startswith("PPid:"))
    except (OSError, IndexError, ValueError, StopIteration):
        return None


def _git_common_dir(root):
    """The git common directory of the checkout `root`: its `.git` directory, or for a linked tree the `commondir` its `.git` file points through. Raises OSError naming what could not be read."""
    dot = pathlib.Path(root) / ".git"
    if dot.is_dir():
        return dot
    text = dot.read_text(encoding="utf-8").strip()
    if not text.startswith("gitdir:"):
        raise OSError("%s names no gitdir" % dot)
    gitdir = pathlib.Path(text[len("gitdir:") :].strip())
    gitdir = gitdir if gitdir.is_absolute() else pathlib.Path(root) / gitdir
    common = (gitdir / "commondir").read_text(encoding="utf-8").strip()
    common_path = pathlib.Path(common)
    return common_path if common_path.is_absolute() else gitdir / common_path


def _batch_records(common, problems):
    """`{pid: (start ticks or None, what)}` of the batch landings the land lock and the check markers under `common` name. A record that exists and cannot be read or parsed is appended to `problems` and names no pid: it never stands the check down."""
    found: dict[int, tuple[int | None, str]] = {}
    lock = pathlib.Path(common) / LAND_LOCK
    try:
        words = lock.read_text(encoding="utf-8").split()
    except FileNotFoundError:
        words = None
    except (OSError, ValueError) as exc:
        problems.append(
            "the land lock %s could not be read (%s: %s)" % (lock, type(exc).__name__, exc)
        )
        words = None
    if words is not None:
        if len(words) >= 2 and words[0].isascii() and words[0].isdigit():
            if words[1].startswith(BATCH_LABEL):
                found[int(words[0])] = (None, "the land lock")
        else:
            problems.append("the land lock %s holds no `<pid> <label>` line" % lock)
    for marker in sorted(pathlib.Path(common).glob(LAND_CHECK_PREFIX + "*")):
        try:
            words = marker.read_text(encoding="utf-8").split(None, 2)
        except FileNotFoundError:
            continue
        except (OSError, ValueError) as exc:
            problems.append(
                "the check marker %s could not be read (%s: %s)" % (marker, type(exc).__name__, exc)
            )
            continue
        if len(words) < 3 or not (words[0].isdigit() and words[1].isdigit()):
            problems.append("the check marker %s holds no `<pid> <start> <label>` line" % marker)
            continue
        if words[2].strip().startswith(BATCH_LABEL):
            found.setdefault(int(words[0]), (int(words[1]) or None, "a check marker"))
    return found


def live_batch_lands(me, root, proc="/proc", now=None, max_min=BATCH_LAND_MAX_MIN):
    """`(rows, problems)`: rows are `[(pid, age in minutes, command line)]` of every batch landing of this session alive now, problems the records that could not be read.

    Its own tick step judges the boxes it landed, so the owed check stands down for it: `--box-judge --write` beside it would race it on the plan files. The batch's landed set is not read, so it covers every owed box. A process counts only when a record of the landing tool names its pid (the land lock or a check marker with a `batch:` label, or a lease-tree holder child of it under `root`'s lease trees) AND the pid is that tool: argv[1:5] is `-m rediacc_ci worktree land` under a python interpreter (its argv[0] and its exe), with `--batch` or `--batch-all` and `--me <me>`, its cwd under `root`, started under `max_min` minutes ago, and, for a check marker, started at the ticks the marker recorded.
    A free-form argv carrying the words, a batch of another session or checkout, a stale one and a batch still before its first pick (no lock, marker or holder yet) are not counted. A record that exists and cannot be read, or a live process a record names whose argv, exe or cwd cannot be read, is named in `problems` and stands nothing down (review 62bba439.1); a /proc entry that vanishes during the scan is skipped."""
    import time

    me8 = (me or "")[:8]
    now = time.time() if now is None else now
    root_real = os.path.realpath(str(root))
    problems: list[str] = []
    if not me8:
        return [], problems
    try:
        common = _git_common_dir(root)
    except (OSError, ValueError) as exc:
        problems.append(
            "the git common directory of %s could not be read (%s: %s)"
            % (root, type(exc).__name__, exc)
        )
        return [], problems
    records = _batch_records(common, problems)
    trees = os.path.join(root_real, *LEASE_TREES) + os.sep
    try:
        entries = [n for n in os.listdir(proc) if n.isdigit()]
    except OSError as exc:
        problems.append("%s could not be listed (%s)" % (proc, exc))
        return [], problems
    for name in entries:
        try:
            argv = _proc_argv(proc, name)
        except OSError:
            continue
        if tuple(argv[1:4]) != HOLD_ARGV:
            continue
        try:
            cwd = os.path.realpath(os.readlink(os.path.join(proc, name, "cwd")))
        except OSError:
            continue
        # The holder's tree is `<root>/.claude/worktrees/<me8>-<n>`: a lease of this session.
        if not cwd.startswith(trees) or not cwd[len(trees) :].split(os.sep)[0].startswith(
            me8 + "-"
        ):
            continue
        parent = _proc_ppid(proc, name)
        if parent is not None:
            records.setdefault(parent, (None, "a lease-tree holder"))
    out = []
    for pid, (start, what) in sorted(records.items()):
        if pid == os.getpid():
            continue
        if not os.path.isdir(os.path.join(proc, str(pid))):
            continue
        try:
            argv = _proc_argv(proc, pid)
            exe = os.path.basename(os.readlink(os.path.join(proc, str(pid), "exe")))
            cwd = os.path.realpath(os.readlink(os.path.join(proc, str(pid), "cwd")))
        except OSError as exc:
            problems.append("pid %d, named by %s, could not be read (%s)" % (pid, what, exc))
            continue
        if (
            not argv
            or not os.path.basename(argv[0]).startswith("python")
            or not exe.startswith("python")
        ):
            continue
        if tuple(argv[1:5]) != LAND_TOOL_ARGV:
            continue
        if "--batch-all" not in argv and "--batch" not in argv:
            continue
        if "--me" in argv and argv.index("--me") + 1 < len(argv):
            who = argv[argv.index("--me") + 1]
        else:
            who = next((a[5:] for a in argv if a.startswith("--me=")), "")
        if who[:8] != me8:
            continue
        if cwd != root_real and not cwd.startswith(root_real + os.sep):
            continue
        if start is not None and _start_ticks(proc, pid) != start:
            continue
        age = _proc_age_min(proc, pid, now)
        if age is None or age > max_min:
            continue
        out.append((pid, int(age), " ".join(argv)[:160]))
    return out, problems


def batch_standdown_note(rows, batches, max_min=BATCH_LAND_MAX_MIN):
    """The advisory line that replaces the block while a batch landing of this session is alive."""
    return (
        "plan-box-owed stood down: %d landed box(es) await a tick and a batch landing of this "
        "session is alive (%s); its tick step judges them. The stand-down lasts while that "
        "process lives and is under %d minutes old; then every box still without an "
        "investigation row blocks again."
        % (
            len(rows),
            ", ".join("pid %d, %d min old: %s" % (p, a, c) for p, a, c in batches[:3]),
            max_min,
        )
    )


def inputs_stamp(root):
    """The cache stamp of everything `audit` reads beside HEAD: `[name, size, mtime_ns]` of the progress, investigation and live-proof ledgers, the report index, and every live plan file under agent/plans/.

    Review 82fd346d.1 and ec1efb0e.2: the stamp held only the progress and investigation ledger sizes, so a box closed by editing its plan, a VERIFIED live-proof row, or a newly captured report at the same HEAD kept answering the old verdict until the next commit. A missing file stamps as -1.
    """
    root = pathlib.Path(root)
    paths = [PB.progress_path(root), root / "agent" / "ledgers" / "plan-investigation.jsonl"]
    # The live-proof and report imports sit inside the suppress: a failing one leaves its file out of the stamp, and the cached verdict is read as it always was, instead of the check raising (review 1a8431fd.2).
    # A failing live-proof import still stamps the ledger by its known path, so a cached verdict misses when that ledger changes (review d7a5dc68.3).
    ledger_rel = "agent/ledgers/live-proof.jsonl"
    with contextlib.suppress(Exception):
        import wl_liveproof as LP

        ledger_rel = LP.LEDGER_REL
    paths.append(root / ledger_rel)
    with contextlib.suppress(Exception):
        import wl_report as RP

        paths.append(RP.index_path(RP.store_root(root)))
    paths += sorted((root / "agent" / "plans").glob("PLAN-*.md"))
    stamp = []
    for path in paths:
        try:
            st = path.stat()
            stamp.append([str(path), st.st_size, st.st_mtime_ns])
        except OSError:
            stamp.append([str(path), -1, -1])
    return stamp


def uninvestigated_cached(root, me):
    """`uninvestigated` over `bindings(root)`, which caches itself per HEAD, lease pin set and `inputs_stamp`."""
    return uninvestigated(bindings(root), me)


# ---- the live-owed state on release (T11) -----------------------------------------------

_SIG_TOKEN_RE = re.compile(r"(?<![0-9a-z])([0-9a-f]{8})(?![0-9a-z])")


def release_live_owed(root, text, me, item_id):
    """Append one `live-owed` progress row per unproved live or operator clause of each box `text` names, when the audit links landed code to that box (Design 7). Returns the rows appended; [] (and nothing written) when the item names no box, nothing landed, or nothing is owed."""
    named = set(_SIG_TOKEN_RE.findall(text or ""))
    if not named:
        return []
    boxes = [(rel, sig) for rel, sig, _b in open_plan_boxes(root) if sig in named]
    written = []
    for rel in sorted({rel for rel, _sig in boxes}):
        rows, _head, _base = audit(root, me, rel)
        for a in rows:
            if a.sig not in named or not a.landed or not a.owed:
                continue
            clauses = [c for c, _h in a.owed] if a.cmap else ["all"]
            for clause in dict.fromkeys(clauses):
                row = {
                    "kind": "progress",
                    "by": me,
                    "plan": a.plan,
                    "sig": a.sig,
                    "clause": clause,
                    "state": "live-owed",
                    "ref": "released #%s" % item_id,
                }
                stored, fresh = PB.append_progress(root, row)
                if fresh:
                    written.append(stored)
    return written


# ---- rendering -----------------------------------------------------------------------


def line_of(a):
    shas = ",".join(s[:12] for s, _src in a.landed[:SHOWN_LANDED])
    if len(a.landed) > SHOWN_LANDED:
        shas += ",+%d" % (len(a.landed) - SHOWN_LANDED)
    inv = (
        "inv=%s@%s" % (a.inv.get("verdict"), str(a.inv.get("head") or "")[:12])
        if a.inv
        else "inv=none"
    )
    return "%-19s %s#%s landed=%s %s %s -- %s" % (
        a.verdict,
        a.plan.rsplit("/", 1)[-1],
        a.sig,
        shas or "-",
        inv,
        "map=%d" % len(a.cmap) if a.cmap else "map=none",
        a.why or a.body[:60],
    )


def closed_links(root, base, shas):
    """{given sha: [(plan rel or basename, sig, source)]}: the Plan-Box trailers and investigation rows that link each sha to any box, open or closed.

    `audit` judges open boxes only, so a sha whose box is already ticked finds no row there; without this a commit linked to a closed box read as `untouched`, which its own message calls "no trailer, report or ledger row links it" (T9 review ef3c5efa.2, ec099603d and H2).
    """
    import wl_planrec as R

    shas = [g for g in shas if g]  # an empty token would prefix-match every sha (review 014e4b51.3)
    found: dict[str, list[tuple[str, str, str]]] = {g: [] for g in shas}
    for (plan, sig), landed in trailer_links(root, base).items():
        for sha, _clauses in landed:
            for given in shas:
                if sha.lower().startswith(given.lower()):
                    found[given].append((plan, sig, "trailer %s" % sha[:12]))
    for row in R.read_investigations(root):
        # An `absent` row asserts the cited work is NOT in the tree, so it is no evidence that a commit belongs to its box (review 014e4b51.1).
        if str(row.get("verdict") or "").strip().lower() == "absent":
            continue
        cited = [str(t) for k, t in row.get("pointers") or [] if k == "commit"]
        cited += [str(r[2]) for r in row.get("resolved") or [] if len(r) > 2 and r[0] == "commit"]
        for given in shas:
            if any(c.lower().startswith(given.lower()) for c in cited):
                entry = (
                    str(row.get("plan")),
                    str(row.get("sig")),
                    "investigation row %s" % row.get("at", "?"),
                )
                if entry not in found[given]:
                    found[given].append(entry)
    return found


def render(
    rows, head, base, *, shas=None, closed=None, mixed=False, live_owed=False, verbose=False
):
    """`(text, exit code)` of `--box-audit`."""
    out = ["BOX AUDIT @ %s since %s" % (head[:12] or "?", base[:12] or "(no merge-base)")]
    if shas:
        for given in shas:
            hits = [a for a in rows if any(s.startswith(given.lower()) for s, _src in a.landed)]
            if not hits and (closed or {}).get(given):
                for plan, sig, source in closed[given]:
                    out.append(
                        "%s -> closed box %s#%s (%s; no open box left to judge)"
                        % (given, plan, sig, source)
                    )
                continue
            if not hits:
                out.append("%s untouched: no trailer, report or ledger row links it" % given)
            for a in hits:
                out.append("%s -> %s" % (given, line_of(a)))
                out += ["  " + x for x in (a.tick, a.judge) if x]
        return "\n".join(out) + "\n", 0
    if mixed:
        listed = [a for a in rows if a.landed and not a.cmap]
        out.append("%d open box(es) with landed work and no clause map:" % len(listed))
        for a in listed:
            out.append("  " + line_of(a))
            out.append(
                '    worklist.py --box-clauses <me> %s %s "C1 [code] <text>" "C2 [live] <text>" --write'
                % (a.plan, a.sig)
            )
        return "\n".join(out) + "\n", 1 if listed else 0
    shown = [
        a
        for a in rows
        if (a.verdict == "live-owed" if live_owed else (verbose or a.verdict != "untouched"))
    ]
    counts = {v: sum(1 for a in rows if a.verdict == v) for v in VERDICTS}
    out.append(
        "%d open box(es): %s"
        % (len(rows), ", ".join("%s %d" % (v, n) for v, n in counts.items() if n))
    )
    for a in shown:
        out.append("  " + line_of(a))
        out += ["    " + x for x in (a.tick, a.judge) if x]
    return "\n".join(out) + "\n", 0


def owed_ticks(rows, owned):
    """The boxes the STATE.md "Owed ticks" section must name: tickable-now and live-owed boxes of plans in `owned`."""
    return [a for a in rows if a.verdict in OWED_VERDICTS and a.plan in owned]


# ---- the per-HEAD cache (T12) ----------------------------------------------------------


def cache_path(root, head):
    base = os.path.join(os.environ.get("TMPDIR", "/tmp"), "claude-worklist", ".judge")
    os.makedirs(base, exist_ok=True)
    key = re.sub(r"[^A-Za-z0-9]", "_", str(root))[-40:]
    return pathlib.Path(base, CACHE_NAME % ("%s-%s" % (key, head[:12])))


def owned_owed_cached(root, me):
    """[(plan, sig, verdict)] of the owed boxes of plans `me` owns, cached per HEAD and per `inputs_stamp`, so a STATE.md write pays the audit once per change of what it reads."""
    import wl_checks as CK

    root = pathlib.Path(root)
    head = head_of(root)
    stamp = inputs_stamp(root)
    cache = cache_path(root, head or "nohead")
    try:
        doc = json.loads(cache.read_text(encoding="utf-8"))
        if doc.get("stamp") == stamp and doc.get("me") == me[:8]:
            return [tuple(x) for x in doc.get("rows") or []]
    except (OSError, ValueError, AttributeError):
        pass
    rows, _head, _base = audit(root, me[:8])
    owned = {a.plan for a in rows if (CK.plan_owner(root, a.plan) or "")[:8] == me[:8]}
    found = [(a.plan, a.sig, a.verdict) for a in owed_ticks(rows, owned)]
    with contextlib.suppress(OSError):
        cache.write_text(
            json.dumps({"stamp": stamp, "me": me[:8], "rows": found}), encoding="utf-8"
        )
    return found


def main(argv, me, root):
    """`--box-audit <me> [plan] [--sha <list>] [--live-owed] [--mixed-unsplit] [--all]`; returns the exit code."""
    rest = list(argv)
    shas = None
    if "--sha" in rest:
        k = rest.index("--sha")
        if k + 1 >= len(rest):
            raise ValueError("--sha takes a comma list of landed shas")
        shas = [s for s in rest[k + 1].split(",") if s]
        rest = rest[:k] + rest[k + 2 :]
    flags = {f for f in rest if f.startswith("--")}
    unknown = flags - {"--live-owed", "--mixed-unsplit", "--all"}
    if unknown:
        raise ValueError("unknown flag(s) %s" % ", ".join(sorted(unknown)))
    plans = [a for a in rest if not a.startswith("--")]
    if len(plans) > 1:
        raise ValueError("name at most one plan")
    rows, head, base = audit(root, me[:8], plans[0] if plans else None)
    text, rc = render(
        rows,
        head,
        base,
        shas=shas,
        closed=closed_links(root, base, shas) if shas else None,
        mixed="--mixed-unsplit" in flags,
        live_owed="--live-owed" in flags,
        verbose="--all" in flags,
    )
    print(text, end="")
    return rc
