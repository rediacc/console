"""`./run.sh worktree landing --promote`: after the landing PR rebase-merges, the development branch becomes the landing branch (PLAN-two-track-merge-dev LT16).

Order, each step refusing before anything moves where it can:

1. The landing record binds a tree and a branch, the main checkout holds another `MMDD-N` branch (the development branch), and both trees are clean, each submodule tree checked out in the landing tree included.
2. The landing PR is MERGED (gh answers; anything else is a refusal), and every landing commit has a patch-equivalent on origin/main.
3. The development branch holds commits origin/main lacks; with none the landing tree idles, nothing moves and the verb exits 0 (PLAN-simple-two-tree-loop D3).
4. The release at the merged sha is fully green: the newest Console CI run (`ci.yml`) and the newest edge release run (`cd-release-edge.yml`) at that sha both completed with SUCCESS, read through gh.
5. Every plan a `Plan-Box:` trailer of those development commits names is code-complete: no open `[writer]` box (lead and live boxes may stay open for the landing tree to finish). A named plan that cannot be read refuses.
6. The development branch rebases onto origin/main. The landing copies drop as absorbed, and the RB4 proof (`wl_rebase.rebase_proof`, with `wl_review.uncovered` as the commits no review record covers) must name no commit missing; a conflict aborts the rebase and a missing commit puts the branch back at its old tip. Every CHANGED and UNREVIEWED commit the proof names is printed, since the rebase gave them new shas.
7. Each submodule tree of the landing tree is checked against the rebased branch's gitlink: the commit is fetched when absent (from the main checkout's submodule tree, then from its origin), and a branch of the development name there must sit at or behind the gitlink. A refusal puts the development branch back at its old tip.
8. The main checkout detaches, the landing tree switches to the development branch, the record is rewritten to bind it, and each of those submodule trees switches to the development name at its gitlink (created when absent).
9. The next `MMDD-N` is cut at the promoted branch's head in the main checkout, so it starts stacked on the new landing branch (operator ruling ASKED:2026-11-20T18:46Z), and `gh pr ready <draft>` is printed.

Only the printed `gh pr ready` line is data on stdout; everything else goes to stderr.
"""

from __future__ import annotations

import datetime
import fnmatch
import json
import pathlib
import subprocess
import sys

from rediacc_ci import log, paths
from rediacc_ci.core import gh_retry
from rediacc_ci.dev import worktree_lease as lease
from rediacc_ci.dev import worktree_spike as spike
from rediacc_ci.policy_paths import policy_path

REMOTE = "origin"
# The two workflows whose runs at the merged sha make the release fully green (PLAN-simple-two-tree-loop D3).
RELEASE_WORKFLOWS = (("ci.yml", "Console CI on main"), ("cd-release-edge.yml", "the edge release"))
IDLE_TEXT = "no development commits ahead of %s, so the landing tree idles and no PR is opened"
BASE = "main"
UPSTREAM = "%s/%s" % (REMOTE, BASE)
GH_TIMEOUT = 60
SHOWN = 3

PROMOTE_HELP = """\
Usage: ./run.sh worktree landing --promote

After the landing PR merged and its release at the merged sha went fully
green (Console CI on main and the edge release), with every plan the
development commits' Plan-Box trailers name code-complete (no open [writer]
box): rebase the development branch onto origin/main
(the landing commits drop as absorbed), move it into the landing tree with its
submodule trees, rewrite the landing record, cut the next MMDD-N at the promoted
branch's head in the main checkout (stacked on the new landing branch), and
print `gh pr ready <draft>`. The commits the rebase left without a review record
are named. With no development commits ahead of origin/main the landing tree
idles: nothing moves and the verb exits 0. Refused: a dirty tree in either checkout or in a landing submodule
tree, a landing PR that is not MERGED, a release at the merged sha that is not
fully green, a named plan with an open [writer] box, a landing commit missing
from origin/main, a rebase conflict, a rebase that loses a development commit, and a landing
submodule tree that cannot take the gitlink.

Usage: ./run.sh worktree landing --promote --adopt

The local half of ops-promote-draft.yml, which readies the development PR and
opens the next draft on GitHub. With the landing PR merged and both trees
clean: a development PR labelled needs-rebase is rebased onto origin/main (the
same rebase proof), pushed leased on its old tip, and the trees stay; once the
workflow has made it ready and opened the next draft, the landing tree switches
to the development branch (submodule trees and record too) and the main
checkout to the next branch, tracking origin. No `gh pr ready` is printed and
no branch is cut. Refused: a development PR still a draft without the label,
no open draft beside it or more than one, a next branch whose origin tip is not
the local development tip, and a refused push (the branch goes back).
"""


