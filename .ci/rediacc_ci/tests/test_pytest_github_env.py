"""quality/pytest_github_env.py and its place in check_pytest: the tests a change can have broken for a GitHub runner only run a second time with a runner's environment.

THE REAL MISS (run 52681473590, 2026-12-30): `pytest_slow_ratchet.py` began to read GITHUB_ACTIONS and the tests that import it, green here, were red on GitHub. `test_the_miss_of_30_december_is_red_here` holds that shape in a repository of its own, with the real pytest.

THE PLANTED DEFECTS: return EXIT_OK at the top of `runner_env_run`, and the miss passes. Drop its call from `run_impact` or `main`, and `test_both_green_paths_run_the_pass` reds.
"""

import inspect
import pathlib
import subprocess
import sys

import pytest

from rediacc_ci import check_pytest, paths
from rediacc_ci.quality import pytest_github_env as env_run

CLOSURES = {
    "t/test_own.py": ["m/plain.py"],
    "t/test_reader.py": ["m/reader.py"],
    "t/test_importer.py": ["m/other.py"],
    "t/test_apart.py": ["m/quiet.py"],
}


def _pick(changed, seconds=None, workers=1):
    return env_run.pick(changed, CLOSURES, lambda m: m == "m/reader.py", seconds or {}, workers)


def test_a_changed_test_and_the_importers_of_a_changed_module_are_picked():
    assert _pick(["t/test_own.py", "m/reader.py", "m/other.py"]).files == [
        "t/test_importer.py",
        "t/test_own.py",
        "t/test_reader.py",
    ]


def test_control_a_change_no_test_imports_picks_nothing():
    picked = _pick(["docs/a.md", "m/unread.py"])
    assert (picked.files, picked.left, picked.left_importers) == ([], [], 0)


def test_the_bound_keeps_the_env_readers_and_names_what_it_leaves():
    full = env_run.BUDGET_S
    seconds = {"t/test_reader.py": full - 5, "t/test_importer.py": 6.0, "t/test_own.py": 5.0}
    picked = _pick(["t/test_own.py", "m/reader.py", "m/other.py"], seconds)
    assert picked.files == ["t/test_own.py", "t/test_reader.py"]
    assert (picked.left, picked.left_importers) == ([], 1)
    over = _pick(["m/reader.py"], {"t/test_reader.py": full + 1})
    assert (over.files, over.left) == ([], ["t/test_reader.py"])
    assert _pick(["m/reader.py"], {"t/test_reader.py": full + 1}, workers=2).files == [
        "t/test_reader.py"
    ]


@pytest.mark.parametrize(
    ("source", "reads"),
    [
        ('os.environ.get("GITHUB_ACTIONS")', True),
        ("env['CI'] == 'true'", True),
        ("# runs in CI on GITHUB_ACTIONS", False),
        ('x = "CI_RUNNER_CORES"', False),
    ],
)
def test_a_module_reads_the_runner_when_it_holds_the_name_as_a_literal(source, reads):
    assert env_run.reads_runner_env(source) is reads


def test_the_real_ratchet_counts_as_a_reader():
    source = paths.repo_root() / ".ci/rediacc_ci/quality/pytest_slow_ratchet.py"
    assert env_run.reads_runner_env(source.read_text(encoding="utf-8"))


def test_the_environment_is_a_runners_and_never_claims_a_hosted_machine(tmp_path):
    env = env_run.runner_env({"PATH": "/bin", "RUNNER_ENVIRONMENT": "github-hosted"}, tmp_path)
    assert (env["CI"], env["GITHUB_ACTIONS"], env["PATH"]) == ("true", "true", "/bin")
    # infra/apt_mirror.py changes the machine's apt sources when it reads github-hosted here.
    assert "RUNNER_ENVIRONMENT" not in env
    assert all(pathlib.Path(env[name]).is_file() for name in env_run.COMMAND_FILES)


def _git(repo: pathlib.Path, *args: str) -> None:
    subprocess.run(
        ["git", "-C", str(repo), "-c", "user.name=f", "-c", "user.email=f@example.invalid", *args],
        check=True,
        capture_output=True,
    )


