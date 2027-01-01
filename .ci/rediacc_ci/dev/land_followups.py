"""The follow-ups a landing owes after its picks are on the branch (rail 4 of the bookkeeping rails).

`run(root, me, landed_shas, accepts_run)` runs, in order, one step each, every one printing `step <name> rc=<n>`:

1. one `worklist.py --box-judge <me> <plan> <sig> --write` per landed box no investigation row has read since (only with `investigate=True`; `wl_boxaudit.uninvestigated`), so the row is a judge's reading of the box against the landed diff. The `partial` rows this step wrote from 2026-12-04 to 2026-12-06, worded "recorded by land at <sha>, not read", read no box text, and every reader skips them (`wl_boxaudit.unread_investigation`);
2. `wl_tickproven.tick_proven(root, me, write=True)` with the accepts the landing just ran;
3. a second generate pass (the whole `gen-docs --write`), committing exactly the paths it rewrote in that run, read from a before/after status of the tree; a path that was already dirty before the run is never committed (unchanged or moved), and a moved one is named in a `note:` line. The commit carries one `PR-TASK:` line, `worktree_land_run.pr_task_line` over the landed commits' lines (`landed_trailers`): their shared epic, else the landing-tooling epic (worklist #dca1e56b);
4. one worklist item per review mark the landing refused.

A red step makes `report` return non-zero and print an `owed:` line naming it. Every effect is a keyword callable, so a test plants each one.
"""

from __future__ import annotations

import importlib
import os
import pathlib
import shlex
import sys
import tempfile
from typing import Any, NamedTuple

# worktree_land_run imports this module back; each reads the other only at call time.
from rediacc_ci import paths
from rediacc_ci.dev import git_bounded, worktree_land_run


class Step(NamedTuple):
    name: str
    rc: int
    detail: str


TAIL = 400
# Every generated output the whole `gen-docs --write` may rewrite is a candidate (QUEUE.md, INDEX.md, plan-boxes.json, the doc-registry and port-brief regions, ...); the paths the generators moved are read from a before/after status of the tree, so no list of outputs can go stale. The machine-written stores below change under other sessions while the step runs and are never generator outputs.
LIVE_STORES = (
    "agent/ledgers/",
    "agent/worklist/",
    "agent/reviews/",
    "agent/reggate/",
    ".claude/settings.local.json",
)
GEN_CMD = ("npx", "tsx", "scripts/gen/gen-docs.ts", "--write")


def _stop_module(root, name):
    """The hook module `name` (wl_boxaudit, wl_tickproven) of the tree `root`."""
    path = str(pathlib.Path(root) / ".claude" / "hooks" / "stop")
    added = path not in sys.path
    paths.on_sys_path(path)
    try:
        return importlib.import_module(name)
    finally:
        if added and path in sys.path:
            sys.path.remove(path)


def _git(root, *args):
    """A git step; a commit takes the hooked bound (`git_bounded.bound_for`), a read the plain one."""
    return git_bounded.run(
        ["git", *args],
        timeout=git_bounded.bound_for(args),
        cwd=str(root),
        capture_output=True,
        text=True,
    )


def _bounded(argv, root, step):
    """`worktree_land_run.step_run`: the process bounded, its whole group stopped past the bound or when the land ends (item #12c0af81). That module imports this one back, so it is read only at call time."""
    return worktree_land_run.step_run(argv, root, step)


def _worklist(root, *args):
    script = pathlib.Path(root) / ".claude" / "hooks" / "stop" / "worklist.py"
    return _bounded(
        [sys.executable, str(script), *args],
        root,
        "followups worklist.py %s" % (args[:1] or ("",))[0],
    )


def default_investigate(root, me, _landed_shas):
    """The judge command of every landed box nothing has read (`wl_boxaudit.uninvestigated`), run as given; `(rc, detail)`. The judge reads the landed commits from the trailers itself, so the landed shas go unread."""
    boxaudit = _stop_module(root, "wl_boxaudit")
    rows = boxaudit.uninvestigated_cached(root, me)
    bad = []
    for key, _line, command in rows:
        argv = command.split(" ", 1)[1] if command.startswith("worklist.py ") else command
        done = _worklist(root, *shlex.split(argv))
        if done.returncode:
            bad.append("%s: %s" % (key, (done.stderr or done.stdout).strip()[-TAIL:]))
    return (1 if bad else 0), "; ".join(bad)


def default_tick(root, me, accepts_run):
    """`tick_proven(write=True)`; `(rc, detail)`."""
    tickproven = _stop_module(root, "wl_tickproven")
    result = tickproven.tick_proven(root, me, write=True, accepts=accepts_run)
    if result.commit_error:
        # The head: `_commit` names the cause first and that nothing is left staged.
        return 1, result.commit_error[:TAIL]
    return 0, "%d ticked" % len(result.tickable)


