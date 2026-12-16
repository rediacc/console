"""Every git subprocess of the dev tools is bounded in time, and a git that hangs past the bound is refused by name (`rediacc_ci.dev.git_bounded`).

Each case makes one git call raise `TimeoutExpired`, as `subprocess.run` does when its `timeout=` passes, and asserts the entry point that holds the call refuses through its own failure path with a line naming the timeout: no traceback, no empty result read as an answer. The fake refuses a call that carries no `timeout=`, since only a bounded call can time out. The scan at the end fails on any git call in the package without a `timeout=`.
"""

from __future__ import annotations

import argparse
import ast
import json
import pathlib
import subprocess
from typing import Any

import pytest

from rediacc_ci.dev import (
    backup_ref,
    commit_overlap,
    git_bounded,
    host_temp,
    i18n_lock,
    land_followups,
    land_migrations,
    land_phase,
    land_preflight,
    land_queue,
    land_resolvers,
    landing,
    lease_dirty,
    lease_pytest,
    lease_snapshot,
    pick_resolve,
    proof_cycle,
    temp_probe,
    worktree_commit,
    worktree_lease,
    worktree_refresh,
)
from rediacc_ci.dev import worktree_land_run as land_run

DEV = pathlib.Path(land_run.__file__).resolve().parent
REAL_RUN = subprocess.run


def _git(root, *args):
    REAL_RUN(["git", "-C", str(root), *args], check=True, capture_output=True)


@pytest.fixture
def repo(tmp_path):
    root = tmp_path / "repo"
    root.mkdir()
    _git(root, "init", "-q")
    _git(
        root,
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@e.invalid",
        "commit",
        "-q",
        "--allow-empty",
        "-m",
        "base",
    )
    return root


def _hang(monkeypatch, word):
    """Make every git call whose argv holds `word` time out; any other call runs for real."""
    seen = []

    def fake(argv, *args, **kwargs):
        if isinstance(argv, (list, tuple)) and argv[:1] == ["git"] and word in argv:
            seen.append(list(argv))
            assert "timeout" in kwargs, "unbounded git call: %s" % " ".join(argv)
            raise subprocess.TimeoutExpired(argv, kwargs["timeout"])
        return REAL_RUN(argv, *args, **kwargs)

    monkeypatch.setattr(subprocess, "run", fake)
    return seen


def _case_backup_ref(_root):
    with pytest.raises(backup_ref.StepError, match="timed out"):
        backup_ref._targets(argparse.Namespace(all=False, repo=None))


def _case_host_temp(root):
    with pytest.raises(SystemExit, match="timed out"):
        host_temp.main_checkout(root)


def _case_i18n_lock(root):
    done = i18n_lock._git(root, "status", "--porcelain")
    assert done.returncode != 0
    assert "timed out" in done.stderr
    assert i18n_lock._dirty(i18n_lock._git, root, ".", "x") is None


def _case_land_followups(root):
    with pytest.raises(RuntimeError, match="timed out"):
        land_followups._dirty(root, ["x"])


def _case_land_migrations(root):
    with pytest.raises(land_migrations.MigrationStopError, match="timed out"):
        land_migrations._git(root, "status", check=False)


def _case_land_phase(root):
    with pytest.raises(OSError, match="timed out"):
        land_phase.common_dir(root)


def _case_proof_cycle_green(root):
    with pytest.raises(proof_cycle.CycleRefusedError, match="timed out"):
        proof_cycle.green_sha(root)


def _case_land_preflight(root):
    (root / "sub").mkdir()
    (root / "sub" / ".git").write_text("gitdir: nowhere\n", encoding="utf-8")
    found = land_preflight.dirty_submodules(root, ["sub"])
    assert len(found) == 1
    assert found[0].startswith("sub ")
    assert "timed out" in found[0]


def _case_merge_file(_root):
    got = land_resolvers.gen_docs_region(b"a\n", b"b\n", b"c\n", "x.md")
    assert isinstance(got, land_resolvers.Stop)
    assert "timed out" in got.reason


