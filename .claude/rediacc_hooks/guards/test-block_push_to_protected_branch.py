#!/usr/bin/env python3
"""Control harness for block_push_to_protected_branch.

WHY THIS FILE IS LOAD-BEARING. The guard declares `OWN_SUITE = True` (it was never bash: no direct-push-to-main guard existed before this incident), so it has no golden either and `test_guards_differential.py` instead REQUIRES a `test-<stem>.py` beside it -- see `test_every_port_has_goldens`. This is that file, and `check-hook-integrity.sh` credits the
guard with coverage under both directions because of it.

TWO REAL REPOS, ON DISK, BUILT ONCE. Half this guard's cases depend on which branch the checkout is ON (the implicit forms: a bare `git push`, `git push origin`, `git push origin HEAD`), and that is not something a fixed payload can encode -- it has to come from an actual `git symbolic-ref` read against an actual working tree. `MAIN_REPO` and `FEATURE_REPO` are built fresh in a
temp directory the first time this module runs, exactly the shape `test_guards_differential.py`'s own named git fixtures use (`git-main`, `git-ahead`) for the same reason, just not shared with that file: this guard's own suite owns its worlds.

IT DRIVES THE LIVE GUARD THROUGH THE DISPATCHER, for the reason the P7 cutover exists: a suite driving anything else keeps passing while the thing that actually runs goes unchecked.

THE FAST-FORWARD FALLBACK (box M2 of PLAN-plan-per-pr-loop, operator ruling 2026-10-02) needs a third kind of world: a console-shaped checkout on its live branch with a real bare `origin` (so `origin/<branch>` and `origin/main` are real refs), and a `gh` stub on PATH that answers both reads the guard makes, `gh pr view` and the GraphQL rollup `.ci/scripts/ci/ci-trace.py` sends. The stub's answers come from `FX_*` variables per case: the PR head, the CI Complete conclusion, the PR body, no PR, gh down. ci-trace itself runs for real; only GitHub is faked.

THE GITLAB MIRROR PUSH (operator ruling 2026-10-03, worklist #1cad85a1) needs a fourth: a console-shaped checkout whose `origin/main` already holds the merged work, a `gitlab` remote at the pinned mirror URL, and local `main` equal to `origin/main` unless a case moves it. The guard only reads these refs and the remote's URL, so nothing is ever pushed to GitLab. The git-level half cannot reach GitLab either, so its admitted cases drive the real `pre-push` file with the stdin git would hand it, and one real push proves a redirected `gitlab` is refused.

THE GIT-LEVEL TWIN is driven here too, with real `git push` into throwaway bare origins whose clones point `core.hooksPath` at `.claude/rediacc_hooks/git/`: the same fallback admitted, and every other push to `main` (a delete included) refused.
"""

import importlib.util
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import typing

import _hookpath

from rediacc_hooks.guards import _backup_push as BP
from rediacc_hooks.wellknown import GH_REPO

DISPATCH = str(pathlib.Path(__file__).resolve().parents[1] / "dispatch.py")

# ONE PID-STAMPED RUN DIRECTORY holds both fixture repos, and the next run sweeps it when this one was killed before `atexit` could fire: 114 `guard-push-main-*` repos had leaked into /tmp by 2026-09-24. See `rediacc_ci.runtmp`, loaded BY FILE rather than through a `sys.path` hop, which test_canonical_sys_path_hop.py freezes; it is stdlib-only for exactly this reason.
_RUNTMP = importlib.util.spec_from_file_location(
    "runtmp", pathlib.Path(__file__).resolve().parents[3] / ".ci" / "rediacc_ci" / "runtmp.py"
)
if _RUNTMP is None or _RUNTMP.loader is None:
    raise SystemExit(
        "%s: .ci/rediacc_ci/runtmp.py is missing; this suite cannot make its run dir" % __file__
    )
runtmp = importlib.util.module_from_spec(_RUNTMP)
_RUNTMP.loader.exec_module(runtmp)

# The mirror host is `githooks.MIRROR_HOST`, the one place it is typed; loaded BY FILE like `runtmp`, since the git hook layer sits outside any package path.
_GITHOOKS = importlib.util.spec_from_file_location(
    "githooks_for_push_guard",
    pathlib.Path(__file__).resolve().parents[1] / "git" / "githooks.py",
)
if _GITHOOKS is None or _GITHOOKS.loader is None:
    raise SystemExit("%s: .claude/rediacc_hooks/git/githooks.py is missing" % __file__)
githooks = importlib.util.module_from_spec(_GITHOOKS)
_GITHOOKS.loader.exec_module(githooks)

RUN_TMP = runtmp.run_dir("guard-push-main-")
GUARD_ARGV = [sys.executable, DISPATCH, "block_push_to_protected_branch"]

_FIXTURE_ENV = dict(
    os.environ,
    GIT_AUTHOR_NAME="Fixture",
    GIT_AUTHOR_EMAIL="fixture@example.invalid",
    GIT_COMMITTER_NAME="Fixture",
    GIT_COMMITTER_EMAIL="fixture@example.invalid",
    GIT_CONFIG_GLOBAL="/dev/null",
    GIT_CONFIG_SYSTEM="/dev/null",
)


def _make_repo(branch):
    d = tempfile.mkdtemp(prefix="repo-", dir=RUN_TMP)
    subprocess.run(
        ["git", "init", "-q", "-b", branch, d], check=True, capture_output=True, env=_FIXTURE_ENV
    )
    subprocess.run(
        ["git", "-C", d, "commit", "-q", "--allow-empty", "-m", "seed"],
        check=True,
        capture_output=True,
        env=_FIXTURE_ENV,
    )
    return d


MAIN_REPO = _make_repo("main")
FEATURE_REPO = _make_repo("0914-1")

HOOKS = pathlib.Path(__file__).resolve().parents[1] / "git"


def _git(repo, *args, env=None, check=True):
    proc = subprocess.run(
        ["git", *args],
        cwd=str(repo),
        capture_output=True,
        text=True,
        check=False,
        env=env or _FIXTURE_ENV,
    )
    if check and proc.returncode != 0:
        raise SystemExit("fixture git %s failed in %s: %s" % (args, repo, proc.stderr))
    return proc


# The plan gate's worlds (box L2): plans committed on the live branch, so the gate reads them at the pushed sha. `PLAN_WT` is ticked only in the working tree, never committed, which the gate must not count.
PLAN_DONE = "agent/plans/PLAN-fx-done.md"
PLAN_OPEN = "agent/plans/PLAN-fx-open.md"
PLAN_NOBOX = "agent/plans/PLAN-fx-nobox.md"
PLANS = {
    PLAN_DONE: "# PLAN-fx-done\nStatus: approved\n\n## Boxes\n- [x] A the first box is finished and ticked\n- [x] B the second box is finished and ticked\n",
    PLAN_OPEN: "# PLAN-fx-open\nStatus: approved\n\n## Boxes\n- [x] A the first box is finished and ticked\n- [ ] B the second box is still open on this branch\n",
    PLAN_NOBOX: "# PLAN-fx-nobox\nStatus: approved\n\nProse only, no boxes at all.\n",
}
# The two-plan world: a second finished plan committed at the pushed sha. Many plans ride one PR (operator ruling #48709b8c, 2026-12-05), so naming both changes nothing: the plan groups judge the push.
PLAN_DONE2 = "agent/plans/PLAN-fx-done2.md"


GROUPS_CONFIG = ".ci/config/plan-groups.json"


def _make_live(
    branch="0914-1",
    unpushed=False,
    main_moved=False,
    hooks=False,
    two_plans=False,
    parked=False,
    mode="advisory",
    plans=None,
):
    """A console-shaped checkout on `branch`, pushed to a real bare origin, one commit ahead of main.

    The seed commit on main carries `.ci/config/plan-groups.json` in `mode` (the plan gate is the plan-group verdict, merge groups R2: advisory prints the rows and refuses nothing, block refuses a lit group with an open box the PR touches), and the plans (`plans`, default PLANS) arrive in the branch's one commit, so every group is new in the PR. `two_plans` commits a second finished plan; `unpushed` adds a local commit `origin/<branch>` never saw; `main_moved` lands a commit on origin's main that the branch does not contain (a fast-forward is then impossible); `parked` is the 2026-10-08 shape (worklist #c1474aae): the PR branch stays pushed while the checkout moves to a new, unpushed branch `PARKED_BRANCH` carrying one more commit; `hooks` points `core.hooksPath` at the git-level hooks AFTER the fixture is built.
    """
    bare = pathlib.Path(tempfile.mkdtemp(prefix="origin-", dir=RUN_TMP))
    _git(bare, "init", "-q", "--bare", "--initial-branch=main")
    d = pathlib.Path(tempfile.mkdtemp(prefix="live-", dir=RUN_TMP))
    _git(d, "init", "-q", "--initial-branch=main")
    _git(d, "remote", "add", "origin", str(bare))
    (d / GROUPS_CONFIG).parent.mkdir(parents=True, exist_ok=True)
    (d / GROUPS_CONFIG).write_text(
        json.dumps({"mode": mode, "wiring": ["packages/cli/src/cli.ts"]}), encoding="utf-8"
    )
    _git(d, "add", "--", GROUPS_CONFIG)
    _git(d, "commit", "-q", "-m", "seed")
    _git(d, "push", "-q", "origin", "main")
    _git(d, "checkout", "-q", "-b", branch)
    plans = PLANS if plans is None else plans
    for rel, text in plans.items():
        (d / rel).parent.mkdir(parents=True, exist_ok=True)
        (d / rel).write_text(text, encoding="utf-8")
    _git(d, "add", "--", *plans)
    if two_plans:
        (d / PLAN_DONE2).write_text(
            PLANS[PLAN_DONE].replace("fx-done", "fx-done2"), encoding="utf-8"
        )
        _git(d, "add", "--", PLAN_DONE2)
    _git(d, "commit", "-q", "-m", "work")
    _git(d, "push", "-q", "origin", branch)
    if main_moved:
        other = pathlib.Path(tempfile.mkdtemp(prefix="other-", dir=RUN_TMP))
        _git(other, "clone", "-q", str(bare), ".")
        _git(other, "commit", "-q", "--allow-empty", "-m", "elsewhere")
        _git(other, "push", "-q", "origin", "main")
    _git(d, "fetch", "-q", "origin")
    if unpushed:
        _git(d, "commit", "-q", "--allow-empty", "-m", "local only")
    if parked:
        _git(d, "checkout", "-q", "-b", PARKED_BRANCH)
        _git(d, "commit", "-q", "--allow-empty", "-m", "parked work on the next branch")
    if hooks:
        _git(d, "config", "core.hooksPath", str(HOOKS))
    return d


