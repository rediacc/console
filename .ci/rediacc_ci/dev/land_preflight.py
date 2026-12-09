"""Preflight of a batch landing: one stop line per cause before any run, and the directory an accept command runs in.

    verdict = lock_verdict(index_lock_path, holders=live_git_pids)   # none | stale | live | unknown
    alive = land_holder_alive(pid)                                    # False for a dead pid, a zombie, a pid that is no holder verb
    note = clear_stale_lock(index_lock_path, verdict)                 # removes a stale lock once, returns the note
    lines = preflight_lines(status_paths, planned_paths, generator_inputs=..., dirty_submodules=...)
    r = resolve_cwd(command, root, changed_files)                     # r.cwd, r.line ("cwd: <dir>"), r.note
    rc, killed = killed_rc(rc)                                        # -9 and 247 read 137

WHY. A batch of leases spent its first minutes on causes a stat could name: a 0-byte `index.lock` left by a dead git, a lease touching a path the checkout already has dirty, a half-edited generator input, a dirty submodule. Each is one `stop:` line printed before the first pick. An accept command written without `cd` ran from the repo root and failed for a reason that belongs to the resolver (`npx vitest run src/pages/x.test.tsx` lives in `private/account/web`); `resolve_cwd` picks the unique package directory that is an ancestor of a changed file and under which every path argument exists, and falls back to the root with a line when that is ambiguous. A SIGKILL (systemd-oomd) reads as 137, never as a failed gate.

Pure functions: process listing, the clock and git are injected or passed in, so each cause is testable without a repository.
"""

from __future__ import annotations

import dataclasses
import os
import pathlib
import re
import time
from typing import Any

from rediacc_ci.dev import git_bounded

OLD_LOCK_SECONDS = 60
GENERATOR_INPUTS = ("scripts/gen/",)
# The reason of a `deferred:` line for a lease the checkout's uncommitted work blocks; the queue reads it to queue the lease again.
DIRT_REASON = "the checkout holds uncommitted work its landing would meet"
KILLED_RCS = (137, 247)
_PATH_ARG = re.compile(r"^[\w@./-]+$")
# The three stop lines of `preflight_lines`, each followed by the dirty paths and nothing else.
OVERLAP_PREFIX = "stop: dirty overlap between the checkout and the planned picks: "
GENERATOR_PREFIX = "stop: dirty generator input: "
SUBMODULE_PREFIX = "stop: dirty submodule checkout: "


@dataclasses.dataclass(frozen=True)
class LockVerdict:
    kind: str  # none | stale | live | unknown
    line: str = ""


def live_git_pids(checkout):
    """PIDs of `git` processes whose cwd is inside `checkout`; empty when /proc cannot be read."""
    found: list[Any] = []
    root = str(pathlib.Path(checkout).resolve())
    try:
        entries = os.listdir("/proc")
    except OSError:
        return found
    for name in entries:
        if not name.isdigit():
            continue
        try:
            comm = pathlib.Path("/proc", name, "comm").read_text(encoding="utf-8").strip()
            cwd = os.readlink("/proc/%s/cwd" % name)
        except OSError:
            continue
        if comm == "git" and (cwd == root or cwd.startswith(root + os.sep)):
            found.append(int(name))
    return found


def lock_verdict(path, holders, now=None, old=OLD_LOCK_SECONDS):
    """`none` when absent; `live` (the batch stops once) when a git process holds the checkout; `stale` for a 0-byte or old lock nobody holds; `unknown` for a fresh non-empty lock nobody is seen holding."""
    path = pathlib.Path(path)
    try:
        st = path.stat()
    except OSError:
        return LockVerdict("none")
    pids = list(holders())
    if pids:
        return LockVerdict(
            "live",
            "stop: index lock %s is held by live git process %s; the batch waits for it"
            % (path, " ".join(str(p) for p in pids)),
        )
    age = (time.time() if now is None else now) - st.st_mtime
    if st.st_size == 0 or age >= old:
        return LockVerdict(
            "stale", "index lock %s is stale (%d bytes, %d s old)" % (path, st.st_size, age)
        )
    return LockVerdict(
        "unknown",
        "stop: index lock %s is fresh and non-empty but no git process is seen holding it" % path,
    )


def clear_stale_lock(path, verdict):
    """Remove a stale lock once and return the note naming it; anything else is left and returns an empty string."""
    if verdict.kind != "stale":
        return ""
    try:
        pathlib.Path(path).unlink()
    except OSError as exc:
        return "note: stale lock %s could not be removed: %s" % (path, exc)
    return "note: removed %s" % verdict.line


