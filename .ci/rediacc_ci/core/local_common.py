"""`.ci/lib/local-common.sh`, ported function for function: all thirty-two.

PORTED FROM `.ci/lib/local-common.sh` (30 functions at 2026-09-24; 33 since 2026-09-30, when `_deps_hash`, `deps_are_current` and `_reset_docker_memo` were split out; 32 since `ensure_bashcov_sup` went with the resource-profiling layer).
The twin, `.ci/lib/local-common.sh`, is DELETED (PLAN-retire-bash-oracles B3): its transcripts are frozen in `.ci/rediacc_ci/tests/goldens/twins/lib.local-common.jsonl`, and a Rule-T change to the port is recorded with `regolden --source port`. Its callers reach this module directly: `rdc.sh` and `rediacc_ci.native` through `prepare_cli` / `prepare_node_deps_packages`, `.ci/media/media-entry.sh` through three one-line wrappers over the `ensure-deps`, `ensure-packages-built` and `check-node-version` verbs, `rediacc_ci.setup.bridge` in process, and the gate lane (`gate_lane_*`) from `run.sh`.

--------------------------------------------------------------------------
TWO HALVES, TWO DIFFERENTIALS
--------------------------------------------------------------------------
THE PURE HALF (2026-09-23), nine functions whose whole answer is computation over a local file or a local git read: `_sha256sum`, `_sed_i`, `compute_hash_for_package_dirs`, `_git_tree_fingerprint`, `compute_tree_hash`, `read_stamp_hash`, `write_stamp_hash`, `_version_gte` and `has_npm_script`. Proved by `tests/harness_local_common.py`, ledger `w7p5b-local-common`.

THE MACHINE-MUTATING HALF (2026-09-24), the other twenty-three: the installers and builders (`ensure_cpu_features_gypi`, `_deps_hash`, `deps_are_current`, `ensure_deps`, `ensure_packages_built`, `ensure_cli_built`, `run_npm_script`, `ensure_go_installed`, `ensure_host_tools`, `ensure_docker_installed`, `_ensure_docker_group`, `ensure_renet_built`), the interactive and session-altering ones (`prompt_continue`, `open_browser`, `reexec_with_docker_group`, `_reset_docker_memo`), the checks (`check_node_version`, `check_go_installed`), renet's two fingerprints (`_renet_source_hash`, `_renet_artifact_fp`) and the three lane functions (`gate_lane_decide`, `gate_lane_should_route`, `gate_lane_run`), which reach devbox through `core.devbox`, the port of `.ci/lib/devbox.sh`.
Proved by `tests/harness_local_common_actions.py`, ledger `w7p5b-local-common-actions`, by the STUB-FARM TRANSCRIPT technique (`core/stubfarm.py`): every external program the function would run is a stub that logs its argv, and the comparison covers rc, both streams, the ordered call list and the sandbox tree afterwards. See the section note above `ensure_cpu_features_gypi` for what that forces on the code.

`check_node_version` exists TWICE in Python: here, and an older copy in `core/account.py` with its own version compare. `account.py` was under another writer's live rewrite when this landed, so removing its copy is handed over; `test_check_node_version_agrees_with_the_account_copy` pins the two together meanwhile.

A LIVE TWIN DEFECT WAS FIXED IN THE TWIN IN THE SAME CHANGE, found by this port's scenarios: `ensure_cli_built` died silently whenever `build-packages.stamp` was missing. Each function's docstring has the detail.

--------------------------------------------------------------------------
THE MEASUREMENT THIS PORT IS TRUE AGAINST, WHICH IS NOT THE ONE ANYBODY EXPECTS
--------------------------------------------------------------------------
THIS MACHINE DOES NOT RUN GNU COREUTILS. Measured 2026-09-23: `sha256sum`, `sort`, `tr`, `head`, `cat`, `uname` and `stat` are **uutils coreutils 0.8.0**, `find` is **bfs 4.1.1**, `grep` is **ugrep 7.8.4**; only `xargs` (GNU findutils 4.10.0), `awk` (GNU awk 5.3.2) and `sed` (GNU sed 4.9) are the GNU originals.
So the differential licence recorded for this port is equivalence against THAT tool set. Every behaviour reproduced below was measured against the tools actually on PATH rather than read out of a GNU manual, and the two places it could matter are named where they are reproduced: `sort -V`'s ordering in `version_gte` and `sha256sum`'s backslash escaping in `sha256_lines`.

--------------------------------------------------------------------------
RULE T: SIX TWIN DEFECTS FIXED (PLAN-retire-bash-oracles, task B4)
--------------------------------------------------------------------------
Each is an INTENTIONAL DELTA from `.ci/lib/local-common.sh`, which still has the defect. `test_core_local_common.py` pins the port's behaviour in its `test_delta_c*` cases and excludes exactly those cases from the live differential.
  C1. `compute_hash_for_package_dirs` over an EMPTY file set was not the hash of nothing: `xargs -0 $_SHA256SUM_CMD` still ran the tool once, which hashed its own empty stdin, so an empty directory fingerprinted as `abcfa6a9d4df...` (the hash of `e3b0c442...  -`). It is `e3b0c442...` now.
  C2. `_git_tree_fingerprint` DIED OR SURVIVED DEPENDING ON WHO CALLED IT: a bare `existing=$(while ...)` assignment takes the LAST iteration's status, so a changed list ending in a DELETED file killed it under armed errexit and not from an `if`. It never dies on that now, and `git_tree_fingerprint()` has no `errexit` argument.
  C3. `has_npm_script` GREPPED THE WHOLE `package.json`, so a dependency called `zod` answered true. It reads the `scripts` object, and the name is a literal (the BRE refusal is gone with the regular expression). A manifest that is not JSON is refused with status 1.
  C4. `has_npm_script` ON A MISSING `package.json` EXITED 2 with grep's own text. It answers false and says "no package.json at <path>".
  C5. `write_stamp_hash` APPENDED A NEWLINE the reader never removed. `read_stamp_hash` strips that one newline, so a value reads back as it was written; the file format is unchanged and old stamps read the same.
  C6. A MISSING sha256 TOOL HAD TWO FAILURE MODES: `_sha256sum` exited 1 with a message, `compute_hash_for_package_dirs` interpolated an empty command and exited 125 (or 0) in silence. Both now say "No sha256 tool found" and answer status 1.

--------------------------------------------------------------------------
THE BRE REFUSAL IS GONE
--------------------------------------------------------------------------
`has_npm_script` used to refuse a name carrying a BRE metacharacter, because the twin's `grep -q "\\"$script_name\\":"` made the name a regular expression. It reads the `scripts` object now (Rule T fix C3), so a name is a literal and `a.c` is just a name.

--------------------------------------------------------------------------
WHAT IS SHELLED OUT AND WHAT IS REIMPLEMENTED, AND WHY EACH WAY
--------------------------------------------------------------------------
`git` and `sed` are SHELLED OUT: they are the subject, not the packaging. `_sed_i`'s entire content is choosing `-i ''` on Darwin and `-i` elsewhere, and `_git_tree_fingerprint` is git plumbing orchestration.
The `find` walk, the sha256 stream, the prune rules, the byte sort and `sort -V`'s ordering are REIMPLEMENTED in Python, because a port that piped the same shell pipeline would be the same program and its differential would prove nothing.

WHY THE LOGGER IS `rediacc_ci.log`: `log_error` / `log_debug` here are `.ci/scripts/lib/common.sh:35-55`, and `rediacc_ci.log` is already the byte-exact port of those, tty gating included. The twin writes them to STDERR; so does this.
"""

from __future__ import annotations

import contextlib
import fnmatch
import hashlib
import json
import os
import pathlib
import platform
import re
import shutil
import stat
import subprocess
import sys
import threading
from typing import TYPE_CHECKING

from rediacc_ci import log, paths, proc
from rediacc_ci.core import bws_env, devbox, dockerx, prepare_lock, toolchain
from rediacc_ci.release import renet_key_gate
from rediacc_ci.well_known import GO_DL_BASE

if TYPE_CHECKING:  # annotation-only import
    from collections.abc import Mapping

# `.ci/lib/local-common.sh:65`. `-path` in find is plain fnmatch: `*` crosses `/`, which is what makes a bare `*/dist/*` prune everything under any `dist` below the start point.
PRUNE_PATH_GLOBS = ("*/dist/*", "*/node_modules/*", "*/reports/*", "*/test-results/*")

# `.ci/lib/local-common.sh:66`. Matched against the BASENAME, which is what `-name` does.
PRUNE_NAME_GLOBS = ("*.tsbuildinfo", ".DS_Store")

# The two tools `.ci/lib/local-common.sh:29-35` resolves between, in its order.
SHA256_TOOLS = (("sha256sum",), ("shasum", "-a", "256"))

# `sha256sum` with no arguments and an empty stdin: the answer for `sha256sum()` with no names. `compute_hash_for_package_dirs` no longer feeds it to the outer hash (Rule T fix C1).
EMPTY_STDIN_LINE = "%s  -\n" % hashlib.sha256(b"").hexdigest()


class LocalCommonError(RuntimeError):
    """A refusal the twin reports and then exits on."""

    def __init__(self, message: str, code: int = 1) -> None:
        super().__init__(message)
        self.code = code


class Outcome:
    """A shell function's two observable channels: what it printed, and its status.

    The twin's functions are SHELL functions. Three of them can print a real answer and still exit non-zero (a missing `find` start point is the live case: the pipeline's other stages run, a hash reaches stdout, and `pipefail` carries find's 1 out), so a port returning only a value would drop half of what the differential compares.
    """

    __slots__ = ("code", "out")

    def __init__(self, out: str, code: int = 0) -> None:
        self.out = out
        self.code = code

    def __repr__(self) -> str:  # pragma: no cover -- diagnostics only
        return "Outcome(out=%r, code=%d)" % (self.out, self.code)


# --------------------------------------------------------------------------- paths ---------------------------------------------------------------------------


def local_root_dir(env: dict[str, str] | None = None) -> str:
    """`LOCAL_ROOT_DIR`, `.ci/lib/local-common.sh:16-18`, EXPORTED at `:914`.

    The twin derives it from its own location, three `cd ... && pwd` hops up from `.ci/lib/`, and then exports it, so every subprocess of a sourcer already carries the answer. This reads that export, then `CONSOLE_ROOT_DIR`, then falls back to the repository root.
    The differential compares the two derivations rather than feeding one to the other: the bash side emits the value it computed for itself and this side emits the value it computed for itself, so a disagreement is a mismatch.
    """
    environ = os.environ if env is None else env
    return (
        environ.get("LOCAL_ROOT_DIR", "")
        or environ.get("CONSOLE_ROOT_DIR", "")
        or str(paths.repo_root())
    )


def local_ci_dir(env: dict[str, str] | None = None) -> str:
    """`LOCAL_CI_DIR`, `.ci/lib/local-common.sh:17`."""
    environ = os.environ if env is None else env
    return environ.get("LOCAL_CI_DIR", "") or os.path.join(local_root_dir(env), ".ci")


def local_lib_dir(env: dict[str, str] | None = None) -> str:
    """`LOCAL_LIB_DIR`, `.ci/lib/local-common.sh:16`."""
    environ = os.environ if env is None else env
    return environ.get("LOCAL_LIB_DIR", "") or os.path.join(local_ci_dir(env), "lib")


# --------------------------------------------------------------------------- the portable tool wrappers ---------------------------------------------------------------------------


def sha256_command() -> list[str]:
    """`_SHA256SUM_CMD`, `.ci/lib/local-common.sh:29-35`, resolved the same way and in the same order.

    Empty list where the twin leaves the variable empty (Rule T fix C6).
    """
    for candidate in SHA256_TOOLS:
        if shutil.which(candidate[0]) is not None:
            return list(candidate)
    return []


