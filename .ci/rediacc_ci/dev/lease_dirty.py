"""Waive a finished lease's dirty path whose content the live branch already holds (working-tree design section 1).

WHY. gc keeps a lease tree with any uncommitted path (rule 3 of `worktree_lease`), and plan writers that left their file uncommitted kept four trees on 2026-12-04 (145, 244, 250, 251). In 244 and 249 every dirty path was byte-identical to the main checkout's file: the work had landed through another commit, so the tree held nothing a removal could lose, yet only a hand removal freed it.

WHAT. `unwaived(tree, rows, tip)` returns the `git status --porcelain=v2` rows of `tree` (the spelling `worktree_lease._dirty_rows` reads) that still keep it. A row is waived only when every state it differs from HEAD in is one the live tip holds: a `(mode, blob)` equal to the one `tip` holds at that path, and an absent path that `tip` lacks too, so a type change or a mode change the tip does not hold keeps the row. A state equal only to an older version of the path keeps the row as well: restoring an older version is an edit the tip lacks, and gc removing the tree or a land going ahead without it loses that edit (#0231fb7f; `worktree refresh d778be9d-1148` lost one that way on 2026-12-08). `history=True` widens the known states to the path's literal history below `tip` (`git log --raw -- :(literal)<path>`); gc, `leases`, the land's refusal and refresh all read with the default. The index and the worktree are judged apart, so content staged nowhere else keeps the row. A rename, an unmerged row, a submodule row, a quoted path, a skip-worktree or assume-unchanged `flag` row, anything that is neither a file nor a symlink, and every row when `tip` is empty or unresolvable or git cannot say what `tip` holds at the path, are kept. The module decides nothing about whether the lease is finished: its caller judges rule 3 only for a lease the liveness rules already let go.
"""

from __future__ import annotations

import os
import pathlib
import stat

from rediacc_ci.dev import git_bounded

ZERO = "0" * 40


def _git(tree, *args, data=None):
    """stdout with the trailing newline stripped, or None on any failure, a git stopped at its bound included."""
    try:
        done = git_bounded.run(
            ["git", "-C", str(tree), "-c", "core.quotePath=false", *args],
            input=data,
            capture_output=True,
        )
    except OSError:
        return None
    if done.returncode != 0:
        return None
    return done.stdout.decode("utf-8", "surrogateescape").rstrip("\n")


def _worktree_state(tree, rel):
    """The `(mode, blob)` `git add` would store for `rel`, or None when it is neither a file nor a symlink, or git cannot say."""
    path = pathlib.Path(tree) / rel
    if path.is_symlink():
        blob = _git(
            tree, "hash-object", "--no-filters", "--stdin", data=os.fsencode(os.readlink(path))
        )
        return None if blob is None else ("120000", blob)
    if path.is_file():
        blob = _git(tree, "hash-object", "--path=%s" % rel, "--", rel)
        mode = "100755" if path.stat().st_mode & stat.S_IXUSR else "100644"
        return None if blob is None else (mode, blob)
    return None


class _Known:
    """What the live branch holds at one path: the tip's `(mode, blob)` (None when the tip lacks the path) and every `(mode, blob)` of the path's history. `unknown` is set when git cannot say what the tip holds there, and then no state is known."""

    def __init__(self, tree, tip, rel):
        self._tree, self._tip, self._rel = tree, tip, rel
        self._history = None
        self.unknown = False
        self.at_tip = None
        # `cat-file --batch-check` answers "missing" for an absent path with rc 0, so a failed read stays distinct from an absence.
        out = _git(
            tree,
            "cat-file",
            "--batch-check=%(objectname) %(objectmode)",
            data=os.fsencode("%s:%s\n" % (tip, rel)),
        )
        fields = (out or "").split(" ")
        if out is not None and out.endswith(" missing"):
            return
        if out is None or len(fields) != 2 or not all(fields):
            self.unknown = True
            return
        self.at_tip = (fields[1], fields[0])

    def history(self):
        if self._history is None:
            # `:(literal)`: a `*`, `?` or `[` in the path names itself, never a pattern over other paths.
            text = _git(
                self._tree,
                "log",
                "--raw",
                "--no-abbrev",
                "--no-renames",
                "--format=",
                self._tip,
                "--",
                ":(literal)%s" % self._rel,
            )
            found: set[tuple[str, str]] = set()
            for line in (text or "").splitlines():
                fields = line.split("\t", 1)[0].split()
                if len(fields) >= 4:
                    modes = (fields[0].lstrip(":"), fields[1])
                    found.update(
                        (mode, sha)
                        for mode, sha in zip(modes, fields[2:4], strict=True)
                        if sha != ZERO
                    )
            self._history = found
        return self._history

    def holds(self, state, history=False):
        """True when `state` (`(mode, blob)`, or None: the path is absent) is one the live branch knows: the tip's, or with `history` one of the path's history below it."""
        if self.unknown:
            return False
        if state is None:
            return self.at_tip is None
        return state == self.at_tip or (history and state in self.history())


def _states(tree, row):
    """`(path, [state, ...])` for a row this module may judge, each state a `(mode, blob)` or None for absent; None for a row that always keeps the tree."""
    if row.startswith("? "):
        rel = row[2:]
        if rel.startswith('"'):
            return None
        state = _worktree_state(tree, rel)
        return None if state is None else (rel, [state])
    fields = row.split(" ", 8)
    if len(fields) != 9 or fields[0] != "1" or fields[2] != "N...":
        return None
    xy, index_mode, index_blob, rel = fields[1], fields[4], fields[7], fields[8]
    if rel.startswith('"') or len(xy) != 2:
        return None
    staged, unstaged = xy
    states = []
    if staged != ".":
        states.append(None if staged == "D" else (index_mode, index_blob))
    if unstaged == "D":
        states.append(None)
    elif unstaged != ".":
        state = _worktree_state(tree, rel)
        if state is None:
            return None
        states.append(state)
    return rel, states


def waived(tree, row, tip, history=False):
    """True when every state of `row` is one the live tip holds at its path. A state equal only to an older version of the path is no content the tip carries, and dropping it loses the edit, so it keeps the row unless `history` is True, which also counts the path's history below `tip`."""
    # A tip git cannot resolve would read every path as absent there.
    if not tip or _git(tree, "rev-parse", "--verify", "-q", "%s^{commit}" % tip) is None:
        return False
    judged = _states(tree, row)
    if judged is None:
        return False
    rel, states = judged
    if not states:
        return False
    known = _Known(tree, tip, rel)
    return all(known.holds(state, history) for state in states)


HOOK_RECORD_PREFIXES = ("agent/reviews/", "agent/ledgers/")


def hook_record(row):
    """True for an untracked row under `agent/reviews/` or `agent/ledgers/`. A lease never commits `agent/**`, so such a file is a byproduct of the lease's own commit hooks that the main checkout owns; being untracked it survives a rebase untouched, and a refresh leaves it in place."""
    return row.startswith("? ") and row[2:].startswith(HOOK_RECORD_PREFIXES)


def unwaived(tree, rows, tip, history=False):
    """The rows of `rows` that still keep `tree`, in their order (`history` as in `waived`)."""
    return [row for row in rows if not waived(tree, row, tip, history)]
