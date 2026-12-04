"""`./run.sh worktree land <id> --run`: execute the picks `land` prints (PLAN-drain-throughput Design D, DT12); `--all` (`land_all`, PLAN-landing-all D1 and D2) runs the whole landing around them: picks, generate, check, ticks, after-picks, review-commit and gc. The land lock covers the writes (picks, generate, and the tail from ticks to gc) and is released while the check runs, so a second land queues for minutes behind the picks rather than behind a narrow run. One case still holds it through a check: a red read while another land moved the checkout runs again under the lock, over a still tree, and a land that comes meanwhile queues behind that rerun. The narrow check judges only what the picks made red: it runs once over the pre-pick tree and once after the picks, each with `--json`, and a gate red after the picks stops the land only when it was green or absent before (a base whose verdict cannot be read counts every red as new).

Order: each submodule's picks, then the gitlink commit that bumps it, then the console's picks one at a time. A conflicted pick is settled from git's index stages by the resolver table (`.ci/config/land-resolvers.json`, read through `land_resolvers`, PLAN-landing-all D1): a console file whose every hunk sits inside a `gen-docs` region takes HEAD's side and gen-docs runs; any other path takes the first matching rule, and a rule that keeps HEAD's copy of a generated output runs that artifact's registry generator before the pick continues. Every conflicted path is classified before any is written, so one path no rule settles (a code file, a same-key JSON edit) stops the pick with every unsettled path and its reason printed and the conflict left as git marked it. A submodule commit that adds a `drizzle/NNNN_<slug>.sql` migration lands through `land_migrations.land_pick` (D3): a number HEAD already holds is renumbered to the next free one with the journal rebuilt. A git step refused because another git process holds the index lock (a background reviewer running git in the same repository) waits and retries a bounded number of times, resuming a pick left in progress with `cherry-pick --continue`; a lock still held is named as a lock, never as a conflict. Afterwards new test files are placed on a shard and the queued TICK rows are applied. One line per step, with its rc.

A pick that applies to nothing (HEAD already holds its change through another commit) is skipped with `cherry-pick --skip` and recorded in the superseded ledger with the HEAD that held it, the row gc reads as landed. A single land leaves a pick it cannot settle in progress for the lead. A batch (`land_batch`) leaves none: it aborts the pick, takes the lease's own commits back with `reset --keep` once every commit since the lease began is that lease's, names the lease `deferred:` and goes on with the next one.

`execute` is the testable core: it takes the resolved plan and runs git in the directories given.
"""

from __future__ import annotations

import contextlib
import dataclasses
import hashlib
import json
import os
import pathlib
import re
import shlex
import signal
import subprocess
import sys
import tempfile
import time
from typing import NamedTuple

# land_resolvers imports this module back for the gen-docs predicates; both read each other only at call time.
from rediacc_ci.dev import land_migrations
from rediacc_ci.dev import land_resolvers as lr

GEN_DOCS = ("npx", "tsx", "scripts/gen/gen-docs.ts", "--write")
SHARD_CHECK = ("npx", "tsx", "scripts/gates/check-shard-manifest-coverage.ts")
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
PICKED_LINE = "(cherry picked from commit %s)"
HAND_EDITED = "hand-edited"
TAKE_HEAD = "take-head"
# `--all` (D1): the lock `worktree refresh` and the review hook read, the check step's fallback and its migration check.
LAND_LOCK = "rediacc-land.lock"
# The lock covers the writes of a landing (picks, generate, then ticks, after-picks, review-commit and gc) and is released for the check, so a long narrow run holds no other land back. `LAND_SEQ` counts the takes of the lock: a check reads it before and after to learn whether another land wrote into the checkout meanwhile.
LAND_SEQ = "rediacc-land.seq"


def _env_seconds(name, default):
    try:
        return max(0.0, float(os.environ.get(name, "")))
    except ValueError:
        return default


