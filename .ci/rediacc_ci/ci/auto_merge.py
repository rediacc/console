"""ops-auto-merge.yml's judge: GitHub merges the one ready console PR once every required check is green (merge groups MG8, design D5, ruling R1).

Order, each step refusing before anything moves where it can:

1. Exactly one open, non-draft `MMDD-N` PR against main. None is a no-op; two refuse (one live PR per tree, CLAUDE.md rule 1).
2. The head contains origin/main. When it does not, `Submodules Landed` is posted pending with "rebase onto main" and nothing else moves.
3. Every gitlink at the head is compared with its submodule's main through the API. A diverged one refuses the whole PR before any submodule moves, with a failing `Submodules Landed` naming it.
4. `.ci/config/merge-loop.json` `auto_merge`. False posts `Submodules Landed` success with how many gitlinks are not on main yet and moves nothing: the status is posted whatever the flag says, so making it a required check never blocks a merge while the loop is off. A file that cannot be read refuses by name.
5. CI Complete, Review Complete and VM Receipt are each green on the head. A pending, absent or red one (a SKIPPED check is not green) posts `Submodules Landed` pending naming it and moves nothing.
6. The fast-forwardable submodule mains move (`PATCH .../git/refs/heads/main`, force false).
7. Auto-merge is enabled through the GraphQL `enablePullRequestAutoMerge` mutation (REBASE), then `Submodules Landed` is posted success.

NEVER `gh pr merge`. The token is the `rediacc-ci-cd` App's, a bypass actor on the main ruleset, and `gh pr merge --auto` falls back to an immediate merge on a CLEAN PR, which for a bypass actor skips the checks (coordinator ruling 2026-12-05). The mutation only ever enables auto-merge, and GitHub refuses it on a CLEAN PR ("clean status"); enabling it BEFORE posting the required `Submodules Landed` success is what keeps the PR blocked at that instant, so the mutation is accepted and the merge waits for the status.

The workflow runs this from the DEFAULT BRANCH checkout; the PR head is fetched as an object to read, never checked out or executed. Every gh call goes through `rediacc_ci.core.gh_retry`, so a transient 5xx is retried and any other failure is a named refusal, never an empty answer. The commit status is posted with $STATUS_TOKEN when it is set (the job's GITHUB_TOKEN, whose events trigger no workflow, so the status cannot loop back into this one). The narrative goes to stderr; the exit code is the verdict (0: enabled or waiting, 1: refused or broken).

`--enable --pr <n>` is the local fallback: the same mutation for PR <n>, run with the caller's own gh login.
"""

from __future__ import annotations

import json
import os
import posixpath
import re
import subprocess
import sys
from collections.abc import Callable
from typing import TYPE_CHECKING

from rediacc_ci import log, paths
from rediacc_ci.core import gh_retry, ghx
from rediacc_ci.well_known import GH_ORIGIN

if TYPE_CHECKING:
    import pathlib

CONFIG_REL = ".ci/config/merge-loop.json"
FLAG = "auto_merge"
REQUIRED = ("CI Complete", "Review Complete", "VM Receipt")
CONTEXT = "Submodules Landed"
BEHIND_TEXT = "rebase onto main"
BASE = "main"
REMOTE = "origin"
# The one live branch's shape (.claude/rediacc_hooks/commit_policy.py BRANCH_SHAPE); only such a head is the console PR.
BRANCH_SHAPE = re.compile(r"^[0-9]{4}-[0-9]+$")
GITHUB_URL = re.compile(
    r"^(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)([^/]+/[^/]+?)(?:\.git)?/?$"
)
# A commit status description is capped at 140 characters by GitHub.
DESCRIPTION_MAX = 140

Gh = Callable[..., ghx.GhResult]
Git = Callable[[list[str]], "tuple[int, str]"]


class RefusedError(RuntimeError):
    """A step refused; the message names the step and the fact."""


