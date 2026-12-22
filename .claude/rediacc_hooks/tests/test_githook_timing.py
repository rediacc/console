"""The git hooks' rows in the hook ledger (`githooks.record_hook_run`, the section "the hook ledger" there).

REAL COMMITS in a throwaway repository whose `core.hooksPath` is the real hooks directory, its ledger named by the git config key `githooks.LEDGER_CONFIG_KEY` (a fixture is not this checkout's own store, so without the key it records nothing). Before the section existed a commit appended no row anywhere: the tool-hook chains were the ledger's only writers.

THE CONTROLS: a ledger that cannot be written leaves the commit's exit code what it was, admitted and refused alike, and says so on stderr; a fixture with no key writes no row; `reference-transaction`, which git runs for every ref update, writes none.
"""

from __future__ import annotations

import importlib.util
import json
import os
import pathlib
import subprocess
import sys

import pytest

REPO_ROOT = pathlib.Path(__file__).resolve().parents[3]
HOOKS = REPO_ROOT / ".claude" / "rediacc_hooks" / "git"
GIT_ENV = {
    "GIT_AUTHOR_NAME": "t",
    "GIT_AUTHOR_EMAIL": "t@example.invalid",
    "GIT_COMMITTER_NAME": "t",
    "GIT_COMMITTER_EMAIL": "t@example.invalid",
    "GIT_CONFIG_GLOBAL": "/dev/null",
    "GIT_CONFIG_SYSTEM": "/dev/null",
}
STRIP = ("COMMIT_POLICY_OK", "GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE")
BODY = "chore(x): a subject\n\nA body paragraph.\n"
PRE_COMMIT_STEPS = {"lease", "land_pick", "lint", "doc_regions", "artifacts"}


def _load(name: str, path: pathlib.Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None, path
    assert spec.loader is not None, path
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


GH = _load("githooks_timing_under_test", HOOKS / "githooks.py")


def _env() -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if k not in STRIP}
    env.update(GIT_ENV)
    return env


def _git(cwd, *args, check=True):
    return subprocess.run(
        ["git", *args], cwd=str(cwd), env=_env(), capture_output=True, text=True, check=check
    )


def _commit(repo: pathlib.Path, name: str, message: str = BODY):
    (repo / name).write_text(name + "\n", encoding="utf-8")
    _git(repo, "add", "--", name)
    return _git(
        repo,
        "-c",
        "core.hooksPath=%s" % HOOKS,
        "commit",
        "-q",
        "--no-gpg-sign",
        "-m",
        message,
        "--",
        name,
        check=False,
    )


def _rows(path: pathlib.Path) -> list[dict]:
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]


@pytest.fixture
def repo(tmp_path):
    root = tmp_path / "repo"
    root.mkdir()
    # Seeded and branched with no hooks (the hooks path is set per commit below), so the one-branch rule meets an existing `MMDD-N` branch rather than its creation.
    _git(root, "init", "-q", "-b", "main")
    (root / "seed.txt").write_text("seed\n", encoding="utf-8")
    _git(root, "add", "--", "seed.txt")
    _git(root, "commit", "-q", "--no-gpg-sign", "-m", "seed", "--", "seed.txt")
    _git(root, "switch", "-q", "-c", "1209-1")
    return root


def test_a_commit_appends_one_row_per_commit_hook(repo, tmp_path):
    """Red before the ledger section: no row. Green: pre-commit, commit-msg and post-commit, each with its chain, rc, milliseconds, steps and tree kind, and no reference-transaction row."""
    ledger = tmp_path / "ledger" / "chains.jsonl"
    _git(repo, "config", GH.LEDGER_CONFIG_KEY, str(ledger))
    done = _commit(repo, "a.txt")
    assert done.returncode == 0, done.stderr
    rows = _rows(ledger)
    assert [r["chain"] for r in rows] == ["git:pre-commit", "git:commit-msg", "git:post-commit"]
    for row in rows:
        assert row["rc"] == 0
        assert isinstance(row["ms"], float)
        assert row["ms"] > 0
        assert isinstance(row["process_ms"], float)
        assert row["process_ms"] >= row["ms"] - 20
        assert row["tree"] == "main"
        assert row["refused_by"] is None
        assert row["session"] is None
        assert row["crashed"] == []
        assert set(row) >= {"slow", "timed_out", "ts", "steps"}
    assert set(rows[0]["steps"]) == PRE_COMMIT_STEPS
    assert all(isinstance(v, float) for v in rows[0]["steps"].values())
    assert set(rows[1]["steps"]) >= {"ident"}
    assert set(rows[2]["steps"]) == {"backup"}


