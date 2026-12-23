"""wl_planqueue: the format of `agent/plans/QUEUE.md` and the render of its generated half (operator rulings, /r-ask 2026-10-02, worklist #0f45b81d).

THE FILE HAS TWO LISTS.
`## Promoted` is the operator's hand-ordered list: it comes first, in its own order, and no tool adds, reorders or edits its entries.
The ONE exception is retirement (worklist #7b9fe4f1): when `check_plan_folders.py --move` moves a plan into `_done/` or `_removed/`, `retire_promoted` removes that plan's entry and renumbers the rest, and `--retire-promoted` does the same for every entry already naming a moved stub; nothing else in the section changes. The one generated part of that section is the progress block between PROGRESS_BEGIN and PROGRESS_END directly under its heading (operator 2026-10-08, worklist #1420d4b8): an overall line and a done/total box ratio per entry, keyed by the entry's own number, so the hand-written lines are never touched and `entries` never reads a progress row; what the open boxes wait on, which are partly done and the pace (operator ruling ASKED:2026-12-07T07:44Z) read ledgers and git history, so they ride the in-flight block (`promoted_detail_lines`) and the committed block stays a function of the plan files alone.
`## Generated` sits between GEN_BEGIN and GEN_END and is rendered here from the canonical plan order, so the loop always has a next plan even when nobody has promoted one. `rediacc_hooks.plan_gate.queue` reads Promoted, then Generated, through `entries`; this module is the one place that
knows the headings, the markers and the entry shape.

THE RENDER REPLACES ONLY THE MARKED BLOCK. Every byte outside GEN_BEGIN..GEN_END is copied through unchanged, which is how the Promoted list and the header prose survive every regeneration. A file without the markers gets a `## Generated` section appended, never a rewrite of what is already there.

THE ORDER (operator rulings 2026-10-02). A plan with no open box is never queued: a fully ticked plan is closed, not worked, and a plan with no box has nothing to work yet, so both are named under `### Not queued` inside the block, which `entries` does not read. The rest are ordered HELD LAST (agent/plans/PLAN-stop-hook-one-plan-scope.md Design 6, worklist #93798daa): a `Status: held` plan after every unheld one, then by PROGRESS: in progress (a ticked box and an open one) before not started. A plan never precedes an unfinished plan it
needs, directly or transitively: a `Depends-On:` edge (a task ref `PLAN-x.md#T3` counts as its plan, `wl_plandeps.Graph.resolve`), or a sub-plan, `PLAN-<parent>.<suffix>.md`, which its parent needs first (`parent_of`; no other module models the relation). A prerequisite inherits the least-held value, the best tier and the best rank (`wl_planconc.rank`, given the sub-plan edges too) of everything that needs it, so it is pulled ahead of unrelated plans. A dependency cycle is broken at its
best-keyed member and named under `### Not queued`. Ties go to operator Priority, then AI Priority, then the path: this file is compared for equality in a clean CI checkout, where every mtime is the checkout's.

THE SUBJECTS are live plans directly under agent/plans (Status not in `wl_planfile.FINISHED_STATES`, not `removed`, stubs excluded), TRACKED ONLY: the file is a committed render, so another session's untracked draft must not enter it (`wl_store.agent_plan_files(root, tracked_only=True)`, the rule 02726a896 set for agent/INDEX.md). The dependency graph drops the same untracked files, so a draft cannot move a tracked plan's rank either.

Reads no environment variable but TMPDIR, which places the lease gc reading cache (`lease_cache_path`) beside the other Stop-hook caches. Heavy imports are lazy so `plan_gate` can read the format on the post-push path without loading the plan graph.
"""

from __future__ import annotations

import dataclasses
import importlib
import importlib.util
import os
import pathlib
import re
from typing import Any

import wl_effort

QUEUE_REL = "agent/plans/QUEUE.md"
PROMOTED_HEADING = "## Promoted"
GENERATED_HEADING = "## Generated"
GEN_BEGIN = "<!-- queue:generated:begin -->"
GEN_END = "<!-- queue:generated:end -->"
# The list of live plans the render leaves out, inside the generated block. Its lines are bullets, never numbered entries, and `entries` stops reading at the heading.
NOT_QUEUED_HEADING = "### Not queued"
ALL_TICKED = "all boxes ticked: close it"
NO_BOXES = "no boxes yet: add boxes"
NOT_READ = "the plan file could not be read"
CYCLE = "dependency cycle %s: broken at %s, queued ahead of the rest of the cycle; fix the Depends-On lines"

# A queue entry: a numbered list item whose whole text is one plan path, optionally followed by ` -- <note>`. Prose lines naming a plan are not entries.
ENTRY = re.compile(
    r"^[ \t]*\d+[.)][ \t]+`?(agent/plans/PLAN-[A-Za-z0-9._-]+\.md)`?(?:[ \t]+--[ \t].*)?[ \t]*$",
    re.MULTILINE,
)
_HEADING = re.compile(r"(?m)^## ")
_BLOCK = re.compile(
    r"(?ms)^%s[ \t]*$\n?(.*?)^%s[ \t]*$" % (re.escape(GEN_BEGIN), re.escape(GEN_END))
)
# The generated progress block under `## Promoted`. Its rows are table lines, never numbered entries, and `promoted_text` drops the whole block before any entry is read.
PROGRESS_BEGIN = "<!-- queue:progress:begin -->"
PROGRESS_END = "<!-- queue:progress:end -->"
_PROG_BLOCK = re.compile(
    r"(?ms)^%s[ \t]*$\n?(.*?)^%s[ \t]*$" % (re.escape(PROGRESS_BEGIN), re.escape(PROGRESS_END))
)


def promoted_text(text: str) -> str:
    """The body of the `## Promoted` section: from its heading to the next `## ` heading or the generated block, "" when there is no such heading."""
    m = re.search(r"(?m)^%s[ \t]*$" % re.escape(PROMOTED_HEADING), text)
    if not m:
        return ""
    rest = _PROG_BLOCK.sub("", text[m.end() :])
    stops = [s.start() for s in (_HEADING.search(rest), re.search(re.escape(GEN_BEGIN), rest)) if s]
    return rest[: min(stops)] if stops else rest


def generated_text(text: str) -> str | None:
    """The text between the markers, None when the block is absent."""
    m = _BLOCK.search(text)
    return m.group(1) if m else None


def entries(text: str) -> tuple[list[str], list[str]]:
    """(promoted, generated) plan paths in file order. Numbered entries outside both sections are not read."""
    promoted = [m.group(1) for m in ENTRY.finditer(promoted_text(text))]
    block = (generated_text(text) or "").split(NOT_QUEUED_HEADING, 1)[0]
    generated = [m.group(1) for m in ENTRY.finditer(block)]
    return promoted, generated


def ordered(text: str) -> list[str]:
    """Promoted first, then Generated, each path once."""
    promoted, generated = entries(text)
    out: list[str] = []
    for rel in promoted + generated:
        if rel not in out:
            out.append(rel)
    return out


# ------------------------------------------------------------ the settings block
# `## Settings` above `## Promoted` holds ONE fenced block, info string `stop-hook`, of `key: value` lines with an optional ` -- <note>`. It is the single switchboard for the Stop hook; a reader that doubts anything falls back to the fail-safe value.
#
# agent/plans/PLAN-simple-two-tree-loop.md B5 (ruling 11) gave the block ONE key, `effort`; ruling R3 of agent/plans/PLAN-local-load-github-feed.md (ASKED:2026-12-09T10:04Z) adds `vm_legs` beside it. Every other line is refused by name with the line to delete. The level's bundle in .claude/config/effort.json (`wl_effort.bundle`) decides judge, cadence, agent_hint and agent_pushback, and nothing in the fence overrides them. commit_remind_min (wl_checks.COMMIT_REMIND_MIN) is fixed in code, and there is no writer limit to set (agent/plans/PLAN-unlimited-writers.md). A missing or bad `effort:` line is `on` (wl_effort.FAILSAFE): every check. `effort: off` is the pause level and keeps only the FLOOR (wl_floor); `--queue-set` writes it only with a `pause: <why>` note. Any other word, a name of the retired dial included, is refused with a message naming `off|on`.

SETTINGS_HEADING = "## Settings"
SETTINGS_FENCE = "stop-hook"
EFFORT_KEY = "effort"
# The bundle switches typed as on|off when a bundle value is checked (`resolve`). Never fence keys.
BOOL_KEYS = ("cadence", "agent_hint", "agent_pushback")
# Where vm:check proves an external leg (an e2e suite on a fleet of its own), ruling R3 of agent/plans/PLAN-local-load-github-feed.md: `local` runs every leg on the ops VMs; `github` skips it and lets the green GitHub e2e job of the same head, mapped through `ci_jobs` in .ci/config/proof-tiers.json, stand in for it at the ready flip; `compare` runs it locally and reports where GitHub disagrees.
VM_LEGS_KEY = "vm_legs"
VM_LEGS = ("local", "compare", "github")
VM_LEGS_DEFAULT = "github"
# Keys whose value is one word from a fixed set: the effort levels, the vm_legs modes, and the judge modes a bundle may name.
CHOICE_KEYS = {
    EFFORT_KEY: wl_effort.LEVELS,
    VM_LEGS_KEY: VM_LEGS,
    "judge": wl_effort.JUDGE_MODES,
}
# The fence keys. A literal tuple: check:ci-scope-mirrors reads it as the oracle of CLAUDE.md's `pr.queue-switches` list.
SETTINGS_KEYS = ("effort", "vm_legs")
# The switches the level resolves and the fence never names, in the render order of the in-flight mode line after `effort`.
BUNDLE_KEYS = ("judge", "cadence", "agent_hint", "agent_pushback")
KNOWN_KEYS = SETTINGS_KEYS + BUNDLE_KEYS
NOTE_SEP = " -- "
_FIELD_NOTE = re.compile(r"[ \t]--[ \t]")
_SOLO = re.compile(r"[ \t]--[ \t]+solo[ \t]*$")


@dataclasses.dataclass(frozen=True)
class Settings:
    """The effective switches: `effort` and `vm_legs` as the fence sets them, the rest resolved from the effort level and its bundle. `notes` maps a fence key to the note after ` -- ` on its line. The field defaults are the `on` bundle, the fail-safe level, and `vm_legs` at `github`."""

    effort: str = wl_effort.FAILSAFE
    vm_legs: str = VM_LEGS_DEFAULT
    # `off`, `core` (the judge without riders: no regression sweep, deferral audit, settle or admission sections) or `full`.
    judge: str = "full"
    cadence: bool = True
    agent_hint: bool = True
    agent_pushback: bool = True
    notes: dict = dataclasses.field(default_factory=dict)


_DEFAULTS = Settings()


def _only_ones() -> str:
    return " and ".join(SETTINGS_KEYS)


def refusal(key: str, line: str) -> str:
    """The refusal of a fence line naming a key outside `SETTINGS_KEYS`: the key by name and the line to delete."""
    return "%r is not a setting (the only ones are %s); delete the line `%s`" % (
        key,
        _only_ones(),
        line,
    )


def _value(key: str, raw: str):
    """The typed value of `raw` for `key` (`effort`, or a bundle switch); ValueError names what was expected."""
    raw = raw.strip()
    if key in BOOL_KEYS:
        if raw not in ("on", "off"):
            raise ValueError("%s: expected on|off, got %r" % (key, raw))
        return raw == "on"
    if key in CHOICE_KEYS:
        if raw not in CHOICE_KEYS[key]:
            raise ValueError("%s: expected %s, got %r" % (key, "|".join(CHOICE_KEYS[key]), raw))
        return raw
    raise ValueError("unknown key %r (known: %s)" % (key, ", ".join(KNOWN_KEYS)))


def resolve(level: str) -> tuple[Settings, list[str]]:
    """(settings, problems) for `level`, from its bundle alone. A bundle value that does not type-check is dropped with a problem, so the field keeps the fail-safe default."""
    problems: list[str] = []
    table, why = wl_effort.load()
    if why:
        problems.append(why)
    values: dict = {}
    for key, raw in wl_effort.bundle(level, table).items():
        if key not in BUNDLE_KEYS:
            problems.append("%s: bundle %s sets unknown key %r" % (wl_effort.TABLE_REL, level, key))
            continue
        shown = ("on" if raw else "off") if isinstance(raw, bool) else str(raw)
        try:
            values[key] = _value(key, shown)
        except ValueError as exc:
            problems.append("%s: bundle %s: %s" % (wl_effort.TABLE_REL, level, exc))
    values[EFFORT_KEY] = level
    return dataclasses.replace(_DEFAULTS, **values), problems


