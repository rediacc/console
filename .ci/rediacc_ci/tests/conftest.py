"""Fixtures shared by every test under `.ci/rediacc_ci/tests`."""

from __future__ import annotations

import os
import shutil
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths
from rediacc_ci.tests import differential, sqlite_tracking, umask_guard

if TYPE_CHECKING:
    from collections.abc import Iterator

# The preview workers.dev subdomain is a repo variable and `rediacc_ci.deploy.preview_host` fails when it is unset; the suite runs with `rediacc` so its recorded hosts hold, and a test of the unset case deletes it. Set at import because some modules render hosts at collection.
os.environ.setdefault("CLOUDFLARE_PREVIEW_WORKERS_SUBDOMAIN", "rediacc")


# Stripped at import as well as per test, so a module-scoped fixture, which is set up before the per-test one below, reads the PATH `differential.BASE_ENV` holds.
if "PATH" in os.environ:
    os.environ["PATH"] = differential.without_rm_guard(os.environ["PATH"])


@pytest.fixture(autouse=True)
def _umask_does_not_leak() -> Iterator[None]:
    """Fail the test that leaves the process umask changed, and put the value back for the next one (why: `umask_guard`'s docstring)."""
    with umask_guard.umask_kept():
        yield


@pytest.fixture(autouse=True)
def _close_sqlite_connections() -> Iterator[None]:
    """Close every sqlite connection the test opened through `sqlite3.connect` when it ends (why and limits: `sqlite_tracking`'s docstring)."""
    with sqlite_tracking.closing_every_connection():
        yield


@pytest.fixture(autouse=True)
def _real_rm_not_the_agent_guard(monkeypatch) -> None:
    """Keep the agent shell's `rm` stand-in off PATH while a test resolves tools.

    An agent's Bash puts `~/.claude/rm-guard/<hash>/rm` first on PATH; that shim runs "the next rm on PATH". A harness that symlinks or execs `shutil.which("rm")` onto a restricted PATH therefore hands the shim a PATH whose only `rm` is the shim itself, and it recurses forever (the 600 s hang of test_private_concurrent_fork_isolation_test, 2026-12-18).
    """
    monkeypatch.setenv("PATH", differential.without_rm_guard(os.environ.get("PATH", "")))


@pytest.fixture(autouse=True)
def _isolated_lock_dir(tmp_path_factory, monkeypatch) -> None:
    """Point `XDG_RUNTIME_DIR` at a per-test directory, so no test takes or waits on the operator's real bench or fleet lock (`rediacc_ci.core.resource_lock.lock_path`). A test that needs its own directory sets the variable again."""
    run_dir = tmp_path_factory.mktemp("xdg-run")
    run_dir.chmod(0o700)
    monkeypatch.setenv("XDG_RUNTIME_DIR", str(run_dir))


@pytest.fixture
def regions_in_tmp(tmp_path) -> None:
    """The repository's regions.json beside a test's scratch root. `deploy_bench.target` reads every region's names from `<root>/regions.json`, the default region included, so a test that builds a scratch root writes it there; a test that already wrote its own keeps it."""
    dest = tmp_path / "regions.json"
    if not dest.exists():
        shutil.copy(paths.repo_root() / "regions.json", dest)
