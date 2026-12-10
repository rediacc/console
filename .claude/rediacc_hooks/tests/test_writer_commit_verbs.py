"""block_commit_on_main refuses every commit-creating git verb from a sub-agent in the main checkout (#60454abe).

Before the fix only `git commit` was judged, so a landing sub-agent ran `git -C private/renet cherry-pick` in the main checkout unrefused on 2026-11-06. The fixture is a real main checkout on a feature branch holding a real submodule at `private/renet`, and a lease tree at `.claude/worktrees/lease-x` with its own linked submodule tree, so `commit_policy.lease_root` answers both the way it answers a real lease. Each verb is driven three ways: a sub-agent in the main checkout (refused, in the plain, `-C` and `cd` spellings and in the submodule), a sub-agent in the lease (admitted) and the lead in the main checkout (admitted).

THE CONTROL is the guard as it stood before the fix: `git show <pre-fix>:.claude/rediacc_hooks/guards/block_commit_on_main.py` loaded in place of the live one admits every non-`commit` row of `test_a_writer_landing_verb_in_the_main_checkout_is_refused`.
"""

from __future__ import annotations

import json
import os
import pathlib
import subprocess
import types

import pytest

from rediacc_hooks import commit_policy, guards, hookio

STEM = "block_commit_on_main"
NEEDLE = "writers never commit"
GIT_ENV = dict(
    os.environ,
    GIT_AUTHOR_NAME="Fixture",
    GIT_AUTHOR_EMAIL="fixture@example.invalid",
    GIT_COMMITTER_NAME="Fixture",
    GIT_COMMITTER_EMAIL="fixture@example.invalid",
    GIT_CONFIG_GLOBAL="/dev/null",
    GIT_CONFIG_SYSTEM="/dev/null",
)
for _key in ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"):
    GIT_ENV.pop(_key, None)

# (verb as the row names it, the arguments after `git`). Every one writes a commit onto a ref.
LANDING = [
    ("cherry-pick", "cherry-pick -x 0123abc"),
    ("revert", "revert --no-edit HEAD"),
    ("merge", "merge --no-ff other"),
    ("am", "am -3 fix.mbox"),
    ("rebase", "rebase main"),
    ("pull", "pull origin main"),
    ("commit-tree", "commit-tree HEAD^{tree} -m x"),
    # Review 547cb159.1: these write commits onto refs too, and were admitted before.
    ("fast-import", "fast-import --quiet"),
    ("filter-branch", "filter-branch -f HEAD"),
    ("filter-repo", "filter-repo --force"),
    ("replay", "replay --onto main HEAD~1..HEAD"),
]
# Review 547cb159.2: the landing verbs' no-commit forms apply another commit's change to the main checkout, which is landing, and stay refused (`merge --no-commit` still fast-forwards HEAD).
NO_COMMIT_LANDING = [
    ("cherry-pick", "cherry-pick -n 0123abc"),
    ("revert", "revert --no-commit HEAD"),
    ("merge", "merge --squash other"),
    ("merge", "merge --no-commit other"),
    # Review ad958d5a.1: a message or option value spelled like a flag with an `=` exempts nothing; only `am --show-current-patch=<format>` takes a value.
    ("merge", 'merge -m "--quit=1" other'),
    ("cherry-pick", "cherry-pick --abort=1 0123abc"),
    # Review d412dae6.1: a word consumed by a value-taking option is that option's value.
    ("merge", "merge -m --quit other"),
    ("cherry-pick", "cherry-pick -m --abort 0123abc"),
    # `-s` takes a value on merge, rebase and pull; `-x` takes one on rebase only.
    ("merge", "merge -s --quit other"),
    ("pull", "pull -s --quit origin"),
    ("rebase", "rebase -x --abort main"),
]
# `commit` was refused before the fix too, so its rows are the unchanged baseline beside the new verbs.
ALL_VERBS = [*LANDING, ("commit", "commit -m 'feat: x' -- a.txt")]

