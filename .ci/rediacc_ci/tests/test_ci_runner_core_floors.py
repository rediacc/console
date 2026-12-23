"""The core floors of check:test-cli and check:ci-pytest in the generated gate lock.

The ci-runner pool sizes an elastic gate from its full-width wall estimate, so a gate whose work is far larger than that wall can be granted one core on a busy machine. check:test-cli is about 500 core-seconds (512 vitest files: 64 s at 8 workers, 243 s at 6 workers beside a running ci:quick); at one core it cannot finish inside its 485.6 s limit, and four ci:quick runs on 2026-11-14 timed out that way (`elastic grants: ... check:test-cli 1 core(s)`). The floor of 6 is what keeps it inside the limit.

check:ci-pytest is about 13,000 core-seconds. On 2026-12-23 it was granted two cores in a full run, was predicted at 74 minutes and held 78 ready gates behind it; with a wide grant the run before took 33 minutes. Its floor is 8.
"""

from __future__ import annotations

import json

from rediacc_ci import paths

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
