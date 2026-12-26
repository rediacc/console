"""Every spelling gh and git accept for a flag gets the verdict its long form gets (#8ed364fe, the class sweep after 28801da09).

Measured 2026-10-07 through `dispatch.py` in a scratch repository whose origin is rediacc/console, before the fix. Each guard below read a flag by regex over the quote-stripped command text, so only the spellings the regex named were seen:

  block_nondraft_pr_create  `-R=rediacc/renet -t x` rc=2 (read as console) against `--repo=rediacc/renet` rc=0; `-R=rediacc/renet --draft` rc=0 against the long form's rc=2; `-dt x` rc=2 against `-d -t x` rc=0; `-t --draft` (a PR titled "--draft") rc=0; `--repo github.com/rediacc/console` rc=0 (read as a foreign repo); `-XPOST` and `--method=POST` past the REST ban.
  block_admin_merge         `-R=someone/other` rc=2 (merge judged against rediacc/console); `--repo rediacc/renet 66` asked gh about PR "rediacc/renet"; `-XPUT` past the REST ban.
  block_premature_ready     `-R=rediacc/renet` rc=2 (flip judged as console); `--repo rediacc/console 42` asked about PR "rediacc/console".
  block_second_open_pr      `-R=rediacc/renet` listed console's open PRs, not renet's.
  block_merge_with_unpushed `-R rediacc/renet` rc=2 against `--repo rediacc/renet` rc=0; `gh pr view 1 --repo rediacc/renet && gh pr merge 42` rc=0 (a sibling's flag).
  block_raw_pr_body_edit    `-R=rediacc/renet --body prose` rc=2 against rc=0; `-XPATCH`, `--method=PATCH`, `-Fbody=@f`, `--field=body=@f`, `-fbody=x` past the PATCH arm.
  block_commit_meta         `git commit -F<file>`, `-qF <file>`, `git tag -F<file>`, `gh pr create -F<file>`/`-dF <file>`, `gh api -Fbody=@<file>` never read the file.

The cure is one reader, `shellscan.gh_args`, which parses a walked gh argv the way pflag does. Every case states the long-form verdict first (the control that proves the guard fires at all), then asks the same of each other spelling.
"""

from __future__ import annotations

import importlib.util
import json
import os
import pathlib
import subprocess
import time

import pytest

from rediacc_hooks import commit_policy, dispatch, shellscan
from rediacc_hooks.tests import hookcases
from rediacc_hooks.wellknown import GH_ORIGIN, GH_REPO, RENET_REPO


def _days_ago(days: int) -> str:
    """The local MMDD of `days` ago, the form block_stale_pr_branch_date reads."""
    return time.strftime("%m%d", time.localtime(time.time() - days * 86400))


# A stale day is computed from today, never a literal that is some year's today: 150 and 200 days back differ from today and from each other, and from a run that crosses midnight.
STALE_DAY = _days_ago(150)
STALE_OTHER_DAY = _days_ago(200)
STALE_BRANCH = STALE_DAY + "-1"

FOOTER = "\U0001f916 " + "Generated " + "with [Claude Code](u)"

# gh, stubbed: every call is logged, `pr list` answers one open PR for renet and none elsewhere, everything else answers nothing (so a merge or a ready flip a guard judges is refused as unresolvable, and the log says which repo and PR it asked about).
GH_STUB = """#!/bin/sh
echo "$*" >> "$GH_LOG"
case "$*" in
  "pr list --repo %s "*) echo '[{"number":7,"title":"t","headRefName":"%s","isDraft":false}]';;
  "pr list "*) echo '[]';;
esac
exit 0
""" % (RENET_REPO, STALE_BRANCH)


def _git(cwd, *args):
    env = dict(
        os.environ,
        GIT_AUTHOR_NAME="Fixture",
        GIT_AUTHOR_EMAIL="fixture@example.invalid",
        GIT_COMMITTER_NAME="Fixture",
        GIT_COMMITTER_EMAIL="fixture@example.invalid",
        GIT_CONFIG_GLOBAL="/dev/null",
        GIT_CONFIG_SYSTEM="/dev/null",
    )
    return subprocess.run(
        ["git", *args], cwd=str(cwd), check=True, capture_output=True, text=True, env=env
    ).stdout.strip()


@pytest.fixture
def world(tmp_path, monkeypatch):
    """A console-looking checkout on the stale branch, one commit ahead of its origin, with `gh` stubbed on PATH."""
    root = tmp_path / "repo"
    root.mkdir()
    _git(root, "init", "-q", f"--initial-branch={STALE_BRANCH}")
    _git(root, "remote", "add", "origin", "%s/%s.git" % (GH_ORIGIN, GH_REPO))
    _git(root, "commit", "-q", "--allow-empty", "-m", "a")
    _git(root, "update-ref", f"refs/remotes/origin/{STALE_BRANCH}", "HEAD")
    _git(root, "commit", "-q", "--allow-empty", "-m", "b")
    (root / "foot.md").write_text("prose\n\n%s\n" % FOOTER, encoding="utf-8")
    (root / "prose.md").write_text("prose only\n", encoding="utf-8")
    # block_raw_pr_body_edit names the blockless (submodule) repos from this file.
    (root / ".gitmodules").write_text(
        '[submodule "private/renet"]\n\tpath = private/renet\n\turl = %s/%s.git\n'
        % (GH_ORIGIN, RENET_REPO),
        encoding="utf-8",
    )
    bindir = tmp_path / "bin"
    bindir.mkdir()
    stub = bindir / "gh"
    stub.write_text(GH_STUB, encoding="utf-8")
    stub.chmod(0o755)
    log = tmp_path / "gh.log"
    # `prepend` keeps the inherited PATH without this module reading it by name.
    monkeypatch.setenv("PATH", str(bindir), prepend=os.pathsep)
    monkeypatch.setenv("GH_LOG", str(log))
    return root, log


def judge(world, stem, command, session=None, cwd=None):
    """(rc, the gh calls the guard made) for `command`, payload cwd (`cwd`, else the fixture) and project dir at the fixture.

    `session` is the hook process's own environment on top of the fixture's: the runner's `GH_REPO` is dropped first, so an operator who exports one does not change which repo every case below names (#9de9a8e9).
    """
    root, log = world
    log.write_text("", encoding="utf-8")
    payload = json.dumps(
        {"tool_name": "Bash", "tool_input": {"command": command}, "cwd": str(cwd or root)}
    )
    env = {k: v for k, v in os.environ.items() if k != "GH_REPO"}
    env.update(session or {}, CLAUDE_PROJECT_DIR=str(root))
    rc, _out, _err = dispatch.run_one(stem, payload, cwd=str(root), env=env)
    return rc, log.read_text(encoding="utf-8").splitlines()