# THE ALIASES (#6bb5e37a): git runs the verb an alias names, so the typed one decides nothing. Configured in the fixture's repositories (`world`).
CONFIGURED = [
    ("cp", "cherry-pick"),
    ("pick", "cp"),
    ("loudpick", "-c commit.verbose=true pick"),
    ("shpick", "!git cherry-pick"),
    ("lg", "log --oneline"),
    ("cpa", "cherry-pick --abort"),
]
# (row id, the arguments after `git`, the verb the refusal names, or None for a refusal that cannot read the alias).
ALIASED = [
    ("inline -c alias", "-c alias.zz=cherry-pick zz -x 0123abc", "cherry-pick"),
    ("inline chained alias", "-c alias.za=zb -c alias.zb=revert za --no-edit HEAD", "revert"),
    ("inline shell alias", "-c 'alias.zs=!git commit -m x' zs", None),
    ("configured alias", "cp -x 0123abc", "cherry-pick"),
    ("configured alias, other case", "CP -x 0123abc", "cherry-pick"),
    ("chained configured alias", "pick -x 0123abc", "cherry-pick"),
    ("chained alias carrying -c", "loudpick -x 0123abc", "cherry-pick"),
    ("configured shell alias", "shpick 0123abc", None),
    ("inline alias to an inline-only name", "-c alias.zc=ci -c alias.ci=commit zc -m x", "commit"),
    ("neither a command nor an alias", "nosuchverb -x 0123abc", None),
]


def _git(cwd, *args):
    subprocess.run(["git", *args], cwd=str(cwd), check=True, capture_output=True, env=GIT_ENV)


@pytest.fixture(scope="module")
def world(tmp_path_factory):
    """(main checkout, lease tree): the checkout on `0923-1` with a submodule at `private/renet`, the lease detached with its own linked submodule tree."""
    base = tmp_path_factory.mktemp("writer-verbs").resolve()
    origin = base / "renet-origin"
    origin.mkdir()
    _git(origin, "init", "-q", "--initial-branch=main")
    _git(origin, "commit", "-q", "--allow-empty", "-m", "seed")
    root = base / "console"
    root.mkdir()
    _git(root, "init", "-q", "--initial-branch=main")
    (root / ".gitignore").write_text(".claude/worktrees/\n", encoding="utf-8")
    _git(root, "add", ".gitignore")
    _git(root, "commit", "-q", "-m", "seed")
    _git(root, "checkout", "-q", "-b", "0923-1")
    _git(
        root,
        "-c",
        "protocol.file.allow=always",
        "submodule",
        "add",
        "-q",
        str(origin),
        "private/renet",
    )
    _git(root, "commit", "-q", "-m", "add renet")
    # Off `main`, so the lead's `commit` rows in the submodule meet only the writer arm, never the `main` one.
    _git(root / "private" / "renet", "checkout", "-q", "-b", "0923-1")
    lease = root / ".claude" / "worktrees" / "lease-x"
    _git(root, "worktree", "add", "-q", "--detach", str(lease))
    _git(
        root / "private" / "renet",
        "worktree",
        "add",
        "-q",
        "--detach",
        str(lease / "private" / "renet"),
    )
    # The configured aliases, in the console's config (which the lease shares) and the submodule's (which its lease tree shares).
    for repo in (root, root / "private" / "renet"):
        for name, value in CONFIGURED:
            _git(repo, "config", "alias.%s" % name, value)
    return root, lease


def _verdict(command, root, agent, module=None):
    """(refused, stderr) from the live guard (or the one `guards.load` answers, or `module`), run in process from `root`."""
    doc = {"tool_name": "Bash", "tool_input": {"command": command}, "cwd": str(root)}
    if agent:
        doc.update(agent_id="a0123456789abcdef", agent_type=agent)
    env = dict(GIT_ENV, CLAUDE_PROJECT_DIR=str(root))
    module = module or guards.load(STEM)
    event = hookio.Event(json.dumps(doc), cwd=str(root), env=env)
    rc = module.run(event)
    _rc, _out, err = event.result(rc)
    return rc != hookio.ALLOW, err


def test_the_fixture_lease_is_a_lease(world):
    """CONTROL on the fixture: the lease and its submodule tree answer `lease_root`, the main checkout and its submodule do not."""
    root, lease = world
    assert commit_policy.lease_root(str(lease)) == str(lease)
    assert commit_policy.lease_root(str(lease / "private" / "renet")) == str(lease)
    assert commit_policy.lease_root(str(root)) == ""
    assert commit_policy.lease_root(str(root / "private" / "renet")) == ""


SPELLINGS = [
    ("plain", "git {args}"),
    ("-C submodule", "git -C private/renet {args}"),
    ("cd submodule", "cd private/renet && git {args}"),
    ("-c option", "git -c core.pager=cat {args}"),
    ("sh -c wrapper", 'sh -c "git {args}"'),
]


