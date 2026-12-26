"""wl_planconc: plan priority order and plan concurrency (agent/plans/PLAN-plan-priority-concurrency.md sections 2-5).

THE ASK (operator, 2026-09-25, section X): "Rank the work, not just order it. [...] The concurrency field is really about files. 'Exclusive' is only needed when two plans touch the same files [...] Declaring the owned paths lets the hook decide instead of relying on a label." The grammar of the three header lines lives in `wl_plandeps` (one grammar); this module is what the lines MEAN.

FIVE THINGS, each a pure function over parsed headers plus one reader of the live world:

  normalize_owns / owns_overlap   section 4: an EXACT, symbolic glob-intersection test. It needs no `git ls-files`
                                  and covers files that do not exist yet, and every "yes" comes with one concrete
                                  witness path, so a refusal can say "both claim .claude/hooks/stop/wl_roster.py".
  item_plan / spawn_plans         section 3: which plan a worklist item, or a writer spawn's prompt, serves.
  live_plans                      section 3: {plan: [holder, ...]} from this session's live writers and every
                                  session's fresh leases. None when it cannot tell (the caller fails open, loudly).
  spawn_verdict                   section 5: the mutex and overlap decision, shared by the pre-agent guard
                                  `block_plan_concurrency.py` and (T8/T9) the roster and the queue lease.
  rank / held / order_key         section 2: dependencies, then held after unheld (prerequisites excepted), then operator
                                  priority, then AI priority, then age.
  claim_gate / with_claims        the spawns admitted but not yet on disk as agents: read, decide and append under one
                                  lock, so siblings of one message see each other (#105d59a7).
  brief_boxes / box_verdict       agent/plans/PLAN-box-lease-binding.md D5: a writer brief naming a box that is IN-FLIGHT in
                                  a lease or LANDED-AWAITING-TICK is refused with the land or judge command; the states
                                  come from `wl_boxaudit.bindings`, imported inside `box_reader` only.
                                  A brief whose `Works-In-Lease:` names exactly the unlanded lease that holds an
                                  IN-FLIGHT box is admitted: the follow-up finishes the slice there (#9f7d2560).

SEALED. Reads no environment variable and imports only the standard library and `wl_plandeps` at import time; `wl_roster`, `wl_leasehelp` and `wl_core` are imported inside `live_plans`, and `wl_boxaudit` inside `box_reader`, the two functions that read the live world. `.ci/policy/worklist-env-registry.json` lists this file under `sealed_modules`, so an environment read added here is CI red: a knob that retuned what counts as an overlap would be an escape hatch by another name.
"""

from __future__ import annotations

import contextlib
import dataclasses
import functools
import json
import os
import pathlib
import re
import time
from typing import Any

import wl_plandeps as D

# ---------------------------------------------------------------- the sealed constants

# The most globs one brace pattern may expand to (section 1). More is a typo or a hidden `**`.
BRACE_MAX = 32
# Paths written only through the worklist verbs, append-only and per-session, so two plans that both "touch" them do not collide (section 1, confirmed against `wl_store.store_dir` = agent/worklist/ and the per-session agent/<me>/STATE.md cursor).
IGNORED_GLOBS = ("agent/worklist/**", "agent/*/STATE.md")
# The globs that claim everything: a `parallel` plan declaring one is exclusive in disguise (D15).
UNIVERSAL_GLOBS = frozenset({"**", "*", "**/*", "**/**"})
# What an unparseable or missing Owns is read as once the fields are mandatory: fail closed, toward refusal.
FAIL_CLOSED_GLOB = "**"
# How much of a plan's head the spawn-path reader parses. The X window is 12 lines; a plan's first 12 lines never approach this.
HEAD_BYTES = 16384
# An item that no plan claims ranks as an AI P2 (decision D3): ad-hoc fixes are neither starved behind every P3 plan nor jump past P0/P1 plans.
UNLINKED_RANK = (4, 2)
# The rank of a plan whose Priority is missing or malformed.
UNRANKED = (4, 4)
# The Status that sorts a plan after every unheld one (agent/plans/PLAN-stop-hook-one-plan-scope.md Design 6, worklist #93798daa).
HELD_STATUS = "held"
# How long an admitted spawn holds its claim with no agent meta to show for it: the pre-agent chain's own hook timeout in .claude/settings.json, the longest a sibling's hook can still be running.
CLAIM_TTL_S = 180
# The claim file's suffix beside the worklist's per-machine sidecars.
CLAIMS_SUFFIX = ".spawnclaims"
# The note `block_writer_brief` leaves for the next claim of the same spawn: the leases it must land after (rail 6).
DEPENDS_SUFFIX = ".depends"
DEPENDS_TTL_S = 120

PLAN_LINE_RE = re.compile(r"^Plan:[ \t]*(\S.*?)[ \t]*$", re.MULTILINE)
# A `Plan: none -- <reason>` value: the spawn serves no plan, so no item ref or plan-link token elsewhere in the brief makes it serve one.
PLAN_NONE_RE = re.compile(r"^none\b", re.IGNORECASE)
PROMPT_OWNS_RE = re.compile(r"^Owns:[ \t]*(\S.*?)[ \t]*$", re.MULTILINE)
# The value of a brief's `Owns: tbd -- <area>` line: files not known at the start (rail 6).
OWNS_TBD_RE = re.compile(r"^tbd[ \t]+--[ \t]*\S", re.IGNORECASE)
BASENAME_RE = re.compile(r"^(?:.*/)?(PLAN-[A-Za-z0-9._-]+\.md)$")
# A box a brief names: `PLAN-x.md#<sig8>` (the `Plan-Box:` trailer form) or `PLAN-x.md [<sig8>]` (the item-link form, `wl_plandeps.LINK_RE`).
BOX_REF_RE = re.compile(r"(PLAN-[A-Za-z0-9._-]+\.md)(?:#| \[)([0-9a-f]{8})(?![0-9a-z])")
# The binding states that refuse a writer spawn naming the box (PLAN-box-lease-binding D5); `JUDGED-PARTIAL` and none admit it.
IN_FLIGHT = "IN-FLIGHT"
LANDED_AWAITING_TICK = "LANDED-AWAITING-TICK"
BOUND_STATES = (IN_FLIGHT, LANDED_AWAITING_TICK)
# A brief's `Works-In-Lease: <id>` line: the writer works inside that lease's tree. The one parser of the line, the same pattern `block_writer_brief` checks the lease with; a box IN-FLIGHT in exactly that lease admits the brief (#9f7d2560: a half-done slice is finished in its own lease, not landed first).
WORKS_IN_RE = re.compile(r"(?<![\w-])Works-In-Lease:[ \t]*`?([A-Za-z0-9][A-Za-z0-9_.-]*)")
# A brief's `Supersedes-Lease: <id>` line: the writer redoes the work of a lease held `do not land`; the same pattern `block_writer_brief.SUPERSEDES_RE` checks.
SUPERSEDES_RE = re.compile(r"(?<![\w-])Supersedes-Lease:[ \t]*`?([A-Za-z0-9][A-Za-z0-9_.-]*)")
# A hold whose reason starts so marks a lease that never lands (`block_writer_brief.NEVER_LAND_PREFIX`), so no follow-up writer finishes a box inside it.
NEVER_LAND_PREFIX = "do not land"


# ---------------------------------------------------------------- globs: normalisation


