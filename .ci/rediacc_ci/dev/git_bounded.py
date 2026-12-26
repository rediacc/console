"""A git subprocess bounded in time, for the dev tools (land, lease, proof cycle, backup refs).

`subprocess.run(["git", ...])` with no `timeout=` blocks its tool for good when git hangs: a held index lock, a credential prompt, a stalled filesystem. `run` passes a bound (`GIT_TIMEOUT_S` unless the caller names its own) and turns `TimeoutExpired` into a result rather than a traceback: return code `TIMEOUT_RC` (124, the repo's timeout code, `rediacc_ci.proc`), empty stdout, `timed_out` set, and stderr naming the git command and the bound. A caller's own failure path for a non-zero return code then refuses with that line. `test_dev_git_bounded.py` scans this package for a git call without a timeout, so the class stays gone.
"""

from __future__ import annotations

import subprocess

from rediacc_ci.proc import TIMEOUT_RC

GIT_TIMEOUT_S = 120.0
# A git step that commits, picks or continues a pick runs the repo's git hooks, which take minutes; `bound_for` gives it this bound, the one `worktree_spike.GIT_TIMEOUT` gives the lease tool's own git.
GIT_HOOKED_TIMEOUT_S = 1800.0
# The git subcommands that run the repo's hooks; every other one is a read or a plain index step and keeps `GIT_TIMEOUT_S`.
HOOKED_SUBCOMMANDS = frozenset(
    {
        "commit",
        "cherry-pick",
        "rebase",
        "merge",
        "am",
        "push",
        "pull",
        "revert",
        "checkout",
        "switch",
        "reset",
    }
)
_OPTIONS_WITH_VALUE = frozenset(
    {"-C", "-c", "--git-dir", "--work-tree", "--namespace", "--config-env", "--super-prefix"}
)


class GitResult(subprocess.CompletedProcess):
    """A `CompletedProcess` that says whether `run` stopped the call at its bound."""

    def __init__(self, args, returncode, stdout=None, stderr=None, *, timed_out=False):
        super().__init__(args, returncode, stdout, stderr)
        self.timed_out = timed_out


def _text_mode(kwargs) -> bool:
    return bool(
        kwargs.get("text")
        or kwargs.get("universal_newlines")
        or kwargs.get("encoding")
        or kwargs.get("errors")
    )


def subcommand(args) -> str:
    """The git subcommand of `args` (what follows `git`), past leading global options such as `-C <dir>` and `-c <k=v>`; `""` when there is none."""
    items = [str(a) for a in args]
    i = 0
    while i < len(items):
        if items[i] in _OPTIONS_WITH_VALUE:
            i += 2
        elif items[i].startswith("-"):
            i += 1
        else:
            return items[i]
    return ""


def bound_for(args) -> float:
    """`GIT_HOOKED_TIMEOUT_S` for a subcommand that runs the repo's hooks, `GIT_TIMEOUT_S` for any other, so a hung read stops in two minutes rather than thirty."""
    return GIT_HOOKED_TIMEOUT_S if subcommand(args) in HOOKED_SUBCOMMANDS else GIT_TIMEOUT_S


def timeout_message(argv, timeout) -> str:
    """`git <args> timed out after <n> s`, the line a refusal names."""
    return "%s timed out after %g s" % (" ".join(str(a) for a in argv), timeout)


def run(argv, *, timeout: float = GIT_TIMEOUT_S, **kwargs) -> GitResult:
    """`subprocess.run(argv, timeout=timeout, check=False, **kwargs)`. A git that outlives `timeout` is killed and comes back as return code `TIMEOUT_RC` with `timed_out` set, empty stdout, and stderr carrying `timeout_message`, in bytes or text as the call asked."""
    try:
        done = subprocess.run(argv, timeout=timeout, check=False, **kwargs)
    except subprocess.TimeoutExpired:
        why = timeout_message(argv, timeout)
        if _text_mode(kwargs):
            return GitResult(argv, TIMEOUT_RC, "", why, timed_out=True)
        return GitResult(argv, TIMEOUT_RC, b"", why.encode("utf-8"), timed_out=True)
    return GitResult(done.args, done.returncode, done.stdout, done.stderr)


def stderr_text(done) -> str:
    """`done.stderr` as stripped text, decoded when the call ran in bytes."""
    err = done.stderr or ""
    if isinstance(err, bytes):
        err = err.decode("utf-8", "replace")
    return err.strip()
