"""wl_plandeps: the one home of the plan-header grammar that orders plans (`Depends-On:`), and of the graph built from it.

WHY ONE MODULE. Three enforcement points read the same line: the pre-edit guard `block_plan_without_depends.py` (write time), the CI gate `.ci/scripts/quality/check_plan_deps.py` (merge time) and the worklist verbs and Stop hook (start time, PLAN-plan-dependencies.md T6-T8). A second parser anywhere is a second grammar, so all three import this file. The design is agent/plans/PLAN-plan-dependencies.md sections 1 and 2.

THE FIELD. One anchored line inside the first `HEADER_LINES` lines, one spelling, no markdown emphasis:

    Depends-On: PLAN-a.md, PLAN-b.md
    Depends-On: PLAN-a.md, PLAN-y.md#T3 -- <optional note>
    Depends-On: no-dep -- <reason, one line, 12+ chars>

Tokens are bare basenames, because every plan moves once at close and a path would go stale on the day the dependency finishes. `PLAN-y.md#<ref>` is a TASK edge (operator ruling 2026-09-24): it is parsed here and resolved at plan level; box-level completion and the D9 reworded-box finding are T12's. A list may carry a trailing ` -- <note>`, the same optional-reason shape PLAN-plan-priority-concurrency.md gives Priority and Concurrency; `no-dep` must carry one.

EXTENSIBLE BY TABLE. `FIELD_SPECS` maps a header field to (window, parser). `parse_header` runs every spec it holds, so PLAN-plan-priority-concurrency.md T1 adds `Priority`, `Concurrency` and `Owns` as three entries with their own window (`X_HEADER_LINES = 12`) and needs no change to the scan, the duplicate rule or the outside-window rule.

THE X FIELDS (PLAN-plan-priority-concurrency.md section 1), one anchored line each:

    Priority: P0|P1|P2|P3 [(operator)] [-- <reason>]
    Concurrency: parallel [-- <reason>]
    Concurrency: exclusive -- <reason, 12+ chars>
    Owns: <glob>[ (<note>)], <glob>, ...
    Owns: none -- <reason, 12+ chars>

`(operator)` is the only marker, and an operator-set Priority is never changed by the AI (the pre-edit guard freezes it, CI D17 backstops it). An Owns item may carry a trailing parenthesised note (`routes/index.ts (one mount line)`), because the live corpus already narrows claims that way; the note is kept for the reader and the glob is judged whole, which over-claims toward refusal, the safe side. The glob refusal rules (absolute, `..`, `!`, backslash, more than 32 brace expansions) and the overlap engine live in `wl_planconc`.

THE X FIELDS ARE MANDATORY. PLAN-plan-priority-concurrency.md T11 wrote the three lines into every required plan and this has been the only behaviour since (the migration commit is 7ad4a8c78): every required plan must carry them, the gate fails on any X finding, and the guard refuses any new one. The operator freeze (D17 and the guard's freeze) is enforced the same way.

THE LIVE-PROOF FIELD (agent/plans/PLAN-tested-on-bench.md Design item 2, box V3), one anchored line in the X window, X-field shape:

    Live-Proof: bench|hostinger[, <target>...] -- <reason, 12+ chars>
    Live-Proof: none -- <reason, 12+ chars, citing #<item id> or "<operator quote>" in <path>>

The targets are the live tier's (`LIVE_TARGETS`); `edge` and `stable` are refused by name, because the operator ruling of 2026-10-27 admits bench and hostinger only; `vm` (the local ops fleet) joined with 4be1d90820 (PLAN-local-load-github-feed.md LG6, ruling R4). A `none` reason must CITE a ruling (operator ruling 2: an opt-out passes only under a closed worklist item or a committed operator quote), in the `Ruling:` reference grammar `wl_planfile` owns; the grammar refuses a rulingless `none`, and `resolve_live_proof_waiver` resolves the citation against the worklist store and the quoted file. WHICH plans must carry the line is not this module's question: the surface map lives under `.ci` (`rediacc_ci.proof.surfaces`), read by the pre-edit guard and the CI gate.

STDLIB ONLY AT IMPORT. The guard runs this in the pre-edit chain on every plan edit. `wl_planfile` (for `FINISHED_STATES`) is imported lazily inside `finished_states`, so a broken sibling module costs the guard its completeness answer, never its import. Reads no environment variable.

NEVER RAISES ON THE READ PATH. `Graph.load` skips an unreadable file rather than failing the stop or the edit; the gate's vacuity floor (D8) is what notices a corpus that stopped loading.
"""

from __future__ import annotations

import contextlib
import dataclasses
import datetime
import difflib
import functools
import importlib
import json
import os
import pathlib
import re
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from collections.abc import Callable

# The window a field must sit in. Ten is the smallest header window among the readers (wl_checks, wl_planrec, wl_backlog, plan_lifecycle), so a field inside it is visible to all of them.
HEADER_LINES = 10
# The window `Status:` is read in: plan_lifecycle.HEADER_LINES, which is the widest reader and the one the folder gate classifies with.
STATUS_LINES = 12
# How much of a plan the header scan reads. The largest plan is ~650 KB and only its head is needed; the outside-window scan stops at the first structural line long before this.
HEAD_BYTES = 65536

PLANS_DIR = "agent/plans"
DONE_DIR = "agent/plans/_done"
REMOVED_DIR = "agent/plans/_removed"
PLAN_DIRS = (PLANS_DIR, DONE_DIR, REMOVED_DIR)
INDEX_REL = "agent/INDEX.md"

# The X fields' window: plan_lifecycle.HEADER_LINES, wider than HEADER_LINES because `set_x` appends them AFTER the existing header block so no spine field (Status, Owner, Depends-On, a record's Full-Text*/Record-Sig) moves.
X_HEADER_LINES = 12
PRIORITY = "Priority"
CONCURRENCY = "Concurrency"
OWNS = "Owns"
X_FIELDS = (PRIORITY, CONCURRENCY, OWNS)
OPERATOR_MARK = "operator"
PARALLEL = "parallel"
EXCLUSIVE = "exclusive"
OWNS_NONE = "none"
# PLAN-plan-preflight.md PF1: the optional `Revalidated:` stamp, read in the X window. Absent means no finding; a present one must parse.
REVALIDATED = "Revalidated"
# PLAN-tested-on-bench.md V3: the live-proof declaration, read in the X window. Whether a plan must carry it is the caller's question (the surface map is under `.ci`).
LIVE_PROOF = "Live-Proof"
LIVE_NONE = "none"


def _git_root(start: pathlib.Path) -> pathlib.Path | None:
    """The nearest directory at or above `start` that holds a `.git` entry, or None."""
    for d in (start, *start.parents):
        if (d / ".git").exists():
            return d
    return None


def _find_proof_tiers(hook_file: pathlib.Path, cwd: pathlib.Path) -> pathlib.Path:
    """The proof-tiers.json this hook reads. Searched upward from the hook file; failing that, from `cwd` up to its git root, and only when that root is the hook's own repository (a private copy of the hook directory has none, so the cwd's repository stands in). A file in an ancestor beyond the repository root is never read, since it would change LIVE_TARGETS for the wrong tree."""
    rel = pathlib.Path(".ci") / "config" / "proof-tiers.json"
    for up in hook_file.parents:
        if (up / rel).is_file():
            return up / rel
    root = _git_root(cwd)
    hook_root = _git_root(hook_file.parent)
    if root is not None and (hook_root is None or hook_root == root):
        for d in (cwd, *cwd.parents):
            if (d / rel).is_file():
                return d / rel
            if d == root:
                break
    raise FileNotFoundError(
        "%s not found above %s, nor in the repository of %s" % (rel, hook_file, cwd)
    )


# The live tier's targets for a hook copy that sits in a tree without the map; test_wl_land_holder_landed.py holds it equal to the map's.
REAL_CHECKOUT_MARK = pathlib.Path("scripts") / "ci-runner" / "gates.lock.json"
DEFAULT_LIVE_TARGETS = ("hostinger", "vm", "bench")


def _real_checkout(start: pathlib.Path) -> pathlib.Path | None:
    """The first directory at or above `start`, up to its git root, that carries REAL_CHECKOUT_MARK, or None. With no git root above `start`, every ancestor is searched."""
    root = _git_root(start)
    for d in (start, *start.parents):
        if (d / REAL_CHECKOUT_MARK).is_file():
            return d
        if d == root:
            break
    return None


def _live_targets(
    hook_file: pathlib.Path | None = None, cwd: pathlib.Path | None = None
) -> tuple[str, ...]:
    """The live tier's targets, read from proof-tiers.json (`surfaces.<name>.live`) in first-seen order, so a target the map gains is accepted without a second list to edit (the `vm` target left a hand-kept tuple stale). The map is found by `_find_proof_tiers`. A fixture tree without the map reads `DEFAULT_LIVE_TARGETS`; a real checkout without it (the hook's tree or the cwd's repository carries `REAL_CHECKOUT_MARK`, `_real_checkout`) raises FileNotFoundError naming the checkout, and an unreadable map is an error, never an empty tier."""
    import wl_core

    hook = hook_file or pathlib.Path(__file__).resolve()
    start = cwd or pathlib.Path(wl_core.project_start()).resolve()
    try:
        path = _find_proof_tiers(hook, start)
    except FileNotFoundError as exc:
        # Only a fixture tree falls back: a real checkout carries scripts/ci-runner/gates.lock.json (REAL_CHECKOUT_MARK, in the repository root's scripts/, apart from the map under .ci/config/), and one that lost the map raises, whether the hook file sits in it or a private hook copy reads it as the cwd's repository. The cwd's repository is never read across a repository boundary (`_find_proof_tiers`).
        real = _real_checkout(hook.parent) or _real_checkout(start)
        if real is not None:
            raise FileNotFoundError(
                "%s: %s carries %s, so it is a real checkout and its live targets are never the default"
                % (exc, real, REAL_CHECKOUT_MARK)
            ) from exc
        return DEFAULT_LIVE_TARGETS
    surfaces = json.loads(path.read_text(encoding="utf-8"))["surfaces"]
    return tuple(dict.fromkeys(t for s in surfaces.values() for t in s["live"]))


LIVE_TARGETS = _live_targets()
# Targets a plan might reach for that the operator ruling of 2026-10-27 shut out of the live tier, each with the reason the refusal names.
REFUSED_TARGETS = {
    "edge": "edge is not a live-proof target (operator ruling 2026-10-27: bench and hostinger only)",
    "stable": "stable is CI/CD-only and never a live-proof target (operator ruling 2026-10-27)",
}

FIELD = "Depends-On"
NO_DEP = "no-dep"
REASON_MIN = 12
# Words that say nothing about WHY a plan stands alone. Compared after lowercasing and stripping punctuation.
VAGUE_REASONS = frozenset({"none", "n/a", "na", "tbd", "nothing", "no", "nil", "-", "todo"})

STUB_STATUS = "moved"
REMOVED_STATUS = "removed"