def _case_merge_slotted(_root):
    with pytest.raises(land_resolvers._ConflictError, match="timed out"):
        land_resolvers._merge_slotted("a\n", "b\n", "c\n")


def _case_tracked(root):
    files, why = land_resolvers._tracked(root, ".")
    assert files is None
    assert "timed out" in why


def _case_driver(root):
    paths = []
    for name, text in (("base", b"a\n"), ("ours", b"b\n"), ("theirs", b"c\n")):
        p = root / name
        p.write_bytes(text)
        paths.append(str(p))
    rc = land_resolvers.driver("no-such-resolver", paths[0], paths[1], paths[2], "x.md")
    assert rc == 1
    return "timed out"


def _case_lease_dirty(root):
    assert lease_dirty._git(root, "status") is None


def _case_lease_pytest(root):
    with pytest.raises(SystemExit, match="timed out"):
        lease_pytest.toplevel(root)


def _case_head_tree(root):
    with pytest.raises(proof_cycle.CycleRefusedError, match="timed out"):
        proof_cycle.head_tree_of(root)


def _case_temp_probe(root):
    assert "timed out" in temp_probe.source_of("x", cwd=str(root))


def _case_land_run_git(root):
    done = land_run.git(root, "status")
    assert done.returncode != 0
    assert "timed out" in done.stderr


def _case_stages_list(root):
    with pytest.raises(land_run.StageReadError, match="timed out"):
        land_run._stages(root, "x")


def _case_status_paths(root):
    with pytest.raises(RuntimeError, match="timed out"):
        land_run._status_paths(root)


def _case_backup_ref_git(root):
    with pytest.raises(backup_ref.StepError, match="timed out"):
        backup_ref._git(root, ["rev-parse", "HEAD"], check=False)


def _case_commit_overlap(root):
    assert commit_overlap.warn(root, "x", ["a.py"]) == [
        "overlap check skipped: "
        + "git -C %s rev-parse --path-format=absolute --git-common-dir timed out after 10 s" % root
    ]


def _case_lease_snapshot(root):
    with pytest.raises(lease_snapshot.GitTimeoutError, match="timed out"):
        lease_snapshot.main_root(root)
    assert lease_snapshot.main(["write", str(root)]) == 1


def _case_worktree_commit(root):
    done = worktree_commit._git(root, "status")
    assert done.returncode != 0
    assert done.timed_out
    assert "timed out" in done.stderr


# (id, the argv word the hang matches, the case). A case that returns a string expects it on stderr or stdout.
CASES = [
    ("backup_ref._targets", "--show-toplevel", _case_backup_ref),
    ("host_temp.main_checkout", "--git-common-dir", _case_host_temp),
    ("i18n_lock._git", "status", _case_i18n_lock),
    ("land_followups._git", "status", _case_land_followups),
    ("land_migrations._git", "status", _case_land_migrations),
    ("land_phase.common_dir", "--git-common-dir", _case_land_phase),
    ("proof_cycle.green_sha", "--git-common-dir", _case_proof_cycle_green),
    ("land_preflight.dirty_submodules", "status", _case_land_preflight),
    ("land_resolvers._merge_file", "merge-file", _case_merge_file),
    ("land_resolvers._merge_slotted", "merge-file", _case_merge_slotted),
    ("land_resolvers._tracked", "ls-files", _case_tracked),
    ("land_resolvers.driver", "merge-file", _case_driver),
    ("lease_dirty._git", "status", _case_lease_dirty),
    ("lease_pytest._git", "--show-toplevel", _case_lease_pytest),
    ("proof_cycle.head_tree_of", "HEAD^{tree}", _case_head_tree),
    ("temp_probe.source_of", "grep", _case_temp_probe),
    ("worktree_land_run.git", "status", _case_land_run_git),
    ("worktree_land_run._stages", "ls-files", _case_stages_list),
    ("worktree_land_run._status_paths", "status", _case_status_paths),
    ("backup_ref._git", "rev-parse", _case_backup_ref_git),
    ("commit_overlap._main_root", "--git-common-dir", _case_commit_overlap),
    ("lease_snapshot._git", "--git-common-dir", _case_lease_snapshot),
    ("worktree_commit._git", "status", _case_worktree_commit),
]