# The branch the 2026-10-08 checkout moved to, while the PR's branch kept its pushed head.
PARKED_BRANCH = "0914-2"


def _tip(repo, ref):
    return _git(repo, "rev-parse", ref).stdout.strip()


LIVE = _make_live()
LIVE_AHEAD = _make_live(unpushed=True)
LIVE_BEHIND = _make_live(main_moved=True)
LIVE_SHA = _tip(LIVE, "origin/0914-1")
LIVE_TWO = _make_live(two_plans=True)
LIVE_TWO_SHA = _tip(LIVE_TWO, "origin/0914-1")
# Block mode with PLAN_OPEN's group lit (no wire box) and its open box new in the PR: refused whatever the body says.
LIVE_BLOCK = _make_live(mode="block")
LIVE_BLOCK_SHA = _tip(LIVE_BLOCK, "origin/0914-1")
# LIVE_BLOCK's twin with a row of the operational-reason ledger giving PR #7 its reason (review f4b0e9f3.1): the label admits the lit group only beside it.
REASON_LEDGER = "agent/ledgers/operational-reasons.jsonl"
REASON_ROW = json.dumps({"pr": 7, "reason": "fixture: the open box settles after the merge"}) + "\n"
LIVE_BLOCK_REASON = _make_live(mode="block", plans={**PLANS, REASON_LEDGER: REASON_ROW})
LIVE_BLOCK_REASON_SHA = _tip(LIVE_BLOCK_REASON, "origin/0914-1")
# The same row only in the working tree, never pushed: the gate reads the pushed commit, so it admits nothing (review 74d24f08.1).
LIVE_BLOCK_LOCAL_ROW = _make_live(mode="block")
LIVE_BLOCK_LOCAL_ROW_SHA = _tip(LIVE_BLOCK_LOCAL_ROW, "origin/0914-1")
(LIVE_BLOCK_LOCAL_ROW / REASON_LEDGER).parent.mkdir(parents=True, exist_ok=True)
(LIVE_BLOCK_LOCAL_ROW / REASON_LEDGER).write_text(REASON_ROW, encoding="utf-8")
# Block mode with every plan ticked: nothing to refuse.
LIVE_BLOCK_DONE = _make_live(mode="block", plans={PLAN_DONE: PLANS[PLAN_DONE]})
LIVE_BLOCK_DONE_SHA = _tip(LIVE_BLOCK_DONE, "origin/0914-1")
PARKED = _make_live(parked=True)
PARKED_SHA = _tip(PARKED, "origin/0914-1")
PARKED_LOCAL_SHA = _tip(PARKED, PARKED_BRANCH)
# One sha as the pushed tip of TWO MMDD-N branches: a sha names no branch, so the guard asks each branch's PR in turn.
TWIN = _make_live()
_git(TWIN, "push", "-q", "origin", "0914-1:refs/heads/0914-2")
_git(TWIN, "fetch", "-q", "origin")
TWIN_SHA = _tip(TWIN, "origin/0914-1")

# The host is read from the hook layer for every row below. This suite only requires a gitlab. host; the exact literal is pinned by test_the_mirror_host_is_the_pinned_literal in tests/test_githook_backup_ref.py, so a wrong host in `githooks` fails that test.
if not githooks.MIRROR_HOST.startswith("gitlab."):
    raise SystemExit("githooks.MIRROR_HOST is %r, want a gitlab. host" % githooks.MIRROR_HOST)
MIRROR_HOST = githooks.MIRROR_HOST
MIRROR_URL = "https://%s/rediacc-org/github/console.git" % MIRROR_HOST


def _make_mirror(on_main=True, url=MIRROR_URL, ahead=False, behind=False, hooks=False):
    """A console-shaped checkout right after a merge: `origin/main` holds the work, local `main` equals it, and `gitlab` is a remote at `url`.

    `ahead` adds a local commit on `main` origin never saw; `behind` lands a commit on origin's `main` after local `main` was set; `on_main` leaves the checkout on `main`, where step 6b of pr-merge.md runs.
    """
    d = _make_live()
    bare = _git(d, "remote", "get-url", "origin").stdout.strip()
    _git(d, "push", "-q", "origin", "0914-1:" + "m" + "ain")
    _git(d, "fetch", "-q", "origin")
    _git(d, "branch", "-f", "m" + "ain", "origin/" + "m" + "ain")
    if on_main:
        _git(d, "checkout", "-q", "m" + "ain")
    if ahead:
        _git(d, "checkout", "-q", "m" + "ain")
        _git(d, "commit", "-q", "--allow-empty", "-m", "local only on main")
        if not on_main:
            _git(d, "checkout", "-q", "0914-1")
    if behind:
        other = pathlib.Path(tempfile.mkdtemp(prefix="other-", dir=RUN_TMP))
        _git(other, "clone", "-q", "-b", "m" + "ain", bare, ".")
        _git(other, "commit", "-q", "--allow-empty", "-m", "elsewhere")
        _git(other, "push", "-q", "origin", "m" + "ain")
        _git(d, "fetch", "-q", "origin")
    if url is not None:
        _git(d, "remote", "add", "gitlab", url)
    if hooks:
        _git(d, "config", "core.hooksPath", str(HOOKS))
    return pathlib.Path(d)


MIRROR = _make_mirror()
MIRROR_FEATURE = _make_mirror(on_main=False)
MIRROR_WRONG_URL = _make_mirror(url="https://gitlab.example.invalid/rediacc-org/github/console.git")
MIRROR_WRONG_PATH = _make_mirror(url="https://%s/someone/else.git" % MIRROR_HOST)
MIRROR_AHEAD = _make_mirror(ahead=True)
MIRROR_BEHIND = _make_mirror(behind=True)
MIRROR_NO_REMOTE = _make_mirror(url=None)

# `gh` for the fallback's two reads: `gh pr view <b> --json ...` and ci-trace's `gh api graphql` rollup (the PR query names `pullRequests(`, the branch fallback names `ref(`). Every answer comes from an FX_* variable the case sets.
GH_STUB = r"""#!/usr/bin/env python3
import json, os, sys
a = sys.argv[1:]
mode = os.environ.get("FX_GH", "ok")
head = os.environ.get("FX_HEAD", "")
ci = os.environ.get("FX_CI", "SUCCESS")
body = os.environ.get("FX_BODY", "The fallback fixture's PR body.")
# The PR labels, a comma list (ruling ASKED:2026-12-09T11:13Z: the `operational-reason` label is the open-box escape).
labels = [{"name": n} for n in os.environ.get("FX_LABELS", "").split(",") if n]
if mode == "down":
    sys.stderr.write("gh: could not connect\n")
    sys.exit(1)
# FX_FLAKY=<n>: the first n `pr view` calls (counted in the file FX_COUNT) fail the way gh renders a 502; FX_THREADS_DOWN: the review-thread read alone fails.
flaky = int(os.environ.get("FX_FLAKY", "0"))
if flaky and a[:2] == ["pr", "view"]:
    counter = os.environ["FX_COUNT"]
    seen = int(open(counter).read()) if os.path.exists(counter) else 0
    open(counter, "w").write(str(seen + 1))
    if seen < flaky:
        sys.stderr.write("gh: Server Error (HTTP 502)\n")
        sys.exit(1)
if a[:2] == ["pr", "view"]:
    repo = a[a.index("--repo") + 1] if "--repo" in a else ""
    if repo != "__GH_REPO__":
        # A submodule's PR (the submodule fallback): answered only for FX_SUB_REPO, so a guard asking the wrong repository reads no PR.
        if os.environ.get("FX_SUB") == "nopr" or repo != os.environ.get("FX_SUB_REPO", "rediacc/sm"):
            sys.stderr.write('no pull requests found for branch "%s"\n' % a[2])
            sys.exit(1)
        print(json.dumps({
            "number": 3,
            "state": os.environ.get("FX_SUB_STATE", "OPEN"),
            "headRefName": os.environ.get("FX_SUB_REF", a[2]),
            "headRefOid": os.environ.get("FX_SUB_HEAD", head),
            "mergeStateStatus": os.environ.get("FX_SUB_MERGE", "CLEAN"),
        }))
        sys.exit(0)
    if mode == "nopr" or a[2] == os.environ.get("FX_NOPR_FOR"):
        sys.stderr.write('no pull requests found for branch "%s"\n' % a[2])
        sys.exit(1)
    pr = {"number": 7, "state": os.environ.get("FX_STATE", "OPEN"), "headRefOid": head, "body": body, "labels": labels}
    if mode == "nobody":
        del pr["body"]
    if mode == "nolabels":
        del pr["labels"]
    if mode == "nonumber":
        del pr["number"]
    print(json.dumps(pr))
    sys.exit(0)
if a[:2] == ["api", "graphql"]:
    query = " ".join(a)
    if "reviewThreads" in query:
        if os.environ.get("FX_THREADS_DOWN"):
            sys.stderr.write("gh: could not connect\n")
            sys.exit(1)
        # FX_THREADS: one isResolved flag per thread ("1" resolved, "0" not); FX_THREADS_TOTAL a totalCount beyond the nodes returned.
        nodes = [{"isResolved": f == "1"} for f in os.environ.get("FX_THREADS", "1").split(",") if f]
        total = int(os.environ.get("FX_THREADS_TOTAL", len(nodes)))
        print(json.dumps({"data": {"repository": {"pullRequest": {"reviewThreads": {"totalCount": total, "nodes": nodes}}}}}))
        sys.exit(0)
    if "pullRequests(" in query:
        if mode == "nopr":
            print(json.dumps({"data": {"repository": {"pullRequests": {"nodes": []}}}}))
            sys.exit(0)
        done = ci != "IN_PROGRESS"
        ctx = {
            "__typename": "CheckRun",
            "name": "CI Complete",
            "status": "COMPLETED" if done else "IN_PROGRESS",
            "conclusion": ci if done else None,
            "databaseId": 1,
            "detailsUrl": "",
            "checkSuite": {"workflowRun": {"databaseId": 9}},
        }
        nodes = [ctx]
        extra = os.environ.get("FX_EXTRA", "")
        if extra:
            # A failing context no workflow on the head defines, as main's retired ops-review-status.yml posted on #591.
            nodes.append({"__typename": "StatusContext", "context": extra, "state": "FAILURE", "targetUrl": ""})
        commit = {
            "oid": head,
            "statusCheckRollup": {
                "state": "PENDING" if not done else "FAILURE" if (ci != "SUCCESS" or extra) else "SUCCESS",
                "contexts": {
                    "totalCount": len(nodes),
                    "pageInfo": {"hasNextPage": False, "endCursor": None},
                    "nodes": nodes,
                },
            },
        }
        pr = {"number": 7, "url": "u", "isDraft": False, "commits": {"nodes": [{"commit": commit}]}}
        print(json.dumps({"data": {"repository": {"pullRequests": {"nodes": [pr]}}}}))
        sys.exit(0)
    print(json.dumps({"data": {"repository": {"pushedAt": None, "ref": None}}}))
    sys.exit(0)
print("[]")
"""
STUB_DIR = pathlib.Path(tempfile.mkdtemp(prefix="stub-", dir=RUN_TMP))
(STUB_DIR / "gh").write_text(GH_STUB.replace("__GH_REPO__", GH_REPO), encoding="utf-8")
(STUB_DIR / "gh").chmod(0o755)


