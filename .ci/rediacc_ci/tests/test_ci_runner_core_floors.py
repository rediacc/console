"""The core floors of check:test-cli and check:ci-pytest in the generated gate lock.

The ci-runner pool sizes an elastic gate from its full-width wall estimate, so a gate whose work is far larger than that wall can be granted one core on a busy machine. check:test-cli is about 500 core-seconds (512 vitest files: 64 s at 8 workers, 243 s at 6 workers beside a running ci:quick); at one core it cannot finish inside its 485.6 s limit, and four ci:quick runs on 2026-11-14 timed out that way (`elastic grants: ... check:test-cli 1 core(s)`). The floor of 6 is what keeps it inside the limit.

check:ci-pytest is about 13,000 core-seconds. On 2026-12-23 it was granted two cores in a full run, was predicted at 74 minutes and held 78 ready gates behind it; with a wide grant the run before took 33 minutes. Its floor is 8.

Four more floors date from 2026-12-24, when a complete run was held by its core shares: check:ci-account-server took 2,338 s on two cores and check:ci-test-account-web 2,080 s on one, while check:ci-guard-mutations-hooks and check:ci-renet were counted at their measured 13 and 14 cores, fitted beside nothing and waited 2,441 and 2,809 s. A gate that is granted a share has to keep to it, so the last two are held to their grant here as well.
"""

from __future__ import annotations

import json
import os
import re
import subprocess

import pytest

from rediacc_ci import core_lease, paths
from rediacc_ci.private import run_renet

LOCK = paths.repo_root() / "scripts" / "ci-runner" / "gates.lock.json"
FLOOR = 6
PYTEST_FLOOR = 8


def _floor_problem(entries: list[dict], gate_id: str, floor: int = FLOOR) -> str | None:
    """None when `gate_id` declares an elastic floor of at least `floor` cores, else what is wrong."""
    matches = [e for e in entries if e.get("id") == gate_id]
    if len(matches) != 1:
        return "%s has %d entries" % (gate_id, len(matches))
    cores = matches[0].get("cores")
    if not isinstance(cores, dict) or not isinstance(cores.get("min"), int):
        return "%s has no integer cores.min: %r" % (gate_id, cores)
    if cores["min"] < floor:
        return (
            "%s may be granted %d core(s), below the floor of %d: a starved start keeps its few "
            "cores to the end (scripts/ci-runner/manifest.ts explains the measurement)"
            % (gate_id, cores["min"], floor)
        )
    return None


def test_check_test_cli_keeps_its_core_floor() -> None:
    entries = json.loads(LOCK.read_text(encoding="utf-8"))
    assert _floor_problem(entries, "check:test-cli") is None, _floor_problem(
        entries, "check:test-cli"
    )


def test_the_python_suite_keeps_its_core_floor() -> None:
    entries = json.loads(LOCK.read_text(encoding="utf-8"))
    problem = _floor_problem(entries, "check:ci-pytest", PYTEST_FLOOR)
    assert problem is None, problem
    # Control: the floor of two that starved the suite.
    starved = [{"id": "check:ci-pytest", "cores": {"min": 2, "max": "all"}}]
    assert "granted 2 core(s)" in (_floor_problem(starved, "check:ci-pytest", PYTEST_FLOOR) or "")


def test_the_check_refuses_the_floor_that_starved_the_gate() -> None:
    """Control: min 1, the value that starved the gate, and a missing declaration are both refused."""
    starved = [{"id": "check:test-cli", "cores": {"min": 1, "max": "all"}}]
    assert "may be granted 1 core(s)" in (_floor_problem(starved, "check:test-cli") or "")
    bare = [{"id": "check:test-cli"}]
    assert "no integer cores.min" in (_floor_problem(bare, "check:test-cli") or "")


ACCOUNT_GATES = ("check:ci-account-server", "check:ci-account-portal")


def _needs_problem(entries: list[dict], gate_id: str) -> str | None:
    """None when `gate_id` is ordered after build:packages, else what is wrong."""
    matches = [e for e in entries if e.get("id") == gate_id]
    if len(matches) != 1:
        return "%s has %d entries" % (gate_id, len(matches))
    if "build:packages" not in (matches[0].get("needs") or []):
        return (
            "%s does not need build:packages, so it can start before packages/shared/dist is built "
            "(ci:quick run 40: 172 suites failed on a dist that predated FEEDBACK_STATUSES)"
            % gate_id
        )
    return None


def test_the_account_gates_wait_for_build_packages() -> None:
    entries = json.loads(LOCK.read_text(encoding="utf-8"))
    for gate_id in ACCOUNT_GATES:
        assert _needs_problem(entries, gate_id) is None, _needs_problem(entries, gate_id)


def test_the_needs_check_refuses_a_gate_without_the_edge() -> None:
    """Control: the same gate without the edge, or with an empty or missing needs, is refused."""
    variants: list[dict] = [{}, {"needs": []}, {"needs": ["build:cli"]}]
    for needs in variants:
        entries = [{"id": "check:ci-account-server", **needs}]
        assert "does not need build:packages" in (
            _needs_problem(entries, "check:ci-account-server") or ""
        )


