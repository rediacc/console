"""The git-level half of the commit policy: `commit-msg`, `reference-transaction` and `pre-push`, plus the `pre-commit` checks of generated files (doc regions, and the artifacts of `.ci/config/generated-artifacts.json`).

WHY A SECOND LAYER (the commit-policy plan in agent/plans, section 5.3; operator ruling 2, 2026-09-25: installed for everyone, with the `COMMIT_POLICY_OK=1` override). The pre-bash guards see only an agent's own Bash tool calls. Everything else that commits, cuts a branch or pushes never reaches them: the operator's terminal and `!` commands, and subprocesses (`worklist.py --git`, the per-commit reviewer, release scripts run locally; the 2026-09-22 push to `main` came from a script three process levels below the Bash call). Git runs these hooks for all of them once `core.hooksPath` points at this directory, which the `git-hooks-path` setup phase does in the console and in every checked-out submodule (`.ci/rediacc_ci/setup/githooks.py`). It is local config only, so `/tmp` fixtures and CI checkouts are unaffected.

WHAT EACH HOOK REFUSES (the rules are `commit_policy`'s, shared with the pre-bash guards):

  commit-msg              an author or committer email under the reserved `.invalid` domain in this checkout's own repositories, a fixture repository excepted (`fixture_ident_refusal` below); a `Co-Authored-By:` trailer; a CI skip token; a commit on `main` that is not a well-formed `[hotfix]`; `[hotfix]` off `main`; `[no-review]` on a non-writing path or on a `[hotfix]`; a commit from a lease tree without a valid `Plan-Box:` trailer (`lease_plan_box_refusal` below).
  reference-transaction   in the `prepared` state, a new `refs/heads/*` (old oid all zeros AND the name not yet resolving: a forced move of an existing branch also arrives with zeros, and is not a creation) that breaks the one-branch rule: outside a submodule, only from `main`, with no other live branch and an `MMDD-N` name; in a submodule, only the console's current branch name. LOCAL FACTS ONLY: no `gh`, so a branch counts as live until its upstream is gone.
  pre-commit              a commit from a lease tree (`commit_policy.lease_root`) that stages a gitlink or a path under `agent/`; a commit, other than the land's own, in a checkout where a live `worktree land` holds the land lock and a cherry-pick is stopped (`land_pick_commit_refusal` below: any commit there clears `CHERRY_PICK_HEAD` and the land's continue fails); a commit whose staged `.py` blobs fail `ruff check` or `ruff format --check` (`python_lint_pre_commit` below; an absent ruff is a note, never a refusal); a commit that stages a gen-docs provider input and leaves a generated doc region drifted in the COMMITTED tree (the section above `gen_docs_pre_commit` says how it stays fast), and a commit that stages an input of a generated artifact enrolled in `.ci/config/generated-artifacts.json` and leaves that artifact stale in the committed tree (`artifacts.py` beside this file); in a lease tree neither generated-file check refuses on staleness, each prints a `landing-owned:` note instead (`_lease_tree`), and so does a running land's own `cherry-pick --continue` in the main checkout (`_land_pick`).
  pre-push                a push sending or naming a pin under `refs/worktrees/`, from every repository; any push from a lease tree; a push to `main` other than the fast-forward fallback (one ref, a real commit, the live branch's pushed tip, the remote `main` its ancestor; box M2 of PLAN-plan-per-pr-loop, operator ruling 2026-10-02) or the agent hotfix push (`[hotfix]` commits citing a red Console CI or CD run on `main` with a ci:quick receipt for the pushed tree; operator ruling 2026-12-05, `hotfix_push.py` beside this file, which also appends its row to `agent/ledgers/hotfix-pushes.jsonl`) or the GitLab mirror push (below), a delete of `main` included; a push creating a remote branch that is not the current one; a push of the backup paths that no VERIFIED backup receipt covers (box J10 of PLAN-backup-program, `backup_receipt_refusal` below). A line a live release run lists is admitted instead (box W1-D of PLAN-local-release, `_release_admitted` below). A push naming `refs/backup/**` meets the backup-ref rules instead of all of these (Design G of PLAN-local-first-delivery, `backup_push` below): the repository's pinned GitLab project only, nothing else in the push, create or fast-forward, immutable snapshots, and incremental session-link and secret scans.

`post-commit` REFUSES NOTHING. In a lease tree it runs the `pin` verb of `.ci/rediacc_ci/dev/worktree_lease.py`, which moves `refs/worktrees/<id>` forward to HEAD, so a commit outlives its tree until it lands (agent/plans/PLAN-worktree-lease.md, Design 3). Outside a lease, it and `post-rewrite` and `post-merge` start the backup worker detached in a repository with a pinned `gitlab` remote, on a branch other than `main` (box G3 of PLAN-local-first-delivery, `spawn_backup` below). They run under the override too.

THE PRE-BASH LAYER STAYS AUTHORITATIVE FOR AGENTS; this is the backstop. It reads no `gh`, so it cannot compute today's next name or know a PR merged; it checks shape and local liveness only.

`git branch -m` IS INVISIBLE HERE, and that is measured rather than assumed (T0(b), git 2.53, 2026-09-25): a rename reaches `reference-transaction` only as an aborted empty transaction and a DELETE of the old name; the new name is never shown as a creation. So a rename is always allowed at this layer, which is the rule anyway (the count stays at one).

THE OVERRIDE. `COMMIT_POLICY_OK=1` in the environment makes every hook here exit 0. It is the operator's; `block_git_hook_bypass` refuses an agent command that sets it, or that skips these hooks with `--no-verify`, `-n` or `-c core.hooksPath=`.

LOADED BY FILE, NOT BY PACKAGE. Git runs a hook as a plain executable with no package context, so each shim beside this file loads it with `importlib`, and this module loads `commit_policy.py` and `artifacts.py` the same way. No `sys.path` entry is added anywhere, which `test_canonical_sys_path_hop.py` freezes.
"""

from __future__ import annotations

import contextlib
import datetime
import fnmatch
import hashlib
import importlib
import importlib.util
import json
import os
import pathlib
import posixpath
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse

HERE = pathlib.Path(__file__).resolve().parent
CONSOLE_ROOT = HERE.parents[2]


def _load(name: str, path: pathlib.Path):
    spec = importlib.util.spec_from_file_location(name, path)
    if spec is None or spec.loader is None:
        raise SystemExit("commit-policy hook: %s is missing" % path)
    module = importlib.util.module_from_spec(spec)
    # Registered before execution: `artifacts.py` declares dataclasses under postponed annotations, and `dataclasses` resolves a class's module through `sys.modules`.
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


cp = _load("commit_policy", HERE.parent / "commit_policy.py")
ga = _load("githook_artifacts", HERE / "artifacts.py")
rr = _load("githook_release_run", HERE / "release_run.py")
sp = _load("githook_syspath", HERE.parent / "syspath.py")

SHAPE = re.compile(r"^[0-9]{4}-[0-9]+$")

FOOTER = (
    "\n"
    "This is the git-level commit-policy hook (.claude/rediacc_hooks/git/). The operator\n"
    "overrides it for one command with COMMIT_POLICY_OK=1; an agent never does.\n"
)


def _refuse(text: str) -> int:
    sys.stderr.write("commit-policy: %s\n%s" % (text, FOOTER))
    return 1


def _git(args: list[str]) -> str:
    return cp.git(args) or ""


def _repo() -> str:
    return _git(["rev-parse", "--show-toplevel"])


# --------------------------------------------------------------------------- commit-msg ---------------------------------------------------------------------------


# A CLAUDE SESSION LINK OR SESSION TRAILER (operator incident 2026-10-30, PR-TASK 9f92c43e): console is PUBLIC, and 80 commits carried `Claude-Session: https://claude.ai/code/session_<id>`, four of them pushed. The pre-bash guard `block_commit_meta` refuses it in an agent's own commands; these two hooks refuse it for a commit or a push made any other way. The two patterns are
# the guard's own (`block_commit_meta.SESSION_TRAILER` / `SESSION_LINK`), copied because this module is loaded by file and cannot import the guard package; `test-block_commit_meta.py` fails if the copies differ. `CLAUDE_FOOTER` is the attribution footer, line-anchored the way the guard anchors it, and narrowed to `[Claude` so an honest "Generated with npm" line is not refused.
SESSION_TRAILER = r"claude[\w-]*session[\w-]*[ \t]*[:=]"
SESSION_LINK = r"claude\.(?:ai|com)/(?:code/sessions?[_-][A-Za-z0-9]|(?:[\w.~%-]+/)*(?:session|chat|artifact|share)s?(?:[_/]|-(?=[A-Za-z0-9]*[0-9]))[A-Za-z0-9])"
CLAUDE_FOOTER = r"^[ \t]*(?:[^0-9A-Za-z\s]{0,4}[ \t]*)?Generated with \[?Claude"
SESSION_LEAK = re.compile(
    "%s|%s|%s" % (SESSION_TRAILER, SESSION_LINK, CLAUDE_FOOTER), re.IGNORECASE | re.MULTILINE
)
SESSION_ADVICE = (
    "console is a PUBLIC repository: never put a Claude session link (claude.ai/code/session_...,\n"
    "claude.ai/chat/..., an artifact or share link), a Claude-Session trailer or the\n"
    "Generated-with-Claude-Code footer in a commit message. Strip that line."
)
SCISSORS = "# ------------------------ >8 ------------------------"
# NO CO-AUTHORED-BY LINE (CLAUDE.md rule 1, console is PUBLIC): the harness attribution reminder asks for one and the repo rule takes precedence, but no hook refused it (2026-12-13).
COAUTHOR = re.compile(r"^[ \t]*co-authored-by[ \t]*:", re.IGNORECASE | re.MULTILINE)


def session_leak(msg: str) -> str:
    """The first line of `msg` that carries a session link, a session trailer or the footer, "" when none."""
    match = SESSION_LEAK.search(msg)
    if not match:
        return ""
    start = msg.rfind("\n", 0, match.start()) + 1
    end = msg.find("\n", match.end())
    return msg[start : end if end >= 0 else len(msg)].strip()[:200]


# A FIXTURE IDENTITY NEVER AUTHORS A REAL COMMIT (operator ruling ASKED:2026-12-04T04:45Z, PR-TASK 29d3123a). 79 of the last 400 commits on 1121-1 carried `spike <spike@example.invalid>`: `./run.sh worktree commit` committed through the fixture git helper, which fills that identity whenever the environment names none, over the configured `user.email`, and the land's cherry-pick kept the author. The pre-bash guard `block_unlinked_commit_author` reads the identity of a `git commit` an agent TYPES; this commit ran in a subprocess of `./run.sh`, which no pre-bash guard sees, and nothing at this layer read the identity. So `commit-msg` reads both sides with `git var`, which answers from the `GIT_AUTHOR_*` git exports to its hooks (`--author=` and the environment included; measured on git 2.53) and from the configuration, and refuses an email under `.invalid`, the domain RFC 2606 reserves so that it never names a mailbox.
# A FIXTURE REPOSITORY IS TOLD BY ITS STORE AND ITS REMOTES, never by an environment switch. The commit is judged only when both hold: its common git directory is this checkout's own (`CONSOLE_ROOT`'s, which the leases and the landing tree share) or sits below it (a submodule's module store, in the main checkout or in a lease), and the repository names a remote that leaves the machine. A throwaway repository hooked to this shim has its own store elsewhere; a throwaway console that carries its own copy of these hooks (`World` in `test_githook_gen_docs.py`) is its own store and has no such remote. Both keep their `t@example.invalid` commits, as they must: dozens of hook tests commit that way. A commit in a repository with no remote cannot be published, which is the only place the identity costs anything.
# WHAT THIS HOOK CANNOT SEE (measured on git 2.53, 2026-12-04): a clean `git cherry-pick` and every `git rebase` step run neither `pre-commit` nor `commit-msg`. A conflicted pick's `--continue` does run them, with the PICKED commit's author exported; that author was judged where the commit was made, or is history the ruling leaves unrewritten, so under a `CHERRY_PICK_HEAD` only the committer is judged, and a land is never stopped half way over a commit it did not make.
FIXTURE_DOMAIN = ".invalid"
IDENT = re.compile(r"<([^<>]*)>[^<>]*$")


def _ident_email(which: str) -> str:
    """The email of `git var <which>`, "" when git resolves no identity (the commit then dies in git itself)."""
    found = IDENT.search(_git(["var", which]))
    return found.group(1).strip().lower() if found else ""


def _own_store(root: pathlib.Path = CONSOLE_ROOT) -> bool:
    """True when the repository git runs this hook for is stored in `root`'s common git directory or below it."""
    store = cp.git(
        ["rev-parse", "--path-format=absolute", "--git-common-dir"], cwd=str(root), foreign=True
    )
    common = _git(["rev-parse", "--path-format=absolute", "--git-common-dir"])
    if not store or not common:
        return False
    store, common = os.path.realpath(store), os.path.realpath(common)
    return common == store or common.startswith(store + os.sep)


def leaves_the_machine(url: str) -> bool:
    """Whether a remote URL names another host: a scheme other than `file`, or the scp form `[user@]host:path`."""
    scheme = re.match(r"([A-Za-z][A-Za-z0-9+.-]*)://", url)
    if scheme:
        return scheme.group(1).lower() != "file"
    return ":" in url.split("/", 1)[0]


def _publishable() -> bool:
    """True when the repository git runs this hook for names a remote that leaves the machine."""
    listed = _git(["config", "--get-regexp", r"^remote\..*\.(push)?url$"])
    return any(leaves_the_machine(line.partition(" ")[2].strip()) for line in listed.splitlines())


def fixture_ident_refusal(root: pathlib.Path = CONSOLE_ROOT) -> int:
    sides = [("committer", _ident_email("GIT_COMMITTER_IDENT"))]
    git_dir = _git(["rev-parse", "--absolute-git-dir"])
    if not (git_dir and os.path.exists(os.path.join(git_dir, "CHERRY_PICK_HEAD"))):
        sides.insert(0, ("author", _ident_email("GIT_AUTHOR_IDENT")))
    bad = [(side, email) for side, email in sides if email.endswith(FIXTURE_DOMAIN)]
    if not bad or not _publishable() or not _own_store(root):
        return 0
    return _refuse(
        "this commit's %s, a test fixture's identity and not a person's.\n"
        "`.invalid` never names a mailbox, so GitHub links such a commit to no account. Something set\n"
        "GIT_AUTHOR_EMAIL / GIT_COMMITTER_EMAIL, `--author=` or `-c user.email=` over the configured\n"
        "identity (`git config user.email`). Commit again without it; in a lease cut before the fix,\n"
        "`./run.sh worktree refresh <id>` or a typed `git commit -F <msg> -- <paths>` does that."
        % " and ".join("%s is <%s>" % pair for pair in bad)
    )


def commit_msg(argv: list[str]) -> int:
    with _step("ident"):
        code = fixture_ident_refusal()
    if code != 0:
        return code
    if not argv:
        return 0
    try:
        raw = pathlib.Path(argv[0]).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return 0
    # `git commit -v` appends the diff below the scissors line, and git drops it; a diff of THIS file would otherwise read as the message carrying what it bans.
    raw = raw.split("\n" + SCISSORS, 1)[0] if not raw.startswith(SCISSORS) else ""
    msg = "\n".join(line for line in raw.split("\n") if not line.startswith("#"))
    leaked = session_leak(msg)
    if leaked:
        return _refuse("the message carries `%s`.\n%s" % (leaked, SESSION_ADVICE))
    if COAUTHOR.search(msg):
        return _refuse(
            "the message carries a `Co-Authored-By:` trailer. CLAUDE.md rule 1 forbids it in this\n"
            "public repository, whatever the harness attribution reminder says. Strip that line."
        )
    cfg = cp.load_config(CONSOLE_ROOT)
    found = cp.skip_tokens(msg, cfg)
    if found:
        return _refuse(
            "the message carries a CI skip token (%s). GitHub skips the workflow for it and\n"
            "the required CI Complete check then waits forever." % ", ".join(found)
        )
    repo = _repo()
    branch = cp.current_branch(repo) if repo else ""
    found_tags = cp.tags(msg)
    paths = cp.staged_paths(repo) if repo else []
    if branch == "main":
        ok, reason = cp.hotfix_ok(msg, paths, cfg)
        if not ok:
            return _refuse(
                "a commit on `main` must be a well-formed [hotfix] (%s). Work lands on the one\n"
                "MMDD-N branch; switch to it first (the uncommitted work comes along)." % reason
            )
    elif "hotfix" in found_tags:
        return _refuse(
            "[hotfix] is for commits on `main`; this branch is `%s`." % (branch or "(detached)")
        )
    if "no-review" in found_tags:
        if "hotfix" in found_tags:
            return _refuse("a [hotfix] is always reviewed; drop [no-review].")
        eligible, offenders = cp.no_review_eligible(paths, cfg)
        if not eligible:
            return _refuse(
                "[no-review] is for writing only; these paths are not: %s."
                % (", ".join(offenders[:8]) or "(no staged path)")
            )
    return (
        lease_trailer_block_refusal(msg, repo)
        or lease_pr_task_refusal(msg, repo)
        or main_checkout_pr_task_refusal(msg, repo, branch)
        or lease_plan_box_refusal(msg, repo)
        or lease_owns_reported_refusal(msg, repo)
        or lease_message_paths_refusal(msg, repo, paths)
        or release_note_refusal(msg, repo, paths)
        or _timed("pr_freeze", pr_freeze_refusal, msg, repo, branch, paths)
    )


PR_FREEZE_REL = ".claude/rediacc_hooks/pr_freeze.py"
#: The paths a repair commit may stage while the module cannot load: the module and its own test, nothing else.
PR_FREEZE_REPAIR = frozenset(
    {PR_FREEZE_REL, ".claude/rediacc_hooks/tests/test_githook_pr_freeze.py"}
)


def pr_freeze_refusal(msg: str, repo: str, branch: str, paths: list[str]) -> int:
    """PLAN-two-track-merge-dev F1: while this branch is in its babysit or merge phase, only fix work lands (.claude/rediacc_hooks/pr_freeze.py). A lease is not judged here: it is detached, and its commits reach the branch through the lead's cherry-picks, which this hook judges then."""
    if not repo or not branch or cp.lease_root(repo):
        return 0
    # FAILS CLOSED when the module itself is missing or broken (review 9188027d.1), as a broken commit_policy.py does through _load: a deleted freeze must not silently admit every commit. A loader error INSIDE pr_freeze.check (an unreadable store) still fails open there, with a note.
    try:
        freeze = _load("pr_freeze", HERE.parent / "pr_freeze.py")
    except (OSError, ImportError, SyntaxError) as exc:
        if PR_FREEZE_REL in paths and set(paths) <= PR_FREEZE_REPAIR:
            return 0  # the repair path (review 7d2c8fca.1): a commit of the module (and its test) alone lands; anything else beside it does not (8d45a5c5.1)
        return _refuse(
            "the PR freeze module cannot be loaded (%s), so no commit can be judged; restore .claude/rediacc_hooks/pr_freeze.py (a commit staging only it, and its test, is admitted)."
            % exc
        )
    ok, reason = freeze.check(repo, CONSOLE_ROOT, branch, msg, paths)
    if not ok:
        return _refuse(reason)
    if reason:
        sys.stderr.write("commit-policy: note: %s\n" % reason)
    return 0