def load_flag(root: pathlib.Path, flag: str) -> bool:
    """The boolean `flag` of merge-loop.json. A missing, unparsable or non-boolean entry refuses: reading it as false would make a broken config look like a switched-off loop."""
    path = root / CONFIG_REL
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        message = "%s cannot be read (%s: %s)" % (CONFIG_REL, type(exc).__name__, exc)
        raise RefusedError(message) from exc
    value = data.get(flag) if isinstance(data, dict) else None
    if not isinstance(value, bool):
        message = "%s holds no boolean %r (got %r)" % (CONFIG_REL, flag, value)
        raise RefusedError(message)
    return value


def _default_gh(args: list[str], env=None) -> ghx.GhResult:
    return gh_retry.gh(args, env=env)


ENABLE_MUTATION = (
    "mutation($id: ID!) { enablePullRequestAutoMerge(input: {pullRequestId: $id, mergeMethod: REBASE})"
    " { pullRequest { number autoMergeRequest { enabledAt mergeMethod } } } }"
)


def enable_auto_merge(gh: Gh, node_id: str, number: str) -> None:
    """Enable auto-merge (REBASE) on the PR whose GraphQL node id is `node_id`. A GraphQL error in an exit-0 body, or an answer naming no auto-merge request, refuses."""
    what = "enabling auto-merge on PR #%s" % number
    answer = gh_json(
        gh, ["api", "graphql", "-f", "query=%s" % ENABLE_MUTATION, "-f", "id=%s" % node_id], what
    )
    errors = answer.get("errors") if isinstance(answer, dict) else None
    if errors:
        text = "; ".join(str(e.get("message") if isinstance(e, dict) else e) for e in errors)
        message = "%s: GitHub answered %s" % (what, text[:300])
        raise RefusedError(message)
    pr = (
        ((answer.get("data") or {}).get("enablePullRequestAutoMerge") or {}).get("pullRequest")
        if isinstance(answer, dict)
        else None
    )
    if not isinstance(pr, dict) or not pr.get("autoMergeRequest"):
        message = "%s: GitHub answered with no auto-merge request" % what
        raise RefusedError(message)


def _default_git(root: pathlib.Path) -> Git:
    def git(args: list[str]) -> tuple[int, str]:
        done = subprocess.run(
            ["git", "-C", str(root), *args],
            capture_output=True,
            text=True,
            check=False,
            timeout=120,
        )
        return done.returncode, done.stdout if done.returncode == 0 else done.stderr

    return git


def gh_json(gh: Gh, args: list[str], what: str):
    """The parsed answer of `gh <args>`, refusing with `what` and gh's stderr when the call failed or printed no JSON."""
    result = gh(args)
    if not result.ok:
        message = "%s: gh failed (rc %d): %s" % (
            what,
            result.returncode,
            result.stderr.strip()[:300],
        )
        raise RefusedError(message)
    try:
        return json.loads(result.stdout_raw or "")
    except ValueError as exc:
        message = "%s: gh printed no JSON" % what
        raise RefusedError(message) from exc


def console_prs(gh: Gh, repo: str) -> list[dict]:
    """The open `MMDD-N` PRs against main."""
    rows = gh_json(
        gh,
        [
            "pr",
            "list",
            "--repo",
            repo,
            "--state",
            "open",
            "--base",
            BASE,
            "--limit",
            "100",
            "--json",
            "number,isDraft,headRefName,headRefOid",
        ],
        "listing the open PRs",
    )
    if not isinstance(rows, list):
        message = "listing the open PRs: gh printed no list"
        raise RefusedError(message)
    return [
        r
        for r in rows
        if isinstance(r, dict) and BRANCH_SHAPE.match(str(r.get("headRefName") or ""))
    ]


def check_states(rollup) -> dict[str, str]:
    """`{name: green|pending|red}` for each check in a statusCheckRollup. Several entries of one name fold to the worst."""
    rank = {"green": 0, "pending": 1, "red": 2}
    states: dict[str, str] = {}
    for row in rollup or []:
        if not isinstance(row, dict):
            continue
        if row.get("__typename") == "StatusContext" or "context" in row:
            name = row.get("context")
            state = {"SUCCESS": "green", "PENDING": "pending", "EXPECTED": "pending"}.get(
                str(row.get("state") or "").upper(), "red"
            )
        else:
            name = row.get("name")
            if str(row.get("status") or "").upper() != "COMPLETED":
                state = "pending"
            else:
                state = "green" if str(row.get("conclusion") or "").upper() == "SUCCESS" else "red"
        if name:
            prior = states.get(name)
            states[name] = state if prior is None or rank[state] > rank[prior] else prior
    return states