# (stem, control command, its rc, [other spellings that must get the same rc]).
SAME_VERDICT = [
    # --- block_nondraft_pr_create: which repo, and is it a draft ---
    (
        "block_nondraft_pr_create",
        "gh pr create --repo %s -t x" % RENET_REPO,
        0,
        [
            "gh pr create -R %s -t x" % RENET_REPO,
            "gh pr create -R=%s -t x" % RENET_REPO,
            "gh pr create -R%s -t x" % RENET_REPO,
            "gh pr create --repo=%s -t x" % RENET_REPO,
            "gh pr create --repo '%s' -t x" % RENET_REPO,
            "gh pr create --repo github.com/%s -t x" % RENET_REPO,
        ],
    ),
    (
        "block_nondraft_pr_create",
        "gh pr create --repo %s -t x" % GH_REPO,
        2,
        [
            "gh pr create -R=%s -t x" % GH_REPO,
            "gh pr create --repo github.com/%s -t x" % GH_REPO,
            "gh pr create --repo %s/%s -t x" % (GH_ORIGIN, GH_REPO),
        ],
    ),
    (
        "block_nondraft_pr_create",
        "gh pr create --repo %s --draft -t x" % RENET_REPO,
        2,
        ["gh pr create -R=%s --draft -t x" % RENET_REPO, "gh pr create -dR %s -t x" % RENET_REPO],
    ),
    (
        "block_nondraft_pr_create",
        "gh pr create --draft --title x",
        0,
        ["gh pr create -d -t x", "gh pr create -dt x", "gh pr create --draft=true -t x"],
    ),
    (
        "block_nondraft_pr_create",
        "gh pr create --title x",
        2,
        ["gh pr create -t --draft", "gh pr create --draft=false -t x", "gh pr create -t -d"],
    ),
    (
        "block_nondraft_pr_create",
        "gh api repos/o/r/pulls -X POST -f title=x -f head=b",
        2,
        [
            "gh api repos/o/r/pulls -XPOST -f title=x -f head=b",
            "gh api repos/o/r/pulls --method=POST -f title=x",
            "gh api repos/o/r/pulls -X=POST -f title=x",
            "gh api repos/o/r/pulls -f title=x -f head=b",
        ],
    ),
    ("block_nondraft_pr_create", "gh pr view 5", 0, ["gh pr create --help"]),
    # --- block_admin_merge: which repo (a foreign one is not policed) ---
    (
        "block_admin_merge",
        "gh pr merge 5 --repo someone/other --rebase",
        0,
        [
            "gh pr merge 5 -R someone/other --rebase",
            "gh pr merge 5 -R=someone/other --rebase",
            "gh pr merge 5 -Rsomeone/other --rebase",
            "gh pr merge 5 -rR someone/other",
        ],
    ),
    (
        "block_admin_merge",
        "gh api repos/o/r/pulls/5/merge -X PUT",
        2,
        ["gh api repos/o/r/pulls/5/merge -XPUT", "gh api repos/o/r/pulls/5/merge --method=PUT"],
    ),
    # --- block_premature_ready: which repo (only console flips are gated) ---
    (
        "block_premature_ready",
        "gh pr ready 42 --repo %s" % RENET_REPO,
        0,
        ["gh pr ready 42 -R=%s" % RENET_REPO, "gh pr ready 42 -R%s" % RENET_REPO],
    ),
    # --- block_second_open_pr: which repo's open PRs are counted (the stub has one on renet) ---
    (
        "block_second_open_pr",
        "gh pr create --repo %s -t x" % RENET_REPO,
        2,
        [
            "gh pr create -R %s -t x" % RENET_REPO,
            "gh pr create -R=%s -t x" % RENET_REPO,
            "gh pr create -R%s -t x" % RENET_REPO,
        ],
    ),
    # --- block_merge_with_unpushed: a merge for another repository strands nothing here ---
    (
        "block_merge_with_unpushed",
        "gh pr merge 42 --repo %s" % RENET_REPO,
        0,
        [
            "gh pr merge 42 -R %s" % RENET_REPO,
            "gh pr merge 42 -R=%s" % RENET_REPO,
            "gh pr merge 42 -R%s" % RENET_REPO,
            "gh pr merge 42 --repo=%s" % RENET_REPO,
        ],
    ),
    (
        "block_merge_with_unpushed",
        "gh pr merge 42",
        2,
        ["gh pr view 1 --repo %s && gh pr merge 42" % RENET_REPO],
    ),
    # --- block_raw_pr_body_edit: a submodule edit carries no block; the sanctioned PATCH is judged in every spelling ---
    (
        "block_raw_pr_body_edit",
        "gh pr edit 113 --repo %s --body 'prose only'" % RENET_REPO,
        0,
        [
            "gh pr edit 113 -R=%s --body 'prose only'" % RENET_REPO,
            "gh pr edit 113 -R%s -b 'prose only'" % RENET_REPO,
        ],
    ),
    (
        "block_raw_pr_body_edit",
        "gh api repos/%s/pulls/5 -X PATCH -F body=@prose.md" % GH_REPO,
        2,
        [
            "gh api repos/%s/pulls/5 -XPATCH -F body=@prose.md" % GH_REPO,
            "gh api repos/%s/pulls/5 --method=PATCH -F body=@prose.md" % GH_REPO,
            "gh api repos/%s/pulls/5 -X PATCH -Fbody=@prose.md" % GH_REPO,
            "gh api repos/%s/pulls/5 -X PATCH --field=body=@prose.md" % GH_REPO,
            "gh api repos/%s/pulls/5 -X PATCH --input=prose.md" % GH_REPO,
        ],
    ),
    (
        "block_raw_pr_body_edit",
        "gh api repos/%s/pulls/5 -X PATCH -f body='prose'" % GH_REPO,
        2,
        [
            "gh api repos/%s/pulls/5 -X PATCH -fbody='prose'" % GH_REPO,
            "gh api repos/%s/pulls/5 -X PATCH --raw-field=body='prose'" % GH_REPO,
        ],
    ),
    # --- block_commit_meta: the attribution footer in a message FILE, in every spelling that names one ---
    (
        "block_commit_meta",
        "git commit --file foot.md -- a",
        2,
        [
            "git commit -F foot.md -- a",
            "git commit -Ffoot.md -- a",
            "git commit -qF foot.md -- a",
            "git commit --file=foot.md -- a",
        ],
    ),
    ("block_commit_meta", "git tag -a v1 --file=foot.md", 2, ["git tag -a v1 -Ffoot.md"]),
    (
        "block_commit_meta",
        "gh pr create --draft -t x --body-file foot.md",
        2,
        [
            "gh pr create --draft -t x -F foot.md",
            "gh pr create --draft -t x -Ffoot.md",
            "gh pr create -dF foot.md -t x",
            "gh pr create --draft -t x --body-file=foot.md",
        ],
    ),
    (
        "block_commit_meta",
        "gh api repos/o/r/pulls/5 -X PATCH -F body=@foot.md",
        2,
        [
            "gh api repos/o/r/pulls/5 -X PATCH -Fbody=@foot.md",
            "gh api repos/o/r/pulls/5 --method=PATCH --field=body=@foot.md",
        ],
    ),
    (
        "block_commit_meta",
        "gh pr create --draft -t x --body-file prose.md",
        0,
        ["gh pr create -dFprose.md -t x"],
    ),
    # --- git commit takes a unique PREFIX of any long option (#d2d5f89d): `--fil` is `--file`, `--no-veri` is `--no-verify` ---
    (
        "block_commit_meta",
        "git commit --file foot.md -- a",
        2,
        [
            "git commit --fil foot.md -- a",
            "git commit --fil=foot.md -- a",
            "git commit -q --fi=x --fil foot.md -- a",
        ],
    ),
    (
        "block_ci_skip_token",
        "git commit --message 'chore: x [skip ci]' -- a",
        2,
        [
            "git commit --mess 'chore: x [skip ci]' -- a",
            "git commit --me='chore: x [skip ci]' -- a",
            "git commit -m 'chore: x' --trai 'skip-checks: true' -- a",
            "git commit -qm 'chore: x [skip ci]' -- a",
        ],
    ),
    (
        "block_ci_skip_token",
        "git commit -m 'chore: x' -- a",
        0,
        ["git commit --mess 'chore: x' -- a"],
    ),
    (
        "block_commit_meta",
        "git commit -m x --author 'A <a@b>' --file foot.md -- a",
        2,
        [
            "git commit -m x --auth 'A <a@b>' --fil foot.md -- a",
            "git commit -U 3 --fil foot.md -- a",
        ],
    ),
    (
        "block_git_hook_bypass",
        "git commit --no-verify -m x -- a",
        2,
        ["git commit --no-veri -m x -- a", "git commit --no-verif -m x -- a"],
    ),
    (
        "block_git_hook_bypass",
        "git commit -m x -- a",
        0,
        ["git commit -n --verify -m x -- a", "git commit -n -m x --no-no-verify -- a"],
    ),
    # --- GH_REPO in the call's environment chooses the repo as --repo does; an explicit --repo/-R wins over it (#d2d5f89d) ---
    (
        "block_nondraft_pr_create",
        "gh pr create --repo %s -t x" % RENET_REPO,
        0,
        [
            "GH_REPO=%s gh pr create -t x" % RENET_REPO,
            "env GH_REPO=%s gh pr create -t x" % RENET_REPO,
            "export GH_REPO=%s; gh pr create -t x" % RENET_REPO,
            "export GH_REPO=%s && sh -c 'gh pr create -t x'" % RENET_REPO,
            "GH_REPO=%s/%s.git gh pr create -t x" % (GH_ORIGIN, RENET_REPO),
        ],
    ),
    (
        "block_nondraft_pr_create",
        "gh pr create --repo %s -t x" % GH_REPO,
        2,
        [
            "GH_REPO=%s gh pr create -R %s -t x" % (RENET_REPO, GH_REPO),
            "GH_REPO=%s gh pr view 1; gh pr create -t x" % RENET_REPO,
            "(export GH_REPO=%s); gh pr create -t x" % RENET_REPO,
            "export GH_REPO=%s; unset GH_REPO; gh pr create -t x" % RENET_REPO,
            "export GH_REPO=%s; env -u GH_REPO gh pr create -t x" % RENET_REPO,
            "GH_REPO= gh pr create -t x",
        ],
    ),
    (
        "block_admin_merge",
        "gh pr merge 5 --repo someone/other --rebase",
        0,
        ["GH_REPO=someone/other gh pr merge 5 --rebase"],
    ),
    (
        "block_premature_ready",
        "gh pr ready 42 --repo %s" % RENET_REPO,
        0,
        ["GH_REPO=%s gh pr ready 42" % RENET_REPO],
    ),
    (
        "block_second_open_pr",
        "gh pr create --repo %s -t x" % RENET_REPO,
        2,
        ["GH_REPO=%s gh pr create -t x" % RENET_REPO],
    ),
    (
        "block_merge_with_unpushed",
        "gh pr merge 42 --repo %s" % RENET_REPO,
        0,
        ["GH_REPO=%s gh pr merge 42" % RENET_REPO, "env GH_REPO=%s gh pr merge 42" % RENET_REPO],
    ),
    (
        "block_merge_with_unpushed",
        "gh pr merge 42",
        2,
        ["GH_REPO=%s gh pr merge 42 -R %s" % (RENET_REPO, GH_REPO)],
    ),
    (
        "block_raw_pr_body_edit",
        "gh pr edit 113 --repo %s --body 'prose only'" % RENET_REPO,
        0,
        [
            "GH_REPO=%s gh pr edit 113 --body 'prose only'" % RENET_REPO,
            "GH_REPO=%s gh api 'repos/{owner}/{repo}/pulls/5' -X PATCH -f body='prose'"
            % RENET_REPO,
        ],
    ),
    # --- block_raw_ci_read (through lib/sanctioned.py): gh api's method and endpoint in every pflag spelling ---
    (
        "block_raw_ci_read",
        "gh api -i -X GET repos/o/r/actions/jobs/104569",
        2,
        [
            "gh api -iX GET repos/o/r/actions/jobs/104569",
            "gh api -X=GET repos/o/r/actions/jobs/104569",
            "gh api -iXGET repos/o/r/actions/jobs/104569",
            "gh api --method=get repos/o/r/actions/jobs/104569",
        ],
    ),
    (
        "block_raw_ci_read",
        "gh api -X PATCH repos/o/r/check-runs/104569 -f status=completed",
        0,
        [
            "gh api -iXPATCH repos/o/r/check-runs/104569 -f status=completed",
            "gh api -X=PATCH repos/o/r/check-runs/104569 -f status=completed",
            "gh api repos/o/r/check-runs/104569 -fstatus=completed",
        ],
    ),
]


