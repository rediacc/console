"""wl_effort: the Stop hook's one effort dial (agent/plans/PLAN-stop-hook-effort.md).

THE ASK (operator 2026-10-14): one `effort` instead of a hook switch, a focus verb, turbo and four more booleans, with "a modifiable list, to move some of the checks/tasks between the options instead of that complex switchings". agent/plans/QUEUE.md `## Settings` names the level; `.claude/config/effort.json` is the modifiable list.

THE LEVELS (operator ruling ASKED:2026-12-04, item #57610e77): `on` (every check blocks, as `high` did) and `off` (the FLOOR only: start nothing; written only by /pause, with a `pause: <why>` note). `quiet`, `smart`, `high`, `low` and the advise tier are retired: a check blocks or it does not, and no level turns a block into an advisory. A stored retired level reads as `on` (`stored`), except `quiet` carrying a `pause:` note, which reads as `off`.

ONE VERDICT PER KEY AND LEVEL, `verdict(key, level)`: `block` or `off`. Each table row is `{"block": "on"}` (blocks at `on`, off at `off`), `{"block": "none"}` (never shown: the emission is recorded in the outcome ledger and nothing else, which is where the tuner demotes a key to) or `{"block": "floor"}` (a FLOOR key, `wl_floor`: blocks at every level, and the set is read from wl_floor, never from the table). For an advisory-only key (an `outq_add`) the same field says where the advisory is shown. An unreadable table, or a key the table does not list, BLOCKS: the dial can only quiet the hook on purpose, and the effort-table rule of `npm run check:ci-plan-record` keeps the table complete so the second case does not ship.

THE ADVISORY QUEUE IS GATED HERE TOO. `wl_checks.outq_add` asks `advises(key)` against the level `activate` set for this stop; with no level active (a verb, a SessionStart) every advisory passes. `ADVISE` names the recorded verdict of a shown advisory in the outcome ledger; `verdict` never returns it.

Reads no environment variable.
"""

from __future__ import annotations

import ast
import json
import pathlib

import wl_floor

LEVELS = ("off", "on")
# The level a missing or unparseable `effort:` line resolves to: every check. A broken line must never be what quiets the hook.
FAILSAFE = "on"
OFF_LEVEL = "off"
# The level names the dial had before 2026-12-04. `stored` reads one as `on`, or as `off` for `quiet` under a pause note.
RETIRED = ("quiet", "smart", "high", "low")
RETIRED_PAUSE = "quiet"
# The note `--queue-set effort=off` must carry, and the one that stands `ready-unstaffed` down: a pause starts nothing on purpose.
PAUSE_NOTE = "pause:"
# The three values of a row's `block` field.
ON_MARK = "on"
NONE_MARK = "none"
FLOOR_MARK = "floor"
MARKS = (ON_MARK, FLOOR_MARK, NONE_MARK)
# The two a row outside the FLOOR takes.
ROW_MARKS = (ON_MARK, NONE_MARK)
BLOCK, ADVISE, OFF = "block", "advise", "off"
TABLE_PATH = pathlib.Path(__file__).resolve().parents[2] / "config" / "effort.json"
TABLE_REL = ".claude/config/effort.json"

# The switch values a bundle sets, with their type: the Settings fields a level resolves (wl_planqueue.Settings). The level alone decides them; the QUEUE.md fence takes `effort` and nothing else (agent/plans/PLAN-simple-two-tree-loop.md B5).
BUNDLE_TYPES = {
    "cadence": bool,
    "agent_hint": bool,
    "agent_pushback": bool,
    "judge": str,
}
JUDGE_MODES = ("off", "core", "full")

_CACHE: dict[str, tuple[dict | None, str]] = {}


def rank(level: str) -> int:
    """The position of `level` in LEVELS; ValueError for an unknown one."""
    return LEVELS.index(level)


def pause_note(note) -> bool:
    """True when a Settings note is a pause note (`pause: <why>`, with a reason)."""
    text = str(note or "").strip()
    return text.startswith(PAUSE_NOTE) and bool(text[len(PAUSE_NOTE) :].strip())


def stored(raw, note=None):
    """The level a stored `effort:` value reads as, None for a word the dial never had. A current level is itself; a retired one is `on`, except `quiet` under a pause note, which a /pause from before the two-level dial wrote and which reads as `off`."""
    raw = str(raw or "").strip()
    if raw in LEVELS:
        return raw
    if raw == RETIRED_PAUSE and pause_note(note):
        return OFF_LEVEL
    return FAILSAFE if raw in RETIRED else None


def paused(level, note) -> bool:
    """True when the hook is paused: effort `off` with a pause note. `off` without one starts nothing new either, but ready work still blocks (`ready-unstaffed`, a FLOOR key)."""
    return level == OFF_LEVEL and pause_note(note)


