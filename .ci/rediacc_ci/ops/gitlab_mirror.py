"""`python3 -m rediacc_ci.ops.gitlab_mirror --run|--status`: the hourly GitLab copy of the console's work (operator ruling ASKED 2026-12-05, PR-TASK 29d3123a).

ONE RUN does three things, each judged on its own and each logged as one JSON row in `<git-common-dir>/rediacc-gitlab-mirror.jsonl` (ts, kind, origin sha, gitlab sha before and after, outcome):

  1. BACKUP of the development branch: `backup_ref.sync` on the main checkout, the module the post-commit hooks already start. It owns the verification and the push shape (`refs/backup/<branch>/*` only, never forced, the pre-push hook judging it again); nothing here pushes a backup a second way.
  2. BACKUP of the landing branch: the same `backup_ref.sync` on the landing tree named by `<git-common-dir>/rediacc-landing.json`, when that tree exists and is on the recorded branch (else a row says why it was skipped).
  3. MIRROR of `main`, only when `origin/main` moved since the last mirrored sha (read with one `git ls-remote origin`, so an idle hour touches neither GitHub's objects nor GitLab). The push is the one shape step 6b of .claude/commands/landing.md and the pre-push hook admit: `git push gitlab refs/heads/main:refs/heads/main --follow-tags`, no force, no `--mirror`, `GIT_TERMINAL_PROMPT=0`, a bound on the clock, the `gitlab` URL equal to the pinned console mirror. The hook wants local `main` exactly equal to `origin/main`, and the main checkout's `main` is usually not (the checkout sits on the development branch and nothing moves it), so the push runs from a DEDICATED BARE CLONE under `~/.cache/rediacc/gitlab-mirror` whose `refs/heads/main` and `refs/remotes/origin/main` are both the fetched `origin/main`. The main checkout's HEAD, index and working tree are never touched: this module only reads its config and its common dir.

DIVERGENCE: a GitLab `main` that is not an ancestor of `origin/main` is reported (outcome `diverged`, exit 2) and nothing is pushed, ever forced.

Exit codes: 0 every step ok or skipped, 1 a step failed (the row names it), 2 the mirror has diverged.
"""

from __future__ import annotations

import argparse
import contextlib
import datetime
import fcntl
import json
import os
import pathlib
import subprocess
import sys

from rediacc_ci.dev import backup_ref, git_bounded
from rediacc_ci.well_known import GITLAB_MIRROR_HOST

REMOTE = "gitlab"
PINNED_URL = "https://%s/rediacc-org/github/console.git" % GITLAB_MIRROR_HOST
ROW_FILE = "rediacc-gitlab-mirror.jsonl"
LANDING_RECORD = "rediacc-landing.json"
LEASE_HOLDER = "/.claude/worktrees/"
LS_REMOTE_S = 90.0
FETCH_S = 1800.0
PUSH_S = 600.0
LOCAL_S = 60.0
DEFAULT_MIRROR_DIR = pathlib.Path("~/.cache/rediacc/gitlab-mirror")
# Outcomes after which origin's sha counts as mirrored.
MIRRORED = ("pushed", "up-to-date")


def _env() -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if k not in backup_ref._REPO_ENV}
    env["GIT_TERMINAL_PROMPT"] = "0"
    return env


def _git(
    cwd: pathlib.Path, argv: list[str], timeout: float = LOCAL_S
) -> subprocess.CompletedProcess:
    """A bounded git call that never raises: a timeout comes back as rc 124 with the bound named on stderr."""
    return git_bounded.run(
        ["git", "-C", str(cwd), *argv],
        timeout=timeout,
        capture_output=True,
        text=True,
        env=_env(),
    )


def _tail(proc: subprocess.CompletedProcess) -> str:
    text = (proc.stderr or proc.stdout or "").strip().splitlines()
    return " | ".join(t.strip() for t in text[-6:])[:600] if text else "no output"


