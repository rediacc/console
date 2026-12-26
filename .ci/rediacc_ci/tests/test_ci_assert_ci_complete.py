"""`rediacc_ci.ci.assert_ci_complete` against the frozen output of its retired bash twin.

The twin's answers are read from `tests/goldens/twins/ci.assert-ci-complete.jsonl`; the module is the only thing that runs.

The twin reads ONLY `RESULT_*` env vars plus `POINTER_BUMP_ONLY`, so both sides are driven directly under `diff.env_for(...)`, which REPLACES the environment rather than extending it. That replacement is what makes the `<unset>` cases meaningful: a `RESULT_TESTS` leaking in from the developer's shell would turn the most important assertions in this file green for the wrong reason.

Every case compares stdout, stderr and the exit code byte-for-byte. Nothing is normalised, because this script never prints its own name.

The K=5 ledger is the ledger (deleted in commit:936280cd35)
(the shadow gate (commit:bf054adcd4)).
"""

from __future__ import annotations

import pytest

from rediacc_ci.ci import assert_ci_complete as port
from rediacc_ci.tests import differential as diff

TWIN = ".ci/scripts/ci/assert-ci-complete.sh"
MODULE = "rediacc_ci.ci.assert_ci_complete"


def all_green() -> dict[str, str]:
    """Every job at `success`. The base every case below perturbs."""
    env = {"RESULT_%s" % job: "success" for job in port.HARD_REQUIRED}
    env.update({"RESULT_%s" % job: "success" for job in port.SOFT_REQUIRED})
    return env


# Jobs the retired twin never knew, because they were added to the port after its answers were frozen. Their env keys are removed from the twin's side (its goldens are keyed by the env it saw) and the one line the port adds for each is accounted for explicitly, never by loosening the byte comparison.
PORT_ONLY_JOBS = ("PLAN_GROUPS", "TRACE_ROTATION")
TWIN_BLIND = (*("RESULT_%s" % job for job in PORT_ONLY_JOBS), "GITHUB_EVENT_NAME")


def twin_view(env: dict[str, str]) -> dict[str, str]:
    return {k: v for k, v in env.items() if k not in TWIN_BLIND}


def without_port_only_lines(stderr: str, env_extra: dict[str, str]) -> str:
    """Drop the port's own finding for each of PORT_ONLY_JOBS so the rest compares byte for byte.

    The drop is asserted, not assumed: when the env leaves the job unset the port MUST have printed one line for it (otherwise an unset result would read as green), when it is set to an acceptable value it must have printed none, and when it is set to a red value it must have printed exactly one line naming that value. Acceptable is 'success' or 'skipped', except PLAN_GROUPS on a pull_request, which is hard there and accepts 'success' alone.
    """
    lines = stderr.splitlines(keepends=True)
    for job in PORT_ONLY_JOBS:
        hits = [ln for ln in lines if "%s:" % job in ln]
        value = env_extra.get("RESULT_%s" % job)
        hard = job == "PLAN_GROUPS" and env_extra.get("GITHUB_EVENT_NAME") == "pull_request"
        accepted = ("success",) if hard else ("success", "skipped")
        if value in accepted:
            assert not hits, "an acceptable %s must print nothing: %r" % (job, hits)
        elif value:
            assert len(hits) == 1, "a red %s must be one finding: %r" % (job, hits)
            assert value in hits[0], "the finding must name the red value %r: %r" % (value, hits[0])
        else:
            assert len(hits) == 1, "an unset %s must be a finding: %r" % (job, hits)
            assert "<unset>" in hits[0]
        lines = [ln for ln in lines if ln not in hits]
    return "".join(lines)


def run_both(
    env_extra: dict[str, str],
    *,
    tty: str | None = None,
    twin_stand_in: tuple[int, str, str] | None = None,
) -> tuple[tuple[int, str, str], tuple[int, str, str]]:
    """`twin_stand_in` is what the retired twin answered where the port deliberately differs: it is the answer a `regolden --source port` run records for the twin's side, so a delta case survives a re-record."""
    old_env = diff.env_for(**twin_view(env_extra))
    new_env = diff.env_for(**env_extra, PYTHONPATH=".ci", PYTHONDONTWRITEBYTECODE="1")
    old = diff.twin_streams(
        TWIN,
        "bash %s" % TWIN,
        env=old_env,
        tty=tty,
        timeout=30,
        port=lambda: (
            twin_stand_in
            or diff.bash_streams("python3 -m %s" % MODULE, env=new_env, tty=tty, timeout=30)
        ),
    )
    new = diff.bash_streams("python3 -m %s" % MODULE, env=new_env, tty=tty, timeout=30)
    new = (new[0], new[1], without_port_only_lines(new[2], env_extra))
    if new[0] == 1 and old[0] == 0 and twin_stand_in is None:
        raise AssertionError("the port went red where the twin was green: %r" % (new,))
    return old, new


def assert_identical(env_extra: dict[str, str], *, expect_exit: int) -> tuple[int, str, str]:
    old, new = run_both(env_extra)
    assert old[0] == expect_exit, "twin exit changed: %r" % (old,)
    assert new[0] == old[0]
    assert new[1] == old[1]
    assert new[2] == old[2]
    return old