def default_generate(root):
    done = _bounded(list(GEN_CMD), root, "followups generate")
    return done.returncode, (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""


def _dirty(root, paths):
    done = _git(
        root,
        "--no-optional-locks",
        "status",
        "--porcelain",
        "--untracked-files=all",
        *(("--", *paths) if paths else ()),
    )
    if done.returncode:
        raise RuntimeError("git status failed: %s" % (done.stderr or done.stdout).strip()[-TAIL:])
    rels = [line[3:] for line in done.stdout.splitlines() if line[3:]]
    if not paths:
        rels = [r for r in rels if not r.startswith(LIVE_STORES)]
    return rels


def _repo_state(root, rel):
    """The state of the nested git repository (a submodule or an untracked repo) at `rel`, as bytes: its HEAD, its status, its tracked diff and the bytes of every untracked file, so a second change inside an already dirty repository shows. A failing git call raises RuntimeError naming it."""
    base = pathlib.Path(root) / rel
    parts = []

    def nested(*args):
        done = git_bounded.run(
            ["git", "--no-optional-locks", *args],
            timeout=git_bounded.bound_for(args),
            cwd=str(base),
            capture_output=True,
        )
        if done.returncode:
            raise RuntimeError(
                "git %s failed in %s: %s"
                % (args[0], rel, done.stderr.decode("utf-8", "replace").strip()[-TAIL:])
            )
        return done.stdout

    head = git_bounded.run(
        ["git", "rev-parse", "--verify", "-q", "HEAD"],
        timeout=git_bounded.GIT_TIMEOUT_S,
        cwd=str(base),
        capture_output=True,
    )
    parts.append(head.stdout if not head.returncode else b"no HEAD\n")
    status = nested("status", "--porcelain=v1", "-z", "--untracked-files=all")
    parts.append(status)
    if not head.returncode:
        parts.append(nested("diff", "HEAD"))
    for entry in status.split(b"\0"):
        if entry.startswith(b"?? "):
            name = entry[3:].decode("utf-8", "replace")
            try:
                parts.append(name.encode() + b"\0" + (base / name).read_bytes())
            except OSError as exc:
                raise RuntimeError(
                    "cannot read untracked file %s/%s: %s" % (rel, name, exc)
                ) from exc
    return b"\0".join(parts)


def _snapshot(root, paths):
    """Dirty path -> its state, so a second change to an already dirty output shows: the file's bytes, None when the path is gone, and for a dirty directory (a submodule, or an untracked nested git repository that status collapses to one `dir/` entry) the full state of that repository (`_repo_state`). Untracked plain directories are listed file by file; any other unreadable path raises RuntimeError."""
    out: dict[str, Any] = {}
    for rel in _dirty(root, paths):
        path = pathlib.Path(root) / rel
        if not os.path.lexists(path):
            out[rel] = None
        elif path.is_dir():
            out[rel] = _repo_state(root, rel)
        else:
            try:
                out[rel] = path.read_bytes()
            except OSError as exc:
                raise RuntimeError("cannot read dirty output %s: %s" % (rel, exc)) from exc
    return out


def _holder(root, sha):
    """The checkout that holds commit `sha`: `root`, else the first submodule holding it, else `root` (whose git then names what is missing). `--no-lazy-fetch` keeps a partial clone from asking its remote for a submodule's commit."""

    def holds(repo):
        return not _git(repo, "--no-lazy-fetch", "cat-file", "-e", sha + "^{commit}").returncode

    if holds(root):
        return root
    listed = _git(root, "config", "--file", ".gitmodules", "--get-regexp", r"\.path$")
    for line in listed.stdout.splitlines() if not listed.returncode else ():
        sub = pathlib.Path(root) / line.partition(" ")[2].strip()
        if (sub / ".git").exists() and holds(sub):
            return sub
    return root


def landed_trailers(root, shas):
    """The distinct `PR-TASK:` and `Plan-Box:` lines of the landed commits, in order, so a follow-up commit names the epics it serves (#5d54ac6d: 31 regenerate commits carried none and failed check:ci-pr-task-trailers). A landed sha may be a submodule's own pick, so one the console does not hold is read in the submodule that does (batches 2858 to 2948: `upload-pack: not our ref`, and the generate step never ran). RuntimeError names a landed sha no repository holds, which the follow-up step reports as a red step."""
    seen: list[str] = []
    for sha in shas:
        done = _git(_holder(root, sha), "log", "-1", "--format=%B", sha)
        if done.returncode:
            raise RuntimeError(
                "git log -1 %s failed (rc=%d): %s"
                % (sha, done.returncode, (done.stderr or "").strip() or "no output")
            )
        for raw in (done.stdout or "").splitlines():
            line = raw.strip()
            if line.startswith(("PR-TASK:", "Plan-Box:")) and line not in seen:
                seen.append(line)
    return seen


def second_generate(root, generate=default_generate, paths=(), emit=print, trailers=()):
    """Run the generators once more and commit what they moved; `(rc, detail)`. With `paths` given, the caller names the outputs and every one that moved is committed. With none, every path outside LIVE_STORES that was clean before and moved is committed, and a path that was already dirty before the run and moved is left uncommitted (its earlier edit may belong to another session) and named in a `note:` line."""
    before = _snapshot(root, paths)
    rc, detail = generate(root)
    if rc:
        return rc, detail
    after = _snapshot(root, paths)
    changed = sorted(
        rel for rel, content in after.items() if rel not in before or before[rel] != content
    )
    left = [] if paths else [rel for rel in changed if rel in before]
    moved = [rel for rel in changed if rel not in left]
    if left:
        emit(
            "note: gen-docs moved %d path(s) that were already dirty before the run and are left uncommitted: %s"
            % (len(left), ", ".join(left))
        )
    if not moved:
        return 0, "nothing moved" if not left else "moved only already-dirty paths, none committed"
    body = (
        "chore(land): regenerate %s after the landing ticks\n\n"
        "The ticks changed the inputs of the generated outputs; the landing ran the generators again and commits what moved.\n\n"
        "%sRelease-Note: none -- regenerated outputs of landed ticks\n"
        % (
            ", ".join(moved),
            worktree_land_run.pr_task_line(trailers)
            + "\n"
            + "".join(t + "\n" for t in dict.fromkeys(trailers) if t.startswith("Plan-Box:")),
        )
    )
    fd, msg = tempfile.mkstemp(prefix="land-followups-", suffix=".msg")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(body)
        added = _git(root, "add", "--", *moved)
        done = _git(root, "commit", "-F", msg, "--", *moved) if not added.returncode else added
        if done.returncode:
            # A refused commit would leave its own paths staged, and `git cherry-pick` refuses a staged index, so the next batch could not start.
            back = _git(root, "reset", "-q", "HEAD", "--", *moved)
            if back.returncode:
                emit(
                    "note: the refused regenerate commit left its paths staged (git reset rc=%d: %s); the next batch is refused until `git reset -q HEAD -- %s` runs"
                    % (back.returncode, back.stderr.strip()[-TAIL:], shlex.join(moved))
                )
    finally:
        os.unlink(msg)
    return done.returncode, (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""


def default_add(root, me, text):
    done = _worklist(root, "--add", me, text)
    return done.returncode, (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""


def run(
    root,
    me,
    landed_shas,
    accepts_run,
    *,
    investigate=False,
    refused_marks=(),
    investigate_fn=None,
    tick_fn=None,
    generate_fn=None,
    add_fn=None,
    emit=print,
):
    """The follow-up steps of a landing, each emitted as `step <name> rc=<n>`. A step that raises is rc=1."""
    steps = []

    def step(name, call):
        try:
            rc, detail = call()
        except (
            OSError,
            ValueError,
            RuntimeError,
            ImportError,
            AttributeError,
            KeyError,
        ) as exc:  # a broken follow-up is a red step, never a crash of the landing
            rc, detail = 1, "%s: %s" % (type(exc).__name__, exc)
        steps.append(Step(name, rc, detail))
        emit("step %s rc=%d%s" % (name, rc, (" " + detail) if rc and detail else ""))

    if investigate:
        step(
            "followup investigate",
            lambda: (investigate_fn or default_investigate)(root, me, list(landed_shas)),
        )
    step("followup tick-proven", lambda: (tick_fn or default_tick)(root, me, accepts_run))
    step(
        "followup generate",
        lambda: second_generate(
            root,
            generate_fn or default_generate,
            emit=emit,
            trailers=landed_trailers(root, landed_shas),
        ),
    )

    def file_marks():
        bad = []
        for note in refused_marks:
            rc, detail = (add_fn or default_add)(
                root, me, "(%s) review mark refused at landing: %s" % (me[:8], note)
            )
            if rc:
                bad.append(detail or note)
        return (1 if bad else 0), "; ".join(bad)

    if refused_marks:
        step("followup refused-marks", file_marks)
    return steps


def report(steps, emit=print):
    """The exit code of the follow-ups: 0 when every step is green, else 1 with an `owed:` line per red step."""
    red = [s for s in steps if s.rc]
    for s in red:
        emit("owed: %s (rc=%d) %s" % (s.name, s.rc, s.detail))
    return 1 if red else 0
