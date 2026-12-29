#!/usr/bin/env python3
"""Control harness for block_push_with_unrecorded_reviews.

Each case is a REAL repository with an `origin/main` and a branch, in a state the guard has to judge: an unreviewed commit, a review that is not committed, an open high finding, a hand-edited record, a reviewer in flight, a review that failed once and twice, and the clean branch the guard must let through. The guard runs through dispatch.py exactly as settings.json runs it. The model is never called: review files are written by `wl_review.run_review` with
an in-process fake reviewer, and the hand edit is a byte change of the kind `block_guarded_path_edit` exists to refuse.

Then the guard's DEFECT is planted in-process and the refusal cases MUST fail, which is the proof they can.

THE DRAFT PUSH (operator ruling #48709b8c, 2026-12-05, F3). A push of the development branch carried by an open DRAFT console PR, sent to the console's GitHub remote, is admitted with an open blocking finding when every commit has a well-formed, committed review; one stderr line names the admitted findings. It is still refused for an uncovered commit, a malformed record or an uncommitted review, and an open finding still refuses when the PR is ready or absent, on another remote, or when the push targets `main`. A `gh` stub on PATH answers `pr list --head <branch>` from `$FX_GH_PRS` and exits 1 for any other call, so no case reaches GitHub. DRAFT_DEFECT (the admission dropped) must flip the admit case, and the controls show `wl_review.check_state`, which `wl_review.py --check` (the ready-flip precondition) and block_admin_merge read, still refuses the open finding.

    test-block_push_with_unrecorded_reviews.py
"""

import importlib
import importlib.util
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import typing

import _hookpath

from rediacc_hooks.guards import _edit_suite
from rediacc_hooks.wellknown import GH_ORIGIN, GH_REPO

HERE = pathlib.Path(__file__).resolve()
DISPATCH = str(HERE.parents[1] / "dispatch.py")
STEM = "block_push_with_unrecorded_reviews"
STOP_DIR = HERE.parents[2] / "hooks" / "stop"
# The canonical sys.path hop, through rediacc_hooks/syspath.py loaded by file (the pattern test-block_commit_on_main.py uses).
_SYSPATH = importlib.util.spec_from_file_location(
    "rediacc_hooks_syspath", HERE.parent.parent / "syspath.py"
)
if _SYSPATH is None or _SYSPATH.loader is None:
    raise SystemExit("%s: rediacc_hooks/syspath.py is missing" % __file__)
_syspath = importlib.util.module_from_spec(_SYSPATH)
_SYSPATH.loader.exec_module(_syspath)
BRANCH = "0930-1"

GIT_ENV = {
    "GIT_AUTHOR_NAME": "Fixture",
    "GIT_AUTHOR_EMAIL": "fixture@example.invalid",
    "GIT_COMMITTER_NAME": "Fixture",
    "GIT_COMMITTER_EMAIL": "fixture@example.invalid",
    "GIT_CONFIG_GLOBAL": "/dev/null",
    "GIT_CONFIG_SYSTEM": "/dev/null",
}


def _load_reviewer():
    _syspath.on_sys_path(str(STOP_DIR))
    return importlib.import_module("wl_review")


def git(repo, *args):
    done = subprocess.run(
        ["git", "-C", str(repo), *args],
        capture_output=True,
        text=True,
        env=dict(os.environ, **GIT_ENV),
        check=False,
    )
    if done.returncode != 0:
        raise SystemExit("fixture git %s failed: %s" % (" ".join(args), done.stderr))
    return done.stdout.strip()


def make_repo(base, name):
    repo = base / name
    origin = base / (name + "-origin.git")
    repo.mkdir()
    subprocess.run(
        ["git", "init", "-q", "--bare", str(origin)], check=True, env=dict(os.environ, **GIT_ENV)
    )
    git(repo, "init", "-q", "--initial-branch=main")
    (repo / "seed.txt").write_text("seed\n", encoding="utf-8")
    git(repo, "add", "seed.txt")
    git(repo, "commit", "-q", "-m", "seed")
    git(repo, "remote", "add", "origin", str(origin))
    git(repo, "push", "-q", "origin", "main")
    git(repo, "checkout", "-q", "-b", BRANCH)
    (repo / "f.py").write_text("a = 1\nb = 2\n", encoding="utf-8")
    git(repo, "add", "f.py")
    git(repo, "commit", "-q", "-m", "fix(x): y")
    return repo, git(repo, "rev-parse", "HEAD")


