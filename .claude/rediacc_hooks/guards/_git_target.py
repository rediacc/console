"""Where a git command's global options say it acts, read the way git applies them.

WHY. A guard that takes `-C` from a single `_option(globals, "-C")` read mis-judged the target repository: the LAST `-C` was joined to the run's directory instead of chaining onto the earlier ones (`git -C .ci/cache -C release/abc commit`), and `--git-dir`/`--work-tree` were not read at all (class sweep after the wl_proofcheck `git -C` fixes). Git calls chdir(2) for each `-C` in order, so the options compose, an absolute one restarting the path, and a relative `--git-dir`/`--work-tree` is read from the directory the chain ends in.

`chain` and `compose` answer the `-C` chain, `place` picks between them, `land` reads a directory the shell walk placed, and `redirects` the repository options. Each takes the global options `commit_policy.git_split` returns.

A `..` IS THE KERNEL'S STEP (class sweep of 2026-12-02). `os.path.join` and `os.path.normpath` drop `<link>/..` as text, but chdir(2) steps up from where the link points, so `git -C <link>/.. rebase` ran in the link target's parent while block_rebase_over_foreign_dirt, `_repo_scope` and block_worktree_add judged the link's own directory. `place` composes physically once a `-C` holds a `..`, and `land` resolves the kept pair of a walked directory the same way.
"""

import os

_REDIRECT_OPTS = ("--git-dir", "--work-tree")
# The global options whose next word is their value (`shellscan.GIT_GLOBAL_WITH_VALUE`, held here so this module imports nothing).
VALUE_OPTS = (
    "-C",
    "-c",
    "--namespace",
    "--config-env",
    "--exec-path",
    "--super-prefix",
    "--attr-source",
    *_REDIRECT_OPTS,
)


def chain(opts, start=""):
    """The `-C` directories of `opts` composed from `start`, as text (not normalised: a caller that resolves symlinks keeps the `x/..` pairs)."""
    here = start
    k = 0
    while k < len(opts):
        if opts[k] == "-C" and k + 1 < len(opts):
            here = os.path.join(here, opts[k + 1]) if here else opts[k + 1]
            k += 2
        elif opts[k] in VALUE_OPTS and k + 1 < len(opts):
            k += 2
        else:
            k += 1
    return here


def compose(start, opts):
    """The physical directory git runs in after `opts`'s `-C` chain from `start`: each `-C` is a chdir, so a symlink is followed before the next `..`."""
    here = start
    k = 0
    while k < len(opts):
        if opts[k] == "-C" and k + 1 < len(opts):
            here = os.path.realpath(os.path.join(here, opts[k + 1]))
            k += 2
        elif opts[k] in VALUE_OPTS and k + 1 < len(opts):
            k += 2
        else:
            k += 1
    return here


def _climbs(opts):
    """Does a `-C` value of `opts` hold a `..` component?"""
    k = 0
    while k < len(opts):
        if opts[k] == "-C" and k + 1 < len(opts):
            if ".." in opts[k + 1].split("/"):
                return True
            k += 2
        elif opts[k] in VALUE_OPTS:
            k += 2
        else:
            k += 1
    return False


def place(start, opts):
    """The directory git runs in after `opts`'s `-C` chain from `start`: `compose` (resolved on disk) once a `-C` climbs with `..`, else the chain's text normalised, so a caller comparing paths as text keeps the form it was given. `start` "" with no `-C` answers ""."""
    if _climbs(opts):
        return compose(os.path.abspath(start or "."), opts)
    here = chain(opts, start)
    return os.path.normpath(here) if here else here


def land(base, directory):
    """The absolute directory a walked `cwd` or `git_dir` (`shellscan._Run`) names from `base`. A kept `<name>/..` pair (the `physical` form of a chdir(2) or `cd -P`) is resolved on disk, where the kernel steps; any other text is normalised, which is bash's logical `cd`."""
    kept = getattr(directory, "physical", None)
    if kept is not None and kept != str(directory):
        return os.path.realpath(os.path.join(base, kept))
    return os.path.normpath(os.path.join(base, str(directory or "")))


def redirects(opts, start=""):
    """Every `--git-dir`/`--work-tree` value of `opts` (both spellings), joined onto `chain(opts, start)`: the places those options move git to."""
    base = chain(opts, start)
    found = []
    k = 0
    while k < len(opts):
        word = opts[k]
        for name in _REDIRECT_OPTS:
            if word == name and k + 1 < len(opts):
                found.append(os.path.join(base, opts[k + 1]) if base else opts[k + 1])
            elif word.startswith(name + "="):
                value = word[len(name) + 1 :]
                found.append(os.path.join(base, value) if base else value)
        # Every value-taking option skips its value, so `--namespace --git-dir=<x>` names a namespace and moves nothing (review 8c57cd96.2).
        k += 2 if word in VALUE_OPTS else 1
    return found
