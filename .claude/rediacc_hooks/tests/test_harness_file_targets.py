"""Review 90dcd593.1: `_harness.run` hands a file-object stdout or stderr to a real process instead of discarding the guard's output."""

from __future__ import annotations

import subprocess
import sys

from rediacc_hooks import guards
from rediacc_hooks.guards import _harness

ARGV = [sys.executable, str(_harness.DISPATCH), guards.stems()[0]]


def test_a_file_object_target_gets_the_real_runs_output(tmp_path, monkeypatch):
    calls = []

    def fake_real(argv, options):
        calls.append(options)
        return subprocess.CompletedProcess(list(argv), 0, None, None)

    monkeypatch.setattr(_harness, "_real_run", fake_real)
    with open(tmp_path / "out.txt", "w", encoding="utf-8") as handle:
        _harness.run(ARGV, input="{}", stdout=handle)
        _harness.run(ARGV, input="{}", stderr=handle)
    assert len(calls) == 2


def test_the_modelled_targets_stay_in_process(monkeypatch):
    # CONTROL: PIPE, DEVNULL and capture_output are answered in this process, never by a real run.
    monkeypatch.setattr(
        _harness, "_real_run", lambda *_a: (_ for _ in ()).throw(AssertionError("real run"))
    )
    _harness.run(ARGV, input="{}", capture_output=True, text=True)
    _harness.run(ARGV, input="{}", stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    _harness.run(ARGV, input="{}", stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, text=True)
