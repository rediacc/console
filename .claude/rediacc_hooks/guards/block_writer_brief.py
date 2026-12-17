"""Refuse a writer spawn whose brief does not say what it edits, what finishes it and what its commits carry, or whose files a lease still being written already holds.

THE ASK (operator rulings ASKED:2026-12-04T18:10Z, rail 6 of the bookkeeping rails, #ddadb9d1). Of 122 writer prompts on 2026-12-04, 9 carried an `Owns:` line and 7 an accept line, and the lead checked live leases by eye. Design: `.ci/cache/pause/d778be9d/rails-design.md` "Rail 6", with the edge-case table `brief-check-edges.md` beside it.

THE DECISION, for an Agent or Task call:
  1. not a spawn, a read-only type (READ_ONLY_TYPES, plus every agent definition with no edit tool, `wl_roster.read_only_types`), or a brief carrying `Owns: none -- <reason>` -> ALLOW, silent;
  2. the brief is resolved from three places: the prompt, every `Follow <path>` file it names (and the ones those name, FOLLOW_DEPTH deep), and the `CL-<id>` row of a survey file the brief NAMES by path (a table row `| CL-<id> | ...` read by its header, or a `### CL-<id>` section), never the newest survey;
  3. it needs a file list (the prompt's `Owns:` line, else the row's Owns cell), one finishing command (an `Accept:` line, an accept command in backticks, else the row's accept cell) and commit tags (`PR-TASK:` with an epic id, plus `Plan-Box:` or `Fixes-Review:`, a row's plan and box sig counting as the Plan-Box); every missing one is listed in ONE refusal as a paste-ready template;
  4. the file list is matched (`wl_planconc.glob_regex`: `*` stays inside one segment, `**` spans them) against the changed and dirty paths of every lease in the snapshot `.ci/cache/leases-snapshot.json` (`.ci/rediacc_ci/dev/lease_snapshot.py`), minus the shared generated files of `.claude/config/shared-generated.json`.
  A lease still being written, or held, that shares a path REFUSES (a row the snapshot calls writing is first re-read from the live meta files, `lease_snapshot.recheck`, and refuses only when it still reads writing: the snapshot lags an agent's finished mark, #56adf601), naming lease and path; a finished or idle one ADMITS with `land-after: <lease>` on stderr, and the lease is recorded in the spawn claim `block_plan_concurrency` writes (`wl_planconc.note_depends`), so the brief's commits carry `Depends-On-Lease: <lease>`;
  5. three exception lines the lead may type, each verified: `Owns: tbd -- <area>` (admitted with no file list; the lease's commit-msg hook then refuses a commit without `Owns-Reported:`, `lease_snapshot.owns_check`), `Supersedes-Lease: <id>` (admitted only for a lease held never-land: its hold reason starts `do not land`, or the hold has a `never` field; overlap with it is exempt), `Works-In-Lease: <id>` (admitted only for a lease with a record and a tree, finished or not, since a lease's follow-ups go back into it; no new lease is cut, its tags are inherited, and overlap with it is exempt);
  5b. a `Works-In-Lease` brief whose Agent call sets `isolation: "worktree"` REFUSES and names the fix, a spawn without isolation: the harness confines an isolated agent to its own new worktree and refuses every write and git command in the named lease. A SendMessage resume of an isolated agent is `block_isolated_resume`'s, which reads the isolation record the spawn tracker writes;
  6. a `Works-In-Lease` lease whose seed is gone REFUSES with the ready `./run.sh worktree lease --reseed <id>`: its record carries `slimmed` (`./run.sh worktree gc --slim --write`), or its root `node_modules` is missing while the main checkout has one (the twin of `rediacc_ci.dev.lease_slim.needs_seed`). The guard refuses rather than re-seeds: the seed installs every package's dependencies with no bound on its run time, the whole pre-agent chain shares one hook timeout, a seed the harness kills half way leaves a tree that reads as seeded, and a guard that writes a lease tree would be the one writer of this chain. The lead runs the printed command and sends the same spawn again, which then admits.

FAILS OPEN, LOUDLY, ONLY ON THE OVERLAP HALF. A snapshot that is missing, unreadable or older than SNAPSHOT_STALE_S admits with OVERLAP_UNCHECKED on stderr; nothing else is warn-only. The field checks are text and file reads, so they always run. A module that will not import admits with NOT_RUN.

ORDER 3, AHEAD OF block_plan_concurrency (ORDER 4), which appends a spawn claim and must stay the last guard that refuses: a refusal behind it would leave an orphan claim. warn_writer_brief (ORDER 5) never refuses. The chain's base is 3 (`test_dispatch.test_declared_order_is_the_chain_settings_json_runs`), so the design's "ORDER 2" is this guard's ORDER 3.

STDERR ONLY. warn_writer_brief owns this chain's stdout (`test_dispatch` holds that).

NO ENVIRONMENT READ; `wl_core` resolves the root from the payload as it does for block_plan_concurrency.

ITS EVIDENCE. `OWN_SUITE = True`: `test-block_writer_brief.py` beside it drives it through the dispatcher against fixture roots and snapshots, both directions, and plants DEFECT.
"""