SHARE_FLOORS = {
    "check:ci-account-server": 4,
    "check:ci-test-account-web": 3,
    "check:ci-guard-mutations-hooks": 4,
    "check:ci-renet": 4,
}


@pytest.mark.parametrize(("gate_id", "floor"), sorted(SHARE_FLOORS.items()))
def test_a_wide_gate_declares_its_share(gate_id: str, floor: int) -> None:
    entries = json.loads(LOCK.read_text(encoding="utf-8"))
    problem = _floor_problem(entries, gate_id, floor)
    assert problem is None, problem
    # Control: one core less is refused, so the floor is the figure asked for and not any figure.
    short = [{"id": gate_id, "cores": {"min": floor - 1, "max": "all"}}]
    assert "below the floor of %d" % floor in (_floor_problem(short, gate_id, floor) or "")


def _guard_jobs(**given: str) -> int:
    """The number of suites check-guard-mutations.ts runs side by side under these variables, as its own report line states it. `--plan-only` reads every declaration and starts no suite. With a base that does not exist it takes the full set at once: against a real one each call works out for half a minute which guards the change touches, and the width does not depend on it."""
    root = paths.repo_root()
    env = {
        k: v for k, v in os.environ.items() if k not in {"CI_RUNNER_CORES", "GUARD_MUTATIONS_JOBS"}
    }
    done = subprocess.run(
        [
            str(root / "node_modules" / ".bin" / "tsx"),
            "scripts/gates/check-guard-mutations.ts",
            "--hook-only",
            "--plan-only",
        ],
        cwd=root,
        env={**env, "CI_RUNNER_BASE": "no-such-base", **given},
        capture_output=True,
        text=True,
        timeout=300,
        check=False,
    )
    found = re.search(r", (\d+) jobs, wall", done.stdout)
    assert done.returncode == 0, done.stderr[-2000:] + done.stdout[-2000:]
    assert found is not None, "no job count in the report line: %s" % done.stdout[-2000:]
    return int(found.group(1))


def test_the_guard_check_starts_no_more_workers_than_its_grant() -> None:
    assert _guard_jobs(CI_RUNNER_CORES="3") == 3
    # A width set by hand may only narrow the grant.
    assert _guard_jobs(CI_RUNNER_CORES="3", GUARD_MUTATIONS_JOBS="2") == 2
    assert _guard_jobs(CI_RUNNER_CORES="3", GUARD_MUTATIONS_JOBS="9") == 3
    # Control: with no grant (a CI step, a run by hand) the width set by hand stands.
    assert _guard_jobs(GUARD_MUTATIONS_JOBS="9") == 9


def _renet_width(monkeypatch: pytest.MonkeyPatch, stage: str, **given: str) -> str | None:
    """GOMAXPROCS as `ci.sh <stage>` inherits it from run_renet, with the stage itself replaced by a recorder."""
    seen: list[dict[str, str]] = []

    def record(argv: list[str], **_: object) -> subprocess.CompletedProcess[str]:
        assert argv[-1] == stage
        seen.append(dict(os.environ))
        return subprocess.CompletedProcess(argv, 0)

    with monkeypatch.context() as m:
        for name in ("GOMAXPROCS", "CI_RUNNER_CORES", "GOTOOLCHAIN"):
            # Set first, so that whatever main() exports is undone with the rest.
            m.setenv(name, "")
            m.delenv(name)
        for name, value in given.items():
            m.setenv(name, value)
        m.setattr(run_renet.common, "require_submodule", lambda *_: True)
        m.setattr(run_renet, "check_exclusion_rules", lambda _: [])
        m.setattr(run_renet.subprocess, "run", record)
        assert run_renet.main([stage]) == 0
    assert len(seen) == 1
    return seen[0].get("GOMAXPROCS")


def test_the_go_steps_of_renet_keep_to_the_grant(monkeypatch: pytest.MonkeyPatch) -> None:
    assert _renet_width(monkeypatch, "quality", CI_RUNNER_CORES="4") == "4"
    # A narrower width set by hand stays, a wider one does not.
    assert _renet_width(monkeypatch, "quality", CI_RUNNER_CORES="4", GOMAXPROCS="2") == "2"
    assert _renet_width(monkeypatch, "quality", CI_RUNNER_CORES="4", GOMAXPROCS="16") == "4"


def test_renet_without_a_grant_is_left_alone(monkeypatch: pytest.MonkeyPatch) -> None:
    """Controls: a CI step has no grant and gets every core it may run on, go's own width, and the govulncheck stage is told nothing, since its gate declares no share: told its measured width, it could only ever measure less the next time."""
    assert _renet_width(monkeypatch, "quality") == str(core_lease.available_cores())
    assert _renet_width(monkeypatch, "quality", GOMAXPROCS="1") == "1"
    assert _renet_width(monkeypatch, "govulncheck", CI_RUNNER_CORES="4") is None
