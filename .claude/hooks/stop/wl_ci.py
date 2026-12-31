"""wl_ci: publish-ref divergence, PR-body freshness, submodule pointer moves, and the v10 open-PR CI-trouble check. Pure movement from worklist.py; every branch here is paid for by an observed failure, so nothing was "simplified" in the extraction."""

import contextlib
import datetime
import hashlib
import importlib.util
import json
import os
import pathlib
import re
import shlex
import sys
import time
import urllib.parse
from typing import Any

import wl_common
import wl_core as C
import wl_gh
import wl_store as S

_git = C._git


def publish_divergence(root):
    """(state, count, ref) -- has the branch we publish to moved without us?

    OPERATOR'S RULE, "do not trust, verify". This session commits on a LOCAL branch and publishes with `git push origin HEAD:<other-branch>`, so the two names can diverge silently: another session, or a merge on the remote, puts commits on the published ref that local HEAD does not contain, and the next push either fails confusingly or publishes over work nobody looked at.

    The dangerous direction is remote-ahead. Local-ahead is just unpushed work.
    """
    branch = _git(root, "rev-parse", "--abbrev-ref", "HEAD")
    if not branch or branch == "HEAD":
        return "unknown", 0, ""
    # The published ref is whatever the PR is on; default to the sibling name the session pushes to, overridable for other setups.
    target = os.environ.get("WORKLIST_PUBLISH_REF", "")
    if not target:
        return "unset", 0, ""
    ref = "origin/%s" % target
    if not _git(root, "rev-parse", "--verify", "--quiet", ref):
        return "missing", 0, ref
    n = _git(root, "rev-list", "--count", "%s" % ref, "^HEAD")
    ahead = int(n) if n.isdigit() else 0
    if ahead:
        return "diverged", ahead, ref
    # THE SECOND TRAP, found by a verification agent rather than by reasoning: a LOCAL branch sharing the publish target's name, left behind by an earlier rename. Nothing in the publish flow touches it, so it rots invisibly; the cost lands on whoever checks it out next and pushes from a stale base.
    if _git(root, "rev-parse", "--verify", "--quiet", target):
        behind = _git(root, "rev-list", "--count", ref, "^%s" % target)
        unique = _git(root, "rev-list", "--count", target, "^%s" % ref)
        if behind.isdigit() and int(behind) > 0:
            return "stale-local", int(behind), "%s (local, %s unique)" % (target, unique or "?")
    return "ok", 0, ref


def pr_body_freshness(root, ref=None):
    """(state, detail) -- did we push after the last PR-description edit?

    FAIL FAST TO SAVE A CI ROUND. `Quality / Static` runs a PR-description freshness gate, and the cost of failing it is a full ~55-minute round for a mistake that takes ten seconds to fix. This session has made it twice, both times by treating the body refresh as a separate step instead of part of the push, which its own memory says not to do.

    Scoped to WORKLIST_PUBLISH_REF, so a session that has not opted in pays nothing. When it IS set and the lookup fails, that is reported as a hook-side inability rather than passing quietly.
    """
    # `ref` is a focus-mode PR branch (wl_standdown): the session declared the PR its own, so the opt-in is that declaration.
    target = ref or os.environ.get("WORKLIST_PUBLISH_REF", "")
    if not target:
        return "unset", ""
    tip = _git(root, "log", "-1", "--format=%cI", "origin/%s" % target)
    if not tip:
        return "no-ref", "origin/%s" % target
    # GRAPHQL, NOT `gh pr list --json lastEditedAt`. That field does not exist on `pr list` OR on `pr view` -- both error out and print the valid-field list. This check found that itself on its first run, by reporting the failure as a blind read instead of passing quietly, which is the whole argument for making blindness its own verdict.
    slug = _git(root, "config", "--get", "remote.origin.url")
    m = re.search(r"[:/]([^/:]+)/([^/]+?)(?:\.git)?$", slug or "")
    if not m:
        return "unreadable", "could not derive owner/name from %r" % slug
    query = (
        '{repository(owner:"%s",name:"%s"){pullRequests('
        'headRefName:"%s",states:OPEN,first:1){nodes{number lastEditedAt updatedAt}}}}'
        % (m.group(1), m.group(2), target)
    )
    data, err = wl_gh.call(["api", "graphql", "-f", "query=" + query], cwd=root, timeout=25)
    if data is None:
        return "unreadable", err[-120:]
    try:
        rows = data["data"]["repository"]["pullRequests"]["nodes"]
    except (KeyError, TypeError):
        return "unreadable", "graphql response had no pullRequests.nodes"
    if not rows:
        return "no-pr", target
    pr = rows[0]
    edited = pr.get("lastEditedAt") or pr.get("updatedAt") or ""
    if not edited:
        return "unreadable", "PR carries neither lastEditedAt nor updatedAt"

    def parse(ts):
        try:
            return datetime.datetime.fromisoformat(ts)
        except ValueError:
            return None

    t_commit, t_edit = parse(tip), parse(edited)
    if t_commit is None or t_edit is None:
        return "unreadable", "could not parse %r / %r" % (tip, edited)
    if t_commit > t_edit:
        return "stale", "PR #%s body edited %s, tip pushed %s" % (
            pr.get("number", "?"),
            t_edit.strftime("%H:%M:%SZ"),
            t_commit.strftime("%H:%M:%SZ"),
        )
    return "ok", ""