@pytest.mark.parametrize(("word", "case"), [c[1:] for c in CASES], ids=[c[0] for c in CASES])
def test_a_hung_git_is_refused_by_name(repo, monkeypatch, capsys, word, case):
    monkeypatch.chdir(repo)
    seen = _hang(monkeypatch, word)
    expect = case(repo)
    assert seen, "the case never reached its git call"
    if expect:
        out = capsys.readouterr()
        assert expect in out.err + out.out


def test_a_hung_cat_file_is_a_stage_read_error(repo, monkeypatch):
    """The second git call of `_stages` (cat-file of each listed stage) is bounded too."""
    listing = b"100644 " + b"0" * 40 + b" 2\tx\0"

    def fake(argv, *args, **kwargs):
        if argv[:2] == ["git", "ls-files"]:
            return subprocess.CompletedProcess(argv, 0, listing, b"")
        if argv[:2] == ["git", "cat-file"]:
            assert "timeout" in kwargs
            raise subprocess.TimeoutExpired(argv, kwargs["timeout"])
        return REAL_RUN(argv, *args, **kwargs)

    monkeypatch.setattr(subprocess, "run", fake)
    with pytest.raises(land_run.StageReadError, match="timed out"):
        land_run._stages(repo, "x")


def test_landing_status_names_an_unreadable_branch(repo, monkeypatch, capsys):
    policy = type(
        "P",
        (),
        {
            "read_landing_record": staticmethod(lambda _root: ({"path": str(repo)}, None)),
            "main_checkout": staticmethod(lambda root: root),
        },
    )
    monkeypatch.setattr(landing, "_policy", lambda: policy)
    _hang(monkeypatch, "--show-current")
    assert landing.cmd_status(repo) == 0
    out = capsys.readouterr().out
    status_line = out.splitlines()[0]
    assert "(branch unreadable:" in status_line
    assert "timed out" in status_line
    assert "(detached)" not in status_line


def test_queue_common_dir_names_a_hung_git(repo, monkeypatch):
    seen = _hang(monkeypatch, "--git-common-dir")
    with pytest.raises(RuntimeError, match="timed out after"):
        land_queue.common_dir(repo)
    assert seen


def test_queue_common_dir_reads_a_healthy_repo(repo):
    assert land_queue.common_dir(repo) == (repo / ".git").resolve()


def test_pick_resolve_stops_on_a_hung_git(repo, monkeypatch, capsys):
    monkeypatch.chdir(repo)
    _hang(monkeypatch, "CHERRY_PICK_HEAD")
    assert pick_resolve.run(3) == 1
    err = capsys.readouterr().err
    assert "STOP" in err
    assert "timed out" in err


def test_lease_problems_name_a_hung_trailer_parse(repo, monkeypatch):
    sha = REAL_RUN(
        ["git", "-C", str(repo), "rev-parse", "HEAD"], capture_output=True, text=True, check=True
    ).stdout.strip()
    monkeypatch.setattr(worktree_lease, "_plan_box_problems", lambda *_: [])
    _hang(monkeypatch, "interpret-trailers")
    found = worktree_lease._problems(repo, sha, repo)
    assert any("timed out" in p for p in found), found


def test_lease_snapshot_main_prints_the_refusal(repo, monkeypatch, capsys):
    _hang(monkeypatch, "--git-common-dir")
    assert lease_snapshot.main(["write", str(repo)]) == 1
    assert "refused: " in capsys.readouterr().err