def sha256_line(digest: str, name: str) -> str:
    r"""One `sha256sum` output line, escaping the way the tool on this machine escapes.

    MEASURED, NOT ASSUMED, because it decides the bytes the outer hash sees: a name containing a backslash or a newline makes the line start with a literal `\` and the offending characters doubled/escaped inside it. Confirmed 2026-09-23 against uutils 0.8.0: `sha256sum 'back\slash.txt'` prints `\<hex>  back\\slash.txt`. GNU coreutils has escaped the same way since 8.25.
    """
    if "\\" in name or "\n" in name or "\r" in name:
        escaped = name.replace("\\", "\\\\").replace("\n", "\\n").replace("\r", "\\r")
        return "\\%s  %s\n" % (digest, escaped)
    return "%s  %s\n" % (digest, name)


def digest_file(path: str) -> str:
    """The hex `sha256sum <file>` prints, streamed rather than slurped."""
    hasher = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            hasher.update(chunk)
    return hasher.hexdigest()


def sha256sum(names: list[str], stdin: bytes | None = None) -> Outcome:
    """`_sha256sum`, `.ci/lib/local-common.sh:37-43`.

    Raises `LocalCommonError(code=1)` where the twin logs and calls `exit 1`, which in a SOURCED function takes the whole shell down rather than returning to the caller. See Rule T fix C6.

    AN UNREADABLE FILE IS NOT AN EXCEPTION, because the tool does not raise either: it names the file on stderr, omits its line, hashes everything else, and exits 1. Measured 2026-09-23. The port raised `FileNotFoundError` here until the differential showed the twin reporting and carrying on, which is the same shape the `core.account` port's missing-curl defect took.
    """
    if not sha256_command():
        log.error("No sha256 tool found (need sha256sum or shasum)")
        raise LocalCommonError("no sha256 tool", code=1)
    if not names:
        body = b"" if stdin is None else stdin
        return Outcome(sha256_line(hashlib.sha256(body).hexdigest(), "-"), 0)
    out = []
    code = 0
    for name in names:
        try:
            digest = digest_file(name)
        except OSError as exc:
            sys.stderr.write("sha256sum: %s: %s\n" % (name, exc.strerror))
            code = 1
            continue
        out.append(sha256_line(digest, name))
    return Outcome("".join(out), code)


def cd_error(path: str) -> str | None:
    """bash's `cd` diagnostic for `path`, or None when `cd` would succeed.

    REPRODUCED BECAUSE IT IS THE ONLY THING THE TWIN PRINTS on that path. `compute_hash_for_package_dirs` and `_git_tree_fingerprint` both open with `cd "$root" || exit`, and an unusable root therefore produces one line on stderr and nothing else; `compute_tree_hash` over an unusable root produces TWO, one per function, which is how a reader can see the fallback really
    happened.
    The `<file>: line <N>: ` stamp bash puts in front of it names a line inside the twin, is not reproducible by a port and is not worth reproducing, so the differential harness strips that prefix from both sides and compares the message itself.
    """
    try:
        os.stat(path)
    except OSError as exc:
        return "cd: %s: %s" % (path, exc.strerror)
    if not os.path.isdir(path):
        return "cd: %s: Not a directory" % path
    if not os.access(path, os.X_OK):
        return "cd: %s: Permission denied" % path
    return None


def sed_i(args: list[str], env: dict[str, str] | None = None) -> Outcome:
    """`_sed_i`, `.ci/lib/local-common.sh:46-52`.

    SHELLED OUT, deliberately: the entire content of this function is choosing the in-place flag, and reimplementing `sed` to prove that choice would be measuring the wrong thing. `platform.system()` is `uname -s` on every platform this repository runs on.
    """
    environ = os.environ if env is None else env
    argv = ["sed", "-i", ""] if platform.system() == "Darwin" else ["sed", "-i"]
    proc = subprocess.run(
        argv + args, env=dict(environ), capture_output=True, text=True, check=False
    )
    sys.stderr.write(proc.stderr)
    return Outcome(proc.stdout, proc.returncode)


# --------------------------------------------------------------------------- the full walk ---------------------------------------------------------------------------


def is_pruned(path: str) -> bool:
    """The two `-prune` arms of `.ci/lib/local-common.sh:65-66`, in the twin's order."""
    for glob in PRUNE_PATH_GLOBS:
        if fnmatch.fnmatchcase(path, glob):
            return True
    base = os.path.basename(path.rstrip("/")) or path
    return any(fnmatch.fnmatchcase(base, glob) for glob in PRUNE_NAME_GLOBS)


def join_under(parent: str, name: str) -> str:
    """How find builds a child path: no doubled separator after a trailing slash.

    `find pkg/ -type f` prints `pkg/.DS_Store`, not `pkg//.DS_Store`. Measured.
    """
    return parent + name if parent.endswith("/") else parent + "/" + name


def find_files(root: str, start_points: list[str]) -> tuple[list[str], bool]:
    """`find "$@" \\( -path ... \\) -prune -o \\( -name ... \\) -prune -o -type f -print0`.

    Returns the paths find would print (UNSORTED, as find emits them) and whether find hit an error, which is what its exit status 1 means and what `pipefail` carries out of the whole pipeline.

    `-type f` uses `lstat`, so a SYMLINK to a regular file is not printed. With no start point at all find defaults to `.`, which this reproduces because `compute_hash_for_package_dirs` is callable with none.
    """
    out: list[str] = []
    failed = False
    points = start_points or ["."]
    for start in points:
        stack = [start]
        while stack:
            current = stack.pop()
            if is_pruned(current):
                continue
            absolute = os.path.join(root, current)
            try:
                status = os.lstat(absolute)
            except OSError:
                failed = True
                continue
            if stat.S_ISDIR(status.st_mode):
                try:
                    names = os.listdir(absolute)
                except OSError:
                    failed = True
                    continue
                stack.extend(join_under(current, name) for name in names)
            elif stat.S_ISREG(status.st_mode):
                out.append(current)
    return out, failed


def sha256_lines(root: str, names: list[str]) -> str:
    """`xargs -0 $_SHA256SUM_CMD 2>/dev/null` over the sorted name list.

    THE EMPTY CASE IS AN EMPTY STREAM (Rule T fix C1). The twin's xargs still ran the tool once with no arguments, which hashed its own empty stdin and fed `<hash-of-nothing>  -` to the outer hash.

    An UNREADABLE file is skipped rather than raised on, which is what `sha256sum` does: it writes to stderr, which `2>/dev/null` discards, and omits the line.
    """
    if not names:
        return ""
    out = []
    for name in names:
        try:
            digest = digest_file(os.path.join(root, name))
        except OSError:
            continue
        out.append(sha256_line(digest, name))
    return "".join(out)


def compute_hash_for_package_dirs(
    root_dir: str, start_points: list[str], env: dict[str, str] | None = None
) -> Outcome:
    """`compute_hash_for_package_dirs`, `.ci/lib/local-common.sh:58-73`.

    `cd "$root_dir" || exit` inside a subshell: an unusable root prints NOTHING and exits 1, which is why the empty-output case has to be distinguishable from the empty-file-set case above.

    A MISSING START POINT IS NOT A MISSING ANSWER. find reports it on stderr (discarded) and exits 1, the rest of the pipeline still runs, a real hash reaches stdout, and `pipefail` makes the whole thing non-zero. Both channels are returned.
    """
    del env  # the twin reads nothing from the environment here beyond `_SHA256SUM_CMD`
    failure = cd_error(root_dir)
    if failure is not None:
        sys.stderr.write(failure + "\n")
        return Outcome("", 1)
    if not sha256_command():
        # Rule T fix C6. The twin interpolated `$_SHA256SUM_CMD` as an EMPTY COMMAND here: `xargs -0` defaulted to `echo`, nothing read the pipe, and the answer was an empty hash with status 125 (or 0, a scheduling race) and nothing on either stream. `sha256sum()` above says "No sha256 tool found" and exits 1; so does this.
        log.error("No sha256 tool found (need sha256sum or shasum)")
        return Outcome("", 1)
    found, failed = find_files(root_dir, start_points)
    # `LC_ALL=C sort -z`: a BYTE sort of the NUL-terminated names, not a locale one.
    ordered = sorted(found, key=os.fsencode)
    stream = sha256_lines(root_dir, ordered)
    digest = hashlib.sha256(stream.encode("utf-8", "surrogateescape")).hexdigest()
    # `| $_SHA256SUM_CMD | awk '{print $1}'`: the outer hash, field one, one newline.
    return Outcome(digest + "\n", 1 if failed else 0)


# --------------------------------------------------------------------------- the git fast path ---------------------------------------------------------------------------


def git(
    root: str, args: list[str], env: dict[str, str] | None = None
) -> subprocess.CompletedProcess:
    """One git call in `root`, with stdout captured as BYTES because `-z` output is not text."""
    environ = os.environ if env is None else env
    return subprocess.run(
        ["git", *args], cwd=root, env=dict(environ), capture_output=True, check=False
    )


def git_tree_fingerprint(
    root: str,
    start_points: list[str],
    env: dict[str, str] | None = None,
) -> str | None:
    """`_git_tree_fingerprint`, `.ci/lib/local-common.sh:92-134`.

    Returns the fingerprint with its trailing newline, or None everywhere the twin prints nothing and exits 1: git absent, not a work tree, no HEAD, an unusable root, or a failed plumbing call.

    A changed list ending in a DELETED file does not end it (Rule T fix C2): the twin's bare `existing=` assignment took the loop's last status and died under armed errexit, but not when `compute_tree_hash` called it from an `if`.
    """
    failure = cd_error(root)
    if failure is not None:
        sys.stderr.write(failure + "\n")
        return None
    if shutil.which("git") is None:
        return None
    if git(root, ["rev-parse", "--verify", "-q", "HEAD"], env).returncode != 0:
        return None

    pieces: list[bytes] = []
    for args in (
        ["ls-files", "-m", "-d", "-z", "--", *start_points],
        ["ls-files", "-o", "--exclude-standard", "-z", "--", *start_points],
        ["diff", "--cached", "--name-only", "-z", "--", *start_points],
    ):
        proc = git(root, args, env)
        if proc.returncode != 0:
            # `{ ...; ...; ...; } | sort -zu | tr` under `pipefail`, then `|| exit 1`.
            return None
        pieces.append(proc.stdout)

    # `LC_ALL=C sort -zu`: byte sort, unique, over NUL-terminated records.
    raw = b"".join(pieces)
    records = sorted({record for record in raw.split(b"\0") if record != b""})
    changed = "\n".join(os.fsdecode(record) for record in records)

    existing: list[str] = []
    if changed:
        existing = [n for n in changed.split("\n") if os.path.isfile(os.path.join(root, n))]

    hashes = ""
    if existing:
        proc = subprocess.run(
            ["git", "hash-object", "--stdin-paths"],
            cwd=root,
            env=dict(os.environ if env is None else env),
            input=("\n".join(existing) + "\n").encode("utf-8", "surrogateescape"),
            capture_output=True,
            check=False,
        )
        if proc.returncode != 0:
            return None
        hashes = os.fsdecode(proc.stdout).rstrip("\n")

    stream: list[str] = []
    for point in start_points:
        if point == ".":
            probe = git(root, ["rev-parse", "-q", "--verify", "HEAD^{tree}"], env)
            fallback = "no-tree:.\n"
        else:
            probe = git(root, ["rev-parse", "-q", "--verify", "HEAD:%s" % point], env)
            fallback = "no-tree:%s\n" % point
        stream.append(os.fsdecode(probe.stdout) if probe.returncode == 0 else fallback)
    # `printf '%s\n' "$changed"` on an EMPTY value still writes one newline, and so does the one below it. Two bytes that are always in the hashed stream.
    stream.append(changed + "\n")
    stream.append(hashes + "\n")
    body = "".join(stream).encode("utf-8", "surrogateescape")
    return hashlib.sha256(body).hexdigest() + "\n"


