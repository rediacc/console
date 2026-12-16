"""`python3 -m rediacc_ci.dev.gitlab_backup --run|--status|--dry-run`: the automatic GitLab copy of the work (operator ruling ASKED:2026-12-16T09:07Z).

ONE RUN, for each of console, renet, account and elite, reads the GitLab branches with one `git ls-remote` and pushes in one atomic push:

  * the development branch (the main checkout's HEAD) as `development` and under its real name (`MMDD-N`);
  * the landing tree's HEAD (named by `<git-common-dir>/rediacc-landing.json`) as `landing` and under its real name, unless that name is `main`;
  * `main` at `origin/main`, only ever fast-forwarded (a GitLab `main` that is no ancestor is reported, never forced);
  * each lease holding unlanded commits as `wip/<lease id>`; a `wip/` ref whose lease is gone or landed is retired.

A tip that is no fast-forward of the GitLab branch keeps the old tip as `snapshot/<name>/<UTC stamp>` in the same push, so a rewrite (a rebase, a promote) never loses a commit; retired `wip/` refs are kept the same way. Snapshots older than the pre-push hook's retention are deleted.

NO BRANCH-HEALTH RULE APPLIES: a broken or untested branch is pushed as it is. The git pre-push hook (`gitlab_branch_push` in `.claude/rediacc_hooks/git/githooks.py`) still refuses a push whose new commits carry a secret shape or a Claude session link.

BOOKKEEPING: every ref of every run is one JSON row of `<git-common-dir>/rediacc-gitlab-backup.jsonl` (ts, repo, ref, old, new, action, outcome), and `<git-common-dir>/rediacc-gitlab-backup.last.json` holds the last run's verdict, which the Stop hook reads to report a failure. `--status` prints the last run and exits 1 when it failed.

Exit codes: 0 every repository pushed (or had nothing to push), 1 a push failed (the ledger names it), 2 usage.
"""

from __future__ import annotations

import argparse
import datetime
import fcntl
import json
import os
import pathlib
import re
import subprocess
import sys

REMOTE = "gitlab"
REPOS = {
    "console": ".",
    "renet": "private/renet",
    "account": "private/account",
    "elite": "private/elite",
}
HEADS = "refs/heads/"
LEDGER = "rediacc-gitlab-backup.jsonl"
LAST = "rediacc-gitlab-backup.last.json"
LOCK = "rediacc-gitlab-backup.lock"
LANDING_RECORD = "rediacc-landing.json"
LEASES = ".claude/worktrees"
SNAPSHOT_DAYS = 30
TIMEOUT_S = 900
ZERO = "0" * 40
_REAL = re.compile(r"^\d{4}-\d+$")
_STAMP = re.compile(r"/(\d{8}T\d{4}Z)$")
_REPO_ENV = ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_PREFIX")


def _env() -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if k not in _REPO_ENV}
    env["GIT_TERMINAL_PROMPT"] = "0"
    return env


def git(repo: pathlib.Path, *args: str) -> subprocess.CompletedProcess:
    """One git call; a call past TIMEOUT_S is killed and returned as exit 124, so a hung push fails the run instead of escaping it."""
    argv = ["git", "-C", str(repo), *args]
    try:
        return subprocess.run(
            argv, capture_output=True, text=True, env=_env(), timeout=TIMEOUT_S, check=False
        )
    except subprocess.TimeoutExpired:
        return subprocess.CompletedProcess(
            argv, 124, "", "git %s timed out after %d s" % (args[0], TIMEOUT_S)
        )


def _out(repo: pathlib.Path, *args: str) -> str:
    proc = git(repo, *args)
    return proc.stdout.strip() if proc.returncode == 0 else ""


def stamp(now: datetime.datetime) -> str:
    return now.strftime("%Y%m%dT%H%MZ")


def _tip(tree: pathlib.Path, rel: str) -> tuple[str, str]:
    """`(sha, branch)` of the repository at `tree/rel`; branch is "" on a detached HEAD."""
    repo = tree / rel
    return _out(repo, "rev-parse", "--verify", "-q", "HEAD"), _out(
        repo, "symbolic-ref", "--short", "-q", "HEAD"
    )


