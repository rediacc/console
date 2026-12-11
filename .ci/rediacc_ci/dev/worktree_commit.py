"""`./run.sh worktree commit --msg <-|file> -- <paths>`: the lease's one non-compound commit call (PLAN-landing-all D2).

It adds and commits exactly the named paths with the pathspec form, so every commit hook (the `commit-msg` trailer check included) stays in force. Outside a lease, with no paths, or with a message it does not admit it refuses and writes nothing.

The message is bound to the lease (PR-TASK 29d3123a, operator ruling ASKED:2026-12-05): every lease of one session shares one temp dir, and 9226677582 landed with another writer's message file picked up from it. So the message comes from stdin (`--msg -`) or from a regular file whose real path sits directly in this tree's own `$(git rev-parse --git-dir)/lease-msg/`; a symlink, a `..` that leaves that directory, or any other path is refused before anything is staged. A lease-msg file is removed once its commit succeeds, so the next commit cannot reuse it.
"""

from __future__ import annotations

import os
import re
import sys
from typing import Any

from rediacc_ci import log
from rediacc_ci.dev import git_bounded
from rediacc_ci.dev import worktree_spike as spike

COMMIT_HELP = """\
Usage: ./run.sh worktree commit --msg <-|file> -- <path>...

Run inside a lease tree (the console or a submodule tree). `git add` and then
`git commit -F <msg> -- <paths>` for exactly the named paths; every git hook
runs as for a typed commit, so a message without its Plan-Box trailer is refused.
The message is `--msg -` (read from stdin) or a file under this tree's own
`$(git rev-parse --git-dir)/lease-msg/`, which is removed after the commit.
Outside a lease, with no path, or with any other message path nothing is written.
"""

#: The directory, inside the tree's own git dir, a message file must sit in.
LEASE_MSG_DIR = "lease-msg"
ALLOWED_FORMS = (
    "`--msg -` (the message on stdin) or `--msg $(git rev-parse --git-dir)/%s/<name>`"
    % LEASE_MSG_DIR
)


def _git(cwd, *args, stdin=None):
    """`git <args>` in `cwd` under the caller's own identity.

    NOT `spike.git`: that helper fills `spike <spike@example.invalid>` whenever the environment names no identity, which is right for a fixture on a runner with no git configuration and wrong here, where it overrode the configured `user.email`. 79 of the last 400 commits on 1121-1 carried the fixture author that way (the land's cherry-pick keeps the author). An identity the environment does set, and the configuration otherwise, reach git untouched.
    """
    env = {k: v for k, v in os.environ.items() if k not in spike.SCRUBBED_ENV}
    env["GIT_TERMINAL_PROMPT"] = "0"
    return git_bounded.run(
        ["git", *args],
        cwd=str(cwd),
        env=env,
        capture_output=True,
        text=True,
        errors="replace",
        timeout=spike.GIT_TIMEOUT,
        **({"input": stdin} if stdin is not None else {}),
    )


def _message(cwd, msg):
    """`(message file, stdin text, "")`, or `("", "", the refusal)`. Exactly one of the first two is set on success."""
    if msg == "-":
        text = sys.stdin.read()
        if not text.strip():
            return "", "", "`--msg -` read an empty message from stdin"
        return "", text, ""
    found = _git(cwd, "rev-parse", "--absolute-git-dir")
    if found.timed_out:
        return "", "", "git rev-parse timed out after %ss" % spike.GIT_TIMEOUT
    git_dir = found.stdout.strip() if found.returncode == 0 else ""
    if not git_dir:
        return "", "", "the git dir of %s cannot be read: %s" % (cwd, (found.stderr or "").strip())
    allowed = os.path.join(os.path.realpath(git_dir), LEASE_MSG_DIR)
    given = os.path.join(cwd, msg)
    real = os.path.realpath(given)
    if os.path.islink(given) or os.path.dirname(real) != allowed:
        return (
            "",
            "",
            (
                "message path %s (real path %s) is not a file directly under %s/; the message comes from %s, never a shared temp dir"
                % (msg, real, allowed, ALLOWED_FORMS)
            ),
        )
    if not os.path.isfile(real):
        return "", "", "message file %s does not exist" % msg
    return real, "", ""


def _parse(args):
    """`((the --msg value, paths), "")`, or `(None, the refusal)`."""
    rest = list(args)
    msg = ""
    while rest and rest[0] != "--":
        arg = rest.pop(0)
        if arg == "--msg" and rest:
            msg = rest.pop(0)
        else:
            return None, "unknown or incomplete option: %s" % arg
    if not msg:
        return None, "--msg <-|file> is required"
    targets = rest[1:] if rest else []
    if not targets:
        return None, "name the paths after `--`"
    return (msg, targets), ""