def _cases():
    for stem, control, want, others in SAME_VERDICT:
        for other in others:
            yield pytest.param(stem, control, want, other, id="%s: %s" % (stem, other))


@pytest.mark.parametrize(("stem", "control", "want", "other"), list(_cases()))
def test_every_spelling_gets_the_long_form_verdict(world, stem, control, want, other):
    rc, _calls = judge(world, stem, control)
    assert rc == want, (
        "control %r answered rc=%d, not %d: the guard is not judging this shape at all"
        % (control, rc, want)
    )
    rc, calls = judge(world, stem, other)
    assert rc == want, "%r answered rc=%d where %r answers rc=%d (gh calls: %r)" % (
        other,
        rc,
        control,
        want,
        calls,
    )


# The PR a merge or ready flip is judged on is the first OPERAND, wherever the flags sit: `--repo <r> 66` asked gh about PR "<r>".
SAME_GH_CALLS = [
    (
        "block_admin_merge",
        "gh pr merge 66 --repo %s" % RENET_REPO,
        "gh pr merge --repo %s 66" % RENET_REPO,
    ),
    (
        "block_admin_merge",
        "gh pr merge 66 --repo %s" % RENET_REPO,
        "gh pr merge -R=%s 66" % RENET_REPO,
    ),
    (
        "block_premature_ready",
        "gh pr ready 42 --repo %s" % GH_REPO,
        "gh pr ready --repo %s 42" % GH_REPO,
    ),
    (
        "block_premature_ready",
        "gh pr ready 42 --repo %s" % GH_REPO,
        "gh pr ready -R%s 42" % GH_REPO,
    ),
]


@pytest.mark.parametrize(
    ("stem", "control", "other"), SAME_GH_CALLS, ids=[c[2] for c in SAME_GH_CALLS]
)
def test_the_judged_pr_is_the_operand_whatever_the_flag_order(world, stem, control, other):
    rc_c, want = judge(world, stem, control)
    assert want, "control %r made no gh call: the guard never reached the PR lookup" % control
    rc_o, got = judge(world, stem, other)
    assert (rc_o, got) == (rc_c, want)