def test_a_refused_commit_records_its_rc(repo, tmp_path):
    """A [hotfix] off `main` is refused by commit-msg; its row carries rc 1 and no post-commit row follows."""
    ledger = tmp_path / "chains.jsonl"
    _git(repo, "config", GH.LEDGER_CONFIG_KEY, str(ledger))
    done = _commit(repo, "a.txt", "fix(x): a subject [hotfix]\n\nA body.\n")
    assert done.returncode != 0
    assert "[hotfix] is for commits on `main`" in done.stderr
    rows = _rows(ledger)
    assert [(r["chain"], r["rc"]) for r in rows] == [("git:pre-commit", 0), ("git:commit-msg", 1)]


@pytest.mark.parametrize("refused", [False, True])
def test_a_failed_ledger_write_leaves_the_exit_code(repo, tmp_path, refused):
    """CONTROL: the ledger's parent is a regular file, so every append fails; the commit's exit code is what it is with a writable ledger, and stderr names the failure."""
    blocker = tmp_path / "not-a-dir"
    blocker.write_text("x\n", encoding="utf-8")
    _git(repo, "config", GH.LEDGER_CONFIG_KEY, str(blocker / "chains.jsonl"))
    message = "fix(x): a subject [hotfix]\n\nA body.\n" if refused else BODY
    done = _commit(repo, "a.txt", message)
    assert (done.returncode != 0) is refused, done.stderr
    assert "hook ledger row for pre-commit not written" in done.stderr
    assert "hook ledger row for commit-msg not written" in done.stderr
    assert ("post-commit not written" in done.stderr) is not refused


def test_a_fixture_without_the_key_records_nothing(repo, tmp_path):
    """CONTROL: a repository that is not this checkout's own store and names no ledger appends nowhere, and the commit says nothing about it."""
    done = _commit(repo, "a.txt")
    assert done.returncode == 0, done.stderr
    assert "hook ledger" not in done.stderr
    assert not list(tmp_path.rglob("*.jsonl"))
    assert _git(repo, "config", "--get", GH.LEDGER_CONFIG_KEY, check=False).returncode == 1


@pytest.mark.parametrize(
    ("reason", "kind"), [("landing", "landing"), ("proof", "proof"), (None, "other")]
)
def test_a_linked_tree_answers_its_lock_reason(repo, tmp_path, reason, kind):
    """The tree kind is the lock reason of the linked tree: `landing` and `proof` as the landing verb and the proof tree lock, an unlocked linked tree `other`."""
    linked = tmp_path / "linked"
    lock = ["--lock", "--reason", reason] if reason else []
    _git(repo, "worktree", "add", "-q", "--detach", *lock, str(linked))
    ledger = tmp_path / "chains.jsonl"
    _git(repo, "config", GH.LEDGER_CONFIG_KEY, str(ledger))
    done = _commit(linked, "b.txt")
    assert done.returncode == 0, done.stderr
    assert {r["tree"] for r in _rows(ledger)} == {kind}


def test_exit_code_mirrors_the_interpreter():
    assert GH._exit_code(SystemExit(None)) == 0
    assert GH._exit_code(SystemExit(3)) == 3
    assert GH._exit_code(SystemExit("message")) == 1
    assert GH._exit_code(RuntimeError("x")) == 1


def test_only_the_recorded_hooks_write():
    assert "reference-transaction" not in GH.RECORDED_HOOKS
    assert GH.record_hook_run("reference-transaction", 0, 0.0, []) is False