def _split_line(line: str) -> tuple[str, str, str | None] | None:
    """(key, value, note) of one fence line; None for a blank line or a line without a colon."""
    body = line.strip()
    if not body:
        return None
    note = None
    m = _FIELD_NOTE.search(body)
    if m:
        body, note = body[: m.start()], body[m.end() :].strip()
    if ":" not in body:
        return None
    key, _sep, value = body.partition(":")
    return key.strip(), value.strip(), note


def _scan(text: str):
    """(block, structural problems). `block` is (body_start, body_end) as character offsets of the lines between the fences of the one accepted `stop-hook` fence, or None; `body_start` of an absent section is None too.

    Structural problems: the section below `## Promoted`, a second `stop-hook` fence anywhere, an unterminated fence, a section with no fence."""
    problems: list[str] = []
    head = re.search(r"(?m)^%s[ \t]*$" % re.escape(SETTINGS_HEADING), text)
    prom = re.search(r"(?m)^%s[ \t]*$" % re.escape(PROMOTED_HEADING), text)
    lo = hi = -1
    if head:
        if prom and head.start() > prom.start():
            problems.append(
                "`%s` sits below `%s`; move it above" % (SETTINGS_HEADING, PROMOTED_HEADING)
            )
        else:
            rest = text[head.end() :]
            stops = [
                x.start()
                for x in (_HEADING.search(rest), re.search(re.escape(GEN_BEGIN), rest))
                if x
            ]
            lo, hi = head.end(), head.end() + (min(stops) if stops else len(rest))
    blocks: list[
        tuple[int, int, int]
    ] = []  # (fence line start, body start, body end), in file order
    pos = 0
    opened: tuple[str, int, int] | None = None
    for line in text.splitlines(keepends=True):
        stripped = line.strip()
        if opened is None and stripped.startswith("```"):
            opened = (stripped[3:].strip(), pos, pos + len(line))
        elif opened is not None and stripped == "```":
            if opened[0] == SETTINGS_FENCE:
                blocks.append((opened[1], opened[2], pos))
            opened = None
        pos += len(line)
    if opened is not None and opened[0] == SETTINGS_FENCE:
        problems.append("a `%s` fence is not closed" % SETTINGS_FENCE)
    inside = [b for b in blocks if lo >= 0 and lo <= b[0] < hi]
    outside = [b for b in blocks if b not in inside]
    if outside:
        problems.append(
            "a `%s` fence outside `%s` is ignored; the block belongs in that section"
            % (SETTINGS_FENCE, SETTINGS_HEADING)
        )
    if len(inside) > 1:
        problems.append(
            "a second `%s` fence in `%s` is ignored; one block only"
            % (SETTINGS_FENCE, SETTINGS_HEADING)
        )
    if lo >= 0 and not inside:
        problems.append("`%s` has no `%s` fence" % (SETTINGS_HEADING, SETTINGS_FENCE))
    block = (inside[0][1], inside[0][2]) if inside else None
    return block, problems


def _parse(text: str) -> tuple[Settings, list[str], set[str]]:
    """(settings, problems, the keys the block set validly). A line naming a key outside `SETTINGS_KEYS` is a problem naming the key and the line to delete, and changes nothing."""
    block, problems = _scan(text)
    problems = list(problems)
    found: dict[str, list[tuple[str, str | None]]] = {}
    if block:
        for line in text[block[0] : block[1]].splitlines():
            row = _split_line(line)
            if row is None:
                if line.strip():
                    problems.append("not a `key: value` line: %r" % line.strip())
                continue
            if row[0] not in SETTINGS_KEYS:
                problems.append(refusal(row[0], line.strip()))
                continue
            found.setdefault(row[0], []).append((row[1], row[2]))
    values: dict = {}
    notes: dict = {}
    for key, rows in found.items():
        if len(rows) > 1:
            problems.append("%s: set %d times; the default is used" % (key, len(rows)))
        else:
            try:
                values[key] = _value(key, rows[0][0])
            except ValueError as exc:
                problems.append(str(exc))
                continue
            if rows[0][1]:
                notes[key] = rows[0][1]
    level = values.get(EFFORT_KEY, wl_effort.FAILSAFE)
    got, resolved = resolve(level)
    fence = {k: v for k, v in values.items() if k != EFFORT_KEY}
    return dataclasses.replace(got, notes=notes, **fence), problems + resolved, set(values)


def settings(text: str) -> tuple[Settings, list[str]]:
    """The effective settings of a QUEUE.md text and the problems found. A missing section is all defaults and no problem; a bad `effort:` value is `on`, a bad `vm_legs:` value is `github`, and a line naming any other key is refused by name."""
    got, problems, _set = _parse(text)
    return got, ["%s: %s" % (QUEUE_REL, p) for p in problems]


def sources(text: str) -> dict[str, str]:
    """Per key, where its value came from: `QUEUE.md` when the block sets `effort` validly, `effort <level>` when the level's bundle sets a switch, else `default`."""
    got, _problems, present = _parse(text)
    bundled = wl_effort.bundle(got.effort)
    return {
        k: "QUEUE.md" if k in present else "effort %s" % got.effort if k in bundled else "default"
        for k in KNOWN_KEYS
    }


def settings_for(root, rev: str = "") -> tuple[Settings, list[str]]:
    """`settings` over the working tree's QUEUE.md, or over `git show <rev>:agent/plans/QUEUE.md`. An absent working-tree file is all defaults (fixtures, other checkouts); an unreadable file or an unreadable rev is defaults and a problem."""
    root = pathlib.Path(root)
    if rev:
        import subprocess

        try:
            proc = subprocess.run(
                ["git", "-C", str(root), "show", "%s:%s" % (rev, QUEUE_REL)],
                capture_output=True,
                text=True,
                check=False,
                timeout=20,
            )
        except (OSError, subprocess.SubprocessError) as exc:
            return _DEFAULTS, ["%s at %s is unreadable: %s" % (QUEUE_REL, rev, exc)]
        if proc.returncode != 0:
            return _DEFAULTS, [
                "%s at %s is unreadable: %s" % (QUEUE_REL, rev, proc.stderr.strip()[:160])
            ]
        return settings(proc.stdout)
    path = root / QUEUE_REL
    if not path.exists():
        return _DEFAULTS, []
    try:
        return settings(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError) as exc:
        return _DEFAULTS, ["%s is unreadable: %s" % (QUEUE_REL, exc)]


def _line(key: str, value, note: str | None) -> str:
    shown = ("on" if value else "off") if key in BOOL_KEYS else str(value)
    return "%s: %s%s" % (key, shown, (NOTE_SEP + note) if note else "")


def set_settings(text: str, updates: dict[str, str], note: str | None = None) -> str:
    """`text` with `updates` ({key: raw value}) written into the settings fence. The keys are `SETTINGS_KEYS` (`effort`, `vm_legs`). Only the fence's lines change: each updated key's line is replaced (later duplicates of it dropped) or appended, every other byte stays. An EMPTY value removes the line, so the default decides (`on` for `effort`, `github` for `vm_legs`). An absent section is created above `## Promoted` with an `effort` line and the updated keys' lines.

    `note` is attached to each updated line. Without it, a line keeps its note when its value is unchanged and loses it when the value changes (a stale reason is worse than none). ValueError, nothing written, for a key outside `SETTINGS_KEYS` (refused by name), a bad value, a multi-line note, or a structurally broken block (section below Promoted, a second or unclosed fence)."""
    for key in updates:
        if key not in SETTINGS_KEYS:
            raise ValueError("%r is not a setting (the only ones are %s)" % (key, _only_ones()))
    drop = {k for k, v in updates.items() if not str(v).strip()}
    typed = {k: _value(k, v) for k, v in updates.items() if k not in drop}
    if note is not None:
        note = note.strip()
        if "\n" in note or "\r" in note:
            raise ValueError("a note is one line")
    block, structural = _scan(text)
    if structural:
        raise ValueError("; ".join(structural))
    cur, _problems = settings(text)
    notes = cur.notes

    def note_for(key: str) -> str | None:
        if note is not None:
            return note
        return notes.get(key) if typed[key] == getattr(cur, key) else None

    if block is None:
        merged = dict(typed)
        merged.setdefault(EFFORT_KEY, wl_effort.FAILSAFE)
        lines = [
            _line(k, merged[k], note_for(k) if k in typed else None)
            for k in SETTINGS_KEYS
            if k in merged
        ]
        section = "%s\n\n```%s\n%s\n```\n\n" % (SETTINGS_HEADING, SETTINGS_FENCE, "\n".join(lines))
        prom = re.search(r"(?m)^%s[ \t]*$" % re.escape(PROMOTED_HEADING), text)
        if prom:
            return text[: prom.start()] + section + text[prom.start() :]
        sep = "" if not text or text.endswith("\n\n") else ("\n" if text.endswith("\n") else "\n\n")
        return text + sep + section.rstrip("\n") + "\n"
    out: list[str] = []
    done: set[str] = set()
    for line in text[block[0] : block[1]].splitlines(keepends=True):
        row = _split_line(line)
        if row is not None and row[0] in drop:
            continue
        if row is not None and row[0] in typed:
            if row[0] not in done:
                done.add(row[0])
                out.append(_line(row[0], typed[row[0]], note_for(row[0])) + "\n")
            continue
        out.append(line)
    out.extend(
        _line(key, typed[key], note_for(key)) + "\n"
        for key in SETTINGS_KEYS
        if key in typed and key not in done
    )
    return text[: block[0]] + "".join(out) + text[block[1] :]


def solo_plans(text: str) -> set[str]:
    """The Promoted and Generated entries whose note ends with ` -- solo`. Many plans are worked at once (operator ruling #48709b8c), so the marker is shown in the In-flight block and decides nothing."""
    block = (generated_text(text) or "").split(NOT_QUEUED_HEADING, 1)[0]
    return {
        m.group(1)
        for body in (promoted_text(text), block)
        for m in ENTRY.finditer(body)
        if _SOLO.search(m.group(0))
    }


# ---------------------------------------------------------------- the render


@dataclasses.dataclass(frozen=True)
class Row:
    """One queued plan: its path, Status, `(blocked, held, op, ai)` with the held value and the rank inherited from its dependents, and its box counts."""

    rel: str
    status: str
    key: tuple[int, int, int, int]
    done: int
    opened: int


@dataclasses.dataclass(frozen=True)
class Queue:
    """The render's input: `rows` in queue order, and `skipped`, the `### Not queued` lines as (plan path or "", reason)."""

    rows: tuple[Row, ...] = ()
    skipped: tuple[tuple[str, str], ...] = ()


def box_counts(path: pathlib.Path) -> tuple[int, int] | None:
    """(open, done) by `rediacc_hooks.plan_gate.open_boxes`' rule: the parser's count against the raw line count, the larger open count wins. None when the file cannot be read."""
    import wl_planfile

    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    parsed_open, parsed_done = wl_planfile.plan_boxes(text)
    raw_open, raw_done = wl_planfile.raw_box_counts(text)
    return max(len(parsed_open), raw_open), max(len(parsed_done), raw_done)


def parent_of(rel: str, graph) -> str | None:
    """The live plan a sub-plan belongs to: `PLAN-<parent>.<suffix>.md` is a part of `PLAN-<parent>.md`, the longest such parent first. None for a plan that is no part."""
    import wl_plandeps as D

    stem = rel.rsplit("/", 1)[-1][: -len(".md")]
    while "." in stem:
        stem = stem.rsplit(".", 1)[0]
        target = graph.resolve(stem + ".md")
        if target.state == D.LIVE and target.rel != rel:
            return target.rel
    return None


def _reach(start: str, succ: dict[str, set[str]]) -> set[str]:
    seen: set[str] = set()
    stack = list(succ.get(start, ()))
    while stack:
        cur = stack.pop()
        if cur not in seen:
            seen.add(cur)
            stack.extend(succ.get(cur, ()))
    return seen


def _cycle_path(start: str, succ: dict[str, set[str]]) -> list[str]:
    """The shortest closed path start -> ... -> start over `succ`, ties broken by path order."""
    queue = [[start]]
    seen = {start}
    while queue:
        path = queue.pop(0)
        for nxt in sorted(succ.get(path[-1], ())):
            if nxt == start:
                return [*path, start]
            if nxt not in seen:
                seen.add(nxt)
                queue.append([*path, nxt])
    return [start, start]