def cmd_commit(args):
    parsed, problem = _parse(args)
    if parsed is None:
        log.error("refused: %s" % problem)
        return 1
    msg, targets = parsed
    cwd = os.getcwd()
    if not spike.load_commit_policy().lease_root(cwd):
        log.error(
            "refused: %s is in no lease tree; commit there with the usual pathspec form" % cwd
        )
        return 1
    msg_file, text, problem = _message(cwd, msg)
    if problem:
        log.error("refused: %s" % problem)
        return 1
    groups, problem = _group(cwd, targets)
    if problem:
        log.error("refused: %s" % problem)
        return 1
    if msg_file:
        with open(msg_file, encoding="utf-8") as handle:
            text = handle.read()
    # Submodules first, the console last; the gitlink is never committed here (the lead commits it at landing).
    for repo, repo_targets in groups:
        rc = _commit_one(repo, repo_targets, msg_file if repo == cwd else "", text)
        if rc:
            return rc
    if msg_file:
        try:
            os.unlink(msg_file)
        except OSError as exc:
            log.warn(
                "the commit landed but its message file %s was not removed: %s" % (msg_file, exc)
            )
    return 0


def _group(cwd, targets):
    """`([(repository root, its paths relative to it)], "")` with the submodules before the console, or `([], the refusal)`.

    A path inside a submodule of this tree belongs to that submodule's own repository; the submodule path itself (its gitlink) is refused.
    """
    listed = _git(cwd, "ls-files", "--stage")
    if listed.timed_out:
        return [], "git ls-files timed out after %ss" % spike.GIT_TIMEOUT
    if listed.returncode != 0:
        return [], "git ls-files failed: %s" % listed.stderr.strip()
    subs = sorted(
        (row.split("\t", 1)[1] for row in listed.stdout.splitlines() if row.startswith("160000 ")),
        key=len,
        reverse=True,
    )
    by_repo: dict[Any, Any] = {}
    for t in targets:
        rel = os.path.normpath(t)
        owner = next((s for s in subs if rel == s or rel.startswith(s + os.sep)), "")
        if owner and rel == owner:
            return (
                [],
                "%s is a submodule gitlink; name paths inside it, the lead commits the gitlink at landing"
                % t,
            )
        repo = os.path.join(cwd, owner) if owner else cwd
        by_repo.setdefault(repo, []).append(os.path.relpath(rel, owner) if owner else t)
    ordered = sorted(by_repo, key=lambda r: r == cwd)
    return [(r, by_repo[r]) for r in ordered], ""


#: The first line of a commit-policy refusal (`githooks._refuse`); a `commit-policy: note:` line admits.
REFUSAL_LINE_RE = re.compile(r"^commit-policy: (?!note:)")


def failure_text(text):
    """A failed step's output with the commit-policy refusal first (#f7e17ee6).

    Git runs pre-commit before commit-msg, so a pre-commit note that ADMITS (`landing-owned: ...`, a skipped check) is printed above a commit-msg refusal, and headlining the first line named the note as the cause. When a `commit-policy:` refusal line is present, the text starts there and the earlier lines follow under a label; any other output is returned as git printed it.
    """
    lines = text.strip().splitlines()
    first = next((i for i, line in enumerate(lines) if REFUSAL_LINE_RE.match(line)), None)
    if not first:
        return "\n".join(lines)
    return "\n".join(
        [*lines[first:], "notes printed before the refusal (each admitted):", *lines[:first]]
    )


def _commit_one(cwd, targets, msg_file, text):
    # A path already removed with `git rm` is in no index entry and not on disk, so `git add` refuses it; the commit pathspec still names it and records the deletion. `-A` stages a deletion made without `git rm`. Only the named paths are ever passed.
    stageable = []
    for t in targets:
        if os.path.lexists(os.path.join(cwd, t)):
            stageable.append(t)
            continue
        probe = _git(cwd, "ls-files", "--error-unmatch", "--", t)
        if probe.timed_out:
            log.error("refused: git ls-files timed out after %ss" % spike.GIT_TIMEOUT)
            return 1
        if probe.returncode == 0:
            stageable.append(t)
    adds = (("add", "-A", "--", *stageable),) if stageable else ()
    commit = ("commit", "-q", "-F", msg_file or "-", "--", *targets)
    for step in (*adds, commit):
        done = _git(cwd, *step, stdin=text if step is commit and not msg_file else None)
        if done.timed_out:
            log.error(
                "refused: git %s timed out after %ss%s"
                % (
                    step[0],
                    spike.GIT_TIMEOUT,
                    "; it may already have written the commit, so read `git log` before committing again"
                    if step[0] == "commit"
                    else "",
                )
            )
            return 1
        if done.returncode != 0:
            log.error(
                "refused: git %s failed: %s" % (step[0], failure_text(done.stderr or done.stdout))
            )
            return done.returncode or 1
    # Notes a commit hook admitted the commit with (stderr of a successful `git commit`) are the only place they are said; they were thrown away with the result.
    admitted = (done.stderr or "").strip()
    if admitted:
        print(admitted, file=sys.stderr)
    sha = _git(cwd, "rev-parse", "--short", "HEAD").stdout.strip()
    print("%s %s" % (os.path.relpath(cwd, os.getcwd()) if cwd != os.getcwd() else ".", sha))
    return 0
