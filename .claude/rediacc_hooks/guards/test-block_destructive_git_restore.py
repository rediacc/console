#!/usr/bin/env python3
"""Control harness for block-destructive-git-restore.sh.

BOTH DIRECTIONS, because a one-sided control is satisfiable by a broken hook: one that always blocks passes every positive case, and one that never blocks passes every negative case. Only the pair pins the behaviour.

The negative cases matter more than usual here. This guard sits on `git checkout`, which sessions legitimately use to switch branches all day. A guard that blocks that is one sessions will demand be removed, and then the tree has no guard at all.
"""

import importlib.util
import json
import os
import pathlib
import subprocess
import sys
import tempfile

import _hookpath

from rediacc_hooks.guards import _harness

# THIS HARNESS SITS BESIDE ITS GUARD, which is what .ci/scripts/quality/check-hook-integrity.sh means by a dedicated test file: `test-<stem>.py` next to `<stem>.py` credits the guard with BOTH directions, and it is the only credit these four have because their block direction needs fixture work `test-hooks.sh`'s one-line `check` helper cannot express.
#
# THE GUARD IS A PYTHON MODULE NOW. W5 P7 ported it from a bash original that PLAN-retire-bash-oracles A3 later deleted, once the differential compared the two byte for byte and froze the result as a golden (tests/goldens/<stem>.jsonl). This harness drives the LIVE guard, which is the dispatcher, for the reason the cutover exists at all: a suite that kept driving the retired file would keep passing while the thing that actually runs went unchecked. A REAL
# FOREIGN REPOSITORY, built rather than named. The scope cases below assert that the guard stands down outside this checkout, and `target_root` resolves a path by asking git about it: a path that does not exist is unresolvable, the guard keeps guarding by design, and the case would then pass only while the fixture was missing -- green for the opposite of the reason it claims.
# Measured on the first run of these two cases, which failed against a made-up /tmp path.
# `rediacc_ci.runtmp`, loaded BY FILE rather than through a `sys.path` hop (test_canonical_sys_path_hop.py freezes those): a pid-stamped run directory, removed at exit and swept by the next run when this one was killed before `atexit` could fire, which is how /tmp hit its inode cap on 2026-09-24.
_RUNTMP = importlib.util.spec_from_file_location(
    "runtmp", pathlib.Path(__file__).resolve().parents[3] / ".ci" / "rediacc_ci" / "runtmp.py"
)
if _RUNTMP is None or _RUNTMP.loader is None:
    raise SystemExit(
        "%s: .ci/rediacc_ci/runtmp.py is missing; this suite cannot make its run dir" % __file__
    )
runtmp = importlib.util.module_from_spec(_RUNTMP)
_RUNTMP.loader.exec_module(runtmp)
RUN_TMP = runtmp.run_dir("guard-scope-")
_FOREIGN_DIR = tempfile.mkdtemp(prefix="foreign-", dir=RUN_TMP)
subprocess.run(["git", "init", "-q", _FOREIGN_DIR], check=True, capture_output=True)
pathlib.Path(_FOREIGN_DIR, "a.txt").write_text("hi\n", encoding="utf-8")
pathlib.Path(_FOREIGN_DIR, "sub").mkdir()
# Listed, so the guard's `_submodule_paths`, which reads `.gitmodules` and deliberately visits one directory too many rather than one too few, judges a `foreach` payload from `sub` (review fae7c16a.1).
# git itself visits only a populated gitlink in the index, which this fixture does not build; with one, git runs the payload inside `sub` too, the directory the guard judged it from, and its absolute `-C` gets the same verdict (reviews 88ab93d6.1, de0fadbc.1).
pathlib.Path(_FOREIGN_DIR, ".gitmodules").write_text(
    '[submodule "sub"]\n\tpath = sub\n\turl = ./sub\n', encoding="utf-8"
)
_ROOT = str(pathlib.Path(__file__).resolve().parents[3])
# A link from outside this checkout into it: `git -C <link>/..` is a chdir(2), so it lands in this checkout (the link target's parent), not beside the link.
_LINK = os.path.join(RUN_TMP, "into-checkout")
os.symlink(os.path.join(_ROOT, "packages"), _LINK)
os.symlink(os.path.join(_ROOT, "packages"), os.path.join(_FOREIGN_DIR, "into-checkout"))