class PromoteRefusedError(RuntimeError):
    """Promotion did not run to the end, and the message says what moved."""


class ReleaseUnknownError(PromoteRefusedError):
    """gh could not say whether the release is green: unknown, never folded into "not green yet" (the remote promote exits non-zero on it, and waits on a plain refusal)."""


def run_gh(args, cwd):
    """`(rc, stdout)` of `gh <args>`; 127 when gh cannot run. A transient 5xx or connection fault is retried (gh_retry); a 4xx fails at once."""
    try:
        done = gh_retry.retry_transient(
            lambda: subprocess.run(
                ["gh", *args],
                cwd=str(cwd),
                capture_output=True,
                text=True,
                check=False,
                timeout=GH_TIMEOUT,
            ),
            lambda r: None if r.returncode == 0 else r.stderr or "failed",
        )
    except (OSError, subprocess.SubprocessError):
        return 127, ""
    return done.returncode, done.stdout


def _gh_json(gh, args, cwd):
    """The parsed object gh printed, or None when gh failed or printed no object."""
    rc, text = gh(args, cwd)
    if rc != 0:
        return None
    try:
        data = json.loads(text or "")
    except ValueError:
        return None
    return data if isinstance(data, dict) else None


def _today():
    """The local `MMDD`, the clock block_second_branch names branches by."""
    return datetime.datetime.now().astimezone().strftime("%m%d")


def _default_next_name(root, today):
    return spike.load_commit_policy().next_branch_name(str(root), today, gh=True)


# The machine-local Claude settings file is never committed (CLAUDE.md, /pr-merge precondition), so a
# checkout carrying it is not dirty for promotion; counting it made promote unreachable in a working checkout.
LOCAL_ONLY = frozenset({".claude/settings.local.json"})


def _record_globs(tree):
    """The record set (.ci/policy/record-paths.json) plus the hook ledgers: files the hooks of every session rewrite after each commit, so a checkout is never clean of them at the instant promote looks. The rebase's autostash carries them across; nothing else is exempt."""
    path = policy_path("record-paths.json", tree)
    # A tree with no policy defines no record set. One that holds the policy and cannot read it refuses by name: read as an empty set, every record path would count as dirt and the refusal would name the wrong cause.
    if not path.exists():
        return [("agent/ledgers/*.jsonl", ())]
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        rows = [(r["glob"], tuple(r.get("except") or ())) for r in data.get("records", [])]
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
        message = (
            "the record policy %s cannot be read (%s: %s), so promote cannot tell a record from a dirty path"
            % (
                path,
                type(exc).__name__,
                exc,
            )
        )
        raise PromoteRefusedError(message) from exc
    return [*rows, ("agent/ledgers/*.jsonl", ())]


def _is_record(path, globs):
    for glob, excepts in globs:
        if path in excepts:
            continue
        if fnmatch.fnmatchcase(path, glob) or fnmatch.fnmatchcase(path, glob.replace("**/", "")):
            return True
    return False


def _porcelain_path(line):
    """The path a porcelain row names: everything after the status token (so a path holding a space stays whole), and for a rename (`R  old -> new`) the new path."""
    return line.split(None, 1)[-1].split(" -> ")[-1]