# The holders of the land lock are verbs of the repo's CLI, each exec'd by `./run.sh worktree <verb>` as `python3 -m rediacc_ci worktree <verb> ...`, so argv[1:4] is exactly TOOL_ARGV and argv[4] the verb: `land` (the landing), `sync` (`worktree sync --to dev|landing`, branch_sync, which takes the lock for its copy) and `lease` (`worktree lease`, whose lease_gitlinks.heal takes it for the gitlink commit). Words found anywhere else in an argv (`python3 -c "..." worktree land`) are no holder (#5de20999).
TOOL_ARGV = ("-m", "rediacc_ci", "worktree")
HOLDER_VERBS = ("land", "sync", "lease")


def proc_cmdline(pid):
    """The argv of `pid` from /proc: a list (empty for a zombie, a kernel thread or a pid gone meanwhile), or None where it cannot be read, so the holder cannot be shown gone."""
    try:
        raw = pathlib.Path("/proc/%d/cmdline" % pid).read_bytes()
    except FileNotFoundError:
        return [] if os.path.isdir("/proc/self") else None
    except OSError:
        return None
    return [word.decode("utf-8", "replace") for word in raw.split(b"\0") if word]


def holder_argv(words) -> bool:
    """True when `words` is the argv of a verb that takes the land lock: a python argv[0], argv[1:4] exactly TOOL_ARGV, argv[4] in HOLDER_VERBS."""
    return (
        len(words) > 4
        and os.path.basename(words[0]).startswith("python")
        and tuple(words[1:4]) == TOOL_ARGV
        and words[4] in HOLDER_VERBS
    )


def land_holder_alive(pid, cmdline=proc_cmdline, kill=os.kill) -> bool:
    """True while the pid a land lock names can still be the verb that wrote it (finding #e266e2b6). The readers are the lock's takers, `worktree_land_run.take_land_lock` and `worktree_refresh`, which wait for a live holder and take a stale lock over.

    A pid that fails `kill -0` is gone. One that answers is still not the holder when its argv is no holder verb (`holder_argv`): a killed land left unreaped answers `kill -0` as a zombie with an empty argv, a pid the kernel handed to another program answers with that program's, and a process that only carries the words is no holder either. This process is always its own holder, and a command line that cannot be read holds the lock: a taker that misreads a live holder as gone would take the lock from under it, while one that misreads a gone holder as live only waits. That reading suits a taker only. A reader that stands a check down while a land runs reads the lock with `wl_review.land_lock_state` instead, where an unreadable record relaxes nothing."""
    if pid == os.getpid():
        return True
    try:
        kill(pid, 0)
    except ProcessLookupError:
        return False
    except OSError:
        pass
    words = cmdline(pid)
    return words is None or holder_argv(words)


def _under(path, prefix):
    return path == prefix or path.startswith(prefix if prefix.endswith("/") else prefix + "/")


OVERLAP_PREFIX = "stop: dirty overlap between the checkout and the planned picks: "
GENERATOR_PREFIX = "stop: dirty generator input: "
SUBMODULE_PREFIX = "stop: dirty submodule checkout: "


def line_paths(line):
    """The paths a stop line of `preflight_lines` names: what follows the line's own prefix, split on spaces. A line of another shape raises ValueError, and so does a submodule line carrying a `(git status failed: ...)` reason, which is prose, not a path."""
    for prefix in (OVERLAP_PREFIX, GENERATOR_PREFIX, SUBMODULE_PREFIX):
        if line.startswith(prefix):
            rest = line[len(prefix) :]
            if prefix == SUBMODULE_PREFIX and "(git status failed:" in rest:
                raise ValueError("a submodule line with a failed status names no path: %r" % line)
            return rest.split()
    raise ValueError("not a dirty-state stop line: %r" % line)


def overlap_lines(status_paths, planned_paths):
    """One stop line naming every dirty path in the checkout that a planned pick also touches (a planned path ending in `/` is a directory)."""
    hit = sorted(
        {
            s
            for s in status_paths
            if any(_under(s, p.rstrip("/") + "/" if p.endswith("/") else p) for p in planned_paths)
        }
    )
    return [OVERLAP_PREFIX + " ".join(hit)] if hit else []


def preflight_lines(
    status_paths, planned_paths, generator_inputs=GENERATOR_INPUTS, dirty_submodules=()
):
    """The dirty-state stop lines, one per cause, in a fixed order: overlap, generator input, submodule."""
    lines = overlap_lines(status_paths, planned_paths)
    gen = sorted({s for s in status_paths if any(_under(s, g) for g in generator_inputs)})
    if gen:
        lines.append(GENERATOR_PREFIX + " ".join(gen))
    if dirty_submodules:
        lines.append(SUBMODULE_PREFIX + " ".join(dirty_submodules))
    return lines