def fake(findings, verdict=None):
    def reviewer(_prompt, _cfg, _log):
        if verdict == "fail":
            return None, "model unreachable"
        return {
            "verdict": "findings" if findings else "clean",
            "findings": findings,
            "labels": {"bump": "patch", "kind": ["bug"], "why": "x"},
        }, ""

    return reviewer


HIGH = [
    {
        "severity": "high",
        "file": "f.py",
        "line": 1,
        "claim": "breaks on the empty path",
        "class": "other",
    }
]
LOW = [{"severity": "low", "file": "f.py", "line": 1, "claim": "naming", "class": "other"}]


def record(rv, repo, sha):
    path = rv.review_path(repo, BRANCH, sha)
    rel = str(path.relative_to(repo))
    git(repo, "add", "--", rel)
    git(repo, "commit", "-q", "-m", "chore(reviews): record", "--", rel)


def world_unreviewed(_rv, _repo, _sha):
    return None


def world_unrecorded(rv, repo, sha):
    rv.run_review(repo, "console", sha, BRANCH, reviewer=fake(LOW), log=lambda _m: None)


def world_clean(rv, repo, sha):
    rv.run_review(repo, "console", sha, BRANCH, reviewer=fake(LOW), log=lambda _m: None)
    record(rv, repo, sha)


def world_high(rv, repo, sha):
    rv.run_review(repo, "console", sha, BRANCH, reviewer=fake(HIGH), log=lambda _m: None)
    record(rv, repo, sha)


def world_high_fixed(rv, repo, sha):
    world_high(rv, repo, sha)
    (repo / "f.py").write_text("a = 1\nb = 3\n", encoding="utf-8")
    git(repo, "add", "f.py")
    git(repo, "commit", "-q", "-m", "fix(x): the empty path [no-review]")
    fix = git(repo, "rev-parse", "HEAD")
    rv.run_review(repo, "console", fix, BRANCH, reviewer=fake([]), log=lambda _m: None)
    rv.mark(repo, BRANCH, "%s.1" % sha[:8], "fixed", [fix], "deadbeef")
    # The fix's clean verdict is a ledger line (PLAN-clean-review-ledger), recorded beside the marked file.
    rels = [str(p.relative_to(repo)) for p in rv.branch_dir(repo, BRANCH).glob("*.md")]
    rels.append(str(rv.ledger_path(repo, BRANCH).relative_to(repo)))
    git(repo, "add", "--", *rels)
    git(repo, "commit", "-q", "-m", "chore(reviews): record", "--", *rels)


def world_ledger(rv, repo, sha):
    """A clean verdict, which is one committed line of clean.jsonl and no `.md` file."""
    rv.run_review(repo, "console", sha, BRANCH, reviewer=fake([]), log=lambda _m: None)
    if rv.review_path(repo, BRANCH, sha).exists():
        raise SystemExit("the clean verdict wrote a .md file, not a ledger line")
    rel = str(rv.ledger_path(repo, BRANCH).relative_to(repo))
    git(repo, "add", "--", rel)
    git(repo, "commit", "-q", "-m", "chore(reviews): record", "--", rel)


def world_ledger_line_removed(rv, repo, sha):
    """The same world with the commit's line gone from the committed ledger: nothing covers the commit."""
    world_ledger(rv, repo, sha)
    path = rv.ledger_path(repo, BRANCH)
    path.write_text("", encoding="utf-8")
    rel = str(path.relative_to(repo))
    git(repo, "add", "--", rel)
    git(repo, "commit", "-q", "-m", "chore(reviews): record", "--", rel)