def _porcelain_paths(line):
    """Every path a porcelain row touches: a rename (`R  old -> new`) deletes the old path and writes the new one, so both count."""
    return line.split(None, 1)[-1].split(" -> ")


def _exempt(path, globs):
    return path in LOCAL_ONLY or _is_record(path, globs)


def _dirty(tree):
    # Tracked changes only (operator ruling ASKED:2026-11-22T18:55Z): untracked files of other work always sit in the
    # main checkout, and git itself refuses a rebase or switch that would overwrite one, so none is lost.
    text = spike.must(tree, "--no-optional-locks", "status", "--porcelain", "--untracked-files=no")
    # The paths come after the status token: spike.must strips the output, so the first porcelain line loses its
    # leading status space and a fixed `line[3:]` slice would cut into the path. A row is dirt unless every path it names is exempt.
    globs = _record_globs(tree)
    return [
        line
        for line in text.splitlines()
        if line and not all(_exempt(path, globs) for path in _porcelain_paths(line))
    ]


def _must(tree, *args):
    try:
        return spike.must(tree, *args)
    except RuntimeError as exc:
        raise PromoteRefusedError(str(exc)) from exc


def _submodule_trees(tree):
    """`{path: tree}` for each submodule checked out in `tree` (its own top level, not the superproject's); an index git cannot read refuses rather than reading as no submodules."""
    text = _must(tree, "ls-files", "--stage", "-z")
    found = {}
    for entry in text.split("\0"):
        meta, _tab, path = entry.partition("\t")
        if not meta.startswith("160000 "):
            continue
        sub = tree / path
        top = spike.out(sub, "rev-parse", "--show-toplevel") if sub.is_dir() else ""
        if top and pathlib.Path(top).resolve() == sub.resolve():
            found[path] = sub
    return found


def _premises(main, gh):
    """`(landing path, landing branch, development branch, merged sha)`, refusing before anything moves."""
    policy = spike.load_commit_policy()
    record, problem = policy.read_landing_record(str(main))
    if record is None:
        message = "no landing tree to promote into: %s" % (
            problem or "%s names none" % policy.LANDING_RECORD_NAME
        )
        raise PromoteRefusedError(message)
    landing, landing_branch = pathlib.Path(record["path"]), record["branch"]
    dev = spike.out(main, "symbolic-ref", "-q", "--short", "HEAD")
    if not policy.BRANCH_SHAPE.match(dev) or dev == landing_branch:
        message = "the main checkout %s holds no development branch (HEAD %s)" % (
            main,
            dev or "detached",
        )
        raise PromoteRefusedError(message)
    for path, sub in sorted(_submodule_trees(landing).items()):
        rows = _dirty(sub)
        if rows:
            message = "the submodule tree %s of the landing tree is dirty: %s" % (
                path,
                " | ".join(rows[:SHOWN]),
            )
            raise PromoteRefusedError(message)
    for tree in (main, landing):
        rows = _dirty(tree)
        if rows:
            message = "%s is dirty: %s" % (tree, " | ".join(rows[:SHOWN]))
            raise PromoteRefusedError(message)
    state = _gh_json(gh, ["pr", "view", landing_branch, "--json", "state,mergeCommit"], main)
    if state is None:
        message = "gh could not say the state of the landing PR on %s" % landing_branch
        raise PromoteRefusedError(message)
    if state.get("state") != "MERGED":
        message = "the landing PR on %s is %s, not MERGED" % (landing_branch, state.get("state"))
        raise PromoteRefusedError(message)
    merged = (state.get("mergeCommit") or {}).get("oid") or ""
    if not merged:
        message = "gh names no merge commit for the landing PR on %s" % landing_branch
        raise PromoteRefusedError(message)
    return landing, landing_branch, dev, merged


