"""wl_store: the v10 item store, sidecars, and session state.

STORAGE MODEL (v10). Items live in an append-only JSONL EVENT LOG at <worklist>.events.jsonl, folded into state on read. The markdown file is an INBOX, not the store: sessions with current instructions use the CLI verbs (--add/--tick/--defer/--lease/--update), while anything written into the markdown by hand or by a session with older instructions is folded in by a whole-file DIFF
SYNC. A line written to the old file and silently ignored would be the lost-work failure this program exists to prevent, so the sync is not a compatibility shim; it is the safety net for exactly that failure.

WHY a diff sync and not an append offset: the markdown is MUTATED in place by its writers (ticking flips a state byte, evidence is edited into a line, the dead-session cleaner pwrites `~`), so any importer keyed on byte offsets corrupts on the first in-place edit. The sync parses the whole file, diffs against the fold's view of the markdown, and appends small `md` events
(add/chg/del). Identity of a markdown line is sha1(owner|text) EXCLUDING the state byte, so the common flow -- tick a line in place without changing its text -- is a `chg` that keeps the item's first-seen stamp. An edited text is del+add and honestly resets the clock: an edit IS an update.

WHY events and not a JSON document: a document is a whole-file rewrite by nature, which is the lost-update hazard the old `>>` discipline existed to
avoid. One event = one write() on an O_APPEND fd under a blocking flock on
<events>.lock. Readers take no lock; a torn tail line (crash mid-write) fails json.loads and is skipped. Before appending, the writer checks the file's last byte under the lock and heals a missing newline, so a torn tail can never concatenate with the next event and corrupt both.

CRASH STORY, complete: append crash = torn tail, healed on next append,
skipped by every reader. Session-doc crash = tempfile + os.replace, old doc
survives. Compact crash = tempfile + os.replace, log intact. Sync crash
after fold, before append = nothing written, next invocation re-syncs.

The sidecars (.sessions, .loop, .reggate-*, .cistate-*, .cimark-*, .civerdict-*, .ciwatch-*, .ciqueue-*, .stuck-*, .croncount-*, .blocks-*, .state-*, .events.*, .lastevent-*, .reaped-*, .agentstate.*, .epics) keep their v5-v9 formats and names: their shapes are pinned by the suite and by living sessions, and consolidating them
buys nothing. New v10 state (liveness ladder, task ages, judge cache, autonomy windows, STATE.md world-signature) lives in ONE new per-session doc, <worklist>.state-<prefix>.json.

THIS LIST IS LOAD-BEARING, not documentation. .ci/scripts/quality/ check_tracked_sidecars.py parses it to decide what git must never track, so a sidecar missing from it is a sidecar the gate is blind to. That already happened: .waiter-* and .state-* were absent when the gate was written, so a planted tracked heartbeat passed cleanly. It happened AGAIN and was found
while adding .agentstate.*: ELEVEN suffixes this module and its siblings
actually write (.events.*, .lastevent-*, .ciqueue-*, .waiternudge-*, .reaped-*, .agentstate.* among them) were absent, so the list was checked against the code rather than against memory -- grepping the hook directory for with_suffix call sites enumerates the truth. Add new sidecars HERE when you add them, and keep the parenthesised shape the parser depends on (no nested
parentheses: the parser stops at the first `)`). The compact-recovery document itself lives in the repo at agent/<session>/STATE.md (tracked), not in TMPDIR.
"""

try:
    import fcntl
except ImportError:  # Windows: no POSIX advisory locking
    fcntl = None
import calendar
import contextlib
import glob as _glob
import hashlib
import importlib
import json
import os
import pathlib
import re
import socket
import subprocess
import sys
import tempfile
import time
from typing import Any

import wl_common
import wl_core as C
import wl_leasehelp as LH
import wl_plandeps as PD

# Kept as module constants so the lock sites read the same with or without the module present. The values are POSIX's and are only ever passed to _flock.
LOCK_EX = getattr(fcntl, "LOCK_EX", 2)
LOCK_NB = getattr(fcntl, "LOCK_NB", 4)


def _flock(handle, flags):
    """flock, or a NAMED refusal on a platform that has none.

    WHY A SHIM RATHER THAN A BARE MODULE-SCOPE IMPORT. `import fcntl` at the top of this file means the module does not DEGRADE on Windows, it DIES at
    import -- and it takes every read-only path down with it, including the
    report inbox, which imports this module purely to reuse its fold and takes no lock at all. The read paths never needed fcntl; only the writes do. So the import is guarded, reads keep working everywhere, and a write on a platform without locking fails with a sentence naming the reason instead of an ImportError raised from a file nobody was looking at.

    This does NOT make the hook Windows-complete: `_append_lines` still uses os.pwrite, and ~20 sibling hooks are bash. It makes the read-only surfaces usable there, which is what the new inbox needs.
    """
    if fcntl is None:
        raise RuntimeError(
            "worklist WRITES need file locking, which this platform does not "
            "provide (fcntl is POSIX-only). Read-only paths still work."
        )
    fcntl.flock(handle, flags)


SESSION_BRIEF_MAX = 200
SESSION_BRIEF_STALE_MIN = int(os.environ.get("WORKLIST_BRIEF_STALE_MIN", "90"))

# The compact-recovery document is `agent/<session>/STATE.md` (operator redesign, 2026-07-30, replacing the single per-session handover). The split is BY LIFETIME: STATE.md is rewritten and freshness-gated; RULES.md is sharpened and never age-gated; TRAPS.md is shared, append-only, and feeds the judge headings. Only STATE.md can go stale by the clock, so only it has constants here.
#
# FIFTEEN MINUTES, unchanged from the handover it replaces. Since v10 the clock only matters when the WORLD has moved: the document is stale when it is old AND the world signature has changed since it was written. The pure-age rule was outpaced by the 5-minute poll cron (a quiet session went stale every other poll and could never take the silent path); staleness is about the
# document no longer matching reality, and an unchanged world cannot invalidate it.
AGENT_STATE_STALE_MIN = int(os.environ.get("WORKLIST_AGENT_STATE_STALE_MIN", "15"))
AGENT_STATE_MIN_CHARS = 250
# 4000, up from the handover's 1500. The premise of the split is that the old cap was strangling the WRONG file: measured, ~40% of every handover was standing rules re-typed verbatim, and 8 rewrites in one session were refused as over-budget, with the hard-won trap the first thing trimmed. Rules and traps now live in their own unbudgeted files, so STATE.md needs room for state
# alone; 4000 still refuses a pasted transcript.
AGENT_STATE_MAX_CHARS = int(os.environ.get("WORKLIST_AGENT_STATE_MAX_CHARS", "4000"))

# The cap is FLAT again, and that is only sound because the budget and the document now have the same scope. It was briefly scaled by the number of `## SESSION` headings, because the budget was per SESSION while the document was per BRANCH: measured 2026-08-05 with a 1899-char neighbour, one session had ~1850 usable and was refused ELEVEN times across three refresh cycles, deleting
# real content each round to fit -- and the cheapest way to satisfy a flat cap was to delete the OTHER session's block. Scaling the cap treated the symptom. The real defect was that `--state` rewrote the whole file, so on 2026-08-09 a session obeyed a staleness nag and destroyed a peer's entire document describing a live campaign. Since that fix the document is a set of OWNED
# SECTIONS merged one at a time (agent_state_parse / _render), the cap applies to ONE section, and no budget pressure can reach a neighbour.

# The heading that owns a section. The owner group is deliberately wider than hex so the `legacy` pseudo-owner parses through the same path, and the tail is captured whole so a heading a human annotated survives a round trip.
AGENT_STATE_HEAD_RE = re.compile(
    r"^##[ \t]+SESSION[ \t]+([A-Za-z0-9_-]{4,32})\b[ \t]*(.*)$", re.MULTILINE
)
# The section's own age lives in its heading, not in a sidecar: a sidecar is invisible to the human reading the file, and the file being readable is what made the 2026-08-09 loss recoverable at all. Seconds optional, because the headings live sessions were already writing by hand carry minute stamps.
AGENT_STATE_TS_RE = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?Z")
AGENT_STATE_TS_FMTS = ("%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%dT%H:%MZ")
# Content that predates the section format, or any text before the first heading, is owned by nobody. It is adopted under this pseudo-owner rather than deleted, and ages out through the ordinary reap path.
AGENT_STATE_LEGACY_OWNER = "legacy"


# A second session arriving on a branch has no recorded signature for a document the first session wrote. The old pure-age fallback would order it rewritten immediately, reproducing the exact churn the redesign fixes, so an UNSIGNED document is ADOPTED on first sight instead -- bounded by this horizon so an abandoned one is not.
AGENT_STATE_ADOPT_MAX_MIN = int(os.environ.get("WORKLIST_AGENT_ADOPT_MAX_MIN", "60"))
# The one structural demand on STATE.md. Length is a proxy for value; the presence of a next action IS the value, and it cannot be satisfied by padding. Case-insensitive, any heading level.
AGENT_NEXT_RE = re.compile(r"^\s*#{1,6}\s*next action\b", re.IGNORECASE | re.MULTILINE)

# THE BIG PIECES ARE REQUIRED TOO (agent/plans/PLAN-stop-hook-rulings-campaign.md section 5). The ruling "finish the big pieces first" (agent/RULES.md) is encoded as a derived census mark (wl_planindex.big_pieces); a STATE.md that carries no `## Big pieces` section is `unfocused`, refused at write time and at read time exactly as a missing `## Next action` is. The rotating `bigpieces` drift check
# then compares what the section names against the census, so a wholesale rewrite is FORCED to re-derive the list rather than remember it.
AGENT_BIG_RE = re.compile(r"^\s*#{1,6}\s*big pieces\b", re.IGNORECASE | re.MULTILINE)

# THE FIRST STEP OF '## Next action' MAY NOT BE A WAIT.
#
# WHY (operator, 2026-08-19): "you should continue for the rest of the remaining tasks instead of waiting only for CI... this is a general problem after compaction. WHY THIS HAPPENS? WE MUST SOLVE THE ROOT OF THE PROBLEM FIRST."
#
# The root cause was not a missing instrument. The Stop battery printed "39 OPEN worklist item(s). Do the next one" on essentially every stop, and the no-op wake ladder correctly stayed silent because the session was never idle: it ticked, leased and pushed on every wake. It was busy on the wrong thing.
#
# What made that survive COMPACTION is this document. A session whose '## Next action' opened with "1. Watch <worker>" handed exactly that priority to whoever picked the session up, who then did CI first and rewrote the document saying "watch CI first" again. The inversion was authored, inherited, and re-authored, once per compaction, with nothing in the loop to break it.
#
# So a wait may APPEAR in the next action; it may not LEAD it. A background watch is a CONDITION the session is under, not an action a recovered session takes: the watch is already armed and will wake somebody by itself, whereas the open items will not. Leading with it spends the one artifact designed to survive compaction on the one instruction that needs no carrying.
#
# Deliberately BODY-ONLY, with no store lookup: "lead with real work" holds even at zero open items, and a rule that reads the store would be unable to explain itself from the text a session just wrote.
AGENT_WAIT_LEAD_RE = re.compile(
    r"^\s*(?:[-*+]|\d+[.)])?\s*"
    r"(?:then\s+|first[,:]?\s+|just\s+|simply\s+)?"
    r"(?:wait(?:\s+for|ing)?|watch(?:ing)?|poll(?:ing)?|monitor(?:ing)?"
    r"|keep\s+watching|re-?arm|await(?:ing)?|sit\s+on|babysit)\b",
    re.IGNORECASE,
)

# A [?] whose DEFAULT has stood unanswered this long is EXECUTED, not restated: the operator said they almost always take the recommended action, so the recommendation IS the decision after the window closes.
DEFER_WINDOW_MIN = int(os.environ.get("WORKLIST_DEFER_WINDOW_MIN", "120"))
# Drain cap: at most this many expired deferrals are demanded per stop, so a migrated backlog (39 live [?] at the time of writing) arrives as a bounded queue, not a wall.
DEFER_EXEC_PER_STOP = int(os.environ.get("WORKLIST_DEFER_EXEC_PER_STOP", "3"))

# v12 (operator, 2026-07-30): a [?] costs nothing to create and nothing to hold, and 30+ of them sat 117 minutes untouched -- one requesting a feature that had ALREADY been built. So a deferral must now EARN its seat: --defer validates a WHY/HOW at creation, a deferral that has sat JUSTIFY_AGE_MIN without one is demanded (bounded per stop, same drain shape as the expired queue),
# and a justified one that has sat DEFER_AUDIT_MIN faces the judge's audit (bounded batch, riding the existing judge call so a stop never pays a second model invocation).
JUSTIFY_AGE_MIN = int(os.environ.get("WORKLIST_JUSTIFY_AGE_MIN", "30"))
JUSTIFY_PER_STOP = int(os.environ.get("WORKLIST_JUSTIFY_PER_STOP", "3"))
DEFER_AUDIT_MIN = int(os.environ.get("WORKLIST_DEFER_AUDIT_MIN", "45"))
DEFER_AUDIT_BATCH = int(os.environ.get("WORKLIST_DEFER_AUDIT_BATCH", "4"))


# ---- paths ------------------------------------------------------------------


def events_path(worklist):
    return worklist.with_suffix(".events.jsonl")


def teammate_idle_path(worklist):
    """Where TeammateIdle edges are journalled.

    A SIDECAR, not an event in the worklist log, and the distinction is deliberate. The event log is the worklist's own history and every record in it is folded into item state on read; a teammate going idle changes no item's state (the plan is emphatic that nothing auto-ticks and nothing auto-unleases), so putting it there would grow the fold's input with records the fold must
    then learn to ignore. It is telemetry about a WORKER, read only when something asks about one.
    """
    return worklist.with_suffix(".teammate-idle.jsonl")


def events_lock_path(worklist):
    return worklist.with_suffix(".events.lock")


def state_path(worklist, session_id):
    return worklist.with_suffix(".state-%s.json" % (session_id or "unknown")[:8])


def briefs_path(worklist):
    return worklist.with_suffix(".sessions")


def loop_path(worklist):
    return worklist.with_suffix(".loop")


def agent_root(root):
    return pathlib.Path(root) / "agent"


# Directory names under agent/ that are NOT sessions. Shape cannot tell them apart -- `archive` and `programs` both fit the sanitised 8-character session slug -- so they are named. Getting this wrong is quiet: a listing that counted `archive` as a peer would report a session that does not exist, and one that missed a real peer would report nobody there. "reggate" holds the
# per-branch effort-cap ledger (agent/reggate/<branch>.jsonl). It MUST be reserved: agent_session_dirs treats every other directory under agent/ as a session prefix, so omitting it makes the hook report a peer session named "reggate" that does not exist. That is the one silent failure the effort-cap change can cause, and it is why this name is here and not only in wl_reggate.
#
# THREE NAMES WERE MISSING, ADDED 2026-09-21. `pr` and `legacy` have been directories under agent/ for some time and were never reserved, so `agent_session_dirs` has been reporting two peer sessions named "pr" and "legacy" that do not exist -- the exact silent failure the paragraph above describes, already live. `plans` is the new plan home
# (check:ci-plan-folders) and would have been the third the day it was created. `ledgers` followed the same day, when the plan-record census moved out of the agent root. The set is what `check:ci-tree-shape` DERIVES its agent-directory classes from rather than copying, so a name missing here is also a stray file there.
#
# `reviews` ADDED 2026-10-02 with the per-commit reviewer (agent/plans/PLAN-per-commit-review.md H5): agent/reviews/<branch>/<sha40>.md is keyed by branch on purpose, and without this name every session would report a peer session called "reviews".
#
# `rulings` ADDED with the operator-ruling ledger (agent/plans/PLAN-stop-hook-rulings-campaign.md section 2): agent/rulings/<session8>.jsonl, read by wl_ruling. Seven characters fit the session-slug shape, so without this name every session would report a peer called "rulings".
AGENT_RESERVED_DIRS = frozenset(
    {
        "archive",
        "programs",
        "worklist",
        "reggate",
        "plans",
        "ledgers",
        "pr",
        "legacy",
        "reviews",
        "rulings",
    }
)


def agent_session_slug(me):
    """The DIRECTORY NAME one session owns under agent/.

    Sanitised and truncated to 8 characters, because the SAME session arrives here as a full uuid on the Stop event and as a short prefix from the CLI. An untruncated name would give one session TWO directories -- the exact split-brain the per-session layout exists to remove -- and the [:8] rule is the one `state_path` above already uses, so a session's store sidecar and its notes
    directory carry one name.
    """
    return re.sub(r"[^A-Za-z0-9._-]", "_", str(me or "unknown"))[:8] or "unknown"


def agent_session_dir(root, me):
    """agent/<session>/ -- ONE session's own notes, and the reason the tree moved out of a single shared STATE.md on 2026-08-14: a peer can no longer overwrite what it cannot address. Peers stay VISIBLE as siblings (agent_peer_sections below); they simply stop being writable.

    NO BRANCH COMPONENT since 2026-08-18 (operator decision: "avoid using branch name in folder path, instead let's only use the session name"). The branch was never the right key for this document and the tree showed it: ONE session, 97604f47, owned three STATE.md files at once -- under `main`, `0815-1` and `backup-storage` -- because a `/r-land` moved the checkout under a live
    session and the hook silently started writing somewhere else. Its compact-recovery document is exactly the artifact that must not fork when the branch does. The session id is stable for the session's whole life, which is the lifetime this document has; a branch is not.

    Two consequences fall straight out and are load-bearing, not incidental: a DETACHED HEAD no longer makes the check blind (there is no branch to resolve), and a rebase or a branch rename can no longer strand a session's only recovery document at a path nothing reads.
    """
    return agent_root(root) / agent_session_slug(me)


def agent_state_path(root, me):
    return agent_session_dir(root, me) / "STATE.md"


def agent_rules_path(root, me):
    """RULES.md, YOURS if you keep one, otherwise the tree's.

    STATE.md is per session because two sessions writing one file destroyed a live document. RULES.md is not that: it holds settled facts and standing constraints, and nothing about it is per session -- which is why no session directory in this repo has ever carried one (verified against the tree, not assumed).

    It used to sit at BRANCH level and be copied forward, verbatim, from branch to branch. That ritual was the tell: a document copied unchanged across every branch was never per-branch, it was repo-level with a manual copy step. With the branch gone from the path it lives at `agent/RULES.md`, one document every session reads, sharpened in place.

    The session copy still WINS if it exists. Two places rather than one is a real cost, paid because the alternative was a PostCompact briefing that silently reported "(none)" for a file sitting one directory up.
    """
    own = agent_session_dir(root, me) / "RULES.md"
    return own if own.exists() else agent_root(root) / "RULES.md"


def agent_plan_dir(root):
    """The tree ROOT, deliberately one level ABOVE the session directories: a plan belongs to the work rather than to whoever happened to write it, and --triage names the path before any session owns it. That property is what the branch level used to provide and what `agent/` provides now.

    STILL THE ROOT, and still the right answer for the ONE question it is now asked: "where would a plan be written". Enumeration moved to `agent_plan_files` below when plans gained folders, because a single directory can no longer answer it.
    """
    return agent_root(root)


#: The plan folders under `agent/`, DEEPEST FIRST, relative to the agent root. "" is the LEGACY location, which is also the STUB namespace after the migration: a closed plan moves into `plans/_done/` and leaves a pointer behind at its old path so every citation still resolves. `.ci/rediacc_ci/quality/plan_lifecycle.PLAN_DIRS` is the same list one directory over, spelled
#: absolute; the two are compared by `.claude/rediacc_hooks/tests/test_wl_plan_folders.py`. They cannot be ONE list: a CI gate under `.ci` has to answer on a checkout with no `.claude/`, and this module has to load with no `.ci` on sys.path.
AGENT_PLAN_SUBDIRS = ("plans/_done", "plans/_removed", "plans", "")

PLAN_GLOB = "PLAN-*.md"

#: How many bytes decide whether a file is a plan or a pointer. The stub header is three lines, so a prefix answers it; `wl_planindex.plan_stats` is a stat-only fast path and this is the one read it is allowed to pay, 103 short reads rather than 103 whole plans.
STUB_PROBE_BYTES = 1024

_STUB_STATUS_RE = re.compile(r"^\*{0,2}Status\*{0,2}:[ \t]*moved[ \t]*$", re.MULTILINE)
_STUB_TARGET_RE = re.compile(r"^Moved-To:[ \t]*(\S+)[ \t]*$", re.MULTILINE)


def agent_plan_dirs(root):
    """Every directory a plan may sit in, deepest first. Existing ones only."""
    base = agent_root(root)
    return [d for d in ((base / sub if sub else base) for sub in AGENT_PLAN_SUBDIRS) if d.is_dir()]


def is_plan_stub(path):
    """True when `path` is a POINTER left behind by a move, not a plan.

    BOTH HALVES ARE REQUIRED. `Status: moved` alone would drop a plan whose author typed the word; `Moved-To:` alone would drop an ordinary plan that merely cites its successor. Together they are a shape nothing writes by accident.

    A stub is dropped at the enumeration rather than filtered by each caller, which is what keeps the census, the box ledger, the housekeeping clock and the stop advisory from each needing their own opinion about pointers. `False` on any read error: a file that cannot be read is not evidence that it is a pointer, and treating it as one would silently shrink the corpus.
    """
    return bool(plan_stub_target(path))


def plan_stub_target(path):
    """`_plan_stub_target(path)`, probed once per file state and process."""
    return C.file_memo("plan-stub", path, lambda: _plan_stub_target(path))


def _plan_stub_target(path):
    """The path a stub points FORWARD to, or "" when `path` is not a stub.

    The same two-halves test `is_plan_stub` applies, returning the target instead of a bool, so a reader that has to FOLLOW the pointer does not parse the header a second time. `citation_state` is the reason it exists: a stub is five lines, so `agent/PLAN-x.md:3684` resolves to a real file and a line number past its end unless the hop is taken.

    A stub that has since been DELETED falls through to `_flat_legacy_fallback`: the 2026-09-22 cleanup retired the whole one-time class of `agent/PLAN-<slug>.md` flat-layout stubs the `fce51e202`/`a81967e94` migration left behind, so `open(path)` below now raises for every one of them, and a citation written before that cleanup would otherwise silently stop resolving.
    """
    try:
        with open(path, "rb") as handle:
            head = handle.read(STUB_PROBE_BYTES).decode("utf-8", errors="replace")
    except OSError:
        return _flat_legacy_fallback(path)
    return stub_target_of_text(head)


def stub_target_of_text(text):
    """The `Moved-To:` target of stub TEXT, or "" when the text is not a stub (both halves required, as `is_plan_stub` documents). Reads only the first STUB_PROBE_BYTES characters, so a long plan that cites a successor in its body is never taken for a pointer."""
    head = text[:STUB_PROBE_BYTES]
    if not _STUB_STATUS_RE.search(head):
        return ""
    match = _STUB_TARGET_RE.search(head)
    return match.group(1) if match else ""