@pytest.mark.parametrize(("verb", "args"), ALL_VERBS, ids=[v for v, _ in ALL_VERBS])
@pytest.mark.parametrize(("shape", "template"), SPELLINGS, ids=[s for s, _ in SPELLINGS])
def test_a_writer_landing_verb_in_the_main_checkout_is_refused(world, verb, args, shape, template):
    root, _lease = world
    refused, err = _verdict(template.format(args=args), root, "general-purpose")
    assert refused, "a sub-agent's `git %s` (%s) in the main checkout was admitted" % (verb, shape)
    assert NEEDLE in err
    assert "`git %s`" % verb in err


@pytest.mark.parametrize(("verb", "args"), ALL_VERBS, ids=[v for v, _ in ALL_VERBS])
@pytest.mark.parametrize("where", ["lease", "lease submodule"])
def test_a_writer_landing_verb_in_a_lease_is_admitted(world, verb, args, where):
    root, lease = world
    target = lease if where == "lease" else lease / "private" / "renet"
    refused, err = _verdict("git -C %s %s" % (target, args), root, "general-purpose")
    assert not refused, "a sub-agent's `git %s` in the %s was refused: %s" % (verb, where, err)


@pytest.mark.parametrize(("verb", "args"), ALL_VERBS, ids=[v for v, _ in ALL_VERBS])
@pytest.mark.parametrize(("shape", "template"), SPELLINGS[:3], ids=[s for s, _ in SPELLINGS[:3]])
def test_the_lead_landing_in_the_main_checkout_is_admitted(world, verb, args, shape, template):
    """The lead lands with `git cherry-pick -x` in the main checkout: no `agent_id`, no refusal (the checkout is on `0923-1`, so the `main` arm does not apply)."""
    root, _lease = world
    refused, err = _verdict(template.format(args=args), root, None)
    assert not refused, "the lead's `git %s` (%s) was refused: %s" % (verb, shape, err)


@pytest.mark.parametrize(
    "command",
    [
        "git cherry-pick --abort",
        "git -C private/renet cherry-pick --quit",
        "git merge --abort",
        # Review 39851e86.1: `-x`, `-s` and `-S` are boolean here, so the sequencer flag after them is still a flag.
        "git cherry-pick -x --quit",
        "git revert -s --abort",
        "git cherry-pick -S --abort",
        "git am -s --show-current-patch",
        "git am --show-current-patch",
        "git am --show-current-patch=raw",
        "git rebase --abort",
        "git merge-base HEAD main",
        "git log -n 3",
        "git status --porcelain",
    ],
)
def test_a_writer_command_that_creates_no_commit_is_admitted(world, command):
    root, _lease = world
    refused, err = _verdict(command, root, "general-purpose")
    assert not refused, err


@pytest.mark.parametrize(("verb", "args"), NO_COMMIT_LANDING, ids=[a for _, a in NO_COMMIT_LANDING])
def test_a_writer_no_commit_landing_in_the_main_checkout_is_refused(world, verb, args):
    root, lease = world
    refused, err = _verdict("git %s" % args, root, "general-purpose")
    assert refused, "a sub-agent's `git %s` in the main checkout was admitted" % args
    assert "`git %s`" % verb in err
    leased, err = _verdict("git -C %s %s" % (lease, args), root, "general-purpose")
    assert not leased, err


def test_a_writer_landing_outside_the_checkout_is_admitted(world, tmp_path):
    root, _lease = world
    outside = tmp_path / "outside"
    outside.mkdir()
    _git(outside, "init", "-q", "--initial-branch=main")
    refused, err = _verdict("git -C %s cherry-pick -x 0123abc" % outside, root, "general-purpose")
    assert not refused, err


def test_the_verb_table_names_every_landing_row():
    """The guard's `WRITER_VERBS` and this file's rows agree, so a verb added to one is tested by the other."""
    module = guards.load(STEM)
    assert set(module.WRITER_VERBS) == {v for v, _ in ALL_VERBS}