def test_worktree_commit_refuses_a_hung_git(repo, monkeypatch, capsys):
    monkeypatch.chdir(repo)
    monkeypatch.setattr(
        worktree_commit.spike,
        "load_commit_policy",
        lambda: type("P", (), {"lease_root": staticmethod(lambda _c: str(repo))}),
    )
    (repo / "f.txt").write_text("x\n", encoding="utf-8")
    # The message rides the one path the tool takes from a file, `<git dir>/lease-msg/`.
    msg = repo / ".git" / worktree_commit.LEASE_MSG_DIR / "msg.txt"
    msg.parent.mkdir()
    msg.write_text("x\n", encoding="utf-8")
    _hang(monkeypatch, "add")
    assert worktree_commit.cmd_commit(["--msg", str(msg), "--", "f.txt"]) == 1
    assert "git add timed out" in capsys.readouterr().err


def test_refresh_patch_id_refuses_a_hung_git(repo, monkeypatch):
    _hang(monkeypatch, "patch-id")
    with pytest.raises(RuntimeError, match=r"patch-id failed.*timed out"):
        worktree_refresh._patch_id(repo, "HEAD")


def test_driver_names_a_hung_fallback_merge(repo, monkeypatch, capsys):
    _hang(monkeypatch, "merge-file")
    _case_driver(repo)
    err = capsys.readouterr().err
    assert "timed out" in err


# Controls: with git answering, each entry point reads what it read before.


def test_control_a_normal_call_is_unchanged(repo):
    done = git_bounded.run(
        ["git", "-C", str(repo), "rev-parse", "--git-dir"], capture_output=True, text=True
    )
    assert done.returncode == 0
    assert done.stdout.strip() == ".git"
    assert not done.timed_out
    raw = git_bounded.run(["git", "-C", str(repo), "rev-parse", "--git-dir"], capture_output=True)
    assert raw.stdout == b".git\n"


def test_control_entry_points_answer_with_git_alive(repo, monkeypatch):
    monkeypatch.chdir(repo)
    assert backup_ref._git(repo, ["rev-parse", "--git-dir"]).stdout.strip() == ".git"
    assert commit_overlap._main_root(repo) == repo.resolve()
    assert lease_snapshot.main_root(repo) == repo.resolve()
    assert worktree_commit._git(repo, "rev-parse", "--git-dir").stdout.strip() == ".git"
    assert land_phase.common_dir(repo) == repo / ".git"
    assert land_run._status_paths(repo) == []
    assert land_preflight.dirty_submodules(repo, []) == []
    assert len(proof_cycle.head_tree_of(repo)) == 40
    assert lease_pytest.toplevel(repo) == repo.resolve()
    assert land_resolvers._tracked(repo, ".") == ([], "")
    assert host_temp.main_checkout(repo) == repo.resolve()
    assert pick_resolve.pick_in_progress() is False
    assert temp_probe.source_of("nothing-names-this", cwd=str(repo)) == "-"
    assert worktree_refresh._patch_id(repo, "HEAD") == "", "an empty commit has no patch"


def test_control_timeout_result_shape():
    text = git_bounded.GitResult(["git"], 124, "", "git x timed out after 1 s", timed_out=True)
    assert git_bounded.stderr_text(text) == "git x timed out after 1 s"
    raw = git_bounded.GitResult(["git"], 124, b"", b"git x timed out after 1 s", timed_out=True)
    assert git_bounded.stderr_text(raw) == "git x timed out after 1 s"


# The class guard.

SUBPROCESS_CALLS = {"run", "check_output", "check_call", "call", "Popen"}


def _starts_with_git(argv, named, seen=frozenset()):
    """True when `argv` is a list or tuple whose first item is "git", also through `+`, and through a plain name assigned such a list in the same scope (`named`)."""
    while isinstance(argv, (ast.BinOp, ast.Name)):
        if isinstance(argv, ast.BinOp):
            argv = argv.left
            continue
        if argv.id in seen or argv.id not in named:
            return False
        return any(_starts_with_git(value, named, seen | {argv.id}) for value in named[argv.id])
    if isinstance(argv, (ast.List, ast.Tuple)) and argv.elts:
        first = argv.elts[0]
        return isinstance(first, ast.Constant) and first.value == "git"
    return False