def test_all_success_passes() -> None:
    old = assert_identical(all_green(), expect_exit=0)
    assert old[2] == "✓ All CI jobs passed successfully!\n"
    assert old[1] == ""


def test_every_unset_variable_is_a_failure_not_a_pass() -> None:
    """An empty environment must NOT read as green. Anti-vacuity, in the twin."""
    old = assert_identical({}, expect_exit=1)
    assert "✗ INITIALIZE: <unset> (hard-required, must be 'success')\n" in old[2]
    assert "✗ QUALITY: <unset> (soft-required, must be 'success' or 'skipped')\n" in old[2]
    assert old[2].endswith(
        "✗ One or more CI jobs did not reach an acceptable conclusion (see above)\n"
    )
    # The twin knows every tier member but PORT_ONLY_JOBS: its hard + soft lines + the trailing summary line.
    assert len(old[2].splitlines()) == (
        len(port.HARD_REQUIRED) + len(port.SOFT_REQUIRED) - len(PORT_ONLY_JOBS) + 1
    )


def test_an_empty_string_counts_as_unset_on_both_sides() -> None:
    """`${!var:-<unset>}` uses `:-`, so `RESULT_TESTS=` is `<unset>`, not ''."""
    env = all_green()
    env["RESULT_TESTS"] = ""
    old = assert_identical(env, expect_exit=1)
    assert "✗ TESTS: <unset> (soft-required" in old[2]


def test_soft_required_forgives_skipped() -> None:
    env = all_green()
    for job in port.SOFT_REQUIRED:
        env["RESULT_%s" % job] = "skipped"
    assert_identical(env, expect_exit=0)


def test_soft_required_still_blocks_on_failure() -> None:
    env = all_green()
    env["RESULT_BREAKPOINT_LIFECYCLE"] = "failure"
    old = assert_identical(env, expect_exit=1)
    assert (
        "✗ BREAKPOINT_LIFECYCLE: failure (soft-required, must be 'success' or 'skipped')\n"
        in old[2]
    )


def test_hard_required_refuses_skipped() -> None:
    env = all_green()
    env["RESULT_BUILD_CLI"] = "skipped"
    old = assert_identical(env, expect_exit=1)
    assert "✗ BUILD_CLI: skipped (hard-required, must be 'success')\n" in old[2]


def test_hard_findings_are_printed_before_soft_findings() -> None:
    """Order is part of the output, so it is compared rather than assumed."""
    env = all_green()
    env["RESULT_RUN_SH_TESTS"] = "cancelled"
    env["RESULT_QUALITY"] = "cancelled"
    old = assert_identical(env, expect_exit=1)
    lines = old[2].splitlines()
    assert lines[0].startswith("✗ RUN_SH_TESTS:")
    assert lines[1].startswith("✗ QUALITY:")


def test_pointer_bump_forgives_the_three_build_skips() -> None:
    env = all_green()
    env["POINTER_BUMP_ONLY"] = "true"
    for job in port.POINTER_BUMP_EXTRA_SOFT:
        env["RESULT_%s" % job] = "skipped"
    assert_identical(env, expect_exit=0)


def test_pointer_bump_still_blocks_a_build_failure() -> None:
    env = all_green()
    env["POINTER_BUMP_ONLY"] = "true"
    env["RESULT_BUILD_DOCKER"] = "failure"
    old = assert_identical(env, expect_exit=1)
    assert "✗ BUILD_DOCKER: failure (soft-required" in old[2]


def test_delta_pointer_bump_still_judges_run_sh_tests() -> None:
    """INTENTIONAL DELTA (Rule T): the twin's pointer-bump branch drops `RUN_SH_TESTS` from BOTH tiers.

    `ci.yml:532-538` gates `run-sh-tests` on `is_bot` only, so the job really runs on a pointer-bump PR and a genuine failure of the hermetic entry-point suite read as green. The port keeps it in the soft tier there (a skip is forgiven, a failure or a missing conclusion is not). The first half is the control: the twin still says green.
    """
    for verdict in ("failure", "cancelled", ""):
        env = all_green()
        env["POINTER_BUMP_ONLY"] = "true"
        env["RESULT_RUN_SH_TESTS"] = verdict
        old, new = run_both(env, twin_stand_in=(0, "", "✓ All CI jobs passed successfully!\n"))
        assert old[0] == 0, "the twin's hole closed: %r" % (old,)
        assert old[2] == "✓ All CI jobs passed successfully!\n"
        assert new[0] == 1
        shown = verdict or "<unset>"
        assert "✗ RUN_SH_TESTS: %s (soft-required" % shown in new[2]

    # A skip stays green, and a success is green.
    for verdict in ("skipped", "success"):
        env = all_green()
        env["POINTER_BUMP_ONLY"] = "true"
        env["RESULT_RUN_SH_TESTS"] = verdict
        assert_identical(env, expect_exit=0)

    # Unset entirely -- a renamed job -- is no longer invisible.
    env = all_green()
    env["POINTER_BUMP_ONLY"] = "true"
    del env["RESULT_RUN_SH_TESTS"]
    assert run_both(env)[1][0] == 1