def load(path=None) -> tuple[dict | None, str]:
    """(table, problem). The parsed effort.json, or None and why it could not be read. Cached per path for the life of the process (one stop)."""
    path = pathlib.Path(path or TABLE_PATH)
    key = str(path)
    if key not in _CACHE:
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            doc, why = None, str(exc)
        else:
            why = (
                ""
                if isinstance(doc, dict) and isinstance(doc.get("checks"), dict)
                else "no `checks` object"
            )
        if why:
            _CACHE[key] = (None, "%s is unreadable (%s): every check blocks" % (TABLE_REL, why))
        else:
            _CACHE[key] = (doc, "")
    return _CACHE[key]


def bundle(level: str, table=None) -> dict:
    """The switch values `level` sets, {} when the table or the level's bundle cannot be read."""
    table = load()[0] if table is None else table
    got = ((table or {}).get("bundles") or {}).get(level)
    return dict(got) if isinstance(got, dict) else {}


def _entry(key: str, table):
    return ((table or {}).get("checks") or {}).get(wl_floor.base(key))


def _mark(key: str, table):
    """The `block` value of `key`'s row, None when the row is missing or malformed."""
    entry = _entry(key, table)
    mark = entry.get("block") if isinstance(entry, dict) else None
    return mark if mark in MARKS else None


def verdict(key: str, level: str, table=None, compaction_due: bool = False) -> str:
    """`block` or `off` for violation `key` at `level`. A FLOOR key, a key with no readable row and an unknown level all block."""
    if wl_floor.floored(key, compaction_due):
        return BLOCK
    table = load()[0] if table is None else table
    mark = _mark(key, table)
    if level not in LEVELS or mark in (None, FLOOR_MARK):
        return BLOCK
    return BLOCK if mark == ON_MARK and level == FAILSAFE else OFF


def advises(key: str, level: str | None, table=None) -> bool:
    """True when advisory `key` is queued at `level`. None (no stop in progress) admits everything, and so do a FLOOR key, a key with no readable row and an unknown level."""
    if level is None or wl_floor.floored(key):
        return True
    table = load()[0] if table is None else table
    mark = _mark(key, table)
    if level not in LEVELS or mark in (None, FLOOR_MARK):
        return True
    return mark == ON_MARK and level == FAILSAFE


# ---- the level of the stop in progress ----------------------------------------
_ACTIVE: list[str | None] = [None]


def activate(level: str | None) -> None:
    """Set the level `outq_add` gates against for the rest of this stop (None clears it)."""
    _ACTIVE[0] = level


def active() -> str | None:
    return _ACTIVE[0]


# ---- the keys the hook can produce, for the effort-table gate -------------------
STOP_DIR = pathlib.Path(__file__).resolve().parent


def _literal_head(node, assigned):
    """The check class a key argument names: a string constant, the literal left side of `"x:%s" % y`, or a name assigned one of those; None for anything else."""
    if isinstance(node, ast.Name):
        node = assigned.get(node.id)
    if isinstance(node, ast.Constant) and isinstance(node.value, str) and node.value:
        return wl_floor.base(node.value)
    if (
        isinstance(node, ast.BinOp)
        and isinstance(node.left, ast.Constant)
        and isinstance(node.left.value, str)
    ):
        return wl_floor.base(node.left.value)
    return None


def _loop_heads(arg, node, parents, assigned):
    """The check classes a loop variable key takes: `for field, key in CONST: outq_add(..., key, ...)` where CONST is a name assigned a tuple or list of tuples; the literal at the variable's position in each tuple. The nearest enclosing `for` whose target binds the variable decides: an inner loop over something else does not hide it, and an inner `for key in xs:` that rebinds the name takes it away from the pair loop. Empty for anything else."""
    if not isinstance(arg, ast.Name):
        return []
    up = parents.get(node)
    names = []
    while up is not None:
        if isinstance(up, ast.For):
            if isinstance(up.target, ast.Name):
                names = [up.target.id]
            elif isinstance(up.target, ast.Tuple):
                names = [t.id if isinstance(t, ast.Name) else None for t in up.target.elts]
            else:
                names = []
            if arg.id in names:
                break
        up = parents.get(up)
    if up is None or not isinstance(up.target, ast.Tuple) or not isinstance(up.iter, ast.Name):
        return []
    pos = names.index(arg.id)
    rows = assigned.get(up.iter.id)
    if not isinstance(rows, (ast.Tuple, ast.List)):
        return []
    heads = []
    for row in rows.elts:
        if isinstance(row, (ast.Tuple, ast.List)) and len(row.elts) > pos:
            head = _literal_head(row.elts[pos], {})
            if head:
                heads.append(head)
    return heads


def _call_name(node):
    fn = node.func
    return fn.id if isinstance(fn, ast.Name) else fn.attr if isinstance(fn, ast.Attribute) else ""