def _argv_starts_with_git(call, named=None):
    argv = call.args[0] if call.args else None
    for kw in call.keywords:
        if kw.arg == "args":
            argv = kw.value
    return _starts_with_git(argv, named or {})


def _subprocess_names(tree):
    """Local names bound to a subprocess call by `from subprocess import run [as r]`."""
    return {
        (alias.asname or alias.name)
        for node in ast.walk(tree)
        if isinstance(node, ast.ImportFrom) and node.module == "subprocess"
        for alias in node.names
        if alias.name in SUBPROCESS_CALLS
    }


def _named_argvs(scope):
    """{name: [assigned values]} for every plain `name = value` directly in one scope (a function body, or the module outside its functions)."""
    named: dict[Any, Any] = {}
    stack = list(ast.iter_child_nodes(scope))
    while stack:
        node = stack.pop()
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda, ast.ClassDef)):
            continue
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name):
                    named.setdefault(target.id, []).append(node.value)
        stack.extend(ast.iter_child_nodes(node))
    return named


def _scoped_calls(tree):
    """[(call, {name: [assigned values]} of its enclosing function or module)] for every Call in the file."""
    out = []
    scopes = [
        tree,
        *(n for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))),
    ]
    for scope in scopes:
        named = _named_argvs(scope)
        stack = list(ast.iter_child_nodes(scope))
        while stack:
            node = stack.pop()
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            if isinstance(node, ast.Call):
                out.append((node, named))
            stack.extend(ast.iter_child_nodes(node))
    return sorted(out, key=lambda pair: (pair[0].lineno, pair[0].col_offset))


def _is_subprocess_call(node, direct):
    func = node.func
    if isinstance(func, ast.Attribute):
        return (
            func.attr in SUBPROCESS_CALLS
            and isinstance(func.value, ast.Name)
            and func.value.id == "subprocess"
        )
    return isinstance(func, ast.Name) and func.id in direct


def unrouted_git_calls(folder):
    """`file:line` of every subprocess call on a git argv in `folder` outside `git_bounded.py`, with or without `timeout=`: a `timeout=` alone leaves `TimeoutExpired` uncaught, so every git call goes through `git_bounded.run`."""
    return unbounded_git_calls(folder, any_call=True)


def unbounded_git_calls(folder, any_call=False):
    """`file:line` of every subprocess call on a git argv in `folder` with no `timeout=`; with `any_call`, of every one outside `git_bounded.py`.

    A call is `subprocess.<run|check_output|check_call|call|Popen>(...)` or the same name imported with `from subprocess import`; the argv is a literal list or tuple, a `+` chain on one, or a name assigned one in the same function (or module level).
    """
    found = []
    for path in sorted(pathlib.Path(folder).glob("*.py")):
        if any_call and path.name == "git_bounded.py":
            continue
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        direct = _subprocess_names(tree)
        for node, named in _scoped_calls(tree):
            if not _is_subprocess_call(node, direct):
                continue
            if _argv_starts_with_git(node, named) and (
                any_call or not any(k.arg == "timeout" for k in node.keywords)
            ):
                found.append("%s:%d" % (path.name, node.lineno))
    return found


def test_no_git_call_in_the_dev_package_is_unbounded():
    found = unbounded_git_calls(DEV)
    assert not found, (
        "git subprocess calls without timeout= (route them through git_bounded.run): %s"
        % ", ".join(found)
    )


def test_no_git_call_in_the_dev_package_bypasses_git_bounded():
    found = unrouted_git_calls(DEV)
    assert not found, "git subprocess calls outside git_bounded.run: %s" % ", ".join(found)