def fx(**over):
    """The environment one fallback case runs in: the stub first on PATH, the PR head at the live tip."""
    env = {"PATH": "%s:%s" % (STUB_DIR, os.environ["PATH"]), "FX_HEAD": LIVE_SHA}
    env.update({"FX_" + k.upper(): v for k, v in over.items()})
    return env


# Assembled rather than written, so a mention of the destination this guard exists to protect never itself reads as a call site the prose-style scan has to reason about.
MAIN = "m" + "ain"
BRANCH = "0914-1"

CASES = [
    # (name, command, cwd-or-None, expect_blocked) ---- explicit destinations ---------------
    ("the incident's own shape", "git push origin HEAD:%s" % MAIN, None, True),
    ("a bare destination name", "git push origin %s" % MAIN, None, True),
    ("an explicit source, destination main", "git push origin %s:%s" % (BRANCH, MAIN), None, True),
    ("the refs-qualified long form", "git push origin refs/heads/%s" % MAIN, None, True),
    ("the empty-source delete form", "git push origin :%s" % MAIN, None, True),
    ("the flagged delete form", "git push origin --delete %s" % MAIN, None, True),
    ("--all pushes every branch, main included", "git push --all origin", None, True),
    ("a wrapper payload is still scanned", 'eval "git push origin %s"' % MAIN, None, True),
    (
        "explicit destination wins regardless of the checkout's own branch",
        "git push origin %s" % MAIN,
        FEATURE_REPO,
        True,
    ),
    # ---- implicit destinations: depend on the checkout ------------------------------------
    ("a bare push while checked out on main", "git push", MAIN_REPO, True),
    ("a remote with no refspec while on main", "git push origin", MAIN_REPO, True),
    ("HEAD with no colon while on main", "git push origin HEAD", MAIN_REPO, True),
    ("a bare push while NOT on main", "git push", FEATURE_REPO, False),
    ("a remote with no refspec while NOT on main", "git push origin", FEATURE_REPO, False),
    ("HEAD with no colon while NOT on main", "git push origin HEAD", FEATURE_REPO, False),
    # ---- the allow direction ----------------------------------------------------------------
    ("an ordinary push to a feature branch", "git push origin %s" % BRANCH, None, False),
    ("a branch merely prefixed with main", "git push origin %s-2" % MAIN, None, False),
    ("a branch merely suffixed onto main", "git push origin not-%s" % MAIN, None, False),
    (
        "an explicit non-main destination overrides ambiguity even while on main",
        "git push origin feature-x",
        MAIN_REPO,
        False,
    ),
    ("a dry run publishes nothing", "git push --dry-run origin %s" % MAIN, MAIN_REPO, False),
    (
        "tags only, no branch ref moves, even while on main",
        "git push --tags origin",
        MAIN_REPO,
        False,
    ),
    ("prose about pushing is not a push", "echo 'never push straight to %s'" % MAIN, None, False),
    ("git pull is not git push", "git pull --rebase", None, False),
    (
        "cd into a submodule pushing its own feature branch",
        "cd private/renet && git push origin %s" % BRANCH,
        None,
        False,
    ),
    ("an empty command", "", None, False),
    ("git log mentioning push is not a push", "git log --grep push", None, False),
    # ---- the global-option hole, measured 2026-10-02 at rc 0 ------------------------------
    ("-C before push, destination main", "git -C . push origin HEAD:%s" % MAIN, None, True),
    ("-c before push, destination main", "git -c a=b push origin %s" % MAIN, None, True),
    (
        "--no-pager before push, the delete form",
        "git --no-pager push origin :%s" % MAIN,
        None,
        True,
    ),
    (
        "a dry run beside a real push to main",
        "git push --dry-run origin x; git push origin HEAD:%s" % MAIN,
        None,
        True,
    ),
    # ---- M2: the fast-forward fallback, admitted -----------------------------------------
    ("M2 ff of the live branch", "git push origin 0914-1:%s" % MAIN, LIVE, False, fx()),
    ("M2 ff of origin/<live>", "git push origin origin/0914-1:%s" % MAIN, LIVE, False, fx()),
    ("M2 ff of the tip sha", "git push origin %s:%s" % (LIVE_SHA, MAIN), LIVE, False, fx()),
    (
        "M2 ff inside a timeout wrapper",
        "timeout 120 git push origin 0914-1:%s" % MAIN,
        LIVE,
        False,
        fx(),
    ),
    (
        "M2 ff, refs spellings both sides",
        "git push origin refs/remotes/origin/0914-1:refs/heads/%s" % MAIN,
        LIVE,
        False,
        fx(),
    ),
    # Operator ruling 2026-10-03: CI Complete decides, not the tracer's whole verdict. A failing context beside a green CI Complete (main's retired "Review Complete" on #591) does not refuse.
    (
        "M2 ff admitted with CI Complete green beside a failing non-required context",
        "git push origin 0914-1:%s" % MAIN,
        LIVE,
        False,
        fx(extra="Review Complete"),
    ),
    # ---- M2: the PR is read from the pushed source, never the checkout (worklist #c1474aae) -
    (
        "M2 parked: origin/<PR branch> from a checkout on the next branch",
        "git push origin origin/0914-1:%s" % MAIN,
        PARKED,
        False,
        fx(head=PARKED_SHA),
    ),
    (
        "M2 parked: the PR branch's own name from the next branch",
        "git push origin 0914-1:%s" % MAIN,
        PARKED,
        False,
        fx(head=PARKED_SHA),
    ),
    (
        "M2 parked: the PR head's sha from the next branch",
        "git push origin %s:%s" % (PARKED_SHA, MAIN),
        PARKED,
        False,
        fx(head=PARKED_SHA),
    ),
    (
        "M2 parked: a sha that is no branch's pushed tip",
        "git push origin %s:%s" % (PARKED_LOCAL_SHA, MAIN),
        PARKED,
        True,
        fx(head=PARKED_LOCAL_SHA),
        "not the pushed tip of any MMDD-N branch",
    ),
    (
        "M2 parked: a pushed tip that is not the PR's head",
        "git push origin %s:%s" % (PARKED_SHA, MAIN),
        PARKED,
        True,
        fx(head="f" * 40),
        "is not the head of PR",
    ),
    (
        "M2 parked: the checkout's own unpushed branch",
        "git push origin %s:%s" % (PARKED_BRANCH, MAIN),
        PARKED,
        True,
        fx(head=PARKED_LOCAL_SHA),
        "does not exist here",
    ),
    # ---- M2: one sha, the pushed tip of two MMDD-N branches: the first branch has no PR, the second passes -------
    (
        "M2 twin tips: the first branch has no PR, the second's PR admits",
        "git push origin %s:%s" % (TWIN_SHA, MAIN),
        TWIN,
        False,
        fx(head=TWIN_SHA, nopr_for="0914-1"),
    ),
    (
        "M2 twin tips control: neither branch has an open PR",
        "git push origin %s:%s" % (TWIN_SHA, MAIN),
        TWIN,
        True,
        fx(head=TWIN_SHA, gh="nopr"),
    ),
    # ---- M2: refused, one condition at a time --------------------------------------------
    ("M2 CI Complete failed", "git push origin 0914-1:%s" % MAIN, LIVE, True, fx(ci="FAILURE")),
    (
        "M2 CI Complete still running",
        "git push origin 0914-1:%s" % MAIN,
        LIVE,
        True,
        fx(ci="IN_PROGRESS"),
    ),
    (
        "M2 the sha is not the PR head",
        "git push origin 0914-1:%s" % MAIN,
        LIVE,
        True,
        fx(head="f" * 40),
    ),
    ("M2 no PR for the branch", "git push origin 0914-1:%s" % MAIN, LIVE, True, fx(gh="nopr")),
    ("M2 gh cannot answer", "git push origin 0914-1:%s" % MAIN, LIVE, True, fx(gh="down")),
    # ---- L2: the plan gate is the plan-group verdict (merge groups R2, R7), the fallback's last condition ----
    # Advisory mode (LIVE): the rows print and nothing is refused, whatever the body names or omits.
    (
        "L2 advisory: an open plan named passes",
        "git push origin 0914-1:%s" % MAIN,
        LIVE,
        False,
        fx(body="Plan: %s" % PLAN_OPEN),
    ),
    (
        "L2 advisory: a body with no Plan line passes",
        "git push origin 0914-1:%s" % MAIN,
        LIVE,
        False,
        fx(body="Some prose about the work."),
    ),
    # A PR answer with no labels is refused by the fallback's own field check (PR_FIELDS, 65f2a27e.2), whatever the plan gate says; the body is not a field it reads.
    (
        "M2 a PR answer with no labels is refused by the field check",
        "git push origin 0914-1:%s" % MAIN,
        LIVE,
        True,
        fx(gh="nolabels"),
        "`labels`",
    ),
    (
        "M2 a PR answer with no body passes the field check",
        "git push origin 0914-1:%s" % MAIN,
        LIVE,
        False,
        fx(gh="nobody"),
    ),
    (
        "L2 advisory: two plans at the pushed sha pass",
        "git push origin 0914-1:%s" % MAIN,
        LIVE_TWO,
        False,
        fx(head=LIVE_TWO_SHA, body="Plan: %s, %s" % (PLAN_DONE, PLAN_DONE2)),
    ),
    # Block mode (LIVE_BLOCK): PLAN_OPEN's group is lit with an open box the PR adds, so the fallback is refused whatever the body says.
    (
        "L2 block: a lit group with an open box is refused",
        "git push origin 0914-1:%s" % MAIN,
        LIVE_BLOCK,
        True,
        fx(head=LIVE_BLOCK_SHA, body="Plan: %s" % PLAN_OPEN),
    ),
    (
        "L2 block: a body naming only the ticked plan changes nothing",
        "git push origin 0914-1:%s" % MAIN,
        LIVE_BLOCK,
        True,
        fx(head=LIVE_BLOCK_SHA, body="Plan: %s" % PLAN_DONE),
    ),
    (
        "L2 block: an Operational-Reason line admits nothing",
        "git push origin 0914-1:%s" % MAIN,
        LIVE_BLOCK,
        True,
        fx(
            head=LIVE_BLOCK_SHA,
            body="Plan: %s\nOperational-Reason: GitHub cannot rebase this PR" % PLAN_OPEN,
        ),
    ),
    # The open-box escape is the `operational-reason` PR label (ruling ASKED:2026-12-09T11:13Z); its no-label twin is the first L2 block row.
    (
        "L2 block: the operational-reason label admits the lit group",
        "git push origin 0914-1:%s" % MAIN,
        LIVE_BLOCK_REASON,
        False,
        fx(head=LIVE_BLOCK_REASON_SHA, labels="operational-reason"),
    ),
    (
        "L2 block: the label with no ledger row for the PR refuses",
        "git push origin 0914-1:%s" % MAIN,
        LIVE_BLOCK,
        True,
        fx(head=LIVE_BLOCK_SHA, labels="operational-reason"),
        "operational-reasons.jsonl",
    ),
    (
        "L2 block: the label with an unpushed ledger row refuses",
        "git push origin 0914-1:%s" % MAIN,
        LIVE_BLOCK_LOCAL_ROW,
        True,
        fx(head=LIVE_BLOCK_LOCAL_ROW_SHA, labels="operational-reason"),
        "operational-reasons.jsonl",
    ),
    (
        "L2 block: another label admits nothing",
        "git push origin 0914-1:%s" % MAIN,
        LIVE_BLOCK,
        True,
        fx(head=LIVE_BLOCK_SHA, labels="bug,release"),
        "operational-reason",
    ),
    # Control: block mode with every group complete passes.
    (
        "L2 block: every box ticked passes",
        "git push origin 0914-1:%s" % MAIN,
        LIVE_BLOCK_DONE,
        False,
        fx(head=LIVE_BLOCK_DONE_SHA, body="Plan: %s" % PLAN_DONE),
    ),
    # 65f2a27e.2: a PR answer missing a field is refused by that field's name, not as "PR #None".
    (
        "M2 the PR answer has no number",
        "git push origin 0914-1:%s" % MAIN,
        LIVE,
        True,
        fx(gh="nonumber"),
        "`number`",
    ),
    (
        "M2 a local commit origin never saw",
        "git push origin 0914-1:%s" % MAIN,
        LIVE_AHEAD,
        True,
        fx(head=_tip(LIVE_AHEAD, "0914-1")),
    ),
    (
        "M2 main moved: not a fast-forward",
        "git push origin 0914-1:%s" % MAIN,
        LIVE_BEHIND,
        True,
        fx(head=_tip(LIVE_BEHIND, "0914-1")),
    ),
    ("M2 HEAD as the source", "git push origin HEAD:%s" % MAIN, LIVE, True, fx()),
    ("M2 --force", "git push --force origin 0914-1:%s" % MAIN, LIVE, True, fx()),
    (
        "M2 --force-with-lease",
        "git push --force-with-lease origin 0914-1:%s" % MAIN,
        LIVE,
        True,
        fx(),
    ),
    ("M2 a plus refspec", "git push origin +0914-1:%s" % MAIN, LIVE, True, fx()),
    ("M2 two refspecs", "git push origin 0914-1:%s 0914-1" % MAIN, LIVE, True, fx()),
    ("M2 --follow-tags", "git push --follow-tags origin 0914-1:%s" % MAIN, LIVE, True, fx()),
    ("M2 --tags beside it", "git push --tags origin 0914-1:%s" % MAIN, LIVE, True, fx()),
    ("M2 another remote", "git push upstream 0914-1:%s" % MAIN, LIVE, True, fx()),
    ("M2 another branch's tip", "git push origin %s:%s" % (MAIN, MAIN), LIVE, True, fx()),
    ("M2 the delete form", "git push origin --delete %s" % MAIN, LIVE, True, fx()),
    (
        "M2 two pushes to main",
        "git push origin 0914-1:%s && git push origin 0914-1:%s" % (MAIN, MAIN),
        LIVE,
        True,
        fx(),
    ),
    (
        "M2 from a checkout on main",
        "git push origin %s:%s" % (MAIN, MAIN),
        MAIN_REPO,
        True,
        fx(),
    ),
    # ---- the GitLab mirror push (operator ruling 2026-10-03), admitted --------------------
    (
        "mirror: the pr-merge 6b spelling",
        "git push gitlab refs/heads/%s:refs/heads/%s --follow-tags" % (MAIN, MAIN),
        MIRROR,
        False,
    ),
    (
        "mirror: the 6b spelling inside its timeout wrapper",
        "GIT_TERMINAL_PROMPT=0 timeout 120 git push gitlab refs/heads/%s:refs/heads/%s --follow-tags"
        % (MAIN, MAIN),
        MIRROR,
        False,
    ),
    ("mirror: the short main:main spelling", "git push gitlab %s:%s" % (MAIN, MAIN), MIRROR, False),
    ("mirror: -q and -v", "git push -q -v gitlab %s:%s" % (MAIN, MAIN), MIRROR, False),
    (
        "mirror: from a checkout on the live branch",
        "git push gitlab %s:%s --follow-tags" % (MAIN, MAIN),
        MIRROR_FEATURE,
        False,
    ),
    # ---- the mirror push, refused one condition at a time ----------------------------------
    ("mirror: --force", "git push --force gitlab %s:%s" % (MAIN, MAIN), MIRROR, True),
    ("mirror: -f", "git push -f gitlab %s:%s" % (MAIN, MAIN), MIRROR, True),
    (
        "mirror: --force-with-lease",
        "git push --force-with-lease gitlab %s:%s" % (MAIN, MAIN),
        MIRROR,
        True,
    ),
    ("mirror: a plus refspec", "git push gitlab +%s:%s" % (MAIN, MAIN), MIRROR, True),
    (
        "mirror: --mirror beside the refspec",
        "git push --mirror gitlab %s:%s" % (MAIN, MAIN),
        MIRROR,
        True,
    ),
    ("mirror: a bare --mirror off main", "git push --mirror gitlab", MIRROR_FEATURE, True),
    ("mirror: --all", "git push --all gitlab", MIRROR_FEATURE, True),
    ("mirror: --tags beside it", "git push --tags gitlab %s:%s" % (MAIN, MAIN), MIRROR, True),
    ("mirror: --delete", "git push gitlab --delete %s" % MAIN, MIRROR, True),
    ("mirror: the empty-source delete", "git push gitlab :%s" % MAIN, MIRROR, True),
    ("mirror: a second refspec", "git push gitlab %s:%s 0914-1" % (MAIN, MAIN), MIRROR, True),
    ("mirror: a bare main with no colon", "git push gitlab %s" % MAIN, MIRROR_FEATURE, True),
    ("mirror: HEAD as the source", "git push gitlab HEAD:%s" % MAIN, MIRROR, True),
    ("mirror: another branch as the source", "git push gitlab 0914-1:%s" % MAIN, MIRROR, True),
    ("mirror: a different remote", "git push upstream %s:%s" % (MAIN, MAIN), MIRROR, True),
    (
        "mirror: origin is the fallback, not the mirror",
        "git push origin %s:%s" % (MAIN, MAIN),
        MIRROR,
        True,
    ),
    (
        "mirror: gitlab at the wrong host",
        "git push gitlab %s:%s" % (MAIN, MAIN),
        MIRROR_WRONG_URL,
        True,
        None,
        "not the console mirror",
    ),
    (
        "mirror: gitlab at the wrong path",
        "git push gitlab %s:%s" % (MAIN, MAIN),
        MIRROR_WRONG_PATH,
        True,
        None,
        "not the console mirror",
    ),
    (
        "mirror: no gitlab remote at all",
        "git push gitlab %s:%s" % (MAIN, MAIN),
        MIRROR_NO_REMOTE,
        True,
    ),
    (
        "mirror: local main ahead of origin/main",
        "git push gitlab %s:%s" % (MAIN, MAIN),
        MIRROR_AHEAD,
        True,
        None,
        "ahead of",
    ),
    (
        "mirror: local main behind origin/main",
        "git push gitlab %s:%s" % (MAIN, MAIN),
        MIRROR_BEHIND,
        True,
        None,
        "behind",
    ),
    (
        "mirror: -C into another repository",
        "git -C %s push gitlab %s:%s" % (MAIN_REPO, MAIN, MAIN),
        MIRROR,
        True,
    ),
    (
        "mirror: two mirror pushes in one command",
        "git push gitlab %s:%s && git push gitlab %s:%s" % (MAIN, MAIN, MAIN, MAIN),
        MIRROR,
        True,
    ),
]

