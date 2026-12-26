"""A pid of 0 or below is no process: `os.kill(0, 0)` signals our own group and succeeds, so each liveness probe read a garbage pid as a live holder."""

from __future__ import annotations

import importlib.util
import os
import pathlib

import pytest

from rediacc_ci import core_lease, runtmp
from rediacc_ci.core import account
from rediacc_ci.dev import land_phase
from rediacc_ci.ops import ops_health
from rediacc_ci.setup import build_packages

ROOT = pathlib.Path(__file__).resolve().parents[3]
_spec = importlib.util.spec_from_file_location(
    "free_disk_space_pid_alive", ROOT / ".github/actions/free-disk-space/free_disk_space.py"
)
assert _spec is not None
assert _spec.loader is not None
free_disk_space = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(free_disk_space)

PROBES = [
    runtmp._alive,
    core_lease._alive,
    account.pid_alive,
    ops_health.pid_alive,
    build_packages._pid_alive,
    free_disk_space.pid_alive,
    lambda pid: land_phase._alive(pid, 0),
]


@pytest.mark.parametrize("probe", PROBES)
@pytest.mark.parametrize("pid", [0, -1])
def test_non_positive_pid_is_not_alive(probe, pid):
    assert probe(pid) is False


@pytest.mark.parametrize("probe", PROBES)
def test_control_live_pid_is_alive(probe):
    assert probe(os.getpid()) is True