def _gh_rows(gh, args, cwd):
    """The parsed list gh printed, or None when gh failed or printed no list."""
    rc, text = gh(args, cwd)
    if rc != 0:
        return None
    try:
        data = json.loads(text or "")
    except ValueError:
        return None
    return data if isinstance(data, list) else None


def _release_green(main, gh, sha):
    """Refuse unless the newest run of each RELEASE_WORKFLOWS entry at `sha` completed with SUCCESS (D3: the next PR is taken only after the release is fully green)."""
    for workflow, label in RELEASE_WORKFLOWS:
        args = [
            "run",
            "list",
            "--workflow",
            workflow,
            "--commit",
            sha,
            "--limit",
            "20",
            "--json",
            "databaseId,status,conclusion,headSha",
        ]
        rows = _gh_rows(gh, args, main)
        if rows is None:
            message = "gh could not list the %s runs at the merged sha %s" % (workflow, sha[:12])
            raise ReleaseUnknownError(message)
        runs = [r for r in rows if isinstance(r, dict) and r.get("headSha") == sha]
        if not runs:
            message = "%s has no %s run at the merged sha %s, so the release is not green yet" % (
                label,
                workflow,
                sha[:12],
            )
            raise PromoteRefusedError(message)
        # gh lists the newest run first; a rerun keeps its id and reports its newest attempt.
        newest = runs[0]
        status, conclusion = newest.get("status"), newest.get("conclusion")
        if status != "completed" or conclusion != "success":
            message = "%s (%s run %s) at the merged sha %s is %s, not completed with SUCCESS" % (
                label,
                workflow,
                newest.get("databaseId"),
                sha[:12],
                conclusion if status == "completed" else status,
            )
            raise PromoteRefusedError(message)


def _release_sha(main, merged):
    """The sha whose release must be green: the tip of origin/main when it contains `merged`, else `merged`.

    A hotfix pushed on top of the merge (2026-11-22: the edge release at the merge failed on R2 InvalidRegionName, the hotfix aa829a19d released green) makes the merge's own release red for ever, though main's tip, which the promotion rebases onto, released green with the merge in it."""
    tip = spike.out(main, "rev-parse", "--verify", "%s^{commit}" % UPSTREAM)
    if tip and spike.git(main, "merge-base", "--is-ancestor", merged, tip).returncode == 0:
        return tip
    return merged


def _dev_commits(main, dev):
    """The development commits with no patch-equivalent on origin/main, oldest first."""
    marks = _must(main, "cherry", UPSTREAM, "refs/heads/%s" % dev).splitlines()
    return [line.split()[1] for line in marks if line.startswith("+ ")]


def _code_complete(main, shas):
    """Refuse when a plan a `Plan-Box:` trailer of `shas` names still has an open `[writer]` box, or cannot be read. The plan is read in the main checkout, which holds the development branch and is clean (the premises).

    The reading is `wl_stack.open_writer_boxes`, the one the Stop hook's landing-stack check asks too (agent/plans/PLAN-stop-hook-retro-20261123.md D1), so the hook never blocks a stop on a promotion this step refuses."""
    stack = lease._hook_module("wl_stack")
    try:
        found = stack.open_writer_boxes(main, shas)
    except stack.OpenBoxesError as exc:
        raise PromoteRefusedError(str(exc)) from exc
    if found:
        rel, open_writers = found[0]
        message = "%s is not code-complete: %d open [writer] box(es), first: %s" % (
            rel,
            len(open_writers),
            open_writers[0][:120],
        )
        raise PromoteRefusedError(message)


def _fetch_and_check(main, landing_branch):
    """Fetch origin/main and refuse when a landing commit has no patch-equivalent there."""
    _must(
        main,
        "fetch",
        "--quiet",
        "--no-tags",
        REMOTE,
        "+refs/heads/%s:refs/remotes/%s" % (BASE, UPSTREAM),
    )
    marks = _must(main, "cherry", UPSTREAM, "refs/heads/%s" % landing_branch).splitlines()
    left = [line.split()[1] for line in marks if line.startswith("+ ")]
    if left:
        message = "%d landing commit(s) have no copy on %s, so the merge is not complete: %s" % (
            len(left),
            UPSTREAM,
            ", ".join(sha[:12] for sha in left[:SHOWN]),
        )
        raise PromoteRefusedError(message)