def test_control_the_scan_sees_a_bounded_but_unrouted_call(tmp_path):
    (tmp_path / "bad.py").write_text(
        "import subprocess\nsubprocess.run(['git', 'status'], timeout=5)\nsubprocess.run(['ls'])\n",
        encoding="utf-8",
    )
    (tmp_path / "git_bounded.py").write_text(
        "import subprocess\nsubprocess.run(['git', 'status'], timeout=5)\n", encoding="utf-8"
    )
    assert unrouted_git_calls(tmp_path) == ["bad.py:2"]
    assert unbounded_git_calls(tmp_path) == []


def test_control_the_scan_sees_an_unbounded_call(tmp_path):
    (tmp_path / "bad.py").write_text(
        "import subprocess\nsubprocess.run(['git', 'status'], check=False)\n"
        "subprocess.run(['git', *['a']] + ['b'])\n"
        "subprocess.run(['git', 'status'], timeout=5)\n"
        "subprocess.run(['ls'])\n",
        encoding="utf-8",
    )
    assert unbounded_git_calls(tmp_path) == ["bad.py:2", "bad.py:3"]


def test_control_the_scan_sees_popen_imported_names_and_named_argvs(tmp_path):
    (tmp_path / "bad.py").write_text(
        "import subprocess\n"
        "from subprocess import run, check_output as co\n"
        "subprocess.Popen(['git', 'status'])\n"
        "run(['git', 'log'])\n"
        "co(('git', 'log'))\n"
        "argv = ['git', 'fetch']\n"
        "subprocess.run(argv)\n"
        "subprocess.run(argv + ['x'], timeout=5)\n",
        encoding="utf-8",
    )
    assert unbounded_git_calls(tmp_path) == ["bad.py:3", "bad.py:4", "bad.py:5", "bad.py:7"]
    assert unrouted_git_calls(tmp_path) == [
        "bad.py:3",
        "bad.py:4",
        "bad.py:5",
        "bad.py:7",
        "bad.py:8",
    ]


def test_control_the_scan_ignores_non_git_variants(tmp_path):
    (tmp_path / "ok.py").write_text(
        "import subprocess\n"
        "from subprocess import run\n"
        "from os import system\n"
        "ls = ['ls', '-l']\n"
        "loop = loop2 = loop\n"
        "subprocess.Popen(['ls'])\n"
        "run(ls)\n"
        "def other():\n"
        "    ls = ['git', 'x']\n"
        "    return ls\n"
        "run(['git', 'status'], timeout=5)\n"
        "system(['git'])\n"
        "subprocess.run(unknown)\n"
        "subprocess.run(loop)\n",
        encoding="utf-8",
    )
    assert unbounded_git_calls(tmp_path) == []


@pytest.mark.parametrize(
    ("args", "hooked"),
    [
        (("commit", "-F", "m"), True),
        (("cherry-pick", "--continue"), True),
        (("-c", "core.editor=true", "cherry-pick", "--continue"), True),
        (("-C", "/x", "rebase", "--continue"), True),
        (("pull", "--ff-only"), True),
        (("--config-env", "core.x=VAR", "commit", "-m", "x"), True),
        (("--super-prefix", "sub/", "commit"), True),
        (("rev-parse", "-q", "--verify", "CHERRY_PICK_HEAD"), False),
        (("-C", "/x", "diff", "--name-only"), False),
        (("-c", "a=b", "show", ":2:f"), False),
        ((), False),
    ],
)
def test_bound_for_gives_the_hooked_bound_only_to_hook_running_subcommands(args, hooked):
    want = git_bounded.GIT_HOOKED_TIMEOUT_S if hooked else git_bounded.GIT_TIMEOUT_S
    assert git_bounded.bound_for(args) == want