def _flat_legacy_fallback(path):
    """Recover a deleted flat-layout stub's target from the slug alone.

    Every migrated plan keeps its SLUG through the move -- only the folder changes -- so this tries the folders a moved plan can now live in, same as the bare-slug branch of `wl_planrec.resolve`'s "plan" kind. Scoped tight, matching only the exact `<agent-dir>/PLAN-<slug>.md` shape, so an ordinary missing file anywhere else still returns "" rather than guessing.
    """
    p = pathlib.Path(path)
    if p.parent.name != "agent" or not p.name.startswith("PLAN-") or not p.name.endswith(".md"):
        return ""
    for folder in ("plans", "plans/_done", "plans/_removed"):
        if (p.parent / folder / p.name).is_file():
            return "%s/%s/%s" % (p.parent.name, folder, p.name)
    return ""


def _git_tracked_set(root):
    """{relpath} git tracks under `agent/` at `root`, or None when `root` is not a checkout's top level.

    `git ls-files` reads the INDEX, so a plan that has been `git add`ed but not yet committed is in the set: it is part of the next commit, and the committed render has to count it.

    None, never an empty set, outside a checkout. A tmp-dir fixture and a fixture planted inside some other checkout have no tracked set of their own, and answering "nothing is tracked" there would empty every existing control's corpus. The caller falls back to the glob instead.
    """
    try:
        top = subprocess.run(
            ["git", "-C", str(root), "rev-parse", "--show-toplevel"],
            capture_output=True,
            text=True,
            check=False,
        )
        if (
            top.returncode != 0
            or pathlib.Path(top.stdout.strip()).resolve() != pathlib.Path(root).resolve()
        ):
            return None
        out = subprocess.run(
            ["git", "-C", str(root), "ls-files", "-z", "--", "agent"],
            capture_output=True,
            text=True,
            check=False,
        )
    except OSError as exc:
        wl_common.name_failure("wl_store._git_tracked_set", exc, root)
        return None
    if out.returncode != 0:
        return None
    return {rel for rel in out.stdout.split("\0") if rel}


def agent_plan_files(root, tracked_only=False):
    """Every plan file under `agent/`, name-sorted, STUBS EXCLUDED.

    `tracked_only=True` IS FOR THE COMMITTED RENDERS (`agent/INDEX.md` and its census, `.ci/config/plan-boxes.json`) and nothing else. Those files are compared for equality in a clean CI checkout, which holds only what git tracks; a render that counted another session's untracked draft wrote 180 plans locally against 179 in CI and failed R8 there (measured three times on 2026-10-02, worklist #0b93d454). The Stop hook's live view keeps the default, because a plan a session is drafting is exactly what it should see. Outside a git checkout the glob answers both, for the reason `_git_tracked_set` gives.

    THE ONE ENUMERATION. `wl_checks.plan_records` and `wl_planindex.plan_stats` both call it, so the slow path that reads plans and the fast path that stats them have no way to glob different sets -- which would make the census permanently STALE, the failure `wl_planindex.plan_dir`'s docstring already names for a hardcoded second literal.

    Sorted by PATH rather than by folder so the order is stable across the migration: a plan that moves from `agent/` to `agent/plans/` changes position once, at the move, and never again.
    """
    tracked = _git_tracked_set(root) if tracked_only else None
    seen = {}
    for directory in agent_plan_dirs(root):
        for path in directory.glob(PLAN_GLOB):
            if tracked is not None and path.relative_to(root).as_posix() not in tracked:
                continue
            if path.is_file() and not is_plan_stub(path):
                seen[str(path)] = path
    return [seen[key] for key in sorted(seen)]


def agent_traps_path(root):
    # NOT under agent_root: TRAPS is branch-independent standing reference, not per-session working state, so it lives with the other human-facing docs.
    #
    # The merge it was waiting for has landed. Two corpora existed, ~90% apart: a 272-line gitignored file the hook actually READ, and a 631-line tracked file that reached nobody programmatically. 18 headings against 22, three shared. The machine briefed every session from the shorter, staler one -- and among the 15 entries only that file held was "A background agent goes idle
    # WITHOUT sending its report", which happened three times in the session that found it. Merged to 838 lines / 37 headings, nothing lost
    # from either side, and this now points at the corpus a human also reads.
    return pathlib.Path(root) / "docs" / "agent-reference" / "TRAPS.md"


def agent_session_dirs(root):
    """Every session directory under agent/, name-sorted, minus the reserved names. [] when the tree is absent (silent) or unreadable (named on stderr), never an exception: peer visibility is a courtesy to the reader and must never be able to fail a stop."""
    try:
        return sorted(
            (
                p
                for p in agent_root(root).iterdir()
                if p.is_dir() and p.name not in AGENT_RESERVED_DIRS
            ),
            key=lambda p: p.name,
        )
    except FileNotFoundError:
        return []
    except OSError as exc:
        wl_common.name_failure("wl_store.agent_session_dirs", exc, root)
        return []


def agent_peer_sections(root, session_id):
    """Every OTHER session's NEWEST section, one row per sibling directory.

    This is what peer visibility became when the shared document was split (2026-08-14). Before, every section sat in one file and a whole-file write could delete the lot; now each session owns a directory, and a peer's STATE.md is READ-ONLY to everyone else by construction. Losing sight of them was never the goal: a session that cannot see what its peers are doing duplicates their
    work, or edits under them.

    Each file is parsed against ITS OWN mtime, so an unstamped peer document ages by its own clock rather than by whoever wrote last -- the per-file version of the per-section fix that made the old shared document honest.

    DEDUPED BY OWNER. The normal `--state` write path always replaces its caller's own section in place, so a directory should carry exactly one; a directory found carrying more (a legacy-remap sitting beside a real one, or a historical document from before that replace-in-place guarantee) is not a second peer, it is the same peer's older self. Reporting both doubled the peer's row
    in the stop-hook note and in `--migrate --candidates`' context, so this keeps the newest by `ts` and drops the rest -- read-only, nothing on disk changes.
    """
    newest: dict[Any, Any] = {}
    for d in agent_session_dirs(root):
        if C.same_session(d.name, session_id):
            continue
        p = d / "STATE.md"
        try:
            text = p.read_text(encoding="utf-8", errors="replace")
            mtime = p.stat().st_mtime
        except OSError:
            continue
        for s in agent_state_parse(text, mtime):
            if C.same_session(s["owner"], session_id):
                continue
            # An unowned (legacy) section in a peer's directory is attributed to the DIRECTORY, which is now the authoritative owner: reporting it as `legacy` would hide which session a reader must not disturb.
            owner = d.name if s["owner"] == AGENT_STATE_LEGACY_OWNER else s["owner"]
            existing = newest.get(owner)
            if existing is None or s["ts"] > existing["ts"]:
                # New binding rather than rebinding the loop variable: ruff's PLW2901 objects because a reader scanning the loop cannot tell which `s` a later line means.
                newest[owner] = dict(s, owner=owner) if s["owner"] != owner else s
    return list(newest.values())


def agent_next_action(root, owner, limit=1500):
    """The '## Next action' section from agent/<owner>/STATE.md's NEWEST entry, or "". `find` rather than `rfind`: sections are prepended (newest first), the same convention `agent_state_parse` walks top-down for.

    Extracted from `_migrate_cli`'s move path so `--candidates` can offer the same signal BEFORE a prefix is named, not only after: a session that ticks every worklist item before dying still leaves this section behind, and until this existed `migrate_candidates()` had no way to see it.
    """
    try:
        text = (
            agent_session_dir(root, owner)
            .joinpath("STATE.md")
            .read_text(encoding="utf-8", errors="replace")
        )
    except FileNotFoundError:
        return ""
    except OSError as exc:
        wl_common.name_failure("wl_store.agent_next_action", exc, owner)
        return ""
    i = text.find("## Next action")
    if i < 0:
        return ""
    body = text[i + len("## Next action") :]
    j = body.find("\n## ")
    return (body[:j] if j >= 0 else body).strip()[:limit]


def agent_state_lock_path(worklist):
    # In TMPDIR beside the store, NOT under agent/: the notes tree stays free of machine artifacts, and the lock shares the store's lifetime.
    return worklist.with_suffix(".agentstate.lock")


def _agent_slot_suffix(me):
    """`.<session>` for the sidecar slots below, or '' when the caller names nobody. Sanitised, because a session id reaching here from the CLI is free text and a slash in a suffix is a path, not a name."""
    m = re.sub(r"[^A-Za-z0-9._-]", "_", str(me)) if me else ""
    return "." + m if m else ""


def agent_state_backup_path(worklist, me=""):
    """The ONE previous STATE.md, so a clobber is undoable.

    Last-write-wins within a session is deliberate (see worklist.py --state): a document whose contract is "rewrite every time" has no merge semantics. What was NOT deliberate is that the loss is permanent. Two live sessions shared one document once, and 84611aab replaced b9491d9c's 0-minute-old document TWICE; both bodies were gone for good, because the event log stores worklist
    item text and never STATE bodies, and the success line echoes only the first line back. One backup turns "sorry, rewrite it" into a `cp`. Same TMPDIR-beside-the-lock placement, for the same reason.

    SESSION-SCOPED since the tree split (2026-08-14). While every session wrote one shared document, a peer's backup held that whole document including my section, so a shared slot lost nothing. Once each session writes its own STATE.md, a shared slot means my peer's next write overwrites the only copy of MY replaced body.

    The slot used to carry the BRANCH too (review finding 3688784930/3688787780, when the document itself was per branch). The branch left the document's path on 2026-08-18, so it leaves the slot with it: a mirror keyed more finely than the thing it mirrors is not safer, it is fragmented. One STATE.md per session now has exactly one `.prev` beside it, and a session whose checkout
    changes branch mid-flight keeps the backup of the document it is actually writing.
    """
    return worklist.with_suffix(".agentstate.prev%s.md" % _agent_slot_suffix(me))


def agent_state_reaped_path(worklist, me=""):
    """APPEND-ONLY archive of sections reaped as dead. Same session-scoping rule as the backup slot beside it.

    Separate from `.prev` and strictly stronger, because the hazard is different. `.prev` covers one generation of a document a session CHOSE to replace; reaping deletes a section NOBODY chose to delete, so it appends instead of overwriting. One append per dead session, which is small enough that unbounded growth is the right trade against ever losing the last words of a session
    that died mid-campaign.
    """
    return worklist.with_suffix(".agentstate.reaped%s.md" % _agent_slot_suffix(me))


# The ceiling on how many TRAPS.md titles a per-stop prompt carries.
#
# THE OLD VALUE WAS 40, AND THE FILE REACHED EXACTLY 40 ON 2026-08-23. That is not a near miss: the 41st entry would have been invisible, and the truncation is SILENT -- no warning, no marker, the list simply ends. Worse, the walk is top-down, so it kept the OLDEST titles and dropped the NEWEST, which is backwards for a corpus that is append-only and whose newest entries are the
# ones the current wave just paid for.
#
# If this cap ever bites for real, the decision is already made and does not need re-litigating: keep the TAIL, not the head, with the sentinel element first so the reader knows something was dropped. Silent truncation of any kind is what made 40 a defect rather than a limit.
TRAP_HEADING_CAP = 120


def trap_headings(root):
    """The `## ` heading texts of TRAPS.md, in file order. [] when absent or unreadable, never an exception.

    ONLY `##`, never `###`, never body lines: the judge gets TITLES of hard-won facts, one line each, because the file is designed to grow forever and feeding it whole to a per-stop model call would turn an intentionally-growing file into a per-stop cost multiplier. `TRAP_HEADING_CAP` is that ceiling, and when it bites the list gains ONE synthetic final element naming how many were
    dropped -- both consumers join with `" - " + h` (`wl_checks.py`, `wl_judge.py`), so a synthetic element needs no call-site change.

    The cap was 40 and the file REACHED 40 on 2026-08-23 -- one entry from silent truncation that would have kept the OLDEST titles and dropped the NEWEST. The history and the keep-the-TAIL decision for the next time it bites are recorded on `TRAP_HEADING_CAP` directly above, so neither gets re-litigated from scratch.

    Headings inside FENCED CODE BLOCKS are examples, not entries; see `trap_entries`, which this now delegates to."""
    entries = trap_entries(root)
    out = [e["title"][:120] for e in entries[:TRAP_HEADING_CAP]]
    remaining = len(entries) - len(out)
    if remaining > 0:
        out.append(
            "(+%d further entries not shown; read docs/agent-reference/TRAPS.md in full)"
            % remaining
        )
    return out


# Only entries the machine is NOT already watching reach a model prompt, so the corpus can grow mechanized entries for free. TRAP_PROMPT_CAP is belt and braces against a pathological corpus, never the mechanism; it overflows LOUDLY
# for the same reason TRAP_HEADING_CAP does.
TRAP_PROMPT_CAP = 60

TRAILER_KEYS = ("Trap-Id:", "Enforced-By:", "Residue:")


def trap_entries(root):
    """Every `## ` entry of TRAPS.md as {line, title, id, enforced, residue}.

    FENCED CODE BLOCKS ARE NOT ENTRIES, and the bare `startswith("## ")` this replaces could not tell the difference. Latent while no trap body contained a fenced `## ` line; ACTIVATED by the registry, because once check:ci-trap-registry requires a Trap-Id per entry, a `## ` inside a fenced markdown example becomes a phantom entry with no id and the gate reds on a document that is
    correct. A trap body carrying a markdown example is ordinary, and this file's own header now carries fenced examples.

    The trailer is read only from the block between the heading and the first blank line, so a body paragraph that opens with "Residue:" stays body.

    [] when absent or unreadable, never an exception: the corpus is reference material, and a stop must not die because a doc moved.
    """
    try:
        text = agent_traps_path(root).read_text(encoding="utf-8", errors="replace")
    except FileNotFoundError:
        return []
    except OSError as exc:
        wl_common.name_failure("wl_store.trap_entries", exc, "TRAPS.md")
        return []
    entries = []
    fence = ""
    in_trailer = False
    for n, line in enumerate(text.splitlines(), 1):
        stripped = line.lstrip(" \t")
        if stripped.startswith(("```", "~~~")):
            char = stripped[0]
            if not fence:
                fence = char
            elif fence == char:
                fence = ""
            continue
        if fence:
            continue
        if line.startswith("## ") and not line.startswith("### "):
            entries.append(
                {"line": n, "title": line[3:].strip(), "id": "", "enforced": "", "residue": ""}
            )
            in_trailer = True
            continue
        if in_trailer:
            if not line.strip():
                in_trailer = False
                continue
            for key, field in zip(TRAILER_KEYS, ("id", "enforced", "residue"), strict=True):
                if line.startswith(key):
                    entries[-1][field] = line[len(key) :].strip()
                    break
            else:
                in_trailer = False
    return entries


def trap_prompt_lines(root):
    """The trap lines a MODEL still needs, and only those.

    A trap whose Enforced-By names live instruments is watched by something that fires whether or not anyone reads, so it leaves the prompt permanently: it is the gate's business now, not the judge's. What is left is the residue, rendered as the residue SENTENCE rather than the title, because the sentence is the part no instrument reaches and the title is just its name.

    Growth in the mechanized population therefore costs no prompt, and growth in the residue is exactly the thing that should cost attention. An entry with no trailer at all is UNCLASSIFIED, not clean, so it stays in the prompt as its title: unknown is never folded into fine.
    """
    out = []
    entries = trap_entries(root)
    for e in entries:
        if e["residue"]:
            out.append(e["residue"])
        elif not e["enforced"]:
            out.append(e["title"][:120])
    kept = out[:TRAP_PROMPT_CAP]
    if len(out) > len(kept):
        kept.append(
            "(+%d further residue entries not shown; read docs/agent-reference/TRAPS.md in full)"
            % (len(out) - len(kept))
        )
    return kept


def intents_path(worklist):
    return worklist.with_suffix(".intents")


# An intent is a statement of PLAN, never evidence of work. The ceiling exists because an intent that outlives its own horizon while the checks it covered are still outstanding must become a violation rather than a mute button.
INTENT_MAX_CHARS = 240
INTENT_DEFAULT_MIN = int(os.environ.get("WORKLIST_INTENT_DEFAULT_MIN", "45"))
INTENT_MAX_MIN = int(os.environ.get("WORKLIST_INTENT_MAX_MIN", "120"))


def record_intent(worklist, me, text, covers, minutes):
    """Append one intent. A SIDECAR, never the event log.

    The event log is folded by `compact` down to the minimal item-reproducing set, so a novel event kind there would be silently destroyed.
    """
    _append_lines(
        intents_path(worklist),
        str(intents_path(worklist)) + ".lock",
        [
            {
                "at": C.stamp_now(),
                "by": (me or "")[:8],
                "text": (text or "")[:INTENT_MAX_CHARS],
                "covers": sorted({c for c in (covers or []) if c})[:12],
                "min": max(1, min(int(minutes or INTENT_DEFAULT_MIN), INTENT_MAX_MIN)),
            }
        ],
    )


def live_intent(worklist, session_id, now=None):
    """(intent_or_None, expired_or_None) for THIS session.

    Returns the newest unexpired intent, and separately the newest EXPIRED one whose horizon has passed -- the caller turns that second value into a violation, which is what stops `--intent` becoming a way to go quiet indefinitely.
    """
    p = intents_path(worklist)
    if not p.exists():
        return None, None
    now = now or C.utcnow()
    live, expired = None, None
    try:
        rows = p.read_text(encoding="utf-8", errors="replace").splitlines()
    except FileNotFoundError:
        return None, None
    except OSError as exc:
        wl_common.name_failure("wl_store.live_intent", exc, p.name)
        return None, None
    for line in rows:
        try:
            rec = json.loads(line)
        except ValueError:
            continue
        if not C.same_session(str(rec.get("by") or ""), session_id):
            continue
        when = C.parse_stamp(str(rec.get("at") or ""))
        if when is None:
            continue
        age_min = (now - when).total_seconds() / 60.0
        if age_min <= float(rec.get("min") or INTENT_DEFAULT_MIN):
            live = rec
        else:
            expired = rec

    return live, expired


# ---- per-session state doc --------------------------------------------------


# ONE STATE WRITE PER STOP (agent/plans/PLAN-tooling-speed.md D1). A Stop run saved this doc up to 19 times. Inside a batch, save_state serializes the doc at once (so a later mutation the caller did not save is not written) and keeps the text in memory; load_state reads the pending text first; the batch's end writes each pending doc once. A batch is either the
# `state_batch()` context (its exit flushes on success and on an exception alike), or the whole of a Stop process (worklist.py running with `_RUN["stop"]` set), which flushes from atexit: after the final emit's sys.exit and after an uncaught exception. A process killed by a signal loses that stop's state writes, which load_state's contract already absorbs: a missing key
# is first sight, never an obligation passed. WORKLIST_READ_MEMO=off writes at once, as before.
_PENDING_STATE: dict[str, str] = {}
_STATE_BATCH = {"depth": 0, "atexit": False}
STATE_FLUSHES = {"n": 0}


def _stop_process():
    """True when this process is worklist.py running a Stop (its `_RUN["stop"]` flag), the one process shape that batches without asking."""
    run = getattr(sys.modules.get("__main__"), "_RUN", None)
    return isinstance(run, dict) and bool(run.get("stop"))


def _state_deferred():
    if not C.read_memo_on():
        return False
    if _STATE_BATCH["depth"] > 0:
        return True
    if _stop_process():
        if not _STATE_BATCH["atexit"]:
            import atexit

            atexit.register(flush_state)
            _STATE_BATCH["atexit"] = True
        return True
    return False


def _write_state_text(p, text):
    """tempfile + os.replace: single writer (per-session), atomic on crash."""
    try:
        fd, tmp = tempfile.mkstemp(dir=str(p.parent), prefix=p.name)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(tmp, p)
    except OSError:
        pass


def flush_state():
    """Write every pending state doc once. A second call with nothing pending writes nothing."""
    if not _PENDING_STATE:
        return
    pending = dict(_PENDING_STATE)
    _PENDING_STATE.clear()
    for path, text in pending.items():
        _write_state_text(pathlib.Path(path), text)
    STATE_FLUSHES["n"] += 1


@contextlib.contextmanager
def state_batch():
    """Collect save_state writes and flush them once when the outermost batch ends, whether it ends normally or by an exception."""
    _STATE_BATCH["depth"] += 1
    try:
        yield
    finally:
        _STATE_BATCH["depth"] -= 1
        if _STATE_BATCH["depth"] == 0:
            flush_state()


def load_state(worklist, session_id):
    """The v10 per-session doc. A corrupt or missing doc is the empty default (corrupt or unreadable is named once on stderr, missing is silent): every consumer treats absent keys as first sight, which can delay a nudge by one stop but can never fail open on an obligation check."""
    p = state_path(worklist, session_id)
    try:
        pending = _PENDING_STATE.get(str(p))
        d = json.loads(pending if pending is not None else p.read_text(encoding="utf-8"))
        return d if isinstance(d, dict) else {}
    except FileNotFoundError:
        return {}
    except (OSError, ValueError) as exc:
        wl_common.name_failure("wl_store.load_state", exc, p.name)
        return {}


def save_state(worklist, session_id, doc):
    """Write the doc, or hold it for the batch's one flush (see ONE STATE WRITE PER STOP)."""
    p = state_path(worklist, session_id)
    text = json.dumps(doc, indent=1)
    if _state_deferred():
        _PENDING_STATE[str(p)] = text
        return
    _PENDING_STATE.pop(str(p), None)
    _write_state_text(p, text)


# ---- the event log ----------------------------------------------------------


_JSONL_APPEND_REL = (".ci", "rediacc_ci", "core", "jsonl_append.py")
_JSONL_APPEND: dict[str, Any] = {}  # the per-process module cache, under the key "mod"


def _jsonl_append():
    """`rediacc_ci.core.jsonl_append`, loaded BY FILE (a hook takes no `.ci` sys.path hop; test_canonical_sys_path_hop.py freezes them), once per process.

    Looked for above this file first; then above the live `.claude/rediacc_hooks` a last-known-good snapshot links in (wl_lkg.snapshot); then above the working directory, because several suites copy this directory into a temp root (test_wl_lkg, test_wl_roster) while the process still runs from the checkout. None found is a loud refusal, never a silent dropped write.
    """
    if "mod" in _JSONL_APPEND:
        return _JSONL_APPEND["mod"]
    import importlib.util

    here = pathlib.Path(__file__).resolve()
    linked = pathlib.Path(__file__).absolute().parents[2] / "rediacc_hooks"
    cwd = pathlib.Path.cwd().resolve()
    starts = [*here.parents]
    if linked.is_dir():
        starts += [*linked.resolve().parents]
    starts += [cwd, *cwd.parents]
    for base in starts:
        cand = base.joinpath(*_JSONL_APPEND_REL)
        if cand.is_file():
            spec = importlib.util.spec_from_file_location("rediacc_jsonl_append", cand)
            if spec is not None and spec.loader is not None:
                mod = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(mod)
                _JSONL_APPEND["mod"] = mod
                return mod
    raise RuntimeError(
        "worklist WRITES need %s, which is not above %s, its linked .claude/rediacc_hooks, or the working directory %s"
        % ("/".join(_JSONL_APPEND_REL), here, cwd)
    )


def _append_lines(path, lock_path, payloads):
    """Append JSONL lines under a blocking flock, healing a torn tail first.

    The one implementation is `rediacc_ci.core.jsonl_append.append_lines` (one os.write per batch; a last byte that is not a newline gets one prepended, so a torn fragment stays its own unparseable line). `_flock` is passed so a lockless platform still gets the worklist's own refusal.
    """
    _jsonl_append().append_lines(path, lock_path, _redact_payloads(payloads), lock=_flock)