def world_hand_edited(rv, repo, sha):
    world_high(rv, repo, sha)
    path = rv.review_path(repo, BRANCH, sha)
    path.write_text(path.read_text(encoding="utf-8").replace("[high]", "[low]"), encoding="utf-8")
    record(rv, repo, sha)


def world_in_flight(rv, _repo, sha):
    # A live process whose command line names the reviewer holds the sha's lock.
    proc = subprocess.Popen(
        [sys.executable, "-c", "import time; time.sleep(60)", "wl_review"],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    rv.acquire_lock(sha, BRANCH, pid=proc.pid)
    return proc


def world_outside(_rv, repo, _sha):
    """A second, unreviewed repository next to the project (not inside it): its push is not this branch's."""
    make_repo(repo.parent, "outside")


def world_inside(_rv, repo, _sha):
    """Two unreviewed repositories inside the project: `private/sub` is registered in `.gitmodules`, `private/own` only sits there."""
    (repo / "private").mkdir()
    (repo / ".gitmodules").write_text(
        '[submodule "sub"]\n\tpath = private/sub\n\turl = ../sub.git\n', encoding="utf-8"
    )
    make_repo(repo / "private", "sub")
    make_repo(repo / "private", "own")


def world_inside_broken(rv, repo, sha):
    """The same, with a `.gitmodules` nothing can be read from."""
    world_inside(rv, repo, sha)
    (repo / ".gitmodules").write_text("[submodule\n", encoding="utf-8")


def world_failed_once(rv, repo, sha):
    rv.run_review(repo, "console", sha, BRANCH, reviewer=fake([], "fail"), log=lambda _m: None)


def world_failed_twice(rv, repo, sha):
    world_failed_once(rv, repo, sha)
    rv.run_review(repo, "console", sha, BRANCH, reviewer=fake([], "fail"), log=lambda _m: None)
    record(rv, repo, sha)


CASES = [
    # (name, world, command, expected substring in the refusal, or None when allowed)
    ("an unreviewed commit", world_unreviewed, "git push", "UNREVIEWED console"),
    ("a finished review not committed", world_unrecorded, "git push origin 0930-1", "UNRECORDED 1"),
    ("an open high finding", world_high, "git push", "--review-mark <me>"),
    ("a hand-edited record", world_hand_edited, "git push", "MALFORMED"),
    ("a reviewer in flight", world_in_flight, "git push", "IN FLIGHT console"),
    ("a review that failed once", world_failed_once, "git push", "FAILED console"),
    ("reviewed, recorded, clear", world_clean, "git push", None),
    ("a clean verdict recorded as a ledger line", world_ledger, "git push", None),
    ("the ledger line removed", world_ledger_line_removed, "git push", "UNREVIEWED console"),
    ("a high finding marked fixed", world_high_fixed, "git push", None),
    ("a review that failed twice no longer blocks", world_failed_twice, "git push", None),
    ("a dry run publishes nothing", world_unreviewed, "git push --dry-run", None),
    ("a delete-only push", world_unreviewed, "git push origin --delete old", None),
    ("prose naming a push", world_unreviewed, "echo 'git push later'", None),
    ("not a push", world_unreviewed, "git status", None),
    ("a push of a repository outside the project", world_outside, "git -C {outside} push", None),
    # The reviews of this project are public, so a repository that only sits inside it has none here (operator 2026-10-08). Measured 2026-12-29: its push was refused for the lack of them.
    (
        "a repository inside that is no submodule",
        world_inside,
        "git -C private/own push",
        None,
    ),
    (
        "CONTROL: a submodule is judged",
        world_inside,
        "git -C private/sub push",
        "UNREVIEWED private/sub",
    ),
    (
        "CONTROL: with .gitmodules unreadable, every repository inside is judged",
        world_inside_broken,
        "git -C private/own push",
        "UNREVIEWED private/own",
    ),
    # A `cd` bash cannot perform leaves git in the project, so the push is judged there (#5810a9f3 sibling): skipping it let an unreviewed commit out.
    (
        "a failed cd leaves the push in the project",
        world_unreviewed,
        "cd /nonexistent-zz9; git push",
        "UNREVIEWED console",
    ),
    # A push whose every source is exactly origin/main's commit sends what main already holds, reviewed on its own branch before the merge: the GitLab mirror push (operator ruling 2026-10-03, worklist #5ab0afb4) is not judged by the checked-out branch.
    (
        "a mirror push of exactly origin/main",
        world_unreviewed,
        "GIT_TERMINAL_PROMPT=0 timeout 120 git push gitlab refs/heads/main:refs/heads/main --follow-tags",
        None,
    ),
    ("a push of origin/main by name", world_unreviewed, "git push gitlab origin/main:main", None),
    (
        "the branch pushed to gitlab is judged",
        world_unreviewed,
        "git push gitlab 0930-1:main",
        "UNREVIEWED console",
    ),
    (
        "HEAD pushed to gitlab is judged",
        world_unreviewed,
        "git push gitlab HEAD:main",
        "UNREVIEWED console",
    ),
    (
        "a mirror push beside a branch push is judged",
        world_unreviewed,
        "git push gitlab main:main && git push origin 0930-1",
        "UNREVIEWED console",
    ),
    (
        "a plain branch push stays judged",
        world_unreviewed,
        "git push origin 0930-1",
        "UNREVIEWED console",
    ),
]


# ---- the draft push (operator ruling #48709b8c, F3) --------------------------------------
GH_ORIGIN_URL = "%s/%s.git" % (GH_ORIGIN, GH_REPO)
GH_STUB = r"""#!/usr/bin/env python3
import json, os, pathlib, sys
a = sys.argv[1:]
if a[:2] == ["pr", "list"] and "--head" in a:
    head = a[a.index("--head") + 1]
    store = pathlib.Path(os.environ.get("FX_GH_PRS", "/nonexistent"))
    rows = json.loads(store.read_text()) if store.is_file() else []
    print(json.dumps([r for r in rows if r["headRefName"] == head]))
    sys.exit(0)
sys.exit(1)
"""
ADMITTED = "admitted on the draft push"
FLIP_NEEDLE = "--review-mark <me>"


def world_high_unrecorded(rv, repo, sha):
    """An open high finding whose review file is finished but not committed."""
    rv.run_review(repo, "console", sha, BRANCH, reviewer=fake(HIGH), log=lambda _m: None)


DRAFT_CASES = [
    # (name, world, open PRs {branch: isDraft}, origin on the console's GitHub, command, refusal needle or None, stderr needle or None)
    (
        "draft: an open high finding, every review committed",
        world_high,
        {BRANCH: True},
        True,
        "git push origin %s" % BRANCH,
        None,
        ADMITTED,
    ),
    (
        "draft: a later refused push voids the admission line",
        world_high,
        {BRANCH: True, "main": True},
        True,
        "git push origin %s && git push origin %s:main" % (BRANCH, BRANCH),
        "--review-mark <me>",
        None,
    ),
    (
        "draft: HEAD of the dev branch with an open finding",
        world_high,
        {BRANCH: True},
        True,
        "git push origin HEAD",
        None,
        ADMITTED,
    ),
    (
        "draft: a clean branch pushes with no admission line",
        world_clean,
        {BRANCH: True},
        True,
        "git push origin %s" % BRANCH,
        None,
        None,
    ),
    (
        "draft: the PR is ready, not a draft",
        world_high,
        {BRANCH: False},
        True,
        "git push origin %s" % BRANCH,
        "--review-mark <me>",
        None,
    ),
    (
        "draft: no open PR for the branch",
        world_high,
        {},
        True,
        "git push origin %s" % BRANCH,
        "--review-mark <me>",
        None,
    ),
    (
        "draft: another remote than the console",
        world_high,
        {BRANCH: True},
        False,
        "git push origin %s" % BRANCH,
        "--review-mark <me>",
        None,
    ),
    (
        "draft: a push to main",
        world_high,
        {BRANCH: True, "main": True},
        True,
        "git push origin %s:main" % BRANCH,
        "--review-mark <me>",
        None,
    ),
    (
        "draft: an uncovered commit",
        world_unreviewed,
        {BRANCH: True},
        True,
        "git push origin %s" % BRANCH,
        "UNREVIEWED console",
        None,
    ),
    (
        "draft: an uncommitted review with an open finding",
        world_high_unrecorded,
        {BRANCH: True},
        True,
        "git push origin %s" % BRANCH,
        "UNRECORDED 1",
        None,
    ),
    (
        "draft: a hand-edited record",
        world_hand_edited,
        {BRANCH: True},
        True,
        "git push origin %s" % BRANCH,
        "MALFORMED",
        None,
    ),
]


def draft_world(base, world, prs, console_origin, store, rv):
    repo, sha = make_repo(base, "repo")
    world(rv, repo, sha)
    if console_origin:
        git(repo, "remote", "set-url", "origin", GH_ORIGIN_URL)
    rows = [
        {"number": 40 + n, "isDraft": d, "headRefName": b} for n, (b, d) in enumerate(prs.items())
    ]
    store.write_text(json.dumps(rows), encoding="utf-8")
    return repo


def run_drafts(base, rv, runner, store, flips_only=False):
    """Failures over DRAFT_CASES; with `flips_only` only the admit cases run, and each must now be refused."""
    fails = 0
    for n, (name, world, prs, console_origin, cmd, want, note) in enumerate(DRAFT_CASES):
        if flips_only and not (want is None and note):
            continue
        case_dir = base / ("draft%02d" % n)
        case_dir.mkdir()
        repo = draft_world(case_dir, world, prs, console_origin, store, rv)
        rc, text = runner(repo, cmd)
        blocked = rc != 0
        if flips_only:
            # Refused for the reason the admission exists to lift, never by a crash that happens to exit nonzero.
            ok = blocked and FLIP_NEEDLE in text
        elif want is None:
            # The admission line names the findings and destinations, never the push argv (a remote URL in it can carry a credential).
            ok = not blocked and (
                (note in text and "git push" not in text) if note else ADMITTED not in text
            )
        else:
            ok = blocked and want in text and ADMITTED not in text
        fails += not ok
        print(
            "%-58s want=%-8s %s"
            % (
                ("planted: " if flips_only else "") + name,
                "BLOCKED" if flips_only or want is not None else "allowed",
                "ok" if ok else "*** FAIL *** " + text[:400],
            )
        )
    return fails


def draft_controls(base, rv, store):
    """The ready flip (`wl_review.py --check`) and the merge (block_admin_merge) read `check_state`: the open finding the draft push admits still refuses there."""
    case_dir = base / "control"
    case_dir.mkdir()
    repo = draft_world(case_dir, world_high, {BRANCH: True}, True, store, rv)
    reasons, _lines = rv.check_state(repo, BRANCH)
    ok = "blocking" in reasons
    print(
        "%-58s want=%-8s %s"
        % (
            "control: check_state refuses the admitted finding",
            "BLOCKED",
            "ok" if ok else "*** FAIL *** %r" % reasons,
        )
    )
    return 0 if ok else 1


def payload(repo, cmd):
    return json.dumps({"tool_name": "Bash", "cwd": str(repo), "tool_input": {"command": cmd}})


def via_dispatch(repo, cmd):
    env = dict(os.environ, CLAUDE_PROJECT_DIR=str(repo))
    p = subprocess.run(
        [sys.executable, DISPATCH, STEM],
        input=payload(repo, cmd),
        capture_output=True,
        text=True,
        env=env,
        cwd=str(repo),
        check=False,
    )
    return p.returncode, p.stdout + p.stderr


_outside_defect = _edit_suite.outside_defect


def defect_runner(name="DEFECT"):
    _syspath.on_sys_path(str(HERE.parents[2]))
    hookio = importlib.import_module("rediacc_hooks.hookio")
    good = importlib.import_module("rediacc_hooks.guards." + STEM)
    old, new = getattr(good, name)
    src = pathlib.Path(str(good.__file__)).read_text(encoding="utf-8")
    if old not in _outside_defect(src, "DEFECT", "TWO_TREE_DEFECT", "DRAFT_DEFECT"):
        raise SystemExit("the DEFECT no longer applies to the guard outside its own declaration")
    ns: dict[str, typing.Any] = {"__name__": "broken_" + STEM, "__file__": good.__file__}
    exec(compile(src.replace(old, new), str(good.__file__), "exec"), ns)

    def run(repo, cmd):
        event = hookio.Event(
            payload(repo, cmd), cwd=str(repo), env={"CLAUDE_PROJECT_DIR": str(repo)}
        )
        rc = ns["run"](event)
        _rc, out, err = event.result(rc)
        return rc, out + err

    return run


def run_all(base, rv, runner, quiet=False):
    fails = 0
    for n, (name, world, cmd, want) in enumerate(CASES):
        case_dir = base / ("case%02d" % n)
        case_dir.mkdir()
        repo, sha = make_repo(case_dir, "repo")
        held = world(rv, repo, sha)
        try:
            rc, text = runner(repo, cmd.replace("{outside}", str(case_dir / "outside")))
        finally:
            if isinstance(held, subprocess.Popen):
                held.kill()
                held.wait()
                rv.release_lock(sha)
        blocked = rc != 0
        ok = (not blocked) if want is None else (blocked and want in text)
        fails += not ok
        if not quiet:
            print(
                "%-46s want=%-8s %s"
                % (
                    name,
                    "allowed" if want is None else "BLOCKED",
                    "ok" if ok else "*** FAIL *** " + text[:300],
                )
            )
    return fails


# ---- two trees (box LT12 of agent/plans/PLAN-two-track-merge-dev.md) ----------------------
# The main checkout on DEV_BRANCH and a linked worktree, the landing tree, on BRANCH, with the landing record in the common git dir. Each tree's branch carries one commit past `origin/main`, and a review, when a case gives one, is written and committed in that branch's OWN tree. A push typed in the other tree is judged there; with no record it stays a sibling repository's and passes, as before.
DEV_BRANCH = "0930-2"
RECORD_NAME = "rediacc-landing.json"


def two_trees(base, record=True, landing_reviewed=False):
    """`(main, landing)` for one two-tree case."""
    main, sha = make_repo(base, "main")
    landing = base / "landing"
    git(main, "checkout", "-q", "-b", DEV_BRANCH, "main")
    (main / "dev.py").write_text("c = 3\n", encoding="utf-8")
    git(main, "add", "dev.py")
    git(main, "commit", "-q", "-m", "fix(x): z")
    git(main, "worktree", "add", "-q", str(landing), BRANCH)
    if landing_reviewed:
        world_clean(_load_reviewer(), landing, sha)
    if record:
        common = pathlib.Path(git(main, "rev-parse", "--path-format=absolute", "--git-common-dir"))
        (common / RECORD_NAME).write_text(
            json.dumps({"path": os.path.realpath(landing), "branch": BRANCH}), encoding="utf-8"
        )
    return main, landing


TWO_TREE_CASES = [
    # (name, world kwargs, root "main"/"landing", command, refusal needle or None, flips under TWO_TREE_DEFECT)
    (
        "main root: the landing tree's unreviewed push",
        {},
        "main",
        "git -C {landing} push origin %s" % BRANCH,
        "UNREVIEWED console",
        True,
    ),
    (
        "main root: the landing push reviewed in its own tree",
        {"landing_reviewed": True},
        "main",
        "git -C {landing} push origin %s" % BRANCH,
        None,
        False,
    ),
    (
        "landing root: the main checkout's unreviewed push",
        {},
        "landing",
        "git -C {main} push origin %s" % DEV_BRANCH,
        "UNREVIEWED console",
        False,
    ),
    (
        "landing root: its own unreviewed push",
        {},
        "landing",
        "git push origin %s" % BRANCH,
        "UNREVIEWED console",
        False,
    ),
    (
        "no record: the sibling tree's push is not judged",
        {"record": False},
        "main",
        "git -C {landing} push origin %s" % BRANCH,
        None,
        False,
    ),
]


def run_two_trees(base, runner, flips_only=False):
    """Failures over TWO_TREE_CASES; with `flips_only`, only the flipping cases run, and each must MOVE."""
    fails = 0
    for n, (name, kw, at, cmd, want, flips) in enumerate(TWO_TREE_CASES):
        if flips_only and not flips:
            continue
        case_dir = base / ("two%02d" % n)
        case_dir.mkdir()
        main, landing = two_trees(case_dir, **kw)
        root = main if at == "main" else landing
        rc, text = runner(root, cmd.format(main=main, landing=landing))
        blocked = rc != 0
        ok = (not blocked) if want is None else (blocked and want in text)
        if flips_only:
            ok = not ok
        fails += not ok
        if not flips_only:
            print(
                "%-58s want=%-8s %s"
                % (
                    "two trees: " + name,
                    "allowed" if want is None else "BLOCKED",
                    "ok" if ok else "*** FAIL *** " + text[:300],
                )
            )
    return fails


def main():
    scratch = tempfile.mkdtemp(prefix="push-reviews-")
    old_tmp = os.environ.get("TMPDIR")
    old_path = os.environ.get("PATH", "")
    try:
        # The reviewer's locks, slots and logs live under TMPDIR; give the whole run its own, removed afterwards.
        os.environ["TMPDIR"] = os.path.join(scratch, "tmp")
        os.makedirs(os.environ["TMPDIR"])
        rv = _load_reviewer()
        real = pathlib.Path(scratch, "real")
        real.mkdir()
        fails = run_all(real, rv, via_dispatch)
        refusals = sum(1 for c in CASES if c[3] is not None)
        print("%d refusal case(s), %d allow case(s)" % (refusals, len(CASES) - refusals))
        planted_dir = pathlib.Path(scratch, "planted")
        planted_dir.mkdir()
        planted = run_all(planted_dir, rv, defect_runner(), quiet=True)
        print(
            "DEFECT planted: %d case(s) fail%s"
            % (planted, "" if planted else "  *** the suite cannot fail ***")
        )
        fails += planted == 0
        two_dir = pathlib.Path(scratch, "two")
        two_dir.mkdir()
        fails += run_two_trees(two_dir, via_dispatch)
        two_planted = pathlib.Path(scratch, "two-planted")
        two_planted.mkdir()
        unmoved = run_two_trees(two_planted, defect_runner("TWO_TREE_DEFECT"), flips_only=True)
        print(
            "TWO_TREE_DEFECT planted: %s"
            % ("every flipping case moved" if not unmoved else "%d case(s) did not move" % unmoved)
        )
        fails += unmoved
        stub_dir = pathlib.Path(scratch, "stub")
        stub_dir.mkdir()
        (stub_dir / "gh").write_text(GH_STUB, encoding="utf-8")
        (stub_dir / "gh").chmod(0o755)
        os.environ["PATH"] = "%s:%s" % (stub_dir, old_path)
        store = pathlib.Path(scratch, "fx-gh-prs.json")
        os.environ["FX_GH_PRS"] = str(store)
        draft_dir = pathlib.Path(scratch, "draft")
        draft_dir.mkdir()
        fails += run_drafts(draft_dir, rv, via_dispatch, store)
        fails += draft_controls(draft_dir, rv, store)
        draft_planted = pathlib.Path(scratch, "draft-planted")
        draft_planted.mkdir()
        fails += run_drafts(
            draft_planted, rv, defect_runner("DRAFT_DEFECT"), store, flips_only=True
        )
    finally:
        os.environ["PATH"] = old_path
        os.environ.pop("FX_GH_PRS", None)
        if old_tmp is None:
            os.environ.pop("TMPDIR", None)
        else:
            os.environ["TMPDIR"] = old_tmp
        shutil.rmtree(scratch, ignore_errors=True)
    print("FAILURES: %d" % fails)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