def _rebase(main, dev):
    """Rebase `dev` (checked out in `main`) onto origin/main and return `(old tip, proof)`."""
    old = _must(main, "rev-parse", "--verify", "refs/heads/%s^{commit}" % dev)
    # The preflight already refused every dirty path but LOCAL_ONLY, so autostash can carry only the machine-local
    # settings file, which is tracked in this repo and never committed; without it git refuses the rebase outright.
    done = spike.git(main, "-c", "rebase.autoStash=true", "rebase", "--quiet", UPSTREAM)
    if done.returncode != 0:
        spike.git(main, "rebase", "--abort")
        first = ((done.stderr or done.stdout).strip().splitlines() or ["no output"])[0]
        message = "rebasing %s onto %s stopped, so it was aborted: %s" % (dev, UPSTREAM, first)
        raise PromoteRefusedError(message)
    new = _must(main, "rev-parse", "HEAD")
    review = lease._hook_module("wl_review")
    # The review records ride the development branch in the main checkout, so the commits they no longer cover after the rebase are read there.
    owed = set(review.uncovered(str(main), main, dev, review.load_config(str(main)), "HEAD"))
    proof = lease._hook_module("wl_rebase").rebase_proof(str(main), UPSTREAM, old, new, owed)
    if proof is None or proof["missing"]:
        spike.git(main, "reset", "--quiet", "--keep", old)
        lost = (
            ", ".join(s[:12] for s in (proof or {}).get("missing", [])) or "git could not compare"
        )
        message = "the rebase of %s lost development commits (%s), so %s is back at %s" % (
            dev,
            lost,
            dev,
            old[:12],
        )
        raise PromoteRefusedError(message)
    return old, proof


def _gitlinks(tree, rev):
    """`{path: sha}` for every gitlink of `rev`."""
    text = _must(tree, "ls-tree", "-r", "-z", rev)
    links = {}
    for entry in text.split("\0"):
        meta, _tab, path = entry.partition("\t")
        parts = meta.split()
        if len(parts) == 3 and parts[0] == "160000":
            links[path] = parts[2]
    return links


def _has_commit(sub, sha):
    return spike.git(sub, "cat-file", "-e", "%s^{commit}" % sha).returncode == 0


def _submodule_moves(main, landing, dev):
    """`[(path, tree, sha)]` the landing tree's submodule trees take after the switch, refusing before anything else moves.

    The gitlink commit is fetched when the landing submodule tree lacks it: from the main checkout's tree of the same path (where the development branch's submodule commits are made), then from its origin. A branch of the development name already there must be an ancestor of the gitlink, or moving it would drop its commits.
    """
    links = _gitlinks(main, "refs/heads/%s" % dev)
    moves = []
    for path, sub in sorted(_submodule_trees(landing).items()):
        sha = links.get(path)
        if sha is None:
            log.info(
                "submodule tree %s: %s has no gitlink there, so it stays as it is" % (path, dev)
            )
            continue
        for source in (str(main / path), REMOTE):
            if _has_commit(sub, sha):
                break
            spike.git(sub, "fetch", "--quiet", "--no-tags", source, sha)
        if not _has_commit(sub, sha):
            message = "the submodule tree %s cannot reach %s's gitlink %s from %s or %s" % (
                sub,
                dev,
                sha[:12],
                main / path,
                REMOTE,
            )
            raise PromoteRefusedError(message)
        held = spike.out(sub, "rev-parse", "-q", "--verify", "refs/heads/%s^{commit}" % dev)
        if held and spike.git(sub, "merge-base", "--is-ancestor", held, sha).returncode != 0:
            message = (
                "the submodule tree %s holds a branch %s at %s that %s's gitlink %s does not contain"
                % (sub, dev, held[:12], dev, sha[:12])
            )
            raise PromoteRefusedError(message)
        moves.append((path, sub, sha))
    return moves