STATUS_RE = re.compile(r"^\*{0,2}Status\*{0,2}:[ \t]*([A-Za-z-]+)", re.MULTILINE)
MOVED_TO_RE = re.compile(r"^Moved-To:[ \t]*(\S+)[ \t]*$", re.MULTILINE)
# A plan basename, optionally with a task ref. The ref is a stable box id (`T3`, `R20260925.5`) or an 8-hex box signature.
TOKEN_RE = re.compile(r"^(PLAN-[A-Za-z0-9._-]+\.md)(?:#([A-Za-z0-9._-]+))?$")
# The separator between a value and its reason: `--` or an em dash, each surrounded by whitespace.
REASON_SPLIT_RE = re.compile(r"\s+(?:--|\u2014)\s+")
NO_DEP_RE = re.compile(r"^no-dep(?:\s+(?:--|\u2014)(?:\s+(.*))?)?$")
# The X value grammars, applied to the text after `Key: ` (PLAN-plan-priority-concurrency.md section 1).
PRIORITY_VALUE_RE = re.compile(r"^(P[0-3])(?: \((operator)\))?(?: (?:--|\u2014) (\S.*))?$")
CONCURRENCY_VALUE_RE = re.compile(r"^(parallel|exclusive)(?: (?:--|\u2014) (\S.*))?$")
OWNS_NONE_RE = re.compile(r"^none(?:\s+(?:--|\u2014)(?:\s+(.*))?)?$")
# The Revalidated value: `<date> @ <sha>` with an optional ` -- reason`.
REVALIDATED_VALUE_RE = re.compile(
    r"^(\d{4}-\d{2}-\d{2}) @ ([0-9a-f]{12,40})(?: (?:--|\u2014) (\S.*))?$"
)
# The `none` reason's citations: a mirror of wl_planfile.RULING_ID_RE and RULING_QUOTE_RE, which this module cannot import at load time (stdlib only). test-plandeps.py compares the patterns.
LIVE_RULING_ID_RE = re.compile(r"#([0-9a-f]{12}|[0-9a-f]{8})\b")
LIVE_RULING_QUOTE_RE = re.compile(r'"([^"]{12,})"[ \t]+in[ \t]+`?([^\s`]+)`?')
# An Owns item's optional trailing note: `path (new)`, `file.ts (one mount line)`.
OWNS_NOTE_RE = re.compile(r"^(\S+)(?:\s+\(([^()]*)\))?$")
# A worklist item implements a plan box when the plan's basename is IMMEDIATELY followed by ` [<8hex>]`, the existing `PLAN-x.md [41f56150]` convention. A bare mention links nothing.
LINK_RE = re.compile(r"(PLAN-[A-Za-z0-9._-]+\.md) \[([0-9a-f]{8})\]")
PLAN_CITE_RE = re.compile(r"\bPLAN-[A-Za-z0-9._-]+\.md\b")
# A mirror of plan_lifecycle.TOMBSTONE_ROW_RE: that module lives under `.ci` and this one must import with `.claude` alone. test_gate_plan_deps.py compares the two.
TOMBSTONE_ROW_RE = re.compile(
    r"^\|[ \t]*`(?P<rel>[^`]+)`[ \t]*\|(?P<title>[^|]*)\|(?P<seen>[^|]*)\|"
    r"(?P<expired>[^|]*)\|[ \t]*`(?P<blob>[0-9a-f]{40})`[ \t]*\|[ \t]*$",
    re.MULTILINE,
)
# Lines that end the header block for the outside-window scan: a section heading, a fence or a checkbox. A `Depends-On:` quoted in the body (this plan's own section 1 does it in a fence) is not a header line.
_BODY_START_RE = re.compile(r"^(?:## |```|~~~|\s*- \[)")

# Finding codes shared by the gate and the guard. D8 (vacuity) is the gate's alone; D9 (a task edge whose box no longer exists) is T12's.
D_MISSING = "D1"
D_MALFORMED = "D2"
D_DANGLING = "D3"
D_WITHDRAWN = "D4"
D_SELF = "D5"
D_CYCLE = "D6"
D_AMBIGUOUS = "D7"
D_TASK = "D9"
# The X findings (PLAN-plan-priority-concurrency.md section 6b). D8 is the gate's vacuity floor; D17 (an operator Priority removed or demoted since the merge-base) is the gate's alone, because only it can see the base.
D_PRIORITY_MISSING = "D10"
D_PRIORITY_MALFORMED = "D11"
D_CONCURRENCY = "D12"
D_OWNS = "D13"
D_OWNS_GLOB = "D14"
D_UNIVERSAL = "D15"
D_WINDOW = "D16"
D_OPERATOR_DEMOTED = "D17"
# The live-proof findings this module and the guard can name; the gate's LP3-LP7 need the boxes and the receipt ledger. LP1: missing, malformed, emphasised, duplicated or outside the window. LP2: a `none` whose cited ruling does not resolve.
LP_GRAMMAR = "LP1"
LP_WAIVER = "LP2"

# Resolution states of one token.
LIVE = "live"
COMPLETE = "complete"
WITHDRAWN = "withdrawn"
DANGLING = "dangling"
AMBIGUOUS = "ambiguous"

_OPEN_ITEM_STATES = (" ", ">", "?")


# --------------------------------------------------------------------------- The grammar.


@dataclasses.dataclass(frozen=True)
class Edge:
    """One `Depends-On:` token. `task` is None for a whole-plan edge."""

    plan: str
    task: str | None = None

    def __str__(self) -> str:
        return self.plan if self.task is None else "%s#%s" % (self.plan, self.task)


@dataclasses.dataclass(frozen=True)
class DependsOn:
    """A parsed `Depends-On:` value. `no_dep` is the reason when the plan declared none, else ""."""

    edges: tuple[Edge, ...] = ()
    no_dep: str = ""
    note: str = ""


@dataclasses.dataclass(frozen=True)
class Field:
    """One header field as found: 1-based line, raw value, parsed value (None when malformed) and its errors."""

    name: str
    lineno: int
    value: str
    parsed: Any
    errors: tuple[str, ...]


@dataclasses.dataclass(frozen=True)
class FieldSpec:
    """How to read one header field. `parse(value) -> (parsed, [error, ...])`."""

    name: str
    window: int
    parse: Callable[[str], tuple[Any, list[str]]]


@dataclasses.dataclass(frozen=True)
class Header:
    """Every declared field of one plan's header. `errors` holds (field, message) pairs for shapes no single value explains: a second line, a line outside the window, an emphasised key."""

    status: str
    moved_to: str
    fields: dict[str, Field]
    errors: tuple[tuple[str, str], ...]

    def get(self, name: str) -> Field | None:
        return self.fields.get(name)

    @property
    def depends(self) -> DependsOn | None:
        """The parsed Depends-On value, or None when absent or malformed."""
        f = self.fields.get(FIELD)
        return f.parsed if f is not None else None

    @property
    def priority(self) -> Priority | None:
        f = self.fields.get(PRIORITY)
        return f.parsed if f is not None else None

    @property
    def concurrency(self) -> Concurrency | None:
        f = self.fields.get(CONCURRENCY)
        return f.parsed if f is not None else None

    @property
    def owns(self) -> Owns | None:
        f = self.fields.get(OWNS)
        return f.parsed if f is not None else None

    @property
    def revalidated(self) -> Revalidated | None:
        f = self.fields.get(REVALIDATED)
        return f.parsed if f is not None else None

    @property
    def live_proof(self) -> LiveProof | None:
        f = self.fields.get(LIVE_PROOF)
        return f.parsed if f is not None else None

    def field_errors(self, name: str) -> list[str]:
        """Every error for one field: its value's and the structural ones."""
        out = [msg for fname, msg in self.errors if fname == name]
        f = self.fields.get(name)
        if f is not None:
            out.extend(f.errors)
        return out


def _reason_errors(reason: str, what: str, why: str = "say WHY the plan stands alone") -> list[str]:
    reason = (reason or "").strip()
    if not reason:
        return ["%s needs a reason after `--`" % what]
    errors = []
    if len(reason) < REASON_MIN:
        errors.append("%s reason %r is under %d characters; %s" % (what, reason, REASON_MIN, why))
    if reason.lower().strip(" .,;:!?`'\"") in VAGUE_REASONS:
        errors.append("%s reason %r is a placeholder, not a reason" % (what, reason))
    return errors


def parse_depends(value: str) -> tuple[DependsOn | None, list[str]]:
    """(DependsOn, []) for a valid value, (None, [error, ...]) otherwise. Every malformed sub-shape of section 1 has its own message."""
    value = (value or "").strip()
    if not value:
        return None, ["the value is empty; write a list of plans or `no-dep -- <reason>`"]
    m = NO_DEP_RE.match(value)
    if m:
        errors = _reason_errors(m.group(1) or "", "`no-dep`")
        return (None, errors) if errors else (DependsOn(no_dep=m.group(1).strip()), [])
    parts = REASON_SPLIT_RE.split(value, maxsplit=1)
    listed = parts[0]
    note = parts[1].strip() if len(parts) > 1 else ""
    errors = []
    edges: list[Edge] = []
    seen = set()
    for raw in listed.split(","):
        tok = raw.strip()
        if not tok:
            errors.append("an empty token (a leading, trailing or doubled comma)")
            continue
        if tok.lower().startswith(NO_DEP):
            errors.append("`no-dep` mixed with a list; a plan either depends or does not")
            continue
        if "/" in tok and TOKEN_RE.match(tok.rsplit("/", 1)[-1]):
            errors.append(
                "%r is a path; name the bare basename %r, which survives the move at close"
                % (tok, tok.rsplit("/", 1)[-1])
            )
            continue
        tm = TOKEN_RE.match(tok)
        if not tm:
            errors.append(
                "%r is not a plan basename (`PLAN-<slug>.md`, optionally `#<task>`)" % tok
            )
            continue
        edge = Edge(tm.group(1), tm.group(2))
        if edge in seen:
            errors.append("%s is listed twice" % edge)
            continue
        seen.add(edge)
        edges.append(edge)
    if errors:
        return None, errors
    return DependsOn(edges=tuple(edges), note=note), []


@dataclasses.dataclass(frozen=True)
class Priority:
    """A parsed `Priority:`. `level` 0 is most urgent; `operator` is True only for the `(operator)` marker."""

    level: int
    operator: bool = False
    reason: str = ""

    def __str__(self) -> str:
        out = "P%d" % self.level
        if self.operator:
            out += " (%s)" % OPERATOR_MARK
        return out + (" -- %s" % self.reason if self.reason else "")


@dataclasses.dataclass(frozen=True)
class Concurrency:
    mode: str
    reason: str = ""

    @property
    def exclusive(self) -> bool:
        return self.mode == EXCLUSIVE


@dataclasses.dataclass(frozen=True)
class Owns:
    """A parsed `Owns:`. `globs` is empty exactly when the plan declared `none -- <reason>`, and `none` holds that reason. `notes` maps a glob to its parenthesised note."""

    globs: tuple[str, ...] = ()
    none: str = ""
    notes: tuple[tuple[str, str], ...] = ()


@dataclasses.dataclass(frozen=True)
class Revalidated:
    """A parsed `Revalidated:`: the ISO date, the merge-base sha (12-40 lowercase hex) and an optional note."""

    date: str
    sha: str
    note: str = ""


def parse_revalidated(value: str) -> tuple[Revalidated | None, list[str]]:
    value = (value or "").strip()
    m = REVALIDATED_VALUE_RE.match(value)
    if not m:
        return None, ["%r is not `YYYY-MM-DD @ <12-40 lowercase hex sha> [-- <note>]`" % value]
    try:
        datetime.date.fromisoformat(m.group(1))
    except ValueError:
        return None, ["%r is not a calendar date" % m.group(1)]
    return Revalidated(m.group(1), m.group(2), (m.group(3) or "").strip()), []


@dataclasses.dataclass(frozen=True)
class LiveProof:
    """A parsed `Live-Proof:`. `targets` is empty exactly when the plan declared `none`; then `ruling_ids` and `ruling_quotes` hold the citations its reason carries (at least one)."""

    targets: tuple[str, ...] = ()
    reason: str = ""
    ruling_ids: tuple[str, ...] = ()
    ruling_quotes: tuple[tuple[str, str], ...] = ()

    @property
    def none(self) -> bool:
        return not self.targets


