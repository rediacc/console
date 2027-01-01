"""A sha a rebase rewrote, mapped to the commit that replaced it on this branch.

ONE COPY FOR EVERY LEDGER THAT RECORDS A HEAD. Every repository here merges by rebase, so a ledger row's recorded `head` stops resolving in CI's fresh clone once the branch is rebased or scrubbed. Two gates judge such rows: `check_plan_implementation` (investigation rows, P-A3/P-A4) and `check_plan_live_proof` (live receipts, LP5, through `proof.live_tier.validate_row`), plus `ops.live_proof verify`. They all map through these functions, lifted here from check_plan_implementation so no gate carries a second copy.
"""

from __future__ import annotations

import importlib
import os
import re

from rediacc_ci.review import clean_ledger

REVIEW_HEADERS = ("Commit", "Parent", "Patch-Id")


def review_records(root):
    """[{commit, parent, patch}] from the header block of every per-commit review record under agent/reviews/, every branch directory included: a record written on another branch name still maps its sha. Headers only, the same first-lines read `wl_review.review_index` makes, plus every line of each directory's `clean.jsonl` ledger (read through `clean_ledger`)."""
    out: list[dict[str, str]] = []
    top = os.path.join(root, "agent", "reviews")
    if not os.path.isdir(top):
        return out
    sha40 = re.compile(r"^[0-9a-f]{40}$")
    for branch in sorted(os.listdir(top)):
        d = os.path.join(top, branch)
        if not os.path.isdir(d):
            continue
        for name in sorted(os.listdir(d)):
            if not name.endswith(".md") or not sha40.match(name[:-3]):
                continue
            got = {}
            try:
                with open(os.path.join(d, name), encoding="utf-8") as fh:
                    for _ in range(12):
                        key, sep, val = fh.readline().partition(": ")
                        if sep and key in REVIEW_HEADERS:
                            got[key] = val.strip()
            except OSError:
                continue
            if sha40.match(got.get("Patch-Id", "")):
                out.append(
                    {
                        "commit": got.get("Commit") or name[:-3],
                        "parent": got.get("Parent", ""),
                        "patch": got["Patch-Id"],
                    }
                )
        # A clean full-coverage verdict is a line of the branch's ledger, not a file (agent/plans/PLAN-clean-review-ledger.md).
        out.extend(
            {
                "commit": doc["sha"],
                "parent": str(doc.get("parent") or ""),
                "patch": doc["patch_id"],
            }
            for doc in clean_ledger.read(os.path.join(d, clean_ledger.NAME))
            if sha40.match(str(doc.get("patch_id") or ""))
        )
    return out


def make_successor_of(records, branch_pids, reachable_fn, parent_fn):
    """successor_of(sha) for a branch that was REBASED after its rows were written.

    WHY. Every repository here merges by rebase, so the `head` an investigation row recorded and the `commit:<sha>` pointers it cites are rewritten the moment the branch is rebased onto a moved `main`: the old shas stay reachable from nothing on the branch locally and do not exist at all in CI's clone. The ledger is append-only, so the rows cannot be re-pointed. The per-commit
    review records (`agent/reviews/<branch>/<sha40>.md`, written by `wl_review.py` at commit time and committed on the branch) are the surviving map: each one names its `Commit:`, its `Parent:` and its `Patch-Id:`, and the rebased commit carrying the same `git patch-id --stable` in `<base>..HEAD` is its successor -- the match `wl_review.uncovered` already makes.

    `records` is [{commit, parent, patch}], `branch_pids` {patch_id: sha} (anything with that `.get`, BranchPatchIds included) over `<base>..HEAD`, `reachable_fn(sha)` answers the FULL sha when `merge-base --is-ancestor <sha> HEAD` holds and "" otherwise, and `parent_fn(sha)` the full sha of `<sha>^`. The answer is the sha's own full spelling when it was never rewritten (reachable from HEAD), its successor when a record maps it, and None when it was rewritten and nothing maps it. A
    recorded head that is itself a commit with no record (a `chore(reviews)` commit is never reviewed) is mapped through a CHILD's record: a record whose `Parent:` is that head, whose successor's parent is then the head's successor.
    """

    def by_prefix(field, sha):
        if len(sha) < 7:
            return None
        hits = [r for r in records if str(r.get(field) or "").startswith(sha)]
        return hits[0] if len({r.get(field) for r in hits}) == 1 else None

    def successor_of(sha):
        sha = str(sha or "").strip().lower()
        if not sha:
            return None
        here = reachable_fn(sha)
        if here:
            return here
        own = by_prefix("commit", sha)
        mapped = branch_pids.get(own.get("patch")) if own is not None else None
        if mapped:
            return mapped
        child = by_prefix("parent", sha)
        mapped = branch_pids.get(child.get("patch")) if child is not None else None
        if mapped:
            return parent_fn(mapped) or None
        return None

    return successor_of


