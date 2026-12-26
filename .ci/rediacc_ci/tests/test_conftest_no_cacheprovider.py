"""`-p no:cacheprovider` must run the tests, not stop at "no tests ran" (finding a2388ac0).

pyproject's `cache_dir` is registered only by the cacheprovider plugin and `--strict-config` rejects an unregistered ini key, so the repo conftest registers an inert one when the plugin is off.
"""

import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[3]


def _run(tmp_path: pathlib.Path, *flags: str) -> subprocess.CompletedProcess[str]:
    (tmp_path / "test_tiny.py").write_text("def test_a():\n    pass\n\n\ndef test_b():\n    pass\n")
    (tmp_path / "pytest.ini").write_text(
        "[pytest]\\ncache_dir = .c\\naddopts = --strict-config\\n".replace("\\n", "\n")
    )
    (tmp_path / "conftest.py").write_text(
        "import importlib.util\n"
        f"_s = importlib.util.spec_from_file_location('repo_conftest', {str(ROOT / 'conftest.py')!r})\n"
        "def pytest_addoption(parser, pluginmanager):\n"
        "    import sys\n"
        f"    sys.path[:0] = [{str(ROOT / '.ci')!r}]\n"
        "    m = importlib.util.module_from_spec(_s); _s.loader.exec_module(m)\n"
        "    m.pytest_addoption(parser, pluginmanager)\n"
    )
    return subprocess.run(
        [
            sys.executable,
            "-m",
            "pytest",
            "-p",
            "no:xdist",
            "-p",
            "no:randomly",
            *flags,
            str(tmp_path),
        ],
        capture_output=True,
        text=True,
        cwd=tmp_path,
        check=False,
    )


def test_tests_run_without_cacheprovider(tmp_path: pathlib.Path) -> None:
    r = _run(tmp_path, "-p", "no:cacheprovider")
    assert "2 passed" in r.stdout, r.stdout + r.stderr
    assert "Unknown config option" not in r.stdout + r.stderr


def test_control_with_cacheprovider(tmp_path: pathlib.Path) -> None:
    r = _run(tmp_path)
    assert "2 passed" in r.stdout, r.stdout + r.stderr