def test_pointer_bump_is_the_exact_string_true() -> None:
    """`== "true"`, so `TRUE`/`1`/`yes` leave the full hard tier in force."""
    for value in ("TRUE", "1", "yes", "true ", ""):
        env = all_green()
        env["POINTER_BUMP_ONLY"] = value
        env["RESULT_BUILD_DOCKER"] = "skipped"
        old = assert_identical(env, expect_exit=1)
        assert "✗ BUILD_DOCKER: skipped (hard-required, must be 'success')\n" in old[2]


def test_arguments_are_ignored_by_both() -> None:
    old_env = diff.env_for(**twin_view(all_green()))
    new_env = diff.env_for(**all_green(), PYTHONPATH=".ci", PYTHONDONTWRITEBYTECODE="1")
    old = diff.twin_streams(
        TWIN,
        "bash %s --help extra" % TWIN,
        env=old_env,
        timeout=30,
        port=lambda: diff.bash_streams(
            "python3 -m %s --help extra" % MODULE, env=new_env, timeout=30
        ),
    )
    new = diff.bash_streams("python3 -m %s --help extra" % MODULE, env=new_env, timeout=30)
    assert old == new
    assert old[0] == 0


def test_colour_on_a_terminal_is_byte_identical() -> None:
    old, new = run_both({}, tty="stderr")
    assert old[0] == new[0] == 1
    assert diff.escape_bytes(old[2]) > 0, "the twin printed no colour on a tty"
    assert new[2] == old[2]


# ---------------------------------------------------------------------------
# PLAN_GROUPS (MG4): the top-level `plan-groups` job. HARD on a pull_request, soft (success or skipped) on every other event. The retired twin predates it, so these cases drive the port alone.
# ---------------------------------------------------------------------------


def port_only(env_extra: dict[str, str]) -> tuple[int, str, str]:
    env = diff.env_for(**env_extra, PYTHONPATH=".ci", PYTHONDONTWRITEBYTECODE="1")
    return diff.bash_streams("python3 -m %s" % MODULE, env=env, timeout=30)


def plan_groups_env(event: str, verdict: str) -> dict[str, str]:
    env = all_green()
    env["GITHUB_EVENT_NAME"] = event
    env["RESULT_PLAN_GROUPS"] = verdict
    return env


def test_plan_groups_failure_reds_a_pull_request() -> None:
    rc, _out, err = port_only(plan_groups_env("pull_request", "failure"))
    assert rc == 1
    assert "✗ PLAN_GROUPS: failure (hard-required, must be 'success')\n" in err


def test_plan_groups_skipped_reds_a_pull_request() -> None:
    """HARD means a skip is red too: a plan check that never ran is not a pass."""
    rc, _out, err = port_only(plan_groups_env("pull_request", "skipped"))
    assert rc == 1
    assert "✗ PLAN_GROUPS: skipped (hard-required" in err


def test_plan_groups_success_passes_a_pull_request() -> None:
    rc, _out, err = port_only(plan_groups_env("pull_request", "success"))
    assert (rc, err) == (0, "✓ All CI jobs passed successfully!\n")


def test_plan_groups_skipped_passes_a_push() -> None:
    rc, _out, err = port_only(plan_groups_env("push", "skipped"))
    assert (rc, err) == (0, "✓ All CI jobs passed successfully!\n")


def test_plan_groups_failure_still_reds_a_push() -> None:
    rc, _out, err = port_only(plan_groups_env("push", "failure"))
    assert rc == 1
    assert "✗ PLAN_GROUPS: failure (soft-required, must be 'success' or 'skipped')\n" in err


def test_plan_groups_unset_reds_on_both_kinds_of_event() -> None:
    for event in ("pull_request", "push", ""):
        env = plan_groups_env(event, "")
        rc, _out, err = port_only(env)
        assert rc == 1, event
        assert "✗ PLAN_GROUPS: <unset> (" in err, event


def test_plan_groups_stays_hard_on_a_pointer_bump_pull_request() -> None:
    env = plan_groups_env("pull_request", "failure")
    env["POINTER_BUMP_ONLY"] = "true"
    rc, _out, err = port_only(env)
    assert rc == 1
    assert "✗ PLAN_GROUPS: failure (hard-required" in err


@pytest.mark.parametrize(
    ("verdict", "rc"), [("success", 0), ("skipped", 0), ("failure", 1), ("", 1)]
)
def test_trace_rotation_is_soft_on_every_event(verdict: str, rc: int) -> None:
    """The weekly job is skipped on a pull request and a push, and a failed or missing result is still red. The twin predates it, so the port is driven alone."""
    for event in ("pull_request", "schedule"):
        env = {**all_green(), "GITHUB_EVENT_NAME": event, "RESULT_TRACE_ROTATION": verdict}
        code, _out, err = port_only(env)
        assert code == rc, (event, err)
        assert ("TRACE_ROTATION: %s (soft-required" % (verdict or "<unset>") in err) == bool(rc)
