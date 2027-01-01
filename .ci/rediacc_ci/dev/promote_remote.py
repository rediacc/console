"""ops-promote-draft.yml's judge: on a green edge release GitHub flips the waiting development draft PR ready and opens the next draft (merge groups MG9, design D5, ruling R1).

The premises are landing_promote's steps 2-5, read from GitHub instead of the two local trees:

1. `.ci/config/merge-loop.json` `promote_draft` is true. False is a FULL no-op: no gh call, no git call, nothing written. A file that cannot be read refuses by name.
2. The landing PR merged: no non-draft `MMDD-N` PR is open, and exactly one draft is (two drafts refuse). A ready PR whose head IS the draft's head is a promotion already made, and nothing moves; a ready PR with no draft but an `MMDD-N` branch already cut at its head is a promotion stopped after the ref, and it resumes at the draft.
3. The draft holds commits origin/main lacks (`git cherry`); none idles.
4. The release at origin/main's tip is fully green (`landing_promote._release_green`: Console CI and the edge release). Not green yet waits; gh unable to say is a failure.
5. Code-complete is "no `refused` and no `shipped-reopened` row" in `rediacc_ci.quality.plan_groups.verdict(merge-base, head)` (D3 refuses both). The module is imported lazily, and a missing module, a missing `verdict` or a verdict that raises FAILS CLOSED: nothing is promoted. Blocking rows are commented on the draft once (an identical last comment is not repeated) and nothing else moves.

Then: a head lacking origin/main is labelled `needs-rebase` and stops (the local `--adopt` rebases it). Otherwise, in order: the label is dropped if present, `gh pr ready <draft>`, the next `MMDD-N` ref is created at the draft head (an `MMDD-N` branch already there is reused), it is opened as a draft PR (unless one is open on it), and the readied PR gets a comment naming the next draft and the `--adopt` line.

The workflow runs this from the DEFAULT BRANCH checkout; the draft head is fetched as an object, never checked out or executed. Every gh call goes through `rediacc_ci.core.gh_retry`. The narrative goes to stderr; the exit code is the verdict (0: promoted or waiting, 1: refused or broken).
"""

from __future__ import annotations

import datetime
import importlib
import os
import re
import sys
from typing import TYPE_CHECKING

from rediacc_ci import log, paths
from rediacc_ci.ci import auto_merge as am
from rediacc_ci.dev import landing_promote

if TYPE_CHECKING:
    import pathlib
    from collections.abc import Callable

FLAG = "promote_draft"
LABEL = "needs-rebase"
MARKER = "<!-- promote-draft -->"
BLOCKING = ("refused", "shipped-reopened")
PLAN_GROUPS = "rediacc_ci.quality.plan_groups"
UPSTREAM = "refs/remotes/origin/main"
SHOWN = 20
ADOPT = "./run.sh worktree landing --promote --adopt"

RefusedError = am.RefusedError


def load_verdict() -> Callable:
    """`plan_groups.verdict`, imported only when a promotion reaches step 5. Missing either is a refusal, never a pass."""
    try:
        module = importlib.import_module(PLAN_GROUPS)
    except ImportError as exc:
        message = (
            "%s cannot be imported (%s), so code-completeness is unknown and nothing is promoted"
            % (PLAN_GROUPS, exc)
        )
        raise RefusedError(message) from exc
    verdict = getattr(module, "verdict", None)
    if not callable(verdict):
        message = (
            "%s has no verdict(base, head), so code-completeness is unknown and nothing is promoted"
            % PLAN_GROUPS
        )
        raise RefusedError(message)
    return verdict


def _field(row, name):
    return row.get(name) if isinstance(row, dict) else getattr(row, name, None)


def describe(row) -> str:
    group = _field(row, "group") or _field(row, "key") or ""
    detail = _field(row, "detail") or _field(row, "message") or _field(row, "why") or ""
    text = " ".join(str(p) for p in (_field(row, "kind"), group, detail) if p)
    return text or repr(row)


def next_name(names, today: str) -> str:
    """Today's `MMDD-(MAX+1)` over every name the day consumed (commit_policy.next_branch_name's rule)."""
    pattern = re.compile(r"^%s-([0-9]+)$" % re.escape(today))
    top = 0
    for name in names:
        match = pattern.match(name)
        if match:
            top = max(top, int(match.group(1)))
    return "%s-%d" % (today, top + 1)


def _git(git, args, what):
    rc, text = git(args)
    if rc != 0:
        message = "%s: git %s failed: %s" % (what, args[0], text.strip()[:300])
        raise RefusedError(message)
    return text


def _write(gh, args, what):
    result = gh(args)
    if not result.ok:
        message = "%s: gh failed (rc %d): %s" % (
            what,
            result.returncode,
            result.stderr.strip()[:300],
        )
        raise RefusedError(message)
    return result.stdout_raw