def parse_live_proof(value: str) -> tuple[LiveProof | None, list[str]]:
    """(LiveProof, []) for `<target>[, <target>...] -- <reason>` or `none -- <reason citing a ruling>`, else (None, [error, ...])."""
    value = (value or "").strip()
    if not value:
        empty = "the value is empty; write `bench|hostinger[, ...] -- <reason>` or `none -- <reason citing a ruling>`"
        return None, [empty]
    parts = REASON_SPLIT_RE.split(value, maxsplit=1)
    listed = parts[0].strip()
    reason = parts[1].strip() if len(parts) > 1 else ""
    if listed == LIVE_NONE:
        errors = _reason_errors(reason, "`none`", "say why no live run is owed")
        ids = tuple(LIVE_RULING_ID_RE.findall(reason))
        quotes = tuple(LIVE_RULING_QUOTE_RE.findall(reason))
        if reason and not ids and not quotes:
            errors.append(
                "`none` cites no ruling: name a closed worklist item (`#<id>`) or a committed "
                'operator quote (`"<quote>" in <path>`) in the reason (operator ruling 2 of '
                "PLAN-tested-on-bench.md)"
            )
        if errors:
            return None, errors
        return LiveProof(reason=reason, ruling_ids=ids, ruling_quotes=quotes), []
    errors = []
    targets: list[str] = []
    for raw in listed.split(","):
        tok = raw.strip()
        if not tok:
            errors.append("an empty target (a leading, trailing or doubled comma)")
            continue
        if tok.lower() == LIVE_NONE:
            errors.append("`none` mixed with targets; a plan either owes a live run or does not")
            continue
        if tok in REFUSED_TARGETS:
            errors.append("%r: %s" % (tok, REFUSED_TARGETS[tok]))
            continue
        if tok not in LIVE_TARGETS:
            errors.append(
                "%r is not a live target; the targets are %s, comma-separated"
                % (tok, " and ".join(LIVE_TARGETS))
            )
            continue
        if tok in targets:
            errors.append("%s is listed twice" % tok)
            continue
        targets.append(tok)
    errors.extend(_reason_errors(reason, "the target list", "say what the live run proves"))
    if errors:
        return None, errors
    return LiveProof(targets=tuple(targets), reason=reason), []


def live_proof_findings(header: Header, required: bool) -> list[tuple[str, str]]:
    """[(LP1, message)] for one plan's `Live-Proof:` line: every structural and value error, plus a missing line when `required`. Pure; the `none` citation is resolved by `resolve_live_proof_waiver`, not here."""
    out = [(LP_GRAMMAR, "%s: %s" % (LIVE_PROOF, msg)) for msg in header.field_errors(LIVE_PROOF)]
    if required and header.get(LIVE_PROOF) is None and not out:
        out.append(
            (
                LP_GRAMMAR,
                "no `%s:` line in the first %d lines, and the plan's Owns hit a deployable surface"
                % (LIVE_PROOF, X_HEADER_LINES),
            )
        )
    return out


def resolve_live_proof_waiver(
    root: str | os.PathLike[str], rel: str, proof: LiveProof, item_states: dict[str, str]
) -> tuple[bool, str]:
    """(ok, why) for a `none` declaration's citations, through `wl_planfile.resolve_ruling` (imported lazily): every cited item must be closed and every quote must occur in its non-plan file. A target list needs no waiver and resolves True."""
    if not proof.none:
        return True, "targets declared"
    import wl_planfile

    ok, why = wl_planfile.resolve_ruling(root, rel, "Ruling: %s\n" % proof.reason, item_states)
    return ok, why.replace("`Ruling:`", "`%s: none`" % LIVE_PROOF)


def parse_priority(value: str) -> tuple[Priority | None, list[str]]:
    value = (value or "").strip()
    m = PRIORITY_VALUE_RE.match(value)
    if not m:
        return None, [
            "%r is not `P0`-`P3`, optionally ` (operator)`, optionally ` -- <reason>`" % value
        ]
    return Priority(int(m.group(1)[1]), bool(m.group(2)), (m.group(3) or "").strip()), []


def parse_concurrency(value: str) -> tuple[Concurrency | None, list[str]]:
    value = (value or "").strip()
    m = CONCURRENCY_VALUE_RE.match(value)
    if not m:
        return None, ["%r is not `parallel [-- <reason>]` or `exclusive -- <reason>`" % value]
    mode, reason = m.group(1), (m.group(2) or "").strip()
    if mode == EXCLUSIVE:
        errors = _reason_errors(reason, "`exclusive`", "say WHY it stops every other plan")
        if errors:
            return None, errors
    return Concurrency(mode, reason), []


def parse_owns(value: str) -> tuple[Owns | None, list[str]]:
    """The comma list, or `none -- <reason>`. Only the list SHAPE is judged here; whether each glob is legal is `wl_planconc.normalize_owns`' question (finding D14)."""
    value = (value or "").strip()
    if not value:
        return None, ["the value is empty; list the globs this plan edits, or `none -- <reason>`"]
    m = OWNS_NONE_RE.match(value)
    if m:
        errors = _reason_errors(m.group(1) or "", "`none`", "say why the plan edits no file")
        if errors:
            return None, errors
        return Owns(none=m.group(1).strip()), []
    errors = []
    globs: list[str] = []
    notes: list[tuple[str, str]] = []
    for raw in _split_owns(value):
        item = raw.strip()
        if not item:
            errors.append("an empty item (a leading, trailing or doubled comma)")
            continue
        if item.lower().startswith(OWNS_NONE + " "):
            errors.append("`none` mixed with a list; a plan either owns files or owns none")
            continue
        im = OWNS_NOTE_RE.match(item)
        if not im:
            errors.append(
                "%r is not one glob with an optional `(note)`; separate globs with commas" % item
            )
            continue
        glob = im.group(1)
        if glob in globs:
            errors.append("%s is listed twice" % glob)
            continue
        globs.append(glob)
        if im.group(2):
            notes.append((glob, im.group(2).strip()))
    if errors:
        return None, errors
    return Owns(globs=tuple(globs), notes=tuple(notes)), []


def _split_owns(value: str) -> list[str]:
    """Split on commas that are outside `{...}` and `(...)`, so `a/{b,c}.py` and `x.ts (a, b only)` stay whole."""
    out: list[str] = []
    cur: list[str] = []
    depth = 0
    for ch in value:
        if ch in "{(":
            depth += 1
        elif ch in "})":
            depth = max(0, depth - 1)
        if ch == "," and depth == 0:
            out.append("".join(cur))
            cur = []
            continue
        cur.append(ch)
    out.append("".join(cur))
    return out


FIELD_SPECS: dict[str, FieldSpec] = {
    FIELD: FieldSpec(FIELD, HEADER_LINES, parse_depends),
    PRIORITY: FieldSpec(PRIORITY, X_HEADER_LINES, parse_priority),
    CONCURRENCY: FieldSpec(CONCURRENCY, X_HEADER_LINES, parse_concurrency),
    OWNS: FieldSpec(OWNS, X_HEADER_LINES, parse_owns),
    REVALIDATED: FieldSpec(REVALIDATED, X_HEADER_LINES, parse_revalidated),
    LIVE_PROOF: FieldSpec(LIVE_PROOF, X_HEADER_LINES, parse_live_proof),
}


@functools.cache
def _key_re(name: str) -> re.Pattern[str]:
    return re.compile(r"^%s:[ \t]*(.*?)[ \t]*$" % re.escape(name))


@functools.cache
def _emph_re(name: str) -> re.Pattern[str]:
    return re.compile(r"^\*{1,2}%s\*{0,2}:|^%s\*{1,2}:" % (re.escape(name), re.escape(name)))


#: How many distinct plan texts `parse_header` remembers under the default specs; the tree holds about 256 plans, and a `Graph.load` head and a whole-file read of one plan are two texts.
HEADER_CACHE = 1024


def parse_header(text: str, specs: dict[str, FieldSpec] | None = None) -> Header:
    """Every field in `specs` (default `FIELD_SPECS`) read from `text`'s header. Pure: no filesystem.

    A field counts when its line is anchored at column 0 in the first `spec.window` lines. The first occurrence is parsed; a second one anywhere in the header block, one past the window, or an emphasised key (`**Depends-On:**`) is a structural error in `Header.errors`. The header block ends at the first section heading, fence or checkbox.

    Under the default specs the answer is memoized on the text (`_parse_default`): every `Graph` parses every plan, and one `check_plan_record.py --rendered-only` run built 68 graphs and 21,284 headers before its graph was shared (measured 2026-11-19). Each call gets its own `fields` dict, so a caller that edits it cannot change the next caller's header. Explicit `specs` are never cached.
    """
    if specs is None:
        cached = _parse_default(text or "")
        return dataclasses.replace(cached, fields=dict(cached.fields))
    return _parse_header(text, specs)


@functools.lru_cache(maxsize=HEADER_CACHE)
def _parse_default(text: str) -> Header:
    return _parse_header(text, FIELD_SPECS)


def _parse_header(text: str, specs: dict[str, FieldSpec]) -> Header:
    lines = (text or "").splitlines()
    head = "\n".join(lines[:STATUS_LINES])
    sm = STATUS_RE.search(head)
    status = sm.group(1).strip().lower() if sm else ""
    mm = MOVED_TO_RE.search(head)
    moved_to = mm.group(1).strip() if mm else ""
    fields: dict[str, Field] = {}
    errors: list[tuple[str, str]] = []
    for name, spec in specs.items():
        key = _key_re(name)
        emph = _emph_re(name)
        for idx, line in enumerate(lines):
            if _BODY_START_RE.match(line):
                break
            lineno = idx + 1
            if emph.match(line):
                errors.append(
                    (
                        name,
                        "line %d spells the key with emphasis; write a plain `%s:`"
                        % (lineno, name),
                    )
                )
                continue
            km = key.match(line)
            if not km:
                continue
            if lineno > spec.window:
                errors.append(
                    (
                        name,
                        "line %d is outside the %d-line header window; move `%s:` up next to `Status:`"
                        % (lineno, spec.window, name),
                    )
                )
                continue
            if name in fields:
                errors.append(
                    (
                        name,
                        "a second `%s:` line at %d (the first is at %d)"
                        % (name, lineno, fields[name].lineno),
                    )
                )
                continue
            parsed, perrs = spec.parse(km.group(1))
            fields[name] = Field(name, lineno, km.group(1), parsed, tuple(perrs))
    return Header(status=status, moved_to=moved_to, fields=fields, errors=tuple(errors))


def is_stub_header(header: Header) -> bool:
    """A pointer rather than a document: `Status: moved` AND `Moved-To:`, the plan_lifecycle.is_stub rule."""
    return header.status == STUB_STATUS and bool(header.moved_to)


def finished_states() -> frozenset[str]:
    """`wl_planfile.FINISHED_STATES`, imported lazily. ImportError propagates: a caller that cannot tell finished from live must say so, not guess."""
    import wl_planfile

    return wl_planfile.FINISHED_STATES


