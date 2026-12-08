"""`./run.sh i18n lock --surface <s>`: regenerate one surface's `.translation-hashes.json` and commit it (working-tree design group C).

The bare generator rewrites all four surfaces, so a lease changing one surface left the other manifests dirty. This verb runs it for the one named surface, commits the manifest in the repository that owns it and, for an account surface, commits the bumped gitlink in the console, all under the land lock so a landing never sees the pair half-written. Both repositories are read back clean before it exits 0. On a landing merge `land_resolvers.translation_hashes` recomputes the manifest's `$meta.keyCount` and takes the pick's `sourceCommit` only when the pick moved it off the base.
"""

from __future__ import annotations

import os
import pathlib
import subprocess
import sys
import tempfile

from rediacc_ci import paths
from rediacc_ci.dev import git_bounded
from rediacc_ci.dev import worktree_land_run as land_run

NAME = "i18n_lock"
GENERATOR = ("npx", "tsx", "scripts/gen/generate-translation-hashes.ts")
MANIFEST = ".translation-hashes.json"
# surface -> (repository path, manifest path relative to the console root)
SURFACES = {
    "www": (".", "packages/www/src/i18n/translations/" + MANIFEST),
    "cli": (".", "packages/cli/src/i18n/locales/" + MANIFEST),
    "account-web": ("private/account", "private/account/web/src/i18n/locales/" + MANIFEST),
    "account-emails": ("private/account", "private/account/src/i18n/locales/" + MANIFEST),
}
USAGE = "Usage: ./run.sh i18n lock --surface <%s>" % "|".join(SURFACES)
DEFAULT_TASK_KEY = "PR-TASK"


def _git(cwd, *args):
    """A git step; a commit takes the hooked bound (`git_bounded.bound_for`), a read the plain one."""
    return git_bounded.run(
        ["git", *args],
        timeout=git_bounded.bound_for(args),
        cwd=str(cwd),
        capture_output=True,
        text=True,
    )


def _generate(root, surface):
    return subprocess.run(
        [*GENERATOR, "--surface", surface],
        cwd=str(root),
        capture_output=True,
        text=True,
        check=False,
    )


def _dirty(git, root, repo, rel):
    """True when `rel` (a console-relative path) shows in `git status` of `repo`, None when the status cannot be read."""
    inner = rel if repo == "." else rel[len(repo) + 1 :]
    where = pathlib.Path(root) / repo
    done = git(where, "--no-optional-locks", "status", "--porcelain", "--", inner)
    if done.returncode != 0:
        return None
    return bool(done.stdout.strip())


def _task(git, root):
    """HEAD's task id ("" when HEAD carries none), or None when the log cannot be read."""
    done = git(root, "log", "-1", "--format=%(trailers:key=" + DEFAULT_TASK_KEY + ",valueonly)")
    if done.returncode != 0:
        return None
    out = done.stdout
    return out.strip().splitlines()[0].strip() if out.strip() else ""


def _message(subject, task, lease):
    lines = [
        subject,
        "",
        "Regenerated with the hash generator for one surface; the manifest is the only path written.",
        "",
    ]
    lines.append("Release-Note: none -- translation hash lock")
    if task:
        lines.append("%s: %s" % (DEFAULT_TASK_KEY, task))
    if lease:
        lines.append("Plan-Box: none -- translation hash lock")
    return "\n".join(lines) + "\n"


def _commit(git, where, subject, task, lease, paths_):
    with tempfile.NamedTemporaryFile("w", suffix=".msg", delete=False, encoding="utf-8") as handle:
        handle.write(_message(subject, task, lease))
        msg = handle.name
    try:
        added = git(where, "add", "--", *paths_)
        if added.returncode:
            return "git add failed: " + added.stderr.strip()
        done = git(where, "commit", "-F", msg, "--", *paths_)
        return (
            ""
            if done.returncode == 0
            else "git commit failed: " + (done.stderr or done.stdout).strip()
        )
    finally:
        os.unlink(msg)


def lock(surface, root, git=_git, generate=_generate, take=land_run.take_land_lock):
    """`(rc, message)`: 0 when the manifest is committed (or already current) and both repositories read clean."""
    if surface not in SURFACES:
        return 2, "unknown surface %r, one of: %s" % (surface, ", ".join(SURFACES))
    repo, rel = SURFACES[surface]
    root = pathlib.Path(root)
    lease = "/.claude/worktrees/" in str(root) and not str(root).endswith("/landing")
    held, why = take(root, "i18n-lock", land_run.LAND_WAIT)
    if held is None:
        return 1, why
    try:
        made = generate(root, surface)
        if made.returncode:
            return 1, "generator failed for %s: %s" % (
                surface,
                (made.stderr or made.stdout).strip(),
            )
        dirty = _dirty(git, root, repo, rel)
        if dirty is None:
            return 1, "%s: git status of %s cannot be read in %s" % (surface, rel, repo)
        if not dirty:
            return 0, "%s: manifest already current" % surface
        task = _task(git, root)
        if task is None:
            return 1, "%s: HEAD's %s trailer cannot be read" % (surface, DEFAULT_TASK_KEY)
        inner = rel if repo == "." else rel[len(repo) + 1 :]
        where = root / repo
        err = _commit(
            git, where, "chore(i18n): lock %s translation hashes" % surface, task, lease, [inner]
        )
        if err:
            return 1, "%s: %s" % (repo, err)
        if repo != ".":
            err = _commit(
                git,
                root,
                "chore(i18n): bump %s for the %s hash lock" % (repo, surface),
                task,
                lease,
                [repo],
            )
            if err:
                return 1, "console gitlink: " + err
        for r, p in {(repo, rel), (".", repo)} if repo != "." else {(repo, rel)}:
            after = _dirty(git, root, r, p)
            if after is None:
                return 1, "git status of %s in %s cannot be read after the commit" % (p, r)
            if after:
                return 1, "%s still dirty in %s after the commit" % (p, r)
        return 0, "%s: manifest committed%s" % (surface, " with its gitlink" if repo != "." else "")
    finally:
        held.unlink(missing_ok=True)


def main(argv):
    args = list(argv)
    if not args or args[0] != "lock":
        print(USAGE, file=sys.stderr)
        return 2
    surface = ""
    rest = args[1:]
    while rest:
        arg = rest.pop(0)
        if arg == "--surface" and rest:
            surface = rest.pop(0)
        elif arg.startswith("--surface="):
            surface = arg.split("=", 1)[1]
        else:
            print("%s: unknown argument %s\n%s" % (NAME, arg, USAGE), file=sys.stderr)
            return 2
    if not surface:
        print(USAGE, file=sys.stderr)
        return 2
    rc, message = lock(surface, paths.repo_root())
    print(message, file=sys.stdout if rc == 0 else sys.stderr)
    return rc


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