def slug(url: str, repo: str) -> str | None:
    """`owner/name` of a GitHub submodule url; a relative url resolves against `repo`. None for a host that is not GitHub."""
    if url.startswith(("../", "./")):
        owner_path = posixpath.normpath(posixpath.join(repo, url))
        return owner_path.removesuffix(".git")
    match = GITHUB_URL.match(url.strip())
    return match.group(1) if match else None


def gitlinks(git: Git, head: str, repo: str) -> list[tuple[str, str, str]]:
    """`[(path, sha, owner/name)]` for every gitlink of `head`, sorted by path. A gitlink .gitmodules does not map to a GitHub repository refuses."""
    rc, text = git(["ls-tree", "-r", "-z", head])
    if rc != 0:
        message = "reading the gitlinks of %s: git ls-tree failed: %s" % (
            head[:12],
            text.strip()[:300],
        )
        raise RefusedError(message)
    links = {}
    for entry in text.split("\0"):
        meta, _tab, path = entry.partition("\t")
        parts = meta.split()
        if len(parts) == 3 and parts[0] == "160000":
            links[path] = parts[2]
    if not links:
        return []
    rc, text = git(
        [
            "config",
            "--blob",
            "%s:.gitmodules" % head,
            "--get-regexp",
            r"^submodule\..*\.(path|url)$",
        ]
    )
    if rc != 0:
        message = "reading .gitmodules at %s failed: %s" % (head[:12], text.strip()[:300])
        raise RefusedError(message)
    by_name: dict[str, dict[str, str]] = {}
    for line in text.splitlines():
        key, _sp, value = line.partition(" ")
        name, _dot, field = key[len("submodule.") :].rpartition(".")
        by_name.setdefault(name, {})[field] = value.strip()
    urls = {v.get("path"): v.get("url") for v in by_name.values()}
    out = []
    for path, sha in sorted(links.items()):
        target = slug(urls.get(path) or "", repo)
        if target is None:
            message = "the gitlink %s has no GitHub url in .gitmodules (%r)" % (
                path,
                urls.get(path),
            )
            raise RefusedError(message)
        out.append((path, sha, target))
    return out


def post_status(gh: Gh, repo: str, sha: str, state: str, description: str, env) -> None:
    args = [
        "api",
        "-X",
        "POST",
        "repos/%s/statuses/%s" % (repo, sha),
        "-f",
        "state=%s" % state,
        "-f",
        "context=%s" % CONTEXT,
        "-f",
        "description=%s" % description[:DESCRIPTION_MAX],
    ]
    run_id = env.get("GITHUB_RUN_ID")
    if run_id:
        server = env.get("GITHUB_SERVER_URL") or GH_ORIGIN
        args += ["-f", "target_url=%s/%s/actions/runs/%s" % (server, repo, run_id)]
    token = env.get("STATUS_TOKEN")
    status_env = {**os.environ, "GH_TOKEN": token} if token else None
    result = gh(args, env=status_env)
    if not result.ok:
        message = "posting %s %s on %s: gh failed (rc %d): %s" % (
            CONTEXT,
            state,
            sha[:12],
            result.returncode,
            result.stderr.strip()[:300],
        )
        raise RefusedError(message)


