"""PLAN-lease-backlog.md LB4: the drainer starts the slim pass after a batch, at most once per SLIM_INTERVAL_S."""

from __future__ import annotations

import subprocess

from rediacc_ci.dev import land_queue as Q


def test_the_slim_pass_starts_then_waits_its_interval(tmp_path):
    calls = []

    def fake(common):
        calls.append(common)
        return "fake.log"

    assert "started the slim pass" in Q.maybe_slim(tmp_path, fake, now=10_000)
    assert calls == [tmp_path]
    # Within the interval nothing starts and nothing is said.
    assert Q.maybe_slim(tmp_path, fake, now=10_000 + Q.SLIM_INTERVAL_S - 1) == ""
    assert len(calls) == 1
    # CONTROL: once the interval has passed it starts again.
    assert Q.maybe_slim(tmp_path, fake, now=10_000 + Q.SLIM_INTERVAL_S) != ""
    assert len(calls) == 2


def test_a_slim_that_cannot_start_is_named_and_not_retried_every_batch(tmp_path):
    def broken(_common):
        raise subprocess.SubprocessError("no run.sh")

    note = Q.maybe_slim(tmp_path, broken, now=50_000)
    assert "could not start" in note
    assert "no run.sh" in note
    assert Q.maybe_slim(tmp_path, broken, now=50_001) == ""
