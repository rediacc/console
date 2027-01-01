"""The two-region `region-loss` proof records, per cut, the seconds from the cut to the first detected failure and from the restore to the first healthy answer, and a cut refused inside the backup window is a broken claim naming the refusal, never a traceback (PLAN-multi-region-bench.md box R1)."""

from __future__ import annotations

import os
import pathlib
import re
import subprocess
import sys
from typing import cast

from rediacc_ci.enterprise import proof
from rediacc_ci.tests.test_enterprise_proof import FakeLab, broken, run

REGIONS = ["eu", "us"]


def placed(lag: int = 0) -> FakeLab:
    return FakeLab(bench_regions=list(REGIONS), lag=lag)


def timings(lab: FakeLab) -> dict[str, float]:
    p = proof.Proof()
    proof._region_loss_bench_placed(cast("proof.Lab", lab), p, REGIONS)
    return p.timings


def test_each_cut_prints_a_detect_and_a_restore_time() -> None:
    rc, lines = run("region-loss", placed(lag=3))
    assert rc == 0, lines
    for cut in REGIONS:
        detect = [ln for ln in lines if re.search(rf"ok\s+{cut} cut detected in [\d.]+ s", ln)]
        restore = [ln for ln in lines if re.search(rf"ok\s+{cut} restored in [\d.]+ s", ln)]
        assert len(detect) == 1, lines
        assert len(restore) == 1, lines


def test_the_times_are_kept_in_the_proof_record() -> None:
    kept = timings(placed(lag=3))
    assert set(kept) == {"eu.detect", "eu.restore", "us.detect", "us.restore"}
    assert all(v >= 0 for v in kept.values())


def test_a_lagging_signer_reports_a_longer_detect_time() -> None:
    assert timings(placed(lag=4))["eu.detect"] > timings(placed(lag=0))["eu.detect"]


def test_a_cut_refused_in_the_backup_window_is_a_broken_claim_and_no_traceback() -> None:
    refusal = "backup window: hostinger runs a nightly backup inside the stop window"

    class WindowRefuses(FakeLab):
        def cut_region(self, region: str, *, asked: str = "") -> None:
            del region, asked
            self._rec("cut_region")
            raise proof.LabError(refusal)

    lab = WindowRefuses(bench_regions=list(REGIONS))
    rc, lines = run("region-loss", lab)
    assert rc == 1
    assert any(refusal in ln for ln in broken(lines)), lines
    assert not any("detected in" in ln for ln in lines)


STUB_RUNNER = """
import contextlib, runpy, sys
from rediacc_ci.core import resource_lock
from rediacc_ci.enterprise import lab, proof

class Stub:
    def bench_company_regions(self):
        return ["eu"]
    def stop_refusal(self, signer, *, asked=""):
        raise proof.LabError("backup window: stop refused for " + signer)

lab.build = lambda *, bench: Stub()
resource_lock.bench_held = lambda *a, **k: contextlib.nullcontext()
sys.argv = ["proof", "region-loss", "--bench"]
runpy.run_module("rediacc_ci.enterprise.proof", run_name="__main__")
"""


def test_run_as_a_module_a_refused_stop_is_a_broken_claim_and_no_traceback() -> None:
    env = {**os.environ, "PYTHONPATH": str(pathlib.Path(__file__).resolve().parents[2])}
    res = subprocess.run(
        [sys.executable, "-c", STUB_RUNNER], capture_output=True, text=True, env=env, check=False
    )
    assert res.returncode == 1, (res.stdout, res.stderr)
    assert "Traceback" not in res.stderr, res.stderr
    assert "BROKEN" in res.stdout
    assert "backup window: stop refused" in res.stdout