def expand_braces(glob: str, limit: int = BRACE_MAX) -> list[str]:
    """Every expansion of `{a,b}` groups, nested groups included, in order. ValueError past `limit` or on an unbalanced brace."""
    out = [""]
    i = 0
    while i < len(glob):
        ch = glob[i]
        if ch == "}":
            raise ValueError("an unbalanced `}` in %r" % glob)
        if ch != "{":
            out = [o + ch for o in out]
            i += 1
            continue
        depth, j = 1, i + 1
        parts: list[str] = []
        cur: list[str] = []
        while j < len(glob) and depth:
            c = glob[j]
            if c == "{":
                depth += 1
            elif c == "}":
                depth -= 1
                if not depth:
                    break
            if c == "," and depth == 1:
                parts.append("".join(cur))
                cur = []
            else:
                cur.append(c)
            j += 1
        if depth:
            raise ValueError("an unbalanced `{` in %r" % glob)
        parts.append("".join(cur))
        alts: list[str] = []
        for part in parts:
            alts.extend(expand_braces(part, limit))
        out = [o + a for o in out for a in alts]
        if len(out) > limit:
            raise ValueError("%r expands to more than %d globs" % (glob, limit))
        i = j + 1
    return out


def glob_problem(glob: str) -> str:
    """Why one raw glob is refused (section 1), or ""."""
    if not glob:
        return "an empty glob"
    if glob.startswith("/"):
        return "%r is absolute; Owns globs are relative to the repo root" % glob
    if glob.startswith("!"):
        return "%r is a negation; Owns lists what a plan edits, never what it does not" % glob
    if "\\" in glob:
        return "%r carries a backslash; write `/`-separated repo paths" % glob
    if ".." in glob.split("/"):
        return "%r climbs out with `..`" % glob
    return ""


def normalize_owns(globs, root=None) -> tuple[list[str], list[str]]:
    """(normalised globs, problems). Refusal rules first, then brace expansion (at most BRACE_MAX per glob), then `dir/` and a wildcard-free existing directory become `dir/**` (the latter only when `root` is given). A leading `./` and doubled slashes are dropped."""
    out: list[str] = []
    problems: list[str] = []
    submodules: frozenset[str] | None = None  # read once per call, on the first glob that needs it
    for raw in globs or ():
        glob = str(raw).strip()
        why = glob_problem(glob)
        if why:
            problems.append(why)
            continue
        try:
            expanded = expand_braces(glob)
        except ValueError as exc:
            problems.append(str(exc))
            continue
        for raw_g in expanded:
            g = re.sub(r"/{2,}", "/", raw_g)
            while g.startswith("./"):
                g = g[2:]
            if g.endswith("/"):
                g = g.rstrip("/") + "/**"
            elif root is not None and not _has_wild(g) and (pathlib.Path(root) / g).is_dir():
                if submodules is None:
                    submodules = _submodule_roots(root)
                if g not in submodules:
                    g += "/**"
            why = glob_problem(g)
            if why:
                problems.append(why)
                continue
            if g and g not in out:
                out.append(g)
    return out, problems


_REPO_ROOT = pathlib.Path(__file__).resolve().parents[3]


def _submodule_roots(root) -> frozenset[str]:
    """The submodule paths `.gitmodules` declares. A bare submodule root in an Owns line names its gitlink (the pointer bump), not every file of the submodule: `private/renet (the gitlink bump only)` widened to `private/renet/**` made a plan claim all of renet and refused every renet writer beside it. A plan that edits files inside the submodule writes `private/renet/` or `private/renet/**`, which still widen (test-plandeps.py pins both overlaps)."""
    try:
        text = (pathlib.Path(root) / ".gitmodules").read_text(encoding="utf-8")
    except OSError:
        return frozenset()
    return frozenset(
        m.strip().strip("/") for m in re.findall(r"^\s*path\s*=\s*(.+)$", text, re.MULTILINE)
    )


def _has_wild(glob: str) -> bool:
    return any(c in glob for c in "*?[")


def is_universal(glob: str) -> bool:
    return glob in UNIVERSAL_GLOBS


def is_ignored(glob: str) -> bool:
    """True when every path `glob` can name lies in IGNORED_GLOBS' verb-written state."""
    if glob.startswith("agent/worklist/"):
        return True
    segs = glob.split("/")
    return len(segs) == 3 and segs[0] == "agent" and segs[2] == "STATE.md" and "**" not in segs[1]


# ---------------------------------------------------------------- globs: the intersection engine

_STAR, _ANY, _LIT, _CLS = "star", "any", "lit", "cls"


def _tokens(seg: str) -> list[tuple]:
    """One path segment as tokens: ('star',), ('any',), ('lit', ch), ('cls', frozenset, negated). An unterminated `[` is a literal."""
    out: list[tuple] = []
    i = 0
    while i < len(seg):
        c = seg[i]
        if c == "*":
            if not out or out[-1] != (_STAR,):
                out.append((_STAR,))
            i += 1
        elif c == "?":
            out.append((_ANY,))
            i += 1
        elif c == "[":
            j = i + 1
            neg = j < len(seg) and seg[j] in "!^"
            if neg:
                j += 1
            start = j
            if j < len(seg) and seg[j] == "]":
                j += 1
            while j < len(seg) and seg[j] != "]":
                j += 1
            if j >= len(seg):
                out.append((_LIT, c))
                i += 1
                continue
            body = seg[start:j]
            members: set[str] = set()
            k = 0
            while k < len(body):
                if k + 2 < len(body) and body[k + 1] == "-":
                    members.update(chr(x) for x in range(ord(body[k]), ord(body[k + 2]) + 1))
                    k += 3
                else:
                    members.add(body[k])
                    k += 1
            out.append((_CLS, frozenset(members), neg))
            i = j + 1
        else:
            out.append((_LIT, c))
            i += 1
    return out


_PICK = "xyzabcdefghijklmnopqrstuvw0123456789_-."


def _meet(a: tuple, b: tuple) -> str | None:
    """A character both single-character tokens accept, or None."""

    def accepts(tok, ch):
        if tok[0] == _LIT:
            return tok[1] == ch
        if tok[0] == _ANY:
            return ch != "/"
        return (ch in tok[1]) != tok[2]

    cands: list[str] = []
    for tok in (a, b):
        if tok[0] == _LIT:
            cands.append(tok[1])
        elif tok[0] == _CLS and not tok[2]:
            cands.extend(sorted(tok[1]))
    cands.extend(_PICK)
    for ch in cands:
        if ch != "/" and accepts(a, ch) and accepts(b, ch):
            return ch
    return None


def seg_intersect(p: str, q: str) -> str | None:
    """A string both segment patterns match, or None when they share none. Exact over `*`, `?`, literals and classes; a class-vs-class meet is searched over the classes' own members and a fixed alphabet, which can only err toward "overlap" when a negated class excludes that whole alphabet."""
    if p and q and not _has_wild(p) and not _has_wild(q):
        return p if p == q else None
    tp, tq = _tokens(p), _tokens(q)
    memo: dict[tuple[int, int], str | None] = {}

    def go(i: int, j: int) -> str | None:
        key = (i, j)
        if key in memo:
            return memo[key]
        memo[key] = None  # cycle guard: a star absorbing nothing twice is never progress
        res: str | None = None
        if i == len(tp) and j == len(tq):
            res = ""
        else:
            a = tp[i] if i < len(tp) else None
            b = tq[j] if j < len(tq) else None
            if a == (_STAR,):
                res = go(i + 1, j)
                if res is None and b is not None and b != (_STAR,):
                    ch = _meet(b, b)
                    rest = go(i, j + 1)
                    res = None if ch is None or rest is None else ch + rest
            if res is None and b == (_STAR,):
                res = go(i, j + 1)
                if res is None and a is not None and a != (_STAR,):
                    ch = _meet(a, a)
                    rest = go(i + 1, j)
                    res = None if ch is None or rest is None else ch + rest
            if res is None and a is not None and b is not None and _STAR not in (a[0], b[0]):
                ch = _meet(a, b)
                if ch is not None:
                    rest = go(i + 1, j + 1)
                    res = None if rest is None else ch + rest
        memo[key] = res
        return res

    got = go(0, 0)
    if got == "":
        # Two all-star patterns meet on the empty string, which is no path segment; "x" is one both accept.
        return "x" if tp and tq else ("" if not tp and not tq else None)
    return got


_INTERSECT_MEMO: dict[tuple[str, str], str | None] = {}


