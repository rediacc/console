"""wl_planbox: the one grammar module of tick tracking (agent/plans/PLAN-tick-tracking.md Design 1, 2 and 5).

Three readers live here and nowhere else, so the land refusal (T2), the lease commit-msg hook (T3), `land --ticks` (T4), report capture (T6) and the progress ledger (T8) cannot disagree about a spelling.

THE API (later boxes import exactly these names):

- `parse_plan_box(message) -> PlanBoxResult`: the `Plan-Box:` trailers of one commit message.
  `result.boxes` is a tuple of `PlanBox(plan, sig, clauses, line)`, where `plan` is a basename (`PLAN-x.md`), `sig` 8 lowercase hex, and `clauses` is the string `"all"` or a tuple of clause ids.
  `result.none_reason` is the reason of a `Plan-Box: none -- <reason>` trailer, or None.
  `result.errors` is a tuple of refusal lines, each naming `GRAMMAR`. `result.missing` is true when the trailer block holds no `Plan-Box:` line at all (its error is `NO_PLAN_BOX`), and `result.ok` is true when there is no error.
- `parse_tick(body) -> list[TickRow]`: the boxes one writer report names. A `TickRow` carries `plan`, `sig`, `state`, `commits` (lease shas), `landed` (`"all"` or clause ids), `owed` ((clause, half) pairs), `close`, `legacy` and `line`.
  The TICK line grammar is `TICK_GRAMMAR`. A body with no line in the TICK grammar's shape falls back to the legacy prose reader (below), whose rows carry `legacy=True`; a grammar-shaped line that fails the grammar yields no row and no fallback.
- `landed_map(root, lease_shas, rev="HEAD", since=None) -> dict | None`: {lease sha, lowercased and stripped: landed full sha}, read from the `(cherry picked from commit <sha>)` line that `git cherry-pick -x` writes. A lease sha with no landed commit is absent from the map; None means git could not answer.

GRAMMAR AND TREE ARE SEPARATE. `parse_plan_box` is grammar only and needs nothing but text. The tree checks are `message_problems(root, message)` and `box_problems`: the plan exists under `agent/plans/` (a `Moved-To:` stub followed), the sig names an OPEN box (`wl_planrec.open_boxes`), and each named clause exists in the box's clause map (the latest `define` row of `agent/ledgers/plan-box-progress.jsonl`; a box with no map takes only `clauses=all`). `land` (T2) and the lease commit-msg hook (T3, through `main`, run as a process) both call `message_problems`, so the two refusals cannot disagree. The tree modules are imported inside those functions, so the grammar readers stay import-light.

THE TRAILER BLOCK ONLY. A `Plan-Box:` line counts only in the message's last paragraph, which is where git keeps trailers and where `cherry-pick -x` appends its line. A commit that DESCRIBES the trailer in its body (T2's own message will) is not read as naming a box. When the last paragraph holds only `-x` lines (git separates them by a blank line from a message that ends in prose), the paragraph before it is read too.

THE LEGACY READER covers the prose TICK blocks of round 1104-1, written before the TICK line existed. Its unit is a REGION: from a line holding the word `TICK` to the next such line. Inside a region, a plan path (`agent/plans/PLAN-x.md`) sets the plan, ``box `<sig8>` `` (with or without the colon and backticks) opens a row, and every 7-to-12-hex token after it, up to the next box, is a lease sha.
A sha token holds at least one digit (an all-letter token such as `deadbeef` or `effaced` is an English word far more often than a sha), and a token glued to `-`, `#`, `.` or `/` (the `lp-decf11520448` row id, a `#sig`) is not a sha. The box's own sig is never its sha. The region rule is what keeps a review id or a PR-TASK id mentioned earlier in the prose out of the row.
The row's state is the word after the sig (`7692f2db partial`, `afa91934 H2 partial`) anywhere in the body, else `unknown`; `owed` is `(("*", "live"),)` when the region names a live half and the state is not `done`, which is all a prose block can honestly say.
"""

from __future__ import annotations

import dataclasses
import json
import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import cast

TRAILER_KEY = "Plan-Box"
GRAMMAR = "Plan-Box: <PLAN-file>.md#<sig8> clauses=<C1,C2,...|all>  or  Plan-Box: none -- <reason, at least 12 characters>"
NO_PLAN_BOX = "no Plan-Box trailer (%s)" % GRAMMAR
NONE_REASON_MIN = 12
TICK_STATES = ("done", "present", "partial", "untouched", "blocked")
HALVES = ("code", "live", "operator")
TICK_GRAMMAR = "TICK <PLAN-file>.md#<sig8> <done|present|partial|untouched|blocked> commits=<lease shas|-> landed=<C1,C2|all|-> owed=<C3:live,C4:operator|->"
PICKED_LINE = "(cherry picked from commit %s)"
PICKED_PREFIX = "(cherry picked from commit "
GIT_TIMEOUT_S = 30

_KEY_RE = re.compile(r"^\s*plan-box\s*:(.*)$", re.IGNORECASE)
_PICKED_RE = re.compile(r"^\(cherry picked from commit ([0-9a-f]{7,40})\)\s*$")
_PLAN_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*\.md$")
_SIG_RE = re.compile(r"^[0-9a-f]{8}$")
_CLAUSE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.]*$")
_NONE_RE = re.compile(r"^none\s+--\s*(.*)$")
# Seven hex is git's default abbreviation (`core.abbrev` can go lower) and this reader's floor, a choice and not git's minimum; four matched many lease shas at once (review 39bfb45b.3).
_HEX_ARG_RE = re.compile(r"^[0-9a-f]{7,40}$")
# A line in the TICK grammar's shape (`TICK <plan>.md#<sig8> ...`) that fails it is a malformed TICK, never legacy prose (review 39bfb45b.1).
_TICK_SHAPE_RE = re.compile(r"^\s*TICK\s+\S+?\.md#[0-9a-f]{8}(?![0-9a-z])")
# The folders a plan path given to `open_box` may name: the live folder and the two terminal ones a stub points into.
PLAN_FOLDERS = ("", "agent/plans", "agent/plans/_done", "agent/plans/_removed")

_TICK_LINE_RE = re.compile(
    r"^\s*TICK\s+(?P<plan>\S+?\.md)#(?P<sig>[0-9a-f]{8})\s+(?P<state>[a-z]+)"
    r"\s+commits=(?P<commits>\S+)\s+landed=(?P<landed>\S+)\s+owed=(?P<owed>\S+)\s*$"
)
_CLOSE_RE = re.compile(r"^\s+close:\s*(.*\S)\s*$")
_LEGACY_ANCHOR_RE = re.compile(r"\bTICK\b")
_LEGACY_PLAN_RE = re.compile(r"(?:agent/plans/(?:_done/|_removed/)?)?(PLAN-[A-Za-z0-9._-]+?\.md)\b")
_LEGACY_BOX_RE = re.compile(r"\bbox\b:?\s*`?([0-9a-f]{8})`?(?![0-9a-z])")
_LEGACY_SHA_RE = re.compile(r"(?<![\w#./-])([0-9a-f]{7,12})(?![\w-])")
_LEGACY_LIVE_RE = re.compile(r"\blive\b", re.IGNORECASE)


@dataclass(frozen=True)
class PlanBox:
    plan: str
    sig: str
    clauses: object  # "all", or a tuple of clause ids
    line: str


@dataclass(frozen=True)
class PlanBoxResult:
    boxes: tuple
    none_reason: str | None
    errors: tuple
    missing: bool

    @property
    def ok(self):
        return not self.errors


@dataclass(frozen=True)
class TickRow:
    plan: str
    sig: str
    state: str
    commits: tuple
    landed: object  # "all", or a tuple of clause ids
    owed: tuple  # ((clause, half), ...)
    close: str | None
    legacy: bool
    line: int


# ---- the Plan-Box trailer -----------------------------------------------------


def trailer_block(message):
    """The lines of the message's trailer paragraph, `-x` lines included."""
    paras: list[list[str]] = []
    cur: list[str] = []
    for raw in (message or "").splitlines():
        if raw.strip():
            cur.append(raw.rstrip())
        elif cur:
            paras.append(cur)
            cur = []
    if cur:
        paras.append(cur)
    if not paras:
        return []
    block = paras[-1]
    if len(paras) > 1 and all(_PICKED_RE.match(x.strip()) for x in block):
        block = paras[-2] + block
    return block