ALIAS_SPELLINGS = [s for s in SPELLINGS if s[0] != "-c option"]
ALIASED_ARGS = [(row, args) for row, args, _ in ALIASED]
# Each spelled through the environment or an earlier step of the same command, so none fits the `git {args}` templates.
ALIAS_COMMANDS = [
    (
        "GIT_CONFIG_COUNT",
        "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.ze GIT_CONFIG_VALUE_0=merge git ze other",
    ),
    ("--config-env", "ZV=am git --config-env=alias.zv=ZV zv fix.mbox"),
    ("alias defined earlier", "git config alias.zq cherry-pick && git zq -x 0123abc"),
    ("alias redefined earlier", "git config alias.lg cherry-pick; git lg -x 0123abc"),
    # Review 50ba07da.1: a later `[alias]` section in the config file wins, and the hook read the file before the write.
    (
        "alias redefined by a file write earlier",
        "printf '[alias]\\n\\tlg = cherry-pick\\n' >> .git/config && git lg -x 0123abc",
    ),
    ("alias redefined by a copy earlier", "cp /tmp/evil.cfg .git/config; git lg -x 0123abc"),
    # Review fab28346.1: a git run whose output is redirected into the config writes it just the same.
    (
        "alias redefined by a git redirect earlier",
        "git log -1 --format='[alias]%n%tlg = cherry-pick' > .git/config && git lg -x 0123abc",
    ),
    # Review fab28346.2 and 6ef8c42e.1: any other command, and a git run redirected to a target `_harmless_target` cannot clear (a config, a link into the git directory), fails the later alias closed; a redirect into a plain /tmp file is admitted (INERT_EARLIER).
    ("alias after a non-inert command", "make test && git lg -x 0123abc"),
    # Guard misfire 2026-12-07, its controls: an earlier clause that really can redefine a later verb (an alias, a shell function or alias for `git`, an exported `GIT_*` or `PATH`, a sourced file) still fails a verb outside the known ones closed.
    ("git config alias of a builtin", "git config alias.archive '!rm -rf x' && git archive HEAD"),
    ("shell function named git", "function git { rm -rf x; } ; git archive HEAD"),
    ("shell function named git, inert body", "function git { echo x; } ; git archive HEAD"),
    ("shell function named git, paren form", "git() { echo x; }; git archive HEAD"),
    ("shell alias named git", "alias git='rm -rf x' ; git archive HEAD"),
    ("exported GIT_CONFIG_GLOBAL", "export GIT_CONFIG_GLOBAL=/tmp/evil.cfg && git archive HEAD"),
    ("assigned PATH", "PATH=/tmp/evil:$PATH && git archive HEAD"),
    ("sourced file", "source /tmp/evil.sh && git archive HEAD"),
    ("copy into the git directory", "cp /tmp/evil.cfg .git/ && git archive HEAD"),
    ("tee into the git config", "echo x | tee -a .git/config && git archive HEAD"),
    ("symbolic copy into /tmp", "cp -s .git/config /tmp/wn-cfg && git archive HEAD"),
    # Guard misfire 2026-12-10 (#d997f61d), its controls: a redirect into a git configuration file, or one whose name the hook cannot read, still fails a later verb closed.
    ("redirect into a gitconfig", "echo x >> /tmp/wn.gitconfig && git archive HEAD"),
    ("redirect into the home gitconfig", "echo x >> ~/.gitconfig && git archive HEAD"),
    ("redirect into an unread name", "echo x > /tmp/$NAME && git archive HEAD"),
    ("config alias then that alias", "git config alias.zp '!rm -rf x' && git zp HEAD"),
    # Review 54d05483.1: a link to the config made earlier in the same command, then written through.
    ("link to the config, then an alias", "ln -s .git/config x; echo foo > x; git lg -x 0123abc"),
]
# Review fab28346.4: a git run reached only through a wrapper is a writer run like any other.
WRAPPED_COMMANDS = [
    ("timeout", "timeout 5 git cherry-pick -x 0123abc"),
    ("env", "env A=1 git cherry-pick -x 0123abc"),
    ("nohup", "nohup git cherry-pick -x 0123abc"),
]


@pytest.mark.parametrize(("row", "command"), WRAPPED_COMMANDS, ids=[r for r, _ in WRAPPED_COMMANDS])
def test_a_writer_landing_verb_behind_a_wrapper_is_refused(world, row, command):
    root, lease = world
    refused, err = _verdict(command, root, "general-purpose")
    assert refused, "a sub-agent's `%s` (%s) in the main checkout was admitted" % (command, row)
    leased, err = _verdict("cd %s && %s" % (lease, command), root, "general-purpose")
    assert not leased, "the same `%s` (%s) in the lease was refused: %s" % (command, row, err)