def _moved_already(landing, dev, rest):
    """The tail of a refusal raised after the landing tree took `dev`: what moved, and what is left to run by hand."""
    return (
        "; the landing tree %s already holds %s and the landing record binds it, so finish by hand: %s"
        % (landing, dev, " && ".join(rest))
    )


def _move_trees(main, landing, dev, moves, final_args, final_line, final_what):
    """Detach the main checkout, switch the landing tree to `dev`, rewrite the landing record, move each landing submodule tree to `dev` at its gitlink, then run `git <final_args>` in the main checkout (the branch it holds next). A failure after the landing tree took `dev` names what moved and what is left to run by hand."""
    _must(main, "switch", "--quiet", "--detach")
    moved = spike.git(landing, "switch", "--quiet", dev)
    if moved.returncode != 0:
        spike.git(main, "switch", "--quiet", dev)
        message = (
            "the landing tree %s could not take %s, so the main checkout holds it again: %s"
            % (
                landing,
                dev,
                moved.stderr.strip(),
            )
        )
        raise PromoteRefusedError(message)
    spike.load_commit_policy().write_landing_record(str(main), str(landing), dev)
    rest = ["git -C %s switch --no-track -C %s %s" % (sub, dev, sha) for _p, sub, sha in moves]
    rest.append(final_line)
    for index, (path, sub, sha) in enumerate(moves):
        done = spike.git(sub, "switch", "--quiet", "--no-track", "-C", dev, sha)
        if done.returncode != 0:
            message = "the submodule tree %s could not take %s at %s: %s%s" % (
                path,
                dev,
                sha[:12],
                done.stderr.strip(),
                _moved_already(landing, dev, rest[index:]),
            )
            raise PromoteRefusedError(message)
        log.info("submodule tree %s holds %s at %s" % (path, dev, sha[:12]))
    done = spike.git(main, *final_args)
    if done.returncode != 0:
        message = "%s: %s%s" % (
            final_what,
            done.stderr.strip(),
            _moved_already(landing, dev, rest[-1:]),
        )
        raise PromoteRefusedError(message)


def promote(root, *, gh=run_gh, today=None, next_name=None):
    """Run the promotion and return the `gh pr ready` line, or None when the development branch holds nothing ahead of origin/main (the landing tree idles). Raises `PromoteRefusedError`."""
    try:
        main = lease._main_checkout(root)
    except lease.LeaseRefusedError as exc:
        raise PromoteRefusedError(str(exc)) from exc
    landing, landing_branch, dev, merged = _premises(main, gh)
    _fetch_and_check(main, landing_branch)
    shas = _dev_commits(main, dev)
    if not shas:
        log.info(IDLE_TEXT % UPSTREAM)
        return None
    _release_green(main, gh, _release_sha(main, merged))
    _code_complete(main, shas)
    # The name is read before anything moves, so a gh that cannot answer refuses with both trees untouched.
    try:
        cut = (next_name or _default_next_name)(main, today or _today())
    except (OSError, RuntimeError) as exc:
        message = "the next branch name could not be read: %s" % exc
        raise PromoteRefusedError(message) from exc
    old, proof = _rebase(main, dev)
    log.info(
        "%s onto %s: %d carried, %d absorbed (the landing copies), %d changed, %d unreviewed"
        % (
            dev,
            UPSTREAM,
            len(proof["carried"]),
            len(proof["absorbed"]),
            len(proof["changed"]),
            len(proof["unreviewed"]),
        )
    )
    notes, _ok, _detail = lease._hook_module("wl_rebase").proof_rows(dev, proof)
    for line in notes:
        log.info(line)
    try:
        moves = _submodule_moves(main, landing, dev)
    except (PromoteRefusedError, RuntimeError) as exc:
        spike.git(main, "reset", "--quiet", "--keep", old)
        message = "%s, so %s is back at %s" % (exc, dev, old[:12])
        raise PromoteRefusedError(message) from exc
    _move_trees(
        main,
        landing,
        dev,
        moves,
        ["switch", "--quiet", "--no-track", "-c", cut, "refs/heads/%s" % dev],
        "git -C %s switch --no-track -c %s %s" % (main, cut, dev),
        "the next branch %s could not be cut at %s" % (cut, dev),
    )
    log.info(
        "landing tree %s holds %s; the main checkout holds %s, stacked on it" % (landing, dev, cut)
    )
    log.info(
        "%s was rebased: republish it through the guarded lease push before the PR flips ready"
        % dev
    )
    pr = _gh_json(gh, ["pr", "view", dev, "--json", "number,isDraft"], main) or {}
    if pr.get("isDraft") is False:
        log.info("the PR of %s is already ready for review" % dev)
    return "gh pr ready %s" % (pr.get("number") or dev)