# A LEASE COMMIT NAMES A DECLARED EPIC (#c9ca8d23). In the main checkout `block_untagged_commit` refuses a `PR-TASK:` trailer that is missing or names no epic of the branch; a lease writer's commit reached the tree with `PR-TASK: tracked finding #d31b4054` (f07996f4f, lease 9010a7b9) because nothing here asked. The epic set is the MAIN checkout's (its live branch's `agent/pr/<branch>.md` united with
# `agent/worklist/epics.jsonl`), since the lease is detached and an epic declared after the lease was cut lives only there. The parser is the guard's own, imported with `.claude` on `sys.path`: `trailer_id`, `declared_epics`, `epic_named`, `epic_menu` and the two refusal texts. With no epic set at all there is nothing to judge an id against, and the guard allows that case too.
GUARD_PACKAGE_ROOT = CONSOLE_ROOT / ".claude"


def _untagged_guard():
    sp.on_sys_path(GUARD_PACKAGE_ROOT)
    return importlib.import_module("rediacc_hooks.guards.block_untagged_commit")


def _main_branch(main: str) -> str:
    """The main checkout's live branch. Git exports `GIT_DIR` and `GIT_INDEX_FILE` to a hook, and `-C` does not override them, so a plain `git -C <main>` from the lease's `commit-msg` answered the LEASE's detached HEAD: empty, which judged the trailer against the ledger alone (measured by `test_pr_task_hook_runs_under_a_real_git_commit`)."""
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith("GIT_") or k.startswith("GIT_CONFIG")
    }
    try:
        done = subprocess.run(
            ["git", "-C", main, "branch", "--show-current"],
            env=env,
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return ""
    return done.stdout.strip() if done.returncode == 0 else ""


TRAILER_PARSE_TIMEOUT_S = 30
#: The trailer keys `land` reads (`worktree_lease._problems`, `release_notes.refusal`, the Owns-Reported check); each must sit in the message's trailer block.
LEASE_TRAILER_KEYS = ("PR-TASK:", "Plan-Box:", "Release-Note:", "Owns-Reported:")


def lease_trailer_block_refusal(msg: str, repo: str) -> int:
    """A required key that appears in the message but not in the trailer block git parses (#7ec337c4). Three lease commits put `PR-TASK:` and `Plan-Box:` straight after the last body line; git parses no trailers from that shape, `land` refused them, and the regexes of the other lease checks had admitted them. The parse is `git interpret-trailers --parse`, the reader `land` runs, so the two cannot disagree."""
    lease = cp.lease_root(repo) if repo else ""
    if not lease:
        return 0
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith("GIT_") or k.startswith("GIT_CONFIG")
    }
    try:
        done = subprocess.run(
            ["git", "-C", lease, "interpret-trailers", "--parse"],
            input=msg,
            env=env,
            capture_output=True,
            text=True,
            timeout=TRAILER_PARSE_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return _refuse("UNCHECKED: the commit trailers could not be parsed (%s)." % exc)
    if done.returncode != 0:
        return _refuse(
            "the commit trailers cannot be parsed: %s"
            % (done.stderr.strip() or "git interpret-trailers rc %d" % done.returncode)
        )
    parsed = done.stdout.splitlines()
    stray = [
        key
        for key in LEASE_TRAILER_KEYS
        if any(line.startswith(key) for line in msg.splitlines())
        and not any(line.startswith(key) for line in parsed)
    ]
    if not stray:
        return 0
    return _refuse(
        "this commit from the lease tree %s has %s outside the trailer block: git parses a trailer only when it follows a BLANK LINE after the last body line, so the line before the first trailer must be empty (`land` would refuse it as carrying no trailer).\n"
        % (lease, ", ".join("`%s`" % k for k in stray))
    )


def lease_pr_task_refusal(msg: str, repo: str) -> int:
    lease = cp.lease_root(repo) if repo else ""
    if not lease:
        return 0
    main = lease.partition(cp.LEASE_HOLDER)[0]
    guard = _untagged_guard()
    branch = _main_branch(main)
    known, shown, snap, branch_key = guard.declared_epics(main, branch)
    menu = "\n".join(guard.epic_menu(shown, snap, branch_key, branch))
    found = guard.trailer_id(msg)
    if found == "":
        return _refuse(
            "this commit from the lease tree %s carries no PR-TASK trailer.\n%s%s\n"
            % (lease, guard.MISSING_TRAILER, menu)
        )
    if known and not guard.epic_named(found, known):
        return _refuse(
            "this commit from the lease tree %s names no declared epic.\n%s%s\n"
            % (lease, guard.NO_EPIC % found, menu)
        )
    return 0


def main_checkout_pr_task_refusal(msg: str, repo: str, branch: str) -> int:
    """An undeclared `PR-TASK:` id on a branch of a checkout that declares epics, refused with the lease arm's own text (worklist #dca1e56b). Three commits on 1121-1 carried `PR-TASK: 7aa9c2ed`, a worklist item id: the pre-bash guard never saw them, since a review commit and a land step commit from a subprocess, and this hook judged the id only in a lease. A missing trailer stays the pre-bash guard's business here, and `main` stays with `hotfix_ok`. A repository with no epic set (a submodule, a throwaway fixture) is not judged, as in the lease arm."""
    if not repo or not branch or branch == "main" or cp.lease_root(repo):
        return 0
    root = pathlib.Path(repo)
    if not (
        (root / "agent" / "worklist" / "epics.jsonl").is_file()
        or (root / "agent" / "pr" / ("%s.md" % branch.replace("/", "-"))).is_file()
    ):
        return 0  # no epic set to judge against, and a fixture world copying only the hooks has no guard package to load
    guard = _untagged_guard()
    found = guard.trailer_id(msg)
    if not found:
        return 0
    known, shown, snap, branch_key = guard.declared_epics(repo, branch)
    if not known or guard.epic_named(found, known):
        return 0
    menu = "\n".join(guard.epic_menu(shown, snap, branch_key, branch))
    return _refuse(
        "this commit in %s names no declared epic.\n%s%s\n" % (repo, guard.NO_EPIC % found, menu)
    )


# A LEASE COMMIT NAMES THE PLAN BOX IT SERVES (agent/plans/PLAN-tick-tracking.md, box T3). `land` refuses a lease commit without a valid `Plan-Box:` trailer (T2); this hook refuses the same message at commit time, so the writer fixes it in its own lease before the lead reads it. The grammar is read in process from `wl_planbox.py`, loaded by file. The tree checks (the plan exists, the box is open, the clause is defined) import the worklist's plan modules, so they run as `<this hook's interpreter, sys.executable> wl_planbox.py check --root <main checkout>`, a process whose own directory resolves those imports with no `sys.path` entry here. Only in a lease tree; the main checkout pays one `lease_root` call, which starts no subprocess outside the holder path.
PLANBOX_PATH = CONSOLE_ROOT / ".claude" / "hooks" / "stop" / "wl_planbox.py"
PLANBOX_TIMEOUT_S = 60


def lease_plan_box_refusal(msg: str, repo: str) -> int:
    lease = cp.lease_root(repo) if repo else ""
    if not lease:
        return 0
    main = lease.partition(cp.LEASE_HOLDER)[0]
    pb = _load("githook_planbox", PLANBOX_PATH)
    parsed = pb.parse_plan_box(msg)
    if not parsed.ok:
        return _refuse(
            "this commit from the lease tree %s carries no valid Plan-Box trailer:\n  %s\n"
            "The grammar: %s\n%s" % (lease, "\n  ".join(parsed.errors), pb.GRAMMAR, cp.LEASE_ADVICE)
        )
    if parsed.none_reason is not None:
        return 0
    try:
        done = subprocess.run(
            [sys.executable, str(PLANBOX_PATH), "check", "--root", main],
            input=msg,
            capture_output=True,
            text=True,
            timeout=PLANBOX_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return _refuse("UNCHECKED: the Plan-Box trailer could not be checked (%s)." % exc)
    if done.returncode == 0:
        return 0
    if done.returncode == 1:
        return _refuse(
            "this commit from the lease tree %s names a plan box `land` would refuse:\n  %s\n"
            "The grammar: %s" % (lease, "\n  ".join(done.stderr.strip().splitlines()), pb.GRAMMAR)
        )
    return _refuse(
        "UNCHECKED: the Plan-Box check exited %d: %s"
        % (done.returncode, done.stderr.strip()[-400:])
    )


# A WRITER BRIEFED `Owns: tbd` NAMES ITS FILES ON EACH COMMIT (rail 6, operator rulings ASKED:2026-12-04T18:10Z). The spawn guard `block_writer_brief` admits a writer briefed `Owns: tbd -- <area>` with no file list; this hook refuses a commit from its lease whose message has no `Owns-Reported:` line. Finding the lease's writer and reading its first prompt is `rediacc_ci.dev.lease_snapshot owns-check`'s job, run as a process with `.ci` of this checkout on `PYTHONPATH` (this module adds no `sys.path` entry) and without the `GIT_*` exports git hands a hook, which would point its `rev-parse` at a submodule store. Exit 0 admits and 1 is the refusal it prints; an uncaught exception also exits 1, so a crash REFUSES too, labelled UNCHECKED with its traceback tail (fail closed: the writer adds the `Owns-Reported:` line or the lead repairs the reader). Any other exit, or a process that does not start, is a stderr note and ADMITS: a new reader must not stop every lease commit, and the lead's spot-check of the report stays the backstop. A message already carrying the line starts no process.
OWNS_CHECK_MODULE = "rediacc_ci.dev.lease_snapshot"
OWNS_CHECK_TIMEOUT_S = 60
OWNS_REPORTED_RE = re.compile(r"(?m)^Owns-Reported:[ \t]*\S")


def lease_owns_reported_refusal(msg: str, repo: str) -> int:
    lease = cp.lease_root(repo) if repo else ""
    if not lease or OWNS_REPORTED_RE.search(msg):
        return 0
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env["PYTHONPATH"] = str(CONSOLE_ROOT / ".ci")
    try:
        done = subprocess.run(
            [sys.executable, "-m", OWNS_CHECK_MODULE, "owns-check", lease],
            input=msg,
            capture_output=True,
            text=True,
            timeout=OWNS_CHECK_TIMEOUT_S,
            check=False,
            env=env,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        sys.stderr.write("commit-policy: note: the Owns-Reported check did not run (%s).\n" % exc)
        return 0
    if done.returncode == 1:
        said = done.stderr.strip()
        if "Traceback (most recent call last)" in said:
            said = "UNCHECKED: the Owns-Reported check crashed: %s" % said[-400:]
        return _refuse(said)
    if done.returncode != 0:
        sys.stderr.write(
            "commit-policy: note: the Owns-Reported check exited %d: %s\n"
            % (done.returncode, done.stderr.strip()[-300:])
        )
    return 0


# A LEASE COMMIT'S MESSAGE DESCRIBES ITS OWN DIFF (PR-TASK 29d3123a, operator ruling ASKED:2026-12-05). Every lease of one session shares one temp dir (`worktree_lease.lease_tmpdir` keys it on the first 8 characters of the id), and 9226677582 landed with another writer's message file because nothing tied a message to the paths it was committed with. In a lease tree the message's `Owns-Reported:` globs must match at least one staged path; a message with no
# usable `Owns-Reported:` glob must name the basename or the parent directory of at least one staged path somewhere in its text. A submodule lease's staged paths are submodule-relative, so each is also tried with the submodule's superproject path in front (`private/account/src/x.ts`), the form a console-relative glob names. The globs are normalised and compiled by `wl_planconc` (`normalize_owns`, `glob_regex`), the reader of a plan's `Owns:`; a module that cannot load REFUSES as UNCHECKED. A commit with no staged path has no diff to describe and is not judged.
OWNS_REPORTED_VALUE_RE = re.compile(r"(?m)^Owns-Reported:[ \t]*(.*)$")


def _planconc():
    """`wl_planconc`, imported with `.claude/hooks/stop` on sys.path for the import only."""
    stop = str(sp.STOP_DIR)
    inserted = sp.on_sys_path(stop)
    try:
        return importlib.import_module("wl_planconc")
    finally:
        if inserted and stop in sys.path:
            sys.path.remove(stop)


def _named_in(text: str, token: str) -> bool:
    """`token` appears in `text` with no path-name character glued to either side."""
    return bool(re.search(r"(?<![\w.-])%s(?![\w-])" % re.escape(token), text))


def lease_message_paths_refusal(msg: str, repo: str, paths: list[str]) -> int:
    lease = cp.lease_root(repo) if repo else ""
    if not lease or not paths:
        return 0
    prefix = _release_repo(repo)
    candidates = {p: [p] if prefix == "console" else [p, "%s/%s" % (prefix, p)] for p in paths}
    raw = [
        g for value in OWNS_REPORTED_VALUE_RE.findall(msg) for g in re.split(r"[,\s]+", value) if g
    ]
    try:
        pc = _planconc()
        globs, _problems = pc.normalize_owns(raw)
        patterns = [pc.glob_regex(g) for g in globs]
    except (OSError, ImportError, SyntaxError, ValueError, re.error) as exc:
        return _refuse(
            "UNCHECKED: the message-to-diff check could not load wl_planconc (%s)." % exc
        )
    shown = ", ".join(paths[:8]) + (" (+%d more)" % (len(paths) - 8) if len(paths) > 8 else "")
    if patterns:
        if any(pat.match(c) for cs in candidates.values() for c in cs for pat in patterns):
            return 0
        return _refuse(
            "this lease commit's message does not describe its diff: an `Owns-Reported:` line naming its paths admits it.\n"
            "No `Owns-Reported:` glob (%s) matches a staged path (%s). A message file written\n"
            "for another lease reads this way (9226677582). Pass the message with `--msg -` or from\n"
            "`$(git rev-parse --git-dir)/lease-msg/<name>`, and name this commit's own paths."
            % (", ".join(globs), shown)
        )
    for cs in candidates.values():
        for c in cs:
            parent = posixpath.dirname(c)
            tokens = [posixpath.basename(c)] + (
                [parent, posixpath.basename(parent)] if parent else []
            )
            if any(_named_in(msg, t) for t in tokens):
                return 0
    return _refuse(
        "this lease commit's message does not describe its diff: an `Owns-Reported:` line naming its paths admits it.\n"
        "The message has no `Owns-Reported:` glob,\n"
        "and no staged path's file name or parent directory appears in it (%s). A message file\n"
        "written for another lease reads this way (9226677582). Add\n"
        "`Owns-Reported: <globs of this commit's paths>` to the message." % shown
    )


# A CUSTOMER-FACING COMMIT CARRIES ITS RELEASE NOTE (agent/plans/PLAN-release-notes.md, box RN2). `feat`, `fix` and `perf` commits on a customer path need `Release-Note: <customer text>` or `Release-Note: none -- <reason>`; the grammar, the requirement rule and the internal path lists are `release_notes.py`, loaded by file (it imports only the standard library at load) so this hook, the land check and the CI gate agree. The repo the commit lands in is `console`, or the submodule path (`private/account`, `private/renet`) read from its superproject; the staged paths are relative to that repo's root.
RELEASE_NOTES_PATH = CONSOLE_ROOT / ".ci" / "rediacc_ci" / "release" / "release_notes.py"


def _release_repo(repo: str) -> str:
    """`console` for a console checkout, the superproject-relative path for a submodule."""
    sup = cp.git(["rev-parse", "--show-superproject-working-tree"], cwd=repo, foreign=True)
    if not sup:
        return "console"
    rel = os.path.relpath(os.path.realpath(repo), os.path.realpath(sup))
    return rel.replace(os.sep, "/")


def release_note_refusal(msg: str, repo: str, paths: list[str]) -> int:
    if not repo:
        # No work tree means no staged paths to judge: that is an unreadable repo, not a commit that needs no note (review cba6b222.1). git runs commit-msg inside a work tree, so an empty answer is a failed probe.
        return _refuse(
            "UNCHECKED: the Release-Note trailer could not be checked (no work tree found)."
        )
    rn = _load("githook_release_notes", RELEASE_NOTES_PATH)
    try:
        why = rn.refusal(msg, paths, _release_repo(repo))
    except rn.ReleaseNotesError as exc:
        return _refuse("UNCHECKED: the Release-Note trailer could not be checked (%s)." % exc)
    if not why:
        return 0
    return _refuse(
        "this commit %s.\n"
        "Grammar: `Release-Note: <one line of customer text, at most 200 characters>` or\n"
        "`Release-Note: none -- <reason of at least 12 characters>`, in the trailer block." % why
    )


# --------------------------------------------------------------------------- reference-transaction ---------------------------------------------------------------------------


def _created_heads(stdin: str) -> list[str]:
    """The `refs/heads/*` names a `prepared` transaction CREATES.

    An all-zero old value does not by itself mean a creation. Git writes zeros for a forced update too, one that does not check the current value (`git branch -f <existing> <sha>`, `git update-ref <ref> <sha>`); measured on git 2.53, 2026-10-20, a forced move of an existing `1020-1` from a detached HEAD arrived as `0000... <new> refs/heads/1020-1` and was refused as "creating branch". In the `prepared` state the ref still holds its pre-transaction value, so a name that already resolves is a MOVE of an existing branch, which the one-branch rule does not judge (the branch count is unchanged).
    """
    out = []
    for line in stdin.split("\n"):
        fields = line.split()
        if len(fields) != 3:
            continue
        old, new, ref = fields
        if old != cp.ZERO_OID or new == cp.ZERO_OID or new.startswith("ref:"):
            continue
        if not ref.startswith("refs/heads/"):
            continue
        if cp.git(["rev-parse", "--verify", "--quiet", ref]) is not None:
            continue
        out.append(ref[len("refs/heads/") :])
    return out


def reference_transaction(argv: list[str], stdin: str) -> int:
    if argv[:1] != ["prepared"]:
        return 0
    created = [n for n in _created_heads(stdin) if n != "main"]
    if not created:
        return 0
    repo = _repo()
    if not repo:
        return 0
    # Two trees, one live branch each (box LT3 of PLAN-two-track-merge-dev): `live_branches` leaves out the branch the landing record binds to the other tree, and the record's own branch is cut nowhere but in the landing tree.
    live = cp.live_branches(repo, gh=False)
    parent = cp.superproject(repo)
    record = cp.landing_record(repo)
    bound = record if record is not None and cp.tree_role(repo) != cp.ROLE_LANDING else None
    for name in created:
        if bound is not None and name == bound["branch"]:
            return _refuse(
                "creating branch `%s` here. The landing record binds it to the landing tree\n"
                "%s, which holds the open PR's branch; this tree cuts its own development\n"
                "branch (`./run.sh worktree landing` makes or refreshes the landing tree)."
                % (name, bound["path"])
            )
        others = [b for b in live if b != name]
        if parent:
            console_branch = cp.current_branch(parent, foreign=True)
            if name != console_branch or others:
                return _refuse(
                    "creating branch `%s` in a submodule. Its branch carries the console's name\n"
                    "(`%s`), and it may hold no other live branch (live: %s)."
                    % (name, console_branch or "(detached)", ", ".join(live) or "none")
                )
            continue
        if not SHAPE.match(name):
            return _refuse("`%s` is not an MMDD-N branch name." % name)
        if others:
            return _refuse(
                "creating branch `%s` while `%s` is live. One live branch per tree: continue\n"
                "on it (`git switch %s`)." % (name, others[0], others[0])
            )
        # The development branch is cut STACKED on the landing branch (operator ruling ASKED:2026-11-20T18:46Z), so with a record binding the other tree a creation at that branch's tip is the sanctioned cut, from a detached HEAD or not.
        if bound is not None and _stacked_on(stdin, name, bound["branch"]):
            continue
        current = cp.current_branch(repo)
        if current != "main":
            return _refuse(
                "creating branch `%s` from `%s`. A new branch is cut from `main`, or stacked on\n"
                "the landing branch's tip once a landing record binds it."
                % (name, current or "(detached)")
            )
    return 0


def _stacked_on(stdin: str, name: str, landing_branch: str) -> bool:
    """True when the transaction creates `name` at the current tip of `refs/heads/<landing_branch>`."""
    tip = cp.git(["rev-parse", "--verify", "--quiet", "refs/heads/%s" % landing_branch])
    if not tip:
        return False
    for line in stdin.split("\n"):
        fields = line.split()
        if len(fields) == 3 and fields[2] == "refs/heads/%s" % name:
            return fields[1] == tip.strip()
    return False


# --------------------------------------------------------------------------- pre-push ---------------------------------------------------------------------------


def _main_push_refusal(
    repo: str, remote: str, current: str, lines: list[list[str]], line: list[str]
) -> str:
    """ "" when this update of `main` is the fast-forward fallback (box M2 of PLAN-plan-per-pr-loop), else why not.

    LOCAL FACTS ONLY, like every hook here: one ref in the whole push, a real commit (not a delete), the pushed tip of an `MMDD-N` branch on the remote (`commit_policy.pushed_live_branches`; the refspec, not the checkout, names it), and the remote's current `main` its ancestor. Whether that tip is the open PR's head with CI Complete green is the pre-bash guard's question (it reads `gh`); this layer stops every other shape from every source.
    """
    _local_ref, local_oid, _remote_ref, remote_oid = line
    if local_oid == cp.ZERO_OID:
        return "this deletes `main`"
    if len(lines) != 1:
        return "this pushes %d refs; the fallback is one refspec" % len(lines)
    if remote_oid == cp.ZERO_OID:
        return "`main` does not exist on `%s`, so this is no fast-forward" % remote
    return cp.ff_fallback_refusal(repo, remote, current, local_oid, remote_oid)


# THE AGENT HOTFIX PUSH (operator ruling ASKED 2026-12-05, worklist #c5ade565 (b)). Local `main` pushed to `origin`'s `main` as a fast-forward of `[hotfix]` commits, each citing a red Console CI or CD run on `main`, with a ci:quick receipt for the pushed tree: `hotfix_push.py` beside this file is the one predicate, which `block_push_to_protected_branch` calls too. This hook is the one writer of its ledger row, since it runs after every pre-bash guard. The predicate reads `.ci` (the well-known registry, ci-trace), so it is loaded only here, on a push to `main` the fallback refused, and a load that fails is an UNCHECKED refusal, never a hook that breaks in a tree with no `.ci`.
LEDGER_HOTFIX = "agent/ledgers/hotfix-pushes.jsonl"


def hotfix_module():
    """`hotfix_push.py` beside this file, loaded on first use."""
    return _load("githook_hotfix_push", HERE / "hotfix_push.py")


def _hotfix_push_refusal(
    repo: str, remote: str, lines: list[list[str]], line: list[str]
) -> tuple[str, dict]:
    """("", the ledger row's facts) when this update of `main` is the agent hotfix push, else (why not, {}). The row is written by `pre_push` once every other check of the push has passed."""
    local_ref, local_oid, _remote_ref, remote_oid = line
    if remote != "origin":
        return "the remote is `%s`, not origin" % remote, {}
    if len(lines) != 1:
        return "this pushes %d refs; a hotfix push is local `main` alone" % len(lines), {}
    if local_ref != "refs/heads/main":
        return "the source is `%s`, not local `main`" % local_ref, {}
    if cp.ZERO_OID in (local_oid, remote_oid):
        return "a hotfix push neither deletes nor creates `main`", {}
    try:
        hp = hotfix_module()
    except (ImportError, OSError, SystemExit, AttributeError) as exc:
        return "UNCHECKED: the hotfix predicate could not be loaded (%s)" % str(exc)[:160], {}
    return hp.hotfix_refusal(repo, remote_oid, local_oid)


# THE GITLAB MIRROR PUSH (operator ruling 2026-10-03, worklist #1cad85a1: "Allow the agent to push it"). Step 6b of .claude/commands/r-land.md copies GitHub's `main` to the self-hosted mirror after each merge with `git push gitlab refs/heads/main:refs/heads/main --follow-tags`. It moves no history GitHub does not already hold, so it is admitted here and in `block_push_to_protected_branch`, which loads these helpers from this file rather than keeping a second copy.
#
# THE URL IS PINNED HERE, not read from .ci/config/well-known.env: this file runs as a git hook in trees that may carry no `.ci`, so it reads nothing outside `.claude`, and the guard and the harnesses take the host from `MIRROR_HOST` below rather than typing it. The remote itself lives only in local `.git/config` (r-land.md says so), so the one thing that can say "this remote is the console mirror" is a literal both layers compare against. Only the https spelling is admitted; an `insteadOf` rewrite that sends the push elsewhere fails the comparison, because git hands this hook the rewritten location.
MIRROR_REMOTE = "gitlab"
MIRROR_HOST = "gitlab.rediacc.io"
MIRROR_PATH = "/rediacc-org/github/console.git"


def _pinned_url_refusal(url: str, path: str, what: str) -> str:
    """ "" when `url` is `https://<MIRROR_HOST><path>` with no port, query or fragment (userinfo is tolerated and ignored), else why not, naming `what` the pin is. Credentials in the URL are never echoed."""
    try:
        parts = urllib.parse.urlsplit(url or "")
        port = parts.port
        host = parts.hostname
    except ValueError:
        return "the `%s` URL cannot be parsed" % MIRROR_REMOTE
    want = "https://%s%s" % (MIRROR_HOST, path)
    if (
        parts.scheme != "https"
        or host != MIRROR_HOST
        or port is not None
        or parts.path != path
        or parts.query
        or parts.fragment
    ):
        shown = (
            "%s://%s%s" % (parts.scheme, host or "", parts.path)
            if parts.scheme
            else "(a local path)"
        )
        return "`%s` points at %s, not %s %s" % (MIRROR_REMOTE, shown, what, want)
    return ""


def mirror_url_refusal(url: str) -> str:
    """ "" when `url` is the console's GitLab mirror, else why not. Credentials in the URL are never echoed."""
    return _pinned_url_refusal(url, MIRROR_PATH, "the console mirror")


def mirror_main_refusal(repo: str, sha: str) -> str:
    """ "" when `sha` is local `main` and local `main` is exactly `origin/main`, in the console checkout, else why not.

    The mirror only ever copies what GitHub's `main` already has: a local `main` ahead of `origin/main` would publish commits no PR merged, and one behind would rewind nothing but still mirror a stale `main`.
    """
    if not repo:
        return "the repository cannot be read"
    if cp.superproject(repo):
        return "this checkout is a submodule, and only the console's own `main` has a mirror"
    local = cp.git(["rev-parse", "--verify", "-q", "refs/heads/main^{commit}"], cwd=repo)
    origin = cp.git(["rev-parse", "--verify", "-q", "refs/remotes/origin/main^{commit}"], cwd=repo)
    if not local or not origin:
        return "local `main` or `origin/main` does not resolve here"
    if local != origin:
        ahead = cp.git(["merge-base", "--is-ancestor", origin, local], cwd=repo) is not None
        return (
            "local `main` (`%s`) is %s `origin/main` (`%s`); the mirror copies only what GitHub's `main` already has"
            % (
                local[:12],
                "ahead of" if ahead else "behind or beside",
                origin[:12],
            )
        )
    if sha != local:
        return "the pushed commit `%s` is not local `main` (`%s`)" % (sha[:12], local[:12])
    return ""


def _mirror_push_refusal(repo: str, url: str, lines: list[list[str]]) -> str:
    """ "" when this push to `gitlab` is the mirror push of `main` (plus tags `--follow-tags` adds), else why not."""
    why = mirror_url_refusal(url)
    if why:
        return why
    heads = [line for line in lines if line[2].startswith("refs/heads/")]
    if len(heads) != 1 or heads[0][0] != "refs/heads/main" or heads[0][2] != "refs/heads/main":
        return "the mirror push is `refs/heads/main:refs/heads/main` and no other branch"
    _local_ref, local_oid, _remote_ref, remote_oid = heads[0]
    if local_oid == cp.ZERO_OID:
        return "this deletes `main` on the mirror"
    if remote_oid == cp.ZERO_OID:
        return "`main` does not exist on `%s`, so this is no mirror update" % MIRROR_REMOTE
    for local_ref, oid, remote_ref, old in lines:
        if remote_ref.startswith("refs/heads/"):
            continue
        if not remote_ref.startswith("refs/tags/") or local_ref != remote_ref:
            return "`%s` is not part of the mirror push (main, plus new tags)" % remote_ref
        if oid == cp.ZERO_OID or old != cp.ZERO_OID:
            return "the tag `%s` is deleted or moved, and the mirror only adds tags" % remote_ref
    if cp.git(["merge-base", "--is-ancestor", remote_oid, local_oid], cwd=repo) is None:
        return (
            "the mirror's `main` (`%s`) is not an ancestor of `%s`: GitLab has diverged, report it and never force"
            % (
                remote_oid[:12],
                local_oid[:12],
            )
        )
    return mirror_main_refusal(repo, local_oid)


# THE BACKUP REFS (Design G of agent/plans/PLAN-local-first-delivery.md, operator ruling R1 2026-11-11). Unpushed work gets an off-machine copy under `refs/backup/<branch>/` on the repository's own GitLab project: `live` fast-forwarded on every commit, an immutable `daily-<YYYY-MM-DD>` per UTC day, and an immutable `pre-rewrite-<YYYYMMDDTHHMMZ>` keeping the old `live` tip when history is rewritten. Never a force push.
#
# THE PINS. `BACKUP_PATHS` maps a repository, by its path below the console root ("" for the console itself), to its project path on `MIRROR_HOST`: the console's backup refs go to the mirror project, each submodule's to a project of the same group named after it. `refs/backup/**` to any other URL, `origin` (public GitHub) included, is refused; before this, pre-push judged only `refs/heads/*`, and a backup ref to any remote passed unjudged. `.ci/rediacc_ci/setup/backup_remotes.py` adds the submodule remotes from this map.
#
# THE RULES (`backup_ref_refusal`). A backup push carries nothing but `refs/backup/**`. `live`: a create, a fast-forward, or a delete in a push that creates a `pre-rewrite-*` at the same old oid. The worker pushes that pair with `--atomic`; the flag is not visible to a pre-push hook, so the pairing is what is checked. `daily-*` and `pre-rewrite-*`: create only, deleted only once the stamp in the name is past `BACKUP_RETENTION_DAYS`. No receipt is asked (R1).
#
# THE SCANS ARE INCREMENTAL. The session-link scan and a secret-shape scan judge `<tips> --not --remotes <each line's remote old oid>`, so a sync that moves `live` reads only the commits after the old `live` tip. The secret scan reads the ADDED lines of each commit's patch with `wl_store.secret_shapes_in`, the scanner every tracked worklist write passes, and names the shape, never the match.
#
# NEVER `refs/remotes/*`. Every "is it published" question here (`--not --remotes`, `_published`, `block_unpushed_submodule_pin`) reads a remote-tracking ref as published, so the worker reads the remote with `git ls-remote` and never fetches a backup ref into `refs/remotes/`.
BACKUP_SPACE = "refs/backup/"
BACKUP_PATHS = {
    "": MIRROR_PATH,
    "private/renet": "/rediacc-org/github/renet.git",
    "private/account": "/rediacc-org/github/account.git",
    "private/elite": "/rediacc-org/github/elite.git",
    "private/ai-lab": "/rediacc-org/github/ai-lab.git",
}
BACKUP_RETENTION_DAYS = {"daily": 90, "pre-rewrite": 30}
_BACKUP_SNAPSHOT_RE = re.compile(r"^(?:(daily)-(\d{4}-\d{2}-\d{2})|(pre-rewrite)-(\d{8}T\d{4}Z))$")
BACKUP_SCAN_TIMEOUT = 600


def _utcnow() -> datetime.datetime:
    return datetime.datetime.now(datetime.UTC)


def backup_repo_key(repo: str) -> str | None:
    """The `BACKUP_PATHS` key of `repo`: "" for the console, the submodule's path below its superproject for a pinned submodule, None otherwise."""
    if not repo:
        return None
    sup = cp.superproject(repo)
    if not sup:
        # No superproject: the console, which is the repository that lists the pinned submodules. A standalone repository with the mirror URL is not it.
        return "" if os.path.isfile(os.path.join(repo, ".gitmodules")) else None
    rel = os.path.relpath(os.path.realpath(repo), os.path.realpath(sup))
    return rel if rel in BACKUP_PATHS else None


def backup_url_refusal(repo: str, url: str) -> str:
    """ "" when `url` is the pinned GitLab project for `repo`'s backup refs, else why not."""
    key = backup_repo_key(repo)
    if key is None:
        return "this repository has no pinned GitLab project for backup refs (BACKUP_PATHS)"
    return _pinned_url_refusal(url, BACKUP_PATHS[key], "the pinned backup project")


def is_backup_push(lines: list[list[str]]) -> bool:
    """Whether any pushed line updates a ref under `refs/backup/`."""
    return any(line[2].startswith(BACKUP_SPACE) for line in lines)


# THE GITLAB BRANCH BACKUP (operator ruling ASKED:2026-12-16T09:07Z). `rediacc_ci.dev.gitlab_backup` pushes the development, landing and main branches under fixed names and real names, unlanded lease work under `wip/<lease>`, and a dated `snapshot/<name>/<stamp>` before any rewrite; a broken branch is never a reason to refuse it, while the secret and session-link scans still are, and `main` only fast-forwards and is never deleted.
GITLAB_BRANCH_FIXED = ("development", "landing")
GITLAB_BRANCH_SPACE = "refs/heads/"
GITLAB_SNAPSHOT = "snapshot/"
GITLAB_WIP = "wip/"
GITLAB_SNAPSHOT_DAYS = 30
_GITLAB_REAL_RE = re.compile(r"^\d{4}-\d+$")
_GITLAB_STAMP_RE = re.compile(r"/(\d{8}T\d{4}Z)$")


def gitlab_branch_name(ref: str) -> str:
    """The branch name below `refs/heads/` when `ref` is one the GitLab branch backup writes, else ""."""
    if not ref.startswith(GITLAB_BRANCH_SPACE):
        return ""
    name = ref[len(GITLAB_BRANCH_SPACE) :]
    if name in (*GITLAB_BRANCH_FIXED, "main") or _GITLAB_REAL_RE.match(name):
        return name
    rest = name[len(GITLAB_WIP) :]
    if name.startswith(GITLAB_WIP) and rest and "/" not in rest:
        return name
    if name.startswith(GITLAB_SNAPSHOT) and _GITLAB_STAMP_RE.search(name):
        return name
    return ""


def is_gitlab_branch_push(remote: str, lines: list[list[str]]) -> bool:
    """Whether this push to the `gitlab` remote names only refs the GitLab branch backup writes. The classic mirror shape, local `refs/heads/main` onto `refs/heads/main`, stays with the mirror rules (`_mirror_push_refusal`): the branch backup pushes `main` from `refs/remotes/origin/main`, never from the local branch."""
    if lines and all(line[0] == line[2] == "refs/heads/main" for line in lines):
        return False
    return (
        remote == MIRROR_REMOTE
        and bool(lines)
        and all(gitlab_branch_name(line[2]) for line in lines)
    )


def _snapshot_stamp(name: str) -> datetime.datetime:
    found = _GITLAB_STAMP_RE.search(name)
    if found is None:
        raise ValueError("no snapshot stamp in %r" % name)
    return datetime.datetime.strptime(found.group(1), "%Y%m%dT%H%MZ").replace(tzinfo=datetime.UTC)


def gitlab_branch_refusal(repo: str, url: str, lines: list[list[str]]) -> str:
    """ "" when this push is an admitted GitLab branch-backup update, else why not."""
    why = backup_url_refusal(repo, url)
    if why:
        return why
    created = [
        (gitlab_branch_name(line[2]), line[1])
        for line in lines
        if gitlab_branch_name(line[2]).startswith(GITLAB_SNAPSHOT) and line[3] == cp.ZERO_OID
    ]
    now = _utcnow()
    for _local_ref, new, remote_ref, old in lines:
        name = gitlab_branch_name(remote_ref)
        if name.startswith(GITLAB_SNAPSHOT):
            if new == cp.ZERO_OID:
                if now - _snapshot_stamp(name) <= datetime.timedelta(days=GITLAB_SNAPSHOT_DAYS):
                    return "`%s` is inside its %d-day retention" % (
                        remote_ref,
                        GITLAB_SNAPSHOT_DAYS,
                    )
            elif old != cp.ZERO_OID:
                return (
                    "`%s` already exists; a snapshot is created once and never moved" % remote_ref
                )
            continue
        if old == cp.ZERO_OID:
            continue
        kept = any(s.startswith(GITLAB_SNAPSHOT + name + "/") and sha == old for s, sha in created)
        if new == cp.ZERO_OID:
            if name.startswith(GITLAB_WIP) and kept:
                continue
            return (
                "`%s` is deleted only as a `wip/` ref whose old tip the same push keeps as a snapshot"
                % remote_ref
            )
        if cp.git(["merge-base", "--is-ancestor", old, new], cwd=repo) is not None:
            continue
        if name == "main":
            return "`main` on GitLab only fast-forwards; `%s` is no fast-forward of `%s`" % (
                new[:12],
                old[:12],
            )
        if not kept:
            return (
                "`%s` moves from `%s` to `%s` with no fast-forward, and the same push creates no `refs/heads/%s%s/<stamp>` at the old tip"
                % (
                    remote_ref,
                    old[:12],
                    new[:12],
                    GITLAB_SNAPSHOT,
                    name,
                )
            )
    return ""


def gitlab_branch_push(repo: str, url: str, lines: list[list[str]]) -> int:
    """The pre-push verdict of a GitLab branch-backup push: the ref rules above, then the same scans as a backup-ref push."""
    reason = gitlab_branch_refusal(repo, url, lines)
    if reason:
        return _refuse(
            "this GitLab branch-backup push is not admitted (%s).\n"
            "`python3 -m rediacc_ci.dev.gitlab_backup --run` pushes these refs." % reason
        )
    return _scan_refusal(repo, lines, "GitLab branch-backup")


def backup_snapshot(leaf: str) -> tuple[str, datetime.datetime] | None:
    """`(kind, stamp)` for a `daily-<YYYY-MM-DD>` or `pre-rewrite-<YYYYMMDDTHHMMZ>` leaf, None for any other name."""
    m = _BACKUP_SNAPSHOT_RE.match(leaf)
    if not m:
        return None
    try:
        if m.group(1):
            return "daily", datetime.datetime.strptime(m.group(2) + "+0000", "%Y-%m-%d%z")
        stamp = datetime.datetime.strptime(m.group(4)[:-1] + "+0000", "%Y%m%dT%H%M%z")
        return "pre-rewrite", stamp
    except ValueError:
        return None


def _split_backup_ref(ref: str) -> tuple[str, str]:
    """`(branch, leaf)` of `refs/backup/<branch>/<leaf>`; the branch is "" when the ref has no leaf below a branch."""
    branch, _sep, leaf = ref[len(BACKUP_SPACE) :].rpartition("/")
    return branch, leaf


def backup_ref_refusal(repo: str, url: str, lines: list[list[str]]) -> str:
    """ "" when this push is an admitted backup-ref update (the rules above), else why not."""
    why = backup_url_refusal(repo, url)
    if why:
        return why
    others = [line[2] for line in lines if not line[2].startswith(BACKUP_SPACE)]
    if others:
        return "a push to `%s**` carries no other ref, and this one also sends %s" % (
            BACKUP_SPACE,
            ", ".join("`%s`" % ref for ref in others[:5]),
        )
    kept: dict[str, set[str]] = {}
    for _local_ref, new, remote_ref, old in lines:
        branch, leaf = _split_backup_ref(remote_ref)
        snap = backup_snapshot(leaf)
        if branch and snap and snap[0] == "pre-rewrite" and old == cp.ZERO_OID:
            kept.setdefault(branch, set()).add(new)
    now = _utcnow()
    for _local_ref, new, remote_ref, old in lines:
        branch, leaf = _split_backup_ref(remote_ref)
        if not branch:
            return "`%s` is not `%s<branch>/<live|daily-...|pre-rewrite-...>`" % (
                remote_ref,
                BACKUP_SPACE,
            )
        if leaf == "live":
            if new == cp.ZERO_OID:
                if old not in kept.get(branch, set()):
                    return (
                        "this deletes `%s` without creating `%s%s/pre-rewrite-<stamp>` at its old tip `%s` in the same push"
                        % (remote_ref, BACKUP_SPACE, branch, old[:12])
                    )
                continue
            if old == cp.ZERO_OID:
                continue
            if cp.git(["merge-base", "--is-ancestor", old, new], cwd=repo) is None:
                return (
                    "`%s` moves from `%s` to `%s`, which is no fast-forward (or the old tip is not here); "
                    "a rewrite keeps the old tip as a `pre-rewrite-*` ref and restarts live, never a force"
                    % (remote_ref, old[:12], new[:12])
                )
            continue
        snap = backup_snapshot(leaf)
        if snap is None:
            return (
                "`%s` is not `live`, `daily-<YYYY-MM-DD>` or `pre-rewrite-<YYYYMMDDTHHMMZ>`"
                % remote_ref
            )
        kind, stamp = snap
        if new == cp.ZERO_OID:
            days = BACKUP_RETENTION_DAYS[kind]
            if now - stamp <= datetime.timedelta(days=days):
                return "`%s` is inside its %d-day retention and may not be deleted" % (
                    remote_ref,
                    days,
                )
            continue
        if old != cp.ZERO_OID:
            return "`%s` already exists at `%s`; a `%s-*` ref is created once and never moved" % (
                remote_ref,
                old[:12],
                kind,
            )
    return ""


def _secret_scanner():
    """`wl_store.secret_shapes_in`, imported with `.claude/hooks/stop` on sys.path for the import only."""
    stop = str(sp.STOP_DIR)
    inserted = sp.on_sys_path(stop)
    try:
        return importlib.import_module("wl_store").secret_shapes_in
    finally:
        if inserted and stop in sys.path:
            sys.path.remove(stop)


# A PEM HEADER IS NOT A KEY (PR-TASK 79b7e92e, measured 2026-11-19). The scanner's PEM shape matches the header alone, and this tree carries dozens of test fixtures with a placeholder body (`ABC`, `MIIabc`, `test`). One of them, in `0bfa82fdf4dc`, refused every backup sync of 1104-1 while the Stop hook kept advising the sync. So in a backup push the PEM shape counts only when a key body
# follows it: `PEM_MIN_BODY` base64 characters, the size of the smallest real private key (PKCS#8 Ed25519), on the header's own line (an escaped `\n` string) or on the added lines right after it (armor headers such as `Version: ...` and blank lines are skipped). A body that stops short, at `-----END`, at a line that is not base64, or at a line that is not added, is a placeholder. Every other shape is judged as before.
PEM_SHAPE = r"-----BEGIN [A-Z ]*PRIVATE KEY"
PEM_MIN_BODY = 64
_PEM_HEAD_RE = re.compile(PEM_SHAPE + r"[A-Z ]*-*")
_PEM_ESCAPED_EOL = re.compile(r"(?:\\r)?\\n")
_PEM_BODY_RE = re.compile(r"[A-Za-z0-9+/=]+")
_PEM_ARMOR_HEADER_RE = re.compile(r"[A-Za-z][A-Za-z0-9-]*: .*")


def pem_body(text: str) -> tuple[int, bool]:
    """`(base64 characters, stopped)` of a PEM body fragment: one added line, or the rest of the header's line. `stopped` is True once the body has ended (an `-----END`, or a segment that is neither base64, an armor header nor blank)."""
    end = text.find("-----END")
    stopped = end >= 0
    if stopped:
        text = text[:end]
    count = 0
    for raw_segment in _PEM_ESCAPED_EOL.split(text):
        segment = raw_segment.strip()
        if not segment or _PEM_ARMOR_HEADER_RE.fullmatch(segment):
            continue
        if not _PEM_BODY_RE.fullmatch(segment):
            return count, True
        count += len(segment)
    return count, stopped


# A KNOWN SYNTHETIC FIXTURE IS NOT A KEY (PR-TASK 29d3123a, measured 2026-12-05). `73a2b777b5` and `93a6433f23` on 1121-1 added the boot-matrix SES fixture, an AWS-key-id-shaped literal no AWS account issued, and the scan refused every backup sync of 1121-1 from 2026-12-02 on (1807 FAILED lines in `<git-dir>/rediacc-backup/log`). The range cannot be rewritten, so each entry here admits ONE exact literal, named by its sha256 so this file carries no key shape, in the exact paths listed and nowhere else: any other value of the same shape, the same literal in any other path, and a real shape beside it on the same line are all still refused (`test_githook_backup_ref.py`). An admitted hit is printed on every scan that meets it, never passed in silence. The fixture files at HEAD carry a value off the key shape (the test `test_the_admitted_fixture_is_gone_from_the_tree` holds them to it), so an entry only covers history and never grows.
BACKUP_SECRET_FIXTURES: tuple[dict, ...] = (
    {
        "paths": (
            "workers/account/src/__tests__/boot-matrix.test.ts",
            "workers/account/src/__tests__/boot-matrix-enterprise.test.ts",
        ),
        "sha256": "69bf92cd58a35a600f9df83a836fd509a85b31428dc603319c350165acc5aac3",
        "reason": (
            "BLOCKER: the AWS_SES_ACCESS_KEY_ID value `AKIABOOTMATRIX` plus six zeros that commits 73a2b777b5 and 93a6433f23"
            " added to the account boot-matrix tests is a synthetic fixture no AWS account issued, and 1121-1 may not be"
            " rewritten to drop it; retire this entry once both commits' content is on a remote (`--not --remotes` then skips it)"
        ),
    },
    {
        "paths": ("packages/cli/src/services/redact/__tests__/corpus.ts",),
        "sha256": "72f7504f07ac52a99f2c19e4aecf5b7893868d52b054b15cf7f68540731a8a2b",
        "reason": (
            "BLOCKER: the Stripe secret-key shape value in the redactor test corpus that commit 31458907d5 added is invented"
            " (the file header states every value is synthetic, so no real secret lives in this public tree), and 1121-1"
            " may not be rewritten to drop it; retire this entry once that commit's content is on a remote"
        ),
    },
    {
        "paths": ("packages/cli/src/services/redact/__tests__/corpus.ts",),
        "sha256": "1a5d44a2dca19669d72edf4c4f1c27c4c1ca4b4408fbb17f6ce4ad452d78ddb3",
        "reason": (
            "BLOCKER: the AWS access-key-id shape (the documented EXAMPLE form) value in the redactor test corpus that commit 31458907d5 added is invented"
            " (the file header states every value is synthetic, so no real secret lives in this public tree), and 1121-1"
            " may not be rewritten to drop it; retire this entry once that commit's content is on a remote"
        ),
    },
    {
        "paths": ("packages/cli/src/services/redact/__tests__/corpus.ts",),
        "sha256": "620e24b631970fdc64de36b73f4ce2206a2e3fe2d040e02f2d0d7d88fdc198b8",
        "reason": (
            "BLOCKER: the GitHub token shape value in the redactor test corpus that commit 31458907d5 added is invented"
            " (the file header states every value is synthetic, so no real secret lives in this public tree), and 1121-1"
            " may not be rewritten to drop it; retire this entry once that commit's content is on a remote"
        ),
    },
    {
        "paths": ("packages/cli/src/services/redact/__tests__/corpus.ts",),
        "sha256": "cc6589719cb48effb43e7b4b43e06cac0333e3bb108f722723df664e7eb94179",
        "reason": (
            "BLOCKER: the Slack bot-token shape value in the redactor test corpus that commit 31458907d5 added is invented"
            " (the file header states every value is synthetic, so no real secret lives in this public tree), and 1121-1"
            " may not be rewritten to drop it; retire this entry once that commit's content is on a remote"
        ),
    },
    {
        "paths": ("packages/cli/src/services/redact/__tests__/corpus.ts",),
        "sha256": "a200ae171b6e445dc609e3daf614430afc757fb7f9cfef42350e4f8bb1bce45b",
        "reason": (
            "BLOCKER: the Stripe webhook-secret shape value in the redactor test corpus that commit 31458907d5 added is invented"
            " (the file header states every value is synthetic, so no real secret lives in this public tree), and 1121-1"
            " may not be rewritten to drop it; retire this entry once that commit's content is on a remote"
        ),
    },
    {
        "repo": "private/account",
        "paths": ("rotation-manifest.json",),
        "sha256": "73cb9b0ee6dbc40d6988f8f5bd724c7408e8a9fd1037381eb32b6aaa188314fd",
        "kept_in_tree": "the rotation ledger records every key id by design, so the id stays at HEAD",
        "reason": (
            "BLOCKER: the ses-asia AWS access key id that private/account commit 22565aab recorded in rotation-manifest.json"
            " belongs to a key already deleted in AWS, and an id alone signs nothing; the operator chose to admit it rather"
            " than rewrite 522 unpushed commits (ASKED:2026-12-07T18:49Z); retire this entry once that commit is on a remote"
        ),
    },
    {
        "paths": ("packages/cli/src/services/ai/__tests__/secret-placeholders.test.ts",),
        "sha256": "52b6b1bf191e6bfdc5963b35e8158d757744658c33842da4b9585f57489439d0",
        "reason": (
            "BLOCKER: the ghp_ value commit cfc21268c7 wrote into the secret-placeholders test is a fixture a writer made up for"
            " the redactor tests (f2b65cb6a8 replaced it with one built at run time), and it held every GitLab backup of 1121-1"
            " from 2026-12-08T19:49Z (operator ruling ASKED:2026-12-16T09:07Z: keep the secret check, fix its false positive);"
            " retire this entry once that commit's content is on a remote"
        ),
    },
)
_DIFF_DST = "+++ b/"


def _fixture_admits(path: str, literal: str) -> bool:
    """Whether `literal`, a secret-shape match on an added line of `path`, is an admitted synthetic fixture (`BACKUP_SECRET_FIXTURES`)."""
    digest = hashlib.sha256(literal.encode("utf-8")).hexdigest()
    return any(
        entry["sha256"] == digest and path in entry["paths"] for entry in BACKUP_SECRET_FIXTURES
    )


def backup_exclusions(repo: str, lines: list[list[str]]) -> list[str]:
    """Each line's remote old oid that is a commit here: the history the remote already holds under these refs. An old oid missing here is left out, which only widens the scan."""
    out: list[str] = []
    for line in lines:
        old = line[3]
        if old == cp.ZERO_OID or old in out:
            continue
        if cp.git(["cat-file", "-e", "%s^{commit}" % old], cwd=repo) is not None:
            out.append(old)
    return out


def outgoing_secret_shapes(
    repo: str, lines: list[list[str]], exclude: list[str], admitted: list[str] | None = None
) -> tuple[list[str], str]:
    """`(offenders, unchecked)`: each new commit (`<tips> --not --remotes <exclude>`) whose patch ADDS a line carrying a secret shape, as `<sha12> <subject>: <shape>`, and a non-empty `unchecked` when the range or the scanner could not be read. Streamed, so a long first sync never holds its whole patch in memory. A shape whose every match on the line is an admitted synthetic fixture (`BACKUP_SECRET_FIXTURES`) is appended to `admitted` as `<sha12> <path>` instead, once per commit and path."""
    tips = [line[1] for line in lines if line[1] != cp.ZERO_OID]
    if not tips:
        return [], ""
    try:
        shapes_in = _secret_scanner()
    except ImportError as exc:
        return [], "wl_store.secret_shapes_in cannot be imported (%s)" % exc
    argv = [
        "git",
        "log",
        "--cc",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
        # Pinned so the `+++ b/<path>` header the fixture allowlist reads is the same under any `diff.noprefix` or `diff.mnemonicPrefix` the user's git config sets.
        "--src-prefix=a/",
        "--dst-prefix=b/",
        "--format=%x1e%H%x1f%s",
        *tips,
        "--not",
        "--remotes",
        *exclude,
    ]
    offenders: list[str] = []
    seen: set[tuple[str, str]] = set()
    sha = subject = path = ""
    try:
        proc = subprocess.Popen(argv, cwd=repo, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    except OSError as exc:
        return [], "`git log --cc` did not start (%s)" % exc
    stream = proc.stdout
    if stream is None:
        proc.kill()
        proc.wait()
        return [], "`git log --cc` gave no output stream"
    # A watchdog, not a clock read per line: a git that stalls without writing would block the read below for ever.
    # The watchdog records that it fired before it kills, so the verdict below does not depend on whether the Timer thread has exited by the time the closed pipe is read (18716f60.1).
    expired = threading.Event()

    def _expire() -> None:
        expired.set()
        proc.kill()

    timer = threading.Timer(BACKUP_SCAN_TIMEOUT, _expire)
    timer.daemon = True
    timer.start()
    # Hunk lines carry one prefix column per parent (`--cc` on a merge shows only what no parent had). A line is ADDED when every column is `+`. Header lines (`+++ b/path`) are told apart from content by position: only a line outside a hunk is a header, so an added line `++ x` is scanned.
    cols = 0
    # The base64 characters of a PEM body still being read (`PEM_SHAPE` above), None when no header is open. Any line that is not an added line closes it.
    pem: int | None = None

    def _flag(shape: str) -> None:
        if (sha, shape) in seen:
            return
        seen.add((sha, shape))
        offenders.append("%s %s: %s" % (sha[:12], subject[:60], shape))

    try:
        with stream:
            for raw in stream:
                text = raw.decode("utf-8", "replace").rstrip("\n")
                if text.startswith("\x1e"):
                    sha, _sep, subject = text[1:].partition("\x1f")
                    cols = 0
                    pem = None
                    continue
                if text.startswith("@@"):
                    cols = len(text) - len(text.lstrip("@")) - 1
                    pem = None
                    continue
                if text.startswith("diff "):
                    cols = 0
                    pem = None
                    path = ""
                    continue
                if not cols and text.startswith(_DIFF_DST):
                    path = text[len(_DIFF_DST) :]
                    continue
                if not cols or text[:cols] != "+" * cols:
                    # A header an earlier commit added shows here only as a context line, so it opens the count for a body this commit adds under it (review ff1355d4.1); any other non-added line closes it.
                    head = _PEM_HEAD_RE.search(text[cols:]) if cols else None
                    pem = None
                    if head:
                        # A body the context line already holds in full is an earlier commit's, and one that ended there leaves nothing open.
                        count, stopped = pem_body(text[cols:][head.end() :])
                        if not stopped and count < PEM_MIN_BODY:
                            pem = count
                    continue
                added = text[cols:]
                if pem is not None:
                    more, stopped = pem_body(added)
                    pem += more
                    if pem >= PEM_MIN_BODY:
                        _flag(PEM_SHAPE)
                        pem = None
                    elif stopped:
                        pem = None
                for shape in shapes_in(added):
                    if shape != PEM_SHAPE:
                        hits = [m.group(0) for m in re.finditer(shape, added)]
                        if hits and all(_fixture_admits(path, hit) for hit in hits):
                            note = "%s %s" % (sha[:12], path)
                            if admitted is not None and note not in admitted:
                                admitted.append(note)
                            continue
                        _flag(shape)
                        continue
                    head = _PEM_HEAD_RE.search(added)
                    count, stopped = pem_body(added[head.end() :] if head else "")
                    if count >= PEM_MIN_BODY:
                        _flag(PEM_SHAPE)
                    elif not stopped:
                        pem = count
    finally:
        timer.cancel()
    if expired.is_set():
        proc.wait()
        return [], "`git log --cc` ran past %ds" % BACKUP_SCAN_TIMEOUT
    if proc.wait() != 0:
        return [], "`git log --cc <tips> --not --remotes <old tips>` exited %d" % proc.returncode
    return offenders, ""


def backup_push(repo: str, url: str, lines: list[list[str]]) -> int:
    """The whole pre-push verdict of a push naming `refs/backup/**`: the ref rules, then the incremental session-link and secret scans."""
    reason = backup_ref_refusal(repo, url, lines)
    if reason:
        return _refuse(
            "this push names `%s**` and is not an admitted backup-ref update (%s).\n"
            "Backup refs go only to the repository's pinned GitLab project, alone in their push,\n"
            "created or fast-forwarded and never forced (agent/plans/PLAN-local-first-delivery.md,\n"
            "Design G); `./run.sh backup-ref sync` pushes them." % (BACKUP_SPACE, reason)
        )
    return _scan_refusal(repo, lines, "backup")


def _scan_refusal(repo: str, lines: list[list[str]], kind: str) -> int:
    """0, or the refusal of a GitLab push whose new commits carry a session link or a secret shape (an unscannable range refuses too)."""
    exclude = backup_exclusions(repo, lines)
    leaks, unchecked = outgoing_session_leaks(repo, lines, exclude)
    secrets: list[str] = []
    admitted: list[str] = []
    if not unchecked and not leaks:
        secrets, unchecked = outgoing_secret_shapes(repo, lines, exclude, admitted)
    for note in admitted:
        sys.stderr.write(
            "commit-policy: admitted a synthetic fixture (BACKUP_SECRET_FIXTURES): %s\n" % note
        )
    if unchecked:
        return _refuse(
            "UNCHECKED: the new commits of this %s push could not be scanned (%s).\n"
            "An unknown is not a pass." % (kind, unchecked)
        )
    if leaks:
        return _refuse(
            "%d new commit(s) in this %s push carry a Claude session link, Claude-Session\n"
            "trailer or Claude Code footer:\n  %s\n%s"
            % (len(leaks), kind, "\n  ".join(leaks[:20]), SESSION_ADVICE)
        )
    if secrets:
        return _refuse(
            "%d new commit(s) in this %s push add a line carrying a secret shape (the shape is\n"
            "named, never the value):\n  %s\n"
            "Remove the secret and rotate it; a history rewrite of the unpushed range is the\n"
            "operator's call." % (len(secrets), kind, "\n  ".join(secrets[:20]))
        )
    return 0


# THE RELEASE RUN (box W1-D of agent/plans/PLAN-local-release.md). A local release, `python3 -m rediacc_ci.release.local`, pushes what CD pushed: the tap repository's formula commit and the like, some of them to `main`. A line is admitted only when `REDIACC_RELEASE_RUN` names a record under `.ci/cache/release/` of the console root whose pid is a live ancestor of this hook with a matching start time and argv, that provably ran the console's tracked, unmodified entry, whose tree is the console's `HEAD^{tree}`, and which lists that exact `(toplevel, remote, remote_ref, oid)`, `remote` being the first argument git hands this hook; `release_run.py` beside this file is the record format, its writer and its reader. An admitted line skips the branch rules and the backup check (the release gates judged both before any push); every other line meets the rules below unchanged. When the variable is set, a failed record says why on stderr at once, and a line the record does not list says so beside the refusal of that line, and only then: a tag or an ordinary branch push the rules admit anyway prints no release-run noise.
def _release_admitted(
    repo: str, remote: str, lines: list[list[str]]
) -> tuple[set[int], dict[int, str]]:
    """The `id()`s of the pushed lines a live release run admits, and for each line a valid record does not list, the note `_refuse_lines` prints if that line is refused; both empty when the variable is unset or the record fails."""
    if not os.environ.get(rr.ENV) or not repo:
        return set(), {}
    try:
        keys = rr.admitted_pushes(CONSOLE_ROOT)
    except rr.RecordError as exc:
        sys.stderr.write("commit-policy: the release run admits nothing (%s)\n" % exc)
        return set(), {}
    admitted: set[int] = set()
    notes: dict[int, str] = {}
    for line in lines:
        if rr.admits(keys, repo, remote, line[2], line[1]):
            admitted.add(id(line))
            continue
        notes[id(line)] = (
            "commit-policy: the release run does not list (%s, %s, %s, %s); this line meets the ordinary rules\n"
            % rr.admission_key(repo, remote, line[2], line[1])
        )
    return admitted, notes


def _refuse_lines(notes: dict[int, str], refused: list[list[str]], message: str) -> int:
    """`_refuse(message)`, after the release-run note of each refused line a valid record did not list."""
    for line in refused:
        if id(line) in notes:
            sys.stderr.write(notes[id(line)])
    return _refuse(message)


def outgoing_session_leaks(
    repo: str, lines: list[list[str]], exclude: list[str] | None = None
) -> tuple[list[str], str]:
    """`(offenders, unchecked)`: each outgoing commit or annotated tag whose message carries a session link, a session trailer or the footer (`session_leak`), as `<sha12> <subject>: <line>`, and a non-empty `unchecked` when the range could not be read.

    OUTGOING MEANS NO REMOTE HAS IT YET: each pushed tip's commits `--not --remotes`, so a commit some remote-tracking ref already holds (the four that reached GitHub before this hook existed) does not block every later push, while every NEW one does, whichever remote it is going to. `exclude` adds oids the remote already holds under the pushed refs (the backup path's old tips), so a backup sync reads only its new commits. A deleted ref sends nothing. An unreadable range is UNCHECKED and refused by the caller: an unknown is not a pass.
    """
    if not repo:
        return [], "the repository cannot be read"
    offenders: list[str] = []
    tips: list[str] = []
    for _local_ref, local_oid, remote_ref, _remote_oid in lines:
        if local_oid == cp.ZERO_OID:
            continue
        kind = cp.git(["cat-file", "-t", local_oid], cwd=repo)
        if kind is None:
            return [], "`git cat-file -t %s` failed" % local_oid[:12]
        if kind == "tag":
            body = cp.git(["cat-file", "tag", local_oid], cwd=repo)
            if body is None:
                return [], "the tag object %s cannot be read" % local_oid[:12]
            leaked = session_leak(body.split("\n\n", 1)[-1])
            if leaked:
                offenders.append("%s %s: %s" % (local_oid[:12], remote_ref, leaked))
        tips.append(local_oid)
    if not tips:
        return offenders, ""
    log = cp.git(
        ["log", "--format=%H%x1f%s%x1f%B%x1e", *tips, "--not", "--remotes", *(exclude or [])],
        cwd=repo,
    )
    if log is None:
        return [], "`git log <tips> --not --remotes` failed"
    for record in log.split("\x1e"):
        fields = record.strip("\n").split("\x1f", 2)
        if len(fields) != 3:
            continue
        sha, subject, body = fields
        leaked = session_leak(body)
        if leaked:
            offenders.append("%s %s: %s" % (sha[:12], subject[:60], leaked))
    return offenders, ""


def pin_lines(lines: list[list[str]]) -> list[str]:
    """Each pushed line that sends or names a pin under `refs/worktrees/`, as `<local> -> <remote>`. The source counts too: `refs/worktrees/x:refs/heads/y` publishes the pin's commit under another name."""
    return [
        "%s -> %s" % (line[0], line[2])
        for line in lines
        if line[0].startswith(cp.PIN_SPACE) or line[2].startswith(cp.PIN_SPACE)
    ]


def pre_push(argv: list[str], stdin: str) -> int:
    repo = _repo()
    current = cp.current_branch(repo) if repo else ""
    remote = argv[0] if argv else "origin"
    lines = [line.split() for line in stdin.split("\n") if len(line.split()) == 4]
    # BEFORE every admission below: a pin never leaves the machine, and no lease pushes, whatever a mirror or release record says (agent/plans/PLAN-worktree-lease.md, Design 6).
    pins = pin_lines(lines)
    if pins:
        return _refuse(
            "this pushes a lease pin, and a pin never leaves the machine:\n  %s\n"
            "`%s*` holds a lease's commits locally until they land."
            % ("\n  ".join(pins), cp.PIN_SPACE)
        )
    lease = cp.lease_root(repo)
    if lease:
        return _refuse("this pushes from the lease tree %s.\n%s" % (lease, cp.LEASE_ADVICE))
    # A push naming `refs/backup/**` is judged whole by the backup rules, its own incremental scans included (Design G of PLAN-local-first-delivery); before them it reached no rule at all.
    if is_backup_push(lines):
        return backup_push(repo, argv[1] if len(argv) > 1 else "", lines)
    if is_gitlab_branch_push(remote, lines):
        return gitlab_branch_push(repo, argv[1] if len(argv) > 1 else "", lines)
    # FIRST of the rest (the mirror push, a release run): none of them makes a session link fit to publish.
    with _step("session_scan"):
        leaks, unchecked = outgoing_session_leaks(repo, lines)
    if unchecked:
        return _refuse(
            "UNCHECKED: the outgoing commit messages could not be read for Claude session links (%s).\n"
            "An unknown is not a pass." % unchecked
        )
    if leaks:
        return _refuse(
            "%d outgoing commit(s) carry a Claude session link, Claude-Session trailer or\n"
            "Claude Code footer:\n  %s%s\n%s\n"
            "These commits are not on any remote yet: reword each one (a history rewrite of the\n"
            "unpushed range is the operator's call) before this push can go."
            % (
                len(leaks),
                "\n  ".join(leaks[:20]),
                "\n  ... and %d more" % (len(leaks) - 20) if len(leaks) > 20 else "",
                SESSION_ADVICE,
            )
        )
    if remote == MIRROR_REMOTE and any(line[2] == "refs/heads/main" for line in lines):
        reason = _mirror_push_refusal(repo, argv[1] if len(argv) > 1 else "", lines)
        if reason:
            return _refuse(
                "this pushes to `main` on `%s` and is not the mirror push (%s).\n"
                "The one admitted shape (operator ruling 2026-10-03) is\n"
                "`git push gitlab refs/heads/main:refs/heads/main --follow-tags` from the console checkout,\n"
                "with local `main` exactly `origin/main` and `gitlab` the console mirror; nothing forced."
                % (MIRROR_REMOTE, reason)
            )
        return 0
    released, notes = _release_admitted(repo, remote, lines)
    hotfix_rows: list[dict] = []
    for line in lines:
        _local_ref, local_oid, remote_ref, remote_oid = line
        if not remote_ref.startswith("refs/heads/"):
            continue
        if id(line) in released:
            continue
        name = remote_ref[len("refs/heads/") :]
        if name == "main":
            reason = _main_push_refusal(repo, remote, current, lines, line)
            hotfix, facts = _hotfix_push_refusal(repo, remote, lines, line) if reason else ("", {})
            if reason and not hotfix:
                hotfix_rows.append(facts)
            if reason and hotfix:
                return _refuse_lines(
                    notes,
                    [line],
                    "this pushes to `main` and is not the fast-forward fallback (%s).\n"
                    "Nor is it the agent hotfix push (%s).\n"
                    "Landings go through `gh pr merge <n> --rebase --auto`. The fallback\n"
                    "(operator ruling 2026-10-02) is a fast-forward of the live branch's pushed tip\n"
                    "that is the open PR's head with CI Complete green:\n"
                    "`git push origin origin/<live MMDD-N branch>:main`, one refspec, nothing forced.\n"
                    "The hotfix push (operator ruling 2026-12-05) is `git push origin main` of\n"
                    "`[hotfix]` commits only, each with `Hotfix-Evidence: <red Console CI or CD run\n"
                    "on main>`, a ci:quick receipt for the pushed tree, and a row in %s."
                    % (reason, hotfix, LEDGER_HOTFIX),
                )
            continue
        if local_oid == cp.ZERO_OID:
            continue
        if remote_oid == cp.ZERO_OID and name != current:
            return _refuse_lines(
                notes,
                [line],
                "this creates the remote branch `%s`, and the one live branch is `%s`."
                % (name, current or "(detached)"),
            )
    unreleased = [line for line in lines if id(line) not in released]
    reason = backup_receipt_refusal(repo, unreleased)
    if reason:
        return _refuse_lines(
            notes,
            [line for line in unreleased if line[2].startswith("refs/heads/")],
            "this push touches the backup paths and no VERIFIED backup receipt covers it.\n"
            "%s\n"
            "The pre-bash guard `block_backup_unverified_push` admits the same push with an\n"
            "operator answer: %s='<drill-unavailable|not-runtime|deadline>: <why, %d+ chars>\n"
            "ASKED:<YYYY-MM-DDTHH:MM>Z' on the push. This hook checks its shape only; the guard\n"
            "proves the ASKED minute." % (reason, BACKUP_REASON_ENV, BACKUP_MIN_WHY),
        )
    # THE HOTFIX ROW IS THE LAST STEP, after every refusal above: a row written earlier recorded a push the backup check then refused.
    for facts in hotfix_rows:
        why = hotfix_module().record(repo, facts, "pre-push")
        if why:
            return _refuse("this agent hotfix push is admitted, but %s." % why)
    return 0


# THE BACKUP RECEIPT AT THE GIT LAYER (box J10 of agent/plans/PLAN-backup-program.md). `block_backup_unverified_push` (box J4) refuses an agent's Bash `git push` of the backup paths without a VERIFIED backup receipt; a push from the operator's terminal or from a subprocess never reaches it, so this hook asks the same question of every pushed `refs/heads/*` commit.
#
# ONE DEFINITION, RUN AS A PROCESS. The trigger and the admission rule are `rediacc_ci.drills.backup_check_trigger`, and this module adds no `sys.path` entry (`test_canonical_sys_path_hop.py`), so it runs `python3 -m rediacc_ci.drills.backup_check_trigger check` with `.ci` of THIS checkout on `PYTHONPATH`, against the pushing repository. Exit 0 admits; 1 is the refusal it prints; anything else, a timeout included, is UNCHECKED and refused too, never a pass.
#
# WHAT IS NOT JUDGED: a submodule push (the console pointer push carries its range), a delete, a non-branch ref, and a commit some remote-tracking ref already contains (it was judged when it was first pushed; the fast-forward of `main` and the mirror copy are such pushes). The base is the remote's old tip when it is a commit here, else the merge-base with `refs/remotes/origin/main`.
#
# THE ESCAPE is the guard's own variable, checked for shape (a kind, a why of `BACKUP_MIN_WHY`+ characters, an `ASKED:` minute). No transcript reaches a git hook, so the minute is proven only by the guard for an agent's push; from the operator's terminal it is the operator's own word, like `COMMIT_POLICY_OK=1`.
BACKUP_MODULE = "rediacc_ci.drills.backup_check_trigger"
BACKUP_REASON_ENV = "BACKUP_CHECK_PUSH_REASON"
BACKUP_KINDS = ("drill-unavailable", "not-runtime", "deadline")
BACKUP_MIN_WHY = 40
BACKUP_TIMEOUT = 120
_BACKUP_REASON_RE = re.compile(r"^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*$", re.DOTALL)
_BACKUP_ASKED_RE = re.compile(r"\bASKED:\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?Z")


def backup_escape_shaped(reason: str) -> bool:
    """True when `reason` has the shape the guard's escape needs: a known kind, a why of `BACKUP_MIN_WHY`+ characters once the `ASKED:` token is removed, and the token itself."""
    m = _BACKUP_REASON_RE.match(reason or "")
    if not m or m.group(1).lower() not in BACKUP_KINDS:
        return False
    why = re.sub(r"\s*\bASKED:\S*", "", m.group(2)).strip()
    return len(why) >= BACKUP_MIN_WHY and bool(_BACKUP_ASKED_RE.search(reason))


def _published(repo: str, oid: str) -> bool:
    return bool(
        cp.git(
            ["for-each-ref", "--contains", oid, "--format=%(refname)", "refs/remotes/"], cwd=repo
        )
    )


def backup_receipt_refusal(repo: str, lines: list[list[str]]) -> str:
    """ "" when no pushed branch commit needs the backup receipt or a receipt admits each, else the refusal text."""
    if not repo or cp.superproject(repo):
        return ""
    if backup_escape_shaped(os.environ.get(BACKUP_REASON_ENV, "")):
        return ""
    env = dict(os.environ, PYTHONPATH=str(CONSOLE_ROOT / ".ci"))
    for _local_ref, local_oid, remote_ref, remote_oid in lines:
        if not remote_ref.startswith("refs/heads/") or local_oid == cp.ZERO_OID:
            continue
        if _published(repo, local_oid):
            continue
        argv = [sys.executable, "-m", BACKUP_MODULE, "check", "--root", repo, "--tip", local_oid]
        if (
            remote_oid != cp.ZERO_OID
            and cp.git(["cat-file", "-e", "%s^{commit}" % remote_oid], cwd=repo) is not None
        ):
            argv += ["--base", remote_oid]
        try:
            proc = subprocess.run(
                argv,
                cwd=repo,
                env=env,
                capture_output=True,
                text=True,
                timeout=BACKUP_TIMEOUT,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            return "UNCHECKED: the backup check of %s did not run (%s)" % (local_oid[:12], exc)
        if proc.returncode == 0:
            continue
        said = (proc.stderr.strip() or proc.stdout.strip())[-2000:]
        if proc.returncode != 1:
            return "UNCHECKED: the backup check of %s exited %d: %s" % (
                local_oid[:12],
                proc.returncode,
                said or "(no output)",
            )
        return said
    return ""


# --------------------------------------------------------------------------- pre-commit ---------------------------------------------------------------------------
#
# A COMMIT THAT LEAVES A GENERATED DOC REGION STALE IS REFUSED HERE, NOT 17 MINUTES LATER. On branch 1006-1, 1fb9eefe7 edited `.ci/policy/.audit-prod-allowlist` and 7f2ece4c1 edited `.ci/config/env-manifest.json`, both inputs of `scripts/gen/gen-docs.ts`, and neither re-ran `--write`. Each surfaced only in the pre-push run, as check:ci-doc-region-parity and three test_gate_docs_gen failures, and each needed a fix commit (423397221,
# 84cfe4e55). A pre-push red costs the whole pre-push; this costs the commit.
#
# TWO PATHS, AND THE FAST ONE IS THE COMMON ONE. Verify is about 6 s plus a 0.7 s checkout, too slow for every commit, so `gen-docs.ts --affected` first asks which staged paths could move a row, from each provider's declared `inputs` in `scripts/lib/doc-providers.ts` (about 0.15 s, no provider runs). Only a hit pays for verify. The declarations cannot go stale silently: `--selftest` traces every
# provider's real reads against them, and when the generator's own modules are staged this hook runs that trace too (`--check-inputs`).
#
# THE COMMIT'S TREE, NOT THE WORKING TREE. `git commit -F <msg> -- <paths>` commits those paths' working-tree content through a temporary index that git names in GIT_INDEX_FILE, and a plain commit commits the index; either way the committed tree is the index this hook sees, and the working tree may hold other sessions' unstaged edits. So verify runs on a full `checkout-index` of that
# index into a scratch tree (0.7 s with parallel checkout, against 2.3 s serial), with the generator's own committed copy. A partial commit that leaves its regeneration unstaged is refused, which is the case a working-tree check would wave through. The tradeoff was measured, not assumed: an overlay of only the changed files is cheaper but wrong whenever the working tree differs from
# the index anywhere a provider reads, which on this shared checkout is the normal state.
#
# UNKNOWN IS A REFUSAL. A missing `node`, a timeout or a generator that cannot run is reported as UNCHECKED and refused with the fix; `shim()`'s fail-open on a git error never sees them. There is no escape hatch of its own: the one override is `COMMIT_POLICY_OK=1`, the operator's, shared by every hook here.

GEN_ENTRY = "scripts/gen/gen-docs.ts"
# Loaded with `node --import` before GEN_ENTRY: it maps a relative `.js` specifier that does not resolve onto the `.ts` source beside it, the spelling packages/shared (NodeNext) requires, so a provider may read a shared source file (the plan-limit table, 2026-12-03). The closure follows such a specifier to its `.ts` file.
GEN_RESOLVE = "scripts/lib/node-ts-resolve.mjs"
GEN_FIX = "npx tsx scripts/gen/gen-docs.ts --write"
_IMPORT_RE = re.compile(r"""(?:from|import)\s*\(?\s*['"](\.[^'"\n]+)['"]""")
_DRIFT_RE = re.compile(r"^DRIFT (\S+)", re.MULTILINE)
SELECT_TIMEOUT = 60
VERIFY_TIMEOUT = 600


class UncheckedError(Exception):
    """The staged change could not be judged: never a pass."""


def _run(args: list[str], cwd: str, env: dict | None = None, timeout: int = 60):
    return subprocess.run(
        args, cwd=cwd, env=env, capture_output=True, text=True, timeout=timeout, check=False
    )


def _index_text(repo: str, rel: str) -> str | None:
    proc = _run(["git", "cat-file", "blob", ":" + rel], repo)
    return proc.stdout if proc.returncode == 0 else None


def generator_closure(repo: str) -> list[str]:
    """`scripts/gen/gen-docs.ts` and its relative imports, transitively, as the COMMIT's index holds them.

    The committed copy, never the working tree's: another session's half-written provider module must not decide, or break, this commit.
    """
    seen: list[str] = []
    queue = [GEN_ENTRY]
    resolve_hook = _index_text(repo, GEN_RESOLVE) is not None
    if resolve_hook:
        queue.append(GEN_RESOLVE)
    while queue:
        rel = queue.pop()
        if rel in seen:
            continue
        text = _index_text(repo, rel)
        if text is None:
            raise UncheckedError("%s is not in the commit's index" % rel)
        seen.append(rel)
        for match in _IMPORT_RE.finditer(text):
            spec_ts = posixpath.normpath(
                posixpath.join(posixpath.dirname(rel), match.group(1).removesuffix(".js") + ".ts")
            )
            if (
                match.group(1).endswith(".js")
                and resolve_hook
                and _index_text(
                    repo, posixpath.normpath(posixpath.join(posixpath.dirname(rel), match.group(1)))
                )
                is None
                and _index_text(repo, spec_ts) is not None
            ):
                # The resolve hook (GEN_RESOLVE) maps this specifier onto its `.ts` source at run time.
                queue.append(spec_ts)
                continue
            if match.group(1).endswith(".js"):
                # Plain node strips types but never maps a `.js` specifier onto a `.ts` file, so this import would die as ERR_MODULE_NOT_FOUND inside the selector. Named here instead.
                raise UncheckedError(
                    "%s imports %s; plain node cannot resolve a .js specifier to the .ts file, spell it %s"
                    % (rel, match.group(1), match.group(1).removesuffix(".js") + ".ts")
                )
            base = posixpath.normpath(posixpath.join(posixpath.dirname(rel), match.group(1)))
            stem = base.removesuffix(".js")
            hit = next(
                (c for c in (base, stem + ".ts", base + ".ts") if _index_text(repo, c) is not None),
                None,
            )
            if hit is None:
                raise UncheckedError(
                    "%s imports %s, and the index holds no such file" % (rel, match.group(1))
                )
            queue.append(hit)
    return sorted(seen)


def _resolve_flags(root: str) -> list[str]:
    """`--import <GEN_RESOLVE>` when the checked-out tree under `root` carries the resolve hook, else nothing (an older committed tree)."""
    path = os.path.join(root, GEN_RESOLVE)
    return ["--import", path] if os.path.exists(path) else []


def _git_path(repo: str, name: str) -> str:
    out = _git(["rev-parse", "--git-path", name])
    return os.path.join(repo, out) if out and not os.path.isabs(out) else out


def _gen_env(repo: str, scratch: str) -> dict:
    """The environment every generator run gets: the commit's index named ABSOLUTE, no test override, a stable compile cache."""
    env = {k: v for k, v in os.environ.items() if k != "GEN_DOCS_OVERRIDE_FILE"}
    index = env.get("GIT_INDEX_FILE") or _git_path(repo, "index")
    env["GIT_INDEX_FILE"] = os.path.join(repo, index) if not os.path.isabs(index) else index
    # Keyed by file path, so it only pays off because the scratch paths below are FIXED per worktree: 0.29 s -> 0.14 s measured for `--affected`.
    env["NODE_COMPILE_CACHE"] = os.path.join(scratch, "node-cache")
    return env


def scratch_for(git_dir: str) -> str:
    """One scratch directory per worktree, at a fixed path, so a killed hook's leftovers are removed by the next run."""
    key = hashlib.sha1(git_dir.encode("utf-8")).hexdigest()[:12]
    return os.path.join(tempfile.gettempdir(), "gen-docs-precommit-%s" % key)


def _hits_table(hits: list[dict]) -> str:
    rows = []
    for hit in hits[:12]:
        why = {"machinery": "the generator itself", "target": "a document carrying a region"}.get(
            hit["why"], ", ".join(hit["providers"])
        )
        rows.append("    %s  (%s)" % (hit["path"], why))
    if len(hits) > 12:
        rows.append("    ... and %d more" % (len(hits) - 12))
    return "\n".join(rows)


def _unchecked(why: str) -> int:
    return _refuse(
        "UNCHECKED: this commit could not be checked against the generated doc regions (%s).\n"
        "An unknown is not a pass. Fix the cause, or run `%s` and commit the result."
        % (why, GEN_FIX)
    )


def lease_commit_refusal() -> int:
    """A commit from a lease tree that holds a gitlink or a path under `agent/`. The index this hook sees is the commit's own, under `git commit -- <paths>` too. A diff that cannot be read in a lease is UNCHECKED and refused; outside a lease this starts no subprocess beyond `_repo`."""
    repo = _repo()
    lease = cp.lease_root(repo)
    if not lease:
        return 0
    changes = cp.diff_changes(repo, "--cached")
    if changes is None:
        return _refuse(
            "UNCHECKED: `git diff --cached` failed in the lease tree %s. An unknown is not a pass."
            % lease
        )
    offenders = cp.lease_commit_offenders(*changes)
    if offenders:
        return _refuse(
            "this commit from the lease tree %s stages what only the lead commits:\n  %s\n"
            "Commit the other paths by pathspec, and name these in the report.\n%s"
            % (lease, "\n  ".join(offenders), cp.LEASE_ADVICE)
        )
    return 0


def _land_refusals() -> int:
    """Both checks a running land asks of a commit in its checkout, timed as the one `land_pick` step: its stopped pick, then its running gates."""
    return land_pick_commit_refusal() or land_gates_commit_refusal()


def pre_commit(_argv: list[str]) -> int:
    """The lease boundary, a running land's stopped pick, a running land's gates, the staged Python's lint, then both generated-file checks, cheapest refusal first: the doc regions, then the registry's artifacts."""
    for name, check in (
        ("lease", lease_commit_refusal),
        ("land_pick", _land_refusals),
        ("lint", python_lint_pre_commit),
        ("doc_regions", gen_docs_pre_commit),
        ("artifacts", artifacts_pre_commit),
    ):
        with _step(name):
            code = check()
        if code != 0:
            return code
    return 0


# ONE CORE OF THE MACHINE-WIDE POOL FOR THE HEAVY PART OF A COMMIT HOOK (PR-TASK 79b7e92e, operator 2026-11-24: load 134 on 24 cores). A gen-docs verify (a full checkout-index of the commit's tree plus a node run) and an enrolled artifact's checker are the only parts of a commit that cost seconds of CPU, and ten lease writers committing at once ran them with nothing asking the pool `core_lease` keeps. The cheap selection that decides whether either runs takes no slot, so a commit that stages no provider input never waits on a busy machine. A pool that cannot be imported (a missing module, a half-edited one that raises SyntaxError, an unreadable file) or opened runs the block unthrottled and says so, `host_slot` itself covering a pool that opens and then fails: this is a throttle, never a verdict. An error of any other kind from the import is a bug and propagates.
CORE_SLOT_LABEL = "commit hook %s"


@contextlib.contextmanager
def _core_slot(what: str):
    """Hold one token of `rediacc_ci.core.host_slots` for the block, yielding the env a child runs under (empty when unthrottled)."""
    try:
        slots = sp.import_from_ci("rediacc_ci.core.host_slots")
    except (ImportError, SyntaxError, OSError) as exc:
        sys.stderr.write(
            "commit-policy hook: rediacc_ci.core.host_slots cannot be imported (%s); %s runs unthrottled\n"
            % (exc, what)
        )
        yield {}
        return
    with slots.host_slot(1, label=CORE_SLOT_LABEL % what) as slot:
        yield slot.env


# GENERATED OUTPUTS BELONG TO LANDING IN A LEASE (agent/plans/PLAN-landing-all.md D2, ruling R5). A lease commit is cherry-picked onto a tip that moved after the lease was cut, so a region or artifact the writer regenerated is stale again when it lands, and `land <id> --all` regenerates it. In a lease tree both generated-file checks below print `landing-owned: <id> (<outputs>) is regenerated by land --all` for what the commit selects, run no verify and no checker, and refuse nothing on staleness; outside a lease nothing changes. A registry that does not parse is still refused: it is hand-written, not generated.
def _lease_tree(repo: str) -> str:
    """The lease tree `repo` sits in, "" outside one. The one seam both generated-file checks ask, so the test's plant can remove the lease branch whole."""
    return cp.lease_root(repo) if repo else ""


# A RUNNING LAND'S OWN CONTINUE IS LANDING-OWNED TOO (PR-TASK 29d3123a, operator ASKED:2026-12-04T04:45Z). A clean pick runs no pre-commit; a pick the land resolved and continues does, in the main checkout, before the land's generate step rebuilds what the pick left stale, so both checks refused the land's own `cherry-pick --continue` (2026-12-04, twice: the gen-docs regions, then the CLI contract i18n). Both must hold, and neither alone admits anything: a `CHERRY_PICK_HEAD` in this tree, and `<git-common-dir>/rediacc-land.lock` naming a pid that is, right now, a `worktree land` run of this checkout by the Stop hook's own reading (`wl_checks.argv_land` for the argv, and this module's own exact-cwd check of `/proc/<pid>/cwd` against the committing checkout). The lock's first word is used only as a decimal pid, never as a path or a command. A missing, unreadable, empty or non-numeric lock, a dead pid, a live pid that is no land (a forged or reused one), a land that is no ancestor of the committing process (a look-alike running beside it), a dry `land <id>`, a land of another checkout, and a Stop-hook module that cannot be imported all answer False, which leaves every refusal below as it was. No environment variable reaches this.
_LOCK_PID = re.compile(r"[1-9][0-9]{0,9}")


def _land_readers():
    """`(wl_review.LAND_LOCK, wl_checks)`, imported with `.claude/hooks/stop` on sys.path for the import only."""
    stop = str(sp.STOP_DIR)
    inserted = sp.on_sys_path(stop)
    try:
        return importlib.import_module("wl_review").LAND_LOCK, importlib.import_module("wl_checks")
    finally:
        if inserted and stop in sys.path:
            sys.path.remove(stop)


def _proc():
    """The process-table seam (`../proc.py`), loaded on first use so a commit that meets no land lock never needs the file beside this one."""
    return sys.modules.get("githook_proc") or _load("githook_proc", HERE.parent / "proc.py")


def _is_ancestor(pid: int) -> bool:
    """True when `pid` is this hook's own process or one of its parents, read through the process-table seam (`proc.ppid`, whose backend is `REDIACC_PROC_BACKEND`). A land's commit runs below the land; a process that merely LOOKS like one (its argv and cwd are the session's to choose) and runs beside the commit is no ancestor of it."""
    here, seen = os.getpid(), set()
    while here > 1 and here not in seen:
        if here == pid:
            return True
        seen.add(here)
        parent = _proc().ppid(here)
        if parent is None:
            return False
        here = parent
    return here == pid


def _live_land(repo: str, common: str) -> tuple[int, str]:
    """`(pid, label)` when `<common>/rediacc-land.lock` names, in its first word, a pid that is right now a `worktree land` run of the checkout `repo` (the argv passes `wl_checks.argv_land`, and the pid's cwd, resolved with `os.path.realpath`, equals `repo` exactly; `wl_checks._same_checkout` is not used); `(0, "")` for no lock, an empty or non-numeric one, a dead pid, a pid that is no land and a land of another checkout. `label` is the lock's second word, the lease or batch the land named. An unreadable lock or /proc entry raises OSError, and a Stop-hook module that cannot load raises ImportError, SyntaxError or AttributeError, for the caller to name."""
    lock_name, checks = _land_readers()
    try:
        words = pathlib.Path(common, lock_name).read_text(encoding="utf-8").split()
    except FileNotFoundError:
        return 0, ""
    if not words or not _LOCK_PID.fullmatch(words[0]):
        return 0, ""
    pid = int(words[0])
    argv = _proc().argv(pid)
    if argv is None:
        return 0, ""
    land_cwd = _proc().cwd(pid)
    same_checkout = land_cwd is not None and os.path.realpath(land_cwd) == os.path.realpath(repo)
    if checks.argv_land(argv) and same_checkout:
        return pid, " ".join(words[1:2])
    return 0, ""


def _land_pick(repo: str) -> bool:
    """True when this commit is the continue of a pick a live `worktree land` of this checkout holds the land lock for."""
    if not repo:
        return False
    pick_head = _git(["rev-parse", "--path-format=absolute", "--git-path", "CHERRY_PICK_HEAD"])
    common = _git(["rev-parse", "--path-format=absolute", "--git-common-dir"])
    if not pick_head or not common or not os.path.isfile(pick_head):
        return False
    try:
        pid, _label = _live_land(repo, common)
        return bool(pid and _is_ancestor(pid))
    except (ImportError, SyntaxError, AttributeError, OSError, ValueError):
        return False


# NO COMMIT ENDS A RUNNING LAND'S STOPPED PICK (worklist #176c559e, PR-TASK 29d3123a, measured 2026-12-05). The land queue cherry-picks leases into the main checkout, and git clears `CHERRY_PICK_HEAD` on ANY successful commit there. Queue entry 103 (lease d778be9d-632) took HEAD's side of `scripts/data/doc-registry.md`, ran gen-docs and staged the resolution; the lead's `git commit -F <msg> -- <paths>` (a9dca4cfa5) landed in the same checkout at 23:49:01 CET, and the queue's next step, `continue 02bbf9cdd32c`, failed 9 s later with "error: no cherry-pick or revert in progress", so the lease did not land (`.git/rediacc-land-queue/103.log`). So a commit is refused while BOTH hold: a pick is in progress in this tree (`CHERRY_PICK_HEAD`, or a `sequencer` directory, under `git rev-parse --git-path`), and the land lock names a live land of this checkout by the same reading `_land_pick` uses (`_live_land`: the pid's argv is the landing tool's, `wl_checks.argv_land`, and its cwd is this checkout). The land's own commits run below it and pass (`_is_ancestor`): its `cherry-pick --continue` and every commit it makes after the picks, which meet no pick in progress anyway. A hand pick with no land holding the lock, a land of another checkout (the landing tree and every lease share this store but not its `CHERRY_PICK_HEAD`), and a lock with no live land pass. A lock that cannot be read, or a Stop-hook reader that cannot load, is named on stderr and passes; an empty or non-numeric lock and a pid whose argv or cwd /proc does not give (gone, or another user's) read as no land and pass silently. `_land_pick` reads the same unknowns as no land, and so does the Stop hook's `wl_checks.land_lock_held` (through `wl_review.land_lock_state`, which names an unusable lock), and this check follows them rather than refuse every commit of the checkout on a reading it cannot make.
LAND_STATUS = "./run.sh worktree land --queue --status"


def _running_queue_entries(common: str) -> str:
    """The land queue's running entries as `entry <n> (<ids>), log <path>`, joined by `; `; "" for none, or a sentence naming why the queue could not be read."""
    try:
        queue = sp.import_from_ci("rediacc_ci.dev.land_queue")
        running = [e for e in queue.fold(common).values() if e.get("state") == "running"]
        return "; ".join(
            "entry %s (%s), log %s"
            % (e.get("n"), " ".join(e.get("ids") or ()), queue.log_path(common, e.get("n")))
            for e in running
        )
    except (ImportError, SyntaxError, AttributeError, OSError, RuntimeError, TypeError) as exc:
        return "the land queue could not be read (%s: %s)" % (type(exc).__name__, exc)


def land_pick_commit_refusal() -> int:
    """A commit outside a running land, made in the checkout where that land's cherry-pick is stopped (the section above)."""
    repo = _repo()
    if not repo:
        return 0
    found = _git(
        [
            "rev-parse",
            "--path-format=absolute",
            "--git-path",
            "CHERRY_PICK_HEAD",
            "--git-path",
            "sequencer",
            "--git-common-dir",
        ]
    ).splitlines()
    if len(found) != 3:
        sys.stderr.write(
            "commit-policy hook: `git rev-parse --git-path` answered %r in %s, so whether a land's pick is stopped here is unknown; the commit is not held for it\n"
            % (found, repo)
        )
        return 0
    pick_head, sequencer, common = found
    stopped = [
        name
        for name, path in (("CHERRY_PICK_HEAD", pick_head), ("sequencer", sequencer))
        if os.path.exists(path)
    ]
    if not stopped:
        return 0
    lock = os.path.join(common, "rediacc-land.lock")
    try:
        pid, label = _live_land(repo, common)
    except (ImportError, SyntaxError, AttributeError, OSError, ValueError) as exc:
        sys.stderr.write(
            "commit-policy hook: a cherry-pick is in progress here (%s) and the land lock %s could not be read (%s: %s), so whether a land holds it is unknown; the commit is not held for it\n"
            % (" and ".join(stopped), lock, type(exc).__name__, exc)
        )
        return 0
    if not pid or _is_ancestor(pid):
        return 0
    queue = _running_queue_entries(common)
    return _refuse(
        "a land holds %s (pid %d%s) and its cherry-pick is stopped in this checkout (%s).\n"
        "A commit here now ends that pick: git clears CHERRY_PICK_HEAD on any successful commit,\n"
        "and the land's own `cherry-pick --continue` then fails with \"no cherry-pick or revert in\n"
        'progress", so the lease does not land.%s\n'
        "Wait until the land finishes (`%s`), then commit."
        % (
            lock,
            pid,
            ", %s" % label if label else "",
            " and ".join(stopped),
            "\nRunning land queue: %s." % queue if queue else "",
            LAND_STATUS,
        )
    )


# NO COMMIT MOVES THE CHECKOUT UNDER A LAND'S RUNNING GATES (worklist #5790580c, 2026-12-21). Three commits in the main checkout landed while a land was between its first pick and its verdict (a direct land, a `land --batch`, a queue batch in `step gates`); each moved HEAD under the gates, and the land read every lease of its batch UNJUDGED and withheld their ticks, after-picks and gc. The land lock is no witness for that window (a queue batch's gates ran with no holder `fuser` could see), so the land writes `<git-common-dir>/rediacc-land-gates.json` from its first pick until its verdict (`worktree_land_run.GATES_MARKER`, removed on every exit path), and a commit is refused while it names a live pid and this checkout (`live`, compared by realpath, so a lease tree, the landing tree and a submodule pass). The land's own commits (generate, shard manifests, review records, gitlink and tick commits) run below that pid and pass (`_is_ancestor`). A marker whose pid is gone, or now belongs to a process that started at another time, is stale: it is named on stderr and refuses nothing. A marker that cannot be read is named and refuses nothing, as `land_pick_commit_refusal` treats an unreadable lock. `COMMIT_POLICY_OK=1` passes before any of this (`main`).
GATES_MARKER = "rediacc-land-gates.json"


def _start_ticks(pid: int) -> int:
    """`<PROCFS_ROOT>/<pid>/stat` field 22 (start time in clock ticks, the root from `REDIACC_GITHOOK_PROCFS`), 0 when procfs cannot say; the format `land_phase.start_ticks` reads."""
    try:
        text = pathlib.Path(PROCFS_ROOT + "/" + str(pid) + "/stat").read_text(
            encoding="utf-8", errors="replace"
        )
        return int(text.rsplit(")", 1)[1].split()[19])
    except (OSError, ValueError, IndexError):
        return 0


def _pid_gone(pid: int, start: int) -> bool:
    """True when `pid` is shown gone: no such process, or one that started at another time than `start` (when both are known)."""
    if pid <= 1:
        return True
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return True
    except OSError:
        return False
    now = _start_ticks(pid)
    return bool(start and now and now != start)


def land_gates_commit_refusal() -> int:
    """A commit in the checkout a live land is picking into or judging (the section above)."""
    repo = _repo()
    if not repo:
        return 0
    common = _git(["rev-parse", "--path-format=absolute", "--git-common-dir"])
    if not common:
        return 0
    path = os.path.join(common, GATES_MARKER)
    try:
        record = json.loads(pathlib.Path(path).read_text(encoding="utf-8"))
        pid = int(record["pid"])
        start = int(record.get("start") or 0)
        live = str(record.get("live") or "")
    except FileNotFoundError:
        return 0
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
        sys.stderr.write(
            "commit-policy hook: the land gates marker %s could not be read (%s: %s), so whether a land is judging this checkout is unknown; the commit is not held for it\n"
            % (path, type(exc).__name__, exc)
        )
        return 0
    if not live or os.path.realpath(live) != os.path.realpath(repo):
        return 0
    if _pid_gone(pid, start):
        sys.stderr.write(
            "commit-policy hook: stale land gates marker %s (pid %d is gone); ignored. Remove it once no land runs: `rm %s`\n"
            % (path, pid, path)
        )
        return 0
    if _is_ancestor(pid):
        return 0
    label = str(record.get("label") or "")
    log = str(record.get("log") or "")
    return _refuse(
        "a land (pid %d%s, since %s) is between its first pick and its verdict in this checkout\n"
        "(%s). A commit here now moves HEAD under its running gates, and the land then reads\n"
        "every lease of the batch UNJUDGED and withholds its ticks, after-picks and gc.\n"
        "%s"
        "Wait until the marker is gone (`%s`, or `while [ -e %s ]; do sleep 30; done`), then commit."
        % (
            pid,
            ", %s" % label if label else "",
            record.get("started_at") or "an unknown time",
            path,
            "Its log: %s\n" % log if log else "",
            LAND_STATUS,
            path,
        )
    )


def _landing_owns(repo: str) -> str:
    """Who regenerates this commit's generated outputs instead of the committer: the lease tree, "land" for a running land's own continue, "" for nobody."""
    return _lease_tree(repo) or ("land" if _land_pick(repo) else "")


def _landing_owned_regions(repo: str, env: dict | None, why: str = "") -> int:
    """The lease note for the gen-docs regions, naming the registry's `doc-regions` outputs; `why` says when the selection itself could not run. Always 0."""
    outputs = ga.outputs_of(repo, env if env is not None else dict(os.environ), ga.DOC_REGIONS_ID)
    sys.stderr.write(ga.landing_owned_line(ga.DOC_REGIONS_ID, outputs or ("the gen-docs regions",)))
    if why:
        sys.stderr.write("  (the regions were not selected: %s)\n" % why)
    return 0


def _left_staged_regions(repo: str) -> list[str]:
    """The gen-docs outputs the checkout's real index stages that a path-limited commit does not carry: git commits `-- <paths>` through a temporary `GIT_INDEX_FILE`, and a staged output outside those paths stays staged afterwards. [] for a plain commit (one index), or when either index cannot be read (the commit is then judged by the other checks alone)."""
    commit_index = os.environ.get("GIT_INDEX_FILE")
    if not commit_index:
        return []
    git_dir = _git(["rev-parse", "--absolute-git-dir"])
    if not git_dir:
        return []
    real = os.path.join(git_dir, "index")
    if os.path.realpath(real) == os.path.realpath(commit_index):
        return []
    outputs = ga.outputs_of(repo, _gen_env(repo, tempfile.gettempdir()), ga.DOC_REGIONS_ID)
    if not outputs:
        return []
    names = {}
    for label, idx in (("real", real), ("commit", commit_index)):
        proc = _run(
            ["git", "diff", "--cached", "--name-only", "-z", "--no-renames"],
            repo,
            dict(os.environ, GIT_INDEX_FILE=idx),
        )
        if proc.returncode != 0:
            return []
        names[label] = {n for n in proc.stdout.split("\0") if n}
    return sorted(
        n
        for n in names["real"] - names["commit"]
        if any(fnmatch.fnmatchcase(n, pat) for pat in outputs)
    )


def gen_docs_pre_commit() -> int:
    started = time.monotonic()
    repo = _repo()
    entry = _index_text(repo, GEN_ENTRY) if repo else None
    if entry is None:
        return 0  # a submodule, or any repository without the generator: nothing here reads it
    if "'--affected'" not in entry:
        # THE COMMITTED GENERATOR PREDATES THIS HOOK: it declares no provider inputs and has no `--affected` mode, so there is nothing to judge by, and running it under plain node fails on its `.js` specifiers (measured 2026-10-06, ERR_MODULE_NOT_FOUND, blocking every commit until this branch existed). Said, never silent.
        sys.stderr.write(
            "gen-docs pre-commit: the committed %s has no --affected mode yet; not checked\n"
            % GEN_ENTRY
        )
        return 0
    lease = _landing_owns(repo)
    if not lease:
        left = _left_staged_regions(repo)
        if left:
            return _refuse(
                "this commit would leave a generated doc output staged that it does not carry.\n\n"
                "  Staged in the checkout's index, absent from this commit:\n%s\n\n"
                "  A staged file stops every land batch (`refused: staged changes`). Either carry it:\n"
                "    git commit -F <msg> -- <your paths> %s\n"
                "  or unstage it: git restore --staged -- %s"
                % (
                    "\n".join("    " + p for p in left),
                    " ".join(left),
                    " ".join(left),
                )
            )
    node = shutil.which("node")
    if node is None:
        why = "`node` is not on PATH; install Node 24 (.devcontainer/toolchain.env pins it) or commit from the devbox"
        return _landing_owned_regions(repo, None, why) if lease else _unchecked(why)
    git_dir = _git(["rev-parse", "--absolute-git-dir"])
    if not git_dir:
        why = "`git rev-parse --absolute-git-dir` answered nothing, so there is no scratch tree to verify in"
        return _landing_owned_regions(repo, None, why) if lease else _unchecked(why)
    scratch = scratch_for(git_dir)
    sel = os.path.join(scratch, "sel")
    tree = os.path.join(scratch, "tree")
    try:
        closure = generator_closure(repo)
        env = _gen_env(repo, scratch)
        shutil.rmtree(sel, ignore_errors=True)
        _run(["git", "checkout-index", "-f", "--prefix=%s/" % sel, "--", *closure], repo, env)
        proc = _run(
            [node, *_resolve_flags(sel), os.path.join(sel, GEN_ENTRY), "--affected"],
            repo,
            env,
            SELECT_TIMEOUT,
        )
        if proc.returncode != 0:
            why = "`gen-docs.ts --affected` exited %d: %s" % (
                proc.returncode,
                proc.stderr.strip()[-600:],
            )
            return _landing_owned_regions(repo, env, why) if lease else _unchecked(why)
        verdict = json.loads(proc.stdout)
        hits = verdict["hits"]
        if not hits:
            if os.environ.get("GEN_DOCS_PRECOMMIT_VERBOSE") == "1":
                sys.stderr.write(
                    "gen-docs pre-commit: %d staged path(s), none read by any of %d providers (%.2fs)\n"
                    % (verdict["staged"], verdict["providers"], time.monotonic() - started)
                )
            return 0
        if lease:
            return _landing_owned_regions(repo, env)
        with _core_slot("gen-docs verify") as cores:
            failed = _gen_docs_verify(node, repo, git_dir, tree, dict(env, **cores), verdict)
        if failed is None:
            sys.stderr.write(
                "gen-docs pre-commit: %d of %d staged path(s) touch a region's inputs; the commit's tree verified clean%s (%.1fs)\n"
                % (
                    len(hits),
                    verdict["staged"],
                    ", provider inputs re-traced" if verdict["machinery"] else "",
                    time.monotonic() - started,
                )
            )
            return 0
        kind, proc = failed
        if kind == "unchecked":
            return _unchecked(proc)
        drifted = _DRIFT_RE.findall(proc.stderr)
        return _refuse(
            "this commit leaves a generated doc region stale.\n\n"
            "  It stages what a gen-docs provider reads:\n%s\n\n"
            "  and gen-docs, run against the commit's own tree, reports:\n%s\n\n"
            "  Fix: regenerate, then commit the regenerated file(s) WITH the input(s):\n"
            "    %s\n"
            "    git commit -F <msg> -- <the same paths> %s\n"
            "  (or `git add -- %s` before a plain commit). If the drift persists after --write, the\n"
            "  working tree holds an unstaged edit to another provider input that this commit leaves\n"
            "  out; `git status` names it."
            % (
                _hits_table(hits),
                "\n".join("    " + line for line in proc.stderr.strip().splitlines()[:12]),
                GEN_FIX,
                " ".join(drifted),
                " ".join(drifted),
            )
        )
    except subprocess.TimeoutExpired as exc:
        why = "`%s` timed out after %ss" % (" ".join(str(a) for a in exc.cmd[:3]), exc.timeout)
        return _landing_owned_regions(repo, None, why) if lease else _unchecked(why)
    except (UncheckedError, OSError, ValueError, KeyError, subprocess.SubprocessError) as exc:
        why = str(exc) or type(exc).__name__
        return _landing_owned_regions(repo, None, why) if lease else _unchecked(why)
    finally:
        shutil.rmtree(tree, ignore_errors=True)


def _gen_docs_verify(node, repo, git_dir, tree, env, verdict):
    """The verify half of `gen_docs_pre_commit`, run under one core slot: None when the commit's tree is clean, ("unchecked", why) when it could not be judged, ("drift", the gen-docs process) when a region drifted."""
    shutil.rmtree(tree, ignore_errors=True)
    out = _run(
        ["git", "-c", "checkout.workers=-1", "checkout-index", "-a", "--prefix=%s/" % tree],
        repo,
        env,
        VERIFY_TIMEOUT,
    )
    if out.returncode != 0:
        return (
            "unchecked",
            "checking out the commit's tree failed: %s" % out.stderr.strip()[-600:],
        )
    tree_env = dict(env, GIT_DIR=git_dir, GIT_WORK_TREE=tree)
    runs: list[list[str]] = [[]] + ([["--check-inputs"]] if verdict["machinery"] else [])
    for extra in runs:
        proc = _run(
            [node, *_resolve_flags(tree), os.path.join(tree, GEN_ENTRY), *extra],
            tree,
            tree_env,
            VERIFY_TIMEOUT,
        )
        if proc.returncode == 0:
            continue
        if extra or not _DRIFT_RE.findall(proc.stderr):
            return (
                "unchecked",
                "`gen-docs.ts %s` exited %d on the commit's tree:\n%s"
                % (
                    " ".join(extra) or "(verify)",
                    proc.returncode,
                    (proc.stderr or proc.stdout).strip()[-1500:],
                ),
            )
        return ("drift", proc)
    return None


# THE REGISTRY'S ARTIFACTS (`artifacts.py` carries the why and the rules). The same shape as the doc-region check above, for every generated file that declares its inputs in `.ci/config/generated-artifacts.json`: no staged input is two git calls and silence; a staged input runs the entry's checker on a checkout of the commit's index, under the entry's budget. The scratch tree is this worktree's fixed directory, so a killed run's leftovers are removed by the next one, and it holds only LINKS to the working tree's build products, which `shutil.rmtree` unlinks and never follows.


def _artifacts_selected(repo: str, env: dict) -> bool:
    """Whether `ga.judge` will run a checker, from the same selection it makes. A registry or diff that cannot be read answers True: the judge then raises its own refusal, and holding a slot for that costs nothing."""
    try:
        text = ga.registry_text(repo, env)
        if text is None:
            return False
        artifacts, problems = ga.parse(text)
        if problems:
            return True
        return bool(ga.select(artifacts, ga.changed_paths(repo, env)))
    except (OSError, ValueError, subprocess.SubprocessError):
        return True


def _artifacts_landing_owned(repo: str, env: dict) -> int:
    """The lease half of `artifacts_pre_commit`: the selection `ga.judge` makes, one note per selected artifact, no checker. What cannot be read is refused as in the main checkout."""
    try:
        notes = ga.landing_owned(repo, env)
    except ga.RegistryError as exc:
        return _refuse(
            "UNCHECKED: this commit could not be checked against the generated artifacts.\n%s\n"
            "An unknown is not a pass." % exc
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return _refuse(
            "UNCHECKED: the generated artifacts could not be selected (%s). An unknown is not a pass."
            % (str(exc) or type(exc).__name__)
        )
    for note in notes:
        sys.stderr.write(note)
    return 0


def artifacts_pre_commit() -> int:
    started = time.monotonic()
    repo = _repo()
    if not repo:
        return 0
    git_dir = _git(["rev-parse", "--absolute-git-dir"])
    scratch = scratch_for(git_dir or repo)
    env = _gen_env(repo, scratch)
    if _landing_owns(repo):
        return _artifacts_landing_owned(repo, env)
    try:
        slot: contextlib.AbstractContextManager[dict] = (
            _core_slot("artifact check")
            if _artifacts_selected(repo, env)
            else contextlib.nullcontext({})
        )
        with slot as cores:
            verdicts, staged, enrolled = ga.judge(
                repo, git_dir, dict(env, **cores), os.path.join(scratch, "artifacts-tree")
            )
    except ga.RegistryError as exc:
        return _refuse(
            "UNCHECKED: this commit could not be checked against the generated artifacts.\n%s\n"
            "An unknown is not a pass." % exc
        )
    except subprocess.TimeoutExpired as exc:
        return _refuse(
            "UNCHECKED: `%s` timed out after %ss while the generated artifacts were being checked. An unknown is not a pass."
            % (" ".join(str(a) for a in exc.cmd[:3]), exc.timeout)
        )
    except OSError as exc:
        return _refuse(
            "UNCHECKED: the generated artifacts could not be checked (%s). An unknown is not a pass."
            % (str(exc) or type(exc).__name__)
        )
    for verdict in verdicts:
        if verdict.kind == "stale":
            return _refuse(ga.stale_message(verdict))
        if verdict.kind != "clean":
            return _refuse(ga.unchecked_message(verdict))
        sys.stderr.write(ga.clean_line(verdict, staged))
    if not verdicts and enrolled and os.environ.get("GEN_DOCS_PRECOMMIT_VERBOSE") == "1":
        sys.stderr.write(
            "%s: %d staged path(s), none an input of the %d enrolled artifact(s) (%.2fs)\n"
            % (ga.LABEL, staged, enrolled, time.monotonic() - started)
        )
    return 0


# THE STAGED PYTHON'S LINT. 66f44dddd landed ruff I001 in `.ci/rediacc_ci/core/devbox.py` and I001 plus a format difference in `.ci/rediacc_ci/tests/test_core_devbox.py`, and only `ci:quick`, about 25 minutes later, caught them, twice. `check:ci-python-lint` stays the authority (its pin, its control, every tracked file); this is its commit-time slice: `ruff check` and `ruff format --check`, ONE
# invocation per mode over the staged `.py` paths outside `private/` (the gate's own corpus filter), and nothing at all when none is staged.
#
# THE COMMIT'S BLOBS, NOT THE WORKING TREE. The paths are written out of the commit's index (GIT_INDEX_FILE under `git commit -- <paths>`) by one `checkout-index` into this worktree's fixed scratch directory, so an unstaged edit neither hides a finding nor causes one. Ruff decides first-party imports from what exists on disk (the `src` roots, and the package a file sits in), so the scratch tree
# also holds every ruff config file of the index and an EMPTY placeholder for every other `.py`/`.pyi` (`lint_tree_paths` says why empty is enough). With only the staged files there, an import of an unstaged first-party module sorts as third-party and a clean file is refused, which the fixture's first-party case reproduces.
#
# AN ABSENT RUFF FAILS OPEN, SAID. `RUFF_BIN` (used alone when set, the gate's own first rung), then the repository's and this hook checkout's bootstrap install (`RUFF_REL`), then PATH. None of them is a note on stderr and an allowed commit: the gate still runs before every push. A ruff that runs and errors, or outruns `RUFF_TIMEOUT`, is UNCHECKED and refused, as everywhere in this file.
RUFF_REL = ".ci/cache/toolchain/uv-tools/bin/ruff"
RUFF_CONFIGS = frozenset({"pyproject.toml", "ruff.toml", ".ruff.toml"})
RUFF_TIMEOUT = 120
LINT_LABEL = "python-lint pre-commit"
# Both modes run with `--output-format concise`, whose finding lines start `<path>:<line>:<col>: `; the path is relative to the scratch tree, which is the repository-relative path.
_CONCISE_PATH = re.compile(r"^(.+?):\d+:\d+: ", re.MULTILINE)


def resolve_ruff(repo: str) -> str | None:
    """The ruff binary this hook runs, or None. `RUFF_BIN`, when set, is the only candidate: a test or an operator naming a binary means that binary."""
    explicit = os.environ.get("RUFF_BIN")
    if explicit:
        return explicit if os.access(explicit, os.X_OK) else None
    for candidate in (os.path.join(repo, RUFF_REL), str(CONSOLE_ROOT / RUFF_REL)):
        if os.access(candidate, os.X_OK):
            return candidate
    return shutil.which("ruff")


def _git_z(repo: str, args: list[str]) -> list[str] | None:
    proc = _run(["git", *args], repo)
    if proc.returncode != 0:
        return None
    return [p for p in proc.stdout.split("\0") if p]


def staged_python(repo: str) -> list[str] | None:
    """The `.py` paths the commit adds or changes, outside `private/`; None when git cannot say."""
    return _git_z(
        repo,
        [
            "diff",
            "--cached",
            "--name-only",
            "--diff-filter=ACMR",
            "-z",
            "--",
            "*.py",
            ":!:private/**",
        ],
    )


def lint_tree_paths(index: list[str], staged: list[str]) -> tuple[list[str], list[str], list[str]]:
    """What the scratch tree needs from the index: (blobs to write, empty module placeholders, directories to make).

    The blobs are the staged files and every ruff config file. Every other `.py`/`.pyi` is an EMPTY placeholder, because ruff resolves a dotted import to its full path (`import pkg.mod` is first-party only when `pkg/mod.py` or `pkg/mod/` exists; measured on ruff 0.17.4, where `pkg/__init__.py` alone sorted it as third-party) and reads nothing but existence.
    """
    blobs = set(staged)
    placeholders: set[str] = set()
    dirs: set[str] = set()
    for rel in index:
        if rel.startswith("private/"):
            continue
        if posixpath.basename(rel) in RUFF_CONFIGS:
            blobs.add(rel)
        parent = posixpath.dirname(rel)
        if rel.endswith((".py", ".pyi")):
            placeholders.add(rel)
            while parent and parent not in dirs:
                dirs.add(parent)
                parent = posixpath.dirname(parent)
        elif "/" in rel:
            dirs.add(rel.partition("/")[0])
    return sorted(blobs), sorted(placeholders - blobs), sorted(dirs)


def _quoted(paths: list[str]) -> str:
    return " ".join(shlex.quote(p) for p in paths)


def _lint_refusal(ruff: str, staged: list[str], check, fmt) -> int:
    """The refusal for findings in either mode, with the exact fix commands for the files each mode named."""
    lines = []
    fixes = []
    flagged: set[str] = set()
    for name, proc, fix in (
        ("ruff check", check, "check --fix"),
        ("ruff format --check", fmt, "format"),
    ):
        if proc.returncode != 1:
            continue
        said = (proc.stdout + proc.stderr).strip()
        found = sorted({m.group(1) for m in _CONCISE_PATH.finditer(said)} & set(staged)) or staged
        lines.append("%s:\n%s" % (name, said))
        fixes.append("%s %s -- %s" % (shlex.quote(ruff), fix, _quoted(found)))
        flagged.update(found)
    fixes.append("git add -- %s" % _quoted(sorted(flagged)))
    return _refuse(
        "this commit stages Python that ruff refuses (check:ci-python-lint would fail before the push):\n%s\n"
        "Fix the working tree, stage the result and commit again (the fix rewrites the working-tree copy):\n  %s"
        % ("\n".join(lines), "\n  ".join(fixes))
    )


def python_lint_pre_commit() -> int:
    started = time.monotonic()
    repo = _repo()
    if not repo:
        return 0
    staged = staged_python(repo)
    if staged is None:
        return _refuse(
            "UNCHECKED: `git diff --cached` failed, so the staged Python could not be linted. An unknown is not a pass."
        )
    if not staged:
        return 0
    config = _index_text(repo, "pyproject.toml")
    if config is None or "[tool.ruff" not in config:
        return 0  # a submodule, or any repository without this ruff config: its own CI lints it
    ruff = resolve_ruff(repo)
    if ruff is None:
        sys.stderr.write(
            "%s: ruff not found (RUFF_BIN, %s, PATH); %d staged .py file(s) NOT linted. "
            "`.ci/bootstrap.sh` installs it; check:ci-python-lint still runs before the push.\n"
            % (LINT_LABEL, RUFF_REL, len(staged))
        )
        return 0
    index = _git_z(repo, ["ls-files", "-z"])
    if index is None:
        return _refuse(
            "UNCHECKED: `git ls-files` failed, so the staged Python could not be linted. An unknown is not a pass."
        )
    git_dir = _git(["rev-parse", "--absolute-git-dir"])
    tree = os.path.join(scratch_for(git_dir or repo), "ruff-tree")
    shutil.rmtree(tree, ignore_errors=True)
    try:
        blobs, placeholders, dirs = lint_tree_paths(index, staged)
        os.makedirs(tree)
        for rel in dirs:
            os.makedirs(os.path.join(tree, rel), exist_ok=True)
        for rel in placeholders:
            with open(os.path.join(tree, rel), "wb"):
                pass
        out = subprocess.run(
            ["git", "checkout-index", "-f", "-z", "--stdin", "--prefix=%s/" % tree],
            cwd=repo,
            input="\0".join(blobs),
            capture_output=True,
            text=True,
            timeout=SELECT_TIMEOUT,
            check=False,
        )
        if out.returncode != 0:
            return _refuse(
                "UNCHECKED: `git checkout-index` of the staged Python failed (%s). An unknown is not a pass."
                % (out.stderr.strip() or "exit %d" % out.returncode)
            )
        common = ["--no-cache", "--color", "never", "--output-format", "concise", "--", *staged]
        check = _run([ruff, "check", *common], tree, timeout=RUFF_TIMEOUT)
        fmt = _run([ruff, "format", "--check", *common], tree, timeout=RUFF_TIMEOUT)
    except subprocess.TimeoutExpired as exc:
        return _refuse(
            "UNCHECKED: `%s` timed out after %ss while the staged Python was linted. An unknown is not a pass."
            % (" ".join(str(a) for a in exc.cmd[:3]), exc.timeout)
        )
    except OSError as exc:
        return _refuse(
            "UNCHECKED: the staged Python could not be linted (%s). An unknown is not a pass."
            % (str(exc) or type(exc).__name__)
        )
    finally:
        shutil.rmtree(tree, ignore_errors=True)
    for name, proc in (("ruff check", check), ("ruff format --check", fmt)):
        if proc.returncode not in (0, 1):
            return _refuse(
                "UNCHECKED: `%s` exited %d on the staged Python. An unknown is not a pass.\n%s"
                % (name, proc.returncode, (proc.stderr or proc.stdout).strip()[-2000:])
            )
    if check.returncode == 0 and fmt.returncode == 0:
        sys.stderr.write(
            "%s: %d staged .py file(s) clean under ruff check and ruff format (%.2fs)\n"
            % (LINT_LABEL, len(staged), time.monotonic() - started)
        )
        return 0
    return _lint_refusal(ruff, staged, check, fmt)


# THE BACKUP TRIGGER (box G3 of agent/plans/PLAN-local-first-delivery.md). After a commit, a rewrite (`post-rewrite`: amend, rebase) or a merge, the backup worker (`.ci/rediacc_ci/dev/backup_ref.py sync`) is started DETACHED: its own session (`start_new_session=True`), stdin closed, stdout and stderr appended to `<git-dir>/rediacc-backup/log`, and the hook returns at once. Only in a repository whose `gitlab` push URL is its pin in `BACKUP_PATHS` and whose HEAD is a branch other than `main` (a detached HEAD starts nothing either); a fixture repository, a detached rebase step and `main` start nothing. A lease tree never starts it, because a lease never pushes. A failed sync is retried by the next trigger, since the worker pushes the tip as it is then. The worker's argv is `BACKUP_WORKER`, a seam the tests replace with a sleeper.
BACKUP_WORKER = ("-m", "rediacc_ci.dev.backup_ref", "sync", "--quiet")


def _detach(argv: list[str], **kwargs) -> subprocess.Popen:
    """`subprocess.Popen`, named so a test can record the call without replacing `Popen` under every `subprocess.run`."""
    return subprocess.Popen(argv, **kwargs)


def spawn_backup(tree: str) -> bool:
    """Start the backup worker detached for the repository at `tree`, when it qualifies (above). True when one was started. Never raises: the commit already exists."""
    url = cp.git(["remote", "get-url", "--push", MIRROR_REMOTE], cwd=tree)
    if not url or backup_url_refusal(tree, url):
        return False
    branch = cp.current_branch(tree)
    if not branch or branch == "main":
        return False
    git_dir = cp.git(["rev-parse", "--absolute-git-dir"], cwd=tree)
    if not git_dir:
        return False
    env = {k: v for k, v in os.environ.items() if k not in cp.REPO_ENV}
    inherited = env.get("PYTHONPATH", "")
    code = str(CONSOLE_ROOT / ".ci")
    env["PYTHONPATH"] = "%s:%s" % (code, inherited) if inherited else code
    try:
        state = pathlib.Path(git_dir) / "rediacc-backup"
        state.mkdir(parents=True, exist_ok=True)
        with (state / "log").open("ab") as log:
            _detach(
                [sys.executable, *BACKUP_WORKER],
                cwd=tree,
                env=env,
                stdin=subprocess.DEVNULL,
                stdout=log,
                stderr=log,
                start_new_session=True,
                close_fds=True,
            )
    except OSError as exc:
        sys.stderr.write("commit-policy: backup sync not started in %s: %s\n" % (tree, exc))
        return False
    return True


def post_rewrite_or_merge() -> int:
    """`post-rewrite` and `post-merge`: the backup trigger, outside a lease tree. Refuses nothing."""
    tree = os.getcwd()
    if not cp.lease_root(tree):
        _timed("backup", spawn_backup, tree)
    return 0


def post_commit() -> int:
    """Move the lease pin for the tree the commit landed in, or, outside a lease, start the backup trigger (above). Git runs this hook from the top of that tree. Outside a holder path `lease_root` starts no subprocess. The commit already exists, so a failure here is a warning and the exit stays 0."""
    tree = os.getcwd()
    if not cp.lease_root(tree):
        _timed("backup", spawn_backup, tree)
        return 0
    inherited = os.environ.get("PYTHONPATH", "")
    code = str(CONSOLE_ROOT / ".ci")
    env = {**os.environ, "PYTHONPATH": "%s:%s" % (code, inherited) if inherited else code}
    try:
        with _step("pin"):
            done = _run([sys.executable, "-m", "rediacc_ci.dev.worktree_lease", "pin"], tree, env)
    except (OSError, subprocess.SubprocessError) as exc:
        sys.stderr.write("commit-policy: pin not moved in %s: %s\n" % (tree, exc))
        return 0
    sys.stderr.write(done.stderr)
    if done.returncode != 0:
        sys.stderr.write("commit-policy: pin not moved in %s: exit %d\n" % (tree, done.returncode))
    return 0


# --------------------------------------------------------------------------- the hook ledger ---------------------------------------------------------------------------
#
# EVERY GIT HOOK RUN IS TIMED (2026-12-09: the operator asked whether a commit pays its tests twice, and nothing could say what a commit's hooks cost). The Claude tool-hook chains had a ledger since CR7 (`dispatch.run_chain` appends one row per chain to `.ci/cache/hook-ledger/chains.jsonl`); the git hooks had none. `shim` now appends one row per run of a recorded hook with dispatch's writer (`append_ledger`, one O_APPEND line, spelled here: importing dispatch costs every hook 25 ms), in dispatch's row shape:
#
#     {"chain": "git:<hook>", "refused_by": null, "rc", "ms", "process_ms", "steps": {step: ms}, "tree": "lease"|"landing"|"proof"|"main"|"other", "slow": [], "crashed": [exception name], "timed_out": [], "session": null, "ts"}
#
# `ms` is the hook's own work from `shim`'s first line; `process_ms` is the whole process from its exec (`process_ms()`), which on 2026-12-09 was most of a commit's cost: three recorded hooks did about 40 ms of work together, while a `git commit` in a fixture took 640 to 730 ms with the hooks and under 15 ms without. `refused_by` stays null, so a git hook's refusal never reads as a guard's fire; `steps` holds the timed parts (`_step`): pre-commit's `lease`, `land_pick`, `lint`, `doc_regions` and `artifacts`, commit-msg's `ident` and `pr_freeze`, pre-push's `session_scan`, and the post hooks' `pin` or `backup`. `tree` is the kind the tree's lock reason names (the landing verb and the proof tree lock with `landing` and `proof`, a lease with `lease:<id>`), read with the same `rev-parse` that answers whether the repository is this checkout's own (`hook_place`) and a file read, rather than `commit_policy.tree_role`, which forks six to eight git children (measured 12 to 21 ms) on every hook.
#
# ONLY THIS CHECKOUT'S OWN REPOSITORIES WRITE TO THE LEDGER (`_own_store`), so the hook suites' fixture commits stay out of it. A fixture names its own ledger with the git config key `LEDGER_CONFIG_KEY`; a repository with neither records nothing. `reference-transaction` is not recorded: git runs it two or three times for every ref update of every command, and it acts only in the `prepared` state.
#
# A FAILED WRITE NEVER CHANGES THE HOOK'S EXIT CODE: it is one stderr line, the same contract dispatch's own rows keep.
RECORDED_HOOKS = (
    "pre-commit",
    "commit-msg",
    "post-commit",
    "post-rewrite",
    "post-merge",
    "pre-push",
)
LEDGER_CONFIG_KEY = "rediacc.hookLedger"
# dispatch.LEDGER_REL, spelled here (as wl_hookreport spells it) because importing dispatch pulls hookio and shellscan into every hook: measured 25 ms a hook, three hooks a commit. test_githook_timing.py asserts the two agree and that a row written here reads back as dispatch's writer writes it.
LEDGER_REL = (".ci", "cache", "hook-ledger", "chains.jsonl")
LEASE_LOCK_PREFIX = "lease:"
LOCK_KINDS = ("landing", "proof")
_STEPS: dict[str, float] = {}


@contextlib.contextmanager
def _step(name: str):
    """Add the block's milliseconds to `_STEPS[name]` for this hook's ledger row, however the block ends."""
    started = time.perf_counter()
    try:
        yield
    finally:
        _STEPS[name] = round(_STEPS.get(name, 0.0) + (time.perf_counter() - started) * 1000, 2)


def _timed(name: str, fn, *args):
    """`fn(*args)` under `_step(name)`."""
    with _step(name):
        return fn(*args)


def _exit_code(exc: BaseException) -> int:
    """The exit status the interpreter gives an exception that leaves the hook: SystemExit's own code (0 for None, 1 for a message), 1 for anything else."""
    if not isinstance(exc, SystemExit):
        return 1
    if exc.code is None:
        return 0
    return exc.code if isinstance(exc.code, int) else 1


def _lock_reason(git_dir: str) -> str | None:
    """The lock reason of the linked tree whose git directory is `git_dir`, None when it is not locked."""
    try:
        return pathlib.Path(git_dir, "locked").read_text(encoding="utf-8").strip()
    except FileNotFoundError:
        return None


def _console_store() -> str:
    """The realpath of this checkout's common git directory: `<CONSOLE_ROOT>/.git` when it is a directory (the main checkout), else git's answer; "" when git cannot say."""
    dot = CONSOLE_ROOT / ".git"
    if dot.is_dir():
        return os.path.realpath(dot)
    store = cp.git(
        ["rev-parse", "--path-format=absolute", "--git-common-dir"],
        cwd=str(CONSOLE_ROOT),
        foreign=True,
    )
    return os.path.realpath(store) if store else ""


def hook_place() -> tuple[bool, str]:
    """`(own, kind)` for the repository git runs this hook for, from ONE `rev-parse`: `own` is `_own_store`'s predicate (its common git directory is this checkout's or below it), `kind` the tree kind (the section above; a submodule tree answers its superproject's, one more `rev-parse`). `(False, "")` when git cannot name the repository."""
    out = _git(
        [
            "rev-parse",
            "--path-format=absolute",
            "--git-common-dir",
            "--absolute-git-dir",
            "--show-superproject-working-tree",
        ]
    )
    lines = out.split("\n") if out else []
    if len(lines) < 2:
        return False, ""
    store, common = _console_store(), os.path.realpath(lines[0])
    own = bool(store) and (common == store or common.startswith(store + os.sep))
    if cp.lease_root(os.getcwd()):
        return own, "lease"
    git_dir = lines[1]
    if len(lines) > 2 and lines[2]:
        git_dir = cp.git(["rev-parse", "--absolute-git-dir"], cwd=lines[2], foreign=True) or ""
        if not git_dir:
            return own, ""
    reason = _lock_reason(git_dir)
    if reason is None:
        return own, "main" if os.path.basename(os.path.dirname(git_dir)) != "worktrees" else "other"
    if reason.startswith(LEASE_LOCK_PREFIX):
        return own, "lease"
    return own, reason if reason in LOCK_KINDS else "other"


# THE PROCFS SEAM (scope githook-procfs in .ci/rediacc_ci/quality/hook_cross_os.py): the root is named once, from the environment, and `process_ms` builds both reads from it. macOS has no procfs, so there the reads raise OSError and `process_ms` answers None, which the row records as null; the commit is never refused for it.
PROCFS_ROOT = os.environ.get("REDIACC_GITHOOK_PROCFS", "/proc").rstrip("/")


def process_ms() -> float | None:
    """Milliseconds since the kernel started this hook process: interpreter start-up and the loading of this module and the three beside it, which `ms` (the hook's own work) leaves out. Read from `<PROCFS_ROOT>/self/stat` (start time in clock ticks after boot) and `<PROCFS_ROOT>/uptime`, so the resolution is a clock tick (10 ms); None where either file cannot be read or parsed (a host with no procfs)."""
    try:
        stat = pathlib.Path(PROCFS_ROOT + "/self/stat").read_text(encoding="ascii")
        uptime = float(pathlib.Path(PROCFS_ROOT + "/uptime").read_text(encoding="ascii").split()[0])
        # Field 22 of proc(5), counted after the parenthesized command name, which may hold spaces.
        ticks = int(stat.rsplit(")", 1)[1].split()[19])
        hertz = os.sysconf("SC_CLK_TCK")
    except (OSError, ValueError, IndexError):
        return None
    return round((uptime - ticks / hertz) * 1000, 1)


def append_ledger(path: pathlib.Path, record: dict) -> None:
    """dispatch.append_ledger, spelled here: ONE `os.write` of ONE sorted, compact JSON line on an O_APPEND handle, the parent made on first use. Raises OSError."""
    line = (json.dumps(record, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")
    flags = os.O_WRONLY | os.O_CREAT | os.O_APPEND | getattr(os, "O_BINARY", 0)
    try:
        fd = os.open(str(path), flags, 0o644)
    except FileNotFoundError:
        path.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(str(path), flags, 0o644)
    try:
        os.write(fd, line)
    finally:
        os.close(fd)


def record_hook_run(hook: str, rc: int, started: float, crashed: list[str]) -> bool:
    """Append this hook run's ledger row (the section above). True once written; a failed write or an unreadable place is one stderr line and False, never a different exit code."""
    if hook not in RECORDED_HOOKS:
        return False
    ms = round((time.perf_counter() - started) * 1000, 2)
    try:
        own, kind = hook_place()
        if own:
            path = CONSOLE_ROOT.joinpath(*LEDGER_REL)
        else:
            named = _git(["config", "--get", LEDGER_CONFIG_KEY])
            if not named:
                return False
            path = pathlib.Path(named)
        record = {
            "chain": "git:%s" % hook,
            "refused_by": None,
            "rc": rc,
            "ms": ms,
            "process_ms": process_ms(),
            "steps": dict(_STEPS),
            "tree": kind,
            "slow": [],
            "crashed": list(crashed),
            "timed_out": [],
            "session": None,
            "ts": datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
        append_ledger(path, record)
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        sys.stderr.write(
            "commit-policy: hook ledger row for %s not written (%s: %s); the hook's answer is unchanged\n"
            % (hook, type(exc).__name__, exc)
        )
        return False
    return True


def main(hook: str, argv: list[str]) -> int:
    # Before the override: a pin refuses nothing, and a commit made under the override is as much in need of one.
    if hook == "post-commit":
        return post_commit()
    if hook in ("post-rewrite", "post-merge"):
        return post_rewrite_or_merge()
    if os.environ.get("COMMIT_POLICY_OK", "") == "1":
        return 0
    if hook == "commit-msg":
        return commit_msg(argv)
    # Before the stdin read below: git gives pre-commit no stdin, so reading it would block on a terminal.
    if hook == "pre-commit":
        return pre_commit(argv)
    stdin = sys.stdin.read()
    if hook == "reference-transaction":
        return reference_transaction(argv, stdin)
    if hook == "pre-push":
        return pre_push(argv, stdin)
    return 0


def shim(path: str) -> None:
    """The entry every hook file calls: its own basename names the hook. The run is timed into the hook ledger (`record_hook_run`), a crash included, before the exit."""
    hook = pathlib.Path(path).name
    started = time.perf_counter()
    code = 1
    crashed: list[str] = []
    try:
        code = main(hook, sys.argv[1:])
    except subprocess.SubprocessError as exc:
        sys.stderr.write("commit-policy: hook failed to run git (%s); allowing\n" % exc)
        code = 0
    except BaseException as exc:
        if not isinstance(exc, SystemExit):
            crashed = [type(exc).__name__]
        code = _exit_code(exc)
        raise
    finally:
        record_hook_run(hook, code, started, crashed)
    sys.exit(code)