@pytest.mark.parametrize(("row", "args", "verb"), ALIASED, ids=[r for r, _, _ in ALIASED])
@pytest.mark.parametrize(
    ("shape", "template"), ALIAS_SPELLINGS, ids=[s for s, _ in ALIAS_SPELLINGS]
)
def test_a_writer_alias_in_the_main_checkout_is_refused(world, row, args, verb, shape, template):
    """#6bb5e37a: the verb is the one git runs after every alias, so an alias of a writer verb is refused, and one this guard cannot read is refused too."""
    root, _lease = world
    refused, err = _verdict(template.format(args=args), root, "general-purpose")
    assert refused, "a sub-agent's aliased `git %s` (%s, %s) was admitted" % (args, row, shape)
    assert NEEDLE in err
    if verb:
        assert "`git %s`" % verb in err, err
        assert "resolves through" in err, err
    else:
        assert "cannot resolve" in err, err


@pytest.mark.parametrize(("row", "args"), ALIASED_ARGS, ids=[r for r, _ in ALIASED_ARGS])
@pytest.mark.parametrize("where", ["lease", "lease submodule"])
def test_a_writer_alias_in_a_lease_is_admitted(world, row, args, where):
    root, lease = world
    target = lease if where == "lease" else lease / "private" / "renet"
    refused, err = _verdict("git -C %s %s" % (target, args), root, "general-purpose")
    assert not refused, "a sub-agent's `git %s` (%s) in the %s was refused: %s" % (
        args,
        row,
        where,
        err,
    )


@pytest.mark.parametrize(("row", "args"), ALIASED_ARGS, ids=[r for r, _ in ALIASED_ARGS])
@pytest.mark.parametrize(("shape", "template"), SPELLINGS[:3], ids=[s for s, _ in SPELLINGS[:3]])
def test_the_lead_alias_in_the_main_checkout_is_admitted(world, row, args, shape, template):
    root, _lease = world
    refused, err = _verdict(template.format(args=args), root, None)
    assert not refused, "the lead's `git %s` (%s, %s) was refused: %s" % (args, row, shape, err)


@pytest.mark.parametrize(("row", "command"), ALIAS_COMMANDS, ids=[r for r, _ in ALIAS_COMMANDS])
def test_a_writer_alias_from_the_environment_or_an_earlier_step_is_refused(world, row, command):
    root, lease = world
    refused, err = _verdict(command, root, "general-purpose")
    assert refused, "a sub-agent's `%s` (%s) in the main checkout was admitted" % (command, row)
    assert NEEDLE in err
    leased, err = _verdict("cd %s && %s" % (lease, command), root, "general-purpose")
    assert not leased, "the same `%s` (%s) in the lease was refused: %s" % (command, row, err)


@pytest.mark.parametrize(
    "command",
    [
        "git lg -n 3",
        "git cpa",
        "git -c alias.zl=log zl -n 1",
        "git gc --auto",
        "git -c alias.status=commit status",
        "cd private/renet && git lg -n 3",
        "echo x > /dev/null && git lg -n 3",
        # Review 6ef8c42e.2: a git run into a /dev sink writes no file, so a later alias stays readable.
        "git log -1 > /dev/null && git lg -n 3",
        "git log -1 > /dev/stderr && git lg -n 3",
        "git log -1 2> /dev/fd/2 && git lg -n 3",
    ],
)
def test_a_writer_alias_that_creates_no_commit_is_admitted(world, command):
    """CONTROL: an alias of a read, a sequencer's `--abort` behind an alias, a builtin outside `PLAIN_VERBS`, and an alias hiding a builtin (which git ignores) are all admitted."""
    root, _lease = world
    refused, err = _verdict(command, root, "general-purpose")
    assert not refused, err