def path_intersect(p: str, q: str) -> str | None:
    """A concrete path both globs match, or None. `**` spans zero or more whole segments; every other segment is matched by `seg_intersect`.

    A pure function of its two strings, so each pair is solved once per process: one stop on 2026-12-12 made 253,518 calls (20 s of the survey's box classification) over far fewer distinct pairs."""
    key = (p, q)
    if key in _INTERSECT_MEMO:
        return _INTERSECT_MEMO[key]
    got = _path_intersect(p, q)
    _INTERSECT_MEMO[key] = got
    return got


def _apart(sp: list[str], sq: list[str]) -> bool:
    """True when two segment lists, read in step up to the first `**` of either, hold two different wildcard-free segments: no path can match both. Most pairs a survey asks about differ in their first literal directory, and the search below cost 6 s of one stop on them."""
    for a, b in zip(sp, sq, strict=False):
        if a == "**" or b == "**":
            return False
        if a != b and not _has_wild(a) and not _has_wild(b):
            return True
    return False


def _path_intersect(p: str, q: str) -> str | None:
    sp = [s for s in p.split("/") if s]
    sq = [s for s in q.split("/") if s]
    if _apart(sp, sq) or _apart(sp[::-1], sq[::-1]):
        return None
    memo: dict[tuple[int, int], list[str] | None] = {}

    def go(i: int, j: int) -> list[str] | None:
        key = (i, j)
        if key in memo:
            return memo[key]
        memo[key] = None
        res: list[str] | None = None
        if i == len(sp) and j == len(sq):
            res = []
        else:
            a = sp[i] if i < len(sp) else None
            b = sq[j] if j < len(sq) else None
            if a == "**":
                res = go(i + 1, j)
                if res is None and b is not None:
                    if b == "**":
                        res = go(i, j + 1)
                    else:
                        w = seg_intersect(b, b)
                        rest = go(i, j + 1)
                        res = None if w is None or rest is None else [w, *rest]
            if res is None and b == "**":
                res = go(i, j + 1)
                if res is None and a is not None and a != "**":
                    w = seg_intersect(a, a)
                    rest = go(i + 1, j)
                    res = None if w is None or rest is None else [w, *rest]
            if res is None and a is not None and b is not None and "**" not in (a, b):
                w = seg_intersect(a, b)
                if w is not None:
                    rest = go(i + 1, j + 1)
                    res = None if rest is None else [w, *rest]
        memo[key] = res
        return res

    got = go(0, 0)
    if got is None:
        return None
    return "/".join(got) if got else "x"


@functools.lru_cache(maxsize=4096)
def _plain_owns(globs: tuple[str, ...]) -> tuple[str, ...]:
    """`normalize_owns(globs)`' globs without a root: a pure function of the strings, asked 20,834 times by one stop."""
    return tuple(normalize_owns(globs)[0])


def owns_overlap(a, b) -> list[tuple[str, str, str]]:
    """[(glob of a, glob of b, witness path)] for every pair of normalised globs that share a path, IGNORED_GLOBS excluded. Both sides are normalised first; a refused glob on either side is skipped here (it is D14's finding, not an overlap)."""
    na, nb = _plain_owns(tuple(map(str, a or ()))), _plain_owns(tuple(map(str, b or ())))
    out = []
    for ga in na:
        if is_ignored(ga):
            continue
        for gb in nb:
            if is_ignored(gb):
                continue
            w = path_intersect(ga, gb)
            if w is not None:
                out.append((ga, gb, w))
    return out


_REGEX_CACHE: dict[str, re.Pattern[str]] = {}


def glob_regex(glob: str) -> re.Pattern[str]:
    """One normalised glob as an anchored regex over a repo-relative path: `**` spans segments, `*` and `?` stay inside one, `[...]` is a class. For materialising a glob against a file list, where the symbolic `path_intersect` would be one DP per file."""
    got = _REGEX_CACHE.get(glob)
    if got is not None:
        return got
    parts: list[str] = []
    segs = glob.split("/")
    for n, seg in enumerate(segs):
        last = n == len(segs) - 1
        if seg == "**":
            parts.append(".*" if last else "(?:[^/]*/)*")
            continue
        body = []
        for tok in _tokens(seg):
            if tok[0] == _STAR:
                body.append("[^/]*")
            elif tok[0] == _ANY:
                body.append("[^/]")
            elif tok[0] == _LIT:
                body.append(re.escape(tok[1]))
            else:
                chars = "".join(re.escape(c) for c in sorted(tok[1]))
                body.append("[%s%s]" % ("^" if tok[2] else "", chars))
        parts.append("".join(body) + ("" if last else "/"))
    got = re.compile("^" + "".join(parts) + "$")
    _REGEX_CACHE[glob] = got
    return got


def materialise(globs, files) -> list[str]:
    """The members of `files` (repo-relative paths) any of the normalised `globs` names, in `files` order."""
    pats = [glob_regex(g) for g in globs]
    return [f for f in files if any(p.match(f) for p in pats)]


# ---------------------------------------------------------------- the X verdict on one header


@dataclasses.dataclass(frozen=True)
class XFinding:
    """One D10-D16 finding. `missing` marks "the field is absent" (always enforced); every other finding is a malformed line that is present."""

    code: str
    message: str
    missing: bool = False


_SPINE_KEYS = ("Status", "Owner", "Full-Text", "Full-Text-Blob", "Record-Sig")


def x_findings(header: D.Header, text: str = "") -> list[XFinding]:
    """D10-D16 for one plan's header (section 6b). Requiredness is the caller's question. `text` enables the D16 spine check (a Status/Owner/record field pushed past line 10)."""
    out: list[XFinding] = []
    window = "outside the %d-line header window" % D.X_HEADER_LINES
    codes = {D.PRIORITY: D.D_PRIORITY_MALFORMED, D.CONCURRENCY: D.D_CONCURRENCY, D.OWNS: D.D_OWNS}
    for name in D.X_FIELDS:
        structural = [msg for fname, msg in header.errors if fname == name]
        out.extend(
            XFinding(D.D_WINDOW if window in msg else codes[name], "%s: %s" % (name, msg))
            for msg in structural
        )
        f = header.get(name)
        if f is None:
            if not structural:
                code = D.D_PRIORITY_MISSING if name == D.PRIORITY else codes[name]
                out.append(
                    XFinding(
                        code,
                        "no `%s:` line in the first %d lines" % (name, D.X_HEADER_LINES),
                        missing=True,
                    )
                )
            continue
        out.extend(XFinding(codes[name], "%s: %s" % (name, e)) for e in f.errors)
    owns = header.owns
    if owns is not None and owns.globs:
        norm, problems = normalize_owns(owns.globs)
        out.extend(XFinding(D.D_OWNS_GLOB, "Owns: %s" % p) for p in problems)
        conc = header.concurrency
        if conc is not None and not conc.exclusive:
            wide = [g for g in norm if is_universal(g)]
            if wide:
                out.append(
                    XFinding(
                        D.D_UNIVERSAL,
                        "a `parallel` plan claims %s, which is every file: exclusive in disguise. "
                        "Narrow Owns, or declare `Concurrency: exclusive -- <reason>`"
                        % ", ".join(wide),
                    )
                )
    if text:
        lines = text.splitlines(keepends=True)
        try:
            end = D.header_block_end(lines)
        except ValueError:
            end = 0
        for idx in range(D.HEADER_LINES, end):
            m = re.match(r"^([A-Za-z][A-Za-z-]*):", lines[idx])
            if m and m.group(1) in _SPINE_KEYS:
                out.append(
                    XFinding(
                        D.D_WINDOW,
                        "`%s:` sits at line %d, past the %d-line window every header reader uses"
                        % (m.group(1), idx + 1, D.HEADER_LINES),
                    )
                )
    return out


# ---------------------------------------------------------------- which plan an item or a spawn serves


def _base(token: str) -> str | None:
    m = BASENAME_RE.match((token or "").strip())
    return m.group(1) if m else None