def _remote_heads(git) -> dict[str, str]:
    text = _git(git, ["ls-remote", "--heads", "origin"], "listing the remote branches")
    heads = {}
    for line in text.splitlines():
        sha, _tab, ref = line.partition("\t")
        if ref.startswith("refs/heads/"):
            heads[ref[len("refs/heads/") :]] = sha
    return heads


def _open_draft(gh, git, repo, promoted, head, today, heads=None):
    """Cut (or reuse) the next branch at `head` and open it as a draft unless a PR is open on it. Returns `(name, created_ref)`."""
    heads = _remote_heads(git) if heads is None else heads
    cut = sorted(
        n for n, sha in heads.items() if sha == head and n != promoted and am.BRANCH_SHAPE.match(n)
    )
    if cut:
        name = cut[-1]
        log.info("the next branch %s is already cut at %s, so it is reused" % (name, head[:12]))
    else:
        rows = am.gh_json(
            gh,
            [
                "pr",
                "list",
                "--repo",
                repo,
                "--state",
                "all",
                "--limit",
                "300",
                "--json",
                "headRefName",
            ],
            "listing the PR heads the day consumed",
        )
        names = list(heads) + [str(r.get("headRefName") or "") for r in rows if isinstance(r, dict)]
        name = next_name(names, today)
        _write(
            gh,
            [
                "api",
                "-X",
                "POST",
                "repos/%s/git/refs" % repo,
                "-f",
                "ref=refs/heads/%s" % name,
                "-f",
                "sha=%s" % head,
            ],
            "creating %s at %s" % (name, head[:12]),
        )
        log.info("cut %s at %s" % (name, head[:12]))
    existing = am.gh_json(
        gh,
        ["pr", "list", "--repo", repo, "--state", "open", "--head", name, "--json", "number"],
        "looking for an open PR on %s" % name,
    )
    if existing:
        log.info(
            "%s already has an open PR (#%s), so no second draft is opened"
            % (name, existing[0].get("number"))
        )
        return name
    _write(
        gh,
        [
            "pr",
            "create",
            "--repo",
            repo,
            "--draft",
            "--base",
            am.BASE,
            "--head",
            name,
            "--title",
            name,
            "--body",
            "The development branch after %s (opened by ops-promote-draft.yml)." % promoted,
        ],
        "opening %s as a draft" % name,
    )
    log.info("opened %s as a draft PR" % name)
    return name


def _comment(gh, repo, number, body):
    _write(
        gh,
        ["pr", "comment", number, "--repo", repo, "--body", body],
        "commenting on PR #%s" % number,
    )