def _now() -> str:
    return datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def common_dir(root: pathlib.Path) -> pathlib.Path:
    proc = _git(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"])
    if proc.returncode != 0:
        raise RuntimeError("%s is not a git checkout: %s" % (root, _tail(proc)))
    return pathlib.Path(proc.stdout.strip())


def read_rows(common: pathlib.Path) -> list[dict]:
    try:
        lines = (common / ROW_FILE).read_text(encoding="utf-8").splitlines()
    except OSError:
        return []
    rows = []
    for line in lines:
        with contextlib.suppress(ValueError):
            row = json.loads(line)
            if isinstance(row, dict):
                rows.append(row)
    return rows


def append_row(common: pathlib.Path, row: dict) -> None:
    row = {"ts": _now(), **row}
    with (common / ROW_FILE).open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(row, sort_keys=True) + "\n")


def _ls_remote(cwd: pathlib.Path, remote: str) -> tuple[str, str]:
    """`(sha, "")` of the remote's `refs/heads/main`, `("", "")` when it has none, `("", why)` when it cannot be read."""
    proc = _git(cwd, ["ls-remote", remote, "refs/heads/main"], LS_REMOTE_S)
    if proc.returncode != 0:
        return "", "git ls-remote %s failed rc=%d: %s" % (remote, proc.returncode, _tail(proc))
    for line in proc.stdout.splitlines():
        sha, _, ref = line.partition("\t")
        if ref == "refs/heads/main":
            return sha, ""
    return "", ""


def _ensure_mirror(mirror: pathlib.Path, origin_url: str, gitlab_url: str) -> str:
    """Create or refresh the dedicated bare clone's two remotes; "" or the failure."""
    if not (mirror / "HEAD").exists():
        mirror.mkdir(parents=True, exist_ok=True)
        proc = git_bounded.run(
            ["git", "init", "--bare", "-q", str(mirror)],
            capture_output=True,
            text=True,
            env=_env(),
        )
        if proc.returncode != 0:
            return "git init --bare %s failed: %s" % (mirror, _tail(proc))
    for name, url in (("origin", origin_url), (REMOTE, gitlab_url)):
        have = _git(mirror, ["remote", "get-url", name])
        argv = (
            ["remote", "set-url", name, url]
            if have.returncode == 0
            else ["remote", "add", name, url]
        )
        proc = _git(mirror, argv)
        if proc.returncode != 0:
            return "git remote %s %s failed: %s" % (argv[1], name, _tail(proc))
    # No fetch refspec on gitlab: a fetch of it writes nothing under refs/remotes/gitlab.
    _git(mirror, ["config", "--unset-all", "remote.%s.fetch" % REMOTE])
    _git(mirror, ["config", "remote.%s.skipFetchAll" % REMOTE, "true"])
    return ""


