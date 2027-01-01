#!/usr/bin/env python3
"""Port of `.ci/scripts/setup/build-packages.sh`.

Thirty-five lines: wipe the TypeScript build cache, run `npm run build:packages`, then look at whether `packages/shared/dist` came back. The whole file is four steps and one of them does not do what its name suggests, which is the reason this docstring is longer than the script.

-----------------------------------------------------------------------------
WHY THE CACHE IS WIPED FIRST, IN THE TWIN'S OWN WORDS
-----------------------------------------------------------------------------
`build-packages.sh:15-17`: "Clean stale TypeScript build cache to prevent module resolution issues. This is necessary because tsbuildinfo files can cause incremental builds to skip emitting files when paths change or when switching between branches."

That is the entire justification for a `rm -rf` in a setup script, and it is load-bearing: `tsc --build` decides what to emit by comparing timestamps recorded in `*.tsbuildinfo`, so after a branch switch that moves a path it can conclude everything is up to date and emit nothing. The build then "succeeds" and `dist/` holds the previous branch's output. Deleting `dist` AND the
tsbuildinfo files together is what makes the following build unconditional.

-----------------------------------------------------------------------------
THE ATOMIC SWAP (a deliberate departure from the twin, 2026-11-11)
-----------------------------------------------------------------------------
The twin deletes `packages/shared/dist` and then builds, so a reader (a vitest run importing `@rediacc/shared`) between the two steps finds no dist. This port builds the shared package into `packages/shared/dist.build-<pid>` (`--outDir` and `--tsBuildInfoFile` point into it, so the tsbuildinfo travels with the output) and swaps it over `dist` with `renameat2(RENAME_EXCHANGE)`, or a rename aside where the exchange is unavailable. A failed build leaves the old `dist` untouched and the staging directory is always removed. `packages/provisioning` is built afterwards, as the second half of `build:packages`; its `tsc` rewrites its own `dist` in place and no reader depends on it mid-build, so it is not staged. Goldens were re-recorded with `--source port`.

-----------------------------------------------------------------------------
THE VERIFICATION IS A WARNING, NOT A CHECK. REPRODUCED, AND REPORTED
-----------------------------------------------------------------------------
`build-packages.sh:29-35` loops over a one-element list of expected outputs and, when the directory is absent, prints

    ⚠ Package directory packages/shared/dist not found (may be expected)

and carries on to exit 0. Put that next to the `rm -rf` eleven lines above it and the shape is complete: the script DELETES `packages/shared/dist`, runs a build, finds the directory gone, calls that "may be expected", and reports success. A build that silently emitted nothing -- which is exactly the failure the tsbuildinfo wipe exists to prevent -- exits 0 here with a warning
nobody greps for. The one anti-vacuity opportunity in the file is spent on a `log_warn`.

Reproduced byte for byte, including the parenthetical. Fixing a twin is a cutover-box decision and a port that quietly hardened this would stop being evidence about the original.

TWO SMALLER FACTS, ALSO REPRODUCED:

  1. `PACKAGES=("packages/shared/dist")` is an array with ONE element and a loop
     around it. The loop is a promise of more entries that never arrived, so
     "verified" means one directory exists, and the count is not printed.

  2. `log_debug` (common.sh:51-55) prints only when `DEBUG` is exactly the string
     `true`. So on every normal run the line `Cleaning TypeScript build cache...`
     is INVISIBLE, and the `rm -rf` above happens with no output at all. A
     developer watching this script sees `Building shared packages...` and then
     npm; the deletion is silent. `DEBUG=1` is not enough -- `DEBUG=true` is the
     literal the twin tests, and `rediacc_ci.log` matches it.

-----------------------------------------------------------------------------
THE GLOB, WHICH IS THE ONE PLACE A TRANSCRIPTION COULD GO WRONG
-----------------------------------------------------------------------------
`rm -rf packages/shared/dist packages/shared/*.tsbuildinfo` is expanded by bash before `rm` ever runs, and bash has no `nullglob` here, so:

  * With matches, `rm` receives the expanded, sorted list.
  * With NO matches, `rm` receives the pattern LITERALLY -- `packages/shared/
    *.tsbuildinfo` as one argument -- and `-f` swallows the resulting "No such
    file or directory". Nothing is printed and the exit code stays 0.
  * A leading dot is not matched by `*` in either bash or `glob`, so a file
    literally named `.tsbuildinfo` survives both implementations.

This port globs in Python and removes what it finds, which reproduces all three cases: the empty match removes nothing, exactly as `rm -f` on a nonexistent literal removes nothing.

`rm -rf` ALSO REMOVES A NON-DIRECTORY. If `packages/shared/dist` is a regular file or a symlink, `rm -rf` deletes it without complaint; `shutil.rmtree` would raise `NotADirectoryError`. `remove_path` below branches on that, because "dist is a stale symlink into another worktree" is a real state in a repo that uses git worktrees and a port that crashed on it would be worse than the
twin.

STREAMS ARE INHERITED FOR npm, NEVER CAPTURED. `npm run build:packages` is a `tsc` build that prints its diagnostics as it goes; capturing them would hold every line until the build finished and lose them entirely if it hung.
"""

