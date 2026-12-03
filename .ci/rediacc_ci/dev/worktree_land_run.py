"""`./run.sh worktree land <id> --run`: execute the picks `land` prints (PLAN-drain-throughput Design D, DT12).

Order: each submodule's picks, then the gitlink commit that bumps it, then the console's picks one at a time. A conflicted pick is settled from git's index stages by the resolver table (`.ci/config/land-resolvers.json`, read through `land_resolvers`, PLAN-landing-all D1): a console file whose every hunk sits inside a `gen-docs` region takes HEAD's side and gen-docs runs; any other path takes the first matching rule, and a rule that keeps HEAD's copy of a generated output runs that artifact's registry generator before the pick continues. Every conflicted path is classified before any is written, so one path no rule settles (a code file, a same-key JSON edit) stops the pick with every unsettled path and its reason printed and the conflict left as git marked it. A submodule commit that adds a `drizzle/NNNN_<slug>.sql` migration lands through `land_migrations.land_pick` (D3): a number HEAD already holds is renumbered to the next free one with the journal rebuilt. A git step refused because another git process holds the index lock (a background reviewer running git in the same repository) waits and retries a bounded number of times, resuming a pick left in progress with `cherry-pick --continue`; a lock still held is named as a lock, never as a conflict. Afterwards new test files are placed on a shard and the queued TICK rows are applied. One line per step, with its rc.

`execute` is the testable core: it takes the resolved plan and runs git in the directories given.
"""

from __future__ import annotations

import dataclasses
import json
import os
import pathlib
import re
import shlex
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
REGISTRY_REL = pathlib.PurePath(".ci", "config", "generated-artifacts.json")
RECORDS_REL = pathlib.PurePath(".ci", "cache", "live-deploys")
# The regenerate keys that mean gen-docs: the registry id of the doc regions and the resolver's own name when a rule carries no registry id.
GEN_DOCS_KEYS = ("doc-regions", "gen-docs-region")
HAND_EDITED = "hand-edited"
TAKE_HEAD = "take-head"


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
    """What the conflict resolution of one run reads: the resolver table (loaded on the first conflict), the registry generators, the gen-docs command and the bench inputs of a migration renumber. `migrations` collects `(key, landed sha, renames)` per migration pick."""

    live: pathlib.Path
    gen_cmd: tuple = GEN_DOCS
    table: object = None
    generators: dict | None = None
    records_dir: pathlib.Path | None = None
    bench_unapplied: tuple = ()
    migrations: list = dataclasses.field(default_factory=list)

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


def _stages(cwd, path):
    """`(base, ours, theirs)` bytes of a conflicted path from the index stages 1, 2 and 3; None for an absent stage."""
    listed = subprocess.run(
        ["git", "ls-files", "-u", "-z", "--", path],
        cwd=str(cwd),
        capture_output=True,
        check=False,
    ).stdout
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
        blobs[int(fields[2])] = blob.stdout if blob.returncode == 0 else None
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
        base, ours, theirs = _stages(cwd, p)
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
    if not _regenerate(ctx.live, run, ctx, regen, paths, emit):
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
    """One `cherry-pick -x` sequence, settling each conflict the table settles and continuing. True on success."""
    prefix = key.rstrip("/") + "/"
    pick = retry_lock(sub, "cherry-pick", "-x", *shas)
    # Each continue either finishes the sequence or stops on the next commit's conflict; one resolve per commit at most.
    for _round in range(len(shas) + 1):
        if pick.returncode == 0 or held_lock(sub, pick) or not _picking(sub):
            break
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
    if len(landed) == len(shas):
        run.landed.extend(zip(shas, landed, strict=True))
    elif run.step(
        "landed-count %s" % key,
        1,
        "picked %d commit(s) but %d landed; no gitlink commit bumps a partial tip"
        % (len(shas), len(landed)),
    ):
        return False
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
    """One console pick, settled by the table on a conflict. True on success."""
    live = plan.live
    pick = retry_lock(live, "cherry-pick", "-x", sha)
    if pick.returncode == 0:
        run.step("pick %s" % sha[:12], 0)
        run.landed.append((sha, git(live, "rev-parse", "HEAD").stdout.strip()))
        return True
    resolved = None if held_lock(live, pick) else resolve_pick(live, ".", run, ctx, run.emit)
    if resolved is False:
        return False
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
    live = plan.live
    dirty = _dirty_index([live, *(d for _k, d, _s in plan.subs)])
    if dirty:
        emit("refused: staged changes in %s" % ", ".join(dirty))
        return 1
    branch = git(live, "symbolic-ref", "--short", "-q", "HEAD").stdout.strip()
    for key, sub, shas in plan.subs:
        if not _land_sub(plan, run, key, sub, shas, branch, ctx):
            return 1
    for sha in plan.console:
        if not _land_console(plan, run, ctx, sha):
            return 1
    if me:
        _mark_reviews(plan, run, me)
    return run.rc


def _mark_reviews(plan, run, me):
    """`worklist.py --review-mark <me> <id> fixed <landed sha>` for each `Fixes-Review:` trailer of a landed commit, one step line each."""
    script = pathlib.Path(plan.live) / ".claude" / "hooks" / "stop" / "worklist.py"
    for lease_sha, landed in run.landed:
        for finding in dict.fromkeys(FIXES_REVIEW_RE.findall(plan.messages.get(lease_sha, ""))):
            done = subprocess.run(
                [sys.executable, str(script), "--review-mark", me, finding, "fixed", landed],
                cwd=str(plan.live),
                capture_output=True,
                text=True,
                check=False,
            )
            tail = (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""
            run.step("review-mark %s %s" % (finding, landed[:12]), done.returncode, tail)


def _coverage(live, shard_check):
    done = subprocess.run(
        list(shard_check), cwd=str(live), capture_output=True, text=True, check=False
    )
    return done.returncode, done.stdout + done.stderr


def after_picks(live, me, *, emit=print, shard_check=SHARD_CHECK) -> int:
    """Place new tests on a shard when the coverage gate names a lane, then apply the queued ticks for `me`.

    A lane the gate sends to another verb (a bucketed lane's `check-lane-budget.ts --rebalance`, quality-code's `gate-bind`) is a stop for the lead: it is named with the gate's own line. After a placement the gate runs again, so a red gate is never reported green because `shard:place` itself succeeded.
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
        script = pathlib.Path(live) / ".claude" / "hooks" / "stop" / "worklist.py"
        applied = subprocess.run(
            [sys.executable, str(script), "--apply-ticks", me, "--write"],
            cwd=str(live),
            check=False,
        )
        run.step("apply-ticks", applied.returncode)
    return run.rc