def mirror_main(
    root: pathlib.Path,
    mirror: pathlib.Path,
    *,
    pinned: str = PINNED_URL,
    dry_run: bool = False,
    force_check: bool = False,
) -> tuple[int, dict]:
    """The mirror step. `(exit code, row)`; `force_check` ignores the "origin has not moved" skip."""
    row: dict = {
        "kind": "main",
        "origin": "",
        "gitlab_before": "",
        "gitlab_after": "",
        "outcome": "",
    }
    common = common_dir(root)
    gitlab = _git(root, ["remote", "get-url", REMOTE])
    if gitlab.returncode != 0:
        row["outcome"] = "skipped-no-remote"
        row["detail"] = "no `%s` remote configured in this checkout" % REMOTE
        return 0, row
    gitlab_url = gitlab.stdout.strip()
    if gitlab_url != pinned:
        row["outcome"] = "refused-url"
        row["detail"] = "`%s` points at a URL that is not the pinned console mirror" % REMOTE
        return 1, row
    origin = _git(root, ["remote", "get-url", "origin"])
    if origin.returncode != 0:
        row["outcome"] = "failed-no-origin"
        row["detail"] = "no `origin` remote: %s" % _tail(origin)
        return 1, row
    origin_url = origin.stdout.strip()
    sha, why = _ls_remote(root, "origin")
    if not sha:
        row["outcome"] = "failed-origin-unreadable"
        row["detail"] = why or "origin has no refs/heads/main"
        return 1, row
    row["origin"] = sha
    last = [
        r for r in read_rows(common) if r.get("kind") == "main" and r.get("outcome") in MIRRORED
    ]
    if not force_check and last and last[-1].get("origin") == sha:
        row["outcome"] = "unchanged-since-last-mirror"
        return 0, row
    why = _ensure_mirror(mirror, origin_url, gitlab_url)
    if why:
        row["outcome"] = "failed-mirror-clone"
        row["detail"] = why
        return 1, row
    proc = _git(
        mirror,
        ["fetch", "--quiet", "--tags", "origin", "+refs/heads/main:refs/remotes/origin/main"],
        FETCH_S,
    )
    if proc.returncode != 0:
        row["outcome"] = "failed-fetch-origin"
        row["detail"] = "git fetch origin failed rc=%d: %s" % (proc.returncode, _tail(proc))
        return 1, row
    fetched = _git(mirror, ["rev-parse", "--verify", "-q", "refs/remotes/origin/main^{commit}"])
    tip = fetched.stdout.strip()
    if fetched.returncode != 0 or not tip:
        row["outcome"] = "failed-fetch-origin"
        row["detail"] = "origin/main does not resolve in the mirror clone after the fetch"
        return 1, row
    row["origin"] = tip
    # The hook's own precondition: local main is exactly origin/main.
    proc = _git(mirror, ["update-ref", "refs/heads/main", tip])
    if proc.returncode != 0:
        row["outcome"] = "failed-mirror-clone"
        row["detail"] = "update-ref main failed: %s" % _tail(proc)
        return 1, row
    before, why = _ls_remote(mirror, REMOTE)
    row["gitlab_before"] = before
    if why:
        row["outcome"] = "failed-gitlab-unreadable"
        row["detail"] = why
        return 1, row
    if not before:
        row["outcome"] = "failed-gitlab-main-missing"
        row["detail"] = (
            "`main` does not exist on %s, so this is no mirror update; creating it is the operator's"
            % REMOTE
        )
        return 1, row
    row["gitlab_after"] = before
    if before == tip:
        row["outcome"] = "up-to-date"
        return 0, row
    if _git(mirror, ["cat-file", "-e", before + "^{commit}"]).returncode != 0:
        proc = _git(
            mirror,
            ["fetch", "--quiet", "--no-tags", REMOTE, "refs/heads/main:refs/mirror/gitlab-main"],
            FETCH_S,
        )
        if proc.returncode != 0:
            row["outcome"] = "failed-fetch-gitlab"
            row["detail"] = "git fetch %s failed rc=%d: %s" % (REMOTE, proc.returncode, _tail(proc))
            return 1, row
    anc = _git(mirror, ["merge-base", "--is-ancestor", before, tip])
    if anc.returncode == 1:
        row["outcome"] = "diverged"
        row["detail"] = (
            "gitlab main %s is not an ancestor of origin/main %s; nothing pushed, never forced"
            % (
                before[:12],
                tip[:12],
            )
        )
        return 2, row
    if anc.returncode != 0:
        row["outcome"] = "failed-ancestry"
        row["detail"] = "merge-base --is-ancestor failed rc=%d: %s" % (anc.returncode, _tail(anc))
        return 1, row
    argv = ["push", REMOTE, "refs/heads/main:refs/heads/main", "--follow-tags"]
    if dry_run:
        argv.append("--dry-run")
    proc = _git(mirror, argv, PUSH_S)
    if proc.returncode != 0:
        row["outcome"] = "failed-push"
        row["detail"] = "git push %s failed rc=%d: %s" % (REMOTE, proc.returncode, _tail(proc))
        return 1, row
    if dry_run:
        row["outcome"] = "dry-run"
        return 0, row
    after, why = _ls_remote(mirror, REMOTE)
    row["gitlab_after"] = after
    if why or after != tip:
        row["outcome"] = "failed-push-unverified"
        row["detail"] = why or "gitlab main is %s after the push, not %s" % (after[:12], tip[:12])
        return 1, row
    row["outcome"] = "pushed"
    return 0, row