def set_header(text: str, value: str) -> str:
    """`text` with its `Depends-On:` line replaced, or inserted right after `Status:`. ValueError when the header has no `Status:` line to anchor on.

    Every other line keeps its bytes, so on a well-formed header the diff is exactly one added or one changed line; a duplicate, emphasised or out-of-window `Depends-On:` line is removed as part of the fix.
    """
    new_line = "%s: %s" % (FIELD, value.strip())
    lines = text.splitlines(keepends=True)
    key = _key_re(FIELD)
    emph = _emph_re(FIELD)
    hits = []
    for idx, line in enumerate(lines):
        bare = line.rstrip("\r\n")
        if _BODY_START_RE.match(bare):
            break
        if key.match(bare) or emph.match(bare):
            hits.append(idx)
    keep = next((i for i in hits if i < HEADER_LINES), None)
    if keep is not None:
        ending = lines[keep][len(lines[keep].rstrip("\r\n")) :] or "\n"
        lines[keep] = new_line + ending
    # Every other `Depends-On:` line in the header block (a second one, one past the window, an emphasised one) is the malformation being fixed, so it goes.
    for idx in reversed(hits):
        if idx != keep:
            del lines[idx]
    if keep is not None:
        return "".join(lines)
    for idx, line in enumerate(lines[:STATUS_LINES]):
        if STATUS_RE.match(line):
            ending = line[len(line.rstrip("\r\n")) :] or "\n"
            if not line.endswith(("\n", "\r")):
                lines[idx] = line + ending
            lines.insert(idx + 1, new_line + ending)
            return "".join(lines)
    # A STATUS-LESS COMPANION (e.g. PLAN-retire-bash-oracles.A0.md: an HTML provenance comment, then the `# ` title, no header block) is still a required plan, so it anchors on its title instead. Without this the gate required a line the verb refused to write (2026-09-25).
    for idx, line in enumerate(lines[:STATUS_LINES]):
        if line.startswith("# "):
            ending = line[len(line.rstrip("\r\n")) :] or "\n"
            lines.insert(idx + 1, new_line + ending)
            return "".join(lines)
    raise ValueError(
        "no `Status:` line or `# ` title in the first %d lines to insert after" % STATUS_LINES
    )


_HEAD_KEY_RE = re.compile(r"^[A-Za-z][A-Za-z-]*:[ \t]")


def header_block_end(lines: list[str]) -> int:
    """The index AFTER the last line of the header block: the contiguous non-blank run that starts at `Status:` (or, for a Status-less companion, right after its `# ` title). A wrapped continuation line belongs to the block, so nothing is inserted between a field and its own second line."""
    start = None
    for idx, line in enumerate(lines[:STATUS_LINES]):
        if STATUS_RE.match(line.rstrip("\r\n")):
            start = idx
            break
    if start is None:
        for idx, line in enumerate(lines[:STATUS_LINES]):
            if line.startswith("# "):
                start = idx
                break
    if start is None:
        raise ValueError(
            "no `Status:` line or `# ` title in the first %d lines to anchor on" % STATUS_LINES
        )
    end = start + 1
    while end < len(lines):
        bare = lines[end].rstrip("\r\n")
        if not bare.strip() or bare.startswith("#") or _BODY_START_RE.match(bare):
            break
        end += 1
    return end


def set_x(text: str, fields: dict[str, str]) -> str:
    """`text` with each named X field (`Priority`, `Concurrency`, `Owns`) set to its value. Pure; values are not validated here (the callers run `parse_header` on the result).

    An existing line inside the X window is replaced IN PLACE, and any second, emphasised or out-of-window copy is removed. A missing field is APPENDED directly after the header block (section 1 placement), in the order Priority, Concurrency, Owns, so no existing field changes its line number. ValueError when a field name is not an X field, when there is nothing to anchor on, or when a field would land past `X_HEADER_LINES`.
    """
    unknown = sorted(set(fields) - set(X_FIELDS))
    if unknown:
        raise ValueError("not an X field: %s" % ", ".join(unknown))
    lines = text.splitlines(keepends=True)
    if lines and not lines[-1].endswith(("\n", "\r")):
        lines[-1] += "\n"
    missing = []
    for name in X_FIELDS:
        if name not in fields:
            continue
        new_line = "%s: %s" % (name, fields[name].strip())
        key, emph = _key_re(name), _emph_re(name)
        hits = []
        for idx, line in enumerate(lines):
            bare = line.rstrip("\r\n")
            if _BODY_START_RE.match(bare):
                break
            if key.match(bare) or emph.match(bare):
                hits.append(idx)
        keep = next((i for i in hits if i < X_HEADER_LINES and key.match(lines[i])), None)
        if keep is not None:
            ending = lines[keep][len(lines[keep].rstrip("\r\n")) :] or "\n"
            lines[keep] = new_line + ending
        for idx in reversed(hits):
            if idx != keep:
                del lines[idx]
        if keep is None:
            missing.append(new_line)
    if missing:
        end = header_block_end(lines)
        for offset, new_line in enumerate(missing):
            lines.insert(end + offset, new_line + "\n")
    out = "".join(lines)
    header = parse_header(out)
    late = [n for n in fields if n not in header.fields]
    if late:
        raise ValueError(
            "%s would land past line %d, outside the X window; shorten the header block above it"
            % (", ".join(late), X_HEADER_LINES)
        )
    return out


def linked_plan(text: str) -> str | None:
    """The plan basename a worklist item implements, from the `PLAN-x.md [<8hex>]` convention (plan-deps section 2c), or None. The first link wins; a bare mention links nothing."""
    m = LINK_RE.search(text or "")
    return m.group(1) if m else None


# --------------------------------------------------------------------------- The graph.


@dataclasses.dataclass(frozen=True)
class PlanInfo:
    rel: str
    header: Header

    @property
    def base(self) -> str:
        return self.rel.rsplit("/", 1)[-1]

    @property
    def folder(self) -> str:
        return self.rel.rsplit("/", 1)[0] if "/" in self.rel else ""

    @property
    def stub(self) -> bool:
        return is_stub_header(self.header)


@dataclasses.dataclass(frozen=True)
class Target:
    """What one token resolves to. `rel` is the real plan file, or the tombstone's recorded path, or ""."""

    token: str
    state: str
    rel: str = ""
    status: str = ""
    detail: str = ""


# --------------------------------------------------------------------------- Task edges (PLAN-plan-dependencies.md T12): a stable id on the box.

TASK_DONE = "done"
TASK_OPEN = "open"
TASK_MISSING = "missing"
# A box's explicit id is its FIRST token when that has the shape of the corpus's own ids: `T3`, `T12`, `P2.4`, `W11-B`, `R20260924.3`, or an all-capital prefix of two to four letters joined by hyphens to further segments, `SU-MA`, `SU-L1m`, `AG-OP-L1`, `LP-bench`. A bare word never is one (`Re-run` has a mixed-case prefix, `A-B` a one-letter one), so prose cannot be mistaken for an id. Emphasis is already stripped by `wl_planrec.open_boxes`. The hyphenated form came in on 2026-12-12: SU-ME's `Depends on: SU-MA, SU-MB, SU-MC, SU-MD.` read as a clause naming nothing, and IDLE CAPACITY named the box ready while all four were open. `BOX_ID_PATTERN` is the one grammar the box id, the `Depends on:` refs and `wl_survey.AFTER_RE` read.
BOX_ID_PATTERN = r"[A-Z][A-Za-z]{0,3}\d[\w.\-]*|[A-Z]{2,4}(?:-[A-Za-z0-9]+)+"
BOX_ID_RE = re.compile(r"^(%s)" % BOX_ID_PATTERN)
TICKED_RE = re.compile(r"^\s+\(ticked\)")
BOX_LINE_RE = re.compile(r"^\s*[-*] \[[ xX?>]\]")
# How many nearest boxes a D9 message names.
SUGGEST_MAX = 2


@dataclasses.dataclass(frozen=True)
class Box:
    """One checklist box of a plan: its explicit `id` ("" when it has none), the content `sig` (`wl_planrec.box_sig`), the text, whether it is `done`, and whether a `(ticked)` evidence line follows it."""

    id: str
    sig: str
    body: str
    done: bool
    ticked: bool
    line: int


@dataclasses.dataclass(frozen=True)
class TaskVerdict:
    state: str
    box: Box | None = None
    detail: str = ""


def box_id(body: str) -> str:
    m = BOX_ID_RE.match(body.strip())
    return m.group(1).rstrip(".:-,;)") if m else ""


def _block_ticked(lines: list[str], i: int) -> bool:
    """Whether the box at line `i` carries a `(ticked)` line anywhere in its own block: the indented lines under it, blank lines included, up to an unindented line or the next box. A fixed three-line window missed an evidence line written under a longer box (CS7, FR12 and U18 on 2026-12-20, so DR31 read FR12 as ticked without evidence)."""
    for line in lines[i + 1 :]:
        if not line.strip():
            continue
        if not line[:1].isspace() or BOX_LINE_RE.match(line):
            return False
        if TICKED_RE.match(line):
            return True
    return False


def plan_boxes(text: str) -> list[Box]:
    """`_plan_boxes(text)`, sorted once per process and text while the box parser is the same one; each caller gets its own list of frozen boxes."""
    try:
        rec = importlib.import_module("wl_planrec")
        return list(_plan_boxes_kept(text, rec.open_boxes, rec.done_boxes))
    except (ImportError, AttributeError, ValueError, TypeError):
        return []


@functools.lru_cache(maxsize=512)
def _plan_boxes_kept(text: str, _opens, _dones) -> tuple[Box, ...]:
    return tuple(_plan_boxes(text))


def _plan_boxes(text: str) -> list[Box]:
    """Every box of a plan in file order, through the real box parser (`wl_planrec.open_boxes` / `done_boxes`, loaded by name because that module imports this one). [] when the parser cannot be loaded: a task edge then never resolves, which fails closed."""
    try:
        rec = importlib.import_module("wl_planrec")
        opens = rec.open_boxes(text)
        dones = rec.done_boxes(text)
    except (ImportError, AttributeError, ValueError, TypeError):
        return []
    lines = text.splitlines()
    boxes = [Box(box_id(b), sig, b, False, False, i) for i, _l, b, sig in opens]
    boxes += [
        Box(
            box_id(b),
            sig,
            b,
            True,
            _block_ticked(lines, i),
            i,
        )
        for i, _l, b, sig in dones
    ]
    return sorted(boxes, key=lambda b: b.line)


def _closest(boxes: list[Box], task: str) -> str:
    """The boxes nearest to a task ref that no longer resolves, by id similarity, as `id  text`; the first open boxes when nothing is near. The ref of a signature edge is a hash with no text to compare, which is why ids exist."""
    scored = sorted(
        boxes,
        key=lambda b: (
            -difflib.SequenceMatcher(None, task.lower(), (b.id or b.sig).lower()).ratio(),
            b.done,
        ),
    )
    near = [
        b
        for b in scored
        if difflib.SequenceMatcher(None, task.lower(), (b.id or b.sig).lower()).ratio() >= 0.4
    ]
    pick = (near or [b for b in boxes if not b.done] or boxes)[:SUGGEST_MAX]
    return "; ".join(
        b.body[:70] if b.id and b.body.startswith(b.id) else "%s  %s" % (b.sig, b.body[:70])
        for b in pick
    )


# --------------------------------------------------------------------------- Per-box Depends-on (agent/plans/PLAN-idle-writer-capacity.md D3, operator ruling R4 of 2026-11-09).