def item_plan(rec: dict) -> str | None:
    """Section 3: the `PLAN-x.md [<8hex>]` link in the item's own text first, then a `plan-subagent` triage's recorded plan, else None."""
    if not isinstance(rec, dict):
        return None
    got = D.linked_plan(str(rec.get("basetext") or rec.get("text") or ""))
    if got:
        return got
    tri = rec.get("triage") or {}
    if isinstance(tri, dict) and tri.get("v") == "plan-subagent":
        return _base(str(tri.get("plan") or ""))
    return None


def spawn_plans(text: str, by_id: dict | None = None) -> set[str]:
    """Section 3: the plans a spawn's prompt+description serves. A `Plan: none -- <reason>` line serves none, whatever else the brief names; an explicit `Plan: PLAN-x.md[, PLAN-y.md]` line wins; else every `#<id>` that names an item linked to a plan; else every bare `PLAN-x.md [<8hex>]` token."""
    text = str(text or "")
    out: set[str] = set()
    if any(
        PLAN_NONE_RE.match(m.group(1).split(" -- ")[0].strip()) for m in PLAN_LINE_RE.finditer(text)
    ):
        return out
    for m in PLAN_LINE_RE.finditer(text):
        for tok in m.group(1).split(","):
            b = _base(tok.split(" -- ")[0])
            if b:
                out.add(b)
    if out:
        return out
    if by_id:
        import wl_leasehelp as LH

        for ref in LH.item_refs(text):
            rid = LH.resolve(ref, by_id)
            plan = item_plan(by_id[rid]) if rid is not None else None
            if plan:
                out.add(plan)
        if out:
            return out
    return {m.group(1) for m in D.LINK_RE.finditer(text)}


def declared_owns(text: str) -> tuple[str, ...] | None:
    """A planless spawn's own `Owns: <globs>` line (decision D4), or None when it declares none. A malformed line reads as none."""
    m = PROMPT_OWNS_RE.search(str(text or ""))
    if not m:
        return None
    owns, errors = D.parse_owns(m.group(1))
    if errors or owns is None:
        return None
    return owns.globs


def owns_line_problem(text: str) -> str | None:
    """Why a spawn's `Owns:` line could not be read, or None when it reads or is absent. `declared_owns` reads a malformed line as none, so a refusal built on that None names this reason (#55b1f90b: a prose Owns line was refused as unknown files with no word about the line)."""
    m = PROMPT_OWNS_RE.search(str(text or ""))
    # `Owns: tbd -- <area>` says the files are not known yet (rail 6, `block_writer_brief`): it declares nothing, on purpose, and is no unread line.
    if not m or OWNS_TBD_RE.match(m.group(1)):
        return None
    owns, errors = D.parse_owns(m.group(1))
    if errors:
        return "; ".join(str(e) for e in errors)
    if owns is None:
        return "the line parses to nothing"
    return None


# ---------------------------------------------------------------- the boxes a brief names, and their binding states


class BriefBoxes(set):
    """The boxes a brief names, a set of (plan basename, sig8), carrying the brief's `Works-In-Lease` id as `works_in` ("" when it names none), so `box_verdict` reads it from what every caller already passes."""

    works_in = ""
    supersedes = ""


def works_in_lease(text: str) -> str:
    """The lease id of the brief's first `Works-In-Lease:` line, "" when there is none."""
    m = WORKS_IN_RE.search(str(text or ""))
    return m.group(1) if m else ""


def brief_boxes(text: str) -> BriefBoxes:
    """{(plan basename, sig8)} of every box the brief names as `PLAN-x.md#<sig8>` or `PLAN-x.md [<sig8>]` (PLAN-box-lease-binding D5), with the brief's `Works-In-Lease` id on `.works_in`."""
    out = BriefBoxes((m.group(1), m.group(2)) for m in BOX_REF_RE.finditer(str(text or "")))
    out.works_in = works_in_lease(text)
    m = SUPERSEDES_RE.search(str(text or ""))
    out.supersedes = m.group(1) if m else ""
    return out


# A `Plan-Box:` header line of a brief, its value up to the end of the line.
PLAN_BOX_LINE_RE = re.compile(
    r"(?mi)^[ \t]*(?:[-*][ \t]*)?`?Plan-Box:(?![ \t]*`?none\b)[ \t]*`?([^\n]*)"
)
# Any `Plan-Box:` line, `none` included: its text is a header value, never prose to scan for a serving verb.
ANY_PLAN_BOX_LINE_RE = re.compile(r"(?i)^[ \t]*(?:[-*][ \t]*)?`?Plan-Box:")
# Prose that sets out to work a box: a serving verb (serve, implement, tick, finish) right before the reference, optionally through `the`, `box` and a backtick, and not negated by `not`, `never` or `n't` (review 26b19d00.1).
SERVE_BOX_RE = re.compile(
    r"(?i)(?<![\w-])(?<!not )(?<!never )(?<!n't )(?:serv(?:e|es|ing)|implement(?:s|ing)?|tick(?:s|ing)?|finish(?:es|ing)?)"
    r"[ \t]+(?:the[ \t]+)?(?:box[ \t]+)?`?(PLAN-[A-Za-z0-9._-]+\.md)(?:#| \[)([0-9a-f]{8})(?![0-9a-z])"
)


def header_boxes(text: str) -> BriefBoxes:
    """`brief_boxes` for the spawn guard: the boxes on the `Plan-Box:` header lines, plus a box a prose line sets out to serve (`serve|implement|tick|finish [the] [box] PLAN-x.md#<sig8>`). A `Plan-Box: none -- ...` line, a citation with no serving verb, or a negated verb names none. `.works_in` and `.supersedes` read as in `brief_boxes`."""
    text = str(text or "")
    pairs = {
        (m.group(1), m.group(2))
        for line in PLAN_BOX_LINE_RE.finditer(text)
        for m in BOX_REF_RE.finditer(line.group(1))
    }
    for line in text.splitlines():
        if not ANY_PLAN_BOX_LINE_RE.match(line):
            pairs.update((m.group(1), m.group(2)) for m in SERVE_BOX_RE.finditer(line))
    out = BriefBoxes(pairs)
    out.works_in = works_in_lease(text)
    m = SUPERSEDES_RE.search(text)
    out.supersedes = m.group(1) if m else ""
    return out


def _field(row, *names):
    """The first non-empty of `names` on a binding row, a dict or an object."""
    for name in names:
        got = row.get(name) if isinstance(row, dict) else getattr(row, name, None)
        if got not in (None, "", (), []):
            return got
    return None


def bound_boxes(raw) -> dict[tuple[str, str], dict]:
    """`wl_boxaudit.bindings`' answer as {(plan basename, sig8): {state, plan, lease, commits, landed, hold, stranded}}, keeping only the states that refuse a spawn. A row is keyed by its `(plan, sig)` key, else by its own `plan` and `sig` fields; a row with no binding state (none, `JUDGED-PARTIAL`) is left out."""
    rows = raw.items() if isinstance(raw, dict) else ((None, r) for r in (raw or ()))
    out: dict[tuple[str, str], dict] = {}
    for key, row in rows:
        state = str(_field(row, "state", "kind", "status") or "")
        if state not in BOUND_STATES:
            continue
        plan, sig = key if isinstance(key, tuple) and len(key) == 2 else (None, None)
        plan = str(plan or _field(row, "plan", "rel") or "")
        sig = str(sig or _field(row, "sig") or "")[:8]
        base = _base(plan)
        if not base or len(sig) != 8:
            continue
        landed = _field(row, "landed", "shas") or ()
        if isinstance(landed, str):
            landed = (landed,)
        out[(base, sig)] = {
            "state": state,
            "plan": plan,
            "lease": str(_field(row, "lease", "lease_id") or ""),
            "commits": _field(row, "commits", "count"),
            "landed": tuple(str(x[0] if isinstance(x, (list, tuple)) else x) for x in landed),
            "hold": _field(row, "hold"),
            "stranded": bool(_field(row, "stranded")),
            "status": str(_field(row, "status") or ""),
        }
    return out