def landing_path(root: pathlib.Path) -> pathlib.Path | None:
    common = pathlib.Path(
        _out(root, "rev-parse", "--path-format=absolute", "--git-common-dir") or root / ".git"
    )
    try:
        path = pathlib.Path(
            str(json.loads((common / LANDING_RECORD).read_text(encoding="utf-8"))["path"])
        )
    except (OSError, ValueError, KeyError, TypeError):
        return None
    return path if (path / ".git").exists() and path.resolve() != root.resolve() else None


def leases(root: pathlib.Path, rel: str, dev_sha: str) -> dict[str, str]:
    """`{lease id: HEAD}` for each lease whose repository at `rel` holds commits the development tip lacks (by patch, so a landed pick counts as landed)."""
    found: dict[str, str] = {}
    base = root / LEASES
    if not dev_sha or not base.is_dir():
        return found
    for tree in sorted(p for p in base.iterdir() if (p / ".git").exists()):
        sha, _branch = _tip(tree, rel)
        if not sha or sha == dev_sha:
            continue
        unlanded = _out(
            root / rel,
            "rev-list",
            "--cherry-pick",
            "--right-only",
            "--no-merges",
            "%s...%s" % (dev_sha, sha),
        )
        if unlanded:
            found[tree.name] = sha
    return found


def targets(root: pathlib.Path, rel: str) -> dict[str, str]:
    """`{ref name below refs/heads/: sha}` this run wants on GitLab for one repository."""
    want: dict[str, str] = {}
    dev_sha, dev_branch = _tip(root, rel)
    console_branch = _tip(root, ".")[1]
    if dev_sha:
        want["development"] = dev_sha
        real = dev_branch if _REAL.match(dev_branch) else console_branch
        if _REAL.match(real):
            want[real] = dev_sha
    landing = landing_path(root)
    if landing is not None:
        land_sha, land_branch = _tip(landing, rel)
        if land_sha:
            want["landing"] = land_sha
            if _REAL.match(land_branch):
                want.setdefault(land_branch, land_sha)
    main_sha = _out(root / rel, "rev-parse", "--verify", "-q", "refs/remotes/origin/main")
    if main_sha:
        want["main"] = main_sha
    for lease, sha in leases(root, rel, dev_sha).items():
        want["wip/" + lease] = sha
    return want


def remote_heads(repo: pathlib.Path) -> tuple[dict[str, str], str]:
    proc = git(repo, "ls-remote", "--heads", REMOTE)
    if proc.returncode != 0:
        return {}, (proc.stderr.strip().splitlines() or ["ls-remote failed"])[-1]
    heads: dict[str, str] = {}
    for line in proc.stdout.splitlines():
        sha, _, ref = line.partition("\t")
        if ref.startswith(HEADS):
            heads[ref[len(HEADS) :]] = sha
    return heads, ""


def _have(repo: pathlib.Path, sha: str) -> bool:
    return git(repo, "cat-file", "-e", sha + "^{commit}").returncode == 0


def plan(
    repo: pathlib.Path, want: dict[str, str], have: dict[str, str], now: datetime.datetime
) -> tuple[list[dict], str]:
    """The ref updates of one push, each `{ref, old, new, action}`; a non-empty second value refuses the repository."""
    moves: list[dict] = []
    snap = stamp(now)
    for name, new in sorted(want.items()):
        old = have.get(name, "")
        if old == new:
            continue
        if not old:
            moves.append({"ref": name, "old": ZERO, "new": new, "action": "create"})
            continue
        if not _have(repo, old):
            git(repo, "fetch", "--no-tags", "--refmap=", REMOTE, old)
        forward = (
            _have(repo, old) and git(repo, "merge-base", "--is-ancestor", old, new).returncode == 0
        )
        if forward:
            moves.append({"ref": name, "old": old, "new": new, "action": "fast-forward"})
        elif name == "main":
            return [], "GitLab main %s is no ancestor of origin/main %s; it is never forced" % (
                old[:12],
                new[:12],
            )
        else:
            moves.append(
                {
                    "ref": "snapshot/%s/%s" % (name, snap),
                    "old": ZERO,
                    "new": old,
                    "action": "snapshot",
                }
            )
            moves.append({"ref": name, "old": old, "new": new, "action": "rewrite"})
    for name, old in sorted(have.items()):
        if name.startswith("wip/") and name not in want:
            if not _have(repo, old):
                git(repo, "fetch", "--no-tags", "--refmap=", REMOTE, old)
            moves.append(
                {
                    "ref": "snapshot/%s/%s" % (name, snap),
                    "old": ZERO,
                    "new": old,
                    "action": "snapshot",
                }
            )
            moves.append({"ref": name, "old": old, "new": ZERO, "action": "retire"})
        match = _STAMP.search(name)
        if name.startswith("snapshot/") and match:
            taken = datetime.datetime.strptime(match.group(1), "%Y%m%dT%H%MZ").replace(
                tzinfo=datetime.UTC
            )
            if now - taken > datetime.timedelta(days=SNAPSHOT_DAYS):
                moves.append({"ref": name, "old": old, "new": ZERO, "action": "expire"})
    return moves, ""