# A box's own `Depends on:` clause, on its line or a continuation line. The clause ends at a sentence period (one followed by a space or the line end, so `PLAN-y.md` keeps its dot), a `;` or a `(`: `Depends on: PF3; lands after PF8` names PF3 alone, and `PF1, PF2 (JSON contract)` names PF1 and PF2. The header field is `Depends-On:` with a hyphen and never matches.
BOX_DEPENDS_RE = re.compile(r"\bDepends on:[ \t]*((?:[^.;(\n]|\.(?=\S))*)", re.IGNORECASE)
_BOX_REF_RE = re.compile(
    r"(PLAN-[A-Za-z0-9_-][A-Za-z0-9._-]*?\.md(?:#[A-Za-z0-9][\w.\-]*)?)"
    r"|(?<![\w-])(%s)" % BOX_ID_PATTERN
)
_BOX_RANGE_RE = re.compile(r"^([A-Z][A-Za-z]{0,3})(\d+)-\1(\d+)$")
# The longest range a clause may expand: a typo (`T1-T9000`) must not become nine thousand refs.
_BOX_RANGE_MAX = 64
_BOX_START_RE = re.compile(r"^\s*[-*+]\s+\[[ xX?>]\]\s+\S")


def box_depends(block: str) -> tuple[str, ...] | None:
    """The refs a box's own `Depends on:` clause names, or None when the box states no clause. `none` (and a clause naming only a merge) is the empty tuple. Same-plan ids come back bare (`S2`), ranges expanded (`SC5-SC8` to SC5..SC8), other plans as their token (`PLAN-y.md`, `PLAN-y.md#T3`). A merge phrase is no ref: whether a box waits for the merge is `wl_planenforce.after_merge`'s question."""
    clauses = [m.group(1) for m in BOX_DEPENDS_RE.finditer(re.sub(r"[*`]+", "", block or ""))]
    if not clauses:
        return None
    out: list[str] = []
    for clause in clauses:
        if clause.strip().lower().startswith(OWNS_NONE):
            continue
        out.extend(r for r in clause_refs(clause) if r not in out)
    return tuple(out)


def clause_refs(clause: str) -> list[str]:
    """The box refs of one clause of prose, in order and once each: same-plan ids bare (a range `SC5-SC8` expanded), other plans as their token."""
    out: list[str] = []
    for m in _BOX_REF_RE.finditer(clause):
        if m.group(1):
            refs = [m.group(1)]
        else:
            tok = m.group(2).rstrip(".-")
            rng = _BOX_RANGE_RE.match(tok)
            lo, hi = (int(rng.group(2)), int(rng.group(3))) if rng else (0, -1)
            if rng and lo <= hi and hi - lo < _BOX_RANGE_MAX:
                refs = ["%s%d" % (rng.group(1), n) for n in range(lo, hi + 1)]
            else:
                refs = [tok]
        out.extend(r for r in refs if r not in out)
    return out


# The `Trigger:` sub-line of a contingency box (agent/plans/PLAN-box-lease-binding.md D6): an indented line under the box, never on the box line, so the box's signature does not change.
_TRIGGER_SUBLINE_RE = re.compile(r"^\s+(?:[-*+]\s+)?Trigger:[ \t]*(\S[^\n]*)$", re.MULTILINE)
# The words that make the WHOLE box conditional, judged on the head of its line only: a condition deeper in the text is one branch of the step, which the box does either way. "Only if" counts only as the head's opening words or after "opened", and `contingency` in capitals or as the opening word with punctuation after it, so a box ABOUT contingency boxes is none.
_CONTINGENT_RE = re.compile(
    r"\bCONTINGENCY\b|\A(?i:contingency[ \t]*[,:;(])|(?i:\bconditional:|\(optional\b)"
    r"|(?i:\bopened[ \t]+only[ \t]+(?:if|when)\b)|\A(?i:(?:if and )?only[ \t]+(?:if|when)\b)"
)
CONTINGENT_HEAD_MAX = 80
CONTINGENCY_FINDING = "D6"


def box_trigger(block: str) -> str:
    """The condition of the box's last `Trigger:` sub-line, "" when the box states none."""
    found = _TRIGGER_SUBLINE_RE.findall(block or "")
    return found[-1].strip() if found else ""


def _box_head(body: str) -> str:
    """The first CONTINGENT_HEAD_MAX characters of a box's text after its id and tag."""
    rest = re.sub(r"[*`]+", "", body or "").strip()
    ident = box_id(rest)
    if ident:
        rest = rest[len(ident) :].lstrip(" .:-")
    return re.sub(r"^\[[^\]\n]{1,60}\]\s*", "", rest)[:CONTINGENT_HEAD_MAX]


def contingency_findings(text: str) -> list[tuple[str, str]]:
    """[(CONTINGENCY_FINDING, message)] for every OPEN box whose head reads as conditional and that has no `Trigger:` sub-line, so nothing holds it while its trigger is unfired."""
    out = []
    for box in plan_boxes(text):
        if box.done:
            continue
        m = _CONTINGENT_RE.search(_box_head(box.body))
        if m is None or box_trigger(box_block(text, box.line)):
            continue
        out.append(
            (
                CONTINGENCY_FINDING,
                "box %s reads as conditional (%r) and has no `Trigger: <condition>` sub-line, so it "
                "is listed ready while its trigger is unfired"
                % (box.id or box.sig[:8], m.group(0)),
            )
        )
    return out


# A box that waits on sibling boxes without a `Depends on:` clause: "after WL3 and WL9", "waits on OP1", "waits for OP1, OP2", "once OP1". Only a run of box ids counts, so prose after the word ("after the merge") names no ref.
_WAIT_ID = r"(?:%s)" % BOX_ID_PATTERN
BOX_WAIT_RE = re.compile(
    r"\b(?:after|waits?\s+(?:on|for)|once)\s+(%s(?:\s*(?:,|and|&)\s*%s)*)" % (_WAIT_ID, _WAIT_ID),
    re.IGNORECASE,
)


def box_waits(block: str) -> tuple[str, ...]:
    """The same-plan box ids a box's prose says it comes after (`BOX_WAIT_RE`), ranges not expanded. The `Depends on:` clause is cut out first, so its refs (read by `box_depends`) are not read twice; the prose outside it still counts, and `Graph.box_wait_blockers` holds a box on both. Ids are case-sensitive: `after setup` is no ref."""
    plain = re.sub(r"[*`]+", "", block or "")
    plain = BOX_DEPENDS_RE.sub("", plain)
    out: list[str] = []
    for m in BOX_WAIT_RE.finditer(plain):
        for tok in re.findall(r"(?<![\w-])(%s)" % BOX_ID_PATTERN, m.group(1)):
            ident = tok.rstrip(".-")
            if ident and ident not in out:
                out.append(ident)
    return tuple(out)


def box_block(text: str, line: int) -> str:
    """The box at `line` with its continuation lines (following non-blank lines indented deeper than the box's bullet, up to the next box), emphasis left in place for the caller to strip."""
    lines = (text or "").splitlines()
    if not 0 <= line < len(lines):
        return ""
    indent = len(lines[line]) - len(lines[line].lstrip())
    j = line + 1
    while j < len(lines):
        nxt = lines[j]
        if not nxt.strip() or _BOX_START_RE.match(nxt):
            break
        if len(nxt) - len(nxt.lstrip()) <= indent:
            break
        j += 1
    return "\n".join(lines[line:j])


# --------------------------------------------------------------------------- LP8: a box that waits on GitHub (agent/plans/PLAN-local-first-delivery.md Design L, operator ruling R2 of 2026-11-11: "The planner should really find no way to test/deploy locally to go with github.").

LP_GITHUB_WAIT = "LP8"
GITHUB_ONLY = "GitHub-only"
LOCAL_ROUTE = "Local-route"
# Why a box may wait on GitHub at all: CD (only the release pipeline deploys it), CI parity (the proof IS that CI agrees), native-runner (a platform no local machine has), soak (calendar time on a released channel), preview (a per-PR preview no local deploy reproduces).
GITHUB_ONLY_KINDS = ("CD", "CI parity", "native-runner", "soak", "preview")
GITHUB_WHY_MIN = 20
# The surface map the phrase list and the runner ids live in; read here with `json` alone so the pre-edit guard needs no `.ci` import for LP8.
PROOF_MAP_REL = ".ci/config/proof-tiers.json"
_TAG_RE = re.compile(r"\b(GitHub-only|Local-route):[ \t]*([^\n]*)")
_CORRECTED_RE = re.compile(r"^\s*(?:[-*+]\s+)?\(corrected\b")

# The `Needs:` sub-line (agent/plans/PLAN-push-decoupling.md D3.1, D3.2): what a box waits for before it can start. Never on the box line, whose first 120 normalized characters are its signature (`wl_planrec.box_sig`); an indented sub-line `Needs: <value>`, or a `Needs: <value>` inside an indented `(corrected ...)` line, and the last one wins.
NEEDS = "Needs"
# `none`: provable from a lease or the main checkout as it stands; `bench-deploy`: the branch's code on bench; `verified-vmcheck`: a VERIFIED vm:check receipt on the tree; `pushed-head`: the branch tip on origin. Ordered from the least to the most a box waits for.
NEEDS_VALUES = ("none", "bench-deploy", "verified-vmcheck", "pushed-head")
# The class of each `tiers.live.local_runners` id, which a `Local-route:` correction derives its `Needs:` from. A runner missing here derives `pushed-head` (fails closed: the box keeps waiting for a push); test-plandeps.py holds this map equal to the runner ids of .ci/config/proof-tiers.json.
RUNNER_NEEDS = {
    "deploy-bench": "bench-deploy",
    "bench-cli": "bench-deploy",
    "d1-migrations": "bench-deploy",
    "deploy-proxy-bench": "bench-deploy",
    "enterprise-bench": "bench-deploy",
    "vm-check": "verified-vmcheck",
    "hostinger": "verified-vmcheck",
    "e2e-local": "verified-vmcheck",
    "www-local": "none",
    "win-check": "none",
}
_NEEDS_SUBLINE_RE = re.compile(r"^\s+(?:[-*+]\s+)?Needs:[ \t]*([^\n]*)$")
_NEEDS_ANY_RE = re.compile(r"\bNeeds:[ \t]*([^\n]*)")
# A `Needs:` on the box line is judged only when a value of the grammar follows it, so a box that names the tag in prose (`Parse and derive Needs: beside ...`) is not a finding.
_NEEDS_ON_BOX_RE = re.compile(r"\bNeeds:[ \t]*(?:%s)(?![\w-])" % "|".join(NEEDS_VALUES))
# The phrase scrub drops a `Needs:` value, so `pushed-head` is never searched for a `github_waits` phrase.
_NEEDS_SCRUB_RE = re.compile(r"\bNeeds:[ \t]*[^\s,;)]*")


def runner_needs(route: tuple[str, ...] | list[str]) -> str:
    """The `Needs:` a `Local-route:` correction derives: the most demanding class among its runners (`RUNNER_NEEDS`), `pushed-head` for a runner with no class, "" for no runner."""
    if not route:
        return ""
    return max((RUNNER_NEEDS.get(r, "pushed-head") for r in route), key=NEEDS_VALUES.index)