def _never_land(hold) -> bool:
    """A hold that marks its lease never-land: a `never` field, or a reason starting NEVER_LAND_PREFIX."""
    if not hold:
        return False
    if not isinstance(hold, dict):
        return str(hold).strip().lower().startswith(NEVER_LAND_PREFIX)
    return bool(hold.get("never")) or str(hold.get("reason") or "").strip().lower().startswith(
        NEVER_LAND_PREFIX
    )


def _finishes_in_lease(row, works_in: str) -> bool:
    """True when the brief works inside exactly the unlanded lease that holds the box: the box is IN-FLIGHT there, held or not (the writer is sent into the lease to do the work its hold waits on, so landing first is impossible). A LANDED-AWAITING-TICK box, another lease, or no `Works-In-Lease` line is False."""
    return bool(works_in and row["state"] == IN_FLIGHT and row["lease"] == works_in)


def _superseded(row, supersedes: str) -> bool:
    """True when the box is IN-FLIGHT only in the lease the brief's `Supersedes-Lease:` names and that lease is held never-land: its commits never land, so the box is free for the writer that redoes it."""
    return bool(
        supersedes
        and row["state"] == IN_FLIGHT
        and row["lease"] == supersedes
        and _never_land(row["hold"])
    )


def box_reader(root):
    """The guard's reader of the binding states: one call of `wl_boxaudit.bindings(root)`, its answer or its exception kept, so a read warmed before the claim lock is not paid again inside it."""
    memo: list = []

    def read():
        if not memo:
            try:
                import wl_boxaudit

                memo.append((wl_boxaudit.bindings(root), None))
            except Exception as exc:  # the reader fails open in `box_verdict`, loudly
                memo.append((None, exc))
        got, held = memo[0]
        if held is not None:
            raise held
        return got

    return read


def _box_line(ref, row) -> str:
    base, sig = ref
    plan = row["plan"] or base
    if row["state"] == IN_FLIGHT:
        lease = row["lease"] or "<id>"
        line = "%s#%s is in flight in lease %s" % (base, sig, lease)
        if row["commits"] not in (None, ""):
            line += ", %s unlanded commit(s)" % row["commits"]
        if row["hold"]:
            line += ", held: %s" % row["hold"]
        line += "; land it first: ./run.sh worktree land %s --all --me <me>" % lease
        if row["lease"] and not _never_land(row["hold"]):
            line += ", or finish the slice inside it with `Works-In-Lease: %s` in the brief" % lease
        if row["stranded"]:
            line += " (its writer is gone and the tree is dirty: resume it with SendMessage first)"
        return line
    shas = ", ".join(s[:12] for s in row["landed"]) or "a landed commit"
    return (
        "%s#%s is landed, awaiting tick (%s); judge it first: every clause done: .claude/hooks/stop/worklist.py --plan-tick <me> %s %s <evidence> --investigate present <kind>:<token> <kind>:<token> --write; part still owed: .claude/hooks/stop/worklist.py --plan-investigate <me> %s %s partial --owed code <kind>:<token> <kind>:<token> -- <note> --write"
        % (base, sig, shas, plan, sig, plan, sig)
    )


def box_verdict(named, serving, read, works_in=None) -> Verdict:
    """PLAN-box-lease-binding D5 as one decision: refuse (`box-bound`) when a box the brief names is IN-FLIGHT or LANDED-AWAITING-TICK, with the land or the judge command; admit a brief that names only a plan with a note listing that plan's bound boxes; admit with a note when `read` raises (fail open, loudly). `read` is a zero-argument reader of `wl_boxaudit.bindings`.

    `works_in` is the brief's `Works-In-Lease` id, by default `named.works_in` (`brief_boxes`). A box IN-FLIGHT in exactly that lease, not held never-land, is admitted with a note: the follow-up finishes the slice inside the lease that holds it (#9f7d2560). A box held do-not-land and only in the lease the brief's `Supersedes-Lease` names is admitted with a note too (the brief redoes that lease's slice). Any other lease, a landed box or no line refuses as before."""
    named_in = named
    if works_in is None:
        works_in = str(getattr(named, "works_in", "") or "")
    named = {(b, s[:8]) for b, s in (named or ())}
    serving = set(serving or ())
    if not named and not serving:
        return Verdict(True, "ok")
    try:
        bound = bound_boxes(read())
    except Exception as exc:
        return Verdict(
            True,
            "ok",
            (),
            "the box bindings could not be read (%s: %s), so the boxes this brief names were not checked against leases and landed commits"
            % (type(exc).__name__, str(exc)[:160]),
        )
    hits = sorted(ref for ref in named if ref in bound)
    supersedes = str(getattr(named_in, "supersedes", "") or "")
    inside = [ref for ref in hits if _finishes_in_lease(bound[ref], works_in)]
    redone = [ref for ref in hits if _superseded(bound[ref], supersedes)]
    hits = [ref for ref in hits if ref not in inside and ref not in redone]
    if hits:
        return Verdict(False, "box-bound", tuple(_box_line(ref, bound[ref]) for ref in hits))
    if redone or inside:
        notes = []
        if inside:
            notes.append(
                "these boxes are in flight in lease %s, which this brief works in, so the slice is finished there before it lands: %s"
                % (works_in, ", ".join("%s#%s" % ref for ref in sorted(inside)))
            )
        if redone:
            notes.append(
                "these boxes sit only in lease %s, held do not land, which this brief supersedes: %s"
                % (supersedes, ", ".join("%s#%s" % ref for ref in sorted(redone)))
            )
        return Verdict(True, "ok", (), "; ".join(notes))
    plans = sorted(p for p in serving if not any(b == p for b, _s in named))
    lines = ["%s#%s %s" % (b, s, bound[(b, s)]["state"]) for b, s in sorted(bound) if b in plans]
    if lines:
        return Verdict(
            True,
            "ok",
            (),
            "this brief names its plan but no box, and these boxes of it are bound, so no writer takes them: %s"
            % "; ".join(lines),
        )
    return Verdict(True, "ok")


# ---------------------------------------------------------------- reading plan headers on the spawn path


def read_header(root, base: str) -> tuple[str, D.Header] | None:
    """(rel, header) for one plan basename, looked up in agent/plans, then _done and _removed; None when no file carries it."""
    for folder in D.PLAN_DIRS:
        path = pathlib.Path(root) / folder / base
        try:
            with path.open("rb") as fh:
                text = fh.read(HEAD_BYTES).decode("utf-8", errors="replace")
        except OSError:
            continue
        return "%s/%s" % (folder, base), D.parse_header(text)
    return None


def exclusive_plans(root) -> set[str]:
    """Every top-level plan whose header declares `Concurrency: exclusive`. Cheap (heads only), so the spawn guard can skip the store read when no mutex exists anywhere."""
    out: set[str] = set()
    try:
        names = sorted(p.name for p in (pathlib.Path(root) / D.PLANS_DIR).glob("PLAN-*.md"))
    except OSError:
        return out
    for name in names:
        got = read_header(root, name)
        if got is None:
            continue
        conc = got[1].concurrency
        if conc is not None and conc.exclusive and not D.is_stub_header(got[1]):
            out.add(name)
    return out


@dataclasses.dataclass(frozen=True)
class PlanX:
    """What spawn_verdict needs of one plan. `owns` is the normalised glob list, `()` for `Owns: none`, and None when the field is missing or malformed."""

    base: str
    exclusive: bool = False
    reason: str = ""
    owns: tuple[str, ...] | None = None
    owns_none: bool = False
    found: bool = True


def plan_x(root, base: str) -> PlanX:
    got = read_header(root, base)
    if got is None:
        return PlanX(base, found=False)
    header = got[1]
    conc = header.concurrency
    owns = header.owns
    norm: tuple[str, ...] | None = None
    if owns is not None:
        globs, problems = normalize_owns(owns.globs, root)
        norm = None if problems else tuple(globs)
    return PlanX(
        base,
        exclusive=bool(conc and conc.exclusive),
        reason=conc.reason if conc else "",
        owns=norm,
        owns_none=bool(owns is not None and not owns.globs),
    )