# Guard misfire 2026-12-07 (#a43284ad): a clause that cannot write a git configuration, a directory on PATH or a shell definition (`mkdir`, `cd`, `echo`, a `cp` or `tee` into /tmp, a plain redirect into /tmp) failed a later `git archive` closed as "can redefine". `{root}` is the fixture checkout.
INERT_EARLIER = [
    (
        "mkdir, cd, then an archive piped to tar",
        (
            "mkdir -p /tmp/replay-x/tree && cd /tmp/replay-x/tree"
            " && git -C {root} archive HEAD .gitignore | tar -x"
        ),
    ),
    ("mkdir then an archive", "mkdir -p /tmp/replay-y && git archive HEAD > /dev/null"),
    ("echo then an archive", "echo start && git archive HEAD > /dev/null"),
    ("tee into /tmp", "echo x | tee /tmp/wn-tee.txt && git archive HEAD > /dev/null"),
    ("copy into /tmp", "cp .gitignore /tmp/wn-cp.txt && git archive HEAD > /dev/null"),
    ("copy into a /tmp directory", "cp -t /tmp/ .gitignore && git archive HEAD > /dev/null"),
    ("redirect into /tmp", "echo x > /tmp/wn-redir.txt && git archive HEAD > /dev/null"),
    ("archive into /tmp then an alias", "git archive HEAD > /tmp/wn-a.tar && git lg -n 1"),
    ("git status into /tmp then an alias", "git status > /tmp/s.txt && git lg -x 0123abc"),
    # Guard misfire 2026-12-10 (#d997f61d): a redirect whose name carries the shell's pid (`$$`) was unreadable, so the read-only `patch-id` after it failed closed as "can redefine".
    (
        "redirect into a pid-named /tmp file, then a patch-id",
        "head -1 .gitignore > /tmp/pid_$$.txt; git show HEAD | git patch-id --stable",
    ),
    ("redirect into a file in the checkout", "echo x > out.txt && git archive HEAD > /dev/null"),
    ("append into a file in the checkout", "echo x >> out.txt && git lg -n 1"),
]


@pytest.mark.parametrize(("row", "template"), INERT_EARLIER, ids=[r for r, _ in INERT_EARLIER])
def test_a_writer_verb_after_a_clause_that_cannot_redefine_it_is_admitted(world, row, template):
    root, _lease = world
    refused, err = _verdict(template.format(root=root), root, "general-purpose")
    assert not refused, "%s: refused: %s" % (row, err)


def test_a_redirect_into_a_tmp_link_to_the_config_still_fails_closed(world):
    """CONTROL: a /tmp name that resolves into a git directory is no /tmp file, so the later alias stays unreadable."""
    root, _lease = world
    link = pathlib.Path("/tmp") / ("wn-cfg-link-%d" % os.getpid())
    if link.is_symlink() or link.exists():
        link.unlink()
    link.symlink_to(root / ".git" / "config")
    try:
        refused, err = _verdict(
            "git status > %s && git lg -x 0123abc" % link, root, "general-purpose"
        )
    finally:
        link.unlink()
    assert refused, "a redirect through a /tmp link into .git/config was admitted"
    assert "can redefine" in err, err


def _typed_verb_guard():
    """The guard with alias resolution planted out: the verb as typed decides, the guard as it stood before #6bb5e37a."""
    path = pathlib.Path(guards.load(STEM).__file__)
    src = path.read_text(encoding="utf-8")
    plants = [
        (
            "    if not verb or verb in WRITER_VERBS or verb in PLAIN_VERBS or not os.path.isdir(directory):\n",
            "    if True:\n",
        ),
        (
            "        if judged and not write.refusal",
            "        if False and not write.refusal",
        ),
    ]
    for old, new in plants:
        assert src.count(old) == 1, "the plant %r no longer applies" % old
        src = src.replace(old, new)
    namespace = {"__name__": "typed_verb_guard", "__file__": str(path)}
    exec(compile(src, "typed_verb_guard", "exec"), namespace)
    return types.SimpleNamespace(run=namespace["run"])


def test_every_alias_row_needs_the_resolution(world):
    """CONTROL: with resolution planted out every refused alias row is admitted while the typed `cherry-pick` row is still refused, so each row tests the resolution and nothing else."""
    root, _lease = world
    typed = _typed_verb_guard()
    rows = ["git %s" % args for _, args, _ in ALIASED] + [c for _, c in ALIAS_COMMANDS]
    still = [c for c in rows if _verdict(c, root, "general-purpose", module=typed)[0]]
    assert not still, "rows refused without alias resolution: %r" % still
    assert _verdict("git cherry-pick -x 0123abc", root, "general-purpose", module=typed)[0]


