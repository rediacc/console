"""A recorded pid of 0 or below is no process: `os.kill(0, 0)` signals our own group and succeeds, so each hook liveness probe judged a garbage pid file as a live holder."""

from __future__ import annotations

import importlib.util
import os
import pathlib
import time

import pytest
import wl_opshealth
import wl_ressample
import wl_review

ROOT = pathlib.Path(__file__).resolve().parents[3]


def _load(rel: str, name: str):
    spec = importlib.util.spec_from_file_location(name, ROOT / rel)
    assert spec is not None
    assert spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


arm_ci_watch = _load(".claude/hooks/post-bash/arm_ci_watch.py", "arm_ci_watch_pid_alive")


@pytest.mark.parametrize("pid", [0, -1])
def test_opshealth_pid_alive_rejects_non_positive(pid):
    assert wl_opshealth.pid_alive(pid) is False


def test_opshealth_pid_alive_control_live_pid():
    assert wl_opshealth.pid_alive(os.getpid()) is True


@pytest.mark.parametrize("pid", [0, -1, "0"])
def test_watcher_and_reviewer_probes_reject_non_positive(pid):
    assert arm_ci_watch.watcher_alive(pid) is False
    assert wl_review._pid_is_reviewer(pid) is False


def test_check_phase_marker_with_pid_zero_is_stale(tmp_path):
    # The check phase reads /proc/<pid> (wl_review.land_tool_live) and never kill(0, 0); /proc/0 does not exist, so a pid-0 marker is stale and names no problem.
    # The live control (the landing tool at its ticks holds the note) is test_wl_review_land_marker.py::test_a_marker_naming_the_landing_tool_holds_the_note.
    marker = tmp_path / (wl_review.LAND_CHECK_PREFIX + "x")
    marker.write_text("0 5\n", encoding="utf-8")
    assert wl_review.check_phase_state(tmp_path, tmp_path) == (False, [])


def test_ressample_watch_of_pid_zero_ends_at_once(tmp_path):
    t0 = time.monotonic()
    wl_ressample.watch(0, tmp_path / "out.jsonl", interval_ms=50, max_s=3.0)
    assert time.monotonic() - t0 < 2.0
