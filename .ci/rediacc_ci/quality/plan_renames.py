"""Every former path of a plan file, read from one walk over the history of the plan folders.

`git log --follow -- <plan>` answers the same question one file at a time, and each of those walks looks for the file's source among the 20,000 files of the commit that created it. check:ci-plan-implementation asked it for 228 plans (438 s of process time, 2026-12-24) and check:ci-plan-record for every compacted record, in a lane that clones without blobs and so fetches what the search opens. One `git log --find-copies-harder` limited to the folders a plan can live in gives the same names: 228 of 228 plans agreed with `--follow` on 1121-1, in 12 s.
"""

from __future__ import annotations

import functools

from rediacc_ci.dev import git_bounded

#: The walk takes 12 s here; a clone without blobs fetches what the copy search opens.
WALK_TIMEOUT_S = 600.0

#: Where a plan file lives or has lived: the plan folders, the flat `agent/PLAN-*.md` layout of before 2026-09, and the archive. A former path outside them is not found, and no plan ledger names one.
PLAN_HOMES = ("agent/plans", ":(glob)agent/*.md", "agent/archive")


class RenamesUnreadableError(RuntimeError):
    """git could not walk the history. The caller ends its run: an empty answer would read as "this plan never moved"."""


def _git(root, *args):
    return git_bounded.run(
        ["git", "-C", str(root), *args], timeout=WALK_TIMEOUT_S, capture_output=True, text=True
    )


@functools.cache
def _created(root: str, head: str) -> dict[str, list[tuple[int, str]]]:
    """{path: [(position, source)]} for every commit up to `head` that created `path`, newest first; `source` is the path it was renamed or copied from, "" when it was written new."""
    args = (
        "log",
        "--find-renames",
        "--find-copies-harder",
        "--diff-filter=ACR",
        "--name-status",
        "-z",
        "--format=%x01",
        head,
        "--",
        *PLAN_HOMES,
    )
    # Three tries: in a blob:none clone the walk fetches what the folders' prefetch did not bring, and a fetch that fails once is retried rather than judged.
    for _ in range(3):
        r = _git(root, *args)
        if r.returncode == 0:
            break
    if r.returncode != 0:
        raise RenamesUnreadableError(
            "`git log --find-copies-harder` over the plan folders exited %d: %s"
            % (r.returncode, r.stderr.strip() or "(no stderr)")
        )
    out: dict[str, list[tuple[int, str]]] = {}
    for position, block in enumerate(r.stdout.split("\x01")):
        fields = [f for f in block.replace("\n", "").split("\0") if f]
        i = 0
        while i < len(fields):
            if fields[i][0] in "RC":
                source, path = fields[i + 1], fields[i + 2]
                i += 3
            else:
                source, path = "", fields[i + 1]
                i += 2
            out.setdefault(path, []).append((position, source))
    return out


def former_names(root, rel) -> tuple[str, ...]:
    """Every path `rel` has had before, sorted, `rel` itself excluded. Raises RenamesUnreadableError when git cannot say."""
    head = _git(root, "rev-parse", "--verify", "HEAD")
    if head.returncode != 0:
        raise RenamesUnreadableError(
            "`git rev-parse HEAD` exited %d: %s"
            % (head.returncode, head.stderr.strip() or "(no stderr)")
        )
    created = _created(str(root), head.stdout.strip())
    names: set[str] = set()
    path, after = rel, -1
    while True:
        step = next(((p, s) for p, s in created.get(path, ()) if p > after), None)
        if step is None or not step[1]:
            return tuple(sorted(names - {rel}))
        after, path = step
        names.add(path)