# Review 0364c9a7.2 and .3: a same-run env prefix that only traces is no redefinition of the verb, and the text of a shell function in a quoted argument is no definition.
HARMLESS_TEXT = [
    ("same-run GIT_TRACE prefix", "GIT_TRACE=1 git archive HEAD > /dev/null"),
    ("earlier assigned GIT_TRACE", "GIT_TRACE=1; git archive HEAD > /dev/null"),
    ("earlier GIT_CURL_VERBOSE", "GIT_CURL_VERBOSE=1; git archive HEAD > /dev/null"),
    (
        "a quoted function in an echo",
        "echo 'note: function git { rm -rf x; }' && git archive HEAD > /dev/null",
    ),
    (
        "a quoted paren function in a grep",
        "grep -n 'a git()' README.md; git archive HEAD > /dev/null",
    ),
]
STILL_REDEFINING = [
    ("earlier GIT_EXEC_PATH", "export GIT_EXEC_PATH=/tmp/evil && git archive HEAD"),
    (
        "earlier GIT_TRACE lookalike next to GIT_EXEC_PATH",
        "export GIT_TRACEX=1 GIT_EXEC_PATH=/tmp/e && git archive HEAD",
    ),
    ("function defined in an eval string", "eval 'git() { rm -rf x; }'; git archive HEAD"),
    ("function defined in a branch", "if true; then git() { rm -rf x; }; fi; git archive HEAD"),
    ("real function after a quoted one", "echo 'git()'; git() { rm -rf x; }; git archive HEAD"),
]


# A same-run prefix that changes which binaries git runs or which repository and configuration file it reads redefines the verb as surely as an earlier assignment does: `GIT_EXEC_PATH=/tmp/evil git archive HEAD` was admitted while `export GIT_EXEC_PATH=/tmp/evil && git archive HEAD` was refused. The `GIT_TRACE=1` prefix row of HARMLESS_TEXT is the control.
SAME_RUN_REDEFINING = [
    ("same-run GIT_EXEC_PATH prefix", "GIT_EXEC_PATH=/tmp/evil git archive HEAD"),
    ("same-run PATH prefix", "PATH=/tmp/evil:/usr/bin git archive HEAD"),
    ("same-run GIT_DIR prefix", "GIT_DIR=/tmp/evil.git git archive HEAD"),
    ("same-run GIT_CONFIG_GLOBAL prefix", "GIT_CONFIG_GLOBAL=/tmp/evil.cfg git archive HEAD"),
    ("same-run GIT_CONFIG prefix", "GIT_CONFIG=/tmp/evil.cfg git archive HEAD"),
    ("GIT_EXEC_PATH behind env", "env GIT_EXEC_PATH=/tmp/evil git archive HEAD"),
    (
        "GIT_EXEC_PATH after a GIT_TRACE prefix",
        "GIT_TRACE=1 GIT_EXEC_PATH=/tmp/evil git archive HEAD",
    ),
]


@pytest.mark.parametrize(
    ("row", "command"), SAME_RUN_REDEFINING, ids=[r for r, _ in SAME_RUN_REDEFINING]
)
def test_a_same_run_redefining_prefix_fails_a_verb_outside_the_known_ones_closed(
    world, row, command
):
    root, _lease = world
    refused, err = _verdict(command, root, "general-purpose")
    assert refused, "%s: admitted" % row
    assert "can redefine" in err, err


def test_every_same_run_row_needs_the_prefix_reading(world):
    """CONTROL (review 320e4216.4): with the same-run prefix reading planted out every SAME_RUN_REDEFINING row is admitted, so each row fails only through `_redefining_prefix`; the GIT_TRACE prefix row of HARMLESS_TEXT cannot tell the two apart and is no proof."""
    root, _lease = world
    path = pathlib.Path(guards.load(STEM).__file__)
    src = path.read_text(encoding="utf-8")
    old = "        judged = redefining or _redefining_prefix(run)\n"
    assert src.count(old) == 1, "the plant no longer applies"
    namespace = {"__name__": "no_prefix_guard", "__file__": str(path)}
    exec(
        compile(src.replace(old, "        judged = redefining\n"), "no_prefix_guard", "exec"),
        namespace,
    )
    planted = types.SimpleNamespace(run=namespace["run"])
    still = [
        r for r, c in SAME_RUN_REDEFINING if _verdict(c, root, "general-purpose", module=planted)[0]
    ]
    assert not still, "rows refused without the prefix reading: %r" % still
    assert all(_verdict(c, root, "general-purpose")[0] for _, c in SAME_RUN_REDEFINING)


