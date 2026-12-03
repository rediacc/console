"""`rediacc_ci.pytest_lease_reexec`: a pytest started past the session wrapper re-execs through the core lease when it asks for xdist workers.

WHAT IS AT RISK. 93 pytest calls a day (2026-12-03) ran `<venv python> -m pytest -n auto` or the real pytest binary, skipped the wrapper, and took every core unleased. The plugin must lease those, and must leave alone what is already leased, a serial run, an xdist worker and an in-process `pytest.main`.

The decision is tested as a pure function; the exec is tested end to end in a temp project whose conftest loads the plugin, with a probe test that records the worker count and the lease variables, over a pool in a temp directory. The control is the same project without the plugin, which takes the width it asked for.
"""

from __future__ import annotations

import ast
import json
import os
import pathlib
import subprocess
import sys

import pytest

from rediacc_ci import core_lease, paths, pytest_lease_reexec

ROOT = paths.repo_root()
ANSWER_S = 120.0

PROBE = """
import json, os

def test_probe():
    with open({out!r}, "a", encoding="utf-8") as fh:
        fh.write(json.dumps({{
            "held": os.environ.get("CI_CORE_LEASE_HELD"),
            "cores": os.environ.get("CI_RUNNER_CORES"),
            "workers": os.environ.get("PYTEST_XDIST_WORKER_COUNT"),
        }}) + "\\n")
"""


def _real() -> pathlib.Path:
    real = pathlib.Path(sys.executable).parent / "pytest"
    assert real.is_file(), "no pytest script beside %s" % sys.executable
    assert os.access(real, os.X_OK), real
    return real


# --------------------------------------------------------------------------- the decision


def _decide(args, *, argv=None, env=None):
    environ = {} if env is None else env
    return pytest_lease_reexec.reexec_argv(
        list(args),
        ["pytest", *args] if argv is None else argv,
        environ,
        sys.executable,
        "/lease/core_lease.py",
    )


def test_an_unleased_xdist_run_reexecs_through_the_pytest_verb():
    _real()
    got = _decide(["-n", "auto", "tests"])
    assert got is not None
    assert got[1:4] == ["/lease/core_lease.py", "pytest", "--real"]
    assert got[-3:] == ["--", "-n", "auto", "tests"][-3:]
    assert got[got.index("--") + 1 :] == ["-n", "auto", "tests"]


def test_a_n_in_pytest_addopts_counts():
    _real()
    assert _decide(["tests"], env={"PYTEST_ADDOPTS": "-n 4"}) is not None


@pytest.mark.parametrize(
    ("args", "env", "argv"),
    [
        (["tests"], {}, None),
        (["-n", "0", "tests"], {}, None),
        (["-n", "4"], {core_lease.HELD_ENV: "1"}, None),
        (["-n", "4"], {"PYTEST_XDIST_WORKER": "gw0"}, None),
        (["-n", "4"], {"CI": "true"}, None),
        (["-n", "4"], {}, ["python", "-c", "pytest.main(...)"]),
    ],
    ids=["serial", "n0", "held", "xdist-worker", "ci", "in-process"],
)
def test_runs_that_stay_as_they_are(args, env, argv):
    assert _decide(args, env=env, argv=argv) is None


# --------------------------------------------------------------------------- end to end


def _project(tmp_path: pathlib.Path, *, plugin: bool) -> tuple[pathlib.Path, pathlib.Path]:
    project = tmp_path / ("with" if plugin else "without")
    project.mkdir()
    out = project / "probe.jsonl"
    (project / "pyproject.toml").write_text(
        '[tool.pytest.ini_options]\naddopts = "-p no:cacheprovider"\n', encoding="utf-8"
    )
    (project / "conftest.py").write_text(
        'pytest_plugins = ["rediacc_ci.pytest_lease_reexec"]\n' if plugin else "\n",
        encoding="utf-8",
    )
    (project / "test_probe.py").write_text(PROBE.format(out=str(out)), encoding="utf-8")
    return project, out


def _run(
    project: pathlib.Path, args: list[str], tmp_path: pathlib.Path, **extra: str
) -> subprocess.CompletedProcess[str]:
    drop = {
        core_lease.HELD_ENV,
        core_lease.ENV,
        "PYTEST_ADDOPTS",
        "CI",
        "PYTEST_XDIST_WORKER",
        "PYTEST_XDIST_WORKER_COUNT",
    }
    env = {k: v for k, v in os.environ.items() if k not in drop}
    env["PYTHONPATH"] = str(ROOT / ".ci")
    env[core_lease.DIR_ENV] = str(tmp_path / "pool")
    env[core_lease.TOKENS_ENV] = "1"
    env.update(extra)
    return subprocess.run(
        [sys.executable, "-m", "pytest", "-q", *args],
        cwd=project,
        capture_output=True,
        text=True,
        env=env,
        timeout=ANSWER_S,
        check=False,
    )


def _probe(out: pathlib.Path) -> dict[str, str | None]:
    rows = [json.loads(line) for line in out.read_text(encoding="utf-8").splitlines()]
    assert len(rows) == 1, rows
    return rows[0]


def test_a_bypassing_xdist_run_takes_its_width_from_the_pool(tmp_path):
    _real()
    project, out = _project(tmp_path, plugin=True)
    done = _run(project, ["-n", "2"], tmp_path)
    assert done.returncode == 0, (done.stdout, done.stderr)
    got = _probe(out)
    assert got == {"held": "1", "cores": "1", "workers": "1"}, got


def test_control_without_the_plugin_the_run_takes_what_it_asked(tmp_path):
    _real()
    project, out = _project(tmp_path, plugin=False)
    done = _run(project, ["-n", "2"], tmp_path)
    assert done.returncode == 0, (done.stdout, done.stderr)
    got = _probe(out)
    assert got == {"held": None, "cores": None, "workers": "2"}, got


def test_a_serial_run_is_not_reexecd(tmp_path):
    _real()
    project, out = _project(tmp_path, plugin=True)
    done = _run(project, [], tmp_path)
    assert done.returncode == 0, (done.stdout, done.stderr)
    assert _probe(out) == {"held": None, "cores": None, "workers": None}


def test_an_enclosing_grant_is_not_leased_twice(tmp_path):
    _real()
    project, out = _project(tmp_path, plugin=True)
    done = _run(project, ["-n", "2"], tmp_path, **{core_lease.HELD_ENV: "1", core_lease.ENV: "7"})
    assert done.returncode == 0, (done.stdout, done.stderr)
    assert _probe(out) == {"held": "1", "cores": "7", "workers": "2"}


def test_an_unusable_pool_runs_at_the_asked_width(tmp_path):
    _real()
    project, out = _project(tmp_path, plugin=True)
    blocker = tmp_path / "file"
    blocker.write_text("", encoding="utf-8")
    done = _run(project, ["-n", "2"], tmp_path, **{core_lease.DIR_ENV: str(blocker / "pool")})
    assert done.returncode == 0, (done.stdout, done.stderr)
    assert _probe(out) == {"held": None, "cores": None, "workers": "2"}


# --------------------------------------------------------------------------- the wiring


def test_the_root_conftest_loads_the_plugin():
    tree = ast.parse((ROOT / "conftest.py").read_text(encoding="utf-8"))
    plugins: list[str] = []
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(
            isinstance(t, ast.Name) and t.id == "pytest_plugins" for t in node.targets
        ):
            plugins = list(ast.literal_eval(node.value))
    assert "rediacc_ci.pytest_lease_reexec" in plugins, plugins