NEEDS_REBASE = "needs-rebase"


def _labels(pr):
    return {str(lb.get("name")) for lb in pr.get("labels") or [] if isinstance(lb, dict)}


def _push_rebased(main, dev, old):
    """Publish the rebased `dev`, leased on the old tip: a remote that moved since refuses, and `dev` goes back to `old`."""
    done = spike.git(
        main,
        "push",
        "--quiet",
        "--force-with-lease=refs/heads/%s:%s" % (dev, old),
        REMOTE,
        "refs/heads/%s:refs/heads/%s" % (dev, dev),
    )
    if done.returncode != 0:
        spike.git(main, "reset", "--quiet", "--keep", old)
        first = ((done.stderr or done.stdout).strip().splitlines() or ["no output"])[0]
        message = "the push of the rebased %s was refused (%s), so %s is back at %s" % (
            dev,
            first,
            dev,
            old[:12],
        )
        raise PromoteRefusedError(message)


def _next_draft(main, gh, dev):
    """`(number, branch)` of the one open draft `MMDD-N` PR beside `dev`: the next draft ops-promote-draft.yml opened."""
    rows = _gh_rows(
        gh,
        [
            "pr",
            "list",
            "--state",
            "open",
            "--base",
            BASE,
            "--limit",
            "100",
            "--json",
            "number,isDraft,headRefName,headRefOid",
        ],
        main,
    )
    if rows is None:
        message = "gh could not list the open PRs, so the next draft is unknown"
        raise PromoteRefusedError(message)
    shape = spike.load_commit_policy().BRANCH_SHAPE
    drafts = [
        r
        for r in rows
        if isinstance(r, dict)
        and r.get("isDraft")
        and r.get("headRefName") != dev
        and shape.match(str(r.get("headRefName") or ""))
    ]
    if not drafts:
        message = (
            "no open draft MMDD-N PR sits beside %s: ops-promote-draft.yml has not opened the next draft"
            % dev
        )
        raise PromoteRefusedError(message)
    if len(drafts) > 1:
        message = "%d open drafts sit beside %s (%s), so the next one is ambiguous" % (
            len(drafts),
            dev,
            ", ".join("#%s %s" % (r.get("number"), r.get("headRefName")) for r in drafts),
        )
        raise PromoteRefusedError(message)
    return str(drafts[0].get("number")), str(drafts[0].get("headRefName"))