# BOX G5 OF PLAN-local-first-delivery: the shared backup-ref cases (`_backup_push.CASES`) in checkouts ON main. This guard judges only a push reaching main, and none of the shared commands names it, so each is allowed before G5 and after. The same commands with `HEAD:main` added are the ones that matter here: the predicate admits only a push whose EVERY destination is under `refs/backup/`, so each must still be refused.
BACKUP_WORLDS = {
    True: BP.plant(_make_repo(MAIN)),
    False: BP.plant(_make_repo(MAIN), pinned=False),
}
for _label, _command, _pinned, _admitted in BP.CASES:
    CASES.append((_label, _command, BACKUP_WORLDS[_pinned], False))
    CASES.append(
        (_label + ", plus HEAD:main", "%s HEAD:%s" % (_command, MAIN), BACKUP_WORLDS[_pinned], True)
    )


def run(command, cwd, extra=None, argv=None):
    env = dict(os.environ)
    env.update(extra or {})
    if env.get("FX_COUNT"):
        pathlib.Path(env["FX_COUNT"]).unlink(missing_ok=True)
    if cwd is not None:
        env["CLAUDE_PROJECT_DIR"] = str(cwd)
    proc = subprocess.run(
        argv or GUARD_ARGV,
        input=json.dumps({"tool_name": "Bash", "tool_input": {"command": command}}),
        capture_output=True,
        text=True,
        check=False,
        env=env,
    )
    if argv is not None and proc.returncode not in (0, 2):
        raise SystemExit(
            "broken-copy runner crashed (rc %d): %s" % (proc.returncode, proc.stderr[-800:])
        )
    return proc.returncode != 0, proc.stderr