# --------------------------------------------------------------------------- THE TRACKED STORE. agent/worklist/<writer8>.jsonl, one append-only file per WRITER identity, committed like every other artifact under agent/.
#
# WHY IT LEFT TMPDIR. The log held the only record of what a session still owed,
# and TMPDIR does not survive a machine. The operator switches machines mid-wave;
# on the new one every open item, every deferral and every lease simply did not exist. Moving it into git is what makes `git pull` carry the work.
#
# WHY PER WRITER AND NOT ONE FILE. Both sides of a merge append at EOF, so a single shared file conflicts on every concurrent append from two branches. A session id exists in exactly one harness process, so a per-writer file has exactly one appender and two machines produce disjoint paths that git merges without ever consulting content. When a conflict does happen (the same writer
# on two machines, or a compaction), the resolution is UNION -- keep both sides, drop the markers -- because the reader sorts by timestamp before folding, so the union of two histories is a valid history. That property is the whole design; do not "optimise" the sort away.
#
# ONLY THE LOG MOVED. Every sidecar named in this module's docstring is per-machine runtime state (locks, caches, transcripts, briefs, .lastevent) and stays in TMPDIR. The lock is still the TMPDIR one: one machine, N sessions, one flock, which is exactly the scope a lock can cover.
STORE_DIR_NAME = "worklist"


def dead_hours():
    """WORKLIST_DEAD_HOURS as a positive number of hours, 24 when unset, not a number, or zero or below: a typo in the variable must not raise on every Stop, and a value of 0 would make every idle, remote or unknown writer qualify as finished at once."""
    try:
        hours = float(os.environ.get("WORKLIST_DEAD_HOURS", "24"))
    except ValueError:
        return 24.0
    return hours if hours > 0 else 24.0


def store_dir(root=None):
    """The tracked event-log directory. $WORKLIST_STORE_DIR overrides it, which is what lets a test fixture point the store somewhere disposable."""
    override = os.environ.get("WORKLIST_STORE_DIR")
    if override:
        return pathlib.Path(override)
    if root is None:
        root = C.project_root(C.project_start())
    return agent_root(root) / STORE_DIR_NAME


def writer_path(writer, root=None):
    return store_dir(root) / ("%s.jsonl" % agent_session_slug(writer))


# --------------------------------------------------------------------------- THE CHECKOUT JOURNAL. <git-dir>/rediacc-worklist-journal/<name>.jsonl, an UNTRACKED twin of every tracked store file, appended with the same bytes on every write.
#
# WHY IT EXISTS, measured 2026-10-20 (worklist #8e513af2). The tracked store is a file in the working tree, so `git switch main` swapped in main's stale committed copy: the Stop hook listed items as open that had been ticked hours earlier on 1020-1, and any verb run there appended to the wrong history. Committed state is a SNAPSHOT that moves with HEAD; the history this
# checkout wrote must not.
#
# THE READ IS A UNION. Every tracked file is read as before, then each journal line that no tracked file carries byte-for-byte is added. Both copies come from one dict through one encoder, so the line text IS the event identity: a branch switch can neither hide an event this checkout wrote nor double one. The journal is never compacted: compaction writes a snapshot whose
# events sort before the raw events they summarise (no `ns`, file order), so snapshot + raw history folds to the same state, whereas snapshot + a stale branch's partial history would not.
#
# PER CHECKOUT, `--git-dir` and not `--git-common-dir`: each worktree is its own working tree and its own branch, and the defect is a branch switch inside one of them. DISABLED under $WORKLIST_STORE_DIR, which points the store at a fixture or at another tree (retired_terms --root); a journal there would be this checkout's, not that store's. CI checkouts have no journal
# and read exactly the committed files, which is what a commit-range judgement wants.
JOURNAL_DIR_NAME = "rediacc-worklist-journal"
_GITDIR_CACHE: dict[str, pathlib.Path | None] = {}


def _git_dir(root):
    """The checkout's git dir, read from `.git` without a subprocess (a worktree's `.git` is a `gitdir:` file). None when there is none."""
    key = str(root)
    if key not in _GITDIR_CACHE:
        found = None
        dotgit = pathlib.Path(root) / ".git"
        with contextlib.suppress(OSError):
            if dotgit.is_dir():
                found = dotgit
            elif dotgit.is_file():
                m = re.match(r"gitdir:\s*(.+)", dotgit.read_text(encoding="utf-8").strip())
                if m:
                    cand = pathlib.Path(m.group(1).strip())
                    if not cand.is_absolute():
                        cand = pathlib.Path(root) / cand
                    if cand.is_dir():
                        found = cand.resolve()
        _GITDIR_CACHE[key] = found
    return _GITDIR_CACHE[key]


def journal_dir(root=None):
    """This checkout's journal directory, or None (no git dir, or the store is overridden)."""
    if os.environ.get("WORKLIST_STORE_DIR"):
        return None
    if root is None:
        root = C.project_root(C.project_start())
    gd = _git_dir(root)
    return gd / JOURNAL_DIR_NAME if gd is not None else None


# THE STOP-HOOK LEDGERS' HOME (agent/plans/PLAN-stop-hook-retro-20261117.md R20261117.8). The block log, the judge log, the admissions log and the tick-refusal log used to sit beside the worklist under $TMPDIR/claude-worklist, which a reboot or a tmp sweep empties: a retro window that spans one then counts nothing. They live in <git-common-dir>/rediacc-worklist/ now, shared by every tree of the repository and untracked; the file NAME is unchanged, so a reader that globs for `*.blocklog-*.jsonl` still finds it. DISABLED under $WORKLIST_STORE_DIR for the reason the journal is (a fixture or another tree's store has no business writing into this checkout's git dir), and where there is no git dir; the ledger then stays beside the worklist as before.
LEDGER_DIR_NAME = "rediacc-worklist"


def ledger_dir(root=None):
    """The ledger directory (`<git-common-dir>/rediacc-worklist`), or None when there is no git dir or the store is overridden. Not created here."""
    if os.environ.get("WORKLIST_STORE_DIR"):
        return None
    if root is None:
        root = C.project_root(C.project_start())
    dirs = C._git_dirs(pathlib.Path(root))
    return dirs[1] / LEDGER_DIR_NAME if dirs is not None else None


def ledger_path(legacy, root=None):
    """Where a ledger is WRITTEN: `legacy` (its old path beside the worklist) moved into the ledger directory, same file name; `legacy` itself when there is no ledger directory. The directory is not made here: a writer makes its file's parent (`ledger_open`)."""
    legacy = pathlib.Path(legacy)
    d = ledger_dir(root)
    return legacy if d is None else d / legacy.name


def ledger_paths(legacy, root=None):
    """Every path a ledger may be READ from: the old path beside the worklist, then the ledger directory's, when the two differ."""
    legacy = pathlib.Path(legacy)
    d = ledger_dir(root)
    new = d / legacy.name if d is not None else legacy
    return [legacy] if new == legacy else [legacy, new]


def journal_twin(path, root=None):
    """The journal file mirroring tracked store file `path`, or None when `path` is not in the store or there is no journal."""
    jd = journal_dir(root)
    if jd is None:
        return None
    try:
        if pathlib.Path(path).parent.resolve() != store_dir(root).resolve():
            return None
    except OSError:
        return None
    return jd / pathlib.Path(path).name


def _journal_append(path, payloads, root=None):
    """Mirror an append to `path` into its journal twin. Best effort: the tracked write is the verb's contract, and a journal that cannot be written leaves exactly the pre-journal behaviour."""
    twin = journal_twin(path, root)
    if twin is None:
        return
    # Redacted here too, in place and idempotently: the twin is a tracked file, so its own door does not lean on each caller having redacted the same list first.
    payloads = _redact_payloads(payloads)
    with contextlib.suppress(OSError):
        twin.parent.mkdir(parents=True, exist_ok=True)
        _jsonl_append().append_lines(twin, twin.parent / ".lock", payloads, lock=_flock)


def append_store_lines(path, lock_path, payloads, root=None):
    """Append JSONL to a tracked store file AND its journal twin. The one write path for any sidecar living in store_dir (epics.jsonl)."""
    payloads = _redact_payloads(payloads)
    _append_lines(path, lock_path, payloads)
    _journal_append(path, payloads, root)


def _read_text(path):
    try:
        return pathlib.Path(path).read_text(encoding="utf-8", errors="replace")
    except FileNotFoundError:
        return None
    except OSError as exc:
        wl_common.name_failure("wl_store._read_text", exc, path)
        return None


def store_file_text(path, root=None):
    """One store file's lines, unioned with its journal twin's lines the tracked copy lacks (appended after, in journal order)."""
    text = _read_text(path) or ""
    twin = journal_twin(path, root)
    extra = _read_text(twin) if twin is not None else None
    if not extra:
        return text
    have = set(text.splitlines())
    more = [ln for ln in extra.splitlines() if ln.strip() and ln not in have]
    if not more:
        return text
    return text + ("" if not text or text.endswith("\n") else "\n") + "\n".join(more) + "\n"


def _store_texts(root=None):
    """Texts of every tracked store file, then ONE text of the journal lines no tracked file carries. Tracked first, so on a tie in (at, ns) a journal event sorts after its snapshot."""
    seen = set()
    texts = []
    with contextlib.suppress(OSError):
        for f in sorted(store_dir(root).glob("*.jsonl")):
            text = _read_text(f)
            if text is None:
                continue
            texts.append(text)
            seen.update(text.splitlines())
    jd = journal_dir(root)
    if jd is not None:
        more = []
        with contextlib.suppress(OSError):
            for f in sorted(jd.glob("*.jsonl")):
                for ln in (_read_text(f) or "").splitlines():
                    if ln.strip() and ln not in seen:
                        seen.add(ln)
                        more.append(ln)
        if more:
            texts.append("\n".join(more))
    return texts


# Writer names that are not session identities. They get their own file rather than being forced onto whichever session happened to trigger them, so a machine-level write never lands in a person's file.
_NON_SESSION_WRITERS = frozenset({"compact", "unknown", "md", "import"})


def identity_activity(worklist, root=None):
    """{prefix: (n_events, first_at)} for every SESSION identity this store
    carries, counted from the writer (`by`) AND the owner (`o`).

    WHY BOTH FIELDS, and it was measured on the operator's own store on 2026-09-04 rather than imagined. compact() re-emits the entire fold through
    snapshot_events(by="compact"), so a compaction ERASES the writer of every
    historical event while preserving its owner. Both readers of "which identities does this store know about" -- the phantom backstop in wl_checks.phantom_identities and the age gate in --reassign -- scanned `by` alone. After any compaction they therefore saw NO identities at all, while the code that actually moves the work, three lines below the age gate, selects on `owner`.

    That disagreement is not academic. Three fixture items reached the live store owned by prefixes that had never written under their own name, and the result was an item unreachable through every sanctioned verb at once: --tick refused it ("owned by deadpeer; never tick another session's tracking"), and --reassign, the designated repair verb, refused the same item as "has written
    no events at all". Counting an identity's OWNED events as its own is what makes the derivation agree with the selection it exists to serve.

    ONE SET OF NON-SESSION NAMES, shared with _writer_for. wl_checks kept its own copy that omitted "import", so an imported store could surface the importer as a phantom identity; two spellings of "this name is not a person" is the same drift in miniature.
    """
    counts, first_at = {}, {}
    for ev in _read_events(worklist, root):
        at = str(ev.get("at") or "")
        # A SET PER EVENT: `by` and `o` are usually the same prefix, and counting such an event twice would inflate the event count the backstop reports to the operator.
        for who in {str(ev.get("by") or ""), str(ev.get("o") or "")}:
            if not who or who in _NON_SESSION_WRITERS or not C.PREFIX_RE.match(who):
                continue
            counts[who] = counts.get(who, 0) + 1
            if who not in first_at or (at and at < first_at[who]):
                first_at[who] = at
    return {k: (n, first_at.get(k, "")) for k, n in counts.items()}


def _writer_for(payloads, explicit=None):
    if explicit:
        return agent_session_slug(explicit)
    for ev in payloads:
        by = str((ev or {}).get("by") or "")
        if by and by not in _NON_SESSION_WRITERS and C.PREFIX_RE.match(by):
            return agent_session_slug(by)
    me = C.resolve_session_id()
    return agent_session_slug(me[:8]) if me else "_shared"


def own_tree(root):
    """The checkout this session runs in, when `root` is the store root it maps to; else `root`.

    The landing tree answers C.project_root with the main checkout (shared store, STATE.md, sidecars), whose HEAD is the development branch. A read of "the branch this session is on" starts here instead, so a landing session reads its own tree's branch. With no landing record the two roots agree and the answer is `root`.
    """
    try:
        own = C.checkout_root(C.project_start())
        same = os.path.realpath(str(C.project_root(own))) == os.path.realpath(str(root))
    except (OSError, ValueError, RuntimeError):
        return root
    return own if same else root


_BRANCH_CACHE = {}


def _branch_of(root):
    """Cached: git_branch shells out, and this runs on every append. git_branch already answers "" for a detached HEAD or a git that cannot run, so nothing is caught here: anything else it raises is a defect to see."""
    root = own_tree(root)
    key = str(root)
    if key not in _BRANCH_CACHE:
        _BRANCH_CACHE[key] = C.git_branch(root) or ""
    return _BRANCH_CACHE[key]


_HOST_CACHE = {}


def host_hash():
    """A HASH of the hostname, never the hostname. This file is tracked and public; which machine an event came from is needed to tell "this box" from "another box", and the name itself is not."""
    if "h" not in _HOST_CACHE:
        try:
            _HOST_CACHE["h"] = hashlib.sha1(
                socket.gethostname().encode("utf-8", "replace")
            ).hexdigest()[:8]
        except Exception:
            _HOST_CACHE["h"] = "unknown0"
    return _HOST_CACHE["h"]


def append_events(worklist, payloads, writer=None, root=None):
    if not payloads:
        return
    if root is None:
        root = C.project_root(C.project_start())
    br = _branch_of(root)
    hh = host_hash()
    # Redacted BEFORE either write, so the tracked file and its journal twin carry the same clean bytes.
    payloads = _redact_payloads(payloads)
    for ev in payloads:
        if isinstance(ev, dict):
            ev.setdefault("h", hh)
            if br:
                ev.setdefault("br", br)
            # A SUB-SECOND SEQUENCE, because `at` has second resolution and the sort below would otherwise break ties by FILENAME. Measured: the stop-gate judge reopens an item and the session ticks it in the same second; the reopen is written by writer `judge` and the tick by the session, so sorting on `at` alone put judge.jsonl last and the reopen won -- the item stayed open and
            # an allowed stop became a block. Events written before this field sort as 0, which keeps their existing (stable, file-order) behaviour.
            ev.setdefault("ns", time.time_ns())
    target = writer_path(_writer_for(payloads, writer), root)
    with contextlib.suppress(OSError):
        target.parent.mkdir(parents=True, exist_ok=True)
    _append_lines(target, events_lock_path(worklist), payloads)
    _journal_append(target, payloads, root)


def event_order(ev):
    """The (stamp, ns) sort key of one event. A non-numeric or infinite `ns` in a store file sorts as 0 rather than raising."""
    try:
        ns = int(ev.get("ns") or 0)
    except (TypeError, ValueError, OverflowError):
        ns = 0
    return (str(ev.get("at") or ""), ns)


def _parse_events(text):
    out = []
    for line in text.splitlines():
        try:
            ev = json.loads(line)
        except ValueError:
            continue  # torn tail, or a conflict marker: skipped by contract
        if isinstance(ev, dict):
            out.append(ev)
    return out


def _read_events(worklist, root=None):
    """Every tracked writer file, PLUS the legacy TMPDIR log while it exists, folded in timestamp order.

    THE LEGACY UNION IS WHAT MAKES THE MOVE GAP-FREE. Until `--import-tmp` has run on this host, the old log still holds open items; reading both means no item stops blocking merely because the code changed under it. The writer never appends to the legacy file again, so the two cannot diverge.

    THE SORT IS LOAD-BEARING. File name order is not time order, and after a merge one file can hold events older than another's first line. Sorting by the stamp (which is `%Y-%m-%dT%H:%M:%SZ`, so lexical order is chronological) is what makes a union of histories fold to the same state as one history.
    """
    key = _events_sig(worklist, root) if C.read_memo_on() else None
    if key is not None and key in _EVENTS_MEMO:
        EVENTS_MEMO_STATS["hit"] += 1
        return list(_EVENTS_MEMO[key])
    out = _read_events_uncached(worklist, root)
    EVENTS_MEMO_STATS["miss"] += 1
    if key is not None:
        if len(_EVENTS_MEMO) >= 4:
            _EVENTS_MEMO.clear()
        _EVENTS_MEMO[key] = out
        return list(out)
    return out


# ---- ONE EVENT-LOG READ PER STOP (agent/plans/PLAN-tooling-speed.md D1) ------
#
# The Stop run re-read and re-folded the store about ten times (run_stop, wl_roster, wl_planqueue, wl_schedred, wl_prreview, wl_retro), 9 MB each time. The parsed events and the Fold are memoized per process, keyed on the (path, mtime_ns, size) of every file the read touches: each tracked store file, each journal file and the legacy log. Any append moves a size, so a
# write between two loads is re-read (the control in test_wl_stop_speed_reads.py). A stat that races a write stores newer bytes under the older key, which costs one extra read on the next call and can never serve a stale world. WORKLIST_READ_MEMO=off turns both memos off.
EVENTS_MEMO_STATS = {"hit": 0, "miss": 0}
READ_MEMO_STATS = {"hit": 0, "miss": 0}
_EVENTS_MEMO: dict[tuple, list] = {}
_FOLD_MEMO: dict[tuple, Any] = {}


def clear_read_memo():
    _EVENTS_MEMO.clear()
    _FOLD_MEMO.clear()
    EVENTS_MEMO_STATS.update(hit=0, miss=0)
    READ_MEMO_STATS.update(hit=0, miss=0)
    STATE_FLUSHES["n"] = 0


def _file_sig(path):
    try:
        st = os.stat(path)
    except OSError:
        return (str(path), None, None)
    return (str(path), st.st_mtime_ns, st.st_size)


def _events_sig(worklist, root=None):
    """The memo key of one store read: every file _read_events would open, with its mtime and size."""
    sigs: list[tuple] = []
    sd = store_dir(root)
    with contextlib.suppress(OSError):
        sigs.extend(_file_sig(f) for f in sorted(sd.glob("*.jsonl")))
    jd = journal_dir(root)
    if jd is not None:
        with contextlib.suppress(OSError):
            sigs.extend(_file_sig(f) for f in sorted(jd.glob("*.jsonl")))
    sigs.append(_file_sig(events_path(worklist)))
    return (str(sd), str(jd), tuple(sigs))


def _copy_value(v):
    if isinstance(v, dict):
        return dict(v)
    if isinstance(v, list):
        return list(v)
    return v


def _copy_fold(fold):
    """A Fold no caller shares: its item dicts, their nested dicts and lists, the lineage and the statuses are fresh containers (the strings inside are immutable)."""
    return Fold(
        [{k: _copy_value(v) for k, v in r.items()} for r in fold.items],
        fold.md_hash,
        [dict(e) for e in fold.lineage],
        statuses={k: _copy_value(v) for k, v in fold.statuses.items()},
        retired=[{k: _copy_value(v) for k, v in r.items()} for r in getattr(fold, "retired", ())],
    )


def _read_events_uncached(worklist, root=None):
    out = []
    # Tracked files, then the checkout journal's lines they lack (see THE CHECKOUT JOURNAL).
    for text in _store_texts(root):
        out.extend(_parse_events(text))
    legacy = events_path(worklist)
    if legacy.exists():
        with contextlib.suppress(OSError):
            out.extend(_parse_events(legacy.read_text(encoding="utf-8", errors="replace")))
    # (at, ns): the stamp orders across machines and the nanosecond counter orders within a second on this one. A missing ns sorts first inside its second, which is where an older event belongs.
    out.sort(key=event_order)
    return out


def item_key(owner, text):
    """Identity of a markdown line: owner + text, EXCLUDING the state byte, so an in-place tick keeps its stamps while a text edit resets them."""
    return hashlib.sha1(
        ("%s|%s" % (owner or "", text.strip())).encode("utf-8", "replace")
    ).hexdigest()[:12]


def new_item_id(text):
    return hashlib.sha1(
        ("%d|%d|%s" % (time.time_ns(), os.getpid(), text)).encode("utf-8", "replace")
    ).hexdigest()[:8]


def parse_md_items(md_bytes):
    """{key: {"s","o","t"}} from the markdown. `[~]` lines are absent by
    definition (tombstones read as deletions), and later duplicates of one (owner, text) pair collapse onto the same key, last state wins."""
    out = {}
    for raw in md_bytes.split(b"\n"):
        try:
            line = raw.decode("utf-8")
        except UnicodeDecodeError:
            continue
        m = C.ITEM_ANY.match(line)
        if not m:
            continue
        state = m.group("state")
        if state == "~":
            continue
        owner = m.group("owner")
        text = line[m.end() :].strip()
        out[item_key(owner, text)] = {"s": state, "o": owner, "t": text}
    return out


def _stale_until(text, until):
    """`text` with every `until:<stamp>Z` it quotes renamed `was-until=` when the item holds a structured lease `until`.

    THE STRUCTURED LEASE WINS. `wl_core.lease_state` regexes the first `until:` token of the whole line, so a note that quoted an old one ("the hook shows until:...T10:29Z") sat ahead of the real, later token and kept a renewed item reported as an expired lease (2026-12-08, #5fd145bb)."""
    if not until:
        return text
    return C.LEASE.sub(lambda m: m.group(0).replace("until:", "was-until=", 1), text)


def _render_line(rec):
    """The legacy one-line shape, so every consumer that greps or regexes worklist lines (the battery, the suite's needles, the reggate token scan) keeps working against fold output byte-for-byte for md-origin items."""
    tag = "(%s) " % rec["owner"] if rec["owner"] else ""
    text = _stale_until(rec["text"], rec.get("until"))
    line = "- [%s] %s%s" % (rec["state"], tag, text)
    if rec.get("until") and not C.LEASE.search(text):
        line += " until:%s" % rec["until"]
    if rec.get("worker") and "worker:" not in rec["text"]:
        line += " worker:%s" % rec["worker"]
    return line


def _blocked_suffix(rec, note):
    """The "BLOCKED_BY #<ids>: <reason>" segment for an item whose blocking note was overwritten, one group per distinct reason so a later blocker never inherits an earlier one's note; "" when nothing needs showing."""
    refs = LH.blocked_by(rec.get("text", ""))
    if not refs:
        return ""
    per_ref = rec.get("blocked_notes") or {}
    fallback = str(rec.get("blocked_note", "")).strip()
    groups: dict[str, list[str]] = {}
    for ref in refs:
        why = str(per_ref.get(ref) or fallback).strip()
        if why and why != note:
            groups.setdefault(why, []).append(ref)
    return "".join(
        "  BLOCKED_BY #%s: %s" % (",#".join(rs), why[:120]) for why, rs in groups.items()
    )