def landing_tree(common: pathlib.Path, root: pathlib.Path) -> tuple[pathlib.Path | None, str, str]:
    """`(path, branch, "")` when the landing record names a tree on its recorded branch, else `(None, branch, why)`."""
    try:
        record = json.loads((common / LANDING_RECORD).read_text(encoding="utf-8"))
        branch, path = str(record["branch"]), pathlib.Path(str(record["path"]))
    except (OSError, ValueError, KeyError, TypeError) as exc:
        return None, "", "no readable landing record (%s)" % exc
    if not (path / ".git").exists():
        return None, branch, "the landing tree %s does not exist" % path
    if os.path.realpath(path) == os.path.realpath(root):
        return None, branch, "the landing record names the main checkout itself"
    head = _git(path, ["symbolic-ref", "--short", "-q", "HEAD"])
    if head.stdout.strip() != branch:
        return (
            None,
            branch,
            "the landing tree is on `%s`, not the recorded `%s`"
            % (head.stdout.strip() or "a detached HEAD", branch),
        )
    return path, branch, ""


def backup_row(repo: pathlib.Path, label: str, sync=None) -> tuple[int, dict]:
    """One `backup_ref.sync` of `repo`, as a row."""
    sync = sync or backup_ref.sync
    row: dict = {
        "kind": "backup",
        "tree": label,
        "branch": "",
        "origin": "",
        "gitlab_before": "",
        "gitlab_after": "",
    }
    head = _git(repo, ["symbolic-ref", "--short", "-q", "HEAD"])
    row["branch"] = head.stdout.strip()
    before = _live_sha(repo)
    row["gitlab_before"] = before
    code = sync(repo, backup_ref.REMOTE)
    row["gitlab_after"] = _live_sha(repo)
    row["outcome"] = "synced" if code == 0 else "failed-sync"
    if code:
        failure, log_path = backup_ref.last_failure(repo)
        row["detail"] = "backup_ref.sync rc=%d; last log entry: %s (log %s)" % (
            code,
            failure or "none failed",
            log_path,
        )
    return code, row


def _live_sha(repo: pathlib.Path) -> str:
    """The oid `live` held after the last successful sync of the tree's current branch ("" when unknown)."""
    try:
        recorded, _, live = (
            backup_ref._live_file(repo).read_text(encoding="utf-8").strip().rpartition(" ")
        )
    except (OSError, backup_ref.StepError):
        return ""
    head = _git(repo, ["symbolic-ref", "--short", "-q", "HEAD"]).stdout.strip()
    return live if recorded == head else ""


def run(
    root: pathlib.Path,
    mirror: pathlib.Path,
    *,
    pinned: str = PINNED_URL,
    dry_run: bool = False,
    force_check: bool = False,
    sync=None,
    out=sys.stdout,
) -> int:
    """One hourly run: the two backups, then the main mirror. The worst exit code."""
    common = common_dir(root)
    lock_path = common / "rediacc-gitlab-mirror.lock"
    worst = 0
    with lock_path.open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            append_row(
                common,
                {
                    "kind": "run",
                    "outcome": "busy",
                    "detail": "another gitlab-mirror run holds the lock",
                },
            )
            out.write("gitlab-mirror: another run holds the lock; skipped\n")
            return 0
        steps: list[tuple[int, dict]] = []
        if LEASE_HOLDER in os.path.realpath(root) + "/":
            steps.append(
                (
                    1,
                    {
                        "kind": "run",
                        "outcome": "refused-lease-tree",
                        "detail": "%s is a lease tree" % root,
                    },
                )
            )
        else:
            steps.append(backup_row(root, "development", sync))
            tree, branch, why = landing_tree(common, root)
            if tree is None:
                steps.append(
                    (
                        0,
                        {
                            "kind": "backup",
                            "tree": "landing",
                            "branch": branch,
                            "outcome": "skipped-landing",
                            "detail": why,
                        },
                    )
                )
            else:
                steps.append(backup_row(tree, "landing", sync))
            try:
                steps.append(
                    mirror_main(
                        root, mirror, pinned=pinned, dry_run=dry_run, force_check=force_check
                    )
                )
            except (RuntimeError, OSError) as exc:
                steps.append(
                    (1, {"kind": "main", "outcome": "failed-unexpected", "detail": str(exc)[:240]})
                )
        for code, row in steps:
            append_row(common, row)
            worst = max(worst, code)
            out.write(
                "gitlab-mirror: %s %s %s rc=%d%s\n"
                % (
                    row.get("kind"),
                    row.get("tree", ""),
                    row.get("outcome"),
                    code,
                    (" (%s)" % row["detail"]) if row.get("detail") else "",
                )
            )
    return worst