# `--head` and the `git/refs` POST are read by `commit_policy._gh_creations` through `shellscan.gh_args` (#d2d5f89d): a bundle (`-dH x`) is the head it names, `-H=<live>` names `<live>` and not `=<live>`, and a value-taking flag's value is never read as a flag (`-t --head` titles a PR "--head").
@pytest.mark.parametrize(
    ("control", "want", "other"),
    [
        (
            f"gh pr create --draft --head {STALE_OTHER_DAY}-7",
            2,
            f"gh pr create -dH {STALE_OTHER_DAY}-7",
        ),
        ("gh pr create --draft --head 0229-7", 2, "gh pr create --draft -H0229-7"),
        ("gh pr create --draft --head 0229-7", 2, "gh pr -R %s create --draft -H 0229-7" % GH_REPO),
        (
            f"gh pr create --draft --head={STALE_BRANCH}",
            0,
            f"gh pr create --draft -H={STALE_BRANCH}",
        ),
        ("gh pr create --draft -t x --base main", 0, "gh pr create --draft -t --head --base main"),
        (
            "gh api repos/o/r/git/refs -X POST -f ref=refs/heads/0229-7 -f sha=abc",
            2,
            "gh api repos/o/r/git/refs -XPOST -fref=refs/heads/0229-7 -f sha=abc",
        ),
        (
            "gh api repos/o/r/git/refs -X POST -f ref=refs/heads/0229-7 -f sha=abc",
            2,
            "gh api repos/o/r/git/refs --raw-field=ref=refs/heads/0229-7 -f sha=abc",
        ),
        (
            "gh api repos/o/r/git/refs -X POST -f ref=refs/heads/0229-7 -f sha=abc",
            2,
            "gh api repos/o/r/git/refs -X=POST -F ref=refs/heads/0229-7 -f sha=abc",
        ),
        (
            "gh api repos/o/r/git/refs/heads/0229-7",
            0,
            "gh api repos/o/r/git/refs/heads/0229-7 -H 'X: git/refs' -q .ref",
        ),
        # git's own parse-options: a bundle and a unique prefix create the branch they name (git 2.53.0 did, for each).
        ("git checkout -b 0229-7", 2, "git checkout -qb 0229-7"),
        ("git checkout -b 0229-7", 2, "git checkout --orph 0229-7"),
        ("git switch -c 0229-7", 2, "git switch -qc 0229-7"),
        ("git switch -c 0229-7", 2, "git switch --cr 0229-7"),
        ("git switch -c 0229-7", 2, "git switch --force-c=0229-7"),
        (f"git switch {STALE_BRANCH}", 0, f"git switch -q --no-create {STALE_BRANCH}"),
    ],
)
def test_second_branch_reads_head_in_every_spelling(world, control, want, other):
    rc, _ = judge(world, "block_second_branch", control)
    assert rc == want, "control %r answered rc=%d, not %d" % (control, rc, want)
    rc, _ = judge(world, "block_second_branch", other)
    assert rc == want, "%r answered rc=%d where %r answers rc=%d" % (other, rc, control, want)


# --- the readers themselves (#d2d5f89d), each a long-form control beside the spelling it must equal ---


@pytest.mark.parametrize(
    ("args", "messages", "files", "flags", "problems"),
    [
        (["--file", "f", "--", "a"], [], ["f"], [], ()),
        (["--fil", "f", "--", "a"], [], ["f"], [], ()),
        (["--mess=x", "a"], ["x"], [], [], ()),
        (["-qF", "f"], [], ["f"], ["--quiet", "-q"], ()),
        # An exact spelling beats a longer one it prefixes, as in git.
        (["--allow-empty", "-m", "x"], ["x"], [], ["--allow-empty"], ()),
        # git refuses an ambiguous abbreviation (exit 129); the read goes on and names it.
        (["--fi", "x", "-F", "f"], [], ["f"], [], (("ambiguous", "--fi"),)),
        (["--al", "-m", "x"], ["x"], [], [], (("ambiguous", "--al"),)),
        # The last spelling wins: `-n --verify` runs the hooks, `--verify -n` does not.
        (["-n", "--verify", "-m", "x"], ["x"], [], [], ()),
        (["--verify", "-n", "-m", "x"], ["x"], [], ["--no-verify", "-n"], ()),
        (["--no-veri", "-m", "x"], ["x"], [], ["--no-verify", "-n"], ()),
        (["-a", "--no-all", "-m", "x"], ["x"], [], [], ()),
        (["-a", "--no-a", "-m", "x"], ["x"], [], ["--all", "-a"], (("ambiguous", "--no-a"),)),
        (["-Skey", "-m", "x"], ["x"], [], ["--gpg-sign", "-S"], ()),
        (["-t", "--file", "-m", "x"], ["x"], [], [], ()),
    ],
)
def test_commit_args_read_the_way_git_reads_them(args, messages, files, flags, problems):
    got = commit_policy.parse_commit_args(args)
    assert (got.messages, got.files, got.flags, got.problems) == (
        messages,
        files,
        flags,
        problems,
    )


def _sanctioned():
    path = pathlib.Path(__file__).resolve().parents[2] / "hooks" / "lib" / "sanctioned.py"
    spec = importlib.util.spec_from_file_location("sanctioned_under_test", path)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.mark.parametrize(
    ("argv", "method", "line"),
    [
        (["api", "repos/o/r/actions/jobs/1"], "GET", "api GET repos/o/r/actions/jobs/1"),
        (["api", "repos/o/r/x", "-X", "POST"], "POST", "api POST repos/o/r/x"),
        (["api", "repos/o/r/x", "-f", "a=b"], "POST", "api POST repos/o/r/x"),
        (["api", "repos/o/r/x", "--input", "f"], "POST", "api POST repos/o/r/x"),
        (["api", "-X", "GET", "repos/o/r/x", "-f", "a=b"], "GET", "api GET repos/o/r/x"),
        (["api", "-iXPATCH", "repos/o/r/x"], "PATCH", "api PATCH repos/o/r/x"),
        (["api", "-X=GET", "repos/o/r/x"], "GET", "api GET repos/o/r/x"),
        (["api", "-iX", "GET", "repos/o/r/x"], "GET", "api GET repos/o/r/x"),
        (["api", "--method=patch", "repos/o/r/x"], "PATCH", "api PATCH repos/o/r/x"),
        (["api", "repos/o/r/x", "-fa=b"], "POST", "api POST repos/o/r/x"),
        (["api", "-q", "repos/o/r/y", "repos/o/r/x"], "GET", "api GET repos/o/r/x"),
        (["run", "view", "1"], "", "run view 1"),
    ],
)
def test_sanctioned_reads_gh_api_the_way_gh_does(argv, method, line):
    module = _sanctioned()
    assert module.api_method(argv) == method
    assert module.ci_read_line(argv, method) == line


@pytest.mark.parametrize(
    ("cmd", "repo"),
    [
        ("gh pr view 1", None),
        ("GH_REPO=a/b gh pr view 1", "a/b"),
        ("GH_REPO=a/b gh pr view 1 -R c/d", "c/d"),
        ("env GH_REPO=a/b gh pr view 1", "a/b"),
        ("env -i GH_REPO=a/b gh pr view 1", "a/b"),
        ("export GH_REPO=a/b; env -i gh pr view 1", None),
        ("export GH_REPO=a/b; env -u GH_REPO gh pr view 1", None),
        ("export GH_REPO=a/b; gh pr view 1", "a/b"),
        ("declare -x GH_REPO=a/b; gh pr view 1", "a/b"),
        ("GH_REPO=a/b; gh pr view 1", None),
        ("GH_REPO=a/b; export GH_REPO; gh pr view 1", "a/b"),
        ("export GH_REPO=x/y; GH_REPO=a/b; gh pr view 1", "a/b"),
        ("export GH_REPO=a/b; unset GH_REPO; gh pr view 1", None),
        ("export GH_REPO=a/b; export -n GH_REPO; gh pr view 1", None),
        ("(export GH_REPO=a/b); gh pr view 1", None),
        ("export GH_REPO=a/b | cat; gh pr view 1", None),
        ("x=$(export GH_REPO=a/b); gh pr view 1", None),
        ("export GH_REPO=a/b; (gh pr view 1)", "a/b"),
        ("export GH_REPO=a/b; bash -c 'gh pr view 1'", "a/b"),
        ("GH_REPO=a/b bash -c 'gh pr view 1'", "a/b"),
        ("GH_REPO=a/b; bash -c 'gh pr view 1'", None),
        ("eval 'export GH_REPO=a/b'; gh pr view 1", "a/b"),
        ("GH_REPO=a/b gh pr view 1; gh pr view 1", None),
        ("GH_REPO= gh pr view 1", None),
        ("GH_REPO=%s/A/B.git gh pr view 1" % GH_ORIGIN, "a/b"),
    ],
)
def test_the_walk_records_the_environment_a_gh_call_gets(cmd, repo):
    runs = [r for r in shellscan._analyse(cmd).runs if r.name == "gh"]
    assert runs, "the walk found no gh call in %r" % cmd
    assert shellscan.gh_named_repo(runs[-1]) == repo