fails = 0
blocked = 0
for case in CASES:
    name, command, cwd, want = case[:4]
    got, err = run(command, cwd, case[4] if len(case) > 4 else None)
    blocked += got
    ok = got == want
    # A sixth element is text the refusal must carry, for a case whose point is the message.
    if ok and len(case) > 5 and case[5] not in err:
        ok = False
        err = "missing %r in: %s" % (case[5], err)
    fails += not ok
    print(
        "%-72s want=%-9s got=%-9s %s"
        % (
            name,
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else "allowed",
            "ok" if ok else "*** FAIL ***",
        )
    )
    if not ok and err:
        print("    stderr: %s" % err.strip().splitlines()[:3])


# ---- the git-level pre-push twin (.claude/rediacc_hooks/git/pre-push) ------------------------
def pushed(repo, *args):
    proc = _git(repo, "push", "-q", *args, check=False)
    return proc.returncode != 0, proc.stderr


GIT_CASES: list[tuple[str, dict[str, typing.Any], tuple[str, ...], bool]] = [
    # (name, fixture kwargs, push args, expect_refused)
    ("git-level: ff of the live branch's pushed tip", {}, ("origin", "0914-1:%s" % MAIN), False),
    ("git-level: ff of origin/<live>", {}, ("origin", "origin/0914-1:%s" % MAIN), False),
    (
        "git-level: ff of origin/<PR branch> from the next branch's checkout",
        {"parked": True},
        ("origin", "origin/0914-1:%s" % MAIN),
        False,
    ),
    (
        "git-level: the next branch's unpushed commit",
        {"parked": True},
        ("origin", "%s:%s" % (PARKED_BRANCH, MAIN)),
        True,
    ),
    (
        "git-level: a local commit origin never saw",
        {"unpushed": True},
        ("origin", "0914-1:%s" % MAIN),
        True,
    ),
    (
        "git-level: not a fast-forward, forced",
        {"main_moved": True},
        ("--force", "origin", "0914-1:%s" % MAIN),
        True,
    ),
    ("git-level: the delete form", {}, ("origin", ":%s" % MAIN), True),
    (
        "git-level: main beside another ref",
        {},
        ("origin", "0914-1:%s" % MAIN, "0914-1:0914-9"),
        True,
    ),
    ("git-level: from a checkout on main", {"branch": MAIN}, ("origin", "HEAD:%s" % MAIN), True),
]

print()
for name, kwargs, args, want in GIT_CASES:
    if kwargs.get("branch") == MAIN:
        repo = _make_live(hooks=True)
        _git(repo, "checkout", "-q", MAIN)
        # The fixture's own commit on main, past the commit-msg twin with the override (fixture setup, not the push under test).
        _git(
            repo,
            "commit",
            "-q",
            "--allow-empty",
            "-m",
            "on main",
            env=dict(_FIXTURE_ENV, COMMIT_POLICY_OK="1"),
        )
    else:
        repo = _make_live(hooks=True, **kwargs)
    # The bare origin's HEAD names the live branch, so git's own "refusing to delete the current branch" never answers for the hook.
    bare = _git(repo, "remote", "get-url", "origin").stdout.strip()
    _git(bare, "symbolic-ref", "HEAD", "refs/heads/0914-1")
    got, err = pushed(repo, *args)
    # A refusal counts only when it is the HOOK's: git refusing on its own (a non-fast-forward, a remote rule) proves nothing about pre-push.
    got = got and "commit-policy:" in err
    blocked += got
    ok = got == want
    fails += not ok
    print(
        "%-72s want=%-9s got=%-9s %s"
        % (
            name,
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else "allowed",
            "ok" if ok else "*** FAIL ***",
        )
    )
    if not ok and err:
        print("    stderr: %s" % err.strip().splitlines()[:3])


# ---- the git-level mirror push: the real pre-push file, fed what git hands it ------------
def hook(repo, remote, url, lines):
    proc = subprocess.run(
        [sys.executable, str(HOOKS / "pre-push"), remote, url],
        input="".join("%s\n" % " ".join(line) for line in lines),
        cwd=str(repo),
        capture_output=True,
        text=True,
        check=False,
        env=_FIXTURE_ENV,
    )
    return proc.returncode != 0 and "commit-policy:" in proc.stderr, proc.stderr


ZERO = "0" * 40
HEADS_MAIN = "refs/heads/" + MAIN


def _main_line(repo, old=None, local=None):
    sha = local or _tip(repo, HEADS_MAIN)
    return [HEADS_MAIN, sha, HEADS_MAIN, old or _tip(repo, sha + "~1")]


def _tag(repo, name):
    _git(repo, "tag", "-a", "-m", name, name, HEADS_MAIN)
    return ["refs/tags/" + name, _tip(repo, "refs/tags/" + name), "refs/tags/" + name, ZERO]


HOOK_MIRROR = _make_mirror()
HOOK_AHEAD = _make_mirror(ahead=True)
HOOK_BEHIND = _make_mirror(behind=True)
TAG_LINE = _tag(HOOK_MIRROR, "v9.9.9")
MIRROR_CASES = [
    # (name, repo, remote, url, stdin lines, expect_refused)
    ("git-level mirror: main", HOOK_MIRROR, "gitlab", MIRROR_URL, [_main_line(HOOK_MIRROR)], False),
    (
        "git-level mirror: main plus a new tag (--follow-tags)",
        HOOK_MIRROR,
        "gitlab",
        MIRROR_URL,
        [_main_line(HOOK_MIRROR), TAG_LINE],
        False,
    ),
    (
        "git-level mirror: the wrong URL",
        HOOK_MIRROR,
        "gitlab",
        "https://gitlab.example.invalid/rediacc-org/github/console.git",
        [_main_line(HOOK_MIRROR)],
        True,
    ),
    (
        "git-level mirror: a local path URL",
        HOOK_MIRROR,
        "gitlab",
        "/tmp/x.git",
        [_main_line(HOOK_MIRROR)],
        True,
    ),
    (
        "git-level mirror: the delete form",
        HOOK_MIRROR,
        "gitlab",
        MIRROR_URL,
        [["(delete)", ZERO, HEADS_MAIN, _tip(HOOK_MIRROR, HEADS_MAIN)]],
        True,
    ),
    (
        "git-level mirror: creating main on the mirror",
        HOOK_MIRROR,
        "gitlab",
        MIRROR_URL,
        [_main_line(HOOK_MIRROR, old=ZERO)],
        True,
    ),
    (
        "git-level mirror: a second branch",
        HOOK_MIRROR,
        "gitlab",
        MIRROR_URL,
        [
            _main_line(HOOK_MIRROR),
            ["refs/heads/0914-1", _tip(HOOK_MIRROR, "0914-1"), "refs/heads/0914-1", ZERO],
        ],
        True,
    ),
    (
        "git-level mirror: a moved tag",
        HOOK_MIRROR,
        "gitlab",
        MIRROR_URL,
        [_main_line(HOOK_MIRROR), [*TAG_LINE[:3], _tip(HOOK_MIRROR, "0914-1~1")]],
        True,
    ),
    (
        "git-level mirror: a remote-tracking ref",
        HOOK_MIRROR,
        "gitlab",
        MIRROR_URL,
        [
            _main_line(HOOK_MIRROR),
            ["refs/remotes/origin/x", _tip(HOOK_MIRROR, "0914-1"), "refs/remotes/origin/x", ZERO],
        ],
        True,
    ),
    (
        "git-level mirror: GitLab diverged (forced)",
        HOOK_MIRROR,
        "gitlab",
        MIRROR_URL,
        [_main_line(HOOK_MIRROR, old="1" * 40)],
        True,
    ),
    (
        "git-level mirror: local main ahead",
        HOOK_AHEAD,
        "gitlab",
        MIRROR_URL,
        [_main_line(HOOK_AHEAD)],
        True,
    ),
    (
        "git-level mirror: local main behind",
        HOOK_BEHIND,
        "gitlab",
        MIRROR_URL,
        [_main_line(HOOK_BEHIND)],
        True,
    ),
]

print()
for name, repo, remote, url, lines, want in MIRROR_CASES:
    got, err = hook(repo, remote, url, lines)
    blocked += got
    ok = got == want
    fails += not ok
    print(
        "%-72s want=%-9s got=%-9s %s"
        % (
            name,
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else "allowed",
            "ok" if ok else "*** FAIL ***",
        )
    )
    if not ok and err:
        print("    stderr: %s" % err.strip().splitlines()[:3])

# Two REAL pushes through git: a `gitlab` remote at a local bare repository, and one at the pinned URL that an `insteadOf` rewrite redirects to that bare repository. Git hands the hook the location it really pushes to, so both are refused.
REAL_MIRROR_CASES = []
for label, pinned in (
    ("a local bare repository", False),
    ("the pinned URL redirected by insteadOf", True),
):
    repo = _make_mirror(url=None, hooks=True)
    target = pathlib.Path(tempfile.mkdtemp(prefix="gitlab-", dir=RUN_TMP))
    _git(target, "init", "-q", "--bare", "--initial-branch=" + MAIN)
    _git(
        repo,
        "push",
        "-q",
        str(target),
        "%s~1:%s" % (HEADS_MAIN, HEADS_MAIN),
        env=dict(_FIXTURE_ENV, COMMIT_POLICY_OK="1"),
    )
    if pinned:
        _git(repo, "remote", "add", "gitlab", MIRROR_URL)
        _git(repo, "config", "url.%s.insteadOf" % target, MIRROR_URL)
    else:
        _git(repo, "remote", "add", "gitlab", str(target))
    REAL_MIRROR_CASES.append(("git-level mirror, real push: " + label, repo))

for name, repo in REAL_MIRROR_CASES:
    got, err = pushed(repo, "gitlab", "%s:%s" % (HEADS_MAIN, HEADS_MAIN))
    got = got and "commit-policy:" in err and "not the console mirror" in err
    blocked += got
    ok = got
    fails += not ok
    print(
        "%-72s want=BLOCKED   got=%-9s %s"
        % (name, "BLOCKED" if got else "allowed", "ok" if ok else "*** FAIL ***")
    )
    if not ok and err:
        print("    stderr: %s" % err.strip().splitlines()[:3])


