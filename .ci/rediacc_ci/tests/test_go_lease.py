"""`.ci/rediacc_ci/go_lease.py`: a `go build|test|vet|install` takes its width from the machine-wide core lease.

WHAT IS AT RISK. Go sizes `-p` and GOMAXPROCS to every core, and one `go test ./...` in private/renet was measured at 20 linkers and 16 cores (2026-12-03). The shim must cap both to the grant, under an enclosing grant (a runner gate) and when it leases for itself, and it must never stop a go call from running: a non-building verb, an unusable pool and a full pool all still run go.

Each case runs the real script by path, as the installed shim does, against a fake `go` that prints its argv and environment, over a pool in a temp directory with `CI_CORE_LEASE_HELD` and `CI_RUNNER_CORES` removed, so neither the real pool nor an enclosing grant leaks in.
"""

from __future__ import annotations

import json
import os
import pathlib
import subprocess
import sys
import time
from typing import Any

from rediacc_ci import core_lease

SCRIPT = pathlib.Path(core_lease.__file__).resolve().parent / "go_lease.py"
LEASE = pathlib.Path(core_lease.__file__).resolve()
ANSWER_S = 20.0

FAKE_GO = """#!{python}
import json, os, subprocess, sys
free = None
if os.environ.get("FAKE_GO_PROBE_FREE"):
    free = int(subprocess.run([sys.executable, {lease!r}, "free"], capture_output=True, text=True, check=True).stdout)
print(json.dumps({{
    "argv": sys.argv[1:],
    "gomaxprocs": os.environ.get("GOMAXPROCS"),
    "cores": os.environ.get("CI_RUNNER_CORES"),
    "held": os.environ.get("CI_CORE_LEASE_HELD"),
    "free": free,
}}))
"""


def _fake_go(tmp_path: pathlib.Path) -> pathlib.Path:
    go = tmp_path / "fake-go"
    go.write_text(FAKE_GO.format(python=sys.executable, lease=str(LEASE)), encoding="utf-8")
    go.chmod(0o755)
    return go


def _env(pool: pathlib.Path, tokens: int, **extra: str) -> dict[str, str]:
    drop = {core_lease.HELD_ENV, core_lease.ENV, "GOMAXPROCS", "GOFLAGS", "CI"}
    env = {k: v for k, v in os.environ.items() if k not in drop}
    env[core_lease.DIR_ENV] = str(pool)
    env[core_lease.TOKENS_ENV] = str(tokens)
    env.update(extra)
    return env


def _run(
    tmp_path: pathlib.Path,
    args: list[str],
    *,
    tokens: int = 4,
    env_extra: dict[str, str] | None = None,
    pool: pathlib.Path | None = None,
    flags: tuple[str, ...] = (),
) -> tuple[dict[str, Any], str]:
    go = _fake_go(tmp_path)
    pool = pool if pool is not None else tmp_path / "pool"
    done = subprocess.run(
        [sys.executable, str(SCRIPT), "--real", str(go), *flags, "--", *args],
        capture_output=True,
        text=True,
        env=_env(pool, tokens, **(env_extra or {})),
        timeout=ANSWER_S,
        check=False,
    )
    assert done.returncode == 0, (done.returncode, done.stdout, done.stderr)
    return json.loads(done.stdout.strip().splitlines()[-1]), done.stderr


def _p_value(argv: list[str]) -> str | None:
    for i, arg in enumerate(argv):
        if arg == "-p" and i + 1 < len(argv):
            return argv[i + 1]
        if arg.startswith("-p="):
            return arg.split("=", 1)[1]
    return None


# --------------------------------------------------------------------------- under an enclosing grant


def test_an_enclosing_grant_caps_an_explicit_p_and_gomaxprocs(tmp_path):
    got, _ = _run(
        tmp_path,
        ["test", "-p", "24", "./..."],
        env_extra={core_lease.HELD_ENV: "1", core_lease.ENV: "3"},
    )
    assert _p_value(got["argv"]) == "3", got
    assert got["gomaxprocs"] == "3", got
    assert got["argv"][0] == "test", got
    assert got["argv"][-1] == "./...", got


def test_an_enclosing_grant_adds_p_when_none_is_given(tmp_path):
    got, _ = _run(
        tmp_path,
        ["build", "./..."],
        env_extra={core_lease.HELD_ENV: "1", core_lease.ENV: "5"},
    )
    assert got["argv"] == ["build", "-p=5", "./..."], got
    assert got["gomaxprocs"] == "5", got


