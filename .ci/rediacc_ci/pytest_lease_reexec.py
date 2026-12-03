"""A pytest started past the session wrapper re-execs through the core lease when it asks for xdist workers.

WHY. The installed pytest wrapper (`.ci/cache/toolchain/uv-tools/bin/pytest`, written by `.ci/bootstrap.sh`) draws its cores from `core_lease.py pytest`, and `.ci/rediacc_ci/dev/lease_pytest.py` reaches it from any tree. A run started any other way, `<venv python> -m pytest -n auto` or the real pytest binary by path, skipped it: 93 calls a day measured on 2026-12-03, each taking every core unleased. The root conftest lists this module in `pytest_plugins`, so such a run reaches `pytest_configure` here first and re-execs itself as `core_lease.py pytest --real <the pytest beside this interpreter> -- <its own args>`, which waits for tokens, rewrites `-n` to the grant and execs the real pytest with `CI_CORE_LEASE_HELD` set, so the second pass goes straight through.

WHAT STAYS AS IT IS. A run already leased (`CI_CORE_LEASE_HELD`: the wrapper, the ci-runner, check_pytest.py), a serial run (no `-n`, or `-n 0`), an xdist worker, a run in CI or on Windows, an in-process `pytest.main(...)` (its arguments are not this process's argv, so there is nothing to re-exec), an interpreter with no pytest script beside it, and an unusable pool. The lease can delay a run, never fail it.
"""

from __future__ import annotations

import os
import pathlib
import shlex
import sys
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import core_lease, proc

if TYPE_CHECKING:
    from collections.abc import Mapping, Sequence

XDIST_WORKER_ENV = "PYTEST_XDIST_WORKER"


def reexec_argv(
    args: Sequence[str],
    argv: Sequence[str],
    environ: Mapping[str, str],
    executable: str,
    lease_py: str,
) -> list[str] | None:
    """The argv to re-exec this run as, or None when it stays as it is (module docstring)."""
    if environ.get(core_lease.HELD_ENV) or environ.get(XDIST_WORKER_ENV):
        return None
    if environ.get("CI") == "true" or os.name == "nt":
        return None
    if list(args) != list(argv[1:]):
        return None
    addopts = shlex.split(environ.get("PYTEST_ADDOPTS", ""))
    if core_lease.requested_workers([*addopts, *args], 1) is None:
        return None
    real = pathlib.Path(executable).parent / "pytest"
    if not (real.is_file() and os.access(real, os.X_OK)):
        return None
    return [executable, lease_py, "pytest", "--real", str(real), "--", *args]


def _pool_usable() -> bool:
    try:
        core_lease.Pool.from_env().ensure()
    except (core_lease.LeaseError, OSError, ValueError):
        return False
    return True


@pytest.hookimpl(tryfirst=True)
def pytest_configure(config: pytest.Config) -> None:
    """Re-exec through the lease before xdist starts its workers, when `reexec_argv` says so."""
    params = config.invocation_params
    target = reexec_argv(
        [str(a) for a in params.args],
        sys.argv,
        os.environ,
        sys.executable,
        str(pathlib.Path(core_lease.__file__).resolve()),
    )
    if target is None or not _pool_usable():
        return
    # Global capture already holds fds 1 and 2 (it starts before conftests load); an exec under it would send the new run's output into the capture's temp files.
    capture = config.pluginmanager.getplugin("capturemanager")
    if capture is not None:
        capture.stop_global_capturing()
    sys.stdout.flush()
    sys.stderr.flush()
    os.chdir(params.dir)
    proc.exec_replace(target)