class BranchPatchIds:
    """`.get(patch_id)` -> the commit of the branch that carries it, or None, asking the cheapest source first.

    `listing` is the branch's non-merge commits, newest first. A commit the review records name (`records`, [{commit, parent, patch}]) answers from its record, which holds the `Patch-Id:` the reviewer computed when the commit was made. Only when no recorded commit carries the asked patch-id does `compute(shas)` hash the commits that have no record, once. The first commit in listing order is kept for a patch-id, recorded commits before computed ones.

    WHY. On a branch of 10,615 commits (2026-12-24) hashing every commit read 12 GB of diffs, and in CI's blob-less clone it fetched 67,000 blobs first, to map a handful of rewritten shas. A record already decides which patch-id a rewritten sha had, so reading the same field for the commit that replaced it trusts no new source.
    """

    def __init__(self, listing, records, compute):
        recorded = {r["commit"]: r["patch"] for r in records if r.get("commit") and r.get("patch")}
        self._recorded: dict[str, str] = {}
        self._unrecorded = []
        for sha in listing:
            if sha in recorded:
                self._recorded.setdefault(recorded[sha], sha)
            else:
                self._unrecorded.append(sha)
        self._compute = compute
        self._computed: dict[str, str] | None = None

    def get(self, patch):
        if not patch:
            return None
        if patch in self._recorded:
            return self._recorded[patch]
        if self._computed is None:
            self._computed = {}
            by_sha = self._compute(self._unrecorded) if self._unrecorded else {}
            for sha in self._unrecorded:
                pid = by_sha.get(sha)
                if pid:
                    self._computed.setdefault(pid, sha)
        return self._computed.get(patch)


def lazy_successor_of(root, base, planrec, facts=None):
    """The real `successor_of` for tick_findings, built on first use. A sha still reachable from HEAD costs one ancestry question; a rewritten one is looked up in the review records, and `git patch-id` runs only for the commits no record names (BranchPatchIds).

    THE PATCH-ID IS `wl_review.patch_ids` (the batched `wl_review.patch_id`), imported rather than restated, because the records' `Patch-Id:` lines were written by that function and a second spelling of the computation (a different diff command, a different flag) would map nothing and read as a rewritten head with no record.
    """
    built = {}

    def compute(shas):
        """{sha: patch-id} for `shas`, through the run-to-run fact cache when there is one (a commit's patch-id never changes; plan_impl_facts, PLAN-two-track-merge-dev P1). A failed batch falls back to one call per commit, so a git error costs time, never the map."""
        # A hook module (`.claude/hooks/stop`), imported on first use: the caller puts that directory on sys.path.
        wl_review = importlib.import_module("wl_review")
        rng = "%s..HEAD" % base

        # A commit that touches only agent/reviews/ is never reviewed, so no record holds its patch-id and none can map to it. A listing git cannot give leaves every commit in.
        listed = planrec._git_out(
            root, "log", "--no-merges", "--no-renames", "--name-only", "--format=%x00%H", rng
        )
        bookkeeping = set()
        for block in listed.split("\0"):
            sha, *paths = [line for line in block.split("\n") if line] or [""]
            if paths and wl_review.reviews_only(paths):
                bookkeeping.add(sha)
        shas = [sha for sha in shas if sha not in bookkeeping]

        def batch():
            return wl_review.patch_ids(root, rng, only=shas)

        def one(sha):
            return wl_review.patch_id(root, sha)

        if facts is not None:
            return facts.patch_ids(shas, batch, one)
        by_sha = batch()
        return by_sha if by_sha is not None else {sha: one(sha) for sha in shas}

    def build():
        records = review_records(root)
        listing = (
            planrec._git_out(root, "rev-list", "--no-merges", "%s..HEAD" % base).split()
            if base
            else []
        )
        return make_successor_of(
            records,
            BranchPatchIds(listing, records, compute),
            lambda c: (
                planrec._git_out(root, "rev-parse", "--verify", "--quiet", c + "^{commit}")
                if planrec._git_ok(root, "merge-base", "--is-ancestor", c, "HEAD")
                else ""
            ),
            lambda c: planrec._git_out(root, "rev-parse", "--verify", "--quiet", c + "^"),
        )

    def successor_of(sha):
        if "fn" not in built:
            built["fn"] = build()
        return built["fn"](sha)

    return successor_of