def test_a_narrower_ask_than_the_grant_stays_narrower(tmp_path):
    """Control for the cap: the grant is a ceiling, never a floor."""
    got, _ = _run(
        tmp_path,
        ["vet", "-p=2", "./..."],
        env_extra={core_lease.HELD_ENV: "1", core_lease.ENV: "8", "GOMAXPROCS": "1"},
    )
    assert _p_value(got["argv"]) == "2", got
    assert got["gomaxprocs"] == "1", got


def test_a_p_in_goflags_is_capped_too(tmp_path):
    got, _ = _run(
        tmp_path,
        ["test", "./..."],
        env_extra={core_lease.HELD_ENV: "1", core_lease.ENV: "8", "GOFLAGS": "-p=2 -count=1"},
    )
    assert _p_value(got["argv"]) == "2", got


def test_flags_after_args_are_left_to_the_test_binary(tmp_path):
    got, _ = _run(
        tmp_path,
        ["test", "./pkg", "-args", "-p", "99"],
        env_extra={core_lease.HELD_ENV: "1", core_lease.ENV: "3"},
    )
    assert got["argv"] == ["test", "-p=3", "./pkg", "-args", "-p", "99"], got


# --------------------------------------------------------------------------- leasing for itself


def test_an_unheld_build_holds_its_tokens_while_go_runs(tmp_path):
    got, _ = _run(
        tmp_path,
        ["test", "./..."],
        tokens=2,
        env_extra={"FAKE_GO_PROBE_FREE": "1"},
    )
    assert _p_value(got["argv"]) == "2", got
    assert got["gomaxprocs"] == "2", got
    assert got["held"] == "1", got
    assert got["cores"] == "2", got
    assert got["free"] == 0, got


def test_an_explicit_p_asks_for_no_more_than_it_names(tmp_path):
    got, _ = _run(
        tmp_path,
        ["build", "-p", "1", "./..."],
        tokens=4,
        env_extra={"FAKE_GO_PROBE_FREE": "1"},
    )
    assert _p_value(got["argv"]) == "1", got
    assert got["free"] == 3, got


def test_a_full_pool_runs_one_unleased_worker_after_the_wait(tmp_path):
    pool = tmp_path / "pool"
    holder = subprocess.Popen(
        [sys.executable, str(LEASE), "acquire", "--min", "2", "--max", "2"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        env=_env(pool, 2),
    )
    try:
        assert holder.stdout is not None
        assert holder.stdout.readline().strip() == "2"
        start = time.monotonic()
        got, err = _run(
            tmp_path, ["test", "./..."], tokens=2, pool=pool, flags=("--wait-timeout", "1")
        )
        assert time.monotonic() - start < ANSWER_S
    finally:
        assert holder.stdin is not None
        holder.communicate(timeout=ANSWER_S)
    assert _p_value(got["argv"]) == "1", got
    assert got["gomaxprocs"] == "1", got
    assert got["held"] is None, got
    assert "unleased" in err, err


# --------------------------------------------------------------------------- go still runs


def test_a_non_building_verb_passes_straight_through(tmp_path):
    """Control: `go env`, `go version`, `go mod` and `go fmt` are not touched and take no token."""
    for args in (["env", "GOPATH"], ["version"], ["mod", "tidy"], ["fmt", "./..."]):
        got, _ = _run(tmp_path, args, tokens=1, env_extra={"FAKE_GO_PROBE_FREE": "1"})
        assert got["argv"] == args, got
        assert got["gomaxprocs"] is None, got
        assert got["held"] is None, got
        assert got["free"] == 1, got


def test_an_unusable_pool_still_runs_go_unchanged(tmp_path):
    blocker = tmp_path / "not-a-dir"
    blocker.write_text("", encoding="utf-8")
    got, _ = _run(tmp_path, ["build", "./..."], pool=blocker / "pool")
    assert got["argv"] == ["build", "./..."], got
    assert got["held"] is None, got


def test_ci_passes_straight_through(tmp_path):
    got, _ = _run(tmp_path, ["test", "./..."], env_extra={"CI": "true"})
    assert got["argv"] == ["test", "./..."], got
    assert got["held"] is None, got


def test_a_chdir_flag_before_the_verb_is_read(tmp_path):
    got, _ = _run(
        tmp_path,
        ["-C", "sub", "test", "./..."],
        env_extra={core_lease.HELD_ENV: "1", core_lease.ENV: "3"},
    )
    assert got["argv"] == ["-C", "sub", "test", "-p=3", "./..."], got