def compute_tree_hash(
    root: str, start_points: list[str], env: dict[str, str] | None = None
) -> Outcome:
    """`compute_tree_hash`, `.ci/lib/local-common.sh:137-146`.

    `if fp="$(_git_tree_fingerprint ...)" && [[ -n "$fp" ]]`.
    """
    fingerprint = git_tree_fingerprint(root, start_points, env)
    if fingerprint is not None and fingerprint.strip("\n") != "":
        return Outcome(fingerprint.strip("\n") + "\n", 0)
    return compute_hash_for_package_dirs(root, start_points, env)


# --------------------------------------------------------------------------- the stamps ---------------------------------------------------------------------------


def read_stamp_hash(stamp_file: str) -> str:
    """`read_stamp_hash`, `.ci/lib/local-common.sh:148-154`.

    The ONE trailing newline `write_stamp_hash` added is removed (Rule T fix C5); the twin's `cat` kept it, so a value grew a byte on every round trip. A missing file yields the empty string and status 0, which is the whole reason a fresh checkout reads as stale rather than as an error.
    """
    if not os.path.isfile(stamp_file):
        return ""
    text = pathlib.Path(stamp_file).read_text(encoding="utf-8", errors="surrogateescape")
    return text.removesuffix("\n")


def write_stamp_hash(stamp_file: str, stamp_hash: str) -> None:
    """`write_stamp_hash`, `.ci/lib/local-common.sh:156-162`.

    `printf '%s\\n'` APPENDS A NEWLINE, which `read_stamp_hash` removes again (Rule T fix C5); the file format is the twin's.

    THE FILE IS REPLACED, never written in place. A lease is seeded with hard links to the main checkout's stamps, so one build's write in place changed the stamp of every tree at once, and each of them built again (69 trees on 2026-12-24, a proof tree in the middle of its run among them).

    `mkdir -p "$(dirname "$stamp_file")"`, and `dirname` answers `.` for a bare name where `os.path.dirname` answers the empty string. Getting that wrong turns a relative stamp path into a `mkdir("")`.
    """
    parent = os.path.dirname(stamp_file) or "."
    os.makedirs(parent, exist_ok=True)
    # Two builders can be threads of one process, so the process id alone names one file for both.
    fresh = "%s.%d.%d" % (stamp_file, os.getpid(), threading.get_ident())
    try:
        with open(fresh, "w", encoding="utf-8", errors="surrogateescape") as handle:
            handle.write(stamp_hash + "\n")
        os.replace(fresh, stamp_file)
    finally:
        with contextlib.suppress(FileNotFoundError):
            os.unlink(fresh)


# --------------------------------------------------------------------------- version ordering ---------------------------------------------------------------------------


def _order(char: int) -> int:
    """gnulib `filevercmp.c`'s `order()`: `~` sorts before the end of string, digits are handled by the caller, letters keep their byte value and everything else sorts after every letter."""
    if 0x30 <= char <= 0x39:
        return 0
    if (0x41 <= char <= 0x5A) or (0x61 <= char <= 0x7A):
        return char
    if char == 0x7E:
        return -1
    return char + 1 + 0xFF


def verrevcmp(one: bytes, two: bytes) -> int:
    """gnulib `filevercmp.c`'s `verrevcmp()`, the core of `sort -V`.

    Digit runs compare NUMERICALLY with leading zeros skipped, everything else compares under `_order`. Transcribed rather than approximated: a `version_tuple`-style split answers `1.10 < 1.9` correctly and then gets `2.0~rc1 < 2.0` wrong, and the `~` rule is the one a hand-rolled comparison always misses.
    """
    i = j = 0
    len_one, len_two = len(one), len(two)
    while i < len_one or j < len_two:
        first_diff = 0
        while (i < len_one and not 0x30 <= one[i] <= 0x39) or (
            j < len_two and not 0x30 <= two[j] <= 0x39
        ):
            left = 0 if i == len_one else _order(one[i])
            right = 0 if j == len_two else _order(two[j])
            if left != right:
                return left - right
            i += 1
            j += 1
        while i < len_one and one[i] == 0x30:
            i += 1
        while j < len_two and two[j] == 0x30:
            j += 1
        while i < len_one and j < len_two and 0x30 <= one[i] <= 0x39 and 0x30 <= two[j] <= 0x39:
            if not first_diff:
                first_diff = one[i] - two[j]
            i += 1
            j += 1
        if i < len_one and 0x30 <= one[i] <= 0x39:
            return 1
        if j < len_two and 0x30 <= two[j] <= 0x39:
            return -1
        if first_diff:
            return first_diff
    return 0


def suffix_length(text: bytes) -> int:
    r"""gnulib `filevercmp.c`'s `match_suffix()`: the trailing `(\.[A-Za-z~][A-Za-z0-9~]*)*`.

    A version string rarely has one, but `1.0.0.tar.gz` does, and `sort -V` compares the STEM first. Left in rather than dropped as unreachable, because `_version_gte` is a general-purpose helper and its only current caller passes a Go version read out of `go.mod`.
    """
    length = len(text)
    read = 0
    match = -1
    while read < length:
        if text[read] == 0x2E:
            start = read
            read += 1
            if read < length and (
                (0x41 <= text[read] <= 0x5A) or (0x61 <= text[read] <= 0x7A) or text[read] == 0x7E
            ):
                read += 1
                while read < length and (
                    (0x30 <= text[read] <= 0x39)
                    or (0x41 <= text[read] <= 0x5A)
                    or (0x61 <= text[read] <= 0x7A)
                    or text[read] == 0x7E
                ):
                    read += 1
                if match < 0:
                    match = start
                continue
            match = -1
            continue
        read += 1
        match = -1
    return length - match if match >= 0 else 0


def filevercmp(one: bytes, two: bytes) -> int:
    """gnulib `filevercmp()`, which is the comparison `sort -V` uses per line."""
    if one == two:
        return 0
    if one == b"":
        return -1
    if two == b"":
        return 1
    one_dot = one[:1] == b"."
    two_dot = two[:1] == b"."
    if one_dot and not two_dot:
        return -1
    if two_dot and not one_dot:
        return 1
    if one_dot and two_dot:
        one_special = one[1:] in (b"", b".")
        two_special = two[1:] in (b"", b".")
        if one_special and two_special:
            return verrevcmp(one, two)
        if one_special:
            return -1
        if two_special:
            return 1
    one_body = one[1:] if one_dot else one
    two_body = two[1:] if two_dot else two
    one_stem = one_body[: len(one_body) - suffix_length(one_body)]
    two_stem = two_body[: len(two_body) - suffix_length(two_body)]
    result = verrevcmp(one_stem, two_stem)
    if result != 0:
        return result
    return verrevcmp(one_body, two_body)


def version_gte(one: str, two: str) -> bool:
    """`_version_gte`, `.ci/lib/local-common.sh:545-550`. Is `$1 >= $2`?

    The twin sorts the two strings and asks whether `$2` came first, so the port answers the same question the same way, including `sort`'s LAST-RESORT byte comparison for two strings that compare equal under `-V` without being equal: `sort` falls back to a whole-line compare unless `-s` is given, and `_version_gte` does not give it.

    VALIDATED AGAINST THE LIVE `sort -V`, not against a reading of one: 2,401 ordered pairs drawn from a 49-string corpus (versions, leading zeros, `~`, `rc`/`beta` suffixes, bare dots, empty strings, `.tar.gz`) agreed on every one. The tool measured was uutils 0.8.0, which is what is on PATH here; see the tool-set note in the module docstring.
    """
    if one == two:
        return True
    left, right = one.encode("utf-8", "surrogateescape"), two.encode("utf-8", "surrogateescape")
    compared = filevercmp(left, right)
    if compared == 0:
        compared = (left > right) - (left < right)
    lower = one if compared <= 0 else two
    return lower == two


# --------------------------------------------------------------------------- package.json ---------------------------------------------------------------------------


def has_npm_script(script_name: str, env: dict[str, str] | None = None) -> bool:
    """`has_npm_script`, `.ci/lib/local-common.sh:401-404`, with two Rule T fixes.

    C3: the `scripts` object is searched, and the name is a literal. The twin's `grep -q "\\"$script_name\\":"` searched the WHOLE file as a regular expression, so a dependency, a manifest key or a script's own text answered true.
    C4: a missing `package.json` answers False with a readable message, where the twin exited 2 with grep's text. A manifest that is not JSON raises `LocalCommonError` with status 1.
    """
    target = os.path.join(local_root_dir(env), "package.json")
    try:
        text = pathlib.Path(target).read_text(encoding="utf-8", errors="surrogateescape")
    except OSError:
        sys.stderr.write("has_npm_script: no package.json at %s\n" % target)
        return False
    try:
        manifest = json.loads(text)
    except ValueError as exc:
        raise LocalCommonError("%s is not valid JSON" % target, code=1) from exc
    scripts = manifest.get("scripts") if isinstance(manifest, dict) else None
    return isinstance(scripts, dict) and script_name in scripts


# --------------------------------------------------------------------------- the machine-mutating half ---------------------------------------------------------------------------
#
# EVERYTHING BELOW CHANGES THE MACHINE OR TALKS TO A PERSON, and is proved by the STUB-FARM TRANSCRIPT differential (`core/stubfarm.py`, driven by `tests/harness_local_common.py`): both sides run with `npm`, `node`, `go`, `sudo`, `curl`, `tar`, `gcc`, `docker`, `sg` and the rest replaced by stubs that log their argv, and the comparison is rc, both streams, the files written AND the ordered call list.
# That is why the port calls PROGRAMS where a Python programmer would reach for a library: `uname`, `mktemp` and `go version` are the twin's questions, and a scenario answers them through the stubs. A port that asked `platform.system()` instead could not be put on the other branch at all.
#
# ERREXIT. Every sourcer arms `set -euo pipefail`, so a bare command that fails ENDS THE PROCESS rather than returning. `_must()` is that: it raises `LocalCommonError` with the command's own status, and `main()` exits with it.


def _flush() -> None:
    """Flush both streams before a child writes to the same descriptors, so the twin's line order survives."""
    sys.stdout.flush()
    sys.stderr.flush()


def _cwd_is_missing(cwd: str | None) -> bool:
    """True when a FileNotFoundError came from a `cwd` that is no directory: the program exists, and "command not found" would hide the real error (review 5fb9ea9e.1, .2)."""
    return cwd is not None and not os.path.isdir(cwd)


def _run(
    argv: list[str],
    *,
    cwd: str | None = None,
    quiet_out: bool = False,
    quiet_err: bool = False,
    stdout=None,
    env: dict[str, str] | None = None,
) -> int:
    """A bare command line of the twin's: streams inherited unless it redirects them."""
    _flush()
    out = subprocess.DEVNULL if quiet_out else stdout
    try:
        return subprocess.run(
            argv,
            cwd=cwd,
            stdout=out,
            stderr=subprocess.DEVNULL if quiet_err else None,
            env=env,
            check=False,
        ).returncode
    except FileNotFoundError:
        if _cwd_is_missing(cwd):
            raise
        # The shell twin answers a missing program with status 127 ("command not found"), so a probe
        # such as `docker version` on a host without docker reaches its install branch instead of crashing.
        if not quiet_err:
            print(f"{argv[0]}: command not found", file=sys.stderr)
        return 127