def _parse_value(value, line):
    """(PlanBox | None, none_reason | None, error | None) for one trailer value."""
    v = value.strip()
    m = _NONE_RE.match(v)
    if m:
        reason = m.group(1).strip()
        if len(reason) < NONE_REASON_MIN:
            return (
                None,
                None,
                "Plan-Box none reason shorter than %d characters: %r (%s)"
                % (NONE_REASON_MIN, line, GRAMMAR),
            )
        return None, reason, None
    parts = v.split()
    if len(parts) != 2:
        return (
            None,
            None,
            "malformed Plan-Box trailer, want a box and clauses=: %r (%s)" % (line, GRAMMAR),
        )
    ref, cl = parts
    if ref.count("#") != 1:
        return None, None, "Plan-Box trailer needs exactly one '#': %r (%s)" % (line, GRAMMAR)
    plan, sig = ref.split("#")
    if "/" in plan:
        return (
            None,
            None,
            "Plan-Box plan must be a basename under agent/plans/: %r (%s)" % (line, GRAMMAR),
        )
    if not _PLAN_RE.match(plan):
        return None, None, "Plan-Box plan is not a <PLAN-file>.md name: %r (%s)" % (line, GRAMMAR)
    if not _SIG_RE.match(sig):
        return None, None, "Plan-Box sig is not 8 lowercase hex: %r (%s)" % (line, GRAMMAR)
    if not cl.startswith("clauses="):
        return None, None, "Plan-Box trailer needs clauses=<ids|all>: %r (%s)" % (line, GRAMMAR)
    raw = cl[len("clauses=") :]
    if raw == "all":
        return PlanBox(plan, sig, "all", line), None, None
    ids = raw.split(",")
    if not raw or any(not _CLAUSE_RE.match(i) for i in ids) or "all" in ids:
        return (
            None,
            None,
            "Plan-Box clauses= is not a comma list of clause ids or 'all': %r (%s)"
            % (line, GRAMMAR),
        )
    if len(set(ids)) != len(ids):
        return None, None, "Plan-Box clauses= names a clause twice: %r (%s)" % (line, GRAMMAR)
    return PlanBox(plan, sig, tuple(ids), line), None, None


def parse_plan_box(message):
    """The Plan-Box trailers of one commit message, as a PlanBoxResult (module docstring)."""
    boxes: list[PlanBox] = []
    nones: list[str] = []
    errors: list[str] = []
    seen = 0
    for line in trailer_block(message):
        m = _KEY_RE.match(line)
        if not m:
            continue
        seen += 1
        if not line.startswith(TRAILER_KEY + ": "):
            errors.append(
                "Plan-Box trailer key must be spelled 'Plan-Box: ': %r (%s)" % (line, GRAMMAR)
            )
            continue
        box, reason, err = _parse_value(m.group(1), line)
        if err:
            errors.append(err)
        elif box is not None:
            if any((b.plan, b.sig) == (box.plan, box.sig) for b in boxes):
                errors.append("Plan-Box names %s#%s twice (%s)" % (box.plan, box.sig, GRAMMAR))
            else:
                boxes.append(box)
        else:
            nones.append(reason or "")
    if not seen:
        errors.append(NO_PLAN_BOX)
    if len(nones) > 1:
        errors.append("more than one 'Plan-Box: none' trailer (%s)" % GRAMMAR)
    if nones and boxes:
        errors.append(
            "'Plan-Box: none' beside a box trailer: a commit serves boxes or none (%s)" % GRAMMAR
        )
    return PlanBoxResult(tuple(boxes), nones[0] if nones else None, tuple(errors), not seen)


# ---- the TICK line, and the legacy prose reader ---------------------------------


def _list_field(raw):
    return () if raw == "-" else tuple(x for x in raw.split(",") if x)


def _tick_lines(lines):
    rows: list[TickRow] = []
    for i, raw in enumerate(lines):
        m = _TICK_LINE_RE.match(raw)
        if not m or m.group("state") not in TICK_STATES:
            continue
        plan = m.group("plan").rsplit("/", 1)[-1]
        landed = "all" if m.group("landed") == "all" else _list_field(m.group("landed"))
        owed = []
        for tok in _list_field(m.group("owed")):
            clause, _, half = tok.partition(":")
            # An unknown or missing half is the `?` placeholder, never carried as given (review 39bfb45b.2).
            owed.append((clause, half if half in HALVES else "?"))
        close = None
        if i + 1 < len(lines):
            c = _CLOSE_RE.match(lines[i + 1])
            if c:
                close = c.group(1)
        rows.append(
            TickRow(
                plan,
                m.group("sig"),
                m.group("state"),
                _list_field(m.group("commits")),
                landed,
                tuple(owed),
                close,
                False,
                i + 1,
            )
        )
    return rows


def _legacy_state(body, sig):
    m = re.search(r"\b%s\b(?:\s+[A-Z]+\d+)?\s+(%s)\b" % (sig, "|".join(TICK_STATES)), body)
    return m.group(1) if m else "unknown"


def _legacy(lines, body):
    anchors = [i for i, raw in enumerate(lines) if _LEGACY_ANCHOR_RE.search(raw)]
    order: list[tuple[str, str]] = []
    found: dict[tuple[str, str], dict] = {}
    for n, start in enumerate(anchors):
        end = anchors[n + 1] if n + 1 < len(anchors) else len(lines)
        plan = None
        key = None
        for i in range(start, end):
            raw = lines[i]
            # Every token of the line in reading order: a plan path, a box anchor, or a sha.
            toks = [
                (m.start(), kind, m.group(1))
                for kind, rx in (
                    ("plan", _LEGACY_PLAN_RE),
                    ("box", _LEGACY_BOX_RE),
                    ("sha", _LEGACY_SHA_RE),
                )
                for m in rx.finditer(raw)
            ]
            for _pos, kind, val in sorted(toks):
                if kind == "plan":
                    plan = val
                elif kind == "box":
                    if plan is None:
                        key = None
                        continue
                    key = (plan, val)
                    if key not in found:
                        order.append(key)
                        found[key] = {"commits": [], "line": i + 1, "live": False}
                elif (
                    key is not None
                    and val != key[1]
                    and re.search(r"\d", val)
                    and val not in found[key]["commits"]
                ):
                    found[key]["commits"].append(val)
            if key is not None and _LEGACY_LIVE_RE.search(raw):
                found[key]["live"] = True
    rows = []
    for key in order:
        f = found[key]
        state = _legacy_state(body, key[1])
        owed = (("*", "live"),) if f["live"] and state != "done" else ()
        rows.append(
            TickRow(key[0], key[1], state, tuple(f["commits"]), (), owed, None, True, f["line"])
        )
    return rows


# The FLOOR line, optionally followed by the run's closing line as verify-changed printed it (`FLOOR verify-changed rc=0 verify: OK (bounded: 30 files left to the landing floor)`, or the same in parentheses or after `--`): the bounded and deferred closings are green at rc 0 (operator ruling 2026-12-17, "Uncap in queue, defer huge ones").
_FLOOR_RE = re.compile(
    r"^\s*FLOOR\s+verify-changed\s+rc=(\d+)(?:\s*(?:--|[(\[:])?\s*(verify:[^\n]*?)[)\]]?)?\s*$",
    re.MULTILINE,
)
# A closing line that never reads green, whatever rc the report claims beside it.
_FLOOR_RED_VERDICT_RE = re.compile(
    r"^verify: (?:FAILED|NOT FINISHED|NOTHING RAN|VACUOUS|REFUSED|PARTIAL \(\d+ step\(s\) ran a bounded part)"
)
_RED_FIRST_RE = re.compile(
    r"^\s*RED-FIRST\s+(?:(?P<none>none)\s+--\s+(?P<why>\S.*)|(?P<test>\S+)\s+rc=(?P<rc>\d+)\s+at\s+(?P<sha>[0-9a-f]{7,40}))\s*$",
    re.MULTILINE,
)
_GREEN_RE = re.compile(r"^\s*GREEN\s+rc=0\s+at\s+([0-9a-f]{7,40})\s*$", re.MULTILINE)
_CONTEXT_RE = re.compile(r"^\s*CONTEXT\s+(\d+(?:\.\d+)?)\s*([kK]?)\s*$", re.MULTILINE)
_NEXT_OK_RE = re.compile(r"^\s*NEXT-OK\s+(yes|no)\s*$", re.MULTILINE)