# --- the five residues of d0188d058 (#9de9a8e9), each a long-form control beside the spelling it must equal ---

# The machine's LOCAL today, as block_stale_pr_branch_date reads it. It is a token in the rows and is filled when the test RUNS (#0f87655f): a date frozen at collection is yesterday's for a run that crosses midnight.
TODAY = hookcases.TODAY_MARK


# Residue 1. The head a `gh pr create` names is read by `shellscan.gh_args`: `-dH x` names `x`, and `-t --head` titles a PR "--head" and names no head at all. The fixture's checkout and `STALE_OTHER_DAY` are both computed from today, so neither is ever today.
@pytest.mark.parametrize(
    ("control", "want", "other"),
    [
        ("gh pr create --draft --head %s-9" % TODAY, 0, "gh pr create -dH %s-9" % TODAY),
        ("gh pr create --draft --head %s-9" % TODAY, 0, "gh pr create -dH%s-9" % TODAY),
        ("gh pr create --draft --head %s-9" % TODAY, 0, "gh pr -R x/y create -dH %s-9" % TODAY),
        (
            "gh pr create --draft --head %s-9" % TODAY,
            0,
            "B=%s-9; gh pr create -d --head $B" % TODAY,
        ),
        (
            f"gh pr create --draft --head {STALE_OTHER_DAY}-7",
            2,
            f"gh pr create -dH {STALE_OTHER_DAY}-7",
        ),
        (
            f"gh pr create --draft --head {STALE_OTHER_DAY}-7",
            2,
            f"gh pr create -dH={STALE_OTHER_DAY}-7",
        ),
        # `-t` takes `--head` as its value, so the head is the checkout's, and it is stale.
        ("gh pr create --draft -t x --base main", 2, "gh pr create --draft -t --head --base main"),
    ],
)
def test_stale_branch_date_reads_head_in_every_spelling(world, control, want, other):
    control, other = hookcases.today_filled(control), hookcases.today_filled(other)
    rc, _ = judge(world, "block_stale_pr_branch_date", control)
    assert rc == want, "control %r answered rc=%d, not %d" % (control, rc, want)
    rc, _ = judge(world, "block_stale_pr_branch_date", other)
    assert rc == want, "%r answered rc=%d where %r answers rc=%d" % (other, rc, control, want)


# A `gh pr create` reads its checkout where its own `cd` put it (class sweep of 2026-12-02): read from the tool call's cwd alone, `cd ../fresh && gh pr create` judged the stale checkout it left.
def test_stale_branch_date_reads_the_checkout_the_create_runs_in(world):
    today = hookcases.today_filled(TODAY)
    root, _log = world
    fresh = root.parent / "fresh"
    fresh.mkdir()
    _git(fresh, "init", "-q", "--initial-branch=%s-1" % today)
    control = "gh pr create --draft -t x"
    rc, _ = judge(world, "block_stale_pr_branch_date", control)
    assert rc == 2, "control %r from the stale checkout answered rc=%d, not 2" % (control, rc)
    moved = "cd ../fresh && " + control
    rc, _ = judge(world, "block_stale_pr_branch_date", moved)
    assert rc == 0, "%r runs on today's branch and answered rc=%d, not 0" % (moved, rc)


# A `cd ~/fresh` or `cd $HOME/fresh` is placed under the home directory, not joined under the cwd (review 5a0e51d9.1): joined under the stale cwd it named no directory, fell back to the stale checkout and answered rc 2 for a create that runs on today's branch.
@pytest.mark.parametrize("home_word", ["~", "$HOME", "${HOME}"])
def test_stale_branch_date_places_a_home_relative_cd(world, home_word):
    today = hookcases.today_filled(TODAY)
    root, _log = world
    fresh = root.parent / "fresh"
    fresh.mkdir()
    _git(fresh, "init", "-q", "--initial-branch=%s-1" % today)
    session = {"HOME": str(root.parent)}
    moved = "cd %s/fresh && gh pr create --draft -t x" % home_word
    rc, _ = judge(world, "block_stale_pr_branch_date", moved, session=session)
    assert rc == 0, "%r runs on today's branch and answered rc=%d, not 0" % (moved, rc)
    control = "gh pr create --draft -t x"
    rc, _ = judge(world, "block_stale_pr_branch_date", control, session=session)
    assert rc == 2, "control %r from the stale checkout answered rc=%d, not 2" % (control, rc)


# A `cd -` cannot be placed before the command runs (it returns to whatever OLDPWD holds), so the create reads the tool call's cwd (review 663fcdea.2): the stale checkout refuses and today's checkout admits. Without the fallback to the cwd, `cd -` named `<cwd>/-`, which is no directory, no branch was read, and the stale checkout's create was admitted.
def test_stale_branch_date_reads_the_cwd_after_cd_dash(world):
    today = hookcases.today_filled(TODAY)
    root, _log = world
    moved = "cd - && gh pr create --draft -t x"
    rc, _ = judge(world, "block_stale_pr_branch_date", moved)
    assert rc == 2, "%r from the stale checkout answered rc=%d, not 2" % (moved, rc)
    fresh = root.parent / "fresh"
    fresh.mkdir()
    _git(fresh, "init", "-q", "--initial-branch=%s-1" % today)
    rc, _ = judge(world, "block_stale_pr_branch_date", moved, cwd=fresh)
    assert rc == 0, "%r from today's checkout answered rc=%d, not 0" % (moved, rc)


# Residue 2. Whether a git verb skips the hooks is git's own parse: the last of `--no-verify`/`--verify` wins, a unique prefix is the option, `-n` is `--no-verify` on `commit` and `am` and something else on `push`, `merge` and `rebase`, and `cherry-pick` has no such option at all. Every row below was measured on git 2.53.0 in a scratch repository with every hook writing a marker (2026-10-07).
@pytest.mark.parametrize(
    ("control", "want", "other"),
    [
        ("git commit -m x -- a", 0, "git commit --no-verify --no-no-verify -m x -- a"),
        ("git commit -m x -- a", 0, "git commit --no-verify --verify -m x -- a"),
        ("git commit -m x -- a", 0, "git commit -n --verify -m x -- a"),
        ("git commit -m x -- a", 0, "git commit --no-ver -m x -- a"),
        ("git commit --no-verify -m x -- a", 2, "git commit --verify -n -m x -- a"),
        ("git commit --no-verify -m x -- a", 2, "git commit --no-veri -m x -- a"),
        (
            f"git push origin {STALE_BRANCH}",
            0,
            f"git push --no-verify --verify origin {STALE_BRANCH}",
        ),
        (f"git push origin {STALE_BRANCH}", 0, f"git push --no-ver origin {STALE_BRANCH}"),
        (
            f"git push --no-verify origin {STALE_BRANCH}",
            2,
            f"git push --no-veri origin {STALE_BRANCH}",
        ),
        (
            f"git push --no-verify origin {STALE_BRANCH}",
            2,
            f"git push origin {STALE_BRANCH} --no-verify",
        ),
        ("git merge --no-edit side", 0, "git merge --no-verify --verify side"),
        ("git merge --no-edit side", 0, "git merge -n side"),
        ("git merge --no-edit side", 0, "git merge --no-veri side"),
        ("git merge --no-verify side", 2, "git merge side --no-verify"),
        ("git am p.patch", 0, "git am -n --verify p.patch"),
        ("git am --no-verify p.patch", 2, "git am -n p.patch"),
        ("git am --no-verify p.patch", 2, "git am -3n p.patch"),
        ("git am --no-verify p.patch", 2, "git am --no-veri p.patch"),
        ("git rebase main", 0, "git rebase -n main"),
        ("git rebase main", 0, "git rebase --no-verify --verify main"),
        ("git rebase --no-verify main", 2, "git rebase --no-veri main"),
        ("git cherry-pick HEAD", 0, "git cherry-pick --no-verify HEAD"),
    ],
)
def test_hook_bypass_reads_verify_the_way_git_does(world, control, want, other):
    rc, _ = judge(world, "block_git_hook_bypass", control)
    assert rc == want, "control %r answered rc=%d, not %d" % (control, rc, want)
    rc, _ = judge(world, "block_git_hook_bypass", other)
    assert rc == want, "%r answered rc=%d where %r answers rc=%d" % (other, rc, control, want)