def _must(argv: list[str], **kwargs) -> None:
    """A bare command under errexit: a non-zero status ends the process with that status."""
    status = _run(argv, **kwargs)
    if status != 0:
        raise LocalCommonError("%s exited %d under errexit" % (argv[0], status), code=status)


def _capture(
    argv: list[str], *, quiet_err: bool = False, cwd: str | None = None
) -> subprocess.CompletedProcess:
    """`$(argv)`: stdout captured, stderr inherited unless the twin discards it."""
    _flush()
    try:
        return subprocess.run(
            argv,
            cwd=cwd,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL if quiet_err else None,
            text=True,
            check=False,
        )
    except FileNotFoundError:
        if _cwd_is_missing(cwd):
            raise
        # `$(missing)` in the shell twin yields empty output and status 127.
        if not quiet_err:
            print(f"{argv[0]}: command not found", file=sys.stderr)
        return subprocess.CompletedProcess(argv, 127, stdout="", stderr=None)


def _subst(text: str) -> str:
    """What `$(...)` keeps: everything but the trailing newlines."""
    return text.rstrip("\n")


def _uname(flag: str) -> str:
    """`$(uname <flag>)`, asked of the PROGRAM. See the section note above."""
    return _subst(_capture(["uname", flag]).stdout)


def ci_os() -> str:
    """`CI_OS`, which `common.sh:510` sets once at load time from `detect_os`, i.e. from `uname -s`."""
    raw = _uname("-s")
    for prefix, name in (
        ("Linux", "linux"),
        ("Darwin", "macos"),
        ("CYGWIN", "windows"),
        ("MINGW", "windows"),
        ("MSYS", "windows"),
    ):
        if raw.startswith(prefix):
            return name
    return "unknown"


def _hex_of(stream: bytes) -> str:
    """`| _sha256sum | awk '{print $1}'` over a stream: the digest alone."""
    return hashlib.sha256(stream).hexdigest()


def ensure_cpu_features_gypi(node_modules_dir: str) -> bool:
    """`ensure_cpu_features_gypi`, `.ci/lib/local-common.sh:178`. False where the twin returns 1.

    The `>` into `buildcheck.gypi.tmp` belongs to the SUBSHELL, so the file exists before `node` runs and whether or not it succeeds; the failure arm removes it. Publishing only after success is the twin's whole point and is kept.
    """
    features = os.path.join(node_modules_dir, "cpu-features")
    gypi = os.path.join(features, "buildcheck.gypi")
    if os.path.isfile(gypi) and os.path.getsize(gypi) == 0:
        log.debug("Removing empty buildcheck.gypi left by a failed run")
        os.remove(gypi)
    if os.path.isfile(os.path.join(features, "buildcheck.js")) and not os.path.isfile(gypi):
        temporary = os.path.join(features, "buildcheck.gypi.tmp")
        with open(temporary, "wb") as handle:
            status = _run(["node", "buildcheck.js"], cwd=features, stdout=handle)
        if status != 0:
            with contextlib.suppress(OSError):
                os.remove(temporary)
            log.error("cpu-features buildcheck failed (is a C compiler installed?)")
            return False
        os.replace(temporary, gypi)
    return True


def _hash_line(path: str) -> bytes:
    """`_sha256sum <file>`'s line inside `ensure_deps`' `{ ...; }` group.

    AN UNREADABLE FILE DOES NOT STOP THE HASH. The group's status is its LAST command's (the `printf 'runtime=...'`), so `sha256sum` naming a missing lockfile on stderr and exiting 1 is invisible to `pipefail`; the line is simply absent from what gets hashed. No tool at all is different: `_sha256sum` calls `exit 1`, which ends the group and, through `pipefail`, the assignment.
    """
    return sha256sum([path]).out.encode("utf-8", "surrogateescape")


def deps_hash(env: dict[str, str] | None = None) -> str:
    """`ensure_deps`' `current_hash`: the manifests, the lockfile, `.npmrc` when present, and the runtime tag.

    `_sha256sum` prints the path AS GIVEN, which is absolute, so the hash depends on where the checkout lives. Reproduced, not normalised: the stamp is per checkout anyway.
    """
    environ = os.environ if env is None else env
    root = local_root_dir(env)
    stream = _hash_line(os.path.join(root, "package.json"))
    stream += _hash_line(os.path.join(root, "package-lock.json"))
    if os.path.isfile(os.path.join(root, ".npmrc")):
        stream += _hash_line(os.path.join(root, ".npmrc"))
    stream += ("runtime=%s\n" % (environ.get("REDIACC_NPM_RUNTIME") or "host")).encode()
    return _hex_of(stream)


def deps_are_current(env: dict[str, str] | None = None) -> bool:
    """`deps_are_current`, `.ci/lib/local-common.sh`. The one "is `ensure_deps` done" rule, shared by `ensure_deps` and `setup --check`; it must stay read-only."""
    root = local_root_dir(env)
    node_modules = os.path.join(root, "node_modules")
    stamp = os.path.join(root, ".ci", "cache", "npm-install.stamp")
    return (
        os.path.isdir(node_modules)
        and os.access(os.path.join(node_modules, ".bin", "tsx"), os.X_OK)
        and os.path.islink(os.path.join(node_modules, "@rediacc", "cli"))
        and _subst(read_stamp_hash(stamp)) == deps_hash(env)
    )


def ensure_deps(env: dict[str, str] | None = None) -> bool:
    """`ensure_deps`, `.ci/lib/local-common.sh:203`. False where the twin returns 1; errexit deaths raise."""
    root = local_root_dir(env)
    node_modules = os.path.join(root, "node_modules")
    stamp = os.path.join(root, ".ci", "cache", "npm-install.stamp")
    if deps_are_current(env):
        log.debug("Dependencies are up-to-date (stamp matched)")
        return True
    # Exclusive, and the stamp read again under it: a second preparer that waited here finds the install done, and a reader holding the lock shared (`prepare_lock`) never has `node_modules` rewritten under it.
    with prepare_lock.held(root, shared=False):
        if deps_are_current(env):
            log.debug("Dependencies are up-to-date (stamp matched)")
            return True
        log.step("Installing dependencies...")
        _must(["npm", "install"], cwd=root)
        if not ensure_cpu_features_gypi(node_modules):
            return False
        log.step("Compiling native modules (blocked at install by ignore-scripts)...")
        _must(["npm", "run", "install:natives"], cwd=root)
        # Hashed AFTER the install, as the twin's `$(_deps_hash)` is: `npm install` may rewrite the lockfile.
        write_stamp_hash(stamp, deps_hash(env))
    return True


def _tree_hash_or_die(root: str, points: list[str]) -> str:
    """`current_hash="$(compute_tree_hash ...)"`: a bare assignment, so a failing hash is the twin's death."""
    outcome = compute_tree_hash(root, points)
    if outcome.code != 0:
        raise LocalCommonError("compute_tree_hash failed", code=outcome.code)
    return outcome.out


def ensure_packages_built(env: dict[str, str] | None = None) -> bool:
    """`ensure_packages_built`, `.ci/lib/local-common.sh:278`."""
    root = local_root_dir(env)
    stamp = os.path.join(root, ".ci", "cache", "build-packages.stamp")
    if _packages_state(root, stamp)[1]:
        log.debug("Shared packages are up-to-date (stamp matched)")
        return True
    # The build deletes `packages/shared/dist` before `tsc` writes it again, so it runs exclusive, after any reader holding the lock shared has finished, and the stamp is read again under the lock: a second builder that waited here finds the build done and deletes nothing (worklist #6fbf7fa3, `prepare_lock`).
    with prepare_lock.held(root, shared=False):
        current, built = _packages_state(root, stamp)
        if built:
            log.debug("Shared packages are up-to-date (stamp matched)")
            return True
        log.step("Building shared packages...")
        child_env = dict(os.environ if env is None else env, PYTHONPATH=local_ci_dir(env))
        _must(["python3", "-m", "rediacc_ci.setup.build_packages"], env=child_env)
        write_stamp_hash(stamp, current)
    return True


def _packages_state(root: str, stamp: str) -> tuple[str, bool]:
    """The tree hash of `packages/shared` and `packages/provisioning`, and whether both outputs exist with the stamp holding that hash."""
    current = _subst(_tree_hash_or_die(root, ["packages/shared", "packages/provisioning"]))
    saved = _subst(read_stamp_hash(stamp))
    built = (
        os.path.isdir(os.path.join(root, "packages", "shared", "dist"))
        and os.path.isdir(os.path.join(root, "packages", "provisioning", "dist"))
        and saved == current
    )
    return current, built


def ensure_cli_built(env: dict[str, str] | None = None) -> bool:
    """`ensure_cli_built`, `.ci/lib/local-common.sh:303`.

    A MISSING `build-packages.stamp` hashes as empty. It used to KILL THE TWIN SILENTLY: the stamp `cat` was the last command of the `{ ...; }` group feeding `| _sha256sum | awk` in a bare assignment, so its exit 1 became the pipeline's status under `pipefail` and errexit ended the process with no message. Found by this port's `cli-no-packages-stamp` case on 2026-09-24 and fixed in the twin in the same change (`|| true`); both sides now build.
    """
    root = local_root_dir(env)
    entry = os.path.join(root, "packages", "cli", "dist", "cli-bundle.cjs")
    stamp = os.path.join(root, ".ci", "cache", "build-cli.stamp")
    packages_stamp = os.path.join(root, ".ci", "cache", "build-packages.stamp")
    tree = compute_tree_hash(root, ["packages/cli"])
    try:
        with open(packages_stamp, "rb") as handle:
            stamp_bytes = handle.read()
    except OSError:
        stamp_bytes = b""
    current = _hex_of(tree.out.encode("utf-8", "surrogateescape") + stamp_bytes)
    saved = _subst(read_stamp_hash(stamp))
    if os.path.isfile(entry) and saved == current:
        log.debug("CLI build is up-to-date (stamp matched)")
        return True
    log.step("Building CLI...")
    _must(["npm", "run", "build", "-w", "@rediacc/cli"], cwd=root)
    _must(["npm", "run", "build:bundle", "-w", "@rediacc/cli"], cwd=root)
    if not os.path.isfile(entry):
        log.error("CLI build failed: entrypoint not found at %s" % entry)
        raise LocalCommonError("no CLI entrypoint", code=1)
    write_stamp_hash(stamp, current)
    return True


def prepare_node_deps_packages(env: dict[str, str] | None = None) -> bool:
    """The first three steps of every entry point's preparation: the node floor, the dependencies, the shared packages.

    THE ORDER IS THE ORDER THE BASH CALLERS HAD. `check_node_version` first, because `ensure_deps` runs npm and npm on an unsupported node produces a worse message than the version check. Stops at the first failure, as the callers' `set -e` did.
    """
    return (
        check_node_version(toolchain.node_floor())
        and ensure_deps(env)
        and ensure_packages_built(env)
    )


# Top-level verbs, and verb/subverb pairs, that never upload renet to a machine: the CLI declares them 'read-only' at their renet call sites (`packages/cli/src/__tests__/renet-access-ledger.test.ts`) or never reach a machine at all.
_READ_ONLY_VERBS = frozenset(
    {"term", "status", "config", "doctor", "version", "help", "completion"}
)
_READ_ONLY_PAIRS = frozenset(
    {
        ("machine", "status"),
        ("machine", "health"),
        ("job", "list"),
        ("job", "status"),
        ("job", "logs"),
        ("plan", "machines"),
    }
)
# The CLI's global options (`packages/cli/src/cli.ts`): those that take a separate value, and those that do not. An option in neither set could swallow the next word, so the verb cannot be told and the command is not tolerated.
_VALUE_FLAGS = frozenset({"--config", "--output", "-o", "--lang", "-l", "--proxy", "--fields"})
_BOOLEAN_FLAGS = frozenset(
    {
        "--dev",
        "-q",
        "--quiet",
        "-y",
        "--yes",
        "-b",
        "--background",
        "--help",
        "-h",
        "--version",
        "-V",
    }
)