def brief_text(rec, cap=None):
    """basetext + LATEST note + the blocking reason when it differs -- the v14 display identity.

    rec['text'] accumulates every state/lease note forever; one live item reached ~20 concatenated update lines and every block that mentioned it printed them all. Logic (DEFAULT_TOKEN scans, lease_state, the reggate token scan) still reads the FULL line; only human-facing rendering goes through here. Items folded before v14 have no basetext, so the fallback splits at the first
    double space, which is exactly the join the accumulator uses. An in-flight item whose blocking note was overwritten by a later update appends a `BLOCKED_BY #<ids>: <reason>` segment, one per distinct reason. With a cap, the blocked segment counts against it (cut to a third of the cap, floor division, at most), so the whole line is never longer than the cap, and base and note split the rest roughly in half so the newest information survives truncation."""
    base = (rec.get("basetext") or "").strip()
    if not base:
        base = str(rec.get("text", "")).strip().split("  ", 1)[0]
    note = str(rec.get("lastnote", "")).strip()
    # An in-flight item whose blocking note was overwritten by a later update still shows why it waits.
    blocked = _blocked_suffix(rec, note)
    if cap and blocked:
        blocked = blocked[: cap // 3]
    room = max(cap - len(blocked), 0) if cap else 0
    if not note or note == base or note in base:
        return (base[:room] if cap else base) + blocked
    if cap:
        sep = " ... LATEST: "
        if room <= len(sep) + 2:
            return base[:room] + blocked
        half = (room - len(sep)) // 2
        return "%s%s%s%s" % (base[:half], sep, note[:half], blocked)
    return "%s  LATEST: %s%s" % (base, note, blocked)


def brief_line(rec):
    """brief_text in the one-line item shape, until:/worker: tail included so a displayed lease still names its worker and expiry."""
    tag = "(%s) " % rec["owner"] if rec["owner"] else ""
    txt = _stale_until(brief_text(rec), rec.get("until"))
    line = "- [%s] %s%s" % (rec["state"], tag, txt)
    if rec.get("until") and not C.LEASE.search(txt):
        line += " until:%s" % rec["until"]
    if rec.get("worker") and "worker:" not in txt:
        line += " worker:%s" % rec["worker"]
    return line


def _fold_events(events, statuses=None):
    """(records, md_keys, cli_ids, last_md_hash, lineage). Chronological single pass; a later event wins, which is exactly the right answer for the one real conflict (a CLI tick vs a later deliberate markdown re-open).

    `lineage` is the list of proven compaction edges, in order. It is a LIST and not a fold-to-latest: a session can compact more than once, and the chain a276391d -> 74de73ca -> ... is only resolvable if every hop survives.

    `statuses`, when a dict is passed, receives the `status` events (`worklist.py --status`) folded per WORKER rather than per item: {worker: {"last": <newest event>, "reset_at": <at of the newest event that was not silent>}}. An out-parameter rather than a sixth return value, so the existing five-way unpacks stay exactly as they are."""
    records, md_keys, cli_ids = {}, set(), set()
    lineage = []
    last_md_hash = ""
    for ev in events:
        kind = ev.get("ev")
        at = str(ev.get("at", ""))
        if kind == "md":
            last_md_hash = str(ev.get("h", ""))
            for a in ev.get("add") or []:
                k = a.get("k")
                if not k:
                    continue
                rec = records.setdefault(
                    k, {"id": k, "first": str(a.get("at", at)) or at, "origin": "md"}
                )
                rec["state"] = a.get("s", " ")
                rec["md_s"] = a.get("s", " ")
                rec["owner"] = a.get("o")
                rec["text"] = str(a.get("t", ""))
                # First sight wins: a later md sync replaces `text` wholesale (possibly already-accumulated), but the display identity is whatever the item FIRST said.
                rec.setdefault("basetext", str(a.get("t", "")))
                rec.setdefault("lastnote", "")
                rec.setdefault("upd", rec["first"])
                md_keys.add(k)
            for c in ev.get("chg") or []:
                chg_rec = records.get(c.get("k"))
                if chg_rec is not None:
                    rec = chg_rec
                    rec["state"] = c.get("s", rec["state"])
                    rec["md_s"] = c.get("s", rec.get("md_s", " "))
                    rec["upd"] = at
            for k in ev.get("del") or []:
                md_keys.discard(k)
        elif kind == "lineage":
            # ONE conversation, two session ids, proven by wl_lineage.py before this event was ever written (a compaction boundary the successor opens with, PLUS conversational record uuids the two transcripts share). Nothing is rewritten here: the `(prefix)` tag inside each item still names the session that really wrote it, which is true.
            prev, nxt = str(ev.get("prev", "")), str(ev.get("next", ""))
            if prev and nxt:
                lineage.append(
                    {
                        "prev": prev,
                        "next": nxt,
                        "via": str(ev.get("via", "")),
                        "ev_id": str(ev.get("ev_id", "")),
                        "shared": ev.get("shared"),
                        "prev_tx": str(ev.get("prev_tx", "")),
                        "next_tx": str(ev.get("next_tx", "")),
                        "at": at,
                    }
                )
            continue  # not an item event; there is no `rec` to stamp below
        elif kind == "status":
            # PARALLEL-WRITER ROSTER (wl_roster). A status is about a WORKER, not an item, so it never stamps a record: an item's `upd` moving on a status read would reset the old 45/90/120 ladder by the back door, which is the one thing `--status` must not do. A SILENT status (the transcript had not grown) is recorded but never becomes `reset_at`, so answering a ping with a
            # stalled worker leaves the clock where it was.
            wid = str(ev.get("worker", ""))
            if statuses is not None and wid:
                slot = statuses.setdefault(wid, {"last": {}, "reset_at": ""})
                slot["last"] = dict(ev)
                if not ev.get("silent"):
                    slot["reset_at"] = at
            continue
        elif kind == "phase":
            # A session phase from the deleted `--phase` verb (agent/plans/PLAN-simple-two-tree-loop.md B10). The log is append-only, so old ones stay; they never stamp a record and nothing reads them.
            continue
        elif kind == "add":
            rid = ev.get("id")
            if not rid:
                continue
            records[rid] = {
                "id": rid,
                "state": ev.get("s", " "),
                "owner": ev.get("o"),
                "text": str(ev.get("t", "")),
                # v14: the display identity. `text` accumulates every note forever (the durable history --list shows); rendering the whole accumulation in blocks was the single largest noise source of the v13 night, so displays show basetext + the LATEST note only, via brief_line(). COMPACT CARRY-OVER. A normal `add` has no bt/ln/tr/ju and falls back exactly as before; a
                # compact-written `add` carries them so the rewrite is not lossy. See compact() for why.
                "basetext": str(ev.get("bt", ev.get("t", ""))),
                "lastnote": str(ev.get("ln", "")),
                "first": at,
                "upd": str(ev.get("upd") or at),
                "origin": "cli",
            }
            if ev.get("tr"):
                records[rid]["triage"] = ev["tr"]
            if ev.get("ju"):
                records[rid]["just"] = ev["ju"]
            if isinstance(ev.get("lw"), list):
                # COMPACT CARRY-OVER of the lease history below: a compacted log has no lease events for a done item, and the judge's `item-writers` fix-set is joined on exactly that history.
                records[rid]["lease_workers"] = [str(w) for w in ev["lw"] if w]
            if ev.get("rb"):
                # COMPACT CARRY-OVER of a retirement (PLAN-worklist-retirement.md WR1): its batch and reason, so `--unretire --batch` still finds the row after a compaction.
                records[rid]["retire_batch"] = str(ev["rb"])
                records[rid]["retire_why"] = str(ev.get("rw", ""))
            if isinstance(ev.get("am"), dict) and ev["am"].get("aid"):
                # COMPACT CARRY-OVER of a live arm (agent/plans/PLAN-armed-actions.md Design 1): the arm, its latch and its start stamp, so an arm survives compact_store with the same `aid`.
                records[rid]["arm"] = dict(ev["am"])
            cli_ids.add(rid)
        elif kind in ("arm", "armfire", "armstart", "disarm"):
            # ARMED ACTIONS (agent/plans/PLAN-armed-actions.md Design 1). `aid` names one arm generation: an `armfire`, `armstart` or `disarm` naming another `aid` than the item's current arm is stale and ignored, an `arm` naming a new `aid` starts a fresh generation (verdict and latch reset, which is how a deliberate re-arm works), a second `armfire` for one `aid` is a no-op (first wins), and an `arm` replayed with the `aid` the item already carries (a compaction's `am` plus a peer's surviving copy) keeps the latch.
            arm_rec = records.get(ev.get("id"))
            aid = str(ev.get("aid") or "")
            if arm_rec is None or not aid:
                continue
            rec = arm_rec
            cur = rec.get("arm") if isinstance(rec.get("arm"), dict) else None
            if kind == "arm":
                if cur is not None and cur.get("aid") == aid:
                    continue
                rec["arm"] = {
                    "aid": aid,
                    "when": [str(t) for t in ev.get("when") or []],
                    "run": str(ev.get("run") or ""),
                    "cmd": str(ev.get("cmd") or ""),
                    "sha": str(ev.get("sha") or ""),
                    "lease": str(ev.get("lease") or ""),
                    "exp": str(ev.get("exp") or ""),
                    "at": at,
                    "by": str(ev.get("by") or ""),
                    "fired_at": "",
                    "verdict": "",
                    "why": "",
                    "started_at": "",
                }
                rec["upd"] = at
                continue
            if cur is None or cur.get("aid") != aid:
                continue
            if kind == "armfire":
                verdict = str(ev.get("v") or "")
                if not cur.get("verdict") and verdict in ("fired", "expired", "void"):
                    cur["verdict"] = verdict
                    cur["why"] = str(ev.get("why") or "")
                    cur["fired_at"] = at
                # Hook-written: it never stamps `upd`, so a latch does not reset the liveness ladder.
                continue
            if kind == "armstart":
                if cur.get("verdict") and not cur.get("started_at"):
                    cur["started_at"] = at
                    rec["upd"] = at
                continue
            # disarm
            rec.pop("arm", None)
            rec["upd"] = at
            continue
        elif kind == "reassign":
            # v19: an item's OWNER moves to a live session. Appended, never rewritten, like every other event here -- that is what makes the lock-free fold sound, and it keeps the log truthful about who actually wrote the item. Only the `o` field moves; `by` on the original events still names the phantom, because it really did write them.
            owner_rec = records.get(ev.get("id"))
            if owner_rec is not None:
                rec = owner_rec
                rec["owner"] = ev.get("o")
                rec["upd"] = at
        elif kind in ("state", "update", "lease", "unlease", "tomb", "untomb", "triage"):
            ev_rec = records.get(ev.get("id"))
            if ev_rec is None:
                continue
            rec = ev_rec
            if kind == "state":
                rec["state"] = ev.get("s", rec["state"])
                note = str(ev.get("note", "")).strip()
                if note:
                    rec["lastnote"] = note
                if note and note not in rec["text"]:
                    rec["text"] = (rec["text"] + "  " + note).strip()
                # v12: --defer records its justification as a REAL field, so downstream consumers read data they wrote, not re-parsed prose. The text still carries the tokens (the note above), which is what survives compaction and the markdown inbox.
                j = ev.get("j")
                if isinstance(j, dict) and j:
                    rec["just"] = j
            elif kind == "update":
                # The stamp bump below is the point; the note additionally becomes the item's display note (v14) -- before that, --update notes were recorded and never shown anywhere.
                note = str(ev.get("note", "")).strip()
                if note:
                    rec["lastnote"] = note
                # A BLOCKED_BY token in an update joins the item text, where `waiting_on` reads it; a later update without one does not unblock the item. Only closing the blocker does.
                _have = LH.blocked_by(rec["text"])
                for _ref in LH.blocked_by(note):
                    if _ref not in _have:
                        rec["text"] = (rec["text"] + "  BLOCKED_BY:#" + _ref).strip()
                        # The note that introduced the block is the reason; `lastnote` is overwritten by the next --update, so the reason is kept apart for the display line and the judge's BLOCKED fact.
                        rec["blocked_note"] = note
                        rec.setdefault("blocked_notes", {})[_ref] = note
            elif kind == "lease":
                rec["state"] = ">"
                rec["until"] = str(ev.get("until", ""))
                rec["worker"] = str(ev.get("worker", ""))
                # THE LEASE HISTORY (agent/plans/PLAN-stop-hook-retro-20260925.md R20260925.2): every worker this item was ever leased to, in first-lease order. `worker` is only the CURRENT one and an unlease clears it, while the judge needs "which writers did this item's work" after the item is ticked: their uncommitted edits stay out of the lead's fix-set until then, and are the item's own fix-set at its tick.
                hist = rec.setdefault("lease_workers", [])
                if rec["worker"] and rec["worker"] not in hist:
                    hist.append(rec["worker"])
                # Absent on events written before this field existed, which reads as False: an old lease is treated as unverifiable rather than as dead. That is the safe direction -- the age ladder still catches a genuine stall, whereas a false "gone" sends a session hunting a worker that never existed.
                rec["worker_verified"] = bool(ev.get("worker_verified"))
                # The lease's OWN time, kept apart from `upd`: the roster counts a lease as a fresh status, and `upd` also moves on an --update, which is prose from the lead and deliberately not a status.
                rec["lease_at"] = at
                note = str(ev.get("note", "")).strip()
                # The CURRENT lease's own note, kept apart from `lastnote` (which an --update overwrites): the queue lease's `HELD_BY:<plan>` stamp rides it (wl_cli `--lease`, agent/plans/PLAN-plan-priority-concurrency.md section 5b).
                rec["lease_note"] = note or str(ev.get("lnote", "")).strip()
                if note:
                    rec["lastnote"] = note
                if note and note not in rec["text"]:
                    rec["text"] = (rec["text"] + "  " + note).strip()
            elif kind == "unlease":
                # THE RELEASE ARM. Moves a [>] back to plain open and CLEARS the worker and expiry, because a released item that keeps its old worker string still reads as claimed to every liveness check that looks at the field rather than the state.
                #
                # Deliberately does not touch `done`: releasing says "no worker rides this", never "this finished". The whole point is to give a session an honest exit that is neither a false tick nor a false lease.
                rec["state"] = " "
                rec["until"] = ""
                rec["worker"] = ""
                rec["lease_note"] = ""
                note = str(ev.get("t", "")).strip()
                if note:
                    rec["lastnote"] = note
            elif kind == "tomb":
                rec["state"] = "~"
                # A retirement (`--retire`, PLAN-worklist-retirement.md WR1) names its batch and reason, so `--unretire` can return the batch.
                if ev.get("batch"):
                    rec["retire_batch"] = str(ev["batch"])
                    rec["retire_why"] = str(ev.get("why", ""))
            elif kind == "untomb":
                # THE RETIREMENT UNDO (`--unretire`): a retired row returns to plain open; a row in any other state is left as it is.
                if rec["state"] == "~":
                    rec["state"] = " "
                    rec.pop("retire_batch", None)
                    rec.pop("retire_why", None)
            elif kind == "triage":
                # v16: the size verdict --triage recorded for this finding. Only 'plan-subagent' carries a plan path, and the guide probes that path on disk, so a "big" finding whose design was never written is visible instead of forgotten.
                rec["triage"] = {
                    "v": str(ev.get("v", "")),
                    "plan": str(ev.get("plan", "")),
                }
            rec["upd"] = at
    return records, md_keys, cli_ids, last_md_hash, lineage


class Fold:
    """One read of the world's items, shared by every consumer of a stop.

    items: live records (state != '~'), each carrying id, state, owner, text,
    line (rendered legacy shape), first/upd stamps, origin, until/worker.
    """

    def __init__(self, items, md_hash, lineage=(), statuses=None, retired=None):
        self.items = items
        # The rows a `--retire` batch closed (state '~' with a batch id, PLAN-worklist-retirement.md WR1), kept apart from `items` so no reader of live work sees them, and kept at all so a compaction re-emits them and `--unretire` still finds its batch.
        self.retired = list(retired or [])
        self.md_hash = md_hash
        self.lineage = list(lineage)
        self.by_id = {r["id"]: r for r in items}
        # {worker: {"last", "reset_at"}} from `status` events; see _fold_events.
        self.statuses = dict(statuses or {})

    def aliases_of(self, session_id):
        """Every id proven to be the same conversation as `session_id`.

        TRANSITIVE and walked in BOTH directions, because a session that has compacted twice reaches its oldest self only through the middle hop, and because the id we are asked about may be any link in the chain. Bounded by the number of edges, so a cycle (which cannot arise from real evidence, but could from a hand-edited log) terminates rather than hangs.
        """
        if not session_id or not self.lineage:
            return set()
        adj = {}
        for e in self.lineage:
            adj.setdefault(e["prev"], set()).add(e["next"])
            adj.setdefault(e["next"], set()).add(e["prev"])
        # Start from every node the argument is a prefix of, or that is a prefix of it: callers pass short tags, the Stop event carries the full uuid.
        seen = {n for n in adj if C.same_session(n, session_id)}
        stack = list(seen)
        while stack:
            for nxt in adj.get(stack.pop(), ()):
                if nxt not in seen:
                    seen.add(nxt)
                    stack.append(nxt)
        return {n for n in seen if not C.same_session(n, session_id)}

    def lines(self):
        return [r["line"] for r in self.items]


def load(worklist, sync=True):
    """Fold the event log, first syncing any markdown change into it.

    The sync runs under the events lock: fold, diff the parsed markdown against the fold's markdown view, append the diff, patch the in-memory fold. Concurrent syncers serialize on the lock and the loser sees no
    remaining diff. With `sync=False` (read-only callers) the markdown is
    still PARSED if it disagrees with the fold, so a reader never ignores a line it can see, but nothing is written.
    """
    md_bytes = b""
    if worklist.exists():
        try:
            md_bytes = worklist.read_bytes()
        except OSError:
            md_bytes = b""
    md_hash = hashlib.sha1(md_bytes).hexdigest()[:16]

    # THE FOLD MEMO (see ONE EVENT-LOG READ PER STOP). Keyed on the markdown's hash and the store's file signatures; stored only for a world where the markdown and the log already agree, which is exactly when sync and read-only loads fold to the same items.
    memo_on = C.read_memo_on()
    if memo_on:
        hit = _FOLD_MEMO.get((str(worklist), md_hash, _events_sig(worklist)))
        if hit is not None:
            READ_MEMO_STATS["hit"] += 1
            return _bind_fold(_copy_fold(hit))
    READ_MEMO_STATS["miss"] += 1

    statuses_box: list[dict[Any, Any]] = [{}]

    def build(events):
        statuses_box[0] = {}
        records, md_keys, cli_ids, last_h, lin = _fold_events(events, statuses=statuses_box[0])
        return records, md_keys, cli_ids, last_h, lin

    def diff(records, md_keys, parsed, at):
        add, chg, dele = [], [], []
        for k, it in parsed.items():
            if k not in md_keys:
                add.append({"k": k, "s": it["s"], "o": it["o"], "t": it["t"], "at": at})
            else:
                rec = records.get(k) or {}
                if rec.get("md_s") != it["s"]:
                    chg.append({"k": k, "s": it["s"]})
        dele.extend(md_keys - set(parsed))
        return add, chg, dele

    parsed = parse_md_items(md_bytes)
    # The signature is taken BEFORE each read the fold is built from, so an append that lands after the read can only make the stored key older than the store, which misses next time; a signature taken after the fold keyed a fold lacking that append to the newer store (review 8cadbea5.1).
    sig_box = [_events_sig(worklist)]
    records, md_keys, cli_ids, last_h, lineage = build(_read_events(worklist))
    if last_h != md_hash:
        at = C.stamp_now()
        if sync:
            with open(events_lock_path(worklist), "w") as lock:
                _flock(lock, LOCK_EX)
                # Re-fold under the lock: another syncer may have won.
                sig_box[0] = _events_sig(worklist)
                records, md_keys, cli_ids, last_h, lineage = build(_read_events(worklist))
                if last_h != md_hash:
                    add, chg, dele = diff(records, md_keys, parsed, at)
                    ev = {"ev": "md", "at": at, "h": md_hash}
                    if add:
                        ev["add"] = add
                    if chg:
                        ev["chg"] = chg
                    if dele:
                        ev["del"] = dele
                    # Append INSIDE the held lock via the raw writer (the public append_events would deadlock re-taking it). The
                    # TARGET is the tracked store, same as every other write;
                    # only the locking differs.
                    ev.setdefault("h", host_hash())
                    _md_target = writer_path(_writer_for([ev]))
                    with contextlib.suppress(OSError):
                        _md_target.parent.mkdir(parents=True, exist_ok=True)
                    fd = os.open(_md_target, os.O_RDWR | os.O_CREAT | os.O_APPEND, 0o644)
                    try:
                        size = os.fstat(fd).st_size
                        blob = b"" if not size or os.pread(fd, 1, size - 1) == b"\n" else b"\n"
                        blob += _store_line(ev).encode("utf-8")
                        os.write(fd, blob)
                    finally:
                        os.close(fd)
                    _journal_append(_md_target, [ev])
                    sig_box[0] = _events_sig(worklist)
                    records, md_keys, cli_ids, last_h, lineage = build(_read_events(worklist))
        else:
            # Read-only view: overlay the parsed markdown without writing.
            add, chg, dele = diff(records, md_keys, parsed, at)
            for a in add:
                records[a["k"]] = {
                    "id": a["k"],
                    "state": a["s"],
                    "md_s": a["s"],
                    "owner": a["o"],
                    "text": a["t"],
                    "first": at,
                    "upd": at,
                    "origin": "md",
                }
                md_keys.add(a["k"])
            for c in chg:
                records[c["k"]]["state"] = c["s"]
            for k in dele:
                md_keys.discard(k)

    items, retired = [], []
    for k in list(md_keys) + [i for i in cli_ids if i not in md_keys]:
        rec = records.get(k)
        if rec is not None and rec.get("state") == "~" and rec.get("retire_batch"):
            retired.append(dict(rec))
        if rec is None or rec.get("state") == "~":
            continue
        rec = dict(rec)
        rec["line"] = _render_line(rec)
        items.append(rec)
    items.sort(key=lambda r: (r.get("first", ""), r["id"]))
    fold = Fold(items, md_hash, lineage, statuses=statuses_box[0], retired=retired)
    if memo_on and last_h == md_hash:
        if len(_FOLD_MEMO) >= 4:
            _FOLD_MEMO.clear()
        _FOLD_MEMO[(str(worklist), md_hash, sig_box[0])] = _copy_fold(fold)
    return _bind_fold(fold)


def _bind_fold(fold):
    # BIND ONCE, HERE, and only for the identity this process actually resolved to. Every ownership question downstream goes through wl_core.owned_by_me, so binding at the single load point is what makes the compaction fix impossible to roll out half-applied. A process with no resolvable identity binds nothing and behaves exactly as it did before lineage existed.
    me = C.resolve_session_id()
    if me:
        C.bind_lineage(me, fold.aliases_of(me))
    return fold


# ---- item verbs (CLI-origin events) ----------------------------------------


def add_item(worklist, by, text, state=" ", owner=None, root=None):
    return add_items(worklist, by, [text], state, owner, root=root)[0]


def add_items(worklist, by, texts, state=" ", owner=None, root=None, sink=None):
    """One add event per text, all written by a single append under one lock. -> their ids, in order.

    `sink` (a list) takes the events instead of the store, for a caller that writes them together with others in one `append_events` call (wl_spawntrack: an add and its lease); `worklist` and `root` are then unused.
    """
    events = [
        {
            "ev": "add",
            "id": new_item_id(text),
            "at": C.stamp_now(),
            "by": by,
            "s": state,
            "o": owner if owner is not None else by,
            "t": text,
        }
        for text in texts
    ]
    if sink is not None:
        sink.extend(events)
    else:
        append_events(worklist, events, root=root)
    return [ev["id"] for ev in events]


def set_state(worklist, by, item_id, state, note="", extra=None):
    ev = {"ev": "state", "id": item_id, "at": C.stamp_now(), "by": by, "s": state, "note": note}
    if extra:
        ev.update(extra)
    append_events(worklist, [ev])


def update_item(worklist, by, item_id, note):
    append_events(
        worklist,
        [{"ev": "update", "id": item_id, "at": C.stamp_now(), "by": by, "note": note}],
    )


def triage_item(worklist, by, item_id, verdict, reason, plan=""):
    """Record a --triage verdict against an item.

    Written ONLY on a real judge answer: a degraded triage prints the self-assessment and records nothing, because the machinery must never claim a verdict it did not produce. `plan` is the committed plan path and is meaningful for 'plan-subagent' alone.
    """
    ev = {
        "ev": "triage",
        "id": item_id,
        "at": C.stamp_now(),
        "by": by,
        "v": verdict,
        "reason": reason,
    }
    if plan:
        ev["plan"] = plan
    append_events(worklist, [ev])


def lease_item(worklist, by, item_id, until, worker, note="", worker_verified=False, sink=None):
    """Record a lease, INCLUDING whether the worker was verifiable when taken. `sink` (a list) takes the event instead of the store, as in `add_items`.

    That bit is the difference between "this worker died" and "this worker was never something the OS could confirm". The liveness ladder used to conflate them: any id absent from the harness snapshot was reported as gone, so an Agent leased by NAME -- which can never appear in a background-task list -- was accused of being dead while it was demonstrably writing files. The caller
    already computes this at lease time to print its warning; it simply threw the answer away.
    """
    events = [
        {
            "ev": "lease",
            "id": item_id,
            "at": C.stamp_now(),
            "by": by,
            "until": until,
            "worker": worker,
            "note": note,
            "worker_verified": bool(worker_verified),
        }
    ]
    if sink is not None:
        sink.extend(events)
    else:
        append_events(worklist, events)


def status_event(worklist, by, worker, size, mtime, inflight="", silent=False):
    """Record one `--status` read of a worker's transcript (the parallel-writer roster).

    Written by hook code that READ the transcript, never by the lead typing a claim: `size` and `mtime` are what the file said, `inflight` names a tool call the worker is sitting in, and `silent` is True when the transcript had not grown since the previous status and nothing was in flight. A silent status is kept for the record and does not reset the 20-minute clock.
    """
    append_events(
        worklist,
        [
            {
                "ev": "status",
                "worker": worker,
                "at": C.stamp_now(),
                "by": by,
                "size": int(size),
                "mtime": float(mtime),
                "inflight": str(inflight or ""),
                "silent": bool(silent),
            }
        ],
    )


def retire_items(worklist, by, rows, batch):
    """Append one `tomb` event per `(item id, why)` of `rows`, each carrying `batch`, in ONE `append_events` call (PLAN-worklist-retirement.md WR1)."""
    at = C.stamp_now()
    append_events(
        worklist,
        [
            {"ev": "tomb", "id": item_id, "at": at, "by": by, "why": why, "batch": batch}
            for item_id, why in rows
        ],
    )


def unretire_items(worklist, by, item_ids):
    """Append one `untomb` event per id of `item_ids` in one call: each retired row returns to plain open."""
    at = C.stamp_now()
    append_events(worklist, [{"ev": "untomb", "id": i, "at": at, "by": by} for i in item_ids])


def tomb_item(worklist, by, item_id, why):
    append_events(
        worklist,
        [{"ev": "tomb", "id": item_id, "at": C.stamp_now(), "by": by, "why": why}],
    )


def arm_item(worklist, by, item_id, when, run="", cmd="", sha="", lease="", exp="", at=None):
    """Append one `arm` event (agent/plans/PLAN-armed-actions.md Design 1) and return its `aid`. `when` is the validated token list (`wl_armed.parse_when`); the caller sets exactly one of `run` (a brief path) and `cmd` (a command line)."""
    import wl_armed as A

    at = at or C.stamp_now()
    aid = A.arm_id(item_id, at, list(when))
    append_events(
        worklist,
        [
            {
                "ev": "arm",
                "id": item_id,
                "at": at,
                "by": by,
                "aid": aid,
                "when": list(when),
                "run": run,
                "cmd": cmd,
                "sha": sha,
                "lease": lease,
                "exp": exp,
            }
        ],
    )
    return aid


def armfire_item(worklist, by, item_id, aid, verdict, why):
    """Append the latch of one arm: `v` is fired, expired or void, `why` the evidence each token read. Written by the Stop hook only (`wl_armed.sweep`); any other verdict raises ValueError."""
    if verdict not in ("fired", "expired", "void"):
        raise ValueError("armfire verdict %r is not fired, expired or void" % (verdict,))
    append_events(
        worklist,
        [
            {
                "ev": "armfire",
                "id": item_id,
                "at": C.stamp_now(),
                "by": by,
                "aid": aid,
                "v": verdict,
                "why": str(why or ""),
            }
        ],
    )


def armstart_item(worklist, by, item_id, aid):
    """Append the `armstart` that consumes a latched arm."""
    append_events(
        worklist,
        [{"ev": "armstart", "id": item_id, "at": C.stamp_now(), "by": by, "aid": aid}],
    )


def disarm_item(worklist, by, item_id, aid, why):
    """Append the `disarm` that removes an arm."""
    append_events(
        worklist,
        [{"ev": "disarm", "id": item_id, "at": C.stamp_now(), "by": by, "aid": aid, "why": why}],
    )


def deferral_justification(rec):
    """The merged WHY/HOW/... record for a [?] item: the event's `j` field where the CLI wrote one, overlaid on a token-parse of the text, which is what a markdown-written deferral or a compacted log still carries. The event field wins per key; the parse fills the gaps."""
    parsed = C.parse_justification(rec.get("text", ""))
    j = rec.get("just")
    if isinstance(j, dict):
        parsed.update({k: v for k, v in j.items() if isinstance(v, str) and v})
    return parsed


# ---- classification ---------------------------------------------------------


def classify_items(
    fold,
    session_id,
    live_worker_ids=None,
    order_key=None,
    in_scope=None,
    dep_graph=None,
    land_waiting=None,
):
    """(open_items, others, deferred, in_flight, queued) as display strings / recs, the v2-v9 state machine unchanged: open blocks, [?] is reported, fresh [>] is allowed-and-reported, an expired or invalid lease fails closed into an open item.

    v14 gap 4: an EXPIRED (never invalid) lease whose worker id appears in `live_worker_ids` (the OS-verified running background tasks) is tolerated as in-flight instead of failing closed, with `lease_tolerated` stamped on the rec so displays can say so. A long job outliving the lease cap while its watcher is demonstrably alive is supervision, not abandonment; the moment the
    worker disappears the item fails closed exactly as before.

    `order_key(rec)` ranks the OPEN list (agent/plans/PLAN-plan-priority-concurrency.md section 2: `wl_planorder.item_key`, dependencies, then operator priority, then AI priority, then age), so open-items and idle-stall name the most urgent work first. Without it the open list keeps fold order. `others` and `deferred` always keep fold order: the oldest-first deferral checks rely on it.

    `in_scope(rec)` is the live PR's item scope (agent/plans/PLAN-stop-hook-one-plan-scope.md, Design 2): in production `rec["id"] in loop_state.epic_items`. A plain open `[ ]` of this session that fails it goes to `queued` (its records, ranked like the open list) instead of `open_items`, so every consumer of the open list is scoped by construction. Two shapes stay in
    `open_items` whatever the predicate says, because a dead claim is a loop duty (ruling 1d): a fail-closed lease and a `worker:lead` item with nothing live. `[?]` and `[>]` are never queued either: an expired DEFAULT and a live lease are the loop's own business. `in_scope=None` puts everything in scope, which is today's behaviour and the `off-loop` state.

    `dep_graph` is the plan graph (`wl_plandeps.Graph`, agent/plans/PLAN-plan-dependencies.md section 2c). With it, an open item linked to a plan (`PLAN-x.md [<sig>]`) whose dependencies are unfinished is `waiting` (left out of `open_items`, `rec["waiting_plans"]` names the roots) ONLY when every root is tracked by some open, deferred or leased item; an untracked root or a Depends-On cycle fails closed to open and the display line says where to start. Without it no plan wait exists, which is today's behaviour."""
    open_items, others, deferred, in_flight = [], {}, [], []
    # THE LAND QUEUE'S WAIT (worklist #db384c4). `land_waiting()` returns the lease ids the land queue lists as pending, running or deferred (never a held one), or None when the queue cannot be read. Read at most once per call, and only for an expired `land:<lease>` item.
    _lw: list = []

    def land_wait_ids():
        if not _lw:
            try:
                _lw.append(land_waiting() if land_waiting is not None else None)
            except Exception:
                _lw.append(None)
        return _lw[0]

    # (rank, display) pairs for this session's open list, sorted once at the end.
    ranked: list[tuple[Any, str]] = []
    # (rank, rec) pairs for this session's out-of-scope open items, same rank.
    queued_ranked: list[tuple[Any, dict]] = []

    def add_open(rec, disp):
        ranked.append((order_key(rec) if order_key is not None else 0, disp))

    by_id = {r["id"]: r for r in fold.items}
    for rec in fold.items:
        state, owner, line = rec["state"], rec["owner"], rec["line"]
        # v14: DISPLAY strings are brief (basetext + latest note); every decision below still reads the full line (lease_state, ownership).
        disp = brief_line(rec)
        mine = C.owned_by_me(owner, session_id)
        if state == " ":
            # BLOCKED_BY (agent/plans/PLAN-stop-hook-continuity.md P2.4): an open item waiting on items that are still open is `waiting`, not open work in hand. The chain's root is an ordinary item, so it still blocks; nothing is hidden, only counted once.
            rec["waiting_on"] = LH.waiting_on(rec, by_id) if mine else []
            rec["waiting_plans"] = LH.plan_wait(rec, dep_graph, by_id) if mine else []
            if mine and (rec["waiting_on"] or rec["waiting_plans"]):
                continue
            if mine and dep_graph is not None:
                # THE FAIL-CLOSED SUFFIX: a dependency nothing tracks (or a cycle) cannot be waited for, so the item stays open and says where the work is. The shape of the worker:lead suffix below.
                _dd = PD.item_deps(dep_graph, rec.get("text") or "", by_id.values())
                if _dd is not None:
                    _msgs = importlib.import_module("worklist_messages")
                    disp += (
                        _msgs.N_DEP_CYCLE % _dd.plan
                        if _dd.cyclic
                        else _msgs.N_DEP_UNTRACKED % (_dd.plan, ", ".join(_dd.untracked))
                    )
            if mine and in_scope is not None and not in_scope(rec):
                queued_ranked.append((order_key(rec) if order_key is not None else 0, rec))
            elif mine:
                add_open(rec, disp)
            else:
                others.setdefault(owner, []).append(disp)
        elif state == "?" and mine:
            deferred.append(rec)
        elif state == ">":
            if not mine:
                others.setdefault(owner, []).append(disp)
                continue
            ls = C.lease_state(line)
            if rec.get("worker") == LH.LEAD_WORKER:
                # worker:lead (P2.1): in flight exactly while something of this session is live to wake the lead; the caller adds LEAD_WORKER to `live_worker_ids` when it is. Otherwise it fails closed like any dead lease, whatever its expiry says.
                if ls in ("fresh", "expired") and LH.LEAD_WORKER in (live_worker_ids or ()):
                    rec["lease_tolerated"] = ls == "expired"
                    in_flight.append(rec)
                else:
                    add_open(
                        rec,
                        "%s   <- [>] worker:lead with nothing of this session running to wake it; "
                        "do it now, or start the background task it waits on" % disp,
                    )
                continue
            if ls == "fresh":
                in_flight.append(rec)
            elif ls == "expired" and rec.get("worker") and rec["worker"] in (live_worker_ids or ()):
                rec["lease_tolerated"] = True
                in_flight.append(rec)
            elif (
                ls == "expired"
                and LH.is_land_worker(rec.get("worker"))
                and (_ids := land_wait_ids()) is not None
                and rec["worker"][len(LH.LAND_WORKER_PREFIX) :] in _ids
            ):
                # AN ITEM WAITING IN THE LAND QUEUE stays in flight past its `until` (capped at 120 minutes) while the queue lists its lease as pending, running or deferred: the queue's own readers decide, and the item expires only when the lease lands, is held never-land or leaves the queue. Otherwise every 2 hours the hook listed 20 to 80 such items as expired and the lead renewed them by hand.
                rec["lease_tolerated"] = True
                rec["land_waiting"] = True
                in_flight.append(rec)
            elif ls == "expired" and LH.waiting_on(rec, by_id):
                # AN EXPIRED LEASE WAITING ON ANOTHER ITEM is `waiting`, not open, whatever its worker (agent/plans/PLAN-stop-hook-retro-20260925.md R20260925.5, widened 2026-10-04). It once applied to `worker:queue` alone, while N_LEASE_FAILED_CLOSED named `BLOCKED_BY:#<blocker>` as the remedy for EVERY expired lease: on 2026-10-04 #6512e909 (a PR review that follows CI) took the named remedy and the next stop refused it word for word. The blocker is still open and still holds the turn, so nothing is hidden. Its lease expired while the item it declared BLOCKED_BY is still open, so there is nothing to start and nothing to renew; failing closed here cost a turn on 2026-09-24 (#bea10927, waiting on A3). Only the explicit token counts (Decision 4), and the blocker chain's root still blocks as an ordinary item.
                rec["waiting_on"] = LH.waiting_on(rec, by_id)
            else:
                # Fail closed: an expired or malformed lease is an open item. The line names BLOCKED_BY as the remedy for an item that is really waiting on another.
                # worklist_messages is imported HERE, not at module top: worklist.py survives a broken messages module for its query modes (see its FAILURE MODE note), and wl_store sits under every one of them.
                import worklist_messages as M

                add_open(
                    rec, M.N_LEASE_FAILED_CLOSED % (disp, ls, str(session_id or "")[:8], rec["id"])
                )
    ranked.sort(key=lambda pair: pair[0])
    open_items = [disp for _rank, disp in ranked]
    queued_ranked.sort(key=lambda pair: pair[0])
    queued = [rec for _rank, rec in queued_ranked]
    return open_items, others, deferred, in_flight, queued


# ---- dead-session cleanup (v4, extended to CLI items) -----------------------


LEASE_PROJECTS = "--claude-worktrees-*"


def owner_age_hours(owner, projects_dir):
    """`projects_dir` is one directory or a list of them (C.projects_dirs). Hours since the owner's newest transcript write, or None if no transcript matches (unknown owner: word label, foreign machine). The newest match wins so a short prefix matching several sessions reads as the LIVELIEST of them -- the conservative direction."""
    if not owner or not projects_dir:
        return None
    dirs = [projects_dir] if isinstance(projects_dir, (str, os.PathLike)) else list(projects_dir)
    # A session whose working directory is a lease writes under the name of that lease, `<the main directory>--claude-worktrees-<id>`. Without it a running side session read `idle`, its reports blocked another session's stop, and its work counted as free to take over (2026-12-27).
    matches = [
        m
        for d in dirs
        for place in (_glob.escape(str(d)), _glob.escape(str(d)) + LEASE_PROJECTS)
        for m in _glob.glob(os.path.join(place, _glob.escape(str(owner)) + "*.jsonl"))
    ]
    if not matches:
        return None
    newest = max(os.path.getmtime(m) for m in matches)
    return (time.time() - newest) / 3600.0


# --------------------------------------------------------------------------- LIVENESS, from artifacts and nothing else.
#
# ONE definition, shared by /r-migrate's refusal and the Stop hook's handoff block, because two definitions of "is that session still running" drift and the expensive direction is the silent one: moving work out from under a session that is still doing it.
#
# The four verdicts and what each MEANS, stated because "remote" is the one that surprises people: live an artifact on THIS machine says it acted recently -> never migrate idle artifacts exist here, all older than LIVE_MIN -> migratable
#   remote  no local artifact at all; its events carry a foreign host hash. It
# may well still be running over there. This machine CANNOT know, and pretending otherwise would be the vacuous check this repo keeps finding. The safeguard is not a timer, it is the operator: /r-migrate lists it, says so in the option text, and moves nothing unasked. unknown no events by that prefix anywhere -> nothing to migrate
LIVE_MIN = int(os.environ.get("WORKLIST_LIVE_MIN", "30"))


def default_projects_dir(root=None):
    """The real transcript directories of this repo (`C.projects_dirs`), for a caller that has no event to take them from. An empty list means no directory exists and is what `owner_age_hours` reads as "cannot say"."""
    return C.projects_dirs(root if root is not None else C.project_root(C.project_start()))


def session_process_runs(prefix, sessions=None):
    """Whether the harness process of a session still runs, from its own row `<sessions>/<pid>.json` (`sessionId`, `pid`, `procStart`).

    A session that waits for its peers or its operator writes nothing for longer than LIVE_MIN, yet it is there and reads its own reports (2026-12-28: 75 reports of a session quiet for 40 min blocked another session's stop). The start time guards against a reused pid. A row that cannot be read says nothing."""
    p = str(prefix or "")[:8]
    if len(p) < 8:
        return False
    where = pathlib.Path(
        sessions or os.environ.get("WORKLIST_SESSIONS_DIR") or "~/.claude/sessions"
    )
    for path in where.expanduser().glob("*.json"):
        try:
            row = json.loads(path.read_text(encoding="utf-8"))
            if not str(row.get("sessionId") or "").startswith(p):
                continue
            stat = pathlib.Path("/proc/%d/stat" % int(row["pid"])).read_text(encoding="utf-8")
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            continue
        # Field 22, counted behind the command name, which may hold spaces and brackets.
        if stat.rpartition(")")[2].split()[19] == str(row.get("procStart")):
            return True
    return False


def session_reads_its_reports(worklist, prefix, projects_dir):
    """Whether a session is there to read the reports of its own agents: it wrote lately, or its process runs."""
    return session_liveness(worklist, prefix, projects_dir)[0] == "live" or session_process_runs(
        prefix
    )


def session_liveness(worklist, prefix, projects_dir, events=None):
    """(verdict, evidence). Evidence names the artifact and its age, never a bare verdict: a refusal a reader cannot check is a refusal they will route around.

    `projects_dir` is REQUIRED and may not be None (2026-12-07): omitting it skipped the transcript check, so a running peer whose only fresh artifact was its transcript read idle. A caller with no directory in hand passes `default_projects_dir(root)`; "" or an empty list still means the directory is absent, which is a stated "cannot say", not a skipped check."""
    if projects_dir is None:
        raise TypeError(
            "session_liveness: projects_dir is None; pass the transcript directory "
            "(wl_store.default_projects_dir(root)), the transcript check may not be skipped"
        )
    p = str(prefix or "")[:8]
    if not p:
        return "unknown", "no prefix given"
    # A source that cannot be read is not evidence of absence: each failure is named in the evidence of whatever verdict the remaining sources reach, so "idle" read off a broken brief file says so (agent/plans/PLAN-silent-failure-sweep.md SF4).
    unread: list[str] = []

    def said(verdict, evidence):
        return verdict, evidence + ("" if not unread else " (unread: %s)" % "; ".join(unread))

    # 1. .lastevent-<p>.json -- written on EVERY full stop, so a running session always has a fresh one.
    le = worklist.with_suffix(".lastevent-%s.json" % p)
    try:
        if le.exists():
            age_min = (time.time() - le.stat().st_mtime) / 60.0
            if age_min <= LIVE_MIN:
                return said("live", ".lastevent-%s.json written %d min ago" % (p, age_min))
    except OSError as exc:
        unread.append(".lastevent-%s.json (%s: %s)" % (p, type(exc).__name__, exc))

    # 2. the .sessions brief, the oracle the brief check already forces every live session to refresh.
    try:
        when, _txt = read_briefs(worklist).get(p, (None, ""))
        if when is not None:
            age_min = (C.utcnow() - when).total_seconds() / 60.0
            if age_min <= SESSION_BRIEF_STALE_MIN:
                return said("live", "session brief refreshed %d min ago" % age_min)
    except (OSError, ValueError, TypeError) as exc:
        unread.append("the session brief (%s: %s)" % (type(exc).__name__, exc))

    # 3. its transcript on this machine. A transcript removed between the glob and the stat raises OSError.
    try:
        h = owner_age_hours(p, projects_dir)
    except OSError as exc:
        h = None
        unread.append("its transcript (%s: %s)" % (type(exc).__name__, exc))
    if h is not None and h * 60.0 <= LIVE_MIN:
        return said("live", "transcript written %d min ago" % (h * 60.0))

    # 4. its own newest event, but only when that event came from THIS host -- a foreign host's timestamp says nothing about a process here.
    if events is None:
        events = _read_events(worklist)
    mine_host, newest, newest_host = host_hash(), "", ""
    for ev in events:
        if str(ev.get("by") or "")[:8] != p:
            continue
        at = str(ev.get("at") or "")
        if at > newest:
            newest, newest_host = at, str(ev.get("h") or "")
    if not newest:
        return said("unknown", "no events by %s in the store" % p)
    if newest_host and newest_host == mine_host:
        when = C.parse_stamp(newest)
        age_min = None if when is None else (C.utcnow() - when).total_seconds() / 60.0
        if when is None:
            unread.append("its newest event stamp `%s` does not parse" % newest[:40])
        if age_min is not None and age_min <= LIVE_MIN:
            return said("live", "wrote to the store %d min ago on this machine" % age_min)

    # REMOTE requires POSITIVE evidence of another host. Without a host stamp the honest answer is `idle` (no artifact here), not a claim about a machine this one has never seen.
    if h is None and not le.exists() and newest_host and newest_host != mine_host:
        return said(
            "remote",
            "last seen %s on another host; this machine cannot tell whether it "
            "is still running" % newest,
        )
    return said("idle", "no artifact here newer than %d min (newest event %s)" % (LIVE_MIN, newest))


def snapshot_events(fold, by="compact"):
    """The minimal, LOSSLESS set of events that folds back to `fold`.

    Extracted from compact() so the importer writes exactly what a compaction would: the same carry-over of bt/ln/upd/tr/ju (whose loss turned a justified deferral into an unjustified one, and collapsed every liveness age onto creation time) and the same lease re-emission. Two writers of this shape would drift; one is the point.
    """
    at = C.stamp_now()
    out = []
    md_retired = [r for r in getattr(fold, "retired", ()) if r["origin"] == "md"]
    md_add = [
        {"k": r["id"], "s": r["state"], "o": r["owner"], "t": r["text"], "at": r["first"]}
        for r in [*fold.items, *md_retired]
        if r["origin"] == "md"
    ]
    if md_add:
        out.append({"ev": "md", "at": at, "h": fold.md_hash, "add": md_add})
    # A retired markdown-origin row keeps its retirement: its `md` add is followed by the `tomb` carrying batch and why, since the cli branch below skips non-cli rows (review finding e1c52069.3).
    out.extend(
        {
            "ev": "tomb",
            "id": r["id"],
            "at": at,
            "by": by,
            "why": r.get("retire_why", ""),
            "batch": r.get("retire_batch", ""),
        }
        for r in md_retired
    )
    out.extend(
        [
            {
                "ev": "lineage",
                "at": e.get("at", at),
                "by": by,
                "prev": e["prev"],
                "next": e["next"],
                "via": e.get("via", ""),
                "ev_id": e.get("ev_id", ""),
                "shared": e.get("shared"),
                "prev_tx": e.get("prev_tx", ""),
                "next_tx": e.get("next_tx", ""),
            }
            for e in fold.lineage
        ]
    )
    # An ACTIVE wind-down phase survives compaction; `build` is the default and is dropped.
    out.extend(
        dict(ev)
        for ev in (getattr(fold, "phase", None) or {}).values()
        if ev.get("mode") != "build"
    )
    for r in [*fold.items, *getattr(fold, "retired", ())]:
        if r["origin"] != "cli":
            continue
        add_ev = {
            "ev": "add",
            "id": r["id"],
            "at": r["first"],
            "by": by,
            "s": r["state"],
            "o": r["owner"],
            "t": r["text"],
        }
        for key, field in (
            ("bt", "basetext"),
            ("ln", "lastnote"),
            ("tr", "triage"),
            ("ju", "just"),
        ):
            if r.get(field) and not (field == "basetext" and r["basetext"] == r["text"]):
                add_ev[key] = r[field]
        if r.get("upd") and r["upd"] != r["first"]:
            add_ev["upd"] = r["upd"]
        if r.get("lease_workers"):
            add_ev["lw"] = list(r["lease_workers"])
        if r.get("mg"):
            add_ev["mg"] = r["mg"]
        if r["state"] == "~" and r.get("retire_batch"):
            add_ev["rb"] = r["retire_batch"]
            add_ev["rw"] = r.get("retire_why", "")
        # A LIVE ARM rides its item's `add` (agent/plans/PLAN-armed-actions.md Design 1): the fold drops unknown events and this builder re-emits only what it names, so an arm left out here is lost at the first compaction. A started arm is consumed and a done or tombstoned item makes its arm inert, so neither is carried.
        _arm = r.get("arm")
        if (
            isinstance(_arm, dict)
            and _arm.get("aid")
            and not _arm.get("started_at")
            and r["state"] not in ("x", "~")
        ):
            add_ev["am"] = dict(_arm)
        out.append(add_ev)
        # ONLY FOR AN ITEM THAT IS ACTUALLY IN FLIGHT. The fold's lease arm sets
        # state = ">" unconditionally, and a DONE item that was leased at some
        # point still carries `until`/`worker` as history -- so re-emitting the lease for it RESURRECTS it. Measured on this repo's own store while verifying the importer: 39 of 189 items flipped from [x] to [>] and the open count went from 5 to 44. compact() carried the identical construction, so every compaction had been quietly reopening old work; folding both onto this one
        # builder fixes it in both places.
        if r["state"] == ">" and (r.get("until") or r.get("worker")):
            out.append(
                {
                    "ev": "lease",
                    "id": r["id"],
                    "at": r["upd"],
                    "by": by,
                    "until": r.get("until", ""),
                    "worker": r.get("worker", ""),
                    # `lnote`, not `note`: the lease's own note survives compaction (a queue lease's HELD_BY stamp lives in it) without the fold re-appending it to `text` or overwriting a later `lastnote`.
                    **({"lnote": r["lease_note"]} if r.get("lease_note") else {}),
                }
            )
    return out


# Shapes that must never reach a TRACKED file. Not an exhaustive secret detector and not sold as one: it catches the classes that have actually turned up in this repo's own artifacts, at the door, where the cost of a false positive is retyping one note.
#
# ONE TABLE, (kind, pattern). The kind is what a redaction leaves behind (`[redacted:<kind>]`) and what secret_kinds_in names, so a reader learns WHAT was there and never the value. check:ci-tracked-credentials reads this block textually (each `re.compile(r"...")`, keyed by its literal prefix) and fails when a shape here is one it cannot detect; that gate is in turn wider than this table
# was until 2026-11-24 (ASIA/AIDA/AROA ids, gho_/ghu_/ghs_/ghr_ tokens, Stripe `sk_live_`/`sk_test_` keys), so those rows are here too. The rows the gate keys on keep a literal prefix (`ghp_`, `AKIA`, ...); the widening rows open with a group, which the gate's prefix read skips rather than mistaking for an untaught shape. Keep every pattern free of a double quote and
# of a flags argument, or the gate's read stops seeing it.
#
# THE PATTERN STRING IS A CONTRACT. secret_shapes_in returns each row's `.pattern`, and the pre-push backup scan (.claude/rediacc_hooks/git/githooks.py) compares one against its own `PEM_SHAPE` to judge a header by the key body after it, so the private-key row's pattern stays the bare header. The redactor consumes the body separately (`_PEM_BLOCK_RE`).
_SECRET_SHAPES = (
    ("private-key", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY")),
    ("github-token", re.compile(r"\bghp_[A-Za-z0-9]{36}\b")),
    ("github-token", re.compile(r"\b(gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b")),
    ("github-token", re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}")),
    ("aws-key-id", re.compile(r"\bAKIA[A-Z0-9]{16}\b")),
    ("aws-key-id", re.compile(r"\b(ASIA|AIDA|AROA)[A-Z0-9]{16}\b")),
    ("slack-token", re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}")),
    ("stripe-webhook-secret", re.compile(r"\bwhsec_[A-Za-z0-9]{24,}")),
    ("api-key", re.compile(r"\bsk-[A-Za-z0-9]{32,}")),
    ("stripe-key", re.compile(r"\b(sk_live|sk_test)_[A-Za-z0-9]{20,}")),
)

_CONFLICT_RE = re.compile(r"^(<<<<<<<|=======|>>>>>>>)")


_AWS_KEY_ID_KEEP = re.compile(r"\b(AKIA|ASIA|AIDA|AROA)[0-9A-Z]{12}([0-9A-Z]{4})\b")

# A private key's header AND BODY. The header alone is a shape; the base64 lines after it are the secret, so this consumes the header (its closing dashes optional, a mangled paste still carries the body), any RFC1421 `Proc-Type:`/`DEK-Info:` lines and every base64 run of 16+ characters (a length no prose word reaches) across real or escaped newlines, plus a shorter final line when the END line follows it, up to an optional END line.
_PEM_BLOCK_RE = re.compile(
    r"-----BEGIN [A-Z ]*PRIVATE KEY-*"
    r"(?:(?:\s|\\[nr])*(?:(?:Proc-Type|DEK-Info):[^\n\\]*|[A-Za-z0-9+/=]{16,}))*"
    r"(?:(?:\s|\\[nr])*[A-Za-z0-9+/=]{1,15}(?=(?:\s|\\[nr])*-----END))?"
    r"(?:(?:\s|\\[nr])*-----END [A-Z ]*PRIVATE KEY-----)?"
)


def redact_secret_shapes(text):
    """`text` with every secret shape replaced: an AWS key id keeps its prefix and last four characters (enough to tell keys apart, and too short for any detector to read as an id), a private key loses its body with its header, any other shape becomes `[redacted:<kind>]`."""
    out = _AWS_KEY_ID_KEEP.sub(r"\1...\2", str(text))
    out = _PEM_BLOCK_RE.sub("[redacted:private-key]", out)
    for kind, shape in _SECRET_SHAPES:
        out = shape.sub("[redacted:%s]" % kind, out)
    return out


def _redact_walk(v):
    """(`v` with every string redacted, whether anything changed). Keys, nested values, lists and tuples are all walked; a changed container comes back as a dict or list, the shape json writes anyway."""
    if isinstance(v, str):
        if not secret_shapes_in(v):
            return v, False
        return redact_secret_shapes(v), True
    if isinstance(v, dict):
        pairs = [(_redact_walk(k), _redact_walk(x)) for k, x in v.items()]
        if not any(kc or xc for (_, kc), (_, xc) in pairs):
            return v, False
        return {k: x for (k, _), (x, _) in pairs}, True
    if isinstance(v, (list, tuple)):
        items = [_redact_walk(x) for x in v]
        if not any(c for _, c in items):
            return v, False
        return [x for x, _ in items], True
    return v, False


def _redact_secret_shapes(ev):
    """Redact one event in place. Walks the DECODED strings rather than the serialized JSON: a token right after a newline sits behind a `\\n` escape in JSON text, where `\\b` sees no word boundary, and a private key's body spans newlines only the decoded string shows."""
    clean, changed = _redact_walk(ev)
    if changed:
        ev.clear()
        ev.update(clean)


def _redact_payloads(payloads):
    """The payload list every tracked append writes: dicts redacted IN PLACE (so a journal twin written from the same list is clean too), a bare string replaced."""
    out = []
    for p in payloads:
        if isinstance(p, dict):
            _redact_secret_shapes(p)
            out.append(p)
        else:
            out.append(_redact_walk(p)[0])
    return out


def _store_line(ev):
    """One redacted JSONL line, for every writer that serializes events itself (compaction, the legacy import, the markdown sync) instead of going through `_append_lines`. On 2026-11-10 `compact` re-published an AWS key id from an item added before the door existed, because these writers each called json.dumps on their own."""
    if isinstance(ev, dict):
        _redact_secret_shapes(ev)
    return json.dumps(ev, separators=(",", ":")) + "\n"


def secret_shapes_in(text):
    """Which secret shapes a string carries, as each row's pattern string (the pre-push scan keys on the private-key one). Names the SHAPE, never the match: echoing the value back is the thing being prevented."""
    s = str(text or "")
    return list(dict.fromkeys(r.pattern for _kind, r in _SECRET_SHAPES if r.search(s)))


def secret_kinds_in(text):
    """Which secret KINDS a string carries, each once: the names a redaction leaves behind, for a message a person reads."""
    s = str(text or "")
    return list(dict.fromkeys(kind for kind, r in _SECRET_SHAPES if r.search(s)))


def compact_store(worklist, root=None, me=None, projects_dir=None):
    """Compact the TRACKED store: one snapshot, and only files nobody else can still be appending to are cleared.

    THE HAZARD, and why this is not just "rewrite the directory". Each file in agent/worklist/ belongs to a different session, possibly on a different machine. Rewriting one that a LIVE peer is appending to loses whatever it wrote between this read and this write -- silently, because an append to a file that has since been replaced simply lands in the old inode or past the
    truncation point.

    So: the fold is GLOBAL (an item added by one session and ticked by another only folds correctly when every file is read), the snapshot is written to the compactor's own file, and the ONLY files cleared are this session's own and those whose writer is demonstrably not live. A live peer's file is left exactly as it is; its events then simply outrank the snapshot's, which is
    correct, because they are the newer truth.

    The snapshot's `add` events carry each item's ORIGINAL `first` timestamp, so a straggling event from a peer sorts after them and still wins.
    """
    if root is None:
        root = C.project_root(C.project_start())
    if projects_dir is None:
        projects_dir = default_projects_dir(root)
    d = store_dir(root)
    try:
        files = sorted(d.glob("*.jsonl"))
    except OSError:
        return
    if not files:
        return
    me8 = agent_session_slug((me or C.resolve_session_id() or "compact")[:8])
    fold = load(worklist, sync=False)
    events = _read_events(worklist, root)
    dead_h = dead_hours()
    keep, clear = [], []
    for f in files:
        writer = f.stem
        # epics.jsonl is a sidecar in this directory, not a writer's event log: the fold never carries it, so clearing it would destroy every epic.
        if writer == "epics":
            continue
        if writer == me8 or writer.startswith("_"):
            clear.append(f)
            continue
        verdict, why = session_liveness(worklist, writer, projects_dir, events)
        newest = ""
        for ev in events:
            if str(ev.get("by") or "")[:8] == writer and str(ev.get("at") or "") > newest:
                newest = str(ev.get("at") or "")
        old_enough = True
        if newest:
            when = C.parse_stamp(newest)
            # An unparseable stamp cannot prove the writer old, so its sidecar is kept, and the kept row says why.
            old_enough = when is not None and (C.utcnow() - when).total_seconds() / 3600.0 >= dead_h
            if when is None:
                why = "%s; its newest event stamp `%s` does not parse, so its age is unknown" % (
                    why,
                    newest[:40],
                )
        if verdict in ("idle", "remote", "unknown") and old_enough:
            clear.append(f)
        else:
            keep.append((f, verdict, why))

    payload = snapshot_events(fold, by="compact")
    for ev in payload:
        ev.setdefault("h", host_hash())
    target = writer_path(me8, root)
    # W12 P2.6: POINTER STAMPS for every file about to be replaced or unlinked. These files are TRACKED, so a committed one's blob is already in the object database and survives the unlink -- but only if somebody wrote the id down first, and until now nobody did. Computed BEFORE the rewrite, printed after it, and each line says whether the pointer actually resolves: an id over
    # bytes that were never committed is not a promise of recovery, and saying `git show` about it would be a recovery recipe that returns nothing.
    stamps = []
    with contextlib.suppress(Exception):
        import wl_planrec as _R

        # dict.fromkeys, not a set: the compactor's OWN file is in `clear` and is also the target, and printing it twice reads as two different files.
        for f in dict.fromkeys([*clear, target]):
            # PER FILE, so one store file living outside the repo (the WORKLIST_STORE_DIR override a test fixture uses) costs its own stamp and not every other file's.
            with contextlib.suppress(Exception):
                if f.exists():
                    stamps.append(_R.pointer_stamp(root, str(f.relative_to(root)))[2])
    with open(events_lock_path(worklist), "w") as lock:
        _flock(lock, LOCK_EX)
        fd, tmp = tempfile.mkstemp(dir=str(d), prefix="compact")
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            for ev in payload:
                f.write(_store_line(ev))
        os.replace(tmp, target)
        for f in clear:
            if f == target:
                continue
            with contextlib.suppress(OSError):
                f.unlink()
    print(
        "event log: compacted %d file(s) into %s (%d event(s) for %d item(s))"
        % (len(clear), target.name, len(payload), len(fold.items))
    )
    for line in stamps:
        print("  pointer: %s" % line)
    for f, verdict, why in keep:
        print("  kept %s: writer is %s (%s)" % (f.name, verdict, why))


def doctor(root=None):
    """(problems, files, events) over the tracked store.

    WHAT IT EXISTS TO CATCH, all three of which are silent by default:
      * a merge conflict left in a store file -- `_read_events` skips
        unparseable lines by contract, so `<<<<<<<` costs you events and says
        nothing at all;
      * a torn or garbage line, same silence;
      * a secret-shaped string, which matters now in a way it never did in
        TMPDIR: these files are committed and pushed.
    """
    problems, nfiles, nevents = [], 0, 0
    d = store_dir(root)
    try:
        files = sorted(d.glob("*.jsonl"))
    except OSError as exc:
        return ["cannot read %s (%s)" % (d, exc)], 0, 0
    for f in files:
        nfiles += 1
        try:
            lines = f.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError as exc:
            problems.append("%s: unreadable (%s)" % (f.name, exc))
            continue
        for i, line in enumerate(lines, 1):
            if not line.strip():
                continue
            if _CONFLICT_RE.match(line):
                problems.append(
                    "%s:%d: merge conflict marker -- resolve by UNION (keep both "
                    "sides, delete the markers); the fold sorts by timestamp, so "
                    "the union of two histories is a valid history" % (f.name, i)
                )
                continue
            try:
                ev = json.loads(line)
            except ValueError:
                problems.append(
                    "%s:%d: unparseable, so this event is SKIPPED on every read" % (f.name, i)
                )
                continue
            if not isinstance(ev, dict):
                problems.append("%s:%d: not a JSON object" % (f.name, i))
                continue
            nevents += 1
            shapes = secret_shapes_in(line)
            if shapes:
                problems.append(
                    "%s:%d: carries a secret-shaped string (%s) and this file is "
                    "TRACKED -- rotate it, then rewrite the line" % (f.name, i, ", ".join(shapes))
                )
    return problems, nfiles, nevents


def import_legacy(worklist, again=False, root=None):
    """Snapshot the legacy TMPDIR log into the tracked store, once per host.

    THE MOVE IS GAP-FREE WITHOUT THIS, and that is exactly why it is a separate verb rather than something that happens on its own. `_read_events` unions the legacy file, so every open item keeps blocking from the moment the code changes; what the union does NOT do is make that history portable, because it lives in TMPDIR on one machine. This is the step that puts it in git.

    Per host, because two machines each have their own TMPDIR log and a shared filename would collide; the host hash keeps them apart and the union folds both. The legacy file is RENAMED rather than deleted -- an import that got something wrong should be recoverable from the bytes it read.
    """
    if root is None:
        root = C.project_root(C.project_start())
    legacy = events_path(worklist)
    if not legacy.exists():
        return None, "no legacy log at %s; nothing to import" % legacy
    target = store_dir(root) / ("_import-%s.jsonl" % host_hash())
    if target.exists() and not again:
        return None, (
            "%s already exists, so this host has been imported; pass --again to "
            "redo it (the existing file is left in place)" % target
        )
    fold = load(worklist, sync=False)
    payload = snapshot_events(fold, by="import")
    for ev in payload:
        ev.setdefault("h", host_hash())
    target.parent.mkdir(parents=True, exist_ok=True)
    with open(target, "w", encoding="utf-8") as f:
        for ev in payload:
            f.write(_store_line(ev))
    # Journalled too: the legacy log is renamed below, so a branch without this file would otherwise hold no copy of it at all.
    _journal_append(target, payload, root)
    moved = legacy.with_suffix(".jsonl.imported-%s" % re.sub(r"[^0-9A-Za-z]", "", C.stamp_now()))
    try:
        legacy.rename(moved)
    except OSError as exc:
        return target, "wrote %s but could NOT rename %s (%s): it is still being read" % (
            target,
            legacy,
            exc,
        )
    return target, "imported %d item(s) and %d lineage edge(s) into %s; legacy log kept at %s" % (
        len([e for e in payload if e.get("ev") == "add"]),
        len(fold.lineage),
        target,
        moved,
    )


def migrate_candidates(worklist, fold, me, projects_dir=None, events=None, root=None):
    """Sessions with un-migrated remaining work that are not demonstrably live.

    Returns a list of dicts, richest first: the operator picks from this and nothing moves until they do. `root` is the store's checkout root; a worklist path cannot be turned back into one, so a caller that is not standing in the store's project passes it, and the transcript directory and the branch lookup follow it (the cwd's project when None).
    """
    if root is None:
        root = C.project_root(C.project_start())
    if projects_dir is None:
        projects_dir = default_projects_dir(root)
    me8 = str(me or "")[:8]
    mine = {me8} | set(fold.aliases_of(me8) if hasattr(fold, "aliases_of") else [])
    if events is None:
        events = _read_events(worklist, root)
    already = {str((r.get("mg") or {}).get("from") or "") for r in fold.items if r.get("mg")}
    handed = set()
    for ev in events:
        if str(ev.get("ev") or "") == "brief" and ev.get("about"):
            handed.add(str(ev["about"])[:8])

    by_owner = {}
    for rec in fold.items:
        st = rec.get("state", " ")
        if st not in (" ", ">", "?"):
            continue
        owner = str(rec.get("owner") or "")[:8]
        rid = str(rec.get("id") or "")
        if not owner or owner in mine or rid in already:
            continue
        by_owner.setdefault(owner, []).append((rid, rec))

    my_branch = _branch_of(root)

    def _newest_branch_host(owner):
        newest, branch, hh = "", "", ""
        for ev in events:
            if str(ev.get("by") or "")[:8] != owner:
                continue
            at = str(ev.get("at") or "")
            if at > newest:
                newest, branch, hh = at, str(ev.get("br") or ""), str(ev.get("h") or "")
        return newest, branch, hh

    def _host_label(hh):
        # AN EVENT WITH NO HOST STAMP IS NOT "ANOTHER HOST". Every event written before the tracked store existed carries no `h`, and calling those foreign would tell the operator a session ran somewhere it did not.
        return (
            "this machine" if hh == host_hash() else ("another host" if hh else "host unrecorded")
        )

    out = []
    for owner, items in by_owner.items():
        verdict, why = session_liveness(worklist, owner, projects_dir, events)
        if verdict in ("live", "unknown"):
            continue
        newest, branch, hh = _newest_branch_host(owner)
        counts = {"open": 0, "inflight": 0, "deferred": 0}
        for _rid, rec in items:
            counts[{" ": "open", ">": "inflight", "?": "deferred"}[rec["state"]]] += 1
        out.append(
            {
                "prefix": owner,
                "verdict": verdict,
                "evidence": why,
                "counts": counts,
                "newest": newest,
                "branch": branch,
                "host": _host_label(hh),
                "handed_off": owner in handed,
                "next_action": agent_next_action(root, owner),
                "plans": [],
                "items": [
                    {"id": rid, "state": rec["state"], "text": brief_text(rec)[:160]}
                    for rid, rec in sorted(items, key=lambda kv: kv[0])
                ],
            }
        )

    # A session that ticks every worklist item before dying is invisible to the loop above even with real, undone work still named in its own documents: `by_owner` only ever contains owners with an OPEN/in-flight/ deferred ITEM. Walk every agent/<prefix>/ directory too, so a live STATE.md "## Next action" -- left behind with zero worklist rows to show for it -- still surfaces. This
    # is additive: an owner already covered above is enriched with `next_action` up there, never duplicated down here. Unlike an item, a STATE.md section never gets ticked, so nothing bounds how long it keeps surfacing here on its own. NOT `WORKLIST_DEAD_HOURS` (24h): that constant answers "is this session's process still alive", a different question, and reusing it here made the
    # fallback nearly unusable -- a session must be both dead (typically >24h quiet, or it would not need migrating at all) and have written its STATE.md within the last 24h to pass both checks, which is close to the same instant. Measured live 2026-09-16: session 8f55d4f0's STATE.md, 52.8h old, named real unfinished work ("batch 9 is running") and was silently excluded.
    # `WORKLIST_ARCHIVE_HOURS` (168h/7 days) is this file's existing constant
    # for "too stale to act on", but measured too tight for this exact case:
    # 8f55d4f0's own transcript-based age is 187h (~7.8 days), one week plus change, and the skill's own text says WEEKS plural. A dedicated, larger constant avoids re-tuning `WORKLIST_ARCHIVE_HOURS` for an unrelated tombstoning purpose it already serves correctly.
    stale_h = float(os.environ.get("WORKLIST_HANDOFF_STALE_HOURS", "720"))
    covered = set(by_owner) | mine
    for d in agent_session_dirs(root):
        owner = d.name[:8]
        if owner in covered:
            continue
        na = agent_next_action(root, owner)
        if not na:
            continue
        age_h = owner_age_hours(owner, projects_dir)
        if age_h is None:
            try:
                age_h = (time.time() - (d / "STATE.md").stat().st_mtime) / 3600.0
            except OSError:
                age_h = None
        if age_h is not None and age_h >= stale_h:
            continue
        verdict, why = session_liveness(worklist, owner, projects_dir, events)
        if verdict in ("live", "unknown"):
            continue
        newest, branch, hh = _newest_branch_host(owner)
        out.append(
            {
                "prefix": owner,
                "verdict": verdict,
                "evidence": why,
                "counts": {"open": 0, "inflight": 0, "deferred": 0},
                "newest": newest,
                "branch": branch,
                "host": _host_label(hh),
                "handed_off": owner in handed,
                "next_action": na,
                "plans": [],
                "items": [],
            }
        )

    # THIRD PASS: committed plans with open work whose owner is neither this session nor verifiably live. ADDITIVE ONLY -- an owner already in `out` (from a worklist item or a STATE.md handoff) is ENRICHED with its plans, never duplicated; an owner present only because of a plan gets a fresh, all-zero-counts candidate row. See `plan_candidates` for why this has no time cutoff and
    # why FINISHED_STATES, not `in_scope_status`, is the filter.
    by_prefix = {c["prefix"]: c for c in out}
    for owner, plans in plan_candidates(root).items():
        if owner in mine:
            continue
        if owner in by_prefix:
            by_prefix[owner]["plans"] = plans
            continue
        verdict, why = session_liveness(worklist, owner, projects_dir, events)
        if verdict in ("live", "unknown"):
            continue
        newest, branch, hh = _newest_branch_host(owner)
        row = {
            "prefix": owner,
            "verdict": verdict,
            "evidence": why,
            "counts": {"open": 0, "inflight": 0, "deferred": 0},
            "newest": newest,
            "branch": branch,
            "host": _host_label(hh),
            "handed_off": owner in handed,
            "next_action": agent_next_action(root, owner),
            "plans": plans,
            "items": [],
        }
        out.append(row)
        by_prefix[owner] = row

    out.sort(
        key=lambda c: (
            0 if c["branch"] == my_branch else 1,
            0 if c["host"] == "this machine" else 1,
            c["newest"],
        )
    )
    return out


def plan_candidates(root):
    """{owner8: [{"rel", "status", "open", "ticked"}]}: committed plans carrying open work whose declared owner is neither this session nor verifiably live.

    THE GAP THIS CLOSES. Measured 2026-09-17: 96 `agent/PLAN-*.md` files exist, 15 carry open boxes, 151 open boxes total -- 99 of them owned by a session `migrate_candidates` above already treats as idle, and none of them named anywhere `--candidates` prints. `wl_checks.plan_drift_rows` and `wl_planfile.plan_rows` both answer "does THIS session's own plan need attention" by design
    (`C.owned_by_me` gates both), so neither can answer "what committed, undone design exists that nobody live is driving". This is the one place that answers it, and `migrate_candidates` is its only caller.

    SOURCED FROM THE CENSUS, NOT A FRESH SCAN. `wl_planindex.index_census` is the same cache `plans_block` already trusts every SessionStart; scanning the directory again here would be a second, driftable answer to "how many plans exist". `wl_planindex` imports THIS module at its own top, so importing it back at module level here would cycle -- deferred into the function body, same
    reason `wl_planindex.census_rows` gives for deferring its own `wl_checks` import.

    FILTERED TO `open > 0` AND STATUS NOT IN `wl_planfile.FINISHED_STATES` -- deliberately NOT `in_scope_status`, which also excludes NOT_STARTED_STATES (`draft`). Measured: `draft` is this repo's default header on a plan under active execution (6 of 8 box-carrying plans use it, hiding 72 of 88 open boxes), so filtering by `in_scope_status` would hide most of the very work this
    exists to surface.

    NO TIME CUTOFF, unlike the STATE.md fallback above. A plan candidate clears itself three ways instead: its owner goes live, its status becomes finished, or its last box is ticked -- there is no volatile cursor here to age out.

    `plan_owner` (a real file read) runs only over the short list the census already narrowed to box-carrying, in-scope plans -- never over all 96.
    """
    # wl_checks imports wl_planindex, which imports wl_store (this module), so importing any of the three at module level here would cycle.
    import wl_checks
    import wl_planfile
    import wl_planindex

    min_open = int(os.environ.get("WORKLIST_MIGRATE_PLAN_MIN_OPEN", "1"))
    rows, state, _detail = wl_planindex.index_census(root)
    if state != wl_planindex.CENSUS_FRESH:
        rows = wl_planindex.census_rows(root)

    out = {}
    for rel, status, _lines, open_n, ticked_n, _size in rows:
        if open_n < min_open or status in wl_planfile.FINISHED_STATES:
            continue
        owner = wl_checks.plan_owner(root, rel)
        if not owner:
            continue
        out.setdefault(owner, []).append(
            {"rel": rel, "status": status, "open": open_n, "ticked": ticked_n}
        )
    for plans in out.values():
        plans.sort(key=lambda p: p["rel"])
    return out


def migrate_items(worklist, fold, me, prev, projects_dir=None, events=None, root=None):
    """Re-tag prev's remaining items to me. (moved, refused) or raises ValueError.

    RE-TAG, not alias: the operator chose it, and it has the property that matters here -- after the move the items are MINE, so the Stop hook blocks on them exactly as it would on work I typed myself. An alias would have left them owned by a session that no longer exists.

    The originals are ticked `[x]` with a note naming the new id. Nothing is deleted and nothing is rewritten; both facts stay in an append-only log, so the history still says who really did the work.
    `root` is the store's checkout root (see `migrate_candidates`); the cwd's project when None.
    """
    if root is None:
        root = C.project_root(C.project_start())
    if projects_dir is None:
        projects_dir = default_projects_dir(root)
    me8, prev8 = str(me or "")[:8], str(prev or "")[:8]
    if not me8 or not prev8:
        raise ValueError("both a session and a predecessor are required")
    mine = {me8} | set(fold.aliases_of(me8) if hasattr(fold, "aliases_of") else [])
    if prev8 in mine:
        raise ValueError(
            "%s is already yours (same session, or a proven lineage edge); "
            "there is nothing to migrate" % prev8
        )
    if events is None:
        events = _read_events(worklist, root)
    verdict, why = session_liveness(worklist, prev8, projects_dir, events)
    if verdict == "live":
        raise ValueError(
            "%s is LIVE here (%s). Migrating would move work out from under a "
            "running session. Re-check with the same rule once it stops." % (prev8, why)
        )
    if verdict == "unknown":
        raise ValueError("no events by %s in the store (%s)" % (prev8, why))

    already = {str((r.get("mg") or {}).get("from") or "") for r in fold.items if r.get("mg")}
    at = C.stamp_now()
    payloads, moved, refused = [], [], []
    for rec in sorted(fold.items, key=lambda r: str(r.get("id") or "")):
        rid = str(rec.get("id") or "")
        if str(rec.get("owner") or "")[:8] != prev8:
            continue
        st = rec.get("state", " ")
        if st not in (" ", ">", "?"):
            continue
        if rid in already:
            refused.append((rid, "already migrated"))
            continue
        text = str(rec.get("text") or "")
        new_id = new_item_id(text + at + rid)
        note = "migrated from #%s (%s)" % (rid, prev8)
        if st == ">":
            # THE LEASE IS NOT CARRIED. Its worker was a background task of the PREVIOUS session, on the previous machine; re-leasing would claim a live worker that cannot exist and stop the liveness ladder from ever asking about it.
            note += "; lease on worker:%s reset by migration" % (rec.get("worker") or "?")
        add = {
            "ev": "add",
            "id": new_id,
            "at": at,
            "by": me8,
            "s": "?" if st == "?" else " ",
            "o": me8,
            "t": text,
            "bt": str(rec.get("basetext") or text),
            "ln": (note + (": " + str(rec.get("lastnote"))) if rec.get("lastnote") else note)[:400],
            "mg": {
                "from": rid,
                "o": prev8,
                "first": str(rec.get("first") or ""),
                "was": st,
                "worker": str(rec.get("worker") or ""),
                "until": str(rec.get("until") or ""),
            },
        }
        if st == "?":
            # THE DEFERRAL WINDOW IS PRESERVED, which is the whole point of carrying `upd`: a [?] whose clock restarted would hand the operator's default another full window before it executes.
            add["upd"] = str(rec.get("upd") or at)
        if rec.get("triage"):
            add["tr"] = rec["triage"]
        if rec.get("just"):
            add["ju"] = rec["just"]
        payloads.append(add)
        payloads.append(
            {
                "ev": "state",
                "id": rid,
                "at": at,
                "by": me8,
                "s": "x",
                "note": "migrated to #%s (%s) by /r-migrate" % (new_id, me8),
                "mg": {"to": new_id},
            }
        )
        moved.append((rid, new_id, st))
    if payloads:
        payloads.append(
            {"ev": "brief", "by": me8, "about": prev8, "at": at, "t": "handed off to %s" % me8}
        )
        append_events(worklist, payloads, writer=me8)
    return moved, refused


#: A worklist item cited from plan prose: `#` and 8 to 12 hex digits, not glued to a longer word. Ids are 8 (CLI) or 12 (migrated markdown) characters.
PLAN_ITEM_CITE_RE = re.compile(r"(?<![0-9A-Za-z_])#([0-9a-f]{8,12})(?![0-9A-Za-z_])")


def plan_cited_item_ids(root):
    """Every worklist item id a plan under `agent/` cites as `#<id>` (a `Ruling:` header, a `dropped by ruling #<id>` line, a box's new home). Drafts included: a citation in a plan a session is still writing must resolve as much as one in a committed plan. Unreadable files are skipped."""
    cited = set()
    for path in agent_plan_files(root):
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        cited.update(PLAN_ITEM_CITE_RE.findall(text))
    return cited


def cleanup_dead_sessions(worklist, fold, session_id, projects_dir, root=None):
    """Tombstone dead sessions' items. Markdown lines are flipped to `~` IN PLACE (os.pwrite of one byte, v4 discipline: file length only grows, so racing appends are safe); CLI-origin items get a `tomb` event. Returns (archived_lines, orphaned_lines, changed).

    AN ITEM A PLAN CITES IS NEVER TOMBSTONED (#28742604).
    A plan's `Ruling:` and `dropped by ruling #<id>` lines resolve against the store with tombstones dropped (`wl_planfile.store_item_states`), so archiving a closed ruling item turned every box it released back into a binding: the 2026-11-26 archive of 725 dead-session items dropped `#d969cb29`, which `PLAN-ci-quick-cpu-scheduling.md` and `PLAN-stop-hook-refactor-enforcement.md` cite, and check:ci-plan-bindings went red until the ruling was re-recorded under a new id.
    A cited item is left in place, neither archived nor reported as orphaned.
    The plan scan runs once, at the first item whose dead owner is past WORKLIST_DEAD_HOURS (an archive or an orphan candidate alike, since a cited item is spared from both), so a stop with no such item reads no plan. A scan that fails (root resolution, the plan listing) fails closed: every item counts as cited and the stop archives and orphans nothing, since an empty citation set would tombstone every ruling item a plan names."""
    dead_h = dead_hours()
    archive_h = float(os.environ.get("WORKLIST_ARCHIVE_HOURS", "168"))
    archived, orphaned, changed = [], [], False
    ages = {}
    cited_box: list[set[str] | None] = []

    def age_of(owner):
        if owner not in ages:
            ages[owner] = owner_age_hours(owner, projects_dir)
        return ages[owner]

    def cited(item_id):
        if not cited_box:
            try:
                base = root if root is not None else C.project_root(C.project_start())
                cited_box.append(plan_cited_item_ids(pathlib.Path(base)))
            except Exception as exc:
                # Any failure, not only I/O and parse errors: an exception escaping here would leave cleanup_dead_sessions instead of failing closed (review 59c0e156.1).
                sys.stderr.write(
                    "worklist: dead-session archive skipped, plan citation scan failed: %s: %s\n"
                    % (type(exc).__name__, exc)
                )
                cited_box.append(None)
        return cited_box[0] is None or item_id in cited_box[0]

    # CLI-origin items: same policy, expressed as events.
    for rec in fold.items:
        owner = rec["owner"]
        if rec["origin"] != "cli" or owner is None or C.owned_by_me(owner, session_id):
            continue
        age = age_of(owner)
        if age is None or age < dead_h:
            continue
        if cited(rec["id"]):
            continue
        if rec["state"] == "x" or age >= archive_h:
            tomb_item(
                worklist,
                (session_id or "unknown")[:8],
                rec["id"],
                "owner %s dead ~%dh" % (owner, age),
            )
            archived.append(
                "%s   (was [%s], owner %s dead ~%dh)" % (rec["line"], rec["state"], owner, age)
            )
            changed = True
        else:
            orphaned.append("%s   (owner dead ~%dh)" % (rec["line"], age))

    # Markdown lines: the v4 in-place byte flip, verbatim.
    if worklist.exists():
        data = worklist.read_bytes()
        flips, offset = [], 0
        for raw in data.split(b"\n"):
            line_start, offset = offset, offset + len(raw) + 1
            try:
                line = raw.decode("utf-8")
            except UnicodeDecodeError:
                continue
            m = C.ITEM.match(line)
            if not m:
                continue
            state, owner = m.group("state"), m.group("owner")
            if owner is None or C.owned_by_me(owner, session_id):
                continue  # untagged or mine: never auto-archived
            age = age_of(owner)
            if age is None or age < dead_h:
                continue  # unknown or alive
            if cited(item_key(owner, line[m.end() :].strip())):
                continue  # a plan cites it: archiving would break that citation
            bracket = raw.find(b"[")
            if bracket < 0 or raw[bracket + 1 : bracket + 2] != state.encode():
                continue
            if state == "x" or age >= archive_h:
                flips.append((line_start + bracket + 1, state.encode(), line.strip(), owner, age))
            else:
                orphaned.append("%s   (owner dead ~%dh)" % (line.strip(), age))
        if flips:
            lock_path = str(worklist) + ".lock"
            with open(lock_path, "w") as lock:
                try:
                    _flock(lock, LOCK_EX | LOCK_NB)
                except OSError:
                    return archived, orphaned, changed  # another cleaner holds it
                with open(worklist, "r+b") as f:
                    current = f.read()
                    for pos, expected, text, owner, age in flips:
                        # Re-verify under the lock: offsets of existing lines never move (no-truncate invariant), but another cleaner may have flipped this byte already.
                        if len(current) > pos and current[pos : pos + 1] == expected:
                            os.pwrite(f.fileno(), b"~", pos)
                            archived.append(
                                "%s   (was [%s], owner %s dead ~%dh)"
                                % (text, expected.decode(), owner, age)
                            )
                            changed = True
                if changed:
                    stamp = C.stamp_now()
                    note = (
                        "- NOTE cleanup %s: tombstoned %d dead-session item(s) "
                        "(state -> [~]); compact with worklist.py --compact\n"
                        % (stamp, len(archived))
                    )
                    with open(worklist, "a") as f:
                        f.write(note)
    return archived, orphaned, changed


# ---- compact ----------------------------------------------------------------


def compact(worklist):
    """Operator-run. Drops `[~]` markdown lines (the v5 behavior, verbatim: exclusive blocking lock, size re-check, atomic replace), then rewrites the event log to the minimal set reproducing the current fold, under the events lock so appenders serialize against it.

    "Minimal" means minimal EVENTS, not minimal information: the retained `add` carries the derived display identity, triage verdict and deferral justification forward, because those are folded state that no surviving event would otherwise reproduce."""
    tomb = re.compile(r"^\s*-\s*\[~\]")
    if worklist.exists():
        lock_path = str(worklist) + ".lock"
        with open(lock_path, "w") as lock:
            _flock(lock, LOCK_EX)
            done = False
            for _ in range(5):
                data = worklist.read_bytes()
                lines = data.decode("utf-8").splitlines(keepends=True)
                kept = [ln for ln in lines if not tomb.match(ln)]
                dropped = len(lines) - len(kept)
                if dropped == 0:
                    print("nothing to compact: 0 tombstones")
                    done = True
                    break
                fd, tmp = tempfile.mkstemp(dir=str(worklist.parent), prefix=worklist.name)
                with os.fdopen(fd, "w") as f:
                    f.writelines(kept)
                if worklist.stat().st_size == len(data):  # no append landed since read
                    os.replace(tmp, worklist)
                    print("compacted: dropped %d tombstoned line(s)" % dropped)
                    done = True
                    break
                os.unlink(tmp)  # an append raced us; re-read and retry
            if not done:
                print("gave up after 5 attempts: file kept changing (sessions active?)")
    else:
        print("nothing to compact: %s absent" % worklist)

    # Event-log compaction: fold, then rewrite as one snapshot-shaped set.
    ep = events_path(worklist)
    if not ep.exists():
        compact_store(worklist)
        return
    with open(events_lock_path(worklist), "w") as lock:
        _flock(lock, LOCK_EX)
        # sync=False, DELIBERATELY: load(sync=True) takes this same flock on a
        # second fd, and flock conflicts across fds within one process, so a sync here deadlocks against ourselves (found by tracing, missed by
        # case 78 whose fixture had no events file yet; the suite now drives
        # this path with one). The read-only overlay folds any unsynced markdown state in memory, and the rewrite below records it with the current markdown hash, so nothing raced is lost.
        fold = load(worklist, sync=False)
        # ONE SNAPSHOT BUILDER, shared with import_legacy. This was a second hand-rolled copy, and the copies had already diverged in the way that matters: it re-emitted a lease for any item carrying `until`/`worker`, which the fold reads as state ">", so every compaction quietly reopened work that was already done. Measured on this repo's own store while verifying the importer: 39
        # of 189 items would have flipped from [x] to [>], taking the open count from 5 to 44.
        out = snapshot_events(fold, by="compact")
        fd, tmp = tempfile.mkstemp(dir=str(ep.parent), prefix=ep.name)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            for ev in out:
                f.write(_store_line(ev))
        os.replace(tmp, ep)
        print("events log compacted to %d record(s)" % len(out))


# ---- briefs / loop / agent-state (agent/<session>/STATE.md) -----------------


def read_briefs(worklist):
    """{prefix: (datetime_or_None, text)} from <worklist>.sessions.

    Format, one per line:  <prefix> <ISO8601Z> <=200 chars of what you are doing
    Last line for a prefix wins, so refreshing is an append, never a rewrite -- the same lost-update discipline the item store uses."""
    p = briefs_path(worklist)
    out = {}
    if not p.exists():
        return out
    try:
        lines = p.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return out
    for line in lines:
        parts = line.strip().split(None, 2)
        if len(parts) < 2:
            continue
        prefix, stamp = parts[0], parts[1]
        text = parts[2] if len(parts) > 2 else ""
        out[prefix] = (C.parse_stamp(stamp), text[:SESSION_BRIEF_MAX])
    return out


# How often the hook re-stamps a brief it writes itself. Well inside SESSION_BRIEF_STALE_MIN, so a live session never reads as absent to `sole_live_session` or peer listing.
AUTO_BRIEF_RESTAMP_MIN = 30


def auto_brief(worklist, root, session_id, fold):
    """Stamp this session's brief from facts the hook holds, and return the text written ("" when the current one is fresh).

    Since 2026-09-24 (agent/plans/PLAN-stop-hook-continuity.md P1.1) the hook writes the brief rather than demanding one every 90 minutes: its V_BRIEF justification, "other sessions share this worktree", is gone with the single-terminal ruling and the messaging removal, and a hook that is running is stronger liveness evidence than a hand-typed sentence. The text is the first line of `## Next
    action` in this session's STATE.md, else the newest in-flight item. A manual `--brief` younger than AUTO_BRIEF_RESTAMP_MIN is left alone."""
    me8 = (session_id or "")[:8]
    if not me8:
        return ""
    for prefix, (when, _t) in read_briefs(worklist).items():
        if (
            session_id.startswith(prefix)
            and when is not None
            and (C.utcnow() - when).total_seconds() / 60.0 < AUTO_BRIEF_RESTAMP_MIN
        ):
            return ""
    text = ""
    for raw in agent_next_action(root, me8).splitlines():
        step = re.sub(r"^\s*(?:[-*]|\d+[.)])\s*", "", raw).strip()
        if step:
            text = step
            break
    if not text:
        flying = sorted(
            (
                r
                for r in getattr(fold, "items", []) or []
                if r.get("state") == ">" and C.owned_by_me(r.get("owner"), session_id)
            ),
            key=lambda r: str(r.get("upd") or ""),
        )
        text = brief_text(flying[-1]) if flying else "(no ## Next action and nothing in flight)"
    text = " ".join(str(text).split())[:SESSION_BRIEF_MAX]
    try:
        with open(briefs_path(worklist), "a", encoding="utf-8") as fh:
            fh.write("%s %s %s\n" % (me8, C.stamp_now(), text))
    except OSError:
        return ""
    return text


def sole_live_session(worklist, session_id):
    """True iff THIS session is the only one with a fresh .sessions brief.

    Reuses the existing liveness oracle rather than inventing one: the brief check forces every live session to refresh within SESSION_BRIEF_STALE_MIN, so a stale or absent brief is real absence. No brief at all returns False -- solitude is unproven, and the brief violation is already firing anyway."""
    now = C.utcnow()
    live = [
        prefix
        for prefix, (when, _t) in read_briefs(worklist).items()
        if when is not None and (now - when).total_seconds() / 60.0 <= SESSION_BRIEF_STALE_MIN
    ]
    return len(live) == 1 and bool(session_id) and session_id.startswith(live[0])


def loop_state(worklist, session_id):
    """('none'|'ok'|'overdue', next_fire_or_None, label, others_text, count).

    HISTORICAL: this record predates the Stop event carrying the full cron expansion. `session_crons` now includes each task's schedule AND prompt, so the live truth is computable (wl_core.cron_next) and the checks that matter prefer it. This declared record survives ONLY as the fallback for contexts with no event in hand (the CLI) and for the declared-vs-live divergence check;
    its stamped next-fire goes stale on write, which is why nothing reports it when a live schedule is visible."""
    p = loop_path(worklist)
    if not p.exists():
        return "none", None, "", "", 0
    try:
        lines = p.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return "none", None, "", "", 0
    entries = {}
    for line in lines:
        parts = line.strip().split(None, 2)
        if len(parts) < 2:
            continue
        when = C.parse_stamp(parts[1])
        if when is None:
            continue
        rest = parts[2].split(None, 1) if len(parts) > 2 else []
        count = int(rest[0]) if rest and rest[0].isdigit() else 1
        entries[parts[0]] = (when, rest[1] if len(rest) > 1 else "", count)
    mine = None
    for prefix, val in entries.items():
        if session_id and session_id.startswith(prefix):
            mine = val
            break
    others = "\n".join(
        "  %s  next %s  %s" % (k, v[0].strftime("%H:%MZ"), v[1])
        for k, v in sorted(entries.items())
        if not (session_id and session_id.startswith(k))
    )
    if mine is None:
        return "none", None, "", others, 0
    now = C.utcnow()
    return ("overdue" if mine[0] <= now else "ok"), mine[0], mine[1], others, mine[2]


AGENT_OWED_RE = re.compile(r"^##[ \t]+Owed ticks\b", re.MULTILINE | re.IGNORECASE)


def agent_state_shape(body, owed=None, armed=None):
    """Shape verdict for a STATE.md body not yet on disk: thin | bloated | aimless | waitled | unfocused | owing | unarmed | ok, plus a detail string.

    `armed` is the ids of the items this session holds live arms on (`armed_item_ids`, agent/plans/PLAN-armed-actions.md Design 8). When it is non-empty, a body with no `## Armed` section naming each `#<id>` is `unarmed`; None or [] demands nothing. Both the write path and the Stop check's read (`agent_state_state`, given a fold) pass it: an arm is the session's own held work, and the document that survives compaction must name it.

    `owed` is the [(plan, sig, verdict)] the box audit finds tickable-now or live-owed in plans this session owns (`wl_boxaudit.owned_owed_cached`, agent/plans/PLAN-tick-tracking.md T12). When it is non-empty, a body with no `## Owed ticks` section is `owing`, refused like `unfocused`; None or [] demands nothing, so every caller that passes no audit keeps today's verdict. Only the write path passes it (`worklist.py --state`, through `_owed_for_state`): the owed demand is a WRITE-TIME rule, and the Stop check's read (`agent_state_state`) deliberately passes none, so a document written before a box became owed is not turned stale by the audit between writes (review a94cd7a7.1).

    Extracted so the one write path (`worklist.py --state`; `block_agent_state_shape` denies every direct Write or Edit, so the CLI is the only writer) refuses a bad document AT WRITE TIME with the rule the Stop check reads with, the owed demand aside. The handover this replaces once accepted any body and let the check reject it a stop later; an accept-then-reject asymmetry leaves the one artifact designed to survive compaction broken while the session believes
    it is fine.

    `aimless` replaces the old fragmented/paragraph guard, which was an explicit proxy for a 600-char cap and counted every markdown heading as a paragraph (split on blank lines), which is why the old message had to forbid headings outright. Presence of a `## Next action` section is a strictly better gate: it targets the one question STATE.md exists to answer, and padding cannot
    satisfy it.

    The subject is ONE SECTION, not the whole document, so the cap is flat again (see AGENT_STATE_MAX_CHARS).
    """
    problems = agent_state_problems(body, owed, armed)
    return problems[0] if problems else ("ok", "%d chars" % len((body or "").strip()))


def armed_item_ids(fold, session_id):
    """The ids of the items `session_id` owns that carry a live arm (armed, or latched and not started), for the STATE.md `## Armed` demand."""
    import wl_armed as A

    return [rec["id"] for rec, _arm in A.session_arms(getattr(fold, "items", []), session_id)]


def agent_state_problems(body, owed=None, armed=None):
    """EVERY failing shape verdict of a STATE.md body as [(verdict, detail)], in the order thin, bloated, aimless, waitled, unfocused, owing, unarmed; [] when the body is fine (R20261101.3).

    `agent_state_shape` returns the first of these, so the Stop check and the guard keep their one verdict. `--state` prints all of them: a body with two faults reported one per attempt, and four refusals in 20 s were spent while the context was nearly full. A thin body fails nothing else (too short to judge), and a body with no `## Next action` section cannot be `waitled`.
    """
    text = (body or "").strip()
    if len(text) < AGENT_STATE_MIN_CHARS:
        return [("thin", "%d chars, minimum %d" % (len(text), AGENT_STATE_MIN_CHARS))]
    out = []
    if len(text) > AGENT_STATE_MAX_CHARS:
        out.append(
            (
                "bloated",
                "%d chars, maximum %d, over by %d chars"
                % (len(text), AGENT_STATE_MAX_CHARS, len(text) - AGENT_STATE_MAX_CHARS),
            )
        )
    m = AGENT_NEXT_RE.search(text)
    if not m:
        out.append(("aimless", "no '## Next action' section; the next action IS the value"))
    else:
        lead, lead_text = agent_next_lead(text, m.end())
        if lead == "wait":
            out.append(
                (
                    "waitled",
                    "the first step is %r; a wait is a CONDITION, not a next action"
                    % (lead_text[:70],),
                )
            )
    if not AGENT_BIG_RE.search(text):
        out.append(
            (
                "unfocused",
                (
                    "no '## Big pieces' section; name the census's big pieces (the plans marked "
                    "! BIG PIECE ! in the SessionStart plans block), or 'none' when no plan carries an open box"
                ),
            )
        )
    if owed and not AGENT_OWED_RE.search(text):
        out.append(
            (
                "owing",
                "no '## Owed ticks' section, and the box audit finds %d owed box(es) in plans this "
                "session owns: %s. Name each (`worklist.py --box-audit <me>` prints the lines)"
                % (
                    len(owed),
                    ", ".join("%s#%s %s" % (p.rsplit("/", 1)[-1], g, v) for p, g, v in owed[:6]),
                ),
            )
        )
    if armed:
        import wl_armed as A

        missing = A.unnamed_arms(text, list(armed))
        if missing is None:
            out.append(
                (
                    "unarmed",
                    "no '## Armed' section, and this session holds %d live arm(s): %s. Name each "
                    "(`worklist.py --armed-list <me>` prints them)"
                    % (len(armed), ", ".join("#" + a for a in list(armed)[:8])),
                )
            )
        elif missing:
            out.append(
                (
                    "unarmed",
                    "the '## Armed' section does not name %d live arm(s): %s"
                    % (len(missing), ", ".join("#" + a for a in missing[:8])),
                )
            )
    return out


def agent_next_lead(text, start):
    """('wait'|'work'|'empty', first_step_text) for the '## Next action' section.

    The FIRST non-blank, non-heading line after the heading is the step that a recovered session reads as its instruction, so that is the only line judged. A wait mentioned in step 2 or later is fine and often correct; what is refused is a wait occupying the position that tells someone what to do.
    """
    for raw in text[start:].splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith("#"):  # the next heading: the section held no step
            break
        return ("wait" if AGENT_WAIT_LEAD_RE.match(line) else "work"), line
    return "empty", ""


def agent_state_stamp(epoch):
    """An ISO8601Z heading stamp for `epoch` seconds. Seconds included: the staleness threshold is 15 MINUTES and a minute-truncated stamp reads up to 59 seconds older than the truth, which is exactly the sort of quiet off-by-one that makes a boundary case pass for the wrong reason."""
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(epoch))


# A stamp this far in the FUTURE is not a stamp, it is a wrong clock. Found on the live main-branch STATE.md while driving this code for the first time: a session's hand-written heading read 101 minutes ahead, almost certainly local time written with a Z. Trusting it would make that section PERMANENTLY fresh, which is a strictly worse failure than the unstamped fallback -- the
# whole point of per-section staleness is that a section cannot dodge its own clock. So a future stamp is treated exactly like an unparseable one: fall back to the
# file's mtime and record stamped=False, which is the honest answer and which
# the 24-hour reap path still bounds.
AGENT_STATE_FUTURE_SKEW_SEC = 300


def _agent_state_ts(tail, fallback):
    """(epoch, stamped) for a heading tail: the first ISO8601Z stamp anywhere
    in it, else `fallback` with stamped=False. A stamp in the future beyond
    AGENT_STATE_FUTURE_SKEW_SEC is not trusted (see above)."""
    m = AGENT_STATE_TS_RE.search(tail or "")
    if m:
        for fmt in AGENT_STATE_TS_FMTS:
            try:
                ts = calendar.timegm(time.strptime(m.group(0), fmt))
            except ValueError:
                continue
            if ts > time.time() + AGENT_STATE_FUTURE_SKEW_SEC:
                return fallback, False
            return ts, True
    return fallback, False


def agent_state_parse(text, mtime):
    """A STATE.md body -> the ordered list of sections it holds.

    Each section is {"owner", "tail", "ts", "stamped", "body"}: `tail` is the
    heading text after the owner (kept verbatim so a human's annotation survives a round trip), `ts` is epoch seconds from the stamp in that tail, and `stamped` says whether the stamp was really there.

    NEVER RAISES, and never discards. A document with no headings -- every STATE.md written before 2026-08-09, plus anything a raw `cat >` produced -- becomes ONE section owned by the `legacy` pseudo-owner carrying the whole text. Text before the first heading is the same case. Silently dropping either would be the loss this whole redesign exists to prevent, arriving through the
    parser instead of through the writer.
    """
    text = text or ""
    heads = list(AGENT_STATE_HEAD_RE.finditer(text))
    sections = []
    preamble = (text[: heads[0].start()] if heads else text).strip()
    if preamble:
        ts, stamped = mtime, False
        sections.append(
            {
                "owner": AGENT_STATE_LEGACY_OWNER,
                "tail": "%s (adopted from a pre-section document)" % agent_state_stamp(mtime),
                "ts": ts,
                "stamped": stamped,
                "body": preamble,
            }
        )
    for i, m in enumerate(heads):
        end = heads[i + 1].start() if i + 1 < len(heads) else len(text)
        tail = m.group(2).strip()
        ts, stamped = _agent_state_ts(tail, mtime)
        sections.append(
            {
                "owner": m.group(1),
                "tail": tail,
                "ts": ts,
                "stamped": stamped,
                "body": text[m.end() : end].strip(),
            }
        )
    return sections


def agent_state_render(sections):
    """The inverse of agent_state_parse, and idempotent on anything this
    program wrote: render(parse(x)) == x for such an x. Order is preserved,
    because a diff between two writes must show exactly one section changed."""
    out = []
    for s in sections:
        head = "## SESSION %s" % s["owner"]
        if s.get("tail"):
            head += " " + s["tail"]
        out.append(head + "\n\n" + (s["body"] or "").strip() + "\n")
    return "\n".join(out)


def agent_state_mine(sections, session_id):
    """This caller's own section, or None.

    C.same_session rather than C.owned_by_me: the CLI passes a short prefix and the Stop event carries the full uuid, and either side of this comparison can be either. owned_by_me is one-directional, so a session that once wrote a longer tag than the prefix it later passes would grow a SECOND section
    for itself -- harmless to peers but a document that nags forever.
    """
    for s in sections:
        if s["owner"] != AGENT_STATE_LEGACY_OWNER and C.same_session(s["owner"], session_id):
            return s
    return None


def agent_state_dead(sections, session_id, projects_dir, now=None):
    """(kept, reaped) under the repo's ONE liveness notion.

    A section is dead when its owner is not the caller AND either the owner's newest transcript is at least WORKLIST_DEAD_HOURS old, or the owner has no transcript at all (a `legacy` pseudo-owner, or a session whose transcripts live on another machine) and the section's OWN stamp is that old. Falling back to the section stamp keeps one horizon instead of inventing a second.

    The caller's own section is NEVER reaped, at any age: a session's own stale section is a nag, not garbage.
    """
    now = time.time() if now is None else now
    dead_h = dead_hours()
    kept, reaped = [], []
    for s in sections:
        if C.same_session(s["owner"], session_id):
            kept.append(s)
            continue
        age_h = owner_age_hours(s["owner"], projects_dir)
        if age_h is None:
            age_h = (now - s["ts"]) / 3600.0
        (reaped if age_h >= dead_h else kept).append(s)
    return kept, reaped


_NEXT_ACTION_ID = re.compile(r"#([0-9a-f]{8,12})\b")


_KEYED_HEADINGS = ("## Next action", "## Delegated")


def next_action_ids(body):
    """The `#<id>` item ids named under `## Next action` and `## Delegated` in one section body, each once: the `## Next action` ids first, then the `## Delegated` ids (the order of `_KEYED_HEADINGS`, whichever heading comes first in the document), each group in document order.

    An id that stays open keeps the document "ok" in `agent_state_state` (the documented rule: stale exactly when every named id has left the open states). That is bounded by the item, not by the document: an item whose writer died climbs the 45/90/120 minute liveness ladder and is resolved, which closes it (review 5be6080d.2).

    `## Delegated` counts because the work a writer holds is the next step as surely as the lead's own: a document naming 8 delegated ids, none closed, was re-demanded on every owned-item change because only `## Next action` was read (agent/plans/PLAN-stop-hook-retro-20261125.md friction 2, the 14:09Z rewrite).
    """
    text = str(body or "")
    out = []
    for heading in _KEYED_HEADINGS:
        i = text.find(heading)
        if i < 0:
            continue
        rest = text[i + len(heading) :]
        j = rest.find("\n## ")
        for found in _NEXT_ACTION_ID.findall(rest[:j] if j >= 0 else rest):
            if found not in out:
                out.append(found)
    return out


def state_items_sig(fold, session_id):
    """The owned item SET, id and state only: the judgment-facts key for STATE.md staleness (agent/plans/PLAN-stop-hook-continuity.md P1.2). HEAD and harness task statuses are deliberately absent -- every commit and every new background task staled the document under `state_world_sig`, and neither changes what a recovery document must say."""
    mine = sorted(
        "%s:%s" % (r["id"], r["state"])
        for r in getattr(fold, "items", []) or []
        if C.owned_by_me(r.get("owner"), session_id)
    )
    return hashlib.sha1("|".join(mine).encode("utf-8", "replace")).hexdigest()[:16]


def agent_state_state(root, session_id="", cur_sig=None, saved_sig=None, fold=None):
    """('no-dir'|'missing'|'thin'|'bloated'|'aimless'|'waitled'|'unfocused'|'unarmed'|'stale'|'ok', age_min, my_body). `unarmed` is read only when `fold` is passed (the session's live arms come from it).

    WHY THIS EXISTS. Compaction silently drops context, and a session lost a real operator decision that way: the rediacc-autopilot App had already been created, the operator had said so, and after a compact it was reported as blocked-on-operator. The transcript is not the recovery mechanism, because the thing that failed IS the transcript being summarised.

    Staleness is WORLD-KEYED, unchanged from v10: age alone never stales the document; the world signature must also have moved since it was recorded.

    ADOPT-ON-FIRST-SIGHT was forced by the document once being shared.
    `saved_sig is None` used to fall back to pure age and demand a rewrite;
    with a shared document that would order a second session to rewrite what
    the first wrote thirty seconds ago. An unsigned document young enough
    (<= AGENT_STATE_ADOPT_MAX_MIN) is "ok" and the CALLER banks the signature.

    THERE IS NO 'no-branch' VERDICT ANY MORE (2026-08-18). It existed only because the document's path needed a branch to resolve, and it made a detached HEAD -- which this operator gets on every interactive rebase -- silently disable the whole check. The path is now keyed on the session alone, so the blind case has no cause and the check runs mid-rebase.

    PER-SESSION since 2026-08-09, and this is the half that matters. The verdict is about the CALLER'S OWN SECTION and nothing else. Age comes from that section's heading stamp, not from the file's mtime, because mtime is per FILE while the obligation is per SESSION: a peer's write used to reset everyone's clock, so B's stale document read "ok" the moment A wrote, and wl_checks
    then banked A's world signature as B's own. A peer's MALFORMED section never blocks me either -- blocking me on a section I must not edit leaves deletion as the only way to clear the gate, which is precisely the incentive that destroyed a live campaign's document.

    NAMED RESIDUAL, fail-open by at most one peer-write interval: a section whose heading carries no parseable stamp (only reachable by a raw `cat > STATE.md`, since Write and Edit are both denied) falls back to the file's mtime, which is the NEWEST write to the file, so it can read fresher than it is. Treating it as permanently stale would nag forever on a document the tool did
    not write; the reap path still bounds it at 24 hours.

    OSError degrades to "missing", which BLOCKS: a permissions problem on agent/ must not read as a clean bill.
    """
    # MY OWN directory: since the split each session owns one, and the tool still never creates it (the RULES.md copy-forward is a judgement call). A session joining a checkout a peer already bootstrapped must still make its own, or it would have nowhere to write.
    if not agent_session_dir(root, session_id).is_dir():
        return "no-dir", None, ""
    p = agent_state_path(root, session_id)
    if not p.exists():
        return "missing", None, ""
    try:
        text = p.read_text(encoding="utf-8", errors="replace")
        mtime = p.stat().st_mtime
    except OSError:
        return "missing", None, ""
    sections = agent_state_parse(text, mtime)
    mine = agent_state_mine(sections, session_id)
    if mine is None:
        # No section of my own. An UNOWNED preamble is judged as if it were mine, which reproduces the single-session behaviour this file had before sections existed -- including the adopt grace below, and including the stale verdict once that grace runs out. Peers' sections are not adoptable: writing my own costs one command and destroys nothing, so there is no churn to avoid any
        # more.
        mine = next((s for s in sections if s["owner"] == AGENT_STATE_LEGACY_OWNER), None)
        if mine is None:
            return "missing", None, ""
    body = mine["body"]
    age = max(0.0, (time.time() - mine["ts"]) / 60.0)
    # The live arms are read only with a fold (agent/plans/PLAN-armed-actions.md Design 8): a caller holding none (the post-compact briefing) judges the shape alone.
    armed = armed_item_ids(fold, session_id) if fold is not None and session_id else None
    verdict, _detail = agent_state_shape(body, None, armed)
    if verdict != "ok":
        return verdict, int(age), body
    if age <= AGENT_STATE_STALE_MIN:
        return "ok", int(age), body
    # JUDGMENT-KEYED (2026-09-24, agent/plans/PLAN-stop-hook-continuity.md P1.2). When `## Next action` (or, since 2026-11-25, `## Delegated`) names items, the document is stale exactly when every one of them has left the open states: the action it hands a compacted session is then done. When it names none, the owned item set (`state_items_sig`, the caller's `cur_sig`) moving is the trigger.
    if fold is not None:
        named = next_action_ids(body)
        if named:
            live = [
                r
                for r in getattr(fold, "items", []) or []
                if r.get("state") in (" ", ">", "?")
                and any(str(r["id"]).startswith(n) or n.startswith(str(r["id"])) for n in named)
            ]
            return ("ok" if live else "stale"), int(age), body
    if saved_sig is None:
        if age <= AGENT_STATE_ADOPT_MAX_MIN:
            return "ok", int(age), body
        return "stale", int(age), body
    if cur_sig is not None and cur_sig != saved_sig:
        return "stale", int(age), body
    return "ok", int(age), body


def agent_state_briefing(root, session_id, projects_dir=""):
    """(own_body_or_None, peers_rendered, n_live_peers) for PostCompact and for the Stop check's peer note.

    Two READS, not one, since the tree split: my own body comes from my own directory, and the peers come from the sibling directories beside it. A missing or unreadable file of my own must NOT cost me the peer block -- the two failures are unrelated, and a compacted session with no document of its own is exactly the one that most needs to see what else is running.

    Dead sections are SKIPPED here, never removed: a read-only path that deletes anything in a peer's directory is the fastest route to the next clobber. Only the write path prunes, and only inside its own document.
    """
    mine = None
    p = agent_state_path(root, session_id)
    try:
        text = p.read_text(encoding="utf-8", errors="replace")
        mtime = p.stat().st_mtime
    except OSError:
        text, mtime = "", 0.0
    if text:
        sections = agent_state_parse(text, mtime)
        mine = agent_state_mine(sections, session_id)
        if mine is None:
            mine = next((s for s in sections if s["owner"] == AGENT_STATE_LEGACY_OWNER), None)
    if mine is not None:
        # RENDERED AT READ TIME (rail 3): `## Delegated` and `## Waiting to land` come from the store and the lease tool, never from the hand-typed body. A generator that raises leaves a STATE GENERATOR FAILED line, not the old text.
        import wl_stategen as G

        try:
            mine = dict(
                mine,
                body=G.render_for_briefing(
                    root, session_id, mine["body"], agent_state_stamp(mine["ts"])
                ),
            )
        except Exception as exc:
            mine = dict(mine, body=G._fail_both(mine["body"], exc, agent_state_stamp(mine["ts"])))
    live, _dead = agent_state_dead(agent_peer_sections(root, session_id), session_id, projects_dir)
    now = time.time()
    rows = [
        "--- SESSION %s, written %d minutes ago. NOT YOURS: read it, never "
        "rewrite or delete it.\n%s" % (s["owner"], int(max(0.0, (now - s["ts"]) / 60.0)), s["body"])
        for s in live
    ]
    return (mine["body"] if mine else None), "\n\n".join(rows), len(rows)


# ---- world signature --------------------------------------------------------


def world_sig(root, worklist, session_id, fold=None, transcript_path=None):
    """THIS SESSION's world: task statuses + HEAD + the structure of the items it owns. Keyed by the judge verdict cache.

    v17 (2026-08-04): it used to hash the BYTES of the markdown and the event log. Both are SHARED across every session in the repo, so one teammate's --add, --tick, --lease or --update invalidated every other session's judge cache. Measured on the live store before the fix: 32 of 32 events in a 3-hour
    window came from other sessions, polluting 18 of the 36 five-minute windows -- roughly half of all stops paid for a judge call on work that was none of their business. That is the exact failure the docstring below already argued against for a dirty-tree hash, committed one paragraph later against shared files.

    A dirty-tree hash was considered and rejected for the same reason -- other sessions edit this tree continuously. Known residual, shared with the stuck detector and documented rather than papered over: this session's own uncommitted source edits with no task/tick/commit are invisible.

    Nothing foreign that could change this session's OBLIGATIONS is dropped. What is dropped is foreign BOOKKEEPING, which was
    never this session's business.

    An UNOWNED item counts as this session's (C.owned_by_me), matching the rule that an untagged item belongs to this session: such an item blocks this session, so it must move the signature."""
    ts = C.task_statuses(session_id, transcript_path)
    try:
        f = fold if fold is not None else load(worklist, sync=False)
        items = "|".join(
            "%s:%s:%s"
            % (
                r["id"],
                r["state"],
                hashlib.sha1(
                    str(r.get("basetext") or r.get("text") or "").encode("utf-8", "replace")
                ).hexdigest()[:8],
            )
            for r in sorted(f.items, key=lambda x: x["id"])
            if C.owned_by_me(r.get("owner"), session_id)
        )
    except Exception:
        items = "unreadable"
    blob = "|".join(
        [
            ",".join("%s:%s" % (i, st) for i, (st, _s) in sorted(ts.items())),
            C._git(root, "rev-parse", "HEAD"),
            items,
        ]
    )
    return hashlib.sha1(blob.encode("utf-8", "replace")).hexdigest()[:16]


def report_items_sig(fold, session_id):
    """The `## Remaining` banking key (agent/plans/PLAN-stop-hook-retro-20260924.md R.4): `id:state:owner:basetext-hash` for every item this session owns, and nothing else.

    It was `state_world_sig`, which also hashed the harness task statuses and HEAD. In a session with a babysitter committing and shells flipping, that moved nearly every turn, so a short progress reply was ordered to restate a report that had not changed: 45 `no-remaining` blocks in nine days. An add, a tick, a deferral or a state change still moves this key. `state_world_sig` had no other caller once STATE.md moved to `state_items_sig` (P1.2), so it is gone.
    """
    try:
        mine = [
            "%s:%s:%s:%s"
            % (
                r["id"],
                r["state"],
                r.get("owner") or "",
                hashlib.sha1(
                    str(r.get("basetext") or r.get("text") or "").encode("utf-8", "replace")
                ).hexdigest()[:8],
            )
            for r in sorted(fold.items, key=lambda x: x["id"])
            if C.owned_by_me(r.get("owner"), session_id)
        ]
    except Exception:
        mine = ["unreadable"]
    return hashlib.sha1("|".join(mine).encode("utf-8", "replace")).hexdigest()[:16]