def _red_class(red):
    """`none`, `seen` (the test failed first, rc != 0), `passed` (rc=0: the test never was red) or None."""
    if not red:
        return None
    if red.group("none"):
        return "none"
    return "seen" if int(red.group("rc")) != 0 else "passed"


def parse_floor(body):
    """The verification-floor lines of one writer report (`docs/agent-reference/writer-brief.md`, the report section).

    Returns a dict: `floor_rc` (int or None; a FLOOR line may quote the run's closing line after the rc, and `verify: OK`, `verify: OK (bounded: N files left to the landing floor)` and `verify: OK, N deferred to the batch gate` read as the green rc 0 they are, `floor_verdict`), `red_first` (`"none"`, `"seen"`, `"passed"` for a RED-FIRST at rc=0, or None), `green` (bool), `context` (tokens as an int, or None) and `next_ok` (`"yes"`, `"no"` or None). A template line with a placeholder (`rc=<n>`) matches nothing, so the brief's own example never counts as evidence.
    """
    text = body or ""
    floor = _FLOOR_RE.search(text)
    red = _RED_FIRST_RE.search(text)
    ctx = _CONTEXT_RE.search(text)
    nxt = _NEXT_OK_RE.search(text)
    return {
        "floor_rc": int(floor.group(1)) if floor else None,
        "red_first": _red_class(red),
        "green": bool(_GREEN_RE.search(text)),
        "context": None if not ctx else int(float(ctx.group(1)) * (1000 if ctx.group(2) else 1)),
        "next_ok": nxt.group(1) if nxt else None,
    }


def floor_verdict(body):
    """`(closing line, red)`: the closing line a report's FLOOR line quotes after its rc (None when it quotes none), and whether that line is one that never reads green (FAILED, NOT FINISHED, NOTHING RAN, VACUOUS, REFUSED, the bounded PARTIAL of old). The bounded and deferred OK lines are green."""
    floor = _FLOOR_RE.search(body or "")
    verdict = floor.group(2) if floor else None
    return verdict, bool(verdict and _FLOOR_RED_VERDICT_RE.match(verdict))


def floor_missing(body):
    """The reasons a report's floor evidence is short, else []: FLOOR absent or not rc=0, RED-FIRST absent, a RED-FIRST at rc=0 (`passed`: the test was never red), or a seen RED-FIRST with no `GREEN rc=0 at <sha>`."""
    f = parse_floor(body)
    out = []
    if f["floor_rc"] is None:
        out.append("no `FLOOR verify-changed rc=<n>` line")
    elif f["floor_rc"] != 0:
        out.append("FLOOR verify-changed rc=%d" % f["floor_rc"])
    elif floor_verdict(body)[1]:
        out.append(
            "FLOOR verify-changed rc=0 quotes a red closing line (%s)" % floor_verdict(body)[0]
        )
    if f["red_first"] is None:
        out.append("no `RED-FIRST` line")
    elif f["red_first"] == "passed":
        out.append("RED-FIRST rc=0: the test passed before the change, so it was never red")
    elif f["red_first"] == "seen" and not f["green"]:
        out.append("RED-FIRST seen but no `GREEN rc=0 at <sha>` line")
    return out


def parse_tick(body):
    """The boxes one writer report names: TICK lines, else the legacy prose reader (module docstring).

    A `done` row of a grammar TICK line whose report lacks the floor evidence (`floor_missing`) is read as `partial`, so the pending-tick queue (`queue_ticks`, `--apply-ticks`) never ticks it in full. `present` rows and the legacy prose rows are left as written.
    """
    text = body or ""
    lines = text.splitlines()
    rows = _tick_lines(lines)
    if rows or any(_TICK_SHAPE_RE.match(raw) for raw in lines):
        if rows and floor_missing(text):
            rows = [
                dataclasses.replace(r, state="partial") if r.state == "done" else r for r in rows
            ]
        return rows
    return _legacy(lines, text)


# ---- lease sha -> landed sha ------------------------------------------------------