def renet_build_tolerated(argv: list[str]) -> bool:
    """Whether a renet build failure may be waved through for this `rdc.sh` command line (#680c2665).

    WHY. `./rdc.sh` builds renet from the working tree on every call, so one uncommitted broken file from another session (`undefined: errors` in pkg/compose) failed every command, including read-only `term connect`. A read-only verb never uploads renet, so the last good `bin/renet` serves it. A mutating verb is NOT tolerated: it must fail on a broken build rather than run against a stale one. No verb at all (`--help`, `--version`, a bare `rdc.sh`) is read-only.
    """
    words: list[str] = []
    skip = False
    for arg in argv:
        if skip:
            skip = False
        elif arg in _VALUE_FLAGS:
            skip = True
        elif not arg.startswith("-"):
            words.append(arg)
        elif arg in _BOOLEAN_FLAGS or ("=" in arg and arg.split("=", 1)[0] in _VALUE_FLAGS):
            continue
        else:
            return False
    if not words:
        return True
    return (
        words[0] in _READ_ONLY_VERBS
        or (words[0], words[1] if len(words) > 1 else "") in _READ_ONLY_PAIRS
    )


def prepare_cli(env: dict[str, str] | None = None, argv: list[str] | None = None) -> bool:
    """`rdc.sh`'s whole preparation as one call: node floor, dependencies, shared packages, the CLI bundle, renet. The first failure stops it, except a renet build failure under a read-only command.

    A renet build failure under a read-only command line (`renet_build_tolerated`) falls back to the last `bin/renet` with a warning instead of failing the command. With REDIACC_NO_PROVISION=1 such a command does not build it at all: no machine gets the build, and the caller said so.
    """
    if not (prepare_node_deps_packages(env) and ensure_cli_built(env)):
        return False
    renet_bin = os.path.join(local_root_dir(env), "private", "renet", "bin", "renet")
    last_serves = renet_build_tolerated(argv or []) and os.path.isfile(renet_bin)
    environ = os.environ if env is None else env
    if last_serves and environ.get("REDIACC_NO_PROVISION") == "1":
        log.info("renet is not rebuilt: a read-only command with REDIACC_NO_PROVISION=1")
        return True
    if ensure_renet_built(env):
        return True
    if last_serves:
        log.warn(
            "renet build failed; this command is read-only, so it runs with the last built %s"
            % renet_bin
        )
        return True
    return False


def prompt_continue(message: str = "Continue?") -> bool:
    """`prompt_continue`, `.ci/lib/local-common.sh:341`.

    `read -p` PRINTS ITS PROMPT ONLY WHEN STDIN IS A TERMINAL, to stderr, and that is bash's rule rather than the twin's; piped input answers silently. End of input is a `read` failure, which the documented call shape `prompt_continue ... || exit 1` turns into "no". A backslash in the answer is an escape to `read` without `-r`, so `\\y` reads as `y`.
    """
    if sys.stdin.isatty():
        sys.stderr.write("%s (y/N): " % message)
        sys.stderr.flush()
    line = sys.stdin.readline()
    if not line:
        return False
    # A trailing UNESCAPED backslash (an odd run) is a line CONTINUATION to `read` without `-r`.
    while line.endswith("\n"):
        body = line[:-1]
        run = len(body) - len(body.rstrip("\\"))
        if run % 2 == 0:
            break
        more = sys.stdin.readline()
        line = body[:-1] + more
        if not more:
            break
    answer = line.rstrip("\n")
    unescaped, index = [], 0
    while index < len(answer):
        if answer[index] == "\\" and index + 1 < len(answer):
            index += 1
        unescaped.append(answer[index])
        index += 1
    answer = "".join(unescaped).strip(" \t")
    return answer in ("y", "Y")


def open_browser(url: str) -> None:
    """`open_browser`, `.ci/lib/local-common.sh:351`. Every arm swallows its failure."""
    system = ci_os()
    if system == "macos":
        _run(["open", url], quiet_err=True)
    elif system == "linux":
        if shutil.which("xdg-open") is not None:
            _run(["xdg-open", url], quiet_err=True)
    elif system == "windows":
        _run(["cmd", "/c", "start", "", url], quiet_err=True)


def run_npm_script(script_name: str, description: str | None = None, env=None) -> None:
    """`run_npm_script`, `.ci/lib/local-common.sh:378`. A failing script is the twin's errexit death."""
    log.step(description or "Running npm script: %s" % script_name)
    _must(["npm", "run", script_name], cwd=local_root_dir(env))


def check_node_version(min_version: str = "18.0.0") -> bool:
    """`check_node_version`, `.ci/lib/local-common.sh:388`.

    The ONLY Python copy: `core/account.py` and `core/account_lifecycle.py` import it (their older duplicate with a `version_tuple` compare was deleted 2026-09-24).

    `node -v | cut -d'v' -f2` keeps the SECOND `v`-separated field (the whole line when there is no `v`), and `sort -V -C` asks whether min-then-current is already in version order, which is `version_gte(current, min)` under the same comparator, `filevercmp` included.
    """
    if shutil.which("node") is None:
        log.error("Node.js is not installed")
        return False
    proc = _capture(["node", "-v"])
    if proc.returncode != 0:
        raise LocalCommonError("node -v failed under pipefail", code=proc.returncode)
    lines = []
    for line in proc.stdout.split("\n"):
        fields = line.split("v")
        lines.append(fields[1] if len(fields) > 1 else line)
    current = _subst("\n".join(lines))
    if not version_gte(current, min_version):
        log.error("Node.js version %s is too old (minimum: %s)" % (current, min_version))
        return False
    log.debug("Node.js version: %s" % current)
    return True


def check_go_installed() -> None:
    """`check_go_installed`, `.ci/lib/local-common.sh:409`: `exit 1` where Go is missing."""
    found = shutil.which("go")
    if found is None:
        log.error("Go is not installed (required for building renet)")
        log.info("Install Go from: " + GO_DL_BASE + "/")
        raise LocalCommonError("go is not installed", code=1)
    log.debug("Go present: %s" % found)


def _gomod_version(gomod: str) -> str:
    """The `toolchain goX` line's version, else the `go X` line's, as the twin's two `sed -n ... | head -1` read them."""
    text = pathlib.Path(gomod).read_text(encoding="utf-8", errors="surrogateescape")
    for pattern in (r"^toolchain go([0-9.]*)", r"^go ([0-9.]*)"):
        for line in text.split("\n"):
            match = re.match(pattern, line)
            if match:
                if match.group(1):
                    return match.group(1)
                break
    return ""


def ensure_go_installed(env: dict[str, str] | None = None) -> bool:
    """`ensure_go_installed`, `.ci/lib/local-common.sh:428`."""
    root = local_root_dir(env)
    gomod = os.path.join(root, "private", "renet", "go.mod")
    want = _gomod_version(gomod) if os.path.isfile(gomod) else ""
    if not want:
        log.error("Cannot determine the required Go version (no readable %s)" % gomod)
        return False

    if shutil.which("go") is not None:
        proc = _capture(["go", "version"])
        if proc.returncode != 0:
            raise LocalCommonError("go version failed under pipefail", code=proc.returncode)
        have = ""
        for line in proc.stdout.split("\n"):
            match = re.match(r".*go([0-9][0-9.]*).*", line)
            if match:
                have = match.group(1)
                break
        if version_gte(have, want):
            log.debug("Go %s present (>= %s)" % (have, want))
            return True
        log.info("Go %s is older than the required %s" % (have, want))

    if _uname("-s") != "Linux":
        log.error("Go %s is required and this helper only installs it on Linux" % want)
        log.info("Install it from " + GO_DL_BASE + "/ and re-run")
        return False

    machine = _uname("-m")
    if machine in ("x86_64", "amd64"):
        arch = "amd64"
    elif machine in ("aarch64", "arm64"):
        arch = "arm64"
    else:
        log.error("Unsupported architecture for the Go tarball: %s" % _uname("-m"))
        return False

    tarball = "go%s.linux-%s.tar.gz" % (want, arch)
    url = (GO_DL_BASE + "/%s") % tarball
    tmp = _subst(_capture(["mktemp", "-d"]).stdout)
    download = os.path.join(tmp, tarball)

    log.step("Installing Go %s (%s) into /usr/local/go" % (want, arch))
    log.info(url)
    if _run(["curl", "-fL", "--progress-bar", "-o", download, url]) != 0:
        shutil.rmtree(tmp, ignore_errors=True)
        log.error("Download failed: %s" % url)
        return False
    if _run(["tar", "-tzf", download], quiet_out=True, quiet_err=True) != 0:
        shutil.rmtree(tmp, ignore_errors=True)
        log.error("Downloaded file is not a valid tarball: %s" % tarball)
        return False

    _must(["sudo", "rm", "-rf", "/usr/local/go"])
    if _run(["sudo", "tar", "-C", "/usr/local", "-xzf", download]) != 0:
        shutil.rmtree(tmp, ignore_errors=True)
        log.error("Failed to unpack %s into /usr/local" % tarball)
        return False
    shutil.rmtree(tmp, ignore_errors=True)

    os.environ["PATH"] = "/usr/local/go/bin:%s" % os.environ.get("PATH", "")
    if shutil.which("go") is None:
        log.error("Go was unpacked but /usr/local/go/bin/go is not on PATH")
        return False
    log.info("Go installed: %s" % _subst(_capture(["go", "version"]).stdout))

    if not os.path.isfile("/etc/profile.d/golang.sh"):
        _flush()
        # `echo ... | sudo tee ... >/dev/null`, a bare pipeline under pipefail: tee's status decides.
        tee = subprocess.run(
            ["sudo", "tee", "/etc/profile.d/golang.sh"],
            input=b'export PATH="/usr/local/go/bin:$PATH"\n',
            stdout=subprocess.DEVNULL,
            check=False,
        )
        if tee.returncode != 0:
            raise LocalCommonError("sudo tee failed", code=tee.returncode)
        _must(["sudo", "chmod", "0644", "/etc/profile.d/golang.sh"])
        log.info("Added /etc/profile.d/golang.sh (new shells get go on PATH)")
    return True


def ensure_host_tools() -> bool:
    """`ensure_host_tools`, `.ci/lib/local-common.sh:557`."""
    missing = [tool for tool in ("jq", "zstd", "curl", "git") if shutil.which(tool) is None]
    if shutil.which("cc") is None and shutil.which("gcc") is None:
        missing.append("build-essential")
    if not missing:
        return True
    joined = " ".join(missing)
    if _uname("-s") != "Linux" or shutil.which("apt-get") is None:
        log.error("Missing required tools: %s" % joined)
        log.info("Install them with your package manager and re-run")
        return False
    log.step("Installing host tools: %s" % joined)
    if (
        _run(["sudo", "apt-get", "update", "-qq"]) != 0
        or _run(["sudo", "apt-get", "install", "-y", "-qq", *missing]) != 0
    ):
        log.error("Failed to install: %s" % joined)
        return False
    return True


# `printf %q`'s backslash set, measured against bash 5.3 over every printable ASCII byte; `#` and `~` are quoted only as the FIRST character.
_Q_ALWAYS = set(" !\"$&'()*,;<>?[\\]^`{|}")
_Q_LEADING = set("#~")
_Q_NAMED = {7: "\\a", 8: "\\b", 9: "\\t", 10: "\\n", 11: "\\v", 12: "\\f", 13: "\\r", 27: "\\E"}