def break_cycles(prereqs: dict[str, set[str]], key) -> list[tuple[list[str], str]]:
    """Make `prereqs` acyclic IN PLACE. Each strongly connected group loses the in-group edges of its best-keyed member, which is then queued first; repeated until no cycle is left. Returns [(closed cycle path, the member it was broken at)]."""
    broken: list[tuple[list[str], str]] = []
    while True:
        reach = {rel: _reach(rel, prereqs) for rel in prereqs}
        cyclic = sorted((rel for rel in prereqs if rel in reach[rel]), key=key)
        if not cyclic:
            return broken
        brk = cyclic[0]
        group = {rel for rel in reach[brk] if brk in reach[rel]}
        broken.append((_cycle_path(brk, prereqs), brk))
        prereqs[brk] -= group


def live_plans(root) -> Queue:
    """The queue over the tracked live plans: no plan without an open box, a prerequisite before every plan that needs it, then (held, progress tier, op, ai, path)."""
    import heapq

    import wl_planconc as X
    import wl_plandeps as D
    import wl_planfile
    import wl_store

    root = pathlib.Path(root)
    tracked = {
        p.relative_to(root).as_posix() for p in wl_store.agent_plan_files(root, tracked_only=True)
    }
    untracked = {p.relative_to(root).as_posix() for p in wl_store.agent_plan_files(root)} - tracked
    full = D.Graph.load(root)
    graph = D.Graph(
        {r: t for r, t in full.texts.items() if r not in untracked}, full.index_text, root
    )
    found: dict[str, tuple[str, int, int]] = {}
    skipped: list[tuple[str, str]] = []
    for rel, info in graph.plans.items():
        status = info.header.status
        if (
            rel not in tracked
            or info.folder != D.PLANS_DIR
            or info.stub
            or status in wl_planfile.FINISHED_STATES
            or status == D.REMOVED_STATUS
        ):
            continue
        counts = box_counts(root / rel)
        if counts is None:
            skipped.append((rel, NOT_READ))
        elif counts[0] == 0:
            skipped.append((rel, ALL_TICKED if counts[1] else NO_BOXES))
        else:
            found[rel] = (status, counts[1], counts[0])

    # The edges: every Depends-On (a task ref `PLAN-x.md#T3` resolves to its plan, `wl_plandeps.Graph.resolve`) and every sub-plan, which its parent needs first.
    rev = X._dependents(graph)
    parents = {rel: parent_of(rel, graph) for rel in graph.plans if graph.is_required(rel)}
    for sub, parent in parents.items():
        if parent is not None and graph.is_required(parent):
            rev.setdefault(sub, set()).add(parent)
    prereqs: dict[str, set[str]] = {rel: set() for rel in found}
    for prereq, dependents in rev.items():
        for rel in dependents:
            if rel in found and prereq in found:
                prereqs[rel].add(prereq)

    # A prerequisite inherits the least-held value, the best progress tier and the best rank (`wl_planconc.rank`) of everything that needs it, so a held prerequisite of an unheld plan is not pushed behind the unheld plans.
    def tier(rel: str) -> int:
        return 0 if found[rel][1] else 1

    def held(rel: str) -> int:
        return 1 if found[rel][0] == X.HELD_STATUS else 0

    keys: dict[str, tuple] = {}
    for rel in found:
        needs_it = [d for d in _reach(rel, rev) if d in found]
        least_held = min([held(rel)] + [held(d) for d in needs_it])
        best = min([tier(rel)] + [tier(d) for d in needs_it])
        keys[rel] = (least_held, best, *X.rank(rel, graph, rev), rel)
    cycles = break_cycles(prereqs, keys.__getitem__)

    needers: dict[str, set[str]] = {rel: set() for rel in found}
    for rel, pres in prereqs.items():
        for pre in pres:
            needers[pre].add(rel)
    waiting = {rel: set(pres) for rel, pres in prereqs.items()}
    heap = [keys[rel] for rel in found if not waiting[rel]]
    heapq.heapify(heap)
    rows: list[Row] = []
    while heap:
        rel = heapq.heappop(heap)[-1]
        status, done, opened = found[rel]
        is_held, _tier, op, ai, _rel = keys[rel]
        blocked = 1 if graph.roots(rel) or prereqs[rel] else 0
        rows.append(Row(rel, status, (blocked, is_held, op, ai), done, opened))
        for nxt in sorted(needers[rel]):
            waiting[nxt].discard(rel)
            if not waiting[nxt]:
                heapq.heappush(heap, keys[nxt])
    skipped.sort()
    for path, brk in cycles:
        names = " -> ".join(r.rsplit("/", 1)[-1] for r in path)
        skipped.append(("", CYCLE % (names, brk.rsplit("/", 1)[-1])))
    return Queue(tuple(rows), tuple(skipped))


def note(row: Row) -> str:
    """`P1 (operator), approved, in progress (2 of 5 boxes ticked)`, `P3, held, not started`, with `, dep-blocked` while a dependency is still open."""
    blocked, _held, op, ai = row.key
    if op < 4:
        rank = "P%d (operator)" % op
    elif ai < 4:
        rank = "P%d" % ai
    else:
        rank = "P- (no Priority)"
    progress = (
        "in progress (%d of %d boxes ticked)" % (row.done, row.done + row.opened)
        if row.done
        else "not started"
    )
    return "%s, %s, %s%s" % (
        rank,
        row.status or "no Status",
        progress,
        ", dep-blocked" if blocked else "",
    )


def render_block(queue: Queue, exclude) -> str:
    """The numbered lines between the markers, then the `### Not queued` list. Promoted entries are left out of both."""
    skip = set(exclude)
    keep = [r for r in queue.rows if r.rel not in skip]
    out = "".join("%d. %s -- %s\n" % (i, r.rel, note(r)) for i, r in enumerate(keep, 1))
    if not keep:
        out = "(no live plan outside Promoted)\n"
    lines = [
        "- %s -- %s\n" % (rel, why) if rel else "- %s\n" % why
        for rel, why in queue.skipped
        if rel not in skip
    ]
    if lines:
        out += "\n%s\n\n%s" % (NOT_QUEUED_HEADING, "".join(lines))
    return out


def render(text: str, queue: Queue) -> str:
    """`text` with its generated block replaced by the render over `queue`. Every byte outside the block is kept."""
    promoted, _gen = entries(text)
    block = "%s\n%s%s" % (GEN_BEGIN, render_block(queue, promoted), GEN_END)
    m = _BLOCK.search(text)
    if m:
        return text[: m.start()] + block + text[m.end() :]
    sep = "" if text.endswith("\n\n") or not text else ("\n" if text.endswith("\n") else "\n\n")
    return "%s%s%s\n\n%s\n" % (text, sep, GENERATED_HEADING, block)


SKELETON = (
    "# Plan queue\n\n"
    "`## Promoted` is hand-ordered and wins; `## Generated` is rendered between the markers.\n\n"
    "%s\n\n" % PROMOTED_HEADING
)


def want(root) -> tuple[str, str]:
    """(on-disk text, rendered text): the generated block and the Promoted progress block both rendered. An absent file renders from SKELETON."""
    path = pathlib.Path(root) / QUEUE_REL
    try:
        got = path.read_text(encoding="utf-8")
    except OSError:
        got = ""
    return got, render(with_fresh_progress(root, got or SKELETON), live_plans(root))


def refresh(root) -> bool:
    """Rewrite the generated block of an EXISTING queue file; True when it changed. A root with no queue file is left without one (fixtures, other checkouts)."""
    path = pathlib.Path(root) / QUEUE_REL
    if not path.is_file():
        return False
    got, new = want(root)
    if got == new:
        return False
    import wl_planrec as R

    R.write_atomic(path, new)
    return True


def problems(root, update: bool = False) -> list[str]:
    """The freshness check: [] when the file equals its render. `update` writes the render (creating the file from SKELETON when absent) instead of reporting."""
    got, new = want(root)
    if got == new:
        return []
    if update:
        import wl_planrec as R

        R.write_atomic(pathlib.Path(root) / QUEUE_REL, new)
        print("✓ wrote %s" % QUEUE_REL)
        return []
    if not got:
        what = "is absent"
    else:
        stale = []
        if progress_text(got) != progress_text(new):
            stale.append(
                "a Promoted progress block that disagrees with the plans' boxes (a box was ticked or reopened, an entry was added or removed, or the block was edited by hand)"
            )
        if generated_text(got) != generated_text(new):
            stale.append(
                "a generated section that differs from the render (the plan order changed)"
            )
        what = "has " + " and ".join(stale or ["a rendered part that differs from the render"])
    return [
        "%s %s. Regenerate and commit it:\n"
        "      npm run check:ci-plan-record -- --update\n"
        "      git add %s" % (QUEUE_REL, what, QUEUE_REL)
    ]


# ------------------------------------------------------------ the Promoted progress block
# Operator order 2026-10-08 (worklist #1420d4b8): the `## Promoted` section shows the general progress of all its plans and a completed/all box ratio per plan, and the Stop hook keeps it current. The block sits directly under the `## Promoted` heading, between PROGRESS_BEGIN and PROGRESS_END: one overall line, then one table row per numbered entry carrying that entry's own number, its
# done/total box ratio and its state. Every count is read from the plan files by `rediacc_hooks.plan_gate.open_boxes`, the merge gate's rule (parser count against raw line count, a `Moved-To:` stub followed); an entry whose file is gone is looked for under `agent/plans/_done/`. `.ci/config/plan-boxes.json` is the committed second reading of the same boxes and
# check:ci-plan-boxes holds it equal to the files, so the block cannot disagree with the registry without one of the two gates going red.
#
# A LEDGER, NOT RUNTIME STATE. Its inputs are tracked files, so a clean CI checkout reproduces it: `want` renders it and `problems` (check:ci-plan-record RQ) compares it, so a hand edit or a missed render is a finding. It self-heals locally: `refresh` (the plan verbs, through `wl_planrec.refresh_index`) and `refresh_inflight` (every Stop-hook run, `--queue-set` and `--phase`) both re-render it.

PROGRESS_DONE_DIR = "agent/plans/_done/"


@dataclasses.dataclass(frozen=True)
class EntryProgress:
    """One numbered Promoted entry: its number as written, its plan path, its open and done box counts, and `why` ("" when the counts are real, else why they could not be read)."""

    num: str
    rel: str
    opened: int
    done: int
    why: str = ""

    @property
    def total(self) -> int:
        return self.opened + self.done

    @property
    def finished(self) -> bool:
        """Every box ticked. A plan with no box is not finished: nothing proves it."""
        return not self.why and self.opened == 0 and self.done > 0


_ENTRY_NUM = re.compile(r"^[ \t]*(\d+)[.)]")


def promoted_numbered(text: str) -> list[tuple[str, str]]:
    """[(entry number as written, plan path)] of the Promoted entries in file order."""
    out = []
    for m in ENTRY.finditer(promoted_text(text)):
        num = _ENTRY_NUM.match(m.group(0))
        out.append((num.group(1) if num else "?", m.group(1)))
    return out


def _plan_gate():
    """`rediacc_hooks.plan_gate`, reached through the canonical `.claude` sys.path hop (`.claude/rediacc_hooks/syspath.py`, loaded by file because this module lives outside that package)."""
    helper = pathlib.Path(__file__).resolve().parents[2] / "rediacc_hooks" / "syspath.py"
    spec = importlib.util.spec_from_file_location("_rediacc_syspath", helper)
    if spec is None or spec.loader is None:
        msg = "cannot load %s" % helper
        raise ImportError(msg)
    syspath = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(syspath)
    syspath.on_sys_path(syspath.CLAUDE_DIR)
    return importlib.import_module("rediacc_hooks.plan_gate")


def entry_counts(root, rel: str, gate=None) -> tuple[int, int, str]:
    """(open, done, why) for one Promoted plan by `plan_gate.open_boxes`, with the `_done/` fallback for an entry whose file was moved out of agent/plans. A plan with no boxes reads as (0, 0, "") so it renders as "no boxes", not as unreadable."""
    pg = gate or _plan_gate()
    import wl_core

    # Counted once per state of the plan file: one stop asks for each Promoted plan about four times.
    opened, done, why = wl_core.file_memo(
        "entry-counts:%d:%s" % (id(pg), rel),
        pathlib.Path(root) / rel,
        lambda: pg.open_boxes(str(root), rel),
    )
    if why and not (pathlib.Path(root) / rel).is_file():
        moved = PROGRESS_DONE_DIR + rel.rsplit("/", 1)[-1]
        if (pathlib.Path(root) / moved).is_file():
            opened, done, why = pg.open_boxes(str(root), moved)
    if why and "has no boxes" in why:
        return 0, 0, ""
    return opened, done, why