def line_paths(line):
    """The dirty paths a `preflight_lines` line names: what follows its prefix, with a submodule's ` (git status failed: ...)` note dropped. A line of no known prefix names none."""
    for prefix in (OVERLAP_PREFIX, GENERATOR_PREFIX, SUBMODULE_PREFIX):
        if line.startswith(prefix):
            return re.sub(r" \([^)]*\)", "", line[len(prefix) :]).split()
    return []


def path_tokens(text):
    """The path-shaped words of `text`, in order: a word with a `/`, `.`, `_` or `-`, or a capital first letter (`Makefile`), made of path characters only. A reason written before `line_paths` existed carried the whole stop line, prose included (`and between checkout dirty overlap picks: planned private/renet/go.sum the`), and this keeps only `private/renet/go.sum` of it."""
    return [
        w
        for w in text.split()
        if _PATH_ARG.match(w) and (w[0].isupper() or any(c in w for c in "/._-"))
    ]


def dirty_submodules(root, submodule_paths):
    """The submodule paths whose own checkout has uncommitted changes. A checkout whose `git status` fails is listed with git's reason, so the stop names it rather than reading it as clean."""
    dirty = []
    for sub in submodule_paths:
        d = pathlib.Path(root) / sub
        if not (d / ".git").exists():
            continue
        done = git_bounded.run(
            ["git", "--no-optional-locks", "status", "--porcelain"],
            cwd=str(d),
            capture_output=True,
            text=True,
        )
        if done.returncode != 0:
            dirty.append(
                "%s (git status failed: %s)"
                % (sub, git_bounded.stderr_text(done) or "rc %d" % done.returncode)
            )
        elif done.stdout.strip():
            dirty.append(sub)
    return dirty


@dataclasses.dataclass(frozen=True)
class Cwd:
    cwd: pathlib.Path
    note: str = ""

    @property
    def line(self):
        return "cwd: %s" % self.cwd


def _path_args(command):
    """Tokens of the command, after the program, that look like repo-relative paths."""
    tokens = command.split()
    return [t for t in tokens[1:] if not t.startswith("-") and "/" in t and _PATH_ARG.match(t)]


def _ancestors(root, rel):
    """Directories from the file's own directory up to `root` that hold a package.json."""
    d = pathlib.PurePosixPath(rel).parent
    out = []
    while True:
        if (pathlib.Path(root) / d / "package.json").is_file():
            out.append(pathlib.Path(root) / d)
        if str(d) in (".", ""):
            return out
        d = d.parent


def resolve_cwd(command, root, changed_files):
    """The directory an accept command runs in. A leading `cd <dir> &&` wins. Otherwise: the one package directory (an ancestor of a changed file) under which every path argument exists; no path argument means the package the changed files share. Ambiguity or no match runs from `root` with a note."""
    root = pathlib.Path(root)
    m = re.match(r"\s*cd\s+(\S+)\s*&&", command)
    if m:
        return Cwd(
            (root / m.group(1)).resolve()
            if not os.path.isabs(m.group(1))
            else pathlib.Path(m.group(1))
        )
    chains = [_ancestors(root, f) for f in changed_files]
    candidates = []
    for chain in chains:
        for d in chain:
            if d not in candidates:
                candidates.append(d)
    if root not in candidates and (root / "package.json").is_file():
        candidates.append(root)
    args = _path_args(command)
    if args:
        ok = [d for d in candidates if all((d / a).exists() for a in args)]
        if len(ok) == 1:
            return Cwd(ok[0])
        if not ok:
            return Cwd(
                root,
                "note: no package directory holds every path argument (%s); running from the root"
                % " ".join(args),
            )
        return Cwd(
            root,
            "note: ambiguous cwd for %s (%s); running from the root"
            % (" ".join(args), " ".join(str(d.relative_to(root)) or "." for d in ok)),
        )
    nearest = {chain[0] for chain in chains if chain}
    if len(nearest) == 1:
        return Cwd(next(iter(nearest)))
    return Cwd(
        root,
        "note: ambiguous cwd, the changed files span %d packages; running from the root"
        % len(nearest)
        if nearest
        else "",
    )


def killed_rc(rc):
    """`(rc, killed)`: a negative rc and 247 (a SIGKILL wrapped by `sys.exit(-9)`) both read 137, and 137 itself counts as killed, so the caller reports UNJUDGED rather than red."""
    if rc < 0:
        return 128 + -rc, True
    if rc in KILLED_RCS:
        return 137, True
    return rc, False