# ---------------------------------------------------------------- the live world


class LivePlans(dict):
    """`live_plans`' map ({plan basename: [holder, ...]}) carrying `owns`: {plan basename: the union of the `Owns:` lines its live holders' prompts declare}, present only for a plan whose EVERY holder declared one (#f412fdb8). A holder seen only through a lease has no prompt to read, so its plan keeps the whole plan Owns. A dict, so every caller that reads holders is unchanged; `spawn_verdict` reads `owns` with getattr, so a plain dict means no narrowing."""

    owns: dict[str, tuple[str, ...]]
    # Live agents of a writer type that hold no plan: each brief says `Owns: none` and its transcript shows no edit (#55b1f90b).
    readers: list[str]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.owns = {}
        self.readers = []


def live_plans(cwd, session_id, fold, now=None) -> dict[str, list[str]] | None:
    """Section 3: {plan basename: [holder, ...]} for every plan a live writer serves, or None when it cannot tell.

    This session: each live writer row (`wl_roster.live_estimate`), resolved through its first prompt with `spawn_plans`, plus any fresh lease to that writer on a plan-linked item. Other sessions: every fresh lease on a plan-linked item whose worker is neither `queue` nor `lead`. None only when the writer estimate is blind AND no cross-session lease is visible; the caller fails open on None and the Stop hook recounts.
    """
    import wl_core as C
    import wl_leasehelp as LH
    import wl_roster

    rows, metas = wl_roster.live_estimate(cwd, session_id, now=now)
    items = list(getattr(fold, "items", None) or [])
    by_id = {r["id"]: r for r in items if isinstance(r, dict) and r.get("id")}
    holders: dict[str, list[str]] = {}
    # Per plan, each holder's declared Owns (None when it declared none or is a lease without a prompt).
    declared: dict[str, list[tuple[str, ...] | None]] = {}
    live_ids: set[str] = set()
    readers: list[str] = []
    for row in rows or []:
        if not row.get("writer"):
            continue
        meta = metas.get(row["id"]) or {}
        prompt = LH.first_prompt(meta.get("jsonl")) if meta.get("jsonl") else ""
        text = "%s\n%s" % (row.get("desc") or "", prompt)
        # A writer TYPE briefed `Owns: none` that has made no edit is a reader (a live run, a probe): it holds no plan, and a
        # same-session lease to it falls out below with it. One edit makes it a holder again (#55b1f90b).
        if (
            declared_owns(text) == ()
            and meta.get("jsonl")
            and wl_roster.full_edit_count(meta["jsonl"]) == 0
        ):
            readers.append(
                "reader %s (%s): declares Owns none, no edit" % (row["id"], row.get("type") or "?")
            )
            continue
        live_ids.add(row["id"])
        for plan in sorted(spawn_plans(text, by_id)):
            holders.setdefault(plan, []).append(
                "writer %s (%s)" % (row["id"], row.get("type") or "?")
            )
            declared.setdefault(plan, []).append(declared_owns(text))
    peers = 0
    for rec in items:
        if rec.get("state") != ">":
            continue
        worker = str(rec.get("worker") or "")
        if not worker or worker in (LH.QUEUE_WORKER, LH.LEAD_WORKER):
            continue
        if C.lease_state(str(rec.get("line") or "")) != "fresh":
            continue
        linked = item_plan(rec)
        if not linked:
            continue
        plan = linked
        mine = C.owned_by_me(rec.get("owner"), session_id)
        if mine and not any(
            worker == w or w.startswith(worker) or worker.startswith(w) for w in live_ids
        ):
            continue
        if not mine:
            peers += 1
        label = "lease #%s worker:%s%s" % (
            rec["id"],
            worker,
            "" if mine else " (session %s)" % str(rec.get("owner") or "?")[:8],
        )
        if label not in holders.get(plan, []):
            holders.setdefault(plan, []).append(label)
            # Any lease holder: no prompt is readable here, so nothing narrows its plan.
            declared.setdefault(plan, []).append(None)
    if rows is None and not peers:
        return None
    out = LivePlans(holders)
    out.readers = readers
    for plan, owns in declared.items():
        if owns and all(o for o in owns):
            out.owns[plan] = tuple(dict.fromkeys(g for o in owns if o for g in o))
    return out


# ---------------------------------------------------------------- the spawn verdict


@dataclasses.dataclass(frozen=True)
class Verdict:
    """`allow` is the answer. `kind` names the rule that decided it; `lines` are the reader-facing facts (holder, globs, witness); `note` is a stderr line for an ALLOW that is worth saying."""

    allow: bool
    kind: str
    lines: tuple[str, ...] = ()
    note: str = ""


def _owns_of(x: PlanX) -> tuple[str, ...]:
    """A plan's Owns for overlap: its globs, `()` for none, FAIL_CLOSED_GLOB when missing."""
    return x.owns if x.owns is not None else (FAIL_CLOSED_GLOB,)


def _inside(glob: str, plan_globs) -> bool:
    """Whether every path `glob` names is named by one of `plan_globs` too. Sound and deliberately narrow: a wildcard-free glob is tested against each plan glob's anchored regex; a glob with a wildcard is inside only `**` or a `<literal dir>/**` it sits under. Anything else reads as outside, which keeps the whole plan Owns, the side that refuses more."""
    for p in plan_globs or ():
        if p == glob or p in UNIVERSAL_GLOBS:
            return True
        if not _has_wild(glob) and glob_regex(p).match(glob):
            return True
        if p.endswith("/**") and not _has_wild(p[:-3]) and glob.startswith(p[:-2]):
            return True
    return False


def narrowed_owns(declared, plan_globs) -> tuple[str, ...] | None:
    """`declared` (a writer's own `Owns:` globs) when every one lies inside `plan_globs` (the plans it serves), else None (#f412fdb8). A narrower claim than the plan's is how two plans whose Owns overlap on paper run boxes side by side: PLAN-telemetry-export sequences its proxy boxes behind the proxy writers in its own prose, and the whole-plan comparison refused every one of its boxes beside them. A declared glob outside the plan's Owns narrows nothing."""
    if not declared or not plan_globs:
        return None
    if all(_inside(g, plan_globs) for g in declared):
        return tuple(declared)
    return None