from __future__ import annotations

import ctypes
import errno
import glob
import os
import pathlib
import shutil
import subprocess
import sys

from rediacc_ci import log
from rediacc_ci.core import common

# The two arguments of the `rm -rf` (build-packages.sh:19), in the twin's order. The second is a PATTERN and is glob-expanded; the first is a literal path.
DIST_DIR = "packages/shared/dist"
TSBUILDINFO_GLOB = "packages/shared/*.tsbuildinfo"

# The shared package is built into `dist.build-<pid>` next to `dist` and swapped in, so a reader never finds `dist` missing (see `swap_into_place`). The two workspace builds are what the `build:packages` script in package.json chains, split so the first can be given an `--outDir`.
SHARED_WORKSPACE = "@rediacc/shared"
DEPENDENT_WORKSPACES = ("@rediacc/provisioning",)
STAGE_PREFIX = DIST_DIR + ".build-"
TSBUILDINFO_NAME = "tsconfig.tsbuildinfo"
RENAME_EXCHANGE = 2  # linux/fs.h

# `PACKAGES=("packages/shared/dist")` (build-packages.sh:30). A tuple of one,
# kept as a sequence because the twin kept it as an array: the loop below is the twin's loop, and collapsing it to a single `if` would hide that the script was written to check more than one thing and never did.
EXPECTED_OUTPUTS = (DIST_DIR,)


def remove_path(path: str) -> None:
    """`rm -rf <path>` for one already-expanded argument.

    Three cases, matching `rm -rf` and not `shutil.rmtree`:

      * A directory (or a symlink TO a directory named with a trailing slash --
        not a case this script produces) is removed recursively.
      * Anything else that exists, including a regular file and a dangling
        symlink, is unlinked. `rm -rf` does not care what it is.
      * A path that does not exist is a silent no-op, which is what `-f` buys.

    `os.path.islink` is tested BEFORE `os.path.isdir`, because `isdir` follows symlinks: a symlink pointing at a directory would otherwise be handed to `rmtree`, which refuses it with `NotADirectoryError` on some platforms and, worse, could be read as an instruction to delete the TARGET. `rm -rf` on a symlink removes the link and never touches what it points at.
    """
    if os.path.islink(path) or os.path.isfile(path):
        os.unlink(path)
        return
    if os.path.isdir(path):
        shutil.rmtree(path)


def _exchange(a: str, b: str) -> bool:
    """`renameat2(a, b, RENAME_EXCHANGE)`: swap two paths of any type in one atomic step. False where the call is unavailable (not Linux, an old libc, a filesystem that lacks it)."""
    if not sys.platform.startswith("linux"):
        return False
    try:
        fn = ctypes.CDLL(None, use_errno=True).renameat2
    except (AttributeError, OSError):
        return False
    at_fdcwd = -100
    rc = fn(at_fdcwd, os.fsencode(a), at_fdcwd, os.fsencode(b), RENAME_EXCHANGE)
    if rc == 0:
        return True
    err = ctypes.get_errno()
    if err in (errno.ENOSYS, errno.EINVAL, errno.ENOTSUP):
        return False
    raise OSError(err, os.strerror(err), a)


def swap_into_place(staged: str, target: str) -> None:
    """Make `staged` the content of `target` with no instant at which `target` is missing, then remove what `target` held.

    * `target` absent: one `os.rename`, which is atomic.
    * Otherwise `RENAME_EXCHANGE` swaps the two paths in one step; the old copy is then at `staged` and is removed.
    * Without the exchange, a directory `target` is renamed aside and `staged` renamed into its place. That leaves the gap of two syscalls (microseconds), the least a platform without an atomic exchange allows; a non-directory `target` (a stale file or link) is unlinked first, since a directory cannot be renamed over it.
    """
    if not os.path.lexists(target):
        os.rename(staged, target)
        return
    if _exchange(staged, target):
        remove_path(staged)
        return
    if os.path.islink(target) or not os.path.isdir(target):
        os.unlink(target)
        os.rename(staged, target)
        return
    aside = "%s.old-%d" % (target, os.getpid())
    os.rename(target, aside)
    os.rename(staged, target)
    remove_path(aside)