@dataclasses.dataclass(frozen=True)
class GitHubWait:
    """LP8's reading of one box block: the `github_waits` phrases it names (outside a tag's own value), the kind of its valid `GitHub-only:` tag ("" when none), the runners of its valid `Local-route:` correction (() when none), the grammar errors of a malformed tag, route or `Needs:` line, the stated `Needs:` value ("" when none or malformed) and the raw value of the last `Needs:` written ("" when none was)."""

    phrases: tuple[str, ...]
    kind: str = ""
    route: tuple[str, ...] = ()
    errors: tuple[str, ...] = ()
    needs: str = ""
    needs_raw: str = ""

    @property
    def cleared(self) -> bool:
        return bool(self.kind or self.route)

    @property
    def derived_needs(self) -> str:
        """The `Needs:` a valid tag implies (D3.2): `pushed-head` for any `GitHub-only:` kind, the class of the route's runners for `Local-route:`, "" with neither."""
        if self.kind:
            return "pushed-head"
        return runner_needs(self.route)

    @property
    def effective_needs(self) -> str:
        """The stated value, else the derived one; "" when the box states none and no tag implies one."""
        return self.needs or self.derived_needs

    @property
    def needs_malformed(self) -> bool:
        """A `Needs:` line was written and its value is not one of NEEDS_VALUES."""
        return bool(self.needs_raw) and not self.needs

    @property
    def finding(self) -> bool:
        return bool(self.errors) or (bool(self.phrases) and not self.cleared)


def github_wait_config(
    root: str | os.PathLike[str],
) -> tuple[tuple[str, ...], tuple[str, ...]] | None:
    """(github_waits phrases, local runner ids) from `<root>/.ci/config/proof-tiers.json`, or None when the map cannot be read or carries no phrase. Never raises: a guard that cannot read the map warns and skips LP8, the gate's LP7 notices the empty list."""
    import json

    try:
        raw = json.loads((pathlib.Path(root) / PROOF_MAP_REL).read_text(encoding="utf-8"))
        live = raw["tiers"]["live"]
        phrases = tuple(p for p in live.get("github_waits") or () if isinstance(p, str) and p)
        runners = tuple(r for r in (live.get("local_runners") or {}) if isinstance(r, str))
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return None
    return (phrases, runners) if phrases else None


def _phrase_re(phrase: str) -> re.Pattern[str]:
    """A phrase as a whole word: `CD` never matches inside `CDN` or `proxy-cd`. A phrase with a capital letter matches case-sensitively (`CD`, not the shell's `cd`), an all-lowercase one in any case (`Released`)."""
    flags = 0 if any(c.isupper() for c in phrase) else re.IGNORECASE
    return re.compile(r"(?<![\w-])%s(?![\w-])" % re.escape(phrase), flags)


def _tag_why(value: str) -> tuple[str, str]:
    """(head, why) of a tag value split at its first ` -- `; a `)` closing the enclosing `(corrected ...)` parenthesis is not part of the why."""
    parts = REASON_SPLIT_RE.split(value.strip(), maxsplit=1)
    why = parts[1].strip() if len(parts) > 1 else ""
    while why.endswith(")") and why.count(")") > why.count("("):
        why = why[:-1].rstrip()
    return parts[0].strip(), why


def _why_errors(why: str, tag: str) -> list[str]:
    if not why:
        return ["`%s:` has no ` -- <why>`" % tag]
    if why.lower() in VAGUE_REASONS or len(why) < GITHUB_WHY_MIN:
        return [
            "`%s:` why %r is under %d characters; say why no local path proves it"
            % (tag, why, GITHUB_WHY_MIN)
        ]
    return []


def box_github_wait(
    block: str,
    phrases: tuple[str, ...] | list[str],
    runners: tuple[str, ...] | list[str] | None = None,
) -> GitHubWait:
    """LP8's reading of one box block (`box_block`). A tag counts on the box line or on an indented `(corrected ...)` line under it, and the last one of each kind wins (a later correction supersedes an earlier one):

        GitHub-only: <CD|CI parity|native-runner|soak|preview> -- <why no local path, 20+ chars>
        Local-route: <runner>[, <runner>...] -- <how the branch proves it, 20+ chars>

    `runners` are the `tiers.live.local_runners` ids; None skips the runner-name check, while an empty list means no runner is known, so every route is refused. Phrases are matched over the whole block with every tag's value and every `Needs:` value removed, so a why that says "only CD deploys edge" is not itself a wait.

    `Needs: <none|bench-deploy|verified-vmcheck|pushed-head>` counts on an indented sub-line, or inside an indented `(corrected ...)` line, and the last one wins. On the box line it is an error when a value of the grammar follows it (that line is the signature; `Needs:` in prose there is no finding), an unknown value is an error, and so is a stated value that differs from the one a valid tag derives (`derived_needs`)."""
    lines = (block or "").replace("`", "").replace("*", "").splitlines()
    tag_lines = lines[:1] + [ln for ln in lines[1:] if _CORRECTED_RE.match(ln)]
    kind = ""
    route: tuple[str, ...] = ()
    errors: dict[str, list[str]] = {GITHUB_ONLY: [], LOCAL_ROUTE: [], NEEDS: []}
    needs_raw = ""
    for ln in lines[1:]:
        m = _NEEDS_SUBLINE_RE.match(ln)
        if m is None and _CORRECTED_RE.match(ln):
            m = _NEEDS_ANY_RE.search(ln)
        if m is not None:
            needs_raw = m.group(1).strip() or "(empty)"
    needs = ""
    if needs_raw:
        words = _tag_why(needs_raw)[0].rstrip(").,;").split()
        if words and words[0] in NEEDS_VALUES:
            needs = words[0]
        else:
            errors[NEEDS].append(
                "`%s:` value %r is not one of %s" % (NEEDS, needs_raw, "|".join(NEEDS_VALUES))
            )
    if lines and _NEEDS_ON_BOX_RE.search(lines[0]):
        errors[NEEDS].append(
            "`%s:` sits on the box line, whose text is the box signature; move it to an "
            "indented sub-line" % NEEDS
        )
    for n, ln in enumerate(tag_lines):
        # A `Needs:` sharing a `(corrected ...)` line is no part of a tag's why: its value token goes, and a tag written after it stays.
        for m in _TAG_RE.finditer(_NEEDS_SCRUB_RE.sub("", ln) if n else ln):
            tag, (head, why) = m.group(1), _tag_why(m.group(2))
            errs = _why_errors(why, tag)
            if tag == GITHUB_ONLY:
                canon = {k.lower(): k for k in GITHUB_ONLY_KINDS}.get(head.lower(), "")
                if not canon:
                    errs.insert(
                        0,
                        "`%s:` kind %r is not one of %s"
                        % (tag, head, ", ".join(GITHUB_ONLY_KINDS)),
                    )
                errors[tag] = errs
                kind = "" if errs else canon
            else:
                names = tuple(n.strip() for n in head.split(",") if n.strip())
                unknown = [n for n in names if runners is not None and n not in runners]
                if not names:
                    errs.insert(0, "`%s:` names no runner" % tag)
                elif unknown:
                    errs.insert(
                        0,
                        "`%s:` runner(s) %s are not in tiers.live.local_runners (%s)"
                        % (tag, ", ".join(unknown), ", ".join(runners or ())),
                    )
                errors[tag] = errs
                route = () if errs else names
    derived = "pushed-head" if kind else runner_needs(route)
    if needs and derived and needs != derived:
        errors[NEEDS].append(
            "`%s: %s` contradicts the box's valid `%s:` tag, which derives `%s: %s`"
            % (NEEDS, needs, GITHUB_ONLY if kind else LOCAL_ROUTE, NEEDS, derived)
        )
    scrubbed = _TAG_RE.sub("", _NEEDS_SCRUB_RE.sub("", "\n".join(lines)))
    found = tuple(p for p in phrases if _phrase_re(p).search(scrubbed))
    return GitHubWait(
        found,
        kind,
        route,
        tuple(errors[GITHUB_ONLY] + errors[LOCAL_ROUTE] + errors[NEEDS]),
        needs,
        needs_raw,
    )


def box_needs(block: str) -> GitHubWait:
    """The `Needs:` reading of one box block with no phrase list and no runner-name check: `effective_needs`, `needs_malformed`, and the tag a derived value came from. `wl_boxready` judges a box's readiness through it."""
    return box_github_wait(block, (), None)


def github_wait_findings(
    text: str,
    phrases: tuple[str, ...] | list[str],
    runners: tuple[str, ...] | list[str] | None = None,
) -> list[tuple[str, str]]:
    """[(LP8, message)] for every OPEN box of a plan that waits on GitHub (names a `github_waits` phrase) with no valid `GitHub-only:` tag or `Local-route:` correction, and for every malformed tag, route or `Needs:` line (an unknown value, a value on the box line, a value a valid tag contradicts). A ticked box is history and is not judged. Shared by `check:ci-plan-live-proof` and the pre-edit guard (`github_wait_introduced`)."""
    out: list[tuple[str, str]] = []
    if not phrases:
        return out
    for box in plan_boxes(text):
        if box.done:
            continue
        wait = box_github_wait(box_block(text, box.line), phrases, runners)
        if not wait.finding:
            continue
        name = box.id or box.sig[:8]
        if wait.errors:
            out.extend((LP_GITHUB_WAIT, "box %s: %s" % (name, err)) for err in wait.errors)
            continue
        out.append(
            (
                LP_GITHUB_WAIT,
                "box %s waits on GitHub (%s) with no `%s: <%s> -- <why>` tag and no `%s: <runner> "
                "-- <how>` correction; ruling R2 asks for the local route first"
                % (
                    name,
                    ", ".join(repr(p) for p in wait.phrases),
                    GITHUB_ONLY,
                    "|".join(GITHUB_ONLY_KINDS),
                    LOCAL_ROUTE,
                ),
            )
        )
    return out


def github_wait_introduced(
    before: str | None,
    after: str,
    phrases: tuple[str, ...] | list[str],
    runners: tuple[str, ...] | list[str] | None = None,
) -> list[tuple[str, str]]:
    """The LP8 findings of `after` that `before` did not already carry: the pre-edit guard's reading, so an edit is refused for a wait it adds and never for one it leaves as it was."""
    had = set(github_wait_findings(before or "", phrases, runners))
    return [f for f in github_wait_findings(after, phrases, runners) if f not in had]


def _read_head(path: pathlib.Path) -> str | None:
    """The first HEAD_BYTES of a plan as text, read once per file state and process: one stop loads the graph five times. None when it cannot be read."""
    core = importlib.import_module("wl_core")
    return core.file_memo("plan-head", path, lambda: _head_from_disk(path))


def _head_from_disk(path: pathlib.Path) -> str | None:
    try:
        with path.open("rb") as fh:
            return fh.read(HEAD_BYTES).decode("utf-8", errors="replace")
    except OSError:
        return None