# A land that finds the lock held queues for it this long before it is refused; the tail of a landing whose check already ran waits longer, since refusing it would throw the check away.
LAND_WAIT = _env_seconds("REDIACC_LAND_LOCK_WAIT", 900.0)
LAND_TAIL_WAIT = _env_seconds("REDIACC_LAND_TAIL_WAIT", 3600.0)
LAND_POLL = 2.0
# One check command past this many seconds is stopped with rc 124 and named as no verdict (0 disables the limit).
CHECK_TIMEOUT = _env_seconds("REDIACC_LAND_CHECK_TIMEOUT", 5400.0)
TIMED_OUT = 124
NARROW = "npm run ci -- --narrow"
JOURNAL_CHECK = "cd private/account && npx vitest run tests/integration/migration-journal.test.ts"
# `--apply-ticks` labels each row `<plan>#<sig> <state> (agent <last 12 of the agent id>)`.
REFUSED_ROW_RE = re.compile(r"^\s*REFUSED\s+.*?\(agent ([^)\s]+)\)", re.MULTILINE)
PLAN_BOX_RE = re.compile(r"^Plan-Box:\s*(\S+?\.md)#([0-9a-f]{8})\b", re.MULTILINE)
LAND_CHECK_RE = re.compile(r"^Land-Check:\s*(.+?)\s*$", re.MULTILINE)
# Risk 4: only a backticked command followed by `rc 0` is taken from a box.
APPLY_TICKS_SUMMARY_RE = re.compile(r"^apply-ticks: \d+ row\(s\)", re.MULTILINE)
ACCEPT_RE = re.compile(r"`([^`]+)`\s+rc 0\b")
PLACEHOLDER_RE = re.compile(r"<[A-Za-z][\w-]*>")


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
    return subprocess.run(
        ["git", *args],
        cwd=str(cwd),
        capture_output=True,
        text=True,
        check=False,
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


def _failed_pick_stop(cwd, done, what, prefix=""):
    """The stop line for a pick that failed: the conflicted paths (under `prefix`, a submodule's key), a held lock with its full path, or git's own first line."""
    left = (
        "the cherry-pick is left in progress"
        if _picking(cwd) or _sequencing(cwd)
        else "the pick of %s did not run" % what
    )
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
        return "stop: conflict in %s; the cherry-pick is left in progress" % " ".join(paths)
    return "stop: the pick of %s failed without a conflicted path: %s; %s" % (
        what,
        _first_line(done.stderr or done.stdout) or "rc=%d" % done.returncode,
        left,
    )


def _trailers(messages):
    seen: list[str] = []
    for message in messages:
        for line in message.splitlines():
            if line.startswith(TRAILER_KEYS) and line not in seen:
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


class Runner:
    def __init__(self, emit):
        self.emit = emit
        self.rc = 0
        self.landed: list[tuple[str, str]] = []  # (lease sha, landed sha), in landing order

    def step(self, name, rc, detail=""):
        self.emit("step %s rc=%d%s" % (name, rc, (" " + detail) if detail else ""))
        if rc:
            self.rc = 1
        return rc


def _dirty_index(dirs):
    return [str(d) for d in dirs if git(d, "diff", "--cached", "--quiet").returncode != 0]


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
    """What the conflict resolution of one run reads: the resolver table (loaded on the first conflict), the registry generators, the gen-docs command and the bench inputs of a migration renumber. `migrations` collects `(key, landed sha, renames)` per migration pick. `execute` writes back `lease_id`, `skipped` (the lease shas whose pick was empty and skipped) and `picks_done` (True once every pick landed or was skipped, so a later failure is not a pick's)."""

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
    done = subprocess.run(
        ["git", "ls-files", "-u", "-z", "--", path],
        cwd=str(cwd),
        capture_output=True,
        check=False,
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
        blob = subprocess.run(
            ["git", "cat-file", "blob", fields[1].decode()],
            cwd=str(cwd),
            capture_output=True,
            check=False,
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
    if not _regenerate(cwd, run, ctx, regen, paths, emit):
        return False
    adds = [p for p, content, _again, _how in settled if content is not None]
    outputs = [
        ":(glob)%s" % g for again in regen if again not in GEN_DOCS_KEYS for g in ctx.outputs(again)
    ]
    rc = retry_lock(cwd, "add", "--", *adds).returncode if adds else 0
    if not rc and outputs:
        rc = retry_lock(cwd, "add", "-u", "--", *outputs).returncode
    if run.step("add resolved", rc):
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
    path = pathlib.Path(store.stdout.strip() or ".") / SUPERSEDED_REL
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
    except OSError as exc:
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


def _land_migration(run, ctx, key, sub, sha):
    """One migration pick through `land_migrations.land_pick`, renumbering a number HEAD holds. True on success."""
    records = ctx.records_dir if ctx.records_dir is not None else ctx.live / RECORDS_REL
    try:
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
    ctx.migrations.append((key, landed.sha, landed.renames))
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
        run.emit(_failed_pick_stop(sub, pick, key, prefix))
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
            ok = _pick_group(run, ctx, key, sub, group)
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
        return True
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
        return True
    run.step("pick %s" % sha[:12], 1)
    run.emit(_failed_pick_stop(live, pick, sha[:12]))
    return False


def picked_by_hand(cwd, sha):
    """True when a commit reachable from HEAD but not from `sha` carries `(cherry picked from commit <full sha>)`: the lease commit already landed through a hand `cherry-pick -x` (finding #83c66e08), which a plan resolved before the picks cannot know."""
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
    return done.returncode == 0 and bool(done.stdout.strip())


def _skip_landed(cwd, shas, key, emit):
    """`shas` without the ones a hand pick already landed, one `skip pick` line each."""
    kept = []
    for sha in shas:
        if picked_by_hand(cwd, sha):
            emit("skip pick %s %s: already landed by a `cherry-pick -x` on HEAD" % (key, sha[:12]))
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
    live = plan.live
    dirty = _dirty_index([live, *(d for _k, d, _s in plan.subs)])
    if dirty:
        emit("refused: staged changes in %s" % ", ".join(dirty))
        return 1
    branch = git(live, "symbolic-ref", "--short", "-q", "HEAD").stdout.strip()
    for key, sub, planned in plan.subs:
        shas = _skip_landed(sub, planned, key, emit)
        if shas and not _land_sub(plan, run, key, sub, shas, branch, ctx):
            return 1
    for sha in _skip_landed(live, plan.console, ".", emit):
        if not _land_console(plan, run, ctx, sha):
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
            tail = (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""
            run.step("review-mark %s %s" % (finding, landed[:12]), done.returncode, tail)


def _coverage(live, shard_check):
    done = subprocess.run(
        list(shard_check), cwd=str(live), capture_output=True, text=True, check=False
    )
    return done.returncode, done.stdout + done.stderr


def _apply_ticks(live, me, agent, run):
    """`worklist.py --apply-ticks <me> --write`, its lines shown as they are, as one step.

    The verb exits 1 when any queued row was refused, and the queue holds every finished writer's rows, so a row of another lease (one left waiting on a commit not landed yet, or refused for its own reasons) used to fail a landing whose every pick succeeded (2026-12-03). With `agent`, the lease's own writer, the step fails only on a REFUSED row that writer queued; refused rows of other leases are named in the step line and kept. Without `agent`, or when the verb failed without a REFUSED row (a usage or identity error), its exit code stands.
    """
    script = pathlib.Path(live) / ".claude" / "hooks" / "stop" / "worklist.py"
    done = subprocess.run(
        [sys.executable, str(script), "--apply-ticks", me, "--write"],
        cwd=str(live),
        capture_output=True,
        text=True,
        check=False,
    )
    output = (done.stdout or "") + (done.stderr or "")
    for line in output.splitlines():
        run.emit(line)
    refused = REFUSED_ROW_RE.findall(done.stdout or "")
    if not done.returncode or not agent or not refused:
        run.step("apply-ticks", done.returncode)
        return
    if done.returncode != 1 or not APPLY_TICKS_SUMMARY_RE.search(done.stdout or ""):
        # The verb's refusal exit is 1 and it prints its summary line last; anything else is a failure of its own, whatever rows were printed before it.
        run.step("apply-ticks", done.returncode)
        return
    mine = [a for a in refused if a == agent[-len(a) :] and a != "?"]
    others = len(refused) - len(mine)
    if mine:
        run.step("apply-ticks", done.returncode, "%d refused row(s) of this lease" % len(mine))
        return
    run.step(
        "apply-ticks",
        0,
        "%d refused row(s) of other lease writers kept in the queue; none of agent %s"
        % (others, agent[-12:]),
    )


def after_picks(live, me, *, emit=print, shard_check=SHARD_CHECK, agent="") -> int:
    """Place new tests on a shard when the coverage gate names a lane, then apply the queued ticks for `me`.

    A lane the gate sends to another verb (a bucketed lane's `check-lane-budget.ts --rebalance`, quality-code's `gate-bind`) is a stop for the lead: it is named with the gate's own line. After a placement the gate runs again, so a red gate is never reported green because `shard:place` itself succeeded. `agent` is the landed lease's writer, which `_apply_ticks` judges refused rows by.
    """
    run = Runner(emit)
    code, text = _coverage(live, shard_check)
    lanes = list(dict.fromkeys(SHARD_PLACE_RE.findall(text)))
    refused = [m.group(0).strip() for m in UNPLACEABLE_RE.finditer(text)]
    if not code:
        emit("step shard-coverage rc=0")
    for lane in lanes:
        done = subprocess.run(
            ["npm", "run", "shard:place", "--", lane],
            cwd=str(live),
            capture_output=True,
            text=True,
            check=False,
        )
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
    if me:
        _apply_ticks(live, me, agent, run)
    return run.rc


# ---------------------------------------------------------------- land <id> --all (PLAN-landing-all D1, D2)


class AllSteps(NamedTuple):
    """The steps of `land_all` that read the lease record and the worklist, supplied by `worktree_lease`.

    `ticks()` -> (lines, rc) runs `land <id> --ticks --run`; `review_commit()` -> (rc, text) runs `worklist.py --review-commit <me>`; `gc()` -> (rc, lines) runs `run_gc(write=True, only=<id>)`; `box_text(plan, sig)` -> the open box's text, or None.
    """

    ticks: object
    review_commit: object
    gc: object
    box_text: object


def land_lock_path(live) -> pathlib.Path:
    """`<git-common-dir>/rediacc-land.lock` of the checkout `live`, the file `worktree refresh` and the review hook read."""
    common = git(live, "rev-parse", "--git-common-dir").stdout.strip() or ".git"
    path = pathlib.Path(common)
    return (path if path.is_absolute() else pathlib.Path(live) / path) / LAND_LOCK


def _pid_alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except OSError:
        return True
    return True


def _land_seq(live) -> int:
    try:
        return int(
            (land_lock_path(live).with_name(LAND_SEQ)).read_text(encoding="utf-8").split()[0]
        )
    except (OSError, ValueError, IndexError):
        return 0


def take_land_lock(live, lease_id, wait=0.0, emit=None):
    """`(path, "")` once the lock holds this pid, or `(None, reason)` while another live land holds it. A lock whose pid is gone is taken over; an unreadable one is held, since its holder cannot be shown gone.

    With `wait` seconds the land queues: it polls every `LAND_POLL` seconds until the holder lets go, says so once through `emit`, and is refused only when the wait runs out. Each take bumps `LAND_SEQ` while it holds the lock."""
    path = land_lock_path(live)
    deadline = time.monotonic() + wait
    said = False
    stale = 0
    while True:
        try:
            fd = os.open(str(path), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
        except FileExistsError:
            try:
                words = path.read_text(encoding="utf-8").split()
            except OSError:
                words = []
            if words and words[0].isdigit() and not _pid_alive(int(words[0])) and stale < 2:
                stale += 1
                path.unlink(missing_ok=True)
                continue
            holder = " ".join(words[:2]) or "an unreadable holder"
            if time.monotonic() < deadline:
                if emit and not said:
                    emit(
                        "waiting: another land holds %s (pid %s); queued for up to %d s"
                        % (path, holder, wait)
                    )
                    said = True
                stale = 0
                LOCK_SLEEP(LAND_POLL)
                continue
            after = " after %d s in the queue" % wait if said else ""
            return None, "another land holds %s (pid %s)%s" % (path, holder, after)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write("%d %s\n" % (os.getpid(), lease_id))
        seq = path.with_name(LAND_SEQ)
        try:
            seq.write_text("%d\n" % (_land_seq(live) + 1), encoding="utf-8")
        except OSError as exc:
            # An uncounted take would let a check over a checkout this land moved read as still (review 3a7b96b5.4), so the take is refused.
            path.unlink(missing_ok=True)
            return None, "the take of %s could not be counted in %s (%s)" % (path, seq, exc)
        return path, ""


class LandLock:
    """This land's hold on the land lock: taken for the picks and generate, released for the check, taken again for the tail. `release` removes the file only while this object holds it, so it never removes another land's lock."""

    def __init__(self, live, label, emit):
        self.live, self.label, self.emit = live, label, emit
        self.path = None

    def take(self, wait) -> str:
        """ "" once held, else the reason."""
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


def unlocked_check(lock, run, command, base=None):
    """Run one check command with the land lock released, so other lands pick meanwhile. Green is final: the tree it judged holds this land's commits. A red read while another land wrote into the checkout (the take count or HEAD moved, or a land holds the lock now) is not trusted, and the command runs once more under the lock, over a still tree. A timeout is never run again.

    With `base` (a `Base`, for a narrow command already carrying `--json`), the verdict is judged against it (`judge`): a red whose every red gate was red before the picks reads green, and the two lists are printed for the verdict that stands."""
    mark = lock.mark()
    lock.release()
    done, said = _judged(lock.live, command, base)
    if done.returncode == 0 or _timed_out(done):
        _say(run, said)
        return done
    if lock.mark() == mark and not land_lock_path(lock.live).exists():
        _say(run, said)
        return done
    run.emit(
        "note: another land moved the checkout while `%s` ran red (rc %d), so it runs again under the land lock"
        % (command, done.returncode)
    )
    why = lock.take(LAND_TAIL_WAIT)
    if why:
        _say(run, said)
        run.emit("note: %s, so the red of the moved checkout stands" % why)
        return done
    try:
        done, said = _judged(lock.live, command, base)
        _say(run, said)
        return done
    finally:
        lock.release()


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
    command = "%s --json" % narrow
    if paths is not None:
        command += " --paths %s" % " ".join(shlex.quote(p) for p in paths)
    return command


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
    """`(verdict, lines)`: `done` judged against `base`. Green, a timeout, or no base stand as they are. A red stands unless its report names at least one red gate and every one of them was red before the picks, in which case the verdict reads rc 0; a red whose report cannot be read, or names no red gate, stands (fail closed)."""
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


def _judged(live, command, base):
    return judge(_bash(live, command), base)


def _say(run, lines):
    for line in lines:
        run.emit(line)


def base_verdict(lock, run, command):
    """Run `command` (a narrow command carrying `--json`) over the pre-pick tree with the land lock released, then take the lock back. Returns `(base, refusal)`: refusal is the reason the lock could not be taken back (nothing has landed yet, so the land is refused). The base is read only when no other land took the lock meanwhile and HEAD stayed put: the one take counted since the mark must be this land's own."""
    seq, head = lock.mark()
    lock.release()
    done = _bash(lock.live, command)
    why = lock.take(LAND_WAIT)
    if why:
        return None, why
    if lock.mark() != (seq + 1, head):
        base = Base(None, "another land moved the checkout while the base ran")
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


def _status_paths(live):
    """The paths `git status` lists in `live`, untracked ones included."""
    out = subprocess.run(
        ["git", "status", "--porcelain=v1", "-z", "--untracked-files=all"],
        cwd=str(live),
        capture_output=True,
        text=True,
        check=False,
    ).stdout
    found, fields = [], out.split("\0")
    i = 0
    while i < len(fields):
        entry = fields[i]
        if len(entry) > 3:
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
        done = subprocess.CompletedProcess(argv, TIMED_OUT, out or "", why)
        done.timed_out = True
        return done
    except BaseException:
        _stop_group(proc)
        raise
    return subprocess.CompletedProcess(argv, proc.returncode, out, err)


def _timed_out(done) -> bool:
    """Whether `_bash` stopped the command at its limit. A command that exits 124 on its own is a red, not a timeout (review 3a7b96b5.3)."""
    return bool(getattr(done, "timed_out", False))


def _registry(live):
    try:
        return json.loads((pathlib.Path(live) / REGISTRY_REL).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"artifacts": []}


def _matches(globs, path):
    return any(lr.glob_match(g, path) for g in globs)


def _generate(plan, run, ctx, before, messages):
    """Each registry artifact whose inputs the picks changed runs its generator; the moved outputs are committed once. True on success."""
    live = plan.live
    changed = git(live, "diff", "--name-only", "%s..HEAD" % before).stdout.split()
    chosen = []
    for artifact in _registry(live).get("artifacts", []):
        inputs, skip = artifact.get("inputs", []), artifact.get("inputs_exclude", [])
        hit = [p for p in changed if _matches(inputs, p) and not _matches(skip, p)]
        if not hit or not artifact.get("generator"):
            continue
        if str(artifact["generator"]).startswith(HAND_EDITED) or artifact.get("hand_reviewed"):
            run.emit(
                "note: %s is hand-edited or hand-reviewed, so landing does not regenerate it (%s)"
                % (artifact["id"], ", ".join(hit[:3]))
            )
            continue
        chosen.append(artifact)
    dirty = _status_paths(live)
    held = sorted({p for a in chosen for p in dirty if _matches(a.get("inputs", []), p)})
    if held:
        run.step("generate", 1, "uncommitted input(s) in the checkout")
        run.emit(
            "stop: generate: uncommitted generator input(s) %s; nothing was regenerated"
            % " ".join(held)
        )
        return False
    for artifact in chosen:
        argv = ctx.gen_cmd if artifact["id"] in GEN_DOCS_KEYS else ctx.generator(artifact["id"])
        if not argv:
            run.step("generate %s" % artifact["id"], 1, "the registry names no generator that runs")
            return False
        done = subprocess.run(
            list(argv), cwd=str(live), capture_output=True, text=True, check=False
        )
        tail = (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""
        if run.step("generate %s" % artifact["id"], done.returncode, tail):
            run.emit("stop: generate %s failed; the picks stay landed" % artifact["id"])
            return False
    moved = [
        p
        for p in _status_paths(live)
        if p not in dirty and any(_matches(a.get("outputs", []), p) for a in chosen)
    ]
    if not moved:
        return True
    ids = [a["id"] for a in chosen if any(_matches(a.get("outputs", []), p) for p in moved)]
    body = [
        "chore(land): regenerate %s after lease %s" % (", ".join(ids), plan.lease_id),
        "",
        "The picks of lease %s changed the inputs of %s; landing ran each generator and commits the moved outputs."
        % (plan.lease_id, ", ".join(ids)),
        "",
        *_trailers(messages),
        "Release-Note: none -- regenerated outputs of landed commits",
    ]
    fd, msg = tempfile.mkstemp(prefix="land-all-", suffix=".msg")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write("\n".join(body) + "\n")
        rc = retry_lock(live, "add", "--", *moved).returncode
        done = retry_lock(live, "commit", "-F", msg, "--", *moved) if not rc else None
    finally:
        os.unlink(msg)
    rc = rc or done.returncode
    detail = (done.stderr or done.stdout).strip()[-TAIL:] if done and rc else ""
    if run.step("commit generated", rc, detail):
        run.emit("stop: the regenerated outputs %s are left uncommitted" % " ".join(moved))
        return False
    return True


def _boxes_of(messages):
    """`[(plan, sig)]` the `Plan-Box:` trailers of the landed commits name, in order."""
    found = []
    for message in messages:
        for plan, sig in PLAN_BOX_RE.findall(message):
            if (plan, sig) not in found:
                found.append((plan, sig))
    return found


def check_commands(messages, box_text, emit):
    """The check step's commands: each served box's backticked Accept commands followed by `rc 0`, then each `Land-Check:` trailer, in order and once each. A command with a `<placeholder>` is named and skipped."""
    found: list[str] = []
    for plan, sig in _boxes_of(messages):
        text = box_text(plan, sig) or ""
        if not text:
            emit("note: %s#%s is no open box, so it names no Accept command" % (plan, sig))
            continue
        accept = text.split("Accept:", 1)[1] if "Accept:" in text else text
        for command in ACCEPT_RE.findall(accept):
            if PLACEHOLDER_RE.search(command):
                emit("note: skipped the Accept command with a placeholder: %s" % command)
            elif command not in found:
                found.append(command)
    for message in messages:
        for command in LAND_CHECK_RE.findall(message):
            if PLACEHOLDER_RE.search(command):
                emit("note: skipped the Land-Check command with a placeholder: %s" % command)
            elif command not in found:
                found.append(command)
    return found


def _check(run, ctx, box_text, narrow, messages, lock, base=None):
    """Run the check commands in the main checkout with the land lock released (`unlocked_check`), stopping at the first red one. True when every one exited 0. With no commit landed there is nothing to check. The narrow run carries `--json` and is judged against `base`, the pre-pick verdict `base_verdict` read."""
    if not messages:
        run.emit("note: no commit landed, so the check step runs nothing")
        return True
    commands = check_commands(messages, box_text, run.emit) or [narrow]
    if ctx.migrations:
        commands.append(JOURNAL_CHECK)
    for command in commands:
        if command == narrow and base is not None:
            done = unlocked_check(lock, run, json_command(narrow), base)
        else:
            done = unlocked_check(lock, run, command)
        tail = (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""
        if run.step("check %s" % command, done.returncode, tail):
            if _timed_out(done):
                run.emit("stop: check `%s` %s" % (command, tail))
            run.emit(
                "stop: check `%s` exited %d; the picks stay landed and the lease is kept"
                % (command, done.returncode)
            )
            return False
    return True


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
    shard_check=None,
    after=None,
    table=None,
    generators=None,
    records_dir=None,
    bench_unapplied=(),
) -> int:
    """`./run.sh worktree land <id> --all --me <me>`: picks with resolvers, generate, check, ticks, after-picks, review-commit, gc, one `step <name> rc=<n>` line each, stopping at the first red. Returns 0 when every step passed.

    Refused before anything runs: a dirty lease (`lease_dirty`, the status rows the caller read), a pick, sequencer, merge or rebase in progress, a staged change, and another live land still holding the land lock after `LAND_WAIT` seconds in the queue. The lock holds this pid for the picks and generate, is released for the check, and is taken again for ticks, after-picks, review-commit and gc; it is removed on success and on failure. Tick writes are not committed: the one combined commit is printed.
    """
    run = Runner(emit)
    dirs = [plan.live, *(d for _k, d, _s in plan.subs)]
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
    staged = _dirty_index(dirs)
    if staged:
        emit("refused: staged changes in %s" % ", ".join(staged))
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
            shard_check=shard_check,
            after=after,
            table=table,
            generators=generators,
            records_dir=records_dir,
            bench_unapplied=bench_unapplied,
        )
    finally:
        lock.release()


def _retake(lock, run, state) -> int:
    """Take the lock again for the tail after the check. 1, with the stop line, when it cannot be taken."""
    why = lock.take(LAND_TAIL_WAIT)
    if why:
        run.step("lock", 1, why)
        run.emit(
            "stop: %s, and its ticks, after-picks, review-commit and gc did not run; run `./run.sh worktree land <id> --ticks --run` and `./run.sh worktree gc --id <id> --write` once the other land is done"
            % state
        )
        return 1
    return 0


def _land_all_locked(plan, me, steps, run, **kw):
    emit = run.emit
    lock = kw["lock"]
    base = None
    planned = _lease_messages(plan)
    if any(planned) and not check_commands(planned, steps.box_text, _quiet):
        base, why = base_verdict(lock, run, json_command(kw["narrow"]))
        if why:
            emit("refused: %s; nothing was picked" % why)
            return 1
    ctx = Context(plan.live)
    before = git(plan.live, "rev-parse", "HEAD").stdout.strip()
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
    if run.step("picks", rc):
        return 1
    messages = [
        plan.messages.get(sha, "")
        for sha in [*(s for _k, _d, shas in plan.subs for s in shas), *plan.console]
    ]
    if run.step("generate", 0 if _generate(plan, run, ctx, before, messages) else 1):
        return 1
    if run.step(
        "check",
        0 if _check(run, ctx, steps.box_text, kw["narrow"], messages, lock, base) else 1,
    ):
        return 1
    if _retake(lock, run, "lease %s is landed and checked green" % plan.lease_id):
        return 1
    dirty_before = _dirty_digests(plan.live)
    lines, rc = steps.ticks()
    for line in lines:
        emit(line)
    if run.step("ticks", rc):
        return 1
    after = kw["after"] or after_picks
    shard = kw["shard_check"] or SHARD_CHECK
    if run.step(
        "after-picks", after(plan.live, me, emit=emit, shard_check=shard, agent=kw["agent"])
    ):
        return 1
    written = [
        p for p, digest in _dirty_digests(plan.live).items() if dirty_before.get(p) != digest
    ]
    rc, text = steps.review_commit()
    for line in (text or "").splitlines():
        emit(line)
    if run.step("review-commit", rc):
        return 1
    rc, lines = steps.gc()
    for line in lines:
        emit(line)
    if run.step("gc", rc):
        return 1
    # The review-commit step commits its own records; what is still uncommitted is the tick batch.
    still = set(_status_paths(plan.live))
    for line in _tick_commit_lines([p for p in written if p in still]):
        emit(line)
    return 0


# ---------------------------------------------------------------- land --batch (finding #401d5201)
#
# `land <id> --all` runs the narrow check once per lease, about 30 minutes a run under load, so a queue of 30 leases took hours. A batch picks every lease in order, runs the generators once and ONE narrow run over the union of the paths the narrow-checked leases landed; a red union is bisected to the lease whose paths are red, and only that lease's ticks, after-picks and gc are withheld.


class BatchLease(NamedTuple):
    """One lease of `land_batch`: its resolved plan, the `AllSteps` that read its record, its writer's agent id and its lease tree's uncommitted rows."""

    plan: LandPlan
    steps: AllSteps
    agent: str = ""
    lease_dirty: tuple = ()


def bisect_red(ids, probe):
    """`(red, unattributed, probes run)` for a set `ids` whose check ran red as a whole. `probe(subset)` is True when the subset is green.

    Halves until each red part is one lease. A red part whose halves are both green is unattributed (a flake, or leases red only together), and every lease in it is withheld: a lease is green only when a probe that held it was green or it was cleared by the halving. A one-lease set is named red with no probe, since its own run already said so."""
    order = {lease: n for n, lease in enumerate(ids)}
    red: list = []
    unattributed: list = []
    count = 0

    def walk(group):
        nonlocal count
        if len(group) == 1:
            red.append(group[0])
            return
        mid = len(group) // 2
        found = False
        for half in (group[:mid], group[mid:]):
            count += 1
            if not probe(half):
                found = True
                walk(half)
        if not found:
            unattributed.extend(group)

    walk(list(ids))
    return sorted(red, key=order.get), sorted(unattributed, key=order.get), count


# A `leases --json` row's `problems` are gc's KEEP reasons; this one (worktree_lease `_repo_facts`) is the state of every finished lease, the reason to land it. Every other problem leaves the lease out.
LANDABLE_RE = re.compile(r"^rule 4: \S+ holds \d+ unlanded commit\(s\): [0-9a-f ]+$")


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


def land_batch(
    leases,
    me,
    *,
    emit=print,
    gen_cmd=GEN_DOCS,
    narrow=NARROW,
    shard_check=None,
    after=None,
    table=None,
    generators=None,
    records_dir=None,
    bench_unapplied=(),
) -> int:
    """`./run.sh worktree land --batch <id>... --all --me <me>`: every lease's picks in order, one generate, one check, then per green lease its ticks, after-picks, review-commit and gc. Returns 0 only when every lease landed green and every step passed.

    Refused before anything runs: no lease, a lease named twice, leases landing into different checkouts, any dirty lease, and what `land_all` refuses (a pick, merge or rebase in progress, a staged change, another live land holding the lock). A lease whose picks stop is deferred, not the batch: its pick is aborted, its own commits are taken back with `reset --keep`, a `deferred:` line names it with its paths and the refresh that settles it in its own tree, and the later leases are picked; the leases that landed are generated, checked and ticked, and the batch returns 1 with the deferred count in its summary. Only a rollback that is refused (a commit of another session sits among the lease's, a staged change is left) or fails stops the batch there: the earlier leases stay landed and are named as unchecked and unticked. No check runs over a tree with a pick in progress."""
    run = Runner(emit)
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
    lives = {os.path.realpath(str(item.plan.live)) for item in leases}
    if len(lives) != 1:
        emit("refused: the leases land into different checkouts (%s)" % ", ".join(sorted(lives)))
        return 1
    dirty = [item for item in leases if item.lease_dirty]
    for item in dirty:
        emit(
            "refused: lease %s has uncommitted work (%s); commit or discard it first"
            % (item.plan.lease_id, ", ".join(list(item.lease_dirty)[:5]))
        )
    if dirty:
        return 1
    live = leases[0].plan.live
    dirs = list(dict.fromkeys([live, *(d for item in leases for _k, d, _s in item.plan.subs)]))
    busy = _in_progress(dirs)
    if busy:
        emit("refused: a pick, merge or rebase is in progress in %s" % ", ".join(busy))
        return 1
    staged = _dirty_index(dirs)
    if staged:
        emit("refused: staged changes in %s" % ", ".join(staged))
        return 1
    lock = LandLock(live, "batch:" + ",".join(ids), emit)
    why = lock.take(LAND_WAIT)
    if why:
        emit("refused: %s" % why)
        return 1
    try:
        return _land_batch_locked(
            leases,
            me,
            run,
            lock=lock,
            gen_cmd=gen_cmd,
            narrow=narrow,
            shard_check=shard_check,
            after=after,
            table=table,
            generators=generators,
            records_dir=records_dir,
            bench_unapplied=bench_unapplied,
        )
    finally:
        lock.release()


class _Landed(NamedTuple):
    item: BatchLease
    ctx: Context
    messages: list
    paths: list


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


def _roll_back(plan, befores, run):
    """Take a stopped lease out of the checkout. Returns `(rolled back, conflicted paths)`.

    First every pick or sequence the lease left in progress is aborted, in the console and each of its submodules, so none stays open whatever follows. Then, only when no checkout holds a staged change (a migration pick stops applied and uncommitted) and `_foreign` finds nothing but the lease's own commits since `befores`, each checkout that moved is reset to its `befores` head with `reset --keep`, the console first: a console reset that fails leaves the submodules as they were. Each abort and each reset is one step line; a refusal is a `rollback` step with rc 1 and its reason, and nothing is reset."""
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
            if _dirty_index([d])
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

    A lease whose picks stop is rolled back (`_roll_back`) and named in a `deferred:` line, and the next lease is picked. The batch stops only when the rollback is refused or fails, or when a lease's picks all landed and a later step of it failed (a review mark), since its commits then stay in the checkout unchecked."""
    landed, deferred = [], []
    for item in leases:
        plan = item.plan
        ctx = Context(plan.live)
        before = git(plan.live, "rev-parse", "HEAD").stdout.strip()
        befores = {".": before}
        for key, sub, _shas in plan.subs:
            befores[key] = git(sub, "rev-parse", "HEAD").stdout.strip()
        rc = execute(
            plan,
            emit=run.emit,
            gen_cmd=kw["gen_cmd"],
            me=me,
            table=kw["table"],
            generators=kw["generators"],
            records_dir=kw["records_dir"],
            bench_unapplied=kw["bench_unapplied"],
            ctx=ctx,
        )
        if run.step("picks %s" % plan.lease_id, rc):
            if ctx.picks_done:
                why = "landed every pick and a later step of it failed, so its commits stay"
            else:
                rolled, paths = _roll_back(plan, befores, run)
                if rolled:
                    _drop_skipped(ctx, run.emit)
                    deferred.append(plan.lease_id)
                    run.emit(_deferred_line(plan.lease_id, paths))
                    continue
                why = "stopped at a pick and is not rolled back (the step above names why), so what it landed stays; no pick is left in progress unless an `abort-pick` step failed"
            run.emit(
                "stop: lease %s %s; no later lease is picked and nothing is checked"
                % (plan.lease_id, why)
            )
            if landed:
                names = " ".join(x.item.plan.lease_id for x in landed)
                run.emit(
                    "stop: lease(s) %s are landed and not checked, ticked or collected; settle lease %s, "
                    "then check them (`%s --paths <their paths>`), run `./run.sh worktree land <id> --ticks --run` "
                    "and `./run.sh worktree gc --id <id> --write` for each"
                    % (names, plan.lease_id, NARROW)
                )
            return landed, deferred, True
        after = git(plan.live, "rev-parse", "HEAD").stdout.strip()
        changed = git(plan.live, "diff", "--name-only", "%s..%s" % (before, after)).stdout.split()
        landed.append(_Landed(item, ctx, _lease_messages(plan), changed))
    return landed, deferred, False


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


def _batch_check(landed, run, narrow, common, lock, base=None):
    """`{lease id: reason}` of the red leases. Every command runs with the land lock released (`unlocked_check`). Each lease's own Accept and Land-Check commands run once per distinct command (the tree is the same for all); the leases with none share ONE narrow run over the union of their landed paths and `common` (the regenerated outputs), bisected when red. A red union first probes `common` alone, and a red `common` withholds every pooled lease without bisecting."""
    red: dict = {}
    seen: dict = {}

    def bash(name, command):
        if command not in seen:
            done = unlocked_check(lock, run, command)
            seen[command] = (done.returncode, (done.stderr or done.stdout).strip()[-TAIL:])
        rc, tail = seen[command]
        run.step("check %s %s" % (name, command), rc, tail if rc else "")
        return rc

    pooled = []
    for entry in landed:
        name = entry.item.plan.lease_id
        if not any(entry.messages):
            run.emit("note: lease %s landed no commit, so its check runs nothing" % name)
            continue
        picked = [
            *(s for _k, _d, shas in entry.item.plan.subs for s in shas),
            *entry.item.plan.console,
        ]
        if not entry.paths and picked and all(sha in entry.ctx.skipped for sha in picked):
            run.emit(
                "note: lease %s: every pick was empty and skipped (HEAD already held each change), so its check runs nothing"
                % name
            )
            continue
        # As `_check`: the lease's own commands, else the narrow run; the journal check after either when a migration landed.
        commands = check_commands(entry.messages, entry.item.steps.box_text, run.emit)
        if not commands:
            pooled.append(entry)
        if entry.ctx.migrations:
            commands = [*commands, JOURNAL_CHECK]
        for command in commands:
            if bash(name, command):
                red[name] = "check `%s` is red" % command
                break
    pooled = [e for e in pooled if e.item.plan.lease_id not in red]
    empty = [e for e in pooled if not e.paths]
    for entry in empty:
        red[entry.item.plan.lease_id] = (
            "it landed commits that change no path, so no narrow run can judge it"
        )
    pooled = [e for e in pooled if e.paths]
    if not pooled:
        return red, 0
    paths_of = {e.item.plan.lease_id: e.paths for e in pooled}
    runs = 0
    timed_out = False

    def probe(group):
        nonlocal runs, timed_out
        runs += 1
        paths = sorted({*common, *(p for lease in group for p in paths_of[lease])})
        if base is None:
            command = "%s --paths %s" % (narrow, " ".join(shlex.quote(p) for p in paths))
        else:
            command = json_command(narrow, paths)
        done = unlocked_check(lock, run, command, base)
        tail = (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""
        run.step(
            "check narrow %s (%d path(s))" % (",".join(group) or "regenerated-outputs", len(paths)),
            done.returncode,
            tail,
        )
        timed_out = _timed_out(done)
        return done.returncode == 0

    group = list(paths_of)
    green = probe(group)
    if not green and timed_out:
        # No verdict about any lease: halving would pay the timeout again per half and still name none.
        for lease in group:
            red[lease] = "the narrow run over the set timed out with no verdict"
    elif not green:
        # Every probe carries `common`, so a red `common` alone would bisect down to single leases and name each one red for a fault none of them caused.
        if common and not probe([]):
            reason = (
                "the narrow run over the regenerated outputs alone timed out with no verdict"
                if timed_out
                else "the narrow run over the regenerated outputs alone is red, so no lease can be judged and none is ticked"
            )
            for lease in group:
                red[lease] = reason
            return red, runs
        named, unattributed, _count = bisect_red(group, probe)
        for lease in named:
            red[lease] = "the narrow run over its own paths is red"
        for lease in unattributed:
            red[lease] = (
                "the narrow run is red over the set and green over each half, so no one lease is named and none is ticked"
            )
    return red, runs


def _planned_paths(plan):
    """The paths a lease's picks will change, read before they land: each console commit's files and each bumped submodule's gitlink."""
    found = {key for key, _d, shas in plan.subs if shas}
    for sha in plan.console:
        out = git(plan.live, "diff-tree", "--no-commit-id", "--name-only", "-r", sha).stdout
        found.update(out.split())
    return sorted(found)


def _land_batch_locked(leases, me, run, **kw):
    emit = run.emit
    live = leases[0].plan.live
    lock = kw["lock"]
    pooled = [
        item
        for item in leases
        if any(_lease_messages(item.plan))
        and not check_commands(_lease_messages(item.plan), item.steps.box_text, _quiet)
    ]
    base = None
    union = sorted({p for item in pooled for p in _planned_paths(item.plan)})
    if union:
        base, why = base_verdict(lock, run, json_command(kw["narrow"], union))
        if why:
            emit("refused: %s; nothing was picked" % why)
            return 1
    before = git(live, "rev-parse", "HEAD").stdout.strip()
    landed, deferred, stopped = _batch_picks(leases, me, run, kw)
    if stopped:
        return 1
    held = ", %d deferred%s" % (len(deferred), " (%s)" % " ".join(deferred) if deferred else "")
    if not landed:
        emit("batch: 0 lease(s) landed%s; nothing is generated, checked or ticked" % held)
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
    common = git(live, "diff", "--name-only", "%s..HEAD" % mid).stdout.split()
    red, narrow_runs = _batch_check(landed, run, kw["narrow"], common, lock, base)
    if _retake(lock, run, "the batch (%s) is landed and checked" % " ".join(ids)):
        return 1
    for name in ids:
        if name in red:
            emit(
                "red: lease %s: %s; its ticks, after-picks and gc are withheld and the lease is kept"
                % (name, red[name])
            )
    run.step("check", 1 if red else 0, "%d red of %d" % (len(red), len(ids)) if red else "")
    dirty_before = _dirty_digests(live)
    after = kw["after"] or after_picks
    shard = kw["shard_check"] or SHARD_CHECK
    ticked, failed = [], []
    for entry in landed:
        name, steps = entry.item.plan.lease_id, entry.item.steps
        if name in red:
            continue
        lines, rc = steps.ticks()
        for line in lines:
            emit(line)
        ok = not run.step("ticks %s" % name, rc)
        ok = ok and not run.step(
            "after-picks %s" % name,
            after(live, me, emit=emit, shard_check=shard, agent=entry.item.agent),
        )
        if ok:
            rc, text = steps.review_commit()
            for line in (text or "").splitlines():
                emit(line)
            ok = not run.step("review-commit %s" % name, rc)
        if ok:
            rc, gc_lines = steps.gc()
            for line in gc_lines:
                emit(line)
            ok = not run.step("gc %s" % name, rc)
        (ticked if ok else failed).append(name)
    written = [p for p, digest in _dirty_digests(live).items() if dirty_before.get(p) != digest]
    still = set(_status_paths(live))
    for line in _tick_commit_lines([p for p in written if p in still]):
        emit(line)
    emit(
        "batch: %d lease(s) landed%s, %d ticked, %d red%s, %d failed after the check%s; %d narrow run(s) for %d lease(s)"
        % (
            len(ids),
            held,
            len(ticked),
            len(red),
            " (%s)" % " ".join(n for n in ids if n in red) if red else "",
            len(failed),
            " (%s)" % " ".join(failed) if failed else "",
            narrow_runs,
            len(ids),
        )
    )
    return 1 if red or failed or run.rc else 0