def promoted_progress(root, text: str) -> tuple[EntryProgress, ...]:
    """The progress of every numbered Promoted entry of `text`, counted against the plan files under `root`."""
    numbered = promoted_numbered(text)
    if not numbered:
        return ()
    gate = _plan_gate()
    cache: dict[str, tuple[int, int, str]] = {}
    out = []
    for num, rel in numbered:
        if rel not in cache:
            cache[rel] = entry_counts(root, rel, gate)
        opened, done, why = cache[rel]
        out.append(EntryProgress(num, rel, opened, done, why))
    return tuple(out)


def _state(row: EntryProgress) -> str:
    if row.why:
        return "unreadable: %s" % row.why.replace("|", "/")
    if row.total == 0:
        return "no boxes"
    if row.opened == 0:
        return "done"
    return "%d open" % row.opened


def render_progress(rows) -> str:
    """The lines between the progress markers: the overall readings one fact per line (operator request 2026-12-07: plans done, boxes done, boxes open), then one table row per entry. Each plan counts once in the overall lines, however many entries name it. Every number is read from the plan files alone, so a copy of `agent/plans` with no git and no ledger renders the same bytes (the waits, partly done and pace readings ride the in-flight block, `promoted_detail_lines`)."""
    rows = tuple(rows)
    if not rows:
        return "Promoted: no entries.\n"
    unique: dict[str, EntryProgress] = {}
    for row in rows:
        unique.setdefault(row.rel, row)
    plans_done = sum(1 for r in unique.values() if r.finished)
    boxes_done = sum(r.done for r in unique.values() if not r.why)
    boxes_all = sum(r.total for r in unique.values() if not r.why)
    pct = "%d%%" % (boxes_done * 100 // boxes_all) if boxes_all else "no boxes"
    head = ["#", "Plan", "Boxes done", "State"]
    out = [
        "Promoted, from the plan files:\n",
        "- Plans done: %d of %d.\n" % (plans_done, len(unique)),
        "- Boxes done: %d of %d (%s).\n" % (boxes_done, boxes_all, pct),
        "- Boxes open: %d.\n" % (boxes_all - boxes_done),
    ]
    out += ["\n", "| %s |\n" % " | ".join(head), "|%s\n" % ("---|" * len(head))]
    for row in rows:
        ratio = "-" if row.why else "%d/%d" % (row.done, row.total)
        cells = [row.num, row.rel.rsplit("/", 1)[-1], ratio, _state(row)]
        out.append("| %s |\n" % " | ".join(cells))
    return "".join(out)


def progress_text(text: str) -> str | None:
    """The text between the progress markers, None when the block is absent."""
    m = _PROG_BLOCK.search(text)
    return m.group(1) if m else None


def with_progress(text: str, body: str) -> str:
    """`text` with its progress block holding `body`. A file without the block gains it directly under `## Promoted`, followed by one blank line; a file without that heading is returned unchanged. Every byte outside the block is kept, the hand-written entries included."""
    block = "%s\n%s%s" % (PROGRESS_BEGIN, body, PROGRESS_END)
    m = _PROG_BLOCK.search(text)
    if m:
        return text[: m.start()] + block + text[m.end() :]
    h = re.search(r"(?m)^%s[ \t]*$" % re.escape(PROMOTED_HEADING), text)
    if not h:
        return text
    tail = text[h.end() :]
    # Drop only the heading's own line break and the one blank line the block replaces: any further blank line belongs to the hand-written list.
    rest = tail[min(len(tail) - len(tail.lstrip("\n")), 2) :]
    return text[: h.end()] + "\n\n" + block + "\n" + ("\n" + rest if rest else "")


def without_progress(text: str) -> str:
    """`text` with its progress block and the blank line after it removed: the inverse of `with_progress`'s insertion, so the hand-written remainder can be compared byte for byte."""
    m = _PROG_BLOCK.search(text)
    if not m:
        return text
    end = m.end()
    end += 2 if text[end : end + 2] == "\n\n" else (1 if text[end : end + 1] == "\n" else 0)
    return text[: m.start()] + text[end:]


def with_fresh_progress(root, text: str) -> str:
    """`text` with its progress block re-rendered from the plan files under `root` (`render_progress`)."""
    if not re.search(r"(?m)^%s[ \t]*$" % re.escape(PROMOTED_HEADING), text):
        return text
    return with_progress(text, render_progress(promoted_progress(root, text)))


# ------------------------------------------------------------ what the open boxes wait on, partly done boxes, pace
# Operator ruling ASKED:2026-12-07T07:44Z: a block that counts only ticked boxes hides finished but unticked work, so the operator sees three more readings of the Promoted plans and a per-plan breakdown of them.
#
# THEY RIDE THE IN-FLIGHT BLOCK, NOT THE PROGRESS BLOCK (worklist #30a6614f, #352d4a2a, #706e6d49). Their inputs are the judgment ledger, the progress ledger and the box ledger's git history, and the committed progress block is compared by check:ci-plan-record in places that hold none of them the same way: the commit-policy pre-commit check runs `--rendered-only` on a `git checkout-index` copy with no `.git`, and RC on an export of HEAD's `agent/`. With the readings inside the progress block every plan commit whose QUEUE.md came from a working-tree render was refused, and the Stop hook's re-render left QUEUE.md dirty on every stop. `promoted_detail_lines` renders them into the in-flight block (`gather_inflight`), which is runtime state and never compared, so the committed block stays a function of `agent/plans` alone (`test_an_export_of_the_plans_alone_renders_the_working_tree_block`).
#
# WAITS. Each open box of a Promoted plan is classed by the writer survey compiler's rules (`wl_survey.box_classes`, over the plan files and the judgment ledger only, cached by input hash) and counted in one of seven buckets (`wl_survey.WAITS`): code owed, live run owed, done but not ticked (PRESENT, a ruling's closure, a judged PRESENT), a time window, the operator, GitHub, unsure (no rule decides it and no judge answered).
# PARTLY DONE. From `agent/ledgers/plan-box-progress.jsonl` (`partial_boxes`): an open box with a part landed (a `progress` row in state landed or proved, the latest row per clause), and of those the boxes whose every remaining part is owed to a live run.
# PACE. Boxes ticked and added in the 24 hours and the 7 days before the ANCHOR, the newest `(ticked)` stamp of the Promoted plans (`pace`): `.ci/config/plan-boxes.json` in the working tree against its last commit whose AUTHOR date is at or before the window start, read from HEAD of the checkout (`wl_survey.tracked_view`). A reworded box has a new sig, so it counts as added. The choice of source was measured on 2026-12-07: the full `git log` of the box ledger costs 0.25 s and one `git show` of it 10 ms, against `git log -p` over every Promoted plan.

# ESTIMATE (operator request 2026-12-07). The box ledger read the same way over the RATE_DAYS before the anchor gives the ticked and added boxes per plan (`Rate`); summed over the Promoted plans and divided by RATE_DAYS they are the daily rates, and the open boxes over the net rate (ticked minus added per day) give the completion date, counted from the anchor (`estimate`). A net rate at or below zero means the queue grows, which the line says plainly, and the gross date (open boxes over ticked per day) still shows one. Each plan's row gets the same gross estimate from its own ticks, or "no recent ticks".

BOX_LEDGER_REL = ".ci/config/plan-boxes.json"
PACE_WINDOWS = (("24 hours", 24 * 3600), ("7 days", 7 * 24 * 3600))
RATE_DAYS = 10
_TICK_STAMP = re.compile(r"\(ticked\) (\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?Z)")
LANDED_STATES = ("landed", "proved")
LIVE_OWED = "live-owed"
WAIT_LABELS = (
    ("code", "code"),
    ("live", "live run"),
    ("unticked", "done but not ticked"),
    ("time", "time"),
    ("operator", "operator"),
    ("github", "GitHub"),
    ("unsure", "unsure"),
)


@dataclasses.dataclass(frozen=True)
class Partial:
    """The partly done open boxes of one plan: `boxes` with a part landed, `landed` parts in all, `live_only` of those boxes waiting only on a live run, `owed` live parts those wait on."""

    boxes: int = 0
    landed: int = 0
    live_only: int = 0
    owed: int = 0

    def __add__(self, other: Partial) -> Partial:
        return Partial(
            self.boxes + other.boxes,
            self.landed + other.landed,
            self.live_only + other.live_only,
            self.owed + other.owed,
        )


@dataclasses.dataclass(frozen=True)
class Rate:
    """The box ledger over the RATE_DAYS before the anchor: `ticked` and `added` boxes per plan basename. `days` is 0 when the ledger history does not reach that far back (or cannot be read), and then there is no rate."""

    days: int = 0
    ticked: dict = dataclasses.field(default_factory=dict)
    added: dict = dataclasses.field(default_factory=dict)

    def per_day(self, bases) -> tuple[float, float]:
        """(ticked per day, added per day) summed over the plan basenames `bases`."""
        if not self.days:
            return 0.0, 0.0
        bases = set(bases)
        ticked = sum(n for b, n in self.ticked.items() if b in bases)
        added = sum(n for b, n in self.added.items() if b in bases)
        return ticked / self.days, added / self.days


@dataclasses.dataclass(frozen=True)
class Pace:
    """`anchor` (the newest tick stamp, minute precision, "" when none), `at` (the same as an epoch), `windows`: (label, ticked, added) per window, the two counts None when the box ledger has no commit that old, and `rate` (`Rate`) over RATE_DAYS."""

    anchor: str = ""
    windows: tuple = ()
    at: int = 0
    rate: Rate = dataclasses.field(default_factory=Rate)


@dataclasses.dataclass(frozen=True)
class Estimate:
    """A completion estimate for `open` boxes at `ticked` and `added` boxes per day from the epoch `start`: `net_date` (open over ticked minus added, "" when that is zero or negative) and `gross_date` (open over ticked, "" with no ticks), both YYYY-MM-DD."""

    open: int
    ticked: float
    added: float
    net_date: str = ""
    gross_date: str = ""

    @property
    def growing(self) -> bool:
        return self.ticked - self.added <= 0


def _date_after(start: int, open_n: int, per_day: float) -> str:
    import math
    import time

    if per_day <= 0:
        return ""
    days = math.ceil(open_n / per_day)
    return time.strftime("%Y-%m-%d", time.gmtime(start + days * 86400))


def estimate(open_n: int, ticked: float, added: float, start: int) -> Estimate:
    """The completion estimate of `open_n` boxes (the ESTIMATE comment above)."""
    return Estimate(
        open_n,
        ticked,
        added,
        _date_after(start, open_n, ticked - added),
        _date_after(start, open_n, ticked),
    )


def _rate_text(x: float) -> str:
    """A daily rate: whole numbers from 10 up, one decimal below."""
    return "%d" % round(x) if abs(x) >= 10 else ("%.1f" % x).replace("-0.0", "0.0")


@dataclasses.dataclass(frozen=True)
class Detail:
    """The extra readings per counted plan rel: `waits` {rel: {bucket: n}}, `partial` {rel: Partial}, and the one `pace`; `counted` maps an entry's rel to the rel its boxes were read from."""

    counted: dict
    waits: dict
    partial: dict
    pace: Pace


def _wl(name: str):
    return importlib.import_module(name)


def counted_rel(root, rel: str) -> str | None:
    """The rel whose boxes an entry counts: the entry's own file, the target of its `Moved-To:` stub, or its `_done/` copy; None when none exists."""
    base = pathlib.Path(root)
    path = base / rel
    if path.is_file():
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            return None
        target = _wl("wl_store").stub_target_of_text(text).removeprefix("./")
        return target if target and (base / target).is_file() else rel
    moved = PROGRESS_DONE_DIR + rel.rsplit("/", 1)[-1]
    return moved if (base / moved).is_file() else None


def partial_boxes(root, rel: str, open_sigs, rows=None) -> Partial:
    """The partly done boxes among `open_sigs` of the plan `rel`, from the latest progress row per clause (`wl_planbox.box_state`). A box waits only on a live run when every clause of its map (the clauses its rows name, when it has none) is landed, proved or live-owed and one is live-owed."""
    pb = _wl("wl_planbox")
    rows = pb.read_progress(root) if rows is None else rows
    mine = [r for r in rows if pb.same_plan(r.get("plan"), rel)]
    out = Partial()
    for sig in sorted(set(open_sigs)):
        state = pb.box_state(root, rel, sig, mine)
        landed = sum(1 for st, _ref in state.values() if st in LANDED_STATES)
        if not landed:
            continue
        owed = sum(1 for st, _ref in state.values() if st == LIVE_OWED)
        cmap = pb.clause_map(root, rel, sig, mine)
        ids = [c["id"] for c in cmap] if cmap else list(state)
        settled = all(
            (state.get(i) or state.get("all") or ("", ""))[0] in (*LANDED_STATES, LIVE_OWED)
            for i in ids
        )
        live_only = bool(owed) and settled
        out = out + Partial(1, landed, int(live_only), owed if live_only else 0)
    return out


def _ledger_sets(raw: str | None) -> tuple[set, set] | None:
    """(every box, the done boxes) of a box ledger document as (plan basename, sig) pairs, None when it cannot be read."""
    import json

    if raw is None:
        return None
    try:
        plans = json.loads(raw).get("plans") or {}
    except (ValueError, AttributeError):
        return None
    every, done = set(), set()
    for rel, row in plans.items():
        base = str(rel).rsplit("/", 1)[-1]
        opened = {(base, s) for s in (row or {}).get("open_sigs") or ()}
        ticked = {(base, s) for s in (row or {}).get("done_sigs") or ()}
        every |= opened | ticked
        done |= ticked
    return every, done


def pace(root, texts, view=None) -> Pace:
    """Boxes ticked and added per window before the newest `(ticked)` stamp of `texts` (the section comment above): the box ledger as the file under `root` holds it, against its history read through `view` (None: `wl_survey.tracked_view(root)`)."""
    import calendar
    import time

    stamps = [m.group(1) for t in texts for m in _TICK_STAMP.finditer(t or "")]
    if not stamps:
        return Pace()

    def epoch(stamp: str) -> int:
        fmt = "%Y-%m-%dT%H:%M:%SZ" if stamp.count(":") == 2 else "%Y-%m-%dT%H:%MZ"
        return calendar.timegm(time.strptime(stamp, fmt))

    anchor = epoch(max(stamps, key=epoch))
    view = view or _wl("wl_survey").tracked_view(root)
    try:
        current = (pathlib.Path(root) / BOX_LEDGER_REL).read_text(encoding="utf-8")
    except OSError:
        current = None
    now = _ledger_sets(current)
    history = view.log(BOX_LEDGER_REL)
    windows: list[Any] = []
    for label, span in PACE_WINDOWS:
        cut = anchor - span
        base_sha = next((sha for sha, at in history if at <= cut), None)
        then = _ledger_sets(view.show(base_sha, BOX_LEDGER_REL)) if base_sha else None
        if now is None or then is None:
            windows.append((label, None, None))
            continue
        windows.append((label, len(now[1] - then[1]), len(now[0] - then[0])))
    rate = Rate()
    cut = anchor - RATE_DAYS * 86400
    base_sha = next((sha for sha, at in history if at <= cut), None)
    then = _ledger_sets(view.show(base_sha, BOX_LEDGER_REL)) if base_sha else None
    if now is not None and then is not None:
        ticked: dict[str, int] = {}
        added: dict[str, int] = {}
        for base, _sig in now[1] - then[1]:
            ticked[base] = ticked.get(base, 0) + 1
        for base, _sig in now[0] - then[0]:
            added[base] = added.get(base, 0) + 1
        rate = Rate(RATE_DAYS, ticked, added)
    return Pace(time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime(anchor)), tuple(windows), anchor, rate)