class Graph:
    """Every plan under agent/plans, _done and _removed, its header, and the tombstones of agent/INDEX.md.

    Build from disk with `Graph.load(root, override=...)`, or from text with `Graph.from_texts(...)` (the selftest's door: pure, no filesystem). `override` maps a rel path to text that replaces (or adds) that plan, which is how the guard judges the document an edit WOULD produce.
    """

    def __init__(
        self, texts: dict[str, str], index_text: str = "", root: pathlib.Path | None = None
    ):
        self.root = root
        self.texts = dict(texts)
        self.index_text = index_text or ""
        self.plans: dict[str, PlanInfo] = {}
        for rel, text in sorted(self.texts.items()):
            self.plans[rel] = PlanInfo(rel, parse_header(text))
        self.by_base: dict[str, list[str]] = {}
        for rel in self.plans:
            self.by_base.setdefault(rel.rsplit("/", 1)[-1], []).append(rel)
        self.tombstones: dict[str, str] = {}
        for m in TOMBSTONE_ROW_RE.finditer(index_text or ""):
            trel = m.group("rel").strip()
            self.tombstones.setdefault(trel.rsplit("/", 1)[-1], trel)
        self._finished: frozenset[str] | None = None
        self._full: dict[str, str] = {}
        self._tasks: dict[tuple[str, str], TaskVerdict] = {}
        self._investigations: list | None = None

    @classmethod
    def from_texts(cls, texts: dict[str, str], index_text: str = "") -> Graph:
        return cls(texts, index_text)

    @classmethod
    def load(cls, root, override: dict[str, str] | None = None) -> Graph:
        root = pathlib.Path(root)
        texts: dict[str, str] = {}
        for folder in PLAN_DIRS:
            try:
                names = sorted(os.listdir(root / folder))
            except OSError:
                continue
            for name in names:
                if not (name.startswith("PLAN-") and name.endswith(".md")):
                    continue
                text = _read_head(root / folder / name)
                if text is not None:
                    texts["%s/%s" % (folder, name)] = text
        texts.update(override or {})
        try:
            index_text = (root / INDEX_REL).read_text(encoding="utf-8", errors="replace")
        except OSError:
            index_text = ""
        return cls(texts, index_text, root)

    # ---- completeness

    def finished(self) -> frozenset[str]:
        if self._finished is None:
            self._finished = finished_states()
        return self._finished

    def is_required(self, rel: str) -> bool:
        """True for a top-level, non-stub plan whose Status is not finished: the plans that must carry the field. `Status: removed` is terminal too; one sitting outside `_removed/` is check:ci-plan-folders' F2, not a missing field."""
        info = self.plans.get(rel)
        if info is None or info.folder != PLANS_DIR or info.stub:
            return False
        return info.header.status not in self.finished() and info.header.status != REMOVED_STATUS

    def required(self) -> list[str]:
        return [rel for rel in self.plans if self.is_required(rel)]

    # ---- resolution

    def resolve(self, token: str) -> Target:
        """Section 1's order: a real file (ambiguous when two share the basename), a stub followed once, a tombstone, else dangling. `#<task>` is resolved at plan level."""
        base = token.split("#", 1)[0]
        real = [r for r in self.by_base.get(base, []) if not self.plans[r].stub]
        if len(real) > 1:
            return Target(
                token,
                AMBIGUOUS,
                detail="%d files share the name: %s" % (len(real), ", ".join(real)),
            )
        if real:
            return self._with_task(token, self._judge(token, real[0]))
        stubs = [r for r in self.by_base.get(base, []) if self.plans[r].stub]
        for srel in stubs:
            dest = self.plans[srel].header.moved_to
            info = self.plans.get(dest)
            if info is not None and not info.stub:
                return self._with_task(token, self._judge(token, dest))
        stone = self.tombstones.get(base)
        if stone:
            if stone.startswith(DONE_DIR + "/"):
                return Target(token, COMPLETE, stone, detail="expired from _done/ (tombstone)")
            return Target(token, WITHDRAWN, stone, detail="expired outside _done/ (tombstone)")
        if stubs:
            return Target(
                token,
                DANGLING,
                stubs[0],
                detail="stub points at %r, which is not a plan"
                % self.plans[stubs[0]].header.moved_to,
            )
        return Target(token, DANGLING, detail="no plan, stub or tombstone carries this name")

    def _with_task(self, token: str, target: Target) -> Target:
        """A task edge `PLAN-y.md#<id>` of a LIVE plan is complete when that one box is ticked with evidence, and stays LIVE otherwise (an open box, a ticked one without evidence, or one that no longer exists, which is D9's finding)."""
        task = token.split("#", 1)[1] if "#" in token else ""
        if not task or target.state != LIVE:
            return target
        verdict = self.task_verdict(target.rel, task)
        if verdict.state == TASK_DONE:
            return dataclasses.replace(target, state=COMPLETE, detail="task %s is ticked" % task)
        return dataclasses.replace(target, detail=verdict.detail)

    def _full_text(self, rel: str) -> str:
        """The whole plan text: the header read `Graph.load` kept is only the head, and a task edge's box can sit anywhere in a 650 KB plan. In-memory graphs (selftests) hold complete texts already."""
        cached = self._full.get(rel)
        if cached is not None:
            return cached
        text = self.texts.get(rel, "")
        if self.root is not None:
            with contextlib.suppress(OSError):
                text = (self.root / rel).read_text(encoding="utf-8", errors="replace")
        self._full[rel] = text
        return text

    def task_verdict(self, rel: str, task: str) -> TaskVerdict:
        """What `PLAN-y.md#<task>` points at inside plan file `rel`: the box whose explicit id (`T3`, `R20260924.3`) or 8-hex signature equals `task`.

        `done` needs the box ticked WITH evidence: a `(ticked)` line beneath it, or a `present` investigation row. A box ticked by hand with neither is `open`: the edge waits until the record says how it was done. `missing` carries the closest current boxes by id and text, so a reworded or renumbered box is a one-line fix and never a silent break."""
        key = (rel, task)
        if key in self._tasks:
            return self._tasks[key]
        text = self._full_text(rel)
        found = [b for b in plan_boxes(text) if task in (b.id, b.sig)]
        if not found:
            verdict = TaskVerdict(TASK_MISSING, None, _closest(plan_boxes(text), task))
        else:
            box = found[0]
            if box.done and (box.ticked or self._present(rel, box.sig)):
                verdict = TaskVerdict(TASK_DONE, box, "")
            elif box.done:
                verdict = TaskVerdict(
                    TASK_OPEN, box, "ticked without a `(ticked)` evidence line or a `present` row"
                )
            else:
                verdict = TaskVerdict(TASK_OPEN, box, "")
        self._tasks[key] = verdict
        return verdict

    def _present(self, rel: str, sig: str) -> bool:
        if self.root is None:
            return False
        try:
            rec = importlib.import_module("wl_planrec")
            # The ledger is read once per graph, not once per task edge: a graph lives for one judgement over files nobody writes meanwhile, and re-reading it per edge was 266 full decodes of the ledger per `check_plan_record.py --rendered-only` run (measured 2026-11-19). A read that raises is not remembered.
            if self._investigations is None:
                self._investigations = rec.read_investigations(self.root)
            row = rec.investigation_for(self.root, rel, sig, rows=self._investigations)
        except (ImportError, AttributeError, OSError, ValueError):
            return False
        return bool(row) and str(row.get("verdict") or "").strip().lower() == "present"

    def _judge(self, token: str, rel: str) -> Target:
        status = self.plans[rel].header.status
        if rel.startswith(REMOVED_DIR + "/") or status == REMOVED_STATUS:
            return Target(token, WITHDRAWN, rel, status, "withdrawn (_removed/ or Status: removed)")
        if status in self.finished():
            return Target(token, COMPLETE, rel, status)
        return Target(token, LIVE, rel, status)

    def is_complete(self, token: str) -> bool:
        """True when the token's plan is finished (a Status in FINISHED_STATES, folder not consulted) or a `_done/` tombstone. A task edge `PLAN-y.md#<id>` of a LIVE plan counts as complete when that one box is ticked with evidence (`_with_task`)."""
        return self.resolve(token).state == COMPLETE

    # ---- per-box edges (agent/plans/PLAN-idle-writer-capacity.md D3, operator ruling R4)

    def box_blockers(
        self,
        rel: str,
        block: str,
        clear: Callable[[Target, Edge], bool] | None = None,
    ) -> list[tuple[str, str]]:
        """[(ref, why)] for every unresolved dependency of one box of plan `rel`, `block` being the box with its continuation lines (`box_block`).

        A box that states its own `Depends on:` clause is judged by that clause alone and strictly: a same-plan id needs its box ticked with evidence (`task_verdict`), a task token `PLAN-y.md#<id>` the same through `resolve` and `_with_task`, a plan token needs the plan finished, and a ref that resolves to nothing holds the box. A box that states none is judged by the plan's `Depends-On:` edges: a finished one passes, and a LIVE one passes when `clear(target, edge)` says so (the writer-readiness rule of `wl_boxready` passes it). A dangling, withdrawn or ambiguous edge always holds."""
        refs = box_depends(block)
        out: list[tuple[str, str]] = []
        if refs is not None:
            for ref in refs:
                if ref.startswith("PLAN-"):
                    t = self.resolve(ref)
                    if t.state != COMPLETE:
                        out.append((ref, t.detail or t.state))
                    continue
                verdict = self.task_verdict(rel, ref)
                if verdict.state != TASK_DONE:
                    out.append((ref, verdict.detail or verdict.state))
            return out
        base = rel.rsplit("/", 1)[-1]
        for edge in self.edges(rel):
            if edge.plan == base:
                continue
            t = self.resolve(str(edge))
            if t.state == COMPLETE:
                continue
            if t.state == LIVE and clear is not None and clear(t, edge):
                continue
            out.append((str(edge), t.detail or t.state))
        return out

    def box_wait_blockers(self, rel: str, sig: str) -> list[tuple[str, str]]:
        """[(ref, why)] for the open box of `rel` with signature `sig`: its own `Depends on:` refs and the ids its prose says it comes after (`box_waits`) that are not ticked with evidence. A same-plan id naming no box is no wait (prose is not a dependency); a `Depends on:` ref naming none is held, as `box_blockers` holds it."""
        text = self._full_text(rel)
        box = next((b for b in plan_boxes(text) if b.sig == sig and not b.done), None)
        if box is None:
            return []
        block = box_block(text, box.line)
        out = self.box_blockers(rel, block) if box_depends(block) is not None else []
        for ref in box_waits(block):
            if ref == box.id or any(r == ref for r, _w in out):
                continue
            verdict = self.task_verdict(rel, ref)
            if verdict.state not in (TASK_DONE, TASK_MISSING):
                out.append((ref, verdict.detail or verdict.state))
        return out

    def own_line_free(self, rel: str, sig: str) -> bool:
        """True when the open box of `rel` with signature `sig` states its own `Depends on:` clause and every ref of it resolves (operator ruling R4): its plan-level edges then do not hold it. False for any other case, including a box that cannot be found."""
        text = self._full_text(rel)
        box = next((b for b in plan_boxes(text) if b.sig == sig and not b.done), None)
        if box is None:
            return False
        block = box_block(text, box.line)
        return box_depends(block) is not None and not self.box_blockers(rel, block)

    def writer_box_free(self, rel: str, sig: str) -> bool:
        """True when the open box of `rel` with signature `sig` is explicitly `[writer]`-tagged, not post-merge, and `box_blockers` under `wl_boxready`'s writer-clear predicate finds nothing: a prerequisite whose remaining work is all live, operator or post-merge does not hold a writer box (operator ruling KEEP of 2026-11-09). This is the dependency half of the readiness rule the IDLE CAPACITY block applies (ready_boxes also checks Owns overlaps and holding items, which do not gate a start), so the verbs that start the work (`--lease`, `--plan-tick`) read the same verdict and a box the block names is never refused. False without a root (the predicate reads plan files) or a matching open box."""
        if self.root is None:
            return False
        text = self._full_text(rel)
        box = next((b for b in plan_boxes(text) if b.sig == sig and not b.done), None)
        if box is None:
            return False
        block = box_block(text, box.line)
        ready = importlib.import_module("wl_boxready")
        if not ready.writer_tagged(box.body) or ready.post_merge(block):
            return False
        return not self.box_blockers(rel, block, clear=ready.writer_clear(self.root))

    # ---- edges

    def edges(self, rel: str) -> tuple[Edge, ...]:
        info = self.plans.get(rel)
        dep = info.header.depends if info else None
        return dep.edges if dep else ()

    def _succ(self, rel: str) -> list[tuple[Edge, str]]:
        """(edge, target rel) for every edge of `rel` that resolves to a real OTHER plan file. A self edge is D5, not a one-plan cycle."""
        out = []
        for edge in self.edges(rel):
            t = self.resolve(str(edge))
            if t.state in (LIVE, COMPLETE) and t.rel in self.plans and t.rel != rel:
                out.append((edge, t.rel))
        return out

    def cycles(self) -> list[list[str]]:
        """Every elementary cycle among the headers once, as a closed basename path `[A, B, A]`, rotated to start at its smallest member."""
        found: dict[tuple[str, ...], list[str]] = {}
        nodes = sorted(self.plans)
        for start in nodes:
            stack = [(start, [start])]
            while stack:
                node, path = stack.pop()
                for _edge, nxt in self._succ(node):
                    if nxt == start:
                        cyc = path[:]
                        i = cyc.index(min(cyc))
                        rot = tuple(cyc[i:] + cyc[:i])
                        found.setdefault(rot, [r.rsplit("/", 1)[-1] for r in (*rot, rot[0])])
                    elif nxt not in path and nxt > start:
                        stack.append((nxt, [*path, nxt]))
        return [found[k] for k in sorted(found)]

    def roots(self, rel: str) -> list[str]:
        """`dep_roots`: the incomplete dependencies at the bottom of each chain from `rel`, as tokens. An unresolvable token (dangling, withdrawn, ambiguous) is its own root, so a caller fails closed on it. Cycle-safe."""
        return self.roots_with_tasks(rel)[0]

    def roots_with_tasks(self, rel: str) -> tuple[list[str], dict[str, str]]:
        """(`roots`, {root basename: task id}). A root reached through a task edge `PLAN-y.md#T3` maps to `T3`, so the guide and the refusals can name that one box instead of the plan's first open box."""
        out: list[str] = []
        tasks: dict[str, str] = {}
        seen = {rel}

        def add(name: str, task: str | None = None) -> None:
            if name not in out:
                out.append(name)
            if task and name not in tasks:
                tasks[name] = task

        def walk(cur: str) -> bool:
            # True when `cur` has at least one incomplete dependency, i.e. something below it blocks. A plan already visited (a diamond, or a cycle) counts as blocking and adds nothing twice; a cycle is reported by `cycles`, and the start-time gate fails closed on it (section 2c).
            blocked = False
            for edge in self.edges(cur):
                t = self.resolve(str(edge))
                if t.state == COMPLETE:
                    continue
                blocked = True
                if t.state != LIVE:
                    add(str(edge))
                    continue
                if t.rel in seen:
                    continue
                seen.add(t.rel)
                if not walk(t.rel):
                    add(t.rel.rsplit("/", 1)[-1], edge.task)
            return blocked

        walk(rel)
        return out, tasks

    def chain(self, rel: str, root: str) -> list[str]:
        """The shortest basename path from `rel` to `root` over incomplete edges, `[X, Y, Z]`, or [] when none."""
        start = rel.rsplit("/", 1)[-1]
        queue = [(rel, [start])]
        seen = {rel}
        while queue:
            cur, path = queue.pop(0)
            for edge in self.edges(cur):
                t = self.resolve(str(edge))
                if t.state == COMPLETE:
                    continue
                name = str(edge) if t.state != LIVE else t.rel.rsplit("/", 1)[-1]
                if name == root or str(edge) == root:
                    if edge.task and t.state == LIVE:
                        name = "%s#%s" % (name, edge.task)
                    return [*path, name]
                if t.state == LIVE and t.rel not in seen:
                    seen.add(t.rel)
                    queue.append((t.rel, [*path, name]))
        return []

    # ---- the shared verdict

    def check(self, rel: str) -> list[tuple[str, str]]:
        """(code, message) for every D1-D7 finding on one plan, cycles limited to those through `rel`. Requiredness is the caller's question."""
        info = self.plans.get(rel)
        if info is None:
            return [(D_MISSING, "%s is not a plan in the graph" % rel)]
        header = info.header
        field = header.get(FIELD)
        structural = [msg for fname, msg in header.errors if fname == FIELD]
        if field is None:
            if structural:
                return [(D_MALFORMED, msg) for msg in structural]
            return [(D_MISSING, "no `%s:` line in the first %d lines" % (FIELD, HEADER_LINES))]
        out = [(D_MALFORMED, msg) for msg in (*structural, *field.errors)]
        dep = header.depends
        if dep is None:
            return out
        for edge in dep.edges:
            if edge.plan == info.base:
                out.append((D_SELF, "%s depends on itself" % edge))
                continue
            t = self.resolve(str(edge))
            if t.state == DANGLING:
                out.append((D_DANGLING, "%s resolves to nothing: %s" % (edge, t.detail)))
            elif t.state == WITHDRAWN:
                out.append((D_WITHDRAWN, "%s is withdrawn: %s" % (edge, t.detail)))
            elif t.state == AMBIGUOUS:
                out.append((D_AMBIGUOUS, "%s is ambiguous: %s" % (edge, t.detail)))
        for edge in dep.edges:
            if not edge.task or edge.plan == info.base:
                continue
            t = self.resolve(str(edge))
            if t.state != LIVE:
                continue
            verdict = self.task_verdict(t.rel, edge.task)
            if verdict.state == TASK_MISSING:
                out.append(
                    (
                        D_TASK,
                        "%s: no box with that id or signature in %s any more (reworded or "
                        "renumbered?). Closest now: %s. Point the edge at the box's id, or "
                        "drop the `#` to depend on the whole plan."
                        % (edge, t.rel.rsplit("/", 1)[-1], verdict.detail or "(no boxes)"),
                    )
                )
        out.extend(
            (D_CYCLE, "a dependency cycle: %s" % " -> ".join(cyc))
            for cyc in self.cycles()
            if info.base in cyc
        )
        return out

    def dependents(self, rel: str) -> list[str]:
        """The REQUIRED plans (rels) that name `rel` in their `Depends-On:`, directly. For `check_plan_folders.py --move`: a plan others still wait for must not be withdrawn."""
        return [
            other
            for other in self.required()
            if other != rel and any(self.resolve(str(e)).rel == rel for e in self.edges(other))
        ]

    def citations(self, rel: str) -> list[tuple[str, list[str]]]:
        """[(cited basename, [up to 2 citing lines])] for every OTHER plan named in `rel`'s full text, in first-seen order. For `--draft`; reads the whole file when a root is known."""
        text = self.texts.get(rel, "")
        if self.root is not None:
            with contextlib.suppress(OSError):
                text = (self.root / rel).read_text(encoding="utf-8", errors="replace")
        own = rel.rsplit("/", 1)[-1]
        found: dict[str, list[str]] = {}
        for line in text.splitlines():
            for name in PLAN_CITE_RE.findall(line):
                if name == own:
                    continue
                lines = found.setdefault(name, [])
                if len(lines) < 2 and line.strip() not in lines:
                    lines.append(line.strip())
        return list(found.items())


