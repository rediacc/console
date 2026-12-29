"""Refuse a push while a commit on the branch has no per-commit review on record, or while a review blocks it.

WHY (agent/plans/PLAN-per-commit-review.md section 5; operator ruling 2026-10-02). The per-commit haiku review replaced the PR-level Claude review, and the Stop hook that was meant to enforce it is disabled. The push is the one moment every commit must pass, so this guard is where the review is enforced: a branch reaches GitHub only with every commit reviewed, every review committed beside it and
no open finding at or above `block_at` (`.ci/config/commit-review.json`).

WHAT REFUSES, in the order the message lists it:

  malformed    a review file does not parse or its Body-Sig does not match (a hand edit).
  blocking     an open finding at or above `block_at`; the three `--review-mark` commands are printed.
  unreviewed   a commit of the branch has no review file and no live reviewer; the `--run` command is printed.
  in flight    a reviewer is still running: wait for it (about a minute), its file lands, then commit it.
  failed       a review failed once; the retry command is printed. A second failure stops blocking: a model outage is a broken environment, not a verdict, and the failed file still names the commit.
  unrecorded   a finished review file is untracked or modified (console pushes only): `worklist.py --review-commit <me>`.

THE DRAFT PUSH ADMITS OPEN FINDINGS (operator ruling #48709b8c, 2026-12-05, F3). A console push whose every destination is the development branch carried by an open DRAFT console PR, sent to the console's GitHub remote (`block_vm_unverified_push.draft_deferral`, the same reading that defers the vm:check receipt), is admitted with open blocking findings, and one stderr line names them. Every other refusal stands: an uncovered commit, a malformed record, a reviewer in flight, a failed review, a legacy deferral and an uncommitted review still refuse the draft push. The open findings are paid at the ready flip (`wl_review.py --check`) and the merge (block_admin_merge), both of which read `wl_review.check_state`, which this admission does not touch. `main`, the landing record's branch, a ready or absent PR, another remote, a destination the reading cannot name and a gh that cannot answer keep the refusal. A submodule push is never admitted: its destination is not the console's remote.

A push whose every source resolves to exactly `origin/main`'s commit passes: it sends commits main already holds, each reviewed on its own branch before the merge, so the checked-out branch's reviews say nothing about it. That is the GitLab mirror push of /r-land step 6b (operator ruling 2026-10-03, worklist #5ab0afb4), judged by the same `pushes_only_origin_main` that lets it past `block_unverified_push`.

The scope is the PUSHED repository: `git -C private/account push` judges that repository's commits on the same branch, whose review files live in the console's `agent/reviews/<branch>/` like every other. A dry run and a delete-only push publish no commits and pass. A detached HEAD has no branch to judge and passes.

FAILS OPEN ON A BROKEN ENVIRONMENT, never on a verdict: an unimportable reviewer module or a missing git warns and allows, the rule `block_unverified_push` states.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`), so it is judged against `test-block_push_with_unrecorded_reviews.py` beside it and against its own DEFECT, never against a golden.
"""

import os
import pathlib

from rediacc_hooks import commit_policy, hookio, shellscan, syspath
from rediacc_hooks.guards import _backup_push, tables
from rediacc_hooks.guards import block_unverified_push as PUSH
from rediacc_hooks.guards import block_vm_unverified_push as VMPUSH

__getattr__ = tables(
    "block_push_with_unrecorded_reviews",
    "EDGE_CASES",
    "ENVS",
    "FIXTURES",
    "_branch_world",
    "_fixture_env",
)

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 52

# The verdict is the whole guard: with it emptied every push passes.
DEFECT = ('reasons = rv.push_refusals(st, console_push=label == "console")', "reasons = []")

# Planted, the draft push admits nothing, so a draft push with an open finding is refused again: the suite's admit cases must flip.
DRAFT_DEFECT = ("admitted = DRAFT_ADMITS & set(reasons)", "admitted = set()")

# The refusal the draft push admits: open findings, which the ready flip and the merge still refuse. Nothing else.
DRAFT_ADMITS = frozenset({"blocking"})

DRAFT_NOTE = (
    "block-push-with-unrecorded-reviews: a push of %s, the development branch of open draft "
    "PR #%s; %d open blocking finding(s) (%s) admitted on the draft push. They still refuse "
    "`gh pr ready` (wl_review.py --check) and `gh pr merge` (operator ruling #48709b8c, F3)."
)

STOP_DIR = pathlib.Path(__file__).resolve().parents[2] / "hooks" / "stop"

HEAD = (
    "BLOCKED: the push of %s (%s) carries commits whose per-commit review is not settled: %s.\n"
    "\n"
    "Every commit of the branch is reviewed by haiku after it is made (the post-bash hook starts\n"
    "the reviewer), and the review file rides the branch. Settle each line below, then push again.\n"
    "\n"
)

TAIL = (
    "\n"
    "Wait for a reviewer in flight with:  python3 .claude/hooks/stop/wl_review.py --status\n"
    "Record finished reviews with:        .claude/hooks/stop/worklist.py --review-commit <me>\n"
)


# A LANDING PUSH IS JUDGED IN ITS OWN TREE (agent/plans/PLAN-two-track-merge-dev.md, box LT12). With a landing record the session root and the landing tree are both this checkout (`commit_policy.bound_trees`), and review records stay with the branch's tree, so a push in either tree, or in a submodule of either, is judged against the tree that holds it (`_owning_tree`). Before this a push typed in the landing tree from the development root was skipped as a scratch repository's. Planted, the bound trees are the session root's alone again.
TWO_TREE_DEFECT = ("trees = commit_policy.bound_trees(root)", "trees = [root]")