def promoted_detail(root, rows) -> Detail:
    """The wait buckets, the partly done boxes and the pace of the Promoted entries `rows` (`promoted_progress`)."""
    sv = _wl("wl_survey")
    pb = _wl("wl_planbox")
    root = str(root)
    counted = {}
    for row in rows:
        if not row.why and row.rel not in counted:
            got = counted_rel(root, row.rel)
            if got:
                counted[row.rel] = got
    rels = list(dict.fromkeys(counted.values()))
    view = sv.tracked_view(root)
    classes = sv.box_classes(root, rels) if rels else {}
    waits: dict[str, dict[str, int]] = {rel: {} for rel in rels}
    for (rel, _sig), cls in classes.items():
        bucket = sv.WAIT_OF.get(cls, "unsure")
        if rel in waits:
            waits[rel][bucket] = waits[rel].get(bucket, 0) + 1
    progress_rows = pb.read_progress(root)
    open_sigs: dict[str, set[str]] = {rel: set() for rel in rels}
    for rel, sig in classes:
        open_sigs.setdefault(rel, set()).add(sig)
    partial = {rel: partial_boxes(root, rel, open_sigs[rel], progress_rows) for rel in rels}
    texts = []
    for rel in rels:
        try:
            texts.append((pathlib.Path(root) / rel).read_text(encoding="utf-8", errors="replace"))
        except OSError:
            continue
    return Detail(counted, waits, partial, pace(root, texts, view))


def _plural(n: int, word: str) -> str:
    return "%d %s%s" % (n, word, "" if n == 1 else "s")


def _detail_lines(detail: Detail) -> list[str]:
    total: dict[str, int] = {}
    for counts in detail.waits.values():
        for bucket, n in counts.items():
            total[bucket] = total.get(bucket, 0) + n
    waits = ", ".join("%s %d" % (label, total.get(key, 0)) for key, label in WAIT_LABELS)
    out = ["Open boxes wait on: %s." % waits]
    part = Partial()
    for p in detail.partial.values():
        part = part + p
    if part.boxes:
        out.append(
            "Partly done: %d open %s with landed parts (%s landed), %d of them waiting only on a live run (%s owed)."
            % (
                part.boxes,
                "box" if part.boxes == 1 else "boxes",
                _plural(part.landed, "part"),
                part.live_only,
                _plural(part.owed, "part"),
            )
        )
    else:
        out.append("Partly done: no open box has a landed part.")
    pc = detail.pace
    if not pc.anchor:
        out.append("Pace: no tick stamp in the Promoted plans, so no window to count.")
    else:
        for label, ticked, added in pc.windows:
            if ticked is None:
                out.append(
                    "Pace, last %s to the newest tick (%s): no box ledger history that old."
                    % (label, pc.anchor)
                )
            else:
                out.append(
                    "Pace, last %s to the newest tick (%s): %d ticked, %d added."
                    % (label, pc.anchor, ticked, added)
                )
    return out


def _estimate_lines(rows, detail: Detail) -> list[str]:
    """The RATE_DAYS pace line and the overall completion estimate of the Promoted plans (the ESTIMATE comment above)."""
    pc = detail.pace
    if not pc.anchor:
        return []
    if not pc.rate.days:
        return [
            "%d-day pace: the box ledger history does not reach %d days before %s, so no estimate."
            % (RATE_DAYS, RATE_DAYS, pc.anchor)
        ]
    bases = {rel.rsplit("/", 1)[-1] for rel in detail.counted.values()}
    ticked, added = pc.rate.per_day(bases)
    out = [
        "%d-day pace of the Promoted plans, to the newest tick (%s): %s ticked/day, %s added/day, net %s/day."
        % (RATE_DAYS, pc.anchor, _rate_text(ticked), _rate_text(added), _rate_text(ticked - added))
    ]
    unique: dict[str, EntryProgress] = {}
    for row in rows:
        if not row.why:
            unique.setdefault(row.rel, row)
    open_n = sum(r.opened for r in unique.values())
    if not open_n:
        return [*out, "Estimated completion: no open box."]
    est = estimate(open_n, ticked, added, pc.at)
    if not est.growing:
        out.append(
            "Estimated completion: %s (%d open boxes at a net %s boxes/day)."
            % (est.net_date, open_n, _rate_text(ticked - added))
        )
        return out
    out.append(
        "Estimated completion: no net date, the queue is growing (adding %s boxes/day, ticking %s/day)."
        % (_rate_text(added), _rate_text(ticked))
    )
    if est.gross_date:
        out.append(
            "Estimated completion at the ticking pace alone: %s (%d open boxes at %s ticked/day)."
            % (est.gross_date, open_n, _rate_text(ticked))
        )
    else:
        out.append(
            "Estimated completion at the ticking pace alone: none, no box was ticked in %d days."
            % RATE_DAYS
        )
    return out


def _plan_estimate(row: EntryProgress, rel: str, detail: Detail) -> str:
    """One plan's gross estimate from its own RATE_DAYS tick rate, or "no recent ticks"."""
    pc = detail.pace
    if not pc.rate.days:
        return ""
    ticked, _added = pc.rate.per_day({rel.rsplit("/", 1)[-1]})
    if not ticked:
        return "no recent ticks"
    return "est. done %s at %s ticked/day" % (
        estimate(row.opened, ticked, 0.0, pc.at).gross_date,
        _rate_text(ticked),
    )


def _plan_detail(rel: str, detail: Detail) -> str:
    """One plan's waits and partly done boxes, the buckets it has none of left out."""
    counts = detail.waits.get(rel, {})
    waits = ", ".join(
        "%s %d" % (label, counts[key]) for key, label in WAIT_LABELS if counts.get(key)
    )
    p = detail.partial.get(rel, Partial())
    part = (
        "partly done %d (%d waiting only on a live run)" % (p.boxes, p.live_only) if p.boxes else ""
    )
    return "; ".join(x for x in (waits, part) if x) or "no open box classed"


def promoted_detail_lines(root, text: str) -> list[str]:
    """The in-flight lines of the readings the progress block does not carry (the section comment above): the waits, partly done and pace summary lines, the RATE_DAYS pace and the completion estimate, then one line per Promoted plan with open boxes and its own estimate, in entry order. [] without a Promoted entry."""
    rows = promoted_progress(root, text)
    if not rows:
        return []
    detail = promoted_detail(root, rows)
    out = [
        "- Promoted readings (runtime, from the judgment and progress ledgers and the box ledger history):"
    ]
    out += ["  - %s" % line for line in _detail_lines(detail)]
    out += ["  - %s" % line for line in _estimate_lines(rows, detail)]
    out += ["  - %s" % line for line in lease_lines(root)]
    seen: set[str] = set()
    for row in rows:
        rel = detail.counted.get(row.rel)
        if row.why or rel is None or rel in seen or not row.opened:
            continue
        seen.add(rel)
        parts = [_plan_detail(rel, detail), _plan_estimate(row, rel, detail)]
        out.append("  - %s: %s." % (row.rel.rsplit("/", 1)[-1], "; ".join(p for p in parts if p)))
    return out


# ------------------------------------------------------------ the lease lines of the in-flight readings
# Operator request 2026-12-07: next to the completion estimate, the writer worktrees (leases), one fact per line. They read the sources `./run.sh worktree leases`, `land --queue --status` and `gc` read, through their functions: the lease records and the trees on disk (`worktree_lease._read_records`, `_main_checkout`), the hold records (`wl_worktrees.read_holds`, the reader `worktree_lease._read_world` uses), the land queue (`land_queue.fold`, `deferred_leases`) and gc's own verdict per lease (`worktree_lease._judge`).
# THE GC VERDICT IS CACHED, NOT READ INLINE. One `_judge` pass over 107 leases took 38.6 s on 2026-12-07 (`run_gc` listing: git in every tree, the roster of every owner), and this block renders on every stop. So the verdict (live writer, unlanded commits, collectable) is read by a detached child (`python3 wl_planqueue.py --lease-cache <main>`, niced, one at a time under a lock) into LEASE_CACHE, and the render reads that file with its age; a missing or stale file starts the child (at most once per LEASE_RESPAWN_GAP) and renders the gc-backed facts as unavailable with that reason. Everything else is a file read at render time (about 10 ms). A source that cannot be read renders its line as unavailable with the reason, never an exception.
# The lines are runtime state: they ride `promoted_detail_lines`, which only the in-flight block renders, so the committed Promoted block never carries them.

LEASE_CACHE_NAME = "lease-gc-%s.json"
LEASE_CACHE_MAX_AGE = 600
LEASE_RESPAWN_GAP = 120
LEASE_DEFERRAL_KINDS = (
    "needs hand resolution",
    "open area",
    "held",
    "waits on another lease",
    "batch refused before picking",
    "uncommitted work",
    "other",
)
_SYSPATH_FILE = pathlib.Path(__file__).resolve().parents[2] / "rediacc_hooks" / "syspath.py"