def _utf8_locale() -> bool:
    """Whether bash's `%q` would treat a byte above 0x7f as printable: the first of LC_ALL, LC_CTYPE, LANG that is set decides."""
    for value in (
        os.environ.get("LC_ALL", ""),
        os.environ.get("LC_CTYPE", ""),
        os.environ.get("LANG", ""),
    ):
        if value:
            return "utf-8" in value.lower() or "utf8" in value.lower()
    return False


def bash_q(text: str) -> str:
    """bash's `printf %q`, for the argument shapes a command line carries. Measured, not read from a manual.

    Empty is `''`. A string with a control byte (or, outside a UTF-8 locale, a byte above 0x7f) takes the `$'...'` form, with bash's named escapes, `\\'` and `\\\\`, and three-digit octal for the rest. Anything else is backslash-quoted character by character.
    """
    if text == "":
        return "''"
    utf8 = _utf8_locale()
    raw = text.encode("utf-8", "surrogateescape")
    needs_ansi = any(b < 0x20 or b == 0x7F for b in raw) or (
        not utf8 and any(b >= 0x80 for b in raw)
    )
    if needs_ansi:
        out = []
        if utf8:
            for char in text:
                code = ord(char)
                if code in _Q_NAMED:
                    out.append(_Q_NAMED[code])
                elif char in ("'", "\\"):
                    out.append("\\" + char)
                elif code < 0x20 or code == 0x7F:
                    out.append("\\%03o" % code)
                else:
                    out.append(char)
        else:
            for byte in raw:
                if byte in _Q_NAMED:
                    out.append(_Q_NAMED[byte])
                elif byte in (0x27, 0x5C):
                    out.append("\\" + chr(byte))
                elif byte < 0x20 or byte >= 0x7F:
                    out.append("\\%03o" % byte)
                else:
                    out.append(chr(byte))
        return "$'" + "".join(out) + "'"
    out = []
    for index, char in enumerate(text):
        if char in _Q_ALWAYS or (index == 0 and char in _Q_LEADING):
            out.append("\\" + char)
        else:
            out.append(char)
    return "".join(out)


def _required(name: str, value: str | None) -> str:
    """`$NAME` under `set -u`: the value, or bash's unbound-variable death (its location prefix is not reproducible and the drivers strip it). The caller reads the variable itself, by its literal name, so every environment read in this module stays declarable."""
    if value is None:
        sys.stderr.write("%s: unbound variable\n" % name)
        raise LocalCommonError("%s is unset under set -u" % name, code=1)
    return value


def _docker_group_members() -> str | None:
    """`getent group docker | cut -d: -f4`, or None where `getent group docker` fails."""
    proc = _capture(["getent", "group", "docker"], quiet_err=True)
    if proc.returncode != 0:
        return None
    first = _subst(proc.stdout).split("\n")
    return "\n".join(
        [*line.split(":"), "", "", "", ""][3] if ":" in line else line for line in first
    )


def reexec_with_docker_group(args: list[str]) -> bool:
    """`reexec_with_docker_group`, `.ci/lib/local-common.sh:600`. Returns True where the twin returns 0; on success it never returns at all, because the twin `exec`s."""
    if os.environ.get("REDIACC_DOCKER_GROUP_REEXEC"):
        return True
    if _run(["docker", "version"], quiet_out=True, quiet_err=True) == 0:
        return True
    if shutil.which("docker") is None:
        return True
    if _run(["getent", "group", "docker"], quiet_out=True, quiet_err=True) != 0:
        return True
    members = _docker_group_members() or ""
    if ",%s," % _required("USER", os.environ.get("USER")) not in ",%s," % members:
        return True
    user = _required("USER", os.environ.get("USER"))
    guard = {"REDIACC_DOCKER_GROUP_REEXEC": "1"}
    check = dockerx.group_command("docker version", user=user, extra_env=guard)
    if check is None or _run(check, quiet_out=True, quiet_err=True) != 0:
        return True
    log.info("Applying your docker group membership to this run (no logout needed)")
    os.environ["REDIACC_DOCKER_GROUP_REEXEC"] = "1"
    command = "".join(
        bash_q(word) + " "
        for word in [_required("SCRIPT_ENTRYPOINT", os.environ.get("SCRIPT_ENTRYPOINT")), *args]
    )
    _flush()
    wrapped = dockerx.group_command(command, user=user, extra_env=guard)
    if wrapped is not None:
        proc.exec_replace(wrapped)
    return True  # pragma: no cover -- exec_replace does not return


def reset_docker_memo(env: dict[str, str] | None = None) -> None:
    """`_reset_docker_memo`, `.ci/lib/local-common.sh`. Drops the devbox `docker` vs `sudo docker` memo after anything that changes which one works."""
    os.environ.pop("_DEVBOX_DOCKER", None)
    if env is not None:
        env.pop("_DEVBOX_DOCKER", None)


def ensure_docker_installed(env: dict[str, str] | None = None) -> bool:
    """`ensure_docker_installed`, `.ci/lib/local-common.sh:639`."""
    root = local_root_dir(env)
    if _run(["docker", "version"], quiet_out=True, quiet_err=True) == 0:
        version = _subst(_capture(["docker", "--version"], quiet_err=True).stdout)
        log.debug("Docker present and usable: %s" % version)
        return True
    if (
        shutil.which("docker") is not None
        and _run(["sudo", "docker", "version"], quiet_out=True, quiet_err=True) == 0
    ):
        log.warn(
            "Docker is installed but not usable as %s (group membership not active in this shell)"
            % _required("USER", os.environ.get("USER"))
        )
        ensure_docker_group()
        reset_docker_memo()
        return True
    if _uname("-s") != "Linux":
        log.error("Automatic Docker installation is Linux-only")
        log.info("Install Docker Desktop, then re-run")
        return False
    log.step("Installing Docker via renet's installer (official docker.com repository)")
    if not ensure_host_tools():
        return False
    if not ensure_go_installed(env):
        return False
    if not ensure_renet_built(env):
        return False
    renet_dir = os.path.join(root, "private", "renet")
    renet = os.path.join(renet_dir, "bin", "renet")
    if not (os.path.isfile(renet) and os.access(renet, os.X_OK)):
        log.error("renet was built but %s is not executable" % renet)
        return False
    if _run(["sudo", renet, "install-docker", "--source=docker-repo"]) != 0:
        log.error("renet install-docker failed")
        return False
    ensure_docker_group()
    reset_docker_memo()
    with contextlib.suppress(OSError):
        os.remove(os.path.join(renet_dir, "bin", RENET_STAMP_NAME))
    log.info("Cleared the renet build stamp so assets get embedded on the next build")
    return True


def ensure_docker_group() -> bool:
    """`_ensure_docker_group`, `.ci/lib/local-common.sh:691`. Always True, as the twin always returns 0."""
    if _run(["getent", "group", "docker"], quiet_out=True, quiet_err=True) != 0:
        log.warn("No docker group exists; skipping group membership")
        return True
    user = _required("USER", os.environ.get("USER"))
    members = _docker_group_members() or ""
    if ",%s," % user in ",%s," % members:
        if _run(["docker", "version"], quiet_out=True, quiet_err=True) != 0:
            log.info(
                "Group membership is not active in this shell; ./run.sh re-execs itself under it automatically."
            )
            log.info("New login shells get it without help.")
        return True
    log.step("Adding %s to the docker group" % user)
    if _run(["sudo", "usermod", "-aG", "docker", user]) != 0:
        log.warn("usermod failed; you will need sudo for docker commands")
        return True
    log.info(
        "Added. ./run.sh applies it to this run automatically (via sg); new shells get it on login."
    )
    return True


# `_renet_source_hash`'s prunes and names, `.ci/lib/local-common.sh:719-735`.
RENET_PRUNE = ("./bin", "./build", "./pkg/embed/assets")
RENET_NAMES = ("*.go", "*.c", "*.h", "go.mod", "go.sum", "build.sh", "docker-compose.yml")


def renet_source_hash(renet_dir: str) -> str | None:
    """`_renet_source_hash`, `.ci/lib/local-common.sh:719`. The digest line, or None where `cd` fails.

    `find .` from inside the directory, so every name starts `./`; `-path` prunes are exact paths here, not globs. `LC_ALL=C sort -z` is a byte sort. An empty name list hashes as nothing, the same Rule T fix C1 as `compute_hash_for_package_dirs`.
    """
    failure = cd_error(renet_dir)
    if failure is not None:
        sys.stderr.write(failure + "\n")
        return None
    names: list[str] = []
    stack = ["."]
    while stack:
        current = stack.pop()
        if current in RENET_PRUNE:
            continue
        absolute = os.path.join(renet_dir, current)
        try:
            status = os.lstat(absolute)
        except OSError:
            continue
        if stat.S_ISDIR(status.st_mode):
            try:
                children = os.listdir(absolute)
            except OSError:
                continue
            stack.extend(join_under(current, child) for child in children)
        elif stat.S_ISREG(status.st_mode):
            base = os.path.basename(current)
            if any(fnmatch.fnmatchcase(base, glob) for glob in RENET_NAMES):
                names.append(current)
    ordered = sorted(names, key=os.fsencode)
    stream = sha256_lines(renet_dir, ordered)
    return hashlib.sha256(stream.encode("utf-8", "surrogateescape")).hexdigest() + "\n"


def renet_artifact_fp(path: str) -> str:
    """`_renet_artifact_fp`, `.ci/lib/local-common.sh:755`: `size:mtime` in whole seconds, empty when absent."""
    try:
        status = os.stat(path)
    except OSError:
        return ""
    return "%d:%d" % (status.st_size, int(status.st_mtime))


def renet_head(renet_dir: str) -> str:
    """renet's own HEAD commit, or "" when `renet_dir` is not the top of its own git checkout.

    Only renet's own commit belongs in the stamp: from a plain directory inside the console, `git rev-parse HEAD` answers with the console's HEAD, which moves on every console commit and would rebuild renet each time.
    """
    top = _capture(["git", "rev-parse", "--show-toplevel"], quiet_err=True, cwd=renet_dir)
    if top.returncode != 0 or os.path.realpath(_subst(top.stdout or "")) != os.path.realpath(
        renet_dir
    ):
        return ""
    head = _capture(["git", "rev-parse", "HEAD"], quiet_err=True, cwd=renet_dir)
    return _subst(head.stdout or "") if head.returncode == 0 else ""


RENET_STAMP_NAME = ".renet-build-stamp"

# The per-worktree markers git leaves while an operation that can stop on a conflict is in progress.
RENET_OPERATION_MARKERS = (
    "CHERRY_PICK_HEAD",
    "MERGE_HEAD",
    "REVERT_HEAD",
    "rebase-merge",
    "rebase-apply",
)


