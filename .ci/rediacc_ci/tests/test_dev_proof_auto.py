"""rediacc_ci.dev.proof_auto: when an owed proof run may start with nobody watching. One refusal per input, and an input that cannot be read refuses too."""

import dataclasses
import json
import subprocess
from typing import Any, cast

import pytest

from rediacc_ci.dev import lease_weight as lw
from rediacc_ci.dev import proof_auto as PA

ROOMY = PA.State(
    effort="proof",
    paused=False,
    holder="",
    p_busy=20.0,
    psi=1.0,
    mem_gib=60.0,
    tokens=12,
    floors=0,
    disk_gib=120.0,
    idle_min=60.0,
    load_refused=False,
)


def test_a_roomy_host_with_owed_targets_starts_them():
    got = PA.decide(ROOMY, ("bench", "vm"))
    assert (got.start, got.targets) == (True, ("bench", "vm"))


def test_nothing_owed_starts_nothing():
    got = PA.decide(ROOMY, ())
    assert not got.start
    assert "owed" in got.reason


@pytest.mark.parametrize(
    ("field", "value", "word"),
    [
        ("effort", "on", "effort"),
        ("effort", "off", "effort"),
        ("paused", True, "pause"),
        ("holder", "proof-tree: a cycle by pid 7", "proof-tree"),
        ("p_busy", 60.0, "performance cores"),
        ("psi", 10.0, "pressure"),
        ("mem_gib", 23.9, "memory"),
        ("tokens", 3, "core tokens"),
        ("floors", 2, "writer check"),
        ("disk_gib", 39.0, "disk"),
        ("idle_min", 19.0, "last run"),
    ],
)
def test_each_input_refuses_alone_and_its_unknown_refuses_too(field, value, word):
    for bad in (value, None):
        if field == "idle_min" and bad is None:
            continue  # no run yet: nothing to wait for
        got = PA.decide(
            dataclasses.replace(ROOMY, **cast("dict[str, Any]", {field: bad})), ("bench",)
        )
        assert not got.start, (field, bad)
        assert word in got.reason, (field, bad, got.reason)


def test_after_a_load_refusal_the_cores_must_be_clearly_quiet():
    busy = dataclasses.replace(ROOMY, p_busy=55.0)
    assert PA.decide(busy, ("bench",)).start
    again = PA.decide(dataclasses.replace(busy, load_refused=True), ("bench",))
    assert not again.start
    assert again.load


def test_only_a_load_reason_counts_as_a_load_refusal():
    assert PA.decide(dataclasses.replace(ROOMY, psi=30.0), ("bench",)).load
    assert not PA.decide(dataclasses.replace(ROOMY, paused=True), ("bench",)).load


def repo(tmp_path):
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    return tmp_path


def test_the_pause_marker_alone_pauses_and_no_git_dir_is_unknown(tmp_path):
    root = repo(tmp_path / "r")
    assert PA.read_paused(root) is False
    # The marker counts whatever it holds, and with no `effort: off` line beside it.
    (root / ".git" / "rediacc-stop-off.json").write_text("garbage")
    assert PA.read_paused(root) is True
    assert PA.read_paused(tmp_path / "absent") is None


def test_a_pause_in_the_main_checkout_reaches_a_second_worktree(tmp_path):
    root = repo(tmp_path / "r")
    git = ["git", "-C", str(root), "-c", "user.name=t", "-c", "user.email=t@example.com"]
    subprocess.run([*git, "commit", "-q", "--allow-empty", "-m", "x"], check=True)
    other = tmp_path / "other"
    subprocess.run([*git, "worktree", "add", "-q", "--detach", str(other)], check=True)
    (root / ".git" / "rediacc-stop-off.json").write_text("{}")
    assert PA.read_paused(other) is True


def test_with_no_earlier_tick_the_cores_are_sampled_for_a_moment(monkeypatch):
    readings = iter([[10, 100], [40, 200]])
    monkeypatch.setattr(PA, "read_counters", lambda _cpus: next(readings))
    slept: list[float] = []
    assert PA.core_use(None, {0}, slept.append) == (pytest.approx(30.0), [40, 200])
    assert slept == [PA.SAMPLE_S]
    # CONTROL: an earlier tick is measured from, with no wait.
    monkeypatch.setattr(PA, "read_counters", lambda _cpus: [60, 300])
    assert PA.core_use([40, 200], {0}, slept.append) == (pytest.approx(20.0), [60, 300])
    assert slept == [PA.SAMPLE_S]


def test_core_use_is_the_average_since_the_previous_tick(tmp_path):
    stat = tmp_path / "stat"
    head = "cpu  0 0 0 0 0 0 0 0 0 0\n"
    # user nice system idle iowait irq softirq steal
    stat.write_text(head + "cpu0 100 0 0 900 0 0 0 0 0 0\ncpu9 500 0 0 0 0 0 0 0 0 0\n")
    before = PA.read_counters({0}, stat)
    stat.write_text(head + "cpu0 130 0 0 960 10 0 0 0 0 0\ncpu9 900 0 0 0 0 0 0 0 0 0\n")
    after = PA.read_counters({0}, stat)
    assert PA.busy_percent(before, after) == pytest.approx(30.0)
    assert PA.busy_percent(None, after) is None
    # A reboot resets the counters.
    assert PA.busy_percent(after, before) is None


def test_pressure_of_an_absent_heavy_slice_is_zero_and_a_bad_file_unknown(tmp_path):
    assert PA.read_psi(tmp_path / "cpu.pressure") == 0.0
    f = tmp_path / "p"
    f.write_text("some avg10=3.00 avg60=7.50 avg300=1.00 total=1\nfull avg10=0 avg60=0\n")
    assert PA.read_psi(f) == 7.5
    f.write_text("nonsense")
    assert PA.read_psi(f) is None


@pytest.mark.parametrize("busy", [lw.GATE_SLICE, lw.HEAVY_SLICE])
def test_the_pressure_of_a_check_run_and_of_another_wrapped_run_both_count(tmp_path, busy):
    """The kernel adds a slice's pressure to its parent's, and the reading is the parent's: a proof waits for a running ci:quick as for a writer's tests."""
    line = "some avg10=0 avg60=%s avg300=0 total=1\n"
    parent = tmp_path / (busy.rsplit("-", 1)[0] + ".slice")
    for directory, value in ((parent, "42.00"), (parent / busy, "42.00")):
        directory.mkdir()
        (directory / "cpu.pressure").write_text(line % value)
    assert PA.read_psi(PA.heavy_pressure_file(tmp_path)) == 42.0
    own = PA.heavy_pressure_file()
    assert own.parent.parent == lw.user_cgroup_dir()


def test_the_previous_tick_is_the_last_readable_row(tmp_path):
    log = tmp_path / "ticks.jsonl"
    assert PA.last_tick(log) == {}
    log.write_text(json.dumps({"at": 1}) + "\n" + json.dumps({"at": 2, "load": True}) + "\nhalf {")
    assert PA.last_tick(log)["at"] == 2
