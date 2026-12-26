"""wl_checks: the static check battery and the Stop-path orchestration.

This is the v5-v9 main() stop path, extracted, consuming the v10 store fold instead of raw markdown lines, plus the v10 additions: the liveness ladder, the deferral autonomy window, and the judge verdict cache. Ordering is load-bearing throughout -- emit() exits the process, so anything after a block never runs -- and every WHY comment travels with its check.
"""

import contextlib
import datetime
import functools
import hashlib
import importlib.util
import json
import math
import os
import pathlib
import random
import re
import shlex
import subprocess
import sys as _sys
import time
import types as _types
from typing import Any

import wl_admit
import wl_agents as A
import wl_armed as WA
import wl_away
import wl_backlog
import wl_bgsweep
import wl_boxaudit
import wl_boxready
import wl_checklist
import wl_ci
import wl_civerdict
import wl_claimcheck
import wl_common
import wl_core as C
import wl_defersettle
import wl_deflect
import wl_effort
import wl_effort_tune
import wl_feedback_triage
import wl_floor
import wl_gh
import wl_git
import wl_hints
import wl_histfirst
import wl_judge
import wl_leasehelp
import wl_liveness
import wl_loopspeed
import wl_outcomes
import wl_plainwords
import wl_plandeps
import wl_planenforce
import wl_planfid
import wl_planfile
import wl_planindex as PI
import wl_planorder
import wl_planqueue
import wl_pollwait
import wl_popup
import wl_prscope
import wl_reggate
import wl_report
import wl_review
import wl_roster
import wl_roundlog
import wl_rules
import wl_schedred
import wl_shapedup
import wl_snapshot
import wl_stack
import wl_standdown
import wl_stopregistry as R
import wl_store as S
import wl_storestatus
import wl_trapfires
import wl_uncommitted
import wl_wake
import worklist_messages as M

# BEST-EFFORT, NOT A SIBLING: onboard.py lives one directory over, in .claude/hooks/context/, so a copy-the-stop-dir fixture (test_wl_cadence's hookcrash case) or any tree missing that directory leaves it unimportable.
# The read it feeds is purely observational (N_ONBOARD_DELIVERED changes no verdict), so losing it must never take the whole hook down the way a real sibling failing to import correctly does.
onboard: _types.ModuleType | None
try:
    _sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "context"))
    import onboard
except ImportError:  # absent here just means the notice line stays silent
    onboard = None

# READ FAILURES, NAMED (agent/plans/PLAN-silent-failure-sweep.md SF3). A check that cannot read its input keeps its empty default so the stop is never taken down, but the default used to be the whole story: a read, git or parse failure was indistinguishable from "no data". `note_read_failure(site, exc)` records which reader failed and why; run_stop turns the record into ONE `check-read-failed` advisory (never a block), so a check gone blind is said out loud instead of reading as quiet.
READ_FAILURES: dict[str, str] = {}


def note_read_failure(site: str, exc: BaseException) -> None:
    """Record that `site` fell back to its empty default because of `exc`. Keyed by site, so a loop that fails the same way a hundred times is one row; the newest reason wins."""
    text = "%s: %s" % (type(exc).__name__, exc)
    # Room for the exception, a path and the parser's reason whole (a long temp root pushed `rediacc-landing.json` past a 160-character cut); past that, head and tail rather than the head alone.
    READ_FAILURES[site] = text if len(text) <= 400 else text[:240] + "..." + text[-157:]


def gh_outage(detail: str) -> str:
    """The outage's name ("HTTP 504") when a lookup's failure text is a transient GitHub 5xx that wl_gh already retried, else "". A 4xx, an auth failure, a timeout and a parse failure return "" and keep the blocking text: only a named outage is downgraded, and it is still said out loud through the `check-read-failed` advisory."""
    try:
        if not wl_gh.gh_retry_module().is_transient(detail or ""):
            return ""
    except Exception as exc:
        note_read_failure("gh-outage-classifier", exc)
        return ""
    m = re.search(r"HTTP 5\d\d", detail or "", re.IGNORECASE)
    return m.group(0).upper() if m else "a 5xx"


# GUARDED for the same reason: an unimportable ruling module must restore the behaviour checks had before rulings existed (every subject fires), never take the hook down (agent/plans/PLAN-stop-hook-rulings-campaign.md section 2).
wl_ruling: _types.ModuleType | None
try:
    import wl_ruling
except Exception as _ruling_exc:
    wl_ruling = None
    note_read_failure("ruling-import", _ruling_exc)

# Heading, any level, so "## Remaining" and "### Remaining work" both count.
REMAINING_HEADING = re.compile(r"^[ \t]{0,3}#{1,4}[ \t]*Remaining\b", re.MULTILINE | re.IGNORECASE)

# Minutes without a commit, with this session's own edits still uncommitted, before the commit reminder speaks (agent/plans/PLAN-fast-loop.md Part 2). A reminder, never a block. Fixed in code (agent/plans/PLAN-simple-two-tree-loop.md ruling 11); the value is defined in `wl_uncommitted` (the post-tool member reads it through `wl_uncommitted.remind_min` without importing this module).
COMMIT_REMIND_MIN = wl_uncommitted.COMMIT_REMIND_MIN


def wake_arm_label(rec, arm) -> str:
    """`#<id> on <when>` for an unfired wake-up arm, capped at 90 characters (the cap covers the whole line, a long `when` list included)."""
    return ("#%s on %s" % (rec["id"], " AND ".join(arm.get("when") or [])))[:90]


def wake_arm_minutes(unfired, now=None):
    """The minutes to arm the wake-up timer for when only time-triggered arms wait (R20261202.5), else None. An arm is time-triggered when every token of its `when` is NOT-BEFORE; it cannot fire before the latest of them. The answer is the minutes to the earliest such arm, rounded up and clamped to 1..wl_wake.WAKE_MAX_MIN, so a stop at the instant wakes the session instead of the default 30 minutes later; None when `unfired` is empty or any arm waits on an event, which has no time to aim at."""
    now = now or C.utcnow()
    firing = []
    for _rec, arm in unfired:
        whens = [str(w) for w in (arm.get("when") or [])]
        if not whens or not all(w.startswith("NOT-BEFORE:") for w in whens):
            return None
        parsed = [WA.parse_instant(w.partition(":")[2]) for w in whens]
        instants = [i for i in parsed if i is not None]
        if len(instants) != len(parsed):
            return None
        firing.append(max(instants))
    if not firing:
        return None
    left = (min(firing) - now).total_seconds() / 60.0
    return int(min(max(math.ceil(left), 1), wl_wake.WAKE_MAX_MIN))


def cadence_on(settings) -> bool:
    """True when the cadence gate may pause a stop. Env `WORKLIST_CADENCE` set to `on` or `off` overrides (the test seam, the twin of WORKLIST_JUDGE: the fixtures run with it `off`); any other value is ignored and the effort level's bundle decides. The fence takes no `cadence:` line (agent/plans/PLAN-simple-two-tree-loop.md B5)."""
    seam = os.environ.get("WORKLIST_CADENCE", "")
    if seam in ("on", "off"):
        return seam == "on"
    return bool(settings.cadence)


# Consecutive stops that may move nothing before the hook demands a planning or investigation agent. Three is the operator's number, not a guess.
STUCK_ROUNDS = int(os.environ.get("WORKLIST_STUCK_ROUNDS", "3"))
# How recently the in-flight item must have been refreshed for the session to count as SUPERVISING a long background job rather than having forgotten it.
#
# 70, and for a deliberate reason: JUST OVER the hourly work loop. A session on an hourly cron refreshes its item once an hour, so any threshold under 60 leaves a window every hour where a perfectly healthy campaign reads as unsupervised. It was 45 for exactly one evening and fired twice that way -- at 46 and 48 minutes, both times on a batch that was
# running fine and reported again minutes later. A threshold tighter than the reporting cadence does not detect neglect, it just re-times the false alarm.
STUCK_SUPERVISED_MAX_MIN = int(os.environ.get("WORKLIST_STUCK_SUPERVISED_MAX_MIN", "70"))

# v12 CI-WAITING FORCE (operator, 2026-07-30: "is current session sitting for CI pipeline? If so, it should FORCE current session to work on waiting items!!! There is no valid reason to wait."). When every running background task is a CI watch, deferrals that have sat at least CI_FORCE_MIN_AGE are demanded, CI_FORCE_PER_STOP at a time. The age floor is itself an exit: a deferral
# re-justified with a fresh WHY/HOW leaves the demand window, so an honest answer -- not only doing the work -- always reaches an allowed stop.
CI_FORCE_MIN_AGE = int(os.environ.get("WORKLIST_CI_FORCE_MIN_AGE", "15"))
CI_FORCE_PER_STOP = int(os.environ.get("WORKLIST_CI_FORCE_PER_STOP", "3"))

DESIGN_DOCS = os.environ.get("WORKLIST_DESIGN_DOCS", "docs/ci-overhaul")
DOCS_DRIFT_MAX = int(os.environ.get("WORKLIST_DOCS_DRIFT_MAX", "10"))
# What counts as "the program surface": changing these is changing the thing the design docs describe.
PROGRAM_SURFACE = os.environ.get("WORKLIST_PROGRAM_SURFACE", ".ci .github .claude").split()


# THE GITLAB BACKUP (operator ruling ASKED:2026-12-16T09:07Z): no Stop-hook rule orders a push. Each stop starts `rediacc_ci.dev.gitlab_backup --run` detached, at most once per GITLAB_BACKUP_EVERY_S and never beside a live run, and speaks only when the last run failed.
GITLAB_BACKUP_EVERY_S = 600
GITLAB_BACKUP_LAST = "rediacc-gitlab-backup.last.json"
GITLAB_BACKUP_LOCK = "rediacc-gitlab-backup.lock"
GITLAB_BACKUP_OUT = "rediacc-gitlab-backup.out"


def _gitlab_backup_busy(common):
    """Whether a run holds the backup lock now (an unreadable lock counts as busy, so no second run starts)."""
    import fcntl

    try:
        with (common / GITLAB_BACKUP_LOCK).open("a") as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except OSError:
                return True
            fcntl.flock(lock, fcntl.LOCK_UN)
    except OSError:
        return True
    return False


def gitlab_backup_tick(root, now=None):
    """Start the GitLab backup in the background when it is due, and return the failure text of the last run, or None. Two stops in the same second may both start a child; the child takes its lock without waiting and the second one exits at once, so one pass runs."""
    dirs = C._repo_git_dirs(root)
    if dirs is None:
        return None
    common = dirs[-1]
    last_path = common / GITLAB_BACKUP_LAST
    try:
        last = json.loads(last_path.read_text(encoding="utf-8"))
        age = (now or time.time()) - last_path.stat().st_mtime
    except (OSError, ValueError):
        last, age = None, None
    if (age is None or age >= GITLAB_BACKUP_EVERY_S) and not _gitlab_backup_busy(common):
        env = dict(os.environ)
        env["PYTHONPATH"] = os.path.join(str(root), ".ci") + os.pathsep + env.get("PYTHONPATH", "")
        argv = [_sys.executable, "-m", "rediacc_ci.dev.gitlab_backup", "--run", "--root", str(root)]
        try:
            with (common / GITLAB_BACKUP_OUT).open("ab") as out:
                subprocess.Popen(
                    argv,
                    cwd=str(root),
                    env=env,
                    stdin=subprocess.DEVNULL,
                    stdout=out,
                    stderr=out,
                    start_new_session=True,
                )
        except OSError as exc:
            note_read_failure("gitlab-backup-start", exc)
    if isinstance(last, dict) and last.get("ok") is False:
        errors = "; ".join(str(e) for e in last.get("errors") or []) or "no reason recorded"
        return (
            "GITLAB BACKUP FAILED at %s: %s (`python3 -m rediacc_ci.dev.gitlab_backup --status`, log %s)"
            % (
                last.get("ts"),
                errors,
                common / GITLAB_BACKUP_OUT,
            )
        )
    return None


def broken_schedules(event, now=None):
    """The scheduled tasks whose schedule this hook cannot parse, as "<schedule> -- <label>" rows. Empty when every schedule is readable.

    THIS IS WHAT SURVIVES the v18 deletion of the NEXT WAKEUPS section (operator, 2026-08-04: "we don't need to print next wakeup times. We should just track the hook moments and notify/warn when needed. let's go
    for efficient ai context usage"). The section printed every task's next
    firing on every single stop, which is context spent on a fact nobody acts on -- the schedules are in the harness, and a session that wants them can read them there.

    One line of it WAS actionable and does not survive deletion on its own: a schedule the hook cannot parse. That task will never be reasoned about by the cron-shape checks or the loop-death detector, and a list that silently omitted it would read as "nothing else is scheduled" -- the pass-quietly failure this hook bans. So the timing display is gone and the
    warning stays, which is exactly the trade the instruction asks
    for: silent when there is nothing to act on, one focused message when
    there is."""
    rows = []
    for c in event.get("session_crons") or []:
        sched = str(c.get("schedule", ""))
        if C.cron_next(sched, now) is not None:
            continue
        stripped_prompt = str(c.get("prompt", "")).strip()
        label = stripped_prompt.splitlines()[0][:90] if stripped_prompt else "(no prompt)"
        rows.append("    %r -- %s" % (sched, label))
    return rows


# ---- stuck detection --------------------------------------------------------


def stuck_rounds(worklist, session_id, tasks, head, exempt, supervised=False, own_stamp=""):
    """(count, fired, why) -- how many consecutive stops have moved NOTHING?

    THE OPERATOR'S RULE, IN THEIR WORDS: "I'd go with employing a planning/investigation agent if we cannot solve in last 3 round." Three identical stops means the APPROACH is wrong, not that it deserves a fourth attempt. The remedy is prescribed rather than left open, because "try harder" is what a stuck session already believes it is doing.

    The signature is deliberately COARSE: the harness task list plus HEAD. A commit moves it, ticking a task moves it, changing a task's status moves it. Talking does not. That is the point, since every one of the failures this catches involved a session that was producing text and no artifacts.

    It fires and then RESETS, so it nags at 3, 6, 9 rather than every stop once stuck. A session needs room to actually run the agent it was told to run, and a check that fires forever is one the session learns to route around.

    TWO TIERS, because a single signature can be bought off. The first version of this shipped with a DEAD head leg (it resolved the repo from the worklist's own tmp directory, so git returned nothing and the docstring's "a commit moves it" was false for every real stop). Fixing that naively would have been worse than the bug: any commit, including a one-line doc tweak, would reset
    the counter, so the commit-trivia treadmill and the eleven-push storm would both escape. So:

      * TASKS-ONLY signature, threshold 2x. Commits cannot touch it. This is
        what catches a session committing noise while the real problem sits.
      * TASKS+HEAD signature, threshold 1x. Real progress resets this sooner.

    Commits buy slack, never immunity.

    `exempt` (a live background task) suppresses the ordinary fire, because the remedy is already running. It does NOT stop the counting: a watch left running forever would otherwise silence this permanently, so at 3x the threshold it fires anyway to say the remedy itself has stalled.

    `supervised` is the ONE case where that 3x overrun is wrong. The overrun exists to catch a FORGOTTEN watch -- the deadlocked-poller failure, where a background task is alive but nobody is reading it. It cannot, on its own, tell that apart from a long job the session is actively supervising: a multi-hour render or migration legitimately changes no task status for hours, and
    firing at it every stop teaches the session to argue with this check rather than act on it, which is how a check stops being believed.

    So the caller passes supervised=True only when BOTH hold: a background task
    is live AND the session's in-flight worklist item was refreshed recently. That second half is what a forgotten watch can never satisfy, because refreshing the item is exactly the thing nobody is doing. Counting still continues, and the moment the session stops reporting, the item goes quiet and this fires as designed.
    """
    # tasks are (id, subject, status); the STATUS is what has to move. v14 gap 2: `own_stamp` (the newest upd stamp across this session's own worklist items) rides both signatures. The v13 night proved the harness task list alone is too narrow an evidence base: a session shipping commits and ticking worklist items hourly read as "stuck 92 stops" because its long-horizon harness
    # tasks legitimately never flipped. Worklist activity is real movement; a genuinely stuck session produces none, so the catch is intact.
    base = "|".join(sorted("%s:%s" % (i, st) for i, _, st in tasks)) + "@" + (own_stamp or "")

    def dig(s):
        return hashlib.sha1(s.encode("utf-8", "replace")).hexdigest()[:12]

    sigs = (dig(base), dig(base + "#" + (head or "")))
    p = worklist.with_suffix(".stuck-%s" % (session_id or "unknown")[:8])
    try:
        parts = p.read_text().strip().split()
        prev, counts = (parts[0], parts[1]), [int(parts[2]), int(parts[3])]
    except (OSError, ValueError, IndexError):
        prev, counts = ("", ""), [0, 0]
    counts = [c + 1 if sigs[i] == prev[i] else 1 for i, c in enumerate(counts)]

    # thresholds: tasks-only is slower to fire, tasks+HEAD is the normal one
    limits = (STUCK_ROUNDS * 2, STUCK_ROUNDS)
    hit = [i for i in (0, 1) if counts[i] >= limits[i]]
    why = ""
    if hit and exempt:
        # A running agent excuses the ordinary fire, but not forever.
        hit = [i for i in hit if counts[i] >= limits[i] * 3]
        # ...unless the session is demonstrably watching it. See the docstring: the overrun targets a forgotten watch, not a supervised long job.
        if supervised:
            hit = []
        why = "exempt-overrun" if hit else ""
    elif hit:
        why = "tasks-only" if 0 in hit else "tasks+head"
    fired = bool(hit)
    with contextlib.suppress(OSError):
        p.write_text(
            "%s %s %d %d" % (sigs[0], sigs[1], *[0 if i in hit else counts[i] for i in (0, 1)])
        )
    return max(counts), fired, why


# ---- citations and completion evidence --------------------------------------

CITE_RE = re.compile(
    # LEADING DOT ALLOWED. `\b[\w]` cannot start on a dot, so `.ci/x.sh:9` matched but CAPTURED `ci/x.sh`, which resolves to nothing on disk. That silently excluded `.ci/`, `.github/` and `.claude/`, which is most of this program's surface: a citation check that looked strict was unsatisfiable
    # for exactly the paths it most needed to accept. Caught by the check firing
    # on a tick of mine that cited .ci/scripts/autopilot/autopilot-gate.sh. `astro` and `css` added 2026-08-19. They were missing, and the omission was not cosmetic: 107 tracked .astro files and 19 .css files could not be cited AT ALL, and .astro is the primary component format in packages/www. So a session doing www work could not cite the files it had just changed, which pushes
    # it toward citing something unrelated or not ticking. Found by a tick of mine being refused while citing main.css and BaseLayout.astro. `mdx`, `svg`, `cast`, `txt` added 2026-08-19, the SAME class of gap as the astro/css one directly above and found the same way: a tick of mine citing tutorial-create-repo.mdx:15 was refused as evidence-free. 260 tracked .mdx files (every
    # tutorial doc), 86 .svg, 18 .cast and 14 .txt could not be cited AT ALL. Binary formats (png, pdf) stay OUT on purpose: a line number in a binary cites nothing. EXTENSIONLESS ROOT DOTFILES, added 2026-09-06. Same class as the three gaps above and found the same way: a tick of mine citing .gitignore:9 was refused as evidence-free. The first branch requires a `.<ext>` suffix,
    # and a name like `.gitignore` or `.dead-bash-allowlist` has its only dot at the FRONT, so 22 of this repo's 24 tracked root dotfiles could not be cited AT ALL. That set is not incidental: it is every one of the 16 allowlists and blocklists the whole suppressions discipline is built on, plus .gitignore, .npmrc, .gitattributes and .gitmodules. A session draining an allowlist
    # entry, which is exactly the work that most needs a record, could not cite the file it had just edited. The branch carries no slash on purpose, so it
    # reaches root dotfiles and cannot swallow the `.ci` prefix of a real path;
    # the first branch is tried first and wins for anything with an extension. Over-matching is cheap here anyway: citation_state still has to RESOLVE the path on disk, so a stray `.foo:3` in prose fails there rather than passing. `ndjson` added 2026-12-11 (private/account/e2e/fixtures/run-streams/*.ndjson, found by the every-tracked-extension test). `jsonl` added 2026-09-23, the SAME class of gap as astro/css and mdx/svg/cast/txt above, found by a background report naming it directly rather than by
    # a live refusal: `agent/worklist/<prefix>.jsonl` and `agent/ledgers/*.jsonl` are this hook's own store and investigation ledger, cited constantly in evidence lines and tick messages, and every one of those citations was silently unresolvable to citation_state -- `json` matched the shorter prefix nowhere near far enough, since the alternation requires an EXACT trailing match up to `:`.
    # EVERY TRACKED TEXT EXTENSION, 2026-10-20 (worklist #6522a5ba): `private/account/drizzle/0059_backup_manifest_index.sql:1` was refused as evidence-free, the seventh time this alternation was found one format short. The tracked text extensions of the console and its submodules were added at once, and test_wl_cite_extensions.py::test_every_tracked_text_extension_is_citable re-derives that set from `git ls-files` on every run, so the next new format fails a test instead of a tick. Binaries and the empty .gitkeep placeholder stay out (that test's UNCITABLE set names them).
    r"(?<![\w./-])("
    r"\.?[\w][\w./-]*\.(?:py|ts|tsx|js|cjs|mjs|sh|json|jsonl|ndjson|md|ya?ml|go|toml|astro|css|mdx|svg|cast|txt|sql|golden|list|log|grit|conf|service|html|xml|template|sum|mod|snap|ps1|patch|c|asc|awk|b64|bats|cfg|cmd|cql|csv|env|example|excalidraw|fixture|ini|jsonc|mts|nginx|postgresql|pub|sha256|tmpl|tsv|uid|webmanifest|lock|map|path|timer|hcl|pem|sig|body|msg|report|s|err|entitlements|gradle|kt|pbxproj|plist|pro|properties|storyboard|swift|xcconfig)"
    # NESTED DOTFILES, 2026-09-24: the optional directory prefix below. `private/account/.env:12` and `.ci/policy/.dead-bash-allowlist:19` could not be cited at all, because the lookbehind refuses a dot right after `/` and the branch had no way to consume the directories in front of it. Found while building wl_defersettle, whose settle evidence cites an env key's line.
    r"|(?:\.?[\w][\w.-]*/)*\.[\w][\w-]*"
    # EXTENSIONLESS BUILD FILES, 2026-09-30, the same class again: `.devcontainer/Dockerfile:1` was refused by --plan-investigate as "carries no <path>:<line> citation", so no Dockerfile or Makefile in the repo could be cited (worklist #ebd1753c). Named, not open-ended: a bare `word:3` in prose must not start matching.
    r"|(?:\.?[\w][\w.-]*/)*(?:Dockerfile|Containerfile|Makefile|Justfile|Procfile)(?:\.[\w-]+)?"
    r")"
    r":(\d+)(?:-\d+)?\b"
)


def _resolve_cite_path(root, rel, p):
    """One hop through a plan-move stub, shared by `citation_state` and `cited_excerpts`.

    A closed plan moves into `agent/plans/**` and leaves a five-line pointer at its old path, which is what keeps citations of that path resolving. A `<path>:<line>` citation is the case the pointer alone does NOT serve: the file exists and every line number past five is suddenly out of range, so an evidence line written months ago starts reading as a fabrication. Two
    callers used to take this hop separately, and one of them drifted: `cited_excerpts` read `p` raw and handed the judge an empty quote for exactly the citations that survived a plan move. One definition now, so the two cannot diverge again. Exactly one hop: `check:ci-plan-folders` F5 refuses a stub that points at a stub.

    CALLED EVEN WHEN `p` DOES NOT EXIST, since the 2026-09-22 cleanup: `S.plan_stub_target` falls back to a slug-derived folder search when there is no file left to read at `p` at all, which is the shape every one of the 103 deleted flat-layout stubs now leaves behind. Both callers used to check `p.is_file()` before taking the hop, which is exactly backwards once the
    stub itself can be the missing part.
    """
    moved_to = S.plan_stub_target(p)
    if moved_to:
        target = pathlib.Path(root) / moved_to
        if target.is_file():
            return moved_to, target
    return rel, p


def citation_state(root, text):
    """(ok, detail) -- does this line cite a source that REALLY says so?

    The Wave C failure was a blocker nobody had verified: "blocked on Wave B landing", when 05-execution-guide.md:108 says the opposite in plain words. Nothing in the hook challenged it, because the shape of the report was valid and only its content was wrong.

    Requiring a <path>:<line> is not bureaucracy, it is a FORCING FUNCTION: producing the citation means opening the file, and opening that file is the exact moment the claim collapses. So the check is deliberately cheap and deliberately not clever. It proves the file exists and the line is real, nothing more. Whether the cited text actually SUPPORTS the claim is the judge's
    question, and the citation is what lets the judge read it.
    """
    m = CITE_RE.search(text or "")
    if not m:
        return False, "carries no <path>:<line> citation"
    rel, line = m.group(1), int(m.group(2))
    p = pathlib.Path(root) / rel
    rel, p = _resolve_cite_path(root, rel, p)
    if not p.is_file():
        return False, "cites %s, which does not exist" % rel
    try:
        n = len(p.read_text(errors="replace").splitlines())
    except OSError:
        return False, "cites %s, which cannot be read" % rel
    if line > n:
        return False, "cites %s:%d but that file has only %d lines" % (rel, line, n)
    return True, "%s:%d" % (rel, line)


def cited_excerpts(root, message, limit=3, span=4):
    """Quote what the session cited, so the judge can check it rather than guess.

    The citation check (citation_state) only proves a source EXISTS. That is the cheap half, and on its own it is gameable: any real file and any in-range line satisfies it, including one that says the opposite of the claim. This supplies the text so the expensive half can happen in the judge, which is already being paid for on quiet stops.

    Bounded on purpose. At most `limit` citations, +/- `span` lines each, so the prompt grows by a few hundred tokens rather than with the size of the program. Whole-document injection was considered and rejected: docs/ alone is thousands of lines and the cost would scale with the repo.
    """
    out, seen = [], set()
    for m in CITE_RE.finditer(message or ""):
        rel, line = m.group(1), int(m.group(2))
        if (rel, line) in seen:
            continue
        seen.add((rel, line))
        p = pathlib.Path(root) / rel
        rel, p = _resolve_cite_path(root, rel, p)
        if not p.is_file():
            continue
        try:
            lines = p.read_text(errors="replace").splitlines()
        except OSError:
            continue
        if line > len(lines):
            continue
        lo, hi = max(0, line - 1 - span), min(len(lines), line + span)
        body = "\n".join(
            "    %s%d| %s" % (">" if n == line else " ", n, lines[n - 1])
            for n in range(lo + 1, hi + 1)
        )
        out.append("  %s:%d\n%s" % (rel, line, body))
        if len(out) >= limit:
            break
    return "\n".join(out)


RUN_ID_RE = re.compile(r"\b\d{9,}\b")
# `rc=0` and `rc 0` are exit codes too (agent/plans/PLAN-stop-hook-retro-20260924.md R.8): four ticks on 2026-09-24 were refused for spelling one that way.
EXIT_RE = re.compile(r"\bexit(?:\s+code)?\s*[:=]?\s*\d+\b|\brc\s*[:= ]\s*\d+\b", re.IGNORECASE)
# A bare `name.ext:N`, which resolves when exactly ONE tracked file carries that basename (R.8). Eight refusals on 2026-09-24 cited a real file this way.
BARE_CITE_RE = re.compile(r"(?<![\w./-])([\w-][\w.-]*\.[A-Za-z0-9]+):(\d+)\b")
# `ASKED:<ISO minute>`: an operator /r-ask answer, which passes only when the lead transcript holds an AskUserQuestion result within ASKED_WINDOW_S of that minute (R.8).
ASKED_RE = re.compile(r"\bASKED:(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2})?Z")
ASKED_WINDOW_S = 300
# The transcript tail `ASKED:` is checked against; a 200 MB lead transcript is never read whole.
ASKED_TAIL_BYTES = 64 * 1024 * 1024
URL_RE = re.compile(r"https?://\S+")
SHA_RE = re.compile(r"\b[0-9a-f]{7,40}\b")


def _bare_cite_resolves(root, text):
    """True when some bare `name.ext:N` in `text` names exactly one tracked file (`git ls-files`) whose length reaches line N. An ambiguous basename resolves nothing: picking one of several would verify a file the tick may not mean."""
    bare = [(m.group(1), int(m.group(2))) for m in BARE_CITE_RE.finditer(text or "")]
    if not bare:
        return False
    listed = C._git(root, "ls-files") or ""
    by_name: dict[str, list[str]] = {}
    for rel in listed.splitlines():
        by_name.setdefault(rel.rsplit("/", 1)[-1], []).append(rel)
    for name, line in bare:
        hits = by_name.get(name) or []
        if len(hits) != 1:
            continue
        try:
            n = len((pathlib.Path(root) / hits[0]).read_text(errors="replace").splitlines())
        except OSError:
            continue
        if 1 <= line <= n:
            return True
    return False


def ask_answer_times(transcript):
    """Epoch seconds of every AskUserQuestion tool_result in the lead transcript's tail, oldest first. [] when there is no transcript or it cannot be read."""
    if not transcript:
        return []
    try:
        with open(transcript, "rb") as fh:
            fh.seek(0, 2)
            size = fh.tell()
            fh.seek(max(0, size - ASKED_TAIL_BYTES))
            lines = fh.read().splitlines()
    except (OSError, TypeError) as exc:
        note_read_failure("ask-answer-times", exc)
        return []
    asks, times = set(), []
    for rec in wl_common.records(lines, need=b'"tool_'):
        content = (rec.get("message") or {}).get("content")
        if not isinstance(content, list):
            continue
        for block in content:
            if not isinstance(block, dict):
                continue
            if block.get("type") == "tool_use" and block.get("name") == "AskUserQuestion":
                asks.add(str(block.get("id") or ""))
            elif block.get("type") == "tool_result" and str(block.get("tool_use_id") or "") in asks:
                try:
                    times.append(
                        datetime.datetime.fromisoformat(str(rec.get("timestamp") or "")).timestamp()
                    )
                except ValueError:
                    continue
    return times


def _asked_in_transcript(text, transcript):
    """True when an `ASKED:<minute>` in `text` matches an AskUserQuestion tool_result in the lead transcript within ASKED_WINDOW_S. The transcript is the harness's record of the question being answered, which the session cannot write by describing it."""
    stamps = []
    for m in ASKED_RE.finditer(text or ""):
        with contextlib.suppress(ValueError):
            stamps.append(
                datetime.datetime.strptime(m.group(1), "%Y-%m-%dT%H:%M")
                .replace(tzinfo=datetime.UTC)
                .timestamp()
            )
    if not stamps or not transcript:
        return False
    return any(
        abs(at - st) <= ASKED_WINDOW_S for at in ask_answer_times(transcript) for st in stamps
    )


# How far back the tick refusal looks for an operator answer to offer as ready-to-paste `ASKED:` evidence (R20260924.21).
ASK_HINT_WINDOW_S = 2 * 3600


def tick_refusal_hint(transcript, now=None):
    """The line CLI_TICK_NO_EVIDENCE ends with: the newest AskUserQuestion answer of the last ASK_HINT_WINDOW_S as a ready-to-paste `ASKED:<minute>Z`, or "" (R20260924.21). Rows 1 to 3 of the 2026-09-24 tick refusals quoted "16:0xZ" because nothing named the shape or the minute."""
    now = time.time() if now is None else now
    recent = [t for t in ask_answer_times(transcript) if 0 <= now - t <= ASK_HINT_WINDOW_S]
    if not recent:
        return ""
    minute = datetime.datetime.fromtimestamp(max(recent), tz=datetime.UTC).strftime(
        "%Y-%m-%dT%H:%MZ"
    )
    return M.CLI_TICK_ASKED_HINT % minute


def completion_evidence(root, text, transcript=None):
    """Does `text` carry something evidence-shaped for a completion claim?

    Since agent/plans/PLAN-stop-hook-retro-20260924.md R.8 it also accepts `rc=N`, a bare `name.ext:N` that names exactly one tracked file, and `ASKED:<ISO minute>` checked against `transcript` (the lead's own), which only a caller that knows the transcript can verify.

    Shapes, cheapest first: a run-id-sized number, an exit code, a URL, a file:line that RESOLVES (citation_state, so a fabricated path or line fails), or a hex string naming a REAL git object (verified, so a decorative 'deadbee' cannot pass; at most five git subprocess calls total across every candidate and every submodule root, to bound the cost). Deliberately shape-based: whether the evidence SUPPORTS the claim is the reggate
    judge's question, since every new tick already flows into it. This check only guarantees a completion leaves a RECORD, which is exactly what S-2 lacked.

    THE FIVE ARE THE LONGEST CANDIDATES, NOT THE FIRST FIVE, and that is not a tidy-up: taking them in text order blocked five consecutive stops on 2026-08-23, because the mandatory session tag plus three cited worklist ids ate the budget before the real SHA at position 6. Do not "simplify" the ordering back out -- pinned by case 96b in test-worklist-v5.sh."""
    if RUN_ID_RE.search(text) or EXIT_RE.search(text) or URL_RE.search(text):
        return True
    # EVERY citation, not just the first. citation_state uses CITE_RE.search and stops at the first match, which is right for its own job (a forcing
    # function on ONE claim) and wrong here: this asks "did the completion leave
    # a RECORD at all", and a tick carrying five resolving citations plus one typo'd path was reported as evidence-free because the typo happened to come first. Found live 2026-08-14 on a tick whose line cited a bare "05-docs-and-decommission.md" ahead of four full, resolving paths.
    for m in CITE_RE.finditer(text or ""):
        if citation_state(root, m.group(0))[0]:
            return True
    if _bare_cite_resolves(root, text) or _asked_in_transcript(text, transcript):
        return True
    # LONGEST candidates first, then the cap. The cap bounds git calls (above), but taking the first five in TEXT order spent the entire budget on short hex tokens that can never be object ids. Every rendered line opens with the mandatory session tag TWICE (`- [x] (0ad063bf) (0ad063bf) ...`), and cited worklist item ids are 8 hex as well, so an item that cross-references its
    # siblings poisons its own evidence check -- the more carefully it is written, the more certainly it fails. Found live 2026-08-23 on a tick whose only real SHA sat at position 6, behind ['0ad063bf', '0ad063bf', '23d99308', 'ebe8b570', 'e263d2cc']; it blocked five consecutive stops while carrying a tree hash that resolves. This is the same shape as the CITE_RE fix above, which
    # this arm never received. Ordering by length is the cheap discriminator: a 40-hex object id outranks an 8-hex id, and ties keep first-seen order so the choice stays deterministic.
    seen, cands = set(), []
    for i, m in enumerate(SHA_RE.finditer(text)):
        tok = m.group(0)
        if tok not in seen:
            seen.add(tok)
            cands.append((-len(tok), i, tok))
    # SUBMODULE SHAS ARE REAL OBJECTS TOO, just not in `root`'s own database. A commit in private/renet or private/account never resolves via `git -C root rev-parse`, since each submodule keeps its own separate object store -- found live 2026-09-23 ticking real, verified work whose only cited sha lived in private/renet. Checked only after `root` itself misses, in the SAME PRIORITY ORDER `roots` lists them, so a real console sha never falls through to a slower path for no reason.
    #
    # THE BUDGET IS SHARED ACROSS CANDIDATES AND ROOTS, not five calls PER candidate: a repo with several submodules multiplies "at most five candidates" into five times (1 + submodule count) calls the moment none of them resolve, which is exactly the unbounded shape this whole cap exists to prevent (case 96b, planted with 4 real submodules and a fabricated 40-hex sha, measured 25
    # calls before this counter existed). One counter spent depth-first -- root then each submodule for the CURRENT candidate before moving to the next -- keeps a single real submodule sha found on the first candidate cheap (root miss, submodule hit, done in 2 calls) while still hard-capping the worst case at five subprocess calls regardless of how many candidates or submodules exist.
    #
    # ONE `cat-file --batch-check` PER ROOT since R20260924.20, so the cost is the number of roots, never candidates times roots, and every candidate is asked at once. The roots now include the independent repos under private/ (`evidence_roots`): real shas of private/generative and private/growth were refused at 18:37:08Z and 18:37:16Z on 2026-09-24.
    toks = [tok for _, _, tok in sorted(cands)[:EVIDENCE_CANDIDATES]]
    if not toks:
        return False
    return any(_objects_in(r, toks) for r in evidence_roots(root))


# How many hex candidates one batch asks about. A batch costs one subprocess whatever its size; the cap only bounds a pathological line.
EVIDENCE_CANDIDATES = 16
# How deep under private/ an independent repo is looked for (R20260924.20, the Decision "Sibling repos for tick evidence"): private/growth/corporate/legal-tax/maasikas.emta.ee sits at depth 4.
SIBLING_DEPTH = 4
# Directories the walk never descends into: object stores and dependency trees, never a repo of our own.
_WALK_SKIP = frozenset({".git", "node_modules", ".venv", "venv", "__pycache__", "dist", "build"})
_EVIDENCE_ROOTS: dict[str, list[str]] = {}


def sibling_repo_roots(root):
    """Every git repo under `<root>/private/` down to SIBLING_DEPTH that is not a submodule, found by one walk and cached per root for the process. They are gitignored and independent, so neither `git -C root` nor `wl_git.submodules` ever sees their objects."""
    base = os.path.join(str(root), "private")
    known = {os.path.normpath(os.path.join(str(root), p)) for p, _b in wl_git.submodules(root)}
    found = []
    for cur, dirs, _files in os.walk(base):
        depth = 0 if cur == base else os.path.relpath(cur, base).count(os.sep) + 1
        if (
            depth
            and os.path.exists(os.path.join(cur, ".git"))
            and os.path.normpath(cur) not in known
        ):
            found.append(cur)
        if depth >= SIBLING_DEPTH or os.path.normpath(cur) in known:
            dirs[:] = []
            continue
        dirs[:] = sorted(d for d in dirs if d not in _WALK_SKIP)
    return found


def evidence_roots(root):
    """The repos a tick's sha may live in, in the order they are asked: `root`, its submodules, then the independent repos under private/ (`sibling_repo_roots`). Cached per root for the process."""
    key = os.path.abspath(str(root))
    if key not in _EVIDENCE_ROOTS:
        subs = [os.path.join(str(root), p) for p, _branch in wl_git.submodules(root)]
        _EVIDENCE_ROOTS[key] = [str(root), *subs, *sibling_repo_roots(root)]
    return _EVIDENCE_ROOTS[key]


def _objects_in(repo, toks):
    """True when `repo`'s object store holds any of `toks`: ONE `git cat-file --batch-check` for all of them. An ambiguous short sha or a missing one answers no; any failure answers no."""
    try:
        proc = subprocess.run(
            ["git", "-C", str(repo), "cat-file", "--batch-check"],
            input="".join(t + "\n" for t in toks),
            capture_output=True,
            text=True,
            timeout=20,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return False
    if proc.returncode != 0:
        return False
    return any(
        len(parts) >= 2 and parts[1] in ("commit", "tree", "blob", "tag")
        for parts in (ln.split() for ln in proc.stdout.splitlines())
    )


# v16: an issue reference is a URL, and completion_evidence passes on ANY URL by shape, so `--tick <me> <id> 'filed as .../issues/560'` closed a finding. That is the loophole the fix-in-session rule outlaws: filing settles nothing unless one of the three last-resort doors applies, and the tick has to say WHICH. Shape-only, the same division of labor as the WHY/HOW gate: whether the
# named door is TRUE is the judge's question, and every new tick already flows into the reggate/judge path.
ISSUE_REF_RE = re.compile(r"\S*github\.com/\S+/issues/\d+\S*|\bissues?\s+#\d+", re.IGNORECASE)
DOOR_RE = re.compile(r"door:(operator-only|operator-deferred|no-write-access)")


def issue_only_evidence(root, text):
    """True iff the evidence is ONLY an issue reference.

    Three conditions, all required: an issue reference is present, no door is named, and the text with issue references stripped carries no other evidence shape. So a tick that ALSO cites the fix (a real sha, an exit code, a run URL, a resolving file:line) passes, and only "I filed it" is refused.
    """
    if not ISSUE_REF_RE.search(text):
        return False
    if DOOR_RE.search(text):
        return False
    return not completion_evidence(root, ISSUE_REF_RE.sub(" ", text))


# Does this deferral's own WHY depend on the CI wait, or on something the wait cannot remove? The CI-waiting force below tells a session to execute a DEFAULT "because the wait was the only reason to hold it", and for a justified deferral that sentence is BACKWARDS: a justified one is precisely the one whose reason is written down, and the reason is usually not the run.
#
# THE FAILURE, 2026-09-04: an item deferred with "the remaining act is irreversible and outward-facing, gh secret delete cannot be undone" was told, four stops running, to execute its DEFAULT because the wait was all that held it. The session had to decline each time and re-justify, which is a round trip spent arguing with a template.
#
# Textual, not a model call: this runs on every stop and the question is cheap. The test is deliberately asymmetric -- only a WHY that NAMES the wait gets the "execute it now" instruction, so an unparseable or unusual reason falls to the safe side and asks the session rather than ordering it.
_WAIT_WHY = re.compile(
    r"\b(wait(ing)?|in flight|CI run|the run|pipeline|until (CI|the run)|green)\b",
    re.IGNORECASE,
)
# CHECKED FIRST, because a bare keyword match reads a DENIAL as an admission. The real deferral that exposed this opens "what blocks it is not the wait, it is that the remaining act is irreversible" -- and the positive pattern above happily finds `wait` in it. A session that writes down why the run is NOT its blocker must not be told the run was its only blocker.
_NOT_WAIT_WHY = re.compile(
    r"\bnot\s+(?:the\s+)?(?:wait(?:ing)?|blocked\s+on|waiting\s+on)\b"
    r"|\bis\s+NOT\s+waiting\b"
    r"|\bdoes\s+not\s+depend\s+on\s+(?:the\s+)?(?:run|wait|CI)\b"
    r"|\bnot\s+blocked\s+on\s+(?:any\s+)?run\b",
    re.IGNORECASE,
)


def deferral_waits_on_ci(rec):
    """True only when the deferral's WHY itself points at the run in progress."""
    why = (S.deferral_justification(rec) or {}).get("why") or ""
    if _NOT_WAIT_WHY.search(why):
        return False
    return bool(_WAIT_WHY.search(why))


def deferral_is_justified(rec):
    """Does this [?] carry a usable WHY and HOW (event field or inline tokens)? The shape test only; whether the justification is TRUE is the judge audit's question."""
    j = S.deferral_justification(rec)
    return bool(j.get("why") and j.get("how"))


# ---- v21: THE IDLE-STALL GATE ---------------------------------------------- WHY (operator, 2026-08-26): "it's very annoying that neither you have background agent nor running monitor/shell but you do stop even with remaining items! I see they're not blocked because of dependencies/questioning to me. You misuse the intention of the stop hook."
#
# The loophole was NOT that open items pass unnoticed -- `open-items` has always been a violation. It is that `open-items` sits in the ROTATING tier, so the cadence gate (see CADENCE_MAX_PAUSES and the `pause` computation in run_stop) ALLOWS the stop as long as the assistant said something new since the last demand. Case 214 pins exactly that: block -> new message -> allow. And the
# cap on consecutive pauses resets whenever the outstanding key set SHRINKS, so clearing any one rotating check -- a STATE.md rewrite, a refreshed brief, a plan touch-up -- refills the pause budget. Together those make an endless supply of hook-satisfying non-work: do one thing, stop, be pushed back, do one thing, stop.
#
# This gate is in the ALWAYS tier, which is the one thing the cadence cannot pause (guard A). It fires ONLY on the shape the operator described -- open work, nobody else carrying it, and nothing left the open state this turn -- and every one of its three exits (tick, lease, defer) is completable by the session alone in the same turn, so it converts into action rather than a
# deadlock.

#: A '## Remaining' line ASSERTING that an item has no blocker. That claim is
#: self-refuting: an item nobody is blocking is the next thing to do, not a
#: remainder. Deliberately narrow -- a bare "nothing" (as in "## Remaining\n-
#: nothing", which means the list is EMPTY) must not match, only an explicit
#: not-blocked assertion.
UNBLOCKED_CLAIM_RE = re.compile(
    r"blocked[ \t]*(?:on|by)?[ \t]*[:\-\u2014]?[ \t]*(?:nothing|none|no[ \t-]?one|nobody|n/?a)\b"
    r"|\bnot[ \t]+blocked\b"
    r"|\bno[ \t]+blocker[s]?\b"
    r"|\bunblocked\b"
    r"|\bready[ \t]+to[ \t]+(?:start|go|begin)\b",
    re.IGNORECASE,
)


def _strip_quoted_spans(text):
    """Blank out backticked and quoted spans.

    Shared by every detector whose trigger phrases appear in prose ABOUT the rule -- this file, CLAUDE.md and the hook's own messages all quote them. A gate that cannot survive being written about is too broad, and the fix is not a narrower pattern but ignoring the spans where quoting happens.

    THE IMPLEMENTATION MOVED TO wl_core (2026-08-27) when wl_admit's pending-ask gate needed the same treatment. This stays as the name six call sites here already use; what it must never become again is a SECOND copy of the regex, because the two would drift and only one of them would be the one anybody tested.
    """
    return C.strip_quoted_spans(text)


def unblocked_claims(last_msg, limit=6):
    """The '## Remaining' lines that claim an item is unblocked, at most `limit`.

    Backticked and quoted spans are stripped first, following the V_FOUND_NOT_FIXED / loop_finished_declared precedent that a gate which cannot survive being WRITTEN ABOUT is too broad -- and it matters here because any message discussing this check quotes its own trigger phrases.
    """
    if not last_msg:
        return []
    m = REMAINING_HEADING.search(last_msg)
    if not m:
        return []
    out = []
    for ln in last_msg[m.start() :].splitlines()[1:]:
        stripped = _strip_quoted_spans(ln)
        if UNBLOCKED_CLAIM_RE.search(stripped):
            out.append(ln.strip()[:140])
        if len(out) >= limit:
            break
    return out


# The "found, not fixed" FAMILY, not just that one phrase.
#
# The original detector matched `found,? not fixed` at line-lead and nothing
# else, so every near-synonym walked past it. Measured against one real session
# (2026-08-26): "Reported, not fixed (not my file)", "Agent finding I didn't fix", and "Findings in code I do not own -- not fixed, reported" ALL escaped, and the findings sat unfixed until the operator asked for them by hand. The rule they violate is the same one in every case; only the wording differed.
#
# Deliberately anchored at line-lead and stripped of quoted/backticked spans, on the V_FOUND_NOT_FIXED precedent: a gate that cannot survive being written about is too broad, and this file and CLAUDE.md both discuss the rule.
DEFERRED_FINDING_RE = re.compile(
    r"^[ \t>*_#-]{0,6}(?:"
    r"(?:found|reported|flagged|noticed|spotted)\s*[,:-]?\s*(?:but\s+)?not\s+fixed"
    r"|(?:findings?|defects?|issues?)\b[^\n]{0,60}?\bnot\s+fixed"
    # This one alternative is allowed to sit mid-line, because the phrasing that escaped in practice was "- Agent finding I didn't fix: ..." -- the admission trails the subject rather than leading it. Still bounded to a LIST line, so ordinary prose in a paragraph does not reach it.
    r"|[^\n]{0,80}?\b(?:did\s+not|didn't|have\s+not|haven't)\s+fix(?:ed)?\b"
    r"|not\s+fixed\s*[,(]?\s*(?:reported|flagged|not\s+my)"
    r")",
    re.IGNORECASE | re.MULTILINE,
)


def deferred_findings(last_msg, limit=6, tracked_ids=()):
    """Lines that report a finding the session chose not to fix, at most `limit`.

    A line citing `#<id>` of an item in `tracked_ids` (this session's open, leased or deferred items) is not reported: the verdict's own remedy is "`--add` it so it is tracked", and that line already names the tracked item. Measured 2026-10-07: a stop naming the leased residue item #9de9a8e9 was refused with that very remedy.
    """
    text = _strip_quoted_spans(last_msg or "")
    tracked = {t.lower() for t in tracked_ids if t}
    out = []
    for line in text.split("\n"):
        if DEFERRED_FINDING_RE.search(line):
            if tracked and any(
                c.lower() in tracked for c in re.findall(r"#([0-9a-fA-F]{6,12})\b", line)
            ):
                continue
            trimmed = line.strip()[:160]
            if trimmed and trimmed not in out:
                out.append(trimmed)
        if len(out) >= limit:
            break
    return out


def closed_sig(fold, session_id):
    """A digest of MY items that are NOT open, as id:state pairs.

    It moves when an item LEAVES the open state -- ticked, leased, or parked on the operator -- and for no other reason. Deliberately blind to `--update` and to new [ ] items: progress notes and fresh findings are talk and intake, neither of which is an item getting off the list, and the whole failure this gate exists for was a session that produced text every turn.

    Returns "" when the store cannot be read, and the caller treats "" as "unknown" and stays quiet -- an unreadable store must never manufacture an accusation.
    """
    try:
        rows = sorted(
            "%s:%s" % (r["id"], r["state"])
            for r in fold.items
            if r["state"] != " " and C.owned_by_me(r.get("owner"), session_id)
        )
    except Exception as exc:
        note_read_failure("stuck-signature", exc)
        return ""
    return hashlib.sha1(("|".join(rows)).encode("utf-8", "replace")).hexdigest()[:16]


def idle_stall(state_doc, fold, session_id, open_items, live_bg, in_flight):
    """(fired, why) -- is this stop the operator's stall?

    Fires when ALL hold:
      * at least one open `[ ]` item is MINE (peers' items never block here),
      * no background worker is running, so nothing is carrying work for me,
      * no live `[>]` lease is outstanding (classify_items has already failed an
        expired or malformed lease back into `open_items`, so this is a fresh or
        OS-verified one),
      * a baseline from a previous stop exists, and nothing has left the open
        state since it was taken.

    FIRST SIGHT NEVER FIRES. With no baseline there is no evidence about the turn, and the ordinary `open-items` violation blocks that stop anyway, so the quiet direction costs nothing and keeps the gate from accusing on a fact it has not observed.

    Deliberately NOT conditioned on a live work cron, which is what separates this from the I6 idle check next door: I6 asks "will anything ever wake this session again", and a cron answers it. This asks "is there work in hand that only I can do", and a cron does not answer that at all -- it just schedules the same stall for later.
    """
    sig = closed_sig(fold, session_id)
    prev = (state_doc.get("idlestall") or {}).get("sig")
    if sig:
        state_doc.setdefault("idlestall", {})["sig"] = sig
    if not open_items:
        return False, ""
    if live_bg:
        return False, "a background worker is running"
    if in_flight:
        return False, "an item is leased to a live worker"
    if not sig or prev is None:
        return False, "no baseline yet"
    if sig != prev:
        return False, "an item left the open state this turn"
    return True, "idle"


# ---- cron memory and docs drift --------------------------------------------


def loop_finished_declared(last_msg):
    """True when the session explicitly declares its work loop is over.

    V_LOOP_DIED offers two ways out: recreate the cron, OR "say out loud in your message that the loop is deliberately finished". The second branch DID NOT EXIST -- cron_memory compared a high-water mark and never read the message. A session that finished its campaign, retired its cron on purpose and said so plainly was blocked again on the very next stop, with no wording that
    could ever satisfy the check. The block text promised an affordance the code did not implement, which is worse than not offering it: it sends the session hunting for the right phrase instead of telling it to recreate the cron.

    Backticked and quoted spans are stripped before matching, following the V_FOUND_NOT_FIXED precedent that a gate which cannot survive being written about is too broad. It matters more here than there: this is an OPT-OUT, so a message merely QUOTING the instruction (as any message discussing this check does) must not silently switch the check off.
    """
    if not last_msg:
        return False
    stripped = re.sub(r"`[^`]*`|\"[^\"]*\"|“[^”]*”", " ", last_msg)
    done = r"(?:finished|done|completed?|retired|ended|over)"
    how = r"(?:deliberately|intentionally|on purpose)"
    return bool(
        re.search(r"\bloop\b[^.\n]{0,60}?\b%s\s+%s\b" % (how, done), stripped, re.IGNORECASE)
        or re.search(r"\b%s\s+%s\b[^.\n]{0,60}?\bloop\b" % (how, done), stripped, re.IGNORECASE)
    )


def cron_memory(worklist, session_id, live_count, declared_done=False):
    """(died, remembered_max) -- was a loop running before that is gone now?

    WHY THIS REPLACED A DECLARATION. v5 first made the session declare its next cron fire and blocked when that timestamp went stale. That check fired on its author twice: once on genuinely bad date arithmetic, and once simply because the loop had fired and the declaration had not been renewed yet. The second is not a defect, it is the design demanding maintenance of a fact the
    harness already reports.

    `session_crons` in the Stop event is authoritative, so the only thing worth remembering is the HIGH-WATER count. A session that once had a cron and now has none has lost its loop, which is the failure the operator actually cares about ("sometimes you stop the hourly loop and never start it again"). A session that never had one is not doing anything wrong.

    v9: the caller passes the WORK-cron count. Every live cron is a work cron now, so this equals the live cron count.
    """
    p = worklist.with_suffix(".croncount-%s" % (session_id or "unknown")[:8])
    try:
        remembered = int(p.read_text().strip())
    except (OSError, ValueError):
        remembered = 0
    if live_count > remembered:
        with contextlib.suppress(OSError):
            p.write_text(str(live_count))
        remembered = live_count
    if declared_done and live_count == 0 and remembered >= 1:
        # FORGET the high-water mark, do not merely skip this one stop. Without the reset the declaration would clear the block once and the check would fire again on the next stop, and the next, forever -- which is exactly what happened to the session that found this. A loop declared finished is finished; if a new one starts, live_count climbs above 0 again and the mark rebuilds
        # itself on its own.
        with contextlib.suppress(OSError):
            p.write_text("0")
        return False, remembered
    return (remembered >= 1 and live_count == 0), remembered


def docs_drift(root):
    """(state, drift_commits, docs_dir) -- how far the code has moved past the docs.

    THE FAILURE THIS CATCHES, measured on the session that asked for it: 44 commits touching .ci/.github/.claude since the design docs were last updated. Those documents are how a NEW or freshly-compacted session understands what is being built and why, so code moving without them does not merely leave stale prose behind, it deletes the next session's starting context.

    'absent' when there is no such directory, so the check scopes itself to projects that actually keep design docs and says so rather than passing quietly.
    """
    docs = pathlib.Path(root) / DESIGN_DOCS
    if not docs.is_dir():
        return "absent", 0, str(docs)
    last_docs = C._git(root, "log", "-1", "--format=%H", "--", DESIGN_DOCS)
    base = last_docs or C._git(root, "merge-base", "HEAD", "origin/main")
    if not base:
        return "absent", 0, str(docs)
    n = C._git(root, "rev-list", "--count", "%s..HEAD" % base, "--", *PROGRAM_SURFACE)
    drift = int(n) if n.isdigit() else 0
    # UNCOMMITTED doc edits count. The baseline above is the last COMMIT touching the docs, and this repo's standing rule is that work stays uncommitted until the operator asks for it. Without this, a session that dutifully updated the design docs was told at EVERY stop that they had drifted, and the only way to satisfy the check was to commit -- which that same rule forbids doing
    # unilaterally. The check could not distinguish "nobody updated the docs" from "somebody did, and is not allowed to commit yet", so it demanded the one action it must not provoke.
    if drift > DOCS_DRIFT_MAX and C._git(root, "status", "--porcelain", "--", DESIGN_DOCS):
        return "pending", drift, str(docs)
    return ("drifted" if drift > DOCS_DRIFT_MAX else "ok"), drift, str(docs)


# ---- v16: the plan-file convention (agent/PLAN-<slug>.md) -----------------
#
# A plan is the DURABLE design record: committed, so it survives compaction and a lost machine. That is what distinguishes it from the per-session agent/<me>/ directories beside it, whose STATE.md is the volatile cursor. A plan sits one level UP, at the tree root, because it belongs to the work rather than to whoever happened to write it. Plans are historical once executed, so only
# draft/executing/UNKNOWN ones are surfaced; done and superseded appear as a count. An unparseable Status line reads as UNKNOWN and is shown LOUDLY, per the V_PR_UNREADABLE convention that a check which cannot read must say so rather than pass quietly.
#
# Cost: SessionStart and PostCompact only. The Stop battery never reads plan files; the guide's single os.path.exists probe per TRIAGED item is the only plan-related work on the stop path.
#
# HANDOFF CHECKLISTS ARE THE EXCEPTION, and deliberately so (v20, wl_checklist). agent/programs/<slug>/CHECKLIST.md IS the enforcement point, so the full Stop battery does read those files -- a gate that refuses to look at its own subject is not a gate. A repo that keeps no handoffs pays one glob and nothing else.

# Accepts the shape the plans in this repo ACTUALLY use, which the first version did not: `**Status: DESIGNED, not started. <prose>**`. Requiring a bare `Status: word` line meant five of twelve real plans parsed as UNKNOWN -- a FORMAT mismatch reported as a content problem, which would have sent someone rewriting perfectly good plans to satisfy a regex. Optional markdown emphasis,
# and the first word wins with any trailing prose ignored.
#
# SECOND ROUND OF THE SAME BUG, 2026-08-25. The anchored form still required `Status:` to START a line, and two more real plans state it mid-line: agent/plans/PLAN-test-advisor.md Owner: b7baf3ee · 2026-08-24 · status: BUILT agent/plans/PLAN-chunk-store-browse-server.md Branch: `0815-1`. Status: design only, ... Both parsed UNKNOWN, and UNKNOWN is loud by design, so the stop hook
# told a session to go fix two plans that were already accurate and were not even its own. Exactly the failure the paragraph above describes, in a new format.
#
# So: try the anchored form first (unchanged precedence, so a real leading `Status:` line always wins), then fall back to `Status:` anywhere in the header block. The fallback is case-insensitive because `status: BUILT` is what the deviating plans write.
PLAN_STATUS_RE = re.compile(r"^\*{0,2}Status\*{0,2}:\s*([A-Za-z-]+)", re.MULTILINE)
PLAN_STATUS_INLINE_RE = re.compile(r"\bStatus\*{0,2}:\s*([A-Za-z-]+)", re.IGNORECASE)
PLAN_HEADER_LINES = 10
# `Owner: <session-prefix>` in the same header block. plan_drift_rows is scoped to the plans THIS session owns, so it needs to read the field, not just the status.
PLAN_OWNER_RE = re.compile(r"^\*{0,2}Owner\*{0,2}:\s*[`'\"]?([0-9A-Za-z_-]{4,})", re.MULTILINE)
# `compacted` joins the two original words for the same reason they are here: a compacted record is HISTORY, so plans_block counts it rather than listing it as live work, and plan_status_excerpt never picks one as "the newest live plan". `parked` is deliberately NOT here -- its work is unfinished, so it stays visible.
PLAN_DONE_STATES = ("done", "superseded", "compacted")
PLAN_EXCERPT_CHARS = 1500
PLAN_DRIFT_MAX = int(os.environ.get("WORKLIST_PLAN_DRIFT_MAX", "5"))
# How many of MY items must have moved past a plan before it counts as behind.
PLAN_DRIFT_MIN_MOVES = int(os.environ.get("WORKLIST_PLAN_DRIFT_MIN", "4"))


def plan_dir(root):
    return S.agent_plan_dir(root)


# A session id, as a whole token: 8 hex from the CLI, 12 from the old markdown. An `Owner:` value that is not one of these cannot be a session, so it must not be compared against one -- see plan_owner.
PLAN_OWNER_ID_RE = re.compile(r"\b([0-9a-fA-F]{8}|[0-9a-fA-F]{12})\b")
# A plan that says it is unowned is UNOWNED, whoever drafted it.
PLAN_UNOWNED_RE = re.compile(r"\bunowned\b", re.IGNORECASE)


def plan_owner(root, rel):
    """The owning SESSION ID in a plan's header block, or None when it declares none.

    Read separately rather than widened into `plan_records`'s tuple, which has three other callers that would all have to change arity for one consumer's benefit.

    WHY THIS IS NOT JUST THE FIRST WORD AFTER `Owner:`. It was, and that made 13 of the 46 plans in this repo PERMANENTLY invisible to every consumer -- 28% of the corpus, measured 2026-09-02. `owned_by_me` compares the value against a session id prefix, so a value that is not a session id matches NO session, forever, and the plan reads as peer-owned to everyone. Nothing errors;
    the plans just quietly leave scope. Three real shapes, all silently exempt:

        Owner: unowned (drafted by 9d92d9b6, 2026-08-28)  -> "unowned"
        Owner: whichever session picks it up              -> "whichever"
        Owner: session 9d92d9b6, branch 0826-3            -> "session"

    The last is the sharpest: the real id is RIGHT THERE and was thrown away.

    So: an explicit `unowned` wins outright, otherwise take the first session-shaped token on the line, otherwise None. `unowned` is checked FIRST on purpose -- "unowned (drafted by 9d92d9b6)" names an id that is not an owner, and reading it as one would hand the plan to a session that disclaimed it.
    """
    try:
        text = C.kept_text(pathlib.Path(root) / rel)
    except OSError as exc:
        note_read_failure("plan-owner", exc)
        return None
    head = "\n".join(text.splitlines()[:PLAN_HEADER_LINES])
    m = PLAN_OWNER_RE.search(head)
    if not m:
        return None
    line = head[m.start() :].split("\n", 1)[0]
    if PLAN_UNOWNED_RE.search(line):
        return None
    hit = PLAN_OWNER_ID_RE.search(line)
    return hit.group(1) if hit else None


def plan_records(root, tracked_only=False):
    """[(relpath, status, lines)] for every plan under agent/, folders included.

    `tracked_only` is passed straight to `wl_store.agent_plan_files`: True for a committed render, the default for the Stop hook's live view. That function's docstring says why the two differ.

    status is the parsed value lowercased, or 'UNKNOWN' when no Status line sits in the first PLAN_HEADER_LINES lines. Newest mtime first. Empty list when the directory is absent, so callers never have to know whether this project uses the convention.

    THE GLOB IS `wl_store.agent_plan_files` AND NOT A LITERAL HERE. A plan lives in one of four folders since the tree-lifecycle change, and a pointer left behind by a move is dropped there rather than filtered here, so this function, the census and the box ledger cannot disagree about what the corpus is.
    """
    rows = []
    for f in S.agent_plan_files(root, tracked_only=tracked_only):
        try:
            text = C.kept_text(f)
            mtime = f.stat().st_mtime
        except OSError:
            continue
        lines = text.splitlines()
        head = "\n".join(lines[:PLAN_HEADER_LINES])
        m = PLAN_STATUS_RE.search(head) or PLAN_STATUS_INLINE_RE.search(head)
        status = m.group(1).lower() if m else "UNKNOWN"
        try:
            rel = str(f.relative_to(root))
        except ValueError:
            rel = str(f)
        rows.append((rel, status, len(lines), mtime))
    rows.sort(key=lambda r: -r[3])
    return [(rel, status, n) for rel, status, n, _mt in rows]


_EPOCH_MIN = C.parse_stamp("1970-01-01T00:00:00Z")


def plan_drift_rows(root, fold, session_id, plan_max_read=12):
    """[(relpath, status)] for NON-DONE plans this session has worked past.

    The gap the operator named: plans were surfaced at SessionStart and PostCompact and NOWHERE else, so a session could work all day while the committed design record describing that work went stale. Nothing bound the two together. `plan_records` already existed; it simply had no caller on the stop path.

    THE TRIGGER IS WORK, NEVER THE CLOCK -- the lesson STATE.md's check paid for twice. A plan is not stale because time passed; a week-old plan whose work nobody touched is perfectly accurate. It is stale when THIS session has ticked, added or updated its own items since the plan was last written, because that is exactly when the durable record stops describing the work.

    Only DRAFT / EXECUTING / UNKNOWN plans count. A plan marked done or superseded is history, and demanding edits to history is how a check earns its way into being ignored.

    Ownership-scoped like every other signature here: a PEER's items moving is not a reason to rewrite MY plan.
    """
    recs = plan_records(root)
    if not recs:
        return []
    mine = [r for r in fold.items if C.owned_by_me(r.get("owner"), session_id)]
    if not mine:
        return []

    rows = []
    for rel, status, _lines in recs[:plan_max_read]:
        # OWNERSHIP, the half this check was missing. The docstring above has always promised "a PEER's items moving is not a reason to rewrite MY plan", but the scoping was applied only to the ITEMS: any executing plan in agent/ was then matched against them, so MY items moving demanded I rewrite a plan whose header says `Owner: <someone else>`. That is the exact shape recorded at
        # PLAN_STATUS_RE above -- "two plans that were already accurate and were not even its own" -- where only the status half was fixed. A plan with no Owner line stays in scope, matching the untagged-item rule in C.owned_by_me.
        owner = plan_owner(root, rel)
        if not C.owned_by_me(owner, session_id):
            continue
        # ONLY `executing` (and UNKNOWN, which is loud by design). A plan that SAYS it is being executed while this session's work moved past it is a direct contradiction, and that is the whole signal.
        #
        # `draft` and `ready` are deliberately exempt: a proposal not yet started is not made wrong by unrelated work happening elsewhere. The first cut flagged every non-done plan and produced TWELVE rows at once, most of them drafts this session had never touched -- a wall that teaches the reader to skip the check, which is worse than not having it. Drafts still surface at
        # SessionStart and PostCompact, where orientation is the point and enforcement is not.
        if str(status).lower() not in ("executing", "unknown"):
            continue
        try:
            mtime = (pathlib.Path(root) / rel).stat().st_mtime
        except OSError:
            # Unreadable is REPORTED, never silently skipped: a plan the check cannot stat is exactly the one worth naming out loud, per the V_PR_UNREADABLE convention that a check which cannot read must say so rather than pass quietly.
            rows.append((rel, "UNREADABLE"))
            continue
        # HOW MUCH work moved past it, not merely whether ANY did. A single tick is not a plan going stale, and treating it as one made the check UNSATISFIABLE: update the plan, tick the next item, and it is stale again before you have drawn breath. That is the same self-inflicted churn `state_world_sig` was fixed for -- a document staled by the very bookkeeping that follows
        # refreshing it.
        #
        # The threshold is what makes the exit real: update the plan and it stays quiet for the next few ticks, which is exactly how long a plan actually stays accurate.
        #
        # AND ONLY THIS PLAN'S WORK. Every item the session owned used to count against every executing plan it owned, so a session driving several plans at once saw each of them flagged by work on the others -- found 2026-09-24 when PLAN-stop-hook-refactor-enforcement.md, freshly updated, was re-flagged by ticks on an npm migration and a temp-dir leak fix. The only exit left was to touch an accurate plan, which is the fake freshness the message above forbids. An item belongs to a plan when its text names the plan's file, the shape every `--plan` tracker and hand-added plan item already carries.
        base = rel.rsplit("/", 1)[-1]
        moved = sum(
            1
            for r in mine
            if base in str(r.get("text") or r.get("basetext") or "")
            and (C.parse_stamp(str(r.get("upd") or "")) or _EPOCH_MIN).timestamp() > mtime
        )
        if moved >= PLAN_DRIFT_MIN_MOVES:
            note = "%s, %d item(s) moved since" % (status, moved)
            if str(status).lower() == "unknown":
                # The reader here has no context by construction. Give them the subject and the files rather than only the complaint.
                title, files = plan_orientation(root, rel)
                if title:
                    note += ' -- "%s"' % title
                if files:
                    note += "; opens: " + ", ".join(files)
            rows.append((rel, note))

    return rows


# An UNKNOWN plan is the one a fresh context most needs help with, so it gets the most help rather than the least.
PLAN_ORIENT_BYTES = int(os.environ.get("WORKLIST_PLAN_ORIENT_BYTES", "8192"))
PLAN_ORIENT_FILES = int(os.environ.get("WORKLIST_PLAN_ORIENT_FILES", "4"))
# A path-shaped token: at least one directory separator and a known source or doc extension. Deliberately narrow -- a prose sentence containing a slash is not a file, and a wrong pointer is worse than none for a reader with no context.
_PLAN_PATH_RE = re.compile(
    r"[A-Za-z0-9_.\-]+(?:/[A-Za-z0-9_.\-]+)+\.(?:go|ts|tsx|js|py|sh|md|json|yml|yaml|toml|sql)"
)


def plan_orientation(root, rel):
    """(title, [files]) for a plan whose Status could not be read.

    An UNKNOWN status says "this plan cannot be parsed" and stops, which tells the one reader who has no context precisely nothing. The operator asked for the opposite: a short description and the file names the plan mentions, so a new or compacted session knows what to open FIRST.

    Bounded on purpose. Only the first PLAN_ORIENT_BYTES are read (plans run to 10-20KB and the stop path must not become a file reader), and at most PLAN_ORIENT_FILES paths are reported, most-mentioned first -- a plan's own subject is the path it keeps returning to, while a passing reference is mentioned once.
    """
    try:
        with open(os.path.join(str(root), rel), encoding="utf-8", errors="replace") as fh:
            head = fh.read(PLAN_ORIENT_BYTES)
    except OSError:
        return "", []

    title = ""
    for line in head.split("\n"):
        if line.startswith("# "):
            title = line[2:].strip()[:90]
            break

    counts = {}
    for m in _PLAN_PATH_RE.finditer(head):
        hit = m.group(0)
        # The plan's own path is not a pointer to anywhere useful.
        if hit and not rel.endswith(hit):
            counts[hit] = counts.get(hit, 0) + 1
    ranked = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))

    return title, [f for f, _n in ranked[:PLAN_ORIENT_FILES]]


def plan_box_census(root, recs):
    """(per_relpath_counts, open_total, done_total, in_scope, exempt) for the boxes.

    S1 of agent/plans/PLAN-plan-file-lifecycle.md, and it exists because the operator asked "I feel like it only catches single file?" -- which was right, for TWO reasons and the smaller one was the known one.  # style-ok
    wl_planfile renders one plan per stop AND its NOT_STARTED_STATES filter drops the rest before it ever opens them: measured 2026-09-02, six of the eight box-carrying plans
    read `Status: draft`, hiding 72 of 88 open boxes, because `draft` has become this repo's default header on plans under ACTIVE execution rather than a marker for proposals.

    This census answers with the whole number instead. It runs from plans_block, which fires at SessionStart and PostCompact OUTSIDE the outq, so it cannot be starved the way the per-stop advisory was -- that one was shown once across six sessions in a day, at drain position 20 of 22 behind eleven priority-1 producers.

    Counts only, never quoted tasks: the advisory owns the quoting, and duplicating it here would rebuild the wall this is meant to replace.

    `wl_planfile` is the module-level import at the top of this file, not a deferred one. The first cut wrapped it in try/ImportError for "blindness", which was wrong twice over: wl_checks cannot load at all without it, so the arm was unreachable, and the control written to prove the arm had to fake `sys.modules` to reach it -- a control for a branch production can never take is
    the vacuous shape this file polices elsewhere. Both are gone. The caller's own `except Exception` at the plan-tasks advisory is what keeps a parser fault from wedging a stop.
    """
    counts, o_tot, d_tot, in_scope, exempt = {}, 0, 0, 0, 0
    for rel, status, _n in recs:
        try:
            text = (pathlib.Path(root) / rel).read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        open_t, done_t = wl_planfile.plan_boxes(text)
        if not (open_t or done_t):
            continue
        counts[rel] = (len(open_t), len(done_t))
        o_tot += len(open_t)
        d_tot += len(done_t)
        if wl_planfile.in_scope_status(status):
            in_scope += 1
        else:
            exempt += 1
    return counts, o_tot, d_tot, in_scope, exempt


def plans_block(root):
    """(listing, live_records): the non-done plans, one line each, plus one count line for the executed ones. ("", []) when there is nothing to say, so a project without plans emits no block at all.

    Each line carries its BOX COUNTS, and two summary lines carry the tree-wide totals -- see plan_box_census for why the per-stop advisory cannot supply them.

    W12 P1.7: THE NUMBERS COME FROM `agent/INDEX.md` NOW, not from opening every plan. Measured on this tree before the change, 166 `read_text` calls across 83 files and 2,018,737 bytes, on every SessionStart and every PostCompact, to print 56 lines. `wl_planindex.index_census` answers the same question from ONE file read plus a `stat` per plan.

    THE FALLBACK IS THE OLD PATH AND IT IS LOUD. An absent or stale index does not shorten this listing and does not empty it -- it rebuilds it by reading the plans, exactly as before, and PREPENDS a banner naming the state, the disagreement and the regeneration command. A plans block that went quiet because its index was missing would be a worse defect than the cost it saves, so
    the degraded path is slow-and-correct and never fast-and-blind.
    """
    stats = PI.plan_stats(root)
    if not stats:
        return "", []
    rows, state, detail = PI.index_census(root, stats=stats)
    # A fresh census omits untracked drafts by design (#0b93d454); the live listing still shows them, read the slow way, with no stale banner.
    if state != PI.CENSUS_FRESH or {r[0] for r in rows} != {s[0] for s in stats}:
        rows = PI.census_rows(root, plan_records=plan_records, plan_box_census=plan_box_census)
    head = PI.banner(state, detail, len(stats))
    # NEWEST FIRST, restored from the `stat` pass rather than from the committed file. `plan_records` has always sorted this way and `plan_status_excerpt` takes `live[0]` as "the newest live plan", so an index that dropped mtime would silently change which plan a compacted session gets excerpted. The sort is stable, so the by-path order inside an mtime tie is the same order
    # `sorted(d.glob(...))` gave the old path.
    mtimes = {rel: mt for rel, _sz, mt in stats}
    rows = sorted(rows, key=lambda r: -mtimes.get(r[0], 0.0))
    live = [r for r in rows if r[1] not in PLAN_DONE_STATES]
    big = PI.big_pieces(live)
    if not live:
        # PLANS EXIST BUT NONE ARE LIVE. This used to return ("", []), which made "every plan is done" indistinguishable from "this project has no plans" -- both printed nothing. It is a real and reportable state, so it now renders its summary lines. The `not stats` guard above still returns ("", []) for a project with no plans at all, which is the case the early return was
        # actually written for.
        tail = _plan_census_summary(rows)
        return (head + "\n".join(tail)) if tail else "", []
    # Big pieces sort FIRST, ahead of the mtime order otherwise in force -- the plan this session should finish next is not necessarily the one it touched most recently. `sorted` is stable, so ties within "big" and within "not big" keep their existing mtime order.
    ordered = sorted(live, key=lambda r: r[0] not in big)
    lines = []
    for rel, status, n, n_open, n_done, _size in ordered:
        suffix = ", %d open box(es), %d ticked" % (n_open, n_done) if (n_open or n_done) else ""
        mark = "! BIG PIECE ! " if rel in big else ""
        lines.append("  %s%s [%s] (%d lines%s)" % (mark, rel, status, n, suffix))
    done = len(rows) - len(live)
    if done:
        lines.append(
            "  (+%d done or superseded plan(s) in the same directory: historical "
            "record, read one only if you need the reasoning behind it)" % done
        )
    lines.extend(_plan_census_summary(rows))
    return head + "\n".join(lines), [(r[0], r[1], r[2]) for r in live]


def census_big_pieces(root):
    """(big, known): the plan paths the census marks big right now, and every plan path the census knows. The same rows, status filter and fallback `plans_block` uses, so the drift check and the listing a session copies from always agree."""
    stats = PI.plan_stats(root)
    if not stats:
        return set(), set()
    rows, state, _detail = PI.index_census(root, stats=stats)
    if state != PI.CENSUS_FRESH or {r[0] for r in rows} != {s[0] for s in stats}:
        rows = PI.census_rows(root, plan_records=plan_records, plan_box_census=plan_box_census)
    live = [r for r in rows if r[1] not in PLAN_DONE_STATES]
    return PI.big_pieces(live), {r[0] for r in rows}


#: How long one unchanged big-pieces drift stays silent after it was surfaced.
BIGPIECES_LATCH_MIN = int(os.environ.get("WORKLIST_BIGPIECES_LATCH_MIN", "60"))
# The `.md` is optional: a section naming `PLAN-backup-program` means the same file as one naming `PLAN-backup-program.md`.
_PLAN_NAME_RE = re.compile(r"PLAN-[A-Za-z0-9._-]*[A-Za-z0-9_-]")
_HEADING_RE = re.compile(r"^\s*#{1,6}\s", re.MULTILINE)


def big_pieces_section(body):
    """The text under STATE.md's `## Big pieces` heading, up to the next heading, or None when there is no such heading."""
    m = S.AGENT_BIG_RE.search(body or "")
    if not m:
        return None
    rest = body[m.end() :]
    rest = rest.split("\n", 1)[1] if "\n" in rest else ""
    nxt = _HEADING_RE.search(rest)
    return rest[: nxt.start()] if nxt else rest


def bigpieces_drift(root, body):
    """(report text, subjects) when the `## Big pieces` section disagrees with the census, None when it agrees or there is no section.

    DRIFT IS TWO THINGS. A named plan that is not a big piece now (finished, gone, or shrunk out of the mark), and a section naming NONE of the current big pieces while there are some. Naming only some of them is not drift: ties at the Nth place can make the mark wide, and the section is a focus list, not a copy of the census.
    """
    section = big_pieces_section(body)
    if section is None:
        return None
    big, known = census_big_pieces(root)
    by_base = {pathlib.PurePath(r).name: r for r in known}
    big_base = {pathlib.PurePath(r).name for r in big}
    named = sorted({n if n.endswith(".md") else n + ".md" for n in _PLAN_NAME_RE.findall(section)})
    lines, subjects = [], []
    for name in named:
        if name in big_base:
            continue
        why = "not a plan the census knows" if name not in by_base else "not a big piece now"
        lines.append("%s: %s" % (name, why))
        subjects.append("stale:%s" % name)
    if big and not (set(named) & big_base):
        lines.append("the section names none of the %d current big piece(s)" % len(big))
        subjects.append("none-of:%s" % ",".join(sorted(big_base)))
    if not lines:
        return None
    # ONE LINE, first: a rotating check that loses the pick is NAMED by its first line alone, so the finding has to be on it.
    lines.append("the census marks big now: %s" % (", ".join(sorted(big_base)) or "(none)"))
    return "; ".join(lines), subjects


def _plan_census_summary(rows):
    """The two tree-wide totals lines, or [] when no plan carries a box.

    Split out of plans_block because both of its exits need them and because the arithmetic is the part that has to agree with `plan_box_census` exactly: a plan with no boxes contributes NO row to the counts, which is why the filter is on `(open or ticked)` and not on the plan set.
    """
    boxed = [r for r in rows if r[3] or r[4]]
    if not boxed:
        return []
    o_tot = sum(r[3] for r in boxed)
    d_tot = sum(r[4] for r in boxed)
    in_scope = sum(1 for r in boxed if wl_planfile.in_scope_status(r[1]))
    return [
        "  %d plan file(s) carry %d open box(es) and %d ticked, tree-wide."
        % (len(boxed), o_tot, d_tot),
        "  %d of them are in scope for the per-stop advisory; %d are exempt by "
        "Status, so their boxes are counted HERE and nowhere else."
        % (in_scope, len(boxed) - in_scope),
    ]


def plan_status_excerpt(root, live):
    """(relpath, body) of the newest non-done plan's '## Status' section, capped. ("", "") when there is none, which is the honest answer for a draft that has not been taken over yet."""
    if not live:
        return "", ""
    rel = live[0][0]
    try:
        text = (pathlib.Path(root) / rel).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return rel, ""
    for chunk in text.split("\n## ")[1:]:
        title, _nl, body = chunk.partition("\n")
        if title.strip().lower() == "status":
            return rel, body.strip()[:PLAN_EXCERPT_CHARS]
    return rel, ""


def own_tree(event=None):
    """The session's own checkout, never the mapped root: C.project_root maps the landing tree to the main checkout (agent/plans/PLAN-two-track-merge-dev.md LT14), whose HEAD is the development branch, so a read of the session's branch, role or PR starts here."""
    return C.checkout_root(C.project_start(event))


def own_branch(event=None):
    """C.git_branch of `own_tree(event)`."""
    return C.git_branch(own_tree(event))


def triage_context(root, worklist, session_id=""):
    """The facts the CLI can honestly gather about a finding's blast radius.

    Passed to the triage judge AND printed in degraded mode, so the session self-assesses on exactly the same facts the model would have seen. `git status --porcelain` is the load-bearing one: it names the files this session already has in flight, which is what makes "is the fix's file set disjoint" an answerable question rather than a guess.
    """
    branch = own_branch()
    d = plan_dir(root)
    recs = plan_records(root)
    if not d.is_dir():
        plans = "%s does not exist yet (creating it is part of writing a plan)" % d
    else:
        plans = "%s exists, %d plan file(s)" % (d, len(recs))
    status = C._git(root, "status", "--porcelain") or ""
    rows = [ln for ln in status.splitlines() if ln.strip()][:40]
    files = "\n".join("    " + ln for ln in rows) or "    (working tree clean)"
    try:
        fold = S.load(worklist, sync=False)
        open_n = sum(
            1
            for r in fold.items
            if r["state"] in (" ", ">", "?")
            and (not session_id or C.owned_by_me(r["owner"], session_id))
        )
        opens = "%d" % open_n
    except Exception:
        # Kept silent on purpose: the fallback value itself says "unknown (the store could not be read)" in the rendered line.
        opens = "unknown (the store could not be read)"
    return (
        "  branch: %s\n"
        "  plan directory: %s\n"
        "  files this session already has in flight (git status --porcelain, "
        "first 40):\n%s\n"
        "  open items this session is already tracking: %s"
        % (branch or "(none)", plans, files, opens)
    )


# ---- v11: the store-derived stop guide -------------------------------------- WHY (operator, 2026-07-30): "--list should be used always on stop hook to output enforced guided instructions." The defect this fixes is structural: v10 stamped every item and the hand-authored Remaining prose never read the store, so the tracing existed and the report ignored it. The guide is emitted
# on EVERY full stop, allow and block alike, so the session bases its report on the store instead of memory.
#
# BOUNDED HARD, because the live store folds 831 items (550 KB as a raw --list) and this hook fires on every stop: only the ACTIONABLE slice is emitted (open, in-flight, deferrals and expired leases -- never [x]), at most GUIDE_MAX lines, each capped, and a cap that drops anything SAYS SO with the count, because a silent cap reads as "that is everything".

GUIDE_MAX = int(os.environ.get("WORKLIST_GUIDE_MAX", "12"))
# How long a SUBMODULE POINTER MOVED warning stays silent for one unchanged set of (path, sha) subjects, through `vadd(..., subject=, latch_min=)`. Time-boxed on purpose: a permanent acknowledgement would go silent on a pointer somebody forgot, and a forgotten pointer ships whatever the parent last recorded. A move to a new sha changes the subject and re-fires at once. A
# DECISION is no longer read out of item prose (the substring scan that was `submodule_decision_recorded`): it is an operator ruling, `worklist.py --rule <me> submodule <path>@<sha> '<why>'`, which every session's check consults before firing (wl_ruling).
SUBMODULE_LATCH_MIN = int(os.environ.get("WORKLIST_SUBMODULE_LATCH_MIN", "15"))


GUIDE_TEXT_CHARS = 90

# The allow-report diet (operator, 2026-07-31: "Why I see such a big output?"). Slow-moving advisory sections re-show only when their content changes or after this many minutes, whichever comes first.
REPORT_REFRESH_MIN = int(os.environ.get("WORKLIST_REPORT_REFRESH_MIN", "360"))

# ---- the allow-report OUTPUT QUEUE ------------------------------------------ The diet above deduplicated sections; this bounds how many reach one stop. Sections are ENQUEUED AT COMPUTE TIME, at their producer's call site, never in the emit block -- because emit() exits the process, and two producers (the liveness ladder and dead-session archiving) spend a
# one-shot budget BEFORE the block emit at run_stop's violations branch. Their text was only ever appended on the allow path, so a stop that blocked for an unrelated reason swallowed them for good: the rung is recorded, the item is already [~], the [?] is already appended, and nothing re-fires. An entry that lands in the state doc the moment its producer spends that budget survives
# a block, a judge block, a crash and a restart.
# Fixed at 3, not tunable. A prior env knob (WORKLIST_REPORT_PER_STOP) let a session widen the drain to see everything at once, which is exactly the emergency valve that made the queue's own backlog invisible. The two tests pinning this number -- test_181 (tier order) and the padded test_201/209K fixtures (randomization robustness) -- assume this exact value; raising it again
# reopens the vacuity those tests were rescued from.
OUTQ_PER_STOP = 3
OUTQ_MAX = int(os.environ.get("WORKLIST_OUTQ_MAX", "40"))


def _outq(state_doc):
    """The queue sub-doc, seeded from the v11 report_seen ledger on first sight.

    Without the seed the first upgraded stop re-shows every already-latched advisory at once, which is precisely the symptom being fixed. report_seen is left in place unread rather than deleted: a sole-operator clean break still should not make that stop the noisiest one the session ever saw."""
    q = state_doc.get("outq")
    if not isinstance(q, dict):
        q = {"seq": 0, "items": [], "shown": dict(state_doc.get("report_seen") or {})}
        state_doc["outq"] = q
    q.setdefault("seq", 0)
    q.setdefault("items", [])
    q.setdefault("shown", {})
    return q


def _outq_cap(q):
    """Hold OUTQ_MAX by dropping non-sticky entries, lowest priority first then oldest first. A sticky entry is NEVER dropped, even when stickies alone exceed the cap: a one-shot the cap ate is a one-shot lost."""
    items = q["items"]
    if len(items) <= OUTQ_MAX:
        return
    for e in sorted(
        (e for e in items if not e.get("sticky")),
        key=lambda e: (-int(e.get("prio") or 0), int(e.get("seq") or 0)),
    ):
        if len(items) <= OUTQ_MAX:
            break
        items.remove(e)


# ---- THE ADVISORY DIGEST (operator ruling 2026-12-18; .claude/config/effort.json, the `advise` mark) ----
# A check the table marks `advise` never blocks by itself. Each one that fires is recorded here, the violation at the effort filter (`advise_split`) and the advisory at `outq_add`, and every one of the stop rides ONE digest (`advise_digest`): at most wl_effort.ADVISE_DIGEST_LINES lines, at most once in wl_effort.ADVISE_DIGEST_MIN minutes per session. THE GUARD against an advisory nobody reads hiding a real problem: one whose content stood unchanged for wl_effort.ADVISE_STALE_HOURS hours blocks that stop once (`advise_stale`), then its clock restarts and it advises again.
#
# The state doc holds `advise: {"rows": {key: {"sig", "since", "seen", "origin"}}, "digest_at"}`. `sig` hashes the text with every digit run folded to one `0`, so a live minute counter or a grown count is the same content; `since` is when that content was first seen and `seen` when it last fired. A row whose key did not fire for ADVISE_STALE_HOURS starts over when it fires again: only content that kept firing is "unchanged".
ADVISE_HEAD = "ADVISORIES (%d open; none blocks. One left unchanged for %d hours blocks once. Next digest in %d minutes):"
ADVISE_MORE = "    (+%d more: %s)"
ADVISE_STALE_NOTE = (
    "ADVISORY UNCHANGED FOR %d HOURS (`%s`, first seen %s). It blocks this one stop, then "
    "advises again for %d hours: do what it names, or close or hold what it names.\n%s"
)
ADVISE_LINE_MAX = 150
_ADVISE_DIGITS = re.compile(r"\d+")
# The advise keys this stop fired, key -> text. One process is one stop; `_stop_setup` clears it for an in-process caller.
_ADVISE_LIVE: dict[str, str] = {}


def advise_sig(text):
    """The content signature of an advisory: sha1 of the text with every digit run folded to `0`."""
    folded = _ADVISE_DIGITS.sub("0", str(text or ""))
    return hashlib.sha1(folded.encode("utf-8", "replace")).hexdigest()[:12]


def _advise_rows(state_doc):
    st = state_doc.get("advise")
    if not isinstance(st, dict):
        st = state_doc["advise"] = {}
    if not isinstance(st.get("rows"), dict):
        st["rows"] = {}
    return st, st["rows"]


def advise_note(state_doc, key, text, origin):
    """Record that advise key `key` fired this stop with `text` (`origin` is `check` for a violation, `queue` for an `outq_add`). True when the row is new or its content changed, which is when the caller persists the state doc."""
    _st, rows = _advise_rows(state_doc)
    sig, now = advise_sig(text), C.stamp_now()
    row = rows.get(key)
    idle = C.stamp_age_min(row.get("seen", "")) if isinstance(row, dict) else None
    changed = (
        not isinstance(row, dict)
        or row.get("sig") != sig
        or idle is None
        or idle >= wl_effort.ADVISE_STALE_HOURS * 60
    )
    if changed:
        row = rows[key] = {"sig": sig, "since": now}
    row["seen"], row["origin"] = now, origin
    _ADVISE_LIVE[str(key)] = str(text or "")
    return changed


def advise_split(state_doc, violations, level, compaction_due=False):
    """`violations` at `level`, by the table (wl_effort.verdict): the ones that block come back in order, the `advise` ones are recorded for the digest (`advise_note`) and dropped, the `off` ones are dropped."""
    kept = []
    for ev in violations:
        got = wl_effort.verdict(ev[0], level, compaction_due=compaction_due)
        if got == wl_effort.BLOCK:
            kept.append(ev)
        elif got == wl_effort.ADVISE:
            advise_note(state_doc, ev[0], ev[2], "check")
    return kept


def advise_stale(state_doc):
    """[(key, always False, text)] for every advisory of this stop whose content stood unchanged for wl_effort.ADVISE_STALE_HOURS hours: each blocks this stop once. Its `since` restarts here, so the next stop advises again and the same content blocks again only after another full window. A row whose `since` cannot be read is restarted and named in READ_FAILURES, never taken for stale. A row that did not fire this stop and has not fired for two windows is dropped."""
    _st, rows = _advise_rows(state_doc)
    hours = wl_effort.ADVISE_STALE_HOURS
    out = []
    for key in sorted(_ADVISE_LIVE):
        row = rows.get(key)
        if not isinstance(row, dict):
            continue
        age = C.stamp_age_min(row.get("since", ""))
        if age is None:
            note_read_failure(
                "advise-digest",
                ValueError(
                    "the advise row of %s has no readable `since` (%r)" % (key, row.get("since"))
                ),
            )
            row["since"] = C.stamp_now()
            continue
        if age < hours * 60:
            continue
        out.append(
            (
                key,
                False,
                ADVISE_STALE_NOTE % (hours, key, row["since"], hours, _ADVISE_LIVE[key]),
            )
        )
        row["since"], row["blocked"] = C.stamp_now(), C.stamp_now()
    # A row whose key has not fired for two windows is dropped: `advise_note` would start it over anyway, and a per-subject key (`cl-waves:<slug>`) would otherwise stay in the state doc for the life of the session.
    for key in [k for k in rows if k not in _ADVISE_LIVE]:
        seen = rows[key].get("seen", "") if isinstance(rows[key], dict) else ""
        idle = C.stamp_age_min(seen)
        if idle is None or idle >= 2 * hours * 60:
            del rows[key]
    return out


def advise_digest(worklist, session_id, state_doc, skip=()):
    """The digest of this stop's advisories, or "" when none fired or the last digest of this session is younger than wl_effort.ADVISE_DIGEST_MIN minutes. At most wl_effort.ADVISE_DIGEST_LINES lines: the head, then one `key: first line` each, the longest-unchanged first, and a `+N more` line naming the keys that did not fit. Keys in `skip` (the ones this stop blocks on) are left out. Stamps `digest_at` and persists, because the caller emits and emit() exits."""
    st, rows = _advise_rows(state_doc)
    keys = sorted(
        (k for k in _ADVISE_LIVE if k not in skip),
        key=lambda k: (str((rows.get(k) or {}).get("since") or ""), k),
    )
    if not keys:
        return ""
    age = C.stamp_age_min(st.get("digest_at", ""))
    if age is not None and age < wl_effort.ADVISE_DIGEST_MIN:
        return ""
    room = wl_effort.ADVISE_DIGEST_LINES - 1
    shown = keys if len(keys) <= room else keys[: room - 1]
    lines = [ADVISE_HEAD % (len(keys), wl_effort.ADVISE_STALE_HOURS, wl_effort.ADVISE_DIGEST_MIN)]
    for key in shown:
        first = (_ADVISE_LIVE[key].strip("\n").splitlines() or [""])[0]
        lines.append(("    %s: %s" % (key, first))[: ADVISE_LINE_MAX + 4])
    if len(keys) > len(shown):
        lines.append(
            (ADVISE_MORE % (len(keys) - len(shown), ", ".join(keys[len(shown) :])))[
                : ADVISE_LINE_MAX + 4
            ]
        )
    st["digest_at"] = C.stamp_now()
    S.save_state(worklist, session_id, state_doc)
    return "\n".join(lines)


def outq_add(
    worklist, session_id, state_doc, key, text, prio, sticky=False, refresh_min=None, on_change=True
):
    """Queue one allow-report section. Persists the state doc immediately.

    Returns True when an entry was added or refreshed, False when the call was absorbed (unchanged content inside its refresh window, or already queued). The return value is for the suite and for a caller that wants to skip building an expensive body; nothing in run_stop needs it.

    PERSISTS ON EVERY CALL, deliberately. Six of run_stop's emit paths do not save the state doc before emitting, so a "save at the end" contract would lose exactly what this queue exists to keep. The cost is at most about ten tempfile+os.replace writes on a path that already runs git and gh subprocesses.

    THE EFFORT LEVEL GATES IT (agent/plans/PLAN-stop-hook-effort.md): a key that .claude/config/effort.json does not show at the level `run_stop` activated (effort `off`, or a row marked `none`) is not queued at all, and the call returns False. A key the table marks `advise` is not queued either: at `on` it is recorded for the advisory digest (`advise_note`), and the call returns True when its content is new."""
    if wl_effort.digested(key, wl_effort.active()):
        wl_outcomes.note(state_doc, key, text, True)
        _fresh = advise_note(state_doc, key, text, "queue")
        S.save_state(worklist, session_id, state_doc)
        return _fresh
    _shown = wl_effort.advises(key, wl_effort.active())
    # The outcome ledger records every advisory, shown or hidden (agent/plans/PLAN-stop-hook-effort-tuning.md T1).
    wl_outcomes.note(state_doc, key, text, _shown)
    if not _shown:
        return False
    q = _outq(state_doc)
    items = q["items"]
    sig = hashlib.sha1(text.encode("utf-8", "replace")).hexdigest()[:12]
    # A one-shot's entry key carries its own sig, so two different bodies under one section name never overwrite each other. There is deliberately NO shown-ledger for sticky keys: a one-shot producer cannot re-fire, so a ledger that could suppress one is a way to lose it. Showing one twice is cosmetic; dropping one is the failure this queue exists to prevent.
    ekey = "%s:%s" % (key, sig) if sticky else key
    cur = next((e for e in items if e.get("key") == ekey), None)
    added = False
    if sticky:
        if cur is None:
            q["seq"] = int(q.get("seq") or 0) + 1
            items.append(
                {
                    "key": ekey,
                    "prio": prio,
                    "sticky": True,
                    "sig": sig,
                    "text": text,
                    "at": C.stamp_now(),
                    "seq": q["seq"],
                }
            )
            added = True
    elif cur is not None and not on_change:
        # Identity is the KEY alone: the backoff tip's wording carries a live minute counter, so a content hash would re-enqueue it every stop. The freshest wording rides the position the entry already earned.
        if cur.get("text") != text:
            cur["text"], cur["sig"] = text, sig
            added = True
    elif cur is not None:
        if cur.get("sig") != sig:
            # Changed content re-enqueues AT ITS PRIORITY: a new seq sends it to the back of its own class rather than jumping the queue.
            q["seq"] = int(q.get("seq") or 0) + 1
            cur["text"], cur["sig"], cur["seq"] = text, sig, q["seq"]
            cur["at"] = C.stamp_now()
            added = True
    else:
        window = REPORT_REFRESH_MIN if refresh_min is None else refresh_min
        prev = q["shown"].get(key) or {}
        age = C.stamp_age_min(prev.get("at", ""))
        fresh = age is not None and age < window
        if not (fresh and (prev.get("sig") == sig or not on_change)):
            q["seq"] = int(q.get("seq") or 0) + 1
            items.append(
                {
                    "key": key,
                    "prio": prio,
                    "sticky": False,
                    "sig": sig,
                    "text": text,
                    "at": C.stamp_now(),
                    "seq": q["seq"],
                }
            )
            added = True
    if added:
        _outq_cap(q)
        S.save_state(worklist, session_id, state_doc)
    return added


# THE ONE STOP'S TIMING FACTS (agent/plans/PLAN-stop-hook-retro-20261202.md R20261202.8): run_stop records where the stop writes, `blocklog` marks it blocked with its lead key, and the judge path records the judge call's facts (wl_judge.last_call, R20261202.9). worklist.py's `__main__` guard writes them once per stop through `stoptime_flush`, passing and blocked alike, because a passing stop left no per-check row and 11.19 h of 17.9 h of measured stop time could not be split.
_STOPTIME: dict = {
    "worklist": None,
    "root": None,
    "me8": "",
    "blocked": False,
    "lead_key": "",
    "judge_call": None,
}


def stoptime_begin(worklist, me8, root=None):
    """Arm this stop's timing row: where it is written, nothing blocked yet. `root`, the stop's project root, is where the chain-ledger row goes (`stoptime_chain_row`); None writes none."""
    _STOPTIME.update(
        worklist=worklist, root=root, me8=me8, blocked=False, lead_key="", judge_call=None
    )


def stoptime(worklist, me8, blocked, lead_key, judge_call=None, ms=None):
    """Append one row per stop to `.stoptime-<me8>.jsonl` in the ledger directory, beside the blocklog: `{at, blocked, lead_key, ms}` (and `judge`, the judge call's facts, when the judge ran); `ms` is the per-check durations (`R.durations()` when None). One O_APPEND line; a log that cannot be written changes nothing."""
    ms = R.durations() if ms is None else ms
    row = {"at": C.stamp_now(), "blocked": bool(blocked), "lead_key": lead_key, "ms": ms}
    if judge_call:
        row["judge"] = judge_call
    with contextlib.suppress(OSError):
        path = S.ledger_path(worklist.with_suffix(".stoptime-%s.jsonl" % me8))
        path.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(str(path), os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o644)
        try:
            os.write(fd, (json.dumps(row) + "\n").encode("utf-8"))
        finally:
            os.close(fd)


def _dispatch():
    """`rediacc_hooks.dispatch`, through the canonical sys.path hop loaded by file (this module lives outside that package), as `wl_core._commit_policy` loads commit_policy."""
    helper = pathlib.Path(__file__).resolve().parents[2] / "rediacc_hooks" / "syspath.py"
    spec = importlib.util.spec_from_file_location("_wl_checks_dispatch_syspath", helper)
    if spec is None or spec.loader is None:
        raise ImportError("cannot load %s" % helper)
    syspath = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(syspath)
    syspath.on_sys_path(syspath.CLAUDE_DIR)
    from rediacc_hooks import dispatch

    return dispatch


def stoptime_chain_row(st, ms):
    """The stop's one row in the chain ledger (`dispatch.record_stop`, fable brief 1, hole 8): the per-check milliseconds `ms`, blocked and its lead key, under `<root>/<dispatch.LEDGER_REL>` of the stop's project root, the ledger the hook report reads. True once written; a stop armed with no root writes none (False), and a dispatch that cannot load is named on stderr (False), so the stop's decision never depends on it."""
    if not st.get("root"):
        return False
    try:
        dispatch = _dispatch()
    except (ImportError, OSError) as exc:
        _sys.stderr.write(
            "stop timing: rediacc_hooks.dispatch could not load (%s: %s); the stop wrote no chain-ledger row\n"
            % (type(exc).__name__, exc)
        )
        return False
    return dispatch.record_stop(
        st["me8"] or None,
        ms,
        blocked=st["blocked"],
        lead_key=st["lead_key"],
        ledger=pathlib.Path(st["root"]).joinpath(*dispatch.LEDGER_REL),
    )


def stoptime_flush():
    """Write the armed stop's timing row once (worklist.py's SystemExit handler calls it on every stop exit), and its chain-ledger row (`stoptime_chain_row`), then disarm. A stop that never armed (another mode, or a crash before run_stop) writes nothing, and a failure is swallowed: timing never changes a decision."""
    st = dict(_STOPTIME)
    _STOPTIME["worklist"] = None
    if st["worklist"] is None:
        return
    ms = R.durations()
    with contextlib.suppress(Exception):
        stoptime(st["worklist"], st["me8"], st["blocked"], st["lead_key"], st["judge_call"], ms)
    stoptime_chain_row(st, ms)


def blocklog(worklist, me8, key, named=(), judge=None):
    """Append one row per BLOCKED stop to `.blocklog-<me8>.jsonl` in the ledger directory (wl_store.ledger_path, beside the worklist where there is none): the key the block leads with, every other outstanding key it named, and the judge's flags when the judge blocked (agent/plans/PLAN-stop-hook-retro-20260924.md R.10).

    The retro counts blocks per key from this file instead of grepping a 222 MB transcript. One small O_APPEND line; a log that cannot be written never changes the block.

    `ms` is each run_stop segment's duration so far in whole milliseconds (wl_stopregistry.durations, agent/plans/PLAN-tooling-speed.md D4), the open segment counted up to this row; a segment the stop never reached is absent.

    It also marks this stop's timing row blocked under `key` (`stoptime_flush`, R20261202.8), and a judge row carries the judge call's facts as `judge.call` (R20261202.9), a judge-unavailable one included, since a timed-out call is the one whose wall time matters most.
    """
    if _STOPTIME["worklist"] is not None and not _STOPTIME["blocked"]:
        _STOPTIME.update(blocked=True, lead_key=key)
    judge = dict(judge or {})
    if judge and _STOPTIME.get("judge_call"):
        judge["call"] = _STOPTIME["judge_call"]
    row = {
        "at": C.stamp_now(),
        "key": key,
        "named": list(named)[:40],
        "judge": judge,
        "ms": R.durations(),
    }
    with contextlib.suppress(OSError):
        path = S.ledger_path(worklist.with_suffix(".blocklog-%s.jsonl" % me8))
        path.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(str(path), os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o644)
        try:
            os.write(fd, (json.dumps(row) + "\n").encode("utf-8"))
        finally:
            os.close(fd)


def judge_flags(verdict, reggate=""):
    """The judge facts a blocklog row carries: the verdict, and which obligations its reason shows fired. `blocklog` adds the judge call's facts (`call`, R20261202.9) to whatever judge dict it is handed."""
    reason = str((verdict or {}).get("reason") or "")
    return {
        "verdict": str((verdict or {}).get("verdict") or ""),
        "sweep": "SWEEP THE CLASS" in reason,
        "proof": "PROOF OBLIGATION" in reason,
        "reggate": reggate,
    }


def bank_judge_answer(state_doc, verdict, err):
    """Bank what the next stop's judge reads from this one: the signature of a continue that named only blocked items (wl_judge.settle_finished_reraise, `blocked_ask`), cleared by an answered stop that names none. A judge that did not answer (`err`) changes nothing."""
    if err is None:
        state_doc["judge_blocked_ask"] = (verdict or {}).get("blocked_ask") or ""


# The continues the judge's settle rules read as stop, each reported under its own key and never blocked on: a content-free continue (wl_judge.settle_contentless, R20261110.7), a continue for work finished in a lease or still blocked on the same blocker (settle_finished_reraise, R20261117.3), and a question ordered while the operator is away over parked items that all carry a DEFAULT (settle_away_ask, R20261125.5).
JUDGE_SETTLED_KEYS = (
    ("contentless", "judge-contentless"),
    ("finished_reraise", "judge-finished-reraise"),
    ("away_ask", "judge-away-ask"),
)


def queue_judge_settled(worklist, session_id, state_doc, verdict):
    """Queue each settled continue of `verdict` (JUDGE_SETTLED_KEYS) as a priority-2 report section."""
    for field, key in JUDGE_SETTLED_KEYS:
        if verdict.get(field):
            outq_add(worklist, session_id, state_doc, key, str(verdict[field]), 2)


def outq_drain(worklist, session_id, state_doc, n, rng=None, only=None):
    """(texts, remaining): up to n entries, TIER ORDER preserved, same-tier choice randomized.

    Priority tiers are still released strictly ascending (a priority-3 item never displaces a priority-1 one), but which entries fill a tier's share of the budget is now picked at random rather than FIFO by `seq`. This is deliberate: at a fixed budget of `OUTQ_PER_STOP`, FIFO meant an old same-tier item could sit queued indefinitely behind a stream of newer arrivals at
    the same priority, which is exactly the starvation shape `test_176`'s planted-defect control exists to catch -- randomization spreads that risk across every same-tier entry instead of concentrating it on whichever one happened to queue first.

    `rng` is the whole determinism seam: `None` resolves to the module-level `random` for real stops, and a test passes `random.Random(seed)` to drive the same code path in-process rather than trying to reach a subprocess's random state.

    Removes exactly those entries BY IDENTITY (never by slicing or clearing -- a clear silently eats every one-shot that had not reached its turn), records shown[] for the volatile ones, and persists before returning, because the caller emits and emit() exits the process.

    `only`, when given, is a predicate over the entry's display key: entries it rejects are neither candidates nor touched, and stay queued (focus mode's batching). The returned remaining count still counts them."""
    q = _outq(state_doc)
    r = rng if rng is not None else random
    tiers: dict[Any, Any] = {}
    for e in q["items"]:
        if only is not None and not only(_outq_display_key(e)):
            continue
        tiers.setdefault(int(e.get("prio") or 0), []).append(e)
    take = []
    budget = max(0, n)
    for prio in sorted(tiers):
        if budget <= 0:
            break
        pool = tiers[prio]
        if len(pool) <= budget:
            take.extend(pool)
            budget -= len(pool)
        else:
            take.extend(r.sample(pool, budget))
            budget = 0
    # A DIGEST, NOT A QUEUE OF FACTS. Every settled regression-gate outcome is a sticky one-line fact that is not asked again; released one per stop they took a stop each, and a long session accumulated twenty-five of them. When one comes due, ALL of its siblings ride the same stop as one section, so the queue holds at most one of them however many fixes settled.

    def is_settled(e):
        return str(e.get("key", "")).startswith("reg-settled:")

    if any(is_settled(e) for e in take):
        ordered = sorted(
            (e for e in q["items"] if is_settled(e)), key=lambda e: int(e.get("seq") or 0)
        )
        merged = dict(ordered[0])
        merged["text"] = "\n".join(e.get("text", "") for e in ordered)
        q["items"] = [e for e in q["items"] if not is_settled(e)] + [merged]
        take = [e for e in take if not is_settled(e)] + [merged]
    picked = {id(e) for e in take}
    for e in take:
        if not e.get("sticky"):
            q["shown"][e["key"]] = {"sig": e.get("sig", ""), "at": C.stamp_now()}
    q["items"] = [e for e in q["items"] if id(e) not in picked]
    S.save_state(worklist, session_id, state_doc)
    return [e.get("text", "") for e in take], len(q["items"])


OUTQ_DIGEST_MAX = 6
# A blocked stop carries the rotating behavioral hint at most this often (agent/plans/PLAN-stop-hook-continuity.md P0.5). A sealed literal: a hint on every block would be the always-fires prompt that gets skimmed.
BLOCK_HINT_MIN = 30


def _outq_display_key(e):
    """The section name a reader recognises: a sticky entry's key carries `:<sig>` for identity, which is noise on a digest line."""
    key = str(e.get("key") or "")
    sig = str(e.get("sig") or "")
    return key[: -len(sig) - 1] if e.get("sticky") and sig and key.endswith(":" + sig) else key


def _outq_group_line(key, entries):
    """The one digest line for every multi-line entry under `key`. The ladder names its quiet subjects by id; any other key shows its newest entry's first line and a count."""
    if key == "ladder":
        ids = []
        for e in entries:
            for ident in re.findall(r"#([0-9a-f]{6,})", str(e.get("text") or "")):
                if ident not in ids:
                    ids.append(ident)
        return M.N_OUTQ_LADDER_LINE % (len(ids), ", ".join("#" + i for i in ids[:8]))
    newest = max(entries, key=lambda e: int(e.get("seq") or 0))
    first = (str(newest.get("text") or "").strip("\n").splitlines() or [""])[0]
    return first if len(entries) == 1 else "%d queued, newest: %s" % (len(entries), first)


def outq_digest(worklist, session_id, state_doc, n=OUTQ_DIGEST_MAX, skip=(), only=None):
    """The blocked stop's view of the advisory queue: (digest text or "", delivered count).

    One line per entry, `key: first line`, highest priority (lowest number) first then oldest, at most `n` lines. An entry whose WHOLE text is one line has been fully shown by that line, so it is DELIVERED: removed by identity and, for a volatile entry, recorded in `shown` exactly as `outq_drain` records it. A multi-line body stays queued for a clean stop, where it is released in full. Keys in `skip` are neither named nor delivered: the caller already shows them in full, and entries `only` rejects (a predicate over the display key) are left queued untouched. Persists before returning, because the caller emits and emit() exits."""
    q = _outq(state_doc)
    items = sorted(
        (
            e
            for e in q["items"]
            if _outq_display_key(e) not in skip and (only is None or only(_outq_display_key(e)))
        ),
        key=lambda e: (int(e.get("prio") or 0), int(e.get("seq") or 0)),
    )
    if not items:
        return "", 0
    # SAME-KEY MULTI-LINE ENTRIES COLLAPSE INTO ONE LINE (agent/plans/PLAN-stop-hook-retro-20260924.md R.9): six identical `ladder` lines once filled the whole digest, stop after stop, so no one-line advisory behind them was ever delivered. A one-line entry keeps its own line, because that line IS its delivery.
    rows: list[tuple[str, Any]] = []
    grouped: dict[str, list[dict]] = {}
    for e in items:
        body = str(e.get("text") or "").strip("\n")
        if "\n" in body:
            key = _outq_display_key(e)
            if key in grouped:
                grouped[key].append(e)
                continue
            grouped[key] = [e]
            rows.append(("group", key))
        else:
            rows.append(("one", e))
    head, rest = rows[: max(0, n)], len(rows) - max(0, n)
    lines, delivered = [], set()
    for kind, what in head:
        if kind == "group":
            lines.append("    %s: %s" % (what, _outq_group_line(what, grouped[what])[:150]))
            continue
        e = what
        body = str(e.get("text") or "").strip("\n")
        first = (body.splitlines() or [""])[0]
        lines.append("    %s: %s" % (_outq_display_key(e), first[:150]))
        if len(first) <= 150:
            delivered.add(id(e))
            if not e.get("sticky"):
                q["shown"][e["key"]] = {"sig": e.get("sig", ""), "at": C.stamp_now()}
    if rest > 0:
        lines.append(M.N_OUTQ_DIGEST_MORE % rest)
    if delivered:
        q["items"] = [e for e in q["items"] if id(e) not in delivered]
        S.save_state(worklist, session_id, state_doc)
    return M.N_OUTQ_DIGEST % (len(items), "\n".join(lines)), len(delivered)


def agent_hint_queue(worklist, session_id, state_doc, haystack, settings=None):
    """Queue the specialist-agent hint for this stop, if one is earned.

    ADVISORY, never a block. `vadd` (46 call sites) stops the session; blocking a session for not consulting a specialist is the fastest possible way to get this feature switched off, and it would compete for the single focused slot with real violations.

    PRIORITY 3, which is the whole noise control and it costs nothing: every
    existing advisory is 2 or better and outq_drain releases OUTQ_PER_STOP=3 of
    them per stop, so a hint is only ever emitted on a stop that has room left after everything more important. The per-agent key plus REFRESH_MIN then means the same specialist cannot be suggested twice inside the window, and the state-doc ledger enforces MAX_PER_SESSION across all agents.

    The cap counts ADDS, not matches: outq_add absorbs a hint that is already queued or still inside its refresh window, and counting an absorbed hint would spend the session's budget on lines nobody ever saw.
    """
    corpus, errors = A.load_corpus(A.agents_dir())
    if errors:
        # LOUD, and its own section: a corpus this hook cannot read is exactly the silent-degradation this feature exists to end. Priority 3 too -- it is still advice, and it must not displace a real report section.
        outq_add(
            worklist,
            session_id,
            state_doc,
            "agent-corpus-err",
            M.N_AGENT_CORPUS_ERR % "\n".join("  " + e for e in errors),
            3,
            refresh_min=A.REFRESH_MIN,
        )
    if settings is None:
        settings = wl_planqueue.settings_for(C.project_root(C.project_start()))[0]
    if not A.enabled(settings) or not corpus:
        return None
    shown = state_doc.get("agent_hints")
    if not isinstance(shown, dict):
        shown = {}
        state_doc["agent_hints"] = shown
    if len(shown) >= A.MAX_PER_SESSION:
        return None
    hit = A.best_hint(haystack, A.discriminative(corpus))
    if not hit:
        return None
    name, _score, hits = hit
    added = outq_add(
        worklist,
        session_id,
        state_doc,
        "agent-hint:%s" % name,
        M.N_AGENT_HINT % (name, name, ", ".join(hits[:6])),
        3,
        refresh_min=A.REFRESH_MIN,
    )
    if not added:
        return None
    shown[name] = C.stamp_now()
    S.save_state(worklist, session_id, state_doc)
    return name


# How many queue items V_QUEUE_SLOT names as held back before counting the rest.
QUEUE_HELD_SHOWN = 3


def queue_held_lines(verdict, fold, root):
    """V_QUEUE_SLOT's "held back" lines (agent/plans/PLAN-plan-priority-concurrency.md section 5c): at most QUEUE_HELD_SHOWN, each with its rank tag and the hold, the rest counted. "" when nothing is held."""
    held = list(verdict.get("queue_conc_held") or ())
    if not held:
        return ""
    ctx = wl_planorder.context(root)[0]
    out = []
    for rid, why in held[:QUEUE_HELD_SHOWN]:
        rec = fold.by_id.get(rid) or {}
        out.append(M.N_QUEUE_HELD % (rid, wl_planorder.item_tag(rec, ctx) or "[unlinked]", why))
    if len(held) > QUEUE_HELD_SHOWN:
        out.append(M.N_QUEUE_HELD_MORE % (len(held) - QUEUE_HELD_SHOWN))
    return "".join(out)


# How many plans a FIRST row group may name before the rest are counted (agent/plans/PLAN-plan-dependencies.md section 3).
FIRST_ROOTS_MAX = 3


def dep_first_rows(fold, session_id, me_arg, root, graph):
    """The priority-0 `FIRST` rows: one per unfinished plan some open item of this session has to wait for (agent/plans/PLAN-plan-dependencies.md section 3, "push what is needed to go first"). Each names the chain, the items waiting on it, who tracks it, its first open box and the command that starts it. At most FIRST_ROOTS_MAX rows, then one line counting the rest. [] when nothing waits on a plan.

    The rows carry the sort key `()`, which orders before every real rank, so they lead the band ahead of the waiting items' own rows."""
    if graph is None:
        return []
    groups: dict[str, list[tuple[dict, Any]]] = {}
    for rec in fold.items:
        if rec.get("state") != " " or not C.owned_by_me(rec.get("owner"), session_id):
            continue
        deps = wl_plandeps.item_deps(graph, rec.get("text") or "", fold.items)
        if deps is None:
            continue
        for plan in deps.roots:
            groups.setdefault(plan, []).append((rec, deps))
    rows = []
    for plan, members in list(groups.items())[:FIRST_ROOTS_MAX]:
        target = graph.resolve(plan)
        status = graph.plans[target.rel].header.status if target.rel in graph.plans else ""
        box, n_open = None, 0
        if target.rel in graph.plans:
            with contextlib.suppress(Exception):
                box = wl_planenforce.first_box(root, target.rel)
                n_open = len(
                    wl_planenforce.R.open_boxes(wl_planenforce._read_text(root, target.rel))
                )
        deps0 = members[0][1]
        # A TASK EDGE (`Depends-On: PLAN-y.md#T3`) names that one box, not the plan's first open one.
        task = deps0.tasks.get(plan)
        if task and target.rel in graph.plans:
            found = graph.task_verdict(target.rel, task).box
            if found is not None:
                box = (found.sig, found.body)
        holders = deps0.tracked.get(plan) or ()
        mine = [
            h for h in holders if C.owned_by_me((fold.by_id.get(h) or {}).get("owner"), session_id)
        ]
        if mine:
            tracked = ", ".join("#" + h for h in holders)
            nxt = "work #%s first; the items above reopen when %s is finished" % (mine[0], plan)
        elif holders:
            tracked = ", ".join(
                "#%s owner %s" % (h, str((fold.by_id.get(h) or {}).get("owner") or "?")[:8])
                for h in holders
            )
            nxt = "nothing for this session; the items above reopen when %s is finished" % plan
        else:
            tracked = "nothing yet"
            body = box[1][:80] if box else "<first open box>"
            sig = box[0] if box else "<sig>"
            nxt = '--add %s "%s [%s] %s"' % (me_arg, plan, sig, body)
        lines = [
            "  - FIRST %s [Status: %s], %d open box(es)" % (plan, status or "unresolved", n_open),
            "        chain: %s" % " -> ".join(deps0.chains.get(plan) or (deps0.plan, plan)),
            "        waiting on it: %s" % ", ".join("#" + r["id"] for r, _d in members),
            "        tracked by: %s" % tracked,
        ]
        if box:
            lines.append("        next box: %s  %s" % (box[0], box[1][:100]))
        lines.append("        NEXT: %s" % nxt)
        rows.append((0, (), "\n".join(lines)))
    if len(groups) > FIRST_ROOTS_MAX:
        rows.append(
            (
                0,
                (),
                "  - +%d more plan(s) must land first; worklist.py --list --open shows them"
                % (len(groups) - FIRST_ROOTS_MAX),
            )
        )
    return rows


# Wording that marks an item as NOT a live task's work: excluded, in flight elsewhere, owned by another writer, off limits.
_EXCLUSION_WORDING = re.compile(
    r"\b(exclud\w*|in[- ]flight|elsewhere|not yours|do not|don't|never touch|off[- ]limits|"
    r"other writers?|another writer|already (?:leased|running|taken|owned)|leased to|skip\w*|"
    r"ignor\w*|out of scope|leave alone|belongs? to)\b",
    re.IGNORECASE,
)


# A sentence break inside a line: end punctuation, blanks, then a capital, a backtick, a bracket or an emphasis mark. Never before `#`, so "Excluded: #a. #b" stays one excluded sentence (the rule wl_spawntrack.claimed reads with).
SENTENCE_BREAK = re.compile(r"(?<=[.!?])[ \t]+(?=[A-Z`(\[*_])")
# The abbreviations whose period ends no sentence: "gen step, e.g. Finding #a." stays one sentence.
ABBREVIATION = re.compile(r"\b(?:e\.g|i\.e|vs|cf)\.(?=[ \t])", re.IGNORECASE)


def split_sentences(text):
    """The sentences of one line: `SENTENCE_BREAK` splits, an abbreviation's period (`ABBREVIATION`) never does. The one splitter `claimed_text` and `wl_spawntrack.claimed` both read."""
    shielded = ABBREVIATION.sub(lambda m: m.group(0).replace(".", "\x00"), text)
    return [part.replace("\x00", ".") for part in SENTENCE_BREAK.split(shielded)]


# A sentence that goes on with an EXCLUDED sentence before it (`Excluded: #a. Also #b.`) belongs to that sentence; after a claim it stands alone (review 422263e8.2, 9bd407d7.1).
_CONTINUATION = re.compile(r"^(?:also|and|plus|as well as|likewise)\b", re.IGNORECASE)


def _join_continuations(sentences):
    joined: list[str] = []
    for sentence in sentences:
        # Only the continuation of an excluded sentence joins it; one that follows a claim stands alone, so its own exclusion wording drops it and not the claim (review 9bd407d7.1).
        if joined and _CONTINUATION.match(sentence) and _EXCLUSION_WORDING.search(joined[-1]):
            joined[-1] += " " + sentence
        else:
            joined.append(sentence)
    return joined


def claimed_text(text):
    """`text` reduced to what CLAIMS items for the task, read sentence by sentence: a sentence with exclusion wording is dropped, and so is everything under a heading or lead-in (a line ending in `:`) that carries it, up to the next blank line or heading. A line keeps its place: its kept sentences stay on one line, and a line with none is dropped.

    The auto-lease reads item ids out of a live task's prompt. A brief that says `Excluded (in flight elsewhere): #a, #b` names those ids to keep the task off them, so they are not leased to it (2026-11-23: #889cb685 was leased to a read-only survey agent that way). `Take #c` on its own line, after a blank line or a heading, still claims #c. Exclusion wording drops only its own sentence (finding #b117f1d8, 2026-12-04: the one-line brief "Finding #8488013f: ... the way the repo runs gen-docs elsewhere ..." lost its claim when the whole line went), so `Take #c. Do not touch the lockfile.` keeps #c, while `Excluded: #a; #b` is one sentence and keeps nothing.
    """
    keep = []
    in_block = False
    for line in str(text or "").splitlines():
        stripped = line.strip()
        if not stripped:
            in_block = False
            continue
        heading = stripped.startswith("#") and not wl_leasehelp.ITEM_REF.match(stripped)
        if heading:
            in_block = False
            if _EXCLUSION_WORDING.search(stripped):
                in_block = True
                continue
        if in_block:
            continue
        sentences = _join_continuations(split_sentences(stripped))
        # A lead-in is a line ending in `:` with exclusion wording in ANY of its sentences (`Excluded: #a. See the plans:`); it opens the excluded block after the claims before it (review 422263e8.1).
        if stripped.endswith(":") and any(_EXCLUSION_WORDING.search(s) for s in sentences):
            in_block = True
        kept = [s for s in sentences if not _EXCLUSION_WORDING.search(s)]
        if kept:
            keep.append(" ".join(kept))
    return "\n".join(keep)


# The phrases a brief uses to present an item as the task's OWN work: `Item #<id>`, `Your item is #<id>`, `fix #<id>`, `take #<id>` and kin, at the start of a line (bullets, quotes and heading marks aside).
_OWN_WORK = re.compile(
    r"^[\s>*_`-]*(?:#+\s*)?(?:(?:your\s+(?:item|task)\s+is)|item|fix|take|own|implement|write|watch)\s+#[0-9a-f]{8}(?:[0-9a-f]{4})?\b",
    re.IGNORECASE,
)
# How many leading non-blank lines of a brief may carry the claim: the brief opens with its own item, later lines are context.
OWN_WORK_LINES = 4


def own_claims(text):
    """`text` reduced to the lines that present ONE item as the task's own work, so the auto-lease reads only those.

    A line claims when it starts with an `item`/`fix`/`take`/`own`/`implement`/`write`/`watch` phrase followed by `#<id>`, names exactly one distinct item (a line listing several is context, not a claim), carries no `runner-hold:` token (a hold is a standing marker, never a task's work), and sits among the first OWN_WORK_LINES non-blank lines of the brief. Found 2026-11-27: #6c568996 (`runner-hold:prod`), #f749a33e and #c045fea0 were auto-leased to a survey agent whose prompt only cited their ids and tokens inside lists.
    """
    lines = [ln.strip() for ln in str(text or "").splitlines() if ln.strip()][:OWN_WORK_LINES]
    return "\n".join(
        line
        for line in lines
        if _OWN_WORK.match(line)
        and len(wl_leasehelp.item_refs(line)) == 1
        and "runner-hold:" not in line.lower()
    )


def review_items(recs, live_worker_ids):
    """{item_id: (state, text)} for wl_review.branch_state, with a `[>]` item counted as leased only while its worker is verified live.

    branch_state stands an open per-commit finding down to an advisory when a leased `[>]` item names it, because its writer is working it. A lease whose worker nobody verifies (dead, expired, a queue placeholder) is not working anything, so that item reads as state `!` and the finding blocks again. The text carries the item's text, last note and lease note: the lead names the finding in whichever of them it typed.
    """
    out = {}
    for rec in recs:
        state = rec.get("state", " ")
        if state == ">" and rec.get("worker") not in live_worker_ids:
            state = "!"
        text = " ".join(
            str(rec.get(k) or "") for k in ("text", "lastnote", "lease_note") if rec.get(k)
        )
        out[rec["id"]] = (state, text)
    return out


def claiming_prompts(live_bg, metas, read_only, first_prompt):
    """{task_id: the claiming lines of its prompt} for the live tasks the auto-lease may read.

    A read-only agent (`read_only` holds its types) edits nothing, so an item named in its prompt is research, never work on it: it is left out. A shell reads its description, an agent the first prompt of its transcript; both pass through `claimed_text`.
    """
    out = {}
    for task in live_bg:
        tid = str(task.get("id") or "")
        if task.get("type") == "subagent" and tid in metas:
            if metas[tid]["type"] in read_only:
                continue
            out[tid] = own_claims(claimed_text(first_prompt(metas[tid]["jsonl"])))
        elif task.get("type") == "shell" and tid:
            out[tid] = own_claims(claimed_text(str(task.get("description") or "")))
    return out


def guided_slice(
    fold, session_id, verdicts=None, me=None, root=None, full=False, live_plans=None, in_scope=None
):
    """The bounded, guided, store-derived instruction block.

    One line per actionable item: state, #id, age from the store's own stamps, the capped text, and the EXACT verb that moves it -- an open item gets --tick, a live lease gets --update, an undefaulted [?] gets --defer, an expired-window [?] gets its default-execution order. Sorted by priority (obligations first) so truncation drops the least urgent. `verdicts` (from
    wl_liveness.verify_background) annotates lease workers when the caller has an event to verify against; the CLI does not.

    v16 FOLLOW-THROUGH: an item triaged 'plan-subagent' whose recorded plan file is NOT on disk is promoted to priority 0 with the demand to write it, and one whose plan EXISTS advertises the path. This is one os.path.exists per triaged item, bounded by the fold, and it is report-only: a guide line, never a new block, so the stop path stays cheap and the guide's no-new-block
    invariant holds. `root` is passed by both callers; None derives it, which the direct-library callers rely on.

    `full=True` LIFTS the GUIDE_MAX cap. The cap exists to bound the Stop
    hook's payload, so the hook keeps it; the CLI does not, and until now it silently inherited it -- which made GUIDE_TRUNCATED's own advice a loop, since it points at `--list --open` "for the full slice" and that command re-rendered the same 12 rows. A human asking for the slice by hand gets every row and no truncation footer.

    PLAN RANK INSIDE A BAND (agent/plans/PLAN-plan-priority-concurrency.md section 2, T7). Bands are obligations and stay first: a dead lease outranks any plan. Inside a band rows are ordered by `wl_planorder.item_key` (dependencies, operator priority, AI priority, then age), and a plan-linked row carries its rank tag, `#id [P1 op]`. `live_plans` (the roster's
    `plan_holders`, or `wl_planconc.live_plans` from the CLI) annotates an open or queued item whose writer the plan-concurrency spawn guard would refuse right now; None leaves the rows unannotated.

    `in_scope` is the same predicate `wl_store.classify_items` takes (agent/plans/PLAN-stop-hook-one-plan-scope.md, Design 2): a plain open `[ ]` that fails it is left out of the rows, exactly the item classify_items queues, so the guide and the open list cannot disagree. `[?]`, `[>]` and waiting rows are never filtered. The caller appends the one queued line (N_PR_SCOPE). None lists everything.
    """
    import wl_planorder as PO

    me_arg = (me or "<me>")[:8] if me else "<me>"
    verdicts = verdicts or {}
    rows = []  # (band, plan rank, line)
    by_id = {r["id"]: r for r in fold.items}
    if root is None:
        root = C.project_root(C.project_start())
    order_ctx, order_problem = PO.context(root)
    rank = PO.item_key(order_ctx)
    xinfo = PO.xinfo_for(root) if live_plans is not None else None
    dep_graph = order_ctx.graph if order_ctx is not None else None
    # The plans that must land first lead the slice (section 3); they are appended before any item row and carry the key `()`.
    rows.extend(dep_first_rows(fold, session_id, me_arg, root, dep_graph))
    for rec in fold.items:
        if session_id and not C.owned_by_me(rec["owner"], session_id):
            continue
        st = rec["state"]
        if st == "x":
            continue
        if (
            st == " "
            and in_scope is not None
            and not in_scope(rec)
            and not wl_leasehelp.waiting_on(rec, by_id, dep_graph)
        ):
            continue
        txt = S.brief_text(rec, GUIDE_TEXT_CHARS)
        _waived = wl_plandeps.waiver(rec.get("line") or "")[0]
        if _waived:
            txt += " (deps waived: %s)" % _waived[:80]
        upd = C.stamp_age_min(rec.get("upd", ""))
        age = "?" if upd is None else "%dm" % upd
        rid = rec["id"]
        key = rank(rec)
        tag = PO.item_tag(rec, order_ctx)
        # The DISPLAY id carries the rank tag; every printed verb keeps the bare id, so a copied command still resolves.
        rid_t = "%s %s" % (rid, tag) if tag else rid
        tri = rec.get("triage") or {}
        plan = tri.get("plan", "") if tri.get("v") == "plan-subagent" else ""
        if plan and st in (" ", ">"):
            # `root` is derived above when the caller passed none. Passing an event here once was a NameError that failed SOFT: the caller wraps this in a bare except and replaces the whole guide with "WORKLIST GUIDE unavailable", so the operator's entire worklist surface would have degraded silently on any triaged-BIG item.
            if not os.path.exists(os.path.join(root, plan)):
                rows.append(
                    (
                        0,
                        key,
                        "  - [%s] #%s (upd %s) %s\n        TRIAGED BIG, plan file missing: %s\n        NEXT: write the plan (Plan agent) or re-triage: --triage %s --id %s <finding>"
                        % (st, rid_t, age, txt, plan, me_arg, rid),
                    )
                )
                continue
        else:
            plan = ""
        before = len(rows)
        # An EXPIRED queue lease on an item still waiting on its BLOCKED_BY blocker reads as waiting too, the same answer wl_store.classify_items gives it (agent/plans/PLAN-stop-hook-retro-20260925.md R20260925.5); the guide said "LEASE DEAD ... re-lease" for it while the stop allowed.
        queue_wait = (
            st == ">"
            and rec.get("worker") == wl_leasehelp.QUEUE_WORKER
            and C.lease_state(rec["line"]) == "expired"
        )
        waiting = wl_leasehelp.waiting_on(rec, by_id, dep_graph) if st == " " or queue_wait else []
        if waiting:
            plans_w = [w for w in waiting if w.startswith("PLAN-")]
            rows.append(
                (
                    3,
                    key,
                    "  - [%s] #%s waiting (%s) %s\n        NEXT: %s"
                    % (
                        st,
                        rid_t,
                        ", ".join(w if w in plans_w else "#" + w for w in waiting),
                        txt,
                        "nothing until %s is finished (a Status in FINISHED_STATES); it reopens by itself"
                        % ", ".join(plans_w)
                        if plans_w
                        else "nothing until they close; it reopens by itself",
                    ),
                )
            )
        elif st == " ":
            held = PO.hold(rec, live_plans, xinfo) if live_plans is not None else None
            rows.append(
                (
                    0,
                    key,
                    "  - [ ] #%s (upd %s) %s\n        NEXT: do it, then --tick %s %s '<evidence>'%s"
                    % (
                        rid_t,
                        age,
                        txt,
                        me_arg,
                        rid,
                        M.N_GUIDE_HELD % (PO.reason(held), me_arg, rid) if held else "",
                    ),
                )
            )
        elif st == ">":
            wm = C.WORKER.search(rec["line"])
            wid = rec.get("worker") or (wm.group(1) if wm else "")
            if C.lease_state(rec["line"]) == "fresh" or rec.get("lease_tolerated"):
                osw = verdicts.get(wid, "")
                wtag = "worker:%s%s" % (wid or "?", " [%s]" % osw if osw else "")
                if rec.get("lease_tolerated"):
                    wtag += " (lease expired, worker verified alive: auto-honored; renew or tick when it lands)"
                # THE DEADLINE IS RENDERED RELATIVE AS WELL AS ABSOLUTE, because the absolute form alone is misread the moment the reader's LOCAL date has rolled over while UTC has not. Measured 2026-09-08T22:37Z: local was already 2026-09-09 00:37 CEST, the item carried `until:2026-09-08T23:36Z`, and the stop-gate judge read that as "in the past" and refused a legitimate stop.
                # `lease_state` had it right all along -- it compares in UTC -- so nothing was wrong except what the line SHOWED.
                wtag += C.lease_remaining_tag(rec["line"])
                held = (
                    PO.hold(rec, live_plans, xinfo)
                    if live_plans is not None and wid == wl_leasehelp.QUEUE_WORKER
                    else None
                )
                rows.append(
                    (
                        3,
                        key,
                        "  - [>] #%s (quiet %s, %s) %s\n        NEXT: --update %s %s '<one line of what moved>'%s"
                        % (
                            rid_t,
                            age,
                            wtag,
                            txt,
                            me_arg,
                            rid,
                            M.N_GUIDE_HELD_QUEUED % PO.reason(held) if held else "",
                        ),
                    )
                )
            else:
                rows.append(
                    (
                        0,
                        key,
                        "  - [>] #%s LEASE DEAD (quiet %s) %s\n        NEXT: finish it and --tick %s %s '<evidence>', or re-lease: --lease %s %s +60 worker:<bg-id>"
                        % (rid_t, age, txt, me_arg, rid, me_arg, rid),
                    )
                )
        elif st == "?":
            if not C.DEFAULT_TOKEN.search(rec["line"]):
                rows.append(
                    (
                        2,
                        key,
                        "  - [?] #%s (age %s, NO DEFAULT) %s\n        NEXT: --defer %s %s '<question> DEFAULT: <action> WHY: <reason> HOW: <resolution>'"
                        % (rid_t, age, txt, me_arg, rid),
                    )
                )
            elif C.not_before_pending(rec["line"], rec.get("upd", "")):
                held = C.NOT_BEFORE.findall(rec["line"])[-1]
                rows.append(
                    (
                        4,
                        key,
                        "  - [?] #%s (age %s, held NOT-BEFORE:%s) %s\n        operator may answer; its DEFAULT cannot run before %s"
                        % (rid_t, age, held, txt, held),
                    )
                )
            elif upd is not None and upd >= S.DEFER_WINDOW_MIN:
                rows.append(
                    (
                        1,
                        key,
                        "  - [?] #%s WINDOW CLOSED (waited %s) %s\n        NEXT: execute its DEFAULT now, then --tick %s %s '<evidence>'"
                        % (rid_t, age, txt, me_arg, rid),
                    )
                )
            else:
                left = "?" if upd is None else "%dm" % max(0, S.DEFER_WINDOW_MIN - upd)
                rows.append(
                    (
                        4,
                        key,
                        "  - [?] #%s (age %s) %s\n        operator may answer; its DEFAULT executes in %s"
                        % (rid_t, age, txt, left),
                    )
                )
        # The design EXISTS: advertise where it lives, so the guide points at the plan instead of leaving the next session to find it.
        if plan and len(rows) > before:
            band, rkey, line = rows[-1]
            rows[-1] = (band, rkey, line + "\n        plan: %s" % plan)
    if not rows:
        return M.GUIDE_EMPTY
    rows.sort(key=lambda r: (r[0], r[1]))
    shown = rows if full else rows[:GUIDE_MAX]
    out = [M.GUIDE_HEADER]
    if order_ctx is None:
        out.append(M.N_GUIDE_ORDER_BLIND % (order_problem or "unknown"))
    out += [line for _b, _k, line in shown]
    if len(rows) > len(shown):
        out.append(M.GUIDE_TRUNCATED % (len(rows) - len(shown), GUIDE_MAX))
    return "\n".join(out)


# ---- SessionStart / PostCompact ---------------------------------------------


def mark_context_fresh(event, why):
    """Record that this session's context was just (re)built, so the next judged stop states the judge's FULL approval reason instead of the bare stamp. Never raises: a context marker must not be able to wedge a SessionStart."""
    try:
        wl = C.worklist_for(C.project_start(event))
        sid = event.get("session_id", "")
        doc = S.load_state(wl, sid)
        doc["ctx_fresh"] = {"why": why, "at": C.stamp_now()}
        S.save_state(wl, sid, doc)
    except Exception as exc:
        # SessionStart is a short-lived process that never reaches run_stop's `check-read-failed` advisory, so the failure is named on stderr, the one channel this process has. The marker stays unwritten: the next judged stop prints the bare stamp instead of the full reason. A closed or missing stderr cannot carry the line and must not wedge the SessionStart either.
        with contextlib.suppress(OSError, ValueError, AttributeError):
            _sys.stderr.write(
                "worklist: context marker not recorded for %s (%s: %s)\n"
                % (why, type(exc).__name__, exc)
            )


def handle_session_start(event):
    # FIRST statement, not last: the design-docs/plans blocks below return early when a project has neither, and such a project would otherwise never be marked.
    source = str(event.get("source") or "").strip().lower()
    # A COMPACTION IS ATTRIBUTED FIRST, exactly as handle_post_compact does it (R20260924.16): a sub-agent's compaction arrives with the lead's session_id and transcript_path and no agent_id, and stamping the lead's ctx_fresh for it is the defect R.16 fixed on the PostCompact path and left open here (retro writer A's finding, second retro of 2026-09-24). Any other source is the session's own start.
    if source != "compact" or _compaction_owner(event, event.get("session_id", "")) == "lead":
        mark_context_fresh(event, "session-start:" + (source or "unknown"))
    # COMPACT IS NOT A NEW SESSION. Claude Code fires SessionStart with
    # source=compact on every compaction, on TOP of the PostCompact hook, and
    # this handler used to ignore the source entirely: a session working on something else got "READ ALL OF THEM before acting" pointed at the standing program docs, mid-task, as if it had just started. It is also a straight duplicate -- handle_post_compact already re-points at DESIGN_DOCS and already hands back the durable plans, plus STATE.md, RULES.md and the trap titles, which
    # is the briefing a compacted session actually needs. So compaction is handled in exactly one place: mark the context fresh (the judge stamp depends on it) and say nothing here.
    if source == "compact":
        return
    # TWO INDEPENDENT BLOCKS, and the structure is the point. This used to RETURN EARLY when the design-docs directory was absent, which meant a project keeping plans but no docs/ci-overhaul got nothing at all: the plans block would have been eaten by a check about a different thing. Each block is built on its own and the hook emits when EITHER has something to say.
    root = C.project_root(C.project_start(event))
    docs = pathlib.Path(root) / DESIGN_DOCS
    blocks, summary = [], []
    if docs.is_dir():
        files = sorted(f for f in docs.iterdir() if f.is_file() and f.suffix == ".md")
        listing = "\n".join(
            "  %s (%d lines)"
            % (f.relative_to(root), len(f.read_text(errors="replace").splitlines()))
            for f in files
        )
        state, drift, _ = docs_drift(root)
        stale = (
            ""
            if state != "drifted"
            else M.CTX_SESSION_START_STALE % (drift, " ".join(PROGRAM_SURFACE))
        )
        blocks.append(
            M.CTX_SESSION_START % (" ".join(PROGRAM_SURFACE), DESIGN_DOCS, listing, stale)
        )
        # "pending" is NOT silence: the docs were updated but the edit is uncommitted, so a fresh session must be told a commit is owed rather than inferring from a clean line that nothing is outstanding.
        if state == "drifted":
            note = " (DRIFTED by %d commits)" % drift
        elif state == "pending":
            note = (
                " (updated but UNCOMMITTED; %d commits of drift are covered by that edit)" % drift
            )
        else:
            note = ""
        summary.append("%d standing program doc(s) in %s%s" % (len(files), DESIGN_DOCS, note))
    listing, live = plans_block(root)
    if listing:
        blocks.append(M.CTX_PLANS % listing)
        summary.append("%d open plan(s) in agent/" % len(live))
    # A THIRD independent block, for the reason the two above are independent: a repo with live handoff checklists and no design docs and no plans must still be told about the checklists, because the Stop hook will block on them and a session that has never heard of them cannot act.
    cl_listing, cl_n = wl_checklist.checklists_block(root)
    if cl_listing:
        blocks.append(M.CTX_CHECKLISTS % cl_listing)
        summary.append("%d live handoff checklist(s)" % cl_n)
    # A FOURTH independent block: the last CI verdict for this branch, from the branch cache the push hook's watcher and the Stop hook write (PLAN-ci-verdict box G). Cache only, never the network, so it works with the Stop hook disabled and costs a SessionStart nothing.
    cv_line = wl_civerdict.session_start_line(
        C.worklist_for(C.project_start(event)), own_branch(event)
    )
    if cv_line:
        blocks.append(cv_line)
        summary.append("a cached CI verdict")
    # A FIFTH-BEFORE-REVIEWS block: a scheduled workflow red on main (agent/plans/PLAN-scheduled-red-detector.md, A5), from the shared `.schedred` cache only, zero network. A new session learns on its first turn that main is red overnight and whether some item already tracks it, instead of meeting it as a Stop block later.
    sr_line = wl_schedred.session_start_line(C.worklist_for(C.project_start(event)))
    if sr_line:
        blocks.append(sr_line)
        summary.append("a scheduled red on main")
    # A FIFTH: the branch's per-commit review state (agent/plans/PLAN-per-commit-review.md). Disk and local git only, so it works with the Stop hook disabled; empty when every commit is reviewed, recorded and clear.
    try:
        import wl_review

        rv_line = wl_review.session_start_line(root, wl_review.current_branch(root))
    except Exception as exc:
        rv_line = "Per-commit reviews could not be read (%s: %s)." % (type(exc).__name__, exc)
    if rv_line:
        blocks.append(rv_line)
        summary.append("per-commit review state")
    if not blocks:
        return
    C.emit(
        {
            "systemMessage": "SessionStart: " + ", ".join(summary),
            "hookSpecificOutput": {
                "hookEventName": "SessionStart",
                "additionalContext": "\n\n".join(blocks),
            },
        }
    )


def _compaction_owner(event, sid):
    """ "lead", "agent:<id>" or "unknown" for this PostCompact (R20260924.16). An `agent_id` in the payload settles it; the measured sub-agent payload carries none, so otherwise the transcripts decide (ctx_budget.compaction_owner). Any failure is "unknown", which acts like a sub-agent: no retro order, no ctx_fresh."""
    if event.get("agent_id"):
        return "agent:%s" % event.get("agent_id")
    try:
        import wl_retro as _RT

        return _RT.ctx().compaction_owner(event.get("transcript_path"), sid)
    except Exception as exc:
        note_read_failure("compaction-owner", exc)
        return "unknown"


def handle_post_compact(event):
    sid = event.get("session_id", "")
    # WHOSE COMPACTION, before anything acts on it. A sub-agent's PostCompact arrives with the lead's session_id and transcript_path and no agent_id (measured 2026-09-24T19:01:44Z), so without this check it stamped the lead's ctx_fresh and took the lead's one post-compact retro.
    owner = _compaction_owner(event, sid)
    # FIRST action for the lead, for the same reason as handle_session_start, and this is the case the marker is genuinely load-bearing for: a compacted session KEEPS its state doc, so the judge-reason signature below would otherwise read as unchanged and hand it the stamp alone.
    if owner == "lead":
        mark_context_fresh(event, "post-compact")
    # PostCompact hook: the model has just lost its context. Hand the documents straight back as additionalContext so continuity does not depend on it remembering to go looking. Since the agent-notes split this returns MORE than the old handover ever could: STATE.md in full, RULES.md in full, and the TRAPS.md titles -- the first time a compacted session gets the standing rules at
    # all, delivered exactly once per
    # compaction. Full TRAPS.md is deliberately excluded (designed to grow);
    # titles plus the path is the same economy the judge uses.
    root = C.project_root(C.project_start(event))
    # THE PROMPT CARRIES RESIDUE, NOT TITLES. A trap whose Enforced-By resolves to a live gate or hook is enforced whether or not anyone reads about it, so spending prompt on its title buys nothing; a JUDGMENT-ONLY trap is enforced by attention alone, which is exactly what a prompt can supply. 48 titles -> 43 residue sentences today, and the ratio improves every time a trap gets
    # mechanized, which is the incentive worth creating.
    traps = S.trap_prompt_lines(root)
    traps_block = "\n".join("  - " + h for h in traps) or "  (none recorded)"
    # Bound before the arms so the agent-hint haystack below has one shape on both of them; only the arm that reads a section fills it. There is no third, no-branch arm any more (2026-08-18): the document is keyed on the session, so a detached HEAD can no longer cost a compacted session its briefing -- which was the worst possible moment to withhold it.
    text = ""
    # shape + presence only, but for THIS session's own section.
    state, _age, text = S.agent_state_state(root, session_id=sid)
    _, peers, _npeers = S.agent_state_briefing(root, sid, C.projects_dir(root))
    if state in ("missing", "no-dir"):
        msg = M.CTX_POSTCOMPACT_MISSING % (
            S.agent_state_path(root, sid),
            (sid or "unknown")[:8],
        )
    else:
        try:
            rules = (
                S.agent_rules_path(root, sid).read_text(encoding="utf-8", errors="replace").strip()
            )
        except OSError:
            rules = "(none)"
        msg = M.CTX_POSTCOMPACT_BRIEFING % (
            DESIGN_DOCS,
            text.strip(),
            rules,
            S.agent_traps_path(root),
            traps_block,
        )
    # THE COMPUTED FACTS, beside the body (P1.2): what the hook itself reads right now -- branch, HEAD and this session's own guide slice -- so STATE.md only has to carry judgment. Facts a document restates go stale; facts rendered at read time cannot.
    with contextlib.suppress(Exception):
        _fold = S.load(C.worklist_for(C.project_start(event)), sync=False)
        msg += "\n\n" + M.CTX_POSTCOMPACT_FACTS % (
            own_branch(event) or "(detached)",
            C._git(own_tree(event), "rev-parse", "--short", "HEAD") or "?",
            guided_slice(_fold, sid, None, (sid or "")[:8], root)
            or "  (nothing open, in flight or deferred)",
        )
    # AFTER the briefing, on BOTH arms. Own section first is the point: a compacted session reads top-down, and the block it must act on is its own. On the missing arm this is the whole state content there is -- before sections, that arm returned none at all, so a compacted session sharing a checkout was told to reconstruct from nothing while a peer's section sat in the file
    # unread.
    if peers:
        msg += "\n\n" + M.CTX_POSTCOMPACT_PEERS % peers
    # v16: the durable half of the briefing, appended to BOTH arms above. STATE.md says what is true right now and can be missing or stale; a plan file says what was DESIGNED and is committed, so it is the one artifact a compacted session can always fall back on. The newest non-done plan's '## Status' section rides along, capped, because that section is exactly the progress cursor
    # the lost context held.
    listing, live = plans_block(root)
    if listing:
        msg += "\n\n" + M.CTX_PLANS % listing
        rel, body = plan_status_excerpt(root, live)
        if body:
            msg += "\n\n" + M.CTX_PLANS_EXCERPT % (rel, body)
    # v20: and the handoff checklists, appended on both arms above
    # for the same reason. A compacted session that forgets a live checklist
    # rediscovers it as a block it cannot explain.
    cl_listing, _cl_n = wl_checklist.checklists_block(root)
    if cl_listing:
        msg += "\n\n" + M.CTX_CHECKLISTS % cl_listing
    # THE STOP-HOOK RETRO (agent/plans/PLAN-stop-hook-retro-20260924.md R20260924.12), after the briefing, the facts and the plans, once per session: the `ordered` row in agent/ledgers/stop-hook-retros.jsonl is the dedupe record. Ordered ONLY when the lead itself compacted (R20260924.16): a sub-agent's or an unattributable compaction orders nothing, and the briefing itself is emitted either way.
    # Suppressed like the hint below, because a compaction that cannot hand back the briefing is far worse than a missing retro order.
    with contextlib.suppress(Exception):
        if sid and owner == "lead":
            import wl_retro as _RT

            _ctxb = _RT.ctx()
            _me8 = _ctxb.session_slug(sid)
            # NOT WHILE A GIT OPERATION IS HALTED (worklist #b07162cf; a rebase, merge, cherry-pick or revert, whichever operation_in_progress names): the row is a line of the TRACKED retro ledger, and one unstaged tracked change makes `git rebase --continue` refuse. Said in the briefing, never silent.
            _op = _ctxb.operation_in_progress(root)
            if _op:
                msg += (
                    "\n\nPost-compact retro NOT ordered: a %s is in progress in %s, and its row would be an unstaged tracked change that `git rebase --continue` refuses over."
                    % (_op, root)
                )
            elif _ctxb.retro_ordered(_ctxb.retro_rows(root), _me8, "post-compact") is None:
                _sp = S.agent_state_path(root, sid)
                _row = _ctxb.retro_order_row(
                    root,
                    _me8,
                    "post-compact",
                    event.get("transcript_path"),
                    state_md_at=_ctxb.utc_stamp(_sp.stat().st_mtime) if _sp.is_file() else "",
                )
                msg += "\n\n" + M.CTX_POSTCOMPACT_RETRO % {
                    "transcript": _row["transcript"] or "(no transcript_path in the event)",
                    "when": M.CTX_POSTCOMPACT_RETRO_WHEN_MISSING
                    if state in ("missing", "no-dir")
                    else M.CTX_POSTCOMPACT_RETRO_WHEN_BRIEFED,
                    "me8": _me8,
                    "date": _RT.today(),
                    "from": _row["from_off"],
                    "to": _row["to_off"],
                }
    # v21: the specialist-agent hint, and this is the highest-value delivery it has. Post-compaction is precisely when a session has forgotten that a specialist exists, and additionalContext is read rather than skimmed. ONCE PER COMPACTION BY CONSTRUCTION, so it needs no rate limiting and no ledger; the haystack is the document the session just got back plus its own open items.
    # Suppressed rather than guarded, because a compaction that cannot hand back the briefing is a far worse outcome than a missing hint.
    with contextlib.suppress(Exception):
        if A.enabled(wl_planqueue.settings_for(root)[0]):
            items = []
            with contextlib.suppress(Exception):
                wl = C.worklist_for(C.project_start(event))
                items = S.classify_items(S.load(wl, sync=False), sid)[0]
            hit, _errs = A.hint_for(text + "\n" + "\n".join(items))
            if hit:
                msg += "\n\n" + M.N_AGENT_HINT % (hit[0], hit[0], ", ".join(hit[2][:6]))
    # W12 P2.3. A compaction has just thrown away whatever this session knew about WHY the files it has in flight are the shape they are; those files have not changed. So the compacted plan records that name them go into the same briefing, from the working tree's own dirty list.
    #
    # ADDS NOTHING WHEN NOTHING MATCHES -- `why_for_paths` returns "" -- and never raises: this is one append to a briefing that must be emitted either way.
    with contextlib.suppress(Exception):
        import wl_planrec as _R

        _why = _R.why_for_paths(root, sorted(_R.dirty_paths(root, "."))[:60])
        if _why:
            msg += "\n\n" + _why
    # The Decision on a sub-agent's briefing: keep all of it, and say first whose compaction it was, since the STATE.md above is the lead's.
    if owner.startswith("agent:"):
        msg = M.CTX_POSTCOMPACT_SUBAGENT % owner[len("agent:") :] + "\n\n" + msg
    C.emit(
        {
            "systemMessage": "PostCompact: STATE.md %s (agent/%s/STATE.md)"
            % (state, S.agent_session_slug(sid)),
            "hookSpecificOutput": {
                "hookEventName": "PostCompact",
                "additionalContext": msg,
            },
        }
    )


PHANTOM_MIN = float(os.environ.get("WORKLIST_PHANTOM_MIN", "30"))
# Writers in the event log that are not identities at all. `compact` is stamped by S.compact when it rewrites history; the others are the store's own fallbacks. Naming them here beats inferring intent from shape.
PHANTOM_NOT_IDENTITIES = frozenset({"compact", "unknown", "md"})


def phantom_identities(worklist, session_id, fold):
    """([(prefix, events, age_min, owns)], blind_reason) for identities that WRITE to this store but have never stopped.

    THE BACKSTOP for what the CLI check cannot reach: history already written, and the deliberate hole where the environment cannot name the caller. Both are real -- the incident put 240 events into the live store under an identity that never existed, and a plain operator terminal has no session id to check against.

    THE SIGNATURE IS EXACT AND BINARY. `<worklist>.lastevent-<prefix>.json` is written at exactly ONE place, inside run_stop below; worklist.py's --lease and --reap only READ it. So an identity with no `.lastevent-` file is one
    for which a Stop hook has NEVER RUN, and a real session always stops. The
    byte-size asymmetry on `.state-` (the CLI writes only state_sig, the hook writes the whole document) says the same thing less reliably; this is the better test.

    FOUR GATES, and each one is a false positive that was measured in the live store rather than imagined:
      1. not me                -- obviously
      2. no `.lastevent-`      -- the signature above
      3. older than PHANTOM_MIN -- a brand-new session writes before its first
         stop, and that window is not a phantom
      4. owns OPEN work        -- `state-spotchk1`, `state-spotchk2` and a
         session that died before its first stop all sit in the live store with
         no `.lastevent-`. A phantom that owns nothing is not worth a word.

    THE INSTRUMENT CONTROL IS INSIDE THE CHECK. If the store holds ZERO `.lastevent-*` files the test is blind -- a wiped TMPDIR, a fresh worktree -- and it would otherwise indict every identity at once. It reports the BLINDNESS in words and flags nobody. A check that cannot fail must say so.
    """
    try:
        seen = list(worklist.parent.glob(worklist.stem + ".lastevent-*.json"))
    except OSError:
        return [], ""
    if not seen:
        return [], (
            "no .lastevent-*.json exists in %s, so the phantom-identity check "
            "is BLIND this stop (it recognises a phantom by the ABSENCE of one, "
            "and with none present every identity would look like one). Nothing "
            "is being flagged. A wiped TMPDIR is the usual cause." % worklist.parent
        )
    stopped = {p.name.split(".lastevent-")[-1][:-5] for p in seen}
    # THE WHOLE STORE, not the legacy file, and BOTH the writer and the owner of each event. Reading one path here would have made every identity in the tracked store invisible; reading `by` alone made every identity invisible after a COMPACTION, which rewrites the writer of the entire history to "compact" while preserving the owner. The derivation now lives in
    # wl_store.identity_activity, shared with --reassign's age gate, because two different answers to "is this identity a phantom" is how the backstop and its repair verb drifted apart in the first place -- the backstop saw nobody to report while --reassign refused the very items it was pointed at as "has written no events at all".
    _act = S.identity_activity(worklist)
    counts = {k: n for k, (n, _) in _act.items()}
    first_at = {k: at for k, (_, at) in _act.items()}
    out = []
    for by, n in sorted(counts.items()):
        if C.same_session(by, session_id) or by[:8] in stopped:
            continue
        age = C.stamp_age_min(first_at.get(by, ""))
        if age is None or age < PHANTOM_MIN:
            continue
        owns = []
        n_items = sum(
            1
            for rec in fold.items
            if rec["state"] in (" ", "?", ">")
            and rec["owner"] is not None
            and C.same_session(rec["owner"], by)
        )
        if n_items:
            owns.append("%d open item(s)" % n_items)
        if not owns:
            continue
        out.append((by, n, age, " and ".join(owns)))
    return out, ""


# ---- the Stop battery -------------------------------------------------------


def _agent_state_because(astate, aage, keyed=False):
    """The parenthetical after the STATE.md verdict: WHY, not just how old.

    It used to print "(%d min old, limit %d)" for every verdict, and that single string is why a session read the check as pure wall-clock and concluded the code disagreed with its own documentation (plan section 1.4). Two separate lies were in it:

      - For `stale` the age is a SYMPTOM, not the cause. The trigger is the
        world signature moving; a document a week old whose world never moved is
        never stale. Leading with minutes invites the reader to "fix" it by
        rewriting the same content, which changes nothing.
      - For `thin`, `bloated` and `aimless` the age is irrelevant ENTIRELY.
        Those are shape verdicts about the body. Printing a staleness limit
        beside them suggests waiting or re-stamping would help; nothing about
        the clock does.

    Age survives only for `stale`, and only as trailing context after the cause.

    `keyed` says which branch of S.agent_state_state staled it. Keyed (the document names #ids under `## Next action` or `## Delegated`): every named item has closed. Unkeyed: the owned item set moved, and the reason says how to key it, because a lead with 6 to 16 live writers rewrote STATE.md 33 times in 18.5 h without learning that naming the ids keeps it fresh until they close (agent/plans/PLAN-stop-hook-retro-20261125.md friction 2).
    """
    if astate == "stale":
        if keyed:
            base = "; every #id its '## Next action' and '## Delegated' name has closed"
        else:
            base = (
                "; your world signature moved since it was written. '## Next action' names no #id,"
                " so any owned-item change stales it; name the ids of the next steps (ids under"
                " '## Delegated' count too) and it stays fresh until they close"
            )
        return " (%s)" % base.lstrip("; ") if aage is None else " (%d min old%s)" % (aage, base)
    if astate == "waitled":
        # Also age-irrelevant, and the cause has to be stated or the reader rewrites the same ordering: the document leads its '## Next action'
        # with a wait, which hands the next session "sit and watch" as its
        # instruction and survives compaction to say it again.
        return (
            " (its '## Next action' LEADS with a wait; a watch is a condition,"
            " not the next action -- put the real work first)"
        )

    if astate == "unfocused":
        return (
            " (it carries no '## Big pieces' section; copy the plans the SessionStart"
            " block marks ! BIG PIECE !, or write 'none' when no plan has an open box)"
        )
    if astate == "unarmed":
        # Also age-irrelevant (agent/plans/PLAN-armed-actions.md Design 8): the session holds live arms and the recovery document does not name them, so a compacted session would not know which held starts are its own.
        return (
            " (this session holds live armed actions and the document has no '## Armed' section"
            " naming each #<id>; `worklist.py --armed-list <me>` prints them)"
        )
    return ""


# ---- v22: THE SOLO GRIND ADVISORY ------------------------------------------- WHY (operator, 2026-08-19): "we're on an inefficient way for the remaining items! Normally, for each wave we should use sub-agents that way we can go in parallel and save context for the current session."
#
# The session it was said to had ~39 open items and was working them ONE AT A TIME in its own context, with zero writer teammates, on waves whose file sets were naturally disjoint. Nothing was wrong with any single decision; the failure was only visible in aggregate, which is exactly the shape a human notices and a per-stop check does not.
#
# ADVISORY, never blocking, and the asymmetry is deliberate. The DETECTABLE half is a fact: this many open items, this many live teammates. The half that decides whether delegation is right is a JUDGEMENT the hook cannot make -- items can be strictly sequential (the i18n cascade is), interdependent, or too small to be worth a brief. Blocking on a fact that only sometimes implies
# the remedy would teach sessions to route around it, and a session that spawns two agents onto serial work has been made worse, not better.
#
# ONCE PER EPISODE, not once per stop. It re-arms only after the queue drops back under the floor, so a long wave is asked once rather than nagged for hours -- the same reason the no-op ladder needs a streak before it speaks.
SOLO_GRIND_MIN_ITEMS = int(os.environ.get("WORKLIST_SOLO_MIN", "12"))

# How long a teammate's unread report may sit before it stops being news and becomes a debt. The first rung matches BG_REPORT_MIN's 15 minutes -- the interval this file already treats as "long enough that a session should have noticed" -- and the second is three of those.
UNREAD_ROTATE_MIN = float(os.environ.get("WORKLIST_UNREAD_ROTATE_MIN", "15"))
UNREAD_INVARIANT_MIN = float(os.environ.get("WORKLIST_UNREAD_INVARIANT_MIN", "45"))


def _prf_covered(fold, token):
    """Is a pr-babysit finish-line box TICKED?

    True only for a store record that carries the linkage token AND is closed (`x`). An OPEN item carrying it is the session having claimed the box, not having done it -- and that open item blocks on its own, in the same mission tier, so nothing is lost by refusing to count it here.

    Word-bounded and literal-escaped, exactly as wl_checklist._covering_items is, so `pr:5/reviewed` never matches `pr:53/reviewed`.
    """
    rx = re.compile(r"\b%s\b" % re.escape(token))
    return any(
        rec.get("state") == "x" and rx.search(rec.get("line") or rec.get("text") or "")
        for rec in (getattr(fold, "items", None) or [])
    )


# The PR-level Claude review read (agent/plans/PLAN-github-pr-review-restore.md, box GR9). One check_state() makes up to five gh calls, so it is memoised per head for PRREVIEW_TTL_S and every call runs under a per-call timeout inside one wall-clock budget: a slow or hung gh costs this stop at most PRREVIEW_BUDGET_S, then reads as unreadable.
PRREVIEW_TTL_S = 300
PRREVIEW_CALL_TIMEOUT_S = 20
PRREVIEW_BUDGET_S = 45


def prreview_runner(root, budget_s=PRREVIEW_BUDGET_S, call_timeout_s=PRREVIEW_CALL_TIMEOUT_S):
    """A wl_prreview runner bounded per call and in total. A spent budget or a timeout returns rc 124, which check_state reports as unreadable (rc 2)."""
    import wl_gh

    return wl_gh.runner(root, timeout=call_timeout_s, budget_s=budget_s)


def prreview_nudge(state_doc, info, check, runner=None, now=None):
    """(block_text, note_text, once_text) for the PR-level review on a head whose CI is GREEN. Each "" when there is nothing to say; `once_text` is a one-shot note (the unreadable one), the other note recurs while its condition stands.

    `check` is wl_prreview.check_state (a fake in tests), called as `check(pr, runner)` and memoised in `state_doc["prreview"]` per head for PRREVIEW_TTL_S. rc 1 (an unanswered summary or an unresolved finding thread) yields V_PR_REVIEW_UNANSWERED; a `failed-run` Review Complete token yields V_PR_REVIEW_FAILED_RUN; both join into one text. rc 2 yields N_PR_REVIEW_UNREADABLE once per head and nothing else.

    BOUNDED LIKE ci-red: the same finding blocks at most wl_ci.CI_MAX_BLOCKS stops per signature (head, rc, token, summary, unresolved threads), then rides the advisory queue on every stop. The loop profiles keep it blocking: `pr-review` is on wl_standdown._PR_GUARD, because Review Complete is a required check and an unanswered review holds the merge (operator ruling 2026-10-03).
    """
    pr, head = (info or {}).get("pr"), str((info or {}).get("sha") or "")
    if not pr or not head:
        return "", "", ""
    now = time.time() if now is None else now
    memo = state_doc.get("prreview")
    if not isinstance(memo, dict) or memo.get("head") != head:
        memo = {"head": head}
    st = memo.get("state")
    if not isinstance(st, dict) or now - float(memo.get("at") or 0) > PRREVIEW_TTL_S:
        try:
            got = check(int(pr), runner) if runner is not None else check(int(pr))
        except Exception as exc:
            got = {"rc": 2, "reason": "%s: %s" % (type(exc).__name__, str(exc)[:160])}
        st = {
            "rc": int(got.get("rc", 2)),
            "title": str(got.get("review_token") or ""),
            "summary": str(got.get("summary") or ""),
            "unresolved": [str(u) for u in got.get("unresolved") or []],
            "reason": str(got.get("reason") or "")[:400],
        }
        memo["state"], memo["at"] = st, now
    state_doc["prreview"] = memo
    fields = {"pr": pr, "head": head[:12], "reason": st["reason"]}
    if st["rc"] == 2:
        if memo.get("unreadable_noted") == head:
            return "", "", ""
        memo["unreadable_noted"] = head
        return "", "", M.N_PR_REVIEW_UNREADABLE % fields
    parts = []
    if st["rc"] == 1:
        parts.append(M.V_PR_REVIEW_UNANSWERED % fields)
    if st["title"] == "failed-run":
        parts.append(M.V_PR_REVIEW_FAILED_RUN % fields)
    if not parts:
        return "", "", ""
    text = "\n\n".join(parts)
    sig = hashlib.sha1(
        "|".join(
            [head, str(st["rc"]), st["title"], st["summary"], ",".join(st["unresolved"])]
        ).encode("utf-8", "replace")
    ).hexdigest()[:12]
    blocks = int(memo.get("blocks") or 0) if memo.get("sig") == sig else 0
    memo["sig"] = sig
    if blocks >= wl_ci.CI_MAX_BLOCKS:
        memo["blocks"] = blocks
        return "", text, ""
    memo["blocks"] = blocks + 1
    return text, "", ""


def solo_grind_due(n_open, n_teammates, state_doc):
    """True when a long solo queue deserves ONE mention. Mutates state_doc.

    Returns False the moment any teammate is live: the session has already made the call, and repeating the advice at that point is noise.
    """
    # int() at the boundary, NOT a bare comparison. live_teammate_transcripts returns None when it has no view to report, and a try/except around the CALL does not catch a bad RETURN: the first suite run after this landed crashed the whole hook with "'>' not supported between instances of 'NoneType' and 'int'". A fact-gatherer that cannot answer must read as "no teammates seen",
    # which is the conservative direction here (it lets the advisory speak) rather than silently suppressing it.
    n_teammates = int(n_teammates or 0)
    n_open = int(n_open or 0)
    if n_open < SOLO_GRIND_MIN_ITEMS or n_teammates > 0:
        # Episode over. Re-arm so a queue that grows again is asked again.
        state_doc.pop("solognd", None)
        return False
    # THE STAMP IS NO LONGER WRITTEN HERE. It is registered as a display-time latch by the caller (see spend_display_latches in run_stop): this function runs on every stop, and writing `solognd` from it burned the one mention this advisory ever gets on stops that never rendered it. The DISARM above stays at compute time -- it is not a suppression, it is the episode genuinely being
    # over.
    return not state_doc.get("solognd")


# ---- CADENCE (operator-approved 2026-08-15, PLAN-stop-hook-cadence.md sec 3) -- The operator's ask: "1 report/update 1 others/order flow" -- the hook should not demand on every single stop, because a context that is never allowed to finish a thought reports worse, not better.
#
# THE ACCEPTANCE TEST, and it is the plan's own sentence: the cadence must make it easier to be HEARD, not easier to STOP. Every guard below exists because the obvious implementation fails that test.
CADENCE_MAX_PAUSES = int(os.environ.get("WORKLIST_CADENCE_MAX", "3"))

# Guard C. These block on the hook's OWN failure to get an honest verdict, or on the evidence discipline that keeps the ledger from becoming a lie. Pausing any of them would let a session stop by simply saying something new, which is the precise regression the cadence must not become.
JUDGE_TIER_KEYS = frozenset(
    {"unjustified", "defer-expired", "completion", "undefaulted", "no-remaining"}
)


# --------------------------------------------------------------------------- v21: THE PRIORITY LADDER (operator, 2026-08-28: "Stop hook should have a list
# for prioritization items to pick for each case. There should be list of 'has
# to show with this order' until we check all of them, we should not be able to say 'but this stop is YOURS'.")
#
# WHAT WAS WRONG. Rotation was LRU over check keys with the BATTERY'S LINE ORDER as the tiebreak, and every never-served key ties at -1, so the first stop of a crowded session picked whichever check happened to be written earliest in this file. Measured on the failing night: 23 rotating keys sorted ahead of an owed check, so it could not
# be reached until the twenty-fourth stop -- while its escalation ladder burned a rung per stop, unseen. Line order is a shape of the source file. It is not a statement about which unfinished thing matters most, and it was being read as one.
#
# THE LADDER IS THE STATEMENT, made explicit and orderable. Four tiers, and the order is an argument about WHO IS STUCK, not about how alarming a message is:
#
# T_MISSION (0) The thing this session was ASKED to do is not done. Read off markdown checkboxes that already exist -- the worklist's `- [ ]` items, agent/programs/<slug>/CHECKLIST.md's deliverable and wave boxes, and the pr-babysit finish line. Nothing else can matter more, because everything else is housekeeping around work that has not landed. This is the operator's own example:
# "if there is an open-pr and if it's red we must continue to work until making it green."
#
# T_OWED (1) Somebody ELSE is blocked, and cannot see that this session stood down. A teammate's finished report, a worker owing
#                   its status, a background job whose check-in is due.
# Above integrity because a stalled worker is stalled work, and hook blindness only costs this one.
#
# T_INTEGRITY (2) A gate, the hook, or the evidence ledger cannot SEE. Its silence is not evidence, so nothing below it can be trusted
#                   while it is outstanding.
#
# T_HYGIENE (3) Everything else: STATE.md, the brief, docs drift, a submodule pointer, a stale PR body. Real, and last. This is the DEFAULT, so a new check is hygiene until somebody argues it up -- which is the safe direction for a ladder whose top tier can never be rotated away.
#
# T_MISSION ALSO DEFEATS THE CADENCE PAUSE. That is the operator's sentence rendered as code: the "but this stop is YOURS" stand-down may spend the DEMAND, but never while the asked-for work is still unfinished.
#
# MATCHING IS BY EXACT KEY OR BY `prefix:` -- several checks are scoped per subject (`cl-producing:<slug>`, `agent-pushback:<agent>`), and a ladder that only understood whole keys would silently drop every one of them to hygiene.
T_MISSION, T_OWED, T_INTEGRITY, T_HYGIENE = 0, 1, 2, 3

PRIORITY_LADDER = (
    (
        T_MISSION,
        frozenset(
            {
                # The worklist's own `- [ ]` boxes, and the two states that turn a parked box back into an order.
                "open-items",
                # An owned open item quiet past the resolve rung with nobody on it, which no other check names this stop (wl_storestatus, agent/plans/PLAN-stop-hook-store-status.md D2): the one-shot ladder has stopped naming it, and it is still work in hand.
                "wl-stale",
                # A plan this session ADOPTED (its Owner line says so) with boxes nothing tracks: the adoption is the statement that it is being executed.
                "plan-adopted",
                # The live plan set (the PR's `Plan:` plans, every Promoted plan with an open box, and their unfinished prerequisites) has an open box: the thing this branch exists for is not done (agent/plans/PLAN-stop-hook-one-plan-scope.md Design 5). See wl_planenforce.
                "plan-unimplemented",
                # The loop after a merge: the next branch, plan and PR do not exist yet (Design 7).
                "loop-next",
                # Ready `[writer]` boxes no writer serves (agent/plans/PLAN-idle-writer-capacity.md D5): idle capacity beside asked-for work is the mission stalling, the failure of 2026-11-09.
                "idle-capacity",
                # Ready work of the current survey with no writer or runner and no hold (a FLOOR key, operator ruling ASKED:2026-12-04, item #57610e77): staffing it is the mission moving, at every effort level.
                "ready-unstaffed",
                # A hold this session placed that has stood an hour on a condition nothing works on, over startable work (a FLOOR key, wl_starve, operator request 2026-12-08T05:52Z): the mission frozen behind the session's own hold.
                "starving-hold",
                # The landing and development branches out of step (a FLOOR key, operator rulings ASKED 2026-12-05): a landing fix the development branch lacks, or a development fix the red landing PR lacks, is the mission's own work missing from a branch.
                "branch-sync",
                "defer-expired",
                # An armed action of this session fired, expired or went void and is not started (agent/plans/PLAN-armed-actions.md Design 4): held work whose trigger cleared is the asked-for work, beside the expired DEFAULT it generalises.
                "armed-action-due",
                "undefaulted",
                # agent/programs/<slug>/CHECKLIST.md -- deliverable and wave boxes, same four-state markdown the worklist uses.
                "cl-producing",
                "cl-flip",
                "cl-waves",
                # The pr-babysit finish line, box by box (green / ready / per-commit reviews / threads), and the red that keeps it unticked.
                "pr-finish",
                "ci-red",
                # The PR-level Claude review on a green head (agent/plans/PLAN-github-pr-review-restore.md, GR9): Review Complete is a required check, so an unanswered summary or a failed review run holds the PR exactly as a red does, under ci-red's bounded ceiling.
                "pr-review",
                # An open per-commit review finding at or above `block_at` (agent/plans/PLAN-per-commit-review.md section 7): it protects the PR the way ci-red does, so it shares ci-red's tier rather than sitting in hygiene where it could be starved by real work.
                "commit-review",
                # A finished lease of this session holding unlanded work (agent/plans/PLAN-worktree-lease.md Design 7): the box's commits exist nowhere the PR can see.
                "worktree-unlanded",
                # The landing branch merged while the development branch still builds on it unpromoted (wl_stack, agent/plans/PLAN-two-track-merge-dev.md LT19): every commit made before promotion carries the merged PR a second time.
                "landing-stack",
            }
        ),
    ),
    (
        T_OWED,
        frozenset(
            {
                "bg-report",
                # A stop that waits on background work with no wake-up timer armed (wl_wake): if every task hangs, nothing re-invokes the session.
                "wake-timer",
                # A foreign checklist whose owner is not live: the operator is owed one ownership question (wl_checklist._owner_question).
                "cl-owner",
                "unread-reports",
                # The other tree waits on this one (wl_handover, agent/plans/PLAN-simple-two-tree-loop.md D5): an unanswered stuck or churn handover, or an answered lease the landing tree has not landed.
                "handover-open",
                "handover-land",
                "agent-pushback",
                "giveup-claim",
                # NB `ladder-ping` is an outq advisory, not a vadd key, so it is deliberately absent: test-always-tier.py fails on a ladder entry that no check can ever produce.
                "ladder-investigate",
                "ladder-gone",
                "ladder-idle",
                "ladder-resolve",
                "unconfirmed",
                # The parallel-writer roster (wl_roster), placed here by the operator's own order: a worker owing its 20-minute status, and a worker gone silent are supervision owed while other agents edit the tree.
                "roster-silent",
                # A scheduled workflow red on main that this session claimed, or ticked without evidence (wl_schedred): the party owed is the release pipeline (promote-stable counts only green scheduled runs), which cannot see this session stop.
                "scheduled-red",
                # The same party owed for the live fleet (wl_opshealth): a red ops-health check this session claimed, or an off-box alerter whose cron stopped, is a production fault the operator learns of only by mail, and a rotating key would let it sit behind unrelated checks.
                "ops-health-red",
                "ops-health-offbox-stale",
                # The context crossed ctx_budget.WISDOM_FRACTION with its in-flight work not handed over (wisdom_due): the party owed is the next context, which cannot see this one and rediscovers whatever it did not write down.
                "wisdom-due",
            }
        ),
    ),
    (
        T_INTEGRITY,
        frozenset(
            {
                "hook-blind",
                "event-unparseable",
                "adhoc-watch",
                "adhoc-watch-broken",
                "ci-unreadable",
                "ci-waiting",
                # A review file that does not parse or whose Body-Sig no longer matches: the reviewer's record cannot be trusted, which is an integrity question before it is a review question.
                "commit-review-malformed",
                "pr-unreadable",
                "cl-shape",
                "plan-fidelity",
                "agent-bootstrap",
                "pending-ask",
                "stuck",
                "idle-stall",
                "unblocked-claim",
                "completion",
                "unjustified",
                "uncited",
                # A pass claimed for a gate id neither the manifest nor package.json defines (wl_judge.phantom_gate_claims): an evidence claim the registry contradicts.
                "phantom-gate",
                # A gate-contract baseline the branch grew since its merge base (wl_gatecontract, agent/plans/PLAN-ciquick-gate-contract.md C3): a gate shipped with no inputs, reuse kind or budget is a gate whose green nothing has measured, so it sits with the evidence the registry contradicts.
                "gate-contract",
                # A deploy target row missing a capability its kind requires, which the baseline does not hold (wl_deployinv, agent/plans/PLAN-cloud-inventory.md DI7): a coverage claim the inventory contradicts, beside gate-contract.
                "deploy-inventory",
                # An open PR head with neither a success Smoke Test Preview job nor a local receipt (wl_previewsmoke, agent/plans/PLAN-preprod-simulation.md M1): the merge guard refuses on the same reading.
                "preview-smoke",
                # An open PR head with no Console CI run 30 minutes after its push (wl_cipresence, agent/plans/PLAN-preprod-simulation.md M2): the gate that never started cannot see itself.
                "ci-presence",
                "unstated",
                "mislabelled",
                # A final message whose subjects are bare internal labels (wl_plainwords, operator ruling ASKED:2026-12-04T14:1xZ): the report the operator reads names nothing, beside the other checks on the message's own wording.
                "plain-words",
                "loop-died",
                "broken-schedule",
                "many-work-crons",
                # The roster's integrity half: a live writer nothing leases, and a lease on a worker with no live agent in its lineage. Both are claims about in-flight work that the store and the harness contradict.
                "roster-unleased",
                "roster-dead",
                # Queued writer work that nothing holds any longer (agent/plans/PLAN-stop-hook-retro-20260924.md R.5): split out of roster-dead, because a queue is not a finished worker.
                "queue-slot",
                # The Stop-side backstop of block_plan_concurrency (agent/plans/PLAN-plan-priority-concurrency.md section 5c): two live writers already serving plans that break a mutex or share files, which the pre-agent guard missed or was bypassed for. Same roster family as roster-unleased/roster-dead above.
                "roster-concurrency",
                # A shell waiter whose final report is captured or whose shell outlived wl_stuckshell.STUCK_SHELL_MIN (agent/plans/PLAN-writers-now-cadence.md WN4): the roster no longer counts it live, and the item it holds waits on a landing only the lead can do. Same roster family.
                "stuck-shell",
                # A lead's sub-agent an API error killed, not resumed since (wl_roster_resume, operator 2026-11-24): its work stops where the error cut it, and only the lead's SendMessage restarts it. Same roster family: a verdict about in-flight work whose silence would read as a finished writer.
                "resume-dead-agent",
                # A repair brief whose writers of this session got no SendMessage since it was written (operator ruling #c5ade565 (c), `red_unrouted_rows`): the red waits on the writer that landed it, and only the lead's SendMessage reaches that writer. Same roster family as resume-dead-agent.
                "red-unrouted",
                # A trapguard rule raised and was skipped (wl_trapfires, PLAN-trap-enforcement.md section 4.3.4): the dispatcher fails open per rule, and this is what keeps that from being silent.
                "trapguard-errors",
            }
        ),
    ),
)

# The invariant (`always=True`) tier is deliberately SCARCE -- this file's own
# warning, at the sweep prompt below, is that "a prompt that fires always is a prompt that gets skimmed". So on a stop where several invariants are outstanding, at most this many are QUOTED IN FULL; the rest are NAMED, one line each, with their opening line. Nothing is dropped, and the count in the header stays truthful either way.
ALWAYS_FULL_MAX = int(os.environ.get("WORKLIST_ALWAYS_FULL_MAX", "2"))


def check_tier(key):
    """Where a violation key sits on the priority ladder. Unknown keys are HYGIENE, which is the safe default: a new check has to be argued upward rather than inheriting a promotion it never asked for."""
    head = str(key).split(":", 1)[0]
    for tier, keys in PRIORITY_LADDER:
        if key in keys or head in keys:
            return tier
    return T_HYGIENE


def planfid_check(worklist, session_id, event, fold, lines, me8, last_msg):
    """v20 PLAN FIDELITY (see wl_planfid.py). Returns `(note, violation)`: the degraded-note string, and the text of at most ONE violation ("" for none), which the `plan-fidelity` segment adds as a literal ALWAYS-tier `vadd("plan-fidelity", True, ...)`, so the registry's AST tier pin sees it (review 9c1f0e45.1: the call used to happen in here, through a forwarded `vadd`, while the segment was registered `advisory`).

    IT LIVES INSIDE THE BATTERY, not after it, and that placement is the whole reason it can see anything. The state it detects -- an approved plan tracked as two umbrella items -- ALWAYS coexists with open items, and open items make the battery emit long before the admission detector or the judge is reached. A plan-fidelity check placed beside those two would have run only on a
    clean board, which is precisely the board this defect never produces. Measured against the 2026-08-19 incident: the session held two open items for the whole episode, so a post-battery check would have fired zero times.

    ALWAYS tier, because its text costs a model call to compute. Rotating it away would spend the call and swallow the answer, which is the same argument the tier comment above makes for latched one-shots.

    Every failure DEGRADES to a queued note rather than blocking. See wl_planfid's header for why this one does not share wl_judge's no-escape-hatch contract.
    """
    sp = wl_planfid.state_path(worklist, session_id)
    state, forgot = wl_planfid.load_state(sp)
    # ONE line, never silence, on every path out of here -- the same fail-safe contract wl_reggate states for its own marker. The first draft returned it only from the blocking branch, which meant a corrupt marker on a stop with no plan (the common shape) forgot every settled verdict and said nothing.
    lost = " [plan-fidelity marker was corrupt; settled verdicts forgotten]" if forgot else ""
    plan_path, scanned = wl_planfid.scan_plan_exit(
        event.get("transcript_path", ""), int(state.get("scanned") or 0)
    )
    if plan_path:
        state["plan"] = plan_path
    state["scanned"] = max(int(scanned or 0), 0)
    plan_text = wl_planfid.read_plan(state.get("plan") or "")
    if not plan_text:
        # No approved plan in this session, which is the common case and must stay free: no model call, no note, no violation.
        wl_planfid.save_state(sp, state)
        return lost, ""
    tasks = wl_planfid.plan_tasks(plan_text)
    mine = [
        (r["id"], r["state"], S.brief_text(r, cap=220))
        for r in fold.items
        if C.owned_by_me(r.get("owner"), session_id)
    ]
    sig = wl_planfid.plan_sig(state["plan"], plan_text)
    if wl_planfid.is_settled(state, sig, len(mine)):
        wl_planfid.save_state(sp, state)
        return lost, ""
    hits = wl_planfid.prefilter(tasks, mine)
    if not hits:
        wl_planfid.save_state(sp, state)
        return lost, ""
    pf, err = wl_judge.run_planfid(plan_text, wl_planfid.render_items(mine), last_msg or "")
    wl_planfid.save_state(sp, state)
    signals = sorted({k for k, _d in hits})
    if err:
        wl_planfid.record_verdict(
            worklist, session_id, sig, "error", signals, len(tasks), len(mine), err[:160]
        )
        return (M.V_PLANFID_DEGRADED % err[:160]) + lost, ""
    kind, payload, detail = wl_planfid.apply_planfid_verdict(
        pf, plan_text, mine, sig, lines, me8, C.ITEM
    )
    # ONE call site for every non-error outcome, placed BEFORE the branching so a branch added later cannot be added without passing through it. The settle verdicts carry their own name (`faithful` / `deferred` / `unevidenced`), which is the distinction the whole log exists to count.
    wl_planfid.record_verdict(
        worklist,
        session_id,
        sig,
        payload if kind == "settle" else kind,
        signals,
        len(tasks),
        len(mine),
        detail[:160] if isinstance(detail, str) else "",
        extra=None
        if kind != "block"
        else {"n_umbrella": len(payload["umbrella"]), "n_missing": len(payload["missing"])},
    )
    if kind == "malformed":
        return (M.V_PLANFID_DEGRADED % ("the judge returned %s" % payload)[:160]) + lost, ""
    if kind == "settle":
        # STICKY by plan signature, never by item set: a settled plan is not re-asked, and editing the plan reopens the question. Keying on the items instead would re-pay the call on every item a correct decomposition adds.
        state.setdefault("settled", {})[sig] = {
            "verdict": payload,
            # Only meaningful for `unevidenced`; see wl_planfid.is_settled for why that verdict expires when the worklist grows and the other two do not.
            "items": len(mine),
            "detail": detail[:200],
            "at": C.stamp_now(),
        }
        wl_planfid.save_state(sp, state)
        return lost, ""
    return lost, (
        M.V_PLANFID
        % (
            state["plan"],
            "\n".join("    #%s %s" % (i, t) for i, t in payload["umbrella"]) or "    (none named)",
            "\n".join("    - %s" % m for m in payload["missing"]) or "    (none named)",
            payload["instruction"] or "decompose the plan into one item per task",
            me8,
            me8,
            payload["token"],
        )
    )


def _soaked_pins_daily(root, role):
    """The daily local `pins apply-soaked` route (plan K6): claims today's UTC date and starts the verb detached, once per day, in the development tree only. NEVER blocks and never raises."""
    with contextlib.suppress(Exception):
        import wl_soakedpins

        wl_soakedpins.run_daily(root, role)


def _soaked_pins_report(worklist, session_id, state_doc):
    """Advise that soaked pins are waiting, from the latest pins-soaked report on disk (no network). NEVER blocks and never raises."""
    with contextlib.suppress(Exception):
        import wl_soakedpins

        text = wl_soakedpins.advisory(C.project_root(C.project_start()))
        if text:
            outq_add(worklist, session_id, state_doc, "soaked-pins", text, 3)


VM_CHECK_LOCK_NAME = "rediacc-vm-check.lock"


def vm_check_lock_path(environ=None):
    """The fleet lock `npm run vm:check` holds for its whole run, at the path `.ci/rediacc_ci/drills/vm_check.py` lock_path computes: `$XDG_RUNTIME_DIR`, then `/run/user/<uid>`, each only when it is this user's directory, else a per-user name in /tmp."""
    env = os.environ if environ is None else environ
    uid = os.getuid()
    for runtime in ((env.get("XDG_RUNTIME_DIR") or "").strip(), "/run/user/%d" % uid):
        with contextlib.suppress(OSError):
            if runtime and os.path.isdir(runtime) and os.stat(runtime).st_uid == uid:
                return os.path.join(runtime, VM_CHECK_LOCK_NAME)
    return os.path.join("/tmp", "rediacc-vm-check-%d.lock" % uid)


# The argv words that name a vm:check process: `npm run vm:check` runs `python3 -m rediacc_ci.drills.vm_check`, and a direct run names the file.
VM_CHECK_ARGV = ("rediacc_ci.drills.vm_check", "drills/vm_check.py")
# A process runs a script or module only through an interpreter, so the word that names it counts only behind one: `tail -f <repo>/drills/vm_check.py` or `grep scripts/ci-runner/quick-clone.ts` merely carries the path (reviews a90d9cb2.1, d640b348.1).
# `uv` is not here: `uv run` is a wrapper, and the pid a lock records is the interpreter's own, never the wrapper's (review 94493878.2).
RUNNER_ARGV0 = re.compile(r"^(python[0-9.]*|node(js)?|tsx|bun|deno)$")
# Interpreter options that take the NEXT word as their value, so that word is no operand (`node --require p.cjs --import l.mjs script.ts`).
RUNNER_VALUE_OPTS = frozenset(
    (
        "--require",
        "-r",
        "--import",
        "--loader",
        "--experimental-loader",
        "-W",
        "-X",
        "--conditions",
        "-C",
    )
)


# The launchers that take a `run` subcommand before the script. The repo launches vm:check through `python3 -m rediacc_ci.drills.vm_check`, and a lock records the interpreter's own pid, so these two are for a direct run.
RUNNER_SUBCOMMAND_RUN = frozenset(("bun", "deno"))


def argv_runs(words, targets):
    """True when `words` is an interpreter run (RUNNER_ARGV0) whose SCRIPT, the first operand (or the module after `-m`), IS one of `targets` or ends with it after a `/`. The script is also the word after `--`, and the word after the `run` subcommand of `bun` and `deno` (RUNNER_SUBCOMMAND_RUN). A lone `-` (the stdin program) is no run.

    Only the first operand counts: `python3 tools/lint.py .ci/rediacc_ci/drills/vm_check.py` runs lint.py and merely carries the path as an argument (review 94493878.3). An option from RUNNER_VALUE_OPTS skips its value; an unknown option that takes a value makes the next word read as the script, which fails toward "not a run", so the block stays.
    """
    if not words or not RUNNER_ARGV0.match(os.path.basename(words[0])):
        return False
    rest = iter(words[1:])
    launcher = os.path.basename(words[0])
    for word in rest:
        if word == "-":
            # A lone `-` is the stdin program (`python3 - x.py`): the words after it are its arguments, not a script (review b4a8c573.1).
            return False
        if word in RUNNER_VALUE_OPTS:
            next(rest, None)
            continue
        if word not in ("-m", "--") and word.startswith("-"):
            continue
        if word == "run" and launcher in RUNNER_SUBCOMMAND_RUN:
            # `bun run x.ts` and `deno run x.ts` name the script after the subcommand (review b4a8c573.2).
            continue
        script = next(rest, "") if word in ("-m", "--") else word
        return any(script == t or script.endswith("/" + t) for t in targets)
    return False


def vm_check_holder(raw, proc="/proc"):
    """True when `raw`, the lock file's bytes, names a live pid whose argv is a vm:check run (`vm_check.Lock.acquire` writes `{"pid", "session", "since"}` once it holds the lock).

    The flock alone says SOMETHING holds the file, not that it is vm:check: a `flock` the agent itself starts on that path would stand the unlanded-lease block down (review cc0a9ef9.1). An empty or malformed owner, a dead pid, a pid reused by another program or an unreadable argv all read False, so the block stays.
    """
    try:
        pid = int(json.loads(raw.decode("utf-8", "replace")).get("pid"))
        argv = pathlib.Path(proc, str(pid), "cmdline").read_bytes().split(b"\0")
    except (ValueError, TypeError, AttributeError, OSError, OverflowError):
        return False
    words = [a.decode("utf-8", "replace") for a in argv]
    return pid > 0 and argv_runs(words, VM_CHECK_ARGV)


# A pinned vm:check (`--commit <sha>`, agent/plans/PLAN-push-decoupling.md D1.4) names its commit in the lock payload as a full sha; a short or non-hex value is no pin.
VM_CHECK_PIN = re.compile(r"(?:[0-9a-f]{40}|[0-9a-f]{64})")


def vm_check_pin(raw):
    """The full commit sha a pinned vm:check names in its lock payload (`"commit"`), else "". A pinned run builds from the kept clone at that commit with its own renet, CLI and gateway record, so a landing in the main checkout cannot change what it judges (D1.3, box R7). An empty, malformed or non-object payload, and a `commit` that is absent, not a string or not a full sha, read "": unpinned, so the hold stays."""
    try:
        got = json.loads(raw.decode("utf-8", "replace")).get("commit")
    except (ValueError, AttributeError):
        return ""
    return got if isinstance(got, str) and VM_CHECK_PIN.fullmatch(got) else ""


def vm_check_running(path=None):
    """True only when an UNPINNED vm:check run holds the fleet lock (vm_check_holder names it and vm_check_pin reads no commit): that run rebuilds the CLI from this checkout on each rdc call, so a landing or a commit here changes what it judges. A pinned run (D1.3, box R7) builds from the kept clone and reads False, as do a missing file, an unreadable one, a free lock and a holder that is not vm:check; a payload whose pin cannot be read counts as unpinned, so the hold stays."""
    import fcntl

    path = path or vm_check_lock_path()
    try:
        fd = os.open(path, os.O_RDONLY)
    except FileNotFoundError:
        return False
    except OSError as exc:
        note_read_failure("vm-check-lock", exc)
        return False
    try:
        fcntl.flock(fd, fcntl.LOCK_SH | fcntl.LOCK_NB)
    except BlockingIOError:
        try:
            raw = os.pread(fd, 4096, 0)
        except OSError:
            return False
        return vm_check_holder(raw) and not vm_check_pin(raw)
    except OSError:
        return False
    else:
        fcntl.flock(fd, fcntl.LOCK_UN)
        return False
    finally:
        os.close(fd)


def _same_checkout(pid, root, proc):
    """Is the process at `pid` running in this checkout? Its cwd is `root` (npm and `python3 -m` run in the package root). A reused pid running in another checkout answers False."""
    try:
        cwd = os.path.realpath(os.path.join(proc, str(pid), "cwd"))
    except OSError:
        return False
    return cwd == os.path.realpath(root)


def _git_out(root, *args):
    """Stripped stdout of `git -C root <args>` through `wl_core.git_run` (20 s timeout), None when git exits non-zero, cannot be run or times out."""
    got = C.git_run(root, args, timeout=20)
    if got is None or got[0] != 0:
        return None
    return got[1].decode("utf-8", "replace").strip()


def green_receipt_on_unpushed_head(root):
    """True only when a green pre-push receipt (`exitCode` 0) judged the tree HEAD names, and HEAD is not yet on its upstream: the push that receipt buys is still owed, and landing a lease now would move HEAD and void it.
    The receipt is read by `wl_armed.receipt_green_for_head`, the push guard's reading shared with the `CI-QUICK:verified` trigger (agent/plans/PLAN-armed-actions.md Design 2): the archive copy `.ci/cache/receipts/<HEAD^{tree}>.json` first (only when it names that tree and is a whole run), then the latest file, speaking for HEAD when its `headTree` is HEAD's tree or its `advances` chain reaches it, so a record-only commit after a green run still reads as a receipt.
    A missing or malformed receipt, a red one, a receipt for another tree, a HEAD git cannot read, or a HEAD its upstream already contains reads False, so a blind reading never stands the unlanded-lease block down."""
    green, _evidence = WA.receipt_green_for_head(root)
    if not green:
        return False
    try:
        pushed = subprocess.run(
            ["git", "-C", str(root), "merge-base", "--is-ancestor", "HEAD", "@{upstream}"],
            check=False,
            capture_output=True,
            timeout=20,
        )
    except (OSError, subprocess.SubprocessError):
        return False
    # rc 0: the upstream holds HEAD (pushed); rc 1: it does not; anything else (no upstream) is a doubt.
    return pushed.returncode == 1


def staged_index_paths(root):
    """The paths staged in `root`'s index, or [] when none are staged or git cannot answer. `worktree land` refuses while the index holds staged changes (2026-11-25: a gate repair staged 34 plan deletions and every stop blocked on a landing the lead could not run without unstaging another agent's work), so a staged index holds the unlanded-lease block the way a running vm:check does."""
    try:
        out = subprocess.run(
            ["git", "-C", str(root), "diff", "--cached", "--name-only"],
            check=False,
            capture_output=True,
            text=True,
            timeout=20,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        note_read_failure("staged-index", exc)
        return []
    if out.returncode != 0:
        note_read_failure(
            "staged-index", RuntimeError("git diff --cached exited %d" % out.returncode)
        )
        return []
    return [line for line in out.stdout.splitlines() if line.strip()]


def dirty_overlap(root, rows):
    """The main-checkout paths with unstaged edits that a console commit of an unlanded lease also changes, or [] when there are none or git cannot answer. `git cherry-pick` refuses a pick whose files carry local edits (it reports they "would be overwritten by merge"), and on 2026-11-25 a running gate repair's uncommitted workers/proxy/src/egress.ts held lease agent-a70f119860f170542 that way, so the overlap holds the block the way a staged index does."""
    try:
        out = subprocess.run(
            ["git", "-C", str(root), "diff", "--name-only"],
            check=False,
            capture_output=True,
            text=True,
            timeout=20,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        note_read_failure("dirty-overlap", exc)
        return []
    if out.returncode != 0:
        note_read_failure("dirty-overlap", RuntimeError("git diff exited %d" % out.returncode))
        return []
    dirty = {line for line in out.stdout.splitlines() if line.strip()}
    if not dirty:
        return []
    hit: set[str] = set()
    for row in rows or []:
        tree = row.get("path") or str(root)
        for sha in (row.get("commits") or {}).get(".", []):
            names = C.git_run(tree, ("show", "--name-only", "--format=", sha), timeout=20)
            if names is None:
                continue
            hit.update(n for n in C.git_text(names[1]).splitlines() if n in dirty)
    return sorted(hit)


def release_local_running(root, proc="/proc"):
    """True when a live process of THIS checkout runs `release:local` (the `rediacc_ci.release.local` module). A branch release ships HEAD only while HEAD is the pushed tip and its receipts name HEAD^{tree}, so landing a lease mid-run would make it refuse or ship a tree nobody verified. A process of another checkout, or an unreadable /proc, reads False."""
    try:
        pids = [d.name for d in pathlib.Path(proc).iterdir() if d.name.isdigit()]
    except OSError:
        return False
    for pid in pids:
        try:
            words = [
                a.decode("utf-8", "replace")
                for a in pathlib.Path(proc, pid, "cmdline").read_bytes().split(b"\0")
                if a
            ]
        except OSError:
            continue
        if "rediacc_ci.release.local" in words and _same_checkout(int(pid), root, proc):
            return True
    return False


def argv_land(words):
    """True for the argv of the landing tool (`python3 -m rediacc_ci worktree land ...`, which `./run.sh worktree land` execs): a python argv[0], then argv[1:5] exactly `wl_boxaudit.LAND_TOOL_ARGV`, then `--all`, `--batch` or `--batch-all` (`wl_review.LAND_TOOL_FLAGS`). The dry reading (`land <id>` alone) changes nothing and does not count, and neither does a process that only carries the words somewhere in its argv (`python3 -c ... rediacc_ci worktree land --all`, #5de20999, the review 62bba439.1 class). The argv alone proves nothing about the exe, the cwd or the age: `land_running` and `githooks._live_land` add those."""
    if len(words) < 6 or not os.path.basename(words[0]).startswith("python"):
        return False
    if tuple(words[1:5]) != wl_boxaudit.LAND_TOOL_ARGV:
        return False
    return any(w in wl_review.LAND_TOOL_FLAGS for w in words[5:])


# ---- RED NOT ROUTED TO ITS WRITER (operator ruling #c5ade565 (c), ASKED 2026-12-05): a bug found after a writer finished goes back to THAT writer. A batch landing writes one repair brief per new red area under `<git-common-dir>/rediacc-land-briefs/`, and its `writers:` line names the `Writer-Agent` ids of the leases the red belongs to (rediacc_ci.dev.land_delta.brief). The block holds while a brief names a writer of this session and neither the lead's transcript (wl_roster_resume.parent_facts, as `resume-dead-agent` reads it) nor a `spawn-track: resumed agent` lease note in the worklist event log (`red_resume_notes`, which survives a compaction) shows a SendMessage to any of its writers since the brief was written. A brief with no writer, a writer of another session and a brief already answered stay silent.
RED_BRIEFS_DIR = "rediacc-land-briefs"
RED_WRITERS_RE = re.compile(r"^writers:[ \t]*(.*?)[ \t]*$", re.MULTILINE)
RED_AGENT_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]*$")
RED_RESUME_MESSAGE = "Your landed work turned a gate red; read the repair brief %s, fix it in a new lease, and report."


def _red_same_agent(one, two):
    """True when two agent ids name one agent: equal, or the longer ends with the shorter (a trailer carries the full id, a SendMessage may carry its tail)."""
    if not one or not two:
        return False
    short, full = sorted((one, two), key=len)
    return full == short or full.endswith(short)


_RED_NO_FINDINGS = "none read from the report"
_RED_PATH_EDGE = r"A-Za-z0-9_\-"


def _red_brief_ties(text):
    """True when a brief's finding keys (`findings <gate>: <keys>` lines, "none read from the report" ignored) name one of the paths on its `files:` line whole, not as the prefix of a longer path; the rule `brief_ties` in rediacc_ci.dev.worktree_land_run applies when the landing step writes a brief."""
    keys, files = [], []
    for line in text.splitlines():
        if line.startswith("findings ") and ": " in line:
            value = line.split(": ", 1)[1]
            if value != _RED_NO_FINDINGS:
                keys += [k.strip() for k in value.split(",")]
        elif line.startswith("files: "):
            files += [f.strip() for f in line[len("files: ") :].split(",")]
    return any(
        path
        and re.search(
            r"(?<![%s./])%s(?![%s]|\.[A-Za-z0-9])"
            % (_RED_PATH_EDGE, re.escape(path), _RED_PATH_EDGE),
            key,
        )
        for key in keys
        for path in files
    )


RED_RESUME_NOTE_RE = re.compile(r"^spawn-track: resumed agent (\S+)")


def red_resume_notes(events):
    """`{agent id: [epoch]}` of the resumes the PostToolUse hook (post-tool/agent_spawn.py) recorded as lease events on a worklist item, note `spawn-track: resumed agent <id>`. The event log is committed and survives a compaction, which the lead's transcript tail may not."""
    import calendar
    import time

    out: dict[Any, Any] = {}
    for ev in events or []:
        if not isinstance(ev, dict) or ev.get("ev") != "lease":
            continue
        match = RED_RESUME_NOTE_RE.match(str(ev.get("note") or ""))
        if not match:
            continue
        try:
            when = calendar.timegm(time.strptime(str(ev.get("at")), "%Y-%m-%dT%H:%M:%SZ"))
        except ValueError:
            continue
        out.setdefault(match.group(1), []).append(float(when))
    return out


def red_unrouted_rows(briefs_dir, transcript, own_agents, resumes=None):
    """`[(brief path, [writer ids owed a SendMessage])]`, one row per brief under `briefs_dir` whose `writers:` line names an agent in `own_agents` and whose writers got no SendMessage at or after the brief's mtime, in `transcript` or in `resumes` (`{agent id: [epoch]}`, `red_resume_notes`: the record that outlives a compaction). A missing folder is no row."""
    import wl_roster_resume

    try:
        briefs = sorted(pathlib.Path(briefs_dir).glob("*.md"))
    except OSError:
        return []
    if not briefs:
        return []
    _failed, sends = wl_roster_resume.parent_facts(transcript)
    for to, times in (resumes or {}).items():
        sends.setdefault(to, []).extend(times)
    rows = []
    for path in briefs:
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
            written = path.stat().st_mtime
        except OSError:
            continue
        if not _red_brief_ties(text):
            continue
        match = RED_WRITERS_RE.search(text)
        if not match:
            continue
        named = [w.strip() for w in match.group(1).split(",")]
        writers = [
            w
            for w in named
            if RED_AGENT_ID_RE.match(w) and any(_red_same_agent(w, a) for a in own_agents)
        ]
        if not writers:
            continue
        answered = any(
            _red_same_agent(to, w) and any(t >= written - 1 for t in times)
            for to, times in sends.items()
            for w in writers
        )
        if not answered:
            rows.append((str(path), writers))
    return rows


def red_unrouted_text(rows):
    """The block text: one SendMessage line per owed writer of each brief."""
    lines = [
        "RED NOT ROUTED TO ITS WRITER: %d repair brief(s) name writers of this session that got no "
        "SendMessage since the brief was written. A red goes back to the writer that landed it "
        "(operator ruling #c5ade565 (c)); resume one of them per brief (a resume, never a respawn):"
        % len(rows)
    ]
    for path, writers in rows:
        lines.append("    brief %s" % path)
        lines.extend(
            "      RESUME: SendMessage to=%s '%s'" % (w, RED_RESUME_MESSAGE % path) for w in writers
        )
    return "\n".join(lines)


# ---- THE AUTHOR OF A DEFERRED LEASE OR A POST-LANDING FINDING (PLAN-writer-chains-and-floor.md WC7, operator rulings R1 and #c5ade565 (c)): the repair-brief rule above extends to the two other kinds of work a lease leaves behind after its writer reported. (1) A lease the land queue deferred for a cause of its own (a pick conflict, a hand resolution, a refused trailer, a floor red; `land_queue.deferred_leases`), and (2) an open per-commit review finding on a commit landed from a lease (`agent/reviews/<branch>/`, the landed sha mapped to its lease by gc's `rediacc-lease-collected.jsonl`). Each goes back to its author: the agent the spawn-track item naming the lease was leased to (a `land:<lease>` worker or the lease id in its text, `agent <id>` or a non-`land:` worker for the agent), resumed with SendMessage while that agent is a sub-agent of this session, and the standing review-findings writer (writers-now section 4) otherwise. A row stays quiet once its target got a SendMessage, or was (re)started, at or after the deferral or the review. A deferral whose cure is not the author's (a hold, an open area's repair, staged or dirty checkouts, a batch-level refusal) and a finding a leased item of this session already names stay quiet; a ledger that cannot be read raises, and the stop names it.
RESUME_AUTHOR_COLLECTED = "rediacc-lease-collected.jsonl"
# A deferral another lease or the whole batch causes: a lease it depends on is unlanded, or the batch stopped before its picks for a cause that names no lease of its own (`land_queue.batch_outcome`).
RESUME_AUTHOR_NOT_OWN_RE = re.compile(
    r"^(?:it depends on lease |the batch exited \d+ before picking it(?!: refused: (?:lease |the lease )))"
)
RESUME_AUTHOR_STANDING_RE = re.compile(r"review[- ]findings?\b", re.IGNORECASE)
RESUME_AUTHOR_LEASE_MESSAGE = "The land queue deferred your lease %s (%s); resolve it in that lease (`./run.sh worktree refresh %s --resolve` for a conflict), commit, queue it again and report."
RESUME_AUTHOR_FINDING_MESSAGE = "Review finding %s on your landed commit %s (%s:%s) is open: fix it in a new lease with a `Fixes-Review: %s` trailer, or report it as no defect with the evidence."


def _resume_epoch(stamp):
    """Epoch of an ISO-8601 UTC stamp (`...Z`, seconds or fractions), or None."""
    try:
        text = str(stamp or "").strip().replace("Z", "+00:00")
        return datetime.datetime.fromisoformat(text).timestamp() if text else None
    except ValueError:
        return None


# A sub-agent id is `a` plus 16 hex digits; a background shell id (`bqbbu96mt`) the lead leases an item to is no agent and authors nothing (2026-12-15: lease 1536's deferral was routed to the lead's own land run).
RESUME_AGENT_SHAPE_RE = re.compile(r"^a[0-9a-f]{16}$")


def _resume_agent_of(rec):
    """The agent an item was leased to last (a worker shaped like a sub-agent id, no `land:` hand-off or background shell), else its text's `agent <id>`, else ""."""
    for worker in reversed([*(rec.get("lease_workers") or ()), str(rec.get("worker") or "")]):
        if worker and RESUME_AGENT_SHAPE_RE.match(worker):
            return worker
    match = re.search(r"\bagent ([A-Za-z0-9][A-Za-z0-9_-]*)\b", str(rec.get("text") or ""))
    return match.group(1) if match else ""


RESUME_AUTHOR_TOKEN_RE = re.compile(r"[A-Za-z0-9_-]+")


def lease_authors(items, lease_ids, session_id):
    """`{lease id: (agent id, item id)}` for each of `lease_ids` that this session's items name (a `land:<id>` worker, or the id as a whole token in the text or note): the latest such item's agent, or ("", its id) when none of them names an agent. One pass over the items, whatever the number of leases."""
    wanted = set(lease_ids)
    hits: dict = {}
    for r in items or ():
        if not C.owned_by_me(r.get("owner"), session_id):
            continue
        workers = [*(r.get("lease_workers") or ()), r.get("worker") or ""]
        named = {w[len("land:") :] for w in workers if w.startswith("land:")}
        named.update(
            RESUME_AUTHOR_TOKEN_RE.findall("%s %s" % (r.get("text") or "", r.get("lastnote") or ""))
        )
        for lease_id in named & wanted:
            hits.setdefault(lease_id, []).append(r)
    out = {}
    for lease_id, candidates in hits.items():
        # An item that holds the lease as its `land:` worker decides; one that only mentions the id in its text counts only when none does (2026-12-15: a misfire report naming d778be9d-1451, leased to the writer of 1710, made that writer 1451's author).
        land = "land:" + lease_id
        holders = [
            r
            for r in candidates
            if land in (*(r.get("lease_workers") or ()), r.get("worker") or "")
        ]
        recs = holders or candidates
        recs.sort(key=lambda r: str(r.get("lease_at") or r.get("upd") or ""))
        # A report fold names the agent that reported the lease; it wins over the item's own worker, since a fold can land on another writer's item (2026-12-13: lease d778be9d-1457 of agent a8065697e3f71d7fb was folded into a65add120fbc27a64's item, and the resume went to the wrong writer).
        folded = next((a for r in reversed(recs) for a in _folded_authors(r, lease_id)), "")
        # With no `land:` holder, an item that only mentions the lease names no author: the agent it is leased to wrote something else (2026-12-17: writer a7231288a942a97a4 of lease 1710, leased a misfire report naming d778be9d-1436, got 1436's deferral a fourth time though no author agent was recorded for it).
        out[lease_id] = (
            (folded, recs[-1]["id"])
            if folded
            else next(
                ((_resume_agent_of(r), r["id"]) for r in reversed(holders) if _resume_agent_of(r)),
                ("", recs[-1]["id"]),
            )
        )
    return out


RESUME_FOLD_RE = re.compile(
    r"report fold: agent ([A-Za-z0-9][A-Za-z0-9_-]*) \| leases=([A-Za-z0-9_,.-]+)(?: \| own=([A-Za-z0-9_.-]+))?"
)


def _folded_authors(rec, lease_id):
    """The agents a report fold in `rec`'s last note names as the author of `lease_id` (`report fold: agent <id> | leases=<a>,<b> | own=<c>`). A report only MENTIONS the leases it lists, so with an `own=` field only that lease is the agent's; a fold with no `own=` counts only when it lists exactly one lease (2026-12-15: agent a74930244a5b3d1e5 listed d778be9d-1451 among its leases, and the resume went to it though its own lease was 1695)."""
    out = []
    for m in RESUME_FOLD_RE.finditer(str(rec.get("lastnote") or "")):
        listed = m.group(2).split(",")
        if lease_id == m.group(3) if m.group(3) else listed == [lease_id]:
            out.append(m.group(1))
    return out


def standing_review_writer(items, session_id, own_agents):
    """The agent of this session's latest leased or open item whose text names review findings and whose agent is a sub-agent of this session, or ""."""
    hits = [
        r
        for r in items or ()
        if C.owned_by_me(r.get("owner"), session_id)
        and r.get("state") in (" ", ">")
        and RESUME_AUTHOR_STANDING_RE.search(str(r.get("text") or ""))
    ]
    hits.sort(key=lambda r: str(r.get("lease_at") or r.get("upd") or ""))
    for rec in reversed(hits):
        agent = _resume_agent_of(rec)
        if agent and any(_red_same_agent(agent, a) for a in own_agents):
            return agent
    return ""


RESUME_AUTHOR_SHA_RE = re.compile(r"[0-9a-f]{7,64}")


def collected_landed(common):
    """`{landed sha: lease id}` from gc's `rediacc-lease-collected.jsonl` under `common`. No file is {}; a line that is not a JSON object, a landed sha that is not hex (it becomes a file name under the review folder) or a landed list with no lease id raises naming the file and line, so the stop names it."""
    path = pathlib.Path(common) / RESUME_AUTHOR_COLLECTED
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return {}
    out = {}
    for number, line in enumerate(text.splitlines(), 1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except ValueError as exc:
            raise ValueError("%s line %d is not JSON (%s)" % (path, number, exc)) from None
        if not isinstance(row, dict):
            raise TypeError("%s line %d is not a JSON object" % (path, number))
        for sha in row.get("landed") or ():
            if not (isinstance(sha, str) and RESUME_AUTHOR_SHA_RE.fullmatch(sha)):
                raise ValueError(
                    "%s line %d names a landed sha that is not hex (%r)" % (path, number, sha)
                )
            if not row.get("id"):
                raise ValueError(
                    "%s line %d lists landed %s with no lease id" % (path, number, sha[:12])
                )
            out[sha] = str(row["id"])
    return out


def held_leases(holds):
    """The ids among `holds` (`wl_worktrees.read_holds`) under a readable hold: never, until a clause, or behind an item. A broken hold parks nothing, so its lease stays routed."""
    return frozenset(k for k, v in (holds or {}).items() if not v.get("broken"))


def author_deferral(entry, lq):
    """True when a land-queue deferral's cure is its author's (a pick conflict, a hand resolution, uncommitted work in the lease, a refused commit): not a hold, an open area's repair, a staged or dirty checkout, a lease it depends on, or a batch-level stop (`lq` is rediacc_ci.dev.land_queue)."""
    import wl_landqueue

    why = str((entry or {}).get("why") or "")
    if not why or why.startswith(wl_landqueue.HELD_DEFERRAL) or (entry or {}).get("prepick"):
        return False
    return not any(
        rx.match(why)
        for rx in (
            lq.AREA_HOLD_RE,
            lq.STAGED_RE,
            lq.DIRT_RE,
            lq.PREPICK_RE,
            lq.BATCH_STOP_RE,
            RESUME_AUTHOR_NOT_OWN_RE,
        )
    )


def _resume_answered(target, when, sends):
    return bool(target) and any(
        _red_same_agent(to, target) and any(t >= when for t in times) for to, times in sends.items()
    )


def _resume_route(author, own_agents, standing):
    """`(target, alive)`: the author while it is a sub-agent of this session, else the standing review writer (or "" when none runs)."""
    if author and any(_red_same_agent(author, a) for a in own_agents):
        return author, True
    return standing, False


def resume_author_rows(deferred, findings, landed, items, own_agents, sends, session_id, lq):
    """`[row]` owed a SendMessage. `deferred` is `land_queue.deferred_leases`; `findings` `[(Review, Finding)]` of the open findings of the branch; `landed` `collected_landed`; `sends` `{agent id: [epoch]}` of SendMessages and (re)starts. A row is `{"kind", "subject", "lease", "author", "target", "alive", "when", "message"}`; only leases of this session count (an item of this session names it, or its id carries the session prefix)."""
    me8 = (session_id or "")[:8]
    standing = standing_review_writer(items, session_id, own_agents)
    in_flight = " ".join(
        str(r.get("text") or "")
        for r in items or ()
        if r.get("state") == ">" and C.owned_by_me(r.get("owner"), session_id)
    )
    rows = []
    authors = lease_authors(
        items,
        [*(deferred or {}), *(landed.get(rv.sha, "") for rv, _f in findings or ())],
        session_id,
    )

    def mine(lease_id, item_id):
        return bool(item_id) or (bool(me8) and str(lease_id).startswith(me8))

    for lease_id in sorted(deferred or {}):
        entry = deferred[lease_id]
        if not author_deferral(entry, lq):
            continue
        author, item_id = authors.get(lease_id, ("", ""))
        if not mine(lease_id, item_id):
            continue
        when = _resume_epoch((entry or {}).get("at"))
        if when is None:
            raise ValueError(
                "the deferral of lease %s carries no readable time (%r)"
                % (lease_id, (entry or {}).get("at"))
            )
        target, alive = _resume_route(author, own_agents, standing)
        if _resume_answered(target, when, sends):
            continue
        why = str(entry.get("why") or "")
        rows.append(
            {
                "kind": "lease",
                "subject": "lease:%s" % lease_id,
                "lease": lease_id,
                "author": author,
                "target": target,
                "alive": alive,
                "when": when,
                "message": RESUME_AUTHOR_LEASE_MESSAGE
                % (lease_id, why if len(why) <= 200 else why[:197] + "...", lease_id),
            }
        )
    for review, finding in findings or ():
        lease_id = landed.get(review.sha)
        if not lease_id or re.search(r"(?<![\w.])%s(?![\w.])" % re.escape(finding.id), in_flight):
            continue
        author, item_id = authors.get(lease_id, ("", ""))
        if not mine(lease_id, item_id):
            continue
        when = _resume_epoch(review.reviewed_at)
        if when is None:
            raise ValueError(
                "the review of %s carries no readable Reviewed-At (%r)"
                % (review.sha[:12], review.reviewed_at)
            )
        target, alive = _resume_route(author, own_agents, standing)
        if _resume_answered(target, when, sends):
            continue
        rows.append(
            {
                "kind": "finding",
                "subject": "finding:%s" % finding.id,
                "lease": lease_id,
                "author": author,
                "target": target,
                "alive": alive,
                "when": when,
                "message": RESUME_AUTHOR_FINDING_MESSAGE
                % (finding.id, review.sha[:12], finding.file, finding.line, finding.id),
            }
        )
    return rows


def resume_author_text(rows):
    """The block text: one SendMessage line per row, to its author or the standing review writer, or the order to start that writer."""
    lines = [
        "WORK NOT ROUTED TO ITS AUTHOR: %d deferred lease(s) or post-landing review finding(s) of this session wait on a writer that got no SendMessage since. Follow-ups go to the writer that made them, by a resume, never a respawn (PLAN-writer-chains-and-floor.md WC7):"
        % len(rows)
    ]
    for row in rows:
        lines.append(
            "    %s (lease %s, author %s)"
            % (
                row["subject"],
                row["lease"],
                row["author"] or "unknown: no item of this session names an agent for it",
            )
        )
        if row["target"]:
            lines.append(
                "      RESUME%s: SendMessage to=%s '%s'"
                % (
                    ""
                    if row["alive"]
                    else " (author not a sub-agent of this session; the standing review writer)",
                    row["target"],
                    row["message"],
                )
            )
        else:
            lines.append(
                "      START: the author is not a sub-agent of this session and no standing review-findings writer runs; start one (writers-now section 4) with: %s"
                % row["message"]
            )
    return "\n".join(lines)


def resume_author_stop_rows(event, session_id, root, items):
    """`resume_author_rows` for one Stop event: the land queue and gc ledger under the common dir, the open blocking findings of the branch HEAD names (read from the HEAD file, no git), the session's sub-agents, and the sends of the transcript, the resume notes and each agent's (re)start. An unreadable ledger or review directory raises."""
    import wl_landqueue
    import wl_review
    import wl_roster
    import wl_roster_resume

    dirs = C._repo_git_dirs(root)
    if dirs is None:
        return []
    gitdir, common = dirs
    lq = wl_landqueue._land_queue()
    deferred = wl_landqueue.reading(lq, "deferred_leases", common)
    # A lease held never (`worktree hold --never`) is retired: no writer cures its deferral, so it is never routed (2026-12-13, lease d778be9d-979).
    import wl_worktrees

    # A lease under any readable hold (`--never`, `--until <clause>` or an item) waits on that hold, not on its author, so it is not routed either (2026-12-15, lease d778be9d-1729 held until lease 1731 was routed again every stop).
    retired = held_leases(wl_worktrees.read_holds(pathlib.Path(common)))
    deferred = {k: v for k, v in (deferred or {}).items() if k not in retired}
    landed = collected_landed(common)
    head = (pathlib.Path(gitdir) / "HEAD").read_text(encoding="utf-8").strip()
    findings: list[Any] = []
    if head.startswith("ref: refs/heads/") and landed:
        folder = wl_review.branch_dir(root, head[len("ref: refs/heads/") :])
        # The findings the `commit-review` block holds the stop on (at or above `block_at`, or of a class blocking at any severity); an advisory one rides the per-commit review note.
        block_rank = wl_review.SEV_RANK[wl_review.load_config(root)["block_at"]]
        # Only the `.md` of a landed sha can hold a finding (a clean review is a ledger line), and only one naming an open Resolution is parsed: the branch holds thousands of reviews.
        for sha in sorted(landed):
            path = folder / ("%s.md" % sha)
            try:
                text = path.read_text(encoding="utf-8")
            except FileNotFoundError:
                continue
            if "Resolution: open" not in text:
                continue
            try:
                review = wl_review.parse(text)
            except wl_review.MalformedReviewError as exc:
                # The `commit-review-malformed` block orders the re-review; the stop names this reader's miss too.
                note_read_failure("red-unrouted-review", RuntimeError("%s: %s" % (path, exc)))
                continue
            findings.extend(
                (review, f)
                for f in review.findings
                if f.resolution_kind() == "open" and wl_review.finding_blocks(f, block_rank)
            )
    if deferred:
        # A deferred lease the lead has queued again (pending or running in the live queue) is routed: its old deferral names no work owed to its author (#e655c614).
        import wl_landqueue

        requeued = wl_landqueue.queued_alive_at(root)
        deferred = {k: v for k, v in deferred.items() if k not in requeued}
        # A deferred lease whose tree is gone was collected, which GC does only when it holds nothing unlanded: no work is owed to its author (2026-12-17: agent-a32c2ab4235522f8d, its one commit emptied by a rebase and its tree collected, was still routed).
        trees = pathlib.Path(root) / ".claude" / "worktrees"
        deferred = {k: v for k, v in deferred.items() if (trees / k).is_dir()}
    if not deferred and not findings:
        return []
    metas = wl_roster.load_metas(
        wl_roster.session_subagents_dir(event.get("cwd") or str(root), session_id)
    )
    _failed, sends = wl_roster_resume.parent_facts(event.get("transcript_path") or "")
    for to, times in red_resume_notes(
        S._read_events(C.worklist_for(C.project_start(event)), root)
    ).items():
        sends.setdefault(to, []).extend(times)
    for aid, meta in metas.items():
        if isinstance(meta.get("spawned"), (int, float)):
            sends.setdefault(aid, []).append(float(meta["spawned"]))
    return resume_author_rows(deferred, findings, landed, items, set(metas), sends, session_id, lq)


# ---- AN OPEN RED AREA WITH NO OWNER (operator ruling ASKED:2026-12-09T14:23Z, worklist item #04927d5f): over the landing logs of 2026-12-09, 49 of 50 repair briefs named no writer tied to a finding, 74 brief blocks read "writers: none", and areas stayed open 20 to 42 hours holding a median of 8 leases each, because nothing ordered a writer onto an area whose brief named nobody. Every area of the green marker's `open_delta` with no owner orders one: an owner is an open, deferred or leased item of any session naming the area or its `REPAIR-<area>` cluster id, or a queued or running land entry marked as its repair (`wl_writersnow.repair_carried`, the same rule the writers-now refill staffs `REPAIR-` clusters by). The order is a ready lease-writer brief built from the area's repair brief, naming the confirmed blamed lease (`land_confirm.brief_lines`) and the writer to resume when the brief names one. It rides the `red-unrouted` key, the same family: a red waiting on no one.
RED_MARKER = "rediacc-land-green.json"
RED_CONFIRM_LEDGER = "rediacc-land-confirm.json"
RED_BRIEF_FIELDS = ("gates", "leases", "files", "writers", "cwd", "rerun")


def _red_brief_fields(text):
    """`{field: value}` of a repair brief's `<field>: <value>` lines for RED_BRIEF_FIELDS, the first of each."""
    out = {}
    for line in (text or "").splitlines():
        field, sep, value = line.partition(": ")
        if sep and field in RED_BRIEF_FIELDS and field not in out:
            out[field] = value.strip()
    return out


def _red_ids(value):
    """The agent or lease ids of a brief's comma-separated line; an untied or empty line (`none ...`) names none."""
    ids = [v.strip() for v in (value or "").split(",")]
    return [v for v in ids if RED_AGENT_ID_RE.match(v) and v != "none"]


def red_unowned_rows(common, items, repairs=None, confirm_lines=None):
    """`[row]`, one per open area of the green marker under `common` that no item and no queued repair carries, sorted by area. A row is `{"area", "cluster", "gates", "brief", "fields", "confirmed"}`. `repairs` is a callable returning the areas a queued or running land entry repairs (None: `land_queue.queued_repairs`); `confirm_lines(rows, gates, leases)` is `land_confirm.brief_lines` (None loads it). A marker with nothing open reads no further and loads nothing."""
    import wl_writersnow

    try:
        doc = json.loads((pathlib.Path(common) / RED_MARKER).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return []
    open_delta = doc.get("open_delta") if isinstance(doc, dict) else None
    if not isinstance(open_delta, dict) or not open_delta:
        return []
    by_area: dict = {}
    for gate, area in open_delta.items():
        if isinstance(gate, str) and isinstance(area, str):
            by_area.setdefault(area, []).append(gate)
    if repairs is None:
        import wl_landqueue

        lq = wl_landqueue._land_queue()
        carried = set(lq.queued_repairs(pathlib.Path(common)))
    else:
        carried = set(repairs())
    if confirm_lines is None:
        import wl_landqueue

        confirm_lines = wl_landqueue._syspath_ci("rediacc_ci.dev.land_confirm").brief_lines
    try:
        ledger = json.loads((pathlib.Path(common) / RED_CONFIRM_LEDGER).read_text(encoding="utf-8"))
    except FileNotFoundError:
        ledger = {}
    rows = []
    for area in sorted(by_area):
        if wl_writersnow.repair_carried(items, area, carried):
            continue
        slug = re.sub(r"[^A-Za-z0-9._-]+", "-", area).strip("-") or "area"
        brief_path = pathlib.Path(common) / RED_BRIEFS_DIR / ("%s.md" % slug)
        brief: pathlib.Path | None = brief_path
        try:
            fields = _red_brief_fields(brief_path.read_text(encoding="utf-8", errors="replace"))
        except FileNotFoundError:
            brief, fields = None, {}
        gates = sorted(by_area[area])
        rows.append(
            {
                "area": area,
                "cluster": wl_writersnow.repair_cluster_id(area),
                "gates": gates,
                "brief": str(brief) if brief else "",
                "fields": fields,
                "confirmed": confirm_lines(ledger, gates, _red_ids(fields.get("leases"))),
            }
        )
    return rows


def red_unowned_text(rows, me8):
    """The block text: per area, the `--add` line that gives it an owner and a ready lease-writer brief from its repair brief."""
    lines = [
        "OPEN RED AREA WITH NO OWNER: %d area(s) of the green marker are open with no item naming "
        "them, no queued repair entry and no leased writer, so every lease touching them waits at the "
        "land. Give each one an owner now: resume the named writer, or start a lease writer with the "
        "brief below (a repair commit carries the `Land-Repair:` trailer):" % len(rows)
    ]
    for row in rows:
        fields, area = row["fields"], row["area"]
        lines.append("    area %s (gate(s) %s)" % (area, ", ".join(row["gates"])))
        lines.append(
            '      TRACK: python3 .claude/hooks/stop/worklist.py --add %s "(%s) %s: repair the open red area %s"'
            % (me8, me8, row["cluster"], area)
        )
        writers = _red_ids(fields.get("writers"))
        lines.extend(
            "      RESUME: SendMessage to=%s '%s'"
            % (writer, RED_RESUME_MESSAGE % (row["brief"] or "of area %s" % area))
            for writer in writers
        )
        lines.append("      BRIEF%s:" % (" (when no writer above takes it)" if writers else ""))
        lines.append("        Goal: turn gate(s) %s green again." % ", ".join(row["gates"]))
        lines.append("        Repair brief: %s" % (row["brief"] or "none written"))
        lines.extend("        %s" % line for line in row["confirmed"])
        if fields.get("leases"):
            lines.append("        Blamed leases: %s" % fields["leases"])
        lines.append("        Owns: %s" % (fields.get("files") or "the files the gate's red names"))
        lines.append(
            "        Accept: %s (from %s) rc 0"
            % (
                fields.get("rerun") or "npm run ci -- --only %s" % ",".join(row["gates"]),
                fields.get("cwd") or ".",
            )
        )
        lines.append(
            "        Commit trailer: Land-Repair: %s; queue: ./run.sh worktree land --queue <lease-id> --me %s --repair %s"
            % (area, me8, area)
        )
    return "\n".join(lines)


def red_unowned_stop_rows(root, items):
    """`red_unowned_rows` for one Stop event, under wl_core's process-free read of the common dir."""
    dirs = C._repo_git_dirs(root)
    if dirs is None:
        return []
    return red_unowned_rows(dirs[1], items)


BRANCH_SYNC_STATES = ("S-CONFLICT", "S-PENDING", "S-NEEDED")
BRANCH_SYNC_CACHE_NAME = "rediacc-branchsync-stop.json"
# The answer also expires with the clock, so a state a write outside the key's files changed is read again within this many seconds.
BRANCH_SYNC_CACHE_TTL_S = 900
RECEIPTS_REL = pathlib.Path(".ci") / "cache" / "receipts"


def _branch_sync_cache_key(root):
    """(cache file, key hash) for `branch_sync_block`, or None when the repository state cannot be read. The key is wl_core's repository state (HEAD, every ref, packed-refs, config), which moves with either branch tip and origin/main, plus the stat of the landing record and of the two receipt directories the red gates and the fixes are read from; none of it starts git."""
    state = C.git_state_key(root)
    dirs = C._repo_git_dirs(root)
    if state is None or dirs is None:
        return None
    gd, cd = dirs
    record = cd / "rediacc-landing.json"
    sig = [C._stat_sig(record), C._stat_sig(cd.parent / RECEIPTS_REL)]
    try:
        landing = json.loads(record.read_text(encoding="utf-8")).get("path")
    # swallowed-failure-ok: no record, or an unreadable one, has no landing receipts to stat; the floor names the record's defect itself
    except (OSError, ValueError, AttributeError):
        landing = None
    if isinstance(landing, str):
        sig.append(C._stat_sig(pathlib.Path(landing) / RECEIPTS_REL))
    return gd / BRANCH_SYNC_CACHE_NAME, C._key_hash([state, sig])


def branch_sync_block(root, floor=None, note=None):
    """The `branch-sync` block text, or None. `floor(top, red_gates, note)` is wl_prscope.branch_sync_floor; red_gates is None, so the landing PR's red gates are read from the landing tree's own ci:quick receipt at the landing tip (branch_sync.receipt_red_gates) and no gh call is made at a stop. A state outside BRANCH_SYNC_STATES, a quiet floor or a reader that cannot load raises nothing (the floor notes why).

    With the default floor the answer is cached by `_branch_sync_cache_key` for BRANCH_SYNC_CACHE_TTL_S, so a warm stop on unchanged refs, record and receipts starts no git (agent/plans/PLAN-tooling-speed.md D3)."""
    cache = _branch_sync_cache_key(root) if floor is None else None
    if cache is not None:
        try:
            row = json.loads(cache[0].read_text(encoding="utf-8"))
            if (
                row.get("key") == cache[1]
                and 0 <= time.time() - float(row.get("at", 0)) < BRANCH_SYNC_CACHE_TTL_S
            ):
                return row.get("text")
        # swallowed-failure-ok: no cache file yet, or an unreadable one, is a miss and the floor below answers
        except (OSError, ValueError, TypeError, AttributeError):
            pass
    if floor is None:
        import wl_prscope

        floor = wl_prscope.branch_sync_floor
    state, line = floor(str(root), None, note)
    text = None
    if state in BRANCH_SYNC_STATES and line:
        text = (
            "BRANCH SYNC (%s): %s\nEvery pending row and its verdict: `./run.sh worktree sync --status`."
            % (
                state,
                line,
            )
        )
    if cache is not None:
        try:
            cache[0].write_text(
                json.dumps({"key": cache[1], "at": time.time(), "text": text}), encoding="utf-8"
            )
        except OSError as exc:
            _sys.stderr.write("branch-sync: could not write its cache (%s)\n" % exc)
    return text


def red_unrouted_stop_rows(event, session_id, root):
    """`red_unrouted_rows` for one Stop event: the briefs under the store of `root`, the session's own sub-agents, the event's transcript. The store is wl_core's process-free read of the common dir (`_repo_git_dirs`, memoized per stop), so the check starts no git (test_wl_stop_speed_git.py)."""
    import wl_roster

    dirs = C._repo_git_dirs(root)
    if dirs is None:
        return []
    common = dirs[1]
    metas = wl_roster.load_metas(
        wl_roster.session_subagents_dir(event.get("cwd") or str(root), session_id)
    )
    resumes = red_resume_notes(S._read_events(C.worklist_for(C.project_start(event)), root))
    return red_unrouted_rows(
        pathlib.Path(common) / RED_BRIEFS_DIR,
        event.get("transcript_path") or "",
        set(metas),
        resumes,
    )


def land_lock_held(root, proc="/proc"):
    """True when `<git-common-dir>/rediacc-land.lock` of `root` names the live landing tool of this checkout: `wl_review.land_lock_state`, the review hook's reader (argv[1:5] `-m rediacc_ci worktree land` under a python argv[0] and exe, a landing flag, its cwd at or under `root`, under the age cap). No file, a dead pid, a zombie, a pid that is another program or only carries the words, a land of another checkout and a stale one read False. A lock that exists and cannot be read or decoded, or names no usable pid, reads False too, since an unreadable record relaxes nothing (#5de20999); its reason is recorded under `land-lock` in READ_FAILURES, so the stop names it."""
    got = C.git_run(root, ["rev-parse", "--git-common-dir"], timeout=10)
    common = got[1].decode("utf-8", "replace").strip() if got and got[0] == 0 else ""
    if not common:
        return False
    lock = pathlib.Path(root) / common / "rediacc-land.lock"
    live, problems = wl_review.land_lock_state(lock, root, proc=proc)
    if problems:
        text = "; ".join(problems)
        READ_FAILURES["land-lock"] = text if len(text) <= 400 else text[:240] + "..." + text[-157:]
    return live


def land_running(root, proc="/proc"):
    """True when the landing tool of THIS checkout is running: the land lock names it (`land_lock_held`), or a process under `proc` has its argv (`argv_land`) and `wl_review.land_tool_live` confirms its exe, cwd and age. The unlanded-lease block orders the very landing that is already running, and a second `land` beside it would race its cherry-picks (worklist #4dba6a8d): every unlanded lease of the checkout waits for the run, including leases it does not touch (review 6f45ac78.1: the hold is per checkout by design, and N_WORKTREE_LANDING says the run may land some or none of them), reported, not blocked.
    A process of another checkout, a spoof that only carries the words, a stale one and an unreadable /proc read False. A process whose exe, cwd or start cannot be read (another user's) is not counted and not named: the block stays, which is the safe side, and the scan would otherwise name every such process on the machine."""
    if land_lock_held(root, proc=proc):
        return True
    try:
        pids = [d.name for d in pathlib.Path(proc).iterdir() if d.name.isdigit()]
    except OSError:
        return False
    for pid in pids:
        try:
            words = [
                a.decode("utf-8", "replace")
                for a in pathlib.Path(proc, pid, "cmdline").read_bytes().split(b"\0")
                if a
            ]
        except OSError:
            continue
        if argv_land(words) and wl_review.land_tool_live(int(pid), root, proc=proc)[0]:
            return True
    return False


# A drill (`rediacc_ci.drills.<name>`, or `.ci/rediacc_ci/drills/<name>.py` run directly) proves a live system from this checkout's tree. vm_check is left out: it has its own hold and its pinned form builds from a kept clone (`vm_check_running`).
DRILL_MODULE_PREFIX = "rediacc_ci.drills."
DRILL_SCRIPT_DIR = "rediacc_ci/drills/"
DRILL_EXCLUDED = frozenset(("vm_check",))


def argv_drill(words):
    """True when `words` is an interpreter run (RUNNER_ARGV0) of a drill: the module after `-m`, or the first operand script, names `rediacc_ci.drills.<name>` or `rediacc_ci/drills/<name>.py` with a <name> other than DRILL_EXCLUDED. A drill named only as an argument of another program is no run."""
    if not words or not RUNNER_ARGV0.match(os.path.basename(words[0])):
        return False
    rest = iter(words[1:])
    for word in rest:
        if word in RUNNER_VALUE_OPTS:
            next(rest, None)
            continue
        if word != "-m" and word.startswith("-"):
            continue
        target = next(rest, "") if word == "-m" else word
        if target.startswith(DRILL_MODULE_PREFIX):
            name = target[len(DRILL_MODULE_PREFIX) :].split(".")[0]
        elif DRILL_SCRIPT_DIR in target and target.endswith(".py"):
            name = target.rsplit("/", 1)[-1][: -len(".py")]
        else:
            return False
        return bool(name) and name not in DRILL_EXCLUDED
    return False


def drill_running(root, proc="/proc"):
    """True when a live process of THIS checkout runs a drill (`argv_drill`): the drill reads this tree's CLI and renet code on each call, so landing a lease commit mid-run changes what it proves, as it does for a running vm:check (R20261117.6). A process of another checkout, or an unreadable /proc, reads False."""
    try:
        pids = [d.name for d in pathlib.Path(proc).iterdir() if d.name.isdigit()]
    except OSError:
        return False
    for pid in pids:
        try:
            words = [
                a.decode("utf-8", "replace")
                for a in pathlib.Path(proc, pid, "cmdline").read_bytes().split(b"\0")
                if a
            ]
        except OSError:
            continue
        if argv_drill(words) and _same_checkout(int(pid), root, proc):
            return True
    return False


# ---- ARMED ACTIONS (agent/plans/PLAN-armed-actions.md Design 4-6, wl_armed). A held item carries a trigger and a prepared action; the stop that first sees every token hold appends the latch (`armfire`), and `armed-action-due` blocks until `--armed-start` or `--disarm`. Before the fire the hold is legitimate waiting: the unlanded-lease block and an expired deferral's demand stand down for what an arm covers, and `wake-timer` makes sure a stop will come.


def stuck_shell_advise(worklist, session_id, state_doc):
    """The `advise(key, body)` that `wl_stuckshell.stop_check` is handed. The key is spelled as a literal in the `outq_add` call, not passed through: wl_effort.produced_keys reads the Stop hook's keys from literal outq_add/vadd arguments, and a forwarded key would leave `stuck-shell-live` in effort.json with no producer it can see. Any other key is not filed under that one: it is recorded as a read failure naming the key, so the `check-read-failed` advisory says it out loud (review c5f4daa9.1)."""

    def advise(key, body):
        if key != "stuck-shell-live":
            note_read_failure(
                "stuck-shell-advise", ValueError("unexpected advisory key %r" % (key,))
            )
            return
        outq_add(worklist, session_id, state_doc, "stuck-shell-live", body, 1, refresh_min=24 * 60)

    return advise


def armed_blocks_now():
    """True when `armed-action-due` blocks at this stop's effort level. A fired arm covers its item and lease only while it does (Design 6), so exactly one check blocks on the held work at every level. With no level active (a direct call outside a stop) the effort reader answers BLOCK."""
    return wl_effort.verdict("armed-action-due", wl_effort.active() or "") == wl_effort.BLOCK


def armed_sweep(worklist, session_id, fold, event, root, state_doc, now=None):
    """Judge this session's live arms once per stop: record the EXIT tasks the event lists running, latch every arm whose trigger fired, expired or went void, and answer {"arms", "due", "unfired", "blocks", "error"}.

    `arms` [(rec, arm)] carries each arm with this stop's latch applied, `due` [(rec, arm, verdict, why)] the latched arms not yet started, `unfired` [(rec, arm)] the arms still waiting. A reader that raises is recorded as a read failure and leaves `due` and `unfired` empty with `error` set: nothing fires on a blind reading, and the caller says so instead of reading it as quiet."""
    out = {"arms": [], "due": [], "unfired": [], "blocks": armed_blocks_now(), "error": ""}
    me8 = (session_id or "unknown")[:8]
    try:
        arms = WA.session_arms(getattr(fold, "items", []) or [], session_id)
        if not arms:
            state_doc.pop("armed_seen", None)
            return out
        ctx = WA.make_ctx(root, fold, event, seen=state_doc.setdefault("armed_seen", {}), now=now)
        WA.note_running(ctx.seen, arms, ctx.running, ctx.now)
        due = WA.sweep(worklist, me8, getattr(fold, "items", []) or [], session_id, ctx)
    except Exception as exc:
        note_read_failure("armed-actions", exc)
        out["error"] = "%s: %s" % (type(exc).__name__, exc)
        out["arms"] = WA.session_arms(getattr(fold, "items", []) or [], session_id)
        return out
    latched = {rec["id"]: arm for rec, arm, _v, _w in due}
    out["due"] = due
    out["arms"] = [(rec, latched.get(rec["id"], arm)) for rec, arm in arms]
    out["unfired"] = [(rec, arm) for rec, arm in arms if rec["id"] not in latched]
    return out


def _never_held(root):
    """The ids of the leases held never (`worktree hold --never`): retired, so no landing waits on them. Empty when the holds do not read."""
    import wl_worktrees

    try:
        holds = wl_worktrees.read_world(root)["holds"]
    except (OSError, KeyError, ValueError):
        return frozenset()
    return wl_worktrees.never_held(holds)


def _until_held(root):
    """`{lease id: clause}` for the leases under a readable hold that waits on something: an `until` clause (`worktree hold --until`), else the item it is held behind (`--item`), so the judge reads them as waiting on that; a never hold and a broken one are left out, and the map is empty when the holds do not read."""
    import wl_worktrees

    try:
        holds = wl_worktrees.read_world(root)["holds"]
    except (OSError, KeyError, ValueError):
        return {}
    return {
        k: str(v.get("until") or v.get("item") or "")
        for k, v in holds.items()
        if not v.get("never") and not v.get("broken") and (v.get("until") or v.get("item"))
    }


def armed_world(ns):
    """`armed_sweep` for this stop, run once by whichever segment needs it first (the roster's lease cover, the wake-up timer, the deferral demand, the armed-actions block) and kept in `ns`."""
    got = ns.get("_armed_world")
    if got is None:
        got = armed_sweep(
            ns["worklist"], ns["session_id"], ns["fold"], ns["event"], ns["root"], ns["state_doc"]
        )
        ns["_armed_world"] = got
    return got


def armed_lease_cover(arms, now, blocks):
    """{lease id: {"item", "aid", "state"}} for every arm that names a lease and covers it now (wl_armed.covers): unfired before its expiry, or fired while `armed-action-due` blocks (`blocks`)."""
    out = {}
    for rec, arm in arms:
        lease = str(arm.get("lease") or "")
        if lease and WA.covers(arm, now, blocks):
            out[lease] = {
                "item": rec["id"],
                "aid": arm.get("aid") or "",
                "state": arm.get("verdict") or WA.ARMED,
            }
    return out


def armed_defer_cover(due, blocks):
    """The `[?]` item ids a fired `DEFER-CLOSED` arm already answers (Design 6): `armed-action-due` names the held action for them, so `defer-expired` does not demand the same DEFAULT a second time. Empty when the armed block is off at this level."""
    if not blocks:
        return set()
    ids = set()
    for _rec, arm, verdict, _why in due:
        if verdict != WA.FIRED:
            continue
        for token in arm.get("when") or []:
            if token.startswith("DEFER-CLOSED:#"):
                ids.add(token.split("#", 1)[1])
    return ids


def armed_brief_problem(root, arm):
    """Empty when the arm's brief is at HEAD and hashes to the sha recorded at arm time; else the problem in words (Design 4: a brief is re-checked at fire time)."""
    run = str(arm.get("run") or "")
    if not run:
        return ""
    try:
        now_sha = WA.brief_sha(pathlib.Path(root) / run)
    except OSError as exc:
        return "is missing from the checkout (%s)" % type(exc).__name__
    if arm.get("sha") and now_sha != arm["sha"]:
        return "changed since the arm (sha %s at the arm, %s now)" % (arm["sha"], now_sha)
    if _git_out(root, "cat-file", "-e", "HEAD:%s" % run) is None:
        return "is not committed at HEAD"
    return ""


def armed_row_text(rec, arm, verdict, why, me8, root, push_owed):
    """One row of the `armed-action-due` block. `push_owed` is a thunk answering `green_receipt_on_unpushed_head(root)`, read only for a `worktree land` command."""
    rid = rec["id"]
    text = S.brief_text(rec, 120)
    evidence = (why or "")[:400]
    run, cmd = str(arm.get("run") or ""), str(arm.get("cmd") or "")
    rearm = ("--run %s" % run) if run else ('--run-cmd "%s"' % cmd)
    if verdict == WA.EXPIRED:
        return M.V_ARMED_EXPIRED % (rid, text, evidence, me8, rid, me8, rid, rearm)
    if verdict == WA.VOID:
        return M.V_ARMED_VOID % (rid, text, evidence, me8, rid, me8, rid, rearm)
    start = ".claude/hooks/stop/worklist.py --armed-start %s %s" % (me8, rid)
    if run:
        step = "%s, then: cat %s" % (start, run)
    else:
        step = "%s, then: %s" % (start, cmd)
        if "worktree land" in cmd and push_owed():
            step = (
                "git push first (a green ci:quick receipt vouches for HEAD and HEAD is not on its "
                "upstream; landing before the push voids it), then %s" % step
            )
    row = M.V_ARMED_ROW_FIRED % (rid, text, evidence, step)
    problem = armed_brief_problem(root, arm)
    if problem:
        row += "\n" + M.V_ARMED_BRIEF_DRIFT % (run, problem, me8, rid, me8, rid, run)
    return row


# The big-batch landing trigger (operator ruling #f1b9a29d, 2026-12-04): `worktree-unlanded` blocks once this many finished leases wait, or the oldest finished this long ago, or no writer of the session is live. Below it the check advises one line.
LAND_BATCH_LEASES = 4
LAND_BATCH_WAIT_SECONDS = 20 * 60


def land_batch_due(rows, now, live_writers):
    """(due, reason) for the big-batch landing trigger. `rows` are the finished unlanded leases (`finished_at` epoch seconds; 0 or absent is unknown and never counts as old), `now` epoch seconds, `live_writers` the count of this session's live writers."""
    count = len(rows)
    if not count:
        return False, "no finished lease waits"
    if count >= LAND_BATCH_LEASES:
        return True, "%d finished leases wait (trigger at %d)" % (count, LAND_BATCH_LEASES)
    stamps = [float(r.get("finished_at") or 0) for r in rows]
    stamps = [stamp for stamp in stamps if stamp > 0]
    oldest = int(now - min(stamps)) if stamps else 0
    if oldest >= LAND_BATCH_WAIT_SECONDS:
        return True, "the oldest of %d finished %d min ago (trigger at %d)" % (
            count,
            oldest // 60,
            LAND_BATCH_WAIT_SECONDS // 60,
        )
    if live_writers <= 0:
        return True, "no writer of the session is live, %d finished lease(s) wait" % count
    return False, "%d of %d leases, the oldest finished %d min ago, %d writer(s) live" % (
        count,
        LAND_BATCH_LEASES,
        oldest // 60,
        live_writers,
    )


def _lease_rows_only(lines):
    """`wl_worktrees.unlanded_lines` without its landing command (the `land --queue` line): the note of a running land lists the leases and orders nothing."""
    return "\n".join(line for line in lines.splitlines() if "worktree land --queue" not in line)


def revive_line(root):
    """The worktree check's drainer note: `wl_landqueue.revive_note(root)`, or the failure to import or run it named as a note, so it never ends the check as "the survey raised" (reviews 90fecf3c.1, 10b8d3e0.2)."""
    try:
        import wl_landqueue

        return wl_landqueue.revive_note(root)
    except Exception as exc:
        return "drainer: the revive check could not run: %s: %s" % (
            type(exc).__name__,
            str(exc)[:160],
        )


def worktree_check(
    worklist,
    session_id,
    state_doc,
    fold,
    roster,
    event,
    vadd,
    merged=False,
    armed=None,
    background_wait=False,
):
    """Follow this repo's lease trees (wl_worktrees). A survey that raises says so in the report and blocks nothing: a blind reading never accuses a lease.

    `armed` maps a lease id to the armed action covering it (`armed_lease_cover`); None reads the cover from the fold's arms as they stand, unlatched. `background_wait` is this stop's background wait (`wl_roster.background_wait`): a lease the land queue deferred behind an open area waits on that area's repair landing, so it is reported and not ordered while the session waits on its own running work; every other unlanded form still blocks."""
    root = C.project_root(C.project_start(event))
    cwd = event.get("cwd")
    if armed is None:
        armed = armed_lease_cover(
            WA.session_arms(getattr(fold, "items", []) or [], session_id),
            C.utcnow(),
            armed_blocks_now(),
        )
    try:
        import wl_worktrees

        # The stop's tree role decides who lands a lease cut with `--tree landing` (agent/plans/PLAN-simple-two-tree-loop.md D5, box B7): the landing tree's stop blocks on it, its development owner only lists it.
        got = wl_worktrees.survey(
            root,
            session_id,
            fold.items,
            lambda: wl_worktrees.live_work(roster, cwd, session_id),
            state_doc.get("worktrees") or {},
            role=wl_prscope.tree_role(C.landing_record(pathlib.Path(root)), own_tree(event)),
            armed=armed,
        )
        if got["unlanded"]:
            # A lease the land queue already attends to (queued with a live drainer, deferred behind an open area, or held) is no unattended row: queueing it again is refused by name. It is reported, not ordered.
            try:
                import wl_landqueue

                cover = wl_landqueue.covered(
                    got["unlanded"], wl_landqueue._land_queue().common_dir(pathlib.Path(root))
                )
            except Exception as cover_exc:
                cover = {}
                got.setdefault("doubts", []).append(
                    "the land queue cover could not be read: %s: %s"
                    % (type(cover_exc).__name__, str(cover_exc)[:160])
                )
            try:
                areas = wl_landqueue.area_deferred(
                    [r for r in got["unlanded"] if r["id"] not in cover],
                    wl_landqueue._land_queue().common_dir(pathlib.Path(root)),
                )
            except Exception as area_exc:
                areas = []
                got.setdefault("doubts", []).append(
                    "the land queue area deferrals could not be read: %s: %s"
                    % (type(area_exc).__name__, str(area_exc)[:160])
                )
            if areas:
                got["areas"] = areas
                got["unlanded"] = [
                    r for r in got["unlanded"] if r["id"] not in {a[0] for a in areas}
                ]
            # A lease the drainer's refresh left in a rebase conflict (`needs-hand-resolution:`) is not landed by queueing it again, which the --batch-all/queue order would say: it gets the `refresh --resolve` order a writer runs (wl_landqueue.hand_lines, fable brief 1, hole 4).
            try:
                hand = wl_landqueue.check_hand(
                    got, wl_landqueue._land_queue().common_dir(pathlib.Path(root))
                )
            except Exception as hand_exc:
                hand = []
                got.setdefault("doubts", []).append(
                    "the land queue hand-resolution deferrals could not be read: %s: %s"
                    % (type(hand_exc).__name__, str(hand_exc)[:160])
                )
            if hand:
                got["hand"] = hand
                got["unlanded"] = [r for r in got["unlanded"] if r["id"] not in dict(hand)]
            if cover:
                got["queued"] = [
                    dict(r, why=cover[r["id"]]) for r in got["unlanded"] if r["id"] in cover
                ]
                got["unlanded"] = [r for r in got["unlanded"] if r["id"] not in cover]
        if got["unlanded"]:
            # The boxes each waiting lease serves and a stranded writer's resume line (PLAN-box-lease-binding.md D5), from the binding reader; a reader that cannot run names nothing on the rows and says so among the doubts.
            try:
                import wl_boxaudit

                wl_worktrees.attach_bindings(got, wl_boxaudit.bindings(root, items=fold.items))
            except Exception as bind_exc:
                got["doubts"].append(
                    "the boxes the leases serve could not be read: %s: %s"
                    % (type(bind_exc).__name__, str(bind_exc)[:160])
                )
        report = wl_worktrees.report_lines(got)
        held_by_arm = wl_worktrees.armed_lines(got)
        revived = revive_line(root)
    except Exception as exc:
        text = M.N_WORKTREE_REPORT % ("  the survey raised %s: %s" % (type(exc).__name__, exc))
        outq_add(worklist, session_id, state_doc, "worktree-orphan", text, 3)
        return
    state_doc["worktrees"] = got["cache"]
    # Every note of this check rides ONE queue entry: `outq_add` keeps one entry per key, so a second call under "worktree-orphan" replaced the first (a hold or batching note was lost to the orphan report of the same stop).
    notes = [revived] if revived else []
    if got["unlanded"] and vm_check_running():
        # Landing a CLI or renet commit while an unpinned vm:check runs changes the tree it rebuilds from on every rdc call (a run of 2026-11-06 failed V1.1 that way), so the lease waits for the run: reported, not blocked. A pinned run builds from the kept clone, so vm_check_running reads False and the landing goes ahead.
        notes.append(M.N_WORKTREE_VMCHECK % wl_worktrees.unlanded_lines(got, session_id[:8]))
    elif got["unlanded"] and land_running(root):
        # The landing the block would order is already running in this checkout (worklist #4dba6a8d: a `--batch-all` run of 37 leases was re-ordered on every stop): reported, not blocked.
        notes.append(
            M.N_WORKTREE_LANDING
            % _lease_rows_only(wl_worktrees.unlanded_lines(got, session_id[:8]))
        )
    elif got["unlanded"] and release_local_running(root):
        # Any running release:local of this checkout (`release_local_running` matches the module, so a --branch-release run counts too) ships HEAD, and refuses unless HEAD is the pushed tip (the pushed branch head for --branch-release) with receipts on HEAD^{tree}: landing now makes the release refuse. The lease waits for it: reported, not blocked.
        notes.append(M.N_WORKTREE_RELEASE % wl_worktrees.unlanded_lines(got, session_id[:8]))
    elif got["unlanded"] and drill_running(root):
        # A drill of this checkout reads its tree on each call (R20261117.6): landing now changes what it proves. The lease waits for it: reported, not blocked.
        notes.append(M.N_WORKTREE_DRILL % wl_worktrees.unlanded_lines(got, session_id[:8]))
    elif got["unlanded"] and (
        staged := staged_index_paths(root) or dirty_overlap(root, got["unlanded"])
    ):
        # `worktree land` refuses on a staged index, and its cherry-pick refuses a pick whose files carry unstaged edits (`dirty_overlap`); either set of paths may be another agent's (unstaging or reverting them is not the lead's call), so the lease waits for the index to clear and the overlapping edits to be committed or cleared: reported, not blocked.
        notes.append(
            M.N_WORKTREE_STAGED
            % (
                len(staged),
                ", ".join(staged[:5]),
                wl_worktrees.unlanded_lines(got, session_id[:8]),
            )
        )
    elif got["unlanded"] and green_receipt_on_unpushed_head(root):
        # A passing ci:quick receipt for HEAD's tree (read through its advances), not yet pushed: landing now changes that tree and voids the receipt the push needs, another full run. The lease waits for the push: reported, not blocked.
        notes.append(M.N_WORKTREE_RECEIPT % wl_worktrees.unlanded_lines(got, session_id[:8]))
    elif got["unlanded"]:
        # The big-batch trigger (operator ruling #f1b9a29d): a live writer holds its lease (`held`), so the held count is the session's live writers. Below the trigger one advisory line; at it ONE `land --queue` line for every row, which the drainer lands in batches of at most 12 (operator ruling ASKED:2026-12-09T13:53Z: a hand `--batch-all` of every row ran batches of 10 to 69 leases at 25 to 106 minutes each, and beside a live drainer voided its readings).
        due, why = land_batch_due(got["unlanded"], time.time(), len(got.get("held") or ()))
        if due:
            vadd(
                "worktree-unlanded",
                False,
                M.V_WORKTREE_UNLANDED
                % (len(got["unlanded"]), wl_worktrees.unlanded_lines(got, session_id[:8]))
                + "\n"
                + M.V_WORKTREE_BATCH_DUE % why
                + _lease_rebase_text(root, session_id, merged),
                subject=[row["id"] for row in got["unlanded"]],
            )
        else:
            notes.append(
                M.N_WORKTREE_BATCH_WAIT
                % (
                    len(got["unlanded"]),
                    ", ".join(row["id"] for row in got["unlanded"]),
                    why,
                    LAND_BATCH_LEASES,
                    LAND_BATCH_WAIT_SECONDS // 60,
                )
            )
    if got.get("areas") and background_wait:
        # Live 2026-12-11T09:05Z (session d778be9d): two area-deferred leases kept a background wait blocking stop after stop, because WORKTREE_KEEPS keeps this key under every profile. Their commits sit in the land queue's deferral log, not lost, and they land with the area's repair batch.
        notes.append(
            M.N_WORKTREE_AREA_WAIT
            % __import__("wl_landqueue").area_lines(got["areas"], session_id[:8])
        )
    elif got.get("areas"):
        vadd(
            "worktree-unlanded",
            False,
            __import__("wl_landqueue").area_lines(got["areas"], session_id[:8]),
            subject=["area:" + lease_id for lease_id, _a, _g in got["areas"]],
        )
    if got.get("hand"):
        vadd(
            "worktree-unlanded",
            False,
            __import__("wl_landqueue").hand_lines(got["hand"], session_id[:8]),
            subject=["hand:" + lease_id for lease_id, _p in got["hand"]],
        )
    if held_by_arm:
        notes.append(M.N_WORKTREE_ARMED % held_by_arm)
    if report:
        notes.append(M.N_WORKTREE_REPORT % report)
    # A lease with unlanded commits that no queue entry, deferral, hold or armed action accounts for (worklist #1b832137): named here, and a failing check says so instead of staying silent.
    try:
        import wl_landqueue

        dropped = wl_landqueue.check_at(got, root)
        if dropped:
            notes.append(wl_landqueue.lines(dropped, session_id[:8]))
    except Exception as exc:
        notes.append(
            "land queue: the dropped-lease check raised %s: %s" % (type(exc).__name__, exc)
        )
    # A lease the land queue set aside for the checkout's uncommitted work (worklist #b3428729): the batch deferred it with its dirty paths and nothing told the lead. This is the Stop path, so only the master session reads it, and only for its own survey's leases; it blocks under `worktree-unlanded` like any other finished lease left unlanded.
    try:
        import wl_landqueue

        # No unlanded row, no queue to read: `common_dir` raises where `.git` does not resolve, and asking it first queued a "deferral check raised" advisory on every such stop (test_wl_core_blocking.py::test_09, 2026-12-07).
        common = (
            wl_landqueue._land_queue().common_dir(pathlib.Path(root))
            if got.get("unlanded")
            else None
        )
        dirt = (
            wl_landqueue.check_dirt(got, common, items=fold.items, session_id=session_id)
            if common
            else []
        )
        if dirt:
            vadd(
                "worktree-unlanded",
                False,
                wl_landqueue.dirt_lines(dirt, session_id[:8]),
                subject=["dirt:" + lease_id for lease_id, _paths in dirt],
            )
        # A hold younger than DIRT_HOLD_SECONDS, or one an open `[?]` deferral of this session names (the operator is being asked), blocks nothing and is named as advice, with its age and the command (`check_dirt` returns none of them).
        young = (
            wl_landqueue.check_dirt_advice(got, common, items=fold.items, session_id=session_id)
            if common
            else []
        )
        if young:
            notes.append(
                wl_landqueue.dirt_advice_lines(
                    young,
                    session_id[:8],
                    asked=bool(wl_landqueue.asked_about(young, fold.items, session_id)),
                )
            )
    except Exception as exc:
        notes.append(
            "land queue: the uncommitted-work deferral check raised %s: %s"
            % (type(exc).__name__, exc)
        )
    # Every lease of this session the land queue set aside, grouped by what blocks it with the step that moves it (PLAN-land-queue-speed.md LS3). It is read whether or not a batch runs: the land_running branch above only reports, and a batch runs most of the day. A lease a live writer holds is left out; a group other than "waits on another lease" blocks once its oldest deferral passes SETASIDE_BLOCK_SECONDS, advice before.
    try:
        import wl_landqueue

        if got.get("unlanded") or got.get("areas") or got.get("queued") or got.get("hand"):
            setaside, setaside_age = wl_landqueue.check_setaside(
                wl_landqueue._land_queue().common_dir(pathlib.Path(root)),
                session_id[:8],
                skip=set(got.get("held") or ()),
            )
            if setaside and setaside_age >= wl_landqueue.SETASIDE_BLOCK_SECONDS:
                vadd("worktree-unlanded", False, setaside, subject=["set-aside"])
            elif setaside:
                notes.append(setaside)
    except Exception as exc:
        notes.append("land queue: the set-aside order raised %s: %s" % (type(exc).__name__, exc))
    # A lease the land queue deferred for staged changes (worklist a43284ad: 28 leases sat for hours on plan records a tick verb had staged, while the staged-index branch above only reported). Blocks under `worktree-unlanded` with the staged paths, who staged them and the ready commit.
    try:
        import wl_landqueue

        # The same guard as the uncommitted-work check above: with no unlanded row there is no queue to read, and `common_dir` raises where `.git` does not resolve.
        staged_found = (
            wl_landqueue.check_staged(
                got, wl_landqueue._land_queue().common_dir(pathlib.Path(root))
            )
            if got.get("unlanded")
            else []
        )
        staged_text = wl_landqueue.staged_report(staged_found, root, session_id[:8])
        if staged_text:
            vadd(
                "worktree-unlanded",
                False,
                staged_text,
                subject=["staged:" + lease_id for lease_id, _dirs in staged_found],
            )
    except Exception as exc:
        notes.append(
            "land queue: the staged-changes deferral check raised %s: %s"
            % (type(exc).__name__, exc)
        )
    if notes:
        outq_add(worklist, session_id, state_doc, "worktree-orphan", "\n\n".join(notes), 3)


def _lease_rebase_text(root, session_id, merged):
    """RB2 (PLAN-two-track-merge-dev): after the PR merged, the rebase recipe for each of this session's unlanded leases that reads behind origin/main; "" otherwise. Only then is the lease's base fetched, so an open PR costs no network call. Never raises: a reader failure leaves the unlanded block as it was."""
    if not merged:
        return ""
    try:
        import wl_rebase
        import wl_worktrees

        verdicts = wl_rebase.lease_verdicts(wl_worktrees.read_world(root), session_id[:8], "main")
        return wl_rebase.behind_block(verdicts, True)
    except Exception as exc:
        note_read_failure("landing-behind", exc)
        return ""


def _renet_tests_report(worklist, session_id, state_doc):
    """Advise the renet test command when renet Go code changed and no receipt covers it (PLAN-renet-change-test-triggers M4). NEVER blocks and never raises."""
    with contextlib.suppress(Exception):
        import wl_renettests

        text = wl_renettests.advisory(C.project_root(C.project_start()))
        if text:
            outq_add(worklist, session_id, state_doc, "renet-tests", text, 3)


def _resprofile_report(worklist, session_id, state_doc):
    """Report-only structural findings from the previous CI run's captures, and the tier-0 -> tier-1 fold. NEVER blocks: the judge gates an exit so "cannot decide" must not be an escape, but this describes how work was done, so "we did not measure" must never become "the stop is refused". Every failure is swallowed; the off switch is
    WORKLIST_PROFILE=off. See agent/plans/PLAN-shell-resource-profiling.md section 3."""
    if os.environ.get("WORKLIST_PROFILE") == "off":
        return
    with contextlib.suppress(Exception):
        import wl_resprofile

        wl_resprofile.fold()
    with contextlib.suppress(Exception):
        import wl_profile

        root = C.project_root(C.project_start())
        cdir = pathlib.Path(root) / ".ci" / "cache" / "profiles.prev"
        if not cdir.is_dir():
            return
        caps = [c for c in (wl_profile.load_capture(x) for x in sorted(cdir.glob("*.jsonl"))) if c]
        j = sum(c.judgeable for c in caps)
        if not caps or j < 0.5 * len(caps):
            return  # unjudgeable is silence, never a verdict
        findings = wl_profile.derive(caps)
        if not findings:
            return
        lines = ["%s  %s" % (f["class"], f["why"]) for f in findings[:8]]
        outq_add(
            worklist,
            session_id,
            state_doc,
            "resprofile",
            "RESOURCE PROFILE (report-only, %d judgeable capture(s) from the last `npm run ci`):\n  "
            % j
            + "\n  ".join(lines)
            + "\n  Verdicts live in check:ci-resprofile; nothing here blocks.",
            3,
        )


# The STATE.md verdicts that, inside the late context band, make compaction due: the recovery document is not current (wl_floor.FLOOR_WHEN_COMPACTING, and the stand-down profiles' compaction keys).
_COMPACTION_ASTATES = (
    "missing",
    "thin",
    "bloated",
    "aimless",
    "stale",
    "waitled",
    "unfocused",
    "unarmed",
    "no-dir",
)


def _ctx_late_band(session_id):
    """True when this session's context sits in the LATE band (~2% before auto-compact, ctx_budget.BANDS).

    The cap-saturated wait keeps the STATE.md demand only then: the recovery document must be current before the context is summarised. Unknown (no context module, as in an LKG snapshot, or no band state yet) is False; the PreCompact snapshot covers that case.
    """
    try:
        import wl_retro

        cb = wl_retro.ctx()
        band = int(cb.load_state(session_id).get("band", -1))
        names = [b[0] for b in cb.BANDS]
        return band >= names.index("late")
    except Exception as exc:
        note_read_failure("retro-late-band", exc)
        return False


# The heading /r-wisdom writes into STATE.md: one line per delegated thread (agent id, item id). Its presence in a document rewritten past ctx_budget.WISDOM_FRACTION is what clears `wisdom-due`.
WISDOM_HEADING_RE = re.compile(r"^## Delegated\b", re.MULTILINE)


def _delegated_digest(text):
    """A digest of STATE.md's `## Delegated` section (heading to the next `## ` heading), or "" when it has none."""
    m = WISDOM_HEADING_RE.search(text)
    if not m:
        return ""
    rest = text[m.end() :]
    nxt = re.search(r"^## ", rest, re.MULTILINE)
    body = rest[: nxt.start()] if nxt else rest
    return hashlib.sha1(body.strip().encode("utf-8")).hexdigest()[:16]


def wisdom_due(root, session_id, state_doc, now=None):
    """The `wisdom-due` text when this context has crossed ctx_budget.WISDOM_FRACTION and STATE.md carries no `## Delegated` section written for THIS context; "" otherwise, and on any failure (the hook's fail-open rule, as `_ctx_late_band` above).

    A section counts when its text is not the one that cleared an earlier epoch (`state_doc["wisdom"]["prev"]`, so a section carried over by a later rewrite never clears a new context) and either differs from the text present at the epoch's first crossing stop, or band-notice saw STATE.md written at or past the fraction (`state_written_usage`, so a /r-wisdom run before the first stop past the line counts).
    """
    try:
        import wl_retro

        cb = wl_retro.ctx()
        st = cb.load_state(session_id)
        frac = cb.used_fraction(st)
        if frac is None or frac < cb.WISDOM_FRACTION:
            return ""
        epoch = int(st.get("epoch") or 0)
        doc = cb.state_md_path(root, session_id)
        digest = _delegated_digest(doc.read_text(encoding="utf-8")) if doc.is_file() else ""
        mark = state_doc.get("wisdom")
        if not isinstance(mark, dict) or mark.get("epoch") != epoch:
            prev = (mark.get("cleared") or mark.get("prev") or "") if isinstance(mark, dict) else ""
            mark = {
                "epoch": epoch,
                "at": time.time() if now is None else now,
                "seen": digest,
                "prev": prev,
            }
            state_doc["wisdom"] = mark
        threshold = float(st.get("threshold") or 0)
        written = float(st.get("state_written_usage") or 0)
        if (
            digest
            and digest != mark.get("prev")
            and (
                digest != mark.get("seen")
                or (threshold and written >= threshold * cb.WISDOM_FRACTION)
            )
        ):
            mark["cleared"] = digest
            return ""
        usage = float(st.get("usage") or 0)
        return M.V_WISDOM_DUE % {
            "pct": int(frac * 100),
            "usage": cb.fmt(usage),
            "threshold": cb.fmt(threshold),
            "epoch": epoch,
            "me8": cb.session_slug(session_id),
            "late": cb.fmt(threshold * (1 - cb.BANDS[-1][1])),
        }
    except Exception as exc:
        note_read_failure("wisdom-due", exc)
        return ""


def loop_governs(state):
    """True when the PR loop scopes this stop (agent/plans/PLAN-stop-hook-one-plan-scope.md Design 4): any loop state but `off-loop` that has something to work, a PR plan set, a queue head or a next plan. A checkout with neither a PR plan nor anything in agent/plans/QUEUE.md has no loop to scope or continue (on main after the last queued plan merged, or a project that never queued one), so it keeps the full battery."""
    if state is None or state.kind == wl_prscope.OFF_LOOP:
        return False
    # The landing tree reads no queue, so after its PR merged it holds none of the three; the release watch and a hotfix are its next steps (agent/plans/PLAN-simple-two-tree-loop.md D1), named by `landing_next_text` on or off the loop.
    if state.kind == wl_prscope.MERGED and getattr(state, "role", "") == wl_prscope.LANDING:
        return True
    return bool(state.plans or state.queue_head or state.next_plan)


def _base(rel):
    return str(rel).rsplit("/", 1)[-1]


def pr_scope_line(state, root, me8, queued_n, stood):
    """The one queued line (M.N_PR_SCOPE): who the loop is working, how many items and other plans are queued, the next plan, the checks this stop stood down (`stood`, {base: stops parked}), and where the full list is."""
    if state.plans:
        # The PR's own plan leads even when a prerequisite is worked first: the line says what the PR is.
        own = [p for p in state.plans if p not in state.prereqs]
        lead = own[0] if own else state.plans[0]
        rest = [
            "%s, a prerequisite" % _base(p) if p in state.prereqs else _base(p)
            for p in state.plans
            if p != lead
        ]
        named = _base(lead) + (" (+ %s)" % "; ".join(rest) if rest else "")
    else:
        named = "the queue head"
    who = {
        wl_prscope.LIVE: M.PR_SCOPE_WHO_LIVE,
        wl_prscope.UNREADABLE: M.PR_SCOPE_WHO_UNREADABLE,
        wl_prscope.NO_PR: M.PR_SCOPE_WHO_NO_PR,
        wl_prscope.MERGED: M.PR_SCOPE_WHO_MERGED,
        wl_prscope.ON_MAIN: M.PR_SCOPE_WHO_ON_MAIN,
    }.get(state.kind, M.PR_SCOPE_WHO_ON_MAIN) % {
        "pr": state.pr,
        "branch": state.branch,
        "plans": named,
    }
    fields = {
        "who": who,
        "items": int(queued_n),
        "plans": wl_backlog.other_plans(root, state.plans),
        "next": _base(state.next_plan) if state.next_plan else M.PR_SCOPE_NO_NEXT,
        "stood": M.PR_SCOPE_STOOD % wl_standdown.parked_line(stood, 6) if stood else "",
        "me": me8,
    }
    return M.N_PR_SCOPE % fields


def ci_arming(root, session_id, state):
    """(ref, owned) for the PR reads: the explicit WORKLIST_PUBLISH_REF override, else the `live` loop state's branch (agent/plans/PLAN-stop-hook-one-plan-scope.md Design 4). `owned` is True for the live branch only when the PR's own plan names this session as Owner."""
    env_ref = os.environ.get("WORKLIST_PUBLISH_REF", "")
    if env_ref:
        return env_ref, False
    if state is None or state.kind != wl_prscope.LIVE or not state.branch:
        return None, False
    # The PR's own plans (the merge gate's set less its prerequisites), never a Promoted plan the PR does not name.
    pr_set = tuple(getattr(state, "pr_plans", state.plans))
    own = [p for p in pr_set if p not in state.prereqs]
    owned = any(C.owned_by_me(plan_owner(root, rel), session_id) for rel in own)
    return state.branch, owned


def _first_box_text(root, rel):
    got = wl_planenforce.first_box(root, rel)
    return "%s  %s" % (got[0], got[1][:120]) if got else M.LOOP_NEXT_NO_BOX


def _judge_receipt_run():
    """The judge's `receipt_run` (agent/plans/PLAN-stop-hook-retro-20261110.md R20261110.3): "vm:check" while an unpinned vm:check run holds the fleet lock, else None. The same reading that holds the unlanded-lease block; a failed read is None. A ci:quick run never holds, and neither does a pinned vm:check (`--commit`, PLAN-push-decoupling.md R7): each judges a kept clone, not this checkout."""
    try:
        if vm_check_running():
            return "vm:check"
    except Exception as exc:
        note_read_failure("judge-receipt-run", exc)
    return None


# A worker id that names no agent: the queue placeholder and the lead itself (wl_leasehelp.LEAD_WORKER).
_PSEUDO_WORKERS = frozenset({"queue", wl_leasehelp.LEAD_WORKER})


def _away_since(transcript_path):
    """The `since` stamp of the operator's away flag while it stands (wl_away.away), else None; a reader that raises is recorded (`judge-away`) and reads as present."""
    try:
        doc = wl_away.away(transcript_path or "")
    except Exception as exc:
        note_read_failure("judge-away", exc)
        return None
    return str(doc.get("since") or "away") if doc else None


def _judge_facts(
    me8,
    recs,
    task_ids,
    root,
    reports=None,
    read_only=None,
    store_rows=(),
    store_changes=(),
    store_first=False,
    worktrees=None,
    by_id=None,
    hold=None,
    prior_blocked_ask=None,
    away=None,
    live_ids=None,
    land_entries=None,
):
    """The judge's `facts` (agent/plans/PLAN-stop-hook-retro-20261110.md R20261110.4, .5; agent/plans/PLAN-stop-hook-store-status.md J1, D5): what the checklist asked the model to find by reading, measured here. Nothing here reads the message: the store is the status channel, so no fact asks the message to repeat an id.

    tracked       the ids of `recs` (the remaining items' records) and `task_ids` (the harness tasks); `settle_status_demand` reads them as the open items an order may name.
    freshness     the store status verdict (`store_rows`, wl_storestatus.freshness): {"counts": {class: n}, "open": n, "stale": [(id, age, why)]}, the stale and orphaned rows in the order the table shows them.
    changes       {"first": bool, "rows": [(id, kind, detail)], "more": n}: the change rows since the last stop (`store_changes`, wl_storestatus.changes) cut at wl_storestatus.CHANGES_CAP; `first` when no snapshot existed (`store_first`).
    wake_until    the fire time (epoch) of this session's wake timer, only while its lock names a live wl_wake process (wl_wake.read_lock, is_waker_pid).
    item_workers  {item id: [{id, current, type, kind, title}]}: every worker each item was leased to (the store's `lease_workers`, then `worker`), with the agent type and title of its newest report-index row (`reports`, wl_report.read_index) and `kind` "Plan", "read-only" or "writer" by type (`read_only`, wl_roster.read_only_types); the queue and lead placeholders are left out.
    finished_in_lease  {item id: [{lease, worker, current, commits, dirty, hold}]} (agent/plans/PLAN-stop-hook-retro-20261117.md R20261117.2, D3): each worker of the item whose lease tree `agent-<worker>` sits in the unlanded-lease survey cache, and each `./run.sh worktree lease` id (`<me8>-<n>`) the item's text names that sits there (credited to its current worker) (`worktrees`, state_doc["worktrees"], which worktree_check rewrote earlier in this stop) with unlanded commits. The survey caches only finished leases (a held tree is skipped before its entry is written), so the work is committed and waits only to land. `commits` is {repo: [sha]}; `hold` is what keeps the landing waiting right now (`_lease_hold`), None when nothing does. `hold` is read once and only when some item has such a lease; a caller may pass it.
    box_tokens    {item id: [token]}: the box tokens (`W2.6`) each remaining item's base text names; `wl_judge.settle_finished_reraise` (R20261117.3) matches an order against them.
    plan_refs     {item id: [plan slug]}: the plans each remaining item's base text names; a box token names the item only when the order names no other plan (review 5be72e80.1).
    away          the stamp (`since`) of the operator's away flag while it stands (`away`, wl_away.away), else None; `parked` is {item id: has DEFAULT} for every `[?]` among the remaining records. `wl_judge.settle_away_ask` (R20261125.5) reads both.
    prior_blocked_ask  the signature of the previous stop's continue that named only blocked items (`prior_blocked_ask`), or None.
    staffing      {item id: {status, worker, verified, latest, landing}} (wl_judge.staffing): who holds each remaining item now, its current lease read against `live_ids` (this stop's live worker set, wl_liveness.live_worker_ids; None says liveness was not measured) whatever the worker's type, with its LATEST note and the sha that note names as waiting on its landing. On 2026-12-05 a live background shell's lease read as "no worker" four stops in a row. A `worker:land:<lease>` item is read against the land queue instead (`land_entries`, `wl_landqueue.live_entries_at(root)`, read here only when some remaining item carries such a worker and the caller passed none): its lease in a pending or running entry is staffed by that entry, named by number (finding #01255fc2, 2026-12-11: the judge twice ordered an item staffed whose fix sat in land entry 1474).
    root          `root` as a string; wl_judge.run_judge reads the gate registry under it for GATES NAMED.
    blocked       {item id: [{blocker, state, text, note}]} (R20261117.2): each still-open BLOCKED_BY blocker of a remaining item, `[>]` included (wl_leasehelp.waiting_on over `by_id`, every folded record; the remaining records alone when None), with the blocker's state and brief text and the note that introduced the token (`blocked_note`, "" while the fold does not keep it).
    """
    tracked = [str(r.get("id")) for r in recs if r.get("id")] + [str(t) for t in task_ids]
    counts: dict[str, int] = {}
    for row in store_rows or ():
        counts[row["cls"]] = counts.get(row["cls"], 0) + 1
    freshness = {
        "counts": counts,
        "open": len(store_rows or ()),
        "stale": [
            (r["id"], int(r.get("age") or 0), str(r.get("why") or r["cls"]))
            for r in store_rows or ()
            if r["cls"] in wl_storestatus.BLOCKING_CLASSES
        ],
    }
    change_rows = list(store_changes or ())
    changes = {
        "first": bool(store_first),
        "rows": [
            (str(r["id"]), str(r["kind"]), str(r.get("detail") or ""))
            for r in change_rows[: wl_storestatus.CHANGES_CAP]
        ],
        "more": max(0, len(change_rows) - wl_storestatus.CHANGES_CAP),
    }
    wake_until = None
    with contextlib.suppress(Exception):
        lock = wl_wake.read_lock(me8)
        if lock and wl_wake.is_waker_pid(lock.get("pid")):
            wake_until = float(lock.get("until"))
    if reports is None:
        try:
            reports = wl_report.read_index(wl_report.store_root(root))
        except Exception as exc:
            note_read_failure("report-index", exc)
            reports = []
    by_short: dict[str, dict] = {}
    for row in reports or ():
        rid = str(row.get("id") or "")
        by_short[rid.rsplit("-", 1)[0] if re.search(r"-\d+$", rid) else rid] = row
    if read_only is None:
        read_only = wl_roster.read_only_types(root)
    workers: dict[str, list] = {}
    for rec in recs:
        cur = str(rec.get("worker") or "") if rec.get("state") == ">" else ""
        rows = []
        for wid in _item_worker_ids(rec):
            row = by_short.get(wl_report.short_id(wid)) or {}
            atype = str(row.get("type") or row.get("agent") or "")
            kind = ""
            if atype:
                kind = (
                    "Plan" if atype == "Plan" else "read-only" if atype in read_only else "writer"
                )
            rows.append(
                {
                    "id": wid,
                    "current": wid == cur,
                    "type": atype,
                    "kind": kind,
                    "title": str(row.get("title") or ""),
                }
            )
        if rows:
            workers[str(rec.get("id"))] = rows
    return {
        "tracked": tracked,
        "freshness": freshness,
        "changes": changes,
        "wake_until": wake_until,
        "item_workers": workers,
        "staffing": wl_judge.staffing(
            recs,
            live_ids,
            land_entries
            if land_entries is not None
            else __import__("wl_landqueue").live_entries_at(root)
            if any(
                wl_leasehelp.is_land_worker(r.get("worker")) for r in recs if r.get("state") == ">"
            )
            else None,
            retired=_never_held(root),
            held=_until_held(root),
        ),
        "root": str(root),
        "finished_in_lease": _finished_in_lease(recs, worktrees, root, hold),
        "blocked": _blocked_facts(recs, by_id),
        "plan_refs": {
            str(r.get("id")): wl_judge.plan_refs(r.get("basetext") or r.get("text"))
            for r in recs
            if r.get("id")
        },
        "box_tokens": {
            str(r.get("id")): wl_judge.box_tokens(r.get("basetext") or r.get("text"))
            for r in recs
            if r.get("id")
        },
        "prior_blocked_ask": prior_blocked_ask,
        "away": str(away) if away else None,
        "parked": {
            str(r.get("id")): bool(C.DEFAULT_TOKEN.search(str(r.get("text") or "")))
            for r in recs
            if r.get("state") == "?" and r.get("id")
        },
    }


# The lease tree a worker's writer commits in: `./run.sh worktree lease` names it after the agent id (.ci/rediacc_ci/dev/worktree_lease.py), and the survey cache is keyed on that name.
LEASE_PREFIX = "agent-"
# A `./run.sh worktree lease` id: the session prefix and the lease number (`d778be9d-606`).
_LEASE_ID = re.compile(r"(?<![\w-])([0-9a-f]{8}-\d+)(?![\w-])")


def _item_worker_ids(rec):
    """Every worker `rec` was leased to, first-lease order, the current `[>]` worker last when the history lacks it; placeholders and empty ids left out."""
    ids = list(rec.get("lease_workers") or ())
    cur = str(rec.get("worker") or "") if rec.get("state") == ">" else ""
    if cur and cur not in ids:
        ids.append(cur)
    return [str(w) for w in ids if w and w not in _PSEUDO_WORKERS]


def _lease_hold(root):
    """What keeps a finished lease from landing right now, in worktree_check's order: "vm:check", "release:local", "a drill", "a staged index", "a green ci:quick receipt awaiting its push", else None. A reader that raises is recorded (`judge-lease-hold`) and named as "unknown (the hold reading failed)", never as no hold."""
    try:
        if vm_check_running():
            return "vm:check"
        if release_local_running(root):
            return "release:local"
        if drill_running(root):
            return "a drill"
        if staged_index_paths(root):
            return "a staged index"
        if green_receipt_on_unpushed_head(root):
            return "a green ci:quick receipt awaiting its push"
    except Exception as exc:
        note_read_failure("judge-lease-hold", exc)
        return "unknown (the hold reading failed)"
    return None


def _finished_in_lease(recs, worktrees, root, hold=None):
    """`finished_in_lease` of `_judge_facts`. A cache that is not a dict, or a lease entry in it that is not a dict, is recorded (`judge-worktrees`) and reads as no lease."""
    if worktrees is None:
        return {}
    if not isinstance(worktrees, dict):
        note_read_failure(
            "judge-worktrees", TypeError("worktree cache is %s" % type(worktrees).__name__)
        )
        return {}
    out: dict[str, list] = {}
    for rec in recs:
        cur = str(rec.get("worker") or "") if rec.get("state") == ">" else ""
        rows = []
        pairs = [(wid, LEASE_PREFIX + wid) for wid in _item_worker_ids(rec)]
        # A `./run.sh worktree lease` tree is keyed by its lease id (`d778be9d-606`), never `agent-<worker>`: the item names it in its text (a report fold's `leases=<id>`, a lead's note), so each named id that is a cache key joins too, credited to the item's current worker.
        # Only an item leased right now: an open item whose text merely names a finished or discarded lease is not waiting on it (review cfcfa2a3.2).
        if cur:
            pairs += [
                (cur, lease)
                for lease in dict.fromkeys(_LEASE_ID.findall(str(rec.get("text") or "")))
                if lease in worktrees
            ]
        for wid, lease in pairs:
            entry = worktrees.get(lease)
            if entry is None:
                continue
            if not isinstance(entry, dict):
                note_read_failure(
                    "judge-worktrees",
                    TypeError("worktree cache entry %s is %s" % (lease, type(entry).__name__)),
                )
                continue
            commits = {
                str(repo): [str(sha) for sha in shas]
                for repo, shas in (entry.get("commits") or {}).items()
                if shas
            }
            if not commits:
                continue
            rows.append(
                {
                    "lease": lease,
                    "worker": wid,
                    "current": wid == cur,
                    "commits": commits,
                    "dirty": int(entry.get("dirty") or 0),
                }
            )
        if rows:
            out[str(rec.get("id"))] = rows
    if out:
        held = _lease_hold(root) if hold is None else hold
        for rows in out.values():
            for row in rows:
                row["hold"] = held
    return out


def _blocked_facts(recs, by_id=None):
    """`blocked` of `_judge_facts`."""
    if by_id is None:
        by_id = {str(r.get("id")): r for r in recs if r.get("id")}
    out: dict[str, list] = {}
    for rec in recs:
        rows = []
        for rid in wl_leasehelp.waiting_on(rec, by_id):
            blocker = by_id.get(rid) or {}
            rows.append(
                {
                    "blocker": rid,
                    "state": str(blocker.get("state") or ""),
                    "text": S.brief_text(blocker, cap=120) if blocker else "",
                    "note": str(rec.get("blocked_note") or ""),
                }
            )
        if rows:
            out[str(rec.get("id"))] = rows
    return out


def _remaining_recs(fold, session_id, open_items, deferred_recs, in_flight_recs):
    """The records behind the judge's remaining lines: the open items (matched by their display line, which `classify_items` may extend with a suffix), then the deferred and in-flight records it returned."""
    shown = list(open_items)
    out = []
    for rec in getattr(fold, "items", None) or ():
        if rec.get("state") not in (" ", ">") or not C.owned_by_me(rec.get("owner"), session_id):
            continue
        disp = S.brief_line(rec)
        if any(line == disp or line.startswith(disp + " ") for line in shown):
            out.append(rec)
    seen = {id(r) for r in out}
    return out + [r for r in (*deferred_recs, *in_flight_recs) if id(r) not in seen]


def loop_next_text(state, root, state_doc, pr_finish_fired):
    """(text, blocking): the loop-next message for this stop, or ("", False) (agent/plans/PLAN-stop-hook-one-plan-scope.md Design 7): merged / on-main / no-pr / live with every box ticked / unreadable.
    With a landing record the landing tree never reaches here (its stop names the D1 state machine's step, `landing_next_text`), and `M.loop_next_variant` picks the development tree's arms: its draft opens with --draft, and its finish waits on an open landing PR as an advisory (agent/plans/PLAN-two-track-merge-dev.md LT15).
    Once the landing PR is merged and its release green, the development tree's arm is promote (agent/plans/PLAN-simple-two-tree-loop.md D3), blocking only while no [writer] box of the branch's plans is open. Never fires on an empty queue.
    The unreadable arm counts its stops per error signature in `state_doc["loopnext"]` and stops blocking after wl_ci.CI_MAX_BLOCKS of them (the text then rides the advisory queue); any other arm resets the count."""
    kind, branch = state.kind, state.branch
    if kind != wl_prscope.UNREADABLE:
        state_doc.pop("loopnext", None)
    stale = M.LOOP_NEXT_STALE % state.stale_promoted if state.stale_promoted else ""
    # THE TWO-TREE ARMS (agent/plans/PLAN-two-track-merge-dev.md LT15): `role` is the record's reading of the session's own tree ("" without a record), `landing_open` the landing PR's state as the development tree reads it. The landing tree never reaches here: its stop names the state machine's step (`landing_next_text`).
    role = getattr(state, "role", "") or ""
    landing_open = bool(getattr(state, "landing_open", False))
    # THE DEVELOPMENT TREE'S PROMOTE (agent/plans/PLAN-simple-two-tree-loop.md D3, box B2): once the landing PR is merged and its release is fully green, promote is the next step, in whichever loop state this branch is. It blocks only while no [writer] box of the branch's plans is open, since promote runs at a commit boundary and never under a running writer; until then it advises.
    released = int(getattr(state, "landing_released", 0) or 0)
    if role == wl_prscope.DEVELOPMENT and released > 0:
        notice = wl_stack.notify_line(own_tree(), "cd-done", pr=released)
        if not notice and wl_stack.notify_problem(own_tree()):
            note_read_failure("cd-done-message", RuntimeError(wl_stack.notify_problem(own_tree())))
        if notice:
            pending = branch_writer_boxes(root)
            if pending is None:
                return notice + DEV_PROMOTE_UNREADABLE, False
            if pending:
                return notice + DEV_PROMOTE_WAIT % ", ".join(pending), False
            return notice, True
    nxt = state.next_plan
    fields = {
        "pr": state.pr,
        "branch": branch,
        "next": nxt,
        "next_branch": state.next_branch or M.LOOP_NEXT_BRANCH_UNKNOWN,
        "stale": stale,
        "box": _first_box_text(root, nxt) if nxt else "",
        "plans": ", ".join(_base(p) for p in getattr(state, "pr_plans", state.plans)),
        "delete": "",
        "ahead": 0,
    }
    if kind == wl_prscope.MERGED:
        if not nxt:
            return "", False
        if C._git(root, "rev-parse", "--verify", "-q", "refs/remotes/origin/%s" % branch):
            fields["delete"] = M.LOOP_NEXT_DELETE % branch
        return M.loop_next_variant(role, True, landing_open, M.ARM_MERGED) % fields, True
    if kind == wl_prscope.ON_MAIN:
        return (M.V_LOOP_NEXT_ON_MAIN % fields, True) if nxt else ("", False)
    if kind == wl_prscope.NO_PR:
        ahead = C._git(root, "rev-list", "--count", "origin/main..HEAD")
        fields["ahead"] = int(ahead) if str(ahead or "").strip().isdigit() else 0
        if fields["ahead"] > 0:
            return M.loop_next_variant(role, False, landing_open, M.ARM_OPEN) % fields, True
        if not nxt:
            return "", False
        return M.V_LOOP_NEXT_NO_PR_WORK % fields, True
    if kind == wl_prscope.LIVE:
        # The finish condition is the merge gate's set, the PR's own plans and their prerequisites: a Promoted plan the PR does not name is live work, never a reason to hold the merge (operator ruling #48709b8c).
        finish = tuple(getattr(state, "pr_plans", state.plans))
        if pr_finish_fired or not finish:
            return "", False
        if any(wl_planenforce.first_box(root, rel) for rel in finish):
            return "", False
        text = M.loop_next_variant(role, False, landing_open, M.ARM_FINISH)
        # The development tree's draft while the landing PR is open: the merge is the landing tree's loop (LT5), so the wait rides the advisory queue and never blocks.
        return text % fields, text is not M.V_LOOP_NEXT_MERGE_WAIT
    if kind == wl_prscope.UNREADABLE:
        sig = hashlib.sha1(str(state.reason).encode("utf-8", "replace")).hexdigest()[:12]
        ln = state_doc.get("loopnext") if isinstance(state_doc.get("loopnext"), dict) else {}
        n = int(ln.get("n") or 0) + 1 if ln.get("sig") == sig else 1
        state_doc["loopnext"] = {"sig": sig, "n": n}
        text = M.V_LOOP_NEXT_UNREADABLE % (
            str(state.reason)[:200],
            branch or "this checkout",
            branch or "<branch>",
            wl_ci.CI_MAX_BLOCKS,
        )
        return text, n <= wl_ci.CI_MAX_BLOCKS
    return "", False


# The development tree's promote while a [writer] box of its branch's plans is still open: the notice rides the advisory queue until the writers finish.
DEV_PROMOTE_WAIT = (
    "\nNot yet: [writer] box(es) of this branch's plans are still open (%s). Promote at the commit "
    "boundary after the last one is ticked; ./run.sh worktree landing --promote refuses earlier."
)
# The branch's commits could not be read, so whether a [writer] box is open is unknown: advise, never block, and never read it as "none open".
DEV_PROMOTE_UNREADABLE = (
    "\nNot yet checked: the log of this branch's commits could not be read, so whether a [writer] box of this branch's "
    "plans is still open is unknown. Re-run it, then promote at the commit boundary."
)
PLAN_BOX_TRAILER = re.compile(r"(PLAN-[A-Za-z0-9._-]+?\.md)#[0-9a-f]{8}")
OPEN_WRITER_BOX = re.compile(r"^\s*- \[ \] (\S+) \[writer\]")


def branch_writer_boxes(root):
    """The open `[writer]` boxes (`PLAN-x.md:B3`) of every plan the `Plan-Box:` trailers of this branch's commits ahead of origin/main name, the code-complete premise of promote (agent/plans/PLAN-simple-two-tree-loop.md D3), or None when the log read itself failed (an unreadable branch is not an empty one: review 69e02bd5.3). A plan file that cannot be read is skipped."""
    try:
        done = subprocess.run(
            [
                "git",
                "-C",
                str(root),
                "log",
                "--format=%(trailers:key=Plan-Box,valueonly)",
                "origin/main..HEAD",
            ],
            capture_output=True,
            text=True,
            timeout=20,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if done.returncode != 0:
        return None
    log = done.stdout
    out: list[str] = []
    for name in sorted(set(PLAN_BOX_TRAILER.findall(str(log)))):
        try:
            text = (pathlib.Path(root) / "agent" / "plans" / name).read_text(encoding="utf-8")
        except OSError:
            continue
        out.extend(
            "%s:%s" % (name, m.group(1)) for m in map(OPEN_WRITER_BOX.match, text.splitlines()) if m
        )
    return out


def ci_verdict(cistate, cidetail):
    """The landing PR head's CI as the state machine reads it (wl_prscope.CI_GREEN / CI_RED / CI_PENDING), from this stop's own `wl_ci.ci_trouble` answer: `ok` is CI Complete SUCCESS, a blocking failure (`trouble`, `fixing`, `watched`, `cancelled`) is red, a soft or carried red is green only when `wl_ci.ci_gate` reads CI Complete green, and anything else is pending."""
    if cistate == "ok":
        return wl_prscope.CI_GREEN
    if cistate in ("trouble", "fixing", "watched", "cancelled"):
        return wl_prscope.CI_RED
    if cistate in ("soft", "carried") and isinstance(cidetail, dict):
        info = cidetail.get("info")
        with contextlib.suppress(Exception):
            if isinstance(info, dict) and wl_ci.ci_gate(info)["verdict"] == "green":
                return wl_prscope.CI_GREEN
    return wl_prscope.CI_PENDING


# The keys whose findings hold the merge in L-REVIEW (D1): per-commit reviews and the PR review.
REVIEW_KEYS = frozenset({"commit-review", "commit-review-malformed", "pr-review"})


def landing_next_text(state, own, worklist, session_id, state_doc, cistate, cidetail, violations):
    """(text, blocking): the landing tree's one step for this stop (agent/plans/PLAN-simple-two-tree-loop.md D1, box B2), `wl_prscope.landing_loop` over the landing branch's PR read on the record's branch, this stop's CI verdict and its review findings. L-IDLE blocks on nothing, except once per merged sha whose release just read green: that stop blocks with the `cd-done` notice to send the development session (latched in `state_doc["landing"]`)."""
    branch = getattr(state, "landing_branch", "") or getattr(state, "branch", "")
    nodes, err = wl_ci.pr_link(own, worklist, session_id, branch)
    if err:
        return wl_prscope.LANDING_UNREADABLE % err, False
    detail = ""
    if isinstance(cidetail, dict):
        detail = ", ".join(str(r.get("name") or "?") for r in cidetail.get("hard") or [])[:200]
    step = wl_prscope.landing_loop(
        own,
        nodes,
        ci_verdict(cistate, cidetail),
        not any(str(k).split(":", 1)[0] in REVIEW_KEYS for k, _a, _t in violations),
        ci_detail=detail,
    )
    latch = state_doc.get("landing") if isinstance(state_doc.get("landing"), dict) else {}
    if step.release and step.sha and latch.get("cd_done") != step.sha:
        notice = wl_stack.notify_line(own, "cd-done", pr=step.pr, sha=step.sha)
        # The latch below is reached only once the message exists: notify_line returns "" on a failed record read, and latching then dropped the cd-done message for good (SF3).
        if not notice:
            note_read_failure(
                "cd-done-message",
                RuntimeError(
                    "%s, so it is retried next stop"
                    % (wl_stack.notify_problem(own) or "the cd-done message came back empty")
                ),
            )
            return step.text, step.blocks
        state_doc["landing"] = {"cd_done": step.sha}
        return (
            step.text
            + "\nSend the development session this message (SendMessage to its session):\n"
            + notice,
            True,
        )
    return step.text, step.blocks


# The keys whose block outranks the idle-capacity arm: bug, red-CI and hook-integrity blocks come first, so fixes do. Any `always` violation outranks it too: that tier is the hook's integrity and evidence verdicts. `pr-finish` and `loop-next` are the merge offer: a box started then would reopen the set the merge waits on.
IDLE_OUTRANKED_BY = frozenset({"ci-red", "pr-review", "commit-review", "pr-finish", "loop-next"})
# The idle-capacity arm blocks under the PR-loop profile; wl_standdown.PR_LOOP's keep-list predates it, so the keep is added here, beside the arm. The concurrency wait still parks it: with every queued item held, nothing new starts.
IDLE_KEEPS = frozenset({"idle-capacity"})
# A lost commit is not hygiene, so no stand-down profile parks this (agent/plans/PLAN-worktree-lease.md Design 7). wl_standdown is sealed, and its keep-lists predate leases, so the keep sits here as IDLE_KEEPS does.
WORKTREE_KEEPS = frozenset({"worktree-unlanded"})
# A merged landing branch the development tree still builds on (wl_stack, agent/plans/PLAN-two-track-merge-dev.md LT19) is a FLOOR key, so no stand-down profile parks it either: waiting on writers or winding a PR down does not promote. wl_standdown is sealed, so the keep sits here as WORKTREE_KEEPS does.
LANDING_KEEPS = frozenset({"landing-stack"})
# The operator reads the final message in every tree and every phase, so a message named by bare labels is refused under every stand-down profile (wl_plainwords). wl_standdown is sealed, so the keep sits here as WORKTREE_KEEPS does.
MESSAGE_KEEPS = frozenset({"plain-words"})


def stand_down_keeps(profile, key, always, compaction_due):
    """True when violation `key` still blocks under the stand-down `profile`: the keeps above, then `wl_standdown.keeps`. The one predicate the stop applies, and the one test_wl_standdown_class.py checks every effort.json key against."""
    if profile is wl_standdown.PR_LOOP and key in IDLE_KEEPS:
        return True
    if key in WORKTREE_KEEPS or key in LANDING_KEEPS or key in MESSAGE_KEEPS:
        return True
    return wl_standdown.keeps(profile, key, always, compaction_due)


def wait_keeps(profile, key, always, compaction_due, background_wait, targets_owed=False):
    """True when violation `key` still blocks on a stood-down stop: `stand_down_keeps`, widened for the background wait (`wl_roster.background_wait`) to its own check-in (`bg-report`) and to the whole FLOOR (wl_floor), so ready work with no writer and an unshaped cluster block there as at every effort level. Under the concurrency wait, `ready-unstaffed` also blocks while `targets_owed` says its order names a live target: a queued item held behind a plan's mutex says nothing about a target whose startable boxes (its hand drills among them) no runner works, and a runner edits no tracked file, so no mutex holds it.

    Why (operator order ASKED:2026-12-17T13:26Z): an idle session is reminded to run the open hand drills instead of waiting for the Stop hook A lead whose every item was leased or queued stopped while hundreds of hand-drill boxes sat with no runner.

    Why: on 2026-12-11T09:05Z the background wait of session d778be9d parked `ready-unstaffed` and four `cl-shape:` keys under the CONC_WAIT profile, which keeps CORE but not the FLOOR, while N_BG_WAIT told the lead those still blocked."""
    if background_wait and (key == "bg-report" or wl_floor.floored(key, compaction_due)):
        return True
    if targets_owed and key == "ready-unstaffed" and profile is wl_standdown.CONC_WAIT:
        return True
    return stand_down_keeps(profile, key, always, compaction_due)


def park_tree_keys(violations, parks, role, advise):
    """`violations` without the tree's parked findings (agent/plans/PLAN-two-track-merge-dev.md LT5). Each finding whose base key is in `parks` and is not `always` goes to `advise(key, text)` with wl_prscope.TREE_PARK_NOTE ahead of its text; the rest come back in order. Empty `parks` returns `violations` itself."""
    if not parks:
        return violations
    kept = []
    for key, always, text in violations:
        if not always and str(key).split(":", 1)[0] in parks:
            advise(key, "%s\n%s" % (wl_prscope.TREE_PARK_NOTE % (role, key), text))
            continue
        kept.append((key, always, text))
    return kept


GITHUB_STATUS_MODULE = "rediacc_ci.ci.github_status"


def github_status_line(session_id=""):
    """The GitHub status line for the `github-status` advisory (or this session's one-time `GITHUB RECOVERED` note), or "" when GitHub is ok, the status is unknown, or anything fails. By name when `.ci` is importable (the suite patches that object), else by file; cache-only either way (`github_status.surface`)."""
    import importlib
    import importlib.util

    try:
        gs = _sys.modules.get(GITHUB_STATUS_MODULE) or importlib.import_module(GITHUB_STATUS_MODULE)
    except ImportError:
        path = pathlib.Path(__file__).resolve().parents[3] / ".ci/rediacc_ci/ci/github_status.py"
        spec = importlib.util.spec_from_file_location("github_status", path)
        if spec is None or spec.loader is None:
            return ""
        gs = importlib.util.module_from_spec(spec)
        # Registered BEFORE it runs: a dataclass resolves its module through sys.modules while the class is built.
        _sys.modules[spec.name] = gs
        spec.loader.exec_module(gs)
    return gs.surface(session=session_id or None)


def outq_drop(state_doc, key):
    """Drop every queued entry under `key`: the state it described has moved on."""
    q = _outq(state_doc)
    q["items"] = [e for e in q["items"] if _outq_display_key(e) != key]


def name_read_failures(worklist, session_id, state_doc):
    """Queue the ONE `check-read-failed` advisory naming every reader recorded in READ_FAILURES so far (review cc68eafa.1). It runs once where the plain checks end and again in the judge segment, whose readers (`report-index`, `judge-receipt-run`) fail after the first call: the second call refreshes the same entry with the longer list. An advisory, never a block."""
    outq_add(
        worklist,
        session_id,
        state_doc,
        "check-read-failed",
        M.N_CHECK_READ_FAILED
        % (
            len(READ_FAILURES),
            "\n".join("  %s: %s" % kv for kv in sorted(READ_FAILURES.items())),
        ),
        1,
        refresh_min=30,
        on_change=False,
    )


@R.segment("setup")
def _stop_setup(ns):
    """Segment "setup" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    event = ns["event"]
    worklist = ns["worklist"]
    session_id = event.get("session_id", "")
    me8 = (session_id or "unknown")[:8]
    # One stop's read failures at a time. The import-time row (wl_ruling) is a property of the process, so it survives the reset.
    for _site in [k for k in READ_FAILURES if k != "ruling-import"]:
        del READ_FAILURES[_site]
    # One stop's advise keys at a time (the advisory digest).
    _ADVISE_LIVE.clear()
    # SESSION-SCOPED, like `.stuck-<sid8>` and `.state-<sid8>` beside it. It was a single shared `.blocks` for the whole worktree, so one peer's clean allow deleted MY judge streak and one peer's block inflated it. With ~48 addressable sessions here that is not a rare race, it is the normal case, and every decision keyed off the streak was reading someone else's work. Fixed before
    # the cadence lands because the cadence's cap is the next thing to key off block streaks, and a shared counter would make the cap fire on a stranger's behaviour.
    counter = worklist.with_suffix(".blocks-%s" % me8)
    root = C.project_root(C.project_start(event))
    # The session's own checkout: `root` of the landing tree is the main checkout (LT14), so the branch, role and PR reads below start here.
    own = own_tree(event)
    # THE SWITCHBOARD (agent/plans/QUEUE.md `## Settings`), read ONCE per stop from the event's own root, so a fixture project reads its own QUEUE.md and never the operator's: the effort level and the judge, cadence and agent hint it resolves come from here. The commit reminder is COMMIT_REMIND_MIN, fixed in code; there is no writer limit (agent/plans/PLAN-unlimited-writers.md).
    # The table this stop reads: the project's own .claude/config/effort.json when it carries one, else the one beside the hook (`wl_effort.use`). Chosen before the settings read, whose bundle comes from the same table.
    wl_effort.use(root)
    _cfg, _cfg_problems = wl_planqueue.settings_for(root)
    # THE EFFORT LEVEL (agent/plans/PLAN-stop-hook-effort.md), active for every outq_add of this stop; each violation is weighed against it once, below, before the stand-down profiles.
    wl_effort.activate(_cfg.effort)

    fold = S.load(worklist, sync=True)
    state_doc = S.load_state(worklist, session_id)
    _resprofile_report(worklist, session_id, state_doc)
    _soaked_pins_daily(own, wl_prscope.tree_role(C.landing_record(pathlib.Path(root)), own))
    _soaked_pins_report(worklist, session_id, state_doc)
    _renet_tests_report(worklist, session_id, state_doc)
    if _cfg_problems:
        outq_add(
            worklist,
            session_id,
            state_doc,
            "settings-problem",
            M.N_SETTINGS_PROBLEM % (_cfg.effort, "\n".join("  " + p for p in _cfg_problems)),
            1,
        )

    archived, orphaned = [], []
    # Dead-session cleanup runs before classification so a tombstoned item is invisible to this very pass. Never let it break the gate.
    projects_dir = os.environ.get("WORKLIST_PROJECTS_DIR") or (
        os.path.dirname(event["transcript_path"]) if event.get("transcript_path") else ""
    )
    try:
        archived, orphaned, cleaned = S.cleanup_dead_sessions(
            worklist, fold, session_id, projects_dir
        )
        if cleaned:
            fold = S.load(worklist, sync=True)
    except Exception as exc:
        note_read_failure("dead-session-cleanup", exc)
        archived, orphaned = [], []
    if archived:
        # STICKY, and queued HERE rather than in the allow tail: the store is already flipped to [~], so an archived item never reports twice.
        outq_add(
            worklist,
            session_id,
            state_doc,
            "archived",
            "Worklist: archived %d dead-session item(s) (state -> [~]):\n%s"
            % (len(archived), "\n".join("  " + a for a in archived)),
            1,
            sticky=True,
        )

    lines = fold.lines()
    # v14 gap 4: computed HERE (it used to sit below) so classification can tolerate an expired lease whose worker the OS still shows RUNNING: a full CI battery legitimately outlives the 120-minute lease cap, and the v13 night cost three manual renewals for a watcher that was verifiably alive the whole time. A worker the OS cannot see keeps failing closed.
    live_bg = [b for b in (event.get("background_tasks") or []) if b.get("status") == "running"]
    # THE WAKE-UP TIMER IS NOT WORK BEING WAITED ON (wl_wake). Split out before anything judges the wait, so a timer alone never reads as a pure wait or a worker to check in on; it is consulted only by the `wake-timer` check and as cover for worker:lead below.
    live_bg, _wakers = wl_wake.split_wakers(live_bg)
    # v18: REAP A ROSTER THE SESSION CANNOT VERIFY. After a compaction, or an operator reopening the session, the harness still reports every teammate ever spawned as `running` -- measured: 20 claimed, exactly 1 transcript still growing. That roster drives real checks (_in_pure_wait, the 15-minute BG_REPORT_MIN obligation), so a permanently stale one means a
    # session is told it supervises twenty workers forever and confirms phantoms every fifteen minutes -- ritual without signal.
    _bg_dropped, _bg_unknown = [], 0
    # A roster heuristic must never wedge a stop, so every failure is swallowed.
    with contextlib.suppress(Exception):
        live_bg, _bg_dropped, _bg_unknown = wl_liveness.prune_background(
            live_bg, worklist, session_id, event.get("cwd")
        )
    _live_worker_ids = wl_liveness.live_worker_ids(event, live_bg, event.get("cwd"), session_id)
    # worker:lead (agent/plans/PLAN-stop-hook-continuity.md P2.1) is live exactly while something of this session is running to wake the lead.
    with contextlib.suppress(Exception):
        if wl_leasehelp.lead_covered(
            live_bg + _wakers, wl_liveness.verify_background(live_bg + _wakers)
        ):
            _live_worker_ids.add(wl_leasehelp.LEAD_WORKER)
    # THE PLAN ORDER, built once per stop and shared by auto-lease, classification and the guide: the `Depends-On` graph (agent/plans/PLAN-plan-dependencies.md section 2c). A plan read that fails leaves no plan wait at all: every item classifies exactly as before.
    _order_ctx = None
    with contextlib.suppress(Exception):
        _order_ctx = wl_planorder.context(root)[0]
    _dep_graph = _order_ctx.graph if _order_ctx is not None else None
    # AUTO-LEASE FROM A LIVE TASK'S OWN WORDS (P2.2): an open item this session owns, named `#<id>` in a live agent's first prompt or a live shell's description, is leased to that task here, at stop time, against the live event. It replaces the hand `--lease` every spawn used to need, and it also closes the lease-time blindness to a just-spawned worker (PLAN-parallel-writer-roster F3).
    try:
        _metas = wl_roster.load_metas(wl_roster.session_subagents_dir(event.get("cwd"), session_id))
        _prompt_texts = claiming_prompts(
            live_bg, _metas, wl_roster.read_only_types(root), wl_leasehelp.first_prompt
        )
        _auto = wl_leasehelp.auto_lease_candidates(
            fold.items,
            lambda r: C.owned_by_me(r.get("owner"), session_id),
            _prompt_texts,
            _live_worker_ids,
            _dep_graph,
        )
        if _auto:
            _until = C.stamp_ahead(wl_leasehelp.AUTO_LEASE_MIN)[:16] + "Z"
            by_id_rec = {r["id"]: r for r in fold.items}
            for _rid, _tid in _auto:
                S.lease_item(
                    worklist,
                    me8,
                    _rid,
                    _until,
                    _tid,
                    wl_leasehelp.auto_lease_note(_tid, by_id_rec.get(_rid)),
                    worker_verified=True,
                )
            fold = S.load(worklist, sync=False)
    except Exception as exc:
        note_read_failure("auto-lease-metas", exc)
    # THE PLAN RANK (agent/plans/PLAN-plan-priority-concurrency.md section 2), built once per stop and shared by every picker below: the open list, the guide, queue-slot, the backlog nomination and the plan-unimplemented named box. A plan read that fails leaves age order, and the guide prints why.
    _order_key = None
    with contextlib.suppress(Exception):
        _order_key = wl_planorder.item_key(_order_ctx)
    # THE LOOP STATE (agent/plans/PLAN-stop-hook-one-plan-scope.md Design 1), computed ONCE per stop: which PR, which plan set, which epic items, what comes next. A resolver that raises leaves the checkout off the loop (the full battery) and says so as a hook bug.
    _loop, _loop_err = None, ""
    try:
        _loop = wl_prscope.loop_state(own, worklist, session_id)
    except Exception as exc:
        _loop_err = "%s: %s" % (type(exc).__name__, str(exc)[:160])
    _on_loop = loop_governs(_loop)
    _scope_ids = _loop.epic_items if _loop is not None else frozenset()
    # The live plan set (the PR's plans and every Promoted plan with an open box) while the loop governs, () otherwise: the scope of plan-adopted, plan-tasks and plan-unimplemented below.
    _loop_plans: tuple[str, ...] = _loop.plans if _loop is not None and _on_loop else ()
    # THE PR'S ITEM SCOPE (Design 2). On the loop an open item blocks only while it is on an epic of the live plan set; off the loop None puts every item in scope. The same predicate scopes the guide below.
    # Bound once with functools.partial so both classify calls below carry it and each call keeps the exact shape the order-key mutation control (test_wl_plan_priority m4) edits.
    _in_scope = (lambda rec: rec["id"] in _scope_ids) if _on_loop else None
    # TWO TREES (agent/plans/PLAN-two-track-merge-dev.md LT5): on or off the loop, a plain open item outside this tree's scope (wl_prscope.foreign_items) fails the predicate, so classify_items queues it instead of blocking on it (wl_prscope.with_tree_scope). Without a landing record the predicate is unchanged.
    _in_scope = wl_prscope.with_tree_scope(_in_scope, _loop)
    _classify = functools.partial(
        S.classify_items,
        in_scope=_in_scope,
        dep_graph=_dep_graph,
        land_waiting=lambda: __import__("wl_landqueue").land_waiting_at(root),
    )
    open_items, _others, deferred_recs, in_flight_recs, _queued_recs = _classify(
        fold, session_id, live_worker_ids=_live_worker_ids, order_key=_order_key
    )
    # THE HOOK RENEWS A COVERED LEAD LEASE (P2.1), so an item the lead drives inline across several background tasks needs no manual renewal; with nothing live it has already failed closed above.
    with contextlib.suppress(Exception):
        for _r in in_flight_recs:
            if _r.get("worker") != wl_leasehelp.LEAD_WORKER:
                continue
            _left = C.stamp_age_min(_r.get("until") or "")
            if _left is None or -_left < wl_leasehelp.LEAD_RENEW_BELOW_MIN:
                S.lease_item(
                    worklist,
                    me8,
                    _r["id"],
                    C.stamp_ahead(C.MAX_LEASE_MIN)[:16] + "Z",
                    wl_leasehelp.LEAD_WORKER,
                    "",
                    worker_verified=True,
                )
    # UNBLOCKED (P2.4): an item that was `waiting` on the last stop and is open now has had every blocker close. One sticky line says so, because the item re-enters `open-items` without any other sign of why.
    with contextlib.suppress(Exception):
        _waiting_now = sorted(
            r["id"] for r in fold.items if r.get("waiting_on") or r.get("waiting_plans")
        )
        _plans_before = state_doc.get("waiting_plans") or {}
        for _rid in sorted(set(state_doc.get("waiting") or []) - set(_waiting_now)):
            _rec = fold.by_id.get(_rid)
            if _rec is not None and _rec.get("state") == " ":
                _roots = _plans_before.get(_rid) or []
                if _roots and _dep_graph is not None:
                    # A PLAN WAIT ENDS TWO WAYS: the root finished (this line), or nothing tracks it any more and the item failed closed to open (its display suffix says so, and a "finished" line would be false).
                    if not all(_dep_graph.is_complete(_p) for _p in _roots):
                        continue
                    _text = M.N_UNBLOCKED_PLAN % (
                        _rid,
                        ", ".join(_roots),
                        S.brief_text(_rec, GUIDE_TEXT_CHARS),
                    )
                else:
                    _text = M.N_UNBLOCKED % (_rid, S.brief_text(_rec, GUIDE_TEXT_CHARS))
                outq_add(worklist, session_id, state_doc, "unblocked", _text, 1, sticky=True)
        state_doc["waiting"] = _waiting_now
        state_doc["waiting_plans"] = {
            r["id"]: list(r["waiting_plans"]) for r in fold.items if r.get("waiting_plans")
        }
    # THE PARALLEL-WRITER ROSTER (wl_roster), computed ONCE here from the RAW event rather than the pruned `live_bg`: a reaped id whose transcript is not proven finished is still a live writer, and the roster must see it. Read by the bg-report predicate below; its defects are added after the ladder, and its HONEST verdict is applied just before the cadence gate. None means it could not be
    # computed, and then nothing roster-shaped happens: no suppression, no roster key, the battery exactly as before.
    _roster = None
    try:
        _roster = wl_roster.roster(
            event, fold, session_id, state_doc=state_doc, cwd=event.get("cwd")
        )
    except Exception as exc:
        note_read_failure("roster", exc)
    # A QUEUE LEASE HELD BY A LIVE PLAN RENEWS (agent/plans/PLAN-plan-priority-concurrency.md section 5c): it is waiting on the holder, not on the lead, so letting it expire into an open item would demand a start the spawn guard refuses. Renewed only when under LEAD_RENEW_BELOW_MIN is left (or already expired). A roster that could not be computed renews nothing.
    with contextlib.suppress(Exception):
        _conc_held_ids = {i for i, _why in (_roster or {}).get("queue_conc_held") or ()}
        if _roster and not _roster.get("blind") and _conc_held_ids:
            _renewed = 0
            for _r in fold.items:
                if _r.get("state") != ">" or not C.owned_by_me(_r.get("owner"), session_id):
                    continue
                if _r.get("worker") != wl_roster.QUEUE_WORKER:
                    continue
                if _r["id"] not in _conc_held_ids:
                    continue
                _age = C.stamp_age_min(_r.get("until") or "")
                if _age is None or -_age < wl_leasehelp.LEAD_RENEW_BELOW_MIN:
                    S.lease_item(
                        worklist,
                        me8,
                        _r["id"],
                        C.stamp_ahead(C.MAX_LEASE_MIN)[:16] + "Z",
                        wl_roster.QUEUE_WORKER,
                        "auto-renew: held by a live plan",
                        worker_verified=False,
                    )
                    _renewed += 1
            if _renewed:
                fold = S.load(worklist, sync=False)
                open_items, _others, deferred_recs, in_flight_recs, _queued_recs = _classify(
                    fold, session_id, live_worker_ids=_live_worker_ids, order_key=_order_key
                )
                _roster = wl_roster.roster(
                    event, fold, session_id, state_doc=state_doc, cwd=event.get("cwd")
                )
    # THE IN-FLIGHT BLOCK of agent/plans/QUEUE.md (operator order 2026-10-06), refreshed from this stop's own loop state, fold and roster. Runtime state, written only when it changed and never compared by a gate; a failure must never wedge a stop.
    with contextlib.suppress(Exception):
        if _loop is not None:
            wl_planqueue.refresh_inflight(
                root,
                worklist,
                session_id,
                fold=fold,
                loop=_loop,
                writers=None
                if _roster is None or _roster.get("blind")
                else [str(w) for w in _roster.get("writers") or ()],
            )
    # brief_line, NOT r["line"] -- and this was a live regression worth naming.
    #
    # v14 introduced brief_text precisely because rec["text"] accumulates every update forever and "every block that mentioned it printed them all" (wl_store.brief_text docstring). classify_items duly renders OPEN items through brief_line... and then hands deferred and in-flight back as raw records, so these two call sites reached past the fix to the full text.
    #
    # [?] and [>] are exactly the states a long-running item lives in, so the two states that accumulate the most history were the two still printing all of it. Measured on this session: one [>] item carried 75,672 chars (~19k tokens) and was replayed on EVERY block, which made the stop hook the single largest consumer of the context it was trying to protect.
    #
    # Nothing is discarded: the full text stays in the append-only store and in `--list`; only the human-facing render is brief, which is the rule the rest of this module already follows.
    deferred = [S.brief_line(r) for r in deferred_recs]
    in_flight = [S.brief_line(r) for r in in_flight_recs]

    def handoff_note():
        """Work owned by a session that is NOT running here.

        A live colleague's items are theirs and are not reported (the peer listing was deleted 2026-09-24, P0.3). This one reports the opposite case -- a session that has STOPPED (a restart, a machine switch, a crash) whose remaining work is now owned by nobody present. It is the case a
        compaction loses: the items are in the store, they block nobody, and the summary that would have mentioned them is the thing being summarised.

        Still never a block. It names /r-migrate, which asks before it moves.
        """
        try:
            cands = S.migrate_candidates(worklist, fold, session_id, projects_dir)
        except Exception as exc:
            note_read_failure("migrate-candidates", exc)
            return ""
        cands = [c for c in cands if not c.get("handed_off")][:6]
        if not cands:
            return ""
        lines = [
            "HANDOFF CANDIDATES (not yours, and never blocking): %d session(s) with "
            "remaining work and no live process here." % len(cands)
        ]
        for c in cands:
            n = c["counts"]
            lines.append(
                "  %s  %d item(s) [open %d, in-flight %d, deferred %d]  %s%s  -- %s"
                % (
                    c["prefix"],
                    n["open"] + n["inflight"] + n["deferred"],
                    n["open"],
                    n["inflight"],
                    n["deferred"],
                    ("branch %s  " % c["branch"]) if c["branch"] else "",
                    c["host"],
                    c["evidence"],
                )
            )
            lines.extend(
                "      - [%s] #%s %s" % (it["state"], it["id"], it["text"][:110])
                for it in c["items"][:3]
            )
            plans_show = int(os.environ.get("WORKLIST_MIGRATE_PLANS_SHOW", "3"))
            plans = c.get("plans") or []
            lines.extend(
                "      PLAN %s  [%s]  %d open / %d ticked"
                % (p["rel"], p["status"], p["open"], p["ticked"])
                for p in plans[:plans_show]
            )
            if len(plans) > plans_show:
                lines.append("      +%d more plan(s)" % (len(plans) - plans_show))
        lines.append(
            "  Continue one or more: /r-migrate  (it lists them, ASKS which, and moves "
            "nothing unasked)."
        )
        lines.append(
            "  Until then list them under '## Remaining' as \"inherited from <prefix>, "
            'unclaimed" so a compaction summary carries them.'
        )
        return "\n".join(lines)

    ns.update(
        R.exports(
            locals(),
            (
                "_age",
                "_bg_unknown",
                "_cfg",
                "_dep_graph",
                "_in_scope",
                "_live_worker_ids",
                "_loop",
                "_loop_err",
                "_loop_plans",
                "_on_loop",
                "_queued_recs",
                "_roster",
                "_wakers",
                "b",
                "counter",
                "deferred",
                "deferred_recs",
                "exc",
                "fold",
                "handoff_note",
                "i",
                "in_flight",
                "in_flight_recs",
                "k",
                "lines",
                "live_bg",
                "me8",
                "open_items",
                "orphaned",
                "own",
                "projects_dir",
                "r",
                "root",
                "session_id",
                "state_doc",
            ),
        )
    )


@R.segment("reggate-detect")
def _stop_reggate_detect(ns):
    """Segment "reggate-detect" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    event = ns["event"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    if "i" in ns:
        i = ns["i"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    worklist = ns["worklist"]
    # ---- v7: regression-gate detection (see wl_reggate). Never breaks gating.
    reg_marker = wl_reggate.reggate_path(worklist, session_id)
    reg_signals, reg_ids, reg_new_ticks, reg_sig, reg_head, reg_banked = [], [], [], "", "", []
    reg_state, reg_forgot, reg_settled = None, False, None
    reg_done_tasks, reg_flood = [], 0
    try:
        reg_state, reg_forgot = wl_reggate.load_reggate(reg_marker)
        if reg_forgot:
            # STICKY: load_reggate has already discarded the marker, so the flag is true only on the discovering pass.
            outq_add(
                worklist,
                session_id,
                state_doc,
                "reg-forgot",
                "Regression marker was corrupt and has been re-initialised; previously "
                "settled verdicts were forgotten, so an old fix-set may be asked once more.",
                1,
                sticky=True,
            )
        reg_cur_tasks = C.task_statuses(session_id, event.get("transcript_path"))
        if not reg_state["head"]:
            # FAIL SAFE: first sight (or a corrupt marker just discarded) initialises to the present and asks nothing this stop. Seeding the check-script hashes here is what keeps prove_new_gate from ever treating the ~90 pre-existing gates as candidates, and seeding task statuses is what keeps I7 from demanding evidence
            # for completions that predate the marker.
            reg_state["head"] = C._git(root, "rev-parse", "HEAD")
            reg_state["seen_ticks"] = wl_reggate.mine_tick_ids(fold.items, session_id)
            reg_state["gate_runs"] = wl_reggate.seed_gate_hashes(root)
            reg_state["task_status"] = {i: st for i, (st, _s) in reg_cur_tasks.items()}
            wl_reggate.save_reggate(reg_marker, reg_state)
        else:
            # I7: a task that FLIPPED to completed since the last stop must carry evidence (checked in the violations pass below).
            prev_ts = reg_state.get("task_status") or {}
            reg_done_tasks = [
                (i, sub)
                for i, (st, sub) in sorted(reg_cur_tasks.items())
                if st == "completed" and prev_ts.get(i) in ("pending", "in_progress")
            ]
            reg_signals, reg_ids, reg_new_ticks, reg_head, reg_banked = wl_reggate.fix_signals(
                root, fold.items, session_id, reg_state
            )
            if len(reg_new_ticks) > wl_reggate.TICK_FLOOD:
                # The v10 upgrade guard: a flood of "new" ticks is rendering drift, not a burst of fixes. Absorb, say so once, keep any commit-derived signals.
                reg_flood = len(reg_new_ticks)
                reg_state["seen_ticks"] = sorted(
                    set(reg_state["seen_ticks"]) | {t for t, _ln, _ev in reg_new_ticks}
                )
                wl_reggate.save_reggate(reg_marker, reg_state)
                tick_ids = {t for t, _ln, _ev in reg_new_ticks}
                reg_new_ticks = []
                reg_ids = [i for i in reg_ids if i not in tick_ids]
                reg_signals = [s for s in reg_signals if not s.startswith("tick: ")]
                # STICKY: the absorbed ticks are already banked in seen_ticks.
                outq_add(
                    worklist,
                    session_id,
                    state_doc,
                    "reg-flood",
                    "Regression gate: %d historical ticks were absorbed as bookkeeping "
                    "(store-format change), not asked about." % reg_flood,
                    1,
                    sticky=True,
                )
            # QUEUE DEPTH IS REPORTED, not hidden in the marker. The reggate asks about ONE fix per stop; without this the operator sees a single question and has no way to know eight more are behind it. Not a worklist item per queued fix, deliberately: a `- [?]` carrying a `reggate:` token is exactly what apply_regression_verdict settles as 'deferred', so auto-creating those lines
            # would settle the whole queue unasked and turn the gate into a no-op.
            reg_queued = sum(1 for d in reg_signals if d.startswith("(") and "queued" in d)
            if reg_queued:
                outq_add(
                    worklist,
                    session_id,
                    state_doc,
                    "reg-queue",
                    "Regression gate: more fixes are queued behind this one and will be "
                    "asked on later stops, one per stop.",
                    1,
                )
            if reg_ids:
                reg_sig = hashlib.sha1("|".join(reg_ids).encode("utf-8")).hexdigest()[:12]
            if reg_ids and reg_sig not in reg_state["fixsets"]:
                # THE MESSAGE'S REBUTTAL, checked before the judge is asked: a last message that names one of this fix-set's commits and a real `check:*` key settles it as covered. The judge re-asked fix 35987098f4 on three stops after a message named the key. `message_coverage` names its own failures and answers "" on them, so nothing settles on a failed read.
                reg_msg_key = wl_reggate.message_coverage(
                    root, reg_ids, event.get("last_assistant_message") or ""
                )
                if reg_msg_key:
                    reg_state["fixsets"][reg_sig] = {
                        "verdict": "covered",
                        "existing_gate": reg_msg_key[:100],
                        "blind_spot": "message named the fix commit and its check key",
                        "surface": "",
                        "artifact": "",
                        "claim_check": None,
                        "at": C.stamp_now(),
                    }
            if reg_ids and reg_sig in reg_state["fixsets"]:
                # Already settled: absorb and never re-ask. The whole cost story.
                reg_state["head"] = reg_head or reg_state["head"]
                reg_state["seen_ticks"] = sorted(
                    set(reg_state["seen_ticks"])
                    | {t for t, _ln, _ev in reg_new_ticks}
                    | set(reg_banked)
                )
                wl_reggate.save_reggate(reg_marker, reg_state)
                reg_signals, reg_ids = [], []
            elif not reg_ids and reg_head and reg_head != reg_state["head"]:
                # Only non-fix or doc-only-fix commits landed: nothing to ask, ever, so the marker just advances.
                reg_state["head"] = reg_head
                reg_state["seen_ticks"] = sorted(set(reg_state["seen_ticks"]) | set(reg_banked))
                wl_reggate.save_reggate(reg_marker, reg_state)
            elif reg_banked and not reg_ids:
                # BANKED, NOT ASKED, HEAD UNCHANGED. A stop with only docs-only ticks and no new commit fell through both branches above and saved nothing, so the same ticks were rediscovered and re-filtered on every later stop forever -- caught in review, not by a control. This is the missing third case: nothing to ask, nothing to advance the head for, but real ids to mark seen.
                reg_state["seen_ticks"] = sorted(set(reg_state["seen_ticks"]) | set(reg_banked))
                wl_reggate.save_reggate(reg_marker, reg_state)
    except Exception as exc:
        note_read_failure("reggate-signals", exc)
        reg_signals, reg_ids, reg_sig, reg_done_tasks, reg_banked = [], [], "", [], []
        if reg_state is None:
            reg_state = {"head": "", "seen_ticks": [], "fixsets": {}, "gate_runs": {}}
    # ---- REGGATE DEBT COLLECTION (agent/plans/PLAN-reggate-debt-collection.md D3, D4, D7). Every due capped demand becomes one worklist item, once; a changed named artifact discharges it; the one status line rides every stop while any debt is unpaid. Never breaks gating: a failure is a read-failure note.
    try:
        _rd_me8 = str(ns.get("me8") or (session_id or "")[:8])
        _rd_live = C.git_branch(ns.get("own") or root)
        _rd_line = wl_reggate.collect_debts(
            root, worklist, _rd_me8, _rd_live, ns.get("_loop_plans") or (), fold.items
        )
        if _rd_line:
            outq_add(worklist, session_id, state_doc, "reg-capped", _rd_line, 1, refresh_min=0)
    except Exception as exc:
        note_read_failure("reggate-debt", exc)
    ns.update(
        R.exports(
            locals(),
            (
                "_ev",
                "exc",
                "i",
                "prev_ts",
                "reg_banked",
                "reg_done_tasks",
                "reg_forgot",
                "reg_head",
                "reg_ids",
                "reg_marker",
                "reg_new_ticks",
                "reg_settled",
                "reg_sig",
                "reg_signals",
                "reg_state",
                "st",
                "sub",
                "t",
            ),
        )
    )


@R.segment("gather")
def _stop_gather(ns):
    """Segment "gather" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    deferred = ns["deferred"]
    event = ns["event"]
    fold = ns["fold"]
    if "i" in ns:
        i = ns["i"]
    in_flight = ns["in_flight"]
    if "k" in ns:
        k = ns["k"]
    me8 = ns["me8"]
    open_items = ns["open_items"]
    root = ns["root"]
    session_id = ns["session_id"]
    if "st" in ns:
        st = ns["st"]
    state_doc = ns["state_doc"]
    if "sub" in ns:
        sub = ns["sub"]
    worklist = ns["worklist"]
    # ---- gather EVERY static violation, then emit ONE block -----------------
    judged_ok = None
    verdict = None
    tasks = C.pending_tasks(session_id, event.get("transcript_path"))
    # THE EVENT ALREADY CARRIES ALL OF THIS. Transcript parsing, a flush retry and a whole-turn accumulator were built before a captured Stop payload showed `last_assistant_message`, `session_crons` and `background_tasks` sitting in it. The transcript path stays as a FALLBACK for older payloads, but the event is authoritative: it is exact, unraced, and immune to the narration-block
    # bug that made this check fire on its own author.
    last_msg = event.get("last_assistant_message") or ""
    msg_readable = bool(last_msg)
    if not msg_readable:
        last_msg, _tools, msg_readable = C.transcript_tail(
            event.get("transcript_path", ""), want=REMAINING_HEADING
        )
    live_crons = event.get("session_crons") or []
    # Every live cron is a work cron: the one shape is a single work loop.
    live_work_crons = live_crons
    # live_bg is computed above, beside classify_items, since v14 gap 4. Keep the raw event: when a check fires wrongly the first question is always "what did the hook actually receive", and that is unanswerable afterwards.
    with contextlib.suppress(OSError):
        worklist.with_suffix(".lastevent-%s.json" % me8).write_text(
            json.dumps({k: v for k, v in event.items() if k != "transcript"}, indent=2),
            encoding="utf-8",
        )
    # THE HOOK STAMPS THE BRIEF ITSELF (agent/plans/PLAN-stop-hook-continuity.md P1.1); there is no `brief` check any more.
    with contextlib.suppress(Exception):
        S.auto_brief(worklist, root, session_id, fold)

    lstate, lnext, llabel, _others_loops, lcrons = S.loop_state(worklist, session_id)
    # The world signature is computed ONCE, after every shared-state write of this stop (sync, cleanup, escalation), and reused by the STATE.md check and the judge cache, so both describe one world.
    cur_sig = S.world_sig(
        root, worklist, session_id, fold=fold, transcript_path=event.get("transcript_path")
    )
    # JUDGMENT FACTS ONLY for the STATE.md verdict (P1.2): the owned item set, and the items `## Next action` names. The judge keeps cur_sig; the report banking below keys on the owned items' structure (R.4).
    items_sig = S.state_items_sig(fold, session_id)
    # session_id, not blank: the verdict is about THIS session's own section. Without it the check judged whichever document happened to be on disk, so a peer's write reset everyone's clock and -- worse than a skipped stop -- the adopt below banked the PEER'S world signature as this session's own, making a document describing someone else's world read as this one's recovery
    # artifact.
    astate, aage, _atext = S.agent_state_state(
        root,
        session_id=session_id,
        cur_sig=items_sig,
        saved_sig=state_doc.get("state_sig"),
        fold=fold,
    )
    if astate == "ok":
        # ADOPT: an "ok" verdict banks the signature so a second session arriving in the checkout inherits the document instead of being ordered to rewrite it. The adopt fires ONLY on "ok" -- banking on a "stale" verdict would let the next stop compare cur_sig against a signature recorded DURING the block, find them equal, and allow: a gate that clears itself without a rewrite
        # (control T7b pins this by asserting it blocks TWICE on an unchanged world). Must sit above S.save_state below; emit() exits, so anything written after a later emit path never lands.
        state_doc["state_sig"] = items_sig

    remaining_lines = (
        ["[ ] " + i for i in open_items]
        + ["task #%s [%s] %s" % (i, st, sub) for i, sub, st in tasks]
        + ["[?] " + d for d in deferred]
        + ["[>] " + f for f in in_flight]
    )
    something_remains = bool(remaining_lines)
    # ACTIONABLE remainder, which is NOT the same as "something remains". A `[?]` is by construction the one shape this session cannot advance: it is parked on an operator decision or an operator-only capability. When every remaining line is a `[?]`, "nothing moved" is the CORRECT outcome rather than a stall, and the stuck check's remedy -- delegate to a Plan or Explore agent --
    # cannot work, because the constraint is authority, not knowledge. Measured 2026-08-15: the two survivors were "set four Worker secrets with the operator's Cloudflare session" and "delete the last restore path once a machine has round-tripped a repo"; no agent can return an approach to either, so the check could only be satisfied by spawning a decorative agent, i.e. by gaming
    # it. `[>]` still counts as actionable: work on a worker genuinely can stall, and the bg-wait check reports it separately.
    actionable_remains = bool(open_items or tasks or in_flight)
    # v14 gap 6: BANK a message that carries a '## Remaining' section, keyed to the owned items' structure. A later stop on an UNCHANGED item set is then not ordered to re-type a byte-identical table; an add, tick, deferral or state change moves the key and the demand returns. Banked before the battery so the stop that writes the report banks it even when it blocks
    # for some other reason.NOT the retired `state_world_sig` any more (agent/plans/PLAN-stop-hook-retro-20260924.md R.4): that one also hashed HEAD and the harness task statuses, and a peer's commit or a shell finishing is not a change to what this session has left to do.
    report_sig = S.report_items_sig(fold, session_id)
    if msg_readable and REMAINING_HEADING.search(last_msg or ""):
        state_doc["last_report_sig"] = report_sig
    ns.update(
        R.exports(
            locals(),
            (
                "_atext",
                "aage",
                "actionable_remains",
                "astate",
                "cur_sig",
                "d",
                "i",
                "judged_ok",
                "k",
                "last_msg",
                "lcrons",
                "live_work_crons",
                "llabel",
                "lnext",
                "lstate",
                "msg_readable",
                "remaining_lines",
                "report_sig",
                "something_remains",
                "st",
                "sub",
                "tasks",
                "v",
                "verdict",
            ),
        )
    )


@R.segment("bg-wait")
def _stop_bg_wait(ns):
    """Segment "bg-wait" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    if "_age" in ns:
        _age = ns["_age"]
    _live_worker_ids = ns["_live_worker_ids"]
    _roster = ns["_roster"]
    deferred_recs = ns["deferred_recs"]
    event = ns["event"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    in_flight_recs = ns["in_flight_recs"]
    live_bg = ns["live_bg"]
    open_items = ns["open_items"]
    if "r" in ns:
        r = ns["r"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    tasks = ns["tasks"]
    worklist = ns["worklist"]
    # ---- v15 PURE BACKGROUND WAIT (operator, 2026-07-31): "sometimes you only have background jobs and wait for them without any other pending task. The hook should respect that but have information about them,
    # with a 15 min timeout to have a report, since they may stuck."
    # The state: live background work, no open items, no expired deferral. In it, waiting is LEGITIMATE (the judge is told so below), and the hook's demand shrinks to a bounded 15-minute check-in whose facts the hook gathers ITSELF from each worker's output stream (mtime/size), because file growth is evidence no self-report can fake. Latched on fire, so the check-in costs one
    # focused block per window, never a drumbeat.
    bg_facts, bgwait_due, bgwait_prev, bgwait_next = [], False, "", ""
    _bg_actionable = []
    bg_verdicts = {}
    _in_pure_wait = False
    # The fresh-teammate count behind the widened predicate; also read by the check-in's row render, so it lives outside the due arm.
    _mates_fresh = None
    if live_bg and not open_items:
        _expired_any = any(
            C.DEFAULT_TOKEN.search(r["line"])
            and (C.stamp_age_min(r.get("upd", "")) or 0) >= S.DEFER_WINDOW_MIN
            for r in deferred_recs
        )
        if not _expired_any:
            _in_pure_wait = True
            # v19: the wait is only PURE if the harness queue is also empty of work this session could do right now. A pending task with no unresolved blocker makes the check-in fire (even for an all-live roster) and name it, instead of certifying the wait.
            try:
                _bg_actionable = C.actionable_tasks(session_id, event.get("transcript_path"))
            except Exception as exc:
                note_read_failure("bg-actionable-tasks", exc)
                _bg_actionable = []
            try:
                bg_facts = wl_liveness.bg_output_facts(event.get("cwd"), session_id, live_bg)
            except Exception as exc:
                note_read_failure("bg-output-facts", exc)
                bg_facts = []
            try:
                # Read on EVERY pure-wait stop since v17, not only when the check-in is due: a worker dying is the one change a byte-level view cannot see.
                bg_verdicts = wl_liveness.verify_background(live_bg)
            except Exception as exc:
                note_read_failure("bg-verify-background", exc)
                bg_verdicts = {}
            _bgw = state_doc.get("bgwait") or {}
            _last = _bgw.get("at", "")
            _age = C.stamp_age_min(_last)
            bgwait_prev = _bgw.get("fired", "")
            if _age is None:
                # First sight of the wait state SEEDS the clock silently: the check-in is "you have been waiting 15 minutes, report", never "you started waiting, report".
                _bgw["at"] = C.stamp_now()
                state_doc["bgwait"] = _bgw
            elif _age >= wl_liveness.BG_REPORT_MIN:
                # RESTAMPED EITHER WAY, fired only when some running task has no positive liveness answer. Suppressing without restamping would leave the clock expired, so the first stop after any unverified background job joined the wait would fire the check-in INSTANTLY -- the `you started waiting, report` behaviour the seed above exists to prevent, reintroduced through the back
                # door.
                _bgw["at"] = C.stamp_now()
                state_doc["bgwait"] = _bgw
                # Plan stop-hook-overhaul 1.3: every task with a POSITIVE automatic liveness answer (an OS-confirmed shell process, a subagent whose joined transcript stream is fresh, or a teammate roster its fresh transcripts fully cover). Kept as ONE named predicate so a further liveness term is a one-term add. A dead, suspect or unverifiable worker still fires.
                if any(b.get("type") == "teammate" for b in live_bg):
                    try:
                        _mates_fresh = wl_liveness.live_teammate_transcripts(
                            event.get("cwd"), session_id=session_id
                        )
                    except Exception as exc:
                        note_read_failure("bg-teammate-transcripts", exc)
                _all_live = False
                try:
                    _all_live = wl_liveness.all_waits_live(
                        live_bg, bg_verdicts, _mates_fresh, bg_facts
                    ) or (
                        # The roster's term: every live task is a roster-verified subagent (live, not silent, owing no status). Subagents move to the 20-minute status clock; a shell or a teammate keeps this check-in.
                        wl_roster.roster_covers_all(live_bg, _roster)
                    )
                except Exception as exc:
                    note_read_failure("bg-all-waits-live", exc)
                # An alive process answers "is it looping", never "can its wait end" (operator finding 2026-12-05: three poll loops waited 33-41 minutes on a trailer no commit carried while this predicate certified them). A shell poll loop silent past wl_pollwait.POLL_WAIT_MIN therefore leaves the wait unanswered, so the check-in fires and its row names the condition.
                if _all_live and wl_pollwait.any_overdue(live_bg, bg_facts):
                    _all_live = False
                if not _all_live or _bg_actionable:
                    bgwait_due = True
            bgwait_next = C.stamp_ahead(wl_liveness.BG_REPORT_MIN)
    if not _in_pure_wait:
        # v17 THE LATCH RESET, and it is a fix not a tidy-up. The clock was only ever WRITTEN inside the wait state, so leaving it (an open item appears, a deferral expires, the workers finish) froze the stamp.
        # Re-entering a wait an hour later then found _age >= 15 on the FIRST
        # stop back and fired the check-in immediately -- precisely the "you started waiting, report" behaviour the seed above exists to prevent, and the reason a session that flickers in and out of waiting saw the roster demand over and over. Dropping the key re-seeds it silently.
        state_doc.pop("bgwait", None)

    # THE CONCURRENCY-SATURATED WAIT (agent/plans/PLAN-stop-hook-cap-saturated-wait.md, narrowed by agent/plans/PLAN-unlimited-writers.md to file-clash queues). A sibling of the pure wait, not a widening of it: pure wait owns the shell/teammate check-in clock and never reads the roster, while this state needs the verified roster and stands down far more (the judge, report shape, hygiene). Every queued item held by a live plan and nothing this session could start:
    # the work orders stand down, and only the keys in wl_standdown.CONC_WAIT still block.
    _in_conc_wait = False
    try:
        _conc_tasks = (
            _bg_actionable
            if _in_pure_wait
            else C.actionable_tasks(session_id, event.get("transcript_path"))
        )
        _in_conc_wait = wl_roster.concurrency_wait(_roster, open_items, _conc_tasks)
    except Exception as exc:
        note_read_failure("conc-wait", exc)
    # THE BACKGROUND WAIT (operator, 2026-12-11): a pure wait on this session's own live background work, with nothing it could start, stands the work orders down under the same profile; the FLOOR still blocks.
    _in_bg_wait = False
    if not _in_conc_wait:
        try:
            _in_bg_wait = wl_roster.background_wait(_roster, _in_pure_wait, _bg_actionable)
        except Exception as exc:
            # Named, never read as "no wait" in silence: the full battery runs and the stop says why.
            note_read_failure("bg-wait", exc)
            _in_bg_wait = False
        _in_conc_wait = _in_bg_wait
    # THE CONCURRENCY-SATURATED WAIT skips every paid judge call and counts as supervision for the stuck detector.
    # The background wait parks work orders only; the judge and the stuck detector still see it as an ordinary stop.
    _in_standdown = _in_conc_wait and not _in_bg_wait

    # STUCK DETECTION. Runs before the others so the count advances on every stop, including the ones where something else already fired: a session blocked three times running on the same check has also moved nothing.
    # SUPERVISED = a live background task AND an in-flight item the session is still
    # refreshing. Only that pair distinguishes "watching a long job" from "left a watch running and wandered off"; a forgotten watch cannot refresh the item, because refreshing it is precisely what nobody is doing. CORRELATED, not just "some [>] item is fresh": a session can hold two concurrent leases, one genuinely tracking the live background task and one unrelated and still
    # being renewed for some other reason. Taking the freshest across ALL in-flight records let the unrelated one silence the exempt-overrun even while the item tracking the ACTUAL watched job had gone stale -- exactly the forgotten-watch case this exemption exists to exclude. Only records whose worker:<id> tag names a task in live_bg can supervise it (mirrors wl_liveness.ladder's
    # wid-not-in-now_bg check).
    _supervised = False
    if live_bg:
        try:
            _live_ids = _live_worker_ids
            _correlated = []
            for r in in_flight_recs:
                wm = C.WORKER.search(r["line"])
                wid = r.get("worker") or (wm.group(1) if wm else "")
                if wid and wid in _live_ids:
                    _correlated.append(r)
            if _correlated:
                _freshest = min(wl_liveness._age_min(r.get("upd", "")) for r in _correlated)
                _supervised = _freshest is not None and _freshest <= STUCK_SUPERVISED_MAX_MIN
        except Exception as exc:
            note_read_failure("stuck-supervised", exc)
            _supervised = False

    # Newest own stamp PLUS the own item set (id+state): stamps are second-resolution, so two moves inside one second would otherwise read as none, and an added-then-ticked item is movement even when the clock cannot show it.
    _mine = [r for r in fold.items if C.owned_by_me(r.get("owner"), session_id)]
    _own_stamp = "%s#%s" % (
        max((str(r.get("upd") or "") for r in _mine), default=""),
        ",".join(sorted("%s%s" % (r["id"], r["state"]) for r in _mine)),
    )
    stuck_n, stuck_fired, stuck_why = stuck_rounds(
        worklist,
        session_id,
        tasks,
        C._git(root, "rev-parse", "HEAD"),
        bool(live_bg),
        # A concurrency-saturated wait is supervision by construction (every queued item waits on a verified-live holder); counting it as unsupervised made the 3x overrun fire on the first stop after the wait ended.
        supervised=_supervised or _in_standdown,
        own_stamp=_own_stamp,
    )
    ns.update(
        R.exports(
            locals(),
            (
                "_age",
                "_bg_actionable",
                "_in_bg_wait",
                "_in_conc_wait",
                "_in_standdown",
                "_mates_fresh",
                "bg_facts",
                "bg_verdicts",
                "bgwait_due",
                "bgwait_next",
                "bgwait_prev",
                "exc",
                "r",
                "stuck_fired",
                "stuck_n",
                "stuck_why",
            ),
        )
    )


@R.segment("ladder-bookkeeping")
def _stop_ladder_bookkeeping(ns):
    """Segment "ladder-bookkeeping" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    event = ns["event"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    me8 = ns["me8"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    worklist = ns["worklist"]
    # ---- v10: the liveness ladder. Bookkeeping runs on EVERY stop (blocked or allowed), and the state doc is saved before any emit below.
    ladder_pings, ladder_inv, ladder_res, ladder_gone, ladder_idle = [], [], [], [], []
    worker_rows, worker_verdicts = [], {}
    try:
        worker_rows, worker_verdicts = wl_liveness.worker_facts(event, session_id)
        ladder_pings, ladder_inv, ladder_res, ladder_gone, ladder_idle, _lchanged = (
            wl_liveness.ladder(fold, session_id, event, state_doc, armed_blocks=armed_blocks_now())
        )
    except Exception as exc:
        note_read_failure("liveness-ladder", exc)
        ladder_pings, ladder_inv, ladder_res, ladder_gone, ladder_idle = [], [], [], [], []
    # ONE ENTRY, REBUILT EVERY STOP (agent/plans/PLAN-stop-hook-retro-20260924.md R.9). The pings are recomputed on every stop from the items' own ages (wl_liveness.ladder does not fire-once the 45-minute rung), so the entry is regenerable and needs no sticky key. As a sticky `ladder:<sig>` per ping set it was never retracted when its item moved, and on 2026-09-24 twenty of them held the
    # digest's head for every blocked stop: 0 of 52 one-line advisories delivered. Class 0 still: the wording is a direct instruction that becomes a block at the 90-minute rung. The first line drops the legacy sticky entries, a migration that is a no-op once they are gone.
    _q = _outq(state_doc)
    _q["items"] = [e for e in _q["items"] if not str(e.get("key") or "").startswith("ladder:")]
    if ladder_pings:
        outq_add(
            worklist,
            session_id,
            state_doc,
            "ladder",
            M.N_LADDER_PING % ("\n".join("  " + p for p in ladder_pings), me8),
            0,
            refresh_min=wl_liveness.LADDER_PING_MIN,
            on_change=False,
        )
    else:
        _q["items"] = [e for e in _q["items"] if e.get("key") != "ladder"]
    ns.update(
        R.exports(
            locals(),
            (
                "e",
                "exc",
                "ladder_gone",
                "ladder_idle",
                "ladder_inv",
                "ladder_res",
                "worker_rows",
                "worker_verdicts",
            ),
        )
    )


@R.segment("store-status")
def _stop_store_status(ns):
    """Segment "store-status" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _dep_graph = ns["_dep_graph"]
    _live_worker_ids = ns["_live_worker_ids"]
    _queued_recs = ns["_queued_recs"]
    _roster = ns["_roster"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    in_flight_recs = ns["in_flight_recs"]
    ladder_gone = ns["ladder_gone"]
    ladder_idle = ns["ladder_idle"]
    ladder_inv = ns["ladder_inv"]
    ladder_res = ns["ladder_res"]
    me8 = ns["me8"]
    open_items = ns["open_items"]
    if "r" in ns:
        r = ns["r"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    worker_verdicts = ns["worker_verdicts"]
    worklist = ns["worklist"]
    # ---- THE STORE STATUS (agent/plans/PLAN-stop-hook-store-status.md S3, D3), computed ONCE from the fold, classification, roster and ladder this stop already holds: no second pass over history. The snapshot is written here, before the bookkeeping save, so a blocked stop and an allowed stop both advance it. A failure leaves the stop exactly as before.
    _ss_rows, _ss_changes, _ss_first = [], [], True
    _ss_failure = ""
    try:
        _ss_prev = state_doc.get("store_snap")
        _ss_prev = _ss_prev if isinstance(_ss_prev, dict) else None
        _ss_first = _ss_prev is None
        _ss_queued = {r["id"] for r in _queued_recs}
        _ss_open = (
            wl_storestatus.open_item_ids(
                fold, session_id, {r["id"] for r in in_flight_recs}, _ss_queued
            )
            if open_items
            else set()
        )
        _ss_cover = wl_storestatus.covering(
            fold,
            session_id,
            _ss_open,
            {
                "ladder-investigate": ladder_inv,
                "ladder-resolve": ladder_res,
                "ladder-gone": ladder_gone,
                "ladder-idle": ladder_idle,
            },
            _roster,
        )
        _ss_now = time.time()
        _ss_rows = wl_storestatus.freshness(
            fold,
            session_id,
            _ss_prev,
            _live_worker_ids,
            worker_verdicts,
            set((_roster or {}).get("verified") or ()),
            _ss_queued,
            _ss_cover,
            _ss_now,
            graph=_dep_graph,
            land_queued=wl_storestatus.land_queued_for(fold, ns["root"]),
        )
        _ss_changes = wl_storestatus.changes(_ss_prev, fold, session_id)
        state_doc["store_snap"] = wl_storestatus.snapshot(
            fold, session_id, _ss_now, queued=_ss_queued
        )
    except Exception as exc:
        # A broken status block SAYS SO, as the guide below does: the wl-stale check and the snapshot silently never running was the swallowed failure.
        _ss_failure = (
            "STORE STATUS unavailable (hook bug, fix the store status block in wl_checks): %s: %s"
            % (type(exc).__name__, str(exc)[:160])
        )
    _ss_system, _ss_reason = wl_storestatus.stop_texts(_ss_rows, _ss_changes, _ss_first, me8)
    if _ss_failure:
        _ss_system = "%s\n\n%s" % (_ss_system, _ss_failure) if _ss_system else _ss_failure
    S.save_state(worklist, session_id, state_doc)
    ns.update(
        R.exports(
            locals(),
            (
                "_ss_changes",
                "_ss_failure",
                "_ss_first",
                "_ss_reason",
                "_ss_rows",
                "_ss_system",
                "exc",
                "r",
            ),
        )
    )


@R.segment("guide")
def _stop_guide(ns):
    """Segment "guide" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _in_scope = ns["_in_scope"]
    _roster = ns["_roster"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    me8 = ns["me8"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    worker_verdicts = ns["worker_verdicts"]
    # ---- v11: the store-derived guide, present on EVERY full stop (allow and block alike), so the session reports from the store, not memory. Never breaks gating, and a broken guide SAYS SO rather than vanishing.
    try:
        guide = guided_slice(
            fold,
            session_id,
            worker_verdicts,
            me8,
            root,
            live_plans=(_roster or {}).get("plan_holders"),
            in_scope=_in_scope,
        )
    except Exception as exc:
        guide = (
            "WORKLIST GUIDE unavailable (hook bug, fix wl_checks.guided_slice): %s"
            % (str(exc)[:160])
        )
    # v18: AN EMPTY GUIDE IS NOT INFORMATION. "no actionable items in the store" was a deliberate v11 choice -- "a short honest line, never ambiguous silence" -- and the operator has now overruled it on the same breath as the wakeup section ("silent when there is nothing to act on... efficient ai context usage"), quoting a stop whose entire output was this line followed by the
    # wakeup times. The ambiguity argument has also aged out: silence is the session's normal signal for "nothing to do" rather than something it has to guess about. The line is dropped from every emit path; a guide with real rows, and the unavailable-guide bug report, are both untouched.
    guide_empty = guide == M.GUIDE_EMPTY
    if guide_empty:
        guide = ""
    # Every block path appends the guide as a trailing section; this keeps the separator with the content, so a suppressed guide leaves no blank tail.
    guide_tail = "" if guide_empty else "\n\n" + guide
    # THE NEXT WAKEUPS SECTION USED TO RIDE THE GUIDE HERE, and it is deleted rather than shortened (operator, 2026-08-04: "we don't need to print next wakeup times. We should just track the hook moments and notify/warn when needed. let's go for efficient ai context usage"). It printed every scheduled task's next firing and prompt label on EVERY full stop, which is a recurring
    # context cost for a fact that is already in the harness and that no reader ever had to act on. The schedules are still tracked -- the cron-shape checks, the loop-death detector and the judge's loop line all read session_crons directly -- and the one genuinely actionable thing the section carried is now its own warning (broken_schedules, below), which
    # is silent when there is nothing wrong.

    # ---- v13: keyed, tiered violations (operator, 2026-07-31: "single and focused message at a time"). Each entry is (key, always, text) -- KEEP THE TUPLE 3-WIDE; six unpack sites below depend on it, and the priority ladder is derived from the key rather than carried as a fourth field precisely so that stays true. `always` marks the INVARIANT tier, which is never rotated away;
    # everything else rotates one per stop, ordered by the ladder at PRIORITY_LADDER above.
    #
    # THE ADMISSION RULE FOR `always=True`, written down because it was
    # previously only implied and three checks violated it while nobody could point at the sentence they broke. A check is an INVARIANT iff at least one of these holds:
    #
    # I1 COMPUTE-TIME BUDGET. The producer spends a latch, bumps a counter, or pays for an API call while computing its text. Hiding that text spends the budget on a line nobody read. (`plan-fidelity` pays for a
    #       model call; `submodule` and `solo-grind` stamp a suppression window.)
    #
    # I2 SOMEONE ELSE PAYS. The remedy is owed to a party that cannot observe this session's silence -- a teammate whose finished report sits unread, a worker owed its status.
    #
    # I3 HOOK INTEGRITY. The hook or a gate cannot see, so its silence is not evidence and nothing below it can be trusted.
    #
    # COROLLARY THAT KEEPS THE TIER SMALL: a check qualifying ONLY under I1 should have its latch moved to display time rather than be promoted -- see `submodule` and `solo-grind`, which now stamp only on the stop that actually showed them. And when several invariants are outstanding at once, at most ALWAYS_FULL_MAX are quoted in full and the rest are NAMED; the tier buys
    # un-rotatability, not unlimited column inches.
    violations = []

    # Checks whose text is carried verbatim through a cadence pause. The rule is not "important" -- every check here is important -- it is WHO PAYS for the silence. These are the ones where somebody else is already blocked, so a bare label tells this session to stand down while telling the waiting party nothing at all.
    #
    # DERIVED FROM THE LADDER SINCE 2026-08-28, not hand-listed: a hand-listed set left the checks where another party pays ROTATABLE, so each could be starved 23 keys deep by a check that had nothing to do with anyone else. "Somebody else is blocked" is now a TIER, and the carry list reads it.
    # Anything the ladder calls T_OWED is carried, with no second place to remember to add it.
    def carried_through_pause(key):
        return check_tier(key) == T_OWED

    def vadd(key, always, text, subject=None, latch_min=None):
        # IDEMPOTENCE (agent/plans/PLAN-stop-hook-rulings-campaign.md section 3). A check that names WHAT it is about (`subject`, a string or a list of strings) is suppressed BEFORE it reaches `violations` when a live operator ruling covers every subject, or when the same subject set was surfaced less than `latch_min` minutes ago. Appending first and latching later was the
        # three-identical-stops mechanism: a non-empty list blocks whether or not the text won rotation.
        if subject is not None and vsuppress(key, subject, latch_min):
            return
        violations.append((key, always, text))

    # Keys whose display latch is a subject signature: spent when the key is SURFACED at all, quoted OR named in the rotating tail, because the named line carries the subject on its first line. The older one-shot latches (`solo-grind`) still spend only when quoted.
    vsig_keys = set()

    def vsuppress_count(key, why):
        row = state_doc.setdefault("vsuppressed", {}).setdefault(key, {})
        row[why] = int(row.get(why) or 0) + 1
        row["last"] = C.stamp_now()

    def vsuppress(key, subject, latch_min):
        """True when this subject is ruled on or unchanged inside its window. Every error is False, the pre-ruling behaviour: the check fires."""
        try:
            subjects = [subject] if isinstance(subject, str) else [str(s) for s in subject]
            if not subjects:
                return False
            if wl_ruling is not None and all(
                wl_ruling.settled(root, key, wl_ruling.subject_sig(s)) for s in subjects
            ):
                vsuppress_count(key, "ruled")
                return True
            sig = hashlib.sha1("\n".join(sorted(subjects)).encode("utf-8")).hexdigest()[:16]
            seen = (state_doc.get("vsig") or {}).get(key) or {}
            if latch_min and seen.get("sig") == sig:
                age = C.stamp_age_min(seen.get("at"))
                if age is not None and age < latch_min:
                    vsuppress_count(key, "unchanged")
                    return True
            vsig_keys.add(key)
            display_latch[key] = lambda: state_doc.setdefault("vsig", {}).__setitem__(
                key, {"sig": sig, "at": C.stamp_now()}
            )
            return False
        except Exception as exc:
            note_read_failure("verdict-suppress", exc)
            return False

    def vsig_clear(key):
        with contextlib.suppress(Exception):
            (state_doc.get("vsig") or {}).pop(key, None)

    # ---- LATCHES THAT MUST BE SPENT AT DISPLAY TIME, NOT COMPUTE TIME.
    #
    # A handful of checks suppress themselves after speaking once: `submodule` writes a time-boxed `vsig` window (through vadd's subject= door), `solo-grind` writes `solognd` and never asks again. Both used to stamp that state inside their vadd block -- i.e. on the stop that COMPUTED them, whether or not the session ever saw a word of it. So a rotation miss (or, since the cadence landed, a paused stop)
    # silently opened a suppression window for a message nobody read, and the mechanism was strictly worse than having no latch at all: it went quiet about a real pointer AND left no trace of having done so.
    #
    # This is the tier comment's I1 corollary in code. Rather than promote these two to the invariant tier -- which would fix the swallowing by making them unskippable, at the cost of the scarcity that tier depends on -- the latch moves to the moment the text is actually rendered. Register the mutation here; `spend_display_latches` runs it for the keys this stop really shows.
    display_latch = {}

    def spend_display_latches(keys):
        for key in keys:
            fn = display_latch.pop(key, None)
            if fn is not None:
                fn()

    ns.update(
        R.exports(
            locals(),
            (
                "carried_through_pause",
                "display_latch",
                "exc",
                "guide",
                "guide_empty",
                "guide_tail",
                "spend_display_latches",
                "vadd",
                "violations",
                "vsig_clear",
                "vsig_keys",
            ),
        )
    )


def _lead_covered_now(ns):
    """True when `wl_leasehelp.lead_covered` holds at this stop (R20261122.1): a running background task of this session, the wake-up timer included, will wake the lead, so `worker:lead` is a live lease target. A reader that raises reads as not covered."""
    try:
        running = list(ns.get("live_bg") or []) + list(ns.get("_wakers") or [])
        return wl_leasehelp.lead_covered(running, ns.get("bg_verdicts") or {})
    except Exception as exc:
        note_read_failure("roster-lead-covered", exc)
        return False


@R.segment("roster")
def _stop_roster(ns):
    """Segment "roster" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _loop = ns["_loop"]
    _roster = ns["_roster"]
    display_latch = ns["display_latch"]
    event = ns["event"]
    fold = ns["fold"]
    me8 = ns["me8"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    worklist = ns["worklist"]
    # ---- THE PARALLEL-WRITER ROSTER'S DEFECTS (wl_roster), in the ALWAYS tier: never rotated away, and they defeat the cadence pause (guard A). The 20-minute ping is checked in EVERY roster state; honesty only decides what is suppressed further down. Every remedy printed is an action the session completes alone.
    if _roster is not None:
        _rrows = wl_roster.defect_rows(_roster)
        # ONE KEY FOR "NO EVIDENCE" (operator ruling 2026-09-24, "Evidence counts as status"): the roster reads transcript growth and in-flight tool calls as status itself, so a worker still owing one after that is exactly a silent worker. `roster-status` is gone.
        _no_evidence = set(_roster["silent"]) | set(_roster["status_due"])
        if _no_evidence:
            vadd(
                "roster-silent",
                True,
                M.V_ROSTER_SILENT
                % (len(_no_evidence), wl_roster.STATUS_PING_MIN, _rrows["silent"], me8),
            )
        if _roster["unleased"]:
            vadd(
                "roster-unleased",
                True,
                M.V_ROSTER_UNLEASED % (len(_roster["unleased"]), _rrows["unleased"], me8),
            )
        if _roster["leased_dead"]:
            vadd(
                "roster-dead",
                True,
                M.V_ROSTER_DEAD % (len(_roster["leased_dead"]), _rrows["dead"], me8, me8)
                + (M.V_ROSTER_DEAD_LEAD % me8 if _lead_covered_now(ns) else ""),
            )
        if _roster.get("queue_start"):
            vadd(
                "queue-slot",
                True,
                M.V_QUEUE_SLOT
                % {
                    "startable": len(_roster["queue_start"]),
                    "queued": _roster["queued"],
                    "ids": ", ".join("#" + i for i in _roster["queue_start"]),
                    "me": me8,
                    "held": queue_held_lines(_roster, fold, root),
                },
            )
        # THE STOP-SIDE BACKSTOP OF block_plan_concurrency (agent/plans/PLAN-plan-priority-concurrency.md section 5c): two live writers whose plans break a mutex or share files, counted from the authoritative event.
        if _roster.get("plan_conflicts"):
            vadd(
                "roster-concurrency",
                True,
                M.V_ROSTER_CONCURRENCY
                % (
                    len(_roster["plan_conflicts"]),
                    "\n".join(
                        "    writer %s serving %s: %s"
                        % (aid, ", ".join(plans) or "(no plan)", "; ".join(lines))
                        for aid, plans, lines in _roster["plan_conflicts"]
                    ),
                    me8,
                ),
            )

    # AGENTS AN API ERROR KILLED (wl_roster_resume, operator 2026-11-24): a hook cannot resume a sub-agent, so the block names each one with the SendMessage line that does, until the transcript shows it was sent. Computed in every roster state, independent of `_roster`, because a dead agent is exactly the one the harness no longer lists as running.
    try:
        import wl_roster_resume

        _dead_api = wl_roster_resume.stop_rows(event, session_id)
        if _dead_api:
            vadd(
                "resume-dead-agent",
                True,
                M.V_RESUME_DEAD % (len(_dead_api), wl_roster_resume.render(_dead_api)),
            )
    except Exception as exc:
        note_read_failure("resume-dead-agent", exc)

    # A RED NOT ROUTED TO ITS WRITER (operator ruling #c5ade565 (c)): a repair brief names writers of this session and none of them got a SendMessage since it was written.
    try:
        _red_unrouted = red_unrouted_stop_rows(event, session_id, root)
    except Exception as exc:
        _red_unrouted = []
        note_read_failure("red-unrouted", exc)
    # AN OPEN RED AREA WITH NO OWNER (item #04927d5f): the same key orders a writer onto it.
    try:
        _red_unowned = red_unowned_stop_rows(root, getattr(fold, "items", None) or ())
    except Exception as exc:
        _red_unowned = []
        note_read_failure("red-unrouted", exc)
    # A DEFERRED LEASE OR A POST-LANDING FINDING NOT ROUTED TO ITS AUTHOR (PLAN-writer-chains-and-floor.md WC7): the same key orders the resume.
    try:
        _resume_author = resume_author_stop_rows(
            event, session_id, root, getattr(fold, "items", None) or ()
        )
    except Exception as exc:
        _resume_author = []
        note_read_failure("red-unrouted-author", exc)
    if _red_unrouted or _red_unowned or _resume_author:
        vadd(
            "red-unrouted",
            False,
            "\n\n".join(
                filter(
                    None,
                    (
                        _red_unrouted and red_unrouted_text(_red_unrouted),
                        _red_unowned and red_unowned_text(_red_unowned, me8),
                        _resume_author and resume_author_text(_resume_author),
                    ),
                )
            ),
            subject=[path for path, _w in _red_unrouted]
            + ["area:%s" % row["area"] for row in _red_unowned]
            + [row["subject"] for row in _resume_author],
        )

    # THE TWO BRANCHES OUT OF STEP (operator rulings ASKED 2026-12-05): a landing commit the development branch lacks or cannot take, or a red landing gate a development commit fixed. A FLOOR key, read in both trees; the trial behind it is cached per tip triple, so an unchanged stop reads one file.
    try:
        _branch_sync = branch_sync_block(root)
        if _branch_sync:
            vadd("branch-sync", False, _branch_sync)
    except Exception as exc:
        note_read_failure("branch-sync", exc)

    # TICKS A WRITER REPORTED, READY TO APPLY (wl_planbox's pending-tick queue, filled at SubagentStop): every lease commit landed, or none named (`ready`), or the box was ticked by hand since (`closed`). A closed row stays queued and counted until `--apply-ticks --write` retires it (wl_cli.py marks it applied as `closed`), so the block holds until then by design and only a retired row stops it.
    _tick_verdicts = None
    try:
        import wl_planbox

        _tick_verdicts = [
            (r, wl_planbox.readiness(root, r)) for r in wl_planbox.pending_rows(root, me8)
        ]
        _ready = [r for r, v in _tick_verdicts if v[0] in ("ready", "closed")]
        if _ready:
            vadd("ready-ticks", False, M.V_READY_TICKS % (len(_ready), me8))
    except Exception as exc:
        note_read_failure("ready-ticks", exc)

    # TICKS A LANDING KEPT (worklist #a43284ad): since commit 4060fe175c a landing keeps a refused pending-tick row (an investigation owed, or a row of no writer of that landing) and names it only in its log's `kept:` line. Each such row is named here once per context, and again when its refusal changes; the latch is spent at display time (`display_latch`), so a stop that rotated the block away names it on the next one. Not read when the queue itself could not be read: that failure is recorded above.
    if _tick_verdicts is not None:
        try:
            import wl_landqueue
            import wl_retro

            _kept = wl_landqueue.kept_ticks(_tick_verdicts)
            _kept_seen = state_doc.get("ticks_kept")
            _kept_epoch = int(wl_retro.ctx().load_state(session_id).get("epoch") or 0)
            _kept_new = wl_landqueue.kept_unnamed(_kept, _kept_seen, _kept_epoch)
            if not _kept:
                state_doc.pop("ticks_kept", None)
            if _kept_new:
                vadd(
                    "ticks-kept",
                    False,
                    M.V_TICKS_KEPT
                    % {
                        "count": len(_kept_new),
                        "rows": wl_landqueue.kept_rows(_kept_new),
                        "me": me8,
                    },
                )
                _kept_latch = wl_landqueue.kept_latch(_kept, _kept_new, _kept_seen, _kept_epoch)
                display_latch["ticks-kept"] = lambda: state_doc.__setitem__(
                    "ticks_kept", _kept_latch
                )
        except Exception as exc:
            note_read_failure("ticks-kept", exc)

    # STUCK SHELL-WAITERS (agent/plans/PLAN-writers-now-cadence.md WN4, wl_stuckshell): an agent waiting on a shell whose final report is captured, or whose shell outlived STUCK_SHELL_MIN, is not live; name it with its shell and both moves. Computed in every roster state, a roster that could not be built included.
    import wl_stuckshell

    _stuck_problems: list[str] = []
    _stuck = wl_stuckshell.stop_rows(
        event, session_id, problems=_stuck_problems, items=getattr(fold, "items", None)
    )
    if _stuck_problems:
        note_read_failure("stuck-shell", RuntimeError("; ".join(_stuck_problems)))
    # A stuck waiter whose shell does real work, or that an in-flight item holds a fresh lease on, is owned work: reported once, age-free, never a TaskStop order (the wl_bgsweep live-work rule). A shell that only waits blocks unless a fresh lease names it; an expired lease exempts nothing.
    wl_stuckshell.stop_check(
        _stuck,
        advise=stuck_shell_advise(worklist, session_id, state_doc),
        block=lambda rows: vadd(
            "stuck-shell",
            True,
            M.V_STUCK_SHELL
            % (len(rows), wl_stuckshell.STUCK_SHELL_MIN, wl_stuckshell.render(rows), me8),
        ),
    )

    # STUCK SUB-AGENTS (wl_stucksub, operator ruling 2026-12-05): a sub-agent with an armed shell the OS oracle calls a daemon (a holder alive while the agent is final or quiet past wl_roster.WAIT_HORIZON_MIN) or an orphan (no holder, no end marker, the agent's turn ended), or a Monitor armed past the horizon, is never woken by the harness. Filed under `roster-dead`, the dead-writer class: FLOOR at every effort level, kept by every stand-down profile. An agent the stuck-shell rows already name is left to them.
    import wl_stucksub

    _sub_problems: list[str] = []
    try:
        _stuck_subs = wl_stucksub.stop_rows(
            event, session_id, problems=_sub_problems, skip=[aid for aid, _r in _stuck]
        )
        if _stuck_subs:
            vadd("roster-dead", True, wl_stucksub.render(_stuck_subs, me8))
    except Exception as exc:
        note_read_failure("stuck-subagent", exc)
    if _sub_problems:
        note_read_failure("stuck-subagent-read", RuntimeError("; ".join(_sub_problems)))

    # The armed actions are judged here, before any check that stands down for them: a lease an arm covers is listed armed rather than blocking, with this stop's latch already applied.
    _armed = armed_world(ns)
    worktree_check(
        worklist,
        session_id,
        state_doc,
        fold,
        _roster,
        event,
        vadd,
        merged=_loop is not None and _loop.kind in (wl_prscope.MERGED, wl_prscope.ON_MAIN),
        armed=armed_lease_cover(_armed["arms"], C.utcnow(), _armed["blocks"]),
        background_wait=bool(ns.get("_in_bg_wait")),
    )
    # TICKED WITH UNLANDED COMMITS (operator ruling R4 of 2026-12-08, worklist #634790e4): a ticked item of this session whose bound lease still holds unlanded commits claimed a landing the records do not show, so it blocks under the unlanded-lease key until an open item tracks that landing again. A reading that raises is recorded as a read failure, never a pass in silence.
    try:
        import wl_landclaim

        _lc_rows = wl_landclaim.audit(root, fold.items, session_id)
        if _lc_rows:
            vadd(
                "worktree-unlanded",
                False,
                wl_landclaim.audit_text(_lc_rows, me8),
                subject=["ticked:%s:%s" % (r["item"], r["lease"]) for r in _lc_rows],
            )
    except Exception as exc:
        note_read_failure("landclaim-audit", exc)


@R.segment("wake-timer")
def _stop_wake_timer(ns):
    """Segment "wake-timer" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _bg_actionable = ns["_bg_actionable"]
    _bg_unknown = ns["_bg_unknown"]
    _mates_fresh = ns["_mates_fresh"]
    _wakers = ns["_wakers"]
    actionable_remains = ns["actionable_remains"]
    if "b" in ns:
        b = ns["b"]
    bg_facts = ns["bg_facts"]
    bg_verdicts = ns["bg_verdicts"]
    bgwait_due = ns["bgwait_due"]
    bgwait_next = ns["bgwait_next"]
    bgwait_prev = ns["bgwait_prev"]
    event_ok = ns["event_ok"]
    hook_file = ns["hook_file"]
    if "i" in ns:
        i = ns["i"]
    live_bg = ns["live_bg"]
    me8 = ns["me8"]
    open_items = ns["open_items"]
    root = ns["root"]
    stuck_fired = ns["stuck_fired"]
    stuck_n = ns["stuck_n"]
    stuck_why = ns["stuck_why"]
    vadd = ns["vadd"]
    # ---- THE WAKE-UP TIMER (wl_wake; operator 2026-10-03: "the stop hook should check the final step which is 'is stop hook wait triggered in the background?'"). Any background work still running and no timer among the live tasks: the stop would wait on tasks that, if they all hang, never re-invoke the session. INVARIANT, because a rotating or pausable key is exactly how
    # a session stops into that deadlock anyway, and in T_OWED beside bg-report: the work being waited on is the party owed a look.
    # An armed action still waiting on its trigger is a wait too (agent/plans/PLAN-armed-actions.md Design 5): a time, receipt or tick trigger has no task to exit, so with no timer the stop at which it holds never comes. The condition is `(live_bg or unfired arms) and not _wakers`.
    _unfired = armed_world(ns)["unfired"]
    # A timer task still listed whose lock says it is gone (fired, or its process died) covers nothing (wl_wake.dead_lock, R20261117.5).
    _fired_at = wl_wake.dead_lock(me8) if _wakers and (live_bg or _unfired) else None
    if _fired_at is not None:
        vadd(
            "wake-timer",
            True,
            M.V_WAKE_TIMER_FIRED
            % (
                time.strftime("%H:%MZ", time.gmtime(_fired_at)) if _fired_at else "an unknown time",
                wl_wake.harness_timeout_ms(),
                wl_wake.arm_command(me8),
            ),
        )
    elif live_bg and not _wakers:
        vadd(
            "wake-timer",
            True,
            M.V_WAKE_TIMER
            % (
                len(live_bg),
                ", ".join(
                    str(b.get("description") or b.get("id") or "?")[:60] for b in live_bg[:4]
                ),
                wl_wake.harness_timeout_ms(),
                wl_wake.arm_command(me8),
            ),
        )
    elif _unfired and not _wakers:
        # Only time-triggered arms and no task to wait on: the timer is aimed at the earliest of them (R20261202.5).
        _aim = wake_arm_minutes(_unfired) if not live_bg else None
        _aim_min = _aim or wl_wake.WAKE_DEFAULT_MIN
        vadd(
            "wake-timer",
            True,
            M.V_WAKE_TIMER_ARMS
            % (
                len(_unfired),
                ", ".join(wake_arm_label(rec, arm) for rec, arm in _unfired[:4]),
                wl_wake.harness_timeout_ms(_aim_min),
                wl_wake.arm_command(me8, _aim_min),
            ),
        )
    if bgwait_due:
        # A silent stream alone cannot distinguish "stuck" from "a poll loop that prints only at the end", so OS-verify before accusing: a worker whose process is confirmed alive is reported in those words. Fired live 2026-07-31 on a healthy `until ... completed` CI watch, 29 minutes silent by design. Alive is not the whole answer for a poll loop: past wl_pollwait.POLL_WAIT_MIN its row reads POLL WAITING on the loop's condition instead (2026-12-05).
        _bg_verd = bg_verdicts
        _rows: Any = []
        _mate_ids = {str(b.get("id") or "") for b in live_bg if b.get("type") == "teammate"}
        _subagent_ids = {str(b.get("id") or "") for b in live_bg if b.get("type") == "subagent"}
        _bg_by_id = {str(b.get("id") or ""): b for b in live_bg if isinstance(b, dict)}
        _bg_cwd = (ns.get("event") or {}).get("cwd")
        # Plan 1.3: a stream-less teammate row is accused only when the fresh-transcript count cannot cover the claimed roster (or cannot be read). No join names WHICH teammate is dead, so every teammate row carries the count.
        _mates_short = bool(_mate_ids) and (_mates_fresh is None or _mates_fresh < len(_mate_ids))
        for tid, desc, age, size, stale in bg_facts:
            if age is None:
                _mate_suffix = ""
                if tid in _mate_ids and _mates_short:
                    _mate_suffix = "  <- POSSIBLY STUCK: %s of %d teammate transcript(s) fresh" % (
                        "unknown" if _mates_fresh is None else str(_mates_fresh),
                        len(_mate_ids),
                    )
                elif tid in _subagent_ids:
                    # A subagent's `.output` is a symlink to its own transcript, so a missing stream is not "reports at completion": the join failed or the transcript is gone.
                    _mate_suffix = "  <- POSSIBLY STUCK: no transcript stream for this subagent"
                _rows.append(
                    "    %s (%s): no output stream yet (a teammate agent reports at completion)%s"
                    % (tid, desc, _mate_suffix)
                )
            else:
                _task = _bg_by_id.get(tid) or {}
                # A poll loop past wl_pollwait.POLL_WAIT_MIN is reported on its CONDITION, evaluated once where it is a read-only probe: an alive process proves the loop still loops, not that its wait can end (operator finding 2026-12-05).
                _poll = (
                    wl_pollwait.row_suffix(_task, age, _bg_cwd)
                    if _bg_verd.get(tid) == "confirmed"
                    else None
                )
                if _poll:
                    _suffix = _poll
                elif stale and _bg_verd.get(tid) == "confirmed":
                    _suffix = (
                        "  <- silent but its OS process is VERIFIED ALIVE"
                        " (a loop that prints only at the end is healthy)"
                    )
                elif stale:
                    # DO NOT soften this to "finished, or died". It was tried on 2026-09-04 after a completed one-shot command was accused, and cases 163f and 180e caught it within the hour: 163f's control KILLS a live worker and requires the verdict to flip back to POSSIBLY STUCK, which is the only proof the alive-detection is not vacuous. A vanished process is a DEAD WORKER
                    # and a FINISHED one-shot alike, and nothing here can tell them apart -- so the accusation stays and the reader disambiguates from the stream. The real defect behind the false positive is the harness reporting a completed task as `running`; see the v18 note above, same shape for teammates.
                    _suffix = "  <- POSSIBLY STUCK, investigate or restart"
                else:
                    _suffix = ""
                if not _poll:
                    _suffix = wl_pollwait.waits_on(_task, _bg_cwd) + _suffix
                _rows.append(
                    "    %s (%s): output last grew %dm ago, %d bytes%s"
                    % (tid, desc, age, size, _suffix)
                )
        if _bg_unknown:
            _mates = len([b for b in live_bg if b.get("type") == "teammate"])
            _rows.append(
                M.N_ROSTER_STALE
                % (
                    _mates,
                    _mates - _bg_unknown,
                    _bg_unknown,
                    str(pathlib.Path(__file__).resolve().parent / "worklist.py"),
                    me8,
                )
            )
        if _bg_actionable:
            vadd(
                "bg-report",
                True,
                M.V_BG_REPORT_TASKS
                % (
                    bgwait_prev or "never (this is the first one of this wait)",
                    bgwait_next,
                    wl_liveness.BG_REPORT_MIN,
                    len(live_bg),
                    len(_bg_actionable),
                    "\n".join("    task #%s %s" % a for a in _bg_actionable),
                    "\n".join(_rows),
                ),
            )
        else:
            vadd(
                "bg-report",
                True,
                M.V_BG_REPORT
                % (
                    bgwait_prev or "never (this is the first one of this wait)",
                    bgwait_next,
                    wl_liveness.BG_REPORT_MIN,
                    len(live_bg),
                    "\n".join(_rows),
                ),
            )
    if stuck_fired and actionable_remains:
        # TIER-ACCURATE HEADLINE. This used to assert "not one task changed status AND HEAD did not advance" for every tier, which is FALSE for the tasks-only tier: that one fires precisely BECAUSE commits do not count, so it fires while HEAD is moving. A blocker that overstates its own evidence teaches the session to distrust it.
        vadd(
            "stuck",
            True,
            M.V_STUCK
            % (
                M.STUCK_HEADLINES.get(stuck_why, "NOTHING HAS MOVED"),
                stuck_n,
                M.STUCK_DETAILS.get(stuck_why, ""),
            ),
        )
    if not event_ok:
        vadd("event-unparseable", True, M.V_EVENT_UNPARSEABLE % hook_file)
    if open_items:
        # An item naming a box a captured report names gets that report cited beside it (agent/plans/PLAN-tick-tracking.md Design 5, box T7).
        _oi_lines = ["    " + i for i in open_items]
        with contextlib.suppress(Exception):
            _oi_store = wl_report.store_root(root)
            _oi_entries = wl_report.read_index(_oi_store)
            _oi_lines = [
                "    "
                + i
                + "".join(
                    "\n      " + c for c in wl_roster.item_box_citations(i, _oi_entries, _oi_store)
                )
                for i in open_items
            ]
        vadd(
            "open-items",
            False,
            M.V_OPEN_ITEMS % (len(open_items), "\n".join(_oi_lines)),
        )
    ns.update(R.exports(locals(), ("_rows", "age", "b", "i", "tid")))


@R.segment("idle-stall")
def _stop_idle_stall(ns):
    """Segment "idle-stall" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    if "_rows" in ns:
        _rows = ns["_rows"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    in_flight = ns["in_flight"]
    last_msg = ns["last_msg"]
    live_bg = ns["live_bg"]
    me8 = ns["me8"]
    open_items = ns["open_items"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    # ---- v21 THE IDLE-STALL GATE, in the ALWAYS tier, directly beside the rotating `open-items` it backstops. It must not be rotated or paused: the whole failure is that `open-items` CAN be, so a copy of it in the same tier would buy nothing. Wrapped, because a stall detector that crashes a stop is worse than one that is absent -- on any exception the ordinary `open-items` block
    # above still stands.
    try:
        _stall_fired, _stall_why = idle_stall(
            state_doc, fold, session_id, open_items, live_bg, in_flight
        )
        _stall_claims = unblocked_claims(last_msg) if open_items else []
    except Exception as exc:
        note_read_failure("idle-stall", exc)
        _stall_fired, _stall_why, _stall_claims = False, "check raised", []
    if _stall_fired:
        _rows = "\n".join("    " + i for i in open_items[:8])
        if _stall_claims:
            # The tell rides the stall rather than becoming a second block: it is the same refusal with sharper evidence, and two always-tier messages saying one thing is how a gate teaches itself to be skimmed.
            _rows += "\n  and your own message says they are not blocked:\n" + "\n".join(
                "    " + c for c in _stall_claims
            )
        vadd("idle-stall", True, M.V_IDLE_STALL % (len(open_items), _rows, me8, me8, me8))
    elif _stall_claims:
        vadd(
            "unblocked-claim",
            True,
            M.V_UNBLOCKED_CLAIM % (len(open_items), "\n".join("    " + c for c in _stall_claims)),
        )
    ns.update(R.exports(locals(), ("_rows", "_stall_why", "exc")))


@R.segment("pending-ask")
def _stop_pending_ask(ns):
    """Segment "pending-ask" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    event = ns["event"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    last_msg = ns["last_msg"]
    me8 = ns["me8"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    # ---- v23 THE PENDING-ASK GATE (wl_admit.pending_ask), ALWAYS tier, and directly beside idle-stall because it is the same failure through a different door: a stop that yields the operator's turn without needing to. The detector, its regexes and its state signature all live in wl_admit -- this file is ~5,000 lines and is what every stop-gate change has to be read against, so it
    # gets the call site and the key and nothing else.
    #
    # ALWAYS, not rotating, for the reason case 214 pins: the cadence can pause a rotating check, and a PAUSED stop still ends the turn. Ending the turn is precisely the cost this gate exists to remove, so a rotating copy of it would buy nothing.
    #
    # WRAPPED, because a stall detector that crashes a stop is worse than one that is absent. On any exception the rest of the battery still stands.
    try:
        _pa_tools, _, _pa_op_at = wl_admit.turn_scan(event.get("transcript_path", ""))
        _pa_deferred = wl_admit.defer_created(state_doc, fold, session_id, _pa_op_at)
        _pa_fired, _pa_line = wl_admit.pending_ask(last_msg, _pa_tools, _pa_deferred)
    except Exception as exc:
        note_read_failure("pending-ask", exc)
        _pa_fired, _pa_line = False, ""
    if _pa_fired:
        vadd("pending-ask", True, M.V_PENDING_ASK % (_pa_line, me8))
    ns.update(R.exports(locals(), ("exc",)))


@R.segment("sweep-moment")
def _stop_sweep_moment(ns):
    """Segment "sweep-moment" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    if "_stall_why" in ns:
        _stall_why = ns["_stall_why"]
    if "d" in ns:
        d = ns["d"]
    deferred = ns["deferred"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    in_flight = ns["in_flight"]
    live_bg = ns["live_bg"]
    open_items = ns["open_items"]
    vadd = ns["vadd"]
    # ---- THE SWEEP PROMPT, and its whole value is WHEN it fires.
    #
    # Not on a stall (idle-stall owns that), not on every stop (a prompt that fires always is a prompt that gets skimmed). It fires at the one moment that is genuinely cheap: the queue is EMPTY, nothing is in flight, and something just left the open state -- i.e. work finished cleanly and the session is about to walk away with its context still warm.
    #
    # That is exactly when the findings noticed in passing get abandoned. The operator had to ask for them by hand ("let's also fix all what you've found on the way") after a session reported several and fixed none. Rediscovery costs a whole session; asking here costs one line.
    #
    # ROTATING, not always: it is a nudge, not a refusal, and "there was nothing" is a complete answer.
    try:
        # COUPLED TO idle_stall'S EARLY-RETURN TEXT, and said out loud because the first version of this line looked for "closed" -- a word that string never contains -- so the prompt could never have fired. A silently vacuous nudge is worse than no nudge. The test below pins both halves, so changing that string turns a test red instead of turning this check off.
        _just_closed = "left the open state" in str(_stall_why or "")
        _sweep_moment = (
            not open_items and not in_flight and not live_bg and bool(fold) and _just_closed
        )
    except Exception as exc:
        note_read_failure("sweep-moment", exc)
        _sweep_moment = False
    if _sweep_moment:
        vadd("sweep-moment", False, M.V_SWEEP_MOMENT % "an item this turn")

    undefaulted = [d for d in deferred if not C.DEFAULT_TOKEN.search(d)]
    if undefaulted:
        vadd(
            "undefaulted",
            False,
            M.V_UNDEFAULTED % (len(undefaulted), "\n".join("    " + d[:150] for d in undefaulted)),
        )
    ns.update(R.exports(locals(), ("exc",)))


@R.segment("defer-expired")
def _stop_defer_expired(ns):
    """Segment "defer-expired" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    deferred_recs = ns["deferred_recs"]
    me8 = ns["me8"]
    if "r" in ns:
        r = ns["r"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    # ---- v10 AUTONOMY: a DEFAULT past its window is EXECUTED, not restated. The operator: "usually I went through the 'Recommended' action". So the recommendation IS the decision once the window closes; the block demands the execution (bounded per stop, so a migrated backlog drains as a queue rather than a wall). Fresh deferrals still just report.
    expired = [
        r
        for r in deferred_recs
        if C.DEFAULT_TOKEN.search(r["line"])
        and (C.stamp_age_min(r.get("upd", "")) or 0) >= S.DEFER_WINDOW_MIN
    ]
    # A corroborated `execute_default` from wl_defersettle joins this same demand early: a standing rule already requires the DEFAULT, so the window has nothing left to wait for. Suppressed: an advisory must never wedge a stop.
    with contextlib.suppress(Exception):
        expired += wl_defersettle.accelerated(state_doc, deferred_recs, expired)
    # A DEFAULT that cannot run yet is not demanded yet: the clock, not the operator, holds it.
    expired = [r for r in expired if not C.not_before_pending(r["line"], r.get("upd", ""))]
    # A fired DEFER-CLOSED arm already names the held action for its deferral, so this demand stands down for it while `armed-action-due` blocks (agent/plans/PLAN-armed-actions.md Design 6); once the arm is started or disarmed the deferral is demanded here again.
    _armed = armed_world(ns)
    _defer_armed = armed_defer_cover(_armed["due"], _armed["blocks"])
    expired = [r for r in expired if r["id"] not in _defer_armed]
    if expired:
        shown = expired[: S.DEFER_EXEC_PER_STOP]
        vadd(
            "defer-expired",
            False,
            M.V_DEFER_EXPIRED
            % (
                len(expired),
                S.DEFER_WINDOW_MIN,
                "\n".join(
                    "    #%s %s%s"
                    % (
                        r["id"],
                        S.brief_text(r, 150),
                        (" [%s]" % problem) if problem else "",
                    )
                    for r in shown
                    for problem in [C.not_before_problem(r["line"], r.get("upd", ""))]
                ),
                ""
                if len(expired) <= len(shown)
                else "    (and %d more, held back so this drains %d per stop)\n"
                % (len(expired) - len(shown), S.DEFER_EXEC_PER_STOP),
                me8,
            ),
        )
    ns.update(R.exports(locals(), ("expired", "r", "shown")))


@R.segment("armed-actions")
def _stop_armed_actions(ns):
    """Segment "armed-actions" of run_stop (wl_stopregistry.REGISTRY; agent/plans/PLAN-armed-actions.md Design 4): one `armed-action-due` block naming every arm of this session that fired, expired or went void and is not yet started, each with its one next step. Silent before the fire, and silent again after `--armed-start` or `--disarm`."""
    me8 = ns["me8"]
    root = ns["root"]
    vadd = ns["vadd"]
    # A sweep that raised fired nothing and left `due` empty; `armed_sweep` recorded it through note_read_failure, so the stop's one `check-read-failed` advisory names it and a blind armed check is not read as quiet.
    _armed = armed_world(ns)
    if _armed["due"]:
        _push_owed = functools.lru_cache(maxsize=1)(lambda: green_receipt_on_unpushed_head(root))
        vadd(
            "armed-action-due",
            False,
            M.V_ARMED_ACTION_DUE
            % (
                len(_armed["due"]),
                "\n".join(
                    armed_row_text(rec, arm, verdict, why, me8, root, _push_owed)
                    for rec, arm, verdict, why in _armed["due"]
                ),
            ),
            subject=[rec["id"] for rec, _a, _v, _w in _armed["due"]],
        )


@R.segment("defer-justify")
def _stop_defer_justify(ns):
    """Segment "defer-justify" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    deferred_recs = ns["deferred_recs"]
    expired = ns["expired"]
    me8 = ns["me8"]
    if "r" in ns:
        r = ns["r"]
    if "shown" in ns:
        shown = ns["shown"]
    vadd = ns["vadd"]
    # ---- v12 JUSTIFICATION: a [?] must earn its seat. New deferrals are gated at --defer; the markdown inbox and older sessions can still park one without a WHY/HOW, so those are demanded once aged -- bounded, the same drain shape as the expired queue. Expired items are excluded: they already carry the stronger execute-the-DEFAULT demand above.
    expired_ids = {r["id"] for r in expired}
    unjustified = [
        r
        for r in deferred_recs
        if r["id"] not in expired_ids
        and C.DEFAULT_TOKEN.search(r["line"])
        and (C.stamp_age_min(r.get("upd", "")) or 0) >= S.JUSTIFY_AGE_MIN
        and not deferral_is_justified(r)
    ]
    if unjustified:
        shown = unjustified[: S.JUSTIFY_PER_STOP]
        vadd(
            "unjustified",
            False,
            M.V_UNJUSTIFIED
            % (
                len(unjustified),
                S.JUSTIFY_AGE_MIN,
                "\n".join(
                    "    #%s %s%s"
                    % (
                        r["id"],
                        S.brief_text(r, 150),
                        (" [%s]" % C.not_before_problem(r["line"], r.get("upd", "")))
                        if C.not_before_problem(r["line"], r.get("upd", ""))
                        else "",
                    )
                    for r in shown
                ),
                ""
                if len(unjustified) <= len(shown)
                else "    (and %d more, held back so this drains %d per stop)\n"
                % (len(unjustified) - len(shown), S.JUSTIFY_PER_STOP),
                me8,
                me8,
            ),
        )
    ns.update(R.exports(locals(), ("r", "shown")))


@R.segment("completion")
def _stop_completion(ns):
    """Segment "completion" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    event = ns["event"]
    if "exc" in ns:
        exc = ns["exc"]
    if "i" in ns:
        i = ns["i"]
    last_msg = ns["last_msg"]
    if "prev_ts" in ns:
        prev_ts = ns["prev_ts"]
    reg_done_tasks = ns["reg_done_tasks"]
    reg_marker = ns["reg_marker"]
    reg_new_ticks = ns["reg_new_ticks"]
    reg_state = ns["reg_state"]
    root = ns["root"]
    session_id = ns["session_id"]
    if "st" in ns:
        st = ns["st"]
    if "sub" in ns:
        sub = ns["sub"]
    if "t" in ns:
        t = ns["t"]
    vadd = ns["vadd"]
    # ---- I7: a completion claim must leave a RECORD (see wl_reggate) --------
    ev_ticks = [
        ev[:150]
        for _tid, _line, ev in reg_new_ticks
        if not completion_evidence(root, ev, event.get("transcript_path"))
    ]
    ev_tasks = []
    for i, sub in reg_done_tasks:
        row = next(
            (ln for ln in (last_msg or "").splitlines() if re.search(r"#%s\b" % re.escape(i), ln)),
            "",
        )
        if not (row and completion_evidence(root, row)):
            ev_tasks.append("#%s %s" % (i, sub))
    if ev_ticks or ev_tasks:
        vadd(
            "completion",
            False,
            M.V_COMPLETION_EVIDENCE
            % (
                ""
                if not ev_ticks
                else M.V_COMPLETION_TICKS % "\n".join("    " + t for t in ev_ticks),
                ""
                if not ev_tasks
                else M.V_COMPLETION_TASKS % "\n".join("    " + t for t in ev_tasks),
            ),
        )
    # Persist ONLY the transitions that passed: an unevidenced completion keeps its previous status in the marker, so it is re-detected and re-checked next stop rather than slipping through on a later block.
    if reg_state is not None and reg_state.get("head"):
        try:
            held = {t.split()[0].lstrip("#") for t in ev_tasks}
            prev_ts = reg_state.get("task_status") or {}
            new_ts = {
                i: st
                for i, (st, _s) in C.task_statuses(session_id, event.get("transcript_path")).items()
            }
            for i in held:
                if i in prev_ts:
                    new_ts[i] = prev_ts[i]
            if new_ts != prev_ts:
                reg_state["task_status"] = new_ts
                wl_reggate.save_reggate(reg_marker, reg_state)
        except Exception as exc:
            note_read_failure("reggate-task-status", exc)
    ns.update(R.exports(locals(), ("exc", "i", "t")))


@R.segment("work-gate")
def _stop_work_gate(ns):
    """Segment "work-gate" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    if "_age" in ns:
        _age = ns["_age"]
    fold = ns["fold"]
    if "r" in ns:
        r = ns["r"]
    session_id = ns["session_id"]
    vadd = ns["vadd"]
    worklist = ns["worklist"]
    # ---- THE WORK GATE. A brief goes stale when the WORLD moves, not when the clock does: a sentence that still describes what this session is doing is still true at 91 minutes, and demanding a rewrite of an accurate sentence is noise that
    # trains the reader to dismiss the check. Same contract the STATE.md check already runs on, and the same signature, so the two cannot disagree about whether anything happened.
    #
    # Only the STALE verdict is gated. "missing" still fires unconditionally: a session that never briefed is invisible to its peers no matter how quiet the world is, and that is the case the roster exists for.
    #
    # Note this does NOT touch sole_live_session, which reads the brief's raw timestamp rather than this verdict, so the liveness oracle keeps its wall-clock meaning while the nag stops firing on an unchanged world. ---- INTENT (plan section 4). Two effects, both deliberately small.
    _intent, _intent_expired = S.live_intent(worklist, session_id)
    # v18 THE EXPIRED INTENT THAT COVERED NOTHING OPEN. V_INTENT_EXPIRED tells the reader "what it covered is still outstanding" -- and the check never verified that. It fired live on an intent whose ONE covered item had been ticked with evidence, so the message asserted something demonstrably false. A check that says the wrong thing is worse than one that stays quiet: it trains
    # the reader to skim the whole battery.
    #
    # Firing is SUPPRESSED only when every covered id resolves to a closed item. Two cases keep it firing on purpose: an intent that named NOTHING (absence of a claim is not proof the claim was met), and a covered id this fold cannot resolve (unreadable is not the same as done -- the V_PR_UNREADABLE rule).
    _cov_ids = list(_intent_expired.get("covers") or []) if _intent_expired else []
    _by_id = {r["id"]: r for r in fold.items}

    def _cover_still_open(cid):
        r = _by_id.get(cid)
        return r is None or r.get("state") in (" ", "?", ">")

    _intent_all_closed = bool(_cov_ids) and not any(_cover_still_open(c) for c in _cov_ids)
    if _intent_expired is not None and not _intent and not _intent_all_closed:
        _cov = ", ".join(_intent_expired.get("covers") or []) or "(nothing named)"
        _when = C.parse_stamp(str(_intent_expired.get("at") or ""))
        _age = int((C.utcnow() - _when).total_seconds() / 60.0) if _when else 0
        vadd(
            "intent-expired",
            False,
            M.V_INTENT_EXPIRED
            % (
                str(_intent_expired.get("text") or "")[:200],
                _age,
                int(_intent_expired.get("min") or 0),
                _cov,
            ),
        )
    ns.update(R.exports(locals(), ("_intent", "r")))


@R.segment("plan-drift")
def _stop_plan_drift(ns):
    """Segment "plan-drift" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    root = ns["root"]
    session_id = ns["session_id"]
    vadd = ns["vadd"]
    # ---- PLAN DRIFT. Binds the session to its own committed design record. Costs one glob plus the first 10 lines of each non-done plan, and only on a branch that HAS a plan directory: a project not using the convention pays the glob and nothing else. Rotating tier, not always: a stale plan is a real debt but never an integrity failure, and it must not outrank the checks that
    # stop work being abandoned. NOT gated on something_remains, and that was a real bug in the first cut. `something_remains` means open ITEMS, not an unfinished message, so gating on it meant a session that had ticked everything was never told its plan was stale -- which is precisely the moment it matters most: the work is finished and the committed record still says `executing`.
    # The exit is satisfiable either way (edit the plan, or set its Status), so this cannot become a nag with no way out.
    try:
        _pdrift = plan_drift_rows(root, fold, session_id)
    except Exception as exc:
        note_read_failure("plan-drift", exc)
        _pdrift = []
    if _pdrift:
        # CAPPED, with the remainder COUNTED rather than dropped: twelve rows in one block is a context bomb, and the no-silent-caps doctrine says a gate that truncates must say what it truncated or it reads as "that is all of them". Newest-first, so the plans nearest the work lead.
        _shown = _pdrift[:PLAN_DRIFT_MAX]
        _rest = len(_pdrift) - len(_shown)
        vadd(
            "plan-drift",
            False,
            M.V_PLAN_DRIFT
            % (
                len(_pdrift),
                "\n".join("    %s  [Status: %s]" % (rel, st) for rel, st in _shown)
                + ("\n    + %d more, same verdict" % _rest if _rest else ""),
            ),
        )
    ns.update(R.exports(locals(), ("exc",)))


@R.segment("plan-file")
def _stop_plan_file(ns):
    """Segment "plan-file" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _loop_plans = ns["_loop_plans"]
    _on_loop = ns["_on_loop"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    if "r" in ns:
        r = ns["r"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    worklist = ns["worklist"]
    # ---- PLAN FILE vs WORKLIST (wl_planfile). The sibling of plan-drift above: that one asks "has the plan gone stale against the work", this one asks "are the plan's own checkbox TASKS tracked at all". Different questions, and neither implies the other -- a plan can be freshly rewritten and still have eighteen boxes nothing tracks, which is exactly what was measured on
    # agent/plans/PLAN-secret-namespace-migration.md on 2026-09-02.
    #
    # AN ADVISORY, NOT A `vadd`, and the reason is a deadlock rather than politeness: a plan carrying 18 open tasks would, as a block, refuse every turn of every session in this repo until a multi-week migration finished. See wl_planfile's design note 1. The queue also supplies the whole noise
    # policy for free -- OUTQ_PER_STOP=3, plus outq_add's content signature,
    # which re-fires the moment the untracked set changes and otherwise stays quiet for REPORT_REFRESH_MIN.
    #
    # PRIORITY 2, alongside the other real advisories and above the agent hint at 3: the operator asked for this specifically, so it should not queue behind a suggestion, but it must not outrank a report a peer is blocked on at 1. ONE plan per stop, the newest with findings, remainder counted.
    try:
        _pf_rows, _pf_unread = wl_planfile.plan_rows(
            root, plan_records(root), fold, session_id, plan_owner
        )
        # ON THE LOOP, ONLY THE LIVE PLAN SET (agent/plans/PLAN-stop-hook-one-plan-scope.md Design 5, widened by operator ruling #48709b8c to every Promoted plan): an adoption of a plan outside it is queued with every other plan, counted in the N_PR_SCOPE line.
        if _on_loop:
            _pf_rows = [r for r in _pf_rows if r["rel"] in _loop_plans]
        if not _pf_rows:
            # A finished plan has no row at all, so the empty-text drop below never ran for exactly the plan that had just closed; 4d9ea38b0 put it there and the stale "29 open box(es), 0 ticked" kept being delivered.
            outq_drop(state_doc, "plan-tasks")
        if _pf_rows:
            # S2: up to PLAN_PLANS_SHOW plans, sharing ONE quote budget. `render_all` owns both the cap and the remainder line that `render`'s n_more_plans used to carry, so the call site no longer does that arithmetic. THE ORDER, distinct from the advisory below and keyed apart from it on purpose: `plan-tasks` must never become a `vadd` (test-planfile.py pins that), because a plan
            # a session merely OWNS can carry eighteen boxes and would wedge every turn. A plan the session ADOPTED is different in kind -- the adoption is a committed sentence saying it is being executed -- and it blocks only while boxes are untracked or stale, so tracking them (or deferring, or handing the plan back) ends it in one turn.
            for _row in _pf_rows:
                if _row.get("census") or not (_row["untracked"] or _row["stale_open"]):
                    continue
                if not wl_planfile.is_adopted(root, _row["rel"]):
                    continue
                _gap = list(_row["untracked"]) + list(_row["stale_open"])
                vadd(
                    "plan-adopted",
                    False,
                    M.V_PLAN_ADOPTED
                    % {
                        "rel": _row["rel"],
                        "n_open": _row["n_open"],
                        "n_gap": len(_gap),
                        "recipes": "\n".join(
                            # shlex.quote, not a hand-made "...": a box text opening with `("` broke the copied command on 2026-10-03, and a (text, sig) tuple printed its repr as the item text.
                            "    .claude/hooks/stop/worklist.py --add %s %s"
                            % (
                                session_id[:8],
                                shlex.quote(
                                    wl_planfile._quote(
                                        t if isinstance(t, str) else (t[0] if t else "")
                                    )
                                ),
                            )
                            for t in _gap[:3]
                        )
                        + (
                            "\n    + %d more, same verdict" % (len(_gap) - 3)
                            if len(_gap) > 3
                            else ""
                        ),
                        "me": session_id[:8],
                    },
                )
                break
            _pf_text = wl_planfile.render_all(_pf_rows, _pf_unread)
            if _pf_text:
                outq_add(worklist, session_id, state_doc, "plan-tasks", _pf_text, 2)
            elif not _pf_text:
                # The state it described has moved on. Without this a queued "29 open box(es), 0 ticked" kept being delivered stops after every box of that plan was ticked (2026-10-05), the way plan-pr-open and loop-next already drop theirs.
                outq_drop(state_doc, "plan-tasks")
    except Exception as exc:
        note_read_failure("plan-tasks", exc)
    ns.update(R.exports(locals(), ("_row", "exc", "r")))


@R.segment("next-plan")
def _stop_next_plan(ns):
    """Segment "next-plan" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _loop = ns["_loop"]
    _on_loop = ns["_on_loop"]
    if "e" in ns:
        e = ns["e"]
    if "exc" in ns:
        exc = ns["exc"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    worklist = ns["worklist"]
    # ---- THE NEXT PLAN (wl_backlog), read off agent/plans/QUEUE.md: Promoted first, then Generated (operator ruling 3, 2026-10-03). The loop state already computed it with the reader the merge gate and P-A1 share; off the loop it is computed here. ADVISORY, never a vadd: the loop's own post-merge push is `loop-next`.
    # ONE NEXT PLAN AT A TIME: a queued nomination of any other plan (an older stop's, or the retired per-session ranking's) is dropped before this stop's is added, so the queue never enumerates plans the loop is not starting next.
    _bl_key = ""
    try:
        _bl_candidate, _bl_reason, _bl_stats = wl_backlog.next_plan(
            root,
            nxt=_loop.next_plan if _loop is not None and _on_loop else None,
            exclude=_loop.plans if _loop is not None else (),
        )
        _bl_text = wl_backlog.render(_bl_candidate, _bl_reason, _bl_stats)
        if _bl_text:
            _bl_key = "plan-backlog:%s" % (_bl_candidate or _bl_stats).get("rel")
            outq_add(worklist, session_id, state_doc, _bl_key, _bl_text, 2)
    except Exception as exc:
        note_read_failure("plan-backlog", exc)
    _blq = _outq(state_doc)
    _blq["items"] = [
        e
        for e in _blq["items"]
        if not str(e.get("key") or "").startswith("plan-backlog:") or e.get("key") == _bl_key
    ]
    ns.update(R.exports(locals(), ("exc",)))


@R.segment("plan-set")
def _stop_plan_set(ns):
    """Segment "plan-set" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _loop_plans = ns["_loop_plans"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    live_bg = ns["live_bg"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    worklist = ns["worklist"]
    # ---- THE PR'S PLAN SET IS NOT FINISHED (wl_planenforce). The only BLOCKING plan push: `plan-tasks` asks whether a plan's boxes are TRACKED, `plan-backlog` names what comes NEXT, and this asks whether the PR's own plans are DONE. Scoped to the loop state's set, prerequisites first, with no ceiling (agent/plans/PLAN-stop-hook-one-plan-scope.md Design 5); off the loop the scope is empty and it is silent.
    # A BACKGROUND TASK OF THIS SESSION TURNS IT INTO AN ADVISORY: a writer on the box or a `ci-trace --wait` is the work happening, and the box count of one plan is the exit.
    try:
        # A [?] of this session declaring GATES: pr-plan-set holds the set while deferral_holds admits it (a DEFAULT, a recorded WHY, inside S.DEFER_WINDOW_MIN): the block stands down to the advisory, naming the deferral (wl_planenforce.GATE_TAG).
        def _pe_holds(r):
            return wl_planenforce.deferral_holds(
                r,
                C.stamp_age_min(r.get("upd", "")),
                S.DEFER_WINDOW_MIN,
                C.DEFAULT_TOKEN.search,
            )

        _pe_gate = wl_planenforce.gating_deferral(fold.items, session_id, C.owned_by_me, _pe_holds)
        # A box whose commits sit in a queued lease with a live drainer is in flight, though its `worker:land:<lease>` is never a live background task.
        _pe_inflight = wl_planenforce.landing_in_flight(
            fold.items,
            session_id,
            C.owned_by_me,
            __import__("wl_landqueue").queued_alive_at(root) if _loop_plans else (),
        )
        _pe_state, _pe_text, _pe_detail = wl_planenforce.evaluate(
            root,
            _loop_plans,
            session_id,
            live=bool(live_bg) or bool(_pe_gate),
            in_flight=_pe_inflight,
        )
        if _pe_gate and _pe_text:
            _pe_text = (
                "HELD BY #%s (%s): the operator's answer to that deferral, or its DEFAULT, moves this set.\n%s"
                % (
                    _pe_gate,
                    wl_planenforce.GATE_TAG,
                    _pe_text,
                )
            )
        if _pe_state == wl_planenforce.BLOCK and _pe_text:
            vadd("plan-unimplemented", False, M.V_PLAN_UNIMPLEMENTED % {"body": _pe_text})
        elif _pe_state == wl_planenforce.ADVISORY and _pe_text:
            outq_add(worklist, session_id, state_doc, "plan-pr-open", _pe_text, 2)
        if _pe_state != wl_planenforce.ADVISORY:
            # The advisory copy describes a stop that had live work; once the verdict is a block or silence it is stale.
            outq_drop(state_doc, "plan-pr-open")
    except Exception as exc:
        note_read_failure("plan-enforce", exc)
    ns.update(R.exports(locals(), ("exc",)))


@R.segment("landed-work")
def _stop_landed_work(ns):
    """Segment "landed-work" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    if "b" in ns:
        b = ns["b"]
    if "exc" in ns:
        exc = ns["exc"]
    me8 = ns["me8"]
    root = ns["root"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    vsig_clear = ns["vsig_clear"]
    # ---- LANDED WORK NOTHING HAS READ (agent/plans/PLAN-tick-tracking.md T10, widened by PLAN-box-lease-binding.md D5). A landed commit's Plan-Box trailer names a still-open box and no investigation row was taken at or after it (wl_boxaudit.bindings: LANDED-AWAITING-TICK), whether or not an older row exists; held for wl_boxaudit.OWED_STOPS stops in a row it blocks with each box's --box-judge line. A verdict drops the key. The bindings are cached per HEAD, lease pin set and inputs stamp.
    try:
        import wl_boxaudit

        _bo_memo, _bo_rows = wl_boxaudit.stop_check(
            state_doc.get("boxowed"), wl_boxaudit.uninvestigated_cached(root, me8)
        )
        state_doc["boxowed"] = _bo_memo
        _bo_fresh, _bo_stale = wl_boxaudit.live_judge_runs(me8, root) if _bo_rows else ([], [])
        _bo_rows, _bo_adv, _bo_note = wl_boxaudit.owed_split(_bo_rows, _bo_fresh, _bo_stale)
        if _bo_adv:
            outq_add(
                ns["worklist"],
                ns["session_id"],
                state_doc,
                "plan-box-owed",
                _bo_adv,
                1,
                refresh_min=10,
            )
        # A record of a batch landing that cannot be read stands nothing down and is named in the block (review 62bba439.1).
        _bo_batches, _bo_batch_bad = (
            wl_boxaudit.live_batch_lands(me8, root) if _bo_rows else ([], [])
        )
        if _bo_batches:
            outq_add(
                ns["worklist"],
                ns["session_id"],
                state_doc,
                "plan-box-owed",
                wl_boxaudit.batch_standdown_note(_bo_rows, _bo_batches),
                1,
                refresh_min=10,
            )
        elif _bo_rows:
            vadd(
                "plan-box-owed",
                False,
                M.V_PLAN_BOX_OWED
                % {
                    "n": len(_bo_rows),
                    "stops": wl_boxaudit.OWED_STOPS,
                    "rows": "\n".join(
                        "  %s\n    %s" % (line, cmd) for _k, line, cmd in _bo_rows[:8]
                    ),
                    "me": me8,
                }
                + ("\n" + _bo_note if _bo_note else "")
                + "".join(
                    "\nA batch landing could not be read: %s." % p for p in _bo_batch_bad[:3]
                ),
                subject=sorted(k for k, _l, _c in _bo_rows),
            )
    except Exception as exc:
        # A gate that raises says so: a bare pass here left plan-box-owed silently off (review 82fd346d.3).
        vadd(
            "plan-box-owed",
            False,
            "THIS IS A HOOK BUG: the plan-box-owed check failed: %s: %s"
            % (type(exc).__name__, str(exc)[:120]),
        )

    # A CONTINGENCY VERDICT IS OWED (PLAN-box-lease-binding.md D6): the deciding boxes of a `Trigger:` box are ticked and no `trigger` row says whether it fired, so the box stays held with nobody asked.
    try:
        import wl_boxready

        _cv = wl_boxready.verdicts_due(root, me8)
        if _cv:
            vadd(
                "contingency-verdict-due",
                False,
                M.V_CONTINGENCY_VERDICT_DUE
                % {
                    "n": len(_cv),
                    "rows": "\n".join("  %s\n    %s" % (line, cmd) for _k, line, cmd in _cv[:8]),
                },
                subject=sorted(k for k, _l, _c in _cv),
            )
    except Exception as exc:
        vadd(
            "contingency-verdict-due",
            False,
            "THIS IS A HOOK BUG: the contingency-verdict-due check failed: %s: %s"
            % (type(exc).__name__, str(exc)[:120]),
        )

    pstate, pahead, pref = wl_ci.publish_divergence(root)
    if pstate == "stale-local":
        vadd("stale-local", False, M.V_STALE_LOCAL % (pref, pahead))
    if pstate == "diverged":
        vadd("diverged", False, M.V_DIVERGED % (pref, pahead, pref))
    # Before the PR checks, because a moved pointer changes what the PR IS.
    moves = wl_ci.submodule_pointer_moves(root)
    # The pre-ruling latch's litter in a state doc written before this change; nothing reads it any more.
    state_doc.pop("subptr", None)
    if moves:
        # ONE SUBJECT PER (path, target sha), through vadd's subject= door (agent/plans/PLAN-stop-hook-rulings-campaign.md section 3). Suppressed BEFORE it reaches `violations` when every subject carries a live operator ruling (any session's, wl_ruling.settled) or when the same subject set was already shown less than SUBMODULE_LATCH_MIN ago. The window opens only on a stop that
        # SURFACED the text, quoted or named (the display latch), and a new sha is a new subject, so it fires at once.
        _sub_subjects = ["%s@%s" % (p, b) for p, _a, b, _w in moves]
        vadd(
            "submodule",
            False,
            M.V_SUBMODULE_POINTER
            % (
                len(moves),
                "; ".join("%s %s -> %s, %s" % (p, a, b, w) for p, a, b, w in moves),
                "\n".join(
                    "        worklist.py --rule %s submodule %s '<why>'" % (me8, s)
                    for s in _sub_subjects
                ),
            ),
            subject=_sub_subjects,
            latch_min=SUBMODULE_LATCH_MIN,
        )
    else:
        # Pointers match again (pushed, or reverted): drop the window so the next genuine move fires at once rather than inheriting a stale one.
        vsig_clear("submodule")
    ns.update(R.exports(locals(), ("b", "exc", "p")))


def commit_review_texts(root, state, review_view, items, session_id):
    """(block, malformed, note) of the per-commit review state `state` for the Stop hook: `wl_review.stop_texts` with this session's live `[>]` items as holders (`review_view` is `review_items`, which already demoted a dead worker's lease to `!`, so the block names one and the in-flight route runs as printed), and with the fix of an open finding that sits in an unlanded lease (`wl_worktrees.review_fixes`, read only while a finding would block) moved from the block to the note.
    This session's own records of `items` go to `review_fixes` too, so a `[>]` item whose `land:<lease>` worker waits on a lease still holding an unlanded commit carries the finding it names to the note even when no commit message names it.
    A reader that raises is recorded (`commit-review-lease-fixes`) and the finding keeps blocking; a lease a `land:` item names that cannot be read is recorded (`commit-review-land-items`) and its finding keeps blocking."""
    import wl_review

    holders = sorted(
        r["id"]
        for r in items
        if review_view.get(r["id"], ("",))[0] == ">" and C.owned_by_me(r.get("owner"), session_id)
    )
    fixes = {}
    open_ids = wl_review.open_blocking_ids(state)
    if open_ids:
        try:
            import wl_worktrees

            mine = [r for r in items if C.owned_by_me(r.get("owner"), session_id)]
            land_failures: list[str] = []
            fixes = wl_worktrees.review_fixes(root, open_ids, items=mine, failures=land_failures)
            if land_failures:
                note_read_failure(
                    "commit-review-land-items", RuntimeError("; ".join(land_failures))
                )
        except Exception as exc:
            note_read_failure("commit-review-lease-fixes", exc)
    return wl_review.stop_texts(
        state, holders=holders, lease_fixes=fixes, me=(session_id or "")[:8]
    )


@R.segment("ci-queue")
def _stop_ci_queue(ns):
    """Segment "ci-queue" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _loop = ns["_loop"]
    if "_rows" in ns:
        _rows = ns["_rows"]
    deferred = ns["deferred"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    last_msg = ns["last_msg"]
    live_bg = ns["live_bg"]
    me8 = ns["me8"]
    if "r" in ns:
        r = ns["r"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    worklist = ns["worklist"]
    # ---- v13: CI-queue backpressure (operator, 2026-07-31). Computed before the freshness check because a saturated queue changes what that check should say. A slack-granter must fail toward pressure: any error here reads as "unknown", which is exactly today's behavior.
    try:
        qstate, qdetail = wl_ci.ci_queue_state(root, worklist, session_id)
    except Exception as exc:
        note_read_failure("ci-queue-state", exc)
        qstate, qdetail = "unknown", None
    queue_note = ""
    # THE LIVE PR ARMS THEM TOO (agent/plans/PLAN-stop-hook-one-plan-scope.md Design 4): on a `live` loop state the PR's branch is the ref when the explicit WORKLIST_PUBLISH_REF override names none. `owned` lifts ci_trouble's multi-session skip only when the PR's own plan names this session as Owner, so a peer's PR keeps the skip.
    _ci_ref, _ci_owned = ci_arming(root, session_id, _loop)
    fstate, fdetail = wl_ci.pr_body_freshness(root, ref=_ci_ref)
    pr_stale_folded = False
    if fstate == "stale":
        if qstate == "saturated":
            # Its whole rationale is saving a CI round; mid-jam there is no round to save yet. The reminder folds into the queue note below.
            pr_stale_folded = True
        else:
            vadd("pr-stale", False, M.V_PR_STALE % fdetail)
    elif fstate == "unreadable":
        if gh_outage(fdetail):
            note_read_failure("pr-freshness", RuntimeError(M.N_GH_OUTAGE % gh_outage(fdetail)))
        else:
            vadd("pr-unreadable", True, M.V_PR_UNREADABLE % fdetail)
    if qstate == "saturated" and qdetail:
        queue_note = M.N_CI_QUEUE % (
            qdetail.get("ref", "?"),
            qdetail.get("queued", 0),
            qdetail.get("newest_age_min", 0),
            M.N_CI_QUEUE_PR_STALE_LINE if pr_stale_folded else "",
        )
        # Class 0, volatile, and refresh_min=0 so the shown-ledger NEVER
        # suppresses it: a jam that is still a jam must say so on every stop. The change-or-window latch is for slow-moving advisories; applying it here would mute an actionable note for six hours after one showing.
        outq_add(worklist, session_id, state_doc, "ci-queue", queue_note, 0, refresh_min=0)
    # v10: CI trouble on the open PR. `live_bg` is already running-only, which ci_watch_armed relies on. ci_report is a non-blocking note; it rides the allow path AND is appended to the block body, so a downgraded CI failure cannot vanish behind an unrelated violation.
    # A hand-rolled CI watch blocks the turn. Structurally ABOVE ci_trouble because it needs no network at all: it reads the live background roster the caller already has. Unconditional by design -- see V_ADHOC_WATCH.
    try:
        _adhoc_id, _adhoc_blob = wl_ci.adhoc_watch(live_bg)
    except Exception as exc:
        _adhoc_id, _adhoc_blob = "", ""
        vadd(
            "adhoc-watch-broken",
            True,
            "THIS IS A HOOK BUG: adhoc_watch failed: %s: %s" % (type(exc).__name__, str(exc)[:120]),
        )
    if _adhoc_id:
        vadd("adhoc-watch", True, M.V_ADHOC_WATCH % (_adhoc_id, _adhoc_blob))

    # The CI-published verdict (PLAN-ci-verdict box D). ABOVE ci_trouble and outside its multi-session skip on purpose: that skip keeps one session from being BLOCKED over a peer's red, and this blocks nothing -- it is the one diagnosis CI already made, shown once per session per (sha, run, attempt) so no session re-derives it by hand.
    # Sticky: wl_civerdict marks the key seen when it builds the note, so the queue must hold the note until it is shown.
    _cv_note = wl_civerdict.note(root, worklist, session_id, ref=_ci_ref or "")
    if _cv_note:
        outq_add(worklist, session_id, state_doc, "ci-verdict", _cv_note, 1, sticky=True)

    # GitHub's own service status (operator request 2026-10-05). SECONDARY to the post-bash note: an outq entry is released on the allow path as a systemMessage and named in a block's digest, so it rides stops that already speak and never turns an allowed stop into a block by itself. Cache-only: `github_status.surface` never waits on githubstatus.com, it starts a detached refresh when the
    # cache is older than 15 minutes. `on_change=False` because the line carries the cache's age, which would otherwise re-enqueue it on every stop.
    try:
        _gh_line = github_status_line(session_id)
        if _gh_line.startswith("GITHUB RECOVERED"):
            # The degraded note is stale the moment GitHub recovers; the recovery itself is a one-shot, so sticky (held until shown, then gone).
            outq_drop(state_doc, "github-status")
            outq_add(worklist, session_id, state_doc, "github-recovered", _gh_line, 1, sticky=True)
        elif _gh_line:
            outq_add(worklist, session_id, state_doc, "github-status", _gh_line, 1, on_change=False)
        else:
            outq_drop(state_doc, "github-status")
    except Exception as exc:
        note_read_failure("github-status", exc)

    # Per-commit reviews (agent/plans/PLAN-per-commit-review.md section 7). Computed once from agent/reviews/<branch>/ and local git, no network. An open finding at or above `block_at` blocks (`commit-review`). A file that fails to parse or whose Body-Sig no longer matches blocks too (`commit-review-malformed`). Everything else is one advisory, and so is an open finding a leased `[>]` item names, while its writer works (wl_review.push_refusals still refuses it). The push guard enforces the same
    # state when this hook is disabled, so nothing here is the only line of defence.
    try:
        import wl_review

        _rv_items = review_items(fold.items, ns["_live_worker_ids"])
        _rv = wl_review.branch_state(root, wl_review.current_branch(root), items=_rv_items)
    except Exception as exc:
        _rv = None
        vadd(
            "commit-review-malformed",
            True,
            "THIS IS A HOOK BUG: wl_review.branch_state failed: %s: %s"
            % (type(exc).__name__, str(exc)[:160]),
        )
    if _rv is not None:
        _rv_block, _rv_bad, _rv_note = commit_review_texts(
            root, _rv, _rv_items, fold.items, session_id
        )
        if _rv_bad:
            vadd("commit-review-malformed", True, _rv_bad)
        if _rv_block:
            vadd("commit-review", True, _rv_block)
        if _rv_note:
            outq_add(
                worklist, session_id, state_doc, "commit-review-note", _rv_note, 2, refresh_min=60
            )

    ci_report = ""
    # THE TREE'S OWN PARKS (agent/plans/PLAN-two-track-merge-dev.md LT5): the development tree reports its draft PR's red and the landing tree its queue arms; the other parked keys move to the advisory queue in `park_tree_keys`, after the effort level and ahead of the roster suppression and the stand-down.
    _tree_parks: frozenset = frozenset()
    with contextlib.suppress(Exception):
        _tree_parks = wl_prscope.tree_parks(_loop)
    try:
        cistate, cidetail = wl_ci.ci_trouble(
            root,
            worklist,
            session_id,
            live_bg,
            (last_msg or "") + "\n" + "\n".join(deferred),
            ref=_ci_ref,
            owned=_ci_owned,
            hold="ci-red" in _tree_parks,
        )
    except Exception as exc:
        cistate, cidetail = "unreadable", "%s: %s" % (type(exc).__name__, str(exc)[:120])
    if cistate == "unreadable" and gh_outage(cidetail):
        note_read_failure("pr-ci-status", RuntimeError(M.N_GH_OUTAGE % gh_outage(cidetail)))
    elif cistate == "unreadable":
        vadd("ci-unreadable", True, M.V_CI_UNREADABLE % cidetail)
    elif cistate == "cancelled":
        # Blocking contexts cancelled with nothing failing. wl_ci renders the attributed cause and returns "" for superseded/unknown, which stay silent (test_122).
        ci_report = wl_ci.ci_cancel_note(cidetail)
    elif cistate == "fixing":
        # The red head's fix is committed locally and a push pipeline is running (wl_ci.fix_in_flight): one report line, never a block.
        ci_report = wl_ci.ci_fixing_note(cidetail)
    elif cistate == "carried":
        # Red only on findings .ci/config/carried-reds.json carries: one advisory line, never a block (worklist #e3fca920). A red with any uncarried or unreadable finding is `trouble` below.
        ci_report = wl_ci.ci_carried_note(cidetail)
    elif cistate in ("trouble", "downgraded", "soft"):
        _rows = cidetail["hard"] or cidetail["soft"]
        _txt = wl_ci.ci_rows_text(_rows, cidetail["info"])
        _pr = cidetail["info"].get("pr", "?")
        # THE COMMITS THAT COULD HAVE CAUSED IT, printed with the red rather than left for the session to think of. It demands nothing and adds no blocking path -- it only appends facts to a block already being emitted -- so it cannot become a wall. This has to be MECHANICAL and live here: `C.emit` below ends in `sys.exit(0)`, upstream of `wl_judge.run_judge`, so a judged rule
        # could never fire on a red-CI stop at all.
        _histkind, _hist = wl_histfirst.apply_verdict(root, _rows, None)
        if _histkind == "fire":
            _txt = "%s\n\n%s" % (_txt, _hist)
        if cistate == "trouble":
            vadd(
                "ci-red",
                True,
                M.V_CI_RED
                % (
                    _pr,
                    len(cidetail["hard"]),
                    "(per-JOB conclusions, never the run rollup -- a cancelled run with no "
                    "failed job is not counted here). The run is still %s.%s"
                    % (
                        "in progress, so more jobs may appear" if cidetail["live"] else "final",
                        # Partial sight is still partial: say so rather than let the list read as complete.
                        ""
                        if not cidetail["info"].get("truncated")
                        else " NOTE: only the first %d of %s checks were read, so this list may be incomplete."
                        % (len(cidetail["info"]["contexts"]), cidetail["info"].get("total", "?")),
                    ),
                    _txt,
                    wl_ci.CI_MAX_BLOCKS,
                    cidetail["n"],
                    me8,
                ),
            )
        elif cistate == "soft":
            ci_report = M.CI_NOTE_RETRYABLE % (
                _pr,
                len(cidetail["soft"]),
                ", ".join(wl_ci.CI_RETRY_PATTERNS),
                _txt,
            )
        else:
            ci_report = M.CI_NOTE_DOWNGRADED % (
                _pr,
                len(cidetail["hard"]),
                cidetail["n"],
                " (you named %s, which counts as acknowledged)" % ", ".join(cidetail["acked"])
                if cidetail["acked"]
                else "",
                _txt,
            )
    ns.update(
        R.exports(
            locals(),
            (
                "_rows",
                "_rv",
                "_tree_parks",
                "ci_report",
                "cidetail",
                "cistate",
                "exc",
                "queue_note",
                "r",
                "wl_review",
            ),
        )
    )


@R.segment("loop-speed")
def _stop_loop_speed(ns):
    """Segment "loop-speed" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    if "cidetail" in ns:
        cidetail = ns["cidetail"]
    if "cistate" in ns:
        cistate = ns["cistate"]
    event = ns["event"]
    if "exc" in ns:
        exc = ns["exc"]
    live_bg = ns["live_bg"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    worklist = ns["worklist"]
    # ---- THE LOOP-SPEED ADVISORIES (agent/plans/PLAN-fast-loop.md Parts 2-4; operator 2026-10-06: every one is ADVISORY, never a block). Each rides `outq_add` (the allow-report queue), so none can hold a stop, and each sits in `wl_standdown.FOCUS_ADVISORY_KEYS` so focus mode releases it. The facts come from state this stop already read (the session's own transcript, local git, and the CI state read above): no new GitHub call. Each is wrapped like every sibling detector, so a broken read is silence.
    #   commit-remind   this session's own still-dirty files and no commit for COMMIT_REMIND_MIN (15) minutes.
    #   receipt-behind  the pre-push receipt is N code commits behind HEAD while commits are unpushed.
    #   ci-hold         the PR's run on the pushed head is in progress and not red, and commits are local only.
    try:
        _uc_facts = wl_uncommitted.evaluate(
            root,
            event.get("transcript_path"),
            state_doc,
            minutes=COMMIT_REMIND_MIN,
        )
        S.save_state(worklist, session_id, state_doc)
        if _uc_facts:
            outq_add(
                worklist,
                session_id,
                state_doc,
                "commit-remind",
                wl_uncommitted.render(_uc_facts),
                1,
                refresh_min=15,
                on_change=False,
            )
    except Exception as exc:
        note_read_failure("commit-remind", exc)
    #   backup-lag      the GitLab backup's last background run failed (gitlab_backup_tick, which also starts the next run).
    try:
        _bl = gitlab_backup_tick(root)
        if _bl:
            outq_add(
                worklist,
                session_id,
                state_doc,
                "backup-lag",
                _bl,
                1,
                refresh_min=60,
                on_change=False,
            )
    except Exception as exc:
        note_read_failure("backup-lag", exc)
    #   feedback-triage-due  the newest ci:quick receipt is red with no triage run since, or the last triage run is over 24 h old (agent/plans/PLAN-rdc-feedback.md T4, advise level only).
    try:
        _ft = wl_feedback_triage.due(root)
        if _ft:
            outq_add(
                worklist,
                session_id,
                state_doc,
                "feedback-triage-due",
                _ft,
                1,
                refresh_min=360,
                on_change=False,
            )
    except Exception as exc:
        note_read_failure("feedback-triage", exc)
    #   ciquick-on-red  a full ci:quick is running while the newest receipt is red and no --narrow run has passed since (agent/plans/PLAN-ciquick-green-then-batch.md G5).
    try:
        _cr = wl_ci.ciquick_on_red(root, live_bg)
        if _cr:
            outq_add(
                worklist,
                session_id,
                state_doc,
                "ciquick-on-red",
                M.N_CIQUICK_ON_RED % _cr,
                1,
                refresh_min=30,
                on_change=False,
            )
    except Exception as exc:
        note_read_failure("ciquick-on-red", exc)
    try:
        _rb = wl_loopspeed.receipt_behind(root)
        if _rb:
            outq_add(
                worklist,
                session_id,
                state_doc,
                "receipt-behind",
                M.N_RECEIPT_BEHIND % _rb,
                2,
                refresh_min=30,
                on_change=False,
            )
        _hold_sha = (cidetail or {}).get("sha") if cistate == "pending" else None
        _hold_n = wl_loopspeed.unpushed(root) if _hold_sha else None
        if _hold_sha and _hold_n:
            outq_add(
                worklist,
                session_id,
                state_doc,
                "ci-hold",
                M.N_CI_HOLD % (str(_hold_sha)[:8], _hold_n),
                1,
                refresh_min=15,
                on_change=False,
            )
    except Exception as exc:
        note_read_failure("ci-hold", exc)
    ns.update(R.exports(locals(), ("exc",)))


@R.segment("sched-red")
def _stop_sched_red(ns):
    """Segment "sched-red" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    if "_row" in ns:
        _row = ns["_row"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    me8 = ns["me8"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    worklist = ns["worklist"]
    # ---- SCHEDULED WORKFLOWS ON MAIN (agent/plans/PLAN-scheduled-red-detector.md, A2). A nightly red reached only a human for five nights while it held the stable promotion, because every CI read here is scoped to the PR head and a scheduled run is on no PR. So this check is NOT gated on the publish ref and NOT on being the sole live session: ownership is settled by wl_schedred
    # instead (an item that tracks the red is its owner's, an O_EXCL claim picks one session when none exists), which is what lets every session look without two of them being blocked on one red. One shared cache under a TTL keeps the read cheap; no origin means zero calls, which keeps the fixtures offline.
    #   block  the untracked red this session claimed, or a tick of this session that closed a still-red run without evidence. `scheduled-red` sits in T_OWED (the party owed is the release pipeline, which cannot see this session stop) and in the always tier under I2.
    #   peer   a red somebody else owns: one line per run id (refresh 360 min, keyed by content so a new run id re-notifies).
    #   green  this session's own tracking item whose workflow ran green: the exact tick command, at most once per six hours while the item stays open.
    try:
        _sr_doc = wl_schedred.refresh(root, worklist)
        if _sr_doc.get("state") == "unreadable":
            outq_add(
                worklist,
                session_id,
                state_doc,
                "scheduled-unreadable",
                M.N_SCHEDULED_UNREADABLE % {"error": _sr_doc.get("error") or "?"},
                2,
                refresh_min=60,
            )
        if _sr_doc.get("push_error"):
            outq_add(
                worklist,
                session_id,
                state_doc,
                "main-push-unreadable",
                M.N_MAIN_PUSH_UNREADABLE % {"error": _sr_doc.get("push_error") or "?"},
                2,
                refresh_min=60,
            )
        # An inventory that is there but cannot be read drops every stale-duty alarm and orphan report below; say so (review dcfa498c.2).
        if _sr_doc.get("inventory_error"):
            outq_add(
                worklist,
                session_id,
                state_doc,
                "inventory-unreadable",
                M.N_INVENTORY_UNREADABLE % {"error": _sr_doc.get("inventory_error")},
                2,
                refresh_min=60,
            )
        _sr = wl_schedred.assess(worklist, fold.items, session_id, _sr_doc)
        # A row with event "push" is Console CI's newest push run on main (wl_schedred docstring): the same claim and the same `scheduled-red` key (T_OWED, always tier, I2: the release is the party owed), in its own wording.
        _push = wl_schedred.is_push
        # A stale-only row (DI9: the schedule stopped firing) takes its own wording, which prints no `ci-trace.py --run` line for a run that may not exist.
        _stale = wl_schedred._is_stale_only

        def _sr_text(_row, red, stale, push_text):
            if _push(_row):
                return push_text
            return stale if _stale(_row) else red

        _sr_texts = [
            _sr_text(_row, M.V_SCHEDULED_RED, M.V_SCHEDULED_STALE, M.V_MAIN_PUSH_RED)
            % wl_schedred.fields(_row, me8)
            for _row in _sr["block"]
        ]
        _sr_texts += [
            _sr_text(_row, M.V_SCHEDULED_RED_TICK, M.V_SCHEDULED_STALE_TICK, M.V_MAIN_PUSH_RED_TICK)
            % dict(wl_schedred.fields(_row, me8), item=_it.get("id"))
            for _row, _it in _sr["tick"]
        ]
        # A stale duty stamp of the deploy inventory (DI9) is owed like a stale schedule, under the same key and claim, in its own wording (it names the stamp and its writer, never a workflow run).
        _sr_texts += [wl_schedred.duty_text(_row, me8) for _row in _sr.get("duty") or []]
        if _sr_texts:
            vadd("scheduled-red", True, "\n\n".join(_sr_texts))
        # An inventory cron row whose workflow no longer declares its cron (DI9): reported, never ignored; check:ci-deploy-inventory reds the same row (M3).
        _orph = wl_schedred.orphan_advisory(_sr.get("orphan"))
        if _orph:
            outq_add(worklist, session_id, state_doc, "inventory-orphan", _orph, 2, refresh_min=360)
        if _sr["peer"]:
            outq_add(
                worklist,
                session_id,
                state_doc,
                "scheduled-red-peer",
                "\n".join(
                    (M.N_MAIN_PUSH_RED_PEER if _push(_row) else M.N_SCHEDULED_RED_PEER)
                    % dict(wl_schedred.fields(_row), owner=_owner)
                    for _row, _owner in _sr["peer"]
                ),
                2,
                refresh_min=360,
            )
        for _row, _it in _sr["green"]:
            outq_add(
                worklist,
                session_id,
                state_doc,
                "scheduled-green",
                (M.N_MAIN_PUSH_GREEN if _push(_row) else M.N_SCHEDULED_GREEN)
                % dict(wl_schedred.fields(_row, me8), item=_it.get("id")),
                1,
                refresh_min=360,
            )
    except Exception as exc:
        outq_add(
            worklist,
            session_id,
            state_doc,
            "scheduled-red-bug",
            "THIS IS A HOOK BUG: the scheduled-red check failed: %s: %s"
            % (type(exc).__name__, str(exc)[:160]),
            1,
            refresh_min=60,
        )
    ns.update(R.exports(locals(), ("exc",)))


# The advisory's own cache: the merge dates come from GitHub, so a stop asks at most once per window and otherwise reuses the last answer (R20261117.7).
ARCHIVAL_DUE_TTL_S = 6 * 3600
ARCHIVAL_GH_TIMEOUT_S = 20
# A failed lookup is kept this long, so GitHub being down costs one round of lookups per window and not one per stop (review 7be0ff0e.1); the answer window above never holds a failure.
ARCHIVAL_RETRY_TTL_S = 15 * 60


class ArchivalLookupError(Exception):
    """GitHub could not say whether a branch's PR merged: `gh` failed, timed out or answered unreadably. Distinct from the answer `no PR merged`, which is a successful lookup."""


ARCHIVAL_LOOKUP_FAILED = "ARCHIVAL LOOKUP FAILED: GitHub could not say whether these review branches merged, so their due dates are unknown and the lookup is retried within 15 minutes:\n%s"


def _archival_merged_at(branch):
    """When `branch`'s PR merged (the newest), or None when none did: `gh pr list --state merged --head <branch>`, read through `wl_gh.call` (the transient-retry policy). Raises ArchivalLookupError when GitHub cannot say, so a failure is never read as `no merge`."""
    import datetime as _dt

    import wl_gh

    try:
        from rediacc_ci.well_known import GH_REPO

        argv = [
            "pr",
            "list",
            "--repo",
            GH_REPO,
            "--state",
            "merged",
            "--head",
            branch,
            "--json",
            "mergedAt",
        ]
        rows, why = wl_gh.call(argv, timeout=ARCHIVAL_GH_TIMEOUT_S)
        if rows is None:
            raise ArchivalLookupError(why[:200])
        stamps = [r.get("mergedAt") for r in rows if r.get("mergedAt")]
        return max((_dt.datetime.fromisoformat(s).timestamp() for s in stamps), default=None)
    # OSError and SubprocessError too: `wl_gh.call` catches a runner that raises today, but this function's contract is its own, so a gh timeout or a spawn failure that ever escapes the wrapper still reads as "GitHub cannot say", never as an aborted stop (review 7e40ce07.1).
    except (
        ImportError,
        ValueError,
        TypeError,
        AttributeError,
        OSError,
        subprocess.SubprocessError,
    ) as exc:
        raise ArchivalLookupError("%s: %s" % (type(exc).__name__, str(exc)[:200])) from exc


def archival_due_soon_text(root, now=None, *, merged_at=None, retention_days=None, failed=None):
    """The `archival-due-soon` advisory (R20261117.7): the per-commit review directories whose branch merged and that the archival gate (`check:ci-agent-session-archival`, S2) reds on within `agent_session_archival.DUE_SOON_HOURS`, with the prune command; "" when none. Only a branch whose newest review commit is old enough to be near the limit is asked about (a merge is never older than its last commit's date), so most stops cost one listing and one log read per directory. A branch whose lookup raised ArchivalLookupError is named in a trailing line and appended to `failed` (review 6694bec7.1), so the caller never caches the answer. `merged_at` and `retention_days` are the seams a test plants."""
    from rediacc_ci.quality import agent_session_archival as asa

    now = time.time() if now is None else now
    tracked = C._git(root, "ls-files", asa.REVIEWS_DIR).splitlines()
    if not asa.review_branches(tracked):
        return ""
    if retention_days is None:
        retention_days = asa.retention_days(pathlib.Path(root))
    merged_at = merged_at or _archival_merged_at
    current = C._git(root, "branch", "--show-current")
    floor = float(retention_days) * 86400 - asa.DUE_SOON_HOURS * 3600
    dirs = []
    lookup_failures = []
    for branch in asa.review_branches(tracked):
        if branch == current:
            continue
        last = C._git(root, "log", "-1", "--format=%ct", "--", "%s/%s" % (asa.REVIEWS_DIR, branch))
        if not last.isdigit() or now - float(last) < floor:
            continue
        try:
            merged = merged_at(branch)
        except ArchivalLookupError as exc:
            lookup_failures.append("  %s (%s)" % (branch, exc))
            if failed is not None:
                failed.append(branch)
            continue
        dirs.append(asa.ReviewDir(branch, merged))
    rows = asa.due_soon_rows(dirs, retention_days=retention_days, now=now, current=current)
    parts = []
    if rows:
        parts.append(
            M.N_ARCHIVAL_DUE_SOON
            % (len(rows), asa.DUE_SOON_HOURS, "\n".join("  " + r for r in rows))
        )
    if lookup_failures:
        parts.append(ARCHIVAL_LOOKUP_FAILED % "\n".join(lookup_failures))
    return "\n".join(parts)


def archival_due_soon_cached(root, state_doc, now=None, **seams):
    """`archival_due_soon_text` under its own cache in `state_doc["archival_due"]` ({"at", "text"}): the last answer stands for ARCHIVAL_DUE_TTL_S. An answer with a failed lookup is stored only for ARCHIVAL_RETRY_TTL_S, never for the answer window (reviews 6694bec7.1, 7be0ff0e.1): it never silences the advisory for hours, and it does not re-run `gh` at every stop while GitHub is down. `seams` pass through to the text function for a test."""
    now = time.time() if now is None else now
    cached = state_doc.get("archival_due")
    if isinstance(cached, dict):
        ttl = float(cached.get("ttl") or ARCHIVAL_DUE_TTL_S)
        if now - float(cached.get("at") or 0) < ttl:
            return str(cached.get("text") or "")
    failed: list = []
    text = archival_due_soon_text(root, now, failed=failed, **seams)
    state_doc["archival_due"] = (
        {"at": now, "text": text, "ttl": ARCHIVAL_RETRY_TTL_S}
        if failed
        else {"at": now, "text": text}
    )
    return text


@R.segment("sched-fresh")
def _stop_sched_fresh(ns):
    """Segment "sched-fresh" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    if "exc" in ns:
        exc = ns["exc"]
    me8 = ns["me8"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    worklist = ns["worklist"]
    # ---- SCHEDULED-RUN FRESHNESS (operator ruling 2026-11-21, worklist #5eb28959). A red run needs a run: when GitHub stops firing a cron (Actions disabled, a workflow auto-disabled after 60 days, the account's billing) no run exists and the check above stays silent. refresh_freshness reads main's scheduled workflows under its own one-hour TTL and caches the
    # document for SessionStart; the advisory names each stale workflow, its cause and the fix. Advisory only: no claim, since the fix is one `gh workflow enable` any session can run. No origin or no scheduled workflow on main means zero calls.
    try:
        _fr_text = wl_schedred.freshness_advisory(
            wl_schedred.refresh_freshness(root, worklist), me8
        )
        if _fr_text:
            outq_add(
                worklist, session_id, state_doc, "scheduled-stale", _fr_text, 2, refresh_min=360
            )
    except Exception as exc:
        outq_add(
            worklist,
            session_id,
            state_doc,
            "scheduled-stale-bug",
            "THIS IS A HOOK BUG: the scheduled-freshness check failed: %s: %s"
            % (type(exc).__name__, str(exc)[:160]),
            1,
            refresh_min=60,
        )
    # ---- ARCHIVAL LEAD TIME (agent/plans/PLAN-stop-hook-retro-20261117.md R20261117.7). The archival gate reds on a review directory once its branch merged more than the retention ago, which turns up on an unrelated PR with no warning. Advisory only, two days ahead.
    try:
        _ad_text = archival_due_soon_cached(root, state_doc)
        if _ad_text:
            outq_add(
                worklist, session_id, state_doc, "archival-due-soon", _ad_text, 2, refresh_min=720
            )
    except Exception as exc:
        note_read_failure("archival-due-soon", exc)
    ns.update(R.exports(locals(), ("exc",)))


@R.segment("handover")
def _stop_handover(ns):
    """Segment "handover" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _loop = ns["_loop"]
    if "exc" in ns:
        exc = ns["exc"]
    me8 = ns["me8"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    worklist = ns["worklist"]
    # ---- THE HANDOVER CONTRACT (agent/plans/PLAN-simple-two-tree-loop.md D5, box B7). One `handover` event kind in the store both trees share, addressed by tree role: the development tree is blocked by an unanswered stuck or churn handover and advised by a lesson one; the landing tree is blocked by an answer that names a lease until that lease is landed or a
    # `done` answer closes it. A checkout with no landing record has no role and reads nothing here.
    try:
        import wl_handover

        _ho_role = getattr(_loop, "role", "") or ""
        if _ho_role in (wl_handover.ROLE_LANDING, wl_handover.ROLE_DEVELOPMENT):
            for _ho_key, _ho_blocks, _ho_text in wl_handover.stop_findings(
                wl_handover.fold(worklist),
                _ho_role,
                landed=lambda _lid: wl_handover.lease_landed(root, _lid),
                me8=me8,
            ):
                # The keys are literals, so the effort table and the ladder see each producer.
                if _ho_key == wl_handover.KEY_OPEN:
                    vadd("handover-open", False, _ho_text)
                elif _ho_key == wl_handover.KEY_LAND:
                    vadd("handover-land", False, _ho_text)
                elif not _ho_blocks:
                    outq_add(
                        worklist,
                        session_id,
                        state_doc,
                        "handover-lesson",
                        _ho_text,
                        1,
                        refresh_min=360,
                    )
    except Exception as exc:
        outq_add(
            worklist,
            session_id,
            state_doc,
            "handover-bug",
            "THIS IS A HOOK BUG: the handover check failed: %s: %s"
            % (type(exc).__name__, str(exc)[:160]),
            1,
            refresh_min=60,
        )
    ns.update(R.exports(locals(), ("exc",)))


@R.segment("ops-health")
def _stop_ops_health(ns):
    """Segment "ops-health" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    worklist = ns["worklist"]
    # ---- OPS HEALTH (agent/plans/PLAN-health-checks-local.md L3, D-local). The machines the operator's rdc config names, the local probes and the off-box alerter, read from the shared .ci/cache/ops-health/state.json; a check past its TTL spawns ONE detached refresher and this stop never waits for it. Ownership is wl_schedred's claim, so one session is blocked and every other one gets an advisory.
    #   block   a red this session claimed (`ops-health-red`), or the off-box alerter's last cron older than its limit (`ops-health-offbox-stale`).
    #   advise  a red a peer owns (`ops-health-peer`); a cache that cannot be parsed or a check that answered rc 2 (`ops-health-unreadable`, also the key of a raise here, which never blocks).
    try:
        import wl_opshealth

        _oh = wl_opshealth.assess(root, worklist, fold.items, session_id)
        if _oh["block"]:
            vadd("ops-health-red", False, _oh["block"])
        if _oh["offbox_stale"]:
            vadd("ops-health-offbox-stale", False, _oh["offbox_stale"])
        if _oh["peer"]:
            outq_add(
                worklist, session_id, state_doc, "ops-health-peer", _oh["peer"], 2, refresh_min=360
            )
        if _oh["unreadable"]:
            outq_add(
                worklist,
                session_id,
                state_doc,
                "ops-health-unreadable",
                _oh["unreadable"],
                2,
                refresh_min=60,
            )
    except Exception as exc:
        outq_add(
            worklist,
            session_id,
            state_doc,
            "ops-health-unreadable",
            "THIS IS A HOOK BUG: the ops-health check failed: %s: %s"
            % (type(exc).__name__, str(exc)[:160]),
            1,
            refresh_min=60,
        )
    # ---- CI PRESENCE (agent/plans/PLAN-preprod-simulation.md D-presence, box M2). The `ci-presence` entry of the same cache: an open PR head with no Console CI run 30 minutes after its push. One claimed session is blocked (`ci-presence`), every other gets `ops-health-peer`; an unknown entry is the `ops-health-unreadable` advisory above.
    try:
        import wl_cipresence

        _cp = wl_cipresence.assess(root, worklist, fold.items, session_id)
        if _cp["block"]:
            vadd("ci-presence", False, _cp["block"])
        if _cp["peer"]:
            outq_add(
                worklist, session_id, state_doc, "ops-health-peer", _cp["peer"], 2, refresh_min=360
            )
    except Exception as exc:
        outq_add(
            worklist,
            session_id,
            state_doc,
            "ops-health-unreadable",
            "THIS IS A HOOK BUG: the ci-presence check failed: %s: %s"
            % (type(exc).__name__, str(exc)[:160]),
            1,
            refresh_min=60,
        )
    ns.update(R.exports(locals(), ("exc",)))


@R.segment("host-temp")
def _stop_host_temp(ns):
    """Segment "host-temp" of run_stop (wl_stopregistry.REGISTRY): starts the detached sweep of finished leases when one is due and prints, once per session, what the last sweeps removed."""
    if "exc" in ns:
        exc = ns["exc"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    worklist = ns["worklist"]
    # ---- HOST TEMP (agent/plans/PLAN-host-temp-disposal.md D7, Design 6). SubagentStop marks a finished lease; this stop does the cheap inline check (no git, no du, no subprocess but the one sweeper start) and starts ONE detached `host_temp sweep` when a marker is past its 30-minute grace. The sweeper kills the lease's leftover processes, deletes its temp and lets gc remove the tree; its rows print here at the next stop of every session, once. Advisory only, shown at effort on.
    try:
        import wl_hosttemp

        _ht = wl_hosttemp.assess(root, state_doc)
        if _ht["print"]:
            outq_add(
                worklist,
                session_id,
                state_doc,
                "host-temp",
                "\n".join(_ht["print"]),
                1,
                sticky=True,
            )
    except Exception as exc:
        outq_add(
            worklist,
            session_id,
            state_doc,
            "host-temp",
            "THIS IS A HOOK BUG: the host-temp check failed: %s: %s"
            % (type(exc).__name__, str(exc)[:160]),
            1,
            refresh_min=60,
        )
    ns.update(R.exports(locals(), ("exc",)))


@R.segment("pr-review")
def _stop_pr_review(ns):
    """Segment "pr-review" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    if "cidetail" in ns:
        cidetail = ns["cidetail"]
    if "cistate" in ns:
        cistate = ns["cistate"]
    if "exc" in ns:
        exc = ns["exc"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    worklist = ns["worklist"]
    # ---- THE PR-LEVEL CLAUDE REVIEW ON A GREEN HEAD (agent/plans/PLAN-github-pr-review-restore.md, box GR9). Only once ci_trouble reads the head green: before that the review has not run, and a red head has its own block. Review Complete is a required check (operator ruling 2026-10-03), so an unanswered summary or a failed review run is work this loop owns; the
    # bounded ceiling and the gh budget live in prreview_nudge and prreview_runner.
    if cistate == "ok" and isinstance(cidetail, dict):
        try:
            import wl_prreview

            _prr_block, _prr_note, _prr_once = prreview_nudge(
                state_doc,
                cidetail,
                wl_prreview.check_state,
                runner=prreview_runner(root),
            )
            S.save_state(worklist, session_id, state_doc)
        except Exception as exc:
            _prr_block = "THIS IS A HOOK BUG: the PR review read failed: %s: %s" % (
                type(exc).__name__,
                str(exc)[:160],
            )
            _prr_note = _prr_once = ""
        if _prr_block:
            vadd("pr-review", False, _prr_block)
        if _prr_note:
            # Under the `ci-report` base; class 0 and refresh_min=0 because it is recomputed from the live PR on every stop.
            outq_add(
                worklist, session_id, state_doc, "ci-report:pr-review", _prr_note, 0, refresh_min=0
            )
        if _prr_once:
            # Sticky: prreview_nudge returns it once per head, so the queue holds it until it is shown.
            outq_add(
                worklist, session_id, state_doc, "ci-report:pr-review", _prr_once, 1, sticky=True
            )
    ns.update(R.exports(locals(), ("exc",)))


@R.segment("pr-finish")
def _stop_pr_finish(ns):
    """Segment "pr-finish" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    if "_rv" in ns:
        _rv = ns["_rv"]
    if "cidetail" in ns:
        cidetail = ns["cidetail"]
    if "cistate" in ns:
        cistate = ns["cistate"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    hook_file = ns["hook_file"]
    live_bg = ns["live_bg"]
    me8 = ns["me8"]
    own = ns["own"]
    projects_dir = ns["projects_dir"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    if "wl_review" in ns:
        wl_review = ns["wl_review"]
    worklist = ns["worklist"]
    # ---- v21: THE pr-babysit FINISH LINE, as the markdown checkboxes it is.
    #
    # THE OPERATOR'S OWN EXAMPLE for the priority ladder: "if there is an open-pr and if it's red we must continue to work until making it green. That should be determined by our markdown tasks. You know we already have empty/checked boxes."
    #
    # `ci-red` already blocks on the red -- but it has a HARD CEILING of CI_MAX_BLOCKS and then downgrades to a report, for good reasons that are about a red nobody here can fix. Nothing then held the WAVE open. A session could reach green, leave the PR sitting in draft with the review never requested and threads unresolved, and stop clean: every check on the board was satisfied
    # while the thing it was asked to do was unfinished. That is the state a mission tier exists to refuse.
    #
    # THE FOUR BOXES ARE READ OFF `.claude/agents/pr-babysitter.md` loop step 8, not invented here: green, ready, per-commit reviews clean, human threads resolved; never merges.
    #
    # WHAT GATES IT, so it cannot become a tax on every session that happens to have a PR: a pr-babysit ROUND LOG must exist for this branch. That file is the wave's own artifact (wl_roundlog.roundlog_path, the path the skill already writes), so the check fires for a session running the loop and is structurally silent for one that is not.
    #
    # THE REVIEW BOX IS READ LIVE from agent/reviews/<branch>/ through `_rv`, the branch_state computed above (local git, no network): `not wl_review.push_refusals(_rv)`, the same verdict `wl_review.py --check` prints. When `_rv` failed to compute the box stays unticked, never guessed clean.
    # THE THREADS BOX IS STORE-BACKED, and deliberately not guessed. The hook cannot see a resolved review thread without spending another GraphQL round trip, and a box that ticks itself on an unreliable read is worse than one the session ticks
    # with evidence. So it is covered by a TICKED worklist item carrying
    # `pr:<n>/threads` -- the same `cl:<slug>/<wN>` linkage agent/programs/<slug>/CHECKLIST.md already uses, and the same evidence discipline every other tick carries.
    try:
        _prf_info = None
        if cistate in ("ok", "pending"):
            _prf_info = cidetail
        elif cistate in (
            "trouble",
            "downgraded",
            "soft",
            "watched",
            "cancelled",
            "carried",
            "fixing",
        ) and isinstance(cidetail, dict):
            _prf_info = cidetail.get("info")
        _prf_num = (_prf_info or {}).get("pr")
        # The branch is read LOCALLY. `agent_branch` is not bound until the unread-reports surface several hundred lines below, and referencing it here raised UnboundLocalError -- caught by the fail-closed arm, which turned the whole check into a HOOK BUG banner on the proving case. That is the arm working; it is not a reason to leave it reachable.
        _prf_branch = C.git_branch(own) or ""
        _prf_log = wl_roundlog.roundlog_path(projects_dir, _prf_branch) if projects_dir else None
        if _prf_num and _prf_branch and _prf_log is not None and _prf_log.is_file():
            _prf_green = cistate == "ok"
            _prf_ready = not (_prf_info or {}).get("draft")
            _prf_rev = _rv is not None and not wl_review.push_refusals(_rv)
            _prf_thr = _prf_covered(fold, "pr:%s/threads" % _prf_num)
            _prf_boxes = [
                (_prf_green, "green -- every check on PR #%s passing" % _prf_num),
                (_prf_ready, "ready for review -- the console PR is out of draft"),
                (_prf_rev, "per-commit reviews clean (wl_review.py --check)"),
                (_prf_thr, "threads resolved (tick an item carrying pr:%s/threads)" % _prf_num),
            ]
            # AN ARMED WATCH ON A HEAD WITH NO VERDICT YET IS THE WAKE-UP, the rule ci-red already follows (wl_ci.ci_watch_armed, test_126). While CI is still running, green cannot tick and ready cannot either (block-premature-ready needs CI Complete), so a block there demanded the one thing no work in this turn can produce; the session spun on it (2026-10-03, PR #592). Only that
            # case stands down to a queued line: an unticked threads box, a review box unticked for any reason but a reviewer still running (the same kind of wait, about a minute per commit), or no watch on this head, still blocks.
            _prf_rev_wait = _rv is not None and set(wl_review.push_refusals(_rv)) <= {"in_flight"}
            _prf_waiting = (
                cistate in ("pending", "watched")
                and _prf_rev_wait
                and _prf_thr
                and wl_ci.ci_watch_armed(live_bg, [], (_prf_info or {}).get("sha") or "")
            )
            if _prf_waiting and not all(done for done, _ in _prf_boxes):
                outq_add(
                    worklist,
                    session_id,
                    state_doc,
                    "ci-report:pr-finish-wait",
                    "PR #%s: green and ready wait on the CI run a live watch covers; threads are settled and reviews are clean or still running."
                    % _prf_num,
                    0,
                    refresh_min=0,
                )
            elif not all(done for done, _ in _prf_boxes):
                vadd(
                    "pr-finish",
                    False,
                    M.V_PR_FINISH
                    % (
                        _prf_branch,
                        _prf_num,
                        "\n".join(
                            "    - [%s] %s" % ("x" if done else " ", label)
                            for done, label in _prf_boxes
                        ),
                        hook_file,
                        me8,
                        _prf_num,
                        hook_file,
                        me8,
                    ),
                )
    except Exception as exc:
        vadd(
            "pr-finish",
            True,
            "THIS IS A HOOK BUG: the pr-babysit finish-line check failed: %s: %s"
            % (type(exc).__name__, str(exc)[:120]),
        )
    ns.update(R.exports(locals(), ("exc",)))


@R.segment("landing-stack")
def _stop_landing_stack(ns):
    """Segment "landing-stack" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _loop = ns["_loop"]
    event = ns["event"]
    if "exc" in ns:
        exc = ns["exc"]
    live_bg = ns["live_bg"]
    own = ns["own"]
    if "p" in ns:
        p = ns["p"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    worklist = ns["worklist"]
    # ---- THE LANDING STACK (agent/plans/PLAN-two-track-merge-dev.md LT19, wl_stack): read from the session's own tree, never the mapped root, since the landing tree's root is the main checkout. A landing branch already merged while the record still names it blocks at effort on (`landing-stack` in effort.json; off the FLOOR since 2026-11-22) once its release is green (`landing_released`, agent/plans/PLAN-simple-two-tree-loop.md D3): promotion runs before anything else is built on it. Until then the merged branch rides the advisory queue, since the development tree never waits on landing. A landing branch ahead of the development branch is advisory (`landing-behind`). No record, or the landing tree itself, reads nothing; the readers never raise.
    _ls_value = int(getattr(_loop, "landing_released", 0) or 0)
    _ls_released = _ls_value > 0
    if _ls_value == wl_prscope.UNREADABLE_RELEASE:
        # Review a77a0f9e.1: a failed release read is named, never folded into "pending".
        outq_add(
            worklist,
            session_id,
            state_doc,
            "landing-release-unreadable",
            "LANDING RELEASE UNREADABLE: the landing PR merged, but gh could not read its merged sha or the release at it, so promotion cannot be judged; rerun `.ci/scripts/ci/ci-trace.py --runs --ref main` to read it.",
            1,
            refresh_min=0,
        )
    else:
        outq_drop(state_doc, "landing-release-unreadable")
    # PROMOTE WOULD REFUSE, SO THE STOP DOES NOT BLOCK (agent/plans/PLAN-stop-hook-retro-20261123.md D1, D2): an open [writer] box of a plan the development commits name, a live background task of this session in the main checkout, or promote's dirt none of which is this session's edit (`uc_files`, wl_uncommitted) turns the block into a `landing-stack` advisory naming why; dirt this session made keeps the block and is named in it.
    _ls_tasks_note = ""
    try:
        _ls_tasks = wl_stack.main_checkout_tasks(
            own,
            live_bg,
            wl_roster.load_metas(wl_roster.session_subagents_dir(event.get("cwd"), session_id)),
        )
    except Exception as exc:
        note_read_failure("landing-stack-tasks", exc)
        _ls_tasks = []
        _ls_tasks_note = (
            "The live background-task read failed (%s: %s), so a task that would hold promote may be missing from this verdict."
            % (type(exc).__name__, exc)
        )
    _ls_own = [os.path.join(str(root), p) for p in (state_doc.get("uc_files") or {})]
    _ls_block, _ls_held = wl_stack.stack_verdict(
        own, released=_ls_released, own_paths=_ls_own, live_main_bg=_ls_tasks
    )
    # A failed task read is named inside whichever landing-stack text speaks; with neither speaking, the check-read-failed advisory carries it.
    if _ls_block and _ls_tasks_note:
        _ls_block = _ls_block + "\n" + _ls_tasks_note
    if _ls_held and _ls_tasks_note:
        _ls_held = _ls_held + "\n" + _ls_tasks_note
    if _ls_block:
        vadd("landing-stack", False, _ls_block)
    if _ls_held:
        outq_add(worklist, session_id, state_doc, "landing-stack", _ls_held, 1, refresh_min=0)
    elif not _ls_block:
        outq_drop(state_doc, "landing-stack")
    _ls_report = (
        ""
        if _ls_block or _ls_held
        else wl_stack.stack_report(own, released=_ls_released, fetch=False)
    )
    if _ls_report:
        outq_add(worklist, session_id, state_doc, "landing-behind", _ls_report, 1, refresh_min=0)
    else:
        outq_drop(state_doc, "landing-behind")
    ns.update(R.exports(locals(), ("exc",)))


@R.segment("loop-next")
def _stop_loop_next(ns):
    """Segment "loop-next" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _loop = ns["_loop"]
    _on_loop = ns["_on_loop"]
    if "cidetail" in ns:
        cidetail = ns["cidetail"]
    if "cistate" in ns:
        cistate = ns["cistate"]
    if "exc" in ns:
        exc = ns["exc"]
    live_bg = ns["live_bg"]
    own = ns["own"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    violations = ns["violations"]
    worklist = ns["worklist"]
    # ---- LOOP NEXT (agent/plans/PLAN-stop-hook-one-plan-scope.md Design 7, operator addition 2026-10-03): after the PR's plan is finished and the PR merged, the turn is held until the next branch, plan and PR exist. One arm per loop state, each naming the exact commands; silent on an empty queue. After the CI read, so `pr-finish` above already decided this stop.
    # A BACKGROUND TASK OF THIS SESSION DOWNGRADES IT to an advisory (a pr-merge watch or a `ci-trace --wait` is the step being waited on), and the unreadable arm is bounded like ci-red.
    # SO DOES A PENDING RUN ON THE HEAD: /r-land needs CI Complete SUCCESS, so while the run is in progress there is nothing to merge yet, and blocking every stop only forces a no-op. Found 2026-10-06 on PR #597: the push hook's detached `ci-trace --wait --until-final` watch is not a background task of this session, so `live_bg` stayed false and the merge order blocked each stop of the wait.
    # THE LANDING TREE (agent/plans/PLAN-simple-two-tree-loop.md D1, box B2) names its state machine's one step under the same key, on or off the loop: a detached HEAD on origin/main during a hotfix is still the landing tree's job.
    _landing_tree = getattr(_loop, "role", "") == wl_prscope.LANDING
    if _landing_tree or _on_loop:
        try:
            if _landing_tree:
                _ln_text, _ln_block = landing_next_text(
                    _loop, own, worklist, session_id, state_doc, cistate, cidetail, violations
                )
            else:
                _ln_text, _ln_block = loop_next_text(
                    _loop,
                    root,
                    state_doc,
                    any(k == "pr-finish" for k, _a, _t in violations),
                )
            if _ln_text and _ln_block and not live_bg and cistate != "pending":
                vadd("loop-next", False, _ln_text)
                outq_drop(state_doc, "loop-next")
            elif _ln_text:
                outq_add(worklist, session_id, state_doc, "loop-next", _ln_text, 0, refresh_min=0)
            else:
                outq_drop(state_doc, "loop-next")
        except Exception as exc:
            vadd(
                "loop-next",
                True,
                "THIS IS A HOOK BUG: the loop-next check failed: %s: %s"
                % (type(exc).__name__, str(exc)[:120]),
            )
    ns.update(R.exports(locals(), ("exc",)))


@R.segment("idle-capacity")
def _stop_idle_capacity(ns):
    """Segment "idle-capacity" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _cfg = ns["_cfg"]
    _intent = ns["_intent"]
    _loop = ns["_loop"]
    _on_loop = ns["_on_loop"]
    _roster = ns["_roster"]
    aage = ns["aage"]
    astate = ns["astate"]
    ci_report = ns["ci_report"]
    display_latch = ns["display_latch"]
    event = ns["event"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    last_msg = ns["last_msg"]
    live_work_crons = ns["live_work_crons"]
    me8 = ns["me8"]
    open_items = ns["open_items"]
    remaining_lines = ns["remaining_lines"]
    root = ns["root"]
    session_id = ns["session_id"]
    something_remains = ns["something_remains"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    violations = ns["violations"]
    worklist = ns["worklist"]
    # ---- IDLE CAPACITY (agent/plans/PLAN-idle-writer-capacity.md D5, operator rulings R1-R3 of 2026-11-09): ready `[writer]` boxes no writer serves. Names the boxes and the `/r-writers` line, never spawns. Runs in every phase (the call passes `phase=False`: a babysit or merge phase no longer stands it down); outranked (IDLE_OUTRANKED_BY), it rides the advisory queue. It reads only the live plan set (the PR's plans and every Promoted plan with an open box). The subject latch keeps an unchanged set from holding every stop: it surfaces again after 30 minutes or when the set changes.
    if _on_loop and _loop is not None and _roster is not None and not _roster.get("blind"):
        try:
            import wl_boxaudit

            _ic_text = wl_boxready.idle_capacity_text(
                root,
                phase=False,
                plans=tuple(_loop.plans or ()),
                live_plans=sorted((_roster.get("plan_holders") or {}).keys()),
                items=fold.items,
                me8=me8,
                live_agents=wl_boxready.live_agent_ids(root, session_id, ns["_live_worker_ids"]),
                bindings=wl_boxaudit.bindings(root, items=list(fold.items)),
                session=session_id,
            )
            _ic_outranked = any(
                k in IDLE_OUTRANKED_BY or a or str(t).startswith("THIS IS A HOOK BUG")
                for k, a, t in violations
            )
            _ic_subject = re.findall(r"PLAN-[\w.-]+\.md#[0-9a-f]{8}", _ic_text)
            if _ic_text and not _ic_outranked:
                vadd("idle-capacity", False, _ic_text, subject=_ic_subject, latch_min=30)
                outq_drop(state_doc, "idle-capacity")
            elif _ic_text:
                outq_add(
                    worklist, session_id, state_doc, "idle-capacity", _ic_text, 0, refresh_min=0
                )
            else:
                outq_drop(state_doc, "idle-capacity")
        except Exception as exc:
            vadd(
                "loop-next",
                True,
                "THIS IS A HOOK BUG: the idle-capacity check failed: %s: %s"
                % (type(exc).__name__, str(exc)[:120]),
            )
    if ci_report:
        # Class 0, volatile, refresh_min=0 for the same reason as the queue
        # note: ci_trouble recomputes this from the live run every stop, and a PR that is still red must keep saying so. Case 128 pins it: the downgraded note is what remains after the block budget is spent, so latching it would leave a red PR reported exactly once.
        outq_add(worklist, session_id, state_doc, "ci-report", ci_report, 0, refresh_min=0)
    # v9: count WORK crons. The work loop dying quietly is the exact failure the operator named.
    loop_died, had_crons = cron_memory(
        worklist, session_id, len(live_work_crons), loop_finished_declared(last_msg)
    )
    if loop_died:
        vadd("loop-died", False, M.V_LOOP_DIED % had_crons)
    # THE PUSH-BACK: the session just declared something impossible in a domain
    # a written specialist covers. `always=True` because this is a latched
    # one-shot whose producer marks state at COMPUTE time -- rotating the text away would spend the latch on a line nobody ever saw, which is the exact bug the `always` tier exists to prevent.
    #
    # It is a BLOCK rather than an advisory, and that is the operator's own standard applied to their own request: "a document an agent can skip is not a control". The advisory tier already carries the topic hint, and the session this was built for had ALREADY been shown that file. One unskippable challenge per specialist is the smallest thing that could have changed the outcome.
    with contextlib.suppress(Exception):  # never wedge a stop on a prompt
        _pb, _pb_errs = A.pushback_for(
            (last_msg or "") + "\n" + "\n".join(remaining_lines), settings=_cfg
        )
        _pb_claims, _pb_hit = _pb
        if _pb_hit:
            _pb_name, _pb_hits = _pb_hit
            _pb_seen = state_doc.get("agent_pushbacks")
            if not isinstance(_pb_seen, dict):
                _pb_seen = {}
                state_doc["agent_pushbacks"] = _pb_seen
            if _pb_name not in _pb_seen:
                vadd(
                    "agent-pushback:%s" % _pb_name,
                    True,
                    M.V_AGENT_PUSHBACK % (", ".join(_pb_claims), _pb_name, ", ".join(_pb_hits[:6])),
                )
                _pb_seen[_pb_name] = C.stamp_now()
                S.save_state(worklist, session_id, state_doc)
        elif _pb_claims:
            # THE AGENT-FREE HALF: a give-up claim fired but no specialist cleared the hint's own confidence floor. Latched on the CLAIM SET, not on a name -- there is no name here, and the same claim set repeating (a session re-asserting the same impossibility) must not re-fire every stop.
            _gc_key = ",".join(sorted(_pb_claims))
            _gc_seen = state_doc.get("giveup_claims_seen")
            if not isinstance(_gc_seen, dict):
                _gc_seen = {}
                state_doc["giveup_claims_seen"] = _gc_seen
            if _gc_key not in _gc_seen:
                vadd("giveup-claim:%s" % _gc_key, True, M.V_GIVEUP_CLAIM % ", ".join(_pb_claims))
                _gc_seen[_gc_key] = C.stamp_now()
                S.save_state(worklist, session_id, state_doc)
    # Explicit state mapping, NOT `!= "ok"`: a missing DIRECTORY gets the
    # bootstrap wall exactly once per session, latched on agent_boot_told, rather than the block every other bad verdict earns.
    #
    # THE "no-branch" ARM IS GONE (2026-08-18). It existed only because the document's path needed a branch to resolve, and it made this check REPORT-ONLY on a detached HEAD -- which this operator gets on every interactive rebase, so the one artifact designed to survive compaction went unenforced for the whole of one. Keying the path on the session removed the cause instead of
    # softening the symptom, and `agent_note` and the `agent-blind` note went with it: a note describing a state that can no longer occur is a check that cannot fire.
    #
    # A live intent answers the STALE verdict only. `missing`, `thin`, `bloated` and `aimless` are about the DOCUMENT's shape and content, which no statement of plan can substitute for.
    if astate == "stale" and _intent:
        astate = "ok"
    # `waitled` is in this tuple and its absence was a real hole: the rule was enforced at WRITE time by the verb and invisible at READ time here, so a document that predates the rule, or one written by any path that bypasses the verb, would sail through the Stop check forever. A rule enforced on only one of two paths is a rule with a documented way around it.
    # v22 SOLO GRIND. Advisory tier (always=False) so the cadence can pause it:
    # it is a prompt to think, not a fact that must be answered this turn.
    try:
        _n_mates = wl_liveness.live_teammate_transcripts(event.get("cwd"), session_id=session_id)
    except Exception as exc:
        note_read_failure("live-teammates", exc)
        _n_mates = 0
    if solo_grind_due(len(open_items), _n_mates, state_doc):
        vadd("solo-grind", False, M.V_SOLO_GRIND % (len(open_items), SOLO_GRIND_MIN_ITEMS))
        _sg_n = len(open_items)
        display_latch["solo-grind"] = lambda: state_doc.__setitem__("solognd", _sg_n)

    if something_remains and astate in (
        "missing",
        "thin",
        "bloated",
        "aimless",
        "stale",
        "waitled",
        "unfocused",
        "unarmed",
    ):
        vadd(
            "agent-state",
            False,
            M.V_AGENT_STATE
            % (
                S.agent_session_slug(session_id),
                astate,
                _agent_state_because(astate, aage, keyed=bool(S.next_action_ids(ns["_atext"]))),
                S.AGENT_STATE_MIN_CHARS,
                S.AGENT_STATE_MAX_CHARS,
                me8,
            ),
        )
    elif astate == "no-dir":
        # The latch used to key on the BRANCH, so one session whose checkout changed branch met the same wall a second time. It keys on the slug the wall actually names, which cannot change under a live session.
        _boot_key = S.agent_session_slug(session_id)
        if state_doc.get("agent_boot_told") != _boot_key:
            vadd(
                "agent-bootstrap",
                True,
                M.V_AGENT_BOOTSTRAP % ((_boot_key,) * 2),
            )
            state_doc["agent_boot_told"] = _boot_key
            S.save_state(worklist, session_id, state_doc)
        elif something_remains:
            vadd(
                "agent-absent",
                False,
                M.V_AGENT_STILL_ABSENT % S.agent_session_slug(session_id),
            )
    ns.update(R.exports(locals(), ("astate", "exc")))


@R.segment("big-pieces")
def _stop_big_pieces(ns):
    """Segment "big-pieces" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _atext = ns["_atext"]
    if "_rows" in ns:
        _rows = ns["_rows"]
    astate = ns["astate"]
    event = ns["event"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    hook_file = ns["hook_file"]
    me8 = ns["me8"]
    own = ns["own"]
    root = ns["root"]
    session_id = ns["session_id"]
    something_remains = ns["something_remains"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    worklist = ns["worklist"]
    # ---- THE BIG PIECES DRIFT (agent/plans/PLAN-stop-hook-rulings-campaign.md section 5). A well-shaped STATE.md carries `## Big pieces`; what it names is compared against the census's derived mark, so a section remembered across a rewrite rather than re-derived fires here. Rotating, idempotent per drift subject, and silent on any error.
    if something_remains and astate == "ok" and _atext:
        with contextlib.suppress(Exception):
            _bp = bigpieces_drift(root, _atext)
            if _bp is not None:
                _bp_text, _bp_subjects = _bp
                vadd(
                    "bigpieces",
                    False,
                    M.V_BIGPIECES_DRIFT
                    % {
                        "slug": S.agent_session_slug(session_id),
                        "body": _bp_text,
                        "me": me8,
                    },
                    subject=_bp_subjects,
                    latch_min=BIGPIECES_LATCH_MIN,
                )
    # NO PEER LISTING since 2026-09-24 (agent/plans/PLAN-stop-hook-continuity.md P0.3): the `agent-peers`, `others` and `others-items` advisories had no reader under the single-terminal ruling. Orphaned items and handoff candidates -- work nobody present owns -- are still reported below.
    # v18: unread sub-agent reports, on ORDINARY stops as well as at the two boundaries wl_report already covers by hook. SessionStart and PostCompact catch a fresh or compacted session; this catches the far commoner case of a long-running session whose teammate finished twenty minutes ago and whose SendMessage has since scrolled out of reach.
    #
    # IT GRADUATES, since 2026-08-28. The old rule here was "REPORT-ONLY, never a violation", on the stated grounds that "there is no honest evidence a stop could demand for 'I read it'". That grounds is simply untrue: `wl_report.py --read <me> <id>` is exactly such evidence, and the advisory ALREADY PRINTS THAT COMMAND two lines below its own excuse.
    #
    # And the cost of the excuse was measured, not theorised: `outq_drain` has exactly one call site, on the ALLOW path, so a continuously blocking session never sees a queued advisory at all. One session carried FOUR unread teammate reports through 57 consecutive blocking stops and was never once told. A teammate's finished report is the clearest case of somebody else having paid
    # to produce something this session is not reading, which is the T_OWED tier's whole definition.
    #
    # THE LADDER, so it stays proportionate to how long the report has waited: < UNREAD_ROTATE_MIN advisory only, as before -- a report that landed minutes ago is news, not a debt.
    #   >= UNREAD_ROTATE_MIN     a rotating violation at T_OWED.
    #   >= UNREAD_INVARIANT_MIN, an invariant: at that age the advisory queue
    # or any [SILENT] one has demonstrably not delivered it, and a [SILENT] report is the case that is indistinguishable from a healthy agent unless somebody looks.
    #
    # The branch is read HERE and nowhere else on this path now: the report store is keyed per branch in TMPDIR (wl_report.store_root), which is a different tree from agent/ and keeps its own key.
    agent_branch = C.git_branch(own)
    _report_projects = C.projects_dirs(root)
    try:
        _unread = wl_report.unread(
            wl_report.store_root(root),
            agent_branch or wl_report.NO_BRANCH,
            session_id,
            # With its projects directories, or a running peer whose worklist artifacts are older than LIVE_MIN reads `idle` off a skipped transcript and its reports block this stop (2026-12-07, wl_report._peer_live).
            peer_live=lambda owner: (
                S.session_liveness(worklist, owner, _report_projects)[0] == "live"
            ),
        )
        # AUTO-READ WHAT THE LEAD ALREADY RECEIVED (agent/plans/PLAN-stop-hook-continuity.md P1.5): a completed task notification with a non-empty result in this session's own transcript is the report delivered, so demanding `--read` for it was restating a fact the hook holds. [SILENT] reports are never auto-read.
        if _unread:
            _dids, state_doc["report_delivery"] = wl_report.delivered_ids(
                event.get("transcript_path"), state_doc.get("report_delivery")
            )
            _unread = wl_report.mark_delivered(wl_report.store_root(root), me8, _unread, _dids)
        if _unread:
            _rp = str(pathlib.Path(__file__).resolve().parent / "wl_report.py")
            _rows = "\n".join(
                "    %s%-12s %-22s %s"
                % (
                    "[SILENT] " if e.get("silent") else "",
                    e["id"],
                    str(e.get("agent"))[:22],
                    e.get("title") or "(stopped without reporting)",
                )
                for e in _unread[-10:]
            )
            if len(_unread) > 10:
                _rows = M.N_UNREAD_OLDER % (len(_unread) - 10, _rows)
            _ur_text = M.N_UNREAD_REPORTS % (
                len(_unread),
                agent_branch or "?",
                _rows,
                _rp,
                _rp,
                _rp,
                me8,
            )
            # OLDEST first, so the age is the age of the longest-ignored one.
            _ur_age = max((C.stamp_age_min(e.get("at")) or 0) for e in _unread)
            _ur_silent = any(e.get("silent") for e in _unread)
            if _ur_age >= UNREAD_INVARIANT_MIN or _ur_silent:
                vadd("unread-reports", True, _ur_text)
            elif _ur_age >= UNREAD_ROTATE_MIN:
                vadd("unread-reports", False, _ur_text)
            else:
                outq_add(worklist, session_id, state_doc, "unread-reports", _ur_text, 2)
    except Exception as exc:
        note_read_failure("unread-reports", exc)
    # v23: the pre-ask refusal ledger, surfaced. `block_settled_questions.py` refuses permission-shaped git questions and, until now, left no trace anywhere the operator looks -- which .claude/hooks/test-hooks.sh names as the flaw in its own design: "a false positive is invisible by construction: the operator never learns what was not asked". The hook now appends one row per
    # refusal; this is the read side.
    #
    # ROTATING AND ADVISORY, never a violation. A refusal is the gate working;
    # the only thing worth saying is that the file exists, has rows, and is where a wrong refusal becomes visible.
    try:
        _ar_n, _ar_path = wl_admit.ask_refusals(worklist, session_id)
        if _ar_n:
            outq_add(
                worklist,
                session_id,
                state_doc,
                "ask-refusals",
                M.N_ASK_REFUSALS % (_ar_n, _ar_path),
                2,
            )
    except Exception as exc:
        note_read_failure("ask-refusals", exc)
    # v19 L2: identities that write to this store but have never stopped. The CLI check refuses them at the door from now on; this is the backstop for what it cannot reach -- history already written, and the deliberate hole where the environment cannot name the caller.
    #
    # PRIORITY 1, not 2, and the reason is mechanical: OUTQ_PER_STOP is 3 and outq_drain is highest-priority-first, so a priority-2 note can still queue behind others for many stops on a busy branch. An identity split is not something to ration. REPORT-ONLY: the phantom's items may be another session's, and that repair is not always this session's to make. Since operator ruling R61 only the development master and the landing tree's session reach this battery (wl_master); a peer's stop exits before it.
    try:
        _phantoms, _blind = phantom_identities(worklist, session_id, fold)
        _wp = str(pathlib.Path(hook_file).resolve())
        if _blind:
            outq_add(
                worklist, session_id, state_doc, "phantom-blind", M.N_PHANTOM_BLIND % _blind, 1
            )
        elif _phantoms:
            _rows = "\n".join(
                "    %-12s %4d event(s), first seen %dm ago, owns %s" % (p, n, age, owns)
                for p, n, age, owns in _phantoms
            )
            outq_add(
                worklist,
                session_id,
                state_doc,
                "phantom-identity",
                M.N_PHANTOM_IDENTITY % (len(_phantoms), _rows, _wp, me8),
                1,
            )
    except Exception as exc:
        note_read_failure("phantom-identity", exc)
    # NO STOP-TIME DOCS-DRIFT CHECK since 2026-09-24 (agent/plans/PLAN-stop-hook-continuity.md P1.3). It counted any commit under `.claude`, so hook work -- which the CI-overhaul design docs do not describe -- ordered edits to unrelated documents. The SessionStart block still reports DRIFTED or pending, which is where a fresh session reads the docs.
    ns.update(R.exports(locals(), ("exc",)))


@R.segment("checklist")
def _stop_checklist(ns):
    """Segment "checklist" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    event = ns["event"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    if "i" in ns:
        i = ns["i"]
    in_flight = ns["in_flight"]
    last_msg = ns["last_msg"]
    live_bg = ns["live_bg"]
    live_work_crons = ns["live_work_crons"]
    projects_dir = ns["projects_dir"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    tasks = ns["tasks"]
    if "tid" in ns:
        tid = ns["tid"]
    vadd = ns["vadd"]
    worklist = ns["worklist"]
    # ---- v20: the /handoff checklist gate (agent/programs/<slug>/CHECKLIST.md) -------- WHY: /handoff wrote a design suite and INSTRUCTED, in prose, that the next session seed the worklist. Prose gates nothing, so a handoff whose PROMPT.md was ignored or compacted away dropped program work silently and nobody found out. CHECKLIST.md is the machine-readable half of the same
    # handoff: deliverables are FILE-VERIFIED (the tick is bookkeeping, the file is the truth) and waves are store-linked through the `cl:<slug>/<wN>` token, so both ends of the handoff are checkable rather than promised. See wl_checklist for the adjudication.
    try:
        _cl_v, _cl_a = wl_checklist.checklist_findings(
            root, fold, session_id, projects_dir, worklist
        )
        for _k, _always, _t in _cl_v:
            vadd(_k, _always, _t)
        for _k, _t, _p in _cl_a:
            outq_add(worklist, session_id, state_doc, _k, _t, _p)
    except Exception as exc:
        vadd("cl-shape", True, M.V_CL_UNREADABLE % str(exc)[:160])
    if len(live_work_crons) > 1:
        vadd(
            "many-work-crons",
            False,
            M.V_MANY_WORK_CRONS
            % (
                len(live_work_crons),
                ", ".join(
                    "%s (%s)" % (c.get("id", "?"), c.get("schedule", "?")) for c in live_work_crons
                ),
            ),
        )
    # v18: the surviving half of the deleted NEXT WAKEUPS section. A schedule this hook cannot parse is invisible to every check above -- it is not a countable work cron -- so it must be said out loud rather than left implicit in a list nobody prints any more.
    try:
        _broken_scheds = broken_schedules(event)
    except Exception as exc:
        note_read_failure("broken-schedules", exc)
        _broken_scheds = []
    if _broken_scheds:
        vadd(
            "broken-schedule",
            False,
            M.V_BROKEN_SCHEDULE % (len(_broken_scheds), "\n".join(_broken_scheds)),
        )
    # A "blocked on you" claim the operator never confirmed is a guess about someone else's intent, and it is how work parks itself indefinitely. The confirmed form carries the operator's own words back.
    unconfirmed = [
        i
        for i, _, _ in tasks
        if re.search(r"#%s\b[^\n]*\bYou\b" % re.escape(i), last_msg or "")
        and not re.search(r"#%s\b[^\n]*You \(User Thinks So\)" % re.escape(i), last_msg or "")
    ]
    if unconfirmed:
        vadd("unconfirmed", False, M.V_UNCONFIRMED % ", ".join("#" + i for i in unconfirmed))
    # EVERY REMAINING ITEM MUST DECLARE ITS STATE. "who it is blocked on" is not the same question as "is anyone working it": a list where six items all look alike cannot tell the operator what is moving and what is parked. The word must also AGREE with the harness, which is the list they see in their app.
    state_re = re.compile(
        r"\b(ongoing|in progress|in-progress|in_progress|pending|blocked|parked)\b",
        re.IGNORECASE,
    )
    ongoing_words = {"ongoing", "in progress", "in-progress", "in_progress"}
    unstated, mislabelled, uncited = [], [], []
    if REMAINING_HEADING.search(last_msg or ""):
        section = (last_msg or "")[REMAINING_HEADING.search(last_msg).start() :]
        for tid, _sub, status in tasks:
            line = next(
                (ln for ln in section.splitlines() if re.search(r"#%s\b" % re.escape(tid), ln)),
                "",
            )
            if not line:
                continue  # the missing-id check below already covers this
            found = state_re.search(line)
            if not found:
                unstated.append(tid)
                continue
            word = found.group(1).lower()
            # A BLOCKER IS A CLAIM ABOUT REALITY, SO IT NEEDS A SOURCE. Scoped deliberately narrow. Exempt anything already backed by machinery this hook can SEE: a running background task or a live lease means there is a real, named object being waited on, and "blocked on the operator" has its own check above. What survives the filter is exactly the Wave C class: a prose blocker
            # naming a phase of this project, which is the one shape nobody can check.
            if (
                word in ("blocked", "parked")
                and not live_bg
                and not in_flight
                and not re.search(r"\byou\b", line, re.IGNORECASE)
            ):
                ok, detail = citation_state(root, line)
                if not ok:
                    uncited.append("#%s %s" % (tid, detail))
            if status == "in_progress" and word not in ongoing_words:
                mislabelled.append("#%s is in_progress but reads '%s'" % (tid, word))
            elif status == "pending" and word in ongoing_words:
                mislabelled.append("#%s is pending but reads '%s'" % (tid, word))
    ns.update(R.exports(locals(), ("detail", "exc", "i", "mislabelled", "uncited", "unstated")))


@R.segment("idle-detect")
def _stop_idle_detect(ns):
    """Segment "idle-detect" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    if "i" in ns:
        i = ns["i"]
    in_flight = ns["in_flight"]
    last_msg = ns["last_msg"]
    live_bg = ns["live_bg"]
    live_work_crons = ns["live_work_crons"]
    open_items = ns["open_items"]
    tasks = ns["tasks"]
    vadd = ns["vadd"]
    # ---- I6: static idle detection (v8; below the scan since v9) ------------ Disjoint from the stuck detector by geometry: stuck is active-but-futile and needs three stops; this is inactive-with-nothing-inbound, whose deadliest form produces NO further stops, so the counter never fires. Scoped to tasks: open [ ] items and undefaulted [?] already block above, and a worklist of
    # defaulted [?] is time-boxed autonomy, which may stop. Any live cron counts as a wake-up.
    idle_tasks = [
        i
        for i, _, _ in tasks
        if not re.search(r"#%s\b[^\n]*You \(User Thinks So\)" % re.escape(i), last_msg or "")
    ]
    if idle_tasks and not in_flight and not live_bg and not live_work_crons and not open_items:
        vadd("idle", False, M.V_IDLE % ", ".join("#" + i for i in idle_tasks[:8]))
    ns.update(R.exports(locals(), ("i",)))


@R.segment("ladder-rungs")
def _stop_ladder_rungs(ns):
    """Segment "ladder-rungs" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    ladder_gone = ns["ladder_gone"]
    ladder_idle = ns["ladder_idle"]
    ladder_inv = ns["ladder_inv"]
    ladder_res = ns["ladder_res"]
    me8 = ns["me8"]
    vadd = ns["vadd"]
    worker_rows = ns["worker_rows"]
    # ---- v10: the blocking ladder rungs. Rung 1 (ping) NEVER blocks; it rides the report below. Each blocking rung fired at most once per (item, stamp) -- see wl_liveness.ladder.
    facts = "\n".join("    " + w for w in worker_rows) or "    (no background tasks running)"
    if ladder_inv:
        vadd(
            "ladder-investigate",
            True,
            M.V_LADDER_INVESTIGATE % ("\n".join("    " + s for s in ladder_inv), facts, me8),
        )
    if ladder_gone:
        vadd(
            "ladder-gone",
            True,
            M.V_LADDER_INVESTIGATE_GONE
            % ("\n".join("    " + s for s in ladder_gone), facts, me8, me8),
        )
    if ladder_idle:
        # ITS OWN VERDICT, not folded into `gone`. A gone worker is absent from the harness list; an idle one FINISHED ITS TURN and said so in its own transcript, and may still be resumable. Same remedies, different fact, and conflating them would put "is not in the harness list any more" in front of a teammate that is merely between turns.
        vadd(
            "ladder-idle",
            True,
            M.V_LADDER_INVESTIGATE_GONE
            % ("\n".join("    " + s for s in ladder_idle), facts, me8, me8),
        )
    if ladder_res:
        vadd(
            "ladder-resolve",
            True,
            M.V_LADDER_RESOLVE % ("\n".join("    " + s for s in ladder_res), facts, me8),
        )


def ready_unstaffed(cap):
    """{"clusters": [ids], "targets": [names], "lanes": [ids]} of the `ready-unstaffed` check over a `wl_writersnow.capacity` model: the free startable clusters the host's memory has room for and the live targets with startable boxes that are neither staffed nor held, a released hold included (`wl_writersnow.staffing_subject`), and the free hand-run and read-only lanes the host has room for under the 16-agent lane cap (`wl_writersnow.lanes_ready`, operator ruling 2026-12-18). All empty with no model and with a roster that could not count (`live` None): a blind roster cannot say a target has no runner."""
    import wl_writersnow

    if not cap or cap.get("live") is None:
        return {"clusters": [], "targets": [], "lanes": []}
    return {
        **wl_writersnow.staffing_subject(cap),
        "lanes": [ln["id"] for ln in wl_writersnow.lanes_ready(cap)],
    }


def staffing_text(cap, me8):
    """The `ready-unstaffed` text: the header naming the floor and its stand-downs, then `wl_writersnow.staffing_order`, the one staffing order the survey verb prints too, then the lane order (`wl_writersnow.lane_order`) and the line naming any lane the load, the memory or the lane cap keeps back (`wl_writersnow.lane_withheld`)."""
    import wl_writersnow

    order = "\n".join(
        part
        for part in (
            wl_writersnow.staffing_order(cap, me8),
            wl_writersnow.lane_order(cap, me8),
            wl_writersnow.lane_withheld(cap),
        )
        if part
    )
    return M.V_READY_UNSTAFFED % {"who": me8, "order": order}


def staffing_demand(cap, level, note, me8) -> dict | None:
    """What `ready-unstaffed` asks for at this effort level: `{"text", "subject", "targets"}`, or None. At `on` (and a plain `off`) everything `ready_unstaffed` names; at `proof` the hand-run checks nobody runs and nothing else (`wl_effort.asks_for_drills`); at a pause nothing."""
    import wl_writersnow

    if wl_effort.asks_for_drills(level):
        owed = wl_writersnow.drills_owed(cap)
        if not owed:
            return None
        return {
            "text": M.V_DRILLS_OWED % {"targets": ", ".join(owed), "args": " ".join(owed)},
            "subject": ["drill:%s" % t for t in owed],
            "targets": True,
        }
    ready = ready_unstaffed(cap)
    if wl_effort.starts_nothing(level, note) or not any(ready.values()):
        return None
    return {
        "text": staffing_text(cap, me8),
        "subject": ["target:%s" % t for t in ready["targets"]]
        + ["cluster:%s" % c for c in ready["clusters"]]
        + ["lane:%s" % ln for ln in ready["lanes"]],
        "targets": bool(ready["targets"]),
    }


@R.segment("store-freshness")
def _stop_store_freshness(ns):
    """Segment "store-freshness" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _ss_rows = ns["_ss_rows"]
    me8 = ns["me8"]
    vadd = ns["vadd"]
    # ---- THE STORE'S FRESHNESS VERDICT (agent/plans/PLAN-stop-hook-store-status.md D2): a stale or orphaned owned item that no check above names. It fires on every stop while the item stays stale, with no latch, because every exit is one the session completes alone.
    if wl_storestatus.blocking(_ss_rows):
        vadd("wl-stale", False, wl_storestatus.render_stale(_ss_rows, me8))
    # ---- THE WEEKLY LESSONS CADENCE (agent/plans/PLAN-weekly-lessons.md D4): pending hint proposals with no weekly plan in the last 7 days, or an older weekly plan with open boxes. One session holds the claim; the landing tree (the babysit and merge phases of the PR) parks it. It owns the pending-proposal subject, so the old `hint-proposals` advisory is gone.
    try:
        _lw = wl_hints.weekly_block(
            ns["root"],
            ns["worklist"],
            ns["session_id"],
            C.utcnow().date(),
            parked=getattr(ns["_loop"], "role", "") == "landing",
        )
    except Exception as exc:
        note_read_failure("lessons-weekly", exc)
        _lw = ""
    if _lw:
        vadd("lessons-weekly", False, _lw)
    # ---- THE WRITERS-NOW CADENCE (agent/plans/PLAN-writers-now-cadence.md WN2, operator ruling #ac2de21f, halved by the operator request of 2026-11-26): no /r-writers round of this session in the last 30 minutes (wl_writersnow.WINDOW_MIN) while the Promoted queue has an open box. effort.json blocks it at `on`; it stands down in the landing tree and the merge phase (wl_writersnow.stand_down). The capacity model read below feeds `ready-unstaffed`, which took STAFF RUNNERS and REFILL from this key. A read that fails goes to the read-failure note, never to a silent pass.
    # THE REMEDY IS THE COMPILER (operator ruling ASKED:2026-12-04T05:47Z): the messages name `worklist.py --writers-now-survey`, which compiles the survey and records the round in one command. A compiled round is judged by its row alone (`wl_writersnow.judge_round`: the survey embeds the row's state_sig, and a skip row sits on an unmoved queue signature), so an unchanged round counts with no survey agent: `_wn_live` below matters only for a round an agent still writes.
    _wn_cap_problem = ""
    _wn_facts = None
    try:
        import wl_writersnow

        # A missing survey counts while something live is producing it (agent/plans/PLAN-stop-hook-retro-20261125.md R20261125.3): a live task whose raw first prompt or description names the survey file, every agent type included (the survey agent is read-only by brief, so claiming_prompts would drop it), or a live-leased item naming the round. The prompts are read once, and only when a round asks.
        _wn_prompts: dict = {}

        def _wn_live(row):
            if "_read" not in _wn_prompts:
                _wn_prompts["_read"] = {}
                try:
                    _wn_metas = wl_roster.load_metas(
                        wl_roster.session_subagents_dir(ns["event"].get("cwd"), ns["session_id"])
                    )
                    for _wn_task in ns["live_bg"]:
                        _wn_tid = str(_wn_task.get("id") or "")
                        if _wn_task.get("type") == "subagent" and _wn_tid in _wn_metas:
                            _wn_prompts["_read"][_wn_tid] = wl_leasehelp.first_prompt(
                                _wn_metas[_wn_tid]["jsonl"]
                            )
                        elif _wn_tid:
                            _wn_prompts["_read"][_wn_tid] = str(_wn_task.get("description") or "")
                except Exception as exc:
                    note_read_failure("writers-now-due", exc)
            return wl_writersnow.survey_live(
                row, _wn_prompts["_read"], ns["fold"].items, ns["_live_worker_ids"]
            )

        _wn_rows = wl_writersnow.read_rounds(ns["root"])
        _wn_fires, _wn_facts = wl_writersnow.due(
            _wn_rows,
            ns["session_id"],
            C.utcnow(),
            # A stood-down tree skips the QUEUE.md read; `due` names the stand-down either way.
            0 if wl_writersnow.stand_down(ns["_loop"]) else wl_writersnow.promoted_open(ns["root"]),
            ns["_loop"],
            root=ns["root"],
            live=_wn_live,
        )
        # THE CAPACITY REFILL (operator asks 2026-11-25 and 2026-11-26): whatever the clock says, the newest survey's unstaffed startable clusters are named while the roster counts fewer than CAPACITY_FLOOR live writers, and a survey at least REFRESH_GAP_MIN minutes old is re-run once it has none left or REFRESH_TICKS of its boxes were ticked (wl_writersnow.assess). A clock-due round below the floor carries the same clusters (wl_writersnow.short). Skipped when stood down or with no open box; a roster that could not be built gives no live-writer count, so it never refills.
        _wn_cap = None
        if _wn_facts and not _wn_facts.get("why") and _wn_facts.get("open"):
            _wn_roster = ns.get("_roster")
            # A survey read that fails leaves the clock's own verdict standing: the capacity half adds to the check and never silences it.
            # The live staffing (operator order 2026-11-27): the survey's live targets are staffed by `runner:<target>` items and held by fresh `runner-hold:<target>` items; a held cluster whose named blockers all closed is free again. The roster's writer count already holds the runners (their agent types are not read-only).
            try:
                _wn_cap = wl_writersnow.capacity(
                    _wn_rows,
                    ns["session_id"],
                    ns["root"],
                    ns["fold"].items,
                    None
                    if _wn_roster is None or _wn_roster.get("blind")
                    else len(_wn_roster.get("writers") or ()),
                    lambda: wl_writersnow.promoted_done_sigs(ns["root"]),
                    live_ids=ns["_live_worker_ids"],
                    open_sigs=lambda: wl_writersnow.promoted_open_sigs(ns["root"]),
                    # A survey row names no Owns, so a live target's verified-vmcheck is the arm's VM-CHECK:verified: the push guard's sides with per-phase digests (PLAN-proof-tree D2).
                    vm_verified=lambda: WA.vmcheck_admits_push(ns["root"]),
                )
            except Exception as exc:
                note_read_failure("writers-now-due", exc)
                _wn_cap_problem = "the writers-now capacity model raised %s: %s" % (
                    type(exc).__name__,
                    str(exc)[:120],
                )
        # A survey its round's agent is still writing is in progress, not spent: a partial file read as "no free cluster" ordered a second round over the running one (2026-12-03, round e9b67f8f at 9 minutes).
        if _wn_cap and _wn_cap.get("read"):
            _wn_cap["producing"] = wl_writersnow.producing(_wn_cap, _wn_rows, _wn_live)
        _wn_kind, _wn_why = wl_writersnow.assess(_wn_fires, _wn_facts, _wn_cap)
    except Exception as exc:
        note_read_failure("writers-now-due", exc)
        _wn_kind = ""
        _wn_cap = None
        _wn_cap_problem = "the writers-now cadence read raised %s: %s" % (
            type(exc).__name__,
            str(exc)[:120],
        )
    # ---- A HOLD THAT STARVES READY WORK (operator request 2026-12-08T05:52Z, wl_starve): `starving-hold`, a FLOOR key (wl_floor). A hold this session placed (a `runner-hold:` item on a live target or a cluster, or a `./run.sh worktree hold` record) that has stood AGE_MIN minutes on a release condition nothing works on, over startable work, orders /r-unblock. It runs before `ready-unstaffed` because a starving hold stops counting as staffing (`wl_starve.release_in_cap` rewrites the capacity model in place). Stood down by the landing tree and the merge phase, by a pause, and for 20 minutes after an /r-unblock run of this session (wl_starve.MARKER_REL). A reader that fails is named in the text when a hold starves and in the read-failure note otherwise, never a silent pass.
    try:
        import wl_starve
        import wl_writersnow

        _sh_cfg = ns.get("_cfg")
        if not wl_writersnow.stand_down(ns["_loop"]) and not wl_effort.starts_nothing(
            getattr(_sh_cfg, "effort", None), (getattr(_sh_cfg, "notes", None) or {}).get("effort")
        ):
            _sh_cap = _wn_cap
            if _sh_cap is None and not _wn_cap_problem and _wn_facts and not _wn_facts.get("open"):
                # No open Promoted box: no live target or cluster has startable work.
                _sh_cap = {
                    "targets": [
                        {"target": t, "startable": 0, "state": "unstaffed"}
                        for t in wl_writersnow.LIVE_TARGETS
                    ],
                    "held_out": [],
                }
            _sh = wl_starve.assess(
                ns["root"],
                ns["fold"].items,
                ns["session_id"],
                C.utcnow(),
                ns["_live_worker_ids"],
                _sh_cap,
                _wn_cap_problem,
            )
            wl_starve.release_in_cap(_wn_cap, _sh["starved"])
            if _sh["text"]:
                vadd(
                    "starving-hold",
                    False,
                    _sh["text"],
                    subject=["%s:%s" % (h["kind"], h["id"]) for h in _sh["starved"]],
                    latch_min=30,
                )
            elif _sh["problems"]:
                note_read_failure("starving-hold", RuntimeError("; ".join(_sh["problems"])))
    except Exception as exc:
        note_read_failure("starving-hold", exc)
    # ---- READY WORK NEVER IDLES (operator ruling ASKED:2026-12-04, item #57610e77): `ready-unstaffed`, a FLOOR key (wl_floor), so it blocks at every effort level. It fires while the capacity model above shows a live target with startable boxes that is neither staffed nor held (`wl_writersnow.unstaffed`, a released hold included), a free startable cluster the host's memory has room for, or a free hand-run or read-only lane the host has room for (`wl_writersnow.lanes_ready`: under 16 live agents, the 1-minute load at or below the CPU count, 15% of the memory available; operator ruling 2026-12-18); the text is `staffing_text`. It took STAFF RUNNERS and REFILL from `writers-now-due`, which keeps the clock and the survey refresh. Stood down by the landing tree and the merge phase (no capacity is read there), by a roster that cannot count, and by a pause (effort `off` with a `pause:` note); effort `off` without that note still blocks. The latch keeps an unchanged set of targets and clusters from holding every stop: it surfaces again after 30 minutes or when the set changes.
    try:
        _ru_cfg = ns.get("_cfg")
        _ru_ask = staffing_demand(
            _wn_cap,
            getattr(_ru_cfg, "effort", None),
            (getattr(_ru_cfg, "notes", None) or {}).get("effort"),
            me8,
        )
        if _ru_ask:
            # The verdict segment keeps this key under the concurrency wait while it names a live target (`wait_keeps`).
            ns["_ru_targets_owed"] = _ru_ask["targets"]
            vadd(
                "ready-unstaffed",
                False,
                _ru_ask["text"],
                subject=_ru_ask["subject"],
                latch_min=30,
            )
    except Exception as exc:
        note_read_failure("ready-unstaffed", exc)
    if _wn_kind == "due" and _wn_why == wl_writersnow.WHY_CLOCK:
        vadd(
            "writers-now-due",
            False,
            M.V_WRITERS_NOW_DUE % wl_writersnow.due_fields(_wn_facts, me8)
            + (
                M.V_WRITERS_NOW_SHORT % wl_writersnow.refill_fields(_wn_cap, me8)
                if wl_writersnow.short(_wn_cap)
                else ""
            ),
        )
    elif _wn_kind == "due":
        vadd(
            "writers-now-due",
            False,
            M.V_WRITERS_NOW_REFRESH
            % wl_writersnow.refresh_fields(_wn_facts, _wn_cap, _wn_why, me8),
        )


@R.segment("store-fold")
def _stop_store_fold(ns):
    """Segment "store-fold" of run_stop (wl_stopregistry.REGISTRY): the once-per-24-hours snapshot fold and hook-ledger rotation (PLAN-tooling-code-reduction.md CR9). A stop inside the window pays one stat; a failure goes to the read-failure note, which the ci-waiting segment names as one advisory, and never blocks."""
    worklist = ns["worklist"]
    me8 = ns["me8"]
    for _site, _exc in wl_snapshot.housekeeping(
        worklist, worklist.with_suffix(".housekeeping-stamp"), me=me8
    ).items():
        note_read_failure(_site, _exc)


@R.segment("ci-waiting")
def _stop_ci_waiting(ns):
    """Segment "ci-waiting" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    if "b" in ns:
        b = ns["b"]
    deferred_recs = ns["deferred_recs"]
    event = ns["event"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    last_msg = ns["last_msg"]
    live_bg = ns["live_bg"]
    me8 = ns["me8"]
    mislabelled = ns["mislabelled"]
    if "r" in ns:
        r = ns["r"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    uncited = ns["uncited"]
    unstated = ns["unstated"]
    vadd = ns["vadd"]
    worklist = ns["worklist"]
    # ---- v12 CI-WAITING FORCE. The observed failure, three times in one night: the only thing in flight is a CI watch, the run is healthy, and the stop is a Remaining table while 30+ aged [?] sit untouched. When watching CI is ALL the in-flight work, waiting is not a valid stop: the aged backlog is demanded, oldest first, bounded per stop. Every named item has a single-turn solo
    # exit (do it and tick, execute its DEFAULT early, or re-justify with --defer, which resets its age below CI_FORCE_MIN_AGE), so pressure converts into action, never a deadlock.
    ci_watching, watch_desc = wl_ci.ci_watch_only(live_bg)
    if ci_watching:
        backlog = [
            r for r in deferred_recs if (C.stamp_age_min(r.get("upd", "")) or 0) >= CI_FORCE_MIN_AGE
        ]
        if backlog:
            backlog.sort(key=lambda r: (-(C.stamp_age_min(r.get("upd", "")) or 0), r.get("id", "")))
            rows = []
            for r in backlog[:CI_FORCE_PER_STOP]:
                if not C.DEFAULT_TOKEN.search(r["line"]):
                    verb = (
                        "give it a DEFAULT and a WHY/HOW with --defer %s %s, "
                        "or just do it and --tick" % (me8, r["id"])
                    )
                elif not deferral_is_justified(r):
                    verb = (
                        "do it now and --tick %s %s '<evidence>', or justify "
                        "it with --defer (WHY/HOW)" % (me8, r["id"])
                    )
                elif deferral_waits_on_ci(r):
                    verb = (
                        "execute its DEFAULT now and --tick %s %s "
                        "'<evidence>'; the wait was the only reason to hold it" % (me8, r["id"])
                    )
                else:
                    # Its WHY names something the run cannot settle, so ordering the DEFAULT here would order past a reason this session already wrote down and the judge already audited.
                    verb = (
                        "the WAIT is not what holds this one -- its WHY says: %s. "
                        "Advance whatever part of it you own and --update %s %s, or "
                        "--tick it if that part is finished. Do not execute a DEFAULT "
                        "whose WHY reserves the act."
                        % (
                            ((S.deferral_justification(r) or {}).get("why") or "")[:110].strip()
                            or "(unreadable)",
                            me8,
                            r["id"],
                        )
                    )
                rows.append(
                    "    #%s (sat %dm) %s\n        NEXT: %s"
                    % (r["id"], C.stamp_age_min(r.get("upd", "")) or 0, S.brief_text(r, 120), verb)
                )
            vadd("ci-waiting", False, M.V_CI_WAITING % (watch_desc, len(backlog), "\n".join(rows)))
    # CLAUDE.md rule 2 says discovery is always in scope and FIXING is the default;
    # the "found, not fixed" list is meant as a last resort, not a parking bay. A session that ends every turn with one has converted a fixing rule into a reporting habit, which is exactly what the operator objected to. ANCHORED TO A LINE START, because the first version matched the phrase ANYWHERE and promptly fired on a message that was DESCRIBING this very check ("2. \"Found,
    # not fixed\" is now a blocking phrase"). A gate that cannot survive being written about is too broad. A real list leads a line, optionally behind markdown emphasis or a heading marker; a mention sits mid-sentence or inside quotes or backticks, none of which match here.
    if uncited:
        vadd("uncited", False, M.V_UNCITED % "\n".join("    " + u for u in uncited))
    # THE CITED-GATE PRE-CHECK (PLAN-trap-enforcement.md W4-cited-gate), beside the citation checks and with no model call: a pass claimed for a gate id no registry defines. See wl_judge.phantom_gate_claims.
    with contextlib.suppress(Exception):  # a heuristic must never wedge a stop
        _phantom = wl_judge.phantom_gate_claims(last_msg, root)
        if _phantom:
            vadd("phantom-gate", False, wl_judge.V_PHANTOM_GATE % ", ".join(_phantom))
    # THE GATE-CONTRACT DUTY (PLAN-ciquick-gate-contract.md C3): the branch grew .ci/policy/gate-contract-baseline.json, so a gate shipped without its contract. See wl_gatecontract.text.
    with contextlib.suppress(
        Exception
    ):  # a missing module or unreadable baseline must never wedge a stop
        import wl_gatecontract

        _gc = wl_gatecontract.text(root)
        if _gc:
            vadd("gate-contract", False, _gc)
    # THE DEPLOY-INVENTORY REPORT (agent/plans/PLAN-cloud-inventory.md DI7, DI8): the missing matrix cells of the deploy inventory, from the gate's static half and its cached company half, never the network. A cell the baseline does not hold is a violation (`deploy-inventory`, an `advise` row of effort.json since the ruling of 2026-12-18: it joins the advisory digest at effort on and blocks once when left unchanged for 24 hours); a report of held cells only is raised as the advisory twin under the same key, so it rides the same digest. See wl_deployinv.text.
    with contextlib.suppress(
        Exception
    ):  # a missing module or unreadable cache must never wedge a stop
        import wl_deployinv

        _di, _di_new = wl_deployinv.text(root)
        if _di and _di_new:
            vadd("deploy-inventory", False, _di)
        elif _di:
            outq_add(worklist, session_id, state_doc, "deploy-inventory", _di, 2, refresh_min=360)
    # THE PREVIEW-SMOKE CHECK (agent/plans/PLAN-preprod-simulation.md D-merge, box M1): the landing tree's stop blocks while an open ready PR head has neither a `success` Smoke Test Preview job nor a matching local receipt, the reading block_admin_merge refuses the merge on. Effort key `preview-smoke`; the development tree never reads it.
    if getattr(ns.get("_loop"), "role", "") == wl_prscope.LANDING:
        with contextlib.suppress(
            Exception
        ):  # a missing module or an unreadable gh answer must never wedge a stop
            import wl_previewsmoke

            _pv_text = wl_previewsmoke.text(root)
            if _pv_text:
                vadd("preview-smoke", False, _pv_text)
    if re.search(
        r"^[ \t>*_#-]{0,6}found,?[ \t]+not[ \t]+fixed\b",
        last_msg or "",
        re.IGNORECASE | re.MULTILINE,
    ):
        vadd("found-not-fixed", False, M.V_FOUND_NOT_FIXED)
    # The same rule, the phrasings the narrow pattern above never saw. Kept as a SEPARATE key so the original stays exactly as pinned by its own tests.
    try:
        _deferred = deferred_findings(
            last_msg or "",
            tracked_ids=[
                r["id"]
                for r in fold.items
                if r.get("state") in (" ", ">", "?") and C.owned_by_me(r.get("owner"), session_id)
            ],
        )
    except Exception as exc:
        note_read_failure("deferred-findings", exc)
        _deferred = []
    if _deferred:
        vadd(
            "deferred-finding",
            False,
            M.V_DEFERRED_FINDING % "\n".join("    " + d for d in _deferred),
        )
    try:
        _deflect_fired, _deflect_text = wl_deflect.check(
            worklist, session_id, event.get("transcript_path")
        )
    except Exception as exc:
        note_read_failure("deflected-finding", exc)
        _deflect_fired, _deflect_text = False, ""
    if _deflect_fired:
        vadd("deflected-finding", False, M.V_DEFLECTED_FINDING % _deflect_text)
    # BACKGROUND SHELL HYGIENE (wl_bgsweep.findings): undeclared orphans, plus the declared shells no declaration excuses -- pure wait loops past BGSWEEP_AGE_MIN, duplicate waiters on one target, shells a finished sub-agent left running, and stdin-starved shells (blocked reading the harness stdin, no CPU), declared or not; stalled declared tasks ride the bg-live-work advisory. Kept by the PR loop's and the landing tree's stand-down (wl_standdown._LOOP_DUTIES): hygiene of this session's own process tree is not plan scope.
    try:
        _bg_find = wl_bgsweep.findings(
            live_ids={str(b.get("id")) for b in live_bg},
            owners=lambda ages: wl_bgsweep.owner_context(event, event.get("cwd"), session_id, ages),
        )
    except Exception as exc:
        note_read_failure("bg-sweep", exc)
        _bg_find = []
    if getattr(_bg_find, "unread", ""):
        note_read_failure("bg-sweep", RuntimeError(_bg_find.unread))
    # Live work (a shell whose descendant does real work, wl_bgsweep.LIVE_WORK) is never a kill order: it rides the advisory queue once, age-free, and only the kill orders below block.
    _bg_live = wl_bgsweep.live_work_report(_bg_find)
    if _bg_live:
        outq_add(worklist, session_id, state_doc, "bg-live-work", _bg_live, 1, refresh_min=24 * 60)
    _bg_find = [_f for _f in _bg_find if wl_bgsweep.is_kill_order(_f)]
    if _bg_find:
        _bg_rows = [
            M.V_BG_ORPHAN_ROW
            % {
                "pid": _f.pid,
                "age": ("%.1f" % _f.age_min) if _f.age_min is not None else "unknown",
                "why": wl_bgsweep.describe(_f),
                "cmd": _f.cmd[:160],
                "kill": wl_bgsweep.kill_command(_f),
            }
            for _f in _bg_find
        ]
        vadd(
            "bg-orphan",
            False,
            M.V_BG_ORPHAN % (len(_bg_find), wl_bgsweep.BGSWEEP_AGE_MIN, "".join(_bg_rows)),
        )
    # Every reader above that fell back to its empty default is named here, once: an advisory, never a block, so naming a failure cannot widen what any check blocks on. The judge segment names the ones that fail after this point.
    if READ_FAILURES:
        name_read_failures(worklist, session_id, state_doc)
    else:
        outq_drop(state_doc, "check-read-failed")
    if unstated:
        vadd("unstated", False, M.V_UNSTATED % ", ".join("#" + i for i in unstated))
    if mislabelled:
        vadd("mislabelled", False, M.V_MISLABELLED % "; ".join(mislabelled))
    ns.update(R.exports(locals(), ("b", "exc", "r")))


@R.segment("plan-fidelity")
def _stop_plan_fidelity(ns):
    """Segment "plan-fidelity" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _cfg = ns["_cfg"]
    _in_standdown = ns["_in_standdown"]
    event = ns["event"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    last_msg = ns["last_msg"]
    lines = ns["lines"]
    me8 = ns["me8"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    worklist = ns["worklist"]
    # ---- v20 PLAN FIDELITY. Cheap when there is no approved plan (one bounded transcript scan, incremental after the first stop), and it spends a model call only when a plan EXISTS and the tracked items look coarse against it. A degraded run is QUEUED rather than blocked or dropped: the queue survives the block stops this session is likely to be having, so the note lands on the
    # first clean one instead of vanishing. The trade is that a session which never reaches a clean stop is told late, the same trade the agent hint already makes and for the same reason.
    # Paid (a model call); its verdict would be stood down in a cap-saturated wait anyway, so it is not bought.
    if not wl_judge.disabled(_cfg) and not _in_standdown:
        _pf_note, _pf_violation = "", ""
        try:
            _pf_note, _pf_violation = planfid_check(
                worklist, session_id, event, fold, lines, me8, last_msg
            )
        except Exception as exc:
            _pf_note = M.V_PLANFID_DEGRADED % ("it raised %s: %s" % (type(exc).__name__, exc))[:160]
        if _pf_violation:
            vadd("plan-fidelity", True, _pf_violation)
        if _pf_note:
            outq_add(
                worklist, session_id, state_doc, "planfid-degraded", _pf_note, 1, refresh_min=60
            )
    # DELIBERATELY NOT CHECKED: "no task is in_progress". A queue where everything is honestly parked is a legitimate state, and blocking on it would nag a session that is correctly waiting. The case that actually matters -- driving something while the operator's list still shows it pending -- is caught by the agreement check above, which fires when the message says "ongoing" and
    # the harness disagrees.
    # NOT CHECKED EITHER: an open task id the Remaining section omits. The `out-of-sync` check that demanded every id was retired (agent/plans/PLAN-stop-hook-store-status.md D6, box R1): the hook renders the item table from the store (wl_storestatus), so a copy in the message proves nothing the store does not.
    ns.update(R.exports(locals(), ("exc",)))


@R.segment("trapguard")
def _stop_trapguard(ns):
    """Segment "trapguard" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    event = ns["event"]
    hook_file = ns["hook_file"]
    last_msg = ns["last_msg"]
    me8 = ns["me8"]
    msg_readable = ns["msg_readable"]
    report_sig = ns["report_sig"]
    something_remains = ns["something_remains"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    worklist = ns["worklist"]
    # ---- TRAPGUARD RULE ERRORS (PLAN-trap-enforcement.md section 4.3.4), in the ALWAYS tier: the PostToolUse dispatcher skips a rule that raised, so the rule went silent on that call, and a guard failing silently is the exact trap that surface exists for. Not gated on remaining work -- the log is machine-wide and the failure is real whatever this session is doing.
    with contextlib.suppress(Exception):  # reading a ledger must never wedge a stop
        _tg_errors = wl_trapfires.errors_violation()
        if _tg_errors:
            vadd("trapguard-errors", True, _tg_errors)
    if something_remains and not msg_readable:
        vadd(
            "hook-blind",
            True,
            M.V_HOOK_BLIND
            % (
                event.get("transcript_path", ""),
                worklist.with_suffix(".lastevent-%s.json" % me8),
                hook_file,
            ),
        )
    elif (
        something_remains
        and not REMAINING_HEADING.search(last_msg or "")
        # v14 gap 6: an unchanged world accepts the banked report instead of demanding a byte-identical restatement.
        and state_doc.get("last_report_sig") != report_sig
    ):
        vadd(
            "no-remaining",
            False,
            M.V_NO_REMAINING,
        )
    # PLAIN WORDS (operator ruling ASKED:2026-12-04T14:1xZ): the final message names work by what it does, a label only in parentheses after that name. Pure regex, no model call.
    if msg_readable:
        _pw = wl_plainwords.violation(last_msg)
        if _pw:
            vadd("plain-words", False, _pw)


@R.segment("admit")
def _stop_admit(ns):
    """Segment "admit" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    event = ns["event"]
    last_msg = ns["last_msg"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    vadd = ns["vadd"]
    worklist = ns["worklist"]
    # ---- ADMISSION PREFILTER, ABOVE THE BLOCK EXIT (agent/plans/PLAN-stop-hook-continuity.md P0.4). wl_admit's docstring promises Tier R is appended "always, BEFORE any model call", and until 2026-09-24 that was false on every blocked stop: the prefilter sat after the block exit, so a busy session that admitted a mistake left no record at all. The regex pass is under 0.4 ms
    # with zero tokens; the model call stays on the judge path below. Recorded once per turn signature, so a turn that stays blocked across several stops is one row, not one per stop.
    admit_text = wl_admit.turn_text(event.get("transcript_path", "")) or last_msg
    admit_sig = wl_admit.turn_sig(admit_text)
    admit_settled, _admit_corrupt = wl_admit.load_settled(worklist, session_id)
    admit_hits = [] if admit_sig in admit_settled else wl_admit.prefilter(admit_text)
    if admit_hits and state_doc.get("admit_tier_r") != admit_sig:
        wl_admit.record_hits(worklist, session_id, admit_hits, admit_sig)
        state_doc["admit_tier_r"] = admit_sig

    # /r-wisdom, once per context near compaction (ctx_budget.WISDOM_FRACTION): the in-flight work goes to sub-agents with full briefs before the summary replaces this context. Added HERE, before the effort verdict, like the tuner below, so every block exit carries it; always-tier, because a rotation that skips it past compaction loses it for good.
    _wisdom = wisdom_due(root, session_id, state_doc)
    if _wisdom:
        vadd("wisdom-due", True, _wisdom)
    ns.update(R.exports(locals(), ("admit_hits", "admit_settled", "admit_sig", "admit_text")))


@R.segment("effort")
def _stop_effort(ns):
    """Segment "effort" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _cfg = ns["_cfg"]
    if "_ev" in ns:
        _ev = ns["_ev"]
    astate = ns["astate"]
    bgwait_due = ns["bgwait_due"]
    fold = ns["fold"]
    last_msg = ns["last_msg"]
    root = ns["root"]
    session_id = ns["session_id"]
    state_doc = ns["state_doc"]
    violations = ns["violations"]
    worklist = ns["worklist"]
    # ---- THE EFFORT LEVEL (agent/plans/PLAN-stop-hook-effort.md), applied ONCE, here, after every check has had its say and before the roster's honest suppression and the stand-down profiles: each violation blocks, joins the advisory digest or is dropped, by its row in .claude/config/effort.json (two levels since the operator ruling ASKED:2026-12-04, item #57610e77; the `advise` mark since the ruling of 2026-12-18). The FLOOR (wl_floor) blocks at every level, and STATE.md joins it while compaction is due.
    _compaction_due = astate in _COMPACTION_ASTATES and _ctx_late_band(session_id)
    # THE OUTCOME LEDGER (agent/plans/PLAN-stop-hook-effort-tuning.md T1): this stop's emissions get ids and earlier ones are classified into agent/ledgers/effort-outcomes.jsonl. Never raises.
    wl_outcomes.observe(
        root,
        worklist,
        session_id,
        state_doc,
        _cfg.effort,
        violations,
        fold,
        last_msg,
        _compaction_due,
    )
    # THE EFFORT TUNER, once per context near compaction (agent/plans/PLAN-stop-hook-effort-tuning.md T4): queued HERE, above every block exit, so a session that keeps blocking near compaction still gets it (the block digest delivers a one-line advisory outright); STICKY and priority 1, so it waits in the queue until a stop delivers it, and the request is recorded only once it is queued.
    with contextlib.suppress(Exception):  # an advisory must never wedge a stop
        _tune = wl_effort_tune.request_due(root, session_id)
        if _tune and outq_add(
            worklist, session_id, state_doc, "effort-tune", _tune[0], 1, sticky=True
        ):
            wl_effort_tune.mark_requested(root, session_id, _tune[1], _tune[2])
    violations = advise_split(state_doc, violations, _cfg.effort, _compaction_due)
    # An advisory of this stop, a check's or the queue's, whose content stood unchanged for 24 hours blocks once.
    violations.extend(advise_stale(state_doc))
    if bgwait_due and not any(k == "bg-report" for k, _a, _t in violations):
        bgwait_due = False  # turned down by the level, not delivered
    ns.update(R.exports(locals(), ("_compaction_due", "bgwait_due", "violations")))


@R.segment("verdict")
def _stop_verdict(ns):
    """Segment "verdict" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _bg_actionable = ns["_bg_actionable"]
    _cfg = ns["_cfg"]
    _compaction_due = ns["_compaction_due"]
    _in_conc_wait = ns["_in_conc_wait"]
    _in_bg_wait = ns.get("_in_bg_wait", False)
    _intent = ns["_intent"]
    _loop = ns["_loop"]
    _loop_err = ns["_loop_err"]
    _on_loop = ns["_on_loop"]
    _queued_recs = ns["_queued_recs"]
    _roster = ns["_roster"]
    if "_rv" in ns:
        _rv = ns["_rv"]
    _ss_reason = ns["_ss_reason"]
    _ss_system = ns["_ss_system"]
    _tree_parks = ns["_tree_parks"]
    actionable_remains = ns["actionable_remains"]
    astate = ns["astate"]
    if "b" in ns:
        b = ns["b"]
    bg_verdicts = ns["bg_verdicts"]
    bgwait_due = ns["bgwait_due"]
    carried_through_pause = ns["carried_through_pause"]
    ci_report = ns["ci_report"]
    counter = ns["counter"]
    if "exc" in ns:
        exc = ns["exc"]
    if "guide" in ns:
        guide = ns["guide"]
    guide_empty = ns["guide_empty"]
    hook_file = ns["hook_file"]
    if "i" in ns:
        i = ns["i"]
    if "k" in ns:
        k = ns["k"]
    last_msg = ns["last_msg"]
    live_bg = ns["live_bg"]
    me8 = ns["me8"]
    queue_note = ns["queue_note"]
    reg_forgot = ns["reg_forgot"]
    root = ns["root"]
    session_id = ns["session_id"]
    if "shown" in ns:
        shown = ns["shown"]
    spend_display_latches = ns["spend_display_latches"]
    state_doc = ns["state_doc"]
    if "t" in ns:
        t = ns["t"]
    if "v" in ns:
        v = ns["v"]
    violations = ns["violations"]
    vsig_keys = ns["vsig_keys"]
    worklist = ns["worklist"]
    # ---- THE TREE'S PARKS (agent/plans/PLAN-two-track-merge-dev.md LT5, wl_prscope.tree_parks): a parked key's finding rides the advisory queue under its own key, the way the effort level moves one. An `always` finding (a check that raised) is never parked.
    violations = park_tree_keys(
        violations,
        _tree_parks,
        getattr(_loop, "role", ""),
        lambda key, text: outq_add(worklist, session_id, state_doc, key, text, 1, refresh_min=0),
    )

    # Saved EAGERLY. The state doc is bookkeeping that must survive every exit below, several of which emit without saving -- exactly the shape that made the output queue lose latched sections before it was moved to compute-time persistence.
    S.save_state(worklist, session_id, state_doc)
    # ---- THE ROSTER'S HONEST SUPPRESSION (wl_roster.ROSTER_SUPPRESSES), in ONE place, just ahead of the cadence gate so every check has had its say. An HONEST roster means every item in flight is leased to a live worker the hook verified itself, so the pushes that exist to ask "is the waiting real" have their answer. Only those keys drop: CI red, pr-finish, the
    # judge tier and every integrity check still block, and the roster's own ping keys were added above in every state. `agent-state` drops only for `stale`; `bg-report` only when no task outside the roster (a shell the OS did not confirm, a teammate) is running and no harness task is actionable, because those keep their 15-minute check-in.
    _guide_pre_roster, _guide_empty_pre_roster = guide, guide_empty
    if _roster is not None and _roster["state"] == "HONEST":
        _outside = [
            b
            for b in live_bg
            if not (
                (b.get("type") == "subagent" and str(b.get("id") or "") in _roster["verified"])
                or (
                    b.get("type") == "shell"
                    and bg_verdicts.get(str(b.get("id") or "")) == "confirmed"
                )
            )
        ]

        def _roster_drops(key):
            if key not in wl_roster.ROSTER_SUPPRESSES:
                return False
            if key == "agent-state":
                return astate == "stale"
            if key == "bg-report":
                return not _outside and not _bg_actionable
            return True

        violations = [v for v in violations if not _roster_drops(v[0])]
        if bgwait_due and not any(k == "bg-report" for k, _a, _t in violations):
            bgwait_due = False  # stood down, not delivered: the "last delivered" stamp stays true
        if not violations:
            # The allow carries the roster in place of a push, AHEAD of the guide, so the session can see what it is being trusted with and when the next status is owed.
            _honest = M.N_ROSTER_HONEST % (
                len(_roster["writers"]),
                len(_roster["readers"]),
                wl_roster.next_status_due(_roster),
                "\n".join(wl_roster.summary_lines(_roster)),
            )
            guide = _honest + ("\n\n" + guide if guide else "")
            guide_empty = False
    # ---- THE STAND-DOWN, a stricter second pass after the HONEST one: the concurrency-saturated wait (agent/plans/PLAN-stop-hook-cap-saturated-wait.md step 6, narrowed to file-clash queues by agent/plans/PLAN-unlimited-writers.md), whose keep-list lives in wl_standdown. The STATE.md demand
    # survives only when compaction is imminent (the late band, ~2% before auto-compact) and the document is not current.
    # THE PR LOOP (agent/plans/PLAN-stop-hook-one-plan-scope.md Design 4) is the third profile, applied when neither narrower declaration holds: the live plan set (the PR's plans and every Promoted plan with an open box), its CI and reviews, its epics' items and the loop's duties block; everything else is parked and named in the N_PR_SCOPE line.
    # THE LANDING TREE (agent/plans/PLAN-simple-two-tree-loop.md B2) stands down by its tree role: wl_standdown.profile_for picks LANDING_TREE there.
    _profile = wl_standdown.profile_for(getattr(_loop, "role", ""), _in_conc_wait, _on_loop)
    _pr_scope_stood: dict[str, int] = {}
    if _profile is not None:

        def _keeps(v):
            # The background wait keeps the pure wait's own check-in (bg-report), how a hung job gets noticed, and the FLOOR.
            return wait_keeps(
                _profile,
                v[0],
                v[1],
                _compaction_due,
                _in_bg_wait,
                ns.get("_ru_targets_owed", False),
            )

        _dropped = sorted({v[0] for v in violations if not _keeps(v)})
        violations = [v for v in violations if _keeps(v)]
        if _compaction_due:
            _cnote = M.N_CONC_WAIT_COMPACTION
            violations = [
                (k, a, t + "\n" + _cnote) if k in _profile.compaction_keys else (k, a, t)
                for k, a, t in violations
            ]
        if bgwait_due and not any(k == "bg-report" for k, _a, _t in violations):
            bgwait_due = False  # stood down, not delivered
        if _profile in (wl_standdown.PR_LOOP, wl_standdown.LANDING_TREE):
            state_doc.pop("concwait", None)
            _ps = state_doc.get("prscope")
            if not isinstance(_ps, dict) or not isinstance(_ps.get("parked"), dict):
                _ps = {"parked": {}}
            for _base_key in {str(k).split(":", 1)[0] for k in _dropped}:
                _ps["parked"][_base_key] = int(_ps["parked"].get(_base_key) or 0) + 1
                _pr_scope_stood[_base_key] = _ps["parked"][_base_key]
            _ps["parked_now"] = len(_dropped)
            state_doc["prscope"] = _ps
        else:
            state_doc["concwait"] = {
                "at": C.stamp_now(),
                "dropped": _dropped,
                "astate": astate,
                "compaction_due": _compaction_due,
            }
            if not violations:
                # THE CONCURRENCY-SATURATED WAIT (agent/plans/PLAN-plan-priority-concurrency.md section 5c): every queued item is held by a live plan, so there is nothing to start.
                _rv = _roster or {}  # never empty here: both waits are False without a roster
                _note = (
                    (M.N_BG_WAIT % (len(live_bg), len(_dropped)))
                    if _in_bg_wait
                    else M.N_CONC_WAIT
                    % (
                        len(_rv.get("writers") or ()),
                        ", ".join(str(w)[:8] for w in _rv.get("writers") or ()) or "none",
                        int(_rv.get("queued") or 0),
                        ", ".join(wl_roster.queue_holder_plans(_rv)) or "?",
                        len(_dropped),
                        wl_roster.next_status_due(_rv),
                    )
                )
                # The background wait keeps the whole guide (the roster summary and the check-in), the concurrency wait its pre-roster part.
                _base = (
                    ("" if guide_empty else guide)
                    if _in_bg_wait
                    else ("" if _guide_empty_pre_roster else _guide_pre_roster)
                )
                guide = _note + ("\n\n" + _base if _base else "")
                guide_empty = False
    else:
        state_doc.pop("concwait", None)
    # THE ONE QUEUED LINE (M.N_PR_SCOPE), on every stop on the loop: it rides the allow's guide and every block's extras, so a reader with no memory of the ruling learns it from the hook's own text.
    _pr_scope_line = ""
    if _loop is not None and _on_loop:
        try:
            _pr_scope_line = pr_scope_line(_loop, root, me8, len(_queued_recs), _pr_scope_stood)
        except Exception as exc:
            _pr_scope_line = "THIS IS A HOOK BUG: the N_PR_SCOPE line failed: %s: %s" % (
                type(exc).__name__,
                str(exc)[:120],
            )
        guide = guide + "\n\n" + _pr_scope_line if guide else _pr_scope_line
        guide_empty = False
    elif _loop_err:
        outq_add(
            worklist, session_id, state_doc, "prscope-broken", M.N_PR_SCOPE_BROKEN % _loop_err, 1
        )
    if bgwait_due:
        # Delivered for real (this stop emits it either way below), so the stamp the next check-in prints is banked here and saved eagerly: the block paths emit without saving.
        state_doc.setdefault("bgwait", {})["fired"] = C.stamp_now()
        S.save_state(worklist, session_id, state_doc)

    # ---- THE CADENCE GATE. One report turn between hook demands. ----------- Sits immediately before the block so every check has already been computed: a paused stop still KNOWS everything, it just does not spend the operator's turn demanding it again.
    cad = state_doc.setdefault("cadence", {})
    cad_off = not cadence_on(_cfg)
    always_now = any(a for _k, a, _t in violations)
    # (F) THE MISSION TIER DEFEATS THE PAUSE, exactly as the always tier does, and this is the operator's sentence made executable: "There should be list of 'has to show with this order' until we check all of them, we should not be able to say 'but this stop is YOURS'."
    #
    # Guard (E) already refuses the pause while `actionable_remains` -- an open item, a pending task, a live lease -- and that covers `open-items`. It does NOT cover the shape the operator actually named: a red PR, an unticked program wave, a wave that never reached its finish line. None of those is a worklist item, so a session with an empty board and a red CI could be handed its
    # quiet turn while the thing it was ASKED to do sat unfinished. (F) is the difference between "nothing is in my queue" and "the job is done", and only the second one earns a stand-down.
    mission_now = any(check_tier(k) == T_MISSION for k, _a, _t in violations)
    rot_now = [k for k, a, _t in violations if not a]
    judge_now = any(k in JUDGE_TIER_KEYS for k, _a, _t in violations)
    msg_sig = hashlib.sha1((last_msg or "").encode("utf-8", "replace")).hexdigest()[:16]
    # (D) The cap resets whenever the outstanding set SHRINKS, mirroring exempt-overrun: a session that is actually clearing checks has earned another pause; one that is standing still has not.
    if len(rot_now) < int(cad.get("rot") or 0):
        cad["n"] = 0
    cad["rot"] = len(rot_now)
    pause = bool(
        violations
        and not cad_off
        and cad.get("owed") == "report"
        # (A) the always tier defeats the pause, unconditionally.
        and not always_now
        # (F) so does the mission tier -- see above.
        and not mission_now
        and rot_now
        # (B) only if the assistant actually SAID something new. Without this a session emits an empty turn after every block and buys a free allow every other stop -- the exact regression.
        and msg_sig != cad.get("msg")
        # (C) the judge and evidence tiers are never paused.
        and not judge_now
        # (E) NOTHING LEFT TO ADVANCE. Operator, 2026-08-27: the pause message fires "too often. It should be the last chance, since we usually have lots to do!"
        #
        # Guards (A)-(D) all ask about the CHECKS -- which tier, whether the message changed, how many pauses have been spent. None of them asks the only question that decides whether ending the turn is defensible: is there work in hand. So a session holding open items got its turn handed back for having produced a defensible report, which is exactly the bar CLAUDE.md refuses: "the
        # bar for stopping is 'there is genuinely nothing I can advance', not 'I have produced a defensible report'."
        #
        # `actionable_remains` is the file's existing answer to that question (open items, pending tasks, or a live `[>]` lease) and is already what the stuck gate consults, so the pause now reads the same fact they do rather than a second definition of "busy".
        #
        # CADENCE_MAX_PAUSES STAYS AT 3, deliberately, and the argument runs both ways. FOR lowering it to 1: the operator asked for a "last chance", and a cap of 1 makes that literal -- one stand-down per outstanding set, then demands forever. AGAINST, which is why it did not move: the cap and this guard measure different things, and with (E) in place the cap is no longer what was
        # misfiring. A stop that reaches here now has NOTHING actionable -- no open item, no task, no lease -- and what is outstanding is a rotating nag (docs drift, a dead loop, an uncited claim). Three quiet turns on a session with no work in hand is not the every-other-stop stand-down the operator described; it is the ordinary shape of a session waiting on something external.
        # Lowering the cap would also silently retune every WORKLIST_CADENCE_MAX-dependent case for a reason unrelated to the complaint. If routine pausing survives (E), lower it then, with the measurement that shows it -- not on the same hunch twice.
        and not actionable_remains
        and int(cad.get("n") or 0) < CADENCE_MAX_PAUSES
    )
    if pause:
        cad["owed"] = "demand"
        cad["msg"] = msg_sig
        cad["n"] = int(cad.get("n") or 0) + 1
        S.save_state(worklist, session_id, state_doc)
        # ALLOWED, but never SILENT. The checks are still outstanding and the operator still gets to see that they are; what the pause spends is the DEMAND, not the information. A pause that hid the list would be the mute button this design is supposed to avoid being.
        #
        # Nothing is skipped by exiting here. The judge only runs on a stop where `violations` is empty, and this branch is unreachable unless it is non-empty, so under the pre-cadence code this stop would have emitted a block and never consulted the judge either.
        C.emit(
            {
                "systemMessage": M.N_CADENCE_PAUSE
                % (
                    len(violations),
                    "; ".join(sorted(rot_now))[:180],
                    int(cad["n"]),
                    CADENCE_MAX_PAUSES,
                    # OWED OBLIGATIONS SURVIVE THE PAUSE INTACT. A
                    # session may defer its OWN work for a turn; deferring a waiting worker without telling it is a different thing, and the worker cannot see that this session stood down. Carried in full, not summarised -- the whole defect was a summary.
                    (
                        M.N_CADENCE_PAUSE_CARRIED
                        % "".join(
                            "\n".join("  " + ln for ln in _t.splitlines()) + "\n"
                            for _k, _a, _t in violations
                            if carried_through_pause(_k)
                        )
                        if any(carried_through_pause(_k) for _k, _a, _t in violations)
                        else ""
                    ),
                )
            }
        )
    elif violations:
        cad["owed"] = "report"
        cad["msg"] = msg_sig
        S.save_state(worklist, session_id, state_doc)
    # A CLEAN STOP CONSUMES THE DEBT. The hook owes a quiet turn to a session it just interrupted, not a voucher redeemable whenever that session next happens to be blocked.
    #
    # Found by case "a CLI-added item blocks like any open item": block, then a clean allow, then a new item -- and the new item was PAUSED, because the debt from the first block was still banked. The session had already been heard in between, so it was owed nothing; the effect was two consecutive allows and a new item that never once surfaced. That is not "1 report / 1 demand", it
    # is one demand and an indefinitely deferred pass.
    elif cad.get("owed") or cad.get("n"):
        cad.pop("owed", None)
        cad["n"] = 0
        S.save_state(worklist, session_id, state_doc)

    if violations and not pause:
        counter.write_text(str(int(counter.read_text()) + 1 if counter.exists() else 1))
        # The reggate fail-safe promises ONE line, never silence, even on a stop that blocks for other reasons. ci_report and queue_note ride along rather than blocking: a downgraded CI failure or a saturated queue must stay visible on a stop that blocks for something else.
        sysmsg_tail = (
            "" if not reg_forgot else " [reggate marker was corrupt; settled verdicts forgotten]"
        )
        extras = (
            ("\n\n" + ci_report if ci_report else "")
            + ("\n\n" + queue_note if queue_note else "")
            + ("\n\n" + _pr_scope_line if _pr_scope_line else "")
            # The store's count line and change summary (plan D3); the table itself rides the systemMessage only, so the model's context does not pay for it.
            + ("\n\n" + _ss_reason if _ss_reason else "")
        )
        # THE ADVISORY QUEUE WAS STARVED BY A PRODUCTIVE SESSION: `outq_drain` runs on the allow path only, and measured 2026-09-17, ten parsed plan boxes went unseen across roughly twenty consecutive blocked stops. The digest (operator ruling 2026-09-24, "One quoted + others named") names up to OUTQ_DIGEST_MAX sections on every block and delivers the one-line ones outright; a
        # multi-line body stays queued for a clean stop, so the focused violation above is never displaced by a wall. The two CI notes are skipped because they already ride `extras` in full.
        _digest, _ = outq_digest(
            worklist,
            session_id,
            state_doc,
            skip=("ci-queue", "ci-report"),
        )
        if _digest:
            extras += "\n\n" + _digest
        # The advisory digest of the `advise` rows: at most five lines, at most once in 30 minutes, and never a key this stop blocks on.
        _advise = advise_digest(
            worklist, session_id, state_doc, skip={k for k, _a, _t in violations}
        )
        if _advise:
            extras += "\n\n" + _advise
        onboard_marker = onboard.load_marker(session_id) if onboard else {}
        if onboard_marker.get("state") == "delivered":
            extras += "\n\n" + M.N_ONBOARD_DELIVERED % onboard_marker.get("epoch")
        # ---- v13 FOCUSED BLOCK, the one block shape (the WORKLIST_FOCUS=off dump of every violation was removed by agent/plans/PLAN-stop-hook-effort.md; the effort level is the one dial). One rotating check per stop, the ALWAYS tier in full when present, everything else a bare count. The guide deliberately does NOT ride blocks any more (operator, 2026-07-31, superseding the v11 every-full-stop mandate); the wakeup section that used to ride beside it is gone entirely as of v18. The guide still leads every allow stop, and
        # the one check that needs store data (no-remaining) carries its own slice inside its text. Rotation is LRU over check KEYS: prune what is no longer outstanding, serve the least-recently-served, break ties by the battery's own order (which is already severity-shaped). Worst-case wait for any rotating check is (distinct outstanding checks - 1) stops.
        focus = state_doc.setdefault("focus", {})
        seq = int(focus.get("seq") or 0) + 1
        focus["seq"] = seq
        served = focus.setdefault("served", {})
        rot = [v for v in violations if not v[1]]
        outstanding = {k for k, _a, _t in rot}
        for k in [k for k in served if k not in outstanding]:
            del served[k]
        pick = None
        if rot:
            order = {v[0]: i for i, v in enumerate(rot)}
            # Covered keys sort LAST, and are NEVER removed from `violations`, so the header count stays truthful and nothing is silently forgotten. An intent reorders attention; it does not make work disappear.
            _covered = set((_intent or {}).get("covers") or [])
            # THE LADDER REPLACES LINE ORDER AS THE TIEBREAK, and its position in this key is the whole design decision -- so read the ordering before changing it.
            #
            # WHAT WAS WRONG: every never-served key ties at `-1`, and the tie was broken by `order[...]`, i.e. by where a `vadd` call happens to sit in a 5,000-line file. That is not a statement about priority, and it decided the FIRST pick of every crowded session. Measured on the failing night: 23 rotating keys sorted ahead of `no-waiter-asked`.
            #
            # WHY TIER SITS AFTER `served` AND NOT BEFORE IT. Before it, a T_MISSION check is re-picked on every single stop until satisfied and the lower tiers STARVE -- docs drift, a stale PR body and an unpushed submodule pointer become unreachable for as long as one item is open, which is most of a session. After it, the ladder is WALKED IN ORDER instead: on the first stop
            # every key is unserved, so tier decides and MISSION goes first; the next stop takes the next-most-stale, which is the highest remaining tier; and the cycle repeats by staleness with tier breaking every tie. That is the operator's sentence read literally -- "has to show with this order UNTIL WE CHECK ALL OF THEM" -- rather than "show the first one forever".
            #
            # The part of the request that starvation was reaching for is delivered by two other mechanisms, both stronger: T_MISSION defeats the cadence pause (guard F), so the session cannot be released while the job is unfinished, and the genuinely unskippable checks are invariants, which never enter this sort at all.
            pick = min(
                rot,
                key=lambda v: (
                    v[0] in _covered,
                    served.get(v[0], -1),
                    check_tier(v[0]),
                    order[v[0]],
                ),
            )
            served[pick[0]] = seq
        # The keys this stop will actually RENDER: every invariant (quoted in full or named in the collapse below -- either counts as shown, since both put the check in front of the reader) plus the one rotating pick.
        spend_display_latches(
            [k for k, a, _t in violations if a] + ([pick[0]] if pick is not None else [])
        )
        # A subject latch is spent by a NAMED line too (see vsig_keys): every rotating key is named in the tail below.
        spend_display_latches([k for k, _a, _t in rot if k in vsig_keys])
        # THE ROTATING HINT RIDES A BLOCK TOO, at most once per BLOCK_HINT_MIN (agent/plans/PLAN-stop-hook-continuity.md P0.5). wl_hints says a hint "rides an output the stop was already going to produce", and a block is such an output; allow-only placement meant a busy session saw none of the corpus. Same ledger as the allow path, so the round-robin is shared.
        _block_hint = ""
        with contextlib.suppress(Exception):  # an advisory must never wedge a stop
            _hl = state_doc.setdefault("hints", {})
            _hage = C.stamp_age_min(_hl.get("block_at") or "")
            if _hage is None or _hage >= BLOCK_HINT_MIN:
                _hents = wl_hints.load_corpus(wl_hints.hints_path(root))[0]
                _hpick = wl_hints.hint_pick(wl_hints.rotation(root, _hents), _hl)
                if _hpick:
                    _block_hint = "\n\n" + wl_hints.render(*_hpick)
                    _hl["block_at"] = C.stamp_now()
        S.save_state(worklist, session_id, state_doc)
        # ---- THE COLLAPSE. Invariants are ORDERED by the ladder (not by where their vadd sits in this file), at most ALWAYS_FULL_MAX are QUOTED in full, and every remaining one is NAMED on one line with its opening sentence.
        #
        # The tier buys UN-ROTATABILITY, and that is all it should buy. This file's own warning at the sweep prompt -- "a prompt that fires always is a prompt that gets skimmed" -- is the constraint, and three promotions in one change is exactly when it starts to bite: five full blocks on one stop is not five times the attention, it is one skim.
        #
        # NOTHING IS DROPPED, and that is the difference between this and rotation. Every invariant is named on every stop; at most two are quoted. A named one still tells the session which obligation exists and, because these messages all put their verdict on line one, roughly what it is.
        _inv = sorted(
            ((k, t) for k, a, t in violations if a),
            key=lambda kt: check_tier(kt[0]),
        )
        shown = [t for _k, t in _inv[:ALWAYS_FULL_MAX]]
        _named = _inv[ALWAYS_FULL_MAX:]
        if _named:
            shown.append(
                M.R_ALWAYS_COLLAPSED
                % "\n".join(
                    "    %s: %s" % (k, (t.splitlines() or [""])[0][:150]) for k, t in _named
                )
            )
        if pick is not None:
            shown.append(pick[2])
        # ---- THE ROTATING TAIL IS NAMED, NOT COUNTED (operator ruling 2026-09-24, /r-ask: "One quoted + others named", agent/plans/PLAN-stop-hook-continuity.md P0.1). A bare "N more" cost N full turns to learn what N was; one line each costs a few hundred characters and lets the session work the whole set in one turn. Only the pick is QUOTED, so only the pick spends a display latch
        # (above), and the LRU order is untouched: the next stop still quotes the next-most-stale check in full.
        _rot_named = sorted(
            (v for v in rot if pick is None or v[0] != pick[0]),
            key=lambda v: (served.get(v[0], -1), check_tier(v[0])),
        )
        if _rot_named:
            shown.append(
                M.R_ROTATING_COLLAPSED
                % "\n".join(
                    "    %s: %s" % (k, (t.splitlines() or [""])[0][:150]) for k, _a, t in _rot_named
                )
            )
        # COUNTED AGAINST THE VIOLATIONS, not against `shown`. `shown` may now carry one synthetic entry (the collapse block) and fewer entries than invariants, so `len(violations) - len(shown)` would report a number that is not the number of anything. What the reader needs is how many outstanding checks got neither a quote nor a name, which is exactly the rotating ones this stop
        # did not pick.
        n_more = len(rot) - (1 if pick is not None else 0)
        _lead_key = pick[0] if pick is not None else _inv[0][0]
        blocklog(worklist, me8, _lead_key, [k for k, _a, _t in violations if k != _lead_key])
        C.emit(
            {
                # SURFACED, not len(shown): `shown` may carry the synthetic collapse block, which is one entry standing for several checks. Every invariant is surfaced (quoted or named) plus at most one rotating pick.
                "systemMessage": "Stop hook: %d check(s) outstanding, surfacing %d.%s"
                % (len(violations), len(_inv) + (1 if pick is not None else 0), sysmsg_tail)
                + ("\n\n" + _ss_system if _ss_system else ""),
                "decision": "block",
                "reason": M.R_BLOCK_FOCUS
                % (
                    "\n\n".join(shown),
                    M.R_FOCUS_MORE % n_more if n_more else M.R_FOCUS_ONLY,
                    hook_file,
                    me8,
                )
                + extras
                + _block_hint,
            }
        )
    ns.update(R.exports(locals(), ("exc", "guide", "guide_empty", "i", "k", "order", "t")))


@R.segment("judge")
def _stop_judge(ns):
    """Segment "judge" of run_stop (wl_stopregistry.REGISTRY): the lines are the ones that sat inline, reading the earlier segments' locals from `ns` and leaving the ones later segments read."""
    _cfg = ns["_cfg"]
    _in_standdown = ns["_in_standdown"]
    _ss_changes = ns["_ss_changes"]
    _ss_failure = ns["_ss_failure"]
    _ss_first = ns["_ss_first"]
    _ss_reason = ns["_ss_reason"]
    _ss_rows = ns["_ss_rows"]
    _ss_system = ns["_ss_system"]
    admit_hits = ns["admit_hits"]
    admit_settled = ns["admit_settled"]
    admit_sig = ns["admit_sig"]
    admit_text = ns["admit_text"]
    if "age" in ns:
        age = ns["age"]
    bg_facts = ns["bg_facts"]
    counter = ns["counter"]
    cur_sig = ns["cur_sig"]
    deferred_recs = ns["deferred_recs"]
    if "detail" in ns:
        detail = ns["detail"]
    event = ns["event"]
    if "exc" in ns:
        exc = ns["exc"]
    fold = ns["fold"]
    if "guide" in ns:
        guide = ns["guide"]
    guide_empty = ns["guide_empty"]
    guide_tail = ns["guide_tail"]
    handoff_note = ns["handoff_note"]
    hook_file = ns["hook_file"]
    in_flight = ns["in_flight"]
    in_flight_recs = ns["in_flight_recs"]
    judged_ok = ns["judged_ok"]
    if "k" in ns:
        k = ns["k"]
    last_msg = ns["last_msg"]
    lcrons = ns["lcrons"]
    lines = ns["lines"]
    live_bg = ns["live_bg"]
    live_work_crons = ns["live_work_crons"]
    llabel = ns["llabel"]
    lnext = ns["lnext"]
    lstate = ns["lstate"]
    me8 = ns["me8"]
    open_items = ns["open_items"]
    if "order" in ns:
        order = ns["order"]
    orphaned = ns["orphaned"]
    own = ns["own"]
    queue_note = ns["queue_note"]
    if "r" in ns:
        r = ns["r"]
    reg_banked = ns["reg_banked"]
    reg_head = ns["reg_head"]
    reg_ids = ns["reg_ids"]
    reg_marker = ns["reg_marker"]
    reg_new_ticks = ns["reg_new_ticks"]
    reg_settled = ns["reg_settled"]
    reg_sig = ns["reg_sig"]
    reg_signals = ns["reg_signals"]
    reg_state = ns["reg_state"]
    remaining_lines = ns["remaining_lines"]
    root = ns["root"]
    session_id = ns["session_id"]
    something_remains = ns["something_remains"]
    state_doc = ns["state_doc"]
    tasks = ns["tasks"]
    verdict = ns["verdict"]
    worklist = ns["worklist"]
    # ---- static checks clean. Ask a model whether stopping is honest. ------- v7: a fix-signal stop consults the judge even with an empty queue, because "I fixed it, all done" is exactly the stop the regression question exists for. v10: an identical world and message within the cache TTL reuses the last clean "stop" verdict instead of re-paying the call; fix signals always miss
    # (they change the world signature).
    #
    # v12 DEFERRAL AUDIT (operator: "Haiku should ask 'Why' and 'How' questions... there is no human rights with him"). Aged JUSTIFIED deferrals ride the same judge call as an extra section, so a stop never pays a second model invocation; unjustified ones were demanded statically above and never reach here. Bounded batch, oldest first, and a banked "valid" verdict is keyed to the
    # item's upd stamp, so an untouched item is interrogated exactly once per generation.
    audit_cache = state_doc.setdefault("defer_audit", {})
    for k in [k for k in audit_cache if k not in fold.by_id]:
        del audit_cache[k]  # its item is gone; a banked verdict for it is litter
    audit_batch = []
    # The deferral audit rides the judge call, which a cap-saturated wait skips, and is one of the riders a `judge: core` bundle leaves off.
    _riders = wl_judge.riders(_cfg)
    if _riders and not _in_standdown:
        for r in sorted(
            deferred_recs,
            key=lambda r: (-(C.stamp_age_min(r.get("upd", "")) or 0), r.get("id", "")),
        ):
            age = C.stamp_age_min(r.get("upd", "")) or 0
            if age < S.DEFER_AUDIT_MIN:
                break  # sorted oldest-first: everything after is younger
            if not C.DEFAULT_TOKEN.search(r["line"]) or not deferral_is_justified(r):
                continue
            banked = audit_cache.get(r["id"])
            if (
                isinstance(banked, dict)
                and banked.get("stamp") == r.get("upd")
                and banked.get("verdict") == "valid"
            ):
                continue
            audit_batch.append(r)
            if len(audit_batch) >= S.DEFER_AUDIT_BATCH:
                break
    # DEFER-SETTLE (wl_defersettle): aged [?] items carrying a Python-checked fact ride the same judge call, asked whether the fact already settles them. Never blocks and never fails closed; see that module's FAIL SEMANTICS.
    settle_batch = []
    with contextlib.suppress(Exception):
        settle_batch = wl_defersettle.build_batch(
            root, state_doc, deferred_recs, disabled=not _riders or _in_standdown
        )
    # `judge: core` (a bundle value no level names since the two-level dial, agent/plans/PLAN-stop-hook-effort.md): the judge answers its own question and nothing rides it, so the regression fix-set and the admission check wait for a level that runs riders. Neither is lost: the fix-set marker advances only when a fix-set settles, and Tier R already banked the admission hit above.
    if not _riders:
        reg_signals, admit_hits = [], []
    # ADMISSION DETECTOR (wl_admit.py). The prefilter runs on every stop, above the block exit, and is measured at under 0.4 ms with zero tokens, firing on ~1% of real turns. It decides only whether to SPEND a model call; it is never the last word on a negative, because the regexes provably miss the euphemistic phrasings.
    #
    # Tier R recorded the hit up there, before anything that can fail. A hit banked only after a successful verdict would vanish exactly when the judge times out, which is when the record matters most.
    # THE JUDGE-SKIPPED PATH. The main judge runs only when something remains or a fix signal fired. A stop with a clean board and an admission in its final message would otherwise be seen by nobody, and that is a likely shape: the session finished its work, and says on the way out that it broke something along the way.
    # A cap-saturated wait skips the main judge (below), so an admission then takes this path: an admission of breakage must never go unseen.
    if admit_hits and not (
        (something_remains or reg_signals) and not wl_judge.disabled(_cfg) and not _in_standdown
    ):
        _ad, _aerr = wl_judge.run_admission(admit_text)
        if _aerr:
            # Recorded, never raised. Tier R already holds the hit, so the admission survives an unavailable judge; this only adds why.
            wl_admit.record_hits(
                worklist,
                session_id,
                admit_hits,
                admit_sig,
                extra={"verdict": "error", "detail": _aerr[:200]},
            )
        else:
            wl_admit.process_admission(
                _ad,
                admit_text,
                worklist,
                session_id,
                me8,
                admit_hits,
                admit_sig,
                admit_settled,
                S.add_item,
            )
        admit_hits = []
    # THE INDEX REFRESH RUNS ON EVERY STOP THAT GETS THIS FAR (agent/plans/PLAN-stop-hook-refactor-enforcement.md, Commit 1): a mechanical counter run with no model call, and the ONLY thing that re-emits the commit-path guard's cache (`.ci/cache/shape-index/`). It first sat behind `judged_ok`, which left the guard disarmed for 36+ minutes of `continue` verdicts. Its second home was still inside the judge section, after `C.emit` on the `continue` verdict and on the deferral-audit blocks -- and `C.emit` calls `sys.exit` -- so a `continue` still exited before it ran, and a stop with nothing remaining and no fix signal never entered the section at all (found 2026-09-24 by the wide-tier writer, verified against wl_core.emit). Here it precedes every judge exit.
    try:
        sd_findings, sd_cerr = wl_shapedup.refresh_index(str(root), state_doc)
    except Exception as exc:
        sd_findings, sd_cerr = [], "shape index refresh errored: %s" % exc
    S.save_state(worklist, session_id, state_doc)
    audit_note = ""
    judge_cached = False
    # THE JUDGE STANDS DOWN IN A CONCURRENCY-SATURATED WAIT (agent/plans/PLAN-stop-hook-cap-saturated-wait.md step 7). Its orders ("Do the next action", SWEEP THE CLASS, PROOF OBLIGATION) cannot be acted on while every queued item waits on a live holder; on 2026-09-24 it blocked twice with a reason that itself called the wait legitimate. Unsettled regression fix-sets are not lost: the marker advances
    # only when a fix-set settles, so the next unsaturated stop asks again.
    if (something_remains or reg_signals) and not wl_judge.disabled(_cfg) and not _in_standdown:
        streak = int(counter.read_text()) if counter.exists() else 0
        # THE JUDGE IS ASKED ABOUT ITS OWN HISTORY, not the battery's. `counter` counts every stop block from every check; the prompt calls the number "times this gate has already said continue" and tells the judge to distrust itself above 3. On 2026-09-04 it read 69 while the judge had spoken a handful of times. See wl_judge.continue_streak.
        judge_log = wl_judge.judge_log_path(worklist, me8)
        judge_streak = wl_judge.continue_streak(judge_log)
        reg_scripts = wl_reggate.package_scripts(root) if reg_signals else {}
        # GROUND THE JUDGE IN A REAL FILE LIST, computed here rather than left to the model's own prose: twice in one session the judge fabricated a "bulk transform" naming files that did not exist anywhere in the tree, pattern-matching a worked example in PF.PROOF_PROMPT rather than reading the actual diff (agent/plans/PLAN-judge-prompt-trap-conflation.md). Computed
        # UNCONDITIONALLY (one cheap git call when reg_ids is empty) so a follow-up proof/sweep question on a later stop is grounded too, not only a fresh fire.
        reg_fixset_files, reg_fixset_provenance = [], None
        with contextlib.suppress(Exception):
            reg_fixset_files, reg_fixset_provenance = wl_reggate.fixset_files(
                root,
                reg_ids,
                live_paths=lambda: wl_roster.live_writer_paths(event.get("cwd"), session_id, event),
            )
        reg_extra = ""
        # v19: the claim-check profile for the ONE tick this fix-set is about, or None when no claim was put to the judge. `claim_prior` is the latch record as it stood BEFORE the ask, which is what makes the fire count increment by one rather than reset. See wl_claimcheck.
        claim_prof, claim_prior = None, None
        if reg_signals:
            reg_extra = M.REGGATE_PROMPT % {
                "fixset": "\n".join("  " + s for s in reg_signals[:12]),
                "keys": "\n".join(
                    "  " + k for k in sorted(k for k in reg_scripts if k.startswith("check:"))
                )
                or "  (none)",
            }
            # ARTIFACT-DERIVED HINT, appended only when git says every non-bookkeeping file in the fix-set is gate machinery. It never skips a fix-set; it gives question (0) something to bite on. See wl_reggate.gate_only_fixset. Suppressed on any failure: a hint must never raise into the stop path.
            with contextlib.suppress(Exception):
                if wl_reggate.gate_only_fixset(root, reg_ids):
                    reg_extra += M.REGGATE_GATE_MAINTENANCE
            # DOES THE EVIDENCE DEMONSTRATE THE CLAIM. One more question on the judge call the fix signal already forces, never a second call -- the same trade the class sweep and the proof obligation make. Asked ONLY on a TICK-based fix-set: a commit-only fix-set carries no completion claim, and the fix-set's own file list is reused rather than recomputed. The latch bounds the
            # ask for the path where the regression gate BLOCKS instead of settling; a settled fix-set is absorbed above and never reaches here again. Suppressed on any failure: an advisory must never raise into the stop path.
            with contextlib.suppress(Exception):
                if reg_new_ticks and not wl_claimcheck.exhausted(reg_sig):
                    _prof = wl_claimcheck.profile(root, reg_new_ticks[0][2], reg_fixset_files)
                    # v20: when the claim names a plan box, the investigation row written BEFORE the work rides along. No new judge call and no change to this rule's advisory character -- the judge was being asked whether the evidence demonstrates the claim while a written statement of what the session found first sat unread in a committed ledger. None for an ordinary worklist
                    # tick, which is the common case, and an absent row is never reported as a gap here: whether a box may close without one is --plan-tick's mechanical refusal, not a judgement.
                    _section = wl_claimcheck.prompt_section(
                        _prof, wl_claimcheck.investigation_for_claim(root, reg_new_ticks[0][2])
                    )
                    if _section:
                        reg_extra += _section
                        claim_prof = _prof
                        claim_prior = wl_claimcheck.demand_for(reg_sig).peek()
        audit_extra = ""
        if audit_batch:
            arows = []
            for r in audit_batch:
                j = S.deferral_justification(r)
                arows.append(
                    "  id=%s  sat %dm  %s\n    WHY: %s\n    HOW: %s%s"
                    % (
                        r["id"],
                        C.stamp_age_min(r.get("upd", "")) or 0,
                        r["text"][:160],
                        j.get("why", "(none)")[:200],
                        j.get("how", "(none)")[:200],
                        "".join(
                            "\n    %s: %s" % (k.upper(), j[k][:120])
                            for k in ("tried", "needs", "blocked_on")
                            if j.get(k)
                        ),
                    )
                )
            audit_extra = M.DEFER_AUDIT_PROMPT % {
                "n": len(audit_batch),
                "window": S.DEFER_WINDOW_MIN,
                "items": "\n".join(arows),
            }
        verdict = None
        if not reg_signals and not audit_batch and not settle_batch:
            verdict = wl_judge.cached_stop_verdict(state_doc, cur_sig, last_msg)
            judge_cached = verdict is not None
        err = None
        if verdict is None:
            # The judge's loop line prefers the COMPUTED truth from the live cron expansion; the declared .loop record is only the fallback when no cron is visible, because its stamped next-fire goes stale on write (operator, 2026-07-30: the hook was not giving the correct message).
            if live_work_crons:
                _wc = live_work_crons[0]
                _wnext = C.cron_next(str(_wc.get("schedule", "")))
                _wlabel = (str(_wc.get("prompt", "")).strip().splitlines() or ["unlabelled"])[0][
                    :70
                ]
                loop_desc = "%s, next fire %s (%d cron%s, live schedule %s)" % (
                    _wlabel,
                    _wnext.strftime("%Y-%m-%dT%H:%M:%SZ") if _wnext else "unparseable",
                    len(live_work_crons),
                    "" if len(live_work_crons) == 1 else "s",
                    _wc.get("schedule", "?"),
                )
            elif lstate == "none":
                loop_desc = "none declared"
            else:
                loop_desc = "%s, next fire %s (%d cron%s)" % (
                    llabel or "unlabelled",
                    lnext.strftime("%Y-%m-%dT%H:%M:%SZ"),
                    lcrons,
                    "" if lcrons == 1 else "s",
                )
            queue_extra = (
                "\nNOTE: the CI queue on the publish ref is SATURATED and the "
                "session has been instructed to work locally and not push this "
                "turn; do not direct it to push.\n"
                if queue_note
                else ""
            )
            # v15: waiting on background workers with nothing else pending is a recognized state; the judge must not manufacture work for it.
            if live_bg and not open_items and bg_facts:
                queue_extra += (
                    "\nNOTE: the session is in a recognized PURE BACKGROUND "
                    "WAIT (%d live worker(s); the hook checks their output "
                    "streams every %d min). Waiting is legitimate here; do "
                    "not direct the session to find unrelated work.\n"
                    % (len(live_bg), wl_liveness.BG_REPORT_MIN)
                )
            verdict, err = wl_judge.run_judge(
                remaining_lines,
                len(in_flight),
                last_msg,
                judge_streak,
                loop_desc,
                cited_excerpts(root, last_msg),
                extra=reg_extra
                + audit_extra
                + wl_defersettle.prompt_section(settle_batch)
                + queue_extra
                # Only on a firing stop, so an ordinary judge call is byte-identical to what it was before this existed.
                + (M.ADMISSION_PROMPT if admit_hits else ""),
                # Headings only (operator decision 2026-07-30): titles of hard-won facts let the judge tell a real constraint from an excuse, without turning a file designed to grow forever into a per-stop cost multiplier.
                #
                # COST IS STATED PER HEADING, DELIBERATELY, because the total is a moving target and every attempt to pin it here has rotted. It read "~145 tokens" and was stale by ~5x. That was corrected to a measured 43-heading total on 2026-08-23, and the very next appended entry staled it again -- twice more the same day, at 44 and 45. Three corrections in one session is the
                # file telling you the shape of the number is wrong, not the value.
                #
                # Measured 2026-08-23 over 45 real headings: ~70 chars each once the " - " prefix is counted, so ~17 tokens per entry. Multiply by `grep -c '^## ' docs/agent-reference/TRAPS.md`
                # for today's figure rather than trusting a number written
                # here. The ceiling is bounded by S.TRAP_HEADING_CAP: at 120 headings that is ~8,400 chars, ~2,100 tokens, which is the only figure in this comment that cannot rot, because the cap is enforced in code at wl_store.trap_headings().
                traps=S.trap_prompt_lines(root),
                fixset_files=reg_fixset_files,
                fixset_provenance=reg_fixset_provenance,
                transcript=event.get("transcript_path") or None,
                fixset_instance=(
                    (str(root), list(reg_ids)) if reg_fixset_provenance == "diff-tree" else None
                ),
                with_riders=_riders,
                closed=wl_judge.closed_items(fold, lambda o: C.owned_by_me(o, session_id)),
                effort_level=_cfg.effort,
                receipt_run=_judge_receipt_run(),
                facts=_judge_facts(
                    me8,
                    _remaining_recs(fold, session_id, open_items, deferred_recs, in_flight_recs),
                    [i for i, _sub, _st in tasks],
                    root,
                    store_rows=_ss_rows,
                    store_changes=_ss_changes,
                    store_first=_ss_first,
                    worktrees=state_doc.get("worktrees") or {},
                    by_id=fold.by_id,
                    prior_blocked_ask=state_doc.get("judge_blocked_ask") or None,
                    away=_away_since(event.get("transcript_path")),
                    live_ids=ns["_live_worker_ids"],
                ),
            )
            # The judge call's own facts (R20261202.9) ride this stop's blocklog and timing rows.
            _STOPTIME["judge_call"] = wl_judge.last_call()
            bank_judge_answer(state_doc, verdict, err)
        # The judge's own readers have run: a failure they recorded is named in this stop, not the next.
        if READ_FAILURES:
            name_read_failures(worklist, session_id, state_doc)
        if err is not None:
            # FAIL CLOSED, by operator instruction. A judge that cannot answer must not become the way out.
            counter.write_text(str(streak + 1))
            wl_judge.log_verdict(judge_log, "unavailable", "", err)
            blocklog(worklist, me8, "judge-unavailable", judge={"error": err[:160]})
            C.emit(
                {
                    "systemMessage": "Stop hook: judge unavailable (%s). Blocking, per "
                    "no-escape-hatch." % err[:110],
                    "decision": "block",
                    "reason": M.R_JUDGE_UNAVAILABLE % (err, hook_file, wl_judge.JUDGE_MODEL)
                    + guide_tail,
                }
            )
        # UNGROUNDED SWEEP AND PROOF FIRES (R20260924.19): queued, never blocked on, and before any path below that can exit. STICKY, because the fix-set that raised one is banked and never re-asked.
        for _adv in verdict.get("advisories") or []:
            outq_add(worklist, session_id, state_doc, "sweep-ungrounded", str(_adv), 2, sticky=True)
        # A continue the effort level reads as stop (wl_judge.settle_by_effort) rides its report key's own row instead of the block.
        for _ekey, _etext in verdict.get("effort_advised") or []:
            outq_add(worklist, session_id, state_doc, _ekey, _etext, 2)
        queue_judge_settled(worklist, session_id, state_doc, verdict)
        # A continue that only demands a status table (wl_judge.settle_status_demand, agent/plans/PLAN-stop-hook-store-status.md D5) is read as stop and reported, never blocked on: the hook renders the table from the store.
        if verdict.get("status_demand"):
            outq_add(
                worklist,
                session_id,
                state_doc,
                "judge-status-demand",
                str(verdict["status_demand"]),
                2,
            )
        # DEFER-SETTLE VERDICT: banks, corroborates, and acts only through wl_defersettle's own evidence-gated tick. It cannot block, so it runs before any path below that can exit.
        if settle_batch:
            with contextlib.suppress(Exception):
                for _ds_note in wl_defersettle.apply_stop(
                    verdict, settle_batch, state_doc, root, worklist
                ):
                    outq_add(
                        worklist, session_id, state_doc, "defer-settle", _ds_note, 2, sticky=True
                    )
            S.save_state(worklist, session_id, state_doc)
        # ADMISSION VERDICT. Processed first and separately, because unlike every other verdict here it CANNOT block: its whole consequence is one tracked item. The Stop battery already refuses to end a turn while an item tagged with this session is open, so detection borrows proven enforcement instead of adding another blocking path.
        if admit_hits:
            wl_admit.process_admission(
                verdict.get("admission"),
                admit_text,
                worklist,
                session_id,
                me8,
                admit_hits,
                admit_sig,
                admit_settled,
                S.add_item,
            )
            admit_hits = []  # handled; the standalone path below must not re-ask

        # v19: THE CLAIM-CHECK VERDICT, read before the regression gate and entirely outside it. It cannot block, and it must not sit behind a path an earlier emit() exits past: the reggate's malformed and block arms both emit and END THE PROCESS, so an advisory computed after them would be lost on exactly the stops that carry the most evidence. Nothing here writes to
        # `verdict`; the advisory reaches the session through the report queue, which drains on the allow path. See wl_claimcheck's ADVISORY, NEVER BLOCKING.
        claim_record = None
        if claim_prof is not None:
            claim_kind, claim_note = wl_claimcheck.apply_verdict(verdict, claim_prof)
            claim_record = {
                "kind": claim_kind,
                "shape": claim_prof["shape"],
                "note": claim_note[:200],
            }
            # BANKED ON THE ASK, not on the answer. What this latch bounds is the ASKING, so a degraded answer that left the count untouched would make a malfunctioning judge the way to be asked forever.
            with contextlib.suppress(Exception):
                wl_claimcheck.demand_for(reg_sig).bank(
                    {"sig": reg_sig, "kind": claim_kind}, claim_prior
                )
            # ONE ROW PER VERDICT, so the graduation criterion in wl_claimcheck's docstring is answerable from rows rather than from memory. Suppressed: a census must never raise into gating.
            with contextlib.suppress(Exception):
                wl_claimcheck.census(
                    root,
                    {
                        "sig": reg_sig,
                        "kind": claim_kind,
                        "shape": claim_prof["shape"],
                        "cites": [
                            {"cite": c["cite"], "verdict": c["verdict"], "overlap": c["overlap"]}
                            for c in claim_prof["citations"]
                        ],
                        "fixset_n": claim_prof["fixset_n"],
                        "note": claim_note[:300],
                    },
                )
            if claim_kind in ("yes", "degraded"):
                # NEITHER OF THESE EARNS A REPORT SLOT, and the suite proved it rather than a reviewer: a degraded verdict queued at priority 2 pushed the regression gate's own "settled as one-off" line out of the per-stop drain window, so an advisory that had learned NOTHING displaced the outcome of the question that did. Both still reach the session, in the one field it always
                # reads, exactly as wl_judge annotates a degraded class_sweep. The census row carries the verdict either way.
                verdict["reason"] = (
                    "%s [claim-check: %s]" % (verdict.get("reason", ""), claim_kind)
                )[:400]
            else:
                # STICKY: the latch and the fixset record both suppress a re-ask, so this text cannot be regenerated on a later stop and a volatile entry would simply be lost. Priority 2, the same class as the other one-line outcomes, which keeps it behind every real violation.
                outq_add(worklist, session_id, state_doc, "claim-check", claim_note, 2, sticky=True)

        # v7: the regression verdict is processed BEFORE the stop/continue verdict, so a settle persists (and a regression block fires) even when the judge would also say continue for other reasons.
        if reg_signals:
            kind, payload, detail = wl_reggate.apply_regression_verdict(
                verdict.get("regression_gate"),
                reg_scripts,
                root,
                reg_state,
                reg_sig,
                lines,
                me8,
                # The fix-set this stop asked about (`fix_signals`' ids, one unit per stop). Left out, the verdict read every fix commit since the marker's head, and a test an earlier fix of that range shipped settled a later, unrelated fix (review bae871b7.1).
                fix_ids=reg_ids,
            )
            wl_reggate.save_reggate(reg_marker, reg_state)  # persist gate_runs regardless
            if kind == "malformed":
                counter.write_text(str(streak + 1))
                blocklog(
                    worklist, me8, "reggate-malformed", judge=judge_flags(verdict, "malformed")
                )
                C.emit(
                    {
                        "systemMessage": "Stop hook: fix landed but the judge "
                        "returned no usable regression_gate. Blocking, per "
                        "no-escape-hatch.",
                        "decision": "block",
                        "reason": M.R_REGGATE_MALFORMED % (payload, hook_file) + guide_tail,
                    }
                )
            if kind == "settle":
                rg = verdict.get("regression_gate") or {}
                reg_state["fixsets"][reg_sig] = {
                    "verdict": payload,
                    "existing_gate": str(rg.get("existing_gate", ""))[:100],
                    "blind_spot": str(rg.get("blind_spot", ""))[:300],
                    # THE ROUTING IS EVIDENCE, so it is kept. Found by dogfooding on 2026-08-24: sixteen settled fixsets, not one carrying a surface, because the judge produced it, apply_regression_verdict routed the proof with it, and the settle path dropped it. That makes the one question worth asking of this machinery -- "is the routing any good?" -- unanswerable from the
                    # record. It had already misrouted a www DOM change to packages/e2e-tests, and nothing recorded that.
                    "surface": str(rg.get("surface", ""))[:20],
                    "artifact": str(rg.get("artifact", ""))[:200],
                    # THE CLAIM VERDICT SETTLES WITH THE FIX-SET, on the same stop and under the same key, so a claim is asked about exactly once -- the identical mechanism that makes the regression gate cost-bounded. `None` when no claim was put (a commit-only fix-set, or the latch was already spent) and that is not the same as a claim that passed; the census rows carry the
                    # verdicts, this field carries only the fact that this fix-set's claim was answered.
                    "claim_check": claim_record,
                    "at": C.stamp_now(),
                }
                reg_state["head"] = reg_head or reg_state["head"]
                reg_state["seen_ticks"] = sorted(
                    set(reg_state["seen_ticks"])
                    | {t for t, _ln, _ev in reg_new_ticks}
                    | set(reg_banked)
                )
                wl_reggate.save_reggate(reg_marker, reg_state)
                # The fix-set is settled and is absorbed on every later stop, so the claim latch has nothing left to bound; dropping its marker keeps the judge's tmp directory from accumulating one file per fix-set ever seen.
                with contextlib.suppress(Exception):
                    wl_claimcheck.demand_for(reg_sig).clear()
                reg_settled = (payload, detail)
                # SPEND THE BUDGET, and only here. `proven` is the one settle that cost a real artifact and a real CI round; the cheap settles (covered/one-off/not-applicable/deferred) cost neither, and charging them would let a session farm the budget with five honest one-offs to buy a pass on the sixth, real gate. Suppressed on failure: the ledger must never raise into gating.
                if payload == "proven":
                    with contextlib.suppress(Exception):
                        wl_reggate.charge(C.git_branch(own), reg_sig, "proven", root=root)
                # STICKY: the fixset is persisted, so every later stop absorbs this verdict silently and the text never returns.
                outq_add(
                    worklist,
                    session_id,
                    state_doc,
                    "reg-settled",
                    "Regression gate: fix-set %s settled as %s (%s); it will not be asked again."
                    % (reg_sig[:8], reg_settled[0], (reg_settled[1] or "")[:160]),
                    # PRIORITY 2, NOT 1, and the difference was measured: 25 of the 33 sections queued in one long session were these one-line outcomes, and at priority 1 they drained first, one per stop, ahead of every actionable priority-2 section (open plan boxes, unread sub-agent reports, refused questions), which therefore never surfaced. See outq_drain's digest for the other
                    # half.
                    2,
                    sticky=True,
                )
            if kind == "block":
                # ---- THE EFFORT CAP (operator ruling 2026-09-05T01:55Z) ------ The judge was still ASKED and still ANSWERED: the finding above is fully computed and every claim already verified against artifacts. Only its SCHEDULE changes here. A cap that skipped the question would produce a debt with no content, which is indistinguishable from the machinery breaking.
                #
                # Failure is suppressed and falls through to the normal block:
                # if the ledger cannot be read, the cap does not fire, so a
                # broken ledger can only make the hook STRICTER, never laxer.
                capped = False
                with contextlib.suppress(Exception):
                    br = C.git_branch(own)
                    rg = verdict.get("regression_gate") or {}
                    # The budget, the cap on the cap (REGGATE_MAX_DEBTS) and the debt record, in one call the suite drives.
                    _cap_hit, charged = wl_reggate.cap_demand(br, reg_sig, rg, root=root)
                    if _cap_hit:
                        reg_state["fixsets"][reg_sig] = {
                            "verdict": "capped",
                            "existing_gate": "",
                            "blind_spot": str(rg.get("blind_spot", ""))[:300],
                            "surface": str(rg.get("surface", ""))[:20],
                            "artifact": str(rg.get("artifact", ""))[:200],
                            "at": C.stamp_now(),
                        }
                        wl_reggate.save_reggate(reg_marker, reg_state)
                        outq_add(
                            worklist,
                            session_id,
                            state_doc,
                            "reg-capped",
                            M.REGGATE_CAPPED
                            % (
                                charged,
                                wl_reggate.REGGATE_CAP,
                                br,
                                reg_sig[:8],
                                wl_reggate.REGGATE_DEBT_GRACE_MIN,
                            ),
                            1,
                            sticky=True,
                        )
                        capped = True
                if not capped:
                    counter.write_text(str(streak + 1))
                    # EVERY OBLIGATION THIS VERDICT FIRED, IN ONE BLOCK (agent/plans/PLAN-stop-hook-continuity.md P2.7). The class sweep and the proof order were already written into the verdict's reason and next_action by `wl_rules.apply_order`, and emitting the gate payload alone dropped them until a later judged stop re-asked, one obligation per turn. Rendering only: the judge call and the demand markers are unchanged.
                    _also = ""
                    if verdict.get("verdict") == "continue" and (
                        verdict.get("reason") or verdict.get("next_action")
                    ):
                        _also = M.R_REGGATE_ALSO % (
                            str(verdict.get("reason") or "")[:700],
                            str(verdict.get("next_action") or "")[:200],
                        ) + wl_rules.render_owed(verdict)
                    blocklog(worklist, me8, "reggate", judge=judge_flags(verdict, kind))
                    C.emit(
                        {
                            "systemMessage": "Stop hook: a fix landed with no "
                            "regression gate (fix-set %s). Blocking." % reg_sig[:8],
                            "decision": "block",
                            "reason": payload + _also + guide_tail,
                        }
                    )
        # v12: the audit verdicts are processed BEFORE stop/continue, same precedence argument as the regression gate: a banked "valid" must persist, and a do_now must fire, whatever the judge said about the stop itself.
        if audit_batch:
            akind, avalids, aorders = wl_judge.apply_defer_audit(
                verdict.get("defer_audit"), audit_batch
            )
            if akind == "malformed":
                counter.write_text(str(streak + 1))
                blocklog(worklist, me8, "defer-audit-malformed", judge=judge_flags(verdict))
                C.emit(
                    {
                        "systemMessage": "Stop hook: a deferral audit was "
                        "requested but the judge returned no usable "
                        "defer_audit. Blocking, per no-escape-hatch.",
                        "decision": "block",
                        "reason": M.R_AUDIT_MALFORMED
                        % (repr(verdict.get("defer_audit"))[:200], hook_file)
                        + guide_tail,
                    }
                )
            for rid, stamp, reason in avalids:
                audit_cache[rid] = {
                    "stamp": stamp,
                    "verdict": "valid",
                    "reason": reason[:160],
                    "at": C.stamp_now(),
                }
            S.save_state(worklist, session_id, state_doc)
            if avalids:
                audit_note = M.N_DEFER_AUDIT_OK % (
                    len(avalids),
                    "\n".join("  #%s: %s" % (rid, reason[:160]) for rid, _st, reason in avalids),
                )
                # STICKY: the verdicts were banked into defer_audit above, and a banked item is never interrogated again at that stamp, so this note cannot be regenerated.
                outq_add(worklist, session_id, state_doc, "audit", audit_note, 1, sticky=True)
            if aorders:
                # The REOPEN is the enforcement: a rejected deferral becomes an ordinary open [ ] item, so the existing open-items machinery (and the tick evidence gate) owns it from here. The exits are the open item's exits: do it and tick with evidence, or re-defer with a justification that carries the fact the judge missed -- which is itself re-audited.
                for rid, order in aorders:
                    S.set_state(
                        worklist,
                        "judge",
                        rid,
                        " ",
                        "REOPENED by the stop-gate judge: %s" % order[:160],
                    )
                counter.write_text(str(streak + 1))
                blocklog(worklist, me8, "defer-audit", judge=judge_flags(verdict))
                C.emit(
                    {
                        "systemMessage": "Stop hook: the deferral audit "
                        "rejected %d justification(s); those items are open "
                        "work again." % len(aorders),
                        "decision": "block",
                        "reason": M.V_DEFER_AUDIT
                        % (
                            len(aorders),
                            "\n".join("  #%s  ORDER: %s" % (rid, order) for rid, order in aorders),
                            me8,
                        )
                        + guide_tail,
                    }
                )
        judged_ok = verdict["verdict"] == "stop"
        wl_judge.log_verdict(judge_log, verdict["verdict"], verdict.get("reason", ""))
        if verdict["verdict"] == "continue":
            counter.write_text(str(streak + 1))
            blocklog(worklist, me8, "judge", judge=judge_flags(verdict))
            C.emit(
                {
                    "systemMessage": "Stop hook: judge says continue (%d in a row). %s"
                    % (judge_streak + 1, verdict["reason"][:110])
                    + ("\n\n" + _ss_system if _ss_system else ""),
                    "decision": "block",
                    "reason": M.R_JUDGE_CONTINUE
                    % (
                        # The STILL OWED lines ride directly under the reason, each on its own line and outside every cap (R20260924.18).
                        verdict["reason"] + wl_rules.render_owed(verdict),
                        verdict["next_action"],
                        "\n".join("  " + r for r in remaining_lines[:12]),
                    )
                    + ("\n\n" + _ss_reason if _ss_reason else "")
                    + guide_tail,
                }
            )
        # IS THIS THE NTH COPY. The third judged rule, and the only one that does NOT ride the judge's call: the trim that was supposed to pay for a fourth object in that prompt freed 62 characters, not the ~2,300 the plan estimated, and a fix stop already carries ~17,700 characters of rubric across three calibrated sections. So it makes its own `claude -p`, and earns it by being
        # rare -- a MECHANICAL counter gates the call, and only a shape that was not in the seed and has just reached its third copy opens it.
        #
        # ON THE ALLOW PATH ONLY, deliberately. A judge that already said continue has placed an order; a second order in the same block is how a block stops being read (the same argument wl_judge makes for skipping brave_default after the sweep fires). The shape is still there next stop.
        if judged_ok:
            try:
                if sd_findings is None:
                    sd_fired, sd_reason, sd_action, sd_note = False, "", "", ""
                else:
                    sd_fired, sd_reason, sd_action, sd_note = wl_shapedup.judge(
                        str(root), sd_findings, sd_cerr
                    )
            except Exception as exc:
                sd_fired, sd_reason, sd_action, sd_note = (
                    False,
                    "",
                    "",
                    "shape rule errored: %s" % exc,
                )
            S.save_state(worklist, session_id, state_doc)
            if sd_note:
                # A paid question that produced no answer must still be visible; this rule never fails closed (see wl_shapedup FAIL SEMANTICS).
                outq_add(worklist, session_id, state_doc, "shapedup", sd_note[:300], 2)
            if sd_fired:
                counter.write_text(str(streak + 1))
                blocklog(worklist, me8, "shapedup", judge=judge_flags(verdict))
                C.emit(
                    {
                        "systemMessage": "Stop hook: a shape reached its Nth copy. %s"
                        % sd_reason[:110],
                        "decision": "block",
                        "reason": M.R_JUDGE_CONTINUE
                        % (
                            sd_reason,
                            sd_action,
                            "\n".join("  " + r for r in remaining_lines[:12]),
                        )
                        + guide_tail,
                    }
                )
        # THE WIDE TIER (agent/plans/PLAN-stop-hook-refactor-enforcement.md, Commit 3): the same question over the counter's `advisory` profile, which CI never runs. OUTSIDE `if judged_ok:` on purpose -- the narrow tier's reason for sitting inside it ("a second order in the same block is how a block stops being read") applies only to a rule that blocks, and this one never does: it never reaches `wl_rules.apply_order` and its whole output is one priority-2 section through `outq_add`, which survives a blocked stop.
        #
        # THE MOMENT IS THE PLAN'S STATED FALLBACK, not its first design. The plan triggered on `sig_moved or (reg_signals and <a fix-set file matches a wide pathspec>)`, with a 3s ceiling on the widened counter and "gate the wide run behind reg_signals only" as the answer if the ceiling was breached. Measured 2026-09-24 through `counter_findings(root, profile="advisory")` on this tree: 3.11 / 3.22 / 3.02 / 3.00 / 3.05s cold (median 3.05s, 386 files, 96 findings; the gate profile is 1.93s on the same machine), so the fallback applies and an edit alone no longer buys a 3s scan. A fix landing in a wide family is the moment -- the one the operator named -- and `wide_sig_moved` survives only as a filter, so a second fix signal over an unchanged wide corpus (a tick, then the commit of the same files) does not pay 3s for the findings it already has.
        try:
            wide_moment = (
                reg_signals
                and wl_shapedup.touches_wide(reg_fixset_files)
                and wl_shapedup.wide_sig_moved(str(root), state_doc)
            )
            sw_text, sw_note = "", ""
            if wide_moment:
                sw_text, sw_note = wl_shapedup.wide_run(str(root), state_doc, C.git_branch(own))
        except Exception as exc:
            sw_text, sw_note = "", "wide shape tier errored: %s" % exc
        S.save_state(worklist, session_id, state_doc)
        if sw_text:
            outq_add(worklist, session_id, state_doc, "shapedup-wide", sw_text, 2)
        if sw_note:
            outq_add(worklist, session_id, state_doc, "shapedup-wide-note", sw_note[:300], 2)
        if judged_ok and not judge_cached and not reg_signals:
            wl_judge.bank_stop_verdict(state_doc, cur_sig, last_msg, verdict.get("reason", ""))
            S.save_state(worklist, session_id, state_doc)

    counter.unlink(missing_ok=True)
    # The guide LEADS the allow report: it is the thing the session copies into its Remaining section, so it comes before everything else. Absent entirely when it had no rows (v18), which is what lets a clean stop with nothing queued emit zero bytes.
    parts = [] if guide_empty else [guide]
    if judged_ok:
        # NEVER QUEUED, deliberately: this line exists so a paid model call can never be invisible, and the operator requires a context-fresh session to get the full statement unconditionally. Queuing it would make both properties probabilistic. What is rationed is the VERBOSITY -- the reason is reading material on the stop where the context was just rebuilt or the reason actually
        # changed, and a bare stamp otherwise. The pop sits inside this branch so a blocked stop cannot consume the
        # marker and a WORKLIST_JUDGE=off session holds it until its first
        # judged stop.
        fresh = state_doc.pop("ctx_fresh", None)
        rsn = (verdict or {}).get("reason", "")
        rsig = hashlib.sha1(rsn.encode("utf-8", "replace")).hexdigest()[:12]
        stamp = "approved (cached)" if judge_cached else "approved"
        if fresh or (not judge_cached and rsig != state_doc.get("judge_reason_sig")):
            # Set ONLY when the full reason is shown, so the next genuinely different reason still fires. bank_stop_verdict already truncates at 200, so 400 is a ceiling that bites only a fresh uncached one.
            parts.append(M.N_JUDGE_STAMP_FULL % (wl_judge.JUDGE_MODEL, stamp, rsn[:400]))
            state_doc["judge_reason_sig"] = rsig
        else:
            parts.append(M.N_JUDGE_STAMP % (wl_judge.JUDGE_MODEL, stamp))
    # Every section with an earlier producer was queued at that producer's call site, so it survives a stop that blocks. The four below have no earlier producer: the allow path is the only place they exist, and they are enqueued here in the order the report used to carry them.
    #
    if orphaned:
        outq_add(
            worklist,
            session_id,
            state_doc,
            "orphans",
            "Worklist: %d ORPHANED item(s) (owner session dead; auto-archive after %sh):\n%s"
            % (
                len(orphaned),
                os.environ.get("WORKLIST_ARCHIVE_HOURS", "168"),
                "\n".join("  " + o for o in orphaned),
            ),
            2,
        )
    # The in-flight and deferred sections that used to sit here were pure duplication (operator, 2026-07-31: "Why I see such a big output?"): guided_slice already lists every owned [>] and [?] with its LATEST and NEXT verb, and the guide LEADS this very report. One source, said once.
    # THE HANDOFF BLOCK, on every allow path and not only when I am idle. A stopped session's work is invisible precisely when I am busy, which is when a compaction is most likely.
    _handoff = handoff_note()
    if _handoff:
        outq_add(worklist, session_id, state_doc, "handoff", _handoff, 1, refresh_min=60)
    # The specialist-agent hint, LAST of the producers and lowest priority of them, on the ALLOW PATH ONLY and deliberately: a blocked session already has something more urgent being said to it every stop. The trade is that a session which never reaches a clean stop is never hinted, which is acceptable for exactly the same reason.
    with contextlib.suppress(Exception):  # an advisory must never wedge a stop
        agent_hint_queue(
            worklist,
            session_id,
            state_doc,
            (last_msg or "") + "\n" + "\n".join(remaining_lines),
            settings=_cfg,
        )
    # THE BEHAVIORAL-HINT QUEUE PRODUCERS, matching agent_hint_queue's own placement exactly: BEFORE outq_drain, so anything queued here has the SAME chance to drain on THIS stop that every other producer gets, rather than only ever being seen on the next one -- a corpus error queued after the drain call would otherwise sit until a LATER, possibly genuinely-silent stop, and single-handedly break that stop's silence. These two are ordinary queue items and are NOT gated on other content already firing; only the hint LINE ITSELF, picked below, carries that gate.
    hint_entries, hint_errs = [], []
    with contextlib.suppress(Exception):  # an advisory must never wedge a stop
        hint_entries, hint_errs = wl_hints.load_corpus(wl_hints.hints_path(root))
        if hint_errs:
            outq_add(
                worklist,
                session_id,
                state_doc,
                "hint-corpus-err",
                M.N_HINT_CORPUS_ERR % "\n".join("  " + e for e in hint_errs),
                3,
            )
    # TRAPGUARD RETIREMENT CANDIDATES (PLAN-trap-enforcement.md section 5, defence 3): a rule over wl_trapfires.RETIRE_FIRES fires with no confirmed true positive. Advisory only, never a block: many fires is also what a rule that is right every time looks like.
    with contextlib.suppress(Exception):  # an advisory must never wedge a stop
        _tg_retire = wl_trapfires.retire_note()
        if _tg_retire:
            outq_add(
                worklist,
                session_id,
                state_doc,
                "trapfires-retire",
                _tg_retire,
                3,
                refresh_min=24 * 60,
            )
    # UP TO OUTQ_PER_STOP sections per stop, highest priority first and randomized inside a priority class. The "+N more" tail is MANDATORY for the reason spelled out at the guide's own truncation: a silent cap reads as "that is everything", and there is no knob left to widen it for one turn.
    # THE QUIET LEVEL (operator ruling 2026-12-18): a plain `effort: off`, with no `pause:` note, runs the FLOOR and says nothing else. A stop that reaches this line passed the FLOOR, so the guide, the judge stamp, the hint and the store status table are dropped, and the queue releases only what a FLOOR key queued; everything else stays queued for the next stop at `on`.
    _quiet = wl_effort.quiet(_cfg.effort, (getattr(_cfg, "notes", None) or {}).get("effort"))
    if _quiet:
        parts = []
    texts, remaining = outq_drain(
        worklist,
        session_id,
        state_doc,
        OUTQ_PER_STOP,
        only=wl_floor.floored if _quiet else None,
    )
    parts.extend(texts)
    if remaining and not _quiet:
        parts.append(M.N_OUTQ_MORE % remaining)
    # The advisory digest of the `advise` rows rides the allowed stop too, under the same 30-minute limit.
    _advise = advise_digest(worklist, session_id, state_doc)
    if _advise:
        parts.append(_advise)
    # THE ROTATING BEHAVIORAL HINT, LAST. Normally gated on parts already being non-empty: it rides an output the stop was already going to produce, so it is not usually the reason one exists.
    #
    # wl_popup.should_pop() is the one deliberate exception (PLAN-popup-reminder.md): a ~20% independent roll that lets this same hint fire on an otherwise-silent stop too, "out of the blue" by design.
    #
    # Checked here, not inside wl_hints, because "did anything else fire this stop, or did the roll" is exactly what this one condition already answers -- a second check inside the module would just ask the same question twice and could drift from this one.
    if not _quiet and (parts or wl_popup.should_pop()):
        with contextlib.suppress(Exception):  # an advisory must never wedge a stop
            ledger = state_doc.setdefault("hints", {})
            # An entry a live, tested enforcer carries has left rotation (PLAN-experience-feedback.md P7).
            picked = wl_hints.hint_pick(wl_hints.rotation(root, hint_entries), ledger)
            if picked:
                parts.append(wl_hints.render(*picked))
    # outq_drain persisted the queue already; this save carries the judge-line marker pop and any late state mutation, and one redundant atomic write is cheaper than reasoning about which came last. It happens BEFORE the exit below, because a silent allow must still bank everything a loud one does.
    S.save_state(worklist, session_id, state_doc)
    # THE STORE STATUS TABLE, for the operator (agent/plans/PLAN-stop-hook-store-status.md D3), only while the session owns an open, in-flight or deferred item: an allow with none stays silent, as v18 ruled below.
    if _ss_system and (_ss_rows or _ss_failure) and not _quiet:
        parts.append(_ss_system)
    if not parts:
        # v18: nothing actionable, nothing queued, no judge line to show. This used to be impossible (the guide was unconditional) and is now the common shape of a clean stop, so it exits with zero bytes, exit 0. Everything above still ran and still persisted -- the silence is the report, not a skipped battery.
        if (
            R.UNFINISHED
        ):  # a check that ran out of time is named even on a stop with nothing else to say
            C.emit({})
        raise SystemExit(0)
    C.emit({"systemMessage": "\n\n".join(parts)})


def stop_timeout(root):
    """The Stop hook's `timeout` in the project's .claude/settings.json, or None when it names none or cannot be read: the budget then keeps wl_stopregistry.LIMIT_S."""
    try:
        doc = json.loads((pathlib.Path(root) / ".claude" / "settings.json").read_text("utf-8"))
        return max(
            hook["timeout"]
            for entry in doc["hooks"]["Stop"]
            for hook in entry["hooks"]
            if "worklist.py" in str(hook.get("command"))
        )
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return None


def unfinished_note():
    """The line naming the checks of this stop that ran out of time, or ""."""
    if not R.UNFINISHED:
        return ""
    return M.N_STOP_UNFINISHED % (
        len(R.UNFINISHED),
        ", ".join("%s (%d s)" % row for row in R.UNFINISHED),
    )


def overrun_block(exc):
    """The block for a segment the verdict cannot do without (wl_stopregistry.OverrunError)."""
    keys = [s.key for s in R.REGISTRY]
    after = keys[keys.index(exc.key) + 1 :] if exc.key in keys else []
    return {
        "systemMessage": "Stop hook: the check %s ran out of time; blocking." % exc.key,
        "decision": "block",
        "reason": M.R_STOP_OVERRUN % (exc.key, exc.seconds, ", ".join(after) or "none"),
    }


def run_stop(event, event_ok, worklist, hook_file):
    """The full stop battery. Gathers EVERY static violation, then emits ONE block (five independent blocking checks would cost five turns to clear, which is the "stuck in a loop" the old MAX_BLOCKS existed to paper over), then consults the judge on stops where work remains, then allows with a report."""
    # THE STOP REGISTRY'S CLOCK (wl_stopregistry, agent/plans/PLAN-tooling-speed.md D4): every segment of this battery is timed, and a blocked stop's blocklog row carries the durations.
    R.set_limit(stop_timeout(C.project_root(C.project_start(event))))
    R.start("setup")
    stoptime_begin(
        worklist,
        (event.get("session_id", "") or "unknown")[:8],
        C.project_root(C.project_start(event)),
    )
    ns = {"event": event, "event_ok": event_ok, "worklist": worklist, "hook_file": hook_file}
    _stop_setup(ns)
    R.begin("reggate-detect")
    _stop_reggate_detect(ns)
    R.begin("gather")
    _stop_gather(ns)
    R.begin("bg-wait")
    _stop_bg_wait(ns)
    R.begin("ladder-bookkeeping")
    _stop_ladder_bookkeeping(ns)
    R.begin("store-status")
    _stop_store_status(ns)
    R.begin("guide")
    _stop_guide(ns)
    R.begin("roster")
    _stop_roster(ns)
    R.begin("wake-timer")
    _stop_wake_timer(ns)
    R.begin("idle-stall")
    _stop_idle_stall(ns)
    R.begin("pending-ask")
    _stop_pending_ask(ns)
    R.begin("sweep-moment")
    _stop_sweep_moment(ns)
    R.begin("defer-expired")
    _stop_defer_expired(ns)
    R.begin("armed-actions")
    _stop_armed_actions(ns)
    R.begin("defer-justify")
    _stop_defer_justify(ns)
    R.begin("completion")
    _stop_completion(ns)
    R.begin("work-gate")
    _stop_work_gate(ns)
    R.begin("plan-drift")
    _stop_plan_drift(ns)
    R.begin("plan-file")
    _stop_plan_file(ns)
    R.begin("next-plan")
    _stop_next_plan(ns)
    R.begin("plan-set")
    _stop_plan_set(ns)
    R.begin("landed-work")
    _stop_landed_work(ns)
    R.begin("ci-queue")
    _stop_ci_queue(ns)
    R.begin("loop-speed")
    _stop_loop_speed(ns)
    R.begin("sched-red")
    _stop_sched_red(ns)
    R.begin("sched-fresh")
    _stop_sched_fresh(ns)
    R.begin("handover")
    _stop_handover(ns)
    R.begin("ops-health")
    _stop_ops_health(ns)
    R.begin("host-temp")
    _stop_host_temp(ns)
    R.begin("pr-review")
    _stop_pr_review(ns)
    R.begin("pr-finish")
    _stop_pr_finish(ns)
    R.begin("landing-stack")
    _stop_landing_stack(ns)
    R.begin("loop-next")
    _stop_loop_next(ns)
    R.begin("idle-capacity")
    _stop_idle_capacity(ns)
    R.begin("big-pieces")
    _stop_big_pieces(ns)
    R.begin("checklist")
    _stop_checklist(ns)
    R.begin("idle-detect")
    _stop_idle_detect(ns)
    R.begin("ladder-rungs")
    _stop_ladder_rungs(ns)
    R.begin("store-freshness")
    _stop_store_freshness(ns)
    R.begin("store-fold")
    _stop_store_fold(ns)
    R.begin("ci-waiting")
    _stop_ci_waiting(ns)
    R.begin("plan-fidelity")
    _stop_plan_fidelity(ns)
    R.begin("trapguard")
    _stop_trapguard(ns)
    R.begin("admit")
    _stop_admit(ns)
    R.begin("effort")
    _stop_effort(ns)
    R.begin("verdict")
    _stop_verdict(ns)
    R.begin("judge")
    _stop_judge(ns)