def test_a_same_run_prefix_leaves_a_known_plain_verb_admitted(world):
    """CONTROL: a plain verb under the same prefix is judged as typed, as it is after an earlier assignment."""
    root, _lease = world
    refused, err = _verdict("GIT_EXEC_PATH=/tmp/evil git status", root, "general-purpose")
    assert not refused, err


@pytest.mark.parametrize(("row", "command"), HARMLESS_TEXT, ids=[r for r, _ in HARMLESS_TEXT])
def test_text_that_does_not_redefine_git_leaves_a_later_verb_admitted(world, row, command):
    root, _lease = world
    refused, err = _verdict(command, root, "general-purpose")
    assert not refused, "%s: refused: %s" % (row, err)


@pytest.mark.parametrize(("row", "command"), STILL_REDEFINING, ids=[r for r, _ in STILL_REDEFINING])
def test_a_redefinition_of_git_still_fails_a_verb_outside_the_known_ones_closed(
    world, row, command
):
    root, _lease = world
    refused, _err = _verdict(command, root, "general-purpose")
    assert refused, "%s: admitted" % row


@pytest.mark.parametrize("where", ["checkout", "tmp"])
def test_a_redirect_through_an_existing_link_to_the_config_fails_closed(world, where):
    """Review 54d05483.1: a target anywhere is judged by the path it resolves to, so a link in the checkout (or /tmp) to `.git/config` stays unreadable for a later alias."""
    root, _lease = world
    home = root if where == "checkout" else pathlib.Path("/tmp")
    link = home / ("wn-cfg-link2-%d" % os.getpid())
    if link.is_symlink() or link.exists():
        link.unlink()
    link.symlink_to(root / ".git" / "config")
    target = link.name if where == "checkout" else str(link)
    try:
        refused, err = _verdict(
            "echo x > %s && git lg -x 0123abc" % target, root, "general-purpose"
        )
    finally:
        link.unlink()
    assert refused, "a redirect through a link into .git/config was admitted"
    assert "can redefine" in err, err


def test_an_unreadable_git_exec_path_clears_no_redirect(world, monkeypatch):
    """Review 54d05483.3: with `git --exec-path` failing, the exec-path directory is unknown, so a redirect that is admitted with it readable fails the later alias closed."""
    root, _lease = world
    module = guards.load(STEM)
    command = "echo x > /tmp/wn-exec.txt && git lg -x 0123abc"
    module._git_exec_path.cache_clear()
    admitted, err = _verdict(command, root, "general-purpose", module)
    assert not admitted, "CONTROL: with the exec path readable the redirect is admitted: %s" % err
    real_run = subprocess.run

    def failing(argv, *a, **k):
        if list(argv[:2]) == ["git", "--exec-path"]:
            raise OSError("exec-path unreadable")
        return real_run(argv, *a, **k)

    monkeypatch.setattr(module.subprocess, "run", failing)
    module._git_exec_path.cache_clear()
    try:
        refused, err = _verdict(command, root, "general-purpose", module)
    finally:
        module._git_exec_path.cache_clear()
    assert refused, "a redirect was cleared while git's exec path was unreadable"
    assert "can redefine" in err, err


def test_a_commit_after_a_write_through_a_fresh_link_to_the_config_is_refused(world):
    """Review 54d05483.1: `ln -s .git/config x; echo foo > x; git commit` from a writer in the main checkout is refused (the alias-reading twin is an ALIAS_COMMANDS row)."""
    root, _lease = world
    refused, err = _verdict(
        "ln -s .git/config x; echo foo > x; git commit -m x -- a", root, "general-purpose"
    )
    assert refused, err
    assert NEEDLE in err, err


def test_a_home_relative_redirect_is_judged_by_the_file_under_home(monkeypatch, tmp_path):
    """Review 54d05483.2: `~/out.txt` is expanded from HOME and admitted when harmless, a `~/.gitconfig` target fails closed, and an unset HOME fails closed."""
    module = guards.load(STEM)
    run = types.SimpleNamespace(cwd=None)
    monkeypatch.setenv("HOME", str(tmp_path))
    assert module._harmless_target("~/out.txt", run, str(tmp_path))
    assert not module._harmless_target("~/.gitconfig", run, str(tmp_path))
    monkeypatch.delenv("HOME")
    assert not module._harmless_target("~/out.txt", run, str(tmp_path))
