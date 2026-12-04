"""wl_tickproven: tick every open plan box whose evidence already exists (operator ruling 2026-12-04).

One call closes what is proven, so nothing proven stays unticked. `tick_proven(root, me, plans=None, write=False)` is the function the batch landing and the live proof cycle call as their last step; `worklist.py --tick-proven <me> [--plan <file>]... [--write] [--all]` is its CLI.

TWO ROUTES TO "PROVEN", and nothing else counts:

1. CODE. A commit reachable from HEAD (the console, or a submodule at the gitlink HEAD commits, cited by the console commit that moved the gitlink to it) carries the box's `Plan-Box:` trailer, the clauses those trailers and the `landed`/`proved` progress rows name cover the box (`clauses=all`, or every id of its clause map), and EVERY backticked Accept command followed by `rc 0` is recorded green: in a caller's `accepts` (the landing that just ran them) or in a landed message of the box, written as the command followed by `rc 0`, `rc=0` or `exit 0`. A box naming no such command is skipped as `accept never run`: nothing can say its accept was green.
2. LIVE. A VERIFIED row of `agent/ledgers/live-proof.jsonl` for the box whose `head` is an ancestor of HEAD and descends from every landed commit of the box (wl_boxaudit's receipt rule). A box with a clause map still needs its code clauses landed.

A box needing a live run (an `LP-` box, an `Accept: live-proof` line, or a clause map with an unproved live or operator clause) is never ticked by the code route.

THE WRITE IS THE VERBS' OWN. Each box goes through `--plan-tick`'s dependency gate (`wl_cli._plantick_dep_gate`, skipped as `--plan-tick --investigate present` skips it when this call writes the `present` row), `wl_planrec.plan_investigate(... "present" ...)` when the box has no live investigation row, and `wl_planrec.plan_tick`, so every pointer and citation check those verbs make is made here, and the dry run makes them too: a `would tick` row is one the write accepts. The write appends the investigation row and writes the plan and `.ci/config/plan-boxes.json` per box, refreshes `agent/INDEX.md` ONCE, and commits every file it changed in ONE commit by path with an evidence line per box.
"""

from __future__ import annotations

import contextlib
import dataclasses
import importlib
import io
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
from typing import Any

import wl_planbox as PB

GIT_TIMEOUT_S = 120
# The land's own reading of an Accept command (`worktree_land_run.ACCEPT_RE`), with `rc=0` admitted beside `rc 0`.
ACCEPT_RE = re.compile(r"`([^`]+)`\s+rc[ =]0\b")
PLACEHOLDER_RE = re.compile(r"<[A-Za-z][^<>]*>")
LIVE_ACCEPT_RE = re.compile(r"^\s*live-proof\b")
LP_BOX_RE = re.compile(r"^LP-[A-Za-z0-9_-]+\b")
# What follows a command in a commit body: `cmd` rc 0, `cmd` rc=0, `cmd` (rc 0), `cmd` exit 0, `cmd` exited 0.
RC_AFTER_RE = re.compile(
    r"[`'\"]?[\s,:;()=>-]{0,6}(?:rc|exit(?:ed)?(?:\s+code)?)\s*[=:]?\s*(\d+)\b",
    re.IGNORECASE,
)
LIVE_HALVES = ("live", "operator")
SHOWN_PICKS = 4

# Skip reasons, a fixed vocabulary the counts are keyed on.
NOTHING_LANDED = "nothing landed"
PARTIAL = "partial clauses"
LIVE_UNVERIFIED = "live run not verified"
ACCEPT_NEVER = "accept never run"
ACCEPT_RED = "no green accept"
REFUSED = "refused"
REASONS = (PARTIAL, LIVE_UNVERIFIED, ACCEPT_NEVER, ACCEPT_RED, REFUSED, NOTHING_LANDED)