def push(repo: pathlib.Path, moves: list[dict]) -> tuple[int, str]:
    if not moves:
        return 0, ""
    argv = ["push", "--atomic", "--porcelain", REMOTE]
    for move in moves:
        ref = HEADS + move["ref"]
        if move["new"] == ZERO:
            argv.append("--force-with-lease=%s:%s" % (ref, move["old"]))
            argv.append(":" + ref)
        elif move["action"] == "rewrite":
            argv.append("--force-with-lease=%s:%s" % (ref, move["old"]))
            argv.append("+%s:%s" % (move["new"], ref))
        else:
            argv.append("%s:%s" % (move["new"], ref))
    proc = git(repo, *argv)
    tail = (proc.stderr.strip().splitlines() or proc.stdout.strip().splitlines() or [""])[-1]
    return proc.returncode, tail


def common_dir(root: pathlib.Path) -> pathlib.Path:
    return pathlib.Path(
        _out(root, "rev-parse", "--path-format=absolute", "--git-common-dir") or root / ".git"
    )


def run(root: pathlib.Path, dry_run: bool = False, now: datetime.datetime | None = None) -> int:
    now = now or datetime.datetime.now(datetime.UTC)
    common = common_dir(root)
    rows: list[dict] = []
    errors: list[str] = []
    with (common / LOCK).open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            print("gitlab-backup: another run holds the lock; this one does nothing")
            return 0
        for name, rel in REPOS.items():
            repo = root / rel
            if not (repo / ".git").exists():
                continue
            have, why = remote_heads(repo)
            moves: list[dict] = []
            if not why:
                moves, why = plan(repo, targets(root, rel), have, now)
            rc, tail = (0, "dry run") if dry_run or why else push(repo, moves)
            outcome = "refused" if why else ("ok" if rc == 0 else "failed")
            if why or rc:
                errors.append("%s: %s" % (name, why or tail))
            base = {
                "ts": now.isoformat(timespec="seconds"),
                "repo": name,
                "outcome": outcome,
                "note": why or tail,
            }
            rows.extend(
                {**base, **move}
                for move in moves or [{"ref": "", "old": "", "new": "", "action": "none"}]
            )
        if not dry_run:
            with (common / LEDGER).open("a", encoding="utf-8") as ledger:
                ledger.writelines(json.dumps(row, sort_keys=True) + "\n" for row in rows)
            (common / LAST).write_text(
                json.dumps(
                    {"ts": now.isoformat(timespec="seconds"), "ok": not errors, "errors": errors}
                )
                + "\n",
                encoding="utf-8",
            )
    for row in rows:
        if row["action"] != "none":
            print(
                "%-8s %-10s %-40s %s -> %s %s"
                % (
                    row["repo"],
                    row["action"],
                    row["ref"],
                    row["old"][:12],
                    row["new"][:12],
                    row["outcome"],
                )
            )
    for error in errors:
        print("gitlab-backup: %s" % error, file=sys.stderr)
    return 1 if errors else 0


def status(root: pathlib.Path) -> int:
    try:
        last = json.loads((common_dir(root) / LAST).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        print("gitlab-backup: no run recorded yet")
        return 1
    print("gitlab-backup: last run %s %s" % (last.get("ts"), "ok" if last.get("ok") else "FAILED"))
    for error in last.get("errors", []):
        print("  " + error)
    return 0 if last.get("ok") else 1


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="gitlab_backup", description=__doc__.splitlines()[0])
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--run", action="store_true")
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--status", action="store_true")
    parser.add_argument("--root", default=os.environ.get("CLAUDE_PROJECT_DIR") or ".")
    args = parser.parse_args(argv)
    root = pathlib.Path(_out(pathlib.Path(args.root), "rev-parse", "--show-toplevel") or args.root)
    if args.status:
        return status(root)
    return run(root, dry_run=args.dry_run)


if __name__ == "__main__":
    sys.exit(main())