# Residue 4. A repository named through a variable: resolved when the same command assigns it, the SAFE verdict of each guard when it cannot be. CONSUMERS is every guard that reads `gh_run_repo`/`gh_named_repo`; `test_every_repo_consumer_is_pinned` keeps it complete.
CONSUMERS = (
    "block_admin_merge",
    "block_merge_with_unpushed",
    "block_nondraft_pr_create",
    "block_premature_ready",
    "block_raw_pr_body_edit",
    "block_second_open_pr",
    "block_unproven_bulk_transform",
)
REPO_VARIABLE = [
    # (stem, control, its rc, the variable spelling resolved by the walk, the unresolvable spelling's rc)
    (
        "block_nondraft_pr_create",
        "gh pr create --repo %s -t x" % RENET_REPO,
        0,
        "R=%s; gh pr create -R $R -t x" % RENET_REPO,
        ("gh pr create -R $R -t x", 2),
    ),
    (
        "block_admin_merge",
        "gh pr merge 5 --repo someone/other --rebase",
        0,
        'R=someone/other; gh pr merge 5 -R "$R" --rebase',
        ("gh pr merge 5 -R $R --rebase", 2),
    ),
    (
        "block_premature_ready",
        "gh pr ready 42 --repo %s" % RENET_REPO,
        0,
        "R=%s; gh pr ready 42 --repo=${R}" % RENET_REPO,
        ("gh pr ready 42 -R $R", 2),
    ),
    (
        "block_second_open_pr",
        "gh pr create --repo %s -t x" % RENET_REPO,
        2,
        "R=%s; GH_REPO=$R gh pr create -t x" % RENET_REPO,
        ("GH_REPO=$R gh pr create -t x", 2),
    ),
    (
        "block_merge_with_unpushed",
        "gh pr merge 42 --repo %s" % RENET_REPO,
        0,
        "R=%s; export GH_REPO=$R; gh pr merge 42" % RENET_REPO,
        ("gh pr merge 42 -R $(cat repo.txt)", 2),
    ),
    (
        "block_raw_pr_body_edit",
        "gh pr edit 113 --repo %s --body 'prose only'" % RENET_REPO,
        0,
        "R=%s; gh pr edit 113 -R $R --body 'prose only'" % RENET_REPO,
        ("gh pr edit 113 -R $R --body 'prose only'", 2),
    ),
    # The fixture holds no renet checkout, so a renet create, named or through a variable, is a project repo it cannot read and is refused. An unresolvable repo is judged on the fixture's own clean range. test_guard_chained_state pins the range each repo selects.
    (
        "block_unproven_bulk_transform",
        "gh pr create --repo %s -t x" % RENET_REPO,
        2,
        "R=%s; gh pr create -R $R -t x" % RENET_REPO,
        ("gh pr create -R $R -t x", 0),
    ),
]


@pytest.mark.parametrize(
    ("stem", "control", "want", "resolved", "unresolved"),
    REPO_VARIABLE,
    ids=[c[0] for c in REPO_VARIABLE],
)
def test_a_repo_in_a_variable_resolves_or_fails_safe(
    world, stem, control, want, resolved, unresolved
):
    rc, _ = judge(world, stem, control)
    assert rc == want, "control %r answered rc=%d, not %d" % (control, rc, want)
    rc, calls = judge(world, stem, resolved)
    assert rc == want, "%r answered rc=%d where %r answers rc=%d (gh calls: %r)" % (
        resolved,
        rc,
        control,
        want,
        calls,
    )
    command, safe = unresolved
    rc, calls = judge(world, stem, command)
    assert rc == safe, "%r names no repo this hook can know and answered rc=%d, not %d (%r)" % (
        command,
        rc,
        safe,
        calls,
    )


def test_every_repo_consumer_is_pinned():
    guards = pathlib.Path(__file__).resolve().parents[1] / "guards"
    reading = sorted(
        p.stem
        for p in guards.glob("*.py")
        if not p.name.startswith("test-")
        and any(
            name in p.read_text(encoding="utf-8") for name in ("gh_run_repo(", "gh_named_repo(")
        )
    )
    assert reading == sorted(CONSUMERS), (
        "the guards reading a gh call's repo changed; pin each new one in REPO_VARIABLE"
    )
    assert sorted(c[0] for c in REPO_VARIABLE) == sorted(CONSUMERS)
    for stem in CONSUMERS:
        text = (guards / ("%s.py" % stem)).read_text(encoding="utf-8")
        assert "UNRESOLVED_REPO" in text, "%s never says what an unresolvable repo means" % stem
        assert 'ev.env("GH_REPO")' in text, "%s ignores the session's own GH_REPO" % stem


# Residue 5. The hook process inherits Claude Code's environment, and so does the Bash tool's shell (the shell adds to it and never removes from it; an `export` in one Bash call does not reach the next). So a `GH_REPO` in the hook's own environment is the one the session's gh calls see, at the lowest precedence.
@pytest.mark.parametrize(
    ("stem", "command", "want"),
    [
        ("block_nondraft_pr_create", "gh pr create -t x", 0),
        ("block_nondraft_pr_create", "gh pr create -t x -R %s" % GH_REPO, 2),
        ("block_nondraft_pr_create", "GH_REPO= gh pr create -t x", 2),
        ("block_nondraft_pr_create", "unset GH_REPO; gh pr create -t x", 2),
        ("block_nondraft_pr_create", "env -i gh pr create -t x", 2),
        ("block_nondraft_pr_create", "export -n GH_REPO; gh pr create -t x", 2),
        ("block_merge_with_unpushed", "gh pr merge 42", 0),
        ("block_premature_ready", "gh pr ready 42", 0),
    ],
)
def test_the_sessions_own_gh_repo_is_the_lowest_precedence(world, stem, command, want):
    rc, calls = judge(world, stem, command, session={"GH_REPO": RENET_REPO})
    assert rc == want, "%r under GH_REPO=%s answered rc=%d, not %d (%r)" % (
        command,
        RENET_REPO,
        rc,
        want,
        calls,
    )