COMMIT_SUBJECT = "docs(plans): tick %d proven box(es) with tick-proven"
RELEASE_NOTE = "Release-Note: none -- plan bookkeeping only"
QUEUE_REL = "agent/plans/QUEUE.md"
HINT_RESOLUTIONS_REL = "agent/ledgers/hint-resolutions.jsonl"


@dataclasses.dataclass
class Link:
    repo: str  # "." or a submodule path
    sha: str  # the commit carrying the trailer, in `repo`
    clauses: Any  # "all" or a tuple of ids
    message: str
    # The console commit a plan cites for it, "" while no console commit reaches it.
    cited: str = ""


@dataclasses.dataclass
class BoxResult:
    plan: str  # repo-relative plan path
    sig: str
    body: str
    route: str = ""  # "code" or "live" when proven
    evidence: str = ""
    pointers: list = dataclasses.field(default_factory=list)
    reason: str = ""  # one of REASONS when skipped
    detail: str = ""
    ticked: bool = False

    @property
    def label(self):
        return "%s#%s" % (self.plan.rsplit("/", 1)[-1], self.sig)


@dataclasses.dataclass
class Result:
    write: bool
    boxes: list  # every BoxResult read
    commit: str = ""  # the one commit's sha, write mode only
    commit_error: str = ""
    paths: list = dataclasses.field(default_factory=list)

    @property
    def tickable(self):
        """The proven boxes the verbs accepted (ticked, under `write`)."""
        return [b for b in self.boxes if not b.reason]

    @property
    def skipped(self):
        return [b for b in self.boxes if b.reason]

    def counts(self):
        out = dict.fromkeys(REASONS, 0)
        for b in self.skipped:
            out[b.reason] = out.get(b.reason, 0) + 1
        return out


# ---- git ------------------------------------------------------------------------------