@pytest.mark.parametrize(
    ("call", "hooked"),
    [
        (pick_resolve.pick_in_progress, False),
        (lambda: pick_resolve._git("-c", "core.editor=true", "cherry-pick", "--continue"), True),
        (lambda: land_run.git(".", "rev-parse", "HEAD"), False),
        (lambda: land_run.git(".", "commit", "-m", "x"), True),
    ],
)
def test_the_wrappers_pass_the_bound_of_their_subcommand(monkeypatch, call, hooked):
    seen = []

    def fake(argv, *, timeout, **_kwargs):
        seen.append(timeout)
        return git_bounded.GitResult(argv, 0, "", "")

    monkeypatch.setattr(git_bounded, "run", fake)
    call()
    want = git_bounded.GIT_HOOKED_TIMEOUT_S if hooked else git_bounded.GIT_TIMEOUT_S
    assert seen == [want]


# The package-wide scan: every git call under `rediacc_ci` (tests excluded) outside `dev/`, held by a shrink-only per-file count.

PACKAGE = DEV.parent
BASELINE = PACKAGE.parent / "config" / "git-bounded-baseline.json"


def unbounded_counts(root):
    """{path relative to `root`: count of git subprocess calls with no `timeout=`} for every non-test module under `root`, files at zero left out."""
    root = pathlib.Path(root)
    counts = {}
    for path in sorted(root.rglob("*.py")):
        rel = path.relative_to(root)
        if "tests" in rel.parts or path.name.startswith("test_"):
            continue
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        direct = _subprocess_names(tree)
        n = sum(
            1
            for node, named in _scoped_calls(tree)
            if _is_subprocess_call(node, direct)
            and _argv_starts_with_git(node, named)
            and not any(k.arg == "timeout" for k in node.keywords)
        )
        if n:
            counts[rel.as_posix()] = n
    return counts


def baseline_problems(found, baseline):
    """The refusals when `found` (counts now) breaks the shrink-only `baseline`: a new file, a grown count, a stale entry."""
    problems = []
    for path, n in sorted(found.items()):
        if path not in baseline:
            problems.append("new unbounded git call in %s (%d)" % (path, n))
        elif n > baseline[path]:
            problems.append("%s grew from %d to %d unbounded git calls" % (path, baseline[path], n))
    for path, n in sorted(baseline.items()):
        if path not in found:
            problems.append("stale baseline entry %s (now at zero): remove it" % path)
        elif found[path] < n:
            problems.append("%s shrank from %d to %d: lower its baseline" % (path, n, found[path]))
    return problems


def test_no_git_call_outside_the_baseline_is_unbounded():
    baseline = json.loads(BASELINE.read_text(encoding="utf-8"))["files"]
    problems = baseline_problems(unbounded_counts(PACKAGE), baseline)
    assert not problems, "route git calls through git_bounded.run:\n" + "\n".join(problems)


def test_control_the_package_scan_refuses_a_planted_unbounded_call(tmp_path):
    (tmp_path / "pkg").mkdir()
    (tmp_path / "pkg" / "bad.py").write_text(
        "import subprocess\nsubprocess.run(['git', 'status'])\n", encoding="utf-8"
    )
    (tmp_path / "pkg" / "good.py").write_text(
        "import subprocess\nsubprocess.run(['git', 'status'], timeout=5)\n", encoding="utf-8"
    )
    (tmp_path / "tests").mkdir()
    (tmp_path / "tests" / "t.py").write_text(
        "import subprocess\nsubprocess.run(['git', 'status'])\n", encoding="utf-8"
    )
    found = unbounded_counts(tmp_path)
    assert found == {"pkg/bad.py": 1}
    assert baseline_problems(found, {}) == ["new unbounded git call in pkg/bad.py (1)"]
    assert baseline_problems({"pkg/bad.py": 2}, {"pkg/bad.py": 1}) == [
        "pkg/bad.py grew from 1 to 2 unbounded git calls"
    ]
    assert baseline_problems({}, {"pkg/bad.py": 1}) == [
        "stale baseline entry pkg/bad.py (now at zero): remove it"
    ]
    assert baseline_problems(found, {"pkg/bad.py": 1}) == []