def renet_mid_operation(renet_dir: str) -> str:
    """Why renet's working tree cannot be built right now, "" when it can: unmerged paths, or a cherry-pick, merge, revert, rebase or am in progress (#fd1964b9).

    WHY. On 2026-11-06 the lead was mid-cherry-pick in private/renet with conflict markers in pkg/i18n/locales/*.go, and every `./rdc.sh` call rebuilt renet from that tree and died on `syntax error: unexpected <<`. Only renet's own checkout is asked (the `renet_head` rule): from a plain directory inside the console, git would answer with the console's state.
    """
    top = _capture(["git", "rev-parse", "--show-toplevel"], quiet_err=True, cwd=renet_dir)
    if top.returncode != 0 or os.path.realpath(_subst(top.stdout or "")) != os.path.realpath(
        renet_dir
    ):
        return ""
    unmerged = _capture(
        ["git", "diff", "--name-only", "--diff-filter=U"], quiet_err=True, cwd=renet_dir
    )
    names = [line for line in (unmerged.stdout or "").splitlines() if line]
    if names:
        more = " and %d more" % (len(names) - 1) if len(names) > 1 else ""
        return "%d unmerged path(s) (%s%s)" % (len(names), names[0], more)
    # No `--path-format=absolute`: a git older than 2.31 refuses it and the check would read "nothing in progress". Each path is relative to renet_dir (or absolute) and is joined to it.
    argv = ["git", "rev-parse"]
    for marker in RENET_OPERATION_MARKERS:
        argv += ["--git-path", marker]
    paths = _capture(argv, quiet_err=True, cwd=renet_dir)
    if paths.returncode != 0:
        return ""
    # strict: git answers one path per `--git-path`, and any other count is a git this function was not written against.
    for marker, path in zip(
        RENET_OPERATION_MARKERS, (paths.stdout or "").splitlines(), strict=True
    ):
        if os.path.exists(os.path.join(renet_dir, path)):
            return "%s is present (an operation is in progress)" % marker
    return ""


def renet_stamp_key(source: str, head: str, account_key: str) -> str:
    """The digest `ensure_renet_built` stores in `bin/.renet-build-stamp`: the renet source fingerprint, renet's HEAD commit and the account key.

    HEAD is in it because the binary stamps `vcs.revision`, and a rebase-merge leaves the tree byte-identical under a new commit, which the fingerprint alone reads as current. An empty `head` (see `renet_head`) keeps the old key's meaning.
    """
    text = "src=%s\nkey=%s\n" % (source, account_key)
    if head:
        text += "head=%s\n" % head
    return _hex_of(text.encode("utf-8", "surrogateescape"))


ACCOUNT_KEY_NAME = "ACCOUNT_ED25519_PUBLIC_KEY"
# The two public names the cache holds, unaliased: the production entries are the only source (agent/plans/PLAN-production-key-only.md Design 1).
PUBLIC_KEY_CACHE_NAMES = (ACCOUNT_KEY_NAME, "ACCOUNT_X25519_PUBLIC_KEY")
NO_ACCOUNT_KEY = (
    "renet needs %s (the production account public key) and none was found:" % ACCOUNT_KEY_NAME,
    "  not in the environment, not in the public-key cache, and not readable from the secret store.",
    "  Run ./run.sh setup to install the store's token and refresh the cache, then retry.",
)


def _cached_account_key(key_cache: str) -> str:
    """The key in the public-key cache, or "" when there is none or the cache predates the one-keypair store (no `bws_env.PUBLIC_KEY_CACHE_HEADER`: an older setup aliased the retired DEV entry onto the production name, review 824f3bd7.2)."""
    if not os.path.isfile(key_cache):
        return ""
    text = pathlib.Path(key_cache).read_text(encoding="utf-8", errors="surrogateescape")
    if not bws_env.public_key_cache_current(text):
        log.warn(
            "Ignoring %s: it predates the one-keypair store and may hold the retired DEV key; refreshing it from Bitwarden."
            % key_cache
        )
        return ""
    prefix = ACCOUNT_KEY_NAME + "="
    hits = [line[len(prefix) :] for line in text.split("\n") if line.startswith(prefix)]
    return _subst("\n".join(hits).replace("\r", ""))


def _load_and_cache(key_cache: str, environ: Mapping[str, str]) -> str:
    """`bws_env.load` of the two public names under the CALLER'S environment (its token, never this process's), then the cache rewritten the way `cache-to` writes it: allowlist first, whole or not at all, mode 0644. "" when the key is not in the store."""
    names = list(PUBLIC_KEY_CACHE_NAMES)
    refusal = bws_env.cache_refusal(names)
    if refusal:  # pragma: no cover - the two names are fixed and allowlisted
        for line in refusal:
            log.error(line)
        return ""
    try:
        resolved, missing, _rc = bws_env.load(names, env=dict(environ))
    except bws_env.RefusalError as exc:
        for line in exc.lines:
            print(line, file=sys.stderr)
        return ""
    if not missing:
        os.makedirs(os.path.dirname(key_cache), exist_ok=True)
        with open(key_cache, "w", encoding="utf-8") as handle:
            handle.write(
                bws_env.PUBLIC_KEY_CACHE_HEADER
                + "".join("%s=%s\n" % (name, resolved[name]) for name in names)
            )
        os.chmod(key_cache, stat.S_IRUSR | stat.S_IWUSR | stat.S_IRGRP | stat.S_IROTH)
    return resolved.get(ACCOUNT_KEY_NAME, "")


def resolve_renet_account_key(renet_dir: str, environ: Mapping[str, str]) -> str:
    """The production public key a renet build bakes, or a refusal (agent/plans/PLAN-production-key-only.md Design 1).

    In order: the shell environment; the public-key cache `./run.sh setup` writes (the key is public, and the cache keeps an offline build working); the secret store, read with `bws_env.load` under the caller's environment, which also rewrites the cache (whole or not at all, 0644, behind the `cache-to` allowlist); otherwise `LocalCommonError` naming `./run.sh setup`. A key is never invented and there is no keyless path: build.sh fails closed without one (Design 6).
    A cache without `bws_env.PUBLIC_KEY_CACHE_HEADER` is skipped as stale, so the secret store answers instead.
    """
    account_key = environ.get(ACCOUNT_KEY_NAME, "")
    if account_key:
        return account_key
    key_cache = os.path.join(renet_dir, "..", "account", ".cache", "public-keys.env")
    account_key = _cached_account_key(key_cache)
    if account_key:
        return account_key
    log.step("Reading %s from the secret store (no cached copy)..." % ACCOUNT_KEY_NAME)
    _flush()
    account_key = _load_and_cache(key_cache, environ)
    if account_key:
        return account_key
    for line in NO_ACCOUNT_KEY:
        log.error(line)
    raise LocalCommonError("no %s" % ACCOUNT_KEY_NAME, code=1)


def renet_key_refusal(renet_bin: str, account_key: str) -> str | None:
    """None when `renet_bin` bakes `account_key` and is not a retired-key or license-free build (`release.renet_key_gate`), else the reason. Only fingerprints are printed, never a key, and the gate's verdict line goes to stderr so a caller's stdout stays its own."""
    try:
        want = renet_key_gate.expected_fingerprint(account_key)
    except renet_key_gate.KeyGateError as exc:
        return str(exc)
    _flush()
    with contextlib.redirect_stdout(sys.stderr):
        passed = renet_key_gate.check_binary(renet_bin, want)
    return None if passed else "%s does not bake the account key %s" % (renet_bin, want)


def _stamped_bin(stamp: str) -> str:
    """The `bin=` fingerprint `ensure_renet_built` wrote beside its stamp key, "" when there is none."""
    lines = _subst(read_stamp_hash(stamp)).split("\n")
    return "\n".join(line[len("bin=") :] for line in lines if line.startswith("bin="))


def _renet_stamp_now(renet_dir: str, account_key: str, env: dict[str, str] | None) -> str:
    """The stamp of a renet that is built from the sources as they are now."""
    fingerprint = git_tree_fingerprint(renet_dir, ["."], env)
    source = _subst(fingerprint) if fingerprint is not None else ""
    if fingerprint is None or not source:
        computed = renet_source_hash(renet_dir)
        if computed is None:
            raise LocalCommonError("cd %s failed" % renet_dir, code=1)
        source = _subst(computed)
    return renet_stamp_key(source, renet_head(renet_dir), account_key)


def adopt_renet(built: str, env: dict[str, str] | None = None) -> bool:
    """Take a renet that this same commit was built into elsewhere, so that `ensure_renet_built` finds it current.

    For a CI job that has the artifact of the build job: without this, the first `./rdc.sh` there builds renet once more, silently and for over ten minutes (run 52838470152). The binary has to name renet's own HEAD as its revision and bake the account key; one that does neither is refused and nothing is written.
    """
    environ = os.environ if env is None else env
    renet_dir = os.path.join(local_root_dir(env), "private", "renet")
    account_key = resolve_renet_account_key(renet_dir, environ)
    refusal = renet_key_refusal(built, account_key) if os.path.isfile(built) else "is not a file"
    head = renet_head(renet_dir)
    if refusal is None and not head:
        refusal = "cannot be compared, renet names no commit of its own"
    if refusal is None:
        with open(built, "rb") as handle:
            if head.encode() not in handle.read():
                refusal = "was not built from renet %s" % head
    if refusal is not None:
        log.error("the renet at %s is not taken: %s" % (built, refusal))
        return False
    renet_bin = os.path.join(renet_dir, "bin", "renet")
    shutil.copy2(built, renet_bin)
    # An artifact arrives without the bit that makes it a program.
    os.chmod(renet_bin, os.stat(renet_bin).st_mode | stat.S_IXUSR)
    current = _renet_stamp_now(renet_dir, account_key, env)
    stamp = os.path.join(renet_dir, "bin", RENET_STAMP_NAME)
    write_stamp_hash(stamp, "%s\nbin=%s" % (current, renet_artifact_fp(renet_bin)))
    log.info("renet taken from %s" % built)
    return True


def ensure_renet_built(
    env: dict[str, str] | None = None,
    status: list[int] | None = None,
) -> bool:
    """`ensure_renet_built`, `.ci/lib/local-common.sh:759`: one licensed renet in `bin/`, keyed from `resolve_renet_account_key`, and checked by `release.renet_key_gate` after every build so a binary that does not bake that key is never handed on (agent/plans/PLAN-production-key-only.md Design 6).

    When build.sh fails the answer is False, and a caller that passes `status` gets build.sh's own exit status appended to it, so a CI wrapper can exit with that status rather than a flat 1 (review 6de769e7.2). A build the key gate refuses raises `LocalCommonError` and leaves no stamp, so the next run rebuilds.
    """
    environ = os.environ if env is None else env
    root = local_root_dir(env)
    renet_dir = os.path.join(root, "private", "renet")
    system = _uname("-s")
    exe = ".exe" if system.startswith(("MINGW", "MSYS", "CYGWIN")) else ""
    renet_bin = os.path.join(renet_dir, "bin", "renet" + exe)
    stamp = os.path.join(renet_dir, "bin", RENET_STAMP_NAME)

    # A tree mid-cherry-pick holds conflict markers and cannot compile, so the last good build serves until the operation ends (#fd1964b9). "Good" is the stamp's AND the key check's: a binary the key gate refused has no stamp, one changed since has another fingerprint, and a stamped one that no longer bakes today's account key is refused below (review 520056bf.1).
    paused = renet_mid_operation(renet_dir)
    if paused:
        if os.path.isfile(renet_bin) and _stamped_bin(stamp) == renet_artifact_fp(renet_bin):
            # The stamp proves the binary is the one built, not that it bakes TODAY's account key (review 520056bf.1).
            refusal = renet_key_refusal(renet_bin, resolve_renet_account_key(renet_dir, environ))
            if refusal:
                log.error(
                    "private/renet has %s, so it cannot be built, and the last renet at %s is not usable: %s. Finish or abort the operation in private/renet, then rerun."
                    % (paused, renet_bin, refusal)
                )
                raise LocalCommonError(
                    "renet is mid-operation and the last binary %s" % refusal, code=1
                )
            log.warn(
                "renet rebuild skipped: private/renet has %s; using the last good %s"
                % (paused, renet_bin)
            )
            return True
        log.error(
            "private/renet has %s, so it cannot be built, and there is no last good renet at %s to use instead. Finish or abort the operation in private/renet, then rerun."
            % (paused, renet_bin)
        )
        raise LocalCommonError("renet is mid-operation and no last good binary exists", code=1)

    check_go_installed()

    account_key = resolve_renet_account_key(renet_dir, environ)

    current = _renet_stamp_now(renet_dir, account_key, env)
    saved = _subst(read_stamp_hash(stamp)).split("\n")[0]
    saved_bin = _stamped_bin(stamp)

    if (
        os.path.isfile(renet_bin)
        and current
        and saved == current
        and saved_bin
        and saved_bin == renet_artifact_fp(renet_bin)
    ):
        log.debug("Renet binary is up-to-date (stamp matched)")
        return True

    if os.path.isfile(renet_bin):
        log.step("Renet sources changed, rebuilding...")
    else:
        log.step("Building renet (first time, requires Docker for asset extraction)...")

    # The resolved key reaches build.sh through its environment: build.sh reads ACCOUNT_ED25519_PUBLIC_KEY from there only (agent/plans/PLAN-production-key-only.md K4).
    build_env = {**environ, ACCOUNT_KEY_NAME: account_key}
    rc = _run(["./build.sh", "dev"], cwd=renet_dir, env=build_env)
    if rc != 0:
        log.error("renet build failed (see the output above)")
        if status is not None:
            status.append(rc)
        return False
    if not os.path.isfile(renet_bin):
        log.error("Renet build failed: binary not found at %s" % renet_bin)
        raise LocalCommonError("no renet binary", code=1)

    refusal = renet_key_refusal(renet_bin, account_key)
    if refusal is not None:
        log.error("renet key gate refused the build: %s" % refusal)
        # The refused build overwrote bin/renet, so a stamp left from an earlier good build no longer describes it: drop it, so the docstring's "leaves no stamp" is the code, not just the fingerprint check that would also catch it.
        with contextlib.suppress(OSError):
            os.unlink(stamp)
        log.error(
            "A renet that does not bake the account key is never provisioned; rebuild after ./run.sh setup refreshes the key."
        )
        raise LocalCommonError("renet key gate refused", code=1)

    write_stamp_hash(stamp, "%s\nbin=%s" % (current, renet_artifact_fp(renet_bin)))
    log.info("Renet built successfully")
    return True