def landed_map(root, lease_shas, rev="HEAD", since=None):
    """{lease sha: landed full sha} from the `-x` line on `rev` (module docstring).

    A lease sha may be short; it matches the full sha the `-x` line carries by prefix. When one lease sha was picked twice, the newest landed commit wins (git log order). `since` excludes history below it (a merge-base), which only narrows the search.
    """
    wanted = []
    for given in lease_shas or ():
        s = (given or "").strip().lower()
        if _HEX_ARG_RE.match(s) and s not in wanted:
            wanted.append(s)
    if not wanted:
        return {}
    # The PREFIX of the `-x` line, not PICKED_LINE whole: a short lease sha is followed by more hex, never by the closing parenthesis.
    greps = ["--grep=" + PICKED_PREFIX + s for s in wanted]
    narrow = ["--not", since] if since else []
    try:
        done = subprocess.run(
            [
                "git",
                "--no-optional-locks",
                "-C",
                str(root),
                "log",
                "-F",
                *greps,
                "--format=%H%x00%B%x1e",
                rev,
                *narrow,
            ],
            capture_output=True,
            text=True,
            errors="replace",
            timeout=GIT_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if done.returncode != 0:
        return None
    out: dict[str, str] = {}
    lease_of: dict[str, str] = {}
    ambiguous: set[str] = set()
    for rec in done.stdout.split("\x1e"):
        landed, _, msg = rec.strip("\n").partition("\x00")
        if not landed:
            continue
        for line in msg.splitlines():
            m = _PICKED_RE.match(line.strip())
            if not m:
                continue
            for s in wanted:
                if not m.group(1).startswith(s):
                    continue
                # A short sha two DIFFERENT lease commits share names neither; one lease commit picked twice is not ambiguous, and its newest landing wins.
                if s in lease_of and not _same_sha(lease_of[s], m.group(1)):
                    ambiguous.add(s)
                elif s not in out:
                    out[s] = landed.strip()
                    lease_of[s] = m.group(1)
    return {s: v for s, v in out.items() if s not in ambiguous}


def _same_sha(a, b):
    """Whether two hex spellings can name one commit: one is a prefix of the other."""
    return a.startswith(b) or b.startswith(a)


# ---- the tree checks: plan, open box, clause map (T2, T3) -----------------------

PLANS_REL = ("agent", "plans")
PROGRESS_REL = ("agent", "ledgers", "plan-box-progress.jsonl")
STUB_HOPS = 3


def plan_rel_of(plan):
    """`agent/plans/<plan>` for a trailer's basename, the key the investigation ledger uses."""
    return "/".join((*PLANS_REL, plan))


def resolve_plan(root, plan, folder=""):
    """`(rel, text)` of the plan a trailer basename names under `agent/plans/` (under `folder`, a plan folder, when the caller named one), a `Moved-To:` stub followed, or None when no such plan exists. Raises PlanBoxError for a stub chain of more than STUB_HOPS stubs (a chain of exactly STUB_HOPS stubs that ends at a real plan resolves; review 214fe8a1.3: that read as "no plan" though the plan exists).

    A stub target outside `agent/plans/` is no plan: `Moved-To: ../x` or an absolute path would read a file outside the checkout (review 214fe8a1.2)."""
    import posixpath

    import wl_store as S

    rel = posixpath.join(folder, plan) if folder else plan_rel_of(plan)
    # STUB_HOPS stubs are followed, then one more read must land on a real plan.
    for _hop in range(STUB_HOPS + 1):
        rel = posixpath.normpath(rel)
        if rel != "agent/plans" and not rel.startswith("agent/plans/"):
            return None
        path = Path(root, rel)
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            return None
        target = S.stub_target_of_text(text)
        if not target:
            return rel, text
        rel = target.removeprefix("./")
    raise PlanBoxError("%s is a Moved-To chain longer than %d stubs" % (plan, STUB_HOPS))


def progress_path(root):
    return Path(root, *PROGRESS_REL)


def read_progress(root):
    """[row] of `agent/ledgers/plan-box-progress.jsonl`, oldest first, [] when absent. A malformed line is skipped (the investigation ledger's rule)."""
    out: list[dict] = []
    try:
        raw = progress_path(root).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return out
    for raw_line in raw.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        try:
            rec = json.loads(line)
        except ValueError:
            continue
        if isinstance(rec, dict):
            out.append(rec)
    return out


def _progress_lock(path):
    """The flock sidecar in TMPDIR, not beside the tracked ledger (the investigation ledger's reason, `wl_planrec._investigation_lock`)."""
    import hashlib
    import os

    base = os.path.join(os.environ.get("TMPDIR", "/tmp"), "claude-worklist", ".judge")
    os.makedirs(base, exist_ok=True)
    key = hashlib.sha1(str(path).encode("utf-8", "replace")).hexdigest()[:12]
    return os.path.join(base, "plan-box-progress-%s.lock" % key)


def _identity(rec):
    """Every field of a ledger row except `at` and `by`: the same fact written twice is one fact."""
    return json.dumps({k: v for k, v in rec.items() if k not in ("at", "by")}, sort_keys=True)


def append_progress(root, row, dedupe=True):
    """Append ONE row to the progress ledger and return `(row as stored, written)`. A row whose identity (every field but `at` and `by`) equals the latest row of the same kind, box and clause is not appended again; that earlier row is returned with `written=False`. `dedupe=False` (a `note` row: the same status seen again is a new sighting with a new `at`) skips that read. The read and the append sit under one flock. Never commits."""
    import wl_core as C
    import wl_store as S

    path = progress_path(root)
    path.parent.mkdir(parents=True, exist_ok=True)
    rec = dict(row)
    rec.setdefault("at", C.stamp_now())
    same = _identity(rec)
    with open(_progress_lock(path) + ".dedupe", "a") as guard:
        S._flock(guard, getattr(S.fcntl, "LOCK_EX", 2))
        for prior in reversed(read_progress(root) if dedupe else ()):
            if (
                prior.get("kind") == rec.get("kind")
                and prior.get("sig") == rec.get("sig")
                and same_plan(prior.get("plan"), rec.get("plan"))
                and prior.get("clause") == rec.get("clause")
            ):
                if _identity(prior) == same:
                    return prior, False
                break
        S._append_lines(str(path), _progress_lock(path), [rec])
    return rec, True


def same_plan(a, b):
    """Two plan spellings (basename or repo-relative path) name the same plan file."""
    return str(a or "").rsplit("/", 1)[-1] == str(b or "").rsplit("/", 1)[-1]


def clause_map(root, plan, sig, rows=None):
    """The clauses of the LATEST `define` row of a box, as [{id, half, text}], or None when the box has no clause map."""
    rows = read_progress(root) if rows is None else rows
    found = None
    for r in rows:
        if r.get("kind") == "define" and r.get("sig") == sig and same_plan(r.get("plan"), plan):
            found = r
    if found is None:
        return None
    return [c for c in found.get("clauses") or [] if isinstance(c, dict) and c.get("id")]


def open_sigs(text):
    import wl_planrec as R

    return {b[3] for b in R.open_boxes(text)}


def box_problems(root, box, rows=None):
    """Why one parsed `PlanBox` cannot be landed against the tree at `root`, one phrase each ([] when it can)."""
    try:
        resolved = resolve_plan(root, box.plan)
    except PlanBoxError as exc:
        return [str(exc)]
    if resolved is None:
        return ["Plan-Box names %s, which is no plan under agent/plans/" % box.plan]
    rel, text = resolved
    if box.sig not in open_sigs(text):
        return ["Plan-Box names %s#%s, which is no open box of %s" % (box.plan, box.sig, rel)]
    if box.clauses == "all":
        return []
    cmap = clause_map(root, box.plan, box.sig, rows)
    if cmap is None:
        return [
            "Plan-Box names clauses %s of %s#%s, which has no clause map (write clauses=all, or "
            "define the clauses with worklist.py --box-clauses)"
            % (",".join(box.clauses), box.plan, box.sig)
        ]
    known = {c["id"] for c in cmap}
    unknown = [c for c in box.clauses if c not in known]
    if unknown:
        return [
            "Plan-Box names undefined clause(s) %s of %s#%s (defined: %s)"
            % (",".join(unknown), box.plan, box.sig, ",".join(sorted(known)) or "-")
        ]
    return []


def message_problems(root, message):
    """Every refusal of one commit message: the grammar first, then each box against the tree. [] admits it."""
    parsed = parse_plan_box(message)
    if not parsed.ok:
        return list(parsed.errors)
    rows = read_progress(root)
    out = []
    for box in parsed.boxes:
        out += box_problems(root, box, rows)
    return out


# ---- the clause verbs (T8): `--box-clauses` and `--box-progress` ------------------

PROGRESS_STATES = ("landed", "proved", "live-owed")
_SPEC_RE = re.compile(
    r"^\s*(?P<id>[A-Za-z0-9][A-Za-z0-9_.]*)\s+\[(?P<half>[a-z]+)\]\s+(?P<text>\S.*?)\s*$"
)
CLAUSE_SPEC = '"<id> [code|live|operator] <text>", e.g. "C1 [live] baseline read-only"'


class PlanBoxError(ValueError):
    """A clause verb refused; the message says why. The CLI exits 2 on it."""


def open_box(root, plan, selector):
    """`(rel, sig, body)` of the ONE open box `selector` names in `plan` (a basename or a repo-relative path), through `wl_planrec.open_boxes` and `select_box`. Raises PlanBoxError."""
    import wl_planrec as R

    given = str(plan or "").removeprefix(str(root).rstrip("/") + "/")
    folder, _, base = given.removeprefix("./").rpartition("/")
    # Only the basename resolves, so a path is admitted only where a plan lives: `docs/PLAN-fx.md` silently meant agent/plans/PLAN-fx.md (review 52b4512d.1).
    if folder not in PLAN_FOLDERS:
        raise PlanBoxError("%s is no plan under agent/plans/" % plan)
    resolved = resolve_plan(root, base, folder) if _PLAN_RE.match(base) else None
    if resolved is None:
        raise PlanBoxError("%s is no plan under agent/plans/" % plan)
    rel, text = resolved
    try:
        _i, _line, body, sig = R.select_box(R.open_boxes(text), selector)
    except R.RecordError as exc:
        raise PlanBoxError(str(exc)) from exc
    return rel, sig, body


def parse_clause_specs(specs):
    """[{id, half, text}] from `C1 [code] <text>` strings. Raises PlanBoxError on a bad shape, an unknown half, the id `all` or a repeated id."""
    out: list[dict] = []
    for spec in specs:
        m = _SPEC_RE.match(spec or "")
        if not m:
            raise PlanBoxError("a clause is %s, not %r" % (CLAUSE_SPEC, spec))
        if m.group("half") not in HALVES:
            raise PlanBoxError(
                "clause %s names the half %r; a half is one of %s"
                % (m.group("id"), m.group("half"), ", ".join(HALVES))
            )
        if m.group("id") == "all":
            raise PlanBoxError("`all` is the trailer's word for every clause, never a clause id")
        if any(c["id"] == m.group("id") for c in out):
            raise PlanBoxError("clause %s is named twice" % m.group("id"))
        out.append({"id": m.group("id"), "half": m.group("half"), "text": m.group("text")})
    if not out:
        raise PlanBoxError("name at least one clause: %s" % CLAUSE_SPEC)
    return out


def define_row(root, plan, selector, specs, me):
    """The `define` row `--box-clauses` would append. Writes nothing; raises PlanBoxError."""
    rel, sig, _body = open_box(root, plan, selector)
    return {
        "kind": "define",
        "by": me,
        "plan": rel,
        "sig": sig,
        "clauses": parse_clause_specs(specs),
    }


def progress_row(root, plan, selector, clause, state, ref, me):
    """The `progress` row `--box-progress` would append. Writes nothing; raises PlanBoxError."""
    rel, sig, _body = open_box(root, plan, selector)
    if state not in PROGRESS_STATES:
        raise PlanBoxError("state %r is not one of %s" % (state, ", ".join(PROGRESS_STATES)))
    cmap = clause_map(root, rel, sig)
    known = {c["id"] for c in cmap or []}
    if clause != "all" and clause not in known:
        raise PlanBoxError(
            "clause %r is not defined for %s#%s (defined: %s)"
            % (clause, rel, sig, ",".join(sorted(known)) or "none, so only `all`")
        )
    if not str(ref or "").strip():
        raise PlanBoxError(
            "a progress row needs a ref: a landed sha, a live-proof row id or a note"
        )
    return {
        "kind": "progress",
        "by": me,
        "plan": rel,
        "sig": sig,
        "clause": clause,
        "state": state,
        "ref": str(ref).strip(),
    }


# ---- the trigger verb (PLAN-box-lease-binding.md D6): `--box-trigger` -------------------

TRIGGER_STATES = ("fired", "not-fired")


def trigger_row(root, plan, selector, state, pointers, note, me):
    """The `trigger` row `--box-trigger` would append for one OPEN box that carries a `Trigger:` sub-line. `pointers` are `<kind>:<token>` strings (the deciding box's tick, a file line), each resolved. Writes nothing; raises PlanBoxError."""
    import wl_plandeps as D
    import wl_planrec as R

    rel, sig, _body = open_box(root, plan, selector)
    if state not in TRIGGER_STATES:
        raise PlanBoxError("state %r is not one of %s" % (state, ", ".join(TRIGGER_STATES)))
    folder, _, base = rel.rpartition("/")
    text = resolve_plan(root, base, folder)
    line = next((i for i, _l, _b, s in R.open_boxes(text[1]) if s == sig), None) if text else None
    if line is None or not D.box_trigger(D.box_block(text[1], line)):
        raise PlanBoxError(
            "%s#%s has no `Trigger:` sub-line, so there is no condition to record" % (rel, sig)
        )
    if not _one(note):
        raise PlanBoxError("a trigger row needs a note: what was read to decide it")
    try:
        parsed = R.parse_pointers(pointers)
        resolved = R.resolve_pointers(root, parsed)
    except R.RecordError as exc:
        raise PlanBoxError(str(exc)) from exc
    if not parsed:
        raise PlanBoxError("name a pointer: the deciding box's tick or a file line")
    if not all(ok for _k, ok, _d in resolved):
        raise PlanBoxError("a pointer does not resolve:\n%s" % R.render_resolution(resolved))
    return {
        "kind": "trigger",
        "by": me,
        "plan": rel,
        "sig": sig,
        "state": state,
        "ref": " ".join("%s:%s" % (k, t) for k, t in parsed),
        "note": _one(note, NOTE_TEXT_MAX),
    }


def newest_triggers(rows):
    """{(plan basename, sig): the newest `trigger` row of that box} (the ledger is append-only, so the last row wins)."""
    out = {}
    for r in rows or ():
        if r.get("kind") == "trigger" and r.get("sig"):
            out[(str(r.get("plan") or "").rsplit("/", 1)[-1], r.get("sig"))] = r
    return out


def box_state(root, plan, sig, rows=None):
    """{clause: (state, ref)} of the latest progress row per clause of one box."""
    rows = read_progress(root) if rows is None else rows
    out = {}
    for r in rows:
        if r.get("kind") == "progress" and r.get("sig") == sig and same_plan(r.get("plan"), plan):
            out[r.get("clause")] = (r.get("state"), r.get("ref"))
    return out


def listing(root, kind):
    """The bare-`<me>` listing of `--box-clauses` (kind `define`) or `--box-progress` (kind `progress`)."""
    rows = [r for r in read_progress(root) if r.get("kind") == kind]
    if kind == "define":
        latest = {}
        for r in rows:
            latest[(str(r.get("plan")).rsplit("/", 1)[-1], r.get("sig"))] = r
        out = ["clause maps: %d box(es) in %s" % (len(latest), "/".join(PROGRESS_REL))]
        for (plan, sig), r in sorted(latest.items()):
            out.append(
                "  %s#%s  %s"
                % (
                    plan,
                    sig,
                    " ".join(
                        "%s[%s]" % (c.get("id"), c.get("half")) for c in r.get("clauses") or []
                    ),
                )
            )
        return "\n".join(out) + "\n"
    out = ["box progress: %d row(s) in %s" % (len(rows), "/".join(PROGRESS_REL))]
    for r in rows[-40:]:
        out.append(
            "  %s#%s %s %s %s"
            % (
                str(r.get("plan")).rsplit("/", 1)[-1],
                r.get("sig"),
                r.get("clause"),
                r.get("state"),
                str(r.get("ref"))[:40],
            )
        )
    return "\n".join(out) + "\n"


# ---- the per-box status notes: `--box-note` (operator ruling 2026-12-08) ----------
#
# WHY. A proof cycle takes hours and a context compacts, so a later session forgot why a box was partial, blocked or not run: the reasons lived only in runner reports under /tmp. A `note` row of this ledger keeps one box's newest status (state, reason, unblocker, next step, evidence) where every box picker reads it: the writer-round survey (`wl_survey.apply_notes`), `--plan-boxes` and `/r-unblock` (`scripts/dev/unblock_facts.py`).
#
# THE HOLD. A note whose unblocker is a lease, an item or a box holds its box while that unblocker has not moved since the note's `at` (`note_wait`), so runners stop retrying it blind; a `time:` unblocker or a `retry_after` in the future holds it too, and one in the past releases it. A `target:` unblocker holds while that target is closed or its access is unknown (`target_open`). `push`, `operator` and free text hold nothing: no reader can see them move.
#
# A `blocked` NOTE NAMES WHAT A READER CAN CHECK (operator order 2026-12-23). On 2026-12-22 a runner left 22 boxes `blocked` on "needs a machine or repo on hostinger" while hostinger had been open for weeks, and no reader could check that text again, so the boxes stood for a day. `note_row` refuses free text on `blocked`; the importer lowers such a row to `not-run` and names it. The other states keep free text, and rows written before the rule are read as they stand.

NOTE_STATES = ("partial", "blocked", "not-run", "failed", "done-pending-tick")
NOTE_TEXT_MAX = 300
NOTE_EVIDENCE_MAX = 400
NOTE_UNBLOCKER_KINDS = ("lease", "item", "box", "time", "target")
NOTE_TARGETS = ("bench", "hostinger", "vm", "prod")
# `tiers.live.access.<name>.open` of this map says whether a target may be used (`target_open`).
TARGETS_REL = (".ci", "config", "proof-tiers.json")
NOTE_UNBLOCKER_WORDS = ("push", "operator")
NOTE_GRAMMAR = (
    "worklist.py --box-note <me> <plan> <sig> <%s> --reason '...' [--unblocker "
    "lease:<id>|item:<id>|box:<PLAN-x.md>#<sig8>|target:<%s>|push|operator|time:<ISO8601Z>|"
    "<free text, never with blocked>] "
    "[--next '...'] [--evidence '...'] [--retry-after <ISO8601Z>] [--dry-run]"
    % ("|".join(NOTE_STATES), "|".join(NOTE_TARGETS))
)
# The refusal of `blocked` with free text: the second line is the command to type instead.
NOTE_BLOCKED_TEXT = (
    "`blocked` with the free-text unblocker %r is refused: no reader can check it again.\n"
    "Type instead: worklist.py --box-note %s %s %s not-run --reason '...' --unblocker %s\n"
    "`blocked` takes target:<%s>, lease:<id>, item:<id>, box:<PLAN-x.md>#<sig8>, "
    "time:<ISO8601Z>, push or operator. For a wait none of these names, `not-run`, `partial` "
    "and `failed` take free text."
)
_UNBLOCKER_RE = re.compile(r"^(?P<kind>lease|item|box|time|target):(?P<ref>\S+)$")
_TARGET_WORD_RE = re.compile(
    r"\b(?:(bench)|(hostinger)|(vm)s?\b|(prod)(?:uction)?\b)", re.IGNORECASE
)
_UNBLOCKER_BOX_RE = re.compile(r"^(?P<plan>PLAN-[A-Za-z0-9._-]+\.md)#(?P<sig>[0-9a-f]{8})$")
_ITEM_ID_RE = re.compile(r"^#?[0-9a-f]{4,16}$")
_LEASE_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
# A TICK state of a runner evidence file -> the note state the importer writes.
TICK_NOTE_STATE = {
    "done": "done-pending-tick",
    "present": "done-pending-tick",
    "partial": "partial",
    "untouched": "not-run",
    "blocked": "blocked",
}
_EVIDENCE_LINE_RE = re.compile(
    r"^\s+(?P<key>evidence|not run|close|next|unblocker):\s*(?P<text>.*\S)\s*$"
)


def _one(text, limit=NOTE_TEXT_MAX):
    one = " ".join(str(text or "").split())
    return one if len(one) <= limit else one[: limit - 3] + "..."


def _stamp_or_raise(value, what):
    import wl_core as C

    if C.parse_stamp(value) is None:
        raise PlanBoxError("%s %r is no ISO8601Z stamp (YYYY-MM-DDTHH:MM[:SS]Z)" % (what, value))
    return value


def parse_unblocker(value):
    """`(kind, ref)` of an unblocker: kind one of NOTE_UNBLOCKER_KINDS, `push`, `operator`, `text` for free text, or "" for none. Raises PlanBoxError on a malformed structured pointer."""
    v = _one(value, NOTE_TEXT_MAX)
    if not v:
        return "", ""
    if v in NOTE_UNBLOCKER_WORDS:
        return v, ""
    m = _UNBLOCKER_RE.match(v)
    if not m:
        if re.match(r"^(?:lease|item|box|time|target):", v):
            raise PlanBoxError("unblocker %r: %s" % (v, NOTE_GRAMMAR))
        return "text", v
    kind, ref = m.group("kind"), m.group("ref")
    if kind == "box" and not _UNBLOCKER_BOX_RE.match(ref.rsplit("/", 1)[-1]):
        raise PlanBoxError("unblocker %r: a box is box:<PLAN-x.md>#<sig8>" % v)
    if kind == "item" and not _ITEM_ID_RE.match(ref):
        raise PlanBoxError("unblocker %r: an item is item:<hex id>" % v)
    if kind == "lease" and not _LEASE_ID_RE.match(ref):
        raise PlanBoxError("unblocker %r: a lease is lease:<id>" % v)
    if kind == "time":
        _stamp_or_raise(ref, "unblocker time")
    if kind == "target" and ref not in NOTE_TARGETS:
        raise PlanBoxError("unblocker %r: a target is target:<%s>" % (v, "|".join(NOTE_TARGETS)))
    return kind, ref


def target_open(root, name):
    """`(open, why)` of one live target, read from `tiers.live.access.<name>.open` of TARGETS_REL: True or False as stated, True when the target has no `access` entry, None (unknown) when the map does not read or an entry on the way has the wrong type."""
    where = "/".join(TARGETS_REL)
    try:
        node = json.loads(Path(root, *TARGETS_REL).read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        return None, "access of target %s is unknown: %s does not read (%s)" % (
            name,
            where,
            type(exc).__name__,
        )
    for key in ("tiers", "live", "access", name):
        if not isinstance(node, dict):
            break
        if key not in node:
            return True, "target %s is open (no access entry)" % name
        node = node[key]
    state = node.get("open") if isinstance(node, dict) else None
    if not isinstance(state, bool):
        return None, "access of target %s is unknown: its entry in %s is malformed" % (name, where)
    return state, "target %s is %s" % (name, "open" if state else "closed")


def _target_of_text(text):
    """The `target:` pointer a free-text unblocker means: the one target it names, else the choice of all."""
    names = {m.group(m.lastindex or 0).lower() for m in _TARGET_WORD_RE.finditer(text)}
    return "target:%s" % (names.pop() if len(names) == 1 else "<%s>" % "|".join(NOTE_TARGETS))


def note_row(
    root,
    plan,
    selector,
    state,
    reason,
    me,
    *,
    unblocker="",
    next_step="",
    evidence="",
    retry_after="",
):
    """The `note` row `--box-note` would append for one OPEN box. Writes nothing; raises PlanBoxError on a done or unknown sig, an unknown state, an empty reason, a malformed unblocker, a free-text unblocker on `blocked` or a bad stamp. `at` is stamped by `append_progress` from the clock."""
    rel, sig, _body = open_box(root, plan, selector)
    if state not in NOTE_STATES:
        raise PlanBoxError("state %r is not one of %s" % (state, ", ".join(NOTE_STATES)))
    why = _one(reason)
    if not why:
        raise PlanBoxError(
            "a note needs --reason: one line saying why the box stands where it does"
        )
    kind, ref = parse_unblocker(unblocker)
    if state == "blocked" and kind == "text":
        raise PlanBoxError(
            NOTE_BLOCKED_TEXT
            % (
                ref,
                me,
                rel.rsplit("/", 1)[-1],
                sig,
                _target_of_text(ref),
                "|".join(NOTE_TARGETS),
            )
        )
    row = {"kind": "note", "by": me, "plan": rel, "sig": sig, "state": state, "reason": why}
    for key, val, limit in (
        ("unblocker", unblocker, NOTE_TEXT_MAX),
        ("next", next_step, NOTE_TEXT_MAX),
        ("evidence", evidence, NOTE_EVIDENCE_MAX),
    ):
        if _one(val):
            row[key] = _one(val, limit)
    if str(retry_after or "").strip():
        row["retry_after"] = _stamp_or_raise(str(retry_after).strip(), "--retry-after")
    return row


def newest_notes(rows):
    """{(plan basename, sig): the newest `note` row of that box} (the ledger is append-only, so the last row wins)."""
    out = {}
    for r in rows or ():
        if r.get("kind") == "note" and r.get("sig"):
            out[(str(r.get("plan") or "").rsplit("/", 1)[-1], r.get("sig"))] = r
    return out


def _epoch(stamp):
    import wl_core as C

    dt = C.parse_stamp(str(stamp or ""))
    return dt.timestamp() if dt is not None else None


def default_lease_tip(root):
    """A reader `lease_id -> commit epoch of the lease tree's HEAD`, None when the lease tree is gone. The lease trees live under the MAIN checkout's `.claude/worktrees/`, found through git's common dir so a reader running inside a lease sees them too."""
    base = Path(root)
    try:
        common = subprocess.run(
            ["git", "-C", str(root), "rev-parse", "--path-format=absolute", "--git-common-dir"],
            capture_output=True,
            text=True,
            timeout=GIT_TIMEOUT_S,
            check=False,
        ).stdout.strip()
        if common:
            base = Path(common).parent
    except (OSError, subprocess.SubprocessError):
        pass

    def tip(lease_id):
        tree = base / ".claude" / "worktrees" / lease_id
        if not (tree / ".git").exists():
            return None
        try:
            out = subprocess.run(
                ["git", "-C", str(tree), "log", "-1", "--format=%ct", "HEAD"],
                capture_output=True,
                text=True,
                timeout=GIT_TIMEOUT_S,
                check=False,
            ).stdout.strip()
            return float(out) if out else None
        except (OSError, subprocess.SubprocessError, ValueError):
            return None

    return tip


def note_wait(root, note, *, now, items=None, rows=None, lease_tip=None, open_sigs_of=None):
    """`(status, why)` of one note at `now` (a datetime): `waiting` while its unblocker has not moved since the note (the box is held), `moved` once it has, once its `time:`/`retry_after` passed or while its `target:` is open, `free` when nothing a reader can watch holds it (no unblocker, `push`, `operator`, free text, or the state `done-pending-tick`).

    `items` are the worklist records (an item that is absent, closed or updated after the note moved); `rows` the ledger rows (a `box:` unblocker moved once it is ticked or a newer progress or note row names it); `lease_tip` a reader `lease_id -> commit epoch or None` (None: `default_lease_tip(root)`; a lease moved once its tree is gone or its HEAD is newer than the note); `open_sigs_of` a reader `plan basename -> set of open sigs or None` (None reads the plan)."""
    at = _epoch(note.get("at")) or 0.0
    t_now = now.timestamp()
    if note.get("state") == "done-pending-tick":
        return "free", "done, the tick is owed"
    retry = _epoch(note.get("retry_after"))
    if retry is not None and retry <= t_now:
        return "moved", "retry_after %s passed" % note.get("retry_after")
    try:
        kind, ref = parse_unblocker(note.get("unblocker"))
    except PlanBoxError:
        kind, ref = "text", str(note.get("unblocker"))
    status, why = "free", kind or "no unblocker"
    if kind == "time":
        when = _epoch(ref) or 0.0
        status, why = (
            ("moved", "time %s passed" % ref) if when <= t_now else ("waiting", "until %s" % ref)
        )
    elif kind == "target":
        is_open, why = target_open(root, ref)
        status = "moved" if is_open else "waiting"
    elif kind == "lease":
        tip = (lease_tip or default_lease_tip(root))(ref)
        if tip is None:
            status, why = "moved", "lease %s is gone (landed or collected)" % ref
        elif tip > at:
            status, why = "moved", "lease %s committed after the note" % ref
        else:
            status, why = "waiting", "lease %s has not moved" % ref
    elif kind == "item":
        want = ref.lstrip("#")
        rec = next((r for r in items or () if str(r.get("id") or "") == want), None)
        if rec is None:
            status, why = "moved", "item #%s is no open item" % want
        elif rec.get("state") not in (" ", ">", "?"):
            status, why = "moved", "item #%s is closed" % want
        elif (_epoch(rec.get("upd")) or 0.0) > at:
            status, why = "moved", "item #%s was updated after the note" % want
        else:
            status, why = "waiting", "item #%s has not moved" % want
    elif kind == "box":
        m = _UNBLOCKER_BOX_RE.match(ref.rsplit("/", 1)[-1])
        m = cast("re.Match[str]", m)
        plan, sig = m.group("plan"), m.group("sig")
        if open_sigs_of is not None:
            sigs = open_sigs_of(plan)
        else:
            try:
                resolved = resolve_plan(root, plan)
            except PlanBoxError:
                resolved = None
            sigs = open_sigs(resolved[1]) if resolved else None
        newer = [
            r
            for r in (read_progress(root) if rows is None else rows)
            if r.get("sig") == sig
            and same_plan(r.get("plan"), plan)
            and r.get("kind") in ("progress", "note")
            and (_epoch(r.get("at")) or 0.0) > at
        ]
        if not sigs or sig not in sigs:
            status, why = "moved", "box %s#%s is no open box" % (plan, sig)
        elif newer:
            status, why = (
                "moved",
                "box %s#%s has a newer %s row" % (plan, sig, newer[-1].get("kind")),
            )
        else:
            status, why = "waiting", "box %s#%s has not moved" % (plan, sig)
    if status != "moved" and retry is not None:
        return "waiting", "retry after %s" % note.get("retry_after")
    return status, why


def note_age(note, now):
    at = _epoch(note.get("at"))
    if at is None:
        return "?"
    mins = max(0, int((now.timestamp() - at) // 60))
    return "%dm" % mins if mins < 120 else "%dh" % (mins // 60)


def note_line(note, now, wait=None):
    """One line of a note for a table cell or a listing: `note <age> <state>: <reason> [unblocker <u>, <status>] next: <next>`."""
    parts = [
        "note %s %s: %s" % (note_age(note, now), note.get("state"), _one(note.get("reason"), 160))
    ]
    if note.get("unblocker") or wait:
        status = ""
        if wait:
            status = wait[0] if wait[0] == "free" else "%s: %s" % wait
        tail = [x for x in (note.get("unblocker"), status) if x]
        parts.append("[unblocker %s]" % ", ".join(tail))
    if note.get("retry_after"):
        parts.append("retry_after %s" % note["retry_after"])
    if note.get("next"):
        parts.append("next: %s" % _one(note["next"], 120))
    return " ".join(parts)


def _owed_unblocker(owed):
    if owed in ("-", ""):
        return ""
    if owed in ("post-push", "push", "ci"):
        return "push" if owed != "ci" else "owed:ci"
    if owed == "operator":
        return "operator"
    return "owed:%s" % owed


def parse_evidence_notes(text):
    """The note fields a runner evidence file's TICK lines carry: one dict per TICK line in the TICK grammar, `{plan, sig, state, reason, unblocker, next, evidence, line}`. The TICK state maps through TICK_NOTE_STATE; the reason is the `not run:` line, else the `evidence:` line; the unblocker is an `unblocker:` line, else the `owed=` value (`post-push` -> push, `operator` -> operator, anything else free text); `next` is the `close:` (or `next:`) line."""
    lines = (text or "").splitlines()
    out = []
    for i, raw in enumerate(lines):
        m = _TICK_LINE_RE.match(raw)
        if not m or m.group("state") not in TICK_NOTE_STATE:
            continue
        got: dict[str, str] = {}
        for nxt in lines[i + 1 :]:
            e = _EVIDENCE_LINE_RE.match(nxt)
            if not e:
                break
            got.setdefault(e.group("key"), e.group("text"))
        reason = (
            got.get("not run")
            or got.get("evidence")
            or "TICK %s without a reason line" % m.group("state")
        )
        out.append(
            {
                "plan": m.group("plan").rsplit("/", 1)[-1],
                "sig": m.group("sig"),
                "state": TICK_NOTE_STATE[m.group("state")],
                "reason": _one(reason),
                "unblocker": _one(got.get("unblocker")) or _owed_unblocker(m.group("owed")),
                "next": _one(got.get("close") or got.get("next")),
                "evidence": _one(got.get("evidence"), NOTE_EVIDENCE_MAX),
                "line": i + 1,
            }
        )
    return out


def import_notes(root, text, me, write=True):
    """`(written rows, skipped [(line, plan#sig, why)], lowered [(line, plan#sig, unblocker)])` of an evidence file's TICK lines turned into `note` rows through `note_row` (a done or unknown box is skipped and named). A `blocked` line whose unblocker is free text is written as `not-run` and listed in `lowered`. With `write=False` nothing is appended and the would-be rows are returned."""
    rows, skipped, lowered = [], [], []
    for n in parse_evidence_notes(text):
        box = "%s#%s" % (n["plan"], n["sig"])
        try:
            lower = n["state"] == "blocked" and parse_unblocker(n["unblocker"])[0] == "text"
            row = note_row(
                root,
                n["plan"],
                n["sig"],
                "not-run" if lower else n["state"],
                n["reason"],
                me,
                unblocker=n["unblocker"],
                next_step=n["next"],
                evidence=n["evidence"],
            )
        except PlanBoxError as exc:
            why = (str(exc).splitlines() or [""])[0]
            skipped.append((n["line"], box, why))
            continue
        if lower:
            lowered.append((n["line"], box, n["unblocker"]))
        rows.append(append_progress(root, row, dedupe=False)[0] if write else row)
    return rows, skipped, lowered


# ---- the pending-tick queue: SubagentStop writes, `--apply-ticks` reads ----------
#
# THE GAP THIS CLOSES (operator 2026-11-24): a writer's report names its boxes in TICK lines, and nothing turned those lines into ticks; the lead re-read each report and retyped `--plan-investigate`/`--plan-tick`. The SubagentStop hook now queues each `present`/`done` TICK row here, and `worklist.py --apply-ticks` runs the two verbs per READY row.
#
# THE HOOK NEVER TICKS. `--plan-tick` rewrites the plan, the box ledger and the index with no lock, and two sub-agents finishing together would race it; the lead runs the verb, one process at a time.
#
# APPEND-ONLY, NO LOCK, NO REWRITE. One `os.write` of one line under PIPE_BUF on an O_APPEND handle is atomic (wl_report's argument), so a queue row and an `applied` row never tear. Removing an applied row would mean a read-filter-rewrite, and a SubagentStop append landing between the read and the rename would vanish; an `applied` event folded at read time cannot lose one.
PENDING_TICK_STATES = ("present", "done")
PENDING_LINE_MAX = 1024
PENDING_CLOSE_MAX = 300
PENDING_STATE_REL = (".claude", "hooks", "context", "state")


def pending_path(root, me8):
    """`<root>/.claude/hooks/context/state/<me8>-pending-ticks.jsonl` (gitignored), the lead session's queue."""
    return Path(root, *PENDING_STATE_REL, "%s-pending-ticks.jsonl" % str(me8 or "")[:8])


def _pending_key(agent, row):
    raw = "\x00".join(
        (str(agent or ""), row.plan, row.sig, row.state, ",".join(row.commits), row.close or "")
    )
    import hashlib

    return hashlib.sha1(raw.encode("utf-8")).hexdigest()[:16]


def _append_json_line(path, obj):
    """One line, one `os.write`, O_APPEND. Shrinks `close` rather than dropping a field when the line would pass PENDING_LINE_MAX."""
    import os

    for _ in range(4):
        data = (json.dumps(obj, separators=(",", ":"), ensure_ascii=False) + "\n").encode("utf-8")
        if len(data) <= PENDING_LINE_MAX:
            break
        obj = dict(
            obj, close=str(obj.get("close") or "")[: max(0, len(obj.get("close") or "") // 2)]
        )
    else:
        raise ValueError("pending-tick line %d bytes exceeds %d" % (len(data), PENDING_LINE_MAX))
    path.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(
        str(path), os.O_WRONLY | os.O_CREAT | os.O_APPEND | getattr(os, "O_BINARY", 0), 0o644
    )
    try:
        os.write(fd, data)
    finally:
        os.close(fd)


def queueable(rows):
    """The TICK rows a SubagentStop queues: grammar rows (never the legacy prose reader, whose state is a guess) in a closing state with nothing owed."""
    return [r for r in rows if not r.legacy and r.state in PENDING_TICK_STATES and not r.owed]


def queue_ticks(root, me8, agent, rows, at):
    """Append one `tick` row per queueable TICK row; returns the rows written. A row whose key is already queued (the same report seen twice) is not appended again."""
    path = pending_path(root, me8)
    have = {r.get("key") for r in read_pending(path)}
    wrote = []
    for row in queueable(rows):
        key = _pending_key(agent, row)
        if key in have:
            continue
        obj = {
            "ev": "tick",
            "key": key,
            "at": at,
            "agent": str(agent or "")[:64],
            "plan": row.plan,
            "sig": row.sig,
            "state": row.state,
            "commits": list(row.commits)[:12],
            "landed": row.landed if row.landed == "all" else list(row.landed),
            "close": (row.close or "")[:PENDING_CLOSE_MAX],
        }
        _append_json_line(path, obj)
        have.add(key)
        wrote.append(obj)
    return wrote


def mark_applied(root, me8, key, outcome, at):
    """Append the `applied` event that retires one queued row. `outcome` is `ticked` or `closed` (the box was no longer open)."""
    _append_json_line(
        pending_path(root, me8), {"ev": "applied", "key": key, "outcome": outcome, "at": at}
    )


def read_pending(path):
    """Every parseable row of the queue file, in order; [] when it does not exist. A torn or foreign line is skipped."""
    try:
        text = Path(path).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return []
    out = []
    for line in text.splitlines():
        try:
            obj = json.loads(line)
        except ValueError:
            continue
        if isinstance(obj, dict) and obj.get("key"):
            out.append(obj)
    return out


def pending_rows(root, me8):
    """The queued `tick` rows no `applied` event has retired, oldest first."""
    rows = read_pending(pending_path(root, me8))
    done = {r["key"] for r in rows if r.get("ev") == "applied"}
    seen, out = set(), []
    for r in rows:
        if r.get("ev") == "tick" and r["key"] not in done and r["key"] not in seen:
            seen.add(r["key"])
            out.append(r)
    return out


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
        return None
    return done


def _repos(root):
    """`[(key, path)]`: the console first, then every submodule checkout under `private/`, the trees a lease commit can live in."""
    out = [(".", Path(root))]
    priv = Path(root, "private")
    try:
        subs = sorted(p for p in priv.iterdir() if (p / ".git").exists())
    except OSError:
        subs = []
    out += [("private/%s" % p.name, p) for p in subs]
    return out


def landing_of(root, sha):
    """`sha` is a bare sha, or `<repo>:<sha>` (`private/account:40e87cfd`, `account:40e87cfd`) to ask the one repository the prefix names.

    `(key, landed sha)` when lease commit `sha` is reachable from HEAD in the console or a submodule (itself an ancestor, or named by a `-x` line), `(key, None)` when its repo knows it but HEAD holds no landing, `(None, None)` when no repo knows it, and `("?", None)` when git could not answer."""
    s = (sha or "").strip().lower()
    # A writer may cite `<repo>:<sha>` (`private/account:40e87cfd`, or `account:40e87cfd`): the prefix names the one repository to ask.
    only = None
    if ":" in s:
        only, _sep, s = s.rpartition(":")
        only = only.strip("/")
    if not _HEX_ARG_RE.match(s):
        return None, None
    for key, path in _repos(root):
        if only is not None and only not in (key, key.rpartition("/")[2]):
            continue
        known = _git(path, "rev-parse", "--verify", "--quiet", s + "^{commit}")
        if known is None:
            return "?", None
        if known.returncode != 0:
            continue
        full = known.stdout.strip()
        anc = _git(path, "merge-base", "--is-ancestor", full, "HEAD")
        if anc is None:
            return "?", None
        if anc.returncode == 0:
            return key, full
        mapping = landed_map(path, [s], rev="HEAD")
        if mapping is None:
            return "?", None
        return key, mapping.get(s)
    return None, None


GITLINK_SCAN_MAX = 200


def gitlink_commit(root, key, sha):
    """The console commit that first moved submodule `key`'s gitlink to a commit holding `sha` (full sha), or None when no commit HEAD reaches does.

    A SUBMODULE SHA IS NEVER A CITATION. check:ci-plan-citations resolves every object token in the console repo alone, so a note naming `private/account`'s landed sha reds the plan it is written into (2026-12-02: `--apply-ticks --write` refused all 8 submodule rows). The console commit that bumped the gitlink is what a plan cites. The walk is newest first over the commits that touched the gitlink and stops at the first whose gitlink no longer holds `sha`, so the answer is the earliest bump of the newest run that holds it, read in at most GITLINK_SCAN_MAX steps.
    """
    if key in (".", "", None) or not _HEX_ARG_RE.match((sha or "").strip().lower()):
        return None
    log = _git(root, "log", "--format=%H", "-n", str(GITLINK_SCAN_MAX), "HEAD", "--", key)
    if log is None or log.returncode != 0:
        return None
    sub = Path(root, key)
    found = None
    for commit in log.stdout.split():
        tree = _git(root, "ls-tree", commit, "--", key)
        parts = (tree.stdout.split() if tree is not None and tree.returncode == 0 else []) or [""]
        if len(parts) < 3 or parts[1] != "commit":
            break
        anc = _git(sub, "merge-base", "--is-ancestor", sha, parts[2])
        if anc is None or anc.returncode != 0:
            break
        found = commit
    return found


def box_open(root, plan, sig):
    """True when `sig` is still an open box of `plan`, False when the plan resolves and holds no such open box, None when the plan does not resolve."""
    import wl_planrec as R

    try:
        resolved = resolve_plan(root, plan)
    except PlanBoxError:
        return None
    if resolved is None:
        return None
    return any(b[3] == sig for b in R.open_boxes(resolved[1]))


def readiness(root, row):
    """`(verdict, detail, picks)` for one queued row. Verdicts: `ready` (every commit landed, or none was named), `waiting` (a commit is not landed yet, or landed in a submodule whose gitlink no console commit has moved to it, see `gitlink_commit`), `closed` (the box is no longer open), `refused` (the plan or a commit cannot be found), `owed` (the newest investigation row is not `present`, see `investigation_hold`: the row stays queued until the owed work lands, and the Stop check does not count it). `picks` is `[(key, landed sha)]` for a ready row."""
    is_open = box_open(root, row.get("plan"), row.get("sig"))
    if is_open is None:
        return "refused", "plan %s does not resolve under agent/plans/" % row.get("plan"), []
    if is_open is False:
        return (
            "closed",
            "box %s is not an open box of %s (ticked already, or never one)"
            % (row.get("sig"), row.get("plan")),
            [],
        )
    picks, waiting = [], []
    for sha in row.get("commits") or []:
        key, landed = landing_of(root, sha)
        if key == "?":
            return "refused", "git could not say whether %s landed" % sha, []
        if key is None:
            return "refused", "no repository here knows commit %s" % sha, []
        if not landed:
            waiting.append("%s (%s)" % (sha[:12], key))
            continue
        if key != "." and gitlink_commit(root, key, landed) is None:
            waiting.append(
                "%s (landed in %s, no console commit moves its gitlink to it yet)" % (sha[:12], key)
            )
            continue
        picks.append((key, landed))
    if waiting:
        return "waiting", "not landed yet: %s" % ", ".join(waiting), []
    held = investigation_hold(root, row)
    if held:
        return "owed", held, []
    return "ready", "", picks


def investigation_hold(root, row):
    """The refusal text when the box's newest investigation row records anything but `present`, else "". A writer's report never overrides a recorded partial or absent verdict (DT7, 2026-11-25: a tick landed "done" over `partial, owed code`). The ONE predicate behind `--apply-ticks`' refusal and the Stop hook's `ready-ticks` count, so a row apply-ticks would refuse is never named as ready."""
    import wl_planrec as R

    resolved = resolve_plan(root, row.get("plan"))
    if not resolved:
        return ""
    latest = R.investigation_for(root, resolved[0], row.get("sig"))
    if latest is None or latest.get("verdict") == "present":
        return ""
    return (
        "the newest investigation (%s) records %s%s; re-investigate before a writer's tick applies (row kept)"
        % (
            latest.get("at", "?"),
            latest.get("verdict", "?"),
            (", owed " + str(latest["owed"])) if latest.get("owed") else "",
        )
    )


def main(argv):
    """`wl_planbox.py check --root <dir>`: the commit message on stdin, each refusal on stderr, exit 1 when refused. The lease commit-msg hook runs this as a process, so its sibling imports resolve without a `sys.path` entry in the hook."""
    if len(argv) != 3 or argv[0] != "check" or argv[1] != "--root":
        sys.stderr.write("usage: wl_planbox.py check --root <dir> < message\n")
        return 2
    problems = message_problems(argv[2], sys.stdin.read())
    for p in problems:
        sys.stderr.write(p + "\n")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