def _owning_tree(top, root):
    """The bound tree `top` is or sits below (the longest match), "" when none: a scratch repository's push carries none of this branch's commits."""
    trees = commit_policy.bound_trees(root)
    owners = [tree for tree in trees if commit_policy.is_inside(top, tree)]
    return os.path.realpath(max(owners, key=len)) if owners else ""


def _push_runs(cmd):
    """Every `git push` bash would run, including one `npx -c` or `find -exec` starts (#503f0ba8): it publishes the same commits."""
    return [r for r in shellscan.every_run(cmd) if r.git_sub == "push"]


def _publishes(run):
    """False for a push that publishes no commits: a dry run, a delete, or a delete-only refspec list.

    Read by `shellscan.git_push_args` (#e8be3092): the last of `-n`/`--no-dry-run` and of `-d`/`--no-delete` wins, a bundle (`-qn`) and a unique prefix (`--dry`, `--del`) are the option, and a valued option's value (`-o x`) is never the remote. Measured on git 2.53.0, `git push -n --no-dry-run origin x` and `-d --no-delete origin x` both created x, and the flag membership this read until then took both for pushes publishing nothing.
    """
    _, _, args = commit_policy.git_split(list(run.argv))
    parsed = shellscan.git_push_args(args)
    if parsed.on("dry-run") or parsed.on("delete"):
        return False
    refspecs = parsed.operands[1:]
    return not (refspecs and all(r.startswith(":") for r in refspecs))


def _load_reviewer():
    syspath.on_sys_path(STOP_DIR)
    # Loaded only for a push, never for the rest of the chain.
    import wl_review

    return wl_review


def _is_member(rv, tree, label):
    """Whether this project's reviews may name the repository `label`. A `.gitmodules` that cannot be read makes every one a member, so nothing is let through on a guess."""
    try:
        return label in rv.registered_labels(tree)
    except ValueError:
        return True


def run(ev):
    cmd = ev.field("tool_input", "command")
    if "push" not in cmd:
        return hookio.ALLOW
    # A backup push to the pinned GitLab project passes (`_backup_push`; operator ruling 2026-12-07); GitHub pushes keep this check.
    if _backup_push.admitted(ev, cmd):
        return hookio.ALLOW
    pushes = [r for r in _push_runs(cmd) if _publishes(r)]
    if not pushes:
        return hookio.ALLOW
    try:
        rv = _load_reviewer()
    except Exception as exc:
        ev.warn("per-commit review check skipped: the reviewer module did not load (%s)" % exc)
        return hookio.ALLOW
    project = pathlib.Path(ev.project_dir).resolve()
    root = rv.git_out(project, "rev-parse", "--show-toplevel")
    if not root:
        return hookio.ALLOW
    root = pathlib.Path(root)
    base = pathlib.Path(ev.field("cwd") or root)
    states = {}
    # The admission line is written only once every push of the command is judged: a later refused push denies the command, and a line saying the findings were admitted would then be false. The line names ref destinations, never the push argv, since a remote URL in it can carry a credential.
    notes = []
    for push in pushes:
        # A `cd` bash could not perform leaves git in the directory the command started in (commit_policy.effective_dir, the #5810a9f3 failed-cd rule); a `-C` into a missing directory keeps its path and git refuses to run there.
        where = pathlib.Path(
            commit_policy.effective_dir(push, str(base), commit_policy.created_dirs(cmd, str(base)))
        )
        top = rv.git_out(where, "rev-parse", "--show-toplevel")
        if not top:
            continue
        # A push of exactly what origin/main already is carries no commit of the checked-out branch.
        _, _, args = commit_policy.git_split(push.argv)
        if PUSH.pushes_only_origin_main(top, [" ".join(["git", "push", *args])]):
            continue
        # Only this project and the repositories inside it (its submodules), in whichever bound tree holds them: a scratch repository's push carries none of this branch's commits, and its reviews would never exist.
        owner = _owning_tree(top, str(root))
        if not owner:
            continue
        tree = pathlib.Path(owner)
        repo = pathlib.Path(top)
        branch = rv.current_branch(repo)
        if not branch:
            continue
        label = rv.repo_label(tree, repo)
        # The records are public and name the project's own repositories only (`wl_review.registered_labels`, operator 2026-10-08), so one that merely sits inside it, like private/growth, never has any.
        if not _is_member(rv, tree, label):
            continue
        # The state is read once per repository; each push of it is judged on its own, since only a draft push admits open findings.
        if top not in states:
            try:
                states[top] = rv.branch_state(tree, branch, repos={label})
            except Exception as exc:
                ev.warn("per-commit review check skipped for %s (%s)" % (label, exc))
                states[top] = None
        st = states[top]
        if st is None:
            continue
        reasons = rv.push_refusals(st, console_push=label == "console")
        admitted = DRAFT_ADMITS & set(reasons)
        if admitted and label == "console":
            draft = VMPUSH.draft_deferral(repo, args)
            if draft:
                reasons = [r for r in reasons if r not in admitted]
                if not reasons:
                    notes.append(
                        DRAFT_NOTE
                        % (
                            ", ".join(VMPUSH.RECEIPT.push_destinations(repo, args) or ()),
                            draft,
                            len(st["blocking"]),
                            ", ".join(f.id for _p, f in st["blocking"][:8]),
                        )
                    )
        if reasons:
            ev.warn_raw(
                HEAD % (branch, label, ", ".join(reasons))
                + "".join("  %s\n" % line for line in rv.describe(st, limit=8))
                + TAIL
            )
            return hookio.DENY
    for note in notes:
        ev.warn(note)
    return hookio.ALLOW