# ---- v10: CI trouble on the open PR (operator request, 2026-07-30) ---------
#
# THE ASK: "if there is only one active session and if there is an open PR for the current branch, then stop hook should check the PR green/red status and give feedback to make it green ... if there is no gh cli watch in the background."
#
# WHAT THIS IS NOT. It is deliberately NOT "block while conclusion != success".
# That shape was tried in the head, against one night of real runs, and it nags four times about nothing:
#
# * CANCELLED IS NOT RED. Four runs that night ended `cancelled` with ZERO failed jobs, each superseded by this session's own next push. And the watchdog FORCE-CANCELS a run when a real gate fails, so `cancelled` also means "something genuinely failed". The run-level rollup cannot tell those apart, so nothing here ever reads it as a verdict: every judgement comes
#     from PER-JOB conclusions (run 30514648812 was `cancelled` with
#     `Quality / Static` = failure; run 30513152662 was `cancelled` with none).
# * A RUN THAT IS STILL GROWING IS NOT FINAL. Job count climbed 18 -> 37 -> 79 -> 92 -> 95 inside one run. So nothing here ever concludes GREEN from a partial list. It only ever speaks about jobs that have ALREADY COMPLETED
#     with a failing conclusion, which is a fact no later job can retract.
# * THE WATCHDOG MAY ALREADY BE FIXING IT. Jobs matching WATCHDOG_RETRY_ALLOWLIST_PATTERNS (.github/workflows/ops-watchdog-monitor.yml) are auto-retried onto the SAME run as a later attempt. Telling the session
#     to investigate a leg that is about to be rerun burns a whole round; that
# night an opensuse E2E leg failed on a Docker Hub CDN reset, was retried, and the run went green at 95 jobs. Those failures are REPORTED, never blocked on, until the run is final and they are still red.
#
# The output is a HANDOVER OF FACTS, in the shape submodule_pointer_moves() uses: the failing job, its failing STEP, its run and attempt, and the exact command that reads its log. "CI is red" alone is noise; a session cannot brief a sub-agent with it.
CI_RETRY_PATTERNS = [
    p.strip()
    for p in os.environ.get(
        "WORKLIST_CI_RETRY_PATTERNS", "E2E,OPS,Fork Isolation,Migration Test"
    ).split(",")
    if p.strip()
]
# PER-JOB conclusions that mean "this genuinely failed". CANCELLED, SKIPPED, NEUTRAL and STALE are deliberately absent: see the CANCELLED note above.
CI_FAIL_CONCLUSIONS = {"FAILURE", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED"}
CI_LIVE_ROLLUP = {"PENDING", "EXPECTED"}
# NEVER A FAILURE, regardless of conclusion (PLAN-ci-verdict box D): "CI Verdict" is the neutral check-run .github/workflows/ci-verdict.yml posts on the head SHA AFTER Console CI completes, carrying the diagnosis (rediacc_ci.ci.ci_diagnose), and "Publish CI Verdict" is the job that posts it. Both arrive after the verdict they describe, so counting either as in flight would hold a finished head at RUNNING, and counting a crashed publisher as a failure would paint a green head red.
# "Review Status" and "Claude Review" are the PR review's jobs (PLAN-github-pr-review-restore): "Claude Review" runs the review and "Review Status" posts the "Review Complete" check-run. Neither is a result of its own, since a review error reaches the head through Review Complete's failed-run token.
# "Review Complete" is deliberately NOT here: the operator ruled on 2026-10-03 that it is a required check on main again (errors are investigated and fixed, an LLM outage being the one exception), so it holds a head at RUNNING while in flight and paints it red when it fails.
# An exact name match, not a SUBSTRING match like CI_RETRY_PATTERNS: a substring would risk swallowing a real job that merely contains "Verdict" or "Review" in its name, such as Console CI's own "Review Gate".
CI_NONBLOCKING_CONTEXTS = {
    "CI Verdict",
    "Publish CI Verdict",
    "Review Status",
    "Claude Review",
}
# THE REQUIRED CHECK. Console CI's last job (`ci-complete` in .github/workflows/ci.yml, `if: always() && !cancelled()`), and the only context that proves the whole run reported. See ci_gate().
CI_COMPLETE_CONTEXT = "CI Complete"
CONSOLE_CI_WORKFLOW = "Console CI"
# Cost control (this hook runs on EVERY stop, including a 5-minute poll cron). Keyed on the published tip SHA, so any push invalidates it immediately.
CI_CACHE_LIVE_S = int(os.environ.get("WORKLIST_CI_CACHE_LIVE_S", "180"))
CI_CACHE_FINAL_S = int(os.environ.get("WORKLIST_CI_CACHE_FINAL_S", "900"))
# THE DEADLOCK CEILING. See ci_trouble()'s docstring.
CI_MAX_BLOCKS = int(os.environ.get("WORKLIST_CI_MAX_BLOCKS", "2"))
# 3 pages (300 contexts) truncated main @ d35df2ab on 2026-10-20: a merged head carries its PR run's ~200 contexts beside main's own ~120, so CI Complete sat on the unread page and read as absent.
CI_MAX_PAGES = 10
CI_STEP_LOOKUPS = 2


def _bare_branch(ref):
    """`origin/x`, `refs/heads/x` and `refs/remotes/origin/x` all name branch `x` for the runs API."""
    ref = ref.strip()
    for prefix in ("refs/remotes/origin/", "refs/heads/", "origin/"):
        if ref.startswith(prefix):
            return ref[len(prefix) :]
    return ref


def repo_slug(root):
    """(owner, name) from remote.origin.url, or (None, None)."""
    url = _git(root, "config", "--get", "remote.origin.url")
    m = re.search(r"[:/]([^/:]+)/([^/]+?)(?:\.git)?$", url or "")
    return (m.group(1), m.group(2)) if m else (None, None)


def ci_query(owner, name, ref, cursor):
    """The ONE read. statusCheckRollup rather than checkSuites.checkRuns on purpose: the rollup exposes the LATEST check run per context, so a watchdog rerun replaces the failed attempt rather than appearing beside it. That is what makes a rerun-in-flight read as IN_PROGRESS here, and this check go quiet by itself while the watchdog works."""
    after = ',after:"%s"' % cursor if cursor else ""
    return (
        '{repository(owner:"%s",name:"%s"){pushedAt pullRequests(headRefName:"%s",states:OPEN,first:1)'
        "{nodes{number url isDraft createdAt commits(last:1){nodes{commit{oid statusCheckRollup{state "
        "contexts(first:100%s){totalCount pageInfo{hasNextPage endCursor} nodes{__typename "
        "... on CheckRun{name status conclusion databaseId detailsUrl "
        "checkSuite{workflowRun{databaseId workflow{name}}}} "
        "... on StatusContext{context state targetUrl}}}}}}}}}}}"
    ) % (owner, name, ref, after)


def ci_branch_query(owner, name, ref, cursor):
    """The SAME rollup, read from the branch instead of from a PR.

    `main` after a merge has no open PR, so ci_query's pullRequests(...) selector returns zero nodes and the reader goes blind at exactly the point /r-land step 5 needs it. The context selection set below matches ci_query's plus TWO fields, `checkSuite.branch.name` and `workflowRun.event`, which branch_owns_context needs: a commit's rollup is per-SHA, not per-branch (see there).
    """
    after = ',after:"%s"' % cursor if cursor else ""
    # `pushedAt` (the repository's LAST PUSH, to any branch) bounds the head's age from below, which is what lets ci-trace tell a [skip ci] head from a just-pushed one whose runs have not registered yet (see ci-trace's _noci_settled).
    return (
        '{repository(owner:"%s",name:"%s"){pushedAt ref(qualifiedName:"refs/heads/%s")'
        "{target{... on Commit{oid statusCheckRollup{state " + _BRANCH_CONTEXTS + "}}}}}}"
    ) % (owner, name, ref, after)


# The context selection shared by the branch read and the per-commit read (ci_commit_query), so the ownership fields cannot be present in one and missing in the other.
_BRANCH_CONTEXTS = (
    "contexts(first:100%s){totalCount pageInfo{hasNextPage endCursor} nodes{__typename"
    " ... on CheckRun{name status conclusion databaseId detailsUrl"
    " checkSuite{branch{name} workflowRun{databaseId event workflow{name}}}}"
    " ... on StatusContext{context state targetUrl}}}"
)


def ci_commit_query(owner, name, oid, cursor):
    """The branch read's rollup, for ONE commit by oid (a no-CI head's nearest checked ancestor)."""
    after = ',after:"%s"' % cursor if cursor else ""
    return (
        '{repository(owner:"%s",name:"%s"){object(oid:"%s")'
        "{... on Commit{oid statusCheckRollup{state " + _BRANCH_CONTEXTS + "}}}}}"
    ) % (owner, name, oid, after)


def ci_commit_rollup(root, owner, name, oid, ref):
    """(state, info) for one commit, contexts filtered to runs OF `ref` exactly as a branch read is."""

    def extract(data):
        try:
            node = data["data"]["repository"]["object"]
        except (KeyError, TypeError):
            return "unreadable", "graphql response had no repository.object", None
        if not node or not node.get("oid"):
            return "unreadable", "commit %s not found" % oid[:8], None
        return None, node, None

    return _rollup_pages(
        root,
        owner,
        name,
        ref,
        lambda c: ci_commit_query(owner, name, oid, c),
        extract,
        "commit",
        keep=lambda c: branch_owns_context(c, ref),
    )


# Runs of these events never feed a commit's statusCheckRollup (measured 2026-08-26 for workflow_dispatch: Release run 32968110599 was absent from the rollup), so they cannot be what a null rollup is waiting for. main's head routinely carries Watchdog and VM Bake dispatch runs on a [skip ci] commit.
CI_ROLLUP_BLIND_EVENTS = {"workflow_dispatch", "workflow_run", "repository_dispatch"}


def commit_ci_runs(root, owner, name, sha):
    """(runs, error) -- the Actions runs on `sha` that CAN report into its rollup.

    Each run is (id, workflow name, event, status, attempt, created_at, conclusion). An empty list with no error is the [skip ci] / path-filtered answer: nothing is coming. The conclusion is "" while the run is in flight.
    """
    data, err = wl_gh.call(
        ["api", "repos/%s/%s/actions/runs?head_sha=%s&per_page=100" % (owner, name, sha)],
        cwd=root,
    )
    if data is None:
        return None, err
    runs = data.get("workflow_runs")
    if not isinstance(runs, list):
        return None, "actions/runs response had no workflow_runs list"
    return [
        (
            r.get("id"),
            r.get("name") or "?",
            r.get("event") or "?",
            r.get("status") or "?",
            r.get("run_attempt") or 1,
            r.get("created_at") or "",
            r.get("conclusion") or "",
        )
        for r in runs
        if (r.get("event") or "") not in CI_ROLLUP_BLIND_EVENTS
    ], ""


def nearest_checked_ancestor(root, owner, name, sha, depth=10):
    """(oid, error) -- the closest strict ancestor of `sha` whose rollup is non-null, within `depth` commits of first-parent history; (None, "") when none is."""
    data, err = wl_gh.call(
        [
            "api",
            "graphql",
            "-f",
            "query="
            + (
                '{repository(owner:"%s",name:"%s"){object(oid:"%s"){... on Commit'
                "{history(first:%d){nodes{oid statusCheckRollup{state}}}}}}}"
            )
            % (owner, name, sha, depth + 1),
        ],
        cwd=root,
    )
    if data is None:
        return None, err
    try:
        nodes = data["data"]["repository"]["object"]["history"]["nodes"]
    except (KeyError, TypeError):
        return None, "graphql response had no commit history"
    for node in nodes or []:
        if node.get("oid") and node["oid"] != sha and node.get("statusCheckRollup"):
            return node["oid"], ""
    return None, ""


def branch_owns_context(ctx, ref):
    """Whether one rollup context belongs to a run OF BRANCH `ref`.

    A COMMIT'S statusCheckRollup IS PER-SHA, NOT PER-BRANCH. Measured 2026-09-30 on 49e61a1a (main): the rollup read through refs/heads/main carried 63 check runs from Console CI run 36669944808 -- a `pull_request`-event run whose head_branch was 0923-1, the PR branch deleted mid-run when the PR fast-forwarded into main -- beside the 30 from push run 36670172984 on main. The PR run had 7
    failures, the push run none, and `ci-trace --ref main` printed RED for main.

    A check suite that names its branch is decided by that name. A suite with NO branch (the branch was deleted, which is exactly the fast-forward case) falls back to the run's event: a pull_request-family event belongs to the PR's head branch, never to a pushed ref. A StatusContext, and a check run with neither branch nor workflow run, carries no ownership signal and is kept: dropping an unattributable failure would be a false green.
    """
    if ctx.get("__typename") == "StatusContext":
        return True
    suite = ctx.get("checkSuite") or {}
    branch = (suite.get("branch") or {}).get("name")
    if branch:
        return branch == ref
    event = ((suite.get("workflowRun") or {}).get("event") or "").lower()
    return not event.startswith("pull_request")


def _branch_rollup_state(contexts):
    """The rollup state recomputed over the OWNED contexts only.

    GitHub's own `state` aggregates every context on the SHA, so a foreign PR run still in flight would hold the branch at PENDING and a foreign failure at FAILURE. ci_classify reads this only for liveness (CI_LIVE_ROLLUP). Nothing owned is EXPECTED, never SUCCESS: a branch whose own run has not registered yet is not green.
    """
    if not contexts:
        return "EXPECTED"
    for c in contexts:
        if c.get("__typename") == "StatusContext":
            if (c.get("state") or "").upper() in CI_LIVE_ROLLUP:
                return "PENDING"
        elif (c.get("status") or "").upper() != "COMPLETED":
            return "PENDING"
    return "SUCCESS"


def ci_rollup(root, ref, allow_branch=False, repo=None):
    """(state, info) -- one paged read of the check rollup for `ref`.

    state is ok | no-pr | no-ref | unreadable. `unreadable` is a real verdict, in the V_PR_UNREADABLE style: a check that cannot see must SAY SO.

    allow_branch DEFAULTS TO FALSE AND MUST STAY THAT WAY. The Stop hook reads `no-pr` as a meaningful answer -- "this branch has no PR to be current with" -- so silently substituting a branch read would CHANGE that check's meaning rather than extend it. Only a caller that explicitly named a ref opts in.
    """
    # `repo` ("owner/name") overrides the slug read from root's origin, so a caller tracing another repository (ci-trace --repo) names it instead of relying on the remote.
    owner, name = repo.split("/", 1) if repo and "/" in repo else repo_slug(root)
    if not owner:
        return "unreadable", "could not derive owner/name from remote.origin.url"
    state, info = _rollup_pr(root, owner, name, ref)
    if state == "no-pr" and allow_branch:
        return _rollup_branch(root, owner, name, ref)
    return state, info


def _rollup_pages(root, owner, name, ref, build_query, extract, source, keep=None):
    """Page ONE rollup source into the common payload.

    Both sources share this loop so CI_MAX_PAGES and the `truncated` flag cannot drift apart between them -- a partial read that forgot to say it was partial is the vacuity failure this reader exists to avoid.

    `extract(data)` returns (terminal_state, commit, pr) -- terminal_state is None to continue paging. `keep(ctx)`, when given, drops contexts that do not belong to this source and recomputes the rollup state over the rest (the branch source; see branch_owns_context).
    """
    contexts, cursor, commit, pr, roll = [], None, None, None, None
    truncated = True
    for _ in range(CI_MAX_PAGES):
        data, err = wl_gh.call(["api", "graphql", "-f", "query=" + build_query(cursor)], cwd=root)
        if data is None:
            return "unreadable", err
        terminal, commit, pr = extract(data)
        if terminal:
            return terminal, ref if terminal in ("no-pr", "no-ref") else commit
        roll = (commit or {}).get("statusCheckRollup")
        if not roll:
            # No checks registered on this head yet. Not a verdict and not blindness: an empty context list simply produces silence below.
            truncated = False
            break
        ctx = roll.get("contexts") or {}
        contexts.extend(ctx.get("nodes") or [])
        page = ctx.get("pageInfo") or {}
        if not page.get("hasNextPage"):
            truncated = False
            break
        cursor = page.get("endCursor")
    rollup = (roll or {}).get("state") or "EXPECTED"
    total = ((roll or {}).get("contexts") or {}).get("totalCount") or len(contexts)
    foreign = 0
    if keep is not None:
        owned = [c for c in contexts if keep(c)]
        foreign = len(contexts) - len(owned)
        contexts = owned
        rollup = _branch_rollup_state(contexts)
        total = max(total - foreign, len(contexts))
    return "ok", {
        "owner": owner,
        "name": name,
        "source": source,
        "pr": (pr or {}).get("number"),
        "url": (pr or {}).get("url") or "",
        # Carried so a GREEN verdict can name the next action. A reader must not flip the PR itself -- several watches can be armed at once and the ready-flip is a one-way PR state change -- but it CAN stop the finish sequence depending on the agent remembering it exists.
        "draft": bool((pr or {}).get("isDraft")),
        # When the PR opened: the long-red wall (wl_longred, 72 h) counts from it.
        "created_at": (pr or {}).get("createdAt") or "",
        "sha": (commit or {}).get("oid") or "",
        "rollup": rollup,
        "total": total,
        "contexts": contexts,
        # Contexts on this SHA dropped because they belong to another branch's run (branch source only; always 0 for a PR read).
        "foreign": foreign,
        # False when the commit carries no statusCheckRollup at all (nothing ever reported on it).
        "has_rollup": bool(roll),
        "truncated": truncated,
    }


def _rollup_pr(root, owner, name, ref):
    meta = {}

    def extract(data):
        try:
            nodes = data["data"]["repository"]["pullRequests"]["nodes"]
            meta["pushed_at"] = data["data"]["repository"].get("pushedAt")
        except (KeyError, TypeError):
            return "unreadable", "graphql response had no pullRequests.nodes", None
        if not nodes:
            return "no-pr", None, None
        pr = nodes[0]
        try:
            return None, pr["commits"]["nodes"][0]["commit"], pr
        except (KeyError, IndexError, TypeError):
            return (
                "unreadable",
                "PR #%s carries no head commit" % pr.get("number", "?"),
                None,
            )

    # `extract` returns its unreadable reason in the commit slot, which _rollup_pages passes straight through as `info`.
    state, info = _rollup_pages(
        root, owner, name, ref, lambda c: ci_query(owner, name, ref, c), extract, "pr"
    )
    if state == "ok":
        # The repository's last push bounds the head's age from below, so a zero-context head can be told from a just-pushed one (ci-trace's _noci_settled).
        info["pushed_at"] = meta.get("pushed_at") or ""
    return state, info


def _rollup_branch(root, owner, name, ref):
    meta = {}

    def extract(data):
        try:
            node = data["data"]["repository"]["ref"]
            meta["pushed_at"] = data["data"]["repository"].get("pushedAt")
        except (KeyError, TypeError, AttributeError):
            return "unreadable", "graphql response had no repository.ref", None
        if not node:
            # A ref that does not exist is NOT the same answer as a ref with no checks, and conflating them is how a typo reads as a clean run.
            return "no-ref", None, None
        target = node.get("target") or {}
        if not target.get("oid"):
            return "unreadable", "ref %r resolved to a non-commit target" % ref, None
        return None, target, None

    state, info = _rollup_pages(
        root,
        owner,
        name,
        ref,
        lambda c: ci_branch_query(owner, name, ref, c),
        extract,
        "branch",
        keep=lambda c: branch_owns_context(c, ref),
    )
    if state == "ok":
        info["pushed_at"] = meta.get("pushed_at") or ""
    return state, info


def latest_per_job(contexts):
    """The contexts with a re-run job's SUPERSEDED attempts dropped: one CheckRun per (workflow run, job name), the highest databaseId (job ids grow with each attempt).

    A job's verdict is the LATEST attempt that ran it; a job a later attempt did not re-run has only its earlier attempt, which stays. The rollup normally hands over the latest per context already, but this reader must not depend on that: PR #599 run 37633980671 reported "Quality / Submodule Branches FAILURE (attempt 1)" after attempt 2 re-ran that job green. A StatusContext, or a CheckRun with no run or id, has no attempt to compare and passes through.
    """
    contexts = list(contexts or [])
    best: dict[tuple, int] = {}
    for i, c in enumerate(contexts):
        key = _job_key(c)
        if key is not None and (key not in best or _job_id(c) > _job_id(contexts[best[key]])):
            best[key] = i
    keep = set(best.values())
    return [c for i, c in enumerate(contexts) if _job_key(c) is None or i in keep]


def _job_id(c):
    try:
        return int(c.get("databaseId") or 0)
    except (TypeError, ValueError):
        return 0


def _job_key(c):
    if c.get("__typename") == "StatusContext" or not c.get("name"):
        return None
    run = _ctx_run(c)
    return (run, c["name"]) if run and _job_id(c) else None


def ci_classify(info):
    """(live, hard, soft) from PER-JOB conclusions only.

    `live` means the head still has work in flight, which is the ONLY thing the run-level rollup is used for -- never as a pass/fail verdict.

    A completed failing job whose name matches the watchdog's retry allowlist is SOFT while the head is live, because a retry may be inbound. Once the head is final and it is STILL failing, the watchdog is done with it and it is hard, which is the difference between "wait" and "go read the log".
    """
    rows, pending, blocking_seen = [], 0, 0
    for c in latest_per_job(info.get("contexts")):
        # Skipped BEFORE branching on shape, and before the pending count too: this context can be a StatusContext OR a CheckRun depending on how it was posted, and it must never contribute to "live" either -- it can
        # sit at conclusion=failure indefinitely (a crashed verdict publisher
        # never re-runs), which would otherwise wedge the rollup as perpetually in-flight rather than genuinely final.
        if (c.get("context") or c.get("name") or "?") in CI_NONBLOCKING_CONTEXTS:
            continue
        blocking_seen += 1
        if c.get("__typename") == "StatusContext":
            state = (c.get("state") or "").upper()
            if state in ("PENDING", "EXPECTED"):
                pending += 1
                continue
            if state not in ("FAILURE", "ERROR"):
                continue
            rows.append(
                {
                    "name": c.get("context") or "?",
                    "job": None,
                    "run": None,
                    "url": c.get("targetUrl") or "",
                    "conclusion": state,
                }
            )
            continue
        status = (c.get("status") or "").upper()
        concl = (c.get("conclusion") or "").upper()
        if status != "COMPLETED":
            pending += 1
            continue
        if concl not in CI_FAIL_CONCLUSIONS:
            continue
        rows.append(
            {
                "name": c.get("name") or "?",
                "job": c.get("databaseId"),
                "run": ((c.get("checkSuite") or {}).get("workflowRun") or {}).get("databaseId"),
                "url": c.get("detailsUrl") or "",
                "conclusion": concl,
            }
        )
    # LIVENESS OVER THE BLOCKING CONTEXTS ONLY. GitHub's aggregate `state` counts every context, so a non-blocking one still in flight ("CI Verdict" is posted AFTER Console CI completes) held a finished head at PENDING. The aggregate is consulted only when no blocking context exists at all, where it is the one signal that something is expected.
    live = pending > 0 or (
        not blocking_seen and str(info.get("rollup") or "").upper() in CI_LIVE_ROLLUP
    )
    hard, soft = [], []
    for row in rows:
        retryable = any(p.lower() in row["name"].lower() for p in CI_RETRY_PATTERNS)
        (soft if (live and retryable) else hard).append(row)
    return live, hard, soft


def _ctx_run(c):
    return ((c.get("checkSuite") or {}).get("workflowRun") or {}).get("databaseId")


def _ctx_workflow(c):
    """The workflow name of a check run's run, or None when the read did not carry it."""
    run = (c.get("checkSuite") or {}).get("workflowRun") or {}
    return (run.get("workflow") or {}).get("name")


# How many side-cancelled jobs a detail line names, and how long one name may run, before the rest is counted.
SIDE_CANCEL_NAMED = 5
SIDE_CANCEL_NAME_MAX = 60


def side_cancel_note(side):
    """The detail clause for ci_gate's side_cancelled list, "" when it is empty.

    Names at most SIDE_CANCEL_NAMED jobs, each cut to SIDE_CANCEL_NAME_MAX characters, and says "(+N more)" past that, so a capped list never reads as the whole one and the line stays bounded; ci-trace's --json carries every name.
    """
    if not side:
        return ""

    def one(x):
        name = x["name"]
        if len(name) > SIDE_CANCEL_NAME_MAX:
            name = name[: SIDE_CANCEL_NAME_MAX - 3] + "..."
        return "%s (run %s)" % (name, x["run"])

    named = ", ".join(one(x) for x in side[:SIDE_CANCEL_NAMED])
    rest = len(side) - SIDE_CANCEL_NAMED
    more = " (+%d more)" % rest if rest > 0 else ""
    return "%d job(s) CANCELLED in another workflow's run, not Console CI: %s%s" % (
        len(side),
        named,
        more,
    )


def ci_gate(info, require_complete=True):
    """THE GREEN RULE, shared by ci-trace's branch/PR read, its --run read and ci_trouble below. Pure: no network.

    Returns {"verdict": green|running|red|no-verdict, "reason", "live", "hard", "soft", "cancelled", "waiting", "ci_complete", "run"}.

    WHY A CHECK-RUN AND NOT "NOTHING FAILED". On 2026-10-02 at 02:01Z `ci-trace.py --wait --until-final` printed GREEN for PR #591 head a7f30558 about a minute after Console CI run 36953549081 was created: the only contexts registered were from `CI - OBS Mirror`, all green, so nothing had failed and nothing was in flight. That run later ended cancelled with 29 jobs that never reported. "No failure among the contexts that exist" says nothing about the contexts that do not exist yet. `CI Complete` is the one context that exists only once every job has reported, so GREEN requires it present, completed and successful (`require_complete=False` only for a run of another workflow, which has no such job).

    In order: a failure is red (failures are irrevocable, even off a partial read); anything blocking in flight is running; a cancelled blocking context is red (the caller attributes the cause); a truncated read is no-verdict (a partial page proves nothing about the contexts it never reached); then `CI Complete` decides.
    """
    live, hard, soft = ci_classify(info)
    contexts = latest_per_job(info.get("contexts"))
    blocking = [
        c
        for c in contexts
        if (c.get("context") or c.get("name") or "?") not in CI_NONBLOCKING_CONTEXTS
    ]
    waiting = 0
    cancelled: list[dict] = []
    runs: dict[int, int] = {}
    complete = None
    for c in blocking:
        if c.get("__typename") == "StatusContext":
            if (c.get("state") or "").upper() in CI_LIVE_ROLLUP:
                waiting += 1
            continue
        if (c.get("status") or "").upper() != "COMPLETED":
            waiting += 1
        if (c.get("conclusion") or "").upper() == "CANCELLED":
            cancelled.append(
                {
                    "name": c.get("name") or "?",
                    "run": _ctx_run(c),
                    "job": c.get("databaseId"),
                    "workflow": _ctx_workflow(c),
                }
            )
        rid = _ctx_run(c)
        if rid:
            runs[rid] = runs.get(rid, 0) + 1
        if c.get("name") == CI_COMPLETE_CONTEXT:
            complete = c
    if complete is None:
        ci_complete = "absent"
    elif (complete.get("status") or "").upper() != "COMPLETED":
        ci_complete = "pending"
    else:
        ci_complete = (complete.get("conclusion") or "").lower() or "pending"
    # The Console CI run: the one carrying CI Complete, else the run with the most contexts (Console CI's ~170 against a side workflow's one or two).
    run = _ctx_run(complete) if complete else (max(runs, key=lambda r: runs[r]) if runs else None)
    # A CANCELLED JOB OF ANOTHER WORKFLOW is not a Console CI gate that failed to report. On 2026-10-20 main @ d35df2ab read RED for a `VM Bake (oracle-10)` timeout-kill in the VM-bake run 39388259580, while Console CI run 39388260085 had succeeded. It stays visible as `side_cancelled`, and the caller names it.
    # Keyed on the WORKFLOW NAME, not the run: a cancelled Console CI run has no CI Complete to name it, and a second Console CI run on the SHA is still Console CI (review cec1447f.1, .2). A context whose workflow the read did not carry stays counted, and so does every context of a read of another workflow's own run (require_complete=False).
    side_cancelled = [
        x
        for x in cancelled
        if require_complete and x["workflow"] and x["workflow"] != CONSOLE_CI_WORKFLOW
    ]
    cancelled = [x for x in cancelled if x not in side_cancelled]
    gate = {
        "live": live,
        "hard": hard,
        "soft": soft,
        "cancelled": cancelled,
        "side_cancelled": side_cancelled,
        "waiting": waiting,
        "ci_complete": ci_complete,
        "run": run,
    }
    if hard:
        gate.update(verdict="red", reason="%d job(s) failed" % len(hard))
    elif live:
        gate.update(verdict="running", reason="%d context(s) still in flight" % waiting)
    elif cancelled:
        gate.update(
            verdict="red",
            reason="%d context(s) CANCELLED with nothing failing -- each is a gate that did NOT report"
            % len(cancelled),
        )
    elif info.get("truncated"):
        gate.update(
            verdict="no-verdict",
            reason="the read stopped at %d of %s contexts, so nothing can be called green"
            % (len(contexts), info.get("total", "?")),
        )
    elif not require_complete:
        gate.update(verdict="green", reason="every job succeeded or was skipped")
    elif ci_complete == "absent":
        gate.update(
            verdict="running",
            reason="%s has not reported on this head yet (%d blocking context(s) registered)"
            % (CI_COMPLETE_CONTEXT, len(blocking)),
        )
    elif ci_complete == "pending":
        gate.update(verdict="running", reason="%s is still running" % CI_COMPLETE_CONTEXT)
    elif ci_complete != "success":
        gate.update(verdict="red", reason="%s concluded %s" % (CI_COMPLETE_CONTEXT, ci_complete))
    else:
        gate.update(
            verdict="green",
            reason="%s succeeded and every blocking context succeeded or was skipped"
            % CI_COMPLETE_CONTEXT,
        )
    return gate


# Why the last `_load_diagnose` returned None ("" when it has not failed), so the callers that read None as "no diagnosis" can name the exception in the text they already emit.
_DIAGNOSE_ERROR = [""]


def _diagnose_failure():
    """The load failure to append to a "did not load" reason: " (RuntimeError: ...)", or "" when the module simply was not found."""
    return " (%s)" % _DIAGNOSE_ERROR[0] if _DIAGNOSE_ERROR[0] else ""


def _load_diagnose():
    """rediacc_ci.ci.ci_diagnose loaded by file path, or None. Lazy and defensive like _sanctioned_match: a missing module must not take the Stop hook down."""
    _DIAGNOSE_ERROR[0] = ""
    try:
        path = (
            pathlib.Path(__file__).resolve().parents[3]
            / ".ci"
            / "rediacc_ci"
            / "ci"
            / "ci_diagnose.py"
        )
        spec = importlib.util.spec_from_file_location("ci_diagnose", path)
        if spec is None or spec.loader is None:
            return None
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod
    except Exception as exc:
        # A broken diagnoser is not a verdict: the caller reads None as "no diagnosis" and the Stop hook goes on, naming this failure in its own text (`_diagnose_failure`).
        _DIAGNOSE_ERROR[0] = "%s: %s" % (type(exc).__name__, exc)
        return None


def ci_cancel_cause(root, info, gate):
    """The ci_diagnose.cancel_cause dict for the run behind `gate["cancelled"]`, or an `unknown` one. Three to five `gh` reads, so callers cache it."""
    unknown = {
        "kind": "unknown",
        "detail": "cause unknown; not proven superseded",
        "job": None,
        "minutes": None,
        "budget_min": None,
        "watchdog_run": None,
    }
    run_id = next(
        (c["run"] for c in gate.get("cancelled") or [] if c.get("run")), None
    ) or gate.get("run")
    # Cleared here as well as inside _load_diagnose: a stub of the loader that returns None must not inherit an earlier call's failure text.
    _DIAGNOSE_ERROR[0] = ""
    diag = _load_diagnose()
    if diag is None and _DIAGNOSE_ERROR[0]:
        return dict(
            unknown, kind="unreadable", detail="ci_diagnose did not load%s" % _diagnose_failure()
        )
    if diag is None or not run_id or not info.get("owner"):
        return unknown
    # The Stop hook's budget: at most two reads and one 2 s pause on a transient 5xx (PLAN-gh-retry G8).
    fetch = diag.GhFetcher(
        "%s/%s" % (info["owner"], info["name"]), cwd=root, timeout=20, attempts=2, pause=2
    )
    run, _err = diag.run_info(fetch, run_id)
    if run is None:
        return unknown
    jobs, _err = diag.run_jobs(fetch, run_id, run.get("run_attempt"))
    try:
        return diag.cancel_cause(fetch, run, pr_head=info.get("sha") or None, jobs=jobs)
    except Exception as exc:
        return dict(
            unknown,
            kind="unreadable",
            detail="the cancel cause could not be read (%s: %s)" % (type(exc).__name__, exc),
        )


def ci_cancel_note(detail):
    """The Stop-hook note for a `cancelled` ci_trouble state, or "" when the cause is not proven (unknown / superseded stay silent: test_122)."""
    cause = (detail or {}).get("cause") or {}
    if cause.get("kind") in (None, "unknown", "superseded"):
        return ""
    info = (detail or {}).get("info") or {}
    run = next((c.get("run") for c in ci_gate(info).get("cancelled") or [] if c.get("run")), None)
    return (
        "CI on PR #%s was CANCELLED with nothing failing: %s: %s%s.\n"
        "  Read it: .ci/scripts/ci/ci-trace.py --why%s"
        % (
            info.get("pr", "?"),
            cause.get("kind"),
            cause.get("detail"),
            " [watchdog run %s]" % cause["watchdog_run"] if cause.get("watchdog_run") else "",
            " (run %s)" % run if run else "",
        )
    ) + ("\n  %s" % info["longred"] if info.get("longred") else "")


# ---- CARRIED REDS (worklist #e3fca920). A PR that carries a red on purpose (`.ci/config/carried-reds.json`, the push guard's file) failed CI on exactly that finding and nothing else, and the check below used to block every stop on it as "nothing is watching" until the per-set budget ran out: run 37613276374 on PR #599, whose one failed job, Quality / Branch, failed only on
# `::finding::P-A1:112304fdab4d`, the carry of PLAN-ci-consolidation.md's last box. A failed job is CARRIED only when every failed step of it is a `npm run <gate>` step that printed at least one `::finding::` key and every key it printed is carried for that gate. Anything this cannot read, place or match is a REAL red: unreadable is never carried.
CARRIED_REL = ".ci/config/carried-reds.json"
# Bounded like ci_steps: one job read and one log read per job, at most this many jobs, inside a wall-clock budget, because the Stop hook runs on every stop. A job past either bound is unread, so it stays a real red.
CI_CARRY_LOOKUPS = 3
CI_CARRY_BUDGET_S = 10.0
FINDING_LINE_RE = re.compile(r"^::finding::(\S+)\s*$")
STEP_GATE_RE = re.compile(r"^##\[group\]Run npm run (?:--?[\w-]+ )*([\w:.-]+)\s*$")
EXIT_LINE = "##[error]Process completed with exit code"


def _push_guard():
    """`rediacc_hooks.guards.block_unverified_push`, the carry file's one schema reader (`parse_carried`), reached through the canonical hop (`.claude/rediacc_hooks/syspath.py`) the way wl_prscope reaches plan_gate. Raises ImportError; the caller reports that as an unreadable carry."""
    helper = pathlib.Path(__file__).resolve().parents[2] / "rediacc_hooks" / "syspath.py"
    spec = importlib.util.spec_from_file_location("_rediacc_syspath", helper)
    if spec is None or spec.loader is None:
        raise ImportError("cannot load %s" % helper)
    syspath = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(syspath)
    syspath.on_sys_path(syspath.CLAUDE_DIR)
    from rediacc_hooks.guards import block_unverified_push

    return block_unverified_push


def carried_at(root, sha):
    """({gate: set(keys) | "*"} or None, why): carried-reds.json as committed at `sha`, parsed by the push guard's `parse_carried`.

    AT THE PR TIP, NOT AT HEAD. The push guard reads HEAD because it judges the push about to happen; this judges a CI run that already happened, on the tree of `sha`. None means NOTHING is carried and `why` names the reason (absent, does not parse, schema error, reader not importable), which the red then prints.
    """
    raw = _git(root, "show", "%s:%s" % (sha, CARRIED_REL))
    if not raw:
        return None, "%s is absent or empty at %s" % (CARRIED_REL, str(sha)[:8])
    try:
        doc = json.loads(raw)
    except ValueError as exc:
        return None, "%s at %s does not parse: %s" % (CARRIED_REL, str(sha)[:8], str(exc)[:80])
    try:
        guard = _push_guard()
    except Exception as exc:
        return None, "the carry reader (block_unverified_push.parse_carried) did not import: %s" % (
            str(exc)[:120]
        )
    carried, err = guard.parse_carried(doc)
    if err:
        return None, "%s at %s: %s" % (CARRIED_REL, str(sha)[:8], err)
    return carried, ""


def step_findings(diag, log, step):
    """(gate, keys, why) for one failed step: the `npm run <gate>` its log group opens with and the `::finding::` keys it printed. `why` is non-empty when the step cannot be placed in the log.

    PLACED BY ci_diagnose.failing_step_slice, the tracer's own slicer, and then trusted only when the slice ENDS on the step's exit line: the slicer falls back to the whole log when a step cannot be placed, and a whole log would lend this step another step's findings. The window also opens up to a second early, so it is cut at its LAST `##[group]Run` line, which is this step's own.
    """
    _name, lines = diag.failing_step_slice(log, {"steps": [step]})
    body = [diag.TS_RE.sub("", ln, count=1) for ln in lines]
    while body and not body[-1].strip():
        body.pop()
    if not body or not body[-1].startswith(EXIT_LINE):
        return "", [], "step %r could not be placed in the job log" % step.get("name")
    start = max((i for i, ln in enumerate(body) if ln.startswith("##[group]Run ")), default=-1)
    if start < 0:
        return "", [], "step %r has no `##[group]Run` line in its log slice" % step.get("name")
    m = STEP_GATE_RE.match(body[start])
    keys = []
    for ln in body[start + 1 :]:
        f = FINDING_LINE_RE.match(ln)
        if f and f.group(1) not in keys:
            keys.append(f.group(1))
    return (m.group(1) if m else ""), keys, ""


def judge_job_carry(diag, job, log, carried):
    """{"verdict": "carried" | "real" | "unreadable", "gate", "keys", "why"} for one failed job. Pure: no network.

    CARRIED only when every failed step is a `npm run <gate>` step that printed at least one `::finding::` key and every key is carried for that gate. A step that printed no key is a crash or a gate without keys, and a gate carried as `"*"` cannot be told from its own crash, so both stay real.
    """
    out = {"verdict": "real", "gate": "", "keys": [], "why": ""}
    if carried is None:
        out.update(verdict="unreadable", why="no carry file was read")
        return out
    failed = [
        s
        for s in (job or {}).get("steps") or []
        if (s.get("conclusion") or "") in diag.FAIL_CONCLUSIONS
    ]
    if not failed:
        out["why"] = "no failed step in the job (%s)" % ((job or {}).get("conclusion") or "?")
        return out
    gates: list[str] = []
    keys: list[str] = []
    for step in failed:
        gate, found, why = step_findings(diag, log, step)
        if why:
            out.update(verdict="unreadable", why=why)
            return out
        gates.append(gate)
        keys.extend(k for k in found if k not in keys)
        out.update(gate=", ".join(g for g in gates if g), keys=list(keys))
        if not gate:
            out["why"] = "failed step %r runs no `npm run <gate>`" % step.get("name")
            return out
        if not found:
            out["why"] = (
                "%s failed with no ::finding:: line (a crash, or a gate that emits no keys)" % gate
            )
            return out
        have = carried.get(gate)
        if have is None:
            out["why"] = "%s is not carried in %s" % (gate, CARRIED_REL)
            return out
        if have == "*":
            out["why"] = '%s is carried as "*", which cannot be told from its own crash' % gate
            return out
        extra = [k for k in found if k not in have]
        if extra:
            out["why"] = "uncarried finding(s) of %s: %s" % (gate, ", ".join(extra[:4]))
            return out
    out["verdict"] = "carried"
    return out


def _derived_job(diag, name):
    """CI Complete and the jobs downstream of it fail BECAUSE another job failed (ci_diagnose.DOWNSTREAM_JOBS). Review Complete is not one: it is its own result."""
    return any(p in str(name or "") for p in (CI_COMPLETE_CONTEXT, *diag.DOWNSTREAM_JOBS))


def ci_carry_split(root, info, tip, hard, cached, diag=None, fetch=None, clock=time.monotonic):
    """(real, carried): `hard` split into the rows still red for real and the rows whose every finding is carried. Each examined row gets `carry`, the judge_job_carry dict, which ci_rows_text prints under a real red.

    `cached` is the ci_trouble steps cache for this tip; a carried or real verdict is stored under `_carry` and reused, an unreadable one is not, so the next stop reads again. A derived row (CI Complete, a downstream sentinel) is carried only beside at least one carried row and no real one.
    """
    _DIAGNOSE_ERROR[0] = ""
    diag = diag or _load_diagnose()
    if diag is None:
        for row in hard:
            row["carry"] = {
                "verdict": "unreadable",
                "why": "ci_diagnose did not load%s" % _diagnose_failure(),
                "keys": [],
            }
        return list(hard), []
    memo = cached.setdefault("_carry", {})
    cats = cached.setdefault("_cat", {})
    carried, cwhy = carried_at(root, tip)
    if fetch is None and info.get("owner"):
        fetch = diag.GhFetcher(
            "%s/%s" % (info["owner"], info["name"]), cwd=root, timeout=10, attempts=1
        )
    deadline = clock() + CI_CARRY_BUDGET_S
    looked = 0
    roots: list[dict[str, Any]] = []
    derived: list[dict[str, Any]] = []
    for row in hard:
        (derived if _derived_job(diag, row.get("name")) else roots).append(row)
    for row in roots:
        key = str(row.get("job") or "")
        if carried is None:
            # No log is read without a carry file (a cost guard), so the category stays unread; the row's signature says so, and the ledger shows a red that was never classified instead of one the classifier could not place.
            row["carry"] = {"verdict": "unreadable", "why": cwhy, "keys": []}
            row["signature"] = "category-unread: %s" % cwhy
            continue
        if key and isinstance(cats.get(key), list) and len(cats[key]) == 2:
            row["category"], row["signature"] = cats[key]
        if key and isinstance(memo.get(key), dict):
            row["carry"] = memo[key]
            continue
        if not key or fetch is None:
            row["carry"] = {"verdict": "unreadable", "why": "no job id to read", "keys": []}
            continue
        if looked >= CI_CARRY_LOOKUPS or clock() > deadline:
            row["carry"] = {"verdict": "unreadable", "why": "carry read budget spent", "keys": []}
            row["category_pending"] = not row.get("category")
            continue
        looked += 1
        job, err = fetch.json("actions/jobs/%s" % key)
        if job is None:
            row["carry"] = {"verdict": "unreadable", "why": "job read failed: %s" % err, "keys": []}
            # A failed read leaves the category unread like a spent budget does: ci_longred holds the round back, so a transient failure is not recorded as `unknown` for good.
            row["category_pending"] = not row.get("category")
            continue
        if clock() > deadline:
            row["carry"] = {"verdict": "unreadable", "why": "carry read budget spent", "keys": []}
            row["category_pending"] = not row.get("category")
            continue
        log, err = diag.job_log(fetch, key, completed=job.get("status") == "completed")
        if log is None:
            row["carry"] = {"verdict": "unreadable", "why": "log read failed: %s" % err, "keys": []}
            row["category_pending"] = not row.get("category")
            continue
        # THE RED'S CATEGORY for the long-red ledger (wl_longred): the tracer's own classifier over the failing step's slice, read from the log this loop already holds, so it costs no extra call.
        try:
            row["category"], row["signature"] = diag.classify(diag.failing_step_slice(log, job)[1])
            if job.get("status") == "completed":
                cats[key] = [row["category"], row["signature"]]
        except Exception as exc:
            # Named in the ledger row's signature, so an `unknown` red says the classifier failed instead of reading as an unclassified log.
            row["category"], row["signature"] = (
                "unknown",
                "classify-failed: %s: %s" % (type(exc).__name__, exc),
            )
        row["carry"] = judge_job_carry(diag, job, log, carried)
        if row["carry"]["verdict"] != "unreadable" and job.get("status") == "completed":
            memo[key] = row["carry"]
    real = [r for r in roots if (r.get("carry") or {}).get("verdict") != "carried"]
    carried_rows = [r for r in roots if r not in real]
    for row in derived:
        if carried_rows and not real:
            row["carry"] = {
                "verdict": "carried",
                "why": "derived from the carried job(s)",
                "keys": [],
            }
        else:
            row["carry"] = {
                "verdict": "real",
                "why": "derived job, red beside no carried root",
                "keys": [],
            }
    if carried_rows and not real:
        return [], carried_rows + derived
    return real + derived, carried_rows


def ci_carried_note(detail):
    """The one-line advisory for a `carried` ci_trouble state: every failed job's findings are carried, so nothing new is red."""
    import worklist_messages as M

    info = (detail or {}).get("info") or {}
    rows = (detail or {}).get("carried") or []
    keys: list[str] = []
    for r in rows:
        keys.extend(k for k in (r.get("carry") or {}).get("keys") or [] if k not in keys)
    jobs = [r.get("name") or "?" for r in rows]
    return M.CI_NOTE_CARRIED % (
        info.get("pr", "?"),
        ", ".join(keys) or "?",
        CARRIED_REL,
        ", ".join(jobs),
        "; the run is still in progress" if (detail or {}).get("live") else "",
    )


# v12 (operator, 2026-07-30): "hook should detect that is current session sitting for CI pipeline? If so, it should FORCE current session to work on waiting items!!!" The shape of a CI watch, matched against a background task's command + description. Deliberately CONSERVATIVE: `gh run watch`, an Actions run URL/path, a run-id-sized number near "watch", or "CI" near "watch". A dev
# file-watcher (`npm run watch`) matches none of these, and a false positive here turns a working session's stop into an accusation.
CI_WATCH_RE = re.compile(
    r"gh\s+run\s+watch"
    r"|actions/runs/\d+"
    r"|\bci\b[^\n]{0,40}\bwatch|\bwatch\w*\b[^\n]{0,40}\bci\b"
    r"|\bwatch\w*\b[^\n]{0,40}\b\d{9,}\b|\b\d{9,}\b[^\n]{0,40}\bwatch\w*\b",
    re.IGNORECASE,
)


def ci_watch_only(live_bg):
    """(watching, description) -- is watching CI the ONLY thing in flight?

    True only when at least one RUNNING background task matches the CI-watch shape and EVERY running background task does. One non-watch worker means the session has real work delegated and is not merely sitting; no tasks at all means there is nothing being waited on and the idle detector owns that case. The description names the watches so the block can quote them.
    """
    names = []
    for b in live_bg or []:
        blob = "%s %s" % (b.get("command") or "", b.get("description") or "")
        if CI_WATCH_RE.search(blob):
            names.append(
                "%s: %s"
                % (b.get("id") or "?", (b.get("description") or b.get("command") or "")[:60])
            )
        else:
            return False, ""
    return bool(names), "; ".join(names)


# The sanctioned CI reader. A watch that is not this is a hand-rolled loop, and hand-rolled loops failed four ways on 2026-08-25 while landing console#574: a stale recipe in nine places, a verdict from a SUPERSEDED attempt, a verdict
# from a run a later push had cancelled, and a network blip that only a
# correctly-written retry arm survived. See .ci/scripts/ci/ci-trace.py.
def _sanctioned_match(blob, problems=None):
    """True when the blob carries a shape the sanctioned registry replaces.

    Imported lazily and defensively: this module runs on every stop, and a missing or broken registry must not take the whole hook down with it. A registry that fails to load reads as no match (the block is never widened) and appends the failure to `problems` when the caller passes a list.
    """
    try:
        lib = pathlib.Path(__file__).resolve().parent.parent / "lib" / "sanctioned.py"
        spec = importlib.util.spec_from_file_location("sanctioned", lib)
        if spec is None or spec.loader is None:
            return False
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod.match(blob) is not None
    except Exception as exc:
        if problems is not None:
            problems.append("sanctioned registry: %s: %s" % (type(exc).__name__, exc))
        return False


# Does this blob touch GitHub at all? Something that cannot be a CI watch is not one, however much it says "watch".
GH_EVIDENCE_RE = re.compile(r"\bgh\b|actions/runs/\d+|ci-trace", re.IGNORECASE)

CI_TRACE_RE = re.compile(r"ci-trace(?:\.py)?\b", re.IGNORECASE)


def adhoc_watch(live_bg, problems=None):
    """(task_id, blob) for a RUNNING background task watching CI by hand, or ("","").

    "By hand" means: it looks like a CI watch (CI_WATCH_RE, the same shape the idle checks already use) and it is NOT ci-trace.py. The caller blocks the turn on this, which is safe to make unconditional -- unlike ci_trouble, the remedy is entirely within the session's reach: stop the task and run the script. Nothing another session's push or an infrastructure flake can do makes
    this unfixable, so there is no ceiling and no escape hatch.
    """
    for b in live_bg or []:
        blob = "%s %s" % (b.get("command") or "", b.get("description") or "")
        if CI_TRACE_RE.search(blob):
            continue
        # TWO detectors, because each alone has a hole. CI_WATCH_RE is deliberately conservative (it also drives the idle checks, where a false positive turns a working session's stop into an accusation) and misses a bare `gh run view` poll with no "watch" word in it. The sanctioned registry catches exactly that shape -- and sharing it is the point: the pre-bash guard and this
        # check then cannot disagree about what counts as hand-rolled, which is the class of drift this whole change exists to end. EVIDENCE OF GITHUB, not merely the word "watch". CI_WATCH_RE also matches "watch" sitting near any 9+ digit number, and a worklist fixture named `sleep 3717171718 silent watch` -- a generic background worker with no gh call anywhere in it -- was
        # blocking the turn. A guard that stops unrelated work is a guard that gets removed.
        if not GH_EVIDENCE_RE.search(blob):
            continue
        if CI_WATCH_RE.search(blob) or _sanctioned_match(blob, problems):
            return str(b.get("id") or "?"), blob.strip()[:160]
    return "", ""


# A background task that is BUILDING A PUSH: the pre-push battery (ci:quick, the ci-runner the slow gates go through, vm:check) or the push itself. Matched against the command only, never the description, so a task that merely talks about ci:quick does not count.
# A push pipeline is judged per shell SEGMENT, tokenized by shlex so quoted text stays one argument (`grep "a; npm run ci:quick" f` is a reader). A segment counts when its own first words, after VAR=value assignments and a shell keyword, run the gates or push.
_PIPE_KEYWORDS = frozenset({"then", "do", "else", "time", "exec", "env", "{", "!"})
_PIPE_GATES = frozenset({"ci:quick", "ci", "vm:check"})
_PIPE_LAUNCHERS = frozenset({"npx", "tsx", "node", "bun", "ts-node"})
_PIPE_RUNNER = "scripts/ci-runner/run.ts"
_PUSH_VALUE_OPTIONS = frozenset({"-o", "--push-option", "--repo", "--receive-pack", "--exec"})
_ENV_ASSIGN_RE = re.compile(r"^\w+=")


def _split_unquoted(command):
    """The command's segments as strings, split at UNQUOTED ; & | ( ) and newline only.

    A quote-aware scan, because every shortcut was wrong (review of 102e6e9c): turning newlines into ' ; ' broke a backslash continuation and let a leading `#` comment line swallow the rest, and splitting shlex's tokens took a quoted ";" for a separator. A backslash-newline joins lines (judged during the scan, so an escaped backslash before a newline does not); an unquoted `#` at a word start comments out the rest of its line."""
    out, cur, quote, i, n = [], [], "", 0, len(command)
    while i < n:
        c = command[i]
        if quote:
            cur.append(c)
            if c == "\\" and quote == '"' and i + 1 < n:
                if command[i + 1] == "\n":
                    cur.pop()  # a continuation inside double quotes: neither character survives
                else:
                    cur.append(command[i + 1])
                i += 1
            elif c == quote:
                quote = ""
        elif c == "\\" and i + 1 < n:
            # A backslash-newline joins lines; any other escaped character (an escaped backslash included) is kept, so `a\\` then a newline still ends the segment.
            if command[i + 1] != "\n":
                cur.append(c + command[i + 1])
            i += 1
        elif c in "'\"":
            quote = c
            cur.append(c)
        elif c == "#" and (not cur or cur[-1].isspace()):
            while i < n and command[i] != "\n":
                i += 1
            continue
        elif c in ";&|()\n":
            out.append("".join(cur))
            cur = []
        else:
            cur.append(c)
        i += 1
    out.append("".join(cur))
    return out


def _command_segments(command):
    """The command's shell segments as token lists. A segment that does not tokenize (an unbalanced quote) is dropped, so it counts as no pipeline."""
    segments = []
    for text in _split_unquoted(command):
        try:
            tokens = shlex.split(text, posix=True)
        except ValueError:
            continue
        if tokens:
            segments.append(tokens)
    return segments


def _git_subcommand(seg):
    """(subcommand index, whether -C or --git-dir points git at another repository) for a `git ...` segment."""
    k, elsewhere = 1, False
    while k < len(seg) and seg[k].startswith("-"):
        if seg[k] in ("-C", "-c", "--git-dir", "--work-tree", "--namespace"):
            elsewhere = elsewhere or seg[k] in ("-C", "--git-dir", "--work-tree")
            k += 2
            continue
        elsewhere = elsewhere or seg[k].startswith(("--git-dir=", "--work-tree="))
        k += 1
    return k, elsewhere


def _segment_body(seg):
    """The segment without its leading shell keywords and VAR=value assignments."""
    k = 0
    while k < len(seg) and (seg[k] in _PIPE_KEYWORDS or _ENV_ASSIGN_RE.match(seg[k])):
        k += 1
    return seg[k:]


def _segment_pipeline(seg, ref):
    """True when this one segment runs the gates, or pushes `ref`. A push with no refspec (or HEAD) pushes the checked-out branch, which fix_in_flight already requires to be `ref`, unless -C or --git-dir points git at another repository."""
    seg = _segment_body(seg)
    if not seg:
        return False
    head = seg[0]
    if head == "npm" and len(seg) >= 3 and seg[1] == "run" and seg[2] in _PIPE_GATES:
        return True
    if head.endswith(_PIPE_RUNNER) or (
        head in _PIPE_LAUNCHERS and any(t.endswith(_PIPE_RUNNER) for t in seg[1:3])
    ):
        return True
    if head != "git":
        return False
    sub, elsewhere = _git_subcommand(seg)
    if sub >= len(seg) or seg[sub] != "push":
        return False
    refspecs, k = [], sub + 1
    while k < len(seg):
        # Push options with a SEPARATE value: the value is not a remote or a refspec.
        if seg[k] in _PUSH_VALUE_OPTIONS:
            k += 2
            continue
        if not seg[k].startswith("-"):
            refspecs.append(seg[k])
        k += 1
    refspecs = refspecs[1:]
    if not refspecs or any(r in ("HEAD", "@") for r in refspecs):
        return not elsewhere
    return any(r.rsplit(":", 1)[-1].rsplit("/", 1)[-1] == ref for r in refspecs)


# A script a task runs as `bash <file>` or `sh <file>` is read one level deep (the full check of 2026-12-24T07:45Z ran as `bash fullrun.sh 31`, and the hook said nothing was watching the red). Only its own text is proof, so whatever leaves a doubt counts as no pipeline and the red keeps blocking.
_SCRIPT_SHELLS = frozenset({"bash", "sh"})
_SCRIPT_MAX_BYTES = 262144
_HEREDOC_RE = re.compile(
    r"(?<!<)<<(?!<)-?[ \t]*(['\"]?)(\w+)\1.*?(?:^\t*\2$|\Z)", re.MULTILINE | re.DOTALL
)
_BLOCK_OPEN = frozenset({"if", "for", "while", "until", "case", "select", "{"})
_BLOCK_CLOSE = frozenset({"fi", "done", "esac", "}"})
_BLOCK_INNER = frozenset({"then", "do", "else", "elif", "!", "time"})


def _cd(seg, here):
    """The folder after this segment: `here`, or where its `cd <dir>` leads."""
    body = _segment_body(seg)
    return here / body[1] if len(body) > 1 and body[0] == "cd" else here


def _script_text(seg, here):
    """The text of the script this segment runs, "" when it runs none or the file cannot be read whole. An option before the file is no script run here: `bash -n <file>` runs nothing."""
    body = _segment_body(seg)
    if len(body) < 2 or body[0] not in _SCRIPT_SHELLS or body[1].startswith("-"):
        return ""
    path = here / body[1]
    try:
        if not path.is_file() or path.stat().st_size > _SCRIPT_MAX_BYTES:
            return ""
        return path.read_text(encoding="utf-8")
    except (OSError, ValueError):
        return ""


def _top_level(segments):
    """The segments outside every function, loop and branch of a script: what stands inside one may never run."""
    depth = 0
    for seg in segments:
        opened = 0
        for token in seg:
            if token in _BLOCK_OPEN:
                opened += 1
            elif token not in _BLOCK_INNER:
                break
        if seg[0] in _BLOCK_CLOSE:
            depth = max(0, depth - 1)
        elif not depth and not opened:
            yield seg
        depth += opened


def _script_segments(command, root):
    """[(segment, folder)] of the scripts `command` runs, a relative path read from `root` or from the `cd` before it. The scripts those scripts run are not read."""
    if not root:
        return []
    out, here = [], pathlib.Path(root)
    for seg in _command_segments(str(command or "")):
        inner = here
        for step in _top_level(_command_segments(_HEREDOC_RE.sub("\n", _script_text(seg, here)))):
            out.append((step, inner))
            inner = _cd(step, inner)
        here = _cd(seg, here)
    return out


def runs_push_pipeline(command, ref, root=None):
    """True when the background `command` runs a push pipeline for `ref` (see _segment_pipeline), itself or through a script (_script_segments). A script's `git push` counts only from `root`: the submodules carry a branch of the same name."""
    if any(_segment_pipeline(seg, ref) for seg in _command_segments(str(command or ""))):
        return True
    return any(
        _segment_pipeline(seg, ref)
        and (_segment_body(seg)[0] != "git" or os.path.realpath(here) == os.path.realpath(root))
        for seg, here in _script_segments(command, root)
    )


# Flags that make a ci:quick run less than the whole lane: such a run is not a full ci:quick start.
_NARROWING_FLAGS = ("--narrow", "--only", "--skip", "--changed", "--print", "--list", "--lane")


def _segment_full_ciquick(seg):
    """True when this one segment starts a FULL `npm run ci:quick` (or the runner with --quick) with no narrowing flag. Same segment reading as _segment_pipeline, so the two cannot disagree about what a gate run is."""
    seg = _segment_body(seg)
    if not seg:
        return False
    if seg[0] == "npm" and len(seg) >= 3 and seg[1] == "run" and seg[2] == "ci:quick":
        rest = seg[3:]
    elif seg[0].endswith(_PIPE_RUNNER) or (
        seg[0] in _PIPE_LAUNCHERS and any(t.endswith(_PIPE_RUNNER) for t in seg[1:3])
    ):
        rest = seg[1:]
        if "--quick" not in rest:
            return False
    else:
        return False
    return not any(t == f or t.startswith(f + "=") for t in rest for f in _NARROWING_FLAGS)


def runs_full_ciquick(command, root=None):
    """True when the background `command` starts a full ci:quick, itself or through a script (_script_segments)."""
    return any(_segment_full_ciquick(seg) for seg in _command_segments(str(command or ""))) or any(
        _segment_full_ciquick(seg) for seg, _here in _script_segments(command, root)
    )


def _ledger_dir(root):
    """The gate ledger directory, as rediacc_ci.ci.gate_ledger.ledger_dir spells it, or None when the ledger is off. Restated here because this directory takes no `.ci` path hop."""
    override = os.environ.get("REDIACC_GATE_LEDGER_DIR", "")
    if override:
        return pathlib.Path(override)
    if os.environ.get("CI") == "true":
        return None
    url = str(C._git(root, "remote", "get-url", "origin") or "").strip()
    if url:
        tail = re.sub(r"\.git$", "", url.rstrip("/"))
        parts = [p for p in re.split(r"[/:]", tail) if p]
        slug = "-".join(parts[-2:]) if len(parts) >= 2 else parts[-1]
        slug = re.sub(r"[^A-Za-z0-9_.-]", "_", slug)
    else:
        where = str(pathlib.Path(root).resolve())
        slug = "local-" + hashlib.sha256(where.encode("utf-8")).hexdigest()[:12]
    base = os.environ.get("XDG_STATE_HOME") or str(pathlib.Path.home() / ".local" / "state")
    return pathlib.Path(base) / "rediacc-gate-ledger" / slug


def _iso_epoch(stamp):
    try:
        return datetime.datetime.fromisoformat(str(stamp)).timestamp()
    except ValueError:
        return None


#: The most outcomes-*.jsonl segments `narrow_passed_since` reads, newest first.
NARROW_SEGMENT_CAP = 64


def narrow_passed_since(ledger_dir, since):
    """True when the gate ledger holds a `--narrow` run that started at or after epoch `since` and ended with exit 0. A narrow run writes no receipt, so its run row (`narrowed_by` naming --narrow) and its end row are the only record."""
    if ledger_dir is None or not pathlib.Path(ledger_dir).is_dir():
        return False
    starts, ends = {}, set()
    # Newest segment first, bounded by NARROW_SEGMENT_CAP. A segment last written before `since` cannot hold a run that started at or after it, nor that run's end row (both land in the same or a later segment), so it is skipped unread; every other segment among the NARROW_SEGMENT_CAP newest is read, which covers a pass in an older segment and a run whose rows straddle a rotation. A pass beyond the cap is missed, which costs only an extra advisory line. The mtime test assumes the ledger is never restored with old timestamps: it is machine-local state under ~/.local/state, written only by the runner.
    segments = sorted(pathlib.Path(ledger_dir).glob("outcomes-*.jsonl"), reverse=True)
    for seg in segments[:NARROW_SEGMENT_CAP]:
        try:
            if seg.stat().st_mtime < since:
                continue
            text = seg.read_text(encoding="utf-8")
        except OSError:
            continue
        for line in text.splitlines():
            if '"run"' not in line and '"end"' not in line:
                continue
            try:
                row = json.loads(line)
            except ValueError:
                continue
            if not isinstance(row, dict):
                continue
            if row.get("t") == "run" and "--narrow" in (row.get("narrowed_by") or []):
                at = _iso_epoch(row.get("at"))
                if at is not None and at >= since:
                    starts[row.get("id")] = at
            elif row.get("t") == "end" and row.get("exit") == 0 and not row.get("cut"):
                ends.add(row.get("run"))
    return any(rid in ends for rid in starts)


def ciquick_on_red(root, live_bg, ledger_dir=None):
    """The receipt's short head when a full ci:quick is running while the newest receipt is red and no `--narrow` run has passed since it finished, else None.

    A red receipt wants the narrow re-run first (`npm run ci -- --narrow`): the whole lane again costs the full wall time to learn what the failing gates alone would say."""
    if not any(runs_full_ciquick(b.get("command"), root) for b in live_bg or []):
        return None
    try:
        text = (pathlib.Path(root) / ".ci" / "cache" / "prepush-receipt.json").read_text(
            encoding="utf-8"
        )
        receipt = json.loads(text)
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as exc:
        wl_common.name_failure("wl_ci.ciquick_on_red", exc, "prepush-receipt.json")
        return None
    if not isinstance(receipt, dict) or receipt.get("exitCode") in (0, None):
        return None
    finished = _iso_epoch(receipt.get("finishedAt"))
    if finished is None:
        return None
    if ledger_dir is None:
        ledger_dir = _ledger_dir(root)
    if narrow_passed_since(ledger_dir, finished):
        return None
    return str(receipt.get("head") or "")[:8] or "?"


# Paths whose change is the loop's own paperwork (records, ledgers, plans, STATE.md), not a fix. Unpushed commits touching only these are no reason to stand a red down.
FIX_PAPERWORK_PREFIXES = ("agent/",)


def fix_in_flight(root, ref, tip, live_bg):
    """{commits, files, task, head} when a fix for the red on `tip` is on its way to the PR, else None.

    THE DEFECT (operator, 2026-10-22). PR #601 run 39685278337 was red on 997fcb58. The fix was committed locally (09705087f and four follow-ups) and ci:quick plus the three slow gates were running in the background to admit the push, yet the hook said "CI IS RED ... AND NOTHING IS WATCHING IT" twice. Something was: the push pipeline, whose push re-runs every failing job. All three facts below are local and mechanical, so none of them is the session's word for it:

      1. the checkout is on `ref` and the pushed head `tip` is a strict ancestor of HEAD (the unpushed commits sit on top of the red head);
      2. at least one unpushed commit changes a path outside FIX_PAPERWORK_PREFIXES (a review record or STATE.md is not a fix);
      3. a RUNNING background task's command runs a push pipeline (runs_push_pipeline): the gates judge the tree whatever its branch, and a `git push` counts only when it pushes `ref`. A pipeline started as `bash <file>` counts when the file's own text runs it; a file that cannot be read counts as none.

    The stand-down ends by itself: the push moves `tip` (a new failure set re-arms the budget), and a pipeline that exits without pushing fails fact 3, so the red blocks again on the next stop.
    """
    if not tip or _git(root, "rev-parse", "--abbrev-ref", "HEAD") != ref:
        return None
    head = _git(root, "rev-parse", "HEAD")
    if not head or head == tip or _git(root, "merge-base", tip, head) != tip:
        return None
    files = [
        f
        for f in _git(root, "diff", "--name-only", tip, head).splitlines()
        if f and not f.startswith(FIX_PAPERWORK_PREFIXES)
    ]
    if not files:
        return None
    task = ""
    for b in live_bg or []:
        if runs_push_pipeline(b.get("command"), ref, root):
            task = str(b.get("id") or "")
            break
    if not task:
        return None
    n = _git(root, "rev-list", "--count", "%s..%s" % (tip, head))
    return {
        "commits": int(n) if n.isdigit() else 0,
        "files": len(files),
        "task": task,
        "head": head,
    }


def ci_fixing_note(detail):
    """The one-line report for a `fixing` ci_trouble state: the red stands, and its fix is building toward a push."""
    import worklist_messages as M

    info = (detail or {}).get("info") or {}
    fx = (detail or {}).get("fixing") or {}
    return M.CI_NOTE_FIXING % (
        info.get("pr", "?"),
        len((detail or {}).get("hard") or []),
        ci_rows_line((detail or {}).get("hard") or []),
        str(info.get("sha") or "")[:9],
        fx.get("commits", 0),
        fx.get("files", 0),
        str(fx.get("head") or "")[:9],
        fx.get("task", "?"),
    )


def ci_watch_armed(live_bg, rows, sha):
    """The id of a RUNNING background task watching THIS head, or "".

    NOT "is some task running". A completed watch reported `completed/cancelled`
    for a run that had since been superseded, and another reported a FALSE
    failure because a watchdog rerun flipped a terminal run back to in_progress. So the test is: still running (the caller passes only those) AND naming this head's run id or SHA. A bare `gh run watch` with no id does not count -- it cannot be shown to be about this run.
    """
    needles = [str(r["run"]) for r in rows if r.get("run")]
    if sha:
        needles.append(sha[:12])
    for b in live_bg or []:
        blob = "%s %s" % (b.get("command") or "", b.get("description") or "")
        # THE SANCTIONED READER IS ALWAYS ABOUT THIS HEAD, so it needs no needle. ci-trace.py resolves the PR from the current branch and pins the head it starts on, exiting 3 if a push moves it -- it cannot be watching a stale run, which is the only thing the needle test ever guarded against. An explicit --ref points it elsewhere, so that form still has to prove itself the
        # ordinary way.
        if CI_TRACE_RE.search(blob) and "--ref" not in blob:
            return str(b.get("id") or (b.get("description") or "")[:60])
        if any(n and n in blob for n in needles):
            return str(b.get("id") or (b.get("description") or "")[:60])
    return ""


def ci_steps(root, info, rows, cached):
    """Fill in `step` and `attempt` for the first few failing jobs.

    ONE bounded REST call per job, and only on the path that is about to speak. `gh run view --log-failed` is deliberately not used anywhere here: it is RUN-scoped even with --job, refuses while the run is in progress, and writes the reason to stderr, so a 2>/dev/null capture reads as an empty log.
    """
    for row in rows[:CI_STEP_LOOKUPS]:
        key = str(row.get("job") or "")
        if not key:
            continue
        if key in cached:
            row["step"], row["attempt"] = cached[key]
            continue
        data, _err = wl_gh.call(
            ["api", "repos/%s/%s/actions/jobs/%s" % (info["owner"], info["name"], key)],
            cwd=root,
            timeout=20,
        )
        if data is None:
            continue
        steps = data.get("steps") or []
        bad = [
            s.get("name") for s in steps if (s.get("conclusion") or "") in ("failure", "timed_out")
        ]
        if not bad:
            bad = [s.get("name") for s in steps if (s.get("conclusion") or "") == "cancelled"]
        row["step"] = bad[0] if bad else ""
        row["attempt"] = data.get("run_attempt")
        cached[key] = (row["step"], row["attempt"])


def cistate_path(worklist, session_id):
    return worklist.with_suffix(".cistate-%s" % (session_id or "unknown")[:8])


def cimark_path(worklist, session_id):
    return worklist.with_suffix(".cimark-%s" % (session_id or "unknown")[:8])


# ---- v13: CI-queue-aware backpressure --------------------------------------- OPERATOR (2026-07-31): "CI side has stuck because of many commits. They're in the queue. For that situation stop hook should be smart to avoid pushing the system in such cases... there could be possibility that allow us to work locally until we see CI result to save time." Observed live the same night:
# a Console CI run sat status=pending for 25+ minutes because pushes had queued
# runs behind each other; every further push made the jam strictly worse while buying nothing, since only the newest head's result matters.
CI_QUEUE_MIN = int(os.environ.get("WORKLIST_CI_QUEUE_MIN", "10"))
CI_QUEUE_DEPTH = int(os.environ.get("WORKLIST_CI_QUEUE_DEPTH", "2"))
CI_QUEUE_CACHE_S = int(os.environ.get("WORKLIST_CI_QUEUE_CACHE_S", "180"))
_QUEUED_STATUSES = {"queued", "waiting", "pending", "requested"}


def ciqueue_path(worklist, session_id):
    return worklist.with_suffix(".ciqueue-%s" % (session_id or "unknown")[:8])


def ci_queue_state(root, worklist, session_id):
    """(state, detail) -- is the publish ref's CI queue saturated?

    state: unset | clear | saturated | unknown. `detail` on unknown carries
    {"ref", "error"} when the gh call itself failed, so a blind read is
    distinguishable from a quiet queue. `detail` for saturated is
    {"ref", "queued", "newest_age_min"}.

    Reads `actions/runs?branch=` rather than the head-commit rollup ON PURPOSE:
    the observed failure is OLDER runs jamming the queue behind the newest push, and the rollup only sees the head. Saturated iff the newest run has sat in a queued-family status for CI_QUEUE_MIN minutes, or CI_QUEUE_DEPTH or more runs are queued at once. A newest run that is in_progress with an empty queue is `clear`: a result is coming, normal discipline stands.

    FAILURE MODE IS A DELIBERATE INVERSION of the blocks-when-blind rule that governs the other CI checks. This check only ever GRANTS slack (permission to hold pushes), so blindness must fail toward pressure: gh broken, slug underivable, or non-JSON all return `unknown`, which callers treat exactly like today's behavior -- no note, no relaxation. A blind slack-granter would be an
    escape hatch. `unknown` is cached too, so a broken gh costs one call per TTL, not one per stop.
    """
    ref = os.environ.get("WORKLIST_PUBLISH_REF", "")
    if not ref:
        return "unset", None
    cache_p = ciqueue_path(worklist, session_id)
    c = wl_gh.cache_read(cache_p, CI_QUEUE_CACHE_S, CI_QUEUE_CACHE_S)
    if c is not None:
        return c.get("state") or "unknown", c.get("detail")
    owner, name = repo_slug(root)
    state: str = "unknown"
    detail: dict[str, Any] | None = None
    if owner:
        data, err = wl_gh.call(
            # The runs API matches only the BARE branch name, URL-encoded: `origin/x` or `refs/heads/x` matched no run at all, the same class ci-trace's --runs had.
            [
                "api",
                "repos/%s/%s/actions/runs?branch=%s&per_page=10"
                % (owner, name, urllib.parse.quote(_bare_branch(ref), safe="/")),
            ],
            cwd=root,
            timeout=20,
        )
        runs = (data or {}).get("workflow_runs") if isinstance(data, dict) else None
        if runs is None and err:
            # SAY WHY, rather than reporting a bare "unknown". A failed gh call and a genuinely empty queue used to be indistinguishable here, which is the blindness this program refuses everywhere else.
            detail = {"ref": ref, "error": err}
        if isinstance(runs, list):
            queued, newest_age = 0, None
            for i, r in enumerate(runs):
                status = (r.get("status") or "").lower()
                if status in _QUEUED_STATUSES:
                    queued += 1
                if i == 0:
                    try:
                        created = datetime.datetime.fromisoformat(r.get("created_at") or "")
                        age = (datetime.datetime.now(datetime.UTC) - created).total_seconds() / 60.0
                    except ValueError:
                        age = None
                    if status in _QUEUED_STATUSES:
                        newest_age = age
            if not runs:
                state = "clear"
            elif (newest_age is not None and newest_age >= CI_QUEUE_MIN) or (
                queued >= CI_QUEUE_DEPTH
            ):
                state = "saturated"
                detail = {
                    "ref": ref,
                    "queued": queued,
                    "newest_age_min": int(newest_age or 0),
                }
            else:
                state = "clear"
    wl_gh.cache_write(cache_p, {"at": time.time(), "state": state, "detail": detail})
    return state, detail


def ci_longred(root, info, tip, red_rows, extra_reds=(), now=None):
    """Record the finished round behind `info` in the landing ledger and return the long-red verdict dict (wl_longred, agent/plans/PLAN-simple-two-tree-loop.md D4), or None. Sets `info["longred"]` to the verdict's line ("" for none).

    A round is recorded once: wl_longred.round_kind keys it on the head and the job ids, so the next stop over the same finished run appends nothing and only re-reads the verdict, which moves with the clock (an outage gap falling due, the 72 h wall). The fix a push aimed at is read from its commits since the previous round's head (`Fix-Target:` trailers, else the previous reds the messages name).

    Never raises: a ledger that cannot be read or written must not take the stop down, and the red is still reported without the line.
    """
    try:
        import wl_longred as L

        pr = (info or {}).get("pr")
        if not pr:
            return None
        contexts = [
            c
            for c in latest_per_job(info.get("contexts"))
            if c.get("name") and c["name"] not in CI_NONBLOCKING_CONTEXTS
        ]
        ids = {c["name"]: _job_id(c) for c in contexts if _job_id(c)}
        greens = [c["name"] for c in contexts if (c.get("conclusion") or "").upper() == "SUCCESS"]
        reds = [
            {
                "check": r.get("name"),
                "category": r.get("category") or "unknown",
                "signature": r.get("signature") or "",
            }
            for r in red_rows
        ] + list(extra_reds)
        rows = L.read_rows(root, pr)
        prev = rows[-1] if rows else None
        kind = L.round_kind(
            prev,
            tip,
            ids,
            retryable=lambda n: any(p.lower() in n.lower() for p in CI_RETRY_PATTERNS),
        )
        if any(r.get("category_pending") for r in red_rows):
            # A red whose category could not be read yet (the carry read budget spent) is not recorded: a round is keyed on the head and job ids, so a row written now would stay `unknown` for good and hide an operator-only or outage red. The next stop reads the category (ci_carry_split caches what it read) and records then.
            kind = None
        if kind:
            fix: list[str] = []
            if kind == "push" and prev and prev.get("heads"):
                msgs = _git(root, "log", "--format=%B", "%s..%s" % (prev["heads"], tip))
                fix = L.fix_targets(msgs, L.red_names(prev))
            run_id = next((r.get("run") for r in red_rows if r.get("run")), None) or next(
                (_ctx_run(c) for c in contexts if _ctx_run(c)), None
            )
            row = L.build_row(
                rows,
                pr=pr,
                kind=kind,
                run_id=run_id,
                heads=tip,
                reds=reds,
                greens=greens,
                ids=ids,
                fix_target=fix,
                opened_at=info.get("created_at"),
                trigger="stop",
                now=now,
            )
            L.append_row(root, row)
            rows.append(row)
        v = L.verdict(rows, now=now)
        info["longred"] = L.render(v)
        out = v.as_dict()
        out["handover"] = L.handover_trigger(v)
        # The record rides `info` too, so every ci_trouble detail carries it and the handover contract (box B7) reads it there.
        info["longred_verdict"] = out
        return out
    except Exception as exc:
        # The red is still reported; the line says the long-red verdict is missing and why, instead of the status text simply lacking it.
        if isinstance(info, dict):
            info["longred"] = "long-red verdict unavailable (%s: %s)" % (type(exc).__name__, exc)
        return None


def ci_trouble(root, worklist, session_id, live_bg, ack_text, ref=None, owned=False, hold=False):
    """(state, detail) -- is the open PR in trouble nobody is on?

    A FINISHED round (green, red, or cancelled for want of a runner) also writes its one row to the landing ledger through ci_longred, and the long-red verdict rides `info["longred"]` (the line ci_rows_text prints) and `info["longred_verdict"]` (the record).

    state: unset | multi-session | no-pr | ok | pending | cancelled | watched | soft |
           carried | fixing | trouble | downgraded | unreadable

    `fixing` is a final red whose fix is committed locally on top of the red head while a push pipeline runs (fix_in_flight); ci_fixing_note renders the one-line report and no block budget is spent.

    `carried` is a final head whose every failed job failed only on findings `.ci/config/carried-reds.json` carries (ci_carry_split); its detail names them under `carried` and ci_carried_note renders the advisory. A red with any uncarried, unreadable or keyless failure stays `trouble`.

    `ok` is ci_gate's GREEN (CI Complete present and successful), not merely "nothing failed". `pending` is a head with no failure that is not green yet; it carries the info dict and blocks nothing. `cancelled` is a head whose blocking contexts were cancelled with nothing failing; its detail carries the attributed `cause` (ci_cancel_note renders it).

    THE ESCAPE, and why this one. A check that demands what a session cannot produce deadlocks it: one did exactly that for a whole night here, blocking every stop until morning. So there are TWO exits, and the second is unconditional:

      1. ACKNOWLEDGEMENT. Naming the failing job in the stop message (or in a
         `- [?] ... DEFAULT:` line) clears the block. You cannot type
         "Quality / Static" without having seen that it failed, so this is
         awareness, not a bypass -- and a `- [?]` is reported to the operator on
         every single stop, so a deferral cannot hide. The marker keeps each
         named job for this head commit: a later stop blocks only for a failed
         job nobody named yet, and lists those first. A new head clears the names.
      2. A HARD CEILING of CI_MAX_BLOCKS consecutive blocks per failure set.
         After that the same set can never block again; it downgrades to a loud
         report on the allowed stop. A bounded-N ceiling was chosen over
         "block until fixed" precisely because the failure may not be this
         session's to fix (another session's push, an infrastructure flake, a
         pre-existing red on a submodule harness), and over a silent bypass
         because the facts still have to reach the operator every stop.

    A NEW failure set (new head SHA, or a different set of failing jobs) re-arms the budget: a new red is worth interrupting for exactly once more.

    FOCUS MODE ARMS IT (agent/plans/PLAN-stop-hook-focus-mode.md section 3): the caller passes the focus's `ref` and `owned=True`. `--phase` is the session declaring the PR its own, which is the one fact the multi-session skip below could not know, so that skip does not apply. Both exits above still do.

    `hold` IS THE CALLER SAYING THIS STOP WILL NOT BLOCK ON THE RED (operator ruling 2026-10-13: a turbo batch building locally stands `ci-red` down, wl_checks.turbo_build_parks). A `trouble` verdict then leaves the block budget unspent and reports the count as it stands. Without that the stood-down stops would burn the CI_MAX_BLOCKS ceiling, and the red could never block once the batch completes. Acknowledgement and an already spent budget still read `downgraded`.
    """
    ref = ref or os.environ.get("WORKLIST_PUBLISH_REF", "")
    if not ref:
        return "unset", None  # not opted in: zero network cost, same as pr_body_freshness
    if not owned and not S.sole_live_session(worklist, session_id):
        # With a second live session, red may be their push, and nagging this session about someone else's work is the failure mode to avoid.
        return "multi-session", None
    tip = _git(root, "rev-parse", "origin/%s" % ref)
    if not tip:
        return "no-pr", "origin/%s" % ref
    cache_p, marker_p = cistate_path(worklist, session_id), cimark_path(worklist, session_id)
    cache: Any = None
    c = wl_gh.cache_load(cache_p)
    if c is not None and c.get("sha") == tip:
        # A FINAL cache that holds a failure gets the short TTL: a rerun (watchdog or operator) of that very job lands on the same SHA and the same run, and a 15 minute cache would keep reporting the superseded attempt's red long after the rerun went green.
        # `info` is a dict for a PR rollup but a plain string for the no-PR and error states ci_rollup also caches ("origin/<ref>"), so only a dict holds contexts.
        _cached_info = c.get("info")
        red_held = any(
            (x.get("conclusion") or "").upper() in CI_FAIL_CONCLUSIONS
            for x in (
                (_cached_info.get("contexts") if isinstance(_cached_info, dict) else None) or []
            )
        )
        ttl = CI_CACHE_FINAL_S if c.get("final") and not red_held else CI_CACHE_LIVE_S
        cache = c if wl_gh.cache_fresh(c, ttl, ttl) else None
    if cache is not None:
        state, info, steps = cache["state"], cache.get("info"), cache.get("steps") or {}
    else:
        state, info = ci_rollup(root, ref)
        steps = {}
    if state != "ok":
        if cache is None:
            _ci_cache_write(cache_p, tip, state, info, steps, final=(state == "no-pr"))
        return state, info
    live, hard, soft = ci_classify(info)
    if not hard and not soft:
        # "Nothing failed" is not "green": ci_gate() requires CI Complete (the 2026-10-02 false green). A head that is not green yet is `pending`, which the caller reports as nothing, and a cancel with nothing failing is attributed once (cached on this tip) and handed over as `cancelled`.
        gate = ci_gate(info)
        if gate["verdict"] == "green":
            _ci_cache_write(cache_p, tip, state, info, steps, final=True)
            ci_longred(root, info, tip, [])
            return "ok", info
        if gate["verdict"] == "red" and gate["cancelled"]:
            cause = steps.get("_cause") if isinstance(steps.get("_cause"), dict) else None
            if cause is None:
                cause = ci_cancel_cause(root, info, gate)
                steps["_cause"] = cause
            _ci_cache_write(cache_p, tip, state, info, steps, final=True)
            if (cause or {}).get("kind") == "runner-not-acquired":
                # GitHub gave the job no runner: an outside outage, recorded as a red round so the long-red retry gaps apply.
                ci_longred(
                    root,
                    info,
                    tip,
                    [],
                    extra_reds=[
                        {
                            "check": cause.get("job") or "(run)",
                            "category": "infra-likely",
                            "signature": "runner-not-acquired",
                        }
                    ],
                )
            return "cancelled", {
                "info": info,
                "hard": [],
                "soft": [],
                "live": False,
                "cause": cause,
            }
        _ci_cache_write(cache_p, tip, state, info, steps, final=False)
        return "pending", info
    watcher = ci_watch_armed(live_bg, hard + soft, info.get("sha") or tip)
    if watcher:
        # The operator's own condition, and deliberately NOT gated on the run still being live. A watch keyed to this run is a wake-up whether the run is finishing or already finished; the window where a RUNNING watch coexists with a final run is the seconds before its last iteration prints, and firing into that window is a false alarm, not diligence.
        _ci_cache_write(cache_p, tip, state, info, steps, final=not live)
        return "watched", {"info": info, "hard": hard, "soft": soft, "watcher": watcher}
    ci_steps(root, info, hard or soft, steps)
    # A red whose every finding is carried (.ci/config/carried-reds.json) is reported, not blocked on. Judged while the run is live too: the verdict is recomputed every stop the cache lets through, so a job that fails later turns it back into `trouble`.
    carried_rows = []
    if hard:
        hard, carried_rows = ci_carry_split(root, info, tip, hard, steps)
    _ci_cache_write(cache_p, tip, state, info, steps, final=not live)
    if not live:
        # A FINISHED round: one ledger row, and the long-red verdict rides the status text (ci_rows_text reads info["longred"]). Set after the cache write, so the verdict, which moves with the clock, is never served stale from it.
        # Only the reds that still block count: a finding `.ci/config/carried-reds.json` carries on purpose is reported as an advisory, so it must not start the wall-default or outage clocks.
        ci_longred(root, info, tip, hard)
    if not hard and carried_rows:
        return "carried", {
            "info": info,
            "hard": [],
            "soft": soft,
            "carried": carried_rows,
            "live": live,
        }
    if not hard:
        return "soft", {"info": info, "hard": hard, "soft": soft, "live": live}
    # A FIX ON ITS WAY stands the red down without spending the block budget, like `hold` (fix_in_flight says what counts). Only a final run: while it is live, more jobs may still fail that the local fix never saw.
    fixing = None if live else fix_in_flight(root, ref, tip, live_bg)
    if fixing:
        return "fixing", {
            "info": info,
            "hard": hard,
            "soft": soft,
            "live": live,
            "fixing": fixing,
            "carried": carried_rows,
        }
    mark = wl_gh.cache_load(marker_p) or {}
    before = set(mark.get("named") or ()) if mark.get("tip") == tip else set()
    # The longest name first, each taken out of the text once found: a job whose name continues another one's does not answer for it.
    low, acked = (ack_text or "").lower(), []
    for name in sorted((r["name"] for r in hard), key=len, reverse=True):
        if name.lower() in low:
            acked.append(name)
            low = low.replace(name.lower(), "\n")
    named = before | set(acked)
    for row in hard:
        row["named"] = row["name"] in before
    hard = sorted(hard, key=lambda r: r["name"] in named)
    memory = {"tip": tip, "named": sorted(named)}
    sig = hashlib.sha1(
        ("%s|%s" % (tip, ",".join(sorted(r["name"] for r in hard)))).encode("utf-8", "replace")
    ).hexdigest()[:12]
    blocks = int(mark.get("blocks") or 0) if mark.get("sig") == sig else 0
    detail = {
        "info": info,
        "hard": hard,
        "soft": soft,
        "live": live,
        "acked": [r["name"] for r in hard if r["name"] in named],
        "n": blocks,
        "carried": carried_rows,
    }
    if named != before:
        wl_gh.cache_write(marker_p, {**mark, **memory})
    if acked or blocks >= CI_MAX_BLOCKS or all(r["name"] in named for r in hard):
        return "downgraded", detail
    if hold:
        return "trouble", detail
    # Not a cache (no TTL), but written atomically like one: a half-written marker would reset the block budget.
    wl_gh.cache_write(marker_p, {"sig": sig, "blocks": blocks + 1, **memory})
    detail["n"] = blocks + 1
    return "trouble", detail


def prlink_path(worklist, session_id):
    return worklist.with_suffix(".prlink-%s" % (session_id or "unknown")[:8])


def pr_link(root, worklist, session_id, branch):
    """(nodes, error): every PR whose head is `branch`, newest update first, each {number, state, body, mergedAt, closedAt}.

    THE ONE PR READ of agent/plans/PLAN-stop-hook-one-plan-scope.md Design 1: a single GraphQL query over OPEN, MERGED and CLOSED, so the loop's scope (`wl_prscope.loop_state`) and focus mode's end (`focus_pr_end`) read the same node. Cached per branch for wl_standdown.FOCUS_PR_TTL_S in a `.prlink-<me8>` sidecar. A failed read returns ([], error) and is not cached, so the next stop asks again.
    """
    import wl_standdown

    branch = str(branch or "")
    if not branch:
        return [], "no branch to read a PR for"
    cache_p = prlink_path(worklist, session_id)
    cache = wl_gh.cache_load(cache_p) or {}
    hit = cache.get(branch)
    if isinstance(hit, dict):
        with contextlib.suppress(TypeError, ValueError):
            if time.time() - float(hit.get("t") or 0) <= wl_standdown.FOCUS_PR_TTL_S:
                return list(hit.get("nodes") or []), ""
    owner, name = repo_slug(root)
    if not owner:
        return [], "could not derive owner/name from remote.origin.url"
    query = (
        '{repository(owner:"%s",name:"%s"){pullRequests(headRefName:"%s",'
        "states:[OPEN,MERGED,CLOSED],first:5,orderBy:{field:UPDATED_AT,direction:DESC})"
        "{nodes{number state body mergedAt closedAt}}}}"
    ) % (owner, name, branch)
    data, err = wl_gh.call(["api", "graphql", "-f", "query=" + query], cwd=root)
    if err:
        return [], err
    try:
        nodes = data["data"]["repository"]["pullRequests"]["nodes"] or []
    except (KeyError, TypeError):
        return [], "graphql response had no pullRequests.nodes"
    nodes = [n for n in nodes if isinstance(n, dict)]
    now = time.time()
    # Entries past their TTL are dropped on write, so the sidecar holds the live branches only.
    fresh = {}
    with contextlib.suppress(TypeError, ValueError):
        fresh = {
            k: v
            for k, v in cache.items()
            if isinstance(v, dict) and now - float(v.get("t") or 0) <= wl_standdown.FOCUS_PR_TTL_S
        }
    fresh[branch] = {"t": now, "nodes": nodes}
    wl_gh.cache_write(cache_p, fresh)
    return nodes, ""


def focus_pr_end(root, worklist, session_id, focus):
    """(reason, error): "merged", "closed" or "" -- has the focus's PR finished? (agent/plans/PLAN-stop-hook-focus-mode.md section 3.)

    Read through `pr_link`, the one PR read (cached per branch for wl_standdown.FOCUS_PR_TTL_S), and only while focus is on. Only MERGED and CLOSED nodes count. The node must be the focus's PR number, or, while that is unknown, the newest one closed AFTER the focus began, so a reused branch name cannot end it. A failed read returns ("", error): focus continues (the 24-hour cap bounds a permanently blind check) and the caller reports it.
    """
    branch = str((focus or {}).get("branch") or "")
    if not branch:
        return "", ""
    nodes, err = pr_link(root, worklist, session_id, branch)
    if err:
        return "", err
    want = (focus or {}).get("pr")
    since = str((focus or {}).get("at") or "")
    hit = None
    for n in nodes:
        if str(n.get("state")).upper() not in ("MERGED", "CLOSED"):
            continue
        if want not in (None, "", 0):
            if str(n.get("number")) == str(want):
                hit = n
                break
            continue
        closed = str(n.get("mergedAt") or n.get("closedAt") or "")
        # Both are ISO8601 UTC seconds with a Z (C.stamp_now and GitHub's DateTime), so text order is time order.
        if closed and closed >= since:
            hit = n
            break
    if hit is None:
        return "", ""
    return ("merged" if str(hit.get("state")).upper() == "MERGED" else "closed"), ""


def _ci_cache_write(path, sha, state, info, steps, final):
    wl_gh.cache_write(
        path,
        {
            "sha": sha,
            "at": time.time(),
            "state": state,
            "info": info,
            "steps": steps,
            "final": bool(final),
        },
    )


def ci_rows_text(rows, _info):
    """One line per failing job, plus the tracer command that reads its failing step (it fetches the log with the ANSI flag `gh` needs and caches it once the job is complete)."""
    out = []
    for r in rows[:6]:
        bits = ["    %s  %s" % (r["name"], r["conclusion"])]
        if r.get("step"):
            bits.append("(failing step: %s)" % r["step"])
        if r.get("run"):
            bits.append(
                "run %s%s" % (r["run"], " attempt %s" % r["attempt"] if r.get("attempt") else "")
            )
        if r.get("named"):
            bits.append("(named before on this head)")
        out.append("  ".join(bits))
        if r.get("job"):
            out.append("        .ci/scripts/ci/ci-trace.py --job %s --errors" % r["job"])
        elif r.get("url"):
            out.append("        %s" % r["url"])
        carry = r.get("carry") or {}
        if carry.get("verdict") in ("real", "unreadable") and carry.get("why"):
            # WHY THIS RED IS NOT A CARRIED ONE, so a carry that stopped matching (a new key, a corrupt file) is named rather than inferred.
            out.append("        not carried: %s" % carry["why"])
    # THE LONG-RED VERDICT (wl_longred), set by ci_longred on a finished round.
    longred = _info.get("longred") if isinstance(_info, dict) else ""
    if longred:
        out.append("    %s" % longred)
    return "\n".join(out)


def ci_rows_line(rows, cap=6):
    """The failing jobs as ONE line, for a red that is reported and not blocked on: per job its name, conclusion, failing step, run id with attempt, and the job id `ci-trace.py --job <id> --errors` takes. At most `cap` jobs, then "+N more"."""
    out = []
    for r in rows[:cap]:
        bits = ["%s %s" % (r["name"], r["conclusion"])]
        if r.get("step"):
            bits.append("failing step: %s" % r["step"])
        if r.get("run"):
            bits.append(
                "run %s%s" % (r["run"], " attempt %s" % r["attempt"] if r.get("attempt") else "")
            )
        if r.get("job"):
            bits.append("job %s" % r["job"])
        out.append(", ".join(bits))
    if len(rows) > cap:
        out.append("+%d more" % (len(rows) - cap))
    return "; ".join(out)


def submodule_pointer_moves(root):
    """[(path, recorded_sha, worktree_sha, where)] for dirty gitlinks.

    DELIBERATELY LOCAL. Every fact here comes from git in the working tree, so this check cannot go "unreadable" on a network failure the way the PR freshness check can. `where` is the containing-remote-branch summary, which is the fact that actually decides the call: a pointer on the submodule's default branch is an ordinary bump, while one that exists only on a feature branch
    adds that branch's PR to this PR's merge chain.

    `git submodule status` marks a checked-out commit that differs from the index with a leading '+'. That is precisely the state a blind `git add -A` would convert into a committed dependency change.
    """
    out = _git(root, "submodule", "status", "--cached")
    if not out:
        return []
    moves = []
    for line in out.splitlines():
        if not line.startswith("+"):
            continue
        parts = line[1:].split()
        if len(parts) < 2:
            continue
        recorded, path = parts[0], parts[1]
        sub = pathlib.Path(root) / path
        live = _git(sub, "rev-parse", "HEAD") or "?"
        # --contains over REMOTE branches only: a local-only branch proves nothing about what CI can fetch.
        refs = _git(sub, "branch", "-r", "--contains", live) or ""
        names = [r.strip().lstrip("* ") for r in refs.splitlines() if r.strip()]
        names = [n for n in names if "->" not in n]
        head = _git(sub, "symbolic-ref", "--quiet", "refs/remotes/origin/HEAD") or ""
        default = head.rsplit("/", 1)[-1] if head else "main"
        on_default = any(n == "origin/%s" % default for n in names)
        if not names:
            where = "NOT PUSHED to any remote branch, so CI cannot fetch it"
        elif on_default:
            where = "on origin/%s (an ordinary bump)" % default
        else:
            where = (
                "only on %s, NOT on origin/%s, so this adds that branch's PR to the merge chain"
                % (
                    ", ".join(names[:3]),
                    default,
                )
            )
        moves.append((path, recorded[:9], live[:9], where))
    return moves


def _selftest():
    """Controls for ci_classify. Run: wl_ci.py --selftest

    Narrow on purpose: ci_classify is pure (info dict in, (live, hard, soft) out), so this proves the CI_NONBLOCKING_CONTEXTS filter on synthetic fixtures shaped like the real GraphQL contexts, not a live API read.
    """
    import wl_common

    check = wl_common.Checker()

    verdict_only = {
        "rollup": "SUCCESS",
        "contexts": [
            {
                "status": "COMPLETED",
                "conclusion": "FAILURE",
                "name": "CI Verdict",
                "databaseId": 1,
                "checkSuite": {"workflowRun": {"databaseId": 1}},
                "detailsUrl": "https://example/1",
            }
        ],
    }
    live, hard, soft = ci_classify(verdict_only)
    check(
        "THE REAL 2026-08-30 DEFECT SHAPE: a head whose ONLY context is a failing "
        "non-blocking 'CI Verdict' is not live and has no hard failures",
        live is False and hard == [] and soft == [],
        "live=%r hard=%r soft=%r" % (live, hard, soft),
    )

    verdict_plus_real_failure = {
        "rollup": "SUCCESS",
        "contexts": [
            verdict_only["contexts"][0],
            {
                "status": "COMPLETED",
                "conclusion": "FAILURE",
                "name": "Quality / Code",
                "databaseId": 2,
                "checkSuite": {"workflowRun": {"databaseId": 2}},
                "detailsUrl": "https://example/2",
            },
        ],
    }
    live, hard, soft = ci_classify(verdict_plus_real_failure)
    check(
        "REGRESSION CONTROL: a genuine failure beside CI Verdict is "
        "still reported, and CI Verdict is not swallowed into it",
        hard == [] or all(r["name"] != "CI Verdict" for r in hard),
        "hard=%r" % (hard,),
    )
    check(
        "REGRESSION CONTROL: the genuine failure IS the one hard failure",
        [r["name"] for r in hard] == ["Quality / Code"],
        "hard=%r" % (hard,),
    )

    verdict_plus_pending = {
        "rollup": "SUCCESS",
        "contexts": [
            verdict_only["contexts"][0],
            {"status": "IN_PROGRESS", "conclusion": "", "name": "Stage Artifacts"},
        ],
    }
    live, hard, soft = ci_classify(verdict_plus_pending)
    check(
        "CONTROL: a genuinely in-flight job beside CI Verdict still "
        "reads as live, and CI Verdict contributes nothing either way",
        live is True and hard == [],
        "live=%r hard=%r" % (live, hard),
    )

    status_context_verdict = {
        "rollup": "SUCCESS",
        "contexts": [
            {
                "__typename": "StatusContext",
                "state": "FAILURE",
                "context": "CI Verdict",
                "targetUrl": "https://example/3",
            }
        ],
    }
    live, hard, soft = ci_classify(status_context_verdict)
    check(
        "CONTROL: the filter matches on EITHER shape (StatusContext.context "
        "or CheckRun.name), since GitHub can post it as either",
        live is False and hard == [] and soft == [],
        "live=%r hard=%r soft=%r" % (live, hard, soft),
    )

    unrelated_verdict_named_job = {
        "rollup": "SUCCESS",
        "contexts": [
            {
                "status": "COMPLETED",
                "conclusion": "FAILURE",
                "name": "Verdict Gate",
                "databaseId": 4,
                "checkSuite": {"workflowRun": {"databaseId": 4}},
                "detailsUrl": "https://example/4",
            }
        ],
    }
    live, hard, soft = ci_classify(unrelated_verdict_named_job)
    check(
        "CONTROL: an EXACT match only -- a differently-named job that merely "
        "contains the word 'Verdict' is not swallowed by the filter",
        [r["name"] for r in hard] == ["Verdict Gate"],
        "hard=%r" % (hard,),
    )

    # ---- ci_gate: the GREEN rule (PLAN-ci-verdict box A).
    def run_ctx(name, status="COMPLETED", conclusion="SUCCESS", run=36953549081, workflow=None):
        wr = {"databaseId": run}
        if workflow:
            wr["workflow"] = {"name": workflow}
        return {
            "__typename": "CheckRun",
            "name": name,
            "status": status,
            "conclusion": conclusion,
            "databaseId": abs(hash(name)) % 10**9,
            "checkSuite": {"workflowRun": wr},
        }

    false_green = {
        "rollup": "SUCCESS",
        "truncated": False,
        "contexts": [run_ctx("OBS Mirror (opensuse-16.0)", run=36953548680)],
    }
    g = ci_gate(false_green)
    check(
        "THE 2026-10-02 FALSE GREEN: only a side workflow's contexts registered, all green -> "
        "running, never green, and the reason names CI Complete",
        g["verdict"] == "running" and "CI Complete" in g["reason"] and g["ci_complete"] == "absent",
        "gate=%r" % (g,),
    )
    full_ctx = [run_ctx("Quality / Code"), run_ctx("CI Complete")]
    full = {"rollup": "SUCCESS", "truncated": False, "contexts": full_ctx}
    check(
        "CONTROL: CI Complete present and successful -> green", ci_gate(full)["verdict"] == "green"
    )
    check(
        "CONTROL: a truncated read is no-verdict, never green",
        ci_gate(dict(full, truncated=True, total=400))["verdict"] == "no-verdict",
    )
    side = dict(
        full,
        contexts=[
            *full_ctx,
            run_ctx(
                "VM Bake (oracle-10)",
                conclusion="CANCELLED",
                run=39388259580,
                workflow="CI - VM Bake",
            ),
        ],
    )
    g = ci_gate(side)
    check(
        "THE 2026-10-20 FALSE RED: a cancelled job of another workflow's run beside a green "
        "Console CI run -> green, and the cancelled job is named in side_cancelled",
        g["verdict"] == "green"
        and [x["name"] for x in g["side_cancelled"]] == ["VM Bake (oracle-10)"],
        "gate=%r" % (g,),
    )
    own = dict(
        full,
        contexts=[
            *full_ctx,
            run_ctx("Build (Renet)", conclusion="CANCELLED", workflow=CONSOLE_CI_WORKFLOW),
        ],
    )
    check(
        "CONTROL: a cancelled job of the Console CI run itself is still red",
        ci_gate(own)["verdict"] == "red",
    )
    # review cec1447f.1: a cancelled Console CI run has no CI Complete, and a side workflow with MORE contexts must not turn its cancel into a side one.
    no_complete = {
        "rollup": "FAILURE",
        "truncated": False,
        "contexts": [
            run_ctx("Build (Renet)", conclusion="CANCELLED", run=7, workflow=CONSOLE_CI_WORKFLOW),
            *[run_ctx("VM Bake (%d)" % i, run=8, workflow="CI - VM Bake") for i in range(3)],
        ],
    }
    g = ci_gate(no_complete)
    check(
        "CONTROL: a cancelled Console CI job without CI Complete beside a larger side run is "
        "still red, never moved to side_cancelled",
        g["verdict"] == "red" and not g["side_cancelled"],
        "gate=%r" % (g,),
    )
    many = [{"name": "Job %d" % i, "run": 8} for i in range(7)]
    note = side_cancel_note(many)
    check(
        "side_cancel_note: seven side cancels name five and count the other two out loud",
        note.startswith("7 job(s)")
        and "Job 4" in note
        and "Job 5" not in note
        and note.endswith("(+2 more)"),
        note,
    )
    check(
        "side_cancel_note: five or fewer name all with no '+more', and a long name is cut",
        "more" not in side_cancel_note(many[:5])
        and len(side_cancel_note([{"name": "x" * 500, "run": 1}])) < 200
        and side_cancel_note([]) == "",
    )
    unnamed = dict(full, contexts=[*full_ctx, run_ctx("X", conclusion="CANCELLED", run=9)])
    check(
        "CONTROL: a cancelled context whose workflow the read did not carry stays red",
        ci_gate(unnamed)["verdict"] == "red",
    )
    check(
        "CONTROL: a read of another workflow's own run (require_complete=False) counts its cancel",
        ci_gate(side, require_complete=False)["verdict"] == "red",
    )
    verdict_live = dict(
        full,
        rollup="PENDING",
        contexts=[
            *full_ctx,
            run_ctx("Publish CI Verdict", conclusion="FAILURE", run=1),
            run_ctx("CI Verdict", status="IN_PROGRESS", conclusion=None, run=2),
        ],
    )
    g = ci_gate(verdict_live)
    check(
        "CONTROL: Publish CI Verdict failing and CI Verdict in flight (GitHub rollup PENDING) is "
        "still green -- neither is live, neither is hard",
        g["verdict"] == "green" and not g["live"] and not g["hard"],
        "gate=%r" % (g,),
    )
    review_red = dict(
        full,
        contexts=[*full_ctx, run_ctx("Review Complete", conclusion="FAILURE", run=3)],
    )
    g = ci_gate(review_red)
    check(
        "operator ruling 2026-10-03: CI Complete green with Review Complete failing is red -- "
        "Review Complete is a required check again, and it is the one hard failure",
        g["verdict"] == "red" and [r["name"] for r in g["hard"]] == ["Review Complete"],
        "gate=%r" % (g,),
    )
    review_pending = dict(
        full,
        rollup="PENDING",
        contexts=[
            *full_ctx,
            run_ctx("Review Complete", status="IN_PROGRESS", conclusion=None, run=3),
        ],
    )
    g = ci_gate(review_pending)
    check(
        "operator ruling 2026-10-03: CI Complete green with Review Complete in flight is running",
        g["verdict"] == "running" and g["live"] and not g["hard"],
        "gate=%r" % (g,),
    )
    review_jobs = dict(
        full,
        rollup="PENDING",
        contexts=[
            *full_ctx,
            run_ctx("Claude Review", status="IN_PROGRESS", conclusion=None, run=4),
            run_ctx("Review Status", conclusion="FAILURE", run=5),
        ],
    )
    g = ci_gate(review_jobs)
    check(
        "CONTROL: CI Complete green with Review Status failing and Claude Review in flight is "
        "green -- the review's jobs report through Review Complete, never on their own",
        g["verdict"] == "green" and not g["live"] and not g["hard"],
        "gate=%r" % (g,),
    )
    review_gate_red = dict(
        full,
        contexts=[*full_ctx, run_ctx("Review Gate", conclusion="FAILURE")],
    )
    g = ci_gate(review_gate_red)
    check(
        "CONTROL: a failing Review Gate (a real Console CI job) still reads red",
        g["verdict"] == "red" and [r["name"] for r in g["hard"]] == ["Review Gate"],
        "gate=%r" % (g,),
    )
    cancelled = dict(
        full,
        contexts=[run_ctx("Quality / Code"), run_ctx("E2E / x", conclusion="CANCELLED")],
    )
    g = ci_gate(cancelled)
    check(
        "a cancelled blocking context with nothing failing is red and names its run",
        g["verdict"] == "red" and g["cancelled"][0]["run"] == 36953549081,
        "gate=%r" % (g,),
    )
    check(
        "CONTROL: require_complete=False (a Release run) is green without CI Complete",
        ci_gate(false_green, require_complete=False)["verdict"] == "green",
    )
    check(
        "ci_cancel_note stays SILENT on an unattributed cancel (test_122) and speaks on a budget one",
        ci_cancel_note({"info": cancelled, "cause": {"kind": "unknown"}}) == ""
        and "watchdog-budget"
        in ci_cancel_note(
            {"info": cancelled, "cause": {"kind": "watchdog-budget", "detail": "'x' ran 21m"}}
        ),
    )

    return check.verdict("ci")


if __name__ == "__main__":
    sys.exit(_selftest() if "--selftest" in sys.argv else 0)
