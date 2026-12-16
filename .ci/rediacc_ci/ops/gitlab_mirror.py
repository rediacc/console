"""`python3 -m rediacc_ci.ops.gitlab_mirror --run|--status`: the hourly GitLab copy of the console's work (operator ruling ASKED 2026-12-05, PR-TASK 29d3123a; one writer since ASKED:2026-12-16T09:07Z).

ONE RUN does two things, each logged as one JSON row in `<git-common-dir>/rediacc-gitlab-mirror.jsonl` (ts, kind, origin sha, gitlab sha before and after, outcome):

  1. BACKUP: `rediacc_ci.dev.gitlab_backup.run`, the one GitLab writer the Stop hook also starts. It pushes the development, landing and `main` branches and the `wip/<lease>` refs of all four repositories; nothing here pushes to GitLab a second way.
  2. DIVERGENCE REPORT for `main`, only when `origin/main` moved since the last checked sha (read with one `git ls-remote origin`, so an idle hour touches neither GitHub's objects nor GitLab). A dedicated bare clone under `~/.cache/rediacc/gitlab-mirror` fetches `origin/main` and compares it with GitLab's `main`: equal is `up-to-date`, an ancestor is `behind` (the backup run fast-forwards it), and a GitLab `main` that is no ancestor is `diverged`. This step never pushes. The main checkout's HEAD, index and working tree are never touched: this module only reads its config and its common dir.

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
import sys
from typing import TYPE_CHECKING

from rediacc_ci.dev import git_bounded, gitlab_backup
from rediacc_ci.well_known import GITLAB_MIRROR_HOST

if TYPE_CHECKING:
    import subprocess

REMOTE = "gitlab"
PINNED_URL = "https://%s/rediacc-org/github/console.git" % GITLAB_MIRROR_HOST
ROW_FILE = "rediacc-gitlab-mirror.jsonl"
LEASE_HOLDER = "/.claude/worktrees/"
LS_REMOTE_S = 90.0
FETCH_S = 1800.0
LOCAL_S = 60.0
DEFAULT_MIRROR_DIR = pathlib.Path("~/.cache/rediacc/gitlab-mirror")
# Outcomes after which origin's sha counts as mirrored.
MIRRORED = ("behind", "up-to-date")


def _env() -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if k not in gitlab_backup._REPO_ENV}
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
        done = _git(mirror, argv)
        if done.returncode != 0:
            return "git remote %s %s failed: %s" % (argv[1], name, _tail(done))
    # No fetch refspec on gitlab: a fetch of it writes nothing under refs/remotes/gitlab.
    _git(mirror, ["config", "--unset-all", "remote.%s.fetch" % REMOTE])
    _git(mirror, ["config", "remote.%s.skipFetchAll" % REMOTE, "true"])
    return ""


def mirror_main(
    root: pathlib.Path,
    mirror: pathlib.Path,
    *,
    pinned: str = PINNED_URL,
    force_check: bool = False,
) -> tuple[int, dict]:
    """The divergence report. `(exit code, row)`; `force_check` ignores the "origin has not moved" skip."""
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
    row["outcome"] = "behind"
    row["detail"] = "gitlab main is an ancestor of origin/main; the backup run fast-forwards it"
    return 0, row


def backup_row(root: pathlib.Path, backup=None) -> tuple[int, dict]:
    """One `gitlab_backup.run` over every repository, as a row."""
    backup = backup or gitlab_backup.run
    code = backup(root)
    row: dict = {"kind": "backup", "outcome": "ok" if code == 0 else "failed"}
    if code:
        row["detail"] = (
            "gitlab_backup.run rc=%d; see `--status` for the failing repositories" % code
        )
    return code, row


def run(
    root: pathlib.Path,
    mirror: pathlib.Path,
    *,
    pinned: str = PINNED_URL,
    force_check: bool = False,
    backup=None,
    out=sys.stdout,
) -> int:
    """One hourly run: the one backup run, then the main divergence report. The worst exit code."""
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
            steps.append(backup_row(root, backup))
            try:
                steps.append(mirror_main(root, mirror, pinned=pinned, force_check=force_check))
            except (RuntimeError, OSError) as exc:
                steps.append(
                    (1, {"kind": "main", "outcome": "failed-unexpected", "detail": str(exc)[:240]})
                )
        for code, row in steps:
            append_row(common, row)
            worst = max(worst, code)
            out.write(
                "gitlab-mirror: %s %s rc=%d%s\n"
                % (
                    row.get("kind"),
                    row.get("outcome"),
                    code,
                    (" (%s)" % row["detail"]) if row.get("detail") else "",
                )
            )
    return worst


def status_lines(root: pathlib.Path) -> list[str]:
    """The last `gitlab_backup` run and its errors (no network), then the last row of each kind."""
    lines = []
    common = common_dir(root)
    try:
        last = json.loads((common / gitlab_backup.LAST).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        lines.append("gitlab-backup: no run recorded yet")
    else:
        lines.append(
            "gitlab-backup: last run %s %s" % (last.get("ts"), "ok" if last.get("ok") else "FAILED")
        )
        lines.extend("  %s" % error for error in last.get("errors", []))
    rows = read_rows(common)
    for kind in ("main", "backup", "run"):
        mine = [r for r in rows if r.get("kind") == kind]
        if mine:
            lines.append("last %s row: %s" % (kind, json.dumps(mine[-1], sort_keys=True)))
    if not rows:
        lines.append("no run recorded yet (%s)" % (common / ROW_FILE))
    return lines


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="rediacc_ci.ops.gitlab_mirror")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument(
        "--run",
        action="store_true",
        help="run the one GitLab backup, then report main divergence when origin/main moved",
    )
    group.add_argument(
        "--status",
        action="store_true",
        help="print the last backup run and the last rows",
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
        return run(root, mirror, force_check=args.force_check)
    except RuntimeError as exc:
        sys.stderr.write("gitlab-mirror: %s\n" % exc)
        return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