def judge(root: pathlib.Path, gh, git, env, load, today) -> int:
    if not am.load_flag(root, FLAG):
        log.info(
            "%s %s is false, so promotion is off and nothing is read or moved"
            % (am.CONFIG_REL, FLAG)
        )
        return 0
    repo = env.get("GITHUB_REPOSITORY") or ""
    if not repo:
        message = "GITHUB_REPOSITORY is not set, so the repository is unknown"
        raise RefusedError(message)
    rows = am.gh_json(
        gh,
        [
            "pr",
            "list",
            "--repo",
            repo,
            "--state",
            "open",
            "--base",
            am.BASE,
            "--limit",
            "100",
            "--json",
            "number,isDraft,headRefName,headRefOid,labels",
        ],
        "listing the open PRs",
    )
    prs = [
        r
        for r in rows
        if isinstance(r, dict) and am.BRANCH_SHAPE.match(str(r.get("headRefName") or ""))
    ]
    drafts = [p for p in prs if p.get("isDraft")]
    readies = [p for p in prs if not p.get("isDraft")]
    if len(drafts) > 1:
        message = (
            "%d draft MMDD-N PRs are open (%s); one draft beside the PR is the rule, so none is promoted"
            % (
                len(drafts),
                ", ".join("#%s %s" % (p.get("number"), p.get("headRefName")) for p in drafts),
            )
        )
        raise RefusedError(message)
    if not drafts:
        if len(readies) == 1:
            r = readies[0]
            heads = _remote_heads(git)
            if any(
                sha == r.get("headRefOid")
                and n != r.get("headRefName")
                and am.BRANCH_SHAPE.match(n)
                for n, sha in heads.items()
            ):
                log.info(
                    "PR #%s is ready and a branch is cut at its head with no draft: the last promotion stopped after the ref, so it resumes"
                    % r.get("number")
                )
                name = _open_draft(gh, git, repo, r["headRefName"], r["headRefOid"], today, heads)
                _comment(
                    gh,
                    repo,
                    str(r["number"]),
                    "%s\nPromoted: the next draft is on `%s`. Move the trees with `%s`."
                    % (MARKER, name, ADOPT),
                )
                return 0
        log.info("no draft MMDD-N PR is waiting, so nothing is promoted")
        return 0
    d = drafts[0]
    number, head, branch = (
        str(d.get("number")),
        str(d.get("headRefOid") or ""),
        str(d.get("headRefName")),
    )
    labels = {str(lb.get("name")) for lb in d.get("labels") or [] if isinstance(lb, dict)}
    if readies:
        same = [r for r in readies if r.get("headRefOid") == head]
        if same:
            log.info(
                "PR #%s is ready and #%s is its next draft at the same head: the promotion is made, nothing moves"
                % (same[0].get("number"), number)
            )
        else:
            log.info(
                "the landing PR #%s is still open, so draft #%s waits"
                % (", #".join(str(r.get("number")) for r in readies), number)
            )
        return 0
    _git(
        git,
        [
            "fetch",
            "--quiet",
            "--no-tags",
            "origin",
            "+refs/heads/%s:%s" % (am.BASE, UPSTREAM),
            head,
        ],
        "fetching main and the draft head",
    )
    tip = _git(
        git, ["rev-parse", "--verify", "%s^{commit}" % UPSTREAM], "reading origin/main"
    ).strip()
    ahead = [
        ln
        for ln in _git(
            git, ["cherry", UPSTREAM, head], "comparing the draft with main"
        ).splitlines()
        if ln.startswith("+ ")
    ]
    if not ahead:
        log.info("draft #%s holds no commit origin/main lacks, so nothing is promoted" % number)
        return 0

    def gh_pair(args, _cwd):
        result = gh(args)
        return result.returncode, result.stdout_raw if result.ok else ""

    try:
        landing_promote._release_green(root, gh_pair, tip)
    except landing_promote.ReleaseUnknownError as exc:
        raise RefusedError(str(exc)) from exc
    except landing_promote.PromoteRefusedError as exc:
        log.info("draft #%s waits on the release: %s" % (number, exc))
        return 0
    base = _git(git, ["merge-base", UPSTREAM, head], "reading the merge base").strip()
    verdict = load()
    try:
        found = list(verdict(base, head) or [])
    except Exception as exc:
        message = "plan_groups.verdict(%s, %s) raised %s: %s, so nothing is promoted" % (
            base[:12],
            head[:12],
            type(exc).__name__,
            exc,
        )
        raise RefusedError(message) from exc
    blocking = [r for r in found if _field(r, "kind") in BLOCKING]
    if blocking:
        lines = [
            "%s" % MARKER,
            "Not promoted: %d plan group row(s) at %s hold the draft (`plan_groups.verdict`):"
            % (len(blocking), head[:12]),
        ]
        lines += ["- %s" % describe(r) for r in blocking[:SHOWN]]
        if len(blocking) > SHOWN:
            lines.append("- ... %d more" % (len(blocking) - SHOWN))
        body = "\n".join(lines)
        view = am.gh_json(
            gh,
            ["pr", "view", number, "--repo", repo, "--json", "comments"],
            "reading the comments of PR #%s" % number,
        )
        bodies = [
            str(c.get("body") or "")
            for c in (view or {}).get("comments") or []
            if isinstance(c, dict)
        ]
        mine = [b for b in bodies if MARKER in b]
        if mine and mine[-1].strip() == body.strip():
            log.info(
                "draft #%s: the same refusal is already the last promote comment, so it is not repeated"
                % number
            )
        else:
            _comment(gh, repo, number, body)
        for r in blocking:
            log.info("draft #%s held: %s" % (number, describe(r)))
        return 0
    rc, _ = git(["merge-base", "--is-ancestor", UPSTREAM, head])
    if rc != 0:
        if LABEL not in labels:
            _write(
                gh,
                ["pr", "edit", number, "--add-label", LABEL, "--repo", repo],
                "labelling PR #%s %s" % (number, LABEL),
            )
        log.info(
            "draft #%s lacks origin/main %s, so it is labelled %s; `%s` rebases it"
            % (number, tip[:12], LABEL, ADOPT)
        )
        return 0
    if LABEL in labels:
        _write(
            gh,
            ["pr", "edit", number, "--remove-label", LABEL, "--repo", repo],
            "dropping %s from PR #%s" % (LABEL, number),
        )
    _write(gh, ["pr", "ready", number, "--repo", repo], "flipping PR #%s ready" % number)
    log.info("PR #%s (%s) is ready for review" % (number, branch))
    name = _open_draft(gh, git, repo, branch, head, today)
    _comment(
        gh,
        repo,
        number,
        "%s\nPromoted: this PR is ready and the next draft is on `%s`. Move the trees with `%s`."
        % (MARKER, name, ADOPT),
    )
    return 0


def run(
    root: pathlib.Path, *, gh=None, git=None, env=None, load_verdict=load_verdict, today=None
) -> int:
    try:
        return judge(
            root,
            gh or am._default_gh,
            git or am._default_git(root),
            os.environ if env is None else env,
            load_verdict,
            today or datetime.datetime.now(datetime.UTC).strftime("%m%d"),
        )
    except RefusedError as exc:
        log.error("promote refused: %s" % exc)
        return 1


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args:
        log.error(
            "usage: PYTHONPATH=.ci python3 -m rediacc_ci.dev.promote_remote (no arguments; reads GITHUB_REPOSITORY)"
        )
        return 2
    return run(paths.repo_root())


if __name__ == "__main__":
    sys.exit(main())