# #294a24a0: the index files a `git read-tree` must not write, read from git rather than spelled: this tree's own index (a lease's lives under the common dir's `worktrees/`) and the main checkout's, plus a private index path in the run directory.
_SHARED_INDEX = subprocess.run(
    ["git", "-C", _ROOT, "rev-parse", "--path-format=absolute", "--git-path", "index"],
    check=True,
    capture_output=True,
    text=True,
).stdout.strip()
_MAIN_INDEX = os.path.join(
    subprocess.run(
        ["git", "-C", _ROOT, "rev-parse", "--path-format=absolute", "--git-common-dir"],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip(),
    "index",
)
_PRIVATE_INDEX = os.path.join(RUN_TMP, "private.idx")

DISPATCH = str(pathlib.Path(__file__).resolve().parents[1] / "dispatch.py")
GUARD_ARGV = [sys.executable, DISPATCH, "block_destructive_git_restore"]

# MUST BLOCK: every one of these discards uncommitted work.
BLOCK = [
    # A SUBMODULE is a different git toplevel and is NOT foreign: private/account is shared and frozen, so a discard there is exactly what this guard refuses. Pinned because the scope fix above allowed it until the predicate was narrowed from "different toplevel" to "outside the project tree".
    "git -C private/account restore .",
    "git checkout -- packages/www/src/i18n/translations/.translation-hashes.json",  # the real 2026-08-14 command
    "git checkout --",
    "git checkout .",
    "git checkout -- .",
    "git checkout HEAD -- src/file.ts",
    "git restore src/file.ts",
    "git restore --staged --worktree .",
    "git -C private/renet restore pkg/chunkstore/session.go",
    "git stash",
    "git stash push -m wip",
    "git stash pop",
    "git stash drop",
    "git stash clear",
    # #7f75a48e (2026-12-08): a lease writer's `git stash` landed as stash@{0} in the shared refs/stash although the writer read a refusal. The text patterns knew only a bare `git stash` followed by an end or `;&|`, and the five verbs after it, so every option of the implied push answered rc 0: the measured audit below, each row seen rc 0 before the walked stash check.
    "git stash -u",
    "git stash --include-untracked",
    "git stash -a",
    "git stash --all",
    "git stash -k",
    "git stash --keep-index",
    "git stash -m wip",
    "git stash --message wip",
    "git stash -p",
    "git stash -q",
    "git stash --staged",
    "git stash -- file.txt",
    "git stash push -u",
    "git stash save wip",
    "git stash 2>&1",
    "git stash >/dev/null",
    "git stash push --include-untracked -m 'wip: x'",
    "(git stash)",
    "$(git stash)",
    "git 'stash'",
    'git "stash"',
    "/usr/bin/git stash",
    "git -C . stash -u",
    "git -c x.y=z stash -u",
    "true && git stash -u",
    "git -C .claude/worktrees/no-such-lease stash -u",
    # Review fc4d7e93.1: `store` moves `refs/stash`, so the commit it records becomes stash@{0} of the list every linked tree shares. Seen rc 0 before the fix; `list`, `show` and `create` below stay allowed.
    "git stash store 0123abc",
    "git stash store -m wip 0123abc",
    "git -C . stash store 0123abc",
    "git clean -fd",
    "git clean -fdx packages/",
    "cd no-such-subdir && git checkout -- foo.txt",  # after a ;/&& chain
    "echo hi; git restore src/",  # command position after ;
    # #18c7e53c (operator ruling 2026-10-09: /branch-rebase is AI-invocable, and a guard covers what its prose forbids). Every one of these answered rc 0 through the live pre-bash chain in the audit that opened the item.
    "git checkout -f",
    "git checkout -f main",
    "git -C private/renet checkout --force HEAD",
    "git checkout HEAD packages/cli/x.ts",  # a tree-ish and a path, no `--`
    "git checkout origin/main packages/cli/x.ts",
    # A lone operand that resolves as no ref is a PATHSPEC to git. Until #18c7e53c this name sat in ALLOW as "branch switching", which it is only in a checkout that has the branch; here it has none, so git would read it as a path.
    "git checkout backup-storage",
    "git switch -f main",
    "git switch --discard-changes main",
    "git checkout --ours private/renet",
    "git checkout --theirs private/renet",
    "git reset --hard",
    "git reset --hard origin/main",
    "git -C private/renet reset --hard origin/main",
    "git reset --merge",
    "git reset --keep HEAD",
    "git rebase --autostash origin/main",
    "git -c rebase.autoStash=true rebase origin/main",
    "git -c rebase.autostash=true pull --rebase",
    "git pull --rebase --autostash",
    "git merge --autostash origin/main",
    "git config rebase.autoStash true",
    "git config --global rebase.autoStash true",
    "git -C private/renet pull --rebase --autostash",
    # #a234b06e, the second widening: each lost a modified or staged file in a measured scratch fixture (the guard's docstring has the table).
    "git rm -f packages/cli/x.ts",
    "git -C private/renet rm -rf pkg",
    "git rm --cached -r .",
    "git rm --cached '*.ts'",
    "git read-tree --reset -u HEAD",
    "git read-tree -m -u HEAD",
    "git read-tree --empty",
    # #294a24a0's refusal half: a private index is admitted only when it is resolvable and no git directory's own file, and `-u` still writes the shared work tree.
    "GIT_INDEX_FILE=%s git read-tree HEAD" % _SHARED_INDEX,
    "GIT_INDEX_FILE=%s git read-tree HEAD" % _MAIN_INDEX,
    "git read-tree --index-output=%s HEAD" % _SHARED_INDEX,
    "git read-tree --index-output=%s HEAD" % _MAIN_INDEX,
    "GIT_INDEX_FILE=$UNSET_INDEX_VAR git read-tree HEAD",
    "GIT_INDEX_FILE= git read-tree HEAD",
    "GIT_INDEX_FILE=%s git read-tree -u -m HEAD" % _PRIVATE_INDEX,
    "GIT_INDEX_FILE=%s git read-tree --index-output=%s HEAD" % (_PRIVATE_INDEX, _SHARED_INDEX),
    "git checkout-index -f -a",
    "git mv -f a.txt b.txt",
    "git submodule update --init --force",
    "git submodule update -f",
    "git submodule deinit -f private/renet",
    "git submodule--helper update --force",
    "git submodule foreach git clean -fd",
    "git submodule foreach 'git stash; git status'",
    "git submodule foreach --recursive git reset --hard",
    "git -C private/renet submodule foreach git checkout -- .",
    "cd private/renet && git submodule foreach git rm -f x",
    # A wide write in a foreach payload reaches this checkout from a foreign repository's submodules too.
    "git -C %s submodule foreach git config --global rebase.autoStash true" % _FOREIGN_DIR,
    # Review 9849764b.1: a payload's `-C` is relative to the SUBMODULE it runs in, so `../..` from private/renet is this checkout. It was resolved from the project root instead, landed outside the tree, and the guard stood down.
    "git submodule foreach git -C ../.. reset --hard",
    "git -C private/renet submodule foreach 'git -C ../.. checkout -- .'",
    # Review 72e7ac97.2: GIT_CONFIG_PARAMETERS is parsed per key, so a true value still refuses, in any case and beside other keys.
    "GIT_CONFIG_PARAMETERS=\"'rebase.autostash'='true'\" git rebase origin/main",
    "GIT_CONFIG_PARAMETERS=\"'user.x'='1' 'Merge.AutoStash'='yes'\" git merge origin/main",
    "GIT_CONFIG_PARAMETERS=\"'rebase.autostash'\" git rebase origin/main",
]

# MUST NOT BLOCK: branch work, read-only inspection, and unrelated commands.
ALLOW = [
    # SCOPE, added 2026-09-09: a repo that is not this worktree. The guard's argument is about THIS shared checkout, and a session's throwaway fixture repo is not it. The first cut of this keyed on the event's cwd and could never fire, because the harness resets the shell's directory after every call -- the directory that matters is the one spelled in the command.
    "git -C %s restore ." % _FOREIGN_DIR,
    "git -C %s checkout -- ." % _FOREIGN_DIR,
    "git checkout main",
    "git checkout -b feature/x",
    "git checkout -B backup-storage origin/main",
    # #18c7e53c's allow half: a lone operand that RESOLVES is a switch, and the /branch-rebase steps stay open.
    "git checkout HEAD",
    "git checkout --detach HEAD",
    "git -C private/renet checkout HEAD",
    "git switch main",
    "git reset --soft HEAD~1",
    "git reset --mixed",
    "git reset -- packages/cli/x.ts",
    "git rebase origin/main",
    "git rebase --no-autostash origin/main",
    "git -c rebase.autostash=false rebase origin/main",
    "git config rebase.autoStash false",
    # Review 72e7ac97.2/.3, measured on git 2.53.0 with `git config --type=bool`: a false value, an EMPTY value and an unrelated key that merely contains the word all read as no autostash.
    "GIT_CONFIG_PARAMETERS=\"'rebase.autostash'='false'\" git rebase origin/main",
    "GIT_CONFIG_PARAMETERS=\"'foo.autostash-note'='x'\" git rebase origin/main",
    "GIT_CONFIG_PARAMETERS=\"'rebase.autostash'=''\" git rebase origin/main",
    "git -c rebase.autostash= rebase origin/main",
    "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=rebase.autostash GIT_CONFIG_VALUE_0= git rebase origin/main",
    # The allow half of 9849764b.1: a payload whose `-C` leaves the project tree from the submodule is still foreign.
    "git submodule foreach git -C %s reset --hard" % _FOREIGN_DIR,
    "git rebase --continue",
    "git rebase --abort",
    # #a234b06e's allow half: git refuses each of these over uncommitted work by itself, and /pr-merge runs the submodule update.
    "git rm packages/cli/x.ts",
    "git rm --cached packages/cli/x.ts",
    "git rm -rf -n packages",
    "git read-tree -n --reset -u HEAD",
    # #294a24a0: with GIT_INDEX_FILE (or `--index-output`) naming a private file, the shared index is never read or written; this was refused as "replaces the shared index".
    "GIT_INDEX_FILE=%s git read-tree HEAD" % _PRIVATE_INDEX,
    "env GIT_INDEX_FILE=%s git read-tree HEAD" % _PRIVATE_INDEX,
    'I=%s; GIT_INDEX_FILE="$I" git read-tree HEAD' % _PRIVATE_INDEX,
    "git read-tree --index-output=%s HEAD" % _PRIVATE_INDEX,
    "git checkout-index -a",
    "git checkout-index -f -a --prefix=/tmp/export/",
    "git mv a.txt b.txt",
    "git submodule update --init --recursive",
    "git submodule update --forc",
    "git submodule deinit private/renet",
    "git submodule foreach git status",
    "git submodule foreach 'git fetch origin --prune'",
    "git submodule foreach -- git clean -fd",
    "git -C %s submodule update --force" % _FOREIGN_DIR,
    "git -C %s submodule foreach git clean -fd" % _FOREIGN_DIR,
    # #7f75a48e's allow half: a scratch repository's own stash reaches nothing of this checkout.
    "git -C %s stash -u" % _FOREIGN_DIR,
    "git stash list",
    "git stash show -p",
    "git stash show",
    "git stash list | head",
    "git stash show -p stash@{0}",
    "git -C private/renet stash list",
    "git stash create",  # writes a dangling commit only
    "git clean -n",
    "git clean --dry-run -fd",
    "git status",
    "git diff -- packages/www",
    "git add -- src/file.ts",
    "npm run check:ci-i18n-hashes",
    # Prose mentioning the command must not trip it; hooks scan commands, and a commit message or an echo is not an invocation.
    "echo 'never run git restore in a shared tree'",
]


# REVIEW 30573c81.2: the event's `cwd` is the directory bash runs the command in, so a relative `-C` resolves from it, as `_walked_refusal` already resolved it. Each row is (cwd, command, expected rc). From a submodule, `../..` IS this checkout and is refused (the root-relative reading allowed it); from a directory outside the project, a relative `-C` stays outside and is allowed (the root-relative reading refused `checkout -- .` there), while an absolute `-C` back into this checkout is still refused.
CWD_CASES = [
    (_ROOT + "/private/renet", "git -C ../.. reset --hard", 2),
    (_ROOT + "/private/renet", "git -C ../.. checkout -- .", 2),
    (_FOREIGN_DIR, "git -C sub checkout -- .", 0),
    (_FOREIGN_DIR, "git -C sub reset --hard", 0),
    (_FOREIGN_DIR, "git -C %s reset --hard" % _ROOT, 2),
    # The ambiguous "" from an outside cwd keeps guarding unless every invocation is provably outside: one of two lands here.
    (_FOREIGN_DIR, "git -C sub checkout -- . && git -C %s checkout -- ." % _ROOT, 2),
    # An unexpanded variable names no directory that exists, so the cwd's "" cannot be trusted as foreign.
    (_FOREIGN_DIR, 'cd "$X" && git restore .', 2),
    # A nested payload aimed back at this checkout is refused whichever stand-down the top level reaches (review fae7c16a.1): the ambiguous "" of a foreign cwd, and a top-level target resolved outside.
    (_FOREIGN_DIR, "git submodule foreach 'git -C %s reset --hard'" % _ROOT, 2),
    (_FOREIGN_DIR, "git -C sub submodule foreach 'git -C %s reset --hard'" % _ROOT, 2),
    # WHERE GIT RUNS, read the way git reads its global options (class sweep of the release-guard `-C` fix, 2026-12-02). `commit_policy.scoped_repo` places the run from the walk's `-C` chain (each `-C` a chdir(2), an absolute one restarting it, a `<link>/..` resolved on disk by `_git_target.land`), and `--git-dir`/`--work-tree` in either spelling are a doubt judged as this checkout (`shellscan.git_globals_doubt`).
    (_FOREIGN_DIR, "git -C / -C %s checkout -- ." % _ROOT, 2),
    (_FOREIGN_DIR, "git -C %s -C %s checkout -- ." % (_ROOT, _FOREIGN_DIR), 0),
    (_FOREIGN_DIR, "git --git-dir=%s/.git checkout -- ." % _ROOT, 2),
    (_FOREIGN_DIR, "git --git-dir %s/.git checkout -- ." % _ROOT, 2),
    (_FOREIGN_DIR, "git --work-tree %s checkout -- ." % _ROOT, 2),
    (_FOREIGN_DIR, "git -c a.b=c -C %s checkout -- ." % _ROOT, 2),
    (_FOREIGN_DIR, "git -c a.b=c -C %s checkout -- ." % _FOREIGN_DIR, 0),
    (_FOREIGN_DIR, "git -C %s/.. reset --hard" % _LINK, 2),
    (_FOREIGN_DIR, "git -C %s -C into-checkout/.. reset --hard" % _FOREIGN_DIR, 2),
]


def drive(cmd: str, cwd: str | None = None, project: str | None = None) -> tuple[int, str]:
    """(rc, stderr) of the live guard; `project` stands in for CLAUDE_PROJECT_DIR."""
    event: dict[str, object] = {"tool_input": {"command": cmd}}
    if cwd is not None:
        event["cwd"] = cwd
    payload = json.dumps(event)
    # The lease admission reads the fixture's worklist, which keeps its scratch under TMPDIR; the run directory is removed at exit, so that scratch goes with it.
    env = dict(os.environ, CLAUDE_PROJECT_DIR=project, TMPDIR=RUN_TMP) if project else None
    # check=False is explicit: this harness EXPECTS non-zero exits (a blocked
    # command is the hook working), so raising on them would invert the test.
    proc = _harness.run(
        GUARD_ARGV, input=payload, capture_output=True, text=True, check=False, env=env
    )
    return proc.returncode, proc.stderr


def run(cmd: str, cwd: str | None = None) -> int:
    return drive(cmd, cwd)[0]


# THE LEASE ADMISSION (operator order 2026-11-05). The fixture is `block_lease_boundary`'s own lease world, the reviewed builder of a checkout with one lease tree `w` below its holder, so this harness makes no linked tree of its own. Three trees answer the cases: `w` itself, first HELD by a live process inside it (gc's rule 2, the one holder a fixture can make real) and then idle, so the liveness check is the only thing that differs between the two halves; `agent-plain`, a plain repository in the holder, which is no linked tree; and `nested`, a second checkout inside this one whose own lease belongs to ANOTHER store. Built rather than named, for the reason the foreign repository above is: an admission case against a tree that does not exist would pass for the wrong reason.
_SYSPATH = importlib.util.spec_from_file_location(
    "syspath", pathlib.Path(__file__).resolve().parents[1] / "syspath.py"
)
if _SYSPATH is None or _SYSPATH.loader is None:
    raise SystemExit("%s: .claude/rediacc_hooks/syspath.py is missing" % __file__)
syspath = importlib.util.module_from_spec(_SYSPATH)
_SYSPATH.loader.exec_module(syspath)
syspath.on_sys_path(syspath.CLAUDE_DIR)
lease_boundary = importlib.import_module("rediacc_hooks.guards.block_lease_boundary")


def _git(cwd: str, *argv: str) -> None:
    subprocess.run(
        ["git", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", *argv],
        cwd=cwd,
        check=True,
        capture_output=True,
    )


def _dirty(tree: str) -> None:
    """An untracked `junk.txt` and a staged new `staged.txt`: the leftovers a finished writer leaves."""
    pathlib.Path(tree, "junk.txt").write_text("leftover\n", encoding="utf-8")
    pathlib.Path(tree, "staged.txt").write_text("leftover\n", encoding="utf-8")
    _git(tree, "add", "staged.txt")


def _lease_fixture() -> tuple[str, str, str, str]:
    """(the fixture checkout, its lease `w`, a plain repository in its holder, a lease of a nested checkout's store)."""
    main = os.path.join(os.path.realpath(RUN_TMP), "lease-main")
    tree = str(lease_boundary._lease_world(pathlib.Path(main)))
    pathlib.Path(main, "junk.txt").write_text("main's own\n", encoding="utf-8")
    records = pathlib.Path(main, ".git", "rediacc-worktrees")
    records.mkdir(parents=True)
    record = {"id": "w", "path": tree, "owner": "cli", "created_at": "2026-01-01T00:00:00Z"}
    (records / "w.json").write_text(json.dumps(record), encoding="utf-8")
    plain = os.path.join(os.path.dirname(tree), "agent-plain")
    os.makedirs(plain)
    _git(plain, "init", "-q")
    nested = str(lease_boundary._lease_world(pathlib.Path(main, "nested")))
    for each in (tree, plain, nested):
        _dirty(each)
    return main, tree, plain, nested


def lease_failures() -> tuple[list[str], int]:
    """Both directions of the lease admission. The held half is the liveness control: with the liveness check removed it is admitted and turns red."""
    main, tree, plain, nested = _lease_fixture()
    # (command, expected rc, a substring stderr must hold, a substring it must not hold)
    held_cases = [
        ("git -C %s clean -f -- junk.txt" % tree, 2, "process(es) work inside it", "ADMITTED"),
        ("git -C %s rm -f -q -- staged.txt" % tree, 2, "rule 2", "ADMITTED"),
    ]
    idle_cases = [
        ("git -C %s clean -f -- junk.txt" % tree, 0, "ADMITTED IN A LEASE TREE", "BLOCKED"),
        ("git -C %s clean -f -- junk.txt" % tree, 0, "?? junk.txt", ""),
        ("git -C %s rm -f -q -- staged.txt" % tree, 0, "A  staged.txt", "BLOCKED"),
        ("cd %s && git reset --hard" % tree, 0, tree, ""),
        ("git -C %s clean -f -- junk.txt" % main, 2, "", "lease"),
        ("git -C %s clean -f -- ../../../junk.txt" % tree, 2, "", "ADMITTED"),
        ("git -C %s clean -f -- junk.txt" % plain, 2, "", "ADMITTED"),
        ("git -C %s clean -f -- junk.txt" % nested, 2, "", "ADMITTED"),
        ("git -C %s stash" % tree, 2, "", "ADMITTED"),
        # #7f75a48e: every tree linked to this checkout shares its `refs/stash`, so a stash typed in a lease, by any spelling, lands in the main checkout's stash list.
        ("git -C %s stash -u" % tree, 2, "", "ADMITTED"),
        ("cd %s && git stash push -m wip" % tree, 2, "", "ADMITTED"),
        ("git -C %s stash list" % tree, 0, "", "BLOCKED"),
        ("git -C %s clean -f && git -C %s clean -f" % (tree, main), 2, "", "ADMITTED"),
        ("GIT_WORK_TREE=%s git -C %s checkout -- ." % (main, tree), 2, "", "ADMITTED"),
        ("git -C %s -c core.worktree=%s clean -fd" % (tree, main), 2, "", "ADMITTED"),
        ("git -C %s clean -fd" % tree, 0, "ADMITTED IN A LEASE TREE", "BLOCKED"),
        ("git -C %s --config-env=core.worktree=X clean -fd" % tree, 2, "", "ADMITTED"),
        # Review 585f5602.1: a moved HOME or XDG_CONFIG_HOME hands git another global configuration.
        ("HOME=%s git -C %s clean -fd" % (RUN_TMP, tree), 2, "", "ADMITTED"),
        ("XDG_CONFIG_HOME=%s git -C %s clean -fd" % (RUN_TMP, tree), 2, "", "ADMITTED"),
        (
            "GIT_CONFIG_PARAMETERS=\"'core.worktree=%s'\" git -C %s clean -fd" % (main, tree),
            2,
            "",
            "ADMITTED",
        ),
        (
            "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.worktree GIT_CONFIG_VALUE_0=%s git -C %s clean -fd"
            % (main, tree),
            2,
            "",
            "ADMITTED",
        ),
    ]
    failures = []

    def judge(cases: list[tuple[str, int, str, str]], half: str) -> None:
        for cmd, want, has, lacks in cases:
            rc, err = drive(cmd, project=main)
            if rc != want or (has and has not in err) or (lacks and lacks in err):
                failures.append(
                    "lease (%s): expected rc %d, got %d: %r\n      %s"
                    % (half, want, rc, cmd, err[:400])
                )

    holder = subprocess.Popen(["sleep", "300"], cwd=tree)
    try:
        judge(held_cases, "held")
    finally:
        holder.kill()
        holder.wait()
    judge(idle_cases, "idle")
    # #7f75a48e: a tree linked to the project but OUTSIDE it (the proof tree's shape) shares the project's `refs/stash`, so a stash there is no foreign repository's business. The second fixture world's linked tree stands in as the project, and its main checkout is that outside sibling; its read-only listing stays open.
    sib_project = str(lease_boundary._lease_world(pathlib.Path(RUN_TMP, "stash-world")))
    sibling = os.path.join(os.path.realpath(RUN_TMP), "stash-world")
    for cmd, want in (
        ("git -C %s stash -u" % sibling, 2),
        ("cd %s && git stash" % sibling, 2),
        ("git -C %s stash list" % sibling, 0),
    ):
        rc, err = drive(cmd, project=sib_project)
        if rc != want:
            failures.append(
                "linked sibling: expected rc %d, got %d: %r\n      %s" % (want, rc, cmd, err[:400])
            )
    # The main checkout's refusal is byte for byte the one this very checkout gets today.
    if (
        drive("git -C %s clean -f -- junk.txt" % main, project=main)[1]
        != drive("git clean -fd", cwd=main, project=main)[1]
    ):
        failures.append("lease: the main checkout's refusal message changed")
    return failures, len(held_cases) + len(idle_cases) + 4


def stash_read_failures() -> tuple[list[str], int]:
    """Review 40d38d18: `_shares_stash` fails closed when either common-dir read is empty; a readable foreign repository is still admitted."""
    guard = importlib.import_module("rediacc_hooks.guards.block_destructive_git_restore")
    real = guard.commit_policy.git
    cmd = "git -C %s stash -u" % _FOREIGN_DIR

    def judge(blank: str | None) -> object:
        def fake(argv, cwd=None, **kw):
            if blank is not None and os.path.realpath(cwd) == os.path.realpath(blank):
                return ""
            return real(argv, cwd=cwd, **kw)

        guard.commit_policy.git = fake
        try:
            return guard._walked_refusal(cmd, _ROOT, _ROOT)
        finally:
            guard.commit_policy.git = real

    failures = []
    for label, blank, refused in (
        ("target read unreadable", _FOREIGN_DIR, True),
        ("checkout read unreadable", _ROOT, True),
        ("both readable, separate repositories", None, False),
    ):
        if bool(judge(blank)) != refused:
            failures.append("stash read (%s): expected refused=%s: %r" % (label, refused, cmd))
    # Review 31634a88.1: real directories, no faked read. A directory with no repository at or above it is admitted (git answers rc 128 and touches no refs/stash), while one whose `.git` points nowhere, a repository whose read fails, stays refused.
    plain = tempfile.mkdtemp(prefix="no-repo-", dir=RUN_TMP)
    broken = tempfile.mkdtemp(prefix="broken-repo-", dir=RUN_TMP)
    pathlib.Path(broken, ".git").write_text(
        "gitdir: %s\n" % os.path.join(RUN_TMP, "missing-gitdir"), encoding="utf-8"
    )
    for label, where, refused in (
        ("no repository at or above the target", plain, False),
        ("target .git names a missing git dir", broken, True),
    ):
        real_cmd = "git -C %s stash -u" % where
        if bool(guard._walked_refusal(real_cmd, _ROOT, _ROOT)) != refused:
            failures.append("stash read (%s): expected refused=%s: %r" % (label, refused, real_cmd))
    return failures, 5


def main() -> int:
    # Both directions in one pass: a command that must be BLOCKED (exit 2) and one that must be ALLOWED (exit 0). Keeping them as comprehensions rather than append-loops is what ruff's PERF401 asks for, and it keeps the two halves of the control visibly symmetric.
    failures = [f"MUST BLOCK but did not: {cmd!r}" for cmd in BLOCK if run(cmd) != 2]
    failures += [f"MUST ALLOW but blocked: {cmd!r}" for cmd in ALLOW if run(cmd) != 0]
    failures += [
        f"from cwd {cwd}: expected rc {want}: {cmd!r}"
        for cwd, cmd, want in CWD_CASES
        if run(cmd, cwd) != want
    ]
    lease_fail, lease_count = lease_failures()
    failures += lease_fail
    stash_fail, stash_count = stash_read_failures()
    failures += stash_fail
    lease_count += stash_count

    if failures:
        print(f"✗ block-destructive-git-restore: {len(failures)} control failure(s)")
        for f in failures:
            print(f"    {f}")
        return 1

    print(
        f"✓ block-destructive-git-restore: {len(BLOCK)} blocked, {len(ALLOW)} allowed, "
        f"{len(CWD_CASES)} judged from another cwd, {lease_count} lease-admission cases "
        f"(both directions pinned)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