# --------------------------------------------------------------------------- The worklist link.


# --------------------------------------------------------------------------- The start-time verdict (section 2c).

# `DEPS-WAIVED: <reason>` in a lease note or tick evidence: the one escape from the start-time gate, registered in docs/agent-reference/suppressions.md.
WAIVER_RE = re.compile(r"\bDEPS-WAIVED:[ \t]*(\S.*)?")


def waiver(text: str) -> tuple[str, str]:
    """(reason, error) of a `DEPS-WAIVED:` token in `text`. ("", "") means no waiver was attempted; a token with a short or vague reason is ("", why), which the verbs refuse like a missing one."""
    m = WAIVER_RE.search(text or "")
    if not m:
        return "", ""
    reason = (m.group(1) or "").strip()
    errors = _reason_errors(reason, "DEPS-WAIVED", "say WHY the order does not apply here")
    return ("" if errors else reason), ("; ".join(errors) if errors else "")


def _base_re(plan: str) -> re.Pattern[str]:
    return re.compile(r"(?<![A-Za-z0-9._-])%s(?![A-Za-z0-9_-])" % re.escape(plan))


def tracked_by(plan: str, fold: Any) -> list[str]:
    """Ids of the open, deferred or leased items, of ANY owner, whose text names `plan` (a basename; a `#task` suffix is dropped). The rule `wl_backlog._claimed` carried: an item that names a plan holds that plan's work in somebody's stop. `fold` is a Fold or any iterable of item records."""
    base = plan.split("#", 1)[0]
    pat = _base_re(base)
    items = getattr(fold, "items", fold)
    return [
        str(r.get("id"))
        for r in items
        if r.get("state") in _OPEN_ITEM_STATES and pat.search(str(r.get("text") or ""))
    ]


@dataclasses.dataclass(frozen=True)
class ItemDeps:
    """Why one linked worklist item cannot start yet. `roots` are the incomplete dependencies at the bottom of each chain; `tracked` maps each root to the item ids that hold it. `cyclic` means the item's chain runs through a Depends-On cycle."""

    plan: str
    rel: str
    roots: tuple[str, ...]
    tracked: dict[str, tuple[str, ...]]
    chains: dict[str, tuple[str, ...]]
    cyclic: bool
    tasks: dict[str, str] = dataclasses.field(default_factory=dict)

    @property
    def untracked(self) -> tuple[str, ...]:
        return tuple(r for r in self.roots if not self.tracked.get(r))

    @property
    def waiting(self) -> bool:
        """Waiting only when every root is tracked and no cycle is in the chain; anything else fails closed to open (the item stays visible and the guide's FIRST row says where to start)."""
        return bool(self.roots) and not self.untracked and not self.cyclic


def _reachable(graph: Graph, rel: str) -> set[str]:
    """Every plan file reachable from `rel` over resolvable edges, `rel` included."""
    seen = {rel}
    stack = [rel]
    while stack:
        cur = stack.pop()
        for edge in graph.edges(cur):
            t = graph.resolve(str(edge))
            if t.state in (LIVE, COMPLETE) and t.rel in graph.plans and t.rel not in seen:
                seen.add(t.rel)
                stack.append(t.rel)
    return seen


_READ_ERRORS = (OSError, ValueError, KeyError, AttributeError, TypeError, RecursionError)


def item_deps(graph: Graph | None, text: str, fold: Any = ()) -> ItemDeps | None:
    """The `ItemDeps` of a worklist item's text, or None when nothing blocks it: no `PLAN-x.md [<sig>]` link, the plan is not a live file, or its dependencies are all complete. Never raises: a start-time read must not wedge a verb or a stop."""
    if graph is None:
        return None
    try:
        base = linked_plan(text)
        if not base:
            return None
        target = graph.resolve(base)
        if target.state != LIVE or target.rel not in graph.plans:
            return None
        if graph.plans[target.rel].header.status in graph.finished():
            return None
        rel = target.rel
        # A linked box that states its own resolved `Depends on:` line is free whatever its plan waits on (operator ruling R4 of 2026-11-09), and so is a ready `[writer]` box whose prerequisites hold only non-writer work (ruling KEEP); any other box keeps the plan-level verdict.
        link = LINK_RE.search(text or "")
        if link and (
            graph.own_line_free(rel, link.group(2)) or graph.writer_box_free(rel, link.group(2))
        ):
            return None
        root_list, tasks = graph.roots_with_tasks(rel)
        roots = tuple(root_list)
        reach = {r.rsplit("/", 1)[-1] for r in _reachable(graph, rel)}
        cyclic = any(m in reach for cyc in graph.cycles() for m in cyc[:-1])
        if not roots and not cyclic:
            return None
        tracked = {r: tuple(tracked_by(r, fold)) for r in roots}
        chains = {r: tuple(graph.chain(rel, r)) for r in roots}
        return ItemDeps(base, rel, roots, tracked, chains, cyclic, tasks)
    except _READ_ERRORS:
        return None