@pytest.fixture
def pushed(tmp_path: pathlib.Path, monkeypatch) -> pathlib.Path:
    """A repository whose pushed tip holds a module, its test and a test that imports nothing."""
    repo = tmp_path / "repo"
    (repo / "t").mkdir(parents=True)
    (repo / "pyproject.toml").write_text(
        '[tool.pytest.ini_options]\ntestpaths = ["t"]\npythonpath = ["."]\n', encoding="utf-8"
    )
    (repo / ".gitignore").write_text(".ci/cache\n__pycache__\n.pytest_cache\n", encoding="utf-8")
    (repo / "limit_mod.py").write_text("def limit():\n    return 10\n", encoding="utf-8")
    (repo / "t/test_limit.py").write_text(
        "import limit_mod\n\n\ndef test_limit():\n    assert limit_mod.limit() == 10\n",
        encoding="utf-8",
    )
    (repo / "t/test_apart.py").write_text(
        'import os\n\n\ndef test_apart():\n    assert os.environ.get("CI") != "true"\n',
        encoding="utf-8",
    )
    _git(repo, "init", "-q", "-b", "main")
    _git(repo, "add", "-A")
    _git(repo, "commit", "-qm", "pushed")
    _git(repo, "update-ref", "refs/remotes/origin/main", "HEAD")
    for name in ("CI", "GITHUB_ACTIONS"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr(check_pytest, "jobs", lambda: 1)
    return repo


def _run(repo: pathlib.Path) -> int:
    pytest_bin = str(pathlib.Path(sys.executable).parent / "pytest")
    junit = repo / ".ci/cache/quality-pytest/junit.xml"
    junit.parent.mkdir(parents=True, exist_ok=True)
    code, out = check_pytest.run_pytest(
        pytest_bin, repo, ["-p", "no:cacheprovider", "--junitxml", str(junit)]
    )
    assert code == 0, "the suite must be green here first:\n" + out
    return check_pytest.runner_env_run(pytest_bin, repo, junit)


def test_the_miss_of_30_december_is_red_here(pushed, capfd):
    (pushed / "limit_mod.py").write_text(
        "import os\n\n\ndef limit():\n"
        '    return 12.5 if os.environ.get("GITHUB_ACTIONS") == "true" else 10\n',
        encoding="utf-8",
    )
    _git(pushed, "commit", "-qam", "the limit reads the runner")
    assert _run(pushed) == check_pytest.EXIT_FAIL
    told = capfd.readouterr()
    assert "t/test_limit.py" in told.err
    assert "CI=true GITHUB_ACTIONS=true" in told.err


def test_control_a_change_that_reads_no_runner_is_green_and_leaves_the_other_test_alone(
    pushed, capfd
):
    # t/test_apart.py would fail under CI=true; it imports nothing that changed, so it does not run.
    (pushed / "limit_mod.py").write_text("def limit():\n    return 5 + 5\n", encoding="utf-8")
    _git(pushed, "commit", "-qam", "same limit")
    assert _run(pushed) == check_pytest.EXIT_OK
    assert "1 test(s) of 1 file(s) also pass" in capfd.readouterr().out


def test_control_a_ci_run_has_the_environment_already(pushed, monkeypatch):
    monkeypatch.setenv("CI", "true")
    monkeypatch.setattr(check_pytest, "run_pytest", lambda *_a, **_k: pytest.fail("ran again"))
    assert check_pytest.runner_env_run("pytest", pushed, pushed / "absent.xml") == 0


def test_a_red_run_is_not_what_the_pass_measures_from(pushed, monkeypatch):
    """A red run ends before the pass, so what it judged was never seen with a runner's environment."""
    asked = []
    monkeypatch.setattr(check_pytest, "last_green_base", lambda _root: "GREEN")
    monkeypatch.setattr(
        check_pytest.pytest_impact, "change_set", lambda _root, base: asked.append(base)
    )
    check_pytest.runner_env_run("pytest", pushed, pushed / "absent.xml")
    assert asked == ["GREEN"]


@pytest.mark.parametrize("path", [check_pytest.main, check_pytest.run_impact])
def test_both_green_paths_run_the_pass(path):
    source = inspect.getsource(path)
    assert source.count("runner_env_run(pytest_bin, root, junit_path, basis) != 0") == 1
    assert source.index("runner_env_run(") < source.rindex("write_scope(")