def _git(root, *args):
    try:
        done = subprocess.run(
            ["git", "--no-optional-locks", "-C", str(root), *args],
            capture_output=True,
            text=True,
            errors="replace",
            timeout=GIT_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return 1, ""
    return done.returncode, done.stdout


def _is_ancestor(root, older, newer, memo):
    if not older or not newer:
        return False
    key = (older, newer)
    if key not in memo:
        memo[key] = _git(root, "merge-base", "--is-ancestor", older, newer)[0] == 0
    return memo[key]


def _head(root):
    rc, out = _git(root, "rev-parse", "HEAD")
    return out.strip() if rc == 0 else ""


def _submodules(root):
    """{path: gitlink sha at HEAD} of every submodule HEAD's `.gitmodules` names and HEAD commits a gitlink for."""
    rc, out = _git(
        root, "config", "--blob", "HEAD:.gitmodules", "--get-regexp", r"^submodule\..*\.path$"
    )
    if rc != 0:
        return {}
    paths = sorted({line.split(None, 1)[1].strip() for line in out.splitlines() if " " in line})
    if not paths:
        return {}
    rc, out = _git(root, "ls-tree", "HEAD", "--", *paths)
    got = {}
    for line in out.splitlines() if rc == 0 else ():
        meta, _, path = line.partition("\t")
        parts = meta.split()
        if len(parts) == 3 and parts[0] == "160000":
            got[path] = parts[2]
    return got


def _trailer_commits(repo, tip):
    """[(sha, message)] newest first of every commit `tip` reaches in `repo` whose message names a Plan-Box trailer."""
    rc, out = _git(repo, "log", "-F", "--grep=Plan-Box:", "-i", "--format=%H%x00%B%x1e", tip)
    found = []
    for rec in out.split("\x1e") if rc == 0 else ():
        sha, _, msg = rec.strip("\n").partition("\x00")
        if sha.strip():
            found.append((sha.strip(), msg))
    return found


def landed_links(root):
    """{(plan basename, sig): [Link]} newest first: every commit HEAD reaches (the console log, and each submodule's log at the gitlink HEAD commits) whose `Plan-Box:` trailer names the box. A submodule link is cited by the console commit that moved the gitlink to it (`wl_planbox.gitlink_commit`), resolved lazily by `_cite` for the boxes that need it."""
    root = pathlib.Path(root)
    links: dict[tuple[str, str], list[Link]] = {}
    sources = [(".", root, "HEAD")]
    sources += [(path, root / path, tip) for path, tip in sorted(_submodules(root).items())]
    for key, repo, tip in sources:
        if key != "." and not (repo / ".git").exists():
            continue
        for sha, msg in _trailer_commits(repo, tip):
            for box in PB.parse_plan_box(msg).boxes:
                k = (box.plan.rsplit("/", 1)[-1], box.sig)
                links.setdefault(k, []).append(
                    Link(key, sha, box.clauses, msg, sha if key == "." else "")
                )
    return links


def _cite(root, link):
    if link.repo != "." and not link.cited:
        link.cited = PB.gitlink_commit(root, link.repo, link.sha) or ""
    return link.cited


# ---- the plan text ------------------------------------------------------------------------


def accept_text(text, line_index):
    """The Accept text of the box at `line_index`: what follows `Accept:` on the box line and on its indented continuation lines, raw (backticks kept, unlike the box body `open_boxes` returns)."""
    lines = text.splitlines()
    block = [lines[line_index]]
    for raw in lines[line_index + 1 :]:
        if not raw.strip() or not raw[:1].isspace() or re.match(r"^\s*[-*+]\s+\[", raw):
            break
        block.append(raw)
    return " ".join(raw.split("Accept:", 1)[1].strip() for raw in block if "Accept:" in raw)


def accept_commands(accept):
    """The backticked commands of an Accept text that are followed by `rc 0`, once each, a `<placeholder>` command left out."""
    found = []
    for raw in ACCEPT_RE.findall(accept or ""):
        cmd = " ".join(raw.split())
        if cmd and not PLACEHOLDER_RE.search(cmd) and cmd not in found:
            found.append(cmd)
    return found


def recorded_rc(command, messages):
    """`(rc, where)` of the newest message recording `command` followed by an rc, or (None, "") when none does. `messages` is [(label, text)] newest first."""
    want = " ".join(command.split())
    for label, msg in messages:
        flat = " ".join((msg or "").split())
        start = 0
        while True:
            at = flat.find(want, start)
            if at < 0:
                break
            m = RC_AFTER_RE.match(flat, at + len(want))
            if m:
                return int(m.group(1)), label
            start = at + 1
    return None, ""


# ---- the judgment -------------------------------------------------------------------------


def _live_rows(root):
    """Every row of the live-proof ledger naming a box, VERIFIED or not ([] when absent)."""
    import wl_liveproof as LP

    try:
        raw = (pathlib.Path(root) / LP.LEDGER_REL).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return []
    out = []
    for line in raw.splitlines():
        with contextlib.suppress(ValueError):
            row = json.loads(line)
            if isinstance(row, dict) and row.get("box"):
                out.append(row)
    return out


def _accept_map(accepts):
    """{(plan basename, sig): {command: rc}} from the caller's rows ({plan, sig, command, rc})."""
    out: dict[tuple[str, str], dict[str, int]] = {}
    for row in accepts or ():
        try:
            key = (str(row["plan"]).rsplit("/", 1)[-1], str(row["sig"]))
            out.setdefault(key, {})[" ".join(str(row["command"]).split())] = int(row["rc"])
        except (KeyError, TypeError, ValueError):
            continue
    return out


def _live_receipts(root, rel, sig, landed, ctx):
    """`(good rows, why the others do not count)` of the box's live-proof rows."""
    good, why_not = [], []
    memo, head = ctx["memo"], ctx["head"]
    for r in ctx["live"]:
        if r.get("box") != sig or not PB.same_plan(r.get("plan"), rel):
            continue
        rhead = str(r.get("head") or "")
        if r.get("status") != "VERIFIED":
            why_not.append("row %s is %s" % (r.get("id"), r.get("status") or "unrecorded"))
        elif not _is_ancestor(root, rhead, head, memo):
            why_not.append("row %s head %s is no ancestor of HEAD" % (r.get("id"), rhead[:12]))
        elif not all(_is_ancestor(root, lk.cited, rhead, memo) for lk in landed):
            why_not.append("row %s predates the box's landed code" % r.get("id"))
        else:
            good.append(r)
    return good, why_not


def judge_box(root, rel, text, line_index, sig, body, ctx):
    """One BoxResult: the route and evidence when proven, else the skip reason and what is missing."""
    import wl_liveproof as LP

    base_name = rel.rsplit("/", 1)[-1]
    res = BoxResult(rel, sig, body)
    links = ctx["links"].get((base_name, sig), [])
    landed = [lk for lk in links if _cite(root, lk)]
    cmap = PB.clause_map(root, rel, sig, ctx["progress"])
    state = PB.box_state(root, rel, sig, ctx["progress"])
    covered: set = set()
    for lk in landed:
        covered.update(["all"] if lk.clauses == "all" else lk.clauses)
    proved = {c for c, (st, _r) in state.items() if st == "proved"}
    covered |= {c for c, (st, _r) in state.items() if st in ("landed", "proved")}
    ids = [c["id"] for c in cmap] if cmap else []
    halves = {c["id"]: c.get("half") for c in cmap or []}
    accept = accept_text(text, line_index)
    good, why_not = _live_receipts(root, rel, sig, landed, ctx)
    needs_live = bool(
        LP_BOX_RE.match(body)
        or LIVE_ACCEPT_RE.match(accept)
        or any(halves.get(i) in LIVE_HALVES and i not in proved for i in ids)
    )
    newest = landed[0] if landed else None

    if good:
        open_code = [
            i
            for i in ids
            if halves.get(i) not in LIVE_HALVES and i not in covered and "all" not in covered
        ]
        if open_code:
            res.reason, res.detail = PARTIAL, "code clause(s) %s not landed" % ",".join(open_code)
            return res
        row = good[-1]
        res.route = "live"
        res.evidence = "tick-proven: %s" % LP.evidence(row)
        if newest is not None:
            res.evidence += "; landed commit:%s" % newest.cited[:12]
        res.pointers = _pointers(root, rel, text, sig, landed, "commit:%s" % str(row["head"])[:12])
        return res
    if needs_live:
        res.reason = LIVE_UNVERIFIED
        res.detail = "; ".join(why_not) if why_not else "no live-proof row for the box"
        return res
    if newest is None:
        pending = [lk for lk in links if not lk.cited]
        res.reason = NOTHING_LANDED
        res.detail = (
            "%s@%s carries the trailer and no console commit moves the gitlink to it"
            % (pending[0].repo, pending[0].sha[:8])
            if pending
            else "no commit HEAD reaches carries its Plan-Box trailer"
        )
        return res
    if not ("all" in covered or (ids and set(ids) <= covered)):
        named = sorted(c for c in covered if c != "all")
        res.reason = PARTIAL
        res.detail = "the trailers name %s%s" % (
            ",".join(named) or "nothing",
            "; open %s" % ",".join(i for i in ids if i not in covered) if ids else "",
        )
        return res
    inv = ctx["inv"].get((rel, sig))
    if (
        inv is not None
        and not inv.get("retro")
        and str(inv.get("verdict") or "").strip().lower() == "partial"
        and _is_ancestor(root, newest.cited, str(inv.get("head") or ""), ctx["memo"])
    ):
        # A `partial` verdict taken on the landed code outranks the trailer: the investigator read that code and found the box unfinished (wl_boxaudit `_proof_owed`, finding #2a4ebecd).
        res.reason = PARTIAL
        res.detail = "the investigation row at %s judged it partial on the landed code%s" % (
            str(inv.get("head"))[:12],
            " (owed %s)" % inv.get("owed") if inv.get("owed") else "",
        )
        return res
    commands = accept_commands(accept)
    if not commands:
        res.reason, res.detail = (
            ACCEPT_NEVER,
            "the box names no backticked Accept command with rc 0",
        )
        return res
    given = ctx["accepts"].get((base_name, sig), {})
    messages = [
        (lk.cited[:12] if lk.repo == "." else "%s@%s" % (lk.repo, lk.sha[:8]), lk.message)
        for lk in landed
    ]
    greens = []
    for cmd in commands:
        if cmd in given:
            rc, where = given[cmd], "the caller's run"
        else:
            rc, where = recorded_rc(cmd, messages)
        if rc is None:
            res.reason, res.detail = ACCEPT_NEVER, "`%s` is recorded in no landed message" % cmd
            return res
        if rc != 0:
            res.reason, res.detail = ACCEPT_RED, "`%s` recorded rc %d in %s" % (cmd, rc, where)
            return res
        greens.append(where)
    res.route = "code"
    res.evidence = (
        "tick-proven: commit:%s landed with Plan-Box clauses=all; %d accept command(s) recorded rc 0 in %s"
        % (newest.cited[:12], len(commands), ", ".join(dict.fromkeys(greens)))
    )
    res.pointers = _pointers(root, rel, text, sig, landed, "")
    return res


def _cli():
    """wl_cli bound to its host: importing `worklist` binds it (`wl_cli.bind`), which is how a direct caller reaches the verbs' helpers."""
    importlib.import_module("worklist")
    return importlib.import_module("wl_cli")


def _pointers(root, rel, text, sig, landed, close):
    """The investigation pointers `--apply-ticks` builds (`wl_cli.tick_pointers`): the landed console commits and the first file each changed, every pointer `close` names, the Accept gates, and `plan:<rel>` when fewer than two kinds resolve."""
    picks = [(lk.repo, lk.sha) for lk in landed[:SHOWN_PICKS]]
    return _cli().tick_pointers(root, rel, text, {"sig": sig, "close": close}, picks)


def collect(root, plans=None, accepts=None):
    """[BoxResult] for every open box of every live plan (of `plans` when given), judged."""
    import wl_boxaudit as BA
    import wl_planrec as R

    root = pathlib.Path(root)
    ctx = {
        "links": landed_links(root),
        "progress": PB.read_progress(root),
        "live": _live_rows(root),
        "accepts": _accept_map(accepts),
        "head": _head(root),
        "memo": {},
        "inv": BA.latest_investigations(R.read_investigations(root)),
    }
    seen: set[str] = set()
    out = []
    for rel, _sig, _body in BA.open_plan_boxes(root):
        if rel in seen or (plans and not any(PB.same_plan(rel, p) for p in plans)):
            continue
        seen.add(rel)
        try:
            text = (root / rel).read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        for i, _line, body, sig in R.open_boxes(text):
            out.append(judge_box(root, rel, text, i, sig, body, ctx))
    return out


# ---- the verbs' own write path -------------------------------------------------------------


def _dep_refusal(cli, planrec, root, rel, sig, evidence):
    """`--plan-tick`'s dependency gate: its refusal text, or "" (the gate prints and exits; both are caught here)."""
    err = io.StringIO()
    try:
        with contextlib.redirect_stderr(err):
            cli._plantick_dep_gate(planrec, root, rel, sig, evidence)
    except SystemExit:
        return " ".join(err.getvalue().split())[:400] or "the dependency gate refused"
    return ""


def _try_tick(root, me, res, write):
    """The verbs' checks for one proven box and, with `write`, their writes (investigation row, plan, ledger). A refusal sets `res.reason` to REFUSED. Returns the lessons tuple for `_lessons_resolve`, or None."""
    import wl_planrec as R

    cli = _cli()
    root = pathlib.Path(root)
    latest = R.investigation_for(root, res.plan, res.sig)
    has_row = latest is not None and not latest.get("retro")
    # A `present` row written by this call exempts the tick from the dependency gate, as `--plan-tick --investigate present` does.
    why = _dep_refusal(cli, R, root, res.plan, res.sig, res.evidence) if has_row else ""
    if why:
        res.reason, res.detail = REFUSED, why
        return None
    try:
        inv_row = None
        if not has_row:
            inv_row, _resolved = R.plan_investigate(
                root, res.plan, res.sig, "present", res.pointers, res.evidence, me
            )
        pre = (root / res.plan).read_text(encoding="utf-8", errors="replace")
        text, doc, _note = R.plan_tick(root, res.plan, res.sig, res.evidence, me, inv_row=inv_row)
        lessons = cli.H.tick_resolution(root, res.plan, pre, res.sig, res.evidence)
    except R.RecordError as exc:
        res.reason, res.detail = REFUSED, " ".join(str(exc).split())[:400]
        return None
    if not write:
        return None
    # The order `--plan-tick --write` keeps: the investigation row, the plan, then the ledger.
    if inv_row is not None:
        R.append_investigation(root, inv_row)
    R.write_atomic(root / res.plan, text)
    R.write_atomic(root / R.LEDGER_REL, json.dumps(doc, indent=2) + "\n")
    res.ticked = True
    return lessons


def _snapshot(root, rels):
    out = {}
    for rel in rels:
        try:
            out[rel] = (pathlib.Path(root) / rel).read_bytes()
        except OSError:
            out[rel] = None
    return out


def _pr_task(root):
    """The newest `PR-TASK:` trailer among HEAD's last 50 commits, or ""."""
    rc, out = _git(root, "log", "-50", "--format=%(trailers:key=PR-TASK,valueonly)")
    for line in out.splitlines() if rc == 0 else ():
        if line.strip():
            return line.strip()
    return ""


def commit_message(ticked, pr_task):
    lines = [
        COMMIT_SUBJECT % len(ticked),
        "",
        "Each box below was proven before its tick: a landed Plan-Box clauses=all commit with every Accept command recorded rc 0, or a VERIFIED live-proof row on an ancestor of HEAD. Written by `worklist.py --tick-proven --write` through the --plan-investigate and --plan-tick paths.",
        "",
    ]
    lines += ["- %s (%s): %s" % (b.label, b.route, b.evidence) for b in ticked]
    lines += ["", RELEASE_NOTE]
    if pr_task:
        lines.append("PR-TASK: %s" % pr_task)
    return "\n".join(lines) + "\n"


def _commit(root, paths, message):
    """`git add -- <paths>`, then `git commit -F <msg> -- <paths>`. Returns `(sha, error)`."""
    fd, msg = tempfile.mkstemp(prefix="tick-proven-", suffix=".msg")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(message)
        rc, _ = _git(root, "add", "--", *paths)
        if rc != 0:
            return "", "git add -- %s exited %d" % (" ".join(paths), rc)
        done = subprocess.run(
            ["git", "-C", str(root), "commit", "-q", "-F", msg, "--", *paths],
            capture_output=True,
            text=True,
            errors="replace",
            timeout=GIT_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return "", "git commit failed: %s" % exc
    finally:
        with contextlib.suppress(OSError):
            os.unlink(msg)
    if done.returncode != 0:
        return "", "git commit exited %d: %s" % (
            done.returncode,
            " ".join((done.stderr or done.stdout).split())[-600:],
        )
    return _head(root), ""


def tick_proven(root, me, plans=None, write=False, *, accepts=None, commit=True, pr_task=None):
    """Tick every open box whose evidence already exists. Returns a `Result`.

    `plans`: plan paths or basenames to limit the read to (None: every live plan). `accepts`: rows `{plan, sig, command, rc}` a caller (the batch landing) just ran, read before the landed messages. Without `write` nothing is written, and each box in `Result.tickable` has passed the checks the write makes. With `write` the ticks are written through the verbs' own path, `agent/INDEX.md` is refreshed once, and (with `commit`) every file the run changed is committed in one commit by path, `PR-TASK:` taken from `pr_task` or else the newest one on HEAD.
    """
    import wl_checks as CK
    import wl_planrec as R

    root = pathlib.Path(root)
    boxes = collect(root, plans, accepts)
    result = Result(write, boxes)
    proven = [b for b in boxes if not b.reason]
    if not proven:
        return result
    candidates = sorted(
        {b.plan for b in proven}
        | {
            R.LEDGER_REL,
            "/".join(R.INVESTIGATION_REL),
            R.INDEX_REL,
            QUEUE_REL,
            HINT_RESOLUTIONS_REL,
        }
    )
    before = _snapshot(root, candidates) if write else {}
    cli = _cli()
    for b in proven:
        lessons = _try_tick(root, me, b, write)
        if lessons:
            with contextlib.redirect_stdout(io.StringIO()):
                cli._lessons_resolve(root, me, lessons)
    ticked = [b for b in proven if b.ticked]
    if not ticked:
        return result
    R.refresh_index(root, CK.plan_records, CK.plan_box_census)
    after = _snapshot(root, candidates)
    result.paths = [rel for rel in candidates if after.get(rel) != before.get(rel)]
    if commit and result.paths:
        task = pr_task if pr_task is not None else _pr_task(root)
        result.commit, result.commit_error = _commit(
            root, result.paths, commit_message(ticked, task)
        )
    return result


# ---- the CLI ----------------------------------------------------------------------------------


def render(result, show_all=False):
    """The verb's report: one line per proven box, one per skipped box with what is missing (the `nothing landed` ones only with `show_all`), then the counts and the commit."""
    lines = [
        "tick-proven: %d open box(es) read%s"
        % (len(result.boxes), "" if result.write else " (dry run)")
    ]
    verb = "TICKED" if result.write else "WOULD"
    lines += ["  %-7s %s (%s): %s" % (verb, b.label, b.route, b.evidence) for b in result.tickable]
    lines += [
        "  SKIP    %s: %s -- %s" % (b.label, b.reason, b.detail)
        for b in result.skipped
        if show_all or b.reason != NOTHING_LANDED
    ]
    counts = result.counts()
    lines.append(
        "tick-proven: %d %s; skipped: %s"
        % (
            len(result.tickable),
            "ticked" if result.write else "would tick",
            ", ".join("%d %s" % (counts[r], r) for r in REASONS),
        )
    )
    if result.write:
        if result.commit:
            lines.append("committed %s: %s" % (result.commit[:12], " ".join(result.paths)))
        elif result.commit_error:
            lines.append(
                "NOT COMMITTED (%s); written: %s" % (result.commit_error, " ".join(result.paths))
            )
        else:
            lines.append("nothing ticked, so nothing to commit")
    return "\n".join(lines) + "\n"


def main(argv, me, root):
    """`--tick-proven <me> [--plan <file>]... [--write] [--all]`, the arguments after `<me>`. Returns the exit code: 1 when a write left its files uncommitted. Raises ValueError on a bad argument."""
    plans, write, show_all = [], False, False
    it = iter(argv)
    for arg in it:
        if arg == "--write":
            write = True
        elif arg == "--all":
            show_all = True
        elif arg == "--plan":
            nxt = next(it, None)
            if not nxt:
                raise ValueError("--plan takes a plan file")
            plans.append(nxt)
        else:
            raise ValueError("unknown argument %r" % arg)
    result = tick_proven(root, me, plans or None, write)
    sys.stdout.write(render(result, show_all))
    return 1 if write and result.commit_error else 0