def produced_keys(stop_dir=None) -> tuple[set[str], set[str]]:
    """(blocking, advisory) check classes, read by AST: every literal key of a `vadd(...)` call and of an `outq_add(...)` call in the Stop hook's modules, plus wl_checklist's per-slug `_ckey("<class>", slug)` keys (blocking unless appended to its advisory list `a`)."""
    stop_dir = pathlib.Path(stop_dir or STOP_DIR)
    blocking: set[str] = set()
    advisory: set[str] = set()
    for path in sorted(stop_dir.glob("wl_*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        assigned = {}
        parents = {}
        for node in ast.walk(tree):
            for child in ast.iter_child_nodes(node):
                parents[child] = node
            if (
                isinstance(node, ast.Assign)
                and len(node.targets) == 1
                and isinstance(node.targets[0], ast.Name)
            ):
                assigned[node.targets[0].id] = node.value
        for node in ast.walk(tree):
            if not isinstance(node, ast.Call):
                continue
            name = _call_name(node)
            if name == "vadd" and node.args:
                head = _literal_head(node.args[0], assigned)
                if head:
                    blocking.add(head)
            elif name == "outq_add":
                arg = (
                    node.args[3]
                    if len(node.args) > 3
                    else next((k.value for k in node.keywords if k.arg == "key"), None)
                )
                head = _literal_head(arg, assigned) if arg is not None else None
                if head:
                    advisory.add(head)
                elif arg is not None:
                    advisory.update(_loop_heads(arg, node, parents, assigned))
            elif name == "_ckey" and node.args:
                head = _literal_head(node.args[0], assigned)
                if not head:
                    continue
                up = parents.get(node)
                while up is not None and not (
                    isinstance(up, ast.Call) and _call_name(up) == "append"
                ):
                    up = parents.get(up)
                recv = (
                    up.func.value if up is not None and isinstance(up.func, ast.Attribute) else None
                )
                if isinstance(recv, ast.Name) and recv.id == "a":
                    advisory.add(head)
                else:
                    blocking.add(head)
    return blocking, advisory


def table_problems(table, blocking: set[str], advisory: set[str]) -> list[str]:
    """Every way `table` disagrees with the hook: each produced key once, no unknown key, the FLOOR marked `floor` and nothing else, every other row `on` or `none`, every level's bundle well formed."""
    out: list[str] = []
    if not isinstance(table, dict):
        return ["%s is not a JSON object" % TABLE_REL]
    if tuple(table.get("levels") or ()) != LEVELS:
        out.append("levels: expected %s, got %r" % (list(LEVELS), table.get("levels")))
    bundles = table.get("bundles")
    if not isinstance(bundles, dict):
        out.append("bundles: missing")
        bundles = {}
    for level in LEVELS:
        got = bundles.get(level)
        if not isinstance(got, dict):
            out.append("bundles.%s: missing" % level)
            continue
        for key, value in got.items():
            want = BUNDLE_TYPES.get(key)
            if want is None:
                out.append("bundles.%s.%s: unknown switch" % (level, key))
            elif type(value) is not want:
                out.append("bundles.%s.%s: expected %s" % (level, key, want.__name__))
            elif key == "judge" and value not in JUDGE_MODES:
                out.append("bundles.%s.judge: expected %s" % (level, "|".join(JUDGE_MODES)))
        missing = sorted(set(BUNDLE_TYPES) - set(got))
        if missing:
            out.append("bundles.%s: missing %s" % (level, ", ".join(missing)))
    out.extend("bundles.%s: unknown level" % level for level in sorted(set(bundles) - set(LEVELS)))
    checks = table.get("checks")
    if not isinstance(checks, dict):
        return [*out, "checks: missing"]
    produced = blocking | advisory
    out.extend(
        "checks: %s is produced by the hook and missing from the table" % key
        for key in sorted(produced - set(checks))
    )
    out.extend(
        "checks: %s is not a key the hook produces" % key for key in sorted(set(checks) - produced)
    )
    floor_row = {"block": FLOOR_MARK}
    for key, entry in sorted(checks.items()):
        if key in wl_floor.FLOOR:
            if entry != floor_row:
                out.append(
                    "checks: %s is a FLOOR key (wl_floor.FLOOR) and must be %r, got %r"
                    % (key, floor_row, entry)
                )
            continue
        if entry == floor_row:
            out.append("checks: %s is marked floor but is not in wl_floor.FLOOR" % key)
            continue
        if (
            not isinstance(entry, dict)
            or set(entry) != {"block"}
            or entry["block"] not in ROW_MARKS
        ):
            out.append(
                'checks: %s: expected {"block": "%s"}, got %r' % (key, "|".join(ROW_MARKS), entry)
            )
    return out


def level_keys(table, level: str, blocking=None) -> dict[str, list[str]]:
    """Every key of `table` at `level`, for the `--queue-set` printout and the operator's review of the table: a blocking check (a `vadd`, or a FLOOR key) under `block` or `off`, and an advisory-only key (an `outq_add`) under `shown` or `hidden`. `blocking` is the set of blocking check classes, read from the hook's own modules when None (`produced_keys`)."""
    if blocking is None:
        blocking = produced_keys()[0]
    out: dict[str, list[str]] = {BLOCK: [], OFF: [], "shown": [], "hidden": []}
    for key in sorted((table or {}).get("checks") or {}):
        if key in blocking or key in wl_floor.FLOOR:
            out[verdict(key, level, table)].append(key)
        else:
            out["shown" if advises(key, level, table) else "hidden"].append(key)
    return out
