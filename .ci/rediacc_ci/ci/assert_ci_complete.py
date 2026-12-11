#!/usr/bin/env python3
"""Port of the retired `.ci/scripts/ci/assert-ci-complete.sh` (89 lines), whose answers are frozen in `.ci/rediacc_ci/tests/goldens/twins/ci.assert-ci-complete.jsonl`.

The body of the `CI Complete` gate: fail unless every CI job reached an acceptable conclusion. The tiers are HARD_REQUIRED and SOFT_REQUIRED below. `.ci/rediacc_ci/tests/gates/test_gate_ci_complete_tiers.py` reads them from this module, and `rediacc_ci.quality.ci_job_aggregation` parses them to hold them equal to the `RESULT_*` env block of `ci-complete`.

LIVE CALLER: `.github/workflows/ci.yml` runs `PYTHONPATH=.ci python3 -m rediacc_ci.ci.assert_ci_complete` in the `ci-complete` job, with one `RESULT_*` env var per job.

Ledger: the ledger (deleted in commit:936280cd35).

-----------------------------------------------------------------------------
A HOLE IN THE TWIN, FIXED HERE AS A DELIBERATE DELTA (Rule T)
-----------------------------------------------------------------------------
`POINTER_BUMP_ONLY=true` REPLACES the hard tier with `(INITIALIZE)` and moves
the three build jobs into the soft tier. The twin drops `RUN_SH_TESTS` from hard and adds it to NEITHER tier, so on a pointer-bump PR it was judged by nothing:

    $ env -i PATH=/usr/bin:/bin HOME=/tmp POINTER_BUMP_ONLY=true \\
        RESULT_INITIALIZE=success RESULT_RUN_SH_TESTS=failure \\
        <every soft var>=skipped bash .ci/scripts/ci/assert-ci-complete.sh
    ✓ All CI jobs passed successfully!
    exit 0

`ci.yml:532-538` gates `run-sh-tests` on `is_bot` only, so the job really runs on a pointer-bump PR and a genuine failure of the hermetic entry-point suite read as green. The port keeps `RUN_SH_TESTS` in the soft tier on that path: a skip is forgiven, a failure, a cancellation or a missing conclusion is not.
`test_ci_assert_ci_complete.py::test_delta_pointer_bump_still_judges_run_sh_tests` pins it, and fails on the twin's behaviour.

-----------------------------------------------------------------------------
`${!var:-<unset>}` TREATS EMPTY AS UNSET, AND SO DOES THIS
-----------------------------------------------------------------------------
The twin uses `:-`, not `-`, so `RESULT_TESTS=` (set but empty, which is what a
workflow expression yielding nothing produces) reports `<unset>` and fails, rather than falling through some empty-string arm. `os.environ.get(name, "") or UNSET` is the same rule.
"""

from __future__ import annotations

import os
import sys

from rediacc_ci import log

# The literal the twin substitutes for a missing conclusion. It is printed, not just compared, so a renamed job breaks loudly in the log.
UNSET = "<unset>"

HARD_REQUIRED = (
    "INITIALIZE",
    "BUILD_DOCKER",
    # PLAN-ci-time-budget T2.6 split the Devcontainer legs out of build-docker; its failure must fail CI Complete as it did while nested.
    "BUILD_DEVCONTAINER",
    "BUILD_DOCKER_FAST",
    "BUILD_CLI",
    "RUN_SH_TESTS",
)

SOFT_REQUIRED = (
    "QUALITY",
    "REVIEW_GATE",
    "PACKAGE_TESTS",
    "STAGE_ARTIFACTS",
    # The push/schedule/dispatch caller of cd-stage.yml; STAGE_ARTIFACTS is the pull-request one (PLAN-pr-path-ephemeral-credentials D2). Exactly one runs per event, so the other is always skipped.
    "STAGE_ARTIFACTS_RELEASE",
    "LABEL_GUIDE",
    "VALIDATE_INSTALL",
    "VALIDATE_PROMOTE",
    "TESTS",
    "ELITE_RUN_TEST",
    "OPS_TESTS",
    "WINDOWS_LANE",
    "UPDATE_FLOW_TEST",
    "DEPLOY_PREVIEW",
    "SMOKE_TEST_PREVIEW",
    "BREAKPOINT_LIFECYCLE",
    "CHECK_RELEASE_STATE",
    "E2E_DEPENDENCY_PROBE",
    # The weekly trace rotation (PLAN-ciquick-cpu W3.3); it runs on the schedule and a dispatch only, so it skips on every pull request and push.
    "TRACE_ROTATION",
    # cd-preflight runs on push-to-main and same-repo PRs only; a fork PR and the nightly skip it.
    "CD_PREFLIGHT",
    # The top-level `plan-groups` job (operator rulings 2026-12-05, merge groups R3/D4). Soft here, so a push, a schedule or a dispatch (where the job reads no PR) forgives a skip; `tiers()` lifts it to HARD on a pull_request. It lives in this tuple so `ci_job_aggregation` check 4 still pairs it with its `RESULT_PLAN_GROUPS` env var.
    "PLAN_GROUPS",
)

# Jobs promoted from the soft tier to the hard tier when the run is a pull_request. A skip there would mean the plan-group check never ran, and a check that never ran is not a pass.
PULL_REQUEST_HARD = ("PLAN_GROUPS",)

# The pointer-bump fast path (see `.ci/rediacc_ci/ci/detect_pointer_bump.py`): the three build jobs are DELIBERATELY skipped by ci.yml, so their skips must read as green. Soft still blocks on "failure", so a genuine build failure is not forgiven. RUN_SH_TESTS is NOT skipped on that path, and unlike the twin this list judges it -- see the delta documented above.
POINTER_BUMP_HARD = ("INITIALIZE",)
POINTER_BUMP_EXTRA_SOFT = (
    "BUILD_DOCKER",
    "BUILD_DEVCONTAINER",
    "BUILD_DOCKER_FAST",
    "BUILD_CLI",
    "RUN_SH_TESTS",
)


def conclusion(job: str) -> str:
    """The reported conclusion of one job, or `<unset>`. Empty counts as unset."""
    return os.environ.get("RESULT_%s" % job, "") or UNSET


def tiers() -> tuple[tuple[str, ...], tuple[str, ...]]:
    """(hard, soft) for this run, after the pointer-bump fast path and the pull_request promotion are applied."""
    hard: tuple[str, ...]
    soft: tuple[str, ...]
    if os.environ.get("POINTER_BUMP_ONLY", "") == "true":
        hard, soft = POINTER_BUMP_HARD, SOFT_REQUIRED + POINTER_BUMP_EXTRA_SOFT
    else:
        hard, soft = HARD_REQUIRED, SOFT_REQUIRED
    if os.environ.get("GITHUB_EVENT_NAME", "") == "pull_request":
        hard = hard + PULL_REQUEST_HARD
        soft = tuple(job for job in soft if job not in PULL_REQUEST_HARD)
    return hard, soft


def main(argv: list[str]) -> int:
    del argv
    hard, soft = tiers()
    failed = False

    for job in hard:
        value = conclusion(job)
        if value != "success":
            log.error("%s: %s (hard-required, must be 'success')" % (job, value))
            failed = True

    for job in soft:
        value = conclusion(job)
        if value not in ("success", "skipped"):
            log.error("%s: %s (soft-required, must be 'success' or 'skipped')" % (job, value))
            failed = True

    if failed:
        log.error("One or more CI jobs did not reach an acceptable conclusion (see above)")
        return 1

    log.info("All CI jobs passed successfully!")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