def _ci(name: str):
    """`rediacc_ci.dev.<name>`, through the one scoped `.ci` loader the hooks share (`rediacc_hooks/syspath.py`)."""
    spec = importlib.util.spec_from_file_location("_wl_planqueue_syspath", _SYSPATH_FILE)
    if spec is None or spec.loader is None:
        raise ImportError("cannot load %s" % _SYSPATH_FILE)
    hop = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(hop)
    return hop.import_from_ci("rediacc_ci.dev.%s" % name)


def lease_cache_path(main) -> pathlib.Path:
    """The gc verdict cache of the main checkout `main`, beside the other Stop-hook caches under `$TMPDIR/claude-worklist/.judge`."""
    base = pathlib.Path(os.environ.get("TMPDIR", "/tmp"), "claude-worklist", ".judge")
    key = re.sub(r"[^A-Za-z0-9]", "_", str(main))[-40:]
    return base / (LEASE_CACHE_NAME % key)


def _why_text(exc: BaseException) -> str:
    return ("%s: %s" % (type(exc).__name__, exc)).strip().rstrip(":")[:160]


def _age_text(seconds: float) -> str:
    """`3d 4h`, `2h 05m` or `7m`."""
    s = max(0, int(seconds))
    if s >= 86400:
        return "%dd %dh" % (s // 86400, (s % 86400) // 3600)
    if s >= 3600:
        return "%dh %02dm" % (s // 3600, (s % 3600) // 60)
    return "%dm" % (s // 60)


def deferral_kind(why: str) -> str:
    """The reason class of one `land_queue.deferred_leases` reason, one of LEASE_DEFERRAL_KINDS."""
    lq = _ci("land_queue")
    why = why or ""
    if why.startswith("needs-hand-resolution") or lq.conflict_paths(why) is not None:
        return "needs hand resolution"
    if lq.AREA_HOLD_RE.match(why):
        return "open area"
    if why.startswith("is held for"):
        return "held"
    if why.startswith("it depends on lease"):
        return "waits on another lease"
    if why.startswith("the batch exited"):
        return "batch refused before picking"
    if why.startswith("uncommitted work"):
        return "uncommitted work"
    return "other"


def write_lease_cache(main) -> int:
    """The child's work: gc's verdict per lease of the main checkout `main` (`worktree_lease._judge`, the rows `gc` lists) into `lease_cache_path(main)`. 0 written, 1 another child holds the lock. A reading that raises is written as the cache's `error`, so the render names it."""
    import fcntl
    import json
    import time

    main = pathlib.Path(main)
    path = lease_cache_path(main)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(str(path) + ".lock", "a", encoding="utf-8") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 1
        start = time.time()
        doc: dict = {"at": start, "rows": {}, "error": ""}
        try:
            wt = _ci("worktree_lease")
            live_prefix = wt.RULE_LIVE + ":"
            with wt._project_env(main):
                world = wt._read_world(main)
                live = wt._read_live(main)
                ids = sorted({*world.records, *world.pins, *wt._holder_entries(main)})
                for lease_id in ids:
                    row = wt._judge(world, live, lease_id)
                    doc["rows"][lease_id] = {
                        "live": any(w.startswith(live_prefix) for w in row.why),
                        "writer": any(
                            w.startswith(live_prefix) and "the live writer" in w for w in row.why
                        ),
                        "unlanded": any(wt._is_unlanded_problem(w) for w in row.why),
                        "collectable": not row.why,
                    }
        except Exception as exc:
            doc["error"] = _why_text(exc)
        doc["seconds"] = round(time.time() - start, 1)
        _wl("wl_planrec").write_atomic(path, json.dumps(doc, sort_keys=True))
    return 0


def _lease_cache_busy(path: pathlib.Path) -> bool:
    import fcntl

    try:
        with open(str(path) + ".lock", "a", encoding="utf-8") as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                return True
            fcntl.flock(lock, fcntl.LOCK_UN)
    except OSError:
        return False
    return False


def spawn_lease_cache(main) -> None:
    """Start the detached, niced child that rewrites the gc verdict cache of `main`."""
    import subprocess
    import sys

    subprocess.Popen(
        [
            "nice",
            "-n",
            "10",
            sys.executable,
            str(pathlib.Path(__file__).resolve()),
            "--lease-cache",
            str(main),
        ],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
        cwd=str(pathlib.Path(__file__).resolve().parent),
    )


def read_lease_cache(main, now: float, spawn=None) -> tuple[dict | None, str]:
    """`(rows, note)`: the cached gc verdict rows of `main` and `as of <stamp>, <age> old`, or `(None, why)` when there is none to show. A missing or stale file (older than LEASE_CACHE_MAX_AGE) starts `spawn(main)` (`spawn_lease_cache` by default) unless a child already runs or one started within LEASE_RESPAWN_GAP; a stale file is still shown, with its age."""
    import json
    import time

    spawn = spawn_lease_cache if spawn is None else spawn
    path = lease_cache_path(main)
    doc = None
    why = ""
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(doc, dict) or not isinstance(doc.get("rows"), dict):
            doc, why = None, "the gc reading cache %s is not a reading" % path
    except FileNotFoundError:
        why = "no gc reading yet"
    except (OSError, ValueError) as exc:
        why = "the gc reading cache is unreadable (%s)" % _why_text(exc)
    at = float(doc.get("at") or 0) if doc else 0.0
    started = pathlib.Path(str(path) + ".started")
    if doc is None or now - at > LEASE_CACHE_MAX_AGE:
        try:
            last = started.stat().st_mtime
        except OSError:
            last = 0.0
        if _lease_cache_busy(path):
            why = why and "%s, a reading is running" % why
        elif now - last >= LEASE_RESPAWN_GAP:
            try:
                path.parent.mkdir(parents=True, exist_ok=True)
                started.touch()
                spawn(main)
                why = why and "%s, a reading started in the background (about 40 s)" % why
            except OSError as exc:
                why = why and "%s, and the background reading could not start (%s)" % (
                    why,
                    _why_text(exc),
                )
    if doc is None:
        return None, why
    if doc.get("error"):
        return None, "the last gc reading failed: %s" % doc["error"]
    stamp = time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime(at))
    return doc["rows"], "gc reading as of %s, %s old" % (stamp, _age_text(now - at))


def lease_lines(root, now: float | None = None, spawn=None) -> list[str]:
    """The lease facts of the checkout `root`, one per line (the section comment above). Never raises: a source that cannot be read renders its line as `unavailable (<why>)`."""
    import time

    now = time.time() if now is None else now
    try:
        return _lease_lines(root, now, spawn)
    except Exception as exc:
        return ["Leases: unavailable (%s)." % _why_text(exc)]


def _lease_lines(root, now: float, spawn) -> list[str]:
    try:
        wt = _ci("worktree_lease")
        import wl_landqueue

        lq = _ci("land_queue")
        watch = _wl("wl_worktrees")
        path = pathlib.Path(os.path.realpath(str(root)))
        main = wt._main_checkout(wt._holding_checkout(path) or path)
    except Exception as exc:
        return ["Leases: unavailable (%s)." % _why_text(exc)]
    out: list[str] = []
    records: dict = {}
    opened: list[str] = []
    try:
        records = wt._read_records(main)
        holder = main / wt.spike.HOLDER
        opened = [i for i in records if (holder / i).is_dir() and not (holder / i).is_symlink()]
    except Exception as exc:
        out.append("Leases open: unavailable (%s)." % _why_text(exc))
        records = {}
    hold_why = ""
    try:
        holds = {
            i: h
            for i, h in watch.read_holds(main / ".git").items()
            if not h.get("broken") and i in records
        }
    except Exception as exc:
        holds = None
        hold_why = _why_text(exc)
    queued: dict[str, str] = {}
    deferred: dict | None = None
    queue_why = ""
    try:
        common = lq.common_dir(main)
        for entry in wl_landqueue.reading(lq, "fold", common).values():
            if entry.get("state") in ("pending", "running"):
                for lease_id in entry.get("ids") or ():
                    if queued.get(lease_id) != "running":
                        queued[lease_id] = entry["state"]
        deferred = wl_landqueue.reading(lq, "deferred_leases", common)
    except Exception as exc:
        queue_why = _why_text(exc)
        queued = {}
    rows, gc_note = read_lease_cache(main, now, spawn) if records else ({}, "")
    if records:
        if rows is None:
            out.append("Leases open: %d (live writers unavailable: %s)." % (len(opened), gc_note))
        else:
            fresh = [i for i in opened if i not in rows]
            writers = sum(1 for i in opened if (rows.get(i) or {}).get("writer"))
            out.append(
                "Leases open: %d (%d with a live writer%s; %s)."
                % (
                    len(opened),
                    writers,
                    ", %d made after the gc reading" % len(fresh) if fresh else "",
                    gc_note,
                )
            )
    elif not out:
        out.append("Leases open: 0.")
    skip = set(queued) | set(deferred or {}) | set(holds or {})
    waiting: list[str] = []
    if rows is None:
        out.append("Leases finished and waiting to land: unavailable (%s)." % gc_note)
    else:
        waiting = [
            i
            for i in opened
            if i in rows and rows[i].get("unlanded") and not rows[i].get("live") and i not in skip
        ]
        out.append(
            "Leases finished and waiting to land (not queued, deferred or held): %d." % len(waiting)
        )
    if queue_why:
        out.append("Leases in the landing queue: unavailable (%s)." % queue_why)
        out.append("Leases deferred by a landing batch: unavailable (%s)." % queue_why)
    else:
        running = sum(1 for s in queued.values() if s == "running")
        out.append(
            "Leases in the landing queue: %d (%d pending, %d running)."
            % (len(queued), len(queued) - running, running)
        )
        counts: dict[str, int] = {}
        for d in (deferred or {}).values():
            kind = deferral_kind(str(d.get("why") or ""))
            counts[kind] = counts.get(kind, 0) + 1
        ranked = sorted(counts.items(), key=lambda kv: (-kv[1], LEASE_DEFERRAL_KINDS.index(kv[0])))
        out.append(
            "Leases deferred by a landing batch: %d%s."
            % (
                len(deferred or {}),
                " (%s)" % ", ".join("%s %d" % kv for kv in ranked) if ranked else "",
            )
        )
    if holds is None:
        out.append("Leases held, do not land: unavailable (%s)." % hold_why)
    else:
        out.append("Leases held, do not land: %d." % len(holds))
    if rows is None:
        out.append("Leases collectable by gc: unavailable (%s)." % gc_note)
    else:
        out.append(
            "Leases collectable by gc: %d." % sum(1 for r in rows.values() if r.get("collectable"))
        )
    if rows is not None:
        if waiting:
            ages = sorted((watch.finished_at(main, i, records.get(i) or {}), i) for i in waiting)
            at, lease_id = ages[0]
            out.append(
                "Oldest finished lease waiting to land: %s, %s."
                % (
                    lease_id,
                    "%s since its writer finished" % _age_text(now - at) if at else "age unknown",
                )
            )
        else:
            out.append("Oldest finished lease waiting to land: none.")
    return out


# ------------------------------------------------------------ retiring a moved plan's Promoted entry
# Worklist #7b9fe4f1: `check_plan_folders.py --move` moved finished plans into `_done/` and left their numbered entries behind, so 13 of 17 Promoted entries named stubs, their notes still promising to leave "when PR #600 merges" after it had. A plan that has moved is finished or withdrawn, so its entry has nothing left to order. This is the ONE write any tool makes to the Promoted entries: an entry whose plan file is a moved stub (`wl_store.plan_stub_target`, both halves of
# the stub header) is removed, its indented continuation lines with it, and the entries left are renumbered 1..n in file order. Every other byte stays. `--move` calls it for the one plan it moved, `check_plan_folders.py --retire-promoted` for every stub entry, and check:ci-plan-record RQ-MOVED (`moved_problems`) refuses a queue that still holds one.

RETIRE_VERB = "python3 .ci/scripts/quality/check_plan_folders.py --retire-promoted"
_CONTINUATION = re.compile(r"^[ \t]+\S")
_NUMBER_NOTE = re.compile(r"\bentr(?:y|ies)[ \t]+\d+", re.IGNORECASE)


def _promoted_bounds(text: str) -> tuple[int, int] | None:
    """(start, end) of the Promoted section's body in `text` itself (the progress block included), None without the heading. The same stops as `promoted_text`: the next `## ` heading or the generated block."""
    m = re.search(r"(?m)^%s[ \t]*$" % re.escape(PROMOTED_HEADING), text)
    if not m:
        return None
    rest = text[m.end() :]
    stops = [s.start() for s in (_HEADING.search(rest), re.search(re.escape(GEN_BEGIN), rest)) if s]
    return m.end(), m.end() + (min(stops) if stops else len(rest))


def without_promoted(text: str, rels) -> tuple[str, list[str]]:
    """(text, removed): `text` with every numbered Promoted entry whose plan path is in `rels` removed, with any indented continuation line directly under it, and the remaining entries renumbered 1..n. The progress block, prose lines and everything outside the section are copied through byte for byte; with nothing to remove the text comes back unchanged and unrenumbered."""
    rels = set(rels or ())
    bounds = _promoted_bounds(text) if rels else None
    if not bounds:
        return text, []
    start, end = bounds
    out: list[str] = []
    removed: list[str] = []
    kept = 0
    in_block = dropping = False
    for line in text[start:end].splitlines(keepends=True):
        bare = line.rstrip("\r\n")
        if bare.rstrip() == PROGRESS_BEGIN:
            in_block = True
        if in_block:
            out.append(line)
            in_block = bare.rstrip() != PROGRESS_END
            continue
        m = ENTRY.match(bare)
        if m and m.group(1) in rels:
            removed.append(m.group(1))
            dropping = True
            continue
        if m:
            kept += 1
            num = _ENTRY_NUM.match(line)
            out.append(line[: num.start(1)] + str(kept) + line[num.end(1) :] if num else line)
            dropping = False
            continue
        if dropping and _CONTINUATION.match(bare):
            continue
        dropping = False
        out.append(line)
    if not removed:
        return text, []
    return text[:start] + "".join(out) + text[end:], removed


def with_promoted_entry(text: str, rel: str, note: str) -> str:
    """`text` with `<n>. <rel> -- <note>` appended as the last numbered Promoted entry, numbered one past the entries already there, below the last entry's continuation lines and above the section's trailing blank lines. With no entry yet it lands at the end of the section, after the progress block. Every other byte is kept. Raises ValueError without a `## Promoted` heading. The one caller is `worklist.py --promote` (#dd9b7624), which runs the RQ-DEPS repair over the result so the plan's unfinished prerequisites are pulled in ahead of it."""
    bounds = _promoted_bounds(text)
    if not bounds:
        raise ValueError("%s has no %s heading" % (QUEUE_REL, PROMOTED_HEADING))
    start, end = bounds
    lines = text[start:end].splitlines(keepends=True)
    count = sum(1 for ln in lines if ENTRY.match(ln.rstrip("\r\n")))
    at = len(lines)
    while at > 0 and not lines[at - 1].strip():
        at -= 1
    if at and not lines[at - 1].endswith("\n"):
        lines[at - 1] += "\n"
    entry = "%d. %s -- %s\n" % (count + 1, rel, " ".join(note.split()))
    if count == 0 and at and lines[at - 1].strip():
        # After a progress block or prose: one blank line keeps the entry a list of its own.
        entry = "\n" + entry
    lines.insert(at, entry)
    return text[:start] + "".join(lines) + text[end:]


def moved_entries(root, text: str) -> list[tuple[str, str, str]]:
    """[(number as written, plan path, Moved-To target)] of the Promoted entries whose plan file under `root` is a moved stub. A missing file is not a stub: the progress block already names it unreadable."""
    import wl_store

    out = []
    for num, rel in promoted_numbered(text):
        target = wl_store.plan_stub_target(pathlib.Path(root) / rel)
        if target:
            out.append((num, rel, target))
    return out


def number_notes(text: str) -> list[str]:
    """The Promoted plan paths whose note cites an entry by number ("depends on entry 14"): renumbering cannot fix prose, so a retirement names them for a reader to check."""
    out = []
    for m in ENTRY.finditer(promoted_text(text)):
        note = m.group(0).split(NOTE_SEP, 1)[1] if NOTE_SEP in m.group(0) else ""
        if _NUMBER_NOTE.search(note):
            out.append(m.group(1))
    return out


def retire_promoted(root, rels=None) -> list[tuple[str, str]]:
    """Remove the Promoted entries of an EXISTING queue file whose plan is a moved stub, renumber the rest and re-render the progress block; [(plan path, Moved-To target)] retired, [] when nothing was written. `rels` limits it to those plan paths (a named plan that is not a stub stays); None retires every stub entry. Re-reads the file just before replacing it and starts over (once) when another writer changed it in between, as `refresh_inflight` does, so a concurrent in-flight render is not undone by a stale copy."""
    path = pathlib.Path(root) / QUEUE_REL
    if not path.is_file():
        return []
    import wl_planrec as R

    for _attempt in range(2):
        got = path.read_text(encoding="utf-8")
        moved = [
            (rel, target)
            for _num, rel, target in moved_entries(root, got)
            if rels is None or rel in rels
        ]
        if not moved:
            return []
        new, _removed = without_promoted(got, {rel for rel, _t in moved})
        if progress_text(new) is not None:
            new = with_fresh_progress(root, new)
        if path.read_text(encoding="utf-8") == got:
            R.write_atomic(path, new)
            return list(dict.fromkeys(moved))
    raise QueueContendedError(
        "%s changed under both reads; no Promoted entry was retired" % QUEUE_REL
    )


class QueueContendedError(RuntimeError):
    """retire_promoted gave up: another writer changed the queue file between its read and its write, twice. Raised rather than returning [] so a caller cannot report "retired 0" while stub entries remain (review 5d1b9889.2)."""


def moved_problems(root) -> list[str]:
    """check:ci-plan-record RQ-MOVED: one finding per Promoted entry whose plan is a moved stub. [] without a queue file (RQ already names that)."""
    try:
        text = (pathlib.Path(root) / QUEUE_REL).read_text(encoding="utf-8")
    except OSError:
        return []
    return [
        "RQ-MOVED: %s Promoted entry %s names %s, a stub moved to %s; a moved plan has nothing "
        "left to order, so its entry leaves the list. Retire it (the rest renumber, the progress "
        "block re-renders):\n      %s\n      git add %s"
        % (QUEUE_REL, num, rel, target, RETIRE_VERB, QUEUE_REL)
        for num, rel, target in moved_entries(root, text)
    ]


# ------------------------------------------------------------ the in-flight block
# Operator order 2026-10-06: "agent/plans/QUEUE.md should show the plans for the current 'working on it' ..." `## In flight` sits between `## Settings` and `## Promoted` and answers what the loop is doing NOW: the effective switches, the live branch and its PR, the PR's plan set with box progress and how
# each plan got there, the branch's work that belongs to no plan in that set, live writers and leased items, and the next plan with the reason it is next.
#
# RUNTIME STATE, NOT A LEDGER. Its inputs (the PR, the roster, the leases) live outside the tracked tree, so a clean CI checkout cannot reproduce it, and it is never compared: `render` copies every byte outside the generated block, so `problems` and `--update` neither read nor rewrite this one (`test_inflight_block_is_never_compared_by_the_queue_gate` in .claude/rediacc_hooks/tests/test_wl_queue_settings.py proves both). `refresh_inflight` is its only writer: the Stop hook
# (`wl_checks.run_stop`) and the verb that changes a mode (`worklist.py --queue-set`) calls it, and a merge or a branch cut is picked up by the stop that follows it. The block carries no clock, so a stop that changed nothing writes nothing. A stop renders its own session's writers; leases are read for every session.

INFLIGHT_HEADING = "## In flight"
INF_BEGIN = "<!-- queue:inflight:begin -->"
INF_END = "<!-- queue:inflight:end -->"
_INF_BLOCK = re.compile(
    r"(?ms)^%s[ \t]*$\n?(.*?)^%s[ \t]*$" % (re.escape(INF_BEGIN), re.escape(INF_END))
)
INFLIGHT_INTRO = (
    "What the loop is working on now, rendered between the markers by `.claude/hooks/stop/wl_planqueue.py` (`refresh_inflight`) on every stop and on every `worklist.py --queue-set`. "
    "It is runtime state: rewritten only when it changes, never compared by `npm run check:ci-plan-record`, and a committed copy is a snapshot from its commit."
)
# The labels the mode line is read back by (`inflight_mode`).
MODE_LABEL = "- Mode: "
_LIST_MAX = 12


@dataclasses.dataclass(frozen=True)
class PlanLine:
    """A plan the live PR works: its path, how it joined the set, and its box counts (`total` is -1 when the plan could not be read)."""

    rel: str
    source: str
    done: int = 0
    total: int = 0


@dataclasses.dataclass(frozen=True)
class EpicLine:
    """An epic with work on this branch outside the PR's plan set. `plan` is "" when the epic names none."""

    id: str
    title: str
    plan: str = ""
    commits: int = 0
    open_items: int = 0


@dataclasses.dataclass(frozen=True)
class TreeLine:
    """One tree of a landing record: its role, the branch checked out there, and its PR (`pr` 0 when it has none, `state` the PR's state when it has one)."""

    role: str
    branch: str
    pr: int = 0
    state: str = ""


@dataclasses.dataclass(frozen=True)
class InFlight:
    """Everything the block shows. `writers` is None when the live writers could not be counted; `promoted` is the Promoted readings (`promoted_detail_lines`), rendered last."""

    settings: Settings = dataclasses.field(default_factory=Settings)
    kind: str = ""
    branch: str = ""
    pr: int = 0
    reason: str = ""
    queue_head: str = ""
    plans: tuple[PlanLine, ...] = ()
    epics: tuple[EpicLine, ...] = ()
    session: str = ""
    writers: tuple[str, ...] | None = None
    leases: tuple[tuple[str, str, str], ...] = ()
    next_plan: str = ""
    next_why: str = ""
    next_when: str = ""
    trees: tuple[TreeLine, ...] = ()
    promoted: tuple[str, ...] = ()


def inflight_text(text: str) -> str | None:
    """The text between the in-flight markers, None when the block is absent."""
    m = _INF_BLOCK.search(text)
    return m.group(1) if m else None


def _onoff(value: bool) -> str:
    return "on" if value else "off"


def mode_line(settings: Settings) -> str:
    """`- Mode: effort on; judge full; cadence on; ...`, every key of `KNOWN_KEYS` in order, as resolved."""
    parts = []
    for key in KNOWN_KEYS:
        value = getattr(settings, key)
        parts.append("%s %s" % (key, _onoff(value) if isinstance(value, bool) else value))
    return MODE_LABEL + "; ".join(parts) + "."


def inflight_mode(text: str) -> dict[str, str]:
    """The mode line of a rendered block read back as {key: value}, {} when there is none. Lets a reader (or a test) check the block against the settings it claims."""
    body = inflight_text(text) or ""
    for line in body.splitlines():
        if line.startswith(MODE_LABEL):
            out = {}
            for part in line[len(MODE_LABEL) :].rstrip(".").split(";"):
                key, _sp, value = part.strip().partition(" ")
                if key:
                    out[key] = value.strip()
            return out
    return {}


def _more(items: list[str], limit: int = _LIST_MAX) -> str:
    shown = ", ".join(items[:limit])
    return shown + (", and %d more" % (len(items) - limit) if len(items) > limit else "")


def render_trees(trees) -> list[str]:
    """The two-tree lines, landing first, the same text from either tree; [] with no landing record."""
    out = []
    for t in sorted(trees, key=lambda t: t.role != "landing"):
        label = "Landing tree" if t.role == "landing" else "Development tree"
        kind = "PR" if t.role == "landing" else "draft PR"
        if not t.branch:
            out.append("- %s: no branch checked out." % label)
        elif not t.pr:
            out.append("- %s: branch %s, no PR yet." % (label, t.branch))
        else:
            out.append(
                "- %s: branch %s, %s #%d %s."
                % (label, t.branch, kind, t.pr, (t.state or "open").lower())
            )
    return out


def landing_trees(root, worklist, session_id, pr_read=None) -> tuple[TreeLine, ...]:
    """The landing and development trees of the repository's landing record, read the same from either tree; () with no valid record. `pr_read(branch)` answers (number, state) or (0, ""), `wl_ci.pr_link` by default."""
    import wl_prscope as P

    _pg, cp = P._hooks_pkg()
    rec = cp.landing_record(str(root))
    if rec is None:
        return ()
    common = cp.git(["rev-parse", "--path-format=absolute", "--git-common-dir"], cwd=str(root))
    common = (common or "").strip()
    main_tree = os.path.dirname(common) if os.path.basename(common) == ".git" else str(root)
    dev_path = str(root) if cp.tree_role(str(root)) == cp.ROLE_DEVELOPMENT else main_tree
    dev_branch = (cp.git(["rev-parse", "--abbrev-ref", "HEAD"], cwd=dev_path) or "").strip()
    dev_branch = "" if dev_branch in ("HEAD", "main") else dev_branch

    def read(branch):
        if not branch:
            return 0, ""
        if pr_read is not None:
            return pr_read(branch)
        import wl_ci

        nodes, err = wl_ci.pr_link(str(root), worklist, session_id, branch)
        if err or not nodes:
            return 0, ""
        node = next((n for n in nodes if str(n.get("state") or "").upper() == "OPEN"), nodes[0])
        return int(node.get("number") or 0), str(node.get("state") or "")

    out = []
    for role, branch in (("landing", rec["branch"]), ("development", dev_branch)):
        number, state = read(branch)
        out.append(TreeLine(role, branch, number, state))
    return tuple(out)


def render_inflight(inf: InFlight) -> str:
    """The lines between the in-flight markers."""
    out = [mode_line(inf.settings)]
    import wl_prscope as P

    if inf.kind == P.LIVE:
        out.append("- Branch: %s, PR #%d open." % (inf.branch, inf.pr))
    elif inf.kind == P.NO_PR:
        out.append("- Branch: %s, no PR yet." % inf.branch)
    elif inf.kind == P.MERGED:
        out.append(
            "- Branch: %s, PR #%d merged; the next branch is not cut yet." % (inf.branch, inf.pr)
        )
    elif inf.kind == P.ON_MAIN:
        out.append("- Branch: main, no live branch.")
    elif inf.kind == P.UNREADABLE:
        out.append("- Branch: %s, PR state unreadable." % (inf.branch or "?"))
    else:
        out.append("- Branch: %s, off the loop." % (inf.branch or "none"))
    out.extend(render_trees(inf.trees))
    if inf.reason:
        out.append("- Loop note: %s." % inf.reason.rstrip("."))
    if inf.plans:
        out.append("- Live plans (%d):" % len(inf.plans))
        for p in inf.plans:
            boxes = "unreadable" if p.total < 0 else "%d of %d boxes ticked" % (p.done, p.total)
            out.append("  - %s -- %s, %s" % (p.rel, boxes, p.source))
    elif inf.kind == P.NO_PR and inf.queue_head:
        out.append(
            "- Live plans: none yet. The push that opens this branch's PR writes the queue head, %s, as its `Plan:` line unless the body names a plan first."
            % inf.queue_head
        )
    else:
        out.append("- Live plans: none.")
    if inf.epics:
        out.append("- Work outside the live plans (%d epic(s)):" % len(inf.epics))
        for e in inf.epics:
            where = "plan %s, outside the set" % e.plan if e.plan else "no plan"
            out.append(
                "  - epic %s, %s, %d commit(s) on the branch, %d open item(s): %s"
                % (e.id, where, e.commits, e.open_items, e.title or "(untitled)")
            )
    else:
        out.append("- Work outside the live plans: none.")
    if inf.writers is None:
        out.append("- Writers: not counted at this refresh.")
    else:
        ids = ["worker:%s" % w for w in inf.writers]
        out.append(
            "- Writers: %d live (session %s)%s"
            % (
                len(ids),
                inf.session or "?",
                ": %s." % _more(ids) if ids else ".",
            )
        )
    leases = ["#%s (worker:%s, %s)" % lease for lease in inf.leases]
    out.append("- Leased items: %d%s" % (len(leases), ": %s." % _more(leases) if leases else "."))
    if inf.next_plan:
        out.append(
            "- Next plan: %s, %s%s."
            % (inf.next_plan, inf.next_why, "; %s" % inf.next_when if inf.next_when else "")
        )
    else:
        out.append(
            "- Next plan: none; the queue holds no plan outside the live set with an open box."
        )
    out.extend(inf.promoted)
    return "\n".join(out) + "\n"


def with_inflight(text: str, body: str) -> str:
    """`text` with its in-flight block holding `body`. A file without the block gains `## In flight` before `## Promoted` (else before `## Generated`, else at the end); every other byte is kept."""
    block = "%s\n%s%s" % (INF_BEGIN, body, INF_END)
    m = _INF_BLOCK.search(text)
    if m:
        return text[: m.start()] + block + text[m.end() :]
    section = "%s\n\n%s\n\n%s\n\n" % (INFLIGHT_HEADING, INFLIGHT_INTRO, block)
    for heading in (PROMOTED_HEADING, GENERATED_HEADING):
        h = re.search(r"(?m)^%s[ \t]*$" % re.escape(heading), text)
        if h:
            return text[: h.start()] + section + text[h.start() :]
    sep = "" if text.endswith("\n\n") or not text else ("\n" if text.endswith("\n") else "\n\n")
    return text + sep + section.rstrip("\n") + "\n"


def _plan_source(rel, loop, body) -> str:
    """How `rel` joined the live plan set: the PR body's `Plan:` line, a prerequisite, the queue head standing in for a body with no `Plan:` line, or a Promoted plan with an open box (operator ruling #48709b8c: many plans at once). No other body line adds a plan (merge groups R7: the `Operational-Reason:` line is retired)."""
    import wl_prscope as P

    plan_gate, _cp = P._hooks_pkg()
    listed = plan_gate.body_plans(body) if isinstance(body, str) else []
    if rel in loop.prereqs:
        return "a prerequisite pulled in (an unfinished `Depends-On:` of the set)"
    if rel in listed:
        return "the PR body's `Plan:` line"
    if not listed and rel == loop.queue_head:
        if loop.kind == P.UNREADABLE:
            return "the queue head, standing in while the PR read fails"
        if loop.kind == P.NO_PR:
            return "the queue head, which the first push writes as the PR's `Plan:` line"
        return "the queue head, standing in while the PR body names no `Plan:` line"
    return "a Promoted plan with an open box, worked beside the PR's plans"


def _branch_epic_commits(root, kind) -> dict[str, int]:
    """{epic id: commits} from the `PR-TASK:` trailers of the commits this branch adds over origin/main; {} on main, off the loop, or without git."""
    import wl_prscope as P

    if kind not in (P.LIVE, P.NO_PR, P.MERGED, P.UNREADABLE):
        return {}
    _pg, commit_policy = P._hooks_pkg()
    base = commit_policy.git(["merge-base", "origin/main", "HEAD"], cwd=str(root))
    if not base:
        return {}
    log = commit_policy.git(
        [
            "log",
            "--format=%(trailers:key=PR-TASK,valueonly,separator=%x2C)",
            "%s..HEAD" % base.strip(),
        ],
        cwd=str(root),
    )
    counts: dict[str, int] = {}
    for line in (log or "").splitlines():
        for raw in line.split(","):
            eid = raw.strip()
            if re.fullmatch(r"[0-9a-f]{6,32}", eid):
                counts[eid] = counts.get(eid, 0) + 1
    return counts


def gather_inflight(root, worklist, session_id, fold=None, loop=None, writers=None) -> InFlight:
    """The `InFlight` for the checkout at `root`, from the same readers the Stop hook acts on: `wl_prscope.loop_state` (the PR, its plan set via `plan_gate.pr_plan_set`, the next plan), the PR body for each plan's source, the leases of the store's fold, `wl_epic.load_epics` with the branch's `PR-TASK:` trailers.
    `fold` and `loop` are the stop's own when it has them; `writers` is the live writer ids, None when not counted."""
    import wl_ci
    import wl_epic
    import wl_prscope as P
    import wl_store as S

    root = pathlib.Path(root)
    plan_gate, _cp = P._hooks_pkg()
    settings, _problems = settings_for(root)
    if fold is None:
        fold = S.load(worklist, sync=False)
    if loop is None:
        # The loop belongs to the tree this session runs in (a landing session maps its store to the main checkout, so the mapped root would read the development tree's role).
        loop = P.loop_state(S.own_tree(root), worklist, session_id)
    body = None
    if loop.kind == P.LIVE and loop.branch:
        nodes, err = wl_ci.pr_link(str(root), worklist, session_id, loop.branch)
        if not err:
            body = next(
                (
                    str(n.get("body") or "")
                    for n in nodes
                    if str(n.get("state") or "").upper() == "OPEN"
                ),
                None,
            )

    def plan_line(rel, source):
        opened, done, why = plan_gate.open_boxes(str(root), rel)
        return PlanLine(rel, source, done, -1 if why else opened + done)

    lines = [plan_line(rel, _plan_source(rel, loop, body)) for rel in loop.plans]
    in_set = {p.rel for p in lines}
    # An epic is in flight on this branch when a commit here carries its `PR-TASK:` trailer or one of its items is leased; an epic whose only open items wait unleased is queued work, not this branch's.
    open_ids = {r["id"] for r in fold.items if r.get("state") in (" ", ">", "?")}
    leased_ids = {r["id"] for r in fold.items if r.get("state") == ">"}
    commits = _branch_epic_commits(root, loop.kind)
    epics = []
    for eid, rec in wl_epic.load_epics().items():
        plan = str(rec.get("plan") or "")
        covers = set(rec.get("covers") or ())
        if plan in in_set or (eid not in commits and not covers & leased_ids):
            continue
        n_open = len(open_ids & covers)
        title = " ".join(str(rec.get("title") or "").split())
        epics.append(EpicLine(eid, title, plan, commits.get(eid, 0), n_open))
    leases = tuple(
        sorted(
            (str(r["id"]), str(r.get("worker") or "?"), str(r.get("owner") or "?")[:8])
            for r in fold.items
            if r.get("state") == ">"
        )
    )
    nxt, why, when = loop.next_plan, "", ""
    text = (root / QUEUE_REL).read_text(encoding="utf-8") if (root / QUEUE_REL).is_file() else ""
    if nxt:
        promoted, generated = entries(text)
        if nxt in promoted:
            why = "Promoted entry %d%s" % (
                promoted.index(nxt) + 1,
                " (solo)" if nxt in solo_plans(text) else "",
            )
        elif nxt in generated:
            why = "Generated entry %d (every Promoted plan is live work already)" % (
                generated.index(nxt) + 1
            )
        else:
            why = "the deepest unfinished prerequisite of the first open queue entry"
        if loop.kind in (P.LIVE, P.NO_PR, P.UNREADABLE):
            when = "starts once it is promoted into ## Promoted, beside the live plans"
        elif loop.kind in (P.MERGED, P.ON_MAIN):
            when = "starts on branch %s" % (loop.next_branch or "<next MMDD-N>")
    return InFlight(
        settings=settings,
        kind=loop.kind,
        branch=loop.branch,
        pr=loop.pr,
        reason=loop.reason,
        queue_head=loop.queue_head,
        plans=tuple(lines),
        epics=tuple(epics),
        session=str(session_id or "")[:8],
        writers=None if writers is None else tuple(str(w) for w in writers),
        leases=leases,
        next_plan=nxt,
        next_why=why,
        next_when=when,
        trees=landing_trees(root, worklist, session_id),
        promoted=tuple(promoted_detail_lines(root, text)),
    )


def refresh_inflight(root, worklist, session_id, fold=None, loop=None, writers=None) -> bool:
    """Rewrite the in-flight block of an EXISTING queue file, and re-render its existing Promoted progress block from the plan files, when either changed; True when it wrote. A root with no queue file is left without one. The write re-reads the file just before replacing it and starts over (once) when another writer changed it in between, so a concurrent `--update` of the generated block is not undone by a stale copy."""
    path = pathlib.Path(root) / QUEUE_REL
    if not path.is_file():
        return False
    body = render_inflight(gather_inflight(root, worklist, session_id, fold, loop, writers))
    import wl_planrec as R

    for _attempt in range(2):
        got = path.read_text(encoding="utf-8")
        # The Promoted progress block rides the same write, so every stop re-renders it from the plan files before anything judges the tree. An existing block only: the first insertion is the gate's `--update` or a plan verb's `refresh`, so a stop never adds a section to a file that has none.
        new = with_inflight(got, body)
        if progress_text(new) is not None:
            new = with_fresh_progress(root, new)
        if new == got:
            return False
        if path.read_text(encoding="utf-8") == got:
            R.write_atomic(path, new)
            return True
    return False


if __name__ == "__main__":
    import sys

    # The detached child `spawn_lease_cache` starts: `wl_planqueue.py --lease-cache <main checkout>`.
    if len(sys.argv) == 3 and sys.argv[1] == "--lease-cache":
        sys.exit(write_lease_cache(sys.argv[2]))
    sys.stderr.write("usage: wl_planqueue.py --lease-cache <main checkout>\n")
    sys.exit(2)
