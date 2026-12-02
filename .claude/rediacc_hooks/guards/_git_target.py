"""Where a git command's global options say it acts, read the way git applies them.

WHY. A guard that takes `-C` from a single `_option(globals, "-C")` read mis-judged the target repository: the LAST `-C` was joined to the run's directory instead of chaining onto the earlier ones (`git -C .ci/cache -C release/abc commit`), and `--git-dir`/`--work-tree` were not read at all (class sweep after the wl_proofcheck `git -C` fixes). Git calls chdir(2) for each `-C` in order, so the options compose, an absolute one restarting the path, and a relative `--git-dir`/`--work-tree` is read from the directory the chain ends in.

`chain` and `compose` answer the `-C` chain, `redirects` the repository options. Both take the global options `commit_policy.git_split` returns.
"""

import os

_REDIRECT_OPTS = ("--git-dir", "--work-tree")


def chain(opts, start=""):
    """The `-C` directories of `opts` composed from `start`, as text (not normalised: a caller that resolves symlinks keeps the `x/..` pairs)."""
    here = start
    k = 0
    while k < len(opts):
        if opts[k] == "-C" and k + 1 < len(opts):
            here = os.path.join(here, opts[k + 1]) if here else opts[k + 1]
            k += 2
        elif opts[k] in ("-c", "--namespace", "--config-env", "--exec-path", *_REDIRECT_OPTS):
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
        elif opts[k] in ("-c", "--namespace", "--config-env", "--exec-path", *_REDIRECT_OPTS):
            k += 2
        else:
            k += 1
    return here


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
        k += 2 if word in ("-C", "-c") or word in _REDIRECT_OPTS else 1
    return found