def test_the_spelled_writer_matches_dispatch(tmp_path):
    """`githooks.LEDGER_REL` and `githooks.append_ledger` are dispatch's, spelled so a hook never imports the guard chain: the same path and byte-identical lines."""
    dispatch = _load(
        "dispatch_timing_parity", REPO_ROOT / ".claude" / "rediacc_hooks" / "dispatch.py"
    )
    assert dispatch.LEDGER_REL == GH.LEDGER_REL
    record = {
        "chain": "git:pre-commit",
        "rc": 0,
        "ms": 1.5,
        "steps": {"lint": 0.5},
        "session": None,
    }
    ours, theirs = tmp_path / "a" / "ours.jsonl", tmp_path / "b" / "theirs.jsonl"
    GH.append_ledger(ours, record)
    dispatch.append_ledger(theirs, record)
    assert ours.read_bytes() == theirs.read_bytes()


def test_process_ms_reads_this_process():
    got = GH.process_ms()
    assert got is not None
    assert got > 0


def test_process_ms_is_null_when_procfs_is_absent(monkeypatch, tmp_path):
    monkeypatch.setattr(GH, "PROCFS_ROOT", str(tmp_path / "no-procfs"))
    assert GH.process_ms() is None


def test_process_ms_is_null_when_procfs_is_unparseable(monkeypatch, tmp_path):
    (tmp_path / "self").mkdir()
    (tmp_path / "self" / "stat").write_text("garbage", encoding="ascii")
    (tmp_path / "uptime").write_text("100.0 50.0\n", encoding="ascii")
    monkeypatch.setattr(GH, "PROCFS_ROOT", str(tmp_path))
    assert GH.process_ms() is None


def test_process_ms_reads_the_named_procfs_root(monkeypatch, tmp_path):
    fields = (
        ["S"] + ["0"] * 18 + ["1000"]
    )  # field 22 (starttime) is the 20th after the command name
    (tmp_path / "self").mkdir()
    (tmp_path / "self" / "stat").write_text(
        "1 (a b) " + " ".join(fields) + " 0\n", encoding="ascii"
    )
    (tmp_path / "uptime").write_text("100.0 50.0\n", encoding="ascii")
    monkeypatch.setattr(GH, "PROCFS_ROOT", str(tmp_path))
    hertz = os.sysconf("SC_CLK_TCK")
    assert GH.process_ms() == round((100.0 - 1000 / hertz) * 1000, 1)


def test_start_ticks_reads_the_named_procfs_root(monkeypatch, tmp_path):
    fields = ["S"] + ["0"] * 18 + ["4242"]
    (tmp_path / "77").mkdir()
    (tmp_path / "77" / "stat").write_text(
        "77 (a ) b) " + " ".join(fields) + " 0\n", encoding="ascii"
    )
    monkeypatch.setattr(GH, "PROCFS_ROOT", str(tmp_path))
    assert GH._start_ticks(77) == 4242


def test_start_ticks_is_zero_when_procfs_is_absent(monkeypatch, tmp_path):
    monkeypatch.setattr(GH, "PROCFS_ROOT", str(tmp_path / "no-procfs"))
    assert GH._start_ticks(os.getpid()) == 0


def test_start_ticks_is_zero_when_the_stat_is_unparseable(monkeypatch, tmp_path):
    (tmp_path / "77").mkdir()
    (tmp_path / "77" / "stat").write_text("garbage", encoding="ascii")
    monkeypatch.setattr(GH, "PROCFS_ROOT", str(tmp_path))
    assert GH._start_ticks(77) == 0


def test_git_hook_rows_stay_out_of_the_guard_budgets():
    path = pathlib.Path(__file__).resolve().parents[2] / "hooks" / "stop" / "wl_hookreport.py"
    spec = importlib.util.spec_from_file_location("wl_hookreport_git_rows", path)
    assert spec is not None
    assert spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    rows = [
        {"chain": "git:pre-commit", "ms": 500},
        {"chain": "pre-bash", "ms": 20},
        {"chain": mod.STOP_CHAIN, "ms": 900},
    ]
    assert [r["chain"] for r in mod.guard_rows(rows)] == ["pre-bash"]
