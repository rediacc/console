"""`check:ci-health-coverage` (`.ci/scripts/quality/check_health_coverage.py`): every region and bench host is probed behind the account middleware by ops-health and the verify scripts.

The gate runs by path against `--root` at a tmp tree holding copies of its subjects, so a plant never touches the real tree. The unplanted copy must pass first, so a red on a plant is the plant's doing.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import typing

from rediacc_ci import paths

if typing.TYPE_CHECKING:
    import pathlib

ROOT = paths.repo_root()
GATE = ROOT / ".ci" / "scripts" / "quality" / "check_health_coverage.py"
TARGETS = "workers/ops-health/src/targets.ts"
VERIFY_STABLE = ".ci/rediacc_ci/deploy/verify_stable_endpoints.py"
ALLOWLIST = ".ci/config/health-coverage-allowlist.json"
SUBJECTS = (
    "regions.json",
    TARGETS,
    ".ci/rediacc_ci/deploy/account_api_smoke.py",
    ".ci/rediacc_ci/deploy/verify_edge_endpoints.py",
    VERIFY_STABLE,
    ALLOWLIST,
)
SMOKE_CALL = "edge.api_smoke_failures("


def _run(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(GATE), *args], capture_output=True, text=True, check=False, cwd=ROOT
    )


def _tree(tmp_path: pathlib.Path) -> pathlib.Path:
    root = tmp_path / "root"
    for rel in SUBJECTS:
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(ROOT / rel, root / rel)
    return root


def _edit(root: pathlib.Path, rel: str, old: str, new: str) -> None:
    path = root / rel
    text = path.read_text(encoding="utf-8")
    assert old in text, "the plant's anchor %r is not in %s; fix the control first" % (old, rel)
    path.write_text(text.replace(old, new), encoding="utf-8")


def _allow(root: pathlib.Path, subject: str) -> pathlib.Path:
    path = root / ALLOWLIST
    row = {"subject": subject, "reason": "BLOCKER: planted for the control"}
    path.write_text(json.dumps({"exemptions": [row]}), encoding="utf-8")
    return path


def test_the_real_tree_is_clean() -> None:
    proc = _run()
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "3 region(s), 3 bench host(s), 2 verify script(s)" in proc.stdout


def test_the_selftest_passes() -> None:
    proc = _run("--selftest")
    assert proc.returncode == 0, proc.stderr
    assert "selftest OK" in proc.stdout


def test_an_unplanted_copy_passes(tmp_path) -> None:
    proc = _run("--root", str(_tree(tmp_path)))
    assert proc.returncode == 0, proc.stdout + proc.stderr


def test_probes_moved_back_to_health_red_every_region(tmp_path) -> None:
    root = _tree(tmp_path)
    _edit(root, TARGETS, "'/account/api/v1/portal/me'", "'/account/api/v1/health'")
    proc = _run("--root", str(root))
    assert proc.returncode == 1, proc.stdout + proc.stderr
    for subject in ("ops-health:eu", "ops-health:us", "ops-health:asia", "ops-health-bench:asia"):
        assert "H1 %s" % subject in proc.stderr


def test_a_removed_bench_probe_reds_only_the_bench_subjects(tmp_path) -> None:
    root = _tree(tmp_path)
    _edit(root, TARGETS, "bench-account-api-", "bench-other-")
    proc = _run("--root", str(root))
    assert proc.returncode == 1
    assert "H1 ops-health-bench:eu" in proc.stderr
    assert "H1 ops-health:eu" not in proc.stderr


def test_a_verify_script_without_the_smoke_call_reds(tmp_path) -> None:
    root = _tree(tmp_path)
    _edit(root, VERIFY_STABLE, SMOKE_CALL, "edge.lines(")
    proc = _run("--root", str(root))
    assert proc.returncode == 1
    assert "H2 verify-stable" in proc.stderr
    assert "H2 verify-edge" not in proc.stderr


def test_an_exemption_covers_a_gap_and_prints_it(tmp_path) -> None:
    root = _tree(tmp_path)
    _edit(root, VERIFY_STABLE, SMOKE_CALL, "edge.lines(")
    _allow(root, "verify-stable")
    proc = _run("--root", str(root))
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "EXEMPT verify-stable" in proc.stdout


def test_a_stale_exemption_reds_and_drain_removes_it(tmp_path) -> None:
    root = _tree(tmp_path)
    allow = _allow(root, "verify-edge")
    proc = _run("--root", str(root))
    assert proc.returncode == 1
    assert "H4 STALE exemption verify-edge" in proc.stderr
    assert _run("--root", str(root), "--drain").returncode == 0
    assert json.loads(allow.read_text(encoding="utf-8"))["exemptions"] == []
    assert _run("--root", str(root)).returncode == 0


def test_every_exemption_is_printed_whatever_its_state(tmp_path) -> None:
    """Review f29af784.4: the docstring promises every exemption is printed on every run; a stale or invalid row and a `--drain` run printed nothing for it."""
    root = _tree(tmp_path)
    _edit(root, VERIFY_STABLE, SMOKE_CALL, "edge.lines(")
    reason = "BLOCKER: planted for the control"
    rows = [
        {"subject": "verify-stable", "reason": reason},
        {"subject": "verify-edge", "reason": reason},
        {"subject": "nope", "reason": reason},
    ]
    (root / ALLOWLIST).write_text(json.dumps({"exemptions": rows}), encoding="utf-8")
    want = (
        "  EXEMPT verify-stable -- %s" % reason,
        "  STALE verify-edge -- %s" % reason,
        "  INVALID nope -- %s" % reason,
    )
    proc = _run("--root", str(root))
    assert proc.returncode == 1, proc.stdout + proc.stderr
    for line in want:
        assert line in proc.stdout.splitlines(), (line, proc.stdout)
    proc = _run("--root", str(root), "--drain")
    assert proc.returncode == 0, proc.stdout + proc.stderr
    for line in want:
        assert line in proc.stdout.splitlines(), (line, proc.stdout)
    assert "drained verify-edge" in proc.stdout


def test_an_unreadable_subject_is_cannot_run(tmp_path) -> None:
    root = _tree(tmp_path)
    (root / TARGETS).unlink()
    proc = _run("--root", str(root))
    assert proc.returncode == 2
    assert "CANNOT RUN" in proc.stderr