# --------------------------------------------------------------------------- the gate lane ---------------------------------------------------------------------------
#
# The twin's three `gate_lane_*` functions source `.ci/lib/devbox.sh` on demand and call its functions; here they call `core.devbox.Devbox`, the port of that file, so the devbox half of the answer is the same differentially proved code either way. All three log through the Devbox's own `log`, because that is `common.sh`'s colour rule (decided once from the stderr tty and `NO_COLOR`), which is the rule the twin's `log_*` use.


def _devbox():
    """One `Devbox` per top-level call, over this process's environment and binary streams."""
    _flush()
    return devbox, devbox.Devbox()


def gate_lane_decide() -> str:
    """`gate_lane_decide`, `.ci/lib/local-common.sh:904`: `host` or `devbox`, printed WITHOUT a newline by the twin.

    Four rules in order: inside the container is always `host`; `REDIACC_LANE` wins when it is `host` or `devbox`; the sticky `gate_lane=` in `.devbox-state`; otherwise `devbox` exactly when its container is running. The state read and the running probe both discard stderr and run as CONDITIONS, so neither can end the process.
    """
    if os.environ.get("REDIACC_IN_DEVBOX"):
        return "host"
    lane = os.environ.get("REDIACC_LANE", "")
    if lane in ("host", "devbox"):
        return lane
    module, box = _devbox()
    status, sticky = box.sub(box.state_get, "gate_lane", err=module.NULL)
    if status == 0 and sticky:
        return sticky
    with box.redirected(err=module.NULL):
        running = box.cond(box.container_running)
    return "devbox" if running == 0 else "host"


def gate_lane_should_route() -> int:
    """`gate_lane_should_route`, `.ci/lib/local-common.sh:950`. 0 route, 1 stay on the host, 2 refuse: the devbox is unusable."""
    if gate_lane_decide() != "devbox":
        return 1
    module, box = _devbox()
    with box.redirected(err=module.NULL):
        running = box.cond(box.container_running)
    if running != 0:
        box.log("warn", "gate lane is 'devbox' but no container is running; staying on the host")
        box.log("info", "Start it with ./run.sh devbox up, or pin the lane with REDIACC_LANE=host")
        return 1
    # `devbox_mount_ok && devbox_identity_ok || { ...; return 2; }`: both run as conditions, and the second only when the first passed.
    if box.cond(box.mount_ok) != 0 or box.cond(box.identity_ok) != 0:
        box.log(
            "error", "refusing to route gates into an unusable devbox (see ./run.sh devbox doctor)"
        )
        return 2
    return 0


def gate_lane_run(args: list[str]) -> int:
    """`gate_lane_run`, `.ci/lib/local-common.sh:975`: the routed command's own status, nothing layered on it.

    `devbox_exec "./run.sh $*"` passes ONE argument, the words joined by single spaces, so the devbox side sees shell syntax rather than re-quoted argv: an argument carrying a space splits inside the container. Reproduced.
    """
    _, box = _devbox()
    box.log("info", "lane: devbox (matches CI; REDIACC_LANE=host to opt out)")
    return box.invoke("devbox_exec", ["./run.sh %s" % " ".join(args)])


# --------------------------------------------------------------------------- argv ---------------------------------------------------------------------------

USAGE = """rediacc_ci.core.local_common -- .ci/lib/local-common.sh, every function

  tree-hash <root> <path>...         compute_tree_hash
  full-hash <root> <path>...         compute_hash_for_package_dirs (no git fast path)
  git-fp <root> <path>...            _git_tree_fingerprint
  read-stamp <file>                  read_stamp_hash
  write-stamp <file> <value>         write_stamp_hash
  version-gte <a> <b>                _version_gte (exit 0 when a >= b)
  has-npm-script <name>              has_npm_script
  cpu-features-gypi <node_modules>   ensure_cpu_features_gypi
  deps-hash                          _deps_hash
  deps-are-current                   deps_are_current (exit 0 when ensure_deps would do nothing)
  ensure-deps                        ensure_deps
  ensure-packages-built              ensure_packages_built
  ensure-cli-built                   ensure_cli_built
  prompt-continue [message]          prompt_continue (exit 0 on y/Y)
  open-browser <url>                 open_browser
  run-npm-script <name> [desc]       run_npm_script
  check-node-version [min]           check_node_version
  check-go-installed                 check_go_installed
  ensure-go-installed                ensure_go_installed
  ensure-host-tools                  ensure_host_tools
  reexec-docker-group [args...]      reexec_with_docker_group (reads SCRIPT_ENTRYPOINT)
  reset-docker-memo                  _reset_docker_memo, then the memo a child would inherit
  ensure-docker-installed            ensure_docker_installed
  ensure-docker-group                _ensure_docker_group
  renet-source-hash <dir>            _renet_source_hash
  renet-artifact-fp <path>           _renet_artifact_fp
  ensure-renet-built                 ensure_renet_built
  adopt-renet <binary>               adopt_renet (a CI job that has the build job's artifact)
  prepare-cli                        node floor, deps, packages, CLI bundle, renet (rdc.sh)
  prepare-node-deps-packages         node floor, deps, packages (rdc.sh --native)
  lane-decide                        gate_lane_decide
  lane-should-route                  gate_lane_should_route (0 route, 1 host, 2 refuse)
  lane-run <args...>                 gate_lane_run

Each verb is the twin's function of the same name: its streams, its files and
its exit status, an errexit death included."""

# verb -> (callable taking the argument list, returning the exit status)
_BOOL_VERBS = {
    "cpu-features-gypi": lambda rest: ensure_cpu_features_gypi(rest[0]),
    "deps-are-current": lambda _rest: deps_are_current(),
    "ensure-deps": lambda _rest: ensure_deps(),
    "ensure-packages-built": lambda _rest: ensure_packages_built(),
    "ensure-cli-built": lambda _rest: ensure_cli_built(),
    "prompt-continue": lambda rest: prompt_continue(rest[0] if rest else "Continue?"),
    "check-node-version": lambda rest: check_node_version(
        rest[0] if rest and rest[0] else "18.0.0"
    ),
    "ensure-go-installed": lambda _rest: ensure_go_installed(),
    "ensure-host-tools": lambda _rest: ensure_host_tools(),
    "reexec-docker-group": reexec_with_docker_group,
    "ensure-docker-installed": lambda _rest: ensure_docker_installed(),
    "ensure-docker-group": lambda _rest: ensure_docker_group(),
    "ensure-renet-built": lambda _rest: ensure_renet_built(),
    "adopt-renet": lambda rest: adopt_renet(rest[0] if rest else ""),
    "prepare-cli": lambda rest: prepare_cli(argv=rest),
    "prepare-node-deps-packages": lambda _rest: prepare_node_deps_packages(),
}


def _dispatch_actions(verb: str, rest: list[str]) -> int | None:
    """The machine-mutating verbs. None when `verb` is not one of them."""
    if verb in _BOOL_VERBS:
        return 0 if _BOOL_VERBS[verb](rest) else 1
    if verb == "open-browser" and rest:
        open_browser(rest[0])
        return 0
    if verb == "run-npm-script" and rest:
        run_npm_script(rest[0], rest[1] if len(rest) > 1 and rest[1] else None)
        return 0
    if verb == "check-go-installed":
        check_go_installed()
        return 0
    if verb == "deps-hash":
        sys.stdout.write(deps_hash() + "\n")
        return 0
    if verb == "reset-docker-memo":
        reset_docker_memo()
        memo = os.environ.get("_DEVBOX_DOCKER")
        sys.stdout.write("_DEVBOX_DOCKER unset\n" if memo is None else "_DEVBOX_DOCKER=%s\n" % memo)
        return 0
    if verb == "lane-decide":
        sys.stdout.write(gate_lane_decide())
        return 0
    if verb == "lane-should-route":
        return gate_lane_should_route()
    if verb == "lane-run":
        return gate_lane_run(rest)
    if verb == "renet-source-hash" and rest:
        digest = renet_source_hash(rest[0])
        if digest is None:
            return 1
        sys.stdout.write(digest)
        return 0
    if verb == "renet-artifact-fp" and rest:
        fingerprint = renet_artifact_fp(rest[0])
        if fingerprint:
            sys.stdout.write(fingerprint + "\n")
        return 0
    return None


def main(argv: list[str]) -> int:
    """The verbs whose whole answer is stdout plus an exit code."""
    if not argv:
        print(USAGE)
        return 2
    if argv[0] in ("-h", "--help"):
        print(USAGE)
        return 0
    verb, rest = argv[0], argv[1:]
    try:
        if verb == "tree-hash" and rest:
            outcome = compute_tree_hash(rest[0], rest[1:])
        elif verb == "full-hash" and rest:
            outcome = compute_hash_for_package_dirs(rest[0], rest[1:])
        elif verb == "git-fp" and rest:
            fingerprint = git_tree_fingerprint(rest[0], rest[1:])
            if fingerprint is None:
                return 1
            outcome = Outcome(fingerprint, 0)
        elif verb == "read-stamp" and len(rest) == 1:
            outcome = Outcome(read_stamp_hash(rest[0]), 0)
        elif verb == "write-stamp" and len(rest) == 2:
            write_stamp_hash(rest[0], rest[1])
            outcome = Outcome("", 0)
        elif verb == "version-gte" and len(rest) == 2:
            return 0 if version_gte(rest[0], rest[1]) else 1
        elif verb == "has-npm-script" and len(rest) == 1:
            return 0 if has_npm_script(rest[0]) else 1
        elif (status := _dispatch_actions(verb, rest)) is not None:
            return status
        else:
            log.error("Unknown local-common command: %s" % verb)
            return 2
    except LocalCommonError as exc:
        return exc.code
    sys.stdout.write(outcome.out)
    return outcome.code


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main(sys.argv[1:]))