@pytest.mark.parametrize(
    ("cmd", "inherited", "repo"),
    [
        ("R=a/b; gh pr view 1 -R $R", None, "a/b"),
        ('R=a/b; gh pr view 1 -R "$R"', None, "a/b"),
        ("R=a/b; gh pr view 1 -R${R}", None, "a/b"),
        ("R=a/b X=$R; gh pr view 1 -R $X", None, "a/b"),
        ("R=a/b; GH_REPO=$R gh pr view 1", None, "a/b"),
        ("R=a/b; export GH_REPO=$R; gh pr view 1", None, "a/b"),
        ("A=a GH_REPO=$A/b gh pr view 1", None, "a/b"),
        ("gh pr view 1 -R '$R'", None, "$R"),
        ("gh pr view 1 -R $R", None, shellscan.UNRESOLVED_REPO),
        ("R=a/b gh pr view 1 -R $R", None, shellscan.UNRESOLVED_REPO),
        ("export GH_REPO=$R; gh pr view 1", None, shellscan.UNRESOLVED_REPO),
        ("gh pr view 1 -R $(cat r)", None, shellscan.UNRESOLVED_REPO),
        ('R="a/b c"; gh pr view 1 -R $R', None, shellscan.UNRESOLVED_REPO),
        ('R=a/b; unset R; gh pr view 1 -R "$R"', None, None),
        ("gh pr view 1", "x/y", "x/y"),
        ("gh pr view 1 -R a/b", "x/y", "a/b"),
        ("GH_REPO=a/b gh pr view 1", "x/y", "a/b"),
        ("GH_REPO= gh pr view 1", "x/y", None),
        ("env -i gh pr view 1", "x/y", None),
        ("env -u GH_REPO sh -c 'gh pr view 1'", "x/y", None),
        ("unset GH_REPO; gh pr view 1", "x/y", None),
        ("export GH_REPO; gh pr view 1", "x/y", "x/y"),
        ("export -n GH_REPO; gh pr view 1", "x/y", None),
        ("GH_REPO=a/b; gh pr view 1", "x/y", "a/b"),
        ("GH_REPO=a/b; gh pr view 1", None, None),
    ],
)
def test_a_repo_variable_is_read_the_way_bash_expands_it(cmd, inherited, repo):
    runs = [r for r in shellscan._analyse(cmd).runs if r.name == "gh"]
    assert runs, "the walk found no gh call in %r" % cmd
    assert shellscan.gh_named_repo(runs[-1], inherited) == repo


# Every builtin the walk treats as setting a variable runs its arm. The live hook raised `NameError: _DECLARING` for each of these while shellscan was half edited (2026-10-07, #9de9a8e9), and no case here walked one; a walk that raises is a guard that crashes on every command of that shape.
@pytest.mark.parametrize("builtin", sorted(shellscan._DECLARING))
def test_every_declaring_builtin_walks(builtin):
    cmd = "%s GH_REPO=a/b; %s GH_REPO; gh pr view 1" % (builtin, builtin)
    runs = shellscan._analyse(cmd).runs
    assert [r.name for r in runs] == [builtin, builtin, "gh"]
    assert shellscan.gh_named_repo(runs[-1]) in (None, "a/b", shellscan.UNRESOLVED_REPO)


# `commit_policy` reads every git verb it judges through shellscan's parse-options tables (#d5d33bee). Each row was measured on git 2.53.0 in a scratch repository: the long form beside it is the control.
@pytest.mark.parametrize(
    ("control", "want", "other"),
    [
        # git push: `--tags` beside a refspec, and a delete/all/mirror taken back by its negation, each created the remote branch.
        ("git push origin HEAD:0229-7", 2, "git push --tags origin HEAD:0229-7"),
        ("git push origin HEAD:0229-7", 2, "git push -d --no-delete origin HEAD:0229-7"),
        ("git push origin HEAD:0229-7", 2, "git push --all --no-all origin HEAD:0229-7"),
        ("git push origin HEAD:0229-7", 2, "git push --mirror --no-mirror origin HEAD:0229-7"),
        ("git push origin HEAD:0229-7", 2, "git push --push-o ci.skip origin HEAD:0229-7"),
        ("git push --delete origin 0229-7", 0, "git push --del origin 0229-7"),
        ("git push --delete origin 0229-7", 0, "git push -fd origin 0229-7"),
        ("git push --tags origin", 0, "git push --all origin"),
        # git branch: verbose, a list mode taken back, a valued --format/--column and a delete taken back all CREATED the branch.
        ("git branch 0229-7", 2, "git branch -v 0229-7"),
        ("git branch 0229-7", 2, "git branch -vv 0229-7"),
        ("git branch 0229-7", 2, "git branch -l --no-list 0229-7"),
        ("git branch 0229-7", 2, "git branch --format x 0229-7"),
        ("git branch 0229-7", 2, "git branch --column=never 0229-7"),
        ("git branch 0229-7", 2, "git branch -d --no-delete 0229-7"),
        (f"git branch --copy {STALE_BRANCH} 0229-7", 2, f"git branch --cop {STALE_BRANCH} 0229-7"),
        ("git branch --list 0229-7", 0, "git branch -d 0229-7"),
        ("git branch --list 0229-7", 0, "git branch --contains HEAD 0229-7"),
        ("git branch --list 0229-7", 0, "git branch --sh"),
        # A global option that takes a separate value: `--attr-source <tree>` made the tree read as the subcommand.
        ("git branch 0229-7", 2, "git --attr-source HEAD branch 0229-7"),
        # git worktree add: a bundle carries -b.
        ("git worktree add -b 0229-7 ../w", 2, "git worktree add -fb 0229-7 ../w"),
    ],
)
def test_second_branch_reads_git_verbs_the_way_git_does(world, control, want, other):
    rc, _ = judge(world, "block_second_branch", control)
    assert rc == want, "control %r answered rc=%d, not %d" % (control, rc, want)
    rc, _ = judge(world, "block_second_branch", other)
    assert rc == want, "%r answered rc=%d where %r answers rc=%d" % (other, rc, control, want)


# `git --attr-source <tree> commit` commits (git 2.53.0), so every commit guard must see the commit behind it.
def test_a_global_option_with_a_value_does_not_hide_the_verb(world):
    assert judge(world, "block_git_hook_bypass", "git commit --no-verify -m x -- a")[0] == 2
    assert (
        judge(
            world, "block_git_hook_bypass", "git --attr-source HEAD commit --no-verify -m x -- a"
        )[0]
        == 2
    )
    assert commit_policy.git_split(["--attr-source", "HEAD", "commit", "-m", "x"])[1] == "commit"


# The last hand-written git readers in `.claude` (#e8be3092), each row measured on git 2.53.0: `-uf` and `-qf` forced the remote branch, and `--force-with` is `--force-with-lease` by unique prefix, which forced a branch the lease form is never admitted for.
@pytest.mark.parametrize(
    ("control", "want", "other"),
    [
        (f"git push --force origin {STALE_BRANCH}", 2, f"git push -uf origin {STALE_BRANCH}"),
        (f"git push --force origin {STALE_BRANCH}", 2, f"git push -qf origin {STALE_BRANCH}"),
        (
            f"git push --force origin {STALE_BRANCH}",
            2,
            f"git push --forc=x origin {STALE_BRANCH} --force",
        ),
        ("git push --force-with-lease origin main", 2, "git push --force-with origin main"),
        ("git push --force-with-lease origin main", 2, "git push --force-with=main origin main"),
        ("git push --mirror origin", 2, "git push --mirr origin"),
        (f"git push -u origin {STALE_BRANCH}", 0, f"git push -uq origin {STALE_BRANCH}"),
    ],
)
def test_force_push_reads_push_the_way_git_does(world, control, want, other):
    rc, _ = judge(world, "block_git_force_push", control)
    assert rc == want, "control %r answered rc=%d, not %d" % (control, rc, want)
    rc, _ = judge(world, "block_git_force_push", other)
    assert rc == want, "%r answered rc=%d where %r answers rc=%d" % (other, rc, control, want)