import json
import pathlib
import re
import time
from typing import Any

from rediacc_hooks import hookio, syspath
from rediacc_hooks.guards import tables

CHAIN = "pre-agent"
OWN_SUITE = True
ORDER = 3

__getattr__ = tables("block_writer_brief", "EDGE_CASES", "ENVS", "FIXTURES")

# The refusal, planted away: every refusing case must then admit.
DEFECT = ("return _refuse(event, kind, missing, blocked, sources)", "return hookio.ALLOW")

STOP_DIR = pathlib.Path(__file__).resolve().parents[2] / "hooks" / "stop"

# Read-only by the ruling, whether or not an agent definition says so: the two built-in readers, the harness's help and fetch agents, the status-line setter, and a fork, which writes nothing in this tree's own terms.
READ_ONLY_TYPES = frozenset(
    {"Explore", "Plan", "claude-code-guide", "web-fetch", "statusline-setup", "fork"}
)

SNAPSHOT_REL = ".ci/cache/leases-snapshot.json"
SNAPSHOT_MOD = "rediacc_ci.dev.lease_snapshot"
SNAPSHOT_STALE_S = 600
SHARED_REL = ".claude/config/shared-generated.json"
RECORD_DIR = "rediacc-worktrees"
WRITING = "writing"
NEVER_LAND_PREFIX = "do not land"
# The record mark `lease_slim.mark` writes before a slim deletes a lease's seed, and the directory whose absence beside the main checkout's copy reads as a slimmed tree too: the `Works-In-Lease` check is the twin of `rediacc_ci.dev.lease_slim.needs_seed`, read without importing the CI package, with the record store's grandparent as the main checkout.
SLIMMED, MODULES = "slimmed", "node_modules"
# How many `Follow` hops are read, and how large a brief or survey file may be.
FOLLOW_DEPTH = 3
FILE_MAX_BYTES = 4 * 1024 * 1024
# How long this guard waits for the claim lock to leave the land-after note.
LOCK_WAIT_S = 10
# How many witness paths a refusal line names per lease.
WITNESSES = 3