# ---- two trees (box LT12 of agent/plans/PLAN-two-track-merge-dev.md) ----------------------
# A live world whose main checkout moved to the development branch PARKED_BRANCH while a linked worktree, the landing tree, holds the PR branch, with the landing record in the common git dir. A push typed in either tree is judged from either root, and the mirror push and the fast-forward fallback are admitted from either tree's toplevel. With no record the sibling tree stays foreign, as before.
def _two_tree(d, record=True):
    """`(main, landing)`: `d` switched to PARKED_BRANCH and the PR branch checked out in a linked worktree beside it."""
    d = pathlib.Path(os.path.realpath(d))
    landing = (
        pathlib.Path(os.path.realpath(tempfile.mkdtemp(prefix="landing-", dir=RUN_TMP))) / "tree"
    )
    _git(d, "checkout", "-q", "-b", PARKED_BRANCH)
    _git(d, "worktree", "add", "-q", str(landing), BRANCH)
    if record:
        common = pathlib.Path(
            _git(d, "rev-parse", "--path-format=absolute", "--git-common-dir").stdout.strip()
        )
        (common / "rediacc-landing.json").write_text(
            json.dumps({"path": str(landing), "branch": BRANCH}), encoding="utf-8"
        )
    return d, landing


TT_M, TT_L = _two_tree(_make_live())
TT_SHA = _tip(TT_L, "origin/%s" % BRANCH)
TM_M, TM_L = _two_tree(_make_mirror(on_main=False))
NR_M, NR_L = _two_tree(_make_live(), record=False)
NRM_M, NRM_L = _two_tree(_make_mirror(on_main=False), record=False)
_FF = "push origin origin/%s:%s" % (BRANCH, MAIN)
_MIRROR_6B = "push gitlab refs/heads/%s:refs/heads/%s --follow-tags" % (MAIN, MAIN)

TWO_TREE_CASES = [
    # (name, command, root, extra env, expect_blocked, the mutant it flips under: "defect" (TWO_TREE_DEFECT), "helper" (HELPER_ARGV), or None)
    (
        "main root: HEAD:main typed in the landing tree",
        "git -C %s push origin HEAD:%s" % (TT_L, MAIN),
        TT_M,
        None,
        True,
        "helper",
    ),
    (
        "landing root: HEAD:main typed in the main checkout",
        "git -C %s push origin HEAD:%s" % (TT_M, MAIN),
        TT_L,
        None,
        True,
        "helper",
    ),
    (
        "main root: the fallback typed in the landing tree",
        "git -C %s %s" % (TT_L, _FF),
        TT_M,
        fx(head=TT_SHA),
        False,
        "defect",
    ),
    (
        "main root: the fallback on a red PR, landing tree",
        "git -C %s %s" % (TT_L, _FF),
        TT_M,
        fx(head=TT_SHA, ci="FAILURE"),
        True,
        "helper",
    ),
    (
        "landing root: the fallback typed in the main checkout",
        "git -C %s %s" % (TT_M, _FF),
        TT_L,
        fx(head=TT_SHA),
        False,
        "defect",
    ),
    (
        "landing root: the fallback typed in its own tree",
        "git %s" % _FF,
        TT_L,
        fx(head=TT_SHA),
        False,
        None,
    ),
    (
        "main root: the mirror push typed in the landing tree",
        "git -C %s %s" % (TM_L, _MIRROR_6B),
        TM_M,
        None,
        False,
        "defect",
    ),
    (
        "landing root: the mirror push typed in the main checkout",
        "git -C %s push gitlab %s:%s" % (TM_M, MAIN, MAIN),
        TM_L,
        None,
        False,
        "defect",
    ),
    (
        "no record: HEAD:main typed in the sibling tree",
        "git -C %s push origin HEAD:%s" % (NR_L, MAIN),
        NR_M,
        None,
        False,
        None,
    ),
    (
        "no record: the mirror push typed in the sibling tree",
        "git -C %s %s" % (NRM_L, _MIRROR_6B),
        NRM_M,
        None,
        True,
        None,
    ),
]

_TT_NS: dict[str, typing.Any] = {}
for _line in (
    (pathlib.Path(__file__).resolve().parent / "block_push_to_protected_branch.py")
    .read_text(encoding="utf-8")
    .split("\n")
):
    if _line.startswith("TWO_TREE_DEFECT = "):
        exec(_line, _TT_NS)
TWO_TREE_DEFECT = _TT_NS["TWO_TREE_DEFECT"]
_GUARD_FILE = str(pathlib.Path(__file__).resolve().parent / "block_push_to_protected_branch.py")
BROKEN_ARGV = [
    sys.executable,
    "-c",
    (
        "import sys; sys.path.insert(0, %r)\n"
        "from rediacc_hooks import hookio\n"
        "src = open(%r, encoding='utf-8').read()\n"
        "old, new = %r\n"
        "assert src.count(old) == 2, 'the defect no longer applies'\n"
        "ns = {'__name__': 'broken', '__file__': %r}\n"
        "exec(compile(src.replace(old, new), 'broken', 'exec'), ns)\n"
        "ev = hookio.Event(sys.stdin.read())\n"
        "rc = ns['run'](ev)\n"
        "sys.stderr.write(ev.result(rc)[2])\n"
        "sys.exit(rc)\n"
    )
    % (str(pathlib.Path(__file__).resolve().parents[2]), _GUARD_FILE, TWO_TREE_DEFECT, _GUARD_FILE),
]

for name, command, root, extra, want, _flips in TWO_TREE_CASES:
    got, err = run(command, root, extra)
    blocked += got
    ok = got == want
    fails += not ok
    print(
        "%-72s want=%-9s got=%-9s %s"
        % (
            "two trees: " + name,
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else "allowed",
            "ok" if ok else "*** FAIL ***",
        )
    )
    if not ok and err:
        print("    stderr: %s" % err.strip().splitlines()[:3])
# THE SCOPE HALF LIVES IN commit_policy (box LT11): `foreign_only` reads either bound tree as this checkout, so its mutant is `bound_trees` answering the session root alone, planted before the guard loads.
HELPER_ARGV = [
    sys.executable,
    "-c",
    (
        "import sys; sys.path.insert(0, %r)\n"
        "from rediacc_hooks import commit_policy, hookio\n"
        "commit_policy.bound_trees = lambda root: [root] if root else []\n"
        "src = open(%r, encoding='utf-8').read()\n"
        "ns = {'__name__': 'broken', '__file__': %r}\n"
        "exec(compile(src, 'broken', 'exec'), ns)\n"
        "ev = hookio.Event(sys.stdin.read())\n"
        "rc = ns['run'](ev)\n"
        "sys.stderr.write(ev.result(rc)[2])\n"
        "sys.exit(rc)\n"
    )
    % (str(pathlib.Path(__file__).resolve().parents[2]), _GUARD_FILE, _GUARD_FILE),
]
for _label, _argv in (("defect", BROKEN_ARGV), ("helper", HELPER_ARGV)):
    _flipping = [c for c in TWO_TREE_CASES if c[5] == _label]
    _moved = [c[0] for c in _flipping if run(c[1], c[2], c[3], argv=_argv)[0] != c[4]]
    _still = [
        c[0]
        for c in TWO_TREE_CASES
        if c[5] is None and run(c[1], c[2], c[3], argv=_argv)[0] != c[4]
    ]
    if _flipping and len(_moved) == len(_flipping) and not _still:
        print("%s control: %d two-tree case(s) flipped, none other" % (_label, len(_moved)))
    else:
        print(
            "*** FAIL *** %s control: %d of %d moved, %d unflagged moved (%r)"
            % (_label, len(_moved), len(_flipping), len(_still), _still)
        )
        fails += 1


# ---- the submodule fallback (operator ruling ASKED:2026-11-22T11:11Z, worklist #fb93df1e) ----
# A console-shaped checkout whose `.gitmodules` registers submodules at `private/<name>`, each a live world (`_make_live`: a real bare origin, `origin/0914-1` one commit ahead of `origin/main`) moved into place. `private/stray` is a repository the `.gitmodules` does not register, and `private/rogue` is registered with a URL outside the console's owner.
def _make_console(subs):
    """A console checkout registering `subs` ({path: url}) in a committed `.gitmodules`, with a `BRANCH` branch for a landing tree to check out."""
    c = pathlib.Path(os.path.realpath(tempfile.mkdtemp(prefix="console-", dir=RUN_TMP)))
    _git(c, "init", "-q", "--initial-branch=%s" % MAIN)
    for path, url in subs.items():
        _git(c, "config", "-f", ".gitmodules", "submodule.%s.path" % path, path)
        _git(c, "config", "-f", ".gitmodules", "submodule.%s.url" % path, url)
    _git(c, "add", "--", ".gitmodules")
    _git(c, "commit", "-q", "-m", "register the submodules")
    _git(c, "branch", BRANCH)
    return c


def _plant_sub(tree, path, **kw):
    """A live world moved to `tree/path`, the shape of a checked-out submodule."""
    target = pathlib.Path(tree) / path
    target.parent.mkdir(parents=True, exist_ok=True)
    os.rename(_make_live(**kw), target)
    return target