def spawn_verdict(
    serving,
    live,
    xinfo,
    declared=None,
    gitlinks=None,
    root=None,
    isolated=False,
    boxes=None,
    bindings=None,
) -> Verdict:
    """Section 5a steps 2-6 as one pure decision, behind the box rule of PLAN-box-lease-binding D5.

    `boxes` is the set of (plan basename, sig8) the brief names (`brief_boxes`) and `bindings` a zero-argument reader of `wl_boxaudit.bindings` (`box_reader`). With a reader, a named box that is IN-FLIGHT or LANDED-AWAITING-TICK refuses the spawn first (`box-bound`), isolated or not, and an admitted spawn carries `box_verdict`'s note. With none (the roster's and the queue's calls) the box rule is off.

    `serving` is the set of plan basenames the spawn serves; `live` is live_plans' map; `xinfo(base) -> PlanX`; `declared` is the spawn's own Owns globs or None. A missing Owns fails closed as `**`. `gitlinks` is the set of submodule roots whose bare name in an Owns line is a pointer bump (default: read once per call from the `.gitmodules` of `root`, the checkout the caller judges, else the root this file sits in). The root is a parameter, not an environment read: this module is sealed against env knobs (.ci/policy/worklist-env-registry.json), so the guard passes the project root it already resolved.

    `isolated` is a spawn with its own tree: two trees cannot corrupt each other and a clash surfaces at landing, so an overlap is a note naming the witness. Every other refusal stands.

    A planless spawn is judged on `declared`. A spawn serving plans is judged on `declared` as written when it declares one, else on the plans' whole Owns; a live plan likewise on `live.owns[plan]` when `live` is a `LivePlans` whose holders all declared one inside the plan's Owns. The mutex rules never narrow the LIVE side: a live exclusive plan refuses a spawn whose files are unknown or overlap the plan's whole Owns, and an exclusive plan cannot start while any other plan is live.
    """
    serving = set(serving or ())
    if bindings is not None:
        boxed = box_verdict(boxes, serving, bindings)
        if not boxed.allow:
            return boxed
        if boxed.note:
            got = spawn_verdict(
                serving, live, xinfo, declared, gitlinks=gitlinks, root=root, isolated=isolated
            )
            if not got.allow:
                return got
            note = "; ".join(n for n in (got.note, boxed.note) if n)
            return Verdict(got.allow, got.kind, got.lines, note)
    others = {p: h for p, h in (live or {}).items() if p not in serving and h}
    xs = {p: xinfo(p) for p in serving}
    xl = {p: xinfo(p) for p in others}

    def holder(p):
        x = xl[p]
        return "%s is %s and live (%s)" % (
            p,
            "exclusive -- %s" % x.reason if x.exclusive else "parallel",
            "; ".join(others[p][:3]),
        )

    for s, x in sorted(xs.items()):
        if x.owns_none:
            return Verdict(
                False,
                "owns-none",
                ("%s declares `Owns: none`, so a writer serving it is a contradiction" % s,),
            )
        if x.owns is None:
            return Verdict(
                False,
                "no-owns",
                ("%s declares no valid Owns; add it with `check_plan_deps.py --set-x`" % s,),
            )
    if serving and others:
        for s in sorted(xs):
            if xs[s].exclusive:
                return Verdict(
                    False,
                    "mutex-own",
                    (
                        "%s is exclusive -- %s, and it cannot start while other plans are live"
                        % (s, xs[s].reason),
                        *(holder(p) for p in sorted(xl)),
                    ),
                )
    mine: tuple[str, ...] | None
    narrow_notes: list[str] = []
    live_owns = getattr(live, "owns", None) or {}
    if serving:
        union: list[str] = []
        for s in sorted(xs):
            union.extend(_owns_of(xs[s]))
        # A declared Owns line is the spawn's claim and is judged as written, also where it reaches outside the plan's Owns
        # (operator ruling 2026-10-28, "Judge declared Owns"); a spawn that declares nothing is judged on the plan's whole Owns.
        mine = tuple(declared) if declared is not None else tuple(union)
        if mine != tuple(union):
            narrow_notes.append("this spawn on its declared Owns `%s`" % ", ".join(mine))
    else:
        mine = tuple(declared) if declared is not None else None
    # A live exclusive plan is a mutex over ITS files (operator ruling 2026-10-28, "Fix the guard now"): it refuses a spawn whose
    # Owns overlap the plan's whole Owns, or a spawn whose files are unknown, never a writer whose declared files are disjoint.
    for p in sorted(xl):
        if xl[p].exclusive and (mine is None or owns_overlap(mine, _owns_of(xl[p]))):
            return Verdict(False, "mutex", (holder(p),))
    if mine is None:
        return Verdict(
            True,
            "unjudged",
            (),
            "a planless writer spawn declares no `Owns:` line, so its files are not checked against live plans",
        )
    if gitlinks is None:
        gitlinks = _submodule_roots(pathlib.Path(root) if root else _REPO_ROOT)
    isolated_notes: list[str] = []
    for p in sorted(xl):
        whole = _owns_of(xl[p])
        theirs = narrowed_owns(live_owns.get(p), whole) or whole
        if theirs != whole:
            narrow_notes.append(
                "%s on its live writers' declared Owns `%s`" % (p, ", ".join(theirs))
            )
        # A bare submodule root names its gitlink (the pointer bump). Writers never commit and the lead commits every bump, so two plans sharing only a gitlink cannot collide in the tree; refusing on it made every renet or account plan exclusive of every other (2026-10-30: a production-key-only writer refused detached-jobs, backup-download-from-store and settings writers on `private/renet` / `private/account` alone).
        hits = [
            h for h in owns_overlap(mine, theirs) if not (h[0] == h[1] == h[2] and h[2] in gitlinks)
        ]
        if hits:
            ga, gb, w = hits[0]
            if isolated:
                isolated_notes.append(
                    "this isolated spawn claims `%s` and %s claims `%s`; both claim `%s`"
                    % (ga, p, gb, w)
                )
                continue
            return Verdict(
                False,
                "overlap",
                (
                    holder(p),
                    "this spawn claims `%s` and %s claims `%s`; both claim `%s`" % (ga, p, gb, w),
                    *(["judged " + "; ".join(narrow_notes)] if narrow_notes else []),
                ),
            )
    if isolated_notes:
        return Verdict(
            True,
            "overlap-isolated",
            (),
            "; ".join(isolated_notes) + ", which surfaces as a cherry-pick conflict at landing",
        )
    if narrow_notes:
        return Verdict(True, "ok", (), "judged " + "; ".join(narrow_notes))
    return Verdict(True, "ok")


# ---------------------------------------------------------------- spawns admitted in one message


def claim_row(session_id, serving, declared, desc, isolated, entered) -> dict:
    """One admitted spawn. `entered` is when its hook began and `at` (set under the lock) when it decided, so two rows whose spans cross prove the harness ran the hooks in parallel."""
    return {
        "session": str(session_id or ""),
        "plans": sorted(serving or ()),
        "owns": list(declared) if declared is not None else None,
        "desc": str(desc or ""),
        "isolated": bool(isolated),
        "entered": entered,
    }


def read_claims(path, now) -> list[dict]:
    """The unexpired rows. A missing file is none; a torn or foreign line is skipped; any other read trouble raises for the caller to report."""
    try:
        text = pathlib.Path(path).read_text(encoding="utf-8", errors="replace")
    except FileNotFoundError:
        return []
    out = []
    for line in text.splitlines():
        try:
            row = json.loads(line)
            if isinstance(row, dict) and float(row["until"]) > now:
                out.append(row)
        except (ValueError, KeyError, TypeError):
            continue
    return out


@contextlib.contextmanager
def _claims_lock(path, wait):
    """The exclusive lock of the claim file `path`, `<path>.lock`, waited for at most `wait` seconds. Raises TimeoutError past that."""
    import fcntl

    with path.with_name(path.name + ".lock").open("a", encoding="utf-8") as lock:
        deadline = time.monotonic() + wait
        while True:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.monotonic() >= deadline:
                    raise TimeoutError("its lock stayed held for %s s" % wait) from None
                time.sleep(0.02)
        yield


def _rewrite(path, rows):
    tmp = path.with_name("%s.%d.tmp" % (path.name, os.getpid()))
    tmp.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    os.replace(tmp, path)


def note_depends(path, session_id, desc, leases, wait, now=None) -> None:
    """Leave the leases a spawn must land after (`Depends-On-Lease`, rail 6) for the claim `claim_gate` appends next for the same session and description. `block_writer_brief` (ORDER 3) writes the note and `block_plan_concurrency` (ORDER 4) writes the claim, so the note lives beside the claim file (`<claims><DEPENDS_SUFFIX>`) for DEPENDS_TTL_S and is taken under the claim lock. Raises as `claim_gate` does."""
    path = pathlib.Path(path)
    at = time.time() if now is None else now
    note = path.with_name(path.name + DEPENDS_SUFFIX)
    with _claims_lock(path, wait):
        kept = read_claims(note, at)
        kept.append(
            {
                "session": str(session_id or ""),
                "desc": str(desc or ""),
                "leases": sorted({str(x) for x in leases if x}),
                "at": at,
                "until": at + DEPENDS_TTL_S,
            }
        )
        _rewrite(note, kept)