def adopt(root, *, gh=run_gh):
    """`--promote --adopt`, the local half of ops-promote-draft.yml (merge groups MG9): return the summary line. Raises `PromoteRefusedError`.

    The premises are promotion's step 1 and 2 (the landing record, the development branch in the main checkout, both trees clean, the landing PR MERGED, every landing commit on origin/main). Then:

    - the development PR carries `needs-rebase` (the workflow found its head lacking origin/main): rebase onto origin/main with the RB4 proof, push it leased on the old tip, and stop; the workflow promotes it on the push's CI run, and `--adopt` runs again.
    - the development PR is still a draft: refused, the workflow has not promoted it.
    - otherwise the one open draft beside it is the next branch: its origin tip must be the local development tip, then the landing tree switches to the development branch (with its submodule trees, the record rewritten) and the main checkout to the next branch, tracking origin.

    No `gh pr ready` is printed and no branch is cut here: the workflow did both."""
    try:
        main = lease._main_checkout(root)
    except lease.LeaseRefusedError as exc:
        raise PromoteRefusedError(str(exc)) from exc
    landing, landing_branch, dev, _merged = _premises(main, gh)
    _fetch_and_check(main, landing_branch)
    pr = _gh_json(gh, ["pr", "view", dev, "--json", "number,isDraft,labels"], main)
    if pr is None:
        message = "gh could not read the PR of %s" % dev
        raise PromoteRefusedError(message)
    number = pr.get("number") or dev
    if NEEDS_REBASE in _labels(pr):
        old, proof = _rebase(main, dev)
        log.info(
            "%s onto %s: %d carried, %d absorbed (the landing copies), %d changed, %d unreviewed"
            % (
                dev,
                UPSTREAM,
                len(proof["carried"]),
                len(proof["absorbed"]),
                len(proof["changed"]),
                len(proof["unreviewed"]),
            )
        )
        notes, _ok, _detail = lease._hook_module("wl_rebase").proof_rows(dev, proof)
        for line in notes:
            log.info(line)
        _push_rebased(main, dev, old)
        return (
            "pushed %s rebased onto %s; ops-promote-draft.yml promotes PR #%s on the push's CI run, then run --adopt again"
            % (dev, UPSTREAM, number)
        )
    if pr.get("isDraft"):
        message = (
            "PR #%s of %s is still a draft and carries no %s label: ops-promote-draft.yml has not promoted it"
            % (
                number,
                dev,
                NEEDS_REBASE,
            )
        )
        raise PromoteRefusedError(message)
    next_number, cut = _next_draft(main, gh, dev)
    _must(
        main,
        "fetch",
        "--quiet",
        "--no-tags",
        REMOTE,
        "+refs/heads/%s:refs/remotes/%s/%s" % (cut, REMOTE, cut),
    )
    remote_tip = _must(main, "rev-parse", "--verify", "refs/remotes/%s/%s^{commit}" % (REMOTE, cut))
    local_tip = _must(main, "rev-parse", "--verify", "refs/heads/%s^{commit}" % dev)
    if remote_tip != local_tip:
        message = (
            "the next branch %s (%s) does not sit at the local %s tip %s; bring %s level with origin first"
            % (
                cut,
                remote_tip[:12],
                dev,
                local_tip[:12],
                dev,
            )
        )
        raise PromoteRefusedError(message)
    moves = _submodule_moves(main, landing, dev)
    _move_trees(
        main,
        landing,
        dev,
        moves,
        ["switch", "--quiet", "--track", "-c", cut, "%s/%s" % (REMOTE, cut)],
        "git -C %s switch --track -c %s %s/%s" % (main, cut, REMOTE, cut),
        "the main checkout could not take the next branch %s" % cut,
    )
    return "landing tree %s holds %s (PR #%s, ready); the main checkout holds %s (draft #%s)" % (
        landing,
        dev,
        number,
        cut,
        next_number,
    )


def cmd_promote(args):
    if args == ["--adopt"]:
        try:
            line = adopt(paths.repo_root())
        except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
            log.error("refused: %s" % exc)
            return 1
        log.info(line)
        return 0
    if args:
        log.error("Unknown option: %s" % args[0])
        return 1
    try:
        line = promote(paths.repo_root())
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1
    if line is None:
        return 0
    sys.stdout.write(line + "\n")
    sys.stdout.flush()
    return 0