SUB_MODULES = {
    "private/sm": "https://github.com/rediacc/sm.git",
    "private/ahead": "https://github.com/rediacc/ahead.git",
    "private/behind": "https://github.com/rediacc/behind.git",
    "private/rogue": "https://github.com/someone/rogue.git",
    "private/pivot": "https://github.com/rediacc/pivot.git",
    "private/pushurl": "https://github.com/rediacc/pushurl.git",
}
SUB_C = _make_console(SUB_MODULES)
SUB = _plant_sub(SUB_C, "private/sm")
SUB_SHA = _tip(SUB, "origin/%s" % BRANCH)
_git(SUB, "push", "-q", "origin", "%s:refs/heads/feature-x" % BRANCH)
_git(SUB, "fetch", "-q", "origin")
# A local branch too: without it `feature-x` resolves to nothing, and the non-MMDD control would be refused for that instead of for its shape.
_git(SUB, "branch", "-q", "feature-x", "origin/feature-x")
SUB_AHEAD = _plant_sub(SUB_C, "private/ahead", unpushed=True)
SUB_AHEAD_LOCAL = _tip(SUB_AHEAD, BRANCH)
SUB_BEHIND = _plant_sub(SUB_C, "private/behind", main_moved=True)
SUB_BEHIND_SHA = _tip(SUB_BEHIND, "origin/%s" % BRANCH)
SUB_ROGUE = _plant_sub(SUB_C, "private/rogue")
SUB_ROGUE_SHA = _tip(SUB_ROGUE, "origin/%s" % BRANCH)
SUB_PIVOT = _plant_sub(SUB_C, "private/pivot")
SUB_PIVOT_SHA = _tip(SUB_PIVOT, "origin/%s" % BRANCH)
# The pushurl carries a credential whose secret itself contains `@`: the refusal must echo none of it (reviews 0a034214.2, 5def89ce.1).
PUSHURL_MARK = "s3cr@t-p4ss"
SUB_PUSHURL = _plant_sub(SUB_C, "private/pushurl")
SUB_PUSHURL_SHA = _tip(SUB_PUSHURL, "origin/%s" % BRANCH)
SUB_STRAY = _plant_sub(SUB_C, "private/stray")
SUB_STRAY_SHA = _tip(SUB_STRAY, "origin/%s" % BRANCH)
# The landing tree's own submodule, typed from the main checkout's root (box LT11: either bound tree is this checkout).
SUB_TT_M, SUB_TT_L = _two_tree(_make_console({"private/sm": SUB_MODULES["private/sm"]}))
SUB_TT = _plant_sub(SUB_TT_L, "private/sm")
SUB_TT_SHA = _tip(SUB_TT, "origin/%s" % BRANCH)
# Each submodule's `origin` becomes its GitHub URL only now, after every fixture push: the guard reads `git remote get-url --push --all origin` (every URL a push reaches) and nothing here pushes again. `private/pivot` is registered as rediacc/pivot in `.gitmodules` but its origin is another repository.
for _tree, _url in (
    (SUB, SUB_MODULES["private/sm"]),
    (SUB_AHEAD, SUB_MODULES["private/ahead"]),
    (SUB_BEHIND, SUB_MODULES["private/behind"]),
    (SUB_ROGUE, SUB_MODULES["private/rogue"]),
    (SUB_TT, SUB_MODULES["private/sm"]),
    (SUB_PIVOT, "https://github.com/rediacc/elsewhere.git"),
    (SUB_PUSHURL, SUB_MODULES["private/pushurl"]),
):
    _git(_tree, "remote", "set-url", "origin", _url)
# The fetch URL matches `.gitmodules` but a push goes to `remote.origin.pushurl` (review 0a034214.1).
_git(
    SUB_PUSHURL,
    "remote",
    "set-url",
    "--push",
    "origin",
    "https://bot:" + PUSHURL_MARK + "@github.com/rediacc/elsewhere.git",
)


def sfx(**over):
    """A submodule case's environment: the stub on PATH and the submodule PR's head at `private/sm`'s pushed tip."""
    over.setdefault("sub_head", SUB_SHA)
    return fx(**over)


_SM = "git -C private/sm push origin"
# The two halves of `commit_policy.ff_fallback_refusal`, each disabled alone and the other left running for real: the tip half by making `pushed_live_branches` name a branch inside the call, the ancestor half by passing the sha as its own base.
_FF_PREAMBLE = (
    "_orig = commit_policy.ff_fallback_refusal\n"
    "_plb = commit_policy.pushed_live_branches\n"
    "def _ff(repo, remote, live, sha, base):\n"
    "    %s\n"
    "    try:\n"
    "        return _orig(repo, remote, live, sha, %s)\n"
    "    finally:\n"
    "        commit_policy.pushed_live_branches = _plb\n"
    "commit_policy.ff_fallback_refusal = _ff\n"
)
NO_TIP_HALF = _FF_PREAMBLE % ("commit_policy.pushed_live_branches = lambda *a: ['x']", "base")
NO_ANCESTOR_HALF = _FF_PREAMBLE % ("pass", "sha")
GH_OK = "import os\nos.environ['FX_GH'] = 'ok'\n"
THREADS_OK = "import os\nos.environ.pop('FX_THREADS_DOWN')\n"
IMPORT_PLANT = (
    "from rediacc_hooks import syspath\n"
    "def _boom(*a, **k):\n"
    "    raise ImportError('planted')\n"
    "syspath.import_from_ci = _boom\n"
)
_COUNTS = [str(pathlib.Path(RUN_TMP) / ("flaky-%d.count" % i)) for i in range(2)]
# (name, command, root, extra env, expect_blocked, mutant). A mutant is `(preamble, [(old, new), ...])`: Python run before the guard loads, and replacements made in the guard's source, each `old` found exactly once. Under it a refused row must flip to allowed, which proves the row is refused by the condition it names and by nothing else; an admitted row must flip to refused under `REVERTED`, the guard with the submodule admission taken out.
REVERTED = ("", [("sub_repo, why = _submodule_repo(repo, root)", "sub_repo, why = '', 'reverted'")])
SUB_CASES: list[tuple[str, str, typing.Any, dict[str, str], bool, typing.Any]] = [
    (
        "sub: ff of the branch name",
        "%s %s:%s" % (_SM, BRANCH, MAIN),
        SUB_C,
        sfx(),
        False,
        REVERTED,
    ),
    ("sub: ff of the tip sha", "%s %s:%s" % (_SM, SUB_SHA, MAIN), SUB_C, sfx(), False, REVERTED),
    (
        "sub: ff of origin/<branch> after cd",
        "cd private/sm && git push origin origin/%s:%s" % (BRANCH, MAIN),
        SUB_C,
        sfx(),
        False,
        REVERTED,
    ),
    (
        "sub: refs spellings both sides",
        "%s refs/remotes/origin/%s:refs/heads/%s" % (_SM, BRANCH, MAIN),
        SUB_C,
        sfx(),
        False,
        REVERTED,
    ),
    (
        "sub: the landing tree's submodule from the main root",
        "git -C %s/private/sm push origin %s:%s" % (SUB_TT_L, BRANCH, MAIN),
        SUB_TT_M,
        sfx(sub_head=SUB_TT_SHA),
        False,
        REVERTED,
    ),
    # ---- refused controls, one per condition --------------------------------------------
    (
        "sub control: --force",
        "git -C private/sm push --force origin %s:%s" % (BRANCH, MAIN),
        SUB_C,
        sfx(),
        True,
        ("", [("if flag not in FF_QUIET:", "if False:")]),
    ),
    (
        "sub control: two refspecs",
        "%s %s:%s %s" % (_SM, BRANCH, MAIN, BRANCH),
        SUB_C,
        sfx(),
        True,
        (
            "",
            [
                (
                    'if len(positionals) != 2:\n        return "the fallback names',
                    'if len(positionals) < 2:\n        return "the fallback names',
                ),
                ("remote, refspec = positionals\n", "remote, refspec = positionals[:2]\n"),
            ],
        ),
    ),
    (
        "sub control: the source is not the pushed tip",
        "git -C private/ahead push origin %s:%s" % (BRANCH, MAIN),
        SUB_C,
        sfx(sub_repo="rediacc/ahead", sub_head=SUB_AHEAD_LOCAL),
        True,
        (NO_TIP_HALF, [("if named not in pushed:", "if False:")]),
    ),
    (
        "sub control: origin/main is not an ancestor",
        "git -C private/behind push origin %s:%s" % (BRANCH, MAIN),
        SUB_C,
        sfx(sub_repo="rediacc/behind", sub_head=SUB_BEHIND_SHA),
        True,
        (NO_ANCESTOR_HALF, []),
    ),
    (
        "sub control: the submodule PR is merged",
        "%s %s:%s" % (_SM, BRANCH, MAIN),
        SUB_C,
        sfx(sub_state="MERGED"),
        True,
        ("", [('if pr["state"] != "OPEN":', "if False:")]),
    ),
    (
        "sub control: the submodule PR is closed",
        "%s %s:%s" % (_SM, BRANCH, MAIN),
        SUB_C,
        sfx(sub_state="CLOSED"),
        True,
        ("", [('if pr["state"] != "OPEN":', "if False:")]),
    ),
    (
        "sub control: the PR head differs",
        "%s %s:%s" % (_SM, BRANCH, MAIN),
        SUB_C,
        sfx(sub_head=SUB_AHEAD_LOCAL),
        True,
        ("", [('if pr["headRefOid"] != sha:', "if False:")]),
    ),
    (
        "sub control: the PR heads another branch",
        "%s %s:%s" % (_SM, BRANCH, MAIN),
        SUB_C,
        sfx(sub_ref="0914-9"),
        True,
        ("", [('if pr["headRefName"] != branch:', "if False:")]),
    ),
    (
        "sub control: the PR is not CLEAN",
        "%s %s:%s" % (_SM, BRANCH, MAIN),
        SUB_C,
        sfx(sub_merge="BLOCKED"),
        True,
        ("", [('if pr["mergeStateStatus"] != "CLEAN":', "if False:")]),
    ),
    (
        "sub control: an unresolved review thread",
        "%s %s:%s" % (_SM, BRANCH, MAIN),
        SUB_C,
        sfx(threads="1,0,1"),
        True,
        ("", [("if unresolved:", "if False:")]),
    ),
    (
        "sub control: more review threads than were read",
        "%s %s:%s" % (_SM, BRANCH, MAIN),
        SUB_C,
        sfx(threads_total="150"),
        True,
        ("", [("or total != len(nodes):", "or False:")]),
    ),
    (
        "sub control: the console PR is not open",
        "%s %s:%s" % (_SM, BRANCH, MAIN),
        SUB_C,
        sfx(state="MERGED"),
        True,
        ("", [('if console["state"] != "OPEN":', "if False:")]),
    ),
    (
        "sub control: a branch that is not MMDD-N",
        "%s feature-x:%s" % (_SM, MAIN),
        SUB_C,
        sfx(),
        True,
        ("import re\ncommit_policy.BRANCH_SHAPE = re.compile(r'.')\n", []),
    ),
    (
        "sub control: no submodule PR at all",
        "%s %s:%s" % (_SM, BRANCH, MAIN),
        SUB_C,
        sfx(sub="nopr"),
        True,
        (
            "",
            [
                (
                    "pr, why = _gh_pr(branch, gh_repo, SUB_PR_FIELDS)",
                    "pr, why = {'number': 3, 'state': 'OPEN', 'headRefName': branch, 'headRefOid': sha, 'mergeStateStatus': 'CLEAN'}, ''",
                )
            ],
        ),
    ),
    (
        "sub control: gh is down",
        "%s %s:%s" % (_SM, BRANCH, MAIN),
        SUB_C,
        sfx(gh="down"),
        True,
        (GH_OK, []),
    ),
    (
        "sub control: the review threads cannot be read",
        "%s %s:%s" % (_SM, BRANCH, MAIN),
        SUB_C,
        sfx(threads_down="1"),
        True,
        (THREADS_OK, []),
    ),
    (
        "sub control: origin is not the .gitmodules repository",
        "git -C private/pivot push origin %s:%s" % (BRANCH, MAIN),
        SUB_C,
        sfx(sub_repo="rediacc/pivot", sub_head=SUB_PIVOT_SHA),
        True,
        ("", [("if not urls or stray:", "if False:")]),
    ),
    (
        "sub control: origin pushes to a pushurl outside the .gitmodules repository",
        "git -C private/pushurl push origin %s:%s" % (BRANCH, MAIN),
        SUB_C,
        sfx(sub_repo="rediacc/pushurl", sub_head=SUB_PUSHURL_SHA),
        True,
        (
            "",
            [
                (
                    '["remote", "get-url", "--push", "--all", "origin"]',
                    '["remote", "get-url", "origin"]',
                )
            ],
        ),
    ),
    # THE RETRY of `_gh_json` (9932c723.1): a transient 5xx inside the budget is retried, one past it is refused naming the failure, and a retry helper that cannot be imported is a refusal.
    (
        "sub retry: a 502 then success is admitted",
        "%s %s:%s" % (_SM, BRANCH, MAIN),
        SUB_C,
        sfx(flaky="1", count=_COUNTS[0]),
        False,
        ("", [("GH_READ_ATTEMPTS = 2", "GH_READ_ATTEMPTS = 1")]),
    ),
    (
        "sub retry control: a 502 past the budget is refused",
        "%s %s:%s" % (_SM, BRANCH, MAIN),
        SUB_C,
        sfx(flaky="3", count=_COUNTS[1]),
        True,
        ("", [("GH_READ_ATTEMPTS = 2", "GH_READ_ATTEMPTS = 4")]),
    ),
    (
        "sub retry control: gh_retry cannot be imported",
        "%s %s:%s" % (_SM, BRANCH, MAIN),
        SUB_C,
        sfx(),
        True,
        None,
    ),
    (
        "sub control: a URL outside the console's owner",
        "git -C private/rogue push origin %s:%s" % (BRANCH, MAIN),
        SUB_C,
        sfx(sub_repo="someone/rogue", sub_head=SUB_ROGUE_SHA),
        True,
        ("", [("if not match or match.group(1) != owner or", "if not match or")]),
    ),
    # Refused twice over (no `.gitmodules` entry, so no URL either), so no single mutant flips it.
    (
        "sub control: a repository the .gitmodules does not register",
        "git -C private/stray push origin %s:%s" % (BRANCH, MAIN),
        SUB_C,
        sfx(sub_repo="rediacc/stray", sub_head=SUB_STRAY_SHA),
        True,
        None,
    ),
    (
        "sub control: HEAD as the source",
        "%s HEAD:%s" % (_SM, MAIN),
        SUB_C,
        sfx(),
        True,
        ("", [("if named is None and not SHA.match(src):", "if False:")]),
    ),
]
# Text a refusal must carry, by row name; and the rows driven through a planted guard (the plant is the refusal's cause, so the unplanted run is the control that must be admitted).
NEEDS = {
    "sub retry control: a 502 past the budget is refused": "HTTP 502",
    "sub retry control: gh_retry cannot be imported": "gh_retry could not be imported",
}
PLANTED: dict[str, tuple[str, list[tuple[str, str]]]] = {
    "sub retry control: gh_retry cannot be imported": (IMPORT_PLANT, [])
}
# The table's size, stated once: a dropped row changes the count and fails below instead of passing silently.
SUB_EXPECTED = (6, 23)