def _take_depends(path, row, at) -> dict:
    """`row` with `depends_on_lease` from the newest unexpired note of the same session and description, which is consumed. Called under the claim lock."""
    note = path.with_name(path.name + DEPENDS_SUFFIX)
    notes = read_claims(note, at)
    hit = None
    for n, got in enumerate(notes):
        if got.get("session") == row.get("session") and got.get("desc") == row.get("desc"):
            hit = n
    if hit is None:
        if not notes and note.exists():
            note.unlink()
        return row
    leases = list(notes[hit].get("leases") or ())
    rest = notes[:hit] + notes[hit + 1 :]
    if rest:
        _rewrite(note, rest)
    else:
        note.unlink()
    return {**row, "depends_on_lease": leases} if leases else row


def claim_gate(path, judge, row, wait, now=None) -> Verdict:
    """`judge(unexpired claims) -> Verdict` under one exclusive lock, and `row` appended when it allows, so read, decide and append are one step whichever order the harness runs its hooks in. The rewrite drops expired rows. An admitted row carries `depends_on_lease` when `note_depends` left one for its session and description. Raises when the lock stays held past `wait` seconds or the file cannot be read or written; the caller fails open, loudly."""
    path = pathlib.Path(path)
    with _claims_lock(path, wait):
        at = time.time() if now is None else now
        claims = read_claims(path, at)
        verdict = judge(claims)
        if verdict.allow:
            row = _take_depends(path, row, at)
            _rewrite(path, [*claims, {**row, "at": at, "until": at + CLAIM_TTL_S}])
        return verdict


def unconsumed(claims, metas, session_id) -> list[dict]:
    """The claims with no agent yet: a meta of this session with the claim's description, written at or after the claim, is that spawn, now the roster's to count or to call finished. Each meta answers for one claim. A spawn with no description is claimed with an empty one and matches a meta with none, so it stops counting once its agent exists like any other. A peer's claim can only expire, since `metas` are this session's."""
    spare = sorted(
        ((m.get("desc") or "", m.get("spawned") or 0) for m in (metas or {}).values()),
        key=lambda d: d[1],
    )
    out = []
    for claim in claims:
        hit = None
        if claim.get("session") == session_id:
            want = str(claim.get("desc") or "")
            hit = next(
                (d for d in spare if d[0] == want and d[1] >= float(claim.get("at") or 0)),
                None,
            )
        if hit is None:
            out.append(claim)
        else:
            spare.remove(hit)
    return out


def with_claims(live, claims, now=None) -> LivePlans:
    """`live` plus each claim's plans as a holder, with the narrowing `live_plans` would give the same writer: a plan keeps a declared Owns only while every holder declared one. A planless claim is no holder, as a planless writer is not in `live_plans`."""
    now = time.time() if now is None else now
    out = LivePlans((p, list(h)) for p, h in (live or {}).items())
    out.owns = dict(getattr(live, "owns", None) or {})
    for claim in claims:
        owns = tuple(claim.get("owns") or ())
        label = "spawn claim %r (session %s, %d s ago)" % (
            str(claim.get("desc") or "")[:40],
            str(claim.get("session") or "?")[:8],
            max(0, now - float(claim.get("at") or now)),
        )
        for plan in claim.get("plans") or ():
            fresh = plan not in out
            out.setdefault(plan, []).append(label)
            if owns and fresh:
                out.owns[plan] = owns
            elif owns and plan in out.owns:
                out.owns[plan] = tuple(dict.fromkeys((*out.owns[plan], *owns)))
            else:
                out.owns.pop(plan, None)
    return out


# ---------------------------------------------------------------- ranking


def own_rank(header: D.Header | None) -> tuple[int, int]:
    """(op_rank, ai_rank): `Pn (operator)` is (n, 4), `Pn` is (4, n), missing or malformed is (4, 4)."""
    pr = header.priority if header is not None else None
    if pr is None:
        return UNRANKED
    return (pr.level, 4) if pr.operator else (4, pr.level)


def _dependents(graph: D.Graph) -> dict[str, set[str]]:
    """Reverse edges: target rel -> the rels whose Depends-On names it, among plans that are not finished."""
    rev: dict[str, set[str]] = {}
    for rel in graph.plans:
        if graph.plans[rel].stub or not graph.is_required(rel):
            continue
        for _edge, target in graph._succ(rel):
            rev.setdefault(target, set()).add(rel)
    return rev


def rank(rel: str, graph: D.Graph, _rev: dict[str, set[str]] | None = None) -> tuple[int, int]:
    """Section 2 with dependency inheritance (decision D6): the most urgent (op, ai) among the plan and every live plan that depends on it, directly or transitively. Cycle-safe."""
    rev = _dependents(graph) if _rev is None else _rev
    best = own_rank(graph.plans[rel].header if rel in graph.plans else None)
    seen = {rel}
    stack = list(rev.get(rel, ()))
    while stack:
        cur = stack.pop()
        if cur in seen:
            continue
        seen.add(cur)
        best = min(best, own_rank(graph.plans[cur].header))
        stack.extend(rev.get(cur, ()))
    return best


def held(rel: str, graph: D.Graph, _rev: dict[str, set[str]] | None = None) -> int:
    """1 when the plan is `Status: held` and so is every live plan that depends on it, directly or transitively; else 0. A held prerequisite of an unheld plan takes the least-held value of what needs it (Design 6 of agent/plans/PLAN-stop-hook-one-plan-scope.md), the way `rank` inherits the most urgent rank. Cycle-safe."""
    rev = _dependents(graph) if _rev is None else _rev
    info = graph.plans.get(rel)
    if info is None or info.header.status != HELD_STATUS:
        return 0
    seen = {rel}
    stack = list(rev.get(rel, ()))
    while stack:
        cur = stack.pop()
        if cur in seen:
            continue
        seen.add(cur)
        if graph.plans[cur].header.status != HELD_STATUS:
            return 0
        stack.extend(rev.get(cur, ()))
    return 1


class OrderCtx:
    """Built once per stop: the graph, its reverse edges, and memoised ranks and blockers."""

    def __init__(self, graph: D.Graph):
        self.graph = graph
        self._rev = _dependents(graph)
        # (held, op_rank, ai_rank): everything after the blocked term, each inherited from the plan's dependents.
        self._ranks: dict[str, tuple[int, int, int]] = {}
        self._blocked: dict[str, int] = {}

    def rel_of(self, base: str | None) -> str | None:
        """The live plan file a basename names, or None (unknown, finished or withdrawn plans rank as unlinked)."""
        if not base:
            return None
        t = self.graph.resolve(base)
        return t.rel if t.state == D.LIVE else None

    def plan_key(self, rel: str) -> tuple[int, int, int, int]:
        """(blocked, held, op_rank, ai_rank) for one live plan."""
        if rel not in self._ranks:
            self._ranks[rel] = (
                held(rel, self.graph, self._rev),
                *rank(rel, self.graph, self._rev),
            )
            self._blocked[rel] = 1 if self.graph.roots(rel) else 0
        return (self._blocked[rel], *self._ranks[rel])


def order_ctx(graph: D.Graph) -> OrderCtx:
    return OrderCtx(graph)


def order_key(rec: dict, ctx: OrderCtx, age: Any = None) -> tuple:
    """Section 2: (blocked, held, op_rank, ai_rank, age). `age` defaults to the item's `first` stamp (ascending, oldest first); a picker with its own age term (the queue's `lease_at`, the backlog's mtime) passes it. An unlinked item is an unheld AI P2 (decision D3)."""
    age = str(rec.get("first") or "") if age is None else age
    rel = ctx.rel_of(item_plan(rec))
    if rel is None:
        return (0, 0, *UNLINKED_RANK, age)
    return (*ctx.plan_key(rel), age)


def rank_label(op: int, ai: int) -> str:
    """`[P1 op]`, `[P3]`, or `[P-]` for an unranked plan: the guide's display tag (section 8, o5)."""
    if op < 4:
        return "[P%d op]" % op
    if ai < 4:
        return "[P%d]" % ai
    return "[P-]"
