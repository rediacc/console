"""`./run.sh worktree land <id> --run`: execute the picks `land` prints (PLAN-drain-throughput Design D, DT12); `--all` (`land_all`, PLAN-landing-all D1 and D2) runs the whole landing around them: picks, generate, check, judge, after-picks, review-commit and gc. The land lock covers the whole landing, from the base run through the picks, generate, the check and the tail from judge to gc (worklist a43284ad: a direct land's narrow check ran while the queue drainer's batch picked into the same checkout, and reported that batch's 69 reds as its own), so one landing runs per checkout and a second waits with a `waiting:` line naming the holder's pid and lease, or is refused with them once its queue time runs out. A `land_phase` marker still names the landing while its check runs (`LandLock.begin_check` and `end_check`). A red read while something that takes no land lock moved the checkout (a hand commit) runs again once, and only when the red carries a gate the picks turned red (a red already red before the picks reads green and runs nothing more); a red over a checkout moved again during that rerun is void, never reported as this land's. The narrow check judges only what the picks made red: it runs once over the pre-pick tree and once after the picks, each with `--json`, and a gate red after the picks stops the land only when it was green or absent before (a base whose verdict cannot be read counts every red as new). Where the runner names a pinned form and `lazy_base` (`GATES`), the pre-pick run is dropped: a gate red after the picks is read at the pre-pick commit in a pinned copy (`LazyBase`, the batch's `_lazy_base`), and one that cannot be read there stays new.

Order: each submodule's picks, then the gitlink commit that bumps it, then the console's picks one at a time. A conflicted pick is settled from git's index stages by the resolver table (`.ci/config/land-resolvers.json`, read through `land_resolvers`, PLAN-landing-all D1): a console file whose every hunk sits inside a `gen-docs` region takes HEAD's side and gen-docs runs; any other path takes the first matching rule, and a rule that keeps HEAD's copy of a generated output runs that artifact's registry generator before the pick continues. Every conflicted path is classified before any is written, so one path no rule settles (a code file, a same-key JSON edit) stops the pick with every unsettled path and its reason printed and the conflict left as git marked it. A submodule commit that adds a `drizzle/NNNN_<slug>.sql` migration lands through `land_migrations.land_pick` (D3): a number HEAD already holds is renumbered to the next free one with the journal rebuilt. A git step refused because another git process holds the index lock (a background reviewer running git in the same repository) waits and retries a bounded number of times, resuming a pick left in progress with `cherry-pick --continue`; a lock still held is named as a lock, never as a conflict. Afterwards new test files are placed on a shard and the queued TICK rows are applied. One line per step, with its rc.

A pick that applies to nothing (HEAD already holds its change through another commit) is skipped with `cherry-pick --skip` and recorded in the superseded ledger with the HEAD that held it, the row gc reads as landed. A single land leaves a pick it cannot settle in progress for the lead. A batch (`land_batch`) leaves none: it aborts the pick, takes the lease's own commits back with `reset --keep` once every commit since the lease began is that lease's, names the lease `deferred:` and goes on with the next one.

A batch (`land_batch`, `--batch` and `--batch-all`) is the big-batch landing of the operator rulings of 2026-12-04, built on `land_delta` (the red delta) and `land_preflight` (the stop lines and the accept directory). Its order: the preflight, one `stop:` line per cause before any run; the red limit, which defers a lease touching an area still open in the green marker unless the batch carries that area's `Land-Repair:` lease, and never on a gate that reads state outside the tree (`land_delta.outside_state_gates`), whose open row is named and dropped; the cached base of `<git-common-dir>/rediacc-land-green.json` (its newer pair: `base_sha`/`base_known`, else `sha`/`known`), of which only the touched gates with no valid status run on the pre-pick tree, and whose reading is written as the base pair before any pick; the picks, one generate and the shard placement, whose moved manifests the land commits; ONE cycle with the land lock held, each lease's accept commands in their package directory and one `--only <touched gates> --json --report-file` run (an open gate the recheck just read red at the pre-pick HEAD stays out of it when no lease of the batch repairs its area or selects it, `_cycle_gates`); the tail of each green lease around one `after_picks`; the repair briefs of the new reds by area; and the marker, whose green `sha` moves only when no area is open and no lease is red, unjudged or held, and whose base pair moves every batch to the judged HEAD with the readings that still hold there. Nothing is bisected: a new red belongs to the leases whose paths select that gate. A killed run reads UNJUDGED, never red, and the gates it left run once more. Every gate runs under the land lock (worklist a43284ad), so no other land moves the checkout a run judges; a gate a commit that takes no land lock touched while the run went is left to the next batch.

`execute` is the testable core: it takes the resolved plan and runs git in the directories given.
"""

from __future__ import annotations

import contextlib
import dataclasses
import hashlib
import importlib
import json
import os
import pathlib
import re
import shlex
import signal
import subprocess
import sys
import tempfile
import threading
import time
import types
from typing import Any, NamedTuple

from rediacc_ci import core_lease
from rediacc_ci.ci import gate_model

# land_resolvers imports this module back for the gen-docs predicates; both read each other only at call time.
from rediacc_ci.dev import (
    branch_sync,
    git_bounded,
    land_blame,
    land_confirm,
    land_delta,
    land_followups,
    land_migrations,
    land_phase,
    land_preflight,
    land_wait,
    lease_snapshot,
)
from rediacc_ci.dev import land_resolvers as lr
from rediacc_ci.policy_paths import policy_path, policy_rel
from rediacc_ci.quality import record_paths

GEN_DOCS = ("npx", "tsx", "scripts/gen/gen-docs.ts", "--write")
# gen-docs' entry: the commit-policy hook (`gen_docs_pre_commit`) judges a commit only in a checkout that holds it, and the generated-outputs commits run gen-docs only there too.
GEN_ENTRY_REL = "scripts/gen/gen-docs.ts"
SHARD_CHECK = ("npx", "tsx", "scripts/gates/check-shard-manifest-coverage.ts")
# The registry artifact whose generator (`npm run shard:place`) takes a lane, so the generate step cannot run it; `place_shards` places the lanes the coverage gate names.
LANE_GENERATED = ("shard-manifests",)
SHARD_PLACE_RE = re.compile(r"npm run shard:place -- ([A-Za-z0-9._-]+)")
# A lane `shard:place` refuses (scripts/ci-runner/shard-place.ts PLACE_REFUSED) gets another verb in the gate's line, which only the lead can run: a bucketed lane is rebalanced, quality-code is generated.
UNPLACEABLE_RE = re.compile(
    r"^.*?(?:lightest leg|Add it to a leg): (?!npm run shard:place)(npx tsx .+?)\s*$", re.MULTILINE
)
REBALANCE_LANE_RE = re.compile(r"--rebalance ([A-Za-z0-9._-]+)")
FIXES_REVIEW_RE = re.compile(r"^Fixes-Review:\s*(\S+)\s*$", re.MULTILINE)
BEGIN_MARK = ">>> gen-docs"
END_MARK = "<<< gen-docs"
TRAILER_KEYS = ("PR-TASK:", "Plan-Box:")
# The epic a commit the land tool writes itself names when the landed commits share none (worklist #dca1e56b): the agent-tooling epic declared in agent/worklist/epics.jsonl, which test_dev_land_pr_task.py holds declared. 34 land-written commits on 1121-1 carried no trailer, so no epic review read them.
LAND_EPIC = "9f92c43e"
TAIL = 300
# #125874ca: git refuses a step when another process holds a `.lock` (index.lock most often); the holder is usually gone within a second.
LOCK_RE = re.compile(r"Unable to create '([^'\n]+\.lock)': File exists")
LOCK_WAITS = (0.5, 1.0, 2.0, 4.0)
SLEEP = time.sleep
# The land-lock queue's own sleep, apart from `SLEEP` so a test that stubs the git-lock retries does not stub the queue.
LOCK_SLEEP = time.sleep
REGISTRY_REL = pathlib.PurePath(".ci", "config", "generated-artifacts.json")
RECORDS_REL = pathlib.PurePath(".ci", "cache", "live-deploys")
# The regenerate keys that mean gen-docs: the registry id of the doc regions and the resolver's own name when a rule carries no registry id.
GEN_DOCS_KEYS = ("doc-regions", "gen-docs-region")
# The superseded ledger under the console store, which gc and the Stop hook read as landed: `worktree_lease.RECORD_DIR` and `wl_worktrees.SUPERSEDED_LEDGER`, held equal by test_dev_worktree_land_run.py.
SUPERSEDED_REL = pathlib.PurePath("rediacc-worktrees", "superseded.jsonl")
# Where a lease tree lives under the main checkout, `worktree_spike.HOLDER`, held equal by test_dev_worktree_land_run.py.
LEASE_HOLDER = pathlib.PurePath(".claude", "worktrees")
# The idle child a batch keeps in each lease tree (`TreeHold`): it reads its stdin until the batch closes it, or the batch dies and the pipe closes.
HOLD_CODE = "import sys; sys.stdin.buffer.read()"
HOLD_STOP_S = 5
PICKED_LINE = "(cherry picked from commit %s)"
HAND_EDITED = "hand-edited"
# The email domain of a test fixture's identity, which the `commit-msg` hook refuses on a commit that can be published (`FIXTURE_DOMAIN` in .claude/rediacc_hooks/git/githooks.py; test_dev_worktree_land_run.py holds the two equal).
FIXTURE_DOMAIN = ".invalid"
TAKE_HEAD = "take-head"
# `--all` (D1): the lock `worktree refresh` and the review hook read, the check step's fallback and its migration check.
LAND_LOCK = "rediacc-land.lock"
# The lock covers the whole landing, its checks included (worklist a43284ad), so no other land writes into the checkout a check judges. `LAND_SEQ` counts the takes of the lock: a check reads it with HEAD before and after to learn whether anything moved the checkout meanwhile.
LAND_SEQ = "rediacc-land.seq"
# The waiters' tickets beside the lock (worklist #6db4975c): one file per queued take, `<time_ns>-<pid>-<n>` holding `<pid> <label>`. A take never jumps an earlier live ticket, so a direct land queued behind the drainer gets the lock when the batch it found lets go, not after the drainer's next batch re-takes it in the same instant.
LAND_TICKETS = "rediacc-land-waiters"
# How long the waiter next in line keeps its place past its own wait while the holder it found still runs: a batch runs 25 to 106 minutes against a direct land's 900 s, so the turn is bounded by one batch (the drainer's own lock wait, `land_queue.LOCK_WAIT_DEFAULT`) rather than refused under it.
LAND_NEXT_WAIT = land_wait.env_seconds("REDIACC_LAND_NEXT_WAIT", 7200.0)
_TICKET_COUNT = iter(range(1 << 62))


_env_seconds = land_wait.env_seconds


# A land that finds the lock held queues for it this long before it is refused (`land_wait.LAND_WAIT`, a leaf so `land_queue` can read it without a cycle); the tail of a landing whose check already ran waits longer, since refusing it would throw the check away.
LAND_WAIT = land_wait.LAND_WAIT
LAND_TAIL_WAIT = _env_seconds("REDIACC_LAND_TAIL_WAIT", 3600.0)
LAND_POLL = 2.0
# One check command past this many seconds is stopped with rc 124 and named as no verdict (0 disables the limit).
CHECK_TIMEOUT = _env_seconds("REDIACC_LAND_CHECK_TIMEOUT", 5400.0)
TIMED_OUT = 124
# One after-accepts tail step (a worklist verb, a shard placement, a review commit) past this many seconds is stopped with its whole process group, rc 124 and a line naming the step (item #12c0af81; 0 disables the limit). It matches `git_bounded.GIT_HOOKED_TIMEOUT_S`, since a review commit runs the repo's commit hooks.
STEP_TIMEOUT = _env_seconds("REDIACC_LAND_STEP_TIMEOUT", 1800.0)
NARROW = "npm run ci -- --narrow"
# `land_all`'s default `narrow_gates`: `GATES` as it stands at the call, so a test that plants its own is read.
_RUNNER_GATES = object()
JOURNAL_CHECK = "cd private/account && npx vitest run tests/integration/migration-journal.test.ts"
# `--apply-ticks` labels each row `<plan>#<sig> <state> (agent <last 12 of the agent id>)`.
REFUSED_ROW_RE = re.compile(r"^\s*REFUSED\s+.*?\(agent ([^)\s]+)\)", re.MULTILINE)
# One refused row whole: its `<plan>#<sig> <state>` label, the agent and the reason.
REFUSED_LINE_RE = re.compile(r"^\s*REFUSED\s+(\S+).*?\(agent ([^)\s]+)\):\s*(.*)$", re.MULTILINE)
# A refusal that is a standing judgement, not a defect of the landing: the box's newest investigation records anything but `present` (`wl_planbox.investigation_hold`'s text, "... records partial, owed live; re-investigate before a writer's tick applies (row kept)"). The row waits on that investigation, whatever lease lands.
STANDING_REFUSAL = "re-investigate before a writer's tick applies"
PLAN_BOX_RE = re.compile(r"^Plan-Box:\s*(\S+?\.md)#([0-9a-f]{8})\b", re.MULTILINE)
LAND_CHECK_RE = re.compile(r"^Land-Check:\s*(.+?)\s*$", re.MULTILINE)
# Risk 4: only a backticked command followed by `rc 0` is taken from a box.
APPLY_TICKS_SUMMARY_RE = re.compile(r"^apply-ticks: \d+ row\(s\)", re.MULTILINE)
ACCEPT_RE = re.compile(r"`([^`]+)`\s+rc 0\b")
# A placeholder may be several words (`<the canary tests>`, met in a batch landing on 2026-12-06), but it never ends in a space,
# so a real redirect pair such as `cmd <in >out` is not one, and it is not followed by `&` and a file descriptor, so `cmd <in 2>&1` (stdin from `in`, stderr to stdout) is not one either, while `cmd <id>&& next` is.
PLACEHOLDER_RE = re.compile(r"<[A-Za-z](?:[\w -]*\w)?>(?!&[0-9-])")
QUOTED_RE = re.compile(r"\"[^\"]*\"|'[^']*'")


def has_placeholder(command):
    """True when `command` holds a `<placeholder>` outside quotes (an unfilled template: the shell would read `<id>` as a redirect). A tag inside a quoted string, as in `grep -q "<div>" index.html`, is a literal and is no placeholder."""
    return bool(PLACEHOLDER_RE.search(QUOTED_RE.sub("", command)))


def continue_env():
    """The environment of a `cherry-pick --continue`, read at call time so an editor setting changed after import is seen."""
    return {**os.environ, "GIT_EDITOR": "true"}


class LandPlan(NamedTuple):
    """What `--run` executes. `subs` is [(key, live submodule dir, lease shas oldest first)]; `console` the console shas oldest first; `messages` maps a sha to its lease commit message."""

    live: pathlib.Path
    lease_id: str
    subs: list
    console: list
    messages: dict


def git(cwd, *args, env=None):
    """A git step of the landing, bounded by `git_bounded.bound_for`: the hooked bound for a commit or a pick, which run the repo's hooks, the plain one for a read; a git stopped there is rc 124 with stderr naming it."""
    return git_bounded.run(
        ["git", *args],
        timeout=git_bounded.bound_for(args),
        cwd=str(cwd),
        capture_output=True,
        text=True,
        env=env,
    )


def confined_to_generated(text: str) -> bool:
    """True when the file has conflict hunks and every hunk lies strictly inside one `gen-docs` block."""
    inside, hunk, saw = False, False, False
    for line in text.splitlines():
        if line.startswith("<<<<<<<"):
            if not inside:
                return False
            hunk, saw = True, True
        elif line.startswith(">>>>>>>"):
            hunk = False
        elif BEGIN_MARK in line or END_MARK in line:
            if hunk:
                return False
            inside = BEGIN_MARK in line
    return saw and not hunk


def _unmerged(live):
    listed = git(live, "diff", "--name-only", "--diff-filter=U").stdout
    return [p for p in listed.splitlines() if p]


def held_lock(cwd, done) -> str:
    """The full path of the lock file a failed git step could not create, or "" when it failed for another reason."""
    if done.returncode == 0:
        return ""
    found = LOCK_RE.search((done.stderr or "") + (done.stdout or ""))
    return str(pathlib.Path(cwd) / found.group(1)) if found else ""


def _picking(cwd) -> bool:
    return git(cwd, "rev-parse", "-q", "--verify", "CHERRY_PICK_HEAD").returncode == 0


def _sequencing(cwd) -> bool:
    rel = git(cwd, "rev-parse", "--git-path", "sequencer").stdout.strip()
    return bool(rel) and (pathlib.Path(cwd) / rel).is_dir()


def _submodule_paths(cwd):
    """The submodule paths `.gitmodules` declares in `cwd`, or none when it has no such file."""
    done = git(cwd, "config", "-f", ".gitmodules", "--get-regexp", r"^submodule\..*\.path$")
    return [line.split(None, 1)[1] for line in (done.stdout or "").splitlines() if " " in line]


def retry_lock(cwd, *args, env=None):
    """Run a git step, and while it fails on a held lock wait and run it again, up to `len(LOCK_WAITS)` times. Returns the last result.

    A cherry-pick the lock stopped after it applied (CHERRY_PICK_HEAD set, no conflicted path) resumes with `cherry-pick --continue` rather than starting again. A sequence stopped with no CHERRY_PICK_HEAD is not resumed: `--continue` would skip its current commit, so the lock failure is returned for the caller to name.
    """
    done = git(cwd, *args, env=env)
    for wait in LOCK_WAITS:
        if not held_lock(cwd, done):
            return done
        SLEEP(wait)
        if args[0] == "cherry-pick" and _picking(cwd):
            if _unmerged(cwd):
                return done
            done = git(cwd, "cherry-pick", "--continue", env=continue_env())
        elif args[0] == "cherry-pick" and _sequencing(cwd):
            return done
        else:
            done = git(cwd, *args, env=env)
    return done


def _first_line(text):
    return next((line.strip() for line in (text or "").splitlines() if line.strip()), "")


def _dirty_paths(cwd):
    """The staged and modified paths of `cwd`, for a git error that names none (`error: your local changes would be overwritten by cherry-pick.` prints no path list when the index holds staged changes; worklist #178f5dad)."""
    found: list[str] = []
    for args in (
        ("diff", "--cached", "--name-only", "--no-renames"),
        ("diff", "--name-only", "--no-renames"),
    ):
        found += [p for p in git(cwd, *args).stdout.splitlines() if p and p not in found]
    return found


def _git_error(text):
    """Git's `error:` header joined with its tab-indented path lines (`error: Your local changes ... overwritten by merge:` then one path per line), without the trailing `Please commit`/`Aborting` lines. Output with no `error:` header falls back to its first line."""
    lines = (text or "").splitlines()
    for i, line in enumerate(lines):
        if line.startswith("error:"):
            parts = [line.strip()]
            parts += [x.strip() for x in lines[i + 1 :] if x.startswith(("\t", " ")) and x.strip()]
            return " ".join(parts)
    return _first_line(text)


BATCH_LEFT = "the batch takes the lease's picks back and defers it for a hand resolution"


def _failed_pick_stop(cwd, done, what, prefix="", batch=False):
    """With `batch` (a lease of `land_batch`, which rolls a stopped lease back at once) the line says so instead of that the pick is left in progress. The stop line for a pick that failed: the conflicted paths (under `prefix`, a submodule's key), a held lock with its full path, or git's own error (its `error:` header with the path lines under it, else its first line)."""
    left = (
        "the cherry-pick is left in progress"
        if _picking(cwd) or _sequencing(cwd)
        else "the pick of %s did not run" % what
    )
    if batch:
        left = BATCH_LEFT
    paths = [prefix + p for p in _unmerged(cwd)]
    lock = held_lock(cwd, done)
    if lock and not paths:
        kind = "index lock" if lock.endswith("index.lock") else "git lock"
        return "stop: %s %s is still held by another git process after %d retries; %s" % (
            kind,
            lock,
            len(LOCK_WAITS),
            left,
        )
    if paths:
        return "stop: conflict in %s; %s" % (
            " ".join(paths),
            BATCH_LEFT if batch else "the cherry-pick is left in progress",
        )
    error = _git_error(done.stderr or done.stdout) or "rc=%d" % done.returncode
    if "would be overwritten" in error:
        named = _dirty_paths(cwd)
        if named and not any(p in error for p in named):
            error += " (paths: %s)" % " ".join(prefix + p for p in named)
    return "stop: the pick of %s failed without a conflicted path: %s; %s" % (what, error, left)


def pr_task_line(messages) -> str:
    """The one `PR-TASK:` line a commit the land tool writes itself carries: the epic every landed message that names one shares, otherwise `LAND_EPIC` (none named, or several)."""
    ids = list(
        dict.fromkeys(
            line[len("PR-TASK:") :].strip()
            for message in messages
            for line in message.splitlines()
            if line.startswith("PR-TASK:") and line[len("PR-TASK:") :].strip()
        )
    )
    return "PR-TASK: %s" % (ids[0] if len(ids) == 1 else LAND_EPIC)


def _trailers(messages):
    """The trailers of a commit the land tool writes itself: `pr_task_line`, then every distinct `Plan-Box:` line of the landed messages."""
    messages = list(messages)
    seen: list[str] = [pr_task_line(messages)]
    for message in messages:
        for line in message.splitlines():
            if (
                line.startswith(TRAILER_KEYS)
                and not line.startswith("PR-TASK:")
                and line not in seen
            ):
                seen.append(line)
    return seen


def _gitlink_message(plan, key, landed, picked):
    name = pathlib.PurePath(key).name
    body = [
        "chore(%s): land lease %s commits" % (name, plan.lease_id),
        "",
        "Submodule %s landed %s from lease %s."
        % (key, ", ".join(s[:12] for s in landed), plan.lease_id),
        "",
    ]
    body += _trailers(plan.messages.get(s, "") for s in picked)
    return "\n".join(body) + "\n"


# The clock a step line's elapsed seconds are read from (working-tree design 4); a test plants a fixed one.
CLOCK = time.monotonic


def _utc_now() -> str:
    """The wall time a phase line names, as `YYYY-MM-DDTHH:MM:SSZ` in UTC."""
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


# The wall clock of a phase line; a test plants a fixed one.
WALL = _utc_now


class Runner:
    def __init__(self, emit):
        self.emit = emit
        self.mark = CLOCK()
        self.phase_mark = self.mark
        self.rc = 0
        # The step `begin` named last and its wall time, which a signal's stop line names (item #12c0af81).
        self.current = ""
        self.current_at = ""
        self.landed: list[tuple[str, str]] = []  # (lease sha, landed sha), in landing order
        self.notes: list[str] = []  # refused review marks: shown and recorded, never a stop
        self.accepts: list[
            dict
        ] = []  # `{plan, sig, command, rc}` per accept command run, for rail 4's tick-proven

    def elapsed(self):
        """Whole seconds since the previous step line of this runner (or since it started), as `<s>s`; the mark moves to now."""
        now = CLOCK()
        seconds, self.mark = now - self.mark, now
        return "%ds" % round(max(seconds, 0))

    def phase(self, name):
        """One `step phase <name> rc=0 <s>s at <UTC>` line: a batch phase ended, `<s>` whole seconds after the previous phase line (or the runner's start). It keeps its own mark, so the elapsed seconds of every other step line read as before, it never sets `rc`, and `land_queue.PICKED_LINE_RE` (`^step picks <id> rc=0`) cannot read it as a landed lease."""
        now = CLOCK()
        seconds, self.phase_mark = now - self.phase_mark, now
        self.emit("step phase %s rc=0 %ds at %s" % (name, round(max(seconds, 0)), WALL()))

    def begin(self, name, detail=""):
        """One `step <name> start at <UTC>[ <detail>]` line before a step that may run long, so a stall names its step (item #12c0af81: a batch printed nothing for 45 minutes after `step phase accepts`). The mark moves to now, so the step's own `step <name> rc=<n> <s>s` line reads its seconds. It never sets `rc`, and `land_queue.PICKED_LINE_RE` cannot read it as a landed lease, since it carries no `rc=`."""
        self.mark = CLOCK()
        self.current, self.current_at = name, WALL()
        self.emit(
            "step %s start at %s%s" % (name, self.current_at, (" " + detail) if detail else "")
        )

    def step(self, name, rc, detail=""):
        self.emit(
            "step %s rc=%d %s%s" % (name, rc, self.elapsed(), (" " + detail) if detail else "")
        )
        if rc:
            self.rc = 1
        return rc


def _own_gitlink(plan, row) -> bool:
    """True when `row`, a `git status --porcelain=v2` row of the lease's console tree, is only the gitlink of a submodule this lease picks, staged at the lease's own submodule tip (lease d778be9d-706, queue entries 263 and 270: `1 M. S... 160000 160000 160000 a25285d4... 5d30392e... private/account`, deferred twice as uncommitted work). The landing commits that gitlink itself (`_land_gitlink`, after the submodule picks), so the row holds nothing the landing would lose. Kept, and so refused: a gitlink at any other commit, one also changed in the worktree, one whose submodule tree is itself dirty or moved (flags other than `S...`), and a submodule the lease picks nothing in."""
    fields = row.split(" ", 8)
    if len(fields) != 9 or fields[0] != "1" or fields[1] != "M." or fields[2] != "S...":
        return False
    if fields[3:6] != ["160000", "160000", "160000"]:
        return False
    staged, path = fields[7], fields[8]
    return any(key == path and shas and shas[-1] == staged for key, _d, shas in plan.subs)


def foreign_dirty(plan, rows, emit=print) -> tuple:
    """`rows` without the lease's own staged gitlinks (`_own_gitlink`), each named in one `note:` line; what stays is uncommitted work the landing refuses."""
    kept = []
    for row in rows:
        if _own_gitlink(plan, row):
            emit(
                "note: lease %s: the staged gitlink %s is the lease's own submodule tip, which the landing commits itself"
                % (plan.lease_id, row.split(" ", 8)[-1])
            )
        else:
            kept.append(row)
    return tuple(kept)


def _dirty_index(dirs):
    return [str(d) for d in dirs if git(d, "diff", "--cached", "--quiet").returncode != 0]


# The tail of a staged-changes refusal whose staged paths are all records of .ci/policy/record-paths.json; `land_queue.STAGED_RE` and the Stop hook's `wl_landqueue` read it back.
RECORD_STAGE_TAIL = " are record paths only ("


def record_globs(root):
    """The record set of .ci/policy/record-paths.json in `root` as `[(glob, [except globs])]`, or None when the policy is missing or does not parse (then no staged path counts as a record)."""
    try:
        doc = json.loads(policy_path("record-paths.json", root).read_text(encoding="utf-8"))
        return record_paths.parse_policy(doc)
    except (OSError, ValueError):
        return None


def record_paths_only(root, staged):
    """True when every path of `staged` (repo-relative, non-empty) is a record path of `root`'s record policy (`record_globs`)."""
    records = record_globs(root) if staged else None
    if not records:
        return False
    return all(any(record_paths.covers(rec, p) for rec in records) for p in staged)


def staged_names(d):
    """The paths staged in the checkout `d`, or None when git cannot answer."""
    done = git(d, "diff", "--cached", "--name-only", "--no-renames")
    if done.returncode != 0:
        return None
    return [line for line in done.stdout.splitlines() if line.strip()]


def staged_refusal(live, dirs):
    """The `refused:` line for the staged changes in `dirs`, or "" when no index holds one.

    WHY NOT PICK AROUND A STAGE (worklist a43284ad, 2026-12-07: 28 leases deferred for hours on plan records the session's own `--plan-tick --write` had staged). `git cherry-pick` refuses outright while the index differs from HEAD, a conflict rollback resets the index, and the landing's own ticks, renders and record commits rewrite these very files, so unstaging and re-staging around the picks would put back stale bytes or stage the landing's own edits.
    The batch therefore still picks nothing; when every staged path is a record path of the live checkout, the line names the paths and the exact commit that clears them, so the deferral says what to do instead of only where. A staged path outside the record set, or any staged change in a submodule, keeps the plain line."""
    staged = _dirty_index(dirs)
    if not staged:
        return ""
    plain = "refused: staged changes in %s" % ", ".join(staged)
    if staged != [str(live)]:
        return plain
    names = staged_names(live)
    if not names or not record_paths_only(live, names):
        return plain
    quoted = " ".join(shlex.quote(n) for n in names)
    return (
        "refused: staged changes in %s%s%s); git cherry-pick refuses a staged index, so every lease defers until they are committed: git -C %s commit -F <msg> -- %s"
        % (live, RECORD_STAGE_TAIL, " ".join(names), shlex.quote(str(live)), quoted)
    )


def keep_head_hunks(text: str) -> str:
    """Resolve each conflict hunk to its HEAD side and keep every cleanly merged line as it is.

    Only called once `confined_to_generated` holds, so every hunk sits inside a `gen-docs` region that the regenerate step rewrites next. Taking HEAD's whole file instead (`checkout --ours`) would drop the lease commit's clean-merged edits outside the regions. A diff3 base section (`|||||||`) is dropped with the lease side. An unterminated hunk raises ValueError.
    """
    out: list[str] = []
    state = "clean"
    for line in text.splitlines(keepends=True):
        if state == "clean":
            if line.startswith("<<<<<<< "):
                state = "head"
            else:
                out.append(line)
        elif state == "head":
            if line.startswith("||||||| "):
                state = "base"
            elif line.rstrip("\r\n") == "=======":
                state = "lease"
            else:
                out.append(line)
        elif state == "base":
            if line.rstrip("\r\n") == "=======":
                state = "lease"
        elif line.startswith(">>>>>>> "):
            state = "clean"
    if state != "clean":
        raise ValueError("unterminated conflict hunk")
    return "".join(out)


def _read(path):
    """The file's text with its line endings untouched (no universal-newline translation), or None for a missing or non-UTF-8 file."""
    try:
        return path.read_bytes().decode("utf-8")
    except (OSError, UnicodeDecodeError):
        return None


@dataclasses.dataclass
class Context:
    """What the conflict resolution of one run reads: the resolver table (loaded on the first conflict), the registry generators, the gen-docs command and the bench inputs of a migration renumber. `migrations` collects `(key, landed sha, renames)` per migration pick. `execute` writes back `lease_id`, `writer` (the `Writer-Agent` of its picks, `land_blame.writer_of`), `skipped` (the lease shas whose pick was empty and skipped) and `picks_done` (True once every pick landed or was skipped, so a later failure is not a pick's). `landed` is the run's `(lease sha, landed sha)` list, which a batch reads to mark the reviews of a `Land-Group` member once its whole group has landed."""

    live: pathlib.Path
    gen_cmd: tuple = GEN_DOCS
    table: object = None
    generators: dict | None = None
    records_dir: pathlib.Path | None = None
    bench_unapplied: tuple = ()
    migrations: list = dataclasses.field(default_factory=list)
    lease_id: str = ""
    skipped: list = dataclasses.field(default_factory=list)
    picks_done: bool = False
    writer: str = land_blame.LEAD
    landed: list = dataclasses.field(default_factory=list)
    batch: bool = False
    notes: list = dataclasses.field(default_factory=list)

    def resolvers(self, emit):
        if self.table is None:
            try:
                self.table = lr.load_table(self.live)
            except (lr.TableError, OSError, ValueError, KeyError) as exc:
                emit(
                    "note: the resolver table is unreadable (%s); only gen-docs regions resolve"
                    % exc
                )
                self.table = lr.Table([])
        return self.table

    def generator(self, artifact):
        """The argv of a registry artifact's generator, or None when the registry names none that runs."""
        if self.generators is None:
            self.generators = registry_generators(self.live)
        return self.generators.get(artifact)

    def outputs(self, artifact):
        """The output globs of a registry artifact, read from the table rule that names it."""
        for rule in getattr(self.table, "rules", []):
            if getattr(rule, "source", "") == artifact:
                return list(rule.globs)
        return []


