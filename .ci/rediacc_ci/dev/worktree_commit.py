"""`./run.sh worktree commit --msg <file> -- <paths>`: the lease's one non-compound commit call (PLAN-landing-all D2).

It adds and commits exactly the named paths with the pathspec form, so every commit hook (the `commit-msg` trailer check included) stays in force. Outside a lease, with no paths or with a missing message file it refuses and writes nothing.
"""

from __future__ import annotations

import os
import pathlib

from rediacc_ci import log
from rediacc_ci.dev import git_bounded
from rediacc_ci.dev import worktree_spike as spike

COMMIT_HELP = """\
Usage: ./run.sh worktree commit --msg <file> -- <path>...

Run inside a lease tree (the console or a submodule tree). `git add` and then
`git commit -F <file> -- <paths>` for exactly the named paths; every git hook
runs as for a typed commit, so a message without its Plan-Box trailer is refused.
Outside a lease, with no path or with a missing message file nothing is written.
"""


def _git(cwd, *args):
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
    )


def _parse(args):
    """`((message file, paths), "")`, or `(None, the refusal)`."""
    rest = list(args)
    msg = ""
    while rest and rest[0] != "--":
        arg = rest.pop(0)
        if arg == "--msg" and rest:
            msg = rest.pop(0)
        else:
            return None, "unknown or incomplete option: %s" % arg
    if not msg:
        return None, "--msg <file> is required"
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
    if not pathlib.Path(msg).is_file():
        log.error("refused: message file %s does not exist" % msg)
        return 1
    msg = os.path.realpath(msg)
    # A path already removed with `git rm` is in no index entry and not on disk, so `git add`
    # refuses it; the commit pathspec still names it and records the deletion. `-A` stages a
    # deletion made without `git rm`. Only the named paths are ever passed.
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
    for step in (*adds, ("commit", "-q", "-F", msg, "--", *targets)):
        done = _git(cwd, *step)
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
                "refused: git %s failed: %s" % (step[0], (done.stderr or done.stdout).strip())
            )
            return done.returncode or 1
    return 0