OWNS_TBD_RE = re.compile(r"(?mi)^Owns:[ \t]*tbd[ \t]+--[ \t]*(\S.*?)[ \t]*$")
FOLLOW_RE = re.compile(r"(?i)\bfollow\s+`?([^\s`'\"<>]+)")
MD_PATH_RE = re.compile(r"[^\s`'\"()<>\[\],;|]+\.md\b")
CL_RE = re.compile(r"(?<![A-Za-z0-9_-])(CL-[A-Za-z0-9][A-Za-z0-9_-]*)")
ACCEPT_LINE_RE = re.compile(
    r"(?im)^[ \t]*(?:[-*][ \t]*)?(?:accept(?:ance)?(?:[ \t]+command)?|finish(?:ing)?[ \t]+command)[ \t]*:[ \t]*(\S.*)$"
)
ACCEPT_INLINE_RE = re.compile(r"(?i)\baccept(?:ance)?(?:\s+command)?(?:\s+is)?\s*:?\s*`([^`\n]+)`")
PR_TASK_RE = re.compile(r"\bPR-TASK:[ \t]*`?([0-9a-f]{8,12})\b")
PLAN_BOX_RE = re.compile(
    r"\bPlan-Box:[ \t]*`?(?:agent/plans/)?(PLAN-[A-Za-z0-9._-]+\.md#[0-9a-f]{8}\b|none[ \t]+--[ \t]+[^\s<][^\n]{2,})"
)
FIXES_REVIEW_RE = re.compile(r"\bFixes-Review:[ \t]*`?#?([0-9a-f]{8}(?:\.\d+)?)\b")
SUPERSEDES_RE = re.compile(r"(?<![\w-])Supersedes-Lease:[ \t]*`?([A-Za-z0-9][A-Za-z0-9_.-]*)")
WORKS_IN_RE = re.compile(r"(?<![\w-])Works-In-Lease:[ \t]*`?([A-Za-z0-9][A-Za-z0-9_.-]*)")
DEPENDS_RE = re.compile(r"(?<![\w-])Depends-On-Lease:[ \t]*`?([A-Za-z0-9][A-Za-z0-9_.-]*)")
PLAN_NAME_RE = re.compile(r"PLAN-[A-Za-z0-9._-]+\.md")
SIG_RE = re.compile(r"`([0-9a-f]{8})`")
# A path-shaped word of a survey's Owns cell: it has a slash, or a dotted file name.
CELL_PATH_RE = re.compile(
    r"[A-Za-z0-9_.@*{}\[\]-]+(?:/[A-Za-z0-9_.@*{}\[\]-]+)+/?|[A-Za-z0-9_@*-][A-Za-z0-9_.@*-]*\.[A-Za-z0-9]+"
)
PLACEHOLDER_RE = re.compile(r"^`?<[^>]*>`?$")

TEMPLATE = {
    "files": "Owns: <comma-separated repo globs this writer edits>   (or `Owns: tbd -- <area>` when the files are not known yet; `Owns: none -- <reason>` for a runner that edits nothing)",
    "accept": "Accept: <the one command whose exit 0 finishes the work>",
    "pr-task": "PR-TASK: <the epic id its commits carry>",
    "box": "Plan-Box: <PLAN-file>.md#<sig8> clauses=all   (or `Fixes-Review: <finding id>`, or `Plan-Box: none -- <reason>`)",
}

HEAD = "BLOCKED: this %r writer brief does not start as written.\n"

# A worktree-isolated agent is confined by the harness to its own new worktree, so every write and git command in the lease the brief names is refused there and the writer loses its run (twice on 2026-12-16, #f812ec5e).
ISOLATION_WORKTREE = "worktree"
ISOLATED_WORKS_IN = '`Works-In-Lease: %s` with `isolation: "worktree"`: the harness confines an isolated agent to its own new worktree and refuses its writes and git commands in the lease; start the writer without isolation (drop the `isolation` field) so it works in .claude/worktrees/%s'

OVERLAP_EXITS = """
For an overlap: wait for that lease to finish, narrow the Owns line, add `Works-In-Lease: <id>` to work inside it, or `Supersedes-Lease: <id>` for a lease held `do not land` (./run.sh worktree hold <id> --item <worklist id> --reason "do not land -- <why>").
"""

NOT_RUN = "writer-brief-check: did not run (%s), so this %r spawn was ALLOWED unchecked.\n"
OVERLAP_UNCHECKED = (
    "writer-brief-check: OVERLAP NOT CHECKED for this %r spawn: %s. Its fields were checked; "
    "refresh the snapshot with `python3 -m rediacc_ci.dev.lease_snapshot write` (PYTHONPATH=.ci).\n"
)