def judge(root: pathlib.Path, gh: Gh, git: Git, env) -> int:
    repo = env.get("GITHUB_REPOSITORY") or ""
    if not repo:
        message = "GITHUB_REPOSITORY is not set, so the repository is unknown"
        raise RefusedError(message)
    on = load_flag(root, FLAG)
    prs = console_prs(gh, repo)
    ready = [p for p in prs if not p.get("isDraft")]
    if not ready:
        log.info(
            "no non-draft MMDD-N PR is open (%d draft(s)), so nothing merges"
            % (len(prs) - len(ready))
        )
        return 0
    if len(ready) > 1:
        message = (
            "%d non-draft MMDD-N PRs are open (%s); one live PR is the rule, so none is merged"
            % (
                len(ready),
                ", ".join("#%s %s" % (p.get("number"), p.get("headRefName")) for p in ready),
            )
        )
        raise RefusedError(message)
    pr = ready[0]
    number, head = str(pr.get("number")), str(pr.get("headRefOid") or "")
    view = gh_json(
        gh,
        ["pr", "view", number, "--repo", repo, "--json", "id,statusCheckRollup,headRefOid,isDraft"],
        "reading the checks of PR #%s" % number,
    )
    if not isinstance(view, dict) or view.get("headRefOid") != head or view.get("isDraft"):
        log.info(
            "PR #%s moved while it was read (head or draft state changed), so this run stops"
            % number
        )
        return 0
    rc, text = git(
        [
            "fetch",
            "--quiet",
            "--no-tags",
            REMOTE,
            "+refs/heads/%s:refs/remotes/%s/%s" % (BASE, REMOTE, BASE),
            head,
        ]
    )
    if rc != 0:
        message = "git fetch of %s/%s and the head %s failed: %s" % (
            REMOTE,
            BASE,
            head[:12],
            text.strip()[:300],
        )
        raise RefusedError(message)
    rc, _ = git(["merge-base", "--is-ancestor", "refs/remotes/%s/%s" % (REMOTE, BASE), head])
    if rc != 0:
        post_status(gh, repo, head, "pending", BEHIND_TEXT, env)
        log.info(
            "PR #%s: the head %s lacks %s/%s, so %s is pending (%s)"
            % (number, head[:12], REMOTE, BASE, CONTEXT, BEHIND_TEXT)
        )
        return 0
    links = gitlinks(git, head, repo)
    moves, refused = [], []
    for path, sha, target in links:
        answer = gh_json(
            gh,
            ["api", "repos/%s/compare/%s...%s" % (target, BASE, sha)],
            "comparing %s main with the gitlink %s" % (target, sha[:12]),
        )
        status = answer.get("status") if isinstance(answer, dict) else None
        if status == "ahead":
            moves.append((path, sha, target))
        elif status in ("identical", "behind"):
            continue
        else:
            refused.append("%s (%s %s from main)" % (path, sha[:12], status))
    if refused:
        text = "not a fast-forward: %s" % ", ".join(refused)
        post_status(gh, repo, head, "failure", text, env)
        message = (
            "PR #%s: submodule main cannot fast-forward to %s, so nothing moved and it is not merged"
            % (number, ", ".join(refused))
        )
        raise RefusedError(message)
    if not on:
        text = "auto_merge off: %d of %d gitlink(s) not on submodule main yet, moved by hand" % (
            len(moves),
            len(links),
        )
        post_status(gh, repo, head, "success", text, env)
        log.info(
            "%s %s is false: PR #%s %s posted success (%s); nothing moved"
            % (CONFIG_REL, FLAG, number, CONTEXT, text)
        )
        return 0
    states = check_states(view.get("statusCheckRollup"))
    red = [name for name in REQUIRED if states.get(name) == "red"]
    if red:
        post_status(gh, repo, head, "pending", "waits on red: %s" % ", ".join(red), env)
        log.info(
            "PR #%s: %s is red at %s, so it is not merged" % (number, ", ".join(red), head[:12])
        )
        return 0
    waiting = [
        "%s is %s" % (name, states.get(name) or "absent")
        for name in REQUIRED
        if states.get(name) != "green"
    ]
    if waiting:
        post_status(gh, repo, head, "pending", "waits: %s" % "; ".join(waiting), env)
        log.info("PR #%s waits: %s" % (number, "; ".join(waiting)))
        return 0
    for path, sha, target in moves:
        result = gh(
            [
                "api",
                "-X",
                "PATCH",
                "repos/%s/git/refs/heads/%s" % (target, BASE),
                "-f",
                "sha=%s" % sha,
                "-F",
                "force=false",
            ]
        )
        if not result.ok:
            post_status(gh, repo, head, "failure", "fast-forward of %s failed" % path, env)
            message = "fast-forwarding %s main to %s failed (rc %d): %s" % (
                target,
                sha[:12],
                result.returncode,
                result.stderr.strip()[:300],
            )
            raise RefusedError(message)
        log.info("%s main fast-forwarded to the gitlink %s (%s)" % (target, sha[:12], path))
    landed = "%d submodule main(s) fast-forwarded to the head gitlinks" % len(moves)
    node_id = str(view.get("id") or "")
    if not node_id:
        post_status(gh, repo, head, "success", landed, env)
        message = "gh named no node id for PR #%s, so auto-merge was not enabled" % number
        raise RefusedError(message)
    try:
        enable_auto_merge(gh, node_id, number)
    except RefusedError:
        # The submodules did land; the status says so, and the refusal names why the merge was not enabled.
        post_status(gh, repo, head, "success", landed, env)
        raise
    post_status(gh, repo, head, "success", landed, env)
    log.info(
        "PR #%s: required checks green, %d of %d submodule(s) fast-forwarded, auto-merge enabled"
        % (number, len(moves), len(links))
    )
    return 0