# block_push_to_protected_branch (#e8be3092), measured on git 2.53.0: `-n --no-dry-run` pushes, `--dry` is a dry run, and `--branches` (an alias of `--all`) and `--al` push every local branch, main included.
@pytest.mark.parametrize(
    ("control", "want", "other"),
    [
        ("git push origin HEAD:main", 2, "git push -n --no-dry-run origin HEAD:main"),
        ("git push --dry-run origin HEAD:main", 0, "git push --dry origin HEAD:main"),
        ("git push --dry-run origin HEAD:main", 0, "git push -qn origin HEAD:main"),
        ("git push --all origin", 2, "git push --branches origin"),
        ("git push --all origin", 2, "git push --al origin"),
    ],
)
def test_protected_branch_reads_push_the_way_git_does(world, control, want, other):
    rc, _ = judge(world, "block_push_to_protected_branch", control)
    assert rc == want, "control %r answered rc=%d, not %d" % (control, rc, want)
    rc, _ = judge(world, "block_push_to_protected_branch", other)
    assert rc == want, "%r answered rc=%d where %r answers rc=%d" % (other, rc, control, want)


# block_push_with_unrecorded_reviews: a dry run or a delete taken back by its negation publishes (git 2.53.0 created the branch for each).
@pytest.mark.parametrize(
    ("args", "publishes"),
    [
        (["push", "origin", f"{STALE_BRANCH}"], True),
        (["push", "-n", "--no-dry-run", "origin", f"{STALE_BRANCH}"], True),
        (["push", "-d", "--no-delete", "origin", f"{STALE_BRANCH}"], True),
        (["push", "--dry", "origin", f"{STALE_BRANCH}"], False),
        (["push", "-qn", "origin", f"{STALE_BRANCH}"], False),
        (["push", "-o", "x", "origin", f":{STALE_BRANCH}"], False),
        (["push", "--del", "origin", f"{STALE_BRANCH}"], False),
    ],
)
def test_unrecorded_reviews_reads_publishing_the_way_git_does(args, publishes):
    guard = importlib.import_module("rediacc_hooks.guards.block_push_with_unrecorded_reviews")

    run = shellscan._analyse("git " + " ".join(args)).runs[-1]
    assert guard._publishes(run) is publishes


# block_unverified_push's text readers, which block_unproven_bulk_transform shares (#e8be3092): measured on git 2.53.0, `-d --no-delete` pushes, `--del` deletes, and `-o <value>` names no remote and no refspec.
@pytest.mark.parametrize(
    ("scan", "deletes_only"),
    [
        (f"git push --delete origin {STALE_BRANCH}", True),
        (f"git push -d --no-delete origin {STALE_BRANCH}", False),
        (f"git push --del origin {STALE_BRANCH}", True),
        (f"git push -o ci.skip origin :{STALE_BRANCH}", True),
        (f"git push --tags origin :{STALE_BRANCH}", False),
        (f"git push origin :{STALE_BRANCH}", True),
    ],
)
def test_delete_only_reads_push_the_way_git_does(scan, deletes_only):
    guard = importlib.import_module("rediacc_hooks.guards.block_unverified_push")

    assert guard.every_push_deletes_only(scan) is deletes_only


@pytest.mark.parametrize(
    ("line", "source"),
    [
        ("git push origin feat:main", "feat"),
        ("git push -o a:b origin feat:main", "feat"),
        ("git push --push-option=a:b origin +feat:main", "feat"),
        ("git push origin HEAD:main", ""),
    ],
)
def test_push_source_reads_push_the_way_git_does(line, source):
    guard = importlib.import_module("rediacc_hooks.guards.block_unverified_push")

    assert guard.push_source(line) == source


def _post_bash(name):
    path = pathlib.Path(__file__).resolve().parents[2] / "hooks" / "post-bash" / ("%s.py" % name)
    spec = importlib.util.spec_from_file_location("post_bash_%s_under_test" % name, path)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


# The two post-bash hooks that find the branches a push targets (#e8be3092): the operands after the remote, as git reads them. The word-splitting they replace counted `-o`'s value, a non-origin remote, and a redirect and a pipe stage as branches.
@pytest.mark.parametrize("hook", ["cancel_old_ci", "refresh_pr_body"])
@pytest.mark.parametrize(
    ("cmd", "branches"),
    [
        ("git push origin HEAD:0728-2", ["0728-2"]),
        ("git push origin 0728-3", ["0728-3"]),
        (f"git push -o ci.skip origin {STALE_BRANCH}", [f"{STALE_BRANCH}"]),
        (f"git push upstream {STALE_BRANCH}", [f"{STALE_BRANCH}"]),
        (f"git push origin {STALE_BRANCH} 2>&1 | tail -3", [f"{STALE_BRANCH}"]),
        ("git push", []),
    ],
)
def test_post_bash_push_destinations_read_the_way_git_does(hook, cmd, branches):
    assert _post_bash(hook).destinations(cmd) == branches


# warn_staged_shape_duplication (#e8be3092): the commit's pathspecs and its `-a` are what git reads, not the words after the first `--` anywhere on the line.
@pytest.mark.parametrize(
    ("cmd", "paths", "working_tree"),
    [
        ("git commit -m x -- a b", ["a", "b"], False),
        ("echo -- x; git commit -m y", [], False),
        ("git commit -m x -- a 2>&1 | tail -3", ["a"], False),
        ("git commit -a -m x", [], True),
        ("git commit -qam x", [], True),
        ("git commit --all -m x", [], True),
        ("git commit -m -a", [], False),
    ],
)
def test_shape_probe_reads_commit_the_way_git_does(cmd, paths, working_tree):
    guard = importlib.import_module("rediacc_hooks.guards.warn_staged_shape_duplication")

    assert guard._pathspecs(cmd) == paths
    assert guard._takes_working_tree(cmd) is working_tree


# block_destructive_git_restore's `git clean` arm (#e8be3092): the dry run is the clean's OWN `-n`, read the way git reads it, never a `-n` elsewhere on the line (`git log -n 1`), and `-n --no-dry-run` deletes (git 2.53.0).
@pytest.mark.parametrize(
    ("control", "want", "other"),
    [
        ("git clean -fd", 2, "git log -n 1 && git clean -fd"),
        ("git clean -fd", 2, "git clean -n --no-dry-run -fd"),
        ("git clean -fd", 2, "git clean -n; git clean -fd"),
        ("git clean -n", 0, "git clean -fdn"),
        ("git clean -n", 0, "git clean --dry -fd"),
        ("git clean -n", 0, "git clean -e -n -n"),
    ],
)
def test_clean_reads_dry_run_the_way_git_does(world, control, want, other):
    rc, _ = judge(world, "block_destructive_git_restore", control)
    assert rc == want, "control %r answered rc=%d, not %d" % (control, rc, want)
    rc, _ = judge(world, "block_destructive_git_restore", other)
    assert rc == want, "%r answered rc=%d where %r answers rc=%d" % (other, rc, control, want)


# block_untagged_commit reads the commit's own `-F <file>` the way git does (#e8be3092): `-qF f`, `-Ff`, `--fil f` (git 2.53.0 took the message from f for each). An unread file left no readable message, and the guard ALLOWS a commit whose message it cannot see.
@pytest.mark.parametrize(
    ("control", "want", "other"),
    [
        ("git commit -F prose.md -- a", 2, "git commit -qF prose.md -- a"),
        ("git commit -F prose.md -- a", 2, "git commit -Fprose.md -- a"),
        ("git commit -F prose.md -- a", 2, "git commit --fil prose.md -- a"),
        ("git commit -F prose.md -- a", 2, "git commit --file=prose.md -- a"),
    ],
)
def test_untagged_commit_reads_the_message_file_the_way_git_does(world, control, want, other):
    rc, _ = judge(world, "block_untagged_commit", control)
    assert rc == want, "control %r answered rc=%d, not %d" % (control, rc, want)
    rc, _ = judge(world, "block_untagged_commit", other)
    assert rc == want, "%r answered rc=%d where %r answers rc=%d" % (other, rc, control, want)