def _read(path):
    """The text of a regular file no larger than FILE_MAX_BYTES, else None."""
    try:
        if not path.is_file() or path.stat().st_size > FILE_MAX_BYTES:
            return None
        return path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None


def _resolve_path(root, raw):
    raw = raw.rstrip(".,;:)`'\"")
    if not raw:
        return None
    path = pathlib.Path(raw)
    return path if path.is_absolute() else pathlib.Path(root) / path


def follow_texts(root, text):
    """[(path, text)] of the `Follow <path>` files `text` names, and the ones they name, FOLLOW_DEPTH deep, each once."""
    out = []
    seen = set()
    frontier = [text]
    for _ in range(FOLLOW_DEPTH):
        nxt = []
        for body in frontier:
            for raw in FOLLOW_RE.findall(body):
                path = _resolve_path(root, raw)
                if path is None or str(path) in seen:
                    continue
                got = _read(path)
                if got is None:
                    continue
                seen.add(str(path))
                out.append((str(path), got))
                nxt.append(got)
        frontier = nxt
    return out


def _cells(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]


def _table_row(lines, n):
    """{"files", "accept", "plan", "boxes"} of the table row at `lines[n]`, its columns named by the header above it (`| id | plan | boxes (sig8) | unlock | Owns (files) | accept | model |`)."""
    cells = _cells(lines[n])
    header = None
    for k in range(n - 1, -1, -1):
        if not lines[k].startswith("|"):
            break
        if re.match(r"^\|[\s:|-]+\|?\s*$", lines[k]) and k > 0:
            header = [h.lower() for h in _cells(lines[k - 1])]
            break
    names = {"plan": 1, "boxes": 2, "files": 4, "accept": 5}
    if header:
        for i, name in enumerate(header):
            if "owns" in name or name.startswith("files"):
                names["files"] = i
            elif name.startswith("accept"):
                names["accept"] = i
            elif name.startswith("plan"):
                names["plan"] = i
            elif "box" in name:
                names["boxes"] = i
    return {key: cells[i] if i < len(cells) else "" for key, i in names.items()}


def _section_row(lines, n):
    """The same keys from a `### CL-<id> (PLAN-x.md)` section: its `- Owns:` line, its `accept:` lines, its box sigs."""
    plan = " ".join(PLAN_NAME_RE.findall(lines[n]))
    files, accept, boxes = "", "", []
    for line in lines[n + 1 :]:
        if line.startswith("#"):
            break
        m = re.match(r"^\s*-\s*Owns:\s*(.*)$", line)
        if m:
            files = m.group(1)
        m = re.match(r"^\s*-\s*accept:\s*(.*)$", line, re.IGNORECASE)
        if m and not accept:
            accept = m.group(1)
        if re.match(r"^\s*-\s*box\b", line):
            boxes.extend(SIG_RE.findall(line))
    return {
        "files": files,
        "accept": accept,
        "plan": plan,
        "boxes": " ".join("`%s`" % s for s in boxes),
    }


def cluster_rows(root, texts):
    """({cl id: (survey path, row)}, [cl ids no named survey holds], [survey paths searched]). The ids are the ones the prompt and its Follow files name; the surveys are the `.md` files they name by path."""
    ids = []
    for body in texts:
        for cl in CL_RE.findall(body):
            if cl not in ids:
                ids.append(cl)
    if not ids:
        return {}, [], []
    surveys = []
    for body in texts:
        for raw in MD_PATH_RE.findall(body):
            path = _resolve_path(root, raw)
            if path is not None and str(path) not in surveys and path.is_file():
                surveys.append(str(path))
    found = {}
    for survey in surveys:
        body = _read(pathlib.Path(survey))
        if not body or "CL-" not in body:
            continue
        lines = body.splitlines()
        for n, line in enumerate(lines):
            for cl in ids:
                if cl in found:
                    continue
                if re.match(r"^\|\s*%s\s*\|" % re.escape(cl), line):
                    found[cl] = (survey, _table_row(lines, n))
                elif re.match(r"^###\s+%s(?![A-Za-z0-9_-])" % re.escape(cl), line):
                    found[cl] = (survey, _section_row(lines, n))
    missing = [cl for cl in ids if cl not in found]
    return found, missing, surveys