def cmd_enable(number: str, gh: Gh | None = None) -> int:
    """`--enable --pr <n>`: the local fallback, the same mutation for PR <n> with the caller's gh login."""
    gh = gh or _default_gh
    if not number.isdigit():
        log.error("--pr takes a PR number, not %r" % number)
        return 2
    try:
        view = gh_json(
            gh, ["pr", "view", number, "--json", "id,isDraft,state"], "reading PR #%s" % number
        )
        if not isinstance(view, dict) or view.get("state") != "OPEN" or view.get("isDraft"):
            message = "PR #%s is %s%s, so auto-merge is not enabled" % (
                number,
                (view or {}).get("state") if isinstance(view, dict) else "unreadable",
                " (draft)" if isinstance(view, dict) and view.get("isDraft") else "",
            )
            raise RefusedError(message)
        enable_auto_merge(gh, str(view.get("id") or ""), number)
    except RefusedError as exc:
        log.error("auto-merge refused: %s" % exc)
        return 1
    log.info("PR #%s: auto-merge (rebase) enabled" % number)
    return 0


def run(root: pathlib.Path, *, gh: Gh | None = None, git: Git | None = None, env=None) -> int:
    try:
        return judge(
            root, gh or _default_gh, git or _default_git(root), os.environ if env is None else env
        )
    except RefusedError as exc:
        log.error("auto-merge refused: %s" % exc)
        return 1


FLAGS = ("auto_merge", "promote_draft")


def cmd_enabled(root: pathlib.Path, flag: str, env=None) -> int:
    """`--enabled <flag>`: append `on=true|false` to $GITHUB_OUTPUT, so a workflow mints no token while its loop is off (the merge App may not exist yet). An unreadable config refuses rather than reading as off."""
    env = os.environ if env is None else env
    if flag not in FLAGS:
        log.error("--enabled takes one of %s, not %r" % (", ".join(FLAGS), flag))
        return 2
    try:
        on = load_flag(root, flag)
    except RefusedError as exc:
        log.error(str(exc))
        return 1
    line = "on=%s\n" % ("true" if on else "false")
    out = env.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a", encoding="utf-8") as handle:
            handle.write(line)
    sys.stdout.write(line)
    log.info(
        "%s %s is %s" % (CONFIG_REL, flag, "true" if on else "false, so this workflow does nothing")
    )
    return 0


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) == 3 and args[0] == "--enable" and args[1] == "--pr":
        return cmd_enable(args[2])
    if len(args) == 2 and args[0] == "--enabled":
        return cmd_enabled(paths.repo_root(), args[1])
    if args:
        log.error(
            "usage: PYTHONPATH=.ci python3 -m rediacc_ci.ci.auto_merge [--enabled auto_merge|promote_draft | --enable --pr <n>] (reads GITHUB_REPOSITORY)"
        )
        return 2
    return run(paths.repo_root())


if __name__ == "__main__":
    sys.exit(main())