def status_lines(root: pathlib.Path) -> list[str]:
    """Per tree: the branch, its last backed-up sha and its lag (no network), then the last row of each kind."""
    lines = []
    common = common_dir(root)
    trees = [("development", root)]
    landing, _branch, why = landing_tree(common, root)
    if landing is not None:
        trees.append(("landing", landing))
    else:
        lines.append("landing: not backed up (%s)" % why)
    for label, repo in trees:
        try:
            behind, branch, oldest = backup_ref.lag(repo, backup_ref.REMOTE, cached=True)
        except (backup_ref.StepError, subprocess.TimeoutExpired, OSError, ValueError) as exc:
            lines.append("%s: lag unreadable (%s)" % (label, exc))
            continue
        live = _live_sha(repo)
        if behind is None:
            lines.append(
                "%s: %s last backed-up sha %s, lag unknown (no recorded live)"
                % (label, branch or "detached", live[:12] or "none")
            )
            continue
        age = ""
        if oldest is not None:
            hours = (datetime.datetime.now(datetime.UTC) - oldest).total_seconds() / 3600
            age = ", oldest unbacked %.1f h old" % hours
        lines.append(
            "%s: %s last backed-up sha %s, %d commit(s) behind%s"
            % (label, branch, live[:12] or "none", behind, age)
        )
    rows = read_rows(common)
    for kind in ("main", "backup", "run"):
        mine = [r for r in rows if r.get("kind") == kind]
        if mine:
            last = mine[-1]
            lines.append("last %s row: %s" % (kind, json.dumps(last, sort_keys=True)))
    if not rows:
        lines.append("no run recorded yet (%s)" % (common / ROW_FILE))
    return lines


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="rediacc_ci.ops.gitlab_mirror")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument(
        "--run",
        action="store_true",
        help="back up both branches, then mirror main when origin/main moved",
    )
    group.add_argument(
        "--status",
        action="store_true",
        help="print each branch's last backed-up sha, lag and the last rows",
    )
    parser.add_argument(
        "--dry-run", action="store_true", help="run: the main push is `git push --dry-run`"
    )
    parser.add_argument(
        "--force-check",
        action="store_true",
        help="run: judge origin/main even when it has not moved",
    )
    parser.add_argument(
        "--root",
        default=str(pathlib.Path(__file__).resolve().parents[3]),
        help="the main checkout (default: this one)",
    )
    parser.add_argument("--mirror-dir", default=str(DEFAULT_MIRROR_DIR.expanduser()))
    args = parser.parse_args(argv)
    root, mirror = pathlib.Path(args.root), pathlib.Path(args.mirror_dir)
    try:
        if args.status:
            sys.stdout.write("\n".join(status_lines(root)) + "\n")
            return 0
        return run(root, mirror, dry_run=args.dry_run, force_check=args.force_check)
    except RuntimeError as exc:
        sys.stderr.write("gitlab-mirror: %s\n" % exc)
        return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