def cell_globs(cell):
    """The path-shaped words of a survey Owns cell, its parenthesised notes dropped."""
    cell = re.sub(r"\([^)]*\)", " ", cell or "").replace("`", " ")
    return [m.rstrip(".,;:") for m in CELL_PATH_RE.findall(cell) if m.rstrip(".,;:")]


def _accept_of(texts):
    for body in texts:
        # An `Accept:` line wins over an inline accept command of the same text.
        for m in [*ACCEPT_LINE_RE.finditer(body), *ACCEPT_INLINE_RE.finditer(body)]:
            value = m.group(1).strip()
            if value and not PLACEHOLDER_RE.match(value):
                return value
    return ""


def _first(pattern, text):
    found = pattern.search(text)
    return found.group(1) if found else ""


def _record_store(root, core):
    dirs = core._git_dirs(pathlib.Path(root))
    return None if dirs is None else dirs[1] / RECORD_DIR


def _hold(store, lease_id):
    try:
        raw = json.loads((store / (lease_id + ".hold")).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return raw if isinstance(raw, dict) else None


def _lease_tree_present(record):
    """True when the lease record names a `path` that is a directory now; an unreadable record answers False."""
    try:
        raw = json.loads(pathlib.Path(record).read_text(encoding="utf-8"))
        return bool(raw.get("path")) and pathlib.Path(str(raw["path"])).is_dir()
    except (OSError, ValueError, AttributeError):
        return False


def _never_land(hold):
    reason = str((hold or {}).get("reason") or "")
    return bool((hold or {}).get("never")) or reason.strip().lower().startswith(NEVER_LAND_PREFIX)


def exception_problems(root, core, supersedes, works_in):
    """The refusal lines for exception lines that do not verify."""
    out: list[Any] = []
    if not supersedes and not works_in:
        return out
    store = _record_store(root, core)
    if store is None:
        return [
            "the lease record store of %s cannot be located, so `%s` cannot be verified"
            % (root, "Supersedes-Lease" if supersedes else "Works-In-Lease")
        ]
    if supersedes:
        hold = _hold(store, supersedes)
        if not (store / (supersedes + ".json")).is_file():
            out.append("`Supersedes-Lease: %s` names no lease with a record" % supersedes)
        elif not _never_land(hold):
            out.append(
                "`Supersedes-Lease: %s` names a lease not held never-land (%s); hold it first: "
                './run.sh worktree hold %s --item <worklist id> --reason "do not land -- <why>"'
                % (supersedes, "hold: %r" % hold.get("reason") if hold else "no hold", supersedes)
            )
    if works_in:
        record = store / (works_in + ".json")
        if not record.is_file():
            out.append("`Works-In-Lease: %s` names no lease with a record" % works_in)
        elif not _lease_tree_present(record):
            # A finished writer is the normal case: a lease's follow-ups go back into the same lease (writers-now.md, Slice); only a lease whose tree is gone has nowhere to work (2026-12-17, #ec0f6b02).
            out.append(
                "`Works-In-Lease: %s` names a lease whose tree is gone; cut a new lease" % works_in
            )
        elif _hold(store, works_in) is not None:
            # A held lease is paused on purpose; the overlap check exempts the named lease, so the hold has to be checked here (review 35a72d00.1).
            out.append(
                "`Works-In-Lease: %s` names a held lease (%r); release the hold before a writer works inside it"
                % (works_in, str((_hold(store, works_in) or {}).get("reason") or ""))
            )
        else:
            try:
                doc = json.loads(record.read_text(encoding="utf-8"))
                path = str(doc.get("path") or "")
            except (OSError, ValueError, AttributeError):
                doc, path = {}, ""
            if not path or not pathlib.Path(path).is_dir():
                out.append("`Works-In-Lease: %s` names a lease with no tree on disk" % works_in)
            elif doc.get(SLIMMED) or (
                (store.parent.parent / MODULES).is_dir()
                and not (pathlib.Path(path) / MODULES).is_dir()
            ):
                out.append(
                    "`Works-In-Lease: %s` names a lease whose dependencies are gone (its record says slimmed, or its root %s is missing beside the main checkout's), so its tests would run without them; re-seed it, then send this spawn again: ./run.sh worktree lease --reseed %s"
                    % (works_in, MODULES, works_in)
                )
    return out


def read_snapshot(root, now):
    """(document, "") or (None, why it cannot be used)."""
    path = pathlib.Path(root) / SNAPSHOT_REL
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None, "no lease snapshot at %s" % path
    except (OSError, ValueError) as exc:
        return None, "the lease snapshot %s cannot be read (%s)" % (path, type(exc).__name__)
    if not isinstance(doc, dict) or not isinstance(doc.get("leases"), dict):
        return None, "the lease snapshot %s holds no `leases` map" % path
    try:
        age = now - float(doc.get("written_at") or 0)
    except (TypeError, ValueError):
        return None, "the lease snapshot %s carries no `written_at`" % path
    # A snapshot stamped ahead of this clock (skew between processes) reads as fresh.
    if age > SNAPSHOT_STALE_S:
        return None, "the lease snapshot %s is %d s old (window %d s)" % (
            path,
            int(age),
            SNAPSHOT_STALE_S,
        )
    return doc, ""


def shared_globs(root):
    """([globs], "") from `.claude/config/shared-generated.json`, or ([], why)."""
    path = pathlib.Path(root) / SHARED_REL
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
        return [str(g) for g in doc.get("paths") or [] if str(g)], ""
    except (OSError, ValueError, AttributeError) as exc:
        return [], "%s cannot be read (%s), so no path is exempt as shared" % (
            SHARED_REL,
            type(exc).__name__,
        )


def hold_released(store):
    """The `hold_gone` callable for `overlaps`: True only when `<store>/<id>.hold` is positively absent now. The snapshot is built when a lease verb runs, so it lags `worktree unhold`; on 2026-12-17 the guard refused three spawns on holds released minutes before. A store that cannot be read, or a hold file still present, answers False, so the snapshot's hold stands (fail closed)."""

    def gone(lease_id):
        if store is None:
            return False
        try:
            # A missing store proves nothing about one hold: only a store that is there and lacks the file does (review 75724584.1).
            if not pathlib.Path(store).is_dir():
                return False
            return not (pathlib.Path(store) / (lease_id + ".hold")).exists()
        except OSError:
            return False

    return gone


def overlaps(planconc, globs, snapshot, shared, exempt, depends, recheck=None, hold_gone=None):
    """(blocked lines, land-after [(lease, witness)]) for `globs` against every lease of `snapshot` not in `exempt`. `recheck`, given the WRITING rows that share a path ({id: row}), answers {id: (status, why)} read fresh; a row it reads as no longer WRITING is a land-after, since the snapshot lags an agent's finished mark (#56adf601). A row it does not answer keeps the snapshot's word."""
    shared_res = [planconc.glob_regex(g) for g in shared]
    hits_of = []
    for lease_id in sorted(snapshot.get("leases") or {}):
        if lease_id in exempt:
            continue
        row = snapshot["leases"][lease_id] or {}
        touched = [*(row.get("changed") or ()), *(row.get("dirty") or ())]
        touched = [p for p in dict.fromkeys(touched) if not any(r.match(p) for r in shared_res)]
        hits = planconc.materialise(globs, touched)
        if hits:
            hits_of.append((lease_id, row, hits))
    writing = {
        lid: row for lid, row, _h in hits_of if not row.get("hold") and row.get("status") == WRITING
    }
    fresh = recheck(writing) if (recheck and writing) else {}
    blocked = []
    after = []
    for lease_id, row, hits in hits_of:
        witness = ", ".join(hits[:WITNESSES]) + (
            " (+%d more)" % (len(hits) - WITNESSES) if len(hits) > WITNESSES else ""
        )
        owner = str(row.get("owner") or "unknown")
        hold = row.get("hold")
        if hold and hold_gone is not None and hold_gone(lease_id):
            hold = None  # released since the snapshot was built
        if hold and _never_land(hold):  # never lands, so it cannot conflict at landing
            continue
        status, why = fresh.get(lease_id) or (row.get("status"), row.get("why"))
        if hold:
            blocked.append(
                "lease %s (owner %s) is held: %r; it shares %s"
                % (lease_id, owner, str(hold.get("reason") or ""), witness)
            )
        elif status == WRITING:
            blocked.append(
                "lease %s (owner %s) is still being written (%s); it shares %s"
                % (lease_id, owner, str(why or "no finished mark"), witness)
            )
        elif lease_id not in depends:
            after.append((lease_id, witness))
    return blocked, after


def fresh_status(event, root, now):
    """The `recheck` callable for `overlaps`: `lease_snapshot.recheck` on the live meta files, run only for rows that would refuse. Any failure answers nothing, so the snapshot's WRITING stands (fail closed)."""

    def recheck(rows):
        try:
            snap = syspath.import_from_ci(SNAPSHOT_MOD)
            got = snap.recheck(root, rows, now)
            return got if isinstance(got, dict) else {}
        except Exception as exc:
            event.warn(
                "writer-brief-check: the WRITING lease(s) %s were not re-read (%s: %s); the snapshot's word stands."
                % (", ".join(sorted(rows)), type(exc).__name__, str(exc)[:160])
            )
            return {}

    return recheck


def _refuse(event, kind, missing, blocked, sources):
    lines = [HEAD % kind]
    if missing:
        lines.append("Missing line(s); paste them into the prompt, filled in:\n")
        lines.extend("  %s\n" % TEMPLATE.get(m, m) for m in missing)
    if blocked:
        lines.append("Refused:\n")
        lines.extend("  %s\n" % b for b in blocked)
    lines.append("Read from: %s.\n" % ("; ".join(sources) or "the prompt"))
    if any("shares" in b for b in blocked):
        lines.append(OVERLAP_EXITS)
    event.warn_raw("".join(lines))
    return hookio.DENY


def run(event):
    doc = event.doc
    if not isinstance(doc, dict) or doc.get("tool_name") not in ("Agent", "Task"):
        return hookio.ALLOW
    raw_input = doc.get("tool_input")
    tool_input = raw_input if isinstance(raw_input, dict) else {}
    kind = str(tool_input.get("subagent_type") or "general-purpose")
    if kind in READ_ONLY_TYPES:
        return hookio.ALLOW
    cwd = str(doc.get("cwd") or event.cwd)
    session_id = str(doc.get("session_id") or "")
    desc = str(tool_input.get("description") or "")
    prompt = "%s\n%s" % (desc, tool_input.get("prompt") or "")
    try:
        syspath.on_sys_path(STOP_DIR)
        import wl_core as C
        import wl_planconc as X
        import wl_roster

        root = C.project_root(C.project_start({"cwd": cwd}))
        if kind in wl_roster.read_only_types(root):
            return hookio.ALLOW
    except Exception as exc:
        event.warn_raw(NOT_RUN % ("%s: %s" % (type(exc).__name__, str(exc)[:160]), kind))
        return hookio.ALLOW
    declared = X.declared_owns(prompt)
    if declared == ():
        return hookio.ALLOW

    followed = follow_texts(root, prompt)
    texts = [prompt, *(body for _p, body in followed)]
    sources = ["the prompt", *("Follow %s" % p for p, _b in followed)]
    rows, unfound, surveys = cluster_rows(root, texts)
    for cl, (survey, _row) in rows.items():
        sources.append("%s in %s" % (cl, survey))
    blocked = [
        "%s is named but no survey the brief names holds its row (searched: %s); name the survey file by path"
        % (cl, ", ".join(surveys) or "no .md path in the brief")
        for cl in unfound
    ]

    tbd = OWNS_TBD_RE.search(prompt)
    globs: list[Any] = []
    if declared:
        globs, problems = X.normalize_owns(list(declared), root)
        blocked.extend("the Owns line: %s" % p for p in problems)
    elif not tbd:
        for _survey, row in rows.values():
            got, _problems = X.normalize_owns(cell_globs(row.get("files") or ""), root)
            globs.extend(g for g in got if g not in globs)
    accept = _accept_of(texts) or next(
        (row["accept"].strip() for _s, row in rows.values() if (row.get("accept") or "").strip()),
        "",
    )
    joined = "\n".join(texts)
    pr_task = PR_TASK_RE.search(joined)
    box: Any = PLAN_BOX_RE.search(joined) or FIXES_REVIEW_RE.search(joined)
    if not box:
        box = next(
            (
                True
                for _s, row in rows.values()
                if PLAN_NAME_RE.search(row.get("plan") or "")
                and SIG_RE.search(row.get("boxes") or "")
            ),
            None,
        )
    supersedes = _first(SUPERSEDES_RE, prompt)
    works_in = _first(WORKS_IN_RE, prompt)
    depends = set(DEPENDS_RE.findall(prompt))

    missing = []
    if not globs and not tbd:
        missing.append("files")
        problem = X.owns_line_problem(prompt)
        if problem:
            blocked.append("the Owns line was not read: %s" % problem)
    if not accept:
        missing.append("accept")
    if not works_in:
        if not pr_task:
            missing.append("pr-task")
        if not box:
            missing.append("box")
    blocked.extend(exception_problems(root, C, supersedes, works_in))
    if works_in and tool_input.get("isolation") == ISOLATION_WORKTREE:
        blocked.append(ISOLATED_WORKS_IN % (works_in, works_in))

    after = []
    if globs:
        now = time.time()
        snapshot, why = read_snapshot(root, now)
        if snapshot is None:
            event.warn_raw(OVERLAP_UNCHECKED % (kind, why))
        else:
            shared, shared_why = shared_globs(root)
            if shared_why:
                event.warn("writer-brief-check: %s" % shared_why)
            exempt = {x for x in (supersedes, works_in) if x}
            hard, after = overlaps(
                X,
                globs,
                snapshot,
                shared,
                exempt,
                depends,
                fresh_status(event, root, now),
                hold_released(_record_store(root, C)),
            )
            blocked.extend(hard)

    if missing or blocked:
        return _refuse(event, kind, missing, blocked, sources)

    if tbd:
        event.warn(
            "writer-brief-check: `Owns: tbd -- %s`: no file list, so no overlap was checked; each commit of its lease must carry an `Owns-Reported:` line."
            % tbd.group(1)
        )
    for lease_id, witness in after:
        event.warn(
            "land-after: %s (its writer is done and it waits to land; it shares %s). Add `Depends-On-Lease: %s` to this brief's commit trailers."
            % (lease_id, witness, lease_id)
        )
    record = sorted(depends | {lease_id for lease_id, _w in after})
    # Written even when empty: a spawn this guard admitted and `block_plan_concurrency` then refused leaves its note behind, and the next spawn of the same session and description takes the NEWEST note, so an empty one keeps it from inheriting a land-after it did not earn.
    try:
        claims = C.worklist_for(C.project_start({"cwd": cwd})).with_suffix(X.CLAIMS_SUFFIX)
        X.note_depends(claims, session_id, tool_input.get("description"), record, LOCK_WAIT_S)
    except Exception as exc:
        event.warn(
            "writer-brief-check: the land-after lease(s) %s were not recorded in the spawn claim (%s: %s)."
            % (", ".join(record) or "none", type(exc).__name__, str(exc)[:160])
        )
    return hookio.ALLOW