def registry_generators(live):
    """`{artifact id: argv}` from the generated-artifacts registry of `live`; a hand-edited generator is left out. An unreadable registry is an empty map, so a generated rule then stops on its missing generator."""
    try:
        registry = json.loads((pathlib.Path(live) / REGISTRY_REL).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    found = {}
    for artifact in registry.get("artifacts", []):
        command = str(artifact.get("generator", ""))
        if artifact.get("id") and command and not command.startswith(HAND_EDITED):
            found[artifact["id"]] = tuple(shlex.split(command))
    return found


class StageReadError(RuntimeError):
    """A git read of the index stages failed, so an absent stage cannot be told from an unreadable one."""


def _stages(cwd, path):
    """`(base, ours, theirs)` bytes of a conflicted path from the index stages 1, 2 and 3; None for an absent stage. Raises `StageReadError` when git cannot list the stages or read one of them (a failed read is never an absent stage)."""
    done = git_bounded.run(
        ["git", "ls-files", "-u", "-z", "--", path],
        cwd=str(cwd),
        capture_output=True,
    )
    if done.returncode:
        raise StageReadError(
            "git ls-files -u rc=%d: %s"
            % (done.returncode, done.stderr.decode(errors="replace").strip()[-TAIL:])
        )
    listed = done.stdout
    blobs: dict[int, bytes | None] = {1: None, 2: None, 3: None}
    for entry in listed.split(b"\0"):
        meta, _tab, _name = entry.partition(b"\t")
        fields = meta.split()
        if len(fields) != 3:
            continue
        blob = git_bounded.run(
            ["git", "cat-file", "blob", fields[1].decode()],
            cwd=str(cwd),
            capture_output=True,
        )
        if blob.returncode:
            raise StageReadError(
                "git cat-file blob %s rc=%d: %s"
                % (
                    fields[1].decode(),
                    blob.returncode,
                    blob.stderr.decode(errors="replace").strip()[-TAIL:],
                )
            )
        blobs[int(fields[2])] = blob.stdout
    return blobs[1], blobs[2], blobs[3]


def _classify(cwd, key, paths, ctx, emit):
    """`(settled, unsettled)`: settled is [(path, bytes or None for a deletion, regenerate key, resolver name or TAKE_HEAD)], unsettled the reasons of every path nothing settles. Pure: nothing is written."""
    table = ctx.resolvers(emit)
    settled, unsettled = [], []
    for p in paths:
        text = _read(pathlib.Path(cwd) / p)
        if key == "." and text is not None and confined_to_generated(text):
            try:
                settled.append((p, keep_head_hunks(text).encode("utf-8"), "doc-regions", TAKE_HEAD))
                continue
            except ValueError:
                pass
        try:
            base, ours, theirs = _stages(cwd, p)
        except StageReadError as exc:
            unsettled.append("%s: the index stages could not be read (%s)" % (p, exc))
            continue
        result = lr.resolve(table, key, p, base, ours, theirs)
        if isinstance(result, lr.Stop):
            unsettled.append(result.reason)
            continue
        rule = table.match(key, p)
        name = "identical" if ours == theirs or rule is None else rule.resolver
        settled.append((p, result.content, result.regenerate, name))
    return settled, unsettled


def _regenerate(cwd, run, ctx, keys, paths, emit):
    """Run each regenerate key's generator once, in order. True when every one exited 0; on a failure the stop line naming `paths` is emitted."""
    for regen in keys:
        if regen in GEN_DOCS_KEYS:
            name, argv = "gen-docs", ctx.gen_cmd
        else:
            name, argv = "generate %s" % regen, ctx.generator(regen)
        if argv is None:
            run.step(name, 1, "the registry names no generator that runs")
            emit(
                "stop: %s failed for %s; the cherry-pick is left in progress"
                % (name, " ".join(paths))
            )
            return False
        done = subprocess.run(list(argv), cwd=str(cwd), check=False, capture_output=True, text=True)
        tail = (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""
        if run.step(name, done.returncode, tail):
            emit(
                "stop: %s failed for %s; the cherry-pick is left in progress"
                % (name, " ".join(paths))
            )
            return False
    return True


def resolve_pick(cwd, key, run, ctx, emit):
    """Settle the pick in progress in `cwd` (repo `key`, `.` for the console) without continuing it.

    None: nothing settles it (no conflicted path, or a path no rule settles; the `unresolved:` lines are emitted and nothing was written), so the caller emits its usual stop. The conflicted paths: every one was written and staged and each generator ran. False: a write, a generator or the add failed; the stop line has been emitted and the pick is left in progress.
    """
    paths = _unmerged(cwd)
    if not paths:
        return None
    prefix = "" if key == "." else key.rstrip("/") + "/"
    settled, unsettled = _classify(cwd, key, paths, ctx, emit)
    if unsettled:
        for reason in unsettled:
            emit("unresolved: %s%s" % (prefix, reason))
        return None
    regen: list[str] = []
    for p, content, again, how in settled:
        try:
            if content is None:
                rc = retry_lock(cwd, "rm", "-q", "--", p).returncode
            else:
                (pathlib.Path(cwd) / p).write_bytes(content)
                rc = 0
        except OSError:
            rc = 1
        verb = TAKE_HEAD if how == TAKE_HEAD else "resolve"
        named = (
            "%s %s" % (TAKE_HEAD, p) if how == TAKE_HEAD else "resolve %s%s %s" % (prefix, p, how)
        )
        if run.step(named, rc):
            emit(
                "stop: %s failed for %s; the cherry-pick is left in progress"
                % (verb, " ".join(paths))
            )
            return False
        if again and again not in regen:
            regen.append(again)
    try:
        before = _dirty_digests(cwd) if any(r in GEN_DOCS_KEYS for r in regen) else None
        unstaged = set(_status_paths(cwd, unstaged=True)) if before is not None else set()
    except RuntimeError as exc:
        run.step("read status", 1, str(exc))
        emit("stop: status failed for %s; the cherry-pick is left in progress" % " ".join(paths))
        return False
    if not _regenerate(cwd, run, ctx, regen, paths, emit):
        return False
    adds = [p for p, content, _again, _how in settled if content is not None]
    if before is not None:
        # gen-docs rewrites every region file, not only the conflicted ones; the paths that were clean before and dirty after ride this pick's commit so they roll back with it and cannot block the next pick. A path staged and not edited in the work tree (git refuses to start a pick over any staged change, so the index holds only this pick's own staging; `_status_paths(unstaged=True)` filters on the work-tree column alone) whose bytes gen-docs moved rides it too: left unstaged, `rebase --continue` refuses the refresh (lease d778be9d-1713, 2026-12-17). A path with an unstaged edit before (an uncommitted edit that is not the pick's) is never staged.
        try:
            after = _dirty_digests(cwd)
        except RuntimeError as exc:
            run.step("read status", 1, str(exc))
            emit(
                "stop: status failed for %s; the cherry-pick is left in progress" % " ".join(paths)
            )
            return False
        adds += [
            p
            for p, digest in after.items()
            if p not in adds and (p not in before or (before[p] != digest and p not in unstaged))
        ]
    subs = _submodule_paths(cwd)
    # A generator's output glob inside a submodule is that submodule's to stage: `git add` from the parent refuses it with rc 128.
    outputs = [
        ":(glob)%s" % g
        for again in regen
        if again not in GEN_DOCS_KEYS
        for g in ctx.outputs(again)
        if not any(g == m or g.startswith(m + "/") for m in subs)
    ]
    proc = retry_lock(cwd, "add", "--", *adds) if adds else None
    rc = proc.returncode if proc else 0
    if not rc and outputs:
        proc = retry_lock(cwd, "add", "-u", "--", *outputs)
        rc = proc.returncode
    err = ((proc.stderr or "") if proc and rc else "").strip()
    if run.step("add resolved", rc, err[:400]):
        emit(
            "stop: add resolved failed for %s; the cherry-pick is left in progress"
            % " ".join(paths)
        )
        return False
    return paths


def _continue(cwd):
    """`cherry-pick --continue` after a resolve, the editor pinned so the message stays the pick's own."""
    return retry_lock(cwd, "cherry-pick", "--continue", env=continue_env())


def _again_on_lock(cwd, *args):
    """A git step run again exactly as given while it fails on a held lock. `retry_lock` turns a locked cherry-pick step into `--continue`, which is neither a `--skip` nor an `--abort`."""
    done = git(cwd, *args)
    for wait in LOCK_WAITS:
        if not held_lock(cwd, done):
            return done
        SLEEP(wait)
        done = git(cwd, *args)
    return done


def _pick_head(cwd) -> str:
    return git(cwd, "rev-parse", "-q", "--verify", "CHERRY_PICK_HEAD").stdout.strip()


def _applies_to_nothing(cwd) -> bool:
    """True when the pick in progress conflicts nowhere and its result is HEAD's own tree: git merges the picked commit onto HEAD in memory (`merge-tree`) and the tree it writes is the one HEAD holds.

    The proof is the merge, not the index: a pick a lock stopped before it wrote the index also shows an index equal to HEAD. A merge-tree that fails or conflicts, or a tree git cannot name, is not read as empty, so the pick stops as any other."""
    sha = _pick_head(cwd)
    if not sha or _unmerged(cwd):
        return False
    merged = git(cwd, "merge-tree", "--write-tree", "--merge-base=%s^" % sha, "HEAD", sha)
    tree = git(cwd, "rev-parse", "HEAD^{tree}")
    if merged.returncode != 0 or tree.returncode != 0:
        return False
    return merged.stdout.strip() == tree.stdout.strip() != ""


def _resolved_to_nothing(cwd) -> bool:
    """True when the pick whose conflicts were just resolved and staged leaves the index equal to HEAD: every hunk took HEAD's side, so nothing is left to commit. Only for a pick that did apply (it had conflicted paths); `_applies_to_nothing` judges one that stopped without a conflict."""
    return (
        bool(_pick_head(cwd))
        and not _unmerged(cwd)
        and git(cwd, "diff", "--cached", "--quiet").returncode == 0
    )


def _record_skipped(ctx, sha, head, emit):
    """One superseded-ledger row naming `head` as where the empty pick `sha` landed, appended on a fresh line as `worktree_lease._ledger_write` does. A row that cannot be written is named in a note with the gc command that records it by hand."""
    row = {
        "sha": sha,
        "landed": head,
        "lease": ctx.lease_id,
        "reason": "the pick applied to nothing: %s already held the change" % head[:12],
        "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    store = git(ctx.live, "rev-parse", "--path-format=absolute", "--git-common-dir")
    why = ""
    if store.returncode != 0 or not store.stdout.strip():
        why = "git could not name the store of %s: %s" % (
            ctx.live,
            _first_line(store.stderr) or "rc=%d" % store.returncode,
        )
    else:
        path = pathlib.Path(store.stdout.strip()) / SUPERSEDED_REL
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("a+b") as handle:
                handle.seek(0, os.SEEK_END)
                lead = b""
                if handle.tell():
                    handle.seek(-1, os.SEEK_END)
                    lead = b"" if handle.read(1) == b"\n" else b"\n"
                handle.write(lead + (json.dumps(row, sort_keys=True) + "\n").encode("utf-8"))
        except OSError as exc:
            why = "%s: %s" % (path, exc)
    if why:
        emit(
            "note: the superseded row of the empty pick %s was not written (%s), so gc reads the commit as unlanded and keeps lease %s; "
            "record it with `./run.sh worktree gc --id %s --write --superseded-by %s=%s --reason '<why>'`"
            % (sha[:12], why, ctx.lease_id, ctx.lease_id, sha, head)
        )


def _drop_skipped(ctx, emit):
    """Take back the superseded rows `_record_skipped` wrote for the picks of a lease that was rolled back: `reset --keep` dropped the commit a row names as the one that held the change, so gc would read a skipped commit as landed while the change is no longer on the branch. Only the rows of this lease and these shas go; a failure is named in a note."""
    if not ctx.skipped:
        return
    store = git(ctx.live, "rev-parse", "--path-format=absolute", "--git-common-dir")
    if store.returncode != 0 or not store.stdout.strip():
        # No fallback to the working directory: a ledger found there would be another checkout's (review 60c54d93.1).
        emit(
            "note: the superseded rows of lease %s could not be taken back (git could not name the store of %s: %s); remove them from the ledger by hand"
            % (ctx.lease_id, ctx.live, _first_line(store.stderr) or "rc=%d" % store.returncode)
        )
        return
    path = pathlib.Path(store.stdout.strip()) / SUPERSEDED_REL
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
        kept = []
        for line in lines:
            try:
                row = json.loads(line)
            except ValueError:
                row = None
            if (
                isinstance(row, dict)
                and row.get("lease") == ctx.lease_id
                and row.get("sha") in ctx.skipped
            ):
                continue
            kept.append(line)
        if len(kept) != len(lines):
            path.write_text("".join(x + "\n" for x in kept), encoding="utf-8")
    except (OSError, ValueError) as exc:
        # ValueError covers a ledger that is not UTF-8 (UnicodeDecodeError), which would otherwise escape after the rollback (review 60c54d93.2).
        emit(
            "note: the superseded rows of lease %s could not be taken back (%s: %s); remove them from the ledger by hand"
            % (ctx.lease_id, path, exc)
        )


def _skip_empty(cwd, key, run, ctx):
    """`cherry-pick --skip` for the empty pick in progress in `cwd`, one `skip-empty` step line. Returns git's result (of a sequence: the rest of it, which may stop on a later commit), or None when the pick is still the one in progress, with the stop line emitted."""
    sha = _pick_head(cwd)
    head = git(cwd, "rev-parse", "HEAD").stdout.strip()
    done = _again_on_lock(cwd, "cherry-pick", "--skip")
    name = "skip-empty %s %s" % (key, sha[:12])
    if _pick_head(cwd) == sha:
        run.step(name, done.returncode or 1, (done.stderr or done.stdout).strip()[-TAIL:])
        run.emit(
            "stop: the empty pick of %s could not be skipped; the cherry-pick is left in progress"
            % sha[:12]
        )
        return None
    run.step(name, 0, "it applies to nothing, HEAD already holds it")
    ctx.skipped.append(sha)
    _record_skipped(ctx, sha, head, run.emit)
    return done


def _adds_migration(sub, sha):
    """True when the commit adds a `drizzle/NNNN_<slug>.sql` migration and the checkout holds a drizzle journal: it lands through `land_migrations`."""
    if not (pathlib.Path(sub) / land_migrations.JOURNAL).is_file():
        return False
    listed = git(sub, "diff-tree", "--no-commit-id", "-r", "--name-status", "--no-renames", sha)
    for line in listed.stdout.splitlines():
        status, _tab, path = line.partition("\t")
        if status[:1] == "A" and land_migrations.MIGRATION_RE.match(path):
            return True
    return False


def _groups(sub, shas):
    """`shas` split into runs a plain `cherry-pick -x` sequence takes and single migration picks, in order: [(is migration, [shas])]."""
    groups: list[tuple[bool, list]] = []
    for sha in shas:
        migration = _adds_migration(sub, sha)
        if migration or not groups or groups[-1][0]:
            groups.append((migration, [sha]))
        else:
            groups[-1][1].append(sha)
    return groups


# ---------------------------------------------------------------- a fixture identity never authors a landed commit (finding #22bf8a71)
#
# Leases cut before the author fix (1357bfda0e) hold commits authored `spike@example.invalid`. A clean `cherry-pick -x` keeps that author and runs no hook, so it used to land as it was; a migration pick commits through the hooks with the lease commit's author, and the commit policy refused it half way (land-next.log, lease 292). A pick of such a commit now lands under the checkout's own identity, and its body says so.

IDENT_EMAIL_RE = re.compile(r"<([^<>]*)>[^<>]*$")
AUTHOR_NOTE = "Land note: the lease commit was authored <%s>, a test fixture's identity, so the land set the author to this checkout's own."


def _fixture_author(cwd, sha) -> str:
    """The author email of `sha` when it is a test fixture's (`FIXTURE_DOMAIN`) and the checkout's own identity is not, else "". A checkout that itself commits as a fixture, as a throwaway repository does, has no identity to set."""
    email = git(cwd, "log", "-1", "--format=%ae", sha).stdout.strip().lower()
    if not email.endswith(FIXTURE_DOMAIN):
        return ""
    own = IDENT_EMAIL_RE.search(git(cwd, "var", "GIT_AUTHOR_IDENT").stdout.strip())
    if own is None or own.group(1).strip().lower().endswith(FIXTURE_DOMAIN):
        return ""
    return email


def _reauthor(cwd, key, run, lease_sha, email) -> str:
    """Set the author of HEAD, the landed pick of `lease_sha`, to the checkout's own identity and add `AUTHOR_NOTE` to its body, as one `reauthor` step. Returns the new HEAD, or "" when the step failed (HEAD then still holds the pick, which a batch takes back by its `-x` line)."""
    name = "reauthor %s %s" % (key, lease_sha[:12])
    body = git(cwd, "log", "-1", "--format=%B", "HEAD").stdout.rstrip("\n")
    if PICKED_LINE % lease_sha not in [line.strip() for line in body.splitlines()]:
        run.step(name, 1, "HEAD is not the pick of that commit")
        return ""
    paragraphs = body.split("\n\n")
    paragraphs.insert(max(1, len(paragraphs) - 1), AUTHOR_NOTE % email)
    fd, msg = tempfile.mkstemp(prefix="land-author-", suffix=".msg")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write("\n\n".join(paragraphs) + "\n")
        done = retry_lock(cwd, "commit", "-q", "--amend", "--reset-author", "-F", msg)
    finally:
        os.unlink(msg)
    tail = (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""
    if run.step(name, done.returncode, tail):
        run.emit(
            "stop: the author of the pick of %s could not be set; the pick stays as it landed"
            % lease_sha[:12]
        )
        return ""
    head = git(cwd, "rev-parse", "HEAD").stdout.strip()
    run.landed[:] = [(a, head if a == lease_sha else b) for a, b in run.landed]
    return head


def _stamp(cwd, key, run, ctx, lease_sha) -> str:
    """Append `Lease: <lease id>` and `Writer-Agent: <writer>` (operator ruling #c5ade565 (c), `land_blame`) to HEAD, the landed pick of `lease_sha`, without moving its tree, parents or author: the stamped message is committed with `commit-tree` and HEAD moves to it by compare-and-swap, so no hook runs and the index stays as the pick left it. Silent on success. Returns the new HEAD, or "" with a `stamp` step line and a stop line naming the failure (HEAD then still holds the unstamped pick, which a batch takes back by its `-x` line)."""
    name = "stamp %s %s" % (key, lease_sha[:12])

    def failed(why):
        run.step(name, 1, why[-TAIL:])
        run.emit(
            "stop: the pick of %s landed and its Lease and Writer-Agent trailers could not be written"
            % lease_sha[:12]
        )
        return ""

    old = git(cwd, "rev-parse", "HEAD").stdout.strip()
    shown = git(cwd, "log", "-1", "--format=%P%x00%an%x00%ae%x00%ad%x00%B", "--date=raw", "HEAD")
    fields = shown.stdout.split("\x00", 4)
    if shown.returncode != 0 or len(fields) != 5 or not old:
        return failed(
            "git could not read HEAD: %s"
            % (_first_line(shown.stderr) or "rc=%d" % shown.returncode)
        )
    parents, author, email, date, body = fields
    if PICKED_LINE % lease_sha not in [line.strip() for line in body.splitlines()]:
        return failed("HEAD is not the pick of that commit")
    text, why = land_blame.stamp_text(cwd, body.rstrip("\n"), ctx.lease_id, ctx.writer)
    if why:
        return failed(why)
    env = {
        **os.environ,
        "GIT_AUTHOR_NAME": author,
        "GIT_AUTHOR_EMAIL": email,
        "GIT_AUTHOR_DATE": date,
    }
    argv = ["git", "commit-tree", "HEAD^{tree}"]
    for parent in parents.split():
        argv += ["-p", parent]
    made = git_bounded.run(argv, cwd=str(cwd), capture_output=True, text=True, input=text, env=env)
    new = made.stdout.strip()
    if made.returncode != 0 or not new:
        return failed(
            "git commit-tree failed: %s" % (_first_line(made.stderr) or "rc=%d" % made.returncode)
        )
    moved = retry_lock(cwd, "update-ref", "-m", "land: stamp %s" % lease_sha[:12], "HEAD", new, old)
    if moved.returncode != 0:
        return failed(
            "git update-ref failed: %s" % (_first_line(moved.stderr) or "rc=%d" % moved.returncode)
        )
    run.landed[:] = [(a, new if b == old else b) for a, b in run.landed]
    return new


@contextlib.contextmanager
def _own_author(email):
    """While held with a fixture `email`, a migration pick commits under the checkout's own identity: `land_migrations` exports the lease commit's author to its commit, which the commit policy refuses for a fixture."""
    if not email:
        yield
        return
    kept = land_migrations._author_env

    def _own_env(repo, sha):
        del repo, sha
        return dict(os.environ)

    land_migrations._author_env = _own_env
    try:
        yield
    finally:
        land_migrations._author_env = kept


def _author_runs(cwd, shas):
    """`shas` split so a commit a fixture identity authored is picked alone: `[(shas, its fixture email or "")]`, in order."""
    runs: list[tuple[list, str]] = []
    for sha in shas:
        email = _fixture_author(cwd, sha)
        if email or not runs or runs[-1][1]:
            runs.append(([sha], email))
        else:
            runs[-1][0].append(sha)
    return runs


def _pick_run(run, ctx, key, sub, shas, email):
    """`_pick_group` one commit at a time, each landed commit stamped (`_stamp`) before the next is picked, then the author reset of the one commit when a fixture authored it and it was not skipped as empty. True on success.

    One commit at a time because a `cherry-pick` sequence hands nothing back between its commits, and a stamp written after the sequence would rewrite commits a skipped pick's superseded row already names."""
    for sha in shas:
        if not _pick_group(run, ctx, key, sub, [sha]):
            return False
        if sha not in ctx.skipped and not _stamp(sub, key, run, ctx, sha):
            return False
    return not email or shas[0] in ctx.skipped or bool(_reauthor(sub, key, run, shas[0], email))


def _land_migration(run, ctx, key, sub, sha):
    """One migration pick through `land_migrations.land_pick`, renumbering a number HEAD holds. True on success."""
    records = ctx.records_dir if ctx.records_dir is not None else ctx.live / RECORDS_REL
    email = _fixture_author(sub, sha)
    try:
        with _own_author(email):
            landed = land_migrations.land_pick(
                sub, sha, records_dir=records, bench_unapplied=list(ctx.bench_unapplied)
            )
    except land_migrations.MigrationStopError as exc:
        run.step("pick %s %s" % (key, sha[:12]), 1)
        run.emit("stop: %s %s: %s" % (key, sha[:12], exc))
        return False
    run.step("pick %s %s" % (key, sha[:12]), 0)
    for old, new in landed.renames:
        run.step("renumber %s %s -> %s" % (key, old, new), 0)
    for tag in landed.bench_unapplied:
        run.emit(
            "note: %s %s renumbered under --bench-unapplied (recorded in the commit)" % (key, tag)
        )
    if not _stamp(sub, key, run, ctx, sha):
        return False
    tip = (
        _reauthor(sub, key, run, sha, email)
        if email
        else git(sub, "rev-parse", "HEAD").stdout.strip()
    )
    if not tip:
        return False
    ctx.migrations.append((key, tip, landed.renames))
    return True


def _pick_group(run, ctx, key, sub, shas):
    """One `cherry-pick -x` sequence, settling each conflict the table settles, skipping each commit that applies to nothing, and continuing. True on success."""
    prefix = key.rstrip("/") + "/"
    pick = retry_lock(sub, "cherry-pick", "-x", *shas)
    # Each continue or skip either finishes the sequence or stops on the next commit; per commit at most one resolve and one skip (a resolve that took HEAD's side everywhere leaves an empty pick).
    resolved_sha = ""
    for _round in range(2 * len(shas) + 1):
        if pick.returncode == 0 or held_lock(sub, pick) or not _picking(sub):
            break
        current = _pick_head(sub)
        if _resolved_to_nothing(sub) if current == resolved_sha else _applies_to_nothing(sub):
            skipped = _skip_empty(sub, key, run, ctx)
            if skipped is None:
                return False
            pick = skipped
            continue
        resolved_sha = current
        resolved = resolve_pick(sub, key, run, ctx, run.emit)
        if resolved is False:
            return False
        if resolved is None:
            break
        picked = git(sub, "rev-parse", "-q", "--verify", "CHERRY_PICK_HEAD").stdout.strip()
        pick = _continue(sub)
        if pick.returncode == 0 or (_picking(sub) and _unmerged(sub)):
            run.step("continue %s %s" % (key, picked[:12]), 0)
    tail = (pick.stderr or pick.stdout).strip()[-TAIL:] if pick.returncode else ""
    if run.step("pick %s" % key, pick.returncode, tail):
        run.emit(_failed_pick_stop(sub, pick, key, prefix, ctx.batch))
        return False
    return True


def _land_sub(plan, run, key, sub, shas, branch, ctx):
    """One submodule's picks and its gitlink commit. True on success."""
    detached = git(sub, "symbolic-ref", "-q", "HEAD").returncode != 0
    if (
        branch
        and detached
        and run.step("switch %s" % key, retry_lock(sub, "switch", "-c", branch).returncode)
    ):
        return False
    before = git(sub, "rev-parse", "HEAD").stdout.strip()
    for migration, group in _groups(sub, shas):
        if migration:
            ok = _land_migration(run, ctx, key, sub, group[0])
        else:
            ok = all(
                _pick_run(run, ctx, key, sub, part, email)
                for part, email in _author_runs(sub, group)
            )
        if not ok:
            return False
    landed = git(sub, "rev-list", "--reverse", "%s..HEAD" % before).stdout.split()
    # A skipped empty pick lands no commit, so the count is held against the commits that were not skipped.
    kept = [sha for sha in shas if sha not in ctx.skipped]
    if len(landed) == len(kept):
        run.landed.extend(zip(kept, landed, strict=True))
    elif run.step(
        "landed-count %s" % key,
        1,
        "picked %d commit(s), %d of them empty and skipped, but %d landed; no gitlink commit bumps a partial tip"
        % (len(shas), len(shas) - len(kept), len(landed)),
    ):
        return False
    if not landed:
        run.emit(
            "note: every pick of %s was empty, so its tip did not move and no gitlink commit is made"
            % key
        )
        return True
    return _land_gitlink(plan, run, key, landed, shas)


def _land_gitlink(plan, run, key, landed, shas):
    """The console commit that bumps submodule `key` to its landed tip. True on success."""
    fd, msg = tempfile.mkstemp(prefix="land-run-", suffix=".msg")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(_gitlink_message(plan, key, landed, shas))
        if run.step("add %s" % key, retry_lock(plan.live, "add", "--", key).returncode):
            return False
        done = retry_lock(plan.live, "commit", "-F", msg, "--", key)
        detail = (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""
        return not run.step("gitlink %s" % key, done.returncode, detail)
    finally:
        os.unlink(msg)


def _land_console(plan, run, ctx, sha):
    """One console pick, settled by the table on a conflict and skipped when it applies to nothing. True on success."""
    live = plan.live
    pick = retry_lock(live, "cherry-pick", "-x", sha)
    if pick.returncode == 0:
        run.step("pick %s" % sha[:12], 0)
        run.landed.append((sha, git(live, "rev-parse", "HEAD").stdout.strip()))
        return bool(_stamp(live, ".", run, ctx, sha))
    if not held_lock(live, pick) and _applies_to_nothing(live):
        return _skip_empty(live, ".", run, ctx) is not None
    resolved = None if held_lock(live, pick) else resolve_pick(live, ".", run, ctx, run.emit)
    if resolved is False:
        return False
    if resolved and _resolved_to_nothing(live):
        return _skip_empty(live, ".", run, ctx) is not None
    if resolved:
        cont = _continue(live)
        if run.step(
            "continue %s" % sha[:12],
            cont.returncode,
            cont.stderr.strip()[-TAIL:] if cont.returncode else "",
        ):
            run.emit(
                "stop: continue failed for %s; the cherry-pick is left in progress"
                % " ".join(resolved)
            )
            return False
        run.landed.append((sha, git(live, "rev-parse", "HEAD").stdout.strip()))
        return bool(_stamp(live, ".", run, ctx, sha))
    run.step("pick %s" % sha[:12], 1)
    run.emit(_failed_pick_stop(live, pick, sha[:12], batch=ctx.batch))
    return False


def hand_pick_of(cwd, sha):
    """The commit reachable from HEAD but not from `sha` that carries `(cherry picked from commit <full sha>)`, or "": the lease commit already landed through a hand `cherry-pick -x` (finding #83c66e08), which a plan resolved before the picks cannot know."""
    done = git(
        cwd,
        "log",
        "-F",
        "-1",
        "--format=%H",
        "--grep=(cherry picked from commit %s)" % sha,
        "HEAD",
        "--not",
        sha,
    )
    return done.stdout.strip() if done.returncode == 0 else ""


def picked_by_hand(cwd, sha):
    """True when `hand_pick_of` finds the hand pick of `sha`."""
    return bool(hand_pick_of(cwd, sha))


def _skip_landed(cwd, shas, key, emit, landed=None):
    """`shas` without the ones a hand pick already landed, one `skip pick` line each. With `landed` (the run's `(lease sha, landed sha)` list) each skipped commit is recorded there with the hand pick's sha, so the `Fixes-Review:` trailers of a hand-landed commit are marked like those of a picked one."""
    kept = []
    for sha in shas:
        by_hand = hand_pick_of(cwd, sha)
        if by_hand:
            emit("skip pick %s %s: already landed by a `cherry-pick -x` on HEAD" % (key, sha[:12]))
            if landed is not None:
                landed.append((sha, by_hand))
        else:
            kept.append(sha)
    return kept


def execute(
    plan: LandPlan,
    *,
    emit=print,
    gen_cmd=GEN_DOCS,
    me="",
    table=None,
    generators=None,
    records_dir=None,
    bench_unapplied=(),
    ctx=None,
) -> int:
    """Run the picks. Returns 0 when every pick landed, 1 on the first stop. With `me`, the review findings the landed commits name (`Fixes-Review:` trailers) are marked fixed once every pick has landed.

    `table` (a `land_resolvers.Table`) and `generators` (`{artifact id: argv}`) default to the live checkout's own; `records_dir` and `bench_unapplied` reach a migration renumber's bench check. A caller passing `ctx` reads back what landed (`ctx.migrations`)."""
    run = Runner(emit)
    ctx = ctx or Context(plan.live)
    ctx.live = plan.live
    ctx.gen_cmd = gen_cmd
    ctx.table = table if table is not None else ctx.table
    ctx.generators = generators if generators is not None else ctx.generators
    ctx.records_dir = records_dir if records_dir is not None else ctx.records_dir
    ctx.bench_unapplied = tuple(bench_unapplied) or ctx.bench_unapplied
    ctx.lease_id = plan.lease_id
    ctx.landed = run.landed
    ctx.notes = run.notes
    live = plan.live
    refusal = staged_refusal(live, [live, *(d for _k, d, _s in plan.subs)])
    if refusal:
        emit(refusal)
        return 1
    if plan.subs or plan.console:
        ctx.writer = land_blame.writer_of(plan.live, plan.lease_id, emit)
    branch = git(live, "symbolic-ref", "--short", "-q", "HEAD").stdout.strip()
    for key, sub, planned in plan.subs:
        shas = _skip_landed(sub, planned, key, emit, run.landed)
        if shas and not _land_sub(plan, run, key, sub, shas, branch, ctx):
            return 1
    for sha in _skip_landed(live, plan.console, ".", emit, run.landed):
        if not _land_console(plan, run, ctx, sha):
            return 1
        email = "" if sha in ctx.skipped else _fixture_author(live, sha)
        if email and not _reauthor(live, ".", run, sha, email):
            return 1
    ctx.picks_done = True
    if me:
        _mark_reviews(plan, run, me)
    return run.rc


# The test-file shapes `wl_review.is_test_path` accepts for `--review-mark ... --test`; test_dev_worktree_land_run.py holds the two patterns equal.
TEST_PATH_RE = re.compile(
    r"(^|/)(tests?|__tests__)/|(^|/)test[_-][^/]*$|[_.-]tests?\.[A-Za-z]+$|\.(test|spec)\.[A-Za-z]+$|[_.-]selftest\.[A-Za-z]+$"
)


def _commit_tests(plan, landed):
    """The test files the landed commit touches, relative to the repository holding it (the console or one of the plan's submodules)."""
    for cwd in [plan.live, *(d for _k, d, _s in plan.subs)]:
        if git(cwd, "cat-file", "-e", "%s^{commit}" % landed).returncode:
            continue
        listed = git(cwd, "diff-tree", "--no-commit-id", "--name-only", "-r", landed).stdout
        return [p for p in listed.splitlines() if TEST_PATH_RE.search(p)]
    return []


# The line a refused mark opens with (`worklist.py --review-mark`: `refused: <sha> does not touch <file>`); the word inside another failure's text (`connection refused`) is no refusal.
REFUSED_MARK_RE = re.compile(r"^\s*refused:", re.MULTILINE)


def _mark_reviews(plan, run, me):
    """`worklist.py --review-mark <me> <id> fixed <landed sha> [--test <path>]` for each `Fixes-Review:` trailer of a landed commit, one step line each.

    A fix by a test whose file is not named after the finding's file is accepted only with `--test`, which takes one path: each test file the landed commit touches is offered in turn until one is accepted."""
    script = pathlib.Path(plan.live) / ".claude" / "hooks" / "stop" / "worklist.py"
    for lease_sha, landed in run.landed:
        findings = dict.fromkeys(FIXES_REVIEW_RE.findall(plan.messages.get(lease_sha, "")))
        tests = _commit_tests(plan, landed) if findings else []
        for finding in findings:
            for test in [*tests, ""]:
                argv = [sys.executable, str(script), "--review-mark", me, finding, "fixed", landed]
                done = subprocess.run(
                    argv + (["--test", test] if test else []),
                    cwd=str(plan.live),
                    capture_output=True,
                    text=True,
                    check=False,
                )
                if done.returncode == 0:
                    break
            output = (done.stderr or done.stdout).strip() if done.returncode else ""
            tail = output[-TAIL:]
            if done.returncode == 1 and REFUSED_MARK_RE.search(output):
                # A refused mark (the commit does not touch the finding's file) leaves the landed pick as it is: a note, not a stop.
                note = "note: review-mark %s %s %s" % (finding, landed[:12], tail)
                run.notes.append(note)
                run.emit(note)
                continue
            run.step("review-mark %s %s" % (finding, landed[:12]), done.returncode, tail)


def _coverage(live, shard_check):
    done = subprocess.run(
        list(shard_check), cwd=str(live), capture_output=True, text=True, check=False
    )
    return done.returncode, done.stdout + done.stderr


def _apply_ticks(live, me, agent, run, refused=None):
    """`worklist.py --apply-ticks <me> --write`, its lines shown as they are, as one step.

    The verb exits 1 when any queued row was refused, and the queue holds every finished writer's rows, so a row of another lease (one left waiting on a commit not landed yet, or refused for its own reasons) used to fail a landing whose every pick succeeded (2026-12-03). `agent` names the landing's writers: a string is one lease's writer, a tuple the writers of a landing's leases, an empty tuple a landing none of whose leases names a writer. The step fails only on a REFUSED row one of them queued whose refusal is not a standing judgement (`STANDING_REFUSAL`, a box whose newest investigation records partial or owed live); every other refused row is kept in the queue and named once, in one `kept:` line. On 2026-12-09 lease d778be9d-1242, written by the lead (no writer, so an empty tuple), stopped at after-picks on a row of agent 81e48f0539d5 refused as `owed live` (/tmp/wn-owed/land-1242.log lines 32-39). With `refused` (a list, a batch's tail) a failing row does not fail the step: its writer's agent id is appended there, so the batch withholds that lease only. With `agent` "" or None (no landing, the standalone after-picks), or when the verb failed without a REFUSED row (a usage or identity error), its exit code stands.
    """
    script = pathlib.Path(live) / ".claude" / "hooks" / "stop" / "worklist.py"
    done = step_run(
        [sys.executable, str(script), "--apply-ticks", me, "--write"], live, "apply-ticks"
    )
    output = (done.stdout or "") + (done.stderr or "")
    for line in output.splitlines():
        run.emit(line)
    rows = REFUSED_LINE_RE.findall(done.stdout or "")
    landing = isinstance(agent, tuple) or bool(agent)
    if not done.returncode or not landing or not rows:
        run.step("apply-ticks", done.returncode)
        return
    if done.returncode != 1 or not APPLY_TICKS_SUMMARY_RE.search(done.stdout or ""):
        # The verb's refusal exit is 1 and it prints its summary line last; anything else is a failure of its own, whatever rows were printed before it.
        run.step("apply-ticks", done.returncode)
        return
    agents = (agent,) if isinstance(agent, str) else tuple(a for a in agent if a)

    def writer_of(row_agent):
        if row_agent == "?":
            return ""
        return next((own for own in agents if own[-len(row_agent) :] == row_agent), "")

    failing, kept = [], []
    for label, row_agent, why in rows:
        writer = writer_of(row_agent)
        if writer and STANDING_REFUSAL not in why:
            failing.append((label, row_agent, writer))
        else:
            kind = "a standing judgement" if STANDING_REFUSAL in why else "of no lease landed here"
            kept.append("%s (agent %s, %s)" % (label, row_agent, kind))
    if kept:
        run.emit(
            "kept: %d refused tick row(s) stay queued and fail no lease of this landing: %s"
            % (len(kept), "; ".join(kept))
        )
    if failing and refused is None:
        run.step("apply-ticks", done.returncode, "%d refused row(s) of this lease" % len(failing))
        return
    if failing:
        refused.extend(dict.fromkeys(writer for _l, _a, writer in failing))
        run.step(
            "apply-ticks",
            0,
            "%d refused row(s) of writer(s) %s; their leases are withheld, the rest go on"
            % (len(failing), " ".join(dict.fromkeys(a for _l, a, _w in failing))),
        )
        return
    run.step(
        "apply-ticks",
        0,
        "%d refused row(s) of other lease writers or standing judgements kept in the queue; none fails agent(s) %s"
        % (len(kept), " ".join(own[-12:] for own in agents) or "none"),
    )


def after_picks(live, me, *, emit=print, shard_check=SHARD_CHECK, agent="", refused=None) -> int:
    """Place new tests on a shard when the coverage gate names a lane, then apply the queued ticks for `me`.

    A lane the gate sends to another verb (a bucketed lane's `check-lane-budget.ts --rebalance`, quality-code's `gate-bind`) is a stop for the lead: it is named with the gate's own line. After a placement the gate runs again, so a red gate is never reported green because `shard:place` itself succeeded. `agent` is the landed lease's writer, or the writers of a batch's leases as a tuple, which `_apply_ticks` judges refused rows by; `refused`, a list a batch passes, collects the writers whose own refused rows withhold their lease (`_apply_ticks`).
    """
    run = Runner(emit)
    place_shards(live, run, shard_check)
    if me:
        _apply_ticks(live, me, agent, run, refused)
    return run.rc


def place_shards(live, run, shard_check=SHARD_CHECK):
    """The placement half of `after_picks`: run the coverage gate, place each lane it names with `shard:place`, run the gate again, and name a lane only the lead can place. One step line each on `run`."""
    emit = run.emit
    code, text = _coverage(live, shard_check)
    lanes = list(dict.fromkeys(SHARD_PLACE_RE.findall(text)))
    refused = [m.group(0).strip() for m in UNPLACEABLE_RE.finditer(text)]
    if not code:
        run.step("shard-coverage", 0)
    for lane in lanes:
        done = step_run(["npm", "run", "shard:place", "--", lane], live, "shard:place %s" % lane)
        if _timed_out(done):
            run.emit(done.stderr.strip().splitlines()[-1])
        run.step("shard:place %s" % lane, done.returncode)
    for line in dict.fromkeys(refused):
        found = REBALANCE_LANE_RE.search(line)
        lane = found.group(1) if found else "(see the gate line)"
        run.step("shard-coverage", code or 1, "lane %s is not placed by --run" % lane)
        emit("stop: coverage gate line for the lead: %s" % line)
    if code and lanes:
        again, _text = _coverage(live, shard_check)
        run.step("shard-coverage recheck", again, "still red after placing" if again else "")
    elif code and not refused:
        run.step("shard-coverage", code, "names no lane to place")


# ---------------------------------------------------------------- land <id> --all (PLAN-landing-all D1, D2)


# The detail of a red `judge` step: the judge could not run, could not read the accept results or a verb refused its write, so the step is red instead of reading as passed, and the line above it names which.
JUDGE_FAILED = "the box judge did not run to its end (its output above names why); the picks stay landed and the lease is kept"


class AllSteps(NamedTuple):
    """The steps of `land_all` that read the lease record and the worklist, supplied by `worktree_lease`.

    `judge(accepts)` -> (lines, rc) runs `worklist.py --box-judge <me> --lease <id> --accepts <file> --write` over the accept results of this landing (`run.accepts`), the step after `check` that stands where the direct tick of `land <id> --ticks --run` stood (PLAN-box-lease-binding D4): it never ticks by itself, the judge's `tick` verdict is what writes a tick, and an `unjudged` box is a line with rc 0 and the box left open; `review_commit()` -> (rc, text) runs `worklist.py --review-commit <me>`; `gc()` -> (rc, lines) runs `run_gc(write=True, only=<id>)`; `box_text(plan, sig)` -> the open box's text, or None; `close_items(landed shas)` -> (rc, lines) ticks the writer's open items citing the landed commits (operator ruling ASKED:2026-12-04T17:57Z), None for no such step.
    """

    judge: object
    review_commit: object
    gc: object
    box_text: object
    close_items: object = None


def land_lock_path(live) -> pathlib.Path:
    """`<git-common-dir>/rediacc-land.lock` of the checkout `live`, the file `worktree refresh` and the review hook read."""
    common = git(live, "rev-parse", "--git-common-dir").stdout.strip() or ".git"
    path = pathlib.Path(common)
    return (path if path.is_absolute() else pathlib.Path(live) / path) / LAND_LOCK


def _pid_alive(pid: int) -> bool:
    """True while `pid` can still be the land that wrote the lock: it answers `kill -0` and its command line is one of the verbs that take the land lock (land, sync or lease; `land_preflight.holder_argv`, via `land_preflight.land_holder_alive`, finding #e266e2b6)."""
    return land_preflight.land_holder_alive(pid)


def _land_seq(live) -> int:
    try:
        return int(
            (land_lock_path(live).with_name(LAND_SEQ)).read_text(encoding="utf-8").split()[0]
        )
    except (OSError, ValueError, IndexError):
        return 0


def _enter_queue(path, label):
    """This take's ticket under `LAND_TICKETS` beside the lock `path`, or None when it cannot be written (the take then queues without a place, as before tickets)."""
    folder = path.with_name(LAND_TICKETS)
    name = "%020d-%d-%d" % (time.time_ns(), os.getpid(), next(_TICKET_COUNT))
    try:
        folder.mkdir(exist_ok=True)
        scratch = folder / (".%s.tmp" % name)
        scratch.write_text("%d %s\n" % (os.getpid(), label), encoding="utf-8")
        os.replace(scratch, folder / name)
    except OSError:
        return None
    return folder / name


def _ahead_of(ticket):
    """`<pid> <label>` of the earliest live ticket queued before `ticket`, or "" when it is first. A ticket whose pid is gone or is no land is removed on the way; one that cannot be read is skipped, since a waiter that died mid-write must not hold the queue for ever."""
    if ticket is None:
        return ""
    for other in sorted(ticket.parent.iterdir()):
        if other.name >= ticket.name:
            return ""
        if other.name.startswith("."):
            continue
        try:
            words = other.read_text(encoding="utf-8").split()
        except (OSError, ValueError):
            continue
        if not words or not words[0].isdigit():
            continue
        if not _pid_alive(int(words[0])):
            other.unlink(missing_ok=True)
            continue
        return " ".join(words[:2])
    return ""


def take_land_lock(live, lease_id, wait=0.0, emit=None):
    """`(path, "")` once the lock holds this pid, or `(None, reason)` while another live land holds it or a live waiter is queued ahead. A lock whose pid is gone, a zombie or no land any more is taken over with a note; an unreadable one is held, since its holder cannot be shown gone.

    Takes are served in arrival order (worklist #6db4975c): each queues a ticket under `LAND_TICKETS` and takes the lock only once no earlier live ticket stands, so a holder that lets go and takes again (the drainer, batch after batch) queues behind the waiters it found. With `wait` seconds the land queues: it polls every `LAND_POLL` seconds until its turn, says so once through `emit`, and is refused when the wait runs out, except that the waiter next in line keeps its place while a live land holds the lock, up to `LAND_NEXT_WAIT` seconds in all, so its turn comes within the batch it found. Each take bumps `LAND_SEQ` while it holds the lock."""
    path = land_lock_path(live)
    began = time.monotonic()
    deadline = began + wait
    said = False
    stale = 0
    ticket = _enter_queue(path, lease_id)
    try:
        while True:
            ahead = _ahead_of(ticket)
            if ahead:
                holder = ahead
                why = "another land is queued ahead for %s (pid %s)" % (path, holder)
            else:
                try:
                    fd = os.open(str(path), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
                except FileExistsError:
                    try:
                        words = path.read_text(encoding="utf-8").split()
                    except (OSError, ValueError):
                        words = []
                    if words and words[0].isdigit() and not _pid_alive(int(words[0])) and stale < 2:
                        stale += 1
                        path.unlink(missing_ok=True)
                        if emit:
                            emit(
                                "note: %s named pid %s, which is gone or is no running land; the stale lock is taken over"
                                % (path, " ".join(words[:2]))
                            )
                        continue
                    holder = " ".join(words[:2]) or "an unreadable holder"
                    why = "another land holds %s (pid %s)" % (path, holder)
                else:
                    with os.fdopen(fd, "w", encoding="utf-8") as handle:
                        handle.write("%d %s\n" % (os.getpid(), lease_id))
                    seq = path.with_name(LAND_SEQ)
                    try:
                        seq.write_text("%d\n" % (_land_seq(live) + 1), encoding="utf-8")
                    except OSError as exc:
                        # An uncounted take would let a check over a checkout this land moved read as still (review 3a7b96b5.4), so the take is refused.
                        path.unlink(missing_ok=True)
                        return None, "the take of %s could not be counted in %s (%s)" % (
                            path,
                            seq,
                            exc,
                        )
                    return path, ""
            now = time.monotonic()
            # The waiter next in line outwaits the holder it found, bounded by `LAND_NEXT_WAIT`; a zero-wait take never queues.
            next_in_line = wait > 0 and not ahead and now < began + max(wait, LAND_NEXT_WAIT)
            if now < deadline or next_in_line:
                if emit and not said:
                    emit("waiting: %s; queued for up to %d s" % (why, wait))
                    said = True
                stale = 0
                LOCK_SLEEP(LAND_POLL)
                continue
            after = " after %d s in the queue" % wait if said else ""
            return None, "%s%s" % (why, after)
    finally:
        if ticket is not None:
            ticket.unlink(missing_ok=True)


# A COMMIT IN THE LIVE CHECKOUT BETWEEN A LAND'S FIRST PICK AND ITS VERDICT VOIDS THE VERDICT (worklist #5790580c, 2026-12-21: three main-checkout commits landed while a direct land, a `land --batch` and a queue batch in `step gates` ran, and each batch read every lease UNJUDGED and withheld its ticks, after-picks and gc). The land lock alone does not say a landing is in that window, so the land writes `<git-common-dir>/rediacc-land-gates.json` from its first pick until its verdict, and the commit-policy pre-commit hook (`githooks.land_gates_commit_refusal`) refuses a commit in that checkout while the pid it names is alive. The land's own commits run below that pid and pass. Fields: `pid`, `start` (its /proc start ticks, 0 when unknown, so a reused pid reads stale), `live` (the checkout's realpath), `label`, `ids`, `log` (the file this process's stdout goes to, the queue entry's log for a queue batch, "" for a terminal) and `started_at`. Written whole through a rename; removed on every exit path by the landing's `finally`.
GATES_MARKER = "rediacc-land-gates.json"


def _stdout_log() -> str:
    """The file this process's stdout is written to (a queue batch's `<n>.log`), "" for a terminal, a pipe or no /proc."""
    try:
        target = os.readlink("/proc/self/fd/1")
    except OSError:
        return ""
    return target if os.path.isfile(target) else ""


def enter_gates(live, label, pid=None) -> pathlib.Path:
    """Write the gates marker for the landing `label` of the checkout `live` and return its path. Raises OSError when it cannot be written."""
    pid = os.getpid() if pid is None else pid
    path = land_lock_path(live).with_name(GATES_MARKER)
    record = {
        "pid": pid,
        "start": land_phase.start_ticks(pid),
        "live": os.path.realpath(str(live)),
        "label": label,
        "ids": land_phase.lease_ids(label),
        "log": _stdout_log(),
        "started_at": _utc_now(),
    }
    scratch = path.with_name("rediacc-land-gates-%d.tmp" % pid)
    scratch.write_text(json.dumps(record, sort_keys=True) + "\n", encoding="utf-8")
    os.replace(scratch, path)
    return path


def leave_gates(path, pid=None) -> None:
    """Remove the gates marker at `path` while it still names `pid` (default this process), so a land never removes another land's marker. None and an absent or unreadable file are fine."""
    if path is None:
        return
    pid = os.getpid() if pid is None else pid
    try:
        owner = json.loads(pathlib.Path(path).read_text(encoding="utf-8")).get("pid")
    except (OSError, ValueError, AttributeError):
        return
    if owner == pid:
        with contextlib.suppress(OSError):
            pathlib.Path(path).unlink()


class LandLock:
    """This land's hold on the land lock, taken once before the base run and held through the picks, generate, the check and the tail (worklist a43284ad); `take` while held is a no-op. `release` removes the file only while this object holds it, so it never removes another land's lock."""

    def __init__(self, live, label, emit):
        self.live, self.label, self.emit = live, label, emit
        self.path = None
        self.marker = None
        self.gates = None

    def begin_gates(self):
        """Write the gates marker (`GATES_MARKER`) as the first pick starts; idempotent while it stands. A marker that cannot be written is named, and the landing goes on without it."""
        if self.gates is not None:
            return
        try:
            self.gates = enter_gates(self.live, self.label)
        except OSError as exc:
            self.emit(
                "note: the gates marker could not be written (%s), so a commit in this checkout is not held off until the verdict"
                % exc
            )

    def end_gates(self):
        """Remove the gates marker at the verdict and on every exit path; a no-op without one."""
        path, self.gates = self.gates, None
        leave_gates(path)

    def begin_check(self):
        """Write this land's check-phase marker (`land_phase`), which `worktree refresh` and the review hook read beside the lock. Called with the lock held, before the check runs. Idempotent while the marker stands. A marker that cannot be written is named, and the check runs without it."""
        if self.marker is not None:
            return
        try:
            self.marker = land_phase.enter_check(self.live, self.label)
        except OSError as exc:
            self.emit(
                "note: the check-phase marker could not be written (%s), so a refresh or a review cannot see this check running"
                % exc
            )

    def end_check(self):
        """Remove the marker; a no-op without one. Called after the check and on every exit path of a landing."""
        marker, self.marker = self.marker, None
        land_phase.leave_check(marker)

    def take(self, wait) -> str:
        """ "" once held, else the reason."""
        self.end_check()
        if self.path is not None:
            return ""
        self.path, why = take_land_lock(self.live, self.label, wait, self.emit)
        return why

    def release(self):
        if self.path is not None:
            self.path.unlink(missing_ok=True)
            self.path = None

    def mark(self):
        """What a check compares to learn whether another land wrote meanwhile: the take count and the checkout's HEAD."""
        return _land_seq(self.live), git(self.live, "rev-parse", "HEAD").stdout.strip()


def locked_check(lock, run, command, base=None):
    """Run one check command with the land lock held (worklist a43284ad), so no other land writes into the tree it judges. Green is final: the tree it judged holds this land's commits. A red read while the checkout moved anyway (HEAD or the take count moved: a hand commit, a writer that takes no land lock) is not trusted, and the command runs once more. A red of that rerun over a checkout moved again is void: its reds judge a tree this land does not own, so they are not printed as this land's new reds, the verdict line says void, and the land stops unjudged with its picks landed (fail-closed, nothing ticked). A timeout is never run again.

    With `base` (a `Base` or a `LazyBase`, for a narrow command already carrying `--json`), each verdict is judged against it (`judge`): a red whose every red gate was red before the picks reads green and so runs nothing more, a red with a gate new against the base runs once more and is judged against the base again, and the lists of the verdict that stands are printed."""
    lock.begin_check()
    try:
        mark = lock.mark()
        done, said = _judged(lock.live, command, base)
        if done.returncode == 0 or _timed_out(done) or lock.mark() == mark:
            _say(run, said)
            return done
        run.emit(
            "note: the checkout moved (HEAD %s to %s) while `%s` ran red (rc %d), so that verdict is void and it runs again"
            % (mark[1][:12], lock.mark()[1][:12], command, done.returncode)
        )
        mark = lock.mark()
        done, said = _judged(lock.live, command, base)
        if done.returncode and not _timed_out(done) and lock.mark() != mark:
            run.emit(
                "check: void: the checkout moved again (HEAD %s to %s) during the rerun of `%s`, so its red (rc %d) judges a tree this land does not own and is not read as this land's; the land stops unjudged"
                % (mark[1][:12], lock.mark()[1][:12], command, done.returncode)
            )
            return done
        _say(run, said)
        return done
    finally:
        lock.end_check()


# ---------------------------------------------------------------- the base verdict (finding #1c5d620b)
#
# The narrow run was red on the base already (i18n hashes, docs-proofs, shard coverage, ...), so every land stopped at its check with the picks landed and nothing ticked. The narrow command now runs once over the pre-pick tree and once after the picks, both with `--json` (scripts/ci-runner/report.ts prints `{..., "gates": [{"id", "status"}, ...]}` last on stdout), and only a gate red after the picks that was green or absent before is a red of this land.

# The statuses that make a runner exit 1 (report.ts: `failed.length > 0 || skipped.length > 0`); `blocked` is no verdict and does not.
RED_STATUSES = ("fail", "skipped")


class Base(NamedTuple):
    """The gates red over the pre-pick tree; `reds` None when no per-gate verdict could be read, which counts every red after the picks as new."""

    reds: frozenset | None
    why: str = ""


def json_command(narrow, paths=None):
    """The narrow command with `--json`, ahead of any `--paths` (variadic: it takes every argument after it)."""
    # A command that already carries `--paths` (a landing's lease-scoped narrow, LS9) takes `--json` ahead of it, since `--paths` swallows every later argument.
    head, sep, rest = narrow.partition(" --paths ")
    command = "%s --json%s%s" % (head, sep, rest)
    if paths is not None:
        command += " --paths %s" % " ".join(shlex.quote(p) for p in paths)
    return command


def _turn(live, commands):
    """`commands.turn` in a checkout that carries the queue it calls (core_lease.py), "" in one that does not (a test's own small repository), whose runner then starts at once."""
    return commands.turn if (pathlib.Path(live) / CORE_LEASE_REL).is_file() else ""


def landing_narrow(live, narrow, gates, emit, paths=None):
    """The narrow command a single-lease landing runs: `narrow`'s own set (`<narrow> --print --json`, or `<narrow> --touched --print --json --paths <lease files>` when `paths` names the lease's files; its `ids`) less the network and clock gates a landing never runs (`Gates.landing`, the filter the batch's `Gates.selects` applies), as `<gates.turn><gates.only> --only <ids>`; None when nothing is left, which the caller reads as nothing to run. `gates` None returns `narrow` unchanged (a test's stand-in). A set that cannot be read is named and `narrow` runs uncut by the landing filter, over the lease's own paths when `paths` names them (the scope the lease's changes reach), so a selection failure runs more of the lease's gates, never fewer."""
    # `paths`: the lease's own changed paths (`_lease_paths`). Without them `--narrow` reads every commit since the last ci:quick receipt plus that receipt's fails (scripts/ci-runner/run.ts), so landing a two-file lease on 2026-12-19 selected 374 gates and ran them over the base and again after the picks; `--touched --paths` selects from the lease alone, as the queue's batches already do (PLAN-land-queue-speed.md LS9). `--paths` is variadic, so it stays last.
    scope = " --paths " + " ".join(shlex.quote(p) for p in paths) if paths else ""
    head = narrow + (" --touched" if paths else "")
    if gates is None:
        return head + scope
    done = _bash(live, head + " --print --json" + scope, timeout=SELECT_TIMEOUT)
    ids = _select_ids(done.stdout) if done.returncode == 0 else None
    if ids is None:
        excerpt = (done.stderr or done.stdout).strip()[-TAIL:]
        emit(
            "note: `%s --print --json` exited %d and named no set, so the narrow run is not cut to the landing gates: %s"
            % (head, done.returncode, excerpt)
        )
        # Still over the lease's own paths (review bc63d27b.1): the bare narrow would fall back to every commit since the last receipt.
        return _turn(live, gates) + head + scope
    kept = Gates(live, gates, emit).landing(ids)
    dropped = [gate for gate in ids if gate not in kept]
    emit(
        "check: the narrow set names %d gate(s); a landing skips %d network or clock gate(s): %s"
        % (len(ids), len(dropped), _names(dropped))
    )
    if not kept:
        return None
    return "%s%s --only %s" % (_turn(live, gates), gates.only, ",".join(kept))


def gate_verdicts(text):
    """`{gate id: status}` from the runner's `--json` report, the last top-level `{` line of `text` to the end; None when no report can be read."""
    lines = (text or "").splitlines()
    decoder = json.JSONDecoder()
    for i in range(len(lines) - 1, -1, -1):
        if lines[i] != "{":
            continue
        try:
            doc, _end = decoder.raw_decode("\n".join(lines[i:]))
        except ValueError:
            continue
        gates = doc.get("gates") if isinstance(doc, dict) else None
        if not isinstance(gates, list):
            return None
        return {
            g["id"]: g["status"]
            for g in gates
            if isinstance(g, dict)
            and isinstance(g.get("id"), str)
            and isinstance(g.get("status"), str)
        }
    return None


def _reds(verdicts):
    return sorted(g for g, status in verdicts.items() if status in RED_STATUSES)


def _names(ids):
    return ", ".join(ids) if ids else "none"


def judge(done, base):
    """`(verdict, lines)`: `done` judged against `base`. Green, a timeout, or no base stand as they are. A red stands unless its report names at least one red gate and every one of them was red before the picks, in which case the verdict reads rc 0; a red whose report cannot be read, or names no red gate, stands (fail closed). The verdict is per gate id: a violation the picks add inside a gate that was already red is not seen (the report carries no per-finding list to compare), which is the price of not stopping every land on a red base."""
    if base is None or done.returncode == 0 or _timed_out(done):
        return done, []
    verdicts = gate_verdicts(done.stdout)
    if verdicts is None:
        return done, [
            "check: no per-gate verdict could be read from the run's --json report, so its red stands"
        ]
    after = _reds(verdicts)
    if not after:
        return done, [
            "check: the run exited %d and its report names no red gate, so its red stands"
            % done.returncode
        ]
    new = [g for g in after if base.reds is None or g not in base.reds]
    lines = [
        "check: red before the picks (%s): %s"
        % (
            "no verdict" if base.reds is None else len(base.reds),
            _names(sorted(base.reds or ())),
        ),
        "check: red after the picks (%d): %s" % (len(after), _names(after)),
        "check: new red after the picks (%d): %s" % (len(new), _names(new)),
    ]
    if new:
        return done, lines
    lines.append("check: every red after the picks was red before them, so the check reads green")
    return subprocess.CompletedProcess(done.args, 0, done.stdout, done.stderr), lines


class LazyBase:
    """The base of a single-lease landing read after the picks (QS1 of PLAN-land-queue-speed-2.md, for `land <id> --all` as `_lazy_base` is for a batch): no gate runs before the picks, and a red after them is read at `at`, the pre-pick HEAD, in a copy pinned there (`_lazy_base`, the land lock held, never the checkout, which holds the picks), only for the gates that are red. A gate red there too counts as red before the picks; a gate green there stays new, and so does one the copy could not read, so a copy that cannot be set up never excuses a red.
    A gate's reading holds for the whole landing (the commit it reads is fixed), so the rerun `locked_check` makes over a moved checkout reads no gate twice. `Base.reds` of the verdict `base_for` returns names only the red gates that were read."""

    def __init__(self, live, commands, at, emit):
        self.live, self.at, self.emit = live, at, emit
        self.gates = Gates(live, commands, emit)
        self.read: set = set()
        self.red: set = set()

    def base_for(self, done):
        """The `Base` `judge` reads `done` against: None for a green or timed-out run (nothing to read), a `Base` with the reds read so far otherwise; a report that cannot be read, or names no red gate, reads no gate (`judge` then names why the red stands)."""
        if done.returncode == 0 or _timed_out(done):
            return None
        verdicts = gate_verdicts(done.stdout)
        after = _reds(verdicts) if verdicts is not None else []
        asked = [g for g in after if g not in self.read]
        if asked:
            cycle = land_delta.Cycle(new_red=tuple(asked))
            read = BaseRead(land_delta.Base(), set(), lazy=frozenset(asked), at=self.at)
            cycle, _base, _kept, unread = _lazy_base(
                self.gates, read, cycle, land_delta.Base(), self.emit
            )
            self.read |= set(asked) - set(unread)
            self.red |= set(cycle.known_red)
            _note_dirty_reds(
                self.gates, self.live, [g for g in after if g not in self.red], self.emit
            )
        return Base(frozenset(self.red))


def _judged(live, command, base):
    done = _bash(live, command)
    if isinstance(base, LazyBase):
        base = base.base_for(done)
    return judge(done, base)


def _say(run, lines):
    for line in lines:
        run.emit(line)


def base_verdict(lock, run, command):
    """Run `command` (a narrow command carrying `--json`) over the pre-pick tree with the land lock held (worklist a43284ad). Returns `(base, refusal)`: refusal is the reason the lock is not held (nothing has landed yet, so the land is refused). The base is read only when HEAD and the take count stayed put. One `step base rc=0 <s>s` line closes it, so the picks step's seconds are the picks' own (worklist a43284ad: a 2-second pick printed `step picks rc=0 3307s`, the base run and the wait to take the lock back)."""
    why = lock.take(LAND_WAIT)
    if why:
        return None, why
    seq, head = lock.mark()
    done = _bash(lock.live, command)
    if lock.mark() != (seq, head):
        base = Base(None, "the checkout moved while the base ran")
    elif _timed_out(done):
        base = Base(None, "the base run timed out")
    else:
        verdicts = gate_verdicts(done.stdout)
        if verdicts is None:
            base = Base(None, "its --json report could not be read (rc %d)" % done.returncode)
        else:
            base = Base(frozenset(_reds(verdicts)))
    if base.reds is None:
        run.emit(
            "base: no per-gate verdict before the picks: %s; every red after them counts as new"
            % base.why
        )
    else:
        run.emit(
            "base: %d gate(s) red before the picks: %s"
            % (len(base.reds), _names(sorted(base.reds)))
        )
    # The base is a reading, never a stop: its line is rc=0 and names the run's own exit, so a red, killed or timed-out base shows here.
    run.step("base", 0, "(the base run exited %d)" % done.returncode)
    return base, ""


def _quiet(_line):
    return None


def _in_progress(dirs):
    """The checkouts with a cherry-pick, a sequencer, a merge or a rebase in progress."""
    found = []
    for d in dirs:
        names = ("sequencer", "MERGE_HEAD", "rebase-merge", "rebase-apply")
        held = [
            n
            for n in names
            if (pathlib.Path(d) / git(d, "rev-parse", "--git-path", n).stdout.strip()).exists()
        ]
        if _picking(d) or held:
            found.append(str(d))
    return found


def _status_paths(live, unstaged=False):
    """The paths `git status` lists in `live`, untracked ones included; with `unstaged`, only those whose work-tree bytes differ from the index (an unstaged edit, an untracked or unmerged path), so a path the pick in progress staged is left out. Raises RuntimeError naming git's reason when the status cannot be read, since an empty list would read as a clean tree."""
    done = git_bounded.run(
        ["git", "status", "--porcelain=v1", "-z", "--untracked-files=all"],
        cwd=str(live),
        capture_output=True,
        text=True,
    )
    if done.returncode != 0:
        raise RuntimeError(
            "git status in %s failed: %s"
            % (live, git_bounded.stderr_text(done)[-TAIL:] or "rc %d" % done.returncode)
        )
    out = done.stdout
    found, fields = [], out.split("\0")
    i = 0
    while i < len(fields):
        entry = fields[i]
        if len(entry) > 3:
            if not unstaged or entry[1:2] != " ":
                found.append(entry[3:])
            if entry[:1] in "RC":
                i += 1
        i += 1
    return found


def _dirty_digests(live):
    """`{path: sha256 of its bytes}` of every path `git status` lists, so a tick write to a file already dirty is still seen."""
    found = {}
    for rel in _status_paths(live):
        try:
            found[rel] = hashlib.sha256((pathlib.Path(live) / rel).read_bytes()).hexdigest()
        except OSError:
            found[rel] = ""
    return found


def _stop_group(proc):
    for sig, grace in ((signal.SIGTERM, 10), (signal.SIGKILL, None)):
        with contextlib.suppress(OSError):
            os.killpg(proc.pid, sig)
        try:
            return proc.communicate(timeout=grace)
        except subprocess.TimeoutExpired:
            continue
    return "", ""


def _bash(live, command, timeout=None):
    """Run one check command in its own process group. Past `timeout` seconds (default `CHECK_TIMEOUT`, 0 for none) the whole group is stopped and the result is rc 124 with a line that says no verdict was reached."""
    limit = CHECK_TIMEOUT if timeout is None else timeout
    argv = ["bash", "-c", command]
    proc = subprocess.Popen(
        argv,
        cwd=str(live),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        start_new_session=True,
    )
    try:
        out, err = proc.communicate(timeout=limit or None)
    except subprocess.TimeoutExpired:
        out, _err = _stop_group(proc)
        why = (
            "timed out after %d s and was stopped: no verdict (REDIACC_LAND_CHECK_TIMEOUT sets the limit)"
            % limit
        )
        done: Any = subprocess.CompletedProcess(argv, TIMED_OUT, out or "", why)
        done.timed_out = True
        return done
    except BaseException:
        _stop_group(proc)
        raise
    return subprocess.CompletedProcess(argv, proc.returncode, out, err)


def step_run(argv, cwd, step, *, timeout=None, capture=True):
    """One process of an after-accepts tail step, in its own process group with stdin closed, bounded by `timeout` seconds (default `STEP_TIMEOUT`, 0 for none). Past the bound the whole group is stopped and the result is rc 124 with stderr naming the step and the bound; a signal or an exception that ends the land meanwhile stops the group too, so no grandchild (a git hook, a lock waiter) outlives the land. `capture` False leaves stdout and stderr on the land's own, and the bound's line then goes to stderr (item #12c0af81)."""
    limit = STEP_TIMEOUT if timeout is None else timeout
    pipe = subprocess.PIPE if capture else None
    proc = subprocess.Popen(
        [str(a) for a in argv],
        cwd=str(cwd),
        stdin=subprocess.DEVNULL,
        stdout=pipe,
        stderr=pipe,
        text=True,
        start_new_session=True,
    )
    try:
        out, err = proc.communicate(timeout=limit or None)
    except subprocess.TimeoutExpired:
        out, err = _stop_group(proc)
        why = (
            "step %s timed out after %d s and its process group was stopped: no result (REDIACC_LAND_STEP_TIMEOUT sets the limit)"
            % (step, limit)
        )
        if not capture:
            print(why, file=sys.stderr, flush=True)
        done: Any = subprocess.CompletedProcess(
            argv, TIMED_OUT, out or "", ((err or "") + "\n" + why).lstrip("\n")
        )
        done.timed_out = True
        return done
    except BaseException:
        _stop_group(proc)
        raise
    return subprocess.CompletedProcess(argv, proc.returncode, out, err)


def _timed_out(done) -> bool:
    """Whether `_bash` stopped the command at its limit. A command that exits 124 on its own is a red, not a timeout (review 3a7b96b5.3)."""
    return bool(getattr(done, "timed_out", False))


# A gate run whose report file holds no `gate` row this many seconds after it started is stopped and named stalled (0 disables the watchdog). Batch 2875 (2026-12-21) ran 129 gates for the whole 5400 s check bound and settled none of them, so 90 minutes went to a run that had stalled at its start. A run that settles even one gate is never cut by this bound, however slowly the rest follow.
GATE_STALL = _env_seconds("REDIACC_LAND_GATE_STALL", 600.0)
GATE_STALL_POLL = 2.0
# The bound is per run: never under GATE_STALL, and never under GATE_STALL_FACTOR times the longest expected duration of a gate the run selects, so a run of slow gates alone (`check:ci-account-server`, 400 to 2000 s on this host) is never cut before its first gate could settle. The expected duration is the larger of a gate's ewma and its largest recent wall in the runner's own measurement file (`GATE_DURATIONS_REL`, milliseconds, the numbers scripts/ci-runner/gate-timeout.ts derives its kill timer from); a gate measured nowhere that the lock declares `slow` counts its `budgetS`, or GATE_STALL_UNMEASURED_SLOW when it declares none (gate-timeout.ts GATE_TIMEOUT_UNMEASURED_SLOW_MS). An unmeasured gate not declared slow adds nothing.
GATE_STALL_FACTOR = 1.5
# Once the runner has printed its `core lease:` line, a `ci-runner: pid` line or a gate's `started at` line must follow within this many seconds (0 disables the check), else the run is stopped as stalled at its start and the usual single rerun applies. Batches 2875 and 2910 (2026-12-21) printed the lease line, then spun one thread with no gate started until the slow-gate stall bound fired at 3466 s; the rerun then ran all 60 gates in 626 s. The runner's selftest before the lease line never counts against this bound.
GATE_START = _env_seconds("REDIACC_LAND_GATE_START", 180.0)
GATE_LEASE_MARK = "core lease:"
GATE_START_MARKS = (re.compile(r"ci-runner: pid \d"), re.compile(r"^\s*\.\.\s+\S+\s+started at "))
GATE_STALL_UNMEASURED_SLOW = 1800.0
GATE_DURATIONS_REL = pathlib.PurePath(".ci", "cache", "gate-durations.json")
# The runner's stdout and stderr of each gate run are copied to `<git-common-dir>/rediacc-land-queue/gates.<stamp>.<pid>.<n>.log`, so a stall or a run that left no report can be read after the fact; the newest `GATES_LOG_KEEP` are kept.
GATES_LOG_DIR = "rediacc-land-queue"
GATES_LOG_KEEP = 40
_GATES_LOG_COUNT = iter(range(1 << 62))


def _report_has_gate_row(path) -> bool:
    """Whether the incremental report at `path` already holds one `gate` row (scripts/ci-runner/report.ts `openReportFile`)."""
    try:
        text = pathlib.Path(path).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return False
    for line in text.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict) and row.get("t") == "gate":
            return True
    return False


def _expected_seconds(row):
    """The longest wall a `gate-durations.json` row expects, in seconds (the larger of `ewma` and the largest of `recent`, both milliseconds); None when the row holds neither."""
    if not isinstance(row, dict):
        return None
    walls = [row.get("ewma"), *(row.get("recent") or ())]
    found = [w for w in walls if isinstance(w, (int, float)) and not isinstance(w, bool) and w > 0]
    return max(found) / 1000.0 if found else None


def stall_bound(live, ids, lock_rel="", base=None):
    """The stall bound of one gate run of `ids` in the checkout `live`: `max(base, GATE_STALL_FACTOR x the longest expected duration among ids)`, `base` defaulting to `GATE_STALL` (0 keeps the watchdog off). The durations come from `GATE_DURATIONS_REL`, a slow gate's declaration from the lock at `lock_rel` ("" reads none); a file that cannot be read gives nothing, so the bound falls back to `base` for the gates it would have named."""
    floor = GATE_STALL if base is None else base
    if not floor:
        return floor
    try:
        doc = json.loads((pathlib.Path(live) / GATE_DURATIONS_REL).read_text(encoding="utf-8"))
        measured = doc.get("gates", doc) if isinstance(doc, dict) else {}
    except (OSError, ValueError):
        measured = {}
    slow: dict = {}
    if lock_rel:
        try:
            rows = json.loads((pathlib.Path(live) / lock_rel).read_text(encoding="utf-8"))
            slow = {
                r["id"]: r.get("budgetS")
                for r in rows
                if isinstance(r, dict) and isinstance(r.get("id"), str) and r.get("slow")
            }
        except (OSError, ValueError, TypeError):
            slow = {}
    longest = 0.0
    for gate in ids:
        seconds = _expected_seconds(measured.get(gate) if isinstance(measured, dict) else None)
        if seconds is None and gate in slow:
            budget = slow[gate]
            seconds = (
                float(budget)
                if isinstance(budget, (int, float)) and not isinstance(budget, bool) and budget > 0
                else GATE_STALL_UNMEASURED_SLOW
            )
        longest = max(longest, seconds or 0.0)
    return max(floor, GATE_STALL_FACTOR * longest)


def gates_log_path(live) -> pathlib.Path:
    """A fresh `gates.<UTC stamp>.<pid>.<n>.log` under the queue's log dir, after the oldest past `GATES_LOG_KEEP` are removed."""
    folder = land_lock_path(live).with_name(GATES_LOG_DIR)
    with contextlib.suppress(OSError):
        folder.mkdir(parents=True, exist_ok=True)
        old = sorted(folder.glob("gates.*.log"))
        for stale in old[: max(0, len(old) - GATES_LOG_KEEP + 1)]:
            with contextlib.suppress(OSError):
                stale.unlink()
    stamp = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
    return folder / ("gates.%s.%d.%d.log" % (stamp, os.getpid(), next(_GATES_LOG_COUNT)))


def _stop_watched(proc):
    """Stop `proc`'s whole process group: SIGTERM, ten seconds, then SIGKILL."""
    for sig in (signal.SIGTERM, signal.SIGKILL):
        with contextlib.suppress(OSError):
            os.killpg(proc.pid, sig)
        try:
            proc.wait(timeout=10)
            return
        except subprocess.TimeoutExpired:
            continue


def _append_log(log_path, text):
    """Append `text` to `log_path` (None writes nothing); a log that cannot be written never stops the run."""
    if log_path is None:
        return
    with contextlib.suppress(OSError), open(log_path, "a", encoding="utf-8") as handle:
        handle.write(text)


class _StartMarks:
    """What the output pump has seen of a gate run's start: the monotonic time of the first `core lease:` line (None before it), whether a `ci-runner: pid` or `started at` line came after it, and the time the run stood in the full-run queue (core_lease.py `full-run`)."""

    def __init__(self):
        self.lease_at = None
        self.started = False
        # (seconds of the waits that ended, when the present wait began or None), one tuple so the watching thread never reads half an update.
        self._queue: tuple[float, float | None] = (0.0, None)

    def queued(self) -> float:
        """Seconds spent waiting for the full-run turn so far: no gate can settle in them, so no bound of the run counts them."""
        ended, since = self._queue
        return ended + (time.monotonic() - since if since is not None else 0.0)

    def see(self, line):
        if core_lease.FULL_RUN_WAITING in line:
            if self._queue[1] is None:
                self._queue = (self._queue[0], time.monotonic())
            return
        if core_lease.FULL_RUN_TURN in line:
            self._queue = (self.queued(), None)
            return
        if self.started:
            return
        if self.lease_at is None:
            if GATE_LEASE_MARK in line:
                self.lease_at = time.monotonic()
            return
        if any(mark.search(line) for mark in GATE_START_MARKS):
            self.started = True

    def overdue(self, bound) -> bool:
        """Whether the lease line is more than `bound` seconds old with no start line after it (a `bound` of 0 never is)."""
        return bool(
            bound
            and not self.started
            and self.lease_at is not None
            and time.monotonic() - self.lease_at >= bound
        )


def _watch(proc, report, limit, bound, marks=None, start_bound=0.0):
    """Wait for `proc`; "timed_out" past `limit` seconds, "stalled" past `bound` seconds while `report` holds no `gate` row, "stalled_start" when `marks` saw the `core lease:` line more than `start_bound` seconds ago and no start line after it (the group is stopped in all three cases), "" when it ended by itself. The time `marks` saw the run wait in the full-run queue counts against no bound."""
    began = time.monotonic()
    bounds = [b for b in (bound, start_bound if marks is not None else 0) if b]
    poll = min(GATE_STALL_POLL, max(min(bounds) / 5, 0.05)) if bounds else GATE_STALL_POLL
    settled = False
    while True:
        try:
            proc.wait(timeout=poll)
            return ""
        except subprocess.TimeoutExpired:
            pass
        spent = time.monotonic() - began - (marks.queued() if marks is not None else 0.0)
        ended = ""
        if limit and spent >= limit:
            ended = "timed_out"
        elif marks is not None and marks.overdue(start_bound):
            ended = "stalled_start"
        elif bound and not settled:
            settled = _report_has_gate_row(report)
            if not settled and spent >= bound:
                ended = "stalled"
        if ended:
            _stop_watched(proc)
            return ended


def _gate_bash(live, command, report, log_path, stall=None, timeout=None, start=None):
    """`_bash` for a gate run, with a stall watchdog and a copy of the output. The run is bounded by `timeout` (default `CHECK_TIMEOUT`) as `_bash` bounds it; while `report` holds no `gate` row, past `stall` seconds (default `GATE_STALL`, 0 for none) the whole group is stopped and the result is rc 124 with `stalled` set; and once the output shows the `core lease:` line, past `start` seconds (default `GATE_START`, 0 for none) with no `ci-runner: pid` or `started at` line after it, the same happens with `stalled_start` set too. Stdout and stderr are kept for the caller and appended, as they arrive, to `log_path` (None for no copy)."""
    limit = CHECK_TIMEOUT if timeout is None else timeout
    bound = GATE_STALL if stall is None else stall
    start_bound = GATE_START if start is None else start
    marks = _StartMarks()
    argv = ["bash", "-c", command]
    kept: dict = {"out": [], "err": []}
    guard = threading.Lock()
    _append_log(
        log_path, "== %s %s\n" % (time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), command)
    )
    proc = subprocess.Popen(
        argv,
        cwd=str(live),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        errors="replace",
        start_new_session=True,
    )

    def pump(stream, key):
        for line in stream:
            kept[key].append(line)
            marks.see(line)
            with guard:
                _append_log(log_path, ("" if key == "out" else "[err] ") + line)

    readers = [
        threading.Thread(target=pump, args=(proc.stdout, "out"), daemon=True),
        threading.Thread(target=pump, args=(proc.stderr, "err"), daemon=True),
    ]
    for reader in readers:
        reader.start()
    try:
        ended = _watch(proc, report, limit, bound, marks, start_bound)
    except BaseException:
        _stop_watched(proc)
        raise
    finally:
        for reader in readers:
            reader.join(timeout=10)
        for stream in (proc.stdout, proc.stderr):
            with contextlib.suppress(OSError, ValueError):
                if stream is not None:
                    stream.close()
    if ended:
        with guard:
            _append_log(log_path, "== stopped: %s\n" % ended)
    out, err = "".join(kept["out"]), "".join(kept["err"])
    if ended == "timed_out":
        why = (
            "timed out after %d s and was stopped: no verdict (REDIACC_LAND_CHECK_TIMEOUT sets the limit)"
            % limit
        )
        done: Any = subprocess.CompletedProcess(argv, TIMED_OUT, out, why)
        done.timed_out = True
        return done
    if ended in ("stalled", "stalled_start"):
        done = subprocess.CompletedProcess(argv, TIMED_OUT, out, err)
        done.stalled = True
        done.stalled_start = ended == "stalled_start"
        return done
    return subprocess.CompletedProcess(argv, proc.returncode, out, err)


def _registry(live):
    try:
        return json.loads((pathlib.Path(live) / REGISTRY_REL).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"artifacts": []}


def _matches(globs, path):
    return any(lr.glob_match(g, path) for g in globs)


def _own_outputs(artifacts, paths):
    """The `paths` that are an output of one of `artifacts` and an input of that same artifact: a file its generator rewrites and reads back, as `agent/plans/QUEUE.md` is under `plan-renders`. Uncommitted, such a path is no half-edited input: routine verbs regenerate it in the checkout, and the generate step rewrites it and commits it (finding #7acd0fb1)."""
    return [
        p
        for p in dict.fromkeys(paths)
        if any(
            _matches(a.get("outputs", []), p)
            and _matches(a.get("inputs", []), p)
            and not _matches(a.get("inputs_exclude", []), p)
            for a in artifacts
        )
    ]


def _recovery_line(plan, ctx, chosen, held):
    """What finishes a batch whose generate step stopped on a dirty input after the picks landed. No verb re-runs the generate or the check step (a second `land` finds every pick superseded and its diff empty), so the line names the commands: the generators, the accept commands, then the two verbs that do exist."""
    gens = []
    for artifact in chosen:
        argv = ctx.gen_cmd if artifact["id"] in GEN_DOCS_KEYS else ctx.generator(artifact["id"])
        text = " ".join(argv) if argv else "(no generator runs for %s)" % artifact["id"]
        if text not in gens:
            gens.append(text)
    ids = plan.lease_id.split()
    ids = ids[1:] if ids[0] == "batch" else ids
    return (
        "recover: once %s is committed or put back by whoever edits it, run `%s` in the checkout and commit the moved outputs; "
        "then run each served box's Accept command (or `npm run ci -- --narrow`), then for each lease (%s): "
        "`./run.sh worktree land <id> --all --me <me>` and `./run.sh worktree gc --id <id> --write`"
        % (" ".join(held), "`, `".join(gens), " ".join(ids))
    )


def _staged_paths(live):
    """The paths staged in `live`'s index; raises RuntimeError naming git's reason when the index cannot be read."""
    done = git(live, "diff", "--cached", "--name-only", "--no-renames", "-z")
    if done.returncode:
        raise RuntimeError(
            "git diff --cached in %s failed: %s"
            % (live, (done.stderr or done.stdout).strip()[-TAIL:])
        )
    return {p for p in done.stdout.split("\0") if p}


def _commit_outputs(live, run, step, paths, body, gen_cmd, gen_ran=False):
    """Commit `paths` by path in one commit with the message `body` (a list of lines); returns the committed paths ([] with no commit when `paths` is empty and gen-docs moved nothing), or None after a `step <step> rc=<n>` line naming the failure.

    Before the commit, in a checkout that holds gen-docs' entry (`GEN_ENTRY_REL`) and unless gen-docs was the last generator to run (`gen_ran`), `gen_cmd` runs and every path it moves rides the same commit, with a body line naming them: the commit-policy hook refuses a commit that stages a region's input (a workflow step `gate-bind` wrote) while the region stays stale (item #7e880f59, entries 355 and 391). A failed gen-docs is its own step line, `gen-docs before <step>`.

    A refused add or commit unstages exactly the paths this call staged (those not staged before it), keeps their working-tree content, and says so in an `unstaged:` line, so the next batch does not refuse on "staged changes" (entries 360 and 397); a failed unstage is named in a `stop:` line."""
    paths = list(dict.fromkeys(paths))
    if not gen_ran and (pathlib.Path(live) / GEN_ENTRY_REL).is_file():
        name = "gen-docs before %s" % step
        try:
            before = set(_status_paths(live))
            done = subprocess.run(
                list(gen_cmd), cwd=str(live), capture_output=True, text=True, check=False
            )
            tail = (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""
            if run.step(name, done.returncode, tail):
                return None
            extra = [p for p in _status_paths(live) if p not in before and p not in paths]
        except (OSError, RuntimeError) as exc:
            run.step(name, 1, str(exc))
            return None
        if extra:
            paths += extra
            line = "gen-docs ran before the commit and moved %s, which ride along." % ", ".join(
                extra
            )
            # After the body's first paragraph (subject, blank, paragraph, blank), before the trailers.
            blanks = [i for i, text in enumerate(body) if text == ""]
            at = blanks[1] + 1 if len(blanks) >= 2 else len(body)
            body = [*body[:at], line, "", *body[at:]] if at < len(body) else [*body, "", line]
    if not paths:
        # Called with no path of its own (`_generate`'s closing gen-docs pass) and gen-docs moved nothing: there is nothing to commit.
        return paths
    try:
        staged_before = _staged_paths(live)
    except RuntimeError as exc:
        run.step(step, 1, str(exc))
        return None
    fd, msg = tempfile.mkstemp(prefix="land-all-", suffix=".msg")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write("\n".join(body) + "\n")
        done = retry_lock(live, "add", "--", *paths)
        if not done.returncode:
            done = retry_lock(live, "commit", "-F", msg, "--", *paths)
    finally:
        os.unlink(msg)
    if not done.returncode:
        run.step(step, 0)
        return paths
    run.step(step, done.returncode, (done.stderr or done.stdout).strip()[-TAIL:])
    own = [p for p in paths if p not in staged_before]
    if own:
        undone = retry_lock(live, "reset", "-q", "--", *own)
        if undone.returncode:
            run.emit(
                "stop: %s staged by the refused commit could not be unstaged: %s"
                % (" ".join(own), (undone.stderr or undone.stdout).strip()[-TAIL:])
            )
        else:
            run.emit(
                "unstaged: %s (the refused commit kept the working-tree content)" % " ".join(own)
            )
    return None


def _generate(plan, run, ctx, before, messages):
    """Each registry artifact whose inputs the picks changed runs its generator; the moved outputs are committed once, with any output that was uncommitted before and is its own generator's input (`_own_outputs`). True on success.

    CASCADE. An artifact can read another one's output (`command-tree` feeds `cli-docs`, `cli-contract` feeds `animation-specs` and `command-cards`), so the choice is made in rounds: each round chooses the artifacts hit by the picks' paths plus every output the generators moved so far, runs them, and the next round reads what they moved, until a round chooses nothing new and leaves nothing stale.
    Within a round the artifacts run in registry order, which knows no dependency, so a consumer can run before the producer that then moves its input (review 75aa50c5.1): every run records the paths it moved (`_content_marks` before and after), and an artifact already run whose input (not its own output) moved after its last run runs again in the next round (`_stale_since_run`). The rounds are bounded by one per registry entry plus one; a cascade still due past that bound is a cycle, a failed `generate` step naming the artifacts. In a checkout that holds gen-docs' entry (`GEN_ENTRY_REL`), gen-docs runs once at the end even when no output moved (`_commit_outputs`), unless it was the last generator to run."""
    live = plan.live
    changed = git(live, "diff", "--name-only", "--no-renames", "%s..HEAD" % before).stdout.split()
    artifacts = _registry(live).get("artifacts", [])
    dirty = _status_paths(live)
    chosen: list[Any] = []
    seen: set[Any] = set()
    moved: list[Any] = []
    ran: list[Any] = []
    moved_at: dict[Any, Any] = {}
    ran_at: dict[Any, Any] = {}
    rounds = len(artifacts) + 1
    for _round in range(rounds + 1):
        fresh = _choose(run, artifacts, [*changed, *moved], seen)
        again = [a for a in chosen if _stale_since_run(a, moved_at, ran_at)]
        due = [a for a in artifacts if any(a is d for d in (*fresh, *again))]
        if not due:
            break
        if _round == rounds:
            run.step(
                "generate",
                1,
                "the cascade did not settle after %d round(s): %s still read an input moved after their last run"
                % (rounds, ", ".join(a["id"] for a in due)),
            )
            run.emit(
                "stop: generate: the generators feed each other in a cycle; the outputs already moved stay uncommitted: %s"
                % (" ".join(moved) or "(none)")
            )
            return False
        chosen += fresh
        rewritten = set(_own_outputs(chosen, dirty))
        held = sorted(
            {p for a in fresh for p in dirty if _matches(a.get("inputs", []), p)} - rewritten
        )
        if held:
            run.step("generate", 1, "uncommitted input(s) in the checkout")
            run.emit(
                "stop: generate: uncommitted generator input(s) %s; %s not regenerated%s"
                % (
                    " ".join(held),
                    ", ".join(a["id"] for a in due),
                    # Review 75aa50c5.2: a later round stops after earlier rounds moved outputs; this step commits none of them, and the batch's `clean generated` step commits what is left, so the consumers named above stay stale until the recovery line runs.
                    ", and the outputs earlier rounds moved are not committed by this step (the batch's clean step commits them; the generators named here are still owed): %s"
                    % " ".join(moved)
                    if moved
                    else "",
                )
            )
            run.emit(_recovery_line(plan, ctx, chosen, held))
            return False
        for artifact in due:
            argv = ctx.gen_cmd if artifact["id"] in GEN_DOCS_KEYS else ctx.generator(artifact["id"])
            if not argv:
                run.step(
                    "generate %s" % artifact["id"], 1, "the registry names no generator that runs"
                )
                return False
            marks = _content_marks(live)
            done = subprocess.run(
                list(argv), cwd=str(live), capture_output=True, text=True, check=False
            )
            tail = (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""
            if run.step("generate %s" % artifact["id"], done.returncode, tail):
                run.emit("stop: generate %s failed; the picks stay landed" % artifact["id"])
                return False
            ran.append(artifact)
            after = _content_marks(live)
            for p in set(marks) | set(after):
                if marks.get(p) != after.get(p):
                    moved_at[p] = len(ran)
            ran_at[artifact["id"]] = len(ran)
        moved = [
            p
            for p in _status_paths(live)
            if (p not in dirty or p in rewritten)
            and any(_matches(a.get("outputs", []), p) for a in chosen)
        ]
    gen_ran = bool(ran) and ran[-1]["id"] in GEN_DOCS_KEYS
    if not moved and (gen_ran or not (pathlib.Path(live) / GEN_ENTRY_REL).is_file()):
        return True
    ids = [a["id"] for a in chosen if any(_matches(a.get("outputs", []), p) for p in moved)]
    if ids:
        what = ", ".join(ids)
        why = (
            "The picks of lease %s changed the inputs of %s; landing ran each generator and commits the moved outputs."
            % (
                plan.lease_id,
                what,
            )
        )
    else:
        what = "the gen-docs regions"
        why = (
            "No output of .ci/config/generated-artifacts.json moved after the picks of lease %s; landing ran gen-docs, and the doc regions it moved ride this commit."
            % plan.lease_id
        )
    body = [
        "chore(land): regenerate %s after lease %s" % (what, plan.lease_id),
        "",
        why,
        "",
        *_trailers(messages),
        "Release-Note: none -- regenerated outputs of landed commits",
    ]
    committed = _commit_outputs(live, run, "commit generated", moved, body, ctx.gen_cmd, gen_ran)
    if committed is None:
        run.emit(
            "stop: the regenerated outputs %s are left uncommitted" % " ".join(moved)
            if moved
            # Review 75aa50c5.3: with no registry output moved, the closing gen-docs pass or its commit failed; the step line above names which, and nothing here shows the regions moved.
            else "stop: the closing gen-docs pass did not commit (the step line above names the failure); whatever it left in the checkout is uncommitted"
        )
        return False
    return True


def _content_marks(live):
    """`{path: sha1 of its bytes, or None when it is gone}` for every path `git status` lists in `live`: what a generator run moved is the paths whose mark differs before and after it, a path it put back to HEAD included (it leaves the status, so its mark goes from a digest to absent). Raises RuntimeError as `_status_paths` does."""
    marks = {}
    for rel in _status_paths(live):
        path = pathlib.Path(live) / rel
        try:
            marks[rel] = hashlib.sha1(path.read_bytes()).hexdigest() if path.is_file() else None
        except OSError as exc:
            raise RuntimeError(
                "generate: %s could not be read to mark what moved: %s" % (rel, exc)
            ) from exc
    return marks


def _stale_since_run(artifact, moved_at, ran_at):
    """True when `artifact` has run (`ran_at`) and a path moved by a later generator run (`moved_at`, both in run order) matches its inputs, less `inputs_exclude` and less its own outputs (an artifact that reads back what it writes is not stale by its own run)."""
    at = ran_at.get(artifact.get("id"))
    if at is None:
        return False
    inputs, skip, own = (
        artifact.get("inputs", []),
        artifact.get("inputs_exclude", []),
        artifact.get("outputs", []),
    )
    return any(
        when > at and _matches(inputs, p) and not _matches(skip, p) and not _matches(own, p)
        for p, when in moved_at.items()
    )


def _choose(run, artifacts, paths, seen):
    """The registry artifacts not in `seen` whose inputs (less `inputs_exclude`) match one of `paths` and whose generator the generate step runs; every artifact read is added to `seen`, and a hand-edited, hand-reviewed or lane-generated one is named in a `note:` line once."""
    out = []
    for artifact in artifacts:
        key = artifact.get("id")
        if key in seen:
            continue
        inputs, skip = artifact.get("inputs", []), artifact.get("inputs_exclude", [])
        hit = [p for p in paths if _matches(inputs, p) and not _matches(skip, p)]
        if not hit or not artifact.get("generator"):
            continue
        seen.add(key)
        if str(artifact["generator"]).startswith(HAND_EDITED) or artifact.get("hand_reviewed"):
            run.emit(
                "note: %s is hand-edited or hand-reviewed, so landing does not regenerate it (%s)"
                % (artifact["id"], ", ".join(hit[:3]))
            )
            continue
        if artifact.get("deterministic") is False:
            # A pin bump fetches the newest release, so a landing would upgrade a tool nobody asked for.
            run.emit(
                "note: %s is not deterministic, so landing does not run its generator (%s)"
                % (artifact["id"], ", ".join(hit[:3]))
            )
            continue
        if artifact["id"] in LANE_GENERATED:
            run.emit(
                "note: %s needs a lane, so the generate step skips it; place_shards places the lanes the coverage gate names"
                % artifact["id"]
            )
            continue
        out.append(artifact)
    return out


def _boxes_of(messages):
    """`[(plan, sig)]` the `Plan-Box:` trailers of the landed commits name, in order."""
    found = []
    for message in messages:
        for plan, sig in PLAN_BOX_RE.findall(message):
            if (plan, sig) not in found:
                found.append((plan, sig))
    return found


def check_commands(messages, box_text, emit):
    """The check step's commands: each served box's backticked Accept commands followed by `rc 0`, then each `Land-Check:` trailer, in order and once each. A command with an unquoted `<placeholder>` is named and skipped."""
    found: list[str] = []
    for plan, sig in _boxes_of(messages):
        text = box_text(plan, sig) or ""
        if not text:
            emit("note: %s#%s is no open box, so it names no Accept command" % (plan, sig))
            continue
        accept = text.split("Accept:", 1)[1] if "Accept:" in text else text
        for command in ACCEPT_RE.findall(accept):
            if has_placeholder(command):
                emit("note: skipped the Accept command with a placeholder: %s" % command)
            elif command not in found:
                found.append(command)
    for message in messages:
        for command in LAND_CHECK_RE.findall(message):
            if has_placeholder(command):
                emit("note: skipped the Land-Check command with a placeholder: %s" % command)
            elif command not in found:
                found.append(command)
    return found


def killed_by(rc):
    """`infra: killed by <what>` for an exit that is a kill, not a verdict: 128 + a signal (137 is SIGKILL, from the lease scope's `MemoryMax` or systemd-oomd), else None. Such an exit says nothing about the tests."""
    if not 129 <= rc <= 128 + 64:
        return None
    sig = rc - 128
    if sig == 9:
        return (
            "infra: killed by SIGKILL (rc %d): the scope's MemoryMax or systemd-oomd, not a test failure; "
            "`journalctl --user -g oom` names which, and the check can be re-run" % rc
        )
    return "infra: killed by signal %d (rc %d), not a test failure" % (sig, rc)


def _check(run, ctx, box_text, narrow, messages, lock, base=None, narrow_gates=None, paths=None):
    """Run the check commands in the main checkout with the land lock held (`locked_check`), every one of them whatever the ones before it said: a red command stops nothing that does not depend on it, and one `stop: check` line at the end names every failure together (operator rule 2026-12-22). True when every one exited 0. With no commit landed there is nothing to check. The narrow run is cut to the landing gates (`landing_narrow` with `narrow_gates`; a set left empty runs nothing and reads rc 0), carries `--json` and is judged against `base`, the pre-pick verdict `base_verdict` read or the `LazyBase` that reads the red gates at the pre-pick commit."""
    if not messages:
        run.emit("note: no commit landed, so the check step runs nothing")
        return True
    # The narrow set runs beside the lease's own accept commands, as a batch's gate run does: until 2026-12-22 a lease that named one skipped every gate (d778be9d-1765: two vitest files ran, none of its 112 gates).
    commands = [*check_commands(messages, box_text, run.emit), narrow]
    if ctx.migrations:
        commands.append(JOURNAL_CHECK)
    failed: list[str] = []
    for command in commands:
        if command == narrow:
            cut = landing_narrow(lock.live, narrow, narrow_gates, run.emit, paths)
            if cut is None:
                run.emit(
                    "check: the narrow set is empty after the landing skips, so it runs nothing"
                )
                _record_accept(run, messages, command, 0)
                run.step("check %s" % command, 0)
                continue
            if base is not None:
                done = locked_check(lock, run, json_command(cut), base)
            else:
                done = locked_check(lock, run, cut)
        else:
            done = locked_check(lock, run, command)
        tail = (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""
        _record_accept(run, messages, command, done.returncode)
        if run.step("check %s" % command, done.returncode, tail):
            infra = killed_by(done.returncode)
            if infra:
                run.emit(infra)
            failed.append(
                "`%s` %s" % (command, tail if _timed_out(done) else "exited %d" % done.returncode)
            )
    if failed:
        run.emit(
            "stop: check: %d of %d command(s) red, every one of them run: %s; the picks stay landed and the lease is kept"
            % (len(failed), len(commands), "; ".join(failed))
        )
    return not failed


OWED_DIR = "rediacc-land-owed"


def owed_path(live, lease_id) -> pathlib.Path:
    """`<git-common-dir>/rediacc-land-owed/<lease>.json`: the check a landing still owes for commits already on HEAD."""
    return land_lock_path(live).with_name(OWED_DIR) / ("%s.json" % lease_id)


def read_owed(live, lease_id):
    """`(owed, problem)`: the record `write_owed` left, None when there is none. A record that cannot be read is a problem and never "nothing owed"."""
    path = owed_path(live, lease_id)
    if not path.is_file():
        return None, ""
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
        owed = {
            "messages": [str(m) for m in doc["messages"]],
            "paths": [str(x) for x in doc["paths"]],
            "at": str(doc["at"]),
            "migrations": bool(doc["migrations"]),
        }
    except (OSError, ValueError, KeyError, TypeError):
        return None, "the check %s still owes (%s) cannot be read" % (lease_id, path)
    return owed, ""


def write_owed(live, lease_id, owed) -> None:
    """Record, before the first check command runs, what the picks on HEAD still owe; `clear_owed` removes it after a green check. A landing stopped in between (a red check, a kill) picks nothing the next time, and until 2026-12-22 it then checked nothing, ticked the boxes and collected the lease."""
    path = owed_path(live, lease_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(".tmp")
    part.write_text(json.dumps(owed, indent=1), encoding="utf-8")
    part.replace(path)


def clear_owed(live, lease_id) -> None:
    owed_path(live, lease_id).unlink(missing_ok=True)


SHARED_SRC = "packages/shared/src/"
SHARED_BUILD = "npm run build:packages"


def rebuild_shared(live, emit) -> int:
    """Rebuild `packages/shared/dist` in the checkout: the accept commands of a lease that changed the shared source read the dist of the commit before it (provider.test.ts of lease d778be9d-1765 went red on a function the new source exports)."""
    done = _bash(live, SHARED_BUILD)
    if done.returncode:
        emit((done.stderr or done.stdout).strip()[-TAIL:])
    return done.returncode


def _record_accept(run, messages, command, rc):
    """One `{plan, sig, command, rc}` row per box the landed messages serve, for rail 4's tick-proven; the box's own Accept text decides which rows count."""
    for plan, sig in _boxes_of(messages):
        run.accepts.append({"plan": plan, "sig": sig, "command": command, "rc": rc})


def run_followups(live, me, landed_shas, accepts_run, refused_marks, emit):
    """Rail 4 of the bookkeeping rails (`land_followups`): a `--box-judge --write` per landed box nothing has read (operator ruling ASKED:2026-12-04T17:57Z; the judge reads the box, so no row is written unread), tick-proven with the accepts this landing ran, a second generate, and an item per refused review mark. The exit code of `land_followups.report`."""
    steps = land_followups.run(
        live,
        me,
        landed_shas,
        accepts_run,
        investigate=True,
        refused_marks=refused_marks,
        emit=emit,
    )
    return land_followups.report(steps, emit)


def _close_items(steps, landed_shas, run, name):
    """The `close-items` step of a landed lease, or 0 when its steps name none."""
    if steps.close_items is None:
        return 0
    rc, lines = steps.close_items(landed_shas)
    for line in lines:
        run.emit(line)
    return run.step(name, rc)


def _release_holds(holds, landed, run):
    """Rail 5: the `holds` step of the land tail, under the land lock: `holds(landed, emit) -> rc` (`worktree_lease.release_holds`), `landed` being `[(lease id, [messages])]`. 0 when no `holds` is given."""
    if holds is None:
        return 0
    return run.step("holds", holds(landed, run.emit))


def _refused_marks(notes):
    return [n for n in notes if "review-mark" in n]


def _tick_commit_lines(paths):
    """The one combined commit of the tick writes, printed and not run."""
    if not paths:
        return ["ticks: nothing written, so there is nothing to commit"]
    words = " ".join(shlex.quote(p) for p in paths)
    return [
        "ticks: written and not committed; commit them in one batch (a message file for -F):",
        "  git add -- %s" % words,
        "  git commit -F <msg> -- %s" % words,
    ]


class HoldUnreadableError(Exception):
    """The hold state of a lease could not be read; the guard treats it as held, never as unheld."""


def _hold_line(reader, lease_id):
    """`(text, unreadable)`: the reader's hold text for `lease_id`, or the `its hold state cannot be read (<error>)` text with True when the reader raised `HoldUnreadableError` (fail closed)."""
    try:
        return reader(lease_id), False
    except HoldUnreadableError as exc:
        return "its hold state cannot be read (%s)" % exc, True


def open_hold_text(live, lease_id):
    """`held for #<item>: <reason>` while `lease_id` has an open hold (never, broken, needs-decision, or its item still open), else "". The reader `--batch-all` selects by (`worktree_lease._hold_row`), so a lease named by hand is judged by the same row; a world that cannot be read raises `HoldUnreadableError` (fail closed: the lease is not landed)."""
    lease = importlib.import_module(
        "rediacc_ci.dev.worktree_lease"
    )  # it imports this module, so the import waits for the call
    try:
        root = lease._main_checkout(live)
        with lease._project_env(root):
            row = lease._hold_row(lease._read_world(root), lease_id)
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        raise HoldUnreadableError("%s: %s" % (type(exc).__name__, exc)) from exc
    if not row or not row.get("open"):
        return ""
    return "held for #%s: %s" % (row.get("item") or "?", row.get("reason") or "")


def land_all(
    plan: LandPlan,
    me,
    steps: AllSteps,
    *,
    emit=print,
    agent="",
    lease_dirty=(),
    gen_cmd=GEN_DOCS,
    narrow=NARROW,
    narrow_gates=_RUNNER_GATES,
    shard_check=None,
    after=None,
    table=None,
    generators=None,
    records_dir=None,
    bench_unapplied=(),
    holds=None,
    hold_of=None,
) -> int:
    """`./run.sh worktree land <id> --all --me <me>`: picks with resolvers, generate, check, judge, after-picks, review-commit, gc, one `step <name> rc=<n>` line each, stopping at the first red step, since each step needs the one before it; the check step itself runs every command. Returns 0 when every step passed.

    The narrow fallback of the check runs `narrow`'s set less the network and clock gates a landing never runs (`landing_narrow` with `narrow_gates`, `GATES` read at call time by default, None for no cut), as the batch's runs do.

    Refused before anything runs: a lease with an open hold (or a hold state that cannot be read), a dirty lease (`lease_dirty`, the status rows the caller read; a row that is only the lease's own staged gitlink at its own submodule tip is exempt, `_own_gitlink`), a pick, sequencer, merge or rebase in progress, a staged change, and another live land still holding the land lock after `LAND_WAIT` seconds in the queue. The lock holds this pid for the whole landing, from the base run through the check to gc (worklist a43284ad); it is removed on success and on failure. Tick writes are not committed: the one combined commit is printed.
    """
    run = Runner(emit)
    held_why, unreadable = _hold_line(
        hold_of or (lambda i: open_hold_text(plan.live, i)), plan.lease_id
    )
    if held_why:
        emit(
            "refused: lease %s%s %s; nothing was picked"
            % (plan.lease_id, ":" if unreadable else " is", held_why)
        )
        return 1
    dirs = [plan.live, *(d for _k, d, _s in plan.subs)]
    lease_dirty = foreign_dirty(plan, lease_dirty, emit)
    if lease_dirty:
        emit(
            "refused: the lease has uncommitted work (%s); commit or discard it first"
            % ", ".join(list(lease_dirty)[:5])
        )
        return 1
    busy = _in_progress(dirs)
    if busy:
        emit("refused: a pick, merge or rebase is in progress in %s" % ", ".join(busy))
        return 1
    refusal = staged_refusal(plan.live, dirs)
    if refusal:
        emit(refusal)
        return 1
    lock = LandLock(plan.live, plan.lease_id, emit)
    why = lock.take(LAND_WAIT)
    if why:
        emit("refused: %s" % why)
        return 1
    try:
        return _land_all_locked(
            plan,
            me,
            steps,
            run,
            lock=lock,
            agent=agent,
            gen_cmd=gen_cmd,
            narrow=narrow,
            narrow_gates=GATES if narrow_gates is _RUNNER_GATES else narrow_gates,
            shard_check=shard_check,
            after=after,
            table=table,
            generators=generators,
            records_dir=records_dir,
            bench_unapplied=bench_unapplied,
            holds=holds,
        )
    finally:
        lock.end_gates()
        lock.release()
        lock.end_check()


def _retake(lock, run, state) -> int:
    """Take the lock again for the tail after the check, between a `step lock start` line and its `step lock rc=<n>` line, since the wait may last `LAND_TAIL_WAIT`. 1, with the stop line, when it cannot be taken."""
    run.begin("lock", "waiting up to %ds for the land lock" % LAND_TAIL_WAIT)
    why = lock.take(LAND_TAIL_WAIT)
    if not why:
        run.step("lock", 0)
    if why:
        run.step("lock", 1, why)
        run.emit(
            "stop: %s, and its judge, after-picks, review-commit and gc did not run; run `./run.sh worktree land <id> --all --me <me>` and `./run.sh worktree gc --id <id> --write` once the other land is done"
            % state
        )
        return 1
    return 0


def _land_all_locked(plan, me, steps, run, **kw):
    emit = run.emit
    lock = kw["lock"]
    base = None
    owed, problem = read_owed(plan.live, plan.lease_id)
    if problem:
        emit("refused: %s; read it, then remove it by hand; nothing was picked" % problem)
        return 1
    planned = _lease_messages(plan)
    paths = _lease_paths(plan) or None
    if any(planned) or owed:
        commands = kw["narrow_gates"]
        if isinstance(commands, GateCommands) and commands.lazy_base and commands.pinned:
            # The batch's lazy base (`_batch_base`) for a single lease: the eager base below ran 1014 to 2010 s before the picks (2026-12-21, the d778 video and floor lands) for a reading needed only when a gate is red after them.
            # A resumed landing is judged against the commit before its first picks, never against a HEAD that holds them.
            at = owed["at"] if owed else git(plan.live, "rev-parse", "HEAD").stdout.strip()
            base = LazyBase(plan.live, commands, at, emit)
            emit(
                "base: lazy: a gate red after the picks is read at %s in a copy pinned there (HEAD's committed tree); none runs before the picks"
                % at[:12]
            )
        elif owed:
            emit(
                "base: the picks of the stopped landing are on HEAD, so no base is read and every red counts"
            )
        else:
            cut = landing_narrow(plan.live, kw["narrow"], commands, emit, paths)
            if cut is None:
                emit("base: the narrow set before the picks is empty after the landing skips")
            else:
                base, why = base_verdict(lock, run, json_command(cut))
                if why:
                    emit("refused: %s; nothing was picked" % why)
                    return 1
    ctx = Context(plan.live)
    before = git(plan.live, "rev-parse", "HEAD").stdout.strip()
    # From the first pick to the check's verdict a commit of this checkout is refused (`GATES_MARKER`).
    lock.begin_gates()
    rc = execute(
        plan,
        emit=emit,
        gen_cmd=kw["gen_cmd"],
        me=me,
        table=kw["table"],
        generators=kw["generators"],
        records_dir=kw["records_dir"],
        bench_unapplied=kw["bench_unapplied"],
        ctx=ctx,
    )
    messages = planned
    # Written before the picks' own verdict is read: a pick that failed halfway leaves the ones before it on HEAD, and every stop from here to the green check owes the same check (review 83ed1168.1).
    if owed:
        emit(
            "note: a landing of %s stopped before a green check, so its commits already on HEAD are checked now"
            % plan.lease_id
        )
        messages = list(dict.fromkeys([*owed["messages"], *messages]))
        paths = sorted({*owed["paths"], *(paths or ())}) or None
        ctx.migrations = ctx.migrations or owed["migrations"]
    if messages and (ctx.landed or not rc):
        write_owed(
            plan.live,
            plan.lease_id,
            {
                "messages": messages,
                "paths": list(paths or ()),
                "at": owed["at"] if owed else before,
                "migrations": bool(ctx.migrations),
            },
        )
    if run.step("picks", rc):
        return 1
    if run.step("generate", 0 if _generate(plan, run, ctx, before, messages) else 1):
        return 1
    # Working-tree design 5: the placement and its manifest commit run before the check, as the batch's do, so the check judges the tree the land leaves.
    if not _place_and_commit(
        plan.live, run, kw["shard_check"] or SHARD_CHECK, [plan.lease_id], messages
    ):
        emit(
            "stop: the shard placement or the commit of its manifests failed; the lease is landed and not checked or ticked"
        )
        return 1
    shared = bool(messages) and any(x.startswith(SHARED_SRC) for x in paths or ())
    if shared and run.step("build shared", rebuild_shared(plan.live, emit)):
        emit("stop: the shared package does not build; the picks stay landed and the lease is kept")
        return 1
    if run.step(
        "check",
        0
        if _check(
            run, ctx, steps.box_text, kw["narrow"], messages, lock, base, kw["narrow_gates"], paths
        )
        else 1,
    ):
        return 1
    clear_owed(plan.live, plan.lease_id)
    lock.end_gates()
    if _retake(lock, run, "lease %s is landed and checked green" % plan.lease_id):
        return 1
    dirty_before = _dirty_digests(plan.live)
    # The judge reads this landing's own accept results (`run.accepts`); the check that produced them is green, or the run stopped above.
    lines, rc = steps.judge(list(run.accepts))
    for line in lines:
        emit(line)
    if run.step("judge", rc, JUDGE_FAILED if rc else ""):
        return 1
    after = kw["after"] or after_picks
    shard = kw["shard_check"] or SHARD_CHECK
    # A tuple: this lease's writer, or none for a lease the lead wrote, so a refused row of another writer never fails it (`_apply_ticks`).
    writers = (kw["agent"],) if kw["agent"] else ()
    if run.step("after-picks", after(plan.live, me, emit=emit, shard_check=shard, agent=writers)):
        return 1
    written = [
        p for p, digest in _dirty_digests(plan.live).items() if dirty_before.get(p) != digest
    ]
    rc, text = steps.review_commit()
    for line in (text or "").splitlines():
        emit(line)
    if run.step("review-commit", rc):
        return 1
    # The items close before gc (landed-claim guard, operator rulings ASKED 2026-12-08): the tick reads the lease's landing records while the lease still exists, and an open `land:<id>` item keeps the tree by gc's rule 2, so a gc run first kept the tree and returned 1 before any item closed.
    closed = _close_items(steps, [landed for _lease_sha, landed in ctx.landed], run, "close-items")
    if closed:
        emit(
            "note: close-items failed, so gc is not run and lease %s keeps its tree until its items close"
            % plan.lease_id
        )
    else:
        rc, lines = steps.gc()
        for line in lines:
            emit(line)
        if run.step("gc", rc):
            return 1
    # A land into the landing tree copies what it landed to the development branch at once (operator rulings ASKED 2026-12-05); a red here leaves the land red and the rest of its tail runs.
    synced = branch_sync.is_landing(plan.live) and run.step(
        "sync-to-dev", branch_sync.land_tail(plan.live, emit)
    )
    closed = _release_holds(kw.get("holds"), [(plan.lease_id, messages)], run) or closed
    run.notes.extend(ctx.notes)
    owed = run_followups(
        plan.live,
        me,
        [landed for _lease_sha, landed in ctx.landed],
        run.accepts,
        _refused_marks(run.notes),
        emit,
    )
    # The review-commit step commits its own records; what is still uncommitted is the tick batch.
    still = set(_status_paths(plan.live))
    for line in _tick_commit_lines([p for p in written if p in still]):
        emit(line)
    return 1 if owed or closed or synced else 0


# ---------------------------------------------------------------- land --batch (finding #401d5201)
#
# `land <id> --all` runs the narrow check once per lease, about 30 minutes a run under load, so a queue of 30 leases took hours. A batch picks every lease in order, runs the generators once and judges all of them in one cycle (the batch cycle below); only a lease a new red or a red accept command names has its ticks, after-picks and gc withheld.


class BatchLease(NamedTuple):
    """One lease of `land_batch`: its resolved plan, the `AllSteps` that read its record, its writer's agent id, its lease tree's uncommitted rows and `refused`, why `land_plan` refused its commits (a closed Plan-Box, a missing trailer), "" when it may land."""

    plan: LandPlan
    steps: AllSteps
    agent: str = ""
    lease_dirty: tuple = ()
    refused: str = ""


def _refused_step(*_args):
    raise RuntimeError("a lease refused for landing runs no step")


def refused_lease(live, lease_id, why) -> BatchLease:
    """The `BatchLease` of a lease whose commits `land_plan` refused (finding #00f1f59a): it names no pick and runs no step, and `land_batch` defers it alone with `why`, so one closed Plan-Box no longer refuses the whole batch."""
    plan = LandPlan(live, lease_id, [], [], {})
    steps = AllSteps(*(_refused_step,) * 5)
    return BatchLease(plan, steps, "", (), str(why) or "refused")


# A `leases --json` row's `problems` are gc's KEEP reasons; these two (worktree_lease `repo_commits`) are the state of every finished lease, the reason to land it, and the commits only its reflog keeps, which land leaves and gc still keeps the tree for. Every other problem leaves the lease out.
LANDABLE_RE = re.compile(
    r"^rule 4: \S+ holds \d+ "
    r"(?:unlanded commit\(s\)|reflog-only commit\(s\) land does not pick): [0-9a-f ]+$"
)


def select_batch(rows, me, unfinished):
    """`(ids, skipped)` for `--batch-all`: the leases `me` owns (rows of `leases --json`) with unlanded commits, a clean tree, no problem, no open hold and a finished writer (`unfinished(row)` -> "" or the reason), oldest first. `skipped` is `[(id, reason)]` for each lease of `me` left out, so none is dropped silently; other sessions' leases are not named."""
    ids, skipped = [], []
    for row in sorted(rows, key=lambda r: str(r.get("created_at") or "")):
        owner = str(row.get("owner") or "")
        if not owner or not (owner.startswith(me) or me.startswith(owner)):
            continue
        hold = row.get("hold")
        if not row.get("exists"):
            why = "no tree on disk"
        elif blocking := [p for p in row.get("problems") or () if not LANDABLE_RE.match(p)]:
            why = "; ".join(blocking)
        elif row.get("dirty"):
            why = "%d uncommitted path(s) in the lease" % row["dirty"]
        elif not any(row.get("unlanded", {}).values()):
            why = "nothing to land"
        elif hold and hold.get("open"):
            why = "held for #%s: %s" % (hold.get("item") or "?", hold.get("reason") or "")
        else:
            why = unfinished(row)
        if why:
            skipped.append((row["id"], why))
        else:
            ids.append(row["id"])
    return ids, skipped


class Interrupted(BaseException):
    """A signal that ends the land (SIGTERM, SIGHUP), raised in the main thread by `_signal_stop_handler`, so every `_bash` and `step_run` in flight stops its process group and every `finally` (the land lock, the check marker, the tree hold) runs on the way out (item #12c0af81)."""

    def __init__(self, signum):
        super().__init__(signum)
        self.signum = signum


STOP_SIGNALS = (signal.SIGTERM, signal.SIGHUP)


def _signal_stop_handler(signum, _frame):
    raise Interrupted(signum)


@contextlib.contextmanager
def stop_on_signal(run):
    """While the land runs, SIGTERM and SIGHUP raise `Interrupted` instead of ending the process where it stands, and a land so ended prints one `stop:` line naming the step it was in and returns through `stopped.rc` (128 + the signal). The dispositions found are restored after. Outside the main thread no handler can be installed, and the body runs as before.

    Before (2026-12-08, batchall-3): `timeout 5400` sent SIGTERM 45 minutes into the batch's gate run; the land died with its default disposition, so its `npm run ci -- --only ...` runner, started in its own session, ran on as an orphan for an hour and the land's check marker stayed in `.git`."""
    stopped = types.SimpleNamespace(rc=None)
    if threading.current_thread() is not threading.main_thread():
        yield stopped
        return
    before = {s: signal.getsignal(s) for s in STOP_SIGNALS}
    for s in STOP_SIGNALS:
        signal.signal(s, _signal_stop_handler)
    try:
        yield stopped
    except Interrupted as exc:
        name = signal.Signals(exc.signum).name
        where = (
            "step %s (started %s)" % (run.current, run.current_at)
            if run.current
            else "a step before the first named one"
        )
        run.emit(
            "stop: %s ended the land during %s; that step's process group was stopped and the land lock released, nothing after it ran, and what landed before it stays landed"
            % (name, where)
        )
        stopped.rc = 128 + exc.signum
    finally:
        for s, handler in before.items():
            with contextlib.suppress(ValueError, TypeError, OSError):
                signal.signal(s, signal.SIG_DFL if handler is None else handler)


def land_batch(leases, me, *, emit=print, **kw) -> int:
    """`_land_batch` under `stop_on_signal`: a SIGTERM or SIGHUP ends the batch with its running step's process group stopped and that step named, rc 128 + the signal."""
    run = Runner(emit)
    with stop_on_signal(run) as stopped:
        return _land_batch(run, leases, me, emit=emit, **kw)
    return stopped.rc


def _land_batch(
    run,
    leases,
    me,
    *,
    emit=print,
    gen_cmd=GEN_DOCS,
    gates=None,
    shard_check=None,
    after=None,
    table=None,
    generators=None,
    records_dir=None,
    bench_unapplied=(),
    holds=None,
    hold_of=None,
    trial=None,
) -> int:
    """`./run.sh worktree land --batch <id>... --all --me <me>` and `--batch-all`: the preflight, the cached base, every lease's picks in order, one generate, one cycle (each lease's accept commands and ONE run of the touched gates), then per green lease its ticks, review-commit and gc around one after-picks, the red delta and the green marker. Returns 0 only when every lease landed green and every step passed. `gates` (a `GateCommands`) defaults to `GATES`.

    Refused before anything runs: no lease, a lease named twice, leases landing into different checkouts, and what `land_all` refuses (a pick, merge or rebase in progress, a staged change, another live land holding the lock). A dirty or mid-rebase lease (`lease_dirty`, apart from a row that is only its own staged gitlink at its own submodule tip, `_own_gitlink`), and one whose commits `land_plan` refused (`refused`, `refused_lease`, finding #00f1f59a), is deferred alone with a `deferred:` line and joins the next batch (item #78ffd3fa); the rest land.

    A lease whose picks stop is deferred, not the batch: its pick is aborted, its own commits are taken back with `reset --keep`, a `deferred:` line names it with its paths and the refresh that settles it in its own tree, and the later leases are picked; the leases that landed are generated, checked and ticked, and the batch returns 1 with the deferred count in its summary. Only a rollback that is refused (a commit of another session sits among the lease's, a staged change is left) or fails stops the batch there: the earlier leases stay landed and are named as unchecked and unticked. No check runs over a tree with a pick in progress.

    The commit trailers `Depends-On-Lease: <id>` and `Land-Group: <name>` link leases (`land_delta.hold_linked`): a lease is deferred unpicked while a dependency of it is deferred or unlanded, and the leases of one group land whole or are taken back whole."""
    if not leases:
        emit(
            "refused: the batch names no lease; a batch of nothing would land nothing and say green"
        )
        return 1
    ids = [item.plan.lease_id for item in leases]
    repeated = sorted({i for i in ids if ids.count(i) > 1})
    if repeated:
        emit("refused: the batch names %s more than once" % ", ".join(repeated))
        return 1
    # A refused lease lands nothing, so its checkout does not decide the batch's (a lease with no record names the main checkout whatever the batch lands into).
    landable = [item for item in leases if not item.refused] or leases
    lives = {os.path.realpath(str(item.plan.live)) for item in landable}
    if len(lives) != 1:
        emit("refused: the leases land into different checkouts (%s)" % ", ".join(sorted(lives)))
        return 1
    # A named lease whose hold is open is deferred before any pick, as `--batch-all` already skips it (`hold_of(id)` -> the `held for #<item>: <reason>` text, or "").
    reader = hold_of or (lambda i: open_hold_text(landable[0].plan.live, i))
    parked = []
    for item in leases:
        held_why, unreadable = _hold_line(reader, item.plan.lease_id)
        if held_why:
            parked.append(item.plan.lease_id)
            emit(
                "deferred: lease %s%s %s"
                % (item.plan.lease_id, ":" if unreadable else " is", held_why)
            )
    leases = [item for item in leases if item.plan.lease_id not in parked]
    if not leases:
        emit(
            "batch: 0 lease(s) landed, %d deferred (%s); nothing is picked"
            % (len(parked), " ".join(parked))
        )
        return 1
    # The lease's own staged gitlink is no uncommitted work: the landing commits it after the submodule picks (lease d778be9d-706).
    leases = [
        item._replace(lease_dirty=foreign_dirty(item.plan, item.lease_dirty, emit))
        if item.lease_dirty and not item.refused
        else item
        for item in leases
    ]
    # Item #78ffd3fa: a dirty or mid-rebase lease is deferred alone, and the rest of the batch lands; finding #00f1f59a: so is a lease whose commits `land_plan` refused.
    dirty = [
        *parked,
        *(item.plan.lease_id for item in leases if item.lease_dirty or item.refused),
    ]
    for item in leases:
        if item.refused:
            emit("deferred: lease %s: refused for landing: %s" % (item.plan.lease_id, item.refused))
        elif item.lease_dirty:
            emit(
                "deferred: lease %s: uncommitted work (%s)"
                % (item.plan.lease_id, ", ".join(list(item.lease_dirty)[:5]))
            )
    leases = [item for item in leases if not item.lease_dirty and not item.refused]
    if not leases:
        emit(
            "batch: 0 lease(s) landed, %d deferred (%s); nothing is picked"
            % (len(dirty), " ".join(dirty))
        )
        return 1
    live = leases[0].plan.live
    dirs = list(dict.fromkeys([live, *(d for item in leases for _k, d, _s in item.plan.subs)]))
    busy = _in_progress(dirs)
    if busy:
        emit("refused: a pick, merge or rebase is in progress in %s" % ", ".join(busy))
        return 1
    refusal = staged_refusal(live, dirs)
    if refusal:
        emit(refusal)
        return 1
    # Working-tree design 4: the runner's touched sets are read before the lock, each a tsx process of up to SELECT_TIMEOUT; HEAD is read again under it.
    gates_run = Gates(live, gates or GATES, emit)
    try:
        warm_head = _warm_selects(leases, gates_run, live)
    except SelectError as exc:
        emit("refused: %s; nothing was picked" % exc)
        return 1
    run.phase("selects")
    lock = LandLock(live, "batch:" + ",".join(ids), emit)
    why = lock.take(LAND_WAIT)
    if why:
        emit("refused: %s" % why)
        return 1
    run.phase("lock")
    # Finding #5517de22: from the first pick to each lease's own gc step, a gc running beside the batch (the sweeper's store gc above all) keeps every lease tree of it.
    tree_hold = TreeHold(live, [item.plan.lease_id for item in leases])
    try:
        now = git(live, "rev-parse", "HEAD").stdout.strip()
        if now != warm_head:
            emit(
                "note: HEAD moved from %s to %s before the lock was taken, so the selects read before it are read again under the lock"
                % (warm_head[:12], now[:12])
            )
            gates_run.cache.clear()
        start_head = git(live, "rev-parse", "HEAD").stdout.strip()
        start_dirty = set(_status_paths(live))
        rc = _land_batch_locked(
            leases,
            me,
            run,
            lock=lock,
            gates_run=gates_run,
            dirty_deferred=dirty,
            holds=holds,
            gen_cmd=gen_cmd,
            gates=gates,
            shard_check=shard_check,
            after=after,
            table=table,
            generators=generators,
            records_dir=records_dir,
            bench_unapplied=bench_unapplied,
            tree_hold=tree_hold,
            trial=trial,
        )
        return _leave_clean(live, run, lock, start_head, start_dirty, leases, gen_cmd) or rc
    finally:
        lock.end_gates()
        tree_hold.release_all()
        lock.release()
        lock.end_check()


def _leave_clean(live, run, lock, start_head, start_dirty, leases, gen_cmd=GEN_DOCS) -> int:
    """Whatever the batch's own generators wrote and left uncommitted is committed (a lease landed) or put back (HEAD did not move), so the next batch does not defer on it (item #2fec2f8d).

    Finding: the follow-up generate runs the whole `gen-docs` but commits only `land_followups.GEN_PATHS`, so `docs/ci-overhaul/07-port-brief.md` and `scripts/data/doc-registry.md` stayed dirty after batches 46 and 47 and deferred the leases after them. Only a path that was clean when the batch started, is now dirty and is an output of a registry artifact is touched; `agent/**` (the tick and review records, which the lead commits in one batch) and every other dirty path stay as they are. Returns 1 when the sweep itself failed."""
    outputs = [g for a in _registry(live).get("artifacts", []) for g in a.get("outputs", [])]
    try:
        left = [
            p
            for p in _status_paths(live)
            if p not in start_dirty and not p.startswith("agent/") and _matches(outputs, p)
        ]
    except RuntimeError as exc:
        run.step("clean generated", 1, str(exc))
        return 1
    if not left:
        return 0
    why = lock.take(LAND_TAIL_WAIT)
    if why:
        run.step("clean generated", 1, "%s; left dirty: %s" % (why, " ".join(left)))
        return 1
    if git(live, "rev-parse", "HEAD").stdout.strip() != start_head:
        messages = [m for item in leases for m in _lease_messages(item.plan)]
        body = [
            "chore(land): commit the generated outputs the batch left uncommitted",
            "",
            "The batch's generators wrote %s after the last generate commit; landing commits them by path so the next batch does not defer on them."
            % ", ".join(left),
            "",
            *_trailers(messages),
            "Release-Note: none -- batch leaves the checkout clean",
        ]
        committed = _commit_outputs(live, run, "clean generated", left, body, gen_cmd)
        if committed is None:
            run.emit("stop: the generated outputs %s are left uncommitted" % " ".join(left))
            return 1
        run.emit(
            "clean: committed the generated output(s) the batch left: %s" % " ".join(committed)
        )
        return 0
    tracked = set(git(live, "ls-files", "--", *left).stdout.split())
    for rel in left:
        if rel in tracked:
            done = retry_lock(live, "restore", "--source=HEAD", "--worktree", "--", rel)
            if done.returncode:
                run.step("clean generated", 1, (done.stderr or done.stdout).strip()[-TAIL:])
                return 1
        else:
            (pathlib.Path(live) / rel).unlink(missing_ok=True)
    run.emit(
        "clean: no lease landed, so the generated output(s) the batch wrote were put back: %s"
        % " ".join(left)
    )
    return 0


class _Landed(NamedTuple):
    item: BatchLease
    ctx: Context
    messages: list
    paths: list
    # The checkout's HEAD right after this lease's picks: the tree `land_confirm` halves the blame over.
    head: str = ""


def _lease_messages(plan):
    return [
        plan.messages.get(sha, "")
        for sha in [*(s for _k, _d, shas in plan.subs for s in shas), *plan.console]
    ]


def _foreign(cwd, before, shas, subjects=()):
    """Why `before..HEAD` in `cwd` holds more than this lease's own landing, or "" when it holds nothing else.

    A commit is the lease's own when its message carries the `-x` line of one of `shas` (a pick, a continued pick or a renumbered migration all carry it) or its subject is one of `subjects`, the lease's gitlink commits. Anything else is a commit another session made in the checkout meanwhile, which a reset to `before` would drop. A HEAD that no longer descends from `before`, and a git that cannot list or read the range, are named too."""
    if git(cwd, "merge-base", "--is-ancestor", before, "HEAD").returncode != 0:
        return "HEAD no longer descends from %s" % before[:12]
    listed = git(cwd, "rev-list", "%s..HEAD" % before)
    if listed.returncode != 0:
        return "git could not list %s..HEAD: %s" % (
            before[:12],
            _first_line(listed.stderr) or "rc=%d" % listed.returncode,
        )
    own = {PICKED_LINE % sha for sha in shas}
    for sha in listed.stdout.split():
        shown = git(cwd, "log", "-1", "--format=%B", sha)
        if shown.returncode != 0:
            return "git could not read commit %s: %s" % (
                sha[:12],
                _first_line(shown.stderr) or "rc=%d" % shown.returncode,
            )
        body = [line.strip() for line in shown.stdout.splitlines()]
        if not own.intersection(body) and not (body and body[0] in subjects):
            return "commit %s is no pick of this lease" % sha[:12]
    return ""


def _staged(cwd):
    """Every path staged in `cwd`, both sides of a rename included: `git diff` detects renames by default and names only the new path, so a stopped pick that renames a file would leave its deletion staged after the new path is put back (lease d778be9d-1770, `drizzle/0232_drop_stripe_columns.sql`)."""
    listed = git(cwd, "diff", "--cached", "--name-only", "--no-renames", "-z").stdout
    return [p for p in listed.split("\0") if p]


def _unnumbered(path):
    """`path` with the four-digit number of a migration file or its test replaced by `NNNN`, so the renumbered form of a lease's own path maps to the same key; any other path is returned as it is."""
    for pattern, number in ((land_migrations.MIGRATION_RE, 1), (land_migrations.TEST_RE, 2)):
        match = pattern.match(path)
        if match:
            return path[: match.start(number)] + "NNNN" + path[match.end(number) :]
    return path


def _take_back_staged(name, key, cwd, shas, run) -> bool:
    """Take a pick that stopped applied and uncommitted out of `cwd`. True when no staged change is left there.

    A migration pick runs as `cherry-pick -n` and commits through the hooks, so a commit the hooks refuse leaves the whole pick staged with no CHERRY_PICK_HEAD to abort (finding #22bf8a71, lease 292). When every staged path is one the lease's own commits touch, the journal, or the renumbered form of a migration file or migration test the lease's commits touch (only the four-digit number differs), the staged paths are put back to HEAD in the index and the working tree as one `unstage` step. A staged path of anything else is another session's: nothing is touched and the caller refuses the rollback."""
    staged = _staged(cwd)
    if not staged:
        return True
    own: set = set()
    for sha in shas:
        listed = git(cwd, "diff-tree", "--no-commit-id", "--name-only", "-r", "-z", sha).stdout
        own.update(p for p in listed.split("\0") if p)
    renumbered = {_unnumbered(p) for p in own if _unnumbered(p) != p}
    if any(
        p not in own and p != land_migrations.JOURNAL and _unnumbered(p) not in renumbered
        for p in staged
    ):
        return False
    done = retry_lock(cwd, "restore", "--source=HEAD", "--staged", "--worktree", "--", *staged)
    detail = (
        (done.stderr or done.stdout).strip()[-TAIL:]
        if done.returncode
        else "%d path(s) of the stopped pick put back to HEAD" % len(staged)
    )
    return not run.step("unstage %s %s" % (name, key), done.returncode, detail) and not _staged(cwd)


def _roll_back(plan, befores, run):
    """Take a stopped lease out of the checkout. Returns `(rolled back, conflicted paths)`.

    First every pick or sequence the lease left in progress is aborted, in the console and each of its submodules, so none stays open whatever follows, and a pick left applied and uncommitted is unstaged (`_take_back_staged`). Then, only when no checkout holds a staged change that is not the lease's own and `_foreign` finds nothing but the lease's own commits since `befores`, each checkout that moved is reset to its `befores` head with `reset --keep`, the console first: a console reset that fails leaves the submodules as they were. Each abort, unstage and reset is one step line; a refusal is a `rollback` step with rc 1 and its reason, and nothing is reset."""
    name = plan.lease_id
    dirs = [(".", plan.live, plan.console), *((key, d, shas) for key, d, shas in plan.subs)]
    paths = [
        ("" if key == "." else key.rstrip("/") + "/") + p
        for key, d, _shas in reversed(dirs)
        for p in _unmerged(d)
    ]
    for key, d, _shas in dirs:
        if not (_picking(d) or _sequencing(d)):
            continue
        done = _again_on_lock(d, "cherry-pick", "--abort")
        tail = (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""
        if run.step("abort-pick %s %s" % (name, key), done.returncode, tail):
            return False, paths
    subjects = tuple(
        "chore(%s): land lease %s commits" % (pathlib.PurePath(key).name, name)
        for key, _d, _shas in plan.subs
    )
    for key, d, shas in dirs:
        why = (
            "a staged change is left in %s" % d
            if not _take_back_staged(name, key, d, shas, run)
            else _foreign(d, befores[key], shas, subjects if key == "." else ())
        )
        if why:
            run.step("rollback %s %s" % (name, key), 1, why)
            return False, paths
    for key, d, _shas in dirs:
        if git(d, "rev-parse", "HEAD").stdout.strip() == befores[key]:
            continue
        done = retry_lock(d, "reset", "--quiet", "--keep", befores[key])
        detail = (
            (done.stderr or done.stdout).strip()[-TAIL:]
            if done.returncode
            else "back at %s" % befores[key][:12]
        )
        if run.step("rollback %s %s" % (name, key), done.returncode, detail):
            return False, paths
    return True, paths


def _batch_picks(leases, me, run, kw):
    """Each lease's picks in order. Returns `(landed, deferred, stopped)`: the `_Landed` leases, the ids of the leases rolled back and left for the next batch, and whether the batch had to stop.

    A lease whose picks stop is rolled back (`_roll_back`) and named in a `deferred:` line, and the next lease is picked. The batch stops only when the rollback is refused or fails, or when a lease's picks all landed and a later step of it failed (a review mark), since its commits then stay in the checkout unchecked.

    With `kw["links"]` (`{lease id: land_delta.Link}`): a lease whose dependency or group mate this loop deferred is deferred unpicked, and when a member of a `Land-Group` is deferred the members already landed are taken back the same way, newest first. A group member's review marks wait until every pick of the batch is done, so a member that is taken back has marked nothing."""
    links = kw.get("links") or {}
    landed: list[Any] = []
    deferred: list[Any] = []
    out: dict = {}
    befores_of: dict = {}
    for item in leases:
        plan = item.plan
        link = links.get(plan.lease_id) or land_delta.Link(plan.lease_id)
        waits = land_delta.link_block(link, out, links) or _fresh_dirt(plan, run.emit)
        stuck = None
        if waits:
            out[plan.lease_id] = land_delta.DEFERRED_HERE
            deferred.append(plan.lease_id)
            run.emit(waits)
            stuck = _take_back_group(link, links, landed, deferred, out, befores_of, run)
            if stuck is None:
                continue
        ctx = Context(plan.live, batch=True)
        before = git(plan.live, "rev-parse", "HEAD").stdout.strip()
        befores = {".": before}
        for key, sub, _shas in plan.subs:
            befores[key] = git(sub, "rev-parse", "HEAD").stdout.strip()
        befores_of[plan.lease_id] = befores
        rc = 1
        if stuck is None:
            rc = execute(
                plan,
                emit=run.emit,
                gen_cmd=kw["gen_cmd"],
                me="" if link.group else me,
                table=kw["table"],
                generators=kw["generators"],
                records_dir=kw["records_dir"],
                bench_unapplied=kw["bench_unapplied"],
                ctx=ctx,
            )
        if stuck is not None or run.step("picks %s" % plan.lease_id, rc):
            if stuck is None and ctx.picks_done:
                why = "landed every pick and a later step of it failed, so its commits stay"
            elif stuck is None:
                rolled, paths = _roll_back(plan, befores, run)
                if rolled:
                    _drop_skipped(ctx, run.emit)
                    deferred.append(plan.lease_id)
                    out[plan.lease_id] = land_delta.DEFERRED_HERE
                    run.emit(_deferred_line(plan.lease_id, paths))
                    stuck = _take_back_group(link, links, landed, deferred, out, befores_of, run)
                    if stuck is None:
                        continue
                else:
                    why = "stopped at a pick and is not rolled back (the step above names why), so what it landed stays; no pick is left in progress unless an `abort-pick` step failed"
            if stuck is not None:
                plan = stuck
                why = (
                    "is a landed member of group %s, whose lease %s was deferred, and could not be taken back (the step above names why), so the group is landed in part"
                    % (link.group, item.plan.lease_id)
                )
            run.emit(
                "stop: lease %s %s; no later lease is picked and nothing is checked"
                % (plan.lease_id, why)
            )
            if landed:
                names = " ".join(x.item.plan.lease_id for x in landed)
                run.emit(
                    "stop: lease(s) %s are landed and not checked, ticked or collected; settle lease %s, "
                    "then check them (`%s --paths <their paths>`), run `./run.sh worktree land <id> --all --me <me>` "
                    "and `./run.sh worktree gc --id <id> --write` for each"
                    % (names, plan.lease_id, NARROW)
                )
            return landed, deferred, True
        after = git(plan.live, "rev-parse", "HEAD").stdout.strip()
        changed = git(
            plan.live, "diff", "--name-only", "--no-renames", "%s..%s" % (before, after)
        ).stdout.split()
        run.notes.extend(ctx.notes)
        landed.append(_Landed(item, ctx, _lease_messages(plan), changed, after))
    for entry in landed if me else ():
        plan = entry.item.plan
        if not (links.get(plan.lease_id) or land_delta.Link("")).group:
            continue
        marks = Runner(run.emit)
        marks.landed = entry.ctx.landed
        _mark_reviews(plan, marks, me)
        run.notes.extend(marks.notes)
        if marks.rc:
            run.rc = 1
            run.emit(
                "stop: lease %s landed every pick with its group and a review mark of it failed, so its commits stay; nothing is checked"
                % plan.lease_id
            )
            return landed, deferred, True
    return landed, deferred, False


def _in_group(entry, link, links) -> bool:
    other = links.get(entry.item.plan.lease_id)
    return bool(link.group) and other is not None and other.group == link.group


def _take_back_group(link, links, landed, deferred, out, befores_of, run):
    """Take the landed members of `link`'s group back out of the checkout, newest first, after a member of it was deferred: each leaves `landed`, joins `deferred` and `out`, and is named in a `deferred:` line. None when every one is back (or the lease is in no group); else the plan of the member whose rollback was refused or failed, with its step line printed, which stays landed."""
    for mate in reversed([x for x in landed if _in_group(x, link, links)]):
        plan = mate.item.plan
        rolled, _paths = _roll_back(plan, befores_of[plan.lease_id], run)
        if not rolled:
            return plan
        _drop_skipped(mate.ctx, run.emit)
        landed.remove(mate)
        deferred.append(plan.lease_id)
        out[plan.lease_id] = land_delta.DEFERRED_HERE
        run.emit(
            land_delta.group_line(plan.lease_id, link.group, link.lease, land_delta.DEFERRED_HERE)
        )
    return None


def _deferred_line(lease_id, paths):
    """The `deferred:` line of a lease rolled back out of the batch: its conflicted paths and the refresh that stops the rebase inside the lease tree, or, with no conflicted path, a pointer to the stop line that names why."""
    if paths:
        return (
            "deferred: lease %s: %s; its picks are taken back and the next lease goes on. Once this batch ends, "
            "`./run.sh worktree refresh %s --resolve` stops the rebase on those paths inside the lease tree; "
            "settle them there, run the same command again, and the lease lands with the next batch"
            % (lease_id, " ".join(paths), lease_id)
        )
    return (
        "deferred: lease %s: no conflicted path (its stop line above names why); its picks are taken back "
        "and the next lease goes on" % lease_id
    )


# ---------------------------------------------------------------- the batch cycle (big-batch landing, operator rulings 2026-12-04)
#
# One cycle judges a whole batch: each lease's accept commands, once per distinct command and each in its package directory, then ONE run of the touched gates T over the landed tree, read against the cached base of the green marker so only a NEW red counts. Nothing is bisected: a new red belongs to the leases whose paths select that gate (`land_delta.settle`). A run that was killed reads UNJUDGED and its unfinished gates run once more. No gate runs under the land lock.


class GateCommands(NamedTuple):
    """The runner commands of a batch and the two files its carry rules live in.
    `select` prints the touched set of the `--paths` appended to it as one JSON document (`ids`) and runs nothing; `only` runs the gates named after `--only`, with `--json` and an incremental `--report-file`.
    `lock` and `exempt` are the gate lock and carry-exempt.json, relative to the checkout, read by `Gates.uncached`; both "" is a runner that declares no gate uncarriable (a test's stand-in).
    `receipts` prints, as one JSON document, the gates whose trace receipt matches their lock entry and leaf closure (`valid`, scripts/ci-runner/trace-receipt.ts), read by `Gates.receipted`; "" is a runner that names no receipt command, under which every gate counts as receipted and the batch says so (a test's stand-in).
    `pinned` runs the `only` form in a private copy pinned at a commit: `<pinned> <sha> -- --only ...` (scripts/ci-runner/quick-clone.ts `--land-base`), so the base run reads that commit whatever another land does to the checkout meanwhile; it exits `PINNED_UNAVAILABLE` with no report when the copy cannot be set up. "" is a runner that names no pinned form (a test's stand-in, and the default), under which the base runs in the checkout as before."""

    select: str = "npx tsx scripts/ci-runner/run.ts --narrow --touched --print --json"
    only: str = "npm run ci --"
    lock: str = "scripts/ci-runner/gates.lock.json"
    exempt: str = policy_rel("carry-exempt.json")
    receipts: str = "npx tsx scripts/ci-runner/trace-receipt.ts --valid --json"
    pinned: str = ""
    # QS1 of PLAN-land-queue-speed-2.md: with a `pinned` form, read the base after the picks and only for the gates red there (`_lazy_base`), in a copy pinned at the pre-pick HEAD; no base gate runs before the picks. False (a test's stand-in, and the default) keeps the eager base.
    lazy_base: bool = False
    # Put before the `only` form and a narrow run, so a landing's gate run waits its turn (core_lease.py `full-run`); `pinned` carries its own. "" is a runner with no queue (a test's stand-in, and the default). The solo runs of land_confirm.py read `only` alone: they rerun single gates side by side and are no full run.
    turn: str = ""


# scripts/ci-runner/quick-clone.ts LAND_BASE_UNAVAILABLE_EXIT: the pinned copy could not be set up and nothing ran.
PINNED_UNAVAILABLE = 75
# The batch's gate runs (the base, the cycle, the blame halving) take ci:quick's CPU share in the heavy pool (`REDIACC_SCOPE_CPU_WEIGHT`, read by lease_weight.py), so a landing is not starved by the lease runs beside it; `REDIACC_RUN_WEIGHT` is the run's weight in the shared core grant, read by core_lease.py at run registration, so a gate run is not held to one floor's share of the cores either.
CPU_WEIGHT_PREFIX = "REDIACC_SCOPE_CPU_WEIGHT=1000 REDIACC_RUN_WEIGHT=16 "
# Every gate run of a landing waits its turn and goes before a waiting push check (core_lease.py `full-run`): one full check run at a time on this machine.
CORE_LEASE_REL = ".ci/rediacc_ci/core_lease.py"
FULL_RUN = "python3 %s full-run --kind land -- " % CORE_LEASE_REL
# Read at call time, so a test of a caller (`worktree_lease`) plants its own.
GATES = GateCommands(
    only=CPU_WEIGHT_PREFIX + "npm run ci --",
    pinned=CPU_WEIGHT_PREFIX
    + FULL_RUN
    + "python3 .ci/rediacc_ci/dev/lease_weight.py --heavy . npx tsx scripts/ci-runner/quick-clone.ts --land-base",
    lazy_base=True,
    # `env`, because the `only` form starts with assignments and full-run takes a command.
    turn=FULL_RUN + "env ",
)
GREEN_MARKER = "rediacc-land-green.json"
# The one gate that reads the change set itself and runs less for a smaller one (scripts/gates/check-guard-mutations.ts `changeSet`).
SCOPED_GATE = "check:ci-guard-mutations-hooks"
BRIEFS_DIR = "rediacc-land-briefs"
REPORT_FILE = "rediacc-land-report.%d.jsonl"
# scripts/ci-runner/report.ts REPORT_VERSION: a `run` row of another version is not read.
REPORT_VERSION = 1
SELECT_TIMEOUT = 300.0
# Paths per select call, so one `bash -c` argument stays far below the kernel's 128 KiB limit.
SELECT_CHUNK = 200
SHARD_OUTPUTS = (".ci/config/shards/*.json",)
GITLINK_MODE = "160000"
# A repair lease names the open area it closes, so the red limit lets it (and the leases waiting on that area) land: `Land-Repair: pkg:private/account`, or `Land-Repair: all`.
LAND_REPAIR_RE = re.compile(r"^Land-Repair:\s*(\S+)\s*$", re.MULTILINE)
REPAIR_ALL = "all"
# `land --queue <id>... --repair <area>` marks a lease the repair of an open area without a commit: the queue hands the batch `{lease id: area}` as JSON in this variable, and the batch reads it exactly like that lease's `Land-Repair:` trailer.
LAND_REPAIR_ENV = "REDIACC_LAND_REPAIR"


def flagged_repairs(text):
    """`{lease id: area}` from the text of `LAND_REPAIR_ENV` (empty text is no repair). Raises ValueError naming what is wrong, so a mangled value refuses the batch instead of landing leases into an area under the red limit unmarked."""
    if not (text or "").strip():
        return {}
    try:
        doc = json.loads(text)
    except ValueError as exc:
        raise ValueError("%s is not JSON (%s)" % (LAND_REPAIR_ENV, exc)) from None
    if not isinstance(doc, dict) or not all(
        isinstance(k, str) and k and isinstance(v, str) and v for k, v in doc.items()
    ):
        raise ValueError(
            "%s holds %r, not a {lease id: area} object of non-empty strings"
            % (LAND_REPAIR_ENV, text)
        )
    return dict(doc)


WORKTREES_REL = pathlib.PurePath(".claude", "worktrees")


class SelectError(RuntimeError):
    """The touched set of a path list could not be read, so nothing can be judged against it."""


class GateRun(NamedTuple):
    """One `--only` run read back. `verdicts` is `{gate: status}` of the gates that settled, None when neither the report file nor the `--json` report could be read; `finished` is False for a killed or timed-out run and for a report without its `end` row. A timed-out run is never run again: its limit would only be paid twice."""

    verdicts: dict | None
    findings: dict
    rc: int
    finished: bool
    why: str = ""
    timed_out: bool = False
    pinned: str = ""
    # The run settled no gate within `GATE_STALL` and was stopped (`_gate_bash`): no verdict, and unlike a timeout it is run once more (`_gate_cycle`).
    stalled: bool = False


def marker_path(live) -> pathlib.Path:
    """`<git-common-dir>/rediacc-land-green.json` of the checkout `live`: the green marker a batch reads its cached base from and `proof_cycle --at green` pins to."""
    return land_lock_path(live).with_name(GREEN_MARKER)


def read_report(text):
    """`(verdicts, findings, ended)` of a `--report-file` (JSON lines: a `run` row, one `gate` row per settled gate, an `end` row). `verdicts` is None without a `run` row of this version; a row cut mid-write is skipped. Nothing here turns a missing row into a verdict."""
    verdicts, findings, ended, opened = {}, {}, False, False
    for line in (text or "").splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if not isinstance(row, dict):
            continue
        if row.get("t") == "run":
            if row.get("v") != REPORT_VERSION:
                return None, {}, False
            opened = True
        elif (
            row.get("t") == "gate"
            and isinstance(row.get("id"), str)
            and isinstance(row.get("status"), str)
        ):
            verdicts[row["id"]] = row["status"]
            keys = row.get("findings")
            if isinstance(keys, list):
                findings[row["id"]] = tuple(k for k in keys if isinstance(k, str))
        elif row.get("t") == "end" and isinstance(row.get("exitCode"), int):
            ended = True
    return (verdicts if opened else None), findings, ended


def _receipt_ids(text):
    """`(valid ids, receipt count, stale ids)` of the last stdout line that is a JSON document with a `valid` list of strings, an integer `receipts` and a `stale` object of string reasons (scripts/ci-runner/trace-receipt.ts `--valid --json`), or None. `stale` names the gates that hold a receipt which no longer matches: the green carry with no receipt (`_batch_base`) must still refuse them (review 0f70dcc6.1), so a document without it is no document."""
    for line in reversed((text or "").splitlines()):
        if not line.startswith("{"):
            continue
        try:
            doc = json.loads(line)
        except ValueError:
            continue
        if not isinstance(doc, dict):
            continue
        valid, count, stale = doc.get("valid"), doc.get("receipts"), doc.get("stale")
        if (
            isinstance(valid, list)
            and all(isinstance(i, str) for i in valid)
            and isinstance(count, int)
            and isinstance(stale, dict)
            and all(isinstance(k, str) and isinstance(v, str) for k, v in stale.items())
        ):
            return frozenset(valid), count, frozenset(stale)
    return None


def _select_ids(text):
    """The `ids` of the last stdout line that is a JSON document naming them, or None."""
    for line in reversed((text or "").splitlines()):
        if not line.startswith("{"):
            continue
        try:
            doc = json.loads(line)
        except ValueError:
            continue
        ids = doc.get("ids") if isinstance(doc, dict) else None
        if isinstance(ids, list) and all(isinstance(i, str) for i in ids):
            return ids
    return None


# The gates without a declared input that a batch still leaves out, because one run costs minutes or needs an image, a browser or the network. The full lane runs them.
WHOLE_TREE_HEAVY = frozenset(
    {
        "check:ci-pytest",
        "check:ci-lint-scope-coverage",
        "check:ci-browser-smoke",
        "check:ci-anchor-integrity",
        "check:ci-renet-govulncheck",
        "check:ci-docker-image-freshness",
        "check:ci-proxy-license-e2e",
        "check:ci-proxy-go-unit",
        "check:ci-proxy-image-smoke",
        "check:ci-proxy-wrangler-dev-e2e",
    }
)


def reads_whole_tree(row) -> bool:
    """A lock row of a gate that declares no `paths`, `lists` or `names` and is not `ciOnly`, so the runner's touched set never names it (quick-select.ts `readsWholeTree`)."""
    return bool(row.get("gate")) and not any(
        row.get(key) for key in ("paths", "lists", "names", "ciOnly")
    )


class Gates:
    """The runner as a batch uses it: `selects` (cached per path list, so the delta module may ask per lease and per file) and `run_only`. `base_runs` and `cycle_runs` count the gate runs of each kind."""

    def __init__(self, live, commands, emit):
        self.live, self.commands, self.emit = live, commands, emit
        self.cache: dict = {}
        self.base_runs = 0
        self.cycle_runs = 0
        self.report = land_lock_path(live).with_name(REPORT_FILE % os.getpid())
        self._uncached = None
        self._keep: frozenset = frozenset()
        self._receipted = None
        self._own = None
        self._scope_base = ""

    def scope_to(self, marker) -> None:
        """Count the change `SCOPED_GATE` judges from the newest commit the green marker holds that gate `ok` at, through `CI_RUNNER_BASE`. Without it the gate counts from the last push, and on a branch with thousands of unpushed commits that is every guard in every run. A gate the marker holds red, or not at all, gets no base and runs in full."""
        self._scope_base = land_delta.green_at(marker, SCOPED_GATE)

    def receipted(self):
        """`(gate ids, receipt count, problem, stale ids)`: the gates whose trace receipt matches their current lock entry and leaf closure, read once from the `receipts` command, and the gates whose receipt no longer matches (another tree, lock entry, judge or format). `problem` names a command that failed or printed no document, and both id sets are then None: the caller carries no cached status. A runner whose `receipts` is "" returns `(None, 0, "", None)`, every gate receipted (a test's stand-in), which the caller names."""
        if self._receipted is None:
            if not self.commands.receipts:
                self._receipted = (None, 0, "", None)
            else:
                done = _bash(self.live, self.commands.receipts, timeout=SELECT_TIMEOUT)
                read = _receipt_ids(done.stdout) if done.returncode == 0 else None
                if read is None:
                    tail = (done.stderr or done.stdout).strip()[-TAIL:]
                    self._receipted = (
                        None,
                        0,
                        "the trace receipts could not be read: `%s` exited %d and printed no receipt document: %s"
                        % (self.commands.receipts, done.returncode, tail),
                        None,
                    )
                else:
                    self._receipted = (read[0], read[1], "", read[2])
        return self._receipted

    def uncached(self):
        """`(gate ids, problem)`: the gates no green marker may carry (`land_delta.uncached_gates` over the checkout's `lock` and `exempt` files), read once. `problem` names a file that could not be read, and the gate ids are then None: the caller drops the whole cache rather than guess which gates it may trust."""
        rows, kinds, problem = self._carry_rules()
        if problem:
            return None, problem
        return land_delta.uncached_gates(rows, list(kinds)), ""

    def outside(self):
        """`(gate ids, problem)`: the gates whose red no lease can repair (`land_delta.outside_state_gates` over the same two files), so they hold no lease; `problem` and None as in `uncached`, and the caller then lets every open area hold."""
        rows, kinds, problem = self._carry_rules()
        if problem:
            return None, problem
        return land_delta.outside_state_gates(rows, kinds), ""

    def own(self):
        """`(selects, problem)`: `land_delta.own_selects` over `selects`, the checkout's `GLOBAL_INPUTS` (scripts/ci-runner/input-hash.ts, parsed by `gate_model.global_inputs`) and the declared `paths` and `leaves` of the lock rows, read once; the red limit and the blame use it so a global input holds and blames only behind the gates that declare it. `problem` names what could not be read, and `selects` is then the runner's own, every global input holding as before. A runner that names no gate lock (a test's stand-in, as in `_carry_rules`) declares no global input, so its `selects` is returned with no problem."""
        if self._own is None and not self.commands.lock:
            self._own = (self.selects, "")
        if self._own is None:
            rows, _kinds, problem = self._carry_rules()
            globs = []
            if not problem:
                try:
                    globs = gate_model.global_inputs(pathlib.Path(self.live))
                except SystemExit as exc:
                    problem = str(exc)
            if problem or not globs:
                self._own = (self.selects, problem or "no GLOBAL_INPUTS were read")
            else:
                declared = {
                    row["id"]: tuple(row.get("paths") or ()) + tuple(row.get("leaves") or ())
                    for row in rows
                    if isinstance(row, dict) and isinstance(row.get("id"), str)
                }

                def is_global(path):
                    return any(gate_model.match_glob(g, path) for g in globs)

                def declares(path):
                    return [
                        gate
                        for gate, globs_of in declared.items()
                        if any(gate_model.match_glob(g, path) for g in globs_of)
                    ]

                self._own = (land_delta.own_selects(self.selects, is_global, declares), "")
        return self._own

    def _carry_rules(self):
        """`(gate rows, {exempt id: kind}, problem)` of the checkout's `lock` and `exempt` files, read once; neither file named is a runner that declares no rule (a test's stand-in)."""
        if self._uncached is None:
            if not (self.commands.lock or self.commands.exempt):
                self._uncached = ([], {}, "")
            elif not (self.commands.lock and self.commands.exempt):
                # One file named and not the other is a broken runner, never the checkout directory read as a file (review 32454e61.3).
                self._uncached = (
                    [],
                    {},
                    "the carry rules name %s but not %s"
                    % (
                        ("the gate lock", "the exempt file")
                        if self.commands.lock
                        else ("the exempt file", "the gate lock")
                    ),
                )
            else:
                self._uncached = self._read_carry_rules()
        return self._uncached

    def _read_carry_rules(self):
        try:
            rows = json.loads((pathlib.Path(self.live) / self.commands.lock).read_text("utf-8"))
            doc = json.loads((pathlib.Path(self.live) / self.commands.exempt).read_text("utf-8"))
            kinds = {e["id"]: e.get("kind") for e in doc["exempt"]}
            if not isinstance(rows, list) or not all(isinstance(i, str) for i in kinds):
                raise ValueError("not a list of gate rows and exempt ids")
            keep = land_delta.landing_kept(doc["exempt"])
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
            return (
                [],
                {},
                "the carry rules (%s, %s) could not be read: %s"
                % (self.commands.lock, self.commands.exempt, exc),
            )
        self._keep = keep
        return rows, kinds, ""

    def landing(self, ids):
        """`ids` in their order less the network and clock gates a landing never runs (`land_delta.landing_gates` over the checkout's carry rules; a row carrying `"landing": "keep"` stays). Carry rules that cannot be read drop nothing."""
        kinds = self._carry_rules()[1]
        return land_delta.landing_gates(ids, kinds, self._keep)

    def whole_tree(self):
        """The gates no path selects, because they declare no input, less `WHOLE_TREE_HEAVY` and the gates a landing never runs. A batch runs each once, so a red of theirs is seen when it lands."""
        rows = self._carry_rules()[0]
        ids = [r["id"] for r in rows if isinstance(r, dict) and reads_whole_tree(r)]
        return self.landing([i for i in ids if i not in WHOLE_TREE_HEAVY])

    def selects(self, paths):
        """The gate ids the runner's touched set names for `paths`, in the runner's order, less the gates a landing never runs (`landing`)."""
        key = tuple(sorted({p for p in paths if p}))
        if key not in self.cache:
            found: dict = {}
            for start in range(0, len(key), SELECT_CHUNK):
                found.update(dict.fromkeys(self._select(key[start : start + SELECT_CHUNK])))
            self.cache[key] = self.landing(found)
        return self.cache[key]

    def _select(self, chunk):
        command = "%s --paths %s" % (self.commands.select, " ".join(shlex.quote(p) for p in chunk))
        done = _bash(self.live, command, timeout=SELECT_TIMEOUT)
        ids = _select_ids(done.stdout) if done.returncode == 0 else None
        if ids is None:
            tail = (done.stderr or done.stdout).strip()[-TAIL:]
            raise SelectError(
                "`%s --paths <%d path(s)>` exited %d and named no touched set: %s"
                % (self.commands.select, len(chunk), done.returncode, tail)
            )
        return ids

    def run_only(self, ids, at="", fallback=True) -> GateRun:
        """One run of `ids`, read from its report file (the `--json` report on stdout when the file is not there). With `at` (a commit) and a runner that names a `pinned` form, the run reads a private copy pinned at that commit and the result's `pinned` names it; a copy that cannot be set up (`PINNED_UNAVAILABLE` and no report) is named in one `base:` line and the run goes to the checkout instead, `pinned` empty. With `fallback` False (the lazy base after the picks, `_lazy_base`) such a copy's unavailable result is returned as it is, `pinned` empty, and nothing runs in the checkout."""
        if at and self.commands.pinned:
            done = self._run_only(ids, "%s %s --" % (self.commands.pinned, shlex.quote(at)))
            if not (done.rc == PINNED_UNAVAILABLE and done.verdicts is None):
                return done._replace(pinned=at)
            if not fallback:
                # QS1: a lazy base read after the picks has no checkout to fall back to, since the checkout now holds the picks; the caller reads such a gate UNJUDGED.
                return done
            self.emit(
                "base: the copy pinned at %s could not be set up, so these %d gate(s) run in the checkout: %s"
                % (at[:12], len(ids), done.why)
            )
        # A pinned base run above keeps the gate's own base: it answers whether the tree before the picks was red at all.
        scoped = self._scope_base if SCOPED_GATE in ids else ""
        return self._run_only(
            ids,
            ("CI_RUNNER_BASE=%s " % shlex.quote(scoped) if scoped else "")
            + _turn(self.live, self.commands)
            + self.commands.only,
        )

    def _run_only(self, ids, prefix) -> GateRun:
        self.report.unlink(missing_ok=True)
        command = "%s --only %s --json --report-file %s" % (
            prefix,
            ",".join(ids),
            shlex.quote(str(self.report)),
        )
        log_path = gates_log_path(self.live)
        self.emit("note: the runner's output of this gate run is copied to %s" % log_path)
        bound = stall_bound(self.live, ids, getattr(self.commands, "lock", ""))
        done = _gate_bash(self.live, command, self.report, log_path, stall=bound)
        stalled = bool(getattr(done, "stalled", False))
        rc, was_killed = land_preflight.killed_rc(done.returncode)
        try:
            verdicts, findings, ended = read_report(self.report.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            verdicts, findings, ended = None, {}, False
        if verdicts is None:
            verdicts, findings = gate_verdicts(done.stdout), {}
            ended = verdicts is not None
        self.report.unlink(missing_ok=True)
        if _timed_out(done):
            why = "timed out and was stopped"
        elif stalled and getattr(done, "stalled_start", False):
            why = (
                "printed its core lease line and started no gate within %d s after it (the start bound: REDIACC_LAND_GATE_START) and was stopped as stalled; its output is in %s"
                % (GATE_START, log_path)
            )
        elif stalled:
            why = (
                "settled no gate within %d s (the run's stall bound: REDIACC_LAND_GATE_STALL, or %.1f x its slowest gate's expected wall) and was stopped as stalled; its output is in %s"
                % (bound, GATE_STALL_FACTOR, log_path)
            )
        elif was_killed:
            why = "was killed (rc %d)" % rc
        elif verdicts is None:
            tail = (done.stderr or "").strip()[-TAIL:]
            why = "left no report that can be read (rc %d)%s" % (rc, ": %s" % tail if tail else "")
        elif not ended:
            why = "left a report without its end row (rc %d)" % rc
        else:
            why = ""
        return GateRun(verdicts, findings, rc, not why, why, _timed_out(done), stalled=stalled)


def _unjudge(cycle, gates):
    """`cycle` with `gates` moved out of every verdict and into `unjudged`."""
    moved = set(gates)
    if not moved:
        return cycle

    def keep(ids):
        return tuple(g for g in ids if g not in moved)

    named = set(cycle.new_red + cycle.known_red + cycle.open_red + cycle.green + cycle.unjudged)
    return land_delta.Cycle(
        keep(cycle.new_red),
        keep(cycle.known_red),
        keep(cycle.open_red),
        keep(cycle.green),
        tuple(sorted(set(cycle.unjudged) | (moved & named))),
        cycle.was_killed,
    )


def _is_gitlink(live, rev, path) -> bool:
    return git(live, "ls-tree", rev, "--", path).stdout.startswith(GITLINK_MODE)


def _diff_paths(live, old, new="HEAD"):
    """The paths changed between two console commits, repository-relative. A moved gitlink is followed into its submodule, so the files changed there are named under `private/<name>/` beside the gitlink itself; a submodule git cannot diff keeps the gitlink alone."""
    found = []
    for name in git(live, "diff", "--name-only", "--no-renames", old, new).stdout.splitlines():
        found.append(name)
        if not _is_gitlink(live, new, name):
            continue
        before = git(live, "rev-parse", "-q", "--verify", "%s:%s" % (old, name)).stdout.strip()
        after = git(live, "rev-parse", "-q", "--verify", "%s:%s" % (new, name)).stdout.strip()
        if not before or not after:
            continue
        inner = git(pathlib.Path(live) / name, "diff", "--name-only", "--no-renames", before, after)
        found += ["%s/%s" % (name, p) for p in inner.stdout.splitlines()]
    return found


def _lease_paths(plan):
    """The paths a lease's picks change, read before they land: each console commit's files, each submodule commit's files under the submodule's path, and the gitlink of every submodule it bumps."""
    found = set()
    for sha in plan.console:
        out = git(plan.live, "diff-tree", "--no-commit-id", "--name-only", "-r", sha).stdout
        found.update(out.splitlines())
    for key, sub, shas in plan.subs:
        if not shas:
            continue
        prefix = key.rstrip("/")
        found.add(prefix)
        for sha in shas:
            out = git(sub, "diff-tree", "--no-commit-id", "--name-only", "-r", sha).stdout
            found.update("%s/%s" % (prefix, p) for p in out.splitlines())
    return sorted(found)


def _lease_shas(plan):
    return [*(s for _k, _d, shas in plan.subs for s in shas), *plan.console]


def _git_file(cwd, name) -> pathlib.Path:
    path = pathlib.Path(git(cwd, "rev-parse", "--git-path", name).stdout.strip() or name)
    return path if path.is_absolute() else pathlib.Path(cwd) / path


def _index_holders(cwd):
    """The live git processes working in `cwd`, without those inside a lease tree under it: a lease has its own index."""
    leases = str((pathlib.Path(cwd) / WORKTREES_REL).resolve())
    found = []
    for pid in land_preflight.live_git_pids(cwd):
        try:
            where = os.readlink("/proc/%d/cwd" % pid)
        except OSError:
            where = ""
        if not (where == leases or where.startswith(leases + os.sep)):
            found.append(pid)
    return found


def _preflight_locks(dirs, emit) -> bool:
    """The index lock of each checkout, before any run. A stale one (0 bytes or old, no live git in the checkout) is removed once with a note; one still held after the `LOCK_WAITS` (a peer's git usually lets go within a second), or a fresh one nobody is seen holding, stops the batch with one line. True when the batch may go on."""
    clear = True
    for cwd in dirs:
        path = _git_file(cwd, "index.lock")
        for wait in (*LOCK_WAITS, None):
            verdict = land_preflight.lock_verdict(path, lambda cwd=cwd: _index_holders(cwd))
            if verdict.kind in ("none", "stale") or wait is None:
                break
            SLEEP(wait)
        note = land_preflight.clear_stale_lock(path, verdict)
        if note:
            emit(note)
            clear = clear and not path.exists()
        elif verdict.kind != "none":
            emit(verdict.line)
            clear = False
    return clear


def _checkout_status(live, subs):
    """The uncommitted paths of the console checkout and of each submodule checkout in `subs` (`{key: dir}`), repository-relative. A submodule's own row in the console status is left out: its paths are named one by one."""
    keys = {key.rstrip("/") for key in subs}
    found = [p for p in _status_paths(live) if p.rstrip("/") not in keys]
    for key, sub in subs.items():
        found += ["%s/%s" % (key.rstrip("/"), p) for p in _status_paths(sub)]
    return found


def _generator_artifacts(live, paths):
    """The registry artifacts `_generate` would run for a change of `paths`."""
    chosen = []
    for artifact in _registry(live).get("artifacts", []):
        inputs, skip = artifact.get("inputs", []), artifact.get("inputs_exclude", [])
        if not artifact.get("generator") or artifact.get("hand_reviewed"):
            continue
        if artifact.get("deterministic") is False:
            continue
        if str(artifact["generator"]).startswith(HAND_EDITED):
            continue
        if any(_matches(inputs, p) and not _matches(skip, p) for p in paths):
            chosen.append(artifact)
    return chosen


def _predicted_outputs(live, paths, every=()):
    """The tracked files the batch's generate and shard placement may rewrite, so their gates are in the base reading: the outputs of every artifact `paths` (console paths, as the generate step reads them) feeds, and the shard manifests when a test file lands (`every` adds the paths inside the submodules)."""
    globs = [g for a in _generator_artifacts(live, paths) for g in a.get("outputs", [])]
    if any(TEST_PATH_RE.search(p) for p in (*paths, *every)):
        globs += SHARD_OUTPUTS
    if not globs:
        return []
    tracked = git(live, "ls-files").stdout.splitlines()
    return [p for p in tracked if _matches(globs, p)]


def _console_paths(plan):
    """The paths a lease's picks change as the console's own diff will name them: each console commit's files and the gitlink of every submodule it bumps. This is what the generate step matches against the registry's inputs."""
    found = {key.rstrip("/") for key, _d, shas in plan.subs if shas}
    for sha in plan.console:
        out = git(plan.live, "diff-tree", "--no-commit-id", "--name-only", "-r", sha).stdout
        found.update(out.splitlines())
    return sorted(found)


def _cascade_artifacts(live, paths):
    """`_generator_artifacts` plus every artifact the later generate rounds reach: one that reads a tracked output of an artifact already chosen (`command-tree` feeding `cli-docs`), repeated until no new one joins, as `_generate` does round by round. Every tracked output of a chosen artifact counts as moved: whether a generator changes its output is known only by running it, so the preflight over-approximates and may defer a lease for a dirty input a round would not reach, which is the safe side (the generate step would stop after the picks)."""
    chosen = _generator_artifacts(live, paths)
    tracked = None
    while True:
        outputs = [g for a in chosen for g in a.get("outputs", [])]
        if tracked is None and outputs:
            tracked = git(live, "ls-files").stdout.splitlines()
        moved = [p for p in tracked or [] if _matches(outputs, p)]
        more = [a for a in _generator_artifacts(live, [*paths, *moved]) if a not in chosen]
        if not more:
            return chosen
        chosen += more


def _dirty_inputs(live, status, paths):
    """`(held, rewritten)` of the uncommitted paths of `status` that are inputs of an artifact a change of `paths` regenerates. `held` would stop the generate step after the picks; `rewritten` are the generator's own outputs among them (`_own_outputs`), which the generate step rewrites and commits, so they defer nothing."""
    artifacts = _cascade_artifacts(live, paths)
    found = tuple(
        dict.fromkeys(
            p
            for a in artifacts
            for p in status
            if _matches(a.get("inputs", []), p) and not _matches(a.get("inputs_exclude", []), p)
        )
    )
    rewritten = tuple(_own_outputs(artifacts, found))
    return tuple(p for p in found if p not in rewritten), rewritten


def _dirt_line(name, paths):
    """The `deferred:` line of a lease the checkout's uncommitted work blocks. The reason names the paths between parentheses, which the queue reads (`land_queue.DIRT_RE`) to queue the lease again once they are clean."""
    return "deferred: lease %s: %s (%s); nothing of it was picked" % (
        name,
        land_preflight.DIRT_REASON,
        " ".join(paths),
    )


def _fresh_dirt(plan, emit):
    """The `deferred:` line for a lease whose generator input became dirty after the preflight read the checkout (an editor in the main checkout while earlier leases of the batch were picked), or "". Read again right before the lease's picks, so a lease the generate step would stop on is deferred unpicked."""
    subs = {key: sub for key, sub, shas in plan.subs if shas}
    held, _rewritten = _dirty_inputs(
        plan.live, _checkout_status(plan.live, subs), _console_paths(plan)
    )
    if not held:
        return ""
    emit("stop: dirty generator input: %s (lease %s)" % (" ".join(held), plan.lease_id))
    return _dirt_line(plan.lease_id, held)


def _preflight(leases, paths_of, run):
    """`(leases that may land, deferred ids, stopped)`. One `stop:` line per cause before any run. An index lock stops the batch. A dirty overlap between the checkout and a lease's planned paths, and an uncommitted input of a generator the lease's picks would run, defer that lease alone, so the generate step of the rest finds nothing uncommitted. An uncommitted output the generator itself reads back defers nothing and is named in one note."""
    emit = run.emit
    live = leases[0].plan.live
    subs = {key: sub for item in leases for key, sub, shas in item.plan.subs if shas}
    if not _preflight_locks([live, *subs.values()], emit):
        return [], [], True
    status = _checkout_status(live, subs)
    for key, sub in subs.items():
        if _status_paths(sub):
            emit(
                "note: submodule checkout %s holds uncommitted paths; only an overlap with a planned path stops a lease"
                % key
            )
    kept, deferred = [], []
    said: set = set()
    for item in leases:
        name = item.plan.lease_id
        inputs, rewritten = _dirty_inputs(live, status, _console_paths(item.plan))
        found = land_preflight.preflight_lines(status, paths_of[name], generator_inputs=inputs)
        if not found and set(rewritten) - said:
            said.update(rewritten)
            emit(
                "note: %s is a generated output left uncommitted in the checkout; the batch's generate rewrites it and commits it"
                % " ".join(rewritten)
            )
        if not found:
            kept.append(item)
            continue
        deferred.append(name)
        for line in found:
            emit("%s (lease %s)" % (line, name))
        emit(
            _dirt_line(name, sorted({p for line in found for p in land_preflight.line_paths(line)}))
        )
    return kept, deferred, False


# ---------------------------------------------------------------- lease links (operator ruling #d0255524, incident #b69d4981)
#
# `Depends-On-Lease: <id>` and `Land-Group: <name>` trailers of a lease's commits; `land_delta.hold_linked` decides from them, and the two readers below supply what it cannot see: the leases outside the batch.


def lease_unlanded(live, lease_id):
    """`[(repo tree, sha)]` the lease still has to land, read by the reader `land` itself picks with (`worktree_lease._repo_plan`: the Stop hook's patch-id and `-x` reading of the head and the pin against the live tip, superseded rows included), or None when the lease has no record under `<live>/.git/rediacc-worktrees/`, the record cannot be read or parsed, or that reader refuses (`LeaseRefusedError`, a `RuntimeError`): the caller then reads the plain history, which counts every commit the tree holds and so never reads a lease landed that is not.
    A repository `_repo_plan` reads as holding nothing (its tree or live checkout gone, or no live tip with the tree's head still at its base) is a definite answer, not an unknown one: a lease all of whose repositories hold nothing reads `[]`, landed (review a6d93bac.1). The queue reads the record itself first (`land_queue.lease_tree_bases`, which raises on an unreadable one), so the None of an unreadable record falls back only in `_tree_unlanded`, never in an enqueue (review a6d93bac.4).
    One definition for the queue's `Depends-On-Lease` check and the enqueue's `Land-Repair:` areas: a lease whose picks landed under rewritten shas (a refresh or a conflict resolution after the pick) holds nothing here, as `land` reads it (worklist a43284ad: lease 808 held three leases deferred for good)."""
    wl = importlib.import_module("rediacc_ci.dev.worktree_lease")
    root = pathlib.Path(live)
    record_path = root / ".git" / wl.RECORD_DIR / ("%s.json" % lease_id)
    try:
        record = json.loads(record_path.read_text(encoding="utf-8"))
        found: list[Any] = []
        for key in [*sorted(k for k in record.get("base", {}) if k != "."), "."]:
            plan = wl._repo_plan(root, record, key)
            if plan is not None:
                tree, _tip, shas = plan
                found.extend((tree, sha) for sha in shas)
        return found
    except (OSError, ValueError, AttributeError, TypeError, RuntimeError, wl.LeaseRefusedError):
        return None


def _tree_unlanded(live, tree):
    """The messages of the commits a lease tree still has to land: `lease_unlanded` when the lease has a record, else per repository (the console, then each submodule the tree has checked out) every commit of the tree's HEAD that is not on the live HEAD and that no `-x` line there names. A tree or a repository git cannot read holds nothing here."""
    named = lease_unlanded(live, pathlib.Path(tree).name)
    if named is not None:
        return [git(repo, "log", "-1", "--format=%B", sha).stdout for repo, sha in named]
    listed = git(live, "config", "-f", ".gitmodules", "--get-regexp", r"^submodule\..*\.path$")
    subs = [line.split(None, 1)[1] for line in listed.stdout.splitlines() if " " in line]
    found: list[str] = []
    for rel in ("", *subs):
        here, there = pathlib.Path(live) / rel, pathlib.Path(tree) / rel
        if not (there / ".git").exists():
            continue
        head = git(there, "rev-parse", "-q", "--verify", "HEAD").stdout.strip()
        if not head:
            continue
        found.extend(
            git(here, "log", "-1", "--format=%B", sha).stdout
            for sha in git(here, "rev-list", head, "--not", "HEAD").stdout.split()
            if not picked_by_hand(here, sha)
        )
    return found


def _never_held(live, name):
    """True when lease `name` is held never (`worktree hold --never`): retired, it will not land, so a `Depends-On-Lease` on it holds nothing back (worklist #3090c862)."""
    hold = lease_snapshot.read_hold(live, name)
    return bool(hold and hold.get("never"))


def _outside_links(live, links):
    """`(pending, absent)` for `land_delta.hold_linked`: the dependencies named by `links` that are in no batch and whose lease tree still holds an unlanded commit, and per group name the leases outside the batch whose unlanded commits carry it. Lease trees are read only for the ids and the groups the batch names; a dependency with no tree on disk has landed and been collected."""
    root = pathlib.Path(live) / WORKTREES_REL
    wanted = {d for link in links.values() for d in link.depends} - set(links)
    pending = {
        name: land_delta.UNLANDED_ELSEWHERE
        for name in sorted(wanted)
        if (root / name).is_dir()
        and not _never_held(live, name)
        and _tree_unlanded(live, root / name)
    }
    groups = {link.group for link in links.values() if link.group}
    absent: dict = {}
    try:
        trees = sorted(d.name for d in root.iterdir() if d.is_dir()) if groups else []
    except OSError:
        trees = []
    for name in trees:
        if name in links:
            continue
        group = land_delta.link_of(name, _tree_unlanded(live, root / name)).group
        if group in groups:
            absent.setdefault(group, []).append(name)
    return pending, absent


def _hold_linked(live, leases, links, out, emit):
    """`(the leases to pick, in the order to pick them, the ids held)`: `land_delta.hold_linked` over the batch's links, one `deferred:` line per lease held. `out` are the ids the preflight and the red limit already deferred."""
    if not any(link.depends or link.group for link in links.values()):
        return leases, []
    pending, absent = _outside_links(live, links)
    # A dependency that sits in `out` but whose lease holds nothing unlanded (its commits landed by another batch or by hand) has landed, so it holds nothing back (worklist #4fef71b5).
    needed = {d for link in links.values() for d in link.depends}
    root = pathlib.Path(live) / WORKTREES_REL
    out = [
        name
        for name in out
        if name not in needed
        or not (root / name).is_dir()
        or (not _never_held(live, name) and _tree_unlanded(live, root / name))
    ]
    for dependency in sorted(needed):
        if _never_held(live, dependency):
            emit(
                "note: lease %s is held never (retired), so a `Depends-On-Lease` on it holds nothing back; its dependents land on their own picks"
                % dependency
            )
    order, held = land_delta.hold_linked(
        [item.plan.lease_id for item in leases],
        links,
        dict.fromkeys(out, land_delta.DEFERRED_HERE),
        pending,
        absent,
    )
    for line in held.values():
        emit(line)
    by_id = {item.plan.lease_id: item for item in leases}
    return [by_id[name] for name in order], list(held)


def _slug(area) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "-", area).strip("-") or "area"


def _brief_items(live, open_delta):
    """`{area: "repair brief <file>"}` for each open area whose brief file is there."""
    folder = land_lock_path(live).with_name(BRIEFS_DIR)
    found = {}
    for area in set(open_delta.values()):
        path = folder / ("%s.md" % _slug(area))
        if path.is_file():
            found[area] = "repair brief %s" % path
    return found


# A repair brief names only the commits its gate's own report ties to a finding (worklist #29d3123a). A path-selected lease is not a culprit: the brief of `check:ci-review-resolutions` blamed lease d778be9d-514 (only `package.json`) while its findings line read "none read from the report", and the Stop hook's `red-unrouted` check (.claude/hooks/stop/wl_checks.py) ordered that writer resumed for a red it did not cause. A finding key ties a lease when it names a path the lease changed; keys carry plan paths, files and rule ids, never shas (scripts/ci-runner/findings.ts). The `writers:` line of an untied brief holds no agent id, so the hook reads it as nobody to resume.
UNTIED_LEASES_PREFIX = "leases: none tied to a finding"
UNTIED_LEASES_LINE = UNTIED_LEASES_PREFIX + " (selected by path only: %s)"
UNTIED_COMMITS_LINE = "commits: none tied to a finding"
UNTIED_WRITERS_LINE = (
    "writers: none -- the report ties no finding to a commit of the batch; no writer is resumed"
)
NO_FINDINGS_TEXT = "none read from the report"
_PATH_EDGE = r"A-Za-z0-9_\-"


def key_names_path(key, path) -> bool:
    """True when the finding key `key` names `path` whole: not inside a longer name on either side."""
    if not path:
        return False
    found = re.search(
        r"(?<![%s./])%s(?![%s]|\.[A-Za-z0-9])" % (_PATH_EDGE, re.escape(path), _PATH_EDGE), key
    )
    return found is not None


def tie_area(area, leases):
    """`area` narrowed to the leases of the batch (`land_delta.Lease`) whose changed paths a finding key of its gates names: their ids, commits, selecting files and writers. A report with no keys ties nobody."""
    keys = [key for gate in area.gates for key in area.findings.get(gate, ())]
    tied = [
        lease
        for lease in leases
        if lease.id in area.leases and any(key_names_path(k, p) for k in keys for p in lease.paths)
    ]
    paths = {p for lease in tied for p in lease.paths}
    return area._replace(
        leases=tuple(lease.id for lease in tied),
        commits=tuple(sha for lease in tied for sha in lease.commits),
        files=tuple(f for f in area.files if f in paths),
        writers=tuple(w for w in area.writers if w in {lease.writer for lease in tied}),
    )


def _untie_line(line):
    if line.startswith("leases: ") and not line.startswith(UNTIED_LEASES_PREFIX):
        return UNTIED_LEASES_LINE % line[len("leases: ") :]
    if line.startswith("commits: "):
        return UNTIED_COMMITS_LINE
    if line.startswith("writers: "):
        return UNTIED_WRITERS_LINE
    return line


def untie_brief(text):
    """`text` of a brief with its lease, commit and writer lines saying the report ties no commit; the selecting files stay named. A brief already untied, or naming no lease, comes back unchanged."""
    lines = text.splitlines()
    if not any(line.startswith("writers: ") for line in lines):
        return text
    out = [_untie_line(line) for line in lines]
    return "\n".join(out) + ("\n" if text.endswith("\n") else "")


def brief_ties(text) -> bool:
    """True when a written brief's finding keys name one of the files its `files:` line lists: the tie a brief written before `tie_area` is read back with."""
    keys, files = [], []
    for line in text.splitlines():
        if line.startswith("findings ") and ": " in line:
            value = line.split(": ", 1)[1]
            if value != NO_FINDINGS_TEXT:
                keys += [k.strip() for k in value.split(",")]
        elif line.startswith("files: "):
            files += [f.strip() for f in line[len("files: ") :].split(",")]
    return any(key_names_path(k, f) for k in keys for f in files)


def brief_text(area, leases):
    """The repair brief of `area`: `land_delta.brief` over the leases its report ties, or, when its gates were selected by leases no finding names, the untied form that names no commit and no writer."""
    tied = tie_area(area, leases)
    if tied.leases or not area.leases:
        return land_delta.brief(tied)
    return untie_brief(land_delta.brief(area))


def _untie_open_briefs(folder, keep, emit):
    """Rewrite each brief in `folder` named in `keep` whose finding keys tie none of its files to the untied form, so a brief written before the tie stops ordering a resume."""
    for path in sorted(folder.glob("*.md")) if folder.is_dir() else []:
        if path.name not in keep:
            continue
        try:
            text = path.read_text(encoding="utf-8")
            if brief_ties(text):
                continue
            new = untie_brief(text)
            if new != text:
                path.write_text(new, encoding="utf-8")
                emit(
                    "brief file: %s now names no writer: its report ties no finding to a commit"
                    % path
                )
        except OSError as exc:
            emit("note: the brief %s could not be re-read or rewritten (%s)" % (path, exc))


def _write_briefs(live, areas, open_delta, emit, leases=()):
    """Print one repair brief per new area and write each to `<git-common-dir>/rediacc-land-briefs/<area>.md`; the file of an area no longer open is removed, and a still-open brief that blames a lease no finding names is rewritten to name no writer. `leases` are the batch's `land_delta.Lease` rows the briefs are tied against."""
    folder = land_lock_path(live).with_name(BRIEFS_DIR)
    still = {"%s.md" % _slug(area) for area in set(open_delta.values())}
    if folder.is_dir():
        for path in folder.glob("*.md"):
            if path.name not in still:
                path.unlink(missing_ok=True)
    fresh = {"%s.md" % _slug(area.name) for area in areas}
    _untie_open_briefs(folder, still - fresh, emit)
    if not areas:
        return
    emit(
        "red-delta: %d new red gate(s) in %d area(s); one repair brief each, written under %s"
        % (sum(len(a.gates) for a in areas), len(areas), folder)
    )
    for area in areas:
        text = brief_text(area, leases)
        for line in text.splitlines():
            emit(line)
        path = folder / ("%s.md" % _slug(area.name))
        try:
            folder.mkdir(parents=True, exist_ok=True)
            path.write_text(text + "\n", encoding="utf-8")
            emit("brief file: %s" % path)
        except OSError as exc:
            emit(
                "note: the brief of area %s could not be written to %s (%s)"
                % (area.name, path, exc)
            )


def _marker_now(live, start):
    """The green marker as it reads now, under the land lock, for a read-modify-write (worklist #a3e47bf8); `start` while the file cannot be read, so a marker that vanished or turned unreadable closes no area by itself."""
    text = _read(marker_path(live))
    return start if text is None else land_delta.parse_marker(text)


def _write_marker(live, marker, emit) -> bool:
    path = marker_path(live)
    scratch = path.with_name("%s.%d.tmp" % (path.name, os.getpid()))
    try:
        scratch.write_text(land_delta.render_marker(marker), encoding="utf-8")
        os.replace(scratch, path)
    except OSError as exc:
        scratch.unlink(missing_ok=True)
        emit("note: the green marker %s could not be written (%s)" % (path, exc))
        return False
    return True


def _commit_moved(live, run, moved, subject, body, messages) -> bool:
    """One commit of `moved` by path, as `_generate` commits its outputs. True on success."""
    text = [subject, "", body, "", *_trailers(messages), "Release-Note: none -- landing records"]
    fd, msg = tempfile.mkstemp(prefix="land-batch-", suffix=".msg")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write("\n".join(text) + "\n")
        rc = retry_lock(live, "add", "--", *moved).returncode
        done = retry_lock(live, "commit", "-F", msg, "--", *moved) if not rc else None
    finally:
        os.unlink(msg)
    rc = rc or (done.returncode if done is not None else 0)
    detail = (done.stderr or done.stdout).strip()[-TAIL:] if done and rc else ""
    return not run.step("commit shard manifest", rc, detail)


def _place_and_commit(live, run, shard, ids, messages) -> bool:
    """Place the batch's new tests on their shards before the gates run, and commit the manifests the placement moved, so the coverage gate judges the tree the batch leaves. False when the placement or the commit failed."""
    dirty = set(_status_paths(live))
    held, run.rc = run.rc, 0
    try:
        place_shards(live, run, shard)
    finally:
        # A placement that raises still leaves the failure recorded before it (review e204203f.1).
        failed, run.rc = run.rc, held or run.rc
    if failed:
        return False
    moved = [p for p in _status_paths(live) if p not in dirty and _matches(SHARD_OUTPUTS, p)]
    if not moved:
        return True
    names = " ".join(ids)
    return _commit_moved(
        live,
        run,
        moved,
        "chore(land): place new tests on their shards after lease batch %s" % names,
        "The picks of lease batch %s added test files no shard named; landing placed them and commits the moved manifests."
        % names,
        messages,
    )


def _accept_dir(live, command, changed, emit):
    """The directory one accept command runs in (`land_preflight.resolve_cwd`), with its `cwd:` line. A command that changes directory itself runs from the checkout root, where its own `cd` resolves."""
    found = land_preflight.resolve_cwd(command, live, changed)
    emit(found.line)
    if found.note:
        emit(found.note)
    if re.match(r"\s*cd\s+\S+\s*&&", command):
        return pathlib.Path(live)
    return found.cwd


def _batch_accepts(landed, run, judged):
    """`(red, unjudged)`, each `{lease id: detail}`, from the accept commands of the leases in `judged`: every distinct command once per directory, with the land lock held. A red command stops none of the ones after it, and the detail names every red one. A killed command runs once more and then reads unjudged, never red; a lease with a red command is red whatever else of it was killed."""
    red: dict = {}
    blind: dict = {}
    seen: dict = {}
    for entry in landed:
        name = entry.item.plan.lease_id
        if name not in judged:
            continue
        commands = check_commands(entry.messages, entry.item.steps.box_text, run.emit)
        if entry.ctx.migrations:
            commands = [*commands, JOURNAL_CHECK]
        if not commands and not judged[name]:
            red[name] = (
                "it landed commits that change no path and names no accept command, so nothing can judge it"
            )
            continue
        reds: list[str] = []
        killed: list[str] = []
        for command in commands:
            cwd = _accept_dir(entry.item.plan.live, command, judged[name], run.emit)
            key = (str(cwd), command)
            if key not in seen:
                done = _bash(cwd, command)
                rc, was_killed = land_preflight.killed_rc(done.returncode)
                if was_killed and not _timed_out(done):
                    run.emit("note: `%s` was killed (rc %d); it runs once more" % (command, rc))
                    done = _bash(cwd, command)
                    rc, was_killed = land_preflight.killed_rc(done.returncode)
                tail = (done.stderr or done.stdout).strip()[-TAIL:] if rc else ""
                seen[key] = (rc, was_killed or _timed_out(done), tail)
            rc, no_verdict, tail = seen[key]
            if not no_verdict:
                _record_accept(run, entry.messages, command, rc)
            if no_verdict:
                run.emit(
                    "step check %s %s rc=%d %s UNJUDGED %s"
                    % (name, command, rc, run.elapsed(), tail)
                )
                killed.append("accept command `%s` was killed or timed out (rc %d)" % (command, rc))
            elif run.step("check %s %s" % (name, command), rc, tail):
                reds.append("check `%s` is red" % command)
        if reds:
            red[name] = "; ".join(reds)
        elif killed:
            blind[name] = "; ".join(killed)
    return red, blind


def _recheck_open_areas(live, gates, lock, marker, limiting, leases, selects, emit):
    """READ AN OPEN AREA AGAIN ON THE TIP BEFORE IT HOLDS A LEASE (worklist #e56c7d4e). Only a batch's gate run after its picks used to close an area, so a repair landed outside a batch (`land <id> --all`, a main-checkout commit with a `Land-Repair:` trailer, a hand fix) left its area open, and a batch whose leases that area holds landed nothing and read nothing: batch 8 of 2026-12-09 deferred 22 leases on family:ci-account while check:ci-account-backup exited 0 on the tip.
    Every area of `limiting` that would hold one of `leases` (`land_delta.blocked`) has its open gates (no `RECORD_STATE_GATES` gate, none the marker's base pair already reads red at this HEAD) run once with the land lock held, by the same runner as the batch's gate run (`Gates.run_only`, bounded by its timeout).
    A gate that reads `ok` in a run that finished, with HEAD where it was, leaves the marker under the land lock (read again first, `_marker_now`, so a row another land changed meanwhile is kept); any other verdict keeps its area open and its leases deferred. One `recheck:` line per area names each gate, its verdict and the run's rc.
    Returns `({gate: area} closed, refusal, {gate: HEAD} red)`: `red` holds each gate this run read red in a run that finished with HEAD where it was, with that HEAD, so the cycle after the picks does not read it a second time (`_open_gates_to_run`)."""
    holding = {
        area
        for area in sorted(set(limiting.values()))
        if land_delta.blocked(leases, {g: a for g, a in limiting.items() if a == area}, selects)
    }
    head = git(live, "rev-parse", "HEAD").stdout.strip()
    known_red = (
        {g for g, s in marker.base_known.items() if s in land_delta.RED_STATUSES}
        if marker.base_sha and marker.base_sha == head
        else set()
    )
    want = {
        g: a
        for g, a in limiting.items()
        if a in holding and g not in land_delta.RECORD_STATE_GATES and g not in known_red
    }
    for area in sorted(holding):
        already = sorted(g for g, a in limiting.items() if a == area and g in known_red)
        if already:
            emit(
                "recheck: the open area %s: %s already read red at %s, so not run again"
                % (area, ", ".join(already), head[:12])
            )
    if not want:
        return {}, "", {}
    done = gates.run_only(sorted(want))
    refusal = lock.take(LAND_WAIT)
    if refusal:
        return {}, refusal, {}
    seen = git(live, "rev-parse", "HEAD").stdout.strip()
    verdicts = done.verdicts or {}
    why = ""
    if not done.finished:
        why = "the run %s, so nothing is closed" % done.why
    elif seen != head:
        why = "another land moved the checkout from %s to %s meanwhile, so nothing is closed" % (
            head[:12],
            seen[:12],
        )
    closing = (
        {g: a for g, a in want.items() if verdicts.get(g) == land_delta.GREEN_STATUS}
        if not why
        else {}
    )
    red = {g: head for g in want if verdicts.get(g) in land_delta.RED_STATUSES} if not why else {}
    gone = {}
    if closing:
        now = _marker_now(live, marker)
        gone = {g: a for g, a in closing.items() if now.open_delta.get(g) == a}
        after = now._replace(open_delta={g: a for g, a in now.open_delta.items() if g not in gone})
        if gone and not _write_marker(live, after, emit):
            gone, why = {}, "the green marker could not be written, so nothing is closed"
    for area in sorted(set(want.values())):
        rows = sorted(g for g, a in want.items() if a == area)
        read = ", ".join(
            "%s %s"
            % (
                g,
                "red"
                if verdicts.get(g) in land_delta.RED_STATUSES
                else verdicts.get(g) or "no verdict",
            )
            for g in rows
        )
        still = [g for g, a in limiting.items() if a == area and g not in gone]
        emit(
            "recheck: the open area %s read again at %s: %s (run rc=%d); %s%s"
            % (
                area,
                head[:12],
                read,
                done.rc,
                "closed, its leases land" if not still else "still open",
                "; %s" % why if why else "",
            )
        )
    return gone, "", red


def _cycle_gates(selected, open_delta, limiting, rechecked_red, head, emit):
    """The gates the cycle after the picks runs: `selected` (the gates the leases' paths and the generated outputs select, which always run) and every open gate, so an area closes in the first batch after its repair, whatever that batch touches. Less a gate `_recheck_open_areas` read red at `head`, the pre-pick HEAD, moments before (`check:ci-account-server` took 820 s and ran up to three times a batch: the recheck, the cycle, a repair attempt).
    An open gate is left out only when it is still in `limiting` (its area is open and the batch carries no `Land-Repair:` lease for it, so no lease of the batch can turn it green) and no path of the batch selects it. It stays in `open_delta`, so no lease is blamed for it and the green marker keeps its area held. One `note:` line names the gates left out."""
    extra = [g for g in sorted(open_delta) if g not in selected]
    skipped = [g for g in extra if g in limiting and rechecked_red.get(g) == head]
    if skipped:
        emit(
            "note: open gate(s) %s read red at %s by the recheck moments ago and no lease of the batch repairs their area or selects them, so the cycle does not read them again; they stay open and the green marker keeps their area held"
            % (", ".join(skipped), head[:12])
        )
    return list(dict.fromkeys([*selected, *(g for g in extra if g not in skipped)]))


def _gate_cycle(gates, touched, base, open_delta, emit):
    """One run of `touched`, judged; a run that did not finish is followed by ONE run of the gates it left unjudged. Returns `(cycle, verdicts, findings, cut)`: `cut` are the gates whose verdict came from a run that did not finish, which judge this batch and are never persisted."""
    if not touched:
        emit("note: the batch's paths select no gate, so no gate run is made")
        return land_delta.judge((), base.known, open_delta, {}), {}, {}, set()
    first = gates.run_only(touched)
    gates.cycle_runs += 1
    verdicts, findings = dict(first.verdicts or {}), dict(first.findings)
    cut = set() if first.finished else set(verdicts)
    cycle = land_delta.judge(touched, base.known, open_delta, first.verdicts, first.rc)
    again = land_delta.rerun_ids(cycle)
    if first.finished or not again:
        return cycle, verdicts, findings, cut
    if first.timed_out:
        emit(
            "note: the gate run %s: UNJUDGED, not red; %d gate(s) have no verdict and a timeout is not run again"
            % (first.why, len(again))
        )
        return cycle, verdicts, findings, cut
    emit(
        "note: the gate run %s: UNJUDGED, not red; %d of %d gate(s) settled and the other %d run once more"
        % (first.why, len(touched) - len(again), len(touched), len(again))
    )
    second = gates.run_only(again)
    gates.cycle_runs += 1
    verdicts.update(second.verdicts or {})
    findings.update(second.findings)
    if not second.finished:
        cut |= set(second.verdicts or {})
    cycle = land_delta.merge(
        cycle, land_delta.judge(again, base.known, open_delta, second.verdicts, second.rc)
    )
    if not second.finished:
        emit(
            "note: the rerun %s too; %d gate(s) stay UNJUDGED and there is no third run"
            % (second.why, len(cycle.unjudged))
        )
    return cycle, verdicts, findings, cut


class BaseRead(NamedTuple):
    """What `_batch_base` read. `base` is judged against; `blind` are the gates with no base reading for a reason that is no verdict (the base run was killed, or another land moved the checkout under it), whose red after the picks reads unjudged; `refusal` names a lock that could not be taken back. `reading` is the `(base_sha, base_known)` the marker persists (`land_delta.base_reading`). `never` are the uncached gates (`land_delta.uncached_gates`), and `trusted` is False while the carry rules cannot be read, under which nothing is persisted."""

    base: land_delta.Base
    blind: set
    refusal: str = ""
    reading: tuple | None = None
    never: frozenset = frozenset()
    trusted: bool = False
    # QS1: the touched gates with no base reading that are read after the picks, only if red there, in a copy pinned at `at`, the pre-pick HEAD (`_lazy_base`).
    lazy: frozenset = frozenset()
    at: str = ""


def _moved_gates(gates, live, old, new, ids, emit):
    """The gates of `ids` the diff `old..new` selects; every one of them, with one `base:` line naming why, when the diff cannot be mapped to gates."""
    try:
        return {g for g in gates.selects(_diff_paths(live, old, new)) if g in ids}
    except SelectError as exc:
        emit("base: %s; the whole base reading is dropped" % exc)
        return set(ids)


def _dirty_gates(gates, live, ids, emit):
    """The gates of `ids` an uncommitted path of the checkout selects (`git status`: tracked changes, untracked files, a submodule off its gitlink); every one of them, with one `base:` line naming why, when the status or its select cannot be read."""
    done = git(live, "status", "--porcelain=v1", "-z", "-uall", "--ignore-submodules=none")
    if done.returncode != 0:
        emit(
            "base: `git status` of the checkout exited %d (%s); every base gate runs in the checkout"
            % (done.returncode, (done.stderr or "").strip()[-TAIL:])
        )
        return set(ids)
    fields = done.stdout.split("\0")
    found, i = [], 0
    while i < len(fields):
        entry = fields[i]
        i += 1
        if len(entry) < 4:
            continue
        found.append(entry[3:])
        # A rename or copy names its source in the next field.
        if entry[0] in "RC":
            found.append(fields[i])
            i += 1
    if not found:
        return set()
    try:
        return {g for g in gates.selects(found) if g in ids}
    except SelectError as exc:
        emit("base: %s; every base gate runs in the checkout" % exc)
        return set(ids)


def _note_dirty_reds(gates, live, new_red, emit):
    """One `note:` line for the gates of `new_red` (red after the picks, green at the pre-pick commit) that an uncommitted path of the checkout selects too. The lazy base reads HEAD's committed tree and the check after the picks reads the checkout, so such a red is the lease's or the uncommitted path's; it stays new red, since calling it known would let a real red through, and the line tells the lease's author where else to look. A status or select that cannot be read says nothing."""
    if not new_red:
        return
    problems: list = []
    dirty = _dirty_gates(gates, live, new_red, problems.append)
    if dirty and not problems:
        emit(
            "note: gate(s) %s are new red and an uncommitted path of the checkout selects them too; the base was read on HEAD's committed tree, so the red is the lease's or that uncommitted change's (`git status` in the checkout names the paths)"
            % _names(sorted(dirty))
        )


def _base_run(gates, ids, stay, at):
    """One base run of `ids`: the ones not in `stay` in a copy pinned at `at`, the ones in it in the checkout. Returns `(GateRun, pinned ids)`, the run merged from its parts and the ids a pinned copy really read (none when the copy could not be set up and those gates ran in the checkout instead)."""
    parts, pinned = [], set()
    copy_ids = [g for g in ids if g not in stay]
    live_ids = [g for g in ids if g in stay]
    if copy_ids:
        done = gates.run_only(copy_ids, at=at)
        parts.append(done)
        if done.pinned:
            pinned = set(copy_ids)
    if live_ids:
        parts.append(gates.run_only(live_ids))
    if len(parts) == 1:
        return parts[0], pinned
    verdicts, findings = None, {}
    for part in parts:
        if part.verdicts is not None:
            verdicts = {**(verdicts or {}), **part.verdicts}
        findings.update(part.findings)
    return (
        GateRun(
            verdicts,
            findings,
            max(part.rc for part in parts),
            all(part.finished for part in parts),
            "; ".join(part.why for part in parts if part.why),
            any(part.timed_out for part in parts),
        ),
        pinned,
    )


def _lazy_base(gates, read, cycle, base, emit):
    """QS1 of PLAN-land-queue-speed-2.md: the base of the gates `_batch_base` left for after the picks (`read.lazy`), read only for those of them the cycle found new red, in a copy pinned at the pre-pick HEAD (`read.at`), with the land lock held.
    A gate red there too moves from new red to known red, as an eager base reading red would have judged it; a gate green there stays new red.
    A copy that cannot be set up is never replaced by the checkout, which now holds the picks: its gates are returned as unread, and the caller reads them UNJUDGED, as a red with no base reading. A run that did not finish judges this batch with what settled, the rest unread, and keeps nothing for the next batch.
    Returns `(cycle, base, kept, unread)`: `kept` the readings to persist at `read.at` (none from a run that did not finish), `unread` the red gates left with no base reading."""
    asked = sorted(g for g in cycle.new_red if g in read.lazy)
    if not asked:
        emit(
            "base: lazy: none of the %d gate(s) left for after the picks is new red, so no base gate runs"
            % len(read.lazy)
        )
        return cycle, base, {}, []
    done = gates.run_only(asked, at=read.at, fallback=False)
    gates.base_runs += 1
    if not done.pinned or done.verdicts is None:
        emit(
            "base: lazy: the copy pinned at %s could not be read (%s), so gate(s) %s have no base reading; the checkout holds the picks, so it is never read in its place"
            % (read.at[:12], done.why or "rc %d" % done.rc, _names(asked))
        )
        return cycle, base, {}, asked
    judged = {
        g: s
        for g, s in done.verdicts.items()
        if g in asked and (s in land_delta.RED_STATUSES or s == land_delta.GREEN_STATUS)
    }
    unread = [g for g in asked if g not in judged]
    old = sorted(g for g in asked if judged.get(g) in land_delta.RED_STATUSES)
    cycle = cycle._replace(
        new_red=tuple(g for g in cycle.new_red if g not in old),
        known_red=tuple(sorted(set(cycle.known_red) | set(old))),
    )
    base = land_delta.with_base_run(base, judged)
    emit(
        "base: lazy: %d new red gate(s) read at %s in a pinned copy: %d red there too and read as known (%s), %d green there and stay new%s"
        % (
            len(asked),
            read.at[:12],
            len(old),
            _names(old),
            len(judged) - len(old),
            "; the run %s, so %d have no base reading and nothing is kept" % (done.why, len(unread))
            if not done.finished
            else "",
        )
    )
    return cycle, base, (judged if done.finished else {}), unread


def _none_pickable(live, leases, emit, trial=None):
    """True when the trial pick (`land_queue.trial_pick_holds`, `trial` in a test) finds that no lease of `leases` can be picked on the checkout's HEAD: each conflicts in a path no land resolver covers, and one `note:` line per lease says where. False when any lease applies or has no record to try, and when the trial cannot be read, so the base then runs as before."""
    ids = [item.plan.lease_id for item in leases]
    try:
        if trial is None:
            # land_queue imports this module at load, so it is read at call time.
            trial = importlib.import_module("rediacc_ci.dev.land_queue").trial_pick_holds
        common = git(live, "rev-parse", "--path-format=absolute", "--git-common-dir").stdout.strip()
        held = trial(pathlib.Path(common), {"ids": ids, "root": str(live)})
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError):
        return False
    if not ids or any(i not in held for i in ids):
        return False
    for lease_id in ids:
        emit("note: lease %s: %s" % (lease_id, held[lease_id]))
    return True


def _batch_base(gates, lock, run, marker, touched, live, none_pickable=None) -> BaseRead:
    """The base the cycle is judged against: the green marker's statuses still valid at HEAD (its newer pair, `land_delta.valid_base`) for the gates whose trace receipt matches (`Gates.receipted`, `land_delta.unreceipted`), plus one run (with the land lock held) of the touched gates it holds none for, so a touched gate with no matching receipt runs on the base as before.
    That run reads a private copy pinned at HEAD when the runner names a pinned form (`GateCommands.pinned`, worklist #514f8f11), and a gate the diff of a land that moved the checkout meanwhile selects is read once more in a copy pinned at the moved HEAD, so its reading holds where the picks land; with no pinned form, or a copy that cannot be set up, the run reads the checkout and such a gate loses its reading.
    The reading persisted for the next batch is taken at the HEAD the walk started from and keeps no status of a killed or cut-short run, a moved gate, a blind gate or an uncached gate; while the carry rules cannot be read it keeps none at all.
    Before a base run that would run gates now, `none_pickable()` (`_none_pickable`) is asked: when no lease of the batch can be picked, the run is skipped and its gates are blind, so a pick that lands against the trial's word reads their red UNJUDGED, never new (queue log 2730: a base of 1288 s for a batch that landed nothing)."""
    emit = run.emit
    head = git(live, "rev-parse", "HEAD").stdout.strip()

    def first_parent():
        return git(
            live, "rev-list", "--first-parent", "-n", str(land_delta.WALK_LIMIT + 1), head
        ).stdout.split()

    uncached, problem = gates.uncached()
    cached = frozenset(marker.known) | frozenset(marker.base_known)
    if problem:
        emit("base: %s; no cached status is trusted" % problem)
        uncached = cached
        carried, uncached_why = cached, "are dropped because the carry rules could not be read"
    else:
        receipted, count, receipt_problem, stale_receipts = gates.receipted()
        if receipt_problem:
            emit("base: %s; no cached status is carried" % receipt_problem)
            carried, uncached_why = land_delta.unreceipted(marker, uncached, None)
        elif receipted is None:
            emit(
                "base: the runner names no trace-receipt command, so every cached gate counts as receipted (a test's stand-in)"
            )
            carried, uncached_why = uncached, "read state outside the tree"
        else:
            carried, uncached_why = land_delta.unreceipted(marker, uncached, receipted)
            # Reuse greens only (operator ruling 2026-12-11): no writer keeps the trace receipts current, so every cached gate re-ran on the base (1235 s of batch 1307). A cached PASS with NO receipt is carried anyway: `valid_base` still drops it when a diff since the marker selects its gate, and a gate reading state outside the tree (`uncached`) is never carried. A cached FAIL with no receipt runs again, and so does a PASS whose receipt the reader names stale (review 0f70dcc6.1): that receipt vouched for another tree, lock entry or judge, which is evidence against the cached reading rather than the absence of any.
            read = marker.base_known if marker.base_sha else marker.known
            greens = frozenset(
                g for g in carried - uncached if read.get(g) == land_delta.GREEN_STATUS
            )
            refused = greens & stale_receipts
            greens -= refused
            carried -= greens
            if greens:
                uncached_why = (
                    "read state outside the tree (%d) or hold no trace receipt matching their lock entry and leaf closure and no green reading with no receipt (%d)"
                    % (len(cached & uncached), len(cached & (carried - uncached)))
                )
            emit(
                "base: %d trace receipt(s), %d matching; of %d cached gate(s) %d may be carried (%d of them green with no receipt), %d green whose receipt is stale, %d read state outside the tree, %d hold no matching receipt and no green reading"
                % (
                    count,
                    len(receipted),
                    len(cached),
                    len(cached - carried),
                    len(greens),
                    len(refused),
                    len(cached & uncached),
                    len(cached & (carried - uncached)),
                )
            )
    trusted = not problem

    def walk(drop, why=""):
        return land_delta.valid_base(
            marker,
            first_parent,
            lambda sha: _diff_paths(live, sha),
            gates.selects,
            uncached=drop,
            uncached_why=why,
        )

    base = walk(carried, uncached_why)
    emit("base: %s" % base.why)
    # The statuses still valid at HEAD whatever the receipts say: a gate with no matching receipt is not carried, and its reading is still persisted, so a receipt written later carries it (a change to its lock entry or leaf closure since then selects it and drops the reading first).
    valid = walk(uncached) if trusted and carried != uncached else base

    def keep(read, dropped=()):
        """The `(base_sha, base_known)` to persist: `read`'s statuses over the receipt-blind `valid` ones, nothing kept while the carry rules cannot be read."""
        if not trusted:
            return head, {}
        full = read._replace(known={**valid.known, **read.known})
        return land_delta.base_reading(full, head, dropped=dropped, never=uncached)

    ids = land_delta.base_run_ids(touched, base)
    lazy: frozenset = frozenset()
    stay = None
    if ids and gates.commands.lazy_base and gates.commands.pinned:
        # QS1: every touched gate with no base reading is read after the picks, and only if red there (`_lazy_base`), in a copy pinned at `head`: the base is HEAD's committed tree.
        # Until 2026-12-21 a gate an uncommitted or untracked path of the checkout selected ran here, before the picks, in the checkout. The main checkout always holds such paths (other sessions' files), so the same gates ran in almost every batch, the six-minute check:ci-guard-mutations-hooks among them, for a reading the batch needed only when that gate turned red after the picks. A gate whose inputs a commit changed is not affected: `valid_base` drops its cached status, and the cycle after the picks runs every touched gate on the landed tree.
        lazy = frozenset(ids)
        ids = []
        emit(
            "base: lazy: %d gate(s) are read after the picks, and only if red there, in a copy pinned at %s (HEAD's committed tree, whatever the checkout holds uncommitted); none runs before the picks"
            % (len(lazy), head[:12])
        )
    if not ids:
        if not lazy:
            emit("base: every touched gate has a cached status, so no base run is made")
        return BaseRead(base, set(), "", keep(base), uncached, trusted, lazy, head)
    # Worklist #514f8f11: the base reads a private copy pinned at `head` when the runner names one, so a land moving the checkout meanwhile cannot mix two trees into the reading. The copy holds only committed trees and the check after the picks reads the checkout, so a gate an uncommitted path of the checkout selects keeps reading the checkout here too, or its two readings would judge different trees.
    if stay is None:
        stay = _dirty_gates(gates, live, ids, emit) if gates.commands.pinned else set()
    if stay and not lazy:
        emit(
            "base: %d gate(s) an uncommitted path of the checkout selects run in the checkout, where the check after the picks reads them (%s); the other %d run in a copy pinned at %s"
            % (len(stay), _names(sorted(stay)), len(ids) - len(stay), head[:12])
        )
    if none_pickable is not None and none_pickable():
        emit(
            "base: no lease of the batch can be picked on %s, so the base run of %d gate(s) is skipped; a red of theirs after a pick that lands anyway reads UNJUDGED"
            % (head[:12], len(ids))
        )
        return BaseRead(base, set(ids), "", keep(base, ids), uncached, trusted)
    first, pinned = _base_run(gates, ids, stay, head)
    gates.base_runs += 1
    verdicts, finished, why = dict(first.verdicts or {}), first.finished, first.why
    # A reading of a run that did not finish is used to judge this batch and never persisted.
    cut = set() if first.finished else set(ids)
    rest = [g for g in ids if g not in verdicts]
    if not finished and rest and not first.timed_out:
        emit("base: the base run %s; the %d gate(s) it left run once more" % (first.why, len(rest)))
        second, pinned_rest = _base_run(gates, rest, stay, head)
        gates.base_runs += 1
        verdicts.update(second.verdicts or {})
        finished, why = second.finished, second.why
        pinned = (pinned - set(rest)) | pinned_rest
        cut = (cut - set(rest)) | (set() if second.finished else set(rest))
    # Finding #c7e95c85: a commit landing while the base ran (the lead's ticks, another land) took the whole reading with it, so every red after the picks read UNJUDGED. Only the gates its diff selects lose their reading; the select runs before the lock is taken back.
    seen = git(live, "rev-parse", "HEAD").stdout.strip()
    moved = _moved_gates(gates, live, head, seen, ids, emit) if seen != head else set()
    # The span the moved gates were selected over, for the line that names them.
    frm, to = head, seen
    # A pinned reading of `head` is whole, and a pinned gate the foreign diff selects is read once more in a copy pinned at `seen`, the tree the picks land on, so its reading holds there too. Those readings are of `seen`, not `head`, so none of them is persisted under `head`.
    reread = set()
    again_ids = sorted(moved & pinned)
    if again_ids:
        again = gates.run_only(again_ids, at=seen)
        gates.base_runs += 1
        got = again.verdicts or {}
        if again.pinned and again.finished and set(again_ids) <= set(got):
            emit(
                "base: another land moved the checkout from %s to %s while the base ran; the %d pinned gate(s) its diff touches were read again in a copy pinned at %s (%s), so their base readings hold"
                % (head[:12], seen[:12], len(again_ids), seen[:12], _names(again_ids))
            )
            verdicts.update({g: got[g] for g in again_ids})
            reread = set(again_ids)
            moved -= reread
            later = git(live, "rev-parse", "HEAD").stdout.strip()
            if later != seen:
                moved |= _moved_gates(gates, live, seen, later, ids, emit)
                frm, to, seen = seen, later, later
        else:
            emit(
                "base: the second read of the %d moved gate(s) at %s %s, so they keep no base reading"
                % (
                    len(again_ids),
                    seen[:12],
                    again.why if again.pinned else "ran in the checkout, not in a pinned copy",
                )
            )
    refusal = lock.take(LAND_WAIT)
    if refusal:
        return BaseRead(base, set(), refusal)
    now = git(live, "rev-parse", "HEAD").stdout.strip()
    if now != seen and not pinned:
        emit(
            "base: another land moved the checkout while the lock was taken back, so the base reading is dropped and a red of those %d gate(s) after the picks reads UNJUDGED"
            % len(ids)
        )
        return BaseRead(base, set(ids), "", keep(base, ids), uncached, trusted)
    if moved:
        emit(
            "base: another land moved the checkout from %s to %s while the base ran; the %d gate(s) its diff touches lose their base reading (%s) and a red of theirs after the picks reads UNJUDGED; the other %d keep theirs"
            % (frm[:12], to[:12], len(moved), _names(sorted(moved)), len(ids) - len(moved))
        )
    elif seen != head and not reread:
        emit(
            "base: another land moved the checkout from %s to %s while the base ran; its diff touches none of the %d gate(s), so every base reading stands"
            % (head[:12], seen[:12], len(ids))
        )
    if now != seen:
        # The pinned readings are whole, so of them only the gates the late diff selects lose theirs; a gate read in the checkout loses its reading as before. The select runs under the lock here, since the move happened while it was being taken.
        late = (
            (_moved_gates(gates, live, seen, now, ids, emit) & pinned) | (set(ids) - pinned)
        ) - moved
        emit(
            "base: another land moved the checkout from %s to %s while the lock was taken back; %d gate(s) lose their base reading (%s): the pinned ones its diff touches and every one read in the checkout"
            % (seen[:12], now[:12], len(late), _names(sorted(late)))
        )
        moved |= late
    verdicts = {g: v for g, v in verdicts.items() if g not in moved}
    base = land_delta.with_base_run(base, verdicts)
    blind = set(moved) | (set() if finished else {g for g in ids if g not in base.known})
    emit(
        "base: %d gate(s) run over the pre-pick tree, %d red: %s%s"
        % (
            len(ids),
            len(_reds(verdicts)),
            _names(_reds(verdicts)),
            "; %s, %d gate(s) have no base reading" % (why, len(blind)) if blind else "",
        )
    )
    reading = keep(base, blind | moved | cut | reread)
    if cut:
        emit(
            "base: %d gate(s) were read by a run that did not finish, so their base reading is not kept for the next batch"
            % len(cut)
        )
    return BaseRead(base, blind, "", reading, uncached, trusted, lazy, head)


class TreeHold:
    """Keeps the lease trees of a batch from collection until each lease's own gc step (finding #5517de22). gc's rule 2 keeps a tree a process works inside, and the store gc of the Stop hook's detached sweeper (`host_temp.sweep_store`) runs on its own clock: on 2026-12-04 it collected lease 447, landed and clean, during the batch's nine-minute check with the land lock released, and the tail then met no record. One idle child per tree, its cwd inside it, until `release` closes its stdin; a batch that dies closes the pipe, so no holder outlives it. A tree that is missing or cannot be held is skipped, and the tail still survives its collection (`_tail_call`)."""

    def __init__(self, live, ids):
        self.procs = {}
        for lease_id in ids:
            tree = pathlib.Path(live) / LEASE_HOLDER / lease_id
            if not tree.is_dir():
                continue
            try:
                self.procs[lease_id] = subprocess.Popen(
                    [sys.executable, "-I", "-c", HOLD_CODE],
                    cwd=str(tree),
                    stdin=subprocess.PIPE,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
            except OSError:
                continue

    def release(self, lease_id):
        """Let `lease_id`'s tree go, so its own gc step may collect it."""
        proc = self.procs.pop(lease_id, None)
        if proc is None:
            return
        try:
            if proc.stdin is not None:
                proc.stdin.close()
            proc.wait(timeout=HOLD_STOP_S)
        except (OSError, subprocess.TimeoutExpired):
            proc.kill()
            proc.wait()

    def release_all(self):
        for lease_id in list(self.procs):
            self.release(lease_id)


def _record_path(live, lease_id):
    """`<git-common-dir>/rediacc-worktrees/<id>.json`, the lease record every tail step reads."""
    return land_lock_path(live).with_name(SUPERSEDED_REL.parts[0]) / ("%s.json" % lease_id)


def _tail_call(live, entry, call, run, gone):
    """`call()` for one tail step of a landed lease, or None when it raised because the lease record is gone: a gc collected the lease after its picks landed, so the step is named in a note and `gone` gains the lease. A step that raises while the record is still there raises as before."""
    name = entry.item.plan.lease_id
    try:
        return call()
    except RuntimeError as exc:
        if _record_path(live, name).exists():
            raise
        gone.append(name)
        run.emit(
            "note: lease %s: its record is gone (%s): a gc collected it after its picks landed, so its ticks, review-commit, gc, close-items and holds are skipped and the other leases go on; its landed commits (%s) stay, and the boxes and items they serve are ticked by hand"
            % (name, exc, " ".join(sha[:12] for _l, sha in entry.ctx.landed) or "none")
        )
        return None


# The rule name gc prints for a tree kept by a live worklist item, writer or process: `worktree_lease.RULE_LIVE`, held equal by test_dev_worktree_land_run.py.
GC_RULE_LIVE = "rule 2"


def _gc_kept_live(lines):
    """The reason line of a gc listing that kept its one tree only by rule 2 (a live worklist item, a live writer or a process inside it), else None. Anything else in the listing (a DELETE row of a failed removal, another rule, a WAIVE or DROP row) is not this case, so a gc that failed for those reasons still fails. The rows are the ones `worktree_lease.run_gc` prints: `KEEP <id> <rule n: why; rule n: why>` and the closing `N row(s): ...` summary."""
    keeps = []
    for line in lines:
        words = line.split(None, 2)
        if not words or re.match(r"\d+ row\(s\):", line.strip()):
            continue
        if words[0] != "KEEP" or len(words) < 3:
            return None
        keeps.append(words[2])
    if len(keeps) != 1:
        return None
    reasons = [r.strip() for r in keeps[0].split(";")]
    if not all(r.startswith(GC_RULE_LIVE + ":") for r in reasons):
        return None
    return keeps[0]


def _batch_tail(landed, outcome, me, run, kw):
    """Judge, review-commit and gc for each lease in `outcome.landed`, with ONE after-picks for the batch between the judges and the review commits. Returns `(ticked, failed)`. A lease whose record a gc removed while the batch ran is named in a note and counted failed, and the tail of the others runs (finding #5517de22); `kw["tree_hold"]` lets each tree go just before its own gc step."""
    emit = run.emit
    live = landed[0].item.plan.live
    after = kw["after"] or after_picks
    shard = kw["shard_check"] or SHARD_CHECK
    hold = kw.get("tree_hold")
    ready: list[Any] = []
    failed: list[Any] = []
    gone: list[Any] = []
    for entry in landed:
        name = entry.item.plan.lease_id
        if name not in outcome.landed:
            continue
        run.begin("judge %s" % name)
        done = _tail_call(
            live, entry, lambda entry=entry: entry.item.steps.judge(list(run.accepts)), run, gone
        )
        if done is None:
            continue
        lines, rc = done
        for line in lines:
            emit(line)
        (failed if run.step("judge %s" % name, rc, JUDGE_FAILED if rc else "") else ready).append(
            entry
        )
    if not ready:
        return [], [e.item.plan.lease_id for e in failed] + gone
    agents = tuple(e.item.agent for e in ready if e.item.agent)
    refused: list = []
    run.begin("after-picks")
    rc = after(live, me, emit=emit, shard_check=shard, agent=agents, refused=refused)
    if run.step("after-picks", rc):
        emit(
            "stop: after-picks failed, so no lease of the batch is review-committed or collected; its line above names why"
        )
        return [], [e.item.plan.lease_id for e in [*failed, *ready]] + gone
    for entry in [e for e in ready if e.item.agent and e.item.agent in refused]:
        ready.remove(entry)
        failed.append(entry)
        emit(
            "withheld: lease %s: a tick row its writer %s queued was refused (named above); it is not review-committed or collected, and the other leases go on"
            % (entry.item.plan.lease_id, entry.item.agent[-12:])
        )
    ticked: list[Any] = []
    names = [e.item.plan.lease_id for e in failed]
    for entry in ready:
        name, steps = entry.item.plan.lease_id, entry.item.steps
        run.begin("review-commit %s" % name)
        done = _tail_call(live, entry, steps.review_commit, run, gone)
        if done is None:
            continue
        rc, text = done
        for line in (text or "").splitlines():
            emit(line)
        ok = not run.step("review-commit %s" % name, rc)
        if ok:
            # The items close before gc, as in the single land: the lease still exists while they close, and gc collects the tree once no open item names it.
            shas = [sha for _l, sha in entry.ctx.landed]
            if steps.close_items is not None:
                run.begin("close-items %s" % name)
            closed = _tail_call(
                live,
                entry,
                lambda steps=steps, shas=shas, name=name: _close_items(
                    steps, shas, run, "close-items %s" % name
                ),
                run,
                gone,
            )
            if closed is None:
                continue
            ok = not closed
        if ok:
            if hold is not None:
                hold.release(name)
            run.begin("gc %s" % name)
            done = _tail_call(live, entry, steps.gc, run, gone)
            if done is None:
                continue
            rc, gc_lines = done
            for line in gc_lines:
                emit(line)
            kept = _gc_kept_live(gc_lines) if rc == 1 else None
            if kept:
                emit(
                    "note: lease %s: landed, and gc kept the tree for a live reason (%s); the scheduled sweep collects it once that ends, so this is not a failure"
                    % (name, kept)
                )
                rc = 0
            ok = not run.step("gc %s" % name, rc)
        (ticked if ok else names).append(name)
    names += gone
    # One copy for the whole batch into the landing tree, after every lease's own tail (operator rulings ASKED 2026-12-05).
    if ticked and branch_sync.is_landing(live):
        run.begin("sync-to-dev")
        run.step("sync-to-dev", branch_sync.land_tail(live, emit))
    # A lease in `gone` is left out: its tail did not run, so the holds its landed messages name stay (the note `_tail_call` printed says so).
    _release_holds(
        kw.get("holds"),
        [(e.item.plan.lease_id, e.messages) for e in ready if e.item.plan.lease_id not in gone],
        run,
    )
    landed_shas = [sha for e in ready for _lease_sha, sha in e.ctx.landed]
    run.begin("followups")
    if run_followups(live, me, landed_shas, run.accepts, _refused_marks(run.notes), emit):
        run.rc = 1
    return ticked, names


def _warm_selects(leases, gates, live):
    """Ask `gates` (cached per path list) for every touched set `_land_batch_locked` asks for before its picks, with no lock held: each lease's paths, the outputs the batch may regenerate, and the green marker's base walk. Returns the HEAD they were read at. Raises SelectError."""
    head = git(live, "rev-parse", "HEAD").stdout.strip()
    paths_of = {item.plan.lease_id: _lease_paths(item.plan) for item in leases}
    for item in leases:
        gates.selects(paths_of[item.plan.lease_id])
    union = sorted({p for item in leases for p in _console_paths(item.plan)})
    every = sorted({p for paths in paths_of.values() for p in paths})
    gates.selects(_predicted_outputs(live, union, every))
    marker = land_delta.parse_marker(_read(marker_path(live)) or "")

    def first_parent():
        return git(
            live, "rev-list", "--first-parent", "-n", str(land_delta.WALK_LIMIT + 1), head
        ).stdout.split()

    land_delta.valid_base(marker, first_parent, lambda sha: _diff_paths(live, sha), gates.selects)
    return head


def _finish_line(name, why, gates_left):
    """The line of a lease no verdict was reached for: what is withheld, and the commands that finish it by hand."""
    proof = (
        "`%s` reads green" % (land_delta.ONLY_COMMAND % ",".join(gates_left))
        if gates_left
        else "its accept command reads green"
    )
    return (
        "unjudged: lease %s: %s; its picks stay landed, its ticks, after-picks and gc are withheld and the lease is kept. "
        "Once %s: `./run.sh worktree land %s --all --me <me>`, then `./run.sh worktree gc --id %s --write`"
        % (name, why, proof, name, name)
    )


def _land_batch_locked(leases, me, run, **kw):
    emit = run.emit
    live = leases[0].plan.live
    lock = kw["lock"]
    gates = kw.get("gates_run") or Gates(live, kw["gates"] or GATES, emit)
    paths_of = {item.plan.lease_id: _lease_paths(item.plan) for item in leases}
    links = {
        item.plan.lease_id: land_delta.link_of(item.plan.lease_id, _lease_messages(item.plan))
        for item in leases
    }
    kw["links"] = links
    # 1. Preflight, before any run.
    leases, deferred, stopped = _preflight(leases, paths_of, run)
    if stopped:
        emit("refused: the preflight stopped the batch; nothing was picked")
        return 1
    run.phase("preflight")
    deferred = [*kw.get("dirty_deferred", ()), *deferred]
    # 2. The red limit, then the cached base.
    marker = land_delta.parse_marker(_read(marker_path(live)) or "")
    gates.scope_to(marker)
    plans_of = {
        item.plan.lease_id: tuple(p for p, _sig in _boxes_of(_lease_messages(item.plan)))
        for item in leases
    }

    def delta_lease(item, paths=None, writer=""):
        name = item.plan.lease_id
        return land_delta.Lease(
            name,
            tuple(paths_of[name] if paths is None else paths),
            tuple(sha[:12] for sha in _lease_shas(item.plan)),
            plans_of[name],
            writer,
        )

    try:
        flagged = flagged_repairs(os.environ.get(LAND_REPAIR_ENV, ""))
    except ValueError as exc:
        emit("refused: %s; nothing was picked" % exc)
        return 1
    # A batch started by hand reads the `--repair` marks of the live queue entries too (worklist #91b1213e).
    try:
        # land_queue imports this module at load, so it is read at call time.
        land_queue = importlib.import_module("rediacc_ci.dev.land_queue")
        common = git(live, "rev-parse", "--path-format=absolute", "--git-common-dir").stdout.strip()
        queued = land_queue.queued_flagged_repairs(
            pathlib.Path(common), [item.plan.lease_id for item in leases]
        )
    except (OSError, RuntimeError, ValueError) as exc:
        queued = {}
        emit(
            "note: the queue's --repair marks cannot be read (%s); only the trailers and the env count"
            % exc
        )
    flagged = {**queued, **flagged}
    repaired = {
        area
        for item in leases
        for area in LAND_REPAIR_RE.findall("\n".join(_lease_messages(item.plan)))
    }
    for item in leases:
        area = flagged.get(item.plan.lease_id)
        if area:
            repaired.add(area)
            emit(
                "note: lease %s is the repair of %s by `land --queue --repair`, read like its `Land-Repair: %s` trailer"
                % (item.plan.lease_id, area, area)
            )
    # A gate that reads state outside the tree (`land_delta.outside_state_gates`: an env entry, or carry-exempt.json of kind network, clock or history, never a `cache` kind or a `CODE_VERDICT_GATES` gate) holds no lease: no lease can turn it green (worklist #a43284ad). Its open row is named here and dropped from the marker this batch writes; carry rules that cannot be read tell no gate apart, so every open area keeps holding.
    outside, carry_problem = gates.outside()
    if carry_problem:
        emit(
            "note: %s; no open gate can be told to read state outside the tree, so every open area holds its leases"
            % carry_problem
        )
    outside = outside or frozenset()
    for area, open_outside in sorted(land_delta.outside_areas(marker.open_delta, outside).items()):
        emit(
            "note: area %s: gate(s) %s read state outside the tree (an env entry, or carry-exempt.json of kind network, clock or history), which no lease can repair; it holds no lease and its row leaves the green marker in this batch"
            % (area, ", ".join(open_outside))
        )
    limiting = {
        gate: area
        for gate, area in marker.open_delta.items()
        if area not in repaired and REPAIR_ALL not in repaired and gate not in outside
    }
    for area in sorted(set(marker.open_delta.values()) - set(limiting.values())):
        emit(
            "note: the batch carries a `Land-Repair:` lease for the open area %s, so the leases waiting on it land with it"
            % area
        )
    own, own_problem = gates.own()
    if own_problem:
        emit(
            "note: %s, so a global input (scripts/ci-runner/**, a root lockfile) holds and blames a lease behind every gate as before"
            % own_problem
        )
    try:
        # An open area whose gates read green on the tip is closed before it holds a lease (worklist #e56c7d4e).
        rechecked_red: dict = {}
        if limiting:
            closed, refusal, rechecked_red = _recheck_open_areas(
                live,
                gates,
                lock,
                marker,
                limiting,
                [delta_lease(item) for item in leases],
                own,
                emit,
            )
            if refusal:
                emit("refused: %s; nothing was picked" % refusal)
                return 1
            if closed:
                marker = marker._replace(
                    open_delta={g: a for g, a in marker.open_delta.items() if g not in closed}
                )
                limiting = {g: a for g, a in limiting.items() if g not in closed}
        held = (
            land_delta.blocked(
                [delta_lease(item) for item in leases],
                limiting,
                own,
                _brief_items(live, limiting),
            )
            if limiting
            else {}
        )
        for item in leases:
            if item.plan.lease_id in held:
                emit(held[item.plan.lease_id])
        leases = [item for item in leases if item.plan.lease_id not in held]
        # A lease whose dependency or group mate is already out waits with it, and the rest are ordered: a dependency first, a group side by side.
        leases, linked = _hold_linked(live, leases, links, [*deferred, *held], emit)
        union = sorted({p for item in leases for p in _console_paths(item.plan)})
        every = sorted({p for item in leases for p in paths_of[item.plan.lease_id]})
        touched = list(
            dict.fromkeys(
                [
                    *(g for item in leases for g in gates.selects(paths_of[item.plan.lease_id])),
                    *gates.selects(_predicted_outputs(live, union, every)),
                    *(gates.whole_tree() if leases else ()),
                ]
            )
        )
        asked = set(touched)
        read = (
            _batch_base(
                gates,
                lock,
                run,
                marker,
                touched,
                live,
                lambda: _none_pickable(live, leases, emit, kw.get("trial")),
            )
            if leases
            else BaseRead(land_delta.Base(), set())
        )
        base, blind, why = read.base, read.blind, read.refusal
        run.phase("base")
    except SelectError as exc:
        emit("refused: %s; nothing was picked" % exc)
        return 1
    if why:
        emit("refused: %s; nothing was picked" % why)
        return 1
    # The base reading is written before any pick, so a batch that stops later (a failed generate, a select error) still leaves it to the next batch; step 7 writes it again with the rest of the marker.
    if read.reading is not None:
        # The base run released the land lock, so the marker is read again and only its base pair is replaced (worklist #a3e47bf8): an area another writer closed or opened meanwhile keeps its row.
        now = _marker_now(live, marker)
        early = now._replace(base_sha=read.reading[0], base_known=dict(read.reading[1]))
        if early != now and _write_marker(live, early, emit):
            marker = marker._replace(base_sha=early.base_sha, base_known=dict(early.base_known))
            emit(
                "base: %d reading(s) kept at %s for the next batch"
                % (len(early.base_known), early.base_sha[:12])
            )
    waiting = [*deferred, *held, *linked]
    # 3. Picks, one generate, the shard placement.
    before = git(live, "rev-parse", "HEAD").stdout.strip()
    # From the first pick to the cycle's verdict a commit of this checkout is refused (`GATES_MARKER`).
    lock.begin_gates()
    landed, conflicted, stopped = _batch_picks(leases, me, run, kw) if leases else ([], [], False)
    if stopped:
        return 1
    run.phase("picks")
    waiting += conflicted
    held_text = ", %d deferred%s" % (
        len(waiting),
        " (%s)" % " ".join(waiting) if waiting else "",
    )
    if not landed:
        emit("batch: 0 lease(s) landed%s; nothing is generated, checked or ticked" % held_text)
        return 1
    ids = [x.item.plan.lease_id for x in landed]
    messages = [m for x in landed for m in x.messages]
    gen_ctx = Context(live, gen_cmd=kw["gen_cmd"], table=kw["table"], generators=kw["generators"])
    gen_plan = LandPlan(live, "batch " + " ".join(ids), [], [], {})
    mid = git(live, "rev-parse", "HEAD").stdout.strip()
    if run.step("generate", 0 if _generate(gen_plan, run, gen_ctx, before, messages) else 1):
        emit(
            "stop: the batch's generate failed; every lease is landed and none is checked or ticked"
        )
        return 1
    if not _place_and_commit(live, run, kw["shard_check"] or SHARD_CHECK, ids, messages):
        emit(
            "stop: the shard placement or the commit of its manifests failed; every lease is landed and none is checked or ticked"
        )
        return 1
    run.phase("generate")
    # 4. One cycle, with the land lock held (worklist a43284ad): the accept commands, then one run of the touched gates.
    judged_head = git(live, "rev-parse", "HEAD").stdout.strip()
    common = _diff_paths(live, mid, judged_head)
    judged = {}
    for entry in landed:
        name = entry.item.plan.lease_id
        picked = _lease_shas(entry.item.plan)
        if not any(entry.messages):
            emit("note: lease %s landed no commit, so its check runs nothing" % name)
        elif picked and all(sha in entry.ctx.skipped for sha in picked):
            emit(
                "note: lease %s: every pick was empty and skipped (HEAD already held each change), so its check runs nothing"
                % name
            )
        else:
            judged[name] = paths_of[name] if entry.paths else []
    delta = [
        delta_lease(x.item, judged.get(x.item.plan.lease_id, ()), x.ctx.writer) for x in landed
    ]
    lock.begin_check()
    accept_red, accept_blind = _batch_accepts(landed, run, judged)
    run.phase("accepts")
    select_error = ""
    # Item #12c0af81: the gate run is the longest step of a batch (151 gates for 45 minutes and more on 2026-12-08), so its start, its bound and its end are each a line.
    run.begin("gates", "bound %ds (REDIACC_LAND_CHECK_TIMEOUT)" % CHECK_TIMEOUT)
    try:
        selected = [
            *(g for lease in delta for g in gates.selects(lease.paths)),
            *gates.selects(common),
            *(gates.whole_tree() if delta else ()),
        ]
        touched = _cycle_gates(selected, marker.open_delta, limiting, rechecked_red, before, emit)
        cycle, verdicts, findings, cut = _gate_cycle(gates, touched, base, marker.open_delta, emit)
    except SelectError as exc:
        select_error = str(exc)
        cycle, verdicts, findings, cut = land_delta.Cycle(), {}, {}, set()
        touched = []
    run.step(
        "gates",
        1 if select_error else 0,
        "%d gate(s) in %d run(s)%s"
        % (
            len(touched),
            gates.cycle_runs,
            ", %d unjudged" % len(cycle.unjudged) if cycle.unjudged else "",
        ),
    )
    # The gates the picks, the generate and the placement moved since the base reading, read before the lock is taken back: the base readings they select do not hold at the judged HEAD.
    moved_by_picks, moved_error = None, ""
    if read.reading is not None and read.trusted and not select_error:
        try:
            moved_by_picks = gates.selects(_diff_paths(live, read.reading[0], judged_head))
        except SelectError as exc:
            moved_error = str(exc)
    run.phase("cycle")
    if _retake(lock, run, "the batch (%s) is landed and checked" % " ".join(ids)):
        return 1
    if select_error:
        emit(
            "stop: %s; every lease is landed and none is judged, ticked or collected" % select_error
        )
        return 1
    lazy_kept: dict = {}
    if read.lazy:
        cycle, base, lazy_kept, lazy_unread = _lazy_base(gates, read, cycle, base, emit)
        blind = set(blind) | set(lazy_unread)
        _note_dirty_reds(gates, live, [g for g in cycle.new_red if g in read.lazy], emit)
    # A red with no base reading cannot be called new, and a gate another land's commits touched while the run went belongs to the next batch.
    no_base = [g for g in cycle.new_red if g in blind or g not in asked]
    if no_base:
        emit(
            "note: gate(s) %s are red and have no base reading, so they read UNJUDGED, not new"
            % ", ".join(no_base)
        )
    cycle = _unjudge(cycle, no_base)
    causes = dict.fromkeys(no_base, land_delta.NO_BASE_CAUSE)
    now = git(live, "rev-parse", "HEAD").stdout.strip()
    if now != judged_head:
        try:
            foreign = [
                g for g in gates.selects(_diff_paths(live, judged_head, now)) if g in touched
            ]
        except SelectError as exc:
            emit("note: %s; every gate of the run reads UNJUDGED" % exc)
            foreign = list(touched)
        if foreign:
            emit(
                "note: HEAD moved from %s to %s while the gates ran; gate(s) %s are touched by that foreign diff, are not judged here and go to the next batch"
                % (judged_head[:12], now[:12], ", ".join(foreign))
            )
        cycle = _unjudge(cycle, foreign)
        causes.update(dict.fromkeys(foreign, land_delta.FOREIGN_CAUSE))
    lock.end_gates()
    run.emit(
        "check: %d gate(s) run: %d green, %d red before the picks (%s), %d red and already open (%s), %d NEW red (%s), %d unjudged (%s)"
        % (
            len(touched),
            len(cycle.green),
            len(cycle.known_red),
            _names(cycle.known_red),
            len(cycle.open_red),
            _names(cycle.open_red),
            len(cycle.new_red),
            _names(cycle.new_red),
            len(cycle.unjudged),
            _names(cycle.unjudged),
        )
    )
    # 5. Who lands: a new red belongs to the leases whose paths select its gate; one blamed on two or more is then halved over their landed heads (`land_confirm.confirm`), which keeps the first lease at whose head the gate reads red, when the runner names a pinned form and every blamed head is on HEAD's history; a gate that fails either goes to the solo runs instead (`land_confirm._halvable`).
    outcome = land_delta.settle(delta, cycle, gates.selects, accept_red, causes, own=own)
    outcome, own, blame_selects = land_confirm.confirm(
        gates, lock, before, landed, delta, cycle, outcome, own, accept_red, causes, findings
    )
    unjudged = dict(outcome.unjudged)
    for name, detail in accept_blind.items():
        if name not in outcome.red:
            unjudged.setdefault(name, "UNJUDGED: %s" % detail)
    outcome = land_delta.Outcome(
        tuple(n for n in outcome.landed if n not in unjudged), outcome.red, unjudged
    )
    for name in ids:
        if name in outcome.red:
            emit(
                "red: lease %s: %s; its ticks, after-picks and gc are withheld and the lease is kept"
                % (name, outcome.red[name])
            )
        elif name in unjudged:
            mine = set(gates.selects(judged.get(name, ())))
            emit(_finish_line(name, unjudged[name], [g for g in cycle.unjudged if g in mine]))
    withheld = len(outcome.red) + len(unjudged)
    run.step(
        "check",
        1 if withheld else 0,
        "%d withheld of %d" % (withheld, len(ids)) if withheld else "",
    )
    areas = land_delta.group_areas(
        cycle.new_red, delta, blame_selects, findings, uncached=gates.uncached()[0] or (), own=own
    )
    # 6. The tail of every lease that is green, with one after-picks for the batch.
    dirty_before = _dirty_digests(live)
    ticked, failed = _batch_tail(landed, outcome, me, run, kw)
    run.phase("tail")
    written = [p for p, digest in _dirty_digests(live).items() if dirty_before.get(p) != digest]
    still = set(_status_paths(live))
    for line in _tick_commit_lines([p for p in written if p in still]):
        emit(line)
    # 7. The red delta and the green marker.
    settled = {g: s for g, s in verdicts.items() if g not in cycle.unjudged}
    reading = read.reading
    if reading is not None and read.trusted and lazy_kept:
        # QS1: a lazily read gate keeps the reading an eager base read would have kept at the pre-pick HEAD.
        reading = (
            reading[0],
            {**reading[1], **{g: s for g, s in lazy_kept.items() if g not in read.never}},
        )
    if reading is not None and not read.trusted:
        reading = (judged_head, {})
    elif reading is not None and moved_error:
        emit(
            "note: %s; the base reading stays at %s and this run's statuses are not kept"
            % (moved_error, reading[0][:12])
        )
    elif reading is not None and moved_by_picks is not None:
        reading = land_delta.judged_reading(
            reading, judged_head, moved_by_picks, settled, dropped=cut, never=read.never
        )
    # A read-modify-write under the land lock (worklist #a3e47bf8): the marker is read again, as it was before the lock covered the cycle; the drainer's tip re-check writes it only under the land lock (`land_queue._close_rows`), so the read is a guard, not a race.
    now = _marker_now(live, marker)
    after = land_delta.next_marker(
        land_delta.rebase_marker(marker, now, settled),
        base,
        judged_head,
        settled,
        areas,
        held=[*outcome.red, *unjudged, *held],
        outside=outside,
        reading=reading,
    )
    new_outside = sorted({g for area in areas for g in area.outside if g in outside})
    if new_outside:
        emit(
            "note: new red gate(s) %s read state outside the tree: their brief is printed below and they open no area, so no later lease waits on them; rerun them in the checkout on the live branch"
            % ", ".join(new_outside)
        )
    _write_briefs(live, areas, after.open_delta, emit, delta)
    if after != now:
        _write_marker(live, after, emit)
    if after.sha == judged_head:
        state = "green marker at %s" % judged_head[:12]
    else:
        state = "green marker held at %s (%d gate(s) open in %d area(s), %d lease(s) held)" % (
            after.sha[:12] or "none",
            len(after.open_delta),
            len(set(after.open_delta.values())),
            len(outcome.red) + len(unjudged) + len(held),
        )
    emit(
        "batch: %d lease(s) landed%s, %d ticked, %d red%s, %d unjudged%s, %d failed after the check%s; %d base run(s) and %d gate run(s) for %d lease(s); %s"
        % (
            len(ids),
            held_text,
            len(ticked),
            len(outcome.red),
            " (%s)" % " ".join(n for n in ids if n in outcome.red) if outcome.red else "",
            len(unjudged),
            " (%s)" % " ".join(n for n in ids if n in unjudged) if unjudged else "",
            len(failed),
            " (%s)" % " ".join(failed) if failed else "",
            gates.base_runs,
            gates.cycle_runs,
            len(ids),
            state,
        )
    )
    return 1 if outcome.red or unjudged or failed or waiting or areas or run.rc else 0