def _mutant_argv(preamble, pairs):
    """A runner for the guard with `preamble` executed first and `pairs` replaced in its source, each `old` exactly once."""
    return [
        sys.executable,
        "-c",
        (
            "import sys; sys.path.insert(0, %r)\n"
            "from rediacc_hooks import commit_policy, hookio\n"
            "%s"
            "src = open(%r, encoding='utf-8').read()\n"
            "for old, new in %r:\n"
            "    assert src.count(old) == 1, 'the mutant no longer applies: %%r' %% old\n"
            "    src = src.replace(old, new)\n"
            "ns = {'__name__': 'broken', '__file__': %r}\n"
            "exec(compile(src, 'broken', 'exec'), ns)\n"
            "ev = hookio.Event(sys.stdin.read())\n"
            "rc = ns['run'](ev)\n"
            "sys.stderr.write(ev.result(rc)[2])\n"
            "sys.exit(rc)\n"
        )
        % (
            str(pathlib.Path(__file__).resolve().parents[2]),
            preamble,
            _GUARD_FILE,
            pairs,
            _GUARD_FILE,
        ),
    ]


sub_run = [0, 0]
for name, command, root, extra, want, mutant in SUB_CASES:
    sub_run[want] += 1
    planted = PLANTED.get(name)
    got, err = run(command, root, extra, argv=_mutant_argv(*planted) if planted else None)
    blocked += got
    ok = got == want
    flip = ""
    if ok and name in NEEDS and NEEDS[name] not in err:
        ok = False
        err = "missing %r in: %s" % (NEEDS[name], err)
    if ok and ("s3cr" in err or "t-p4ss" in err):
        ok = False
        err = "the refusal echoes the pushurl secret: %s" % err
    if ok and planted:
        control, _cerr = run(command, root, extra)
        ok = control != want
        flip = " (unplanted control admits it)" if ok else " (UNPLANTED CONTROL ALSO REFUSES IT)"
    if ok and mutant is not None:
        flipped, ferr = run(command, root, extra, argv=_mutant_argv(*mutant))
        ok = flipped != want
        flip = " (mutant flips it)" if ok else " (MUTANT DID NOT FLIP IT)"
        if not ok:
            err = ferr
    fails += not ok
    print(
        "%-72s want=%-9s got=%-9s %s%s"
        % (
            name,
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else "allowed",
            "ok" if ok else "*** FAIL ***",
            flip,
        )
    )
    if not ok and err:
        print("    stderr: %s" % err.strip().splitlines()[-3:])

if tuple(sub_run) == SUB_EXPECTED and len(SUB_CASES) == sum(SUB_EXPECTED):
    print(
        "submodule rows: %d (%d allowed, %d refused), all run"
        % (len(SUB_CASES), sub_run[0], sub_run[1])
    )
else:
    print(
        "*** FAIL *** submodule rows: %d run (allowed, refused) = %r, the suite declares %r"
        % (len(SUB_CASES), tuple(sub_run), SUB_EXPECTED)
    )
    fails += 1

# ---- a subdirectory cwd (class sweep of 2026-12-02) ----------------------------------------
# The branch is read in the checkout each push's `cd` and `-C` reach from the tool call's `cwd`. Resolved from the project root instead, `cd ../..` typed in `<root>/packages/cli` landed in the root's grandparent, a directory naming no repository, and a push to `main` was admitted.
SUBDIR_MAIN = pathlib.Path(_make_repo("main"))
SUBDIR_FEATURE = pathlib.Path(_make_repo("0914-1"))
for _repo in (SUBDIR_MAIN, SUBDIR_FEATURE):
    (_repo / "packages" / "cli").mkdir(parents=True)
SUBDIR_CASES = [
    # (name, command, root, cwd, expect_blocked)
    (
        "subdir cwd: cd ../.. && git push, on main",
        "cd ../.. && git push",
        SUBDIR_MAIN,
        SUBDIR_MAIN / "packages" / "cli",
        True,
    ),
    (
        "CONTROL subdir cwd: git -C ../.. push origin HEAD, on main",
        "git -C ../.. push origin HEAD",
        SUBDIR_MAIN,
        SUBDIR_MAIN / "packages" / "cli",
        True,
    ),
    (
        "CONTROL subdir cwd: cd ../.. && git push, on a feature branch",
        "cd ../.. && git push",
        SUBDIR_FEATURE,
        SUBDIR_FEATURE / "packages" / "cli",
        False,
    ),
]
for name, command, root, cwd, want in SUBDIR_CASES:
    env = dict(os.environ, CLAUDE_PROJECT_DIR=str(root))
    proc = subprocess.run(
        GUARD_ARGV,
        input=json.dumps(
            {"tool_name": "Bash", "tool_input": {"command": command}, "cwd": str(cwd)}
        ),
        capture_output=True,
        text=True,
        check=False,
        env=env,
    )
    got = proc.returncode != 0
    blocked += got
    ok = got == want
    fails += not ok
    print(
        "%-72s want=%-9s got=%-9s %s"
        % (
            name,
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else "allowed",
            "ok" if ok else "*** FAIL ***",
        )
    )
    if not ok and proc.stderr:
        print("    stderr: %s" % proc.stderr.strip().splitlines()[-3:])

# `_redact_url` directly (review 040ac26b.1): a credential, a secret holding `@`, no credential, an `@` only in the path, and an ssh URL; a redaction that drops nothing fails the first two rows.
_GUARD_SPEC = importlib.util.spec_from_file_location("redact_guard", _GUARD_FILE)
if _GUARD_SPEC is None or _GUARD_SPEC.loader is None:
    raise SystemExit("%s: cannot load %s" % (__file__, _GUARD_FILE))
_GUARD_MOD = importlib.util.module_from_spec(_GUARD_SPEC)
_GUARD_SPEC.loader.exec_module(_GUARD_MOD)
REDACT_ROWS = [
    ("https://user:p@ss@github.com/o/r.git", "https://github.com/o/r.git"),
    ("https://token@github.com/o/r.git", "https://github.com/o/r.git"),
    ("https://github.com/o/r.git", "https://github.com/o/r.git"),
    ("https://github.com/o/r@v1.git", "https://github.com/o/r@v1.git"),
    ("git@github.com:o/r.git", "git@github.com:o/r.git"),
]
for _url, _want in REDACT_ROWS:
    _got = _GUARD_MOD._redact_url(_url)
    if _got != _want:
        print("*** FAIL *** _redact_url(%r) = %r, want %r" % (_url, _got, _want))
        fails += 1
print("redact rows: %d, all run" % len(REDACT_ROWS))

# A count, not a concatenation: the case lists carry different tuple shapes.
TOTAL = (
    len(CASES)
    + len(GIT_CASES)
    + len(MIRROR_CASES)
    + len(REAL_MIRROR_CASES)
    + len(TWO_TREE_CASES)
    + len(SUB_CASES)
    + len(SUBDIR_CASES)
)

print()
# ANTI-VACUITY: see the sibling harness. This guard's only control is this file.
if blocked in (0, TOTAL):
    print(
        "*** FAIL *** %d of %d cases blocked: the guard answered the same way on every "
        "input, so this suite compared it against a constant." % (blocked, TOTAL),
        file=sys.stderr,
    )
    fails += 1
print("%d case(s), %d blocked, %d allowed" % (TOTAL, blocked, TOTAL - blocked))
print("FAILURES: %d" % fails)
sys.exit(1 if fails else 0)