def _pid_alive(pid: int) -> bool:
    if pid <= 0:
        return False  # kill(0, 0) signals our own group and would read as alive
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def remove_dead_stages(root: pathlib.Path | None = None) -> None:
    """Remove `dist.build-<pid>` directories a killed build left behind, never one whose process is still running."""
    base = pathlib.Path.cwd() if root is None else pathlib.Path(root)
    for path in glob.glob(str(base / STAGE_PREFIX) + "*"):
        suffix = path.rsplit("-", 1)[-1]
        if suffix.isdigit() and not _pid_alive(int(suffix)):
            remove_path(path)
    # A process killed between the two renames of the no-exchange swap leaves `dist` missing and the old copy at `dist.old-<pid>`: restore it when `dist` is absent, otherwise it is only debris.
    for path in glob.glob(str(base / DIST_DIR) + ".old-*"):
        suffix = path.rsplit("-", 1)[-1]
        if suffix.isdigit() and not _pid_alive(int(suffix)):
            if not os.path.lexists(base / DIST_DIR):
                os.rename(path, base / DIST_DIR)
            else:
                remove_path(path)


def clean_targets(root: pathlib.Path | None = None) -> list[str]:
    """Every path the twin's `rm -rf` would actually act on, in its order.

    A PURE FUNCTION, separate from the removal, so the differential can assert WHICH paths a run would delete without deleting anything -- and so the glob semantics above are testable rather than described. Relative paths, because the twin's are relative to the repo root it has just `cd`ed into.

    The literal `dist` path is always first and is returned even when it does not exist: `rm -rf` is handed it unconditionally, and a caller counting targets should see the same list bash built, not the subset that happened to be present.
    """
    base = pathlib.Path.cwd() if root is None else pathlib.Path(root)
    matches = sorted(glob.glob(str(base / TSBUILDINFO_GLOB)))
    return [DIST_DIR, *[os.path.relpath(m, base) for m in matches]]


def build_into(stage: str) -> bool:
    """Build the shared package into `stage`, swap it over `dist` when the build succeeded, then build the dependents. A failed shared build removes nothing: `dist` stays as it was. A failed dependent build comes after the swap step: when the shared build emitted output `dist` already holds it, and when it emitted nothing `dist` still holds the old output; either way the dependent is named in the error. A shared build that emitted nothing warns and leaves `dist` alone (pinned by the twin golden)."""
    # A fresh `stage` makes the build unconditional, which is what the tsbuildinfo wipe exists for; the build info lives in it and travels with the swap.
    out = os.path.abspath(stage)
    shared = [
        "npm", "run", "build", "-w", SHARED_WORKSPACE, "--",
        "--outDir", out, "--tsBuildInfoFile", os.path.join(out, TSBUILDINFO_NAME),
    ]  # fmt: skip
    if subprocess.run(common.launchable(shared), check=False).returncode != 0:
        return False
    swapped = os.path.isdir(stage)
    if swapped:
        swap_into_place(stage, DIST_DIR)
    else:
        log.warn("Shared build emitted nothing; keeping the existing %s" % DIST_DIR)
    for workspace in DEPENDENT_WORKSPACES:
        argv = ["npm", "run", "build", "-w", workspace]
        if subprocess.run(common.launchable(argv), check=False).returncode != 0:
            log.error(
                "Failed to build %s (%s)"
                % (
                    workspace,
                    "the shared package was already rebuilt and swapped"
                    if swapped
                    else "the shared build emitted nothing, so dist is the old output",
                )
            )
            return False
    return True


def main(argv: list[str]) -> int:
    # THE TWIN PARSES NOTHING. `build-packages.sh` has no `parse_args` call and no `case` loop; its usage line reads `build-packages.sh` with no options. Every argument is therefore ignored, including `--help`, and that is reproduced rather than improved: an argparse here would exit 2 on `--help` where the twin builds the packages.
    del argv

    os.chdir(common.repo_root())

    log.step("Building shared packages...")

    # Silent unless DEBUG=true. Fact 2 above.
    log.debug("Cleaning TypeScript build cache...")
    remove_dead_stages()
    # `dist` is NOT removed: it is rebuilt beside itself and swapped. The other targets are `*.tsbuildinfo` files no reader opens, so they go as before.
    for target in clean_targets():
        if target != DIST_DIR:
            remove_path(target)

    stage = "%s%d" % (STAGE_PREFIX, os.getpid())
    remove_path(stage)
    try:
        built = build_into(stage)
    finally:
        remove_path(stage)
    if not built:
        log.error("Failed to build shared packages")
        return 1
    log.info("Shared packages built successfully")

    for pkg in EXPECTED_OUTPUTS:
        if os.path.isdir(pkg):
            log.info("Verified: %s exists" % pkg)
        else:
            # A WARNING, AND THEN EXIT 0. See the second section of the module docstring; this is the line that lets a no-op build pass.
            log.warn("Package directory %s not found (may be expected)" % pkg)

    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
